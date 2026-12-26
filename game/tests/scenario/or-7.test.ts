// The owner's open rulings that show in scenarios (docs/owner/open-rulings.md, section 10).
import { beforeAll, describe, expect, it } from 'vitest';
import { NOISE } from '../../src/engine/flow.ts';
import { ready, table } from '../kit.ts';

beforeAll(async () => { await ready('monsters-basic', 'scn-greenmark-2'); });

describe('Resting Groups', () => {
  it('D-869: Command Raiders lets a Resting Bandit make the free attack, and does not wake their Group', () => {
    const t = table({ rows: ['C..B', '...A'], who: { C: { m: 'mon.toll-captain' }, B: { m: 'mon.bandit', group: 2, asleep: true }, A: { plain: [0, 0, 0, 0], hp: 60 } } }).free().start('C');
    expect(t.evs('attack').filter((e) => e.u === t.id('B'))).toHaveLength(1);
    expect(t.s.groups[1].awake).toBe(false);
  });
  it('D-628: a noise from terrain that nobody made wakes a Group within 6", and none farther off', () => {
    const go = (x: number): boolean => { const t = table({ rows: ['B...........', '...........A'], who: { B: { m: 'mon.bandit', group: 1, asleep: true }, A: { plain: [0, 0, 0, 0], hp: 60 } } }); t.run((g) => { NOISE.heard(g, [t.sq(x, 0)], -1); }); return t.s.groups[0].awake; };
    expect([go(6), go(8)]).toEqual([true, false]);
  });
});
