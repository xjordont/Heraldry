// The manuscript as pages, and a search over all of it. Pure: the Codex screen draws what this finds.
import type { CodexBlock, CodexItem } from '../data/gen.ts';
import { headParts, plain } from './inline.ts';

export interface Page {
  /** Anchor of its first heading. */
  id: string;
  num: string | null;
  title: string;
  tag: string | null;
  /** Index into the chapter list. */
  ch: number;
  /** 2: a chapter's opening. 3: a section. 4 and 5: a part of a long section, a page of its own. */
  l: number;
  /** Blocks `from` to `to`, `to` not included. */
  from: number;
  to: number;
  /** Section that a part belongs to. */
  in?: string;
}
export interface Chapter { id: string; num: string; title: string; /** 'Chapter Two' or 'Appendix A'. */ label: string; /** Number of its arms: 1 to 14. */ arms: number; /** Word on its thumb tab. */ tab: string }

/** docs/DESIGN.md, section 5: the word on each thumb tab. */
export const TABS = ['World', 'Mechanics', 'Round', 'Actions', 'Combat', 'Party', 'Equipment', 'Powers', 'Monsters', 'Scenarios', 'Campaign', 'Learn', 'Basic', 'Reference'];
const WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven'];

type Head = Extract<CodexBlock, { t: 'h' }>;
const LONG = 90;

const POWER = /^(.+?) \*\*\[([^\]]*(?:AP|NRG)[^\]]*)\]\*\*$/;
/** A Power of the book: a list of one item that ends in its cost, with its number on the die. It has a place of its own to go to. */
export function powerOf(b: CodexBlock): { id: string; n: number; name: string; cost: string } | null {
  const m = b.t === 'ol' && b.i.length === 1 && typeof b.i[0] === 'string' ? POWER.exec(b.i[0]) : null;
  return m && { id: `power-${b.n}`, n: (b as { s?: number }).s ?? 1, name: m[1], cost: m[2] };
}

/** Front matter (the title and the printed contents) is left out: the Codex has its own. */
export function paginate(c: readonly CodexBlock[]): { chapters: Chapter[]; pages: Page[]; at: Map<string, number> } {
  const chapters: Chapter[] = [], pages: Page[] = [], at = new Map<string, number>();
  const heads = c.map((b, i) => [b, i] as const).filter((x): x is readonly [Head, number] => x[0].t === 'h');
  const add = (h: Head, l: number, from: number, to: number, within?: string): void => {
    const p = headParts(h.x);
    pages.push({ id: h.id, num: p.num, title: p.title, tag: p.tag, ch: chapters.length - 1, l, from, to, ...(within ? { in: within } : {}) });
  };
  const ends = (i: number, level: number, stop: number): number => { for (const [b, j] of heads) if (j > i && b.l <= level) return Math.min(j, stop); return stop; };
  const kids = (from: number, to: number, l: number): (readonly [Head, number])[] => heads.filter(([b, j]) => j > from && j < to && b.l === l);
  for (const [b, i] of heads) {
    if (b.l !== 2 || b.id === 'table-of-contents') continue;
    const p = headParts(b.x), app = /^[ABC]$/.test(p.num ?? ''), n = chapters.length;
    chapters.push({ id: b.id, num: p.num ?? '', title: p.title, label: app ? `Appendix ${p.num}` : `Chapter ${WORDS[Number(p.num) - 1] ?? p.num}`, arms: n + 1, tab: TABS[n] ?? p.title });
    const end = ends(i, 2, c.length), secs = kids(i, end, 3);
    add(b, 2, i, secs[0]?.[1] ?? end);
    secs.forEach(([h, from], k) => {
      const to = secs[k + 1]?.[1] ?? end, parts = to - from > LONG ? kids(from, to, 4) : [];
      if (parts.length < 2) { add(h, 3, from, to); return; }
      add(h, 3, from, parts[0][1]);
      parts.forEach(([q, f4], m) => {
        const t4 = parts[m + 1]?.[1] ?? to, five = kids(f4, t4, 5);
        // A group of long entries (the scenarios of one Climate) gives each entry its own page. Short ones stay together.
        if (five.length > 1 && (t4 - five[0][1]) / five.length > 20) {
          add(q, 4, f4, five[0][1], h.id);
          five.forEach(([r, f5], o) => add(r, 5, f5, five[o + 1]?.[1] ?? t4, h.id));
        } else add(q, 4, f4, t4, h.id);
      });
    });
  }
  pages.forEach((p, i) => { for (let j = p.from; j < p.to; j++) { const b = c[j]; if (b.t === 'h' || b.t === 'table') at.set(b.id, i); else { const w = powerOf(b); if (w) at.set(w.id, i); } } });
  return { chapters, pages, at };
}

/* ------------------------------------------------------------------ search */

const itemText = (i: CodexItem): string => (typeof i === 'string' ? i : `${i.x} ${i.b.map(blockText).join(' ')}`);
export function blockText(b: CodexBlock): string {
  switch (b.t) {
    case 'hr': return '';
    case 'ul': case 'ol': return plain(b.i.map(itemText).join(' '));
    case 'table': return plain([b.h, ...b.r].map((r) => r.join(' ')).join(' '));
    default: return plain(b.x);
  }
}

export interface Row { page: number; block: number; head: boolean; text: string; low: string; /** Of a row in a table: what it is about. */ name?: string }
export interface Hit { page: number; block: number; anchor: string; /** The nearest heading, and the page that it is on when that is another. */ title: string; where?: string; /** Words around the match, and where the match stands in them. */ snip: string; marks: [from: number, to: number][]; score: number }
/** One row for each block that a page shows, and for each line of a table. Built once. */
export function index(c: readonly CodexBlock[], pages: Page[]): Row[] {
  const rows: Row[] = [];
  const put = (page: number, block: number, text: string, x: Partial<Row> = {}): void => { if (text) rows.push({ page, block, head: false, text, low: text.toLowerCase(), ...x }); };
  pages.forEach((p, page) => {
    for (let i = p.from; i < p.to; i++) {
      const b = c[i];
      if (b.t !== 'table') { put(page, i, blockText(b), { head: b.t === 'h' || !!powerOf(b) }); continue; }
      put(page, i, plain(b.h.join(' ')));
      // One for each line of a table, under the name that it gives: its first cell that is not a number on a die.
      for (const r of b.r) { const l = r.map((x) => plain(x).trim()); put(page, i, l.filter((x) => x && x !== '-').join(', '), { name: l.find((x) => /[a-z]{3}/i.test(x))?.toLowerCase() ?? '' }); }
    }
  });
  return rows;
}
const wordStart = (s: string, i: number): boolean => i === 0 || !/[a-z0-9]/.test(s[i - 1]);
export function search(c: readonly CodexBlock[], pages: Page[], rows: Row[], query: string, max = 40): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || words.join('').length < 2) return [];
  const phrase = words.join(' '), best: Hit[] = [];
  for (const r of rows) {
    let ok = true, score = 0;
    for (const w of words) {
      let i = r.low.indexOf(w);
      if (i < 0) { ok = false; break; }
      while (i >= 0 && !wordStart(r.low, i)) i = r.low.indexOf(w, i + 1);
      score += i >= 0 ? 3 : 0;
    }
    if (!ok) continue;
    const ph = r.low.indexOf(phrase);
    if (ph >= 0) score += wordStart(r.low, ph) ? 8 : 3;
    if (r.head) score += 30 + (ph >= 0 && ph <= 8 ? 20 : 0) + (r.low.replace(/^[\d.abc]+ |\s*\[.*$/g, '') === phrase ? 40 : 0);
    // A paragraph or list item that opens with the words defines them: '**Dodge:** ...'.
    else if (ph === 0) score += 12;
    if (r.name) score += r.name === phrase ? 28 : r.name.startsWith(phrase) ? 14 : 0;
    score -= Math.min(6, r.low.length / 400);
    const p = pages[r.page], i = Math.max(0, r.low.indexOf(ph >= 0 ? phrase : words[0])), from = r.head ? 0 : Math.max(0, i - 48), cut = from > 0 ? r.text.indexOf(' ', from) + 1 : 0, snip = r.text.slice(cut, cut + 170);
    const low = snip.toLowerCase(), marks: Hit['marks'] = [];
    for (const w of ph >= 0 ? [phrase] : words) { const k = low.indexOf(w); if (k >= 0) marks.push([k, k + w.length]); }
    let anchor = p.id, title = p.title;
    for (let j = r.block; j >= p.from; j--) { const b = c[j], w = powerOf(b); if (w) { anchor = w.id; title = w.name; break; } if (b.t === 'h') { anchor = b.id; if (b.id !== p.id) title = headParts(b.x).title; break; } }
    best.push({ page: r.page, block: r.block, anchor, title, ...(anchor === p.id ? {} : { where: p.title }), snip, marks: marks.sort((a, b) => a[0] - b[0]), score });
  }
  best.sort((a, b) => b.score - a.score || a.block - b.block);
  // One result for each heading. One that is found by its name shows how it begins.
  const seen = new Set<string>(), out: Hit[] = [];
  for (const h of best) {
    if (seen.has(h.anchor)) continue;
    seen.add(h.anchor);
    if (c[h.block].t === 'h' || powerOf(c[h.block])) for (let j = h.block + 1; j < pages[h.page].to && c[j].t !== 'h'; j++) { const t = blockText(c[j]); if (t) { h.snip = t.slice(0, 170); h.marks = []; break; } }
    out.push(h);
    if (out.length >= max) break;
  }
  return out;
}

/* ------------------------------------------------------ an entry's Markdown */

/** The blocks of one entry's exact text, for a card. The extractor does the same for the whole book. */
export function parseText(md: string, id = 'x'): CodexBlock[] {
  const L = md.split('\n'), out: CodexBlock[] = [];
  let i = 0;
  const cells = (s: string): string[] => s.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split(/(?<!\\)\|/).map((x) => x.trim());
  while (i < L.length) {
    const s = L[i];
    if (!s.trim()) { i++; continue; }
    const h = /^(#{1,6}) (.*)$/.exec(s);
    if (h) { out.push({ t: 'h', l: h[1].length, id: `${id}-${i}`, n: i, x: h[2] }); i++; continue; }
    if (/^\s*\|/.test(s) && /^\s*\|[\s:|-]+\|\s*$/.test(L[i + 1] ?? '')) {
      const head = cells(s), r: string[][] = [], at = i;
      for (i += 2; i < L.length && /^\s*\|/.test(L[i]); i++) r.push(cells(L[i]));
      out.push({ t: 'table', id: `${id}-t${at}`, n: at, a: head.map(() => 'l'), h: head, r });
      continue;
    }
    const li = /^(\s*)(?:[-*]|(\d+)\.) (.*)$/.exec(s);
    if (li) {
      const ord = li[2] !== undefined, items: { x: string; b: CodexBlock[] }[] = [], at = i;
      for (; i < L.length; i++) {
        const m = /^(\s*)(?:[-*]|(\d+)\.) (.*)$/.exec(L[i]);
        if (m && m[1].length > li[1].length && items.length) {
          const sub: string[] = [];
          while (i < L.length && (/^\s*$/.test(L[i]) || L[i].length - L[i].trimStart().length > li[1].length)) sub.push(L[i++]);
          i--;
          items[items.length - 1].b.push(...parseText(sub.join('\n').replace(new RegExp(`^\\s{${m[1].length}}`, 'gm'), ''), `${id}-${at}`));
          continue;
        }
        if (m && (m[2] !== undefined) === ord) { items.push({ x: m[3], b: [] }); continue; }
        if (!L[i].trim() && /^\s*(?:[-*]|\d+\.) /.test(L[i + 1] ?? '') && (/^\s*\d+\./.test(L[i + 1]) === ord)) continue;
        break;
      }
      out.push({ t: ord ? 'ol' : 'ul', n: at, ...(ord && li[2] !== '1' ? { s: Number(li[2]) } : {}), i: items.map((x) => (x.b.length ? x : x.x)) });
      continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(s)) { out.push({ t: 'hr', n: i++ }); continue; }
    const p: string[] = [], at = i;
    while (i < L.length && L[i].trim() && !/^(#{1,6} |\s*\||\s*[-*] |\s*\d+\. )/.test(L[i])) p.push(L[i++]);
    if (!p.length) p.push(L[i++]);
    out.push({ t: 'p', n: at, x: p.join('\n') });
  }
  return out;
}
