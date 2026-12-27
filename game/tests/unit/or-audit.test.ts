// What an audit of the owner's rulings found, worked out from the owner's own sentences (docs/owner/open-rulings.md).
import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('class-3', 'class-5', 'scroll-1', 'scroll-3', 'ancestries', 'psychic-1', 'arcane-1', 'divine-1'); });

const BOLT = 'scr.divine.t1.scroll-of-guiding-bolt', bag = (l: string[]) => l.map((e) => ({ e, q: 1 }));
/** B's loss from Guiding Bolt with these d6, read by a Hero with these rules. */
const read = (rules: string[], rolls: [number, number][] = [[6, 1], [6, 1]]): number => {
  const a: Who = { plain: [3, 3, 0, 2], rules, rec: { items: bag([BOLT]) } }, t: Table = table({ rows: ['A.B'], who: { A: a, B: { plain: [3, 3, 0, 0], side: 1, hp: 40 } } }).start('A');
  t.dice([20, 15], [20, 15], ...rolls).act('item:0', 'B').free();
  return 40 - t.u('B').hp;
};

describe('"A rule about the damage or effect of a Power does apply to a scroll\'s effect" (D-301, D-433, D-486, D-551)', () => {
  it('tal.cleric.wrath-of-faith (2951): the holy damage of a scroll brings the 2 more, once', () => {
    const plain = read([]);
    expect(plain).toBe(2);
    expect(read(['tal.cleric.wrath-of-faith'])).toBe(plain + 2);
  });
});
