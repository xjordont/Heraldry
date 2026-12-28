// Things on the board that are neither ground nor combatants: chests, objectives, lights, markers, Zones, Auras, and Darkness.
import type { Obj, Sq, State, Zone } from '../engine/types.ts';
import { darkMap } from '../engine/space.ts';
import { loops } from './cells.ts';
import { INK, LABEL, makeCanvas, PAPER } from './pen.ts';
import type { G2, Pt } from './pen.ts';
import { gem, hexagon } from './pieces.ts';

const TAU = Math.PI * 2;
const poly = (g: G2, p: Pt[]): void => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };

/** `chest`: a Strongbox, flat and bound with iron. `coffer`: any other chest, with a round lid, so that a prize is not taken for treasure. */
export type Shape = 'chest' | 'coffer' | 'objective' | 'light' | 'marker' | 'bag' | 'weapon' | 'shield' | 'stone' | 'entry';
/** Which drawing an object gets, from its kind and name. */
export function shapeOf(o: Pick<Obj, 'kind' | 'key' | 'name'>): Shape {
  const t = `${o.kind} ${o.key} ${o.name}`.toLowerCase();
  if (o.kind === 'entry') return 'entry';
  // What somebody dropped is no treasure.
  if (o.kind === 'item' && /^wpn\./.test(o.key)) return 'weapon';
  if (o.kind === 'item' && /^(shd|shield)\./.test(o.key)) return 'shield';
  if (/strongbox/.test(t)) return 'chest';
  if (/chest|coffer|casket/.test(t)) return 'coffer';
  if (/light|torch|lantern|brazier|fire|candle|lamp/.test(t)) return 'light';
  if (/satchel|bag|pack|loot|item|supply|supplies|crate/.test(t)) return 'bag';
  if (/marker|token|trap|clue|track/.test(t)) return 'marker';
  if (/stone|totem|altar|idol|shrine|obelisk/.test(t)) return 'stone';
  return 'objective';
}
const rank = (s: Shape): number => (s === 'chest' ? 2 : s === 'weapon' || s === 'shield' ? 0 : 1);
/** The map draws its own doors. That of a Secondary Objective stands in a wall, and has a marker (11674). How things lie in their squares: one in the middle, several side by side with the Strongbox last and so on top, and all a little lower where a gravestone stands. */
export function heaps(objs: readonly (Pick<Obj, 'kind' | 'key' | 'name' | 'sq' | 'held' | 'gone'> & { x?: Obj['x'] })[], w: number, graves: readonly Pt[] = []): { shape: Shape; x: number; y: number; dx: number; dy: number; size: number; nth: number; of: number; /** A face-down token lies under it. */ token?: true }[] {
  const by = new Map<Sq, (Pick<Obj, 'kind' | 'key' | 'name'> & { x?: Obj['x'] })[]>(), dug = new Set(graves.map(([x, y]) => Math.floor(y) * w + Math.floor(x)));
  for (const o of objs) if (!o.gone && o.held < 0 && o.sq >= 0 && (o.kind !== 'door' || (o.x?.sec && !o.x.open))) by.set(o.sq, [...(by.get(o.sq) ?? []), o]);
  return [...by].flatMap(([sq, all0]) => {
    // The marker of a Monster Entry has said where the prize goes. Beside the prize it is only in the way.
    const some = all0.filter((x) => x.kind !== 'entry'), l = (some.length ? some : all0).map(shapeOf);
    // Two of one kind look like one: three things at most are drawn, and the one that matters most is always among them.
    const all = l.sort((a, b) => rank(a) - rank(b)).slice(-3), n = all.length, grave = dug.has(sq);
    return all.map((shape, i) => ({ shape, x: sq % w, y: Math.floor(sq / w), dx: (i - (n - 1) / 2) * (n > 2 ? 0.26 : 0.4) + (grave && n < 2 ? 0.14 : 0), dy: grave ? 0.18 : 0, size: n > 1 ? 0.68 : grave ? 0.8 : 1, nth: i, of: n, ...(i === n - 1 && some.some((x) => x.x?.token) ? { token: true as const } : {}) }));
  });
}
/** The face-down token under a treasure: a small counter with a question mark, at its lower right. */
export function drawToken(g: G2, p: number, d: number): void {
  const x = p * 0.27, y = p * 0.25, r = Math.max(p * 0.17, 5.5 * d);
  g.setLineDash([]); g.beginPath(); g.arc(x, y, r + 1.6 * d, 0, TAU); g.fillStyle = PAPER; g.fill(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = INK; g.fill();
  g.fillStyle = PAPER; g.font = `700 ${r * 1.6}px "Source Sans 3", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', x, y + r * 0.08);
}
/** Draws an object with its middle at the origin. `p`: device pixels a square. */
export function drawObject(g: G2, shape: Shape, p: number, d: number): void {
  const r = p * 0.36, w = Math.max(1.3 * d, p * 0.035), box = (x: number, y: number, a: number, b: number, fill: string): void => { g.beginPath(); g.rect(x, y, a, b); g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = w; g.stroke(); };
  g.lineJoin = 'round'; g.setLineDash([]);
  if (shape !== 'objective') { g.beginPath(); g.arc(0, 0, p * 0.44, 0, TAU); g.fillStyle = PAPER; g.globalAlpha = 0.88; g.fill(); g.globalAlpha = 1; }
  if (shape === 'chest') {
    box(-r, -r * 0.78, r * 2, r * 1.56, PAPER); g.fillStyle = INK; g.fillRect(-r, -r * 0.24, r * 2, r * 0.26); for (const x of [-0.62, 0.62]) g.fillRect(x * r - w * 0.7, -r * 0.78, w * 1.4, r * 1.56); g.fillRect(-r * 0.2, -r * 0.36, r * 0.4, r * 0.56); g.fillStyle = PAPER; g.fillRect(-r * 0.06, -r * 0.14, r * 0.12, r * 0.2);
  } else if (shape === 'coffer') {
    g.beginPath(); g.moveTo(-r, r * 0.8); g.lineTo(-r, -r * 0.12); g.bezierCurveTo(-r, -r * 1.12, r, -r * 1.12, r, -r * 0.12); g.lineTo(r, r * 0.8); g.closePath(); g.fillStyle = PAPER; g.fill(); g.strokeStyle = INK; g.lineWidth = w; g.stroke();
    g.fillStyle = INK; g.fillRect(-r, -r * 0.16, r * 2, Math.max(w, r * 0.12)); g.beginPath(); g.arc(0, 0, r * 0.24, 0, TAU); g.fill();
  } else if (shape === 'light') {
    g.strokeStyle = INK; g.lineWidth = w; g.beginPath(); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, e = i % 2 ? 0.98 : 1.2; g.moveTo(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74); g.lineTo(Math.cos(a) * r * e, Math.sin(a) * r * e); } g.stroke();
    g.beginPath(); g.moveTo(0, -r * 0.62); g.quadraticCurveTo(r * 0.62, r * 0.02, r * 0.3, r * 0.42); g.quadraticCurveTo(0, r * 0.66, -r * 0.3, r * 0.42); g.quadraticCurveTo(-r * 0.62, r * 0.02, 0, -r * 0.62); g.fillStyle = INK; g.fill(); g.beginPath(); g.moveTo(0, -r * 0.1); g.quadraticCurveTo(r * 0.24, r * 0.2, 0, r * 0.4); g.quadraticCurveTo(-r * 0.24, r * 0.2, 0, -r * 0.1); g.fillStyle = PAPER; g.fill();
  } else if (shape === 'bag') {
    g.beginPath(); g.moveTo(-r * 0.3, -r * 0.42); g.quadraticCurveTo(-r * 1.05, r * 0.1, -r * 0.62, r * 0.76); g.lineTo(r * 0.62, r * 0.76); g.quadraticCurveTo(r * 1.05, r * 0.1, r * 0.3, -r * 0.42); g.closePath(); g.fillStyle = PAPER; g.fill(); g.strokeStyle = INK; g.lineWidth = w; g.stroke(); g.lineWidth = w * 1.8; g.beginPath(); g.moveTo(-r * 0.42, -r * 0.42); g.lineTo(r * 0.42, -r * 0.42); g.stroke(); g.lineWidth = w; g.beginPath(); g.moveTo(-r * 0.3, -r * 0.5); g.lineTo(-r * 0.46, -r * 0.86); g.lineTo(0, -r * 0.7); g.lineTo(r * 0.46, -r * 0.86); g.lineTo(r * 0.3, -r * 0.5); g.stroke();
  } else if (shape === 'weapon') {
    // A sword on its side, whatever the weapon is: point up at the right.
    g.save(); g.rotate(Math.PI / 4); const b = r * 0.2; poly(g, [[-b, r * 0.42], [-b, -r * 0.86], [0, -r * 1.2], [b, -r * 0.86], [b, r * 0.42]]); g.fillStyle = PAPER; g.fill(); g.strokeStyle = INK; g.lineWidth = w; g.stroke();
    g.fillStyle = INK; g.fillRect(-r * 0.56, r * 0.4, r * 1.12, Math.max(w * 1.6, r * 0.18)); g.fillRect(-Math.max(w, r * 0.1), r * 0.5, Math.max(w * 2, r * 0.2), r * 0.5); g.beginPath(); g.arc(0, r * 1.06, Math.max(w * 1.4, r * 0.17), 0, TAU); g.fill(); g.restore();
  } else if (shape === 'shield') {
    g.beginPath(); g.moveTo(-r * 0.76, -r * 0.8); g.lineTo(r * 0.76, -r * 0.8); g.lineTo(r * 0.76, 0); g.quadraticCurveTo(r * 0.66, r * 0.66, 0, r); g.quadraticCurveTo(-r * 0.66, r * 0.66, -r * 0.76, 0); g.closePath(); g.fillStyle = PAPER; g.fill(); g.strokeStyle = INK; g.lineWidth = w * 1.3; g.stroke(); g.lineWidth = w; g.beginPath(); g.moveTo(0, -r * 0.8); g.lineTo(0, r); g.moveTo(-r * 0.76, -r * 0.1); g.lineTo(r * 0.76, -r * 0.1); g.stroke();
  } else if (shape === 'marker') {
    box(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6, PAPER); g.beginPath(); g.arc(0, 0, r * 0.32, 0, TAU); g.fillStyle = INK; g.fill();
  } else if (shape === 'stone') {
    poly(g, [[-r * 0.52, r * 0.9], [-r * 0.6, -r * 0.4], [0, -r], [r * 0.6, -r * 0.4], [r * 0.52, r * 0.9]]); g.fillStyle = PAPER; g.fill(); g.strokeStyle = INK; g.lineWidth = w * 1.3; g.stroke(); g.lineWidth = w; g.beginPath(); g.moveTo(0, -r * 0.5); g.lineTo(0, r * 0.4); g.moveTo(-r * 0.24, -r * 0.2); g.lineTo(r * 0.24, r * 0.1); g.stroke();
  } else if (shape === 'entry') {
    // Where Monsters come from: their hexagon, open, with an arrow that points out of it.
    poly(g, hexagon(r * 1.08)); g.fillStyle = PAPER; g.fill(); g.strokeStyle = INK; g.lineWidth = w; g.setLineDash([w * 2.2, w * 1.6]); g.stroke(); g.setLineDash([]);
    poly(g, [[0, r * 0.62], [r * 0.46, r * 0.04], [r * 0.16, r * 0.04], [r * 0.16, -r * 0.56], [-r * 0.16, -r * 0.56], [-r * 0.16, r * 0.04], [-r * 0.46, r * 0.04]]); g.fillStyle = INK; g.fill();
  } else gem(g, 0, 0, r * 1.02, d, false);
}

/* -------------------------------------------------------------- patterns */

export type PatternName = 'reach' | 'reach2' | 'area' | 'areaSure' | 'hazard' | 'dark' | 'magic' | 'deploy' | 'light';
/** Patterns that repeat with each square (use them where one unit is one square), so that filling the board with one costs the same as filling a square. */
export class Patterns {
  #have = new Map<string, CanvasPattern>();
  get(g: G2, name: PatternName, k: number, d: number): CanvasPattern {
    const id = `${name}@${k}`, hit = this.#have.get(id); if (hit) return hit;
    if (this.#have.size > 60) this.#have.clear();
    const size = Math.max(4, k), { el, g: c } = makeCanvas(size, size);
    const lines = (n: number, w: number, ink: string, dir: 1 | -1): void => { c.strokeStyle = ink; c.lineWidth = w; c.lineCap = 'square'; c.beginPath(); for (let i = -n; i <= 2 * n; i++) { const x = (i * size) / n; if (dir > 0) { c.moveTo(x - 2, size + 2); c.lineTo(x + size + 2, -2); } else { c.moveTo(x - 2, -2); c.lineTo(x + size + 2, size + 2); } } c.stroke(); };
    const count = (gap: number): number => Math.max(1, Math.round(size / gap));
    switch (name) {
      case 'reach': case 'reach2': {
        // One dot in the middle of a square: larger than any dot of the ground, and with a halo.
        const r = Math.max(1.7 * d, size * (name === 'reach' ? 0.115 : 0.1)); c.beginPath(); c.arc(size / 2, size / 2, r + Math.max(1.3 * d, size * 0.045), 0, TAU); c.fillStyle = PAPER; c.fill(); c.beginPath(); c.arc(size / 2, size / 2, r, 0, TAU); if (name === 'reach') { c.fillStyle = INK; c.fill(); } else { c.lineWidth = Math.max(1.1 * d, size * 0.035); c.strokeStyle = INK; c.arc(size / 2, size / 2, r * 0.8, 0, TAU); c.stroke(); }
        break;
      }
      case 'area': lines(count(9 * d), Math.max(2.2 * d, size * 0.05), 'rgba(0,0,0,.5)', -1); break;
      case 'areaSure': lines(count(8 * d), Math.max(3 * d, size * 0.07), 'rgba(0,0,0,.72)', -1); break;
      case 'hazard': c.fillStyle = 'rgba(0,0,0,.13)'; c.fillRect(0, 0, size, size); if (size >= 12 * d) { c.font = `700 ${Math.max(10 * d, size * 0.36).toFixed(1)}px ${LABEL}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(0,0,0,.6)'; c.fillText('!', size * 0.5, size * 0.52); } break;
      case 'light': c.fillStyle = 'rgba(0,0,0,.03)'; c.fillRect(0, 0, size, size); break;
      case 'deploy': c.fillStyle = 'rgba(0,0,0,.07)'; c.fillRect(0, 0, size, size); break;
      case 'dark': c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(0, 0, size, size); lines(count(7 * d), Math.max(1.5 * d, size * 0.045), 'rgba(252,250,245,.62)', 1); break;
      case 'magic': c.fillStyle = 'rgba(0,0,0,.66)'; c.fillRect(0, 0, size, size); lines(count(7 * d), Math.max(1.2 * d, size * 0.035), 'rgba(252,250,245,.6)', 1); lines(count(7 * d), Math.max(1.2 * d, size * 0.035), 'rgba(252,250,245,.6)', -1); break;
    }
    const p = g.createPattern(el, 'repeat')!; p.setTransform(new DOMMatrix([1 / size, 0, 0, 1 / size, 0, 0])); this.#have.set(id, p); return p;
  }
  clear(): void { this.#have.clear(); }
}

/** Squares as one path of long rectangles, in squares. */
export function cellPath(cells: Iterable<Sq>, w: number): Path2D {
  const p = new Path2D(), a = [...new Set(cells)].sort((x, y) => x - y);
  for (let i = 0; i < a.length;) { let j = i + 1; while (j < a.length && a[j] === a[j - 1] + 1 && a[j] % w) j++; p.rect(a[i] % w, (a[i] / w) | 0, j - i, 1); i = j; }
  return p;
}
/** The outline of a set of squares with round corners, pulled in by `inset` squares. */
export function rim(cells: Iterable<Sq>, w: number, h: number, inset = 0, round = 0.18): Path2D {
  const p = new Path2D();
  for (const loop of loops(w, h, cells)) {
    const n = loop.length, c = loop.filter((q, i) => { const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n]; return !((a[0] === q[0] && q[0] === b[0]) || (a[1] === q[1] && q[1] === b[1])); }), m = c.length;
    const pts = c.map((q, i): Pt => { const a = c[(i + m - 1) % m], b = c[(i + 1) % m], ux = Math.sign(q[0] - a[0]), uy = Math.sign(q[1] - a[1]), vx = Math.sign(b[0] - q[0]), vy = Math.sign(b[1] - q[1]); return [q[0] + (-uy - vy) * inset, q[1] + (ux + vx) * inset]; });
    if (!round) { pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); continue; }
    const last = pts[m - 1], first = pts[0]; p.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2);
    for (let i = 0; i < m; i++) { const q = pts[i], b = pts[(i + 1) % m]; p.arcTo(q[0], q[1], (q[0] + b[0]) / 2, (q[1] + b[1]) / 2, round); }
    p.closePath();
  }
  return p;
}

/** Which squares lie in Darkness: the same that the rules use, so that every Light Source on the board lights the picture as well (783). */
export function darkness(s: State): { cells: Sq[]; magical: Sq[] } {
  const a = darkMap(s), cells: Sq[] = [], magical: Sq[] = [];
  if (a) for (let i = 0; i < a.length; i++) if (a[i] === 1) cells.push(i); else if (a[i] === 2) magical.push(i);
  return { cells, magical };
}
export const isAura = (z: Zone): boolean => z.on !== undefined && z.on >= 0;
