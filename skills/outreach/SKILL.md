---
name: outreach
description: Track and run outreach to collaborators, labels, promoters, and press. Keeps contacts and correspondence history in the artist's managed Google Sheet and prepares emails as Gmail drafts that the artist sends themselves. Use when the artist says "who should I contact", "add them to my list", "draft an email to", "follow up with", "log that I talked to", or asks about outreach status.
---

# Outreach

The managed Google Sheet is the single source of truth for who the artist is contacting and where each conversation stands. You reach it through this client's own Google connectors. No Google credentials are stored in this repository or its data folder.

## Where things are

`workspace.json` in the private data folder (see "Where the private files are" in `AGENTS.md`) records the managed locations: `folderId` for the Drive folder that holds the artist's documents and `spreadsheetId` for the outreach Sheet. Read it first.

If it is missing, search Drive for an existing studio folder and outreach Sheet before creating anything. Create new ones only with the artist's ok, then write the ids to `workspace.json`.

## The Sheet

- **Contacts** tab: one row per person. Name, role, category, status, contact details, notes, last contact date. Statuses: `to-contact`, `contacted`, `replied`, `confirmed`, `declined`.
- **History** tab: one row per interaction. Date, contact, channel, summary.

Read the header row before writing and match the columns that are there. Append history rows; never rewrite history. When a name is partial or matches more than one row, show the candidates and ask.

## Email

- Write the draft in the artist's voice, short, with one clear ask. Read recent History for that contact first so the email does not repeat itself.
- Create a **Gmail draft**. Never send. The artist reviews and sends from Gmail.
- After creating a draft, add a History row saying a draft was prepared, and tell the artist the subject line so they can find it.
- Update status and last contact only when the artist confirms something was actually sent or received.

## Documents

Anything written for the artist to read later (a list of people, research findings, a plan, call notes) becomes a Google Doc in the managed Drive folder, not a memory note. Say the title after saving it.

## Rules

- Contact details are private. They never go into a tracked file, a commit message, or a search query.
- Do not add a person to the Sheet from a web page without the artist's ok.
- Research on a person uses public professional information only.
