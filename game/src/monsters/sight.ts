// What a Monster perceives (9.5, part B): perception range, visible enemies, and Hidden enemies within 12".
import { C } from '../engine/content.ts';
import { rangeOf } from '../engine/attack.ts';
import { flag, mods, amount, hostile } from '../engine/query.ts';
import { dist, on, pastNo, unseen, view } from '../engine/space.ts';
import { attacksOf, isEnemy } from '../engine/unit.ts';
import type { Half, Sq, State, Uid, Unit } from '../engine/types.ts';

/** 12", in half inches (7661). It is also the distance of the Search instruction (7674). */
export const DEFAULT: Half = 24;

/** Senses that extend the perception range to their own (7665). Each may depend on who is looked at. */
const SENSES = ['perception', 'darkvision', 'superDark', 'blindsight'] as const;
/** How far a Monster perceives, in half inches: toward one combatant, or in general. */
export function perception(s: State, u: Unit, tgt: Uid = -1): Half {
  let r = DEFAULT;
  for (const q of SENSES) for (const m of mods(s, q, u.id, { tgt })) if (m.m.raw !== undefined && m.m.v) r = Math.max(r, amount(m) * 2);
  return r;
}
/** Tremorsense: treats an enemy as visible without LOS, Hidden or not (7771). Written as a `perception` mod with the type 'sense'. */
export const senses = (s: State, u: Unit, x: Unit): boolean => { for (const m of mods(s, 'perception', u.id, { tgt: x.id, by: x.id })) if (m.m.type === 'sense' && dist(s, u, x) <= amount(m) * 2) return true; return false; };

/** An enemy that the script may consider at all, seen or not. Knocked Out Heroes stay on the board and stay legal (7673), except in the learning adventure. */
export const foe = (s: State, u: Unit, x: Unit): boolean => on(x) && !x.x?.inert && isEnemy(s, u, x) && !(x.hp <= 0 && s.rules.koIsOut);
/** The same for an attack that `u` makes: one that a rule grants to scenery finds its enemies too (R-08, R-171). */
export const struck = (s: State, u: Unit, x: Unit): boolean => foe(s, u, x) || (on(x) && x.id !== u.id && !x.x?.inert && hostile(s, u, x) && !(x.hp <= 0 && s.rules.koIsOut));

/**
 * A visible enemy (7641): within the perception range, in LOS, and not Hidden or Invisible to this Monster. A step with a printed range has that
 * range for itself (7665): give it in half inches.
 */
export function sees(s: State, u: Unit, x: Unit, range?: Half): boolean {
  if (!struck(s, u, x)) return false;
  const d = dist(s, u, x), far = range ?? (d <= DEFAULT ? DEFAULT : perception(s, u, x.id));
  if (d > far) return false;
  if (senses(s, u, x)) return !flag(s, 'untargetable', x.id, { by: u.id, tgt: u.id }) && !pastNo(s, u, x);
  return !unseen(s, u, x) && view(s, u, x, far, true).ok;
}
/** How far their listed ranged attacks reach, or 0. "A listed ranged attack extends the Monster's perception to that attack's range, for that attack only" (RC532 7749). */
export function aims(s: State, u: Unit): Half { let r = 0; for (const a of attacksOf(s, u)) if (a.how !== 'melee') r = Math.max(r, rangeOf(s, u, a.p)); return r; }
/** Every visible enemy, in the order of their number, those included whom only a listed ranged attack can aim at. */
export function visible(s: State, u: Unit, range?: Half): Unit[] {
  const far = range === undefined && u.kind === 'monster' ? aims(s, u) : 0;
  return s.units.filter((x) => sees(s, u, x, range) || (far > DEFAULT && sees(s, u, x, far)));
}
/** Hidden enemies within 12" and LOS, for the Search instruction (7674). */
export const lurkers = (s: State, u: Unit): Unit[] => s.units.filter((x) => foe(s, u, x) && x.hp > 0 && x.cond.some((c) => c.c === 'hidden') && !sees(s, u, x) && view(s, u, x, DEFAULT, true).ok);

/** Runs a question as if the combatant stood elsewhere. Only for questions about lines and distances, which nothing remembers. */
export function from<T>(u: Unit, sq: Sq, z: number, f: () => T): T {
  const a = u.sq, b = u.z;
  u.sq = sq; u.z = z;
  try { return f(); } finally { u.sq = a; u.z = b; }
}
/** The rule that holds a Monster's Target Priority, if somebody wrote it. */
export const priorityRule = (u: Unit): ReturnType<typeof C.rules.get> => (u.mon ? C.rules.get(`${u.mon.m.split('~')[0]}.target-priority`) : undefined);
