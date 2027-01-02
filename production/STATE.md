# Production state - RC534 source, main

Newest first. Entries before 2026-11-01 are in `production/history/STATE-2026-10.md`; search it by keyword.

## Video game 1.6.0: a picture for every single combatant - 2027-01-02

Owner request (Claude project chat, 2026-12-30: "Ensure every combatant has a unique, well drawn, well centred, well cropped/framed piece of art to identify them"). In `game/`, every combatant in a battle now has a picture of its own, each member of a pack included. 617 new ink drawings were made with FLUX.2 klein 4B on the session's own computer (no cost, no outside service), and each was looked at. They are for the game only; none is placed in the book, and nothing in the book or its art changed. The owner's private artifact holds the 1.6.0 build. Details, checks, and the build's hash are in `game/docs/PROGRESS.md`.

## Video game 1.5.2 takes in RC534 - 2027-01-01

Owner request (Claude project chat, 2027-01-01, "Update the game files"): the files in `game/` are version 1.5.2 and carry RC534, the active manuscript. The game already played RC534's three rules, so only its printed text changed, together with six figures whose labels were corrected before the RC533 build. Typecheck and the whole game suite (18,612 tests) pass; nothing was checked in a browser. The owner's private artifact holds the 1.5.2 build (owner, the same day: "Update the page too"). Details in `game/docs/PROGRESS.md`.

## RC534 released (RC534-build-48) - 2026-12-31

Owner request (Claude project thread, 2026-12-31: "Run the build", then "Release RC534"). Release: https://github.com/xjordont/Heraldry/releases/tag/RC534-build-48 (633 pages, ledger commit `2c4a05f`). The shipped digital PDF is the reviewed one (SHA-256 `07662a18...`).

- **Candidate 30** (`20261231T233455Z`, at `56fe882`) passed every automated check on the first run, with no layout flags. Against RC533-build-47, 9 pages differ: 3, 4, 5, and 633 name the new RC, and 73, 565, 566, 574, and 612 carry the three rules. All 9 were looked at, with no major finding. 51 of the 58 review images are byte-identical to candidate 29 and carry their review and 59 minor notes forward.
- **Hero sheets and player aids.** Checked in the released PDFs after publishing (model review): all 24 fronts' portraits, curved captions, and starting Coins; the 17 changed Hero pages; and all 20 player aid sides. No fault found. Graveglass's reverse is full, with no spare row.
- **Follow-up, not started.** `game/` still names RC533 and already plays all three rules.

## Before the RC534 build: FIG-19 review renewed, and a first look at the Hero sheets - 2026-12-31

Owner request (Claude project chat, 2026-12-31, "Build the RC534 PDFs"). The candidate has not been requested yet.

- **Figure review.** The RC534 entry below says that no figure depends on the changed sections. That was wrong: FIG-19 is bound to all of Appendix B, so its review was stale and the candidate gate would have failed. FIG-19 shows B.6 setup, B.5 Coin Values, and Ironscar's SPD, none of which changed; its review is renewed (77 of 77, model review).
- **Hero sheets.** All 24 Heroes and the Wild Shape card were drawn with WeasyPrint from `sheet.py`'s own HTML, and looked at. Nothing overflows, and Graveglass's reverse is full but fits. This is a stand-in for Chromium: it does not draw the curved captions (base DEX and SPD, starting Coins) or the portrait mask, which only the release run shows.

## Manuscript: RC534, the three answers from the proofread - 2026-12-31

Owner request (Claude project chat, 2026-12-31, "Add all three as RC534"): settle the three questions that the proofread left open. RC534 is 4 exact patches at 5 places (`editorial/proposals/rc534-proofread-answers.json`, archived as `editorial/history/RC534.json`), and every line number stays as in RC533.

- **Wolf form** (B.4, line 17329): the +2 on Bite needs an ally "who is not Knocked Out", as in 6.13.
- **Mage Hand** (B.4, lines 17034 and 17070, Graveglass and Starcinder): an object moves only to another space within range and LOS, and never into a combatant's possession, as in 8.3.
- **Falling** (4.4.10, line 1467, and the same sentence in the Rules Reference, line 18198): a fall of 1" or less costs no HP, but the combatant still becomes Prone.
- **What follows.** The Hero card data is extracted again, and the longer text fits by measurement: Graveglass's reverse now fills all 28 rows. No Hero sheet was rendered, so look at Graveglass, Starcinder, and Mossgrave's Wild Shape card in the next build. No figure depends on the changed sections. PA-6 already says "then Prone", so no player aid changed, and `production/aids/fidelity.json` is recorded against RC534.
- **Game.** `game/` still names RC533 and already plays all three (D-331, D-538, and the 1" fall in `tests/golden/rules-4.test.ts`), so taking in RC534 is a text update (`game/README.md`).

The last PDF release (RC533-build-47) predates RC534. No book build was requested.

## Player aids and Hero sheets proofread against RC533 - 2026-12-31

Owner request (Claude project thread, 2026-12-31: "Start the proofread", then "Make the fixes" to the list of 20). All 20 player aid sides, the blank record, and the 49 Basic Heroes pages of RC533-build-47 were read against the manuscript. No manuscript text changed, and nothing was rebuilt or released: the released PDFs keep the old wording until the owner asks for a build.

- **Rules errors.** PA-2 (Disadvantage only when a Power or scroll calls for a Check from a higher-LVL Monster, 2.3), PA-3 (Dodge, 5.5.2; the higher of STR or DEX only when thrown, 5.1), PA-7 (Swim still cannot be Prone, 2.9.7), and the Hero sheets (six talents that cost NRG sat in the Powers table on Starcinder, Thornmere, Oathscale, Dawnwarden, and Furrowroot; `parse_rules` in `sheet.py`, with a new test).
- **Missing limits and unclear wording.** PA-1 (Hirelings' later attacks, Initiative ties), PA-3 (Reaction costs and limits, Prone, Resistant and Vulnerable), PA-4 (Severed Artery), PA-7 (Spot), PA-10 (step 8). Small now restates its rule on six Hero sheets, and carried-only weapons keep their traits.
- **Layout.** PA-4's arrow reaches its plaque (`flow(entry: true)`), its TAP tags share the text baseline (`cost-in`), PA-10's title line stays inside the margin, and section references have their space. PA-2's back columns and PA-3's Reactions table were rebalanced to keep each sheet to two sides; PA-3's STR and DEX bullet moved to Damage and AV.
- **Checked.** All 10 aids render with no warning at two sides each, and every changed side was looked at. The Hero sheets were not rendered: their text was measured with the sheet fonts and fits, so look at them in the next build.
- **Questions for the owner.** Three were left open: Wolf's Bite and Mage Hand in B.4, and a fall of 1" or less. The owner settled them the same day, and RC534 carries the answers.

## RC533 released (RC533-build-47) - 2026-12-31

Owner request (2026-12-31: "Yes" to building and releasing the RC533 rulebook PDF). Release: https://github.com/xjordont/Heraldry/releases/tag/RC533-build-47 (633 pages, ledger commit `e714cc3`). The shipped digital PDF is the reviewed one (SHA-256 `559d2e20...`), and it matched the local proof byte for byte.

- **Figures.** The figure semantic review was renewed for RC533 before the build (77 of 77; model review, not an independent human proof).
- **Candidate 28** (`20261231T000046Z`) passed every automated check, but the page review stopped it. "Effect: While wearing ...:" stood cut off from its bullets on pp. 207 and 209, and 9.1 showed only its head and one sentence on the Chapter 9 opener (p. 252, open since RC530).
- **Fixes** (`f52b7ef`, `tools/build_book.py`). A short paragraph ending in a colon now travels with the kept list it introduces (`Book.introduces`). A unit that starts its own page may fill the frame to within 8 pt (`FRESH_FIT`; 9.1 measures 692.1 pt against the 690 pt `FRAME_FIT`). Ten pages changed, and none were added.
- **Candidate 29** (`20261231T002846Z`, at `b9df4da`): all 27 contact sheets, 29 detail pages, and both covers reviewed by a model; 52 of the 58 images were unchanged from candidate 28 and carry their review forward. 59 minor notes, mostly keep gaps, and no major finding. Two Tier 5 items (pp. 207 and 209) still put their header and flavour on one page and their whole Effect on the next.
- The player aids and Hero records in the release were looked at as thumbnails only.

## Proof fixes before the RC533 build - 2026-12-30

Owner request (Claude project thread, 2026-12-30, "Push the fixes"): fix what a local RC533 proof build found before a build is requested. A full local `make clean all` and `tools/verify.py` (no review ledgers bound) found:

- Seven figure labels behind RC532: FIG-09 (push squares "in Grid Mode"), FIG-15 (Chasm Fall's lost objectives), FIG-18 (A.11 Wolf positions), FIG-37 caption (the Heart "no closer to Party A's edge than to Party B's"), FIG-51 (Group 2 in Shallow Water outside the mound), FIG-57 step 8 (a marker's own rule, and the way-in exception), and FIG-71 (Agile "or another of the same kind"); FIG-64's source range is 989-1012. Selfcheck, validation, and placements pass. FIG-18's Wolves keep their drawn positions.
- `production/art/SPOT_CATALOG.json` was stale for 243 flavour blocks, which stopped `build_book.py`; regenerated with `tools/art_catalog.py` (block ids and source lines only; titles and specs unchanged).
- Three layout gate failures: 2.7.3's last lines alone on a page (FIG-08 now follows the end of 2.7.3, which saves a page), the 7.17.3 head at a column foot (a separator rule straight under a heading is now sticky, `stick_head_rules` in `tools/build_book.py`), and a band rule through the last line of "Powers and Monsters" (`flowcols` columns now stop 9 pt above the band foot, `typst/heraldry.typ`).

After the fixes the local proof has no layout flags, 633 pages against 634, and all verify checks pass except the review ledgers (figure semantic review still at RC529, and no visual review). All pages were looked at on contact sheets. Still open: the 9.1 Monster Stat Profile head and one sentence at the foot of the Chapter 9 opener (since RC530); the Hero record sheets were not rendered (no Chromium download here). `make test` passes. No book build was requested.
## Tabletop and video game together on RC533 - 2026-12-30

Owner request (2026-12-30, "Get everything synced and up to date"): the game in `game/` is version 1.5.1 and carries RC533, the active manuscript. RC533's two sentences print what the game already played, so no rule of the game changed. The whole game suite and its browser checks pass, and the owner's private artifact holds the build; details are in `game/docs/PROGRESS.md`. No book build was requested, and the last PDF release (RC529-build-46) predates RC530 to RC533.

## Video game 1.5.0: no standing orders, a Luck button - 2026-12-30

Owner request (Claude project thread, 2026-12-30): remove the standing orders options from Settings, always ask about Reactions, and replace the Luck prompt with a Luck button that rerolls the last roll when a Hero could spend Luck on it and has Luck left. Done in `game/src/ui/` (`local.ts`, `table.ts`, `battle.tsx`, `options.tsx`, `card.tsx`, `settings.ts`), with `game/tests/unit/luck-button.test.ts`. Typecheck and the whole game suite (18,612 tests) pass; no browser could be installed in the container, so nothing was checked in a browser. The owner's private artifact holds the 1.5.0 build. Details in `game/docs/PROGRESS.md`.

## Video game 1.4.0: every token excellent - 2026-12-29

Owner request (Claude project thread, 2026-12-29): draw the game's token art with something other than Canva, make every thumbnail high quality, and zoom out and centre wherever a crop is awkward. `game/art/tokens/` now holds 297 new ink portraits (119 Hirelings, summons, beasts, scenario Monsters, civilians, and objects, 132 Hero faces, and 46 Monsters whose book picture is too wide for a token). They replace the 57 of version 1.3.0 and were drawn with the open model FLUX.2 klein 4B on the session's own computer, with no paid service. All 182 tokens that are cut from the book's approved art were framed again. The drawings are for the game only: none is placed in the book, and `assets/art/` and `production/art/` are unchanged. `game/docs/PROGRESS.md` says what was checked. The game still plays RC532. No book build was requested.

## Video game 1.3.0: art on every token - 2026-12-29

Owner request (Claude project thread, 2026-12-29): every battle map token of the game in `game/` shows art, no shield is ever blank, and each Hero, Hireling, Monster, and boss can be told apart in one style. The game has 57 new ink drawings in `game/art/tokens/` (made with Claude and Canva's image tool, looked at one by one), 47 more tokens cut from the book's approved art, and a face of their own ancestry for every Hero. The new drawings are for the game only: none is placed in the book, and `production/art/` is unchanged. `game/docs/PROGRESS.md` says what was checked and what is still to draw. The game still plays RC532. No book build was requested.

## Manuscript: RC533 "within 1"" and reviving - 2026-12-29

Owner request (Claude project thread, 2026-12-29, "Add as RC533"): put the game's two readings that could become book text into the manuscript. RC533 adds two sentences (`editorial/proposals/rc533-within-and-revive.json`, archived as `editorial/history/RC533.json`); every line number stays as in RC532. 2.7.3 (line 772): in Grid Mode an effect within 1" reaches every adjacent square, diagonal ones too, unless Blocking Terrain stops it, which settles 772 against 610 and 747 the way the game plays it (D-1153). Section 10's Defeated Heroes (line 11111, which 10.5.10's lines 14935 and 14939 rely on): once the last round is over, no ally can revive anyone, so that edge case ends as a Withdrawal, as the game plays it (D-1148). A printed Aura 1" is unchanged. Only FIG-08 and FIG-64 depend on the changed section; both were checked and still agree, and neither needs a redraw. PA-7 is the only player aid that covers 2.7 and still agrees; `production/aids/fidelity.json` is recorded against RC533. The game in `game/` still names RC532 in its source and already plays both sentences. The figure semantic-review ledger is still at RC529 (72 of 77 figures stale), which the next build's figure review covers. The last PDF release (RC529-build-46) predates RC530 to RC533. No book build was requested.

## Tabletop and video game together on RC532 - 2026-12-29

The game in `game/` is version 1.2.0 and plays RC532, so the rulebook text and the game carry the same rules. All 3,775 of its ledger entries are audited against RC532. `game/docs/PROGRESS.md` lists what changed in play, what was checked, and what was not (no Critic's verdict and no `npm run accept`). Two readings of the game could become manuscript text if the owner wants them: whether an effect "within 1"" (2.7.3 and 2.6) reaches diagonal neighbours, and whether an ally can still revive a Hero once the last round is over (10.5.10). No book build was requested, and the last PDF release (RC529-build-46) predates RC530 to RC532.

## Manuscript: RC532, the owner's change-by-change review - 2026-12-29

Owner request (2026-12-29): compare every rule change between RC529 and RC531 side by side, with reasons, and judge whether each one made the game better, before the book goes to print. The owner decided on all 489 changes and 11 older mismatches; RC532 applies the result as 280 exact patches (`editorial/proposals/rc532-change-review.md`, archived as `editorial/history/RC532.json`). Every optional limited-use benefit now says "may". Brought along: FIG-11, FIG-12, FIG-37, FIG-57, FIG-63, and FIG-77 (one tile fewer, because two bullets were joined), all figure line citations, the anchor of FIG-63, the Hero card data, and player aids PA-2, PA-4, PA-5, PA-9, and PA-10 (all ten checked and recorded against RC532). The game in `game/` still plays RC531 until its own update. The last PDF release (RC529-build-46) predates RC530 to RC532. No book build was requested.

## Figures: RC531 check - 2026-12-28

Owner request (2026-12-28, "Redraw both after merge"): bring the figures up to RC531 once it is on `main`. RC531 keeps every line number, and only FIG-18, FIG-37, and FIG-57 cite changed lines. FIG-18 and FIG-37 were already updated with the RC531 merge. FIG-57 step 8 now carries RC531's placement rule (outside zones unless Weather says otherwise, off other markers and placed areas, no part of the battlefield cut off). The other changed lines (Block pooling, Hidden harm, chosen HP loss, ending ongoing effects, Terror Aura, scenario wording, sample weapons, and A.11's rounds) appear in no figure. Selfcheck and validation pass. No book build was requested.

## Tabletop and video game together on RC531 - 2026-12-28

Owner request (2026-12-28): check that the tabletop and HTML5 versions both work from the latest rules, and merge everything to `main`. `game-rc531` (RC531 manuscript and game 1.1.0) is merged with `main`'s last game fixes. Brought up to RC531 as well: the Hero card data (re-extracted: Agile on 13 weapon entries, and Versatile), PA-10 step 8 (the other nine player aids already agree; `production/aids/fidelity.json` is recorded against RC531), and FIG-18 (Satchel and Dire Wolves where A.11 now puts them), which the game shows too. The seven rule lines that had no audit in the game's ledger were checked and tested; the game already played them as written. The last released PDF is still RC529-build-46. No book build was requested.

## Manuscript: RC531 setup placement - 2026-12-28

Owner request (Claude project thread, 2026-12-28): make sure everything the HTML5 game learned is in the rulebook. Since RC530, game 1.0.1 found only one more rules gap: setup could stack markers on one another or wall off part of the board. RC531 adds one sentence to 10.1 step 8 and 30 short wording fixes that the game's RC531 audit asked for, among them Block pooling, Terror Aura range, Hidden harm, chosen HP loss, the sample sheets' Agile and Versatile text, A.11's Dire Wolf 3, and the Under Passage without a length (`editorial/proposals/rc531-setup-placement.json`, archived as `editorial/history/RC531.json`). The game in `game/` now plays RC531. `dist/` and the last PDF release predate RC530 and RC531. No build was requested.

## Video game: version 1.0.1 - 2026-12-28

The browser game in `game/` is at version 1.0.1, delivered to the owner as a file and as a private artifact. It corrects the small flaws of 1.0.0, faults in setup placement, and the ways in which the Shifting Mirror Maze gave away its solid ice wall. It played by RC529; version 1.1.0 takes in RC531. The full acceptance run was not repeated for 1.0.1. Checks, open minors, and what was not run are in `game/docs/PROGRESS.md`. The GitHub release is still to be made by the owner.

## Hero cards and player aids: RC530 - 2026-12-28

Owner request (Claude project thread, 2026-12-28): bring the Hero card data and the player aids up to RC530, so `main`'s checks pass again. `typst/heroes/basic-heroes.json` is re-extracted from RC530 (`python tools/hero_cards.py extract`): 21 of the 24 Heroes have changed text (among them the Light weapon trait, Nimble Escape, Nomad, Elven Grace, and Dimensional Step). All ten player aids were stale against RC530, not only PA-1; each sheet's RC528 to RC530 section diff was checked and every line RC530 made wrong was corrected, among them PA-1's Summon activation and Hide, PA-2's Monster end position, PA-5's Burning, Cursed, Hidden, and Weakened, PA-6's forced-movement distance, PA-7's Hide, PA-9's Buy and Sell Goods and Monster Writ, and PA-10's alternating placement and 8" Monster distance. Short clarifications were added only where they fit. `python tools/render_aids.py --png` renders every sheet to exactly two sides, all 20 sides were checked by eye for overlap, and `production/aids/fidelity.json` is recorded against RC530. `tools/run_tests.py` passes (423 tests). The Hero record sheets were not rendered (`sheet.py heroes` needs Playwright, not installed here), so their cell-fit check waits for the next build. No build was requested.

## Figures: RC530 figure updates - 2026-12-28

Owner request (Claude project thread, 2026-12-28): bring the rule figures in line with RC530 as merged on `main`, on a branch for review; merged to `main` at the owner's word ("Merge"). Figure line citations now point at RC530 (`tools/remap_figure_lines.py`, plus a by-hand pass for the 3-digit citations that tool skips; it also misread "U+2045" as a line number, restored). Changed to match RC530: FIG-09, 10, 11, 12, 13, 15, 18, 57, 62, 63, 65, 67, 68, 70, and 77 (redrawn for the nine 7.4 bullets), and the maps FIG-23, 27, 28, 29, 34, 35, 40, 50, 51, and 56, plus spec notes for FIG-22, 36, and 37. FIG-37's passage is shortened to about 38" along its centre line (bends of 3.5" instead of 8"), closer to RC530's "about 36"", with the Fonts, Heart, Shade, chests, and Group 2 moved with it, by the owner's choice; the map prints no length. `make parse` and `make_figures.py` ran clean: selfcheck, SVG validation, registry, and placement checks pass; the 26 changed SVGs, `manifest.json`, `placements.json` (RC530 block ids), the scenario coverage report, and `production/inventory/` (now RC530) are regenerated. The figure semantic-review record is not restamped; the next build's figure review covers it. No build was requested.

## Figures: RC530 figure check - 2026-12-27

Owner request (Claude project thread, 2026-12-27): check the 72 figures whose source sections RC530 changed. 17 need work before the next book build: redraws of FIG-77, FIG-28, and FIG-37 (the last is the owner's call), and label or caption fixes to FIG-09, FIG-10, FIG-11, FIG-12, FIG-13, FIG-15, FIG-18, FIG-56, FIG-57, FIG-63, FIG-65, FIG-67, FIG-68, and FIG-70. The other 55 still match. The list, reasons, and open calls are in `editorial/proposals/rc530-figure-check.md`. No figure or manuscript change was made.

## Manuscript: RC530 rules clarifications - 2026-12-26

Owner request (Claude project thread, 2026-12-26): settle every open rules question the HTML5 game build recorded, then "Ok fix all that" and "Both". RC530 applies 489 approved exact patches (`editorial/proposals/rc530-rules-clarifications.json`, archived as `editorial/history/RC530.json`). They come from the owner-approved Claude Doc "Heraldry RC529: draft wording for the open rulings": rulings R-01 to R-343, owner questions 1 to 30, and readings D-1 to D-1143, plus the errata found while checking them. On 2026-12-27, after the game finished, 59 more patches folded in its printed oddities and design notes. The decision record is `editorial/proposals/rc530-rules-clarifications.md`, the figures to update are in `editorial/proposals/rc530-figure-check.md` (with an addendum for the maps the follow-ups touch), and the game fixes that follow are listed in `game/docs/RC530_FIXES.md`. The FIG-56 and FIG-37 content anchors follow the new deployment text. The changed sections touch the source evidence of 72 figures, which need a fresh look before the next build. `dist/` and the last PDF release predate RC530. No build was requested. The game in `game/` (version 1.0.0) plays RC529 with the owner's rulings; `game/docs/RC530_FIXES.md` lists what it changes to take in RC530.

## 2026-12-27: digital edition 1.0.0 finished

- The video game in `game/` is finished: all gates pass, and the owner has `heraldry.html` as a file and as a private artifact. The GitHub release `game-v1.0.0` is still to be made: the platform refused releases for the session that built it (HTTP 403). It must not be marked latest, so that the rulebook keeps that place. It plays by RC529 and the owner's settled rulings (`game/docs/OWNER_RULINGS.md`). The manuscript is unchanged: those rulings still wait for an approved patch. Results and open points are in `game/docs/PROGRESS.md`.

## 2026-12-26: digital edition, gates 3, 4, and 5 passed

- Gates 3 (first table), 4 (all Monsters, talents, items, and Powers), and 5 (all 36 Core Scenarios) of `game/` pass, and all 3,764 entries of the rules ledger are audited. Gates 6 to 10 are in progress: the rival's levels, the campaigns' and reports' last corrections, then the long runs. Details are in `game/docs/PROGRESS.md`.

## Video game: G2 rules engine - 2026-12-25

The game passes G2: the worked example, the Examples of chapters 2 to 5, the 24 ready-made Heroes, and 12,028 random activations all hold, and every ledger entry of chapters 2 to 5 is independently audited. In all, 1,545 of 3,764 entries are audited, now with every class, both learning modes, and the adventure rules. The full suite has 7,829 passing tests and 6 failing ones with known causes, which are being corrected. Next is G3, the first complete battle on the real screens. Details are in `game/docs/PROGRESS.md`.

## Video game: G1 rules core - 2026-12-25

The game passes G1, and G2 waits only for three second audits. 1,205 of the 3,764 ledger entries are implemented, tested, and independently audited, among them nearly all of chapters 2 to 5, the ancestries, most class rules, the Town Phase, and the Journeys. All 24 ready-made Heroes compute to their printed statistics, and 12,028 random activations broke no rule of the state. Not yet written: most items, Powers of the higher Tiers, most Monsters, and most scenarios. Details and the next jobs are in `game/docs/PROGRESS.md`.

## Video game: G0 foundations - 2026-12-25

Owner request: build the single-player video game from the attached brief (`game/docs/BRIEF.md`), straight to `main`. All of it lives in `game/`; nothing in `source/`, `assets/`, `figures/`, `typst/`, or `config/` changes, and the book build is unaffected. G0 passes (`cd game && npm run gate -- 0`): the toolchain builds one HTML file that opens from disk in Chromium, Firefox, and WebKit, and the engine contracts and types are written. Progress is in `game/docs/PROGRESS.md`; this log gets one entry for each gate.

## Final product: RC529-build-46 released - 2026-12-14

Owner request: "Perfect everything and push it to publication".
**Released:** [RC529-build-46](https://github.com/xjordont/Heraldry/releases/tag/RC529-build-46), 618 pages, review ledger `6114271`. The shipped digital PDF's SHA-256 (`431d05cd...`) equals the reviewed candidate's, and the compact PDF's (`f91426ae...`) does too; `dist/RELEASE.json` lists all eight assets, and the release is the repository's latest.

**Candidate.** One request (`20261214T053426Z`, at `795d83e`) returned CANDIDATE_READY with every gate passing except review currency. All 56 review images matched the local proof byte for byte. Against RC528 candidate 26, 47 images were unchanged and carried their review forward; the nine changed ones (sheets 1, 2, and 22 to 26, page 618, and the back cover) were reviewed fresh, with pp. 27, 509, 540, 541, 576, 577, 578, and 618 also read at full size. No blocker or major. 136 minor notes stand, all carried from build 45 less the two repaired ones (p. 8 folio and p. 618 word break).

**In this release since build 45:** the RC529 Basic Mode setup fixes (Appendix B and FIG-19), the tailpieces for 2.1 (p. 27) and 11.2 (p. 509), and the two cosmetic repairs above. 4.4, 7.17, and 8.4 keep their white section ends by the owner's choice.

## Final audit before the RC529 release: two cosmetic fixes - 2026-12-14

Owner request: "Perfect everything and push it to publication". Audit of RC529: typography lock, doubled words, spacing, cross-references and Contents anchors, bold-term drift, Monster references, Hero cards, player-aid fidelity, and build readiness all clean; no manuscript change. The two playtest questions from the outstanding-issues audit are closed with no change, on the RC520 and RC521 druid analysis: Wild Shape forms sit at the Hybrid baseline and give up casting, **Block**, **Parry**, and hand items; Bear is the lowest-damage Apex form, and a Monster it knocks **Prone** stands free at its next activation. The owner confirmed the `GEMINI_API_KEY` secret is deleted.

Two accepted review notes from builds 44 and 45 are repaired, both without moving text:

- **p. 618, back cover:** the game facts no longer hyphenate ("adven-tures") or end on a single word (`typst/cover.typ`: no hyphenation, optimized breaks, high runt cost).
- **p. 8, blank verso before Chapter 1:** it no longer carries a stray folio "6" (`footer-content` in `typst/heraldry.typ` skips a page with no numbering between the front matter and the main matter).

Tests cover both, and the column-fit tailpiece rule (two cases). Left as accepted, by design: the keep gaps, the scenario and section-end space, and the 8 pt header offset of a table continued across columns on an opener page (the repeated header keeps its geometry so layout cannot oscillate).

Local proof (`python tools/dev.py layout run`, clean and repeated): LOCAL_QA_PASS_REVIEW_REQUIRED, 618 pages, `layout_qa` flag-free. Its review images are byte-identical to RC528 candidate 26's except sheets 1, 2, and 22 to 26, page 618, and the back cover, which hold the RC529 text, the two tailpieces, and these two fixes. `python tools/dev.py check` passes (423 tests).

## Tailpieces 2.1 and 11.2 placed by column fit - 2026-12-14

Owner chose "Column fit for 2.1 and 11.2" after measuring the five unplaced tailpieces in RC528-build-45: none had 1.6 in across the full width, but 2.1 (p. 27) and 11.2 (p. 509) each had a mostly empty right column. `endart` (`typst/heraldry.typ`) now takes the unit id (`unit:`, passed by `tools/build_book.py`) and, when the full width is too short, places the approved piece out of flow in the right column at column width or smaller, under the same 1.6 in minimum: below the unit's last line when the text ends in the right column (2.1), or beside it, foot level with the last line, when the text ends in the left column and the right column of that page holds no marker (11.2). `place` takes no space, so no text moves. 4.4, 7.17, and 8.4 have only 1.1 to 1.25 in in one column and stay white, as the owner accepted.

Local proof (`python tools/dev.py layout run`, RC529): LOCAL_QA_PASS_REVIEW_REQUIRED, 618 pages; the tailpieces print on p. 27 (255 x 155 pt) and p. 509 (255 x 163 pt), clear of the thumb tab; extracted page text differs from RC528-build-45 only on the RC529 pages (version line, Appendix B, and the pages that carry it). `python tools/dev.py check` passes (421 tests). No build was requested, so the next candidate needs the usual all-page review.

## RC529: Basic Mode setup gaps closed - 2026-12-14

Owner: "Fix everything", replying to an outstanding-issues audit of RC528 that found four setup gaps in Appendix B. Six exact patches were promoted as RC529 through the revision engine (`editorial/history/RC529.json`); no line was added or removed, so no block id or figure citation moved. Each fix follows the 10.1 Setup Roll-off defaults:

- **B.6 Terrain:** the Setup Roll-off winner places the road, which is **Open Terrain** and not a terrain piece (so the Basic Mode "every other terrain piece as Cover Terrain" line no longer catches it); the sides then alternate placing the 6 pieces, loser first.
- **B.6 Deployment:** the Roll-off winner chooses its deployment edge before terrain, the other side takes the opposite edge, and Heroes are placed alternately, loser first.
- **B.6 Monster Setup and B.7 Advanced Ogre:** the sides alternate placing the 3 Monster Entry markers, loser first; the Ogre's fourth marker is placed by the winner, before Monster Setup.
- **B.2 step 3** now starts with the Setup Roll-off; **B.3** lists "Skeleton Warrior" models.

FIG-19's panel B notes and metadata were updated to match (same 504 x 432.9 pt size) and its review re-bound (gate 77 of 77). Player aids are unaffected (fidelity PASS); hero cards untouched. `python tools/dev.py check` passes (421 tests). No build was requested: `dist/` and the last release still describe RC528-build-45.

Still open from that audit: the one-flow layout (Trial C) and the five unplaced tailpieces await an owner decision, and the `GEMINI_API_KEY` secret retired on 2026-11-03 could not be checked from a cloud session.

## Final product: RC528-build-45 released, with the section-start rule checked on every build - 2026-11-07

Owner request: "I would like to keep it so each section heading starts on a new page, if possible, or at least at the top of a column. Please integrate all of what we've learned here to finalize our workflow and then build a final product."

**Released:** [RC528-build-45](https://github.com/xjordont/Heraldry/releases/tag/RC528-build-45), 618 pages, review ledger `25b8c04`. The shipped digital PDF's SHA-256 (`8852d240...`) equals the reviewed candidate 26's.

**Section starts.** Every numbered section starts a page or a column top, apart from the opener shares (pp. 26, 59, 72, and 580) and the Appendix C run-on (C.13). The flow report now lists any section that starts mid-column (`mid_column_section_starts`), and the build card points the review at that list.

**Candidates.**
- **23** (`20261107T052704Z`) matched the local proof byte for byte. p. 12 set the 1.3 introduction in one column beside an empty column. A short introduction before a unit too tall for a column under its head now balances on its own page (`ccd26d8`).
- **24** (`20261107T055134Z`) got a full three-reviewer pass, which found five majors:
  - p. 100: 6.7's head alone on its page. The short-run rule had balanced a 675 pt table under a 648 pt column (`91f83de`).
  - The Appendix C band rule resting on the first line of C.3, C.5, C.8, and C.12. Build-44 had the same fault. Fixed in `4220bc0`, `bfbf95a`, and `27c1c6a`: 5 pt below the band.
  - Vaultfang's stat bar heading the right column of its balanced profile (p. 282) was ruled minor.
- **25** (`20261107T062208Z`) was superseded before review.
- **26** (`20261107T070155Z`) was reviewed and released. Its renders match candidate 24 except the six fixed pages. The four images that changed (sheets 5, 25, and 26, and page-0100) were re-reviewed. The rest carry candidate 24's review forward, as the build card allows.

**Gates added (layout_qa fails on them):**
- `head_alone`: a page whose body is only its heading. It flagged p. 100 on candidate 24, and it caught C.8 alone on its page in a local proof that used 8 pt below the band.
- The rule test now runs from a line's letter tops, so a rule resting on the letters fails. On candidate 24 it flagged exactly the four Appendix C pages.

**Minor notes accepted (139):**
- keep gaps where the carried unit could not fit;
- tail pull-backs under D-02 d (pp. 588 and 605);
- the Appendix C band gap: 5 pt after a section head against 8 pt inside page units;
- the back cover's "adven-tures".

## One-flow development round; band-gap made safe - 2026-11-06

The owner chose "Develop further first" for the one-flow model (Chapters 2, 5, and 6). A local proof of the 748-line `trial-c.patch` against `13cfccc` (in the session scratch folder, not in the repository) now works as follows:

- **Waiting figures.** The composer decides how to settle a figure that would float past a heading, from the previous pass's positions, kept in `build/flowplan.json`. There are no page turns and no holes; figure fit shrinks two such figures.
- **Convergence.** It converges from a clean build in five passes. Two clean builds agree on 604 of 605 pages (p36 differs).
- **Last pages.** Chapter 6's last page balances (it was uneven by 302 pt), and Combat's last page balances the same way in both builds.
- **Tailpieces.** 14 of the 19 section tailpieces find homes in their own chapter, each used once:
  - 2 of 4 in Chapter 2;
  - 1 of 4 in Combat;
  - 11 of 11 in Chapter 6, where they sit beneath ancestry, background, and class entries they were not drawn for (pp. 91-93).
  - Five have no gap at the 1.6 in minimum: 2.1, 2.5, 5.2, 5.3, and Combat's chapter-end piece.

| Chapter | Pages before | Pages after |
|---|---|---|
| 2 | 24 | 19 |
| 5 | 21 | 14 |
| 6 | 53 | 42 |

The book would fall to 605 pages, with `layout_qa` flag-free. The owner was sent before-and-after sheets but declined the follow-up question, so adoption is not decided. Nothing of the model is in the repository.

**Band-gap (`7372239`).** The trial found that `band-gap` (`41562b2`) read its own position, which its own spacing can move at a page foot, so layout could oscillate. It now reads a zero-height probe placed before it. This is preventive: the book has not met the case, and a fixture sweep did not reproduce it. A clean full build of main with the fix gives 628 pages and differs from the `007d94a` verification build only on pp. 492-493, which come from `6ff78a6`: the Pressure Clocks again split 3 and 1, as in build-44.

## Rulebook-layout skill trialled: six lessons adopted, art reuse rejected, one-flow still in development - 2026-11-06

Owner request: "I think we should consider implementing all aspects of the skill. Run tests and trails to determine which parts of the skill are helpful and lead to improvements then incorporate that permanently into our design workflow." The owner held off on design-artifact integration. Every trial was a local proof measured against RC528-build-44; no CI build, candidate, or release was requested.

**The yardstick (`4351fc7`).** `tools/layout_flow.py` measures every column foot and classifies each one left over 60 pt short by what tops the next column, read from the positions the build embeds: a section end, a keep gap (with what was carried whole), or an interior void. It also compares two PDFs. `layout_qa` now fails the gate on a hairline drawn through text; on candidates 19 and 20 it finds exactly the five pages the all-page review found, and build-44 is clean.

Build-44 baseline:

| Bare column-foot space | Total |
|---|---|
| Before a heading carried whole | 93,737 pt |
| Section ends | 34,209 pt |
| Before a flow piece carried whole | 21,095 pt |
| Before a figure kept whole | 17,678 pt |
| Before a table kept whole | 7,270 pt |
| Interior voids | 1,939 pt |

**Adopted:**
- **Figure fit** (Trial A; `2ee8af0`, `007d94a`): a full-width figure carried to the next page is scaled to close the page above it. The floor is its own 9 pt label scale, about 96%; the skill's 80% gave 7.9 pt labels and 282 small-type flags. FIG-14 and FIG-16 are fitted and the book falls from 630 to 628 pages. The second commit makes it work from a clean build, as in CI.
- **Card-table pairs** (`a071a8c`, `6ff78a6`): in tables of six or more entries, the first two and the last two entries travel together, so Wild Shape Forms no longer leaves Lion alone overleaf. Shorter tables keep free breaks, because the four Pressure Clocks otherwise split only in the middle and left 195 pt bare.
- **Contents gutter** (`6330937`, `9092c12`): page numbers get their own right gutter, and titles wrap at a word with a hanging indent, never hyphenated. "2.6 ... Rounding" no longer drops its number to a line of its own.
- **Index** (`6330937`, `007d94a`): terms file ignoring a leading "The", so the seven bosses file under their names, and a letter head keeps two entries with it.
- **Docs** (`de5fbd4`): `docs/LAYOUT_WORKFLOW.md` gains how to measure a layout change, the trial method, and these lessons; `docs/VISUAL_QA.md` uses the flow report as its pointer list; DESIGN records the rules.

**Rejected:**
- **Reusing approved art in short columns** (Trial B). It cut keep gaps by 34% and section-end space by 72%, but every reusable piece appeared twice, 86 placements came from another chapter, and subjects mismatched: weapons under Potions (p174), armour under Poisons (p180), and sewer rats under the Icebound Court (p462). Purpose-made gap art, commissioned through the owner's art workflow, is the route if gaps are to carry art. No overlay code was kept.
- **Moving a figure within its section.** It would mean redesigning the column bands, and reading order would change.
- **The low right-column start rule.** It has one real case, and moving it only trades a low start for a bare foot.
- **Capping index entries at three references.** The owner's locator design deliberately cites more.

**Confirmed already in place:** a median of 49 characters per line; ledger rows that never split, with repeated headers; split panels that keep their tint and rule; two editions that paginate identically; no painting repeated on a spread; and sorted, deduplicated index references.

**Verification.** A clean full build of main at `007d94a` gave 628 pages and 2,419 pt less keep-gap space. Figure fit placed both figures, `layout_qa` was flag-free, and verify failed only `visual_review_currency`. `6ff78a6`, which restores the Pressure Clocks layout, came after that build and is covered by tests only. The book differs from build-44 on the Contents, pp. 58 and 67 (and everything after them shifts back two pages), Wild Shape Forms, and the index, so the next candidate needs the full all-page review.

**One continuous flow per chapter** (Trial C; owner-gated, not adopted). The prototype covers Chapters 2, 5, and 6:

| Chapter | Pages before | Pages after |
|---|---|---|
| 2 | 24 | 18 |
| 5 | 21 | 15 |
| 6 | 53 | 42 |

The book would fall to 605 pages, with section-end space near zero in Chapters 2 and 5 and no stacked bands there. The costs:
- it reverses the 2026-10-12 fresh-page rule, D-01, and 12a for each chapter adopted;
- 13 section tailpieces lose their place;
- a 360 pt hole remains on Combat p78;
- the figure barrier does not always converge.

The owner chose "Develop further first": make the page turn converge, give the lost tailpieces homes, fix Chapter 6's uneven end, then show the result again. The patch (504 lines, `trial-c.patch`) is in the session's scratch folder, not in the repository.

**Build note:** one full book compile peaks at about 7.5 GB, so parallel builds on this 15 GB machine were killed. Run one at a time.

## RC528-build-44 released after four candidates and layout fixes - 2026-11-06

Owner request: `/build-release`, then, when candidate 18's review found major defects, "Fix the layout, then release (Recommended)".

- **Candidate 18** (request `20261106T134010Z`) failed review. Its majors were all pre-existing, pixel-identical in RC528-build-43: stacked column bands that read as one column (pp. 197, 402, 432, 485, 493), a running-head shield cropped to a band, "Preparation Steps" stranded from its steps (p. 370), and an Ashborn profile opening at a column foot (p. 578). They were fixed in `f28bded` (the shield) and `c0fa950` (a band hairline, and headings kept with the units they open).
- **Candidate 19** (`20261106T145325Z`) was reviewed page by page by three review subagents. They found new majors:
  - My band hairline struck text where bands abut (pp. 218, 402, 419, 485, 490).
  - An item header was stranded at a page foot (p. 209).
  - FIG-52 had an empty column beneath it (p. 435).
  - Eight equipment card tables repeated their heading as a title (p. 200 and its neighbours).
- **Candidate 20** (`20261106T152451Z`) had the card-table fix only (`d0bc1f0`); it was not released.
- **The fixes, in `bfdd5c7`, `41562b2`, `2593d0d`, and `e56c12f`:**
  - The hairline is now drawn only where there is room: in a gap, or in a fixed band's own slack. Whatever follows a natural flow whose last lines reach the right column starts 8 pt lower, so its rule has room. A flow that ends in the left column gets no rule. An unbalanceable tail keeps its band hooks.
  - An item's tier label and name line are one run-in block.
  - A piece is pulled into the next page's tail only from the foot of the right column, and never when doing so would empty most of a short column region.
  - DESIGN 6.10 and 8.5 record the rules; the tests cover each case.
- **Candidate 21** (`20261106T163350Z`, RC528-candidate-21) differs from candidate 19 only on the 22 fixed pages (198-202, 204-212, 218, 402, 419, 432, 435, 436, 485, 490). The other 21 contact sheets, 27 detail pages, and 2 covers are byte-identical images to the ones the subagents inspected. I reviewed the six changed sheets, page 200, the covers, and every changed page at full size. It was bound with 111 minor notes and no majors (ledger `6f49976`). The minor notes cover keep gaps, short section ends, empty partner columns at unit boundaries, the Evil Eye content note, and "adven-tures" on the back cover.
- **Released:** [RC528-build-44](https://github.com/xjordont/Heraldry/releases/tag/RC528-build-44), 630 pages. The shipped digital PDF's SHA-256, `a558bc44…94fbd` (175,923,423 bytes), equals the reviewed candidate's. The compact companion, `eacb007a…`, is byte-identical to the candidate's, so compaction is now reproducible. Candidates took about 6.5 minutes in CI.

Checks: `make test` passes (389 tests in 41 modules); every local proof converged at 630 pages, with verify failing only `visual_review_currency` before binding.

## Build times: compact companion 12 times faster, verify in parallel, one setup - 2026-11-03

Owner request: "an optimization and simplification pass ... of the codebase and workflow on GitHub. Hopefully, we can get build times down and reduce redundancy." GitHub's step timings showed where the time went: the candidate spent 21.5 of its 27 minutes in `make test clean all`, of which `tools/digital_compact.py` alone took 10.9 minutes, and verify took 4.3; the release spent 12 of its 24 minutes in the same compaction (its rebuild is only about 3 minutes, because the measurement cache hits and the layout converges in one pass, so reusing the candidate's files instead of rebuilding would save little and was not done).

- **`tools/digital_compact.py`.** For each of 334 images it rescanned all 628 pages to find where the image sits; it now records that during its one scan. Its save used `garbage=4`, which hunts for duplicate objects and took over two minutes for 0.4% of the size; it now uses `garbage=2`, and `no_new_id` keeps the file ID. On the released RC528-build-43 digital PDF, here: 18 min 23 s before, 1 min 28 s after; same pages, bookmarks, links, attachments, and lowest raster (149.7 ppi); 62.50 MB instead of 62.24 MB; and the companion is now reproducible (two runs give identical bytes, so the candidate's and the release's will match). The rescan fix alone was checked to give byte-identical output apart from the file ID.
- **`tools/verify.py`** runs its independent checker tools side by side (each writes only its own report); the two that read `build/positions.json` start once it is written, and `STATUS.json` keeps its key order. Its slowest check, `tools/layout_qa.py`, extracted each page's text five times and its drawings twice; it now does each once per kind (200 s to 88 s, report byte-identical). On a local proof build of the book: verify 295 s before, 102 s after, every report identical, and the only failing check `visual_review_currency` (the committed review is bound to the released PDF, as expected). The proof built cleanly end to end with the final code (10.9 min here, cold cache).
- **One shared setup.** `.github/actions/build-setup/action.yml` replaces the eight setup steps both build workflows repeated (Python and the lock, the measurement cache, the LFS art list, its cache and fetch, the art check, and the dependency check).
- **Simpler.** `config/production.json` no longer mirrors page geometry and type from `config/design_tokens.json` (the only source; preflight checks the tokens directly). Preflight drops `--baseline` (it repeated `manuscript.check`) and its machine-specific tool probe, so a local `make` no longer rewrites `production/preflight.json` with this machine's details. The art intake reads its Pillow pin from `requirements.lock`; the unused `make digital` alias is gone; `build_request.py wait` and `release-wait` poll every 120 s instead of 240.

Expected effect, first seen at the next requested build: the candidate falls from about 27 to about 13 minutes and the release from about 24 to about 9. No manuscript, art, or rendered page changed; the tool and config changes alter the PDF's embedded input identity, so the next build re-measures once. Checks: 378 tests in 41 modules pass; preflight passes; every workflow parses.

## Project audit: retirements, simpler docs, and release fixes - 2026-11-03

Owner request: "broadly audit the entire project to ensure everything is set up as elegantly and simply as possible." Four read-only audits (tools and tests, workflows, docs, data and config) were checked finding by finding; the owner then approved four retirements, three release and README changes, and merging the design documents. No manuscript, art, or build change; nothing alters a rendered page, but tool, config, font, and Typst changes alter the PDF's embedded input identity, so the next build re-measures once.

- **Retired.**
  - The Gemini paid-API art pipeline: three workflows, `mark_generate.py`, `art_variants.py`, and `art_composition.py`, the API half of `art_generate.py` (its prompt helpers are now `tools/art_prompts.py`, with byte-identical prompts), and the Gemini keys in `config/art_style.json`. Its records stay. The owner should delete the `GEMINI_API_KEY` secret.
  - The unreleased Typst Hero record: `typst/heroes/*.typ` (the data JSON stays), `hero_sheet_qa.py`, the render half of `hero_cards.py`, its slow tests, its QA records, and `hero-records.yml`. CI and cloud sessions no longer fetch the portraits.
  - The ChatGPT Work ZIP route: `art_work_package.py`, `import-work-bundle.yml`, the inbox, and the art skill's offline-package mode and `bundle` command. Delivery is by Git push only; a worker that cannot push stops and reports. `make art-packages` builds only the skill ZIP.
  - `MASTER_PROMPT.md`, moved to `docs/history/`; its binding requirements are now in `docs/PROJECT_CONTRACT.md`.
- **Docs.** `DESIGN_SPEC`, `BOOK_DESIGN_PLAN`, and `DESIGN_REFINEMENT` are merged into `docs/DESIGN.md` (cited section numbers unchanged; Typst and tokens won every disagreement, listed in `docs/history/DESIGN_HISTORY.md`). The build card is `docs/BUILD_CARD.md`. Retired to `docs/history/`: `RELEASE_STATUS.md`, `reports/`, the reference studies, `design-decisions.md`, the editorial ledger, the art hand-off, and the Hero-sheet research; `LAUNCH_CHECKLIST.md` is deleted. This log keeps November onward. Stale lines were fixed across the README, BUILD.md, AGENTS.md (new By-task rows), the role contracts, and the art docs.
- **Release and README.** The release's `SHA256SUMS.txt` will list every attached file (it listed the ZIP's contents and missed the aids and Hero PDFs); the release ZIP no longer carries the dist PDFs or the previous `dist/RELEASE.json`; the candidate and release run on `ubuntu-24.04`. The README bot no longer writes a recent-commits block, so it commits only when status changes. All of these first run at the next requested build.
- **Smaller fixes.** The push guard also waits for `pending` and `requested` runs; `dev.py --python` keeps a venv interpreter and `dev.py check` runs the suite without GNU Make; roles are counted from the catalogue; preflight drops print-era and stale-route checks. Removed: `query_typst.py`, `contact_sheet.py`, `render_reference_pages.py`, the retired Cinzel font, print-era QA files, `budget.json`, an RC486 repair script, stale Hero previews, and unread config keys. `.gitignore` uses global `*.pdf` and `*.zip` rules.
- **Left for the owner.** No build step makes the C.13 play aid that the 2026-10-12 decision said is built every time. GitHub Pages is serving the repository's Markdown publicly (Settings, Pages). Candidate review JPEGs (about 19 MB each time) accumulate in LFS. On a Windows PC, the project's `context7` entry may need `cmd /c npx`.

Checks: `python tools/dev.py check` passes (378 tests in 41 modules; the 23 fewer tests covered removed code); every workflow parses; preflight passes 6 of 6.

## Cloud session setup; blind editorial reviewer; preflight after references removal - 2026-11-03

Owner request, from the automation recommendations: add the cloud session setup hook and the blind editorial reviewer, and nothing else.

- `.claude/hooks/session-start.sh` (SessionStart, Claude Code cloud sessions only): installs `requirements.lock` into `.venv` (skipped while the lock and the script are unchanged), puts `.venv` first on PATH, and fetches the 24 Hero portraits named in `basic-heroes.json`, the same list CI pulls. In a fresh pointer-only clone it took 17 seconds and fetched 24 real PNGs, leaving the rest of the art as pointers; a rerun took 0.1 seconds; a changed lock reinstalled; a failed install left no hash, so the next session retries; outside a cloud session it does nothing. With it, `test_hero_cards` passes in a cloud checkout for the first time.
- `blind-editorial-reviewer`, a sixth shared role (`docs/agents/`, `.claude/agents/`, `config/agent_workflows.json`): read-only (Read, Grep, and Glob), Opus at high effort, and it rates current and proposed lines under shuffled keys without the rationale, as the RC528 humanizer review did. Preflight checks that it stays read-only and names the orchestrator model. Claude Code loads new agents at session start, so it was not run in the session that added it.
- CI had been red since `2957b43` (the owner removed `references/`): preflight still required `references/reference_manifest.json` and `references/README.md`. It no longer requires them, and the manifest check passes with a note when the manifest is absent (it runs again if the folder returns). Nothing else was changed for the removal; `tools/render_reference_pages.py` and some docs still mention `references/`.

Checks: `python tools/dev.py check` passes (401 tests in 43 modules, preflight 7 of 7); preflight fails, as intended, when the reviewer is given Edit. No manuscript, art, layout, or build change.

## Reference books: owner holds the rights - 2026-11-02

Owner: "I own the rights to all those PDFs so stop worrying about it." Public access to the reference books is not a concern, so the GitHub Support request and the tag move listed in the purge entry below are optional, not required. The books stay local-only in `references/private/pdfs/` as set up by the purge; returning them to the repository would be an owner decision.

## Reference PDFs purged from Git history - 2026-11-02

Owner request: "purge the reference PDFs from history," after the repository was made public with the ten reference books (and, deeper in history, an earlier mistaken 22-book set) stored through Git LFS. `git filter-repo` removed `references/private/` from all 1,716 commits on `main` and the eight release and candidate tags, and replaced the 29 full LFS IDs (SHA-256) wherever they appeared with their first 16 hex characters, so the stored files can no longer be requested by ID. Every commit ID changed; the tags were moved to the rewritten commits, and their GitHub Releases are unchanged. Commit IDs recorded in older ledgers and in this log refer to the old history. A bundle of the old history was kept in the cleaning session's scratch space only.

Follow-ups in this commit: the books are local-only in `references/private/pdfs/` (already ignored); `.gitattributes` loses its LFS rule for them; the reference JSON files use `sha256_prefix`, which `tools/render_reference_pages.py` and `tools/preflight.py` now match; `references/README.md`, `README.md`, and `docs/LARGE_FILES.md` say so; `tests/test_repository_hygiene.py` and `.claude/hooks/git-guard.sh` allow no tracked PDF at all; `tools/check_history.py` skips, with a note, when its CI base commit no longer exists after a rewrite. Tests: 42 of 43 modules pass (`test_hero_cards` needs the LFS portraits, absent in the cleaning checkout); preflight passes.

**Every existing clone must be replaced** (the owner's PC, the art PC, and any Codex workspace): move any local copies of the books out of `references/private/pdfs/` first, then re-clone, or run `git fetch origin` and `git reset --hard origin/main` once, and put the books back. A `git pull --rebase` from an old clone would replay the old history; the hygiene test and the push guard would refuse the PDFs it brings back. Still open for the owner: GitHub Support must remove pull request refs #1 and #2 (which still contain the PDFs), cached views of the old commits, and the LFS objects themselves.

## Commit and push guards; `/build-release` skill - 2026-11-02

Owner request: "Implement all the best fixes you can to streamline things," after today's release run had to be cancelled and re-dispatched because a push landed during it, and after the repository went public with the reference books tracked. Added:

- `.claude/hooks/git-guard.sh` (Claude Code, before any `git push`): refuses a push whose outgoing commits add or change a PDF, ZIP, key, or `.env` file (except the reference books listed in `references/sample_pdfs.json`), and refuses a push while "Build candidate" or "Rebuild verified delivery" is queued or running on `main`. It asks the GitHub API, which needs no token for a public repository and uses `GH_TOKEN` when set; if GitHub can't be asked, it allows the push with a note. Override for one push: prefix it with `HERALDRY_ALLOW_PUSH_DURING_BUILD=1`. Bash, git, grep, and curl only, for Git Bash on Windows. Checked against eight sample cases, including a faked running release.
- `tests/test_repository_hygiene.py` (CI, every client): fails if any such file is tracked, with the same exception. Confirmed to fail on a staged stray PDF.
- `.claude/skills/build-release/SKILL.md`: owner-only `/build-release`, which runs `production/codex-build/CODEX_BUILD_CARD.md` with the lessons from today (no pushes during a run, how to recover when `main` moved, and checking that the shipped PDF hash equals the reviewed one).
- `docs/AGENT_OPERATIONS.md` lists the guards.

Tests: 42 of 43 modules pass locally; `test_hero_cards` fails in this cloud checkout only because the Hero portraits are LFS pointers here (CI fetches them). Open for the owner: the ten reference books under `references/private/pdfs/` are publicly downloadable while the repository is public.

## RC528 released as RC528-build-43 - 2026-11-02

Candidate 20261102T191639Z (RC528-candidate-17) passed every automated check, and its all-page visual review was bound in `9bfe864`. The release run that review started (run 42) was cancelled: `.claude` tooling commits had been pushed to `main` after it began, so its publish step would have refused. A manual dispatch from `0175c36` (run 43) then released [RC528-build-43](https://github.com/xjordont/Heraldry/releases/tag/RC528-build-43): `RELEASE_RESULT.json` reads `RELEASED`, and the digital PDF's SHA-256 (`a12a95e3a12a...`) equals the reviewed candidate's. Assets: the digital PDF and its compact companion, player aids, basic Heroes, the blank Hero record, the specimen, the release ZIP, and `SHA256SUMS.txt`. `dist/` now describes RC528-build-43.

## Manuscript snapshot protection hook - 2026-11-02

Owner request: add a Claude Code hook that enforces the immutable-snapshot rule. `.claude/settings.json` now runs `.claude/hooks/protect-snapshots.sh` before every Edit, Write, MultiEdit, and NotebookEdit; it refuses any `source/Heraldry_RC*.md` path (POSIX, Windows, or relative) and points to `tools/revise_manuscript.py` and `python tools/dev.py manuscript`, which run through Bash and are unaffected. It uses only bash and grep, so it also runs under Git Bash on Windows. Checked against six sample inputs (three snapshot paths blocked; `source/versions.json`, a proposal, and a lookalike directory allowed); preflight and the agent-workflow, package, and developer-tools tests pass. A shell command such as `sed -i` on a snapshot is not intercepted; `tools/check_history.py` still catches any changed snapshot.

## context7 MCP server added - 2026-11-02

Owner request: add the context7 MCP server (`claude mcp add context7 -- npx -y @upstash/context7-mcp`). It is registered at project scope in `.mcp.json`, so every Claude Code session on this repository can look up current documentation for Typst, PyMuPDF, pypdf, and the other locked dependencies. No API key is configured (context7 works without one at a lower rate limit). No manuscript, art, layout, or build change.

## RC528 art bindings restored; release build requested - 2026-11-02

Owner request: rebuild the latest PDF for release. Candidate 20261102T172918Z failed at its artwork step: 54 approved illustrations were still bound to their pre-RC528 catalogue spec, so the build would have left them out. In every one the only change was the quoted flavour text the RC528 humanizer pass reworded; the owner had said "assume no art is affected or needing regeneration" and approved re-binding all 54. Each now carries a `spec_rebinds` record and the RC528 spec, with the image unchanged; `tools/check_art.py` passes. `tools/build_request.py check` now catches a stale art binding itself, so this fails in seconds locally instead of after a CI run.

Candidate 20261102T174706Z then passed every automated check, but its all-page review found a major defect: on p. 446 the "AI Steps" label ended a column with its content on p. 447 (also in RC527-build-41, and a second case on p. 449). Cause: when `flush` split a segment into a flowing run and a balanced tail, a bare bold run-in label could close the run while its content opened the tail; only headings were protected. Bare run-in labels now count as bare heads, so the split never falls right after one and the label travels with its content (`tools/build_book.py`, two regression tests). A local proof passed all 15 stages with the same 628 pages, and both strandings are gone. Candidate 20261102T174706Z is not released.

## Test pipeline: same tests, a third of the time, run once where it matters - 2026-11-02

Owner question: are the 397 tests needed, and can the pipeline be faster without losing anything? Nearly every module guards something real (manuscript integrity, revision rollback, release gates, page-position evidence, layout regressions, art delivery), so no protection was cut. Changes: `tools/run_tests.py` runs both suites (tests/ and the art skill's) one module per process in parallel, with the same tests and the same pass/fail result (`tests/test_run_tests.py` proves it reports failures, errors, import problems, and empty modules); `make test`, `dev.py check`, CI, and both build workflows use it. The suite takes about 40 seconds on 4 cores (66 on 2) instead of about 2 minutes 20, and `dev.py check` about 46 seconds. Removed duplicate runs: the build-request and review-ledger helpers no longer run the suite locally before committing their one JSON file, and CI no longer runs on a push of just that file, because the build it starts runs the suite first. Removed `tests/test_manuscript_repairs.py`, which only compared two historical snapshots that the revision engine and the history check already keep immutable. A release cycle now runs the suite about 4 times instead of about 8.

## Back-cover thumb tab removed; GitHub workflows trimmed - 2026-11-02

Owner request: "Fix the index tab on the back cover and optimize GitHub workflows." `typst/cover.typ`'s cover pages now clear the document's page background, so the Index thumb tab (and any opener frame) no longer prints on the digital back cover. A recompile of the digital edition from the proof's composition changed only the back cover (and page 4, the colophon edited earlier); still 628 pages.

Workflows: `Update GitHub README` ran twice per push (on the push and again after Repository checks), and each run installed the full locked environment without a pip cache, pulled about 8 MB of Hero portraits from LFS, and ran the whole test suite before rewriting two README blocks. It now runs once per push, plus after each workflow that commits to `main` (the list a test enforces both ways), installs nothing, pulls nothing, and tests nothing; `tools/update_readme.py` is standard library only. Repository checks now skip log, status, and proposal-only pushes and cache the Hero portraits per OS, so LFS bandwidth is spent once rather than on every push. The release and Hero-record workflows cache the Playwright browser. Build and release gates are unchanged.

## RC528: humanizer revision applied - 2026-11-02

Owner: "approve all. assume no art is affected or needing regeneration based on these change." All 131 patches of `editorial/proposals/rc528-humanizer-review.md` were promoted as RC528 through the revision engine (`editorial/history/RC528.json`; snapshot SHA-256 `9b697e4cd5e2af0b...`); the nine lines the quality review left as written were not applied. The snapshot equals the reviewed candidate byte for byte. Follow-ups bound to the new source: all 77 figures regenerated by `make_figures.py` with selfcheck, validation, and check_scenmaps clean and every SVG, the manifest, and the placements byte-identical (no source line moved); the 43 reviews the gate marked stale re-bound with an RC528 delta record after confirming no patched text is drawn or captioned (gate 77 of 77); player-aid fidelity re-recorded for pa02, pa08, pa09, and pa10 (lore and intro wording only, nothing quoted on a sheet); hero cards unchanged (B.4 untouched); the art catalog and illustration list regenerated for their quoted flavour text, with no image or approval changed. No build requested; `dist/` and the last release still describe RC527-build-41.

## Digital-only; InDesign removed - 2026-11-02

Owner instruction: "Remove any workflow or reference to InDesign. Remove any workflow or reference to physical printing", choosing to go digital-only. The InDesign export (its tools, workflow, tests, config, and `dev.py indesign`) is deleted. A build now delivers the digital edition and its compact companion; the cream and white inkjet editions, separate covers PDFs, calibration sheet, print instructions, inkjet preflight (`verify_inkjet_pdf.py`), cream-versus-white checks (`print_checks.py`), white ornament marks, and printer-overscan renders are gone. The interior composition (`build/book-cream.pdf`, compile mode `interior`, formerly `print`) is still what the structural checks read, so pagination is unchanged; it is never delivered. The release review, its hash binding, and `tools/review_aids.py` now use the digital PDF, with its first and last pages as the covers. Player aids and the Typst Hero cards build in one cream version (`build/aids/all.pdf`); the illustrated Hero record keeps its existing white design. `config/production.json` keeps a plain `page` block (Letter, portrait, 0.375 in safe area) in place of `printer` and `inkjet`. The measurement cache re-measures once because its compile identity changed. A local proof (`python tools/dev.py layout run`, 18 minutes) passed all 15 stages: the interior is 625 pages as in RC527-build-41, and the digital PDF is 628 pages with its covers; its review set is 27 contact sheets, 28 detail pages, and both covers, with no calibration image. The colophon now reads "Formatted for US Letter (8.5 × 11 in) pages." Not yet exercised: the GitHub candidate and release workflows themselves. Observed in the proof, unchanged by this work: the Index thumb tab also shows on the digital back cover.

## Agent rules and checks trimmed - 2026-11-02

Owner request: "I feel like the rules (image generators can't check their own work for example) and extensive verifications and tests are excessive. Optimize and trim appropriately." The core contract is rewritten at about 40% of its old length (5,676 to 2,330 words). `AGENTS.md` is the one shared agent contract, and `CLAUDE.md` imports it. `docs/PROJECT_CONTRACT.md` now holds only product and design requirements, `docs/AGENT_OPERATIONS.md` only commands and roles, `docs/WORKFLOW.md` the manuscript procedure, and `docs/BUILD_AUTOMATION.md` the build chain. Whoever generates art, figures, or a build may review and approve it after looking at it; the independent-review, delivery-is-not-approval, and orchestrator rules are gone. Docs, STATE, editorial proposals, and art intake need no test run; code changes run the tests that cover them, and CI runs the full suite on every push. `tools/visual_review_bind.py` accepts a short note per review image (it required 60 characters), and still blocks on any major finding or missing image. Kept: immutable manuscript snapshots and owner-approved RCs, build only on request, main only, no committed PDFs, ZIPs, or secrets, only approved art placed, the pagination and design requirements, and honest status reporting. The same trim then went through the build cards, `docs/VISUAL_QA.md`, the layout, manuscript-update, and README docs, the role contracts, `MASTER_PROMPT.md`, and the art skill and cards. The art worker may now approve or reject its own deliveries once the intake bot has inked them (`production/art/codex/BATCH_CARD.md`, "After the run"); during a run it still writes only incoming images and receipts.

## Agent instructions trimmed: newest STATE entries, compaction-safe rules - 2026-11-02

Owner request (CLAUDE.md audit, "Apply all"): `CLAUDE.md` now tells Claude Code to read the newest entries of this file (through at least the latest release and anything pending) and to search older sections by keyword, instead of reading all of its ~52,000 tokens each session; it also repeats five hard rules (build on request, immutable snapshots, test before push, NOT TESTED print status, Oxford comma) so they survive context compaction. The identical client-authority paragraph in `docs/WORKFLOW.md` and `docs/BUILD_AUTOMATION.md` is shortened to a pointer to `docs/AGENT_OPERATIONS.md`, keeping the no-self-approval rule. Stale wording fixed: the old "Active manuscript" section below is retitled as the RC493 checkpoint, and `docs/WORKFLOW.md` no longer mentions an existing Claude build branch. No manuscript, art, layout, or build change; physical print **NOT TESTED**.

## Humanizer review proposed for RC528, third pass (not applied) - 2026-11-02

Owner request: rewrite the humanizer patches the quality review had rejected so that each identified tell gets a patch that reads as well as or better than the original, keeps the lore and rules meaning, and avoids AI habits; the owner confirmed that lines such as 'Sorcery does not study. It bleeds.' are themselves such habits. The 76 withdrawn patches were rewritten from scratch (images and rhythm kept, tells removed), blind-reviewed independently (22 better, 28 equal, 26 worse), fixed per that review, and the 29 revised wordings passed a final check (9 better, 20 equal, none worse). Nine lines were left as written because the reviewer found no machine habit in the original and every rewrite read worse. `editorial/proposals/rc528-humanizer-review.md` and its JSON twin now propose 131 patches with status `proposed` (64 from the first two passes, 67 third-pass rewrites); the candidate passes `manuscript prepare` with 83 of 83 anchors resolved and no mechanical flags. The eleven 10.4 patches would stale 41 figure reviews; the rest stale FIG-18 and FIG-75. Awaiting owner approval by patch ID; no RC, build, or art change follows from the proposal itself.

## Hero record: table text centred in its cells - 2026-11-01

Owner request (design canvas): centre the vertical and horizontal alignment of the blank fields and column headings in the tables. `assets/hero-record/sheet.py` now centres every column heading, the Chest and Shield row labels, and every filled value both ways in its cell: horizontally on the visible rule under the column (rules stop short of the bars; the outer open columns shift about 1.3 px), vertically on the cap height (wrapped entries centred as a block). A heading's cell runs from its band's ink bottom to the header rule (`HEAD_ROOM`, measured on the band art); the reverse headings rise about 3 px and the column bars now rise to the headings' cap height on both sides. Chest and Shield moved from the rule to the middle of their rows, and the populated armour values with them. Blank sides regenerated; all 24 Heroes pass the fit and fidelity checks; the design canvas was re-synced. Not a book change; physical print **NOT TESTED**.

## RC527-build-41 released: the design-audit layout - 2026-11-01

`RC527-build-41` is the verified delivery of the approved design audit (release `https://github.com/xjordont/Heraldry/releases/tag/RC527-build-41`, ledger commit `a2903ef`, source `a2903ef`): the book on cream and white (625 interior pages), the digital edition and its 62 MB screen companion `Heraldry_RC527_digital-compact.pdf`, covers, calibration, the ten player aids on cream and white, the blank Hero record, the 24 Basic Mode Heroes, the specimen, and the release ZIP. Candidate `20261101T194714Z` was byte-identical to the reviewed local proof; the all-page review (27 contact sheets, 28 detail pages, both covers, calibration) recorded no major finding and three minor notes (the tailpieces of 2.1, 7.17, and 8.4 omitted where their sections' last pages leave no 1.6 in full-width band). Every automated gate passed: keep audit 2,831 units with 0 avoidable splits, tables 333 of 333, cross-references 769 resolved, index 234 entries, cream and white geometry identical, 0 layout flags, 73 sparse pages by the corrected metric, all in the documented categories. Physical print **NOT TESTED**.

## Candidate 20261101T183315Z reviewed; shared openers repaired - 2026-11-01

The first candidate of the design-audit layout (626 pages) passed every automated gate. The all-page review found no overlap, clipping, blank page, or broken table, and two layout faults of the new composition: the Chapter 5 opener printed top-aligned above an empty half page because the composer expected 5.1 to share the page and Typst's balanced grid moved the whole section to the next page; and three of the 47 tailpieces (2.1 Core Terms, 7.17 Permanent Special Items, 8.4 Divine Prayers) were omitted because their sections' last pages no longer leave a full-width band of 1.6 in (8.4 ends with a full left column and a short right column). Repairs: a shared first section's first column segment flows naturally instead of as a balanced grid, and the opener centres itself from the actual layout (`intro-end(solo: "auto")`), so Chapters 2, 4, and 5 and Appendix C now share their opener pages and the local proof is 625 pages. The tailpiece omissions are a documented limit of the no-text-moves rule (`docs/DESIGN_REFINEMENT.md`); column-aware placement in a short right column is a follow-up. A second candidate follows.

## Design audit implementation: full-width heads, opener sharing, run-on reference, tailpieces to the gap - 2026-11-01

Owner instruction on `reports/Design audit and production plan.md`: "Approve everything." Layout, furniture, tooling, and export changes only; no manuscript text, rules, lore, or illustration changed, and the RC number stays 527.

**Composition.** Numbered section heads span the frame (shield, 21 pt title, brush rule across the 525 pt frame; the two columns start together beneath). Subsections are 13 pt serif bold and minor headings 13 pt Grenze Gotisch, so the rank order holds. The first numbered section shares the chapter-opener page when the measured opener and introduction leave more than 35% of the frame free and a page-fit first section fits there (Chapters 2 and 4 and Appendix C in the local proof); the decision comes from the measurement pass, never from a position read during layout. Appendix C sections run on: a page-fit section stays one unbreakable unit, an over-height section that opens with a short introduction opens as one unbreakable, sticky band-plus-standfirst composition and runs on when the next piece is prose or a unit no taller than half a frame; otherwise it starts a fresh page. A tail shorter than 250 pt pulls back the previous piece. Tailpieces grow to the gap they close, up to their 300 ppi maximum and a 4.6 in cap, and sit at the foot of the frame when more than 60 pt would otherwise remain beneath them.

**Furniture and components.** Appendix C heads are the iron reference band; bracketed roles and kickers on entry headings ("[Elite]", "[2/5 Complexity]", "[Intro]") are banner tags with the brackets kept in the text layer as transparent glyphs; the source's horizontal rules are a quiet hairline-and-lozenge separator, so the castle flourish appears only at chapter and front-matter boundaries; the thumb tab wears a paper halo so the opener frame never runs into it; the opener label reads "Chapter One" with the source's "1." kept as transparent glyphs; the version line on the title page and back cover is serif small caps, and the back-cover facts are ragged left under a short brush; a table's identity line stays hidden when the visible heading names it across a short run-in label.

**Tokens and tooling.** Inks, tints, rule weights, the remaining type sizes, the ornament budget, the tailpiece limits, and the composition policy are tokens in `config/design_tokens.json`; the specimen components read the same values. The calibration sheet prints tinted hairlines and the band tints. `tools/digital_compact.py` writes `Heraldry_RC###_digital-compact.pdf`, the screen companion with rasters at 150 ppi (62 MB against 175 MB), skipped by the 300 ppi gate by name and listed in the print instructions. The density diagnostic no longer counts the thumb tab as content and reports sparse pages by chapter.

**Two faults found and fixed in the local proofs.** A unit that ends in a full-width element leaves only zero-size end markers to flush; emitted inside any block wrapper after an element that fills the page, they opened a blank page before the next fresh start (pages 24 and 53 of the first proof); the composer now emits them raw. A run-on reference head followed by a column segment with 66 to 102 pt of room left the band at the page foot and ran its introduction off the frame (page 602), and an unbreakable opening whose following unit needed more room than the page had left strands the same way (page 596); hence the sticky band-plus-standfirst opening and the half-frame rule for the first unit. Typst's `layout` callback reports the full region height, not the remaining room, so no in-layout guard can decide such cases.

**Local proof.** `make clean all` composes 625 interior pages (618 in RC527-build-40: full-width heads add about a head's height of column text per section start, opener sharing and the run-on appendix give some back, and no blank page remains). Every numbered section in the proof was checked on contact sheets and the openers, Appendix C, Chapter 7 item pages, climate tables, title page, and back cover at 100 dpi. The sparse-page diagnostic lists 73 pages under 55% fill by the new metric; they are the documented categories (scenario and section tails, introductions before full-page tables, short Learn-to-Play and Basic Mode sections on fresh pages, Chapter 6 portrait pages), and none is new. Tests: `make test` passes with the new `tests/test_design_audit.py`. The published delivery remains RC527-build-40 until the candidate build and all-page visual review of these changes; physical print **NOT TESTED**.

## Book build with the 47 tailpieces - 2026-11-01

Owner instruction: "Build the book with the tailpieces." Candidate build 11 (`RC527-candidate-11`) passed every automated check, but a search of its PDF found only 40 of the 47 tailpieces. Two layout faults were fixed: `tools/build_book.py` never emitted end art after a one-column unit, and `typst/heraldry.typ` dropped any tailpiece whose full printed height at its set width is under the 1.6 in minimum, which excluded the seven wide equipment still lifes (Random Class Table, Ranged Weapons, Scrolls, Adventuring Equipment, Permanent Special Items, Critical Hits, Reading a Scenario). A wide piece now prints at its full set size when it fits. A local build places all 47 and stays 618 pages; text never moves. A new candidate build follows.

## Second owner review: five more tailpieces rebuilt - 2026-11-01

The owner circled construction faults the reviewer had passed in five regenerated tailpieces: the Camouflage bowstring not reaching the lower tip, the dropped-torch sword floating out of its scabbard, Steadfast Word's merged forearms, the ratkin's dangling boot, and the One moves crossbow with no visible bow arms. Their briefs now stage the hard parts simply (a fully drawn sword and empty scabbard, a hand on the upper arm, the boot under the arm, a three-quarter view that shows the crossbow's bow, both bowstring halves in clear view) and they are queued with Staff, sword and symbol. The batch card adds a construction trace. 41 of 47 approved.

## Owner review of the 47 tailpieces: eleven regenerated from rewritten briefs - 2026-11-01

The owner reviewed the approved set and returned eleven for anatomy, physics and object errors: Rivals at the chest (twisted arms), One moves one waits (crossbow), The dropped torch (arms bent backwards), The shield shove (arm count and positions), Steadfast Word (merging arms and hands), The bind (bent swords; now two straight swords), Camouflage (the bow), the ratkin swarm (drawn as rats; now upright Halfling-sized rat-folk in a round sewer, matching Sz S in the manuscript), the broker's scale (ring and weight; now coins against brass weights with the ring in a box), Staff sword and symbol (floating; now lying flat on stone) and Paying for training (the practice sword now rests on a bench). Their briefs in `production/art/briefs/end_art.json` are rewritten with simpler staging and explicit must-show rules for anatomy and support; the eleven are rejected and queued for fresh generation. The batch card adds an anatomy check. The other 36 tailpieces stay approved.
