// The heading tree, with line ranges.
import type { Block, HeadingBlock, TableBlock } from './blocks.ts';
import { fail } from './error.ts';
import { plain } from './inline.ts';
import { anchorSlug } from './slug.ts';

export interface Section {
  level: number;
  /** Printed heading: '4.3.1 Interact [1 AP]'. */
  title: string;
  /** Heading without its number, letter, or closing tag: 'Interact'. */
  name: string;
  /** Printed section number: '4.3.1', '10', 'A.2', 'C'. Undefined for a titled subsection. */
  num?: string;
  /** Closing tag with its brackets: '[1 AP]', '[Skirmisher]', '[Intro]'. */
  tag?: string;
  /** GitHub-style anchor, unique in the book. */
  anchor: string;
  /** Heading line. */
  n: number;
  /** Last line of text before the next heading of any level. */
  bodyEnd: number;
  /** Last line of text before the next heading of the same or a higher level. */
  end: number;
  parent: Section | null;
  children: Section[];
  /** Blocks between this heading and the next one of any level. */
  body: Block[];
}

const NUMBER = /^(?:Appendix )?(\d+(?:\.\d+)*|[A-Z](?:\.\d+)+|(?<=Appendix )[A-Z])\.? +(.*)$/;
const LETTER = /^[A-Z]\. +(.*)$/;

function makeSection(h: HeadingBlock, parent: Section | null, anchor: string): Section {
  const title = plain(h.x);
  let name = title;
  let num: string | undefined, tag: string | undefined;
  const m = NUMBER.exec(title);
  if (m) { num = m[1]; name = m[2]; } else name = LETTER.exec(title)?.[1] ?? title;
  const t = /^(.*?)\s*(\[[^\]]*\])$/.exec(name);
  if (t) { name = t[1]; tag = t[2]; }
  return { level: h.level, title, name, ...(num ? { num } : {}), ...(tag ? { tag } : {}), anchor, n: h.n, bodyEnd: h.n, end: h.n, parent, children: [], body: [] };
}

/** Builds the tree from top-level blocks. Returns every section in book order. */
export function buildSections(blocks: Block[]): Section[] {
  const all: Section[] = [];
  const seen = new Map<string, number>();
  const stack: Section[] = [];
  for (const b of blocks) {
    if (b.t !== 'h') {
      const cur = stack[stack.length - 1];
      if (!cur) fail(b.n, 'text before the first heading');
      cur.body.push(b);
      if (b.t === 'hr') continue;
      cur.bodyEnd = b.end;
      for (const s of stack) s.end = b.end;
      continue;
    }
    while (stack.length && stack[stack.length - 1].level >= b.level) stack.pop();
    const base = anchorSlug(b.x);
    const k = seen.get(base) ?? 0;
    seen.set(base, k + 1);
    const s = makeSection(b, stack[stack.length - 1] ?? null, k ? `${base}-${k}` : base);
    s.parent?.children.push(s);
    for (const p of stack) p.end = b.n;
    stack.push(s);
    all.push(s);
  }
  const nums = new Map<string, number>();
  for (const s of all) {
    if (!s.num) continue;
    const at = nums.get(s.num);
    if (at !== undefined) fail(s.n, `section ${s.num} is already at line ${at}`);
    nums.set(s.num, s.n);
  }
  return all;
}

/** This section and everything under it, in book order. */
export function subtree(s: Section): Section[] {
  return [s, ...s.children.flatMap(subtree)];
}
/** Every block under a section, its subsections included (their headings are not). */
export function allBlocks(s: Section): Block[] {
  return subtree(s).flatMap((x) => x.body);
}
/** Printed number of the nearest numbered section at or above this one. */
export function sectionNumber(s: Section): string {
  for (let p: Section | null = s; p; p = p.parent) if (p.num) return p.num;
  return fail(s.n, `no numbered section above ${s.title}`);
}
/** Chapter (level 2 section) that holds a section. */
export function chapterOf(s: Section): Section {
  let p = s;
  while (p.level > 2 && p.parent) p = p.parent;
  return p;
}
/** The only child whose name matches. Throws if none or several do. */
export function child(s: Section, name: string | RegExp): Section {
  const hit = s.children.filter((c) => (typeof name === 'string' ? c.name === name : name.test(c.name)));
  if (hit.length !== 1) fail(s.n, `${s.title}: ${hit.length} subsections match ${String(name)}`);
  return hit[0];
}
/** Tables of a section's own body, in order. */
export function tables(s: Section): TableBlock[] {
  return s.body.filter((b): b is TableBlock => b.t === 'table');
}
/** The only table of a section's own body. */
export function onlyTable(s: Section): TableBlock {
  const t = tables(s);
  if (t.length !== 1) fail(s.n, `${s.title}: expected one table, found ${t.length}`);
  return t[0];
}
