// Deterministic roughness. Everything the board draws by hand comes from these functions and a seed that is a name,
// so the same map is the same drawing on every device. Never use this for rules.

/** 32-bit hash of a name. */
export function seedOf(name: string): number {
  let x = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) x = Math.imul(x ^ name.charCodeAt(i), 0x01000193);
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12;
  return x >>> 0;
}
/** A number from 0 to 1 for a seed and up to three whole numbers. */
export function rnd(seed: number, a = 0, b = 0, c = 0): number {
  let x = (seed ^ Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca77) ^ Math.imul(c | 0, 0xc2b2ae3d)) | 0;
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; x = Math.imul(x, 0x297a2d39); x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}
/** The same, from -1 to 1. */
export const rnd1 = (seed: number, a = 0, b = 0, c = 0): number => rnd(seed, a, b, c) * 2 - 1;

const ease = (t: number): number => t * t * (3 - 2 * t);
/** Smooth noise from -1 to 1. Neighbouring points move together, so lines that cross a boundary still meet. */
export function noise(seed: number, x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j);
  const a = rnd1(seed, i, j), b = rnd1(seed, i + 1, j), c = rnd1(seed, i, j + 1), d = rnd1(seed, i + 1, j + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
