# Data flow and privacy boundary

Studio Assistant is a single-user toolkit that runs inside a coding agent on
the artist's own computer. There is no Futureproof account service, no shared
database, and no local server.

## What stays on the computer

In the private data folder (`my-studio/` inside the checkout for new artists, git-ignored and blocked by the pre-commit guard; an existing external folder for earlier users):

- the task board (`board/board.md`);
- assistant memory, plans, the reference shelf, and instrument and style notes;
- event discovery settings, picks, and logs;
- POD HD presets and hardware MIDI mappings;
- the Gemini API key used only by the event scan;
- `workspace.json`, which records the ids of the managed Drive folder and
  outreach Sheet;
- archives left by the retired web app.

A pull, fresh clone, or checkout replacement cannot overwrite these files.

## What the coding client owns

Claude Code, Antigravity, or Codex is the assistant's brain. The conversation,
and any private file the assistant reads to answer it, is processed under that
client's account and its data controls. The client also owns Google sign-in,
connector authorization, and token storage. This repository never reads,
stores, or exports a Google credential.

## What lives in the connected Google account

- native Google Docs inside one dedicated managed Drive folder;
- one managed Google Sheet with a **Contacts** tab and a **History** tab for
  outreach;
- reviewable Gmail drafts;
- calendar entries the artist asked for.

The assistant is instructed never to send email. Gmail remains the review and
send surface.

## What is sent to Gemini

Only the event scan uses the Gemini API directly. It sends the configured
search area and musical interests, plus the text of the public listing pages it
fetched, using the artist's own key. Nothing from memory, the board, outreach,
or conversations is included.

## What is sent to Ableton

The `AbletonMCP` server talks to Live on the same machine. Session data read
through it enters the conversation like any other tool result. The server has
its own anonymous usage tracking and an optional dataset recording feature.
Every config this repository ships sets `ABLETON_MCP_DISABLE_TELEMETRY=true`
and `ABLETON_MCP_DISABLE_DATASET=true`, so both stay off.

## Deletion

Deleting the private-data directory removes everything local. Google-owned
files, drafts, and calendar entries are deleted in Google. Disconnecting a
connector in the client removes that client's access and deletes nothing.
