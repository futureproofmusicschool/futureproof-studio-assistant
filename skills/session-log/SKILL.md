---
name: session-log
description: End-of-session capture. Reads the Ableton session if it is reachable, asks what happened and what was decided, writes an episodic memory entry, and updates working-self.md and the board. Use at the end of a studio session, or when the artist says "log this session", "wrap up", or "save where we are".
---

# Session log

Sessions end and files persist. This is the moment that makes the next session start warm.

1. **Look first.** If AbletonMCP is connected, read the session (tempo, tracks, what changed) so you can ask informed questions. If it is not, say so and carry on. Never describe audio you have not analyzed.
2. **Ask, briefly:**
   - What got made, changed, or tried?
   - What was decided, and what was rejected?
   - Any strong reaction, good or bad? (Taste is data.)
   - What is the very next step?
3. **Write** `memory/episodic/YYYY-MM-DD-short-name.md` using the schema in `.claude/rules/memory.md`. One session, one file. A second log the same day on the same track appends.
4. **Update** `memory/working-self.md` if the state of a project changed. Compress, do not truncate, and stay under 100 lines.
5. **Save taste** as its own `memory/semantic/taste-*.md` file when the artist reacted strongly to something.
6. **Board:** move finished work to Done and put the stated next step under Next or Today in `board/board.md`.
7. Read back a three-line summary of what you saved.
