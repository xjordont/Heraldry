// What a critic of the 36 scenarios found: who wins when nobody has escaped (12015), and why the Groups of the Outpost wake.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Coin } from '../../src/scenarios/types.ts';
import type { Side } from '../../src/engine/types.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log } from '../../src/ui/log.ts';
import { load, ready, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load(); setDb(await ready()); });
const ALL = ['scn.pale-city-1', 'scn.pale-city-2', 'scn.ashlands-3', 'scn.sun-drowned-3'];
const board = (id: string): Scene => scene(id, { mode: 'pvpve', size: 2 }).clear(true) as Scene;
const give = (t: Scene, side: Side, n: number, kind: Coin['kind']): void => { t.set((s) => { (s.parties[side]!.coins as unknown[]).push({ n, why: 'x', kind, banked: false }); }); };
const last = (t: Scene): Scene => t.set((s) => { s.round = t.j.def.rounds; }).round() as Scene;

describe('nobody has escaped', () => {
  for (const id of ALL) {
    it(`${id} (12015): with nobody escaped, the most total Coin Value wins, whichever party has it`, () => {
      for (const [a, b, winner] of [[30, 6, 0], [6, 30, 1]]) {
        const t = board(id); give(t, 0, a, 'cv'); give(t, 1, b, 'cv'); last(t);
        expect(t.end_).toMatchObject({ winner, grade: 'win', coins: [a, b] });
      }
    });
    it(`${id} (12015): a party that escaped still beats a richer one that did not, even with a Hero left inside`, () => {
      const t = board(id); give(t, 0, 6, 'cv'); give(t, 1, 30, 'cv');
      t.set((s) => { s.units[t.id('A1')].at = 'escaped'; }); last(t);
      expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
    });
    it(`${id} (12015): nobody escaped and equal Coin Value goes to the printed Tiebreaker, and then it is a draw`, () => {
      const t = board(id); give(t, 0, 20, 'loot'); give(t, 1, 20, 'loot'); last(t);
      expect(t.end_).toMatchObject({ winner: -1, grade: 'draw' });
      if (id === 'scn.pale-city-1' || id === 'scn.ashlands-3') {
        // 12669, 13462: the most Monster CV.
        const u = board(id); give(u, 0, 20, 'loot'); give(u, 1, 20, 'cv'); last(u);
        expect(u.end_).toMatchObject({ winner: 1, grade: 'win' });
      }
    });
  }
  it('scn.pale-city-2 (12015): total Coin Value has every Coin in it, those of a Secondary Objective too, once nobody has escaped', () => {
    const t = board('scn.pale-city-2'); give(t, 0, 10, 'cv'); give(t, 1, 12, 'secondary' as Coin['kind']); last(t);
    expect(t.end_).toMatchObject({ winner: 1 });
  });
});

describe('the alarm of the Outpost', () => {
  it('scn.undermarches-4 (13216): the log says that the alarm woke them, and never the id of a rule', () => {
    const t = scene('scn.undermarches-4', { mode: 'pvpve', size: 2 }), n = t.ev.length;
    t.set((s) => { s.scen.alarm = 1; }).fire('monsterPhaseStart');
    const wakes = t.ev.slice(n).filter((e) => e.t === 'wake');
    expect(wakes.length).toBeGreaterThan(0);
    const l = new Log({ name: (e) => nameOf(e) }); for (const e of wakes) l.add(e, t.s);
    const text = l.lines.map((x) => x.text).join(' ');
    expect(text).not.toMatch(/scn\./);
    expect(text).toContain('because the **alarm** was raised.');
  });
});
