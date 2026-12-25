// The words with which an op names combatants and places: `to`, `who`, `of`, `at`, `from`, `toward` (docs/EFFECTS.md, section 3). Read once for each
// text, and checked when the content loads, so that a misspelt one never ships. target.ts works out who and where they are.
import { compile, IDS, ROLES, VOC, type Fn } from './expr.ts';

/** A distance in inches, 'adj' for adjacent, or 'melee' for the melee distance of the attack in progress, or else of the one it is measured from. */
export type Near = number | 'adj' | 'melee';
export const near = (x: unknown): Near => (x === 'adj' || x === 'melee' ? x : Number(x));
export interface Query { k: 'query'; kind: string; of: Spot | null; side?: 0 | 1; r: Fn | null; los: boolean; f: Fn | null }
export interface Nearest { k: 'nearest'; q: Query; text: string }
export type Term =
  | { k: 'role'; n: 'self' | 'tgt' | 'by' | 'own' | 'it' } | { k: 'member'; of: string; f: string } | { k: 'name'; n: string }
  | { k: 'sel'; i: number; part?: 'first' | 'rest' } | { k: 'area' } | { k: 'zone' } | { k: 'targets' } | { k: 'affected' } | { k: 'hit' } | { k: 'passed'; r: Fn | null } | Query | Nearest;
export interface Whom { text: string; l: Term[] }
export type Spot =
  | { k: 'who'; w: Whom } | { k: 'here'; w: Whom } | { k: 'point' } | { k: 'origin' } | { k: 'centre' } | { k: 'edge'; random: boolean }
  | { k: 'obj'; key?: string } | { k: 'mark'; id: string } | { k: 'terrain'; name: string } | { k: 'v'; n: string };

/**
 * Who counts in a query. Those of EVERYONE can also be asked without a centre. A Knocked Out Hero is still an enemy, an ally, and a Hero (461, 1791).
 * `enemiesUp`, `alliesUp`, and `heroesUp` leave them out, for a text that asks for somebody who can fight, such as one who engages.
 * Two groups are not on the battlefield: `held(self)`, whom a Monster has swallowed, and `deadAllies(self)`, the Heroes of that side who have died, measured to where they fell.
 */
export const KINDS: ReadonlySet<string> = new Set(['enemies', 'enemiesUp', 'allies', 'alliesUp', 'alliesOrSelf', 'others', 'koAllies', 'heroes', 'heroesUp', 'monsters', 'any', 'all', 'held', 'deadAllies']);
const EVERYONE: ReadonlySet<string> = new Set(['heroes', 'heroesUp', 'monsters', 'any', 'all']);

/** Splits at a sign that is in no bracket and no quotation. */
export function split(text: string, at: string): string[] {
  const out: string[] = [];
  let depth = 0, quote = false, cur = '';
  for (const ch of text) {
    if (ch === "'") quote = !quote;
    else if (!quote && ch === '(') depth++;
    else if (!quote && ch === ')') depth--;
    if (ch === at && !depth && !quote) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
const WORD = /^'?(adj|melee)'?$/;
/** A distance: `adj` and `melee` stand with or without quotation marks. */
export function distance(text: string | number): Fn {
  const m = typeof text === 'string' ? WORD.exec(text.trim()) : null;
  return m ? () => m[1] : compile(text);
}
function query(text: string): Query | null {
  const m = /^(\w+)\((.*)\)$/s.exec(EVERYONE.has(text) ? `${text}()` : text);
  if (!m || !KINDS.has(m[1])) return null;
  const kind = m[1] === 'all' ? 'any' : m[1], a = m[2].trim() ? split(m[2], ',') : [], q: Query = { k: 'query', kind, of: null, r: null, los: false, f: null };
  if (!a.length || (kind.startsWith('heroes') && /^[01]$/.test(a[0]))) {
    if (!EVERYONE.has(m[1]) || a.length > 1) throw new Error(`"${text}" needs a centre: ${m[1]}(self)`);
    if (a.length) q.side = Number(a[0]) as 0 | 1;
    return q;
  }
  q.of = parsePlace(a[0]);
  let i = 1;
  if (i < a.length && a[i] !== 'los') q.r = distance(a[i++]);
  if (a[i] === 'los') { q.los = true; i++; }
  if (i < a.length) q.f = compile(a[i++]);
  if (i < a.length) throw new Error(`"${text}" has too many arguments`);
  return q;
}
function term(text: string): Term {
  if (ROLES.has(text)) return { k: 'role', n: text as 'self' };
  let m: RegExpExecArray | null;
  if ((m = /^t(\d)(?:\.(first|rest))?$/.exec(text))) return { k: 'sel', i: Number(m[1]), ...(m[2] ? { part: m[2] as 'first' } : {}) };
  if ((m = /^\$(\w+)$/.exec(text))) return { k: 'name', n: m[1] };
  if (text === 'area' || text === 'zone' || text === 'targets' || text === 'affected' || text === 'hit') return { k: text };
  if ((m = /^passed(?:\((.+)\))?$/.exec(text))) return { k: 'passed', r: m[1] ? distance(m[1]) : null };
  if ((m = /^(\w+)\.(\w+)$/.exec(text)) && ROLES.has(m[1])) { if (!IDS.has(m[2]) || !VOC.member[m[2]]) throw new Error(`"${text}" is not a combatant`); return { k: 'member', of: m[1], f: m[2] }; }
  if ((m = /^nearest\((.*)\)$/s.exec(text))) { const q = query(m[1].trim()); if (!q?.of) throw new Error(`"${text}": nearest() takes a query with a centre`); return { k: 'nearest', q, text }; }
  const q = query(text);
  if (q) return q;
  throw new Error(`Unknown combatants "${text}"`);
}
const whos = new Map<string, Whom>();
/** One combatant, a list, a query, or several of them with `+` between. */
export function parseWho(text: string): Whom {
  let w = whos.get(text);
  if (!w) whos.set(text, (w = { text, l: split(text, '+').map(term) }));
  return w;
}
const spots = new Map<string, Spot>();
/** A place, or a combatant that stands for one. */
export function parsePlace(text: string): Spot {
  let p = spots.get(text);
  if (!p) spots.set(text, (p = spot(text)));
  return p;
}
function spot(text: string): Spot {
  // The first square that the entry chose, by either name.
  if (text === 'point' || text === 'sq') return { k: 'point' };
  if (text === 'origin') return { k: 'origin' };
  if (text === 'centre') return { k: text };
  if (text === 'obj') return { k: 'obj' };
  const m = /^(obj|mark|edge|terrain|sq|v):(.+)$/.exec(text);
  if (!m) return { k: 'who', w: parseWho(text) };
  switch (m[1]) {
    case 'obj': return { k: 'obj', key: m[2] };
    case 'mark': return { k: 'mark', id: m[2] };
    case 'terrain': return { k: 'terrain', name: m[2] };
    case 'sq': return { k: 'here', w: parseWho(m[2]) };
    case 'v': return { k: 'v', n: m[2] };
    default: if (m[2] !== 'nearest' && m[2] !== 'random') throw new Error(`Unknown edge "${text}"`); return { k: 'edge', random: m[2] === 'random' };
  }
}
/** Does working this out need a roll? An expression cannot make one. */
export const rolls = (p: Spot): boolean => (p.k === 'edge' ? p.random : p.k === 'who' || p.k === 'here' ? p.w.l.some((t) => t.k === 'nearest') : false);
