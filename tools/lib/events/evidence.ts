import { eventIdentity, publicEventUrl } from "./logic";
import type { EventPreferences, SuggestedEvent } from "./types";

export function cleanSource(html: string) {
  // Preserve structured Event data before removing executable page content.
  const structured = Array.from(html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)).map((match) => match[1]).join("\n");
  const text = html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&quot;|&#34;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim();
  return `${structured.slice(0, 30_000)}\n${text.slice(0, 55_000)}`;
}

const compact = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
function quoteExists(quote: string, source: string) { return quote.length >= 4 && compact(source).includes(compact(quote)); }

/** Require the reported local date and time to actually appear in quoted source text. */
function dateMatches(quote: string, start: Date, timeZone: string) {
  const q = compact(quote);
  const p = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(start);
  const get = (key: Intl.DateTimeFormatPartTypes) => p.find((part) => part.type === key)!.value;
  const y = get("year"), m = get("month"), d = get("day");
  if (q.includes(`${y}-${m}-${d}`)) return true;
  if (!q.includes(y)) return false; // Do not infer an event year from an old listing.
  const month = new Intl.DateTimeFormat("en-US", { timeZone, month: "long" }).format(start).toLowerCase();
  if (new RegExp(`\\b${month.slice(0, 3)}[a-z]*\\.?\\s+0?${Number(d)}(?:st|nd|rd|th)?\\b`).test(q)) return true;
  if (new RegExp(`\\b0?${Number(d)}(?:st|nd|rd|th)?\\s+${month.slice(0, 3)}[a-z]*\\b`).test(q)) return true;
  return new RegExp(`\\b0?${Number(m)}[/-]0?${Number(d)}[/-](?:${y}|${y.slice(2)})\\b`).test(q);
}

function timeMatches(quote: string, iso: string, timeZone: string) {
  const q = compact(quote).replace(/\./g, "");
  // An exact ISO timestamp is the strongest evidence (e.g. schema.org Event).
  if (q.includes(iso.toLowerCase())) return true;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(iso));
  const get = (key: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === key)!.value.toLowerCase();
  const h = get("hour"), m = get("minute"), meridiem = get("dayPeriod");
  return new RegExp(`\\b0?${h}${m === "00" ? "(?::00)?" : `:${m}`}\\s*${meridiem}\\b`).test(q);
}

export function verifyExtractedEvent(value: unknown, source: string, sourceUrl: string, p: EventPreferences, now: Date): SuggestedEvent | null {
  if (!value || typeof value !== "object") return null;
  const e = value as Record<string, unknown>;
  for (const key of ["title", "venue", "start", "reason", "dateEvidence", "timeEvidence"] as const) {
    if (typeof e[key] !== "string" || !e[key].trim() || e[key].length > (key.endsWith("Evidence") ? 2000 : 1000)) return null;
  }
  if (e.inArea !== true || typeof e.relevance !== "number" || e.relevance < 0.8 || e.cancelled === true) return null;
  const start = e.start as string;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:\d\d)$/.test(start)) return null;
  const stamp = Date.parse(start);
  if (!Number.isFinite(stamp) || stamp <= now.getTime() || stamp > now.getTime() + p.lookAheadDays * 86_400_000) return null;
  // ISO offsets must agree with the configured venue time zone, including DST.
  const local = new Intl.DateTimeFormat("sv-SE", { timeZone: p.timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(stamp)).replace(" ", "T");
  if (local !== start.slice(0, 16)) return null;
  const dateEvidence = e.dateEvidence as string, timeEvidence = e.timeEvidence as string;
  if (!quoteExists(dateEvidence, source) || !quoteExists(timeEvidence, source)) return null;
  if (!dateMatches(dateEvidence, new Date(stamp), p.timeZone) || !timeMatches(timeEvidence, start, p.timeZone)) return null;
  if (!compact(source).includes(compact(e.title as string))) return null;
  const url = publicEventUrl(sourceUrl);
  if (!url) return null;
  // Duration is deliberately labeled as an estimate unless supported by source data.
  const end = new Date(stamp + 2 * 3_600_000).toISOString();
  return {
    id: eventIdentity(e.title as string, e.venue as string, start), title: (e.title as string).trim(), venue: (e.venue as string).trim(),
    start, end, endEstimated: true, sourceUrl: url, reason: (e.reason as string).trim(),
    dateEvidence, timeEvidence, verifiedAt: now.toISOString(),
  };
}
