// One die of a Critical Cast that a zone keeps for the first damage roll it makes (8.2). The vocabulary cannot change what a zone holds.
import type { Ctx, CustomFile } from '../../src/engine/custom.ts';

export default {
  ops: {
    // R-193: forced movement "from point" goes by the origin square alone, not by the middle block that an area with even sides has (720).
    'arcane2.originSquare'(g) { return g.pop({ names: { mid: null } }); },
    'arcane2.zoneDie'(g, f) {
      const c = f.v.c as Ctx, z = g.s.zones.find((x) => x.id === c.names?.home), die = z?.v?.die ?? 0;
      if (z?.v) z.v.die = 0;
      return g.pop({ names: { die } });
    },
  },
} satisfies CustomFile;
