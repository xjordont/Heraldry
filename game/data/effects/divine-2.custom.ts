// One die of a Critical Cast that a zone keeps for the first damage roll it makes (5324). The vocabulary cannot change what a zone holds.
import type { Ctx, CustomFile } from '../../src/engine/custom.ts';

export default {
  ops: {
    'divine2.zoneDie'(g, f) {
      const c = f.v.c as Ctx, z = g.s.zones.find((x) => x.id === c.names?.home), die = z?.v?.die ?? 0;
      if (z?.v) z.v.die = 0;
      return g.pop({ names: { die } });
    },
  },
} satisfies CustomFile;
