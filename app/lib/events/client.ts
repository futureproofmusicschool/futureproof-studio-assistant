import type { EventPreferences, SuggestedEvent } from "./types";

/** Browser-safe selection shared by Settings and the welcome summary. */
export function upcoming(events: SuggestedEvent[], p: EventPreferences, now = new Date()) {
  return events.filter((event) => !event.dismissed && Date.parse(event.start) > now.getTime() && Date.parse(event.start) <= now.getTime() + p.lookAheadDays * 86_400_000)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
