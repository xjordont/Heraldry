// "Down in a pit" has one meaning (`sunk` in src/engine/geom.ts), whether its floor is drawn 4" down or, as in the Chasm Crossing (13012), at the height of the rim. The numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { board, C, ready, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { emptyOcc, fallPlaces, gridOf, sunk } from '../../src/engine/geom.ts';
import { moved, touch } from '../../src/engine/query.ts';
import { TAG, type MapData, type Op, type RuleSpec, type SizeCode, type Unit } from '../../src/engine/types.ts';

const ID = 'fx.falls-1.', CHASM = 'fx.scn-undermarches-1.chasm#act.fall.do';
let n = 0;
type One = Record<string, unknown>;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 3, hp: 20, ...x });
const PIT = Array.from({ length: 7 }, () => 'ooooooo..');
/** A pit whose floor is drawn at this height. */
const put = (rows: string[], who: Record<string, One>, deep: number, more: One = {}): Table => table({ rows, who, ...more } as never).set((s) => {
  const m = { ...s.map, elev: s.map.elev.slice(), id: `${ID}${n++}` }; for (let c = 0; c < m.elev.length; c++) if (m.tags[c] & TAG.pit) m.elev[c] = deep; s.map = m; s.terrKey = m.id;
});
const seat = (t: Table, k: string, x: number, y: number, z: number, more: Partial<Unit> = {}): Table => t.set((s) => { Object.assign(s.units[t.id(k)], { at: 'in', sq: t.sq(x, y), z }, more); moved(s); });
const does = (t: Table, who: string, ops: Op[], tgt = who): Table => { const ent = `${ID}p${n++}`, u = t.id(who); C.addProg(`${ent}#do`, ent, ops); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent }), ps: [{ p: `${ent}#do`, i: 0 }] })); };
const at = (t: Table, who = 'A'): [number, number, number] => { const { sq, z } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0, z]; };
const off = (t: Table, x: number, y: number, who = 'A'): number => { const [a, b] = at(t, who); return Math.max(Math.abs(a - x), Math.abs(b - y)); };
const prone = (t: Table, who = 'A'): boolean => t.u(who).cond.some((c) => c.c === 'prone');
const hover = (): string => rule('Hover', { mods: [{ q: 'fly', v: 12 }, { q: 'custom', if: "e('k') == 'hover'" }] });

beforeAll(async () => { await ready(); });

describe('who is down in a pit (1321, R-337)', () => {
  const g = (deep: number, f: (m: MapData) => void = () => {}): ReturnType<typeof gridOf> => { const m = board(PIT); for (let c = 0; c < m.elev.length; c++) if (m.tags[c] & TAG.pit) m.elev[c] = deep; f(m); return gridOf(m); };
  const W = board(PIT).w, q = (x: number, y: number): number => y * W + x;
  it('whoever is on its floor, at whatever height that is drawn, and nobody above it or partly on the rim', () => {
    const is = (deep: number, x: number, sz: SizeCode, z: number): boolean => sunk(g(deep), q(x, 3), sz, z);
    expect([is(-4, 3, 1, -4), is(-4, 3, 2, -4), is(0, 3, 1, 0), is(0, 3, 2, 0)]).toEqual([true, true, true, true]);
    expect([is(-4, 3, 1, 0), is(0, 3, 1, 2), is(0, 6, 2, 0), is(-4, 6, 2, 0), is(0, 8, 1, 0)]).toEqual([false, false, false, false, false]);
  });
  it('whoever is under a wall that has risen on the floor is still down there, and nobody is in a pit that takes whoever falls into it (13052)', () => {
    const wall = g(0); wall.type[q(3, 3)] = 3; wall.tags[q(3, 3)] = 0; wall.map = { ...wall.map, tags: g(0).map.tags };
    expect(sunk(wall, q(3, 3), 1, 0)).toBe(true);
    const deep = g(0, (m) => { m.features = [{ id: 'chasm', name: 'Chasm', type: 2, tags: TAG.pit, cells: [], fall: CHASM } as never]; m.feat = m.feat.map((_, c) => (m.tags[c] & TAG.pit ? 0 : -1)); });
    expect(sunk(deep, q(3, 3), 1, 0)).toBe(false);
  });
});

for (const deep of [-4, 0]) describe(`on the floor of a pit that is drawn at height ${deep} (1321)`, () => {
  it('the Slide out of Magic Circle ends on the floor beside the circle, and not up on the ground (4603, 1371)', () => {
    const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }, deep); seat(seat(t, 'A', 2, 3, deep), 'B', 8, 0, 0);
    does(t, 'B', [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: {}, name: 'Magic Circle', until: 'roundEnd' } as unknown as Op]);
    t.set((s) => { s.zones[s.zones.length - 1].cells = [1, 2, 3].flatMap((x) => [2, 3, 4].map((y) => t.sq(x, y))); s.terrKey = `${ID}${n++}`; });
    // From the middle of a circle 3" wide every way out is 2".
    t.stop = true; does(t, 'B', [{ op: 'custom', fn: 'scroll3.slideOut' } as unknown as Op], 'A');
    const l = t.s.ask?.options.map((o) => o.sq!) ?? []; expect(l.length).toBeGreaterThan(1);
    expect(l.every((c) => t.s.map.tags[c] & TAG.pit)).toBe(true); expect(l).toContain(t.sq(0, 3)); expect(l).toContain(t.sq(4, 3));
  });
  it('whoever has no room any more in the space of a Monster is on the floor beside it (14126)', () => {
    const t = put(PIT, { A: hero(), B: { m: 'mon.dire-bear' } }, deep); seat(seat(t, 'B', 2, 2, deep), 'A', 3, 3, deep + 2);
    t.run((g) => g.push('roomFor', { u: t.id('B') }));
    const [x, y, z] = at(t); expect([!!(t.s.map.tags[t.u('A').sq] & TAG.pit), z, x >= 2 && x < 4 && y >= 2 && y < 4]).toEqual([true, deep, false]);
  });
  it('a rule that puts them in the nearest legal space leaves them there, and whoever was banished comes back to it', () => {
    const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }, deep); seat(seat(t, 'A', 3, 3, deep), 'B', 8, 0, 0);
    does(t, 'A', [{ op: 'place', who: 'self' } as unknown as Op]); expect(at(t)).toEqual([3, 3, deep]);
    t.set((s) => { const u = s.units[t.id('A')]; u.fromSq = u.sq; u.at = 'banished'; moved(s); });
    t.run((g) => g.push('back', { u: t.id('A') })); expect(at(t)).toEqual([3, 3, deep]);
  });
  it('a Push along the floor is no fall, and a Push over the rim is one (1377)', () => {
    const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }, deep); seat(seat(t, 'A', 3, 3, deep), 'B', 2, 3, deep);
    t.run((g) => g.push('forced', { u: t.id('A'), k: 'push', d: 2, by: -1, sid: -1, dir: 2 }));
    expect([at(t), t.evs('fall').length]).toEqual([[5, 3, deep], 0]);
    seat(t, 'A', 7, 3, 0); t.run((g) => g.push('forced', { u: t.id('A'), k: 'push', d: 1, by: -1, sid: -1, dir: 6 }));
    expect([at(t), t.evs('fall').map((e) => [e.from, e.to, e.n]), prone(t)]).toEqual([[6, 3, deep], [[0, deep, Math.max(0, -deep - 1)]], true]);
  });
  it('a flight above a pit that is stopped above somebody is not put on the floor by the Oil of Etherealness (4263)', () => {
    const oil = rule('Oil', { mods: [{ q: 'moveThrough', v: 'all' }, { q: 'custom', if: "e('k') == 'nearest'" }, { q: 'fly', v: 20 }] });
    const t = put(['.........', '.........', '...o.....', '.........', '.........'], { A: hero({ rules: [oil] }), B: hero({ side: 1, rules: [hover()] }) }, deep); seat(seat(t, 'A', 0, 2, 0), 'B', 3, 2, 0);
    does(t, 'B', [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: [{ op: 'cond', to: 'it', c: 'immobilized' }] }] }, name: 'Laid', until: 'roundEnd' } as unknown as Op]);
    t.set((s) => { s.zones[s.zones.length - 1].cells = [t.sq(3, 2)]; s.terrKey = `${ID}${n++}`; });
    t.run((g) => g.push('move', { u: t.id('A'), mode: 'fly', path: [1, 2, 3, 4, 5].map((x) => [t.sq(x, 2), 'f']), max: 60 }));
    expect([off(t, 3, 2), at(t)[2], t.evs('fall').length]).toEqual([1, 0, 0]);
  });
});

describe('the Chasm holds nobody (13052), although its floor is drawn at height 0', () => {
  const over = (who: Record<string, One>): Table => { const t = put(PIT, who, 0, { feature: { o: { name: 'Chasm', fall: CHASM } } }); return t; };
  it('a flier who teleports into the air above it falls (1325, 1355), and one who hovers does not', () => {
    for (const floats of [false, true]) {
      const t = over({ A: hero({ rules: [floats ? hover() : rule('Wings', { mods: [{ q: 'fly', v: 12 }] })], ap: 0 }), B: hero({ side: 1 }) }); seat(seat(t, 'A', 8, 3, 0), 'B', 8, 6, 0);
      t.run((g) => g.push('place', { u: t.id('A'), sq: t.sq(3, 3), by: t.id('A'), k: 'teleport' }));
      expect([floats, t.evs('fall').length, t.u('A').at === 'in']).toEqual([floats, floats ? 0 : 1, floats]);
    }
  });
  it('whoever hovers above it is in the air: a Push does not throw them in, and they fall when they cannot hover any more', () => {
    const id = hover(), t = over({ A: hero({ rules: [id], ap: 0 }), B: hero({ side: 1 }) }); seat(seat(t, 'A', 3, 3, 0), 'B', 8, 6, 0);
    t.run((g) => g.push('forced', { u: t.id('A'), k: 'push', d: 2, by: -1, sid: -1, dir: 2 }));
    expect([at(t), t.u('A').hp, t.evs('fall').length]).toEqual([[5, 3, 0], 20, 0]);
    t.set((s) => { const u = s.units[t.id('A')]; u.rules = u.rules.filter((r) => r.r !== id); touch(s); });
    t.run((g) => g.push('ground', { cells: [t.u('A').sq] }));
    expect([t.evs('fall').length, t.u('A').at === 'in']).toEqual([1, false]);
  });
  it('whoever is caught, and whom no Ledge can hold, lies Prone in the nearest legal space beside it (13054, R-338)', () => {
    for (const sz of [1, 2] as SizeCode[]) {
      const t = put(Array.from({ length: 8 }, () => '...oooooo...'), { A: hero({ rules: [rule('Limbs', { mods: [{ q: 'climb', v: 5 }] })], ap: 2 }), B: hero({ side: 1 }) }, 0, { feature: { o: { name: 'Chasm', sem: ['chasm'], fall: CHASM } } }); seat(seat(t, 'A', 3 - sz, 3, 0, { sz }), 'B', 11, 7, 0);
      t.say('yes', 'Spend 1 AP'); t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d: 3, by: -1, sid: -1, dir: 2 }));
      expect([sz, t.evs('fall').length, t.u('A').at, at(t), prone(t), t.u('A').hp, t.u('A').ap]).toEqual([sz, 1, 'in', [3 - sz, 3, 0], true, 20, 1]);
    }
  });
  it('whoever returns to life goes to the ground beside it, and not onto its floor', () => {
    const t = over({ A: hero(), B: hero({ side: 1 }) }); seat(seat(t, 'A', 5, 3, 0, { at: 'dead', hp: 0 }), 'B', 8, 0, 0);
    does(t, 'A', [{ op: 'raise', to: 'self', hp: '1', wounds: '1' } as unknown as Op]);
    expect([t.u('A').at, at(t)]).toEqual(['in', [7, 3, 0]]);
  });
});

describe('where a fall ends (1417, 1419, R-336)', () => {
  it('level ground counts for whoever is partly over ground at that height, and a pit of the wrong width is none', () => {
    const m = board(Array.from({ length: 6 }, () => '...o......')), g = gridOf(m), o = emptyOcc(m.w, m.h);
    for (const deep of [-4, 0]) { for (let c = 0; c < m.elev.length; c++) if (m.tags[c] & TAG.pit) m.elev[c] = deep; const f = fallPlaces(gridOf(m), o, 2 * m.w + 2, 2, 0); expect([f.dist, f.places.map((c) => c % m.w).every((x) => x === 1 || x === 4)]).toEqual([0, true]); }
    expect(g.n).toBe(m.w * m.h);
  });
  it('it is the nearest point no higher than the origin, level ground too, and never a higher one (R-336, owner)', () => {
    const wall = (row: string): string[] => [row.padEnd(24, '#'), ...Array.from({ length: 23 }, () => '#'.repeat(24))];
    const f = (row: string): number[] => { const m = board(wall(row)), o = emptyOcc(m.w, m.h); o.who[2] = 0; return fallPlaces(gridOf(m), o, 2, 1, 1).places; };
    expect([f('.1.2.'), f('11#.'.replace('#.', '.2')), f('#2.2')]).toEqual([[1], [1], []]);
  });
  // The ledge is 3" high, and D stands at its foot, between ground 1" high and ground at height 0.
  const edge = (): Table => { const t = put(['3331...', '333....', '3331...'].map((r) => r.padEnd(12, '.')), { A: hero({ plain: [30, 0, 0, 0] }), B: hero({ side: 1 }), D: hero({ side: 1 }) }, 0); seat(seat(seat(t, 'A', 1, 1, 3), 'B', 2, 1, 3), 'D', 3, 1, 0).start('A'); t.stop = true; return t; };
  it('whoever pushes is offered every one of the nearest points no higher than the origin (R-336, owner), with its depth, and the height of the chosen one counts (1417, 1419)', () => {
    const t = edge(); t.act('push', 'B'); const w = t.s.map.w, l = t.s.ask!.options.filter((o) => o.label.startsWith('East'));
    expect(l.map((o) => [o.sq! % w, (o.sq! / w) | 0, /, (\d+)" down/.exec(o.label)?.[1]])).toEqual([[3, 0, '2'], [2, 1, undefined], [4, 1, '3'], [3, 2, '2']]);
    for (const o of l) { const h = { 3: 1, 2: 3, 4: 0 }[o.sq! % w]!, loss = Math.max(0, 3 - h - 1);
      const v = edge(); v.act('push', 'B'); v.decide({ n: v.s.ask!.n, pick: [o.id] });
      expect([v.evs('fall').map((e) => [e.sq, e.from, e.to, e.n]), v.u('B').hp, prone(v, 'B')]).toEqual([[[o.sq, 3, h, loss]], 20 - loss, true]);
    }
  });
  it('a fall that a player controls, and that was not chosen with its way, asks the same (1417)', () => {
    const t = edge(); t.run((g) => g.push('fall', { u: t.id('B'), sq: t.sq(3, 1), z: 3, by: t.id('A') }));
    expect(t.s.ask!.options.map((o) => [o.sq, /, (\d+)" down/.exec(o.label)?.[1]])).toEqual([[t.sq(3, 0), '2'], [t.sq(2, 1), undefined], [t.sq(4, 1), '3'], [t.sq(3, 2), '2']]);
  });
  it('a fall that nobody controls draws from all of them (1417)', () => {
    const seen = new Set<number>(); for (let seed = 1; seed <= 40; seed++) { const t = edge(); for (let i = 0; i < seed; i++) t.run((g) => { g.rd(3, 'spare', ['a', 'b', 'c']); }); t.run((g) => g.push('fall', { u: t.id('B'), sq: t.sq(3, 1), z: 3, by: -1 })); const e = t.evs('fall')[0]; seen.add(e.sq as number); expect(e.n).toBe(e.sq === t.sq(4, 1) ? 2 : e.sq === t.sq(2, 1) ? 0 : 1); }
    expect([...seen].sort((a, b) => a - b)).toEqual([t3(0, 3), t3(1, 2), t3(1, 4), t3(2, 3)]);
  });
  const t3 = (y: number, x: number): number => y * edge().s.map.w + x;
  it('whoever still has a part of their space on ground at their height is held by it, and falls when the last of it goes (1415, R-339)', () => {
    const t = put(Array.from({ length: 6 }, () => '........'), { A: hero(), B: hero({ side: 1 }) }, 0); seat(seat(t, 'A', 2, 2, 3, { sz: 2 as SizeCode }), 'B', 7, 5, 0);
    const high = (l: [number, number][]): void => { t.set((s) => { const m = { ...s.map, elev: s.map.elev.map(() => 0), id: `${ID}${n++}` }; for (const [x, y] of l) m.elev[t.sq(x, y)] = 3; s.map = m; s.terrKey = m.id; moved(s); }); t.ev = []; t.run((g) => g.push('ground', { cells: [t.sq(2, 2), t.sq(3, 2), t.sq(2, 3), t.sq(3, 3)] })); };
    high([[2, 2], [3, 2], [2, 3]]); expect([at(t), t.evs('fall').length, prone(t)]).toEqual([[2, 2, 3], 0, false]);
    high([[2, 2]]); expect([at(t), t.evs('fall').length, prone(t)]).toEqual([[2, 2, 3], 0, false]);
    high([]); expect([at(t), t.evs('fall').map((e) => e.n), prone(t), t.u('A').hp]).toEqual([[2, 2, 0], [2], true, 18]);
  });
});
