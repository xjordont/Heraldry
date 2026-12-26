// Random Monster Groups: how many (10.6.4), and which (9.8).
import type { G } from '../engine/core.ts';
import { C } from '../engine/content.ts';
import { D } from '../engine/data.ts';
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
export const packName = (p: Pack[], name = (m: string): string => C.name(m)): string => p.map((x) => (x.n > 1 ? `${x.n} ${name(x.mon)}` : name(x.mon))).join(', ');
const counts = (l: Pack[][], role: string): number => l.reduce((n, p) => n + p.reduce((m, x) => m + (roleOf(x.mon) === role ? x.n : 0), 0), 0);

/** The ten results of one column (9.8): a Climate, the band of an APL, and the number of Heroes in the party that the Group is placed against. */
export function column(climate: string, apl: number, heroes: number): Pack[][] {
  const t = T.random.find((x) => x.climate === climate && apl >= x.apl[0] && apl <= x.apl[1]);
  if (!t) throw new Error(`No Random Monster table for ${climate} at APL ${apl}`);
  return (t.rows as { roll: number; cells: { heroes: string; group: Pack[] }[] }[]).map((r) => r.cells[heroes - 1].group);
}
/** One Random Monster Group beside those already made (9.8). */
export function rollPack(g: G, s: State, climate: string, made: Pack[][], heroes: number): Pack[] {
  const cells = column(climate, s.apl, heroes), seen = new Set(made.map(key)), elites = new Set(made.flatMap((p) => p.filter((x) => roleOf(x.mon) === 'Elite').map((x) => x.mon)));
  const twice = (p: Pack[]): boolean => p.some((x) => elites.has(x.mon));
  if (cells.every(twice)) throw new Error('Every result repeats an Elite');
  // 10549: once no unused legal result is left, a Group may repeat, and an Elite still may not.
  const open = cells.some((p) => !seen.has(key(p)) && !twice(p));
  const roll = (): Pack[] => { for (;;) { const p = cells[g.roll(10, `Random Monsters, group ${made.length + 1}`) - 1]; if (!twice(p) && (!open || !seen.has(key(p)))) return p; } };
  let p = roll();
  // 10551: one more roll for a second Cannon or Controller, and then whatever comes, the same Group included.
  if (['Cannon', 'Controller'].some((r) => counts([p], r) > 0 && counts([...made, p], r) > 1)) p = roll();
  return p.map((x) => ({ ...x }));
}
/** One encounter of the table that fits, by chance: with this total LVL at most, and only Monsters of these kinds (11268, 11926). Null when there is none. Without a limit it is a roll. */
export function anyPack(g: G, s: State, climate: string, heroes: number, max?: number, types?: string[]): Pack[] | null {
  const cells = column(climate, s.apl, heroes), is = (m: string, t: string): boolean => D.profile(m).tags.includes(t) || m.slice(4).split('-').includes(t);
  if (max === undefined && !types) return cells[g.roll(10, 'Random Monsters') - 1].map((x) => ({ ...x }));
  const l = cells.filter((p) => (max === undefined || p.reduce((n, x) => n + x.n * D.profile(x.mon).lvl, 0) <= max) && (!types || p.every((x) => types.some((t) => is(x.mon, t)))));
  return l.length ? l[g.rd(l.length, 'encounter', l.map((x) => packName(x)))].map((x) => ({ ...x })) : null;
}
/** 10.6.8: one more Minion in a Group of them, for parties of 4 Heroes. No printed Group has two kinds of Minion. */
export const swarm = (s: State, m: string, n: number, on: boolean): number => n + (on && s.opts.size === 4 && roleOf(m) === 'Minion' ? 1 : 0);
