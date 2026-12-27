# Contracts

How the parts of the game fit together. The types are in `src/engine/types.ts` and `src/data/gen.ts`; this file says what they mean. Only the lead and the engine authors change a contract. Whoever writes content needs `docs/EFFECTS.md` (rules) or `docs/SCENARIOS.md` (adventures), and not this file.

Line numbers are lines of `source/Heraldry_RC529.md`.

## 1. Modules

| Path | Holds | May import |
|---|---|---|
| `src/engine/` | State, frames, dice, geometry, attacks, Reactions, casting, conditions, ops, legality, views | `src/data`, `src/gen` |
| `src/monsters/` | The printed AI script, its traces, and the Threat view's data | engine |
| `src/scenarios/` | The adventure layer (setup, objects, arrivals, clocks, treasure, the judge), and one `<batch>.scn.ts` for each batch of scenarios, Secondary Objectives, and Weather | engine, setup |
| `src/setup/` | Preparation sequence, map generator, party builder, random groups | engine, scenarios |
| `src/campaign/` | The campaign state machine | engine (as a black box), setup |
| `src/rival/` | Bots and the rival AI | engine, monsters |
| `src/ui/`, `src/board/`, `src/audio/` | Views of events and state | everything above, never the reverse |
| `src/worker/` | Classic worker that runs the rival | rival |
| `data/generated/` | Parsed data. Never edited by hand | |
| `data/effects/<batch>.ts` | Effect specs for a batch of ledger entries (data only) | `types.ts` (types only) |
| `data/effects/<batch>.custom.ts` | Named handlers for the rules in that batch that do not fit the vocabulary | engine |

`tools/genindex.ts` finds effect, custom, and scenario files by name. There is no registry to edit.

## 2. State

- State is plain data: numbers, strings, booleans, arrays, and objects. No classes, closures, promises, Maps, or cycles. `map` is immutable and shared by reference; everything else is copied by `cloneState`.
- Content is never stored in the state. A rule, program, or ability is named by a **path string** such as `tal.fighter.no-escape`, `pow.arcane.arcane-gate#do.0.rule`, or `mon.dire-wolf.takedown#on.0.do`. `content.rule(path)`, `content.prog(path)`, and similar lookups resolve paths. Saves therefore stay small, and a save opens in a later build.
- Units are never deleted. `at` says where they are; `units[uid]` is always valid.
- Distances are integers in half inches (`Half`). Specs write inches; the engine converts.
- `nextId` gives ids to rules, zones, sources, and patches.
- **Caches.** `query.ts` keeps an index of the rules in play for each state, and `space.ts` one of positions. Neither is saved or copied. After any change of rules, items, zones, conditions, or who is in play: `touch(s)`. After any change of a square, Size, Prone, or Hidden: `moved(s)`. A handler that writes to the state directly and forgets this shows old answers until the next step.

## 3. Frames and the loop

`step(state, decision)` copies the state, applies the decision, and runs until the next question or the end:

```
while (!s.ask && !s.over) OPS[top.op](g, top)
```

- A frame is `{op, step, v}`. A handler does one step's work, then advances `step`, pushes a child with `g.push(op, v)`, asks with `g.ask(...)`, or finishes with `g.pop(result)`.
- A child's result is written to the parent's `v.$` before the parent runs again. An answer to a question is written to `v.$` too, as the chosen option ids or the action.
- A handler must be re-entrant from `(state, frame)` alone. Everything it needs later goes in `v`.
- Never recurse in JavaScript through something that can ask a question. Push a frame.

### Frame list

The main ones. `defOps` in `src/engine/`, `src/monsters/`, and `src/scenarios/` defines them all, and `x:<name>` is a custom op.

| op | Purpose |
|---|---|
| `adventure`, `initiative`, `battle` | Setup of a scenario, Initiative, and the round loop |
| `phase.party`, `phase.monster` | Alternation, passing, summons that act at once, and Relentless Assault; the wake check, and Groups in order |
| `activation` | Start effects, the action loop, end effects, expiry, marking |
| `ai`, `strike` | One Monster's script, and its attacks (`src/monsters`) |
| `move`, `walk`, `forced`, `fall` | A verified path, square by square; movement that a rule grants; Push, Pull, and Slide; falls |
| `attack`, `cast` | 5.2 from declaration to the last rider, and 8.2 from declaration to backlash |
| `window`, `react` | One Reaction window for one Source, and one declared Reaction resolving |
| `dmg`, `lose`, `zero`, `injury` | Mitigation and application for one combatant, HP loss, "would be reduced to 0 HP", and the Injuries Roll |
| `check`, `luck` | One d20 Check with its Reactions, and the offer of Luck in 2.10 order |
| `prog` | Runs an op list: `v.c` is the context, and `v.ps` the open programs, each a path and a counter |
| `trig` | Orders and runs the triggers that one hook collected (3.6) |
| `interact`, `item`, `ability`, `summon` | What their names say |

## 4. Questions and decisions

- `Ask` names the side, the point, the combatant, a title, and either a full `options` list or a `domain` (`act`, `path`, or `sel`) that `legal.ts` can enumerate and check.
- `legal.actions(s, u)` lists every action button with `no` set to a plain reason when it is unavailable. `legal.moves(s, u, mode)` gives reachable squares with costs and what each path provokes. `legal.targets(s, u, spec, chosen)` lists legal choices for one `TargetSpec`. `legal.check(s, ask, decision)` returns `null` or the reason that a decision is illegal. The interface, the bots, the rival, and `step` all use these, and nothing else decides legality.
- `step` throws `IllegalDecision` with the reason, and leaves the given state untouched.
- Optional printed effects ("you may") ask with point `pick`. Monsters never ask: they use the ability whenever its conditions are met (7621), and `rd` chooses.
- Decision points with one legal option are taken automatically, except `act`, `react`, and `luck`.

## 5. Sources and Reaction windows

A **Source** (`Src`) is one attack, Power, ability, hazard, or other effect while it resolves. All "per source" limits live in it. Frames hold its id; `g.src(id)` finds it. It is removed when its frame ends, after unspent commitments are released.

Windows, in order, for one Source:

1. **`cast`**, for a Power, before its Casting Check, and **`use`** for a Special Ability.
2. **`redirect`**: only Reactions that change the target. Legality is checked again after each. Then the hook `aimed`.
3. **`declare`** (attacks and damaging effects) or **`resolve`** (Powers, after the Casting Check): everyone else, in 3.6 order. Each side is asked for one Reaction at a time until it declines. Every legal Reaction of every combatant on that side is in the one list, so a single prompt covers a party.

Movement, HP loss, falls, Blood Price, Checks, and activations have windows of their own (`docs/EFFECTS.md`, section 10).

Rules the window enforces:

- One Reaction per combatant per Source (`reacted`), and one protective Reaction per affected combatant (`protectedUnits`). A Reaction by the source's controller that changes only their own roll protects nobody.
- Costs are paid at once, or held (`apHeld`, `nrgHeld`) when `commit` is set. Held AP cannot be spent, can still be lost by force, and does not count as spent until the trigger comes. If a forced loss leaves too little, the commitment fails and is released.
- `Block`, `Dodge`, and `Parry` are recorded in `rx` and resolve at the defence step. A `Dodge` against a source with no damage dice resolves when declared.
- A Reaction that is a Power (`power`) pushes a `cast` frame, with its own `cast` window. A Reaction that grants an attack pushes an `attack` frame with `viaReaction`, with its own windows.
- After a window closes, a target that has moved or changed is verified again (4.6).

An op that damages someone when its Source has not opened a window opens one first (4.5, "If the source has no declaration step"). Triggers that add to an attack or Power share its Source and open nothing.

**Checks.** `check` opens a `check` window for Reactions to a failed Check or a natural 20 (Iron Discipline, Foresight), then offers Luck. If the Check follows from a damage roll, those Reactions had to be committed in the `declare` window (1433, 1437), and only committed ones are used.

## 6. Expressions

`expr.ts` compiles them once, and an unknown name fails the build. `VOC` holds the words, which the modules add where the facts are: members, `atk` facts, functions, constants, and places. `who.ts` reads the words for combatants and places. All of them are in `docs/EFFECTS.md`, sections 3 and 4.

## 7. Effect specs

`docs/EFFECTS.md` is the reference. For the engine:

- `Content.load` (`content.ts`) compiles every spec, names each part by its path, and refuses what it does not know. Its lists (`HOOKS`, `WINDOWS`, `HOWS`, `RULE_TAGS`, `NAMED`, ...) have to follow `types.ts`: a new word gets its type, its check there, and one line in `docs/EFFECTS.md`. `tests/unit/voc-close.test.ts` compares the three.
- `node tools/checkspecs.ts` checks effect and scenario files: keys, ids, custom names, and **numbers**.
- **Ops inherit the Source** of the program that runs them.
- **Mods.** `mods(s, key, unit, ctx)` collects every matching mod from the unit's rules, items, Auras that reach it, zones, objects, and rules of the battle. `sum`, `flag`, `best`, and `named` read them. `asks(s, key)` says at once that no rule in play has a key: ask it first on a hot path. Same-named effects count once (500), and `stack: 'item'` bonuses obey 7.4.
- **Limits.** What a mod or trigger has used is counted by `spend`, on the Source or on its holder, after it had its effect.
- **Hooks.** When several triggers fire together, `trig` orders them by 3.6: a player orders their own, Monsters use Random Determination, and identical outcomes are not asked about.

## 8. Custom handlers

```ts
// data/effects/<batch>.custom.ts
import type { CustomFile } from '../../src/engine/custom.ts';
export default {
  ops: { wallOfIce(g, f) { /* a frame handler with steps */ } },
  fns: { onTop: (c, a) => (c.s.units[a].z >= 6 ? 1 : 0) },
} satisfies CustomFile;
```

A custom op is an ordinary frame: `f.step`, `f.v.a` (arguments), `f.v.c` (context: `self`, `tgt`, `by`, `own`, `src`, `names`). It calls the same helpers as the engine and finishes with `g.pop()`.

## 9. Randomness

- `g.roll(sides, why, ctx)` uses the dice stream and logs a `roll` event. `g.rd(options, why)` is Random Determination (2.6.3): it uses its own stream, rolls the smallest listed die, and logs `rd`. Setup uses `setup`. Nothing else is random.
- A d3 is `roll(3)` and a d2 is `roll(2)`; the log shows them as printed.
- A scripted game supplies `opts.script`. Each roll must match the next entry's die, and its reason must contain `why`. A missing, extra, or wrong roll throws.

## 10. Events

Every change emits an event with everything the interface needs: before and after values, dice, modifiers with their names, the rule (`ent`), and the Source (`src`). `log.ts` turns events into sentences in the style of 16403. The interface never computes a rule.

## 11. Views

`viewFor(s, side)` returns a state with the random streams zeroed, `opts.seed` and `script` removed, secrets of other sides replaced by `null`, and standing orders and styles removed. `filterEvents(evs, side)` does the same for events. `sampleState(view, aiSeed)` gives fresh streams and plausible secrets.

## 12. Scenarios

`src/scenarios/<batch>.scn.ts` exports a `ScenarioFile`: definitions (`ScenarioDef`, `SecondaryDef`, `WeatherDef`), and their rules under `specs`, which `loadScenarios` hands to the engine's own loader. `docs/SCENARIOS.md` is the reference.

## 13. Ledger and tests

- `data/ledger/entries.json` is generated. `data/ledger/status/<batch>.json` is written by the batch's author, then by its auditor.
- Every entry has at least one test, named `<id> (<line>): ...`. `tests/kit.ts` builds small boards and units, scripts dice, and drives decisions.

## 14. Hard cases

What makes each one hard, and which part of the engine settles it.

- **Conviction (2658).** A commitment: declared in `declare`, 1 AP held, and paid when a retained base die shows 1 (`baseOne`), before Total Miss and Critical Hit are read. Luck rebuilds the pool: a Conviction already used stays used (1437), and one still held can now trigger.
- **Intercessor (2665).** `redirect` puts the Intercessor into `tg` and `aff`, marks both in the ledgers of the Source, and verifies the attack again. Nobody else can protect them afterwards. Areas never offer it.
- **No Escape (2765).** The path is declared and cannot be withdrawn (2.6.1). The window `shift` comes before the first step, and its attack is a Source of its own. Then the mover must still be able to Shift along a legal path, or the AP is lost.
- **Cleave (3583).** A new `attack` frame with `free: true`, marked `cleave`, for each link, so that it chains without recursion. Another `free` attack brings no Cleave (3405). Each link counts for Multiple Attacks.
- **Light pair (3590).** One frame, one Source, and two full rolls. Luck is offered once and rebuilds both. The attacker then keeps one weapon, and a declared Reaction that is not legal against it fails without refund. Loss of a Thrown weapon is read from each weapon's own dice (3611).
- **Sweep (3595).** One Source and one base die with Disadvantage. Every target reacts as though targeted alone, and a modifier that needs a particular target applies only if it holds for all (R-16).
- **Poison delivery (4316).** In `dmg`, after mitigation: if at least 1 damage remains for the coated target, the coat is consumed and its damage added, less what is left of a flat reduction. HP drops once, and the other effects run with the same Source, without a window. An Immune target ignores all of it.
- **Counterspell (3028), Spellbreak (5716).** `cancel` in the window `cast`. Each Power that answers a Power is a frame with a `cast` window of its own, so nesting has no limit. Whoever counters the counter reacts to that, and not to the first Power.
- **Searing Blood (3157).** The window `blood`, for the caster alone, and the op `cast` with a `tag`, which its own Blood Price carries, so that the Reaction refuses itself. The outer Sorcery then resolves, also when the caster is Knocked Out.
- **Blink (5729).** A Power in `declare`. Afterwards `attack` verifies each target from the attacker's place: range, melee band, LOS, and visibility. Without a legal target the attack fails, its AP spent (4.6).
- **Foresight (5843).** The window `check` inside a Check: one reroll, and the second result stands. Luck is offered on that result. For a Check caused by a damage roll it had to be committed earlier (1433).
- **Arcane Gate (5870).** One zone with two places, whose `acts` are buttons beside it. It is placement: no movement, and nothing is provoked. Monsters do not use it (R-31).
- **Time Fracture (6656).** `endAct` sets a flag that the target's `activation` reads when control returns to it. End effects still run, because only 0 HP cancels them (1776). `skip` is for who has not activated yet.
- **Storm Shelter (7078).** `reduce` with `for: 'area'`: rolled once, and each ally gets a pool of that size and uses their protective Reaction.
- **Banish the Profane (6279).** `remove` with `banished`: conditions, rules, and zones on them stay, and everything passes them by until they return to `fromSq`, or the nearest legal space.
- **Command the Moment (7519).** `extraAct` puts a second `activation` inside the caster's. Ledgers belong to units, so neither disturbs the other. Relentless Assault waits until all of it has ended (10171).
- **Relentless Assault (10169).** Heroes who end an activation, or whom a Reaction leaves at 0 AP, join a queue that the phase drains between activations. Only the first activation of a round runs start abilities and AI Steps. A Hero Knocked Out in their own activation still triggers it (R-05).
- **Swallow Whole (7766).** `remove` with `swallowed`, and a `rule` for as long. Whoever is inside can only spend AP on the escape. When the Monster falls, `zero` returns them Prone before it leaves the board.
- **Wall of Ice (9316).** An AI Step whose placement the vocabulary cannot judge, so the custom op `gelidWall` lists every legal straight run of 6 squares with one end adjacent to the Gelid Fiend. An enemy is separated when the run crosses every sight line that is clear now (R-33). It counts all enemy combatants, seen or not, takes the run that separates most, prefers among equals one that separates the Primary Target, and then asks `rd` (D-700). The wall is a `zone` of Blocking Terrain, 3" high, until `roundEnd`. Without a legal run nothing is placed, and the activation goes on.
- **The Sandwyrm's Lair (14017).** `burrowed` still activates: `remove` and `back` move it off and on, and its marker is an object. **The Cursed Colossus (14079).** `still` until it wakes: it is terrain that can be attacked, in no Group, and nobody's enemy.

## 15. Budgets the engine must keep

Measured by `node tools/bench.ts` on a quiet computer (`simpleUs`, `monsterUs`), and recorded in `docs/evidence/` with `--write`. A slower result is a bug.

| Measure | Budget |
|---|---:|
| `cloneState`, 32 combatants, mid-battle | 60 µs |
| One simple action (Move or attack), no prompt | 0.3 ms |
| One full Monster activation | 1 ms |
| A whole PvE battle by the scripted bot | 1 s |
