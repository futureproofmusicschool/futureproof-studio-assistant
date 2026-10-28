import { discoverEvents } from "./discovery";
import { runEventWorker, calendarFingerprint } from "./engine";
import { eventAccount, eventGoogleStatus, sendEventDigest, suggestionCalendar, syncSuggestedEvent } from "./google";
import { digestPeriod, upcoming, validateEventPreferences } from "./logic";
import { eventWorkerRunning, readEventState, saveEventState, withEventLock } from "./store";
import type { EventState } from "./types";
import { eventBackgroundStatus } from "./background";

export function eventStatus() { return { ...readEventState(), running: eventWorkerRunning(), google: eventGoogleStatus(), background: eventBackgroundStatus() }; }

export async function saveEventPreferences(input: unknown) {
  return withEventLock(async () => {
    const state = readEventState();
    const preferences = validateEventPreferences(input);
    if ((!state.preferences.enabled && preferences.enabled) || (!state.preferences.digestEnabled && preferences.digestEnabled) || state.preferences.digestDay !== preferences.digestDay || state.preferences.digestTime !== preferences.digestTime || state.preferences.timeZone !== preferences.timeZone) {
      state.digestStartedAt = new Date().toISOString();
    }
    if (["location", "interests", "timeZone", "lookAheadDays"].some((key) => state.preferences[key as keyof typeof preferences] !== preferences[key as keyof typeof preferences])) {
      // Existing calendar entries are owned by the artist; changing a search
      // never deletes their Google Calendar history.
      state.events = [];
      delete state.lastAttempt;
      delete state.lastScan;
    }
    state.preferences = preferences;
    saveEventState(state);
    return eventStatus();
  });
}

export async function dismissEvent(id: string) {
  return withEventLock(async () => {
    const state = readEventState();
    const event = state.events.find((item) => item.id === id);
    if (!event) throw new Error("That suggested event is no longer available.");
    event.dismissed = true;
    saveEventState(state);
    return eventStatus();
  });
}

async function syncCalendar(state: EventState, save: () => void, now: Date) {
  const candidates = upcoming(state.events, state.preferences, now);
  if (!candidates.length) return;
  const account = await eventAccount("calendar");
  const calendarId = await suggestionCalendar(state, account);
  if (state.preferences.calendarTarget === "suggestions") { state.calendar = { account: account.key, id: calendarId }; save(); }
  for (const event of candidates.slice(0, state.preferences.maxSuggestions)) {
    const fingerprint = calendarFingerprint(event);
    if (event.calendar?.account === account.key && event.calendar.calendarId === calendarId && event.calendar.fingerprint === fingerprint) continue;
    const result = await syncSuggestedEvent(event, calendarId, account, state.preferences);
    if (result.dismissed) event.dismissed = true;
    else event.calendar = { account: account.key, calendarId, eventId: result.eventId, url: result.url, fingerprint };
    save();
  }
}

export function runEvents(forceScan = false) {
  return withEventLock(() => runEventWorker({
    read: readEventState, save: saveEventState, discover: discoverEvents, calendar: syncCalendar,
    digestAccount: async () => (await eventAccount("digest")).key,
    sendDigest: sendEventDigest,
  }, { forceScan }));
}

export function eventBriefing() {
  try {
    const state = readEventState();
    if (!state.preferences.enabled) return "";
    const events = upcoming(state.events, state.preferences).slice(0, 5);
    return `## Upcoming event suggestions\n\nThese are saved suggestions, not bookings. Do not claim fresh research or email delivery unless the status confirms it. Mention a relevant pick when the artist asks about plans.\nLast scan: ${state.lastScan ?? "not yet completed"}. ${state.scanError ?? ""}\n${events.map((event) => `${event.start}: ${event.title} at ${event.venue}. ${event.reason} Source: ${event.sourceUrl}`).join("\n") || "No verified upcoming picks yet."}\nWeekly digest period: ${digestPeriod(new Date(), state.preferences)}. Last confirmed email: ${state.lastDigest ?? "none"}.`;
  } catch { return ""; }
}
