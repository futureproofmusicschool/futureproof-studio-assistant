# Futureproof Studio Assistant

A template for building your own AI studio assistant. There is no app to run: you open this folder in a coding agent (Claude Code, Google Antigravity, or Codex) and the folder *is* the assistant. From [Futureproof Music School](https://futureproofmusicschool.com).

This repo is the *structure* of an assistant, not the assistant itself. You make it yours by naming it, describing your studio, and letting its memory grow as you work together.

## Never coded before?

You do not need to type any commands. You need the Claude desktop app or the ChatGPT desktop app.

1. Make a new, empty folder, for example `Studio Assistant` in your Documents.
2. Open that folder in the Claude desktop app (Code tab) or the ChatGPT desktop app (Codex).
3. Paste this prompt and send it:

   > Download a fresh copy of https://github.com/futureproofmusicschool/futureproof-studio-assistant into this folder without its Git history (files directly in the folder), then read START-HERE.md and set me up.

The assistant downloads the files (as a ZIP, no Git needed), creates your private notes folder `my-studio` inside this folder, and interviews you for a few minutes. `my-studio` is never part of a checkpoint or anything uploaded to GitHub, so ask the assistant for a dated backup copy now and then. Nothing needs installing for the core assistant. Controlling Ableton Live and the extra tools are optional, and it asks before installing anything. Next time, open the same folder and start a new chat.

## The idea

An assistant is only as useful as what it knows about you. A general model knows music production, but it does not know your DAW template, sample library, taste, half-finished projects, or what you figured out last Tuesday.

This repo fixes that with four pieces:

1. **One soul document** (`AGENTS.md`): who the assistant is, what it is for, and how it works with you. Every supported client reads it, so they cannot drift into different personalities.
2. **A memory system** (`memory/` in your private folder): files the assistant reads and writes so knowledge survives between sessions.
3. **Skills** (`skills/`): repeatable workflows such as a morning check-in, an end-of-session log, composing a part in Ableton, and outreach.
4. **Tools** (`bin/studio`): small local commands for the things a model should not improvise, such as verified event discovery and searching your manuals.

Your personal data never goes into the tracked files. For a new setup it sits in `my-studio/` inside the checkout, which Git ignores and the pre-commit guard blocks. Earlier setups keep their private folder outside the checkout.

## Getting started (if you use Git and a terminal)

1. **Copy this repo** or click **Use this template** on GitHub.
2. **Optional: install Node.js 22 or newer and run `scripts/init.sh`.** It installs the extra tools (event discovery, the manual shelf, MIDI analysis), creates or finds your private data folder, links it into the checkout, and installs a pre-commit guard against committing personal data. The folder is found in this order: `STUDIO_ASSISTANT_DATA_DIR`; the `data folder:` line of an ignored `studio-data.local.md`; an existing `~/Library/Application Support/Futureproof Studio Assistant/` (or the Windows and Linux equivalent) that already holds data; otherwise `my-studio/` in the checkout. Once you use it, re-run the script after every pull. Without Node, the assistant creates `my-studio/` itself (see `START-HERE.md`).
3. **Open the folder in your coding agent** and say:

   > Set me up.

   The assistant interviews you for a few minutes, names itself, records your studio, and checks which tools are connected.

4. **Connect what you want it to reach**, in your client's own settings:
   - **Ableton Live:** say "set up Ableton". The `ableton-setup` skill installs uv, switches on the `AbletonMCP` server for your client from `examples/mcp/` (pinned to a checked version, with its anonymous usage tracking and dataset recording off), installs the Remote Script, and walks you through Live's settings. `scripts/init.sh --ableton-config` copies all three examples into place for you, skipping any that exist.
   - **Google Drive, Docs, Sheets, Gmail, Calendar:** documents, outreach tracking, email drafts, and calendar entries go through your client's Google connectors. This repo stores no Google credentials.
5. **Optional: event discovery.** Ask the assistant to set up event suggestions. It needs the extra tools and a Google Gemini API key, which you paste into the private `.env` file yourself (or enter with `bin/studio key gemini`), never into the chat.

## What a session looks like

- You open the folder and start talking. If event discovery is on, the first reply opens with your next few concert picks.
- "Check in" runs the morning check-in against `board/board.md`.
- "Write me an udu pattern over this" reads your instrument and style docs and writes MIDI into Live.
- "Draft a follow-up to the label" reads the outreach Sheet and leaves a draft in Gmail. It never sends.
- "What does the manual say about keyswitches?" searches your reference shelf and tells you where the answer came from.
- "Log this session" writes what happened to memory so the next session starts warm.
- "Help me post about the new track" drafts two or three captions in your voice from real facts and saves them. It never posts.

## Repo map

| Path | What it is |
| --- | --- |
| `START-HERE.md` | First-run guide the AI follows for a new artist. |
| `AGENTS.md` | The assistant's identity and working rules. `CLAUDE.md` imports it. |
| `skills/` | Shared skills. Your own skills live in the private folder and win on a name clash. |
| `bin/studio`, `tools/` | The studio tools and their tests. `bin/studio help` lists every command. |
| `scripts/` | Setup, the pre-commit privacy guard, and a few standalone helpers. |
| `examples/` | Starter copies of the private files. |
| `instruments/`, `styles/`, `reference/` | READMEs for the three knowledge layers. The contents are yours and private. |
| `docs/` | Data flow, event discovery, and POD HD notes. |
| `.claude/`, `.agents/`, `.codex/` | Per-client folders: the memory rule, skill links, and the active (ignored) MCP config once Ableton is set up. |
| `examples/mcp/` | The AbletonMCP config for each client. The `ableton-setup` skill or `scripts/init.sh` copies the right one into place. |
| `my-studio/` | Your private folder for a new setup. Ignored by Git and blocked by the guard. |
| `board/`, `memory/`, `plans/` | Ignored links into your private folder (after `scripts/init.sh`). |
| `studio-data.local.md` | Optional ignored file whose `data folder:` line names a private folder elsewhere. |

## Clients

- **Claude Code** reads `CLAUDE.md`, loads skills from `.claude/skills/`, and reads MCP servers from `.mcp.json`.
- **Google Antigravity** reads `AGENTS.md`, loads skills from `.agents/skills/`, and reads MCP servers from `.agents/mcp_config.json`.
- **Codex** reads `AGENTS.md` and `.codex/config.toml`, and follows the skill files directly.

Every client runs `bin/studio brief` itself at the start of a session when the extra tools are installed, as `AGENTS.md` instructs. There is no session-start hook. The MCP config files are not tracked; they are copied from `examples/mcp/` when Ableton is set up.

## Privacy

This is a public repository and the rule is absolute: no personal information in tracked files or Git metadata. See the zero-personal-information rule in `AGENTS.md` and the [data-flow boundary](docs/data-flow.md). The pre-commit guard is a seatbelt, not permission.

## Upgrading

If you set this up before December 2026 and run `git pull`:

1. **Ableton configs are no longer tracked.** `.mcp.json`, `.codex/config.toml`, and `.agents/mcp_config.json` moved to `examples/mcp/`. If you had edited one of them, `git pull` stops and says your local changes would be overwritten. Copy your edited file somewhere outside the checkout, run `git checkout -- <that file>`, pull again, and then put your edits back into the active file, which Git now ignores.
2. **Re-run `scripts/init.sh`.** Your private folder outside the checkout is still found and used unchanged. Because it already holds data, the script also puts back any of the three Ableton configs that the pull removed, and never overwrites one that exists. The session-start hook is gone; the assistant now runs `bin/studio brief` itself.
3. **Update the Ableton Remote Script** to match the pinned server: `uvx --from ableton-mcp==1.5.0 ableton-mcp-install-script`, then restart Live. Or ask the assistant to "update the Ableton setup" and it follows the `ableton-setup` skill.

## Coming from the web app

Earlier versions ran as a local web and desktop app with voice calls. That version is preserved at the `web-app-final` tag. After pulling this version, run `scripts/init.sh`: your memory, reference shelf, instrument and style docs, and event picks carry over untouched, your task board is converted to `board/board.md` (the original `board.json` is kept), and the app's conversation logs, contacts backup, and settings stay in the private folder as archives. If you had turned on background event scans, run `bin/studio events background on` once to repoint the scheduled job.

## License and credits

MIT. See `LICENSE`.
