// Shapes of the files that the extractor writes to data/generated/. Parsed from the manuscript, never edited by hand.
import type { Ability, Climate, DmgType, SizeCode, Tradition } from '../engine/types.ts';

/** Every parsed thing carries its place in the manuscript and its exact text. */
export interface Sourced {
  id: string;
  name: string;
  /** First and last line in the manuscript, 1-based. */
  lines: [number, number];
  /** Exact Markdown of the entry, joined with newlines. */
  text: string;
  /** sha256 of `text`, first 16 hex digits. */
  hash: string;
  /** Flavour text (italics), without the asterisks. */
  flavour?: string;
}

/** '1d8 + INT' is { dice: [[1, 8]], flat: 0, add: ['INT'] }. `raw` is the printed text. */
export interface DiceExpr { raw: string; dice: [n: number, sides: number][]; flat: number; add?: string[] }
export interface DmgExpr extends DiceExpr { type: DmgType }
export interface TraitRef { t: string; x?: number | string }
export interface Req { STR?: number; DEX?: number; INT?: number; SPI?: number }

export interface Weapon extends Sourced {
  /** Section it came from. */
  table: 'melee' | 'ranged' | 'special' | 'named';
  cost: number | null;
  hands: 0 | 1 | 2;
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
export interface Shield extends Armour { hands: number; base?: string }

export interface Quality extends Sourced { of: 'weapon' | 'armour'; grantsTrait?: string }
export interface Trait extends Sourced { group: 'mechanical' | 'material' }
/** One row of an Enhanced table: 'Flaming Longsword +1' resolved into its parts. */
export interface EnhancedRow { table: string; tier: number; of: 'weapon' | 'armour' | 'shield'; roll: [number, number]; name: string; value: number; base: string; qualities: string[]; plus: number; line: number }

export interface Consumable extends Sourced {
  tier: number; roll: number; cost: number | null;
  /** AP cost and Reaction flag when the entry prints them. */
  ap?: number; nrg?: number; reaction?: boolean;
  trad?: 'arcane' | 'divine';
  trigger?: string;
  effect: string;
}
export interface Gear extends Sourced { cost: number | null; ap?: number; qty?: number; effect: string }
export interface SpecialItem extends Sourced {
  tier: number;
  pool: 'armour-shield' | 'weapon' | 'item' | 'artifact' | 'artifact-weapon' | 'artifact-armour-shield';
  roll?: [number, number];
  cost: number | null;
  req: Req;
  slot: string;
  consumable?: boolean;
  /** Weapon, armour, or shield profile when it has one. */
  weapon?: string; armour?: string; shield?: string;
  effect: string;
}
export interface TreasureRow { tier: number; roll: [number, number]; result: string; line: number; coins?: DiceExpr; table?: string }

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
  target?: string; area?: string;
  duration?: string;
  effect: string;
  critical?: string;
  empower: { nrg: number; text: string }[];
  /** Any other labelled field. */
  other?: Record<string, string>;
  summon?: string;
}
export interface TableRow extends Sourced { roll: [number, number]; effect: string }

export interface MonsterAttackGen { id: string; name: string; text: string; kind: 'melee' | 'ranged' | 'both'; reach: number; range: number | null; thrown?: boolean; dmg: DmgExpr[]; extra: string; line: number }
export interface AbilityRef { id: string; name: string; /** Universal ability entry id, when 9.6 defines it. */ sa?: string; x?: number | string; recharge?: [number, number]; text: string; line: number }
export interface AiStep { n: number; name: string; gate?: number; recharge?: [number, number]; text: string; line: number }
export interface MonsterGen extends Sourced {
  climate: Climate | 'boss' | 'scenario' | 'basic' | 'learn' | 'summon' | 'npc';
  role: string;
  hp: number | string; av: number | string; spd: number; lvl: number | string; cv: number | string; sz: SizeCode;
  move?: { fly?: number; swim?: number; climb?: number; burrow?: number };
  priority?: string;
  ai: AiStep[];
  attacks: MonsterAttackGen[];
  /** 'Makes one Ice Glaive attack and one Tail attack'. */
  multi?: string;
  abilities: AbilityRef[];
  /** Summons, Hirelings, and NPCs. */
  ab?: [number, number, number, number]; ap?: number;
}
export interface RandomMonsterTable { climate: Climate; apl: [number, number]; rows: { roll: number; cells: { heroes: string; text: string; group: { mon: string; n: number }[] }[]; line: number }[]; line: number }

export interface AncestryGen extends Sourced { base: [number, number, number, number]; hp: number; sz: SizeCode; spd: number; senses: string; luck: number; traits: string[]; rare?: boolean }
export interface BackgroundGen extends Sourced { coins?: number; bonus: string; items: string[]; rule?: string }
export interface PackageGen extends Sourced { cls: string; letter: string; label: string; items: { e: string; q: number; name: string }[]; coins: number }
export interface ClassGen extends Sourced {
  archetype: 'Martial' | 'Hybrid' | 'Caster';
  mods: [number, number, number, number]; hp: number; hpLevel: number; cast?: Ability; fields: Record<string, string>;
  complexity: string; packages: string[]; talents: string[]; abilities: string[];
}
export interface TalentGen extends Sourced { cls: string | null; list?: Ability; tier?: 'novice' | 'adept' | 'master' | string; minLevel?: number; cost?: { ap?: number; nrg?: number }; reaction?: boolean; effect: string }

export interface ScenarioGen extends Sourced {
  climate: Climate; n: number; intro: boolean;
  /** Every labelled block in order: 'Primary Objective', 'Special Rules', ... */
  blocks: { label: string; text: string; line: number }[];
  monsters: string[]; rounds?: number;
}
export interface SecondaryGen extends Sourced { climate: Climate; roll: number; blocks: { label: string; text: string; line: number }[] }
export interface HeroGen extends Sourced {
  profile: 'basic' | 'learn'; cls: string; anc: string; bg: string; lvl: number;
  hp: number; ad: string; spd: number; sz: SizeCode; ap: number; luck: number; nrg: number; coins: number; senses: string;
  ab: [number, number, number, number]; items: { name: string; text: string }[]; powers: { name: string; text: string }[]; rules: { group: string; name: string; text: string }[];
}

/** Codex: the whole manuscript as typeset blocks. */
export type CodexBlock =
  | { t: 'h'; l: number; id: string; n: number; x: string }
  | { t: 'p'; n: number; x: string }
  | { t: 'ul' | 'ol'; n: number; i: string[] }
  | { t: 'table'; n: number; a: ('l' | 'r' | 'c')[]; h: string[]; r: string[][] }
  | { t: 'hr'; n: number };

/** data/ledger/entries.json */
export interface LedgerEntry { id: string; kind: string; name: string; lines: [number, number]; textHash: string; /** Gate that must audit it. */ gate: string }
/** data/ledger/status/<batch>.json */
export interface LedgerStatus { id: string; status: 'parsed' | 'implemented' | 'tested' | 'audited'; tests?: string[]; implementedBy?: string; auditedBy?: string; auditedHash?: string; ruling?: string; note?: string }

/** Board geometry after snapping: data/generated/maps.json */
export interface MapSpec {
  id: string; w: number; h: number; climate: string; lines: [number, number];
  elements: { id: string; kind: string; name: string; class: 'MANDATORY_POSITION' | 'CONSTRAINED' | 'ILLUSTRATIVE'; shape: string; geom: number[]; terrain?: string; tags?: string[]; sem?: string[]; note?: string }[];
  constraints: { text: string; kind: string; a?: string; b?: string; min?: number; max?: number }[];
  undrawn: string[]; ambiguities: string[];
}
