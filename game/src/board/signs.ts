// Where the name of a way out stands: beside one of its squares, near whoever acts, and clear of everybody and of every square that may be chosen.
import type { Sq } from '../engine/types.ts';
import type { Box as Patch } from './effects.ts';
import type { Pt } from './pen.ts';

export interface Run { x: number; y: number; dx: number; dy: number; n: number }
/** One arrow for each run of squares on a side of the board, out through the frame. Short remains beside a long run get none. */
export function exitRuns(cells: readonly Sq[], w: number, h: number): Run[] {
  const set = new Set(cells), out: Run[] = [];
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const len = dy ? w : h; let a = -1; for (let i = 0; i <= len; i++) { const s = dy ? (dy < 0 ? i : (h - 1) * w + i) : i * w + (dx < 0 ? 0 : w - 1), on = i < len && set.has(s); if (on && a < 0) a = i; if (!on && a >= 0) { const m = (a + i) / 2; out.push(dy ? { x: m, y: dy < 0 ? 0 : h, dx, dy, n: i - a } : { x: dx < 0 ? 0 : w, y: m, dx, dy, n: i - a }); a = -1; } } }
  out.sort((p, q) => q.n - p.n);
  return out.filter((o) => o.n >= Math.min(3, out[0].n));
}
interface View { px: number; w: number; h: number; toScreen(x: number, y: number): readonly [number, number] | number[] }
/**
 * The middle of the name, in CSS pixels, or null where it has no room: the arrow and the outline still show the way. `size` is the name's own, `room` the part of the view that nothing
 * covers, and `from` whoever would go there. It keeps off all of `keep`: whoever stands there, and the squares that may be chosen, with their distances.
 */
export function exitSign(cells: readonly Sq[], v: View, [lw, lh]: Pt, [x0, y0, x1, y1]: Patch, from: Pt | null, keep: readonly Patch[]): Pt | null {
  const { px, w, h } = v, spots: [x: number, y: number, deep: number][] = [];
  for (const c of cells) {
    const x = c % w, y = (c / w) | 0; let rim = false;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (dy ? y !== (dy < 0 ? 0 : h - 1) : x !== (dx < 0 ? 0 : w - 1)) continue;
      rim = true;
      const [ex, ey] = v.toScreen(x + 0.5 + dx / 2, y + 0.5 + dy / 2), half = (dx ? lw : lh) / 2;
      // The letters and numbers of the grid stand outside the upper and the left edge.
      if (dx + dy > 0) spots.push([ex + dx * (half + 11), ey + dy * (half + 11), 0]);
      // Inside, a name keeps to the upper part of a square: distances stand in the lower part.
      for (let j = 0; j < 3; j++) spots.push(dx ? [ex - dx * (half + 4 + j * px), ey - Math.max(0, px / 2 - lh / 2 - 3), j] : [ex, dy < 0 ? ey + j * px + lh / 2 + 3 : ey - (j + 1) * px + Math.min(px / 2, lh / 2 + 3), j]);
    }
    if (!rim) for (const j of [0, -1, 1]) { const [ex, ey] = v.toScreen(x + 0.5, y + j); spots.push([ex, ey + Math.min(px / 2, lh / 2 + 3), Math.abs(j)]); }
  }
  const seen = spots.filter(([a, b]) => a - lw / 2 >= x0 && a + lw / 2 <= x1 && b - lh / 2 >= y0 && b + lh / 2 <= y1);
  if (!seen.length) return null;
  const [fx, fy] = from ?? seen[seen.length >> 1], far = ([a, b, j]: (typeof spots)[number]): number => j * 1e4 + Math.hypot(a - fx, b - fy);
  // At the edge itself, before a square or two inside it.
  seen.sort((a, b) => far(a) - far(b));
  const at = seen.find(([a, b]) => !keep.some((r) => r[2] > a - lw / 2 && r[0] < a + lw / 2 && r[3] > b - lh / 2 && r[1] < b + lh / 2));
  return at ? [at[0], at[1]] : null;
}
