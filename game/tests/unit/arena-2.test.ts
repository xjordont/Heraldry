// Movements that have to stop in the middle of something solid, or in somebody else's space. The numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { cells, on } from '../../src/engine/space.ts';
import { canPlace, grid } from '../../src/engine/geom.ts';
import { occBut } from '../../src/engine/space.ts';
import type { Op, PathStep, RuleSpec } from '../../src/engine/types.ts';

const ID = 'fx.arena-2.', OIL = 'pot.t4.oil-of-etherealness', LEV = 'pot.t5.potion-of-levitation';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 3, hp: 20, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const STUCK: Op[] = [{ op: 'cond', to: 'it', c: 'immobilized' }];
/** Something happens to whoever enters these squares. */
const lay = (t: Table, at: [number, number][], ops: Op[] = STUCK): Table => {
  const ent = `${ID}p${n++}`, u = t.id('A');
  C.addProg(`${ent}#do`, ent, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: ops }] }, name: 'Laid', until: 'roundEnd' } as Op]);
  t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
  return t.set((s) => { s.zones[s.zones.length - 1].cells = at.map(([x, y]) => t.sq(x, y)); s.terrKey = `arena2${n++}`; });
};
const wings = (mods: RuleSpec['mods'] = []): string => rule('Wings', { mods: [{ q: 'fly', v: 10 }, ...mods!] });
const fast = (): string => rule('Fast', { mods: [{ q: 'speed', v: 6 }] });
const east = (from: number, to: number, y: number): [number, number][] => Array.from({ length: to - from }, (_, i) => [from + i + 1, y]);
const go = (t: Table, path: [number, number][], mode: 'walk' | 'fly' = 'walk'): Table => t.decide({ n: t.s.ask!.n, act: { k: 'move', mode, path: path.map(([x, y]): PathStep => [t.sq(x, y), mode === 'fly' ? 'f' : 'w']) } } as never);
const at = (t: Table, who = 'A'): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
const prone = (t: Table): boolean => t.u('A').cond.some((c) => c.c === 'prone');
const legalNow = (t: Table): boolean => t.s.units.filter(on).every((u) => cells(t.s, u).length > 0 && canPlace(grid(t.s), occBut(t.s, u.id), u.sq, u.sz, u.id, true));
const WALL = Array.from({ length: 4 }, (_, y) => `${y === 1 ? 'A' : '.'}.###....`);

beforeAll(async () => { await ready(); });

describe('Oil of Etherealness (4263)', () => {
  for (const mode of ['walk', 'fly'] as const) {
    it(`${mode}: stopped in the last square of a wall, they are placed beyond it, and nobody falls`, () => {
      const t = lay(put(WALL, { A: hero({ rec: { items: [{ e: OIL, n: 1 }] }, rules: [wings(), fast()] }) }), [[4, 1]]).start('A').act('item:0');
      go(t, east(0, 6, 1), mode);
      // Three squares are 1" away or more: the one straight ahead is the nearest.
      expect(at(t)).toEqual([5, 1]); expect(prone(t)).toBe(false); expect([t.u('A').hp, t.u('A').z]).toEqual([20, 0]);
    });
    it(`${mode}: stopped in the first square of the wall, they are back on the near side`, () => {
      const t = lay(put(WALL, { A: hero({ rec: { items: [{ e: OIL, n: 1 }] }, rules: [wings(), fast()] }) }), [[2, 1]]).start('A').act('item:0');
      go(t, east(0, 6, 1), mode);
      expect(at(t)).toEqual([1, 1]); expect(prone(t)).toBe(false);
    });
    it(`${mode}: halfway, whoever drank it chooses between two spaces that are equally near`, () => {
      const t = lay(put(WALL, { A: hero({ rec: { items: [{ e: OIL, n: 1 }] }, rules: [wings(), fast()] }) }), [[3, 1]]).start('A').act('item:0');
      t.say(String(t.sq(5, 1)));
      go(t, east(0, 6, 1), mode);
      expect(t.asked.find((q) => q.title.includes('nearest legal space'))!.options.map((c) => c.sq)).toEqual([t.sq(1, 1), t.sq(5, 1)]);
      expect(at(t)).toEqual([5, 1]); expect(prone(t)).toBe(false);
    });
    it(`${mode}: stopped in the space of an enemy, nearer to the far side than to the last legal position`, () => {
      const t = lay(put(['.######.', 'A##B....', '.######.'], { B: hero({ side: 1 }), A: hero({ rec: { items: [{ e: OIL, n: 1 }] }, rules: [wings(), fast()] }) }), [[3, 1]]).start('A').act('item:0');
      go(t, east(0, 5, 1), mode);
      expect(at(t)).toEqual([4, 1]); expect(prone(t)).toBe(false); expect(at(t, 'B')).toEqual([3, 1]);
    });
  }
  it('the place where they are put is entered: what lies there happens to them', () => {
    const t = lay(lay(put(WALL, { A: hero({ rec: { items: [{ e: OIL, n: 1 }] }, rules: [fast()] }) }), [[4, 1]]), [[5, 1]], [{ op: 'lose', to: 'it', roll: '3' } as Op]).start('A').act('item:0');
    go(t, east(0, 5, 1));
    expect([at(t), t.u('A').hp]).toEqual([[5, 1], 17]);
  });
  it('a flight that ends above a chasm is still a fall (1325)', () => {
    const t = lay(put(['.....', 'A.o..', '.....'], { A: hero({ rec: { items: [{ e: OIL, n: 1 }] }, rules: [wings()] }) }), [[2, 1]]).start('A').act('item:0');
    go(t, east(0, 4, 1), 'fly');
    expect(prone(t)).toBe(true);
  });
});

describe('Incorporeal, which has no such sentence (7745, 1465)', () => {
  for (const mode of ['walk', 'fly'] as const)
    it(`${mode}: back at the last legal position, and nobody falls inside a wall`, () => {
      const t = lay(put(WALL, { A: hero({ rules: ['sa.incorporeal', wings(), fast()] }) }), [[4, 1]]).start('A');
      go(t, east(0, 6, 1), mode);
      expect(at(t)).toEqual([1, 1]); expect(prone(t)).toBe(false);
    });
});

describe('whoever may end in the air (4289, 1321)', () => {
  const HOVER = { q: 'custom', if: "e('k') == 'hover'" } as const;
  it('does not stay above an enemy when they are stopped there', () => {
    const t = lay(put(['......', 'A..B..', '......'], { B: hero({ side: 1 }), A: hero({ rec: { items: [{ e: LEV, n: 1 }] } }) }), [[3, 1]]).start('A').act('item:0');
    go(t, east(0, 5, 1), 'fly');
    expect(at(t)).toEqual([2, 1]); expect(prone(t)).toBe(false); expect(legalNow(t)).toBe(true);
  });
  it('does not stay inside a wall', () => {
    const t = lay(put(WALL, { A: hero({ rules: ['sa.incorporeal', wings([HOVER])] }) }), [[4, 1]]).start('A');
    go(t, east(0, 6, 1), 'fly');
    expect(at(t)).toEqual([1, 1]); expect(legalNow(t)).toBe(true);
  });
  it('with the Oil they come out on the nearer side', () => {
    const t = lay(put(WALL, { A: hero({ rec: { items: [{ e: OIL, n: 1 }] }, rules: [wings([HOVER])] }) }), [[4, 1]]).start('A').act('item:0');
    go(t, east(0, 6, 1), 'fly');
    expect(at(t)).toEqual([5, 1]); expect(legalNow(t)).toBe(true);
  });
  it('may not stop above a chasm, which is Impassable Terrain (937, R-255): they are back at the last legal position', () => {
    const t = lay(put(['.....', 'A.o..', '.....'], { A: hero({ rules: [wings([HOVER])] }) }), [[2, 1]]).start('A');
    go(t, east(0, 4, 1), 'fly');
    expect([at(t), t.u('A').z, prone(t)]).toEqual([[1, 1], 0, false]);
  });
});
