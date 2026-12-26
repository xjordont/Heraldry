// Dominate (8977): what the Move and the attack of the replaced activation cost.
// Surface Ambush (8958, D-688): whether a Burrow alone brings the Burrowmaw beside its target. The vocabulary asks for a route by any way of moving.
import { attackNo } from '../../src/engine/attack.ts';
import { apFor } from '../../src/engine/battle.ts';
import { spendAp, type Ctx, type CustomFile, type ECtx, type G, type Uid } from '../../src/engine/custom.ts';
import { attacksOf, freeAp } from '../../src/engine/unit.ts';
import { nav, nearTo, toReach } from '../../src/monsters/route.ts';

export default {
  ops: {
    /** R-185: `self` pays the normal AP to go to `it`, or to attack them, when there is something to pay for. names: paid. Without the AP that part is not done. A Monster has no AP. */
    dominatedPays(g: G, f) {
      const s = g.s, c = f.v.c as Ctx, u = s.units[c.self], x = s.units[c.it!], k = f.v.a.k as 'move' | 'attack';
      const near = attacksOf(s, u).some((a) => a.how === 'melee' && attackNo(s, u, { w: a.w, nat: a.nat, how: a.how, t: [x.id], any: 1 }) === null);
      if ((k === 'move') === near) return g.pop({ names: { paid: 0 } });
      if (u.kind === 'monster') return g.pop({ names: { paid: 1 } });
      const n = apFor(s, u, k, { tgt: k === 'attack' ? x.id : undefined }), ok = freeAp(u, k) >= n;
      if (ok) spendAp(g, u, n, 'Dominate', k);
      g.pop({ names: { paid: ok ? 1 : 0 } });
    },
  },
  fns: {
    'monsters-7.burrows': (c: ECtx, me: Uid, t: Uid) => {
      const n = nav(c.s, c.s.units[me], { modes: ['burrow'], of: { ability: 1, act: 1 } });
      return n.modes.length && toReach(n, nearTo(n, c.s.units[t], 1)).length ? 1 : 0;
    },
  },
} satisfies CustomFile;
