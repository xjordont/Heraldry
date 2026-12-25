import type { CustomFile, ECtx } from '../../src/engine/custom.ts';
import { cellsOf } from '../../src/engine/geom.ts';
import type { Uid } from '../../src/engine/types.ts';

export default {
  fns: {
    // Mindhook (6590): how many inches bring `a` to 2 squares from `b`, and no nearer. A diagonal square is 1.5" (2.6), and the
    // result is rounded up, which never reaches far enough to make them adjacent.
    mindhookRoom(c: ECtx, a: Uid, b: Uid): number {
      const w = c.s.map.w, u = c.s.units[a], v = c.s.units[b];
      if (!v) return 0;
      let far = 999, near = 999;
      for (const p of cellsOf(w, u.sq, u.sz)) for (const q of cellsOf(w, v.sq, v.sz)) {
        const dx = Math.abs((p % w) - (q % w)), dy = Math.abs(Math.floor(p / w) - Math.floor(q / w)), x = Math.max(dx, dy), y = Math.min(dx, dy);
        if (x < far || (x === far && y < near)) { far = x; near = y; }
      }
      // Twice the inches, so that no fraction is kept.
      const half = 2 * Math.max(0, far - 2) + Math.max(0, near - 2);
      return Math.floor((half + 1) / 2);
    },
  },
} satisfies CustomFile;
