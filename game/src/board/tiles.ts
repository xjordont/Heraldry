// The ground, kept as pictures at the zoom in use: small square tiles, made when they come into view.
import { dropCanvas, makeCanvas, PAPER } from './pen.ts';
import type { G2 } from './pen.ts';
import type { Region } from './cells.ts';

export const TILE = 512;
let stamps = 1;
interface Tile { el: HTMLCanvasElement; g: G2; used: number; stale: boolean }

export class Tiles {
  #paint: (g: G2, k: number, x0: number, y0: number, x1: number, y1: number) => void;
  #w: number; #h: number; #max: number;
  #sets = new Map<number, Map<number, Tile>>();
  #tick = 0;
  #base: { el: HTMLCanvasElement; g: G2; k: number; stale: boolean; stamp: number } | null = null;
  /** `w` and `h` in squares. `max`: most tiles kept, one megabyte each. */
  constructor(w: number, h: number, max: number, paint: (g: G2, k: number, x0: number, y0: number, x1: number, y1: number) => void) { this.#w = w; this.#h = h; this.#max = max; this.#paint = paint; }
  /** The whole board, small: what shows while a tile is not ready, and the overview. */
  base(): { el: HTMLCanvasElement; k: number; /** Changes when the picture does. */ stamp: number } {
    const k = Math.max(8, Math.floor(1024 / Math.max(this.#w, this.#h)));
    if (!this.#base) this.#base = { ...makeCanvas(this.#w * k, this.#h * k, false), k, stale: true, stamp: 0 };
    const b = this.#base;
    if (b.stale) { b.stale = false; b.stamp = stamps++; b.g.setTransform(1, 0, 0, 1, 0, 0); b.g.fillStyle = PAPER; b.g.fillRect(0, 0, b.el.width, b.el.height); this.#paint(b.g, k, 0, 0, this.#w, this.#h); }
    return b;
  }
  #cols(k: number): number { return Math.ceil((this.#w * k) / TILE); }
  /**
   * Draws the tiles for `k` whole pixels a square over a view whose top left is device pixel (ox, oy) of the board.
   * Makes missing tiles until `until` (a clock time), and shows the small picture in the place of the rest.
   * `old`: another zoom whose tiles are still there, to show in their place. Returns how many are still missing.
   */
  draw(g: G2, k: number, ox: number, oy: number, vw: number, vh: number, scale: number, until: number, old = 0): number {
    const set = this.#sets.get(k) ?? new Map<number, Tile>(); this.#sets.set(k, set); this.#tick++;
    const cols = this.#cols(k), rows = Math.ceil((this.#h * k) / TILE), size = TILE * scale;
    const i0 = Math.max(0, Math.floor(ox / size)), i1 = Math.min(cols - 1, Math.floor((ox + vw) / size)), j0 = Math.max(0, Math.floor(oy / size)), j1 = Math.min(rows - 1, Math.floor((oy + vh) / size));
    let missing = 0, made = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const id = j * cols + i; let t = set.get(id);
      if ((!t || t.stale) && (performance.now() < until || (!t && !made && !this.#base))) { t = this.#make(set, id, k, i, j, t); made++; } else if (!t || t.stale) missing++;
      const x = Math.round(i * size - ox), y = Math.round(j * size - oy), x1 = Math.round((i * size + (t ? t.el.width : Math.min(TILE, this.#w * k - i * TILE)) * scale) - ox), y1 = Math.round(j * size + (t ? t.el.height : Math.min(TILE, this.#h * k - j * TILE)) * scale - oy);
      if (t) { t.used = this.#tick; if (x1 - x === t.el.width && y1 - y === t.el.height) g.drawImage(t.el, x, y); else g.drawImage(t.el, x, y, x1 - x, y1 - y); } else {
        const b = this.base(), q = b.k / k; g.drawImage(b.el, i * TILE * q, j * TILE * q, ((x1 - x) / scale) * q, ((y1 - y) / scale) * q, x, y, x1 - x, y1 - y);
        if (old) this.#stand(g, old, k * scale, ox, oy, x, y, x1, y1);
      }
    }
    return missing;
  }
  /** How many tiles of a view are not ready. */
  need(k: number, ox: number, oy: number, vw: number, vh: number): number {
    const set = this.#sets.get(k), cols = this.#cols(k), rows = Math.ceil((this.#h * k) / TILE); let n = 0;
    for (let j = Math.max(0, Math.floor(oy / TILE)); j < rows && j * TILE < oy + vh; j++) for (let i = Math.max(0, Math.floor(ox / TILE)); i < cols && i * TILE < ox + vw; i++) { const t = set?.get(j * cols + i); if (!t || t.stale) n++; }
    return n;
  }
  /** Fills a rectangle with what is left of another zoom. */
  #stand(g: G2, old: number, S: number, ox: number, oy: number, x0: number, y0: number, x1: number, y1: number): void {
    const set = this.#sets.get(old); if (!set?.size) return; const cols = this.#cols(old), f = S / old, size = TILE * f; g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
    for (let j = Math.max(0, Math.floor((y0 + oy) / size)); j * size < y1 + oy; j++) for (let i = Math.max(0, Math.floor((x0 + ox) / size)); i < cols && i * size < x1 + ox; i++) { const t = set.get(j * cols + i); if (t) { t.used = this.#tick; g.drawImage(t.el, i * size - ox, j * size - oy, t.el.width * f, t.el.height * f); } }
    g.restore();
  }
  /** Makes one tile next to the view, for the next pan. Returns false when there is nothing to do. */
  ahead(k: number, ox: number, oy: number, vw: number, vh: number): boolean {
    const set = this.#sets.get(k) ?? new Map<number, Tile>(); this.#sets.set(k, set);
    const cols = this.#cols(k), rows = Math.ceil((this.#h * k) / TILE), i0 = Math.max(0, Math.floor(ox / TILE) - 1), i1 = Math.min(cols - 1, Math.floor((ox + vw) / TILE) + 1), j0 = Math.max(0, Math.floor(oy / TILE) - 1), j1 = Math.min(rows - 1, Math.floor((oy + vh) / TILE) + 1);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > this.#max) return false;
    // What is in view first, then the ring round it.
    for (const ring of [false, true]) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const seen = i * TILE < ox + vw && (i + 1) * TILE > ox && j * TILE < oy + vh && (j + 1) * TILE > oy; if (seen === ring) continue; const id = j * cols + i, t = set.get(id); if (!t || t.stale) { this.#make(set, id, k, i, j, t); return true; } if (seen) t.used = this.#tick; }
    return false;
  }
  #make(set: Map<number, Tile>, id: number, k: number, i: number, j: number, old?: Tile): Tile {
    const w = Math.min(TILE, this.#w * k - i * TILE), h = Math.min(TILE, this.#h * k - j * TILE);
    if (!old) this.#trim(k);
    const t: Tile = old ?? { ...makeCanvas(w, h, false), used: this.#tick, stale: false };
    t.stale = false; t.used = this.#tick; t.g.setTransform(1, 0, 0, 1, 0, 0); t.g.fillStyle = PAPER; t.g.fillRect(0, 0, w, h); t.g.setTransform(1, 0, 0, 1, -i * TILE, -j * TILE);
    this.#paint(t.g, k, (i * TILE) / k, (j * TILE) / k, (i * TILE + w) / k, (j * TILE + h) / k); set.set(id, t); return t;
  }
  #trim(k: number): void {
    let n = 0; for (const s of this.#sets.values()) n += s.size;
    if (n < this.#max) return;
    const all: [number, number, Tile][] = [];
    for (const [q, s] of this.#sets) for (const [id, t] of s) if (t.used !== this.#tick) all.push([q, id, t]);
    all.sort((a, b) => (a[0] === k ? 1 : 0) - (b[0] === k ? 1 : 0) || a[2].used - b[2].used);
    for (const [q, id, t] of all.slice(0, Math.max(1, n - this.#max + 1))) { dropCanvas(t.el); this.#sets.get(q)!.delete(id); }
  }
  /** Marks part of the ground as changed, in squares. */
  dirty(box?: Region['box']): void {
    if (this.#base) this.#base.stale = true;
    for (const [k, set] of this.#sets) for (const [id, t] of set) { const c = this.#cols(k), x = ((id % c) * TILE) / k, y = (((id / c) | 0) * TILE) / k, s = TILE / k; if (!box || (box[2] > x && box[3] > y && box[0] < x + s && box[1] < y + s)) t.stale = true; }
  }
  has(k: number): boolean { return (this.#sets.get(k)?.size ?? 0) > 0; }
  get count(): number { let n = 0; for (const s of this.#sets.values()) n += s.size; return n; }
  clear(): void { for (const s of this.#sets.values()) for (const t of s.values()) dropCanvas(t.el); this.#sets.clear(); if (this.#base) dropCanvas(this.#base.el); this.#base = null; }
}
