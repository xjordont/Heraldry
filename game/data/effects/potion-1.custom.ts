// Gunpowder (4213): the squares where a wooden object lies, which `where` needs and the vocabulary cannot name.
// Alchemist's Tinder (4189): a whole terrain piece or a flammable object becomes a Light Source, which the vocabulary cannot say of a chosen square.
import { touch, type Ctx, type CustomFile } from '../../src/engine/custom.ts';
import { distSq } from '../../src/engine/geom.ts';
import { sqOf } from '../../src/engine/place.ts';
import type { ECtx } from '../../src/engine/expr.ts';

export default {
  ops: {
    /** Oil of Light (4196, D-364): the item itself is the Light Source until the end of the round, whoever has it. */
    potionLight(g, f) {
      const s = g.s, c = f.v.c as Ctx, u = s.units[c.self], i = (c.sel?.[0] as { o?: number[] } | undefined)?.o?.[0];
      if (i !== undefined && u.items[i]) { u.items[i].lit = { n: Number((f.v.a as { r: number }).r), until: { t: 'roundEnd', r: s.round } }; touch(s); }
      return g.pop();
    },
    /** The one Slippery Terrain Check of this activation (913) is the potion's own. */
    potionSlipDone(g, f) {
      g.s.units[(f.v.c as { self: number }).self].used['act:slip'] = 1;
      return g.pop();
    },
  },
  fns: {
    /** Does an object that its scenario marked as wood lie on this square (4213)? */
    potionWood: (c: ECtx, q: number): boolean => c.s.objs.some((o) => !o.gone && o.held < 0 && !!o.x?.wood && (o.cells ?? [o.sq]).includes(sqOf(q))),
    /** Is there an area of Oil on this square (RC532 4729)? */
    potionOil: (c: ECtx, q: number): boolean => c.s.zones.some((z) => z.name === 'Oil' && z.cells.includes(sqOf(q))),
    /** Does a flammable object stand on this square? */
    potionFlammable: (c: ECtx, q: number): boolean => c.s.objs.some((o) => !o.gone && !!o.x?.flammable && o.sq === sqOf(q)),
    /** Is square `q` within `r` inches of what was lit at `at`: the flammable object there, or else any part of the flammable piece. */
    potionLit: (c: ECtx, q: number, at: number, r: number): boolean => {
      const m = c.s.map, t = sqOf(at), f = m.feat[t];
      const obj = c.s.objs.some((o) => !o.gone && !!o.x?.flammable && o.sq === t);
      const from = !obj && f >= 0 ? m.features[f].cells : [t];
      return from.some((a) => distSq(m.w, a, sqOf(q)) <= r * 2);
    },
  },
} satisfies CustomFile;
