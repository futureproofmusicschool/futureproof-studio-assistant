---
name: shelve-manual
description: Add a manual to the reference shelf, search the shelf, or distill a manual into an instrument doc the composer can use. Use when the artist asks a technical question about a plugin, sample library, or piece of hardware, says "find the manual for", "what does the manual say about", or "make an instrument doc for".
---

# The reference shelf

Full manuals live in the private `reference/` folder and are searched locally. Retrieved documentation beats general knowledge.

## Answering a technical question

1. `bin/studio reference search "<query>"` and read the best sections with `bin/studio reference read "<doc>" <section>`.
2. If the shelf has nothing, search the web and prefer the manufacturer's own documentation.
3. Always say where the answer came from: which manual and section, or which page.

## Adding a manual

1. Find the manufacturer's official file. An official HTTPS link only, never a file-sharing mirror.
2. `bin/studio reference add <https-url> ["Display name"]`. The download is checked, checksummed, deduplicated, and its source is recorded privately.
3. Confirm it is searchable with one `reference search` before saying it is shelved.

A file the artist already has can simply be dropped into `reference/`.

## Writing an instrument doc

`instruments/<name>.md` is short and is read in full every time a part is composed. It answers one question: which MIDI note makes which sound in this library.

1. Read the manual's articulation, keyswitch, and mapping sections.
2. Write the doc following `instruments/README.md` and the shape of `instruments/example-percussion.md`: playable range, note-to-sound table, keyswitches, velocity layers, round robins, known quirks.
3. Mark anything you could not confirm from the manual as unconfirmed. Do not guess a mapping.
4. Ask the artist to play two or three notes to confirm the octave convention before the doc is trusted.

What a real player would play does not belong here. That goes in `styles/`.
