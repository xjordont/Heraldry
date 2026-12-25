// 1. The Assassin's Hand Crossbow (4764). The vocabulary's `maxDie` makes a die that really shows its maximum, so that it would crit and
// explode. The entry counts it as that "for calculating damage" alone (R-117): what the face lacks is added to the total.
import type { CustomFile, ECtx } from '../../src/engine/custom.ts';

export default {
  fns: {
    /** How far the retained base die of the attack in progress is below its maximum. */
    'items-2.gap': (c: ECtx) => {
      for (let i = c.s.stack.length - 1; i >= 0; i--) {
        const v = c.s.stack[i].v as { sid?: number; r?: { dice?: { d: number; r: number; k: string; kept: boolean }[] } };
        if (v.sid !== c.src?.id || !v.r?.dice) continue;
        const die = v.r.dice.find((x) => x.k === 'base' && x.kept);
        return die ? die.d - die.r : 0;
      }
      return 0;
    },
    /**
     * The Stormcaller Composite Bow (4767) spares its own attacks alone, and `noWeather` asks its rule without the Source: so it looks at the
     * latest one that the wielder has open. With none open (a forecast), it speaks as for an attack.
     */
    'items-2.shooting': (c: ECtx) => {
      const mine = c.s.srcs.filter((x) => x.by === c.self).at(-1);
      return !mine || mine.k === 'attack' ? 1 : 0;
    },
  },
} satisfies CustomFile;
