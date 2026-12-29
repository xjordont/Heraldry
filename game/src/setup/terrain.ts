// Terrain kinds (2.9.1), whole-square geometry, Grid measurement (2.6), and reachability for the map generator.
// Pure integers: no DOM, clock, Math.random, or floating-point results.
import { T_BLOCKING, T_COVER, T_IMPASSABLE, T_OPEN, TAG } from '../engine/types.ts';
import type { Feature, MapData, Sq, TagName } from '../engine/types.ts';

/* ------------------------------------------------------------------ kinds */

export interface Kind {
  name: string;
  type: 0 | 1 | 2 | 3;
  tags: TagName[];
  /** Words of the 2.9.1 row (or of the scenario line, with `line`) that give this assignment. The extractor checks them. */
  row: string;
  /** Set when a scenario, not the table, gives the type and tags. */
  line?: number;
  sem?: string[];
  /** Height of the top surface in inches. The squares hold the surface, and `body` the type of the solid beneath it. */
  h?: number;
  body?: 2 | 3;
  hazard?: Feature['hazard'];
  /** Cannot be entered without a rule: filler may not hug it, and paths go around it. */
  solid?: boolean;
}

const k = (name: string, type: 0 | 1 | 2 | 3, tags: string, row: string, x: Partial<Kind> = {}): Kind =>
  ({ name, type, tags: (tags ? tags.split(' ') : []) as TagName[], row, ...(type >= T_IMPASSABLE ? { solid: true } : {}), ...x });

/** Every kind of ground and feature that a generated board can hold. The key is also the board's drawing hint (`Feature.art`). */
export const KINDS: Record<string, Kind> = {
  // Open ground
  trail: k('Game Trail', 0, '', 'trails', { sem: ['trail', 'path'] }),
  road: k('Road', 0, '', 'Roads', { sem: ['road', 'path'] }),
  clearing: k('Clearing', 0, '', 'clearings', { sem: ['clearing'] }),
  court: k('Courtyard', 0, '', 'courtyards', { sem: ['courtyard'] }),
  floor: k('Floor', 0, 'indoors', 'floors', { sem: ['floor'] }),
  hall: k('Hall', 0, 'indoors', 'halls', { sem: ['floor'] }),
  flagstone: k('Flagstones', 0, '', 'floors', { sem: ['floor'] }),
  cavern: k('Cavern floor', 0, '', 'floors', { sem: ['cavern'] }),
  tunnel: k('Tunnel', 0, '', 'floors', { sem: ['tunnel', 'path'] }),
  island: k('Island', 0, '', 'islands', { sem: ['island'] }),
  hummock: k('Hummock', 0, '', 'hummocks', { sem: ['island', 'hummock'] }),
  bank: k('Dry bank', 0, '', 'raised ground', { sem: ['bank'] }),
  highground: k('Higher ground', 0, '', 'raised ground', { sem: ['height'], h: 2 }),
  walkway: k('Walkway', 0, '', 'walkways', { sem: ['walkway', 'path'] }),
  ledge: k('Ledge', 0, '', 'ledges', { sem: ['ledge'] }),
  doorway: k('Doorway', 0, 'indoors', 'Open doorways', { sem: ['doorway', 'threshold'] }),
  breach: k('Breach', 0, '', 'breaches', { sem: ['breach'] }),
  gateway: k('Gateway', 0, '', 'archways', { sem: ['gate', 'archway', 'threshold'] }),
  stair: k('Stairs', 0, 'stair', 'stairs', { sem: ['stair'], h: 1 }),
  slope: k('Slope', 0, 'stair', 'slopes', { sem: ['slope'], h: 1 }),
  // Ground with tags
  mud: k('Mud', 0, 'difficult natural', 'Mud', { sem: ['mud'] }),
  muck: k('Muck', 0, 'difficult natural', 'muck', { sem: ['mud', 'muck'] }),
  fen: k('Deep mud', 0, 'difficult natural', 'Mud', { sem: ['mud', 'fen'] }),
  sand: k('Deep sand', 0, 'difficult natural', 'deep or drifted sand', { sem: ['deep-sand'] }),
  crumble: k('Crumbling bank', 0, 'difficult natural', 'crumbling banks', { sem: ['bank', 'crumbling'] }),
  ice: k('Ice', 0, 'slippery natural', 'Natural ice', { sem: ['ice'] }),
  frost: k('Frozen ground', 0, 'slippery natural', 'frozen ground', { sem: ['ice'] }),
  icefloor: k('Icy floor', 0, 'slippery indoors', 'Wet floors', { sem: ['floor', 'ice'] }),
  water: k('Shallow Water', 0, 'shallow natural', 'marsh pools', { sem: ['water', 'pool'] }),
  deep: k('Deep Water', 0, 'deep natural', 'ponds, lakes', { sem: ['water', 'deep-water'] }),
  // Cover Terrain
  tree: k('Trees', 1, 'natural', 'Tree areas', { sem: ['tree'] }),
  palm: k('Palm trees', 1, 'natural', 'Tree areas', { sem: ['tree', 'palm'] }),
  thicket: k('Thicket', 1, 'natural', 'thickets', { sem: ['thicket'] }),
  reeds: k('Reeds', 1, 'natural', 'reeds', { sem: ['reeds'] }),
  reedbed: k('Reed bed', 1, 'shallow natural', 'Reed beds', { sem: ['reeds', 'water'] }),
  mangrove: k('Mangroves', 1, 'shallow natural', 'mangrove shallows', { sem: ['tree', 'mangrove', 'water'] }),
  undergrowth: k('Undergrowth', 1, 'difficult natural', 'Undergrowth', { sem: ['undergrowth'] }),
  scrub: k('Scrub', 1, 'difficult natural', 'scrub', { sem: ['undergrowth'] }),
  dune: k('Dune', 1, 'difficult natural', 'dunes', { sem: ['dune'] }),
  outcrop: k('Rocky outcrop', 1, 'difficult natural', 'rocky outcrops', { sem: ['rock', 'outcrop'] }),
  rubble: k('Rubble', 1, 'difficult', 'Rubble fields', { sem: ['rubble'] }),
  debris: k('Debris', 1, 'difficult', 'debris fields', { sem: ['rubble', 'debris'] }),
  curtain: k('Curtain', 1, '', 'hanging curtain', { line: 12879, sem: ['curtain'] }),
  camp: k('Bandit Camp', 1, '', '**Makeshift Bandit Camp** marker (about 4"×4", **Cover Terrain**)', { line: 12429, sem: ['camp'] }),
  grove: k('Sacred Grove', 1, 'natural', '**Cover Terrain** and **Natural**', { line: 12512, sem: ['grove', 'sacred-grove', 'difficult-by-class'] }),
  web: k('Webbed Section', 0, 'difficult flammable', '**Webbed Section**', { line: 12357, sem: ['web'] }),
  ravine: k('Ravine floor', 0, 'difficult climbable', 'The Ravine floor is **Difficult Terrain**', { line: 12357, sem: ['ravine'], h: -2 }),
  unstable: k('Unstable Ground', 0, '', '**Unstable Ground** zones', { line: 12739, sem: ['unstable'] }),
  weakledge: k('Crumbling Ledge', 0, '', 'Mark 1–2 of these ledges as "Crumbling"', { line: 13115, sem: ['ledge', 'crumbling-ledge'] }),
  circle: k('Binding Circle', 0, '', '**Binding Circle** (4" diameter marker on the floor)', { line: 13434, sem: ['binding-circle'] }),
  brush: k('Brush', 1, '', 'additional scatter pieces', { line: 16274, sem: ['brush'] }),
  frozendebris: k('Frozen Debris', 1, 'difficult', 'Frozen Debris markers (**Cover Terrain** tagged **Difficult Terrain**)', { line: 13587, sem: ['rubble', 'debris', 'ice'] }),
  // Pale City 6: "The ground is Slippery Terrain", so its doorways, its broken ice, and the dais of the throne are too.
  icedoor: k('Icy doorway', 0, 'slippery indoors', 'The ground is **Slippery Terrain**', { line: 13867, sem: ['doorway', 'threshold', 'ice'] }),
  icerubble: k('Broken ice', 1, 'difficult slippery', 'The ground is **Slippery Terrain**', { line: 13867, sem: ['rubble', 'debris', 'ice'] }),
  throne: k('Ice Throne', 0, 'slippery', 'The ground is **Slippery Terrain**', { line: 13867, sem: ['throne', 'ice'] }),
  // The Sun-Drowned
  oasis: k('Oasis', 0, '', 'clearings', { sem: ['oasis'] }),
  desert: k('Loose sand', 0, '', 'basin of loose desert sand', { line: 14140, sem: ['sand'] }),
  shifting: k('Shifting Sands', 0, '', 'Shifting Sands Zone', { line: 14140, sem: ['sand', 'shifting-sands'] }),
  scorched: k('Scorched earth', 0, '', 'scorched earth', { line: 14007, sem: ['scorched'] }),
  heated: k('Heated ground', 0, 'difficult', 'heated ground (**Difficult Terrain**)', { line: 14284, sem: ['heated'] }),
  duneside: k('Dune slope', 1, 'difficult natural stair', 'dunes', { sem: ['dune', 'slope'], h: 1 }),
  dunecrest: k('Dune crest', 1, 'difficult natural', 'dunes', { sem: ['dune', 'height'], h: 2 }),
  stakes: k('Ruined stakes', 1, 'difficult', 'picket lines', { sem: ['stakes', 'fence'] }),
  // The Mire
  sanctum: k('Flooded sanctum', 0, 'shallow indoors', '**Open Terrain** tagged **Shallow Water**', { line: 14368, sem: ['water', 'sanctum', 'murky'] }),
  mudside: k('Muddy slope', 0, 'difficult natural stair', 'Mud', { sem: ['mud', 'bank', 'slope'], h: 1 }),
  mudcrest: k('Muddy bank', 0, 'difficult natural', 'Mud', { sem: ['mud', 'bank', 'height'], h: 2 }),
  razor: k('Razor Reeds', 1, 'natural', 'reeds', { sem: ['reeds', 'razor-reeds'] }),
  reedscreen: k('Reed screen', 1, 'difficult', 'reed screens', { sem: ['screen', 'reed-screen'] }),
  vines: k('Thorny Vines', 1, 'difficult dangerous natural', 'Thorny Vines (**Cover Terrain** tagged **Difficult Terrain**, **Dangerous Terrain**, and **Natural**) that deal **1 piercing damage** when entered', { line: 14594, sem: ['vines'], hazard: { roll: '1', type: 'piercing', name: 'Thorny Vines' } }),
  // Impassable Terrain
  cart: k('Cart', 2, '', 'every cart and low wall as **Impassable Terrain**', { line: 17748, sem: ['cart'] }),
  altarblock: k('Altar of Binding', 2, '', 'Altar of Binding (2"×2", 1" high)', { line: 14007, sem: ['altar'], h: 1 }),
  locus: k('Elemental Locus', 2, '', 'Elemental Locus pillars (**Impassable Terrain**)', { line: 14007, sem: ['pillar', 'locus'] }),
  glyph: k('Glyphic Stone', 2, '', '3 Glyphic Stones (**Impassable Terrain**)', { line: 14284, sem: ['glyphic-stone'] }),
  barrow: k('Barrow mound', 2, 'natural', 'Sunken Barrow mound with an **Impassable Terrain** exterior', { line: 14368, sem: ['mound', 'barrow'] }),
  icebar: k('Ice Barricade', 2, '', 'Ice Barricades (**Impassable Terrain**)', { line: 13587, sem: ['barricade', 'ice'] }),
  beam: k('Unstable Support Beam', 2, '', 'Unstable Support Beam markers (**Impassable Terrain**)', { line: 13185, sem: ['beam'] }),
  toll: k('Makeshift Barricade', 2, 'climbable breakable', '**The Barricade:** **Impassable Terrain**', { line: 12322, sem: ['barricade'], h: 1 }),
  lowwall: k('Low wall', 2, '', 'Low walls', { sem: ['low-wall'] }),
  table: k('Table', 2, '', 'tables', { sem: ['furniture'] }),
  workbench: k('Workbench', 2, '', 'workbenches', { sem: ['workbench'] }),
  fallen: k('Fallen pillar', 2, '', 'fallen pillars', { sem: ['pillar'] }),
  column: k('Broken column', 2, '', 'broken columns', { sem: ['column'] }),
  statue: k('Statue base', 2, '', 'statue bases', { sem: ['statue'] }),
  sarcophagus: k('Sarcophagus', 2, '', 'sarcophagi', { sem: ['sarcophagus'] }),
  altar: k('Altar', 2, '', 'altars', { sem: ['altar'] }),
  pedestal: k('Pedestal', 2, '', 'pedestals', { sem: ['pedestal'] }),
  boulder: k('Boulder', 2, 'natural', 'boulders', { sem: ['rock', 'boulder'] }),
  stalagmite: k('Stalagmites', 2, 'natural', 'stalagmites', { sem: ['rock', 'stalagmite'] }),
  machine: k('Machinery', 2, '', 'machinery', { sem: ['machinery'] }),
  chasm: k('Chasm', 2, 'pit', 'Chasms and pits', { sem: ['chasm'] }),
  // Blocking Terrain
  shelf: k('Shelving', 3, '', 'shelving', { sem: ['shelving'] }),
  wall: k('Wall', 3, '', 'Wall sections', { sem: ['wall'] }),
  ruin: k('Ruined building', 3, '', 'building footprints', { sem: ['wall', 'building'] }),
  rock: k('Cave wall', 3, 'natural', 'cave walls', { sem: ['wall', 'cave-wall'] }),
  icewall: k('Ice wall', 3, 'natural', 'Wall sections', { sem: ['wall', 'ice'] }),
  pillar: k('Standing pillar', 3, '', 'standing pillars', { sem: ['pillar'] }),
  icepillar: k('Ice pillar', 3, 'natural', 'standing pillars', { sem: ['pillar', 'ice'] }),
  stone: k('Standing Stone', 3, '', 'standing stones', { sem: ['standing-stone'] }),
  greattree: k('Great tree', 3, 'natural', '**Blocking Terrain**', { line: 12512, sem: ['tree', 'ancient-tree'] }),
  door: k('Closed door', 3, 'door', 'closed doors', { sem: ['door', 'doorway', 'threshold'] }),
  gate: k('Closed gate', 3, 'door', 'gates', { sem: ['gate', 'archway', 'threshold'] }),
  collapse: k('Collapsed Tunnel edge', 3, '', '**Collapsed Tunnel** edges, each a 1" strip of **Blocking Terrain** until opened', { line: 13185, sem: ['collapsed-tunnel'] }),
  hut: k('Hut', 3, '', 'building footprints', { sem: ['building', 'hut'] }),
  heartwood: k('Heartwood', 3, 'natural', 'with the Heartwood at its centre', { line: 14594, sem: ['tree', 'ancient-tree', 'heartwood'] }),
  // Raised surfaces: Open on top, solid beneath
  platform: k('Platform', 0, 'climbable', 'platforms', { sem: ['height', 'platform'], h: 2, body: 2 }),
  rockshelf: k('Rock shelf', 0, 'climbable natural', 'rock shelves', { line: 14140, sem: ['height', 'rock'], h: 2, body: 2 }),
  dais: k('Obsidian Dais', 0, 'climbable', '**Impassable Terrain** body, climbable sides, and an **Open Terrain** upper surface', { line: 14284, sem: ['height', 'dais'], h: 2, body: 2 }),
  colleg: k('Colossus: leg', 0, 'climbable', 'legs, shoulders, and a chest cavity that combatants may **Climb**', { line: 14202, sem: ['height', 'colossus'], h: 1, body: 3 }),
  colback: k('Colossus: back', 0, 'climbable', '**Glowing Rune** marker is **2"** above ground level', { line: 14204, sem: ['height', 'colossus'], h: 2, body: 3 }),
  coltop: k('Colossus: shoulders', 0, 'climbable', 'the shoulders and chest cavity are **3"** above ground level', { line: 14204, sem: ['height', 'colossus'], h: 3, body: 3 }),
  colchest: k('Colossus: chest cavity', 0, 'climbable', 'the shoulders and chest cavity are **3"** above ground level', { line: 14204, sem: ['height', 'colossus', 'chest-cavity'], h: 3, body: 3 }),
  gallery: k('Upper floor', 0, 'climbable indoors', 'upper floors', { sem: ['height', 'upper-floor'], h: 2, body: 2 }),
  tower: k('Guard Tower', 0, 'climbable', 'platforms', { sem: ['height', 'tower'], h: 2, body: 2 }),
};

export const tagBits = (tags: readonly string[]): number => tags.reduce((n, t) => n | TAG[t as TagName], 0);
export const TYPE_NAMES = ['open', 'cover', 'impassable', 'blocking'] as const;

/* --------------------------------------------------------------- geometry */

/** Whole squares of a rectangle, clipped to the board. */
export function rectCells(w: number, h: number, x: number, y: number, rw: number, rh: number): Sq[] {
  const out: Sq[] = [];
  for (let j = Math.max(0, y); j < Math.min(h, y + rh); j++) for (let i = Math.max(0, x); i < Math.min(w, x + rw); i++) out.push(j * w + i);
  return out;
}
/** Squares whose centres lie within a circle. Centre and radius are doubled, so half inches stay whole numbers. */
export function discCells(w: number, h: number, cx2: number, cy2: number, r2: number): Sq[] {
  const out: Sq[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = 2 * x + 1 - cx2; const dy = 2 * y + 1 - cy2;
    if (dx * dx + dy * dy <= r2 * r2) out.push(y * w + x);
  }
  return out;
}

/** Grid distance between two squares in half inches: 1" orthogonal, 1.5" diagonal (2.6). */
export const gridDist = (w: number, a: Sq, b: Sq): number => {
  const dx = Math.abs((a % w) - (b % w)); const dy = Math.abs(((a / w) | 0) - ((b / w) | 0));
  return dx > dy ? 2 * dx + dy : 2 * dy + dx;
};
/** Shortest Grid distance between two sets of squares. */
export function setDist(w: number, a: readonly Sq[], b: readonly Sq[]): number {
  let best = 1 << 20;
  // Large sets, such as two deployment zones, are quicker by sweeping the board once
  if (a.length * b.length > 3000) { let top = 0; for (const s of a) if (s > top) top = s; for (const s of b) if (s > top) top = s; const d = distMap(w, ((top / w) | 0) + 1, a); for (const s of b) if (d[s] < best) best = d[s]; return best; }
  for (const p of a) for (const q of b) { const d = gridDist(w, p, q); if (d < best) best = d; }
  return best;
}
/** Grid distance from every square to the nearest of `from`, in half inches. Exact: two sweeps of the 1"/1.5" metric. */
export function distMap(w: number, h: number, from: Iterable<Sq>): Uint8Array {
  // A border of far squares saves every test for the edge of the board.
  const p = w + 2; const d = new Uint8Array(p * (h + 2)).fill(200);
  for (const s of from) d[(((s / w) | 0) + 1) * p + (s % w) + 1] = 0;
  for (let y = 1; y <= h; y++) for (let i = y * p + 1, e = i + w; i < e; i++) {
    let v = d[i]; if (!v) continue;
    if (d[i - 1] + 2 < v) v = d[i - 1] + 2;
    if (d[i - p] + 2 < v) v = d[i - p] + 2;
    if (d[i - p - 1] + 3 < v) v = d[i - p - 1] + 3;
    if (d[i - p + 1] + 3 < v) v = d[i - p + 1] + 3;
    d[i] = v;
  }
  const out = new Uint8Array(w * h);
  for (let y = h; y > 0; y--) for (let i = y * p + w, e = i - w, o = y * w - 1; i > e; i--, o--) {
    let v = d[i];
    if (v) {
      if (d[i + 1] + 2 < v) v = d[i + 1] + 2;
      if (d[i + p] + 2 < v) v = d[i + p] + 2;
      if (d[i + p - 1] + 3 < v) v = d[i + p - 1] + 3;
      if (d[i + p + 1] + 3 < v) v = d[i + p + 1] + 3;
      d[i] = v;
    }
    out[o] = v;
  }
  return out;
}
/** Chebyshev adjacency of two sets that do not overlap. */
export function touches(w: number, a: readonly Sq[], b: readonly Sq[]): boolean {
  let near = false;
  for (const p of a) for (const q of b) {
    const m = Math.max(Math.abs((p % w) - (q % w)), Math.abs(((p / w) | 0) - ((q / w) | 0)));
    if (m === 0) return false;
    if (m === 1) near = true;
  }
  return near;
}
export function bounds(w: number, cells: readonly Sq[]): { x: number; y: number; w: number; h: number } {
  let x0 = 1e9; let y0 = 1e9; let x1 = -1; let y1 = -1;
  for (const s of cells) { const x = s % w; const y = (s / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
/** Squares of a k-by-k footprint whose north-west corner is `s`, or null if it leaves the board. */
export function foot(w: number, h: number, s: Sq, n: number): Sq[] | null {
  const x = s % w; const y = (s / w) | 0;
  if (x + n > w || y + n > h) return null;
  if (n === 1) return [s];
  const out: Sq[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(s + j * w + i);
  return out;
}
/** Groups of orthogonally joined squares among those that `ok` accepts, largest first. */
export function components(w: number, h: number, ok: (s: Sq) => boolean): Sq[][] {
  const seen = new Uint8Array(w * h); const out: Sq[][] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !ok(s)) continue;
    const c: Sq[] = [s]; seen[s] = 1;
    for (let i = 0; i < c.length; i++) {
      const p = c[i]; const x = p % w;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && !seen[q] && ok(q)) { seen[q] = 1; c.push(q); }
    }
    out.push(c);
  }
  return out.sort((a, b) => b.length - a.length || a[0] - b[0]);
}

/* ------------------------------------------------------------------- sight */

export interface Ground { w: number; h: number; type: Uint8Array; tags: Uint16Array; elev: Int8Array }

/** Whether terrain leaves the line between two square centres clear (2.7.2): Blocking stops it, and so does Cover that neither end stands in. */
export function clearLine(m: Ground, a: Sq, b: Sq): boolean {
  const w = m.w; let x = a % w; let y = (a / w) | 0; const x1 = b % w; const y1 = (b / w) | 0;
  const dx = Math.abs(x1 - x); const dy = Math.abs(y1 - y); const sx = x1 > x ? 1 : -1; const sy = y1 > y ? 1 : -1;
  let e = dx - dy; let i = 0; let j = 0;
  const stop = (s: Sq): boolean => m.type[s] === T_BLOCKING || (m.type[s] === T_COVER && s !== a && s !== b);
  while (x !== x1 || y !== y1) {
    // Compare the next vertical and horizontal crossings in whole numbers.
    e = (2 * i + 1) * dy - (2 * j + 1) * dx;
    if (e === 0) {
      if (m.type[y * w + x + sx] === T_BLOCKING && m.type[(y + sy) * w + x] === T_BLOCKING) return false;
      x += sx; y += sy; i++; j++;
    } else if (e < 0) { x += sx; i++; } else { y += sy; j++; }
    if (stop(y * w + x)) return false;
  }
  return true;
}

/* ------------------------------------------------------------ reachability */

export interface WalkOpts {
  /** Counts a climbable change of level of up to 3" as passable. */
  climb?: boolean;
  /** Widest gap, in empty squares, that a Jump crosses in a straight line. */
  jump?: number;
  /** Treats closed doors and gates as open. */
  doors?: boolean;
  /** Deep Water counts as impassable (default false: a combatant can swim). */
  dry?: boolean;
}
export const standable = (m: Ground, s: Sq, o: WalkOpts = {}): boolean => {
  if (o.doors && m.tags[s] & TAG.door) return true;
  return m.type[s] <= T_COVER && !(m.tags[s] & TAG.pit) && !(o.dry && m.tags[s] & TAG.deep);
};
/** 1 for every north-west square at which an n-by-n footprint can stand: every square is legal, and levels differ by 1" at most, on a slope. */
export function standMap(m: Ground, n: number, o: WalkOpts = {}): Uint8Array {
  const { w, h } = m; const out = new Uint8Array(w * h);
  for (let y = 0; y + n <= h; y++) for (let x = 0; x + n <= w; x++) {
    let ok = 1; let lo = 99; let hi = -99; let ramp = false;
    for (let j = 0; j < n && ok; j++) for (let i = 0; i < n; i++) {
      const s = (y + j) * w + x + i;
      if (!standable(m, s, o)) { ok = 0; break; }
      const e = m.elev[s]; if (e < lo) lo = e; if (e > hi) hi = e;
      if (m.tags[s] & TAG.stair) ramp = true;
    }
    if (ok && (hi === lo || (hi - lo === 1 && ramp))) out[y * w + x] = 1;
  }
  return out;
}
/** Every north-west square that an n-by-n footprint can reach from `from` by ordinary steps (4.4.3), and by Climb or Jump if allowed. */
export function flood(m: Ground, from: Iterable<Sq>, n: number, o: WalkOpts = {}, stand: Uint8Array = standMap(m, n, o)): Uint8Array {
  const { w, h } = m; const seen = new Uint8Array(w * h); const q: Sq[] = [];
  for (const s of from) if (stand[s] && !seen[s]) { seen[s] = 1; q.push(s); }
  // Highest level under each footprint, and whether any of it is a stair (1) or climbable (2). Flat boards need neither.
  const e0 = m.elev[0]; const flat = m.elev.every((e) => e === e0); const high = flat ? m.elev : new Int8Array(w * h); const mark = new Uint8Array(w * h);
  if (!flat) for (let s = 0; s < w * h; s++) if (stand[s]) {
    let e = -99; let t = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = s + j * w + i; if (m.elev[p] > e) e = m.elev[p]; t |= m.tags[p]; }
    high[s] = e; mark[s] = (t & TAG.stair ? 1 : 0) | (t & TAG.climbable ? 2 : 0);
  }
  const level = (a: Sq, b: Sq): boolean => {
    const d = Math.abs(high[a] - high[b]); if (!d) return true;
    const t = mark[a] | mark[b]; return (d === 1 && (t & 1) !== 0) || (!!o.climb && d <= 3 && (t & 2) !== 0);
  };
  for (let i = 0; i < q.length; i++) {
    const s = q[i]; const x = s % w; const y = (s / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx; const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const t = ny * w + nx;
      if (seen[t] || !stand[t] || !level(s, t)) continue;
      if (dx && dy) {
        const a = y * w + nx; const b = ny * w + x;
        if (!(stand[a] && level(s, a) && level(a, t)) && !(stand[b] && level(s, b) && level(b, t))) continue;
      }
      seen[t] = 1; q.push(t);
    }
    if (o.jump) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let g = 1; g <= o.jump; g++) {
      const nx = x + dx * (g + n); const ny = y + dy * (g + n);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) break;
      // Jumps here are level and cross only gaps and open ground. The rules allow more (1405 to 1409), but no board relies on it.
      const over = (y + dy * g) * w + x + dx * g; let clear = true;
      for (let j = 0; j < n && clear; j++) for (let i = 0; i < n; i++) { const c = over + j * w + i; if (m.type[c] > T_COVER && !(m.tags[c] & TAG.pit)) { clear = false; break; } }
      if (!clear) break;
      const t = ny * w + nx;
      if (!seen[t] && stand[t] && high[t] === high[s]) { seen[t] = 1; q.push(t); }
    }
  }
  return seen;
}
/** Marks every square covered by a footprint that `seen` (north-west squares) can take. */
export function covered(w: number, h: number, seen: Uint8Array, n: number): Uint8Array {
  if (n === 1) return seen;
  const out = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) if (seen[s]) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[s + j * w + i] = 1;
  return out;
}

/* ------------------------------------------------------------- constraints */

/** One printed requirement. `text` starts with its manuscript line, such as "(12065) ...". */
export interface Constraint { text: string; kind: string; a?: string; b?: string; min?: number; max?: number }

/** Ids that a reference names: 'tree*' is every tree, 'c1|c2' is both, and '@centre' is a place on the board. */
export function resolve(ref: string, placed: Record<string, Sq[]>, w: number, h: number): [string, Sq[]][] {
  const out: [string, Sq[]][] = [];
  for (const p of ref.split('|')) {
    if (p === '@centre') { out.push([p, rectCells(w, h, w / 2 - 1, h / 2 - 1, 2, 2)]); continue; }
    if (p === '@N') { out.push([p, rectCells(w, h, 0, 0, w, 1)]); continue; }
    if (p === '@S') { out.push([p, rectCells(w, h, 0, h - 1, w, 1)]); continue; }
    if (p === '@W') { out.push([p, rectCells(w, h, 0, 0, 1, h)]); continue; }
    if (p === '@E') { out.push([p, rectCells(w, h, w - 1, 0, 1, h)]); continue; }
    if (p.endsWith('*')) { const b = p.slice(0, -1); for (const id in placed) if (id.startsWith(b) && /^\d+$/.test(id.slice(b.length))) out.push([id, placed[id]]); } else if (placed[p]) out.push([p, placed[p]]);
  }
  return out;
}
/** Squares between a thing and the nearest battlefield edge (0 when it touches one). `which` limits the edges, as in 'NS'. */
export function edgeGap(w: number, h: number, cells: readonly Sq[], which = 'NESW'): number {
  let g = 1e9;
  for (const s of cells) {
    const x = s % w; const y = (s / w) | 0;
    if (which.includes('N')) g = Math.min(g, y);
    if (which.includes('S')) g = Math.min(g, h - 1 - y);
    if (which.includes('W')) g = Math.min(g, x);
    if (which.includes('E')) g = Math.min(g, w - 1 - x);
  }
  return g;
}

/**
 * Checks one constraint on a finished board and returns the reasons that it fails.
 *
 * - count: how many ids match `a`.
 * - dist: every `a` to every `b` (or every pair within `a`), closest squares. near: every `a` to its nearest `b`.
 * - touch: every `a` is adjacent to some `b`. inside, outside: every square of `a` is in, or none is in, the squares of `b`.
 * - each: every `b` holds between min and max of `a`. split: the `a` lie in different `b`.
 * - box: short and long side of `a`. short, long: that side in a range. band: every row (or every column) of `a` holds min to max squares.
 * - thin: every square of `a` lies in a full block of min by min squares of it, and no block is wider than max. even: nearest neighbours of
 *   the `a` differ by `max` inches at most. edge: squares between `a` and the nearest edge named in `b`.
 * - span: `a` touches both edges named in `b`. elev: surface height of `a`. terrain: type and tags of every square of `a`, as in 'cover+natural'.
 * - gaps: empty squares in the straight gap between each `a` and the next. kind: how many of `a` are drawn as `b`. nearer: `a` lies nearer to the
 *   first of `b` than to the second.
 * - hidden: terrain keeps every `a` out of sight of every square of `b`.
 * - quarters: one `a` in each quarter of the board. walk, shut: `a` can, or cannot, be reached from `b` on foot.
 * - corners: the two `a` lie at diagonally opposite corners of `b`; without `b`, each holds a corner of the board, and the corners are opposite.
 * - edges: every `a` lies near a battlefield edge of its own, with `max` squares at most between. sides: at least `min` of `a` on each side of `b`, which crosses the board. spread: along the longer side of `b`, one `a` lies in each equal part,
 *   and the gaps between them differ by `max` inches at most. ground: every square of the board that can be stood on has the tags of `b`.
 */
export function failures(c: Constraint, placed: Record<string, Sq[]>, m: MapData): string[] {
  const { w, h } = m; const lo = c.min; const hi = c.max; const bad: string[] = [];
  const A = c.a ? resolve(c.a, placed, w, h) : []; const B = c.b ? resolve(c.b, placed, w, h) : [];
  const say = (s: string): void => { bad.push(`${c.text}: ${s}`); };
  const range = (v: number, who: string, unit = 1): void => { if ((lo !== undefined && v < lo * unit) || (hi !== undefined && v > hi * unit)) say(`${who} is ${v / unit}`); };
  if (c.kind !== 'count' && c.kind !== 'ground' && !A.length) { say(`nothing is placed as ${c.a}`); return bad; }
  const needB = (): boolean => { if (!B.length) { say(`nothing is placed as ${c.b}`); return false; } return true; };
  const union = (xs: [string, Sq[]][]): Set<Sq> => { const s = new Set<Sq>(); for (const [, c2] of xs) for (const q of c2) s.add(q); return s; };
  switch (c.kind) {
    case 'count': range(A.length, `count of ${c.a}`); break;
    case 'dist': {
      if (c.b && !needB()) break;
      const to = c.b ? B : A;
      A.forEach(([i, p], ii) => to.forEach(([j, q], jj) => { if (i !== j && (c.b || jj > ii)) range(setDist(w, p, q), `${i} to ${j}`, 2); }));
      break;
    }
    case 'near': if (needB()) for (const [i, p] of A) range(Math.min(...B.filter(([j]) => j !== i).map(([, q]) => setDist(w, p, q))), `${i} to the nearest ${c.b}`, 2); break;
    case 'touch': if (needB()) for (const [i, p] of A) if (!B.some(([j, q]) => j !== i && touches(w, p, q))) say(`${i} is not adjacent to ${c.b}`); break;
    case 'inside': { if (!needB()) break; const u = union(B); for (const [i, p] of A) if (!p.every((s) => u.has(s))) say(`${i} is not inside ${c.b}`); break; }
    case 'outside': { const u = union(B); for (const [i, p] of A) if (p.some((s) => u.has(s))) say(`${i} overlaps ${c.b}`); break; }
    case 'each': if (needB()) for (const [j, q] of B) { const u = new Set(q); range(A.filter(([, p]) => p.every((s) => u.has(s))).length, `count of ${c.a} in ${j}`); } break;
    case 'split': {
      if (!needB()) break;
      const at = A.map(([i, p]) => { const j = B.findIndex(([, q]) => p.some((s) => q.includes(s)) || touches(w, p, q)); if (j < 0) say(`${i} is in no ${c.b}`); return j; });
      if (new Set(at).size !== at.length) say(`two of ${c.a} share one ${c.b}`);
      break;
    }
    case 'box': for (const [i, p] of A) { const r = bounds(w, p); if (Math.min(r.w, r.h) !== lo || Math.max(r.w, r.h) !== hi || p.length !== r.w * r.h) say(`${i} is ${r.w} by ${r.h}`); } break;
    case 'short': for (const [i, p] of A) { const r = bounds(w, p); range(Math.min(r.w, r.h), `short side of ${i}`); } break;
    case 'long': for (const [i, p] of A) { const r = bounds(w, p); range(Math.max(r.w, r.h), `long side of ${i}`); } break;
    case 'band': for (const [i, p] of A) {
      const r = bounds(w, p); const rows = new Map<number, number>(); const cols = new Map<number, number>();
      for (const s of p) { const x = s % w; const y = (s / w) | 0; rows.set(y, (rows.get(y) ?? 0) + 1); cols.set(x, (cols.get(x) ?? 0) + 1); }
      const ok = (q: Map<number, number>): boolean => [...q.values()].every((n) => (lo === undefined || n >= lo) && (hi === undefined || n <= hi));
      if (!(r.h >= r.w ? ok(rows) : ok(cols)) && !(r.h === r.w && ok(cols))) say(`${i} leaves its width`);
    } break;
    case 'thin': for (const [i, p] of A) {
      const u = new Set(p); const block = (s: Sq, n: number): Sq[] | null => { const f = foot(w, h, s, n); return f && f.every((q) => u.has(q)) ? f : null; };
      if (hi !== undefined && p.some((s) => block(s, hi + 1))) say(`${i} is wider than ${hi}`);
      if (lo !== undefined && lo > 1) { const cov = new Set<Sq>(); for (const s of p) for (const q of block(s, lo) ?? []) cov.add(q); if (cov.size < p.length) say(`${i} is narrower than ${lo}`); }
    } break;
    case 'even': {
      if (A.length < 3) { say(`${c.a} are ${A.length}`); break; }
      const near = A.map(([, p], i) => Math.min(...A.filter((_, j) => j !== i).map(([, q]) => setDist(w, p, q)))); const v = Math.max(...near) - Math.min(...near);
      if (hi !== undefined && v > hi * 2) say(`${c.a} differ by ${v / 2}`);
      break;
    }
    case 'edge': for (const [i, p] of A) { const g = edgeGap(w, h, p, c.b); if ((lo !== undefined && g < lo) || (hi !== undefined && g > hi)) say(`${i} is ${g} from an edge`); } break;
    case 'span': for (const [i, p] of A) for (const e of c.b ?? 'NS') if (edgeGap(w, h, p, e) !== 0) say(`${i} does not reach ${e}`); break;
    case 'elev': for (const [i, p] of A) for (const s of p) if ((lo !== undefined && m.elev[s] < lo) || (hi !== undefined && m.elev[s] > hi)) { say(`${i} stands at ${m.elev[s]}`); break; } break;
    case 'terrain': {
      const [t, ...g] = (c.b ?? '').split('+'); const ty = t === 'solid' ? -1 : TYPE_NAMES.indexOf(t as 'open'); const bits = tagBits(g);
      for (const [i, p] of A) for (const s of p) if ((ty >= 0 ? m.type[s] !== ty : m.type[s] < T_IMPASSABLE) || (m.tags[s] & bits) !== bits) { say(`${i} is ${TYPE_NAMES[m.type[s]]} at ${s % w},${(s / w) | 0}`); break; }
      break;
    }
    case 'gaps': for (let i = 1; i < A.length; i++) {
      let g = 99; for (const p of A[i - 1][1]) for (const q of A[i][1]) if (p % w === q % w || ((p / w) | 0) === ((q / w) | 0)) g = Math.min(g, gridDist(w, p, q) / 2 - 1);
      range(g, `gap between ${A[i - 1][0]} and ${A[i][0]}`);
    } break;
    case 'kind': range(A.filter(([i]) => m.features.some((f) => f.id === i && f.art === c.b)).length, `count of ${c.b} in ${c.a}`); break;
    case 'nearer': if (needB() && B.length === 2) for (const [i, p] of A) if (setDist(w, p, B[0][1]) >= setDist(w, p, B[1][1])) say(`${i} is no nearer to ${B[0][0]}`); break;
    case 'hidden': if (needB()) for (const [i, p] of A) if (B.some(([, q]) => q.some((s) => p.some((t) => clearLine(m, s, t))))) say(`${i} is in sight of ${c.b}`); break;
    case 'quarters': { const q = new Set(A.map(([, p]) => { const r = bounds(w, p); return (2 * r.x + r.w > w ? 1 : 0) + (2 * r.y + r.h > h ? 2 : 0); })); if (q.size !== 4 || A.length !== 4) say(`${c.a} fill ${q.size} quarters`); break; }
    case 'corners': {
      if (A.length !== 2) { say(`${c.a} are ${A.length}`); break; }
      if (c.b) {
        if (!needB()) break;
        const r = bounds(w, [...union(B)]); const at = A.map(([, p]) => { const q = bounds(w, p); return [Math.sign(2 * q.x + q.w - 2 * r.x - r.w), Math.sign(2 * q.y + q.h - 2 * r.y - r.h)]; });
        if (!at[0][0] || !at[0][1] || at[0][0] !== -at[1][0] || at[0][1] !== -at[1][1]) say(`${A[0][0]} and ${A[1][0]} are not at opposite corners of ${c.b}`);
      } else { const ends = [0, w - 1, w * (h - 1), w * h - 1]; const at = A.map(([, p]) => ends.findIndex((s) => p.includes(s))); if (at[0] < 0 || at[0] + at[1] !== 3) say(`${A[0][0]} and ${A[1][0]} are not in opposite corners`); }
      break;
    }
    case 'edges': {
      const near = A.map(([, p]) => [...'NESW'].filter((e) => edgeGap(w, h, p, e) <= (hi ?? 0))); const used = new Set<string>();
      const seat = (i: number): boolean => i === near.length || near[i].some((e) => { if (used.has(e)) return false; used.add(e); if (seat(i + 1)) return true; used.delete(e); return false; });
      if (!seat(0)) say(`${c.a} are near ${near.map((x) => x.join('') || 'no edge').join(' and ')}`);
      break;
    }
    case 'sides': {
      if (!needB()) break;
      const u = union(B); const r = bounds(w, [...u]); const across = r.w === w; const n = [0, 0];
      for (const [i, p] of A) {
        const s = p[0]; const line = [...u].filter((q) => (across ? q % w === s % w : ((q / w) | 0) === ((s / w) | 0)));
        if (line.length && s < Math.min(...line)) n[0]++; else if (line.length && s > Math.max(...line)) n[1]++; else say(`${i} is on no side of ${c.b}`);
      }
      range(n[0], `count of ${c.a} on the first side of ${c.b}`); range(n[1], `count of ${c.a} on the second side of ${c.b}`); break;
    }
    case 'spread': {
      if (!needB()) break;
      const r = bounds(w, [...union(B)]); const tall = r.h >= r.w; const long = tall ? r.h : r.w; const from = tall ? r.y : r.x;
      // Doubled middles keep half squares whole.
      const at = A.map(([, p]) => { const q = bounds(w, p); return 2 * ((tall ? q.y : q.x) - from) + (tall ? q.h : q.w); }).sort((p, q) => p - q);
      at.forEach((v, i) => { if (Math.trunc((v * at.length) / (2 * long)) !== i) say(`part ${i + 1} of ${c.b} holds no ${c.a}`); });
      const gap = at.slice(1).map((v, i) => v - at[i]); if (hi !== undefined && Math.max(...gap) - Math.min(...gap) > hi * 2) say(`the gaps between ${c.a} are ${gap.map((g) => g / 2).join(' and ')}`);
      break;
    }
    case 'ground': { const bits = tagBits((c.b ?? '').split('+')); for (let s = 0; s < w * h; s++) if (standable(m, s) && (m.tags[s] & bits) !== bits) { say(`the ground at ${s % w},${(s / w) | 0} is not ${c.b}`); break; } break; }
    case 'walk': case 'shut': {
      if (!needB()) break;
      const seen = flood(m, union(B), 1, c.kind === 'shut' ? {} : { climb: true, jump: 2, doors: true });
      for (const [i, p] of A) { const got = p.some((s) => seen[s] || neighbours(w, h, s).some((q) => seen[q])); if (got !== (c.kind === 'walk')) say(`${i} ${got ? 'can' : 'cannot'} be reached`); }
      break;
    }
    default: say(`unknown constraint kind ${c.kind}`);
  }
  return bad;
}
const AROUND = new Map<number, (readonly Sq[])[]>();
/** The squares around one square, corners included. The lists are shared: never change one. */
export function neighbours(w: number, h: number, s: Sq): readonly Sq[] {
  let t = AROUND.get(w * 256 + h);
  if (!t) {
    t = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const out: Sq[] = [];
      for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) if (i !== x || j !== y) out.push(j * w + i);
      t.push(out);
    }
    AROUND.set(w * 256 + h, t);
  }
  return t[s];
}
export { T_OPEN };
