// The third closing audit: the Crumbling Ledge under the Potion of Levitation (13012, 13052, 13054, 4289).
import { beforeAll, describe, expect, it } from 'vitest';
import { inPit } from '../../src/engine/geom.ts';
import { G2, on } from '../../src/engine/space.ts';
import { load, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load('scn-undermarches-1'); });
describe('close-audit-3 scn.undermarches-2.chasm-fall (13012, 13052, 4289)', () => {
  /** A1 on the first square of a Crumbling Ledge of two squares or more, with the potion if `drunk`, and the Check passed or failed. */
  const ends = (o: { drunk?: boolean; pass?: boolean }): { t: Scene; cells: number[]; bad: number } => {
    for (let seed = 1; seed < 20; seed++) {
      const t = scene('scn.undermarches-2', { size: 2, seed, rec: { A1: { items: [{ e: 'pot.t5.potion-of-levitation', n: 1 }] as never } } }).clear(true) as Scene, f = t.s.map.features.find((x) => x.sem?.includes('crumbling-ledge') && x.cells.length > 1);
      if (!f) continue;
      t.set((s) => { for (const u of s.units) if (u.side !== 0) u.at = 'gone'; });
      t.put('A1', f.cells[0]).start('A1'); if (o.drunk) t.act('item:0');
      const d = o.pass ? 20 : 1; t.dice([20, d], [20, d]); t.end(); t.dice(); t.free();
      return { t, cells: f.cells, bad: 0 };
    }
    throw new Error('no such Ledge');
  };
  it('falls at once without the potion, and not at all after a passed Check, with or without it', () => {
    expect(on(ends({}).t.u('A1'))).toBe(false);
    for (const drunk of [true, false]) { const { t } = ends({ drunk, pass: true }); t.round(); expect([drunk, on(t.u('A1'))]).toEqual([drunk, true]); }
  });
  it('falls once, and is Defeated with one Wound, when something has pushed them off the Ledge and back onto another square of it', () => {
    const { t, cells } = ends({ drunk: true }), w = t.s.map.w, was = t.u('A1').wounds, u = t.u('A1').sq;
    const off = [[0, -w], [2, 1], [4, w], [6, -1]].find(([, d]) => inPit(G2(t.s), u + d, 1) && !cells.includes(u + d))!;
    const go = (dir: number): void => { t.run((g) => g.push('forced', { u: t.id('A1'), k: 'slide', d: 1, by: -1, sid: -1, dir })); };
    go(off[0]); expect([on(t.u('A1')), t.u('A1').sq]).toEqual([true, u + off[1]]);
    go((off[0] + 4) & 7); expect(t.u('A1').sq).toBe(u);
    t.round(); expect([on(t.u('A1')), t.u('A1').wounds - was]).toEqual([false, 1]);
  });
});
