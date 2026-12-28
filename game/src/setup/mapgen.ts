// The map generator: seeded layouts on whole squares for all 38 boards, checked against every printed distance.
// Each layout is drawn as the book draws it, varied by the seed, turned or mirrored, and measured again in Grid Mode.
// Own integer generator, no Math.random, no floating point in results: the same specification and seed give the same map.
import { atOnce, type Steps } from '../engine/steps.ts';
import { T_BLOCKING, T_COVER, T_IMPASSABLE, T_OPEN, TAG } from '../engine/types.ts';
import type { Climate, Feature, MapData, Mode, Sq } from '../engine/types.ts';
import type { MapSpec } from '../data/gen.ts';
import { bounds, clearLine, components, covered, discCells, distMap, edgeGap, failures, flood, foot, KINDS, neighbours, rectCells, setDist, standable, standMap, tagBits, touches, TYPE_NAMES } from './terrain.ts';
import type { Constraint, Kind, WalkOpts } from './terrain.ts';

/* ------------------------------------------------------------- the public face */

export interface GenOpts {
  /** Heroes in each party: every zone holds at least 5 usable squares for each of them (default 4 Heroes). */
  size?: 1 | 2 | 3 | 4;
  /** In PvE no rival party deploys, so the layouts are not compared for fairness between the zones. */
  mode?: Mode;
  /** Footprints, in squares, that should be able to go everywhere: 2 for Large, 3 for Huge. Most boards already have room for 2. `report.tight` says what a board denies them. */
  forFootprints?: number[];
  /** 'printed' skips the generator and returns the layout drawn in the book, completed as the text asks. */
  layout?: 'printed';
  /** What a party has already chosen, for the choices that `setupChoices` lists as 'before'. An illegal choice throws. */
  choose?: Choices;
}
/** A battlefield edge or corner, with north at the top of the finished board. */
export type SideName = 'N' | 'E' | 'S' | 'W' | 'NW' | 'NE' | 'SE' | 'SW';
/** Choices that shape the board, in squares and directions of the finished board. */
export interface Choices {
  /** Edge or corner of zone A, or of the zone that both parties share. Zone B takes the opposite one. */
  zone?: SideName;
  /** Edge of the Main Exit (13082). */
  exit?: SideName;
  /** Quadrant of the Bandit Camp, or its north-west square (12327). */
  camp?: 'NW' | 'NE' | 'SE' | 'SW' | Sq;
}
/** One choice that the rules give to a party while the board is set up, with the line that gives it. */
export interface SetupChoice {
  /** 'zone', 'exit', and 'camp' are keys of `Choices`. Any other id names what the party puts on the board. */
  id: string;
  /** 'winner' and 'loser' of the Setup Roll-off, or 'alternate' for both in turn. */
  who: 'winner' | 'loser' | 'alternate';
  /** Who begins, when the parties alternate and the text says so. */
  first?: 'winner' | 'loser';
  /** 'before': `generate` takes it as `choose` (and `turned` moves a zone or an exit on a finished board). 'after': the party moves `marks` on the finished board, within the constraints that name them (13210 prints none) and the general rules of placing. 'none': the generator still decides. */
  when: 'before' | 'after' | 'none';
  options?: SideName[];
  /** Legal north-west squares of the Camp. */
  squares?: Sq[];
  /** Ids on the board, as in a constraint: 'c*'. */
  marks?: string;
  line: number; quote: string;
}
export interface MapReport {
  id: string; seed: number;
  /** Layouts tried, and layouts that met every requirement. */
  attempts: number; passed: number;
  /** True when the budget ran out, so that the printed layout is used. */
  fallback: boolean;
  /** How the layout was turned: 'none', 'mirror-x', 'mirror-y', or 'half-turn', with '-t' when its axes are swapped. */
  turn: string;
  /** Constraints checked, and reasons that any failed (empty unless the printed layout itself fails). */
  checks: number; failed: string[];
  /** Why earlier layouts were dropped, with counts. */
  dropped: Record<string, number>;
  /** 0 to 100: sight between the deployment zones that terrain leaves clear. */
  sight: number;
  /** Fewest separate routes across the middle of the board. */
  routes: number;
  /** Difference between the parties' distances to the objectives, in inches for each objective. */
  bias: number;
  /** What the footprints in `forFootprints` cannot reach here, for boards such as tunnels that have no room for them. */
  tight: string[];
  /** Random Monster Group starts beyond the printed ones, placed by repeating the pattern (10.6.5). */
  extra: string[];
}
export interface Generated {
  map: MapData; placed: Record<string, Sq[]>; report: MapReport;
  /** Everything on the board in the order it was laid, with its printed name and its labels, which `MapData.marks` and `MapData.zones` cannot hold. */
  pieces: Piece[];
}

/** One thing on the board, before assembly. Elements of a `MapSpec` hold the same data. */
export interface Piece {
  id: string;
  /** A key of KINDS, or 'zone', 'edge', 'area', 'marker', or 'monster'. */
  kind: string;
  name: string;
  cells: Sq[];
  sem: string[];
  /** Surface height, when it differs from the kind's own. */
  h?: number;
  /** Also a named mark (a pedestal that is an objective). */
  mark?: boolean;
}
const ROLES = new Set(['zone', 'edge', 'area', 'marker', 'monster']);

/* ------------------------------------------------------------- random integers */

/** xorshift32 with a scrambled seed. */
export class Rnd {
  s: number;
  constructor(seed: number, salt: string) {
    let x = 0x811c9dc5 ^ seed;
    for (let i = 0; i < salt.length; i++) x = Math.imul(x ^ salt.charCodeAt(i), 0x01000193);
    x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; x = Math.imul(x, 0x297a2d39); x ^= x >>> 15;
    this.s = x | 0 || 0x6d2b79f5;
  }
  next(): number { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x | 0; return x >>> 0; }
  /** Uniform integer from 0 to n - 1, by rejection. */
  below(n: number): number { if (n <= 1) return 0; const lim = 4294967296 - (4294967296 % n); let x = this.next(); while (x >= lim) x = this.next(); return x % n; }
  int(lo: number, hi: number): number { return lo + this.below(hi - lo + 1); }
}

/* -------------------------------------------------------------------- the board */

/** A layout that cannot be finished. The generator tries again. */
class Fail extends Error {}

const FIX = 1; const MARK = 2; const KEEP = 4;
type Ref = string | readonly Sq[];
type Rule = [ref: Ref, min: number | null, max: number | null];
type Span = readonly [number, number];

interface SpotQ {
  /** Footprint in squares (2 for a Large Monster). */
  n?: number;
  /** Squares it must stand in, and squares it must avoid. */
  in?: Ref; out?: Ref[];
  /** Grid distance in inches from each reference, both ends included. */
  at?: Rule[];
  /** Stand on Cover Terrain too, or only there. */
  cover?: boolean | 'only';
  /** Kinds of ground it may stand on. */
  on?: string[];
  /** Kinds it must be next to. */
  by?: Ref;
  /** Free squares needed within 3" (room for a group). */
  room?: number;
  /** Better squares score higher. Without it every legal square is as good. */
  score?: (s: Sq, x: number, y: number) => number;
  test?: (s: Sq, x: number, y: number) => boolean;
  /** Squares around it that later terrain leaves open (default 1). */
  keep?: number;
  /** Terrain that the thing itself is, such as a pedestal. */
  kind?: string;
  name?: string; sem?: string[];
  /** Id in the drawing, when it differs. */
  from?: string;
  /** The text ties this to one side, so that fairness between the parties does not steer it. */
  keepSide?: boolean;
  /** Allowed inside a deployment zone. */
  zone?: boolean;
  /** Squares kept from the battlefield edges where possible (default 2). */
  edge?: number;
}
interface ScatterQ {
  w: Span; h: Span;
  shape?: 'blob' | 'rect' | 'line' | 'ell' | 'ridge' | 'ruin';
  in?: Ref; out?: Ref[]; at?: Rule[];
  /** Empty squares kept from other pieces (default 1) and from pieces of the same set (default 2). */
  gap?: number; same?: number;
  /** Ids in the drawing that this set begins with. */
  from?: string[];
  name?: string; sem?: string[];
  /** Leave deployment zones free altogether. */
  clear?: boolean;
  /** Grid distance in inches from other Blocking Terrain (default 4: more than two empty squares, 10.1 step 7). */
  walls?: number;
  /** Ground it may cover (default: ground with no feature). */
  on?: string[];
  /** May stand on paths that other terrain keeps off. The reach check still has to pass. */
  loose?: boolean;
  /** Trims a drawn piece to the sizes above. */
  fit?: boolean;
  /** Cover may lie inside a deployment zone. */
  zone?: boolean;
}

export class Board {
  readonly w: number; readonly h: number; readonly n: number;
  readonly r: Rnd; readonly printed: boolean;
  private readonly drawn: Record<string, readonly Sq[]>;
  readonly type: Uint8Array; readonly tags: Uint16Array; readonly elev: Int8Array; readonly kind: string[]; readonly lock: Uint8Array;
  pieces: Piece[] = [];
  placed: Record<string, Sq[]> = {};
  groups: { id: string; q: SpotQ; off?: boolean }[] = [];
  extra: string[] = [];
  /** Squares that a party has already chosen, in the layout's own frame: see `GenOpts.choose`. */
  pins: Record<string, Sq> = {};
  private maps = new Map<string, Uint8Array>();
  private readonly seen: Uint32Array; private stamp = 0;
  private mass: Uint8Array | null = null;
  constructor(spec: { w: number; h: number }, r: Rnd, drawn?: Record<string, readonly Sq[]>) {
    this.w = spec.w; this.h = spec.h; this.n = spec.w * spec.h; this.r = r; this.printed = !!drawn; this.drawn = drawn ?? {};
    this.type = new Uint8Array(this.n); this.tags = new Uint16Array(this.n); this.elev = new Int8Array(this.n); this.lock = new Uint8Array(this.n); this.seen = new Uint32Array(this.n); this.kind = new Array<string>(this.n).fill('');
  }

  /* choices: the third argument is the book's own value */
  int(lo: number, hi: number, book: number = (lo + hi) >> 1): number { return this.printed ? book : this.r.int(lo, hi); }
  pick<T>(xs: readonly T[], book = 0): T { return xs[this.printed ? book : this.r.below(xs.length)]; }
  chance(pct: number, book = false): boolean { return this.printed ? book : this.r.below(100) < pct; }
  shuffle<T>(xs: readonly T[]): T[] { const a = [...xs]; if (!this.printed) for (let i = a.length - 1; i > 0; i--) { const j = this.r.below(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  /** Squares of a drawn element (printed layout only). */
  book(id: string): readonly Sq[] { return this.drawn[id] ?? []; }
  /** Renumbers a scattered set into another: rename('treeb', 'tree', 2) makes treeb1 into tree3. */
  rename(base: string, to: string, offset: number): void {
    for (const p of this.pieces) { const m = p.id.startsWith(base) ? p.id.slice(base.length) : ''; if (/^\d+$/.test(m)) { const id = `${to}${Number(m) + offset}`; delete this.placed[p.id]; p.id = id; this.placed[id] = p.cells; } }
    this.maps.clear();
  }
  fail(why: string): never { throw new Fail(why); }

  /* geometry */
  at(x: number, y: number): Sq { return y * this.w + x; }
  rect(x: number, y: number, w: number, h: number): Sq[] { return rectCells(this.w, this.h, x, y, w, h); }
  /** Circle with doubled centre and radius. */
  disc(cx2: number, cy2: number, r2: number): Sq[] { return discCells(this.w, this.h, cx2, cy2, r2); }
  /** Orthogonally joined line through waypoints, drawn with a square brush. */
  path(pts: readonly (readonly [number, number])[], width = 1): Sq[] {
    const out = new Set<Sq>();
    const dab = (x: number, y: number): void => { for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) if (x + i >= 0 && y + j >= 0 && x + i < this.w && y + j < this.h) out.add(this.at(x + i, y + j)); };
    let [x, y] = pts[0]; dab(x, y);
    for (let k = 1; k < pts.length; k++) {
      const [tx, ty] = pts[k]; const dx = Math.abs(tx - x); const dy = Math.abs(ty - y); let i = 0; let j = 0;
      while (x !== tx || y !== ty) { if ((2 * i + 1) * dy < (2 * j + 1) * dx || j >= dy) { x += Math.sign(tx - x); i++; } else { y += Math.sign(ty - y); j++; } dab(x, y); }
    }
    return [...out].sort((a, b) => a - b);
  }
  /** Squares around a set, corners included, that are not in it. */
  ring(cells: readonly Sq[], n = 1): Sq[] {
    const seen = this.seen; const k = ++this.stamp; const out: Sq[] = []; for (const s of cells) seen[s] = k;
    let cur = cells;
    for (let i = 0; i < n; i++) { const next: Sq[] = []; for (const s of cur) for (const q of neighbours(this.w, this.h, s)) if (seen[q] !== k) { seen[q] = k; next.push(q); } out.push(...next); cur = next; }
    return out.sort((a, b) => a - b);
  }
  /** Running sums of a test over the board: how many squares of any rectangle inside the board pass it, in one step. */
  private tally(ok: (s: Sq) => boolean): (x: number, y: number, w: number, h: number) => number {
    const p = this.w + 1; const a = new Uint16Array(p * (this.h + 1));
    for (let y = 0, s = 0; y < this.h; y++) for (let x = 0, row = 0; x < this.w; x++, s++) { if (ok(s)) row++; a[(y + 1) * p + x + 1] = a[y * p + x + 1] + row; }
    return (x, y, w, h) => a[(y + h) * p + x + w] - a[y * p + x + w] - a[(y + h) * p + x] + a[y * p + x];
  }
  /** The same question as `legal`, for whole rectangles. */
  private legalRect(rules: Rule[] | undefined): (x: number, y: number, w: number, h: number) => boolean {
    const ts = (rules ?? []).map(([ref, lo, hi]) => { const m = this.dist(ref); return { near: lo === null ? null : this.tally((s) => m[s] < lo * 2), far: hi === null ? null : this.tally((s) => m[s] <= hi * 2) }; });
    return (x, y, w, h) => ts.every((t) => !t.near?.(x, y, w, h) && (!t.far || t.far(x, y, w, h) > 0));
  }
  cells(ref: Ref): readonly Sq[] {
    if (typeof ref !== 'string') return ref;
    const out: Sq[] = [];
    for (const p of ref.split('|')) {
      if (p === '@centre') out.push(...this.rect(this.w / 2 - 1, this.h / 2 - 1, 2, 2));
      else if (p === '@zones') out.push(...(this.placed.zA ?? []), ...(this.placed.zB ?? []));
      else if (p === '@groups') { for (const g of this.groups) if (!g.off) out.push(...this.placed[g.id]); }
      else if (p.endsWith('*')) { const b = p.slice(0, -1); for (const id in this.placed) if (id.startsWith(b) && /^\d+$/.test(id.slice(b.length))) out.push(...this.placed[id]); } else if (this.placed[p]) out.push(...this.placed[p]);
    }
    return out;
  }
  private last: { ref: readonly Sq[]; n: number; m: Uint8Array } | null = null;
  /** Grid distance in half inches from a reference to every square. */
  dist(ref: Ref): Uint8Array {
    if (typeof ref !== 'string') { const c = this.last; if (!c || c.ref !== ref || c.n !== ref.length) this.last = { ref, n: ref.length, m: distMap(this.w, this.h, ref) }; return this.last!.m; }
    let m = this.maps.get(ref);
    if (!m) { m = distMap(this.w, this.h, this.cells(ref)); this.maps.set(ref, m); }
    return m;
  }

  /** Forgets the distances that a new piece changes. */
  private stale(id: string): void {
    for (const key of this.maps.keys()) if (key.split('|').some((p) => p === id || (p === '@zones' && id[0] === 'z') || (p === '@groups' && id[0] === 'g') || (p.endsWith('*') && id.startsWith(p.slice(0, -1))))) this.maps.delete(key);
  }

  /* putting things down */
  /** Lays a piece of terrain. Later pieces replace earlier ones square by square, so every square keeps one surface. */
  put(id: string, kind: string, cells: readonly Sq[], x: { name?: string; sem?: string[]; h?: number; lock?: boolean; mark?: boolean } = {}): Sq[] {
    const K = KINDS[kind]; if (!K) throw new Error(`No terrain kind ${kind}`);
    const c = [...new Set(cells)].sort((a, b) => a - b);
    if (!c.length) this.fail(`${id} is empty`);
    const bits = tagBits(K.tags); const h = x.h ?? K.h;
    for (const s of c) { this.type[s] = K.type; this.tags[s] = bits; if (h !== undefined) this.elev[s] = h; this.kind[s] = kind; if (x.lock !== false) this.lock[s] |= FIX; if (x.mark) this.lock[s] |= MARK; }
    this.pieces.push({ id, kind, name: x.name ?? K.name, cells: c, sem: x.sem ?? [], ...(x.h !== undefined ? { h: x.h } : {}), ...(x.mark ? { mark: true } : {}) });
    this.placed[id] = c; this.stale(id); this.maps.delete('#blocks'); this.mass = null;
    return c;
  }
  /** Names squares without changing them: a deployment zone, an exit, or an area that a rule measures from. */
  area(id: string, cells: readonly Sq[], kind: 'area' | 'zone' | 'edge' = 'area', name = id): Sq[] {
    const c = [...new Set(cells)].sort((a, b) => a - b);
    this.pieces.push({ id, kind, name, cells: c, sem: [] }); this.placed[id] = c; this.stale(id);
    return c;
  }
  mark(id: string, cells: readonly Sq[], kind: 'marker' | 'monster', x: { name?: string; sem?: string[]; keep?: number } = {}): Sq[] {
    const c = [...cells];
    for (const s of c) this.lock[s] |= MARK | FIX;
    const keep = x.keep ?? 1;
    if (keep) for (const s of this.ring(c, keep)) this.lock[s] |= KEEP;
    this.pieces.push({ id, kind, name: x.name ?? id, cells: c, sem: x.sem ?? [] }); this.placed[id] = c; this.stale(id);
    return c;
  }
  protect(cells: readonly Sq[], bit = FIX): void { for (const s of cells) this.lock[s] |= bit; }
  free(cells: readonly Sq[], bit = FIX | KEEP): void { for (const s of cells) this.lock[s] &= ~bit; }

  zones(form: 'LE' | 'SE' | 'corner' | 'none', depth = 6): void {
    const { w, h } = this;
    if (form === 'LE') { this.area('zA', this.rect(0, 0, depth, h), 'zone', 'Party A'); this.area('zB', this.rect(w - depth, 0, depth, h), 'zone', 'Party B'); }
    if (form === 'SE') { this.area('zA', this.rect(0, 0, w, depth), 'zone', 'Party A'); this.area('zB', this.rect(0, h - depth, w, depth), 'zone', 'Party B'); }
    if (form === 'corner') { this.area('zA', this.rect(0, 0, 8, 8), 'zone', 'Party A'); this.area('zB', this.rect(w - 8, h - 8, 8, 8), 'zone', 'Party B'); }
  }
  /* building */
  /** Walls one square thick around floors, except where a structure already stands. */
  shell(id: string, kind: string, floors: readonly Sq[], name?: string): Sq[] { return this.put(id, kind, this.ring(floors).filter((s) => !(this.lock[s] & FIX)), { name }); }
  /** Straight runs of a wall with ground that can be walked on along both sides: where a doorway or a breach can go. */
  runs(wall: Ref, width: number): Sq[][] {
    const set = new Set(this.cells(wall)); const { w, h } = this; const out: Sq[][] = []; const go = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && this.type[this.at(x, y)] <= T_COVER;
    for (const s of set) {
      const x = s % w; const y = (s / w) | 0;
      for (const [dx, dy] of width > 1 ? [[1, 0], [0, 1]] : [[1, 0]]) {
        const run: Sq[] = []; for (let i = 0; i < width; i++) { const a = x + dx * i; const b = y + dy * i; if (a < w && b < h && set.has(this.at(a, b))) run.push(this.at(a, b)); }
        if (run.length < width) continue;
        for (const [nx, ny] of width > 1 ? [[dy, dx]] : [[0, 1], [1, 0]]) if (run.every((q) => go((q % w) - nx, ((q / w) | 0) - ny) && go((q % w) + nx, ((q / w) | 0) + ny))) { out.push(run); break; }
      }
    }
    return out;
  }
  /** Opens a doorway or breach in a wall where `test` allows, away from other openings. */
  open(id: string, kind: string, wall: Ref, width: number, test: (x: number, y: number) => boolean = () => true, away: Ref = 'dw*', apart = 4): Sq[] {
    const d = this.dist(away); const mid = (r: Sq[]): [number, number] => [r[r.length >> 1] % this.w, (r[r.length >> 1] / this.w) | 0];
    const xs = this.runs(wall, width).filter((r) => test(...mid(r)) && r.every((s) => d[s] >= apart * 2)); if (!xs.length) this.fail(`no place for ${id}`);
    const r = xs[this.r.below(xs.length)]; this.put(id, kind, r); this.protect(this.ring(r), KEEP); return r;
  }
  /** A small room or alcove: walls around a w-by-h floor, open on one side. */
  alcove(id: string, x: number, y: number, w: number, h: number, side: 'N' | 'E' | 'S' | 'W', x2: { wall?: string; floor?: string; name?: string } = {}): Sq[] {
    const f = this.put(id, x2.floor ?? 'floor', this.rect(x, y, w, h), { name: x2.name ?? 'Alcove', sem: ['alcove'] });
    const gap = side === 'N' ? this.rect(x, y - 1, w, 1) : side === 'S' ? this.rect(x, y + h, w, 1) : side === 'W' ? this.rect(x - 1, y, 1, h) : this.rect(x + w, y, 1, h);
    this.put(`${id}w`, x2.wall ?? 'ruin', this.ring(f).filter((s) => !gap.includes(s) && !(this.lock[s] & FIX && this.type[s] <= T_COVER)), { name: x2.name ? `${x2.name} wall` : 'Alcove wall' });
    this.protect(gap); this.protect(this.ring(gap), KEEP);
    return f;
  }
  /** Finds room for an alcove whose walls and mouth lie on free ground. */
  alcoves(ids: readonly string[], w: number, h: number, q: { in?: Ref; at?: Rule[]; apart?: number; toward?: Ref; wall?: string; floor?: string; name?: string }): void {
    for (const id of ids) {
      const within = q.in === undefined ? null : new Set(this.cells(q.in)); const rules = this.legalRect([...(q.at ?? []), ...(ids.some((i) => this.placed[i]) ? [[ids.filter((i) => this.placed[i]).join('|'), q.apart ?? 8, null] as Rule] : [])]); const zone = new Set(this.cells('@zones'));
      const shut = this.tally((s) => (this.lock[s] & (FIX | MARK)) !== 0 || this.type[s] !== 0 || zone.has(s) || (!!within && !within.has(s)));
      const to = q.toward ? this.dist(q.toward) : null; const xs: [number, number, number, number, 'N' | 'E' | 'S' | 'W', number][] = [];
      for (const [a, c] of w === h ? [[w, h]] : [[w, h], [h, w]]) for (let y = 1; y + c < this.h - 1; y++) for (let x = 1; x + a < this.w - 1; x++) {
        if (shut(x - 1, y - 1, a + 2, c + 2) || !rules(x, y, a, c)) continue;
        for (const side of ['N', 'E', 'S', 'W'] as const) {
          if ((side === 'N' || side === 'S') !== (a >= c) && a !== c) continue;
          const mouth = side === 'N' ? this.rect(x, y - 3, a, 2) : side === 'S' ? this.rect(x, y + c + 1, a, 2) : side === 'W' ? this.rect(x - 3, y, 2, c) : this.rect(x + a + 1, y, 2, c);
          if (mouth.length < 2 * (side === 'N' || side === 'S' ? a : c) || mouth.some((s) => this.type[s] > T_COVER)) continue;
          xs.push([x, y, a, c, side, to ? to[mouth[0]] : 0]);
        }
      }
      if (!xs.length) this.fail(`no place for ${id}`);
      let ys = xs;
      if (to) { const byPlace = new Map<string, (typeof xs)[number]>(); for (const v of xs) { const k = `${v[0]},${v[1]},${v[2]}`; const o = byPlace.get(k); if (!o || v[5] < o[5]) byPlace.set(k, v); } ys = [...byPlace.values()]; }
      let v = ys[this.r.below(ys.length)];
      const d = this.book(id); if (this.printed && d.length) { const m = d[0]; let bv = 1e9; for (const o of ys) { const t = Math.abs(o[0] - (m % this.w)) + Math.abs(o[1] - ((m / this.w) | 0)); if (t < bv) { bv = t; v = o; } } }
      this.alcove(id, v[0], v[1], v[2], v[3], v[4], { wall: q.wall, floor: q.floor, name: q.name });
    }
  }

  /** Closed buildings with doors: a floor of w by h with walls around it, on free ground. `share` lets the walls join a wall that stands already. */
  houses(ids: readonly string[], w: Span, h: Span, q: { in?: Ref; at?: Rule[]; apart?: number; wall?: string; floor?: string; name?: string; doors?: Span; door?: string; share?: boolean } = {}): void {
    for (const id of ids) {
      const within = q.in === undefined ? null : new Set(this.cells(q.in)); const built = ids.filter((i) => this.placed[i]); const rules = this.legalRect([...(q.at ?? []), ...(built.length ? [[built.join('|'), q.apart ?? 7, null] as Rule] : [])]); const zone = new Set(this.cells('@zones')); let done = false;
      const used = (s: Sq): boolean => this.type[s] !== 0 || (this.lock[s] & FIX) !== 0;
      const out = this.tally((s) => zone.has(s) || (!!within && !within.has(s)) || used(s)); const shut = this.tally((s) => zone.has(s) || (this.lock[s] & MARK) !== 0 || (used(s) && !(q.share && this.type[s] === T_BLOCKING)));
      for (let tries = 0; tries < 12 && !done; tries++) {
        let a = this.int(w[0], w[1]); let c = this.int(h[0], h[1]); if (this.printed && this.book(id).length) { const r = bounds(this.w, this.book(id)); a = Math.max(w[0], Math.min(w[1], r.w)); c = Math.max(h[0], Math.min(h[1], r.h)); } else if (this.r.below(2)) [a, c] = [c, a];
        const xs: [number, number][] = [];
        for (let y = 1; y + c < this.h; y++) for (let x = 1; x + a < this.w; x++) if (!out(x, y, a, c) && !shut(x - 1, y - 1, a + 2, c + 2) && rules(x, y, a, c)) xs.push([x, y]);
        if (!xs.length) continue;
        let v = xs[this.r.below(xs.length)]; const d = this.book(id);
        if (this.printed && d.length) { const m = d[0]; let bv = 1e9; for (const o of xs) { const t = Math.abs(o[0] - (m % this.w)) + Math.abs(o[1] - ((m / this.w) | 0)); if (t < bv) { bv = t; v = o; } } }
        const f = this.put(id, q.floor ?? 'floor', this.rect(v[0], v[1], a, c), { name: q.name ?? 'Ruined building', sem: ['building'] }); this.shell(`${id}w`, q.wall ?? 'ruin', f, `${q.name ?? 'Building'} wall`); done = true;
        const n = this.int(q.doors?.[0] ?? 1, q.doors?.[1] ?? 2); for (let i = 1; i <= n; i++) this.open(`${id}d${i}`, q.door ?? 'doorway', `${id}w`, 2, () => true, `${id}d*`, 3);
      }
      if (!done) this.fail(`no place for ${id}`);
    }
  }
  /** Raised platforms, each with steps two squares wide on one side, on free ground. */
  stages(ids: readonly string[], w: Span, h: Span, q: { in?: Ref; at?: Rule[]; apart?: number; kind?: string; name?: string; steps?: string; step?: string } = {}): void {
    for (const id of ids) {
      const within = q.in === undefined ? null : new Set(this.cells(q.in)); const built = ids.filter((i) => this.placed[i]); const rules = this.legalRect([...(q.at ?? []), ...(built.length ? [[built.join('|'), q.apart ?? 8, null] as Rule] : [])]); const zone = new Set(this.cells('@zones')); let done = false;
      const open = (s: Sq): boolean => !(this.lock[s] & (FIX | MARK)) && !this.type[s] && !zone.has(s) && (!within || within.has(s)) && !this.elev[s]; const shut = this.tally((s) => !open(s));
      for (let tries = 0; tries < 12 && !done; tries++) {
        let a = this.int(w[0], w[1], w[0]); let c = this.int(h[0], h[1], h[0]); if (this.printed && this.book(id).length) { const r = bounds(this.w, this.book(id)); a = r.w; c = r.h; } else if (this.r.below(2)) [a, c] = [c, a];
        const xs: [Sq[], Sq[]][] = [];
        for (let y = 1; y + c < this.h; y++) for (let x = 1; x + a < this.w; x++) {
          if (shut(x - 1, y - 1, a + 2, c + 2) || !rules(x, y, a, c)) continue;
          const f = this.rect(x, y, a, c);
          for (const [st, run] of [[this.rect(x + ((a - 2) >> 1), y - 1, 2, 1), this.rect(x + ((a - 2) >> 1), y - 3, 2, 2)], [this.rect(x + ((a - 2) >> 1), y + c, 2, 1), this.rect(x + ((a - 2) >> 1), y + c + 1, 2, 2)], [this.rect(x - 1, y + ((c - 2) >> 1), 1, 2), this.rect(x - 3, y + ((c - 2) >> 1), 2, 2)], [this.rect(x + a, y + ((c - 2) >> 1), 1, 2), this.rect(x + a + 1, y + ((c - 2) >> 1), 2, 2)]]) if (run.length === 4 && run.every((s) => this.type[s] === T_OPEN && !this.elev[s])) xs.push([f, st]);
        }
        if (!xs.length) continue;
        let v = xs[this.r.below(xs.length)]; const d = this.book(id); if (this.printed && d.length) { let bv = 1e9; for (const o of xs) { const t = Math.abs((o[0][0] % this.w) - (d[0] % this.w)) + Math.abs(((o[0][0] / this.w) | 0) - ((d[0] / this.w) | 0)); if (t < bv) { bv = t; v = o; } } }
        this.put(id, q.kind ?? 'platform', v[0], { name: q.name }); this.put(`${id}s`, q.step ?? 'stair', v[1], { name: q.steps ?? 'Steps' }); this.protect(this.ring(v[1]), KEEP); done = true;
      }
      if (!done) this.fail(`no place for ${id}`);
    }
  }
  /** Solid wall around and between rooms, up to `deep` half inches from a floor. */
  masonry(id: string, kind: string, floors: readonly Sq[], deep: number, name: string, clip: readonly Sq[] = this.rect(0, 0, this.w, this.h)): Sq[] { const d = this.dist(floors); return this.put(id, kind, clip.filter((s) => d[s] > 0 && d[s] <= deep && !(this.lock[s] & FIX)), { name }); }
  /** Two-level hills: sloping sides one square wide around a crest 2" up. The crest is id + 'c'. */
  mounds(ids: readonly string[], w: Span, h: Span, side: string, top: string, q: { at?: Rule[]; name?: string } = {}): void {
    for (const id of ids) {
      const rules = this.legal(q.at); const zone = new Set(this.cells('@zones')); let done = false;
      for (let tries = 0; tries < 8 && !done; tries++) {
        let a = this.int(w[0], w[1]); let c = this.int(h[0], h[1]); if (this.r.below(2)) [a, c] = [c, a]; const xs: Sq[][] = [];
        for (let y = 1; y + c < this.h; y++) for (let x = 1; x + a < this.w; x++) { const f = this.rect(x, y, a, c); if (this.rect(x - 1, y - 1, a + 2, c + 2).every((s) => !(this.lock[s] & (FIX | MARK | KEEP)) && this.type[s] === T_OPEN && this.base.has(this.kind[s])) && !f.some((s) => zone.has(s)) && rules(f)) xs.push(f); }
        if (!xs.length) continue;
        const f = this.near(id, xs); const r = bounds(this.w, f); const cut = new Set([this.at(r.x, r.y), this.at(r.x + r.w - 1, r.y), this.at(r.x, r.y + r.h - 1), this.at(r.x + r.w - 1, r.y + r.h - 1)].filter(() => this.chance(60, true)));
        this.put(id, side, f.filter((s) => !cut.has(s)), { name: q.name }); this.put(`${id}c`, top, this.rect(r.x + 1, r.y + 1, r.w - 2, r.h - 2), { name: q.name }); done = true;
      }
      if (!done) this.fail(`no place for ${id}`);
    }
  }
  /** Islands, each in its own pool. Pools are numbered on from `pool`. */
  isles(ids: readonly string[], w: Span, h: Span, q: { at?: Rule[]; apart?: number; pool: string; kind?: string; name?: string; water?: string; moat?: Span }): void {
    for (const id of ids) {
      const built = ids.filter((i) => this.placed[i]); const rules = this.legal([...(q.at ?? []), ...(built.length ? [[built.join('|'), q.apart ?? 7, null] as Rule] : [])]); const free = new Uint8Array(this.n); for (let s = 0; s < this.n; s++) if (!(this.lock[s] & (FIX | MARK | KEEP)) && this.type[s] === T_OPEN && this.base.has(this.kind[s])) free[s] = 1; for (const s of this.cells('@zones')) free[s] = 0; let done = false;
      for (let tries = 0; tries < 10 && !done; tries++) {
        const a = this.int(w[0], w[1]); const c = this.int(h[0], h[1]); const m = this.int(q.moat?.[0] ?? 1, q.moat?.[1] ?? 2); const isle = this.shape('blob', a, c); const pool = this.shape('blob', a + 2 * m, c + 2 * m); const xs: Sq[][] = [];
        const all = [...isle.map(([i, j]) => this.at(m + i, m + j)), ...pool.map(([i, j]) => this.at(i, j))];
        for (let y = 0; y + c + 2 * m <= this.h; y++) for (let x = 0; x + a + 2 * m <= this.w; x++) {
          const o = this.at(x, y); if (all.some((s) => !free[s + o])) continue;
          const f = all.slice(0, isle.length).map((s) => s + o); if (rules(f)) xs.push(f);
        }
        if (!xs.length) continue;
        const f = this.near(id, xs); const s0 = f[0] - this.at(m + isle[0][0], m + isle[0][1]); let n = 1; while (this.placed[`${q.pool}${n}`]) n++;
        this.put(`${q.pool}${n}`, 'water', [...pool.map(([i, j]) => s0 + this.at(i, j)), ...f], { name: q.water, lock: false }); this.put(id, q.kind ?? 'island', f, { name: q.name }); done = true;
      }
      if (!done) this.fail(`no place for ${id}`);
    }
  }
  /** One of several places: the one nearest to the drawing in the printed layout, and any of them otherwise. */
  private near(id: string, xs: Sq[][]): Sq[] {
    const d = this.book(id); if (!this.printed || !d.length) return xs[this.r.below(xs.length)];
    const m = this.dist([d[d.length >> 1]]); let best = xs[0]; let bv = 1e9; for (const f of xs) { const v = m[f[f.length >> 1]]; if (v < bv) { bv = v; best = f; } } return best;
  }
  /** True when terrain hides a square from every square of a reference. */
  hidden(s: Sq, from: Ref): boolean { return this.cells(from).every((q) => !clearLine(this, q, s)); }
  /** Runs something that may find no room, and carries on without it. */
  maybe(f: () => void): boolean { try { f(); return true; } catch (e) { if (!(e instanceof Fail)) throw e; return false; } }

  /* caves */
  /** Starts from solid rock. Follow with cavern() and dig(), and close with rock(). */
  solid(): void { this.rect(0, 0, this.w, this.h).forEach((s) => { this.type[s] = T_BLOCKING; this.kind[s] = '#'; }); this.base = new Set(['', 'cavern']); this.maps.clear(); this.mass = null; }
  isRock(s: Sq): boolean { return this.kind[s] === '#'; }
  /** Opens a cavern. `rough` in 100 of the rock squares along its rim fall in as well. */
  cavern(id: string, cells: readonly Sq[], name = 'Cavern', rough = 0): Sq[] {
    const c = this.put(id, 'cavern', cells.filter((s) => this.isRock(s)), { name, lock: false });
    if (rough) { const more = this.ring(c).filter((s) => this.isRock(s) && [s - 1, s + 1, s - this.w, s + this.w].some((q) => c.includes(q)) && this.r.below(100) < rough); if (more.length) this.put(`${id}r`, 'cavern', more, { name, lock: false }); }
    return c;
  }
  /** Digs a tunnel through rock along waypoints. Other terrain keeps off it. */
  dig(id: string, pts: readonly (readonly [number, number])[], width: number, name = 'Tunnel'): Sq[] {
    const p = this.path(pts, width); const c = p.filter((s) => this.isRock(s)); this.protect(p, KEEP);
    return c.length ? this.put(id, 'tunnel', c, { name, lock: false }) : [];
  }
  /** Opens a dead end of w by h in the rock beside a floor. */
  niche(id: string, w: number, h: number, q: { by?: Ref; at?: Rule[]; name?: string; mouth?: number; rows?: Span; bent?: boolean } = {}): Sq[] {
    const rules = this.legalRect(q.at); const by = q.by === undefined ? null : new Set(this.cells(q.by)); const zone = new Set(this.cells('@zones')); const xs: Sq[][] = [];
    const shut = this.tally((s) => !this.isRock(s) || zone.has(s)); const rock = this.tally((s) => this.isRock(s));
    for (const [a, c] of w === h ? [[w, h]] : [[w, h], [h, w]]) for (let y = 1; y + c < this.h; y++) for (let x = 1; x + a < this.w; x++) {
      if (q.rows && (y < q.rows[0] || y + c - 1 > q.rows[1])) continue;
      if (shut(x, y, a, c) || rock(x - 1, y - 1, a + 2, c + 2) === (a + 2) * (c + 2) || !rules(x, y, a, c)) continue;
      const r = this.rect(x, y, a, c); const touch = this.ring(r).filter((s) => !this.isRock(s)); if (!touch.length || (by && !touch.every((s) => by.has(s)))) continue;
      const n = touch.every((s) => ((s / this.w) | 0) === y - 1), s2 = touch.every((s) => ((s / this.w) | 0) === y + c), l = touch.every((s) => s % this.w === x - 1), e = touch.every((s) => s % this.w === x + a);
      if (q.bent ? touch.length > w + h || touch.length < 3 : !(n || s2 || l || e)) continue;
      if (q.bent) { xs.push(r); continue; }
      const m = touch.filter((s) => (n || s2 ? s % this.w >= x && s % this.w < x + a : ((s / this.w) | 0) >= y && ((s / this.w) | 0) < y + c)).length; if (m < (q.mouth ?? 2)) continue;
      xs.push(r);
    }
    if (!xs.length) this.fail(`no rock for ${id}`);
    let r = xs[this.r.below(xs.length)]; const d = this.book(id);
    if (this.printed && d.length) { const near = this.dist(d); let bv = 1e9; for (const o of xs) { const v = o.reduce((t, s) => t + near[s], 0); if (v < bv) { bv = v; r = o; } } }
    return this.put(id, 'cavern', r, { name: q.name ?? 'Alcove', sem: ['alcove'], lock: false });
  }
  /** Names what is left of the rock, one piece for each unbroken mass. Specks become stalagmites. */
  rock(base = 'cw', name = 'Cave wall'): number {
    let n = 0; let k = 0;
    for (const c of components(this.w, this.h, (s) => this.isRock(s))) if (c.length > 2) this.put(`${base}${++n}`, 'rock', c, { name }); else this.put(`speck${++k}`, 'stalagmite', c, { name: 'Rock spur' });
    return n;
  }
  /** Turns every pocket that nobody can walk to, from the deployment zones or from rooms whose doors come later, into solid wall. */
  fill(kind: string, name: string, rooms: readonly Sq[]): void {
    const m = { w: this.w, h: this.h, type: this.type, tags: this.tags, elev: this.elev }; const o: WalkOpts = { climb: true, doors: true }; const st = standMap(m, 1, o);
    const from = [...(this.placed.zA ?? this.placed.zs ?? []), ...rooms].filter((s) => st[s]); const seen = flood(m, from, 1, o, st); const c = this.rect(0, 0, this.w, this.h).filter((s) => st[s] && !seen[s] && !(this.lock[s] & MARK));
    if (c.length) this.put('solid', kind, c, { name });
  }

  /** Squares near a battlefield edge: within 3" of it (ruling R-23), so with two others at most between. */
  verge(sides = 'NESW'): Sq[] { return this.rect(0, 0, this.w, this.h).filter((s) => edgeGap(this.w, this.h, [s], sides) <= 2); }
  /** Border squares along the named edges. */
  edge(id: string, sides = 'NESW', name = id): Sq[] {
    const { w, h } = this; const c: Sq[] = [];
    if (sides.includes('N')) c.push(...this.rect(0, 0, w, 1));
    if (sides.includes('S')) c.push(...this.rect(0, h - 1, w, 1));
    if (sides.includes('W')) c.push(...this.rect(0, 0, 1, h));
    if (sides.includes('E')) c.push(...this.rect(w - 1, 0, 1, h));
    return this.area(id, c, 'edge', name);
  }

  /* searching */
  private legal(rules: Rule[] | undefined): ((c: readonly Sq[]) => boolean) {
    if (!rules?.length) return () => true;
    const ms = rules.map(([ref, lo, hi]) => ({ m: this.dist(ref), lo: lo === null ? -1 : lo * 2, hi: hi === null ? 999 : hi * 2 }));
    return (c) => ms.every(({ m, lo, hi }) => { let d = 255; for (const s of c) if (m[s] < d) d = m[s]; return d >= lo && d <= hi; });
  }
  /** Every place where the thing described could stand, as north-west squares. */
  spots(q: SpotQ): Sq[] {
    const n = q.n ?? 1; const { w, h, type, lock } = this; const out: Sq[] = [];
    const not = new Uint8Array(this.n); if (q.in !== undefined) { not.fill(1); for (const s of this.cells(q.in)) not[s] = 0; }
    for (const r of q.out ?? []) for (const s of this.cells(r)) not[s] = 1;
    if (!q.zone) for (const s of this.cells('@zones')) not[s] = 1;
    const ms = (q.at ?? []).map(([ref, lo, hi]) => ({ m: this.dist(ref), lo: lo === null ? -1 : lo * 2, hi: hi === null ? 999 : hi * 2 })); const by = q.by === undefined ? null : this.dist(q.by);
    for (let y = 0; y + n <= h; y++) for (let x = 0; x + n <= w; x++) {
      const s = y * w + x; let good = true; let cover = 0;
      for (let j = 0; j < n && good; j++) for (let i = 0; i < n; i++) {
        const p = s + j * w + i;
        if (type[p] > T_COVER || lock[p] & MARK || not[p] || this.tags[p] & TAG.pit || this.elev[p] !== this.elev[s] || (q.on && !q.on.includes(this.kind[p]))) { good = false; break; }
        if (type[p] === T_COVER) cover++;
      }
      if (!good || (cover && !q.cover) || (q.cover === 'only' && cover < n * n)) continue;
      const least = (m: Uint8Array): number => { let d = 255; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (m[s + j * w + i] < d) d = m[s + j * w + i]; return d; };
      if (by) { let on = false; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = by[s + j * w + i]; if (d > 0 && d <= 3) on = true; } if (!on) continue; }
      for (const r of ms) { const d = n === 1 ? r.m[s] : least(r.m); if (d < r.lo || d > r.hi) { good = false; break; } }
      if (!good || (q.test && !q.test(s, x, y)) || (q.room && !this.roomy(s, q.room))) continue;
      out.push(s);
    }
    return out;
  }
  /** True when at least `need` free squares lie within 2 rows and columns of a square and can be walked to from it. */
  private roomy(s: Sq, need: number): boolean {
    const { w, h, type } = this; const e = this.elev[s]; const x = s % w; const y = (s / w) | 0; const q = [s]; let seen = 1 << 12; let n = 0;
    for (let i = 0; i < q.length; i++) for (const p of neighbours(w, h, q[i])) {
      const dx = (p % w) - x + 2; const dy = ((p / w) | 0) - y + 2;
      if (dx < 0 || dy < 0 || dx > 4 || dy > 4) continue;
      const b = 1 << (dy * 5 + dx); if (seen & b) continue;
      if (type[p] > T_COVER || this.tags[p] & TAG.pit || this.elev[p] !== e) continue;
      seen |= b; q.push(p); if (!(this.lock[p] & MARK) && ++n >= need) return true;
    }
    return n >= need;
  }
  private choose(id: string, xs: Sq[], q: SpotQ): Sq {
    if (!xs.length) this.fail(`no place for ${id}`);
    const n = q.n ?? 1;
    if (this.printed) {
      const d = this.drawn[q.from ?? id];
      if (d) {
        let x2 = 0; let y2 = 0; for (const s of d) { x2 += 2 * (s % this.w) + 1; y2 += 2 * ((s / this.w) | 0) + 1; } x2 = Math.round(x2 / d.length); y2 = Math.round(y2 / d.length);
        let best = xs[0]; let bd = 1e9;
        for (const s of xs) { const dx = 2 * (s % this.w) + n - x2; const dy = 2 * ((s / this.w) | 0) + n - y2; const v = dx * dx + dy * dy; if (v < bd) { bd = v; best = s; } }
        return best;
      }
    }
    if (!this.printed && this.placed.zA && this.placed.zB && !q.keepSide && xs.length > 1 && !/^g\d/.test(id)) xs = this.even(xs);
    if (q.score) {
      const v = xs.map((s) => q.score!(s, s % this.w, (s / this.w) | 0)); const top = Math.max(...v); const low = Math.min(...v);
      const cut = top - Math.trunc((top - low) / 5); xs = xs.filter((_, i) => v[i] >= cut);
    }
    return xs[this.r.below(xs.length)];
  }
  /** Drops places that would leave the objectives, taken together, clearly nearer to one party. */
  private even(xs: Sq[]): Sq[] {
    const a = this.dist('zA'); const b = this.dist('zB'); let t = 0; for (const p of this.pieces) if (p.kind === 'marker' || p.mark) t += a[p.cells[0]] - b[p.cells[0]];
    const v = xs.map((s) => Math.abs(t + a[s] - b[s])); const lim = Math.max(14, Math.abs(t) - 10, Math.min(...v) + 4); return xs.filter((_, i) => v[i] <= lim);
  }
  /** Prefers places a little inside the board. */
  private inner(xs: Sq[], q: SpotQ): Sq[] { const e = q.edge ?? 2; const n = q.n ?? 1; const ys = xs.filter((s) => { const x = s % this.w; const y = (s / this.w) | 0; return x >= e && y >= e && x + n <= this.w - e && y + n <= this.h - e; }); return ys.length ? ys : xs; }
  private stand(id: string, q: SpotQ, role: 'marker' | 'monster'): Sq[] {
    const s = this.choose(id, this.inner(this.spots(q), q), q); const c = foot(this.w, this.h, s, q.n ?? 1)!;
    if (q.kind) { this.put(id, q.kind, c, { name: q.name, sem: q.sem, mark: true }); if (q.keep !== 0) this.protect(this.ring(c, q.keep ?? 1), KEEP); return c; }
    return this.mark(id, c, role, { name: q.name, sem: q.sem, keep: q.keep });
  }
  /** Places an objective, Chest, hazard, or numbered marker on a legal square chosen by the seed. */
  spot(id: string, q: SpotQ = {}): Sq[] { return this.stand(id, q, 'marker'); }
  /** Places a scenario Monster. */
  monster(id: string, q: SpotQ = {}): Sq[] { return this.stand(id, { keep: 0, ...q }, 'monster'); }
  /** Places a random Monster Group's starting point, away from the parties and from other groups when the text leaves that open. */
  group(id: string, q: SpotQ = {}): Sq[] {
    const g: SpotQ = { cover: true, keep: 0, room: 9, ...q };
    for (const [zone, other, room] of [[8, 6.5, 9], [8, 6.5, 6], [6, 6.5, 6], [8, 4, 6], [4, 4, 5], [1, 3, 4], [1, 1, 3]] as const) {
      const p: SpotQ = { ...g, room: Math.min(g.room!, room), at: [...(g.at ?? []), ['@zones', zone, null], ...(this.groups.length ? [['@groups', other, null] as Rule] : [])] };
      const xs = this.spots(p);
      if (!xs.length) continue;
      const s = this.choose(id, this.inner(xs, p), p);
      this.mark(id, [s], 'monster', { name: q.name ?? `Random Monster Group ${id.slice(1)}`, sem: ['group'], keep: 0 });
      this.groups.push({ id, q });
      return [s];
    }
    return this.fail(`no place for ${id}`);
  }

  /* scattering */
  private heavy(): Uint8Array {
    if (!this.mass) { const c: Sq[] = []; for (let s = 0; s < this.n; s++) if (this.type[s] >= T_COVER) c.push(s); this.mass = distMap(this.w, this.h, c); }
    return this.mass;
  }
  /** Organic, straight, or ruined outline inside a w-by-h box, as offsets. */
  shape(kind: NonNullable<ScatterQ['shape']>, w: number, h: number): [number, number][] {
    const out: [number, number][] = [];
    if (kind === 'rect' || kind === 'line') { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push([i, j]); return out; }
    if (kind === 'ell') { // Two arms of a broken corner
      const cx = this.int(0, 1, 0) * (w - 1); const cy = this.int(0, 1, 0) * (h - 1);
      for (let i = 0; i < w; i++) out.push([i, cy]);
      for (let j = 0; j < h; j++) if (j !== cy) out.push([cx, j]);
      return out;
    }
    if (kind === 'ruin') { // Three broken sides
      const open = this.int(0, 3, 0); const gap = this.int(1, Math.max(1, w - 3), 1);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const n = j === 0; const s = j === h - 1; const we = i === 0; const e = i === w - 1;
        if (!(n || s || we || e)) continue;
        const corner = (n || s) && (we || e);
        if (!corner && ((open === 0 && s) || (open === 1 && n) || (open === 2 && e) || (open === 3 && we))) continue;
        if (!corner && ((open < 2 ? (n || s) : (we || e)) ? (open < 2 ? i : j) === gap : false)) continue;
        out.push([i, j]);
      }
      return out;
    }
    if (kind === 'ridge') { // A long low crescent
      const slant = this.int(-1, 1, 0); const bow = this.int(0, 1, 1);
      for (let i = 0; i < w; i++) {
        const t = Math.trunc((i * h * slant) / (2 * w)) + (bow && (i === 0 || i === w - 1) ? 1 : 0); const thick = i === 0 || i === w - 1 ? Math.max(1, h - 1) : h;
        for (let j = 0; j < thick; j++) out.push([i, j + t]);
      }
      return out;
    }
    // One rounded patch, or two or three that overlap, with a ragged edge
    const hit = new Uint8Array(w * h);
    const patch = (x: number, y: number, a: number, c: number): void => {
      for (let j = 0; j < c; j++) for (let i = 0; i < a; i++) {
        const dx = 2 * i + 1 - a; const dy = 2 * j + 1 - c; const wob = this.printed ? 18 : this.r.int(14, 21);
        if ((dx * dx * c * c + dy * dy * a * a) * 16 <= a * a * c * c * wob) hit[(y + j) * w + x + i] = 1;
      }
    };
    if (this.printed || w * h < 15 || this.r.below(4) === 0) patch(0, 0, w, h);
    else for (let i = 0, k = w * h > 35 ? 3 : 2; i < k; i++) { const a = Math.max(2, (w * this.r.int(5, 8)) >> 3); const c = Math.max(2, (h * this.r.int(5, 8)) >> 3); patch(i === 0 ? 0 : i === 1 ? w - a : this.r.below(w - a + 1), i === 0 ? this.r.below(h - c + 1) : i === 1 ? this.r.below(h - c + 1) : this.r.below(2) * (h - c), a, c); }
    const c = components(w, h, (s) => hit[s] === 1)[0] ?? [0];
    return c.map((s) => [s % w, (s / w) | 0]);
  }
  /**
   * Scatters between `count[0]` and `count[1]` pieces of one kind: legal, spread out, and shared between the two halves.
   * Ids are base + 1, 2, and so on. In the printed layout, the drawn pieces come first.
   */
  scatter(base: string, kind: string, count: Span, q: ScatterQ): number {
    const want = this.printed ? Math.max(count[0], Math.min(count[1], (q.from?.length ?? 0))) : this.r.int(count[0], count[1]);
    const K = KINDS[kind]; const solid = K.type >= T_IMPASSABLE; const { w, h } = this; let made = 0;
    const within = q.in === undefined ? null : new Uint8Array(this.n); if (within) for (const s of this.cells(q.in!)) within[s] = 1;
    const not = new Uint8Array(this.n); for (const r of q.out ?? []) for (const s of this.cells(r)) not[s] = 1;
    const zone = new Uint8Array(this.n); for (const s of this.cells('@zones')) zone[s] = 1;
    const gap = q.gap ?? 1; const same = q.same ?? 2; const mine: Sq[] = [];
    const good = (c: Sq[], tight: boolean): boolean => {
      let z = 0;
      for (const s of c) {
        if (this.lock[s] & (q.loose ? FIX | MARK : FIX | MARK | KEEP) || this.type[s] > T_OPEN || not[s] || (within && !within[s])) return false;
        if (this.kind[s] && !(q.on ? q.on.includes(this.kind[s]) : this.base.has(this.kind[s]))) return false;
        if (zone[s]) z++;
      }
      if (z && !q.zone && (solid || q.clear || z * 5 > c.length * 2)) return false;
      const near = this.heavy(); const g = tight ? 0 : gap;
      if (g) for (const s of c) if (near[s] <= g * 2) return false;
      if (solid && K.type === T_BLOCKING) { const b = this.blocks(); for (const s of c) if (b[s] < (q.walls ?? 4) * 2) return false; }
      return true;
    };
    for (const id of this.printed ? q.from ?? [] : []) {
      const d = this.drawn[id]; if (!d || made >= count[1]) continue;
      const r = bounds(w, d); if (q.fit) { r.w = Math.min(r.w, q.w[1]); r.h = Math.min(r.h, q.h[1]); } const c = this.shape(q.shape === 'blob' || !q.shape ? 'blob' : q.shape === 'ridge' ? 'rect' : 'rect', r.w, r.h).map(([i, j]) => this.at(r.x + i, r.y + j)).filter((s) => !(this.lock[s] & (FIX | MARK | KEEP)) && this.type[s] === T_OPEN && !not[s]);
      if (c.length < 2) continue;
      this.put(`${base}${++made}`, kind, c, { name: q.name, sem: [...(q.sem ?? []), `drawn:${id}`] }); mine.push(...c);
    }
    const A = this.placed.zA ? this.dist('zA') : null; const B = this.placed.zB ? this.dist('zB') : null; let bal = 0;
    for (let tries = 0; made < want && tries < 60; tries++) {
      let best: Sq[] | null = null; let bv = -1; const tight = tries > 40; const mm = mine.length ? distMap(w, h, mine) : null; const rules = this.legal(q.at);
      for (let k = 0; k < 14; k++) {
        let a = this.r.int(q.w[0], q.w[1]); let c = this.r.int(q.h[0], q.h[1]); if (this.r.below(2)) [a, c] = [c, a];
        const x0 = this.r.int(0, w - a); const y0 = this.r.int(0, h - c);
        const cells: Sq[] = []; let on = true;
        for (const [i, j] of this.shape(q.shape ?? 'blob', a, c)) { const x = x0 + i; const y = y0 + j; if (x < 0 || y < 0 || x >= w || y >= h) { on = false; break; } cells.push(this.at(x, y)); }
        if (!on || !cells.length || !good(cells, tight) || !rules(cells)) continue;
        const near = this.heavy(); let v = 99; for (const s of cells) { if (near[s] < v) v = near[s]; }
        if (mm) { let d = 255; for (const s of cells) if (mm[s] < d) d = mm[s]; if (d <= same * 2 && !tight) continue; v = Math.min(v, d >> 1); }
        const mid = cells[cells.length >> 1]; const side = A && B ? Math.sign(A[mid] - B[mid]) : 0;
        v = v * 4 + this.r.below(16) - (side * bal > 0 ? 24 : 0);
        if (v > bv) { bv = v; best = cells; }
      }
      if (!best) continue;
      const mid = best[best.length >> 1]; if (A && B) bal += Math.sign(A[mid] - B[mid]);
      this.put(`${base}${++made}`, kind, best, { name: q.name, sem: q.sem }); mine.push(...best);
    }
    if (made < count[0]) this.fail(`${made} of ${count[0]} ${base}`);
    return made;
  }
  /** Ground kinds that count as empty for scattering. */
  base = new Set<string>(['']);
  blocks(): Uint8Array {
    let m = this.maps.get('#blocks');
    if (!m) { const c: Sq[] = []; for (let s = 0; s < this.n; s++) if (this.type[s] === T_BLOCKING) c.push(s); m = distMap(this.w, this.h, c); this.maps.set('#blocks', m); }
    return m;
  }
  /** Covers the whole board with one kind of ground, or with solid rock to carve. */
  ground(kind: string, name?: string): void { this.put('ground', kind, this.rect(0, 0, this.w, this.h), { name, lock: false }); this.base.add(kind); }
}

/* --------------------------------------------------------------------- layouts */

/** North-to-south line that wanders between `lo` and `hi`: one x for each row, changing by one square at most every `hold` rows. */
function wander(b: Board, start: number, lo: number, hi: number, hold: number, len = b.h): number[] {
  const out: number[] = []; let x = start; let since = hold; let dir = 0;
  for (let y = 0; y < len; y++) {
    if (!b.printed && since >= hold && b.r.below(3) === 0) { if (dir === 0 || b.r.below(4) === 0) dir = b.r.below(2) ? 1 : -1; const nx = x + dir; if (nx >= lo && nx <= hi) { x = nx; since = 0; } else dir = -dir; }
    out.push(x); since++;
  }
  return out;
}
/** Three things about as far from each other as their `field` allows, evenly spaced. */
function triangle(b: Board, ids: readonly string[], field: readonly Sq[], lo: number, hi: number, q: SpotQ, even = 4): void {
  const [i1, i2, i3] = ids; const s1 = b.spot(i1, { ...q, in: field })[0];
  const d1 = b.dist([s1]); const second = b.spots({ ...q, in: field, at: [...(q.at ?? []), [[s1], lo, hi]] });
  const pairs: [Sq, Sq, number][] = [];
  for (const s2 of second) { const d2 = b.dist([s2]); for (const s3 of second) if (s3 > s2 && d2[s3] >= lo * 2 && d2[s3] <= hi * 2) { const v = [d1[s2], d1[s3], d2[s3]]; const spread = Math.max(...v) - Math.min(...v); if (spread <= even) pairs.push([s2, s3, v[0] + v[1] + v[2]]); } }
  if (!pairs.length) b.fail(`no triangle for ${i1}`);
  let p = pairs[b.printed ? 0 : b.r.below(pairs.length)];
  if (b.printed) { const near = (s: Sq, id: string): number => { const c = b.cells(b.book(id)); if (!c.length) return 0; const m = c[0]; const dx = (s % b.w) - (m % b.w); const dy = ((s / b.w) | 0) - ((m / b.w) | 0); return dx * dx + dy * dy; }; let bv = 1e9; for (const [a, c, t] of pairs) for (const [x, y] of [[a, c], [c, a]]) { const v = near(x, i2) + near(y, i3); if (v < bv) { bv = v; p = [x, y, t]; } } }
  b.spot(i2, { ...q, in: [p[0]] }); b.spot(i3, { ...q, in: [p[1]] });
}
/** Boulders and a little scrub: the ordinary pieces that the parties add in step 7. */
function wilds(b: Board, boulders: Span, scrub: Span, on?: string[]): void {
  if (boulders[1]) b.scatter('rk', 'boulder', boulders, { w: [1, 2], h: [1, 2], shape: 'rect', gap: 1, same: 5, clear: true, on });
  if (scrub[1]) b.scatter('sc', 'scrub', scrub, { w: [2, 4], h: [2, 3], gap: 1, same: 5, on });
}

/** Width of a muddy or crumbling rim for each square, in half inches: at least one square all round, and wider in lumps. */
function rim(b: Board, lumps: number): (s: Sq) => number {
  const v = Array.from({ length: 81 }, () => (b.printed ? 3 : 3 + 2 * b.r.below(lumps + 1))); return (s) => v[((((s / b.w) | 0) >> 2) * 9 + ((s % b.w) >> 2))];
}

const LAYOUTS: Record<string, Def> = {
  /* ------------------------------------------------------------- Greenmark */
  // The Hunt: winding trails tie three Chests together around the wallow.
  'greenmark-1': { big: { boar: 2 }, run(b) {
    b.zones('LE'); b.edge('x');
    const wx = b.int(15, 19, 17); const wy = b.int(15, 19, 17);
    b.protect(b.rect(wx - 2, wy - 2, 6, 6));
    const xs = wander(b, b.int(9, 12, 10), 8, 12, 2); b.put('t1', 'trail', b.path(xs.map((x, y) => [x, y] as const)), { sem: ['drawn:t1'] });
    const y2 = b.int(23, 28, 24); const x3 = b.int(23, 27, 25);
    b.put('t2', 'trail', b.path([[xs[y2] + 1, y2], [18, y2 + b.int(-1, 1, 0)], [x3, y2 + b.int(-1, 1, 0)], [b.w - 1, y2 + b.int(-3, 3, 0)]], b.int(1, 1)), { sem: ['drawn:t2'] });
    const x4 = b.int(20, 26, 23); b.put('t3', 'trail', b.path([[x3, y2 - 2], [x3 + b.int(-1, 1, 0), 17], [x3 + b.int(-1, 2, 0), 10], [x4, 0]]));
    if (b.chance(60, false)) { const y5 = b.int(7, 11); b.put('t4', 'trail', b.path([[xs[y5] + 1, y5], [16, y5 + b.int(-2, 1)], [x4 + b.int(0, 1), y5 + b.int(-1, 1)]])); }
    b.free(b.rect(wx - 2, wy - 2, 6, 6)); b.put('wal', 'mud', b.rect(wx, wy, 2, 2), { name: 'Mud Wallow', sem: ['wallow'], mark: true });
    b.protect(b.ring(b.placed.wal, 3), KEEP);
    b.scatter('thicket', 'thicket', [1, 1], { w: [5, 7], h: [4, 6], in: b.rect(13, b.chance(50, true) ? 1 : 24, 10, 10), from: ['thk'], gap: 0 });
    b.scatter('tree', 'tree', [5, 7], { w: [6, 9], h: [5, 7], gap: 1, same: 2, from: ['tree'] });
    b.scatter('thicketb', 'thicket', [2, 3], { w: [5, 7], h: [4, 6], gap: 1 }); b.rename('thicketb', 'thicket', 1);
    b.monster('boar', { n: 2, at: [['wal', 1, 2]], name: 'Great Forest Boar' });
    for (const [i, f] of [[1, (x: number) => x < 15], [2, (x: number) => x > 20], [3, () => true]] as const) b.spot(`c${i}`, { at: [['t1|t2|t3|t4', 1, 1.5], ['c*', 6, null]], test: (_, x) => f(x), name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { at: [['t1|t2|t3|t4', null, 4], ['wal', 10, null]] });
    b.group('g2', { in: 'thicket*', cover: 'only', at: [['@zones', 8, null]] });
    wilds(b, [2, 3], [2, 4]);
  } },
  // Whispering Grove: a bare circle of stones in a ring of forest.
  'greenmark-2': { turn: 'swap', run(b) {
    b.zones('corner'); b.edge('x');
    const d = b.int(12, 15, 14); const clr = b.disc(b.w, b.h, d); b.put('clr', 'clearing', clr, { name: 'Central Clearing', lock: false }); b.area('rim', b.ring(clr), 'area', 'Edge of the Clearing');
    triangle(b, ['s1', 's2', 's3'], clr, 6, 8, { kind: 'stone', at: [['rim', 2, 5]], sem: ['stone'] }, 4);
    b.protect(clr);
    const tr = b.rect(20, 0, 16, 14); const bl = b.rect(0, 22, 16, 14); const verge = b.verge();
    b.scatter('tree', 'tree', [2, 2], { w: [7, 9], h: [6, 8], in: [...tr, ...bl], gap: 0, same: 12, from: ['tr1', 'tr2'], clear: true, at: [['s1|s2|s3', 9, null], [verge, null, 0]] });
    const side = (s: Sq): boolean => s % b.w > ((s / b.w) | 0); const [ta, tb] = side(b.placed.tree1[0]) ? ['tree1', 'tree2'] : ['tree2', 'tree1'];
    if (side(b.placed.tree1[0]) === side(b.placed.tree2[0])) b.fail('both forests on one side');
    for (const [id, wood] of [['c1', ta], ['c2', tb]]) b.spot(id, { in: b.placed[wood].filter((s) => verge.includes(s)), cover: 'only', edge: 0, at: [['s1|s2|s3', 8, null]], name: 'Treasure Chest', sem: ['chest'] });
    b.scatter('treeb', 'tree', [2, 3], { w: [6, 9], h: [5, 7], gap: 1 }); b.rename('treeb', 'tree', 2);
    const brink = b.rect(0, 0, 36, 36).filter((s) => edgeGap(b.w, b.h, [s]) < 10);
    b.scatter('ug', 'undergrowth', [6, 7], { w: [4, 7], h: [3, 5], gap: 1, same: 2, in: brink, from: ['ug'] });
    b.group('g1', { at: [['s1|s2|s3', null, 3]] }); b.group('g2', { in: 'clr', at: [['rim', 4, 4]] }); b.group('g3', { at: [['c1|c2', null, 3]] });
    wilds(b, [2, 4], [0, 0]);
  } },
  // Bandit's Toll: one road, one barricade across it, and woods that let the patient walk around it.
  'greenmark-3': { run(b) {
    b.zones('SE'); b.edge('x', 'NESW', 'Battlefield edges (solo and co-op play)');
    const wide = b.int(3, 4, 4); const xs = wander(b, b.int(15, 18, 16), 14, 19, 5); const y0 = b.int(17, 18, 17);
    for (let y = y0 - 3; y <= y0 + 3; y++) xs[y] = xs[y0];
    for (let y = y0 + 4; y < b.h; y++) if (Math.abs(xs[y] - xs[y - 1]) > 1) xs[y] = xs[y - 1] + Math.sign(xs[y] - xs[y - 1]);
    for (let y = y0 - 4; y >= 0; y--) if (Math.abs(xs[y] - xs[y + 1]) > 1) xs[y] = xs[y + 1] + Math.sign(xs[y] - xs[y + 1]);
    const trail = b.put('trail', 'trail', xs.flatMap((x, y) => b.rect(x, y, wide, 1)), { name: 'Trail', sem: ['road'] });
    // 12281 (RC531): the Barricade is as long as the Trail is wide. The two draws stay, so that the rest of the board is what it was.
    b.int(2, 3, 3); b.chance(50); const long = wide, bx = xs[y0];
    b.put('bar', 'toll', b.rect(bx, y0, long, 1));
    b.spot('w1', { in: trail, zone: true, test: (_, __, y) => y === 8, name: 'Stolen Wagon 1', sem: ['wagon', 'chest'] });
    b.spot('w3', { in: trail, zone: true, test: (_, __, y) => y === b.h - 9, name: 'Stolen Wagon 3', sem: ['wagon', 'chest'] });
    b.spot('w2', { in: trail, by: 'bar', test: (_, x, y) => y === y0 - 1 && x >= bx && x < bx + long, name: 'Stolen Wagon 2', sem: ['wagon', 'chest'] });
    b.monster('cap', { at: [['w2', 1, 1]], test: (_, __, y) => y < y0, name: 'Toll Captain' });
    const left = b.rect(0, 0, 14, b.h); const right = b.rect(22, 0, 14, b.h); const far = b.rect(0, 13, b.w, 10).filter((s) => b.dist('w1|w2|w3')[s] >= 16);
    b.scatter('tree', 'tree', [2, 2], { w: [5, 6], h: [4, 6], in: [...left, ...right], at: [['w1|w2|w3', 8, null], ['@zones', 8, null]], same: 10, from: ['trA'], gap: 0 });
    b.scatter('treeb', 'tree', [4, 6], { w: [5, 8], h: [4, 6], in: [...left, ...right], gap: 0, same: 2, from: ['trB'] }); b.rename('treeb', 'tree', 2);
    b.group('g1', { at: [['w1', null, 3]], out: ['trail'] }); b.group('g2', { at: [['w3', null, 3]], out: ['trail'] });
    b.group('g3', { in: far, cover: 'only' });
    b.scatter('ug', 'undergrowth', [3, 4], { w: [4, 6], h: [3, 5], gap: 1, from: ['ugA'] });
    wilds(b, [2, 4], [0, 0]);
  } },
  // Spider's Silk Route: a webbed ravine with slopes down to it, and high banks above.
  'greenmark-4': { snug: 3, big: { boss: 2 }, climb: true, run(b) {
    b.zones('SE'); b.edge('x');
    const wide = b.int(6, 8, 7); let top = 18 - (wide >> 1); const rav: Sq[] = []; const tops: number[] = []; const bots: number[] = [];
    let bot = top + wide - 1; const lo = b.int(6, wide, wide);
    for (let x = 0; x < b.w; x++) {
      if (!b.printed && x % 3 === 0) { const t = top + b.r.int(-1, 1); if (t >= 13 && t <= 16) top = t; bot = Math.max(top + lo - 1, Math.min(top + 7, bot + b.r.int(-1, 1))); if (bot > 22) bot = 22; if (bot - top + 1 < 6) top = bot - 5; }
      tops.push(top); bots.push(bot); for (let y = top; y <= bot; y++) rav.push(b.at(x, y));
    }
    b.put('rav', 'ravine', rav, { lock: false }); b.protect(rav);
    // Two or three slopes on each bank
    let n = 0; for (const side of [0, 1]) for (const x0 of side ? [b.int(3, 6, 4), b.int(16, 20, 13), b.int(29, 32, 30)] : [b.int(4, 7, 5), b.int(15, 19, 22), b.int(28, 31, 31)]) { const c: Sq[] = []; for (let x = x0; x < x0 + 3; x++) c.push(b.at(x, side ? bots[x0 + 1] : tops[x0 + 1])); b.put(`sl${++n}`, 'slope', c, { h: -1, name: 'Slope' }); b.protect(b.ring(c), KEEP); }
    const web = (i: number, x: number, y: number, d: number, from?: string): void => { b.put(`w${i}`, 'web', b.rect(x, y, d, d), { h: -2, sem: from ? [`drawn:${from}`] : [] }); };
    const cy = Math.max(tops[17], tops[18], tops[19]) + 2; web(1, 17, cy, 3, 'w2');
    const count = b.int(5, 7, 5); const slots = [[6, 9], [26, 29], [12, 13], [22, 23], [1, 3], [32, 33]];
    for (let i = 2; i <= count; i++) { const [a, c] = slots[i - 2]; const x = b.int(a, c, [8, 27, 13, 23, 2, 33][i - 2]); const d = i <= 3 ? 3 : b.int(2, 3, 2); const t = Math.max(...tops.slice(x, x + d)); const u = Math.min(...bots.slice(x, x + d)); web(i, x, b.int(t + 1, Math.max(t + 1, u - d), t + 2), d); }
    b.spot('b1', { in: 'w1', name: 'Central Silk Bundle', sem: ['bundle'], test: (_, x) => x === 18, from: 'b2' });
    b.spot('b2', { in: 'w2', at: [['b1', 4, null]], name: 'Silk Bundle', sem: ['bundle'], from: 'b1' }); b.spot('b3', { in: 'w3', at: [['b1', 4, null], ['b2', 4, null]], name: 'Silk Bundle', sem: ['bundle'] });
    b.monster('boss', { n: 2, at: [['b1', null, 1]], in: 'rav', name: 'Broodmother' });
    for (const t of ['t1', 't2']) b.monster(t, { in: 'rav', at: [['boss', 1, 2]], name: 'Giant Tarantula' });
    for (const t of ['t3', 't4']) b.monster(t, { in: 'w2', name: 'Giant Tarantula' });
    const banks = b.rect(0, 0, b.w, b.h).filter((s) => b.elev[s] === 0);
    b.spot('c1', { in: banks, at: [['rav', 1, 2]], test: (_, x, y) => y < 18 && y >= 8 && x >= 8 && x < 28, from: 'c1', name: 'Treasure Chest', sem: ['chest'] });
    b.spot('c2', { in: banks, at: [['rav', 1, 2]], test: (_, x, y) => y > 18 && y < 28 && x >= 8 && x < 28, from: 'c2', name: 'Treasure Chest', sem: ['chest'] });
    b.scatter('tree', 'tree', [4, 6], { w: [4, 7], h: [3, 5], in: banks, at: [['rav', 1, 4]], gap: 1, from: ['tr1', 'tr2'] });
    b.group('g1', { in: banks, at: [['rav', 1, 3]] });
    b.scatter('ug', 'undergrowth', [2, 4], { w: [3, 5], h: [2, 4], in: banks, gap: 1 }); wilds(b, [3, 5], [0, 0]);
  } },
  // Ambushed Emissary: clues in glades, Chests deep in the trees.
  'greenmark-5': { turn: 'swap', run(b) {
    b.zones('corner'); b.edge('x');
    const at = b.pins.camp; const cx = at !== undefined ? at % b.w : b.chance(50, true) ? b.int(18, 24, 22) : b.int(8, 14); const cy = at !== undefined ? (at / b.w) | 0 : b.chance(50, false) ? b.int(18, 24) : b.int(8, 14, 9);
    b.put('camp', 'camp', b.rect(cx, cy, 4, 4), { name: 'Makeshift Bandit Camp' }); b.protect(b.ring(b.placed.camp), KEEP); b.area('campc', b.rect(cx + 1, cy + 1, 2, 2), 'area', 'Centre of the Camp');
    b.scatter('tree', 'tree', [2, 2], { w: [7, 9], h: [6, 8], gap: 1, same: 14, from: ['tr1', 'tr2'], clear: true, at: [['camp', 2, null], ['zA', 7, null], ['zB', 7, null]] });
    b.spot('c1', { in: 'tree1', cover: 'only', keep: 0, name: 'Treasure Chest', sem: ['chest'], from: 'c1' }); b.spot('c2', { in: 'tree2', cover: 'only', keep: 0, name: 'Treasure Chest', sem: ['chest'], from: 'c2' });
    for (let i = 1; i <= 4; i++) b.spot(`k${i}`, { at: [['k*', 6, null], ['camp', 6, null], ['c1|c2', 8, null], ['@zones', 3, null]], keep: 2, name: 'Clue', sem: ['clue'], score: (_, x, y) => -Math.abs((i % 2 ? 1 : -1) * 6 + x + y - 35) });
    b.group('g1', { at: [['k1', 1, 4]] }); b.group('g2', { at: [['k2', 1, 4]] }); b.group('g3', { at: [['campc', 6, 6]] });
    b.scatter('treeb', 'tree', [3, 4], { w: [7, 11], h: [5, 8], gap: 1 }); b.rename('treeb', 'tree', 2);
    b.scatter('ug', 'undergrowth', [2, 3], { w: [4, 7], h: [3, 5], gap: 1, from: ['ug1'] }); wilds(b, [3, 5], [0, 0]);
  } },
  // Ritual of the Old Growth: the Mother Tree and its grove fill the middle.
  'greenmark-6': { big: { ent: 3 }, foot: [2, 3], run(b) {
    b.zones('LE'); b.edge('x');
    const tree = b.put('tree', 'greattree', b.disc(b.w, b.h, 4), { name: 'Mother Tree', sem: ['mother-tree'] });
    const d = b.dist('tree'); const grove = b.rect(0, 0, b.w, b.h).filter((s) => d[s] > 0 && d[s] <= 12); b.put('grove', 'grove', grove, { lock: false });
    b.monster('ent', { n: 3, by: tree, cover: true, in: 'grove', name: 'Old Growth Treant' });
    b.spot('tot', { by: tree, at: [['ent', 1, 1.5]], cover: true, keep: 0, name: 'Heartwood Totem', sem: ['objective'] });
    const rim = grove.filter((s) => neighbours(b.w, b.h, s).some((q) => d[q] > 12) && d[s] >= 11);
    triangle(b, ['c1', 'c2', 'c3'], rim, 10, 20, { cover: true, keep: 0, name: 'Treasure Chest', sem: ['chest'] }, 3);
    // Approach paths, one from each long edge and sometimes one from a short edge
    const wy = b.int(10, 25, 18); const ey = b.int(10, 25, 9); b.protect(grove);
    const lane = (id: string, pts: [number, number][]): void => { b.put(id, 'trail', b.path(pts, 2).filter((s) => !d || d[s] > 12), { name: 'Approach path' }); };
    lane('p1', [[0, wy], [5, wy + b.int(-2, 2, 0)], [12, 17]]); lane('p2', [[34, ey], [28, ey + b.int(-2, 2, 0)], [22, 17]]); lane('p3', b.chance(50, true) ? [[b.int(10, 24, 26), 0], [b.int(13, 22, 24), 5], [18, 12]] : [[b.int(10, 24), 34], [b.int(13, 22), 30], [18, 23]]);
    b.group('g1', { at: [['tree', 6.5, 8]], out: ['grove'] }); b.group('g2', { in: 'p1|p2|p3' }); b.group('g3', { at: [['c1|c2|c3', 1, 3]] });
    b.protect(b.ring(grove)); b.scatter('trees', 'tree', [4, 6], { w: [5, 8], h: [5, 9], gap: 1, from: ['tr1', 'tr2'] });
    b.scatter('ug', 'undergrowth', [2, 3], { w: [4, 6], h: [3, 5], gap: 1, from: ['ug'] }); wilds(b, [3, 5], [0, 0]);
  } },
  /* -------------------------------------------------------------- Ashlands */
  // Fallen Observatory: a broken dome between two stepped platforms, with alcoves out in the ruins.
  'ashlands-1': { run(b) {
    b.zones('LE'); b.edge('x');
    b.put('dome', 'flagstone', b.rect(15, 15, 6, 6), { name: 'Collapsed Dome', sem: ['dome', 'ruin'] });
    const j = b.int(0, 1, 0); const k = b.int(0, 1, 0);
    b.put('p1', 'platform', b.rect(12 + j, 12 + k, 2, 2), { name: 'Observation Platform' }); b.put('p2', 'platform', b.rect(22 - k, 22 - j, 2, 2), { name: 'Observation Platform' });
    const steps = (id: string, x: number, y: number, side: number): void => { const c = [b.rect(x, y - 1, 2, 1), b.rect(x - 1, y, 1, 2), b.rect(x, y + 2, 2, 1), b.rect(x + 2, y, 1, 2)][side]; b.put(id, 'stair', c, { name: 'Broken steps' }); b.protect(b.ring(c), KEEP); };
    steps('st1', 12 + j, 12 + k, b.int(0, 1, 1)); steps('st2', 22 - k, 22 - j, b.int(2, 3, 3));
    b.spot('pc1', { in: 'p1', name: 'Treasure Chest', sem: ['chest'] }); b.spot('pc2', { in: 'p2', name: 'Treasure Chest', sem: ['chest'] });
    b.spot('lens', { in: b.rect(17, 17, 2, 2), kind: 'pedestal', name: 'Star Lens pedestal', keep: 0 });
    // 12598: 2"×2" sections, each at least 2" from the others: three of the dome's four corners.
    b.shuffle([[15, 15], [19, 15], [15, 19], [19, 19]].slice(0, 4)).slice(0, 3).forEach(([x, y], i) => { b.put(`u${i + 1}`, 'unstable', b.rect(x, y, 2, 2).filter((s) => b.placed.dome.includes(s)), { name: 'Unstable Floor' }); });
    b.monster('sen', { in: 'dome', at: [['lens', 1, 2]], name: 'Observatory Sentinel' });
    b.protect(b.rect(14, 14, 8, 8), KEEP);
    b.alcoves(['al1', 'al2', 'al3'], 2, 2, { at: [['dome', 5, 11], ['p1|p2', 3, null], ['@zones', 2, null]], apart: 9, toward: 'dome', name: 'Ruin alcove', floor: 'flagstone' });
    for (const i of [1, 2, 3]) b.spot(`or${i}`, { in: `al${i}`, keep: 0, name: 'Bronze Orrery Fragment', sem: ['fragment'] });
    b.free(b.rect(14, 14, 8, 8), KEEP);
    b.scatter('w', 'wall', [4, 6], { w: [3, 5], h: [1, 1], shape: 'line', at: [['dome', 1, 5]], gap: 1, same: 2, walls: 3, from: ['w1', 'w2', 'w3'], name: 'Broken wall' });
    b.scatter('ru', 'rubble', [3, 4], { w: [4, 6], h: [3, 5], at: [['dome', 1, 9]], gap: 1, same: 3, from: ['ru1', 'ru2'] });
    b.group('g1', { in: 'ru*', cover: 'only' }); b.group('g2', { in: b.cells('al1|al2|al3').filter((s) => b.type[s] === T_OPEN), room: 6 });
    b.scatter('co', 'column', [3, 5], { w: [1, 2], h: [1, 1], shape: 'rect', same: 5, clear: true }); b.scatter('sc', 'scrub', [2, 4], { w: [3, 5], h: [2, 4], same: 5 });
  } },
  // Guardian's Test: a great court under broken colonnades, and one sealed way out.
  'ashlands-2': { run(b) {
    b.zones('SE');
    const cx = b.int(10, 11, 10); const cy = b.int(10, 11, 10); b.put('court', 'court', b.rect(cx, cy, 15, 15), { name: 'Courtyard', lock: false });
    const len = b.pick([4, 6], 1); const gy = b.int(cy + 2, cy + 13 - len, 15); b.put('gate', 'wall', b.rect(35, gy, 1, len), { name: 'Sealed Gateway wall', sem: ['gate'] }); b.put('arch', 'gateway', b.rect(35, gy + (len >> 1) - 1, 1, 2), { name: 'Sealed Gateway', mark: true }); b.protect(b.rect(cx + 15, gy, 20, len), KEEP);
    b.area('exit', b.placed.arch, 'area', 'Sealed Gateway');
    triangle(b, ['pe1', 'pe2', 'pe3'], b.rect(cx + 2, cy + 2, 11, 11), 5, 10, { kind: 'pedestal', sem: ['trial'], keep: 2 }, 5); ['Insight', 'Might', 'Will'].forEach((n, i) => { b.pieces.find((p) => p.id === `pe${i + 1}`)!.name = `Pedestal of ${n}`; });
    b.area('mid', b.rect(cx + 6, cy + 6, 3, 3), 'area', 'Centre of the Courtyard'); b.protect(b.rect(cx + 5, cy + 5, 5, 5));
    b.protect(b.placed.court);
    // Side chambers stand off the west and east sides of the court
    b.alcoves(['ch1'], 3, 2, { in: b.rect(0, 7, cx, 22), at: [['court', 1.5, 5]], toward: 'mid', name: 'Side chamber' }); b.alcoves(['ch2'], 3, 2, { in: b.rect(cx + 15, 7, 35 - cx - 15, 22), at: [['court', 1.5, 5], ['gate', 3, null]], toward: 'mid', name: 'Side chamber' });
    b.spot('c1', { in: 'ch1', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'ch2', keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    // Colonnades: pillars one square apart along the edge of the court
    const sides: [number, number, number, number][] = [[cx, cy - 1, 1, 0], [cx + 9, cy - 1, 1, 0], [cx, cy + 15, 1, 0], [cx + 9, cy + 15, 1, 0], [cx - 1, cy + 5, 0, 1], [cx + 15, cy + 5, 0, 1]]; let n = 0;
    for (const [x, y, dx, dy] of b.shuffle(sides).slice(0, b.int(4, 6, 5))) { const o = b.int(0, 1, 0); const c: Sq[] = []; for (let i = 0; i < 3; i++) { const s = b.at(x + dx * (i * 2 + o), y + dy * (i * 2 + o)); if (!(b.lock[s] & (FIX | KEEP)) && !b.type[s]) c.push(s); } if (c.length > 1) b.put(`pil${++n}`, 'pillar', c, { name: 'Colonnade' }); }
    if (n < 4) b.fail(`${n} colonnades`);
    b.group('g1', { at: [['pil1|pil2|pil3|pil4|pil5|pil6', 1, 1.5]], cover: false }); b.edge('g2', 'WE', 'Random Monster Group 2 arrives here'); b.groups.push({ id: 'g2', off: true, q: { in: 'g2', edge: 0 } });
    b.scatter('ru', 'rubble', [4, 6], { w: [3, 5], h: [3, 4], gap: 1, same: 3, from: ['rub'] }); b.scatter('fp', 'fallen', [2, 4], { w: [2, 3], h: [1, 1], shape: 'line', clear: true, same: 5 });
    b.free(b.placed.court.filter((s) => b.kind[s] === 'court'), FIX); b.scatter('cr', 'rubble', [2, 3], { w: [2, 3], h: [2, 3], in: 'court', on: ['court'], at: [['pe1|pe2|pe3', 2, null], ['mid', 2, null]], same: 4, name: 'Scattered rubble' });
  } },
  // Shifting Sands of Time: four unstable grounds around a bare ruin, and walls that make each a choke point.
  'ashlands-3': { turn: 'swap', run(b) {
    b.zones('corner'); b.edge('xa', 'SE', 'Party A escapes here'); b.edge('xb', 'NW', 'Party B escapes here'); b.edge('g4', 'NESW', 'Random Monster Group 4 arrives here');
    const rx = b.int(15, 17, 16); const ry = b.int(15, 17, 16); b.put('ruin', 'flagstone', b.rect(rx, ry, 4, 4), { name: 'Central Ruin Footprint', sem: ['ruin'] }); b.protect(b.ring(b.placed.ruin), KEEP);
    // "Near the Central Ruin" is within 3" of it (R-23), and the zones keep 6" from each other: one off each corner of the ruin, or slid along its side.
    const off = [[1, 1], [1, 2], [2, 1], [2, 2], [3, 0], [0, 3], [3, -1], [-1, 3]] as const; const near = (i: number, [a, c]: readonly [number, number]): [number, number] => [i === 0 || i === 3 ? rx - a - 2 : rx + 3 + a, i < 2 ? ry - c - 2 : ry + 3 + c];
    let u = [0, 1, 2, 3].map((i) => near(i, [2, 2])); for (let k = 0; k < 40 && !b.printed; k++) { const v = [0, 1, 2, 3].map((i) => near(i, off[b.r.below(off.length)])); if (v.every((p, i) => v.every((q, j) => j <= i || setDist(b.w, b.rect(p[0], p[1], 3, 3), b.rect(q[0], q[1], 3, 3)) >= 12))) { u = v; break; } }
    u.forEach(([x, y], i) => { b.put(`uz${i + 1}`, 'unstable', b.rect(x, y, 3, 3)); b.protect(b.ring(b.placed[`uz${i + 1}`]), KEEP); });
    b.free(b.ring(b.cells('uz1|uz2|uz3|uz4')), KEEP);
    b.scatter('wl', 'wall', [2, 3], { w: [3, 6], h: [1, 1], shape: 'line', at: [['uz1|uz2|uz3|uz4', 1, 1]], same: 6, walls: 4, from: ['wl1', 'wl2', 'wl3'], gap: 0, name: 'Ruined wall' });
    b.scatter('wlb', 'wall', [4, 5], { w: [3, 5], h: [3, 5], shape: 'ell', same: 3, name: 'Ruined wall' }); b.rename('wlb', 'wl', Object.keys(b.placed).filter((i) => /^wl\d/.test(i)).length);
    b.scatter('oc', 'outcrop', [2, 3], { w: [4, 6], h: [3, 5], gap: 1, same: 6, from: ['oc1', 'oc2'] });
    b.group('g1', { at: [['uz1', 1, 4]] }); b.group('g2', { at: [['uz3', 1, 4]] }); b.group('g3', { in: 'ruin' });
    b.scatter('ru', 'rubble', [2, 4], { w: [3, 4], h: [2, 4], same: 4 }); b.scatter('sc', 'scrub', [3, 5], { w: [3, 5], h: [2, 4], same: 4 });
  } },
  // Sealed Archive: two galleries, two reading rooms, and the hall in the heart of the stacks.
  'ashlands-4': { snug: 3, run(b) {
    b.zones('SE'); b.edge('x');
    const F: Sq[] = []; const fl = (id: string, kind: string, c: Sq[], name: string): void => { F.push(...b.put(id, kind, c, { name })); };
    fl('hall', 'hall', b.rect(14, 16, 8, 4), 'Archive Hall');
    const aw = b.int(6, 8, 8); const ah = b.int(6, 9, 8); const ay = b.int(14, 22 - ah + 0, 14); const bw = b.int(6, 8, 8); const bh = b.int(6, 9, 8); const by = b.int(14, 22 - bh, 14);
    const ax = 12 - aw - b.int(1, 2, 1); const bx = 24 + b.int(1, 2, 1) - 1;
    fl('ch1', 'floor', b.rect(ax, ay, aw, ah), 'Side chamber'); fl('ch2', 'floor', b.rect(bx, by, bw, bh), 'Side chamber');
    const y1 = b.int(17, 18, 17) - 0; const y2 = b.int(17, 18, 17); const c1 = b.rect(ax + aw, Math.min(y1, 18), 14 - ax - aw, 2); const c2 = b.rect(22, Math.min(y2, 18), bx - 22, 2);
    fl('co1', 'tunnel', c1, 'Connecting corridor'); fl('co2', 'tunnel', c2, 'Connecting corridor');
    const gn = b.int(9, 10, 9); const gs = b.int(25, 26, 25); const n0 = b.int(3, 6, 5); const n1 = b.int(29, 32, 30); const s0 = b.int(3, 6, 5); const s1 = b.int(29, 32, 30);
    fl('gn', 'tunnel', b.rect(n0, gn, n1 - n0 + 1, 2), 'Outer corridor'); fl('gs', 'tunnel', b.rect(s0, gs - 1, s1 - s0 + 1, 2), 'Outer corridor');
    const nx = b.int(15, 19, 17); const sx = b.int(15, 19, 17); fl('co3', 'tunnel', b.rect(nx, gn + 2, 2, 14 - gn), 'Connecting corridor'); fl('co4', 'tunnel', b.rect(sx, 20, 2, gs - 21), 'Connecting corridor');
    // Each reading room also opens on one or both galleries, so nobody has to pass through the hall
    const link = (id: string, x: number, y: number, h: number): void => { if (h > 0) fl(id, 'tunnel', b.rect(x, y, 2, h), 'Passage'); };
    const up = b.chance(50, true); link('co5', ax + b.int(1, aw - 3, 2), up ? gn + 2 : ay + ah, up ? ay - gn - 2 : gs - 1 - ay - ah); link('co6', bx + b.int(1, bw - 3, 2), up ? by + bh : gn + 2, up ? gs - 1 - by - bh : by - gn - 2);
    if (b.chance(50, false)) { link('co7', ax + b.int(1, aw - 3), up ? ay + ah : gn + 2, up ? gs - 1 - ay - ah : ay - gn - 2); link('co8', bx + b.int(1, bw - 3), up ? gn + 2 : by + bh, up ? by - gn - 2 : gs - 1 - by - bh); }
    // Solid stone between the rooms, a wall one square thick outside
    const env = b.rect(Math.min(n0, s0, ax) - 1, gn - 1, Math.max(n1, s1, bx + bw - 1) - Math.min(n0, s0, ax) + 3, gs - gn + 3); const inside = new Set(F); const solid = env.filter((s) => !inside.has(s));
    const keep = b.dist(F); b.put('wall', 'ruin', solid.filter((s) => keep[s] <= 5), { name: 'Archive walls' }); b.fill('ruin', 'Collapsed stone archives', F);
    const halfDoor = (id: string, test: (x: number, y: number) => boolean): void => { b.open(id, 'doorway', 'wall', 2, test); };
    halfDoor('dw1', (x, y) => y < gn && x < 17); halfDoor('dw2', (x, y) => y < gn && x > 18); halfDoor('dw3', (x, y) => y > gs && x < 17); halfDoor('dw4', (x, y) => y > gs && x > 18);
    b.spot('cod', { in: b.rect(16, 17, 4, 2), kind: 'pedestal', keep: 1, name: 'Archive Codex lectern', sem: ['lectern'] }); b.monster('war', { in: 'hall', at: [['cod', 1, 2]], name: 'Libram Warden' });
    const lanes = b.shuffle(['co3', 'co1', 'co2', 'co4']).slice(0, 3).sort(); const order = b.printed ? ['co3', 'co1', 'co2'] : lanes; order.forEach((c, i) => b.spot(`dh${i + 1}`, { in: c, keep: 0, name: 'Dust Hazard', sem: ['hazard'] }));
    const two = b.chance(50, true) ? ['ch1', 'ch2'] : ['ch2', 'ch1'];
    b.spot('ca1', { in: two[0], name: 'Tablet Cache', sem: ['cache'] }); b.spot('ca2', { in: two[0], at: [['ca1', 3, null]], name: 'Tablet Cache', sem: ['cache'] }); b.spot('ca3', { in: two[1], name: 'Tablet Cache', sem: ['cache'] });
    b.spot('c1', { in: 'gn', keep: 0, name: 'Treasure Chest', sem: ['chest'], at: [['co3', 4, null]] }); b.spot('c2', { in: 'gs', keep: 0, name: 'Treasure Chest', sem: ['chest'], at: [['co4', 4, null]] });
    b.group('g1', { in: two[1], room: 8 }); b.group('g2', { in: two[0], room: 8 }); b.group('g3', { in: 'gn|gs', at: [['c1|c2', 1, null]], room: 5 });
    // Shelves stand in the reading rooms and leave two squares between them
    b.free([...b.placed.ch1, ...b.placed.ch2], FIX); let n = 0; const aim = b.int(5, 7, 5);
    for (const room of ['ch1', 'ch2']) { const c = b.placed[room]; const r = bounds(b.w, c); for (let i = 0, tries = 0; i < (room === 'ch1' ? aim >> 1 : aim - (aim >> 1)) && tries < 60; tries++) { const up2 = b.r.below(2); const l = b.r.int(2, 3); const x = b.r.int(r.x, r.x + r.w - (up2 ? 1 : l)); const y = b.r.int(r.y, r.y + r.h - (up2 ? l : 1)); const cells = b.rect(x, y, up2 ? 1 : l, up2 ? l : 1); const bl = b.dist('sh*'); if (cells.some((s) => b.lock[s] & (MARK | KEEP) || bl[s] < 6 || b.type[s]) || b.ring(cells).some((s) => b.type[s] === T_OPEN && !c.includes(s))) continue; b.put(`sh${++n}`, b.chance(75, true) ? 'shelf' : 'rubble', cells, { name: 'Book stacks' }); i++; } }
    if (n < 5) b.fail(`${n} book stacks`);
    b.protect([...b.placed.ch1, ...b.placed.ch2]);
    b.scatter('ru', 'rubble', [4, 6], { w: [3, 5], h: [2, 3], gap: 0, same: 3 }); b.scatter('fp', 'column', [2, 4], { w: [1, 2], h: [1, 1], shape: 'rect', clear: true, same: 5 });
  } },
  // Reliquary of Broken Saints: a roofless church that lies across the way between the parties.
  'ashlands-5': { snug: 3, climb: true, run(b) {
    b.zones('LE'); b.edge('x');
    const top = b.int(2, 4, 3); const end = b.int(30, 32, 32); const nave = b.put('nave', 'hall', b.rect(13, top, 10, end - top + 1), { name: 'Nave', lock: false }); const a0 = top + b.int(2, 4, 3); const a1 = end - b.int(1, 3, 2);
    b.put('ai1', 'hall', b.rect(9, a0, 4, a1 - a0 + 1), { name: 'Side aisle', lock: false }); b.put('ai2', 'hall', b.rect(23, a0, 4, a1 - a0 + 1), { name: 'Side aisle', lock: false });
    const all = [...nave, ...b.placed.ai1, ...b.placed.ai2]; b.protect(all); b.shell('wall', 'wall', all, 'Church wall'); b.free(all, FIX);
    const ax = b.int(15, 16, 15); b.put('alt', 'platform', b.rect(ax, top, 5, 3), { name: 'Altar platform', sem: ['altar'] }); b.put('altst', 'stair', b.rect(ax + 1, top + 3, 3, 1), { name: 'Altar steps' }); b.protect(b.ring(b.cells('alt|altst')), KEEP);
    b.spot('rel', { in: b.rect(ax + 1, top, 3, 2), keep: 0, name: "Kest's Reliquary", sem: ['objective'] });
    b.monster('rv1', { by: 'alt', in: 'nave', out: ['altst'], test: (_, x) => x < ax, name: 'Broken Saint Revenant' }); b.monster('rv2', { by: 'alt', in: 'nave', out: ['altst'], test: (_, x) => x > ax + 4, name: 'Broken Saint Revenant' });
    // Pillars divide nave and aisles, two squares apart
    const pil: Sq[] = []; const off = b.int(0, 2, 1); for (let y = a0 + off; y <= a1; y += 3) { if (b.chance(85, true)) pil.push(b.at(13, y)); if (b.chance(85, true)) pil.push(b.at(22, y)); } b.put('pil', 'pillar', pil, { name: 'Nave pillars' });
    b.spot('bf1', { in: 'ai1', name: 'Saintly Bone Fragment', sem: ['fragment'] }); b.spot('bf2', { in: 'ai2', name: 'Saintly Bone Fragment', sem: ['fragment'] });
    b.area('rear', b.rect(13, end + 1, 10, 1), 'area', 'Rear wall of the nave'); b.spot('c1', { in: nave, at: [['rear', null, 3]], test: (_, x) => x < 18, name: 'Treasure Chest', sem: ['chest'], edge: 0 }); b.spot('c2', { in: nave, at: [['rear', null, 3]], test: (_, x) => x >= 18, name: 'Treasure Chest', sem: ['chest'], edge: 0 });
    // Doorways: two on each side, one behind the altar's left or right, and the great door at the rear
    b.open('dw1', 'doorway', 'wall', 2, (x, y) => x < 10 && y < 17); b.open('dw2', 'doorway', 'wall', 2, (x, y) => x < 10 && y > 19); b.open('dw3', 'doorway', 'wall', 2, (x, y) => x > 25 && y < 17); b.open('dw4', 'doorway', 'wall', 2, (x, y) => x > 25 && y > 19); if (end < 33) b.open('dw5', 'doorway', 'wall', 2, (x, y) => y > end && x > 14 && x < 21);
    b.group('g1', { in: b.cells('ai1').filter((s) => b.type[s] === T_OPEN), room: 7 }); b.group('g2', { in: b.cells('ai2').filter((s) => b.type[s] === T_OPEN), room: 7 });
    const on = ['hall']; b.base.add('hall');
    b.scatter('st', 'statue', [4, 6], { w: [1, 2], h: [1, 2], shape: 'rect', in: b.rect(14, top + 5, 8, end - top - 6), on, gap: 0, same: 3, from: ['st1', 'st2'], name: 'Broken statue base' });
    b.scatter('ru', 'rubble', [3, 4], { w: [3, 4], h: [2, 3], in: all, on, gap: 0, same: 4, from: ['rub'] });
    b.scatter('cu', 'curtain', [2, 2], { w: [3, 4], h: [1, 1], shape: 'line', in: 'ai1|ai2|nave', on, gap: 0, same: 5, from: ['cur'], name: 'Hanging curtain' });
    b.base.delete('hall'); b.scatter('fp', 'column', [4, 6], { w: [1, 2], h: [1, 1], shape: 'rect', same: 5, clear: true }); b.scatter('sc', 'rubble', [2, 4], { w: [2, 3], h: [3, 4], same: 5, name: 'Fallen masonry' });
  } },
  // Iron-Vein Vault: a corridor for each party, one hall between them, and the iron door at the far wall.
  'ashlands-6': { free: ['rec'], sealed: ['vault'], run(b) {
    b.zones('LE'); b.edge('x');
    const cy = b.int(12, 14, 12); const F: Sq[] = []; const fl = (id: string, kind: string, c: Sq[], name: string): Sq[] => { const p = b.put(id, kind, c, { name }); F.push(...p); return p; };
    fl('cham', 'hall', b.rect(15, cy, 6, 6), 'Central Chamber'); const vh = b.int(5, 7, 6); const vw = b.int(6, 8, 6); fl('vault', 'floor', b.rect(18 - (vw >> 1), cy - 1 - vh, vw, vh), 'Sealed vault');
    const h1 = b.int(3, 4, 3); const h2 = b.int(3, 4, 3); const o1 = b.int(0, 6 - h1, 1); const o2 = b.int(0, 6 - h2, 1); const l1 = b.int(7, 8, 8); const l2 = b.int(7, 8, 8);
    fl('fc1', 'tunnel', b.rect(15 - l1, cy + o1, l1, h1), 'Flanking corridor'); fl('fc2', 'tunnel', b.rect(21, cy + o2, l2, h2), 'Flanking corridor');
    const hy = cy + b.int(9, 10, 10); const hw = b.int(11, 14, 12); const hx = 18 - (hw >> 1) + b.int(-1, 1, 0); const hh = b.int(5, 7, 6); fl('hall', 'hall', b.rect(hx, hy, hw, Math.min(hh, 31 - hy)), 'Entrance hall'); fl('link', 'tunnel', b.rect(b.int(15, 19, 17), cy + 6, 2, hy - cy - 6), 'Passage');
    b.shell('wall', 'wall', F, 'Vault complex walls');
    b.put('door', 'door', b.rect(16, cy - 1, 4, 1), { name: 'Iron door', sem: ['iron-door', 'gate'] });
    const lock = b.int(17, 18, 17); b.mark('bp1', [b.at(16, cy - 1)], 'marker', { name: 'Binding Point: hinge', sem: ['fixed', 'hinge'] }); b.mark('bp2', [b.at(lock, cy - 1)], 'marker', { name: 'Binding Point: centre lock', sem: ['fixed', 'lock'] }); b.mark('bp3', [b.at(19, cy - 1)], 'marker', { name: 'Binding Point: hinge', sem: ['fixed', 'hinge'] });
    b.spot('rec', { in: 'vault', at: [['door', 3, 3]], kind: 'pedestal', name: 'Vault Record lectern', sem: ['lectern'] });
    b.open('dw1', 'doorway', 'wall', Math.min(h1, 3), (x) => x < 16 - l1); b.open('dw2', 'doorway', 'wall', Math.min(h2, 3), (x) => x > 19 + l2);
    const g = b.int(0, 2, 2); b.open('dw3', 'doorway', 'wall', 2, (x, y) => y >= hy && x < hx && y < 32); b.open('dw4', 'doorway', 'wall', 2, (x, y) => y >= hy && x >= hx + hw); if (g) b.open('dw5', 'doorway', 'wall', 2, (x, y) => y >= hy + 4 && x > hx && x < hx + hw - 1);
    b.spot('c1', { in: 'fc1', keep: 0, at: [['cham', 2, null]], name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'fc2', keep: 0, at: [['cham', 2, null]], name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { in: 'hall' }); b.group('g2', { in: 'fc1|fc2', room: 6 }); const pts = b.cells('bp1|bp2|bp3'); { const xs = b.spots({ in: 'cham', by: pts, room: 5 }); if (!xs.length) b.fail('no place for g3'); b.mark('g3', [b.printed ? b.at(17, cy) : xs[b.r.below(xs.length)]], 'monster', { name: 'Random Monster Group 3', sem: ['group'], keep: 0 }); b.groups.push({ id: 'g3', q: { in: 'cham', by: pts, room: 5 } }); }
    b.scatter('wl', 'wall', [2, 3], { w: [3, 5], h: [1, 3], shape: 'ell', walls: 3, same: 6, from: ['wl1', 'wl2'], name: 'Collapsed wall' }); b.scatter('ru', 'rubble', [2, 3], { w: [3, 5], h: [3, 4], gap: 1, same: 6, from: ['ru'] });
    b.scatter('co', 'column', [2, 4], { w: [1, 2], h: [1, 1], shape: 'rect', same: 5, clear: true }); b.scatter('sc', 'scrub', [2, 4], { w: [3, 5], h: [2, 4], same: 5 });
  } },
  /* ---------------------------------------------------------- Undermarches */
  // Crystal Harvest: two caverns, a crystal between them, and a ring of narrow ways.
  'undermarches-1': { snug: 3, turn: 'swap', dark: true, exitMin: 2, zoneMin: 40, run(b) {
    b.zones('corner'); b.edge('x'); b.edge('g3', 'NESW', 'Random Monster Group 3 arrives here'); b.solid();
    b.cavern('caveA', b.rect(0, 0, 8, 8).filter((s) => s % b.w + ((s / b.w) | 0) < 13), 'Entrance cave'); b.cavern('caveB', b.rect(28, 28, 8, 8).filter((s) => s % b.w + ((s / b.w) | 0) > 57), 'Entrance cave');
    const m1x = b.int(3, 4, 3); const m1y = b.int(13, 16, 14); const m2x = b.int(24, 25, 25); const m2y = b.int(12, 15, 14);
    b.cavern('mc1', b.rect(m1x, m1y, 8, 8), 'Main Cavern'); b.cavern('mc2', b.rect(m2x, m2y, 8, 8), 'Main Cavern');
    const hx = b.int(16, 17, 16); const hy = (m1y + m2y + 8) >> 1; b.cavern('mid', b.disc(2 * hx + 4, 2 * hy, 5), 'Crystal hollow');
    const nx = b.int(16, 20, 17); const ny = b.int(5, 8, 8); const sx = b.int(13, 17, 17); const sy = b.int(26, 28, 26); b.cavern('nn', b.disc(2 * nx + 1, 2 * ny + 1, 5), 'North pocket', 25); b.cavern('ns', b.disc(2 * sx + 1, 2 * sy + 1, 5), 'South pocket', 25);
    const thin = b.int(0, 3, 0); const wd = (i: number): number => (i === thin ? 1 : 2); const ring = b.chance(60, true);
    b.dig('pas1', [[m1x + 7, hy + b.int(-1, 0, 0)], [hx, hy - 1]], 2, 'Narrow passage'); b.dig('pas2', [[hx + 3, hy - 1], [m2x, hy + b.int(-1, 0, 0)]], 2, 'Narrow passage');
    b.dig('tu1', [[b.int(3, 5, 4), 7], [m1x + b.int(1, 4, 2), m1y]], 2); b.dig('tu2', [[m2x + b.int(2, 5, 4), m2y + 7], [b.int(30, 32, 31), 28]], 2);
    b.dig('tu3', [[7, b.int(3, 5, 4)], [12, b.int(4, 8, 6)], [nx, ny]], wd(0)); b.dig('tu4', [[sx, sy], [23, b.int(27, 31, 29)], [28, b.int(30, 32, 31)]], wd(1));
    if (ring) { b.dig('tu5', [[nx, ny], [b.int(23, 26, 25), b.int(6, 9, 8)], [m2x + b.int(1, 5, 3), m2y]], wd(2)); b.dig('tu6', [[m1x + b.int(2, 6, 4), m1y + 7], [b.int(9, 12, 10), b.int(26, 29, 27)], [sx, sy]], wd(3)); } else { b.dig('tu5', [[nx, ny], [hx + 1, hy - 2]], 2); b.dig('tu6', [[hx + 1, hy + 1], [sx, sy]], 2); }
    b.dig('ex1', [[17, 0], [17, 3], [nx, ny]], 2); b.dig('ex2', [[17, 34], [17, 31], [sx, sy]], 2); b.dig('ex3', [[0, 17], [m1x, 17]], 2); b.dig('ex4', [[m2x + 7, 17], [34, 17]], 2);
    b.niche('al1', 3, 2, { name: 'Side alcove', at: [['mc1|mc2|mid|@zones', 1.5, null], ['nn', 1, 9]] }); b.niche('al2', 3, 2, { name: 'Side alcove', at: [['mc1|mc2|mid|@zones|al1', 1.5, null], ['ns', 1, 9]] });
    const walls = b.rock(); if (walls < 6 || walls > 8) b.fail(`${walls} cave walls`);
    b.spot('n0', { in: 'mid', test: (_, x, y) => y === hy - 1 || y === hy ? x === hx + 1 || x === hx + 2 : false, keep: 0, name: 'Central Crystal Node', sem: ['node', 'light'] });
    b.spot('n1', { in: 'mc1', name: 'Crystal Node', sem: ['node'], test: (_, x, y) => x > m1x && x < m1x + 7 && y > m1y && y < m1y + 7 }); b.spot('n2', { in: 'mc2', name: 'Crystal Node', sem: ['node'], test: (_, x, y) => x > m2x && x < m2x + 7 && y > m2y && y < m2y + 7 });
    b.spot('n3', { in: 'nn', keep: 0, name: 'Crystal Node', sem: ['node'], from: 'n4' }); b.spot('n4', { in: 'ns', keep: 0, name: 'Crystal Node', sem: ['node'], from: 'n5' });
    b.spot('c1', { in: 'al1', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'al2', keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    b.monster('boss', { at: [['n0', 1, 1]], name: 'Crystal Lurker' });
    b.group('g1', { at: [[b.chance(50, true) ? 'n1' : 'n2', 1, 4]] }); b.group('g2', { in: 'pas1|pas2|tu5|tu6', room: 3, name: 'Random Monster Group 2' });
    b.scatter('sg', 'stalagmite', [3, 4], { w: [2, 3], h: [1, 2], shape: 'rect', in: 'mc1|mc2|nn|ns|caveA|caveB', gap: 0, same: 4, name: 'Stalagmite Cluster' });
    const fu = b.int(2, 3, 2); for (let i = 1; i <= fu; i++) b.spot(`fu${i}`, { in: b.cells('mc1|mc2|nn|ns|tu3|tu4|tu5|tu6').filter((s) => b.type[s] === T_OPEN), at: [['fu*', 9, null], ['n0', 5, null]], keep: 0, name: 'Glowing Fungi Patch', sem: ['light-source'] });
  } },
  // Chasm Crossing: one broken path over the drop, and nothing else to hide behind.
  'undermarches-2': { snug: 3, jump: 2, foot: [], routes: 0, together: true, exitMin: 12, run(b) {
    b.area('zs', b.rect(0, 0, b.w, 8), 'zone', 'Both parties'); const y0 = b.int(14, 14, 14);
    const chasm = b.put('chasm', 'chasm', b.rect(0, y0, b.w, 8), { name: 'Chasm' }); void chasm;
    // Rows of the Chasm: rim gap, ledge, gap, ledge, and so on. Each ledge is one square wide and may turn aside.
    // Of the gaps of 1" to 2" that 13012 allows, these take 1": a Jump over 2 squares costs 6" of one Move (1411), more than most Heroes have, and then nobody could bring the Map across.
    const plans = [[1, 1, 1, 2, 1, 1, 1], [1, 1, 1, 1, 1, 2, 1], [0, 1, 1, 2, 1, 1, 1, 1, 0], [0, 1, 1, 1, 1, 2, 1, 1, 0], [1, 2, 1, 1, 1, 1, 1], [0, 2, 1, 1, 1, 1, 1, 1, 0], [1, 1, 1, 1, 1, 1, 1, 1, 0], [0, 1, 1, 1, 1, 1, 1, 1, 1]]; const plan = b.pick(plans);
    let x = b.int(13, 22, 17); let y = y0; const ids: string[] = []; const spans: Sq[][] = [];
    plan.forEach((n, i) => { if (i % 2 === 0) { y += n; return; } const c: Sq[] = []; const turn = b.int(-2, 2, 0); for (let k = 0; k < n; k++) c.push(b.at(x, y + k)); for (let k = 1; k <= Math.abs(turn); k++) { const nx = x + Math.sign(turn) * k; if (nx > 8 && nx < 27) c.push(b.at(nx, y + n - 1)); } x = c[c.length - 1] % b.w; spans.push(c); y += n; });
    const weak = new Set(b.shuffle(spans.map((_, i) => i).slice(0, spans.length)).slice(0, b.int(1, 2, 1))); if (b.printed) { weak.clear(); weak.add(1); }
    spans.forEach((c, i) => { ids.push(`l${i + 1}`); b.put(`l${i + 1}`, weak.has(i) ? 'weakledge' : 'ledge', c, { name: weak.has(i) ? 'Crumbling Ledge' : 'Ledge' }); });
    const start = b.rect(0, 8, b.w, y0 - 8); const far = b.rect(0, y0 + 8, b.w, b.h - y0 - 8);
    b.edge('x', 'S', 'Delivery side');
    b.spot('map', { in: start, at: [['l1', 3, 3]], keep: 1, name: 'Survey Map', sem: ['objective'] }); b.spot('stn', { in: far, at: [[ids[ids.length - 1], 3, 3]], keep: 1, name: "Cartographer's Stone", sem: ['stone', 'objective'] });
    const side = b.chance(50, true); const sides = side ? ['al1', 'al2'] : ['al2', 'al1']; b.protect(b.rect(10, 8, 16, 6));
    b.alcoves([sides[0]], 2, 2, { in: b.rect(0, 8, b.w, 6), at: [['map', 5, null]], wall: 'rock', floor: 'cavern', name: 'Alcove' }); b.alcoves([sides[1]], 2, 2, { in: far, at: [['stn', 5, null]], wall: 'rock', floor: 'cavern', name: 'Alcove' });
    const third = b.chance(50, true); b.alcoves(['al3'], 2, 2, { in: third ? b.rect(0, 8, b.w, 6) : far, apart: 8, wall: 'rock', floor: 'cavern', name: 'Alcove' });
    for (const i of [1, 2, 3]) b.spot(`c${i}`, { in: `al${i}`, keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    b.spot('w1', { in: b.rect(0, y0 - 1, b.w, 1), at: [['l1', null, 3]], keep: 0, name: 'Wall marker 1', sem: ['numbered'] }); b.spot('w2', { in: b.rect(0, y0 + 8, b.w, 1), at: [[ids[ids.length - 1], null, 3]], keep: 0, name: 'Wall marker 2', sem: ['numbered'] });
    b.group('g1', { in: far, at: [['stn', 1, 3]] });
  } },
  // The Quake: everyone begins in the middle, and only one edge is open.
  'undermarches-3': { snug: 3, together: true, turn: 'swap', routes: 0, zoneMin: 40, exitMin: 6, run(b) {
    b.area('zs', b.rect(14, 14, 8, 8), 'zone', 'Both parties'); b.edge('mx', 'S', 'Main Exit'); b.solid();
    b.cavern('safe', b.rect(14, 14, 8, 8), 'Safe Zone cavern');
    const spots: [number, number][] = [[b.int(7, 10, 9), b.int(8, 11, 10)], [b.int(25, 28, 27), b.int(23, 26, 26)], b.chance(50, true) ? [b.int(25, 28, 27), b.int(7, 10, 8)] : [b.int(7, 10, 8), b.int(24, 27, 25)]]; const n = b.int(2, 3, 3); const pk = b.printed ? spots : b.shuffle(spots);
    pk.slice(0, n).forEach(([x, y], i) => b.cavern(`po${i + 1}`, b.disc(2 * x + 1, 2 * y + 1, b.pick([5, 5, 4])), 'Cavern Pocket'));
    // Main ways: to the collapsed edges, to the pockets, and two roads out along the open edge
    const w = (): number => b.int(2, 3, 2); const wy = b.int(15, 19, 17); const ey = b.int(15, 19, 17);
    b.dig('tw', [[14, wy], [7, wy + b.int(-2, 2, 0)], [1, wy + b.int(-2, 2, 0)]], w(), 'Mine tunnel'); b.dig('te', [[21, ey], [28, ey + b.int(-2, 2, 0)], [33, ey + b.int(-2, 2, 0)]], w(), 'Mine tunnel');
    const s1 = b.int(8, 13, 12); const s2 = b.int(21, 26, 22); b.dig('ts1', [[15, 21], [s1, 27], [s1, 32]], w(), 'Tunnel to the Main Exit'); b.dig('ts2', [[19, 21], [s2, 26], [s2, 32]], w(), 'Tunnel to the Main Exit');
    b.cavern('gal', b.rect(s1 - b.int(1, 3, 2), 32, s2 - s1 + b.int(5, 7, 6), 4), 'Exit gallery', 40);
    pk.slice(0, n).forEach(([x, y], i) => { const up = y < 16; b.dig(`tp${i + 1}`, up ? [[x > 18 ? 20 : 14, 14], [x > 18 ? 21 : 13, 11], [x, y]] : [[x, y], [x, 20], [x > 18 ? 21 : 14, 20]], 2, 'Side tunnel'); });
    pk.slice(0, n).forEach(([x, y], i) => { if (b.chance(70, true)) b.dig(`tq${i + 1}`, [[x, y], [x + (x > 18 ? 2 : -2), y < 16 ? y + 4 : y - 4], [x + (x > 18 ? 2 : -2), y < 16 ? wy : ey]], 2, 'Side tunnel'); });
    b.niche('de1', 2, 3, { name: 'Dead end', at: [['po*|safe|gal', 2, null]] }); if (n < 3 || b.chance(40, true)) b.niche('de2', 2, 3, { name: 'Dead end', at: [['po*|safe|gal|de1', 3, null]] });
    b.protect(b.placed.safe, KEEP); b.rock();
    b.put('cw', 'collapse', b.rect(0, 0, 1, b.h), { name: 'Collapsed Tunnel edge' }); b.put('ce', 'collapse', b.rect(35, 0, 1, b.h), { name: 'Collapsed Tunnel edge' });
    const homes = [...pk.slice(0, n).map((_, i) => `po${i + 1}`), 'de1', 'de2'].filter((i) => b.placed[i]).slice(0, 3); if (homes.length < 3) b.fail('two homes for three veins');
    homes.forEach((h, i) => b.spot(`v${i + 1}`, { in: h, keep: 0, name: 'Gemstone Vein', sem: ['vein'] }));
    b.scatter('ru', 'rubble', [4, 6], { w: [2, 3], h: [2, 3], shape: 'blob', on: ['cavern', 'tunnel'], gap: 0, same: 4, out: ['safe', 'v1|v2|v3'], from: ['ru1', 'ru2'], name: 'Loose Rubble', clear: true, loose: true });
    b.spot('c1', { at: [['ru*', 1, 3], ['v1|v2|v3', 2, null]], keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    b.scatter('bm', 'beam', [3, 4], { w: [1, 1], h: [1, 1], shape: 'rect', on: ['cavern', 'tunnel'], gap: 0, same: 5, clear: true, loose: true, name: 'Unstable Support Beam', out: ['de1|de2'] });
    b.group('g1', { at: [['v1', 1, 3]], room: 5 }); b.group('g2', { in: 'ts1|ts2', room: 5, at: [['zs', 3, null]] });
  } },
  // Outpost Raid: a tent behind towers and low walls, reached over open ground or through a dark passage.
  'undermarches-4': { turn: 'swap', climb: true, run(b) {
    b.zones('corner'); b.edge('x'); b.edge('rf', 'NESW', 'Reinforcements arrive here');
    const tx = b.int(16, 17, 17); const ty = b.int(16, 17, 16); const tent = b.put('tent', 'floor', b.rect(tx, ty, 3, 3), { name: 'Command Tent' }); const ent = b.pick(['S', 'N', 'E', 'W'] as const); const o = b.int(0, 1, 0);
    const door = ent === 'S' ? b.rect(tx + o, ty + 3, 2, 1) : ent === 'N' ? b.rect(tx + o, ty - 1, 2, 1) : ent === 'E' ? b.rect(tx + 3, ty + o, 1, 2) : b.rect(tx - 1, ty + o, 1, 2); b.put('tentw', 'wall', b.ring(tent).filter((s) => !door.includes(s)), { name: 'Tent wall' }); b.put('tentd', 'doorway', door, { name: 'Tent entrance' }); b.protect(b.ring(b.placed.tentw, 1));
    const three = b.chance(65, true); const tw: [number, number][] = [[b.int(11, 13, 13), b.int(10, 12, 12)], [b.int(22, 24, 22), b.int(11, 13, 12)], [b.int(16, 19, 17), b.int(23, 25, 23)]]; if (!three) { tw.length = 2; tw[1] = [b.int(22, 24), b.int(21, 24)]; }
    tw.forEach(([x, y], i) => b.put(`t${i + 1}`, 'tower', b.rect(x, y, 3, 3)));
    // Low walls run from tower to tower, each with a gate two squares wide
    const gap: Sq[] = []; const wall = (pts: [number, number][]): Sq[] => { const c = b.path(pts, 1).filter((s) => !(b.lock[s] & FIX)); const m = c.length >> 1; const on = new Set(c); const straight = (q: Sq): boolean => [1, b.w].some((d) => [-2, -1, 1, 2].every((k) => on.has(q + k * d))); const xs = c.map((s, i) => [Math.abs(i - m) + (straight(s) ? 0 : 99), s] as const).sort((p, q) => p[0] - q[0]).slice(0, 1).map((p) => p[1]); const g = b.rect((xs[0] % b.w) - 1, ((xs[0] / b.w) | 0) - 1, 3, 3); gap.push(...g.filter((s) => c.includes(s))); return c.filter((s) => !g.includes(s)); };
    const c1 = three ? wall([[tw[0][0] + 3, tw[0][1] + 1], [tw[1][0] - 1, tw[1][1] + 1]]) : wall([[tw[0][0] + 3, tw[0][1] + 1], [tw[1][0] + 1, tw[0][1] + 1], [tw[1][0] + 1, tw[1][1] - 1]]); b.put('lw1', 'lowwall', c1, { name: 'Low defensive wall' });
    const c2 = three ? wall([[tw[0][0] + 1, tw[0][1] + 3], [tw[0][0] + 1, tw[2][1] + 1], [tw[2][0] - 1, tw[2][1] + 1]]) : wall([[tw[0][0] + 1, tw[0][1] + 3], [tw[0][0] + 1, tw[1][1] + 1], [tw[1][0] - 1, tw[1][1] + 1]]); b.put('lw2', 'lowwall', c2, { name: 'Low defensive wall' });
    if (three && b.chance(60, false)) b.put('lw3', 'lowwall', wall([[tw[1][0] + 1, tw[1][1] + 3], [tw[1][0] + 1, tw[2][1] + 1], [tw[2][0] + 3, tw[2][1] + 1]]), { name: 'Low defensive wall' });
    b.protect(gap); b.protect(b.ring(gap), KEEP);
    // Dark passages through rock at the two corners that nobody holds
    const lane = (id: string, x: number, y: number, up: boolean): void => { const mass = b.rect(x, y, 10, 9).filter((s) => { const i = s % b.w - x; const j = ((s / b.w) | 0) - y; return i + j > 1 && i + j < 16 && i - j < 8 && j - i < 7; }).filter((s) => !(b.lock[s] & FIX)); b.put(`${id}r`, 'rock', mass, { name: 'Cave wall' }); const pts: [number, number][] = up ? [[x + 9, y], [x + 4, y + 4], [x, y + 8]] : [[x + 9, y], [x + 5, y + 3], [x, y + 8]]; b.put(id, 'tunnel', b.path(pts, 3).filter((s) => b.placed[`${id}r`].includes(s)), { name: 'Dark passage' }); b.protect(b.ring(b.placed[id]), KEEP); };
    lane('da1', b.int(23, 25, 24), b.int(1, 2, 1), true); lane('da2', b.int(1, 3, 2), b.int(25, 26, 25), false);
    b.spot('pl', { in: 'tent', keep: 0, name: 'Battle Plans', sem: ['objective'] }); b.monster('cmd', { in: 'tent', name: 'Outpost Commander' });
    b.spot('c1', { in: 't1', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 't2', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.monster('gd1', { in: 't2', name: 'Elite Guard' }); b.monster('gd2', { in: three ? 't3' : 't1', name: 'Elite Guard' });
    b.group('g1', { in: 'da1|da2', room: 6 }); b.group('g2', { at: [['tent', 6, null]] });
    b.scatter('sg', 'stalagmite', [4, 6], { w: [2, 3], h: [1, 3], shape: 'blob', clear: true, gap: 1, same: 4, from: ['sg'] }); b.scatter('ru', 'rubble', [4, 6], { w: [3, 5], h: [2, 4], gap: 1, same: 4, from: ['ru'] });
  } },
  // Shadowed Under Passage: one winding way in the dark, with alcoves off both sides.
  'undermarches-5': { zoneMin: 20, exitMin: 4, closed: 'WE', routes: 0, run(b) {
    b.zones('SE'); b.edge('x'); b.solid();
    const wide = b.int(4, 6, 5); const turnA = b.int(8, 12, 9); const turnB = b.int(24, 27, 24); const left = b.int(9, 12, 11); const right = b.int(19, 22, 19); const cells: Sq[] = []; const xs: number[] = []; let x = left; let ww = wide;
    for (let y = 0; y < b.h; y++) { const goal = y < turnA ? left : y < turnB ? right : left; if (x !== goal) x += Math.sign(goal - x) * (b.printed || b.r.below(4) ? 1 : 0); if (!b.printed && y % 5 === 4) ww = Math.max(4, Math.min(6, ww + b.r.int(-1, 1))); xs.push(x); for (let i = 0; i < ww; i++) cells.push(b.at(x + i, y)); }
    b.cavern('pas', cells, 'Under Passage'); b.area('shadow', cells, 'area', 'Deep Shadow');
    // Five alcoves: Fonts at the quarter marks, Chests between
    const bands: [string, number, number][] = [['al1', 7, 10], ['al2', 16, 19], ['al3', 25, 28]];
    for (const [id, a, c] of bands) b.niche(id, b.int(3, 4, 3), 3, { name: 'Side alcove', at: [['al*', 2, null]], bent: true, rows: [a, c] });
    b.niche('al4', 3, 3, { name: 'Side alcove', at: [['al*', 2, null]], bent: true, rows: [11, 31] }); b.niche('al5', 3, 3, { name: 'Side alcove', at: [['al*', 2, null]], bent: true, rows: [7, 26] }); if (b.chance(60, false)) try { b.niche('al6', 2, 3, { name: 'Side alcove', at: [['al*', 2, null]], bent: true, rows: [7, 30] }); } catch (e) { if (!isFail(e)) throw e; }
    b.rock('wl', 'Passage wall');
    // Fonts "as evenly as possible along the length": the third as far beyond the second as the second is beyond the first
    const row = (id: string): number => (b.placed[id][0] / b.w) | 0; for (const i of [1, 2, 3]) b.spot(`f${i}`, { in: `al${i}`, keep: 0, name: 'Font of Light', sem: ['light-source', 'font'], keepSide: true, score: (_, __, y) => (i === 1 ? 0 : -20 * Math.abs(y - (i === 2 ? 18 : 2 * row('f2') - row('f1')))) }); b.spot('c1', { in: 'al4', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'al5', keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    b.spot('hs', { in: 'pas', test: (_, x2, y) => y >= 19 && y <= 23 && x2 > xs[y] && x2 < xs[y] + 4, name: 'Heart of Shadow', sem: ['objective'] }); b.monster('sh', { at: [['hs', 1, 1]], in: 'pas', name: 'Guardian Shade' });
    b.group('g1', { in: 'pas', at: [['hs', 5, null]], room: 8 }); b.group('g2', { at: [[b.pick(['f2', 'f1', 'f3']), 1, 2]], room: 6 });
    const side = b.cells('pas').filter((q) => b.printed || b.type[q + 1] === T_BLOCKING || b.type[q - 1] === T_BLOCKING); b.scatter('sg', 'stalagmite', [3, 4], { w: [1, 1], h: [1, 1], shape: 'rect', in: side, gap: 0, same: 5, clear: true }); b.scatter('ru', 'rubble', [2, 4], { w: [2, 3], h: [2, 2], in: 'pas', gap: 0, same: 4, clear: true });
  } },
  // Ritual of Shadow Binding: tunnels from every side lead down to the circle.
  'undermarches-6': { zoneMin: 60, exitMin: 2, run(b) {
    b.zones('SE'); b.edge('x'); b.solid();
    b.cavern('cav', b.disc(36, 36, b.int(14, 16, 14)), 'Central cavern', 30);
    const band = (y: number, up: boolean): Sq[] => { const c: Sq[] = []; let d = 6; for (let x = b.int(1, 3, 2); x < 36 - b.int(1, 3, 2); x++) { if (!b.printed && x % 2 === 0) d = Math.max(4, Math.min(7, d + b.r.int(-1, 1))); for (let j = 0; j < d; j++) c.push(b.at(x, up ? y + j : y - j)); } return c; };
    b.cavern('enA', band(0, true), 'Entrance cavern'); b.cavern('enB', band(35, false), 'Entrance cavern');
    const wy = b.int(16, 19, 17); const ey = b.int(16, 19, 17); b.cavern('sc1', b.disc(2 * b.int(4, 6, 6) + 1, 2 * wy + 1, b.int(6, 7, 6)), 'Side cavern', 30); b.cavern('sc2', b.disc(2 * b.int(29, 31, 29) + 1, 2 * ey + 1, b.int(6, 7, 6)), 'Side cavern', 30);
    b.dig('tu1', [[7, wy + b.int(-1, 1, 0)], [14, 17]], b.int(2, 3, 2)); b.dig('tu2', [[21, 17], [28, ey + b.int(-1, 1, 0)]], b.int(2, 3, 2)); b.dig('tu3', [[b.int(12, 22, 17), 5], [17, 12]], b.int(2, 3, 2), 'Approach tunnel'); b.dig('tu4', [[17, 23], [b.int(12, 22, 17), 31]], b.int(2, 3, 2), 'Approach tunnel');
    b.dig('tu5', [[b.int(3, 7, 5), 5], [5, wy]], 2); b.dig('tu6', [[29, ey], [b.int(28, 32, 30), 30]], 2); if (b.chance(65, true)) b.dig('tu7', [[b.int(28, 32, 30), 5], [29, ey]], 2); if (b.chance(65, true)) b.dig('tu8', [[5, wy], [b.int(3, 7, 5), 30]], 2);
    // A tunnel to each short side as well: allied Heroes may escape through any battlefield edge (13399)
    b.dig('ex1', [[0, wy], [5, wy]], b.int(2, 3, 2)); b.dig('ex2', [[30, ey], [34, ey]], b.int(2, 3, 2)); b.rock();
    const bc = b.put('bc', 'circle', b.disc(36, 36, 4), { name: 'Binding Circle' }); b.area('dark', b.cells('cav|cavr|bc|tu*|ex*'), 'area', 'Deep Darkness'); b.protect(b.ring(bc, 3), KEEP);
    const rim = b.rect(0, 0, 36, 36).filter((s) => { const d = b.dist('bc')[s]; return d >= 2 && d <= 4 && b.type[s] === T_OPEN; }); triangle(b, ['o1', 'o2', 'o3'], rim, 5, 9, { keep: 0, name: 'Shadow Orb', sem: ['orb'] }, 3);
    b.monster('sc', { in: b.rect(17, 17, 2, 2), name: 'Shadow Caller' }); b.group('g1', { at: [['bc', 1, 3]] }); b.group('g2', { in: 'tu3|tu4', room: 5, at: [['cav', 1, null]] });
    b.spot('c1', { in: 'sc1', name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'sc2', name: 'Treasure Chest', sem: ['chest'] });
    b.scatter('sg', 'stalagmite', [4, 7], { w: [2, 3], h: [1, 2], shape: 'blob', gap: 0, same: 3, name: 'Stalagmite Cluster', clear: false }); b.scatter('ru', 'rubble', [0, 4], { w: [2, 4], h: [2, 3], gap: 0, same: 3 });
  } },
  /* ------------------------------------------------------------- Pale City */
  // Plunder of the Frozen Ruins: city blocks, broken streets, and five Chests that no party starts near.
  'pale-city-1': { turn: 'swap', climb: true, run(b) {
    b.zones('corner'); b.edge('x');
    b.scatter('bd', 'ruin', [3, 4], { w: [4, 6], h: [4, 6], shape: 'rect', same: 5, gap: 0, clear: true, from: ['bd1', 'bd2', 'bd3'], name: 'Ruined building', in: b.rect(2, 2, 32, 32) });
    b.stages(['up1', 'up2'], [3, 4], [2, 3], { at: [['@zones', 6, null]], apart: 12, name: 'Broken upper floor', steps: 'Broken stairs' });
    const far = 8; for (let i = 1; i <= 5; i++) b.spot(`c${i}`, { at: [['@zones', far, null], ['c*', 6, null]], name: 'Arcane Treasure Chest', sem: ['chest'], score: (s) => (i === 1 ? 0 : Math.min(18, b.dist('c*')[s])) });
    for (const id of ['g1', 'g2']) b.group(id, { at: [['c1|c2|c3|c4|c5', 6, null], ['@zones', 8, null]] });
    b.scatter('wla', 'wall', [4, 5], { w: [3, 6], h: [1, 1], shape: 'line', same: 4, walls: 3, gap: 1, from: ['wl1', 'wl2'], name: 'Broken wall' }); b.scatter('wlb', 'wall', [4, 5], { w: [3, 5], h: [2, 4], shape: 'ell', same: 4, walls: 3, gap: 1, name: 'Broken wall' });
    b.rename('wla', 'wl', 0); b.rename('wlb', 'wl', Object.keys(b.placed).filter((i) => /^wl\d/.test(i)).length);
    b.scatter('ru', 'rubble', [3, 5], { w: [3, 5], h: [2, 4], same: 4, gap: 0, from: ['ru'] }); b.scatter('ic', 'ice', [3, 5], { w: [4, 7], h: [3, 5], same: 3, gap: 0, name: 'Ice' });
  } },
  // Alchemist's Frozen Laboratory: a city block, and three Reagents behind three walls.
  'pale-city-2': { climb: true, run(b) {
    b.zones('SE'); b.edge('x'); b.ground('frost', 'Frozen street');
    const lx = b.int(12, 15, 14); const ly = b.int(14, 16, 14); const cut = b.int(3, 4, 4); const lofty = b.chance(50, false);
    const lab = b.put('lab', 'floor', b.rect(lx, ly, 8, 6), { name: 'Laboratory', sem: ['laboratory', 'building'] }); b.shell('labw', 'ruin', lab, 'Laboratory wall');
    // Two small rooms or a gallery at the back, and one long room with a door at each end
    const wallRow = b.rect(lx, ly + 2, 8, 1); const d1 = b.rect(lx + b.int(0, cut - 2, 0), ly + 2, 2, 1);
    b.area('lr1', b.rect(lx, ly, cut, 2), 'area', 'Back room'); b.area('lr2', b.rect(lx + cut + 1, ly, 7 - cut, 2), 'area', lofty ? 'Upper floor' : 'Back room'); b.area('lr3', b.rect(lx, ly + 3, 8, 3), 'area', 'Long room');
    const d2 = b.rect(lx + cut + 1 + b.int(0, 5 - cut, 1), ly + 2, 2, 1);
    b.put('labi', 'ruin', [...wallRow.filter((s) => !d1.includes(s) && !(lofty ? s % b.w > lx + cut : d2.includes(s))), ...b.rect(lx + cut, ly, 1, 2)], { name: 'Inner wall' }); b.put('lab1', 'doorway', d1);
    if (lofty) { b.put('labu', 'gallery', b.placed.lr2, { name: 'Upper floor' }); b.put('labs', 'stair', d2, { name: 'Stairs' }); } else b.put('lab2', 'doorway', d2);
    b.open('dw1', 'doorway', 'labw', 2, (x, y) => x < lx && y > ly + 2); b.open('dw2', 'doorway', 'labw', 2, (x, y) => x > lx + 7 && y > ly + 2); if (b.chance(60, true)) b.open('dw3', 'doorway', 'labw', 2, (x, y) => y > ly + 5, 'dw1|dw2', 3);
    b.spot('rc1', { in: 'lr1', keep: 0, name: 'Alchemical Reagent Chest', sem: ['chest', 'reagent'] }); b.spot('rc2', { in: 'lr2', keep: 0, name: 'Alchemical Reagent Chest', sem: ['chest', 'reagent'] }); b.spot('rc3', { in: 'lr3', keep: 0, name: 'Alchemical Reagent Chest', sem: ['chest', 'reagent'] });
    b.monster('gol', { in: 'lr3', name: 'Alchemical Golem' });
    // Neighbours: one shares a wall with the Laboratory
    const bw = b.int(4, 5, 5); const bh = b.int(3, 5, 4); const by = ly - bh + b.int(1, 2, 2); const bd2 = b.put('bd2', 'floor', b.rect(lx + 9, by, bw, bh), { name: 'Ruined building', sem: ['building'] }); b.shell('bd2w', 'ruin', bd2, 'Building wall'); b.open('bd2d1', 'doorway', 'bd2w', 2); if (b.chance(50, true)) b.maybe(() => b.open('bd2d2', 'doorway', 'bd2w', 2, () => true, 'bd2d1', 4));
    b.houses(['bd1', 'bd3'], [3, 5], [3, 4], { at: [['lab|bd2', 4, 14]], apart: 9, name: 'Ruined building' });
    b.spot('tc', { in: b.chance(50, false) ? 'bd1' : 'bd3', keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    // RC531 13588: all 6 to 7 buildings have Blocking walls, open doorways, and Open floors, these two or three as well.
    b.houses(['bd4', 'bd5', 'bd6'].slice(0, b.int(2, 3, 2)), [2, 3], [2, 3], { apart: 3, doors: [1, 1], name: 'Ruined building' });
    b.group('g1', { on: ['frost'], at: [['lab', 3, 8]] }); b.group('g2', { in: 'bd2', room: 7 });
    const n = b.int(4, 6, 4); const ib = b.int(2, 3, 2); b.scatter('ib', 'icebar', [ib, ib], { w: [2, 4], h: [1, 1], shape: 'line', gap: 1, same: 5, clear: true, from: ['ib1', 'ib2'] }); b.scatter('fd', 'frozendebris', [n - ib, n - ib], { w: [3, 5], h: [3, 4], gap: 0, same: 5, from: ['fd'] });
  } },
  // Haunted Mausoleum: a hall with five stone coffins about it, and a door to each side.
  'pale-city-3': { snug: 3, run(b) {
    b.zones('SE'); b.edge('x');
    const F: Sq[] = []; const fl = (id: string, c: Sq[], name: string, sem: string[] = []): Sq[] => { const p = b.put(id, 'floor', c, { name, sem }); F.push(...p); return p; };
    const hw = b.int(12, 14, 12); const hx = 18 - (hw >> 1) + b.int(-1, 1, 0); const hy = b.int(15, 16, 15); fl('hall', b.rect(hx, hy, hw, 6), 'Grand Hall');
    const c1x = b.int(8, 9, 8); const c1w = Math.max(b.int(6, 8, 7), hx + 2 - c1x); const c2w = b.int(6, 8, 7); const c2x = Math.min(28 - c2w + b.int(0, 1, 0), hx + hw - 2); fl('cr1', b.rect(c1x, 9, c1w, 4), 'Burial Crypt', ['crypt']); fl('cr2', b.rect(c2x, 9, c2w, 4), 'Burial Crypt', ['crypt']);
    const gw = b.int(12, 15, 14); const gx = 18 - (gw >> 1) + b.int(-2, 2, 0); fl('gc', b.rect(gx, 23, gw, 4), 'Grand Crypt', ['crypt', 'grand-crypt']);
    const join = (id: string, lo: number, hi: number, y: number, h: number): void => { fl(id, b.rect(b.printed ? (lo + hi - 1) >> 1 : b.r.int(lo, hi - 1), y, 2, h), 'Corridor'); };
    join('co1', Math.max(c1x, hx), Math.min(c1x + c1w, hx + hw) - 1, 13, hy - 13); join('co2', Math.max(c2x, hx), Math.min(c2x + c2w, hx + hw) - 1, 13, hy - 13); join('co3', Math.max(gx, hx), Math.min(gx + gw, hx + hw) - 1, hy + 6, 17 - hy);
    // Ways in: a corridor west and east of the hall, and often a longer one to the crypts
    const wy = b.int(hy + 1, hy + 3, hy + 2); const ey = b.int(hy + 1, hy + 3, hy + 2); fl('en1', b.rect(6, wy, hx - 6, 2), 'Entrance corridor'); fl('en2', b.rect(hx + hw, ey, 30 - hx - hw, 2), 'Entrance corridor');
    const nx = b.int(Math.min(c1x + c1w + 1, 16), 17, 17); const north = c2x - c1x - c1w >= 4 ? b.chance(65, true) : false; if (north) fl('en3', b.rect(nx, 9, 2, hy - 9), 'Entrance corridor');
    b.area('mau', b.rect(5, 8, 26, 20).filter((s) => b.dist(F)[s] <= 5), 'area', 'Mausoleum'); b.masonry('wall', 'ruin', F, 5, 'Mausoleum walls', b.placed.mau); b.fill('ruin', 'Solid stone', F);
    b.open('dw1', 'doorway', 'wall', 2, (x) => x < 8); b.open('dw2', 'doorway', 'wall', 2, (x) => x > 28); if (north) b.put('dw3', 'doorway', [...b.cells('wall')].filter((s) => (s % b.w === nx || s % b.w === nx + 1) && s < 9 * b.w), { name: 'Entrance' });
    if (north) b.maybe(() => b.open('br', 'breach', 'wall', 2, (_, y) => y > 26));
    const mark = (i: number, q: SpotQ): void => { b.spot(`sa${i}`, { kind: 'sarcophagus', name: 'Stone Sarcophagus', sem: ['sarcophagus'], ...q, at: [...(q.at ?? []), ['co*|en*', 2.5, null]] }); }; const inside = (id: string): Sq[] => b.cells(id).filter((s) => b.ring([s]).every((q) => b.cells(id).includes(q)));
    mark(1, { in: inside('cr1') }); mark(2, { in: inside('cr2') }); mark(3, { in: inside('gc') }); const spread = b.chance(50, true); mark(4, { in: inside('gc'), at: [['sa3', 4, null]] }); mark(5, { in: inside(spread ? 'hall' : b.pick(['hall', 'cr1', 'cr2'])), at: [['sa1|sa2', 3, null]] });
    b.spot('tc', { in: 'hall', at: [['sa5', 4, null]], name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { at: [[north && b.chance(60, true) ? 'dw3' : b.pick(['dw1', 'dw2']), 1, 3]], out: ['mau'], room: 5 });
    b.free(F, FIX); b.scatter('ic', 'icefloor', [3, 4], { w: [2, 4], h: [2, 4], on: ['floor'], in: 'hall|gc|cr1|cr2|en1|en2', gap: 0, same: 3, loose: true, from: ['ic1', 'ic2'], name: 'Cracked Icy Floor' });
    b.scatter('hp', 'pillar', [2, 4], { w: [1, 1], h: [1, 1], shape: 'rect', in: inside('hall'), at: [['co*|en*', 2.5, null]], on: ['floor'], gap: 0, same: 3, walls: 2, name: 'Hall pillar' });
    b.scatter('gr', 'statue', [4, 6], { w: [1, 2], h: [1, 1], shape: 'rect', gap: 1, same: 4, clear: true, name: 'Broken grave marker' }); b.scatter('ru', 'rubble', [2, 4], { w: [3, 5], h: [2, 3], gap: 0, same: 5 });
  } },
  // Clockwork Menagerie: one long workshop, full of machines, that every step has to go around.
  'pale-city-4': { climb: true, turn: 'swap', noGroups: true, run(b) {
    b.zones('LE'); b.edge('x'); b.base.add('floor');
    const y0 = b.int(3, 5, 4); const y1 = b.int(30, 32, 31); const shop = b.put('shop', 'floor', b.rect(8, y0, 20, y1 - y0 + 1), { name: 'Workshop', sem: ['building'], lock: false }); b.protect(shop); b.shell('wall', 'wall', shop, 'Workshop wall'); b.free(shop, FIX);
    const nd = b.int(2, 3, 2); for (let i = 1; i <= nd; i++) { b.open(`dw${i}`, 'doorway', 'wall', 2, (x) => x < 9, 'dw*', 6); b.open(`dv${i}`, 'doorway', 'wall', 2, (x) => x > 26, 'dv*', 6); }
    b.open('br1', 'breach', 'wall', b.int(2, 3, 3), (_, y) => y < y0); b.open('br2', 'breach', 'wall', b.int(2, 3, 3), (_, y) => y > y1);
    b.protect(b.rect(17, 17, 2, 2), KEEP);
    const np = b.int(2, 3, 2); b.stages(['pf1', 'pf2', 'pf3'].slice(0, np), [3, 5], [3, 4], { in: shop, apart: 8, name: 'Raised platform' });
    const nw = b.int(2, 3, 2); b.scatter('wb', 'workbench', [nw, nw], { w: [2, 3], h: [1, 1], shape: 'line', in: shop, gap: 1, same: 7, from: ['wb1', 'wb2'], name: 'Workbench' }); for (let i = 1; i <= nw; i++) b.protect(b.ring(b.placed[`wb${i}`]), KEEP);
    for (let i = 1; i <= 3; i++) if (i <= nw) b.monster(`gd${i}`, { by: `wb${i}`, name: 'Clockwork Guardian' }); else b.monster(`gd${i}`, { at: [['@centre', null, 3]], name: 'Clockwork Guardian' });
    b.scatter('cv', 'machine', [2, 3], { w: [5, 8], h: [1, 1], shape: 'line', in: shop, gap: 1, same: 4, name: 'Conveyor', sem: ['conveyor'] });
    for (let i = 1; i <= 4; i++) b.spot(`sc${i}`, { in: shop, at: [['sc*', 6, null]], keep: 0, name: 'Sparking Conduit', sem: ['conduit', 'hazard'] });
    for (let i = 1; i <= 3; i++) b.spot(`c${i}`, { in: i === 3 && !b.printed ? undefined : shop, at: [['c*', 9, null], ['sc*', 3, null], ['gd1|gd2|gd3', 3, null]], name: 'Treasure Chest', sem: ['chest'] });
    b.scatter('tb', 'table', [2, 4], { w: [2, 3], h: [1, 1], shape: 'line', in: shop, gap: 1, same: 4 }); b.scatter('pi', 'machine', [2, 4], { w: [2, 4], h: [2, 3], shape: 'ell', in: shop, gap: 1, same: 4, name: 'Pipework', sem: ['pipework'] });
    b.scatter('ru', 'debris', [2, 4], { w: [2, 4], h: [2, 4], gap: 0, same: 5, name: 'Scattered parts' }); b.base.delete('floor'); b.scatter('ice', 'ice', [2, 3], { w: [3, 6], h: [3, 4], gap: 0, same: 5, name: 'Ice' });
  } },
  // Ice Wyrm's Hoard: a frozen cave, with the Wyrm in the middle and its tunnels to both sides.
  'pale-city-5': { turn: 'swap', sealed: ['lair'], big: { wyr: 2 }, zoneMin: 60, exitMin: 4, run(b) {
    b.zones('LE'); b.edge('x', 'NESW', 'Battlefield edges (solo and co-op play)'); b.solid();
    const band = (x: number, left: boolean): Sq[] => { const c: Sq[] = []; let d = 6; for (let y = b.int(1, 3, 2); y < 36 - b.int(1, 3, 2); y++) { if (!b.printed && y % 2 === 0) d = Math.max(4, Math.min(7, d + b.r.int(-1, 1))); for (let j = 0; j < d; j++) c.push(b.at(left ? x + j : x - j, y)); } return c; };
    b.cavern('enA', band(0, true), 'Snowfield'); b.cavern('enB', band(35, false), 'Snowfield');
    const lair = b.put('lair', 'ice', b.rect(12, 12, 12, 12), { name: 'Ice Cavern Lair', lock: false });
    const t1 = b.int(15, 18, 17); const t2 = b.int(15, 18, 17); b.dig('tn1', [[5, t1 + b.int(-3, 3, 0)], [11, t1]], b.int(2, 3, 2), 'Frozen tunnel'); b.dig('tn2', [[24, t2], [30, t2 + b.int(-3, 3, 0)]], b.int(2, 3, 2), 'Frozen tunnel');
    const n1 = b.int(5, 8, 6); const s1 = b.int(27, 30, 29); const w1 = b.int(13, 16, 14); const w2 = b.int(19, 22, 21); b.dig('tn3', [[5, n1], [w1, n1 + b.int(0, 2, 1)], [w1, 11]], b.int(2, 3, 2), 'Frozen tunnel'); b.dig('tn4', [[30, s1], [w2, s1 - b.int(0, 2, 1)], [w2, 24]], b.int(2, 3, 2), 'Frozen tunnel');
    if (b.chance(60, true)) { b.dig('tn5', [[w1, n1 + 1], [30, n1 + b.int(-1, 2, 0)]], 2, 'Frozen tunnel'); b.dig('tn6', [[w2, s1 - 1], [5, s1 + b.int(-2, 1, 0)]], 2, 'Frozen tunnel'); }
    // Cave mouths on the two long sides, so that the hoard can leave by any battlefield edge (13728)
    const mn = b.int(9, w1, 10); const ms = b.int(w2, 27, 25); b.cavern('mo1', b.disc(2 * mn + 2, 0, b.int(7, 9, 8)), 'Cave mouth', 30); b.cavern('mo2', b.disc(2 * ms + 2, 72, b.int(7, 9, 8)), 'Cave mouth', 30); b.dig('tn7', [[mn, 1], [mn, n1]], 2, 'Frozen tunnel'); b.dig('tn8', [[ms, s1], [ms, 34]], 2, 'Frozen tunnel');
    b.niche('sc1', 3, 3, { by: b.cells('tn1|tn3|tn5'), bent: true, name: 'Side chamber' }); b.niche('sc2', 3, 3, { by: b.cells('tn2|tn4|tn6'), bent: true, name: 'Side chamber' }); b.rock('cw', 'Ice-bound rock');
    b.monster('wyr', { n: 2, in: b.rect(17, 17, 2, 2), name: 'Ice Wyrm' }); b.protect(b.ring(b.placed.wyr), KEEP); b.spot('hd', { at: [['wyr', 1, 2]], keep: 0, name: 'Central Hoard Pile', sem: ['hoard', 'objective'] });
    b.spot('c1', { in: 'sc1', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'sc2', keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { in: 'tn1|tn2|tn3|tn4', room: 5 }); b.group('g2', { at: [[b.chance(50, true) ? 'c1' : 'c2', 1, 3]], room: 5 });
    b.scatter('pl', 'icepillar', [3, 5], { w: [2, 2], h: [2, 3], shape: 'rect', in: lair, on: ['ice'], gap: 1, same: 2, walls: 2.5, from: ['pl1', 'pl2'], name: 'Ice Pillar' });
    b.scatter('dr', 'outcrop', [2, 4], { w: [2, 3], h: [2, 3], gap: 0, same: 5, zone: true, name: 'Broken ice' });
  } },
  // Icebound Court: a corridor runs right round the throne, and there are always two ways at it.
  'pale-city-6': { snug: 3, run(b) {
    b.zones('SE'); b.edge('x'); b.ground('frost', 'Frozen ground');
    const F: Sq[] = []; const fl = (id: string, c: Sq[], name: string, sem: string[] = []): Sq[] => { const p = b.put(id, 'icefloor', c, { name, sem }); F.push(...p); return p; };
    const tw = b.int(10, 12, 12); const th = b.int(8, 10, 10); const tx = 18 - (tw >> 1); const ty = 18 - (th >> 1); fl('tc', b.rect(tx, ty, tw, th), 'Throne chamber');
    // The ring corridor, one wall away from the throne chamber
    const rx = tx - 3; const ry = ty - 3; const rw = tw + 6; const rh = th + 6; const ring = b.rect(rx, ry, rw, rh).filter((s) => { const x = s % b.w; const y = (s / b.w) | 0; return x < rx + 2 || x >= rx + rw - 2 || y < ry + 2 || y >= ry + rh - 2; }); fl('co', ring, 'Icy corridor', ['corridor']);
    const aw = b.int(4, 5, 5); const ah = b.int(6, 9, 8); const ay = b.int(ry + 1, ry + rh - ah - 1, 14); const bh = b.int(6, 9, 8); const by = b.int(ry + 1, ry + rh - bh - 1, 14); fl('sc1', b.rect(rx - 1 - aw, ay, aw, ah), 'Side chamber'); fl('sc2', b.rect(rx + rw + 1, by, aw, bh), 'Side chamber');
    b.masonry('wall', 'icewall', F, 3, 'Sanctum wall'); b.fill('icewall', 'Solid ice', F);
    b.open('dw1', 'icedoor', 'wall', 2, (x, y) => x === rx - 1 && y >= ay && y < ay + ah); b.open('dw2', 'icedoor', 'wall', 2, (x, y) => x === rx + rw && y >= by && y < by + bh);
    // Two or three doors to the throne, and one or two from each party's side
    const sides: [string, (x: number, y: number) => boolean][] = [['W', (x, y) => x === tx - 1 && y >= ty && y < ty + th], ['E', (x, y) => x === tx + tw && y >= ty && y < ty + th], ['N', (x, y) => y === ty - 1 && x >= tx && x < tx + tw], ['S', (x, y) => y === ty + th && x >= tx && x < tx + tw]]; const pairs = b.pick([[0, 1], [2, 3], [0, 1, 2, 3], [0, 1]]); pairs.forEach((k, i) => b.open(`dt${i + 1}`, 'icedoor', 'wall', b.int(2, 3, 2), sides[k][1], 'dt*', 3));
    const nn = b.int(1, 2, 2); for (let i = 1; i <= nn; i++) { b.open(`dn${i}`, 'icedoor', 'wall', 2, (_, y) => y === ry - 1, 'dn*', 6); b.open(`ds${i}`, 'icedoor', 'wall', 2, (_, y) => y === ry + rh, 'ds*', 6); }
    b.put('thr', 'throne', b.rect(17, 17, 2, 2), { name: 'Ice Throne' }); b.monster('mag', { in: 'thr', name: 'Frost Bailiff Magistrate' }); for (let i = 1; i <= 4; i++) b.monster(i === 1 ? 'mep1' : `mep${i}`, { at: [['mag', 1, 2]], from: i === 1 ? 'mep' : undefined, name: 'Ice Mephit Bodyguard' }); b.protect(b.rect(16, 16, 4, 4), KEEP);
    b.spot('c1', { in: 'sc1', name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'sc2', name: 'Treasure Chest', sem: ['chest'] }); b.group('g1', { in: 'co', room: 5 });
    b.free(F, FIX); b.scatter('ip', 'icepillar', [2, 3], { w: [1, 1], h: [1, 2], shape: 'rect', in: 'tc', on: ['icefloor'], gap: 0, same: 3, walls: 2, name: 'Frozen pillar' }); b.scatter('iw', 'icewall', [1, 1], { w: [3, 5], h: [1, 1], shape: 'line', gap: 1, same: 6, walls: 3, from: ['iw1'], name: 'Ice wall' });
    b.scatter('ru', 'icerubble', [4, 6], { w: [3, 5], h: [2, 4], gap: 0, same: 5, name: 'Broken ice and stone' }); b.scatter('rk', 'boulder', [2, 4], { w: [1, 2], h: [1, 2], shape: 'rect', gap: 1, same: 5, clear: true });
  } },
  /* ----------------------------------------------------------- Sun-Drowned */
  // Oasis Raiders: green ground in the middle, one high dune above it, and Chests on the blind sides.
  'sun-drowned-1': { run(b) {
    b.zones('LE'); b.edge('x'); b.put('oas', 'oasis', b.rect(14, 14, 8, 8), { name: 'Oasis', lock: false }); b.protect(b.ring(b.placed.oas), KEEP);
    b.spot('wel', { in: b.rect(17, 17, 2, 2), name: 'Wellspring', sem: ['wellspring', 'water'] }); b.monster('boss', { at: [['wel', 1, 2]], name: 'Raider Chieftain' });
    b.scatter('pm', 'palm', [2, 3], { w: [1, 2], h: [1, 2], shape: 'rect', in: 'oas', on: ['oasis'], gap: 0, same: 3, from: ['pm1', 'pm2'], loose: true, name: 'Palm Trees' }); b.group('g1', { at: [['boss', 1, 3]], room: 5 });
    b.mounds(['dn1'], [5, 7], [4, 5], 'duneside', 'dunecrest', { at: [['oas', 2, 8]], name: 'High dune' }); b.group('g2', { in: 'dn1c', room: 3 });
    b.scatter('dnb', 'dune', [3, 5], { w: [4, 7], h: [2, 3], shape: 'ridge', same: 4, from: ['dn2', 'dn3'], name: 'Sand Dune' }); b.rename('dnb', 'dn', 1);
    b.scatter('oc', 'outcrop', [2, 3], { w: [3, 5], h: [3, 5], same: 7, at: [['oas', 2, null]], from: ['oc1', 'oc2'], name: 'Rocky Outcrop' });
    b.group('g3', { at: [['oc*', 1, 1.5], ['oas', 1.5, null]], cover: false, test: (s) => b.hidden(s, 'wel'), room: 5 });
    for (let i = 1; i <= 3; i++) b.spot(`c${i}`, { at: [['dn*|oc*', 1, 1.5], ['oas', 3, null], ['c*', 8, null]], test: (s) => b.hidden(s, 'wel'), name: 'Treasure Chest', sem: ['chest'] });
    wilds(b, [3, 5], [2, 4]);
  } },
  // Cinder Lord's Lost Brazier: three fire pillars about an altar, in a plaza that burned.
  'sun-drowned-2': { run(b) {
    b.zones('SE'); b.edge('x'); b.put('plz', 'court', b.disc(36, 36, b.int(15, 18, 16)), { name: 'Ruined plaza', lock: false }); b.base.add('court'); b.put('alt', 'altarblock', b.rect(17, 17, 2, 2), { mark: true }); b.protect(b.ring(b.placed.alt), KEEP);
    const da = b.dist('alt'); triangle(b, ['lc1', 'lc2', 'lc3'], b.rect(0, 0, 36, 36).filter((s) => da[s] >= 8 && da[s] <= 12), 7, 13, { kind: 'locus', keep: 2, name: 'Elemental Locus' }, 3);
    b.alcoves(['al1', 'al2'], 3, 2, { at: [['plz', 1, 7]], apart: 14, toward: 'alt', name: 'Broken shrine', floor: 'flagstone' }); for (const i of [1, 2]) b.spot(`c${i}`, { in: `al${i}`, keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { at: [[b.pick(['lc1', 'lc2', 'lc3']), 1, 4]] }); b.group('g2', { at: [['alt', 9, 16]] });
    b.scatter('se', 'scorched', [4, 6], { w: [4, 7], h: [3, 5], gap: 0, same: 3 }); b.base.add('scorched');
    b.scatter('wl', 'wall', [3, 5], { w: [3, 5], h: [1, 3], shape: 'ell', walls: 3, same: 5, at: [['alt', 4, null]], from: ['wl1', 'wl2'], name: 'Fire-blasted wall' }); b.scatter('ru', 'rubble', [4, 6], { w: [3, 5], h: [3, 4], gap: 0, same: 4, at: [['alt', 3, null]], from: ['ru1', 'ru2'], name: 'Obsidian rubble' }); b.scatter('co', 'column', [3, 5], { w: [1, 2], h: [1, 1], shape: 'rect', same: 4, clear: true });
  } },
  // Tomb of the Sunken Kings: a hall, two corridors into it, and three chambers half buried around it.
  'sun-drowned-3': { snug: 3, turn: 'swap', run(b) {
    b.zones('corner'); b.edge('x');
    const hy = b.int(15, 16, 15); const hx = b.int(12, 14, 13); const hall = b.put('hall', 'hall', b.rect(hx, hy, 10, 5), { name: 'Grand Hall' }); b.shell('wl1', 'wall', hall, 'Hall wall');
    const lane = (id: string, x: number, up: boolean, len: number, wall: string): void => { const y = up ? hy - 1 - len : hy + 6; const f = b.put(id, 'tunnel', b.rect(x, y, 2, len), { name: 'Corridor', sem: ['corridor'] }); b.put(wall, 'wall', [...b.rect(x - 1, y, 1, len), ...b.rect(x + 2, y, 1, len)], { name: 'Corridor wall' }); b.put(`dw${id}`, 'doorway', b.rect(x, up ? hy - 1 : hy + 5, 2, 1)); b.protect(b.rect(x, up ? y - 2 : y + len, 2, 2)); void f; };
    lane('co1', b.int(hx + 1, hx + 7, hx + 4), true, b.int(4, 6, 5), 'wl2'); lane('co2', b.int(hx + 1, hx + 7, hx + 4), false, b.int(4, 6, 5), 'wl3');
    b.open('br1', 'breach', 'wl1', 2, (x) => x < hx); b.open('br2', 'breach', 'wl1', 2, (x) => x > hx + 9);
    b.houses(['cb1', 'cb2', 'cb3'], [4, 5], [4, 5], { at: [['hall', 2.5, 13]], apart: 6, wall: 'wall', floor: 'floor', name: 'Burial chamber', doors: [1, 2], door: 'breach' }); b.alcoves(['al1'], 2, 2, { at: [['hall', 3, 13], ['cb1|cb2|cb3', 3, null]], wall: 'wall', name: 'Alcove' });
    for (const i of [1, 2, 3]) { const c = b.placed[`cb${i}`]; const r = bounds(b.w, c); b.spot(`sa${i}`, { in: b.rect(r.x + 1, r.y + 1, r.w - 2, r.h - 2), at: [[`cb${i}d*`, 2.5, null]], kind: 'sarcophagus', name: 'Royal Sarcophagus', sem: ['sarcophagus'], keep: 0 }); }
    b.spot('tc', { in: 'al1', keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    const mid = b.dist('@centre'); const near = ['sa1', 'sa2', 'sa3'].sort((p, q) => mid[b.placed[p][0]] - mid[b.placed[q][0]])[0]; b.monster('th', { at: [[near, 1, 2]], name: 'Tomb Herald' });
    b.group('g1', { in: b.printed ? 'cb1' : ['cb1', 'cb2', 'cb3'].filter((c) => c.slice(2) !== near.slice(2))[b.int(0, 1)], at: [['sa1|sa2|sa3', 1, 3]], room: 5 }); b.group('g2', { in: 'co1|co2', room: 5 });
    for (const i of [1, 2, 3]) b.spot(`pp${i}`, { in: 'co1|co2', at: [['pp*', 2, null]], keep: 0, name: 'Pressure Plate', sem: ['hazard'] });
    b.free(hall, FIX); b.scatter('fp', 'fallen', [3, 4], { w: [2, 3], h: [1, 1], shape: 'line', on: ['', 'hall'], gap: 1, same: 4, clear: true, from: ['fp'], name: 'Fallen Pillar' }); b.scatter('ds', 'sand', [3, 5], { w: [4, 7], h: [3, 5], gap: 0, same: 3, from: ['ds'], name: 'Deep Sand' }); b.scatter('ru', 'rubble', [2, 4], { w: [3, 4], h: [2, 4], gap: 0, same: 4 });
  } },
  // Sandwyrm's Lair: a wide bowl of sand, and a few high places that the Wyrm cannot come up under.
  'sun-drowned-4': { turn: 'swap', climb: true, foot: [2, 3], run(b) {
    b.zones('LE'); b.edge('x'); const bas = b.put('bas', 'desert', b.disc(36, 36, b.int(29, 32, 31)), { name: 'Basin of loose sand', lock: false }); b.base.add('desert'); b.area('rim', bas.filter((s) => b.ring([s]).some((q) => b.kind[q] !== 'desert')), 'area', 'Edge of the basin');
    b.put('sz', 'shifting', b.disc(b.int(35, 37, 36), b.int(35, 37, 36), b.int(9, 12, 10)), { name: 'Shifting Sands Zone' });
    const n = b.int(2, 3, 2); b.stages(['rk1', 'rk2', 'rk3'].slice(0, n), [3, 4], [2, 3], { at: [['sz', 1.5, 9]], apart: 9, kind: 'rockshelf', step: 'slope', name: 'Rock shelf', steps: 'Rock slope' });
    b.scatter('dr', 'dune', [3, 5], { w: [4, 7], h: [2, 3], shape: 'ridge', same: 4, from: ['dr1', 'dr2'], name: 'Dune ridge' });
    for (let i = 1; i <= 2; i++) b.spot(`c${i}`, { at: [['rim', null, 3], ['sz', 5, null], ['c*', 14, null]], name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { at: [['dr*', 1, 3]], cover: false }); b.group('g2', { at: [[b.chance(50, true) ? 'c1' : 'c2', 1, 3]] });
    b.scatter('sk', 'stakes', [3, 4], { w: [2, 4], h: [1, 1], shape: 'line', same: 4 }); b.scatter('oc', 'outcrop', [2, 3], { w: [3, 4], h: [2, 4], same: 5 });
  } },
  // Cursed Colossus: a giant sits in the sand. Its legs, back, shoulders, and chest are 1", 2", and 3" up.
  'sun-drowned-5': { snug: 3, turn: 'swap', climb: true, run(b) {
    b.zones('LE'); b.edge('x'); const hw = b.int(3, 4, 4); const x0 = 18 - hw; const w = 2 * hw; const lw = hw - 1; const d = b.int(2, 3, 2); const top = 18 - ((3 + 1 + d) >> 1);
    const back = b.put('colb', 'colback', b.rect(x0 + 1, top, w - 2, 1)); const sh = b.put('cols', 'coltop', b.rect(x0, top + 1, w, 3)); const chest = b.put('colc', 'colchest', b.rect(17, top + 3, 2, 1)); const legs = b.put('coll', 'colleg', [...b.rect(x0, top + 4, lw, d), ...b.rect(x0 + w - lw, top + 4, lw, d)], { name: 'Colossus: legs' });
    const col = b.area('col', [...back, ...sh, ...chest, ...legs], 'area', 'Cursed Colossus'); b.protect(b.rect(17, top + 4, 2, d)); b.protect(b.ring(col, 2), KEEP);
    b.spot('run', { in: 'colb', keep: 0, name: 'Glowing Rune', sem: ['fixed-to-colossus'] }); b.spot('hs', { in: 'colc', keep: 0, name: 'Heartstone', sem: ['objective'] });
    b.alcoves(['al1'], 3, 2, { at: [['col', 2, 6]], toward: 'col', name: 'Broken chamber', floor: 'flagstone' }); b.scatter('dn', 'dune', [4, 5], { w: [4, 7], h: [2, 3], shape: 'ridge', same: 5, from: ['dn1', 'dn2'], at: [['al1', 3, null]] });
    b.spot('c1', { in: 'al1', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'dn*', cover: 'only', at: [['c1', 10, null], ['col', 4, null]], name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { at: [['col', 1, 3]] }); b.group('g2', { at: [['dn*', 1, 2], ['col', 6, null]], cover: false });
    b.scatter('sy', 'statue', [3, 4], { w: [2, 3], h: [2, 3], same: 5, clear: true, from: ['sy'], name: 'Broken statuary' }); b.scatter('ds', 'sand', [3, 5], { w: [4, 6], h: [3, 5], gap: 0, same: 3, name: 'Drifted sand' }); b.scatter('wl', 'wall', [2, 3], { w: [3, 4], h: [2, 3], shape: 'ell', same: 6, name: 'Broken wall' });
  } },
  // Obsidian Prison: the Dais in the middle, three Stones about it, and heat on the straight road in.
  'sun-drowned-6': { climb: true, run(b) {
    b.zones('SE'); b.edge('x'); b.put('fl', 'flagstone', b.disc(36, 36, b.int(17, 21, 19)), { name: 'Scorched flagstones', lock: false }); b.base.add('flagstone');
    // 14285: the Dais is 6"×6". The pick is kept so that the dice of every later placement stay the same.
    b.put('dais', 'dais', b.pick([b.rect(15, 15, 6, 6), b.rect(15, 15, 6, 6)])); b.protect(b.ring(b.placed.dais, 2), KEEP); const da = b.dist('dais'); triangle(b, ['gs1', 'gs2', 'gs3'], b.rect(0, 0, 36, 36).filter((s) => da[s] >= 5 && da[s] <= 8), 9, 15, { kind: 'glyph', name: 'Glyphic Stone', keep: 1 }, 3);
    b.monster('mp1', { at: [['dais', 1, 2]], name: 'Flame Mephit' }); b.monster('mp2', { at: [['dais', 1, 2], ['mp1', 7, null]], name: 'Flame Mephit' });
    b.spot('c1', { edge: 0, test: (_, x, y) => x <= 2 && y > 8 && y < 27, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { edge: 0, test: (_, x, y) => x >= 33 && y > 8 && y < 27, name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { at: [[b.chance(50, true) ? 'c1' : 'c2', 1, 3]] }); b.group('g2', { at: [['dais', 8, null], ['c1|c2', 4, null]] });
    b.scatter('ht', 'heated', [3, 5], { w: [4, 7], h: [3, 5], gap: 0, same: 3, from: ['ht1', 'ht2'] }); b.scatter('wl', 'wall', [4, 5], { w: [3, 6], h: [2, 3], shape: 'ell', same: 5, at: [['dais', 4, null]], name: 'Prison wall' }); b.scatter('cl', 'column', [4, 6], { w: [1, 2], h: [1, 2], shape: 'rect', same: 4, clear: true, from: ['cl1', 'cl2'] }); b.scatter('ru', 'rubble', [3, 4], { w: [3, 5], h: [2, 4], gap: 0, same: 4, name: 'Obsidian rubble' });
  } },
  /* -------------------------------------------------------------- The Mire */
  // Reliquary of Edrava Salttide: a mound with one mouth, islands in their pools, and reeds between.
  'mire-1': { sealed: ['san', 'entry'], run(b) {
    b.zones('SE'); b.edge('x'); const bar = b.put('bar', 'barrow', b.disc(36, 36, b.int(11, 12, 12)), { name: 'Sunken Barrow' }); const o = b.int(16, 17, 16);
    b.put('san', 'sanctum', b.rect(15, 15, 6, 6), { name: 'Sanctum' }); const south = b.chance(0, true); const en = b.put('entry', 'sanctum', (south ? b.rect(o, 21, 3, 3) : b.rect(21, o, 3, 3)).filter((s) => bar.includes(s)), { name: 'Barrow entrance', sem: ['doorway', 'threshold', 'entrance'] });
    b.put('sw1', 'water', b.ring(en, 4).filter((s) => !bar.includes(s) && (south ? ((s / 36) | 0) >= 24 : s % 36 >= 23) && b.dist(en)[s] <= b.int(7, 9, 8)), { name: 'Floodwater', lock: false }); b.protect(b.ring(en), KEEP);
    b.spot('rel', { in: b.rect(17, 17, 2, 2), kind: 'pedestal', name: 'Reliquary pedestal', sem: ['objective'] }); b.monster('lch', { in: 'san', at: [['rel', 1.5, null]], name: 'Giant Leech Swarm' }); b.monster('lch2', { on: ['water'], at: [['entry', 1, 4]], name: 'Giant Leech Swarm', sem: ['second', 'if-1d2-is-2'] });
    b.isles(['bi1', 'bi2', 'bi3'], [3, 5], [3, 4], { at: [['bar', 2, null]], apart: 9, pool: 'sw', name: 'Bog Island', water: 'Shallow Water' }); if (b.chance(40, false)) b.maybe(() => b.isles(['bi4'], [3, 4], [2, 3], { at: [['bar', 2, null], ['bi1|bi2|bi3', 7, null]], pool: 'sw', name: 'Bog Island', water: 'Shallow Water' }));
    b.scatter('rd', 'reeds', [4, 5], { w: [4, 6], h: [3, 4], at: [['bar', 1, null]], gap: 0, same: 4, from: ['rd1', 'rd2'], name: 'Dense Reeds' });
    b.spot('c1', { in: 'bi1', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'bi2', keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c3', { in: 'rd*', cover: 'only', at: [['c1|c2', 7, null]], name: 'Treasure Chest', sem: ['chest'] });
    b.group('g1', { in: 'bi1', at: [['c1', 1, 3]], room: 3 }); b.group('g2', { on: ['water'], at: [['bar', 2, null]] });
    b.scatter('mu', 'mud', [2, 3], { w: [4, 6], h: [3, 4], gap: 0, same: 4 }); b.scatter('tr', 'mangrove', [4, 6], { w: [3, 5], h: [2, 3], gap: 0, same: 4, name: 'Drowned trees' });
  } },
  // Lizardfolk's Stolen Offerings: a raised camp, ramps on every side, and rope walks over the pools.
  'mire-2': { turn: 'swap', run(b) {
    b.zones('LE'); b.edge('x'); const enc = b.put('enc', 'highground', b.rect(12, 12, 12, 12), { name: 'Encampment', sem: ['encampment'], lock: false }); b.base.add('highground');
    // A ramp on each side, and sometimes a second on the long approaches
    type Side = 'W' | 'E' | 'N' | 'S'; const ramps: [string, Side, number][] = []; const ramp = (id: string, side: Side, p: number): void => { const c = side === 'W' ? b.rect(12, p, 1, 3) : side === 'E' ? b.rect(23, p, 1, 3) : side === 'N' ? b.rect(p, 12, 3, 1) : b.rect(p, 23, 3, 1); b.put(id, 'slope', c, { name: 'Ramp' }); b.protect(b.ring(c), KEEP); ramps.push([id, side, p]); };
    ramp('ra1', 'W', b.int(13, 16, 15)); ramp('ra2', 'E', b.int(17, 20, 18)); ramp('ra3', 'N', b.int(13, 20, 16)); ramp('ra4', 'S', b.int(13, 20, 17)); if (b.chance(50, true)) { ramp('ra5', 'W', 20); ramp('ra6', 'E', 13); }
    // Rope walkways lead over two pools to their ramps
    let n = 0; for (const [, side, p] of b.shuffle(ramps.slice(0, 4)).slice(0, b.int(2, 3, 2))) { n++; const len = side === 'W' || side === 'E' ? 6 : b.int(5, 7, 6); const cx = side === 'W' ? 12 - 3 : side === 'E' ? 24 + 3 : p + 1; const cy = side === 'N' ? 12 - 4 : side === 'S' ? 24 + 4 : p + 1; const pool = b.shape('blob', side === 'W' || side === 'E' ? 5 : b.int(8, 11, 9), side === 'W' || side === 'E' ? b.int(8, 11, 9) : 6); const r = bounds(12, pool.map(([i, j]) => j * 12 + i)); b.put(`pl${n}`, 'water', pool.map(([i, j]) => [cx - (r.w >> 1) + i, cy - (r.h >> 1) + j]).filter(([x, y]) => x > 5 && x < 30 && y >= 0 && y < 36).map(([x, y]) => b.at(x, y)).filter((s) => !enc.includes(s)), { name: 'Shallow Water', lock: false }); b.put(`ww${n}`, 'walkway', side === 'W' ? b.rect(12 - len, p, len, 2) : side === 'E' ? b.rect(24, p, len, 2) : side === 'N' ? b.rect(p, 12 - len, 2, len) : b.rect(p, 24, 2, len), { name: 'Rope walkway' }); }
    b.scatter('plb', 'water', [2, 3], { w: [5, 8], h: [4, 6], gap: 0, same: 2, on: [''], clear: true, from: ['pl1', 'pl2', 'pl3'], name: 'Shallow Water' }); b.rename('plb', 'pl', n);
    b.scatter('hut', 'hut', [2, 3], { w: [2, 3], h: [2, 3], shape: 'rect', in: b.rect(13, 13, 10, 10), on: ['highground'], gap: 1, same: 3, walls: 3, name: 'Reed hut' });
    for (let i = 1; i <= 3; i++) b.spot(`of${i}`, { in: 'enc', on: ['highground'], at: [['of*', 5, null]], name: 'Offering Pile', sem: ['offering'] });
    b.monster('sha', { in: 'enc', on: ['highground'], at: [['@centre', null, 4]], room: 9, name: 'Lizardfolk Scale-Shaman' }); for (let i = 1; i <= 6; i++) b.monster(`sgo${i}`, { in: 'enc', at: [['sha', 1, 4]], from: i === 1 ? 'sgo' : undefined, name: 'Swamp Goblin' });
    const mk = b.spot('mk1', { at: [['enc', 1, 1.5]], keep: 0, name: 'Reeds marker 1', sem: ['numbered', 'reeds'] }); b.mark('g1', mk, 'monster', { name: 'Random Monster Group 1', sem: ['group', 'off-board'], keep: 0 }); b.groups.push({ id: 'g1', q: { at: [['enc', 1, 3]] } });
    b.scatter('rsa', 'reedscreen', [2, 3], { w: [3, 5], h: [1, 1], shape: 'line', in: 'enc', on: ['highground'], gap: 0, same: 3, name: 'Reed screen' }); b.base.delete('highground'); b.scatter('rsb', 'reedscreen', [2, 3], { w: [3, 6], h: [1, 1], shape: 'line', at: [['enc', 1, 5]], gap: 0, same: 4, from: ['rs'], name: 'Reed screen' }); b.rename('rsa', 'rs', 0); b.rename('rsb', 'rs', Object.keys(b.placed).filter((i) => /^rs\d/.test(i)).length);
    b.scatter('rd', 'reeds', [2, 4], { w: [3, 5], h: [2, 4], gap: 0, same: 4 }); b.scatter('tr', 'mangrove', [2, 4], { w: [2, 4], h: [2, 3], gap: 0, same: 4, name: 'Swamp trees' });
  } },
  // Mire Titan's Fen: a wide bog with dry hummocks to cross by, and one bank that looks over it all.
  'mire-3': { turn: 'swap', big: { tit: 3 }, foot: [2, 3], run(b) {
    b.zones('corner'); b.edge('x'); const r2 = b.int(15, 17, 16); const fen = b.put('fen', 'fen', b.disc(36, 36, r2), { name: 'Bubbling Fen', lock: false }); const df = b.dist('fen'); const lump = rim(b, 1); b.put('bk', 'mud', b.rect(0, 0, 36, 36).filter((s) => df[s] > 0 && df[s] <= lump(s)), { name: 'Muddy bank', sem: ['bank'], lock: false });
    b.scatter('pool', 'water', [3, 4], { w: [3, 5], h: [2, 4], in: fen, on: ['fen'], gap: 0, same: 1, from: ['pool1', 'pool2', 'pool3'], name: 'Shallow pool' }); b.scatter('hu', 'hummock', [4, 6], { w: [2, 4], h: [2, 3], in: fen, on: ['fen'], gap: 0, same: 1, from: ['hu1', 'hu2'], name: 'Hummock' });
    b.monster('tit', { n: 3, in: fen, test: (_, x, y) => Math.abs(x - 16) < 4 && Math.abs(y - 16) < 4, name: 'Mire Titan' });
    b.mounds(['ov1'], [5, 6], [4, 5], 'mudside', 'mudcrest', { at: [['fen', 2, 5]], name: 'Muddy bank' }); b.group('g2', { in: 'ov1c', room: 3 });
    b.spot('ge1', { in: fen, at: [['tit', 2, null]], name: 'Glimmering Geode', sem: ['geode'] }); b.spot('ge2', { in: fen, at: [['tit', 2, null], ['ge1', 6, null]], name: 'Glimmering Geode', sem: ['geode'] }); b.spot('ge3', { at: [['fen', b.chance(60, true) ? 1 : 0, 3], ['ge1|ge2', 6, null], ['tit', 2, null]], name: 'Glimmering Geode', sem: ['geode'] });
    b.scatter('rr', 'razor', [4, 6], { w: [3, 6], h: [2, 4], at: [['fen', 1, 5]], on: ['', 'mud'], gap: 0, same: 4, from: ['rr1', 'rr2'] });
    const mk = b.spot('mk1', { at: [['ge1|ge2|ge3', 1, 3]], cover: true, keep: 0, name: 'Razor Reeds marker 1', sem: ['numbered', 'reeds'] }); b.mark('g1', mk, 'monster', { name: 'Random Monster Group 1', sem: ['group', 'off-board'], keep: 0 }); b.groups.unshift({ id: 'g1', q: { at: [['ge1|ge2|ge3', 1, 3]] } });
    b.scatter('tr', 'mangrove', [3, 5], { w: [2, 4], h: [2, 4], gap: 0, same: 4, name: 'Swamp trees' }); b.scatter('sw', 'water', [2, 3], { w: [4, 6], h: [3, 5], gap: 0, same: 4, name: 'Shallow Water' }); b.scatter('lg', 'boulder', [1, 3], { w: [1, 2], h: [1, 2], shape: 'rect', clear: true, same: 6 });
  } },
  // Blighted Heartwood: thorns close round the tree, and the clean ways in are few.
  'mire-4': { big: { trt: 3 }, foot: [2, 3], run(b) {
    b.zones('SE'); b.edge('x'); const gro = b.put('gro', 'vines', b.rect(14, 14, 8, 8), { name: 'Thorny Vines', sem: ['grove'], lock: false }); b.put('hw', 'heartwood', b.rect(17, 17, 2, 2), { name: 'Heartwood', mark: true, sem: ['objective'] }); void gro;
    b.scatter('mu', 'muck', [2, 3], { w: [4, 6], h: [4, 5], at: [['gro', 1.5, 9]], gap: 0, same: 8, clear: true, from: ['mu1', 'mu2'], name: 'Corrupted Muck', sem: ['corrupted-muck'] });
    b.spot('c1', { in: 'mu1', name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'mu2', name: 'Treasure Chest', sem: ['chest'] });
    b.monster('trt', { n: 3, cover: true, at: [['hw', 1, 3]], name: 'Blighted Treant Guardian' }); b.monster('th1', { cover: true, at: [['hw', 1, 5], ['trt', 1, 3]], room: 4, name: 'Thornling Sprouts' });
    const mk = b.spot('mk1', { at: [['hw', 4, 8], ['th1', 6, null], ['c1|c2', 2, null]], keep: 0, name: 'Vine marker 1', sem: ['numbered', 'vines'] }); b.mark('th2', mk, 'monster', { name: 'Thornling Sprouts', sem: ['second', 'off-board'], keep: 0 });
    b.group('g1', { at: [['c1|c2', 1, 3], ['gro', 1.5, null]] });
    b.scatter('wa', 'water', [3, 4], { w: [5, 8], h: [4, 6], gap: 0, same: 2, from: ['wa'], name: 'Shallow Water' }); b.base.add('water'); b.scatter('mg', 'mangrove', [4, 6], { w: [3, 5], h: [2, 4], gap: 0, same: 4, from: ['mg'], name: 'Twisted Mangroves' }); b.scatter('fl', 'fallen', [2, 3], { w: [3, 4], h: [1, 1], shape: 'line', clear: true, same: 5, name: 'Fallen trunk' }); b.scatter('un', 'undergrowth', [2, 3], { w: [3, 4], h: [2, 4], gap: 0, same: 5, name: 'Brambles' });
  } },
  // Salttide's Reckoning: one island in open water, and a chain of islets to it from both banks.
  'mire-5': { sealed: ['isl'], run(b) {
    b.zones('LE'); b.edge('x'); b.edge('g1', 'NS', 'Random Monster Group 1 arrives here'); const wa = b.put('wa', 'water', b.printed ? b.rect(7, 7, 22, 22) : b.disc(b.int(35, 37), b.int(35, 37), b.int(20, 23)), { name: 'Murky Shallow Water', sem: ['murky'], lock: false }); b.base.add('water');
    const isl = b.put('isl', 'island', b.disc(36, 36, b.int(8, 9, 8)), { name: 'Ritual Island', sem: ['ritual-island'], lock: false }); b.protect(b.ring(isl), KEEP);
    b.monster('sal', { in: b.rect(16, 16, 4, 4), name: 'Edrava Salttide' }); triangle(b, ['ef1', 'ef2', 'ef3'], isl.filter((s) => { const x = s % 36; const y = (s / 36) | 0; return Math.abs(2 * x - 35) + Math.abs(2 * y - 35) >= 5; }), 3, 7, { at: [['sal', 1.5, null]], keep: 0, name: 'Cursed Effigy', sem: ['effigy'] }, 2);
    b.scatter('is', 'island', [4, 6], { w: [2, 4], h: [2, 4], in: wa, on: ['water'], at: [['isl', 2, null]], gap: 0, same: 3, from: ['is2', 'is3', 'is4'], name: 'Muddy islet' });
    b.spot('c1', { in: 'is*', at: [['isl', 3, null]], keep: 0, name: 'Treasure Chest', sem: ['chest'] }); b.spot('c2', { in: 'is*', at: [['isl', 3, null], ['c1', 9, null]], keep: 0, name: 'Treasure Chest', sem: ['chest'] });
    b.monster('cr1', { on: ['water'], at: [['isl', 1, 3]], name: 'Crocodile' }); b.monster('cr2', { on: ['water'], at: [['isl', 1, 3], ['cr1', 7, null]], name: 'Crocodile' }); b.groups.push({ id: 'g1', off: true, q: { edge: 0, test: (_, x, y) => (y < 4 || y > 31) && x > 11 && x < 24 } });
    b.scatter('rb', 'reedbed', [3, 4], { w: [3, 5], h: [2, 4], in: wa, on: ['water'], gap: 0, same: 4, name: 'Dense reeds' }); b.scatter('rd', 'reeds', [3, 5], { w: [3, 5], h: [3, 4], on: [''], gap: 0, same: 4, from: ['rd'], name: 'Dense reeds' }); b.scatter('tr', 'mangrove', [3, 4], { w: [2, 4], h: [2, 3], gap: 0, same: 4, name: 'Drowned trees' }); b.scatter('mu', 'mud', [2, 3], { w: [3, 6], h: [3, 4], on: [''], gap: 0, same: 4 });
  } },
  // Serpent's Sunken Hoard: deep water in the middle of the board, and crumbling edges to fight over.
  'mire-6': { sealed: ['pool'], run(b) {
    b.zones('SE'); b.edge('x'); const pool = b.put('pool', 'deep', b.disc(36, 36, b.int(10, 12, 11)), { name: 'Sinkhole Pool', sem: ['sinkhole'], lock: false }); const dp = b.dist('pool'); const lump = rim(b, 2); b.put('bk', 'crumble', b.rect(0, 0, 36, 36).filter((s) => dp[s] > 0 && dp[s] <= lump(s)), { name: 'Crumbling Banks', lock: false });
    triangle(b, ['hc1', 'hc2', 'hc3'], pool.filter((s) => b.ring([s]).every((q) => pool.includes(q))), 4, 9, { keep: 0, name: 'Hoard Chest', sem: ['chest', 'hoard'] }, 3);
    b.isles(['bi1', 'bi2', 'bi3'].slice(0, b.int(2, 3, 2)), [3, 5], [3, 4], { at: [['pool', 3, null]], apart: 10, pool: 'sw', name: 'Bog Island', water: 'Shallow Water' });
    b.scatter('mu', 'mud', [3, 4], { w: [4, 7], h: [3, 5], at: [['pool', 2, 5]], gap: 0, same: 4, name: 'Muddy approach' }); b.group('g1', { in: b.pick(['bi1', 'bi2']), room: 4 }); b.group('g2', { on: ['mud', 'crumble'], at: [['pool', 1, 3]] });
    b.scatter('rd', 'reeds', [3, 5], { w: [4, 6], h: [3, 4], at: [['pool', 2, null]], gap: 0, same: 4, from: ['rd'], name: 'Reeds' }); b.scatter('tr', 'mangrove', [4, 6], { w: [3, 5], h: [2, 3], gap: 0, same: 4, name: 'Drowned trees' }); b.scatter('fl', 'fallen', [1, 3], { w: [3, 4], h: [1, 1], shape: 'line', clear: true, same: 5, name: 'Fallen trunk' });
  } },
  /* ---------------------------------------------------- Appendices A and B */
  // The first game: one ruin in the middle, one satchel beside it, and four wolves.
  'learn-1': { noGroups: true, run(b) {
    b.area('zA', b.rect(0, 20, 24, 4), 'zone', 'Party A'); b.area('zB', b.rect(0, 0, 24, 4), 'zone', 'Party B'); b.edge('x');
    const rx = b.int(10, 11, 11); const ry = b.int(10, 11, 11); b.put('ruin', 'ruin', b.rect(rx, ry, 3, 3), { name: 'Low ruin' });
    const dc = b.dist('@centre'); const flank = (id: string, kind: string, w: number, h: number, east: boolean, name: string): void => {
      const xs: Sq[][] = []; for (let y = 6; y + h <= 18; y++) for (let x = 0; x + w <= 24; x++) { const c = b.rect(x, y, w, h); let d = 99; for (const s of c) d = Math.min(d, dc[s]); if (d >= 8 && d <= 12 && (east ? x >= 14 : x + w <= 10)) xs.push(c); }
      let c = xs[b.r.below(xs.length)]; if (b.printed) { const m = b.book(id); const near = b.dist([m[m.length >> 1]]); for (const o of xs) if (near[o[o.length >> 1]] < near[c[c.length >> 1]]) c = o; } b.put(id, kind, c, { name });
    };
    const up = b.chance(60, true); flank('wall', 'lowwall', up ? 2 : 3, up ? 3 : 2, false, 'Low wall'); flank('rub', 'rubble', 3, 3, true, 'Rubble');
    const side = b.cells(b.ring(b.placed.ruin)).filter((s) => b.printed || ((s / 24) | 0) === 11 || ((s / 24) | 0) === 12); b.spot('sat', { in: side, name: 'Dispatch Satchel', sem: ['objective'] });
    b.spot('chest', { at: [['@centre', 5, 6]], test: (_, x, y) => (x < 9 || x > 14) && y > 7 && y < 16, name: 'Treasure Chest', sem: ['chest'] });
    for (let i = 1; i <= 4; i++) b.monster(`w${i}`, { at: [['sat', 1.5, 2], ...(i > 1 && !b.printed ? [['w*', 1.5, null] as Rule] : [])], name: 'Dire Wolf' }); b.protect(b.ring(b.placed.sat, 2), KEEP);
    b.scatter('sc', 'brush', [2, 3], { w: [2, 3], h: [3, 3], shape: 'rect', at: [['@centre', 3, 8]], gap: 1, same: 5, clear: true, fit: true, from: ['sc1', 'sc2'] });
    if (b.printed) for (const [id, x, y] of [['edric', 12, 20], ['mara', 18, 20], ['varek', 12, 3], ['senna', 18, 3]] as const) b.area(id, [b.at(x, y)], 'area', `${id[0].toUpperCase()}${id.slice(1)} in the worked example`);
  } },
  // The Courier's Strongbox: a road, a prize on it, and a piece of cover in every quarter.
  'basic-1': { noGroups: true, turn: 'swap', run(b) {
    b.area('zA', b.rect(0, 20, 24, 4), 'zone', 'Side A'); b.area('zB', b.rect(0, 0, 24, 4), 'zone', 'Side B'); b.edge('xa', 'S', 'Exit of Side A'); b.edge('xb', 'N', 'Exit of Side B');
    const along = b.chance(65, true); const j = b.int(-2, 2, 0); const k = b.int(-2, 2, 0); const w = b.int(2, 3, 2); b.put('road', 'road', b.path(along ? [[0, 11 + j], [8, 11], [15, 11], [23, 11 + k]] : [[11 + j, 0], [11, 8], [11, 15], [11 + k, 23]], w), { lock: false });
    b.spot('sb', { in: '@centre', name: 'Strongbox', sem: ['objective', 'strongbox'] });
    // One solid piece on each side's half, near the middle
    const kinds = ['ruin', 'cart', 'lowwall'] as const; const k1 = b.int(0, 2, 0); const k2 = b.printed ? 1 : (k1 + b.r.int(0, 2)) % 3; const dc = b.dist('@centre');
    const mid = (id: string, from: string, kind: string, south: boolean): void => { const xs: Sq[][] = []; for (let y = 5; y < 17; y++) for (let x = 2; x < 20; x++) { const c = b.rect(x, y, 3, 3); let d = 99; for (const s of c) d = Math.min(d, dc[s]); if (d <= 8 && (south ? y >= 13 : y + 3 <= 11) && c.every((s) => !(b.lock[s] & (MARK | KEEP)) && (b.printed || !b.kind[s]))) xs.push(c); } if (!xs.length) b.fail(`no place for ${id}`); let c = xs[b.r.below(xs.length)]; if (b.printed) { const m = b.book(from); const near = b.dist([m[m.length >> 1]]); for (const o of xs) if (near[o[4]] < near[c[4]]) c = o; } b.put(id, kind, c, { name: KINDS[kind].name, sem: [`drawn:${from}`] }); };
    mid('pc1', 'ruin', kinds[k1], true); mid('pc2', 'cart', kinds[k2], false);
    for (let i = 1; i <= 3; i++) { const e = b.spot(`e${i}`, { at: [['@centre', 5, 7], ['e*', 4, null]], keep: 1, room: 10, name: `Monster Entry ${i}`, sem: ['entry'] }); b.mark(`s${i}`, e, 'marker', { name: 'Satchel', sem: ['satchel'], keep: 0 }); }
    const og = b.spot('ogre', { n: 1, at: [['@centre', 5, 7], ['e*', 4, null]], keep: 1, room: 10, name: 'Monster Entry 4 (Advanced Ogre)', sem: ['entry', 'variant'] }); b.mark('so', og, 'marker', { name: 'Satchel (Advanced Ogre)', sem: ['satchel', 'variant'], keep: 0 });
    const y0 = (b.placed.sb[0] / 24) | 0; b.spot('hb1', { at: [['sb', 3, 6]], test: (_, x, y) => y === y0 && x < 11, keep: 0, name: 'Strongbox marker (Hidden Strongbox)', sem: ['strongbox', 'variant'] }); b.spot('hb2', { at: [['sb', 3, 6]], test: (_, x, y) => y === y0 && x > 12, keep: 0, name: 'Strongbox marker (Hidden Strongbox)', sem: ['strongbox', 'variant'] });
    [[0, 4], [12, 4], [0, 12], [12, 12]].forEach(([x, y], i) => { b.scatter(`q${'abcd'[i]}`, 'brush', [1, 1], { w: [3, 3], h: [3, 3], shape: 'rect', in: b.rect(x, y, 12, 8), at: [['@centre', 4, null]], gap: 1, clear: true, fit: true, from: [`q${i + 1}`] }); b.rename(`q${'abcd'[i]}`, 'q', i); });
  } },
};

/* ------------------------------------------------------------------- assembly */

/** Turns a list of pieces into map data. Later pieces lie over earlier ones, one surface for each square. */
export function assemble(spec: Pick<MapSpec, 'id' | 'w' | 'h' | 'climate'>, pieces: readonly Piece[], dark: boolean): { map: MapData; placed: Record<string, Sq[]> } {
  const n = spec.w * spec.h; const placed: Record<string, Sq[]> = {};
  const map: MapData = { id: spec.id, w: spec.w, h: spec.h, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [], marks: {}, zones: {}, dark, climate: spec.climate as Climate | 'none' };
  for (const p of pieces) {
    placed[p.id] = p.cells;
    if (ROLES.has(p.kind)) {
      if (p.kind === 'marker' || p.kind === 'monster') map.marks[p.id] = p.cells;
      else map.zones[p.kind === 'zone' ? p.id.slice(1) : p.id] = p.cells;
      continue;
    }
    const K: Kind = KINDS[p.kind]; if (!K) throw new Error(`${spec.id}: no terrain kind ${p.kind}`);
    const bits = tagBits(K.tags); const h = p.h ?? K.h; const i = map.features.length;
    const f: Feature = { id: p.id, name: p.name, type: K.body ?? K.type, tags: bits, cells: p.cells, art: p.kind };
    if (h !== undefined) f.h = h;
    if (K.hazard) f.hazard = K.hazard;
    const sem = [...new Set([...(K.sem ?? []), ...p.sem])]; if (sem.length) f.sem = sem;
    map.features.push(f);
    for (const s of p.cells) { map.type[s] = K.type; map.tags[s] = bits; map.feat[s] = i; if (h !== undefined) map.elev[s] = h; }
    if (p.mark) map.marks[p.id] = p.cells;
  }
  // Nobody leaves the board through a solid square: an edge holds the squares that can be stood on, or could be once a door or a Collapsed Tunnel opens.
  for (const p of pieces) if (p.kind === 'edge') map.zones[p.id] = placed[p.id] = p.cells.filter((s) => standable(map, s, { doors: true }) || map.features[map.feat[s]]?.art === 'collapse');
  return { map, placed };
}
/** Pieces of the printed layout, from the elements of a specification. */
export function piecesOf(spec: MapSpec): Piece[] {
  return spec.elements.map((e) => {
    const sem = (e.sem ?? []).filter((s) => s !== 'mark' && !/^level-/.test(s)); const lv = (e.sem ?? []).find((s) => /^level-/.test(s));
    return { id: e.id, kind: e.kind, name: e.name, cells: unpack(e.shape, e.geom, spec.w, spec.h), sem, ...(lv ? { h: Number(lv.slice(6)) } : {}), ...(e.sem?.includes('mark') ? { mark: true } : {}) };
  });
}
/** 'rect' is [x, y, w, h] in squares; 'runs' is a list of [y, x, length]. */
export function unpack(shape: string, geom: readonly number[], w: number, h: number): Sq[] {
  if (shape === 'rect') return rectCells(w, h, geom[0], geom[1], geom[2], geom[3]);
  if (shape !== 'runs') throw new Error(`No shape ${shape}`);
  const out: Sq[] = [];
  for (let i = 0; i < geom.length; i += 3) for (let k = 0; k < geom[i + 2]; k++) out.push(geom[i] * w + geom[i + 1] + k);
  return out;
}
export function pack(cells: readonly Sq[], w: number): { shape: 'rect' | 'runs'; geom: number[] } {
  const r = bounds(w, cells);
  if (r.w * r.h === cells.length) return { shape: 'rect', geom: [r.x, r.y, r.w, r.h] };
  const geom: number[] = [];
  for (let i = 0; i < cells.length;) { let k = 1; while (cells[i + k] === cells[i] + k && ((cells[i + k] / w) | 0) === ((cells[i] / w) | 0)) k++; geom.push((cells[i] / w) | 0, cells[i] % w, k); i += k; }
  return { shape: 'runs', geom };
}

/* ---------------------------------------------------------------- verification */

/** What a scenario's text says about who must be able to go where, beyond the printed distances. */
export interface Def {
  run: (b: Board) => void;
  dark?: boolean;
  /** Footprints that must cross the board, in squares (default: 2, for a Large combatant). */
  foot?: number[];
  /** Why Large combatants cannot use part of the board: the ids that only a one-square footprint need reach. */
  tight?: string[];
  /** Ordinary movement here includes Climb or Jump, because the text says so. */
  climb?: boolean; jump?: number;
  /** Large and Huge Monsters by id: footprint in squares. */
  big?: Record<string, number>;
  /** Random Monster Groups are not used. */
  noGroups?: boolean;
  /** Turns allowed: 'all' (mirrors and the half turn, the default), 'swap' (also swaps the axes), or 'none'. */
  turn?: 'all' | 'swap' | 'none';
  /** Ids that nobody needs to reach. */
  free?: string[];
  /** Sides that need not meet (both parties start together). */
  together?: boolean;
  /** Fewest separate routes across the middle (default 2). */
  routes?: number;
  /** Fewest squares of a deployment zone that must be usable (default 60 in 100 of it), and of each open exit edge (default a third). */
  zoneMin?: number; exitMin?: number;
  /** Ids where nothing may be placed later, such as a sealed vault. */
  sealed?: string[];
  /** Edges that the text itself closes, whichever way the board is turned: the Under Passage has walls on both sides (13258). */
  closed?: string;
  /** Smallest footprint that this board's rooms, tunnels, or Monsters never leave room for everywhere, so that more tries are of no use. */
  snug?: number;
}

function reachFailures(map: MapData, placed: Record<string, Sq[]>, pieces: readonly Piece[], def: Def, feet: number[], heroes: number): string[] {
  const { w, h } = map; const bad: string[] = []; const o: WalkOpts = { doors: true, ...(def.climb ? { climb: true } : {}), ...(def.jump ? { jump: def.jump } : {}) };
  const zones = pieces.filter((p) => p.kind === 'zone'); const start = zones[0]?.cells ?? rectCells(w, h, 0, 0, w, h);
  const one = standMap(map, 1, o); const seen = flood(map, start.filter((s) => one[s]).slice(0, 1), 1, o, one);
  const near = (c: readonly Sq[], cov: Uint8Array): boolean => c.some((s) => cov[s] || neighbours(w, h, s).some((q) => cov[q]));
  for (const z of zones) { const ok = z.cells.filter((s) => seen[s] && !(map.tags[s] & TAG.deep)); if (ok.length < Math.max(def.zoneMin ?? Math.trunc((z.cells.length * 6) / 10), 5 * heroes)) bad.push(`${z.id}: only ${ok.length} squares can be used`); }
  const marks = pieces.filter((p) => (p.kind === 'marker' || p.kind === 'monster' || p.mark) && !def.free?.includes(p.id));
  for (const p of marks) if (!near(p.cells, seen)) bad.push(`${p.id} cannot be reached`);
  for (const p of pieces) if (p.kind === 'edge' && !def.free?.includes(p.id)) {
    for (const e of 'NESW') { const c = p.cells.filter((s) => edgeGap(w, h, [s], e) === 0); if (c.length < w) continue; const got = c.filter((s) => seen[s]).length; if (got < (def.exitMin ?? Math.trunc(c.length / 3)) && !(got === 0 && def.closed?.includes(e))) bad.push(`${p.id}: only ${got} squares of edge ${e} can be reached`); }
  }
  for (const n of feet) {
    const st = standMap(map, n, o); const comps: Uint8Array[] = []; let cov: Uint8Array | null = null;
    for (const s of start) if (st[s]) { const f = flood(map, [s], n, o, st); cov = covered(w, h, f, n); comps.push(f); break; }
    if (!cov) { if (def.together || n > 2) { const s = st.indexOf(1); if (s >= 0) cov = covered(w, h, flood(map, [s], n, o, st), n); } if (!cov) { bad.push(`no room for ${n} squares in ${zones[0]?.id}`); continue; } }
    for (const z of zones) if (!def.tight?.includes(z.id) && !near(z.cells, cov)) bad.push(`a footprint of ${n} cannot reach ${z.id}`);
    for (const p of marks) {
      if (def.tight?.includes(p.id)) continue;
      const own = def.big?.[p.id];
      if (own && own !== n) continue;
      if (own ? !p.cells.some((s) => cov![s]) : !near(p.cells, cov) && !p.cells.some((s) => neighbours(w, h, s).some((q) => neighbours(w, h, q).some((t) => cov![t])))) bad.push(`a footprint of ${n} cannot reach ${p.id}`);
    }
  }
  return bad;
}
/** Every requirement that a finished board breaks. */
export function verify(spec: MapSpec, map: MapData, placed: Record<string, Sq[]>, pieces: readonly Piece[], opts: GenOpts = {}): string[] {
  const def = LAYOUTS[spec.id] ?? { run: () => {} }; const bad: string[] = [];
  for (const c of spec.constraints) bad.push(...failures(c, placed, map));
  for (const p of pieces) {
    if ((p.kind === 'marker' || p.kind === 'monster') && !p.sem.includes('fixed')) for (const s of p.cells) if (!standable(map, s)) { bad.push(`${p.id} stands on ${TYPE_NAMES[map.type[s]]} terrain`); break; }
    if (p.kind === 'marker' || p.kind === 'monster' || p.mark) for (const z of ['zA', 'zB']) if (placed[z] && !def.together && p.cells.some((s) => placed[z].includes(s))) bad.push(`${p.id} is in a deployment zone`);
    const n = def.big?.[p.id]; if (n && p.cells.length !== n * n) bad.push(`${p.id} has no ${n} by ${n} footprint`);
  }
  bad.push(...reachFailures(map, placed, pieces, def, (def.foot ?? [2]).filter((n) => n > 1), opts.size ?? 4));
  return bad;
}

/** What the footprints that a caller asks for, beyond the board's own, cannot reach. Tunnels and buildings may have no room for them at all. */
const cramped = (map: MapData, placed: Record<string, Sq[]>, pieces: readonly Piece[], def: Def, feet: readonly number[]): string[] =>
  feet.flatMap((n) => (n > 1 && !(def.foot ?? [2]).includes(n) ? reachFailures(map, placed, pieces, def, [n], 0).filter((x) => x.includes(`footprint of ${n}`) || x.startsWith('no room')) : []));

/* --------------------------------------------------------------------- quality */

function measure(map: MapData, placed: Record<string, Sq[]>, pieces: readonly Piece[]): { sight: number; routes: number; bias: number; bare: number } {
  const { w, h } = map; const A = placed.zA; const B = placed.zB; let sight = 0; let bias = 0; let routes = 9;
  if (A && B) {
    const pickN = (z: readonly Sq[], to: readonly Sq[]): Sq[] => { const d = distMap(w, h, to); const f = z.filter((s) => map.type[s] <= T_COVER).sort((p, q) => d[p] - d[q] || p - q).slice(0, z.length >> 1); const st = Math.max(1, Math.trunc(f.length / 9)); return f.filter((_, i) => i % st === 0).slice(0, 9); };
    // A raised body of Blocking Terrain, such as the Colossus, hides what stands behind it on the ground.
    const type = map.type.slice(); for (const f of map.features) if (f.type === T_BLOCKING && (f.h ?? 0) > 0) for (const s of f.cells) type[s] = T_BLOCKING;
    const eye = { ...map, type }; const a = pickN(A, B); const b = pickN(B, A); let clear = 0;
    for (const p of a) for (const q of b) if (clearLine(eye, p, q)) clear++;
    sight = Math.trunc((clear * 100) / Math.max(1, a.length * b.length));
    const da = distMap(w, h, A); const db = distMap(w, h, B); const obj = pieces.filter((p) => p.kind === 'marker' || p.mark);
    if (obj.length) { let t = 0; for (const p of obj) t += Math.min(...p.cells.map((s) => da[s])) - Math.min(...p.cells.map((s) => db[s])); bias = Math.trunc(Math.abs(t) / (2 * obj.length)); }
    // Separate routes: runs of two or more open squares across each middle line between the zones.
    const st = standMap(map, 1); const seen = flood(map, A.filter((s) => st[s]).slice(0, 1), 1, { doors: true, climb: true }, st);
    const line = (cells: Sq[]): number => { let n = 0; let run = 0; for (const s of [...cells, -1]) { if (s >= 0 && seen[s]) run++; else { if (run >= 2) n += 1 + Math.trunc(run / 12); run = 0; } } return n; };
    const ra = bounds(w, A); const upright = ra.w === w;
    for (const f of [3, 4, 5]) { const k = Math.trunc(((upright ? h : w) * f) / 8); routes = Math.min(routes, line(upright ? rectCells(w, h, 0, k, w, 1) : rectCells(w, h, k, 0, 1, h))); }
  }
  // Largest gap outside the deployment zones: the farthest that open ground lies from any feature that blocks, hides, or slows.
  const busy: Sq[] = []; for (let s = 0; s < w * h; s++) if (map.type[s] || map.tags[s] & (TAG.difficult | TAG.shallow | TAG.deep) || map.elev[s]) busy.push(s);
  let bare = 0; if (busy.length) { const d = distMap(w, h, busy); for (const s of [...(A ?? []), ...(B ?? [])]) d[s] = 0; for (let s = 0; s < w * h; s++) if (d[s] > bare) bare = d[s]; }
  return { sight, routes: routes === 9 ? 1 : routes, bias, bare: bare >> 1 };
}

/* ------------------------------------------------------------------ generation */

const BUDGET = 60;
const KEEPERS = 3;
/** Tries spent on room for a footprint that the board does not promise. */
const PATIENCE = 7;
type Turn = { name: string; f: (s: Sq) => Sq };
function turns(w: number, h: number, kind: Def['turn']): Turn[] {
  const t = (name: string, g: (x: number, y: number) => [number, number]): Turn => ({ name, f: (s) => { const [x, y] = g(s % w, (s / w) | 0); return y * w + x; } });
  const base = [t('none', (x, y) => [x, y]), t('mirror-x', (x, y) => [w - 1 - x, y]), t('mirror-y', (x, y) => [x, h - 1 - y]), t('half-turn', (x, y) => [w - 1 - x, h - 1 - y])];
  if (kind === 'none') return base.slice(0, 1);
  if (kind === 'swap' && w === h) return [...base, t('none-t', (x, y) => [y, x]), t('mirror-x-t', (x, y) => [w - 1 - y, x]), t('mirror-y-t', (x, y) => [y, h - 1 - x]), t('half-turn-t', (x, y) => [w - 1 - y, h - 1 - x])];
  return base;
}
/**
 * Extra random groups (10.6.5, line 14955): the printed pattern again, nearest legal position, more than 6" from the other random groups.
 * When the pattern has no such place left, the nearest place outside it is used, and only then does the 6" rule give way.
 */
function extras(b: Board, sealed: string[]): void {
  const first = b.groups.map((g) => g); if (!first.length) return;
  for (let n = 1, k = 0; b.groups.length < 5 && k < 10; k++) {
    while (b.placed[`g${n}`]) n++;
    const g = first[k % first.length]; const d = b.dist([...b.placed[g.id]]); const least = (g.q.at ?? []).map(([r, lo]): Rule => [r, lo, null]); const out = [...(g.q.out ?? []), ...sealed];
    const wide: SpotQ = { ...g.q, in: undefined, by: undefined, test: undefined, cover: true, at: least };
    for (const [q, far, zone, room] of [[g.q, 6.5, 6, 6], [g.q, 6.5, 1, 4], [wide, 6.5, 6, 6], [wide, 6.5, 1, 3], [g.q, 3, 1, 3], [wide, 3, 1, 2], [wide, 1.5, 1, 2]] as [SpotQ, number, number, number][]) {
      const xs = b.spots({ cover: true, ...q, out, room, score: undefined, at: [...(q.at ?? []), ['@zones', zone, null], ['@groups', far, null]] });
      if (!xs.length) continue;
      let low = 255; for (const s of xs) if (d[s] < low) low = d[s];
      const ties = xs.filter((s) => d[s] === low); const best = ties[b.printed ? 0 : b.r.below(ties.length)];
      const id = `g${n}`; b.mark(id, [best], 'monster', { name: `Random Monster Group ${n}`, sem: ['group', 'extra'], keep: 0 }); b.groups.push({ id, q: g.q }); b.extra.push(id); break;
    }
  }
}
/** Runs one layout. With `drawn`, every choice follows the book's figure as closely as the text and the squares allow. */
export function lay(spec: Pick<MapSpec, 'id' | 'w' | 'h' | 'climate'>, r: Rnd, drawn?: Record<string, readonly Sq[]>, pins: Record<string, Sq> = {}): { pieces: Piece[]; extra: string[] } {
  const def = LAYOUTS[spec.id]; if (!def) throw new Error(`No layout for ${spec.id}`);
  const b = new Board(spec, r, drawn); b.pins = pins;
  def.run(b);
  // The staff at line 5078 works beside an ancient tree: on Greenmark boards without a great tree, the largest Tree area is one.
  if (spec.climate === 'greenmark' && !b.pieces.some((p) => KINDS[p.kind]?.sem?.includes('ancient-tree'))) {
    const old = b.pieces.filter((p) => p.kind === 'tree').sort((p, q) => q.cells.length - p.cells.length)[0]; if (old) old.sem = [...old.sem, 'ancient-tree'];
  }
  if (!def.noGroups) extras(b, def.sealed ?? []);
  return { pieces: b.pieces, extra: b.extra };
}
export const isFail = (e: unknown): e is Error => e instanceof Fail;

/* --------------------------------------------------------- the parties' choices */

const ANY = 'If the scenario leaves a choice, the Setup Roll-off winner makes it';
/** Choices that a scenario's own text gives. Every other board with deployment zones has the general rule of line 11111. The extractor checks the quotes. */
export const CHOICES: Record<string, Omit<SetupChoice, 'options' | 'squares'>[]> = {
  'greenmark-2': [{ id: 'zone', who: 'winner', when: 'before', line: 12245, quote: 'The winner chooses an 8"×8" corner zone' }],
  'greenmark-3': [{ id: 'zone', who: 'winner', when: 'before', line: 12319, quote: 'The winner chooses one short battlefield edge' }],
  'greenmark-5': [{ id: 'camp', who: 'winner', when: 'before', line: 12430, quote: "The Camp's quadrant is determined by the party that won the Setup Roll-off; that party places the Camp" }],
  'greenmark-6': [{ id: 'zone', who: 'winner', when: 'before', line: 12549, quote: 'The winner chooses a long battlefield edge' }],
  'undermarches-3': [{ id: 'exit', who: 'winner', when: 'before', line: 13186, quote: 'The party that won the Setup Roll-off designates one battlefield edge as the Main Exit' }],
  'undermarches-4': [{ id: 'group', who: 'alternate', when: 'after', marks: 'g2', line: 13314, quote: 'Place using normal alternating scenario placement' }],
  'pale-city-1': [
    { id: 'chests', who: 'alternate', when: 'after', marks: 'c*', line: 13538, quote: 'Parties alternate placing the required Chests' },
    { id: 'groups', who: 'alternate', when: 'after', marks: 'g*', line: 13552, quote: 'Parties alternate placing the Groups' },
  ],
  'pale-city-4': [
    { id: 'zone', who: 'winner', when: 'before', line: 13753, quote: 'The winner chooses one battlefield edge' },
    { id: 'guardians', who: 'loser', when: 'after', marks: 'gd*', line: 13749, quote: "The party that lost the Setup Roll-off chooses each Guardian's exact position" },
  ],
  'sun-drowned-3': [{ id: 'plates', who: 'alternate', first: 'loser', when: 'after', marks: 'pp*', line: 14109, quote: 'Starting with the party that lost the Setup Roll-off, parties alternate placing that many markers' }],
  'mire-2': [{ id: 'piles', who: 'alternate', first: 'loser', when: 'after', marks: 'of*', line: 14447, quote: 'Parties alternate placing the Piles in the encampment, starting with the party that lost the Setup Roll-off' }],
  'learn-1': [{ id: 'zone', who: 'winner', when: 'before', line: 16349, quote: 'The winning party chooses one short battlefield edge' }],
  'basic-1': [
    { id: 'zone', who: 'winner', when: 'before', line: 17751, quote: 'the Setup Roll-off winner chooses one battlefield edge as its deployment edge' },
    { id: 'road', who: 'winner', when: 'none', marks: 'road', line: 17749, quote: 'the Setup Roll-off winner places a road across the centre of the battlefield' },
    { id: 'terrain', who: 'alternate', first: 'loser', when: 'none', marks: 'pc*|q*', line: 17749, quote: 'The sides then alternate placing 6 terrain pieces' },
    { id: 'entries', who: 'alternate', first: 'loser', when: 'after', marks: 'e*', line: 17753, quote: 'The sides alternate placing 3 Monster Entry markers' },
    { id: 'ogre', who: 'winner', when: 'after', marks: 'ogre', line: 17775, quote: 'the Setup Roll-off winner places a fourth Monster Entry marker' },
  ],
};
const COMPASS: SideName[] = ['N', 'E', 'S', 'W', 'NW', 'NE', 'SE', 'SW'];
/** The edge that a zone or an exit runs along, or the corner that it fills. */
export function sideOf(w: number, h: number, cells: readonly Sq[]): SideName {
  const r = bounds(w, cells); const v = r.y === 0 ? 'N' : 'S'; const u = r.x === 0 ? 'W' : 'E';
  return r.w === w ? v : r.h === h ? u : `${v}${u}`;
}
const zoneCells = (pieces: readonly Piece[], key: 'zone' | 'exit'): Sq[] | undefined => pieces.find((p) => (key === 'zone' ? p.id === 'zA' || p.id === 'zs' : p.id === 'mx'))?.cells;
/** Squares where the north-west square of the 4"x4" Camp may go: inside one quadrant, and at least 8" from every edge (12327). */
const campSquares = (w: number, h: number): Sq[] => rectCells(w, h, 8, 8, w - 19, h - 19).filter((s) => [s % w, (s / w) | 0].every((v, i) => { const half = (i ? h : w) / 2; return v + 4 <= half || v >= half; }));
/** Every choice that the rules give to a party while this board is set up. */
export function setupChoices(spec: MapSpec): SetupChoice[] {
  const def = LAYOUTS[spec.id]; if (!def) throw new Error(`No layout for ${spec.id}`);
  const own = CHOICES[spec.id] ?? []; const pieces = piecesOf(spec); const ts = turns(spec.w, spec.h, def.turn ?? 'all'); const rest: SetupChoice[] = [];
  const sides = (key: 'zone' | 'exit'): SideName[] => { const c = zoneCells(pieces, key)!; const on = new Set(ts.map((t) => sideOf(spec.w, spec.h, c.map(t.f)))); return COMPASS.filter((x) => on.has(x)); };
  // Both parties of the Quake begin in the middle (13109), so nobody chooses a zone there.
  if (!own.some((c) => c.id === 'zone') && spec.id !== 'undermarches-3') rest.push({ id: 'zone', who: 'winner', when: 'before', line: 11212, quote: ANY });
  return [...rest, ...own].map((c) => (c.id === 'zone' || c.id === 'exit' ? { ...c, options: sides(c.id) } : c.id === 'camp' ? { ...c, options: ['NW', 'NE', 'SE', 'SW'], squares: campSquares(spec.w, spec.h) } : c));
}
/** Turns that put the zone and the exit where they were chosen. Throws when the text does not offer the choice. */
function fitting(spec: MapSpec, pieces: readonly Piece[], ts: readonly Turn[], choose: Choices): Turn[] {
  let xs = [...ts];
  for (const key of ['zone', 'exit'] as const) {
    const to = choose[key]; if (to === undefined) continue; const c = setupChoices(spec).find((x) => x.id === key);
    if (!c?.options!.includes(to)) throw new Error(`${spec.id} has no ${key} at ${to}${c ? `: choose ${c.options!.join(', ')}` : ''}`);
    const cells = zoneCells(pieces, key)!; xs = xs.filter((t) => sideOf(spec.w, spec.h, cells.map(t.f)) === to);
  }
  return xs;
}
const spin = (pieces: readonly Piece[], t: Turn): Piece[] => pieces.map((p) => (t.name === 'none' ? p : { ...p, cells: p.cells.map(t.f).sort((x, y) => x - y) }));
/** The same ground turned so that zone A, or the exit, lies where a party wants it: for a choice made after the board is on the table. Every distance stays. */
export function turned(spec: MapSpec, gen: Generated, choose: Pick<Choices, 'zone' | 'exit'>): Generated {
  const def = LAYOUTS[spec.id]; const { w, h } = spec; const ts = turns(w, h, def.turn ?? 'all'); const t = fitting(spec, gen.pieces, ts, choose)[0];
  if (!t) throw new Error(`${spec.id} cannot put its zone and its exit there together`);
  if (t.name === 'none') return gen;
  // Two squares of a corner tell every turn from every other.
  const was = ts.find((x) => x.name === gen.report.turn)!; const now = ts.find((x) => [0, 1].every((s) => x.f(s) === t.f(was.f(s))))!;
  const pieces = spin(gen.pieces, t); return { ...assemble(spec, pieces, !!def.dark), report: { ...gen.report, turn: now.name }, pieces };
}
/** The square, in the layout's own frame, that a turn brings to the north-west square of the chosen Camp. */
function campPin(spec: MapSpec, camp: NonNullable<Choices['camp']>, t: Turn, r: Rnd): Sq {
  const xs = campSquares(spec.w, spec.h); const from = typeof camp === 'number' ? xs.filter((s) => s === camp) : xs.filter((s) => sideOf(2, 2, [(2 * (s % spec.w) >= spec.w ? 1 : 0) + (2 * ((s / spec.w) | 0) >= spec.h ? 2 : 0)]) === camp);
  if (!from.length) throw new Error(`${spec.id} has no Camp at ${camp}`);
  const want = new Set(foot(spec.w, spec.h, from[r.below(from.length)], 4)!); for (let s = 0; s < spec.w * spec.h; s++) if (want.has(t.f(s))) return s;
  throw new Error('no such square');
}

/** A legal, varied board for a scenario. Same specification, seed, and options: same map, byte for byte. */
export const generate = (spec: MapSpec, seed: number, opts: GenOpts = {}): Generated => atOnce(generating(spec, seed, opts));
/** The same in steps, one for each try. */
export function* generating(spec: MapSpec, seed: number, opts: GenOpts = {}): Steps<Generated> {
  const def = LAYOUTS[spec.id]; const r = new Rnd(seed | 0, spec.id); const dropped: Record<string, number> = {}; const { choose } = opts;
  const report: MapReport = { id: spec.id, seed, attempts: 0, passed: 0, fallback: false, turn: 'none', checks: spec.constraints.length, failed: [], dropped, sight: 0, routes: 0, bias: 0, extra: [], tight: [] };
  const drop = (why: string): void => { dropped[why] = (dropped[why] ?? 0) + 1; };
  const ts = turns(spec.w, spec.h, def?.turn ?? 'all'); const camp = choose?.camp; const fit = choose ? fitting(spec, piecesOf(spec), ts, choose) : ts;
  if (choose && !fit.length) throw new Error(`${spec.id} cannot put its zone and its exit there together`);
  if (camp !== undefined && !setupChoices(spec).some((c) => c.id === 'camp')) throw new Error(`${spec.id} has no Camp`);
  let best: { map: MapData; placed: Record<string, Sq[]>; pieces: Piece[]; v: number; q: ReturnType<typeof measure>; turn: string; extra: string[]; tight: string[] } | null = null;
  // Boards that only a requested footprint cannot cross are kept in case no better one turns up. No try looks for room that a board never has.
  const extra = (opts.forFootprints ?? []).filter((n) => n > 1 && !(def?.foot ?? [2]).includes(n)); const wanted = extra.filter((n) => n < (def?.snug ?? 9));
  if (def && opts.layout !== 'printed') for (; report.attempts < (wanted.length && best ? PATIENCE : BUDGET) && (report.passed < KEEPERS || (report.passed < 2 * KEEPERS && best!.v > 30));) {
    if (report.attempts++) yield;
    let got: { pieces: Piece[]; extra: string[] }; let t = fit[0];
    try { if (camp === undefined) got = lay(spec, r); else { t = fit[r.below(fit.length)]; got = lay(spec, r, undefined, { camp: campPin(spec, camp, t, r) }); } } catch (e) { if (!isFail(e)) throw e; drop(e.message); continue; }
    if (camp === undefined) t = ts[r.below(ts.length)];
    const pieces = spin(got.pieces, t);
    const { map, placed } = assemble(spec, pieces, !!def.dark);
    const bad = verify(spec, map, placed, pieces, opts);
    if (bad.length) { drop(bad[0]); continue; }
    const tight = cramped(map, placed, pieces, def, wanted); if (!tight.length) report.passed++; else drop(tight[0]);
    const q = measure(map, placed, pieces);
    const v = tight.length * 1000 + Math.max(0, q.sight - 12) * 2 + (q.routes < (def.routes ?? 2) ? 60 : 0) + (opts.mode === 'pve' ? 0 : Math.max(0, q.bias - 1) * 8) + Math.max(0, q.bare - 6) * 10;
    if (!best || v < best.v) best = { map, placed, pieces, v, q, turn: t.name, extra: got.extra, tight };
    if (v <= 4) break;
  }
  if (!best) {
    report.fallback = true;
    const pieces = piecesOf(spec); const { map, placed } = assemble(spec, pieces, !!def?.dark);
    report.failed = verify(spec, map, placed, pieces, opts); if (camp !== undefined) report.failed.push('(12430) the printed layout keeps the Camp where the book draws it');
    best = { map, placed, pieces, v: 0, q: measure(map, placed, pieces), turn: 'none', extra: pieces.filter((p) => p.sem.includes('extra')).map((p) => p.id), tight: [] };
  }
  if (def && extra.length) best.tight = cramped(best.map, best.placed, best.pieces, def, extra);
  Object.assign(report, { turn: best.turn, sight: best.q.sight, routes: best.q.routes, bias: best.q.bias, extra: best.extra, tight: best.tight });
  const out: Generated = { map: best.map, placed: best.placed, report, pieces: best.pieces.map((p) => (p.kind === 'edge' ? { ...p, cells: best!.placed[p.id] } : p)) };
  return choose && (choose.zone !== undefined || choose.exit !== undefined) ? turned(spec, out, choose) : out;
}
export function boardIds(): string[] { return Object.keys(LAYOUTS); }
/** What a board demands of those who cross it, for whoever sets it up: see the fields of Def. */
export function demandsOf(id: string): Omit<Def, 'run'> { const { run: _, ...d } = LAYOUTS[id]; return d; }
export type { Constraint };
