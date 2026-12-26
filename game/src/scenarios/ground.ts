// What the parties decide about the ground itself, before anything stands on it: any edge of the board (`deploy.edges`), and terrain that they place
// by hand (`terrain`, with the variant 'by-hand'). The map stays the one that the seed makes wherever nobody chose otherwise.
import { distSq } from '../engine/geom.ts';
import { moved, touch } from '../engine/query.ts';
import { T_BLOCKING, TAG, type MapData, type Sq, type State } from '../engine/types.ts';
import { assemble, generate, setupChoices, sideOf, turned, type Generated, type Piece, type SideName } from '../setup/mapgen.ts';
import { bounds, failures, flood, KINDS, resolve, standable, standMap, type Constraint } from '../setup/terrain.ts';
import { T } from './data.ts';
import type { ScenarioDef, TerrainDef } from './types.ts';

type Spec = Parameters<typeof generate>[0];
const specOf = (s: State): Spec => T.maps.get(s.opts.scenario) as unknown as Spec;
const made = (s: State): Generated => generate(specOf(s), s.opts.seed, { size: s.opts.size as 1 | 2 | 3 | 4, mode: s.opts.mode });
/** The board from the seed, turned as the winner chose. */
const base = (s: State): Generated => { const g = made(s), at = s.scen.edge as SideName | undefined; return at === undefined || [g.placed.zA, g.placed.zB].some((c) => sideOf(g.map.w, g.map.h, c) === at) ? g : turned(specOf(s), g, { zone: at }); };
const setMap = (s: State, m: MapData): void => { s.map = m; moved(s); touch(s); };

/* ------------------------------------------------------------ any edge at all */

/** The edge or corner where this zone lies. */
export const edgeOf = (s: State, zone: string): SideName => sideOf(s.map.w, s.map.h, s.map.zones[zone]);
/** The board before any terrain stands: only the zones that can be chosen, each under the name of its edge (17641). */
export function bareMap(s: State): MapData {
  const m = s.map, n = m.w * m.h, zones: Record<string, Sq[]> = {}, a = m.zones.A, spec = specOf(s), g = made(s);
  for (const x of setupChoices(spec).find((c) => c.id === 'zone')!.options!) zones[x] = x === edgeOf(s, 'A') ? a : x === edgeOf(s, 'B') ? m.zones.B : turned(spec, g, { zone: x }).map.zones.A;
  // A name of its own, so that the board on the screen is drawn anew when the terrain comes.
  return { ...m, id: `${m.id}:bare`, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [], marks: {}, zones };
}
/** Lays the board so that this edge is a zone, and says which. */
export function takeEdge(s: State, at: SideName): 'A' | 'B' {
  s.scen.edge = at;
  // The Climate of the adventure stays, whatever the map says by itself.
  if (!s.map.zones.A || ![edgeOf(s, 'A'), edgeOf(s, 'B')].includes(at)) setMap(s, { ...base(s).map, climate: s.map.climate });
  return edgeOf(s, 'A') === at ? 'A' : 'B';
}
/** Shows another board, such as the bare one, while a party chooses. */
export { setMap };

/* ------------------------------------------------------------ terrain by hand */

/** One piece that waits for its place. `d` is its entry in ScenarioDef.terrain. */
interface Wait { p: Piece; d: number; /** The kinds of ground that it was drawn on: '' for bare ground. */ on?: string[] }
/** The work of placing, as plain data in the frame. */
export interface Land { defs: TerrainDef[]; on: Piece[]; marks: Piece[]; wait: Wait[]; /** Pieces placed in turns so far. */ turn: number }
const ROLE = new Set(['zone', 'edge', 'area']);
const show = (s: State, l: Land, marks: boolean): void => {
  const m = assemble(specOf(s), [...l.on, ...(marks ? l.marks : [])], s.map.dark).map;
  // The Climate of the adventure stays, whatever the map says by itself.
  setMap(s, { ...m, climate: s.map.climate, ...(marks ? {} : { id: `${m.id}:${l.wait.length}` }) });
};
/** Terrain that stands by itself, and can stand anywhere on the ground that it was drawn for. The pillars of a hall, floors, stairs, water, and trees that a map is made of are not among it. */
const LOOSE = new Set(['boulder', 'column', 'fallen', 'statue', 'stalagmite', 'outcrop', 'hut', 'wall', 'scrub', 'undergrowth', 'rubble', 'debris', 'icerubble', 'mangrove', 'reeds', 'mud', 'sand']);
const named = (l: readonly Constraint[], id: string): boolean => l.some((c) => [c.a, c.b].some((r) => (r ?? '').split('|').some((x) => x === id || (x.endsWith('*') && id.startsWith(x.slice(0, -1)) && /^\d+$/.test(id.slice(x.length - 1))))));
/** 11107: "Place the terrain the scenario requires, then parties alternate placing any remaining major terrain pieces, starting with the party that lost the Setup Roll-off." The scenario requires whatever its text names, which the constraints of its map hold, and the rest of the map's own loose terrain remains. */
export function remaining(s: State, def: ScenarioDef): TerrainDef[] {
  if (def.terrain || def.redrawn || s.opts.mode !== 'pvpve') return [];
  const spec = specOf(s), { w } = s.map, l = (spec.constraints ?? []) as Constraint[];
  return base(s).pieces.filter((p) => LOOSE.has(p.kind) && !/^speck/.test(p.id) && !named(l, p.id) && ((): boolean => { const b = bounds(w, p.cells); return Math.max(b.w, b.h) <= 8; })())
    .map((p) => ({ ids: [p.id], who: 'turns', what: `${/(?:boulder|column|marker|pillar|trunk|outcrop|wall|hut|cluster)$/i.test(p.name) ? 'a ' : ''}${p.name}, ${p.cells.length} ${p.cells.length === 1 ? 'square' : 'squares'}`, rest: true }));
}
/** Takes up what the parties place, and shows the board without it. */
export function startLand(s: State, def: ScenarioDef, defs = def.terrain!): Land {
  const g = base(s), ids = defs.flatMap((x) => x.ids), of = (id: string): Piece => { const p = g.pieces.find((x) => x.id === id); if (!p) throw new Error(`${def.id}: no terrain "${id}" on its map`); return p; };
  const l: Land = {
    defs,
    on: g.pieces.filter((p) => !ids.includes(p.id) && p.kind !== 'marker' && p.kind !== 'monster'),
    marks: g.pieces.filter((p) => p.kind === 'marker' || p.kind === 'monster'),
    wait: defs.flatMap((x, d) => x.ids.map((id) => ({ p: of(id), d }))), turn: 0,
  };
  show(s, l, false);
  for (const x of l.wait) if (defs[x.d].rest) x.on = [...new Set(x.p.cells.map((q) => under(s, q)))];
  return l;
}
const under = (s: State, q: Sq): string => s.map.features[s.map.feat[q]]?.art ?? '';
/** The squares of a piece, counted from its north-west corner, for whoever has to imagine it at another. */
export const shapeOf = (s: State, p: Piece): [number, number][] => { const w = s.map.w, b = bounds(w, p.cells); return p.cells.map((q) => [(q % w) - b.x, ((q / w) | 0) - b.y]); };
const shift = (s: State, p: Piece, to: Sq): Sq[] | null => {
  const { w, h } = s.map, b = bounds(w, p.cells), x = to % w, y = (to / w) | 0;
  return x + b.w > w || y + b.h > h ? null : p.cells.map((q) => (y + ((q / w) | 0) - b.y) * w + x + (q % w) - b.x);
};
/** The north-west square of a piece. */
export const cornerOf = (s: State, p: Piece): Sq => { const b = bounds(s.map.w, p.cells); return b.y * s.map.w + b.x; };
const quarter = (w: number, h: number, q: Sq): number => (2 * (q % w) >= w ? 1 : 0) + (2 * ((q / w) | 0) >= h ? 2 : 0);
/** The two ways to lay a road or a river across a square board: as the seed laid it, and across that. */
export const waysOf = (s: State, p: Piece): { id: string; label: string; cells: Sq[] }[] => {
  const w = s.map.w, cells = [p.cells, p.cells.map((q) => (q % w) * w + ((q / w) | 0)).sort((a, b) => a - b)];
  return cells.map((c) => { const b = bounds(w, c), ew = b.w >= b.h; return { id: ew ? 'way:ew' : 'way:ns', label: ew ? 'From west to east' : 'From north to south', cells: c }; });
};
/** Where the north-west square of this piece may go: on the board, over nothing that stands, within its printed distances, and never so that it shuts anybody in. */
export function landSpots(s: State, l: Land, x: Wait, d: TerrainDef, kind: string): Sq[] {
  if (d.rest) return restSpots(s, l, x);
  const { w, h } = s.map, n = w * h, full = new Uint8Array(n), solid = (KINDS[kind]?.type ?? 0) >= 2, out: Sq[] = [];
  for (const p of l.on) if (!ROLE.has(p.kind)) for (const q of p.cells) full[q] = 1;
  const mid = resolve('@centre', {}, w, h)[0][1], taken = new Set(l.on.filter((p) => d.ids.includes(p.id)).map((p) => quarter(w, h, p.cells[0])));
  const start = l.on.filter((p) => p.kind === 'zone').flatMap((p) => p.cells), open = (type: Uint8Array): number => { const m = { ...s.map, type }, f = flood(m, start.filter((q) => standable(m, q)).slice(0, 1), 1); let k = 0; for (let q = 0; q < n; q++) if (standable(m, q) && !f[q]) k++; return k; };
  const shut = solid ? open(s.map.type) : 0;
  for (let to = 0; to < n; to++) {
    const c = shift(s, x.p, to);
    if (!c || c.some((q) => full[q])) continue;
    if (d.centre !== undefined && !c.some((q) => mid.some((m) => distSq(w, q, m) <= d.centre! * 2))) continue;
    if (d.quarters) { const k = quarter(w, h, c[0]); if (taken.has(k) || c.some((q) => quarter(w, h, q) !== k)) continue; }
    if (solid) { const type = s.map.type.slice(); for (const q of c) type[q] = 2; if (open(type) > shut) continue; }
    out.push(to);
  }
  return out;
}
/** The same for what the scenario does not require. */
function restSpots(s: State, l: Land, x: Wait): Sq[] {
  const m = s.map, { w, h } = m, n = w * h, K = KINDS[x.p.kind], solid = K.type >= 2, bad = new Uint8Array(n), out: Sq[] = [], ids = new Set(l.defs.flatMap((d) => d.ids));
  const round = (q: Sq, r: number, f: (z: Sq) => void): void => { const a = q % w, b = (q / w) | 0; for (let j = Math.max(0, b - r); j <= Math.min(h - 1, b + r); j++) for (let i = Math.max(0, a - r); i <= Math.min(w - 1, a + r); i++) f(j * w + i); };
  // Open, level ground of the kind that it was drawn on, and nothing laid there yet.
  for (let q = 0; q < n; q++) if (m.type[q] !== 0 || m.tags[q] & (TAG.pit | TAG.door | TAG.stair) || !x.on!.includes(under(s, q))) bad[q] = 1;
  for (const p of l.on) if (ids.has(p.id)) for (const q of p.cells) bad[q] = 1;
  // A marker has its place already, and somebody must be able to stand beside it.
  for (const p of l.marks) for (const q of p.cells) round(q, solid ? 1 : 0, (z) => { bad[z] = 1; });
  if (solid) for (const id in m.zones) if (m.zones[id].length < n / 2) for (const q of m.zones[id]) bad[q] = 1;
  if (K.type === T_BLOCKING) for (let q = 0; q < n; q++) if (m.type[q] === T_BLOCKING) round(q, 2, (z) => { bad[z] = 1; });
  const start = l.on.filter((p) => p.kind === 'zone').flatMap((p) => p.cells), lost = (type: Uint8Array, size: number): number => { const t = { ...m, type }, stand = standMap(t, size), f = flood(t, start.filter((q) => stand[q]).slice(0, 1), size, {}, stand); let k = 0; for (let q = 0; q < n; q++) if (stand[q] && !f[q]) k++; return k; };
  const was = solid ? [1, 2].map((k) => lost(m.type, k)) : [];
  for (let to = 0; to < n; to++) {
    const c = shift(s, x.p, to);
    if (!c || c.some((q) => bad[q] || m.elev[q] !== m.elev[c[0]])) continue;
    if (solid) {
      // With room for a Large combatant all round it, it cannot shut anybody in.
      let free = true; const own = new Set(c);
      for (const q of c) round(q, 2, (z) => { if (!own.has(z) && (m.type[z] >= 2 || m.elev[z] !== m.elev[q])) free = false; });
      if (!free) { const type = m.type.slice(); for (const q of c) type[q] = K.type; if ([1, 2].some((k, i) => lost(type, k) > was[i])) continue; }
    }
    out.push(to);
  }
  return out;
}
/** Puts the next piece down, as this kind of terrain, at this corner or along these squares. */
export function putLand(s: State, l: Land, kind: string, at: Sq | Sq[]): void {
  const x = l.wait.shift()!, cells = Array.isArray(at) ? at : shift(s, x.p, at)!;
  l.on.push({ ...x.p, cells: [...cells].sort((a, b) => a - b), ...(kind === x.p.kind ? {} : { kind, name: KINDS[kind].name, sem: [] }) });
  show(s, l, false);
}
/** Every piece stands. Markers of the map that terrain now covers go to the nearest square that keeps the printed distances. */
export function endLand(s: State, l: Land): void {
  // No marker was covered, so all of them stay.
  if (l.defs.some((d) => d.rest)) { show(s, l, true); return; }
  const spec = specOf(s), { w, h } = s.map, m = assemble(spec, l.on, s.map.dark), placed: Record<string, Sq[]> = { ...m.placed };
  for (const p of l.marks) placed[p.id] = p.cells;
  const zone = new Set([...(m.placed.zA ?? []), ...(m.placed.zB ?? [])]), start = m.placed.zA ?? m.placed.zs ?? [0], walk = flood(m.map, start.filter((q) => standable(m.map, q)).slice(0, 1), 1);
  const free = (q: Sq): boolean => !!walk[q] && m.map.type[q] === 0;
  const done = new Set<string>();
  for (const p of l.marks) {
    if (done.has(p.id)) continue;
    // What stands together, such as a Satchel on its Monster Entry, stays together.
    const at = p.cells[0], group = l.marks.filter((x) => x.cells.length === 1 && x.cells[0] === at), ids = group.map((x) => x.id);
    ids.forEach((id) => done.add(id));
    if (free(at) || p.cells.length !== 1) continue;
    const cs = (spec.constraints as Constraint[]).filter((c) => c.kind !== 'count' && [c.a, c.b].some((r) => r && resolve(r, placed, w, h).some(([id]) => ids.includes(id))));
    const others = new Set(l.marks.filter((x) => !ids.includes(x.id)).flatMap((x) => placed[x.id]));
    const near = Array.from({ length: w * h }, (_, q) => q).filter((q) => free(q) && !zone.has(q) && !others.has(q)).sort((a, b) => distSq(w, a, at) - distSq(w, b, at) || a - b);
    const to = near.find((q) => { for (const id of ids) placed[id] = [q]; return cs.every((c) => failures(c, placed, m.map).length === 0); }) ?? near[0] ?? at;
    for (const x of group) { placed[x.id] = [to]; x.cells = [to]; }
  }
  show(s, l, true);
}
