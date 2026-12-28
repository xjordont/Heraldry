// What the vocabulary cannot ask: whether a square, with the whole footprint that would stand on it, lies outside Magic Circle: the area
// that is being read, and every circle already laid. Undead and Fiends are slid to the nearest such place, and the user chooses among equals (4603, 1371).
import { type Ctx, type CustomFile, type ECtx, bodyOf, human, placeAt, take } from '../../src/engine/custom.ts';
import { areaCells, nearestPlaces, sunk } from '../../src/engine/geom.ts';
import { sqOf } from '../../src/engine/place.ts';
import { G2, cells, occ } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';

/** Would a 6" line of water from this reader cross the space at `q` (4567)? */
const wets = (c: ECtx, a: number, q: number): boolean => { const u = c.s.units[a], to = sqOf(q); return !!u && to >= 0 && (to === u.sq || areaCells(G2(c.s), { line: [6, 1] }, { at: u.sq, dir: to, self: { sq: u.sq, sz: u.sz } }).includes(to)); };
/** Is this object a Torch, a Candle, or a Lantern that burns? The light of a Power is no flame that water puts out. */
const flame = (c: ECtx, i: number): boolean => { const o = c.s.objs[i]; return !!o && !o.gone && o.kind === 'light' && !o.x?.out && /^(Torch|Candle|Lantern)$/.test(o.name); };

/** Is the ground at `q` burning terrain of the map: Dangerous Terrain that deals fire damage, and not yet put out (4642)? */
const burning = (c: ECtx, q: number): boolean => { const g = G2(c.s), sq = sqOf(q), k = sq >= 0 ? g.feat[sq] : -1; return k >= 0 && (g.tags[sq] & TAG.dangerous) !== 0 && c.s.map.features[k]?.hazard?.type === 'fire'; };

const outside = (c: Pick<ECtx, 's' | 'names'>, sq: number): 0 | 1 => {
  const area = [...((c.names?.cells ?? []) as number[]), ...c.s.zones.filter((z) => z.name === 'Magic Circle').flatMap((z) => z.cells ?? [])];
  return cells(c.s, bodyOf(c.s, sq)).some((q) => area.includes(q)) ? 0 : 1;
};

export default {
  ops: {
    'scroll3.slideOut'(g, f) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.tgt], me = s.units[c.self];
      let to: number;
      if (f.step === 0) {
        if (!u || u.at !== 'in') return g.pop();
        const l = nearestPlaces(G2(s), occ(s), u.sz, { sq: u.sq, sz: u.sz }, { u: u.id, pit: sunk(G2(s), u.sq, u.sz, u.z), ok: (q) => !!outside({ s, names: c.names }, placeAt(q, u.sz)) });
        if (!l.length) return g.pop();
        if (l.length > 1 && human(me.side)) {
          f.step = 1;
          return g.ask(me.side, 'square', me.id, `Slide ${u.name} out of the circle`, l.map((q) => ({ id: String(q), label: `${q % s.map.w},${Math.floor(q / s.map.w)}`, sq: q })), { ent: 'scr.divine.t2.scroll-of-magic-circle' });
        }
        to = l[l.length > 1 ? g.rd(l.length, `${u.name}: nearest legal space`) : 0];
      } else if (f.step === 1) to = Number((take(f) as string[])[0]);
      else return g.pop();
      f.step = 2;
      // It is a Slide, and so forced movement in every respect (D-445).
      if (to !== u.sq) g.push('forced', { u: u.id, k: 'slide', d: 1, goal: to, by: me.id, sid: c.src, ent: 'scr.divine.t2.scroll-of-magic-circle' });
    },
  },
  fns: { 'scroll3.wets': wets, 'scroll3.flame': flame, 'scroll3.burning': burning, 'scroll3.outside': (c, sq: number) => outside(c, sq) },
} satisfies CustomFile;
