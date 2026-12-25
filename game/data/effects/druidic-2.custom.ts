// Which Monster Groups Monster Lure and Beast Pacification may name. No expression asks about a Group.
import type { CustomFile, ECtx, Uid } from '../../src/engine/custom.ts';

export default {
  fns: {
    /** R-216: a Monster Group that no party controls and that is not marked hostile to all. */
    druidNeutral: (c: ECtx, m: Uid) => {
      const x = c.s.units[m];
      return x?.kind === 'monster' && x.side === 2 && !c.s.groups[x.group - 1]?.hostileToAll ? 1 : 0;
    },
    /** Does the Group contain only Beasts? */
    druidBeasts: (c: ECtx, m: Uid) => {
      const x = c.s.units[m];
      return (c.s.groups[x.group - 1]?.units ?? []).every((u) => c.s.units[u].at !== 'in' || c.s.units[u].tags.includes('beast')) ? 1 : 0;
    },
  },
} satisfies CustomFile;
