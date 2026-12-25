// The 38 battlefields (10.4, Appendix A, and Appendix B): the book's own map figures snapped to squares and completed from each
// scenario's text, and every printed distance as a constraint. Every number is read from the manuscript line that prints it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapSpec, Oddity } from '../../src/data/gen.ts';
import { TAG } from '../../src/engine/types.ts';
import type { Sq } from '../../src/engine/types.ts';
import { assemble, boardIds, isFail, lay, pack, Rnd, setupChoices, verify } from '../../src/setup/mapgen.ts';
import type { Piece } from '../../src/setup/mapgen.ts';
import { discCells, KINDS, rectCells, TYPE_NAMES } from '../../src/setup/terrain.ts';
import { fail, GAME, loadCtx, REPO, writeJson } from '../lib/index.ts';
import type { Ctx, ExtractModule } from '../lib/index.ts';
import type { Kind } from '../../src/setup/terrain.ts';

/* ----------------------------------------------------------------- the drawing */

type Pt = [number, number];
interface Drawn {
  id: string; kind: string; status: MapSpec['elements'][number]['class']; lines: number[]; label?: string;
  shape?: string; rect?: [number, number, number, number]; g?: number[] | Pt[]; at?: Pt; sz?: string; edges?: string[]; mode?: string;
}
interface Figure { fig: string; board_line: number; board_in?: number; elements: Drawn[]; undrawn?: { what: string; why: string; lines: number[] }[]; ambiguities?: string[] }
interface Figures { scenarios: Record<string, Figure>; appendix: Record<string, Figure> }

/** Squares whose centres a drawn shape covers, with ties rounded outward (2.6). A shape always keeps at least one square. */
export function snap(e: Drawn, n: number): Sq[] {
  const square = (x: number, y: number): Sq => Math.min(n - 1, Math.max(0, Math.floor(y))) * n + Math.min(n - 1, Math.max(0, Math.floor(x)));
  const box = (x0: number, y0: number, x1: number, y1: number): Sq[] => {
    const lo = (v: number): number => Math.ceil(v - 0.5); const hi = (v: number): number => Math.floor(v - 0.5);
    const a = lo(x0), b = lo(y0), c = hi(x1), d = hi(y1);
    return c < a || d < b ? [square((x0 + x1) / 2, (y0 + y1) / 2)] : rectCells(n, n, a, b, c - a + 1, d - b + 1);
  };
  if (e.at) {
    const k = e.sz === 'H' ? 3 : e.sz === 'L' ? 2 : 1; const [x, y] = e.at;
    return k === 1 ? [square(x, y)] : rectCells(n, n, Math.round(x - k / 2), Math.round(y - k / 2), k, k);
  }
  if (e.rect) return box(...e.rect);
  const g = e.g ?? [];
  if (e.shape === 'circ' || e.shape === 'circle') { const [cx, cy, r] = g as number[]; const c = discCells(n, n, Math.round(cx * 2), Math.round(cy * 2), Math.max(2, Math.round(r * 2))); return c.length ? c : [square(cx, cy)]; }
  if (e.shape === 'rect') return box(...(g as [number, number, number, number]));
  if (e.shape === 'poly') {
    const p = g as Pt[]; const out: Sq[] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let inside = false; const px = x + 0.5, py = y + 0.5;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > py) !== (p[j][1] > py) && px < ((p[j][0] - p[i][0]) * (py - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
      if (inside) out.push(y * n + x);
    }
    return out;
  }
  const out = new Set<Sq>(); const p = g as Pt[];
  for (let i = 1; i < p.length; i++) for (let t = 0; t <= 60; t++) out.add(square(p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * t) / 60, p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * t) / 60));
  return [...out].sort((a, b) => a - b);
}

/* ------------------------------------------------------------------- the text */

const WORDS: Record<string, number> = { one: 1, a: 1, an: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, exactly: NaN };
type Mode = 'range' | 'min' | 'max' | 'eq' | 'down';
/** Reads constraints out of manuscript lines. A pattern that no longer matches stops the extraction with its line. */
class Reader {
  readonly out: MapSpec['constraints'] = [];
  readonly ctx: Ctx;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  private match(line: number, re: RegExp): RegExpMatchArray {
    const m = this.ctx.ms.line(line).match(re);
    return m ?? fail(line, `the text does not match ${String(re)}`);
  }
  private n(s: string, line: number): number { const v = WORDS[s.toLowerCase()] ?? Number(s); return Number.isFinite(v) ? v : fail(line, `${s} is not a number`); }
  private add(line: number, m: RegExpMatchArray, kind: string, a: string | undefined, b: string | undefined, min?: number, max?: number): void {
    this.out.push({ text: `(${line}) ${m[0].replace(/\*+/g, '').trim()}`, kind, ...(a ? { a } : {}), ...(b ? { b } : {}), ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) });
  }
  /** A printed number or range: two groups are min and max, and one group is what `mode` says. */
  num(line: number, re: RegExp, kind: string, a?: string, b?: string, mode: Mode = 'range'): this {
    const m = this.match(line, re); if (m[1] === undefined) fail(line, `${String(re)} captures no number`);
    const x = this.n(m[1], line); const y = m[2] === undefined ? x : this.n(m[2], line);
    if (mode === 'down') this.add(line, m, kind, a, b, -x, -y); else this.add(line, m, kind, a, b, mode === 'max' ? undefined : x, mode === 'min' ? undefined : y);
    return this;
  }
  /** A printed relation without a number of its own. `min` and `max` are the rule's reading of the words. */
  say(line: number, re: RegExp, kind: string, a?: string, b?: string, min?: number, max?: number): this { this.add(line, this.match(line, re), kind, a, b, min, max); return this; }
}
interface Text { key: string; id: string; climate: string; lines: [number, number]; read: (t: Reader) => void }
/** Deployment along opposite edges. 'any' is for a text that does not say long or short, so that the board may turn. */
const edges = (t: Reader, line: number, re: RegExp, which: 'long' | 'short' | 'any', depthRe?: RegExp, n = 36): void => {
  if (depthRe) t.num(line, depthRe, 'short', 'zA|zB', undefined, 'eq'); else t.say(line, re, 'short', 'zA|zB', undefined, 6, 6);
  if (which === 'any') t.say(line, re, 'long', 'zA|zB', undefined, n, n).say(line, re, 'dist', 'zA', 'zB', n === 24 ? 17 : 25, n === 24 ? 17 : 25); else t.say(line, re, 'span', 'zA|zB', which === 'long' ? 'NS' : 'WE');
};

/** "Near", with no distance, is within 3" (ruling R-23). A thing 3" or less from an edge has two squares at most between. */
const NEAR = 3;

const TEXTS: Text[] = [
  { key: 'Greenmark 1', id: 'greenmark-1', climate: 'greenmark', lines: [12021, 12087], read: (t) => {
    t.say(12041, /several Game Trails/, 'count', 't*', undefined, 3).num(12041, /Game Trails \(clear paths, (\d)–(\d)" wide\)/, 'thin', 't*')
      .num(12041, /(\d)–(\d) Tree area/, 'count', 'tree*').num(12041, /(\d)–(\d) Thickets/, 'count', 'thicket*')
      .num(12041, /\*\*Mud Wallow\*\* marker \((\d)"×(\d)"\)/, 'box', 'wal').say(12041, /near the centre of the battlefield/, 'dist', 'wal', '@centre', undefined, NEAR)
      .num(12043, /Boar starts within (\d)" of the Mud Wallow/, 'dist', 'boar', 'wal', 'max').num(12065, /within \*?\*?(\d)"\*?\*? of the Mud Wallow/, 'dist', 'boar', 'wal', 'max')
      .num(12043, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12043, /along game trails/, 'near', 'c*', 't*', undefined, 1.5).num(12043, /at least (\d)" apart/, 'dist', 'c*', undefined, 'min')
      .num(12069, /within \*?\*?(\d+)"\*?\*? of a/i, 'near', 'g1', 't*', 'max').num(12069, /at least \*?\*?(\d+)"\*?\*?/, 'dist', 'g1', 'wal', 'min')
      .say(12070, /Thicket/, 'inside', 'g2', 'thicket*').num(12070, /at least \*?\*?(\d+)"\*?\*?/, 'dist', 'g2', 'zA|zB', 'min');
    edges(t, 12072, /opposite long battlefield edges|long battlefield edge/, 'long', /within \*?\*?(\d)"/);
  } },
  { key: 'Greenmark 2', id: 'greenmark-2', climate: 'greenmark', lines: [12089, 12157], read: (t) => {
    t.num(12109, /(\d)–(\d) Tree area/, 'count', 'tree*').num(12109, /(\d)–(\d) Undergrowth patches/, 'count', 'ug*').say(12109, /around the battlefield edges/, 'edge', 'ug*|tree*', undefined, undefined, 12)
      .num(12109, /about (\d+)–(\d+)" diameter/, 'long', 'clr').say(12109, /at the battlefield's centre/, 'dist', 'clr', '@centre', undefined, 0)
      .num(12109, /place (\d) \*\*Standing Stone\*\*/, 'count', 's*', undefined, 'eq').num(12109, /\*\*Standing Stone\*\* markers \((\d)"×(\d)"\)/, 'box', 's*').say(12109, /Within the Clearing/, 'inside', 's*', 'clr')
      .num(12109, /each (\d)–(\d)" apart/, 'dist', 's*').say(12109, /rough triangle/, 'even', 's*', undefined, undefined, 2)
      .num(12111, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12111, /within dense forest sections/, 'inside', 'c*', 'tree*').say(12111, /near different battlefield edges/, 'edges', 'c*', undefined, undefined, NEAR - 1).num(12111, /at least (\d+)" from any Stone/, 'dist', 'c*', 's*', 'min')
      .num(12139, /within \*?\*?(\d+)"/, 'near', 'g1', 's*', 'max').say(12140, /Clearing/, 'inside', 'g2', 'clr').num(12140, /(\d+)"/, 'dist', 'g2', 'rim', 'eq').num(12141, /within \*?\*?(\d+)"/, 'near', 'g3', 'c*', 'max')
      .num(12143, /(\d)"×(\d)"/, 'box', 'zA|zB').say(12143, /the diagonally opposite corner/, 'corners', 'zA|zB');
  } },
  { key: 'Greenmark 3', id: 'greenmark-3', climate: 'greenmark', lines: [12159, 12234], read: (t) => {
    t.num(12179, /about (\d)–(\d)" wide/, 'band', 'trail').say(12179, /full length of the battlefield from one short edge to the other/, 'span', 'trail', 'NS')
      .num(12179, /(\d)–(\d) Tree area/, 'count', 'tree*').num(12179, /(\d)–(\d) Undergrowth area/, 'count', 'ug*').say(12179, /on either side of the Trail/, 'outside', 'tree*|ug*', 'trail')
      .num(12179, /\((\d)–(\d)" long, HP 15/, 'long', 'bar').say(12179, /across the Trail/, 'inside', 'bar', 'trail').say(12179, /at the battlefield's midpoint/, 'dist', 'bar', '@centre', undefined, 3)
      .num(12181, /the printed number is \*\*(\d)\*\*/, 'count', 'w*', undefined, 'eq').num(12189, /On the Trail, (\d)" from one short/, 'edge', 'w1', 'NS', 'eq').say(12189, /On the Trail/, 'inside', 'w1', 'trail')
      .say(12190, /adjacent to the central Barricade/, 'touch', 'w2', 'bar').say(12190, /On the Trail/, 'inside', 'w2', 'trail').num(12191, /On the Trail, (\d)" from the opposite short/, 'edge', 'w3', 'NS', 'eq').say(12191, /On the Trail/, 'inside', 'w3', 'trail')
      .num(12209, /within \*\*(\d)"\*\* of Wagon 2/, 'dist', 'cap', 'w2', 'max')
      .num(12213, /within \*\*(\d)"\*\* of Wagon 1's/, 'dist', 'g1', 'w1', 'max').say(12213, /not on the Trail/, 'outside', 'g1', 'trail').num(12214, /within \*\*(\d)"\*\* of Wagon 3's/, 'dist', 'g2', 'w3', 'max').say(12214, /not on the Trail/, 'outside', 'g2', 'trail')
      .say(12215, /Place in cover/, 'terrain', 'g3', 'cover').num(12215, /at least (\d)" from any Wagon/, 'dist', 'g3', 'w*', 'min').num(12215, /and (\d)" from any Hero deployment zone/, 'dist', 'g3', 'zA|zB', 'min');
    edges(t, 12217, /one short battlefield edge/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Greenmark 4', id: 'greenmark-4', climate: 'greenmark', lines: [12236, 12305], read: (t) => {
    t.num(12256, /A Ravine \((\d)–(\d)" wide/, 'band', 'rav').say(12256, /runs across the battlefield perpendicular to the long edges/, 'span', 'rav', 'WE').say(12256, /dividing it at the midpoint/, 'dist', 'rav', '@centre', undefined, 0)
      .num(12256, /(\d)" deep/, 'elev', 'b*|boss|t1|t2|t3|t4', undefined, 'down').num(12256, /(\d)–(\d) \*\*Webbed Section\*\*/, 'count', 'w*').num(12256, /markers \((\d)–(\d)" diameter/, 'long', 'w*').say(12256, /within and at the edges of the Ravine/, 'near', 'w*', 'rav', undefined, 0).say(12256, /including one at its centre/, 'dist', 'w1', '@centre', undefined, 1.5)
      .num(12256, /(\d)–(\d) Tree area/, 'count', 'tree*').say(12256, /along the ravine edges on higher ground/, 'dist', 'tree*', 'rav', 1, 4)
      .num(12258, /the printed number is \*\*(\d)\*\*/, 'count', 'b*', undefined, 'eq').say(12258, /inside different Webbed Sections within the Ravine/, 'split', 'b*', 'w*').num(12258, /at least \*\*(\d)"\*\* apart/, 'dist', 'b*', undefined, 'min').say(12258, /first Bundle in the central Webbed Section/, 'inside', 'b1', 'w1')
      .num(12258, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12258, /on higher ground overlooking the Ravine/, 'dist', 'c*', 'rav', 1, 3).num(12258, /at least (\d)" from any battlefield edge/, 'edge', 'c*', undefined, 'min')
      .num(12279, /within (\d)" of the central Silk Bundle/, 'dist', 'boss', 'b1', 'max').num(12279, /within (\d)" of the Broodmother/, 'dist', 't1|t2', 'boss', 'max').say(12279, /in a Webbed Section near a second Silk Bundle/, 'inside', 't3|t4', 'w2').say(12279, /near a second Silk Bundle/, 'dist', 't3|t4', 'b2', undefined, NEAR).say(12283, /on high ground overlooking the Ravine/, 'dist', 'g1', 'rav', 1, 3);
    edges(t, 12285, /short battlefield edge/, 'short', /within \*?\*?(\d)"/);
  } },
  { key: 'Greenmark 5', id: 'greenmark-5', climate: 'greenmark', lines: [12307, 12383], read: (t) => {
    t.num(12327, /(\d)–(\d) Tree area/, 'count', 'tree*').num(12327, /(\d)–(\d) Undergrowth patches/, 'count', 'ug*').num(12327, /\(about (\d)"×(\d)", \*\*Cover Terrain\*\*\)/, 'box', 'camp').say(12327, /\*\*Cover Terrain\*\*/, 'terrain', 'camp', 'cover')
      .num(12327, /at least (\d)" from any battlefield edge/, 'edge', 'camp', undefined, 'min').num(12329, /Place (\d) \*\*Clue\*\*/, 'count', 'k*', undefined, 'eq').say(12329, /in open areas/, 'terrain', 'k*', 'open').num(12329, /at least (\d)" from each other/, 'dist', 'k*', undefined, 'min').num(12329, /at least (\d)" from the Bandit Camp/, 'dist', 'k*', 'camp', 'min')
      .num(12329, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12329, /hidden/, 'terrain', 'c*', 'cover').num(12329, /at least (\d)" from any Clue/, 'dist', 'c*', 'k*', 'min')
      .num(12357, /within \*?\*?(\d+)"/, 'dist', 'g1', 'k1', 'max').num(12358, /within \*?\*?(\d+)"/, 'dist', 'g2', 'k2', 'max').num(12359, /(\d+)"/, 'dist', 'g3', 'campc', 'eq').num(12361, /(\d)"×(\d)"/, 'box', 'zA|zB').say(12361, /opposite corner zones/, 'corners', 'zA|zB');
  } },
  { key: 'Greenmark 6', id: 'greenmark-6', climate: 'greenmark', lines: [12385, 12470], read: (t) => {
    t.num(12410, /\((\d)–(\d)" diameter/, 'long', 'tree').say(12410, /\*\*Blocking Terrain\*\*/, 'terrain', 'tree', 'blocking').say(12410, /at the battlefield's centre/, 'dist', 'tree', '@centre', undefined, 0)
      .num(12410, /within \*\*(\d)"\*\* of the Mother Tree is the "Sacred Grove"/, 'dist', 'grove', 'tree', 'max').say(12410, /\*\*Cover Terrain\*\*, \*\*Natural\*\*/, 'terrain', 'c*|tot|ent', 'cover+natural').say(12410, /\*\*Cover Terrain\*\*, \*\*Natural\*\*/, 'terrain', 'grove', 'cover+natural')
      .num(12410, /(\d)–(\d) Tree area/, 'count', 'trees*').num(12410, /(\d)–(\d) Undergrowth patches/, 'count', 'ug*').say(12410, /on the rest of the battlefield/, 'outside', 'trees*|ug*', 'grove')
      .say(12412, /adjacent to the Old Growth Treant/, 'touch', 'tot', 'ent').say(12412, /at the Mother Tree/, 'touch', 'tot', 'tree').say(12437, /at the Mother Tree/, 'touch', 'ent', 'tree')
      .num(12412, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12412, /at the outer edge of the Sacred Grove/, 'dist', 'c*', 'tree', 5.5, 6).say(12412, /evenly spaced/, 'even', 'c*', undefined, undefined, 2)
      .num(12441, /within \*?\*?(\d)"/, 'dist', 'g1', 'tree', 'max').say(12441, /outside the Sacred Grove/, 'outside', 'g1', 'grove').say(12442, /on an approach path to the Grove/, 'inside', 'g2', 'p1|p2|p3').num(12443, /within \*?\*?(\d)"/, 'near', 'g3', 'c*', 'max');
    edges(t, 12445, /long battlefield edge/, 'long', /within \*?\*?(\d)"/);
  } },
  { key: 'Ashlands 1', id: 'ashlands-1', climate: 'ashlands', lines: [12474, 12540], read: (t) => {
    t.num(12494, /\*\*Collapsed Dome\*\* ruin \((\d)"×(\d)"\)/, 'box', 'dome').say(12494, /at the battlefield's centre/, 'dist', 'dome', '@centre', undefined, 0).num(12494, /(\d)–(\d) broken wall sections/, 'count', 'w*').num(12494, /(\d)–(\d) rubble fields/, 'count', 'ru*').say(12494, /surrounding it/, 'dist', 'w*|ru*', 'dome', 1, 10)
      .num(12494, /Place (\d) raised "Observation Platforms"/, 'count', 'p*', undefined, 'eq').num(12494, /"Observation Platforms" \((\d)"×(\d)"/, 'box', 'p*').num(12494, /(\d)" high/, 'elev', 'p*', undefined, 'eq').say(12494, /near opposite corners of the central ruin/, 'dist', 'p*', 'dome', 1, NEAR).say(12494, /opposite corners of the central ruin/, 'corners', 'p*', 'dome').num(12494, /at least (\d+)" from each other/, 'dist', 'p*', undefined, 'min')
      .num(12494, /Mark (\d) \*\*Unstable Floor\*\*/, 'count', 'u*', undefined, 'eq').say(12494, /on the floor inside the dome/, 'inside', 'u*', 'dome').num(12494, /each at least (\d)" apart/, 'dist', 'u*', undefined, 'min')
      .say(12498, /on a central pedestal inside the dome/, 'inside', 'lens', 'dome').say(12498, /central pedestal/, 'dist', 'lens', '@centre', undefined, 0).num(12499, /Place (\d) \*\*Bronze Orrery Fragment\*\*/, 'count', 'or*', undefined, 'eq').say(12499, /in separate ruin alcoves outside the dome/, 'each', 'or*', 'al*', 1, 1).say(12499, /outside the dome/, 'outside', 'or*', 'dome')
      .say(12500, /one on each raised Observation Platform/, 'each', 'pc*', 'p*', 1, 1).num(12500, /Place (\d) Treasure Chests/, 'count', 'pc*', undefined, 'eq').say(12521, /inside the Collapsed Dome/, 'inside', 'sen', 'dome').num(12521, /within \*\*(\d)"\*\* of the Star Lens pedestal/, 'dist', 'sen', 'lens', 'max')
      .say(12525, /among rubble outside the dome/, 'near', 'g1', 'ru*', undefined, 1).say(12525, /outside the dome/, 'outside', 'g1', 'dome').say(12526, /in one side alcove/, 'inside', 'g2', 'al*');
    edges(t, 12528, /opposite long battlefield edges/, 'long', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Ashlands 2', id: 'ashlands-2', climate: 'ashlands', lines: [12542, 12614], read: (t) => {
    t.say(12562, /One long battlefield edge contains the "Sealed Gateway"/, 'edge', 'gate|arch', 'WE', undefined, 0).num(12562, /a (\d)–(\d)" wall section/, 'long', 'gate').say(12562, /an archway of \*\*Open Terrain\*\*/, 'terrain', 'arch', 'open').say(12562, /in its centre/, 'inside', 'arch', 'gate')
      .num(12562, /about (\d+)"×(\d+)"/, 'box', 'court').say(12562, /The central area/, 'dist', 'court', '@centre', undefined, 0).num(12562, /(\d)–(\d) colonnade sections/, 'count', 'pil*').say(12562, /around the Courtyard/, 'dist', 'pil*', 'court', 1, 3)
      .num(12562, /Place (three) \*\*Trial Pedestal\*\*/, 'count', 'pe*', undefined, 'eq').say(12562, /in the Courtyard, forming a triangle/, 'inside', 'pe*', 'court').num(12562, /at least (\d)" from the others/, 'dist', 'pe*', undefined, 'min')
      .num(12564, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12564, /in alcoves or side chambers off the Courtyard/, 'each', 'c*', 'ch*', 1, 1).say(12564, /off the Courtyard/, 'dist', 'ch*', 'court', 1.5, 6).say(12590, /among the colonnades/, 'near', 'g1', 'pil*', undefined, 1.5).say(12591, /random edge that is neither party's deployment edge/, 'span', 'g2', 'WE');
    edges(t, 12593, /opposite short battlefield edges/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Ashlands 3', id: 'ashlands-3', climate: 'ashlands', lines: [12616, 12669], read: (t) => {
    t.num(12636, /(\d)–(\d) ruined wall sections/, 'count', 'wl*').num(12636, /(\d)–(\d) rocky outcrops/, 'count', 'oc*').num(12636, /\((\d)"×(\d)" flat area/, 'box', 'ruin').say(12636, /flat area, \*\*Open Terrain\*\*/, 'terrain', 'ruin', 'open').say(12636, /near the battlefield centre/, 'dist', 'ruin', '@centre', undefined, 1)
      .num(12636, /Mark (\d) separate \*\*Unstable Ground\*\*/, 'count', 'uz*', undefined, 'eq').num(12636, /zones \((\d)"×(\d)" each\)/, 'box', 'uz*').say(12636, /near the Central Ruin/, 'dist', 'uz*', 'ruin', 1, NEAR).num(12636, /at least (\d)" apart/, 'dist', 'uz*', undefined, 'min')
      .num(12646, /within (\d)" of one Unstable Ground zone/, 'dist', 'g1', 'uz1', 'max').num(12647, /within (\d)" of a different Unstable Ground zone/, 'dist', 'g2', 'uz3', 'max').say(12648, /patrolling the Central Ruin footprint/, 'inside', 'g3', 'ruin').num(12651, /\((\d)"×(\d)"\)/, 'box', 'zA|zB').say(12651, /opposite corner zones/, 'corners', 'zA|zB').say(12665, /either battlefield edge that does not touch their party's deployment corner/, 'outside', 'xa', 'zA', undefined, undefined).say(12665, /either battlefield edge that does not touch their party's deployment corner/, 'outside', 'xb', 'zB');
  } },
  { key: 'Ashlands 4', id: 'ashlands-4', climate: 'ashlands', lines: [12671, 12749], read: (t) => {
    t.num(12691, /"Archive Hall" \(\d"×(\d)"\)/, 'short', 'hall', undefined, 'eq').num(12691, /"Archive Hall" \((\d)"×\d"\)/, 'long', 'hall', undefined, 'eq').say(12691, /Place a central "Archive Hall"/, 'dist', 'hall', '@centre', undefined, 0).num(12691, /with (two) side chambers/, 'count', 'ch*', undefined, 'eq').num(12691, /(\d)–(\d) book stacks/, 'count', 'sh*').num(12691, /Place (\d) \*\*Dust Hazard\*\*/, 'count', 'dh*', undefined, 'eq').say(12691, /in separate corridors leading to the central hall/, 'split', 'dh*', 'co1|co2|co3|co4')
      .say(12695, /on a lectern in the central hall/, 'inside', 'cod', 'hall').num(12696, /Prepare (\d) face-down/, 'count', 'ca*', undefined, 'eq').say(12696, /two in one side chamber, one in the other/, 'each', 'ca*', 'ch*', 1, 2).num(12697, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12697, /in outer corridors/, 'inside', 'c*', 'gn|gs')
      .say(12719, /in the Archive Hall/, 'inside', 'war', 'hall').num(12719, /within \*\*(\d)"\*\* of the lectern/, 'dist', 'war', 'cod', 'max').say(12723, /in one side chamber/, 'each', 'g1|g2', 'ch*', 1, 1).say(12725, /in an outer corridor/, 'inside', 'g3', 'gn|gs');
    edges(t, 12727, /opposite short battlefield edges/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Ashlands 5', id: 'ashlands-5', climate: 'ashlands', lines: [12751, 12823], read: (t) => {
    t.num(12776, /(\d)–(\d) broken statue bases/, 'count', 'st*').say(12776, /central nave with 4–6 broken statue bases/, 'inside', 'st*', 'nave').num(12776, /(\d) side aisles/, 'count', 'ai*', undefined, 'eq').say(12776, /raised altar platform/, 'elev', 'alt', undefined, 2, 2).say(12776, /at the far end of the nave/, 'inside', 'alt', 'nave').num(12776, /(\d)–(\d) rubble fields/, 'count', 'ru*').num(12776, /(\d) hanging curtain/, 'count', 'cu*', undefined, 'eq').say(12776, /\*\*Cover Terrain\*\*/, 'terrain', 'cu*', 'cover')
      .say(12780, /on the altar platform/, 'inside', 'rel', 'alt').num(12781, /Place (\d) \*\*Saintly Bone Fragment\*\*/, 'count', 'bf*', undefined, 'eq').say(12781, /in separate side aisles/, 'each', 'bf*', 'ai*', 1, 1).num(12782, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12782, /near the rear of the nave/, 'inside', 'c*', 'nave').say(12782, /near the rear of the nave/, 'dist', 'c*', 'rear', undefined, NEAR)
      .say(12799, /adjacent to the altar/, 'touch', 'rv1|rv2', 'alt').say(12803, /in the left side aisle/, 'inside', 'g1', 'ai1').say(12804, /in the right side aisle/, 'inside', 'g2', 'ai2');
    edges(t, 12806, /opposite long battlefield edges/, 'long', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Ashlands 6', id: 'ashlands-6', climate: 'ashlands', lines: [12825, 12922], read: (t) => {
    t.num(12850, /one central Chamber \((\d)"×(\d)"\)/, 'box', 'cham').say(12850, /central Chamber/, 'dist', 'cham', '@centre', undefined, 1).say(12850, /iron door set into the far wall/, 'touch', 'door', 'cham').num(12850, /up to (\d) \*\*Binding Point\*\*/, 'count', 'bp*', undefined, 'eq').say(12850, /one on each hinge and one on the centre lock/, 'inside', 'bp*', 'door')
      .num(12850, /to (two) flanking corridors/, 'count', 'fc*', undefined, 'eq').say(12850, /Connect the central Chamber to two flanking corridors/, 'touch', 'fc*', 'cham').num(12850, /Place (\d)–(\d) collapsed wall sections and rubble fields/, 'count', 'wl*|ru*').num(12852, /the printed number is \*\*(\d)\*\*/, 'count', 'bp*', undefined, 'eq')
      .num(12858, /(\d)" beyond the iron door/, 'dist', 'rec', 'door', 'eq').say(12858, /inside the sealed vault/, 'inside', 'rec', 'vault').say(12858, /cannot be reached until the vault opens/, 'shut', 'rec', 'zA|zB').num(12859, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12859, /in the flanking corridors/, 'each', 'c*', 'fc*', 1, 1)
      .say(12889, /in the entrance hall/, 'inside', 'g1', 'hall').say(12890, /in a flanking corridor/, 'inside', 'g2', 'fc*').say(12891, /at a Binding Point, adjacent to the door/, 'touch', 'g3', 'door').say(12891, /at a Binding Point/, 'near', 'g3', 'bp*', undefined, 1.5);
    edges(t, 12893, /opposite long battlefield edges/, 'long', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Undermarches 1', id: 'undermarches-1', climate: 'undermarches', lines: [12926, 12990], read: (t) => {
    t.num(12946, /formed by (\d)–(\d) Cave Wall sections/, 'count', 'cw*').num(12946, /Create (two) "Main Caverns"/, 'count', 'mc*', undefined, 'eq').num(12946, /"Main Caverns" \((\d)"×(\d)" each\)/, 'box', 'mc*').num(12946, /narrow passages \((\d)–(\d)" wide\)/, 'thin', 'pas*|tu*').say(12946, /connected by narrow passages/, 'touch', 'pas*', 'mid')
      .num(12946, /(\d)–(\d) Stalagmite Cluster/, 'count', 'sg*').num(12946, /(\d)–(\d) \*\*Glowing Fungi Patch\*\*/, 'count', 'fu*').num(12948, /Place (\d) \*\*Crystal Node\*\*/, 'count', 'n*', undefined, 'eq').say(12948, /one in each Main Cavern/, 'each', 'n*', 'mc*', 1, 1).say(12948, /one at the midpoint between the two Main Caverns/, 'dist', 'n0', 'mc1|mc2', 5.5, 9).say(12948, /remaining two in tunnels or alcoves/, 'outside', 'n3|n4', 'mc1|mc2|mid')
      .num(12948, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(12948, /in separate alcoves/, 'each', 'c*', 'al*', 1, 1).num(12968, /within (\d)" of the central Crystal Node/, 'dist', 'boss', 'n0', 'max').num(12972, /within (\d)" of one Crystal Node/, 'near', 'g1', 'n1|n2|n3|n4', 'max').say(12973, /at a narrow tunnel chokepoint/, 'inside', 'g2', 'pas*|tu*').num(12976, /\((\d)"×(\d)"\)/, 'box', 'zA|zB').say(12976, /opposite corner zones/, 'corners', 'zA|zB');
  } },
  { key: 'Undermarches 2', id: 'undermarches-2', climate: 'undermarches', lines: [12992, 13060], read: (t) => {
    t.num(13012, /A large "Chasm" \((\d)" wide\)/, 'short', 'chasm', undefined, 'eq').say(13012, /bisects the battlefield from one long edge to the other/, 'span', 'chasm', 'WE').say(13012, /bisects the battlefield/, 'dist', 'chasm', '@centre', undefined, 0).num(13012, /(\d)–(\d) narrow \(1" wide\)/, 'count', 'l*').num(13012, /narrow \((\d)" wide\)/, 'thin', 'l*', undefined, 'max').num(13014, /each gap is (\d)–(\d) empty squares/, 'gaps', 'l*').num(13012, /Mark (\d)–(\d) of these ledges as "Crumbling"/, 'kind', 'l*', 'weakledge')
      .num(13016, /(\d)" from the first ledge/, 'dist', 'map', 'l1', 'eq').num(13016, /(\d)" from the last ledge/, 'near', 'stn', 'l*', 'eq').num(13016, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(13016, /in alcoves on both sides of the Chasm/, 'each', 'c*', 'al*', 1, 1).say(13016, /at least one on each side/, 'sides', 'c*', 'chasm', 1)
      .say(13038, /near the first half of the Ledges/, 'dist', 'w1', 'l1', undefined, NEAR).say(13038, /one near the second half/, 'near', 'w2', 'l*', undefined, NEAR).say(13042, /near the Cartographer's Stone/, 'dist', 'g1', 'stn', undefined, NEAR).num(13044, /within (\d)" of that edge/, 'short', 'zs', undefined, 'eq').say(13044, /along the same short battlefield edge/, 'span', 'zs', 'WE');
  } },
  { key: 'Undermarches 3', id: 'undermarches-3', climate: 'undermarches', lines: [13062, 13125], read: (t) => {
    t.num(13082, /(\d)–(\d) Cavern Pockets/, 'count', 'po*').num(13082, /Cavern Pockets \((\d)–(\d)" across\)/, 'long', 'po*').num(13082, /(\d)–(\d) Unstable Support Beam markers/, 'count', 'bm*').say(13082, /\*\*Impassable Terrain\*\*/, 'terrain', 'bm*', 'impassable').num(13082, /(\d)–(\d) Loose Rubble patches/, 'count', 'ru*').say(13082, /perpendicular to the Main Exit are \*\*Collapsed Tunnel\*\* edges and are \*\*Blocking Terrain\*\*/, 'terrain', 'cw|ce', 'blocking').say(13082, /perpendicular to the Main Exit are \*\*Collapsed Tunnel\*\* edges/, 'edge', 'cw|ce', undefined, undefined, 0)
      .num(13084, /Place (\d) Gemstone Vein/, 'count', 'v*', undefined, 'eq').say(13084, /in separate Cavern Pockets or at dead ends of side tunnels/, 'split', 'v*', 'po*|de*').say(13084, /near a Loose Rubble patch/, 'near', 'c1', 'ru*', undefined, NEAR).say(13106, /near one Gemstone Vein/, 'near', 'g1', 'v*', undefined, NEAR).say(13107, /in a tunnel leading toward the Main Exit/, 'inside', 'g2', 'ts1|ts2')
      .num(13109, /central (\d)"×(\d)" Safe Zone/, 'box', 'zs').say(13109, /within a central 8"×8" Safe Zone/, 'dist', 'zs', '@centre', undefined, 0);
  } },
  { key: 'Undermarches 4', id: 'undermarches-4', climate: 'undermarches', lines: [13127, 13231], read: (t) => {
    t.num(13151, /Place (\d)–(\d) Guard Towers/, 'count', 't*').num(13151, /Guard Towers \((\d)" high/, 'elev', 't*', undefined, 'eq').say(13151, /connected by low defensive walls/, 'terrain', 'lw*', 'impassable').num(13151, /Command Tent \((\d)"×(\d)"\)/, 'box', 'tent').say(13151, /one central Command Tent/, 'dist', 'tent', '@centre', undefined, 1).say(13151, /\*\*Blocking Terrain\*\* walls/, 'terrain', 'tentw', 'blocking').say(13151, /an \*\*Open Terrain\*\* floor/, 'terrain', 'tent', 'open').say(13151, /an open entrance/, 'touch', 'tentd', 'tent').say(13151, /around the battlefield centre/, 'dist', 't*', '@centre', undefined, 12)
      .say(13153, /inside the Command Tent/, 'inside', 'pl', 'tent').num(13153, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(13153, /inside two different Guard Towers/, 'split', 'c*', 't*').say(13205, /in the Command Tent/, 'inside', 'cmd', 'tent').say(13205, /one on each of two different Guard Towers/, 'split', 'gd*', 't*').say(13209, /in a dark passage leading to the outpost/, 'inside', 'g1', 'da*').num(13212, /\((\d)"×(\d)"\)/, 'box', 'zA|zB').say(13212, /opposite corner zones/, 'corners', 'zA|zB');
  } },
  { key: 'Undermarches 5', id: 'undermarches-5', climate: 'undermarches', lines: [13233, 13304], read: (t) => {
    t.num(13258, /(\d)–(\d)" wide\)/, 'band', 'pas').say(13258, /runs from one short battlefield edge to the other/, 'span', 'pas', 'NS').say(13258, /walled on both sides by \*\*Blocking Terrain\*\*/, 'terrain', 'wl*', 'blocking').num(13258, /Place (\d) \*\*Font of Light\*\*/, 'count', 'f*', undefined, 'eq').say(13258, /in separate side alcoves/, 'split', 'f*', 'al*').say(13258, /distributed as evenly as possible along the length/, 'spread', 'f*', 'pas', undefined, 1)
      .num(13260, /at least (\d+)" from Party A's deployment edge/, 'edge', 'hs', 'NS', 'min').num(13260, /at least (\d+)" from Party A's deployment edge/, 'dist', 'hs', 'zA', 'min').num(13260, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(13260, /in side alcoves that do not contain a Font of Light/, 'inside', 'c*', 'al4|al5').num(13278, /within (\d)" of the Heart of Shadow/, 'dist', 'sh', 'hs', 'max')
      .say(13282, /in a Deep Shadow section of the Under Passage/, 'inside', 'g1', 'pas').num(13283, /within (\d)" of one Font of Light/, 'near', 'g2', 'f*', 'max').say(13285, /the end of the Under Passage farther from the Heart/, 'nearer', 'hs', 'zB|zA');
    edges(t, 13285, /one short battlefield edge/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Undermarches 6', id: 'undermarches-6', climate: 'undermarches', lines: [13306, 13408], read: (t) => {
    t.num(13331, /\*\*Binding Circle\*\* \((\d)" diameter/, 'long', 'bc', undefined, 'eq').say(13331, /central cavern containing/, 'dist', 'bc', '@centre', undefined, 0).num(13331, /Place (\d) \*\*Shadow Orb\*\*/, 'count', 'o*', undefined, 'eq').num(13331, /each within (\d)" of its edge/, 'dist', 'o*', 'bc', 'max').say(13331, /evenly spaced/, 'even', 'o*', undefined, undefined, 1.5).say(13331, /around the \*\*Binding Circle\*\*/, 'outside', 'o*', 'bc').say(13331, /to smaller side caverns via tunnels/, 'count', 'sc*', undefined, 2)
      .num(13335, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(13335, /in side caverns/, 'each', 'c*', 'sc*', 1, 1).say(13357, /in the \*\*Binding Circle\*\*/, 'inside', 'sc', 'bc').num(13361, /within (\d)" of the \*\*Binding Circle\*\*/, 'dist', 'g1', 'bc', 'max').say(13362, /in an approach tunnel to the central cavern/, 'inside', 'g2', 'tu*')
      .say(13331, /The central cavern and tunnels are in \*\*Deep Darkness\*\*/, 'inside', 'cav|cavr|bc|tu*|ex*', 'dark').say(13331, /The central cavern and tunnels are in \*\*Deep Darkness\*\*/, 'outside', 'dark', 'enA|enB|sc1|sc2');
    edges(t, 13364, /one short battlefield edge/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Pale City 1', id: 'pale-city-1', climate: 'pale-city', lines: [13412, 13462], read: (t) => {
    t.num(13432, /(\d+)–(\d+) wall sections/, 'count', 'wl*').num(13432, /(\d)–(\d) larger building footprints/, 'count', 'bd*').say(13432, /scattered rubble/, 'count', 'ru*', undefined, 2).say(13432, /rubble and ice/, 'count', 'ic*', undefined, 2).say(13432, /elevated positions/, 'elev', 'up*', undefined, 2, 2)
      .num(13434, /the printed number is \*\*(\d)\*\*/, 'count', 'c*', undefined, 'eq').num(13434, /at least (\d)" apart/, 'dist', 'c*', undefined, 'min').num(13434, /at least (\d)" from any deployment zone/, 'dist', 'c*', 'zA|zB', 'min')
      .num(13448, /at least \*\*(\d)"\*\* from every Chest/, 'dist', 'g*', 'c*', 'min').num(13448, /at least \*\*(\d)"\*\* from any Hero deployment zone/, 'dist', 'g*', 'zA|zB', 'min').num(13450, /\((\d)"×(\d)"\)/, 'box', 'zA|zB').say(13450, /opposite corner zones/, 'corners', 'zA|zB');
  } },
  { key: 'Pale City 2', id: 'pale-city-2', climate: 'pale-city', lines: [13464, 13532], read: (t) => {
    t.num(13484, /(\d)–(\d) ruined, ice-covered building footprints/, 'count', 'bd*|lab').num(13484, /the Laboratory \(about (\d)"×(\d)"\)/, 'box', 'lab').num(13484, /Scatter (\d)–(\d) Ice Barricades/, 'count', 'ib*|fd*').say(13484, /The exposed ground is \*\*Slippery Terrain\*\*/, 'terrain', 'g1', 'open+slippery')
      .num(13486, /Place (\d) Alchemical Reagent Chests/, 'count', 'rc*', undefined, 'eq').say(13486, /inside the Laboratory/, 'inside', 'rc*', 'lab').say(13486, /each in a different room or on a different level/, 'each', 'rc*', 'lr*', 1, 1).say(13486, /in a nearby ruined structure outside the Laboratory/, 'inside', 'tc', 'bd*').say(13509, /inside the Laboratory/, 'inside', 'gol', 'lab')
      .say(13513, /in icy streets leading to the Laboratory/, 'dist', 'g1', 'lab', 2, 8).say(13514, /inside a ruined building adjacent to the Laboratory/, 'inside', 'g2', 'bd2').say(13514, /adjacent to the Laboratory/, 'dist', 'bd2', 'lab', undefined, 2);
    edges(t, 13516, /opposite short battlefield edges/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Pale City 3', id: 'pale-city-3', climate: 'pale-city', lines: [13534, 13601], read: (t) => {
    t.num(13554, /with (one) Grand Hall/, 'count', 'hall', undefined, 'eq').num(13554, /(\d) Burial Crypts/, 'count', 'cr1|cr2|gc', undefined, 'eq').num(13554, /exactly \*\*(\d) Stone Sarcophagus\*\*/, 'count', 'sa*', undefined, 'eq').say(13554, /patches of Cracked Icy Floor \(\*\*Slippery Terrain\*\*\)/, 'terrain', 'ic*', 'open+slippery').say(13554, /the noticeably larger Grand Crypt/, 'long', 'gc', undefined, 10).say(13554, /3 Burial Crypts, one of which is the noticeably larger/, 'long', 'cr1|cr2', undefined, undefined, 8)
      .say(13556, /in the Grand Hall/, 'inside', 'tc', 'hall').say(13585, /near the entrance/, 'near', 'g1', 'dw*', undefined, NEAR).say(13587, /outside the mausoleum/, 'outside', 'zA|zB', 'mau');
    edges(t, 13587, /opposite short battlefield edges/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Pale City 4', id: 'pale-city-4', climate: 'pale-city', lines: [13603, 13661], read: (t) => {
    t.num(13623, /(\d)–(\d) raised platforms/, 'count', 'pf*').num(13623, /Place (\d)–(\d) Workbench markers/, 'count', 'wb*').num(13623, /(\d) Sparking Conduit markers/, 'count', 'sc*', undefined, 'eq').say(13623, /tables, pipework, conveyors/, 'count', 'tb*|pi*|cv*', undefined, 6).num(13625, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq')
      .num(13645, /All (\d) Clockwork Guardians/, 'count', 'gd*', undefined, 'eq').say(13645, /one Guardian adjacent to each Workbench/, 'touch', 'wb*', 'gd*').num(13645, /within \*\*(\d)"\*\* of the battlefield centre/, 'near', 'gd*', 'wb*|@centre', 'max');
    edges(t, 13649, /the opposite battlefield edge/, 'any', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Pale City 5', id: 'pale-city-5', climate: 'pale-city', lines: [13663, 13737], read: (t) => {
    t.num(13683, /\(about (\d+)"×(\d+)"\)/, 'box', 'lair').say(13683, /central Ice Cavern Lair/, 'dist', 'lair', '@centre', undefined, 0).say(13683, /whose floor is \*\*Slippery Terrain\*\*/, 'terrain', 'hd', 'open+slippery').say(13683, /several large Ice Pillars/, 'count', 'pl*', undefined, 3).say(13683, /Ice Pillars \(\*\*Blocking Terrain\*\*\)/, 'terrain', 'pl*', 'blocking').say(13683, /Frozen tunnel approaches connect the lair/, 'touch', 'tn1|tn2|tn3|tn4', 'lair')
      .say(13685, /in the centre of the lair/, 'dist', 'wyr', '@centre', undefined, 0).num(13685, /within (\d)" of the Wyrm/, 'dist', 'hd', 'wyr', 'max').num(13685, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(13685, /in tunnel side chambers/, 'each', 'c*', 'sc*', 1, 1).say(13714, /in a tunnel approach/, 'inside', 'g1', 'tn*').say(13715, /near one Treasure Chest/, 'near', 'g2', 'c*', undefined, NEAR);
    edges(t, 13717, /opposite battlefield edges/, 'any', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Pale City 6', id: 'pale-city-6', climate: 'pale-city', lines: [13739, 13813], read: (t) => {
    t.num(13764, /with (one) central throne chamber/, 'count', 'tc', undefined, 'eq').say(13764, /central throne chamber/, 'dist', 'tc', '@centre', undefined, 0).num(13764, /(\d) side chambers/, 'count', 'sc*', undefined, 'eq').num(13764, /Place (\d)–(\d) ice walls or frozen pillars/, 'count', 'iw*|ip*').say(13764, /The ground is \*\*Slippery Terrain\*\*/, 'ground', undefined, 'slippery')
      .say(13766, /begins on the Ice Throne/, 'inside', 'mag', 'thr').num(13766, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(13766, /in side chambers/, 'each', 'c*', 'sc*', 1, 1).num(13785, /maximum (\d) total/, 'count', 'mep*', undefined, 'eq').num(13785, /within (\d)" of them/, 'dist', 'mep*', 'mag', 'max').say(13789, /in the outer corridors/, 'inside', 'g1', 'co');
    edges(t, 13791, /opposite short battlefield edges/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Sun-Drowned 1', id: 'sun-drowned-1', climate: 'sun-drowned', lines: [13817, 13882], read: (t) => {
    t.num(13837, /central Oasis \(about (\d)"×(\d)"\)/, 'box', 'oas').say(13837, /Place a central Oasis/, 'dist', 'oas', '@centre', undefined, 0).say(13837, /with a Wellspring marker/, 'inside', 'wel', 'oas').num(13837, /(\d)–(\d) Palm Trees/, 'count', 'pm*').num(13837, /(\d)–(\d) Sand Dunes/, 'count', 'dn*').num(13837, /(\d)–(\d) Rocky Outcrops/, 'count', 'oc*').say(13837, /across the rest of the battlefield/, 'outside', 'dn*|oc*', 'oas')
      .say(13839, /The Wellspring is the central control point/, 'dist', 'wel', '@centre', undefined, 0).num(13839, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(13839, /behind dunes and rock formations/, 'near', 'c*', 'dn*|oc*', undefined, 1.5).say(13839, /behind dunes and rock formations/, 'hidden', 'c*', 'wel')
      .num(13857, /within (\d)" of the Wellspring/, 'dist', 'boss', 'wel', 'max').num(13861, /within (\d)" of the Chieftain/, 'dist', 'g1', 'boss', 'max').say(13862, /on a high dune overlooking the Oasis/, 'inside', 'g2', 'dn1c').say(13862, /high dune overlooking/, 'elev', 'dn1c', undefined, 2, 2).say(13863, /behind a Rocky Outcrop/, 'near', 'g3', 'oc*', undefined, 1.5).say(13863, /behind a Rocky Outcrop/, 'hidden', 'g3', 'wel');
    edges(t, 13865, /opposite long battlefield edges/, 'long', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Sun-Drowned 2', id: 'sun-drowned-2', climate: 'sun-drowned', lines: [13884, 13947], read: (t) => {
    t.num(13904, /central Altar of Binding \((\d)"×(\d)", 1" high\)/, 'box', 'alt').num(13904, /2"×2", (\d)" high/, 'elev', 'alt', undefined, 'eq').say(13904, /a central Altar of Binding/, 'dist', 'alt', '@centre', undefined, 0).num(13904, /Place (\d) Elemental Locus pillars/, 'count', 'lc*', undefined, 'eq').say(13904, /Elemental Locus pillars \(\*\*Impassable Terrain\*\*\)/, 'terrain', 'lc*', 'impassable').num(13904, /(\d)–(\d)" from the Altar/, 'dist', 'lc*', 'alt').say(13904, /fire-blasted wall sections around the plaza/, 'count', 'wl*', undefined, 2).say(13904, /jagged obsidian rubble/, 'count', 'ru*', undefined, 2)
      .num(13906, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(13906, /in surrounding ruins/, 'each', 'c*', 'al*', 1, 1).num(13927, /within \*\*(\d)"\*\* of a randomly determined Elemental Locus/, 'near', 'g1', 'lc*', 'max').say(13928, /on an outer approach route/, 'outside', 'g2', 'plz');
    edges(t, 13930, /opposite short battlefield edges/, 'short');
  } },
  { key: 'Sun-Drowned 3', id: 'sun-drowned-3', climate: 'sun-drowned', lines: [13949, 14015], read: (t) => {
    t.num(13969, /(\d)–(\d) wall sections forming small chambers/, 'count', 'cb1w|cb2w|cb3w|al1w|wl*').num(13969, /Grand Hall \(about (\d)"×(\d+)"\)/, 'box', 'hall').num(13969, /Scatter (\d)–(\d) Fallen Pillars/, 'count', 'fp*').say(13969, /patches of Deep Sand/, 'terrain', 'ds*', 'open+difficult')
      .num(13971, /Place (\d) Royal Sarcophagus/, 'count', 'sa*', undefined, 'eq').say(13971, /in separate chambers/, 'each', 'sa*', 'cb*', 1, 1).say(13971, /in an alcove/, 'inside', 'tc', 'al1').say(13994, /guarding the Royal Sarcophagus nearest the battlefield centre/, 'near', 'th', 'sa*', undefined, 2).say(13998, /in a side chamber near one Sarcophagus/, 'inside', 'g1', 'cb*').say(13998, /near one Sarcophagus/, 'near', 'g1', 'sa*', undefined, NEAR).say(13999, /in a corridor leading to the Grand Hall/, 'inside', 'g2', 'co*')
      .say(14001, /opposite corner zones/, 'box', 'zA|zB', undefined, 8, 8).say(14001, /opposite corner zones/, 'corners', 'zA|zB').num(14005, /roll \*\*1d(\d) once\*\*/, 'count', 'pp*', undefined, 'eq').say(14005, /in corridors, not in Deep Sand/, 'inside', 'pp*', 'co*').say(14005, /not in Deep Sand/, 'outside', 'pp*', 'ds*');
  } },
  { key: 'Sun-Drowned 4', id: 'sun-drowned-4', climate: 'sun-drowned', lines: [14017, 14077], read: (t) => {
    t.say(14037, /with a central Shifting Sands Zone/, 'inside', 'sz', 'bas').say(14037, /a central Shifting Sands Zone/, 'dist', 'sz', '@centre', undefined, 0).say(14053, /place them within the Shifting Sands Zone/, 'short', 'sz', undefined, 5).say(14037, /a few rock shelves/, 'count', 'rk*', undefined, 2).say(14037, /ruined stakes/, 'count', 'sk*', undefined, 2).say(14037, /dune ridges/, 'count', 'dr*', undefined, 2).num(14039, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(14039, /near the edge of the basin/, 'near', 'c*', 'rim', undefined, NEAR)
      .say(14061, /near a dune ridge/, 'near', 'g1', 'dr*', undefined, NEAR).say(14062, /near a Treasure Chest/, 'near', 'g2', 'c*', undefined, NEAR);
    edges(t, 14064, /opposite battlefield edges/, 'any', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Sun-Drowned 5', id: 'sun-drowned-5', climate: 'sun-drowned', lines: [14079, 14154], read: (t) => {
    t.say(14099, /a large central terrain feature/, 'dist', 'col', '@centre', undefined, 0).num(14101, /legs are \*\*(\d)"\*\* above ground level/, 'elev', 'coll', undefined, 'eq').num(14101, /marker is \*\*(\d)"\*\* above ground level/, 'elev', 'run', undefined, 'eq').num(14101, /shoulders and chest cavity are \*\*(\d)"\*\*/, 'elev', 'cols|colc|hs', undefined, 'eq').say(14099, /marker on its back/, 'inside', 'run', 'colb').say(14099, /Surround it with dunes/, 'count', 'dn*', undefined, 3)
      .say(14103, /inside the Colossus's chest cavity/, 'inside', 'hs', 'colc').num(14103, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(14103, /in the surrounding dunes or broken chambers at the statue's base/, 'split', 'c*', 'dn*|al1').say(14134, /near the statue's base/, 'dist', 'g1', 'col', undefined, NEAR).say(14135, /on an outer dune approach/, 'near', 'g2', 'dn*', undefined, 2);
    edges(t, 14137, /opposite battlefield edges/, 'any', /within \*\*(\d)"\*\*/);
  } },
  { key: 'Sun-Drowned 6', id: 'sun-drowned-6', climate: 'sun-drowned', lines: [14156, 14241], read: (t) => {
    t.say(14181, /a central Obsidian Dais/, 'dist', 'dais', '@centre', undefined, 0).say(14181, /an \*\*Open Terrain\*\* upper surface/, 'terrain', 'dais', 'open+climbable').num(14181, /with (\d) Glyphic Stones/, 'count', 'gs*', undefined, 'eq').say(14181, /Glyphic Stones \(\*\*Impassable Terrain\*\*\)/, 'terrain', 'gs*', 'impassable').say(14181, /arranged evenly around it/, 'even', 'gs*', undefined, undefined, 3).say(14181, /around it/, 'dist', 'gs*', 'dais', 1, 6).say(14181, /zones of heated ground/, 'terrain', 'ht*', 'open+difficult')
      .num(14183, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(14183, /near the battlefield edges/, 'edge', 'c*', 'NESW', undefined, NEAR - 1).say(14207, /Two Flame Mephits start \*\*Awake\*\* guarding the Dais/, 'dist', 'mp*', 'dais', 1, 3).say(14207, /Two Flame Mephits/, 'count', 'mp*', undefined, 2, 2).say(14213, /near one Chest/, 'near', 'g1', 'c*', undefined, NEAR).say(14214, /on an outer approach/, 'dist', 'g2', 'dais', 6);
    edges(t, 14216, /opposite short battlefield edges/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'The Mire 1', id: 'mire-1', climate: 'mire', lines: [14245, 14314], read: (t) => {
    t.say(14265, /Place a central Sunken Barrow mound/, 'dist', 'bar', '@centre', undefined, 0).say(14265, /flooded interior sanctum: \*\*Open Terrain\*\* tagged \*\*Shallow Water\*\*/, 'terrain', 'entry|lch', 'open+shallow').say(14265, /accessible through an open entrance/, 'walk', 'rel', 'zA|zB').say(14265, /Bog Islands/, 'count', 'bi*', undefined, 2).say(14265, /Dense Reeds/, 'count', 'rd*', undefined, 2).say(14265, /areas of \*\*Shallow Water\*\*/, 'count', 'sw*', undefined, 2)
      .say(14267, /on a pedestal inside the Sanctum/, 'inside', 'rel', 'san').num(14267, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(14267, /on outer islands or in reeds/, 'inside', 'c*', 'bi*|rd*').say(14293, /in the Barrow water/, 'inside', 'lch', 'san').say(14293, /in adjacent floodwater outside the Sanctum/, 'outside', 'lch2', 'san|entry').say(14293, /in adjacent floodwater/, 'terrain', 'lch2', 'open+shallow')
      .say(14299, /on a Bog Island near one Chest/, 'inside', 'g1', 'bi*').say(14299, /near one Chest/, 'near', 'g1', 'c*', undefined, NEAR).say(14300, /patrolling murky water/, 'terrain', 'g2', 'open+shallow');
    edges(t, 14302, /opposite short battlefield edges/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'The Mire 2', id: 'mire-2', climate: 'mire', lines: [14316, 14389], read: (t) => {
    t.say(14341, /encampment on raised ground/, 'elev', 'of*|sha', undefined, 2, 2).say(14341, /rope walkways/, 'count', 'ww*', undefined, 2).say(14341, /reed screens/, 'count', 'rs*', undefined, 2).say(14341, /pools of \*\*Shallow Water\*\* around it/, 'count', 'pl*', undefined, 2).say(14341, /around it/, 'outside', 'pl*', 'enc').num(14343, /Place (\d) Offering Pile markers/, 'count', 'of*', undefined, 'eq').say(14343, /in the encampment/, 'inside', 'of*', 'enc')
      .say(14367, /in the encampment/, 'inside', 'sha|sgo*', 'enc').num(14367, /maximum (\d)/, 'count', 'sgo*', undefined, 'eq').say(14371, /at the encampment edge/, 'dist', 'mk1', 'enc', undefined, 1.5);
    edges(t, 14373, /opposite battlefield edges/, 'any', /within \*\*(\d)"\*\*/);
  } },
  { key: 'The Mire 3', id: 'mire-3', climate: 'mire', lines: [14391, 14464], read: (t) => {
    t.say(14416, /a central Bubbling Fen/, 'dist', 'fen', '@centre', undefined, 0).say(14416, /shallow pools/, 'inside', 'pool*', 'fen').say(14416, /ringed by muddy banks/, 'touch', 'bk', 'fen').say(14416, /Razor Reeds/, 'count', 'rr*', undefined, 2).say(14416, /ringed by muddy banks and Razor Reeds/, 'dist', 'rr*', 'fen', 1, 6).say(14416, /several small islands or raised hummocks/, 'count', 'hu*', undefined, 3).say(14416, /within the fen/, 'inside', 'hu*', 'fen')
      .num(14418, /Place (\d) Glimmering Geode/, 'count', 'ge*', undefined, 'eq').say(14418, /in or near the Fen/, 'dist', 'ge*', 'fen', undefined, NEAR).say(14443, /in the Fen/, 'inside', 'tit', 'fen').say(14447, /near one Geode/, 'near', 'mk1', 'ge*', undefined, NEAR).say(14448, /on a muddy bank overlooking the Fen/, 'elev', 'g2', undefined, 2, 2).say(14448, /overlooking the Fen/, 'dist', 'ov1', 'fen', undefined, 6).say(14450, /opposite corner zones on the outer banks/, 'box', 'zA|zB', undefined, 8, 8).say(14450, /opposite corner zones on the outer banks/, 'corners', 'zA|zB');
  } },
  { key: 'The Mire 4', id: 'mire-4', climate: 'mire', lines: [14466, 14543], read: (t) => {
    t.num(14491, /central Blighted Grove \(about (\d)"×(\d)"\)/, 'box', 'gro').say(14491, /with the Heartwood at its centre/, 'dist', 'hw', '@centre', undefined, 0).say(14491, /Fill the Grove with Thorny Vines/, 'inside', 'hw', 'gro').say(14491, /Surround it with \*\*Shallow Water\*\*/, 'count', 'wa*', undefined, 2).say(14491, /Twisted Mangroves/, 'count', 'mg*', undefined, 2).say(14491, /Corrupted Muck/, 'terrain', 'c1|c2|mu*', 'open+difficult').num(14493, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(14493, /in Corrupted Muck areas/, 'inside', 'c*', 'mu*')
      .say(14517, /near the Heartwood/, 'dist', 'trt', 'hw', undefined, NEAR).say(14517, /accompanied by 2 Thornling Sprout groups/, 'dist', 'th1', 'trt', undefined, 3).say(14523, /near one Chest/, 'near', 'g1', 'c*', undefined, NEAR);
    edges(t, 14525, /opposite short battlefield edges/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'The Mire 5', id: 'mire-5', climate: 'mire', lines: [14545, 14625], read: (t) => {
    t.say(14570, /Place a central Ritual Island/, 'dist', 'isl', '@centre', undefined, 0).say(14570, /surrounded by murky \*\*Shallow Water\*\*/, 'inside', 'isl', 'wa').say(14570, /muddy islets/, 'count', 'is*', undefined, 2).say(14570, /dense reeds/, 'count', 'rd*|rb*', undefined, 2).num(14570, /(\d) Cursed Effigy/, 'count', 'ef*', undefined, 'eq').say(14570, /markers on the island/, 'inside', 'ef*|sal', 'isl').num(14572, /Place (\d) Treasure Chests/, 'count', 'c*', undefined, 'eq').say(14572, /on muddy islands/, 'inside', 'c*', 'is*')
      .say(14596, /Two Crocodiles/, 'count', 'cr*', undefined, 2, 2).say(14596, /in adjacent water/, 'dist', 'cr*', 'isl', 1, 3).say(14596, /adjacent water/, 'terrain', 'cr*', 'open+shallow').say(14600, /a random short battlefield edge/, 'span', 'g1', 'NS');
    edges(t, 14602, /opposite long battlefield edges/, 'long');
  } },
  { key: 'The Mire 6', id: 'mire-6', climate: 'mire', lines: [14627, 14695], read: (t) => {
    t.num(14647, /\((\d+)–(\d+)" across\)/, 'long', 'pool').num(14647, /\((\d+)–(\d+)" across\)/, 'short', 'pool').say(14647, /central Sinkhole Pool/, 'dist', 'pool', '@centre', undefined, 0).say(14647, /of \*\*Deep Water\*\*/, 'terrain', 'pool', 'open+deep').say(14647, /The edges are Crumbling Banks/, 'touch', 'bk', 'pool').say(14647, /small islands/, 'count', 'bi*', undefined, 2).say(14647, /reeds, and muddy approaches/, 'count', 'rd*', undefined, 2).say(14647, /muddy approaches/, 'count', 'mu*', undefined, 2)
      .num(14649, /Place (\d) Hoard Chest/, 'count', 'hc*', undefined, 'eq').say(14649, /in the Sinkhole Pool/, 'inside', 'hc*', 'pool').say(14678, /on a Bog Island/, 'inside', 'g1', 'bi*').say(14679, /on muddy banks near the Sinkhole/, 'dist', 'g2', 'pool', 1, NEAR).say(14679, /muddy banks/, 'terrain', 'g2', 'open+difficult').say(14681, /outside the immediate Sinkhole area/, 'dist', 'zA|zB', 'pool', 4);
    edges(t, 14681, /opposite short battlefield edges/, 'short');
  } },
  { key: 'A', id: 'learn-1', climate: 'none', lines: [16124, 16545], read: (t) => {
    t.num(16162, /about \*\*(\d)"×(\d)"\*\*, at the centre/, 'box', 'ruin').say(16162, /at the centre \(\*\*Blocking Terrain\*\*\)/, 'dist', 'ruin', '@centre', undefined, 0).say(16162, /\*\*Blocking Terrain\*\*/, 'terrain', 'ruin', 'blocking').num(16163, /about \*\*(\d)"×(\d)"\*\*/, 'box', 'wall').num(16163, /\*\*(\d)–(\d)"\*\* from the centre/, 'dist', 'wall', '@centre').say(16163, /\*\*Impassable Terrain\*\*/, 'terrain', 'wall', 'impassable')
      .num(16164, /about \*\*(\d)"×(\d)"\*\*/, 'box', 'rub').num(16164, /\*\*(\d)–(\d)"\*\* from the centre/, 'dist', 'rub', '@centre').say(16164, /\*\*Cover Terrain\*\* tagged \*\*Difficult Terrain\*\*/, 'terrain', 'rub', 'cover+difficult').say(16164, /on the opposite flank/, 'dist', 'rub', 'wall', 9)
      .num(16165, /\*\*(\d)–(\d)\*\* additional scatter pieces/, 'count', 'sc*').num(16165, /each about \*\*(\d)"×(\d)"\*\*/, 'short', 'sc*').num(16165, /or \*\*(\d)"×(\d)"\*\*/, 'long', 'sc*').say(16165, /\*\*Cover Terrain\*\*/, 'terrain', 'sc*', 'cover').say(16165, /around the middle of the battlefield/, 'dist', 'sc*', '@centre', undefined, 8).num(16157, /\*\*(\d)–(\d)\*\* terrain pieces/, 'count', 'ruin|wall|rub|sc*')
      .say(16235, /adjacent to the centre ruin/, 'touch', 'sat', 'ruin').num(16235, /\*\*(\d)–(\d)"\*\* from the centre/, 'dist', 'chest', '@centre').say(16235, /not inside a deployment zone/, 'outside', 'chest', 'zA|zB').num(16237, /Place \*\*(\d) Dire Wolves\*\*/, 'count', 'w*', undefined, 'eq').num(16237, /within \*\*(\d)"\*\* of the \*\*Dispatch Satchel\*\*/, 'dist', 'w*', 'sat', 'max');
    edges(t, 16239, /opposite short edge/, 'short', /within \*\*(\d)"\*\*/);
  } },
  { key: 'B', id: 'basic-1', climate: 'none', lines: [17637, 17690], read: (t) => {
    t.say(17639, /a road across the centre/, 'dist', 'road', '@centre', undefined, 0).say(17639, /a road across the centre of the battlefield/, 'long', 'road', undefined, 24, 24).num(17639, /placing \*\*(\d)\*\* terrain pieces/, 'count', 'pc*|q*', undefined, 'eq').num(17639, /terrain pieces of \*\*(\d)"×(\d)"\*\*/, 'box', 'pc*|q*').num(17639, /\*\*(\d)\*\* ruins, carts, or low walls/, 'count', 'pc*', undefined, 'eq').num(17639, /within \*\*(\d)"\*\* of the centre/, 'dist', 'pc*', '@centre', 'max').say(17639, /one in each quarter of the battlefield/, 'quarters', 'q*').say(17639, /every other terrain piece as \*\*Cover Terrain\*\*/, 'terrain', 'q*', 'cover').say(17639, /every ruin as \*\*Blocking Terrain\*\*, every cart and low wall as \*\*Impassable Terrain\*\*/, 'terrain', 'pc*', 'solid')
      .num(17643, /placing \*\*(\d) Monster Entry\*\*/, 'count', 'e*', undefined, 'eq').num(17643, /\*\*(\d)–(\d)"\*\* from the battlefield centre/, 'dist', 'e*|ogre', '@centre').num(17643, /at least \*\*(\d)"\*\* from each other Monster Entry marker/, 'dist', 'e*|ogre', undefined, 'min').say(17643, /outside both deployment zones/, 'outside', 'e*|ogre', 'zA|zB')
      .say(17645, /at the battlefield centre/, 'dist', 'sb', '@centre', undefined, 0).num(17645, /Place \*\*(\d) Satchels\*\*/, 'count', 's*', undefined, 'eq').say(17645, /one Satchel on each Monster Entry marker/, 'each', 's*', 'e*', 1, 1).num(17673, /each within \*\*(\d)"\*\* of at least one other/, 'near', 'sb|hb*', 'sb|hb*', 'max');
    edges(t, 17641, /the other side takes the opposite edge/, 'any', /within \*\*(\d)"\*\*/, 24);
  } },
];

/** Places where the text leaves the board open, and what the boards do. Each pattern is checked against its line. */
const ODDITIES: [number, RegExp, string, string][] = [
  [12139, /one outer Standing Stone/, 'Group 1 starts near one "outer" Standing Stone, but the three Stones form a triangle.', 'Any of the three Stones.'],
  [12179, /Makeshift Barricade/, 'A Barricade 2 to 3" long lies across a Trail 3 to 4" wide.', 'The Barricade is as long as its range allows, and the rest of the Trail stays open beside it.'],
  [12209, /behind the central Barricade/, 'The side of the Barricade that is "behind" is not stated.', 'The side that holds Wagon 2 (12190). The generator mirrors the board, so neither party always has it.'],
  [12410, /the "Sacred Grove", which is \*\*Cover Terrain\*\*, \*\*Natural\*\*, and also \*\*Difficult Terrain\*\* for Heroes without the Druid or Ranger class/, 'The Grove is Difficult Terrain only for Heroes without the Druid or Ranger class who fail a SPI Check on entering, and a terrain tag holds for everybody.', 'Every square within 6" of the Mother Tree by Grid measurement is Cover and Natural. None is tagged Difficult. The label difficult-by-class tells the scenario to ask for the Check.'],
  [12494, /Mark 3 \*\*Unstable Floor\*\* sections/, 'The size of an Unstable Floor section and the walls of the Dome are not printed.', 'A section is 2 squares by 2. The Dome is an open floor of 6" by 6", as drawn, and the 4 to 6 broken wall sections around it are what is left of its walls.'],
  [12534, /counts as a \*\*Light Source\*\*/, 'Only a Hero who carries the Star Lens counts as a Light Source.', 'The pedestal itself carries no light-source label.'],
  [12562, /archway of \*\*Open Terrain\*\*/, 'The Gateway is "Sealed", but its archway is Open Terrain.', 'The archway is Open, as printed, and labelled gate, archway, and threshold. "Sealed" is a state that the scenario keeps: nobody leaves through it until 12608 opens it. It stands on the board edge, so nothing lies beyond it.'],
  [12636, /near the Central Ruin/, 'The figure draws the four zones 8 to 9" from the Ruin, and "near" with no distance is within 3" (R-23).', 'The ruling wins. The zones stand off the corners and sides of the Ruin, 6" or more apart, and the board says how far each lies from its place in the figure.'],
  [12691, /"Archive Hall" \(8"×4"\)/, 'A room\'s printed size does not say whether it includes the walls.', 'It is the floor. The walls stand outside it. The same reading holds at 13484 for the Laboratory.'],
  [12803, /left side aisle/, 'Left and right side aisles have no stated viewpoint.', 'One group stands in each aisle. The generator mirrors the board.'],
  [12946, /narrow passages \(1–2" wide\)/, 'Some passages are 1" wide.', 'A Large combatant can go from cavern to cavern, but not through every passage.'],
  [13012, /Path of Ledges/, 'Ledges are 1" wide, so a Large combatant cannot cross.', 'The board asks only one-square footprints to cross. Gaps count the empty squares between ledges.'],
  [13016, /in alcoves/, 'The rest of the board is Open Terrain (13012), but the Chests lie in alcoves.', 'Only the alcoves have rock around them.'],
  [13044, /the "start" side of the Chasm/, 'Nobody is said to choose the short edge at the start side.', 'The Setup Roll-off winner chooses it, as line 11111 says of any choice that a scenario leaves. Drawn at the top.'],
  [13082, /\*\*Collapsed Tunnel\*\* edges/, 'A battlefield edge has no depth, but a Collapsed Tunnel edge is Blocking Terrain. The text gives the fourth edge, opposite the Main Exit, no role.', 'A strip one square deep along each of the two edges. The fourth edge is solid rock and no Exit.'],
  [13151, /Guard Towers \(2" high, \*\*Impassable Terrain\*\*\)/, 'Towers are Impassable, but Chests and Elite Guards stand on them (13153, 13205).', 'The body is Impassable, and the top is Open Terrain at 2" (2.9.8). The sides are climbable.'],
  [13210, /normal alternating scenario placement/, 'No rule has this name.', 'The generator puts Group 2 on a legal square more than 6" from other groups and at least 8" from both zones where it can.'],
  [13258, /about 18" long/, 'The Under Passage is about 18" long, but it runs between short edges that are 36" apart.', 'It runs from edge to edge. The 18" is kept as text and not checked.'],
  [13295, /must escape via any battlefield edge/, 'The Hero may leave by any battlefield edge, but Blocking Terrain walls the Under Passage on both sides (13258).', 'Only the two short edges, where the Passage ends, have squares to leave by. The exit zone lists those squares.'],
  [13285, /farther from the Heart/, 'Party A\'s edge depends on the Heart, and the Heart\'s place depends on Party A\'s edge (13260).', 'The Heart goes in the half away from Party A, and at least 12" from Party A\'s edge.'],
  [13484, /ice-covered building footprints/, 'A building footprint is Blocking Terrain in the table of 2.9.1, but Heroes enter these.', 'Walls are Blocking. Floors are Open Terrain tagged as indoors, which is what Intense Cold (13526) reads.'],
  [13554, /\*\*5 Stone Sarcophagus\*\* markers/, 'A Sarcophagus has no size and no terrain type here.', 'One square of Impassable Terrain.'],
  [13785, /on the Ice Throne/, 'The Ice Throne has no terrain type.', 'Open Terrain that the Boss can stand on.'],
  [13717, /opposite battlefield edges/, 'The text does not say long or short edges. So do 14064, 14137, and 14373.', 'Either pair. The Setup Roll-off winner chooses the edge, as line 11111 says of any choice that a scenario leaves.'],
  [14037, /central Shifting Sands Zone/, 'The size of the Zone is not printed.', 'About 10" across as drawn, and always room for a Huge footprint, because the Sandwyrm emerges in it (14053).'],
  [14099, /a chest cavity that combatants may \*\*Climb\*\*/, 'The Colossus is Blocking Terrain that combatants stand on.', 'A Blocking body with Open upper surfaces at 1, 2, and 3" (14101). All of it is climbable.'],
  [14181, /central Obsidian Dais/, 'The size and the height of the Dais are not printed.', '6" by 6" as drawn, and 2" high, the height that 2.9.9 gives raised terrain.'],
  [14265, /accessible through an open entrance/, 'One entrance on a party\'s side of the mound would favour that party.', 'The printed layout keeps the drawn side. Generated boards put it on a flank.'],
  [14300, /patrolling murky water/, 'The murky water has no stated limits. The only rule that names it (14306) is about the inside of the mound.', 'Group 2 starts in the Shallow Water outside the mound.'],
  [14491, /with the Heartwood at its centre/, 'The Heartwood has no size and no terrain type.', 'Two by two squares of Blocking Terrain, as for a great tree.'],
  [14955, /nearest legal position/, 'The nearest legal position may lie outside the printed pattern.', 'An extra group first looks inside the pattern, then for the nearest legal square near it, and only then does the 6" spacing give way.'],
  [16235, /adjacent to the centre ruin/, 'The side of the ruin is not stated.', 'Drawn on the south side. Generated boards use the flanks, so that both parties are as far from it.'],
  [17639, /\*\*2\*\* ruins, carts, or low walls within \*\*4"\*\* of the centre/, 'The sides place terrain and markers by hand.', 'The generator places one of the two on each side\'s half, and one piece in each quarter.'],
  [17673, /along the battlefield midline/, 'The midline is not defined.', 'The row halfway between the two deployment edges.'],
  [5078, /standing stone, ancient tree, or natural terrain landmark/, 'No scenario calls a tree "ancient", and "natural terrain landmark" has no definition.', 'The Mother Tree, the Heartwood, and the largest Tree area on each other Greenmark board carry the label ancient-tree. Standing Stones carry standing-stone.'],
  [4953, /scenario-marked threshold, bridge, ford, gate, or archway/, 'No scenario marks these by a rule.', 'Doorways, building entrances, doors, and gates carry the label threshold, and gates also carry gate or archway. No scenario has a bridge or a ford. Rope walkways and ledges are not labelled as bridges.'],
];
/** The figures' notes cite lines of an earlier manuscript. Each old number maps to the line that now holds the words. */
const MOVED: Record<string, [number, RegExp]> = {
  12997: [13044, /"start" side of the Chasm/], 13164: [13210, /normal alternating scenario placement/], 13212: [13258, /about 18" long/], 13214: [13260, /at least 12" from Party A's deployment edge/],
  13239: [13285, /farther from the Heart/], 14252: [14300, /patrolling murky water/], 14258: [14306, /\*\*Murky Water:\*\*/],
};
const refresh = (ctx: Ctx, note: string): string => note.replace(/\b1\d{4}\b/g, (n) => {
  const [line, re] = MOVED[n] ?? fail(1, `a figure note cites line ${n}, and maps.ts does not know where that text is now`);
  return re.test(ctx.ms.line(line)) ? String(line) : fail(line, `the text does not match ${String(re)}`);
});

/* ------------------------------------------------------------------ the module */

/** Class of a piece that the figure does not draw: constrained when a printed requirement names it, otherwise illustrative. */
const classOf = (id: string, cs: MapSpec['constraints']): Drawn['status'] => {
  const base = id.replace(/\d+$/, '*');
  return cs.some((c) => c.kind !== 'count' && [c.a, c.b].some((r) => r?.split('|').some((x) => x === id || x === base))) ? 'CONSTRAINED' : 'ILLUSTRATIVE';
};
const centre = (cells: readonly Sq[], w: number): Pt => { let x = 0, y = 0; for (const s of cells) { x += (s % w) + 0.5; y += Math.floor(s / w) + 0.5; } return [x / cells.length, y / cells.length]; };

/** The printed layout: the drawing on squares, completed and corrected as the text asks. The nearest of many legal readings wins. */
function printed(spec: MapSpec, fig: Figure): { elements: MapSpec['elements']; moved: string[] } {
  const drawn: Record<string, Sq[]> = {}; const by = new Map(fig.elements.map((e) => [e.id, e]));
  for (const e of fig.elements) if (e.kind !== 'edge') drawn[e.id] = snap(e, spec.w);
  let best: { pieces: Piece[]; v: number } | null = null; const why = new Map<string, number>();
  for (let k = 1, got = 0; k <= 400 && got < 12; k++) {
    let pieces: Piece[];
    try { pieces = lay(spec, new Rnd(k, `${spec.id}/printed`), drawn).pieces; } catch (e) { if (!isFail(e)) throw e; why.set(e.message, (why.get(e.message) ?? 0) + 1); continue; }
    const { map, placed } = assemble(spec, pieces, false); const bad = verify(spec, map, placed, pieces);
    if (bad.length) { why.set(bad[0], (why.get(bad[0]) ?? 0) + 1); continue; }
    got++; let v = 0;
    for (const p of pieces) { const d = drawn[p.id]; if (d) { const [a, b] = centre(d, spec.w); const [c, e] = centre(p.cells, spec.w); v += Math.abs(a - c) + Math.abs(b - e); } }
    if (!best || v < best.v) best = { pieces, v };
  }
  if (!best) fail(fig.board_line, `no legal printed layout for ${spec.id}: ${[...why].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w, n]) => `${n}x ${w}`).join('; ')}`);
  const moved: string[] = [];
  const elements = best.pieces.map((p): MapSpec['elements'][number] => {
    const from = p.sem.find((s) => s.startsWith('drawn:'))?.slice(6) ?? p.id; const d = by.get(from); const K = KINDS[p.kind];
    const sem = [...new Set([...(K?.sem ?? []), ...p.sem.filter((s) => !s.startsWith('drawn:')), ...(p.mark ? ['mark'] : []), ...(p.h !== undefined ? [`level-${p.h}`] : [])])];
    const note: string[] = [];
    if (!d) note.push('not drawn; the text asks for it'); else {
      note.push(`${fig.fig} ${from}, ${d.lines.map(String).join(' and ')}`);
      if (drawn[from]) { const [a, b] = centre(drawn[from], spec.w); const [c, e] = centre(p.cells, spec.w); const far = Math.max(Math.abs(a - c), Math.abs(b - e)); if (far >= 1.5) { note.push(`drawn ${far.toFixed(1)}" away`); moved.push(p.id); } }
    }
    return {
      id: p.id, kind: p.kind, name: p.name, class: d ? d.status : classOf(p.id, spec.constraints), ...pack(p.cells, spec.w),
      ...(K ? { terrain: TYPE_NAMES[K.type], ...(K.tags.length ? { tags: [...K.tags] } : {}) } : {}), ...(sem.length ? { sem } : {}), note: note.join('; '),
    };
  });
  return { elements, moved };
}

/** Checks every kind of terrain against the table of standard assignments in 2.9.1, or against the scenario line that gives it. */
function checkKinds(ctx: Ctx): void {
  const TYPES = ['Open Terrain', 'Cover Terrain', 'Impassable Terrain', 'Blocking Terrain']; const sec = ctx.sec('2.9.1');
  const rows = new Map<string, number>(); for (let n = sec.n; n < sec.n + 80; n++) { const x = ctx.ms.line(n); if (/^\| .+ \| .+ \| .+ \|$/.test(x) && !/^\| (---|Feature)/.test(x)) rows.set(x, n); }
  const PRINTED: [keyof typeof TAG, string][] = [['difficult', 'Difficult Terrain'], ['natural', 'Natural'], ['slippery', 'Slippery Terrain'], ['shallow', 'Shallow Water'], ['deep', 'Deep Water']];
  const bad: [number, string][] = [];
  const one = (key: string, K: Kind): void => {
    if (K.line) { if (!ctx.ms.line(K.line).includes(K.row)) fail(K.line, `terrain kind ${key} expects "${K.row}"`); return; }
    const hit = [...rows].filter(([x]) => new RegExp(`(^|[^a-z])${K.row.replace(/[()]/g, '\\$&')}`, 'i').test(x.split('|')[1])); if (!hit.length) fail(sec.n, `no row of the terrain table names "${K.row}" (${key})`);
    const [row, n] = hit.find(([x]) => x.split('|')[2].includes(TYPES[K.type])) ?? fail(hit[0][1], `${key} is not ${TYPES[K.type]}`);
    for (const [t, name] of PRINTED) if (row.split('|')[3].includes(name) !== K.tags.includes(t) && !(t === 'natural' && K.type >= 2)) fail(n, `${key}: the tag ${name} differs`);
  };
  for (const [key, K] of Object.entries(KINDS)) try { one(key, K); } catch (e) { bad.push([(e as { line?: number }).line ?? sec.n, (e as Error).message]); }
  if (bad.length) fail(bad[0][0], bad.map((b) => b[1]).join('\n'));
}

/** Checks that every Monster, objective, and marker carries the name that its scenario prints. */
function checkNames(ctx: Ctx, specs: readonly MapSpec[]): void {
  const bad: [number, string][] = [];
  for (const s of specs) {
    let text = ''; for (let n = s.lines[0]; n <= s.lines[1]; n++) text += `${ctx.ms.line(n)}\n`; text = text.replace(/\*+/g, '').toLowerCase();
    for (const e of s.elements) if (e.kind === 'monster' || e.kind === 'marker' || e.sem?.includes('mark')) {
      if (e.sem?.includes('group')) continue;
      // What the boards add to a printed name: a number, a word in brackets or after a colon, and the furniture that holds the thing
      const name = e.name.replace(/ \(.*\)$/, '').replace(/:.*$/, '').replace(/ \d+$/, '').replace(/ (lectern|pedestal)$/, ''); if (!text.includes(name.toLowerCase())) bad.push([s.lines[0], `${s.id}: the text never says "${name}" (${e.id})`]);
    }
  }
  if (bad.length) fail(bad[0][0], bad.map((b) => b[1]).join('\n'));
}
/** Checks that every choice of a party in mapgen.ts is still in the text. */
function checkChoices(ctx: Ctx, specs: readonly MapSpec[]): void {
  for (const s of specs) for (const c of setupChoices(s)) if (!ctx.ms.line(c.line).replace(/\*+/g, '').includes(c.quote)) fail(c.line, `${s.id}: the text does not say "${c.quote}"`);
}

const maps: ExtractModule = {
  name: 'maps',
  run(ctx) {
    checkKinds(ctx);
    const figs = JSON.parse(readFileSync(join(REPO, 'figures/src/scenario_specs.json'), 'utf8')) as Figures; const only = process.env.MAPS_ONLY?.split(',');
    const specs = TEXTS.filter((t) => !only || only.includes(t.id)).map((t): MapSpec => {
      const fig = figs.scenarios[t.key] ?? figs.appendix[t.key] ?? fail(t.lines[0], `scenario_specs.json has no ${t.key}`); const n = fig.board_in ?? 36;
      const size = ctx.ms.line(fig.board_line).match(/(\d+)"×(\d+)"/); if (!size || Number(size[1]) !== n) fail(fig.board_line, `the board is not ${n}" wide`);
      const r = new Reader(ctx); t.read(r);
      const spec: MapSpec = { id: t.id, w: n, h: n, climate: t.climate, lines: t.lines, elements: [], constraints: r.out,
        undrawn: (fig.undrawn ?? []).map((u) => `${u.what}: ${u.why} (${u.lines.join(', ')})`), ambiguities: (fig.ambiguities ?? []).map((a) => refresh(ctx, a)) };
      const p = printed(spec, fig); spec.elements = p.elements;
      return spec;
    });
    checkNames(ctx, specs); checkChoices(ctx, specs);
    const oddities = ODDITIES.map(([line, re, what, reading]): Oddity => (re.test(ctx.ms.line(line)) ? { line, what, reading } : fail(line, `the text does not match ${String(re)}`)));
    for (const id of boardIds()) if (!only && !specs.some((s) => s.id === id)) fail(1, `mapgen.ts lays out ${id}, but maps.ts has no text for it`);
    return { files: { 'maps.json': specs }, ledger: [], oddities, counts: { boards: specs.length, constraints: specs.reduce((a, s) => a + s.constraints.length, 0), elements: specs.reduce((a, s) => a + s.elements.length, 0) } };
  },
};
export default maps;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = maps.run(loadCtx()); const changed = writeJson(join(GAME, 'data/generated/maps.json'), r.files['maps.json']);
  console.log(`maps.json: ${Object.entries(r.counts ?? {}).map(([k, v]) => `${v} ${k}`).join(', ')}${changed ? '' : ' (no change)'}`);
}
