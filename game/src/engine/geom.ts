// The geometry of the board in Grid Mode: distance, sight lines, Cover, areas, height, and placement.
// Whole numbers only. Distances are half inches (Half). Numbers in brackets are lines of source/Heraldry_RC529.md.
//
// Three measurements differ, and must not be mixed:
//   movement and range   orthogonal 1", diagonal 1.5" (604)          distHalf
//   melee and adjacency  square bands, diagonals included (1477-1481) bands
//   areas                straight lines between square centres (729)  areaCells
//
// Nothing here changes a State. The only memory is a cache of Grids, keyed by map and terrain content, and of line tables, keyed by board size.
import { CAUSE, T_BLOCKING, T_COVER, T_IMPASSABLE, T_OPEN, TAG } from './types.ts';
import type { Half, MapData, Obj, SizeCode, Sq, State, Uid } from './types.ts';

/* -------------------------------------------------------------- directions */

/** Compass order of Random Direction (11084): direction d is a roll of d + 1 on the d8. Even is orthogonal, odd is diagonal. North is up. */
export const DX = [0, 1, 1, 1, 0, -1, -1, -1];
export const DY = [-1, -1, 0, 1, 1, 1, 0, -1];
export const DIR_NAMES = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
/** Length of one step in a direction (604). */
export const stepHalf = (dir: number): Half => (dir & 1 ? 3 : 2);
/** Squares along one side of a footprint, by SizeCode (620). */
export const SIDE = [1, 1, 2, 3];

/* -------------------------------------------------------------- footprints */

const FOOT = new Map<number, Int16Array[]>();
/** Offsets of a footprint's squares from its top-left square, by SizeCode. */
export function footprint(w: number, sz: SizeCode): Int16Array {
  let f = FOOT.get(w);
  if (!f) {
    f = SIDE.map((n) => { const a = new Int16Array(n * n); for (let i = 0; i < n * n; i++) a[i] = ((i / n) | 0) * w + (i % n); return a; });
    FOOT.set(w, f);
  }
  return f[sz];
}
/** The squares of a footprint whose top-left square is `sq` (620). It must lie on the board. */
export function cellsOf(w: number, sq: Sq, sz: SizeCode): Sq[] {
  if (sq < 0) return [];
  if (sz < 2) return [sq];
  const out: Sq[] = [];
  for (const o of footprint(w, sz)) out.push(sq + o);
  return out;
}
export const xOf = (w: number, sq: Sq): number => sq % w;
export const yOf = (w: number, sq: Sq): number => (sq / w) | 0;
/** Centre of a footprint in doubled coordinates: the centre of square (x, y) is (2x + 1, 2y + 1). */
export const cx2 = (w: number, sq: Sq, sz: SizeCode): number => 2 * (sq % w) + SIDE[sz];
export const cy2 = (w: number, sq: Sq, sz: SizeCode): number => 2 * ((sq / w) | 0) + SIDE[sz];
/** Whether the whole footprint lies on the battlefield. */
export function onBoard(w: number, h: number, sq: Sq, sz: SizeCode): boolean {
  const n = SIDE[sz];
  return sq >= 0 && sq % w + n <= w && ((sq / w) | 0) + n <= h;
}
/** The square `n` steps from `sq` in a direction, or -1 when the footprint would leave the board. */
export function stepSq(w: number, h: number, sq: Sq, sz: SizeCode, dir: number, n = 1): Sq {
  const x = sq % w + DX[dir] * n; const y = ((sq / w) | 0) + DY[dir] * n; const k = SIDE[sz];
  return x < 0 || y < 0 || x + k > w || y + k > h ? -1 : y * w + x;
}
/** Direction of the straight run from `a` to `b`, or -1 when they do not share a row, a column, or a diagonal. */
export function dirOf(w: number, a: Sq, b: Sq): number {
  const dx = b % w - a % w; const dy = ((b / w) | 0) - ((a / w) | 0);
  if ((dx === 0 && dy === 0) || (dx !== 0 && dy !== 0 && dx !== dy && dx !== -dy)) return -1;
  return dx === 0 ? (dy < 0 ? 0 : 4) : dy === 0 ? (dx > 0 ? 2 : 6) : dx > 0 ? (dy < 0 ? 1 : 3) : dy > 0 ? 5 : 7;
}

/* ---------------------------------------------------------------- distance */

const gap = (a: number, n: number, b: number, m: number): number => (b > a + n - 1 ? b - a - n + 1 : a > b + m - 1 ? a - b - m + 1 : 0);
/** Grid distance between two squares (604): each orthogonal square 1", each diagonal 1.5", without the source square. */
export function distSq(w: number, a: Sq, b: Sq): Half {
  let dx = b % w - a % w; let dy = ((b / w) | 0) - ((a / w) | 0);
  if (dx < 0) dx = -dx; if (dy < 0) dy = -dy;
  return dx > dy ? 2 * dx + dy : 2 * dy + dx;
}
/** Grid distance between two footprints, from their closest squares (608). Elevation does not change it (955). 0 when they overlap. */
export function distHalf(w: number, a: Sq, asz: SizeCode, b: Sq, bsz: SizeCode): Half {
  const dx = gap(a % w, SIDE[asz], b % w, SIDE[bsz]); const dy = gap((a / w) | 0, SIDE[asz], (b / w) | 0, SIDE[bsz]);
  return dx > dy ? 2 * dx + dy : 2 * dy + dx;
}
/** "Within r inches" in half inches: a rule that says "within 1\"" includes every adjacent square, a diagonal one too (2.6, owner's section 9). */
export const near2 = (r: number): Half => (r === 1 ? 3 : r * 2);
/** The same the other way round, for what compares inches: a diagonal neighbour is at 1. */
export const inches = (h: Half): number => (h === 3 ? 1 : h / 2);
/** Square bands between two footprints on the map (1477): 0 overlaps, 1 touches, 2 is within Reach. */
export function bandsFlat(w: number, a: Sq, asz: SizeCode, b: Sq, bsz: SizeCode): number {
  const dx = gap(a % w, SIDE[asz], b % w, SIDE[bsz]); const dy = gap((a / w) | 0, SIDE[asz], (b / w) | 0, SIDE[bsz]);
  return dx > dy ? dx : dy;
}
/**
 * Square bands with height (961): the larger of the horizontal band and the vertical separation, because each must be within the melee distance.
 * 1 or less is adjacent, and n or less is within Reach n. Sight still has to be clear (935): see `adjacent` and `inMelee`.
 */
export function bands(w: number, a: Sq, asz: SizeCode, az: number, b: Sq, bsz: SizeCode, bz: number): number {
  const h = bandsFlat(w, a, asz, b, bsz); const v = az > bz ? az - bz : bz - az;
  return h > v ? h : v;
}

/* ------------------------------------------------------------- sight lines */

/**
 * Every sight line on a board of one size, worked out once. For an offset (dx, dy), `cells` holds the squares whose interior the line between
 * the two centres passes through, without the two ends, and `corners` holds pairs: the two squares that meet at each corner the line touches
 * without entering either. A line between centres never runs along an edge, so a square is either entered or touched at a corner.
 */
interface Lines { w: number; h: number; x: Uint8Array; y: Uint8Array; at: Int32Array; cells: Int16Array; cat: Int32Array; corners: Int16Array }
const LINES = new Map<number, Lines>();
function linesFor(w: number, h: number): Lines {
  const key = w * 1000 + h;
  const hit = LINES.get(key);
  if (hit) return hit;
  const x = new Uint8Array(w * h); const y = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { x[i] = i % w; y[i] = (i / w) | 0; }
  // One quadrant: the line from (0, 0) to (a, b) has 2(aj - bi) at the centre of square (i, j), and |a| + |b| at the reach of its corners.
  const quad: { c: number[]; k: number[] }[] = [];
  for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) {
    const c: number[] = []; const k: number[] = []; const r = a + b;
    for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) {
      const t = 2 * (a * j - b * i);
      if (t < r && -t < r && (i !== 0 || j !== 0) && (i !== a || j !== b)) c.push(i, j);
      if (i < a && j < b && a * (2 * j + 1) === b * (2 * i + 1)) k.push(i + 1, j, i, j + 1);
    }
    quad.push({ c, k });
  }
  const ww = 2 * w - 1; const hh = 2 * h - 1;
  const at = new Int32Array(ww * hh + 1); const cat = new Int32Array(ww * hh + 1);
  const cells: number[] = []; const corners: number[] = [];
  for (let dy = 1 - h; dy < h; dy++) for (let dx = 1 - w; dx < w; dx++) {
    const id = (dy + h - 1) * ww + dx + w - 1; const sx = dx < 0 ? -1 : 1; const sy = dy < 0 ? -w : w;
    const q = quad[(dy < 0 ? -dy : dy) * w + (dx < 0 ? -dx : dx)];
    at[id] = cells.length; cat[id] = corners.length;
    for (let i = 0; i < q.c.length; i += 2) cells.push(q.c[i] * sx + q.c[i + 1] * sy);
    for (let i = 0; i < q.k.length; i += 2) corners.push(q.k[i] * sx + q.k[i + 1] * sy);
  }
  at[ww * hh] = cells.length; cat[ww * hh] = corners.length;
  const L = { w, h, x, y, at, cells: Int16Array.from(cells), cat, corners: Int16Array.from(corners) };
  LINES.set(key, L);
  return L;
}
const lineId = (L: Lines, a: Sq, b: Sq): number => (L.y[b] - L.y[a] + L.h - 1) * (2 * L.w - 1) + L.x[b] - L.x[a] + L.w - 1;
/** Squares whose interior the sight line from `a` to `b` passes through, without the ends (698). */
export function lineCells(w: number, h: number, a: Sq, b: Sq): Sq[] {
  const L = linesFor(w, h); const id = lineId(L, a, b); const out: Sq[] = [];
  for (let i = L.at[id]; i < L.at[id + 1]; i++) out.push(a + L.cells[i]);
  return out;
}
/** Pairs of squares that meet at each corner the sight line touches without entering them (692, 698). */
export function lineCorners(w: number, h: number, a: Sq, b: Sq): [Sq, Sq][] {
  const L = linesFor(w, h); const id = lineId(L, a, b); const out: [Sq, Sq][] = [];
  for (let i = L.cat[id]; i < L.cat[id + 1]; i += 2) out.push([a + L.corners[i], a + L.corners[i + 1]]);
  return out;
}
/** Is there a surface beside this position that reaches at least so high, to cling to (R-168)? */
export const wallBeside = (g: Grid, sq: Sq, sz: SizeCode, z: number): boolean => {
  const { w, h } = g, k = Math.max(1, sz), x0 = sq % w, y0 = (sq / w) | 0;
  for (let y = Math.max(0, y0 - 1); y <= Math.min(h - 1, y0 + k); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(w - 1, x0 + k); x++) if ((x < x0 || x >= x0 + k || y < y0 || y >= y0 + k) && g.elev[y * w + x] >= z) return true;
  return false;
};
/** Whether the straight line between two centres crosses a run of squares, such as a wall, or slips between two of them at a corner (ruling R-33). */
export function lineCrosses(w: number, h: number, a: Sq, b: Sq, wall: readonly Sq[]): boolean {
  for (const c of lineCells(w, h, a, b)) if (wall.includes(c)) return true;
  for (const [p, q] of lineCorners(w, h, a, b)) if (wall.includes(p) && wall.includes(q)) return true;
  return false;
}

/* ------------------------------------------------------------------- grids */

/** What a square does to a sight line that crosses it. Bits. */
const GIVES = 1;   // Cover, when the line crosses or touches it (802)
const DEPTH = 2;   // Cover Terrain: not seen through (698)
const VEIL = 4;    // an effect that blocks LOS through its area (6566, 6715) but is not Blocking Terrain
const SOLID = 8;   // Blocking Terrain (690)
const SHEET = 16;  // an effect that blocks LOS as Blocking Terrain does, between two of its squares that touch at a corner too (6177, D-569)
const NIGHT = 32;  // an effect that blocks LOS except within the range of Superior Darkvision (8859, D-686)
const VEILS = VEIL | SHEET | NIGHT;

/** The board as it is now: the map, with patches and with zones that change terrain. Shared, and never written to. */
export interface Grid {
  map: MapData;
  key: string;
  w: number;
  h: number;
  n: number;
  /** Terrain Type of each square's standing surface. */
  type: Uint8Array;
  tags: Uint16Array;
  /** Height of the standing surface in inches. Pits hold a negative depth. */
  elev: Int8Array;
  feat: Int16Array;
  /** Lowest point at which something may pass over the square without entering it: the surface, or the ground beneath Impassable or Blocking Terrain. */
  low: Int8Array;
  /** Highest point of the square: the surface, or the top of what stands on it. NO_TOP for Blocking Terrain whose height nobody has stated. */
  top: Int8Array;
  /**
   * Solid body beneath a raised surface: 0, T_IMPASSABLE, or T_BLOCKING. A square whose surface is raised and enterable, but whose Feature has
   * type 2 or 3, stands on a body of that type: a rooftop on a building, or a platform on its supports. Raised ground has none.
   */
  body: Uint8Array;
  /** Gives Cover to whoever occupies it, against enemies that are not adjacent (801). */
  hide: Uint8Array;
  /** Natural ice, snow, and frost, for Ice Glide (7743). */
  ice: Uint8Array;
  /** What makes a square Difficult and, `n` squares further on, Slippery: bits of CAUSE. `causes` lists the other makers of a square that has several. */
  cause: Uint8Array;
  causes: Map<number, number[]> | null;
  /** No relief and no pits: every step stays level. */
  flat: boolean;
  /** Squares to and from which nobody has LOS (4215), or null when there are none. */
  murk: Uint8Array | null;
  /** What is Blocking Terrain for the sight lines and areas of Powers of some Tiers only (4726): bit t of a square for Tier t. Null when nothing is. See `walled`. */
  wards: Uint8Array | null;
  /** The board of each Tier that has such a wall, once it was asked for. */
  walls: (Grid | undefined)[];
  /** On the board of a Tier: its walls, in which no area may begin. */
  shut?: ReadonlySet<Sq>;
  /** Distinct heights of bodies, ascending. */
  bodies: number[];
  /** Sight-line bits of each square, and cached results, by how many bodies rise above the lower end of the line. */
  lk: Uint8Array[];
  seen: (Uint8Array | null)[];
  lines: Lines;
  /** Movement tables, by the profile of the mover. Filled by path.ts. */
  fields: Map<number, unknown>;
}

/** `Grid.top` of a wall without a stated height, which nobody can climb over. */
export const NO_TOP = 127;

const mix = (h: number, v: number): number => Math.imul(h ^ v, 0x01000193);
/** Whether a zone changes terrain for everyone: it stays where it is, and gives Cover, is a hazard, or blocks sight (`v.noLos`). */
const shapes = (z: State['zones'][number]): boolean => z.on === undefined && !!(z.hazard || (!z.off && (z.cover || z.v?.noLos)));
/** Whose area it is, for areas that suppress others: 1 a Power's or a scroll's, 2 a special item's, 0 anything else (4552, 5813). */
export const wards = (z: State['zones'][number]): number => (z.quell ? 0 : /^(pow|scr)\./.test(z.ent ?? z.r) ? 1 : (z.ent ?? z.r).startsWith('itm.') ? 2 : 0);
/** The entry that made a zone. */
export const makerOf = (z: State['zones'][number]): string => z.ent ?? z.r.split('#')[0];
/** The squares where areas are suppressed, with the bits of `wards`, or null when nothing suppresses any. */
export function quietMask(zones: State['zones'], n: number): Uint8Array | null {
  let m: Uint8Array | null = null;
  for (const z of zones) if (z.quell) { m ??= new Uint8Array(n); for (const c of z.cells) m[c] |= z.quell === 'areas' ? 3 : 1; }
  return m;
}
/**
 * Name for the terrain of a state, made from the content of its patches and zones. The engine stores it in `State.terrKey` whenever they change.
 * It depends on content and not on ids, so two branches of a search can never share a Grid by accident.
 */
export function terrKeyOf(s: Pick<State, 'patches' | 'zones'>): string {
  let a = 0x811c9dc5; let b = 0x1234567; let n = 0;
  const add = (v: number): void => { a = mix(a, v & 0xffff); b = mix(b + 0x9e37, (v * 31) ^ (v >>> 8)); n++; };
  for (const p of s.patches) {
    add(-1); add((p.type ?? 9) + (p.raze ? 16 : 0) + (p.wall ? 32 * p.wall : 0)); add(p.addTags ?? 0); add(p.clearTags ?? 0); add(p.elev ?? 99); add(p.cause ?? 0);
    for (const c of p.cells) add(c);
  }
  for (const z of s.zones) if (shapes(z)) {
    add(-2); add((z.cover && !z.off ? 1 : 0) | (z.hazard ? 2 : 0) | (z.off ? 0 : 4 * (z.v?.noLos ?? 0)));
    for (const c of z.cells) add(c);
  }
  // An area without magic takes away from the terrain that Powers have made, so whose terrain it is counts there.
  if (s.zones.some((z) => z.quell)) for (const z of s.zones) {
    add(-3); add(z.quell === 'areas' ? 2 : z.quell ? 1 : 0); add(wards(z));
    if (z.quell) for (const c of z.cells) add(c);
    else s.patches.forEach((p, i) => { if (p.zone === z.id) add(i); });
  }
  return n ? `${n}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}` : '';
}

/** The same ground without the patches that these parties do not know of (`TerrainPatch.hid`). */
export const unknown = (s: Pick<State, 'map' | 'patches' | 'zones'>, bits: number): Pick<State, 'map' | 'terrKey' | 'patches' | 'zones'> => { const x = { map: s.map, zones: s.zones, patches: s.patches.filter((p) => !((p.hid ?? 0) & bits)) }; return { ...x, terrKey: terrKeyOf(x) }; };

const GRIDS = new WeakMap<MapData, Map<string, Grid>>();
/** Grids kept for one map. Each may hold 1.7 MB of sight lines, and a search can raise many walls. */
export const GRID_CACHE = 12;
let lastMap: MapData | null = null; let lastKey = ''; let lastGrid: Grid | null = null;

/** The board of a state. Cached by map and `terrKey`. */
export function grid(s: Pick<State, 'map' | 'terrKey' | 'patches' | 'zones'>): Grid {
  if (s.map === lastMap && s.terrKey === lastKey) return lastGrid!;
  let m = GRIDS.get(s.map);
  if (!m) GRIDS.set(s.map, (m = new Map()));
  let g = m.get(s.terrKey);
  if (!g) {
    if (m.size >= GRID_CACHE) for (const k of m.keys()) { if (k !== '') { m.delete(k); break; } }
    g = makeGrid(s);
    m.set(s.terrKey, g);
  }
  lastMap = s.map; lastKey = s.terrKey; lastGrid = g;
  return g;
}

function makeGrid(s: Pick<State, 'map' | 'terrKey' | 'patches' | 'zones'>): Grid {
  const { map } = s; const { w, h } = map; const n = w * h;
  const type = map.type.slice(); const tags = map.tags.slice(); const elev = map.elev.slice();
  let fort: Uint8Array | null = null; const veil = new Uint8Array(n); const raised = new Int8Array(n); const quiet = quietMask(s.zones, n);
  const still = (z: State['zones'][number] | undefined): number => (quiet && z ? wards(z) : 0);
  // What makes a square Difficult, and then, `n` further on, Slippery. Several makers of one square stand in `causes`.
  const cause = new Uint8Array(2 * n); let causes: Map<number, number[]> | null = null;
  const made = (k: number, m: number, first: boolean): void => { if (first) { cause[k] = m; return; } causes ??= new Map(); const l = causes.get(k); if (l) l.push(m); else causes.set(k, [m]); };
  for (let i = 0; i < n; i++) if (tags[i] & (TAG.difficult | TAG.slippery)) {
    const icy = (tags[i] & (TAG.natural | TAG.slippery)) === (TAG.natural | TAG.slippery) || (map.feat[i] >= 0 && map.features[map.feat[i]].sem?.includes('ice')), m = (tags[i] & TAG.natural ? CAUSE.natural : 0) | (icy ? CAUSE.ice : 0);
    // Slippery ground of the map is caused by the terrain, whatever its material (2920, R-74).
    cause[i] = m; cause[i + n] = m | (tags[i] & TAG.slippery ? CAUSE.natural : 0);
  }
  // A Webbed Section of the map, and what is Difficult Terrain under it as well: the floor of the Ravine (12256, 12277).
  for (const [k, f] of map.features.entries()) if (f.sem?.includes('web')) for (const c of f.cells) if (map.feat[c] === k && tags[c] & TAG.difficult) {
    made(c, cause[c] | CAUSE.web, true);
    for (const [j, x] of map.features.entries()) if (j < k && x.tags & TAG.difficult && !x.sem?.includes('web') && x.cells.includes(c)) made(c, x.tags & TAG.natural ? CAUSE.natural : 0, false);
  }
  for (const p of s.patches) { const hush = still(quiet && p.zone !== undefined ? s.zones.find((z) => z.id === p.zone) : undefined); const why = (p.cause ?? 0) | ((p.addTags ?? 0) & TAG.natural ? CAUSE.natural : 0) | (((p.addTags ?? 0) & (TAG.natural | TAG.slippery)) === (TAG.natural | TAG.slippery) ? CAUSE.ice : 0); for (const c of p.cells) {
    if (c < 0 || c >= n || (hush && quiet![c] & hush)) continue;
    if (causes && p.clearTags) { if (p.clearTags & TAG.difficult) (causes as Map<number, number[]>).delete(c); if (p.clearTags & TAG.slippery) (causes as Map<number, number[]>).delete(c + n); }
    if (p.addTags && p.addTags & TAG.difficult) made(c, why, !(tags[c] & TAG.difficult && !((p.clearTags ?? 0) & TAG.difficult)));
    if (p.addTags && p.addTags & TAG.slippery) made(c + n, why, !(tags[c] & TAG.slippery && !((p.clearTags ?? 0) & TAG.slippery)));
    // Type 0 opens the square, as a door does. Any other type obstructs, and the most obstructive type stands (882, 941).
    if (p.type !== undefined) type[c] = p.type === T_OPEN ? T_OPEN : Math.max(type[c], p.type);
    if (p.clearTags) tags[c] &= ~p.clearTags;
    if (p.addTags) tags[c] |= p.addTags;
    if (p.elev !== undefined) { elev[c] = p.elev; if (p.type !== undefined && p.type >= T_IMPASSABLE) raised[c] = p.elev; }
    if (p.wall) (fort ??= new Uint8Array(n))[c] |= p.wall;
  } }
  let murk: Uint8Array | null = null; let feat = map.feat;
  for (const p of s.patches) if (p.raze) { if (feat === map.feat) feat = map.feat.slice(); for (const c of p.cells) feat[c] = -1; }
  for (const z of s.zones) if (shapes(z)) { const hush = still(z); for (const c of z.cells) {
    if (c < 0 || c >= n || (hush && quiet![c] & hush)) continue;
    if (z.hazard) tags[c] |= TAG.dangerous;
    if (z.off) continue;
    if (z.cover) tags[c] |= TAG.cover;
    if (z.v?.noLos) veil[c] |= z.v.noLos === 3 ? SOLID | GIVES : z.v.noLos === 4 ? SHEET : z.v.noLos === 5 ? NIGHT : VEIL;
    if (z.v?.noLos === 2) (murk ??= new Uint8Array(n))[c] = 1;
  } }
  const low = elev.slice(); const top = elev.slice();
  const body = new Uint8Array(n); const hide = new Uint8Array(n); const ice = new Uint8Array(n); const base = new Uint8Array(n);
  const heights = new Set<number>(); let flat = true;
  for (let i = 0; i < n; i++) {
    const t = type[i]; const g = tags[i]; const f = feat[i] >= 0 ? map.features[feat[i]] : undefined;
    if (elev[i] !== 0 || g & TAG.pit) flat = false;
    if (elev[i] > 0 && t < T_IMPASSABLE && f && f.type >= T_IMPASSABLE) { body[i] = f.type; heights.add(elev[i]); }
    if (t >= T_IMPASSABLE && !(g & TAG.pit)) {
      // The height of the top above the ground, from the patch that raised it or from `Feature.h`. `elev` then holds it too.
      const tall = raised[i] > 0 ? raised[i] : f && f.type === t && map.type[i] === t && f.h && f.h > 0 ? f.h : 0;
      if (tall && elev[i] === tall) low[i] = raised[i] > 0 ? map.elev[i] : 0;
      // A low obstacle without a stated height stands 1" above its square (12221).
      top[i] = tall ? Math.min(Math.max(tall, elev[i]), NO_TOP - 1) : t === T_BLOCKING ? NO_TOP : elev[i] + 1;
    }
    if (t === T_COVER || g & TAG.cover) hide[i] = 1;
    if ((g & TAG.slippery && (g & TAG.natural || cause[i + n] & CAUSE.ice)) || (g & TAG.difficult && cause[i] & CAUSE.ice) || f?.sem?.includes('ice')) ice[i] = 1;
    base[i] = (t === T_BLOCKING ? SOLID | GIVES : t === T_IMPASSABLE ? (g & TAG.pit ? 0 : GIVES) : t === T_COVER ? DEPTH | GIVES : 0) | veil[i];
  }
  const bodies = [...heights].sort((p, q) => p - q);
  const lk = [base];
  // With k bodies above the lower end, the k tallest are met from the side, and the rest are floors beneath the line.
  for (let k = 1; k <= bodies.length; k++) {
    const from = bodies[bodies.length - k]; const a = base.slice();
    for (let i = 0; i < n; i++) if (body[i] && elev[i] >= from) a[i] |= body[i] === T_BLOCKING ? SOLID | GIVES : GIVES;
    lk.push(a);
  }
  return { map, key: s.terrKey, w, h, n, type, tags, elev, feat, low, top, body, hide, ice, cause, causes, murk, wards: fort, walls: [], flat, bodies, lk, seen: lk.map(() => null), lines: linesFor(w, h), fields: new Map() };
}
/** Blocking Terrain, or open ground that counts as it for LOS, Cover, and areas (11613): nobody can aim at the square, whichever of the two it is. */
export const asWall = (g: Grid, q: Sq): boolean => (g.lk[0][q] & SOLID) !== 0;
/** '1 2' as bits, for `TerrainPatch.wall`. */
export const tierBits = (l: string): number => l.split(' ').reduce((m, t) => m | 1 << Number(t), 0);
/** The board as the sight lines and areas of a Power of this Tier find it: what is a wall for them alone is Blocking Terrain there. For nothing else: its `type` stays what it is. */
export function walled(g: Grid, tier: number): Grid {
  const m = g.wards;
  if (m === null || tier < 0) return g;
  const hit = g.walls[tier];
  if (hit) return hit;
  const on: Sq[] = [];
  for (let i = 0; i < g.n; i++) if (m[i] >> tier & 1) on.push(i);
  // Tiers with the same walls share one board.
  const same = g.walls.find((x, t) => x && m.every((k) => (k >> t & 1) === (k >> tier & 1)));
  return (g.walls[tier] = !on.length ? g : same ?? { ...g, wards: null, walls: [], shut: new Set(on), lk: g.lk.map((l) => { const a = l.slice(); for (const c of on) a[c] |= SOLID | GIVES; return a; }), seen: g.lk.map(() => null) });
}
/** A Grid for a bare map, for setup and tests. */
export const gridOf = (map: MapData): Grid => grid({ map, terrKey: '', patches: [], zones: [] });

/* ------------------------------------------------------------------ height */

/** Height of the surface that supports a footprint: the highest square beneath it (945). */
export function level(g: Grid, sq: Sq, sz: SizeCode): number {
  if (g.flat) return 0;
  if (sz < 2) return g.elev[sq];
  let e = -128;
  for (const o of footprint(g.w, sz)) if (g.elev[sq + o] > e) e = g.elev[sq + o];
  return e;
}
/** Higher elevation: at least 2" above the other combatant (947). */
export const higher = (az: number, bz: number): boolean => az - bz >= 2;
/** HP lost in a fall: 1 for every full 1" beyond the first (1419). */
export const fallLoss = (inches: number): number => (inches > 1 ? inches - 1 : 0);

/**
 * How a footprint stands at `sq`: 0 it cannot be there, 1 it stands, 2 it is partly over a drop, so it may pass but not stop.
 * Every square must be on the board, and be neither Impassable nor Blocking (1321). Squares may differ by 1" only on stairs or a slope.
 * The floor of a pit is a surface for someone who is already in it, so a footprint wholly in a pit stands.
 */
export function stance(g: Grid, sq: Sq, sz: SizeCode): 0 | 1 | 2 {
  if (!onBoard(g.w, g.h, sq, sz)) return 0;
  if (sz < 2) return g.type[sq] < T_IMPASSABLE || (g.type[sq] === T_IMPASSABLE && g.tags[sq] & TAG.pit) ? 1 : 0;
  let lo = 127; let hi = -128; let ramp = false; let pits = 0; const f = footprint(g.w, sz);
  for (const o of f) {
    const c = sq + o; const e = g.elev[c];
    if (g.type[c] >= T_IMPASSABLE) { if (g.type[c] === T_IMPASSABLE && g.tags[c] & TAG.pit) pits++; else return 0; }
    if (e < lo) lo = e; if (e > hi) hi = e;
    if (g.tags[c] & TAG.stair) ramp = true;
  }
  if (pits) return pits === f.length && lo === hi ? 1 : 0;
  return hi === lo || (ramp && hi - lo === 1) ? 1 : 2;
}
/** Whether any square of the footprint is a chasm or a pit. */
export function inPit(g: Grid, sq: Sq, sz: SizeCode): boolean {
  if (g.flat) return false;
  for (const o of footprint(g.w, sz)) if (g.tags[sq + o] & TAG.pit) return true;
  return false;
}
/** Whether whoever stays in the air at height `z` would overlap Impassable Terrain: a chasm, or an obstacle on whose upper surface they are not (937, R-255). */
export const overlaps = (g: Grid, sq: Sq, sz: SizeCode, z: number): boolean => footprint(g.w, sz).some((o) => g.type[sq + o] >= T_IMPASSABLE && (!!(g.tags[sq + o] & TAG.pit) || g.top[sq + o] !== z));
/** Whether any part of the footprint is over a pit whose own rule takes whoever falls into it, as the Chasm does (13052). Nobody ever stands there, so whoever is at such a place is in the air, however deep the floor is drawn. */
export function bottomless(g: Grid, sq: Sq, sz: SizeCode): boolean {
  if (g.flat) return false;
  for (const o of footprint(g.w, sz)) if (g.tags[sq + o] & TAG.pit && g.map.features[g.feat[sq + o]]?.fall) return true;
  return false;
}
/**
 * The squares of a footprint that hold whoever is there at the height of its surface: all of them where it stands, and otherwise only the highest ones. What lies on
 * the ground beneath a half that is beyond an edge is not "at their elevation" (836), and the floor of a pit is not beside its rim.
 */
export function feet(g: Grid, sq: Sq, sz: SizeCode): Sq[] {
  const l = cellsOf(g.w, sq, sz);
  if (sz < 2 || g.flat || stance(g, sq, sz) === 1) return l;
  const z = level(g, sq, sz), up = l.filter((c) => g.elev[c] >= z), rim = up.filter((c) => !(g.tags[c] & TAG.pit));
  return rim.length ? rim : up;
}
/**
 * The one meaning of "down in a pit": the nearest legal space may then be on its floor (1321, R-337). It goes by the tag of the map, and not by how deep the floor is
 * drawn, as no depth is printed for some (13012): everything under the footprint is pit, or a wall that has risen in it, and the combatant is on the floor or below
 * the rim, which is at height 0. Whoever is above a pit, or partly on its rim, is not down in it. A flight at the height of the rim is the caller's to exclude.
 */
export function sunk(g: Grid, sq: Sq, sz: SizeCode, z: number): boolean {
  if (g.flat || !onBoard(g.w, g.h, sq, sz) || bottomless(g, sq, sz)) return false;
  let pit = false; let floor = -128;
  for (const o of footprint(g.w, sz)) {
    const c = sq + o; const solid = g.type[c] >= T_IMPASSABLE;
    if (g.tags[c] & TAG.pit || (solid && g.map.tags[c] & TAG.pit)) { pit = true; const e = (g.type[c] === T_IMPASSABLE && g.tags[c] & TAG.pit ? g : g.map).elev[c]; if (e > floor) floor = e; } else if (!solid) return false;
  }
  return pit && (z < 0 || z <= floor);
}
/** Whether a footprint may legally end at `sq`, as far as terrain goes: on the board, on one surface, and on nothing Impassable or Blocking (627, 1321). */
export const fits = (g: Grid, sq: Sq, sz: SizeCode): boolean => stance(g, sq, sz) === 1 && !inPit(g, sq, sz);

/* --------------------------------------------------------------- occupancy */

/**
 * Who stands where. Built once for a position, and patched with `occLift` and `occPut` while someone moves.
 * Each square of the map holds one combatant at most, whatever the heights, as it has one standing surface (R-32).
 */
export interface Occ {
  /** Combatant on each square, or -1. */
  who: Int16Array;
  /** By uid: the bits below. */
  info: Int32Array;
  /** By uid: top-left square, or -1 when not on the board. */
  at: Int16Array;
  /** By uid: elevation, or GROUND for whoever stands on the surface. Read it with `zOf`. */
  z: Int8Array;
  /** Squares held by a marker that may not be entered (1331). */
  marks: Sq[];
}
/** Bits 0 and 1 of `Occ.info` hold the SizeCode, and bits from 8 the team. */
export const OCC = {
  /** Prone or Knocked Out: gives no Cover to those behind (803). */
  low: 4,
  /** Hidden: enemies may move through (1892). */
  hidden: 8,
} as const;
/** In `Occ.z`: on the surface, whatever its height. */
export const GROUND = -128;
/**
 * Inches of height that a combatant takes up above its elevation. The text gives footprints but no body heights, and tells squares at the same map
 * coordinate apart by elevation level (882, 961), so a combatant is in the way only at its own level.
 */
export const BODY = 1;
/** Elevation of a combatant on the board: its own, or that of the surface beneath it when that is higher. */
export function zOf(g: Grid, o: Occ, u: Uid): number {
  const f = level(g, o.at[u], (o.info[u] & 3) as SizeCode);
  return o.z[u] > f ? o.z[u] : f;
}
export const teamOf = (info: number): number => info >> 8;
/** Combatants on the same team are allies. Sides 0, 1, and 2, and 3 upward for Groups that are hostile to all (7612). */
export function teamFor(s: Pick<State, 'groups'>, u: { side: number; group: number }): number {
  if (u.side === 2) for (const q of s.groups) if (q.n === u.group && q.hostileToAll) return 3 + q.n;
  return u.side;
}
/** Objects that nobody may stand on or walk through until they are picked up, claimed, or removed (1321, 1331). Set `x.pass` when an object's own rule allows it. */
export const markerBlocks = (o: Obj): boolean => !o.gone && o.held < 0 && o.sq >= 0 && o.kind !== 'light' && o.x?.pass !== true;

/** A combatant takes up no space when it is off the board, when `none` says so (8669), or when `x.nospace` or `x.inert` (14126) is set. */
export function buildOcc(s: Pick<State, 'map' | 'units' | 'objs' | 'groups'>, blocks: (o: Obj) => boolean = markerBlocks, none?: (u: number) => boolean): Occ {
  const { w, h } = s.map; const n = s.units.length;
  const o: Occ = { who: new Int16Array(w * h).fill(-1), info: new Int32Array(n), at: new Int16Array(n).fill(-1), z: new Int8Array(n).fill(GROUND), marks: [] };
  for (let i = 0; i < n; i++) {
    const u = s.units[i]; let bits: number = u.sz | (u.hp <= 0 ? OCC.low : 0);
    for (let k = 0; k < u.cond.length; k++) { const c = u.cond[k].c; if (c === 'prone' || c === 'knockedOut') bits |= OCC.low; else if (c === 'hidden') bits |= OCC.hidden; }
    o.info[i] = bits | (teamFor(s, u) << 8);
    if (u.at === 'in' && u.sq >= 0 && !u.still && !(u.x && (u.x.nospace || u.x.inert)) && !none?.(i)) occPut(w, o, i, u.sq, u.z);
  }
  for (const b of s.objs) if (blocks(b)) { if (b.cells) for (const c of b.cells) o.marks.push(c); else o.marks.push(b.sq); }
  return o;
}
/** Puts a combatant on the board at `sq`, on the surface unless `z` says that it is in the air. */
export function occPut(w: number, o: Occ, u: Uid, sq: Sq, z: number = GROUND): void {
  o.at[u] = sq; o.z[u] = z;
  for (const d of footprint(w, (o.info[u] & 3) as SizeCode)) o.who[sq + d] = u;
}
/** Takes a combatant off the board. */
export function occLift(w: number, o: Occ, u: Uid): void {
  if (o.at[u] < 0) return;
  for (const d of footprint(w, (o.info[u] & 3) as SizeCode)) if (o.who[o.at[u] + d] === u) o.who[o.at[u] + d] = -1;
  o.at[u] = -1;
}
/** An occupancy with nobody on it, for setup and tests. */
export const emptyOcc = (w: number, h: number, units = 0): Occ => ({ who: new Int16Array(w * h).fill(-1), info: new Int32Array(units), at: new Int16Array(units).fill(-1), z: new Int8Array(units).fill(GROUND), marks: [] });
/** Combatants with at least one square among `cells`, in uid order. An area affects each of them once (743). */
export function unitsIn(o: Occ, cells: readonly Sq[]): Uid[] {
  const out: Uid[] = [];
  for (const c of cells) { const u = o.who[c]; if (u >= 0 && !out.includes(u)) out.push(u); }
  return out.sort((a, b) => a - b);
}
/** Whether a footprint shares no square of the map with anyone but `self`, at any height, and overlaps no closed marker. */
export function isFree(w: number, o: Occ, sq: Sq, sz: SizeCode, self: Uid = -1): boolean {
  for (const d of footprint(w, sz)) {
    const u = o.who[sq + d];
    if (u >= 0 && u !== self) return false;
    if (o.marks.length && o.marks.includes(sq + d)) return false;
  }
  return true;
}

/* --------------------------------------------------------------------- LOS */

/** Result of one sight line on terrain alone. The order matters: a higher number is better for the source. */
export const SIGHT = { blocked: 1, veiled: 2, depth: 3, cover: 4, clear: 5 } as const;
/** Senses and rules that change what a sight line meets (812). Bits. */
export const EYES = {
  /** May draw LOS through Cover Terrain, which still gives Cover (4245, 7726). */
  through: 1,
  /** Ignores Cover from Cover Terrain and from areas that provide Cover, but not from solid features or combatants (8474). */
  noArea: 2,
  /** Ignores Cover from combatants in the way. */
  noUnits: 4,
  /** Sees through fog, smoke, and other effects that block LOS (4303). */
  noVeil: 8,
  /** Sees through magical Darkness that blocks LOS, within the range of their Superior Darkvision (8859). */
  noNight: 16,
} as const;

/** Two squares that touch at a corner of the line, of which one at least is such an effect. */
const SHUT = 64;
const verdict = (m: number): number => (m & SOLID ? 1 : m & VEILS ? 2 : m & DEPTH ? 3 : m & GIVES ? 4 : 5);
/** One line, worked out in full. The two ends are never counted, except where an effect takes all sight away. */
function trace(g: Grid, lk: Uint8Array, a: Sq, b: Sq): number {
  const v = traced(g, lk, a, b);
  return v > 2 && g.murk !== null && g.murk[a] | g.murk[b] ? 2 : v;
}
function traced(g: Grid, lk: Uint8Array, a: Sq, b: Sq): number {
  const L = g.lines; const id = lineId(L, a, b); let m = 0; let t = 0;
  // "Except to or from a combatant standing in it" (RC532 6251): the rest of the wall hides nothing from there.
  const keep = (lk[a] | lk[b]) & SHEET ? ~SHEET : -1;
  for (let i = L.at[id], e = L.at[id + 1]; i < e; i++) m |= lk[a + L.cells[i]] & keep;
  if (m & SOLID) return 1;
  for (let i = L.cat[id], e = L.cat[id + 1]; i < e; i += 2) { const p = lk[a + L.corners[i]] & keep; const q = lk[a + L.corners[i + 1]] & keep; if (p & q & SOLID) return 1; t |= p | q; if (p & (SOLID | SHEET) && q & (SOLID | SHEET)) t |= SHUT; }
  return verdict(m | (t & GIVES) | (t & SHUT ? SHEET : 0));
}
/** One line that also ignores the squares of two footprints (802, "outside their own spaces"), with the senses in `eyes`. */
function traceOwn(g: Grid, lk: Uint8Array, a: Sq, b: Sq, pa: Sq, na: number, pb: Sq, nb: number, eyes: number): number {
  const L = g.lines; const id = lineId(L, a, b); let m = 0;
  const own = (c: Sq): boolean => {
    const x = L.x[c]; const y = L.y[c];
    return (x >= L.x[pa] && x < L.x[pa] + na && y >= L.y[pa] && y < L.y[pa] + na) || (x >= L.x[pb] && x < L.x[pb] + nb && y >= L.y[pb] && y < L.y[pb] + nb);
  };
  const inside = (sq: Sq, n: number): boolean => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (lk[sq + y * g.w + x] & SHEET) return true; return false; };
  const keep = inside(pa, na) || inside(pb, nb) ? ~SHEET : -1;
  const at = (c: Sq): number => {
    if (own(c)) return 0;
    let k = lk[c];
    if (k & DEPTH && eyes & EYES.noArea) k &= ~GIVES;
    if (eyes & EYES.through) k &= ~DEPTH;
    if (eyes & EYES.noNight) k &= ~NIGHT;
    return eyes & EYES.noVeil ? k & ~VEILS : k & keep;
  };
  for (let i = L.at[id], e = L.at[id + 1]; i < e; i++) m |= at(a + L.cells[i]);
  for (let i = L.cat[id], e = L.cat[id + 1]; i < e; i += 2) { const p = at(a + L.corners[i]); const q = at(a + L.corners[i + 1]); if (p & q & SOLID) return 1; m |= (p | q) & GIVES; if (p & (SOLID | SHEET) && q & (SOLID | SHEET)) m |= SHEET; }
  if (g.murk !== null && !(eyes & EYES.noVeil) && g.murk[a] | g.murk[b]) m |= VEIL;
  return verdict(m);
}
/** How many bodies rise above height `low`. */
function above(g: Grid, low: number): number {
  let k = 0;
  for (let i = g.bodies.length - 1; i >= 0 && g.bodies[i] > low; i--) k++;
  return k;
}
/**
 * Terrain on the sight line between two square centres, cached: one of SIGHT. `low` is the lower of the two ends' elevations.
 * It works the same in both directions (680). Height does not matter by itself (955): it only decides whether a raised surface with a solid body
 * is a floor beneath the line or lies across it (684, 690).
 */
export function sight(g: Grid, a: Sq, b: Sq, low = 0): number {
  const k = g.bodies.length === 0 ? 0 : above(g, low);
  let t = g.seen[k];
  if (t === null) t = g.seen[k] = new Uint8Array(g.n * g.n);
  const i = a * g.n + b; const v = t[i];
  if (v !== 0) return v;
  return (t[i] = t[b * g.n + a] = trace(g, g.lk[k], a, b));
}
/** Square-to-square LOS, for points, origins, and objects. Heights default to the surfaces. Combatants never block LOS. */
export const losSq = (g: Grid, a: Sq, b: Sq, az: number = g.elev[a], bz: number = g.elev[b]): boolean => sight(g, a, b, az < bz ? az : bz) >= SIGHT.cover;
/** Whether an Area of Effect gets from its origin to a square. Only Blocking Terrain and solid floors stop it (739). */
export const areaReaches = (g: Grid, origin: Sq, to: Sq, z: number = g.elev[origin]): boolean => sight(g, origin, to, z < g.elev[to] ? z : g.elev[to]) !== SIGHT.blocked;

export type LosBy = '' | 'blocking' | 'veil' | 'depth' | 'terrain' | 'space' | 'unit';
/**
 * LOS and Cover together. `by` says what blocks the line or gives the Cover. A result of 'unit' means that nothing but a combatant gives it, and
 * that Cover never counts for Hidden (814). To ask about Hidden, pass no occupancy.
 */
export interface Los { readonly ok: boolean; readonly cover: boolean; readonly by: LosBy; readonly why: string }
const los_ = (ok: boolean, cover: boolean, by: LosBy, why: string): Los => Object.freeze({ ok, cover, by, why });
export const LOS: Record<LosBy, Los> = {
  '': los_(true, false, '', ''),
  blocking: los_(false, false, 'blocking', 'Blocking Terrain is in the way.'),
  veil: los_(false, false, 'veil', 'An effect blocks Line of Sight through that area.'),
  depth: los_(false, false, 'depth', 'Cover Terrain is in the way.'),
  terrain: los_(true, true, 'terrain', 'Terrain on the sight line gives Cover.'),
  space: los_(true, true, 'space', 'The target stands in Cover.'),
  unit: los_(true, true, 'unit', 'A combatant on the sight line gives Cover.'),
};
const NOT = [LOS.blocking, LOS.blocking, LOS.veil, LOS.depth];

/** The first combatant whose space the line crosses and who gives Cover to a target of size `sz` (803): not Prone, not Knocked Out, and at least as large. */
function unitBetween(g: Grid, o: Occ, a: Sq, b: Sq, sz: SizeCode, ua: Uid, ub: Uid): Uid {
  const L = g.lines; const id = lineId(L, a, b);
  for (let i = L.at[id], e = L.at[id + 1]; i < e; i++) {
    const u = o.who[a + L.cells[i]];
    if (u >= 0 && u !== ua && u !== ub && !(o.info[u] & OCC.low) && (o.info[u] & 3) >= sz) return u;
  }
  return -1;
}
/** A footprint of more than one square that holds something a sight line would notice, so that its own squares must be left out. */
function dirty(g: Grid, lk: Uint8Array, sq: Sq, sz: SizeCode): boolean {
  if (sz < 2) return false;
  for (const o of footprint(g.w, sz)) if (lk[sq + o]) return true;
  return false;
}
/** Result of the last `scan`. */
let sFrom: Sq = -1; let sTo: Sq = -1; let sDist = 0;
/**
 * Checks every pair of squares within `max`, and keeps the one that gives the target the least Cover, then the shortest (608).
 * `any` stops at the first pair without Cover, when nobody asks which pair it was. `weigh` has the last word on Cover: see `aim`.
 */
function scan(g: Grid, a: Sq, asz: SizeCode, az: number, b: Sq, bsz: SizeCode, bz: number, o: Occ | null, ua: Uid, ub: Uid, eyes: number, max: number, melee: boolean, any: boolean, weigh: Weigh | null = null): Los {
  const { w } = g; const k = g.bodies.length === 0 ? 0 : above(g, az < bz ? az : bz); const lk = g.lk[k];
  const slow = eyes !== 0 || dirty(g, lk, a, asz) || dirty(g, lk, b, bsz);
  const near = bands(w, a, asz, az, b, bsz, bz) <= 1;
  const fa = footprint(w, asz); const fb = footprint(w, bsz); const na = SIDE[asz]; const nb = SIDE[bsz];
  let best: Los | null = null; let rank = 0; let bad = SIGHT.blocked as number;
  // `weigh` may lead to another scan, so the result is written down last.
  let from: Sq = -1; let to: Sq = -1; let dist = 0;
  pairs: for (const oa of fa) for (const ob of fb) {
    const p = a + oa; const q = b + ob;
    const d = melee ? bandsFlat(w, p, 1, q, 1) : distSq(w, p, q);
    if (d > max) continue;
    // Leaving squares out can only improve a line, so a clear one needs no second look.
    let c = sight(g, p, q, az < bz ? az : bz);
    const by = melee && near && d <= 1 && g.murk !== null ? eyes | EYES.noVeil : eyes;
    if ((slow || by !== eyes) && c !== SIGHT.clear) c = traceOwn(g, lk, p, q, a, na, b, nb, by);
    if (c < SIGHT.cover) { if (c > bad) bad = c; continue; }
    const r = c === SIGHT.cover ? LOS.terrain : g.hide[q] && !near && !(eyes & EYES.noArea) ? LOS.space : o !== null && !(eyes & EYES.noUnits) && unitBetween(g, o, p, q, bsz, ua, ub) >= 0 ? LOS.unit : LOS[''];
    const v = (weigh === null ? r.cover : weigh(r, q)) ? 1 : 2;
    if (v > rank || (v === rank && d < dist)) { best = r; rank = v; from = p; to = q; dist = d; if (any && v === 2) break pairs; }
  }
  sFrom = from; sTo = to; sDist = dist;
  return best ?? NOT[bad];
}
/**
 * LOS and Cover from one combatant to another (670 to 818). A point or an object is a footprint of Size 1.
 *
 * `o` is the occupancy when combatants in the way matter, or null. `ua` and `ub` are the source and the target, who never block themselves: by default,
 * whoever stands on `a` and `b`. Pass them when either is only imagined at that square. Darkness is not terrain and is not counted here.
 */
export function los(g: Grid, a: Sq, asz: SizeCode, az: number, b: Sq, bsz: SizeCode, bz: number, o: Occ | null = null, ua: Uid = -1, ub: Uid = -1, eyes = 0): Los {
  if (o !== null) { if (ua < 0) ua = o.who[a]; if (ub < 0) ub = o.who[b]; }
  if (asz > 1 || bsz > 1 || eyes !== 0) return scan(g, a, asz, az, b, bsz, bz, o, ua, ub, eyes, 32767, false, true);
  const c = sight(g, a, b, az < bz ? az : bz);
  if (c < SIGHT.cover) return NOT[c];
  if (c === SIGHT.cover) return LOS.terrain;
  if (g.hide[b] !== 0 && bands(g.w, a, asz, az, b, bsz, bz) > 1) return LOS.space;
  return o !== null && unitBetween(g, o, a, b, bsz, ua, ub) >= 0 ? LOS.unit : LOS[''];
}
export interface Aim extends Los { from: Sq; to: Sq; dist: Half }
/** Does a target have Cover in square `to`, whatever the line there says: Darkness, areas that move, and rules that ignore Cover (791, 801, 812)? */
export type Weigh = (line: Los, to: Sq) => boolean;
/**
 * The pair of squares to use for a ranged attack or Power (608, 678): within `max`, with LOS, then the least Cover, then the shortest.
 * When no pair qualifies, `ok` is false, and `why` says whether range or sight is the reason. `weigh` judges the Cover of each pair by more than the
 * terrain and the combatants on its line.
 */
export function aim(g: Grid, a: Sq, asz: SizeCode, az: number, b: Sq, bsz: SizeCode, bz: number, max: Half, o: Occ | null = null, ua: Uid = -1, ub: Uid = -1, eyes = 0, weigh: Weigh | null = null): Aim {
  if (o !== null) { if (ua < 0) ua = o.who[a]; if (ub < 0) ub = o.who[b]; }
  const d = distHalf(g.w, a, asz, b, bsz);
  if (d > max) return { ok: false, cover: false, by: '', why: 'Out of range.', from: -1, to: -1, dist: d };
  const r = scan(g, a, asz, az, b, bsz, bz, o, ua, ub, eyes, max, false, false, weigh);
  return { ok: r.ok, cover: r.cover, by: r.by, why: r.why, from: sFrom, to: sTo, dist: r.ok ? sDist : d };
}
/** Whether a melee attack with this melee distance can reach (961, 1477, 1479): the square band, the height, and LOS, for one pair of squares. An area without any LOS changes nothing between adjacent squares (4215, R-92). */
export function inMelee(g: Grid, a: Sq, asz: SizeCode, az: number, b: Sq, bsz: SizeCode, bz: number, reach = 1): boolean {
  if (bands(g.w, a, asz, az, b, bsz, bz) > reach) return false;
  if (asz < 2 && bsz < 2) { const low = az < bz ? az : bz; return sight(g, a, b, low) >= SIGHT.cover || (g.murk !== null && bands(g.w, a, asz, az, b, bsz, bz) <= 1 && traced(g, g.lk[g.bodies.length === 0 ? 0 : above(g, low)], a, b) >= SIGHT.cover); }
  return scan(g, a, asz, az, b, bsz, bz, null, -1, -1, 0, reach, true, true).ok;
}
/** Adjacent (935, 961, 17965): overlapping or neighbouring squares, no more than 1" of height between them, and LOS that is not blocked. */
export const adjacent = (g: Grid, a: Sq, asz: SizeCode, az: number, b: Sq, bsz: SizeCode, bz: number): boolean => inMelee(g, a, asz, az, b, bsz, bz, 1);

/* ------------------------------------------------------------------- areas */

/** Sizes in inches, as printed. A `burst` spreads from one square, and an `aura` from every square of a footprint (716). */
export type Shape = { cone: number } | { line: [length: number, width: number] } | { burst: number } | { aura: number } | { rect: [number, number] } | { /** One square thick, in one of 8 directions from its first square (R-10). */ wall: number };
export interface Placement {
  /** Origin square (725). For an area that starts at a combatant, one of their squares. */
  at: Sq;
  /** Cones and lines: any other square on the chosen centreline. */
  dir?: Sq;
  /** Squares and rectangles: which central square the origin is (736). Bit 0 right, bit 1 bottom, and bit 2 turns a rectangle by a quarter. */
  rot?: number;
  /** Elevation of the origin. Default: its surface. */
  z?: number;
  /** Footprint of the combatant at the origin. A cone or a line leaves it out (718), and an Aura measures from all of it (735). */
  self?: { sq: Sq; sz: SizeCode };
  /** The rule says that the area passes through Blocking Terrain. */
  through?: boolean;
}
/**
 * Does an Aura of `r` inches around a footprint cover the square `c`? One of its squares must be near enough and have an unblocked line itself (735, 739). Everything that lays an Aura or asks who is inside goes by this.
 */
export function auraCovers(g: Grid, sq: Sq, sz: SizeCode, z: number, c: Sq, r: number, through = false): boolean {
  const X = g.lines.x; const Y = g.lines.y;
  for (const o of footprint(g.w, sz)) {
    const q = sq + o; const dx = X[c] - X[q]; const dy = Y[c] - Y[q];
    if (dx * dx + dy * dy <= r * r && (through || q === c || areaReaches(g, q, c, z))) return true;
  }
  return false;
}
/**
 * Squares that an area affects, ascending. Measured flat, between square centres, with ties outward (729 to 741). A square is left out when Blocking
 * Terrain or a solid floor stands between it and the origin (739). Cover Terrain, combatants, and height do not matter.
 */
export function areaCells(g: Grid, shape: Shape, p: Placement): Sq[] {
  const { w, h } = g; const X = g.lines.x; const Y = g.lines.y; const out: Sq[] = [];
  const ox = X[p.at]; const oy = Y[p.at]; const z = p.z ?? g.elev[p.at];
  const get = (c: Sq): boolean => c === p.at || !!p.through || areaReaches(g, p.at, c, z);
  if ('rect' in shape) {
    const turn = (p.rot ?? 0) & 4; const a = shape.rect[turn ? 1 : 0]; const b = shape.rect[turn ? 0 : 1];
    // An even side has two central squares: the origin is the left one, or with the bit set the right one.
    const x0 = ox - ((a - 1) >> 1) - (a % 2 === 0 && (p.rot ?? 0) & 1 ? 1 : 0); const y0 = oy - ((b - 1) >> 1) - (b % 2 === 0 && (p.rot ?? 0) & 2 ? 1 : 0);
    for (let y = Math.max(0, y0); y < Math.min(h, y0 + b); y++) for (let x = Math.max(0, x0); x < Math.min(w, x0 + a); x++) if (get(y * w + x)) out.push(y * w + x);
    return out;
  }
  if ('burst' in shape || 'aura' in shape) {
    const r = 'burst' in shape ? shape.burst : shape.aura;
    const from: { sq: Sq; sz: SizeCode } = 'aura' in shape && p.self ? p.self : { sq: p.at, sz: 1 }; const side = SIDE[from.sz] - 1;
    for (let y = Math.max(0, Y[from.sq] - r); y <= Math.min(h - 1, Y[from.sq] + side + r); y++) for (let x = Math.max(0, X[from.sq] - r); x <= Math.min(w - 1, X[from.sq] + side + r); x++) {
      const c = y * w + x;
      if (auraCovers(g, from.sq, from.sz, z, c, r, !!p.through)) out.push(c);
    }
    return out;
  }
  if (p.dir === undefined || p.dir === p.at) return out;
  if ('wall' in shape) { const d = dirOf(w, p.at, p.dir); return d < 0 ? out : (runCells(w, h, p.at, d, shape.wall) ?? out).sort((a, b) => a - b); }
  const vx = X[p.dir] - ox; const vy = Y[p.dir] - oy;
  const cone = 'cone' in shape; const len = cone ? shape.cone : shape.line[0]; const wid = cone ? shape.cone : shape.line[1];
  const r = len + wid; const own = ownSquares(g, p.self);
  for (let y = Math.max(0, oy - r); y <= Math.min(h - 1, oy + r); y++) for (let x = Math.max(0, ox - r); x <= Math.min(w - 1, ox + r); x++) {
    const c = y * w + x;
    if (covers(cone, len, wid, vx, vy, x - ox, y - oy) && !own(c) && get(c)) out.push(c);
  }
  return out;
}
/** Whether a square belongs to the combatant that a cone or a line starts from (718). */
function ownSquares(g: Grid, self: Placement['self']): (c: Sq) => boolean {
  if (!self) return () => false;
  const X = g.lines.x; const Y = g.lines.y; const x = X[self.sq]; const y = Y[self.sq]; const n = SIDE[self.sz];
  return (c) => X[c] >= x && X[c] < x + n && Y[c] >= y && Y[c] < y + n;
}
/** Whether a cone or a line with its centreline along (vx, vy) covers the square that lies (dx, dy) from its origin, ties outward (732, 734). */
function covers(cone: boolean, len: number, wid: number, vx: number, vy: number, dx: number, dy: number): boolean {
  // Along the centreline and across it, both times the length of (vx, vy).
  const vv = vx * vx + vy * vy; const t = dx * vx + dy * vy; const s = dx * vy - dy * vx;
  if (t < 0 || t * t > len * len * vv) return false;
  // A cone is as wide at any distance as it is long there (714). A line is `wid` wide all along (715).
  return cone ? 2 * (s < 0 ? -s : s) <= t : 4 * s * s <= wid * wid * vv;
}
/**
 * Squares where a placed area may have its origin (720, 5281, 7691): within range of the source and in its LOS, by one pair of squares.
 * An origin cannot lie in Blocking Terrain. `max` null means any distance, and `sightless` skips LOS for a rule that ignores it.
 */
export function areaOrigins(g: Grid, a: Sq, asz: SizeCode, az: number, max: Half | null, sightless = false): Sq[] {
  const out: Sq[] = []; const src = cellsOf(g.w, a, asz);
  for (let c = 0; c < g.n; c++) {
    if (g.type[c] === T_BLOCKING || (max !== null && distHalf(g.w, a, asz, c, 1) > max)) continue;
    for (const p of src) if ((max === null || distSq(g.w, p, c) <= max) && (sightless || losSq(g, p, c, az))) { out.push(c); break; }
  }
  return out;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/**
 * One square for each different centreline from an origin, for cones and lines: the nearest square on each ray. Any centreline may be chosen (714, 715),
 * so all of the battlefield counts. A smaller `r` keeps only the rays that meet a square within `r`, for a rough choice.
 */
export function areaDirs(g: Grid, at: Sq, r: number = Math.max(g.w, g.h)): Sq[] {
  const { w, h } = g; const ox = at % w; const oy = (at / w) | 0; const out: Sq[] = [];
  for (let y = Math.max(0, oy - r); y <= Math.min(h - 1, oy + r); y++) for (let x = Math.max(0, ox - r); x <= Math.min(w - 1, ox + r); x++) {
    if (gcd(Math.abs(x - ox), Math.abs(y - oy)) === 1) out.push(y * w + x);
  }
  return out;
}
/**
 * Every pattern that a cone or a line makes around its origin on an endless board. `dx` and `dy` list the squares that some centreline covers, in reading
 * order. Each way holds the centrelines that give one pattern, as pairs, nearest square first, and the squares it covers, as places in that list.
 */
interface Fan { dx: number[]; dy: number[]; ways: { aims: number[]; on: number[] }[] }
const FANS = new Map<string, Fan>();
function fanOf(cone: boolean, len: number, wid: number, span: number): Fan {
  const key = `${cone ? 'cone' : wid}/${len}/${span}`;
  const hit = FANS.get(key);
  if (hit) return hit;
  const F: Fan = { dx: [], dy: [], ways: [] }; const r = len + wid; const by = new Map<string, Fan['ways'][number]>(); const aims: [number, number][] = [];
  // The far corners are the farthest squares: `len` along, and half the width across.
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (4 * (x * x + y * y) <= 4 * len * len + wid * wid) { F.dx.push(x); F.dy.push(y); }
  for (let y = 1 - span; y < span; y++) for (let x = 1 - span; x < span; x++) if (gcd(Math.abs(x), Math.abs(y)) === 1) aims.push([x, y]);
  aims.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1] || a[1] - b[1] || a[0] - b[0]);
  for (const [vx, vy] of aims) {
    const on: number[] = [];
    for (let i = 0; i < F.dx.length; i++) if (covers(cone, len, wid, vx, vy, F.dx[i], F.dy[i])) on.push(i);
    const k = on.join(); const way = by.get(k);
    if (way) way.aims.push(vx, vy); else { const q = { aims: [vx, vy], on }; by.set(k, q); F.ways.push(q); }
  }
  FANS.set(key, F);
  return F;
}
/**
 * Every different way to lay an area from one origin, with the squares of each. Two choices that cover the same squares count once. The centreline of a
 * cone or a line runs through the centre of another square of the battlefield, because `Placement.dir` names one.
 */
export function areaWays(g: Grid, shape: Shape, at: Sq, o: { z?: number; self?: Placement['self']; through?: boolean } = {}): { place: Placement; cells: Sq[] }[] {
  const seen = new Set<string>(); const out: { place: Placement; cells: Sq[] }[] = [];
  const add = (place: Placement, cells: Sq[]): void => { const k = cells.join(); if (cells.length && !seen.has(k)) { seen.add(k); out.push({ place, cells }); } };
  if ('cone' in shape || 'line' in shape) {
    const { w, h } = g; const cone = 'cone' in shape; const F = fanOf(cone, cone ? shape.cone : shape.line[0], cone ? shape.cone : shape.line[1], Math.max(w, h));
    const ox = at % w; const oy = (at / w) | 0; const z = o.z ?? g.elev[at]; const own = ownSquares(g, o.self);
    // Whether a square can be reached does not depend on the centreline, so it is asked once.
    const sq = F.dx.map((dx, i) => { const x = ox + dx; const y = oy + F.dy[i]; const c = y * w + x; return x >= 0 && y >= 0 && x < w && y < h && !own(c) && (c === at || !!o.through || areaReaches(g, at, c, z)) ? c : -1; });
    for (const { aims, on } of F.ways) for (let k = 0; k < aims.length; k += 2) {
      const x = ox + aims[k]; const y = oy + aims[k + 1];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const cells: Sq[] = []; for (const i of on) if (sq[i] >= 0) cells.push(sq[i]);
      add({ at, dir: y * w + x, ...o }, cells);
      break;
    }
  } else if ('wall' in shape) {
    for (let d = 0; d < 8; d++) { const to = stepSq(g.w, g.h, at, 1, d, 1), cells = runCells(g.w, g.h, at, d, shape.wall); if (to >= 0 && cells) out.push({ place: { at, dir: to }, cells: cells.sort((a, b) => a - b) }); }
  } else if ('rect' in shape) {
    const [a, b] = shape.rect;
    for (let r = 0; r < (a === b ? 4 : 8); r++) { const [p, q] = r & 4 ? [b, a] : [a, b]; if (!((r & 1 && p % 2) || (r & 2 && q % 2))) { const place = { at, rot: r, ...o }; add(place, areaCells(g, shape, place)); } }
  } else { const place = { at, ...o }; add(place, areaCells(g, shape, place)); }
  return out;
}
/** A straight run of `n` squares in one of 8 directions, for walls (ruling R-10), or null when it leaves the board. */
export function runCells(w: number, h: number, sq: Sq, dir: number, n: number): Sq[] | null {
  if (stepSq(w, h, sq, 1, dir, n - 1) < 0) return null;
  const out: Sq[] = [];
  for (let i = 0; i < n; i++) out.push(sq + (DY[dir] * w + DX[dir]) * i);
  return out;
}

/* ---------------------------------------------------- straight lines of travel */

/** Terrain costs that a combatant ignores. */
export interface Ease {
  /** Ignores Difficult Terrain of every kind (4859, 7751, 10382). */
  noDifficult: boolean;
  /** Ignores Difficult Terrain tagged Natural (2920, 5090). */
  noNatural: boolean;
  /** Ice Glide: ignores Slippery and Difficult Terrain caused by ice, snow, or frost (7743). */
  iceGlide: boolean;
  /** Water costs nothing extra: a Swim speed or Amphibious (921, 929, 7723). */
  water: boolean;
  /** Shallow Water costs nothing extra (2442). */
  wade: boolean;
  /** Other causes of Difficult Terrain (`easy`) and of Slippery Terrain (`grip`) that are ignored: bits of CAUSE (2442, 2920). */
  easy: number;
  grip: number;
  /** All ground is Difficult Terrain (10337, 10482). */
  rough: boolean;
}
export const NO_EASE: Ease = { noDifficult: false, noNatural: false, iceGlide: false, water: false, wade: false, easy: 0, grip: 0, rough: false };
/** Is everything that makes this square Difficult, or Slippery (`k` = the number of squares on the board), of one of these causes? */
const excused = (g: Grid, c: Sq, k: number, m: number): boolean => m !== 0 && (g.cause[c + k] & m) !== 0 && !g.causes?.get(c + k)?.some((x) => !(x & m));
/** Whether one square costs this combatant double (901, 921, 927). */
export function hardSq(g: Grid, c: Sq, e: Ease): boolean {
  if (e.noDifficult) return false;
  if (e.rough) return true;
  const t = g.tags[c];
  if (!(t & (TAG.difficult | TAG.shallow | TAG.deep))) return false;
  if (t & TAG.difficult && !excused(g, c, 0, e.easy | (e.noNatural ? CAUSE.natural : 0) | (e.iceGlide ? CAUSE.ice : 0))) return true;
  return !!(t & (TAG.shallow | TAG.deep)) && !e.water && !(e.wade && !(t & TAG.deep)) && !(e.noNatural && t & TAG.natural);
}
/** Whether a square that costs double does so for natural reasons or for the weather alone: what the allies of a Trailblazer may ignore (2920). */
export const softSq = (g: Grid, c: Sq, e: Ease): boolean => !e.rough && !(g.tags[c] & TAG.difficult && !excused(g, c, 0, CAUSE.natural | CAUSE.weather)) && !(g.tags[c] & (TAG.shallow | TAG.deep) && !(g.tags[c] & TAG.natural));
/** Whether a square is Slippery Terrain for this combatant (911, 2442, 2920, 7743). */
export const slipSq = (g: Grid, c: Sq, e: Ease): boolean => !!(g.tags[c] & TAG.slippery) && !excused(g, c, g.n, e.grip | (e.iceGlide ? CAUSE.ice : 0));
/** The highest cost of any square under the footprint applies (1335). */
export function hard(g: Grid, sq: Sq, sz: SizeCode, e: Ease): boolean {
  for (const o of footprint(g.w, sz)) if (hardSq(g, sq + o, e)) return true;
  return false;
}

/** A combatant's space, or a point when `sz` is 1. */
export interface Spot { sq: Sq; sz: SizeCode }
/**
 * Compares two positions against a source: positive when `b` is farther than `a`. Uses grid distance (1369). When both overlap the source,
 * the distance between centres decides, so that a target standing on the centre of an area can still be pushed off it.
 */
function farther(w: number, src: Spot, a: Sq, b: Sq, sz: SizeCode): number {
  const da = distHalf(w, src.sq, src.sz, a, sz); const db = distHalf(w, src.sq, src.sz, b, sz);
  if (da !== db || da !== 0) return db - da;
  const cx = cx2(w, src.sq, src.sz); const cy = cy2(w, src.sq, src.sz);
  const far = (s: Sq): number => (cx2(w, s, sz) - cx) ** 2 + (cy2(w, s, sz) - cy) ** 2;
  return far(b) - far(a);
}
export interface LineDir {
  dir: number;
  /** The direction nearest to the straight line between the two centres. Several only when the centres coincide. */
  direct: boolean;
}
/**
 * Directions in which one step takes a footprint away from a source, or toward it (1369: "each square of Push must increase the target's grid distance").
 * All of them qualify, and the controller of the effect chooses. The most direct one comes first.
 */
export function lineDirs(w: number, h: number, t: Spot, src: Spot, away: boolean): LineDir[] {
  const vx = (cx2(w, t.sq, t.sz) - cx2(w, src.sq, src.sz)) * (away ? 1 : -1); const vy = (cy2(w, t.sq, t.sz) - cy2(w, src.sq, src.sz)) * (away ? 1 : -1);
  const out: (LineDir & { m: number })[] = []; let top = -1;
  for (let d = 0; d < 8; d++) {
    // Measured on an endless board, so that a direction toward a battlefield edge is still listed.
    const to = stepSq(w, h, t.sq, t.sz, d);
    const s = vx * DX[d] + vy * DY[d]; const m = s <= 0 && (vx !== 0 || vy !== 0) ? -1 : d & 1 ? s * s : 2 * s * s;
    if (to < 0 ? s <= 0 && (vx !== 0 || vy !== 0) : away ? farther(w, src, t.sq, to, t.sz) <= 0 : farther(w, src, t.sq, to, t.sz) >= 0) continue;
    out.push({ dir: d, direct: false, m }); if (m > top) top = m;
  }
  for (const o of out) o.direct = o.m === top;
  return out.sort((a, b) => Number(b.direct) - Number(a.direct) || b.m - a.m || a.dir - b.dir).map(({ dir, direct }) => ({ dir, direct }));
}

export type ForcedStop =
  | 'done'     // the distance is used up, or the next square would not go the right way
  | 'terrain'  // Impassable or Blocking Terrain: a Collision (1373)
  | 'unit'     // another combatant: a Collision
  | 'edge'     // the battlefield edge: not a Collision (1375)
  | 'marker'   // a marker that may not be overlapped: not a Collision
  | 'rise'     // raised ground that would need a Climb: not a Collision
  | 'ledge'    // could only have stopped partly over a drop, or above or beneath someone, so it stops before that
  | 'drop';    // carried beyond a supporting surface: resolve Falling from the last square (1377)
export interface ForcedRun extends LineDir {
  /** Squares entered in order, by top-left square. Empty when it does not move. */
  path: Sq[];
  /** Where it ends. After a drop, the edge point from which it falls. */
  end: Sq;
  z: number;
  /** Forced movement distance used, terrain costs included (1385). */
  cost: Half;
  stop: ForcedStop;
  collision: boolean;
  /** Combatant struck. */
  hit: Uid;
  /** After a drop: the position beyond the edge, for `fallPlaces`. */
  over: Sq;
  /** From this index of `path` on nothing but the air holds them: they hover, and went over an edge (4289, R-342). */
  up?: number;
  /** Only for whoever hovers: the height at each square of `path`, for a way that a rule ends before its last one. */
  zs?: number[];
}
/** Whoever is moved. With `z` above the surface it is in the air: it stays at that height, meets only what reaches it, and does not fall over an edge (4289, 11946). */
export interface Forced extends Spot { u: Uid; z: number; ease: Ease; /** They hover: over an edge they stay at their height (4289, R-342). */ hover?: boolean; /** It stops short of such a place, which is no Collision (6590). */ short?: (sq: Sq, z: number) => boolean }

/** What the last call of `carry` found: the combatant struck, the height after the step, and whether a surface or the air still holds the footprint. */
const C = { hit: -1, z: 0, held: false, fly: false };
/** What stops a footprint at height `z` from being carried from `at` to `to`, or ''. */
function carry(g: Grid, o: Occ, t: Forced, at: Sq, to: Sq, z: number, air: boolean): ForcedStop | '' {
  C.hit = -1; C.z = z; C.held = air; const down = !air && sunk(g, at, t.sz, z);
  if (to < 0) return 'edge';
  const f = footprint(g.w, t.sz); const from = !air && stairUnder(g, at, t.sz); const ramp = from || (!air && stairUnder(g, to, t.sz)); let rise = false; let top = -128;
  for (const d of f) {
    const c = to + d; const e = g.elev[c]; const pit = g.tags[c] & TAG.pit;
    // Only a combatant in the air can pass above an obstacle, and whoever hovers is in the air beyond the edge, also with only a part of them (R-342). Nobody passes Blocking Terrain, whatever its height (848, 937).
    if (g.type[c] >= T_IMPASSABLE && !pit) { if ((air || t.hover) && g.type[c] !== T_BLOCKING && z >= g.top[c]) continue; return 'terrain'; }
    if (e > z) { if (g.body[c]) return 'terrain'; rise = true; }
    // The floor of a pit holds only whoever is on it already. From the rim it is a drop.
    if (air || (pit && !(down && e === z))) continue;
    // Still on a surface at this level, or on a stair one step down?
    if (e >= z || (e === z - 1 && (from || g.tags[c] & TAG.stair))) C.held = true;
    if (e > top) top = e;
  }
  if (rise && (air || !ramp || level(g, to, t.sz) !== z + 1)) return 'rise';
  if (C.held && !air) C.z = top;
  // Whoever stands lower, as at the foot of the edge that the target goes over, or higher is not in the way (1371, 1377).
  const lo = C.held && ramp ? C.z - 1 : C.z;
  for (const d of f) { const u = o.who[to + d]; if (u >= 0 && u !== t.u) { const q = zOf(g, o, u); if (q > lo - BODY && q < C.z + BODY) { C.hit = u; return 'unit'; } } }
  if (C.held && !air && o.marks.length) for (const d of f) if (o.marks.includes(to + d)) return 'marker';
  return '';
}
const stairUnder = (g: Grid, sq: Sq, sz: SizeCode): boolean => { for (const d of footprint(g.w, sz)) if (g.tags[sq + d] & TAG.stair) return true; return false; };
/** One step of forced movement. Whoever hovers and loses the ground is held by the air at the same height, and is carried on as anybody in the air is. */
function pass(g: Grid, o: Occ, t: Forced, at: Sq, to: Sq, dir: number, z: number, air: boolean): ForcedStop | '' {
  C.fly = air || (!!t.hover && (z > level(g, at, t.sz) || bottomless(g, at, t.sz)));
  const b = shut(g, o, t, at, to, dir, z, C.fly);
  if (b || C.held || !t.hover) return b;
  C.fly = true;
  return shut(g, o, t, at, to, dir, z, true);
}
/** The same as `carry` for one step in a direction. A diagonal needs one open side, as any movement does (1333). */
function shut(g: Grid, o: Occ, t: Forced, at: Sq, to: Sq, dir: number, z: number, air: boolean): ForcedStop | '' {
  if (!(dir & 1)) return carry(g, o, t, at, to, z, air);
  const p = carry(g, o, t, at, stepSq(g.w, g.h, at, t.sz, dir - 1), z, air); const ph = C.hit; const q = carry(g, o, t, at, stepSq(g.w, g.h, at, t.sz, (dir + 1) & 7), z, air); const qh = C.hit;
  const b = carry(g, o, t, at, to, z, air);
  if (b || !p || !q) return b;
  const first = p === 'unit' || p === 'terrain';
  C.hit = first ? ph : qh;
  return first ? p : q;
}
/** One step of forced movement in a direction: what stops it, or '', whom it strikes, and whether anything holds the footprint afterwards. `air` is for the whole movement: it began in the air. */
export function forcedStep(g: Grid, o: Occ, t: Forced, dir: number, air: boolean): { to: Sq; stop: ForcedStop | ''; hit: Uid; held: boolean } {
  const to = stepSq(g.w, g.h, t.sq, t.sz, dir);
  if (to < 0) return { to, stop: 'edge', hit: -1, held: true };
  const stop = pass(g, o, t, t.sq, to, dir, t.z, air);
  return { to, stop, hit: stop === 'unit' ? C.hit : -1, held: C.held };
}
const free = (g: Grid, o: Occ, t: Forced, sq: Sq): boolean => { for (const d of footprint(g.w, t.sz)) { const u = o.who[sq + d]; if (u >= 0 && u !== t.u) return false; } return true; };

/**
 * One straight run of forced movement (1359 to 1381, ruling R-03). With `src`, every square must increase the distance from it (`away`), or decrease it.
 * Without one it is a Slide. Hazards on the way are for the caller to resolve after the run ends (1379).
 */
export function forcedRun(g: Grid, o: Occ, t: Forced, dir: number, max: Half, src: Spot | null = null, away = true): ForcedRun {
  const { w, h } = g; const path: Sq[] = []; const floor = level(g, t.sq, t.sz); const air = t.z > floor || bottomless(g, t.sq, t.sz); let at = t.sq; let z = air ? t.z : floor; let cost = 0; let safe = 0; let safeCost = 0; let safeZ = z;
  let up = -1; const zs: number[] | null = t.hover ? [] : null;
  const end = (stop: ForcedStop, hit: Uid = -1, over: Sq = -1): ForcedRun => {
    // A stop partly over a drop, or in someone's squares, is not a legal position, so go back to the last one (1371).
    const back = safe < path.length;
    path.length = safe; if (zs) zs.length = safe;
    return { dir, direct: true, path, end: safe ? path[safe - 1] : t.sq, z: safeZ, cost: safeCost, stop: back && stop === 'done' ? 'ledge' : stop, collision: stop === 'terrain' || stop === 'unit', hit, over, ...(up >= 0 ? { up } : {}), ...(zs ? { zs } : {}) };
  };
  for (;;) {
    const to = stepSq(w, h, at, t.sz, dir);
    const base = stepHalf(dir);
    if (cost + base > max) return end('done');
    if (to < 0) return end('edge');
    if (src) { const f = farther(w, src, at, to, t.sz); if (away ? f <= 0 : f >= 0) return end('done'); }
    const b = pass(g, o, t, at, to, dir, z, air); const fly = C.fly;
    if (t.short?.(to, C.z)) return end('done');
    if (b) return end(b, C.hit);
    if (!C.held) return end('drop', -1, to);
    const c = !fly && hard(g, to, t.sz, t.ease) ? base * 2 : base;
    if (cost + c > max) return end('done');
    if (fly && !air && up < 0) up = path.length;
    cost += c; at = to; z = C.z; path.push(to); zs?.push(z);
    if ((fly || t.hover || stance(g, to, t.sz) === 1) && free(g, o, t, to)) { safe = path.length; safeCost = cost; safeZ = z; }
  }
}
/** Every run that a Push (`away`) or a Pull may take, the most direct first. The controller of the effect chooses among them (1369). */
export function forcedRuns(g: Grid, o: Occ, t: Forced, src: Spot, max: Half, away: boolean): ForcedRun[] {
  return lineDirs(g.w, g.h, t, src, away).map((d) => ({ ...forcedRun(g, o, t, d.dir, max, src, away), direct: d.direct }));
}
/**
 * Every way of a Push or a Pull whose controller picks each square (1369): the straight runs first, and then the ways that bend. A bent way may turn at
 * any square toward another legal square that leads farther away (or nearer), or over an edge (1377). It ends when the distance is used up, where it runs
 * straight on into terrain or a combatant (1371, 1373), or where no legal square is left. `note` names what a square enters, so that two ways to the same
 * end stay apart when only one of them goes through a hazard.
 */
export function forcedWays(g: Grid, o: Occ, t: Forced, src: Spot, max: Half, away: boolean, note: (sq: Sq) => string = () => ''): ForcedRun[] {
  const { w, h } = g; const floor = level(g, t.sq, t.sz); const air = t.z > floor || bottomless(g, t.sq, t.sz); const seen = new Set<string>(); const out: ForcedRun[] = [];
  const via = (path: Sq[]): string => [...new Set(path.map(note).filter((x) => x))].sort().join();
  const keep = (r: ForcedRun): void => { const k = `${r.end}|${r.stop}|${r.over}|${r.hit}|${via(r.path)}`; if ((r.path.length || r.stop === 'drop') && !seen.has(k)) { seen.add(k); out.push(r); } };
  const runs = forcedRuns(g, o, t, src, max, away);
  runs.forEach(keep);
  if (max < 4) return out.length ? out : runs;
  interface At { at: Sq; z: number; cost: Half; path: Sq[]; dir: number; bent: boolean; safe: number; safeCost: Half; safeZ: number; up: number; zs: number[] | null }
  const been = new Set<string>();
  const go = (p: At): void => {
    const k = `${p.at}|${p.z}|${p.cost}|${p.bent ? 'b' : p.dir}|${p.safe === p.path.length ? '' : `${p.path[p.safe - 1]}/${p.safeCost}`}|${via(p.path)}|${p.up >= 0 ? 'u' : ''}`;
    if (been.has(k)) return;
    been.add(k);
    const end = (stop: ForcedStop, dir: number, hit: Uid = -1, over: Sq = -1): void => {
      const back = p.safe < p.path.length; const path = p.path.slice(0, p.safe);
      keep({ dir, direct: false, path, end: path.length ? path[path.length - 1] : t.sq, z: p.safeZ, cost: p.safeCost, stop: back && stop === 'done' ? 'ledge' : stop, collision: stop === 'terrain' || stop === 'unit', hit, over, ...(p.up >= 0 ? { up: p.up } : {}), ...(p.zs ? { zs: p.zs.slice(0, p.safe) } : {}) });
    };
    let on = false; let far = false; let why: ForcedStop = 'done'; let hit = -1;
    for (const { dir } of lineDirs(w, h, { sq: p.at, sz: t.sz }, src, away)) {
      const base = stepHalf(dir); const to = stepSq(w, h, p.at, t.sz, dir); const bent = p.bent || (p.dir >= 0 && dir !== p.dir);
      if (p.cost + base > max) continue;
      if (to < 0) { if (why === 'done') why = 'edge'; continue; }
      const b = pass(g, o, t, p.at, to, dir, p.z, air); const x = C.hit; const fly = C.fly;
      if (t.short?.(to, C.z)) continue;
      if (b) { if (p.bent && dir === p.dir && (b === 'terrain' || b === 'unit')) end(b, dir, x); if (why !== 'terrain' && why !== 'unit' && (why === 'done' || b === 'terrain' || b === 'unit')) { why = b; hit = x; } continue; }
      if (!C.held) { on = true; if (bent) end('drop', dir, -1, to); continue; }
      const cost = p.cost + (!fly && hard(g, to, t.sz, t.ease) ? base * 2 : base); const z = C.z;
      if (cost > max) { far = true; continue; }
      on = true;
      const path = [...p.path, to]; const safe = (fly || t.hover || stance(g, to, t.sz) === 1) && free(g, o, t, to);
      go({ at: to, z, cost, path, dir, bent, safe: safe ? path.length : p.safe, safeCost: safe ? cost : p.safeCost, safeZ: safe ? z : p.safeZ, up: fly && !air && p.up < 0 ? p.path.length : p.up, zs: p.zs && [...p.zs, z] });
    }
    if (!on && p.bent) end(far ? 'done' : why, p.dir, far ? -1 : hit);
  };
  go({ at: t.sq, z: air ? t.z : floor, cost: 0, path: [], dir: -1, bent: false, safe: 0, safeCost: 0, safeZ: air ? t.z : floor, up: -1, zs: t.hover ? [] : null });
  return out.length ? out : runs;
}

/* --------------------------------------------------------------- placement */

export interface NearOpts {
  /** The combatant being placed, whose own space counts as empty. */
  u?: Uid;
  /** Measure between the closest squares of the two spaces ('space'), or between their centres ('centre', the default). */
  by?: 'space' | 'centre';
  /** Farthest distance, in half inches. */
  max?: Half;
  /** Extra condition, such as "outside the area" or "on the same ledge". */
  ok?: (sq: Sq) => boolean;
  /** Allow the floor of a pit. */
  pit?: boolean;
}
/** Whether a footprint could be placed at `sq`: it fits, and nobody and no closed marker is there. */
export const canPlace = (g: Grid, o: Occ, sq: Sq, sz: SizeCode, u: Uid = -1, pit = false): boolean => (pit ? stance(g, sq, sz) === 1 : fits(g, sq, sz)) && isFree(g.w, o, sq, sz, u);
/**
 * Nobody is put into a wall by a rule that looks for the nearest place, not even into one that is Illusory and could be entered (11613): the squares of the solid one
 * would be missing, and tell which it is. Whoever stands in it already may stay.
 */
const inWall = (g: Grid, sq: Sq, sz: SizeCode): boolean => cellsOf(g.w, sq, sz).some((c) => c < g.n && asWall(g, c));
/** The legal placements nearest to a square or a space, ties included, ascending (1417, 3427, 6279). Empty when there is none. */
export function nearestPlaces(g: Grid, o: Occ, sz: SizeCode, around: Spot, q: NearOpts = {}): Sq[] {
  const { w } = g; let best = 1e9; let out: Sq[] = [];
  const ax = cx2(w, around.sq, around.sz); const ay = cy2(w, around.sq, around.sz); const cap = q.max === undefined ? 1e9 : q.by === 'space' ? q.max : q.max * 2;
  for (let c = 0; c < g.n; c++) {
    let d: number;
    if (q.by === 'space') d = distHalf(w, around.sq, around.sz, c, sz);
    else { const dx = Math.abs(cx2(w, c, sz) - ax); const dy = Math.abs(cy2(w, c, sz) - ay); d = dx > dy ? 2 * dx + dy : 2 * dy + dx; }
    if (d > best || d > cap || !canPlace(g, o, c, sz, q.u ?? -1, q.pit) || (q.ok && !q.ok(c)) || (inWall(g, c, sz) && !(q.u !== undefined && c === around.sq && sz === around.sz))) continue;
    if (d < best) { best = d; out = []; }
    out.push(c);
  }
  return out;
}
/**
 * Placements for a change of Size (633). `ideal` holds the new footprints whose centres are nearest to the old centre, whatever stands there, and `legal`
 * those of them that fit and are free. If none is legal, the change cannot resolve. When an effect ends and none is legal, use `nearestPlaces`.
 * `pit` is for a combatant that stands on the floor of a pit, and can stay there.
 */
export function resizePlaces(g: Grid, o: Occ, sq: Sq, from: SizeCode, to: SizeCode, u: Uid, pit = false): { ideal: Sq[]; legal: Sq[] } {
  const { w, h } = g; const d = SIDE[to] - SIDE[from]; const x = sq % w; const y = (sq / w) | 0; const ideal: Sq[] = [];
  // With an odd difference the centre cannot stay, and the four footprints half a square away tie.
  const lo = Math.floor(d / 2); const shifts = d % 2 === 0 ? [lo] : [lo, lo + 1];
  for (const b of shifts) for (const a of shifts) { const nx = x - a; const ny = y - b; if (nx >= 0 && ny >= 0 && nx + SIDE[to] <= w && ny + SIDE[to] <= h) ideal.push(ny * w + nx); }
  ideal.sort((a, b) => a - b);
  return { ideal, legal: ideal.filter((c) => canPlace(g, o, c, to, u, pit) && (!inWall(g, c, to) || inWall(g, sq, from))) };
}
export interface Fall {
  /** Where the combatant may land, ties included. Empty when nothing below can hold them. Places that are equally near may differ in height. */
  places: Sq[];
  /** The height of the first place. */
  z: number;
  /** Inches fallen to the first place, and HP lost (1419). */
  dist: number;
  loss: number;
}
/**
 * A fall from height `z` above `sq` (1413 to 1423). `sq` is the position beyond the edge, or the same square when the surface gave way. The first
 * surface directly below is used if the footprint fits there and nobody is in the way, and otherwise the nearest legal point no higher than the origin
 * (R-336, owner), the floor of a pit included. Nobody can stand in a chasm without a floor, so it takes only whoever is directly above it, or has no other
 * place. Nearness is distance on the grid, and nothing else breaks a tie: whoever controls the fall chooses among all points that are equally near (1417).
 */
export function fallPlaces(g: Grid, o: Occ, sq: Sq, sz: SizeCode, z: number, u: Uid = -1): Fall {
  const low = (c: Sq): boolean => level(g, c, sz) <= z;
  const at = (places: Sq[]): Fall => { const f = places.length ? level(g, places[0], sz) : z; return { places, z: f, dist: z - f, loss: fallLoss(z - f) }; };
  if (onBoard(g.w, g.h, sq, sz) && low(sq) && canPlace(g, o, sq, sz, u, true)) return at([sq]);
  const near = nearestPlaces(g, o, sz, { sq, sz }, { u, pit: true, ok: (c) => low(c) && !bottomless(g, c, sz) });
  return at(near.length ? near : nearestPlaces(g, o, sz, { sq, sz }, { u, pit: true, ok: low }));
}
