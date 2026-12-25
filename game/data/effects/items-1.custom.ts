// What calls for a Check may be a magic item although the Source is a weapon attack: the Gorgon-Faced Wall Shield (4710, 4718).
// The Guardian Mace's "+1 to your next AD roll" (4734) is one roll: the Chest's when it rolls a die, else the shield's. No word reads whether a Chest has one.
import type { CustomFile } from '../../src/engine/custom.ts';
import type { Ctx } from '../../src/engine/flow.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import { gear } from '../../src/engine/unit.ts';

export default {
  ops: {
    /** Bulwark of the Ancients (4719): the attack at hand loses Cleave. */
    items1NoCleave(g, f) {
      const v = g.srcOpt((f.v.c as Ctx).src)?.v;
      if (v && Array.isArray(v.traits)) v.traits = (v.traits as string[]).filter((x) => x !== 'cleave');
      g.pop();
    },
  },
  fns: {
    'items-1.chestDie': (c: ECtx) => !!gear(c.s, c.s.units[c.self]).chest?.adN,
    'items-1.magicItem': (c: ECtx) => /^(itm|pot|scr)\./.test(String(c.e?.ent ?? '')),
  },
} satisfies CustomFile;
