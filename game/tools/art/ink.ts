// Packs ink into the form that src/ui/ink.ts reads: a guess for each point from its neighbours, and a range coder for the rest.
import { NEAR, STEP, sure, type Lore } from '../../src/ui/ink.ts';

/** Ink (1) or paper (0) of one plane of a mask, framed as read() frames it. */
function framed(a: Uint8Array, w: number, h: number, bit: number): Uint8Array {
  const row = w + 8, out = new Uint8Array(row * (h + 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[(y + 3) * row + 4 + x] = (a[y * w + x] >> bit) & 1;
  return out;
}
/** Walks a plane in the order of read(), with the neighbourhood of each point. */
function walk(f: Uint8Array, w: number, h: number, see: (k: number, ink: number) => void): void {
  const row = w + 8;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y + 3) * row + 4 + x, r = (o: number): number => (f[i + o - 2] << 4) | (f[i + o - 1] << 3) | (f[i + o] << 2) | (f[i + o + 1] << 1) | f[i + o + 2];
    // Left of the first column read() knows of no ink, and neither does the frame.
    see((f[i - 3] << 2) | (f[i - 2] << 1) | f[i - 1] | (r(-row) << 3) | (r(-2 * row) << 8) | (f[i - 3 * row] << 13), f[i]);
  }
}
/** A mask of steps from 0 to 2 ** planes - 1. */
export interface Ink { a: Uint8Array; w: number; h: number; planes: number }

/** Counts all pictures together. */
export function learn(list: Iterable<Ink>): Lore {
  const no = new Float64Array(NEAR), yes = new Float64Array(NEAR), out = new Uint16Array(NEAR);
  for (const m of list) for (let k = m.planes - 1; k >= 0; k--) walk(framed(m.a, m.w, m.h, k), m.w, m.h, (q, ink) => { if (ink) yes[q]++; else no[q]++; });
  for (let i = 0; i < NEAR; i++) {
    const n = no[i] + yes[i], p = (yes[i] + 0.4) / (n + 0.8);
    out[i] = (Math.max(1, Math.min(4094, Math.floor(p * 4096))) << 4) | (n > 400 ? 14 : n > 40 ? 8 : n > 4 ? 3 : 1);
  }
  return out;
}

/** Packs a picture: its planes one after the other, the coarse one first. */
export function pack(m: Ink, lore: Lore): Buffer {
  const out: number[] = [];
  for (let k = m.planes - 1; k >= 0; k--) {
    const p = new Uint16Array(NEAR), n = new Uint8Array(NEAR);
    for (let i = 0; i < NEAR; i++) { p[i] = sure((lore[i] >> 4) * 16 + 8); n[i] = lore[i] & 15; }
    let low = 0, range = 0xffffffff; const from = out.length;
    const carry = (): void => { for (let i = out.length - 1; i >= from; i--) { if (out[i] === 255) out[i] = 0; else { out[i]++; return; } } };
    const shift = (): void => { out.push(Math.floor(low / 0x1000000)); low = (low % 0x1000000) * 256; };
    walk(framed(m.a, m.w, m.h, k), m.w, m.h, (q, ink) => {
      const was = p[q], cut = (range >>> 16) * was;
      if (ink) { range = cut; p[q] = sure(was + (((65536 - was) * STEP[n[q]]) >>> 16)); }
      else { low += cut; if (low >= 0x100000000) { low -= 0x100000000; carry(); } range -= cut; p[q] = sure(was - ((was * STEP[n[q]]) >>> 16)); }
      if (n[q] < 63) n[q]++;
      while (range < 0x1000000) { shift(); range = (range << 8) >>> 0; }
    });
    for (let i = 0; i < 4; i++) shift();
  }
  return Buffer.from(out);
}
