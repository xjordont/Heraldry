# Writing effects

How to turn an entry of the rulebook into data. The shapes are in `src/engine/types.ts` (search for "effect specs"). This file says what the words mean. `docs/CONTRACTS.md` has the engine behind them, and its section 14 has the hard cases, step by step.

## 1. Files and commands

| File | Holds |
|---|---|
| `data/effects/<batch>.ts` | `export default { batch, source, rules?, powers?, uses?, numbers? } satisfies EffectFile`. Data, with small local helpers. |
| `data/effects/<batch>.custom.ts` | Only when the vocabulary cannot say it: `export default { ops?, fns? } satisfies CustomFile`, imported from `../../src/engine/custom.ts`. |
| `tests/unit/<batch>.test.ts` | Tests with the kit in `tests/kit.ts`. |
| `data/ledger/status/<batch>.json` | A list of `{ "id", "status", "tests": [...], "implementedBy": "<batch> author", "ruling"? }`. |

- `npm run specs -- <batch>` checks keys, names, ids, and numbers. **Every number and die in a spec must be in the entry's text.** If a number is right but not printed there, explain it in `numbers: { '<id>': 'reason' }`.
- `npx vitest run tests/unit/<batch>.test.ts` runs your tests.
- `npm run coverage -- --batch <batch>` checks your status file. `tests` holds names, or parts of names, that occur in your test file.
- `data/effects/poison-1.ts` and its test are a small model.

**Find the text of an entry** with `node tools/entry.ts <id>...` or `node tools/entry.ts --lines 4326-4349`. It prints the exact text, the generated data, and the ledger line. Use ids exactly as `data/ledger/entries.json` has them.

**One rule, one entry.** The key of `rules`, `powers`, or `uses` is the ledger id. A helper with no entry of its own is `fx.<batch>.<name>`. If an entry only repeats a rule that another entry has, mark it `tested` with that rule's test, and say so in `ruling`.

**What the data already does.** The adapter (`src/data/adapter.ts`) reads the statistics: weapon dice, traits as names, AV and AD of armour, costs, ranges, Tiers, Monster attacks, `Immune`, `Resistant`, and `Vulnerable` lines, and plain numbers of items. Check before you write, or you will count something twice: `node tools/entry.ts` shows what a profile already has.

## 2. Which shape

| The entry is | Write |
|---|---|
| A talent, trait, quality, special item, condition, Injury, weather, Monster ability, or anything that is simply true or waits for a moment | `rules[id]`: a `RuleSpec` with `mods`, `on`, `acts`, `reacts`, `aura` |
| A Power or scroll | `powers[id]`: a `PowerSpec`. Costs, range, Tier, and Tradition come from the data. A scroll that casts a Power needs nothing unless its text differs. |
| A potion, tool, or anything used from the bag | `uses[id]`: an `ActSpec` |
| A poison or coating | `rules[id]` with `venom` mods and `venomed` triggers. The button is made for you. |
| A named ability with a cost | an `act` inside the rule |
| A Reaction | a `react` inside the rule, or `react` in the Power |

A rule in the bag of a combatant counts while they carry it. A worn or wielded item's rule counts while it is equipped. A rule printed on a weapon speaks only for attacks made with that weapon.

## 3. Who is who

In every expression and in every `to`, `who`, and `of`:

| Role | In an ability or a Power | In a trigger (`on`) | In a mod |
|---|---|---|---|
| `self` | the user | who holds the rule | who has the modifier |
| `tgt` | the first target, or whom an op is acting on now | the other one in the event | the other one: target of the attack, or attacker for defence keys |
| `by` | the user | who caused the event | the attacker or source |
| `own` | the user | who made the rule (caster of an ongoing effect) | the same |
| `it` | the current item of `each` | the combatant the event is about | |

- `t0`, `t1`: the chosen targets of the first and second `TargetSpec`. `area`: everyone in the area who is hit. `$name`: saved by `as`, `pickUnits`, or `set`.
- Queries: `enemies(self, 3)`, `allies(tgt, 6)`, `others(tgt, 2)`, `any(...)`, with `los` as a third argument when the text asks for LOS.
- In triggers of zones, weather, scenario rules, and Auras, `self` (zones, global rules) or `it` (Auras) is the combatant that the event is about.
- An op with several combatants in `to` runs its `if` and its dice expressions with `tgt` set to each in turn.

## 4. Expressions

Small, closed, and integers only. `/` rounds down. An unknown name fails.

- **Members** (`tgt.hp`): `hp maxHp thp ap nrg luck lvl wounds STR DEX INT SPI dexMod sz spd`; kinds `hero hireling summon companion monster boss npc`; types `living undead construct fiend fey beast celestial tag('x')`; every condition by name (`tgt.prone`), `engaged acting acted awake carrying bloodied hurt inPlay chain`; `used('key') x('key') cls key side group z`.
- **The Source** (`atk.`): `melee ranged thrown weapon power scroll ability item hazard spell area harmful damaging type tier trad crit tm nth reflex reaction unarmed light total base dealt targets ent primary offhand twoHands physical hasType('fire') trait('heavy') metal magical free dodged blocked parried hiddenAtStart moved`. `atk.attack` is true for any attack.
- **Functions:** `dist(a,b) adj(a,b) los(a,b) cover(a,b) higher(a,b)`, `ally(a,b) enemy(a,b) allyOrSelf(a,b) same(a,b)`, `has(a,'id') cond(a,'prone')`, `count('enemies',a,3)`, `min max floor half ceil(a,b) abs`, `v('name', default)` for numbers fixed on the rule, `n('name', default)` for saved numbers and the size of saved lists, `e('key')` for facts of the event, `in(list, a)`, `first('round','key')`, `damagedBy(a,b)`, `climate('mire') dark terrain(a,'natural')`, `scen('key')`, `pick('option')`, `fn('custom', ...)`.
- **Constants:** `apl size round scale pve dark amount kind ab against cname dtype emp`. `size` is Party Size and `scale` is Boss Scale.
- **Dice:** `2d8 + INT`, `(self.lvl)d6`, `1d(v('d'))`. `STR DEX INT SPI LVL` alone are those of `self`.

## 5. Mods: answers to questions

`{ q, v?, type?, if?, once?, stack? }`. Numbers add up, flags are true if any mod says so, and same-named copies count once (2.1.2). `v` may be a number, an expression, or dice where the table says so. `if` sees the Source and the other combatant. `once: 'round' | 'act' | 'turn' | 'adventure'` spends the mod when it is used.

| Keys | Meaning |
|---|---|
| `speed speedMax speedMin speedHalve` | inches; cap, floor, halved |
| `av ad shieldAv` | plain AV, extra Chest AD dice, shield AV. Item bonuses obey 7.4 by themselves. |
| `hpMax nrgMax luckMax apMax str dex int spi size` | statistics |
| `fly swim climb burrow` | movement modes in inches (0 or none: at Speed). `v` of `climb` present = climbs freely, and its Checks succeed. |
| `sight` | LOS is at most this many inches. `perception` for Monsters. |
| `hideDist light darkvision superDark blindsight` | Hide distance, light radius, sight in the dark |
| `reach range rangeSet rangeMax` | melee distance; `+` to range; a new range; a cap |
| `check` (`type` = one ability), `checkAdv checkDis checkAuto dodge cast castAdv castDis critCast` | Checks. `against` and `kind` say what for: `cast dodge climb jump terrain slip push trip spot interact`, a condition name, a damage type, or what the program gave as `against`. |
| `dmg` | flat or dice, with `type` or the primary type. Does not crit or explode when dice. |
| `bonusDice` | non-exploding dice of a type |
| `baseDice` | extra base damage dice of the weapon: they crit and explode |
| `dieStep setDie` | die size up or down the ladder 2, 3, 4, 6, 8, 10, 12 |
| `critOn` | how many faces below the maximum also crit |
| `dmgAdv dmgDis noAdv noDis` | Advantage and Disadvantage on the damage roll |
| `noCrit noExplode rerollOnes bumpDie maxDie dmgType noChain attackMax` | as named; `rerollOnes` `v: 'all'` for every 1; `maxDie` counts n retained dice as maximum |
| `ignoreAv` | a number, or no `v` for all |
| `ignoreCover` | `'through' 'area' 'units' 'veil'`, or no `v` for all |
| `ignoreResist ignoreElev` | as named |
| `defAdv defDis defDmg defCrit defNoCrit` | read on the target, about attacks against it |
| `defAv defAvMult` | AV against this attack |
| `reduce` | flat or dice, `type` = types separated by spaces or `physical`; `type: 'half'` halves the final damage |
| `resist immune vulnerable` | `v` = type names, or `'all'`, with `if` |
| `condImmune` | `v` = condition names |
| `untargetable cover noCover` | by whom, through `if` (`by`, `tgt` = who looks). Allies ask with `e('kind') == 'ally'`. |
| `noAct noReact noReflex noAttack noPower noHeal canParry canReact noShield` | permissions |
| `noUse` | `v` = actions that cannot be taken: `move shift attack push trip power scroll item ability interact stand hide wait douse spot reload`, or `free` for every 0 AP action |
| `noGain` | `v` = `ap nrg luck thp`. HP is `noHeal`. |
| `noContest` | does not count for objectives |
| `noMove noShift noJump noClimb noForced noProne noProvoke noTerrainCheck` | movement. `noForced` asks with `e('kind')` = `push pull slide`. |
| `moveThrough` | `'all'`, `'thin'`, or enemies |
| `ignoreTerrain` | `'natural' 'ice' 'water' 'slippery'`, or no `v` for Difficult Terrain |
| `ignoreHazard jumpFree climbFree` | `climbFree`: `'cheap' 'sure' 'any' 'all'` |
| `seeInvisible seeHidden hideAnywhere noHide stayHidden` | `stayHidden` asks with `e('kind')` = `light attack invisible` |
| `costAp costNrg costBlood standCost` | change of a cost. `e('kind')`: `power scroll empower ability react trigger may`, a Reaction's id (`react.dodge`), or an action (`move push trip stand ...`), with `e('ent') e('tier') e('trad')`. |
| `venom` | damage of a coating |
| `coins treasureAdv` | rewards |
| `custom` | a question that has no key: `{ q: 'custom', if: "e('k') == 'name'" }` |

Questions already asked through `custom`: `noFatalDeadly masterAd:chest masterAd:shield parry noSweep reflexPlain offhandDice keepThrown injury readsScrolls moreScrolls castInMetal may:interact may:spot may:hide leap jumpRise hover windy glide aloneMove waive tether shiftAction barred noFallProne noFallLoss stillForm keenWake init venom venomAdv poisonExplodes noAllyMove`. Search for `k: '<name>'` in `src/engine/` to see when each is asked.

## 6. Triggers

`{ at, who?, within?, if?, once?, may?, cost?, do }`. `who` is whose event: `self` (default), `ally`, `enemy`, `any`, `allyOrSelf`. `within` is in inches from the holder. `may` asks the holder's controller, with that text on the button. Monsters always say yes.

| Hook | Subject (`it`), then `tgt` | Facts |
|---|---|---|
| `battleStart battleEnd roundStart roundEnd partyPhaseStart partyPhaseEnd monsterPhaseStart monsterPhaseEnd` | everyone | |
| `actStart actEnd` | who activates | |
| `attackDeclared attackRolled attackCrit attackMissed attackDone` | attacker, first target | `amount` = total, `e('r')` = 1 for a Critical Hit, `e('zero')` = how many were reduced to 0 HP (`attackDone`) |
| `attackDamaged dealtDamage` | attacker, victim | `amount` = final damage, `dtype`, `e('crit')`, `e('zero')`. `dealtDamage` is every Source, `attackDamaged` attacks only. |
| `damaged` | victim, attacker | the same |
| `lostHp healed` | who | `amount` |
| `zeroBefore zeroAfter defeats wounded died` | who falls (`defeats`: who did it) | |
| `blocked dodged parried` | the defender, `by` the attacker | |
| `checkRolled checkPassed checkFailed checkCrit` | who rolled | `ab`, `against`, `e('nat')` |
| `castDeclared castDone castFailed critCast bloodPrice scrollRead itemUsed` | the user | `e('tier') e('trad')`, `kind` = the Power's id |
| `moveStart moveStep moveEnd enters leaves teleported` | who moves | `kind` = mode, `amount` = inches, `e('moved')` = squares |
| `forcedEnd collided fell` | who was moved | `amount` = inches |
| `condGained condEnded hiddenLost` | who | `cname` |
| `apSpent reactionUsed interacted pickedUp dropped claimed extracted` | who | |
| `woke summoned placed attached removed` | who | |
| `venomed` | attacker, victim | `amount` = damage of the coating, `e('poison')` = its poison part, `e('zero')` |

`attackRolled` is the place for `extra` damage: it runs after the roll and before mitigation. "When this attack damages a target" is `attackDamaged`. A trigger that resolves "after the attack" is `attackDone`.

## 7. Targets

`{ t, n?, upTo?, who?, range?, los?, if?, near?, shape?, hits?, label? }`

- `t: 'unit'` with `who`: `enemy ally allyOrSelf any other monster hero corpse`. `range`: inches, `'melee'`, or `'global'`. `upTo` allows fewer. `near: [0, 6]` means within 6" of the first choice.
- `t: 'area'` with `shape`: `{ cone: 4 }`, `{ line: [6, 1] }`, `{ burst: 2 }`, `{ aura: 3 }`, `{ rect: [2, 2] }`, a `range` for the origin, and `hits`: whom it affects. An Aura around the user has no `range`.
- `t: 'point'` and `t: 'square'`: a place. `t: 'item'` and `t: 'object'`: `if` sees `n('item')`, `$ikey`, `$slot`, `n('held')`, and `$okey`, `$okind`.
- `t: 'self'`: no choice.

## 8. Ops

The full list with every argument is `Op` in `types.ts`.

- `damage { to, roll, type, also?, half?, if?, ignoreAv?, as?, sep?, noDodge? }`: goes through Reactions, AV, and types. A Power or scroll rolls once for all targets. `half: 'in($ok, tgt)'` halves it for those.
- `lose` is HP loss (no mitigation). `heal`, `thp`, `ap`, `nrg`, `luck`.
- `cond { to, c, d?, until? }`: without `until`, the condition's own printed duration. `uncond { to, c: name | list | 'negative' | 'any', n?, may? }`.
- `check { who, ab, pass?, fail?, crit?, fumble?, adv?, dis?, against?, as?, terrain? }`: `ab` is one ability, a list, `'best'`, or `'cast'`. `as: 'x'` saves who passed in `$x` and who failed in `$xFailed`. Monsters fail every Check but a Terrain Check without rolling (9.1).
- `push pull slide { to, d, from?, dir?, collide? }`, `shift move { who, d, may?, toward?, away?, noReflex? }`, `teleport { who, d, near?, may?, to? }`.
- `attack { who, at, how?, count?, adv?, dis?, noAbility?, chain?, mods?, may? }`: a granted attack. `$killed`, `n('hit')`, and `n('crit')` hold the result.
- `grant { to, rule, until?, v? }`: an ongoing effect. Name the inner rule: the name is what stacks and what the player reads. `v` fixes numbers now: `v: { n: '1d4' }`, read as `v('n')`. `revoke { to, rule }` ends one.
- `zone { at: 'area' | 'point' | who, shape?, rule, until?, name?, light?, dark?, cover?, hazard?, terrain? }`.
- `summon`, `remove { who, how }`, `wake`, `endAct { who, skip? }`, `extraAct`.
- `if`, `each { of, do }`, `repeat { n, do }`, `choose { title, opts }`, `may { label, cost?, do, else? }`, `pickUnits`, `pickSquare`, `table { die, rows }`, `set { key, v }`.
- `extra`, `survive`, `nowound`, `reroll`, `use`: only inside the hooks that the type comments name.
- `coins`, `treasure`, `item`, `note`.

`until`: `roundEnd` (default), `nextRoundEnd`, `nextRoundStart`, `actEnd` (the holder's current or next activation), `nextActEnd`, `nextActStart`, `ownActEnd`, `ownNextActEnd`, `ownNextActStart` (of the maker), `adventure`, `source`, `zone`.

## 9. Powers

`{ target?, do, harmful?, affects?, react?, crit?, emp?, opts?, if? }`

- `crit` chooses the general result of a Critical Cast (8.2): `'damage' | 'heal' | 'buff' | 'control'`, or the Power's own rider as a list of ops, or `'none'`. Left out, it follows from the ops.
- `emp: [{ nrg, label?, do?, set?, target? }]`: `set` changes named numbers that the program reads with `n('dice', 2)`. `do` runs after the main program. `emp` is the number of the option in use.
- `affects: ['enemies(tgt, 2)']` names others that it will affect, so that they can react in time.
- A Reaction Power has `react` with `on`, `if`, `effect`, and so on, and its `do` runs after a successful Casting Check.

## 10. Reactions

`{ id, on, cost, if?, protects?, who?, commit?, effect?, do?, after?, limit?, target? }`

- Windows: `redirect declare cast resolve leave shift enter check blood zero actStart actEnd defeat`.
- `protects`: whose one protective Reaction it uses (`self`, `choose` with `who`, or `none`).
- `effect`: `cancel`, `redirect`, `reduce { roll, types?, for? }`, `ward` (ignores the conditions and forced movement), `reroll`, `dodge`, `block`, `parry`.
- `commit`: the cost is held until that moment comes, and released if it does not.
- `after`: resolves when the Source is finished.

## 11. Custom handlers

Use them for what is truly unlike anything else. An op is a frame handler with steps:

```ts
export default {
  ops: {
    trickName(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self];
      switch (f.step) {
        case 0: f.step = 1; return g.ask(u.side, 'pick', u.id, 'Which?', [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]);
        case 1: { const p = take(f) as string[]; /* ... */ return g.pop({ names: { got: 3 } }); }
      }
    },
  },
  fns: { outnumbered: (c: ECtx, a: Uid) => count(c.s, 'enemies', a, 2).length >= 3 },
} satisfies CustomFile;
```

- Never call another handler directly if it can ask something. Push a frame (`g.push('attack', {...})`), set `f.step`, and return. Its result is in `take(f)` at the next step.
- `g.pop(x)` ends the handler. `names` in the result are saved for the program that called it.
- All randomness goes through `g.roll` and `g.rd`. State holds plain data only.
- A new question for the engine to ask needs a change in `src/engine/`. Do not make it yourself: write the exact place and the line in your report under **Engine requests**, write your spec as if it were there, and mark the entry `implemented`.

## 12. Tests

One test at least for each entry, named `<id> (<line>): what it checks`, and one for each condition, limit, or exception in its text. Use scripted dice, and ask for the number that the text gives, worked out by hand in the test.

```ts
beforeAll(async () => { await ready('<batch>'); });
it('gen.sentinel (2661): reacts to a Shift only once each round', () => {
  const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], rules: ['gen.sentinel'], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }, B: { m: 'mon.goblin' } } });
  t.start('A').dice([10, 5, 'Longsword']).act('attack:0', 'B');
  expect(t.u('B').hp).toBe(7);
});
```

- `who`: `hero` (printed profile id), `m` (Monster or Summon id), `plain: [STR, DEX, INT, SPI]` (20 HP, no gear), `rec` (`items`, `talents`, `powers`, `lvl`), `rules`, `side`, `cond`, `hp`, `av`, `nrg`, `group`, `asleep`.
- Buttons: `move shift attack:<w> attack:<w>:thrown attack:0+1 nat:<id> push trip:<w> power:<id> item:<i> ability:<path> interact:<obj>:<path> stand hide wait douse spot reload:<w> bandage gear end`. The path of an ability is `<id>#act.<act id>`. Options: `{ opts: ['two', 'sweep', 'type:fire', 'emp:0'] }`.
- `t.no(button, ...targets)` gives the reason why something is not legal, or `null`.
- Reactions and other questions are declined unless you line up an answer with `t.say('react.dodge')` first. `t.asked` holds what was asked, and `t.stop = true` lets you answer by hand.
- `t.dice([10, 5, 'Longsword'], ...)` scripts the coming rolls: die, face, and a word of the reason. From then on an unscripted roll fails the test. `t.free()` goes back to seeded dice, and `t.left` is how many are unused.
- Terrain letters are lower case or digits: `# c i o d n s x ~ = / 1 2 3 4 w h`. Capitals are combatants.
