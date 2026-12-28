// Where a marker may stand: the printed distances of the board (10.4), and the terms of Secondary Objectives and Weather (10.2, 10.3).
import { distHalf, distSq, emptyOcc, canPlace, markerBlocks } from '../engine/geom.ts';
import { G2, objCells } from '../engine/space.ts';
import { TAG, type SizeCode, type Sq, type State, type TagName } from '../engine/types.ts';
import { flood, failures, foot, type Constraint } from '../setup/terrain.ts';
import { T } from './data.ts';
import type { SpotSpec } from './types.ts';

const TYPES: Record<string, number> = { open: 0, cover: 1, impassable: 2, blocking: 3 };
/** Squares of a kind of terrain: a type, a tag, what a feature is called in the layout ('tree', 'ruin', 'doorway'), or a zone. */
export function kindCells(s: State, kind: string): Sq[] {
  if (kind.includes(' ')) return [...new Set(kind.split(' ').flatMap((k) => kindCells(s, k)))];
  const m = s.map, g = G2(s), out: Sq[] = [];
  if (kind in TYPES) { g.type.forEach((t, q) => { if (t === TYPES[kind]) out.push(q); }); return out; }
  if (kind in TAG) { const b = TAG[kind as TagName]; g.tags.forEach((t, q) => { if (t & b) out.push(q); }); return out; }
  if (m.zones[kind]) return m.zones[kind];
  for (const f of m.features) if (f.sem?.includes(kind) || f.art === kind || f.id === kind) out.push(...f.cells);
  return out;
}
export const featuresOf = (s: State, kind: string): { id: string; name: string; cells: Sq[] }[] => s.map.features.filter((f) => (f.sem?.includes(kind) || f.art === kind) && f.cells.length > 0);
/** Squares that a distance is measured to. */
export function placesOf(s: State, what: string, but = -1): Sq[] {
  const { w, h } = s.map, on = (f: (o: State['objs'][number]) => boolean): Sq[] => s.objs.filter((o) => o.id !== but && !o.gone && o.held < 0 && o.sq >= 0 && f(o)).flatMap(objCells);
  switch (what) {
    case 'centre': { const x = w >> 1, y = h >> 1; return [(y - 1) * w + x - 1, (y - 1) * w + x, y * w + x - 1, y * w + x]; }
    case 'primary': return [...on((o) => !!o.x?.primary), ...s.units.filter((u) => u.at === 'in' && u.x?.primaryTarget).map((u) => u.sq)];
    case 'zone': return [...new Set(((s.scen.zones ?? []) as string[]).flatMap((z) => s.map.zones[z] ?? []))];
    case 'monsters': return s.units.filter((u) => u.at === 'in' && u.kind === 'monster').map((u) => u.sq);
    case 'heroes': return s.units.filter((u) => u.at === 'in' && u.kind === 'hero').map((u) => u.sq);
    case 'markers': return on((o) => !!o.x?.sec || !!o.x?.wea);
    case 'chests': return on((o) => o.kind === 'chest');
    case 'objects': return on(() => true);
    default: { const o = on((x) => x.key === what || x.kind === what); return o.length ? o : s.map.marks[what] ?? kindCells(s, what); }
  }
}
const walked = new WeakMap<object, Uint8Array>();
/** Squares that a combatant could walk, climb, or jump to from a deployment zone. */
export function walkable(s: State): Uint8Array {
  let x = walked.get(s.map);
  if (!x) { const z = Object.entries(s.map.zones).filter(([k]) => k === 'A' || k === 'B' || k === 's').flatMap(([, c]) => c); walked.set(s.map, (x = flood(s.map, z.length ? z : [0], 1, { climb: true, jump: 2, doors: true }))); }
  return x;
}
/** The square by which a party has designated something for its Secondary Objective (`of`), or -1. */
export const named = (s: State, key: string): Sq => (s.scen.$named as Record<string, Sq> | undefined)?.[key] ?? -1;
type Held = Record<string, Record<string, Sq[]>>;
/** While the markers of Secondary Objectives are being chosen, one of several squares stands on the board as its first square only. These are all the squares that those will cover. */
export const held = (s: State): Sq[] => (s.scen.$held ? Object.values(s.scen.$held as Held).flatMap((x) => Object.values(x).flat()) : []);
/** The squares that a marker here will cover. */
export const covered = (s: State, c: SpotSpec, q: Sq): Sq[] => c.lays?.(s).get(q) ?? c.covers?.(s, q) ?? foot(s.map.w, s.map.h, q, c.size ?? 1) ?? [q];
/** Every square on which a marker stands, or will. */
export const occupied = (s: State): Set<Sq> => new Set([...held(s), ...placesOf(s, 'objects')]);
/** `solid`: what of it nobody will be able to cross. */
export function keep(s: State, id: string, key: string, l: Sq[], solid: Sq[] = []): void {
  ((s.scen.$held ??= {}) as Held)[id] = { ...(s.scen.$held as Held)[id], [key]: l };
  if (solid.length) s.scen.$shut = [...((s.scen.$shut ?? []) as Sq[]), ...solid];
}
/** Whether these squares, once nobody can cross them, would cut a part of the ground about them off from the rest, or something that stands there. What the markers before it will close counts as closed. */
export function parts(s: State, shut: readonly Sq[]): boolean {
  if (!shut.length) return false;
  const { w, h } = s.map, g = G2(s), own = new Set(shut), closed = new Set((s.scen.$shut ?? []) as Sq[]), things = s.objs.filter(markerBlocks).map(objCells).filter((l) => !l.some((q) => own.has(q)));
  for (const l of things) for (const q of l) closed.add(q);
  const free = (q: Sq): boolean => g.type[q] <= 1 && !closed.has(q) && !own.has(q), next = (q: Sq): Sq[] => { const x = q % w, y = (q / w) | 0; return [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1].filter((c) => c >= 0 && free(c)); };
  const ring = new Set(shut.flatMap((q) => near4(w, h, q))), rest = new Set(shut.flatMap(next)), beside = things.filter((l) => l.some((q) => near4(w, h, q).some((c) => own.has(c))));
  const walk = (ok: (q: Sq) => boolean): Set<Sq> => { const todo = [...rest].slice(0, 1), seen = new Set(todo); for (let q = todo.pop(); q !== undefined; q = todo.pop()) for (const c of next(q)) if (!seen.has(c) && ok(c)) { seen.add(c); todo.push(c); } return seen; };
  const whole = (seen: Set<Sq>): boolean => [...rest].every((q) => seen.has(q)) && beside.every((l) => l.some((q) => near4(w, h, q).some((c) => seen.has(c))));
  // Most often the way round it is short.
  return (!whole(walk((q) => ring.has(q))) && !whole(walk(() => true))) || strands(s, own, closed);
}
/** Whether they would lie where one lands who jumps from ledge to ledge, and so cut off a bank that can be reached only in that way. */
const strands = (s: State, own: ReadonlySet<Sq>, closed: ReadonlySet<Sq>): boolean => cuts(s, own, closed, 3) || cuts(s, own, closed, 2);
/** The same for one who can Jump so many squares straight on: 3 cost 6" of a Move and 2 cost 4" (1411), and many Heroes have a Speed of 5" or less. */
function cuts(s: State, own: ReadonlySet<Sq>, closed: ReadonlySet<Sq>, far: 2 | 3): boolean {
  const { w, h } = s.map, { ok, steps, jumps } = waysOver(s, closed, far);
  // Only what takes away a place to jump from, or to land on, can do that.
  if (![...own].some((q) => ok[q] && jumps[q])) return false;
  const about = new Set<Sq>();
  for (const q of own) { const x = q % w, y = (q / w) | 0; for (let b = Math.max(0, y - 3); b <= Math.min(h - 1, y + 3); b++) for (let a = Math.max(0, x - 3); a <= Math.min(w - 1, x + 3); a++) about.add(b * w + a); }
  const shut = new Uint8Array(w * h);
  for (const q of own) shut[q] = 1;
  const walk = (from: Sq, all: boolean): Uint8Array => { const seen = new Uint8Array(w * h), todo = [from]; seen[from] = 1; for (let q = todo.pop(); q !== undefined; q = todo.pop()) for (const c of steps[q]) if (!seen[c] && (all || !shut[c])) { seen[c] = 1; todo.push(c); } return seen; };
  let left = [...about].filter((q) => ok[q] && !shut[q]);
  while (left.length) {
    const was = walk(left[0], true), now = walk(left[0], false);
    if (left.some((q) => was[q] && !now[q])) return true;
    left = left.filter((q) => !was[q]);
  }
  return false;
}
interface Ways { key: string; ok: Uint8Array; steps: Sq[][]; jumps: Uint8Array }
const WAYS = { 2: new WeakMap<object, Ways>(), 3: new WeakMap<object, Ways>() };
/** From each square, those that one step or one Jump leads to: over up to `far` - 1 squares straight on, and one fewer aslant. */
function waysOver(s: State, closed: ReadonlySet<Sq>, far: 2 | 3): Ways {
  const { w, h } = s.map, g = G2(s), key = [...closed].sort((a, b) => a - b).join(), had = WAYS[far].get(g);
  if (had?.key === key) return had;
  const n = w * h, ok = new Uint8Array(n), jumps = new Uint8Array(n);
  for (let q = 0; q < n; q++) ok[q] = g.type[q] <= 1 && !closed.has(q) ? 1 : 0;
  const steps = Array.from({ length: n }, (_, q) => {
    const x = q % w, y = (q / w) | 0, out: Sq[] = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) for (let k = 1; k <= (a && b ? far - 1 : far); k++) {
      const i = x + k * a, j = y + k * b, c = j * w + i;
      if (i < 0 || j < 0 || i >= w || j >= h) break;
      if (ok[c]) { if (k > 1) { out.push(c); jumps[q] = 1; } else if (!a || !b) out.push(c); break; }
      if (g.type[c] !== 2) break;
    }
    return out;
  });
  const now = { key, ok, steps, jumps };
  WAYS[far].set(g, now);
  return now;
}
/** Lets go of what this objective holds, before it is laid out, and says what it was. */
export function release(s: State, id: string): Record<string, Sq[]> { const h = s.scen.$held as Held | undefined, l = h?.[id] ?? {}; if (h) delete h[id]; return l; }
/** Every square (north-west square of the footprint) where these terms allow a marker. `but`: the object that is being moved. `terms`: by the printed terms alone, whoever or whatever stands there now. */
export function spots(s: State, c: SpotSpec, but = -1, terms = false): Sq[] {
  const g = G2(s), { w, h } = g, n = c.size ?? 1, free = emptyOcc(w, h), walk = walkable(s), out: Sq[] = [];
  const full = new Set(terms ? [] : [...held(s), ...placesOf(s, 'objects', but), ...s.units.filter((u) => u.at === 'in').map((u) => u.sq)]), off = c.off ? new Set(kindCells(s, c.off)) : null;
  const zone = terms || c.min?.some(([k]) => k === 'zone') ? null : new Set(placesOf(s, 'zone'));
  const on = c.on ? new Set(kindCells(s, c.on)) : null, by = c.by ? new Set(kindCells(s, c.by)) : null;
  const lim = (l: [string, number][] | undefined): [Sq[], number][] => (l ?? []).filter(([k]) => k !== 'edge').map(([k, d]): [Sq[], number] => [placesOf(s, k, but), d * 2]).filter(([p]) => p.length > 0);
  const min = lim(c.min), max = lim(c.max), edgeMin = c.min?.find(([k]) => k === 'edge')?.[1] ?? 0, edgeMax = c.max?.find(([k]) => k === 'edge')?.[1] ?? 1e9;
  const laid = terms ? undefined : c.lays?.(s);
  for (let q = 0; q < g.n; q++) {
    if (laid && !laid.has(q)) continue;
    const cs = n === 1 ? [q] : foot(w, h, q, n);
    if (!cs || cs.some((x) => full.has(x) || zone?.has(x) || off?.has(x))) continue;
    if (!cs.every((x) => (on ? on.has(x) : canPlace(g, free, x, 1)))) continue;
    if (!cs.some((x) => walk[x] || (on && near4(w, h, x).some((y) => walk[y])))) continue;
    const all = terms ? cs : laid?.get(q) ?? c.covers?.(s, q) ?? cs;
    if (all !== cs && all.some((x) => full.has(x) || (!c.leads && zone?.has(x)))) continue;
    const edge = Math.min(...cs.map((x) => Math.min(x % w, w - 1 - (x % w), (x / w) | 0, h - 1 - ((x / w) | 0))));
    if (edge < edgeMin || edge > edgeMax) continue;
    if (by && !cs.some((x) => near4(w, h, x).some((y) => by.has(y)))) continue;
    if (min.some(([p, d]) => p.some((x) => cs.some((y) => distSq(w, x, y) < d)))) continue;
    if (max.some(([p, d]) => !p.some((x) => cs.some((y) => distSq(w, x, y) <= d)))) continue;
    if (c.test && !c.test(s, q)) continue;
    // Whoever lays rooms has looked at that already.
    if (c.solid && !terms && !laid && parts(s, c.solid(s, q, all))) continue;
    out.push(q);
  }
  return out;
}
/**
 * Where a Monster of this size may stand, in a Group that starts at `at`, by the terms of the Group's place. Null when the start itself breaks them: nothing
 * better was free, or a rule such as Scout's Vantage has moved the Group. Then only the distance to the start counts.
 */
export function groupSpots(s: State, c: SpotSpec, at: Sq, sz: SizeCode): Set<Sq> | null {
  const { size: _, same, ...x } = c, home = same ? s.map.features.filter((f) => (f.sem?.includes(same) || f.art === same) && f.cells.includes(at)).flatMap((f) => f.cells) : null, inside = home && new Set(home);
  if (inside && !inside.size) return null;
  const { w, h } = s.map, of = (n: number): Sq[] => spots(s, { ...x, size: n }, -1, true).filter((q) => !inside || (n === 1 ? [q] : foot(w, h, q, n) ?? []).every((y) => inside.has(y)));
  return of(1).includes(at) ? new Set(of(Math.max(1, sz))) : null;
}
/** The same, giving up one term after another when nothing meets them all: first how far, then how near. */
export function spotsOrNear(s: State, c: SpotSpec, open = false): Sq[] {
  let l = spots(s, c);
  if (l.length) return l;
  // Rather nearer to something than across the only way.
  if (c.solid && !open) {
    if (c.min) for (let k = 3; k >= 0; k--) { l = spots(s, { ...c, min: c.min.map(([w, d]) => [w, (d * k) >> 2]) }); if (l.length) return l; }
    const { solid: _, ...x } = c;
    // Where the map has no such place at all, any other had better cut nothing off either.
    if (!spots(s, x).length) { l = spotsOrNear(s, c, true); if (l.length) return l; }
    return spotsOrNear(s, x);
  }
  // Something stands where it belongs, such as the centre: as near to that as may be.
  if (c.max) for (const more of [1, 2, 3, 4, 6, 8]) { l = spots(s, { ...c, max: c.max.map(([w, d]) => [w, d + more]) }); if (l.length) return l; }
  // What covers more ground than its first square would lie across something else without its test: it comes nearer first.
  if (c.covers && c.min) for (let k = 3; k >= 0; k--) { l = spots(s, { ...c, min: c.min?.map(([w, d]) => [w, (d * k) >> 2]) }); if (l.length) return l; }
  const { test: _, ...x } = c;
  for (const y of [x, { ...x, by: undefined }, { ...x, by: undefined, on: undefined }]) { l = spots(s, y); if (l.length) return l; }
  for (let k = 3; k >= 0; k--) { const cut = (a?: [string, number][]): [string, number][] | undefined => a?.map(([w, d]) => [w, (d * k) >> 2]); l = spots(s, { size: c.size, min: cut(c.min), ...(c.solid ? { solid: c.solid } : {}) }); if (l.length) return l; }
  return [];
}
/** The start of a Group that the text puts within so many inches of a marker: the start of the map if that will do, else the free square nearest to it that does (11112: markers are placed before Monsters). */
export function startNear(s: State, mark: string, to: readonly Sq[], inches: number): void {
  const own = markCells(s, mark)[0], ok = (q: Sq): boolean => to.some((t) => distHalf(s.map.w, q, 1, t, 1) <= inches * 2);
  if (own === undefined || !to.length || ok(own)) return;
  const l = spots(s, { test: (_, q) => ok(q) && !to.includes(q) }), far = (q: Sq): number => distSq(s.map.w, own, q);
  if (l.length) (s.scen.marks as Record<string, Sq>)[mark] = l.reduce((a, q) => (far(q) < far(a) ? q : a));
}
const near4 = (w: number, h: number, q: Sq): Sq[] => { const x = q % w, y = (q / w) | 0, out: Sq[] = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && x + a >= 0 && x + a < w && y + b >= 0 && y + b < h) out.push(q + b * w + a); return out; };

/** Every square where the printed distances of this board let one of its own marks stand, the others being where they are. */
export function markSpots(s: State, mark: string): Sq[] { return markTerms(s, mark)?.at(1) ?? markCells(s, mark).slice(0, 1); }
/**
 * Where a Monster of this size may stand, in a Group that starts at its mark `mark`, by the printed distances of that mark: "A placement distance given for
 * a Group applies to each of its Monsters" (7680). Null when the mark has no such terms, or the Group starts elsewhere: then only the 3" of 7680 counts.
 */
export function markRoom(s: State, mark: string, at: Sq, sz: SizeCode): Set<Sq> | null {
  const f = markTerms(s, mark);
  return f?.any && (markCells(s, mark)[0] === at || f.at(1).includes(at)) ? new Set(f.at(sz)) : null;
}
/** The squares (north-west square of the footprint) that meet the printed terms of a mark, for something of this size. `any`: some term holds now. Null: no board. */
function markTerms(s: State, mark: string): { any: boolean; at: (sz: SizeCode) => Sq[] } | null {
  const spec = T.maps.get(`scn.${s.map.id}`), own = markCells(s, mark);
  if (!spec || !own.length) return null;
  const placed: Record<string, Sq[]> = {};
  for (const f of s.map.features) placed[f.id] = f.cells;
  for (const k in s.map.marks) placed[k] = markCells(s, k);
  for (const k in s.map.zones) placed[k === 'A' || k === 'B' ? `z${k}` : k] = s.map.zones[k];
  const names = (r: string | undefined): boolean => !!r && r.split('|').some((p) => p === mark || (p.endsWith('*') && mark.startsWith(p.slice(0, -1)) && /^\d+$/.test(mark.slice(p.length - 1))));
  // R-61: a single party has the only deployment zone.
  const mine = (s.scen.zones ?? []) as string[], shut = s.opts.mode === 'pve' && mine.length ? ['A', 'B'].filter((k) => !mine.includes(k)) : [];
  for (const k of shut) placed[`z${k}`] = placed[`z${mine[0]}`] ?? s.map.zones[mine[0]];
  const cs = (spec.constraints as Constraint[]).filter((c) => c.kind !== 'count' && (names(c.a) || names(c.b)) && failures(c, placed, s.map).length === 0);
  const g = G2(s), free = emptyOcc(g.w, g.h), walk = walkable(s), others = new Set(Object.keys(s.map.marks).filter((k) => k !== mark && !/^g\d+$/.test(k)).flatMap((k) => markCells(s, k)));
  const zone = new Set(['A', 'B'].filter((k) => !shut.includes(k)).flatMap((k) => s.map.zones[k] ?? []));
  return { any: cs.length > 0, at: (sz) => {
    const out: Sq[] = [];
    for (let q = 0; q < g.n; q++) {
      const cells = sz <= 1 ? [q] : foot(g.w, g.h, q, sz), mine = sz <= 1 && q === own[0];
      if (!cells || (!mine && (cells.some((x) => others.has(x) || zone.has(x)) || !cells.some((x) => walk[x]) || !canPlace(g, free, q, sz)))) continue;
      placed[mark] = cells;
      if (mine || cs.every((c) => failures(c, placed, s.map).length === 0)) out.push(q);
    }
    placed[mark] = own;
    return out;
  } };
}
const markCells = (s: State, k: string): Sq[] => { const at = (s.scen.marks as Record<string, Sq> | undefined)?.[k]; return at !== undefined ? [at] : s.map.marks[k] ?? []; };
/** Distance in half inches between a square and a combatant of this size that stands on another. */
export const gapTo = (s: State, a: Sq, sz: SizeCode, b: Sq): number => distHalf(s.map.w, a, sz, b, 1);
