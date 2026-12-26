// Hold the Seal (9651): "the nearest objective marker that can be reached". The vocabulary asks for a route to a combatant only.
import type { CustomFile, ECtx, Obj, Uid } from '../../src/engine/custom.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { adj } from '../../src/engine/space.ts';
import { nav, toReach, within } from '../../src/monsters/route.ts';

const cells = (o: Obj): number[] => o.cells ?? [o.sq];

type Chosen = ECtx & { sel?: { u?: Uid[]; o?: number[] }[] };
/** The marker is the second choice of the step, and the Undead the third. */
const seal = (c: ECtx): Obj | undefined => { const id = (c as Chosen).sel?.[1]?.o?.[0]; return id === undefined ? undefined : c.s.objs.find((x) => x.id === id); };
const undead = (c: ECtx): Uid => (c as Chosen).sel?.[2]?.u?.[0] ?? -1;
/** -1: there is no marker, or `tgt` is nearer. 0: both are equally near. 1: the marker is nearer, or `tgt` is nobody (-1). */
function first(c: ECtx, self: Uid, tgt: Uid): number {
  const o = seal(c);
  if (!o) return -1;
  if (tgt < 0) return 1;
  const u = c.s.units[self], x = c.s.units[tgt], w = c.s.map.w;
  return Math.sign(distHalf(w, u.sq, u.sz, x.sq, x.sz) - Math.min(...cells(o).map((q) => distHalf(w, u.sq, u.sz, q, 1))));
}

export default {
  ops: {},
  fns: {
    /** Can `self` reach this object, which lies on the battlefield, in this activation (D-706): its square, or one adjacent to it if nobody can stand there? */
    sealReached: (c: ECtx, self: Uid, id: number) => {
      const u = c.s.units[self], o = c.s.objs.find((x) => x.id === id);
      if (!u || !o || o.gone || o.held >= 0) return 0;
      const n = nav(c.s, u, { of: { ability: 1, act: 1 } });
      // An adjacent square, a diagonal one too, is within 3 half inches.
      return cells(o).some((q) => toReach(n, within(n, q, 1, 0)).length + toReach(n, within(n, q, 1, 3)).length > 0) ? 1 : 0;
    },
    /** Can `self` come beside this combatant in this activation (D-706), or are they there already? */
    sealMet: (c: ECtx, self: Uid, t: Uid) => {
      const u = c.s.units[self], x = c.s.units[t];
      if (adj(c.s, u, x)) return 1;
      const n = nav(c.s, u, { of: { ability: 1, act: 1 } });
      return toReach(n, within(n, x.sq, x.sz, 2)).length ? 1 : 0;
    },
    sealFirst: first,
    /** Are the marker and the Undead equally near, so that a roll must settle it? */
    sealTie: (c: ECtx, self: Uid) => { const t = undead(c); return t >= 0 && first(c, self, t) === 0 ? 1 : 0; },
    /** Are they beside the chosen Undead already? */
    sealBeside: (c: ECtx, self: Uid) => { const t = undead(c); return t >= 0 && adj(c.s, c.s.units[self], c.s.units[t]) ? 1 : 0; },
  },
} satisfies CustomFile;
