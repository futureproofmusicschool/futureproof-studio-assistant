import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { atomicWrite, readJson } from "../lib/runtime/files.js";

test("atomic writes replace complete private files and do not hide corrupt JSON", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-atomic-test-"));
  try {
    const file = path.join(root, "state.json");
    assert.deepEqual(readJson(file, {}), {});
    atomicWrite(file, '{"value":1}'); atomicWrite(file, '{"value":2}');
    assert.deepEqual(readJson(file, {}), { value: 2 });
    assert.deepEqual(fs.readdirSync(root), ["state.json"]);
    if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    atomicWrite(file, "invalid");
    assert.throws(() => readJson(file, {}));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
