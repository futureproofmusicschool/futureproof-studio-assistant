import fs from "node:fs";
import { dataPath, ensureDataDirectory } from "../paths";
import { readJson, writeJson } from "../runtime/files.js";
import { DEFAULT_EVENT_PREFERENCES, type EventState } from "./types";
import { validateEventPreferences } from "./logic";

export function readEventState(): EventState {
  const state = readJson<EventState>(dataPath("events", "state.json"), {
    version: 1, preferences: { ...DEFAULT_EVENT_PREFERENCES }, events: [], digests: {},
  });
  if (state.version !== 1 || !Array.isArray(state.events) || !state.digests || typeof state.digests !== "object" || Array.isArray(state.digests)
    || Object.values(state.digests).some((entry) => !entry || !["sent", "attempted"].includes(entry.status) || !Number.isFinite(Date.parse(entry.at)))
    || state.events.some((event) => !event || !/^[a-f0-9]{64}$/.test(event.id) || typeof event.title !== "string" || typeof event.venue !== "string" || !Number.isFinite(Date.parse(event.start)) || !Number.isFinite(Date.parse(event.end)))
    || [state.lastAttempt, state.lastScan, state.lastDigest, state.digestStartedAt].some((stamp) => stamp !== undefined && !Number.isFinite(Date.parse(stamp)))) {
    throw new Error("Event discovery state is unreadable. It was left untouched to protect calendar and email retry records.");
  }
  state.preferences = validateEventPreferences(state.preferences);
  return state;
}

export function saveEventState(state: EventState) { writeJson(dataPath("events", "state.json"), state); }

export function eventWorkerRunning() {
  try {
    const pid = Number(fs.readFileSync(dataPath("events", "worker.lock"), "utf8"));
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch { return false; }
}

/** Cross-process lock: Next can serve manual and scheduled runs in different workers. */
export async function withEventLock<T>(operation: () => Promise<T>): Promise<T> {
  ensureDataDirectory("events");
  const lock = dataPath("events", "worker.lock");
  let fd: number;
  try { fd = fs.openSync(lock, "wx", 0o600); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    let pid: number;
    try { pid = Number(fs.readFileSync(lock, "utf8")); }
    catch { throw new Error("Event discovery is busy. Retry shortly."); }
    if (!Number.isInteger(pid) || pid <= 0) throw new Error("Event discovery is busy. Retry shortly.");
    try { process.kill(pid, 0); }
    catch (checkError) {
      if ((checkError as NodeJS.ErrnoException).code === "ESRCH") {
        fs.unlinkSync(lock);
        return withEventLock(operation);
      }
    }
    throw new Error("Event discovery is already running. Retry shortly.");
  }
  try {
    fs.writeFileSync(fd, String(process.pid));
    return await operation();
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
