const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

/** The checkout root: this file lives at tools/lib/runtime/config.js. */
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

/** Folder name for private data kept inside the checkout (git-ignored). */
const IN_CHECKOUT_DIR = "my-studio";
const POINTER_FILE = "studio-data.local.md";

/** The per-user application-data folder older versions always used. */
function externalDefaultRoot({ env = process.env, platform = process.platform, homedir = os.homedir() } = {}) {
  if (platform === "darwin") {
    return path.join(homedir, "Library", "Application Support", "Futureproof Studio Assistant");
  }
  if (platform === "win32") {
    return path.join(env.APPDATA || path.join(homedir, "AppData", "Roaming"), "Futureproof Studio Assistant");
  }
  return path.join(env.XDG_DATA_HOME || path.join(homedir, ".local", "share"), "futureproof-studio-assistant");
}

/** True when the folder exists and holds anything besides Finder litter. */
function hasData(directory) {
  try {
    return fs.readdirSync(directory).some((name) => name !== ".DS_Store");
  } catch {
    return false;
  }
}

/** The path named by `data folder: ...` in the checkout's ignored pointer file, if any. */
function pointerRoot(repoRoot) {
  let source;
  try {
    source = fs.readFileSync(path.join(repoRoot, POINTER_FILE), "utf8");
  } catch {
    return null;
  }
  const match = source.match(/^\s*data folder:\s*(.+?)\s*$/im);
  if (!match) return null;
  const value = match[1].replace(/^[`"']+|[`"']+$/g, "").trim();
  return value ? path.resolve(repoRoot, value) : null;
}

/**
 * Where the artist's private data lives, in this order:
 * 1. STUDIO_ASSISTANT_DATA_DIR;
 * 2. the folder named in the checkout's ignored `studio-data.local.md`;
 * 3. the external per-user default, but only if it already holds data
 *    (existing users keep their folder unchanged);
 * 4. `my-studio/` inside the checkout (git-ignored), for everyone else.
 */
function resolveDataRoot({ env = process.env, repoRoot = REPO_ROOT, platform = process.platform, homedir = os.homedir() } = {}) {
  const override = env.STUDIO_ASSISTANT_DATA_DIR?.trim();
  if (override) return { path: path.resolve(override), source: "env" };

  const pointer = pointerRoot(repoRoot);
  if (pointer) return { path: pointer, source: "pointer" };

  const external = externalDefaultRoot({ env, platform, homedir });
  if (hasData(external)) return { path: external, source: "external" };

  return { path: path.join(repoRoot, IN_CHECKOUT_DIR), source: "in-checkout" };
}

function defaultDataRoot() {
  return resolveDataRoot().path;
}

function parseEnv(source) {
  const values = {};

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;

    let value = match[2].trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    values[match[1]] = value;
  }

  return values;
}

module.exports = { defaultDataRoot, resolveDataRoot, externalDefaultRoot, hasData, parseEnv, IN_CHECKOUT_DIR };
