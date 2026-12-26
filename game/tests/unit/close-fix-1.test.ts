// What close-audit-1 found about forced movement of whoever hovers (4289, 1371 to 1379, R-339, R-342).
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { moved } from '../../src/engine/query.ts';
import { TAG, type SizeCode } from '../../src/engine/types.ts';

const POTION = 'pot.t5.potion-of-levitation', W = 24, HALT = 'fx.closefix1.halt', SOFT = 'fx.closefix1.soft';
let n = 0;
beforeAll(async () => {
  await ready();
  C.addProg(`${HALT}#do`, HALT, [{ op: 'zone', at: 'self', shape: { aura: 2 }, name: 'Halt', until: 'roundEnd', rule: { name: 'Halt', on: [{ at: 'enters', who: 'any', inside: true, do: [{ op: 'halt', who: 'self' }] }] } }] as never);
  // It could end a movement, and does not.
  C.addProg(`${SOFT}#do`, SOFT, [{ op: 'zone', at: 'self', shape: { aura: 1 }, name: 'Soft', until: 'roundEnd', rule: { name: 'Soft', on: [{ at: 'enters', who: 'any', inside: true, do: [{ op: 'halt', who: 'self', if: '0' }] }] } }] as never);
});
interface Lay { /** Heights, the same in every row. */ h: string; /** 's' stairs, 'I' Impassable, 'p' a pit. */ k?: string; x: number; /** Where B stands in the row of A. */ b?: number; /** Where C stands in the row of A. */ c?: number; /** C has a rule that lets everybody pass. */ soft?: boolean; sz?: SizeCode; drunk?: boolean; /** The column at which a rule ends every movement. */ halt?: number; pull?: boolean }
const lay = (o: Lay): Table => {
  const id = `fx.closefix1.big${++n}`; C.addRule(id, id, { name: 'Big', mods: [{ q: 'size', v: (o.sz ?? 1) - 1 }] });
  const plain = { plain: [0, 0, 0, 0], ap: 0 };
  const t = table({ rows: Array.from({ length: W }, () => '.'.repeat(W)), who: { C: { side: 1, ...plain }, A: { ...plain, hp: 40, ap: 3, rec: { items: [{ e: POTION, n: 1 }] }, ...((o.sz ?? 1) > 1 ? { rules: [id] } : {}) }, B: { side: 1, ...plain }, Z: { side: 1, ...plain } } } as never);
  t.set((s) => {
    const m = { ...s.map, id: `fx.closefix1.${n}`, elev: s.map.elev.slice(), tags: s.map.tags.slice(), type: s.map.type.slice() };
    for (let q = 0; q < m.w * m.h; q++) { m.elev[q] = Number(o.h[q % W] ?? 0); const k = o.k?.[q % W]; if (k === 's') m.tags[q] |= TAG.stair; if (k === 'I') m.type[q] = 2; if (k === 'p') { m.type[q] = 2; m.tags[q] |= TAG.pit; m.elev[q] = -3; } }
    s.map = m; s.terrKey = m.id;
    const at = (i: number, sq: number): void => { const u = s.units[i]; u.at = 'in'; u.sq = sq; u.z = m.elev[sq]; };
    s.units[t.id('A')].sz = o.sz ?? 1;
    at(t.id('A'), 3 * W + o.x); at(t.id('B'), o.b === undefined ? 20 * W : 3 * W + o.b); if (o.c !== undefined) at(t.id('C'), 3 * W + o.c); else at(t.id('C'), 23 * W); at(t.id('Z'), o.halt === undefined ? 22 * W : W + o.halt); moved(s);
  });
  if (o.halt !== undefined) t.run((g) => g.push('prog', { c: { self: t.id('Z'), own: t.id('Z'), by: t.id('Z'), tgt: -1, it: -1, ent: HALT, names: {} } as never, ps: [{ p: `${HALT}#do`, i: 0 }] }));
  if (o.soft) t.run((g) => g.push('prog', { c: { self: t.id('C'), own: t.id('C'), by: t.id('C'), tgt: -1, it: -1, ent: SOFT, names: {} } as never, ps: [{ p: `${SOFT}#do`, i: 0 }] }));
  if (o.drunk !== false) t.start('A').act('item:0');
  return t;
};
const slide = (t: Table, d: number, dir = 2): Table => { t.ev = []; return t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d, by: t.id('B'), sid: -1, dir })); };
const is = (t: Table): unknown => { const u = t.u('A'); return { x: u.sq % W, z: u.z, hp: u.hp, falls: t.evs('fall').length, hits: t.evs('collision').length }; };
const flat = { hp: 40, falls: 0, hits: 0 };

describe('close-fix-1, 4289 and R-342: whoever hovers', () => {
  it('Large, and held by the edge with one half, passes above a low obstacle beneath the other half', () => {
    // From columns 1 and 2 to columns 2 and 3: the obstacle in column 3 is 1" high, and the edge is 3" up.
    expect(is(slide(lay({ h: '3331000', k: '...I', x: 1, sz: 2 as SizeCode }), 1))).toEqual({ x: 2, z: 3, ...flat });
    expect(is(slide(lay({ h: '3331000', k: '...I', x: 1, sz: 2 as SizeCode }), 4))).toEqual({ x: 5, z: 3, ...flat });
  });
  it('meets an obstacle on their own ground, or one that reaches their height beyond the edge, as a Collision', () => {
    expect(is(slide(lay({ h: '3333000', k: '...I', x: 1 }), 4))).toEqual({ x: 2, z: 3, ...flat, hits: 1 });
    expect(is(slide(lay({ h: '3000300', k: '....I', x: 0 }), 6))).toEqual({ x: 3, z: 3, ...flat, hits: 1 });
  });
  it('and nobody else passes an obstacle at the foot of the edge', () => {
    expect(is(slide(lay({ h: '3331000', k: '...I', x: 2, drunk: false }), 4))).toEqual({ x: 2, z: 3, ...flat, hits: 1 });
  });
  it('on a Push that bends, passes above the obstacle right beyond the edge as well', () => {
    const t = lay({ h: '3331000', k: '...I', x: 2, b: 1 }); t.stop = true; t.ev = [];
    t.run((g) => g.push('forced', { u: t.id('A'), k: 'push', d: 4, from: t.id('B'), by: t.id('B'), sid: -1 }));
    const ways = t.ask!.options.filter((o) => o.id !== 'no'); expect(ways.length).toBeGreaterThan(5);
    expect(ways.filter((o) => /Collision/.test(o.label))).toEqual([]);
    expect(ways.some((o) => o.sq === 3 * W + 6)).toBe(true);
  });
  it('stopped by a rule beyond the gap, on stairs that lead down, is at the height of the ground there', () => {
    // Up at 3, over a gap, to 3 again, and down the stair to 2.
    expect(is(slide(lay({ h: '330033222', k: '......s', x: 1, halt: 8 }), 8))).toEqual({ x: 8, z: 2, ...flat });
  });
  it('stopped by a rule above the second of two, goes back past both, also when the rule has let them pass above the first', () => {
    // The rule of C could end the way at columns 3, 4, and 5, and the one of Z does so at column 5.
    const t = lay({ h: '333', x: 1, halt: 5, b: 5, c: 4, soft: true });
    expect(is(slide(t, 7))).toEqual({ x: 3, z: 3, ...flat });
  });
});
