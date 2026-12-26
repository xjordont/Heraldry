// The Potion of Levitation and forced movement (4289, R-342): carried over an edge, whoever hovers stays at their height until the end of the round.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { moved } from '../../src/engine/query.ts';
import { TAG, type SizeCode } from '../../src/engine/types.ts';

const POTION = 'pot.t5.potion-of-levitation', W = 24;
let n = 0;
beforeAll(async () => { await ready(); });
/** A stands at `x` in the middle row of a board that is the same in every row: digits are heights, 'x' Dangerous Terrain, and 'd' Difficult Terrain. */
const slid = (row: string, x: number, d: number, drunk = true, sz: SizeCode = 1): Table => {
  const big = C.addRule(`fx.lev.${n}`, `fx.lev.${n++}`, { name: 'Big', mods: [{ q: 'size', v: 1 }] }) as unknown;
  const t = table({ rows: Array.from({ length: W }, () => '.'.repeat(W)), who: { A: { plain: [0, 0, 0, 0], hp: 40, ap: 3, rec: { items: [{ e: POTION, n: 1 }] }, ...(sz > 1 ? { rules: [typeof big === 'string' ? big : `fx.lev.${n - 1}`] } : {}) }, B: { side: 1, plain: [0, 0, 0, 0], ap: 0 } } } as never);
  t.set((s) => {
    const m = { ...s.map, id: `fx.levitation.${n}`, elev: s.map.elev.slice(), tags: s.map.tags.slice(), feat: s.map.feat.slice(), features: [...s.map.features] };
    for (let q = 0; q < m.w * m.h; q++) {
      const ch = row[q % W] ?? '.', tag = ch === 'x' ? TAG.dangerous : ch === 'd' ? TAG.difficult : 0;
      m.elev[q] = Number(ch) || 0; m.tags[q] |= tag;
      if (tag) { m.feat[q] = m.features.length; m.features.push({ id: `f${q}`, name: ch, type: 0, tags: [], cells: [q] } as never); }
    }
    s.map = m; s.terrKey = m.id;
    const [a, b] = s.units; a.at = b.at = 'in'; a.sq = 3 * W + x; a.sz = sz; a.z = m.elev[a.sq]; b.sq = 6 * W; b.z = m.elev[b.sq]; moved(s);
  });
  if (drunk) t.start('A').act('item:0');
  t.ev = []; return t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d, by: t.id('B'), sid: -1, dir: 2 }));
};
const is = (t: Table): unknown[] => { const u = t.u('A'); return [u.sq % W, u.z, u.hp, t.evs('fall').length]; };

describe('whoever has drunk the Potion of Levitation, and is carried over an edge', () => {
  it('goes the whole distance at their height, where anybody else falls at the edge', () => {
    expect(is(slid('222...........', 2, 4))).toEqual([6, 2, 40, 0]);
    expect(is(slid('222...........', 2, 4, false))).toEqual([3, 0, 39, 1]);
  });
  it('passes above Difficult and Dangerous Terrain without its cost or its harm', () => {
    expect(is(slid('222dxxd.......', 2, 5))).toEqual([7, 2, 40, 0]);
    // The potion ignores the cost of their own ground as well.
    expect([is(slid('..dd...', 1, 5)), is(slid('..dd...', 1, 5, false))]).toEqual([[6, 0, 40, 0], [4, 0, 40, 0]]);
  });
  it('stands on ground of the same height beyond a gap, and is stopped by ground that is higher', () => {
    expect(is(slid('222..222222222', 2, 4))).toEqual([6, 2, 40, 0]);
    expect(is(slid('222..333333333', 2, 5))).toEqual([4, 2, 40, 0]);
  });
  it('falls at the end of the round, from the height where they are', () => {
    const t = slid('333...........', 2, 3); expect(is(t)).toEqual([5, 3, 40, 0]);
    t.ev = []; t.end().round(); const l = t.evs('fall') as unknown as { from: number; n: number }[]; expect(l.map((e) => [e.from, e.n])).toEqual([[3, 2]]); expect(t.u('A').z).toBe(0);
  });
});
