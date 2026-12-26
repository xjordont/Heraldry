// Long work in steps (src/engine/steps.ts) comes to the same as all of it at once.
import { expect, test } from 'vitest';
import { loadDb } from '../../src/data/load.ts';
import { atOnce, type Steps } from '../../src/engine/steps.ts';
import { newBattle, newBattleSteps, reopen, reopenSteps, type Battle } from '../../src/game/battle.ts';
import { openEngine, openingEngine } from '../../src/game/engine.ts';
import { makePlan, makePlanSteps } from '../../src/game/plan.ts';
import { encode } from '../../src/save/codec.ts';

const db = await loadDb(), count = <T>(g: Steps<T>): [T, number] => { let n = 0, r = g.next(); while (!r.done) { n++; r = g.next(); } return [r.value, n]; };
const told = (b: Battle): string => { const x = encode([b.saved(), b.history ?? []]); b.close(); return x; };

test('the rules can be opened in steps, and whoever needs them sooner opens the rest at once', () => {
  const a = openingEngine(db), b = openingEngine(db);
  for (let i = 0; i < 5; i++) { a.next(); b.next(); }
  expect(openEngine(db)).toEqual([]);
  expect(atOnce(a)).toEqual([]); expect(atOnce(b)).toEqual([]);
});
test('a plan, a new battle, and a battle that is opened again are the same in steps', () => {
  const w = { scenario: 'scn.greenmark-1', mode: 'pve' as const, size: 4, seed: 77 }, plan = makePlan(db, w), o = { db, id: 'x' };
  expect(count(makePlanSteps(db, w))[0]).toEqual(plan);
  const [b, steps] = count(newBattleSteps(plan, o)); expect(steps).toBeGreaterThan(2);
  expect(told(b)).toBe(told(newBattle(plan, o)));
  const c = newBattle({ ...plan, variants: ['auto-setup'] }, o);
  for (let i = 0; i < 6 && c.ask.peek(); i++) c.submit(c.q.fallback(c.ask.peek()!));
  const kept = c.saved(); c.close();
  const [again, more] = count(reopenSteps(kept, o)); expect(more).toBeGreaterThan(kept.moves.length);
  expect(told(again)).toBe(told(reopen(kept, o)));
});
