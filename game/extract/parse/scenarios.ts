// What the adventure modules share: Climates by their printed names, labelled lines, and coin formulas.
import type { Climate } from '../../src/engine/types.ts';
import { expectCount, fail, isCost, must, onlyTable, parseCost, plain, records, slug } from '../lib/index.ts';
import type { Ctx, Section } from '../lib/index.ts';
import type { CoinFormula, TextBlock } from '../../src/data/gen.ts';

/** '**N. Name.**' or '**N. Name**': a numbered title that fills its line. */
export const NUMBERED = /^\*\*(\d+)\. ([^*]+?)\.?\*\*$/;

/** The six Climates by printed name ('The Mire' is 'mire'), in the order of the Climate roll in 10.1.1. */
export function climates(ctx: Ctx): Map<string, Climate> {
  const t = onlyTable(ctx.sec('10.1.1'));
  const out = new Map<string, Climate>();
  for (const { cell } of records(t)) out.set(cell.Climate, slug(cell.Climate.replace(/^The /, '')) as Climate);
  expectCount('Climates', out.size, 6, t.n);
  return out;
}
/** Subsections 'Climate N: <name> <what>', one for each Climate, in order. */
export function climateSections(ctx: Ctx, under: Section, what: RegExp): { s: Section; climate: Climate; name: string }[] {
  const all = climates(ctx);
  const found = under.children.filter((s) => /^Climate \d+: /.test(s.title));
  expectCount(`Climates under ${under.title}`, found.length, all.size, under.n);
  const names = [...all.keys()];
  return found.map((s, i) => {
    const m = /^Climate (\d+): (.+)$/.exec(s.title)!;
    const name = m[2].replace(what, '');
    if (name === m[2] || name !== names[i] || Number(m[1]) !== i + 1) fail(s.n, `expected Climate ${i + 1}, ${names[i]}, found ${s.title}`);
    return { s, climate: must(all.get(name), s.n, `unknown Climate ${name}`), name };
  });
}

/** A line that opens with '**Label:** ' or '**Label**: '. */
const LABEL = /^\*\*([^*]+?)(?::\*\*|\*\*:)\s*/;
export interface Label { label: string; tag?: string; paren?: string; ap?: number; text: string }
/** Reads the label that opens a line. Returns null if there is none. */
export function readLabel(x: string, line: number): Label | null {
  const m = LABEL.exec(x);
  if (!m) return null;
  let label = m[1].trim();
  const out: Label = { label, text: x.slice(m[0].length) };
  const tag = /\s*(\[[^\]]*\])$/.exec(label);
  if (tag) { label = label.slice(0, tag.index); out.tag = tag[1]; if (isCost(tag[1])) out.ap = parseCost(tag[1], line).ap; }
  const paren = /^(.+?)\s*\(([^()]*)\)$/.exec(label);
  if (paren) { label = paren[1]; out.paren = paren[2]; }
  out.label = label;
  return out;
}

/**
 * Splits lines a to b at every line that opens with a label. A paragraph without one goes on with the label above it, unless
 * that label shares its paragraph with others ('Interact', 'Success', and 'Failure' on three lines): then nothing goes on, and
 * the paragraph becomes a block whose label is ''. Blank lines at an end are dropped.
 */
export function labelledLines(ctx: Ctx, a: number, b: number): (TextBlock & Label)[] {
  const out: (TextBlock & Label)[] = [];
  let shared = 0;
  for (let n = a; n <= b; n++) {
    const x = ctx.ms.line(n);
    const l = readLabel(x, n);
    const fresh = n === a || !ctx.ms.line(n - 1).trim();
    if (l) {
      shared = fresh ? 1 : shared + 1;
      out.push({ ...l, line: n, end: n });
    } else if (x.trim() && fresh && shared > 1) {
      shared = 0;
      out.push({ label: '', text: x, line: n, end: n });
    } else {
      const last = must(out[out.length - 1], n, `expected a label, found: ${x.slice(0, 60)}`);
      last.text += `\n${x}`;
      if (x.trim()) last.end = n;
    }
  }
  for (const o of out) o.text = o.text.trim();
  return out;
}

const COINS = /(?:(\d+) × )?\((\d+) \+ \((\d+) × APL\)\)(?:\/(\d+))? Coins/g;
const MINIMUM = /^\**,? (?:to a |rounded down, )?minimum(?: of)? \*\*(\d+)c\*\*/;
/** Every number of Coins between two lines that grows with APL. Throws if a coin formula has another shape. */
export function coinsIn(ctx: Ctx, a: number, b: number): CoinFormula[] {
  const out: CoinFormula[] = [];
  for (let line = a; line <= b; line++) {
    const x = ctx.ms.line(line);
    let read = 0;
    for (const m of x.matchAll(COINS)) {
      const [raw, times, base, per, div] = m;
      const min = MINIMUM.exec(x.slice(m.index + raw.length));
      let expr = `(${base} + ${per} * apl)`;
      if (times) expr = `${times} * ${expr}`;
      if (div) expr = `${expr} / ${div}`;
      if (min) expr = `max(${min[1]}, ${expr})`;
      out.push({ raw: raw + (min ? min[0].replace(/\*/g, '') : ''), expr: times || div || min ? expr : expr.slice(1, -1), line });
      read++;
    }
    const printed = x.match(/× APL\)\)(?!\) \/)/g)?.length ?? 0;
    if (printed !== read) fail(line, `${printed} coin formulas are printed, and ${read} can be read`);
  }
  return out;
}

/** AP costs of every 'Interact [n AP]' in a text, in order. */
export function interactCosts(text: string, line: number): number[] {
  return [...plain(text).matchAll(/Interact (\[[^\]]+\])/g)].map((m) => must(parseCost(m[1], line).ap, line, `no AP in ${m[1]}`));
}
