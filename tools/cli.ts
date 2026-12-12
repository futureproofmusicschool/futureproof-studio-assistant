/**
 * `bin/studio`: every studio tool the coding agent (or the artist, in a
 * terminal) can call. There is no server; each command reads and writes the
 * external data folder directly and prints plain text or JSON.
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawn } from "node:child_process";
import { DATA_ROOT, dataPath, ensureDataDirectory } from "./lib/paths";

const HELP = `Studio tools. Private data lives in: ${DATA_ROOT}

  studio brief                              Session-start banner (upcoming event picks)
  studio events list                        Saved picks as JSON, with short ids
  studio events status                      Preferences, last scan, errors, schedule
  studio events run [--force]               Scan now if due (or regardless with --force)
  studio events set key=value ...           location, interests, timeZone, scanHours,
                                            lookAheadDays, maxSuggestions, enabled
  studio events dismiss <id>                Hide a pick
  studio events on-calendar <id>            Record that a pick was added to a calendar
  studio events background on|off|status    Scheduled scan (macOS launchd)

  studio reference list                     Manuals on the shelf
  studio reference search "<query>" [doc]   Scored sections
  studio reference read <doc> [section]     One section with its neighbours
  studio reference add <https-url> [name]   Download an official manual to the shelf

  studio midi analyze <file.mid>            Key, chords, tempo, range

  studio pod <tool> ['<json args>']         POD HD preset tools (studio pod help)
  studio pod import <file.hbe>              Add a template to the private library
  studio pod verify <id> <export.hbe>       Compare a device readback byte for byte

  studio midi-control list                  Configured hardware and mapped parameters
  studio midi-control ports                 MIDI outputs this machine can see
  studio midi-control set <device> <parameter> <value>

  studio key gemini                         Save the Gemini API key (event scan only)
  studio where                              Print the data folder path
`;

const print = (value: unknown) => console.log(typeof value === "string" ? value : JSON.stringify(value, null, 2));

function need(value: string | undefined, what: string): string {
  if (!value) throw new Error(`Missing ${what}. Run \`bin/studio help\`.`);
  return value;
}

async function events(args: string[]) {
  const service = await import("./lib/events/service");
  const [command, ...rest] = args;
  switch (command) {
    case "list": return print(service.eventList());
    case "status": {
      const { events: saved, digests: _digests, ...status } = service.eventStatus();
      return print({ ...status, savedPicks: saved.length, scanDue: service.scanIsDue(service.eventStatus()) });
    }
    case "run": {
      const state = await service.runEvents(rest.includes("--force"));
      return print(state.preferences.enabled
        ? { lastScan: state.lastScan ?? null, scanError: state.scanError ?? null, savedPicks: state.events.length }
        : "Event discovery is off. Turn it on with `bin/studio events set enabled=true` after setting location and interests.");
    }
    case "set": {
      const numeric = new Set(["scanHours", "lookAheadDays", "maxSuggestions"]);
      const allowed = new Set(["location", "interests", "timeZone", "enabled", ...numeric]);
      const changes: Record<string, unknown> = {};
      for (const pair of rest) {
        const at = pair.indexOf("=");
        const key = pair.slice(0, at), value = pair.slice(at + 1);
        if (at < 1 || !allowed.has(key)) throw new Error(`Unknown setting "${pair}". Settable: ${Array.from(allowed).join(", ")}.`);
        changes[key] = key === "enabled" ? value === "true" : numeric.has(key) ? Number(value) : value;
      }
      if (!Object.keys(changes).length) throw new Error("Nothing to set. Example: bin/studio events set location=\"City, Region\" enabled=true");
      return print((await service.saveEventPreferences(changes)).preferences);
    }
    case "dismiss": await service.dismissEvent(need(rest[0], "a pick id")); return print("Hidden. An existing calendar entry is yours to keep or delete.");
    case "on-calendar": await service.markAddedToCalendar(need(rest[0], "a pick id")); return print("Recorded.");
    case "background": {
      const background = await import("./lib/events/background");
      if (rest[0] === "on") return print(await background.setEventBackground(true));
      if (rest[0] === "off") return print(await background.setEventBackground(false));
      return print(background.eventBackgroundStatus());
    }
    default: throw new Error("Unknown events command. Run `bin/studio help`.");
  }
}

/** Prints the banner at once, then refreshes stale picks without making the session wait. */
async function brief() {
  const service = await import("./lib/events/service");
  const banner = service.eventBanner();
  if (!banner) return;
  print(banner);
  try {
    const status = service.eventStatus();
    if (status.running || !service.scanIsDue(status)) return;
    const { studioCommand } = await import("./lib/events/background");
    ensureDataDirectory("events");
    const log = fs.openSync(dataPath("events", "background.log"), "a", 0o600);
    const [node, ...rest] = studioCommand("events", "run");
    spawn(node, rest, { detached: true, stdio: ["ignore", log, log] }).unref();
    fs.closeSync(log);
  } catch { /* The banner must never block or break a session. */ }
}

async function reference(args: string[]) {
  const shelf = await import("./lib/reference");
  const [command, ...rest] = args;
  switch (command) {
    case "list": return print(shelf.listReferenceDocs());
    case "search": return print(await shelf.searchReference(need(rest[0], "a search query"), rest[1]));
    case "read": return print(await shelf.readReferenceSection(need(rest[0], "a document name"), rest[1] === undefined ? undefined : Number(rest[1])));
    case "add": return print(await shelf.downloadReferenceManual({ url: need(rest[0], "an https URL"), name: rest[1] }));
    default: throw new Error("Unknown reference command. Run `bin/studio help`.");
  }
}

async function midi(args: string[]) {
  if (args[0] !== "analyze") throw new Error("Unknown midi command. Run `bin/studio help`.");
  const { describeMidi } = await import("./lib/midi/upload-analysis");
  print(describeMidi(fs.readFileSync(path.resolve(need(args[1], "a .mid file path")))));
}

function jsonArgs(text: string | undefined): Record<string, unknown> {
  if (!text) return {};
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Tool arguments must be a JSON object.");
  return parsed as Record<string, unknown>;
}

function toolResult(outcome: { result?: unknown; error?: string }) {
  if (outcome.error) throw new Error(outcome.error);
  print(outcome.result);
}

async function pod(args: string[]) {
  const tools = await import("./lib/pod-hd/tools");
  const [command, ...rest] = args;
  if (!command || command === "help") {
    return print(tools.POD_HD_FUNCTION_DECLARATIONS.map((tool) => `${tool.name}\n  ${tool.description}`).join("\n\n"));
  }
  if (command === "import") {
    const { savePreset } = await import("./lib/pod-hd/library");
    return print(savePreset(fs.readFileSync(path.resolve(need(rest[0], "a .hbe file path")))));
  }
  if (command === "verify") {
    const { verifyReadback } = await import("./lib/pod-hd/library");
    return print(verifyReadback(need(rest[0], "a preset id"), fs.readFileSync(path.resolve(need(rest[1], "the exported .hbe file path")))));
  }
  if (!tools.isPodHdTool(command)) throw new Error("Unknown POD HD tool. Run `bin/studio pod help`.");
  toolResult(await tools.runPodHdTool(command, jsonArgs(rest[0])));
}

async function midiControl(args: string[]) {
  const [command, ...rest] = args;
  if (command === "ports") {
    const { systemMidiTransport } = await import("./lib/midi-control/transport");
    return print(await systemMidiTransport.outputs());
  }
  const tools = await import("./lib/midi-control/tools");
  if (command === "list") return toolResult(await tools.runMidiControlTool("list_midi_devices", {}));
  if (command === "set") {
    return toolResult(await tools.runMidiControlTool("set_midi_parameter", {
      device_id: need(rest[0], "a device id"), parameter: need(rest[1], "a parameter name"), value: Number(need(rest[2], "a value")),
    }));
  }
  throw new Error("Unknown midi-control command. Run `bin/studio help`.");
}

/** Keys are typed or piped straight into the private .env, never passed as an argument or echoed. */
async function key(args: string[]) {
  if (args[0] !== "gemini") throw new Error("Only `bin/studio key gemini` is supported.");
  const { writeGeminiApiKey } = await import("./lib/env");
  let value: string;
  if (process.stdin.isTTY) {
    const prompt = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const muted = prompt as unknown as { _writeToOutput: (text: string) => void };
    process.stdout.write("Paste your Gemini API key and press Return (it will not be shown): ");
    muted._writeToOutput = () => {};
    value = await new Promise<string>((resolve) => prompt.question("", resolve));
    prompt.close();
    process.stdout.write("\n");
  } else {
    value = fs.readFileSync(0, "utf8");
  }
  writeGeminiApiKey(value);
  print("Saved to the private data folder.");
}

async function main() {
  const [group, ...args] = process.argv.slice(2);
  switch (group) {
    case undefined: case "help": case "--help": case "-h": return print(HELP);
    case "brief": return brief();
    case "events": return events(args);
    case "reference": return reference(args);
    case "midi": return midi(args);
    case "pod": return pod(args);
    case "midi-control": return midiControl(args);
    case "key": return key(args);
    case "where": return print(DATA_ROOT);
    default: throw new Error(`Unknown command "${group}". Run \`bin/studio help\`.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "The studio tool failed.");
  process.exitCode = 1;
});
