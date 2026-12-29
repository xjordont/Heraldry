// What the vocabulary cannot say: `cover(a, b)` counts a combatant on the sight line, and for Hidden that Cover never counts (R-138).
import type { CustomFile } from '../../src/engine/custom.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import { whatOf } from '../../src/engine/facts.ts';
import { view } from '../../src/engine/space.ts';
import type { Uid } from '../../src/engine/types.ts';

export default {
  fns: {
    /** Nomad: does this harm come from weather, terrain, or a hazard? The question before the mitigation knows only the Source, and not `e('what')`. */
    bgWild: (c: ECtx) => ['weather', 'terrain', 'hazard'].includes(c.src ? whatOf(c.src.ent, c.src) : String(c.e?.what ?? '')),
    /** Can no Monster choose the Knocked Out in this mode? (R-150) */
    bgKoOut: (c: ECtx) => c.s.rules.koIsOut,
    /** Has `a` Cover from `b` for the purposes of Hidden? */
    bgHideCover: (c: ECtx, a: Uid, b: Uid) => view(c.s, c.s.units[b], c.s.units[a], 999, true).cover,
  },
} satisfies CustomFile;
