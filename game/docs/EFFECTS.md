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

**What the data already does.** The adapter (`src/data/adapter.ts`) reads the statistics: weapon dice, traits as names (a material printed among them works like the quality: the Elven Bow needs 1 DEX less), AV and AD of armour, costs, ranges, Tiers, Monster attacks, `Immune`, `Resistant`, and `Vulnerable` lines, and plain numbers of items. Check before you write, or you will count something twice: `node tools/entry.ts` shows what a profile already has.

## 2. Which shape

| The entry is | Write |
|---|---|
| A talent, trait, quality, special item, condition, Injury, weather, Monster ability, or anything that is simply true or waits for a moment | `rules[id]`: a `RuleSpec` with `mods`, `on`, `acts`, `reacts`, `aura` |
| A Power or scroll | `powers[id]`: a `PowerSpec`. Costs, range, Tier, and Tradition come from the data. A scroll that casts a Power needs nothing unless its text differs. "Can be cast only once per round" is `limit: 'round'`. |
| A potion, tool, or anything used from the bag | `uses[id]`: an `ActSpec` |
| A poison | `rules[id]` with `venom` mods and `venomed` triggers. The button is made for you. |
| An oil, or another coating that lasts | `rules[id]` with plain mods (`dmg`, `dmgType`), and `uses[id]` with the op `coat` |
| A choice made when an attack is declared | `atkOpts: [{ id, label, if?, limit? }]` in the rule, and mods or triggers that ask `pick('id')` |
| A named ability with a cost | an `act` inside the rule |
| A named ability that casts a Power at its own cost | an `act` with `power: { p?, with? }`, its `cost` in the place of the printed one, and `do: []`. Each Power that fits gets a button that aims like the Power, and Empower adds its own NRG. `with` and `p` are explained at the op `cast`. Spell Echo (3034): `power: { with: "e('tier') == 1 && e('trad') == 'arcane' && e('done') > 0 && !e('again')" }`, `cost: { ap: 1, nrg: 2 }`. Deep Elf Magic (2355), for one that the Hero need not know, and which may be a Reaction: `power: { p: "self.x('pick:anc.deep-elf.deep-elf-magic')" }`, `cost: { ap: 1, luck: 1 }`, `limit: 'round'`. `p` gives an id or the short name that Hero creation keeps (`'spell-shield'`), and the act offers a Reaction Power at its trigger by itself |
| A Reaction | a `react` inside the rule, or `react` in the Power |

A rule in the bag of a combatant counts while they carry it, but a poison or an oil speaks only from the weapon that it is on. A worn or wielded item's rule counts while it is equipped. A rule printed on a weapon speaks only for attacks made with that weapon. A trinket or other item that is a mundane weapon with a rule of its own (Heirloom Shortsword, 2187) has a line in `BUILT` in `src/data/adapter.ts`, and its rule is a plain mod.

## 3. Who is who

In every expression and in every `to`, `who`, and `of`:

| Role | In an ability or a Power | In a trigger (`on`) | In a mod |
|---|---|---|---|
| `self` | the user | who holds the rule | who has the modifier |
| `tgt` | the first target, or whom an op is acting on now | the other one in the event | the other one: target of the attack, or attacker for defence keys |
| `by` | the user | who caused the event | the attacker or source |
| `own` | the user | who made the rule (caster of an ongoing effect) | the same |
| `it` | the current item of `each` | the combatant the event is about | |

- `t0` to `t9`: the chosen targets of each `TargetSpec` in order, and `t0.first` and `t0.rest` when it chose several. `area`: everyone in the area who is hit. `$name`: saved by `as`, `pickUnits`, or `set`. `tgt.maker` (whose Summon it is), `self.primary`, and `self.lastHit` are somebody too.
- `targets` (whom the current attack or Power chose: all of them, so an `extra` for a Sweep goes `to: 'targets'`) and `affected` (those caught in its area as well).
- `passed` in a trigger on `moveEnd`: everyone whose space they moved through. `passed(adj)`: everyone they came adjacent to.
- Several with `+`, each once: `to: 't1 + t2'`, `to: 't0 + $near'`. In a Power that is one roll for them all (8.2), and one op for each would be a roll for each.
- Queries: `enemies allies alliesOrSelf others any heroes monsters koAllies deadAllies held (centre, distance?, los?, filter?)`. The distance is in inches, `adj` for adjacent, or `melee` for the melee distance of the attack. **A bare 1 is 1" on the grid, which a diagonal neighbour is not (1.5"). "Adjacent" is `adj`.** The filter sees each candidate as `it`: `allies(self, 8, it.key == 'mon.orc')`. "In LOS" at any distance is `enemies(self, 99, los)`. A Hero at 0 HP counts (461). `enemiesUp alliesUp heroesUp` leave them out, and `koAllies` are only they. Without a centre: `all() heroes() heroes(0) heroes(1) monsters()`, for rules that nobody holds (`0` and `1` are the parties).
- `nearest(<query>)`: the nearest of them, with the filter first: `nearest(enemies(self, 8, los, !it.prone))`. A tie is rolled (664), and a Monster settles one among its enemies by lowest HP and most recent attacker (7683). Two ops may meet two different ones, so write several about the same one as `each { of: 'nearest(...)', do }` with `it`. When a player may choose among equals, use `pickUnits` with `if: 'nearest(self, tgt)'`.
- In triggers of zones, weather, scenario rules, and Auras, `self` (zones, global rules) or `it` (Auras) is the combatant that the event is about.
- `hit`: everyone whom the current attack or Power has damaged, on their feet or not. `enemies(hit, 6)` goes round each of them, and `enemies(targets, 6)` round each target.
- An op with several combatants in `to` runs its `if` and its dice expressions with `tgt` set to each in turn.

**Places.** Where an op takes a place (`from` of push, pull, and slide, `toward` and `away` of shift and move, `of`, `near`, and `to` of teleport, `at` of zone, area, terrain, summon, and wake), and as the centre of a query, these stand beside every combatant word:

| Word | Is |
|---|---|
| `t0`, `$name` | the square chosen by a `t: 'square'`, `'point'`, or `'area'`, or saved by `pickSquare`. `point` is the first of them. |
| `sq:tgt` | where they stand now, or stood when they were reduced to 0 HP and removed: "all enemies within 2" of the target" is `enemies(sq:tgt, 2)` whether it lives or not. An Aura zone `at: 'sq:tgt'` stays there, and one `at: 'tgt'` goes along. |
| `obj`, `obj:lodestone` | the object at hand, or the nearest with this key or kind. If somebody carries it, where they are. |
| `v:at` | a place that `grant { v: { at: "at('obj:chime')" } }` has kept on the rule |
| `mark:altar` | the nearest square of this mark or zone of the map |
| `terrain:dangerous` | the nearest terrain with this tag or label |
| `edge:nearest`, `edge:random`, `centre` | of the battlefield |

`any(obj:lodestone, 4)` is everyone within 4" of it, and `allies(t0, 6)` your allies around a chosen point: sides around a place are those of `self`. In an expression a place stands in `at(...)`: `dist(tgt, at(t0)) <= 1`, `adj(tgt, at('mark:altar'))`, `at('terrain:dangerous') < 0` (there is none). `$sq` is a place as it is: `dist($sq, tgt)`, `terrain($sq, 'cover')`.

## 4. Expressions

Small, closed, and integers only. `/` rounds down. An unknown name fails.

- **Members** (`tgt.hp`): `hp maxHp thp ap nrg luck lvl wounds STR DEX INT SPI dexMod sz spd`; kinds `hero hireling summon companion monster boss npc`; types `living undead construct fiend fey beast celestial tag('x')`; every condition by name (`tgt.prone`), `flies` (has a Fly Speed, or is in the air), `climbs swims` (has such a Speed), `maker` (whose Summon: `it.maker == self`), `flying` (a Move with Fly is under way), `spent` and `spentOn('move')` (AP in this activation, on `move shift attack push trip power scroll item ability interact stand hide spot reload wait react`), `engaged acting acted awake carrying bloodied hurt inPlay chain swimming hiddenOrInvisible`, `metalChest` (metal armour on the chest), `metal` (metal anywhere on them), `shield chest` (wears one), `weapons hands twoHanded` (how many weapons, hands in use, and a weapon in both hands), `light` (carries a light), `reach hideDist` (inches), `bears('totem')` (carries the object of this key or kind); `used('key') x('key') cls key side group z`.
- **The Source** (`atk.`): `melee ranged thrown weapon power scroll ability item hazard spell area harmful damaging type tier trad crit tm nth reflex reaction unarmed light total base dealt targets ent primary offhand twoHands physical hasType('fire') trait('heavy') metal magical free dodged blocked parried hiddenAtStart moved`. `atk.attack` is true for any attack, and `atk.weapon` is false for a natural attack. `free` is a free attack (3405). About the weapon: `primary` (the Primary Weapon), `twoHanded` (it needs two hands: not a Versatile one held in both), and `ab` (`'STR'` or `'DEX'`). About one combatant: `atk.at(tgt)` (is it a target?), `atk.dealtTo(tgt)`, and `atk.parriedBy(tgt)`. `atk.reacts('react.parry')`: is this Reaction one of those against it? `atk.tg` and `atk.aff` are lists for `in(atk.tg, self)`: whom it chose, and everyone it affects. `atk.of('power')`: the kind of entry it comes from, `attack power scroll special potion poison gear trinket weather ability`, so that the zone of a Power is still a Power, and `special` is a special item. `atk.exploded`: dice that exploded. `atk.causes('condition')`: could it do this to others in the form that was chosen? `condition` is any negative one, `force` is forced movement, or name a condition. Of an attack it looks at the traits and at the user's own rules. `atk.hasType` knows a type that was chosen or that a rule changes, but not one that is rolled later. `atk.tag('sound')`: what the text says that it is (`tags` of the Power, the act, the rule, or the op `area`): `explosion sound speech tremor stone`. `atk.weather`: it comes from the Weather or a climate rule. `atk.hiddenAtStart` is about the Hidden condition when the attack was declared, also for whoever is Invisible as well, and `self.hidden` is about now.
- **Functions:** `dist(a,b) adj(a,b) los(a,b) cover(a,b) higher(a,b)`, `ally(a,b) enemy(a,b) allyOrSelf(a,b) same(a,b)`, `has(a,'id') cond(a,'prone')`, `has(a,'id',self)` (only a copy that `self` made: a mark), `count('enemies',a,3)` (kinds, distances, and a filter as in a query: `count('allies', self, adj, it.undead)`), `nearest(self,tgt)` (nobody of their enemies is closer), `allyOn(self,tgt)` (engaged by an ally of `self`), `pack(self,tgt)`, `min max floor half ceil(a,b) abs`, `v('name', default)` for numbers fixed on the rule, `n('name', default)` for saved numbers and the size of saved lists, `e('key')` for facts of the event, `in(list, a)`, `first('round','key')`, `damagedBy(a,b)` (damage that `b` did to `a` in the battle, or with a third argument `'round'` or `'act'`), `item(a,'gear.lockpicks')` (how many they carry), `canHide(a)` ("if you then meet the conditions to become Hidden"), `grounded(a,b)` (both stand on ground, with no gap between), `resists('move')` and `about('lock')` (see Checks below), `lit(a)` (`'gear.torch'`, or `''`), `holds(a,'melee')` (a weapon in hand, by `melee`, trait, damage type, or id), `wpn(n('item'),'blunt')` (the same for the item in a filter), `knows(a,'divine',1)` (Powers of a Tradition or `'any'`, of one Tier if given), `been(a,$sq)` (stood there this round), `inMark(a,'altar') nearMark(a,'altar',1)`, `run(a,b)` (inches of the longest straight run toward `b` in this activation, and `run(a,b,'act')` with the Move action alone: "after using Move to move at least 3" in a straight line toward the target"), `tagged('heat')` (of what the Source or the condition comes from: the `tags` of a rule or a Power, `explosion sound speech tremor stone heat cold gas smoke`, or the labels of a dangerous place on the map), `climate('mire')`, `terrain(a,'natural')` and `nearTerrain(a,'any',2)` (see Terrain words below), `below(a,b)` (they share a square: for what hangs overhead), `sees(a,b)` (LOS, and neither Hidden nor Invisible to `a`), `inReach(a,b)` (within the melee distance of `a`), `objs('orb')` (how many are in play), `nearObj(a,'orb',1)` (within 1" of one of them, and `adj(a, at('obj:orb'))` for adjacent), `lastTo('totem','round')` (who last Interacted with it, in this round, or -1), `inZoneOf(a,'Name')` (in a zone of this name or entry), `scen('key')`, `pick('option')`, `fn('custom', ...)`.
- **Constants:** `apl size round scale pve dark amount kind ab against cname dtype emp`. `size` is Party Size and `scale` is Boss Scale. `dark` is true while the whole battlefield is in Darkness.
- **Terrain words** (`terrain(a, ...)`, `nearTerrain(a, ..., inches or 'adj')`, `where`, `if`): the types `open cover impassable blocking`, the tags `natural difficult dangerous slippery shallow deep pit stair door bridge climbable flammable breakable indoors`, `water` and `ice`, a label of the map (`'rocky'`), and `any` for a terrain piece as against bare ground. Several words are any of them: `terrain($sq, 'open cover')`. A fourth argument of `nearTerrain` leaves out the ground and the piece that they stand on (7112).
- **Dice:** `2d8 + INT`, `(self.lvl)d6`, `1d(v('d'))`. `STR DEX INT SPI LVL` alone are those of `self`.

## 5. Mods: answers to questions

`{ q, v?, type?, if?, once?, uses?, min?, may?, stack? }`. Numbers add up, flags are true if any mod says so, and same-named copies count once (2.1.2). `v` may be a number, an expression, or dice where the table says so. `if` sees the Source and the other combatant. `once`, `uses`, `min`, and `may` are explained under Limits below.

**Same-named copies** (500): one instance does all that it says to a combatant, and the others nothing: its mods, and what its triggers do to that combatant, whether they come from an Aura, a zone, a `within` at a moment of the round or of a movement, or the combatant itself. An entry with an Aura or a `within` goes by its printed name, any other rule by its id: give both a `name` if two entries print one effect. What an ability does for its holder, and what somebody may choose to do, is their own. The strongest copy counts, then the one that lasts longest, then the latest. The engine compares the first number of a rule (in `v`, the mods, the Auras, or the triggers): **write `strength` when another number decides**, and `stack: true` when the text says that they add up. A `size` mod works in a `grant` only.

| Keys | Meaning |
|---|---|
| `speed speedMax speedMin speedHalve` | inches; cap, floor, halved. They change every mode of movement (R-220). The Max Speed of armour, which is in the data, caps the ground Speed alone. |
| `av ad shieldAv` | plain AV, extra Chest AD dice, shield AV. Item bonuses obey 7.4 by themselves. |
| `hpMax nrgMax luckMax apMax str dex int spi size` | statistics |
| `fly swim climb burrow` | movement modes in inches (0 or no `v`: at ground Speed). `climb` climbs freely, and its Checks succeed. Whoever is in the air when the rule with `fly` or `hover` ends falls by itself. |
| `sight` | LOS is at most this many inches. `perception` for Monsters. |
| `hideDist light` | Hide distance (`by` is the enemy: `{ q: 'hideDist', v: 0, if: 'cover(self, by)' }`), light radius |
| `darkvision superDark blindsight` | inches, see Sight and Hidden below |
| `reach reachPlus range rangeSet rangeMax` | melee distance; inches added to it; `+` to range; a new range; a cap |
| `check` (`type` = one ability), `checkAdv checkDis checkAuto dodge cast castAdv castDis` | Checks. `kind`: `cast dodge climb jump terrain slip push trip spot interact check`. What it is made against: see Checks below. |
| `critCast` | `v: 20`: a Casting Check that passes with a total of 20 or more is a Critical Cast, but never on a natural 1. No `v`: it is one whatever the die shows, and a natural 1 does no harm. "When you cast an Arcane Spell, you may treat its Casting Check as an automatic Critical Cast" is a trigger on `castDeclared` with `may` and `once`, which grants the rule `until: 'source'`. |
| `noLose` | `v` = `ap`, `nrg`, or `ap nrg`: no effect takes them away. Costs are paid as always. |
| `dmg` | flat or dice, with `type` or the primary type. Does not crit or explode when dice. `'-1d6'` takes a die off, to a minimum of 0. |
| `bonusDice` | non-exploding dice of a type |
| `baseDice` | extra base damage dice of the weapon: they crit and explode |
| `dieStep setDie` | die size up or down the ladder 2, 3, 4, 6, 8, 10, 12 |
| `critOn` | how many faces below the maximum also crit |
| `dmgAdv dmgDis` | Advantage and Disadvantage on the damage roll |
| `noAdv noDis` | no Advantage, no Disadvantage, on Checks and on damage rolls. `v` names causes (`cover elevation prone multiple blinded weakened frightened invisible hidden water sweep reflex shaken level access push trip entangle`, or the name of a rule in lower case), and without `v` it is every cause. "Your ranged weapon attacks do not have Disadvantage from Cover within 12"": `{ q: 'noDis', v: 'cover', if: 'atk.ranged && atk.weapon && dist(self, tgt) <= 12' }` |
| `checkNat` | the d20 of the Check is not rolled: it counts as this natural number |
| `noCrit noExplode rerollOnes bumpDie maxDie dmgType noChain attackMax` | as named; `rerollOnes` `v: 'all'` for every 1; `maxDie` counts n retained dice as maximum |
| `ignoreAv` | a number, or no `v` for all |
| `sureDmg` | so much of the physical damage gets past any AV: "the DEX modifier ignores AV entirely" is `v: 'self.DEX'` |
| `rerollLow` | every damage die that shows `v` or less is rolled again once, bonus dice too |
| `finalDmg` | added to what each target suffers, after AV, Resistance, and halves, never below 0. `dmg` comes before them, and once for a shared roll. With `next`, one attack on several targets is one use. |
| `heal` | HP that the holder's healing restores in addition, for each who is healed (`tgt`). Dice are rolled once for each healing roll. `if` sees `atk.` and `e('ent') e('what') e('trad') e('tier')`. |
| `ignoreCover` | one or more of `'through' 'area' 'units' 'veil' 'dark'`, or no `v` for `'all'`: every Cover but that of Darkness, which is `'dark'` (R-219). `'through'` is LOS through Cover Terrain. |
| `gearOff` | `v` = what does nothing for the holder: `chest shield hands weapons`, or `armour` (Chest and shield protect nobody and still weigh on them), and `wards`: AV, AD, reductions, Resistance, Immune, and worse attacks against them that a Power or scroll gives. "Cannot benefit from armour, shields, or Power-based protection" is `v: 'armour wards'`. No `if`: grant the rule instead. |
| `dexPen` | added to the DEX Pen of Chest armour, never past 0. `e('str')` = its STR Req. |
| `ignoreResist ignoreImmune ignoreElev` | the first two: `v` = types of the holder's damage, or `'all'` |
| `defAdv defDis defDmg defCrit defNoCrit` | read on the target, about damage rolls against it. When one roll strikes several, `defDmg` counts for its holder alone. |
| `defNoRider` | read on the target: a Critical Hit has no universal rider (5.3), and with `v: 'all'` no other Critical Hit effect either: `atk.crit` is false about them. Exploding dice stay, and `defNoCrit` takes those away too. |
| `defAv defAvMult` | AV against this Source only: `{ q: 'defAv', v: 2, if: 'atk.ranged' }` |
| `dropExplode` | read on the target: the attack loses this many dice that came from explosions, the highest first, or with `type: 'first'` the first to explode |
| `maxAd` | every AD die, and every base die of a Parry, counts as its maximum. With `once`, only a roll that has such a die spends it. |
| `reduce` | flat or dice, `type` = types separated by spaces or `physical`; `type: 'half'` halves the final damage, with the coating of the weapon. `e('what')` is the cause, as for `condImmune`. |
| `reduceLoss` | less HP loss, with the same `e('what')`: "when terrain or weather would cause damage or HP loss, reduce it by 1, once per round" is a `reduce` and a `reduceLoss` in one rule, each with `once: 'round'`. No cost is less by it. |
| `noRise` | nothing brings them back above 0 HP: no healing, no Injury, and none of their own rules (their triggers and acts) with `tags: ['undying']`. **Give that tag to every rule by which a Monster returns to play or stays in it at 0 HP** (a trigger with a `survive` counts without it). |
| `noRemove` | no effect takes them out of play while they have HP left |
| `resist immune vulnerable` | `v` = damage types, or `'all'`, with `if` |
| `condImmune` | `v` = condition names. It is asked with the Source, `by`, and `e('what') e('ent') e('how')` (see `condGained`), as `noProne` is: "terrain cannot make you Immobilized" is `{ q: 'condImmune', v: 'immobilized', if: "e('what') == 'terrain'" }`. For `hidden` it takes the condition away as well. |
| `condWard` | an enemy effect gives none of its conditions. "The first time each round an enemy effect would give a condition": `{ q: 'condWard', once: 'round' }`. A condition that would not take hold anyway does not use it. |
| `untargetable cover noCover` | by whom, through `if` (`by`, `tgt` = who looks, `atk.` for an attack). `untargetable`: `e('kind')` = `enemy ally self`, with `e('what') e('ent') e('harmful') e('tier') e('trad')` of the effect. `noCover`: `e('from')` = `terrain space unit dark rule`. |
| `noAct noReact noReflex noAttack noPower noHeal canReact noShield` | permissions. `noAttack` asks with `e('how')` = `melee ranged thrown`, and `noPower` (`v` = traditions) with `e('harmful') e('tier') e('trad') e('scroll') e('ent')`. |
| `canParry` | may Parry melee attacks with this weapon. `v: 'ranged'`: a weapon that can Parry may do so against ranged attacks too. |
| `canBlock` | `v` = damage types that a Block may also be used against. It reduces no more than before. |
| `noBoon` | gets nothing out of what the ally `by` does: no mods, HP, AP, NRG, Luck, or temporary HP, and no end of a condition. `if: 'dist(self, by) <= 6'` |
| `noUse` | `v` = actions that cannot be taken: `move shift attack push trip power scroll item bandage ability interact gear stand hide wait douse spot reload`, or `free` for every 0 AP action, and the Reactions `block parry dodge reflex` (`if: 'atk.ranged && atk.weapon'`). `gear` is a change of what they hold ("cannot equip items"), and `interact` covers it, as it covers `bandage`: Bandages and a Healer's Kit, from the bag (`item`) or by hand. |
| `steer` | in an effect on somebody of another party: whoever made it decides for them, in their own activation. `v` is what: `path` (where they move), `targets` (of attacks, Powers, and Special Abilities, whatever the Target Priorities say), or `attacks` (a Monster: one movement and one attack step of the user's choice, in place of the script and its AI Steps). Never into Dangerous Terrain or off the battlefield, and they still attack only their own enemies (R-13). Dominate Beast: `v: 'path targets attacks'`. Mass Domination: `v: 'path targets'`. Mind Control: `v: 'path', once: 'next'`. "During their next activation this round" is `until: 'nextActEnd'` with `if: '!tgt.acted'` on the `grant`. A whole Group: `to: 'monsters(tgt, 99, it.group == tgt.group)'`. |
| `noAiSteps` | a Monster uses none of its AI Steps, and its script goes on with the next instruction (5618). Usually `until: 'nextActEnd'`. "Cannot use Special Abilities" (4385) is `noUse` with `v: 'ability'`: neither AI Steps nor activated abilities, nor those at the start of its activation. What is passive goes on (R-101). |
| `barRx` | what others cannot answer the holder's attack, Power, or ability with: `v` = `block dodge parry reflex`, `damage` (whatever would reduce, prevent, redirect, or negate damage), or `all`. `{ q: 'barRx', v: 'all', if: "atk.weapon && self.hidden" }` |
| `noGain` | `v` = `ap nrg luck thp`. HP is `noHeal`. |
| `noContest` | does not count for objectives, and carries none |
| `noMove noShift noTeleport noForced noJump noClimb noProne noProvoke noTerrainCheck` | what cannot happen, or need not be rolled. The first four ask who and why: see Movement below. |
| `ignoreTerrain waive allDifficult` | what Difficult and Slippery Terrain do to the holder, see Movement below |
| `shun leash barred` | where the holder cannot willingly go, see Movement below |
| `forcedOn forcedBy` | inches added to a Push, Pull, or Slide, see Movement below |
| `moveThrough` | `'all'`, `'thin'`, or enemies |
| `ignoreHazard jumpFree climbFree` | `jumpFree`: inches of a Jump without a Check. `climbFree`: `'cheap' 'sure' 'any' 'all'` |
| `tripSize spotRange noSpot` | Sizes above their own that they can Trip; inches of Spot in place of 12; on a Hidden combatant, who cannot Spot them (`tgt` looks): `{ q: 'noSpot', if: 'dark(self) && !adj(self, tgt)' }` |
| `seeInvisible seeHidden noHiddenAdv hideAnywhere noHide stayHidden sightFree ignoreBlind` | see Sight and Hidden below |
| `costAp costNrg costBlood standCost` | change of a cost, with `min` for "to a minimum of". `e('kind')`: `power scroll empower ability react trigger may`, a Reaction's id (`react.dodge`), or an action (`move push trip stand ...`), with `e('ent') e('tier') e('trad')`. What it does: `e('damaging') e('heals') e('cures') e('harmful')` (`cures`: it ends conditions). What it costs before any change: `e('ap') e('nrg')`. For `costBlood`: `e('blood')`, and `e('ok')` if the Casting Check succeeded. |
| `venom` | damage of a coating |
| `coins treasureAdv` | rewards |
| `rangeMult` | the listed range is multiplied: "double the listed range of sounds" is `{ q: 'rangeMult', v: 2, if: "atk.tag('sound')" }` |
| `noWeather` | the Weather, the Cavern Condition, and every rule of a scenario with `tags: ['climate']` (Intense Cold, fatigue) do nothing to them (4864). `v`: only one with this word in the `tags` of its rule: `ice sand heat cold thirst fatigue`, and `thirst` is whatever a Waterskin negates (4664). `type`: only a part of it: `speed` (4859), or `aim`, its Disadvantage on damage rolls (4860, with `sightFree`). Against its damage alone: `{ q: 'immune', v: 'ice', if: "atk.weather && atk.tag('cold') && atk.total <= 1" }` (4665). Terrain that it has made stays terrain. |
| `noSpace` | takes up no space: blocks no movement, gives no Cover, and others may stand in its squares. No `if`. "Only a combatant directly below" is `{ q: 'noAttack', if: '!below(self, tgt)' }`. |
| `handsMax interactReach` | hands that they can use (1829), and inches added to the distance of Interact, with `e('okind')` |
| `unaffected` | nothing that this Source does has any effect on them: `if: "atk.power || atk.scroll || atk.of('special')"` (12583) |
| `castDisOn rerollHigh` | Disadvantage on the Casting Check of whoever (`tgt`) targets or includes them (14365), and a d20 that shows `v` or more is rolled again, and the lower result counts (14594) |
| `noWake aiCloser` | they do not wake `tgt`, or on a Monster, `e('why')` = `near seen noise damaged` does not wake it (11537), and inches that they count as closer to a Monster that chooses its Primary Target (2180) |
| `custom` | a question that has no key: `{ q: 'custom', if: "e('k') == 'name'" }` |

Questions already asked through `custom`: `noFatalDeadly masterAd:chest masterAd:shield parry parryFoe returns noSweep reflexPlain offhandDice keepThrown injury readsScrolls moreScrolls castInMetal luckAdv may:interact may:spot may:hide may:push may:trip may:carry mayLeave leap jumpRise hover windy glide aloneMove tether shiftAction noFallProne noFallLoss stillForm keenWake init initAdv initTwice initSkip venom venomAdv poisonExplodes poisonOnes siege noAllyMove`. Those of Initiative ask for a side with `e('side')`: `init` (a bonus), `initAdv` (Advantage on the roll), `initTwice` (two rolls to choose from), and `initSkip` (no PvE Initiative: the Party Phase is first). `poisonExplodes` and `poisonOnes` (a 1 is rolled again) are asked of whoever applied the poison or caused the Poisoned condition, and `siege` is double damage to objects with HP. Search for `k: '<name>'` in `src/engine/` to see when each is asked. `luckAdv`: a reroll that the holder pays with Luck has Advantage and no Disadvantage (`e('kind')` = `check damage`).

### Checks

Mods and triggers about Checks see these facts. An author of the *effect* writes nothing for most of them: they are read from its program.

- `resists('x')`: what the one who rolls resists. Every condition, damage type, and forced movement that its `fail` or `$xFailed` brings, a condition that its `pass` ends ("resist or remove Frightened"), `poison` with `poisoned` and `fire` with `burning`, `move` (forced movement), `choice` (forced attacks and targets), `area` (an Area of Effect, a Dodge from it included), and what calls for it: `attack power scroll item ability hazard weather terrain fall trip condition rule`. What nobody can read stands in `against` of the op: `smoke wind water illusion gas lift pray escape entangle`, or any word above. "INT and SPI Checks to resist enemy Powers and magic items": `{ q: 'checkAdv', if: "(ab == 'INT' || ab == 'SPI') && (resists('power') || resists('scroll') || resists('item'))" }`.
- An Interact (`kind == 'interact'`: the program of an object, Bandages, or an act with `interact: true`) resists only what its `against` says.
- `about('x')`: what it is about, from `about` of the op, and the kind and the `tags` of the object: `mechanical magical lock force door chest trap hazard objective object clue inscription track beast monster lever mark wound sight hearing speech search`. `about: 'sight'` makes a Blinded combatant roll it with Disadvantage.
- "Harmful Power or Special Ability Checks against you" are those of others, so an `aura` of the holder says it: `{ q: 'checkDis', if: '(atk.power || atk.ability) && atk.harmful && atk.at(own)' }`.
- `e('okind') e('okey') e('primary')` (the object), `e('what') e('ent') e('tier') e('trad') e('scroll') e('byKind')` (what calls for it), `e('rx')` (part of a Reaction, as a Dodge is), `by` (against whom).
- A rule of a weapon speaks only of Checks made with that weapon: a Trip or an Entangle. Its Masterwork reroll (3624) comes by itself.

### Sight and Hidden

- `darkvision`: Darkness within so many inches. `superDark`: Magical Darkness too, which is that of a Monster (7765), and not of a Hero or a potion (2197, 4278). `blindsight` does all of 7726 within its distance: Darkness, Cover Terrain, mist, Blinded, Hidden, and Invisible. Tremorsense is `{ q: 'perception', type: 'sense', v: 9, if: 'grounded(self, tgt)' }`: Hidden and Invisible do not keep them from being chosen there. Where the text denies the benefit of Hidden too (4302), add `{ q: 'noHiddenAdv', if: 'dist(self, tgt) <= 14' }`.
- `sight` caps LOS. `type: 'dark'`: a cap that sight in the dark lifts. `sightFree` lifts caps and `dim` zones, but none that the holder carries, such as a poison. `ignoreBlind`: `v` = `sight` (the 2"), `dis` (the Disadvantage), or `all`.
- `ignoreCover seeHidden seeInvisible sightFree noCover` may ask `atk.`: "when that ally attacks" is `if: 'atk.attack'`.
- `stayHidden` asks with `e('kind')` for each thing that ends Hidden: `attack` (also a harmful Power or ability: `atk.`), `cover`, `near` (the Hide distance), `engaged`, `light`, and `reveal` for the last four together. `invisible` is what ends Invisible. For `attack` and `invisible`, `e('how')` = `attack power scroll item ability push trip`. "Does not end when you use Push or Trip": `{ q: 'stayHidden', if: "e('kind') == 'invisible' && (e('how') == 'push' || e('how') == 'trip')" }`.
- `hideAnywhere`: may Hide anywhere. `v: 'cover'`: only as if in Cover from everybody, to become and to remain Hidden (2851). `noHiddenAdv`, on the target: Hidden attackers gain no benefit.

### Movement

- `ignoreTerrain`: whose additional cost and whose Checks they ignore. No `v`: the cost of all Difficult Terrain. Else one or more words: `natural weather ice rain wind shallow water slippery`. `ice` is ice, snow, and frost with their Checks, `water` lifts what Deep Water does as well, and `slippery` is every Check of Slippery Terrain. "Costs and Checks caused by wind, rain, ice, and Shallow Water" is `v: 'wind rain ice shallow'`.
- `waive`: inches of additional cost that each Move ignores ("ignore the first 1""). `type: 'natural'`: of natural and weather-made terrain only. `type: 'act'`: once for the whole activation. `allDifficult`: every square is Difficult Terrain, but not in flight (R-180).
- `noMove noShift` ask with `e('act')` (the Move or Shift action, or the standard movement of a Monster), or else `e('granted')` and `by`, who grants it, and `e('how')` = `walk shift fly swim climb burrow`. `noTeleport` asks with `by`, and `e('granted')` when somebody else teleports them. `noForced` asks with `by`, `e('kind')` = `push pull slide`, and `e('ent')`. "Cannot use movement that a Talent, Power, or item grants": `{ q: 'noMove', if: "e('granted')" }`. "Cannot be moved by allied effects": `{ q: 'noForced', if: 'ally(self, by)' }` and the custom `noAllyMove`.
- `forcedOn` for whoever is moved, and `forcedBy` for whoever moves them, with the same facts. "Enemy forced movement against you is reduced by 1"": `{ q: 'forcedOn', v: -1, if: 'enemy(self, by)' }`. "When your Push succeeds, increase its distance by 1"", the action: `{ q: 'forcedBy', v: 1, if: "e('ent') == 'act.push'" }`. `type: 'may'` is "by up to".
- `shun`: no step ends closer to those for whom it is true: `{ q: 'shun', if: 'enemy(self, tgt)' }`, or `if: 'same(tgt, own)'` for "cannot move closer to this Monster". `leash`: never more than `v` inches from whoever made the rule, or from the place in `type`: `'obj:heart'` (also while somebody carries it), `'mark:door'`, or `'v:home'`, a place that `grant { v: { home: 'at(self)' } }` kept. The custom `tether` (`v: 'own'`): never farther from its maker than now. All three count for a Move, a Shift, and a teleport of their own. Forced movement is not willing.
- `barred`, in the rule of a zone: whoever makes its `if` true (`self`) cannot willingly enter, but may walk out. `type: 'avoid'`: a Monster goes round where there is a way, and otherwise up to it. What happens there is a trigger with `halt` (section 8).
- Custom questions: `hover` (may stay in the air when a Move ends), `windy` (in flight, all air is Difficult Terrain), `shiftAction` (`v` = inches of the Shift action), `noFallLoss` and `noFallProne`, with `e('d')`, the inches of the fall, and `e('moved')`, no legal space below: "falls of 6" or less if you land in a legal space" is `if: "e('k') == 'noFallLoss' && e('d') <= 6 && !e('moved')"`.

### Limits

`once` says how often a mod, a trigger, or an act (`limit`) works. The mod is used up when it has had its effect, never by a preview.

| `once` | Text |
|---|---|
| `'act'`, `'turn'`, `'round'` | once from one activation of theirs to the next, in anybody's activation, in a round |
| `'source'` | once for each attack, Power, or other Source: "once per attack, when you deal damage" |
| `'adventure'` | once for as long as the rule lasts. In the rule of a zone, "the first time each enemy enters" (each zone counts for itself). |
| `'party'` | once an adventure for the whole party, however many of its members have the rule |
| `'next'` | the next time, and then the granted rule is over: "+3 AV the next time AV is applied" |
| `'recharge'` | triggers of Monsters: section 13 |

- One attack, Check, or Power is one use for every mod of the rule with the same `once`, and a reroll keeps what the first roll had (973). `uses: 2` allows two: "your next two weapon attacks" is `once: 'next', uses: 2`.
- Two mods with `next` in one `grant` are "the next attack or Check, whichever comes first". "The next damage roll and the next Casting Check" are two `grant`s. For "the next ally who ...", put the mod into an `aura` or a zone: it is used up for everybody.
- `min` is the floor of a reduction, for costs and for `range`: `{ q: 'costAp', v: -1, min: 1, once: 'next', if: "e('kind') == 'power'" }`. Without it an NRG cost stops at 1 (5309) and an AP cost at 0. It never raises a cost that is lower already.
- `may: 'Use the Warding Charm'` asks the holder first, with that text on the button, for the keys of Checks, damage rolls, and mitigation: "you may add 1d4 to one d20 roll" is `{ q: 'check', v: '1d4', once: 'adventure', may: 'Add 1d4' }`. Monsters always use it.
- A reward token is a rule with `next`, and is gone when it has been spent. `limit: 'next'` on an act of that rule spends the same token: "consume it to heal, or to add +2 to one Check".
- The engine sees to the Bonus AP Effect Limit (8.2) for every rule under a `pow.` or `scr.` id, AP gained and AP saved alike, to the highest of several potion bonuses of one type (4177), and to the best item bonus of one statistic or Check (7.4). Write what the entry says and nothing about them.

## 6. Triggers

`{ at, who?, within?, if?, once?, uses?, may?, cost?, after?, do }`. `once` and `uses` are as in Limits above, and only a trigger that answers is used up. `who` is whose event: `self` (default), `ally`, `enemy`, `any`, `allyOrSelf`. `within` is in inches from the holder, or `'adj'`, or `'melee'`. `may` asks the holder's controller, with that text on the button. Monsters always say yes.

| Hook | Subject (`it`), then `tgt` | Facts |
|---|---|---|
| `battleStart battleEnd roundStart roundEnd partyPhaseStart partyPhaseEnd monsterPhaseStart monsterPhaseEnd` | everyone | `battleEnd` reaches the whole Active Party, also who was extracted or is Knocked Out: `e('won')` = 1 if the holder's side has won, and `e('grade')` = `major costly withdrawal catastrophe win draw conceded`. Coins that it brings are banked. "After the party wins, if a Noble survived and was not Knocked Out", once per party: `{ at: 'battleEnd', once: 'party', if: "e('won') && self.hp > 0", do: [...] }` |
| `actStart actEnd` | who activates | |
| `attackDeclared attackRolled attackCrit attackMissed attackDone` | attacker, first target (`e('targets')`: all of them) | `amount` = total, `e('r')` = 1 for a Critical Hit, `e('zero')` = how many were reduced to 0 HP (`attackDone`) |
| `attackHit` | attacker, each target that did not Dodge | `amount` = damage dealt, also 0, `e('crit') e('zero') e('parried')` |
| `attackDamaged dealtDamage` | attacker, victim | `amount` = final damage, `dtype`, `e('crit')`, `e('zero')`. `dealtDamage` is every Source, `attackDamaged` attacks only. |
| `incoming` | victim, attacker | Damage is about to be suffered, after AV and types: `amount` is above 0, and the op `mitigate` takes away from it. |
| `damaged` | victim, attacker | the same, and `e('was')` = HP before it, `e('types')`: "reduces them to half their HP" is `e('was') * 2 > it.maxHp && it.bloodied`. Whom the blow has defeated answers as well (Acid Blood). |
| `lostHp healed` | who | `amount`, and for `lostHp` `e('was') e('ent') e('what')` |
| `zeroBefore zeroAfter defeats wounded died` | who falls (`defeats`: who did it) | `zeroBefore`: `e('kind')` = `damage loss`, and `e('sure')` = 1 for a loss that cannot be reduced, such as Blood Price |
| `blocked dodged parried` | the defender, `by` the attacker | |
| `checkRolled checkPassed checkFailed checkCrit` | who rolled, against whom | every fact of a Check, `ab`, `e('nat')`, `amount` = the total, `e('r')` = 1 if it passes. `checkPassed` and `checkFailed` come before what the result brings. |
| `actionDone` | who, and `tgt` of a Push, Trip, Spot, or attack | `e('kind')` = `move shift attack push trip power scroll item ability interact stand hide wait douse spot reload`, `e('ok')` = 1 if it succeeded, `e('ent')`. After a declared action, and after the op `hide`. A Shift that a rule grants is none. "After you Hide, Shift 4"": `{ at: 'actionDone', if: "e('kind') == 'hide' && e('ok')", do: [...] }` |
| `castDeclared castDone castFailed critCast bloodPrice scrollRead itemUsed` | the user | `e('tier') e('trad')`, `kind` = the Power's id. Once the die has been rolled, `e('nat')`. `castDone` comes after the effect, with `e('ok')` = 1 if the Casting Check succeeded (a Sorcery works without) and `e('r')` = 1 for a Critical Cast. |
| `abilityUsed` | who uses an ability, a tool, or an item, of every side, before its effect | `kind` = the path of the act, `e('ent')`, `e('what')` = `ability interact item step` (`step`: an AI Step), `e('harmful')`. "Until you attack, cast a Power, or use a Special Ability" is a granted rule with `attackDeclared`, `castDeclared`, and `abilityUsed`, each with a `revoke` of it. |
| `treasure` | who found it | for every find, with `$items` and `$potions` (entries) and `amount` = coins. It reaches the whole Active Party. "The first time each adventure your party gains potions as treasure, gain one more of one of those types": `{ at: 'treasure', who: 'allyOrSelf', once: 'adventure', if: "n('potions') > 0", do: [{ op: 'item', to: 'self', e: '$potions' }] }` |
| `rung` | who rang a bell or a chime with the op `ring { kind? }` | `kind` = `bell` or `chime` |
| `moveStart moveStep moveEnd enters leaves teleported` | who moves | `kind` = mode (`shift` too), `amount` = inches, `e('moved')` = squares, and `e('act')` = 1 for the Move or Shift action, against movement that a rule grants. `moveEnd`: `e('done')` = 1 if nothing cut it short ("after completing a Move"), inches of the longest `e('run')` and `e('jump')`, squares entered of `e('difficult')` and `e('cover')`, and `$left`, the last square that they left. |
| `forcedEnd collided fell` | who was moved | `amount` = inches, `e('how')` = `push pull slide`, `e('dir')`, `e('ent')` = what moved them (`'act.push'`: the action). `collided`: `tgt` = whom they struck. `fell`: `e('moved')`. |
| `condGained condEnded hiddenLost` | who | `cname`, and for `condGained` `by`, `e('ent')` (`'trait.entangle'`), `e('what')`, and `e('how')` = `push pull slide` if the same Source moved them before, `fall` for the Prone of a fall, or else `''`. |
| `apSpent reactionUsed interacted pickedUp dropped claimed extracted` | who | `apSpent`: `amount`, and `e('kind')` as in `spentOn` |
| `woke summoned placed attached removed` | who | |
| `resolved` | whose effect it was | every attack, Power, ability, or hazard, when it is over. It is measured to the squares that it affected (and to the user of a sound), so `within: 6` and the rule of a zone ask whether any of those is near or inside. "An Explosion within 6"": `{ at: 'resolved', who: 'any', within: 6, if: "atk.tag('explosion')", do: [...] }`. What has the tag `explosion` or `sound` wakes the Resting groups within 6" by itself (9.4). For collapsing terrain, write `{ op: 'wake', who: 'group', r: 6, at: 'point' }` |
| `venomed` | attacker, victim | `amount` = damage of the coating, `e('poison')` = its poison part, `e('zero')` |
| `aimed` | who is chosen by an attack, Power, scroll, ability, or item, or stands in its area; `by` uses it | once for each Source, after any redirection and before every Check and die against them. Answer with the op `spare`, or with `divert`: "ignore the first Area of Effect that includes you" is `{ at: 'aimed', if: 'atk.area && atk.harmful', once: 'round', do: [{ op: 'spare' }] }`. |

`attackRolled` is the place for `extra` damage: it runs after the roll and before mitigation. "When this attack damages a target" is `attackDamaged`. A trigger of the attacker that resolves "after the attack" is `attackDone`. Any other that resolves "after the triggering attack resolves" takes `after: true`: its `if` is read at the hook, and it is asked (`may`), paid for, and run once the Source has resolved for everyone: `{ at: 'dodged', after: true, do: [{ op: 'shift', who: 'self', d: 2, may: true }] }`. Without a Source it runs at once. `extra` with `roll: 'baseDie'` is one more die like the first base die of the attack or Power.

**Whose damage is it?** The op `damage` in a Power's own program, in its delayed effects, and in its zone is a damage roll of that Power: tier, tradition, bonuses, and Critical Hits count. Damage that another rule adds inside an attack or a Power (Force Blast, "when this attack damages, deal 1d6") is that rule's own: nothing is added to it, it has no Critical Hit and no coating, it fires `damaged` and `dealtDamage` but not `attackDamaged`, and it never sets off the trigger that dealt it.

## 7. Targets

`{ t, n?, upTo?, who?, range?, los?, if?, near?, distinct?, together?, chain?, shape?, hits?, empty?, apart?, clear?, label? }`

- `t: 'unit'` with `who`: `enemy ally allyOrSelf any other monster hero corpse`. `range`: inches, `'melee'`, or `'global'`. `upTo` allows fewer. `near: [0, 6]` means within 6" of the first choice, measured to its nearest square, and nothing is legal while that choice is empty. `distinct: true`: nobody whom an earlier spec chose. An `if` may look at the earlier choices: `if: 'dist(tgt, at(t0)) <= 1'`.
- Several in one spec: `together: 8` (all within 8" of each other) and `chain: 6` ("each within 6" of the previous target": in order, all different, and the first measured from the spec before). "One target within 18", then up to two more, each within 4" of the previous": `[{ t: 'unit', who: 'any', range: 18 }, { t: 'unit', who: 'any', n: 2, upTo: true, range: 18, chain: 4 }]`, and `to: 't1'` for the others. Every target of a Power is within its Range and in LOS (5281).
- `attack: { how?, with? }` in a `t: 'unit'`: only whom the user can attack in that way now. Use the same words in the op `attack` that follows, so that no cost is paid for an attack that cannot be made.
- `t: 'area'` with `shape`: `{ cone: 4 }`, `{ line: [6, 1] }`, `{ burst: 2 }`, `{ aura: 3 }`, `{ rect: [2, 2] }`, `{ wall: 6 }` (1" thick, from a square in one of 8 directions), a `range` for the origin, and `hits`: whom it affects. An Aura around the user has no `range`. `empty: true`: only where nobody stands, as a wall always is (R-10). `apart: true`: not over an earlier area.
- `t: 'point'` and `t: 'square'`: a place, and `if` sees it as `$sq`: `"terrain($sq, 'cover')"`. `t: 'item'` and `t: 'object'`: `if` sees `n('item')`, `$ikey`, `$slot`, `n('held')`, and `$okey`, `$okind`.
- `t: 'feature'`: a terrain piece, a door, or a wall, chosen by one of its squares, with `range` in inches or `'melee'`. It is there for the op `terrain`.
- `t: 'self'`: no choice.

## 8. Ops

The full list with every argument is `Op` in `types.ts`.

- `damage { to, roll, type, also?, half?, if?, ignoreAv?, as?, sep?, noDodge? }`: goes through Reactions, AV, and types. A Power or scroll rolls once for all targets. `half: 'in($ok, tgt)'` halves it for those.
- `lose { to, roll, sure? }` is HP loss (no mitigation). `sure: true`: it cannot be reduced or prevented, so not even `survive` helps. `sure: 'reduce'`: only that it cannot be reduced.
- `mitigate { n }`, in the hook `incoming` only: so much of the damage is not suffered, or `'all'`. "The next time you would suffer damage, reduce it to 0, and the source suffers 4d6": `{ at: 'incoming', once: 'next', do: [{ op: 'mitigate', n: 'all' }, { op: 'damage', to: 'tgt', roll: '4d6', type: 'holy' }] }`.
- "+1 AP, which must be spent during the current activation" (4276): `{ op: 'ap', to: 'self', n: 1, until: 'curActEnd' }`. It is spent before any other AP, and what is left of it then is lost. "On Move, Shift, or Attack": `for: 'move shift attack'`, the words of `spentOn`, and nothing else can take it, no Reaction either.
- `heal`, `ap`, `nrg`, `luck`, and `thp { to, n, set? }`: with `set: true` they have exactly `n` afterwards, and 0 takes it all away.
- `cond { to, c, d?, until? }`: without `until`, the condition's own printed duration. `uncond { to, c: name | list | 'negative' | 'any', n?, may?, of? }`, and `of` asks about `by`, who caused it: "Frightened caused by an Undead" is `c: 'frightened', of: 'by.undead'`.
- `dispel { of, to?, within?, n?, all?, may?, bonus?, los?, zones?, with? }`: ends ongoing effects, which are those with a duration, and never a passive benefit. `of` lists classes. What made them: `power scroll potion poison item ability` (a Special Ability of a class, an ancestry, a Monster, and so on). What they are, from the `tags` of the granted rule: `curse control form disguise`. Also `summon`, and any condition by its name. `poison` takes in Poisoned and whatever condition a poison gave. `to: 'tgt'` = those on somebody, and with `zones: true` also the zones that they stand in. `within: 18` = those on combatants, zones, walls, and Weather Shifts within 18" of the user. The user chooses one, or `n`, and `all: true` takes all. All that one Power has put on one combatant is one effect. `bonus: true`: only what helps its holder (4393). `with` reads `tgt` (the holder), `by` (who made it), `e('ent')`, `e('made')` (its class), and `e('tier')`. `n('ended')` is how many went. Dispel (5675): `if: "ongoing('power scroll', 20, true) > 0"` in the Power, so that it cannot be cast for nothing, and `{ op: 'dispel', of: 'power scroll', within: 20, los: true }`.
- `check { who, ab, pass?, fail?, crit?, fumble?, adv?, dis?, tn?, against?, about?, as?, terrain? }`: `ab` is one ability, a list, `'best'`, or `'cast'`. `tn: 16` for "against 16". `against` and `about` hold words (section 5, Checks) that the program does not show. `as: 'x'` saves who passed in `$x` and who failed in `$xFailed`. Monsters fail every Check but a Terrain Check without rolling (9.1).
- `hide { who, may?, if? }`: the Hide action without its cost, and nothing at all where they cannot Hide. "You become Hidden if you meet the conditions" is the same.
- `pardon { if? }`: in `checkFailed` only. What the failure would bring is left out.
- `push pull slide { to, d, from?, dir?, upTo?, collide? }`. `upTo: true` is "up to": the controller also chooses how far, or not at all. `slide` goes one way that the controller chooses, or `from` a place directly away, or `dir`: `'random'`, `'last'` (on in the direction of the last Push or fall), or a 1d8 of 10.1 rolled before for everybody (`dir: '$d'` after `{ op: 'set', key: 'd', v: '1d8' }`). `n('moved')` and `n('collided')` hold the result.
- `shift move { who, d, toward?, away?, straight?, steps?, dir?, must?, through?, clear?, noReflex?, steer? }`: movement that a rule grants. Whoever moves chooses the way, and may stay. `steer: true`: the user chooses it. `toward` and `away`: they end nearer, or farther. `straight: true`: one line, and every step of it nearer or farther: "in a straight line toward 1 enemy", "directly away". `steps: true`: any way, but every step of it nearer or farther, and none at all when `toward` or `away` is nobody: "may move up to 2" toward the nearest enemy" (2321, R-142). `must: true`: no staying, and a line goes as far as it can. `dir` as in `slide`. `through: true`: enemy spaces as well, but no end in one. `clear: true`: never beside an enemy. `n('walked')` is how far they came, and `$passed` everyone whose space they entered. A Trample: `[{ op: 'move', who: 'self', d: 'self.spd', toward: 'self.primary', straight: true, must: true, through: true }, { op: 'damage', to: '$passed', roll: '1d8', type: 'blunt' }]`.
- `teleport { who, d, of?, near?, where?, los?, clear?, may?, to? }`: `where: "nearTerrain($sq, 'cover', 'adj')"` picks the squares, and `near: ['$gate', 'adj']` is "adjacent to". LOS is that of the user, and `clear: true` is "not adjacent to an enemy". The same word stands in a `t: 'square'` whose square a `to: 't0'` uses.
- `place { who, at?, where? }`: a rule puts them in the nearest legal space, to where they are or to `at`, for which `where` is true, without movement or teleport: "in the nearest legal space outside the Tar Pit" is `where: "!terrain($sq, 'tar')"`.
- `halt { who, back? }`, in `enters leaves moveStart moveStep`: ends the movement there, a Push too, and with `back: true` on the square before, for a threshold that is not crossed. Caltrops: `{ at: 'enters', who: 'enemy', once: 'adventure', do: [{ op: 'halt', who: 'it' }] }` in the rule of a zone. Their activation goes on unless `endAct` follows.
- `divert { who }`, at `attackDeclared`: rejects these targets of the attack for good (1457). The others stay. When none is left, the attacker chooses another legal target, and without one the attack is lost and its cost with it (4566, 6000, R-200).
- `attack { who, at, how?, with?, same?, count?, adv?, dis?, noAbility?, free?, chain?, mods?, may?, any?, pick?, steer? }`: a granted attack. `steer: true`: the user chooses the attack and the target for them (4541). `any: true`: an ally of theirs will do, and `pick: 'random'` settles it by Random Determination (8977). `with: "atk.twoHanded && atk.ab == 'STR'"` says which weapons will do, and `same` allows only the one of the attack in progress. `free: true` when the text says "free attack" or "for 0 AP": such an attack brings no Cleave, and no other `free` one (3405). Leave it out when the user pays AP for it. Two Light weapons in hand are offered as a pair as well (3590), in melee, thrown, or shot. `$killed`, `n('hit')`, and `n('crit')` hold the result.
- `grant { to, rule, until?, v? }`: an ongoing effect. Name the inner rule: the name is what stacks and what the player reads. `v` fixes numbers now: `v: { n: '1d4' }`, read as `v('n')`. `weapon: 't0'` (an item of the user) or `weapon: 'choose'` (one of the target's) makes it speak for that weapon alone. `revoke { to, rule, own? }` ends one: with `own: true` only a copy that the user made, `{ op: 'revoke', to: 'all()', rule: '...', own: true }` for a mark that moves on.
- `coat { item: 't0', to?, rule?, until?, uses? }`: puts the entry's own rule, or `rule`, on a weapon in hand, in place of what is on it. A coating with `venom` is used up by the first attack that damages. Any other stays until the end of the round (`until: 'adventure'` for longer), or for `uses` attacks. `do: [{ op: 'coat', item: 't0', until: 'adventure', uses: 3 }]`
- `zone`, `endZone`, `area`, `pickArea`, `terrain`, `weather`: see Zones and terrain below. In a zone, `dim: 0` with `dark`: no LOS to or from its squares that lie in the dark, for whoever does not see in it. Without `dark`: LOS there ends after so many inches for everybody. `rim: true` for "touches the wall": `enters` is then every step to a square beside it, and its rule speaks for those who stand beside it. "The first time each enemy touches it this round" is `{ at: 'enters', who: 'any', if: 'enemy(own, it)', once: 'round' }`.
- `cast { who?, p?, with?, ap?, nrg?, may?, tag?, mods? }`: casts a Power now, with everything that belongs to it. The user picks among the Powers that they know and for which `with` holds: `e('ent') e('tier') e('trad')`, `e('ap') e('nrg')` as printed, `e('damaging') e('heals')`, `e('done')` (cast successfully in this activation, how often), and `e('again')` (by this very rule). `p` names one instead, known or not. `ap: 0` is "ignoring its AP cost", and what you leave out is paid as printed. `mods` count for this casting alone, `tag: 'searing'` answers `atk.tag('searing')` for it and for its Blood Price, and then `n('cast')` is 1 if it succeeded. Searing Blood (3157): a react `on: 'blood'` with `if: "!atk.tag('searing')"` and `{ op: 'cast', with: "e('trad') == 'sorcery' && e('tier') <= 1", ap: 0, tag: 'searing', mods: [{ q: 'dmg', v: 3 }] }`.
- `summon { key, n?, at?, within?, range? }`: by choice within `range`, or `at` a place, and with `within: 3` each by choice within 3" of that place. Only the Summon of a Power or a scroll activates right away, unless you say `act: true` or `act: false`. "They cannot activate during the round they are summoned" (3148) is `act: 'nextRound'`. A Summon that a scroll describes is `'<scroll id>.summon'`. `remove { who, how }`, `wake { who, r?, at? }`, `endAct { who, skip? }`, `extraAct { who }`: an activation at once with the AP that they have, also for somebody who had theirs, and none after it this round.
- `each { of, do, own: true, share? }`: several separate effects of one use, "for damage, mitigation, Luck, and Reaction limits" (4487). Three targets that may be the same: `target: [ONE, ONE, ONE]`, then `{ op: 'each', of: 't0 + t1 + t2', own: true, do: [{ op: 'damage', to: 'tgt', roll: '1d4 + 1', type: 'arcane' }] }`. Every Reaction is declared before the first die: Dodge and Block answer one of them, and any other may answer the whole use instead, once and from one pool (1439). Who is no longer a legal target is skipped. `share: 'self.INT'`: the user shares out so many points first, and `n('share')` is the part of this one (5517). `n('i')` counts them.
- `if`, `each { of, do }`, `repeat { n, do }`, `choose { title, opts }`, `may { label, cost?, do, else? }`, `pickUnits { from, as, title, who?, random? }`, `pickSquare` (the same, and it saves a place), `table { die, rows }`, `set { key, v }`. A `cost` may hold an item, `{ item: { e: 'gear.waterskin', q?: 1 } }`: without it nobody is asked, and it is used up. With `random: true`, or in a rule that nobody holds, a pick is a roll: "one random Hero" is `{ op: 'pickUnits', from: { t: 'unit', who: 'hero' }, random: true, as: 'x', title: '...' }`.
- `wound { to, n? }`: marks Wounds on a Hero (1), and the third is death. A negative `n` takes them away: `n: -1`, and all of them with `n: '-tgt.wounds'`. `tgt.wounds` is how many they have.
- `cv { to, v }`: what a Monster is worth in the final count, before or after its defeat: `{ at: 'defeats', once: 'adventure', do: [{ op: 'cv', to: 'tgt', v: 'tgt.cv + 2 + 4 * apl' }] }`. One worth no Coins stays so.
- `raise { to, hp, wounds }`: dead Heroes return, Prone, where they fell. `hp` sees them alive again. One Hero (4614): the target `{ t: 'unit', who: 'corpse', range: 'global', los: false, if: 'ally(self, tgt) && tgt.hero' }`, and `{ op: 'raise', to: 't0', hp: 'max(1, half(tgt.maxHp))', wounds: 1 }`. "Who died this round" is `tgt.died == round`, "adjacent" is `range: 'melee'`, and "every" (4621) is `to: 'deadAllies(self)'`. A `noRise` forbids it.
- `form { to, of, ab?, dice?, rule?, until? }`: a form takes the place of the body. `of` is a Wild Shape Form (`'tal.druid.wild-shape.wolf'`, whose own rule holds the Form Trait and comes with it) or a Monster, or `{ tag: 'beast', lvl: 4 }`: the user picks one, and one of its melee attacks (4273). Speed, Size, AV, movement traits, and attacks are the form's, and everything else stays. `ab: ['STR', 'SPI']` adds the higher one to the damage, and `dice: '1 + (self.lvl >= 4)'` is the number of base dice. What the form forbids is yours, in `rule`: `mods: [{ q: 'gearOff', v: 'chest shield hands' }, { q: 'noUse', v: 'power scroll item bandage' }]`, `on: [{ at: 'zeroAfter', do: [{ op: 'revoke', to: 'self', rule: 'form' }] }]`, and an act that does the same. `self.form` is the entry that made it, or `''`: "while in Wild Shape" is `self.form == 'tal.druid.wild-shape'`. `self.used('act:unform')`: one has ended in this activation. `revoke` with `rule: 'form'` also ends another effect that changes Size (4447).
- Swallow Whole (7766): `{ op: 'remove', who: 'tgt', how: 'swallowed', if: "count('held', self) == 0", rule: { on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll: '2d6', type: 'acid' }] }] } }`. The `rule` is on them for as long as they are inside, and the `if` is "may hold only one". The engine has the rest: what they drop, the escape for [1 AP], and their return Prone beside the Monster, also when it falls. `back { who }` lets them out, and `held(self)` are all whom the holder has inside.
- "They drop any carried objective": `{ op: 'object', how: 'drop', of: 'carried', to: 'tgt', if: "o('goal')" }`.
- `shake { to }`: what a Monster suffers for lost AP (9.1): no AI Steps in their next activation, and Disadvantage on their first attack damage roll. `ap` with a negative `n` does it by itself, so write `shake` only where the text says it without AP. It does nothing to others.
- `extra`, `survive { to, hp, then? }`, `nowound { injury? }` (`injury: true`: they make the Injuries Roll all the same), `reroll { adv? }`, `use`: only inside the hooks that the type comments name. `then` runs when the HP is set, so temporary HP in it softens no damage of that fall.
- `later { do, if? }`: "after the triggering attack resolves", in a Reaction or a trigger. `if` is read then, and `n(...)` as it was.
- `cancel { if? }` cancels the Source at hand (what it cost stays spent), so that a Reaction can ask for a Check first (3028): `do: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'cancel' }] }]`. `spare { who? }`: it does nothing to them, but goes on for the others.
- `secret { title, do }`: "each party simultaneously and secretly chooses one opposing Hero". Both choices are told together, and then `do` runs for each party, with its Leader as `self` and the chosen Hero as `tgt`. The secret roles of a scenario need nothing: they are `roles` in its definition.
- `note`, `ring { kind: 'bell' | 'chime' }`. For `coins`, `treasure`, `item`, `object`, `tally`, `claim`, `party`, `arrive`, `wake`, `hostile`, `control`, `escort`, `still`, and `back`, see the last two parts of this section.

`until`: `roundEnd` (default), `nextRoundEnd`, `nextRoundStart`, `actEnd` (the holder's current or next activation), `nextActEnd`, `nextActStart`, `ownActEnd`, `ownNextActEnd`, `ownNextActStart` (of the maker), `curActEnd` (of the activation in progress, whoever it is, or else of the round), `roundEnd+2` ("the end of the second round after this one"), `adventure`, `source` (in a Reaction: the Source that it answers, so +2 AV or -3 on a Casting Check counts for that one alone), `zone`, and for `grant` alone `lasting`: beyond the adventure, until something in the Town Phase removes it. Give such a rule its own ledger id (`rule: 'mon.x.the-condition'`): the result of the battle names it, and the Hero record keeps it.

### Zones and terrain

`zone { at, shape?, where?, rule?, until?, name?, still?, light?, dark?, dim?, cover?, hazard?, veil?, quell?, seal?, rim?, terrain?, v?, if? }` lays an area that stays.

- `at`: `'area'` (the one that was chosen or laid), `'t0'` (every square of that choice: two gates are one zone), `'map'`, or a place with a `shape`. `where` keeps the squares for which it is true: `where: "terrain($sq, 'open cover') && !terrain($sq, 'indoors rocky')"`. "Every area of Open Terrain within 6" of this Monster" is `at: 'map'` with `where: "dist($sq, self) <= 6 && terrain($sq, 'open')"`.
- An `{ aura: 3 }` round a combatant goes with them. With `still: true` it is laid where they stand, and stays there. Terrain, a hazard, and a veil never go along.
- `terrain: { tags?: ['difficult', 'slippery'], clear?: [...], type?, h? }` changes the ground for as long as the zone lasts. `type`: 0 Open, 1 Cover, 2 Impassable, 3 Blocking. `cause: 'ice'` (`weather ice rain wind water`) is for those who ignore such terrain. What a Weather makes counts as weather by itself.
- `veil` blocks LOS and no movement: `'through'` ("LOS through the area is blocked"), `'opaque'` (to, from, or through any point), or `'wall'` (for LOS, Cover, and areas it is Blocking Terrain, and for movement it is not there).
- `quell: 'powers'`: nothing that a Power or a scroll has left works on whoever is inside. `quell: 'areas'`: only the areas of Powers and special items stop at its edge. Neither forbids a Power: that is `noPower` in its `rule`. `seal: true`: no Power or scroll by a caster inside, at anything inside, or along a sight line that crosses it.
- **Its rule.** `mods` count for everybody inside, so write `if: 'enemy(own, self)'`. In `on`, `who` is whose event as seen by the maker: `{ at: 'enters', who: 'enemy', do: [...] }`. It goes off for each combatant and each step inside. `once: 'round'` and `once: 'adventure'` count for each of them. `whole: true` makes it act once for the whole zone, with one roll, whoever is in it, even nobody: "at the end of the round it explodes" is `{ at: 'roundEnd', whole: true, do: [{ op: 'damage', to: 'area', roll: '2d6', type: 'fire' }, { op: 'endZone' }] }`. `acts` are buttons for every Hero in or beside it, and in them `teleport { near: ['there', 'adj'] }` is beside those squares of the zone that the user is not beside.
- In its programs `zone` is everyone inside now, and `'point'` is its centre: `{ op: 'slide', to: 'self', d: 2, from: 'point' }` is "directly away from the centre", also for an area of even width.
- `endZone {}` ends the zone whose rule is running. `zone: 'mine'`: those that this user made with this entry ("only one at a time": put it before the op `zone`). `zone: 'Web', at: 'area'`: those of this name that share a square with that place.

`area { at, shape, toward?, dir?, both?, hits?, where?, tags?, as?, if? }` lays an area for this moment, and `to: 'area'`, `zone { at: 'area' }`, and `from: 'point'` go by it: "resolve its explosion in Aura 2"" of a marker is `[{ op: 'area', at: 'obj', shape: { aura: 2 }, tags: ['explosion'] }, { op: 'check', who: 'area', ab: 'DEX', as: 'ok' }, { op: 'damage', to: 'area', roll: '1d8', type: 'fire', half: 'in($ok, tgt)' }]`. Around a combatant, an Aura takes everyone but them, unless `hits` says more. A cone, a line, or a wall needs `toward` (somebody or a place) or `dir`: `'random'`, or a number of 10.1 (1 North, 3 East, up to 8), which the name `$dir` keeps, so that `dir: '$dir + 2'` is perpendicular. `both` runs a line to both sides. `as: 'near'` keeps another area as it is: `to: '$near'`.

`pickArea { from, title, who?, tags?, as?, if? }`: somebody chooses the area now, as with a `t: 'area'`. A Monster places it as 9.6 says.

`terrain { at, shape?, where?, whole?, type?, add?, clear?, h?, cause?, objects?, until?, name?, if? }` changes the ground for good, or `until` something. `at` is as in `zone`. `whole: true`: all of the terrain piece there (of a long wall, the segment). `clear: 'all'` takes every tag away. `objects: "o('kind') == 'crate'"` destroys such objects there. "Destroy one terrain piece, leaving its area as Difficult Terrain": `target: [{ t: 'feature', range: 'melee' }]` and `{ op: 'terrain', at: 't0', whole: true, type: 0, h: 0, clear: 'all', add: ['difficult'] }`. Clearing leaves alone what somebody's effect keeps there. Afterwards `n('changed')` is the number of squares, whoever stands on nothing falls, and whoever stands in solid terrain is moved to the nearest legal space.

A feature of the map may hold two programs, by the path of a trigger in a rule that nobody has (`'sec.x#on.0.do'`): `hazard: { rule }` for whoever enters it, and `fall` for whoever falls into it, in place of the HP loss and Prone (`self` fell, and `amount` is the inches).

`weather { rule, until? }` is a Weather Shift: it holds the Weather or Cavern Condition back, takes the place of an earlier Shift, and ends by itself. `weather { do: 'end' }` ends the Weather of the adventure with all that it has laid, and `do: 'roll'` rolls for a new one. An area that a Weather has laid (a zone in its rule, such as a bank of fog) counts as the Weather: during a Shift its Cover, its veil, and its rule rest, while its terrain and Darkness stay, and `noWeather` keeps its rule off. A damage mod in the rule of a Weather reaches every damage roll in the battle, a hazard's too.

### Objects of the battlefield

`object { how: 'place', kind, name, key?, at, rule?, bear?, carry?, cv?, hp?, av?, broken?, single?, terrain?, light?, pass?, tags?, x?, until?, as?, if? }` puts one there. A scenario places its own from its map, with the same fields.

- `rule` is its rule while nobody carries it, as that of a combatant: `acts` (what an adjacent Hero can do with it), `on`, `aura`, and `mods` for its body. In it `self` is whom it is about, `within` is measured from the object, and `obj` is the object. "The first time a Hero ends their activation within 2" of the statue": `{ at: 'actEnd', who: 'any', within: 2, once: 'adventure', if: 'self.hero', do: [...] }`. A trigger with `whole: true` runs once for the object, with everyone near it in `area`.
- `bear` is the rule of whoever carries it, and `carry: true` lets it be picked up, handed on, and put down (11023). `core.chest` is the rule of a Treasure Chest: `kind: 'chest', rule: 'core.chest', x: { n: 1, mode: 'dis' }`, with `x.coins` for what else it holds.
- `hp` and `av` let attacks and damaging effects reach it (15883). At 0 HP the hook `destroyed` runs. `broken: true` leaves a wreck, which `how: 'mend'` can repair. `single: { n: 6, types: 'fire explosion' }`: damage does not add up (13524).
- `x: { sealed: 1 }` are facts of its own. `o('sealed')` reads them about the object at hand, beside `kind key name cv goal held here known hp maxHp av broken`. `x: { exit: 1 }` makes it a way out, with `side` for one party alone.
- **A door** is an object with `terrain: { type: 3 }`. It opens with `{ op: 'object', how: 'set', x: { open: 1 }, pass: true, terrain: { type: 0 } }`, and closes with `{ op: 'object', how: 'set', x: { open: 0 }, pass: false, terrain: { type: 3 } }`. Without `pass: true` nobody can stand on or walk through any object that lies on the board (1321, 1331).
- Other `how`: `set` (changes what it writes: `{ op: 'object', how: 'set', x: { sealed: 0 } }`), `remove`, `take` and `drop` (with `to`), `move`, `reveal`, and `use` (an Interact from afar that costs nothing). `of` says which: `'obj'` (at hand), `'obj:<key>'`, `'kind:<kind>'` (all), `'nearest:<kind>'`, `'carried'`, `'t0'`, or `'$name'`.
- **An act on an object or beside a combatant:** `reach: 6` (inches, in LOS, instead of adjacent), `for: 'other'` (it is on a combatant, and those beside them use it: "a Hero adjacent to the Stag may Interact". `self` uses it, and `tgt` is the Stag), `interact: true` (an ability that counts as an Interact), and `open: true` (it completes no objective, so those who cannot contest may use it).
- **Limits that are shared:** `caps: [{ n: 1, per: 'party round' }, { n: 4 }]`. `per` is made of `unit party rival object round`, and without it all uses count together. With `key` the cap reads a tally in place of the uses: "1 Step per round, on a success" is `caps: [{ n: 1, per: 'round', key: 'step' }]`, and `{ op: 'tally', key: 'step' }` in `pass`.
- `tally { key, n?, to?, who?, min?, max?, as? }` counts for a combatant, their party, and the object. `tally('step')` reads the total, `tally('step', 'party')` a part, and `it.tally('step')` theirs. The hook `tally` (`kind`, `amount`, `e('d')`) goes off at each change.
- `claim { key?, per?, do, else? }`: a reward that is paid once, to whoever is first (11189), or with `per: 'party'` once to each.
- **Who and how many:** `objs('orb')`, `objs('orb', 'broken')`, `nearObj(it, 'altar', 2)`, `controls('altar', 2)` (the side of the one party that holds it, or -1: 13869), `it.bears('relic')`, `it.contests`, `it.mayCarry`, `it.busy('open')` ("is opening": they did or tried it in their latest activation), `lastTo('open')` (who did so last, or -1), and `quadrant(it)` (1 to 4). `coin` is 2 + 4 x APL.

### Parties, scenarios, and Monsters in play

- **A rule of the battle** (Weather, Secondary Objective, scenario) has no `self`. For each combatant at a moment of the round, let them be the targets: `{ at: 'roundEnd', do: [{ op: 'check', who: 'heroes()', if: "!terrain(tgt, 'cover')", ab: 'STR', fail: [{ op: 'lose', to: 'tgt', roll: '1' }] }] }`. In the branches each of them is `tgt`.
- `grant { to: 'party' | 'rival' | 'scenario' }`: the party holds the rule. It speaks for each of them, and its uses are counted once for all: "the next Check of any Hero of your party" is `once: 'next'`. A `scenario` holds what waits for a later moment: `{ op: 'grant', to: 'scenario', v: { at: "at('obj:chime')" }, rule: { on: [{ at: 'monsterPhaseStart', once: 'next', do: [...] }] } }`, where the Place `'v:at'` is the one that was kept. `initAdv`, `initTwice`, and `initSkip` may have `once: 'next'`, and the Initiative uses it up. `revoke` has the same words.
- `party { side, do, else? }` runs for a party with its Leader as `self`: `'winner'` and `'loser'` of the Setup Roll-off, `'each'`, or an expression such as `controls('altar', 2)`. `else` runs when it is nobody.
- `arrive { units | group | random, at, within?, key?, name?, awake?, hostile?, cap?, total?, cv?, ready?, else? }`: Monsters Placed After Setup (11037). `units: [{ m: 'mon.zombie', n: '1d2' }]` are one Group for each `key`, Awake, and worth 0 CV unless `cv: true`. `group` is one that waits. `random: true` is a roll on the Random Monster Table, and `random: { types: 'beast goblin', maxLvl: 'max(1, apl / 2)' }` one of its encounters that fits, or `else`. `cap` is how many may be there at once, and `total` in the whole adventure. `at` may be `'edge:random'` or `'edge:nearest'` to `near`, with `mid` for its middle. With `npc: true` the `units` are NPCs of the scenario that Monsters may attack (11029), with `npc: 'prey'` everybody may, and `worth: '5 * coin'` is what a party gains that escorts one off the board. `$arrived` holds them: "their first attack has Advantage" is a `grant` to it.
- `wake { who, r?, at?, maxLvl?, else? }`: `'all'`, `'nearest'`, `'group'`, `'group:Revenants'`, or a Who. `$woken` holds them. `noWake` on a Monster means that no trigger of 9.4 wakes it (`e('why')` = `near seen noise damaged`), or with `v: 6` only on a 6 of 1d6. `it.inGroup('Revenants')` is a Group by its name, number, or `key`.
- `hostile { who, to, spare? }`: the Group is hostile to `'all'` (Monsters too), `'parties'`, one `'party'` or its `'rival'`, or `'none'`: then it does nothing and only `wake` and `hostile` change that. `control { who, ap?, off? }`: the user's party plays the Monster in the Party Phase.
- `escort { who, with? }`: an NPC follows a Hero (`it.guide`). `still { who, off? }`: inert, and treated as terrain.
- `remove { how: 'escaped' | 'swallowed' | 'burrowed', rule?, v? }` takes somebody off the board, with a rule for as long as they are away, and `back { who, at? }` returns them.
- `treasure { n?, mode?, table?, tier?, carried? }`: Treasure rolls, or with `table` (`potions poisons scrolls special-items special-weapons ...`) rolls on that table of the current tier. `coins { n, to?, kind?, carried? }` pays the party of whom it concerns, or its `'rival'`. `item { to, e, n?, qual?, plus?, carried? }`: `e: 'wpn.dagger', qual: ['qual.w.silvered']`, and `e: 'wpn.*'` is one mundane weapon of their choice. `carried: true`: the Hero must carry it out in every mode (13454). In solo play that is so for Treasure rolls without a word.

## 9. Powers

`{ target?, do, harmful?, affects?, react?, crit?, emp?, opts?, if?, blood?, monsterCheck? }`

- `crit` chooses the general result of a Critical Cast (8.2): `'damage' | 'heal' | 'buff' | 'control'`, or the Power's own rider as a list of ops, or `'none'`. Left out, it follows from the ops.
- `emp: [{ nrg, label?, do?, set?, target? }]`: `set` changes named numbers that the program reads with `n('dice', 2)`. `do` runs after the main program. `emp` is the number of the option in use. `set: { blood: -1 }` lowers the Blood Price.
- `blood`: beyond the printed Blood Price. `{ add: 1 }` is 1 HP more, and `{ always: true }` takes it after a success too ("you lose 1 HP regardless of the Casting Check"). The printed number itself is in the data.
- The Disadvantage against a Monster of a higher Level (5288) follows from the ops: some `check` that a target would roll, in the program or in the chosen Empower option. The `if`s around it are asked for each such Monster, so "If the target is a Boss ... Otherwise, an INT Check" (6656) costs nothing against a Boss. `monsterCheck: true` or `false` settles what the ops cannot show.
- `affects: ['enemies(tgt, 2)']` names others that it will affect, so that they can react in time.
- A Reaction Power has `react` with `on`, `if`, `effect`, and so on, and its `do` runs after a successful Casting Check. What depends on the amount that a `reduce` stopped (`amount`, `e('left')`) goes into `react.do` instead, which runs once that is known. Each `emp` that the caster can pay for is an option of its own when the Reaction is declared. Its `do` comes last, after the reduction.

## 10. Reactions

`{ id, on | with, cost, if?, protects?, who?, commit?, effect?, do?, after?, limit?, bars?, target? }`

- Windows, one or a list (`on: ['cast', 'use']` is asked once for each Source, wherever it fits first): `redirect declare cast resolve check blood actStart actEnd`, and
  - of movement, with `by` = the mover: `leave` and `shift` before it leaves the melee distance, `left` after (a Move, a Shift, or a teleport in its own activation), `enter` at each step of a Move, `stop` where a Move or a Shift has ended.
  - `loss`: HP loss without damage, before it is taken, by everybody but the one who pays it as a cost. `atk.loss` is true in it: "would deal damage or HP loss" is `on: ['declare', 'loss'], if: 'atk.damaging || atk.loss'`.
  - `fall`: somebody (`tgt`) falls so far that it costs HP or makes them Prone, and `e('n')` is the inches. `cancel` prevents both, and they still land.
  - `use`: a Special Ability is declared, harmful or not, and `e('what')` is `ability`, `step` (an AI Step), or `trigger` (one that keeps its holder in play at 0 HP or returns them). `atk.tag('undying')` is true for those and for every ability of a rule with that tag.
- In every program `self` reacts, `by` caused what it answers, and `tgt` is the one whom it protects, or else whom the event befell. `trig.` is the Source that is answered, with all the facts of `atk.`: `trig.nrg` and `trig.ap` are what it has really cost (5835).
- `protects`: whose one protective Reaction it uses (`self`, `choose` with `who`, or `none`). `'watch'` chooses somebody too, and leaves them their Reaction ("restore 1d4 HP to that Hero").
- `effect`: `cancel`, `redirect` (never of an Area of Effect; `legal: true` for "if you would be a legal target"), `reduce { roll, types?, for?, who? }`, `ward` (ignores the conditions and forced movement), `reroll` (`adv: true`: with Advantage), `dodge`, `block`, `parry`. `reduce` with `roll: 'all'` is "you suffer no damage". `for: 'area'` is one roll for everybody whom the Source affects, or for `who`: `who: 'allies(point, 6)'` with a `target` point. Its `do` runs once the amount is known, with `amount` = what was stopped and `e('left')` = what came through: `do: [{ op: 'later', if: "e('left') == 0", do: [{ op: 'shift', who: 'self', d: 3, may: true }] }]`.
- `commit`: a trigger that is known only from the result (1433). The cost is held until that moment comes, and released if it does not. A moment (`'damaged'`, `'attackCrit'`, `'zeroBefore'`), several, or `{ at, who?, within?, if? }`, read as in a trigger: `commit: { at: 'damaged', who: 'ally', if: 'enemy(self, by) && dist(self, by) <= 6' }`. If the moment comes with no damaging Source in progress, the Reaction is offered there and then. "Is damaged or suffers HP loss" is `at: ['damaged', 'lostHp']`. The moment `'force'` is forced movement or Prone, which it makes them ignore: `e('kind')` = `push pull slide prone`, and `e('ent')`, which is `'act.push'` or `'act.trip'` for the universal actions (2621).
- `with: 'dodge' | 'parry' | 'block'` in place of `on`: an addition to that core Reaction, chosen and paid with it. `effect: { k: 'reroll' }` rolls a failed Dodge again, and `do` runs after a Parry (and its Riposte), a Block, or a Dodge that succeeded.
- `after`: resolves when the Source is finished. For a part only, use the op `later`.
- `limit: 'source'`: only one of its name against each Source, whoever uses it. `bars: 'tgt'`: the one whom it protects takes no other Reaction against this Source, and it cannot be used once they have.
- To forbid Reactions: `noReact` (all, for the holder), `noUse` with `block parry dodge reflex` (for the holder, and `if` may read `atk.`), and `barRx` for the enemies of the holder's Source.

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
- Buttons: `move shift attack:<w> attack:<w>:thrown attack:0+1 nat:<id> push trip:<w> power:<id> item:<i> ability:<path> interact:<obj>:<path> stand hide wait douse spot reload:<w> bandage gear end` (`reload:-1` and lower: a natural attack). The path of an ability is `<id>#act.<act id>`. Options: `{ opts: ['two', 'sweep', 'type:fire', 'emp:0'] }`.
- `t.no(button, ...targets)` gives the reason why something is not legal, or `null`.
- Reactions and other questions are declined unless you line up an answer with `t.say('react.dodge')` first. `t.asked` holds what was asked, and `t.stop = true` lets you answer by hand.
- `t.dice([10, 5, 'Longsword'], ...)` scripts the coming rolls: die, face, and a word of the reason. From then on an unscripted roll fails the test. `t.free()` goes back to seeded dice, and `t.left` is how many are unused.
- Terrain letters are lower case or digits: `# c i o d n s x ~ = / 1 2 3 4 w h`. Capitals are combatants.

## 13. Monsters

`data/effects/monsters-basic.ts` and its test are the model: AI Steps with a gate, a Check, a straight run, Fly, a Recharge, and an area, steps that end the activation and one that does not, and a Boss (Ancient Void Dragon). The model for a Target Priority is the Great Forest Boar in `src/scenarios/scn-greenmark-1.scn.ts`, because only Scenario-Specific Monsters have one. The engine does the whole script of 9.5 by itself (`src/monsters/`): movement, targets, ties, and the normal attacks. You write only what is printed beyond it. The adapter already has the statistics, the attacks, `Immune`, `Resistant`, `Vulnerable`, the tags, which abilities a Monster has, the order of the AI Steps, their `on d6 N+`, their `Recharge X-Y`, and whether they end the activation. Universal abilities (9.6) are `sa.*` rules that every Monster shares: a printed number arrives as `v('x')`. Write only those that nobody has written. An entry of its own with the name of a universal ability (10130), and one for its Multi-Attack (10309), are attached as well, as soon as you have written a rule for them.

**Tags.** `it.tag('from:greenmark')` is the climate under which 9.7 lists a Monster (`greenmark ashlands undermarches pale-city sun-drowned mire`), and `it.tag('ratkin')` its family: `orc goblin bandit ratkin white-court lizardfolk vrymk vaultfang forsaken troglodyte spider`. "Allied Ratkin" is `allies(self, 6, it.tag('ratkin'))`.

**Bosses (10165).** The engine replaces what an enemy effect may not do to a Boss: Stunned, Sleeping, and Immobilized, `endAct`, `remove`, less AP, and a granted rule with `noAct noMove noAttack priority steer` or `speedMax: 0`. The Boss is shaken, and the rest of your effect works. A zone or an Aura with such a mod does not hold a Boss either, but it shakes nobody: write the op `shake` where the text calls for it. A Boss's own abilities are written like those of any Monster. The engine runs Relentless Assault, leaves out AI Steps and `actStart` abilities in their later activations of a round, and repeats the whole Multi-Attack each time (10183). If an entry says something of its own about Bosses, write that with `it.boss`.

**Everybody is an enemy or an ally by the engine's functions.** Use `enemies(...)`, `allies(...)`, and `who: 'enemy'`. Never test `side`, because a Monster can be hostile to all.

### Abilities

An ability with a trigger is an `on`, one that is simply true is a `mod`, and one for its surroundings is an `aura`, all as in sections 5 and 6. "At the start of their activation" is `at: 'actStart'`: by then Prone is gone, Recharge has rolled, and `self.primary` is the Primary Target (7786). An ability without a trigger that names an attack or effect replaces the normal attack (7787). Write it as an act called `use`: the engine offers it by Random Determination beside the normal attack when both are legal (ruling R-06). A program at `actStart` that ends in `{ op: 'endAct', who: 'self' }` stands in place of the whole script: a Monster that flees, fetches loot, or performs a ritual. For less than that there are `noMove`, `noAttack`, and `noAiSteps`.

```ts
'mon.x.tail-sweep': { on: [{ at: 'actStart', do: [{ op: 'damage', to: 'enemies(self, 2)', if: 'tgt != self.primary', roll: '1d8', type: 'blunt' }] }] },
'mon.x.gout': { acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'damage', to: 'tgt', roll: '2d6', type: 'fire' }] }] },
```

### AI Steps

The rule under the ledger id of the step holds one act called `step`, with `cost: {}`:

```ts
// Charging Gore: moves in a straight line toward the nearest visible enemy, and attacks if it ends Engaged.
'mon.gorebeak-bear.charging-gore': { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [
  { op: 'approach', to: 'tgt', line: true, full: true },
  { op: 'strike', if: 'self.engaged', able: true, at: 'tgt', nat: 'mon.gorebeak-bear.goring-beak', mods: [{ q: 'dmg', v: '1d8', type: 'piercing' }] },
] }] },
```

**When a step is valid (7681, ruling R-07).** You do not write this. A step is valid when its `if` is true, every `target` that it needs has a legal choice, and each `approach`, `strike`, `ability`, and `attack` at the top level of `do` is legal, one after the other, judged from where the movement ends. If not, the engine goes on to the next step, and the trace says why. Two words change it: an op with an `if` that is false is passed over, and `able: true` ("if able", "then attacks if possible") means that the step is valid without that op. The die of `on d6 N+` is rolled last, only for a step that is valid otherwise.

**Who.** Without more, a `target` is chosen as 9.5 says: the nearest visible enemy within the printed range, then the lowest current HP, the most recent attacker, and Random Determination. A printed range also extends perception for this step. Other rules:

| Text | Write |
|---|---|
| the enemy with the lowest, or highest, current HP | `rank: 'low'`, `rank: 'high'` |
| the Primary Target, whom an earlier rule chose | `rank: 'primary'` |
| the enemy farthest away, with the most coins, with the highest Max HP | `rank: '<expression>'`: the highest value wins (`'dist(self, tgt)'`, `'tgt.maxHp'`) |
| a Bleeding enemy, or the nearest if there is none | `prefer: 'tgt.bleeding'` |
| an enemy not Engaged with an ally | `if: '!allyOn(self, tgt)'` |
| an enemy to whom they have a legal route | `if: 'route(self, tgt)'` |
| the Engaged enemy | `range: 'melee'`, or `if: 'adj(self, tgt)'` |

An area is a `target` with `t: 'area'`. The engine places it over the most enemies, then the fewest allies, then with the Primary Target, then by Random Determination (7691). A `do` that names `area` does not ask who is an ally: `hits: 'enemy'` or `hits: 'any'` is what the text says ("each enemy", "each combatant").

**What it does.** All the ops of section 8, and four of their own:

| Op | Meaning |
|---|---|
| `approach { to, d?, mode?, line?, nat?, within?, most?, pass?, extra?, able?, if? }` | The Monster, or a Hero whose own rule says it (8977), moves by the shortest legal route to the nearest position from which they can attack `to`, or as far as Speed allows toward it. `d`: at most so many inches (left out: their Speed). `mode`: only `'fly'`, `'swim'`, `'burrow'`, `'walk'`, or `'shift'`. `line`: one straight run, every step closer (ruling R-03). With `full: true` ("moves their full Speed in a straight line"), a run that something else cuts short before the Speed is used up or the Monster is Engaged is no legal route. `nat`: until this attack reaches. `within`: until they are within so many inches of `to`, and with `most` of as many of them as possible. `extra`: "additional" movement; any other movement of a step replaces the normal movement (7790). |
| | If `to` names several, they go to one: the first by the usual priorities, and of those who are tied the Primary Target, or else one by Random Determination. |
| | `to` may also be a place: `'guard'` (Guard Point, or where the scenario sends them), `'edge'` (the nearest edge of the battlefield: a Monster that flees), `'cover'` (the nearest Cover Terrain, avoiding hazards: Nimble), `'point'` (the chosen point), or `$name` with a square. |
| | It sets the names `walked` (inches), and `passed` (everyone they came past on their way: adjacent, or within `pass` inches). |
| `strike { at?, nat?, n?, pick?, prefer?, spread?, how?, adv?, dis?, mods?, range?, free?, able?, if? }` | Attacks. Alone it is the attack step of the script: the Multi-Attack if they have one, else a legal attack. `at`: this target first. `nat` and `n`: this attack, so many times, in place of the Multi-Attack. `pick`, `prefer`, and `spread`: as in Multi-Attacks below. `adv` and `dis`: an expression, usually `'1'`. `mods`: changes for these attacks alone. |
| | It sets the names `hit` (how many dealt damage), `crit`, `hurt` (who suffered damage), `killed`, and `struck` (who was attacked). "If damaged, the target must pass ..." is a `check` with `if: "n('hit') > 0"`. |
| `ability { id, able?, if? }` | Uses another ability of theirs, `'<id>#act.<act>'`, with its own targets. It spends its Recharge. |
| `spend { id }` | Spends a Recharge ability without using it. |

The rest of the activation follows from the text: "This Monster then ends their activation" and "continues their activation normally" are in the generated data (`ends`). After a step that continues, no other AI Step is evaluated.

**Words for conditions:** `ready('<id>')` (this Recharge ability is available), `self.primary`, `self.lastHit` (who most recently damaged them), `self.engaged`, `pack(self, tgt)` (another ally within the melee distance of the target), `run(self, tgt)` (inches of the longest straight run toward the target in this activation: Charge and Pounce ask for `>= 4`), `hits(self, tgt)` (their attacks that damaged the target in this activation), `canHide(self)`, `speedBy(self, 'fly')`, and `perceives(self, tgt, 12)`.

### Recharge

Write nothing. An AI Step or ability with `[Recharge X-Y]` is spent when it is used, rolls at the start of the activation while it is spent, and cannot be used twice in a round (7644). A trigger with a Recharge needs `once: 'recharge'`: `{ at: 'actStart', once: 'recharge', if: "count('enemies', self, 4) > 0", do: [...] }`. An ability with a Recharge that a step names needs `if: "ready('<id>')"` only when the text says so.

### Target Priorities

A Target Priority is a rule named `<monster>.target-priority` with `priority` mods. `tgt` is the enemy, and `self` is the Monster. The highest value among the visible enemies wins, and those with the same value are ordered as usual. An enemy without a value comes last: when nobody has one, the normal priorities apply (7640). `v: 'never'` takes somebody out altogether ("are not valid targets").

```ts
// Prioritize the valid enemy that most recently dealt damage to them. Otherwise, use the normal Monster target priorities.
'mon.x.target-priority': { mods: [{ q: 'priority', v: 1, if: 'tgt == self.lastHit' }] },
// Prioritize a valid enemy with an objective, then a valid enemy who is Prone.
'mon.y.target-priority': { mods: [{ q: 'priority', v: 2, if: 'tgt.carrying' }, { q: 'priority', v: 1, if: 'tgt.prone' }] },
```

Write it although no rule is attached to the Monster: the engine finds it by its name. The same key in a rule that somebody carries draws or repels Monsters ("Monsters treat you as the nearest enemy"): there `by` is the Monster. "They treat you as their Primary Target" is laid on the Monsters: `{ op: 'grant', to: 'monsters()', rule: { name: 'Anger', mods: [{ q: 'priority', v: 9, if: "same(tgt, v('t'))" }] }, v: { t: 'self.id' } }`.

### Multi-Attacks

A Multi-Attack that only lists attacks is in the generated data. Give its entry an empty rule, `{}`, and test it. Write `multi` when the text says more, one entry for each case, and the first whose `if` is true counts:

```ts
// Two Claws and one Bite. If not Engaged, three Quills instead, each at a different enemy if able.
'mon.x.multi-attack': { multi: [
  { if: '!self.engaged', seq: [{ nat: 'mon.x.quill', n: 3 }], pick: 'near', spread: 'first' },
  {},
] },
```

- `seq`: the attacks in order. Left out: as in the data.
- `pick`: `'engaged'` (the default: step 2 of the script, the Engaged enemy with the lowest current HP), `'near'` (the nearest visible enemy), `'low'`, `'high'`, or an expression whose highest value wins.
- `prefer`: those for whom it is true come first.
- `spread: 'first'`: everyone once before anybody twice. `spread: 'only'`: each attack at a different enemy, or not at all.

The target is chosen again for each attack, and an attack without a legal target is skipped (7749). An effect that needs several hits is a trigger: `{ at: 'attackDamaged', if: 'self.acting && hits(self, tgt) == 2', do: [...] }`.

### Tests

Name the letter of the Monster in `t.start('W')`: that runs the whole activation. `t.last` holds its events, among them one `ai` event for each decision: which instruction fired, the skipped steps with the reason, the candidates with distance and HP, the route, and the attack. `explain(t.s, event)` from `src/monsters/index.ts` turns it into sentences. The reasons of rolls are `'AI Step 1'`, `'Recharge'`, `'Primary Target'`, `'whom to attack'`, `'which attack'`, the name of the attack, and the name of the ability. Monsters never make Checks (7570), so a Check that an effect asks of them is not rolled, and Terrain Checks succeed (529).
