// The ground as one ink drawing: a list of shapes in squares, built once for each level of detail, and drawn tile by tile.
// The patterns come from the rules of each square (type and tags), so the picture cannot disagree with the engine.
import { T_BLOCKING, T_COVER, T_IMPASSABLE, TAG } from '../engine/types.ts';
import type { Sq } from '../engine/types.ts';
import { kindFor, loops, regions } from './cells.ts';
import type { Ground, Region } from './cells.ts';
import { BUILT, groundMarks, inks, MARKS } from './marks.ts';
import { rnd, seedOf } from './noise.ts';
import { dashes, drift, drops, hatch, stipple, waves } from './patterns.ts';
import { HAIR, haloText, INK, LABEL, PAPER, Pen, SHADE, SOFT, TINT, weight } from './pen.ts';
import type { G2, Pt } from './pen.ts';

interface Op { box: Region['box']; pen: Pen; fill?: string; line?: string; /** Weight in units of an ordinary line. */ w?: number; dash?: [number, number]; cap?: CanvasLineCap }
interface Note { x: number; y: number; text: string; size: number; min: number; /** In the corner of its square, where marks in the middle leave it in sight. */ side?: boolean }
/** Everything drawn on the ground for one level of detail. */
export interface Sheet { g: Ground; lod: number; ops: Op[]; notes: Note[] }

/** Levels of detail by device pixels a square. */
export const LODS = [0, 26, 44, 80];
export const lodOf = (k: number): number => (k >= LODS[3] ? 3 : k >= LODS[2] ? 2 : k >= LODS[1] ? 1 : 0);

type Edge = 'canopy' | 'soft' | 'shore' | 'rough' | 'built' | 'thin' | 'dash' | 'none';
const list = (s: string): string[] => s.split(' ');
const EDGES: Record<string, Edge> = {};
for (const [e, ks] of [
  ['canopy', 'tree oldtree grove palm mangrove thicket undergrowth scrub brush vines smoke'],
  ['soft', 'mud muck fen sand crumble outcrop rubble debris frozendebris icerubble dune duneside dunecrest razor reeds reedbed web stalagmite mudside mudcrest scorched heated shifting unstable ice frost plain-cover plain-difficult barrow rockshelf highground icefloor'],
  ['shore', 'water ford deep flooded sanctum'], ['rough', 'rock collapse icewall icepillar'],
  ['thin', 'road court floor hall flagstone ledge walkway stair slope camp breach'], ['dash', 'trail clearing oasis bank desert weakledge'],
  ['none', 'cavern tunnel island hummock circle throne'],
] as [Edge, string][]) for (const k of list(ks)) EDGES[k] = e;
/** The kinds that this file knows how to draw. A test compares them with the map generator's. */
export const known = (kind: string): boolean => kind in EDGES || kind in MARKS || SPECIAL.has(kind);
const SPECIAL = new Set(list('door gate chasm ravine plain-impassable'));
/** Things that a player counts one by one. */
const APART: ReadonlySet<string> = new Set(list('boulder column pillar icepillar statue sarcophagus altar altarblock pedestal table workbench crate cart machine beam stone locus glyph hut fallen shelf circle throne greattree heartwood barrow web door gate stalagmite'));
/** Marks that go square by square, so that a large region can be drawn in parts. */
const SPLIT: ReadonlySet<string> = new Set(list('wall ruin rock icewall collapse floor hall court flagstone sanctum flooded icefloor reeds reedbed razor vines rubble debris frozendebris icerubble dune duneside dunecrest desert sand road trail walkway heated scorched unstable ice frost breach'));
/** A bed of water that touches other water has no line between. */
const WET = TAG.shallow | TAG.deep;

const CH = 6;
function chunks(g: Ground, cells: Iterable<Sq>): Map<number, Sq[]> {
  const out = new Map<number, Sq[]>(), cw = Math.ceil(g.w / CH);
  for (const s of cells) { const k = ((((s / g.w) | 0) / CH) | 0) * cw + (((s % g.w) / CH) | 0), a = out.get(k); if (a) a.push(s); else out.set(k, [s]); }
  return out;
}
const bounds = (g: Ground, cells: readonly Sq[], pad: number): Region['box'] => {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (const s of cells) { const x = s % g.w, y = (s / g.w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0 - pad, y0 - pad, x1 + 1 + pad, y1 + 1 + pad];
};

/** The outline of a set of squares, drawn by hand. Where it follows the edge of the board it stays on it. */
export function outline(w: number, h: number, cells: Iterable<Sq>, edge: Edge): Pen {
  const pen = new Pen(), move = (x: number, y: number, f: number, amp: number): Pt => [x === 0 || x === w ? x : x + drift(x * f, y * f, amp), y === 0 || y === h ? y : y + drift(y * f + 40, x * f, amp)];
  for (const loop of loops(w, h, cells)) {
    if (edge === 'canopy') {
      // Two bumps for each side of a square.
      const n = loop.length;
      for (let i = 0; i < n; i++) {
        const a = loop[i], b = loop[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, rim = dx ? a[1] === 0 || a[1] === h : a[0] === 0 || a[0] === w, out = rim ? 0 : 0.2 + drift(mx * 3.1, my * 3.1, 0.07);
        const at = (t: number): Pt => move(a[0] + dx * t, a[1] + dy * t, 1, 0.05);
        const p = at(0), m = at(0.5), q = at(1); if (!i) pen.m(p[0], p[1]);
        pen.q((p[0] + m[0]) / 2 + dy * out, (p[1] + m[1]) / 2 - dx * out, m[0], m[1]).q((m[0] + q[0]) / 2 + dy * out, (m[1] + q[1]) / 2 - dx * out, q[0], q[1]);
      }
      pen.z(); continue;
    }
    if (edge === 'built' || edge === 'thin' || edge === 'none') {
      pen.poly(loop.map(([x, y]) => move(x, y, 1, 0.022))); continue;
    }
    const amp = edge === 'rough' ? 0.13 : 0.1, pts: Pt[] = [], n = loop.length, parts = edge === 'rough' ? 4 : edge === 'dash' ? 1 : 2;
    for (let i = 0; i < n; i++) { const a = loop[i], b = loop[(i + 1) % n]; for (let j = 0; j < parts; j++) { const t = j / parts, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; pts.push(move(x, y, edge === 'rough' ? 2.6 : 1.7, amp)); } }
    if (edge === 'rough') pen.poly(pts.filter(([x, y], i) => i % 4 || x === 0 || y === 0 || x === w || y === h || rnd(9, i, n) < 0.35)); else pen.smooth(pts);
  }
  return pen;
}

/** Sides of squares where the level changes, as [x0, y0, x1, y1, nx, ny]: the normal points to the lower side. */
function drops2(g: Ground): { rim: number[][]; pit: number[][] } {
  const rim: number[][] = [], pit: number[][] = [], { w, h } = g;
  const side = (a: Sq, b: Sq, x0: number, y0: number, x1: number, y1: number, nx: number, ny: number): void => {
    // The normal given points from a to b.
    const pa = g.tags[a] & TAG.pit, pb = g.tags[b] & TAG.pit;
    if (pa || pb) { if (!(pa && pb)) pit.push(pb ? [x0, y0, x1, y1, nx, ny] : [x0, y0, x1, y1, -nx, -ny]); return; }
    const d = g.elev[a] - g.elev[b]; if (!d) return;
    if (Math.abs(d) === 1 && (g.tags[a] | g.tags[b]) & TAG.stair) return;
    if (g.type[a] === T_BLOCKING || g.type[b] === T_BLOCKING) return;
    rim.push(d > 0 ? [x0, y0, x1, y1, nx, ny] : [x0, y0, x1, y1, -nx, -ny]);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = y * w + x; if (x + 1 < w) side(s, s + 1, x + 1, y, x + 1, y + 1, 1, 0); if (y + 1 < h) side(s, s + w, x, y + 1, x + 1, y + 1, 0, 1); }
  return { rim, pit };
}

export function sheet(given: Ground, lod: number): Sheet {
  // A kind that has no drawing here yet is drawn from the rules of its squares.
  const g: Ground = given.kind.every((k) => !k || known(k)) ? given : { ...given, kind: given.kind.map((k, s) => (!k || known(k) ? k : kindFor(given.type[s], given.tags[s], given.name[s]))) };
  const { w, h } = g, n = w * h, seed = seedOf(g.id), all = regions(g, APART);
  const under: Op[] = [], pattern: Op[] = [], solid: Op[] = [], marks: Op[] = [], grid: Op[] = [], lines: Op[] = [], over: Op[] = [], notes: Note[] = [];
  const pick = (f: (s: Sq) => boolean): Sq[] => { const o: Sq[] = []; for (let s = 0; s < n; s++) if (f(s)) o.push(s); return o; };
  const type = g.type, tags = g.tags, blocking = (s: Sq): boolean => type[s] === T_BLOCKING;
  const fill = (cells: Sq[], edge: Edge, ink: string): void => { if (cells.length) under.push({ box: bounds(g, cells, 0.3), pen: outline(w, h, cells, edge), fill: ink }); };

  /* Flat tints: hazards and depths. */
  fill(pick((s) => !!(tags[s] & TAG.dangerous) && !blocking(s)), 'soft', TINT);
  fill(pick((s) => !!(tags[s] & TAG.pit)), 'rough', SHADE);
  fill(pick((s) => !!(tags[s] & TAG.deep)), 'soft', TINT);

  /* The ground of the Climate, on open squares that nothing else covers. */
  const bare = pick((s) => type[s] === 0 && !(tags[s] & (TAG.difficult | WET | TAG.pit | TAG.slippery | TAG.stair | TAG.indoors)) && !BUILT.has(g.kind[s]));
  for (const cells of chunks(g, bare).values()) { const k = groundMarks(g, cells, lod ? 4 : 6), box = bounds(g, cells, 0.4); if (!k.line.empty) under.push({ box, pen: k.line, line: SOFT, w: 0.8 }); if (!k.ink.empty) under.push({ box, pen: k.ink, fill: SOFT }); }

  /* Patterns, from the rules of each square. */
  const N = { imp: [4, 5, 6, 7][lod], cover: [2, 3, 3, 4][lod], dots: [3, 4, 4, 5][lod], r: [0.062, 0.055, 0.045, 0.036][lod], rows: [2, 2, 3, 3][lod] };
  const put = (cells: Sq[], f: (pen: Pen, cells: Sq[], alt: Pen) => void, o: Partial<Op>, alt?: Partial<Op>): void => {
    for (const part of chunks(g, cells).values()) { const a = new Pen(), b = new Pen(); f(a, part, b); const box = bounds(g, part, 0.1); if (!a.empty) pattern.push({ box, pen: a, ...o }); if (!b.empty) pattern.push({ box, pen: b, ...o, ...alt }); }
  };
  const solidBody = (s: Sq): boolean => type[s] === T_IMPASSABLE && !(tags[s] & TAG.pit);
  put(pick((s) => !!(tags[s] & TAG.shallow) && !(tags[s] & TAG.deep) && !blocking(s)), (p, c) => waves(p, c, w, N.rows, 0.62, 0.07), { line: INK, w: 0.85 });
  put(pick((s) => !!(tags[s] & TAG.deep) && !blocking(s)), (p, c) => waves(p, c, w, N.rows + 1, 1, 0.075), { line: INK, w: 1.25 });
  put(pick((s) => !!(tags[s] & TAG.slippery) && !blocking(s)), (p, c) => dashes(p, c, w, lod ? 4 : 3, 0.24), { line: INK, w: 0.95, cap: 'round' });
  put(pick((s) => !!(tags[s] & TAG.pit)), (p, c) => drops(p, c, w, lod ? 4 : 3), { line: INK, w: 1.2 });
  put(pick((s) => type[s] === T_COVER), (p, c) => { hatch(p, c, w, 1, { n: N.cover, amp: 0.05, gap: 0.03 }); hatch(p, c, w, -1, { n: N.cover, amp: 0.05, gap: 0.03 }); }, { line: INK, w: lod ? 0.7 : 0.8 });
  put(pick((s) => !!(tags[s] & TAG.difficult) && !blocking(s) && !solidBody(s)), (p, c) => stipple(p, c, w, N.dots, N.r), { fill: INK });
  put(pick(solidBody), (p, c, b) => hatch(p, c, w, 1, { n: N.imp, amp: 0.022, alt: b }), { line: INK, w: lod ? 1.5 : 1.35 }, { w: lod ? 2.1 : 1.6 });

  /* Blocking Terrain: solid ink. */
  const byEdge = new Map<Edge, Sq[]>();
  for (const r of all) if (blocking(r.cells[0]) && r.kind !== 'door' && r.kind !== 'gate') { const e = EDGES[r.kind] ?? 'built', a = byEdge.get(e) ?? []; a.push(...r.cells); byEdge.set(e, a); }
  for (const [e, cells] of byEdge) for (const r of regions({ ...g, kind: maskKinds(n, cells), elev: new Int8Array(n) }, new Set())) solid.push({ box: bounds(g, r.cells, 0.3), pen: outline(w, h, r.cells, e), fill: INK, line: INK, w: 1 });

  /* Things that stand there. */
  for (const r of all) {
    const f = MARKS[r.kind]; if (!f) continue;
    const parts = SPLIT.has(r.kind) && r.cells.length > 18 ? [...chunks(g, r.cells).values()] : [r.cells], set = new Set(r.cells), id = seedOf(`${g.id}/${r.seed}`);
    for (const cells of parts) {
      const k = inks(); f({ g, r: parts.length > 1 ? { ...r, cells, box: r.box } : r, seed: id, lod, set, k });
      const box = bounds(g, cells, 0.7), floor = BUILT.has(r.kind) || type[cells[0]] === 0, into = floor ? under : marks;
      if (!k.paper.empty) into.push({ box, pen: k.paper, fill: PAPER });
      if (!k.fine.empty) into.push({ box, pen: k.fine, line: floor ? SOFT : INK, w: 0.7 });
      if (!k.line.empty) into.push({ box, pen: k.line, line: INK, w: 1.1, cap: 'round' });
      if (!k.ink.empty) into.push({ box, pen: k.ink, fill: INK });
      if (!k.bold.empty) into.push({ box, pen: k.bold, line: INK, w: 1.8 });
      if (!k.cut.empty) marks.push({ box, pen: k.cut, line: PAPER, w: lod > 1 ? 1.1 : 1, cap: 'round' });
    }
  }

  /* Squares. */
  const hair = new Pen(), open = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && !blocking(y * w + x);
  for (let y = 0; y <= h; y++) for (let x = 0; x < w;) { if (!(open(x, y) && open(x, y - 1))) { x++; continue; } const a = x; while (x < w && open(x, y) && open(x, y - 1)) x++; hair.line(a, y, x, y); }
  for (let x = 0; x <= w; x++) for (let y = 0; y < h;) { if (!(open(x, y) && open(x - 1, y))) { y++; continue; } const a = y; while (y < h && open(x, y) && open(x - 1, y)) y++; hair.line(x, a, x, y); }
  grid.push({ box: [0, 0, w, h], pen: hair, line: HAIR, w: -1 });

  /* Outlines. */
  for (const r of all) {
    const s = r.cells[0], e = EDGES[r.kind] ?? 'built'; if (blocking(s) || e === 'none' || r.kind === 'chasm') continue;
    const box = bounds(g, r.cells, 0.35), cover = type[s] === T_COVER, imp = type[s] === T_IMPASSABLE;
    if (e === 'shore' || tags[s] & WET) continue;
    lines.push({ box, pen: outline(w, h, r.cells, e), line: e === 'thin' || e === 'dash' ? SOFT : INK, w: imp ? 2 : cover ? 1.5 : e === 'thin' || e === 'dash' ? 1 : 1.15, ...(e === 'dash' ? { dash: [0.2, 0.16] as [number, number] } : {}) });
  }
  /* Shores: a firm line, then fainter ones inside the water. */
  const wet = pick((s) => !!(tags[s] & WET) && !blocking(s));
  if (wet.length) {
    const wetSet = new Set(wet), pen = shoreLines(g, wetSet);
    lines.push({ box: [0, 0, w, h], pen: pen.edge, line: INK, w: 1.7, cap: 'round' }); if (lod) lines.push({ box: [0, 0, w, h], pen: pen.inner, line: SOFT, w: 0.9, cap: 'round' });
    const deep = pick((s) => !!(tags[s] & TAG.deep) && !blocking(s)); if (deep.length && deep.length < wet.length) lines.push({ box: bounds(g, deep, 0.3), pen: outline(w, h, deep, 'soft'), line: INK, w: 1.2, dash: [0.22, 0.12] });
  }

  /* Changes of level: a firm edge, with strokes that point down. */
  const { rim, pit } = drops2(g), edge = new Pen(), tick = new Pen(), pits = new Pen();
  rim.forEach(([x0, y0, x1, y1, nx, ny], i) => {
    edge.line(x0 + drift(x0, y0, 0.02), y0 + drift(y0, x0, 0.02), x1 + drift(x1, y1, 0.02), y1 + drift(y1, x1, 0.02));
    const m = lod > 1 ? 5 : lod ? 4 : 3;
    for (let j = 0; j < m; j++) { const t = (j + 0.5) / m, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, l = (j & 1 ? 0.13 : 0.22) + 0.04 * rnd(seed, i, j), b = 0.035; tick.poly([[x - ny * b, y - nx * b], [x + nx * l, y + ny * l], [x + ny * b, y + nx * b]]); }
  });
  pit.forEach(([x0, y0, x1, y1, nx, ny], i) => {
    const m = lod ? 6 : 4;
    for (let j = 0; j < m; j++) { const t = (j + 0.5) / m, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, l = 0.22 + 0.34 * rnd(seed, i, j, 5), b = 0.07; pits.poly([[x - ny * b - nx * 0.05, y - nx * b - ny * 0.05], [x + nx * l, y + ny * l], [x + ny * b - nx * 0.05, y + nx * b - ny * 0.05]]); }
  });
  if (!edge.empty) { over.push({ box: [0, 0, w, h], pen: edge, line: INK, w: 2, cap: 'round' }); over.push({ box: [0, 0, w, h], pen: tick, fill: INK }); }
  if (!pits.empty) { const cells = pick((s) => !!(tags[s] & TAG.pit)); over.push({ box: bounds(g, cells, 0.3), pen: outline(w, h, cells, 'rough'), line: INK, w: 2.2 }); over.push({ box: bounds(g, cells, 0.3), pen: pits, fill: INK }); }
  const steps = new Pen(), slopes = new Pen();
  for (const r of all) if (tags[r.cells[0]] & TAG.stair) treads(g, r, lod, steps, slopes);
  if (!steps.empty) over.push({ box: [0, 0, w, h], pen: steps, line: INK, w: 1.2 });
  if (!slopes.empty) over.push({ box: [0, 0, w, h], pen: slopes, fill: INK });

  /* Doors and doorways. */
  for (const r of all) if (r.kind === 'door' || r.kind === 'gate') door(g, r, over); else if (r.kind === 'doorway' || r.kind === 'icedoor' || r.kind === 'archway' || r.kind === 'gateway') doorway(g, r, over);

  /* Signs: hazards and heights. */
  for (let s = 0; s < n; s++) if (tags[s] & TAG.dangerous && !blocking(s) && (s % w + ((s / w) | 0)) % 2 === 0) notes.push({ x: (s % w) + 0.5, y: ((s / w) | 0) + 0.52, text: '!', size: 0.62, min: 0 });
  const seen: Sq[] = [], tall = pick((s) => g.elev[s] !== 0 && !(tags[s] & (TAG.stair | TAG.pit)) && type[s] < T_IMPASSABLE).sort((a, b) => rnd(seed, a) - rnd(seed, b));
  for (const s of tall) {
    const x = s % w, y = (s / w) | 0;
    if (seen.some((q) => g.elev[q] === g.elev[s] && Math.max(Math.abs((q % w) - x), Math.abs(((q / w) | 0) - y)) < 5)) continue;
    seen.push(s); notes.push({ x: x + 0.5, y: y + 0.52, text: `${g.elev[s]}"`, size: 0.46, min: 0, side: true });
  }
  return { g, lod, ops: [...under, ...pattern, ...marks.filter((o) => !isCut(o)), ...grid, ...lines, ...solid, ...marks.filter(isCut), ...over], notes };
}
const isCut = (o: Op): boolean => o.line === PAPER;
const maskKinds = (n: number, cells: Sq[]): string[] => { const k = new Array<string>(n).fill(''); for (const s of cells) k[s] = 'x'; return k; };

/** The line round water where it meets land, and two fainter lines inside it. Walls that rise from the water need none. */
function shoreLines(g: Ground, wet: ReadonlySet<Sq>): { edge: Pen; inner: Pen } {
  const edge = new Pen(), inner = new Pen(), { w, h } = g;
  for (const loop of loops(w, h, wet)) {
    const n = loop.length, run = (off: number, pen: Pen, keep: (i: number) => boolean): void => {
      let last = false;
      for (let i = 0; i < n; i++) {
        const a = loop[i], b = loop[(i + 1) % n], c = loop[(i + n - 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], onEdge = (dx ? a[1] === 0 || a[1] === h : a[0] === 0 || a[0] === w);
        if (onEdge || !keep(i)) { last = false; continue; }
        const p = (x: number, y: number): Pt => [x - dy * off + drift(x * 1.7, y * 1.7, 0.1), y + dx * off + drift(y * 1.7 + 40, x * 1.7, 0.1)];
        const turn = (a[0] - c[0]) * dy - (a[1] - c[1]) * dx, t0 = turn ? 0.25 : 0, s = p(a[0] + dx * t0, a[1] + dy * t0), m = p(a[0] + dx * 0.5, a[1] + dy * 0.5), e = p(a[0] + dx * 0.75, a[1] + dy * 0.75);
        if (!last) pen.m(s[0], s[1]); else pen.q(...p(a[0] + (turn ? 0 : dx * 0.0), a[1] + (turn ? 0 : dy * 0.0)), s[0], s[1]);
        pen.l(m[0], m[1]).l(e[0], e[1]); last = true;
      }
    };
    run(0, edge, () => true); run(0.16, inner, (i) => rnd(5, i, n) < 0.86); run(0.3, inner, (i) => rnd(6, i, n) < 0.55);
  }
  return { edge, inner };
}

/** Which way is up from a stair or slope. */
function uphill(g: Ground, r: Region): Pt {
  let x = 0, y = 0; const { w, h } = g, set = new Set(r.cells);
  for (const s of r.cells) for (const [d, ax, ay] of [[-1, -1, 0], [1, 1, 0], [-w, 0, -1], [w, 0, 1]] as const) {
    const nx = (s % w) + ax, ny = ((s / w) | 0) + ay; if (nx < 0 || ny < 0 || nx >= w || ny >= h || set.has(s + d) || g.type[s + d] >= T_IMPASSABLE) continue;
    const e = g.elev[s + d] - g.elev[s]; x += ax * e; y += ay * e;
  }
  return Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y) || -1];
}
function treads(g: Ground, r: Region, lod: number, steps: Pen, slopes: Pen): void {
  const [ux, uy] = uphill(g, r), stairs = r.kind === 'stair', n = stairs ? (lod ? 5 : 3) : lod ? 4 : 3;
  for (const s of r.cells) {
    const x = s % g.w, y = (s / g.w) | 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      if (stairs) { if (ux) steps.line(x + t, y + 0.04, x + t, y + 0.96); else steps.line(x + 0.04, y + t, x + 0.96, y + t); } else {
        // Long thin strokes that taper as they run down, so that nobody takes a way up for a cliff.
        if (rnd(9, s, i) < 0.3) continue; const l = 0.95 + 0.55 * rnd(7, s, i), b = 0.022, o = 0.08 + 0.3 * rnd(8, s, i); const ax = ux ? (ux > 0 ? x + 1 - o : x + o) : x + t, ay = uy ? (uy > 0 ? y + 1 - o : y + o) : y + t;
        slopes.poly([[ax - uy * b, ay - ux * b], [ax - ux * l, ay - uy * l], [ax + uy * b, ay + ux * b]]);
      }
    }
  }
}
const wallAt = (g: Ground, x: number, y: number): boolean => x < 0 || y < 0 || x >= g.w || y >= g.h || g.type[y * g.w + x] === T_BLOCKING;
/** True when the opening is crossed going up or down the page. */
function upright(g: Ground, r: Region): boolean {
  const [x0, y0, x1, y1] = r.box; let side = 0, ends = 0;
  for (let y = y0; y < y1; y++) { if (wallAt(g, x0 - 1, y)) side++; if (wallAt(g, x1, y)) side++; }
  for (let x = x0; x < x1; x++) { if (wallAt(g, x, y0 - 1)) ends++; if (wallAt(g, x, y1)) ends++; }
  return side / (y1 - y0) >= ends / (x1 - x0);
}
function door(g: Ground, r: Region, out: Op[]): void {
  const [x0, y0, x1, y1] = r.box, up = upright(g, r), body = new Pen(), leaf = new Pen(), line = new Pen(), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, box = bounds(g, r.cells, 0.2);
  body.rect(x0, y0, x1 - x0, y1 - y0);
  if (up) leaf.rect(x0 + 0.06, my - 0.2, x1 - x0 - 0.12, 0.4); else leaf.rect(mx - 0.2, y0 + 0.06, 0.4, y1 - y0 - 0.12);
  if (up) { for (let x = x0 + 0.5; x < x1; x += 0.5) line.line(x, my - 0.2, x, my + 0.2); line.o(mx + 0.12, my, 0.05); } else { for (let y = y0 + 0.5; y < y1; y += 0.5) line.line(mx - 0.2, y, mx + 0.2, y); line.o(mx, my + 0.12, 0.05); }
  out.push({ box, pen: body, fill: INK, line: INK, w: 1 }, { box, pen: leaf, fill: PAPER, line: PAPER, w: 1 }, { box, pen: line, line: INK, w: 1.2 });
}
function doorway(g: Ground, r: Region, out: Op[]): void {
  const [x0, y0, x1, y1] = r.box, up = upright(g, r), jamb = new Pen(), sill = new Pen(), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, box = bounds(g, r.cells, 0.2);
  if (up) { for (const x of [x0, x1 - 0.14]) jamb.rect(x, my - 0.24, 0.14, 0.48); for (const d of [-0.12, 0.12]) sill.line(x0 + 0.18, my + d, x1 - 0.18, my + d); } else { for (const y of [y0, y1 - 0.14]) jamb.rect(mx - 0.24, y, 0.48, 0.14); for (const d of [-0.12, 0.12]) sill.line(mx + d, y0 + 0.18, mx + d, y1 - 0.18); }
  out.push({ box, pen: jamb, fill: INK }, { box, pen: sill, line: INK, w: 0.9, dash: [0.1, 0.09] });
}

/** Draws part of the sheet. The context is already moved so that square (0, 0) is at the origin; `k` is device pixels a square. */
export function drawSheet(g: G2, sh: Sheet, k: number, x0: number, y0: number, x1: number, y1: number): void {
  const u = weight(k);
  g.save(); g.scale(k, k); g.lineJoin = 'round';
  for (const o of sh.ops) {
    const b = o.box; if (b[2] <= x0 || b[3] <= y0 || b[0] >= x1 || b[1] >= y1) continue;
    const p = o.pen.path();
    if (o.fill) { g.fillStyle = o.fill; g.fill(p, 'evenodd'); }
    if (o.line) { g.strokeStyle = o.line; g.lineWidth = o.w === -1 ? 1 / k : ((o.w ?? 1) * u) / k; g.lineCap = o.cap ?? 'butt'; if (o.dash) g.setLineDash(o.dash); g.stroke(p); if (o.dash) g.setLineDash([]); }
  }
  g.restore();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const t of sh.notes) {
    if (t.x < x0 - 1 || t.x > x1 + 1 || t.y < y0 - 1 || t.y > y1 + 1) continue;
    const px = Math.max(9, Math.min(t.size * k, 11 + k * 0.22)); g.font = `700 ${px.toFixed(1)}px ${LABEL}`; const off = t.side && k >= 24 ? 0.22 * k : 0; haloText(g, t.text, t.x * k - off, t.y * k - off, Math.max(1.4, px * 0.13));
  }
}
