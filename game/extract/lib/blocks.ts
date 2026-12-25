// A small, strict Markdown block parser for the constructs the manuscript uses. Every block keeps its lines.
import { fail } from './error.ts';

export type Align = 'l' | 'r' | 'c';
export interface HeadingBlock { t: 'h'; n: number; end: number; level: number; x: string }
/** `x` keeps the inline Markdown; '\n' marks the manuscript's own line breaks. */
export interface ParaBlock { t: 'p'; n: number; end: number; x: string }
export interface QuoteBlock { t: 'q'; n: number; end: number; x: string }
export interface ListItem { n: number; end: number; x: string; /** Blocks inside the item after its first paragraph. */ sub: Block[] }
export interface ListBlock { t: 'ul' | 'ol'; n: number; end: number; /** First number of an ordered list. */ start: number; items: ListItem[] }
/** One table row. `n` is its line. */
export interface Row { n: number; cells: string[] }
export interface TableBlock { t: 'table'; n: number; end: number; align: Align[]; head: string[]; rows: Row[] }
export interface HrBlock { t: 'hr'; n: number; end: number }
export type Block = HeadingBlock | ParaBlock | QuoteBlock | ListBlock | TableBlock | HrBlock;

interface Src { x: string; n: number }

const HEADING = /^(#{1,6}) +(.*?) *$/;
const HR = /^ {0,3}(?:-{3,}|\*{3,}) *$/;
const ITEM = /^( {0,3})([-*+]|\d+[.)])( +)(.*)$/;
const SEPARATOR = /^\|(?: *:?-+:? *\|)+ *$/;

const blank = (x: string): boolean => x.trim() === '';
/** Does this line start a block that can end a paragraph? (CommonMark: a list interrupts only as a bullet or from 1.) */
function interrupts(x: string): boolean {
  if (HEADING.test(x) || HR.test(x) || x.startsWith('>') || x.startsWith('|')) return true;
  const m = ITEM.exec(x);
  return !!m && (!/\d/.test(m[2]) || parseInt(m[2], 10) === 1);
}

/** Text of a paragraph: its lines joined with '\n', and '<br>' turned into the same line break. */
function joinLines(src: Src[]): string {
  return src.map((s) => s.x.trim()).join('\n').replace(/ *<br *\/?> *\n?/gi, '\n').replace(/\n+$/, '');
}

/** Cells of one table line, trimmed. */
export function splitRow(line: string, n: number): string[] {
  const x = line.trim();
  if (!x.startsWith('|') || !x.endsWith('|')) fail(n, `table row is not closed: ${x.slice(0, 60)}`);
  if (x.includes('\\')) fail(n, 'escaped character in a table row is not supported');
  return x.slice(1, -1).split('|').map((c) => c.trim());
}

function parseTable(src: Src[], i: number): TableBlock {
  const head = splitRow(src[i].x, src[i].n);
  const align = splitRow(src[i + 1].x, src[i + 1].n).map((c): Align => (c.endsWith(':') ? (c.startsWith(':') ? 'c' : 'r') : 'l'));
  if (align.length !== head.length) fail(src[i].n, 'table separator does not match its header');
  const rows: Row[] = [];
  let j = i + 2;
  for (; j < src.length && src[j].x.startsWith('|'); j++) {
    const cells = splitRow(src[j].x, src[j].n);
    if (cells.length !== head.length) fail(src[j].n, `row has ${cells.length} cells, its header has ${head.length}`);
    rows.push({ n: src[j].n, cells });
  }
  return { t: 'table', n: src[i].n, end: src[j - 1].n, align, head, rows };
}

/** Parses source lines (already stripped of their container's indent) into blocks. */
function parseSrc(src: Src[]): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < src.length) {
    const { x, n } = src[i];
    if (blank(x)) { i++; continue; }
    const h = HEADING.exec(x);
    if (h) { out.push({ t: 'h', n, end: n, level: h[1].length, x: h[2] }); i++; continue; }
    if (HR.test(x)) { out.push({ t: 'hr', n, end: n }); i++; continue; }
    if (x.startsWith('|')) {
      if (i + 1 >= src.length || !SEPARATOR.test(src[i + 1].x)) fail(n, 'line starts with a pipe but is not a table');
      const t = parseTable(src, i);
      out.push(t);
      i += t.rows.length + 2;
      continue;
    }
    if (x.startsWith('>')) {
      let j = i;
      while (j < src.length && src[j].x.startsWith('>')) j++;
      const inner = src.slice(i, j).map((s) => ({ x: s.x.replace(/^> ?/, ''), n: s.n }));
      if (inner.some((s) => blank(s.x) || interrupts(s.x))) fail(n, 'only a single paragraph is supported inside a quotation');
      out.push({ t: 'q', n, end: src[j - 1].n, x: joinLines(inner) });
      i = j;
      continue;
    }
    if (ITEM.test(x)) { const [list, j] = parseList(src, i); out.push(list); i = j; continue; }
    if (/^ {4}/.test(x)) fail(n, 'an indented block outside a list is not supported');
    let j = i + 1;
    while (j < src.length && !blank(src[j].x) && !interrupts(src[j].x)) j++;
    out.push({ t: 'p', n, end: src[j - 1].n, x: joinLines(src.slice(i, j)) });
    i = j;
  }
  return out;
}

function parseList(src: Src[], from: number): [ListBlock, number] {
  const first = ITEM.exec(src[from].x)!;
  const kind = (mark: string): string => (/\d/.test(mark) ? 'ol' + mark.slice(-1) : mark);
  const type = kind(first[2]);
  const items: ListItem[] = [];
  let i = from;
  let last = from;
  while (i < src.length) {
    const m = ITEM.exec(src[i].x);
    if (!m || kind(m[2]) !== type || HR.test(src[i].x)) break;
    const width = m[1].length + m[2].length + m[3].length;
    const body: Src[] = [{ x: m[4], n: src[i].n }];
    let j = i + 1;
    let end = i;
    for (; j < src.length; j++) {
      const y = src[j].x;
      if (blank(y)) { body.push({ x: '', n: src[j].n }); continue; }
      const indent = y.length - y.trimStart().length;
      if (indent >= width) body.push({ x: y.slice(width), n: src[j].n });
      // Lazy continuation: plain text directly under an item's text belongs to it.
      else if (!blank(src[j - 1].x) && !interrupts(y) && !ITEM.test(y)) body.push({ x: y, n: src[j].n });
      else break;
      end = j;
    }
    const sub = parseSrc(body.slice(0, end - i + 1));
    const lead = sub.shift();
    if (!lead || lead.t !== 'p') fail(src[i].n, 'a list item must start with text');
    items.push({ n: src[i].n, end: src[end].n, x: lead.x, sub });
    last = end;
    i = j;
  }
  const t = type.startsWith('ol') ? 'ol' : 'ul';
  const start = t === 'ol' ? parseInt(first[2], 10) : 0;
  return [{ t, n: src[from].n, end: src[last].n, start, items }, last + 1];
}

/** Parses the whole manuscript (or any run of lines) into top-level blocks. `first` is the line number of lines[0]. */
export function parseBlocks(lines: string[], first = 1): Block[] {
  return parseSrc(lines.map((x, k) => ({ x, n: k + first })));
}
