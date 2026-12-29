# Decisions

One line for each choice the brief left open. Newest last.

| Date | Decision | Why |
|---|---|---|
| 2026-12-25 | Node 22 runs TypeScript directly (erasable syntax, `.ts` imports), so tools need no build step | Fewer moving parts |
| 2026-12-25 | The state names content by path string and never holds it | Copies take about 10 µs, saves are small, and a save opens in a later build |
| 2026-12-25 | Effect specs are TypeScript data files, checked by a runtime schema and by `npm run specs` | Editors check them, and the bundle stays plain data |
| 2026-12-25 | Conditions and formulas in specs are a small expression language, compiled once, with a closed list of names | Easier to audit against the text than nested objects |
| 2026-12-25 | One Reaction prompt lists every legal Reaction of a whole party for one source | One dialogue, not four |
| 2026-12-25 | Playable builds go to the private artifact and are handed over as files; `/mnt/project-files/` does not exist in this container | Brief, section 17 |
| 2026-12-25 | Elevation is one surface height per square | See ruling on bridges |
| 2026-12-29 | Every token has a picture of its own: 57 new drawings in the book's ink style, made for the game with Claude and Canva's image tool and looked at one by one, and parts of the book's approved pictures for the rest. This replaces the line in section 3 of the brief that allowed no new images | The owner's words of 2026-12-29: art is critical on every token, no shield is ever blank, one style, and enough variation to tell everybody apart |
| 2026-12-29 | A Hero without a chosen picture gets a face of their ancestry, by a number from their id, and never one that somebody at the same table has | The same Hero looks the same everywhere, and two Goblins do not look like twins |
