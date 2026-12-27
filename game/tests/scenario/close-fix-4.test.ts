// The last small findings before the freeze: a seal beside whoever grew, the distance of a fall, and the Vultures in the panel.
import { beforeAll, describe, expect, it } from 'vitest';
import { attach } from '../../src/engine/unit.ts';
import { C } from '../kit.ts';
import { secondLine } from '../../src/game/ways.ts';
import { loadDb } from '../../src/data/load.ts';
import { besideObj } from '../../src/engine/space.ts';
import { load, scene } from './kit.ts';

beforeAll(async () => { await load('scn-pale-city-1', 'sec-ashlands', 'scn-ashlands-1'); C.addRule('test.grown', 'test', { name: 'Test Growth', mods: [{ q: 'size', v: 1 }] } as never); });
describe('scn.pale-city-1.looting-treasures (13454)', () => {
  it('D-950: a Hero who comes beside the Chest by growing sees no seal until they declare an attempt, which costs nothing', () => {
    let seen = 0;
    for (let seed = 1; seed < 9; seed++) for (const side of [0, 1, 2, 3]) {
      const t = scene('scn.pale-city-1', { size: 4, seed }).clear(), o = t.s.objs.find((x) => x.kind === 'chest' && x.secret === 2)!, w = t.s.map.w, q = o.sq + [-2, 2, -2 * w, 2 * w][side];
      if (q < 0 || q >= w * t.s.map.h) continue;
      t.put('A1', q).start('A1');
      if (t.obj(o.key).x?.shown) continue;
      t.run((g) => { attach(g, g.s.units[t.id('A1')], 'test.grown', t.id('A1'), undefined); });
      for (let i = 0; i < 3 && t.ask && t.ask.point !== 'act'; i++) t.answer(t.ask.options[0].id);
      const b = t.u('A1');
      if (b.sz < 2 || !besideObj(t.s, b, t.obj(o.key))) continue;
      seen++; expect(t.obj(o.key).x?.shown).toBeUndefined();
      const ap = t.u('A1').ap;
      t.act(t.way(o.key, 'loot'));
      expect([t.obj(o.key).x?.shown, t.u('A1').ap, t.no(t.way(o.key, 'unseal'))]).toEqual([1, ap, null]);
    }
    expect(seen).toBeGreaterThan(0);
  });
});
describe('sec.ashlands.vultures-prize (11378)', () => {
  it('the panel says what is left once the Vultures have descended', async () => {
    const db = await loadDb(), t = scene('scn.ashlands-1', { size: 2, sec: ['sec.ashlands.vultures-prize'] } as never), at = { mode: 'pve' as const, size: 2, apl: 1 };
    const say = (): string => secondLine(db, t.s, 'sec.ashlands.vultures-prize', at);
    expect(say()).not.toContain('have descended');
    t.set((s) => { s.scen.ashVultures = 1; });
    expect(say()).toContain('The Vultures have descended: the Healing Potion is gone.'); expect(say()).toContain('6 Coins');
  });
});
