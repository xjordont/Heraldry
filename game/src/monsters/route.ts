// Where a Monster goes (9.5, part F): the shortest legal route, hazards last among equals, the nearest attack or firing position, several movement
// modes, and the way to somebody who cannot be reached yet. Like target.ts it never rolls: tied destinations come back as a list.
import { attacksOf, reachOf } from '../engine/unit.ts';
import { rangeOf } from '../engine/attack.ts';
import { bandsFlat, cellsOf, distHalf, emptyOcc, hardSq, inMelee, level, type Grid, type Occ } from '../engine/geom.ts';
import { moveNo, moverOf, speedOf, type Mode, type MoveOpts } from '../engine/move.ts';
import { anyHas, asks, flag } from '../engine/query.ts';
import { pathTo, reach, shortJump, straightRuns, verifyPath, type Mover, type Reach } from '../engine/path.ts';
import { G2, engages, occ, pastNo, unseen, view } from '../engine/space.ts';
import type { Half, PathStep, Sq, State, Uid, Unit } from '../engine/types.ts';
import { foe, from, senses, sees } from './sight.ts';
import { multiOf } from './strike.ts';

/** One way to move: as far as this activation allows. */
export interface Go {
  mode: Mode; path: PathStep[]; end: Sq; z: number;
  /** Movement that the path costs, and what remains to the destination after it, in half inches. */
  cost: Half; left: Half;
  /** Hazards and Terrain Checks on it (path.ts, `Reach.risk`). */
  risk: number;
  /** It was cut short because the Monster becomes Engaged there (7673). */
  met?: boolean;
  /** Toward whom it leads, when several were tied. */
  to?: Uid;
}
export type Test = (sq: Sq, z: number) => boolean;
interface Field { mode: Mode; m: Mover; r: Reach }
/** The whole battlefield, as a limit for a field of distances. */
const FAR: Half = 2000;
const MODES: Mode[] = ['walk', 'fly', 'swim', 'burrow'];

/** What one Monster can do about moving, worked out once for each question. */
export interface Nav {
  s: State; u: Unit; g: Grid; o: Occ;
  /** Movement modes with the movement available, walking first. Empty when the Monster cannot move, or has moved already. */
  modes: { mode: Mode; m: Mover; max: Half; /** The same without going around zones to avoid, for when no other way leads there (R-128). */ open?: Mover }[];
  fields: Map<string, Reach>;
  shut?: Sq[];
}
export interface NavOpts { still?: boolean; modes?: Mode[]; max?: Half; /** `max` is a distance that the rule prints, whatever their Speed. */ far?: boolean; careful?: boolean; /** Whose movement it is, for mods that ask: the same facts as when it is made. */ of?: Pick<MoveOpts, 'act' | 'granted' | 'by' | 'ability'> }
export function nav(s: State, u: Unit, q: NavOpts = {}): Nav {
  const n: Nav = { s, u, g: G2(s), o: occ(s), modes: [], fields: new Map() };
  if (q.still) return n;
  for (const mode of q.modes ?? MODES) if (!moveNo(s, u, mode, q.of)) {
    const max = mode === 'shift' || (q.far && q.max !== undefined && speedOf(s, u, mode) > 0) ? q.max ?? speedOf(s, u, mode) : Math.min(q.max ?? 9999, speedOf(s, u, mode));
    const o = { ...q.of, ...(q.careful ? { careful: true } : {}), ...(mode === 'shift' ? { speed: max } : {}) }, no = anyHas(s, 'barred');
    if (max > 0) n.modes.push({ mode, m: moverOf(s, u, mode, no ? { ...o, wary: true } : o), max, ...(no ? { open: moverOf(s, u, mode, o) } : {}) });
  }
  return n;
}
/** Squares in which the Monster would become Engaged with an enemy whom it sees. */
function shutOf(n: Nav): Sq[] {
  if (n.shut) return n.shut;
  const { s, u, g } = n, out = new Set<Sq>();
  for (const x of s.units) if (x.hp > 0 && foe(s, u, x) && sees(s, u, x)) for (const c of ring(g, x, 1)) if (inMelee(g, c, 1, g.elev[c], x.sq, x.sz, x.z, 1)) out.add(c);
  return (n.shut = [...out]);
}
/** Squares within `r` bands of somebody's space, their own included. */
function ring(g: Grid, x: Unit, r: number, sz: Unit['sz'] = 1): Sq[] {
  const { w, h } = g, side = sz < 2 ? 1 : sz, own = x.sz < 2 ? 1 : x.sz, x0 = x.sq % w, y0 = (x.sq / w) | 0, out: Sq[] = [];
  for (let y = Math.max(0, y0 - r - side + 1); y <= Math.min(h - side, y0 + own - 1 + r); y++) for (let q = Math.max(0, x0 - r - side + 1); q <= Math.min(w - side, x0 + own - 1 + r); q++) out.push(y * w + q);
  return out;
}
const keyOf = (k: Nav['modes'][0], max: Half, x: { free?: boolean; calm?: boolean }): string => `${k.mode}|${max}|${x.free ? 1 : 0}|${x.calm ? 1 : 0}`;
/** Distances from the Monster by one mode. `free` leaves everyone else out, and `calm` avoids becoming Engaged. */
function field(n: Nav, k: Nav['modes'][0], max: Half, x: { free?: boolean; calm?: boolean } = {}): Field {
  const key = keyOf(k, max, x), m = x.calm ? { ...k.m, shut: [...(k.m.shut ?? []), ...shutOf(n)] } : k.m;
  let r = n.fields.get(key);
  if (!r) n.fields.set(key, (r = reach(n.g, x.free ? emptyOcc(n.g.w, n.g.h) : n.o, m, max)));
  return { mode: k.mode, m, r };
}

/* ------------------------------------------------------ positions to act from */

/** The melee distance of the Monster's melee attacks, or of one of them (0: it has none). */
export function meleeBands(s: State, u: Unit, nat?: string): number { let r = 0; for (const a of attacksOf(s, u)) if (a.how === 'melee' && (!nat || a.nat === nat)) r = Math.max(r, reachOf(s, u, a.p)); return r; }
/**
 * The melee distances at which a movement toward an enemy may end, the best first: from the first of them every melee attack that the Monster is about to
 * make can reach, and from each later one fewer (RC532 7789). A Monster without a Multi-Attack makes one attack, so that their longest melee distance will do. They need not be Engaged there.
 */
export function closeIn(s: State, u: Unit, nat?: string): number[] {
  const far = meleeBands(s, u, nat);
  if (far <= 1 || nat) return far ? [far] : [];
  const l = [...new Set((multiOf(s, u)?.seq ?? []).map((n) => meleeBands(s, u, n)).filter((r) => r > 0))].sort((a, b) => a - b);
  return l.length ? l : [far];
}
/** The farthest range of the Monster's ranged attacks, or of one of them, in half inches (0: it has none). */
export function shotRange(s: State, u: Unit, nat?: string, add?: Half): Half { let r = 0; for (const a of attacksOf(s, u)) if (a.how !== 'melee' && (!nat || a.nat === nat)) r = Math.max(r, add ?? rangeOf(s, u, a.p)); return r; }
/** From here, `x` is within `r` square bands (1477). */
export const nearTo = (n: Nav, x: Unit, r: number): Test => (sq, z) => bandsFlat(n.g.w, sq, n.u.sz, x.sq, x.sz) <= r && inMelee(n.g, sq, n.u.sz, z, x.sq, x.sz, x.z, r);
/** From here, `x` can be shot at: range and LOS (7642, 7711). */
export const shotAt = (n: Nav, x: Unit, r: Half): Test => {
  if (r <= 0) return () => false;
  return (sq, z) => distHalf(n.g.w, sq, n.u.sz, x.sq, x.sz) <= r && from(n.u, sq, z, () => (senses(n.s, n.u, x) ? !pastNo(n.s, n.u, x) : !unseen(n.s, n.u, x)) && view(n.s, n.u, x, r, true).ok);
};
export const within = (n: Nav, sq: Sq, sz: Unit['sz'], r: Half): Test => (q) => distHalf(n.g.w, q, n.u.sz, sq, sz) <= r;

/* ------------------------------------------------------------------ routes */

const zAt = (n: Nav, sq: Sq): number => (sq === n.u.sq ? n.u.z : level(n.g, sq, n.u.sz));
export const stay = (n: Nav): Go => ({ mode: 'walk', path: [], end: n.u.sq, z: n.u.z, cost: 0, left: 0, risk: 0 });
interface Hit { f: Field; sq: Sq; cost: Half; risk: number }
/** The cheapest squares of a field that pass the test, those with the least risk among equals. */
function nearest(n: Nav, f: Field, test: Test): Hit[] {
  let best = 32767, risk = 255, out: Hit[] = [];
  for (const sq of f.r.order) {
    const c = f.r.cost[sq];
    if (c > best) break;
    if (c < 0 || (c === best && f.r.risk[sq] > risk) || !test(sq, zAt(n, sq))) continue;
    if (c < best || f.r.risk[sq] < risk) out = [];
    best = c; risk = f.r.risk[sq]; out.push({ f, sq, cost: c, risk });
  }
  return out;
}
/** The nearest squares that pass the test, within `max` or on the whole battlefield. The search goes no farther than the first of them. */
function seek(n: Nav, k: Nav['modes'][0], test: Test, x: { free?: boolean; calm?: boolean; max?: Half } = {}): Hit[] {
  const m = x.calm ? { ...k.m, shut: [...(k.m.shut ?? []), ...shutOf(n)] } : k.m, ok = new Set<Sq>();
  const r = reach(n.g, x.free ? emptyOcc(n.g.w, n.g.h) : n.o, m, x.max ?? FAR, (q) => { const y = q !== n.u.sq && test(q, zAt(n, q)); if (y) ok.add(q); return y; }), f: Field = { mode: k.mode, m, r };
  // Allowances that are spent on the way take the slower search, which looks at everything.
  const all = m.waive > 0 || m.waiveAny > 0;
  let best = 32767, risk = 255, out: Hit[] = [];
  for (const sq of r.order) {
    const c = r.cost[sq];
    if (c > best) break;
    if (!(ok.has(sq) || (all && sq !== n.u.sq && test(sq, zAt(n, sq)))) || (c === best && r.risk[sq] > risk)) continue;
    if (c < best || r.risk[sq] < risk) out = [];
    best = c; risk = r.risk[sq]; out.push({ f, sq, cost: c, risk });
  }
  // A search that found nothing has seen everything within its limit, and serves the next question.
  if (!out.length && x.max !== undefined) n.fields.set(keyOf(k, x.max, x), r);
  return out;
}
/** One entry for each end square, walking first. Two routes to one square count as one option. */
function distinct(l: Go[]): Go[] { const seen = new Set<Sq>(); return l.filter((x) => !seen.has(x.end) && seen.add(x.end)); }
/** Among equally close options, the shortest route, and then the safest (7698, 7701). */
function pickBest(l: Go[]): Go[] {
  if (l.length < 2) return l;
  const left = Math.min(...l.map((x) => x.left)), a = l.filter((x) => x.left === left), cost = Math.min(...a.map((x) => x.cost)), b = a.filter((x) => x.cost === cost), risk = Math.min(...b.map((x) => x.risk));
  return distinct(b.filter((x) => x.risk === risk));
}
/**
 * The nearest positions that pass a test and can be reached in this activation. Staying put is an option. `calm` avoids becoming Engaged on the way.
 */
export function toReach(n: Nav, test: Test, calm = false): Go[] {
  if (test(n.u.sq, n.u.z)) return [stay(n)];
  const l: Go[] = [];
  for (const k of n.modes) {
    // Another mode is worth a look only as far as the way that is known already.
    const max = l.length ? Math.min(k.max, l[l.length - 1].cost) : k.max;
    for (const x of n.fields.has(keyOf(k, k.max, { calm })) ? nearest(n, field(n, k, k.max, { calm }), test) : seek(n, k, test, { calm, max })) l.push({ mode: k.mode, path: pathTo(x.f.r, x.sq)!, end: x.sq, z: zAt(n, x.sq), cost: x.cost, left: 0, risk: x.risk });
  }
  return pickBest(l);
}
/** The part of a long route that this activation allows. */
function part(n: Nav, k: Nav['modes'][0], f: Field, sq: Sq, calm = false): Go[] {
  const { g, o, u } = n, way = pathTo(f.r, sq)!;
  let v = verifyPath(g, o, f.m, way, k.max), i = v.ok ? way.length : Math.min(v.at, way.length - 1);
  const paid = i;
  for (; i > 0 && !v.ok; i--) if ((v = verifyPath(g, o, f.m, way.slice(0, i), k.max)).ok) break;
  const path = way.slice(0, i); let end = i ? path[i - 1][0] : u.sq, cost = i ? v.cost : 0, z = i ? v.z : u.z;
  // What is left of the movement pays for a part of the next Jump.
  const j = i === paid && i < way.length ? shortJump(g, o, f.m, end, way[i], k.max - cost) : null;
  if (j?.cost) { path.push(j.step); end = j.step[0]; cost += j.cost; z = j.z; }
  // R-168: whoever may cling to a wall climbs as far up it as the movement allows.
  if (f.m.crawls && i === paid && i < way.length && way[i][1] === 'c') while (cost + 2 <= k.max && verifyPath(g, o, f.m, [...path, [end, 'c']], k.max).ok) { path.push([end, 'c']); cost += 2; z++; }
  const go: Go = { mode: k.mode, path, end, z, cost, left: f.r.cost[sq] - cost, risk: path.length ? f.r.risk[end] : 0 };
  return i < paid || j?.met ? around(n, k, f, sq, calm, go) : [go];
}
/**
 * The movement runs out in a space through which the Monster may only pass, such as that of an ally. They go around it (7707): to where this activation
 * can end with the shortest route still ahead, if that is nearer than the last place to stop on the straight way.
 */
function around(n: Nav, k: Nav['modes'][0], f: Field, sq: Sq, calm: boolean, go: Go): Go[] {
  const { g, o, u } = n, near = field(n, k, k.max, { calm }).r, m: Mover = { ...f.m, tethers: [], waive: 0, waiveAny: 0 }, z = (q: Sq): number => level(g, q, u.sz);
  const back = reach(g, o, { ...m, sq, z: z(sq) }, f.r.cost[sq]), hard = (q: Sq): boolean => k.mode !== 'fly' && cellsOf(g.w, q, u.sz).some((c) => hardSq(g, c, m)), slow = hard(sq);
  /** The way back costs as much as the way there, except for Difficult Terrain at its two ends: whoever enters it pays. */
  const ahead = (q: Sq): Half => {
    if (!slow && !hard(q)) return back.cost[q];
    // The same steps, the other way around.
    const l = pathTo(back, q)!, v = verifyPath(g, o, { ...m, sq: q, z: z(q) }, l.map((x, i): PathStep => [i ? l[i - 1][0] : sq, x[1]]).reverse(), FAR);
    return v.ok ? v.cost : 32767;
  };
  let best = go.left, at: Sq[] = [];
  for (const q of near.order) {
    if (q === u.sq || back.cost[q] < 0 || back.cost[q] - 3 > best) continue;
    const d = ahead(q);
    if (d > best || (d === best && (!at.length || near.cost[q] > near.cost[at[0]] || (near.cost[q] === near.cost[at[0]] && near.risk[q] > near.risk[at[0]])))) continue;
    if (d < best || near.cost[q] < near.cost[at[0]] || near.risk[q] < near.risk[at[0]]) at = [];
    best = d; at.push(q);
  }
  return at.length ? at.map((q) => ({ mode: k.mode, path: pathTo(near, q)!, end: q, z: zAt(n, q), cost: near.cost[q], left: best, risk: near.risk[q] })) : [go];
}
/** As far as this activation allows along the shortest legal route to the nearest position that passes the test, wherever it is (7707), or null without such a route. */
export function toward(n: Nav, test: Test, calm = false): Go[] | null {
  if (test(n.u.sq, n.u.z)) return [stay(n)];
  const l: Go[] = [];
  for (const k of n.modes) for (const x of seek(n, k, test, { calm })) l.push(...part(n, k, x.f, x.sq, calm));
  if (!l.length && n.modes.some((k) => k.open)) return toward({ ...n, fields: new Map(), modes: n.modes.map((k) => ({ mode: k.mode, m: k.open ?? k.m, max: k.max })) }, test, calm);
  return l.length ? pickBest(l) : null;
}
/**
 * When other combatants hold every position from which the target could be attacked: the place from which the route over open terrain would be the
 * shortest, among all that the Monster can get to (7707). Null when terrain alone keeps it away.
 */
export function crowd(n: Nav, test: Test): Go[] | null {
  const l: Go[] = [];
  for (const k of n.modes) {
    const goal = seek(n, k, test, { free: true })[0];
    if (!goal) continue;
    const back = reach(n.g, emptyOcc(n.g.w, n.g.h), { ...k.m, sq: goal.sq, z: level(n.g, goal.sq, n.u.sz), tethers: [] }, FAR, (q) => q === n.u.sq), f = field(n, k, FAR);
    let best = back.cost[n.u.sq] < 0 ? 32767 : back.cost[n.u.sq], at: Hit[] = [{ f, sq: n.u.sq, cost: 0, risk: 0 }];
    for (const sq of f.r.order) {
      const d = back.cost[sq], c = f.r.cost[sq];
      if (d < 0 || c < 0 || d > best || (d === best && (at.length === 0 || c > at[0].cost))) continue;
      if (d < best || c < at[0].cost || f.r.risk[sq] < at[0].risk) at = [];
      else if (f.r.risk[sq] > at[0].risk) continue;
      best = d; at.push({ f, sq, cost: c, risk: f.r.risk[sq] });
    }
    for (const x of at) for (const p of x.sq === n.u.sq ? [stay(n)] : part(n, k, f, x.sq)) l.push({ ...p, left: p.left + best });
  }
  return l.length ? pickBest(l) : null;
}
/** Toward a place that need not be reachable: the reachable position nearest to one of its squares, and as far as this activation allows (7675). */
export function home(n: Nav, to: Sq[], r: Half = 0): Go[] | null {
  if (!to.length) return null;
  const d = (q: Sq): Half => toNearest(n, q, to), own = d(n.u.sq), l: Go[] = [];
  if (own <= r) return [stay(n)];
  for (const k of n.modes) {
    const f: Field = { mode: k.mode, m: k.m, r: reach(n.g, n.o, k.m, FAR, (q) => d(q) <= r) };
    let best = own, at: Hit[] = [];
    for (const q of f.r.order) {
      const c = f.r.cost[q], e = Math.max(r, d(q));
      if (c < 0 || e > best || (at.length ? e === best && (c > at[0].cost || (c === at[0].cost && f.r.risk[q] > at[0].risk)) : e === best)) continue;
      if (e < best || c < at[0].cost || f.r.risk[q] < at[0].risk) at = [];
      best = e; at.push({ f, sq: q, cost: c, risk: f.r.risk[q] });
    }
    for (const x of at) for (const p of part(n, k, f, x.sq)) if (p.path.length) l.push({ ...p, left: p.left + best });
  }
  return l.length ? pickBest(l) : [stay(n)];
}
/**
 * Straight runs toward somebody (ruling R-03), each step closer: to the first square that passes the test, else as close as one can get. `full`: they go on
 * until the distance is spent or the line is blocked, and any run of 1" or more counts (D-665). */
export function straight(n: Nav, x: Unit, test: Test, full = false): Go[] | null {
  if (!full && test(n.u.sq, n.u.z)) return [stay(n)];
  const l: Go[] = [];
  for (const k of n.modes) if (k.mode === 'walk' || k.mode === 'fly') { for (const r of straightRuns(n.g, n.o, k.m, k.max, { sq: x.sq, sz: x.sz })) {
    let path = r.path, ok = false;
    if (full) ok = test(path[path.length - 1][0], zAt(n, path[path.length - 1][0]));
    else for (let i = 1; i <= path.length && !ok; i++) { const q = path[i - 1][0]; if (test(q, zAt(n, q)) && verifyPath(n.g, n.o, k.m, path.slice(0, i), k.max).ok) { path = path.slice(0, i); ok = true; } }
    const end = path[path.length - 1][0], v = verifyPath(n.g, n.o, k.m, path, k.max);
    l.push({ mode: k.mode, path, end, z: v.z, cost: v.cost, left: ok ? 0 : distHalf(n.g.w, end, n.u.sz, x.sq, x.sz), risk: 0 });
  } }
  return l.length ? pickBest(l) : null;
}
/** Ends a path at the first square where the Monster is Engaged and may stop (7673). */
export function untilMet(n: Nav, go: Go): Go {
  const { s, u, g } = n;
  if (!go.path.length) return go;
  const k = n.modes.find((y) => y.mode === go.mode), es = s.units.filter((x) => x.hp > 0 && foe(s, u, x) && !engages(s, u, x) && !(asks(s, 'noEngage') && flag(s, 'noEngage', x.id)));
  if (!k || !es.length) return go;
  // Most routes pass nobody but the target. Only then is the path looked at step by step.
  const w = g.w, close = (q: Sq): Unit[] => es.filter((x) => bandsFlat(w, q, u.sz, x.sq, x.sz) <= 1);
  let v: ReturnType<typeof verifyPath> | null = null;
  for (let i = 0; i < go.path.length - 1; i++) {
    const q = go.path[i][0], l = close(q);
    if (!l.length || !l.some((x) => inMelee(g, q, u.sz, level(g, q, u.sz), x.sq, x.sz, x.z, 1))) continue;
    v ??= verifyPath(g, n.o, k.m, go.path, k.max);
    const path = go.path.slice(0, i + 1), c = verifyPath(g, n.o, k.m, path, k.max);
    if (!v.steps[i]?.stop || !c.ok) continue;
    return { ...go, path, end: q, z: c.z, cost: c.cost, met: true };
  }
  return go;
}
/** Would the Monster be Engaged there? */
export const engagedAt = (n: Nav, sq: Sq, z: number): Unit[] => n.s.units.filter((x) => x.hp > 0 && foe(n.s, n.u, x) && bandsFlat(n.g.w, sq, n.u.sz, x.sq, x.sz) <= 1 && inMelee(n.g, sq, n.u.sz, z, x.sq, x.sz, x.z, 1));
/** Squares of the battlefield's edge, and of Cover Terrain, for steps that send a Monster there. */
export function places(n: Nav, k: 'edge' | 'cover'): Sq[] {
  const { w, h, type } = n.g, out: Sq[] = [];
  for (let q = 0; q < w * h; q++) if (k === 'cover' ? type[q] === 1 : q % w === 0 || q % w === w - 1 || q < w || q >= w * (h - 1)) out.push(q);
  return out;
}
/** Grid distance from a position to the nearest of some squares. */
export const toNearest = (n: Nav, q: Sq, l: Sq[]): Half => { let m = 999; for (const c of l) m = Math.min(m, distHalf(n.g.w, q, n.u.sz, c, 1)); return m; };
export { cellsOf, distHalf };
