# Contracts

How the parts of the game fit together. The types are in `src/engine/types.ts` and `src/data/gen.ts`; this file says what they mean. Only the lead changes a contract. If you need one changed, say so in your report and work around it.

Line numbers are lines of `source/Heraldry_RC529.md`.

## 1. Modules

| Path | Holds | May import |
|---|---|---|
| `src/engine/` | State, frames, dice, geometry, attacks, Reactions, casting, conditions, ops, legality, views | `src/data`, `src/gen` |
| `src/monsters/` | The printed AI script, its traces, and the Threat view's data | engine |
| `src/scenarios/*.scn.ts` | One file for each scenario: map needs, setup, special rules, trackers, victory | engine, setup |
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

| op | Purpose |
|---|---|
| `battle` | Round loop: `round.init`, `phase.party`, `phase.monster`, `round.end` |
| `phase.party` | Alternation, passing, summons that act at once, Relentless Assault queue |
| `phase.monster` | Wake check, groups ascending, members by Random Determination, insertions |
| `activation` | start effects, `act` loop, end effects, expiry, marking |
| `mon.act` | One Monster's AI script (in `src/monsters`) |
| `move` | A verified path, square by square, with interruptions |
| `forced` | Push, Pull, Slide, Collision, edges |
| `attack` | 5.2 from declaration to the last rider |
| `cast` | 8.2 from declaration to backlash |
| `window` | One Reaction window for one Source |
| `dmg` | Mitigation and application of a built damage roll to one combatant |
| `check` | One d20 Check with its Reactions and Luck |
| `luck` | Offer Luck on a roll in 2.10 order |
| `zero` | "Would be reduced to 0 HP", then 5.8 |
| `prog` | Runs an op list. `v.p` is the program path, `v.pc` the counter, `v.c` the context |
| `trig` | Orders and runs the triggers that one hook collected (3.6) |
| `react` | One declared Reaction resolving |
| `custom` | A named handler |

## 4. Questions and decisions

- `Ask` names the side, the point, the combatant, a title, and either a full `options` list or a `domain` (`act`, `path`, or `sel`) that `legal.ts` can enumerate and check.
- `legal.actions(s, u)` lists every action button with `no` set to a plain reason when it is unavailable. `legal.moves(s, u, mode)` gives reachable squares with costs and what each path provokes. `legal.targets(s, u, spec, chosen)` lists legal choices for one `TargetSpec`. `legal.check(s, ask, decision)` returns `null` or the reason that a decision is illegal. The interface, the bots, the rival, and `step` all use these, and nothing else decides legality.
- `step` throws `IllegalDecision` with the reason, and leaves the given state untouched.
- Optional printed effects ("you may") ask with point `pick`. Monsters never ask: they use the ability whenever its conditions are met (7621), and `rd` chooses.
- Decision points with one legal option are taken automatically, except `act`, `react`, and `luck`.

## 5. Sources and Reaction windows

A **Source** (`Src`) is one attack, Power, ability, hazard, or other effect while it resolves. All "per source" limits live in it. Frames hold its id; `g.src(id)` finds it. It is removed when its frame ends, after unspent commitments are released.

Windows, in order, for one Source:

1. **`redirect`**: only Reactions that change the target. Legality is checked again after each.
2. **`declare`** (attacks and damaging effects) or **`resolve`** (Powers, after the Casting Check): everyone else, in 3.6 order. Each side is asked for one Reaction at a time until it declines. Every legal Reaction of every combatant on that side is in the one list, so a single prompt covers a party.
3. A Power has **`cast`** before its Casting Check.

Rules the window enforces:

- One Reaction per combatant per Source (`reacted`), and one protective Reaction per affected combatant (`protectedUnits`). A Reaction by the source's controller that changes only their own roll protects nobody.
- Costs are paid at once, or held (`apHeld`, `nrgHeld`) when `commit` is set. Held AP cannot be spent, can still be lost by force, and does not count as spent until the trigger comes. If a forced loss leaves too little, the commitment fails and is released.
- `Block`, `Dodge`, and `Parry` are recorded in `rx` and resolve at the defence step. A `Dodge` against a source with no damage dice resolves when declared.
- A Reaction that is a Power (`power`) pushes a `cast` frame, with its own `cast` window. A Reaction that grants an attack pushes an `attack` frame with `viaReaction`, with its own windows.
- After a window closes, a target that has moved or changed is verified again (4.6).

An op that damages someone when its Source has not opened a window opens one first (4.5, "If the source has no declaration step"). Triggers that add to an attack or Power share its Source and open nothing.

**Checks.** `check` opens a `check` window for Reactions to a failed Check or a natural 20 (Iron Discipline, Foresight), then offers Luck. If the Check follows from a damage roll, those Reactions had to be committed in the `declare` window (1433, 1437), and only committed ones are used.

## 6. Expressions

Specs use small expressions, compiled once. An unknown name fails the build.

- **Roles:** `self` (holder or user), `tgt` (combatant affected now), `by` (user of the current Source), `own` (creator of this ongoing effect), `it` (current item of `each`), `$name` (saved by `as`).
- **Members of a combatant:** `hp maxHp thp ap nrg luck lvl wounds STR DEX INT SPI sz spd`, `hero hireling summon companion monster boss npc living undead construct fiend fey beast celestial`, any condition name, `engaged hiddenOrInvisible acting acted awake carrying shield metal light bloodied`, and `tag('x')`.
- **The Source:** `atk.melee atk.ranged atk.thrown atk.weapon atk.power atk.spell atk.area atk.harmful atk.damaging atk.type atk.tier atk.trad atk.crit atk.nth atk.reflex atk.unarmed atk.total atk.dealt atk.base atk.light`.
- **Functions:** `dist(a,b) adj(a,b) los(a,b) cover(a,b) higher(a,b) ally(a,b) enemy(a,b) same(a,b) has(a,'rule') cond(a,'name') count('enemies',a,3) min max floor half ceil round v('name') first('round','key') climate('mire') dark(a) terrain(a,'natural')`.
- **Constants:** `apl size round`.
- Arithmetic rounds down after every division (2.6).
- **Dice:** `2d8 + INT`, `(self.lvl)d6 + 2`. `STR DEX INT SPI LVL APL` alone mean the user's.

## 7. Effect specs

One file for each batch: `data/effects/<batch>.ts` exports an `EffectFile`. Data only: no functions, no imports except types.

- `rules[id]` is a `RuleSpec`: `mods` (answers to `QKey` questions), `on` (triggers), `acts` (buttons), `reacts`, and `aura`. Talents, traits, qualities, items, conditions, injuries, Monster abilities, weather, and ongoing effects are all the same shape.
- `powers[id]` is a `PowerSpec`. Costs, range, and tier come from the generated data. The spec holds targeting, ops, Critical Cast group, and Empower.
- `uses[id]` is an `ActSpec` for something used from the action bar.
- `npm run specs` checks every file: unknown keys, unknown ids, expressions that do not compile, unknown custom names, and **numbers**: every number and die in a spec must appear in the entry's text, unless `numbers` gives a reason.
- If a rule does not fit, use `{op: 'custom', fn}` or `custom` on the rule, and write the handler in `<batch>.custom.ts`. Do not stretch a key.

**Ops inherit the Source** of the program that runs them. `to` and `who` accept a role, `t0` and `t1` (choices of the first and second `TargetSpec`), `area` (everyone affected by the area), `$name`, or a query such as `enemies(self, 3)`.

**Mods.** `query(s, key, unit, ctx)` collects every matching mod from the unit's rules, auras that reach it, zones it stands in, and global rules. Numbers add. Flags are true if any mod says so. `speedMax`, `sight`, and `reach` take the lowest or highest as the rules say. Advantage and Disadvantage are flags, and cancel in the roll. Same-named ongoing effects count once (500). `stack: 'item'` bonuses obey 7.4.

**Hooks.** A trigger runs for the holder's own event unless `who` says otherwise. When several fire together, `trig` orders them by 3.6: a player orders their own, Monsters use Random Determination, and identical outcomes are not asked about.

## 8. Custom handlers

```ts
// data/effects/<batch>.custom.ts
import type { CustomFile } from '../../src/engine/custom.ts';
export default {
  ops: { wallOfIce(g, f) { /* a frame handler with steps */ } },
  fns: { outnumbered: (c) => c.count('enemies', c.self, 1) >= 3 },
} satisfies CustomFile;
```

A custom op is an ordinary frame: `f.step`, `f.v.a` (arguments), `f.v.c` (context: `self`, `tgt`, `src`, `sel`, saved names). It calls the same helpers as the engine and finishes with `g.pop()`.

## 9. Randomness

- `g.roll(sides, why, ctx)` uses the dice stream and logs a `roll` event. `g.rd(options, why)` is Random Determination (2.6.3): it uses its own stream, rolls the smallest listed die, and logs `rd`. Setup uses `setup`. Nothing else is random.
- A d3 is `roll(3)` and a d2 is `roll(2)`; the log shows them as printed.
- A scripted game supplies `opts.script`. Each roll must match the next entry's die, and its reason must contain `why`. A missing, extra, or wrong roll throws.

## 10. Events

Every change emits an event with everything the interface needs: before and after values, dice, modifiers with their names, the rule (`ent`), and the Source (`src`). `log.ts` turns events into sentences in the style of 16403. The interface never computes a rule.

## 11. Views

`viewFor(s, side)` returns a state with the random streams zeroed, `opts.seed` and `script` removed, secrets of other sides replaced by `null`, and standing orders and styles removed. `filterEvents(evs, side)` does the same for events. `sampleState(view, aiSeed)` gives fresh streams and plausible secrets.

## 12. Scenarios

`src/scenarios/<climate>-<n>.scn.ts` exports a `ScenarioDef` (see `src/scenarios/types.ts`): `build` (map elements and constraints beyond the parsed spec), `setup` (objects, Monsters, roles, choices), `rules` (RuleSpecs for special rules, interactions, and scenario Monsters), `check` (victory, called at End of Round step 4 and after each event a scenario names), `progress` (tracker lines for the interface), and `value` (what a position is worth to a side, for the rival).

## 13. Ledger and tests

- `data/ledger/entries.json` is generated. `data/ledger/status/<batch>.json` is written by the batch's author, then by its auditor.
- Every entry has at least one test, named `<id> (<line>): ...`. `tests/kit.ts` builds small boards and units, scripts dice, and drives decisions.

## 14. Hard cases, frame by frame

`A > B` means that A pushed B. `W(x)` is a `window` frame with window `x`.

**Conviction (2658).** `attack` step 1 `> W(declare)`. The attacker's list offers Conviction: `on: 'declare'`, `if: by is self`, `commit: 'baseOne'`, `protects: 'none'`. Declaring holds 1 AP (`apHeld`) and adds `{k: 'commit'}` to `rx`. Step 2 rolls the base pool and drops the Advantage or Disadvantage die. A retained 1 with a live commitment spends the AP, rerolls that die once, and marks it done, all before Total Miss and Critical Hit are read. Luck later rebuilds the pool: a Conviction already used stays used (1437); one still held can now trigger. When the Source ends, a held Conviction emits `react.release`, and the AP is free again. If the attacker lost the AP by force meanwhile, it is released without effect.

**Intercessor (2665).** `attack > W(redirect)`. For each target, combatants with Intercessor within 2" of it, not already targets, who see the source and are legal targets themselves, are listed. Declaring pays 1 AP, marks the Intercessor in `reacted`, marks the old target in `protectedUnits`, replaces it in `tg` and `aff`, and sets `pool[self] = 2`. The attack is verified again against the new target. `W(declare)` follows: the Intercessor cannot react again, and nobody else can protect them, because the reduction is their one protective Reaction. Area sources never offer it (`atk.area` is false in its `if`).

**No Escape (2765).** `move` in Shift mode, step 0: the path is verified and declared, and cannot be withdrawn once a Reaction is declared (2.6.1). Step 1 `> W(shift)` for enemies whose melee distance the path would leave. The Reaction resolves at once: `react > attack {viaReaction, dis, noAbility, noChain}`, a new Source with its own windows. Back in `move`, the mover must still be able to Shift (not Knocked Out, Immobilized, Stunned, or moved) and the path must still be legal. If so, step 2 walks it. If not, `move.stop`, and the AP stays spent.

**Cleave (3583).** `attack` step 6, after damage: if a target this attack damaged is now at 0 HP and the weapon has Cleave, collect other legal enemies within the attack's melee distance. If there are any, ask `units` (0 or 1). A choice pushes a new `attack` frame with `free: true` and the same weapon, marked `cleave`. A `free` attack without that mark brings no Cleave (3405), and one that a rule grants for AP is only `granted`. It is an attack, so it counts in the Multiple Attacks chain and suffers its Disadvantage. The new frame has the same step 6, so Cleave can chain without limit and without JavaScript recursion.

**Light pair (3590).** One `attack` frame with `w` and `w2`, one Source, one target. Both must be legal. In `W(declare)`, a Reaction is offered if it is legal against either weapon. Step 2 builds two full rolls, `v.roll[0]` and `v.roll[1]`, each with its own dice, modifiers, Total Miss, and Critical Hit. Luck is offered once and rebuilds both. Then the attacker is asked `pick` for the weapon to keep. The Source takes that weapon's type, traits, qualities, and coating. At step 4 a declared Reaction that is not legal against the kept weapon fails without refund. Loss of a Thrown weapon is read from each weapon's own dice before the choice (3611).

**Sweep (3595).** `attack` with `sweep: true`. `tg` is every enemy in the weapon's melee distance. One Source and one `W(declare)`: every target may Block, Dodge, or Parry as though targeted alone, and `protectedUnits` works per target. One base die is rolled with Disadvantage. Extra base dice are ignored. A modifier that needs a particular target applies to the shared roll only if it holds for every target (ruling R-16). Advantage cancels the Disadvantage under the same condition. Luck is offered to the attacker, then to every affected Hero, in 2.10 order. Steps 4 and 5 run `dmg` for each target in 3.6 order. The chain counter goes up by one.

**Poison delivery (4316).** The weapon's `coat` is a RuleSpec path. With several targets, `coatOn` was chosen at declaration. In `dmg`, after mitigation and type modifiers, the running total is known but not applied. If it is at least 1 and this target is the coated one: consume the coat, roll its extra damage, subtract what is left of `pool[tgt]` (flat reduction that has not been used), apply Immune, Resistant, and Vulnerable to poison, and add it. HP drops once. Then `prog` runs the poison's other effects with the same Source, so no window opens. An Immune target ignores all of it, but the coat is still consumed, because at least 1 damage remained.

**Counterspell (3028).** `cast` step 2, after costs and legality, `> W(cast)`. Listed for visible enemies within 18" whose best Arcane tier covers the Power's tier, with `perSrc: 1` by name. Declaring pays 1 AP and 1 NRG and resolves at once: `react > check(INT)`. That Check has its own `check` window and Luck. A pass sets `cancelled`. `cast` step 3 sees it, emits the result, and ends: no Casting Check, costs spent. A failed Counterspell uses up the only one allowed against this Power.

**Searing Blood (3157).** `cast` (a Sorcery) fails its Casting Check. Step 5 applies Blood Price with a `loss` of HP, then `> W(blood)` for the caster only. Declaring pays 1 AP. `react` asks for one known Tier 0 or Tier 1 Sorcery and its targets (`domain: 'sel'`), then `> cast {ap: 0, tag: 'searing'}`. That cast pays NRG and rolls normally. Its damage rolls get `+3` through a rule attached to the new Source. Blood Price inside it carries the same tag, and the `if` of the Reaction, `!atk.tag('searing')`, refuses it. The outer Sorcery then goes on and resolves. If the loss Knocks the caster Out, no Reaction is possible, and the outer Sorcery still resolves.

**Spellbreak (5716).** In `W(cast)` of Power A, a Reaction whose `power` is Spellbreak. Declaring pushes `cast` B: its costs, the metal rule, its own `W(cast)`, in which A's side may Counterspell B, and its own Casting Check. If B succeeds, its `effect: {k: 'cancel'}` sets `cancelled` on A. Each level is one frame, so nesting has no limit. B's caster is in A's `reacted`. A caster who counters B is reacting to B, not to A.

**Blink (5729).** In `W(declare)` of an attack. It is a Power, so `react > cast`. On success its program teleports the caster (`t0`, a square within 4" and in LOS). `W` closes, and `attack` verifies each target again: range, melee band, LOS, and visibility from the attacker's place. An illegal target is dropped, and with none left the attack fails, its AP spent (4.6). The Reaction resolves at once, so it needs no `rx` record. If the caster is still a legal target, the attack goes on against them.

**Foresight (5843).** `check` step 2, after the d20: if the roller failed, the roller's Foresight is legal. If a natural 20 came from an enemy's Casting Check or a Check that targets the Hero, that Hero's is. `> W(check)`, `react > cast(Foresight)`: a Casting Check inside a Check, which can itself fail and be answered. On success the outer `check` rerolls once and the second result stands. Then Luck is offered on that result (a separate permission, 2.10). For a Check caused by a damage roll, Foresight had to be committed earlier, and `check` only looks for that commitment.

**Arcane Gate (5870).** The program makes one zone with two cells and a rule whose `acts` hold `{id: 'gate', cost: {ap: 0}, limit: 'act'}`. `legal.actions` also lists the `acts` of zones that the active combatant is adjacent to. The target is a square next to the other gate. It is placement, so it costs no movement and provokes nothing. The per-activation ledger is kept for each combatant. Monsters do not use it: their script names no such step, and a Gate is not a movement mode (ruling R-31).

**Time Fracture (6656).** Program: if the target is a Boss, the Boss substitute. Otherwise `check(INT)` for the target (a Monster fails without rolling). On a failure: if `tgt.acting`, `endAct`; else if they still have an activation this round, mark them as having activated (`skip`). Else nothing. `endAct` sets a flag that the target's `activation` frame reads as soon as control returns to it, skips the rest of its actions, and still runs its end-of-activation effects, because only 0 HP cancels those (1776). For a Monster, `mon.act` reads the same flag.

**Storm Shelter (7078).** In `W(declare)` or `W(resolve)` of a damaging area. A Reaction Power with a `point` target within 12". On success, `effect: {k: 'reduce', roll: '2d8 + SPI', for: 'area'}` finds every ally in `aff` within 6" of the point whose protective Reaction is unused, marks each in `protectedUnits`, and records one `reduce` entry. The dice are rolled once at the first mitigation, and each ally gets a pool of that size, spent across all parts of the Source.

**Banish the Profane (6279).** Boss: substitute. Otherwise `remove {how: 'banished', until: 'roundEnd'}`: `at = 'banished'`, `fromSq` kept, conditions, rules, and zones on them kept, carried combatants stay with them. They are skipped by targeting, groups, Engagement, and auras. End of Round step 1 effects do not reach them. Step 2 ends the effect: return to `fromSq`, or the nearest legal space, `rd` on ties. If their group acts later this round, they are not on the board, so they do not activate. If the caster's side acts after the Monster Phase, this costs them nothing.

**Command the Moment (7519).** The program runs `extraAct`, which pushes a second `activation` frame inside the caster's. `s.active` moves to the target and comes back on `pop`. Every per-activation ledger belongs to a unit, not to the phase, so the caster's own chain and limits are untouched. The target gets a new activation (`acts + 1`), spends only AP it has, runs its start and end effects again, and is then marked as having activated. A Knocked Out target is illegal. If the target's activation triggers Relentless Assault, the queue waits until the caster's activation and everything it caused have ended (10171).

**Relentless Assault (10169).** `battle` keeps `scen.$boss = {queue, done}`. When a hostile Hero's `activation` ends, the Hero is added to `done` and `queue`. When a Reaction leaves a Hero who has neither activated nor triggered at 0 AP, the same happens in `payReaction`. `phase.party` (or `phase.monster`) drains the queue between activations: after end effects, summons that act at once, and granted activations, `> mon.act {boss: true}` for each entry in order. `bossActs` counts activations: the first of a round runs start abilities and AI Steps, later ones start at step 2 of the script. The cap is the number of starting hostile Heroes. If a rule stops the Boss from activating, the entry is dropped. A Hero Knocked Out during their own activation still triggers it (ruling R-05).

**Swallow Whole (7766).** After the listed attack damages a target, the rider program runs `remove {how: 'swallowed'}`: drop carried objectives, `at = 'swallowed'`, `by` the Monster. `query` treats the state as Immobilized, Blinded, and unable to do anything but spend AP on the escape action, which `legal.actions` lists as its only button besides ending the activation. A swallowed Hero with AP is eligible to activate. End of Round step 1 runs the listed damage as its own Source, with no Dodge. In `zero` for the Monster, before removal, every combatant with `by` equal to it is placed Prone in the nearest legal space. The same function serves an escape, a removal, and the end of the adventure.

**Wall of Ice (9316).** `mon.act` step 1 rolls the d6 gate and logs it. Valid only if not Engaged and a legal placement exists. The custom op lists each straight run of 6 squares (orthogonal or diagonal) with an end adjacent to the Fiend, all enterable and unoccupied. An enemy is separated if the line between centres crosses the run. Most separated wins, then `rd`. It adds a `TerrainPatch` (Blocking, 3" high) tied to a zone that ends at `roundEnd`, and `terrKey` changes, so LOS and path caches are rebuilt. The step says that the activation continues, so the script goes to step 2.

**The Sandwyrm's Lair (14017).** The Sandwyrm starts `at = 'burrowed'` with `awake` true. `phase.monster` includes burrowed members. The scenario's rule has `mon.act` ask it first (`before` hook): (a) first activation: the loser of the Setup Roll-off chooses a square in the Shifting Sands for a 3×3 footprint (in PvE, `rd`, 10.5.5), nearest legal placement, then a normal activation; (b) burrowed later: move the Burrow marker up to its Speed toward the Primary Target; if it ends adjacent, or the Sandwyrm was damaged while burrowed, emerge and act normally; otherwise emerge at the end of this activation. (c) After attacking, if Recharge is ready and it is not Immobilized or Stunned: remove it, place the marker. The marker is an `Obj` with `proxy: uid`: `legal.targets` offers it as the Sandwyrm with Cover, and every Source against it is applied to that unit. Swallowing at 0 HP: `zero` runs the Injuries Roll with -2 first. A survivor is then removed as swallowed, still Knocked Out or at the HP the table gave. At the end of the adventure survivors are placed at the Sandwyrm or the marker before the result is worked out.

**The Cursed Colossus of the Waste (14079).** While inert it is terrain and a target: a `Feature` with levels 1, 2, and 3 (Blocking, climbable), and a unit `at = 'in'`, `x.inert`, that is in no group, is never Engaged, and fails any Check. Attacks on it use its AV, and total damage counts toward 15. The first pickup of the Heartstone or the 15th damage pushes the custom op `animate` as soon as the current Source has finished: everyone on it is placed at the nearest legal ground space and `fall`s from their height; the terrain patch clears its cells; its 3×3 footprint is placed at the old centre or the nearest legal space; it joins group 90 as Awake and hostile to all. The Rune is an `Obj` carried by the unit at a fixed offset. The rule `defAv = 0` applies when `dist(by, rune) <= 1 || higher(by, self)`. While animated, `climb` onto its squares is legal only if it is Prone, Immobilized, or Stunned. Before it acts or moves, and before it is removed, the same clearing function drops riders and any Heartstone still inside.

## 15. Budgets the engine must keep

Measured by `npm run bench` and recorded in `docs/evidence/`. A slower result is a bug.

| Measure | Budget |
|---|---:|
| `cloneState`, 32 combatants, mid-battle | 60 µs |
| One simple action (Move or attack), no prompt | 0.3 ms |
| One full Monster activation | 1 ms |
| A whole PvE battle by the scripted bot | 1 s |
