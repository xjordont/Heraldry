// Choices of anyone without a player outside the script: targets, squares, areas, options, and movement that a rule grants (7653, 7788, and 7789).
import { distHalf } from '../engine/geom.ts';
import { AUTO_PATH, moverOf } from '../engine/move.ts';
import { clipPath, pathTo, reach } from '../engine/path.ts';
import { sqName } from '../engine/ops.ts';
import { bodyOf } from '../engine/place.ts';
import { G2, occFor } from '../engine/space.ts';
import { AUTO } from '../engine/target.ts';
import { isEnemy } from '../engine/unit.ts';
import type { Choice, PathStep, Sel, Sq, Uid } from '../engine/types.ts';
import { selections } from './plan.ts';
import { anyOf, choose, settle, valid } from './target.ts';

/** Enemies whom a rule lets them choose come first; then the normal priorities, one after the other. */
AUTO.units = (g, u, list, n, why) => {
  const s = g.s, out: Uid[] = [];
  let l = list.map((x) => s.units[x]);
  const ok = valid(s, u, l.filter((x) => isEnemy(s, u, x))), rest = l.filter((x) => !isEnemy(s, u, x));
  if (ok.length + rest.length) l = [...ok, ...rest];
  // What is no combatant is chosen only when nothing else was offered (15883).
  if (l.some((x) => !x.still)) l = l.filter((x) => !x.still);
  while (out.length < n && l.length) { const t = settle(g, choose(s, u, l).tied, why); out.push(t); l = l.filter((x) => x.id !== t); }
  return out;
};
AUTO.square = (g, _u, list, why) => (list.length ? list[anyOf(g, list.length, why, (i) => sqName(g.s.map.w, list[i]))] : -1);
/** An option that names a combatant is first a choice of target, and then one among equals. */
AUTO.option = (g, u, opts, why) => {
  let l: Choice[] = opts;
  if (opts.every((o) => o.u !== undefined && o.u >= 0)) { const t = AUTO.units(g, u, [...new Set(opts.map((o) => o.u!))], 1, why)[0]; l = opts.filter((o) => o.u === t); }
  return l[g.rd(l.length, why, l.map((o) => o.label))].id;
};
AUTO.sel = (g, u, specs, c, why) => {
  const l: Sel[][] = selections(g.s, u, specs, c);
  return l.length ? l[anyOf(g, l.length, why)] : null;
};
/** Movement granted by a rule: as close to somebody as it allows, as far away as it allows, or to any legal square. The shortest of equal routes. */
AUTO_PATH.pick = (g, u, a): PathStep[] => {
  const s = g.s, m = moverOf(s, u, a.mode, { ...a, granted: 1, speed: a.d }), G = G2(s), o = occFor(s, u), r = reach(G, o, m, a.d), t = a.toward ?? a.away ?? -1, x = t < 0 ? undefined : bodyOf(s, t);
  const d = (q: Sq): number => (x ? distHalf(G.w, q, u.sz, x.sq, x.sz) * (a.toward !== undefined && a.toward >= 0 ? 1 : -1) : 0);
  let best = x ? d(u.sq) : 1, cost = 0, at: Sq[] = [];
  for (const q of r.order) {
    const c = r.cost[q], e = d(q);
    if (c <= 0 || c > a.d || q === u.sq) continue;
    if (!x) { at.push(q); continue; }
    if (e > best || (e === best && (!at.length || c > cost))) continue;
    if (e < best || c < cost) at = [];
    best = e; cost = c; at.push(q);
  }
  if (!at.length) return [];
  const q = at[anyOf(g, at.length, `${u.name}: where to move`, (i) => sqName(G.w, at[i]))];
  return clipPath(G, o, m, pathTo(r, q)!, a.d);
};
