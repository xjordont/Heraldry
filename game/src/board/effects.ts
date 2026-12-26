// The strokes of a fight: slashes, blots, dice, and words, drawn from the score of play.ts for one moment in time.
import type { Uid } from '../engine/types.ts';
import { cellPath, rim } from './objects.ts';
import { line } from './overlays.ts';
import type { Pad } from './overlays.ts';
import { haloText, INK, LABEL, NAME, PAPER } from './pen.ts';
import type { G2, Pt } from './pen.ts';
import { rnd, rnd1 } from './noise.ts';
import type { Cue, Die } from './play.ts';

const TAU = Math.PI * 2;
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const out = (t: number): number => 1 - (1 - t) ** 3;
const ease = (t: number): number => t * t * (3 - 2 * t);
const share = (t: number, a: number, b: number): number => clamp((t - a) / Math.max(1e-6, b - a));

/** Where a piece is drawn while things happen to it: an offset in squares, a size, and how solid it is. */
export interface Pose { x: number; y: number; z: number | null; s: number; a: number }
export function pose(u: Uid, x: number, y: number, cues: readonly Cue[], t: number, spot: (u: Uid) => Pt | null, calm: boolean): Pose {
  const p: Pose = { x, y, z: null, s: 1, a: 1 };
  for (const c of cues) {
    if (t < c.t0 || t > c.t1 || (calm && (c.k === 'strike' || c.k === 'hit'))) continue;
    if (c.k === 'move' && c.u === u) {
      const n = c.way.length - 1, k = share(t, c.t0, c.t1), q = (c.how === 'walk' ? k : ease(k)) * n, i = Math.min(n - 1, Math.floor(q)), f = q - i, a = c.way[i], b = c.way[i + 1];
      p.x = a[0] + (b[0] - a[0]) * f; p.y = a[1] + (b[1] - a[1]) * f; p.z = c.z[0] + Math.round((c.z[1] - c.z[0]) * k);
      if (c.how === 'leap') p.s = 1 + 0.16 * Math.sin(Math.PI * k); else if (c.how === 'fall') p.s = 1 - 0.25 * Math.sin(Math.PI * k); else if (c.how === 'walk') p.y -= 0.05 * Math.abs(Math.sin(Math.PI * q));
    } else if (c.k === 'strike' && c.u === u && c.shape !== 'shot') {
      const e = spot(c.tg); if (!e) continue; const dx = e[0] - x, dy = e[1] - y, l = Math.hypot(dx, dy) || 1, back = share(t, c.t0, c.t0 + (c.hit - c.t0) * 0.45), go = share(t, c.t0 + (c.hit - c.t0) * 0.45, c.hit), home = share(t, c.hit, c.t1);
      const k = c.shape === 'spell' ? 0 : t < c.hit ? -0.12 * out(back) + 0.42 * go * go : 0.3 * (1 - out(home)); p.x += (dx / l) * k; p.y += (dy / l) * k;
    } else if (c.k === 'hit' && c.u === u) {
      const k = share(t, c.t0, c.t0 + (c.t1 - c.t0) * 0.3); if (k < 1) { const amp = (c.crit ? 0.16 : 0.1) * (1 - k); p.x += Math.sin(k * 26) * amp; p.y += Math.cos(k * 21) * amp * 0.6; }
    } else if (c.k === 'fade' && c.u === u) { const k = share(t, c.t0, c.t1); p.a = c.out ? 1 - k : k; if (!c.out) p.s = 0.7 + 0.3 * out(k); }
  }
  return p;
}

/** A crescent: the track of a blade. `k` 0 to 1 draws it, `gone` 0 to 1 takes its tail away. */
function crescent(g: G2, x: number, y: number, r: number, turn: number, k: number, gone: number, wide: number): void {
  const a0 = turn - 1.15 + 2.3 * gone, a1 = turn - 1.15 + 2.3 * k; if (a1 - a0 < 0.02) return; const n = 14, A: Pt[] = [], B: Pt[] = [], cx = x - Math.cos(turn) * r * 1.05, cy = y - Math.sin(turn) * r * 1.05, R = r * 1.15;
  for (let i = 0; i <= n; i++) { const f = i / n, a = a0 + (a1 - a0) * f, h = wide * Math.sin(Math.PI * Math.min(1, 0.1 + f * 0.9)) ** 0.8; A.push([cx + Math.cos(a) * (R + h), cy + Math.sin(a) * (R + h)]); B.push([cx + Math.cos(a) * (R - h * 0.35), cy + Math.sin(a) * (R - h * 0.35)]); }
  g.beginPath(); [...A, ...B.reverse()].forEach(([X, Y], i) => (i ? g.lineTo(X, Y) : g.moveTo(X, Y))); g.closePath();
}
const inked = (g: G2, u: number, halo = 3.4): void => { g.lineJoin = 'round'; g.lineWidth = halo * u; g.strokeStyle = PAPER; g.stroke(); g.fillStyle = INK; g.fill(); };

/** A blot of ink, thrown outward. */
export function blot(g: G2, x: number, y: number, r: number, seed: number, k: number): void {
  const n = 22; g.beginPath();
  for (let i = 0; i <= n; i++) { const j = i % n, a = (j / n) * TAU, e = r * (0.55 + 0.2 * rnd(seed, j) + (j % 3 === 0 ? 0.42 * rnd(seed, j, 2) : 0)) * k, X = x + Math.cos(a) * e, Y = y + Math.sin(a) * e; if (i) { const b = ((i - 0.5) / n) * TAU, m = r * 0.46 * k; g.quadraticCurveTo(x + Math.cos(b) * m, y + Math.sin(b) * m, X, Y); } else g.moveTo(X, Y); }
  for (let i = 0; i < 11; i++) { const a = rnd(seed, i, 7) * TAU, d = r * (0.85 + 0.75 * rnd(seed, i, 8)) * k, q = r * (0.035 + 0.08 * rnd(seed, i, 9)); g.moveTo(x + Math.cos(a) * d + q, y + Math.sin(a) * d); g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, q * 1.6, q, a, 0, TAU); }
}

/** Under reduced motion a stroke stands still for as long as it shows, at its strongest. */
export const still = (c: Cue, t: number): number => (c.k === 'strike' || c.k === 'burst' ? c.hit : t);
/** Strokes that lie on the ground, under the pieces. */
export function under(p: Pad, c: Cue, t: number): void {
  const { g } = p, u = p.d / p.S;
  if (c.k === 'splash') { const k = share(t, c.t0, c.t1); blot(g, c.at[0], c.at[1], c.r * 1.1, c.seed, 0.7 + 0.5 * out(Math.min(1, k * 3))); g.globalAlpha = 1 - ease(share(k, 0.45, 1)); g.fillStyle = INK; g.fill(); g.globalAlpha = 1; } else if (c.k === 'burst') {
    const k = t < c.hit ? 0.45 * share(t, c.t0, c.hit) : 1 - share(t, c.hit, c.t1); g.globalAlpha = k; g.fillStyle = p.pats.get(g, 'areaSure', p.k, p.d); g.fill(cellPath(c.cells, p.w)); g.globalAlpha = 1; line(p, rim(c.cells, p.w, p.h, 0.03, 0.22), 1.5 + 3 * k, { halo: 1 });
  } else if (c.k === 'ring') {
    const k = share(t, c.t0, c.t1), r = c.in ? c.r * (1.7 - 0.85 * ease(k)) : c.r * (0.7 + 0.75 * out(k)), n = 20, l = (c.in ? 0.18 + 0.14 * k : 0.34 * (1 - k)) * Math.max(1, c.r); g.beginPath(); for (let i = 0; i < n; i++) { const a = ((i + (c.in ? k : 0)) / n) * TAU; g.moveTo(c.at[0] + Math.cos(a) * r, c.at[1] + Math.sin(a) * r); g.lineTo(c.at[0] + Math.cos(a) * (r + l), c.at[1] + Math.sin(a) * (r + l)); } for (const [ink, w] of [[PAPER, 5], [INK, 2.4]] as const) { g.strokeStyle = ink; g.lineWidth = w * u; g.lineCap = 'round'; g.stroke(); } g.lineCap = 'butt';
  }
}
/** Strokes over the pieces. */
export function over(p: Pad, c: Cue, t: number): void {
  if (c.k !== 'strike') return;
  const { g } = p, u = p.d / p.S, a = p.spot(c.u), b = p.spot(c.tg); if (!a || !b) return;
  const dir = Math.atan2(b.y - a.y, b.x - a.x), k = share(t, c.hit - (c.hit - c.t0) * 0.34, c.hit + 30), gone = share(t, c.hit + 20, c.t1);
  if (c.shape === 'slash') { const turn = dir + (c.n % 2 ? 0.55 : -0.55), wide = Math.max(0.12, 3.4 * u) * (0.8 + 0.4 * b.r); crescent(g, b.x, b.y, b.r + 0.24, turn, out(k), gone, wide); inked(g, u); if (c.n % 2 === 0) { crescent(g, b.x + Math.cos(turn) * 0.12, b.y + Math.sin(turn) * 0.12, b.r + 0.02, turn, out(k), gone, wide * 0.35); inked(g, u, 1.6); } } else if (c.shape === 'thrust') {
    // A needle through the target.
    const L = b.r * 2 + 0.7, s = -b.r - 0.45 + (k - 1) * 0.9, e = s + L * Math.min(1, k * 1.2), st = s + L * gone, w = Math.max(0.09, 2.8 * u), X = Math.cos(dir), Y = Math.sin(dir); if (e - st > 0.05) { g.beginPath(); g.moveTo(b.x + X * st, b.y + Y * st); g.lineTo(b.x + X * (st + (e - st) * 0.6) - Y * w, b.y + Y * (st + (e - st) * 0.6) + X * w); g.lineTo(b.x + X * e, b.y + Y * e); g.lineTo(b.x + X * (st + (e - st) * 0.6) + Y * w, b.y + Y * (st + (e - st) * 0.6) - X * w); g.closePath(); inked(g, u); }
  } else if (c.shape === 'crush') {
    if (t < c.hit - 20) return; const q = share(t, c.hit - 20, c.t1), n = 11; g.beginPath(); for (let i = 0; i < n; i++) { const f = dir + Math.PI + (i / n) * TAU, r0 = b.r * (0.35 + 0.9 * out(q)), r1 = b.r * (0.6 + 1.15 * out(Math.min(1, q * 1.6))) * (i % 2 ? 0.82 : 1.1), w = 0.09 * (1 - q); g.moveTo(b.x + Math.cos(f - w) * r0, b.y + Math.sin(f - w) * r0); g.lineTo(b.x + Math.cos(f) * r1, b.y + Math.sin(f) * r1); g.lineTo(b.x + Math.cos(f + w) * r0, b.y + Math.sin(f + w) * r0); g.closePath(); } inked(g, u);
  } else {
    // An arrow, or a thread of ink that ends in a star.
    const from = c.shape === 'shot' ? 0.4 : 0.3, f = share(t, c.t0 + (c.hit - c.t0) * from, c.hit), dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; if (f <= 0 || t > c.hit + (c.t1 - c.hit) * 0.7) return;
    const X = dx / l, Y = dy / l, tip = f * l, tail = Math.max(0, tip - (c.shape === 'shot' ? 1.15 : Math.min(3.2, l * 0.7)) * (1 - 0.8 * gone));
    if (c.shape === 'shot') { g.beginPath(); g.moveTo(a.x + X * tail, a.y + Y * tail); g.lineTo(a.x + X * tip, a.y + Y * tip); for (const [ink, w] of [[PAPER, 5.4], [INK, 2.4]] as const) { g.strokeStyle = ink; g.lineWidth = w * u; g.stroke(); } const h = Math.max(0.26, 7 * u); g.beginPath(); g.moveTo(a.x + X * tip, a.y + Y * tip); g.lineTo(a.x + X * (tip - h) - Y * h * 0.45, a.y + Y * (tip - h) + X * h * 0.45); g.lineTo(a.x + X * (tip - h) + Y * h * 0.45, a.y + Y * (tip - h) - X * h * 0.45); g.closePath(); inked(g, u, 2.4); } else {
      const n = 16, A: Pt[] = [], B: Pt[] = []; for (let i = 0; i <= n; i++) { const q = i / n, s = tail + (tip - tail) * q, o = Math.sin(s * 3.1 + c.n) * 0.16 * Math.sin(Math.PI * q), w = Math.max(0.06, 1.8 * u) * q; A.push([a.x + X * s - Y * (o + w), a.y + Y * s + X * (o + w)]); B.push([a.x + X * s - Y * (o - w), a.y + Y * s + X * (o - w)]); }
      g.beginPath(); [...A, ...B.reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); inked(g, u); star(g, a.x + X * tip, a.y + Y * tip, Math.max(0.24, 7 * u) * (f < 1 ? 1 : 1 + 1.6 * out(gone)), 8, t * 0.01); inked(g, u, 2.6);
    }
  }
}
function star(g: G2, x: number, y: number, r: number, n: number, turn: number): void { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = turn + (i / (n * 2)) * TAU, e = i % 2 ? r * 0.36 : r; if (i) g.lineTo(x + Math.cos(a) * e, y + Math.sin(a) * e); else g.moveTo(x + Math.cos(a) * e, y + Math.sin(a) * e); } g.closePath(); }

/* ------------------------------------------------------- words, dice, and numbers, in device pixels */

/** Sides of a die's outline, and how large its number may be. */
const DIE: Record<number, { p: Pt[]; f: number; y: number }> = {
  4: { p: [[0, -1.12], [1.04, 0.72], [-1.04, 0.72]], f: 0.92, y: 0.2 }, 6: { p: [[-0.86, -0.86], [0.86, -0.86], [0.86, 0.86], [-0.86, 0.86]], f: 1.3, y: 0.06 }, 8: { p: [[0, -1.14], [0.98, 0], [0, 1.14], [-0.98, 0]], f: 1.08, y: 0.06 },
  10: { p: [[0, -1.12], [1.02, -0.08], [0.86, 0.42], [0, 1.02], [-0.86, 0.42], [-1.02, -0.08]], f: 1.02, y: 0.02 }, 12: { p: Array.from({ length: 5 }, (_, i): Pt => [Math.sin((i / 5) * TAU) * 1.08, -Math.cos((i / 5) * TAU) * 1.08]), f: 1.05, y: 0.1 }, 20: { p: Array.from({ length: 6 }, (_, i): Pt => [Math.sin((i / 6) * TAU) * 1.1, -Math.cos((i / 6) * TAU) * 1.1]), f: 1.1, y: 0.06 },
};
export function drawDie(g: G2, die: Die, x: number, y: number, r: number, d: number, bone: boolean, spin: number, face: number): void {
  const s = DIE[die.d] ?? DIE[20], w = Math.max(1.3 * d, r * 0.11); g.save(); g.translate(x, y); if (die.off) { g.scale(0.8, 0.8); g.globalAlpha *= 0.62; } g.rotate(spin); g.beginPath(); s.p.forEach(([a, b], i) => (i ? g.lineTo(a * r, b * r) : g.moveTo(a * r, b * r))); g.closePath(); g.lineJoin = 'round';
  g.lineWidth = w + 3.4 * d; g.strokeStyle = PAPER; g.stroke(); g.fillStyle = bone ? PAPER : INK; g.fill(); g.lineWidth = w; g.strokeStyle = INK; g.stroke();
  g.fillStyle = bone ? INK : PAPER; g.font = `700 ${(r * s.f * (face > 9 ? 0.92 : 1)).toFixed(1)}px ${LABEL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(face), 0, r * s.y);
  if (die.off) { g.beginPath(); g.moveTo(-r, r * 0.7); g.lineTo(r, -r * 0.7); for (const [ink, q] of [[bone ? PAPER : INK, w + 2 * d], [bone ? INK : PAPER, w]] as const) { g.strokeStyle = ink; g.lineWidth = q; g.stroke(); } } g.restore();
}

/** Left, top, right, and bottom in device pixels of the view. */
export type Box = [number, number, number, number];
type Seat = { x: number; y: number; r: number };
/** Where the words or dice of a cue have been put, from the middle of its piece: they stay there until they are over. */
export type Placed = WeakMap<Cue, { x: number; y: number }>;
/** The number of HP that a blow takes, in a blot of ink on the piece. */
export function splash(g: G2, c: Cue, t: number, d: number, S: number, at: (u: Uid) => Seat | null, calm: boolean): void {
  if (c.k !== 'hit') return; const a = at(c.u); if (!a) return; const k = share(t, c.t0, c.t1), size = Math.max(13 * d, Math.min(S * 0.42, 24 * d));
  g.save(); g.globalAlpha = 1 - share(k, 0.78, 1); g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = `-${c.n}`, f = size * (c.crit ? 1.7 : c.many ? 1.05 : 1.32), pop = calm ? 1 : 0.55 + 0.6 * out(Math.min(1, k * 9)) - 0.15 * share(k, 0.11, 0.24), y = a.y - (calm ? 0 : S * 0.1 * out(k)); g.font = `700 ${(f * pop).toFixed(1)}px ${LABEL}`; const w = g.measureText(text).width / 2;
  blot(g, a.x, y, Math.max(w, f * 0.6) * (c.many ? 1.35 : 1.75), c.t0 | 0, pop); g.lineWidth = 3 * d; g.lineJoin = 'round'; g.strokeStyle = PAPER; g.stroke(); g.fillStyle = INK; g.fill(); g.fillStyle = PAPER; g.fillText(text, a.x - f * 0.04, y + f * 0.05); g.restore();
}
/** Words and dice. Like the names on a map, each touches its own piece on the side where it covers the fewest others. At most two words a piece, the older on top. */
export function speak(g: G2, cues: readonly Cue[], t: number, d: number, S: number, at: (u: Uid) => Seat | null, calm: boolean, seats: readonly Box[], view: Box, placed: Placed): void {
  const size = Math.max(13 * d, Math.min(S * 0.42, 24 * d)), used: Box[] = [], lap = (a: Box, b: Box): number => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  /** Middle of a block of this size near a piece. `first`: the side to take when all are free, 0 above, 1 below, 2 left, 3 right. */
  const find = (c: Cue, a: Seat, w: number, h: number, first: number[]): Pt => {
    const old = placed.get(c), gap = 5 * d; let best: Pt = [a.x, a.y], least = Infinity;
    if (old) best = [Math.max(view[0] + w / 2 + 3 * d, Math.min(view[2] - w / 2 - 3 * d, a.x + old.x)), Math.max(view[1] + h / 2 + 3 * d, Math.min(view[3] - h / 2 - 3 * d, a.y + old.y))]; else {
      const spots: Pt[] = []; for (const far of [0, 1.1, 2.3]) for (const s of first) { const q = far * S; spots.push(s === 0 ? [a.x, a.y - a.r - gap - h / 2 - q] : s === 1 ? [a.x, a.y + a.r + gap + h / 2 + q] : [a.x + (s === 2 ? -1 : 1) * (a.r + gap + w / 2 + q), a.y]); }
      spots.forEach(([X, Y], n) => {
        const x = Math.max(view[0] + w / 2 + 3 * d, Math.min(view[2] - w / 2 - 3 * d, X)), y = Math.max(view[1] + h / 2 + 3 * d, Math.min(view[3] - h / 2 - 3 * d, Y)), b: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
        let cost = n * S * S * 0.09 + (Math.abs(X - x) + Math.abs(Y - y)) * S * 0.3; for (const s of seats) cost += lap(b, s); for (const s of used) cost += lap(b, s) * 3; if (cost < least) { least = cost; best = [x, y]; }
      });
      placed.set(c, { x: best[0] - a.x, y: best[1] - a.y });
    }
    used.push([best[0] - w / 2, best[1] - h / 2, best[0] + w / 2, best[1] + h / 2]); return best;
  };
  /** A short pointer from what stands apart to its piece. */
  const point = (a: Seat, x: number, y: number, w: number, h: number): void => { const X = Math.max(x - w / 2, Math.min(x + w / 2, a.x)), Y = Math.max(y - h / 2, Math.min(y + h / 2, a.y)), l = Math.hypot(a.x - X, a.y - Y), k = 1 - (a.r * 1.04) / l; if (l < a.r * 1.04 + 9 * d) return; for (const [ink, m] of [[PAPER, 4.5], [INK, 1.6]] as const) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + (a.x - X) * k, Y + (a.y - Y) * k); g.lineWidth = m * d; g.strokeStyle = ink; g.stroke(); } };
  // Of somebody whom the view has left, nothing is said at its edge.
  const here = (u: Uid): boolean => { const a = at(u); return !!a && a.x > view[0] - a.r && a.y > view[1] - a.r && a.x < view[2] + a.r && a.y < view[3] + a.r; };
  g.save(); g.textBaseline = 'middle';
  const words = new Map<Uid, Extract<Cue, { k: 'word' }>[]>(); for (const c of cues) if (c.k === 'word' && here(c.u)) words.set(c.u, [...(words.get(c.u) ?? []), c]);
  for (const [u, all] of words) {
    const a = at(u)!, two = all.sort((x, y) => x.t0 - y.t0).slice(-2), sizes = two.map((c) => (c.loud ? size * 1.12 : size * 0.94)), wide = Math.max(...two.map((c, i) => { g.font = `700 ${sizes[i].toFixed(1)}px ${LABEL}`; return g.measureText(c.text).width; })), line = size * 1.24, side = two[0].side;
    const [x, y] = find(two[0], a, wide, line, side < 0 ? [2, 0, 1, 3] : side > 0 ? [3, 0, 1, 2] : [0, 2, 3, 1]), up = y <= a.y; if (two[1]) placed.set(two[1], { x: x - a.x, y: y - a.y });
    point(a, x, y, wide, line); g.textAlign = 'center';
    two.forEach((c, i) => { const k = share(t, c.t0, c.t1), pop = calm ? 1 : 0.6 + 0.4 * out(Math.min(1, k * 7)), row = up ? i - (two.length - 1) : i; g.globalAlpha = 1 - share(k, 0.78, 1); g.font = `700 ${(sizes[i] * pop).toFixed(1)}px ${LABEL}`; haloText(g, c.text, x, y + row * line, 3 * d); });
  }
  for (const c of cues) {
    if (c.k !== 'dice') continue; const a = at(c.u); if (!a || !here(c.u)) continue;
    const n = c.dice.length, r = Math.max(12 * d, Math.min(S * 0.33, 20 * d)) * (n > 6 ? 0.8 : 1), gap = r * 2.35, note = size * 0.95; g.font = `700 ${note.toFixed(1)}px ${LABEL}`;
    const w = n * gap + (c.note ? g.measureText(c.note).width + r * 0.4 : 0), [x, y] = find(c, a, w, r * 2.3, c.side < 0 ? [2, 1, 3, 0] : c.side > 0 ? [3, 1, 2, 0] : [1, 2, 3, 0]), landed = calm ? 1 : share(t, c.t0, c.land); g.globalAlpha = 1 - share(share(t, c.t0, c.t1), 0.78, 1); point(a, x, y, w, r * 2.3);
    c.dice.forEach((die, i) => { const q = clamp(landed * 1.15 - i * 0.03), roll = q < 1 && !calm, hop = roll ? Math.abs(Math.sin(q * Math.PI * 2.4)) * (1 - q) * r * 2 : 0; drawDie(g, die, x - w / 2 + gap * (i + 0.5) + (roll ? (1 - q) * r * rnd1(i, 4) * 2 : 0), y - hop, r, d, c.bone, roll ? (1 - q) * (5 + i) * (i % 2 ? 1 : -1) : 0, roll ? 1 + Math.floor(rnd(i, Math.floor(t / 45)) * die.d) : die.r); });
    if (c.note && landed >= 1) { g.font = `700 ${note.toFixed(1)}px ${LABEL}`; g.textAlign = 'left'; haloText(g, c.note, x - w / 2 + n * gap + r * 0.2, y, 2.6 * d); }
  }
  g.restore();
}

/** A title across the map: a new round or phase. */
export function banner(g: G2, c: Cue, t: number, d: number, box: { x: number; y: number; w: number; h: number }, calm: boolean): void {
  if (c.k !== 'banner') return; const k = share(t, c.t0, c.t1), a = Math.min(1, calm ? 1 : k * 8) * (1 - share(k, 0.8, 1)), size = Math.min(44 * d, box.w * 0.11), h = size * 1.55, y = box.y + box.h * 0.3, x = box.x + box.w / 2;
  g.save(); g.globalAlpha = a; g.fillStyle = PAPER; g.fillRect(box.x, y - h / 2, box.w, h); g.fillStyle = INK; for (const s of [-1, 1]) { g.fillRect(box.x, y + (s * h) / 2 - 1.5 * d, box.w, 3 * d); g.fillRect(box.x, y + s * (h / 2 - 5 * d) - 0.5 * d, box.w, d); }
  g.font = `600 ${size.toFixed(1)}px ${NAME}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.text, x, y + size * 0.04); g.restore();
}
