# The campaign

`src/campaign/` is chapter 11 as a plain-data state machine, in the manner of the battle engine. It has no clock, no DOM, and no `Math.random`. This page says how it works and how to add to it.

```ts
openCampaign(db);                                   // once, after init() of the engine; returns problems
let { state: c, events } = newCampaign({ seed, mode: 'solo' });   // or 'rival'; size, names, variants
c.ask                                               // the open question: k 'pick', 'draft', or 'battle'
({ state: c, events } = advance(c, 'h1'));          // an option id, a list of ids, { draft }, or { order }
check(c, answer)                                    // null, or the reason why not
const { opts, setup } = battleOf(c);                // while c.ask.k is 'battle': for newGame(opts, setup)
({ state: c, events } = report(c, finishedState));  // on to the Aftermath
```

`advance` never changes the state that it is given. The same seed and the same answers give the same campaign.

## 1. The files

| File | What is in it |
| --- | --- |
| `types.ts` | The state, the questions, and the vocabulary (`Out`, `NextIn`, `TownMod`), with a comment on each part |
| `core.ts` | The loop, `K` (what a step works with), dice, ledger, death, `advance`, `check` |
| `phases.ts` | The table of phases: every step of a campaign, in order |
| `setup.ts` `expedition.ts` `battle.ts` `aftermath.ts` `town.ts` `finale.ts` | The steps of each phase |
| `orders.ts` | Free orders: `gear`, `retire`, `sell`, `dismiss` |
| `outcomes.ts` | Runs the vocabulary, and holds `HOOKS` |
| `journeys.ts` `perks.ts` | Tables that others fill: `JOURNEYS`, `PERKS` |
| `rules.ts` | The few battle rules that every campaign brings along |
| `save.ts` | `migrate`, and `viewOf` for what a rival may see |
| `rival.ts` | `decide(c, { seed })`: the answer of a party that nobody plays, and why (section 8) |
| `rumours.ts` | `rumours(c, me)`: what the Grand Hall says about the other party (section 8) |
| `bench.ts` | `Camp`: a campaign in a few words, for tests and simulations |

## 2. The state

`Campaign` is plain JSON. The parts that you will use:

- `parties[side]`: `heroes` (the Roster, as `Member`: `hero` is the `HeroRecord`, `done` counts adventures, `now` is what HP, NRG, and Luck are left until Town), `active` (ids; the others are the Bench), `leader`, `dead` (retained records), `graves`, `retired`, `vets`, `hirelings`, `coins`, `storage`, `goods` (things to sell that are no items), `comps`, `next` (for the next battle), `boons` (for any one future battle), `mods` (for the next Town Phase), `town` (only during it), and `x` (yours: a commission, a contract).
- An unequipped item in a Hero's own list is Storage that was assigned to them. `Gear` marks: `noSale`, `worth`, `issue` (a recruit's own), `road` (brought out just now), `was` (put back after the battle).
- `adv`: the adventure, with its APL, and after the battle its `result`.
- `log`: the ledger. Every coin, Wound, injury, item, death, and arrival has its reason, entry, and line. **Never change `coins` or `wounds` by hand:** `k.coins`, `k.pay`, `k.wound`, `k.give`, `k.gone`, `k.die`, and `k.raise` keep the ledger. If you must, write a `k.log` beside it. `audit(c)` in `bench.ts` finds what is missing.
- `v`: raise `VERSION` in `types.ts` when the shape changes, and add a step to `STEPS` in `save.ts`.

## 3. Phases and steps

`phases.ts` lists the steps. `{ each: [...] }` runs its steps for one party, and then for the other. A new step is a word in that table and a handler:

```ts
defOps({
  'town.contract'(k, f) {
    const side = f.v.side, a = k.one(f, 'which', { side, at: 'contract', title: 'Which one?', options });
    if (!a) return WAIT;                    // the question is open
    const n = k.roll(f, 'term', 6, 'Contract term', 'town.accept-contract');
    if (k.first(f, 'paid')) k.pay(side, 3, 'Contract', 'town.accept-contract');
    if (!k.outs(f, 'do', OUTS[n], 'town.accept-contract', 'town')) return WAIT;
  },
});
```

**A handler runs again from its first line after every answer.** So everything that it learns has a key in its frame:

- `k.one(f, key, question)` and `k.ask(...)` (several, with `min` and `max`) give the answer, or `null` while it is open.
- `k.roll(f, key, die, why, entry)` rolls once. `k.rd(list, why)` is Random Determination and does not remember: keep its result in `f.v`.
- `k.first(f, key)` is true once: for payments and changes before a later question.
- `k.call(f, key, step, v)` and `k.outs(f, key, list, entry, from)` run something else first, and are false until it is over.
- `return WAIT` whenever one of these is open. Return nothing when the step is done.

A question with one legal answer and nothing to refuse is not asked. Give every option that is not possible a reason in `no`. `back: 1` lets the player leave an action before it is paid.

## 4. The vocabulary of outcomes

A Journey, an event, a contract, or a moment of a Component is a list of `Out`:

| `o` | What it does |
| --- | --- |
| `coins` | `n` Coins in or out. A loss stops at 0 |
| `item` | `e` (and `q`), or one roll on `table` |
| `treasure` | `n` treasure rolls at the party's APL |
| `who` | `how: 'random'`, `'choose'` (with `n`, `upTo`), or `'all'`: living Heroes of the Active Party. **Everything after it is about them** |
| `check` | A Check of the chosen Hero, with all their modifiers and with their last Luck Points: `pass`, `fail` |
| `choice` | `of: [{ label, cost?, do? }]` |
| `wound` `injury` | For the chosen Heroes |
| `next` | Something for the next battle: `x` is a `NextIn` |
| `town` | Something for the very next Town Phase: `m` is a `TownMod` |
| `lose` | One random consumable or mundane item, `carried` or from `storage`, with a price to keep it, and `none` for when there is nothing |
| `buy` | One purchase now, at `pct` percent |
| `custom` | `HOOKS[fn]`, a handler with `f.v.side`, `f.v.that`, and `f.v.x.v` |

Numbers may be text: `'1d8 + half'`, with `apl`, `half` (half the APL, rounded up), and `coin` (2 + 4 x APL).

`NextIn.k`: `hp`, `luck`, `cond`, and `rule` need a `who` before them (a `rule` with `all: true` does not). `rule` names a RuleSpec that works for the whole adventure: **write it in `data/effects/<batch>.ts`**, with the limit `'adventure'` for "the first time", or `'party'` for once in the whole party. `global` is a RuleSpec of the battle itself. `groups`, `weather`, `scenario`, and `rolloff` change the preparation, and `fact` is any other thing that the setup sequence must know (section 6).

`TownMod.k`: `tap` (this many instead of 4), `more`, `off` (Coins off, at a place such as `'the-chapel'` or an action), `free` (0 TAP), and `sale` (percent). `uses: 1` for "one purchase". The party chooses among several reductions, and only one counts (15151).

Do not stretch the vocabulary for one result. That is what `custom` is for.

## 5. How to add

**A Journey.** One line in `JOURNEYS`, under the id of its entry:

```ts
'jny.greenmark.2': [{ o: 'who', how: 'random' }, { o: 'next', x: { k: 'hp', n: '1d8 + half' } }],
'jny.greenmark.10': [],
```

**A Town action.** One entry in `ACTIONS` (`town.ts`): `no` says why it is not possible now, apart from its price, and `run` is a handler. Choose first, with `back: 1`; then `if (!toll(k, f, id, coins, hero)) return WAIT;`, which pays TAP and Coins with every reduction and counts the use in `town.used`; then do it. `cannot(...)` says whether a price can be paid: use it for the `no` of a Hero or an item. `town.chirurgeons-care` is the model. Something free is an order in `ORDERS`: `no` and `run`, and its name in the `orders` of the question.

**A Hireling or an Animal Companion.** `enrol(k, side, entry, why, ent)` in `crew.ts` puts one on the Stronghold roster, after `k.pay` if they cost something: ask `rosterNo(party)` first. The outcome `{ o: 'custom', fn: 'crew.gift', v: 'pet.bear' }` gives one for nothing (15615), and asks who leaves when the roster is full.

**A Component or a Veteran.** One entry in `PERKS`, by `comp.*` or `vet.*`:

- `n`: numbers that a step reads with `best`, where the highest counts: `reserve`, `journeys`, `tap`. Add a word to `Num` if a step needs another one.
- `open` and `home`: outcomes when the Town Phase opens, and after Journey Home.
- `battle`: `(k, side) => NextIn[]` for every battle, usually `{ k: 'rule', r: 'comp.the-war-room', all: true }`.
- `cuts`: other prices for a Town action.

Building a Component is done: it is on offer as soon as its entry exists. A Veteran is in `vets` from the moment of retirement, `made` is the number of that adventure, and works when `comp` names a completed Component. Assigning one is not written: it is an order for a later Town Phase (`made < c.n`).

**The Finale.** `finale.ask` and `finale.end` are written. `FINALE.prepare` is yours: a handler that rolls for the ground, the Boss, and the objective, and sets `adv.climate`, `adv.scenario`, `adv.weather`, and `adv.finale`. A Finale Objective is a scenario definition like any other (`docs/CONTRACTS.md`). `finale.end` reads only who won.

**An Expedition event** is a list in `EVENTS`. All ten are there.

What has no entry in these tables throws `NotBuilt` when it is reached. An unbuilt Town action or Component is on the list with a reason instead.

## 6. Between campaign and battle

**Into the battle.** `battleOf` gives `GameOptions` and `BattleSetup`. `parties[].start` (`Start` in `src/engine/api.ts`) holds what Heroes begin with. It is applied after everyone is at full strength, in this order: lasting rewards, Town, Components, the Journey, and the Expedition event (15301). Conditions wait until everyone is deployed. `setup.carried` holds facts, and the battle finds them in `s.scen.carried`:

| Fact | Meaning |
| --- | --- |
| `rolloff: side` | This party wins the Setup Roll-off without a roll (15261) |
| `shift: [{ side, n, ent }]` | The party repositions `n` random Monster Groups up to 4" before Heroes deploy (15265) |
| `outside: [{ side, n, ent }]` | Heroes of this party may deploy up to `n` inches outside their zone (15267) |
| `crew: [{ side, ent, hero, n, v }]` | A Hero, the SPI on their sheet, and the ids of the Hirelings under them. `data/effects/camp-crew.custom.ts` reads it, and `self.maker` of an Animal Companion is that Hero (15556, 15639) |
| `forward: [{ side, n, ent, hero?, v? }]` | This Hero, or up to `v` Heroes chosen while deploying, may deploy `n` inches farther toward the centre (15312, 15375) |
| `regroup: [{ side, n, ent }]` | The party may reroll `n` results of Random Monster Groups (15319) |
| `noWinner: [{ side, ent }]` | Solo: the winner's choices of the Setup Roll-off belong to nobody (15363) |
| `treasure: [{ side, n, ent }]` | One random treasure marker is revealed before deployment (15374) |
| `ferry: [{ side, n, ent }]` | The party may ignore the first reinforcement event. The op `arrive` (`src/scenarios/things.ts`) asks, and the frame `ferry` (`arrivals.ts`) for whatever calls `reinforce()` itself (15452) |
| any other `key` | `[{ side, ent, hero?, n?, v? }]`, from `{ k: 'fact', key, n, v }`. Add a row here |

`src/scenarios/setup.ts` is the reader. Until it reads a fact, the fact has no effect: say so in your status row.

**Out of the battle.** `report` reads HP, NRG, Luck, Wounds, injuries, items, and marks that a Hero takes along, and the accounts of `src/scenarios/judge.ts`. Everything else that a scenario leaves behind is a `Lasting`. The scenario calls `lasting(s, x)` from `src/engine/setup.ts` when it is earned:

```ts
// 12466: +1 Luck in the next adventure of each Hero.      11303: who: 'choose'
lasting(s, { side, who: 'each', ent, name: "Forest's Blessing", kind: 'primary', next: { k: 'luck', n: 1 } });
// 14533, 11309: every Hero has the rule in the next adventure, and its limit 'party' makes it once for all of them.
lasting(s, { side, ent, name: 'Dark Favour', kind: 'primary', next: { k: 'rule', r: 'fx.mire-4.dark-favour' } });
// 13397, 13940, 14228: in any one future adventure. It leaves when its part with the limit 'adventure' or 'party' was used.
lasting(s, { side, u: hero.id, ent, name: 'Shadow Brand', kind: 'primary', boon: 'fx.undermarches-4.shadow-brand' });
// 11319, 11792, 14007: sold in Town. `pair` comes on top for two together, `luck` is for whoever carries it.
lasting(s, { side, ent, name: 'Map Piece', kind: 'loot', goods: { n: 5 * coin, pair: 10 * coin } });
```

`kind` decides whether it survives a withdrawal or a catastrophe, as in `credit`. `'mark'` always stays. For the -2 on the next Injuries Roll (11748), set `u.x.injuryMod`. For a rule that a Hero keeps until Town lifts it (10405), grant it with `until: 'lasting'`: it arrives in `member.marks`.

## 7. How to test

Tests are in `tests/campaign/<batch>.test.ts`, and are named after the entry and its line. `Camp` skips what is not your subject:

```ts
import { Camp, heroes } from '../../src/campaign/bench.ts';
beforeAll(async () => { const db = await ready(); openCampaign(db); });

it('jny.greenmark.2 (15310): ...', () => {
  const t = Camp.at('solo', [3, 3], (c) => { c.parties[0].coins = 9; })   // Levels, and changes before it starts
    .dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, 2, 'Journey'], [2, 1], [8, 6])
    .go('h1', 'h2').say('greenmark')
    .win((u) => { u('h2').wounds = 1; }, { grade: 'costly', lines: [{ why: 'Chest', n: 5 }] });
  expect(t.p().next).toEqual([...]);
});
```

- `.dice(...)`: the next rolls. Any other roll fails the test. `.left` counts those that nobody used.
- `.say(...)` answers, `.to('town.act', side)` gives safe answers until that question, `.go(...)` chooses the Active Party if there is a choice.
- `.win(f, o)` ends the battle at once. `f` says what happened to whom, and `o` has `grade`, `winner`, `lines`, and `cut`.
- `.outs(list, entry)` runs outcomes on their own, before whatever is open.
- `.state()` is the beginning of the battle that is due. Read `luck`, `hp`, and `rules` there.
- A rule in the battle itself belongs on a board of `tests/kit.ts`.

Test each clause, the case where nobody and nothing qualifies, and a Treasury with too little in it.

## 8. A party that nobody plays

```ts
const { answer, why } = decide(c, { seed });        // for whoever is asked: c.ask.side, and never for a battle
({ state: c, events } = advance(c, answer));        // `why` is one plain sentence for the player
rumours(c, 0);                                      // [{ text, k, hero?, ent? }]: what party 0 hears about party 1
```

- `decide` reads `viewOf(c, side)`, the printed book, and nothing else. It keeps no memory: every step works out the plan again (`jobs` for the Town Phase), so an opened save goes on as it would have. Its chance comes from `seed`, and never from the dice of the campaign.
- The style is `parties[side].style`. `LEAN` holds what a style wants: Components in their order, Hirelings, consumables, and the actions that it likes. A party without a style plays plainly.
- `jobs` gives every Town action a number and a reason, and `town` takes the best one that can be paid. **A new Town action needs a line there, and each new question (`at`) needs a `case` in `answer`.** Without one, the party takes the safe answer (`fallback`).
- An answer that is not legal is replaced by the safe one, and stands in `MISSED`. There should be none: `tools/campaign.ts` reports them.
- `rumours` reads only ledger lines with `pub: 1`, so whoever writes a line decides whether it is news. Party 0 hears of the last Town Phase of party 1 one adventure later, because party 1 comes second.

**Whole campaigns without a player:** `node tools/campaign.ts --quick --mode solo --from 1 --to 40`. It checks the books, the rosters, and every limit after each answer (`faults`), and plays every campaign again from its answers. With `--quick`, a stand-in decides every battle at once: it tests the campaign, and says nothing about its balance. Without it, the scripted players fight, and the stand-in decides only where a scenario is not written: the report counts those. `--minutes N` stops in time, and the same command goes on. `--report` only counts. The results are in `.cache/campaign/`. Each battle that was really played leaves a line in `fights` (who fell, by what, the Coins, the Wounds before it), and the report sums them up by adventure.
With `--quick --finale`, only the Triumph Finale is really fought. `--tune solo.few=0` changes one number of `SOLO`, the numbers in `src/campaign/rival.ts` by which an unattended solo party decides (how many Heroes to take, and what Wounds and Injuries count).

**Why Heroes fall:** `node tools/autopsy.ts --name a --size 3 --apl 1 --from 1 --to 72 --bot scripted` plays one adventure without a rival for each seed, and reports how it ended, what felled whom, when each Group woke and why, and what was done with the AP. `--bot captain` plays the same seeds with a level of the planner, `--tune quest.flee=2,look.life=3` tries other numbers, and `--tell 17` prints one battle in the words of the log. The results are in `.cache/campaign/deaths/`.

- `src/rival/quest.ts` is what the scripted player knows of an adventure without a rival: when the work is done, when the party is too weak for those who are Awake (`QUEST.flee`), who has to go now to be off the battlefield in time, and who goes to a fallen ally. A higher `flee` saves lives and wins less often.
- In a campaign without a rival, `jobs` treats a Wound before it builds, keeps up to two Heroes on the Bench, leaves at home whoever has two Wounds, and buys one Healer's Kit for the party, because the fourth death for good ends the campaign.
