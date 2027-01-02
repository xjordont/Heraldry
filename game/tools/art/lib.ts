// Shared by the art tools: where the approved pictures are, and how one becomes an ink mask.
import sharp from 'sharp';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Lore } from '../../src/ui/ink.ts';

export const GAME = join(import.meta.dirname, '../..');
export const REPO = join(GAME, '..');
export const INK = join(REPO, 'assets/art/ink');
export const CACHE = join(GAME, '.cache');

/** Ids of the approved pictures, which are their file names without '.png'. */
export function inkIds(): string[] {
  return readdirSync(INK).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();
}
/** Reads a picture, and refuses a Git LFS pointer. */
export function readPicture(path: string): Buffer {
  const b = readFileSync(path);
  if (b.length < 1000 && b.toString('latin1', 0, 40).startsWith('version https://git-lfs')) {
    throw new Error(`${path} is a Git LFS pointer. Run: git lfs pull --include="assets/art/ink/*,assets/art/cover/*"`);
  }
  return b;
}
export interface Mask { a: Buffer; w: number; h: number }

/** The ink of a transparent black drawing (its alpha), no longer than `long` on its long side. */
export async function inkMask(src: Buffer, long: number): Promise<Mask> {
  const { data, info } = await sharp(src).ensureAlpha().extractChannel('alpha')
    .resize(long, long, { fit: 'inside', kernel: 'lanczos3', withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
  return { a: data, w: info.width, h: info.height };
}
/**
 * Reduces an ink mask to `levels` values. With more than two, each pixel takes the nearest. With two, the threshold
 * moves from place to place until the output is as dark as the source over a few pixels around every point, so that
 * hatching finer than a pixel keeps its tone where one threshold would fill it or drop it. Lone specks are removed.
 */
export async function quantize(m: Mask, levels: number): Promise<Mask> {
  const { a, w, h } = m, out = Buffer.alloc(a.length);
  if (levels > 2) {
    const step = 255 / (levels - 1);
    for (let i = 0; i < a.length; i++) out[i] = Math.round(Math.round(a[i] / step) * step);
    return { a: out, w, h };
  }
  const want = await blur(a, w, h), limit = new Float32Array(a.length).fill(128), best = new Float32Array(a.length), miss = new Float32Array(a.length).fill(Infinity);
  const cut = (at: Float32Array): void => { for (let i = 0; i < a.length; i++) out[i] = a[i] >= at[i] ? 255 : 0; };
  for (let pass = 0, gain = 1; pass < 8; pass++, gain *= 0.75) {
    cut(limit);
    const got = await blur(out, w, h);
    for (let i = 0; i < a.length; i++) {
      const off = got[i] - want[i];
      if (Math.abs(off) < miss[i]) { miss[i] = Math.abs(off); best[i] = limit[i]; }
      limit[i] = Math.max(30, Math.min(225, limit[i] + gain * off));
    }
  }
  cut(best);
  const bit = Buffer.from(out);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = bit[i];
    let same = false;
    for (let dy = -1; dy <= 1 && !same; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
      if (bit[i + dy * w + dx] === v) { same = true; break; }
    }
    if (!same) out[i] = 255 - v;
  }
  return { a: out, w, h };
}
const blur = (a: Buffer, w: number, h: number): Promise<Buffer> =>
  sharp(a, { raw: { width: w, height: h, channels: 1 } }).blur(3).extractChannel(0).raw().toBuffer();

/** One encoded picture. `planes`: bits to a point. */
export interface Packed { id: string; w: number; h: number; planes: number; data: Buffer }
/**
 * The payload: 'HSA2', the index length (u32, little-endian), the index as JSON rows [id, w, h, offset, length, planes], what all the
 * pictures have in common (`Lore` in src/ui/ink.ts, u16, little-endian), and the pictures. The head and every picture are padded to a
 * multiple of 3 bytes, so each starts on a base64 boundary and the game can decode one picture without touching the rest. Offsets count
 * from the end of the head.
 */
export function joinPayload(list: Packed[], lore: Lore): Buffer {
  const pad = (n: number): number => (3 - (n % 3)) % 3;
  const blobs: Buffer[] = [], rows: [string, number, number, number, number, number][] = [];
  let at = 0;
  for (const p of list) {
    rows.push([p.id, p.w, p.h, at, p.data.length, p.planes]);
    blobs.push(p.data, Buffer.alloc(pad(p.data.length)));
    at += p.data.length + pad(p.data.length);
  }
  let json = JSON.stringify(rows);
  const known = Buffer.alloc(2 * lore.length);
  lore.forEach((v, i) => known.writeUInt16LE(v, 2 * i));
  json += ' '.repeat(pad(8 + json.length + known.length));
  const head = Buffer.alloc(8);
  head.write('HSA2', 'latin1');
  head.writeUInt32LE(json.length, 4);
  return Buffer.concat([head, Buffer.from(json, 'latin1'), known, ...blobs]);
}

/** Runs `f` over a list, `n` at a time, and keeps the order. */
export async function pool<T, R>(list: T[], n: number, f: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < list.length) { const i = next++; out[i] = await f(list[i], i); } }));
  return out;
}
/** A crop circle. cx is a fraction of the width, cy of the height, and r of the longer side. */
export interface Crop { cx: number; cy: number; r: number }
