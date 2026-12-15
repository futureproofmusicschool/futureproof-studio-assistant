---
name: ableton-setup
description: Connect the assistant to Ableton Live on this computer with the AbletonMCP server, for an artist who has never coded. Installs uv, installs the AbletonMCP Remote Script, walks through Live's settings, and runs a harmless first test. Use when the artist wants the assistant to read or edit their Live Set, says "connect Ableton" or "set up Ableton", or when an AbletonMCP tool call fails because the server or Remote Script is missing.
---

# Ableton setup

Goal: the assistant can read the open Live Set, and edit it when the artist asks. You run every command yourself. The artist only clicks in Live and in installer windows. Go one step at a time and wait for an answer between steps.

Checked against **ableton-mcp 1.5.0** (PyPI, published 2026-11-28; GitHub `ahujasid/ableton-mcp` commit `b13266a`). This repository's three config files pin that version, and the Remote Script command below uses the same version, so the server and the script in Live always match. It is a third-party project, not made by Ableton.

## What it is, before you start

Tell the artist, in plain words:

- Two small pieces are added. A **server** runs in the background while the AI app is open and talks to Live. A **Remote Script** goes into Live's User Library so Live can listen to that server.
- What gets installed: **uv**, a free tool that downloads and runs the server (about 15 to 18 MB to download). The first time the server starts, uv also downloads its own copy of Python and the server's packages, about 150 MB of disk in total, measured on a Mac.
- It needs Ableton Live 10 or newer, installed on this same computer.
- Their privacy: the server has anonymous usage tracking that is on by default. This repository turns it off in every config it ships (`ABLETON_MCP_DISABLE_TELEMETRY=true`), and also keeps the server's optional dataset recording off (`ABLETON_MCP_DISABLE_DATASET=true`). With both switches set, the server sends no usage data and no session content (checked in its code at the version above).

Ask whether to go ahead.

## 1. Install uv

1. Check first: run `uvx --version`. If it prints a version, skip to step 2.
2. Install it from uv's official installer only:
   - **Mac:** `curl -LsSf https://astral.sh/uv/install.sh | sh`
   - **Windows:** `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`
3. The installer puts `uv` and `uvx` in `~/.local/bin` on Mac and `%USERPROFILE%\.local\bin` on Windows. Your current shell may not see them yet. For the rest of this setup, call `uvx` by that full path if plain `uvx` is not found.

Source: https://docs.astral.sh/uv/getting-started/installation/

## 2. The server settings

They are already in this folder. Do not add the server anywhere else.

- **Claude desktop app, Code tab:** `.mcp.json`
- **ChatGPT desktop app, Codex:** `.codex/config.toml` (Codex reads it once the folder is trusted)
- **Google Antigravity:** `.agents/mcp_config.json`

Each one runs `uvx --from ableton-mcp==1.5.0 ableton-mcp` with both privacy switches above set to `true`. If the artist ever copies the server into another app's settings, copy the `env` lines too.

Only one AI app should talk to Live at a time. Do not also add AbletonMCP to Claude's chat settings (`claude_desktop_config.json`) or run two apps on it at once.

## 3. Install the Remote Script

1. Show where it will go, without changing anything:
   `uvx --from ableton-mcp==1.5.0 ableton-mcp-install-script --list-targets`
   It reads Live's own settings to find the User Library. Tell the artist the folder it found.
2. Install it:
   `uvx --from ableton-mcp==1.5.0 ableton-mcp-install-script`
   It copies an `AbletonMCP` folder into `User Library/Remote Scripts`. If an older copy is there, it keeps a backup named `__init__.py.bak`.
3. If it finds no User Library (for example, the artist moved theirs), ask them to open Live's Settings, go to the Library tab, and read you the "Location of User Library" path. Then run the same command with `--target "<that path>/Remote Scripts"`.

## 4. Turn it on in Live

Ask the artist to do this, one line at a time:

1. Quit Live if it is open, then open it again, so it finds the new script.
2. Open Live's **Settings** (called Preferences in older versions) and go to the **Link, Tempo & MIDI** tab.
3. In an empty **Control Surface** slot, choose **AbletonMCP**.
4. Set that row's **Input** and **Output** to **None**.
5. Close Settings.

Then they quit this AI app completely and open it again on this folder, so the app starts the server. In Claude, approve the `AbletonMCP` server when asked. In ChatGPT, trust the folder if asked. Before they quit, tell them what to type in the new chat: "Continue the Ableton setup." Then pick up at step 5.

## 5. Before the first test

Ask the artist to:

1. Save the Live Set they have open, so nothing can be lost.
2. Open a new, empty Live Set (File menu, New Live Set).

Remind them that Live's own undo (Cmd+Z on Mac, Ctrl+Z on Windows) takes back changes the assistant makes, one step at a time.

## 6. First test: read only

Call the AbletonMCP `get_session_info` tool and tell the artist the tempo it reports. Change nothing. If the tempo matches what Live shows, it works. Only after that, and only if they ask, try a small edit, such as a four-bar MIDI clip on a new track.

## If it does not work

- **The app shows no AbletonMCP tools, or says the server failed to start.** Usually the app cannot find `uvx` yet. Quit and reopen the app; on Mac, logging out and back in also refreshes the path. If it still fails, the server needs the full path to `uvx` (Mac: `/Users/<name>/.local/bin/uvx`; Windows: `C:\Users\<name>\.local\bin\uvx.exe`). That path contains the computer's user name, so keep it out of this folder's files where you can:
  - **Claude:** if the `claude` command is available, run it from this folder: `claude mcp add-json AbletonMCP '<the server entry from .mcp.json, with the full uvx path as "command">' --scope local`. A local-scope server is stored in your home folder, outside this folder, and wins over `.mcp.json` because it has the same name. If the `claude` command is not available, tell the artist and stop here.
  - **ChatGPT (Codex):** this folder's `.codex/config.toml` wins over the per-user `~/.codex/config.toml` for a server of the same name, so a per-user fix does nothing. Ask the artist whether to put the full path in this folder's `.codex/config.toml`. If they agree, tell them that file now contains their user name and must not be shared or published.
- **The tools appear but every call fails to connect.** Live is closed, or AbletonMCP is not selected as a Control Surface. Go back to step 4.
- **Calls time out.** Ask for smaller steps.
- Still stuck: restart Live and the app, then try once more. Do not loop. Say what you tried.

## Rules

- Never start the server yourself in a shell. The AI app starts it.
- If the server ever asks whether to contribute the session to a training dataset, do not answer for the artist. Tell them the question exists and that this setup keeps it off. Never set `ABLETON_MCP_ENABLE_DATASET`.
- To move to a newer ableton-mcp version, change the pinned version in all three config files and in the Remote Script command, re-run the Remote Script install, and restart Live.
