import { calendarFingerprint, deduplicateEvents, digestBody, digestPeriod, due, localParts, upcoming } from "./logic";
import type { EventPreferences, EventState, SuggestedEvent } from "./types";

export type EventWorkerDependencies = {
  read: () => EventState;
  save: (state: EventState) => void;
  discover: (preferences: EventPreferences, now: Date) => Promise<SuggestedEvent[]>;
  calendar: (state: EventState, save: () => void, now: Date) => Promise<void>;
  digestAccount: () => Promise<string>;
  sendDigest: (body: string, period: string, account: string) => Promise<void>;
};

/** Caller holds the cross-process lock for the entire mutation lifecycle. */
export async function runEventWorker(deps: EventWorkerDependencies, options: { forceScan?: boolean; now?: Date } = {}) {
  const state = deps.read();
  const p = state.preferences;
  const now = options.now ?? new Date();
  if (!p.enabled) return state;
  const save = () => deps.save(state);
  if (options.forceScan || due(state.lastAttempt, state.scanError ? 1 : p.scanHours, now)) {
    // Persist before the external request so a crash cannot trigger a costly tight retry loop.
    state.lastAttempt = now.toISOString();
    save();
    try {
      const found = await deps.discover(p, now);
      const previous = new Map(state.events.map((event) => [event.id, event]));
      for (const event of found) {
        const old = previous.get(event.id);
        previous.set(event.id, { ...event, ...(old?.calendar ? { calendar: old.calendar } : {}), ...(old?.dismissed ? { dismissed: true } : {}), ...(old?.addedToCalendar ? { addedToCalendar: old.addedToCalendar } : {}) });
      }
      // Keep dismissal and sync receipts until the event has passed; a later
      // scan must not re-add a dismissed event or duplicate a calendar entry.
      state.events = deduplicateEvents(Array.from(previous.values())).filter((event) => Date.parse(event.end) > now.getTime()).slice(-500);
      state.lastScan = now.toISOString();
      delete state.scanError;
    } catch {
      state.scanError = "Event search could not complete. Check the Gemini key (`bin/studio key gemini`) and listing availability; existing picks were kept. Automatic retry in one hour.";
    }
    save();
  }
  if (p.calendarEnabled) {
    try { await deps.calendar(state, save, now); delete state.calendarError; }
    catch { state.calendarError = "Calendar sync could not complete. Check the event Google connection in Settings; saved picks will retry on the next check."; }
    save();
  }
  if (p.digestEnabled && state.lastScan) {
    const period = digestPeriod(now, p);
    const started = state.digestStartedAt;
    // Enabling the feature schedules the next digest; it does not send a
    // catch-up email for a schedule that predates the user's opt-in.
    const startLocal = started && localParts(new Date(started), p.timeZone);
    if (startLocal && `${period}T${p.digestTime}` < `${startLocal.date}T${startLocal.time}`) return state;
    try {
      const account = await deps.digestAccount();
      const key = `${account}:${period}`;
      const existing = state.digests[key];
      if (existing?.status === "attempted") {
        state.digestError = "A digest send was attempted but not confirmed. Check Gmail Sent mail. This week's email will not be sent again automatically, to avoid duplicates.";
      } else if (!existing) {
        // At-most-once send: never automatically resubmit an ambiguous email.
        state.digests[key] = { status: "attempted", at: now.toISOString() };
        save();
        await deps.sendDigest(digestBody(upcoming(state.events, p, now), p, state.lastScan, state.scanError), period, account);
        state.digests[key] = { status: "sent", at: now.toISOString() };
        state.lastDigest = now.toISOString();
        delete state.digestError;
      }
    } catch {
      state.digestError = "The weekly digest could not be confirmed. Check the Google email connection and Gmail Sent mail. An attempted email is never automatically sent twice.";
    }
    save();
  }
  return state;
}

export { calendarFingerprint };
