// What the game lays over the map: where one can go, what one can hit, and what may answer. Each has its own ink pattern,
// so that several can lie on the same squares and still be told apart.
import type { Sq, State, Uid } from '../engine/types.ts';
import { cellPath, isAura, rim } from './objects.ts';
import type { Patterns } from './objects.ts';
import { haloText, INK, LABEL, PAPER, Pen, SOFT } from './pen.ts';
import type { G2, Pt } from './pen.ts';
import { hexagon, tag } from './pieces.ts';
import { exitRuns } from './signs.ts';
import type { LosLine, OverlayName, Overlays } from './types.ts';

export interface Name { x: number; y: number; w: number; h: number }
/** What a layer needs to draw. The context's unit is one square; `S` is device pixels a square, `d` device pixels for each CSS pixel. */
export interface Pad {
  g: G2; S: number; d: number; w: number; h: number; k: number; pats: Patterns;
  /** Middle and half side of a combatant as it stands on the board now, in squares. */
  spot(u: Uid): { x: number; y: number; r: number } | null;
  obj(id: number): { x: number; y: number; r: number } | null;
  /** Everyone on the board. */
  all(): readonly { x: number; y: number; r: number }[];
  /** Where the names over the pieces hang: their middle, half of their width, and half of their height. */
  names(): readonly Name[];
  /** Everything that lies on the ground. */
  lie(): readonly { x: number; y: number; r: number }[];
  /** True for a combatant whose outline is a hexagon, and for one of the player's own. */
  hex(u: Uid): boolean; own(u: Uid): boolean;
  /** Runs `f` with one unit for each device pixel; it gets a function from squares to those pixels. */
  px(f: (q: (n: number) => number) => void): void;
}
/** Overlays in the order in which they lie, with those under the pieces first. */
export const UNDER: readonly OverlayName[] = ['deploy', 'areas', 'exits', 'reach', 'range', 'area', 'forbid', 'marks'];
/** The path lies over chests and torches, but under the pieces. */
export const BETWEEN: readonly OverlayName[] = ['path'];
export const OVER: readonly OverlayName[] = ['threat', 'los', 'cover', 'targets', 'select', 'cursor'];

type Layer = (p: Pad) => void;
export type Compiled = { under?: Layer; over?: Layer };
const mid = (s: Sq, w: number): Pt => [(s % w) + 0.5, ((s / w) | 0) + 0.5];
const inches = (half: number): string => `${half % 2 ? (half / 2).toFixed(1) : half / 2}"`;

/** Strokes a path: paper first, so that it stands out from any ground. Widths are in CSS pixels. */
export function line(p: Pad, path: Path2D, w: number, o: { dash?: number[]; halo?: number; ink?: string; cap?: CanvasLineCap } = {}): void {
  const { g } = p, u = p.d / p.S; g.lineJoin = 'round'; g.lineCap = o.cap ?? 'butt';
  if (o.halo !== 0) { g.setLineDash([]); g.strokeStyle = PAPER; g.lineWidth = (w + 2 * (o.halo ?? 1.4)) * u; g.stroke(path); }
  g.setLineDash((o.dash ?? []).map((n) => n * u)); g.strokeStyle = o.ink ?? INK; g.lineWidth = w * u; g.stroke(path); g.setLineDash([]); g.lineCap = 'butt';
}
function fill(p: Pad, path: Path2D, name: Parameters<Patterns['get']>[1]): void { p.g.fillStyle = p.pats.get(p.g, name, p.k, p.d); p.g.fill(path); }
const text = (p: Pad, n = 11): number => Math.max(n * p.d, Math.min(p.S * 0.3, 15 * p.d));
/** A word on a slip of paper, or on black, with its middle at a square. */
export function slip(p: Pad, t: string, x: number, y: number, black = false, size = text(p)): void { p.px((q) => tag(p.g, t, q(x), q(y), size, p.d, black)); }
function cross(g: G2, x: number, y: number, r: number): void { g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); }
const topOf = (cells: readonly Sq[], w: number): Pt => { let y = 1e9, a = 1e9, b = -1; for (const s of cells) { const r = (s / w) | 0, x = s % w; if (r < y) { y = r; a = x; b = x; } else if (r === y) { a = Math.min(a, x); b = Math.max(b, x); } } return [(a + b + 1) / 2, y]; };
/** The point on the edge of a piece toward another point. */
const edge = (a: { x: number; y: number; r: number }, x: number, y: number, more = 0): Pt => { const dx = x - a.x, dy = y - a.y, l = Math.hypot(dx, dy) || 1, r = Math.min(a.r + more, l / 2); return [a.x + (dx / l) * r, a.y + (dy / l) * r]; };

/** How much of a slip with this middle and these halves lies on pieces, on names, and beyond the map. */
function covers(x: number, y: number, hw: number, hh: number, all: readonly { x: number; y: number; r: number }[], names: readonly Name[], w: number, h: number): number {
  const over = (a: number, b: number, c: number, e: number): number => Math.max(0, Math.min(x + hw, c) - Math.max(x - hw, a)) * Math.max(0, Math.min(y + hh, e) - Math.max(y - hh, b));
  return all.reduce((n, a) => n + over(a.x - a.r, a.y - a.r, a.x + a.r, a.y + a.r), 0) + 2 * names.reduce((n, a) => n + over(a.x - a.w, a.y - a.h, a.x + a.w, a.y + a.h), 0) + 3 * (4 * hw * hh - over(0, 0, w, h));
}
const least = (l: readonly Pt[], cost: (q: Pt) => number, step: number): Pt => { let best = l[0], n = Infinity; l.forEach((q, i) => { const c = cost(q) + i * step; if (c < n) { n = c; best = q; } }); return best; };
/** Where the length of a way stands at its end: beyond the last square, or beside it, wherever it covers no piece and no name. Of places that are equally free, the first counts. */
export function costAt(end: Pt, o: number, up: 1 | -1, hw: number, hh: number, all: readonly { x: number; y: number; r: number }[], names: readonly Name[], w: number, h: number): Pt {
  const side = o + hw * 0.75, y = o + hh * 0.3, low = o + hh * 1.05;
  return least(([[0, up * y], [0, -up * y], [side, 0], [-side, 0], [0, up * low], [0, -up * low], [side, up * o], [-side, up * o], [side, -up * o], [-side, -up * o]] as Pt[]).map(([a, b]) => [end[0] + a, end[1] + b]), (q) => covers(q[0], q[1], hw, hh, all, names, w, h), 0.004);
}
/** The place for the name of a range: on its upper edge as always, or elsewhere on its edge when a name would hide it there. */
export function rangeAt(first: Pt, cells: readonly Sq[], hw: number, hh: number, all: readonly { x: number; y: number; r: number }[], names: readonly Name[], w: number, h: number): Pt {
  const cost = (q: Pt): number => covers(q[0], q[1], hw, hh, all, names, w, h);
  if (cost(first) < 0.01) return first;
  const set = new Set(cells), rim: Pt[] = [];
  for (const s of cells) { const x = s % w, y = (s / w) | 0; if (y > 0 && !set.has(s - w)) rim.push([x + 0.5, y]); }
  for (const s of cells) { const x = s % w, y = (s / w) | 0; if (y < h - 1 && !set.has(s + w)) rim.push([x + 0.5, y + 1]); }
  return least([first, ...rim.sort((a, b) => Math.hypot(a[0] - first[0], a[1] - first[1]) - Math.hypot(b[0] - first[0], b[1] - first[1]))], cost, 0.004);
}
/** The middle of the longest stretch of an area's upper edges that no piece covers: the place for its name. */
function clear(p: Pad, cells: readonly Sq[], w: number): Pt {
  const set = new Set(cells), all = p.all(); let best: Pt = topOf(cells, w), most = -1;
  for (const y of new Set(cells.map((s) => (s / w) | 0))) {
    for (let x = 0; x < w; x++) {
      const on = (q: number): boolean => q < w && set.has(y * w + q) && !(y > 0 && set.has((y - 1) * w + q)) && !all.some((a) => a.x + a.r > q + 0.1 && a.x - a.r < q + 0.9 && a.y - a.r - 0.2 < y && a.y + a.r + 0.3 > y);
      if (!on(x)) continue; let e = x; while (on(e)) e++;
      if (e - x > most) { most = e - x; best = [(x + e) / 2, y]; } x = e;
    }
  }
  return best;
}
/** Where the name of an area covers no piece: over it, under it, or nowhere, for its outline and its pattern say enough beside a Hero. */
function apart(p: Pad, t: string, cells: readonly Sq[], w: number, h: number, size: number): Pt | null {
  const half = ((t.length * 0.27 + 0.5) * size) / p.S, high = (size * 0.8) / p.S, all = p.all(), [x, y] = clear(p, cells, w), low = Math.max(...cells.map((s) => (s / w) | 0)) + 1, foot = cells.filter((s) => ((s / w) | 0) === low - 1).map((s) => s % w), mid = (Math.min(...foot) + Math.max(...foot) + 1) / 2;
  const free = ([a, b]: Pt): boolean => b <= h && !all.some((u) => u.x + u.r * 0.9 > a - half && u.x - u.r * 0.9 < a + half && u.y + u.r * 0.9 > b - high && u.y - u.r * 0.9 < b + high);
  return ([[x, y], [mid, low]] as Pt[]).find(free) ?? null;
}
/** The outline of a piece itself: a ring, or the hexagon of a Monster. */
function around(p: Pad, a: { x: number; y: number; r: number }, hex: boolean, w: number, more = 0): void {
  const path = new Path2D(), r = a.r * 0.93 + more; if (hex) { hexagon(r * 1.07 + 0.01, a.x, a.y).forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y))); path.closePath(); } else path.arc(a.x, a.y, r, 0, 7);
  line(p, path, w, { halo: 1.8 });
}
/** A pennant on the upper edge of a chosen target. */
function flag(p: Pad, a: { x: number; y: number; r: number }): void {
  const { g } = p, u = p.d / p.S, h = Math.max(0.55, 13 * u), x = a.x + a.r * 0.55; let y = a.y - a.r * 0.72; g.lineJoin = 'round';
  // The name of the piece is drawn over the flag. The pole stands on its upper edge then, or the cloth would hang in the air.
  const n = p.names().find((q) => Math.abs(x - q.x) < q.w + 2 * u && y + h * 0.15 > q.y - q.h && y - h < q.y + q.h); if (n) y = n.y - n.h;
  const pole = new Path2D(); pole.moveTo(x, y + h * 0.15); pole.lineTo(x, y - h); line(p, pole, 2.2, { halo: 1.6 });
  g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + h * 0.95, y - h * 0.7); g.lineTo(x, y - h * 0.36); g.closePath(); g.lineWidth = 3.4 * u; g.strokeStyle = PAPER; g.stroke(); g.fillStyle = INK; g.fill();
}

type Makers = { [K in OverlayName]: (d: Overlays[K], w: number, h: number) => Compiled };
const MAKE: Makers = {
  reach(d, w, h) {
    const n = w * h, steps = [...new Set([...(d.steps ?? []), d.max])].filter((x) => x <= d.max).sort((a, b) => a - b), bands: Sq[][] = steps.map(() => []), all: Sq[] = [];
    for (let s = 0; s < n; s++) { const c = d.cost[s]; if (c === undefined || c < 0 || c > d.max) continue; all.push(s); if (c > 0) bands[steps.findIndex((x) => c <= x)].push(s); }
    const fills = bands.map((b) => cellPath(b, w)), rims = steps.map((x) => rim(all.filter((s) => d.cost[s] <= x), w, h, 0.05));
    return { under(p) {
      fills.forEach((f, i) => fill(p, f, i % 2 ? 'reach2' : 'reach'));
      rims.forEach((r, i) => (i === rims.length - 1 ? line(p, r, 2) : line(p, r, 1.3, { dash: [5, 3], halo: 1 })));
      if (p.S / p.d >= 40) p.px((q) => { const { g } = p, taken = p.all(); g.font = `600 ${Math.max(11 * p.d, p.S * 0.23).toFixed(1)}px ${LABEL}`; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; for (const s of all) { const x = s % w, y = (s / w) | 0; if (d.cost[s] > 0 && !taken.some((a) => Math.abs(a.x - x - 0.5) < a.r + 0.4 && Math.abs(a.y - y - 0.5) < a.r + 0.4)) haloText(g, inches(d.cost[s]), q(x + 0.88), q(y + 0.86), 1.8 * p.d); } });
      if (d.label && all.length) { const [x, y] = topOf(all, w); slip(p, d.label, x, y); }
    } };
  },
  path(d, w, h) {
    const o = (d.size ?? 1) / 2, pts = d.cells.map((s): Pt => [(s % w) + o, ((s / w) | 0) + o]), end = pts[pts.length - 1], prev = pts[pts.length - 2] ?? end;
    return { under(p) {
      if (pts.length < 2) return;
      const { g } = p, u = p.d / p.S, dx = end[0] - prev[0], dy = end[1] - prev[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, head = Math.max(0.34, 9 * u), way = new Path2D();
      way.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; way.arcTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.2); } way.lineTo(end[0] - ux * head * 0.7, end[1] - uy * head * 0.7);
      line(p, way, Math.max(3, (p.S / p.d) * 0.1), { cap: 'round', halo: 2 });
      const tip = new Path2D(); tip.moveTo(end[0] + ux * 0.12, end[1] + uy * 0.12); tip.lineTo(end[0] - ux * head - uy * head * 0.62, end[1] - uy * head + ux * head * 0.62); tip.lineTo(end[0] - ux * head * 0.7, end[1] - uy * head * 0.7); tip.lineTo(end[0] - ux * head + uy * head * 0.62, end[1] - uy * head - ux * head * 0.62); tip.closePath();
      g.lineWidth = 4 * u; g.strokeStyle = PAPER; g.lineJoin = 'round'; g.stroke(tip); g.fillStyle = INK; g.fill(tip);
      // A tick across the line for each square, and the footprint at the end, where the piece will stand.
      const ticks = new Path2D(); for (let i = 1; i < pts.length - 1; i++) { const X = pts[i + 1][0] - pts[i - 1][0], Y = pts[i + 1][1] - pts[i - 1][1], m = Math.hypot(X, Y) || 1, q = Math.max(0.13, 4 * u); ticks.moveTo(pts[i][0] - (Y / m) * q, pts[i][1] + (X / m) * q); ticks.lineTo(pts[i][0] + (Y / m) * q, pts[i][1] - (X / m) * q); } line(p, ticks, 1.4, { halo: 0 });
      const foot = new Path2D(); foot.rect(end[0] - o + 0.04, end[1] - o + 0.04, 2 * o - 0.08, 2 * o - 0.08); line(p, foot, 2.2, { halo: 1.4 });
      for (const i of d.bad ?? []) if (pts[i]) slip(p, '!', pts[i][0], pts[i][1], true);
    }, over(p) { if (d.cost && pts.length > 1) { const size = text(p, 12), hw = ((d.cost.length * 0.27 + 0.5) * size) / p.S, hh = (size * 0.72) / p.S; slip(p, d.cost, ...costAt(end, o, end[1] - prev[1] > 0.01 ? 1 : -1, hw, hh, [...p.all(), ...p.lie()], p.names(), w, h), true, size); } } };
  },
  range(d, w, h) { const r = rim(d.cells, w, h, 0.02, 0.35); return { under(p) { line(p, r, 2.2, { dash: [9, 5], halo: 1.8 }); }, over(p) { if (d.label && d.cells.length) { const size = text(p); slip(p, d.label, ...rangeAt(clear(p, d.cells, w), d.cells, ((d.label.length * 0.27 + 0.5) * size) / p.S, (size * 0.72) / p.S, p.all(), p.names(), w, h)); } } }; },
  area(d, w, h) {
    const f = cellPath(d.cells, w), r = rim(d.cells, w, h, 0.03, 0.22);
    return { under(p) { fill(p, f, d.sure ? 'areaSure' : 'area'); line(p, r, 3, { halo: 1.6 }); if (d.from !== undefined) { const [x, y] = mid(d.from, w), { g } = p; g.beginPath(); g.arc(x, y, Math.max(0.2, 5 * (p.d / p.S)), 0, 7); g.lineWidth = 3 * (p.d / p.S); g.strokeStyle = PAPER; g.stroke(); g.fillStyle = INK; g.fill(); } }, over(p) {
      line(p, r, 2.4, { halo: 1.8 });
      for (const u of d.units ?? []) { const a = p.spot(u); if (!a) continue; const own = p.own(u); around(p, a, p.hex(u), own ? 4 : 2.6, 0.05); if (own && p.S / p.d >= 20) slip(p, '!', a.x + a.r * 0.82, a.y - a.r * 0.4, true, text(p, 12)); }
      if (d.label && d.cells.length) slip(p, d.label, ...clear(p, d.cells, w)); } };
  },
  los(d, w) { return { over(p) { for (const l of d) los(p, l, w); } }; },
  cover(d, w) { return { over(p) { for (const u of d.units ?? []) { const a = p.spot(u); if (a) half(p, a.x + a.r * 0.9, a.y + a.r * 0.34); } for (const s of d.cells ?? []) { const [x, y] = mid(s, w); half(p, x, y); } } }; },
  threat(d) {
    return { over(p) { const { g } = p, u = p.d / p.S; for (const { from, to } of d) {
      const a = p.spot(from), b = p.spot(to); if (!a || !b) continue; const s = edge(a, b.x, b.y), e = edge(b, a.x, a.y, 0.06), dx = e[0] - s[0], dy = e[1] - s[1], l = Math.hypot(dx, dy); if (l < 0.05) continue;
      // A bent blade that grows toward its victim, and ends in a point.
      const bend = Math.min(0.9, l * 0.16) * ((from & 1) * 2 - 1), nx = -dy / l, ny = dx / l, cx = (s[0] + e[0]) / 2 + nx * bend, cy = (s[1] + e[1]) / 2 + ny * bend, n = 14, wide = Math.max(0.066, 1.9 * u), left: Pt[] = [], right: Pt[] = [], cut = Math.min(0.32, Math.max(0.24, 7 * u) / l);
      for (let i = 0; i <= n; i++) { const t = (i / n) * (1 - cut), q = 1 - t, x = q * q * s[0] + 2 * q * t * cx + t * t * e[0], y = q * q * s[1] + 2 * q * t * cy + t * t * e[1], tx = 2 * q * (cx - s[0]) + 2 * t * (e[0] - cx), ty = 2 * q * (cy - s[1]) + 2 * t * (e[1] - cy), m = Math.hypot(tx, ty) || 1, v = wide * (0.12 + 0.88 * t); left.push([x - (ty / m) * v, y + (tx / m) * v]); right.push([x + (ty / m) * v, y - (tx / m) * v]); if (i === n) { left.push([x - (ty / m) * wide * 2.4, y + (tx / m) * wide * 2.4]); right.push([x + (ty / m) * wide * 2.4, y - (tx / m) * wide * 2.4]); } }
      g.beginPath(); [...left, e, ...right.reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 3 * u; g.strokeStyle = PAPER; g.stroke(); g.fillStyle = INK; g.fill();
    } } };
  },
  targets(d, w) {
    const pick = new Set((d.picked ?? []).filter((x): x is number => typeof x === 'number')), sq = new Set((d.picked ?? []).filter((x): x is { sq: Sq } => typeof x !== 'number').map((x) => x.sq));
    const cells = (d.cells ?? []).filter((s) => !sq.has(s));
    return { under(p) { if (!cells.length) return; const path = new Path2D(), a = 0.12, l = 0.24; for (const s of cells) { const x = s % w, y = (s / w) | 0; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const X = x + (i ? 1 - a : a), Y = y + (j ? 1 - a : a), sx = i ? -1 : 1, sy = j ? -1 : 1; path.moveTo(X + sx * l, Y); path.lineTo(X, Y); path.lineTo(X, Y + sy * l); } } line(p, path, 1.7, { halo: 1.2 }); },
      over(p) { const wide = Math.max(2.6, Math.min(4, (p.S / p.d) * 0.09)); for (const u of new Set([...(d.units ?? []), ...pick])) { const a = p.spot(u); if (!a) continue; around(p, a, p.hex(u), pick.has(u) ? wide * 1.6 : wide, 0.06); aim(p, a.x, a.y, a.r, pick.has(u)); if (pick.has(u)) flag(p, a); } for (const o of d.objects ?? []) { const a = p.obj(o); if (a) aim(p, a.x, a.y, a.r, false); } for (const s of sq) { const [x, y] = mid(s, w); aim(p, x, y, 0.46, true); } } };
  },
  forbid(d, w) {
    return { under(p) { if (!d.cells?.length) return; const path = new Path2D(); for (const s of d.cells) { const [x, y] = mid(s, w); path.moveTo(x - 0.17, y - 0.17); path.lineTo(x + 0.17, y + 0.17); path.moveTo(x + 0.17, y - 0.17); path.lineTo(x - 0.17, y + 0.17); } line(p, path, 1.6, { halo: 1.3, ink: INK }); },
      // The picture fades, and the outline, which tells the side, stays as it is.
      over(p) { const { g } = p; for (const id of d.units ?? []) { const a = p.spot(id); if (!a) continue; const r = a.r * 0.7; g.beginPath(); if (p.hex(id)) { hexagon(r * 1.1, a.x, a.y).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } else g.arc(a.x, a.y, r, 0, 7); g.fillStyle = 'rgba(252,250,245,.74)'; g.fill(); } } };
  },
  deploy(d, w, h) {
    const of = (c?: Sq[]): { f: Path2D; r: Path2D; r2: Path2D } | null => (c?.length ? { f: cellPath(c, w), r: rim(c, w, h, 0.1, 0), r2: rim(c, w, h, 0.26, 0) } : null), a = of(d.yours), b = of(d.rival), c = of(d.both), name = (p: Pad, cells: Sq[], t: string): void => {
      // On the open side of the zone, outside it, and where nobody stands: whoever is placed there stays in sight.
      const u = p.d / p.S; if (p.S / p.d < 9) return;
      const [x, y] = topOf(cells, w), low = ((Math.max(...cells) / w) | 0) + 1, xs = cells.map((s) => s % w), hw = (t.length * 3.3 + 6) * u, hh = (text(p) / p.S) * 0.6 + 2 * u, up = y > h - low, Y = up ? y - hh : low + hh, a = Math.min(...xs) + hw, b = Math.max(...xs) + 1 - hw;
      const over = (X: number): number => p.all().filter((o) => Math.abs(o.x - X) < o.r + hw && Math.abs(o.y - Y) < o.r + hh).length;
      let best = x, least = over(x); for (let k = 1; least && k <= w * 2; k++) for (const X of [x - k / 2, x + k / 2]) if (X >= a && X <= b) { const n = over(X); if (n < least) { least = n; best = X; } }
      slip(p, t, best, Y);
    };
    return { under(p) {
      const W = Math.max(3, (p.S / p.d) * 0.15);
      if (a) { fill(p, a.f, 'deploy'); line(p, a.r, W, { halo: 0 }); }
      if (b) { fill(p, b.f, 'deploy'); line(p, b.r, Math.max(1, W * 0.22), { halo: 0 }); line(p, b.r2, Math.max(1, W * 0.22), { halo: 0 }); }
      if (c) { fill(p, c.f, 'deploy'); line(p, c.r, W, { halo: 0 }); line(p, c.r, W * 0.4, { halo: 0, ink: PAPER, dash: [W * 2, W * 2] }); }
    }, over(p) { if (d.yours?.length) name(p, d.yours, 'Your start'); if (d.rival?.length) name(p, d.rival, 'Rival start'); if (d.both?.length) name(p, d.both, 'Either start'); } };
  },
  /** The arrows and the outline. The name is written over the view by index.ts, for where it has room depends on the view. */
  exits(d, w, h) {
    const runs = d.map(({ cells }) => ({ r: rim(cells, w, h, 0.08, 0), arrows: exitRuns(cells, w, h) }));
    return { under(p) { const { g } = p, u = p.d / p.S; for (const e of runs) { line(p, e.r, 1.5, { dash: [3, 3], halo: 0 }); const a = Math.max(0.42, 9 * u); for (const { x, y, dx, dy } of e.arrows) { g.beginPath(); const t = (f: number, s: number): Pt => [x + dx * f * a + dy * s * a, y + dy * f * a + dx * s * a]; [t(-1.3, -0.24), t(0.1, -0.24), t(0.1, -0.72), t(1, 0), t(0.1, 0.72), t(0.1, 0.24), t(-1.3, 0.24)].forEach(([X, Y], i) => (i ? g.lineTo(X, Y) : g.moveTo(X, Y))); g.closePath(); g.lineWidth = 3 * u; g.strokeStyle = PAPER; g.stroke(); g.fillStyle = INK; g.fill(); } } } };
  },
  areas(d, w, h) { const a = d.map((x) => ({ r: rim(x.cells, w, h, 0.05, 0.2), cells: x.cells, label: x.label })); return { under(p) { for (const x of a) line(p, x.r, 2.4, { dash: [1.5, 4], halo: 1.2, cap: 'round' }); }, over(p) { for (const x of a) if (x.cells.length) slip(p, x.label, ...clear(p, x.cells, w)); } }; },
  marks(d, w) { return { under(p) { p.px((q) => { const { g } = p; g.font = `700 ${text(p, 10).toFixed(1)}px ${LABEL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const m of d) { const [x, y] = mid(m.sq, w); haloText(g, m.text, q(x), q(y), 1.8 * p.d); } }); } }; },
  dark() { return {}; },
  select(id) { return { over(p) { const a = p.spot(id); if (a) corners(p, a.x, a.y, a.r - 0.02, Math.max(1.6, Math.min(3.4, (p.S / p.d) * 0.08))); } }; },
  cursor(s, w) { return { over(p) { if (s < 0) return; const path = new Path2D(); path.rect(s % w, (s / w) | 0, 1, 1); line(p, path, 4.6, { halo: 2.4 }); line(p, path, 1.6, { halo: 0, ink: PAPER, dash: [4, 4] }); } }; },
};
export const compile = <K extends OverlayName>(name: K, d: Overlays[K], w: number, h: number): Compiled => MAKE[name](d, w, h);

/** Corner brackets round a piece. */
function corners(p: Pad, x: number, y: number, r: number, w: number): void { const path = new Path2D(), l = Math.max(r * 0.42, 6 * (p.d / p.S)); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { path.moveTo(x + i * r - i * l, y + j * r); path.lineTo(x + i * r, y + j * r); path.lineTo(x + i * r, y + j * r - j * l); } line(p, path, w, { halo: 1.8 }); }
/** Four points that aim at a piece. A chosen target has them in solid black and closer. */
function aim(p: Pad, x: number, y: number, r: number, picked: boolean): void {
  const { g } = p, u = p.d / p.S, a = Math.max(0.2, 5.5 * u) * (picked ? 1.35 : 1), o = r + (picked ? -0.02 : 0.05);
  g.beginPath(); for (const [dx, dy] of [[0.7071, 0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071], [0.7071, -0.7071]]) { const X = x + dx * o, Y = y + dy * o, w = a * 0.62; g.moveTo(X, Y); g.lineTo(X + dx * a - dy * w, Y + dy * a + dx * w); g.lineTo(X + dx * a + dy * w, Y + dy * a - dx * w); g.closePath(); }
  g.lineJoin = 'round'; g.lineWidth = 4 * u; g.strokeStyle = PAPER; g.stroke(); g.lineWidth = 1.5 * u; g.strokeStyle = INK; g.fillStyle = picked ? INK : PAPER; g.fill(); g.stroke();
}
/** A shield, half black: Cover, where there is no room for the word. */
function half(p: Pad, x: number, y: number): void { const { g } = p, r = Math.max(5 * (p.d / p.S), Math.min(0.19, 8.5 * (p.d / p.S))), u = p.d / p.S, s = new Path2D(); s.moveTo(x - r, y - r); s.lineTo(x + r, y - r); s.lineTo(x + r, y + r * 0.2); s.quadraticCurveTo(x + r * 0.8, y + r, x, y + r * 1.3); s.quadraticCurveTo(x - r * 0.8, y + r, x - r, y + r * 0.2); s.closePath(); g.lineWidth = 4 * u; g.strokeStyle = PAPER; g.stroke(s); g.fillStyle = PAPER; g.fill(s); g.save(); g.clip(s); g.fillStyle = INK; g.fillRect(x - r, y - r, r, r * 3); g.restore(); g.lineWidth = 1.4 * u; g.strokeStyle = INK; g.stroke(s); }

function los(p: Pad, l: LosLine, w: number): void {
  const { g } = p, u = p.d / p.S, of = (x: Uid | { sq: Sq }): { x: number; y: number; r: number } | null => { if (typeof x !== 'number') { const [X, Y] = mid(x.sq, w); return { x: X, y: Y, r: 0 }; } return p.spot(x); }, A = of(l.from), B = of(l.to); if (!A || !B) return;
  // From edge to edge of the pieces, so that their letters stay in sight.
  const a = edge(A, B.x, B.y, A.r ? 0.02 : 0), b = edge(B, A.x, A.y, B.r ? 0.02 : 0);
  let stop: Pt | null = null;
  if (typeof l.blocked === 'number') { const m = mid(l.blocked, w), dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((m[0] - a[0]) * dx + (m[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); stop = [a[0] + dx * t, a[1] + dy * t]; } else if (l.blocked) stop = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const main = new Path2D(); main.moveTo(...a); main.lineTo(...(stop ?? b)); line(p, main, 2, { dash: [7, 4], halo: 1.6 });
  if (stop) { const rest = new Path2D(); rest.moveTo(...stop); rest.lineTo(...b); line(p, rest, 1.2, { dash: [2, 4], halo: 1, ink: SOFT }); }
  const r = Math.max(0.11, 3 * u); for (const e of [a, b]) { g.beginPath(); g.arc(e[0], e[1], r + 1.6 * u, 0, 7); g.fillStyle = PAPER; g.fill(); g.beginPath(); g.arc(e[0], e[1], r, 0, 7); g.fillStyle = INK; g.fill(); }
  if (stop) { const q = Math.max(0.24, 6 * u); for (const [ink, k] of [[PAPER, 7], [INK, 3.4]] as const) { g.beginPath(); cross(g, stop[0], stop[1], q); g.lineCap = 'round'; g.lineWidth = k * u; g.strokeStyle = ink; g.stroke(); g.lineCap = 'butt'; } }
  if (l.cover) slip(p, 'Cover', a[0] + (b[0] - a[0]) * 0.62, a[1] + (b[1] - a[1]) * 0.62, false, text(p, 9.5));
}

/** Zones and Auras of the state, under the pieces, and their names over them. A Zone that hurts has the book's grey with its sign; one that does not has only an outline. They end at solid rock. */
export function zoneLayer(s: State, solid: (sq: Sq) => boolean = () => false): Required<Compiled> {
  const { w, h } = s.map, on = s.zones.filter((z) => z.cells.length && !(z.light && !z.hazard && !z.name)).map((z) => { const cells = z.cells.filter((c) => !solid(c)); return { z, cells, aura: isAura(z), f: cellPath(cells, w), r: rim(cells, w, h, 0.04, 0.4) }; }).filter((x) => x.cells.length);
  return { under(p) { for (const { z, aura, f, r } of on) { if (z.hazard) fill(p, f, 'hazard'); else if (z.light) fill(p, f, 'light'); line(p, r, aura ? 1.4 : 1.8, { dash: aura ? [6, 3, 1.5, 3] : [8, 3, 2, 3], halo: 1.2 }); } },
    over(p) { for (const { z, aura, cells } of on) if (z.name && p.S / p.d >= (aura ? 30 : 15)) { const size = text(p, 10), at = apart(p, z.name, cells, w, h, size); if (at) slip(p, z.name, ...at, false, size); } } };
}
