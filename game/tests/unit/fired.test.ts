import { beforeAll, describe, expect, it } from 'vitest';
import { battle, deal, listen, loadArena, THEMES, type Out } from '../../tools/arena.ts';
import { explained, judge, testNo } from '../../tools/fired.ts';
import type { Db } from '../../src/data/load.ts';

let db: Db;
beforeAll(async () => { const a = await loadArena(); expect(a.problems).toEqual([]); db = a.db; listen(); });
const run = (fired: string[], v?: 2): Out => ({ ...(v ? { v } : {}), seed: 1, ok: true, scenario: '', mode: '', lvl: 1, steps: 1, rounds: 1, ms: 0, fired, foes: [] });
const real = { id: 'sa.reach', reason: 'why', test: 'tests/unit/universal-2.test.ts#sa.reach (7756)' };

describe('what never fired', () => {
  it('every explanation in data/fired.json has a reason and names a test that exists', () => {
    expect(explained().flatMap((x) => testNo(x) ?? [])).toEqual([]);
    expect(explained().filter((x) => x.reason.length < 20)).toEqual([]);
  });
  it('an entry that neither fired nor is explained is found, and a part speaks for the whole but not for its neighbour', () => {
    const v = judge([run(['mon.a.bite', 'tal.b'], 2)], ['mon.a', 'mon.a.bite', 'mon.a.roar', 'tal.b', 'tal.bb', 'sa.reach'], [real]);
    expect(v.never).toEqual(['mon.a.roar', 'tal.bb']);
    expect([v.fired, v.explained, v.wrong]).toEqual([3, 1, []]);
  });
  it('an entry that was heard by the first listener alone is weak', () => {
    expect(judge([run(['tal.a', 'tal.b']), run(['tal.b'], 2)], ['tal.a', 'tal.b'], []).weak).toEqual(['tal.a']);
  });
  it('an explanation is refused if its test, its reason, or its entry does not exist, or if it comes twice', () => {
    const wrong = (x: Partial<typeof real>, more: (typeof real)[] = []): string[] => judge([], ['sa.reach'], [{ ...real, ...x }, ...more]).wrong;
    expect(wrong({})).toEqual([]);
    expect(wrong({ test: 'tests/unit/universal-2.test.ts#no such name' })).toHaveLength(1);
    expect(wrong({ test: 'tests/unit/no-such-file.test.ts#x' })).toHaveLength(1);
    expect(wrong({ reason: '' })).toHaveLength(1);
    expect(wrong({ id: 'sa.nothing' })).toHaveLength(1);
    expect(wrong({}, [real])).toHaveLength(1);
  });
});

describe('the arena', () => {
  it('a theme deals what it promises', () => {
    for (const [name, t] of Object.entries(THEMES)) deal(db, 7, name).heroes.flat().forEach((h, i) => {
      const e = t.each[i % 3], has = [...h.items.map((x) => x.e), ...h.talents, ...h.powers];
      for (const x of [...(e.items ?? []), ...(e.talents ?? []), ...(e.powers ?? [])]) expect(has, `${name} ${i}`).toContain(x);
    });
  });
  it('a battle made to order has the entries that were asked for', () => {
    const d = deal(db, 3, '', 'pow.psychic.mind-control,tal.druid.wild-shape.stag,mon.hydra.many-headed'), h = d.heroes.flat();
    expect([h.some((x) => x.powers.includes('pow.psychic.mind-control')), h.some((x) => x.talents.includes('tal.druid.wild-shape')), d.foes.flat().includes('mon.hydra')]).toEqual([true, true, true]);
  });
  it('one seed is one battle, and it ends sound', () => {
    const [a, b] = [battle(db, 22, false), battle(db, 22, false)];
    expect([a.ok, a.bad]).toEqual([true, undefined]);
    expect([b.print, b.fired]).toEqual([a.print, a.fired]);
  }, 60_000);
});
