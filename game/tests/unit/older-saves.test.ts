// Battles that an older version kept: their log is told again only when it is the log of the battle that was played.
import { beforeAll, expect, it, vi } from 'vitest';
import { newBattle, reopen, type Saved } from '../../src/game/battle.ts';
import { makePlan } from '../../src/game/plan.ts';
import { decode, encode } from '../../src/save/codec.ts';
import { ready } from '../kit.ts';
import type { Db } from '../../src/data/load.ts';

let db: Db;
beforeAll(async () => { db = await ready(); });
const kept = (seed: number, sec: string[]): Saved => {
  const b = newBattle(makePlan(db, { scenario: 'scn.pale-city-2', mode: 'pve', size: 1, seed, variants: ['auto-setup', ...sec.map((x) => `sec:${x}`)] }), { db, id: 'x' });
  return decode(encode(b.saved())) as Saved;
};
it('a battle of this version is opened with its log, and one that went otherwise under older rules with an empty one', () => {
  const x = kept(5, ['none']);
  expect((reopen(x, { db, id: 'x' }).history as unknown[]).length).toBeGreaterThan(0);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  x.state.units[0].hp--;
  const b = reopen(x, { db, id: 'x' });
  expect(b.history).toEqual([]); expect(b.state.units[0].hp).toBe(x.state.units[0].hp); expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});
it('11613: the marker of an ice wall that version 1.0.0 moved goes back to its place', () => {
  const x = kept(5, ['sec.pale-city.shifting-mirror-maze-illusory-ice-walls']), at = (s: Saved['state']): unknown => s.objs.filter((o) => o.kind === 'ice-wall').map((o) => [o.sq, o.cells]), was = at(x.state);
  expect((was as unknown[]).length).toBe(3);
  const o = x.state.objs.find((y) => y.key === 'wall1')!; o.sq += 1; o.cells = [o.sq];
  expect(at(reopen(x, { db, id: 'x' }).state)).toEqual(was);
});
