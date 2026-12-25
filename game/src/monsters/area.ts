// Where a Monster places an Area of Effect (7691): the origin in LOS, the most enemies, the fewest allied combatants, then the Primary Target.
// What is still tied comes back as a list. Placements that affect the same combatants, or the same squares when the squares matter, count once.
import { compile } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { areaCells, areaWays, bandsFlat, cellsOf, distHalf, type Placement } from '../engine/geom.ts';
import { cells, G2, losToSq, on, unitsAt, unseen } from '../engine/space.ts';
import { lookCtx, rangeOfSpec, relation, selfOrigin, shapeOf, squareChoices } from '../engine/target.ts';
import { isAlly, isEnemy } from '../engine/unit.ts';
import { T_BLOCKING, type Sel, type Sq, type State, type TargetSpec, type Uid, type Unit } from '../engine/types.ts';
import { valid } from './target.ts';

export interface Spot { sel: Sel; foes: Uid[]; allies: Uid[]; cells: Sq[] }

/** An enemy that counts for a placement: one whom nothing hides from the Monster. */
const known = (s: State, u: Unit): Unit[] => valid(s, u, s.units.filter((x) => on(x) && !x.x?.inert && isEnemy(s, u, x) && !unseen(s, u, x) && !(x.hp <= 0 && s.rules.koIsOut)));

/** The tied best placements of an area. `cellsMatter` keeps apart those that cover other squares: for zones and terrain. Empty when no enemy can be covered. */
export function placements(s: State, u: Unit, t: TargetSpec, c: Ctx, chosen: Sel[] = [], cellsMatter = false): Spot[] {
  const sh = shapeOf(s, t, c);
  if (!sh || !on(u)) return [];
  const g = G2(s), f = t.if ? compile(t.if) : null, e = lookCtx(s, c), foes = known(s, u).filter((x) => relation(s, u, x, t.hits ?? 'any') && (!f || !!f({ ...e, tgt: x.id, it: x.id })));
  if (!foes.length) return [];
  const foe = new Set(foes.map((x) => x.id)), prim = u.mon?.primary ?? -1;
  let best = 0, few = 1e9, out: Spot[] = [];
  const take = (sel: Sel, cs: Sq[]): void => {
    const all = unitsAt(s, cs), hit = all.filter((x) => foe.has(x));
    if (!hit.length || hit.length < best) return;
    const al = all.filter((x) => x === u.id ? !(t.hits === undefined && 'aura' in sh) && t.hits !== 'enemy' && t.hits !== 'other' : isAlly(s, u, s.units[x]));
    if (hit.length > best) { best = hit.length; few = al.length; out = []; } else if (al.length > few) return; else if (al.length < few) { few = al.length; out = []; }
    out.push({ sel, foes: hit, allies: al, cells: cs });
  };
  const self: Placement['self'] = { sq: u.sq, sz: u.sz };
  if ('aura' in sh) take({}, areaCells(g, sh, { at: u.sq, self, z: u.z }));
  else if (selfOrigin(t, sh)) for (const at of cells(s, u)) for (const w of areaWays(g, sh, at, { self, z: u.z })) take({ at, dir: w.place.dir }, w.cells);
  else {
    // Origins that could cover the most come first, so that the rest need no look at all.
    const size = 'burst' in sh ? sh.burst : 'rect' in sh ? Math.max(...sh.rect) : 'cone' in sh ? sh.cone + 1 : (sh as { line: [number, number] }).line[0] + 1;
    const max = rangeOfSpec(s, u, t, c), far = max === 'melee' ? 3 : max, plain = !t.near && !t.if && t.los !== false && t.range !== 'global' && max !== 'melee';
    const all = plain ? null : squareChoices(s, u, t, c, chosen), at: [n: number, q: Sq][] = [];
    const seen = new Set<Sq>();
    for (const x of foes) for (const q of all ?? around(g.w, g.h, x, size)) {
      if (seen.has(q)) continue;
      seen.add(q);
      if (g.type[q] === T_BLOCKING || (far !== null && distHalf(g.w, u.sq, u.sz, q, 1) > far)) continue;
      let n = 0;
      for (const y of foes) if (bandsFlat(g.w, q, 1, y.sq, y.sz) <= size) n++;
      if (n) at.push([n, q]);
    }
    at.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [n, q] of at) {
      if (n < best) break;
      if ('burst' in sh) { const cs = areaCells(g, sh, { at: q }); if (better(s, cs, foe, best) && (!plain || losToSq(s, u, q, far ?? 999))) take({ at: q }, cs); } else {
        if (plain && !losToSq(s, u, q, far ?? 999)) continue;
        for (const w of areaWays(g, sh, q)) take({ at: q, ...(w.place.dir === undefined ? {} : { dir: w.place.dir }), ...(w.place.rot ? { rot: w.place.rot } : {}) }, w.cells);
      }
    }
  }
  const p = out.filter((x) => x.foes.includes(prim));
  if (p.length) out = p;
  const keys = new Set<string>();
  return out.filter((x) => { const k = cellsMatter ? x.cells.join() : [...x.foes, -1, ...x.allies].join(); return !keys.has(k) && keys.add(k); });
}
const better = (s: State, cs: Sq[], foe: Set<Uid>, best: number): boolean => { let n = 0; for (const x of unitsAt(s, cs)) if (foe.has(x)) n++; return n > 0 && n >= best; };
/** Squares within `r` inches of somebody, by square bands. */
function around(w: number, h: number, x: Unit, r: number): Sq[] {
  const cs = cellsOf(w, x.sq, x.sz), a = cs[0], b = cs[cs.length - 1], out: Sq[] = [];
  for (let y = Math.max(0, ((a / w) | 0) - r); y <= Math.min(h - 1, ((b / w) | 0) + r); y++) for (let q = Math.max(0, (a % w) - r); q <= Math.min(w - 1, (b % w) + r); q++) out.push(y * w + q);
  return out;
}
