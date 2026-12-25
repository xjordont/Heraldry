// What the ancestry traits and the Human Trinkets need beyond the vocabulary.
import { adj, flag, isAlly, maxHp, type Ctx, type CustomFile, type ECtx, type G, type Uid, type Unit, type State } from '../../src/engine/custom.ts';
import { lineDirs, stepSq } from '../../src/engine/geom.ts';
import { moveNo, pathNo } from '../../src/engine/move.ts';
import { view } from '../../src/engine/space.ts';
import type { PathStep } from '../../src/engine/types.ts';

/** Is there a square for a Shift of 1", among those to which a Push from the attacker could move the holder (R-141, 1369)? */
function escapes(s: State, u: Unit, by: Unit | undefined): boolean {
  if (!by || u.at !== 'in' || by.sq < 0 || moveNo(s, u, 'shift', { granted: 1 })) return false;
  const { w, h } = s.map;
  return lineDirs(w, h, { sq: u.sq, sz: u.sz }, { sq: by.sq, sz: by.sz }, true).map(({ dir }) => stepSq(w, h, u.sq, u.sz, dir))
    .some((q) => q >= 0 && pathNo(s, u, { mode: 'shift', path: [[q, 'w']] as PathStep[], max: 2, granted: 1 }) === null);
}

/** At least 1 Wound, or at half Max HP or less (2306). */
const weak = (c: ECtx, t: Unit): boolean => t.wounds >= 1 || t.hp * 2 <= maxHp(c.s, t);
/** Another ally of the attacker, on their feet, is adjacent to the target (2339, R-144). */
const beset = (c: ECtx, u: Unit, t: Unit): boolean => c.s.units.some((x) => x.id !== u.id && x.id !== t.id && x.at === 'in' && x.hp > 0 && !x.still && isAlly(c.s, u, x) && adj(c.s, x, t));
const TESTS: Record<string, (c: ECtx, u: Unit, t: Unit) => boolean> = { weak: (c, _u, t) => weak(c, t), beset };

export default {
  ops: {
    /** What was true of each target when the attack was declared: a: { k }. */
    declared(g: G, f) {
      const c = f.v.c as Ctx, k = String(f.v.a.k), src = g.srcOpt(c.src), u = g.s.units[c.self];
      if (src) (src.v ??= {})[`anc:${k}`] = Object.fromEntries(src.tg.map((t: Uid) => [t, TESTS[k]({ ...c, s: g.s } as unknown as ECtx, u, g.s.units[t]) ? 1 : 0]));
      g.pop();
    },
  },
  fns: {
    /** Was it so when the attack was declared? Before that, and for a target that a Reaction brought in, is it so now? */
    ancWas: (c: ECtx, k: string, u: Uid, t: Uid) => { const m = c.src?.v?.[`anc:${k}`] as Record<number, number> | undefined; return t >= 0 && (m?.[t] ?? (TESTS[k](c, c.s.units[u], c.s.units[t]) ? 1 : 0)) === 1; },
    ancEscape: (c: ECtx, u: Uid, by: Uid) => escapes(c.s, c.s.units[u], c.s.units[by]),
    /** Dead, and nothing says that this death cannot be reversed (2178): a scenario says it with `noRise`. */
    ancFallen: (c: ECtx, t: Uid) => c.s.units[t].at === 'dead' && !flag(c.s, 'noRise', t),
    /** Cover from this enemy that counts for Hidden: not that of a sight line through a combatant (2201, 2.8.4, R-138). */
    ancCover: (c: ECtx, u: Uid, by: Uid) => by >= 0 && view(c.s, c.s.units[by], c.s.units[u], 999, true).cover,
  },
} satisfies CustomFile;
