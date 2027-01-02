// The packed form of the book's ink art, and the way back. A picture is black ink on clear ground, one bit to a point (two in a few), so
// each bit is guessed from the 14 around it that are known already, and a range coder writes down only how far the guess was off. What the
// guesses start from was counted in all the pictures together (`Lore`), which is why a small portrait packs as well as a large plate.
// tools/art/ink.ts packs. The browser gets a PNG, made here without compression, so that its own decoder does the rest.

/** What is known of each of the 16,384 neighbourhoods: how likely ink is (the upper 12 bits), and how sure that is (the lower 4). */
export type Lore = Uint16Array;
export const NEAR = 1 << 14;
/** How far a guess moves after the n-th time that it was put to the test. */
export const STEP = Uint16Array.from({ length: 64 }, (_, n) => Math.floor(65536 / (n + 1.5)));
/** A guess is never quite sure: 0 and 65536 could not be written down. */
export const sure = (p: number): number => (p < 32 ? 32 : p > 65504 ? 65504 : p);

/** Ink (1) or paper (0) for each point, with 4 points of paper to the left and right of every row and 3 rows above. */
export function read(src: Uint8Array, w: number, h: number, lore: Lore, at = 0): { a: Uint8Array; at: number } {
  const row = w + 8, a = new Uint8Array(row * (h + 3)), p = new Uint16Array(NEAR), n = new Uint8Array(NEAR);
  for (let i = 0; i < NEAR; i++) { p[i] = sure((lore[i] >> 4) * 16 + 8); n[i] = lore[i] & 15; }
  let range = 0xffffffff, code = ((src[at] << 24) | (src[at + 1] << 16) | (src[at + 2] << 8) | src[at + 3]) >>> 0;
  at += 4;
  for (let y = 0; y < h; y++) {
    let i = (y + 3) * row + 4, c = 0, u = (a[i - row] << 2) | (a[i - row + 1] << 1), v = (a[i - 2 * row] << 2) | (a[i - 2 * row + 1] << 1);
    u >>= 1; v >>= 1;
    for (const end = i + w; i < end; i++) {
      u = ((u << 1) | a[i - row + 2]) & 31; v = ((v << 1) | a[i - 2 * row + 2]) & 31;
      const k = c | (u << 3) | (v << 8) | (a[i - 3 * row] << 13), was = p[k], cut = (range >>> 16) * was;
      if (code < cut) { range = cut; p[k] = sure(was + (((65536 - was) * STEP[n[k]]) >>> 16)); a[i] = 1; c = ((c << 1) | 1) & 7; }
      else { code -= cut; range -= cut; p[k] = sure(was - ((was * STEP[n[k]]) >>> 16)); c = (c << 1) & 7; }
      if (n[k] < 63) n[k]++;
      while (range < 0x1000000) { code = ((code << 8) | src[at++]) >>> 0; range = (range << 8) >>> 0; }
    }
  }
  return { a, at };
}

const CRC = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
/** A PNG with black ink in 2 or 4 steps of cover. `bits` are its rows, each with the filter byte 0 before it. */
function png(w: number, h: number, depth: number, bits: Uint8Array): Uint8Array<ArrayBuffer> {
  const BLOCK = 65535, blocks = Math.ceil(bits.length / BLOCK), steps = 1 << depth, body = 2 + 5 * blocks + bits.length + 4;
  const out = new Uint8Array(8 + 25 + (12 + 3 * steps) + (12 + steps) + (12 + body) + 12), view = new DataView(out.buffer);
  out.set([137, 80, 78, 71, 13, 10, 26, 10]);
  let at = 8;
  const part = (name: string, n: number, fill: (q: number) => void): void => {
    view.setUint32(at, n); for (let i = 0; i < 4; i++) out[at + 4 + i] = name.charCodeAt(i);
    fill(at + 8);
    let c = -1; for (let i = at + 4; i < at + 8 + n; i++) c = (c >>> 8) ^ CRC[(c ^ out[i]) & 255];
    view.setInt32(at + 8 + n, ~c); at += 12 + n;
  };
  part('IHDR', 13, (q) => { view.setUint32(q, w); view.setUint32(q + 4, h); out[q + 8] = depth; out[q + 9] = 3; });
  part('PLTE', 3 * steps, () => {});
  part('tRNS', steps, (q) => { for (let i = 0; i < steps; i++) out[q + i] = Math.round((255 * i) / (steps - 1)); });
  part('IDAT', body, (q) => {
    out[q++] = 0x78; out[q++] = 1;
    for (let i = 0; i < blocks; i++) { const l = Math.min(BLOCK, bits.length - i * BLOCK); out[q] = i === blocks - 1 ? 1 : 0; view.setUint16(q + 1, l, true); view.setUint16(q + 3, ~l & 65535, true); out.set(bits.subarray(i * BLOCK, i * BLOCK + l), q + 5); q += 5 + l; }
    let s = 1, t = 0; for (let i = 0; i < bits.length;) { const end = Math.min(bits.length, i + 3800); for (; i < end; i++) t += s += bits[i]; s %= 65521; t %= 65521; }
    view.setUint32(q, ((t << 16) | s) >>> 0);
  });
  part('IEND', 0, () => {});
  return out;
}

/** A packed picture as a PNG. */
export function unpack(src: Uint8Array, w: number, h: number, planes: number, lore: Lore): Uint8Array<ArrayBuffer> {
  const line = 1 + Math.ceil((w * planes) / 8), bits = new Uint8Array(line * h), row = w + 8;
  for (let k = 0, from = 0; k < planes; k++) {
    const got = read(src, w, h, lore, from), a = got.a; from = got.at;
    for (let y = 0; y < h; y++) { const q = (y + 3) * row + 4, o = y * line + 1; for (let x = 0; x < w; x++) if (a[q + x]) { const b = x * planes + k; bits[o + (b >> 3)] |= 128 >> (b & 7); } }
  }
  return png(w, h, planes, bits);
}
