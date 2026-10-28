import { google } from "googleapis";
import { getAuthorizedGoogleClient, getGoogleConnectionStatus } from "../google/auth";
import { GOOGLE_SERVICE_SCOPES } from "../google/config";
import { buildGmailRawMessage } from "../google/gmail-message";
import { hash } from "./logic";
import type { EventPreferences, EventState, SuggestedEvent } from "./types";

export function eventGoogleStatus() {
  const status = getGoogleConnectionStatus();
  return { configured: status.configured, calendar: status.connected && status.services.calendar, digest: status.connected && status.services.digest, email: status.email };
}

export async function eventAccount(service: "calendar" | "digest") {
  const auth = await getAuthorizedGoogleClient(GOOGLE_SERVICE_SCOPES[service]);
  const status = getGoogleConnectionStatus();
  if (!status.email) throw new Error("Reconnect Google so event discovery can verify the connected account.");
  return { auth, email: status.email, key: hash(status.email.toLowerCase()) };
}

export async function suggestionCalendar(state: EventState, account: Awaited<ReturnType<typeof eventAccount>>) {
  if (state.preferences.calendarTarget === "primary") return "primary";
  if (state.calendar?.account === account.key) return state.calendar.id;
  const calendar = google.calendar({ version: "v3", auth: account.auth });
  // Reconcile a successful create whose local receipt was lost.
  const marker = "Managed by Studio Assistant event discovery (v1). Suggested events, not bookings.";
  let pageToken: string | undefined;
  do {
    const response = await calendar.calendarList.list({ pageToken });
    const existing = response.data.items?.find((item) => item.description === marker && item.accessRole === "owner" && item.id);
    if (existing?.id) return existing.id;
    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);
  const response = await calendar.calendars.insert({ requestBody: { summary: "Suggested events", description: marker, timeZone: state.preferences.timeZone } });
  if (!response.data.id) throw new Error("Google did not confirm the suggestions calendar. Check Google Calendar before retrying.");
  return response.data.id;
}

export async function syncSuggestedEvent(event: SuggestedEvent, calendarId: string, account: Awaited<ReturnType<typeof eventAccount>>, p: EventPreferences) {
  const calendar = google.calendar({ version: "v3", auth: account.auth });
  // Hex is a subset of Calendar's base32hex alphabet. The id is deterministic
  // across process restarts and ambiguous insert responses.
  const eventId = `fsa${event.id}`;
  const requestBody = {
    summary: `[Suggested] ${event.title}`,
    description: `${event.reason}\n\nSource: ${event.sourceUrl}\nVerified: ${event.verifiedAt}\n\nSuggested event, not a booking. ${event.endEstimated ? "Calendar duration is an estimated two hours; check the listing for the actual end time." : ""}`,
    location: event.venue,
    start: { dateTime: event.start, timeZone: p.timeZone },
    end: { dateTime: event.end, timeZone: p.timeZone },
    transparency: "transparent", status: "tentative",
    reminders: { useDefault: false },
    extendedProperties: { private: { studioEvent: event.id } },
    source: { title: "Event listing", url: event.sourceUrl },
  };
  const existing = await calendar.events.get({ calendarId, eventId }).catch((error: unknown) => {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  });
  // A suggestion removed in Calendar stays removed.
  if (existing?.data.status === "cancelled") return { dismissed: true as const, eventId, url: "" };
  let response;
  if (existing) {
    if (existing.data.extendedProperties?.private?.studioEvent !== event.id) throw new Error("A calendar event id is already in use by an unmanaged event.");
    response = await calendar.events.patch({ calendarId, eventId, sendUpdates: "none", requestBody });
  } else {
    try {
      response = await calendar.events.insert({ calendarId, sendUpdates: "none", requestBody: { id: eventId, ...requestBody } });
    } catch (error) {
      if ((error as { code?: number }).code !== 409) throw error;
      response = await calendar.events.get({ calendarId, eventId });
      if (response.data.extendedProperties?.private?.studioEvent !== event.id) throw new Error("An unmanaged calendar event already uses this id.");
    }
  }
  if (!response.data.id) throw new Error("Google did not confirm the calendar event. It will be reconciled on the next check.");
  return { dismissed: false as const, eventId: response.data.id, url: response.data.htmlLink ?? "https://calendar.google.com/" };
}

/** The only automatic send path: a digest to the verified account itself. */
export async function sendEventDigest(body: string, period: string, expectedAccount: string) {
  const account = await eventAccount("digest");
  if (account.key !== expectedAccount) throw new Error("The Google account changed during this digest. No email was sent.");
  const gmail = google.gmail({ version: "v1", auth: account.auth });
  const raw = await buildGmailRawMessage({ to: account.email, subject: `Your weekly event picks · ${period}`, body }, { messageId: `<events-${hash(`${account.key}:${period}`)}@fsa.invalid>` });
  const response = await gmail.users.messages.send({ userId: "me", requestBody: { raw } });
  if (!response.data.id) throw new Error("Gmail did not confirm digest delivery. Check Sent mail before taking further action.");
}
