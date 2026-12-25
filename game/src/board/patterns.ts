// The book's terrain patterns (figures/src/svgkit.py and scenkit.py), drawn by hand: every line belongs to the whole board,
// so a pattern runs on across squares, pieces of terrain, and tiles.
import type { Sq } from '../engine/types.ts';
import { noise, rnd, rnd1, seedOf } from './noise.ts';
import type { Pen } from './pen.ts';

const HAND = seedOf('hand');
/** How far the drawing hand strays at a point, in squares. The same for everything drawn there. */
export const drift = (x: number, y: number, amp: number): number => noise(HAND, x * 0.9, y * 0.9) * amp + noise(HAND + 1, x * 2.7, y * 2.7) * amp * 0.45;

export interface HatchOpts { /** Lines for each inch along a side. */ n: number; amp?: number; /** Share of strokes left out. */ gap?: number; /** Pens for the other weight of line, chosen line by line. */ alt?: Pen; seed?: number }
/** Diagonal lines through squares. `dir` 1 leans like a slash, -1 like a backslash. */
export function hatch(pen: Pen, cells: readonly Sq[], w: number, dir: 1 | -1, o: HatchOpts): void {
  const amp = o.amp ?? 0.03, seed = (o.seed ?? HAND) + (dir > 0 ? 17 : 31), n = o.n;
  for (const s of cells) {
    const cx = s % w, cy = (s / w) | 0, lo = dir > 0 ? cx + cy : cx - cy - 1;
    for (let k = Math.ceil(lo * n + 1e-6); k < (lo + 2) * n; k++) {
      if (o.gap && rnd(seed, k, cx, cy) < o.gap) continue;
      const c = k / n + rnd1(seed, k) * (0.16 / n);
      // Slash: x + y = c. Backslash: x - y = c.
      let x0: number, x1: number, y0: number, y1: number;
      if (dir > 0) { x0 = Math.max(cx, c - cy - 1); x1 = Math.min(cx + 1, c - cy); y0 = c - x0; y1 = c - x1; } else { x0 = Math.max(cx, c + cy); x1 = Math.min(cx + 1, c + cy + 1); y0 = x0 - c; y1 = x1 - c; }
      if (x1 - x0 < 0.04) continue;
      const a = drift(x0, y0, amp), b = drift(x1, y1, amp);
      (o.alt && rnd(seed, k, 5) < 0.4 ? o.alt : pen).line(x0 + a, y0 + a * dir, x1 + b, y1 + b * dir);
    }
  }
}

/** Difficult Terrain: dots. */
export function stipple(pen: Pen, cells: readonly Sq[], w: number, n: number, r: number, seed = HAND): void {
  for (const s of cells) {
    const cx = s % w, cy = (s / w) | 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if ((i + j + (n & 1 ? cx + cy : 0)) & 1) continue;
      const a = rnd1(seed, s, i, j), b = rnd1(seed, s, i + 9, j);
      pen.o(cx + (i + 0.5 + a * 0.26) / n, cy + (j + 0.5 + b * 0.26) / n, r * (0.82 + 0.36 * rnd(seed, s, i, j + 9)));
    }
  }
}

/** Water: waves. `full` is the share of each row that is drawn. */
export function waves(pen: Pen, cells: readonly Sq[], w: number, rows: number, full: number, amp: number, seed = HAND): void {
  for (const s of cells) {
    const cx = s % w, cy = (s / w) | 0;
    for (let j = 0; j < rows; j++) {
      const row = cy * rows + j, y = (row + 0.5) / rows, shift = Math.floor(rnd(seed, row, 8) * 5);
      for (let i = 0; i < 2; i++) {
        if (rnd(seed, row, Math.floor((cx * 2 + i + shift) / 5), 3) > full) continue;
        const x = cx + i / 2, d = drift(x, y, 0.05), e = drift(x + 0.5, y, 0.05), up = amp * (0.8 + 0.4 * rnd(seed, row, cx, i));
        pen.m(x, y + d).q(x + 0.125, y + d - up, x + 0.25, y + (d + e) / 2).q(x + 0.375, y + e + up, x + 0.5, y + e);
      }
    }
  }
}

/** Slippery: short slanting dashes. */
export function dashes(pen: Pen, cells: readonly Sq[], w: number, n: number, len: number, seed = HAND): void {
  for (const s of cells) {
    const cx = s % w, cy = (s / w) | 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if ((i + j) & 1) continue;
      const x = cx + (i + 0.5 + rnd1(seed, s, i, j) * 0.3) / n, y = cy + (j + 0.5 + rnd1(seed, s, i + 9, j) * 0.3) / n, l = len * (0.6 + 0.6 * rnd(seed, s, i, j + 9)) * 0.5;
      pen.line(x - l * 0.87, y + l * 0.5, x + l * 0.87, y - l * 0.5);
    }
  }
}
/** Chasm: broken upright strokes. */
export function drops(pen: Pen, cells: readonly Sq[], w: number, n: number, seed = HAND): void {
  for (const s of cells) {
    const cx = s % w, cy = (s / w) | 0;
    for (let i = 0; i < n; i++) {
      const x = cx + (i + 0.5) / n, o = rnd(seed, cx * n + i) * 0.5;
      for (let j = 0; j < 2; j++) { const y = cy + j / 2 + o * 0.5, l = 0.2 + 0.16 * rnd(seed, s, i, j); if (y + l < cy + 1.1) pen.line(x + drift(x, y, 0.03), y, x + drift(x, y + l, 0.03), y + l); }
    }
  }
}
