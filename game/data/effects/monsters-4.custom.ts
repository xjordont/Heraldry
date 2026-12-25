// Guard Post (8405): a movement that must end near an ally and within reach of an enemy. No `approach` states both.
import { distHalf } from '../../src/engine/geom.ts';
import { isAlly, type CustomFile, type ECtx, type Uid, type Unit } from '../../src/engine/custom.ts';
import { meleeBands, nav, nearTo, toReach } from '../../src/monsters/route.ts';

const mates = (c: ECtx, u: Unit): Unit[] => c.s.units.filter((x) => x.id !== u.id && x.kind === 'monster' && x.at === 'in' && x.hp > 0 && isAlly(c.s, u, x));

export default {
  ops: {},
  fns: {
    /** The square from which `self`, within 3" of the nearest allied Monster, has `tgt` in the melee distance of their attacks: the cheapest one, or -1. */
    guardPost: (c: ECtx, self: Uid, tgt: Uid) => {
      const u = c.s.units[self], x = c.s.units[tgt], l = mates(c, u), w = c.s.map.w;
      if (!l.length) return -1;
      const d = l.map((a) => distHalf(w, u.sq, u.sz, a.sq, a.sz)), near = l.filter((_, i) => d[i] === Math.min(...d));
      const n = nav(c.s, u, { of: { ability: 1, act: 1 } }), reaches = nearTo(n, x, meleeBands(c.s, u));
      // 3" is 6 half inches.
      const go = toReach(n, (sq, z) => reaches(sq, z) && near.some((a) => distHalf(w, sq, u.sz, a.sq, a.sz) <= 6));
      return go.length ? go[0].end : -1;
    },
  },
} satisfies CustomFile;
