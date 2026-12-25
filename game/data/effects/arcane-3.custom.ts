// What the vocabulary cannot say for Gravity Well (R-193), Arcane Dominion (5282), and Storm of Annihilation (R-197).
// The Storm's Push is exactly at right angles to the line, so it has a fixed direction: from a square, a player would be offered the diagonals as well.
// Which side they stand on goes by the centre of their whole space, because a Large one on the line is not centred on it.
import type { Ctx, CustomFile } from '../../src/engine/custom.ts';
import type { Choice } from '../../src/engine/types.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import { take } from '../../src/engine/custom.ts';
import { cellsOf } from '../../src/engine/geom.ts';

/** The eight directions of 10.1 from North, clockwise: the order that forced movement counts them in. */
const DIRS: [number, number, string][] = [[0, -1, 'North'], [1, -1, 'Northeast'], [1, 0, 'East'], [1, 1, 'Southeast'], [0, 1, 'South'], [-1, 1, 'Southwest'], [-1, 0, 'West'], [-1, -1, 'Northwest']];
/** The one of them that is nearest to this direction. */
function octant(x: number, y: number): number {
  const sx = Math.abs(y) > 2 * Math.abs(x) ? 0 : Math.sign(x), sy = Math.abs(x) > 2 * Math.abs(y) ? 0 : Math.sign(y);
  return DIRS.findIndex(([a, b]) => a === sx && b === sy);
}

export default {
  ops: {
    // R-193: forced movement "from point" goes by the origin square alone, not by the middle block that an area with even sides has (720).
    'arcane3.originSquare'(g) { return g.pop({ names: { mid: null } }); },
    'arcane3.scatter'(g, f) {
      const c = f.v.c as Ctx, s = g.s, me = s.units[c.self], w = s.map.w;
      f.v.l ??= Object.entries(g.srcOpt(c.src)?.dealt ?? {}).filter(([, n]) => (n as number) > 0).map(([u]) => Number(u)).filter((u) => s.units[u].at === 'in');
      const list = f.v.l as number[], aim = c.sel?.[0]?.dir;
      if (f.step === 1) f.v.side = Number((take(f) as string[])[0]); else if (f.step === 2) take(f);
      f.step = 0;
      if (!list.length || aim === undefined) return g.pop();
      const u = s.units[list[0]];
      const dx = (aim % w) - (me.sq % w), dy = ((aim / w) | 0) - ((me.sq / w) | 0);
      const way = (k: number): number => octant(-dy * k, dx * k);
      let side = Math.sign(cellsOf(w, u.sq, u.sz).reduce((n, q) => n + dx * (((q / w) | 0) - ((me.sq / w) | 0)) - dy * ((q % w) - (me.sq % w)), 0));
      // On the centreline: the caster chooses the side.
      if (!side) {
        if (f.v.side === undefined) {
          f.step = 1;
          return g.ask(me.side, 'pick', me.id, `Storm of Annihilation: to which side of the line is ${u.name} Pushed?`, [1, -1].map((k): Choice => ({ id: String(k), label: DIRS[way(k)][2] })), { ent: c.ent });
        }
        side = f.v.side as number;
      }
      delete f.v.side;
      list.shift();
      f.step = 2;
      g.push('forced', { u: u.id, k: 'push', d: (f.v.a as { d: number }).d, dir: way(side), by: me.id, sid: c.src, ent: c.ent });
    },
  },
  fns: {
    /** Is the damage roll at hand one that `a` shares with others (5282)? Arcane Dominion: "You suffer 1d4" is not, but the caster's own Shatter around them is. */
    'arcane3.shared': (c: ECtx, a: number) => { const f = c.s.stack.findLast((x) => x.op === 'harm'), l = (f?.v.tg ?? []) as number[]; return l.length > 1 && l.includes(a) ? 1 : 0; },
  },
} satisfies CustomFile;
