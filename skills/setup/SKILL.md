---
name: setup
description: First-run setup for the studio assistant. Interviews the artist, names the assistant, records studio facts, checks which connectors and tools are available, and optionally turns on event discovery. Use when the artist says "set up", "get started", "onboard me", or when CLAUDE.local.md still contains the starter text.
---

# Setup

Goal: after one short conversation, this checkout behaves like the artist's own assistant. Everything you write here goes to the private data folder (see "Where the private files are" in `AGENTS.md`), never to a tracked file.

## Before you start

1. Find the private folder ("Where the private files are" in `AGENTS.md`; for a new artist it is `my-studio/` in this folder). If it has no `CLAUDE.local.md` yet, create the starter files first as Part 1 of `START-HERE.md` describes. No installs are needed for this skill.
2. Read `CLAUDE.local.md`, `.claude/rules/studio-context.md`, and `memory/working-self.md`. If they already hold real content, this is a refresh: ask only about what is missing or stale. If `CLAUDE.local.md` still holds the starter text but other files already have answers, an earlier setup was interrupted: pick up where it stopped instead of starting over.

## The interview

Ask in small batches, conversationally. Do not present a form.

1. **Identity.** What should the assistant be called? What name does the artist go by?
2. **The music.** Genres, influences, three reference tracks and what they like about each.
3. **Current work.** What is in progress, what does finished look like, what is the next deadline?
4. **Where help is wanted.** Making music in the DAW, releasing and promotion, staying organized, finding collaborators. Record what they do *not* want help with too.
5. **The studio.** DAW and version, main instruments and libraries, hardware, monitoring.
6. **Voice.** How the assistant should talk (a relaxed collaborator, dry and technical, blunt coach), and in one sentence what they want it for.

## What to write

Save each batch of answers as soon as you have it, so an interrupted setup loses nothing. Names and personal details go only into these private files, never into `AGENTS.md` or any other tracked file.

- `CLAUDE.local.md`: the assistant's name, who the artist is, what they want it for, its voice, the roles they want, working agreements. Add to it as you go, and keep the starter line "The quickest way to fill it in" until the interview is complete; then remove the starter text. That line is how a later session knows setup was interrupted.
- `.claude/rules/studio-context.md`: studio facts only.
- `memory/working-self.md`: active projects and this week's focus, under 100 lines.
- `memory/semantic/taste-*.md`: one small file per strong taste statement.
- `board/board.md`: a few real first tasks under the right headings.

## Check the tools

Report plainly what works and what does not. Do not try to fix sign-ins yourself.

- **Ableton:** if the artist uses Live, call the AbletonMCP session-info tool. If the tools are missing or it fails, offer the `ableton-setup` skill.
- **Google:** check whether Drive, Docs, Sheets, Gmail, and Calendar connectors are available in this client. Documents, outreach tracking, email drafts, and calendar entries depend on them. If one is missing, name it and say it is connected in the client's own settings.
- **Workspace:** if `workspace.json` in the data folder has no Drive folder or outreach Sheet yet, offer to create them (see the outreach skill) and record the ids there.

## Event discovery (optional)

Ask whether they want upcoming-concert suggestions at the start of each session. They need the optional tools (Part 3 of `START-HERE.md`, which needs Node.js) and a Gemini API key. If yes, follow Part 3, then the events skill. The artist pastes the key into the private `.env` file in their text editor. Never ask them to paste a key into the chat.

## Finish

Summarize in five lines what you now know and what is still missing. Ask what they want to work on first.
