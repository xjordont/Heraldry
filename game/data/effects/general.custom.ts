// Who controls a Hireling: the vocabulary's `maker` knows Summons and Animal Companions only (15556).
import type { CustomFile } from '../../src/engine/custom.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import type { Uid } from '../../src/engine/types.ts';

export default {
  fns: {
    /** Does `hero` command this Hireling or Animal Companion? */
    generalMine: (c: ECtx, who: Uid, hero: Uid) => { const u = c.s.units[who]; return !!u && (u.kind === 'hireling' || u.kind === 'companion') && u.x?.own === hero; },
  },
} satisfies CustomFile;
