// The owner's settled wording (docs/owner/open-rulings.md) by line of the manuscript, for the notes in the Codex.
// node tools/rulings.ts writes data/owner-rulings.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const plain = (t: string): string => t.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\u2026/g, '...').replace(/\.\.\./g, '').replace(/\s*[\u2013\u2014]\s*/g, ' to ').replace(/[\u00d7]/g, ' x ').replace(/\*\*/g, '').replace(/ {2,}/g, ' ').trim();
/** Without the reasons: from the first word of the new text. */
function trim(t: string): string {
  const at = t.search(/\b(?:Replace|Add|Write|write|Delete|In 3475)\b|"/), end = t.search(/ (?:The build's|Otherwise the|Under |Decide|Every fall|Without it|Any size|Rewrite|With no markers|A party that|Coins a scenario|Observant then|Then add: "A party)/);
  const x = t.slice(Math.max(0, at), end > at ? end : undefined).trim(), only = /^"([^"]*(?:\d" [^"]*)*)"$/.exec(x);
  return only ? only[1] : x.replace(/^Add(?: the same)?: ?/, '').replace(/^"(.*)"$/, (all, y: string) => (/" with "/.test(all) ? all : y));
}
export interface Ruling { id: string; n: number; text: string }
export function read(md: string): Ruling[] {
  const list: Ruling[] = [], rows = md.split('\n'); let sec = 0, now: { id: string; n: number; text: string[] } | null = null;
  const close = (): void => { if (now) { const t = trim(plain(now.text.join(' '))); if (t.length > 12 && now.id !== 'Q1' && !/^No change|^Covered by|^Settled by/.test(t)) list.push({ id: now.id, n: now.n, text: t }); } now = null; };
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
  return list.sort((a, b) => a.n - b.n);
}
if (import.meta.main ?? process.argv[1]?.endsWith('rulings.ts')) {
  const l = read(readFileSync(join(root, 'docs/owner/open-rulings.md'), 'utf8'));
  writeFileSync(join(root, 'data/owner-rulings.json'), `[\n${l.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
  console.log(`${l.length} rulings`);
}
