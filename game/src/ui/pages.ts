// The manuscript as pages, and a search over all of it. Pure: the Codex screen draws what this finds.
import RULINGS from '../../data/owner-rulings.json' with { type: 'json' };
import type { CodexBlock, CodexItem } from '../data/gen.ts';
import { allItalic, headParts, plain } from './inline.ts';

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
  pages.forEach((p, i) => { for (let j = p.from; j < p.to; j++) { const b = c[j]; if (b.t === 'h' || b.t === 'table') at.set(b.id, i); else { const w = powerOf(b); if (w) at.set(w.id, i); } } const l = c.slice(p.from, p.to); for (const t of [...termsOf(l).values(), ...profilesOf(l).values()]) at.set(t.id, i); for (const r of rulesOf(l).values()) for (const x of r) if (x) at.set(x.id, i); });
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

/** Names that a row answers to. 'head': it is an entry. 'def': the glossary explains it. 'rule': the line that gives a Talent or a Special Ability its rules. 'label': bold words that open a line. 'row': a line of a table. */
type NameKind = 'head' | 'def' | 'rule' | 'label' | 'row';
export interface Row { /** A paragraph in italics, which tells a tale and gives no rule. */ told?: boolean; page: number; block: number; /** Which line of a list, when each has a place of its own. */ item?: number; head: boolean; text: string; low: string; /** Number of its section. */ num?: string; /** Each name as its words, in the singular. */ names?: { k: NameKind; w: string[]; /** An abbreviation. */ short?: boolean; /** Without its article: 'Greenmark'. */ less?: boolean; /** One of several with numbers: 'Round 1'. */ nth?: boolean; /** As the book has it, in small letters. */ plain?: string; /** A line of a price list, which is where a weapon, a suit of armour, or a tool is defined. */ good?: boolean }[] }
export interface Hit { page: number; block: number; anchor: string; /** The nearest heading, and the page that it is on when that is another. */ title: string; where?: string; /** Words around the match, and where the match stands in them. */ snip: string; marks: [from: number, to: number][]; score: number; /** What was searched for, when the book does not have the words as they were typed. */ as?: string }

/** One of several: 'wolves' to 'wolf', and 'ogres' to 'ogre'. */
export function single(w: string): string {
  if (w.length < 4) return w;
  if (/^(zomb|pix|faer|gen|cook)ies$/.test(w)) return w.slice(0, -1);
  if (/(l|ar)ves$/.test(w) && w !== 'valves') return `${w.slice(0, -3)}f`;
  if (/[kwl]nives$|[^aeiou]ives$/.test(w)) return `${w.slice(0, -3)}fe`;
  if (/[^aeiou]ies$/.test(w) && w.length > 4) return `${w.slice(0, -3)}y`;
  if (/(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
  return /[^su]s$/.test(w) ? w.slice(0, -1) : w;
}
const WORD = /[a-z0-9]+(?:['-][a-z0-9]+)*/g, wordsOf = (s: string): string[] => s.toLowerCase().match(WORD) ?? [];
/** A name, and the names in its brackets or behind them: 'Line of Sight (LOS)' is both. */
function named(k: NameKind, x: string): NonNullable<Row['names']> {
  const s = x.replace(/\s*\[[^\]]*\]/g, '').replace(/\s*[X\d]+(?:[-\u2013][Y\d]+)?"?$/, (m, at: number) => (at > 0 ? '' : m)).trim(), m = /^(.*?)\s*\(([^)]*)\)$/.exec(s), out: NonNullable<Row['names']> = [], one = k === 'head' && /[A-Za-z] \d+$/.test(x.trim());
  const add = (n: string, short?: boolean): void => { const w = wordsOf(n).map(single); if (!w.length) return; out.push({ k, w, plain: n.trim().toLowerCase(), ...(short ? { short } : {}), ...(one ? { nth: true } : {}) }); if (k === 'head' && w[0] === 'the' && w.length > 1) out.push({ k, w: w.slice(1), less: true }); };
  // 'Ethereal / Etherealness' answers to both.
  for (const x of (m ? m[1] : s).split(' / ')) add(x);
  if (m && /^[A-Z][A-Za-z]{1,3}$/.test(m[2])) add(m[2], true);
  return out;
}
const OPENS = /^\*\*([^*]+?):?\*\*:?/;
const isGlossary = (b: CodexBlock | undefined): boolean => b?.t === 'h' && /\bGlossary of Terms\b/.test(b.x);
/** The terms of the glossary, each with a place of its own to go to. */
export function termsOf(list: readonly CodexBlock[]): Map<CodexBlock, { id: string; name: string }> {
  const out = new Map<CodexBlock, { id: string; name: string }>();
  if (isGlossary(list[0])) for (const b of list) { const m = b.t === 'p' ? OPENS.exec(b.x) : null; if (m) out.set(b, { id: `term-${b.n}`, name: m[1] }); }
  return out;
}

/** The profiles that a scenario prints under a bold line, each with a place of its own to go to: 'Outpost Commander: Deep Elf Profile' (13159). */
export function profilesOf(list: readonly CodexBlock[]): Map<CodexBlock, { id: string; name: string }> {
  const out = new Map<CodexBlock, { id: string; name: string }>(), stats = (b: CodexBlock | undefined): boolean => b?.t === 'table' && b.h.includes('HP') && b.h.includes('CV');
  list.forEach((b, i) => { const m = b.t === 'p' ? /^\*\*([^*]+?):?\*\*:?$/.exec(b.x) : null; if (m && (stats(list[i + 1]) || (list[i + 1]?.t === 'p' && stats(list[i + 2])))) out.set(b, { id: `profile-${b.n}`, name: m[1] }); });
  return out;
}

/** Headings whose lists give the rules of what they name: the Talents, the abilities of the classes, and 9.6. */
const RULES = /\bTalents$|^Automatic Special Abilities$|\bSpecial Abilities \(SA\) List$/;
/** The lines of those lists, each with a place of its own to go to. */
export function rulesOf(list: readonly CodexBlock[]): Map<CodexBlock, ({ id: string; name: string } | null)[]> {
  const out = new Map<CodexBlock, ({ id: string; name: string } | null)[]>();
  let on = false;
  for (const b of list) {
    if (b.t === 'h') on = RULES.test(b.x);
    else if (on && b.t === 'ul') out.set(b, b.i.map((x, k) => { const m = OPENS.exec(typeof x === 'string' ? x : x.x); return m && { id: `rule-${b.n}-${k + 1}`, name: m[1] }; }));
  }
  return out;
}

/** The paragraph that opens a page, when it is in italics and first of all under the headings: the number of its block, or -1. Under the heading of one entry among several, such as the first Monster of a Bestiary, it opens that entry, and not the page. */
export function leadAt(list: readonly CodexBlock[]): number {
  const i = list.findIndex((b) => b.t !== 'h' && b.t !== 'hr'), b = list[i];
  if (b?.t !== 'p' || allItalic(b.x) === null) return -1;
  const heads = list.slice(0, i).filter((x): x is Head => x.t === 'h'), own = heads[heads.length - 1];
  return heads.length > 1 && list.slice(i).some((x) => x.t === 'h' && x.l === own.l) ? -1 : i;
}

/** A page in parts of about a screen or two, each from a heading on, so that a long one can be drawn part by part. */
export function partsOf(list: readonly CodexBlock[]): CodexBlock[][] {
  const out: CodexBlock[][] = [[]];
  let size = 0;
  for (const b of list) {
    if (b.t === 'h' && size > 2500) { out.push([]); size = 0; }
    out[out.length - 1].push(b);
    size += blockText(b).length;
  }
  return out;
}
/** Does a link to this anchor lead to one of these blocks? */
export const holds = (list: readonly CodexBlock[], id: string): boolean => list.some((b) => ((b.t === 'h' || b.t === 'table') && b.id === id) || powerOf(b)?.id === id)
  || [...termsOf(list).values(), ...profilesOf(list).values()].some((x) => x.id === id) || [...rulesOf(list).values()].some((l) => l.some((x) => x?.id === id));

/** Every word of the book, and how often it stands there. */
const vocab = new WeakMap<Row[], Map<string, number>>();
/** What readers look for under another word than the one that the book gives to its entry. */
const CALLED: Record<string, string[]> = { teleportation: ['teleport', 'teleporting'], immune: ['immunity'], vulnerable: ['vulnerability'], invisible: ['invisibility'], falling: ['fall', 'fall damage', 'falling damage'], 'treasure rolls': ['treasure chest'],
  'knocked out': ['knock out'], 'hero classes': ['class'], 'melee weapons': ['weapon'], 'adventure preparation sequence': ['setup', 'set up'], 'casting powers': ['spellcasting', 'cast power'], 'hero activations': ['turn'], hp: ['health', 'hit points'], 'initiative phase': ['tie'], 'overview of a round': ['phase'],
  'buy and sell goods': ['sell', 'selling', 'sale', 'buy', 'buying', 'purchase', 'shop', 'shopping', 'trade', 'trading'] };
/** One row for each block that a page shows, and for each line of a table. It stops for breath every few blocks, so that a page can build it between two frames. */
export function* indexing(c: readonly CodexBlock[], pages: Page[]): Generator<undefined, Row[]> {
  const rows: Row[] = [], count = new Map<string, number>(), labels = new Map<string, number>();
  const put = (page: number, block: number, text: string, x: Partial<Row> = {}): void => {
    if (!text) return;
    let low = text.toLowerCase();
    // The other words stand behind the text, where the search finds them, and no reader sees them.
    for (const n of x.names ?? []) if (n.k !== 'row') for (const o of CALLED[n.plain ?? ''] ?? []) { low += ` ${o}`; (x.names = [...x.names!]).push({ k: n.k === 'label' ? 'rule' : n.k, w: wordsOf(o).map(single) }); }
    rows.push({ page, block, head: false, text, low, ...x });
    for (const w of low.match(WORD) ?? []) count.set(w, (count.get(w) ?? 0) + 1);
  };
  let n = 0;
  for (let page = 0; page < pages.length; page++) {
    const p = pages[page], l = c.slice(p.from, p.to), terms = termsOf(l), rules = rulesOf(l), classes = p.num === '6.13' || p.in?.startsWith('613-');
    for (let i = p.from; i < p.to; i++) {
      if (++n % 16 === 0) yield;
      // What the owner has settled stands under its line of the book.
      for (const x of RULINGS) if (x.n >= c[i].n && x.n < (c[i + 1]?.n ?? Infinity)) put(page, i, `Ruling. ${x.text}`);
      const b = c[i], w = powerOf(b);
      if (b.t === 'h') { const h = headParts(b.x); put(page, i, blockText(b), { head: true, ...(h.num ? { num: h.num.toLowerCase() } : {}), names: named('head', h.title) }); continue; }
      if (w) { put(page, i, blockText(b), { head: true, names: named('head', w.name) }); continue; }
      const own = b.t === 'ul' ? rules.get(b) : undefined;
      if (own) { (b as { i: CodexItem[] }).i.forEach((x, item) => { const r = own[item]; put(page, i, plain(itemText(x)), { item, ...(r ? { names: named('rule', r.name) } : {}) }); }); continue; }
      if (b.t !== 'table') {
        // What a class can do stands under its name, one line for each: 'Practised Vanishing: ...'.
        const opens = b.t === 'ul' || b.t === 'ol' ? b.i.map((x) => (typeof x === 'string' ? x : x.x)) : b.t === 'p' ? b.x.split('\n') : [], k = terms.has(b) ? 'def' : b.t === 'p' && classes ? 'rule' : 'label';
        put(page, i, blockText(b), { ...(b.t === 'p' && allItalic(b.x) !== null ? { told: true } : {}), names: opens.flatMap((x) => { const m = OPENS.exec(x); return m ? named(k, m[1]) : []; }) });
        continue;
      }
      put(page, i, plain(b.h.join(' ')));
      // One for each line of a table, under the name that it gives: its first cell that is not a number on a die.
      for (const r of b.r) { const l = r.map((x) => plain(x).trim()), own = l.find((x) => /[a-z]{2}/i.test(x) && !/^\d*d\d/.test(x)); put(page, i, l.filter((x) => x && x !== '-').join(', '), own ? { names: named('row', own).map((x) => (/^Cost\b/.test(b.h[1] ?? '') ? { ...x, good: true } : x)) } : {}); }
    }
  }
  // Words that open a line again and again, such as 'Class:' in the record of each Hero, name nothing.
  for (const r of rows) for (const x of r.names ?? []) if (x.k === 'label') labels.set(x.w.join(' '), (labels.get(x.w.join(' ')) ?? 0) + 1);
  for (const r of rows) if (r.names?.some((x) => x.k === 'label')) r.names = r.names.filter((x) => x.k !== 'label' || labels.get(x.w.join(' '))! <= 3);
  vocab.set(rows, count);
  return rows;
}
export function index(c: readonly CodexBlock[], pages: Page[]): Row[] {
  const g = indexing(c, pages);
  for (;;) { const x = g.next(); if (x.done) return x.value; }
}

/** How many slips of the finger lie between two words: a letter too many, too few, wrong, or two in the wrong order. More than `max` counts as `max + 1`. */
export function slips(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(one[j] + 1, now[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, two[j - 2] + 1);
      now.push(v);
      if (v < least) least = v;
    }
    if (least > max) return max + 1;
    two = one; one = now;
  }
  return one[b.length];
}
const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'], VOWEL = /[aeiouy]/;
/** Do two keys touch, or do the letters sound alike? */
const beside = (a: string, b: string): boolean => {
  if (VOWEL.test(a) && VOWEL.test(b)) return true;
  const at = (x: string): [number, number] => { const r = KEYS.findIndex((k) => k.includes(x)); return [r, r < 0 ? 99 : KEYS[r].indexOf(x) + r / 2]; }, [r, x] = at(a), [q, y] = at(b);
  return Math.abs(r - q) <= 1 && Math.abs(x - y) <= 1;
};
/** Most short words are one letter from another. So a wrong letter in one counts as a slip only beside the right key, and a word of three letters has to be one that nobody writes. */
function likely(w: string, k: string): boolean {
  if (k.length !== w.length) return w.length > 3 || (k.length > 3 && !VOWEL.test(w));
  let i = 0;
  while (i < w.length && w[i] === k[i]) i++;
  if (w[i] === k[i + 1] && w[i + 1] === k[i]) return true;
  return w.length > 3 && beside(w[i], k[i]);
}
/** Words that readers bring from other games. They are spelled as they should be, so the search says that the book does not have them, and offers no other. */
const OTHERS = new Set(('beholder castle cavalry centaur charm charmed crouch dash deaf deck disease druidess feint grapple grenade gunpowder horse incapacitated kneel lunge mana mimic monk mount mounted necromancer paralyzed pegasus persuasion pistol respawn restrained '
  + 'rider saddle shotgun shove sneak sprint stamina stealth taunt token unconscious unicorn vampire warlock').split(' '));
/** The words of the book that a mistyped word is nearest to. While it is being typed, it may be the beginning of one. */
function nearest(w: string, count: Map<string, number>): string[] {
  if (w.length < 3 || !/^[a-z'-]+$/.test(w) || OTHERS.has(w) || OTHERS.has(single(w))) return [];
  let best = w.length < 7 ? 1 : 2, found: string[] = [];
  const top = (l: string[]): string[] => [...new Set(l)].sort((a, b) => count.get(b)! - count.get(a)!).slice(0, 4);
  // A slip seldom takes the first letter, unless it swaps the first two. 'Horse' and 'dash' are words, and no slips for 'worse' and 'ash'.
  const near = (k: string): boolean => k[0] === w[0] || (k[0] === w[1] && k[1] === w[0]);
  for (const k of count.keys()) { if (k.length < 3 || Math.abs(k.length - w.length) > best || !near(k) || (w.length < 6 && !likely(w, k))) continue; const d = slips(w, k, best); if (d < best) { best = d; found = [k]; } else if (d === best) found.push(k); }
  if (found.length || w.length < 4) return top(found);
  for (const k of count.keys()) if (k.length > w.length && k[0] === w[0] && (slips(w, k.slice(0, w.length), 1) <= 1 || slips(w, k.slice(0, w.length + 1), 1) <= 1)) found.push(k);
  return top(found);
}
/** Names that readers bring from other games, and the book's own. */
const ALSO: Record<string, string> = { 'opportunity attack': 'reflex attack', 'attack of opportunity': 'reflex attack', 'saving throw': 'check', 'end of the round': 'end of round', 'campaign turn': 'campaign cycle' };
const wordStart = (s: string, i: number): boolean => i === 0 || !/[a-z0-9]/.test(s[i - 1]);
/** Does a word stand at the end of a longer one that is made of two? 'Staff' does in 'quarterstaff', and 'rations' does not in 'durations'. */
const joined = (s: string, i: number): boolean => /[a-z]{3}$/.test(s.slice(Math.max(0, i - 3), i));
/** What may follow a word that is still the same word: 'burns', 'burning', 'cursed', 'stunned', and 'equipment', but not 'fleet' or 'tier'. */
const family = (w: string, tail: string): boolean => /^(?:e?s|e?d|e?n|ing|ers?|ments?|ness)?$/.test(tail) || (tail[0] === w[w.length - 1] && /^.(?:ed|ing)$/.test(tail)), tail = (s: string, i: number): string => /^[a-z0-9]*/.exec(s.slice(i, i + 24))![0];
const EXACT: Record<NameKind, number> = { head: 120, def: 112, rule: 104, label: 62, row: 84 }, ABBR = 126;

export function search(c: readonly CodexBlock[], pages: Page[], rows: Row[], query: string, max = 40): Hit[] {
  const typed = query.toLowerCase().replace(/[\u201c\u201d?!,;]/g, ' ').trim().replace(/\s+/g, ' ');
  const at = /^(section|sec\.?|chapter|ch\.?|appendix|§)?\s*((?:\d{1,2}|[abc])(?:\.\d{1,2})*)\.?$/.exec(typed);
  if (at && (at[1] || at[2].length > 1)) return find(c, pages, rows, [[at[2]]], at[2], max);
  const count = vocab.get(rows) ?? new Map<string, number>(), all = [...count.keys()];
  // 'Knocked-out' is two words, since the book joins no such word.
  const words = typed.split(' ').flatMap((w) => (w.includes('-') && !all.some((k) => k.startsWith(w) || k === single(w)) ? w.split('-') : [w])).filter((w, _, l) => w && !(l.length > 2 && /^an?$/.test(w)));
  if (!words.length || words.join('').length < 2) return [];
  const same = ALSO[words.map(single).join(' ')];
  if (same) return tell(find(c, pages, rows, same.split(' ').map((w) => [w]), null, max), same);
  let guessed = false;
  /** The ways to read a word: as typed, one of it, and as it is spelled in Canada. */
  const read = (w: string, guess: boolean): string[] => {
    const out = [w], one = single(w), known = count.has(w);
    if (one !== w && (count.has(one) || (!known && one.length > 2 && !OTHERS.has(one) && all.some((k) => k.startsWith(one))))) out.push(one);
    // 'Ancestry' has its rules under 'Ancestries'.
    if (/[^aeiou]y$/.test(w) && count.has(`${w.slice(0, -1)}ies`)) out.push(`${w.slice(0, -1)}ies`);
    if (!known) for (const v of [w.replace(/or/, 'our'), w.replace(/er(s?)$/, 're$1'), w.replace(/ense/, 'ence'), w.replace(/ay/, 'ey'), w.replace(/l(ed|ing)$/, 'll$1')]) if (v !== w && (count.has(v) || count.has(single(v)))) out.push(v, single(v));
    if (out.length === 1 && !known && (guess || !all.some((k) => { const i = k.indexOf(w); return i === 0 || (i > 0 && (wordStart(k, i) || joined(k, i))); }))) { const l = nearest(w, count); if (l.length) { guessed = true; return [...new Set(l.flatMap((x) => [x, single(x)]))]; } }
    return out;
  };
  let ways = words.map((w) => read(w, false)), hits = find(c, pages, rows, ways, null, max);
  // 'Great axe' is one word in the book. 'Thorn Lash' is a name as it was typed, and comes before the 'Thornlash' of another entry.
  const exact = !guessed && hits.length > 0 && isName(rows, ways) ? hits.slice(0, 1) : [];
  for (let i = 1; i < words.length; i++) {
    const w = words[i - 1] + words[i], one = count.has(w) ? w : single(w);
    if (!count.has(one)) continue;
    const l = find(c, pages, rows, [...ways.slice(0, i - 1), [one], ...ways.slice(i + 1)], null, max), has = new Set(l.map((h) => h.anchor));
    if (l.length) return [...exact, ...l.filter((h) => h.anchor !== exact[0]?.anchor), ...(guessed ? [] : hits.slice(exact.length).filter((h) => !has.has(h.anchor)))].slice(0, max);
  }
  if (!hits.length && !guessed) { ways = words.map((w) => read(w, true)); if (guessed) hits = find(c, pages, rows, ways, null, max); }
  if (!guessed) return hits;
  const meant = ways.map((w) => w[0]).join(' '), known = ALSO[ways.map((w) => single(w[0])).join(' ')];
  return known ? tell(find(c, pages, rows, known.split(' ').map((w) => [w]), null, max), known) : tell(hits, meant);
}
const tell = (hits: Hit[], as: string): Hit[] => { if (hits[0]) hits[0].as = as; return hits; };

/** Does an entry, or a line of a table, have these words as its whole name? */
const isName = (rows: Row[], ways: string[][]): boolean => { const set = ways.map((w) => new Set([...w, ...w.map(single)])); return rows.some((r) => r.names?.some((n) => n.k !== 'label' && n.w.length === set.length && set.every((s, i) => s.has(n.w[i])))); };

/** Every row that has each word in one of its ways, or the number of a section, best first. */
function find(c: readonly CodexBlock[], pages: Page[], rows: Row[], ways: string[][], num: string | null, max: number): Hit[] {
  const phrases = num ? [num] : [...new Set([0, 1, 2, 3].map((n) => ways.map((w) => w[Math.min(n, w.length - 1)]).join(' ')))], set = ways.map((w) => new Set([...w, ...w.map(single)]));
  // A number that is no part of another: 6.2 is not in 2.6.2, in 16.2, or in 6.25.
  const whole = num ? new RegExp(`(?<![\\w.])${num.replace(/\./g, '\\.')}(?![\\w]|\\.\\d)`) : null;
  const known = vocab.get(rows), given = ways.map((w) => w.some((x) => known?.has(x)));
  const best: { r: Row; score: number; ph: number; phrase: string; got: string[]; /** A heading of one word that lost because it only begins with what was typed. */ lost?: boolean }[] = [];
  let answered = false;
  for (const r of rows) {
    let score = 0, ph = -1, phrase = '', lost = false;
    const got: string[] = [];
    if (whole) {
      if (r.num === num) score = 300;
      else if (r.num?.startsWith(`${num}.`)) score = 200 - 10 * r.num.split('.').length;
      if (r.low.includes(num!)) { ph = whole.exec(r.low)?.index ?? -1; phrase = num!; }
      if (ph >= 0) { got.push(num!); score += 8; } else if (!score) continue;
    } else {
      let ok = true, other = false;
      for (const [n, w] of ways.entries()) {
        let i = -1, use = '', same = false;
        // Looks for the beginning of a word a few times, and not through a whole page of 'in'.
        for (const v of w) { let k = r.low.indexOf(v); if (k < 0) continue; if (i < 0 && joined(r.low, k)) { i = k; use = v; } for (let n = 0; k >= 0 && !wordStart(r.low, k); n++) k = n < 12 ? r.low.indexOf(v, k + 1) : -1; if (k >= 0) { i = k; use = v; score += 3; for (let n = 0; k >= 0 && !same && n < 12; n++) { same = wordStart(r.low, k) && family(v, tail(r.low, k + v.length)); k = r.low.indexOf(v, k + 1); } break; } }
        if (i < 0) { ok = false; break; }
        // It is a word of the book, and this row has only another one that it is a part of.
        if (given[n] && !same && use.length > 2) other = true;
        got.push(use);
      }
      if (!ok) continue;
      for (const x of phrases) { ph = r.low.indexOf(x); if (ph >= 0) { phrase = x; break; } }
      if (ph >= 0) score += wordStart(r.low, ph) ? 8 : 3;
      if (r.head) score += 30 + (ph >= 0 && ph <= 8 ? 20 : 0);
      // A paragraph or list item that opens with the words defines them: '**Dodge:** ...'.
      else if (ph === 0) score += 12;
      let name = 0;
      for (const n of r.names ?? []) {
        if (n.w.length < set.length) continue;
        // 'Burn' is Burning.
        if ((n.k === 'head' || n.k === 'def') && !n.nth && n.w.length === set.length && set.every((s, i) => s.has(n.w[i]) || (i === set.length - 1 && [...s].some((x) => x.length > 3 && n.w[i].startsWith(x) && family(x, n.w[i].slice(x.length)))))) name = Math.max(name, 90);
        if (!set.every((s, i) => s.has(n.w[i]))) {
          // 'Hero Classes' and 'Dire Wolf' end in what they are. So do 'Light Crossbow' and 'Quarterstaff', in the list that prices them.
          const last = set.every((s, i) => { const w = n.w[n.w.length - set.length + i]; return s.has(w) || (n.good && i === 0 && [...s].some((x) => (x.length > 3 || x === 'axe' || x === 'bow') && w.endsWith(x))); });
          if (last) name = Math.max(name, n.good ? 90 : n.k === 'head' ? 12 : 0);
          continue;
        }
        name = Math.max(name, n.w.length > set.length ? (n.k === 'row' ? 14 : 0) : n.nth ? 14 : n.short ? ABBR - (n.k === 'def' ? 0 : n.k === 'head' ? 2 : 40) : n.less ? 100 : EXACT[n.k]);
      }
      if (name > 62) answered = true;
      lost = other && name < 90;
      score += name - (lost ? 60 : 0) - (r.told ? 15 : 0);
    }
    best.push({ r, score: score - Math.min(6, r.low.length / 400), ph, phrase, got, lost: lost && r.head && !!r.names?.some((n) => n.w.length === 1 && n.w[0].startsWith(ways[0][0])) });
  }
  // Two or three letters that name nothing are most likely the beginning of a name: 'arm' of Armour, and not of a Mangled Arm.
  if (!whole && !answered && ways.length === 1 && ways[0][0].length < 4) for (const x of best) if (x.lost) x.score += 60;
  // A short beginning of a word is nearly everywhere. Only the best rows need an order.
  if (best.length > 1500) { const l = best.map((x) => x.score).sort((a, b) => b - a)[600], keep = best.filter((x) => x.score > l); if (keep.length > 200) best.splice(0, best.length, ...keep); }
  best.sort((a, b) => b.score - a.score || a.r.block - b.r.block);
  // One result for each heading, and for each term of the glossary. One that is found by its name shows how it begins.
  const seen = new Set<string>(), out: Hit[] = [], terms = new Map<number, ReturnType<typeof termsOf>>(), rules = new Map<number, ReturnType<typeof rulesOf>>();
  for (const { r, score, ph, phrase, got } of best) {
    const p = pages[r.page];
    if (!terms.has(r.page)) terms.set(r.page, termsOf(c.slice(p.from, p.to)));
    if (r.item !== undefined && !rules.has(r.page)) rules.set(r.page, rulesOf(c.slice(p.from, p.to)));
    const term = (r.item === undefined ? undefined : rules.get(r.page)!.get(c[r.block])?.[r.item]) ?? terms.get(r.page)!.get(c[r.block]);
    let anchor = term?.id ?? p.id, title = term ? plain(term.name) : p.title;
    if (!term) for (let j = r.block; j >= p.from; j--) { const b = c[j], w = powerOf(b); if (w) { anchor = w.id; title = w.name; break; } if (b.t === 'h') { anchor = b.id; if (b.id !== p.id) title = headParts(b.x).title; break; } }
    if (seen.has(anchor)) continue;
    seen.add(anchor);
    let snip = '', marks: Hit['marks'] = [];
    if (r.head) { for (let j = r.block + 1; j < p.to && c[j].t !== 'h'; j++) { const t = blockText(c[j]); if (t) { snip = words(t, 170); break; } } }
    if (!snip) {
      const at = r.low.indexOf(ph >= 0 ? phrase : got[0]), i = at < r.text.length ? Math.max(0, at) : 0, from = r.head ? 0 : Math.max(0, i - 48), cut = from > 0 ? r.text.indexOf(' ', from) + 1 : 0;
      snip = words(r.text.slice(cut), 170);
      const low = snip.toLowerCase();
      for (const w of ph >= 0 ? [phrase] : got) { const k = low.indexOf(w); if (k >= 0) marks.push([k, k + w.length]); }
      marks = marks.sort((a, b) => a[0] - b[0]);
    }
    out.push({ page: r.page, block: r.block, anchor, title, ...(anchor === p.id ? {} : { where: p.title }), snip, marks, score });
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
/** The beginning of a text, up to the last whole word that has room, with three dots where more follows. */
const words = (t: string, n: number): string => (t.length <= n ? t : `${t.slice(0, t.lastIndexOf(' ', n - 3)).replace(/[\s,;:.]+$/, '')}...`);
