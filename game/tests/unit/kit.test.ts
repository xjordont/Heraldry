// The kit itself, and the simplest things an engine must do.
import { beforeAll, describe, expect, it } from 'vitest';
import { broken, invariants, ready, table } from '../kit.ts';

beforeAll(async () => { await ready(); });
describe('kit', () => {
  it('loads every batch without a problem', () => { expect([...broken]).toEqual([]); });
  it('plays one melee attack', () => {
    const t = table({ rows: ['AW......'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }, W: { m: 'mon.dire-wolf' } } });
    const was = t.u('W').hp;
    t.start('A');
    expect(t.ask?.point).toBe('act');
    t.dice([10, 5]).act('attack:0', 'W');
    expect(t.left).toBe(0);
    expect(t.u('W').hp).toBe(was - 5 - 3 + t.u('W').av);
    expect(t.u('A').ap).toBe(2);
    t.free().shift(0, 1).act('wait').end();
    expect(t.ask?.title).toBe('idle');
    expect(invariants(t.s)).toEqual([]);
  });
});
