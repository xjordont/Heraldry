// What a module gets: the parsed book, ways to find things in it, and the results of the modules it needs.
import type { GeneratedFiles, LedgerInput, Oddity, RuleGen, Sourced } from '../../src/data/gen.ts';
import type { DmgType } from '../../src/engine/types.ts';
import { parseBlocks } from './blocks.ts';
import type { Block } from './blocks.ts';
import type { DmgTypes } from './dice.ts';
import { expectCount, fail } from './error.ts';
import { isFlavour, plain } from './inline.ts';
import { buildSections, onlyTable } from './sections.ts';
import type { Section } from './sections.ts';
import { readManuscript, sha256 } from './source.ts';
import type { Manuscript } from './source.ts';
import { records } from './table.ts';

export interface Ctx {
  ms: Manuscript;
  /** Every top-level block of the book, headings included. */
  blocks: Block[];
  /** Every section in book order. */
  sections: Section[];
  /** Damage types and their printed abbreviations (5.4.3). */
  types: DmgTypes;
  /** A section by its printed number: sec('7.7'), sec('A.3'), sec('9'). Throws if there is none. */
  sec(num: string): Section;
  /** The section that holds a line. */
  at(line: number): Section;
  /** `data` of a module named in this module's `needs`. */
  use<T>(module: string): T;
}

export interface ModuleResult {
  /** Files under data/generated/, by name, in the shapes that `Generated` in src/data/gen.ts declares. Arrays print one element on each line. */
  files: Partial<GeneratedFiles>;
  /** Entries for the ledger. See `ledger()`. */
  ledger: LedgerInput[];
  /** Rules in prose from this module's own chapters (see proseRules). They join rules.json and the ledger by themselves. */
  rules?: RuleGen[];
  /** Printed errors and outliers, with the reading used. */
  oddities?: Oddity[];
  /** For modules that name this one in `needs`. */
  data?: unknown;
  /** Counts to print, already asserted with expectCount(). */
  counts?: Record<string, number>;
}
export interface ExtractModule {
  /** Same as the file name without '.ts'. */
  name: string;
  /** Modules that must run first. */
  needs?: string[];
  run(ctx: Ctx): ModuleResult;
}

/**
 * Builds an entry: its lines, exact text, hash, flavour (every wholly italic paragraph in it, without asterisks), and the
 * fields given. `at` is a section (its heading and everything under it), a block, a list item, a table row, or a line range.
 */
export function entry<T extends object>(ctx: Ctx, id: string, name: string, at: Place, rest: T): Sourced & T {
  return entryOf(ctx, id, name, [placeLines(at)], rest);
}
/** Builds an entry whose text is not one unbroken run: `lines` spans it, and `parts` lists the runs. */
export function entryOf<T extends object>(ctx: Ctx, id: string, name: string, parts: [number, number][], rest: T): Sourced & T {
  const runs = mergeRuns(ctx, parts);
  const text = runs.map(([a, b]) => ctx.ms.slice(a, b)).join('\n\n');
  if (!text.trim()) fail(parts[0]?.[0] ?? 1, `entry ${id} is empty`);
  const flavour = runs.flatMap(([a, b]) => flavourIn(ctx, a, b)).join('\n\n');
  return {
    id, name, lines: [runs[0][0], runs[runs.length - 1][1]], ...(runs.length > 1 ? { parts: runs } : {}),
    text, hash: hashText(text), ...(flavour ? { flavour } : {}), ...rest,
  };
}
/** Flavour paragraphs that lie wholly between two lines. */
function flavourIn(ctx: Ctx, a: number, b: number): string[] {
  const out: string[] = [];
  let lo = 0, hi = ctx.blocks.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ctx.blocks[mid].n < a) lo = mid + 1; else hi = mid; }
  for (let i = lo; i < ctx.blocks.length && ctx.blocks[i].n <= b; i++) {
    const x = ctx.blocks[i];
    if (x.t === 'p' && x.end <= b && isFlavour(x.x)) out.push(plain(x.x));
  }
  return out;
}
/** Joins line ranges that have only blank lines between them. */
function mergeRuns(ctx: Ctx, parts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of parts) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) fail(a, 'entry parts overlap or are out of order');
    if (last && !ctx.ms.slice(last[1] + 1, a - 1).trim()) last[1] = b;
    else out.push([a, b]);
  }
  return out;
}

/** A place in the book: a whole section with its subsections, one block, list item, or table row, or lines [a, b]. */
export type Place = Section | { n: number; end?: number } | [number, number];
export function placeLines(at: Place): [number, number] {
  if (Array.isArray(at)) return at;
  return [at.n, at.end ?? at.n];
}

/** First 16 hex digits of the sha256 of a text. */
export const hashText = (text: string): string => sha256(text).slice(0, 16);

/** Ledger entries of one kind. The gate comes from the chapter, and the hash from the entry. */
export function ledger(kind: string, entries: Sourced[]): LedgerInput[] {
  return entries.map((e) => ({ kind, e }));
}

/** Damage types from the table and the list in 5.4.3. */
function readTypes(s: Section): DmgTypes {
  const rows = records(onlyTable(s));
  expectCount('damage types', rows.length, 12, s.n);
  const byAbbr = new Map(rows.map((r) => [r.row.cells[0].replace(/\*/g, ''), r.row.cells[1] as DmgType]));
  const names = new Set<string>(byAbbr.values());
  const list = s.body.find((b) => b.t === 'p' && /^\*\*[a-z]+(?:, [a-z]+)+\*\*$/.test(b.x));
  if (!list || list.t !== 'p') fail(s.n, 'no list of damage types');
  const printed = list.x.replace(/\*/g, '').split(', ');
  if (printed.length !== names.size || printed.some((x) => !names.has(x))) fail(list.n, 'the list and the table of damage types differ');
  return { byAbbr, names };
}

let cached: Ctx | null = null;
/** Reads and parses the active manuscript. Cached for the process. */
export function loadCtx(): Ctx {
  if (cached) return cached;
  const ms = readManuscript();
  const blocks = parseBlocks(ms.lines);
  const sections = buildSections(blocks);
  const byNum = new Map(sections.filter((s) => s.num).map((s) => [s.num!, s]));
  const sec = (num: string): Section => byNum.get(num) ?? fail(1, `there is no section ${num}`);
  cached = {
    ms, blocks, sections, types: readTypes(sec('5.4.3')), sec,
    at: (line) => {
      let lo = 0, hi = sections.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (sections[mid].n <= line) lo = mid; else hi = mid - 1; }
      return sections[lo];
    },
    use: (m) => { throw new Error(`module ${m} is not in this module's needs`); },
  };
  return cached;
}
