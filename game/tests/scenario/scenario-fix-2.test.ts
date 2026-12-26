// What a critic of the 36 scenarios found: who wins where nobody, or only the poorer party, has escaped, and what counts as a reinforcement event.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Coin } from '../../src/scenarios/types.ts';
import type { Op, Side } from '../../src/engine/types.ts';
import { load, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load(); });
const board = (id: string, more = {}): Scene => scene(id, { mode: 'pvpve', size: 2, ...more }).clear(true) as Scene;
const give = (t: Scene, side: Side, n: number, kind: Coin['kind']): void => { t.set((s) => { (s.parties[side]!.coins as unknown[]).push({ n, why: 'x', kind, banked: false }); }); };
const flee = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const x of who) s.units[t.id(x)].at = 'escaped'; }) as Scene;
const last = (t: Scene): Scene => t.set((s) => { s.round = t.j.def.rounds; }).round() as Scene;

describe('who wins', () => {
  // Heirlooms or Cores or relics, Chests, and Monster CV.
  for (const [id, line] of [['scn.pale-city-3', 13599], ['scn.pale-city-4', 13659], ['scn.ashlands-1', 12538]] as const) {
    it(`${id} (${line}): a party that escaped beats a richer one that never left`, () => {
      const t = board(id); give(t, 0, 6, 'cv'); give(t, 1, 30, 'cv'); flee(t, 'A1'); last(t);
      expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
      const u = board(id); give(u, 0, 30, 'loot'); give(u, 1, 6, 'cv'); flee(u, 'B1'); last(u);
      expect(u.end_).toMatchObject({ winner: 1, grade: 'win' });
    });
    it(`${id} (${line}): once both have escaped, the Coins of a Secondary Objective do not count`, () => {
      const t = board(id); give(t, 0, 10, 'cv'); give(t, 1, 12, 'secondary'); flee(t, 'A1', 'B1'); last(t);
      expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
      // Each of the three kinds does.
      for (const kind of ['objective', 'loot', 'cv'] as const) { const u = board(id); give(u, 0, 10, 'cv'); give(u, 1, 12, kind); flee(u, 'A1', 'B1'); last(u); expect(u.end_, kind).toMatchObject({ winner: 1 }); }
    });
    it(`${id} (12015): with nobody escaped, the most total Coin Value wins, with every Coin in it`, () => {
      const t = board(id); give(t, 0, 10, 'cv'); give(t, 1, 12, 'secondary'); last(t);
      expect(t.end_).toMatchObject({ winner: 1, grade: 'win' });
      const u = board(id); give(u, 0, 30, 'cv'); give(u, 1, 12, 'cv'); last(u);
      expect(u.end_).toMatchObject({ winner: 0, grade: 'win' });
    });
  }
});

describe('a reinforcement event that can bring nobody', () => {
  const M = 'scn.pale-city-3', MAG = 'mon.pale-court-magistrate';
  const sent = (t: Scene): number => t.evs('reinforce').length, mags = (t: Scene): number => t.s.units.filter((u) => u.key === MAG).length;
  const crypt = (t: Scene): Scene => { const q = t.s.map.features.find((f) => f.id === 'gc')!.cells[0]; return t.put('A1', q).run((g) => { g.fire('teleported', { u: t.id('A1') }); }) as Scene; };
  const wolf = (key: string, more = {}): Op => ({ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 8, key, ...more }) as Op;
  for (const mode of ['pve', 'pvpve'] as const) it(`${M} (13579): the Magistrate arrives once, also in the log, and never again after their defeat (${mode})`, () => {
    const t = scene(M, { mode, size: 2 }).clear() as Scene, n = sent(t);
    crypt(t);
    expect([mags(t), sent(t) - n]).toEqual([1, 1]);
    crypt(t); crypt(t);
    t.set((s) => { for (const u of s.units) if (u.key === MAG) u.at = 'dead'; });
    crypt(t);
    expect([mags(t), sent(t) - n]).toEqual([1, 1]);
  });
  it('rule 14812: it is not one of the two of a Monster Phase, so that the next real one still resolves', () => {
    const t = crypt(scene(M, { mode: 'pve', size: 2 }).clear() as Scene);
    t.set((s) => { s.phase = 'monster'; delete s.scen.$sent; });
    crypt(t); crypt(t); crypt(t);
    expect(t.s.scen.$sent).toBeUndefined();
    const n = t.s.units.length;
    t.ops('A1', [wolf('a')]); t.ops('A1', [wolf('b')]); t.ops('A1', [wolf('c')]);
    // Two resolve, and the third of that phase fails.
    expect([t.s.units.length - n, (t.s.scen.$sent as unknown as { n: number }).n]).toEqual([2, 2]);
  });
  it('rule 10.6.8: nor is one whose Monsters already stand at their limit', () => {
    const t = scene(M, { mode: 'pve', size: 2 }).clear() as Scene;
    t.ops('A1', [wolf('a', { cap: 1 })]);
    const n = sent(t), k = t.s.units.length;
    t.ops('A1', [wolf('a', { cap: 1 })]);
    expect([sent(t) - n, t.s.units.length - k]).toEqual([0, 0]);
    // A place is free again, so the next event is a real one.
    t.set((s) => { s.units[k - 1].at = 'dead'; }).ops('A1', [wolf('a', { cap: 1 })]);
    expect([sent(t) - n, t.s.units.length - k]).toEqual([1, 1]);
  });
  it('jny.mire.19 (15452): nobody is asked to ignore it, and the Hidden Ferry is kept for the first real one', () => {
    const t = crypt(scene(M, { mode: 'pve', size: 2 }).clear() as Scene);
    t.set((s) => { s.scen.carried = { ferry: [{ side: 0, n: 1, ent: 'jny.mire.19' }] } as never; });
    crypt(t);
    expect(t.s.ask?.ent).not.toBe('jny.mire.19');
    expect(t.s.scen.$ferry).toBeUndefined();
    const n = t.s.units.length;
    t.say('yes').ops('A1', [wolf('a')]).free();
    expect([t.s.units.length - n, t.s.scen.$ferry]).toEqual([0, 1]);
  });
});
