// Four tests of the first group are red on purpose, until the findings of close-audit-1 are corrected.
// The first closing audit: forced movement and the Potion of Levitation (4289, 1371 to 1379, R-342), worked out from the text before the code was read.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { hasCond, moved } from '../../src/engine/query.ts';
import { primaryOf } from '../../src/monsters/target.ts';
import { TAG, type SizeCode } from '../../src/engine/types.ts';

const POTION = 'pot.t5.potion-of-levitation', W = 24, HALT = 'fx.close1.halt';
let n = 0;
beforeAll(async () => {
  await ready();
  C.addProg(`${HALT}#do`, HALT, [{ op: 'zone', at: 'self', shape: { aura: 2 }, name: 'Halt', until: 'roundEnd', rule: { name: 'Halt', on: [{ at: 'enters', who: 'any', inside: true, do: [{ op: 'halt', who: 'self' }] }] } }] as never);
});
interface Lay { /** Heights, the same in every row. */ h: string; /** 's' stairs, 'I' Impassable, 'p' a pit. */ k?: string; x: number; /** Where B stands in the row of A. */ b?: number; sz?: SizeCode; drunk?: boolean; /** The column at which a rule ends every movement. */ halt?: number; pull?: boolean }
const lay = (o: Lay): Table => {
  const id = `fx.close1.big${++n}`; C.addRule(id, id, { name: 'Big', mods: [{ q: 'size', v: (o.sz ?? 1) - 1 }] });
  const plain = { plain: [0, 0, 0, 0], ap: 0 };
  const t = table({ rows: Array.from({ length: W }, () => '.'.repeat(W)), who: { A: { ...plain, hp: 40, ap: 3, rec: { items: [{ e: POTION, n: 1 }] }, ...((o.sz ?? 1) > 1 ? { rules: [id] } : {}) }, B: { side: 1, ...plain }, Z: { side: 1, ...plain } } } as never);
  t.set((s) => {
    const m = { ...s.map, id: `fx.close1.${n}`, elev: s.map.elev.slice(), tags: s.map.tags.slice(), type: s.map.type.slice() };
    for (let q = 0; q < m.w * m.h; q++) { m.elev[q] = Number(o.h[q % W] ?? 0); const k = o.k?.[q % W]; if (k === 's') m.tags[q] |= TAG.stair; if (k === 'I') m.type[q] = 2; if (k === 'p') { m.type[q] = 2; m.tags[q] |= TAG.pit; m.elev[q] = -3; } }
    s.map = m; s.terrKey = m.id;
    const at = (i: number, sq: number): void => { const u = s.units[i]; u.at = 'in'; u.sq = sq; u.z = m.elev[sq]; };
    s.units[t.id('A')].sz = o.sz ?? 1;
    at(t.id('A'), 3 * W + o.x); at(t.id('B'), o.b === undefined ? 20 * W : 3 * W + o.b); at(t.id('Z'), o.halt === undefined ? 22 * W : W + o.halt); moved(s);
  });
  if (o.halt !== undefined) t.run((g) => g.push('prog', { c: { self: t.id('Z'), own: t.id('Z'), by: t.id('Z'), tgt: -1, it: -1, ent: HALT, names: {} } as never, ps: [{ p: `${HALT}#do`, i: 0 }] }));
  if (o.drunk !== false) t.start('A').act('item:0');
  return t;
};
const slide = (t: Table, d: number, dir = 2): Table => { t.ev = []; return t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d, by: t.id('B'), sid: -1, dir })); };
const is = (t: Table): unknown => { const u = t.u('A'); return { x: u.sq % W, z: u.z, hp: u.hp, falls: t.evs('fall').length, hits: t.evs('collision').length }; };
const flat = { hp: 40, falls: 0, hits: 0 };

describe('4289, R-342: whoever has drunk the Potion of Levitation, and is carried over an edge', () => {
  it('goes down stairs before the edge, and then stays at the height of the edge', () => {
    expect(is(slide(lay({ h: '322', k: '.s.', x: 0 }), 5))).toEqual({ x: 5, z: 2, ...flat });
  });
  it('stopped by a rule in the middle, is at the height of the edge, and not at the one where the Push began', () => {
    expect(is(slide(lay({ h: '322', k: '.s.', x: 0, halt: 4 }), 6))).toEqual({ x: 4, z: 2, ...flat });
  });
  it('stopped by a rule on the way, hovers there, and falls at the end of the round', () => {
    const t = slide(lay({ h: '333', x: 1, halt: 5 }), 7);
    expect(is(t)).toEqual({ x: 5, z: 3, ...flat });
    t.end().round();
    expect(is(t)).toEqual({ x: 5, z: 0, hp: 38, falls: 1, hits: 0 });
  });
  it('stopped by a rule above somebody, goes back to the last place in the air, and is not set down on the ground', () => {
    expect(is(slide(lay({ h: '333', x: 1, halt: 5, b: 5 }), 7))).toEqual({ x: 4, z: 3, ...flat });
  });
  it('Large, is held by the part of the edge beneath them, whether the way ends there or a rule stops it there (R-339)', () => {
    // Two columns wide: from columns 1 and 2 to columns 2 and 3, of which 3 is over the drop.
    expect(is(slide(lay({ h: '333', x: 1, sz: 2 as SizeCode }), 1))).toEqual({ x: 2, z: 3, ...flat });
    expect(is(slide(lay({ h: '333', x: 0, sz: 2 as SizeCode, halt: 3 }), 5))).toEqual({ x: 2, z: 3, ...flat });
  });
  it('Large and wholly over the edge, stays up, and falls at the end of the round', () => {
    const t = slide(lay({ h: '333', x: 1, sz: 2 as SizeCode }), 5);
    expect(is(t)).toEqual({ x: 6, z: 3, ...flat });
    t.end().round();
    expect(is(t)).toMatchObject({ x: 6, z: 0, falls: 1 });
  });
  it('passes above a low obstacle on the ground below, wherever it stands, and suffers no Collision with it', () => {
    // It is 1" high, and the edge is 3" up: "the rest of the way is through the air, and touches nothing on the ground below".
    expect(is(slide(lay({ h: '3330100', k: '....I', x: 2 }), 4))).toEqual({ x: 6, z: 3, ...flat });
    expect(is(slide(lay({ h: '3331000', k: '...I', x: 2 }), 4))).toEqual({ x: 6, z: 3, ...flat });
  });
  it('is stopped in the air by somebody who stands as high beyond the gap, and that is a Collision', () => {
    expect(is(slide(lay({ h: '333003333', x: 2, b: 5 }), 6))).toEqual({ x: 4, z: 3, hp: 40, falls: 0, hits: 1 });
  });
  it('is carried over a pit, and lands on the other side', () => {
    expect(is(slide(lay({ h: '0', k: '..ppp', x: 1 }), 5))).toEqual({ x: 6, z: 0, ...flat });
    const t = slide(lay({ h: '0', k: '..ppp', x: 1 }), 2);
    expect(is(t)).toEqual({ x: 3, z: 0, ...flat });
    t.end().round();
    expect(is(t)).toEqual({ x: 3, z: -3, hp: 38, falls: 1, hits: 0 });
  });
  it('a second Push in the same round carries them on, and one after the end of the round is over the edge as for anybody', () => {
    const t = slide(slide(lay({ h: '333', x: 2 }), 2), 2);
    expect(is(t)).toEqual({ x: 6, z: 3, ...flat });
    const y = lay({ h: '333', x: 2 }); y.end().round();
    expect(is(slide(y, 2))).toEqual({ x: 3, z: 0, hp: 38, falls: 1, hits: 0 });
  });
  it('4263, 1369: on a Push that bends, every way keeps to the height of the edge, and none falls', () => {
    const t = lay({ h: '222', x: 2, b: 1 });
    t.stop = true; t.ev = [];
    t.run((g) => g.push('forced', { u: t.id('A'), k: 'push', d: 4, from: t.id('B'), by: t.id('B'), sid: -1 }));
    const ways = t.ask!.options; expect(ways.length).toBeGreaterThan(5);
    for (const o of ways) {
      const y = lay({ h: '222', x: 2, b: 1 }); y.stop = true; y.ev = [];
      y.run((g) => g.push('forced', { u: y.id('A'), k: 'push', d: 4, from: y.id('B'), by: y.id('B'), sid: -1 })).answer(o.id);
      expect([y.u('A').sq, y.u('A').z, y.evs('fall').length], o.label).toEqual([o.sq, 2, 0]);
    }
  });
});

describe('rule.9-5.target-priorities-and-tie-breakers (7685 to 7691)', () => {
  const plain = { plain: [0, 0, 0, 0] as [number, number, number, number], side: 0 as const, ap: 0 };
  const seen = (rows: string[], who: object, last?: string, hits: string[] = []): string => {
    const t = table({ rows, who: { W: { m: 'mon.undead-warrior' }, ...who } } as never);
    for (const h of hits) t.run((g) => g.push('lose', { u: t.id('W'), n: 1, by: t.id(h), why: 'test' }));
    if (Object.values(who).some((x) => x.hidden)) expect(t.s.units.some((u) => hasCond(u, 'hidden'))).toBe(true);
    void last; const p = primaryOf(t.s, t.u('W')); return p.tied.map((i) => t.s.units[i].name).sort().join();
  };
  it('the nearest comes before the weakest, and a Hidden one nearer still is none of them', () => {
    expect(seen(['W..A..B'], { A: { ...plain, hp: 20 }, B: { ...plain, hp: 1 } })).toBe('A');
    // Behind Cover, and against a Monster without a keen nose.
    expect(seen(['W.......A..B'], { A: { ...plain, hp: 20, hidden: true }, B: { ...plain, hp: 9 } })).toBe('B');
  });
  it('of those equally near the weakest, then the most recent attacker among the tied, then a die', () => {
    expect(seen(['A..W..B'], { A: { ...plain, hp: 9 }, B: { ...plain, hp: 8 } }, '', ['A'])).toBe('B');
    expect(seen(['A..W..B'], { A: { ...plain, hp: 9 }, B: { ...plain, hp: 9 } }, '', ['A', 'B', 'A'])).toBe('A');
    expect(seen(['A..W..B....C'], { A: { ...plain, hp: 9 }, B: { ...plain, hp: 9 }, C: { ...plain, hp: 9 } }, '', ['B', 'A', 'C'])).toBe('A');
    expect(seen(['A..W..B'], { A: { ...plain, hp: 9 }, B: { ...plain, hp: 9 } })).toBe('A,B');
  });
});
