// A small launchd entry point. It can reuse the desktop server or start the
// production server headlessly, so a closed app does not stop scheduled work.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { probeServer } from "../desktop/server-probe.mjs";
import { resolveProductionBuild } from "../desktop/production-build.mjs";
import runtimeConfig from "../app/lib/runtime/config.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = runtimeConfig.defaultDataRoot();
const port = Number(process.env.PORT || 3017);
try {
  const state = JSON.parse(fs.readFileSync(path.join(dataRoot, "events", "state.json"), "utf8"));
  if (!state.preferences?.enabled) process.exit(0);
  let status = await probeServer({ port });
  if (status === "empty") {
    const distDir = resolveProductionBuild(path.join(root, "app"));
    const log = fs.openSync(path.join(dataRoot, "events", "background.log"), "a", 0o600);
    const child = spawn(process.execPath, [path.join(root, "app", "server.js")], {
      cwd: path.join(root, "app"), detached: true, stdio: ["ignore", log, log],
      env: { ...process.env, NODE_ENV: "production", STUDIO_NEXT_DIST_DIR: distDir },
    });
    child.on("error", () => { console.error("The background app server could not start."); process.exitCode = 1; });
    child.unref();
    fs.closeSync(log);
    for (let attempt = 0; attempt < 60; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      status = await probeServer({ port });
      if (status === "studio") break;
    }
  }
  if (status !== "studio") throw new Error("The app port is occupied or the background server did not become ready.");
  const response = await fetch(`http://127.0.0.1:${port}/api/events/run`, { method: "POST", signal: AbortSignal.timeout(900_000) });
  if (!response.ok && response.status !== 409) throw new Error("The background event check did not complete. Check Event discovery in Settings.");
  await response.arrayBuffer();
} catch (error) {
  if (error?.code !== "ENOENT") {
    console.error(error instanceof Error ? error.message : "The background event check failed.");
    process.exitCode = 1;
  }
}
