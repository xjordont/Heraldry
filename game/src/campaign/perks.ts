// What Stronghold Components and Legendary Veterans add to the steps of a campaign (11.3, 11.4). Steps ask here, and never name a Component.
import type { Side } from '../engine/types.ts';
import { DB, K, NotBuilt } from './core.ts';
import type { Next, Out } from './types.ts';

export interface Perk {
  /** Numbers that a step reads with `best`: the highest of all counts, so that a Veteran's 40 replaces the Vault's 20. */
  n?: Partial<Record<Num, number>>;
  /** Outcomes at the start of the Town Phase, and after Journey Home. */
  open?: Out[]; home?: Out[];
  /** For every battle: like the effects of a Journey. */
  battle?: (k: K, side: Side) => Next['x'][];
  /** Ways to pay less for a Town action: the party chooses one (15155). */
  cuts?: (k: K, side: Side, act: string, coins: number, hero?: string) => { label: string; coins: number }[];
}
type Num =
  /** Vault Reserve in Coins (15664). */
  | 'reserve'
  /** Rolls on the Journey Table, one of which is chosen. */
  | 'journeys'
  /** TAP on top of the 4. */
  | 'tap';
/** By the id of the Component (comp.*) or the Veteran (vet.*). An id without an entry here is not built. */
export const PERKS: Record<string, Perk> = {};

/** The Perks that work for a party: those of its Components, and of the Veterans assigned to one of them (11.4). */
export function perks(k: K, side: Side): { id: string; x: Perk }[] {
  const p = k.party(side);
  return [...p.comps, ...p.vets.filter((v) => v.comp && p.comps.includes(v.comp)).map((v) => DB.veterans.all.find((y) => y.component === v.comp)!.id)].map((id) => { const x = PERKS[id]; if (!x) throw new NotBuilt(`${k.name(id)} (${id})`); return { id, x }; });
}
export const best = (k: K, side: Side, n: Num, base: number): number => Math.max(base, ...perks(k, side).map(({ x }) => x.n?.[n] ?? base));
