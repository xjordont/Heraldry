import { beforeAll, describe, expect, it } from 'vitest';
import { TAG } from '../../src/engine/types.ts';
import { invariants, ready, table, type Who } from '../kit.ts';

beforeAll(async () => { await ready(); });
const who = (): Who => ({ plain: [0, 0, 0, 0], ap: 3 });

describe('a move that ends too early in the space of an ally (1321, 1465, 3427)', () => {
  // The arena found it: it went well only if the ally had been made after the mover.
  for (const [mover, ally, order] of [['A', 'B', 'before'], ['B', 'A', 'after']] as const) it(`${mover} slips in the space of ${ally}, who was made ${order === 'before' ? 'after' : 'before'} them, and is back on their last legal square`, () => {
    // The wall behind the ally stops the slide, so the slip ends in the ally's space.
    const t = table({ rows: ['####', '##.#', `#${mover}${ally}#`, '####'], who: { A: who(), B: who() } });
    t.set((s) => { s.patches.push({ id: 900, cells: [t.sq(2, 2)], addTags: TAG.slippery }); s.terrKey = 'slip'; });
    t.start(mover).dice([20, 2]);
    t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(2, 2), 'w'], [t.sq(2, 1), 'w']] } });
    expect([t.u(mover).sq, t.u(ally).sq]).toEqual([t.sq(1, 2), t.sq(2, 2)]);
    expect(t.u(mover).cond.map((c) => c.c)).toContain('prone');
    expect(invariants(t.s)).toEqual([]);
  });
});
