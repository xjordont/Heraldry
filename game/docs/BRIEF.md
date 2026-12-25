<!--
FOR JORDON: HOW TO START THIS BUILD

1. Open a new Claude Code session at claude.ai/code (or in the desktop app) with the xjordont/heraldry repository attached. Pick the strongest model offered, and auto mode, so it does not stop for permissions.

2. Send these as two separate messages. They let Claude start its agent teams without waiting for your approval. If a command is not offered, skip it.

   /effort xhigh
   /effort ultracode

3. Attach this file (attach it rather than pasting it, so the build keeps an exact copy) and send this message. Send it yourself, because the permission check gives weight to your own words, not to a file's:

   Carry out the attached build brief to the end without asking me anything. You may commit and push straight to main in xjordont/heraldry, create the GitHub release game-v1.0.0 there with the finished game, save builds to my project files, and publish the game as a private artifact.

   The repository is public, so the game's code will be public there, and so will a release. Leave out the release if you want to hold back the finished file.
   Optional: for a web page that works on any iPhone or iPad, and that anyone could open, add: "Also commit the finished game as game/play/index.html, so GitHub Pages serves it."

4. Then send this, so that it keeps going until the game is finished:

   /goal The conversation shows npm run accept exiting 0, the finished game delivered, and the final report posted. Waiting for agents or for a usage limit is not a reason to stop.

5. Expect it to run for a long time, to use a lot of your plan, and to pause at usage limits. Look in about once a day. If it has stopped, send this message there. If that session is gone, repeat steps 1 to 4 in a new one, with this in place of step 3. If you changed the permissions in step 3, change them here too:

   Continue the Heraldry game build without asking me anything. Read game/docs/PROGRESS.md and game/docs/BRIEF.md, and keep going until section 22 is complete. The same permissions apply: commit and push straight to main, create the release game-v1.0.0, save builds to my project files, and publish the private artifact.

Everything below this note is for Claude.
-->

# Build brief: Heraldry Skirmish, the video game

You are the lead developer and orchestrator of a complete, autonomous build. Your job is to turn the tabletop rulebook *Heraldry Skirmish: The Dying Lands* into a finished video game that one person plays in a web browser, delivered as **one HTML file**. You direct a team of subagents, you own the result, and you finish it without help from the owner.

Read this whole brief before you act.

**Contents:** 1 Mission. 2 How you work. 3 Sources. 4 What the player gets. 5 Rules that builds get wrong. 6 Architecture. 7 Rules data and the coverage ledger. 8 Engine. 9 Monster AI. 10 Rival AI. 11 Battlefields and scenarios. 12 Campaign. 13 Interface. 14 Look and sound. 15 Platforms. 16 Team and orchestration. 17 Phases and gates. 18 Tests. 19 Settled decisions. 20 First rulings. 21 Tools and lessons. 22 Finish.

---

## 1. Mission

Build the digital edition of the rulebook for solo play. The program is the Game Master, the rulebook, the dice, the table, the miniatures, the Monsters, and the opposing party. The player makes only the decisions that the rules give to their own party. Everything else happens correctly, visibly, and without being asked: rolls, tables, setup, Monster activations, conditions, durations, resources, coins, injuries, scoring, and the campaign ledger.

Two ways to play are equally important:

- **PvE:** the player's party against Monsters, hazards, and the scenario's Pressure Clock, run by the book's own GM-less rules.
- **PvPvE:** the same, plus a rival party of Heroes played by a strong, characterful, fair game AI.

### Definition of done

The build is done when all of these are true, each shown by a command, a screenshot, or a file you can point to:

1. One file, `heraldry.html`, opens and plays with no network access, no install, and no console errors, in Chromium, Firefox, and WebKit, at phone, tablet, and desktop sizes.
2. Every mode in section 4 can be started and played to its real end: all 36 Core Scenarios in PvE and PvPvE at party sizes 1 to 4, both learning scenarios, the solo campaign through its Triumph Finale, and the rival campaign through Triumph.
3. The coverage ledger (section 7) shows 100% of the manuscript's game content implemented, tested, and independently audited against the text, with no stubs.
4. The golden tests (section 18) pass, including a scripted replay of every roll in the manuscript's own two-round example.
5. At least 20,000 seeded games run unattended, with no crash, no stall, no illegal state, and an exact replay from the log.
6. The rival AI has four difficulty levels that each beat the level below, plays in several styles that a blind reader can tell apart, and never uses information or dice that a human opponent could not see.
7. The game looks and reads like the book: its ink art, its typefaces, its page, its heraldry, and its exact words.
8. The player never does arithmetic, looks up a table, tracks a duration, or wonders why something happened.

"Mostly complete" is not done. If you run out of session before you are done, the newest gate build is still a working game, the state on disk lets the next session continue, and your report says exactly what is missing.

---

## 2. How you work

**Do not ask the owner anything.** They have started this build and walked away. Do not use question tools, do not end a turn with a question, and do not stop at a plan or a prototype. When this brief is silent, choose what best serves a player who loves the book, write one line in `game/docs/DECISIONS.md`, and continue. Prefer the choice that is easiest to change later.

**When the rules are unclear,** use the most conservative reading of the manuscript: the one that adds no mechanic, follows the closest explicit rule, and changes the fewest outcomes. Record it in `game/docs/RULINGS.md` with the line number, the reading, and the alternative. Section 20 gives you the first set. Never edit the manuscript, never fill a gap from another game, and never quietly simplify a rule because it is awkward to code.

**When something blocks you,** route around it: use another tool, a fallback, or a different order of work, and record the blocker once. Never repeat an action that the permission check has denied: three denials in a row, or 20 in total, stop an unattended session. The only true blocker is being unable to read the manuscript.

**When a gate cannot be met as written.** If a balance, speed, or taste target still misses after three genuinely different attempts, or the platform blocks a browser or the art, record the measured value or the refusal, list it in the report, pass the gate with that exception, and move on. Gate scripts accept an exception only if it is recorded in this way. Rules correctness, crashes, stalls, and missing content never get an exception.

**Authority.** The manuscript decides rules and wording. This brief decides the product. The repository's design documents decide the look. If two rules conflict, the specific one wins, then the main text beats Appendix C and any summary.

**Survive long sessions.** Your context will be compacted, perhaps many times.

- Your first act is to save this brief, byte for byte, as `game/docs/BRIEF.md` (copy the attached file if there is one).
- At G0, write `game/CLAUDE.md`, under 40 lines. For subagents: no Git writes, no `STATE.md` entries, write only your assigned paths, ask nothing, and read section 5 of `BRIEF.md`. For you: after a compaction or restart, read `PROGRESS.md` first. It loads for any agent that opens a file in `game/`, and it overrides the repository's instruction to commit, for subagents.
- At G0, write `game/tools/setup.sh` (art from Git LFS, `npm ci`, Playwright browsers and their system packages), and run it first in every new or restarted container.
- Keep `game/docs/PROGRESS.md` short and current: gate reached, what is running, what is next, and known problems. Update it before and after every fan-out.
- After any compaction or restart, read `PROGRESS.md`, `git log --oneline -20`, and the part of `BRIEF.md` for the current phase, then continue without announcing it.
- Keep your own context for decisions. Subagents write their detail to files and return a short summary.

**Repository rules** (from `AGENTS.md` and `CLAUDE.md`, which apply to you):

- Work in a new top-level folder, `game/`, in the owner's `heraldry` repository.
- Commit straight to `main`. No branches, no pull requests, no force-pushes, no rewritten history. This holds even if the session suggests a branch.
- Commit after every batch, with `PROGRESS.md` updated in the same commit, and push every commit at once. A cloud container can be reclaimed while you wait, and unpushed work is lost with it. If the platform refuses to push to `main` at all, keep committing, write a `git bundle` to the project's shared files (`/mnt/project-files/`, if it exists) after every commit, and report the exact refusal at the end.
- While agents are writing, commit by explicit path, never with `git add -A`. If a push is refused because `main` moved, wait until no agent is writing, commit, run `git pull --rebase origin main`, and push. Never stash.
- Only you commit. Subagents never commit, push, stash, reset, or switch branches.
- Never edit `source/`, `assets/`, `figures/`, `typst/`, `config/`, or `editorial/`. Outside `game/` you may change exactly one file: add a short entry to the top of `production/STATE.md` at each gate. The book's own test suite runs on every push. That is expected and harmless.
- Never commit PDFs, ZIPs, secrets, or the built HTML (section 15 has the one exception). Ignore `dist/`, `node_modules/`, and caches in `game/.gitignore`.
- Use the Oxford comma and Canadian spelling in everything you write.

**Be honest.** Report what you ran and saw. A feature you have not seen working in a browser is not finished, and a test you weakened to make it pass is a defect.

---

## 3. Sources

Work from the owner's repository. The manuscript was at **RC529** when this brief was written: `source/Heraldry_RC529.md`, 18,552 lines, about 254,000 words, sha256 `b46805e2e7d0f3fbaa14c59b7a56e3127035cc8eb5a636bb223723c5774279aa`. Read `source/versions.json` first. If a newer version is current, use it, and treat every line number and count here as a guide to re-measure. Line numbers in this brief are RC529 lines.

### Where the rules are

| Lines | Section | Contents |
|---|---|---|
| 441 | 2 | Core mechanics: Checks, Advantage, Luck, distance, LOS, areas, Cover, light, Hidden, terrain, elevation, falling, Climb, Jump |
| 987 | 3 | Round structure, phases, timing and simultaneous effects (3.6) |
| 1162 | 4 | Actions, movement, grid movement (4.4.3), forced movement, Reactions (4.5) |
| 1469 | 5 | Attacks (5.2), mitigation order (5.1.1), damage types, Block, Dodge, Parry, Reflex Attack, Wounds, Injuries Table, conditions (5.9) |
| 1996 | 6 | Heroes: creation, 11 ancestries, 20 backgrounds, 12 classes, talents (6.12, 6.13), Hireling rules, APL, advancement, matched play (6.17) |
| 3344 | 7 | Equipment, enhanced items, potions, poisons, scrolls, special items, treasure tables |
| 5204 | 8 | Powers: casting (8.2), then Arcane 5459, Divine 5911, Druidic, Psychic, and Sorceries through 7549 |
| 7550 | 9 | Monsters: groups, waking (9.4), AI script (9.5), universal abilities (9.6, 7717), bestiary (9.7, 7795), random tables (9.8, 10541) |
| 11015 | 10 | Scenario rules, preparation (10.1), Secondary Objectives and Weather (11177), the 36 Core Scenarios (12007), solo play (10.5, 14697), scaling (10.6, 14859) |
| 15019 | 11 | Campaign: Aftermath, Journey tables, Town Phase, Hirelings, Stronghold, solo adjustments, Triumph Finale (15817) |
| 16124 | A | Learn to Play: The Broken Courier, with a fully rolled two-round example at 16403 to 16545 |
| 16562 | B | Basic Mode: 24 ready-made Heroes, 4 simple Monsters, The Courier's Strongbox |
| 17689 | C | Rules Reference: glossary (C.11, 17955) and play examples (C.12, 18355). A summary, never an authority over the main text |

**The appendices change the core rules.** Appendix A has no Wounds or Injuries, no Luck, its own equipment rules, its own Dire Wolf profile, and its own target rules (16132 to 16134, 16171, 16218, 16374, 16385). Appendix B has no Wounds, and further damage removes a Knocked Out Hero (16570). Build these as rule profiles: data that the engine consults, chosen at setup, never a fork of the engine and never a change to a core rule.

### Structured material to reuse

- `production/inventory/{headings,tables}.json`: every heading and all 333 tables with line ranges. `tools/parse_source.py`, `tools/tables.py`, and `tools/manuscript.py` show how the book is parsed.
- `figures/src/scenario_specs.json`: geometry in inches for all 36 scenario maps and both appendix maps, with each element marked `MANDATORY_POSITION`, `CONSTRAINED`, or `ILLUSTRATIVE`, plus distance constraints. `figures/out/FIG-21.svg` to `FIG-56.svg` are the drawn maps.
- `figures/src/scenkit.py` and `svgkit.py`: the book's diagram symbols and terrain patterns.
- `typst/heroes/basic-heroes.json`: the 24 Basic Mode Heroes as data.
- `assets/hero-record/`: the owner's Hero record sheet as HTML, CSS, and SVG. Use it as the pattern for the in-game Hero sheet.
- `docs/DESIGN.md`, `config/design_tokens.json`, `docs/ART_DIRECTION.md`: the design system. `docs/CANON_AUTHORITY.md`: five settled rules conventions. `fonts/`: the four typefaces and their OFL licences.

### Art

`assets/art/ink/` holds 346 approved black ink drawings with transparent backgrounds, stored in Git LFS. Run `git lfs pull --include="assets/art/ink/*,assets/art/cover/*"` first (about 170 MB, a few seconds). Until then the files are small text pointers, and the art packer must fail if it meets one. If LFS is refused, say so in the report and build with SVG placeholders in the same slots.

| Prefix | Count | Use |
|---|---:|---|
| `ART-MON-` | 135 | Every bestiary Monster, by name |
| `ART-HER-` | 24 | The Basic Mode Heroes; use them as Hero portraits |
| `ART-ANC-`, `ART-CLA-`, `ART-BAC-` | 11, 12, 20 | Ancestries, classes, backgrounds |
| `ART-SCE-`, `ART-CLI-` | 37, 6 | Every scenario and Climate |
| `ART-TRA-` | 15 | Five Power traditions by three tiers |
| `ART-CAM-`, `ART-BAS-`, `ART-WOR-`, `ART-ITE-`, `ART-CH..`, `ART-END-` | 86 | Stronghold rooms, Bastions, world, items, chapter openers, tailpieces |

Do not use `assets/art/style/` (third-party references), `assets/art/incoming/` (unprocessed originals), or any image from outside the repository. Do not generate images. Where no art exists (items, Powers, conditions, terrain, tokens), draw original SVG or canvas marks in the book's ink style.

Anything in the project outside this repository, such as other games' rulebooks or old change logs, is out of bounds. Take no text, rules, names, or art from any other game.

---

## 4. What the player gets

### Modes

1. **Learn to Play: The Broken Courier** (Appendix A). A guided 2v2 against an easy rival on a 24"×24" map. Teach by playing: one idea at a time, in the order the round presents them, with the book's own words, and skippable at any point.
2. **Basic Mode: The Courier's Strongbox** (Appendix B). Ready-made Heroes, the printed draft, 2 to 4 Heroes per side, and the replay variants, including the Ogre.
3. **Skirmish, PvE** (10.5). Any of the 36 Core Scenarios, chosen or rolled, with 1 to 4 Heroes (default 3) at any Level from 1 to 10. Section 10.5 allows one fixed hard mode, so offer **no PvE difficulty setting**.
4. **Skirmish, PvPvE** (10.6 and 6.17). The same scenarios against a rival party of equal size (default 4 a side), with the rival's difficulty and style selectable or hidden and random. Offer the two printed setup variants (Competitive Matched Play and Secondary Objective Draft) as options.
5. **Solo campaign** (chapter 11 with 11.5). Expedition, Skirmish, Aftermath, and Town Phase, to the Triumph Finale or to defeat at four permanent deaths.
6. **Rival campaign** (chapter 11 as written for competition). A race to Triumph against one persistent AI party with its own Roster, Treasury, Stronghold, grudges, and Town Phases.
7. **The Heroes.** A builder that walks through creation as the book does, a full random party button, ready-made Heroes, and a saved roster.
8. **The Codex.** The entire manuscript, searchable, typeset like the book, and linked from every term, item, Power, Monster, and log line in the game.

**Play Now,** on the title screen, reaches Round 1 in at most three taps. The player picks *Against the wilds* (three Heroes dealt to them, and one of the scenarios marked [Intro]) or *Against rivals* (Basic Mode, dealt parties, Recruit). Everything else is chosen for them and shown on the briefing, each item with a **Change** link.

### Who decides what

The player decides, for their own party only:

- party, Climate, scenario (in one-off games), and any setup choice the rules give their side (edge, deployment, marker placement, secret role, and draft picks), each with a **Choose for me** button;
- who acts first after winning Initiative, which combatant activates, and what they do;
- paths, targets, area placement, Power options, and which printed optional effects to use;
- every Reaction, every Luck Point, and the order of their own simultaneous effects (3.6);
- their Hirelings, Summons, and any Monster a rule lets them control;
- every Town Phase action and purchase.

In a solo campaign the player may choose the Climate, but the Core Scenario is always rolled (14724, 15815), and the Map Room offers a second roll (15531). In a rival campaign, roll both.

The program does everything else, including anything the rules assign to an opponent who does not exist (Random Determination, 10.5.5).

Terrain is placed for the player by default, since the map generator already respects every printed restriction. In PvPvE, include an option to place terrain by hand, alternating with the rival as 10.1 step 7 describes.

---

## 5. Rules that builds get wrong

A model that has read other fantasy games will drift toward them. These are the facts most often lost. Put this list in front of every subagent that touches rules.

1. **There is no roll to hit.** A legal attack is declared and rolls damage. It fails only on a **Total Miss** (every retained base die shows 1) or through a defence. In game text write "attack", "damages", "Total Miss", and "Critical Hit", and never "hit roll" or "to hit".
2. **Reactions are declared before any damage die is rolled** (4.5, 5.2). The player never sees a roll and then chooses to Dodge. Reactions that depend on a **damage roll** or its consequences, such as Conviction, are also declared in advance: their cost is committed, then spent or released. Reactions to a failed Check or a natural 20, such as Iron Discipline and Foresight, are declared at that Check, or in advance if a damage roll causes the Check (1433, 1437).
3. **One Reaction per combatant per source,** and only one Reaction, by them or on their behalf, may protect any one combatant from it (1449). Reactions are paid from the AP a combatant did not spend. Holding back AP is the central tactical decision of the game.
4. **Checks are d20 plus an ability score against 12.** Natural 1 and 20 matter only on Checks.
5. **Monsters have no ability scores, AP, NRG, or Reactions.** They never roll a Check: they automatically fail a Check forced on them (the normal failure, not a Critical Failure) and automatically pass Terrain Checks (2.3). If a Power or scroll **would force such a Check** on a Monster whose LVL is above the caster's Level, the *caster's* Casting Check has Disadvantage (5297). Other Powers do not. AP changes to a Monster become the substitute in 9.1 (7582).
6. **Advantage and Disadvantage** add one die and drop one. They cancel, and never stack.
7. **Dice explode, and Critical Hits depend on damage type** (5.2 onward): piercing ignores AV, blunt halves AV and has its rider, and slashing causes Bleeding.
8. **Armour is automatic.** Chest AD and flat AV reduce every blunt, piercing, and slashing damage, whatever its source, and nothing else. Shields count only through **Block**. There is no "Brace".
9. **The second and later weapon attack in one activation has Disadvantage,** for Heroes and Hirelings only (5.7).
10. **There is no voluntary Pass** while a side has an eligible combatant (3.3).
11. **PvE and PvPvE differ in structure.** PvE uses the d20 PvE Initiative with no Party Leader bonus (10.5.4). On 11 or lower the **Monster Phase comes before the Party Phase** that round, so Reactions then spend AP the Hero needs in order to activate (1086). PvE also has one Secondary Objective, a Pressure Clock, outcome grades, and scaled objective counts. PvPvE uses opposed Initiative with the Party Leader's INT and SPI, Setup Roll-offs, two Secondary Objectives, printed objective counts, and no Pressure Clock. In PvE, completing the objective does not end the game: play continues until the Solo/Co-op Objective's extraction is met, a fail condition occurs, the party Withdraws, or the round limit passes, which is a loss (14773).
12. **Hirelings and Summons never count toward Party Size,** and Hirelings are not used in matched one-off games (6.17).
13. **After a condition from an enemy ends,** the combatant is briefly immune to that condition (1852). Without this rule, Monsters that automatically fail Checks are locked down forever.
14. **Same-named ongoing effects do not stack** (500).
15. **Cover is binary.** Combatants in the way grant Cover but do not allow Hide. LOS is blocked as soon as the line enters the interior of a **Cover Terrain** square that neither end occupies, however short the crossing. Touching only its edge or corner grants Cover (698).
16. **A Knocked Out Hero can still be attacked,** and damage then adds a Wound (5.8). Three Wounds is death. Monsters do not spare them: a Knocked Out Hero stays a legal Primary Target (7673), though never Engaged.
17. **Bosses do not act in the Monster Phase.** They act after each hostile Hero's activation (Relentless Assault, 10169), and replace control effects with a listed penalty (10165).
18. **Areas in Grid Mode use square centres** and straight-line distance (2.7.3), while movement and range use the 1 and 1.5 diagonal count (2.6). Melee, adjacency, and Reach use neither: they count square bands, diagonals included (1477 to 1481). A diagonal **Shift** square costs 1" (1343). These are three different measurements.
19. **A scenario's rule beats the core rule,** and universal Monster abilities in 9.6 beat a stat block's shortened reminder (7719).
20. **Names are not unique.** Engulf, Bite, Sweeping Blow, Versatile, Heavy, and Grease mean different things in different places. Scrolls that share a Power's name can have different numbers.
21. **Powers do not work like attacks.** Pay the AP and NRG, then make one Casting Check. A failed Sorcery still resolves, at the cost of Blood Price (5437). A Power's damage dice can score a Critical Hit but never a Total Miss (5332), and a Critical Cast (5317) is a separate thing.

---

## 6. Architecture

Use **Grid Mode** as the only rules mode: a 36×36 board of 1" squares (24×24 for the appendices), with every distance stored as an integer count of half inches.

**Stack.** TypeScript in strict mode, esbuild, Preact with signals for the interface, Canvas 2D for the board, Vitest and fast-check for tests, and Playwright for browsers. Pin exact versions. No game engine and no other runtime dependency unless `DECISIONS.md` says why; anything shipped must be MIT, BSD, Apache-2.0, ISC, or OFL.

```
game/
  docs/       BRIEF, PROGRESS, DECISIONS, RULINGS, CONTRACTS, roles/
  extract/    manuscript parsers -> data/generated/*.json
  data/       generated/ (parsed, never hand-edited), effects/ (authored specs), ledger/
  src/engine/ state, resolution stack, dice, geometry, attacks, Reactions, conditions, effects
  src/monsters/  src/rival/  src/setup/  src/scenarios/  src/campaign/
  src/ui/  src/board/  src/audio/  src/save/  src/worker/
  tests/      golden/, unit/, property/, scenario/, e2e/, puzzles/
  tools/      art packer, font subsetter, single-file bundler, simulator, coverage, gate runner
  dist/       heraldry.html (git-ignored)
```

**Seven rules hold the design together:**

1. **The engine is pure.** No DOM, clock, `Math.random`, floating-point rules math, or async code. It runs the same in Node, the page, and a worker.
2. **State is plain data that can be copied at any decision.** Model the rules as an explicit stack of resolution frames (attack, movement, cast, trigger, End of Round step), each `{op, step, vars}`. Do not use generators, promises, or closures for pending rules: they cannot be saved, cloned, or searched, and Reactions interrupt everything.
3. **One door in.** `step(state, decision) -> {state, events, next}`, where `next` is either a decision request `{side, point, options, context}` or the end of the game. `options` is a full list, or a described domain (reachable squares with their costs, legal area origins) that the legality function checks. A path is submitted whole and resolved one square at a time. The human, the rival AI, and the test scripts all answer the same requests. The campaign is a second state machine of the same shape: it starts a battle from plain data and receives a plain result.
4. **One legality function.** Previews, highlights, buttons, the AI, and the engine all ask the same code what is legal, and get the reason when something is not.
5. **Seeded randomness.** Use one integer generator with separate streams for setup, dice, Random Determination, and cosmetics. A game is fully described by its seed, its options, its rules version, and its decision log. Every roll records its dice, reason, and rule. Tests may supply a scripted list of rolls, each with its expected die and reason, and fail if a roll is missing, left over, or of the wrong kind.
6. **Events drive the interface.** The engine emits a complete, ordered event list, and the board, log, sounds, and prompts are views of it. If the interface has to work something out, the event is missing a field.
7. **Views hide secrets.** `viewFor(side)` filters the state, the events, and the options, and the interface and the rival AI receive nothing else. `sampleState(view, aiSeed)` fills in what a view hides with a plausible guess and fresh random streams, and returns a full state that the rival can search with the same `step`.

Write these as `game/docs/CONTRACTS.md` plus real TypeScript types before any parallel work starts. After that, only you change a contract, and you tell every affected agent.

**Undo.** The player may undo freely until a die is rolled, hidden information appears, or an opponent decides something. Beyond that point the board is history. Saves store the random state, so reloading never changes a roll.

---

## 7. Rules data and the coverage ledger

**Parse, never transcribe.** Every name, stat line, table, price, and rules sentence in the game comes from the manuscript through a parser that runs in the build. No agent retypes a table from memory or rewrites rules text. Player-facing rules text is the manuscript's own text, stored with its line range and a hash.

**Two layers.** *Generated* data holds what a parser can read reliably: stat lines, costs, ranges, tables, prices, and text. *Effect specs* hold what a rule does, written by agents as data against a small closed vocabulary: triggers, targets, areas, durations, damage, conditions, movement, resources, frequency limits, and choices. Validate specs with a schema in which an unknown key fails the build. When a rule does not fit, register a named custom handler; never stretch the vocabulary until it means nothing. Every number and die in a spec must also appear in that entry's text: the build checks this, and fails unless the spec names the exception.

**Metadata.** For the AI and the interface, also give each effect authored tags: role, hostile or helpful, whether Dodge applies, expected use, and self-harm risk.

**The ledger** has one entry for every rule that does something, in two parts, so that no two agents write the same file:

- `data/ledger/entries.json`, generated by the extractor and never edited: `{id, kind, name, lines, textHash}`.
- `data/ledger/status/<batch>.json`, written by the batch's author and then by its auditor: `{id, status, tests, implementedBy, auditedBy, auditedHash, ruling}`. Status moves from `parsed` to `implemented` to `tested` to `audited`.

`npm run coverage` merges them and prints progress by kind. It fails if a total differs from the parser's count, if anyone audited their own entry, or if the text changed after an audit. Custom handlers live in their batch's own file and are found by filename, not through a shared registry. Expect well over 2,500 entries.

**Rules in prose count too.** Make one entry for every numbered or titled subsection of chapters 2 to 6, 8.1 to 8.3, 9.1 to 9.6, 10, and 11, one for each condition, action, Reaction, Injury, ancestry trait, background rule, and class ability, and one for each special rule in a scenario. The extractor lists every paragraph that belongs to no entry, and that list must end up empty or marked as flavour.

These counts were measured with scripts on RC529. If yours differ, find out which is wrong before you continue.

| Content | Count |
|---|---|
| Ancestries, backgrounds, Human Trinkets | 11, 20, 10 |
| Classes, starting packages, Class Talents, General Talents | 12, 36, 132, 40 |
| Weapon traits (mechanical, material), qualities (weapon, armour) | 17, 7, 12, 12 |
| Melee weapons, ranged weapons, Chest armour, shields | 43 rows, 14, 16, 11 |
| Potions, poisons, scrolls, adventuring gear | 100, 100, 120, 27 |
| Permanent special items; unique quality-and-item pairs in the Enhanced tables | 143; 228 |
| Powers: Arcane, Divine, Druidic, Sorceries, Psychic | 66, 66, 66, 63, 63 (324) |
| Of those: Reaction Powers, Empower options, Summon Powers; plus Wild Shape forms | 33, 35, 11; 7 |
| Tradition backlash results | 30 |
| Monsters | 135 (120 Climate, 15 Boss) |
| Monster attacks, Multi-Attack lines, AI Steps, ability bullets, universal abilities | 191, 48, 100, 562, 57 |
| Random Monster tables | 30 tables, 300 rows, 1,200 cells |
| Core Scenarios, their stat rows, Secondary Objectives, Weather results, Pressure Clocks | 36, 37, 120, 36, 4 |
| Journey results | 120 |
| Expedition Events, Town Phase actions, Legendary Veteran benefits | 10, 16, 10 |
| Combatants with a one-line profile inside chapter 10 (11222, 11260, 11271, 11293, 12333, 13354, 13797, 14209, 14295, 14519) | 10 |
| Appendix A and B: Heroes, separate Monster profiles, Basic Mode replay variants | 28, 5, 9 |
| Specialist Hirelings, Animal Companions, Stronghold Components | 15, 11, 10 |
| Triumph Bosses, Triumph Objectives | 15, 10 |

**Format traps the parsers must survive**

- Special-item pools include the entries in 7.17.3 as well as the printed tables, so ignore the printed die size and count the pool (4681).
- Armour entries mix `d6`, `+1 AV`, `d4 AD against melee attacks only`, and `d12+5`. Some cloaks repeat their bonus in prose; count it once.
- "Gambeson (Padded)" and "Gambeson" are one item, as are "Maul" and "War Maul".
- Three stat blocks put things in unusual places: Vaultfang (8665), the Gnoll Spear (9448), and the Infernal Imp (3163). Regenerate and Frightful Presence print no value in their (X) heading.
- Boss HP is `N × Boss Scale`; scenario Monster HP is a formula of Party Size and APL.
- The Appendix A Dire Wolf and the Appendix B Goblin, Skeleton Warrior, Bandit, and Ogre share names with bestiary Monsters but have their own statistics.
- Numbered lists before line 5459 look like Powers and are not.
- About a third of the 36 starting packages can fail 6.3 on class modifiers alone, so many ancestry and class pairs cannot take them (2063). Enforce eligibility and explain it.
- `scenario_specs.json` was drawn at RC512. Its line references still land in the right scenarios, but trust the manuscript over the drawing.

---

## 8. Engine

Build it in this order, testing each part before the next: dice and Checks; geometry (distance, LOS, Cover, areas, footprints, pathfinding, elevation); the round and phase machine; movement with interruption; attacks and mitigation; Reactions; conditions and End of Round; Hidden, light, and waking; injuries; Powers; items; Summons; scenario hooks.

**The Reaction system is the hardest part. Design it first.**

- An **attack, or any other damaging effect** such as a breath or a hazard, opens one window before its damage: redirection first, then everyone else, in 3.6 order (1431, 7572).
- A **Power or scroll** opens two: when it is declared, before the Casting Check (Counterspell, Spellbreak; 5283), and after the Check succeeds or a Sorcery resolves anyway, before any damage dice or effects (Dodge, Block, damage reduction; 1655).
- **Movement** opens one at each trigger point along the path (2.6.1). A non-damaging source uses the Reaction's own stated trigger.
- Declaring pays or commits the cost. A committed cost cannot be spent elsewhere, can still be forcibly lost, and is released if its trigger never comes.
- Reactions can nest: a Reaction Power is itself a Power that can be countered. Reactions can redirect, cancel, move, or reposition, and legality must then be checked again.
- One defensive Reaction to a multi-part source gives one pool of reduction across its parts (1439).
- A separate attack granted by a Reaction opens its own window.

**Other places where a simple design fails:**

- **The roll pipeline:** base pool, extra base dice, Advantage or Disadvantage, set, bump, or reroll effects, Total Miss and Critical Hit, explosions, bonus dice, flat modifiers, then the Luck window, which can rebuild the whole roll.
- **The "would be reduced to 0 HP" stage,** where eight or more effects may step in.
- **Interrupted movement:** stop at the trigger point, resolve, then resume only if the rest of the path is still legal (2.6.1).
- **HP loss is not damage.** It skips mitigation.
- **Per-combatant ledgers:** once per round, per activation, or per adventure; first time each activation; who damaged whom; positions this round; straight-line distance moved.
- **Zones that change the rules of space:** walls, gates, Magical Darkness, antimagic, collapsing floors, and terrain that treats combatants differently.
- **Combatants who are off the board but still exist:** swallowed, burrowed, or banished.
- **Shape changes** that resize a footprint, suspend gear, and may not fit.
- **Control of enemy combatants:** Dominate, Mind Control, and Beast powers, each with its own limits.

Before you freeze the contracts, read the text of these and work each one through, frame by frame, in `CONTRACTS.md`: Conviction (2658), Intercessor (2665), No Escape (2765), Cleave (3583), Light pair (3590), Sweep (3595), poison delivery (4316), Counterspell (3028), Searing Blood (3157), Spellbreak (5716), Blink (5729), Foresight (5843), Arcane Gate (5870), Time Fracture (6656), Storm Shelter (7078), Banish the Profane (6279), Command the Moment (7519), Relentless Assault (10169), Swallow Whole (7766), Wall of Ice (9316), The Sandwyrm's Lair, and The Cursed Colossus of the Waste.

**Speed matters,** because the rival AI searches with this engine. Use flat typed arrays for the board, small copyable combatant records, and cached LOS and path fields. Benchmark state copies at G0 and full activations from G2 on, and treat a slowdown as a bug.

---

## 9. Monster AI

Monsters follow a printed procedure (9.5), and the player will know it by heart. Implement it literally: remove **Prone** (1960), Recharge, Primary Target, abilities that trigger at the start of an activation (7786), AI Steps in ascending order with their d6 gates, then Engaged, Visible Target, Search, and No Visible Target. The target hierarchy, area placement order, movement priorities, Blocked Route rule, Guard Points, waking rules, group order, and Target Priorities all come from the text. Every remaining tie is a visible Random Determination.

- Attach to each Monster decision a trace of which instruction fired, which were skipped, and why. The player can open it from the log: *"Dire Wolf 2: no AI Steps. Engaged with nobody. Primary Target: Edric, nearest visible enemy. Shortest route 4 squares. Bite."*
- Give the player one **Threat** toggle, on by default while a Hero is being moved. It draws a line from every Awake Monster to the target it would pick if it acted now, and shows for each Hero the number of attackers and the expected damage. It updates with each previewed move and marks random steps as uncertain. This is the best planning tool in the game, and it shows only what a careful player could work out.
- Difficulty, mood, and drama never change Monster behaviour, dice, or statistics.

---

## 10. Rival AI

The rival is a player, not a Monster. It commands a full party in PvPvE and must be worth playing against for a hundred games.

### What it decides

Route every choice the rules give an opposing party through the same decision requests the human answers: party building, Setup Roll-off choices, terrain, markers, secret roles, deployment, Initiative choices, activation order, movement, attacks, Powers, items, Reactions, Luck, simultaneous-effect order, truthful answers to questions, extraction timing, and, in a campaign, every Expedition, Aftermath, and Town Phase decision.

### How it thinks

Use utility-guided beam search over a cheap copy of the real engine, with sampled replies. Sides alternate single activations, so the unit of planning is one activation of 3 AP, with re-planning after every resolved action. Published work on multi-action tactics games found plain Monte Carlo tree search weak at this branching factor; scripted intents plus a shallow, well-pruned search did better.

1. **Read the board:** maps of enemy threat, ally support, Monster wake risk, which Hero each Monster Group would pick, and path distance to objectives and exits.
2. **Give each Hero an intent** for the round: grab, carry out, focus fire, kite, hold, support, intercept, lure Monsters, or extract.
3. **Generate candidates:** the best-scoring squares, plus the best attack, objective, Cover, retreat, and exit squares, always including "stop here and keep AP for Reactions".
4. **Search** sequences for every eligible Hero with a beam, merging identical states.
5. **Test the best plans against replies:** the strongest scripted enemy activation, the Monster Phase, and End of Round, sampled with the same random numbers for every plan.
6. **Decide Reactions and Luck exactly.** With no roll to hit, full damage distributions are cheap to compute. Compare each option's expected value with the price of the AP, which includes losing an activation if AP reaches 0. A Reaction is chosen before the dice, and Luck after them, so they are separate decisions.

Score a position as the chance of winning under that scenario's printed Victory Conditions and Tiebreaker. Coins decide only about ten of the 36 scenarios, so use them as the main currency only there. In a campaign, add the coins, Wounds, and deaths carried home. Inputs are banked and carried coins, objective progress, denial, rounds left against rounds needed to escape, Knockout risk from full distributions, HP and Wounds, resources, position, and Monsters woken or steered. Each scenario supplies its own objective adapter, because a rival that only fights loses this game.

### Difficulty

Four levels: **Recruit, Veteran, Captain, Warlord.** Rules, dice, statistics, Luck, and information are identical at every level. Only the quality of thought changes: search width, number of sampled replies, lookahead, coordination, and noise in the evaluation.

| | Recruit | Veteran | Captain | Warlord |
|---|---|---|---|---|
| Candidate squares, beam width | 6, 4 | 12, 12 | 20, 24 | 30, 48 |
| Plans tested, samples each | none | 6, 4 | 12, 12 | 20, 24 |
| Looks ahead to | its own activation | the reply | the Monster Phase | the next round |
| Evaluation noise | high | some | slight | none |
| Teamwork | none | focus fire | shared intents | intents and denial |
| Reactions | obvious ones | priced simply | exact | exact, with planned reserves |

Treat the numbers as a starting point to tune. A weak rival should look short-sighted, never random: it does not miss a certain win, walk into lethal hazards for nothing, or stand idle.

**Speed on a phone.** Search by a fixed budget of nodes, not by time, so games replay exactly. Set each level's budget so that the time limit never fires with the CPU throttled 4×: a limit that fires makes the rival weaker on an iPhone than on a desktop. Estimate the Monster Phase from the threat maps, and simulate it in full only for the last few plans. Plan the next action while the current one animates, so that a whole rival activation, thinking included, takes about 4 seconds at normal speed.

### Styles

At the start of each game or campaign the rival draws a hidden style, a set of multipliers on the same scoring terms plus preferred intents. Difficulty and style are independent.

| Style | Leans toward |
|---|---|
| **Coinhounds** | Objectives, treasure, and early extraction |
| **Wolf Pack** | Focus fire and Knockouts, at some risk to itself |
| **Shieldwall** | Kept AP, protection, and control of ground |
| **Skirmishers** | Range, Cover, elevation, and patience |
| **Carrion Crows** | Steering Monsters onto you, and late theft |
| **Hexers** | Conditions, area damage, and denial |

Fit the style to the party. Compute a role profile from the actual Hero sheets (melee, ranged, armour, healing, control, speed), draw styles weighted by how well they fit, and blend in a second style in a minority of games so the rival is not a label the player can solve. When the rival builds its own party, it may do the reverse: draw a style and build toward it. Give the rival a name, a shield, and a Party Leader. Reveal its style in the report after a single battle. In a campaign, report only what the rival did, reveal its style at the end, and let it drift toward its second style as its Roster changes. The player may change the rival's difficulty between campaign adventures. A grudge is a slight targeting preference and a line of text, never a bonus.

### Fairness

- The worker receives only the rival's own view, never the game seed, the random state, or hidden tokens. It samples plausible arrangements of what it cannot see.
- It commits simultaneous secret choices before the player's choice is sent.
- Automated proof: changing the game seed or shuffling hidden tokens leaves its decision identical.
- After the game, the player may open any rival decision and read the reason in one plain sentence.

### Balance

- Each level beats the one below in 65% to 75% of paired games (same seed, map, and Monsters, sides swapped).
- At equal level, each style wins 45% to 55% overall, and no pairing falls outside 35% to 65%.
- Report every rate with its 95% interval. Use at least 400 paired games for each level step and each style, and 100 for each style pairing. Measure styles at Veteran, and check Captain and Warlord with fewer games. If the whole study would take more than about six machine hours, cut the node budgets in proportion.
- **Styles must feel different.** Log each style's behaviour: first extraction round, coins, share of damage on one target, AP kept, distance, Monsters steered, and conditions applied. A blind agent reading battle logs should name the main style at least half the time, where chance is one in six. If it cannot, widen the multipliers before you balance again.
- **Levels need an anchor.** A scripted beginner, who attacks the nearest enemy and keeps no AP, should win about half its games against Recruit and under 10% against Warlord.
- Tune weights with self-play, then confirm on scenarios, parties, and seeds that the tuning never saw.
- Write about 60 tactical puzzles with known best answers: take the certain Knockout, avoid overkill, keep AP, extract on the last possible round, lure a Monster, decline a bad reroll. Warlord solves at least 95%. Recruit should fail some.
- Watch for degenerate play: stalling, never extracting, ignoring the objective, abilities never used, or an Initiative or side advantage above 55%.
- **Balance the AI, never the book.** If a class, item, or Power looks too strong, report it to the owner with the data and leave the rule alone.

---

## 11. Battlefields and scenarios

**Every game gets a fresh, legal map.** Build the generator from `scenario_specs.json` and the scenario text: keep mandatory positions, treat the annotations as constraints for a solver, vary what is only illustrative, and add the terrain each scenario actually requires (the drawings show one Thicket where the text asks for several). Snap to squares, then check every printed distance again with Grid measurement. Confirm that objectives, exits, and deployment zones can be reached by every footprint size that needs them. If the solver fails, fall back to the printed layout. Same seed, same map.

Read each spec's `undrawn` list too: 30 elements that appear only during play, such as the Antlered Warden, the Great Sandwyrm, and hidden chests. Implement them from the text. Seven specs also list `ambiguities`: check each against the current RC, and add what remains to `RULINGS.md`, with the drawn layout as the reading.

Give each map semantic tags where a rule needs them: doorway, bridge, ford, gate, threshold, standing stone, ancient tree, light source, height, flammable, breakable.

**Implement scenarios as data plus hooks,** reading each one from Primary Objective through Tiebreaker, including its Solo/Co-op Objective, Pressure Clock, role assignment, special rules, scenario Monsters with their formulas, spawns, trackers, and victory order. Eleven scenarios assign different roles to the two parties, some by secret choice. Budget extra care for the ones with their own machinery: The Whispering Grove, The Ambushed Emissary, Ritual of the Old Growth, The Shifting Sands of Time, The Sealed Archive, The Iron-Vein Vault, The Chasm Crossing, The Quake, The Shadowed Under Passage, The Ritual of Shadow Binding, The Clockwork Menagerie, The Icebound Court, The Sandwyrm's Lair, The Cursed Colossus of the Waste, The Cinder Lord's Obsidian Prison, and Salttide's Reckoning.

**Follow the preparation sequence** in 10.1 (PvPvE) and 10.5.2 (PvE) step by step, and show it as a short, skippable setup sequence in which the map draws itself: terrain, objectives, Monsters, deployment. All 120 Secondary Objectives and 36 Weather results must work with every scenario in their Climate, including the few that end, reroll, or suppress weather during play.

**Questions.** Three Secondary Objectives (11362, 11525, 11618) let a party ask the rival one yes or no question about a Primary Objective marker or a Monster Group. Offer a menu that the engine can answer truthfully. In PvE they show one Resting Group's full composition instead, and any coins are still paid.

The briefing screen before each battle shows the scenario art, the flavour text, what wins, what loses, the round limit, and the exits, in the book's words. During play, one tap shows it again with live progress.

---

## 12. Campaign

Implement chapter 11 in full: the d10 Expedition event, the Skirmish, Aftermath in its printed steps (coins and loot, the fallen, Journey Home), and the Town Phase with 4 TAP and its six locations. Include training and Catch-Up Training, Chirurgeon's Care, Cleanse Affliction, resurrection and its limits, recruiting, retirement and Legendary Veterans, Hirelings and Animal Companions, item availability, selling, commissions, masterwork upgrades, scribing and Power research, side contracts, Appraise and Fence, Retrain, Transcribe Lore, Quiet the Bells, the Map Room, Storage, and all ten Stronghold Components with their rising cost.

- **Solo campaign:** outcome grades and banking (10.5.10, 10.5.11), the 11.5 adjustments, the rule for rerolling a repeated scenario, and the Triumph Finale with all 15 Bosses, 10 Objectives, support Groups, and Triumph Minions. It ends with the Finale or with the fourth permanent death.
- **Rival campaign:** both sides start equal (11.1.3), play each adventure against each other, and resolve their own Aftermath and Town Phase. The first to complete five Components wins Triumph, with the printed rule for simultaneous completion. The rival's Town Phase follows its style and is summarized for the player as rumours at the Grand Hall: only what the rules make public.
- **Party size:** a solo campaign begins with 1 to 4 Heroes (default 3) and fields 1 to 4 each adventure. A rival campaign is 4 a side by default. Matched campaigns ignore random-creation bonuses.
- **Carry chapter 10's lasting rewards and penalties** forward, into the Town Phase and later adventures: 11303, 11309, 11319, 11748, 11792, 12466, 13397, 13940, 14007, 14228, 14533, and any others you find.
- Every coin and Wound has a ledger line that says where it came from. The player can read the ledger, but never has to.
- Show the Stronghold growing, one room at a time, with the campaign art. Mark deaths with weight: the Hero's portrait, their record, and where they fell.
- Several campaigns can be saved at once. A campaign file opens in a later version of the game or says clearly why it cannot.

---

## 13. Interface

**The test of the interface:** someone who owns the book but has never seen the game can play their first battle without instructions, and someone playing their fiftieth can finish a PvE turn without waiting on anything.

### Battle screen

- **The map** is the hero of the screen. Pan, pinch, scroll-zoom, double-tap to centre, and a small overview when zoomed in. The camera follows important events unless the player takes over.
- **Party strip:** portrait, HP, AP as pips, NRG, Luck, conditions, and whether each combatant has activated.
- **Action bar:** only what the selected combatant can legally do, grouped as Move, Fight, Powers, Items, and Other. Unavailable actions are visible but quiet, and pressing one explains why with a rule reference.
- **Round track:** round and limit, phase, Pressure Clock, objective progress, and who acts next.
- **Log:** plain sentences in the style of the manuscript's worked example (16403), with dice shown and every line expandable to the full arithmetic and the rule: *"Varek attacks Edric with the Battleaxe. 1d8 = 6, +3 STR, total 9. Edric's Brigandine rolls d8 = 4. Edric takes 5 damage and falls from 16 HP to 11 HP."*

### Making a decision

- **Preview before commitment.** Selecting a move shows the path, its cost, what it provokes, which Monster Groups it wakes, and whether the combatant stays Hidden. Selecting an attack shows LOS and Cover on the board, the average damage, and the chance to Knock Out. Show the true odds, and the usual damage range (10th to 90th percentile), because exploding dice have no maximum. Against a rival Hero, label them "if they do not react" and list the Reactions their remaining AP allows.
- **Tap to select, tap to preview, tap again to confirm.** Nothing depends on hover, dragging, or a right click. Tapping an enemy out of reach previews the cheapest legal Move and attack together, with the total AP, the path, and what it provokes. The two actions still resolve one at a time, and stop if something interrupts.
- **Reaction prompts** appear only for a legal Reaction, before any damage die is rolled. Show the attack, each Reaction's cost and chance to work, the Knockout chance with and without it, the AP left (with a plain warning if the Hero would lose their activation), and how many enemies can still attack this Hero this round.
- **Standing orders** keep a turn against twelve Goblins from being twelve dialogues. Each Hero has them, with good defaults, and the rival never sees them: always ask; ask above a set Knockout chance or expected damage; take a named Reaction automatically above that threshold; or never. Use probabilities, not "could", because dice explode without limit. In bot games with three Heroes on the defaults, aim for a median of four prompts a round or fewer.
- **Luck** has standing orders too. By default, ask only when this Hero fails a Check that matters, rolls a Total Miss, or would be Knocked Out by the roll, and show the chance that a reroll helps.
- Use sensible defaults for tiny choices, and let the player open them up in settings.

### On a phone, held upright

- One status line on top. Below it, the map at full width and at least 55% of the height. Then party portraits with HP and AP pips, and an action bar that opens as a sheet. The log is one line that expands. Nothing may cover the acting combatant or the target.
- Selecting a combatant zooms to at least 28 pixels a square and frames one Move. Below 24 pixels a square, a tap on the ground zooms in instead of choosing. A chosen square can be nudged one step in 8 directions before confirming. Squares are exempt from the 44 pixel touch rule because of this.

### Pace

Dice, movement, and Monster turns are animated briefly and can be sped up, skipped, or run at once. At normal speed, 20 Awake Monsters finish within 20 seconds, prompts excluded: test it. Resolve them in order, but overlap the walks of Monsters that do not attack, and play each attack in under a second. End the phase with one line for each Hero hurt (*"Edric: 3 attacks, -9 HP, Prone"*), which can be tapped to replay. Never make the player press "continue" to acknowledge something they can read in the log.

### Everything else

- **Hero sheet** modelled on the owner's Hero record, live during play.
- **Bestiary, Powers, and item cards** set like the book's entries, with the book's art and exact text.
- **Choosing from long lists** (items, Powers, and Talents): show first what this Hero can legally use and the party can afford, with the change from what they have now (average damage, AV, Speed, AP). Offer three sensible picks, filters, and compare. The full list is one tap away.
- **The Game Master's voice:** at the moments a Game Master would speak, show the book's own flavour text once, in IM FELL English, without stopping play: a Monster kind first seen or woken, a Boss arriving, weather, a Journey result, or a Stronghold room. Quote the manuscript. Do not write new lore.
- **Codex** with instant search. Any bold game term, anywhere, opens its glossary entry.
- **After-battle report:** what happened, why the result was what it was, coins line by line, and what the rival did (and, outside a campaign, its style and aim).
- **Settings:** animation speed, text size, prompts, sound, reduced motion, high contrast, handedness on phones, and save management.
- **Accessibility:** the whole game works from a keyboard and with a screen reader. Mirror the board as a list of legal targets with real buttons, and announce log lines in a live region. Text contrast at least 4.5:1, controls at least 44 pixels, focus always visible, and nothing conveyed by colour or sound alone.

---

## 14. Look and sound

The game should look as though the book opened and began to move. Read `docs/DESIGN.md` and `config/design_tokens.json` in full before you draw anything.

- **Cream page (`#FCFAF5`) and black ink.** No colour that carries meaning, no parchment texture, no drop shadows, no gradients, no glassy panels. Everything a game usually says with colour is said here with pattern, weight, shape, size, motion, and words.
- **Type:** Grenze Gotisch for names and titles, never in all capitals or running text; Source Serif 4 for rules; Source Sans 3 for labels and numbers, with tabular figures; IM FELL English for flavour. Subset the repository's own files.
- **Furniture:** engraved number shields, reversed header bands, brush rules, thick-and-thin rules, and thumb tabs, taken from the book's vectors and used sparingly.
- **The board** is an ink map drawn in the book's own diagram language: the same terrain patterns and hatching as `figures/`, at higher finish, with each Climate given its own ground marks. It must stay readable when full of pieces.
- **Pieces** show their side by outline, never by art, in the spirit of the book's diagram symbols: yours a thick solid black ring, the rival's a thin double ring, and Monsters a hatched hexagon border, sized to their footprint. Below about 40 device pixels, draw only the side shape and a bold number or letter. Above that, add the portrait or bestiary art on cream, with a crop point set by hand for every picture and checked on a contact sheet, because automatic crops show only fur and cloak. Show at most two states on a piece (activated or Resting, plus the worst condition), and the rest on selection.
- **Range, area, and threat overlays** are ink patterns: dots, hatching, and outlines that can overlap and still be told apart.
- **Movement and effects** are drawn like pen strokes: ink splashes, slash lines, a dice cast in black and bone. Short, strong, and off under reduced motion.
- **Art is used large** where there is room: scenario briefings, Climate screens, Boss arrivals, class and ancestry choices, Journey results, and the Stronghold.
- **Sound** is small and synthesized in code, with no audio files: dice on wood, steel, footsteps, a bell for the round. It starts after the first tap, has a volume control and a mute button, and never carries information alone.

Avoid the default look of generated web games: dashboard cards, rounded grey panels, emoji icons, neon on black, and generic fantasy gold.

Interface text follows the book's voice: neutral, exact, active, present tense, singular they for Heroes and Monsters. Use straight quotes, hyphens, `×`, and en dashes only in number ranges. No em dashes, curly quotes, or typographic ellipses.

---

## 15. Platforms

### Facts measured while this brief was written

Tested in a Claude cloud container with Playwright's Chromium 159, Firefox 155 and 162, and WebKit 26.6 and 27.2, opening a local file:

- `localStorage`, IndexedDB, gzip streams, and a classic worker made from a Blob URL work in all three. A *module* worker from a Blob URL fails in Chromium, and `SharedArrayBuffer` is missing, so bundle the AI worker as a classic script string and pass transferable buffers.
- In Firefox, `navigator.storage.persist()` never resolves until the user answers a prompt. Never await it.
- A 12 MB page opened in under half a second. WebKit paints nothing until the whole file has parsed, so put a light title screen first and the art payload last.
- With 1,296 squares and 80 pieces, a Canvas with a cached terrain layer held about 27 ms a frame in software-rendered WebKit, against 62 ms (176 ms at the 95th percentile) for SVG. Use Canvas for the board and DOM for everything else.
- **The ink art has no grey wash, so store it as 1-bit lossless WebP,** drawn below its native size with smoothing. Measured over the whole set: all 346 pieces at 768 pixels on the long side come to 10.4 MB of base64 (7.5 MB at 640 pixels). Lossy WebP at the same size is over four times larger. Check fine hatching by eye, and use a few grey levels for any piece that suffers.

### Size and speed

| Budget | Target | Hard limit |
|---|---:|---:|
| `heraldry.html` | 14.5 MB | 15.5 MB |
| of which art, base64 | 10.4 MB | 11 MB |
| Codex text (1.54 MB as Markdown) | 1.6 MB | 1.8 MB |
| Code and rules data | 1.8 MB | 2.5 MB |
| Fonts, WOFF2 subsets, base64 (nine files measured 0.44 MB) | 0.45 MB | 0.6 MB |
| First paint, desktop | 0.5 s | 1 s |
| Ready to play, recent phone | 2 s | 4 s |
| Frame while panning | 16.7 ms | 33 ms |
| Blocking main-thread task | 50 ms | 100 ms |
| Rival decision; Reaction | 1 s; 150 ms | 3 s; 500 ms |
| Decoded art in memory | 64 MB | 96 MB |
| Largest single canvas | 3456 × 3456 | 4096 × 4096 |

If the total runs over, shrink the tailpieces and chapter art first, and keep Monsters, Heroes, and scenarios sharp. Pack the art as one base64 payload with an index, not hundreds of data URIs. Decode a picture when it is needed, keep a small cache, and close bitmaps you drop. Cap canvas pixel density at 2. Older iPhones refuse canvases above 4096 × 4096, and desktop WebKit will not warn you, so assert the limit in code. Draw only when something changes.

### Input and layout

Support 360 × 640 phones to 2560 × 1440 desktops, portrait and landscape, touch, mouse, trackpad, and keyboard. Fix the root to the viewport with safe-area insets rather than trusting `100dvh`. Put `touch-action: none` on the board only. Act on `click`, not `pointerdown`. Resume audio inside a tap. Do not use `alert`, `confirm`, or `prompt`. Target Safari 17.4 and later, and current Edge, Chrome, and Firefox.

### Saves

Autosave after every committed decision and before any heavy step: IndexedDB, two alternating slots, a checksum, a schema version with migrations, and a namespaced database. If storage is missing or throws, keep playing and say so. Safari can delete a site's data after a week without a visit, so offer an export after each battle: the share sheet, then a download, then a copyable code. Import by file or paste.

### Getting it onto an iPhone or iPad

An iPhone does not run JavaScript in an HTML file opened from the Files app; it needs a web address. So, as well as the file:

- **If this session can publish private Claude artifacts,** publish the finished page as a private artifact, so the owner has a link that opens on every device they are signed in on. Read that server's page guide and capability guide first. The limit is 16 MB, page downloads and native dialogs are blocked, and browser storage may not last. After publishing, declare the page's `db` and `downloads` capabilities. The game reaches them with `claude.use(name)`, keeps campaign saves in `db` when it is there, and never waits for either before showing the title screen. The same HTML must work without them.
- **If the owner's start message asks for a web page,** commit the final HTML once, as `game/play/index.html`, and check it at the repository's GitHub Pages address. That page is public, and it is the only time the built HTML is committed.
- **Otherwise,** say in the report that the file must be hosted for iPhone and iPad, and give the simplest steps.
- The repository, its Releases, and its Pages site are public. Put the game there only as the owner's start message allows, and publish it nowhere else.

---

## 16. Team and orchestration

You plan, decide, integrate, and commit. Subagents build and check. This brief authorizes multi-agent work at whatever scale the phase needs, including workflows well above any default size guideline: typically 6 to 12 agents at a time, and several waves per phase. Use the Workflow tool for wide, uniform fan-outs with structured results if you have it, and parallel subagents if you do not. Do small or tightly coupled work yourself.

### Roles

Write each role as a short file in `game/docs/roles/`, and start every subagent by pointing it to its role file, `CONTRACTS.md`, and section 5 of the brief. All paths below are inside `game/`. You own everything not listed, including the contracts, `package.json`, and `tools/`.

| Role | Owns | Mandate |
|---|---|---|
| **Extractor** | `extract/`, `data/generated/`, `data/ledger/entries.json` | Parse the manuscript losslessly, match every count, and build the ledger's entries |
| **Engine engineer** | `src/engine/`, `src/save/`, `tests/property/` | Resolution stack, geometry, Reactions, saves, and performance |
| **Effects author** (many) | one batch of `data/effects/`, its unit tests, and its status file | Implement 25 to 40 ledger entries from their text |
| **Rules oracle** (several) | `tests/golden/`, `tests/scenario/` | Write expected results from the manuscript alone, before or without reading the code |
| **Rules auditor** (several) | the audit fields of a finished batch's status file, and tests meant to break it | Compare each implementation with its text and try to break it. Never audits their own work |
| **Monster engineer** | `src/monsters/` | The printed AI procedure, its traces, and the Threat view's data |
| **Scenario builder** (many) | its own files in `src/scenarios/`; one of them also owns `src/setup/` | Maps, hooks, trackers, victory, and both modes |
| **Rival AI engineer** | `src/rival/`, `src/worker/`, `tests/puzzles/` | Section 10. Builds a fast scripted bot first (section 18) |
| **Campaign engineer** | `src/campaign/` | Section 12 |
| **Interface designer** | `src/ui/`, `tests/e2e/` | Section 13 |
| **Board artist** | `src/board/`, `src/audio/`, `tools/art/` | Section 14, the map, the pieces, and the art payload |
| **Playtester** (several) | reports only | Plays the built file in a real browser like a person, screenshots everything, reports what is wrong, confusing, ugly, or slow |
| **Critic** | reports only | At each gate, tries to prove the gate has not been met |

### Rules for running the team

- **One writer per file.** Everyone works in the same checkout, so give each agent the exact paths it may write. If two agents need the same file, it belongs to you, or the work is split wrongly.
- **Contracts before crowds.** Start parallel tracks once the G0 types are committed. Start the content batches (G4 and G5) only when the effect vocabulary and one tested example of each kind of content are committed.
- **Make briefs complete.** Name the goal, the ledger IDs, the line ranges, the files to read and write, the tests to run, what is out of scope, and the result format. An agent knows only what you tell it.
- **Ask for short returns:** what was done, what was not, tests run with results, rulings needed, and contract changes requested. Details go to files.
- **Separate making from checking.** Whoever wrote a thing does not decide that it is right. Auditors and critics get the text and the running game, not the author's explanation.
- **Match the model to the work.** Keep the session's own model for contracts, the engine, the rival AI, audits, and visual judgement. A faster tier suits bounded content batches with schemas and tests, and the fastest suits inventories. If a batch fails its audit twice, redo it on the stronger model.
- **Share the machine.** During a fan-out, agents run only their own tests, and a type check and schema check filtered to their own paths. They ignore errors in other paths and never fix them. You run the full suite when the batch is integrated.
- **Resume from the ledger.** A batch is a list of ledger entries. If an agent dies or a limit is reached, start again with whatever the ledger shows unfinished.
- **Stop repeating a failure.** After two failed attempts at the same fix, change the approach, not the wording.

---

## 17. Phases and gates

Each gate is a script, `npm run gate -- <n>`. It runs its fast checks, and it verifies committed evidence for the rest: `game/docs/evidence/G<n>.json` holds long-run results and reviewers' verdicts, with the hash of the source they tested. Earlier evidence stays valid when the source moves on; only G9's must match the release. A judgement passes when no blocker or major finding is open. Run long simulations in the background as resumable shards of under an hour, because background commands are cut off. Do not start a phase that depends on a gate you have not passed, but run independent tracks side by side. After every gate: commit, push, update `PROGRESS.md` and `production/STATE.md`, and from G3 on, save that gate's `heraldry.html` to the project's shared files or the private artifact, so that a playable version always exists outside this container.

| Gate | Phase | It passes when |
|---|---|---|
| **G0** | **Foundations** | Brief saved. Toolchain builds a hello-world single file that opens from disk in three browsers. Art pulled. Contracts and types committed. Every hard case in section 8 worked through, frame by frame, in `CONTRACTS.md`. State-copy benchmark recorded |
| **G1** | **Rules data** | Every count in section 7 matches. Ledger built. Codex text renders with all tables. Map data for 38 boards loads. First art payload packed and measured |
| **G2** | **Core engine** | The scripted two-round example passes. The 16 Examples in chapters 2 to 5 (810 to 1954) pass, and each later Example joins the gate that builds its rules. The 24 ready-made Heroes compute to their printed statistics. Property tests hold over 10,000 random activations. Full-activation benchmark recorded |
| **G3** | **First playable** | *The Courier's Strongbox* plays from draft to result in the real file, with every talent, Power, and item on the 24 profiles implemented, on phone and desktop, against printed Monster AI and a simple rival, with the final look, Reaction prompts, log, undo, and saves. **A Playtester and the Critic agree that it is clear, handsome, and enjoyable. If not, fix it before you multiply it.** On a static board with 8 Heroes, 24 Monsters, terrain, and overlays, an agent given only a phone screenshot names every piece's side and state |
| **G4** | **All content** | Chapters 6 to 9 are complete: every talent, item, Power, and Monster |
| **G5** | **All scenarios** | 36 scenarios, 120 Secondary Objectives, and 36 Weather results work in both modes at party sizes 1 to 4, on generated maps, and each scenario is won and lost at least once by scripted play |
| **G6** | **Rival AI** | Every item in section 10 that concerns a battle, with the balance report and puzzle results |
| **G7** | **Campaigns** | Unattended bots play whole solo and rival campaigns to every kind of ending. The rival makes every campaign decision in its own style. Every ledger balances. Saves survive reloads and version changes |
| **G8** | **Full experience** | Every screen in sections 4 and 13, the tutorial, Codex, sound, accessibility, and layouts from 360 pixels to desktop |
| **G9** | **Hardening** | The simulation and browser results in section 18, the budgets in section 15, and the look in section 14 all hold. A full second audit of a random 15% of the ledger finds nothing serious, or triggers a wider one |
| **G10** | **Release** | `npm run accept` exits 0: G0 to G9 pass from a fresh clone (checking the committed evidence, plus a new 10-minute sample of games), and each of the eight items in section 1 has named evidence |

**A gate also passes only when its share of the ledger is `audited`:** chapters 2 to 5 at G2, Appendices A and B at G3, chapters 6 to 9 at G4, chapter 10 at G5, and chapter 11 at G7. An entry that needs later content waits for the gate that builds it.

Good parallel tracks: the interface shell and art payload alongside G1 and G2; scenario maps alongside G4; the rival AI from the end of G3 (it improves as content arrives); the campaign alongside G5 and G6.

---

## 18. Tests

There is no tabletop expert to ask, so expected results must come from the manuscript, not from the code.

**Golden tests, written by the Rules oracle:**

- The worked example at 16403 to 16545, as a scripted fixture under Appendix A's rule profile: supply its dice and decisions, and check every roll, damage, HP, AP, and condition. **Its positions cannot be reproduced on 1" squares.** On a grid, Dire Wolves 3 and 4 can always reach an open square beside Edric, so let the fixture shift wolves and block squares. Never change the engine to fit, and note it in `RULINGS.md`.
- Every italic *Example* block in the manuscript (25 or so, from line 810 to 15455) and the play examples in C.12 (18355), wherever they state a result.
- The 24 ready-made Heroes in Appendix B: build each from ancestry, background, class, and gear, and compare it with the printed profile. Explain any difference; the profile may include a printed exception.

**Entry tests.** The effects author writes at least one test per ledger entry, naming the entry and line, and one for each condition, limit, or exception. The auditor adds at least one test meant to break it. Oracles write the golden tests and the tests for chapters 2 to 5 and the scenarios.

**Properties that must hold after every step of every game:** no illegal position or overlap; no negative or over-spent resource; HP within limits; one Reaction per combatant per source, and one protective Reaction per affected combatant per source; Monsters without Checks, AP, or Reactions; durations that always end; coins that balance; nothing in a view that its side should not know; `replay(seed, options, decisions)` identical in Node and in all three browsers.

**Simulation:** the Rival AI engineer first builds a fast scripted bot, at well under a second a game. It is the rival at G3, plays both sides in at least 20,000 complete games and 200 campaigns, and becomes the base of Recruit. Cover all scenarios, modes, party sizes, Levels, and classes, and add 500 games with the real rival AI across its four levels. Report crashes, stalls, abilities that never fire, scenarios nobody can win or lose, and outliers in win rate. An outlier usually means a rules bug: look there first.

**Browser play:** Playwright drives the built `heraldry.html`, never the development server, in Chromium, Firefox, and WebKit, from disk and over HTTP, at 360 × 640, 390 × 844, 820 × 1180, 1180 × 820, and 1440 × 900. Cover a full battle in each mode, a campaign turn, save, reload, export, import, and storage that throws. Include a hidden test hook that returns the current state and legal options as text and accepts a decision, so agents can play long games quickly. Look at the screenshots yourself: tests do not notice ugliness, clipped text, or an unreadable board.

**Check the checks.** Before you trust a new kind of test, break the rule on purpose and see it fail. Never delete, skip, or loosen a test to pass a gate.

**In a cloud container,** Chromium is usually preinstalled, but Firefox and WebKit are not. `npx playwright install firefox webkit` followed by `npx playwright install-deps firefox webkit` worked when this brief was written. If the preinstalled Chromium does not match your Playwright version, install Chromium the same way or pass its `executablePath`. If downloads are blocked, test in what you have and report the gap.

---

## 19. Settled decisions

| Question | Decision |
|---|---|
| Runtime AI services | None. No language model, account, network call, analytics, or cookie |
| House rules | None. A forced deviation goes in `RULINGS.md` and in the game's own notes |
| Default first screen | Cover art and title, then Continue (if there is a save), Learn to Play (first until one game has been finished), Play Now, Skirmish, Campaign, Heroes, Codex, and Settings |
| Optional rules | Printed variants are offered as options at setup, off by default |
| Random or chosen creation | Both, with the printed bonuses for random choices outside matched play (6.5), and never for campaign recruits (15230) |
| Ready-made parties | Yes, for every Level and party size, built legally by the same code that builds the rival's |
| Rival attacking Knocked Out Heroes | Legal, so it may do so when it wins the game. By default it does not do so out of spite. Offer a "merciful rival" setting |
| Player concedes | Always available, with a clear warning. No rule covers it outside the Finale (15877). In PvE it is a Catastrophe, so offer Withdrawal first when it is legal. In PvPvE the rival wins and the conceding side keeps only what is already banked. Injuries stand, and a campaign goes on to Aftermath |
| Reloading to change a roll | Not possible, because saves keep the random state |
| Names | Suggest Hero and party names from a list you write yourself, stored in the file. The player can rename every Hero and party |
| Multiplayer, stores, achievements, telemetry | Out of scope |

---

## 20. First rulings

The research for this brief found these gaps or ambiguities in RC529. Start `RULINGS.md` with them, check each against the text, and add to the list as you find more. Implement each as a named constant or a single function, so the owner can change a ruling in one place.

| Lines | Question | Reading to use |
|---|---|---|
| 1707, 1164, 1301 | Does a Monster's AI movement trigger **Reflex Attack**? | Yes. It is voluntary movement up to Speed, which 1301 calls a Move. This affects every melee: put it first in the final report |
| 1104, 7621 | When does a Resting Group wake? | At once when its trigger occurs, checked again at the start of the Monster Phase |
| 2626, 7729 and others | "In a straight line" on a grid | One unbroken run in one of 8 directions, with every step closer to the target where the rule says "toward" |
| 1896, 6868 | Is a damaging Power an "attack"? | No, unless a rule names Powers or says so |
| 1776, 10171 | A Hero Knocked Out during their own activation | Relentless Assault still triggers: 1776 cancels effects at the end of the activation, and the Boss acts after it |
| 7787, 7653 | An attack listed as an option with no trigger (Acid Spit, 10155) | When both it and the normal attack are legal, choose by Random Determination |
| 7681, 8345 | An AI Step whose attack or target is not legal | Not valid. Go on to the next instruction |
| 8033, 10305 | Free attacks granted to Resting allies | Awake Monsters only |
| 500, 8326 | Two reductions of maximum HP with the same name | Keep the larger |
| 5686, 6931 | Conjured walls | Blocking Terrain, placed along squares that nobody occupies. "Touching" means entering a square beside the wall |
| 5666, 6513 | Damage triggered by spending AP, against Monsters | Never triggers |
| 7011, 7123 | Whose "enemy" in Powers that steer Monsters | 7123: the Monster's, as worded, which can be the caster's own party. 7011 (Monster Lure): an enemy of the caster that the Monster may also attack, so in PvE there is usually none, and the Group uses its normal AI. Say so before the Power is cast |
| 5832, 7129 | Whom a controlled Monster may attack | Its allegiance does not change, so only its own enemies |
| 4359, 4441 | "If the target has any AP remaining", against Monsters | False. Unconditional AP loss does use the substitute at 7582 |
| 2625, 3598 | A Versatile weapon used in two hands | Uses the higher die, but is not a two-handed weapon for Talents |
| 3595 | **Sweep** when a modifier applies to only one target | Apply to the shared roll only what holds for every target |
| 3421, 3424 | Bonus AV from several items | Equipped-location bonuses stack as printed (3424). A consumable's AV bonus does not add to another *item bonus*: use the higher. Chest AD, printed flat AV, and AV from Powers, Talents, and conditions always add (1622) |
| 4878, 5091 | [0 AP] responses with no label | Treat as Reactions, with every limit |
| 2840 | **Pickpocket** against Monsters | Not legal. They list no items or coins |
| 14841 | When is a Secondary Objective "completed"? | When the party first gains any of its listed Reward. Two list no Reward (11736, 11745): they are hazards, and count as completed |
| 14793 | "Primary Objective marker" for the Collapse clock | The markers named in that scenario's Solo/Co-op Objective |
| 11943 to 12000 | "Not in Cover" when no attacker is named | Not standing in Cover Terrain |
| 13106, 14061 and others | "Near", with no distance | Within 3" |
| 12333, 11260 | May Monsters target escorted NPCs? | Only where a rule says so. Area effects still reach them |
| 12432, 12799 | "Touches" an object | Uses Interact on it or carries it |
| 2645 | Does the player know where a Hidden Hero stands? | Yes. Hidden limits targeting, not knowledge. Mark the piece clearly |
| Silent | What may a party know about the opposing party? | Everything on the table and on the Hero sheets: HP, AP, NRG, Luck, conditions, equipment, items, and known Powers. Secret: face-down tokens, simultaneous choices until revealed, standing orders, the rival's style and plans, and all future dice |
| 3331, 14709 | How is a one-off PvE party above Level 1 built? | By 6.17: free Levels, starting coins pooled and spent at list price, and the rest discarded. No Hirelings, because no Town Phase comes first |
| 14877, 15220 | Rival campaign sides have different numbers of living Heroes | Both field the lower number that adventure. A side with no Hero, and no way to recruit or resurrect one, loses the campaign |

---

## 21. Tools and lessons

**Use what the session offers,** and check what is installed before relying on it. Useful if present: the workflow authoring reference, code review and simplify commands, a frontend design skill, accessibility review, design critique, and a Playwright or browser testing plugin. Review any third-party skill before you run it. Do not use a command that opens pull requests. Do not change the repository's own Claude settings, hooks, or agents.

**Libraries worth using:** esbuild, Preact and its signals, Vitest, fast-check, Playwright, sharp (art), and fonttools or `subset-font` (fonts). **Worth studying, not importing:** boardgame.io (MIT) for state and logs, rot.js for grid algorithms, Battle for Wesnoth's candidate-action AI, Foundry's PF2e rule elements for effects as data, and Gloomhaven Secretariat for automating a tabletop game. That last one is AGPL, so copy none of its code.

**What similar projects learned:**

- AI-written board games fail most often on move legality, end conditions, and side effects. Test those hardest.
- One builder's single-file wargame had a prototype in 30 minutes, then needed more than 300 prompts to fix line of sight, an AI that wasted resources, and art changes that made units vanish. Plan for the long tail.
- Evaluators start out too kind. Give them hard criteria, make them play the real file, and ask them to find failure.
- Players of digital board games praise automated upkeep, and complain about missing undo, unexplained results, and slow enemy turns.

---

## 22. Finish

The build is complete when G10 passes, you have played the final file yourself, in a browser, in each mode, and the four steps below are done.

1. **Deliver.** Create a GitHub Release tagged `game-v1.0.0` with `heraldry.html` and its SHA-256, marked **not** the latest release, so the rulebook keeps that place. A cloud session may refuse a pushed tag, so use `gh release create game-v1.0.0 --target main --latest=false` with the files, or the REST calls behind it, and check the result with `gh api repos/xjordont/heraldry/releases/tags/game-v1.0.0`. If the owner did not name the release in their start message, or the platform refuses, put the file in the project's shared files or hand it over directly. Publish the private artifact if you can (section 15).
2. **Document.** `game/README.md`: how to play, build, test, and update the game when the manuscript changes. A new RC should need a re-parse, a list of changed ledger entries, and work on only those.
3. **Update** `production/STATE.md`, commit, and push.
4. **Report** to the owner in plain language, short enough to read on a phone:
   - the links, and how to open the game on a computer, an iPhone, and an iPad;
   - what was built and what was verified, with numbers;
   - anything incomplete, in one honest list;
   - the rulings most worth confirming, with line numbers, starting with Reflex Attack;
   - rules contradictions, errors, or balance outliers you found in the manuscript;
   - a five-minute checklist for a real iPhone and iPad, because emulation cannot prove touch feel, memory limits, sound, safe areas, or saved data on Apple devices.

Begin now with G0.
