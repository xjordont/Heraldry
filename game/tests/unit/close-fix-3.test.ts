// Corrections of the findings of the third closing audit: which squares hold a Large combatant who is partly beyond an edge (836, 4289, R-327, R-342).
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { hasCond, moved } from '../../src/engine/query.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { TAG, type SizeCode } from '../../src/engine/types.ts';

const POTION = 'pot.t5.potion-of-levitation', W = 24, HALT = 'fx.closefix3.halt', ZONE = 'fx.closefix3.zone';
let n = 0;
beforeAll(async () => {
  await ready();
  C.addProg(`${HALT}#do`, HALT, [{ op: 'zone', at: 'self', shape: { aura: 2 }, name: 'Halt', until: 'roundEnd', rule: { name: 'Halt', on: [{ at: 'enters', who: 'any', inside: true, do: [{ op: 'halt', who: 'self' }] }] } }] as never);
  C.addRule(ZONE, ZONE, { name: 'Plate', on: [{ at: 'enters', who: 'any', if: "treads(self, 'enters')", do: [{ op: 'lose', to: 'self', roll: '1' }] }] } as never);
});
interface Lay { /** Heights, the same in every row. */ h: string; /** 's' stairs, 'I' Impassable, 'B' Blocking, 'p' a pit, 'w' shallow water, 'd' Difficult Terrain, 'h' a hazard that takes HP. */ k?: string; x: number; b?: number; c?: number; sz?: SizeCode; csz?: SizeCode; drunk?: boolean; halt?: number; burning?: boolean; /** Closed markers in the row of A. */ marks?: number[] }
const lay = (o: Lay): Table => {
  const id = `fx.closefix3.big${++n}`; C.addRule(id, id, { name: 'Big', mods: [{ q: 'size', v: (o.sz ?? 1) - 1 }] });
  const plain = { plain: [0, 0, 0, 0], ap: 0 };
  const t = table({ rows: Array.from({ length: W }, () => '.'.repeat(W)), who: { A: { ...plain, hp: 40, ap: 3, rec: { items: [{ e: POTION, n: 1 }] }, ...((o.sz ?? 1) > 1 ? { rules: [id] } : {}) }, B: { side: 1, ...plain }, Z: { side: 1, ...plain }, C: { side: 1, ...plain } } } as never);
  t.set((s) => {
    const m = { ...s.map, id: `fx.closefix3.${n}`, elev: s.map.elev.slice(), tags: s.map.tags.slice(), type: s.map.type.slice(), feat: s.map.feat.slice(), features: [...s.map.features] };
    for (let q = 0; q < m.w * m.h; q++) {
      m.elev[q] = Number(o.h[q % W] ?? 0); const k = o.k?.[q % W];
      if (k === 's') m.tags[q] |= TAG.stair; if (k === 'I') m.type[q] = 2; if (k === 'B') m.type[q] = 3; if (k === 'w') m.tags[q] |= TAG.shallow; if (k === 'd') m.tags[q] |= TAG.difficult;
      if (k === 'h') { m.tags[q] |= TAG.dangerous; m.feat[q] = m.features.length; }
      if (k === 'p') { m.type[q] = 2; m.tags[q] |= TAG.pit; m.elev[q] = -3; }
    }
    if (o.k?.includes('h')) m.features.push({ id: 'spikes', name: 'Spikes', type: 0, tags: TAG.dangerous, cells: [...m.feat.keys()].filter((q) => m.feat[q] === m.features.length), hazard: { name: 'Spikes', roll: '1', type: 'psychic' } } as never);
    s.map = m; s.terrKey = m.id;
    const at = (i: number, sq: number): void => { const u = s.units[i]; u.at = 'in'; u.sq = sq; u.z = m.elev[sq]; };
    s.units[t.id('A')].sz = o.sz ?? 1;
    at(t.id('A'), 3 * W + o.x); at(t.id('B'), o.b === undefined ? 20 * W : 3 * W + o.b); at(t.id('C'), o.c === undefined ? 23 * W : 3 * W + o.c); at(t.id('Z'), o.halt === undefined ? 22 * W : W + o.halt); moved(s);
  });
  if (o.halt !== undefined) t.run((g) => g.push('prog', { c: { self: t.id('Z'), own: t.id('Z'), by: t.id('Z'), tgt: -1, it: -1, ent: HALT, names: {} } as never, ps: [{ p: `${HALT}#do`, i: 0 }] }));
  if (o.drunk !== false) t.start('A').act('item:0');
  if (o.burning) t.run((g) => g.push('prog', { c: { self: t.id('A'), own: t.id('B'), by: t.id('B'), tgt: -1, it: -1, ent: 'fx.closefix3.fire', names: {} } as never, ps: [{ p: 'fx.closefix3.fire#do', i: 0 }] }));
  return t;
};
beforeAll(() => { C.addProg('fx.closefix3.fire#do', 'fx.closefix3.fire', [{ op: 'cond', to: 'self', c: 'burning' }] as never); });
const slide = (t: Table, d: number, dir = 2): Table => { t.ev = []; return t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d, by: t.id('B'), sid: -1, dir })); };
const is = (t: Table): unknown => { const u = t.u('A'); return { x: u.sq % W, z: u.z, hp: u.hp, falls: t.evs('fall').length, hits: t.evs('collision').length }; };
const flat = { hp: 40, falls: 0, hits: 0 };


const patch = (t: Table, x: number, p?: Record<string, unknown>): Table => { t.ev = []; if (p) t.set((s) => { s.patches = [...s.patches, { id: 9100 + s.patches.length, cells: [3 * W + x], ...p } as never]; s.terrKey = terrKeyOf(s); moved(s); }); return t.run((g) => g.push('ground', { cells: [3 * W + x] })); };
const L = 2 as SizeCode;

/** A plate (or any rule) on the ground of columns x, in the two rows of A. */
const plate = (t: Table, r: string, ...xs: number[]): Table => { t.set((s) => { s.zones.push({ id: 9000, r, own: t.id('B'), cells: xs.flatMap((x) => [3 * W + x, 4 * W + x]), sq: 3 * W + xs[0], until: { t: 'roundEnd', r: 9 } } as never); moved(s); }); return t; };
const END = 'fx.closefix3.end';
beforeAll(() => { C.addProg('fx.closefix3.trip#do', 'fx.closefix3.trip', [{ op: 'cond', to: 'self', c: 'prone' }] as never); C.addRule(END, END, { name: 'Hot floor', on: [{ at: 'actEnd', who: 'any', if: "treads(self, 'actEnd')", do: [{ op: 'lose', to: 'self', roll: '1' }] }] } as never); });

describe('close-fix-3, 836 and R-342: Large, with one half beyond an edge', () => {
  it('sets off a plate under the half that is on the ground, and none below the other', () => {
    expect(slide(plate(lay({ h: '333', x: 0, sz: L }), ZONE, 2), 1).u('A').hp).toBe(39);
    expect(slide(plate(lay({ h: '333', x: 1, sz: L }), ZONE, 3), 1).u('A').hp).toBe(40);
    // On the way, and not at its end.
    expect(slide(plate(lay({ h: '333', x: 1, sz: L }), ZONE, 3), 5).u('A').hp).toBe(40);
  });
  it('an area that hurts at the end of an activation does so on its own ground only', () => {
    const after = (x: number): number => { const t = slide(plate(lay({ h: '333', x: 1, sz: L }), END, x), 1); expect(is(t)).toEqual({ x: 2, z: 3, ...flat }); t.end(); return t.u('A').hp; };
    expect([after(2), after(3)]).toEqual([39, 40]);
  });
  it('836, 905: whoever is carried across a gap that is narrower than they are meets no hazard on its floor, and meets one on its rim', () => {
    const hp = (k: string): unknown => is(slide(lay({ h: '333033', k, x: 1, sz: L, drunk: false }), 3));
    expect([hp('...h'), hp('....h')]).toEqual([{ x: 4, z: 3, ...flat }, { x: 4, z: 3, ...flat, hp: 39 }]);
  });
  it('836, 915: ice below the half in the air makes nobody slide who becomes Prone, and ice under the other half does', () => {
    const at = (x: number): number => { const t = slide(lay({ h: '333', x: 1, sz: L }), 1); patch(t, x, { addTags: TAG.slippery }); t.run((g) => g.push('prog', { c: { self: t.id('A'), own: t.id('B'), by: t.id('B'), tgt: -1, it: -1, ent: 'fx.closefix3.trip', names: {} } as never, ps: [{ p: 'fx.closefix3.trip#do', i: 0 }] })); expect(hasCond(t.u('A'), 'prone')).toBe(true); return t.evs('forced').length; };
    expect([at(3), at(2)]).toEqual([0, 1]);
  });
  it('on stairs, both halves stand on the ground', () => {
    expect(slide(plate(lay({ h: '3332', k: '...s', x: 1, sz: L }), ZONE, 3), 1).u('A').hp).toBe(39);
  });
  it('beyond a pit, the first half on the far rim is on the ground again: water there puts out Burning', () => {
    // From column 1 to columns 5 and 6: the pit is 3 to 5, and the far rim begins at 6.
    const wet = (k: string): boolean => { const t = slide(lay({ h: '', k, x: 1, sz: L, burning: true }), 4); expect(is(t)).toEqual({ x: 5, z: 0, ...flat }); return !hasCond(t.u('A'), 'burning'); };
    expect([wet('...pppw'), wet('...ppp.w')]).toEqual([true, false]);
  });
});

describe('close-fix-3, 4289: the ground changes under whoever hovers, Large, held by the edge with one half', () => {
  const edge = (): Table => { const t = slide(lay({ h: '3331000', k: '...I', x: 1, sz: L }), 1); expect(is(t)).toEqual({ x: 2, z: 3, ...flat }); return t; };
  it('an obstacle that rises below the half in the air moves nobody before the end of the round, and then they are placed beside it, on the edge', () => {
    const t = slide(lay({ h: '3330000', x: 1, sz: L }), 1); patch(t, 3, { type: 2, elev: 2 }); expect(is(t)).toEqual({ x: 2, z: 3, ...flat });
    t.end().round(); expect(is(t)).toEqual({ x: 1, z: 3, ...flat });
  });
  it('the ground that holds them rises, and lifts them', () => {
    const t = edge(); patch(t, 2, { elev: 4 }); expect(is(t)).toEqual({ x: 2, z: 4, ...flat });
  });
  it('a wall that rises into the half in the air moves them aside, and not down', () => {
    const t = slide(lay({ h: '3330000', x: 1, sz: L }), 1); patch(t, 3, { type: 3, elev: 6 }); const a = is(t) as { x: number };
    expect(a).toEqual({ x: a.x, z: 3, ...flat }); expect(t.u('A').sq).not.toBe(3 * W + 2);
  });
  it('an obstacle that rises where they stand moves them aside (627)', () => {
    const t = slide(lay({ h: '3330000', x: 1, sz: L }), 1); patch(t, 2, { type: 2, elev: 4 }); expect(t.u('A').sq).not.toBe(3 * W + 2); expect(t.u('A').hp).toBe(40);
  });
});
