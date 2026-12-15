# Start here

This file is for the AI. The artist has probably never coded. They made an empty folder, opened it in the Claude desktop app (Code tab) or the ChatGPT desktop app (Codex), and asked you to download this repository and set them up. Follow these steps in order.

## How to talk to the artist

- Use plain words. One step at a time. Wait for their answer before the next step.
- You run every command yourself. Never ask the artist to open a terminal or type a command.
- Before you install anything, say what it is, why it helps, roughly how big it is, and ask yes or no. "No" is a fine answer: the core assistant works without any installs.
- Never ask for a password or an API key in the chat. If an installer needs the computer's password, the computer shows its own window for that.
- If something fails, say what happened in one sentence and what you will try next. Do not paste long error logs at them.

## Step 0: Check the download

1. **Download method.** Use the ZIP, not `git clone`: https://github.com/futureproofmusicschool/futureproof-studio-assistant/archive/refs/heads/main.zip. Unpack it (Mac: `ditto -x -k`; Windows PowerShell: `Expand-Archive`). If a `.git` folder came from a clone, tell the artist and ask before removing it, so their own checkpoints start clean.
2. **Files in the right place.** The files must sit directly in this folder: `AGENTS.md`, `START-HERE.md`, `skills/`, `examples/`, and the hidden folder `.claude/`. If they landed in a subfolder (such as `futureproof-studio-assistant-main/`), move everything, hidden files and folders included, up into this folder, then remove the empty subfolder and the ZIP.
3. **Empty folder?** If this folder also holds files that are not part of the download (their music, other projects, anything else), stop. Explain that the assistant works best in a new, empty folder of its own, and offer to put the downloaded files there instead. Never move or delete their own files.
4. **Read the rules.** The app read its instructions before these files existed, so read `AGENTS.md` now. It is the assistant's identity and working rules.
5. **Set up before?** Find the private folder as "Where the private files are" in `AGENTS.md` describes. If it has a `CLAUDE.local.md` that still holds the starter text (the line "The quickest way to fill it in"), setup was interrupted: skip the steps already done and continue the interview where it stopped. If it holds real content, setup is done: ask what they want to do.

## Part 1: The core assistant (no installs)

This gives the artist an assistant that remembers them: a name, their studio, their taste, their projects, a task board, and a log of each session. It needs nothing installed.

### 1. Create the private folder

For a new artist, the private notes live in a folder called `my-studio` inside this folder. If "Where the private files are" in `AGENTS.md` finds an existing private folder elsewhere, use that one instead and do not create `my-studio`.

Create these inside it. If a file already exists, keep it and never overwrite it: it may hold earlier work.

| Create in the private folder | Start from |
| --- | --- |
| `CLAUDE.local.md` | `examples/CLAUDE.local.md` |
| `.claude/rules/studio-context.md` | `examples/studio-context.md` |
| `memory/working-self.md` and the rest of `memory/` | everything in `examples/memory/` |
| `board/board.md` | `examples/board.md` |
| `workspace.json` | the text `{}` |
| `plans/`, `instruments/`, `reference/`, `styles/`, `.claude/skills/` | empty folders |

Use your own file tools to read each example and write the copy. That works the same on Mac and Windows. From now on, paths such as `memory/` or `board/board.md` in any instruction mean that path inside the private folder.

Tell the artist, in plain words: their private notes live in `my-studio` inside this folder. Git ignores that folder, so checkpoints and anything uploaded to GitHub never include it. To keep it safe, copy it now and then; you can make a dated copy for them whenever they ask.

### 2. The interview

Follow `skills/setup/SKILL.md`. It names the assistant, records the studio, and fills the files you just created.

### 3. Show how it works

In three or four short lines, tell the artist what they can now say, for example:

- "Check in" for a quick look at the board and what is next.
- "Log this session" at the end of studio work, so the next session starts where this one ended.
- "Remember that I hate long intros" to save a taste note.
- "Back up my notes" for a dated copy of `my-studio`.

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
   - **Mac:** run `bash scripts/init.sh` yourself. It installs the tools, finds the same private folder, never overwrites a file in it, and adds links at familiar paths. It does not switch on Ableton.
   - **Windows:** run `npm.cmd install --prefix tools --no-audit --no-fund` (use `npm.cmd`, because PowerShell often blocks plain `npm`). Do not run `scripts/init.sh`: its links need special Windows permissions, and the tools find `my-studio` on their own. For every `bin/studio` command, follow the Windows rule under "How this repository works" in `AGENTS.md`.
4. **Check it.** Run `bin/studio help` (or its Windows form) and confirm it lists commands, and that `bin/studio where` names the private folder.
5. **Concert suggestions only: the Gemini key.**
   - Explain that the key comes from Google at https://aistudio.google.com/apikey, that any usage cost is billed by Google to their account (they can check the limits there), and that the key must never go in the chat.
   - Say how often it is used: by default one scan a day, started in the background when a session opens and the saved picks are more than 24 hours old. After a failed scan it tries again an hour later. The artist can change the normal interval from every 6 hours to once a week. On Mac, an optional background job can also check hourly whether a scan is due.
   - Check only whether the file `.env` exists in the private folder (`test -e` on Mac, `Test-Path` on Windows). Never open, read, or print it. If it does not exist, create it with the single line `GEMINI_API_KEY=`. If it exists, leave its contents alone.
   - Open it in the computer's text editor (Mac: `open -e "<private folder>/.env"`; Windows: `notepad "<private folder>\.env"`). Ask the artist to paste the key right after `GEMINI_API_KEY=`, save, and close the editor.
   - Then follow `skills/events/SKILL.md`.

## Checkpoints

The artist may learn to say "Save a checkpoint of this project" and "Go back to the last checkpoint". Follow "Checkpoints" in `AGENTS.md`. A checkpoint is a local Git commit in this folder, made with a placeholder name, never their real one. Going back sets the current changes aside in a way that can be undone; nothing is deleted. Nothing is uploaded.

Tell them plainly, the first time: checkpoints cover the project files only. `my-studio` is left out on purpose, so a checkpoint does not save their notes and going back does not change them. Offer a dated copy of `my-studio` as their backup.

## On Windows

Use full paths with drive letters, and quote any path with spaces.
