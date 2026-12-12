# Futureproof Studio Assistant

A template for building your own AI studio assistant. There is no app to run: you open this folder in a coding agent (Claude Code, Google Antigravity, or Codex) and the folder *is* the assistant. From [Futureproof Music School](https://futureproofmusicschool.com).

This repo is the *structure* of an assistant, not the assistant itself. You make it yours by naming it, describing your studio, and letting its memory grow as you work together.

## The idea

An assistant is only as useful as what it knows about you. A general model knows music production, but it does not know your DAW template, sample library, taste, half-finished projects, or what you figured out last Tuesday.

This repo fixes that with four pieces:

1. **One soul document** (`AGENTS.md`): who the assistant is, what it is for, and how it works with you. Every supported client reads it, so they cannot drift into different personalities.
2. **A memory system** (`memory/`): files the assistant reads and writes so knowledge survives between sessions.
3. **Skills** (`skills/`): repeatable workflows such as a morning check-in, an end-of-session log, composing a part in Ableton, and outreach.
4. **Tools** (`bin/studio`): small local commands for the things a model should not improvise, such as verified event discovery and searching your manuals.

Your personal data never lives in this checkout. It sits in a private folder outside it, and the checkout only holds ignored links to it.

## Getting started

1. **Copy this repo** or click **Use this template** on GitHub.
2. **Install Node.js 22 or newer.**
3. **Run `scripts/init.sh`.** It installs the tools, creates your private data folder, and installs a pre-commit guard against committing personal data. On macOS the folder is `~/Library/Application Support/Futureproof Studio Assistant/`. Set `STUDIO_ASSISTANT_DATA_DIR` to use another location. Re-run the script after every pull.
4. **Open the folder in your coding agent** and say:

   > Set me up.

   The assistant interviews you for a few minutes, names itself, records your studio, and checks which tools are connected.

5. **Connect what you want it to reach**, in your client's own settings:
   - **Ableton Live:** the `AbletonMCP` server is already configured for all three clients. Install its Remote Script in Live and enable it as a Control Surface.
   - **Google Drive, Docs, Sheets, Gmail, Calendar:** documents, outreach tracking, email drafts, and calendar entries go through your client's Google connectors. This repo stores no Google credentials.
6. **Optional: event discovery.** Ask the assistant to set up event suggestions. It needs a Google Gemini API key, which you enter yourself with `bin/studio key gemini`.

## What a session looks like

- You open the folder and start talking. If event discovery is on, the first reply opens with your next few concert picks.
- "Check in" runs the morning check-in against `board/board.md`.
- "Write me an udu pattern over this" reads your instrument and style docs and writes MIDI into Live.
- "Draft a follow-up to the label" reads the outreach Sheet and leaves a draft in Gmail. It never sends.
- "What does the manual say about keyswitches?" searches your reference shelf and tells you where the answer came from.
- "Log this session" writes what happened to memory so the next session starts warm.

## Repo map

| Path | What it is |
| --- | --- |
| `AGENTS.md` | The assistant's identity and working rules. `CLAUDE.md` imports it. |
| `skills/` | Shared skills. Your own skills live in the private folder and win on a name clash. |
| `bin/studio`, `tools/` | The studio tools and their tests. `bin/studio help` lists every command. |
| `scripts/` | Setup, the pre-commit privacy guard, and a few standalone helpers. |
| `examples/` | Starter copies of the private files. |
| `instruments/`, `styles/`, `reference/` | READMEs for the three knowledge layers. The contents are yours and private. |
| `docs/` | Data flow, event discovery, and POD HD notes. |
| `.claude/`, `.agents/`, `.codex/` | Per-client configuration: the session-start hook, skill links, and MCP servers. |
| `board/`, `memory/`, `plans/` | Ignored links into your private folder. |

## Clients

- **Claude Code** reads `CLAUDE.md`, loads skills from `.claude/skills/`, and runs the session-start hook in `.claude/settings.json`, which shows the event banner.
- **Google Antigravity** reads `AGENTS.md`, loads skills from `.agents/skills/`, and reads MCP servers from `.agents/mcp_config.json`. It runs `bin/studio brief` itself at the start of a session, as `AGENTS.md` instructs.
- **Codex** reads `AGENTS.md` and `.codex/config.toml`, and follows the skill files directly.

## Privacy

This is a public repository and the rule is absolute: no personal information in tracked files or Git metadata. See the zero-personal-information rule in `AGENTS.md` and the [data-flow boundary](docs/data-flow.md). The pre-commit guard is a seatbelt, not permission.

## Coming from the web app

Earlier versions ran as a local web and desktop app with voice calls. That version is preserved at the `web-app-final` tag. After pulling this version, run `scripts/init.sh`: your memory, reference shelf, instrument and style docs, and event picks carry over untouched, your task board is converted to `board/board.md` (the original `board.json` is kept), and the app's conversation logs, contacts backup, and settings stay in the private folder as archives. If you had turned on background event scans, run `bin/studio events background on` once to repoint the scheduled job.

## License and credits

MIT. See `LICENSE`.
