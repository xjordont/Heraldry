// The Codex: the whole manuscript as typeset blocks with stable anchors, and an index of game terms.
import type { CodexBlock, CodexItem, CodexPrint, GlossaryTerm, Oddity } from '../src/data/gen.ts';
import { linesOf } from '../src/data/load.ts';
import type { Block } from './lib/index.ts';
import { chapterOf, expectCount, fail, labelled, plain, spans } from './lib/index.ts';
import type { Ctx, ExtractModule, Section } from './lib/index.ts';

/** Typeset blocks for a run of parsed blocks. `anchorOf` names headings and tables by line. */
function toCodex(blocks: Block[], anchorOf: (b: Block) => string): CodexBlock[] {
  return blocks.map((b): CodexBlock => {
    switch (b.t) {
      case 'h': return { t: 'h', l: b.level, id: anchorOf(b), n: b.n, x: b.x };
      case 'p': case 'q': return { t: b.t, n: b.n, x: b.x };
      case 'hr': return { t: 'hr', n: b.n };
      case 'table': return { t: 'table', id: anchorOf(b), n: b.n, a: b.align, h: b.head, r: b.rows.map((r) => r.cells) };
      default: {
        const i = b.items.map((it): CodexItem => (it.sub.length ? { x: it.x, b: toCodex(it.sub, anchorOf) } : it.x));
        return { t: b.t, n: b.n, ...(b.t === 'ol' && b.start !== 1 ? { s: b.start } : {}), i };
      }
    }
  });
}

/** Every word of the codex in order, its marks included; the numbers of ordered lists are put back. */
export function codexWords(blocks: CodexBlock[]): string[] {
  const out: string[] = [];
  const add = (x: string): void => { for (const w of x.split(/\s+/)) if (w) out.push(w); };
  for (const b of blocks) {
    if (b.t === 'h' || b.t === 'p' || b.t === 'q') add(b.x);
    else if (b.t === 'table') { b.h.forEach(add); for (const r of b.r) r.forEach(add); }
    else if (b.t !== 'hr') {
      b.i.forEach((it, k) => {
        if (b.t === 'ol') out.push(`${(b.s ?? 1) + k}.`);
        add(typeof it === 'string' ? it : it.x);
        if (typeof it !== 'string') out.push(...codexWords(it.b));
      });
    }
  }
  return out;
}

/** Every word of the raw manuscript with its line. Reads line by line and shares no code with the block parser. */
export function manuscriptWords(lines: string[]): { w: string; n: number }[] {
  const out: { w: string; n: number }[] = [];
  lines.forEach((raw, k) => {
    let x = raw;
    if (/^\s*-{3,}\s*$/.test(x) || /^\|[\s:|-]+\|\s*$/.test(x)) return;
    if (x.startsWith('|')) x = x.replace(/\|/g, ' ');
    x = x.replace(/^#{1,6} /, '').replace(/^\s*- /, '').replace(/^> ?/, '').replace(/<br>/g, ' ');
    for (const w of x.split(/\s+/)) if (w) out.push({ w, n: k + 1 });
  });
  return out;
}

/** Throws at the first word where the codex and the manuscript differ. Returns the number of words. */
export function checkRoundTrip(blocks: CodexBlock[], lines: string[]): number {
  const got = codexWords(blocks);
  const want = manuscriptWords(lines);
  for (let i = 0; i < Math.max(got.length, want.length); i++) {
    if (got[i] !== want[i]?.w) fail(want[i]?.n ?? lines.length, `codex word ${i + 1} is ${got[i]}, the manuscript has ${want[i]?.w}`);
  }
  return want.length;
}

/** The lines that the codex alone would print otherwise: with them it gives back the whole manuscript. */
function otherwise(blocks: CodexBlock[], lines: string[]): CodexPrint {
  const mine = linesOf(blocks, []);
  if (mine.length - 1 > lines.length) fail(lines.length, 'the codex is longer than the manuscript');
  return lines.flatMap((x, k): CodexPrint => (x === (mine[k + 1] ?? '') ? [] : [[k + 1, x]]));
}

/** Anchors by line: a heading's own, and '<section>--table', '<section>--table-2', ... for tables. */
function anchors(ctx: Ctx): Map<number, string> {
  const out = new Map<number, string>();
  for (const s of ctx.sections) {
    out.set(s.n, s.anchor);
    let k = 0;
    const visit = (blocks: Block[]): void => {
      for (const b of blocks) {
        if (b.t === 'table') { k++; out.set(b.n, `${s.anchor}--table${k > 1 ? `-${k}` : ''}`); }
        if (b.t === 'ul' || b.t === 'ol') b.items.forEach((it) => visit(it.sub));
      }
    };
    visit(s.body);
  }
  const used = new Set(out.values());
  if (used.size !== out.size) fail(1, 'two codex anchors are the same');
  return out;
}

/** Every inline mark closes inside its own block, item, or cell, and every '#' link has a target. */
function checkInline(blocks: CodexBlock[], ids: Set<string>): number {
  let links = 0;
  const check = (x: string, n: number): void => {
    if (!spans(x)) fail(n, `bold or italics left open: ${x.slice(0, 80)}`);
    for (const m of x.matchAll(/\]\(([^)]*)\)/g)) {
      links++;
      if (!m[1].startsWith('#') || !ids.has(m[1].slice(1))) fail(n, `link to nowhere: ${m[1]}`);
    }
  };
  for (const b of blocks) {
    if (b.t === 'h' || b.t === 'p' || b.t === 'q') check(b.x, b.n);
    else if (b.t === 'table') { b.h.forEach((x) => check(x, b.n)); b.r.forEach((r, k) => r.forEach((x) => check(x, b.n + 2 + k))); }
    else if (b.t !== 'hr') for (const it of b.i) {
      check(typeof it === 'string' ? it : it.x, b.n);
      if (typeof it !== 'string') links += checkInline(it.b, ids);
    }
  }
  return links;
}

const REF = /\*\*(\d+(?:\.\d+)*|[A-Z]\.\d+(?:\.\d+)*)(?=[ *])[^*]*\*\*/g;
/** Sections named by bold numbers in a text ('See **7.11**'), in order, once each. */
export function sectionRefs(ctx: Ctx, md: string): Section[] {
  const nums = new Set([...md.matchAll(REF)].map((m) => m[1]));
  return ctx.sections.filter((s) => s.num !== undefined && nums.has(s.num) && (s.num.includes('.') || md.includes(`**${s.num}. `)))
    .sort((a, b) => md.indexOf(`**${a.num}`) - md.indexOf(`**${b.num}`));
}

/** Terms of the glossary, and every unique heading of the rules chapters. */
function glossary(ctx: Ctx): GlossaryTerm[] {
  const sec = ctx.sections.find((s) => /^Glossary\b/.test(s.name)) ?? fail(1, 'no glossary section');
  // Headings of the numbered chapters, by name. A name used more than once explains nothing on its own.
  const heads = new Map<string, Section[]>();
  for (const s of ctx.sections) {
    if (!/^\d/.test(chapterOf(s).num ?? '')) continue;
    const key = s.name.replace(/\s*\([^()]*\)$/, '').toLowerCase();
    heads.set(key, [...(heads.get(key) ?? []), s]);
  }
  const headed = (term: string): Section | undefined => {
    const hit = heads.get(term.toLowerCase());
    return hit?.length === 1 ? hit[0] : undefined;
  };
  const out = new Map<string, GlossaryTerm>();
  for (const b of sec.body) {
    const l = b.t === 'p' ? labelled(b.x) : null;
    if (b.t !== 'p' || !l) { if (b !== sec.body[0]) fail(b.n, 'the glossary has a block that is not a term'); continue; }
    // The printed label, whole: 'Armour Dice (AD)', 'Poisoned [dX]'.
    const term = plain(/^\*\*([^*]+?):?\*\*/.exec(b.x)![1]);
    if (out.has(term.toLowerCase())) fail(b.n, `glossary term ${term} appears twice`);
    const see = sectionRefs(ctx, l.text);
    const cited = /\bSee\b/.test(l.text) ? sectionRefs(ctx, l.text.slice(l.text.lastIndexOf('See')))[0] : undefined;
    const anchor = (headed(l.name) ?? (l.paren ? headed(l.paren) : undefined) ?? cited ?? sec).anchor;
    out.set(term.toLowerCase(), { term, anchor, def: l.text, ...(see.length ? { see: see.map((s) => s.anchor) } : {}), line: b.n });
  }
  for (const s of ctx.sections) {
    if (s.level < 3 || !/^\d/.test(chapterOf(s).num ?? '') || headed(s.name.replace(/\s*\([^()]*\)$/, '')) !== s) continue;
    const term = s.name.replace(/\s*\([^()]*\)$/, '');
    if (!out.has(term.toLowerCase())) out.set(term.toLowerCase(), { term, anchor: s.anchor, line: s.n });
  }
  return [...out.keys()].sort().map((k) => out.get(k)!);
}

/** Printed outliers that shape alone shows: a section number that does not exist, a label's colon left out of its bold, and a table row whose label is not bold like the rest. */
function findOddities(ctx: Ctx): Oddity[] {
  const out: Oddity[] = [];
  const nums = new Set(ctx.sections.map((s) => s.num));
  ctx.ms.lines.forEach((x, k) => {
    for (const m of x.matchAll(REF)) if (m[1].includes('.') && !nums.has(m[1])) out.push({ line: k + 1, what: `points to section ${m[1]}, which does not exist`, reading: 'kept as printed, with no link' });
    const label = /^\s*(?:- )?(\*\*[^*]+\*\*):/.exec(x);
    if (label) out.push({ line: k + 1, what: `the colon stands outside the bold label ${label[1]}`, reading: 'read as a label like the others' });
  });
  for (const s of ctx.sections) for (const b of s.body) {
    if (b.t !== 'table') continue;
    const odd = b.rows.filter((r) => /^[A-Za-z][^*]*$/.test(r.cells[0]));
    if (odd.length && odd.length * 2 < b.rows.length && b.rows.every((r) => odd.includes(r) || r.cells[0].startsWith('**'))) {
      for (const r of odd) out.push({ line: r.n, what: `the row label ${r.cells[0]} is not bold, although the others in its table are`, reading: 'read as a label like the others' });
    }
  }
  return out;
}

const codex: ExtractModule = {
  name: 'codex',
  run(ctx) {
    const ids = anchors(ctx);
    const blocks = toCodex(ctx.blocks, (b) => ids.get(b.n) ?? fail(b.n, `no anchor for this ${b.t}`));
    const words = checkRoundTrip(blocks, ctx.ms.lines);
    const links = checkInline(blocks, new Set(ids.values()));
    const printed = (re: RegExp): number => ctx.ms.lines.filter((x) => re.test(x)).length;
    expectCount('headings', ctx.sections.length, printed(/^#{1,6} /), 1);
    const tables = expectCount('tables', ids.size - ctx.sections.length, printed(/^\|(?: *:?-+:? *\|)+ *$/), 1);
    const terms = glossary(ctx);
    const print = otherwise(blocks, ctx.ms.lines);
    const sections = Object.fromEntries(ctx.sections.filter((s) => s.num).map((s) => [s.num!, s.anchor]));
    return {
      files: { 'codex.json': blocks, 'codex-print.json': print, 'glossary.json': { sections, terms } },
      ledger: [],
      oddities: findOddities(ctx),
      counts: { blocks: blocks.length, words, 'lines printed otherwise': print.length, headings: ctx.sections.length, tables, links, terms: terms.length, defined: terms.filter((t) => t.def).length },
    };
  },
};
export default codex;
