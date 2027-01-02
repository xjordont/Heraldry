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
| 2026-12-29 | The pictures of tokens are drawn with FLUX.2 klein 4B, an open image model (Apache 2.0) that runs on the session's own computer, and not with Canva. `tools/art/draw.py` and `art/tokens/drawings.json` hold everything that is needed to draw one again. The drawings of version 1.3.0 are gone | The owner, 2026-12-29: "Use something besides canva then. Ensure high quality thumbnails for all." The model is free, needs no account, and sends nothing out |
| 2026-12-29 | A Hero has the face of their ancestry and class: 132 drawings, one for each pair. A Monster whose picture in the book is a wide scene, or cannot be read when small, shows a drawing of the same creature from nearer by on its token, and the book's picture on its page (`NEAR` in `tools/art/tokens.ts`) | The owner: "Make every token excellent." A crop of a wide scene has too few pixels, and the scenery runs into the figure |
| 2026-12-29 | The page may have 16.5 MB, of which 13.3 are art. This replaces the 15.5 MB of section 15 of the brief | 240 more drawings, and sharper portraits for small crops. A private artifact page may have 16 MiB, which is 16.78 MB |
| 2027-01-02 | Each individual of a kind has a picture of their own in a battle: Goblin 1 and Goblin 2 do not share one. 138 kinds have 529 further drawings (`tools/art/packs.ts`), as many as the largest pack that 1.6 million simulated battles fielded, and `src/ui/looks.ts` deals them. Beyond that a picture would come back, and every second time mirrored | The owner, 2026-12-30: "Ensure every combatant has a unique, well drawn, well centred, well cropped/framed piece of art to identify them" |
| 2027-01-02 | The ink pictures are packed by the game's own coder (`src/ui/ink.ts` reads, `tools/art/ink.ts` writes), and no longer as 1-bit lossless WebP. The browser still gets an ordinary PNG | The same points take about a third less room, so 585 more pictures fit and the page is smaller than before (14.35 MB, before 16.30) |
