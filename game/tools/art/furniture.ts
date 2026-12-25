// Writes data/art/furniture.json: the book's small vector ornaments as SVG paths, from the same formulas and measures as
// typst/templates/system.typ. One unit is one point in the book.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAME, REPO } from './lib.ts';

/** `ink` is filled with ink. `cut`, if any, is a line of width `w` drawn over it in paper. `stretch`: made to be stretched sideways. */
export interface Ornament { box: [x: number, y: number, w: number, h: number]; ink: string; cut?: { d: string; w: number }; stretch?: true }

const r = (x: number): string => String(Math.round(x * 100) / 100);
type P = [number, number];
const poly = (pts: P[], close = true): string => `M${pts.map(([x, y]) => `${r(x)} ${r(y)}`).join('L')}${close ? 'Z' : ''}`;
const lozenge = (cx: number, cy: number, d: number): string => poly([[cx, cy - d / 2], [cx + d / 2, cy], [cx, cy + d / 2], [cx - d / 2, cy]]);

/** #let brush: a hand-inked stroke with tapered ends and a slightly uneven edge. */
function brush(w: number, weight: number, seed: number): Ornament {
  const n = Math.max(12, Math.trunc(w / 6)), top: P[] = [], bottom: P[] = [];
  for (let i = 0; i <= n; i++) {
    const x = (w * i) / n, t = Math.max(0, Math.min(1, Math.min(x, w - x) / (0.06 * w))) ** 0.55;
    top.push([x, weight - (weight / 2) * t * (1 + 0.16 * Math.sin(i * 1.71 + seed) + 0.08 * Math.sin(i * 0.53 + seed * 2))]);
    bottom.push([x, weight + (weight / 2) * t * (1 + 0.14 * Math.sin(i * 1.29 + seed + 1.3) + 0.08 * Math.sin(i * 0.41 + seed))]);
  }
  return { box: [0, 0, w, 2 * weight], ink: poly([...top, ...bottom.reverse()]), stretch: true };
}
/** #let shield-curve */
function heater(w: number, h: number, x: number, y: number): string {
  const p = (a: number, b: number): string => `${r(x + a)} ${r(y + b)}`;
  return `M${p(0, 0)}L${p(w, 0)}L${p(w, h * 0.42)}C${p(w, h * 0.78)} ${p(w * 0.62, h * 0.9)} ${p(w * 0.5, h)}C${p(w * 0.38, h * 0.9)} ${p(0, h * 0.78)} ${p(0, h * 0.42)}Z`;
}
/** #let shield at the folio's size, with its engraved inner line. */
function shield(w: number): Ornament {
  const h = w * 1.18, k = w * 0.1;
  return { box: [0, 0, w, h], ink: heater(w, h, 0, 0), cut: { d: heater(w - 2 * k, h - 2.3 * k, k, k), w: 0.45 } };
}
/** #let corner, top left. Turn it for the other three. */
function corner(s: number): Ornament {
  const bar = (x0: number, y0: number, x1: number, y1: number): string => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  return {
    box: [-2.5, -2.5, s + 2.5, s + 2.5],
    ink: [bar(-0.6, -0.6, s - 3, 0.6), bar(-0.6, -0.6, 0.6, s - 3), bar(3, 2.8, s * 0.62, 3.2), bar(2.8, 3, 3.2, s * 0.62), lozenge(0, 0, 5), lozenge(s - 2, 0, 3.4), lozenge(0, s - 2, 3.4)].join(''),
  };
}
/** #let thumb-tab, as on a right-hand page: a pennant that points inward from the right edge. */
function tab(w: number, h: number): Ornament {
  const k = 4.5;
  return {
    box: [0, 0, w, h],
    ink: poly([[w, 0], [k, 0], [0, k], [0, h - k], [k, h], [w, h]]),
    cut: { d: poly([[w, 1.8], [k + 0.6, 1.8], [1.8, k + 0.6], [1.8, h - k - 0.6], [k + 0.6, h - 1.8], [w, h - 1.8]], false), w: 0.45 },
  };
}

export function writeFurniture(): void {
  const page = (JSON.parse(readFileSync(join(REPO, 'config/design_tokens.json'), 'utf8')) as { page: Record<string, number> }).page;
  const slot = (page.height_pt - page.bottom_margin_pt - 12 - 0.4 * 72) / 15;
  const column = (page.width_pt - page.inside_margin_pt - page.outside_margin_pt - page.column_gap_pt) / 2;
  const all: Record<string, Ornament> = {
    lozenge: { box: [0, 0, 6, 6], ink: lozenge(3, 3, 6) },
    shield: shield(23),
    corner: corner(26),
    tab: tab(page.outside_margin_pt - page.thumb_tab_clearance_pt, slot - 3),
    'brush-title': brush(column, 2.2, 1), // under a section title
    'brush-head': brush(column, 2.4, 3), // along the top of a black header band
    'brush-foot': brush(column, 2.4, 5), // under the last row of a table
    'brush-stat': brush(column, 2, 7), // under a stat bar
    'brush-short': brush(70, 1.6, 2), // either side of a flourish, and beside a number shield
  };
  writeFileSync(join(GAME, 'data/art/furniture.json'), `{\n${Object.entries(all).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify({ ...v, box: v.box.map((x) => Number(r(x))) })}`).join(',\n')}\n}\n`);
}
