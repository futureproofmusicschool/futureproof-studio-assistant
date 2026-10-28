import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dataPath, DATA_ROOT, ensureDataDirectory, REPO_ROOT } from "../paths";
import { atomicWrite } from "../runtime/files.js";
import { resolveProductionBuild } from "../../../desktop/production-build.mjs";

const run = promisify(execFile);
const LABEL = "com.studio-assistant.event-discovery";
const PLIST_NAME = `${LABEL}.plist`;
const agentPath = () => path.join(os.homedir(), "Library", "LaunchAgents", PLIST_NAME);
const plistPath = () => dataPath("events", PLIST_NAME);
const domain = () => `gui/${process.getuid!()}`;
const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export function eventBackgroundStatus() {
  let installed = false;
  if (process.platform === "darwin") {
    try { installed = fs.lstatSync(agentPath()).isSymbolicLink() && fs.readlinkSync(agentPath()) === plistPath(); } catch { /* Not installed. */ }
  }
  return { available: process.platform === "darwin", installed };
}

export async function setEventBackground(enabled: boolean) {
  if (process.platform !== "darwin") throw new Error("Automatic startup is available on macOS. On other systems, keep the app server running for scheduled checks.");
  if (enabled) {
    resolveProductionBuild(path.join(REPO_ROOT, "app"));
    ensureDataDirectory("events");
    fs.closeSync(fs.openSync(dataPath("events", "background.log"), "a", 0o600));
    fs.mkdirSync(path.dirname(agentPath()), { recursive: true });
    try {
      const stat = fs.lstatSync(agentPath());
      if (!stat.isSymbolicLink() || fs.readlinkSync(agentPath()) !== plistPath()) throw new Error("A different background service already uses this name. It was left untouched.");
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    const env = { STUDIO_ASSISTANT_DATA_DIR: DATA_ROOT, PORT: process.env.PORT || "3017", PATH: process.env.PATH || "/usr/bin:/bin" };
    atomicWrite(plistPath(), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(path.join(REPO_ROOT, "scripts", "run-event-check.mjs"))}</string></array>
<key>WorkingDirectory</key><string>${xml(path.join(REPO_ROOT, "app"))}</string>
<key>EnvironmentVariables</key><dict>${Object.entries(env).map(([key, value]) => `<key>${key}</key><string>${xml(value)}</string>`).join("")}</dict>
<key>RunAtLoad</key><true/><key>StartInterval</key><integer>300</integer>
<key>AbandonProcessGroup</key><true/>
<key>StandardOutPath</key><string>${xml(dataPath("events", "background.log"))}</string>
<key>StandardErrorPath</key><string>${xml(dataPath("events", "background.log"))}</string>
</dict></plist>\n`);
    if (!eventBackgroundStatus().installed) fs.symlinkSync(plistPath(), agentPath());
    await run("/bin/launchctl", ["bootout", `${domain()}/${LABEL}`], { timeout: 10_000 }).catch(() => {});
    try { await run("/bin/launchctl", ["bootstrap", domain(), agentPath()], { timeout: 10_000 }); }
    catch { throw new Error("macOS could not start the background service. Check Login Items & Extensions in System Settings, then retry."); }
  } else {
    if (!eventBackgroundStatus().installed) return eventBackgroundStatus();
    await run("/bin/launchctl", ["bootout", `${domain()}/${LABEL}`], { timeout: 10_000 }).catch(() => {});
    fs.unlinkSync(agentPath());
    fs.unlinkSync(plistPath());
  }
  return eventBackgroundStatus();
}
