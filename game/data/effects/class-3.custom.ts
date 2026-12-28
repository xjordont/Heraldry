// Monster Hunter (2915) and Battle Theurge (2957): what an expression of the vocabulary cannot ask. And Wrath of Faith (2951), once for each Power
// and combatant (R-77), when a zone of that Power hurts them again in a later round.
import { D, type Ctx, type CustomFile, type ECtx, type G, type Src, type State, type Uid } from '../../src/engine/custom.ts';

/** The Monster Groups that this Ranger has targeted or damaged. */
const angry = (s: State, id: Uid): number[] => (s.units[id].x?.['class3.angry'] as number[] | undefined) ?? [];

/** The zone whose program is rolling now. Each roll of a zone is a Source of its own. */
function zoneAt(s: State, src: Src | null | undefined): number | undefined {
  if (src?.k !== 'zone') return undefined;
  for (let i = s.stack.length - 1; i >= 0; i--) { const z = (s.stack[i].v?.c as Ctx | undefined)?.names?.home; if (typeof z === 'number') return z; }
  return undefined;
}
/** Whom this zone, or the casting that laid it, has given the 2 of Wrath of Faith. */
const blest = (s: State, self: Uid, z: number | undefined): Uid[] => (z === undefined ? [] : (s.units[self].x?.[`wrath:${z}`] as Uid[] | undefined) ?? []);

export default {
  fns: {
    /** Has this Power still to give them the 2 of Wrath of Faith? */
    class3Wrath: (c: ECtx, tgt: Uid) => (blest(c.s, c.self, zoneAt(c.s, c.src)).includes(tgt) ? 0 : 1),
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
    /** Everybody whom this roll reaches has had those 2: from this zone, or from this casting, whose zones ask about it when it is done. */
    class3Wrathed(g: G, f) {
      const c = f.v.c as Ctx, src = g.srcOpt(c.src), u = g.s.units[c.self], z = zoneAt(g.s, src);
      if (src && src.k !== 'attack') {
        const now = ((c.e?.targets as Uid[] | undefined) ?? src.aff).filter((t) => src.dodged[t] !== 1);
        if (z !== undefined) (u.x ??= {})[`wrath:${z}`] = [...new Set([...blest(g.s, u.id, z), ...now])];
        else { const had = (src.v?.wrath as Uid[] | undefined) ?? []; (src.v ??= {}).wrath = [...new Set([...had, ...now])]; }
      }
      g.pop();
    },
    /** The casting is done: the zones that it has laid know whom it has given the 2. */
    class3WrathZones(g: G, f) {
      const c = f.v.c as Ctx, src = g.srcOpt(c.src), u = g.s.units[c.self], had = src?.v?.wrath as Uid[] | undefined;
      if (src && had) for (const z of g.s.zones) if (z.id > src.id && z.own === u.id && (z.ent ?? z.r.split('#')[0]) === src.ent) (u.x ??= {})[`wrath:${z.id}`] = [...had];
      g.pop();
    },
    /** a: { k }. Counts as this activation's use of `k`: `first('act', k)` is false from here on. */
    class3Spend(g: G, f) {
      g.s.units[(f.v.c as Ctx).self].used[`act:${String(f.v.a.k)}`] = 1;
      g.pop();
    },
    /** a: { who: 'it' | 'tgt' }. The Group of that Beast no longer ignores the holder. */
    class3Provoke(g: G, f) {
      const c = f.v.c as Ctx, x = g.s.units[(f.v.a.who === 'tgt' ? c.tgt : c.it) ?? -1];
      // RC531 (2982): only a Beast of the Group that is targeted or damaged ends the indifference of that Group.
      if (x?.kind === 'monster' && x.tags.includes('beast')) (g.s.units[c.self].x ??= {})['class3.angry'] = [...new Set([...angry(g.s, c.self), x.group])];
      g.pop();
    },
  },
} satisfies CustomFile;
