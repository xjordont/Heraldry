// Monster Hunter (2915) and Battle Theurge (2957): what an expression of the vocabulary cannot ask.
import { D, type Ctx, type CustomFile, type ECtx, type G, type State, type Uid } from '../../src/engine/custom.ts';

/** The Monster Groups that this Ranger has targeted or damaged. */
const angry = (s: State, id: Uid): number[] => (s.units[id].x?.['class3.angry'] as number[] | undefined) ?? [];

export default {
  fns: {
    /** Is `m` a Beast of a neutral Monster Group (not one that is hostile to all) that the holder has left alone? */
    class3Tolerant: (c: ECtx, m: Uid) => {
      const x = c.s.units[m];
      return !!x && x.kind === 'monster' && x.tags.includes('beast') && !c.s.groups[x.group - 1]?.hostileToAll && !angry(c.s, c.self).includes(x.group);
    },
    /** A weapon that is blunt, whatever the attack has made of its damage. */
    class3Blunt: (c: ECtx) => {
      const w = c.src?.ent.startsWith('wpn.') ? D.weapon({ e: c.src.ent, q: 1 }) : null;
      return !!w && !w.choice && (w.dice[0]?.type ?? w.flat[0]?.type) === 'blunt';
    },
  },
  ops: {
    /** a: { k }. Counts as this activation's use of `k`: `first('act', k)` is false from here on. */
    class3Spend(g: G, f) {
      g.s.units[(f.v.c as Ctx).self].used[`act:${String(f.v.a.k)}`] = 1;
      g.pop();
    },
    /** a: { who: 'it' | 'tgt' }. The Group of that Monster no longer ignores the holder. */
    class3Provoke(g: G, f) {
      const c = f.v.c as Ctx, x = g.s.units[(f.v.a.who === 'tgt' ? c.tgt : c.it) ?? -1];
      if (x?.kind === 'monster') (g.s.units[c.self].x ??= {})['class3.angry'] = [...new Set([...angry(g.s, c.self), x.group])];
      g.pop();
    },
  },
} satisfies CustomFile;
