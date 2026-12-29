// Which Monster Groups Monster Lure and Beast Pacification may name (no expression asks about a Group), and the die of a Critical Cast that waits in a zone.
import type { CustomFile, ECtx, Uid } from '../../src/engine/custom.ts';
import type { Ctx } from '../../src/engine/flow.ts';

export default {
  ops: {
    /** R-193: forced movement from `point` goes by the origin square alone. */
    'druidic2.originSquare'(g) { return g.pop({ names: { mid: null } }); },
    /** 8.2: the extra die goes to one damage roll of the Power, the first that its zone makes. `$die` is 1 for that roll, and 0 for the others. */
    'druidic2.zoneDie'(g, f) {
      const c = f.v.c as Ctx, z = g.s.zones.find((x) => x.id === c.names?.home), die = z?.v?.die ?? 0;
      if (z?.v) z.v.die = 0;
      return g.pop({ names: { die } });
    },
  },
  fns: {
    /** R-216: a Monster Group that no party controls and that is not marked hostile to all. */
    druidNeutral: (c: ECtx, m: Uid) => {
      const x = c.s.units[m];
      return x?.kind === 'monster' && x.side === 2 && !c.s.groups[x.group - 1]?.hostileToAll ? 1 : 0;
    },
    /** The Group that Monster Lure was aimed at, while its second choice is made. */
    druidLured: (c: ECtx) => c.s.units[c.sel?.[0]?.u?.[0] ?? -1]?.group ?? -1,
    /** Does the Group contain only Beasts? */
    druidBeasts: (c: ECtx, m: Uid) => {
      const x = c.s.units[m];
      return (c.s.groups[x.group - 1]?.units ?? []).every((u) => c.s.units[u].at !== 'in' || c.s.units[u].tags.includes('beast')) ? 1 : 0;
    },
  },
} satisfies CustomFile;
