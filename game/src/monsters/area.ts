// Where a Monster places an Area of Effect (7691): the origin in LOS, the most enemies, the fewest allied combatants, then the Primary Target.
// What is still tied comes back as a list. Placements that affect the same combatants, or the same squares when the squares matter, count once.
import { compile } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { areaCells, areaWays, bandsFlat, cellsOf, distHalf, type Grid, type Placement, type Shape } from '../engine/geom.ts';
import { asks, flag } from '../engine/query.ts';
import { board, cells, distTo, losToSq, on, unitsAt, unseen } from '../engine/space.ts';
import { bound, layNo, lookCtx, rangeOfSpec, relation, selfOrigin, shapeOf, squareChoices } from '../engine/target.ts';
import { isAlly, isEnemy } from '../engine/unit.ts';
import { T_BLOCKING, type Sel, type Sq, type State, type TargetSpec, type Uid, type Unit } from '../engine/types.ts';
import { valid } from './target.ts';

export interface Spot { sel: Sel; foes: Uid[]; allies: Uid[]; cells: Sq[] }

/** An enemy that counts for a placement: one whom nothing hides from the Monster. The Knocked Out are enemies too (461). */
const known = (s: State, u: Unit): Unit[] => valid(s, u, s.units.filter((x) => on(x) && !x.x?.inert && isEnemy(s, u, x) && !unseen(s, u, x) && !(x.hp <= 0 && s.rules.koIsOut)), true);

type Way = ReturnType<typeof areaWays>[number];
/** The areas of one shape from one origin, and for each square those that cover it, once that has been worth finding out. */
interface Laid { l: Way[]; n: number; by?: Map<Sq, number[]> }
/** Areas on one battlefield, by shape and origin. Monsters stay where they are while the player weighs moves, so the same ones are asked for again and again. */
interface Atlas { by: Map<string, Map<number, Laid>>; size: number }
const KNOWN = new WeakMap<Grid, Atlas>();
/** So many squares, listed or indexed, are kept for one battlefield. */
const ROOM = 1_000_000;
function atlas(g: Grid, sh: Shape, o: { self?: Placement['self']; z?: number } = {}): (at: Sq) => Laid {
  let a = KNOWN.get(g);
  if (!a) KNOWN.set(g, (a = { by: new Map(), size: 0 }));
  if (a.size > ROOM) { a.by.clear(); a.size = 0; }
  const all = a, k = `${JSON.stringify(sh)}${o.self ? `|${o.self.sq}.${o.self.sz}.${o.z}` : ''}`, m = a.by.get(k) ?? new Map<number, Laid>();
  a.by.set(k, m);
  return (at) => {
    let x = m.get(at);
    if (!x) { m.set(at, (x = { l: 'burst' in sh ? [{ place: { at }, cells: areaCells(g, sh, { at }) }] : areaWays(g, sh, at, o), n: 0 })); for (const w of x.l) all.size += w.cells.length; }
    return x;
  };
}
/** Of all the ways from one origin, those that cover the most of these combatants, or at least as many squares of theirs as would do. */
function most(x: Laid, on: Sq[][], held: Uint8Array, best: number): Way[] {
  if (x.l.length < 8 || (x.n++ === 0 && !x.by)) return x.l.filter((w) => { let n = 0; for (const q of w.cells) n += held[q]; return n > 0 && n >= best; });
  if (!x.by) { const by = (x.by = new Map<Sq, number[]>()); x.l.forEach((w, i) => { for (const q of w.cells) { const l = by.get(q); if (l) l.push(i); else by.set(q, [i]); } }); }
  const n = new Uint8Array(x.l.length), last = new Uint8Array(x.l.length);
  let top = 1;
  on.forEach((cs, i) => { for (const q of cs) for (const w of x.by!.get(q) ?? []) if (last[w] !== i + 1) { last[w] = i + 1; if (++n[w] > top) top = n[w]; } });
  if (top < best) return [];
  const out: Way[] = [];
  for (let i = 0; i < n.length; i++) if (n[i] === top) out.push(x.l[i]);
  return out;
}

/** The tied best placements of an area. `cellsMatter` keeps apart those that cover other squares: for zones and terrain. Empty when no enemy can be covered. */
export function placements(s: State, u: Unit, t: TargetSpec, c: Ctx, chosen: Sel[] = [], cellsMatter = false): Spot[] {
  const sh = shapeOf(s, t, c);
  if (!sh || !on(u)) return [];
  const g = board(s, c.ent), f = t.if ? compile(t.if) : null, e = lookCtx(s, c), counts = (x: Unit): boolean => 'aura' in sh || !asks(s, 'uncounted') || !flag(s, 'uncounted', u.id, { tgt: x.id, by: x.id }), foes = known(s, u).filter((x) => counts(x) && relation(s, u, x, t.hits ?? 'any') && (!f || !!f({ ...e, tgt: x.id, it: x.id })));
  if (!foes.length) return [];
  if (bound(t) && !('aura' in sh)) {
    // What must lie where nobody stands reaches nobody: it goes as near the Primary Target as it can, or else the nearest enemy.
    const p = u.mon?.primary ?? -1, near = p >= 0 && on(s.units[p]) && counts(s.units[p]) ? [s.units[p]] : foes, all: [d: number, x: Spot][] = [];
    for (const at of squareChoices(s, u, t, c, chosen)) for (const w of areaWays(g, sh, at)) if (layNo(s, u, t, w.cells, c, chosen) === null) all.push([Math.min(...near.map((x) => Math.min(...w.cells.map((q) => distTo(s, x, q))))), { sel: { at, ...(w.place.dir === undefined ? {} : { dir: w.place.dir }), ...(w.place.rot ? { rot: w.place.rot } : {}) }, foes: unitsAt(s, w.cells).filter((x) => foes.some((y) => y.id === x)), allies: [], cells: w.cells }]);
    const m = Math.min(...all.map(([d]) => d));
    return all.filter(([d]) => d === m).map(([, x]) => x);
  }
  const foe = new Set(foes.map((x) => x.id)), prim = u.mon?.primary ?? -1;
  let best = 0, few = 1e9, out: Spot[] = [];
  // Most areas miss everybody: their squares are compared with those of the enemies before anything else.
  const held = new Uint8Array(g.n), of = new Map<number, Sq[]>();
  // An object of several parts counts once, whatever part of it is hit.
  for (const x of foes) { const k = x.x?.obj === undefined ? x.id : -1 - Number(x.x.obj), l = of.get(k) ?? []; for (const q of cells(s, x)) { l.push(q); held[q] = 1; } of.set(k, l); }
  const theirs = [...of.values()];
  const take = (sel: Sel, cs: Sq[]): void => {
    const all = unitsAt(s, cs), hit = all.filter((x) => foe.has(x));
    if (!hit.length || hit.length < best) return;
    const al = all.filter((x) => x === u.id ? !(t.hits === undefined && 'aura' in sh) && t.hits !== 'enemy' && t.hits !== 'other' : isAlly(s, u, s.units[x]));
    if (hit.length > best) { best = hit.length; few = al.length; out = []; } else if (al.length > few) return; else if (al.length < few) { few = al.length; out = []; }
    out.push({ sel, foes: hit, allies: al, cells: cs });
  };
  const self: Placement['self'] = { sq: u.sq, sz: u.sz };
  if ('aura' in sh) take({}, areaCells(g, sh, { at: u.sq, self, z: u.z }));
  else if (selfOrigin(t, sh)) { const far = sizeOf(sh), ways = atlas(g, sh, { self, z: u.z }); for (const at of cells(s, u)) if (foes.some((y) => bandsFlat(g.w, at, 1, y.sq, y.sz) <= far)) for (const w of most(ways(at), theirs, held, best)) take({ at, dir: w.place.dir }, w.cells); }
  else {
    // Origins that could cover the most come first, so that the rest need no look at all.
    const size = sizeOf(sh), ways = atlas(g, sh);
    const max = rangeOfSpec(s, u, t, c), far = max === 'melee' ? 3 : max, plain = !t.near && !t.if && t.los !== false && t.range !== 'global' && max !== 'melee' && !asks(s, 'noPast');
    const all = plain ? null : squareChoices(s, u, t, c, chosen), at: [n: number, q: Sq][] = [];
    const seen = new Set<Sq>();
    for (const x of foes) for (const q of all ?? around(g.w, g.h, x, size)) {
      if (seen.has(q)) continue;
      seen.add(q);
      if (g.type[q] === T_BLOCKING || g.shut?.has(q) || (far !== null && distHalf(g.w, u.sq, u.sz, q, 1) > far)) continue;
      let n = 0;
      for (const y of foes) if (bandsFlat(g.w, q, 1, y.sq, y.sz) <= size) n++;
      if (n) at.push([n, q]);
    }
    at.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [n, q] of at) {
      if (n < best) break;
      if ('burst' in sh) { const [w] = most(ways(q), theirs, held, best), cs = w?.cells; if (cs && better(s, cs, foe, best) && (!plain || losToSq(s, u, q, far ?? 999, c.ent))) take({ at: q }, cs); } else {
        if (plain && !losToSq(s, u, q, far ?? 999, c.ent)) continue;
        for (const w of most(ways(q), theirs, held, best)) take({ at: q, ...(w.place.dir === undefined ? {} : { dir: w.place.dir }), ...(w.place.rot ? { rot: w.place.rot } : {}) }, w.cells);
      }
    }
  }
  const p = out.filter((x) => x.foes.includes(prim));
  if (p.length) out = p;
  const keys = new Set<string>();
  return out.filter((x) => { const k = cellsMatter ? x.cells.join() : [...x.foes, -1, ...x.allies].join(); return !keys.has(k) && keys.add(k); });
}
/** No square of the area lies farther from its origin than this, in squares. */
const sizeOf = (sh: Shape): number => ('burst' in sh ? sh.burst : 'rect' in sh ? Math.max(...sh.rect) : 'cone' in sh ? Math.ceil(Math.hypot(sh.cone, sh.cone / 2)) : 'line' in sh ? Math.ceil(Math.hypot(sh.line[0], sh.line[1] / 2)) : 99);
const better = (s: State, cs: Sq[], foe: Set<Uid>, best: number): boolean => { let n = 0; for (const x of unitsAt(s, cs)) if (foe.has(x)) n++; return n > 0 && n >= best; };
/** Squares within `r` inches of somebody, by square bands. */
function around(w: number, h: number, x: Unit, r: number): Sq[] {
  const cs = cellsOf(w, x.sq, x.sz), a = cs[0], b = cs[cs.length - 1], out: Sq[] = [];
  for (let y = Math.max(0, ((a / w) | 0) - r); y <= Math.min(h - 1, ((b / w) | 0) + r); y++) for (let q = Math.max(0, (a % w) - r); q <= Math.min(w - 1, (b % w) + r); q++) out.push(y * w + q);
  return out;
}
