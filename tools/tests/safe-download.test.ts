import assert from "node:assert/strict";
import test from "node:test";
import { isPublicInternetAddress, sanitizeInternetFilename } from "../lib/safe-download";

test("internet downloads reject local, private, metadata, and documentation addresses", () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "172.16.4.2",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "198.51.100.2",
    "::1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "ff02::1",
  ]) assert.equal(isPublicInternetAddress(address), false, address);
  assert.equal(isPublicInternetAddress("8.8.8.8"), true);
  assert.equal(isPublicInternetAddress("2606:4700:4700::1111"), true);
});

test("download filenames are flattened, sanitized, bounded, and non-executable", () => {
  assert.equal(sanitizeInternetFilename("../../cover art?.png"), "cover art-.png");
  assert.equal(sanitizeInternetFilename("folder\\notes.txt"), "notes.txt");
  assert.throws(() => sanitizeInternetFilename("installer.dmg"), /not allowed/);
  assert.ok(sanitizeInternetFilename(`${"a".repeat(220)}.txt`).length <= 180);
});
