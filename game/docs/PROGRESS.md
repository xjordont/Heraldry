# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Finished.** Version 1.6.0 plays RC534, gives every combatant in a battle a picture of their own, has no standing orders, and spends Luck with a Luck button after the roll (1.5.0). All gates passed for version 1.0.0, which went to the owner as a file and as the private artifact. **The GitHub release `game-v1.0.0` does not exist yet:** GitHub refused it for this kind of session ("Creating, editing, or deleting releases is not permitted for this session type", HTTP 403), so the owner, or a session that may, has to make it, not marked latest. What else is open stands in the newest entry.
- To change the game, start with `README.md`. A new RC needs a re-parse, a list of changed ledger entries, and work on only those.

## 2027-01-02: version 1.6.0, a picture for every single combatant

- The owner, 2026-12-30: "Ensure every combatant has a unique, well drawn, well centred, well cropped/framed piece of art to identify them". It was read to take in each member of a pack: Goblin 1 and Goblin 2 no longer share a face.
- **617 new drawings,** made like those of version 1.4.0 (`tools/art/draw.py`): 529 further individuals of 138 kinds (Monsters, summons, Hirelings, and pets), 56 nearer portraits of Monsters whose crop of the book's picture was too wide, too dark, or cut, and 32 that replace weaker drawings (most of the Drakeblood and Orc faces, and some beasts). Each was looked at large and at map size.
- **How many a kind needs** was counted, not guessed: the largest pack that 1.6 million simulated setups fielded, over every scenario, mode, and Level. `src/ui/looks.ts` deals them: the number in the name claims its picture, whoever comes later gets the lowest that is free, and beyond the last one the pictures come again, every second time mirrored. Civilians and Hirelings are dealt the same way. The same picture stands on the map, in the lists, and on the sheet of that combatant.
- **Two of a kind look different at map size too.** `tests/unit/token-art.test.ts` compares every pair at 24 x 24 points and fails above 0.9; 32 that came out too much like another were drawn again. It also checks every scenario in every mode from the first Level to the last for two combatants with one picture.
- **Room for them:** `src/ui/ink.ts` unpacks the ink pictures from a tighter form of our own (`tools/art/ink.ts` packs it), about a third smaller than 1-bit WebP. 1,316 pictures now take 11.1 MB (before: 741 in 13.1 MB). A portrait takes about 3 ms to unpack and a plate about 10 ms.
- The name of a large Monster stands higher, so that it no longer covers the head, and the shields in the lists are made small step by step, as on the map (Firefox drew them coarsely).
- **The build:** 14,344,348 bytes, sha256 `6f6244737d613a3fc1bf8f5843f82be5754eb7ee46ee40cf85c9f1b97ba828c6`. The owner's private artifact holds it (version 1798892409-d80c).
- **Checked:** the typecheck and the specs; the whole suite (419 files, 18,616 tests; its one failure, the new comparison of pairs, passed after the redraws, with both art files on the final data); `smoke` on the final file, and `heroes`, `shell`, `ios` (247), and `play` (26) on the same code with the drawings before the last 32, in Chromium, Firefox, and WebKit; `campaign` at 390 x 844 in Chromium. `heroes` read the letter that stands in a shield before its picture as a name, and now reads the name.
- **Known:** `speed` breaks one limit, the longest task while the page loads (115 ms). Version 1.5.2 does the same on the same computer (116 ms).
- **Not done:** a Critic's verdict, `npm run accept`, and a real iPhone or iPad.

## 2027-01-01: version 1.5.2, RC534

- The owner, 2027-01-01: "Update the game files". The game takes in RC534, whose three rules print what it already played: the Wolf's Bite needs an ally who is not Knocked Out (D-331), Mage Hand moves an object only to another space within range and LOS and never into a combatant's possession (D-538), and a fall of 1" or less still ends Prone. No rule of the engine changed. The Codex and the sheets of Graveglass, Starcinder, and Mossgrave now show the new words.
- Four ledger entries changed: `rule.4-4-10`, `hero.basic.graveglass`, `hero.basic.starcinder`, and `hero.basic.mossgrave`. The session's lead read the changed text against the code and its tests and signed them. All 3,775 are audited.
- **Figures:** `extract/base/` had not been copied again for RC533. It now holds the book's current figures, so the Codex shows corrected labels on FIG-09, 15, 18, 51, 57, and 71, and a corrected caption for the map of Undermarches 5.
- `README.md` and `CLAUDE.md` still named RC531, and now name RC534.
- **The build:** 16,301,642 bytes, sha256 `b50543dca6a74b5f9ddf479995c52b67135e778ce96dd897232d83a7d1fe054d`. The owner's private artifact holds it (version 1798804949-8683), after the owner's "Update the page too" the same day.
- **Checked:** the typecheck and the specs; `extract --check` and `coverage`; the whole suite (419 files, 18,612 tests, 0 failed).
- **Not done:** any browser check, a Critic's verdict, and `npm run accept`.

## 2026-12-30: version 1.5.1, RC533

- The owner, 2026-12-30: "Get everything synced and up to date". The game takes in RC533, whose two new sentences print readings D-1153 (within 1" takes in the diagonal neighbours) and D-1148 (nobody revives once the last round is over). The game already played both, so no rule of the engine changed; the Codex now shows them.
- Two ledger entries changed, `rule.2-7-3` and `rule.10.defeated-heroes`. The session's lead read both against the code and its tests and signed them. The behaviour itself was audited for RC532. All 3,775 are audited.
- **The build:** 16,301,422 bytes, sha256 `3180bc80588d1980d394d9e17f3c0e2103e61f276b9c2c95e4ace4b6a92e7320`. The owner's private artifact holds it (version 1798674039-d192).
- **Checked:** the typecheck and the specs; the whole suite (419 files, 18,612 tests, 0 failed); `smoke`, `heroes`, `shell`, and `replay` (72 battles) in Chromium, Firefox, and WebKit; `ios` (247); `play` (26); `town` and `campaign` at 390 x 844. These are also the first browser checks since 1.5.0 changed the screen.
- **Not done:** a Critic's verdict, `npm run accept`, `speed`, and a real iPhone or iPad.
- **Before a build in an older container:** `tools/build.ts` reuses `.cache/art.b64` whatever its age. Run `npm run art` first, or the page gets old token art. The file is then about 16.3 MB.

## 2026-12-30: version 1.5.0, no standing orders, and a Luck button

- The owner, 2026-12-30: "Under settings remove the standing orders options. Always ask about reactions. I wonder can we add a button to use luck retroactively instead as a prompt? Like a luck button somewhere that you press to reroll the last roll in the game and it rerolls the last roll in the game if it is a valid roll to be rerolled by a hero's luck and they have remaining luck to spend to do so?" Then: "Install and rebuild".
- **Standing orders are gone:** from Settings, from the Hero sheet, and from `src/ui/settings.ts` (an older copy that has them loses them). `src/ui/orders-ui.tsx` is deleted. `src/ui/orders.ts` keeps the odds types, and its order functions are no longer called by the screen.
- **Every Reaction is asked about,** except one that could not do anything at all (`idle`), as before.
- **Luck is never asked about when the dice fall.** `src/ui/table.ts` answers the question "Keep it" by itself, and `src/ui/local.ts` remembers the roll. The **Luck** button beside Undo, and a Luck line in the Menu, take the battle back to that question and spend the Luck (`again()`); when several Heroes could pay, the question is shown to choose who. It works only while the roll is the last one: any new die for another roll, a new action, Power, attack, activation, round, or phase, or any decision closes it. Armour dice and an Injuries Roll that the roll sets off count as part of it. Otherwise it says why, in a sentence. Nothing can be undone past a Luck reroll. The button stands only in battles with Luck, while a Hero of the player's has some.
- `tools/prompts.ts` and the `g8` test count the new way; the brief's section 13 says what the owner changed. The page now has a `claude:search` description.
- **The build:** 16,301,350 bytes, sha256 `629dc85de9d6f908d02a0ae40ec0a78265a347e94f2bcfacc0408db8e9b0669a`. The owner's private artifact holds it (version 1798598931-5357). Before the changes, HEAD built byte for byte the 1.4.0 file that the artifact held.
- **Checked:** the typecheck; the whole suite (419 files, 18,612 tests, 0 failed); `tests/unit/luck-button.test.ts` (6 tests: the session, the screen, and the reasons).
- **Not checked:** no browser could be installed in this container (downloads are closed), so no `smoke`, `e2e`, `play.ts`, or look at the page. `tests/e2e/shell.ts` no longer expects a Luck question in `#demo/luck`. A battle opened again from a save does not remember the last roll, so the Luck button starts closed there.

## 2026-12-29: version 1.4.0, every token excellent

- The owner, 2026-12-29, of version 1.3.0: "Use something besides canva then. Ensure high quality thumbnails for all. Some are improperly cropped and uncentred; zoom out and centre as needed to avoid awkward cropping. Make every token excellent."
- **297 new portraits** in `art/tokens/`, in the hand of the book's ink art: 119 for Hirelings, civilians, summons, companions, Wild Shape, scenario Monsters, and objects, 132 Hero faces (one for each ancestry and class), and 46 for Monsters whose picture in the book is a wide scene or cannot be read when small. Those 46 show the portrait on the token and the book's picture on their page (`NEAR` in `tools/art/tokens.ts`). The 57 drawings of version 1.3.0 are gone.
- They were drawn with FLUX.2 klein 4B, an open model that runs on the session's own computer: no account, no cost, and nothing sent out. `tools/art/draw.py` says how, `art/tokens/drawings.json` holds the reference, the prompt, and the seed of each (and what was painted over in seven of them), `tools/art/refs.ts` cuts the references, and `tools/art/drawn.ts` keeps the ink.
- **All 182 crops of the book's own pictures were set again,** wider and centred on the head or the whole creature. 54 Monsters that still touched their frame got more room in a second round.
- The picture fills the corners of a hexagon (`CORNERS` in `src/board/pieces.ts`), drawings are packed at 336 pixels (before: 224), and small crops of the book at 288 (before: 176).
- `tests/unit/token-art.test.ts` now also measures every drawing: it stands in the middle of its frame, its top is not cut off, and it is neither nearly empty nor nearly black.
- The art may take 13.3 MB of the page (it takes 13.1), and the whole page 16.5 MB.
- **The build:** 16,302,052 bytes, sha256 `e9ef9efaa356c6f6465cc405e968f6a18117102895a0d325152109c9fc6c5329`. The owner's private artifact holds it.
- **Looked at:** every drawing alone, large and at map size, by a reviewer and then by the session's lead, with 48 of them drawn again or mended; then all 434 pieces as `drawPiece` draws them, and battles, party pages, and records in the finished game.
- **Checked:** the typecheck; the whole suite (418 files, 18,606 tests; one failed because the art was packed again while it ran, and the two art files passed on the final data); `npm run smoke` in Chromium, Firefox, and WebKit; `play.ts` (26 checks); `heroes.ts` (1,569 in each browser) and `shell.ts` (1,535 in each browser); `ios.ts` (247); `campaign.ts` (solo, at 390 x 844); and `speed.ts` (two runs, every limit held).

## 2026-12-29: version 1.3.0, art on every token

- The owner, 2026-12-29: every token on the battle map shows art, the shield is never blank, and each Hero, Hireling, Monster, and boss can be told apart, in one style.
- What was blank: every object with HP (egg sacs, walls, chests, orbs, effigies, and so on) and the civilians. What looked alike: 60 scenario Monsters, summons, companions, and Hirelings that borrowed the picture of another, and every dealt or home-made Hero, who showed only the picture of the class.
- `art/tokens/` holds 57 new ink drawings (55 drawn, 2 put together from them), and `tools/art/tokens.ts` lists them with 47 parts of the book's own pictures and 57 more faces for Heroes. `tools/art/index.ts` puts them in the index as `TOK-...`. 21 loans are left, each of them the same creature in another list or a beast of the same kind.
- `src/game/faces.ts` gives each Hero a face of their own ancestry (104 faces, and at least four for each ancestry). It suits the class where the book has such a picture, stays the same for the same Hero, and no two at one table are alike. The plan of a battle, the roster, and the campaign all ask it, so a Hero looks the same on every page and on the map. A picture that the player chose goes along into a campaign.
- A picture that could not be read is asked for again, a little later each time (`PortraitStore` and `Face`). Before, one failure on a phone left that piece blank for the whole battle. Whatever has no picture at all shows a stranger or a claw, never an empty shield.
- The Cursed Colossus lies over its 32 squares as one drawing (`Look.slab`), and not as 32 tokens.
- `tests/unit/token-art.test.ts` starts every scenario in every mode and holds all of this. The art may now take 12 MB of the page (it takes 11.6), and the limit of the whole page stays 15.5 MB.
- **The build:** 14,806,708 bytes, sha256 `6191eff98d837f80e9ae38643ec09ac74924769accd2def92313cebab7284eab`. The owner's private artifact holds it.
- **Checked:** the typecheck; the whole suite (418 files, 18,605 tests; the crops of two Monsters and the picture of the Colossus changed while it ran, and the two art files passed again on the final data); `npm run smoke` in Chromium, Firefox, and WebKit; `heroes.ts` in all three; `shell.ts` in Chromium; `campaign.ts` in Chromium (rival) and WebKit (solo), and `town.ts` in WebKit, at 390 x 844; `play.ts` in Chromium and Firefox; `ios.ts` (247 checks); `speed.ts` (two runs, every limit held). After that only the crops of Salttide's Shade and of one civilian changed, and the art tests and the smoke test passed again. The tokens were looked at in all three browsers, and all 135 Monster pictures on one sheet.
- Still to draw then: the summons, the beasts, the Hirelings, five Monsters, and more Hero faces. Version 1.4.0 has them all.

## 2026-12-29: version 1.2.0, RC532

- The game now plays RC532, which holds the owner's change-by-change review of RC529 to RC531. Rulebook and game carry the same rules again.
- 256 ledger entries whose text changed were checked again by two auditors, and two new headings got rows (`rule.2-9-4.hazards`, `rule.8-2.powers-and-attacks`). All 3,775 entries are audited. Nobody signed their own correction; `qual.a.adamantine`, corrected by an auditor, was signed by the session's lead.
- What a player may notice: an effect on "each enemy within X" stops at Blocking Terrain (772); limited benefits ask first, such as Headlong Rush and Cataclysmic Pulse (441); a sleeping Monster with Still Form can be damaged as an enemy (7854); a swallowed Hero may drink a potion; Monsters with a bow see past 12" for that attack (7749); a party is not defeated while an ally can still revive a Hero; and an Adamantine shield calms attacks, not Powers.
- Readings D-1144 to D-1156 say how unclear words were read. Two could go into the book: "within 1"" of an area effect takes in the diagonal neighbours (610 against 772, D-1153), and nobody revives anybody once the last round is over (D-1148).
- Final file: 14,091,181 bytes, sha256 `1083a472d204e0cb0c3bec586c70e510215f48c383e06918b10a0eebf89b8f4d`.
- Passed: the whole suite, in two runs (12,511 unit, golden, and property tests, and 6,080 scenario and campaign tests; four outdated tests were corrected after them and pass on their own); on the final file `smoke`, `play` (26), `ios` (247, when it runs alone), `heroes` (1,569 in each browser), `town`, `campaign`, and `replay` (72 battles, the same in three browsers). `sim`: 4,783 battles over all 38 scenarios, and `campaign.ts --quick --finale`: 176 campaigns (123 solo, 53 against a rival), each to its end, none bad.
- **Not done for 1.2.0:** a Critic's verdict, and so new G9 and G10 evidence and `npm run accept`; `mutations`, `speed`, and the rival study.
- The private artifact holds this file (updated 2026-12-29).
- In this container WebKit crashes on every page, an empty one too, because its software renderer (llvmpipe) uses an instruction that the machine refuses. `GALLIUM_OVERRIDE_CPU_CAPS=avx` in front of the command helps.

## 2026-12-28: version 1.1.0, RC531

- The game now plays RC531 (`RC` in `extract/lib/source.ts`), which writes down the owner's rulings and the RC530 fix list (`docs/RC530_FIXES.md`, now done).
- 479 entries whose text changed were checked again: most already matched; the rest were corrected and signed by a second auditor. Engine changes include Hidden (harm judged from what an ability can do), Cinder Wall (one burn per combatant each round), the Forest Guardian's two wake dice, Boss penalties from enemy zones and Auras, scroll teleport range, ending ongoing effects (Summons, conditions, and Temporary HP of Powers and special items; never scroll or potion effects), consumables, and Searing Blood.
- Merged with 1.0.1 on `main`. Final file: 14,096,509 bytes, sha256 `32ff0a89527048948d2dbcfd795888c8dd303c5b494c72e900cacb515749c026`.
- Passed on that build: the whole suite (18,468 tests, 0 failed), the browser matrix (40 of 40), `replay`, `mutations`, `sim` (12 minutes over all scenarios, none bad), `heroes` in three browsers, `ios`, `town`, and `speed`. All 3,773 ledger entries are audited; the last seven were signed by the session that merged.
- **Not done for 1.1.0:** a Critic's verdict, and so new G9 and G10 evidence and `npm run accept`.
- FIG-18 is redrawn for RC531's A.11 and taken into `extract/base/`.

## 2026-12-28: version 1.0.1

- Final file: 14,074,917 bytes, sha256 `4b778fd91e3fb0b54961636b2db8b54711f46d0518ad854d83648bdb3a6ce680`, source hash `2853c5cbe43fff11`.
- Corrected: the four small flaws of 1.0.0 (caption ahead of the map, rivals who Hide and walk out, "?.", and the rapier with two names); faults in setup placement; and every known way in which the Shifting Mirror Maze gave away its solid ice wall. One rule, `tried()` in `src/engine/move.ts`, now decides when a wall is found.
- Checked: the Critic and a second reader both pass commit ec3534a, with minors only. After that came two small corrections (hidden terrain of other kinds; a log line that said "runs into" after a mere study), which no reviewer has read.
- The whole suite before the second correction: 18,176 tests, one failure, a time limit on a loaded machine that passes alone. The browser matrix on that build: 39 of 40; the solo campaign in WebKit stopped once at a contrast check of "Leave Town" and passes on the final file. On the final file itself: 597 tests of the parts that changed, `play.ts` at 390x844 and `hosts.ts` at 1440x900 in three browsers, and the solo campaign in WebKit.
- **Not run on 1.0.1's last builds:** the long simulation, replay, mutations, `heroes.ts`, `ios.ts`, `town.ts`, and `speed.ts` suites, and `npm run accept`. To close the gates, run them at this source hash and record G9 and G10.
- Open minors, maze: in PvPvE a wall that only the mover's party knows still ends their undo; "runs into the solid Ice Wall" comes before the line of the walk and has no wall number; the Magistrate's place of arrival, a flier's step past a wall's corner beside raised ground, and rare Pulls by Monsters can still hint at the solid wall.
- Open minors, elsewhere: a Monster Group placed by hand is one small cross without a name; the Secret Door's marker tells nothing when pressed; the story card can name another than the one acting, and at 844x390 with four Heroes it covers names; "The usual" in Town has empty boxes; a Rope is told twice; long Hero names break on a narrow briefing; at 390x844 with text at 150% one line is cut off. A Hero of Speed 4" who carries the Survey Map cannot jump with it.
- Unexplained: Firefox once stood still at 1180x820 ("Nothing to do for 48 seconds"). It never came back; a safeguard timer was added.
- Safari was tested only in WebKit profiles, never on a real device.

## 2026-12-27: version 1.0.0

- Final file: 14,063,580 bytes, sha256 `4fc2cdbb8d888b04dc27b514237e19e9c29f7baa2975eee6619cbeac1475913d`, source hash `f1ca055311e29914`.
- Whole suite: 18,071 tests, 0 failed. Simulation: 20,198 distinct battles and 240 campaigns, none bad. The ten-minute sample of gate 10: 7,475 more, none bad. Study of the real rival: 7,040 battles. Replay the same in Node and three browsers.
- The last round found and corrected two faults: a rolled package that broke the Hero maker, and saved games hidden after a slow start.
- Exceptions on record (G6): Captain over Veteran 63% and Warlord over Captain 60%, Recruit against a beginner 37% for the beginner, the Carrion Crows at Veteran 57%, and a Warlord's average of 268 to 317 ms of work for an action (aim 250).
- Open minors: the caption can run ahead of the map in the Monster Phase; rivals sometimes Hide and then walk out of hiding; "Of which tradition?." has a full stop too many in the maker; one rapier bears two names in a campaign. `campaign.ts` solo stopped twice at a typed address just after a reload and passed in 8 of 8 later runs; the cause was not found.
- Safari was tested only in WebKit with 13 iPhone and iPad profiles, never on a real device.

## 2026-12-27, 08:15 UTC: the code is final, and the last runs are on

- Critic (G9) and Playtester (G6) pass, each in their own words in the evidence. The rival's code is final as of "game: who can still get out this activation ...".
- Running: the whole rival study on a frozen copy of the final code, and `tools/sim.ts` g9full and g9light on a frozen copy of the same engine with the rival of 04:00.
- Then: G6 (`--evidence`), G7 `balance`, G9 `simulation`, the browsers once more on the final page, gates 6 to 10, `npm run accept`, the release, the artifact, and the report.

## 2026-12-27, 04:00 UTC: the code is frozen for the last runs

- The owner's document of open rulings is followed in play and shown in the Codex as "Ruling" notes (`data/owner-rulings.json`, `docs/OWNER_RULINGS.md`). Two auditors went over it; their four majors are corrected (Nimble Escape is optional, objective markers block their squares, unbanked Coins are lost in the Chasm, and scrolls count as Powers for the Talents that say so).
- Every combatant has a face at every zoom. iPhone and iPad: `node tests/e2e/ios.ts`, 247 checks on 13 WebKit profiles pass on this code.
- Rival: carriers leave with their treasure, purposes hold for a whole activation, and nobody Hides where the weather reveals them. Dealt parties carry a light in the two pitch-dark scenarios. The levels were tuned again (`src/rival/taste.ts`).
- Whole suite: 18,065 tests; the last run had 2 failures, both from the tuning, and both corrected since.
- Running on a frozen copy of the commit "game: the levels, settled": the rival study, 5,016 fully checked games and 15,048 lighter ones, a Playtester, and a Critic. Then campaigns, replay, mutations, the browser matrix, gates 6 to 10, the release, and the report. **Do not change `src/`, `data/generated/`, `data/effects/`, or `data/art/` unless a major is found:** gate 9 wants the same source hash.

## 2026-12-26, 23:05 UTC: the owner's document of open rulings, and art for everyone

- The owner asked (22:50 UTC) that every point of the document "Heraldry RC529: draft wording for the open rulings" is settled in the game, and that no combatant is ever a blank token. The document stands in `docs/owner/open-rulings.md`. It outranks RULINGS.md, READINGS.md, and the seed rulings of the brief. The manuscript is not touched.
- Art: 85 loans in `tools/art/index.ts`; the test asks that nobody is without.
- Rival: wins by leaving at once, keeps one judgement for a whole activation, does not idle or wait in a corner, does not hide in a storm. Ladder on 50 to 150 pairs: Warlord over Captain 69%, Captain over Veteran 67%, Veteran over Recruit 69%, Recruit over the beginner 58%.
- Now: nine agents in lanes `or-1` to `or-9`, one part of the document each; then freeze, study, simulation, gates 6 to 10, release.

## 2026-12-26, 22:10 UTC: gates 3, 4, and 5 passed; the last corrections

- Gates 3, 4, and 5 pass. All 3,764 ledger entries are audited. Blind readers named the style in 14 of 24 logs (gate 6).
- The last judges (`wf_abc04844-97d`): the Campaign critic (two majors), the Critic (one major: the report left looted items out of Coin Value), and the Playtester of the rival (six majors: Captain and Warlord waste turns when plans tie) fail. `wf_527dc56c-fed` corrects them: lanes `rival-ties` and `last-words`.
- Next: land both, look again at exactly those corrections, set `LEVELS` if a step is still under 65%, freeze, `tools/rivalstudy.ts --fresh`, then gate 9's runs (`tools/sim.ts`, `tools/campaign.ts`, `tools/replay.ts`, `tools/mutations.ts`, the browser matrix), gate 10, the release, and the report.
- `tests/e2e/learn.ts` fails on a busy computer and must be run again when it is quiet (`tutorial` in G8 is recorded as failed until then).

## Facts about this container

- `git push` to `main` works. `gh api` (REST) only.
- Chromium is at `/opt/pw-browsers/chromium`; Firefox and WebKit were installed with `npx playwright install firefox webkit` and `install-deps`.
- `/mnt/project-files/` does not exist. Builds go to the private artifact.
- Four cores: `HS_WORKERS` limits test workers during a fan-out.

## 2026-12-26, 02:15 UTC: the page's size, and the rival at the table

- The built page had grown to 15.8 MB, over the hard limit, because the engine and the content stood in it twice. `src/boot.ts` is now the one script for the page and for the rival's worker, packed as `#hs-code` and run as `#hs-run`: 12.95 MB.
- The worker never opened the rules in WebKit (a worker of a page from disk may not read a Blob there), and `tools/smoke.ts` could not see it. `unpack` writes into the stream directly, and the smoke test now asks the worker to open the rules.
- `src/game/rival.ts` seats the planner of `src/rival/`: four levels, six styles, and in some battles a second style, all from the plan's seed.
- Tailpieces (the large pictures of the briefings) are packed at 768 pixels instead of 576: art 10.88 MB (the brief asks for 10.4, and allows 11), page 13.45 MB.

## 2026-12-26, 02:50 UTC: sweep 2 is in, and what it left

- Chapters 6 to 9: 1,476 of 1,480 abilities fired in random battles and 4 are explained (`node tools/fired.ts`). Full suite of 02:42: 16,035 tests, 13 failed. Seven of them are corrected since; three wait for the engine queue of the content wave, two for the rival's corrector, one for the table's.
- Three batches of Secondary Objectives each had a helper `mark` and `done`, and the last one loaded spoke for all three. Renamed, and `init` now reports a second helper or rule of the same name.
- The campaign bot plays whole campaigns, but 7 of 8 solo campaigns with real battles ended in four deaths after a median of 7 adventures. Before G7: find out whether the scripted players, the engine, or the scenarios cause it, and play `node tools/campaign.ts --mode both --name full2` once all 36 scenarios stand.
- Waiting for an auditor who did not write them: every row that `node tools/coverage.ts --list tested` names, the two poison rows (4415, 4435) among them.

## 2026-12-26, 03:20 UTC: all content stands

- The last 20 scenario batches landed: 0 entries unwritten, 3,689 of 3,764 audited. The 75 others are "tested": somebody corrected them last, and somebody else must sign.
- Running: `wf_6c6f99c5-c28` (scratchpad `wf/sweep3.js`): those 75 rows in rounds until none is left, two needs of the scenario layer, and `tools/outcomes.ts` for gate 5. `wf_d318024d-819` (`g3.js`): the corrections of the table after round 4; its critic and playtester failed that round (Luck prompt odds, coarse pictures since packed larger), so a round 5 is needed.
- The rival's corrector is done: Veteran beats Recruit 69%, Captain beats Veteran 72%, Warlord beats Captain 67% (100 to 108 pairs each; the brief asks for 400), and Warlord solves all 60 puzzles. Open for G6: the beginner wins 13% against Warlord (target under 10%), Coinhounds win 40%, and Recruit at size 1 wins 36% against the beginner.

## 2026-12-26, 05:00 UTC: a new usage window

- Full suite of 03:25: 16,200 passed, 1 failed (wording of the log in a test, corrected since).
- Running (resume with the same script after a limit): `wf_d318024d-819` (`g3.js`, corrections of round 4 and up to two more rounds of critic and playtester), `wf_cc160841-1c4` (`sweep3.js`, the last 75 rows, two needs of the scenario layer, `tools/outcomes.ts`), and `screens.js` (campaign screens, Town Phase, the Heroes, and why solo campaigns are lost).
- Next for the lead: evidence and gates 3, 4, and 5 as these land; the 400-pair ladder and styles study (G6); then G8.

## 2026-12-26, 05:20 UTC: one reading for each wording

- `docs/READINGS.md` lists all 1,116 readings that agents reported; `docs/RULINGS.md` has 60 more general rulings (R-267 to R-326) and five amended ones; `docs/OWNER_QUESTIONS.md` has the 25 readings to confirm in the final report.
- A reviewer found ten wordings that two parts of the game read differently. `consist.js` corrects them and has them audited; those ledger rows go back to "tested" meanwhile.

## 2026-12-26, 08:10 UTC: ten wordings settled, static board passed

- `consist.js` is done; its auditor left nine findings (R-327, R-328, and R-02 as amended settle them). `consist2.js` corrects them and has every remaining "tested" row signed. Ledger: 3,723 of 3,764 (98.9%).
- G3: the blind reader's board passes with no major finding (`static-board`). Critic and Playtester still fail on seven majors (a preview one attack off, the Luck prompt of a Sorcery, the Strongbox under a gravestone, the camera at the start of an activation, the log after Skip, the coarse Strongbox picture); `g3.js` corrects them.
- `lane.sh land` now refuses files with conflict markers.
- Solo play: `tools/autopsy.ts` measures why Heroes die. The scripted party wins about one PvE adventure in ten; G7 needs a better player or a closer look at the balance.

## 2026-12-26, 09:55 UTC: a new usage window, the computer restarted

- Ledger 3,758 of 3,764 (99.8%); `consist2.js` (`wf_44f3a485-2c6`) signs the last six and looks for ground zones that catch a flyer.
- G3: the board passed the blind reader twice; `g3.js` (`wf_d318024d-819`) goes on with look 7 of Critic and Playtester.
- G5: `tools/outcomes.ts --name g5`: 2,963 battles, none broken, every scenario played to every ending at every size but for three cells (sun-drowned-2 PvE sizes 1 and 2, undermarches-2 PvE size 3, no win yet). A run for them is under way.
- Screens of the campaigns: third look (`screens.js`, `wf_dcb2a6b1-25f`).
- New: `g567.js` (`wf_2140f10e-a4e`): Scenario critic, adventures played by hand, a better unattended player for solo campaigns, and the rival's ladder and styles with `tools/rivalstudy.ts`.

## 2026-12-26, 10:45 UTC: campaign screens done, four engine faults, G8 begun

- `screens.js` is finished: campaigns, Town, and Heroes passed through three looks each, all findings corrected.
- Full suite at 10:11: 16,830 passed; the other 7 belonged to entries under correction and pass since.
- G4: ledger 100%, every ability heard (4 explained). 500 fresh battles (`g4b`) broke in four: `heraldry-arena-faults` (`wf_8fac4d69-ecc`) corrects them and plays unseen sets.
- G5: only sun-drowned-2 PvE at sizes 1 and 2 has not been won yet.
- G8 begun: `g8.js` (gaps against the brief in `docs/G8.md`, tutorial, Codex, accessibility).

## 2026-12-26, 18:10 UTC: falls are done, the Codex passes, and the last looks go on

- `falls.js` has ended after four reviews. Its last finding (a Potion of Levitation did not hold somebody who is Pushed over an edge) is corrected by the lead: R-342, `tests/unit/levitation.test.ts`, and the reviewer's own tests in `audit-falls-4.test.ts` pass.
- Lead: whatever a rule gives "to a party" was lost, or stopped the game, while that party had no Leader (`MORE.party` in `things.ts`). Solo campaigns 3029, 3046, and 3052 now run to their end.
- Lead: the scripted solo player sends one strong Hero on adventures. Only the unattended campaigns play like that now (`SOLO.few`, set in `tools/campaign.ts`); the advice in Town plans for all of the player's Heroes.
- The Codex passed its sixth look. G3 failed look 11 on four majors (support actions, class actions, Wild Shape, and Determined Resolve do not say what they do); `fix:close-3` has them. G8 accessibility look 2 failed on three, all with the largest text; corrected. G5 look 6 and the ladder run.
- One Finale in 49 never ended (seed 3038). The scripted party now concedes after Round 100 (15877), and the replay follows it. That seed ends by itself today, so no rules fault was found behind it.

## 2026-12-26, 16:25 UTC: every entry of the ledger is audited

- **3,764 of 3,764 entries are implemented, tested, and independently audited.** The sweep of placed hazards passed its third audit. Corrections from here on may reopen single rows.
- R-336 now follows the text and the golden tests ("nearest legal point below", 1417); the engine was right, and the reviewer's calculation in `audit-falls-1.test.ts` was corrected to it (6 of 6 pass). `falls.js` is at its second review.
- G3: look 10 failed on three majors (a Sorcery's preview says "65% to cast it", the Traps variant's price is not told, and a Reaction hidden under "More below" at 360 x 640); `fix:close-2` has them.
- G5: the Pressure Plate of Ancient Tomb Entrance Hazard lay in a wall on two boards; `fix:scenario-4` has it.
- G8: all 13 accessibility findings corrected, look 2 runs. The Codex critic's fifth look found that search inside an open page leads nowhere on a phone; `fix:codex-5` has it.
- The full suite must be run on a quiet machine: under the load of the agents one of four parts ended in 50 minutes (3,879 of 3,879 passed), and the others were cut off.

## 2026-12-26, 15:05 UTC: everything restarted after a usage limit

The limit struck about 14:20, and the container restarted; no landed work was lost. Running now (scripts in the scratchpad's `wf/`; after a limit resume each with its run ID):

- `wf_ce9a8f82-ff4` (`placed.js`): the sweep of placed hazards is done (102 tests in one table); its auditor reads it. 26 rows wait for a signature.
- `wf_5677c8f4-29a` (`falls.js`): falls beside chasms and narrow pits (R-335 to R-337), scenario maps in the arena.
- `wf_2ec31620-9b6` (`g3b.js`): the 19 minor findings on the first table, then critic and playtester.
- `wf_2b0d938a-1fe` (`g56.js`): the scenario critic's fourth look, the scripted adventurer, then the ladder and `tools/rivalstudy.ts`.
- `wf_82e9b8aa-edd` (`g8b.js`): accessibility corrections and looks, the Codex critic's fourth look, then speed. The Newcomer passed the tutorial at their third look; their five minor findings are corrected.
- Benchmark on a quiet machine: cloneState 6.4 us, an answer 726 us, legal actions 509 us, a simple action 393 us, a Monster's step 770 us.

## 2026-12-26, 14:05 UTC: the first table before its last look

- `g3.js` ended after nine looks. The static board passes: a blind reader named the side and state of all 32 pieces. Both majors of look 9 were corrected by the lead (the preview of a second Agile attack in `src/engine/odds.ts`, with a test; the Strongbox picture in four ink levels). They had stayed open because the correctors were not allowed to touch those files.
- `wf_eaf9cb84-0a3` (`g3b.js`) corrects the 19 minor findings, then critic and playtester look again (up to four rounds). When both pass: `docs/evidence/G3.json` through `tools/record.ts`, gate 3, the first private artifact.
- Art payload 10.92 MB (hard limit 11), page 13.96 MB (target 14.5).

## 2026-12-26, 13:25 UTC: every placed hazard at once

- `consist3.js` ended with its third audit failing: a Monster failed the Checks of placed hazards, where line 529 has it pass them. New rulings R-333 and R-334; the doubled R-329 (who wins when nobody escaped) is now R-332.
- `wf_ce9a8f82-ff4` (`placed.js`) sweeps every hazard that the 120 Secondary Objectives, the 36 scenarios, and the clocks place, in one table-driven test, and an auditor reads the text against the table. Up to four rounds. 13 tests of `audit-consistency-e3` fail on purpose until then.
- Running besides: `wf_d318024d-819` (critic and playtester, look 9), `wf_2140f10e-a4e` (the scripted adventurer), `wf_8fac4d69-ecc` (arena faults, round 3), `wf_8b3f8368-56e` (lessons and accessibility).
- `tools/record.ts` writes results and verdicts into `docs/evidence/G<n>.json`, each with the hash of the source it was measured on.

## 2026-12-26, 12:25 UTC: Secondary Objectives that broke the main one

Ledger 3,762 of 3,764. The same five workflows run (see the entry of 11:20). Where each stands:

- G3: look 8 failed on two old faults (odds of a second Agile attack, the coarse Strongbox engraving) and a second Condition hidden behind "+1"; `fix:table-8` has them, then look 9.
- G5: the scenario critic's third look found that markers of Secondary Objectives counted as Glyphic Stones or Clues, so sun-drowned-6 and greenmark-5 could not be won as printed. Corrected, with a test over every Secondary Objective in every scenario of its Climate. `build:adventurer` still runs.
- Arena: the four faults corrected; the reviewer found two around the Oil of Etherealness (4263), `fix:2` has them.
- G8: gaps built (`docs/G8.md`), 12 lesson findings and the Codex findings corrected; accessibility look 1, lesson look 2, and Codex look 3 run. Open: long tasks of up to 1.2 s when a battle begins (the limit is 100 ms), and every speed to be measured on a quiet machine.
- Consistency: only `clock.collapse` (the Aura is worked out once, and a passing wall shields for good) and a Monster's route through a Power's harmful area remain; `fix:2` has them.

## 2026-12-26, 11:20 UTC: adventures can be won by thinking

- Played by hand (5 adventures, size 3, Level 1, five Climates): 3 victories, 1 Withdrawal, 1 Catastrophe. The scripted player with the same party won 6 of 100; without its timidity (`QUEST.flee=0`) 32 of 100. The game is hardly harsher than the text (two faults corrected). `build:adventurer` teaches the player the eight principles.
- Rulings R-329 to R-331; `consist3.js` (`wf_5db0cdd4-fd6`) corrects the last corners of ground hazards. Tests of `audit-consistency-c4` fail on purpose until then.

## 2026-12-26, 19:25 UTC: the plan for the last day

- **The owner asked for economy** (10% of the week's usage left, one more window from 19:50 UTC) **and for the finished game this evening.** So: no new open-ended rounds of reviews. When a reviewer's look ends in corrections, one short agent checks only those corrections. Everything that a script can measure is a script.
- **Order:** let the running agents finish; correct; freeze the code at about 21:30 UTC; then the long runs of G6, G7, and G9 on the frozen source; then the release. Any change to `src/` or `data/` after the freeze makes G9's runs void.
- **Private artifact:** slug `4b09c25e-900d-4311-9cc5-f984a7f8d0e9` (declares `db`, `user`, and `downloads`). Republish with `publish_files`, `base_version` from `get_artifact`. `src/save/cloud.ts` copies the saved games to its private store.
- **New tools for G9:** `node tools/replay.ts --games 152` (evidence `replay`), `node tools/mutations.ts` (evidence `mutations`; 10 of 10 noticed).
- **G4:** every ability heard or explained (`fired`), 90 battles again without a fault. **Ledger:** 3,764 of 3,764 audited; the last audit passes with three minor findings on Large hoverers.
