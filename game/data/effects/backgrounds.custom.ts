// What the vocabulary cannot say: `cover(a, b)` counts a combatant on the sight line, and for Hidden that Cover never counts (R-138).
import type { CustomFile } from '../../src/engine/custom.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import { view } from '../../src/engine/space.ts';
import type { Uid } from '../../src/engine/types.ts';

export default {
  fns: {
    /** Can no Monster choose the Knocked Out in this mode? (R-150) */
    bgKoOut: (c: ECtx) => c.s.rules.koIsOut,
    /** Has `a` Cover from `b` for the purposes of Hidden? */
    bgHideCover: (c: ECtx, a: Uid, b: Uid) => view(c.s, c.s.units[b], c.s.units[a], 999, true).cover,
  },
} satisfies CustomFile;
