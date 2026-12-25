// What the map may point out beside the choices: the way out, how far an attack reaches, both edges at the start, and where a path does harm.
// It only shows. What is legal is the engine's affair.
import { rangeOf } from '../engine/attack.ts';
import { bandsFlat, distHalf } from '../engine/geom.ts';
import { attackWays } from '../engine/legal.ts';
import { EXITS } from '../engine/move.ts';
import { holds } from '../engine/odds.ts';
import { hooks } from '../engine/query.ts';
import { C } from '../engine/content.ts';
import { on } from '../engine/space.ts';
import { profile, reachOf } from '../engine/unit.ts';
import { SCN } from '../scenarios/index.ts';
import { TAG, type Half, type Sq, type State, type Uid } from '../engine/types.ts';
import type { PathInfo } from '../engine/api.ts';

const inches = (half: Half): string => `${half % 2 ? (half / 2).toFixed(1) : half / 2}"`;
export interface Cells { cells: Sq[]; label?: string }
/** The way out, once somebody would want it: the Hero carries a prize, or nothing is left to fetch. */
export function exits(s: State, id: Uid): Cells[] {
  const u = s.units[id];
  if (!u || u.at !== 'in' || u.hp <= 0) return [];
  const goal = u.carry.some((i) => s.objs[i]?.x?.primary || s.objs[i]?.cv), last = s.round >= (SCN.scenarios.get(s.opts.scenario)?.rounds ?? 99) - 1;
  if (!goal && !last) return [];
  const x = EXITS.of(s, u);
  return x?.cells.length ? [{ cells: x.cells, label: 'The way out' }] : [];
}
/** Rules that may keep them from falling to 0 HP this time, by name (the Pauper's, 16800). */
export function keeps(s: State, id: Uid): string[] {
  const u = s.units[id];
  if (!u || holds(s, u, null, -1).p <= 0) return [];
  return [...new Set(hooks(s, 'zeroBefore').filter((x) => x.en.u === id && JSON.stringify(x.t.spec.do).includes('"op":"survive"')).map((x) => C.name(x.en.r.ent) || x.en.r.name || '').filter(Boolean))];
}
/** Every square that this attack could reach from where the combatant stands. */
export function range(s: State, id: Uid, button: string): Cells | null {
  const u = s.units[id], y = u && attackWays(s, u).find((x) => x.id === button);
  if (!y || !on(u)) return null;
  const p = profile(s, u, y.d.w, y.d.nat, y.d.how), w = s.map.w, far = p.melee ? reachOf(s, u, p) : rangeOf(s, u, p), cells: Sq[] = [];
  for (let q = 0; q < w * s.map.h; q++) if ((p.melee ? bandsFlat(w, u.sq, u.sz, q, 1) : distHalf(w, u.sq, u.sz, q, 1)) <= far) cells.push(q);
  return { cells, label: p.melee ? (far > 1 ? `Reach ${far}` : 'Melee') : inches(far) };
}
/** Where both parties start, while Heroes are being placed. */
export function zones(s: State): { yours?: Sq[]; rival?: Sq[] } | null {
  const z = s.scen.zone as string[] | undefined;
  if (!z || s.phase !== 'setup') return null;
  const of = (i: number): Sq[] | undefined => s.map.zones[String(z[i])];
  return { yours: of(0), rival: s.parties[1] ? of(1) : undefined };
}
/** Steps of a path that carry a risk, by their place on it, counted from the start as 0: leaving an enemy's reach, waking a Group, and ground that harms. */
export function risky(s: State, id: Uid, p: Pick<PathInfo, 'path' | 'provokes' | 'wakes'>): number[] {
  const u = s.units[id], w = s.map.w, way = [u.sq, ...p.path.map((x) => x[0])], out = new Set<number>();
  for (const f of p.provokes) { const e = s.units[f], d = way.map((q) => bandsFlat(w, q, u.sz, e.sq, e.sz)), r = Math.max(1, d[0]); let i = d.findIndex((x, k) => k > 0 && x > r); if (i < 0) i = d.findIndex((x, k) => k > 0 && d[k - 1] <= 1 && x > 1); if (i > 0) out.add(i); }
  for (const g of p.wakes) { const l = s.units.filter((x) => x.group === g && x.at === 'in'), d = way.map((q) => Math.min(...l.map((x) => distHalf(w, q, u.sz, x.sq, x.sz)))), i = d.findIndex((x, k) => k > 0 && x <= 12); out.add(i > 0 ? i : way.length - 1); }
  way.forEach((q, i) => { if (i && s.map.tags[q] & TAG.dangerous) out.add(i); });
  return [...out].sort((a, b) => a - b);
}
