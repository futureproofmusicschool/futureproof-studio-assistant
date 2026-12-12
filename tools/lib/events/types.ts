export type EventPreferences = {
  enabled: boolean;
  location: string;
  interests: string;
  timeZone: string;
  scanHours: number;
  lookAheadDays: number;
  maxSuggestions: number;
  calendarEnabled: boolean;
  calendarTarget: "suggestions" | "primary";
  digestEnabled: boolean;
  digestDay: number;
  digestTime: string;
};

export const DEFAULT_EVENT_PREFERENCES: EventPreferences = {
  enabled: false, location: "", interests: "", timeZone: "UTC",
  scanHours: 24, lookAheadDays: 45, maxSuggestions: 12,
  calendarEnabled: true, calendarTarget: "suggestions",
  digestEnabled: true, digestDay: 1, digestTime: "09:00",
};

export type SuggestedEvent = {
  id: string;
  title: string;
  venue: string;
  start: string;
  end: string;
  endEstimated: boolean;
  sourceUrl: string;
  reason: string;
  dateEvidence: string;
  timeEvidence: string;
  verifiedAt: string;
  dismissed?: boolean;
  /** Set when the agent has put this pick on a calendar through its own connector. */
  addedToCalendar?: string;
  calendar?: { account: string; calendarId: string; eventId: string; url: string; fingerprint: string };
};

export type EventState = {
  version: 1;
  preferences: EventPreferences;
  events: SuggestedEvent[];
  lastAttempt?: string;
  lastScan?: string;
  scanError?: string;
  calendarError?: string;
  digestError?: string;
  lastDigest?: string;
  digestStartedAt?: string;
  digests: Record<string, { status: "attempted" | "sent"; at: string }>;
  calendar?: { account: string; id: string };
};

export type EventStatus = EventState & {
  running: boolean;
  background: { available: boolean; installed: boolean; current: boolean };
};
