# Writing scenarios

For whoever writes a Core Scenario, a Secondary Objective, or a Weather result. The vocabulary of rules is in `docs/EFFECTS.md`; this file is about everything around it. Three finished models: `src/scenarios/scn-greenmark-1.scn.ts`, `sec-greenmark.scn.ts`, and `weather-1.scn.ts`, with `tests/scenario/scn-greenmark-1.test.ts`. Ten short definitions of other kinds are at the end of `tests/scenario/layer.test.ts`.

## 1. The file

`src/scenarios/<batch>.scn.ts` is found by itself. Its default export is a `ScenarioFile`:

```ts
import type { ScenarioFile } from './types.ts';
export default {
  batch: 'scn-greenmark-1',   // the file name
  source: '12021-12087',      // manuscript lines
  scenarios: [ /* section 2 */ ], secondaries: [ /* 5 */ ], weathers: [ /* 6 */ ],
  specs: { 'scn.greenmark-1.claiming-the-pelt': { /* a rule: docs/EFFECTS.md */ } },
  ops: {}, fns: {},           // handlers and functions that the vocabulary cannot say (EFFECTS.md 11)
  numbers: {},                // '<rule>': why a number in it is not in its text
} satisfies ScenarioFile;
```

- Rules are keyed by ledger id, helpers by `fx.<batch>.<name>`. A Monster's own abilities (`mon.great-forest-boar.trample`) attach themselves to it by their id, and its statistics and attacks come from `data/generated/`. The same holds for an NPC, whose rule has the id of its profile.
- Two rules with the same `name` on one combatant do not add up: only one counts. A rule that you grant needs a name of its own.
- Numbers come from the text. `coin` is 2 + (4 x APL), `apl` the Scenario APL (10.6.3), `size` the Party Size, `pve` is 1 in solo and cooperative play.
- Commands: `npx vitest run tests/scenario/<batch>.test.ts`, `node tools/checkspecs.ts <batch>`, `node tools/coverage.ts --batch <batch>`.

What the layer does without a word from you: Luck for the lower APL, rolls for Secondary Objectives and Weather, the Roll-off, zones, the number of random Groups and their cap (10.6.4), Guard Points (9.3), what each Hero holds before deployment in the teaching games (16172, 16640), deployment, Initiative, the Pressure Clock, the round limit, the outcome grades and banking (10.5.10, 10.5.11), the comparison of Coin Value, Withdrawal, dropped objectives, and the limits on reinforcements (11037, 14812).

Which Climate and Core Scenario, by choice or by 1d6 (10.1.1), is `chooseGround` in `src/scenarios/choose.ts`: a pure function that is given the die, for any screen to call.

## 2. A Core Scenario: `ScenarioDef`

| Field | What it says | Example |
|---|---|---|
| `id` | ledger id, and the map with that id | `'scn.greenmark-1'` |
| `rounds` | the last round | `8` |
| `rules` | rules for the whole adventure | `['scn.greenmark-1.claiming-the-pelt']` |
| `roles` | two roles, chosen in secret or by 1d2, and the one for solo play | `{ how: 'd2', names: ['Sealers', 'Openers'], pve: 'Sealers' }` |
| `deploy.zones`, `.word` | zones of the map, and their name in the question to the Roll-off winner | `{ zones: ['A', 'B'], word: 'long edge' }` |
| `deploy.by` | `'roles'`: the second zone is that of the second role. `'same'`: one zone for both | `by: 'same'` |
| `deploy.edges` | the winner chooses **any** edge of the board, before any terrain stands (17641). The chosen edge becomes zone `A` or `B`, with its exits | `edges: true` |
| `terrain` | what the parties place by hand in the printed order, for the variant `'by-hand'`: `ids` of the map's own pieces, `who: 'winner'` or `'turns'` (loser first), `what`, and `kinds`, `centre` (inches at most), `quarters`, `across` (17639). Without the variant the seed lays them | `[{ ids: ['q1', 'q2', 'q3', 'q4'], who: 'turns', what: 'a piece of cover', quarters: true }]` |
| `deploy.gap` | inches between opposing Heroes | `gap: 3` |
| `deploy.slot` | squares for the k-th Hero of a party | `slot: (s, side, k) => near(s, k)` |
| `exits` | squares from which this Hero may leave now, or **`null`** (not `[]`) when none is open | `(s, u) => s.map.zones.x` |
| `carryLoot` | Treasure must be carried out in competitive play too | `true` |
| `choices` | what the text leaves to one party before anything stands. Answer: `a.choice('exit')`, `s.scen.exit`, `scen('exit')` | `[{ key: 'exit', title: 'Which exit?', who: 'loser', options: (a) => [{ id: 'n', label: 'North' }] }]` |
| `placing` | marks that the parties place in turn. Default `spot`: what the printed distances allow | `[{ marks: ['c1', 'c2'], first: 'loser', what: 'a Chest' }]` |
| `objects` | things on the board (3) | `(a) => a.scaledMarks('s').map((at) => ({ at, kind: 'stone', name: 'Standing Stone', primary: true }))` |
| `groups` | the scenario's own Monster Groups (4) | `() => [{ name: 'Boar', awake: true, units: [{ m: 'mon.great-forest-boar', at: 'boar' }] }]` |
| `random` | one entry for each printed instruction (4) | `[{ at: 'g1' }, { at: 'g2', awake: true }]` |
| `finalGroups` | a printed number of random Groups in place of 10.6.4 | `0` |
| `names` | what a bestiary Monster is called here, where the objective speaks of one with the same name | `{ 'mon.mire-titan': 'Wandering Mire Titan' }` |
| `reserve` | Groups that come once later and keep room under the six | `1` |
| `minionSwarm` | the Minion Swarm keyword | `true` |
| `clock` | the Pressure Clock. Without one, 1d4 decides (14789) | `'clock.pursuit'` |
| `prepare` | anything else, once the markers stand and before the Monsters | `(a) => { a.s.scen.bell = a.shuffle(['c1', 'c2'])[0]; }` |
| `ready` | the same, after the parties have deployed. NPCs beside a party belong here | `(a) => { a.npc('mon.lost-child', 's1', { key: 'child' }); }` |
| `judge` | how it ends (7) | |
| `goals` | what the rival wants (8) | |

The map: `s.map.marks.<name>` (squares of one marker), `s.map.zones.<name>` (`A`, `B`, and `x` = every edge in most maps), `s.map.features` (terrain with its words in `sem`). They come from the scenario's entry in `src/setup/mapgen.ts`. To see them: `generate(T.maps.get('scn.x-1'), 5, { size: 4, mode: 'pve' }).map`. A mark with as many squares as a big Monster covers is its exact place.

**The helper `a`** (`Setup`) in every function above:

| Word | Gives |
|---|---|
| `a.s a.g a.pve a.size a.apl a.coin` | state, engine, and the usual numbers |
| `a.winner a.loser` | sides by the Roll-off (solo: 0 and 1, and nobody is 1) |
| `a.mark('c1') a.has('c1') a.marks('c')` | the first square of a mark; whether it is there; all of `c1, c2, ...` |
| `a.scaled(4) a.scaledMarks('s')` | identical required markers by 10.6.9 |
| `a.monsters('mon.zombie', 2, 'g1')` | units for a Group, doubled as Minion Swarm says |
| `a.role(0) a.who('Openers') a.zoneOf(0)` | roles and zones |
| `a.rd(list, 'why') a.shuffle(list)` | Random Determination, and tokens laid face down |
| `a.roll('1d3 + 1', 'why') a.value('5 * coin')` | dice in the open, and an expression |
| `a.add({ ...ObjDef }) a.npc(profile, at, { key, prey, worth, sec })` | one more object, or an NPC |

Facts of your own go into `s.scen.<name>`: plain data that survives a copy. Rules read them with `scen('<name>')`, and the judge with `j.n('<name>')`. Names that start with `$` belong to the layer. Nothing may be kept in a variable of the file.

## 3. Things on the board: `ObjDef`

| Field | Meaning | Example |
|---|---|---|
| `at`, `key` | mark or square; the name in the state (default: the mark) | `at: 'c1'` |
| `kind`, `name` | the picture and the group for `j.objs(kind)`; the printed name | `'chest'`, `'Treasure Chest'` |
| `rolls` | Treasure rolls when it is opened, for Interact [1 AP] | `{ n: 1, mode: 'dis' }` |
| `acts` | other ways to use it, as paths of `acts` in `specs` | `['scn.x-1.seal#act.seal']` |
| `carry` | picked up, given, put down, and dropped as 11023 says. A path replaces the pick-up | `true` |
| `cv` | Coins to the party that extracts it | `'5 * coin'` |
| `primary` | a Primary Objective marker: Collapse, distances, and the panel | `true` |
| `secret`, `known` | a face that nobody sees until the op `object { how: 'reveal' }` | `secret: 'real'` |
| `rule`, `bear` | a rule of the object itself, and one of whoever carries it | `rule: 'fx.scn-x-1.altar'` |
| `tags` | words for Checks about it | `['lock']` |
| `hp av broken single light terrain` | it can be attacked, breaks, gives light, or is terrain | `hp: 8, av: 2` |
| `x` | facts: `pass: true` (stand on it), `exit: 1` (a way out, with `side` for one party), `landmark: 1` (a Guard Point), and your own, read with `o('name')` | `x: { pass: true, exit: 1 }` |

Later in play, the op `object` places, changes, moves, reveals, and removes them: `{ op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'pelt', name: 'Pelt', carry: true, cv: '5 * coin', x: { primary: 1 } }`. `of` names another than the one at hand: `'obj:pelt'`, `'kind:altar'`. Without a legal space within 2" of its place, it comes at the end of the next Monster Phase, or not at all (11037).

**Leaving.** `exits` gives edges or places: a Hero on an edge square pays 2 for the step beyond it, and one who stands in a zone away from the edge only declares it. An exit that opens later is an object with `x.exit`, or an `exits` that reads a fact. In solo and cooperative play a Hero may always withdraw from any edge, which is no extraction. At the end of a solo adventure those who stand in a zone are out (14818). Print the solo route from the Solo/Co-op Objective: it comes before the Escape Conditions.

**NPCs.** `a.npc(...)`, or in play `{ op: 'arrive', npc: 'prey', units: [{ m: 'mon.lost-child' }], at: 'obj', worth: '6 * coin' }`. `prey`: Monsters attack it. `worth`: Coins to the party that leads it off. The rule with the id of its profile gives the Interact: `acts: [{ id: 'lead', name: 'Escort', for: 'any', interact: true, cost: { ap: 1 }, if: 'tgt.guide != self.id', do: [{ op: 'escort', who: 'tgt', with: 'self' }] }]`. It then follows by 11029. `j.saved('child')` is the party that brought it out, or -1. Profiles without a climate are such NPCs: `mon.majestic-stag`, `mon.lost-child`, `mon.wounded-poacher`, `mon.captured-emissary`.

## 4. Monsters

`GroupDef`: `name`, `units` (`m` profile, `at` mark or square, `key` its name for `j.foes`, `primary: true` for the target of the objective), `awake`, `guard` (mark of the Guard Point), `hostileToAll`, `x`. With `place: { min: [['zone', 8]] }` on a unit, a party chooses its exact place: `by: 'loser'` (default) or `'winner'`. Everything under one heading is one Group (11033).

`RandomDef`: `at` (default `g1`, `g2`, ...), `awake`, `guard`, `fixed: (s) => [{ mon: 'mon.goblin', n: 4 }]` in place of a roll, `place: { ... }` (parties place it in turn, the loser of the Roll-off first, or with `first: 'winner'` on each of them the winner), `round: 2` (comes at the start of that round, at a random edge or `edge: (g) => square`), `wait: true` (until `arriveGroup(g, n, square)` or `{ op: 'arrive', group: ... }`). More Groups than entries: the entries repeat without their special words (14957), unless the text gives one instruction for each Group (13448): `each: true`. `spot: { ... }` says in the same terms where the text puts a Group that nobody places: `spot: { off: 'building doorway' }` for "in icy streets", `spot: { same: 'building' }` for "inside a ruined building". Every Monster of a Group keeps the terms of its `place` or `spot`, with its whole space, before anybody is deployed. If its start already breaks them, only the 3" of 7600 counts.

Later Monsters: the op `arrive` (EFFECTS.md, section 8). It keeps every limit, joins the Group with the same `key`, tries again when there is no room, and asks a party that may ignore reinforcements (15452).

`SpotSpec`, wherever a place is chosen: `min` and `max` as `[what, inches]` with `'edge' 'primary' 'zone' 'centre' 'monsters' 'markers' 'objects'`, a mark, or a word of the terrain; `on: 'tree ruin'` (any of these kinds of ground); `off: 'building'` (none of these); for a Group also `same: 'building'` (the piece of terrain where its mark lies); `by: 'wall'` (beside); `size`; `test: (s, q) => boolean`; `of: (s) => squares` in place of all these: the party designates something that is already on the board (read it again with `named(s, key)`). When nothing fits, terms are given up one by one, the farthest first.

## 5. A Secondary Objective: `SecondaryDef`

```ts
{ id: 'sec.greenmark.wind-chime-warning-system',
  place: [{ key: 'chime', n: '1d3', what: 'a Wind Chime', spot: { on: 'tree ruin', min: [['chime', 4]] },
            obj: { kind: 'chime', name: 'Wind Chime', rule: 'sec.greenmark.wind-chime-warning-system' } }],
  reserve: 1, goals: (j, side) => [] }
```

- `place`: its markers in printed order. With `n` they are `chime1`, `chime2`, .... `group: { name, units: [{ m, n }], awake, noCv }` lays guardians with it. `what` completes "Place ...".
- `rules`: while it is in play. `prepare: (a, sq) => {}` runs afterwards, with the squares by key. `reserve`: Groups that it may bring. `hazard: true`: it prints no Reward, and so counts as completed (14841). `late: (j, winner) => !j.s.scen.woken`: a Reward that is known only at the end (11242). Pay it at `battleEnd`, and say here what that asks: it is looked at once somebody has won, and counts for the grade.
- The Reward stands in `{ op: 'claim', do: [{ op: 'coins', n: '2 * coin' }] }`: once for all parties. `per: 'party'`, `'object'`, `'unit'`, or `'round'` for a printed other limit, and `key` when two rules share one reward. The first reward completes the objective for the outcome grade.
- "The party that rolled it", or placed it: `fn('rolled', '<id>')`, as in `{ op: 'party', side: "fn('rolled', '<id>')", do: [...] }`. In solo play this is 0.
- "Enters" an area of the ground (R-327): one trigger each on `enters`, `moveEnd`, and `fell`, each with `treads(self, '<hook>')`, and `mods: [{ q: 'barred', type: 'hazard' }]` so that a failed Jump stops before it (1405). Whoever is in the air above does not enter, and whoever lands or falls there does. For "ends their activation in it", `actEnd` in the same way.
- A scenario reward item or token is a rule that you `grant` to the bearer `until: 'adventure'`, never an `item`: so it takes no equipment location, and is gone with the adventure (11031).
- An objective that must leave the board needs no exit of the scenario: the layer opens any edge for it alone (11027). For an NPC, give `sec: '<id>'` with `worth`, or write `{ op: 'arrive', npc: true, units, worth }` in the rule of the objective, which knows its `sec`.
- "Ends a Move within 2"": `{ at: 'moveEnd', who: 'any', within: 2, if: "e('act') && kind != 'shift'" }` on the rule of the object.

## 6. A Weather result: `WeatherDef`

`{ id, rules: ['wea.greenmark.strong-gusting-winds'] }`. `place` (`n` markers that both parties place, the loser first) and `prepare: (a, squares) => {}` as above. What holds always is a `mod`, a moment is an `on`: `{ at: 'roundEnd', do: [{ op: 'each', of: 'all()', if: '...', do: [...] }] }`. Inside `each`, everyone in turn is `tgt`. Darkness over the whole board: `{ op: 'zone', at: 'map', dark: 'normal' }` at `battleStart`. A scenario that sets its own lighting goes before a Cavern Condition (11963): set `a.s.scen.ownLight = 1` in its `prepare`, and test `!scen('ownLight')` in the condition's lighting alone.

## 7. The end: `judge`

Solo and cooperative play uses `done`, `lost`, and `out`. Competitive play uses `ends`, `winner`, `total`, and `tie`. Both use `pay`, `prize`, and `progress`.

| Hook | When and what | Example |
|---|---|---|
| `done(j)` | the printed objective is met, apart from getting out | `j.took('pelt') === 0` |
| `out` | `'one'` Hero or at least `'half'` must be extracted | `'half'` |
| `lost(j)` | why it can never be met any more, else `null`. Too few Heroes, the clock, and the last round are counted already, also while every Hero is Knocked Out and might yet rise: write no rule for it | `j.slain('elder') ? 'The Elder is dead.' : null` |
| `ends(j)` | competitive: the printed reason to stop now, else `null`. The round limit and "all Heroes defeated" are there already | `j.took('pelt') >= 0 ? 'The Pelt is gone.' : null` |
| `pay(j)` | Coins known only at the end that count in the comparison | `j.pay(0, 2 * j.coin, 'Two seals')` |
| `winner(j)` | the party that the Victory Conditions name, or `null`: then the higher Coin Value | `j.took('pelt') === -1 ? null : j.took('pelt')` |
| `total(j, side)` | a narrower Coin Value to compare | `j.worth(side, 'objective')` |
| `tie(j, side)` | the printed Tiebreaker: more wins, equal is a draw | `j.worth(side, 'cv')` |
| `prize(j, w)` | what the winner gains by winning (`w` = -1: a draw; solo: 0 after a victory) | `if (w >= 0) j.pay(w, 8 * j.coin, 'The hoard')` |
| `progress(j)` | lines of the panel, always the same ones in the same order | `[{ label: 'Seals', n: 1, of: 3 }]` |

They run after every action, so they only read, and quickly. Only `pay` and `prize` may call `j.pay`. A loss from a rule is `s.scen.$fail = 'Why.'` in a handler. A lasting reward for a campaign: a trigger `battleEnd` with `if: "e('won')"` and `{ op: 'party', side: "e('winner')", do: [{ op: 'custom', fn: 'lasting', a: { who: 'choose', name: 'Shadow-Touched', kind: 'boon' } }] }`. `who: 'each'` for every Hero, and `next`, `boon`, or `goods` for what it does.

**The view `j`** (`J`):

| Word | Gives |
|---|---|
| `j.pve j.round j.last j.size j.coin j.sides()` | numbers; `last` is true after the last round |
| `j.heroes(side) j.left(side)` | all, and those neither Defeated nor gone |
| `j.escaped(side) j.out(side)` | those off the board, and by the scenario's own route |
| `j.gone(side) j.fled(side)` | nobody is left; and at least one has escaped |
| `j.role(side) j.of('Theft')` | roles |
| `j.obj(key) j.objs(kind)` | objects, also those out of play (`gone`) |
| `j.took(key) j.extracted(kind, side) j.lostObj(key)` | who extracted it (or -1); how many; out of play for nobody |
| `j.bearer(key)` | the Hero who carries it, or `null` |
| `j.foes(key) j.slain(key) j.killer(key)` | Monsters by profile or `key`; all dead; by which party |
| `j.dealt(side, key)` | HP that a party took from it |
| `j.saved(key)` | who led the NPC out |
| `j.holds(key, 2)` | the only party within 2" while no Monster is, or -1 |
| `j.tally(key, side?)` | what the op `tally` counted |
| `j.worth(side, ...kinds) j.hp(side)` | Coin Value (`'cv' 'loot' 'objective' 'primary' 'secondary'`), and HP left |
| `j.n(name)` | a number in `s.scen`, and the clocks `pursuit` and `ritual` |

Coins during play: `{ op: 'coins', n: '2 * coin' }`, with `kind: 'loot'` for treasure, and `banked: true` only where the text banks at once.

**Clocks.** `'clock.collapse'` counts objects with `primary`, so leave none of them out. `'clock.swarm'` and `'clock.pursuit'` need nothing. `'clock.ritual'` places its marker itself. A scenario with a ritual of its own keeps its own number in `s.scen` and still names the clock that is printed.

## 8. The rival and the briefing

- **`goals(j, side)`** tells the rival what this party should want now, worth in Coins. Leave out what is done.

| `k` | Needs | Example |
|---|---|---|
| `use` | `obj`: go there and Interact | `{ k: 'use', obj: o.id, worth: j.coin }` |
| `use` | `u` and `act`: go to this combatant and use an act that their rule offers with `for` | `{ k: 'use', u: sal.id, act: 'scn.mire-5.salttides-pact#act.pact', worth: 10 * j.coin }` |
| `spare` | `u`: any damage that this party does to them costs `worth`, however small. It also counts as something that the party has, so when an act turns it into more, let `spare` afterwards be worth more than `spare` and `use` before | `{ k: 'spare', u: sal.id, worth: 4 * j.coin }` |
| `carry` | `obj`, and an exit that is open to the bearer | `{ k: 'carry', obj: pelt.id, worth: 5 * j.coin }` |
| `exit` | `who`: this Hero should leave | `{ k: 'exit', who: b.id, worth: 5 * j.coin }` |
| `kill` | `u`: damage already counts | `{ k: 'kill', u: boar.id, worth: 3 * j.coin }` |
| `deny` | `u`: stop this enemy, such as the bearer | `{ k: 'deny', u: b.id, worth: 5 * j.coin }` |
| `hold`, `guard` | `obj` or `sq`: stand beside it | `{ k: 'hold', obj: well.id, worth: 8 * j.coin }` |

- The rival asks `exits` for the way out, and uses an object's `acts` as a player would.
- The briefing prints the manuscript's own fields, `rounds`, and `clock`. Prizes are the objects with `primary`, and the counter in play is `progress`. A line without `of` is a plain number for one `side`, and `Coin Value` appears once in the panel.

## 9. Tests: `tests/scenario/kit.ts`

```ts
beforeAll(async () => { await load('scn-greenmark-1'); });          // the batches that the test needs
it('scn.greenmark-1 (12035): the Pelt and one Hero out is the victory', () => {
  const t = scene('scn.greenmark-1', { mode: 'pve', size: 2 }).clear();   // laid out, without random Monsters
  t.fell('boar', 'A1').use('A1', 'pelt').leave('A1');
  expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [30, 0] });
});
it('scn.greenmark-1 (12037): lost without an extraction', () => {
  expect(scene('scn.greenmark-1').clear().until(9).end_).toMatchObject({ grade: 'catastrophe' });
});
everySize('scn.greenmark-1');   // random games in both modes with 1 to 4 a side: legal at every step, and over in time
```

- `scene(id, { mode, size, seed, lvl, sec, wea, rec, variants, carried })`. Heroes are `A1` to `A4` and `B1` to `B4`, and Monsters go by their `key` or name. `lvl: [1, 4]` sets both APLs. `sec: '<id>'`, `sec: []` to roll, `wea: '<id>'` or `'roll'`. `variants: ['role:Theft,Protection', 'groups:1', 'draft', 'matched']`. `rec: { A1: { items: [...] } }`. `carried`: facts of a campaign.
- Put things where you need them: `put('A1', 'pelt')` (a letter, an object, a mark, or a square), `clear()`, `clear(true)` for all Monsters, `set((s) => ...)`.
- Make things happen: `use(who, key, 'act')`, `way(key)` with `no(...)` for a refusal, `leave(who)`, `hurt(who, by, 5)`, `fell(who, by)`, `ops(who, [...])`, `fire('monsterPhaseStart')`, `until(round)`, `judge()`, and all of `tests/kit.ts` (`dice`, `say`, `start`, `act`, `move`, `end`, `round`).
- Look: `end_`, `j`, `obj(key)`, `coins(side)`, `gap(a, b)` in inches, `laid` (events of the setup), `u(who)`.
- `define(mapId, {...}, specs)` tries an idea on a printed map without a file. `begun(id)` is the real first question of Round 1.
- A single Monster's ability needs no scenario: `table({ rows: ['G..A'], who: { G: { m: 'mon.great-forest-boar' } } })` from `tests/kit.ts`.

For every scenario: the board at each size (places, distances, numbers of Groups), each special rule, each printed ending in both modes (won, lost, Tiebreaker, draw), the goals before and after each step, and `everySize`. Test names start with the id and the line, and `data/ledger/status/<batch>.json` names them. Expected values come from the text, never from what the code gives.

## 10. Traps

- A 0 AP or once-only effect of a scenario rule needs its limit (`once: 'adventure'`), because a trigger with `who: 'any'` hears everybody, both parties and every Monster.
- `who: 'any'` makes `self` the one who did it. Without it, a scenario rule has no `self`.
- "Defeated" is Knocked Out, dead, or removed (11019). `zeroAfter` is the moment for a Monster.
- "Interact" is done by those who may contest: write `if: 'self.contests'`.
- In solo play nobody is party 1. Test `pve` before you name an "enemy Hero".
- The opposing party's choices in solo play are Random Determination (14775): `choices` and `place` do so by themselves.
- Player text: Canadian spelling, the Oxford comma, and straight quotes. Use the printed names.

## 11. What the auditors of the first six batches found

Check these before you hand over. Each was a real mistake, and most were made more than once.

- **Attack or damage?** "Ranged attack" does not mean a ranged Power (ask `atk.attack`). "Takes damage" does not mean a loss of HP, and only an enemy counts as whoever damaged a Monster last.
- **Who counts.** Animal Companions and Hirelings are combatants, and most are allies. A named Monster is that Monster: a Bandit Captain is no Bandit. A Hero who is Knocked Out is a target only where the text allows it.
- **Size of things.** A site, section, or gateway covers every square that the text gives it (2" x 2" is four squares, a wall section is all of it), and adjacency is measured from any of them. A Large combatant is inside when any of its squares is.
- **Every way in.** What happens "when a combatant enters", "becomes Engaged", or "arrives" also happens after a teleport, forced movement, a delayed arrival, a return above 0 HP, and at the start of the battle. Whoever is in the air does not enter the ground below.
- **Late and blocked arrivals.** No room at the printed place means the nearest legal space (11037), not a second try at the same squares. A rule for an arriving Monster is given whenever it is placed.
- **Small parties.** Run solo scaling with several seeds: with fewer objects, a Resting Group must still stand where the text puts it.
- **Auras and areas** stop at Blocking Terrain (`area: true`), and a bonus to AD is given once, although Chest and shield both ask.
- **Names on the screen** must follow the board: the layout is turned and mirrored by the seed, so never write "north-western" as a fixed word.
- **A choice stays a choice.** Where the text gives the player two uses, offer both. Record every reading that you chose as a ruling.
- **Tests that wait for you.** A test elsewhere may use an unwritten scenario or Secondary Objective as an example of one that does not exist. Run `tests/campaign` and `tests/scenario/layer.test.ts` before you land, and name in your report what your content has turned red.
