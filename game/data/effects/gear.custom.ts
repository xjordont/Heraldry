// What a trigger or a mod cannot say about an object: which one was opened, and whether the one that a Check is about is adjacent.
import type { CustomFile } from '../../src/engine/custom.ts';
import { grid, adjacent } from '../../src/engine/geom.ts';
import { sqOf } from '../../src/engine/place.ts';
import type { ECtx } from '../../src/engine/expr.ts';

export default {
  fns: {
    /** Does this object stand on this square? 'interacted' and 'pickedUp' name the object by its number. */
    gearObjOn: (c: ECtx, obj: number, q: number): boolean => c.s.objs[obj]?.sq === sqOf(q),
    /** Is an object with this key adjacent? A Check knows the key of its object, and a mod has no name for the object itself. */
    gearBeside: (c: ECtx, u: number, key: string): boolean => {
      const x = c.s.units[u];
      return !!x && c.s.objs.some((o) => !o.gone && o.key === key && o.sq >= 0 && adjacent(grid(c.s), x.sq, x.sz, x.z, o.sq, 1, x.z));
    },
    /** Does an object with this key stand on this square? */
    gearKeyOn: (c: ECtx, key: string, q: number): boolean => c.s.objs.some((o) => !o.gone && o.key === key && o.sq === sqOf(q)),
  },
} satisfies CustomFile;
