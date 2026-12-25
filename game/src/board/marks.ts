// The things that stand on the board, drawn from above in ink: trees, stones, masonry, furniture, and the ground marks of each Climate.
// A mark never says what a square does. The patterns do that, from the square's rules.
import type { Sq } from '../engine/types.ts';
import { noise, rnd, rnd1, seedOf } from './noise.ts';
import type { Pt } from './pen.ts';
import { Pen } from './pen.ts';
import type { Ground, Region } from './cells.ts';

const TAU = Math.PI * 2;

/** Pens that a mark may use, in the order in which they are laid down. */
export interface Inks {
  /** Shapes cut out of the pattern below in paper. */
  paper: Pen;
  /** Solid ink. */
  ink: Pen;
  /** Ordinary, bold, and fine lines. */
  line: Pen; bold: Pen; fine: Pen;
  /** Paper lines over ink. */
  cut: Pen;
}
export const inks = (): Inks => ({ paper: new Pen(), ink: new Pen(), line: new Pen(), bold: new Pen(), fine: new Pen(), cut: new Pen() });

export interface MarkCtx { g: Ground; r: Region; seed: number; /** Level of detail, 0 to 3. */ lod: number; set: ReadonlySet<Sq>; k: Inks }
type Mark = (c: MarkCtx) => void;

const X = (c: MarkCtx, s: Sq): number => s % c.g.w;
const Y = (c: MarkCtx, s: Sq): number => (s / c.g.w) | 0;
/** Squares of a region in a scattered order. */
const shuffled = (c: MarkCtx): Sq[] => [...c.r.cells].sort((a, b) => rnd(c.seed, a) - rnd(c.seed, b));
/** Distance from a point to the nearest square that is not in the region, up to 2. */
function room(c: MarkCtx, x: number, y: number): number {
  let best = 2;
  const i = Math.floor(x), j = Math.floor(y);
  for (let b = j - 2; b <= j + 2; b++) for (let a = i - 2; a <= i + 2; a++) {
    if (a < 0 || b < 0 || a >= c.g.w || b >= c.g.h || c.set.has(b * c.g.w + a)) continue;
    const dx = Math.max(a - x, 0, x - a - 1), dy = Math.max(b - y, 0, y - b - 1), d = Math.hypot(dx, dy);
    if (d < best) best = d;
  }
  return best;
}
/** Places discs in a region without overlap, largest first where there is room. */
function scatter(c: MarkCtx, rMin: number, rMax: number, density: number, over = 0.1): { x: number; y: number; r: number; i: number }[] {
  const out: { x: number; y: number; r: number; i: number }[] = [], want = Math.max(1, Math.round(c.r.cells.length * density));
  const order = shuffled(c);
  for (let pass = 0; pass < 3 && out.length < want; pass++) for (let n = 0; n < order.length && out.length < want; n++) {
    const s = order[n], x = X(c, s) + 0.5 + rnd1(c.seed, s, pass, 1) * 0.45, y = Y(c, s) + 0.5 + rnd1(c.seed, s, pass, 2) * 0.45;
    let r = Math.min(rMax, room(c, x, y) + over);
    for (const o of out) r = Math.min(r, Math.hypot(o.x - x, o.y - y) - o.r + 0.03);
    if (r >= rMin) out.push({ x, y, r: Math.min(r, rMin + (rMax - rMin) * (0.45 + 0.55 * rnd(c.seed, s, pass, 3))), i: out.length });
  }
  return out.sort((a, b) => a.y - b.y);
}

/* ---------------------------------------------------------------- growth */

/** A crown of leaves from above: lobes, a dark south-east side, and a few leaf ticks. */
function crown(c: MarkCtx, x: number, y: number, r: number, id: number, old = false): void {
  const { k, seed, lod } = c, n = Math.max(7, Math.round(r * 13)), t = rnd(seed, id, 1) * TAU;
  const f = (i: number): number => r * (i % 2 ? 0.86 + 0.06 * rnd1(seed, id, i, 7) : 1 + 0.07 * rnd1(seed, id, i, 8));
  k.paper.blob(x, y, n * 2, f, t); k.line.blob(x, y, n * 2, f, t);
  // Shadow: a crescent on the lower right.
  const arc: Pt[] = [];
  for (let i = 0; i <= 8; i++) { const a = -0.35 + (i / 8) * 2.1; arc.push([x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93]); }
  k.ink.brush(arc, r * (lod ? 0.2 : 0.16));
  if (lod < 1) return;
  // Leaf masses: short scallops that follow the rim on the dark side.
  const q = Math.round(r * (lod > 1 ? 15 : 9));
  for (let i = 0; i < q; i++) { const a = -0.7 + ((i + 0.5) / q) * 2.8, d = r * (0.72 - 0.16 * rnd(seed, id, i, 11)), w = 0.42 / Math.max(3, q * 0.28), p = (b: number, e: number): Pt => [x + Math.cos(b) * e, y + Math.sin(b) * e]; const s0 = p(a - w, d), c0 = p(a, d + r * 0.15), e0 = p(a + w, d); k.line.m(...s0).q(...c0, ...e0); }
  const m = Math.round((lod > 1 ? 11 : 6) * r * r) + 2;
  for (let i = 0; i < m; i++) {
    const a = rnd(seed, id, i, 3) * TAU, d = r * 0.5 * Math.sqrt(rnd(seed, id, i, 4)), px = x - r * 0.18 + Math.cos(a) * d, py = y - r * 0.18 + Math.sin(a) * d, l = 0.05 + 0.035 * rnd(seed, id, i, 5);
    k.fine.m(px - l, py).q(px, py + l * 1.5, px + l, py - l * 0.2);
  }
  if (old && lod > 0) { k.line.o(x, y, r * 0.16); k.fine.o(x, y, r * 0.08); }
}
const trees = (density: number, rMin = 0.3, rMax = 0.86, old = false): Mark => (c) => { for (const p of scatter(c, rMin, rMax, density)) crown(c, p.x, p.y, p.r, p.i, old); };

const palms: Mark = (c) => {
  for (const p of scatter(c, 0.36, 0.7, 0.3, 0.2)) {
    const n = 7, t = rnd(c.seed, p.i) * TAU; c.k.paper.o(p.x, p.y, p.r * 0.72);
    for (let i = 0; i < n; i++) {
      const a = t + (i / n) * TAU + rnd1(c.seed, p.i, i) * 0.2, b = a + 0.5, pt = (d: number, q: number): Pt => [p.x + Math.cos(q) * d, p.y + Math.sin(q) * d];
      c.k.ink.brush([pt(0.04, a), pt(p.r * 0.5, a + 0.1), pt(p.r * 0.8, a + 0.26), pt(p.r * 1.02, b)], p.r * 0.2, 0.3, 0);
      if (c.lod > 1) for (let j = 2; j < 6; j++) { const q = pt(p.r * j * 0.16, a + 0.02 * j * j * 0.5); c.k.cut.line(q[0], q[1], q[0] + Math.cos(a + 1.1) * 0.06, q[1] + Math.sin(a + 1.1) * 0.06); }
    }
    c.k.paper.o(p.x, p.y, 0.05); c.k.line.o(p.x, p.y, 0.06);
  }
};
const mangroves: Mark = (c) => {
  for (const p of scatter(c, 0.3, 0.72, 0.36, 0.05)) {
    const n = 6 + Math.round(p.r * 4);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rnd1(c.seed, p.i, i) * 0.3, e = p.r * (1.18 + 0.2 * rnd(c.seed, p.i, i, 2)); c.k.bold.m(p.x + Math.cos(a) * p.r * 0.7, p.y + Math.sin(a) * p.r * 0.7).q(p.x + Math.cos(a + 0.2) * p.r, p.y + Math.sin(a + 0.2) * p.r, p.x + Math.cos(a - 0.05) * e, p.y + Math.sin(a - 0.05) * e); }
    crown(c, p.x, p.y, p.r * 0.84, p.i);
  }
};
/** Low growth: a tangle of short curved strokes. */
const bush = (density: number, thorn = false): Mark => (c) => {
  for (const p of scatter(c, 0.2, 0.4, density, 0.02)) {
    const n = c.lod > 1 ? 9 : 6; c.k.paper.o(p.x, p.y, p.r * 0.7);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.06 + 0.88 * ((i + 0.5) / n)) + rnd1(c.seed, p.i, i) * 0.12, l = p.r * (0.75 + 0.4 * rnd(c.seed, p.i, i, 2)), bx = p.x + (i / n - 0.45) * p.r * 0.5, by = p.y + p.r * 0.55;
      const tx = bx + Math.cos(a) * l * 1.3, ty = by + Math.sin(a) * l * 1.3;
      c.k.ink.brush([[bx, by], [bx + Math.cos(a) * l * 0.7 + 0.02, by + Math.sin(a) * l * 0.85], [tx, ty]], 0.075, 0.6, 0);
      if (thorn && c.lod) { c.k.line.line(tx, ty, tx + 0.07, ty - 0.04); }
    }
    if (c.lod > 1) for (let i = 0; i < 4; i++) c.k.ink.o(p.x + rnd1(c.seed, p.i, i, 8) * p.r * 0.7, p.y + rnd1(c.seed, p.i, i, 9) * p.r * 0.5, 0.022);
  }
};
/** Reeds: upright stems, some with heads. */
const reeds = (razor = false): Mark => (c) => {
  for (const s of c.r.cells) {
    const n = c.lod > 1 ? 6 : c.lod ? 4 : 3, x = X(c, s), y = Y(c, s);
    for (let i = 0; i < n; i++) {
      const px = x + (i + 0.5) / n + rnd1(c.seed, s, i) * 0.07, by = y + 0.62 + 0.3 * rnd(c.seed, s, i, 2), h = 0.36 + 0.26 * rnd(c.seed, s, i, 3), lean = rnd1(c.seed, s, i, 4) * 0.12;
      if (razor) c.k.ink.poly([[px - 0.03, by], [px + lean, by - h], [px + 0.045, by]]);
      else { c.k.line.m(px, by).q(px, by - h * 0.6, px + lean, by - h); if (rnd(c.seed, s, i, 5) < 0.45) c.k.ink.e(px + lean, by - h, 0.028, 0.085, lean); }
    }
    if (c.lod) c.k.fine.line(x + 0.12, y + 0.95, x + 0.5, y + 0.97);
  }
};
const vines: Mark = (c) => {
  for (const s of c.r.cells) {
    const x = X(c, s), y = Y(c, s), a = rnd(c.seed, s) * 0.5;
    c.k.bold.m(x, y + 0.3 + a * 0.4).q(x + 0.3, y + a, x + 0.52, y + 0.5).q(x + 0.7, y + 0.95 - a, x + 1, y + 0.55);
    for (let i = 0; i < 4; i++) { const t = (i + 0.5) / 4, px = x + t, py = y + 0.5 + Math.sin(t * TAU) * (0.24 - a * 0.3), q = i % 2 ? 1 : -1; c.k.ink.poly([[px - 0.04, py], [px + 0.02, py + q * 0.17], [px + 0.05, py]]); }
  }
};
const bigTree: Mark = (c) => {
  // The whole trunk is Blocking: a solid mass with its rings cut in paper.
  const [x0, y0, x1, y1] = c.r.box, x = (x0 + x1) / 2, y = (y0 + y1) / 2, r = Math.min(x1 - x0, y1 - y0) / 2;
  for (let i = 1; i <= 3 + c.lod; i++) c.k.cut.blob(x, y, 12, (j) => r * 0.88 * (i / (4 + c.lod)) * (1 + 0.1 * rnd1(c.seed, i, j)), i);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.2; c.k.cut.line(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86); }
};

/* ----------------------------------------------------------------- stone */

/** A stone: an uneven block with a lit top and a dark lower right side. */
function stone(c: MarkCtx, x: number, y: number, r: number, id: number, sx = 1, sy = 0.9): void {
  const n = 7 + Math.floor(rnd(c.seed, id, 90) * 3), t = rnd(c.seed, id, 91) * TAU, p: Pt[] = [];
  for (let i = 0; i < n; i++) { const a = t + ((i + rnd1(c.seed, id, i) * 0.2) / n) * TAU, q = r * (0.86 + 0.16 * rnd(c.seed, id, i, 1)); p.push([x + Math.cos(a) * q * sx, y + Math.sin(a) * q * sy]); }
  c.k.paper.poly(p); c.k.line.poly(p);
  if (!c.lod) { c.k.ink.brush([1.9, 1.2, 0.5, -0.2].map((a): Pt => [x + Math.cos(a) * r * 0.8 * sx, y + Math.sin(a) * r * 0.8 * sy]), r * 0.34); return; }
  // An inner edge splits the lit top from the shaded sides, which are hatched toward the outline.
  const inner = (a: number): Pt => { const q = r * (0.5 + 0.1 * noise(c.seed + id, a * 1.7, 3)); return [x - r * 0.14 * sx + Math.cos(a) * q * sx, y - r * 0.16 * sy + Math.sin(a) * q * sy]; };
  const outer = (a: number): Pt => { for (let i = 0; i < n; i++) { const u = p[i], v = p[(i + 1) % n], dx = Math.cos(a) * sx, dy = Math.sin(a) * sy, ex = v[0] - u[0], ey = v[1] - u[1], d = dx * ey - dy * ex; if (Math.abs(d) < 1e-9) continue; const k = ((u[0] - x) * ey - (u[1] - y) * ex) / d, w = ((u[0] - x) * dy - (u[1] - y) * dx) / d; if (k > 0 && w >= 0 && w <= 1) return [x + dx * k, y + dy * k]; } return [x + Math.cos(a) * r * sx, y + Math.sin(a) * r * sy]; };
  const m = Math.max(5, Math.round(r * (sx + sy) * (c.lod > 1 ? 15 : 9)));
  for (let i = 0; i < m; i++) { const a = -0.75 + ((i + 0.5) / m) * 3, u = outer(a), v = inner(a), d = 0.55 + 0.45 * rnd(c.seed, id, i, 4); c.k.line.line(u[0], u[1], u[0] + (v[0] - u[0]) * d, u[1] + (v[1] - u[1]) * d); }
  if (r > 0.24) { const q: Pt[] = []; for (let i = 0; i <= 5; i++) q.push(inner(-0.9 + (i / 5) * 3.2)); c.k.fine.poly(q, false); const e = inner(-0.9), f = outer(-1.2), h = inner(2.3), j = outer(2.6); c.k.fine.line(e[0], e[1], f[0], f[1]); c.k.fine.line(h[0], h[1], j[0], j[1]); }
}
/** One big stone that fills its piece of terrain. */
const boulder: Mark = (c) => {
  const [x0, y0, x1, y1] = c.r.box, w = x1 - x0, h = y1 - y0, m = Math.min(w, h);
  if (c.r.cells.length !== w * h || m > 3 || Math.max(w, h) > 2 * m) { for (const p of scatter(c, 0.3, 0.8, 0.5, -0.04)) stone(c, p.x, p.y, p.r, p.i); return; }
  stone(c, x0 + w / 2, y0 + h / 2, m * 0.47, 0, w / m, h / m);
};
const outcrop: Mark = (c) => { for (const p of scatter(c, 0.18, 0.55, 0.62, 0)) stone(c, p.x, p.y, p.r, p.i); };
const rubble = (ice = false): Mark => (c) => {
  for (const s of c.r.cells) for (let i = 0; i < 4; i++) {
    if (rnd(c.seed, s, i, 9) < 0.42) continue;
    const x = X(c, s) + 0.26 + (i & 1) * 0.48 + rnd1(c.seed, s, i, 1) * 0.06, y = Y(c, s) + 0.26 + (i >> 1) * 0.48 + rnd1(c.seed, s, i, 2) * 0.06, r = 0.12 + 0.08 * rnd(c.seed, s, i, 3), a = rnd(c.seed, s, i) * TAU;
    if (ice) { const p: Pt[] = [[x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r * 1.6], [x + Math.cos(a + 1.7) * r * 0.9, y + Math.sin(a + 1.7) * r * 0.9], [x - Math.cos(a) * r * 1.1, y - Math.sin(a) * r * 1.1], [x + Math.cos(a - 1.7) * r * 0.9, y + Math.sin(a - 1.7) * r * 0.9]]; c.k.paper.poly(p); c.k.line.poly(p); c.k.fine.line(p[2][0], p[2][1], p[0][0], p[0][1]); } else {
      const n = 5, p: Pt[] = Array.from({ length: n }, (_, j): Pt => { const b = a + ((j + rnd1(c.seed, s, i, j + 5) * 0.25) / n) * TAU, q = r * (0.9 + 0.3 * rnd(c.seed, s, i, j + 20)); return [x + Math.cos(b) * q, y + Math.sin(b) * q]; });
      c.k.paper.poly(p); c.k.line.poly(p);
      if (c.lod) { const low = [...p].sort((u, v) => v[0] + v[1] - u[0] - u[1]).slice(0, 2); c.k.bold.line(low[0][0], low[0][1], low[1][0], low[1][1]); }
    }
  }
};
const spikes: Mark = (c) => {
  for (const p of scatter(c, 0.2, 0.42, 1.1, 0.02)) {
    const h = p.r * 1.5; c.k.paper.poly([[p.x - p.r * 0.8, p.y + p.r * 0.7], [p.x - 0.02, p.y - h], [p.x + p.r * 0.8, p.y + p.r * 0.7]]);
    c.k.line.m(p.x - p.r * 0.8, p.y + p.r * 0.7).q(p.x - p.r * 0.2, p.y - h * 0.2, p.x, p.y - h).q(p.x + p.r * 0.2, p.y - h * 0.2, p.x + p.r * 0.8, p.y + p.r * 0.7).q(p.x, p.y + p.r, p.x - p.r * 0.8, p.y + p.r * 0.7);
    c.k.ink.poly([[p.x + p.r * 0.12, p.y + p.r * 0.72], [p.x, p.y - h], [p.x + p.r * 0.78, p.y + p.r * 0.7]]);
  }
};
const dunes: Mark = (c) => {
  for (const s of c.r.cells) for (let i = 0; i < (c.lod ? 2 : 1); i++) { const x = X(c, s), y = Y(c, s) + (i + 0.5) / 2; c.k.line.m(x + 0.05, y + 0.1).q(x + 0.35, y - 0.24, x + 0.62, y).q(x + 0.78, y + 0.14, x + 0.98, y + 0.08); if (c.lod) c.k.fine.line(x + 0.5, y - 0.07, x + 0.7, y + 0.13); }
};

/* ------------------------------------------------------- masonry and wood */

/** Solid walls: courses of stone cut in paper along the squares. */
const masonry: Mark = (c) => {
  if (!c.lod) return;
  for (const s of c.r.cells) {
    const x = X(c, s), y = Y(c, s), q = (y * 2) & 1, a = 0.1;
    if (c.set.has(s + c.g.w)) c.k.cut.line(x + a, y + 1, x + 1 - a, y + 1);
    c.k.cut.line(x + a, y + 0.5, x + 1 - a, y + 0.5);
    c.k.cut.line(x + 0.35 + 0.3 * rnd(c.seed, s, q), y + 0.08, x + 0.35 + 0.3 * rnd(c.seed, s, q), y + 0.42); c.k.cut.line(x + 0.2 + 0.3 * rnd(c.seed, s, q, 3), y + 0.58, x + 0.2 + 0.3 * rnd(c.seed, s, q, 3), y + 0.92);
  }
};
/** Natural rock: paper strokes that run in from the edge like a woodcut cliff, and thin into solid black. */
const rock = (ice = false): Mark => (c) => {
  const w = c.g.w, out = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < c.g.h && !c.set.has(y * w + x), n = [4, 5, 7, 9][c.lod];
  for (const s of c.r.cells) {
    const x = X(c, s), y = Y(c, s);
    // Deep inside, long strokes cut through the black, so that a mountain of it does not lie on the page like a hole.
    let deep = true; for (let j = -1; j <= 1 && deep; j++) for (let i = -1; i <= 1; i++) if (out(x + i, y + j)) { deep = false; break; }
    if (deep) for (let i = 0; i < 3; i++) { const k = x + y + (i + 0.5) / 1.5, id = Math.round(k * 1.5), run = Math.floor((x - y + rnd(c.seed, id) * 9) / 4); if (rnd(c.seed, id, run) < 0.42) continue; const o = rnd1(c.seed, id, 3) * 0.1, a = Math.max(x, k - y - 1), b = Math.min(x + 1, k - y); if (b - a > 0.05) c.k.cut.line(a, k - a + o, b, k - b + o); }
    for (const [ax, ay] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      if (!out(x + ax, y + ay)) continue;
      // Where two sides are open the strokes grow short toward the corner, so that they never cross.
      const tx = Math.abs(ay), ty = Math.abs(ax), before = out(x - tx, y - ty), after = out(x + tx, y + ty);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5 + rnd1(c.seed, s, ax * 3 + ay, i) * 0.25) / n, cap = Math.min(before ? t : 1, after ? 1 - t : 1, 0.62) - 0.12, l = Math.min(cap, (i & 1 ? 0.16 : 0.32) + (ice ? 0.3 : 0.2) * rnd(c.seed, s, ax * 3 + ay, i + 9)); if (l < 0.05) continue;
        const e = 0.13, ex = ax ? x + (ax > 0 ? 1 - e : e) : x + t, ey = ay ? y + (ay > 0 ? 1 - e : e) : y + t, k = rnd1(c.seed, s, ax * 3 + ay, i + 20) * 0.05;
        c.k.cut.line(ex, ey, ex - ax * l + tx * k, ey - ay * l + ty * k);
      }
    }
  }
};
/** One shape in the middle of a piece of terrain, turned to fit it. */
const centre = (f: (c: MarkCtx, x: number, y: number, w: number, h: number) => void): Mark => (c) => { const [x0, y0, x1, y1] = c.r.box; f(c, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0); };
const each = (f: (c: MarkCtx, x: number, y: number, s: Sq) => void): Mark => (c) => { for (const s of c.r.cells) f(c, X(c, s) + 0.5, Y(c, s) + 0.5, s); };

const column = (broken: boolean, solid = false): Mark => centre((c, x, y, w, h) => {
  const drum = (x: number, y: number, r: number, cut: boolean): void => {
    if (solid) { c.k.cut.o(x, y, r); c.k.cut.o(x, y, r * 0.55); return; }
    c.k.paper.o(x, y, r); c.k.bold.o(x, y, r); c.k.line.o(x, y, r * 0.7);
    if (c.lod) for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; c.k.fine.line(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72, x + Math.cos(a) * r * 0.96, y + Math.sin(a) * r * 0.96); }
    if (cut) c.k.bold.m(x - r * 0.6, y - r * 0.25).l(x - r * 0.1, y + r * 0.1).l(x + r * 0.1, y - r * 0.2).l(x + r * 0.62, y + r * 0.2);
  };
  const m = Math.min(w, h), n = Math.round(Math.max(w, h) / m), dx = w > h ? m : 0, dy = h > w ? m : 0;
  for (let i = 0; i < n; i++) drum(x + dx * (i - (n - 1) / 2) + rnd1(c.seed, i) * (n > 1 ? 0.06 : 0), y + dy * (i - (n - 1) / 2), m * (i ? 0.3 : 0.38), broken && i % 2 === 0);
});
const fallen: Mark = centre((c, x, y, w, h) => {
  const across = w >= h, L = (across ? w : h) / 2 - 0.1, T = (across ? h : w) * 0.32, p = (a: number, b: number): Pt => (across ? [x + a, y + b] : [x + b, y + a]);
  const box: Pt[] = [p(-L, -T), p(L, -T), p(L, T), p(-L, T)]; c.k.paper.poly(box); c.k.bold.poly(box);
  for (let i = -1; i <= 1; i++) { const a = p(-L, i * T * 0.45), b = p(L, i * T * 0.45); c.k.fine.line(a[0], a[1], b[0], b[1]); }
  for (let i = 1; i < L * 2; i++) { const o = -L + i + rnd1(c.seed, i) * 0.12, a = p(o, -T), m = p(o + 0.08, 0), b = p(o - 0.03, T); c.k.line.m(...a).l(...m).l(...b); }
});
const slab = (draw: (c: MarkCtx, x: number, y: number, w: number, h: number) => void, inset = 0.12): Mark => centre((c, x, y, w, h) => {
  const a = w / 2 - inset, b = h / 2 - inset; c.k.paper.rect(x - a, y - b, a * 2, b * 2); c.k.bold.rect(x - a, y - b, a * 2, b * 2); draw(c, x, y, a, b);
});
const coffin: Mark = slab((c, x, y, a, b) => {
  const up = b >= a, L = (up ? b : a) * 0.78, T = (up ? a : b) * 0.6, p = (l: number, t: number): Pt => (up ? [x + t, y + l] : [x + l, y + t]);
  c.k.line.poly([p(-L, -T * 0.6), p(-L * 0.5, -T), p(L, -T * 0.55), p(L, T * 0.55), p(-L * 0.5, T), p(-L, T * 0.6)]);
  if (c.lod) { const q = p(-L * 0.72, 0), e = p(L * 0.7, 0), m = p(-L * 0.35, -T * 0.6), n = p(-L * 0.35, T * 0.6); c.k.line.line(q[0], q[1], e[0], e[1]); c.k.line.line(m[0], m[1], n[0], n[1]); }
}, 0.1);
const altar: Mark = slab((c, x, y, a, b) => { c.k.line.rect(x - a * 0.72, y - b * 0.72, a * 1.44, b * 1.44); if (c.lod) { c.k.line.o(x, y, Math.min(a, b) * 0.3); for (let i = 0; i < 8; i++) { const t = (i / 8) * TAU, r = Math.min(a, b); c.k.fine.line(x + Math.cos(t) * r * 0.36, y + Math.sin(t) * r * 0.36, x + Math.cos(t) * r * 0.6, y + Math.sin(t) * r * 0.6); } } });
const plinth = (fig: boolean): Mark => slab((c, x, y, a, b) => {
  const r = Math.min(a, b); c.k.line.rect(x - a * 0.76, y - b * 0.76, a * 1.52, b * 1.52);
  if (!fig) { c.k.line.poly([[x, y - r * 0.5], [x + r * 0.5, y], [x, y + r * 0.5], [x - r * 0.5, y]]); return; }
  // A cloaked figure from above: shoulders, hood, and a hand on a sword.
  c.k.paper.e(x, y, r * 0.62, r * 0.4, 0.2); c.k.bold.e(x, y, r * 0.62, r * 0.4, 0.2); c.k.ink.o(x, y - r * 0.03, r * 0.22); c.k.bold.line(x + r * 0.46, y + r * 0.62, x + r * 0.62, y - r * 0.5); c.k.line.line(x + r * 0.42, y - r * 0.26, x + r * 0.74, y - r * 0.2);
  if (c.lod) for (let i = 0; i < 5; i++) c.k.fine.line(x - r * 0.4 + i * r * 0.2, y + r * 0.12, x - r * 0.46 + i * r * 0.23, y + r * 0.33);
});
/** Low walls and barricades: a run of coping stones. */
const coping: Mark = slab((c, x, y, a, b) => { const up = b > a, L = up ? b : a, T = up ? a : b, n = Math.max(2, Math.round(L * 3)); for (let i = 1; i < n; i++) { const t = -L + (2 * L * (i + rnd1(c.seed, i) * 0.16)) / n; if (up) c.k.line.line(x - T, y + t, x + T, y + t); else c.k.line.line(x + t, y - T, x + t, y + T); } if (up) c.k.fine.line(x + T * 0.45, y - L, x + T * 0.45, y + L); else c.k.fine.line(x - L, y + T * 0.45, x + L, y + T * 0.45); }, 0.14);
const planks = (legs: boolean): Mark => slab((c, x, y, a, b) => {
  const up = b > a, n = Math.max(2, Math.round((up ? a : b) * 5));
  for (let i = 1; i < n; i++) { const t = -1 + (2 * i) / n; if (up) c.k.fine.line(x + a * t, y - b, x + a * t, y + b); else c.k.fine.line(x - a, y + b * t, x + a, y + b * t); }
  if (legs && c.lod) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.k.ink.o(x + a * 0.84 * i, y + b * 0.8 * j, 0.045);
});
const crate: Mark = each((c, x, y) => { c.k.paper.rect(x - 0.36, y - 0.36, 0.72, 0.72); c.k.bold.rect(x - 0.36, y - 0.36, 0.72, 0.72); c.k.line.line(x - 0.36, y - 0.36, x + 0.36, y + 0.36); c.k.line.line(x + 0.36, y - 0.36, x - 0.36, y + 0.36); });
const cart: Mark = slab((c, x, y, a, b) => { const up = b > a; for (const i of [-1, 1]) for (const j of [-0.55, 0.55]) { if (up) c.k.ink.rect(x + i * a - 0.05, y + j * b - 0.17, 0.1, 0.34); else c.k.ink.rect(x + j * a - 0.17, y + i * b - 0.05, 0.34, 0.1); } for (let i = -1; i <= 1; i++) if (up) c.k.fine.line(x + i * a * 0.5, y - b, x + i * a * 0.5, y + b); else c.k.fine.line(x - a, y + i * b * 0.5, x + a, y + i * b * 0.5); }, 0.16);
/** Machinery: wheels on a shaft that runs from square to square. */
const gears: Mark = (c) => {
  const w = c.g.w, taken = new Set<Sq>(), wheel = (gx: number, gy: number, r: number, id: number): void => {
    const n = Math.max(9, Math.round(r * 20)), p: Pt[] = [], t = rnd(c.seed, id) * TAU, d = Math.min(0.1, r * 0.2);
    for (let i = 0; i < n * 4; i++) { const a = t + (i / (n * 4)) * TAU, e = i % 4 < 2 ? r : r - d; p.push([gx + Math.cos(a) * e, gy + Math.sin(a) * e]); }
    c.k.paper.poly(p); c.k.line.poly(p); c.k.line.o(gx, gy, r * 0.6); c.k.ink.o(gx, gy, r * 0.18);
    if (c.lod && r > 0.3) for (let i = 0; i < 5; i++) { const a = t + (i / 5) * TAU; c.k.line.line(gx + Math.cos(a) * r * 0.18, gy + Math.sin(a) * r * 0.18, gx + Math.cos(a) * r * 0.6, gy + Math.sin(a) * r * 0.6); }
  };
  for (const s of c.r.cells) { const x = X(c, s) + 0.5, y = Y(c, s) + 0.5; if (c.set.has(s + 1) && s % w < w - 1) { c.k.paper.rect(x, y - 0.09, 1, 0.18); c.k.line.line(x, y - 0.09, x + 1, y - 0.09); c.k.line.line(x, y + 0.09, x + 1, y + 0.09); } if (c.set.has(s + w)) { c.k.paper.rect(x - 0.09, y, 0.18, 1); c.k.line.line(x - 0.09, y, x - 0.09, y + 1); c.k.line.line(x + 0.09, y, x + 0.09, y + 1); } }
  for (const s of c.r.cells) {
    if (taken.has(s)) continue; const x = X(c, s), y = Y(c, s), four = [s, s + 1, s + w, s + w + 1];
    if (x < w - 1 && four.every((q) => c.set.has(q) && !taken.has(q))) { for (const q of four) taken.add(q); wheel(x + 1, y + 1, 0.86, s); } else if ((x + y) % 2 === 0 || c.r.cells.length < 3) { taken.add(s); wheel(x + 0.5, y + 0.5, 0.4, s); }
  }
};
const beams: Mark = centre((c, x, y, w, h) => { const up = h >= w, a = up ? w * 0.26 : w / 2 - 0.06, b = up ? h / 2 - 0.06 : h * 0.26; c.k.paper.rect(x - a, y - b, a * 2, b * 2); c.k.bold.rect(x - a, y - b, a * 2, b * 2); if (up) { c.k.fine.line(x - a * 0.3, y - b, x - a * 0.2, y + b); c.k.line.m(x - a, y).l(x, y - 0.1).l(x + a * 0.2, y + 0.08).l(x + a, y - 0.02); } else { c.k.fine.line(x - a, y - b * 0.3, x + a, y - b * 0.2); c.k.line.m(x, y - b).l(x - 0.1, y).l(x + 0.08, y + b * 0.2).l(x, y + b); } });
/** Stakes, fences, screens: a run of posts. */
const posts = (woven: boolean): Mark => (c) => {
  for (const s of c.r.cells) {
    const x = X(c, s), y = Y(c, s), across = c.set.has(s + 1) || c.set.has(s - 1) || !(c.set.has(s + c.g.w) || c.set.has(s - c.g.w));
    if (woven) c.k.paper.rect(x + (across ? 0 : 0.3), y + (across ? 0.3 : 0), across ? 1 : 0.4, across ? 0.4 : 1);
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      if (woven) { if (across) { c.k.line.line(x + t - 0.12, y + 0.3, x + t + 0.12, y + 0.7); c.k.line.line(x + t + 0.12, y + 0.3, x + t - 0.12, y + 0.7); } else { c.k.line.line(x + 0.3, y + t - 0.12, x + 0.7, y + t + 0.12); c.k.line.line(x + 0.3, y + t + 0.12, x + 0.7, y + t - 0.12); } } else { const px = across ? x + t : x + 0.5 + rnd1(c.seed, s, i) * 0.1, py = across ? y + 0.6 + rnd1(c.seed, s, i) * 0.1 : y + t + 0.15; c.k.paper.poly([[px - 0.07, py], [px, py - 0.42], [px + 0.07, py]]); c.k.line.poly([[px - 0.07, py], [px + rnd1(c.seed, s, i, 2) * 0.06, py - 0.42], [px + 0.07, py]]); }
    }
    if (woven) { if (across) { c.k.bold.line(x, y + 0.3, x + 1, y + 0.3); c.k.bold.line(x, y + 0.7, x + 1, y + 0.7); } else { c.k.bold.line(x + 0.3, y, x + 0.3, y + 1); c.k.bold.line(x + 0.7, y, x + 0.7, y + 1); } }
  }
};
const shelves: Mark = (c) => { const [x0, y0, x1, y1] = c.r.box, across = x1 - x0 >= y1 - y0; for (const s of c.r.cells) { const x = X(c, s), y = Y(c, s); for (let i = 0; i < 5; i++) { const t = 0.12 + i * 0.19, l = 0.16 + 0.12 * rnd(c.seed, s, i); if (across) { c.k.cut.line(x + t, y + 0.5 - l, x + t, y + 0.5 + l); } else c.k.cut.line(x + 0.5 - l, y + t, x + 0.5 + l, y + t); } } };
const hut: Mark = centre((c, x, y, w, h) => { const a = w / 2 - 0.12, b = h / 2 - 0.12, up = h > w, rx = up ? 0 : a - b, ry = up ? b - a : 0; c.k.cut.line(x - rx, y - ry, x + rx || x + 0.01, y + ry); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.k.cut.line(x + i * a, y + j * b, x + (up ? 0 : i * rx), y + (up ? j * ry : 0)); if (c.lod) { const n = Math.round(Math.max(w, h) * 4); for (let i = 1; i < n; i++) { const t = -1 + (2 * i) / n; if (up) { c.k.cut.line(x - a, y + b * t, x - a * 0.4, y + b * t * 0.8); c.k.cut.line(x + a, y + b * t, x + a * 0.4, y + b * t * 0.8); } else { c.k.cut.line(x + a * t, y - b, x + a * t * 0.8, y - b * 0.4); c.k.cut.line(x + a * t, y + b, x + a * t * 0.8, y + b * 0.4); } } } });
const mound: Mark = centre((c, x, y, w, h) => { const n = Math.round((w + h) * 3); c.k.paper.e(x, y, w * 0.36, h * 0.36); c.k.line.e(x, y, w * 0.36, h * 0.36); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, q = 0.5 + 0.18 * rnd(c.seed, i); c.k.line.line(x + Math.cos(a) * w * 0.36, y + Math.sin(a) * h * 0.36, x + Math.cos(a) * w * 0.36 * q, y + Math.sin(a) * h * 0.36 * q); } });
/** A standing stone or glyph stone: one carved sign. */
const sign = (solid: boolean): Mark => centre((c, x, y, w, h) => {
  const r = Math.min(w, h) * 0.36, k = solid ? c.k.cut : c.k.bold, v = Math.floor(rnd(c.seed, 1) * 3);
  if (!solid) { c.k.paper.o(x, y, r * 1.12); c.k.bold.o(x, y, r * 1.12); } else c.k.cut.o(x, y, r * 1.08);
  k.line(x, y - r * 0.7, x, y + r * 0.7); if (v === 0) { k.line(x, y - r * 0.7, x + r * 0.45, y - r * 0.25); k.line(x, y - r * 0.05, x - r * 0.45, y + r * 0.35); } else if (v === 1) { k.line(x - r * 0.45, y - r * 0.3, x + r * 0.45, y + r * 0.3); } else { k.line(x - r * 0.42, y - r * 0.5, x, y - r * 0.05); k.line(x + r * 0.42, y - r * 0.5, x, y - r * 0.05); }
});

/* ----------------------------------------------------------------- floors */

const flags = (even: boolean): Mark => (c) => {
  if (!c.lod) return;
  for (const s of c.r.cells) {
    const x = X(c, s), y = Y(c, s);
    if (even) { if (rnd(c.seed, s) < 0.72) c.k.fine.line(x + 0.06, y + 1, x + 0.94, y + 1); if (rnd(c.seed, s, 1) < 0.72) c.k.fine.line(x + 1, y + 0.06, x + 1, y + 0.94); } else if ((x + y) & 1) c.k.fine.line(x + 0.5, y + 0.05, x + 0.5, y + 0.95); else c.k.fine.line(x + 0.05, y + 0.5, x + 0.95, y + 0.5);
    if (rnd(c.seed, s, 2) < 0.09) c.k.fine.m(x + 0.2, y + 0.15).l(x + 0.38, y + 0.4).l(x + 0.34, y + 0.6).l(x + 0.62, y + 0.86);
  }
};
/** Two wheel ruts that follow the way from end to end in long, easy curves, and break now and then. */
const ruts: Mark = (c) => {
  const [x0, y0, x1, y1] = c.r.box, up = y1 - y0 >= x1 - x0, rows = new Map<number, [number, number]>();
  for (const s of c.r.cells) { const [a, b] = up ? [Y(c, s), X(c, s)] : [X(c, s), Y(c, s)], r = rows.get(a); if (r) { r[0] = Math.min(r[0], b); r[1] = Math.max(r[1], b + 1); } else rows.set(a, [b, b + 1]); }
  const at = [...rows].sort((p, q) => p[0] - q[0]).map(([a, [l, h]]): [a: number, mid: number, wide: number] => [a + 0.5, (l + h) / 2, h - l]);
  const gap = Math.min(0.55, Math.min(...at.map((p) => p[2])) * 0.24);
  // The middle of the way, averaged over a few rows, so that the wheels turn sooner than the squares do.
  const mid = (i: number): number => { let n = 0, sum = 0; for (let j = i - 2; j <= i + 2; j++) { const p = at[Math.max(0, Math.min(at.length - 1, j))], w = 3 - Math.abs(j - i); n += w; sum += p[1] * w; } return sum / n; };
  for (const side of [-1, 1]) {
    let run: Pt[] = [];
    const end = (): void => { if (run.length > 1) c.k.fine.smooth(run, false); run = []; };
    for (let i = 0; i < at.length; i++) {
      if (i && at[i][0] !== at[i - 1][0] + 1) end();
      const v = mid(i) + side * gap + rnd1(c.seed, i, side + 2) * 0.03, p: Pt = up ? [v, at[i][0]] : [at[i][0], v];
      run.push(p);
      if (run.length > 3 && rnd(c.seed, i, side + 5) < 0.22) end();
    }
    end();
  }
  for (const s of c.r.cells) if (rnd(c.seed, s, 1) < 0.16) c.k.ink.o(X(c, s) + 0.2 + 0.6 * rnd(c.seed, s, 2), Y(c, s) + 0.2 + 0.6 * rnd(c.seed, s, 3), 0.02);
};
const boards: Mark = (c) => { const [x0, y0, x1, y1] = c.r.box, along = x1 - x0 >= y1 - y0; for (const s of c.r.cells) { const x = X(c, s), y = Y(c, s), n = c.lod ? 4 : 2; for (let i = 0; i < n; i++) { const t = i / n; if (along) c.k.line.line(x + t, y + 0.06, x + t, y + 0.94); else c.k.line.line(x + 0.06, y + t, x + 0.94, y + t); if (c.lod > 1) c.k.ink.o(along ? x + t + 0.12 : x + 0.12, along ? y + 0.12 : y + t + 0.12, 0.018); } } };
const web: Mark = (c) => {
  const [x0, y0, x1, y1] = c.r.box, x = (x0 + x1) / 2, y = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, n = 9, m = Math.max(3, Math.round(Math.min(rx, ry) * 2.4));
  const a = (i: number): number => (i / n) * TAU + rnd1(c.seed, i % n) * 0.12;
  for (let i = 0; i < n; i++) { c.k.line.line(x, y, x + Math.cos(a(i)) * rx * 0.97, y + Math.sin(a(i)) * ry * 0.97); for (let j = 1; j <= m; j++) { const r = (j / (m + 0.15)) * (0.93 + 0.06 * rnd(c.seed, j)), p = a(i), q = i === n - 1 ? a(0) + TAU : a(i + 1), b = (p + q) / 2; c.k.fine.m(x + Math.cos(p) * rx * r, y + Math.sin(p) * ry * r).q(x + Math.cos(b) * rx * r * 0.82, y + Math.sin(b) * ry * r * 0.82, x + Math.cos(q) * rx * r, y + Math.sin(q) * ry * r); } }
};
const cracks = (density: number): Mark => (c) => {
  for (const s of c.r.cells) {
    if (rnd(c.seed, s, 5) > density) continue;
    const x = X(c, s) + 0.5, y = Y(c, s) + 0.5, t = rnd(c.seed, s, 1) * TAU, p: Pt[] = [[x, y]]; let a = t, px = x, py = y;
    for (let i = 0; i < 4; i++) { a += rnd1(c.seed, s, i, 7) * 0.7; px += Math.cos(a) * 0.2; py += Math.sin(a) * 0.2; if (!c.set.has(Math.floor(py) * c.g.w + Math.floor(px))) break; p.push([px, py]); }
    c.k.line.poly(p, false); const q = p[1] ?? p[0]; if (c.lod) c.k.fine.line(q[0], q[1], q[0] + Math.cos(t + 1.3) * 0.2, q[1] + Math.sin(t + 1.3) * 0.2);
    c.k.fine.line(x, y, x - Math.cos(t + 0.5) * 0.24, y - Math.sin(t + 0.5) * 0.24); if (c.lod) c.k.fine.line(x, y, x - Math.cos(t - 0.8) * 0.17, y - Math.sin(t - 0.8) * 0.17);
  }
};
const rings: Mark = centre((c, x, y, w, h) => { const r = Math.min(w, h) / 2 - 0.08; c.k.bold.o(x, y, r); c.k.line.o(x, y, r * 0.84); const n = 5, p: Pt[] = []; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + ((i * 2) / n) * TAU; p.push([x + Math.cos(a) * r * 0.84, y + Math.sin(a) * r * 0.84]); } c.k.line.poly(p); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; c.k.fine.line(x + Math.cos(a) * r * 0.87, y + Math.sin(a) * r * 0.87, x + Math.cos(a) * r * 0.97, y + Math.sin(a) * r * 0.97); } });
const ripples: Mark = (c) => { for (const s of c.r.cells) if (rnd(c.seed, s) < 0.55) { const x = X(c, s), y = Y(c, s) + 0.25 + 0.5 * rnd(c.seed, s, 1); c.k.fine.m(x, y).q(x + 0.25, y - 0.13, x + 0.5, y).q(x + 0.75, y + 0.13, x + 1, y); } };
/** Shifting sand: broken strokes that wind toward the middle. */
const swirl: Mark = centre((c, x, y, w, h) => {
  const R = Math.min(w, h) / 2; for (let j = 1; j < R * 2.4; j++) { const r = j / 2.4, n = Math.max(3, Math.round(r * 2.6)); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + j * 0.7 + rnd(c.seed, j, i) * 0.4, l = (0.62 + 0.25 * rnd(c.seed, j, i, 1)) * (TAU / n), p: Pt[] = []; for (let q = 0; q <= 6; q++) { const e = a + (l * q) / 6, f = r - 0.3 * (q / 6); p.push([x + Math.cos(e) * f, y + Math.sin(e) * f]); } if (p.every(([u, v]) => c.set.has(Math.floor(v) * c.g.w + Math.floor(u)))) c.k.ink.brush(p, 0.07, 0.5, 0); } }
});
const soot: Mark = (c) => { for (const s of c.r.cells) for (let i = 0; i < 5; i++) { const x = X(c, s) + rnd(c.seed, s, i), y = Y(c, s) + rnd(c.seed, s, i, 1), l = 0.1 + 0.14 * rnd(c.seed, s, i, 2); c.k.ink.brush([[x, y], [x + l * 0.5, y - 0.03], [x + l, y + 0.02]], 0.05); } };
const heat: Mark = (c) => { for (const s of c.r.cells) for (let i = 0; i < 2; i++) { const x = X(c, s) + 0.27 + i * 0.45 + rnd1(c.seed, s, i) * 0.08, y = Y(c, s) + 0.82; c.k.line.m(x, y).q(x - 0.12, y - 0.16, x, y - 0.3).q(x + 0.12, y - 0.46, x, y - 0.6); } };
const throne: Mark = slab((c, x, y, a, b) => { c.k.ink.rect(x - a, y - b, a * 2, b * 0.4); c.k.line.rect(x - a * 0.5, y - b * 0.4, a, b * 1.1); for (const i of [-1, 0, 1]) c.k.ink.poly([[x + i * a * 0.7 - 0.07, y - b * 0.9], [x + i * a * 0.7, y - b * 1.5], [x + i * a * 0.7 + 0.07, y - b * 0.9]]); });
const tents: Mark = (c) => { for (const p of scatter(c, 0.5, 0.9, 0.16, -0.05)) { const r = p.r; c.k.paper.poly([[p.x - r, p.y + r * 0.6], [p.x - r * 0.7, p.y - r * 0.7], [p.x + r * 0.7, p.y - r * 0.7], [p.x + r, p.y + r * 0.6]]); c.k.bold.poly([[p.x - r, p.y + r * 0.6], [p.x - r * 0.7, p.y - r * 0.7], [p.x + r * 0.7, p.y - r * 0.7], [p.x + r, p.y + r * 0.6]]); c.k.line.line(p.x, p.y - r * 0.7, p.x, p.y + r * 0.6); c.k.ink.poly([[p.x - r * 0.2, p.y + r * 0.6], [p.x, p.y - r * 0.1], [p.x + r * 0.2, p.y + r * 0.6]]); } };
const drapes: Mark = (c) => { const [x0, y0, x1, y1] = c.r.box, across = x1 - x0 >= y1 - y0; for (const s of c.r.cells) { const x = X(c, s), y = Y(c, s); for (let i = 0; i < 4; i++) { const t = i / 4; if (across) c.k.bold.m(x + t, y + 0.5).q(x + t + 0.125, y + (i % 2 ? 0.2 : 0.8), x + t + 0.25, y + 0.5); else c.k.bold.m(x + 0.5, y + t).q(x + (i % 2 ? 0.2 : 0.8), y + t + 0.125, x + 0.5, y + t + 0.25); } } };
const puffs: Mark = (c) => { for (const p of scatter(c, 0.25, 0.6, 0.6, 0)) { c.k.paper.blob(p.x, p.y, 10, (i) => p.r * (i % 2 ? 0.86 : 1)); c.k.line.m(p.x - p.r, p.y).q(p.x - p.r * 0.7, p.y - p.r, p.x, p.y - p.r * 0.6).q(p.x + p.r * 0.8, p.y - p.r * 0.9, p.x + p.r * 0.8, p.y); c.k.fine.m(p.x - p.r * 0.4, p.y + p.r * 0.2).q(p.x, p.y - p.r * 0.2, p.x + p.r * 0.4, p.y + p.r * 0.3); } };

/** What stands on each kind of ground. Kinds without a mark show their pattern alone. */
export const MARKS: Record<string, Mark> = {
  tree: trees(0.52, 0.28, 0.98), oldtree: trees(0.34, 0.4, 1.25, true), grove: trees(0.4, 0.32, 1.05, true), palm: palms, mangrove: mangroves, thicket: bush(0.8), undergrowth: bush(0.6), scrub: bush(0.55), brush: bush(0.6), reeds: reeds(), reedbed: reeds(), razor: reeds(true), vines,
  greattree: bigTree, heartwood: bigTree,
  boulder, outcrop, rubble: rubble(), debris: rubble(), frozendebris: rubble(true), icerubble: rubble(true), stalagmite: spikes, dune: dunes, duneside: dunes, dunecrest: dunes,
  wall: masonry, ruin: masonry, rock: rock(), icewall: rock(true), icepillar: rock(true), collapse: rock(), pillar: column(false, true), column: column(true), stone: sign(true), hut, shelf: shelves,
  fallen, sarcophagus: coffin, altar, altarblock: altar, statue: plinth(true), pedestal: plinth(false), table: planks(true), workbench: planks(true), crate, cart, machine: gears, beam: beams, toll: posts(false), stakes: posts(false), fence: posts(false), barricade: coping, icebar: spikes, lowwall: coping, barrow: mound, locus: sign(false), glyph: sign(false),
  screen: posts(true), reedscreen: posts(true), curtain: drapes, camp: tents, smoke: puffs,
  court: flags(true), hall: flags(true), floor: flags(true), flagstone: flags(false), breach: rubble(), sanctum: flags(true), flooded: flags(true), icefloor: flags(true), doorway: flags(true), icedoor: flags(true), archway: flags(true), gateway: flags(true),
  road: ruts, trail: ruts, walkway: boards, platform: boards, tower: boards, gallery: boards, web, unstable: cracks(0.8), weakledge: cracks(1), circle: rings, desert: ripples, sand: ripples, shifting: swirl, scorched: soot, heated: heat, throne, ice: cracks(0.35), frost: cracks(0.2), 
  dais: flags(true), colleg: masonry, colback: flags(true), coltop: flags(true), colchest: flags(true), rockshelf: cracks(0.35), highground: cracks(0.12),
};

/* --------------------------------------------------- the ground of a Climate */

type Tuft = (k: { line: Pen; ink: Pen }, x: number, y: number, seed: number, s: number) => void;
const grass: Tuft = (k, x, y, seed, s) => { for (let i = 0; i < 4; i++) { const t = (i - 1.5) * 0.06; k.line.m(x + t * 0.5, y).q(x + t, y - 0.12, x + t * 2.4 + rnd1(seed, s, i) * 0.03, y - 0.2 - 0.08 * rnd(seed, s, i, 1)); } };
const leaf: Tuft = (k, x, y, seed, s) => { const a = rnd(seed, s, 1) * TAU, l = 0.1; k.line.m(x, y).q(x + Math.cos(a + 0.7) * l, y + Math.sin(a + 0.7) * l, x + Math.cos(a) * l * 1.8, y + Math.sin(a) * l * 1.8).q(x + Math.cos(a - 0.7) * l, y + Math.sin(a - 0.7) * l, x, y); };
const flecks: Tuft = (k, x, y, seed, s) => { for (let i = 0; i < 4; i++) k.ink.o(x + rnd1(seed, s, i) * 0.22, y + rnd1(seed, s, i, 1) * 0.2, 0.014 + 0.018 * rnd(seed, s, i, 2)); };
/** Each crack has its own length, turn, and bend. */
const crack: Tuft = (k, x, y, seed, s) => { const a = rnd(seed, s, 1) * TAU, l = 0.6 + 0.6 * rnd(seed, s, 2), f = rnd(seed, s, 3) < 0.5 ? 1 : -1, c = Math.cos(a) * l, d = Math.sin(a) * l, p = (u: number, v: number): [number, number] => [x + u * c - v * f * d, y + u * d + v * f * c], v = 0.03 + 0.07 * rnd(seed, s, 4); k.line.m(...p(-0.27, -0.06)).l(...p(-0.08, v)).l(...p(0.05, -v * 0.7)).l(...p(0.28, 0.1)); if (rnd(seed, s, 5) < 0.6) k.line.m(...p(-0.08, v)).l(...p(-0.13, v + 0.15)); };
const pebbles: Tuft = (k, x, y, seed, s) => { for (let i = 0; i < 3; i++) k.line.e(x + (i - 1) * 0.13 + rnd1(seed, s, i) * 0.04, y + rnd1(seed, s, i, 1) * 0.09, 0.05 + 0.02 * rnd(seed, s, i, 2), 0.035, rnd1(seed, s, i, 3)); };
const scratch: Tuft = (k, x, y, seed, s) => { for (let i = 0; i < 3; i++) k.line.line(x - 0.12 + i * 0.09, y - 0.1 + rnd1(seed, s, i) * 0.03, x - 0.06 + i * 0.09, y + 0.12); };
const drift: Tuft = (k, x, y, seed, s) => { const l = 0.32 + 0.16 * rnd(seed, s, 1); k.line.m(x - l, y + 0.03).q(x - l * 0.2, y - 0.16, x + l, y + 0.05); k.line.m(x - l * 0.4, y + 0.1).q(x, y, x + l * 0.6, y + 0.12); };
const flake: Tuft = (k, x, y) => { for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + 0.26, l = 0.085; k.line.line(x - Math.cos(a) * l, y - Math.sin(a) * l, x + Math.cos(a) * l, y + Math.sin(a) * l); } };
const sands: Tuft = (k, x, y, seed, s) => { const l = 0.4; for (let i = 0; i < 2; i++) { const o = i * 0.12 + rnd(seed, s, i) * 0.03, e = i * 0.12; k.line.m(x - l + e, y + o).q(x - l * 0.5 + e, y - 0.09 + o, x + e, y + o).q(x + l * 0.5 + e, y + 0.09 + o, x + l + e, y + o); } };
const sedge: Tuft = (k, x, y, seed, s) => { for (let i = 0; i < 3; i++) { const t = (i - 1) * 0.07; k.line.m(x + t, y).q(x + t, y - 0.14, x + t * 1.8 + rnd1(seed, s, i) * 0.03, y - 0.3); } k.line.line(x - 0.18, y + 0.03, x + 0.2, y + 0.03); };
const puddle: Tuft = (k, x, y) => { k.line.m(x - 0.24, y).q(x, y - 0.1, x + 0.24, y); k.line.m(x - 0.15, y + 0.07).q(x, y + 0.01, x + 0.15, y + 0.07); };
const bone: Tuft = (k, x, y, seed, s) => { const a = rnd(seed, s, 1) * Math.PI, dx = Math.cos(a) * 0.13, dy = Math.sin(a) * 0.13; k.line.line(x - dx, y - dy, x + dx, y + dy); for (const q of [-1, 1]) for (const w of [-0.6, 0.6]) k.line.o(x + dx * q + Math.cos(a + w * q) * 0.035 * q, y + dy * q + Math.sin(a + w * q) * 0.035 * q, 0.026); };
/** Marks of open ground, with the weight of each. */
export const CLIMATE: Record<string, [Tuft, number][]> = {
  greenmark: [[grass, 6], [leaf, 2], [flecks, 1]], ashlands: [[flecks, 5], [crack, 2], [bone, 1]], undermarches: [[pebbles, 4], [scratch, 2], [flecks, 2]],
  'pale-city': [[drift, 5], [flake, 3]], 'sun-drowned': [[sands, 6], [flecks, 2], [bone, 1]], mire: [[sedge, 5], [puddle, 4]], none: [[grass, 2], [flecks, 2]],
};
/** Kinds of floor that keep the Climate's marks off, because they are built or have marks of their own. */
export const BUILT: ReadonlySet<string> = new Set(['floor', 'hall', 'court', 'flagstone', 'doorway', 'icedoor', 'archway', 'gateway', 'stair', 'walkway', 'road', 'trail', 'platform', 'tower', 'gallery', 'dais', 'circle', 'throne', 'web', 'scorched', 'heated', 'desert', 'shifting', 'colleg', 'colback', 'coltop', 'colchest', 'weakledge', 'unstable', 'breach', 'ledge']);

export function groundMarks(g: Ground, cells: readonly Sq[], every: number): { line: Pen; ink: Pen } {
  const set = CLIMATE[g.climate] ?? CLIMATE.none, sum = set.reduce((n, [, w]) => n + w, 0), k = { line: new Pen(), ink: new Pen() }, seed = seedOf(`${g.id}/ground`);
  for (const s of cells) {
    if (rnd(seed, s) > 1 / every) continue;
    let p = rnd(seed, s, 1) * sum, f = set[0][0];
    for (const [t, w] of set) { if (p < w) { f = t; break; } p -= w; }
    f(k, (s % g.w) + 0.3 + 0.4 * rnd(seed, s, 2), ((s / g.w) | 0) + 0.35 + 0.35 * rnd(seed, s, 3), seed, s);
  }
  return k;
}
