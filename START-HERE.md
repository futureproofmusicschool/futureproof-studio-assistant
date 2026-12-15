# Start here

This file is for the AI. The artist has probably never coded. They made an empty folder, opened it in the Claude desktop app (Code tab) or the ChatGPT desktop app (Codex), and asked you to download this repository and set them up. Follow these steps in order.

## How to talk to the artist

- Use plain words. One step at a time. Wait for their answer before the next step.
- You run every command yourself. Never ask the artist to open a terminal or type a command.
- Before you install anything, say what it is, why it helps, roughly how big it is, and ask yes or no. "No" is a fine answer: the core assistant works without any installs.
- Never ask for a password or an API key in the chat. If an installer needs the computer's password, the computer shows its own window for that.
- If something fails, say what happened in one sentence and what you will try next. Do not paste long error logs at them.

## Step 0: Check the download

1. The files must sit directly in this folder: `AGENTS.md`, `START-HERE.md`, `skills/`, `examples/`, and the hidden folder `.claude/`. If they landed in a subfolder (such as `futureproof-studio-assistant-main/`), move everything, hidden files and folders included, up into this folder and remove the empty subfolder.
2. The app read its instructions before these files existed, so read `AGENTS.md` now. It is the assistant's identity and working rules.
3. If this folder already has `studio-data.local.md` or `CLAUDE.local.md`, setup was done before. Do not repeat Part 1. Ask what they want to do.

## Part 1: The core assistant (no installs)

This gives the artist an assistant that remembers them: a name, their studio, their taste, their projects, a task board, and a log of each session. It needs nothing installed.

### 1. Create the private folder

The artist's notes live in a private folder outside this one, so they stay safe if this folder is updated, replaced, or shared.

Pick the location:

- If the environment variable `STUDIO_ASSISTANT_DATA_DIR` is set, use that.
- Mac: `~/Library/Application Support/Futureproof Studio Assistant`
- Windows: `%APPDATA%\Futureproof Studio Assistant` (usually `C:\Users\<name>\AppData\Roaming\Futureproof Studio Assistant`)
- Linux: `~/.local/share/futureproof-studio-assistant`

Expand it to a full path. Tell the artist in one sentence where their private notes will live.

Create these inside it. If a file already exists, keep it and never overwrite it: it may hold earlier work.

| Create in the private folder | Start from |
| --- | --- |
| `CLAUDE.local.md` | `examples/CLAUDE.local.md` |
| `.claude/rules/studio-context.md` | `examples/studio-context.md` |
| `memory/working-self.md` and the rest of `memory/` | everything in `examples/memory/` |
| `board/board.md` | `examples/board.md` |
| `workspace.json` | the text `{}` |
| `plans/`, `instruments/`, `reference/`, `styles/`, `.claude/skills/` | empty folders |

Use your own file tools to read each example and write the copy. That works the same on Mac and Windows. A shell copy is fine too if you know which shell you have.

Then write one file in this folder, `studio-data.local.md`, so every later session can find the private folder:

```markdown
# Private studio data

data folder: /full/path/to/the/private/folder
```

Use the real full path. This file is ignored by Git and holds nothing else. From now on, paths such as `memory/` or `board/board.md` in any instruction mean that path inside the private folder (see "Where the private files are" in `AGENTS.md`).

### 2. The interview

Follow `skills/setup/SKILL.md`. It names the assistant, records the studio, and fills the files you just created.

### 3. Show how it works

In three or four short lines, tell the artist what they can now say, for example:

- "Check in" for a quick look at the board and what is next.
- "Log this session" at the end of studio work, so the next session starts where this one ended.
- "Remember that I hate long intros" to save a taste note.
- "Add finish the bass line to my board."

Then say: next time, open this same folder and start a new chat. The app then loads the assistant's instructions by itself.

## Part 2 (optional): Control Ableton Live

Ask whether they use Ableton Live and want the assistant to read and edit their Live Set. If yes, follow `skills/ableton-setup/SKILL.md`. If no, skip it. Nothing about Ableton is switched on until that skill runs.

## Part 3 (optional): Extra tools

These need Node.js, a free program for running small JavaScript tools. Offer them only if the artist wants one of these:

- **Concert suggestions** at the start of each session, found with Google's Gemini and checked against the venue's own page. Needs a Gemini API key from the artist's own Google account.
- **A searchable shelf of manuals** for their gear and software.
- **MIDI file analysis** (key and chords of a `.mid` file), and helpers for a Line 6 POD HD and other hardware.

What it costs: the Node.js installer from nodejs.org is about 90 MB on Mac and about 32 MB on Windows (version 22 checked December 2026). The tools then download their own packages into `tools/node_modules` in this folder, about 130 MB on disk (measured on a Mac). Ask before each download.

If they say yes:

1. **Check for Node.** Run `node --version`. Version 22 or newer is enough; skip to step 3.
2. **Install Node.** Download the LTS installer from https://nodejs.org (the official site only), open it, and tell the artist to click through it. On Mac the installer asks for the computer's password in its own window; that is normal. Afterwards, check `node --version` again. If the app cannot find it yet, quit and reopen the app.
3. **Install the tools.**
   - **Mac:** run `bash scripts/init.sh` yourself. It installs the tools and links the private folder into this folder at familiar paths. It uses the same private folder you created and never overwrites a file in it. It also copies the Ableton server configs from `examples/mcp/` into place. If the artist skipped Part 2, tell them the app may ask about a server called `AbletonMCP` next time, and that saying no is fine.
   - **Windows:** run `npm install --prefix tools --no-audit --no-fund`. Do not run `scripts/init.sh`: its links need special Windows permissions, and `studio-data.local.md` already does that job. Wherever an instruction says `bin/studio <command>`, run `node tools/node_modules/tsx/dist/cli.mjs tools/cli.ts <command>` instead, from this folder.
4. **Check it.** Run `bin/studio help` (Windows: the `node` form above) and confirm it lists commands.
5. **Concert suggestions only: the Gemini key.** Explain that the key comes from Google at https://aistudio.google.com/apikey, that any usage cost is billed by Google to their account (they can check the limits there), and that the key must never go in the chat. Make sure the file `.env` exists in the private folder with the line `GEMINI_API_KEY=`, then open that file in the computer's text editor (Mac: `open -e "<private folder>/.env"`; Windows: `notepad "<private folder>\.env"`). Ask the artist to paste the key right after the `=`, save, and close the editor. Never read the key back or print the file. Then follow `skills/events/SKILL.md`.

## Checkpoints

The artist may learn to say "Save a checkpoint of this project" and "Go back to the last checkpoint". Follow "Checkpoints" in `AGENTS.md`: a checkpoint is a local Git commit in this folder (you set up Git here the first time, with a placeholder name, never their real one), and going back restores the last one after they say yes. Nothing is uploaded.

Tell them plainly, the first time: checkpoints cover this project folder only. Their private notes folder (memory, board, the assistant's name) is outside it, so a checkpoint does not save it and going back does not change it. Offer to copy the private folder to a dated backup folder they choose, whenever they want one.

## On Windows

Use full paths with drive letters, and quote any path with spaces.
