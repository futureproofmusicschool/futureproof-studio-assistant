# Event discovery

A personal concert search that shows up as a short banner at the start of each
session. Configuration, picks, and logs live in `events/` under the external
student-data directory. No personal search profile is shipped in the public
repository. New installations start with discovery off.

## What it does

When a scan is due, Gemini uses Google Search to find current listings, then
the tool fetches the public HTTPS pages and extracts individual events.
Downloads use the same address checks, redirect validation, size limits, and
deadlines as the reference shelf. Pages are untrusted reference data. Each
accepted event needs quoted date evidence with a year, quoted start-time
evidence, an in-area match, and a musical relevance score. Source links and
match reasons accompany every pick. Listings without provable dates and times
are skipped; this can exclude pages rendered only by JavaScript or listings
hidden behind ticket-site protections.

Search and extraction consume the artist's own Gemini API key and may incur
model and search charges. One failed source does not stop the others. A failed
scan keeps existing picks and retries after an hour. An empty scan is not proof
that previously discovered events were cancelled. Always check the linked
listing before going.

## The banner

`bin/studio brief` prints the next three saved picks and the last scan date. In
Claude Code a session-start hook (`.claude/settings.json`) runs it and the
assistant opens its first reply with the result. In other clients `AGENTS.md`
tells the assistant to run it before the first reply. The command returns
immediately; if the saved picks are stale it starts a scan in the background,
so the *next* session sees fresh results. It prints nothing when discovery is
off.

## Commands

    bin/studio events status
    bin/studio events list
    bin/studio events set location="City, Region" interests="..." timeZone=Area/City enabled=true
    bin/studio events run --force
    bin/studio events dismiss <id>
    bin/studio events on-calendar <id>
    bin/studio events background on|off|status
    bin/studio key gemini

Other settings: `scanHours` (6 to 168, default 24), `lookAheadDays` (7 to 90,
default 45), `maxSuggestions` (1 to 30, default 12). Changing the area,
interests, time zone, or look-ahead clears saved picks and requests a new scan.
Hiding a pick removes it from the banner; a calendar entry the artist already
has is left for them to edit or delete.

## Calendar and email

The scan itself never writes to a calendar and never sends email. When the
artist asks for a pick on their calendar, the assistant creates the entry
through the client's Calendar connector, where the artist can see and approve
it, then records that with `events on-calendar` so the banner marks it.

Earlier versions synced a calendar and mailed a weekly digest using a
separately authorized direct Google sign-in. That worker is retired. Calendar
entries it created remain in the artist's calendar.

## Scheduled scans

On macOS, `bin/studio events background on` installs a per-user LaunchAgent
that runs `bin/studio events run` hourly while the artist is signed in. The
command exits at once unless a scan is due. It does not wake a sleeping Mac;
it catches up after wake. `background off` removes it.

The plist and its log live in the external `events/` directory; only a symlink
with a generic service name lives in `~/Library/LaunchAgents/`. The installer
never touches an unrelated service. A cross-process lock keeps a scheduled
scan and a session-start refresh from overlapping, and state writes are atomic
and private.

Without the scheduled job, or on other systems, the session-start refresh is
enough for someone who opens the repo regularly. `bin/studio events run` can
also be scheduled with the operating system's own scheduler.
