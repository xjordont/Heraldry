// Where the view stands. Pure numbers: the middle of the view in squares, and how large a square is.
import { MAX_SIDE } from './pen.ts';
import type { Pt } from './pen.ts';

/** Largest canvas in pixels: more than this is slow to fill on a phone, and no eye can tell. */
export const MAX_AREA = 9_000_000;
/** CSS pixels a square. Below ZOOM_TAP a finger cannot choose a square. */
export const ZOOM_TAP = 24, ZOOM_MAX = 96, ZOOM_CHOOSE = 32;
/** Room round the board for its frame, in squares. */
export const MARGIN = 0.7;

/** CSS pixels at the upper and the left edge that the names of the columns and rows take. */
export const RULE = 17;

export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Spot { x: number; y: number; px: number }

/** Device pixels for each CSS pixel: at most 2, and less when the canvas would grow too large. */
export function density(w: number, h: number, dpr: number): number {
  return Math.min(Math.max(1, Math.min(dpr || 1, 2)), MAX_SIDE / Math.max(1, w), MAX_SIDE / Math.max(1, h), Math.sqrt(MAX_AREA / Math.max(1, w * h)));
}

/** Left, top, right, and bottom, in CSS pixels. */
export type Patch = readonly [number, number, number, number];
/** The middle of a sign at the edge of the view: as near as can be to the place where it would point best, and never over what is `kept` free. It keeps off `wish` as well while a place for that is left. The first size for which there is one is taken. */
export function signAt(x: number, y: number, sizes: readonly Pt[], [x0, y0, x1, y1]: Patch, kept: readonly Patch[], wish: readonly Patch[]): { x: number; y: number; i: number } | null {
  const far = Math.hypot(x1 - x0, y1 - y0) * 0.5;
  for (const no of [[...kept, ...wish], kept]) for (let i = 0; i < sizes.length; i++) {
    const [w, h] = sizes[i], a = x0 + w / 2, b = x1 - w / 2, c = y0 + h / 2, e = y1 - h / 2, l: Pt[] = [];
    if (a > b || c > e) continue;
    const X = Math.max(a, Math.min(b, x)), Y = Math.max(c, Math.min(e, y)); l.push([X, Y]);
    for (let q = a; q <= b; q += 8) l.push([q, c], [q, e]);
    for (let q = c; q <= e; q += 8) l.push([a, q], [b, q]);
    let best: Pt | null = null, least = far;
    for (const [p, q] of l) { const d = Math.hypot(p - x, q - y); if (d < least && !no.some((r) => r[2] > p - w / 2 && r[0] < p + w / 2 && r[3] > q - h / 2 && r[1] < q + h / 2)) { least = d; best = [p, q]; } }
    if (best) return { x: best[0], y: best[1], i };
  }
  return null;
}

export class Camera implements Spot {
  x = 0; y = 0; px = 20;
  /** Board in squares. */
  w = 1; h = 1;
  /** View in CSS pixels. */
  vw = 1; vh = 1;
  d = 1;
  inset: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  /** Middle of the part of the view that nothing covers, in CSS pixels. */
  get mid(): Pt { const i = this.inset; return [(i.left + this.vw - i.right) / 2, (i.top + this.vh - i.bottom) / 2]; }
  get #room(): Pt { const i = this.inset; return [Math.max(40, this.vw - i.left - i.right), Math.max(40, this.vh - i.top - i.bottom)]; }
  /** The zoom that shows the whole board. While a tall sheet leaves next to no room for it, it does not shrink to a speck. */
  get fitPx(): number { const [w, h] = this.#room; return Math.max(6, Math.min(w / (this.w + 2 * MARGIN), h / (this.h + 2 * MARGIN), ZOOM_MAX)); }
  get minPx(): number { return Math.min(this.fitPx, 14); }
  /** The nearest zoom at which a square is a whole number of device pixels. */
  snap(px: number): number { const k = Math.max(1, px * this.d); return Math.max(1, px <= this.fitPx * 1.001 ? Math.floor(k + 1e-6) : Math.round(k)) / this.d; }
  clampPx(px: number): number { return Math.min(ZOOM_MAX, Math.max(this.minPx, px)); }

  /** Keeps the board in the view: its edges may come to the middle third, no further. `loose` is for a hand that drags; a view that the game chooses shows no empty table. */
  clamp(s: Spot = this, loose = 4): Spot {
    const px = this.clampPx(s.px), [rw, rh] = this.#room, one = (v: number, size: number, room: number): number => {
      const half = room / px / 2, slack = Math.min(half * 0.55, loose), a = half - MARGIN, b = size + MARGIN - half;
      // A board that is smaller than the view stands in the middle of it, and not at one edge with a blank band at the other.
      if (loose < 1 && a > b) return size / 2;
      return Math.min(Math.max(a, b) + slack, Math.max(Math.min(a, b) - slack, v));
    };
    return { x: one(s.x, this.w, rw), y: one(s.y, this.h, rh), px };
  }
  /** True when the whole board shows, or as good as. */
  get whole(): boolean { return this.px <= this.fitPx * 1.02; }
  /** A place that is no place, such as that of somebody who has just left, would leave the map blank for good. */
  static real(s: Spot): boolean { return Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.px); }
  set(s: Spot): void { if (!Camera.real(s)) return; const c = this.clamp(s); this.x = c.x; this.y = c.y; this.px = c.px; }

  toScreen(x: number, y: number): Pt { const [mx, my] = this.mid; return [mx + (x - this.x) * this.px, my + (y - this.y) * this.px]; }
  toBoard(x: number, y: number): Pt { const [mx, my] = this.mid; return [this.x + (x - mx) / this.px, this.y + (y - my) / this.px]; }
  /** Square under a point in CSS pixels, or -1. */
  square(x: number, y: number): number { const [a, b] = this.toBoard(x, y), i = Math.floor(a), j = Math.floor(b); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }

  /** The same point of the board stays under (x, y). */
  zoomAt(px: number, x: number, y: number): Spot {
    const p = this.clampPx(px), [a, b] = this.toBoard(x, y), [mx, my] = this.mid;
    // The whole board stands in the middle of the view, wherever the fingers were.
    return this.clamp({ x: a - (x - mx) / p, y: b - (y - my) / p, px: p }, p <= this.fitPx * 1.02 ? 0.3 : 4);
  }
  /** The view that holds a box of squares. */
  hold(box: readonly [number, number, number, number], min = 0, max = ZOOM_MAX, pad = 1): Spot {
    const [rw, rh] = this.#room, w = box[2] - box[0] + 2 * pad, h = box[3] - box[1] + 2 * pad;
    return this.clamp({ x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, px: Math.max(min, Math.min(max, rw / w, rh / h)) }, 0.3);
  }
  /** The same view, moved by half a square at most, so that the first column begins at the edge or where the numbers of the rows end, whichever is nearer: the name of a piece stands at its left, and is never cut. */
  ruled(s: Spot, box: readonly [number, number, number, number]): Spot {
    const px = this.snap(this.clampPx(s.px)); if (px <= this.fitPx * 1.02) return s;
    const half = this.#room[0] / px / 2, ways = [0, RULE].map((r) => { const a = s.x - half + r / px; return { x: s.x + Math.round(a) - a, from: r / px - half }; }).sort((a, b) => Math.abs(a.x - s.x) - Math.abs(b.x - s.x));
    const w = ways.find((y) => box[0] >= y.x + y.from - 0.02 && box[2] <= y.x + half + 0.02);
    return w ? { ...s, x: w.x } : s;
  }
  /** True when a box is in the clear part of the view. */
  sees(box: readonly [number, number, number, number], pad = 0.5): boolean {
    const [x0, y0] = this.toScreen(box[0] - pad, box[1] - pad), [x1, y1] = this.toScreen(box[2] + pad, box[3] + pad), i = this.inset;
    return x0 >= i.left && y0 >= i.top && x1 <= this.vw - i.right && y1 <= this.vh - i.bottom;
  }
  /** This camera as it will stand at another place, such as where it is on its way to. */
  at(s: Spot): Camera { const c = new Camera(); Object.assign(c, { w: this.w, h: this.h, vw: this.vw, vh: this.vh, d: this.d, inset: this.inset, x: s.x, y: s.y, px: s.px }); return c; }
  /** The smallest move that brings a box into view, without a change of zoom unless the box is larger than the view. */
  nudge(box: readonly [number, number, number, number], pad = 1.5): Spot {
    const [rw, rh] = this.#room, w = box[2] - box[0] + 2 * pad, h = box[3] - box[1] + 2 * pad, px = Math.min(this.px, rw / w, rh / h);
    const one = (v: number, a: number, b: number, room: number): number => { const half = room / px / 2; return Math.min(Math.max(v, b + pad - half), a - pad + half); };
    return this.clamp({ x: one(this.x, box[0], box[2], rw), y: one(this.y, box[1], box[3], rh), px }, 0.3);
  }
}

type Box = readonly [number, number, number, number];
/**
 * Where the view goes so that a box is seen, or null when it stays. `bound`: where it is on its way to, for a box that shows now may be out of sight on arrival.
 * `home`: the zoom to come back to, after a view that drew back to show more.
 */
export function chase(cam: Camera, bound: Spot | null, box: Box, home = 0): Spot | null {
  const c = bound ? cam.at(bound) : cam, near = home > c.px * 1.001 ? c.at({ x: c.x, y: c.y, px: home }) : c;
  return near === c && c.sees(box, 1) ? null : near.nudge(box, 2);
}
/** By how much the view draws back, at most, to show all who walk at once. */
export const BACK = 0.6;
/** The same for a crowd that walks at once: all of them if the view can draw back so far, and the middle of them otherwise. */
export function survey(cam: Camera, bound: Spot | null, box: Box): Spot | null {
  const c = bound ? cam.at(bound) : cam; if (c.sees(box, 0.5)) return null;
  const s = c.nudge(box, 1), least = Math.min(c.px, Math.max(ZOOM_TAP * 0.7, c.px * BACK));
  return s.px >= least ? s : c.clamp({ x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, px: least }, 0.3);
}
