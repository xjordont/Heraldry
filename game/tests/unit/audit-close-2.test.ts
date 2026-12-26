// The tests that fail are red on purpose: each shows a finding.
// The second closing audit: forced movement of whoever hovers (4289, 1359 to 1379, R-342), worked out from the text before the code was read.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { hasCond, moved } from '../../src/engine/query.ts';
import { TAG, type SizeCode } from '../../src/engine/types.ts';

const POTION = 'pot.t5.potion-of-levitation', W = 24, HALT = 'fx.close2.halt', ZONE = 'fx.close2.zone';
let n = 0;
beforeAll(async () => {
  await ready();
  C.addProg(`${HALT}#do`, HALT, [{ op: 'zone', at: 'self', shape: { aura: 2 }, name: 'Halt', until: 'roundEnd', rule: { name: 'Halt', on: [{ at: 'enters', who: 'any', inside: true, do: [{ op: 'halt', who: 'self' }] }] } }] as never);
  C.addRule(ZONE, ZONE, { name: 'Plate', on: [{ at: 'enters', who: 'any', if: "treads(self, 'enters')", do: [{ op: 'lose', to: 'self', roll: '1' }] }] } as never);
});
interface Lay { /** Heights, the same in every row. */ h: string; /** 's' stairs, 'I' Impassable, 'B' Blocking, 'p' a pit, 'w' shallow water, 'd' Difficult Terrain. */ k?: string; x: number; b?: number; c?: number; sz?: SizeCode; csz?: SizeCode; drunk?: boolean; halt?: number; burning?: boolean; /** Closed markers in the row of A. */ marks?: number[] }
const lay = (o: Lay): Table => {
  const id = `fx.close2.big${++n}`; C.addRule(id, id, { name: 'Big', mods: [{ q: 'size', v: (o.sz ?? 1) - 1 }] });
  const plain = { plain: [0, 0, 0, 0], ap: 0 };
  const t = table({ rows: Array.from({ length: W }, () => '.'.repeat(W)), who: { A: { ...plain, hp: 40, ap: 3, rec: { items: [{ e: POTION, n: 1 }] }, ...((o.sz ?? 1) > 1 ? { rules: [id] } : {}) }, B: { side: 1, ...plain }, Z: { side: 1, ...plain }, C: { side: 1, ...plain } } } as never);
  t.set((s) => {
    const m = { ...s.map, id: `fx.close2.${n}`, elev: s.map.elev.slice(), tags: s.map.tags.slice(), type: s.map.type.slice(), feat: s.map.feat.slice(), features: [...s.map.features] };
    for (let q = 0; q < m.w * m.h; q++) {
      m.elev[q] = Number(o.h[q % W] ?? 0); const k = o.k?.[q % W];
      if (k === 's') m.tags[q] |= TAG.stair; if (k === 'I') m.type[q] = 2; if (k === 'B') m.type[q] = 3; if (k === 'w') m.tags[q] |= TAG.shallow; if (k === 'd') m.tags[q] |= TAG.difficult;
      if (k === 'p') { m.type[q] = 2; m.tags[q] |= TAG.pit; m.elev[q] = -3; }
    }
    s.map = m; s.terrKey = m.id;
    const at = (i: number, sq: number): void => { const u = s.units[i]; u.at = 'in'; u.sq = sq; u.z = m.elev[sq]; };
    s.units[t.id('A')].sz = o.sz ?? 1;
    at(t.id('A'), 3 * W + o.x); at(t.id('B'), o.b === undefined ? 20 * W : 3 * W + o.b); at(t.id('C'), o.c === undefined ? 23 * W : 3 * W + o.c); at(t.id('Z'), o.halt === undefined ? 22 * W : W + o.halt); moved(s);
  });
  if (o.halt !== undefined) t.run((g) => g.push('prog', { c: { self: t.id('Z'), own: t.id('Z'), by: t.id('Z'), tgt: -1, it: -1, ent: HALT, names: {} } as never, ps: [{ p: `${HALT}#do`, i: 0 }] }));
  if (o.drunk !== false) t.start('A').act('item:0');
  if (o.burning) t.run((g) => g.push('prog', { c: { self: t.id('A'), own: t.id('B'), by: t.id('B'), tgt: -1, it: -1, ent: 'fx.close2.fire', names: {} } as never, ps: [{ p: 'fx.close2.fire#do', i: 0 }] }));
  return t;
};
beforeAll(() => { C.addProg('fx.close2.fire#do', 'fx.close2.fire', [{ op: 'cond', to: 'self', c: 'burning' }] as never); });
const slide = (t: Table, d: number, dir = 2): Table => { t.ev = []; return t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d, by: t.id('B'), sid: -1, dir })); };
const is = (t: Table): unknown => { const u = t.u('A'); return { x: u.sq % W, z: u.z, hp: u.hp, falls: t.evs('fall').length, hits: t.evs('collision').length }; };
const flat = { hp: 40, falls: 0, hits: 0 };

describe('close-audit-2, 4289 and R-342: over an edge under the Potion of Levitation', () => {
  it('Blocking Terrain beyond the edge stops them, however low it is (848)', () => {
    expect(is(slide(lay({ h: '3331', k: '...B', x: 1 }), 4))).toEqual({ x: 2, z: 3, ...flat, hits: 1 });
  });
  it('water beneath the air does not put out Burning, and water on the ground does, before the gap and beyond it (1874)', () => {
    const wet = (o: Lay, d: number): boolean => { const t = lay({ ...o, burning: true }); expect(hasCond(t.u('A'), 'burning')).toBe(true); slide(t, d); return !hasCond(t.u('A'), 'burning'); };
    expect(wet({ h: '333', k: '....w', x: 1 }, 4)).toBe(false);
    expect(wet({ h: '3333', k: '..w', x: 1 }, 4)).toBe(true);
    // Up at 3, over a gap, and on ground at 3 again, which holds them: they are in the water there.
    expect(wet({ h: '330033333', k: '.....w', x: 1 }, 6)).toBe(true);
  });
  it('Difficult Terrain costs them nothing on either side', () => {
    expect(is(slide(lay({ h: '330033333', k: '.....d', x: 1 }), 6))).toEqual({ x: 7, z: 3, ...flat });
  });
  it('passes above whoever stands at the foot of the edge, and stops short of nobody there unless the way ends there', () => {
    expect(is(slide(lay({ h: '333', x: 1, c: 4 }), 6))).toEqual({ x: 7, z: 3, ...flat });
    expect(is(slide(lay({ h: '333', x: 1, c: 5 }), 4))).toEqual({ x: 4, z: 3, ...flat });
  });
  it('stopped by a rule above an Impassable obstacle on the ground below, stays in the air there, as where the way ends there', () => {
    expect(is(slide(lay({ h: '3330010', k: '.....I', x: 1 }), 4))).toEqual({ x: 5, z: 3, ...flat });
    expect(is(slide(lay({ h: '3330010', k: '.....I', x: 1, halt: 5 }), 7))).toEqual({ x: 5, z: 3, ...flat });
  });
  it('and at the end of the round comes down beside that obstacle, from the height of the edge', () => {
    const t = slide(lay({ h: '3330010', k: '.....I', x: 1 }), 4); t.end().round();
    expect(is(t)).toMatchObject({ z: 0, hp: 38, falls: 1 }); expect(hasCond(t.u('A'), 'prone')).toBe(true);
  });
  it('and a change of that ground before the end of the round does not set them down', () => {
    const t = slide(lay({ h: '3330010', k: '.....I', x: 1 }), 4); t.run((g) => g.push('ground', { cells: [3 * W + 5] }));
    expect(is(t)).toEqual({ x: 5, z: 3, ...flat });
  });
  it('4289: whoever flew above such an obstacle on their own falls at the end of the round as well', () => {
    const t = lay({ h: '3330010', k: '.....I', x: 2 }); t.set((s) => { const u = s.units[t.id('A')]; u.sq = 3 * W + 5; u.z = 3; moved(s); }); t.ev = []; t.end().round();
    expect(is(t)).toMatchObject({ z: 0, hp: 38, falls: 1 });
  });
  {
    /** HP lost when only this column holds the plate. */
    const lost = (h: string, k: string, col: number, d: number, drunk = true): number => {
      const t = lay({ h, k, x: 1, drunk });
      t.set((s) => { s.zones.push({ id: 9000, r: ZONE, own: t.id('B'), cells: Array.from({ length: W }, (_, y) => y * W + col), sq: 3 * W + col, until: { t: 'roundEnd', r: 9 } } as never); s.zones.sort((a, b) => a.id - b.id); moved(s); });
      const was = t.u('A').hp; slide(t, d); expect(t.u('A').sq % W).toBe(1 + d); return was - t.u('A').hp;
    };
    it('R-327: a rule about whoever sets foot on a square hears them on the ground, before the gap and beyond it, and not in the air', () => {
      expect(lost('3333333', '', 4, 5, false)).toBe(1);
      expect(lost('3300333', '', 4, 5)).toBe(1);
      expect(lost('3300333', '', 3, 5)).toBe(0);
    });
    // Beyond the gap at 3, and then up a stair to 4.
    it('R-327: the same beyond the gap where a stair then leads up', () => { expect(lost('33003444', '.....s', 4, 5)).toBe(1); });
    // In the air at 3 above ground at 2, onto ground at 3, and then down a stair to 2.
    it('R-327: and in the air where a stair then leads down', () => { expect(lost('33023222', '.....s', 3, 5)).toBe(0); });
  }
  it('on a diagonal over a corner of the edge, keeps the height, and a corner shut on both sides is a Collision (1333)', () => {
    expect(is(slide(lay({ h: '333', x: 1 }), 5, 3))).toMatchObject({ x: 4, z: 3, ...flat });
  });
  it('Large, half over the edge, keeps their height through a second Push along the edge, and one back to the ground ends it', () => {
    const t = slide(lay({ h: '333', x: 1, sz: 2 as SizeCode }), 1); slide(t, 3, 4);
    expect(is(t)).toEqual({ x: 2, z: 3, ...flat }); slide(t, 2, 6);
    expect(is(t)).toEqual({ x: 0, z: 3, ...flat }); t.end().round();
    expect(is(t)).toEqual({ x: 0, z: 3, ...flat });
  });
  it('halted twice in the air by two Pushes, falls once, and from the height of the edge', () => {
    const t = slide(lay({ h: '333', x: 1, halt: 5 }), 7); slide(t, 3); t.end().round();
    expect(is(t)).toMatchObject({ z: 0, hp: 38, falls: 1 });
  });
  it('a Pull back over the edge sets them on their ground again, and nothing falls', () => {
    const t = lay({ h: '333', x: 2, b: 0 }); slide(t, 3); expect(is(t)).toEqual({ x: 5, z: 3, ...flat });
    t.run((g) => g.push('forced', { u: t.id('A'), k: 'pull', d: 4, from: t.id('B'), by: -1, sid: -1 })); t.end().round();
    expect(is(t)).toEqual({ x: 1, z: 3, ...flat });
  });
});
