// Shapes of the files that the extractor writes to data/generated/, and the one place where they are declared. `Generated`,
// at the end, says which file holds what. Everything is parsed from the manuscript, and nothing is edited by hand.
import type { Ability, Climate, CondName, DmgType, SizeCode, Tradition } from '../engine/types.ts';

/** Every parsed thing carries its place in the manuscript and its exact text. */
export interface Sourced {
  id: string;
  name: string;
  /** First and last line in the manuscript, 1-based. */
  lines: [number, number];
  /** Only when the entry is not one unbroken run of lines: the runs that belong to it. `lines` spans them all. */
  parts?: [number, number][];
  /** Exact Markdown of the entry, joined with newlines. A blank line joins `parts`. */
  text: string;
  /** sha256 of `text`, first 16 hex digits. */
  hash: string;
  /** Flavour text (italics), without the asterisks. */
  flavour?: string;
}
/** A table row or a list item that is not an entry of its own. */
export interface RowLine { line: number }

/** '1d8 + INT' is { dice: [[1, 8]], flat: 0, add: ['INT'] }. `raw` is the printed text. */
export interface DiceExpr { raw: string; dice: [n: number, sides: number][]; flat: number; add?: string[] }
export interface DmgExpr extends DiceExpr { type: DmgType }
export interface TraitRef { t: string; x?: number | string }
export interface Req { STR?: number; DEX?: number; INT?: number; SPI?: number }
/** A cost as printed in a label: '[1 AP Reaction, 3 NRG]'. */
export interface PrintedCost { ap?: number; nrg?: number; blood?: number; reaction?: boolean }
/**
 * Printed formula, and the same thing in the expression language of the contracts (section 6). Names: `apl`, `size` (Party
 * Size), and `scale` (Boss Scale). Every division rounds down. 'APL + 1 (min 3, max 7)' is 'max(3, min(7, apl + 1))'.
 */
export interface Formula { raw: string; expr: string; /** Words that are left: 'each', 'if defeated', 'see Victory Conditions'. */ note?: string }
/** A printed number of Coins that grows with APL: '3 × (2 + (4 × APL)) Coins' is '3 * (2 + 4 * apl)'. */
export interface CoinFormula { raw: string; expr: string; line: number }

/* ----------------------------------------------------- chapter 7: equipment */

export interface Weapon extends Sourced {
  /** Where it came from. 'shield' and 'gear' are attack profiles that come with a shield or with a piece of adventuring gear. */
  table: 'melee' | 'ranged' | 'special' | 'named' | 'shield' | 'gear';
  /** The entry that this profile belongs to: 'itm.*', 'shd.*', or 'gear.*'. */
  of?: string;
  cost: number | null;
  hands: 0 | 1 | 2;
  /** Two weapons sold as one item. `hands` counts both. */
  pair?: boolean;
  req: Req;
  /** Inches, for ranged and thrown weapons. */
  range: number | null;
  /** One-handed or only damage; `two` is the higher Versatile die. */
  dmg: DmgExpr[];
  two?: DmgExpr[];
  /** Several listed damage types with a choice, such as (P/S). */
  choice?: DmgType[];
  traits: TraitRef[];
  /** 'Throwing Knives (3)'. */
  qty?: number;
  metal: boolean;
  tier?: number;
  /** Mundane weapon that supplies Hands, Range, and requirements for a special weapon. */
  base?: string;
  rule?: string;
}
export interface Armour extends Sourced {
  /** Text in the parentheses of the printed name, here another name for it: 'Padded'. */
  aka?: string;
  /** The entry that this profile belongs to: 'itm.*'. */
  of?: string;
  cost: number | null;
  ad: DiceExpr | null;
  av: number;
  /** 'd4 AD against melee attacks only' and similar. */
  only?: string;
  req: Req;
  dexPen: number;
  maxSpeed: number | null;
  metal: boolean;
  rule?: string;
  tier?: number;
}
export interface Shield extends Armour { hands: number; base?: string; /** Profile to attack with, when the shield is also a weapon. */ weapon?: string }

export interface Quality extends Sourced {
  of: 'weapon' | 'armour';
  grantsTrait?: string;
  /** X of 'Enchanted +X'. */
  plus?: number;
  /** Armour and shield qualities: what each kind of item gains, as printed. Undefined when that kind cannot have it. */
  chest?: string;
  shield?: string;
  /** 'Metal only': an item that is not metal cannot have it. */
  metalOnly?: boolean;
  /** 7.2: an item with this quality counts as metal. */
  metal: boolean;
}
export interface Trait extends Sourced { group: 'mechanical' | 'material' }
/** One row of an Enhanced table: 'Flaming Longsword +1' resolved into its parts. */
export interface EnhancedRow {
  table: string; tier: number; of: 'weapon' | 'armour' | 'shield'; roll: [number, number]; name: string; value: number;
  base: string;
  /** Item Qualities. 'Enchanted +X' is among them, and `plus` repeats its X: count it once. */
  qualities: string[];
  plus: number;
  line: number;
  /** Special item, when the row grants a named one (the shield tables do). `base` is then its mundane shield. */
  item?: string;
}

/** Where an effect lands, as far as its opening words say. The rest is in the text. */
export interface Placed {
  /** Inches, only when the entry opens with 'Range N"' or 'Thrown N"'. */
  rangeIn?: number;
  thrown?: boolean;
  /** The entry opens with 'Self only'. */
  self?: boolean;
  /** First area that the entry prints: 'Aura 2"', 'Cone 3"', 'Line 12"', '4"×4"'. */
  area?: string;
}
/** Combatant that a scroll places. */
export interface ScrollSummon { name: string; n: number; ap: number; spd: number; sz: SizeCode; av: number; hp: number; attack: { name: string; dmg: DmgExpr[] } }
export interface Consumable extends Sourced, Placed {
  kind: 'potion' | 'poison' | 'scroll';
  tier: number; roll: number; cost: number | null;
  /** AP cost: printed in the entry, or set for its whole kind by the rule at `apLine`. */
  ap?: number; apLine?: number;
  nrg?: number; reaction?: boolean;
  trad?: 'arcane' | 'divine';
  trigger?: string;
  /** Text between the cost and the trigger. */
  extra?: string;
  effect: string;
  /** Powers with the same name. Their numbers can differ. */
  power?: string[];
  summon?: ScrollSummon;
}
export interface Gear extends Sourced, Placed {
  /** Text in the parentheses of the printed name: 'Flask'. */
  aka?: string;
  cost: number | null; ap?: number; qty?: number; effect: string;
  /** The printed cost is an Interact action. */
  interact?: boolean;
  /** The book says that using it expends it. */
  consumable?: boolean;
  /** 'hands' for a held item (7.2). */
  slot?: string;
  /** Profile to attack with. */
  weapon?: string;
}
export interface SpecialItem extends Sourced {
  tier: number;
  pool: 'armour-shield' | 'weapon' | 'item' | 'artifact' | 'artifact-weapon' | 'artifact-armour-shield';
  /** 'table', or 'named' for an entry of 7.17.3. */
  from: 'table' | 'named';
  roll?: [number, number];
  cost: number | null;
  req: Req;
  slot: string;
  /** Hands it takes while it is equipped. Not set for a consumable. */
  hands?: 1 | 2;
  consumable?: boolean;
  /** Flat AV that a worn item grants, from its AD/AV cell. Its text repeats the same bonus: count it once. */
  av?: number;
  /** Its entry says that it does not count as metal. */
  nonMetal?: boolean;
  /** Text in the parentheses after the equipment type. */
  note?: string;
  /** Weapon, armour, or shield profile when it has one, in special-profiles.json. */
  weapon?: string; armour?: string; shield?: string;
  effect: string;
}
/** special-profiles.json: what the special items of `of` fight with or wear. */
export interface SpecialProfiles { weapons: Weapon[]; armours: Armour[]; shields: Shield[] }

/** An item that a table grants: an entry id, with the Item Quality in front of its name, if any. */
export interface GearRef { e: string; qual?: string[]; /** X of 'Enchanted +X'. `qual` names that quality too. */ plus?: number }
/** What a Treasure Table result grants besides its coins. */
export type Gain = { item: GearRef } | { table: string };
export interface TreasureRow { tier: number; roll: [number, number]; /** Printed chance in percent. */ chance: number; result: string; line: number; coins: number; gains: Gain[] }
/** A table that treasure is drawn from. */
export interface TreasureTable {
  /** Slug of its printed name: 'tier-2-special-weapons'. */
  id: string;
  name: string;
  tier: number;
  /** Heading that it was read from; none when only 7.17.3 or a rule gives its entries. */
  line?: number;
  /** Die to roll against `roll`. 0: Random Determination among all entries, each equally likely (7.17.2). */
  die: number;
  entries: (Gain & { roll?: [number, number] })[];
  /** Table to roll on in its place when the party can gain no more Legendary Artifacts this adventure (7.6.2). Only for a table that holds one. */
  instead?: string;
}

/* ------------------------------------------------------ chapter 6: the party */

/**
 * A printed item with its number: '2 Bandages', '3 Elven Throwing Knives'. `q` is the number printed. For a weapon that is
 * sold as a set, `q` counts single pieces, and `set` is how many the price of one set buys.
 */
export interface ItemRef { e: string; q: number; name: string; qual?: string; set?: number }

/** `senses` is '' for normal sight; `dark` is the range of Darkvision or Superior Darkvision in inches. */
export interface AncestryGen extends Sourced {
  base: [number, number, number, number]; hp: number; sz: SizeCode; spd: number; senses: string; dark?: number; senseRule?: string;
  luck: number; traits: string[]; rare?: boolean;
}
export interface AncestryTrait extends Sourced {
  anc: string;
  cost?: PrintedCost;
  /** Rules text. A trait printed as a bare name takes the text of the common trait in 6.8, and `rule` names its entry. */
  effect: string;
  rule?: string;
  /** 'Choose one at Hero creation': the named choices. */
  options?: { id: string; name: string; cost?: PrintedCost; effect: string; line: number }[];
  /** 'Choose acid, fire, ice, ...': the damage types to choose from. */
  types?: DmgType[];
}
export interface BackgroundGen extends Sourced {
  coins?: number;
  bonus: string;
  /** The Bonus field in numbers. */
  scores?: Partial<Record<Ability, number>>;
  luck?: number;
  items: ItemRef[];
  rule?: string;
  /** Name of the Special Rule, when it has one. */
  ruleName?: string;
}
export interface TableRow extends Sourced { roll: [number, number]; effect: string }
/** Human Trinkets. `cost` is the whole printed value, for all `qty` of them. */
export interface TrinketRow extends TableRow { cost: number; qty?: number; ap?: number; nrg?: number; reaction?: boolean }

export interface ClassPowers {
  trad: Tradition;
  /** Tier 1 Powers known at Level 1. */
  start: number;
  /** Tier to the Level that opens it. */
  access: Record<string, number>;
  /** Levels that teach one more Power. */
  learn: number[];
}
/** `role` is the last column of the table in 6.13. */
export interface ClassGen extends Sourced {
  archetype: 'Martial' | 'Hybrid' | 'Caster';
  mods: [number, number, number, number]; hp: number; hpLevel: number; cast?: Ability; fields: Record<string, string>;
  /** Is there an NRG pool? */
  nrg: boolean;
  complexity: string; role: string; packages: string[]; talents: string[]; abilities: string[]; powers?: ClassPowers;
}
/** Every labelled ability in a class entry, and the Automatic Special Abilities of its archetype. */
export interface ClassAbility extends Sourced { cls: string[]; archetype?: ClassGen['archetype']; level: number; effect: string }
/** `name` is 'Vanguard' and `label` is 'Defensive'. */
export interface PackageGen extends Sourced { cls: string; letter: string; label: string; items: ItemRef[]; coins: number }
/** Class Talents, and General Talents (`cls` null, `list` its ability). */
export interface TalentGen extends Sourced {
  cls: string | null; list?: Ability; tier?: 'novice' | 'adept' | 'master' | string; minLevel?: number;
  cost?: { ap?: number; nrg?: number }; reaction?: boolean; trigger?: string;
  /** Talents that it requires. */
  requires?: string[];
  /** General Talents only: its result on 1d10 for the Random Class Bonus, counted from the top of its list. */
  roll?: number;
  effect: string;
}
/** The id nests under the Talent that grants the forms. */
export interface WildShapeForm extends Sourced {
  tier: 'novice' | 'apex'; spd: number; fly?: number; sz: SizeCode; av: number; attack: MonsterAttackGen; trait: string;
}
/** One thing that a Level gives, from the Universal Class Progression. */
export type LevelGrant =
  | { t: 'general'; n: number }
  | { t: 'talent'; tier: string; n: number }
  /** +1 to `n` different ability scores. */
  | { t: 'scores'; n: number }
  /** Automatic Archetype Ability 1 or 2. */
  | { t: 'auto'; n: number }
  | { t: 'choice'; of: LevelGrant[] };
/** hero-tables.json */
export interface HeroTables {
  randomAncestry: { roll: [number, number]; name: string; anc?: string; rare?: boolean; bonus: string; items?: ItemRef[]; line: number }[];
  rareAncestry: { roll: [number, number]; name: string; anc: string; bonus: string; items?: ItemRef[]; line: number }[];
  /** 1d4: the score that gains +1. */
  randomBackgroundBonus: { roll: number; ab: Ability; line: number }[];
  randomBackground: { roll: number; name: string; bg: string; line: number }[];
  /** The player picks the die: d4, d6, d8, d10, or d12. */
  randomClass: { roll: number; name: string; cls: string; line: number }[];
  randomPackage: { die: number; rows: { roll: [number, number]; letter: string }[]; coins: number; line: number };
  progression: { level: number; grants: LevelGrant[]; text: string; line: number }[];
  /** Level at which the Talents of a tier open. */
  talentLevels: Record<string, number>;
  training: { from: number; to: number; cost: number; line: number }[];
}

/* ---------------------------------------------------------- chapter 8: Powers */

export interface PowerGen extends Sourced {
  trad: Tradition;
  tier: 0 | 1 | 2 | 3;
  n: number;
  /** Classes that know it, for Tier 0. */
  cls?: string[];
  ap: number; nrg: number;
  blood?: number;
  reaction: boolean;
  trigger?: string;
  range?: string; rangeIn?: number | null; self?: boolean; global?: boolean;
  /** Number of Summons in its Range field. */
  place?: number;
  target?: string; area?: string;
  duration?: string;
  effect: string;
  critical?: string;
  empower: { nrg: number; text: string }[];
  /** Any other labelled field. */
  other?: Record<string, string>;
  summon?: string;
}
export interface BacklashRow extends TableRow { trad: Tradition; die: number }

/* -------------------------------------------------------- chapter 9: Monsters */

/** `text` is the whole bullet in Markdown. `extra` is everything after the damage, and it is '' when nothing follows. */
export interface MonsterAttackGen {
  id: string; name: string; text: string; kind: 'melee' | 'ranged' | 'both'; reach: number; range: number | null; thrown?: boolean;
  dmg: DmgExpr[]; extra: string; line: number;
  /** The type is rolled when the attack is declared: one entry of `types` for each result. `dmg` is then empty. */
  rolled?: { dice: DiceExpr; types: DmgType[] };
  /** Damages every combatant that fits these words, without one target: 'Each enemy **Engaged** with this Guardian'. */
  each?: string;
  /** Only this copy of the Monster has it: 1 for 'Guardian 1, Metal Claw'. */
  copy?: number;
}
/** What 'Immune: acid, Frightened' names. `other` holds a source: 'non-magical weapon damage'. */
export interface Against { dmg: DmgType[]; cond: CondName[]; other: string[] }
/**
 * `text` is the whole bullet in Markdown. `x` is the number that belongs to the universal ability: inches, or HP for
 * Regenerate. It is a string where 9.6 has something else: '1d4', '2d6, Range 8"', 'acid, Frightened'.
 */
export interface AbilityRef {
  id: string; name: string;
  /** Universal ability entry id, when 9.6 defines it. */
  sa?: string;
  x?: number | string;
  recharge?: [number, number];
  text: string; line: number;
  /** Parenthesis in the printed name, unread: '9"', 'Aura 6"', 'once per adventure'. */
  param?: string;
  /** The name prints no value, so `x` comes from the text. */
  xInText?: true;
  /** Inches of 'Aura 6"' in the name. */
  aura?: number;
  /** Once in each adventure. */
  once?: true;
  /** For Immune, Resistant, and Vulnerable. */
  against?: Against;
}
/** `text` is the whole bullet in Markdown. `n` is the printed number, and `gate` is N of 'on d6 N+'. */
export interface AiStep {
  id: string; n: number; name: string; gate?: number; recharge?: [number, number]; text: string; line: number;
  /** After the step resolves: does the activation end, or continue with the standard script? Left out when it depends. */
  then?: 'ends' | 'continues';
  once?: true;
  /** Universal ability of the same name. */
  sa?: string;
  /** The attack that it prints with a range and damage of its own (14194), which has no line under Attacks. */
  attack?: { range: number; dmg: DmgExpr[] };
}
/**
 * 'Makes one Ice Glaive attack and one Tail attack'. `seq` is the printed order, and `extra` is everything after it:
 * conditions, targets, or another sequence. `seq` is empty when a condition comes first ('If **Engaged**, makes one ...'),
 * and then `extra` holds the whole rule.
 */
export interface MultiAttack { id: string; name: string; text: string; line: number; sa: string; seq: { atk: string; n: number }[]; extra: string }
export interface MonsterGen extends Sourced {
  climate: Climate | 'boss' | 'scenario' | 'basic' | 'learn' | 'summon' | 'npc';
  role: string;
  /** A value that is not a number stays as text, with its formula in `f`. */
  hp: number | string; av: number | string; spd: number; lvl: number | string; cv: number | string; sz: SizeCode;
  move?: { fly?: number; swim?: number; climb?: number; burrow?: number };
  /** Target Priority of a scenario Monster. `text` is the whole paragraph in Markdown. */
  priority?: { id: string; name: string; text: string; line: number };
  ai: AiStep[];
  attacks: MonsterAttackGen[];
  multiAttack?: MultiAttack;
  abilities: AbilityRef[];
}
/** Bestiary (9.7). */
export interface MonsterEntry extends MonsterGen {
  /** Codex anchor of the section that holds it. */
  anchor: string;
  /** Creature types it has by a universal ability, and 'living' when it is neither undead nor a construct (457). */
  tags: string[];
  /** Families in its name that a rule speaks of as 'allied ...': 'white-court', 'ratkin'. */
  kin?: string[];
  /** Formulas, for the values that are not plain numbers. */
  f?: { hp?: Formula; av?: Formula; lvl?: Formula; cv?: Formula };
}
/** A combatant that a Core Scenario or a Secondary Objective prints. `spd` is null when it is another Monster's. `cv` is 0 when none is printed. */
export interface ScenarioMonster extends Omit<MonsterEntry, 'spd' | 'climate'> {
  climate: 'scenario' | 'npc';
  /** Climate of the scenario, and the scenario: 'scn.greenmark-1', or 'sec.greenmark.sacred-deer-of-the-grove'. */
  home: Climate;
  in: string;
  spd: number | null;
  /** Its only movement is Fly ('Fly 7"'). */
  flies?: true;
  /** How the printed name reads, when `name` is its singular or drops a word: 'Broken Saint Revenants (2)'. */
  printed?: string;
  /** Number that the heading places: 2, or '1d2'. */
  count?: number | string;
  /** Values taken from another Monster in this scenario: 'Commander AV -1'. The one of `of` that is in play supplies them. */
  like?: { of: string[]; av?: number; spd?: number };
  /** Bestiary Monster that supplies everything the text does not replace. */
  base?: string;
  /** Words after a Speed: 'ignores forest **Difficult Terrain**'. */
  spdNote?: string;
  /** What the profile says outside its fields: 'No attacks. Carries the Diplomatic Satchel.' */
  extra?: string;
}
/** `lvl` and `cv` are 0, because Summons print none. `ab` and `ap` are there only when printed (2.5: 2 AP if not). */
export interface SummonRow extends MonsterGen {
  /** Power or Talent that creates it. */
  by: string;
  /** How many it creates. */
  count: number;
  ab?: [number, number, number, number]; ap?: number;
}
/** Universal ability (9.6). `param` is the printed parenthesis, and `x` its number when 9.6 fixes one. */
export interface UniversalAbility extends Sourced {
  param?: string;
  x?: number;
  /** Names it goes by, when it has two: 'Ethereal / Etherealness'. */
  aka?: string[];
  /** Does it make its holder a type of creature: beast, undead, and so on? Its slug is then the tag. */
  tag?: true;
  /** Markdown after the name. */
  rule: string;
}
export interface RandomMonsterTable extends Sourced {
  climate: Climate; apl: [number, number];
  rows: { roll: number; cells: { heroes: string; text: string; group: { mon: string; n: number }[] }[]; line: number }[];
  line: number;
}

/* ------------------------------------------------------- chapter 10: scenarios */

/** Lines `line` to `end`, without the label. `label` is what is printed, without its colon, tag, or parenthesis. */
export interface TextBlock { label: string; text: string; line: number; end: number; /** Text in the label's parenthesis: '36"×36"', 'Party A'. */ paren?: string }
/** One labelled block of a Core Scenario, in the printed order. */
export interface ScenarioBlock extends TextBlock {
  /** 'field' is a row of the field table at the head of chapter 10. 'rule' has a ledger entry of its own. */
  kind: 'field' | 'rule' | 'monster';
  /** Id of the entry in scenario-rules.json. */
  rule?: string;
}
/** One printed placement instruction for a Random Monster Group. */
export interface ScenarioGroup {
  /** Printed number. Null for the one instruction that covers every Group (13448). */
  n: number | null;
  line: number;
  /** Everything after 'Group n:'. */
  text: string;
  /** Climate whose Random Monster Table makes the Group with one roll. */
  roll?: Climate;
  /** The Group is fixed: `expr` of the named Monster. */
  fixed?: { name: string; raw: string; expr: string };
  /** State in which it comes into play. */
  state: 'resting' | 'awake';
  /** 'round': it arrives at the start of `round`. 'marker': a marker stands for it until something happens. */
  enters: 'setup' | 'round' | 'marker';
  round?: number;
  /** Sentence that says when it wakes, or how it comes into play. */
  when?: string;
}
/** Monster stat block in a scenario. The profile itself is in scenario-monsters.json; this is where it stands and how many are placed. */
export interface ScenarioStat { name: string; count: number; line: number; end: number; /** Line of its stat row. */ row: number }
export interface ScenarioGen extends Sourced {
  climate: Climate; n: number; intro: boolean;
  /** Every labelled block in order: 'Primary Objective', 'Special Rules', ... */
  blocks: ScenarioBlock[];
  /** Ids in scenario-monsters.json. */
  monsters: string[];
  /** Objective at a Glance (10.1.1): a selection aid only. */
  glance: string;
  /** Eleven scenarios give the parties roles. `random`: names[0] is Party A and names[1] is Party B. `secret`: each party picks one. */
  roles?: { how: 'random' | 'secret'; names: [string, string]; line: number };
  /** Battlefield in inches. */
  size: [number, number];
  /** Printed number of Random Monster Groups. Null: use 10.6.4. */
  finalGroups: number | null;
  groups: ScenarioGroup[];
  minionSwarm: boolean;
  /** What 10.6.9 scales: 'Standing Stones'. Null if nothing. */
  scales: string | null;
  /** 'clock.swarm' */
  clock: string;
  /** Last round. */
  rounds: number;
  stats: ScenarioStat[];
  /** Entries in scenario-rules.json, in order. */
  rules: string[];
  coins: CoinFormula[];
}
/** Every titled rule of a scenario, one ledger entry each. */
export interface ScenarioRule extends Sourced {
  scenario: string;
  /** The rule without its title. */
  effect: string;
  /** Printed under Special Rules, or as a block of its own between two fields (12861). */
  under: 'special' | 'block';
  /** Only this party has the rule: '(Party A)'. */
  party?: 'A' | 'B';
  /** Only a party with this role has it: '(Protection)'. */
  role?: string;
  /** AP cost of each Interact that it prints, in order. */
  interact?: number[];
  coins?: CoinFormula[];
}
/** One labelled line of a Secondary Objective. `label` is the whole printed label without its colon. */
export interface SecondaryBlock {
  label: string; text: string; line: number;
  /** Which field of the Interaction Template it is (11185): 'setup', 'interact', 'special-rules', ... 'flavour' has no label. */
  field: string;
  /** What the field belongs to, when the label says: 'Escape' in 'Escape, Failure'. */
  of?: string;
  /** Cost of an Interact field. */
  ap?: number;
  /** 'Critical Failure'. */
  critical?: true;
  /** Text in the label's parenthesis. */
  paren?: string;
}
export interface SecondaryGen extends Sourced { climate: Climate; roll: number; blocks: SecondaryBlock[]; coins?: CoinFormula[] }
/** `roll` is one result of 1d6. */
export interface WeatherEntry extends TableRow { climate: Climate }
/** `from` is the first round at whose end the clock advances. */
export interface ClockEntry extends Sourced { roll: number; trigger: string; from: number; escalation: string; threshold: string; mitigation: string }
/** adventure-tables.json: the tables of 10.1, 10.2, 10.5, and 10.6. */
export interface AdventureTables {
  /** What each field of a scenario means. */
  fields: ({ name: string; use: string } & RowLine)[];
  /** 1d8 */
  directions: ({ roll: number; name: string } & RowLine)[];
  /** 10.1.1: 1d6 for the Climate, then 1d6 for the scenario. */
  scenarios: ({ climateRoll: number; climate: Climate; climateName: string; roll: number; scenario: string; name: string; intro: boolean; glance: string } & RowLine)[];
  /** 11187: the coin value of an easy, routine, ... Secondary Objective. */
  rewardBands: { name: string; coins: CoinFormula }[];
  /** 10.5.1 */
  forceSplits: ({ players: number; heroes: string; text: string } & RowLine)[];
  /** 10.5.5 */
  conversion: ({ type: string; objective: string; extraction: string } & RowLine)[];
  /** 10.5.10 and 10.5.11 */
  grades: ({ name: string; text: string; banking: string; bankingLine: number } & RowLine)[];
  /** 10.6.4: Heroes in play across all sides. */
  finalGroups: ({ heroes: [number, number]; groups: number } & RowLine)[];
  /** 10.6.4: how many times (2 + (4 × APL)) Coins a scenario Monster is worth, by its LVL above APL. The last row is open-ended. */
  monsterCv: ({ above: number; orMore: boolean; times: number } & RowLine)[];
  /** 10.6.10 */
  extraction: ({ size: number; min: number } & RowLine)[];
}

/* -------------------------------------------------------- chapter 11: campaign */

/** Expedition Events and Journeys. `effect` is the text after the name. */
export interface JourneyEntry extends TableRow { climate: Climate; n: number }
/** Price of a Town action. */
export interface TownCost {
  /** The sentence after 'Cost:', or the words that hold the price. */
  raw: string;
  coins?: number;
  /** What the coins are multiplied by, in order: "that Hero's Level", "the new Power's Tier" (twice). */
  per?: string[];
  /** Percent of what `of` says. */
  pct?: number;
  of?: string;
  /** Least price in Coins. */
  min?: number;
}
export interface TownAction extends Sourced {
  /** Slug of the location, as in CampaignTables.locations. */
  at: string;
  tap: number;
  cost?: TownCost;
  effect: string;
  /** Accept Contract: 1d6. */
  terms?: ({ roll: [number, number]; name: string; text: string } & RowLine)[];
}
/** One labelled part of an abilities cell. The first part may have no name. */
export interface HiredAbility { name?: string; paren?: string; ap?: number; nrg?: number; text: string }
/** Specialist Hirelings and Animal Companions. */
export interface HiredEntry extends Sourced {
  kind: 'specialist' | 'companion';
  minSpi: number; cost: number; spd: number; sz: SizeCode; hp: number; av: number;
  /** `range` in inches; null for melee. */
  attack: { name: string; raw: string; dmg: DmgExpr[]; range: number | null } | null;
  /** The whole printed cell. */
  special: string;
  abilities: HiredAbility[];
}
/** Stronghold Component. The price depends on how many are complete: CampaignTables.componentCost. */
export interface ComponentEntry extends Sourced { cost: string; benefit: string }
/** The benefit of a Legendary Veteran who is assigned to a component. */
export interface VeteranEntry extends Sourced { component: string; benefit: string }
/** campaign-tables.json */
export interface CampaignTables {
  /** Campaign Reference: a navigation aid. */
  reference: ({ topic: string; reminder: string; rules: string } & RowLine)[];
  retirement: ({ level: number; coins: number } & RowLine)[];
  /** 11.2.4, in the printed order. */
  locations: ({ slug: string; name: string; text: string; actions: string[] } & RowLine)[];
  hirelingLimits: ({ heroes: number; max: number; perHero: number } & RowLine)[];
  /** Price of the next component by the number complete. The last row is open-ended. */
  componentCost: ({ done: number; orMore: boolean; cost: number } & RowLine)[];
}
export interface TriumphBoss extends Sourced { roll: number; /** Heading line of its profile in 9.7. */ profile: number; anchor: string }
export interface ObjectiveBlock extends TextBlock { ap?: number }
/** A block whose label is '' is a rule of the objective as a whole (15941). */
export interface TriumphObjective extends Sourced {
  n: number;
  blocks: ObjectiveBlock[];
  /** How many of `what` are placed for a party of 1, 2, 3, and 4 Heroes. */
  count?: { what: string; by: [number, number, number, number]; line: number };
  /** 'Each Pillar has 40 HP and AV 2': what the count places. */
  body?: { what: string; hp: number; av: number; spd?: number; sz?: SizeCode; line: number };
}
/** triumph-tables.json */
export interface TriumphTables {
  /** Triumph Minions: one roll for each placement event. */
  triumphMinions: ({ climate: Climate; sides: number; minions: { roll: number; name: string; profile: number }[] } & RowLine)[];
  /** 1d20 results on which the party chooses the Boss. */
  bossChoice: { roll: [number, number]; rule: string } & RowLine;
}

/* -------------------------------------------------------- Appendices A and B */

/**
 * How a line of a profile compares with the full rule it names: 'same' text, the full text and 'more' around it, or
 * worded in its 'own' way (its numbers may differ).
 */
export type Versus = 'same' | 'more' | 'own';
export interface HeroItem {
  name: string; text: string; line: number;
  /** Entry that it resolves to, and the number printed. */
  e: string; q: number; qual?: string;
  cost?: PrintedCost;
  /** Printed weapon damage (`two` with two hands) and traits. `hands` is there only when printed for the only grip. */
  dmg?: DmgExpr[]; two?: DmgExpr[]; traits?: TraitRef[]; hands?: 1 | 2;
  /** Armour dice, and the penalties where they are printed. */
  ad?: DiceExpr; dexPen?: number; maxSpeed?: number;
  /** Text in the label's parenthesis: 'one-handed with shield'. */
  note?: string;
  /** Carried only: it does not meet the requirement printed here. */
  unmet?: string;
}
export interface HeroPower {
  name: string; text: string; line: number; cost: PrintedCost;
  /** Power entries: one, or the three of a Tier 0 choice. */
  ids: string[];
  /** Left out for a Tier 0 choice, which retells three Powers in one sentence. */
  vs?: Versus;
}
export interface HeroRule {
  group: string; name: string; text: string; line: number;
  cost?: PrintedCost;
  /** Text in the label's parenthesis: the choice that this Hero made. */
  pick?: string;
  /** Entry of the full rule. */
  e: string;
  vs: Versus;
}
/** Appendix A (`profile` learn) and Appendix B (`profile` basic). */
export interface HeroGen extends Sourced {
  profile: 'basic' | 'learn';
  /** 'the Road Captain' */
  epithet?: string;
  /** Last column of the Hero Roster in B.4. */
  role?: string;
  /** Party of the teaching game. */
  party?: string;
  leader?: boolean;
  cls: string; anc: string; bg: string; lvl: number;
  hp: number; ad: string; spd: number; sz: SizeCode; ap: number; luck: number; nrg: number; coins: number; senses: string;
  ab: [number, number, number, number]; items: HeroItem[]; powers: HeroPower[]; rules: HeroRule[];
  /** Fields that the profile does not print, filled with a neutral value. */
  unprinted?: string[];
}
/** An item that a profile prints with its whole rule, and that chapter 7 does not have. The id has 'basic' where a scroll has its Tier. */
export interface ProfileItem extends Sourced { hero: string; kind: string; cost?: PrintedCost; effect: string }
/** One labelled block of a teaching scenario. `rule` is its own entry. */
export interface QuickBlock { label: string; text: string; line: number; end: number; rule: string }
/** The scenarios of A.4 and B.6, as scn.learn-1 and scn.basic-1. `climate` names the appendix, and `size` is the battlefield in inches. */
export interface QuickScenario extends Sourced {
  climate: 'learn' | 'basic'; n: number; intro: boolean; blocks: QuickBlock[]; monsters: string[]; rounds: number; size: [number, number];
}
/** Each block of a teaching scenario again, as an entry of the ledger. */
export interface QuickRule extends Sourced { scenario: string; effect: string }
/** The examples of A.8, and the two rounds of A.11 with one entry for each heading. */
export interface ExampleRow extends Sourced { round?: number }
/** Basic Mode Replay Variants. */
export interface VariantRow extends Sourced { effect: string; steps: { label?: string; cost?: PrintedCost; text: string; line: number }[] }

/* ------------------------------------------------------------ the whole book */

/** Rules in prose. */
export interface RuleGen extends Sourced {
  kind: 'rule' | 'condition' | 'action' | 'reaction' | 'injury';
  /** Printed number of the section that holds it: '5.5.1'. */
  sec: string;
  /** Codex anchor of that section. */
  anchor: string;
  /** Printed cost, when the heading or the row has one. `tap` is Town Action Points. */
  cost?: { ap?: number; reaction?: boolean; tap?: number };
  /** Conditions only: is it one of the negative conditions? */
  negative?: boolean;
  /** Injuries only: the d20 result. */
  roll?: number;
}

/**
 * Codex: the whole manuscript as typeset blocks, in order. Text keeps '**bold**', '*italic*', and '[text](#anchor)';
 * '\n' is a printed line break. `n` is the first manuscript line, and `id` is a stable anchor.
 */
export type CodexBlock =
  | { t: 'h'; l: number; id: string; n: number; x: string }
  | { t: 'p'; n: number; x: string }
  /** A quotation box. */
  | { t: 'q'; n: number; x: string }
  /** `s` is the first number of an ordered list that does not start at 1. */
  | { t: 'ul' | 'ol'; n: number; s?: number; i: CodexItem[] }
  | { t: 'table'; id: string; n: number; a: ('l' | 'r' | 'c')[]; h: string[]; r: string[][] }
  | { t: 'hr'; n: number };
/** A list item, or an item with blocks of its own under its text. */
export type CodexItem = string | { x: string; b: CodexBlock[] };
/**
 * codex-print.json: the lines of the manuscript that `linesOf` (load.ts) would write otherwise from the codex alone: table
 * rules, padded cells, a '<br>' at the end of a line, and lists with other indents. With them it gives back every line.
 */
export type CodexPrint = [line: number, text: string][];
/** A game term and its codex anchor. */
export interface GlossaryTerm {
  term: string;
  /** Section that explains the term. */
  anchor: string;
  /** Appendix C definition, when it has one. */
  def?: string;
  /** Sections that the definition points to, by codex anchor. */
  see?: string[];
  line: number;
}

/** glossary.json: every printed section number to its anchor, and the terms in alphabetical order. */
export interface Glossary { sections: Record<string, string>; terms: GlossaryTerm[] }

/** oddities.json: a printed error or outlier, and the reading the extractor used. Never repaired in silence. */
export interface Oddity { line: number; what: string; reading: string }
/** orphans.json: a paragraph, list item, or run of table rows that belongs to no ledger entry. */
export interface Orphan {
  lines: [number, number];
  /** Printed number of the section that holds it. */
  sec: string;
  /** What its shape says. 'open' is a rule that still needs an entry. */
  mark: 'open' | 'flavour' | 'example' | 'intro';
  text: string;
}

/** Board geometry after snapping. */
export interface MapSpec {
  id: string; w: number; h: number; climate: string; lines: [number, number];
  elements: { id: string; kind: string; name: string; class: 'MANDATORY_POSITION' | 'CONSTRAINED' | 'ILLUSTRATIVE'; shape: string; geom: number[]; terrain?: string; tags?: string[]; sem?: string[]; note?: string }[];
  constraints: { text: string; kind: string; a?: string; b?: string; min?: number; max?: number }[];
  undrawn: string[]; ambiguities: string[];
}

/* ----------------------------------------------------------------- the files */

/** Every file in data/generated/, by its name without '.json'. */
export interface Generated {
  // Chapter 6
  'ancestries': AncestryGen[]; 'ancestry-traits': AncestryTrait[]; 'backgrounds': BackgroundGen[]; 'trinkets': TrinketRow[];
  'classes': ClassGen[]; 'class-abilities': ClassAbility[]; 'packages': PackageGen[]; 'talents': TalentGen[]; 'wild-shape': WildShapeForm[];
  'hero-tables': HeroTables;
  // Chapter 7
  'traits': Trait[]; 'weapons': Weapon[]; 'armours': Armour[]; 'shields': Shield[]; 'qualities': Quality[]; 'gear': Gear[];
  'potions': Consumable[]; 'poisons': Consumable[]; 'scrolls': Consumable[];
  'special-items': SpecialItem[]; 'special-profiles': SpecialProfiles; 'enhanced': EnhancedRow[]; 'treasure': { rows: TreasureRow[]; tables: TreasureTable[] };
  // Chapter 8
  'powers': PowerGen[]; 'summons': SummonRow[]; 'backlash': BacklashRow[];
  // Chapter 9
  'monsters': MonsterEntry[]; 'universal-abilities': UniversalAbility[]; 'random-monsters': RandomMonsterTable[];
  // Chapter 10
  'scenarios': ScenarioGen[]; 'scenario-rules': ScenarioRule[]; 'scenario-monsters': ScenarioMonster[]; 'maps': MapSpec[];
  'secondary': SecondaryGen[]; 'weather': WeatherEntry[]; 'clocks': ClockEntry[]; 'adventure-tables': AdventureTables;
  // Chapter 11
  'expedition': TableRow[]; 'journeys': JourneyEntry[]; 'town': TownAction[]; 'hirelings': HiredEntry[]; 'companions': HiredEntry[];
  'components': ComponentEntry[]; 'veterans': VeteranEntry[]; 'campaign-tables': CampaignTables;
  'triumph-bosses': TriumphBoss[]; 'triumph-objectives': TriumphObjective[]; 'triumph-tables': TriumphTables;
  // Appendices A and B
  'heroes': HeroGen[]; 'profile-items': ProfileItem[]; 'profiles': MonsterGen[]; 'variants': VariantRow[];
  'quickplay': QuickScenario[]; 'quickplay-rules': QuickRule[]; 'worked-example': ExampleRow[];
  // The whole book
  'rules': RuleGen[]; 'codex': CodexBlock[]; 'codex-print': CodexPrint; 'glossary': Glossary; 'oddities': Oddity[]; 'orphans': Orphan[];
}
/** The same, by file name: 'weapons.json'. */
export type GeneratedFiles = { [K in keyof Generated as `${K}.json`]: Generated[K] };

/* ---------------------------------------------------------------- the ledger */

/** What a module gives the ledger. */
export interface LedgerInput { kind: string; e: Sourced }
/** data/ledger/entries.json */
export interface LedgerEntry { id: string; kind: string; name: string; lines: [number, number]; parts?: [number, number][]; textHash: string; /** Gate that must audit it. */ gate: string }
/** data/ledger/status/<batch>.json */
export interface LedgerStatus { id: string; status: 'parsed' | 'implemented' | 'tested' | 'audited'; tests?: string[]; implementedBy?: string; auditedBy?: string; auditedHash?: string; ruling?: string; note?: string }
