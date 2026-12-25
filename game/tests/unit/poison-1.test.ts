import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, type Table } from '../kit.ts';

beforeAll(async () => { await ready('poison-1'); });
/** A strikes B, a bare Hero, with a coated Longsword (1d10, +3 STR). */
const duel = (poison: string, b: Record<string, unknown> = {}): Table => {
  const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: poison, q: 2 }] } }, B: { plain: [0, 0, 0, 0], side: 1, ...b } } });
  return t.start('A').act('item:1', { o: [0] });
};
describe('poison delivery (4316, 4324)', () => {
  it('joins the damage once at least 1 is left after mitigation, and is used up', () => {
    const t = duel('psn.t1.basic-venom');
    expect(t.u('A').ap).toBe(2);
    expect(t.u('A').items[1].q).toBe(1);
    t.dice([10, 5, 'Longsword'], [4, 3, 'Basic Venom']).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20 - 8 - 3);
    expect(t.evs('damage')).toHaveLength(1);
    t.dice([10, 5], [10, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
  });
  it('stays on the weapon when the attack deals nothing', () => {
    const t = duel('psn.t1.basic-venom', { av: 30 });
    t.dice([10, 5]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20);
    expect(t.u('A').weapons[0].coat).toBeTruthy();
  });
  it('expires at the end of the round', () => {
    const t = duel('psn.t1.basic-venom').end().round();
    expect(t.u('A').weapons[0].coat ?? null).toBe(null);
  });
  it('is ignored whole by a target Immune to poison, but it is used up', () => {
    const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t1.nerve-oil', q: 1 }] } }, B: { m: 'mon.undead-warrior' } } });
    const hp = t.u('B').hp;
    t.start('A').act('item:1', { o: [0] }).dice([10, 2], [4, 4]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(hp - 5 + t.u('B').av);
    expect(t.u('B').rules.filter((r) => r.r.startsWith('psn.'))).toEqual([]);
    expect(t.u('A').weapons[0].coat ?? null).toBe(null);
  });
});
