// The panel and the report at the end of a battle between rivals: what is marked as done, and why the poorer party can win.
import { beforeAll, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { cloneState } from '../../src/engine/clone.ts';
import type { State } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { briefing } from '../../src/game/brief.ts';
import { openRules } from '../../src/game/campaign.ts';
import { makePlan } from '../../src/game/plan.ts';
import { verdict } from '../../src/scenarios/judge.ts';
import { SCN } from '../../src/scenarios/index.ts';
import { setDb } from '../../src/ui/book.ts';
import { ready, Table } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); setDb(db); openRules(db); });
/** The battle as if its last round had ended with these Coins. */
function ended(scenario: string, coins: [number, string][][], more: (s: State) => void = () => {}) {
  const p = makePlan(db, { from: 'skirmish', seed: 7, scenario, mode: 'pvpve', size: 2, variants: ['auto-setup'] }), s = cloneState(begin(p).state);
  s.phase = 'end';
  s.round = SCN.scenarios.get(scenario)!.rounds;
  coins.forEach((l, i) => { (s.parties[i]!.coins as unknown[]).push(...l.map(([n, kind]) => ({ n, why: 'x', kind, banked: false }))); });
  more(s);
  s.stack = [{ op: 'test:idle', step: 0, v: {} }] as never;
  const t = new Table(s, {}).run((g) => verdict(g, true));
  return { s: t.s, b: briefing(db, t.s, p, []) };
}
it('a role is not marked as done by a victory on Coins (12917, 13809)', () => {
  for (const id of ['scn.ashlands-6', 'scn.pale-city-6']) {
    const { s, b } = ended(id, [[[10, 'loot']], []]);
    expect(s.over!.winner, id).toBe(0);
    expect(b.goals[0].name, id).toMatch(/^Your role: /);
    expect(b.goals[0].done, id).toBe(false);
  }
});
it('a scenario about Coin Value alone is done by the most Coins', () => { expect(ended('scn.pale-city-3', [[[10, 'loot']], []]).b.goals[0].done).toBe(true); });
it('the report says by which count the party with fewer Coins won (12747, 12821)', () => {
  for (const id of ['scn.ashlands-4', 'scn.ashlands-5']) {
    const { s, b } = ended(id, [[[8, 'loot']], [[20, 'cv']]]), text = JSON.stringify(b.report);
    expect(s.over, id).toMatchObject({ winner: 0, coins: [8, 20] });
    expect(text, id).toContain('though not with the most Coins. What this scenario compares is 8c against 0c. ');
    expect(text, id).toContain('the party with the most total extracted Coin Value wins.');
    const g = b.goals.filter((x) => x.name.startsWith('Extracted Coin Value'));
    expect(g.map((x) => x.side), id).toEqual([0, 1]);
    expect(g[0].text, id).toMatch(/^Now 8\. If nobody /);
  }
});
it('the report says that nobody of the richer party escaped (14387)', () => {
  const { s, b } = ended('scn.mire-2', [[[8, 'cv']], [[20, 'cv']]], (x) => { x.units[x.parties[0]!.heroes[0]].at = 'escaped'; });
  expect(s.over!.winner).toBe(0);
  expect(JSON.stringify(b.report)).toContain(`won, because nobody of ${s.parties[1]!.name} escaped. `);
});
