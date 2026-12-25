// Blood Drain (9821): whether the Bleeding on somebody is still nothing but the Stirge's own.
import type { CustomFile, ECtx, Uid } from '../../src/engine/custom.ts';

export default {
  fns: {
    /** The Stirge's Bleeding is laid with an end. A lasting copy from another source has none, and "keep the longer duration" (1850) then takes the end away. */
    'monsters-12.drain'(c: ECtx, a: Uid): number { return c.s.units[a].cond.some((x) => x.c === 'bleeding' && x.until?.t === 'adventure') ? 1 : 0; },
  },
} satisfies CustomFile;
