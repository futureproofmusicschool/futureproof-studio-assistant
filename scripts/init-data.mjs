#!/usr/bin/env node

/**
 * Create the external student-data directory, migrate any legacy repo-local
 * data without overwriting it, and leave ignored compatibility links behind.
 *
 * The tools read DATA_ROOT directly. Links exist so the coding agent (Claude
 * Code, Antigravity, Codex) and the artist's editor find the same files at
 * familiar paths inside the checkout.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

import runtimeConfig from "../tools/lib/runtime/config.js";
const { path: DATA_ROOT, source: DATA_SOURCE } = runtimeConfig.resolveDataRoot();
// Measured before this run creates anything, so a brand-new folder never counts as an upgrade.
const DATA_EXISTED = runtimeConfig.hasData(DATA_ROOT);
const WANTS_ABLETON_CONFIG = process.argv.includes("--ableton-config");

function repoPath(relative) {
  return path.join(REPO_ROOT, relative);
}

function dataPath(relative) {
  return path.join(DATA_ROOT, relative);
}

function ensureParent(target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
}

function filesMatch(left, right) {
  const leftStat = fs.statSync(left);
  const rightStat = fs.statSync(right);
  return leftStat.size === rightStat.size && fs.readFileSync(left).equals(fs.readFileSync(right));
}

function conflictPath(target) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let candidate = `${target}.from-checkout-${stamp}`;
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = `${target}.from-checkout-${stamp}-${counter}`;
    counter += 1;
  }
  return candidate;
}

function moveAcrossVolumes(source, target) {
  ensureParent(target);
  try {
    fs.renameSync(source, target);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    fs.cpSync(source, target, { recursive: true, preserveTimestamps: true });
    fs.rmSync(source, { recursive: true, force: true });
  }
}

function mergeWithoutOverwrite(source, target) {
  if (!fs.existsSync(source)) return;
  if (!fs.existsSync(target)) {
    moveAcrossVolumes(source, target);
    return;
  }

  const sourceStat = fs.statSync(source);
  const targetStat = fs.statSync(target);
  if (sourceStat.isDirectory() && targetStat.isDirectory()) {
    for (const entry of fs.readdirSync(source)) {
      mergeWithoutOverwrite(path.join(source, entry), path.join(target, entry));
    }
    if (fs.readdirSync(source).length === 0) fs.rmdirSync(source);
    return;
  }

  if (sourceStat.isFile() && targetStat.isFile() && filesMatch(source, target)) {
    fs.unlinkSync(source);
    return;
  }

  moveAcrossVolumes(source, conflictPath(target));
}

function ensureSymlink(linkPath, target) {
  ensureParent(linkPath);
  try {
    const stat = fs.lstatSync(linkPath);
    if (stat.isSymbolicLink() && path.resolve(path.dirname(linkPath), fs.readlinkSync(linkPath)) === target) return;
    if (stat.isSymbolicLink()) fs.unlinkSync(linkPath);
    else return;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const type = fs.existsSync(target) && fs.statSync(target).isDirectory() ? "dir" : "file";
  fs.symlinkSync(target, linkPath, type);
}

function initializeFromExample(target, exampleRelative, fallback = "") {
  if (fs.existsSync(target)) return;
  ensureParent(target);
  if (exampleRelative) {
    fs.cpSync(repoPath(exampleRelative), target, { recursive: true, preserveTimestamps: true });
  } else if (fallback !== null) {
    fs.writeFileSync(target, fallback, "utf8");
  }
}

function migrateLinkedFile(relative, exampleRelative = null, fallback = null) {
  const source = repoPath(relative);
  const target = dataPath(relative);
  if (fs.existsSync(source) && !fs.lstatSync(source).isSymbolicLink()) mergeWithoutOverwrite(source, target);
  initializeFromExample(target, exampleRelative, fallback);
  if (fs.existsSync(target)) ensureSymlink(source, target);
}

function migrateLinkedDirectory(relative, exampleRelative = null) {
  const source = repoPath(relative);
  const target = dataPath(relative);
  if (fs.existsSync(source) && !fs.lstatSync(source).isSymbolicLink()) mergeWithoutOverwrite(source, target);
  if (!fs.existsSync(target)) {
    if (exampleRelative) initializeFromExample(target, exampleRelative, null);
    else fs.mkdirSync(target, { recursive: true });
  }
  ensureSymlink(source, target);
}

function migrateMixedDirectory(relative, publicNames) {
  const source = repoPath(relative);
  const target = dataPath(relative);
  fs.mkdirSync(source, { recursive: true });
  fs.mkdirSync(target, { recursive: true });

  for (const entry of fs.readdirSync(source)) {
    if (publicNames.has(entry)) continue;
    const sourceEntry = path.join(source, entry);
    if (fs.lstatSync(sourceEntry).isSymbolicLink()) continue;
    mergeWithoutOverwrite(sourceEntry, path.join(target, entry));
  }

  for (const entry of fs.readdirSync(target)) {
    const link = path.join(source, entry);
    if (!fs.existsSync(link)) ensureSymlink(link, path.join(target, entry));
  }
}

function migrateLocalRules() {
  const source = repoPath(path.join(".claude", "rules"));
  const target = dataPath(path.join(".claude", "rules"));
  fs.mkdirSync(source, { recursive: true });
  fs.mkdirSync(target, { recursive: true });

  for (const entry of fs.readdirSync(source)) {
    if (entry !== "studio-context.md" && !entry.endsWith(".local.md")) continue;
    const sourceEntry = path.join(source, entry);
    if (!fs.lstatSync(sourceEntry).isSymbolicLink()) mergeWithoutOverwrite(sourceEntry, path.join(target, entry));
  }

  initializeFromExample(path.join(target, "studio-context.md"), "examples/studio-context.md");
  for (const entry of fs.readdirSync(target)) {
    if (entry === "studio-context.md" || entry.endsWith(".local.md")) {
      ensureSymlink(path.join(source, entry), path.join(target, entry));
    }
  }
}

/**
 * The task board used to be board.json behind a web tab. It is now one
 * markdown file the artist reads in the editor and the agent edits directly.
 * The JSON original is kept beside it as a backup and never rewritten.
 */
function migrateBoardToMarkdown() {
  const source = dataPath(path.join("board", "board.json"));
  const target = dataPath(path.join("board", "board.md"));
  if (!fs.existsSync(source) || fs.existsSync(target)) return;
  let board;
  try {
    board = JSON.parse(fs.readFileSync(source, "utf8"));
  } catch {
    return;
  }
  if (!Array.isArray(board?.lists) || !Array.isArray(board?.cards)) return;
  const workflow = ["today", "in-progress", "next"];
  const rank = (list) => (list.id === "done" ? 99 : workflow.includes(list.id) ? workflow.indexOf(list.id) : 50);
  const lists = [...board.lists].sort((a, b) => rank(a) - rank(b));
  const lines = ["# Board", "", "Tasks, in priority order within each list. Move a line between headings to change its status.", ""];
  for (const list of lists) {
    lines.push(`## ${list.name}`, "");
    const cards = board.cards.filter((card) => card.list === list.id).sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
    for (const card of cards) {
      const due = typeof card.due === "string" && card.due ? ` (due ${card.due.slice(0, 10)})` : "";
      lines.push(`- [${list.id === "done" ? "x" : " "}] ${String(card.title).trim()}${due}`);
      for (const line of String(card.desc ?? "").split(/\r?\n/)) if (line.trim()) lines.push(`  ${line.trim()}`);
    }
    lines.push("");
  }
  fs.writeFileSync(target, lines.join("\n"), "utf8");
}

/**
 * The retired web app recorded the managed Drive folder and outreach Sheet in
 * its connector state. Carry those ids forward so the agent keeps using the
 * same Google files instead of creating a second set.
 */
function migrateWorkspaceRecord() {
  const target = dataPath("workspace.json");
  if (fs.existsSync(target)) return;
  let record = {};
  try {
    const state = JSON.parse(fs.readFileSync(dataPath(path.join("connectors", "state.json")), "utf8"));
    const found = Object.values(state.hosts ?? {}).map((host) => host?.workspace).find((workspace) => workspace?.folderId || workspace?.spreadsheetId);
    if (found) {
      for (const key of ["folderId", "folderUrl", "spreadsheetId", "spreadsheetUrl"]) {
        if (typeof found[key] === "string") record[key] = found[key];
      }
    }
  } catch {
    // No earlier installation, or an unreadable record: start empty.
  }
  fs.writeFileSync(target, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
}

/** Tracked, generic skills become visible beside the artist's own. A personal skill of the same name wins. */
function linkPublicSkills() {
  const source = repoPath("skills");
  const target = dataPath(path.join(".claude", "skills"));
  if (!fs.existsSync(source)) return;
  for (const entry of fs.readdirSync(source)) {
    if (!fs.existsSync(path.join(source, entry, "SKILL.md"))) continue;
    ensureSymlink(path.join(target, entry), path.join(source, entry));
  }
}

/**
 * The AbletonMCP client configs used to be tracked. They are now examples, so a
 * new user is not asked to approve a server they never set up (the
 * ableton-setup skill creates the one they need). Restore them only for an
 * existing user upgrading from a version that shipped them, recognized by a
 * private folder outside the checkout that already held data, or when asked
 * with --ableton-config. Never touch a config that exists.
 */
function restoreMcpConfigs() {
  const upgrading = DATA_SOURCE !== "in-checkout" && DATA_EXISTED;
  if (!upgrading && !WANTS_ABLETON_CONFIG) return;
  const configs = [
    ["examples/mcp/claude-code.mcp.json", ".mcp.json"],
    ["examples/mcp/codex-config.toml", path.join(".codex", "config.toml")],
    ["examples/mcp/antigravity-mcp_config.json", path.join(".agents", "mcp_config.json")],
  ];
  for (const [example, active] of configs) {
    const target = repoPath(active);
    if (fs.existsSync(target) || !fs.existsSync(repoPath(example))) continue;
    ensureParent(target);
    fs.copyFileSync(repoPath(example), target);
  }
}

fs.mkdirSync(DATA_ROOT, { recursive: true });
try {
  fs.chmodSync(DATA_ROOT, 0o700);
} catch {
  // Some filesystems (notably Windows) do not expose Unix permission bits.
}

migrateLinkedFile(".env", null, "GEMINI_API_KEY=\n");
migrateLinkedFile("CLAUDE.local.md", "examples/CLAUDE.local.md");
migrateLinkedFile(".git-personal-terms", null, "# One private term per line. Staged additions are checked case-insensitively.\n");

migrateLinkedDirectory("memory", "examples/memory");
migrateLinkedDirectory("plans");
migrateWorkspaceRecord();
migrateLinkedDirectory("board");
migrateBoardToMarkdown();
initializeFromExample(dataPath(path.join("board", "board.md")), "examples/board.md");

migrateLinkedDirectory(path.join(".claude", "skills"));
linkPublicSkills();
// Antigravity discovers skills here; one folder serves every client.
ensureSymlink(repoPath(path.join(".agents", "skills")), dataPath(path.join(".claude", "skills")));

migrateLocalRules();
migrateMixedDirectory("instruments", new Set(["README.md", "example-percussion.md"]));
migrateMixedDirectory("reference", new Set(["README.md"]));
migrateMixedDirectory("styles", new Set(["README.md"]));

// Links the retired web app needed. The data they pointed at is left alone.
for (const relative of ["assistant.json", "settings.json", "ableton-hosts.json", "documents", path.join("contacts", "contacts.json"), path.join("voice", "prompt.md"), path.join("voice", "transcripts")]) {
  try {
    if (fs.lstatSync(repoPath(relative)).isSymbolicLink()) fs.unlinkSync(repoPath(relative));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

restoreMcpConfigs();

console.log(`student data: ${DATA_ROOT}`);
