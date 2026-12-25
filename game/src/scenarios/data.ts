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
  legend: Set<string>;
  /** Monsters that only a scenario uses. */
  own: Set<string>;
}
const none = (): never => { throw new Error('No scenario data loaded'); };
export let T: Tables = new Proxy({} as Tables, { get: none });

export const itemId = (it: { e: string; qual?: string[]; plus?: number }): string => `${it.e}|${[...(it.qual ?? [])].sort().join()}|${it.plus ?? 0}`;
const group = (l: Row[]): Map<string, Row[]> => { const m = new Map<string, Row[]>(); for (const x of l ?? []) { const a = m.get(x.climate); if (a) a.push(x); else m.set(x.climate, [x]); } return m; };

export function setTables(raw: Raw): void {
  const cost = new Map<string, number>(), finished = new Map<string, number>(), roles = new Map<string, string>(), legend = new Set<string>();
  for (const f of ['weapons', 'armours', 'shields', 'potions', 'poisons', 'scrolls', 'gear', 'special-items', 'trinkets']) for (const x of raw[f] ?? []) if (x.cost !== undefined && x.cost !== null) cost.set(x.id, x.cost);
  for (const x of raw.enhanced ?? []) finished.set(itemId({ e: x.base, qual: x.qualities, plus: x.plus }), x.value);
  for (const f of ['monsters', 'scenario-monsters']) for (const x of raw[f] ?? []) if (x.role) roles.set(x.id, x.role);
  for (const x of raw['special-items'] ?? []) if (x.tier === 5) legend.add(x.id);
  T = {
    scenarios: new Map((raw.scenarios ?? []).map((x: Row) => [x.id, x])), secondary: group(raw.secondary), weather: group(raw.weather), random: raw['random-monsters'] ?? [],
    treasure: raw.treasure?.rows ?? [], tables: new Map((raw.treasure?.tables ?? []).map((x: Row) => [x.id, x])), maps: new Map((raw.maps ?? []).map((x: Row) => [`scn.${x.id}`, x])),
    roles, cost, finished, legend, own: new Set((raw['scenario-monsters'] ?? []).map((x: Row) => x.id)),
  };
}
/** List price of one item, in Coins (7.2 and 7.11): the finished price if one is printed, and otherwise the price before the quality was granted. */
export function priceOf(it: Pick<ItemInst, 'e'> & { qual?: string[]; plus?: number }): number { return T.finished.get(itemId(it)) ?? T.cost.get(it.e) ?? 0; }
export const isLegend = (e: string): boolean => T.legend.has(e);
