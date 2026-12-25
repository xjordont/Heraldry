// Whom a Monster chooses (9.5, part E): the Primary Target, Target Priorities, and the tie-breakers. Nothing here rolls: a real tie comes back
// as a list, which the activation settles by Random Determination and the threat view shows as uncertain.
import { compile, type ECtx } from '../engine/expr.ts';
import type { G } from '../engine/core.ts';
import { amount, mods } from '../engine/query.ts';
import { adj, dist } from '../engine/space.ts';
import type { State, Uid, Unit } from '../engine/types.ts';
import { foe, priorityRule, visible } from './sight.ts';

/** What narrowed a choice to its result, last rule first. */
export type Why = 'only' | 'priority' | 'near' | 'far' | 'low' | 'high' | 'rank' | 'prefer' | 'lastHit' | 'random' | 'engaged' | 'fixed';
/** The best candidates. More than one means a tie that only Random Determination settles (7689). */
export interface Pick { tied: Uid[]; why: Why }

export const hpOf = (u: Unit): number => Math.max(0, u.hp);
const NONE: Pick = { tied: [], why: 'only' };
export const look = (s: State, u: Unit, tgt: Uid, names?: Record<string, any>): ECtx => ({ s, self: u.id, tgt, by: tgt, own: u.id, it: tgt, src: null, e: {}, ...(names ? { names } : {}) });
const least = (l: Unit[], f: (x: Unit) => number): Unit[] => { let m = Infinity, out: Unit[] = []; for (const x of l) { const v = f(x); if (v < m) { m = v; out = [x]; } else if (v === m) out.push(x); } return out; };

export interface How { rank?: string; prefer?: string; names?: Record<string, any> }
/**
 * Orders candidates: first those that `prefer` names, then the rank (the nearest, unless it says otherwise), then the hierarchy of 7683: lowest
 * current HP, the most recent attacker, and Random Determination.
 */
export function choose(s: State, u: Unit, list: Unit[], o: How = {}): Pick {
  let l = list, why: Why = 'only';
  const cut = (next: Unit[], k: Why): boolean => { if (next.length && next.length < l.length) { l = next; why = k; } return l.length === 1; };
  if (l.length <= 1) return l.length ? { tied: [l[0].id], why } : NONE;
  if (o.prefer) { const f = compile(o.prefer); if (cut(l.filter((x) => !!f(look(s, u, x.id, o.names))), 'prefer')) return { tied: [l[0].id], why }; }
  const rank = o.rank ?? 'near';
  if (rank === 'primary') { const p = l.find((x) => x.id === u.mon?.primary); if (p) return { tied: [p.id], why: 'fixed' }; }
  if (rank === 'near' || rank === 'primary') cut(least(l, (x) => dist(s, u, x)), 'near');
  else if (rank === 'high') cut(least(l, (x) => -hpOf(x)), 'high');
  else if (rank === 'low' || rank === 'engaged') cut(least(l, hpOf), 'low');
  else { const f = compile(rank); cut(least(l, (x) => -Number(f(look(s, u, x.id, o.names)))), 'rank'); }
  if (l.length > 1 && !cut(least(l, hpOf), 'low')) cut(l.filter((x) => x.id === u.mon?.lastHit), 'lastHit');
  return { tied: l.map((x) => x.id), why: l.length > 1 ? 'random' : why };
}

/** What a Target Priority makes of an enemy: a rank (higher first), 0 without one, or null when it is not a valid target. */
export function priority(s: State, u: Unit, x: Unit): number | null {
  let n = 0;
  const r = priorityRule(u)?.mods.priority;
  if (r) { const e = look(s, u, x.id); for (const m of r) if (!m.if || m.if(e)) { if (m.raw === 'never') return null; n = Math.max(n, m.v ? Number(m.v(e)) : 1); } }
  for (const a of mods(s, 'priority', u.id, { tgt: x.id, by: x.id })) { if (a.m.raw === 'never') return null; n = Math.max(n, amount(a)); }
  return n;
}
/** Enemies among whom a rule lets this Monster choose. */
export const valid = (s: State, u: Unit, l: Unit[]): Unit[] => l.filter((x) => priority(s, u, x) !== null);

/** The Primary Target among these enemies (7681): a Target Priority first, then the nearest. */
export function primaryOf(s: State, u: Unit, seen: Unit[] = visible(s, u)): Pick {
  let top = 0, l: Unit[] = [], all = 0;
  for (const x of seen) { const p = priority(s, u, x); if (p === null) continue; all++; if (p > top) { top = p; l = [x]; } else if (p === top) l.push(x); }
  if (!l.length) return NONE;
  const k = choose(s, u, l);
  return top > 0 && l.length < all && k.why === 'only' ? { ...k, why: 'priority' } : k;
}
/** Enemies with whom a Monster is Engaged (1475), and whom it may choose. Hidden ones count: an Engaged combatant does not stay Hidden (1892). */
export const foes = (s: State, u: Unit): Unit[] => valid(s, u, s.units.filter((x) => x.hp > 0 && foe(s, u, x) && adj(s, u, x)));

/** Settles a tie by Random Determination. */
export function settle(g: G, l: Uid[], why: string): Uid { return l.length ? l[g.rd(l.length, why, l.map((x) => g.s.units[x].name))] : -1; }
/** Random Determination among any number of options. One die has at most 100 faces, so a longer list is numbered in blocks of 100. */
export function anyOf(g: G, n: number, why: string, labels?: (i: number) => string): number {
  if (n <= 100) return g.rd(n, why, labels ? Array.from({ length: n }, (_, i) => labels(i)) : undefined);
  for (;;) { const i = g.rd(Math.ceil(n / 100), `${why}, by hundreds`) * 100 + g.rd(100, why); if (i < n) return i; }
}
