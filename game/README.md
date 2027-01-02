# Heraldry Skirmish: The Dying Lands, the video game

A single-player digital edition of the rulebook. The whole game is one file, `heraldry.html`, that works without a connection, an account, or an installation. Every rule, number, and name in it comes from the manuscript in `../source/`, release candidate 534.

## Play

Take `heraldry.html`, the file of version 1.6.0 (or build it as below), and open it in Chrome, Edge, Firefox, or Safari.

- **Computer:** double-click the file.
- **iPhone and iPad:** Files shows only a preview of a page and does not run it. Open the private artifact in the Claude app or in Safari instead, or put the file on a web address of your own.
- **Saved games** stay in the browser that you play in. Options has Export and Import, which move them to another device. In the artifact they are also kept in its private storage.

New players should begin with Learn to Play. Play Now deals a battle at once, and Skirmish, Campaign, Heroes, and Codex hold the rest.

## Build

Node 22.18 or newer. From this folder:

```bash
npm run setup       # packages, art from Git LFS, and the test browsers
npm run build       # writes dist/heraldry.html, which is never committed
npm run smoke       # opens the built file and plays a little
```

## Test

```bash
npm run typecheck
npm test                      # every unit, golden, scenario, and campaign test
npm run coverage              # how much of the rulebook is implemented, tested, and audited
npm run gate -- 5             # one gate of the brief
npm run accept                # all of them: exit 0 means that the game is finished
```

Longer checks, each of which goes on where it stopped when it is started again:

| Command | What it checks |
|---|---|
| `node tools/arena.ts` | Whole battles with everything dealt at random |
| `node tools/fired.ts` | That every ability has fired and changed something |
| `node tools/outcomes.ts --name g5 --report` | Every scenario, mode, size, and ending |
| `node tools/campaign.ts` | Whole campaigns |
| `node tools/rivalstudy.ts` | The rival's levels, styles, fairness, and speed |
| `node tools/replay.ts` | The same battles in Node and in three browsers |
| `node tools/mutations.ts` | That the tests notice a rule broken on purpose |
| `node tests/e2e/<name>.ts` | The built page in real browsers |

## When the manuscript changes

The game is built from one release candidate, which `RC` in `extract/lib/source.ts` names, with the figures of the same day in `extract/base/`. A newer one in `../source/` changes nothing until you take it in. `docs/PROGRESS.md` says what each version took in.

0. Set `RC` to the new number, and copy `../figures/placements.json`, `../figures/src/scenario_specs.json`, `../figures/out/*.svg`, and the `headings.json` and `tables.json` of `../production/inventory/` into `extract/base/` as they are laid out there.
1. `npm run extract` reads that manuscript and rewrites `data/generated/` and `data/ledger/entries.json`. Never edit those by hand. Then `npm run pack-data`.
2. `npm run coverage` lists each entry whose text changed after its audit. Only those need work: `node tools/entry.ts <id>` prints one with its text and its status.
3. Correct its effect in `data/effects/`, its scenario in `src/scenarios/`, or its campaign rule in `src/campaign/`, and its test. `docs/AUTHOR.md` explains how. Someone other than the author then checks it against the text and signs its row in `data/ledger/status/`.
4. `npm run typecheck`, `npm run specs`, `npm test`, `npm run build`, and `npm run accept`. The evidence of gate 9 must belong to the source that you release.

The owner's settled rulings stand in `docs/owner/open-rulings.md`, and the game plays by them. `node tools/rulings.ts` turns them into the notes that the Codex shows under each line. When a new RC prints a ruling, take it out of that file.

Comments and rulings cite lines of RC529. After a new RC, trust the entry's id and text, not an old line number.

## Where things are

| Folder | What it holds |
|---|---|
| `extract/` | Reads the manuscript into data |
| `data/` | The generated data, the effects of every ability, the chosen art, and the ledger |
| `art/tokens/` | The drawings that were made for the game's tokens. `tools/art/tokens.ts` names and frames them, `tools/art/packs.ts` does so for the further individuals of a kind (Goblin 2, Goblin 3), `npm run art` packs them, and `tools/art/draw.py` draws one again from its line in `drawings.json` |
| `src/engine/`, `src/monsters/`, `src/setup/` | The rules, the Monsters' scripts, and the setup of a battle |
| `src/scenarios/`, `src/campaign/` | The scenarios and the campaign |
| `src/rival/`, `src/ai/` | The rival |
| `src/board/`, `src/ui/`, `src/audio/`, `src/save/` | What the player sees, hears, and keeps |
| `docs/` | The brief, the contracts between parts, the rulings, and the evidence of each gate |

`docs/RULINGS.md` lists how each unclear rule was read, and `docs/OWNER_QUESTIONS.md` lists what the rules' owner may want to settle.
