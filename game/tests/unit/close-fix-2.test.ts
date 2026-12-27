// What close-audit-2 found about whoever hovers (4289, 1413 to 1419, 1874, R-327, R-342), beyond its own tests.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { hasCond, moved } from '../../src/engine/query.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { TAG, type SizeCode } from '../../src/engine/types.ts';

const POTION = 'pot.t5.potion-of-levitation', W = 24;
let n = 0;
beforeAll(async () => { await ready(); C.addProg('fx.closefix2.fire#do', 'fx.closefix2.fire', [{ op: 'cond', to: 'self', c: 'burning' }] as never); });
/** Heights and kinds by column: 'I' Impassable, 'p' a pit, 'w' shallow water, 'h' a hazard. A stands at column x, in the air at `z` if it is given. */
interface Lay { h: string; k?: string; x: number; z?: number; sz?: SizeCode; drunk?: boolean }
const lay = (o: Lay): Table => {
  const id = `fx.closefix2.big${++n}`; C.addRule(id, id, { name: 'Big', mods: [{ q: 'size', v: (o.sz ?? 1) - 1 }] });
  const plain = { plain: [0, 0, 0, 0], ap: 0 };
  const t = table({ rows: Array.from({ length: W }, () => '.'.repeat(W)), who: { A: { ...plain, hp: 40, ap: 3, rec: { items: [{ e: POTION, n: 1 }] }, ...((o.sz ?? 1) > 1 ? { rules: [id] } : {}) }, B: { side: 1, ...plain } } } as never);
  t.set((s) => {
    const m = { ...s.map, id: `fx.closefix2.${n}`, elev: s.map.elev.slice(), tags: s.map.tags.slice(), type: s.map.type.slice() };
    for (let q = 0; q < m.w * m.h; q++) { m.elev[q] = Number(o.h[q % W] ?? 0); const k = o.k?.[q % W]; if (k === 'I') m.type[q] = 2; if (k === 'w') m.tags[q] |= TAG.shallow; if (k === 'p') { m.type[q] = 2; m.tags[q] |= TAG.pit; m.elev[q] = -3; } }
    s.map = m; s.terrKey = m.id;
    const a = s.units[t.id('A')], b = s.units[t.id('B')]; a.sz = o.sz ?? 1; a.at = b.at = 'in'; a.sq = 3 * W + o.x; a.z = m.elev[a.sq]; b.sq = 20 * W; b.z = m.elev[b.sq]; moved(s);
  });
  if (o.drunk !== false) t.start('A').act('item:0');
  if (o.z !== undefined) t.set((s) => { s.units[t.id('A')].z = o.z!; moved(s); });
  t.ev = []; return t;
};
const patch = (t: Table, x: number, p: Record<string, unknown>): Table => { t.set((s) => { s.patches = [...s.patches, { id: 9100 + s.patches.length, cells: [3 * W + x], ...p } as never]; s.terrKey = terrKeyOf(s); moved(s); }); return t.run((g) => g.push('ground', { cells: [3 * W + x] })); };
const is = (t: Table): unknown => { const u = t.u('A'); return { z: u.z, hp: u.hp, falls: t.evs('fall').length }; };

describe('close-fix-2, 4289 and R-342: whoever is in the air', () => {
  it('stays there when an Impassable obstacle that does not reach them rises beneath them, and falls beside it at the end of the round', () => {
    const t = patch(lay({ h: '', x: 5, z: 4 }), 5, { type: 2, elev: 2 });
    expect([t.u('A').sq, is(t)]).toEqual([3 * W + 5, { z: 4, hp: 40, falls: 0 }]);
    t.end().round(); expect(is(t)).toEqual({ z: 0, hp: 37, falls: 1 }); expect(t.u('A').sq).not.toBe(3 * W + 5);
  });
  it('is moved aside, and not down, by a wall that rises into them', () => {
    const t = patch(lay({ h: '', x: 5, z: 4 }), 5, { type: 3, elev: 6 });
    expect(is(t)).toEqual({ z: 4, hp: 40, falls: 0 }); expect(t.u('A').sq).not.toBe(3 * W + 5);
    t.end().round(); expect(is(t)).toEqual({ z: 0, hp: 37, falls: 1 });
  });
  it('on the ground, is placed beside an obstacle that rises there, without a fall (627)', () => {
    for (const drunk of [true, false]) { const t = patch(lay({ h: '', x: 5, drunk }), 5, { type: 2, elev: 2 }); expect(is(t)).toEqual({ z: 0, hp: 40, falls: 0 }); expect(t.u('A').sq).not.toBe(3 * W + 5); }
  });
  it('Large, above the rim of a pit with one half, stays until the end of the round, and then falls from their height', () => {
    const t = lay({ h: '', k: '......pppp', x: 5, z: 3, sz: 2 as SizeCode }); t.run((g) => g.push('ground', { cells: [3 * W + 5] }));
    expect(is(t)).toEqual({ z: 3, hp: 40, falls: 0 });
    // R-336: the rim and the floor of the pit are equally near, and no preference decides between them. Each fall is as deep as the place where it ends.
    t.end().round(); const u = t.u('A'), x = u.sq % W, pit = x >= 6; expect([x, is(t)]).toEqual([pit ? 6 : 4, pit ? { z: -3, hp: 35, falls: 1 } : { z: 0, hp: 38, falls: 1 }]); expect(hasCond(t.u('A'), 'prone')).toBe(true);
  });
  it('from the air onto ground at their height: the water there puts out Burning, and the water below on the way does not (1874)', () => {
    const wet = (h: string, k: string): boolean => {
      const t = lay({ h, k, x: 1, z: 3 });
      t.run((g) => g.push('prog', { c: { self: t.id('A'), own: t.id('B'), by: t.id('B'), tgt: -1, it: -1, ent: 'fx.closefix2.fire', names: {} } as never, ps: [{ p: 'fx.closefix2.fire#do', i: 0 }] }));
      expect(hasCond(t.u('A'), 'burning')).toBe(true); t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d: 4, by: t.id('B'), sid: -1, dir: 2 })); expect(t.u('A').sq % W).toBe(5);
      return !hasCond(t.u('A'), 'burning');
    };
    expect([wet('000333', '...w'), wet('000333', '..w')]).toEqual([true, false]);
  });
});
