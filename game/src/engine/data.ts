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
  /** Rule paths that work while the item is equipped or carried. */
  itemRules(it: ItemInst): string[];
  slotOf(it: ItemInst): Slot | 'hands' | 'ring' | null;
  power(id: string): PowerProfile;
  scroll(id: string): PowerProfile | null;
  /** Size and footprint of a Summon, Monster, Hireling, or NPC profile. */
  profile(id: string): ActorProfile;
  name(id: string): string;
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
}
export interface ActorProfile {
  id: string;
  name: string;
  kind: 'monster' | 'summon' | 'hireling' | 'npc' | 'companion';
  hp: number;
  hpPerScale?: number;
  av: number;
  /** Inches. */
  spd: number;
  lvl: number;
  cv: number;
  sz: 0 | 1 | 2 | 3;
  ap: number;
  ab: [number, number, number, number] | null;
  tags: string[];
  /** Rule paths. */
  rules: string[];
  nat: string[];
  boss?: boolean;
  /** Hirelings whose profile grants shield AD (6.15). */
  shieldAd?: number;
}

const none = (what: string) => (): never => { throw new Error(`No data loaded: ${what}`); };
export let D: EngineDb = { weapon: none('weapon'), armour: none('armour'), shield: none('shield'), nat: none('nat'), itemRules: () => [], slotOf: () => null, power: none('power'), scroll: none('scroll'), profile: none('profile'), name: (id) => id, access: () => null };
export const setDb = (d: EngineDb): void => { D = d; };

export const itemKey = (it: ItemInst): string => `${it.e}|${it.qual?.join() ?? ''}|${it.plus ?? 0}`;
