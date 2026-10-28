import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { shelveReferenceManual } from "../lib/reference";

test("downloaded manuals are private, searchable, provenance-backed, and deduplicated", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-reference-ingest-"));
  try {
    const bytes = Buffer.from("# Oscillator\n\nUse the shape control to select the waveform.\n", "utf8");
    const first = await shelveReferenceManual({
      bytes,
      finalUrl: "https://manufacturer.example/manuals/synth.md",
      filename: "synth-manual.md",
      mimeType: "text/markdown",
    }, root);
    assert.equal(first.doc, "synth-manual.md");
    assert.equal(first.searchable, true);
    assert.equal(first.duplicate, false);
    assert.equal(fs.statSync(path.join(root, first.doc)).mode & 0o777, 0o600);
    const provenance = JSON.parse(fs.readFileSync(path.join(root, ".sources", `${first.sha256}.json`), "utf8"));
    assert.equal(provenance.sourceUrl, "https://manufacturer.example/manuals/synth.md");
    assert.equal(provenance.doc, first.doc);

    const duplicate = await shelveReferenceManual({
      bytes,
      finalUrl: "https://manufacturer.example/archive/synth.md",
      filename: "another-name.md",
      mimeType: "text/markdown",
    }, root);
    assert.equal(duplicate.doc, first.doc);
    assert.equal(duplicate.duplicate, true);

    const revision = await shelveReferenceManual({
      bytes: Buffer.from("# Oscillator\n\nA revised manual.\n", "utf8"),
      finalUrl: "https://manufacturer.example/manuals/synth-v2.md",
      filename: "synth-manual.md",
      mimeType: "text/markdown",
    }, root);
    assert.equal(revision.doc, "synth-manual-2.md");
    assert.equal(revision.duplicate, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("manual ingestion accepts only formats the reference shelf can extract", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-reference-ingest-"));
  try {
    await assert.rejects(
      shelveReferenceManual({
        bytes: Buffer.from("binary"),
        finalUrl: "https://manufacturer.example/manual.bin",
        filename: "manual.bin",
        mimeType: "application/octet-stream",
      }, root),
      /must be PDF, DOCX, Markdown, or plain text/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
