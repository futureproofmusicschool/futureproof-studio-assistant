# Event discovery

Settings → Event discovery controls a personal concert search: area, musical
interests, time zone, scan interval, look-ahead window, calendar destination, and
weekly email schedule. Configuration and all receipts live in `events/` under
the external student-data directory. No personal search profile is shipped in
the public repository. New installations start paused.

## Discovery and welcome summary

The server checks every five minutes. When a scan is due, Gemini uses Google
Search to find current listings, then the app fetches public HTTPS pages and
extracts individual events. Downloads use the same address checks, redirect
validation, size limits, and deadlines as the reference shelf. Pages are
untrusted reference data. Each accepted event needs quoted date evidence with
a year, quoted start-time evidence, an in-area match, and a musical relevance
score. Source links and match reasons accompany every pick. Listings without
provable dates and times are skipped; this can exclude pages rendered only by
JavaScript or listings hidden behind ticket-site protections.

A welcome summary appears once per browser-window session, across the app's
tabs. It lists the next three saved picks and the last scan date. The current
picks also enter the assistant's text and voice context. Settings lists every
saved pick, connection errors, and the last successful scan and digest.
Hiding a pick removes it from summaries and email; an existing calendar entry
is left for the artist to edit or delete. Changing the area, interests, time
zone, or search window clears local picks and requests a new scan; it does not
delete existing calendar history.

Search and extraction consume the configured Gemini API key and may incur
model and search charges. One failed source does not stop the other sources.
Failed scans keep existing picks and retry after an hour. An empty scan is not
proof that previously discovered events were cancelled. Always check the
linked listing before going.

## Google setup

Background jobs use direct Google OAuth with offline access. Ordinary connector
hosts can require interactive approvals; the worker never approves those on
the artist's behalf. The conversation's Google connector selection can stay
on Automatic. Event discovery does not change outreach email into automatic
sending.

1. Create a **Desktop app** OAuth client in a Google Cloud project. Enable the
   **Google Calendar API** and **Gmail API**. Follow the direct-Google client
   setup in [Google services setup](google-setup.md).
2. In Settings → Google services → **Set up Google for background events**,
   save the downloaded OAuth client JSON. The secret stays in the external
   data directory.
3. In Event discovery, select **Connect Google for events and email**. Grant
   the requested calendar and email permissions in Google's consent screen.
   The refresh token remains on this machine. A test-mode consent screen can
   limit refresh-token lifetime; use Google's appropriate production setup for
   long-running access.
4. Save the search and enable discovery. Use **Scan now** for an immediate
   check. The weekly digest begins at the next chosen day and time.

The event-only authorization adds `calendar.app.created`, `calendar.events`,
`calendar.calendarlist.readonly`, and `gmail.send`. These are optional services;
the ordinary Google connect flow does not request them. Calendar-list access
lets the worker find its managed calendar again after an interrupted create.

The default destination is a separate **Suggested events** calendar; the main
calendar is optional. Entries are tentative and transparent, with no reminders
or guests. No invitations are sent. End times use an explicitly labeled
two-hour estimate. Deterministic event IDs reconcile ambiguous insert results;
receipts avoid repeated writes. Only entries carrying this worker's private
ownership marker can be updated. The artist can edit or delete suggestions
in Google Calendar.

The only automatic email operation sends the weekly event digest to the
verified connected account itself. No recipient input or general email-send
tool is exposed to the conversation. Email intent is persisted before sending.
An ambiguous response is shown in Settings and never automatically resent for
that period. This prefers a missed digest over duplicate mail. A restart or
wake catches up the latest missed weekly period once, rather than emailing a
backlog of old digests. A digest includes the last scan time and warns when a
refresh failed.

## Running with the app closed

On macOS, **Enable background startup** installs a user LaunchAgent. It checks
every five minutes while the artist is signed in. It reuses a healthy local
server or starts a production server without opening a window. The desktop
app can attach to that server. Pausing event discovery stops scans, calendar
writes, and digests. Removing background startup stops future automatic
launches; an already running server continues until stopped.

Background startup requires a current production build (`npm run build
--prefix app`). Rebuild after changing application code. The worker does not
wake a sleeping Mac; it catches up after wake. Outside macOS, run the app
server under the operating system's service manager or leave it running.

The LaunchAgent plist and logs live in the external `events/` directory. Only
a symlink with a generic service name lives in `~/Library/LaunchAgents/`.
Settings installs and removes that link without changing unrelated services.
The worker uses an exclusive process lock across manual and scheduled runs.
State writes are atomic and private. No Google tokens, search profiles,
event history, or machine-specific paths belong in the checkout.
