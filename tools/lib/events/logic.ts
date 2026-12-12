import { createHash } from "node:crypto";
import { DEFAULT_EVENT_PREFERENCES, type EventPreferences, type SuggestedEvent } from "./types";

export function validateEventPreferences(input: unknown): EventPreferences {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Event settings must be an object.");
  const p = { ...DEFAULT_EVENT_PREFERENCES, ...input };
  for (const key of ["enabled", "calendarEnabled", "digestEnabled"] as const) {
    if (typeof p[key] !== "boolean") throw new Error(`${key} must be true or false.`);
  }
  for (const key of ["location", "interests", "timeZone"] as const) {
    if (typeof p[key] !== "string" || p[key].length > (key === "interests" ? 4000 : 200)) throw new Error(`Invalid ${key}.`);
    p[key] = p[key].trim();
  }
  try { new Intl.DateTimeFormat("en", { timeZone: p.timeZone }).format(); }
  catch { throw new Error("Choose a valid time zone."); }
  for (const [key, min, max] of [["scanHours", 6, 168], ["lookAheadDays", 7, 90], ["maxSuggestions", 1, 30], ["digestDay", 0, 6]] as const) {
    if (!Number.isInteger(p[key]) || p[key] < min || p[key] > max) throw new Error(`${key} must be between ${min} and ${max}.`);
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.digestTime)) throw new Error("Choose a valid digest time.");
  if (!["suggestions", "primary"].includes(p.calendarTarget)) throw new Error("Choose a calendar destination.");
  if (p.enabled && (!p.location || !p.interests)) throw new Error("Add a location and musical interests before enabling discovery.");
  // Construct the persisted shape explicitly; discard unknown fields.
  return Object.fromEntries(Object.keys(DEFAULT_EVENT_PREFERENCES).map((key) => [key, p[key as keyof EventPreferences]])) as EventPreferences;
}

export function hash(value: string) { return createHash("sha256").update(value).digest("hex"); }
function normalized(value: string) { return value.normalize("NFKC").toLowerCase().replace(new RegExp("[^\\p{L}\\p{N}]", "gu"), ""); }
export function eventIdentity(title: string, venue: string, start: string) {
  return hash(`${normalized(title)}\0${normalized(venue)}\0${new Date(start).toISOString().slice(0, 10)}`);
}

/** Venue and ticket sites can add a festival prefix to the same show title. */
export function deduplicateEvents(events: SuggestedEvent[]) {
  const result: SuggestedEvent[] = [];
  const venueName = (value: string) => normalized(value.split(",")[0].replace(/^the\s+/i, ""));
  const venueRoot = (value: string) => normalized(value.split(",")[0].replace(/^the\s+/i, "").split(/\s+/).slice(0, 2).join(" "));
  for (const event of events) {
    const title = normalized(event.title), venue = venueName(event.venue);
    const index = result.findIndex((old) => {
      if (old.id === event.id) return true;
      if (Math.abs(Date.parse(old.start) - Date.parse(event.start)) > 30 * 60_000) return false;
      const oldTitle = normalized(old.title), oldVenue = venueName(old.venue);
      const root = venueRoot(event.venue), oldRoot = venueRoot(old.venue);
      const sameVenue = venue.length >= 4 && oldVenue.length >= 4 && (venue.includes(oldVenue) || oldVenue.includes(venue) || (root.length >= 8 && root === oldRoot));
      const sameTitle = title === oldTitle || (Math.min(title.length, oldTitle.length) >= 18 && (title.includes(oldTitle) || oldTitle.includes(title)));
      return sameVenue && sameTitle;
    });
    if (index < 0) result.push(event);
    else {
      const old = result[index];
      result[index] = {
        ...event, id: old.id,
        ...(old.calendar || event.calendar ? { calendar: old.calendar ?? event.calendar } : {}),
        ...(old.dismissed || event.dismissed ? { dismissed: true } : {}),
        ...(old.addedToCalendar || event.addedToCalendar ? { addedToCalendar: old.addedToCalendar ?? event.addedToCalendar } : {}),
      };
    }
  }
  return result;
}

export function localParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (key: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === key)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), time: `${get("hour")}:${get("minute")}` };
}

/** Latest scheduled local date, including catch-up after sleep or a restart. */
export function digestPeriod(now: Date, p: EventPreferences) {
  const local = localParts(now, p.timeZone);
  let back = (local.day - p.digestDay + 7) % 7;
  if (back === 0 && local.time < p.digestTime) back = 7;
  const day = new Date(`${local.date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - back);
  return day.toISOString().slice(0, 10);
}

export function due(lastAttempt: string | undefined, hours: number, now: Date) {
  return !lastAttempt || now.getTime() - Date.parse(lastAttempt) >= hours * 3_600_000;
}

export { upcoming } from "./client";

export function calendarFingerprint(event: SuggestedEvent) {
  return hash(JSON.stringify([event.title, event.venue, event.start, event.end, event.endEstimated, event.sourceUrl, event.reason]));
}

export function formatEvent(event: SuggestedEvent, timeZone: string) {
  const date = new Intl.DateTimeFormat("en-US", { timeZone, dateStyle: "full", timeStyle: "short" }).format(new Date(event.start));
  return `${event.title}\n${date} · ${event.venue}\n${event.reason}\n${event.sourceUrl}`;
}

export function digestBody(events: SuggestedEvent[], p: EventPreferences, lastScan?: string, scanError?: string) {
  return [
    `Upcoming events in ${p.location}`,
    `Your interests: ${p.interests}`,
    lastScan ? `Last successful scan: ${lastScan}` : "No scan has completed yet.",
    scanError ? "The latest scan failed. These picks may be out of date; check the source before making plans." : "Check the linked listing for tickets and any changes before going.",
    events.length ? events.map((event) => formatEvent(event, p.timeZone)).join("\n\n") : "No matching upcoming events are currently saved.",
    "These are suggestions, not bookings. Ask your studio assistant to change or pause event discovery.",
  ].join("\n\n");
}

export function publicEventUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return null;
    url.hash = "";
    for (const key of Array.from(url.searchParams.keys())) if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
    return url.toString();
  } catch { return null; }
}
