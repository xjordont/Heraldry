// The owner's settled wording (docs/owner/open-rulings.md) by line of the manuscript, for the notes in the Codex.
// node tools/rulings.ts writes data/owner-rulings.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lineMap, readRevision } from '../extract/lib/relines.ts';
import { RC } from '../extract/lib/source.ts';

const root = join(import.meta.dirname, '..');
const plain = (t: string): string => t.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\u2026/g, '...').replace(/\.\.\./g, '').replace(/\s*[\u2013\u2014]\s*/g, ' to ').replace(/[\u00d7]/g, ' x ').replace(/\*\*/g, '').replace(/ {2,}/g, ' ').trim();
/** Without the reasons: from the first word of the new text. */
function trim(t: string): string {
  const at = t.search(/\b(?:Replace|Add|Write|write|Delete|In 3475)\b|"/), end = t.search(/ (?:The build's|Otherwise the|Under |Decide|Every fall|Without it|Any size|Rewrite|With no markers|A party that|Coins a scenario|Observant then|Then add: "A party)/);
  const x = t.slice(Math.max(0, at), end > at ? end : undefined).trim(), only = /^"([^"]*(?:\d" [^"]*)*)"$/.exec(x);
  return only ? only[1] : x.replace(/^Add(?: the same)?: ?/, '').replace(/^"(.*)"$/, (all, y: string) => (/" with "/.test(all) ? all : y));
}
/** docs/owner/open-rulings.md and docs/owner/notes.json quote and cite RC529: its words make the notes, and `moved` places each note at its line of the active manuscript. */
const DOC = 529;
const book = readRevision(DOC).map(plain), moved = lineMap(DOC);
/** Letters and digits alone, for asking whether a revision prints a sentence. */
const bare = (t: string): string => t.replace(/\*/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const printed = bare(readRevision(531).map(plain).join(' ')), active = bare(readRevision(RC).map(plain).join(' '));
/** RC531 printed the rulings. Where the active manuscript no longer has the words that RC531 took from one, the owner has since changed or reversed it, and its note would contradict the book. */
export const replaced = (t: string): boolean => t.split(/(?<=[.!?])\s+/).some((x) => x.length > 14 && printed.includes(bare(x)) && !active.includes(bare(x)));
const said = JSON.parse(readFileSync(join(root, 'docs/owner/notes.json'), 'utf8')) as Record<string, string>;
const capital = (t: string): string => t.replace(/^[a-z]/, (c) => c.toUpperCase()), stop = (t: string): string => (/[.!?]"?$/.test(t) ? t : `${t}.`);
/** The sentence of the book that holds `old`, with `fresh` in its place. */
function sentence(n: number, old: string, fresh: string): string | null {
  const l = book.slice(n - 1, n + 1).find((x) => x.includes(old)); if (!l) return null;
  const line = l.replace(/^\s*(?:[-*]|\d+\.)\s+/, ''), at = line.indexOf(old); if (at < 0) return null;
  const before = line.slice(0, at), after = line.slice(at + old.length), from = Math.max(before.lastIndexOf('. ') + 1, before.lastIndexOf('| ') + 1, before.lastIndexOf(': ') + 1, 0), done = /[.]$/.test(fresh) && !/^,/.test(after), to = done ? 0 : after.search(/\.(?: |$)| \|/);
  return capital(stop(`${before.slice(from)}${fresh}${to < 0 ? after : after.slice(0, to)}`.replace(/\s+/g, ' ').trim()));
}
/** What a player reads: the rule as it now stands, not what an editor is to do. The odd ones are written out in docs/owner/notes.json. */
export function player(id: string, n: number, t: string): string {
  if (said[`${id} ${n}`]) return said[`${id} ${n}`];
  const swap = /^Replace "(.*?)" with:? "?(.*?)"?\.?$/.exec(t); if (swap && !/" and |^Replace .*" with .*" with /.test(t)) return sentence(n, swap[1], swap[2]) ?? `? ${t}`;
  const add = /^Add (?:after|at) .*?: "(.*)"$/.exec(t); if (add) return capital(stop(add[1]));
  const whole = /^(?:Replace|Add)[^"]*?:? ?"(.*)"\.?$/.exec(t) ?? /^Replace [^"]*? with:? ([A-Z][^"]*(?:\d"[^"]*)*)$/.exec(t); if (whole) return capital(stop(whole[1]));
  const drop = /^Delete "(.*)"\.?$/.exec(t); if (drop) return `This no longer applies: "${drop[1]}"`;
  const part = /^"(.*)"\.?$/.exec(t) ?? (/^[a-z]/.test(t) ? [t, t] : null); if (part) return `Here the rule reads: "${part[1].replace(/[.,;]+$/, '')}."`;
  return /^(?:Replace|Add|Write|Delete|In 3475)\b|\bR-\d|\bD-\d|\b\d{4,5}\b/.test(t) ? `? ${t}` : t;
}
export interface Ruling { id: string; n: number; text: string }
export function read(md: string): Ruling[] {
  const list: Ruling[] = [], rows = md.split('\n'); let sec = 0, now: { id: string; n: number; text: string[] } | null = null;
  const close = (): void => { if (now) { const t = trim(plain(now.text.join(' '))); if (t.length > 12 && now.id !== 'Q1' && !/^No change|^Covered by|^Settled by/.test(t)) list.push({ id: now.id, n: moved(now.n), text: player(now.id, now.n, t) }); } now = null; };
  for (const row of rows) {
    const h = /^## (\d+)\./.exec(row); if (h) { close(); sec = Number(h[1]); continue; }
    if (/^#/.test(row)) { close(); if (/built otherwise|More errata/.test(row)) sec = 0; continue; }
    if (![1, 2, 3, 4, 6, 7, 10, 11, 12].includes(sec) || !row.trim()) continue;
    const m = /^((?:(?:R|D|X|Q)-?\d+)(?:(?:, | and | to )(?:R|D|Q)-?\d+)*|Question \d+,|X\d)[ ,]?(.*)$/.exec(row);
    if (m) {
      close(); const n = Number(/\D(\d{3,5})(?:[,;)\s]|$)/.exec(/\(([^)]*\d{3,5}[^)]*)\)/.exec(m[2])?.[0] ?? '')?.[1] ?? 0);
      const body = sec <= 6 ? '' : m[2].slice(Math.max(0, m[2].search(/\)\. /) + 3)), rest = sec <= 6 ? m[2].replace(/^.*?\)\.?\s*/, '') : body;
      if (n >= 400) now = { id: m[1].replace(/,$/, ''), n, text: sec <= 6 || /\u201c/.test(rest) ? [rest] : [] };
    } else if (now && sec <= 6 && !/^(Why|Note|Result|This replaces|And |Then |Consolation|If you)/.test(row)) (now as { text: string[] }).text.push(row);
  }
  close();
  // Two rows of the document say the same in nearly the same words: one note is enough.
  return list.sort((a, b) => a.n - b.n).filter((x, i, l) => !i || l[i - 1].id !== x.id || l[i - 1].n !== x.n || l[i - 1].text.slice(0, 40) !== x.text.slice(0, 40));
}
if (import.meta.main ?? process.argv[1]?.endsWith('rulings.ts')) {
  const l = read(readFileSync(join(root, 'docs/owner/open-rulings.md'), 'utf8')).filter((x) => !replaced(x.text));
  writeFileSync(join(root, 'data/owner-rulings.json'), `[\n${l.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
  console.log(`${l.length} rulings`);
}
