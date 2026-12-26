// Whom a Monster chooses (9.5, part E): the Primary Target, Target Priorities, and the tie-breakers. Nothing here rolls: a real tie comes back
// as a list, which the activation settles by Random Determination and the threat view shows as uncertain.
import { lastOf } from '../engine/unit.ts';
import { compile, type ECtx } from '../engine/expr.ts';
import type { G } from '../engine/core.ts';
import { amount, asks, flag, mods } from '../engine/query.ts';
import { dist, engages } from '../engine/space.ts';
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

/** How near somebody is, for the choice of the Primary Target alone, in half inches: a rule of theirs may bring them closer (2180). */
const seems = (s: State, u: Unit, x: Unit): number => { let d = dist(s, u, x); for (const a of mods(s, 'aiCloser', x.id, { tgt: u.id, by: u.id })) d -= amount(a) * 2; return d < 0 ? 0 : d; };

export interface How { rank?: string; prefer?: string; names?: Record<string, any>; /** The choice of the Primary Target. */ main?: boolean; /** A tie goes from HP straight to Random Determination (15865). */ plain?: boolean }
/**
 * Orders candidates: first those that `prefer` names, then the rank (the nearest, unless it says otherwise), then the hierarchy of 7685: lowest
 * current HP, the most recent attacker, and Random Determination.
 */
export function choose(s: State, u: Unit, list: Unit[], o: How = {}): Pick {
  let l = list, why: Why = 'only';
  const cut = (next: Unit[], k: Why): boolean => { if (next.length && next.length < l.length) { l = next; why = k; } return l.length === 1; };
  if (l.length <= 1) return l.length ? { tied: [l[0].id], why } : NONE;
  if (o.prefer) { const f = compile(o.prefer); if (cut(l.filter((x) => !!f(look(s, u, x.id, o.names))), 'prefer')) return { tied: [l[0].id], why }; }
  const rank = o.rank ?? 'near';
  if (rank === 'primary') { const p = l.find((x) => x.id === u.mon?.primary); if (p) return { tied: [p.id], why: 'fixed' }; }
  if (rank === 'near' || rank === 'primary') { const far = o.main && asks(s, 'aiCloser') ? seems : dist; cut(least(l, (x) => far(s, u, x)), 'near'); }
  else if (rank === 'high') cut(least(l, (x) => -hpOf(x)), 'high');
  else if (rank === 'low' || rank === 'engaged') cut(least(l, hpOf), 'low');
  else { const f = compile(rank); cut(least(l, (x) => -Number(f(look(s, u, x.id, o.names)))), 'rank'); }
  if (l.length > 1 && !cut(least(l, hpOf), 'low') && !o.plain) { const last = lastOf(u, l.map((x) => x.id)); cut(l.filter((x) => x.id === last), 'lastHit'); }
  return { tied: l.map((x) => x.id), why: l.length > 1 ? 'random' : why };
}

/** What a Target Priority makes of an enemy: a rank (higher first), 0 without one, or null when it is not a valid target. */
export function priority(s: State, u: Unit, x: Unit, area = false): number | null {
  let n = 0;
  const r = priorityRule(u)?.mods.priority;
  if (r) { const e = look(s, u, x.id); for (const m of r) if (!m.if || m.if(e)) { if (m.raw === 'never') return null; n = Math.max(n, m.v ? Number(m.v(e)) : 1); } }
  if (!asks(s, 'priority')) return n;
  const e = { area: area ? 1 : 0 };
  for (const a of mods(s, 'priority', u.id, { tgt: x.id, by: x.id, e })) { if (a.m.raw === 'never') return null; n = Math.max(n, amount(a)); }
  // What the enemy carries or stands in the Aura of draws a Monster or turns it away (2546). The rules of the battlefield have had their say as those of the Monster.
  if (x.kind !== 'monster') for (const a of mods(s, 'priority', x.id, { tgt: u.id, by: u.id, e })) if (a.en.u >= 0) { if (a.m.raw === 'never') return null; n = Math.max(n, amount(a)); }
  return n;
}
/** Enemies among whom a rule lets this Monster choose. `area`: those who count when it places an Area of Effect (7691), which a rule about attacks alone can tell by `e('area')`. */
export const valid = (s: State, u: Unit, l: Unit[], area = false): Unit[] => l.filter((x) => priority(s, u, x, area) !== null);

/** The Primary Target among these enemies (7685): a Target Priority first, then the nearest. */
export function primaryOf(s: State, u: Unit, seen: Unit[] = visible(s, u)): Pick {
  let top = 0, l: Unit[] = [], all = 0;
  for (const x of seen) { const p = priority(s, u, x); if (p === null) continue; all++; if (p > top) { top = p; l = [x]; } else if (p === top) l.push(x); }
  if (!l.length) return NONE;
  const k = choose(s, u, l, { main: true, plain: top > 0 && asks(s, 'plainTie') && flag(s, 'plainTie', u.id, { tgt: l[0].id, by: l[0].id }) });
  return top > 0 && l.length < all && k.why === 'only' ? { ...k, why: 'priority' } : k;
}
/** Enemies with whom a Monster is Engaged (1475), and whom it may choose. Hidden ones count: an Engaged combatant does not stay Hidden (1892). */
export const foes = (s: State, u: Unit): Unit[] => valid(s, u, s.units.filter((x) => x.hp > 0 && foe(s, u, x) && engages(s, u, x)));

/** Settles a tie by Random Determination. */
export function settle(g: G, l: Uid[], why: string): Uid { return l.length ? l[g.rd(l.length, why, l.map((x) => g.s.units[x].name))] : -1; }
/** Random Determination among any number of options, with their names made only when a die is needed. */
export const anyOf = (g: G, n: number, why: string, labels?: (i: number) => string): number => (n <= 1 ? 0 : g.rd(n, why, labels ? Array.from({ length: n }, (_, i) => labels(i)) : undefined));
