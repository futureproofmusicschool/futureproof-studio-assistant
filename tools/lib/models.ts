/**
 * Every model id the tools call, in one place. The coding agent does the
 * thinking in this repo; the only headless model call left is the scheduled
 * event scan, which runs on the artist's own Gemini key.
 */
export const EVENT_SCAN_MODEL = "gemini-4-neon";
