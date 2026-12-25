// What the vocabulary cannot ask: whether the Source whose Check is being made chose somebody, rather than only catching them in its area (R-191). Atonement needs it.
import type { Ctx, CustomFile } from '../../src/engine/custom.ts';

export default {
  ops: {
    // The Aura has made its first damage roll: the die of a Critical Cast is used up (5324). The mark that runs this knows which Aura it was.
    'divine3.zoneDie'(g, f) {
      const c = f.v.c as Ctx, z = g.s.zones.find((x) => x.id === c.v?.z);
      if (z?.v) z.v.die = 0;
      return g.pop();
    },
  },
  fns: {
    /** The die of a Critical Cast that the zone of the running program still holds. */
    'divine3.die': (c) => c.s.zones.find((x) => x.id === c.names?.home)?.v?.die ?? 0,
    'divine3.chosen': (c, by: number, u: number) => {
      const src = c.s.srcs.findLast((x) => x.by === by && x.k !== 'check');
      return !src || !src.area || src.tg.includes(u) ? 1 : 0;
    },
  },
} satisfies CustomFile;
