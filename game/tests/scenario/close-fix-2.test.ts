// 13012, 13052, 4289: which Ledge a Hero who hovers falls from (close-audit-2).
import { beforeAll, describe, expect, it } from 'vitest';
import { on } from '../../src/engine/space.ts';
import { load, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load('scn-undermarches-1'); });
describe('close-fix-2 scn.undermarches-2.chasm-fall (13012, 13052, 4289): after a failed Check under the Potion of Levitation', () => {
  /** A1 on a Crumbling Ledge, the Check failed, and then moved to this square by something. */
  const moved = (to: (t: Scene, k: number) => number | undefined): Scene => {
    for (let seed = 1; seed < 20; seed++) {
      const t = scene('scn.undermarches-2', { size: 2, seed, rec: { A1: { items: [{ e: 'pot.t5.potion-of-levitation', n: 1 }] as never } } }).clear(true) as Scene, fs = t.s.map.features;
      const k = fs.findIndex((x) => x.sem?.includes('crumbling-ledge') && x.cells.length > 1), q = k < 0 ? undefined : to(t, k);
      if (q === undefined) continue;
      t.set((s) => { for (const u of s.units) if (u.side !== 0) u.at = 'gone'; });
      t.put('A1', fs[k].cells[0]).start('A1').act('item:0'); t.dice([20, 1], [20, 1]); t.end(); t.dice(); t.free();
      expect(on(t.u('A1'))).toBe(true); t.put('A1', q); expect(t.u('A1').sq).toBe(q); t.round(); return t;
    }
    throw new Error('no such Ledge');
  };
  it('they fall from any square of that Ledge, and from no other Ledge, Crumbling or not', () => {
    expect(on(moved((t, k) => t.s.map.features[k].cells.at(-1)).u('A1'))).toBe(false);
    expect(on(moved((t, k) => t.s.map.features.find((x, i) => i !== k && x.sem?.includes('crumbling-ledge'))?.cells[0]).u('A1'))).toBe(true);
    expect(on(moved((t) => t.s.map.features.find((x) => x.sem?.includes('ledge') && !x.sem.includes('crumbling-ledge'))?.cells[0]).u('A1'))).toBe(true);
  });
});
