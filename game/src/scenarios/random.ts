// Random Monster Groups: how many (10.6.4), and which (9.8).
import type { G } from '../engine/core.ts';
import { C } from '../engine/content.ts';
import type { State } from '../engine/types.ts';
import { T } from './data.ts';

export interface Pack { mon: string; n: number }
/** 10.6.4: groups for the total number of Heroes, within what the scenario leaves free of the six. */
export function finalGroups(heroes: number, reserved: number, fixed?: number): number {
  const n = fixed ?? (heroes <= 1 ? 2 : heroes === 2 ? 3 : heroes <= 4 ? 4 : 5);
  return Math.max(0, Math.min(n, 6 - reserved));
}
export const roleOf = (m: string): string => T.roles.get(m) ?? '';
const key = (p: Pack[]): string => p.map((x) => `${x.n}x${x.mon}`).sort().join('+');
export const packName = (p: Pack[]): string => p.map((x) => (x.n > 1 ? `${x.n} ${C.name(x.mon)}` : C.name(x.mon))).join(', ');
const counts = (l: Pack[][], role: string): number => l.reduce((n, p) => n + p.reduce((m, x) => m + (roleOf(x.mon) === role ? x.n : 0), 0), 0);

/** One Random Monster Group beside those already made (9.8). */
export function rollPack(g: G, s: State, climate: string, made: Pack[][], heroes: number): Pack[] {
  const t = T.random.find((x) => x.climate === climate && s.apl >= x.apl[0] && s.apl <= x.apl[1]);
  if (!t) throw new Error(`No Random Monster table for ${climate} at APL ${s.apl}`);
  const cells = (t.rows as { roll: number; cells: { heroes: string; group: Pack[] }[] }[]).map((r) => r.cells[heroes - 1].group);
  const seen = new Set(made.map(key)), elites = new Set(made.flatMap((p) => p.filter((x) => roleOf(x.mon) === 'Elite').map((x) => x.mon)));
  const twice = (p: Pack[]): boolean => p.some((x) => roleOf(x.mon) === 'Elite' && elites.has(x.mon));
  const open = cells.some((p) => !seen.has(key(p)) && !twice(p));
  if (!open && cells.every(twice)) throw new Error('Every result repeats an Elite');
  const roll = (): Pack[] => { for (;;) { const p = cells[g.roll(10, `Random Monsters, group ${made.length + 1}`) - 1]; if (!twice(p) && (!open || !seen.has(key(p)))) return p; } };
  let p = roll();
  const all = [...made, p];
  if (['Cannon', 'Controller'].some((r) => counts([p], r) > 0 && counts(all, r) > 1)) p = roll();
  return p.map((x) => ({ ...x }));
}
/** 10.6.8: one more of each Minion in a group, for parties of 4 Heroes. */
export const swarm = (s: State, m: string, n: number, on: boolean): number => n + (on && s.opts.size === 4 && roleOf(m) === 'Minion' ? 1 : 0);
