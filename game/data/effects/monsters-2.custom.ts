// Sweeping Blow (8123, 8370, and 17632), one wording for the Ogre, their Basic Mode profile, and the Undead Champion.
import { adj, type CustomFile, type ECtx, type Uid, type Unit } from '../../src/engine/custom.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { choose } from '../../src/monsters/target.ts';

export default {
  fns: {
    /**
     * May `x` be the one whom the blow of `self` at `struck` sweeps? They are the nearest combatant adjacent to the Monster, friend or foe, seen or not, Knocked Out or not
     * (461), except the target. An orthogonal neighbour, 1" away, is nearer than a diagonal one, 1.5" (604). Ties go by 7685 to 7690 (R-174, 7788): the lowest current HP,
     * and the most recent attacker. More than one is left only for Random Determination.
     */
    'monsters2.swept': (c: ECtx, self: Uid, struck: Uid, x: Uid) => {
      const s = c.s, u = s.units[self], l = s.units.filter((y) => y.at === 'in' && y.kind !== 'thing' && y.id !== self && y.id !== struck && adj(s, u, y));
      const d = (y: Unit): number => distHalf(s.map.w, u.sq, u.sz, y.sq, y.sz), near = Math.min(...l.map(d));
      return choose(s, u, l.filter((y) => d(y) === near)).tied.includes(x) ? 1 : 0;
    },
  },
} satisfies CustomFile;
