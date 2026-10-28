"use client";

import { useEffect, useState } from "react";
import { clientFetch } from "@/lib/client-requests";
import { upcoming } from "@/lib/events/client";
import type { EventPreferences, EventStatus } from "@/lib/events/types";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
async function readResponse(response: Response) {
  const data = await response.json() as EventStatus & { error?: string };
  if (!response.ok) throw new Error(data.error || "Event discovery could not complete that request.");
  return data;
}

export function EventDiscoveryPanel() {
  const [status, setStatus] = useState<EventStatus | null>(null);
  const [draft, setDraft] = useState<EventPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load(initial = false) {
      try {
        const data = await readResponse(await fetch("/api/events", { cache: "no-store" }));
        if (!active) return;
        setStatus(data);
        if (initial) setDraft({ ...data.preferences, ...(!data.preferences.location ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}) });
      } catch (caught) { if (active) setError(caught instanceof Error ? caught.message : "Could not load event settings."); }
    }
    void load(true);
    const timer = setInterval(() => void load(), 20_000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  async function scan() {
    setScanning(true); setError(""); setNotice("");
    try {
      const data = await readResponse(await clientFetch("/api/events/run?scan=1", { method: "POST" }));
      setStatus(data);
      if (data.scanError) setError(data.scanError);
      else setNotice("Scan finished. Verified picks are listed below.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "The scan could not complete."); }
    finally { setScanning(false); }
  }

  async function save() {
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await readResponse(await clientFetch("/api/events", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) }));
      setStatus(data); setDraft(data.preferences); setNotice(data.preferences.enabled ? "Saved. Discovery runs automatically while the app server is running." : "Event discovery is paused.");
      if (data.preferences.enabled) {
        // The server also polls; this makes an enabled feature useful immediately.
        void clientFetch("/api/events/run", { method: "POST" }).then(readResponse).then(setStatus).catch(() => {});
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not save event settings."); }
    finally { setBusy(false); }
  }

  async function hide(id: string) {
    setBusy(true); setError("");
    try { setStatus(await readResponse(await clientFetch("/api/events", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dismissId: id }) }))); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not hide that pick."); }
    finally { setBusy(false); }
  }

  function update<K extends keyof EventPreferences>(key: K, value: EventPreferences[K]) { setDraft((current) => current && { ...current, [key]: value }); }

  async function setBackground(enabled: boolean) {
    setBackgroundBusy(true); setError("");
    try {
      const response = await clientFetch("/api/events/background", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) });
      const body = await response.json() as { available: boolean; installed: boolean; error?: string };
      if (!response.ok) throw new Error(body.error || "Could not change background startup.");
      setStatus((current) => current && { ...current, background: body });
      setNotice(enabled ? "Background startup enabled. Checks continue after closing the app, while this Mac is awake and signed in." : "Automatic startup removed. An already running server continues until stopped.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not change background startup."); }
    finally { setBackgroundBusy(false); }
  }

  if (!status || !draft) return <section className="settings-block" id="event-discovery"><h2>Event discovery</h2><p role="status">{error || "Loading event discovery…"}</p></section>;
  const picks = upcoming(status.events, status.preferences);
  const warnings = Array.from(new Set([error, status.scanError, status.calendarError, status.digestError].filter((value): value is string => Boolean(value))));

  return <section className="settings-block event-discovery" id="event-discovery">
    <div className="events-heading"><div><p className="eyebrow">Out in the world</p><h2>Event discovery</h2></div><span className="events-state">{status.running ? "Checking listings…" : status.preferences.enabled ? "On" : "Paused"}</span></div>
    <p className="settings-block-hint">Find concerts that fit your taste. Get a welcome summary, optional Google Calendar suggestions, and a weekly email.</p>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label className="events-toggle"><input type="checkbox" checked={draft.enabled} onChange={(e) => update("enabled", e.target.checked)} /> Discover events automatically</label>
      <div className="events-fields">
        <label>City or area<input value={draft.location} maxLength={200} placeholder="City or region" onChange={(e) => update("location", e.target.value)} required={draft.enabled} /></label>
        <label>Time zone<input value={draft.timeZone} list="event-time-zones" onChange={(e) => update("timeZone", e.target.value)} required /></label>
        <datalist id="event-time-zones">{["America/Los_Angeles", "America/New_York", "Europe/London", "UTC"].map((zone) => <option key={zone} value={zone} />)}</datalist>
        <label className="events-wide">Your musical interests<textarea rows={3} maxLength={4000} value={draft.interests} placeholder="Genres, artists, venues, and what makes a show interesting to you…" onChange={(e) => update("interests", e.target.value)} required={draft.enabled} /></label>
        <label>Scan every<select value={draft.scanHours} onChange={(e) => update("scanHours", Number(e.target.value))}><option value={6}>6 hours</option><option value={12}>12 hours</option><option value={24}>Day</option><option value={48}>2 days</option><option value={168}>Week</option></select></label>
        <label>Look ahead<select value={draft.lookAheadDays} onChange={(e) => update("lookAheadDays", Number(e.target.value))}><option value={14}>2 weeks</option><option value={30}>30 days</option><option value={45}>45 days</option><option value={60}>60 days</option><option value={90}>90 days</option></select></label>
        <label>Maximum picks<input type="number" min={1} max={30} value={draft.maxSuggestions} onChange={(e) => update("maxSuggestions", Number(e.target.value))} /></label>
      </div>
      <fieldset><legend>Google Calendar</legend>
        <label className="events-toggle"><input type="checkbox" checked={draft.calendarEnabled} onChange={(e) => update("calendarEnabled", e.target.checked)} /> Add suggested events automatically</label>
        <label>Destination<select value={draft.calendarTarget} onChange={(e) => update("calendarTarget", e.target.value as EventPreferences["calendarTarget"])}><option value="suggestions">Separate “Suggested events” calendar</option><option value="primary">My main calendar</option></select></label>
        <p className="settings-block-hint">Picks are marked suggested and leave your time free. No invitations are sent. Unknown end times use a labeled two-hour estimate.</p>
      </fieldset>
      <fieldset><legend>Weekly email</legend>
        <label className="events-toggle"><input type="checkbox" checked={draft.digestEnabled} onChange={(e) => update("digestEnabled", e.target.checked)} /> Send me a weekly digest</label>
        <div className="events-fields"><label>Day<select value={draft.digestDay} onChange={(e) => update("digestDay", Number(e.target.value))}>{DAYS.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label><label>Time<input type="time" value={draft.digestTime} onChange={(e) => update("digestTime", e.target.value)} required /></label></div>
        <p className="settings-block-hint">Sent only to {status.google.email || "the Google account you connect below"}, in the time zone above. Starts at the next scheduled time.</p>
      </fieldset>
      <div className="events-actions"><button type="submit" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button><button type="button" disabled={scanning || status.running || !status.preferences.enabled} onClick={() => void scan()}>{scanning || status.running ? "Checking listings…" : "Scan now"}</button></div>
    </form>
    <div className="events-connection"><strong>Automatic Google access</strong>
      <p>{status.google.calendar ? "Calendar connected." : "Calendar permission needed."} {status.google.digest ? "Weekly email connected." : "Weekly email permission needed."}</p>
      <p className="settings-block-hint">Background jobs use a direct Google connection so they can run without interactive connector approvals. This is separate from the conversation’s draft-only email tools. Enable the Calendar and Gmail APIs in your Google project.</p>
      {status.google.configured ? <a href="/api/google/auth/start?services=calendar,digest" target="_blank" rel="noreferrer">{status.google.calendar && status.google.digest ? "Reconnect Google for events" : "Connect Google for events and email"}</a> : <p className="settings-block-hint">First add a Google OAuth client under Google services → Advanced direct Google. You can keep your usual connector host selected.</p>}
    </div>
    <p className="events-meta">Last successful scan: {status.lastScan ? new Date(status.lastScan).toLocaleString() : "Not yet"}<br />Last confirmed digest: {status.lastDigest ? new Date(status.lastDigest).toLocaleString() : "Not yet"}</p>
    <div className="events-connection"><strong>Background startup</strong>
      <p className="settings-block-hint">Scans use your Gemini key and live web search, which incur API costs. With background startup enabled, this Mac checks even after you close the app. It needs to be awake, online, and signed in. Missed checks catch up after sleep.</p>
      {status.background.available ? <button type="button" disabled={backgroundBusy} onClick={() => void setBackground(!status.background.installed)}>{backgroundBusy ? "Updating…" : status.background.installed ? "Remove background startup" : "Enable background startup"}</button> : <p className="settings-block-hint">Keep the app server running for scheduled checks. Automatic startup controls are available on macOS.</p>}
    </div>
    {warnings.map((warning) => <p className="events-warning" role="alert" key={warning}>{warning}</p>)}
    {notice ? <p role="status" className="events-notice">{notice}</p> : null}
    <div className="events-picks"><h3>Upcoming picks <span>{picks.length}</span></h3>
      {!picks.length ? <p className="settings-block-hint">No verified upcoming events yet. Save your search and run a scan to get started.</p> : <ul>{picks.map((event) => <li key={event.id}>
        <div><a href={event.sourceUrl} target="_blank" rel="noreferrer">{event.title}</a><p>{new Intl.DateTimeFormat(undefined, { timeZone: status.preferences.timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(event.start))} · {event.venue}</p><p>{event.reason}</p>{event.calendar ? <a href={event.calendar.url} target="_blank" rel="noreferrer">View in Calendar</a> : <small>{status.preferences.calendarEnabled ? "Calendar sync pending" : "Calendar sync off"}</small>}</div>
        <button type="button" disabled={busy} onClick={() => void hide(event.id)} aria-label={`Hide ${event.title}`}>Hide</button>
      </li>)}</ul>}
      {picks.length ? <p className="settings-block-hint">Hide removes a pick from welcome summaries and digests. Any existing calendar entry stays yours to edit or remove.</p> : null}
    </div>
  </section>;
}
