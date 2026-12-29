# Writing effects

How to turn an entry of the rulebook into data, and what every word means. The shapes are in `src/engine/types.ts` ("effect specs"), and the engine behind them in `docs/CONTRACTS.md`.

## 1. Files and commands

| File | Holds |
|---|---|
| `data/effects/<batch>.ts` | `export default { batch, source, rules?, powers?, uses?, numbers? } satisfies EffectFile`. Data, with small local helpers |
| `data/effects/<batch>.custom.ts` | Only when the vocabulary cannot say it: section 11 |

- `node tools/checkspecs.ts <batch>` checks keys, names, ids, and numbers, in `src/scenarios/*.scn.ts` too. There it also reads the definitions (rounds, distances, counts, `cv`, `hp`, `av`), and the numbers of `fx.` helpers must stand in the lines that `source` names. **Every number and die in a spec must be in the entry's text.** If one is right but not printed there: `numbers: { '<id>': 'reason' }`.
- `node tools/entry.ts <id>...` or `--lines 4326-4349` prints an entry with its data.
- The key of `rules`, `powers`, or `uses` is the ledger id. A helper is `fx.<batch>.<name>`.
- **The data already has** weapon dice, traits (a printed material works like the quality), AV and AD, costs, ranges, Tiers, Monster attacks, `Immune`, `Resistant`, and `Vulnerable` lines, and plain numbers of items. What you repeat counts twice.

## 2. Which shape

| The entry is | Write |
|---|---|
| A talent, trait, quality, special item, condition, Injury, weather, Monster ability, or anything that is simply true or waits for a moment | `rules[id]`: `mods`, `on`, `acts`, `reacts`, `aura`, `atkOpts` |
| A Power or scroll | `powers[id]`: section 9. A scroll that casts a Power needs nothing unless its text differs |
| A potion, tool, or anything used from the bag | `uses[id]`: an act |
| A poison | `rules[id]` with `venom` mods and `venomed` triggers. The button is made for you |
| An oil, or another coating that lasts | `rules[id]` with plain mods (`dmg`, `dmgType`), and `uses[id]` with the op `coat` |
| A choice made when an attack is declared | `atkOpts: [{ id, label, if?, limit? }]` in the rule, and mods or triggers that ask `pick('id')` |
| A named ability that casts a Power at its own cost | an act with `power: { p?, with?, empower? }` (as in the op `cast`), the `cost` that replaces the printed one, and `do: []`. Each Power that fits gets a button. A Reaction Power is offered at its trigger instead |
| A named ability with a cost, or a Reaction | an act or a `react` inside the rule, or `react` in the Power |

**A rule** (`RuleSpec`): `name`, `mods`, `on`, `acts`, `reacts`, `aura`, `atkOpts`, `stack`, `strength`, `tags`, `custom`, and `multi` (section 13). `aura: [{ r, who, los?, area?, if?, mods?, on?, name? }]` speaks for others near the holder, `who` being `ally allyOrSelf enemy any other`: `area: true` for a printed "Aura X" (2.7.3), and without it for "within X". `tags`: `explosion sound speech tremor stone heat cold gas smoke`, `ice sand thirst fatigue climate` (Weather, see `noWeather`), `dangerous trap` (see `spring`), `parry` (it counts as a Parry), `undying` (see `noRise`), and `curse control form disguise` (see `dispel`).

**An act** (`ActSpec`): `{ id, name?, cost, limit?, uses?, if?, target?, harmful?, do, affects?, interact?, reach?, for?, caps?, open?, opts?, tags?, power? }`. `cost: { ap?, nrg?, luck?, hp?, wound?, item?: { e, q? } }`. `opts: [{ id, label, cost?, if? }]` are chosen with it and read with `pick('id')`. For `reach for caps open`, see Objects in section 8.

**Whose rule speaks when.** A rule in the bag counts while it is carried, but a poison or an oil only from the weapon that it is on. A worn or wielded item's rule counts while it is equipped. A rule printed on a weapon speaks only for attacks made with it. A shield that is a weapon too (4161, 4162) has everything in `rules['shd.<id>']`. `rules['qual.a.<id>#shield']` is the Shield half of an armour quality (7.11), and `qual.a.<id>` the Chest half. `rules['hero.basic.<name>']` is what one printed Hero's own sheet says and no shared entry does (17333): that Hero alone holds it.

## 3. Who is who

In every expression and in every `to`, `who`, and `of`:

| Role | In an ability or a Power | In a trigger (`on`) | In a mod |
|---|---|---|---|
| `self` | the user | who holds the rule | who has the modifier |
| `tgt` | the first target, or whom an op is acting on now | the other one in the event | the other one: target of the attack, or attacker for defence keys |
| `by` | the user | who caused the event | the attacker or source |
| `own` | the user | who made the rule (caster of an ongoing effect) | the same |
| `it` | the current item of `each`, and each candidate of a filter | whom the event is about | |

- In triggers of zones, weather, scenario rules, and Auras, the combatant of the event is `self` (zones, global rules) or `it` (Auras).
- `t0` to `t9`: the choices of each `TargetSpec` in order, with `t0.first` and `t0.rest`. `area`: everyone in the area who is hit. `$name`: saved by `as`, `pickUnits`, or `set`. Also `tgt.maker` (whose Summon it is), `self.primary`, and `self.lastHit`.
- `targets`: all whom the current attack or Power chose (an `extra` for a Sweep goes `to: 'targets'`). `affected`: those in its area as well. `hit`: all whom it has damaged.
- `passed` in `moveEnd`: everyone whose space they moved through. `passed(adj)`: everyone they came adjacent to.
- Several with `+`, each once: `to: 't0 + $near'`. In a Power that is one roll for them all (8.2).
- **Queries:** `enemies allies alliesOrSelf others any heroes monsters koAllies deadAllies held (centre, distance?, los?, filter?)`: `allies(self, 8, it.key == 'mon.orc')`, and "in LOS" at any distance is `enemies(self, 99, los)`. The distance is in inches, `adj`, or `melee`. **"Within 1"" takes in every adjacent square, a diagonal one too (2.6, owner): so do a bare 1 in a query, in `within`, `range`, and `near`, and `dist(a, b) <= 1`. An area of 1" (`aura`, `burst`) does not.** A Hero at 0 HP counts (461). `enemiesUp alliesUp heroesUp` leave them out. Without a centre: `all() heroes() heroes(0) heroes(1) monsters()`, `0` and `1` being the parties. As the `to`, `who`, or `of` of an op, a query with a distance in inches is an effect on each of them, and so stops at Blocking Terrain as an Aura does (RC532 772). A sleeping Monster with Still Form is an enemy for it only where it deals damage (7854). `nearObj(a,'orb',6,1)` asks the same of an object. In `count()`, `nearest()`, and conditions it is a plain distance.
- `nearest(<query>)`: `nearest(enemies(self, 8, los, !it.prone))`. A tie is rolled (664), or settled as 7683 says for a Monster, among enemies and `others`. Several ops about the same one stand in `each { of: 'nearest(...)', do }`. When a player may choose among equals: `pickUnits` with `if: 'nearest(self, tgt)'`.
- An op runs its `if` and its dice expressions with `tgt` set to each combatant of `to` in turn.

**Places.** Where an op takes a place, and as the centre of a query, these stand beside every combatant word:

| Word | Is |
|---|---|
| `t0`, `$name`, `point` | a chosen or saved square. `point` is the first chosen one, or the centre of a zone in its own rule. For an area with even sides (2"x2", 4"x4") that is the block of four squares in the middle |
| `origin` | the origin square of the area alone, one of those four (R-193): "directly away from the centre" of Shatter (5700) is `from: 'origin'` |
| `sq:tgt` | where they stand now, or stood when they fell and were removed. An Aura zone `at: 'sq:tgt'` stays there, and one `at: 'tgt'` goes along |
| `obj`, `obj:lodestone` | the object at hand (in a mod about a Check or an Interact: the one that it is about), or the nearest with this key or kind, also when somebody carries it |
| `v:at` | a place that `grant { v: { at: "at('obj:chime')" } }` has kept on the rule |
| `mark:altar`, `terrain:dangerous` | the nearest square of this mark or zone of the map, or of terrain with this tag or label |
| `edge:nearest`, `edge:random`, `centre` | of the battlefield |

In an expression a place stands in `at(...)`: `dist(tgt, at(t0)) <= 1`, `at('terrain:dangerous') < 0` (there is none). `$sq` is a place as it is: `terrain($sq, 'cover')`. Sides around a place are those of `self`.

## 4. Expressions

Integers only. `/` rounds down. An unknown name fails.

- **Members** (`tgt.hp`)
  - Numbers: `hp maxHp thp ap nrg luck lvl wounds cv STR DEX INT SPI dexMod sz spd`, `chain` (Multiple Attacks), `reach hideDist` (inches), `died` (the round), `spent` (AP in this activation), and `spentOn('move')`, on `move shift attack push trip power scroll item ability interact stand hide spot reload wait douse react other`.
  - Kinds: `hero hireling summon companion monster boss npc thing` (`thing`: the body of an object), `living undead construct fiend fey beast celestial`, `tag('x')`, `cls key side group id z`, and `inGroup('Revenants')` (name, number, or `key`).
  - State: every condition by name (`prone bleeding blinded burning cursed frightened hidden immobilized invisible knockedOut poisoned silenced sleeping slowed stunned weakened`), `engaged acting acted awake carrying bloodied hurt inPlay still hiddenOrInvisible`, `flies climbs swims` (has such a Speed), and `flying swimming water` (doing it, or in water, now).
  - Gear: `shield chest` (wears one), `metalChest metal` (on the chest, anywhere), `weapons hands twoHanded` (how many weapons, hands in use, and a weapon in both hands), `light`.
  - Others: `maker guide primary lastHit` (whose Summon, whom an NPC follows, a Monster's Primary Target, and who damaged them last), `form` (the entry that made their form, or `''`).
  - `used('key') x('key') tally('key')`, `bears('totem')` (carries this object), `fits(2)` (there is room for them at this Size), and `contests mayCarry busy('open')` (section 8, Objects).
- **The Source** (`atk.`, and `trig.` in a Reaction for the one that it answers)
  - What it is: `attack` (any), `weapon` (not a natural attack), `melee ranged thrown unarmed power scroll ability item hazard weather spell area reflex reaction`, `free` (a free attack), `harmful damaging loss` (`loss`: HP loss alone), and `of('power')`, the kind of entry that it comes from: `attack power scroll special potion poison gear trinket weather ability` (`special` is a special item, and the zone of a Power is still a Power).
  - Its facts: `type tier trad ent ab` (`'STR'` or `'DEX'`), `nth tm` (which attack of the chain, Total Miss), `crit total base dealt exploded`, `ap nrg` (what it cost), `moved`, `hiddenAtStart` (Hidden when it was declared, where `self.hidden` is about now).
  - Its weapon: `primary offhand light twoHanded` (needs two hands), `twoHands` (held in both), `physical magical metal trait('heavy') hasType('fire')`.
  - Its targets: `targets` (how many), `at(tgt)` (is it one?), `dealtTo(tgt)`, `parriedBy(tgt)`, `dodged blocked parried`, `reacts('react.parry')`, and the lists `tg aff` for `in(atk.tg, self)`.
  - `tag('sound')`: one of the `tags` of the Power, act, rule, or `area`, or a `tag` of the op `cast`. The function `rangedPower()` (without `atk.`): the Source is a Power with a Range other than Self, also when it places an area within that Range (R-99). `causes('condition')`: could it do this to others? `condition` (any negative one), `force`, or the name of one.
- **Functions**
  - `min max floor half ceil(a,b) abs`, `in(list, a)`, `v('name', default)` (numbers fixed on the rule), `n('name', default)` (saved numbers, and the size of saved lists), `e('key')` (facts of the event), `pick('option')`, `first('round','key')`, `scen('key')`, `climate('mire')`, `uses('wounds')` (does this game use Wounds, `injuries`, `luck`, or the `treasury`), `fn('custom', ...)`.
  - Two combatants: `dist adj los cover hideCover higher below ally enemy allyOrSelf same`, `hideCover` is Cover that counts for Hidden, so not that of a combatant on the sight line (R-138), `sees(a,b)` (LOS, and neither Hidden nor Invisible to `a`), `inReach(a,b)`, `grounded(a,b)`, `route(a,b)`, `nearest(self,tgt)` (none of their enemies is closer), `allyOn(self,tgt)` (engaged by an ally of `self`), `pack(self,tgt)`, `damagedBy(a,b)` (what `b` did to `a` in the battle, or with `'round'` or `'act'`), `run(a,b)` (inches of the longest straight run toward `b` in this activation, and with `'act'` by the Move action alone).
  - One: `has(a,'id')` (with a third argument `self`: only a copy that `self` made), `cond(a,'prone')`, `count('enemies',a,3)` (as in a query), `item(a,'gear.lockpicks')` (how many), `canHide(a)`, `lit(a)` (its light, or `''`), `holds(a,'melee')` (a weapon in hand, by `melee`, trait, type, or id), `wpn(n('item'),'blunt')` (the same for an item), `knows(a,'divine',1)` (Powers of a Tradition or `'any'`, and of one Tier), `speedBy(a,'fly')`.
  - Ground: `terrain(a,'natural')`, `nearTerrain(a,'any',2)`, `dark(a)`, `treads(a,'enters')` (in the area of a zone and not in the air above it, R-327: one trigger each on `enters`, `moveEnd`, and `fell`, each with the name of its own hook. Forced movement enters where its feet are on the ground, wherever it ends. Dangerous Terrain also hurts whoever ends a movement inside it, 905: `inside: true` on `enters`, and `treads(a,'lands')` on `fell`), `strides()` (in a trigger of movement: it is a Move, a Shift, or forced movement, and no fall, teleport, or placement, as "moves within" asks: RC532 1505), `auraTo(a,b,3)` (within so many inches, with no Blocking Terrain between, as an Aura reaches), `been(a,$sq)` (this round), `inMark(a,'altar') nearMark(a,'altar',1) inZoneOf(a,'Name') quadrant(a)`.
  - Objects: `o('fact') objs('orb') nearObj(a,'orb',1) controls('altar',2) lastTo('totem','round')`. Effects: `ongoing('power scroll', 20, true)` (how many `dispel` would find). Checks: `resists about`. `tagged('heat')`: of what the Source or the condition comes from, or of a dangerous place. Monsters: `ready hits perceives`.
- **Constants:** `apl size round scale pve dark coin amount kind result inches ab against cname dtype emp`. `size` is Party Size, `scale` Boss Scale (10163: fixed when the Boss is placed, and in competitive play the starting Heroes of every party hostile to it, so set `hostile` in the same `arrive`; a Boss's own rule reads its own, any other rule that of the first Boss), `coin` 2 + 4 x APL, and `dark` is true while the whole battlefield is in Darkness.
- **Terrain words** (`terrain`, `nearTerrain`, `where`): `open cover impassable blocking`, `natural difficult dangerous slippery shallow deep pit stair door bridge climbable flammable breakable indoors`, `water ice`, `'cover terrain'` (Cover terrain alone), `'any cover'` (that, or anything else that gives a space Cover, such as Darkness: R-22), a label of the map (`'rocky'`), and `any` for a terrain piece as against bare ground. Several are any of them. `nearTerrain` takes inches or `'adj'`, and a fourth argument leaves out the piece that they stand on.
- **Dice:** `2d8 + INT`, `(self.lvl)d6`, `1d(v('d'))`. `STR DEX INT SPI LVL` alone are those of `self`.

## 5. Mods: answers to questions

`{ q, v?, type?, if?, once?, uses?, min?, may?, stack? }`. Numbers add up, and flags are true if any mod says so. `v` may be a number, an expression, or dice where the table says so. `if` sees the Source and the other combatant.

**Same-named copies** (500): one instance does all that it says to a combatant, and the others nothing. An entry with an Aura or a `within` goes by its printed name, any other rule by its id: give both a `name` if two entries print one effect. The strongest copy counts, then the one that lasts longest, then the latest. The engine compares the first number of a rule: **write `strength` when another number decides**, and `stack: true` when the text says that they add up.

| Keys | Meaning |
|---|---|
| `speed speedMax speedMin speedHalve` | inches; cap, floor, halved, for every mode of movement (R-220) |
| `av ad shieldAv` | plain AV; added to a roll of Chest AD; added to the AV of a Block |
| `adAdv shieldAdv` | Advantage on the roll of Chest AD, and of shield AD in a Block: one more die, the lowest ignored (17967). Nothing where no AD is rolled |
| `hpMax nrgMax luckMax apMax str dex int spi size` | statistics (`size` in a `grant` only) |
| `fly swim climb burrow` | movement modes in inches (`v: 0`: at ground Speed) |
| `sight perception` | LOS is at most so many inches; how far a Monster perceives |
| `darkvision superDark blindsight light hideDist` | inches: see Sight and Hidden |
| `reach reachPlus range rangeSet rangeMax rangeMult` | melee distance; inches added to it (both serve a Trip too, unless `if: 'atk.attack'`); + to range; a new range; a cap; a multiple of the listed range |
| `check checkAdv checkDis checkAuto dodge cast castAdv castDis` | Checks (`type` = one ability). `kind` = `cast dodge climb jump terrain slip push trip spot interact check` |
| `checkNat rerollHigh castDisOn` | the d20 counts as this number; a d20 of `v` or more is rolled again and the lower counts; Disadvantage on the Casting Check of whoever (`tgt`) targets or includes them |
| `critCast` | `v: 20`: a pass with this total is a Critical Cast, but never on a natural 1. No `v`: every one is, whatever the die shows |
| `dmg bonusDice baseDice` | flat or dice, of `type` or the primary type; non-exploding dice of a type; more base dice of the weapon, which crit and explode. `dmg: '-1d6'` takes a die off. `fixed: true` on a `dmg` whose text says "damage" and not "damage rolls" (3066): it adds to a fixed amount too |
| `dieStep setDie critOn` | die size along 2, 3, 4, 6, 8, 10, 12; a new one; how many faces below the maximum also crit |
| `dmgAdv dmgDis noAdv noDis` | Advantage and Disadvantage on damage rolls; none, on Checks and damage rolls, from the causes in `v`: `cover elevation prone multiple blinded weakened frightened invisible hidden water sweep reflex shaken level access push trip entangle`, or a rule's name in lower case. `{ q: 'noDis', v: 'cover', if: 'atk.ranged' }` |
| `noCrit noExplode rerollOnes rerollLow bumpDie maxDie dmgType noChain attackMax` | as named. `rerollOnes` `v: 'all'` for every 1. `rerollLow`: every die of `v` or less once. `maxDie`: n retained dice count as maximum. `dmgType` changes the primary type of the roll, and with `type: 'all'` every type in it, whatever is added too: "your Arcane Spell damage uses that type" (5760) |
| `ignoreAv sureDmg` | a number, or no `v` for all; so much of the physical damage gets past any AV |
| `finalDmg` | added to what each target suffers, after everything else. `dmg` comes before AV, and once for a shared roll |
| `ignoreResist ignoreImmune ignoreElev ignoreCover` | the first two: `v` = types, or `'all'`. `ignoreCover`: `'through' 'area' 'units' 'veil' 'dark'`, or no `v` for all of it, Darkness too (R-219) |
| `heal` | HP that the holder's healing restores in addition, for each `tgt`. `e('ent') e('what') e('trad') e('tier')` |
| `venom` | damage of a coating |
| `gearOff` | `v` = what does nothing for the holder: `chest shield hands weapons armour` (Chest and shield protect nobody, and still weigh), and `wards`, the protection of Powers and scrolls. No `if`: grant the rule instead |
| `dexPen` | added to the DEX Pen of Chest armour. `e('str')` = its STR Req |
| `defAdv defDis defDmg defCrit defNoCrit` | read on the target, about damage rolls against it |
| `defNoRider dropExplode` | a Critical Hit has no universal rider, or with `v: 'all'` no effect at all but exploding dice, without the larger dice of Fatal (D-644); so many dice from explosions are lost, the highest, or with `type: 'first'` the first |
| `defAv defAvMult` | AV against this Source only |
| `maxAd` | every AD die, and every base die of a Parry, counts as its maximum |
| `reduce reduceLoss` | less damage: flat or dice, `type` = types or `physical`, and `type: 'half'` halves the final damage; less HP loss. `e('what')` is the cause, in the words of `resists`: "terrain or weather damage or HP loss" is one of each |
| `resist immune vulnerable` | `v` = damage types, or `'all'` |
| `condImmune condWard` | `v` = condition names, with `by` and `e('what') e('ent') e('how')` as in `condGained`; an enemy effect gives none of its conditions |
| `condSkip` | A condition that is never gained, by `e('c')`: nothing hears of it, and no immunity follows. With `once`, the first one alone (D-1052) |
| `noRise noRemove` | nothing brings them back above 0 HP, nor works that has `tags: ['undying']` (**give it to every rule by which a Monster returns or stays in play at 0 HP**); no effect removes them while they have HP |
| `untargetable cover noCover unaffected` | by whom: `if` (`by`, `tgt` = who looks, `atk.`). `untargetable`: `e('kind')` = `enemy ally self`, and `e('what') e('ent') e('harmful') e('tier') e('trad')`. `noCover`: `e('from')` = `terrain space unit dark rule`. `unaffected`: nothing that this Source does has any effect on them, whatever the op. A trigger that runs inside another Source, or without one, is asked about as a Source of its own entry too, so `atk.of()` with `'power'`, `'scroll'`, and `'special'` covers the rider of a special weapon and the answer of a special cloak, and leaves the attack, its traits, and talents alone (12583). `atk.power` alone misses what a Power does later. "Ranged attacks from more than 10" away treat the target as having Cover" (11992): `{ q: 'cover', if: 'atk.attack && atk.ranged && dist(self, tgt) > 10' }`, which `cover(a, b)` sees too while `b` makes that attack |
| `noAct noReact noReflex noAttack noPower noHeal canReact noShield` | permissions. `noAttack`: `e('how')` = `melee ranged thrown`. `noPower`: `v` = traditions, with `e('harmful') e('tier') e('trad') e('scroll') e('ent')` |
| `noUse` | `v` = actions that they cannot take: `move shift attack push trip power scroll item bandage ability interact gear stand hide wait douse spot reload`, `free` (every 0 AP action), and `block parry dodge reflex`. `gear` is a change of what they hold, and `interact` covers it, `bandage`, and items with `interact: true`. `paidAttack` closes only attacks on which AP are spent, Reflex Attacks too (7286, D-616), and `attack` also closes what costs AP and makes its user attack, unless that says `free: true` or stands in a `choose` (7286). `if` hears `e('harmful')`: "cannot use harmful Special Abilities" (4909) is `{ q: 'noUse', v: 'ability', if: "e('harmful')" }`, which leaves a Monster its harmless AI Steps and abilities. An act that attacks is harmful, unless it says `harmful: false` |
| `canParry canBlock` | may Parry with this weapon (`v: 'ranged'`: against ranged attacks too); `v` = more damage types that a Block may be used against |
| `barRx` | what nobody can answer the holder's Source with: `block dodge parry reflex`, `damage` (whatever reduces, prevents, redirects, or negates it), or `all` |
| `noGain noLose noBoon` | `v` = `ap nrg luck thp`, never gained; `ap nrg`, which no effect takes; nothing out of what the ally `by` does |
| `steer` | whoever made it decides for the holder, in the holder's activation: `v` = `path`, `targets`, or `attacks` (a Monster: one movement and one attack step, in place of the script). Never into Dangerous Terrain, and never against their own friends (R-13). `until: 'nextActEnd'`, or `once: 'next'` for one movement |
| `noAiSteps priority aiCloser` | a Monster uses none of its AI Steps; section 13; inches that they count as closer to a Monster that chooses its Primary Target |
| `uncounted` | on a Monster: `tgt` does not count where it places an Area of Effect, and is affected all the same (16094) |
| `plainTie` | on a Monster, beside a `priority`: among those it picks out, equal distance and HP go straight to Random Determination, whoever attacked last (15865) |
| `noWake` | they do not wake `tgt`. On a Monster, `e('why')` = `near seen noise damaged` does not wake it, or with `v: 6` only on a 6 of 1d6 |
| `noEngage` | Engaged with nobody, and nobody with them, however near (no `if`): a Burrow marker that can still be attacked (14053). Adjacency stays what it is |
| `noContest noSpace` | does not count for objectives, and carries none; takes up no space (no `if`): in nobody's way, and a wall may be laid there, but every area on their squares reaches them |
| `noMove noShift noTeleport noForced noJump noClimb noProne noProvoke noTerrainCheck` | what cannot happen, or need not be rolled: see Movement |
| `ignoreTerrain waive allDifficult shun leash barred forcedOn forcedBy` | see Movement |
| `moveThrough ignoreHazard jumpFree climbFree` | `'all'`, `'thin'`, or enemies; hazards; inches of a Jump without a Check; `'cheap' 'sure' 'any' 'all'` (in the rule of a zone: for each Climb within its squares) |
| `tripSize spotRange noSpot handsMax interactReach` | Sizes above their own that they can Trip; inches of Spot in place of 12; who (`tgt`) cannot Spot them; hands; inches added to Interact, with `e('okind')` |
| `seeInvisible seeHidden noHiddenAdv hideAnywhere noHide stayHidden sightFree ignoreBlind` | see Sight and Hidden |
| `costAp costNrg costBlood standCost` | change of a cost. `e('kind')`: `power scroll empower ability react trigger may`, a Reaction's id, or an action, with `e('ent') e('tier') e('trad') e('damaging') e('heals') e('cures') e('harmful')`, and `e('ap') e('nrg')` before any change. `costBlood`: `e('blood')`, and `e('ok')` if the Casting Check succeeded |
| `coins treasureAdv` | rewards |
| `noWeather` | the Weather, the Cavern Condition, and every rule with `tags: ['climate']` do nothing to them. `v`: only one with this word in its `tags`. `type`: only its `speed` or its `aim` (Disadvantage on damage rolls, such as beyond 10" in heavy rain: "ignore range penalties caused solely by weather") |
| `powerWall` | in the rule of an item: once it stands on the battlefield as terrain (`object { item: true, terrain }`), it is Blocking Terrain for the LOS and the areas of Powers of the Tiers in `v`, and for nothing else: `v: '1 2'` (4726). `terrain: { type: 1, powerWall: '1 2' }` of an `object` or a `zone` says it of any terrain |
| `custom` | a question that has no key: `{ q: 'custom', if: "e('k') == 'hover'" }`. `'nearest'`: whose movement has to stop where nobody may stand is placed in the nearest legal space, and not back at the last legal position (4263) |

**Custom questions** (`grep` for the name in `src/engine/` to see when):

- Damage: `noFatalDeadly offhandDice reflexPlain noSweep siege` (double damage to objects), `masterAd:chest masterAd:shield parry parryFoe returns keepThrown venom venomAdv poisonExplodes poisonOnes` (the last two are asked of whoever applied the poison).
- Actions: `may:interact may:spot may:hide may:push may:trip may:carry may:contest` (what a Summon may do after all), `mayLeave injury readsScrolls moreScrolls castInMetal`, and `luckAdv` (a reroll paid with Luck has Advantage, `e('kind')` = `check damage`).
- Movement: `leap jumpRise glide aloneMove noFallProne`, `leap` is Standing Leap (routes walk wherever a walk costs the same, and a route longer than the movement ends with as much of its next Jump as is paid for: 7707, 7763), `hover` (may stay in the air when a Move ends), `windy` (in flight, all air is Difficult Terrain), `tether` (`v: 'own'`: never farther from its maker than now), `shiftAction` (`v` = inches of the Shift action), `noAllyMove`, and `noFallLoss` (`e('d')` = inches of the fall, `e('moved')` = no legal space below).
- Monsters: `stillForm keenWake`. A side (`e('side')`): `init` (a bonus), `initAdv`, `initTwice` (two rolls to choose from), and `initSkip` (no PvE Initiative: the Party Phase is first).

### Checks

Most of these facts are read from the program of the effect: its author writes nothing.

- `resists('x')`: what the one who rolls resists. Every condition, damage type, and forced movement that its `fail` or `$xFailed` brings, a condition that its `pass` ends (an Interact: only its `against`), `move`, `choice` (forced attacks and targets, also by a mod `steer` or `priority` that it grants; `steer: 'path'` counts as `move`, 3073), `area` (a Dodge included), and what calls for it: `attack power scroll item ability poison hazard weather terrain fall trip action condition rule`. What nobody can read stands in `against` of the op: `smoke wind water illusion gas lift pray escape entangle`, or any word above.
- `about('x')`: from `about` of the op, and the kind and `tags` of the object: `mechanical magical lock force door chest trap hazard objective object clue inscription track beast monster lever mark wound sight hearing speech search`. A Blinded combatant rolls `sight` with Disadvantage.
- "Checks against you" are those of others, so an `aura` of the holder says it: `{ q: 'checkDis', if: 'atk.power && atk.harmful && atk.at(own)' }`.
- More facts: `e('okind') e('okey') e('oid') e('primary')` (the object, which stands at `at('obj')`), `e('what') e('ent') e('tier') e('trad') e('scroll') e('byKind')` (what calls for it), `e('rx')` (part of a Reaction), and `by`.

### Sight and Hidden

- `darkvision`: Darkness within so many inches. `superDark`: that of a Monster, which sees in Magical Darkness too (7765). `blindsight`: all of 7726. Tremorsense: a `perception` with `type: 'sense', v: 9, if: 'grounded(self, tgt)'`.
- `sight` with `type: 'dark'` is a cap that sight in the dark lifts. `sightFree` lifts caps and `dim` zones, but none that the holder carries, such as a poison. `ignoreBlind`: `v` = `sight` (the 2"), `dis` (the Disadvantage), or `all`.
- `hideDist` asks with the enemy as `by`: `{ q: 'hideDist', v: 0, if: 'hideCover(self, by)' }`. `hideAnywhere` with `v: 'cover'`: only as if in Cover from everybody. `noHiddenAdv`, on the target: Hidden attackers gain no benefit.
- `stayHidden` asks with `e('kind')` for each thing that ends Hidden: `attack` (also a harmful Power or ability), `cover`, `near`, `engaged`, `light`, and `reveal` for the last four together. `invisible` is what ends Invisible. For `attack` and `invisible`, `e('how')` = `attack power scroll item ability push trip`.

### Movement

- `ignoreTerrain`: whose additional cost and whose Checks they ignore. No `v`: the cost of all Difficult Terrain. Else `natural weather ice rain wind shallow water web slippery`: `ice` is ice, snow, and frost with their Checks, `water` is Deep Water too, `web` is a Webbed Section (of the map, or a zone whose `terrain` has `cause: 'web'`) and not the ground under it, `slippery` every Check of Slippery Terrain, and `slippery-weather` (`-ice -rain -wind -water -natural -web`) only the Checks of that cause.
- `waive`: inches of additional cost that each Move ignores. `type: 'natural'`: of natural and weather-made terrain only. `type: 'act'`: once for the whole activation. `allDifficult`: every square is Difficult Terrain, but not in flight (R-180).
- `noMove noShift` ask with `e('act')` (the action, or a Monster's standard movement), or else `e('granted')` and `by`, with `e('ability')` as well when a Monster's own AI Step or Special Ability directs it (`approach`: "cannot move through a Special Ability or other rule" is `if: "e('granted') || e('ability')"`, 4397), and with `e('how')` = `walk shift fly swim climb burrow`. `noTeleport`: `by`, and `e('granted')` when somebody else does it. `noForced`: `by`, `e('kind')` = `push pull slide`, and `e('ent')`.
- `forcedOn` for whoever is moved, and `forcedBy` for whoever moves them: inches added, with the same facts. `type: 'may'` is "by up to".
- `shun`: no step ends closer to those for whom it is true: `if: 'same(tgt, own)'`. `leash`: never more than `v` inches from whoever made the rule, or from the place in `type`: `'obj:heart'`, `'mark:door'`, or `'v:home'`. `barred`, in the rule of a zone: whoever makes its `if` true cannot willingly enter, but may walk out, and with `type: 'avoid'` a Monster goes round where it can. `type: 'hazard'` keeps nobody out: a failed Jump stops before the area (1405), and a Monster takes another way that is as short (7698). An area whose triggers ask `treads` is one by itself, for whoever makes the rest of their `if` true (R-331). So is an area whose trigger on `enters` or `moveStep` (without `within`) damages, tests, or gives a negative condition (an op `custom` that does so says `harm: true`): for those whom `who`, `if`, `once`, and the conditions in its program let it harm now, and with `rim` also in the squares from which it is touched. The same goes for the rule of an object whose trigger on `enters` or `moveStep` has a `within`: its marker, and the ground within that distance. An object whose trap is another rule carries the word itself, for its own squares, and a rule of the whole battle names them with `cells`, an expression that gives a list of squares. In flight, only what its landing touches counts, but a trigger that answers `e('kind') == 'fly'` and does not ask `treads` counts along the whole way, as does the word itself with `air: true` (R-334). A zone with `hazard: 'trap'` is painted as a hazard, and its rule says whom it harms: its ground is no Dangerous Terrain. Give the word to any other area that does something to whoever enters and has no `hazard: true`. Forced movement is not willing. In the same place, `noPast`: whoever makes its `if` true cannot target anything along a sight line that crosses the zone (combatants on either side, objects, squares, and the origins of areas, also where no LOS is needed), while everybody else sees and aims as before, and `noRaze`: they neither open nor destroy the terrain and the objects there (5114). An area placed in front of the zone still spreads past it.

### Limits

`once` says how often a mod, a trigger, or an act (`limit`) works. The mod is used up when it has had its effect, never by a preview.

| `once` | Text |
|---|---|
| `'act'`, `'turn'`, `'round'` | once from one activation of theirs to the next, in anybody's activation, in a round |
| `'source'` | once for each attack, Power, or other Source: "once per attack" |
| `'adventure'` | once for as long as the rule lasts. In a zone, "the first time each enemy enters" |
| `'party'` | once an adventure for the whole party, however many of its members have the rule |
| `'next'` | the next time, and then the granted rule is over |
| `'recharge'` | triggers of Monsters: section 13 |

- One attack, Check, or Power is one use for every mod of the rule with the same `once`, and a reroll keeps what the first roll had. `uses: 2` allows two.
- Two mods with `next` in one `grant` are "the next attack or Check, whichever comes first". "The next damage roll and the next Casting Check" are two. "The next ally who ..." is a mod in an `aura` or a zone.
- `min` is the floor of a reduction, for costs and for `range`: `{ q: 'costAp', v: -1, min: 1 }`. Without it an NRG cost stops at 1 (5309) and an AP cost at 0.
- `inst: true` beside `once: 'next'` waits for the next damage instance, so that a Total Miss does not use it up (RC532 1602).
- `may: 'Add 1d4'` asks the holder first, with that text on the button, for the keys of Checks, damage rolls, and mitigation. Monsters always use it. Two texts in one rule with the same `once` are alternatives, and one roll: "Advantage on that roll or +2" (11200) is `{ q: 'adAdv', once: 'next', may: 'Advantage on the AD' }` beside `{ q: 'ad', v: 2, once: 'next', may: '+2 to the AD' }`.
- A reward token of a scenario is a rule granted `until: 'adventure'` with `once: 'next'`, and is gone when it is spent or the adventure ends (11031). `limit: 'next'` on an act of that rule spends the same token.
- The engine sees to the Bonus AP Effect Limit (8.2), to the highest of several potion bonuses of one type (4177), and to the best item bonus (7.4; `stack: 'item' | 'slot' | 'none'` corrects it). Write what the entry says and nothing about them.

## 6. Triggers

`{ at, who?, within?, if?, once?, uses?, may?, cost?, after?, whole?, inside?, byAny?, do }`. `byAny: true` on a weapon's own rule: any means count while it is equipped, not only attacks with it (D-478). `once` and `uses` as in Limits. `who` is whose event: `self` (default), `ally`, `enemy`, `any`, `allyOrSelf`. `within`: inches from the holder, `'adj'`, or `'melee'`. `may` asks the holder's controller, with that text on the button. `whole` and `inside`: section 8.

| Hook | Subject (`it`), then `tgt` | Facts |
|---|---|---|
| `battleStart battleEnd roundStart roundEnd partyPhaseStart partyPhaseEnd monsterPhaseStart monsterPhaseEnd` | everyone | `battleEnd` reaches the whole Active Party, also who was extracted or is Knocked Out: `e('won')`, and `e('grade')` = `major costly withdrawal catastrophe win draw conceded`. Coins that it brings are banked |
| `actStart actEnd` | who activates | |
| `attackDeclared attackRolled attackCrit attackMissed attackDone` | attacker, first target (`e('targets')`: all) | `amount` = total, `e('r')` = 1 for a Critical Hit, `e('zero')` = how many fell to 0 HP (`attackDone`) |
| `attackHit` | attacker, each target that did not Dodge | `amount` = damage dealt, also 0, `e('crit') e('zero') e('parried')` |
| `attackDamaged dealtDamage` | attacker, victim | `amount` = final damage, `dtype`, `e('crit') e('zero')`. `dealtDamage` is every Source, `attackDamaged` attacks only |
| `incoming` | victim, attacker | damage is about to be suffered, after AV and types. Answer with `mitigate` |
| `damaged` | victim, attacker | the same as `dealtDamage`, with `e('was')` = HP before it, and `e('types')`. Whom the blow has defeated answers as well |
| `lostHp healed` | who | `amount`, and for `lostHp` `e('was') e('ent') e('what') e('thp')` (how much of `amount` Temporary HP absorbed) |
| `zeroBefore zeroAfter defeats wounded died` | who falls (`defeats`: who did it) | `zeroBefore`: `e('kind')` = `damage loss`, and `e('sure')` = 1 for a loss that cannot be reduced |
| `blocked dodged parried` | the defender, `by` the attacker | |
| `checkRolled checkPassed checkFailed checkCrit` | who rolled, against whom | every fact of a Check, `ab`, `e('nat')`, `amount` = the total, `e('r')` = 1 if it passes. `checkPassed` and `checkFailed` come before what the result brings |
| `actionDone` | who, and `tgt` of a Push, Trip, Spot, or attack | after a declared action, and after the op `hide`: `e('kind')`, a word of `spentOn` or `douse`, `e('ok')` = 1 if it succeeded, `e('ent')` |
| `castDeclared castDone castFailed critCast bloodPrice scrollRead itemUsed` | the user | `e('tier') e('trad')`, `kind` = the Power's id, and `e('nat')` once the die is rolled. `castDone` comes after the effect, with `e('ok')` (a Sorcery works without) and `e('r')` = 1 for a Critical Cast |
| `abilityUsed` | who uses an ability, a tool, or an item, before its effect | `kind` = the path of the act, `e('ent') e('harmful')`, `e('what')` = `ability interact item step` (`step`: an AI Step) |
| `treasure` | who found it; reaches the whole Active Party | `$items` and `$potions` (entries), and `amount` = coins |
| `moveStart moveStep moveEnd enters leaves teleported` | who moves | `kind` = mode (`shift` too), `amount` = inches, `e('moved')` = squares, `e('act')` = 1 for the Move or Shift action. `moveEnd`: `e('done')` = 1 if nothing cut it short, inches of the longest `e('run')` and `e('jump')`, squares entered of `e('difficult')` and `e('cover')`, and `$left`, the last square that they left |
| `resized` | who changed Size | `amount` = steps up or down. Growing may bring them beside something |
| `forcedEnd collided fell` | who was moved | `amount` = inches, `e('how')` = `push pull slide`, `e('dir')`, `e('ent')` (`'act.push'`: the action). `passed(adj)` works in `forcedEnd`. `collided`: `tgt` = whom they struck. `fell`: `e('moved')` |
| `condGained condEnded hiddenLost` | who | `cname`, and for `condGained` `by e('ent') e('what')`, and `e('how')` = `push pull slide` if the same Source moved them before, `fall`, or `''` |
| `apSpent reactionUsed interacted pickedUp dropped claimed extracted` | who | `apSpent`: `amount`, and `e('kind')` as in `spentOn` |
| `woke summoned placed attached removed` | who | |
| `resolved` | whose effect it was | every attack, Power, ability, or hazard, when it is over. `within`, and the rule of a zone, are measured to the squares that it affected: "an Explosion within 6"" is `{ at: 'resolved', who: 'any', within: 6, if: "atk.tag('explosion')" }` |
| `venomed` | attacker, victim | `amount` = damage of the coating, `e('poison')` = its poison part, `e('zero')` |
| `aimed` | who is chosen by an attack, Power, scroll, ability, or item, or stands in its area; `by` uses it | once for each Source, after redirection, and before every Check and die against them. Answer with `spare` or `divert`. A Push or a Trip comes too, before its Check, with `e('kind') == 'push'` or `'trip'` and no Source, so that every `atk.` word is false: answer it with `divert` |
| `destroyed` | an object at 0 HP | `by`, `kind` = what it is, `e('type')` = the type of the damage |
| `tally` | who changed it | `kind` = its name, `amount` = its new total, `e('d')` = the change |
| `rung` | who rang | `kind` = `bell` or `chime` |

- `attackRolled` is the place for `extra` damage. "When this attack damages a target" is `attackDamaged`. "After the attack", of the attacker, is `attackDone`. Any other that resolves "after the triggering attack resolves" takes `after: true`: `{ at: 'dodged', after: true, do: [...] }`.
- **Whose damage is it?** The op `damage` in a Power's own program, its delayed effects, and its zone is a damage roll of that Power: tier, tradition, bonuses, and Critical Hits count. Damage that another rule adds inside an attack or a Power is that rule's own: no bonuses, no Critical Hit, and no coating. It fires no `attackDamaged`, and never sets off the trigger that dealt it, whomever it hurts.

## 7. Targets

`{ t, n?, upTo?, who?, range?, los?, if?, near?, distinct?, together?, chain?, attack?, unseen?, shape?, hits?, empty?, apart?, clear?, path?, label?, rank?, prefer? }`

- `t: 'unit'` with `who`: `enemy ally allyOrSelf any other monster hero corpse`. `range`: inches, `'melee'`, or `'global'`. `upTo` allows fewer. `near: [0, 6]`: within 6" of the first choice. `distinct: true`: nobody whom an earlier spec chose. `unseen: true`: also who is Hidden or Invisible. An `if` may look at earlier choices: `'dist(tgt, at(t0)) <= 1'`.
- Several in one spec: `together: 8` (all within 8" of each other), and `chain: 6` ("each within 6" of the previous target", the first measured from the spec before). Every target of a Power is within its Range and in LOS (5281).
- `attack: { how?, with? }`: only whom the user can attack in that way now. Use the same words in the op `attack` that follows.
- `t: 'area'` with `shape`: `{ cone: 4 }`, `{ line: [6, 1] }` (`['range', 1]`: as long as the Range), `{ burst: 2 }`, `{ aura: 3 }`, `{ rect: [2, 2] }`, or `{ wall: 6 }` (1" thick), a `range` for the origin, and `hits` = `enemy ally allyOrSelf any other`. An Aura around the user has no `range`. `empty: true`: only where nobody stands, as a wall always is (R-10). `apart: true`: not over an earlier area.
- `t: 'point'` and `t: 'square'`: a place, and `if` sees it as `$sq`. On a square, `clear: true` is "not adjacent to an enemy", and `path: 0` asks for a legal path from the choice of that spec. `t: 'item'` and `t: 'object'`: `if` sees `n('item')`, `$ikey`, `$slot`, `n('held')`, and `$okey`, `$okind`. `t: 'feature'`: a terrain piece, a door, or a wall, for the op `terrain`. `t: 'self'`: no choice.
- `rank` and `prefer`: whom a Monster takes (section 13).

## 8. Ops

Every op takes `if`, and `Op` in `types.ts` has every argument. **`until`:** `roundEnd` (default), `nextRoundEnd`, `nextRoundStart`, `roundEnd+2`, `actEnd` (the holder's current or next activation), `nextActEnd`, `nextActStart`, `ownActEnd`, `ownNextActEnd`, `ownNextActStart` (of the maker), `curActEnd` (the activation in progress, whoever's), `source` (the Source at hand, or that a Reaction answers), `adventure`, `zone`, and for `grant` alone `lasting`: beyond the adventure, until the Town Phase removes it. Give such a rule its own ledger id.

### Damage, healing, and resources

- `damage { to, roll, type, also?, half?, ignoreAv?, as?, sep?, noDodge?, fixed? }` goes through Reactions, AV, and types (`acid arcane blunt fire holy ice lightning necrotic piercing poison psychic slashing`). A Power or scroll rolls once for all targets. Any other Source has a roll for each: `sep: false` where its text says "each enemy within X" or the like, which is one roll for all (R-267, 750). `half: 'in($ok, tgt)'` halves it for those. `fixed: true`, in a Power: "damage equal to the amount reduced" (7495) is no damage roll. It stays the Power's, with the 1d4 of a Critical Cast (5323), but of the mods for rolls only a `dmg` with `fixed: true` adds to it, and `attackRolled` has `e('fixed')` = 1.
- `extra { to, roll, type? }`, in `attackRolled`: more dice for one combatant, before mitigation. `roll: 'baseDie'` is one more die like the first base die, and with `base: true` it is a base die and explodes (R-36).
- `lose { to, roll, sure?, as? }` is HP loss, without mitigation. `sure: true`: not even `survive` helps. `sure: 'reduce'`: only that it cannot be reduced.
- `mitigate { n }`, in `incoming`: so much is not suffered, or `'all'`.
- `heal { to, roll, as? }`, `thp { to, n, set? }` (`set: true`: exactly `n`, and 0 takes it all away), and `ap nrg luck { to, n, bonus? }`. AP "which must be spent during the current activation" (4276) has `until: 'curActEnd'`, and for some actions alone `for: 'move shift attack'`.
- `wound { to, n? }`: marks Wounds on a Hero, and a negative `n` takes them away. `raise { to, hp, wounds }`: dead Heroes return, Prone, where they fell. "Who died this round" is `t: 'unit', who: 'corpse', if: 'tgt.died == round'`.
- `survive { to, hp, then? }`, in `zeroBefore`: left on this many HP, and `then` runs once they are. `nowound { to, injury? }`, in `zeroAfter`: no Wound and no Injuries Roll (`injury: true`: the roll all the same).
- `cv { to, v }`: what a Monster is worth in the final count, before or after its defeat.

### Conditions, Checks, and ongoing effects

- `cond { to, c, d?, until? }`: without `until`, the condition's own printed duration. `uncond { to, c, n?, may?, of? }`: `c` is a name, a list, `'negative'`, or `'any'`, and `of` asks about `by`: `of: 'by.undead'`.
  - A second copy brings no `condGained`. It only keeps the later end, and a copy without an end takes the end of the other away (1850). So an instance that ends early ("ends after it causes HP loss once", 9821) is laid `until: 'adventure'` as a mark, and at `lostHp` an `fn` asks whether the condition still has its `until`: if not, a lasting copy has come on top, and it stays. See `monsters-12.custom.ts`.
- `check { who, ab, pass?, fail?, crit?, fumble?, adv?, dis?, tn?, against?, about?, as?, terrain? }`: `ab` is one ability, a list, `'best'`, or `'cast'`. `tn: 16` for "against 16". `against` and `about`: section 5, Checks. `as: 'x'` saves who passed in `$x` and who failed in `$xFailed`. Monsters fail every Check but a Terrain Check without rolling (9.1).
- `reroll { adv? }` (in `checkRolled`, or the window `check`), and `pardon` (in `checkFailed`: what the failure would bring is left out).
- `grant { to, rule, until?, v?, weapon? }`: an ongoing effect. Name the inner rule: the name is what stacks and what the player reads. `crit: true`, here and in `zone`: the die of a Critical Cast (5324) goes to the first damage roll that a trigger of this rule makes, so write no `v` and no handler for it. `v: { n: '1d4' }` fixes numbers now, read as `v('n')`. `weapon: 't0'` (an item of the user) or `'choose'` makes it speak for that weapon alone. `to` may be `'party'` (it speaks for each of them, and its uses are counted once for all), `'rival'`, or `'scenario'` (what waits for a later moment).
- `revoke { to, rule, own? }` ends one. `own: true`: only a copy that the user made, for a mark that moves on. `rule: 'form'` ends a form, or another effect that changes Size.
- `dispel { of, to?, within?, n?, all?, may?, bonus?, los?, zones?, with? }` ends ongoing effects, never a passive benefit. `of` lists what made them, `power scroll potion poison item ability`, what they are, `curse control form disguise summon`, and conditions by name. `marks` adds the Summons, conditions, and Temporary HP that a listed maker gave (3476); with `to`, a Summon only when it is the one named. `poison` takes in every condition that a poison gave. `to`: those on somebody, and with `zones: true` the zones that they stand in. `within: 18`: on everybody and everything within 18" of the user. The user chooses one, or `n`, or `all: true`. `bonus: true`: only what helps its holder. `with` reads `tgt` (the holder), `by`, `e('ent') e('made') e('tier')`. `n('ended')` is how many went. Dispel (5754) has `if: "ongoing('power marks', 20, true) > 0"` in the Power.
- `coat { item: 't0', to?, rule?, until?, uses? }` puts the entry's own rule, or `rule`, on a weapon in hand, beside what is on it: one attack uses one coating, the newest unless its user picks another (R-90). A new poison replaces the old one. With `venom` it is used up by the first attack that damages. Any other stays until the end of the round, or `until: 'adventure'`, or for `uses` attacks.
- `form { to, of, ab?, dice?, rule?, v?, until? }`: Speed, Size, AV, movement traits, and attacks are those of `of`, a Wild Shape Form (`'tal.druid.wild-shape.wolf'`), a Monster, or `{ tag: 'beast', lvl: 4 }`, which the user picks with one of its melee attacks. `ab: ['STR', 'SPI']` adds the higher one to the damage, and `dice` is the number of base dice. What the form forbids is yours, in `rule`: `mods: [{ q: 'gearOff', v: 'chest shield hands' }, { q: 'noUse', v: 'power scroll item bandage' }]`, a `zeroAfter` that revokes `'form'`, and an act that does the same.
- `hide { who, may? }`: the Hide action without its cost, and nothing where they cannot Hide. `shake { to }`: what a Monster suffers for lost AP (9.1). `ap` with a negative `n` does it by itself.

### Movement

- `push pull slide { to, d, from?, dir?, toward?, upTo?, collide? }`. `upTo: true`: the controller also chooses how far, or not at all. `slide` goes one way that the controller chooses, also into what blocks it at once (a Collision after 0"), or `from` a place directly away, or `dir`: `'random'`, `'last'` (the direction of the last Push or fall), or a 1d8 of 10.1 rolled before (`'$d'`). A `push` or `pull` takes a `dir` too, but not `'choose'`: "away from the line's centreline" (5851) is one direction, with no choice. `slide { toward: '$foe', clear: true }` (6590): each square nearer to that place, and with `clear` it stops before it is adjacent. It sets `moved` and `collided`.
- `shift move { who, d, may?, toward?, away?, straight?, steps?, dir?, must?, through?, clear?, noReflex?, free?, steer? }`: whoever moves chooses the way, and may stay. `steer: true`: the user chooses it. `toward` and `away`: they end nearer, or farther. `straight: true`: one line, every step of it so. `steps: true`: any way, but every step so (2321, R-142). `must: true`: no staying, and a line goes as far as it can. `through: true`: enemy spaces too, but no end in one. `clear: true`: never beside an enemy. It sets `walked` and `passed`. A Trample is a `straight must through` move, and then damage `to: '$passed'`.
- `teleport { who, d, of?, near?, where?, los?, clear?, may?, to? }`: `where: "nearTerrain($sq, 'cover', 'adj')"` picks the squares, `near: ['$gate', 'adj']` is "adjacent to", and `to: 't0'` uses a square that was chosen before.
- `place { who, at?, where? }`: the nearest legal space for which `where` is true, without movement or teleport: "outside the Tar Pit" is `where: "!terrain($sq, 'tar')"`.
- `halt { who, back? }`, in `enters leaves moveStart moveStep`: ends the movement there, a Push too, and with `back: true` on the square before. Their activation goes on unless `endAct` follows.
- `remove { who, how, rule?, v?, until? }`: `banished gone defeated dead escaped swallowed burrowed`, with a `rule` for as long as they are away, and `back { who, at? }` returns them. Swallow Whole (7766): `{ op: 'remove', who: 'tgt', how: 'swallowed', if: "count('held', self) == 0", rule: { on: [{ at: 'roundEnd', do: [...] }] } }`. The engine has the rest. `held(self)` are those inside.

### Attacks, casting, and Sources

- `attack { who, at, how?, with?, nat?, same?, count?, range?, adv?, dis?, noAbility?, free?, chain?, mods?, may?, any?, pick?, steer? }`: a granted attack. `with: "atk.twoHanded && atk.ab == 'STR'"` says which weapons will do, and `same` allows only the one of the attack in progress. `free: true` when the text says "free attack" or "for 0 AP": it brings no Cleave and no other `free` one (3405). With `at: 'choose'` a player may also Sweep. `steer: true`: the user chooses for them. `any: true`: an ally of theirs will do, and `pick: 'random'` settles it by Random Determination. It sets `killed`, `hit`, and `crit`.
- `cast { who?, p?, with?, ap?, nrg?, empower?, may?, tag?, mods? }`: casts a Power now, with everything that belongs to it. The user picks among the Powers that they know and for which `with` holds: `e('ent') e('tier') e('trad') e('ap') e('nrg') e('damaging') e('heals')`, `e('done')` (cast successfully in this activation, how often), and `e('again')` (by this very rule). `p` names one instead, known or not, by id or by the short name of Hero creation: `p: "self.x('pick:<entry>')"`. `ap: 0` is "ignoring its AP cost", and what you leave out is paid as printed. `nrg: 0` offers no Empower options, unless `empower: true` (5360). `mods` count for this casting alone, `tag: 'searing'` answers `atk.tag('searing')`, and `n('cast')` is 1 if it succeeded.
- `divert { who }`, in `attackDeclared` or `aimed`: rejects these targets for good (1457), and the attacker chooses another if none is left. In `aimed` it does the same to a Power, scroll, or ability, where another legal target takes the place of each (11342), and to a Push or a Trip. Without a legal one the Source spares them, or is lost. `spare { who? }`: the Source does nothing to them, but goes on for the others. `cancel`: the Source is cancelled, and what it cost stays spent.
- `later { do }`: "after the triggering attack resolves", in a Reaction or a trigger. Its `if` is read then.
- `each { of, do, own: true, share? }`: several separate effects of one use, "for damage, mitigation, Luck, and Reaction limits" (4487). Three targets that may be the same: `of: 't0 + t1 + t2'`. `share: 'self.INT'`: the user shares out so many points first, and `n('share')` is the part of this one (5517). `n('i')` counts them.
- `summon { key, n?, at?, within?, range?, act?, monster? }`: by choice within `range`, or `at` a place, and with `within: 3` each within 3" of it. Only the Summon of a Power or a scroll activates right away, unless `act` is `true`, `false`, or `'nextRound'` (3148). A Summon that a scroll describes is `'<scroll id>.summon'`.
- `endAct { who, skip? }` (`skip`: who has not activated yet loses it), and `extraAct { who }`: an activation at once, with the AP that they have.

### Control, choices, and dice

- `if { then, else? }`, `each { of, do }`, `repeat { n, do }`, `choose { who?, title, opts: [{ label, if?, do }], random? }`, `may { who?, label, cost?, do, else? }` (a `cost` may hold `item: { e, q? }`), `table { die, rows: [[from, to, ops]], adv?, dis?, as? }`, `set { key, v }`, `use { r, key? }` (counts a use), and `note { text }`.
- `pickUnits` and `pickSquare { from, as, title, who?, random? }`. With `random: true`, or in a rule that nobody holds, a pick is a roll.
- `secret { title, do }`: each party secretly chooses one opposing Hero. Then `do` runs for each, with its Leader as `self` and the chosen Hero as `tgt`.
- `ring { kind: 'bell' | 'chime' }`, and `custom { fn, a? }` (section 11).

### Zones and terrain

`zone { at, shape?, where?, rule?, until?, name?, on?, still?, light?, dark?, dim?, cover?, hazard?, veil?, quell?, seal?, rim?, terrain?, v?, crit? }` lays an area that stays.

- `at`: `'area'` (the one that was chosen or laid), `'t0'`, `'map'`, or a place with a `shape`. `where` keeps the squares for which it is true: `at: 'map', where: "dist($sq, self) <= 6 && terrain($sq, 'open')"`.
- An `{ aura: 3 }` round a combatant goes with them, or with `still: true` stays where it was laid. Terrain, a hazard, and a veil never go along.
- `terrain: { tags?, clear?, type?, h? }` changes the ground for as long. `type`: 0 Open, 1 Cover, 2 Impassable, 3 Blocking. `cause` (`natural weather ice rain wind water web`) is for those who ignore such terrain.
- `dark: 'normal' | 'magical'`. `dim: 6`: LOS to or from its squares ends after 6", and with `dark` only where no light reaches. Darkvision does not help (R-224). `veil` blocks LOS and no movement: `'through'`, `'opaque'` (to, from, or through), `'wall'` (Blocking Terrain for LOS, Cover, and areas), `'sheet'` (as through, and between two of its squares that touch at a corner), or `'night'` (as through, except within the range of Superior Darkvision).
- `quell: 'powers'`: nothing that a Power or a scroll has left works on whoever is inside. `quell: 'areas'`: only the areas of Powers and special items stop at its edge. `seal: true`: no Power or scroll by a caster inside, at anything inside, or along a sight line that crosses it. Neither forbids a Power: that is `noPower` in its `rule`.
- **Its rule.** `mods` count for everybody inside, so write `if: 'enemy(own, self)'`. In `on`, `who` is as seen by the maker, and `enters` goes off for each combatant that comes in from outside, and `moveStep` for each step inside. `inside: true` on `enters`: a step or a push from one square of it to another counts too (4640). `once: 'round'` and `'adventure'` count for each of them. `whole: true`: once for the whole zone, with one roll, even with nobody in it: "at the end of the round it explodes" is `{ at: 'roundEnd', whole: true, do: [{ op: 'damage', to: 'area', roll: '2d6', type: 'fire' }, { op: 'endZone' }] }`. It then also hears `interacted pickedUp dropped claimed` of an object in the zone (4639). `acts` are buttons for every Hero in or beside it, and in them `teleport { near: ['there', 'adj'] }` is beside those squares of the zone that the user is not beside. In its programs `zone` is everyone inside now.
- `rim: true`, for "touches the wall": `enters` is then every step to a square beside it, and its rule speaks for those who stand there.
- `endZone { zone?, at? }` ends the zone whose rule is running. `zone: 'mine'`: those that this user made with this entry ("only one at a time": put it before the op `zone`). `zone: 'Web', at: 'area'`: those of this name that share a square with that place.
- `spring { at?, r?, as? }` sets off each trap and hazard within `r` inches (0) as if the user had stepped there, and spares the user (4658): zones with `hazard`, rules with the tag `trap` or `dangerous`, and objects of the kind or tag `trap` or `hazard`. **Give the rule of a trap the tag `trap`.** `$sprung` counts them.

`area { at, shape, toward?, dir?, both?, hits?, where?, tags?, as? }` lays an area for this moment, and `to: 'area'`, `zone { at: 'area' }`, and `from: 'point'` go by it: a marker explodes with `[{ op: 'area', at: 'obj', shape: { aura: 2 }, tags: ['explosion'] }, { op: 'check', who: 'area', ab: 'DEX', as: 'ok' }, { op: 'damage', to: 'area', roll: '1d8', type: 'fire', half: 'in($ok, tgt)' }]`. A cone, a line, or a wall needs `toward` or `dir`: `'random'`, or a number of 10.1 (1 North, 3 East, up to 8), kept as `$dir`, so that `'$dir + 2'` is perpendicular. `both` runs a line to both sides. `as: 'near'` keeps another area as it is. `pickArea { from, title, who?, tags?, as? }`: somebody chooses the area now.

`terrain { at, shape?, where?, whole?, type?, add?, clear?, h?, cause?, objects?, until?, name?, hidden? }` changes the ground for good, or `until` something. `whole: true`: all of the terrain piece there. `clear: 'all'` takes every tag away. `objects: "o('kind') == 'crate'"` destroys such objects there. The book prints no material: "mundane wood" is `where: "terrain($sq, 'wood cart furniture stakes')"`, and `o('wood')` for objects. What a zone's `noRaze` keeps from the user stays as it is. To destroy a terrain piece: `{ op: 'terrain', at: 't0', whole: true, type: 0, h: 0, clear: 'all', add: ['difficult'] }` on a `t: 'feature'`. `n('changed')` is the number of squares. Under new Blocking Terrain of any origin (a zone, an object, or `g.push('ground', { cells })` after a patch of your own), combatants and objects go to the nearest legal space by themselves, an object with its body and HP (11037, 13117). An object that is terrain itself stays. A feature of the map may name programs (`'sec.x#on.0.do'`): `hazard: { rule }` for whoever enters it, and `fall` for whoever falls into it.

`terrain { ..., hidden: true }`: neither party knows of it (11613). No view, event, or legal move gives it away, and whoever walks into it stops before it and has found it for everybody. A veil that others may see is a zone of its own: lay the same one on every wall, solid or not. `unveil { at, shape?, where?, to: 'party' or 'all' }` shows it, and `n('found')` counts its squares there: 0 is an Illusory wall. Monsters know it. Forced movement and teleports go by the true ground.

`weather { rule, until? }` is a Weather Shift: it holds the Weather back, takes the place of an earlier Shift, and ends by itself. `do: 'end'` ends the Weather of the adventure with all that it has laid, and `do: 'roll'` rolls for a new one.

### Objects of the battlefield

`object { how: 'place', kind, name, key?, at, each?, rule?, bear?, carry?, cv?, hp?, av?, broken?, single?, terrain?, light?, pass?, tags?, x?, item?, until?, as? }` puts one there. A scenario places its own from its map, with the same fields.

- `rule` is its rule while nobody carries it: `acts` (what an adjacent Hero can do with it), `on`, `aura`, and `mods` for its body. In it `self` is whom it is about, `within` is measured from the object, and `obj` is the object. "The first time a Hero ends their activation within 2"": `{ at: 'actEnd', who: 'any', within: 2, once: 'adventure', if: 'self.hero', do: [...] }`. A trigger with `whole: true` runs once, with everyone near it in `area`.
- `bear` is the rule of whoever carries it, and `carry: true` lets it be picked up, handed on, and put down (11023). A Treasure Chest is `kind: 'chest', rule: 'core.chest', x: { n: 1, mode: 'dis', coins? }`.
- `item: true` places the item whose rule this is. A named shield has the rule of its mundane shield too (4685), so the Deploy of a Pavise places a Wall of the World.
- `hp` and `av` let attacks and damaging effects reach it (15883). `broken: true` leaves a wreck, which `how: 'mend'` can repair. `single: { n: 6, types: 'fire explosion' }`: damage does not add up (13524). With `terrain: { type: 3 }` as well, it is a wall that can be attacked (13781): its body stands in its own Blocking Terrain, and `soundness` allows that and no other wall.
- `x: { sealed: 1 }` are facts of its own, read with `o('sealed')`, beside `kind key name cv goal held here known hp maxHp av broken`. `x: { exit: 1 }` makes it a way out, with `side` for one party alone.
- **A door** has `terrain: { type: 3 }`. It opens with `{ op: 'object', how: 'set', x: { open: 1 }, pass: true, terrain: { type: 0 } }`. Without `pass: true` nobody can stand on or walk through an object (1321, 1331).
- Other `how`: `set` (changes what it writes), `remove break mend move reveal`, `take` and `drop` (with `to`), and `use` (an Interact from afar that costs nothing). `of` says which: `'obj'` (at hand), `'obj:<key>'`, `'kind:<kind>'` (all), `'nearest:<kind>'`, `'carried'`, `'t0'`, or `'$name'`. An objective that they drop: `{ op: 'object', how: 'drop', of: 'carried', to: 'tgt', if: "o('goal')" }`.
- **An act on an object or beside a combatant:** `reach: 6` (inches, in LOS, instead of adjacent), `for: 'other'` (it is on a combatant, and those beside them use it: `self` uses it, and `tgt` is the holder), `interact: true` (it counts as an Interact), and `open: true` (it completes no objective, so those who cannot contest may use it).
- **Shared limits:** `caps: [{ n: 1, per: 'party round' }, { n: 4 }]`. `per` is made of `unit party rival object round`, and without it all uses count together. With `key: 'step'` the cap reads a tally, which `{ op: 'tally', key: 'step' }` in `pass` advances.
- `tally { key, n?, to?, who?, min?, max?, per?, as? }` counts for a combatant, their party, and the object. `tally('step')` reads the total, `tally('step', 'party')` a part, and `it.tally('step')` theirs.
- `claim { key?, per?, do, else? }`: a reward that is paid once, to whoever is first (11189), or with `per: 'party'` once to each.
- **Who and how many:** `objs('orb', 'broken')`, `controls('altar', 2)` (the side of the one party that holds it, or -1: 13869), `it.busy('open')` (they did or tried it in their latest activation), and `lastTo('open')` (who did so last, or -1).

### Parties, scenarios, and Monsters in play

- **The round limit** is `rounds` of the scenario, and needs no rule at `roundEnd`: the judge ends the adventure then, also while every Hero is Knocked Out and might yet rise (12155). Before that a party that is down stays in the adventure only while something can still heal one of them. A rule of the battle or a zone that heals `self` for a deed (`tally`, `castDone`, `itemUsed`, and the like) is no such thing.
- **A rule of the battle** (Weather, Secondary Objective, scenario) has no `self`. Let the combatants be the targets: `{ at: 'roundEnd', do: [{ op: 'check', who: 'heroes()', if: "!terrain(tgt, 'cover')", ab: 'STR', fail: [{ op: 'lose', to: 'tgt', roll: '1' }] }] }`.
- `party { side, do, else? }` runs for a party with its Leader as `self`: `'winner'` and `'loser'` of the Setup Roll-off, `'each'`, or an expression such as `controls('altar', 2)`. `else` runs when it is nobody.
- `arrive { units | group | random, at, near?, mid?, free?, within?, rim?, rule?, key?, name?, awake?, hostile?, cap?, total?, cv?, ready?, npc?, worth?, as?, else? }`: Monsters Placed After Setup (11037). `rule` is one that each of them has for the adventure, also whoever had to wait for room (a grant to `$arrived` misses those). `rim: true`: each touches the battlefield edge on which `at` lies, and so does whoever comes late. `units: [{ m: 'mon.zombie', n: '1d2' }]` are one Group for each `key`, Awake, and worth 0 CV unless `cv: true`. `group` is one that waits. `random: true` is a roll on the Random Monster Table, and `random: { types: 'beast goblin', maxLvl: 'max(1, apl / 2)' }` one of its encounters that fits, or `else`. They stand within 3" of `at`, or within `within` inches: `within: 'adj'` is "adjacent to" a combatant, an object, or a square, diagonally too, and with none of those places free the nearest within 2" (11037). `within: 1` leaves the diagonals out. With no place left within the printed number, they too take the nearest within 2". `cap` is how many may be there at once, and `total` in the whole adventure. `at` may be an edge, with `mid` for its middle and `free` for edges of no deployment zone. `npc: true`: NPCs, who belong to nobody and do not activate, and `'prey'`: whom the Monsters attack (11271). `worth`: Coins to the party that leads one off the board, for the Secondary Objective whose rule this is. `$arrived` holds them.
- `wake { who, r?, at?, maxLvl?, as?, else? }`: `'all'`, `'nearest'`, `'group'`, `'group:Revenants'`, or a Who. `$woken` holds them.
- `hostile { who, to, spare? }`: the Group is hostile to `'all'` (Monsters too), `'parties'`, one `'party'` or its `'rival'`, or `'none'`: then it does nothing until `wake` or `hostile`. `control { who, to?, ap?, off? }`: the user's party plays the Monster in the Party Phase.
- `escort { who, with? }`: an NPC follows a Hero. `still { who, off? }`: inert, and treated as terrain. Attacks and areas reach the body of an object with HP and an inert Monster without a word from you, an area of several of its squares once, unless it says `hits: 'ally'` (14126, 15883).
- `mount { who, on, h }`: they stand on the body of `on`, `h` inches up (14126): adjacent to it whatever the height, in nobody's way, and under every area on their squares. `n('mounted')` counts them. Whoever moves has left it. `mount { who, off: true }`: placed in the nearest legal space on the ground, and Falling from there, which happens by itself when the body moves or is removed. The Check and the cost are yours.
- `treasure { n?, mode?, table?, tier?, to?, carried?, banked? }`: Treasure rolls (`mode`: `adv dis normal`), or rolls on a `table`: `potions poisons scrolls arcane-scrolls divine-scrolls special-items special-weapons special-armour-and-shields enhanced-weapon-table enhanced-armour-table enhanced-shield-table`. `coins { n, to?, why?, kind?, carried?, banked? }` pays the party, or its `'rival'` (`kind`: `primary secondary loot other`). `item { to, e, n?, take?, qual?, plus?, carried? }`: `e: 'wpn.dagger', qual: ['qual.w.silvered']`, `e: 'wpn.*'` (one mundane weapon of their choice), or `e: '$potions'`. `banked: true` only if the text says that it is banked immediately, and `carried: true` if the Hero must carry it out in every mode (13454).

## 9. Powers

`{ target?, do, mods?, harmful?, affects?, react?, crit?, emp?, opts?, if?, limit?, blood?, checked?, monsterCheck?, tags?, custom? }`. Costs, range, Tier, and Tradition come from the data.

- `crit` chooses the general result of a Critical Cast (8.2): `'damage' | 'heal' | 'buff' | 'control'`, the Power's own rider as a list of ops, or `'none'`. Left out, it follows from the ops. "Increase the Power's Range" is never offered, because the targets are chosen before the roll (R-187).
- `emp: [{ nrg, label?, do?, set?, target? }]`: `set` changes numbers that the program reads with `n('dice', 2)`, and `do` runs after the main program. `emp` is the number of the option in use. `set: { blood: -1 }` lowers the Blood Price.
- `mods`: what the Power says of itself: "Ignore Cover" is `mods: [{ q: 'ignoreCover' }]`. No limits, and only `ignoreCover ignoreElev ignoreAv ignoreResist ignoreImmune noAdv noDis noCrit noExplode sureDmg finalDmg dmg dmgAdv dmgDis castAdv castDis barRx`.
- `blood: { add?, always? }`: more than the printed Blood Price, and after a success too.
- `limit: 'round'` is "only once per round". `checked: true`: no Dodge, because a Check covers the whole effect. `affects: ['enemies(tgt, 2)']` names others that it will affect, so that they can react in time.
- The Disadvantage against a Monster of a higher Level (5288) follows from the ops: some `check` that a target would roll. `monsterCheck` settles what they cannot show.
- A Reaction Power has `react` with `on`, `if`, `effect`, and so on, and its `do` runs after a successful Casting Check. What depends on the amount that a `reduce` stopped goes into `react.do`. The `do` of an `emp` comes last.

## 10. Reactions

`{ id, name?, on | with, cost, if?, protects?, who?, commit?, effect?, do?, after?, limit?, bars?, target?, power? }`

- Windows, one or a list (asked once for each Source, wherever it fits first): `redirect declare cast resolve check blood actStart actEnd`, and
  - of movement, with `by` = the mover: `leave` and `shift` before it leaves the melee distance, `left` after (a Move, a Shift, or a teleport in its own activation), `enter` at each step of a Move, `step` at each step of a Move or a Shift, `stop` where a Move or a Shift has ended.
  - `loss`: HP loss without damage, before it is taken, but not when it is a cost. "Would deal damage or HP loss" is `on: ['declare', 'loss'], if: 'atk.damaging || atk.loss'`.
  - `fall`: somebody (`tgt`) falls so far that it costs HP or makes them Prone, and `e('n')` is the inches. `cancel` prevents both.
  - `use`: a Special Ability is declared, and `e('what')` is `ability`, `step` (an AI Step), or `trigger` (one that keeps its holder in play at 0 HP or returns them).
- `self` reacts, `by` caused what it answers, and `tgt` is the one whom it protects, or else whom the event befell. `trig.` is the Source that is answered.
- `protects`: whose one protective Reaction it uses: `self`, `tgt`, `choose` (with `who`), or `none`. `'watch'` chooses somebody too, and leaves them their Reaction.
- `effect: { k }`: `cancel`, `redirect` (`to`: `'self'` or `'choose'`; never of an Area of Effect; `legal: true` for "if you would be a legal target"), `reduce { roll, types?, for?, who? }`, `ward` (ignores the conditions and forced movement), `reroll` (`adv: true`: with Advantage), `dodge`, `block`, `parry`, `none`. `roll: 'all'` is "you suffer no damage". `for: 'area'` is one roll for everybody whom the Source affects, or for `who`: `'allies(point, 6)'`. The `do` of a `reduce` runs once the amount is known, with `amount` = what was stopped and `e('left')` = what came through.
- `commit`: a trigger that is known only from the result (1433). The cost is held until that moment comes, and released if it does not. A moment, several, or `{ at, who?, within?, if? }`, read as in a trigger: `commit: { at: ['damaged', 'lostHp'], who: 'ally', if: 'dist(self, by) <= 6' }`. Any hook will do, and three more: `'baseOne'` (a retained base die shows 1), `'check'` (a Check is rolled, before Luck), and `'force'` (forced movement or Prone, which it makes them ignore: `e('kind')` = `push pull slide prone`, and `e('ent')`).
- `with: 'dodge' | 'parry' | 'block'` in place of `on`: an addition to that core Reaction, chosen and paid with it. `effect: { k: 'reroll' }` rolls a failed Dodge again, and `do` runs after a success.
- `after: true`: resolves when the Source is finished. For a part only, use the op `later`.
- `limit: 'source'`: only one of its name against each Source, whoever uses it. `bars: 'tgt'`: the one whom it protects takes no other Reaction against this Source.

## 11. Custom handlers

For what is truly unlike anything else. An op is a frame handler with steps:

```ts
import type { CustomFile } from '../../src/engine/custom.ts';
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
  fns: { onTop: (c: ECtx, a: Uid) => (c.s.units[a].z >= 6 ? 1 : 0) },
} satisfies CustomFile;
```

- Never call another handler directly if it can ask something. Push a frame (`g.push('attack', {...})`), set `f.step`, and return. Its result is in `take(f)` at the next step. `g.pop(x)` ends the handler, and `names` in the result are saved for the program that called it.
- All randomness goes through `g.roll` and `g.rd`. State holds plain data only.
- A new question for the engine to ask is not yours to add: report the place and a failing example, and mark the entry `implemented`.

## 12. Tests

The kit is in `docs/AUTHOR.md`.

- `who`: `hero` or `m` (ids), `plain: [STR, DEX, INT, SPI]` (20 HP, no gear), `rec` (`items talents powers lvl`), `rules side cond hp av nrg group asleep`.
- Buttons: `move shift attack:<w> attack:<w>:thrown attack:0+1 nat:<id> push trip:<w> power:<id> item:<i> ability:<id>#act.<act id> interact:<obj>:<path> stand hide wait douse spot reload:<w> bandage gear end` (`reload:-1` and lower: a natural attack). Options: `{ opts: ['two', 'sweep', 'type:fire', 'emp:0'] }`.
- Reactions and other questions are declined unless you line up `t.say('react.dodge')` first. `t.asked` holds what was asked.
- Terrain letters: `# c i o d n s x ~ = / 1 2 3 4 w h`. Capitals are combatants.

## 13. Monsters

`data/effects/monsters-basic.ts` and its test are the model, a Boss included. What is written there, the Ancient Void Dragon too, must not be written again. The model for a Target Priority is the Great Forest Boar in `src/scenarios/scn-greenmark-1.scn.ts`.

The engine does the whole script of 9.5 and Relentless Assault by itself. The adapter has the statistics, the tags, which abilities a Monster has, the order of the AI Steps, their `on d6 N+`, their `Recharge X-Y`, and whether they end the activation. You write only what is printed beyond it. Universal abilities (9.6) are `sa.*` rules that every Monster shares, and a printed number arrives as `v('x')`.

- **Tags.** `it.tag('from:greenmark')` is the climate under which 9.7 lists a Monster (`greenmark ashlands undermarches pale-city sun-drowned mire`), and `it.tag('ratkin')` its family: `orc goblin bandit ratkin white-court lizardfolk vrymk vaultfang forsaken troglodyte spider`.
- **Bosses (10165).** The engine replaces what an enemy effect may not do to a Boss: Stunned, Sleeping, Immobilized, `endAct`, `remove`, less AP, and a granted `noAct noMove noAttack priority steer` or `speedMax: 0`. The Boss is shaken, and the rest of your effect works. A zone or an Aura with such a mod shakes nobody: write `shake` where the text calls for it. What an entry says of its own about Bosses goes by `it.boss`.
- Never test `side`, because a Monster can be hostile to all: use `enemies(...)`, `allies(...)`, and `who: 'enemy'`.

### Abilities

"At the start of their activation" is `at: 'actStart'`: by then Prone is gone, Recharge has rolled, and `self.primary` is the Primary Target (7786). An ability without a trigger is used when the normal attack is not legal (RC532 7880): write it as an act called `use`. A program at `actStart` that ends in `{ op: 'endAct', who: 'self' }` stands in place of the whole script.

```ts
'mon.x.gout': { acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'damage', to: 'tgt', roll: '2d6', type: 'fire' }] }] },
```

### Universal abilities in a Monster's entry

Every ability of 9.6 has its rule (`sa.*`, in `monsters-basic.ts`, `universal-1.ts`, and `universal-2.ts`), and a Monster that lists one has it, with the printed number, inches, or die. `Immune`, `Resistant`, and `Vulnerable` come from the printed words. **Write nothing for them**, only a test. What an entry adds stands under its own id, beside the universal rule. Where 9.6 says "the listed effect", one line fills it in, with a helper of `./universal-1.ts` (`acidSpit aura`) or `./universal-2.ts` (the others):

| The entry prints | Line |
|---|---|
| Acid Spit (2d6, Range 8") as an ability | `'mon.x.acid-spit': acidSpit('2d6', 8)` |
| Aura (effect, 3"): who enters or begins an activation in it, as `it` | `'mon.x.heat': { aura: aura(3, [{ op: 'damage', to: 'it', roll: '1d6', type: 'fire' }]) }` |
| Poison, or "if this attack damages a target", as `tgt` | `'mon.x.sting': onHit([{ op: 'cond', to: 'tgt', c: 'poisoned', d: 6 }], 'mon.x.sting')`. Without the second argument: each of their attacks |
| Rend: "if both attacks damage the same target" | `'mon.x.rend': rend([{ op: 'check', who: 'tgt', ab: 'STR', against: 'bleeding', fail: [{ op: 'cond', to: 'tgt', c: 'bleeding' }] }])`. Three attacks: `rend([...], 3)` |
| Regenerate, "unless they suffered fire or acid damage since the end of their last activation" | `'mon.x.regenerate': smothers('fire acid')`. The healing itself is there |
| Swallow Whole, 2d6 acid damage each round | the op `swallow('2d6')`, and `swallow()` without damage: `onHit([swallow('2d6')], 'mon.x.bite')` |
| Trample at the start of the activation, each enemy passed through as `tgt` | `{ on: [{ at: 'actStart', if: 'self.primary >= 0 && !self.engaged', do: trample('self.primary', [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'blunt' }]) }] }` |
| Web: Immobilized until a STR or DEX Check for 1 AP | `'mon.x.web': web('mon.x.web', ['STR', 'DEX'], 1)` |

### AI Steps

The rule under the ledger id of the step holds one act called `step`, with `cost: {}`:

```ts
'mon.gorebeak-bear.charging-gore': { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [
  { op: 'approach', to: 'tgt', line: true, full: true },
  { op: 'strike', if: 'self.engaged', able: true, at: 'tgt', nat: 'mon.gorebeak-bear.goring-beak', mods: [{ q: 'dmg', v: '1d8', type: 'piercing' }] },
] }] },
```

**When a step is valid (7681, R-07)** is not yours to write: its `if` is true, every `target` has a legal choice, and each `approach`, `strike`, `ability`, and `attack` at the top level of `do` is legal, one after the other. An op whose `if` is false is passed over, and `able: true` ("if able") means that the step is valid without that op.

**Who.** Without more, a `target` is chosen as 9.5 says, within the printed range. Other rules:

| Text | Write |
|---|---|
| the lowest, or highest, current HP; the Primary Target | `rank: 'low'`, `'high'`; `'primary'` |
| the enemy farthest away | `rank: '<expression>'`: the highest value wins |
| a Bleeding enemy, or the nearest if there is none | `prefer: 'tgt.bleeding'` |
| not Engaged with an ally; with a legal route | `if: '!allyOn(self, tgt)'`; `if: 'route(self, tgt)'` |
| the Engaged enemy | `range: 'melee'` |

An area is a `target` with `t: 'area'`, which the engine places (7691). `hits` is what the text says.

**What it does.** All the ops of section 8, and four of their own:

- `approach { to, d?, mode?, line?, full?, nat?, beside?, far?, within?, most?, pass?, extra?, able? }`: by the shortest legal route to the nearest position from which they can attack `to`, or as far as they can toward it. `d`: at most so many inches. `mode`: only `'fly' 'swim' 'burrow' 'walk' 'shift'`. `line`: one straight run, every step closer (R-03), and `full: true` for "their full Speed in a straight line". `nat`: until this attack reaches. Otherwise the way ends at the nearest place from which all of their melee attacks reach, or as many as possible (RC532 7789). `beside: true`: until they are adjacent. `far: true`: `d` is a distance of its own, whatever their Speed. `within`: until they are within so many inches, and with `most` of as many as possible. `extra`: "additional" movement, where any other replaces the normal movement (7790). `to` may also be `'guard'`, `'edge'` (it flees), `'cover'`, `'point'`, or a saved square. It sets `walked`, and `passed` (everyone adjacent to their way, or within `pass` inches).
- `strike { at?, nat?, n?, pick?, prefer?, spread?, how?, adv?, dis?, mods?, range?, free?, able? }`: alone it is the attack step of the script. `at`: this target first. `nat` and `n`: this attack, so many times, in place of the Multi-Attack. `pick prefer spread`: as in Multi-Attacks. It sets `hit` (how many dealt damage), `crit`, `hurt` (who suffered), `killed`, and `struck`. "If damaged, the target must pass ..." is a `check` with `if: "n('hit') > 0"`.
- `ability { id, able? }` uses another ability of theirs, `'<id>#act.<act>'`, and spends its Recharge. `spend { id }` spends a Recharge without using it.

**Conditions:** `ready('<id>')` (this Recharge ability is available), `pack(self, tgt)`, `run(self, tgt)` (Charge and Pounce ask for `>= 4`), `hits(self, tgt)` (their attacks that damaged the target in this activation), `canHide(self)`, and `perceives(self, tgt, 12)`.

**Recharge.** Write nothing for a step or an ability with `[Recharge X-Y]`. A trigger with one needs `once: 'recharge'`.

### Target Priorities

A rule named `<monster>.target-priority` with `priority` mods. The highest value among the visible enemies wins, and equals are ordered as usual. An enemy without a value comes last, and when nobody has one, the normal priorities apply (7640). `v: 'never'` takes somebody out altogether.

```ts
// Prioritize a valid enemy with an objective, then a valid enemy who is Prone.
'mon.y.target-priority': { mods: [{ q: 'priority', v: 2, if: 'tgt.carrying' }, { q: 'priority', v: 1, if: 'tgt.prone' }] },
```

The engine finds it by its name. The same key in a rule that somebody carries draws or repels Monsters: there `by` is the Monster. "They treat you as their Primary Target" is a `grant` to `monsters()` with `if: "same(tgt, v('t'))"` and `v: { t: 'self.id' }`.

### Multi-Attacks

One that only lists attacks needs an empty rule, `{}`, and a test. Write `multi` when the text says more. The first whose `if` is true counts:

```ts
'mon.x.multi-attack': { multi: [{ if: '!self.engaged', seq: [{ nat: 'mon.x.quill', n: 3 }], pick: 'near', spread: 'first' }, {}] },
```

- `seq`: the attacks in order. `pick`: `'engaged'` (the default: the Engaged enemy with the lowest current HP), `'near'`, `'low'`, `'high'`, or an expression. `prefer`: those for whom it is true come first. `spread: 'first'`: everyone once before anybody twice, and `'only'`: each attack at a different enemy, or not at all.
- An effect that needs several hits is a trigger: `{ at: 'attackDamaged', if: 'self.acting && hits(self, tgt) == 2', do: [...] }`.

**Waking.** What has the tag `explosion` or `sound` wakes the Resting groups within 6" by itself (9.4): an Explosion from any part of its area, a sound from whoever or whatever makes it (R-313).

**Tests.** `t.start('W')` runs the whole activation. `t.last` holds its events, among them one `ai` event for each decision, which `explain(t.s, event)` from `src/monsters/index.ts` turns into sentences. The reasons of rolls are `'AI Step 1'`, `'Recharge'`, `'Primary Target'`, `'whom to attack'`, `'which attack'`, and the names of attacks and abilities.
