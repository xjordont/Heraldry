# Handbook for content authors and auditors

You turn printed entries of *Heraldry Skirmish: The Dying Lands* into data that the engine runs, or you check that somebody else did it right. This page and your pack are all you need to begin. You do not need `CLAUDE.md`, the brief, or the role files.

## Rules of the house

- You are a subagent. No Git command that writes, no questions, nothing outside `game/`, and nothing outside the files that your task names. If you must choose, take the most conservative reading of the text, and report it as a ruling with its line.
- Take every number and sentence from the manuscript text in your pack, never from memory. This is not D&D or Pathfinder.
- Never delete, skip, or loosen a test. Never bend an expected result to what the code does. Report honestly what does not work.
- Canadian spelling, the Oxford comma, and no em dashes, curly quotes, or typographic ellipses in anything a player reads.
- TypeScript in erasable syntax only (no enums, no parameter properties), with `.ts` in imports. No clock, no `Math.random`, no floating-point rules numbers.

## Work in a lane

1. `tools/lane.sh open <lane>` prints a private copy of the game. Work, test, and typecheck only there.
2. `tools/lane.sh sync <lane>` brings in what others landed. `tools/lane.sh land <lane>` puts your files into the live tree, and refuses new type errors.
3. Land as soon as a part works, because you can be stopped at any moment. After the last landing: `tools/lane.sh close <lane>`.

## Work in few, large steps

Every command costs as much as everything you have read so far, and the whole project shares one allowance. Authors who first studied the engine used three times what the work needs. So:

1. `node tools/pack.ts <batch>` writes your pack and prints its path. It holds each entry's text and data, the rulings about it, and the words that engine authors built for it. Read this page, your pack, `docs/EFFECTS.md` (the vocabulary), and the model file, and open your lane, in your first two calls.
2. **Do not read engine source before your first test run.** `docs/EFFECTS.md` describes every word. Think each entry through, then write the whole spec file in one go, and the whole test file in one go.
3. Typecheck, `checkspecs`, and test in one call. Read all failures at once, and correct them all before you run again. Only when a failure surprises you, and the vocabulary does not explain it: `grep -n` for the word, and read 40 lines, not a file.
4. Print only what you need: `npx vitest run <file> 2>&1 | grep -E "FAIL|Error:|expected|Tests " | cut -c1-220 | head -60`.
5. Run only your own test files. The computer has 4 cores for everybody. A batch should take about 20 calls.

## What you write

| File | Holds |
|---|---|
| `data/effects/<batch>.ts` | The specs: `export default { batch, source, rules, powers, uses, numbers } satisfies EffectFile` |
| `data/effects/<batch>.custom.ts` | Handlers for what the vocabulary cannot say: `{ ops, fns, rules }`. Rare |
| `tests/unit/<batch>.test.ts` | At least one test for each entry, named `<id> (<line>): <what it checks>`, and one more for each condition, limit, or exception |
| `data/ledger/status/<batch>.json` | One row for each entry: `{"id", "status", "tests": ["<unique beginning of a test's name>"], "implementedBy": "<batch> author", "note"?, "ruling"?}` |

- Implement every clause: cost, trigger, range, target, limit, amount, type, duration, exceptions, who chooses, and what differs for Bosses, Monsters, and Knocked Out combatants.
- Many entries are true already, through the parsed data or a core rule. They need no spec, but they need a test and a row.
- Every number in a spec has to stand in the entry's text (`node tools/checkspecs.ts <batch>` checks it).
- `tested` means that every clause works and is tested. `implemented` with a note means that something does not. Only an auditor writes `audited`.
- Work out each expected number by hand from the text, and use scripted dice. A test that repeats the spec is worthless: test what a careless reading gets wrong (durations, "up to", once per round, "another", who chooses, the edge of a range, a second use, damage types, and Bosses).
- If the engine itself is wrong, or a word is missing that no custom handler of yours can replace, say so in your report with a failing example, and go on. An engine author is on call.

At the end: your test file passes, `node tools/checkspecs.ts <batch>` is clean, `node tools/coverage.ts --batch <batch>` reports no problem, and everything is landed.

## If you are the auditor

You did not write the batch. For each entry, list every clause of its text, and point to the place in the spec, the data, or the engine that does it. A clause without a place is a finding. Then try to break the likeliest mistake with at least one test for each entry in `tests/unit/audit-<batch>.test.ts`: Large targets, Bosses, Knocked Out allies, Resting Monsters, a second use in the round, two sources at once, the edge of the range, someone immune, and the same effect from two users. Work out the result from the text before you run it.

- Every clause accounted for, and your tests pass: `"status": "audited"`, `"auditedBy"`, and `"auditedHash"` (the hash in your pack).
- A mistake in the batch's own files: correct it there, keep the test that shows it, and set the row to `"tested"` with a note that begins "Corrected by the auditor:". You may not audit your own correction. The next auditor does.
- A mistake in the engine: leave the failing test, set the row to `"implemented"` with a note, and report it with the example.
- Never change what an existing test expects, unless the manuscript proves it wrong. Then quote the line beside it.

Finding nothing in 30 entries is unusual: look again before you say so.

## The test kit

`tests/kit.ts` builds small boards and scripts dice. The short form:

```ts
import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table } from '../kit.ts';
beforeAll(async () => { await ready('<batch>'); });
const t = table({ rows: ['.AB..W..'], who: {
  A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }], cls: 'cls.fighter', lvl: 3, talents: ['tal.fighter.x'] } }, // STR, DEX, INT, CHA
  B: { hero: 'hero.basic.ironscar', side: 1 }, W: { m: 'mon.dire-wolf' } } });
t.start('A');                              // A's activation
t.dice([10, 7], [6, 2, 'armour']);         // die, face, and a word of the reason; every later roll must be in the script
t.say('react.dodge', 'yes');               // answers to other questions, used when they fit; otherwise they are declined
t.act('attack:0', 'W');                    // the button, then targets, squares [x, y], or { opts: [...] }
expect(t.no('attack:0', 'W')).toMatch(/AP/); // why it is illegal, or null
t.move(3, 0).end().round();                // move, end the activation, end the round
expect(t.u('W').hp).toBe(9); expect(t.evs('damage')).toHaveLength(1); expect(t.left).toBe(0);
t.set((s) => { s.units[0].hp = 1; }); t.run((g) => addCond(g, t.id('A'), 'prone', {}));
```

The pack ends with the kit's full list of methods.
