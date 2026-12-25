// Recorded pen strokes. Shapes are measured in squares and kept as plain numbers, so the same record can be drawn at any
// zoom, compared in a test, and turned into a Path2D once.
import { noise, rnd } from './noise.ts';

export type Pt = [x: number, y: number];

const M = 0, L = 1, Q = 2, Z = 3, O = 4, E = 5;

export class Pen {
  c: number[] = [];
  #path: Path2D | null = null;
  get empty(): boolean { return this.c.length === 0; }
  m(x: number, y: number): this { this.c.push(M, x, y); return this; }
  l(x: number, y: number): this { this.c.push(L, x, y); return this; }
  q(cx: number, cy: number, x: number, y: number): this { this.c.push(Q, cx, cy, x, y); return this; }
  z(): this { this.c.push(Z); return this; }
  o(x: number, y: number, r: number): this { this.c.push(O, x, y, r); return this; }
  /** Ellipse turned by `a`. */
  e(x: number, y: number, rx: number, ry: number, a = 0): this { this.c.push(E, x, y, rx, ry, a); return this; }
  line(x0: number, y0: number, x1: number, y1: number): this { return this.m(x0, y0).l(x1, y1); }
  poly(p: Pt[], close = true): this { p.forEach(([x, y], i) => (i ? this.l(x, y) : this.m(x, y))); return close ? this.z() : this; }
  rect(x: number, y: number, w: number, h: number): this { return this.m(x, y).l(x + w, y).l(x + w, y + h).l(x, y + h).z(); }
  /** A smooth curve through the middles of the sides. */
  smooth(p: Pt[], close = true): this {
    const n = p.length;
    if (n < 3) return this.poly(p, close);
    if (close) {
      this.m((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
      for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; this.q(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      return this.z();
    }
    this.m(p[0][0], p[0][1]);
    for (let i = 1; i < n - 1; i++) { const a = p[i], b = i === n - 2 ? p[n - 1] : ([(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2] as Pt); this.q(a[0], a[1], b[0], b[1]); }
    return this;
  }
  /** A brush stroke along points: a filled shape, `w` wide in the middle, `a` and `b` of that at its ends. */
  brush(p: Pt[], w: number, a = 0, b = 0): this {
    const n = p.length, left: Pt[] = [], right: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const q = p[Math.max(0, i - 1)], r = p[Math.min(n - 1, i + 1)];
      const dx = r[0] - q[0], dy = r[1] - q[1], d = Math.hypot(dx, dy) || 1, t = n > 1 ? i / (n - 1) : 0;
      const k = Math.sin(Math.PI * t), e = a + (b - a) * t, h = (w * (e + (1 - e) * k)) / 2;
      left.push([p[i][0] - (dy / d) * h, p[i][1] + (dx / d) * h]); right.push([p[i][0] + (dy / d) * h, p[i][1] - (dx / d) * h]);
    }
    return this.poly([...left, ...right.reverse()]);
  }
  /** A line drawn by hand. */
  hand(x0: number, y0: number, x1: number, y1: number, amp: number, seed: number): this {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.ceil(d * 1.6)), nx = -(y1 - y0) / (d || 1), ny = (x1 - x0) / (d || 1), p: Pt[] = [];
    for (let i = 0; i <= n; i++) { const t = i / n, k = i && i < n ? noise(seed, x0 + (x1 - x0) * t * 1.3 + 7, y0 + (y1 - y0) * t * 1.3) * amp : 0; p.push([x0 + (x1 - x0) * t + nx * k, y0 + (y1 - y0) * t + ny * k]); }
    return this.smooth(p, false);
  }
  /** A closed blob round a point. `f` gives the radius for a step. */
  blob(x: number, y: number, n: number, f: (i: number, a: number) => number, turn = 0, sy = 1): this {
    const p: Pt[] = [];
    for (let i = 0; i < n; i++) { const a = turn + (i / n) * Math.PI * 2, r = f(i, a); p.push([x + Math.cos(a) * r, y + Math.sin(a) * r * sy]); }
    return this.smooth(p);
  }
  add(o: Pen): this { for (const v of o.c) this.c.push(v); return this; }
  trace(g: CanvasPath): void {
    const c = this.c;
    for (let i = 0; i < c.length;) {
      switch (c[i]) {
        case M: g.moveTo(c[i + 1], c[i + 2]); i += 3; break;
        case L: g.lineTo(c[i + 1], c[i + 2]); i += 3; break;
        case Q: g.quadraticCurveTo(c[i + 1], c[i + 2], c[i + 3], c[i + 4]); i += 5; break;
        case O: g.moveTo(c[i + 1] + c[i + 3], c[i + 2]); g.arc(c[i + 1], c[i + 2], c[i + 3], 0, Math.PI * 2); i += 4; break;
        case E: g.moveTo(c[i + 1] + Math.cos(c[i + 5]) * c[i + 3], c[i + 2] + Math.sin(c[i + 5]) * c[i + 3]); g.ellipse(c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], 0, Math.PI * 2); i += 6; break;
        default: g.closePath(); i++;
      }
    }
  }
  path(): Path2D { if (!this.#path) { this.#path = new Path2D(); this.trace(this.#path); } return this.#path; }
}

/* ------------------------------------------------------------------ ink */

export const PAPER = '#FCFAF5';
export const INK = '#000';
/** The page's quiet ink: 84% for secondary text, 58% for furniture, 24% for hairlines, and two flat tints. */
export const SOFT = 'rgba(0,0,0,.58)';
export const HAIR = 'rgba(0,0,0,.2)';
export const TINT = 'rgba(0,0,0,.065)';
export const SHADE = 'rgba(0,0,0,.16)';
export const LABEL = '"Source Sans 3", "Source Sans Pro", system-ui, sans-serif';
export const NAME = '"Grenze Gotisch", "Source Serif 4", serif';

/** Weight of a drawn line in device pixels, for a square `k` device pixels wide. 1 is an ordinary line. */
export const weight = (k: number): number => 0.62 + k * 0.0125;

/** Largest side of any canvas. Older iPhones refuse larger ones, and nothing warns us. */
export const MAX_SIDE = 4096;
export function checkSize(w: number, h: number): void {
  if (!(w >= 1 && h >= 1 && w <= MAX_SIDE && h <= MAX_SIDE)) throw new Error(`a canvas of ${w} by ${h} pixels is outside 1 to ${MAX_SIDE}`);
}
export type G2 = CanvasRenderingContext2D;
/** The only place where the board makes a canvas. */
export function makeCanvas(w: number, h: number, alpha = true): { el: HTMLCanvasElement; g: G2 } {
  checkSize(w, h);
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  const g = el.getContext('2d', { alpha });
  if (!g) throw new Error('this browser gives no 2D canvas');
  return { el, g };
}
/** Gives the pixels back at once: Safari holds a canvas's memory until its size changes. */
export function dropCanvas(el: HTMLCanvasElement): void { el.width = el.height = 0; }

/** Text with a paper halo that hugs the letters. */
export function haloText(g: G2, text: string, x: number, y: number, halo: number, ink: string = INK, paper: string = PAPER): void {
  g.lineJoin = 'round'; g.lineWidth = halo * 2; g.strokeStyle = paper; g.strokeText(text, x, y); g.fillStyle = ink; g.fillText(text, x, y);
}
export { rnd };
