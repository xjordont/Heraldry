// Battles that once broke off: found by the long runs of the rival, and played here to the end by players who think fast.
import { describe, expect, it } from 'vitest';
import { begin } from '../../src/game/battle.ts';
import { picker } from '../../src/ai/random.ts';
import { step } from '../../src/engine/index.ts';
import type { State } from '../../src/engine/types.ts';
import { scripted } from '../../src/rival/scripted.ts';
import * as file from '../../src/scenarios/sec-undermarches.scn.ts';
import { invariants } from '../../tools/invariants.ts';
import { match } from '../../tools/duel.ts';
import { loadAll } from '../../tools/load.ts';

const { db } = await loadAll();
describe('battles that once broke off', () => {
  it('ground that changes while the objectives are placed does not swallow the next answer (pale-city-6)', () => {
    let s: State = begin(match(db, 'all', 4046)).state;
    const at = ['sq:627', 'sq:665'];
    for (let i = 0; !s.over && s.phase === 'setup' && i < 60; i++) {
      const q = s.ask!, want = q.point === 'setup' ? q.options.find((o) => at.includes(o.id)) : undefined;
      s = step(s, want ? { n: q.n, pick: [want.id] } : scripted(s, q, picker(i + 1))).state;
      expect(invariants(s)).toEqual([]);
    }
    expect(s.phase).not.toBe('setup');
    expect(s.units.filter((u) => u.kind === 'hero' && u.at === 'in')).toHaveLength(8);
  }, 60_000);
  it('a scroll used beside the Shadow-Bound Seal is looked up as a scroll', () => {
    const f = (file.default as unknown as { fns: Record<string, (c: unknown) => number> }).fns.umShadow;
    expect(f).toBeTypeOf('function');
    const s = begin(match(db, 'all', 2065)).state, u = s.units.find((x) => x.kind === 'hero')!;
    const of = (kind: string): number => f({ s, self: u.id, e: { kind } });
    expect(of('scr.divine.t1.scroll-of-divine-favour')).toBe(0);
  }, 60_000);
});
