import assert from "node:assert/strict";
import test from "node:test";
import {
  chatProgressMessage,
  parseCapabilityCategory,
  planChatTools,
  toolNamesForCategories,
} from "../lib/chat-tool-routing";

test("ordinary conversation starts without the full tool catalog", () => {
  const categories = planChatTools("What do you think of this arrangement idea?");
  assert.deepEqual(Array.from(categories), []);
  assert.equal(toolNamesForCategories(categories).size, 0);
  assert.equal(chatProgressMessage(categories), "Got it — I’m thinking through that now.");
});

test("general Ableton advice does not imply control of the live session", () => {
  assert.deepEqual(Array.from(planChatTools("What compressor should I use in Ableton?")), []);
  assert.deepEqual(Array.from(planChatTools("Recommend an effects chain for my track in Ableton.")), []);
});

test("an explicit Ableton session request exposes the Ableton family", () => {
  const categories = planChatTools("Check my current Ableton session and show the selected track.");
  assert.deepEqual(Array.from(categories), ["ableton"]);
  assert.ok(toolNamesForCategories(categories).has("get_live_overview"));
  assert.ok(toolNamesForCategories(categories).has("compose_midi_part"));
});

test("external MIDI pedal requests expose the hardware tools", () => {
  const categories = planChatTools("Set the mix on my MIDI pedal.");
  assert.ok(categories.has("midi_devices"));
  const names = toolNamesForCategories(categories);
  assert.ok(names.has("list_midi_devices"));
  assert.ok(names.has("set_midi_parameter"));
});

test("document and outreach intents expose only their relevant families", () => {
  const categories = planChatTools("Draft an email to that contact and save it in a Google Doc.");
  assert.deepEqual(Array.from(categories), ["documents", "contacts"]);
  const names = toolNamesForCategories(categories);
  assert.ok(names.has("write_document"));
  assert.ok(names.has("draft_email"));
  assert.equal(names.has("get_live_overview"), false);
});

test("local page and artifact requests expose the private file writer", () => {
  for (const request of [
    "Can we make this into a local HTML page that I can work with?",
    "Please save it with my other user data.",
    "Save that page as a local file.",
  ]) {
    const categories = planChatTools(request);
    assert.ok(categories.has("artifacts"), request);
    assert.ok(toolNamesForCategories(categories).has("write_studio_file"), request);
  }
  assert.equal(
    chatProgressMessage(planChatTools("Make this into a local HTML page.")),
    "Got it — I’ll create that in your private local artifacts folder.",
  );
});

test("Drive file intents expose durable file tools", () => {
  const categories = planChatTools("Download that PDF and save it to my Google Drive.");
  assert.ok(categories.has("files"));
  const names = toolNamesForCategories(categories);
  assert.ok(names.has("download_file_to_drive"));
  assert.ok(names.has("save_drive_file"));
  assert.ok(names.has("save_attachment_to_drive"));
  assert.ok(names.has("list_drive_files"));
  assert.ok(names.has("read_drive_file"));
  assert.equal(chatProgressMessage(planChatTools("List my Drive files.")), "Got it — I’ll handle that through your Drive file library.");
});

test("manual retrieval exposes both web search and reference ingestion", () => {
  const categories = planChatTools("Find and download the official manual for this synth.");
  assert.ok(categories.has("reference"));
  assert.ok(categories.has("web"));
  assert.ok(toolNamesForCategories(categories).has("download_reference_manual"));
});

test("the capability broker accepts only known categories", () => {
  assert.equal(parseCapabilityCategory("reference"), "reference");
  assert.equal(parseCapabilityCategory("web"), "web");
  assert.equal(parseCapabilityCategory("files"), "files");
  assert.equal(parseCapabilityCategory("everything"), null);
});
