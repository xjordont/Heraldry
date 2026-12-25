// What a trigger or a mod cannot say about an object: what stands on a square, which squares are one piece, and whether the one that a Check is about is adjacent.
import type { Ctx, CustomFile, G } from '../../src/engine/custom.ts';
import { grid, adjacent } from '../../src/engine/geom.ts';
import { sqOf } from '../../src/engine/place.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import type { Obj } from '../../src/engine/types.ts';
import { distTo } from '../../src/engine/space.ts';
import { endZone } from '../../src/engine/unit.ts';

const BOX = new Set(['door', 'chest', 'container']);
const boxy = (o: Obj): boolean => BOX.has(o.kind) || !!o.tags?.some((x) => BOX.has(x));
const piece = (c: ECtx, a: number, b: number): boolean => { const { feat } = grid(c.s); return a === b || (feat[a] >= 0 && feat[a] === feat[b]); };

export default {
  ops: {
    /** The bell has rung: both of its zones go, and those of another bell beside it stay. */
    gearUnhang(g: G, f) {
      const at = (f.v.c as Ctx).v?.at;
      for (const z of [...g.s.zones]) if (z.name === 'Bell' && z.v?.at === at) endZone(g, z, 'the bell has rung');
      g.pop();
    },
  },
  fns: {
    /** The number of the door or container that stands on this square, plus 1, or 0. */
    gearBox: (c: ECtx, q: number): number => c.s.objs.findIndex((o) => !o.gone && o.sq === sqOf(q) && boxy(o)) + 1,
    /** Are these squares of the same piece of terrain? */
    gearPiece: (c: ECtx, a: number, b: number): boolean => piece(c, sqOf(a), sqOf(b)),
    /** Is this square part of what the bell hangs on at `at`, or within `r` squares of it? */
    gearHung: (c: ECtx, q: number, at: number, r: number): boolean => {
      const { w, h } = c.s.map, a = sqOf(q), t = sqOf(at), one = c.s.objs.some((o) => !o.gone && o.sq === t && boxy(o)), x = a % w, y = Math.floor(a / w);
      for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) if (one ? j * w + i === t : piece(c, j * w + i, t)) return true;
      return false;
    },
    /** Do iron spikes hold this door shut? */
    gearSecured: (c: ECtx, q: number): boolean => c.s.zones.some((z) => z.name === 'Secured door' && z.cells.includes(sqOf(q))),
    /** Did the step that they have just taken begin within `r` inches of this place? */
    gearCameFrom: (c: ECtx, u: number, at: number, r: number): boolean => {
      const was = (c.e?.trail as number[] | undefined)?.[0], x = c.s.units[u];
      return was !== undefined && !!x && distTo(c.s, { ...x, sq: was }, sqOf(at)) <= r * 2;
    },
    /** Is an object with this key adjacent? A Check knows the key of its object, and a mod has no name for the object itself. */
    gearBeside: (c: ECtx, u: number, key: string): boolean => {
      const x = c.s.units[u];
      return !!x && c.s.objs.some((o) => !o.gone && o.key === key && o.sq >= 0 && adjacent(grid(c.s), x.sq, x.sz, x.z, o.sq, 1, x.z));
    },
    /** Does an object with this key stand on this square? */
    gearKeyOn: (c: ECtx, key: string, q: number): boolean => c.s.objs.some((o) => !o.gone && o.key === key && o.sq === sqOf(q)),
  },
} satisfies CustomFile;
