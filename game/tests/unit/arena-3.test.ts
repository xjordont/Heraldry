// What the review of tests/unit/arena-2.test.ts found, and its neighbours: the floor of a pit as the nearest legal space, and falls that end at the height where they began. The numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { emptyOcc, fallPlaces, gridOf } from '../../src/engine/geom.ts';
import { moved } from '../../src/engine/query.ts';
import type { Op, PathStep, RuleSpec } from '../../src/engine/types.ts';
import { board } from '../kit.ts';

const ID = 'fx.arena-3.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 3, hp: 20, ...x });
const put = (rows: string[], who: Record<string, One>, more: One = {}): Table => table({ rows, who, ...more } as never);
const oil = (sp = 20): string => rule('Oil', { mods: [{ q: 'moveThrough', v: 'all' }, { q: 'custom', if: "e('k') == 'nearest'" }, { q: 'fly', v: sp }, { q: 'speed', v: 6 }] });
const wings = (): string => rule('Wings', { mods: [{ q: 'fly', v: 20 }] });
/** Puts somebody at a square, at a height: into a pit, for one. */
const seat = (t: Table, k: string, x: number, y: number, z: number): Table => t.set((s) => { const u = s.units[t.id(k)]; u.at = 'in'; u.sq = t.sq(x, y); u.z = z; moved(s); });
/** Whoever enters this square can go no farther. */
const lay = (t: Table, x: number, y: number, who = 'B'): Table => {
  const ent = `${ID}p${n++}`, u = t.id(who);
  C.addProg(`${ent}#do`, ent, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: [{ op: 'cond', to: 'it', c: 'immobilized' }] }] }, name: 'Laid', until: 'roundEnd' } as unknown as Op]);
  run(t, u, `${ent}#do`, ent);
  return t.set((s) => { s.zones[s.zones.length - 1].cells = [t.sq(x, y)]; s.terrKey = `arena3${n++}`; });
};
const run = (t: Table, u: number, p: string, ent: string): Table => t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent }), ps: [{ p, i: 0 }] }));
const does = (t: Table, who: string, ops: Op[]): Table => { const ent = `${ID}p${n++}`; C.addProg(`${ent}#do`, ent, ops); return run(t, t.id(who), `${ent}#do`, ent); };
const east = (x: number, to: number, y: number): [number, number][] => Array.from({ length: to - x }, (_, i) => [x + i + 1, y]);
/** The movement itself, whatever could be declared. */
const send = (t: Table, path: [number, number][], mode: 'walk' | 'fly' = 'walk'): Table => t.run((g) => g.push('move', { u: t.id('A'), mode, path: path.map(([x, y]): PathStep => [t.sq(x, y), mode === 'fly' ? 'f' : 'w']), max: 60 }));
const at = (t: Table, who = 'A'): [number, number, number] => { const { sq, z } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0, z]; };
const prone = (t: Table): boolean => t.u('A').cond.some((c) => c.c === 'prone');
/** From the rim it is 3" to the middle of this pit. */
const PIT = Array.from({ length: 7 }, () => 'ooooooo..');
/** One row of open squares, and walls everywhere else. */
const shut = (row: string): string[] => [row.padEnd(24, '#'), ...Array.from({ length: 23 }, () => '#'.repeat(24))];

beforeAll(async () => { await ready(); });

describe('the nearest legal space of somebody on the floor of a pit (1321, 4263)', () => {
  it('Oil of Etherealness: 1" away on that floor, and not up on the ground', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = put(PIT, { A: hero({ rules: [oil()] }), B: hero({ side: 1 }) }, { seed });
      seat(seat(t, 'A', 0, 3, -4), 'B', 3, 3, -4); lay(t, 3, 3);
      send(t, east(0, 5, 3));
      const [x, y, z] = at(t); expect([Math.abs(x - 3) + Math.abs(y - 3), z]).toEqual([1, -4]);
    }
  });
  it('a flight that comes from the ground above may be put down in the pit, which is as near (R-337)', () => {
    for (const mode of ['walk', 'fly'] as const) {
      const y = put(['.........', '.........', '..#oooo..', '.........', '.........'], { A: hero({ rules: [oil()] }), B: hero({ side: 1 }) });
      seat(seat(y, 'A', 0, 2, 0), 'B', 8, 4, 0); lay(y, 2, 2); y.stop = true;
      send(y, [[1, 2], [2, 2], [3, 1]], mode);
      expect(y.s.ask!.title).toContain('nearest legal space');
      expect([mode, y.s.ask!.options.map((o) => o.sq).sort((a, b) => a! - b!)]).toEqual([mode, [y.sq(2, 1), y.sq(1, 2), y.sq(3, 2), y.sq(2, 3)]]);
    }
  });
  it('a rule that puts them in the nearest legal space (op `place`) leaves them on the floor', () => {
    const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }); seat(seat(t, 'A', 3, 3, -4), 'B', 8, 0, 0);
    does(t, 'A', [{ op: 'place', who: 'self' } as unknown as Op]);
    expect(at(t)).toEqual([3, 3, -4]);
  });
  it('a wall that rises under them on the floor leaves them on the floor', () => {
    const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }); seat(seat(t, 'A', 3, 3, -4), 'B', 8, 0, 0);
    t.set((s) => { const m = s.map, q = t.sq(3, 3); s.map = { ...m, type: m.type.slice() }; s.map.type[q] = 3; s.map.id = 'arena3wall'; s.terrKey = 'arena3wall'; });
    t.run((g) => g.push('ground', { cells: [t.sq(3, 3)] }));
    const [x, y, z] = at(t); expect([Math.abs(x - 3) + Math.abs(y - 3), z]).toEqual([1, -4]);
  });
  it('whoever was banished from the floor comes back to it', () => {
    const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }); seat(seat(t, 'A', 3, 3, -4), 'B', 8, 0, 0);
    t.set((s) => { const u = s.units[t.id('A')]; u.fromSq = u.sq; u.at = 'banished'; moved(s); });
    t.run((g) => g.push('back', { u: t.id('A') }));
    expect(at(t)).toEqual([3, 3, -4]);
  });
  it('whoever died there and returns to life rises there', () => {
    const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }); seat(seat(t, 'A', 3, 3, -4), 'B', 8, 0, 0);
    t.set((s) => { const u = s.units[t.id('A')]; u.at = 'dead'; u.hp = 0; moved(s); });
    does(t, 'A', [{ op: 'raise', to: 'self', hp: '1', wounds: '1' } as unknown as Op]);
    expect([t.u('A').at, ...at(t)]).toEqual(['in', 3, 3, -4]);
  });
  it('whoever stood on a body on the floor drops to the floor beside it', () => {
    const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }); seat(seat(t, 'A', 3, 3, -2), 'B', 3, 3, -4);
    t.set((s) => { s.units[t.id('A')].x = { on: { u: t.id('B') } } as never; s.units[t.id('B')].x = { ridden: 1 } as never; moved(s); });
    t.run((g) => g.push('tumble', { u: t.id('B') }));
    const [x, y, z] = at(t); expect([Math.abs(x - 3) + Math.abs(y - 3), z]).toEqual([1, -4]);
  });
});

describe('a fall from no height (1325, 1417)', () => {
  it('beside somebody on level ground, the level squares are the nearest points, and not lower ground farther off, nor a hill', () => {
    const m = board(shut('..2....oo')), g = gridOf(m), o = emptyOcc(m.w, m.h);
    o.who[3] = 0;
    expect(fallPlaces(g, o, 3, 1, 0)).toEqual({ places: [4], z: 0, dist: 0, loss: 0 });
    // From higher up, only what is lower counts (1417).
    expect(fallPlaces(g, o, 3, 1, 1).places).toEqual([4]);
  });
  it('a flight that is stopped above somebody at height 0 lands on the level ground beside them, at its height', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const t = lay(put(['..2......', 'A.B......', '.........'], { A: hero({ rules: [wings()] }), B: hero() }, { seed }), 2, 1);
      send(t, east(0, 5, 1), 'fly');
      const [x, y, z] = at(t); seen.add([x, y].join());
      expect([Math.abs(x - 2) + Math.abs(y - 1), z, t.evs('fall').map((e) => [e.from, e.to, e.n])]).toEqual([1, 0, [[0, 0, 0]]]);
    }
    expect([...seen].sort()).toEqual(['1,1', '2,2', '3,1']);
  });
  it('with nothing at all below, they stand on the surface of the place that is chosen, and nobody falls upward', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 24; seed++) {
      // A pit of one square, with somebody on its floor, and rims of different heights.
      const t = put(shut('1o2'), { A: hero(), B: hero({ side: 1 }) }, { seed }); seat(seat(t, 'A', 1, 0, -2), 'B', 1, 0, -4);
      t.run((g) => g.push('fall', { u: t.id('A'), sq: t.sq(1, 0), z: -2, by: -1 }));
      const [x, , z] = at(t); seen.add(x);
      expect(z).toBe(x === 0 ? 1 : 2);
      for (const e of t.evs('fall') as unknown as { from: number; to: number; n: number }[]) { expect(e.from).toBeGreaterThanOrEqual(e.to); expect(e.n).toBe(0); }
      expect(prone(t)).toBe(true);
    }
    expect(seen.size).toBe(2);
  });
});
