"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { upcoming } from "@/lib/events/client";
import type { EventStatus } from "@/lib/events/types";

export function EventWelcome() {
  const [status, setStatus] = useState<EventStatus | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    let welcomed = false;
    const key = "studio-event-welcome";
    try { if (sessionStorage.getItem(key)) return; } catch { /* Storage can be disabled. */ }
    async function load() {
      try {
        const response = await fetch("/api/events", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json() as EventStatus;
        if (!active || !data.preferences.enabled) return;
        setStatus(data);
        if (!welcomed) {
          welcomed = true;
          setVisible(true);
          try { sessionStorage.setItem(key, "shown"); } catch { /* Still show this session. */ }
        }
      } catch { /* Event discovery must not block the conversation. */ }
    }
    void load();
    timer = setInterval(() => void load(), 30_000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  if (!visible || !status) return null;
  const picks = upcoming(status.events, status.preferences).slice(0, 3);
  return <aside className="event-welcome" aria-label="Upcoming event suggestions">
    <div className="events-heading"><strong>Coming up for you</strong><button type="button" onClick={() => setVisible(false)} aria-label="Dismiss event summary">Close</button></div>
    {picks.length ? <ul>{picks.map((event) => <li key={event.id}><a href={event.sourceUrl} target="_blank" rel="noreferrer">{event.title}</a><span>{new Intl.DateTimeFormat(undefined, { timeZone: status.preferences.timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(event.start))} · {event.venue}</span></li>)}</ul> : <p>{status.running ? "Checking current listings for your first picks…" : "No verified upcoming picks yet. Discovery checks listings automatically while the app is running."}</p>}
    <div className="events-welcome-footer"><small>{status.scanError ? "The latest scan failed; saved picks may be out of date." : status.lastScan ? `Last checked ${new Date(status.lastScan).toLocaleDateString()}. Suggestions, not bookings.` : "Waiting for the first scan."}</small><Link href="/settings#event-discovery">All picks & settings</Link></div>
  </aside>;
}
