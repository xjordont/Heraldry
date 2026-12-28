// The printed tables that adventures use: scenarios, Secondary Objectives, weather, Random Monsters, treasure, and prices.
import type { Raw } from '../data/adapter.ts';
import type { ItemInst } from '../engine/types.ts';

type Row = Record<string, any>;
export interface Tables {
  scenarios: Map<string, Row>;
  secondary: Map<string, Row[]>;
  weather: Map<string, Row[]>;
  random: Row[];
  treasure: Row[];
  tables: Map<string, Row>;
  maps: Map<string, Row>;
  roles: Map<string, string>;
  cost: Map<string, number>;
  /** Printed price of a finished item with a quality. */
  finished: Map<string, number>;
  /** Printed Tier of consumables and special items by id, and the lowest Tier of the Enhanced tables that list a finished item, by itemId. */
  tiers: Map<string, number>;
  legend: Set<string>;
  /** Monsters that only a scenario uses. */
  own: Set<string>;
  /** The table of 10.1.1, in its order. */
  glance: Row[];
}
const none = (): never => { throw new Error('No scenario data loaded'); };
export let T: Tables = new Proxy({} as Tables, { get: none });

export type Finished = Pick<ItemInst, 'e' | 'qual' | 'plus'>;
const PLUS = /\.enchanted-(\d)$/;
/** X of 'Enchanted +X', from the quality or from `plus`, whichever the item carries. */
export const plusOf = (it: Finished): number => Math.max(it.plus ?? 0, ...(it.qual ?? []).map((q) => Number(PLUS.exec(q)?.[1] ?? 0)));
/** One key for each finished item, however its qualities are written. */
export const itemId = (it: Finished): string => `${it.e}|${(it.qual ?? []).filter((q) => !PLUS.test(q)).sort().join()}|${plusOf(it)}`;
const group = (l: Row[]): Map<string, Row[]> => { const m = new Map<string, Row[]>(); for (const x of l ?? []) { const a = m.get(x.climate); if (a) a.push(x); else m.set(x.climate, [x]); } return m; };

/** 4757 (RC531): the Tier 5 Legendary Shields join the Tier 5 Legendary Artifact Armour and Shields, and Random Determination chooses among all of them. */
const joinShields = (raw: Raw): Row[] => (raw.treasure?.tables ?? []).map((x: Row) => {
  if (x.id !== 'tier-5-legendary-artifact-armour-and-shields') return x;
  const more = (raw.treasure?.tables ?? []).find((y: Row) => y.id === 'tier-5-legendary-shields')?.entries ?? [];
  return { ...x, die: 0, entries: [...x.entries, ...more].map(({ roll: _r, ...e }: Row) => e) };
});
/** Owner, on 4126 to 4145: the two Legendary Artifacts have a table of their own, and their results go to the Tier 4 shields, as in the Tier 4 table. */
const noArtifacts = (l: Row[]): Row[] => l.filter((x) => !['itm.the-aegis', 'itm.wall-of-the-world'].includes(x.item?.e)).map((x) => (x.item?.e === 'itm.gorgon-faced-wall-shield' ? { ...x, roll: [16, 17] } : x.item?.e === 'itm.bulwark-of-the-ancients' ? { ...x, roll: [18, 20] } : x));
export function setTables(raw: Raw): void {
  const cost = new Map<string, number>(), finished = new Map<string, number>(), roles = new Map<string, string>(), tiers = new Map<string, number>(), legend = new Set<string>();
  for (const f of ['weapons', 'armours', 'shields', 'potions', 'poisons', 'scrolls', 'gear', 'special-items', 'trinkets']) for (const x of raw[f] ?? []) if (x.cost !== undefined && x.cost !== null) cost.set(x.id, x.cost);
  for (const f of ['potions', 'poisons', 'scrolls', 'special-items']) for (const x of raw[f] ?? []) tiers.set(x.id, x.tier);
  // A row that names a special shield is that shield, and says nothing of the mundane one under it.
  for (const x of raw.enhanced ?? []) if (!x.item) { const k = itemId({ e: x.base, qual: x.qualities, plus: x.plus }); finished.set(k, x.value); tiers.set(k, Math.min(x.tier, tiers.get(k) ?? 9)); }
  for (const f of ['monsters', 'scenario-monsters']) for (const x of raw[f] ?? []) if (x.role) roles.set(x.id, x.role);
  for (const x of raw['special-items'] ?? []) if (x.tier === 5) legend.add(x.id);
  T = {
    scenarios: new Map((raw.scenarios ?? []).map((x: Row) => [x.id, x])), secondary: group(raw.secondary), weather: group(raw.weather), random: raw['random-monsters'] ?? [],
    treasure: raw.treasure?.rows ?? [], tables: new Map(joinShields(raw).map((x: Row) => [x.id, x.id === 'tier-5-enhanced-shield-table' ? { ...x, entries: noArtifacts(x.entries) } : x])), maps: new Map((raw.maps ?? []).map((x: Row) => [`scn.${x.id}`, x])),
    roles, cost, finished, tiers, legend, own: new Set((raw['scenario-monsters'] ?? []).map((x: Row) => x.id)), glance: raw['adventure-tables']?.scenarios ?? [],
  };
}
/** Printed price of exactly this item, or null: without one, an enhanced item cannot be purchased, commissioned, or upgraded (3742). */
export const listPrice = (it: Finished): number | null => (it.qual?.length || it.plus ? T.finished.get(itemId(it)) : T.cost.get(it.e)) ?? null;
/** Base value of one item, in Coins (7.2 and 7.11): its printed price, and otherwise its value before the last quality was granted. */
export function priceOf(it: Finished): number {
  for (let qual = it.qual ?? [], plus = it.plus; ; qual = qual.slice(0, -1), plus = 0) { const p = listPrice({ e: it.e, qual, plus }); if (p !== null || !(qual.length || plus)) return p ?? 0; }
}
export const isLegend = (e: string): boolean => T.legend.has(e);
