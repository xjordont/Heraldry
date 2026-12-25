// What a trigger or a mod cannot say about an object: what stands on a square, which squares are one piece, whether it has been opened, and how many Ropes hang.
import type { Ctx, CustomFile, G } from '../../src/engine/custom.ts';
import { grid } from '../../src/engine/geom.ts';
import { placeAt, sqOf } from '../../src/engine/place.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import type { Obj } from '../../src/engine/types.ts';
import { endZone } from '../../src/engine/unit.ts';

const BOX = new Set(['door', 'chest', 'container']);
const boxy = (o: Obj): boolean => BOX.has(o.kind) || !!o.tags?.some((x) => BOX.has(x));
const stands = (o: Obj, q: number): boolean => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q);
const piece = (c: ECtx, a: number, b: number): boolean => { const { feat } = grid(c.s); return a === b || (feat[a] >= 0 && feat[a] === feat[b]); };

export default {
  ops: {
    /** The bell has rung: both of its zones go, and those of another bell beside it stay. */
    gearUnhang(g: G, f) {
      const at = (f.v.c as Ctx).v?.at;
      for (const z of [...g.s.zones]) if (z.name === 'Bell' && z.v?.at === at) endZone(g, z, 'the bell has rung');
      g.pop();
    },
    /** One Rope is in one place: of the Ropes that this user has anchored, by hand or by the hook, the oldest come down until one that they carry is free. */
    gearCoil(g: G, f) {
      const u = g.s.units[(f.v.c as Ctx).self], mine = g.s.zones.filter((z) => z.own === u.id && (z.name === 'Rope' || z.name === 'Hooked Rope'));
      const n = u.items.reduce((k, x) => k + (x.e === 'gear.rope' ? x.q : 0), 0);
      // Each has two zones, laid one after the other.
      for (const z of mine.slice(0, Math.max(0, mine.length - 2 * Math.max(0, n - 1)))) endZone(g, z, 'the Rope is taken down');
      g.pop();
    },
  },
  fns: {
    /** The number of the door or container that stands on this square, plus 1, or 0. */
    gearBox: (c: ECtx, q: number): number => c.s.objs.findIndex((o) => stands(o, sqOf(q)) && boxy(o)) + 1,
    /** Are these squares of the same door: the object that stands on `b`, or else the piece of terrain? */
    gearPiece: (c: ECtx, a: number, b: number): boolean => { const o = c.s.objs.find((x) => stands(x, sqOf(b)) && boxy(x)); return o ? stands(o, sqOf(a)) : piece(c, sqOf(a), sqOf(b)); },
    /** Is this square part of what the bell hangs on at `at`, or within `r` squares of it? */
    gearHung: (c: ECtx, q: number, at: number, r: number): boolean => {
      const { w, h } = c.s.map, a = sqOf(q), t = sqOf(at), one = c.s.objs.find((o) => stands(o, t) && boxy(o)), x = a % w, y = Math.floor(a / w);
      for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) if (one ? stands(one, j * w + i) : piece(c, j * w + i, t)) return true;
      return false;
    },
    /** Do iron spikes hold this door shut? */
    gearSecured: (c: ECtx, q: number): boolean => c.s.zones.some((z) => z.name === 'Secured door' && z.cells.includes(sqOf(q))),
    /** Does a closed door that is an object of the scenario stand here? */
    gearDoor: (c: ECtx, q: number): boolean => c.s.objs.some((o) => stands(o, sqOf(q)) && (o.kind === 'door' || !!o.tags?.includes('door')) && !o.x?.open),
    /** Is this door or container (its number plus 1) still locked, sealed, or shut? */
    gearShut: (c: ECtx, n: number): boolean => { const x = c.s.objs[n - 1]?.x; return !!x && (!!x.locked || !!x.sealed || x.open === 0); },
    /** Has the thing at `at` been opened or moved since the bell was hung there? `n` is the number of the object plus 1, and `shut` a closed door of the map. */
    gearStirred: (c: ECtx, at: number, n: number, shut: number): boolean => {
      const o = c.s.objs[n - 1];
      return o ? !!o.gone || o.held >= 0 || !!o.x?.open || !(o.cells ?? [o.sq]).includes(sqOf(at)) : !!shut && grid(c.s).type[sqOf(at)] === 0;
    },
    /** The place of the object that was chosen first. */
    gearThere: (c: ECtx): number => { const o = c.s.objs[c.sel?.[0]?.o?.[0] ?? -1]; return o ? placeAt(o.sq) : -1; },
    /** Does a bell hang here? */
    gearHangs: (c: ECtx, at: number): boolean => c.s.zones.some((z) => z.name === 'Bell' && sqOf(z.v?.at ?? -1) === sqOf(at)),
  },
} satisfies CustomFile;
