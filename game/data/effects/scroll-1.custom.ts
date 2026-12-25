// Scroll of Grease (4497): the ordinary Slippery Terrain Check (913) belongs to the step that entered the area, and the Slide would carry them off before it.
import type { CustomFile } from '../../src/engine/custom.ts';
import { addCond, take } from '../../src/engine/custom.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { moverOf } from '../../src/engine/move.ts';
import type { CheckResult } from '../../src/engine/custom.ts';

export default {
  ops: {
    /** "Push all affected targets 4" directly away": the farthest goes first, so that nobody stands in the way of another who leaves with them. */
    scroll1Gust(g, f) {
      const c = f.v.c as { self: number; src: number }, me = g.s.units[c.self], w = g.s.map.w;
      const far = (i: number): number => distHalf(w, me.sq, me.sz, g.s.units[i].sq, g.s.units[i].sz);
      const l = [...(g.srcOpt(c.src)?.aff ?? [])].sort((a, b) => far(a) - far(b));
      g.pop();
      for (const u of l) g.push('forced', { u, k: 'push', d: 4, from: c.self, by: c.self, sid: c.src, ent: 'scr.arcane.t2.scroll-of-gust-of-wind' });
    },
    /** The one Slippery Terrain Check of this activation, unless they ignore such terrain or have made it. */
    scroll1Slip(g, f) {
      const u = g.s.units[(f.v.c as { self: number }).self];
      if (f.step === 0) {
        const m = moverOf(g.s, u);
        if (m.noSlip || m.noCheck) return g.pop();
        u.used['turn:slip'] = 1;
        f.step = 1;
        g.push('check', { u: u.id, ab: 'DEX', kind: 'slip', why: 'Slippery Terrain', ent: 'rule.2-9-5', against: 'slip', e: { resists: ['prone'] } });
        return;
      }
      const r = take(f) as CheckResult;
      if (!r.ok) addCond(g, u, 'prone', { ent: 'rule.2-9-5' });
      return g.pop();
    },
  },
} satisfies CustomFile;
