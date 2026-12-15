import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveDataRoot, externalDefaultRoot } from "../lib/runtime/config.js";

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-data-root-test-"));
  const repoRoot = path.join(root, "checkout");
  const homedir = path.join(root, "home");
  fs.mkdirSync(repoRoot, { recursive: true });
  fs.mkdirSync(homedir, { recursive: true });
  return { root, repoRoot, homedir, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("data folder order: env, pointer file, external folder with data, then my-studio", () => {
  const box = sandbox();
  try {
    const base = { repoRoot: box.repoRoot, homedir: box.homedir, platform: "darwin", env: {} };
    const external = externalDefaultRoot({ env: {}, platform: "darwin", homedir: box.homedir });

    // A new user: nothing anywhere, so the private folder lives inside the checkout.
    assert.deepEqual(resolveDataRoot(base), { path: path.join(box.repoRoot, "my-studio"), source: "in-checkout" });

    // An empty external folder (or one holding only Finder litter) is not an existing user.
    fs.mkdirSync(external, { recursive: true });
    fs.writeFileSync(path.join(external, ".DS_Store"), "");
    assert.equal(resolveDataRoot(base).source, "in-checkout");

    // An existing user keeps the external folder unchanged.
    fs.mkdirSync(path.join(external, "memory"));
    assert.deepEqual(resolveDataRoot(base), { path: external, source: "external" });

    // The pointer file wins over the external folder; relative paths resolve from the checkout.
    fs.writeFileSync(path.join(box.repoRoot, "studio-data.local.md"), "# Private studio data\n\ndata folder: `../elsewhere`\n");
    assert.deepEqual(resolveDataRoot(base), { path: path.join(box.root, "elsewhere"), source: "pointer" });

    // The environment variable wins over everything.
    const env = { STUDIO_ASSISTANT_DATA_DIR: path.join(box.root, "from-env") };
    assert.deepEqual(resolveDataRoot({ ...base, env }), { path: path.join(box.root, "from-env"), source: "env" });

    // A pointer file without a data folder line is ignored.
    fs.writeFileSync(path.join(box.repoRoot, "studio-data.local.md"), "nothing here\n");
    assert.equal(resolveDataRoot(base).source, "external");
  } finally {
    box.cleanup();
  }
});

test("external defaults follow each platform's per-user data folder", () => {
  assert.equal(
    externalDefaultRoot({ env: { APPDATA: "C:\\Users\\Artist\\AppData\\Roaming" }, platform: "win32", homedir: "C:\\Users\\Artist" }),
    path.join("C:\\Users\\Artist\\AppData\\Roaming", "Futureproof Studio Assistant"),
  );
  assert.equal(
    externalDefaultRoot({ env: {}, platform: "linux", homedir: "/home/artist" }),
    path.join("/home/artist", ".local", "share", "futureproof-studio-assistant"),
  );
});
