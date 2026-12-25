// Printed profiles as the engine wants them. The generated data comes in through setDb; tests may add their own.
import type { Ability, DmgType, ItemInst, NatAttack, Slot, Tradition } from './types.ts';

export interface Term { n: number; sides: number; type: DmgType }
export interface Flat { n: number; type: DmgType; why?: string }
export interface WeaponProfile {
  id: string;
  name: string;
  /** Hands it needs: 1, 2, or 1 with a Versatile two-handed grip. */
  hands: 0 | 1 | 2;
  versatile: boolean;
  dice: Term[];
  flat: Flat[];
  /** Higher Versatile die. */
  dice2: Term[] | null;
  flat2: Flat[] | null;
  /** Choose the primary type at declaration. */
  choice: DmgType[] | null;
  /** Lower-case trait names: 'reach', 'finesse', ... */
  traits: string[];
  /** Inches, or null when it cannot be used at range. */
  range: number | null;
  req: Partial<Record<Ability, number>>;
  metal: boolean;
  magical: boolean;
  /** Enchanted +X. */
  plus: number;
  quals: string[];
  /** Always rolls exactly one base die (Throwing Knives). */
  one?: boolean;
  /** How many a set holds. */
  qty?: number;
  /** Two weapons, one for each hand, that are a single item (4766). */
  pair?: boolean;
  /** Rule paths that come with it: its own entry, its qualities, and its material traits. */
  rules: string[];
}
export interface ArmourProfile {
  id: string;
  name: string;
  /** Armour Die size, or 0. */
  ad: number;
  adN: number;
  adFlat: number;
  av: number;
  dexPen: number;
  /** Inches, or null. */
  maxSpeed: number | null;
  metal: boolean;
  /** Counts for the casting restrictions of 8.2. */
  castMetal: boolean;
  req: Partial<Record<Ability, number>>;
  plus: number;
  quals: string[];
  meleeOnly?: boolean;
  rules: string[];
}
export interface EngineDb {
  weapon(it: ItemInst): WeaponProfile | null;
  armour(it: ItemInst): ArmourProfile | null;
  shield(it: ItemInst): ArmourProfile | null;
  nat(id: string): NatAttack;
  /** Rule paths that work while the item is equipped, or while it is carried when it has no slot (gear and trinkets). */
  itemRules(it: ItemInst): string[];
  slotOf(it: ItemInst): Slot | 'hands' | 'ring' | null;
  /** Every score that an item asks for (3386), and whether something that is no weapon fills both hands (5005). */
  asks(it: ItemInst): { req: Partial<Record<'STR' | 'DEX' | 'INT' | 'SPI', number>>; two: boolean };
  /** Uses in one of these: 0 for what is never expended, 5 for a pack of five Candles. */
  usesOf(e: string): number;
  /** A named item of 7.17 that is no consumable: five of them at most are equipped at one time (3389). */
  permanent(e: string): boolean;
  power(id: string): PowerProfile;
  scroll(id: string): PowerProfile | null;
  /** Size and footprint of a Summon, Monster, Hireling, or NPC profile. */
  profile(id: string): ActorProfile;
  /** The Monsters of the bestiary (9.7), by id. */
  bestiary?: readonly string[];
  name(id: string): string;
  /** What a Hero is made of: rule paths of ancestry, background, class, and Talents, size, base Speed, and casting score. */
  hero(h: { anc: string; bg: string; cls: string; lvl: number; talents: string[]; picks?: Record<string, string> }): { rules: string[]; nat: string[]; sz: 0 | 1 | 2 | 3; spd: number; cast: Ability | null; martial: boolean };
  /** Highest tier of each tradition that a class can use at a Level (6.13). */
  access(cls: string, lvl: number): Partial<Record<Tradition, number>> | null;
}
export interface PowerProfile {
  id: string;
  name: string;
  trad: 'arcane' | 'divine' | 'druidic' | 'sorcery' | 'psychic';
  tier: 0 | 1 | 2 | 3;
  ap: number;
  nrg: number;
  blood: number;
  reaction: boolean;
  /** Its printed Range in inches. Left out for Self and Global. A Reaction Power that chooses no target needs it (816). */
  range?: number;
}
export interface ActorProfile {
  id: string;
  name: string;
  kind: 'monster' | 'summon' | 'hireling' | 'npc' | 'companion';
  hp: number;
  av: number;
  /** Inches. */
  spd: number;
  lvl: number;
  cv: number;
  sz: 0 | 1 | 2 | 3;
  ap: number;
  ab: [number, number, number, number] | null;
  tags: string[];
  /** Rule paths, with the printed number of a universal ability in `v.x`. */
  rules: (string | { r: string; v: Record<string, number> })[];
  /** Entries of its own with the name of a universal ability, and its Multi-Attack. Each is attached if somebody has written a rule for it (10130, 10309). */
  own?: string[];
  nat: string[];
  boss?: boolean;
  /** Printed formulas in the expression language: they win over the numbers above (10.6). */
  f?: { hp?: string; av?: string; lvl?: string; cv?: string };
  /** AI Steps in printed order. The rule at `id` holds what the step does, as its ability `step`. */
  ai?: { id: string; n: number; name: string; gate?: number; recharge?: [number, number]; ends: boolean }[];
  /** Rule paths of abilities with a Recharge. */
  recharge?: Record<string, [number, number]>;
  /** Multi-Attack: natural attacks in printed order, with its text for the target rule. */
  multi?: { id: string; text: string; seq: { nat: string; n: number }[] };
  /** Hirelings whose profile grants shield AD (6.15). */
  shieldAd?: number;
}

const none = (what: string) => (): never => { throw new Error(`No data loaded: ${what}`); };
export let D: EngineDb = { weapon: none('weapon'), armour: none('armour'), shield: none('shield'), nat: none('nat'), itemRules: () => [], slotOf: () => null, asks: () => ({ req: {}, two: false }), usesOf: () => 1, permanent: () => false, power: none('power'), scroll: none('scroll'), profile: none('profile'), name: (id) => id, hero: none('hero'), access: () => null };
export const setDb = (d: EngineDb): void => { D = d; };

export const itemKey = (it: ItemInst): string => `${it.e}|${it.qual?.join() ?? ''}|${it.plus ?? 0}`;
