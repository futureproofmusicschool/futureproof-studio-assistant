import { discoverEvents } from "./discovery";
import { runEventWorker } from "./engine";
import { formatEvent, upcoming, validateEventPreferences } from "./logic";
import { eventWorkerRunning, readEventState, saveEventState, withEventLock } from "./store";
import type { EventPreferences, EventState, SuggestedEvent } from "./types";
import { eventBackgroundStatus } from "./background";

/**
 * The headless worker only searches and saves picks. Calendar entries are made
 * by the coding agent through its own Calendar connector, where the artist can
 * see and approve them, and nothing here sends email. The two legacy switches
 * are therefore forced off on every read, which also clears errors left behind
 * by the retired direct-Google worker.
 */
function readState(): EventState {
  const state = readEventState();
  state.preferences.calendarEnabled = false;
  state.preferences.digestEnabled = false;
  delete state.calendarError;
  delete state.digestError;
  return state;
}

export function eventStatus() {
  return { ...readState(), running: eventWorkerRunning(), background: eventBackgroundStatus() };
}

export async function saveEventPreferences(changes: Partial<EventPreferences>) {
  return withEventLock(async () => {
    const state = readState();
    const preferences = validateEventPreferences({ ...state.preferences, ...changes, calendarEnabled: false, digestEnabled: false });
    if (["location", "interests", "timeZone", "lookAheadDays"].some((key) => state.preferences[key as keyof EventPreferences] !== preferences[key as keyof EventPreferences])) {
      // A different search makes the saved picks stale. Calendar entries the
      // artist already has are theirs and are never touched.
      state.events = [];
      delete state.lastAttempt;
      delete state.lastScan;
    }
    state.preferences = preferences;
    saveEventState(state);
    return eventStatus();
  });
}

/** Accepts a full id or any unambiguous prefix, which is what the banner shows. */
function findEvent(state: EventState, id: string): SuggestedEvent {
  const matches = /^[a-f0-9]{6,64}$/.test(id) ? state.events.filter((item) => item.id.startsWith(id)) : [];
  if (matches.length !== 1) throw new Error(matches.length ? "That id matches more than one pick. Use more characters." : "That suggested event is no longer available.");
  return matches[0];
}

export async function dismissEvent(id: string) {
  return withEventLock(async () => {
    const state = readState();
    findEvent(state, id).dismissed = true;
    saveEventState(state);
    return eventStatus();
  });
}

export async function markAddedToCalendar(id: string) {
  return withEventLock(async () => {
    const state = readState();
    findEvent(state, id).addedToCalendar = new Date().toISOString();
    saveEventState(state);
    return eventStatus();
  });
}

export function runEvents(forceScan = false) {
  return withEventLock(() => runEventWorker({
    read: readState, save: saveEventState, discover: discoverEvents,
    calendar: async () => {},
    digestAccount: async () => { throw new Error("Email digests are not part of the headless worker."); },
    sendDigest: async () => { throw new Error("Email digests are not part of the headless worker."); },
  }, { forceScan }));
}

export function scanIsDue(state: EventState, now = new Date()) {
  if (!state.preferences.enabled) return false;
  const hours = state.scanError ? 1 : state.preferences.scanHours;
  return !state.lastAttempt || now.getTime() - Date.parse(state.lastAttempt) >= hours * 3_600_000;
}

/** Listing pages leak HTML entities into titles; show the character instead. */
function plain(text: string) {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] !== "#") return named[code.toLowerCase()] ?? match;
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isInteger(point) && point > 31 && point < 0x110000 ? String.fromCodePoint(point) : match;
  }).replace(/[\[\]]/g, "");
}

function when(event: SuggestedEvent, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(event.start));
}

/**
 * The session-start banner: the next few saved picks, ready to show as is.
 * Returns an empty string when discovery is off so a fresh install stays quiet.
 */
export function eventBanner(limit = 3) {
  let state: EventState;
  try { state = readState(); } catch { return "Event discovery state could not be read. Run `bin/studio events status` to see why."; }
  const p = state.preferences;
  if (!p.enabled) return "";
  const picks = upcoming(state.events, p);
  const lines = ["**Coming up for you**", ""];
  if (picks.length) {
    for (const event of picks.slice(0, limit)) {
      lines.push(`- [${plain(event.title)}](${event.sourceUrl}) · ${when(event, p.timeZone)} · ${plain(event.venue)}${event.addedToCalendar ? " · on your calendar" : ""}`);
    }
    if (picks.length > limit) lines.push(`- and ${picks.length - limit} more saved picks`);
  } else {
    lines.push(eventWorkerRunning() ? "Checking current listings for your first picks." : "No verified upcoming picks yet.");
  }
  const checked = state.scanError ? "The latest scan failed, so these may be out of date."
    : state.lastScan ? `Last checked ${new Intl.DateTimeFormat("en-US", { timeZone: p.timeZone, month: "short", day: "numeric" }).format(new Date(state.lastScan))}.`
    : "Waiting for the first scan.";
  lines.push("", `${checked} Suggestions, not bookings.`);
  return lines.join("\n");
}

export function eventList() {
  const state = readState();
  return upcoming(state.events, state.preferences).map((event) => ({
    id: event.id.slice(0, 8), when: when(event, state.preferences.timeZone), start: event.start, end: event.end, endEstimated: event.endEstimated,
    title: plain(event.title), venue: plain(event.venue), reason: event.reason, sourceUrl: event.sourceUrl, addedToCalendar: event.addedToCalendar ?? null,
  }));
}

export { formatEvent };
