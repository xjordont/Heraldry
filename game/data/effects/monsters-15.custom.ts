// Enforce the Tithe (10372) asks how many objectives somebody carries, and the vocabulary only says whether they carry anything.
// Burrow Ambush (10445) goes to the visible enemy with the lowest current HP, Knocked Out or not, and is valid only if a Burrow brings them beside that one:
// an `approach` alone would stop short and still count. Equals go by 7687, and what is left of a tie is rolled by the program.
import type { CustomFile, ECtx, Uid } from '../../src/engine/custom.ts';
import { isGoal } from '../../src/engine/object.ts';
import { nav, nearTo, toReach } from '../../src/monsters/route.ts';
import { visible } from '../../src/monsters/sight.ts';
import { choose, valid } from '../../src/monsters/target.ts';

export default {
  fns: {
    'monsters-15.weakest'(c: ECtx, a: Uid): number {
      const s = c.s, u = s.units[c.self], seen = valid(s, u, visible(s, u), true), hp = Math.min(...seen.map((x) => Math.max(0, x.hp)));
      const low = seen.filter((x) => Math.max(0, x.hp) === hp);
      if (!low.some((x) => x.id === a)) return 0;
      const n = nav(s, u, { modes: ['burrow'], max: 16, far: true, of: { ability: 1, act: 1 } });
      return choose(s, u, low.filter((x) => toReach(n, nearTo(n, x, 1)).length > 0), { rank: 'low' }).tied.includes(a) ? 1 : 0;
    },
    'monsters-15.objectives'(c: ECtx, a: Uid): number { return c.s.units[a].carry.filter((i) => { const o = c.s.objs.find((x) => x.id === i); return !!o && isGoal(o); }).length; },
  },
} satisfies CustomFile;
