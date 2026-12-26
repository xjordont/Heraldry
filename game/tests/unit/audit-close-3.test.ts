// The tests that fail are red on purpose: each shows a finding.
// The third closing audit: whoever hovers (4289, 836, 1413 to 1419, R-339, R-342), worked out from the text before the code was read.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { hasCond, moved } from '../../src/engine/query.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { TAG, type SizeCode } from '../../src/engine/types.ts';

const POTION = 'pot.t5.potion-of-levitation', W = 24, HALT = 'fx.close3.halt', ZONE = 'fx.close3.zone';
let n = 0;
beforeAll(async () => {
  await ready();
  C.addProg(`${HALT}#do`, HALT, [{ op: 'zone', at: 'self', shape: { aura: 2 }, name: 'Halt', until: 'roundEnd', rule: { name: 'Halt', on: [{ at: 'enters', who: 'any', inside: true, do: [{ op: 'halt', who: 'self' }] }] } }] as never);
  C.addRule(ZONE, ZONE, { name: 'Plate', on: [{ at: 'enters', who: 'any', if: "treads(self, 'enters')", do: [{ op: 'lose', to: 'self', roll: '1' }] }] } as never);
});
interface Lay { /** Heights, the same in every row. */ h: string; /** 's' stairs, 'I' Impassable, 'B' Blocking, 'p' a pit, 'w' shallow water, 'd' Difficult Terrain, 'h' a hazard that takes HP. */ k?: string; x: number; b?: number; c?: number; sz?: SizeCode; csz?: SizeCode; drunk?: boolean; halt?: number; burning?: boolean; /** Closed markers in the row of A. */ marks?: number[] }
const lay = (o: Lay): Table => {
  const id = `fx.close3.big${++n}`; C.addRule(id, id, { name: 'Big', mods: [{ q: 'size', v: (o.sz ?? 1) - 1 }] });
  const plain = { plain: [0, 0, 0, 0], ap: 0 };
  const t = table({ rows: Array.from({ length: W }, () => '.'.repeat(W)), who: { A: { ...plain, hp: 40, ap: 3, rec: { items: [{ e: POTION, n: 1 }] }, ...((o.sz ?? 1) > 1 ? { rules: [id] } : {}) }, B: { side: 1, ...plain }, Z: { side: 1, ...plain }, C: { side: 1, ...plain } } } as never);
  t.set((s) => {
    const m = { ...s.map, id: `fx.close3.${n}`, elev: s.map.elev.slice(), tags: s.map.tags.slice(), type: s.map.type.slice(), feat: s.map.feat.slice(), features: [...s.map.features] };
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
  if (o.burning) t.run((g) => g.push('prog', { c: { self: t.id('A'), own: t.id('B'), by: t.id('B'), tgt: -1, it: -1, ent: 'fx.close3.fire', names: {} } as never, ps: [{ p: 'fx.close3.fire#do', i: 0 }] }));
  return t;
};
beforeAll(() => { C.addProg('fx.close3.fire#do', 'fx.close3.fire', [{ op: 'cond', to: 'self', c: 'burning' }] as never); });
const slide = (t: Table, d: number, dir = 2): Table => { t.ev = []; return t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d, by: t.id('B'), sid: -1, dir })); };
const is = (t: Table): unknown => { const u = t.u('A'); return { x: u.sq % W, z: u.z, hp: u.hp, falls: t.evs('fall').length, hits: t.evs('collision').length }; };
const flat = { hp: 40, falls: 0, hits: 0 };


const patch = (t: Table, x: number, p?: Record<string, unknown>): Table => { t.ev = []; if (p) t.set((s) => { s.patches = [...s.patches, { id: 9100 + s.patches.length, cells: [3 * W + x], ...p } as never]; s.terrKey = terrKeyOf(s); moved(s); }); return t.run((g) => g.push('ground', { cells: [3 * W + x] })); };
const L = 2 as SizeCode;

describe('close-audit-3, 4289 and R-342: Large, with one half beyond the edge', () => {
  // 836: a combatant occupies the features of their squares "at their elevation". The ground 3" below their half in the air is not.
  it('836: a hazard on the ground below the half in the air does not harm them, where the way ends and where it passes', () => {
    expect(is(slide(lay({ h: '333', k: '...h', x: 1, sz: L }), 1))).toEqual({ x: 2, z: 3, ...flat });
    expect(is(slide(lay({ h: '333', k: '...h', x: 1, sz: L }), 4))).toEqual({ x: 5, z: 3, ...flat });
  });
  it('836, 1874: water below the half in the air does not put out Burning', () => {
    const t = lay({ h: '333', k: '...w', x: 1, sz: L, burning: true }); slide(t, 1); expect(hasCond(t.u('A'), 'burning')).toBe(true);
  });
  it('836, 1874: and water on the ground that holds the other half does', () => {
    const t = lay({ h: '333', k: '..w', x: 0, sz: L, burning: true }); slide(t, 1); expect(hasCond(t.u('A'), 'burning')).toBe(false);
  });
  it('R-327: nor do they set foot on a plate there', () => {
    const t = lay({ h: '333', x: 1, sz: L });
    t.set((s) => { s.zones.push({ id: 9000, r: ZONE, own: t.id('B'), cells: [3 * W + 3, 4 * W + 3], sq: 3 * W + 3, until: { t: 'roundEnd', r: 9 } } as never); moved(s); });
    expect(is(slide(t, 1))).toEqual({ x: 2, z: 3, ...flat });
  });
  it('stays above a low obstacle beneath that half, also when the ground there changes before the end of the round', () => {
    const t = slide(lay({ h: '3331000', k: '...I', x: 1, sz: L }), 1); expect(is(t)).toEqual({ x: 2, z: 3, ...flat });
    patch(t, 3, { addTags: TAG.slippery }); expect(is(t)).toEqual({ x: 2, z: 3, ...flat });
  });
});

describe('close-audit-3, 4.4.10: an obstacle rises where somebody stands', () => {
  it('on raised ground, of the map or of an effect, they are placed beside it, and do not fall', () => {
    for (const [h, up, o] of [['222222222222', 0, {}], ['222222222222', 0, { elev: 4 }], ['', 2, {}]] as [string, number, object][]) {
      const t = lay({ h, x: 5, drunk: false });
      if (up) { t.set((s) => { s.patches = [{ id: 9000, cells: Array.from({ length: 12 * W }, (_, i) => i), type: 0, elev: up } as never]; s.terrKey = terrKeyOf(s); moved(s); }); t.run((g) => g.push('ground', {})); expect(t.u('A').z).toBe(up); }
      patch(t, 5, { type: 2, ...o }); expect([h, o, t.evs('fall').length, t.u('A').hp, t.u('A').z]).toEqual([h, o, 0, 40, 2]);
    }
  });
});

describe('close-audit-3, 4289: any way over any ground', () => {
  it('nobody who hovers falls, is set down, or loses HP before the end of the round, and then they lose what the height asks', () => {
    let x = 7; const r = (m: number): number => (x = (x * 48271) % 2147483647) % m, bad: unknown[] = []; let fell = 0;
    for (let i = 0; i < 400; i++) {
      const edge = 2 + r(3), top = 2 + r(3), h = Array.from({ length: 16 }, (_, c) => (c < edge ? top : r(5) ? r(top) : top)).join(''), k = Array.from({ length: 16 }, (_, c) => (c < edge ? '.' : '....IpphBd'[r(10)].replace('h', '.'))).join('');
      const t = lay({ h, k, x: 0, ...(r(3) ? {} : { halt: 3 + r(8) }) }); slide(t, 2 + r(9));
      const a = t.u('A'), at = [a.sq, a.z, a.hp], z = a.z, high = h[a.sq % W] !== undefined && (k[a.sq % W] === 'p' || Number(h[a.sq % W]) < z), note = { h, k, at: a.sq % W, z };
      if (t.evs('fall').length || a.hp !== 40 || z !== top) bad.push({ ...note, why: 'before', hp: a.hp });
      for (const s of [a.sq]) t.run((g) => g.push('ground', { cells: [s] }));
      if (JSON.stringify([t.u('A').sq, t.u('A').z, t.u('A').hp]) !== JSON.stringify(at)) bad.push({ ...note, why: 'poked' });
      t.ev = []; t.end().round(); const b = t.u('A'), d = z - b.z;
      if (high) fell++;
      if (t.evs('fall').length !== (high ? 1 : 0) || b.hp !== 40 - Math.max(0, d - 1) || (high && !hasCond(b, 'prone')) || d < 0) bad.push({ ...note, why: 'after', hp: b.hp, to: [b.sq % W, b.z], falls: t.evs('fall').length });
    }
    expect(bad.slice(0, 5)).toEqual([]); expect(fell).toBeGreaterThan(100);
  });
});
