// Seeded integer randomness. Four 32-bit streams (setup, dice, Random Determination, cosmetics), no floating point in results.
import type { Rng, Stream } from './types.ts';

/** One step of a 32-bit mixer: advances `state` by a constant and scrambles it (splitmix32). */
export function next32(r: Rng, st: Stream): number {
  const a = (r[st] = (r[st] + 0x9e3779b9) | 0);
  let t = a ^ (a >>> 16);
  t = Math.imul(t, 0x21f0aaad);
  t ^= t >>> 15;
  t = Math.imul(t, 0x735a2d97);
  return (t ^ (t >>> 15)) >>> 0;
}
/** Uniform integer from 1 to n, by rejection, so that every face is exactly as likely. */
export function die(r: Rng, st: Stream, n: number): number {
  const lim = 4294967296 - (4294967296 % n);
  let x = next32(r, st);
  while (x >= lim) x = next32(r, st);
  return (x % n) + 1;
}
export function makeRng(seed: number): Rng {
  const mix = (k: number): number => {
    const r = { setup: (seed ^ Math.imul(k, 0x9e3779b1)) | 0, dice: 0, rd: 0, cos: 0 };
    next32(r, 'setup');
    return next32(r, 'setup') | 0;
  };
  return { setup: mix(1), dice: mix(2), rd: mix(3), cos: mix(4) };
}
/** Smallest listed die that can number every option, for 100 options or fewer (2.6.3). `G.rd` rolls digits for more. */
export const rdDie = (n: number): number => [2, 3, 4, 6, 8, 10, 12, 20, 100].find((d) => d >= n) ?? 100;
