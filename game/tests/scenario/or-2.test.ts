// The owner's settled rulings on the core rules in the adventures: docs/owner/open-rulings.md, section 7.
import { beforeAll, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load('scn-ashlands-1', 'sec-ashlands'); });

const live = (t: Scene): number => t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in').length;
it('R-207, as RC532 has it (1505): a Move, a Shift, or forced movement "moves within" a distance, and a teleport does not', () => {
  // RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count."
  const go = (how: 'shift' | 'push' | 'teleport'): number => {
    const t = scene('scn.ashlands-1', { size: 2, lvl: 1, sec: 'sec.ashlands.restless-grave-spirit', rec: { A1: { items: [] }, A2: { items: [] } } }).clear(true), q = t.obj('grave').sq, to = q % t.s.map.w > t.s.map.w / 2 ? q - 2 : q + 2;
    if (how === 'shift') t.stepIn('A1', to);
    else if (how === 'teleport') t.run((g) => { g.push('place', { u: t.id('A1'), sq: to, k: 'teleport' } as never); });
    else { t.stepIn('A1', to > q ? q + 4 : q - 4).ops('', [{ op: 'push', to: '$x', d: 1, dir: to > q ? 7 : 3 } as never], { x: t.id('A1') }); expect(t.gap(t.u('A1').sq, q)).toBe(3); }
    return live(t);
  };
  expect([go('shift'), go('push'), go('teleport')]).toEqual([1, 1, 0]);
});
