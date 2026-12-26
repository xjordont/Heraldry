// Gaps of the engine that the audits had left open: the order of two Scout's Vantages, the Hidden Ferry for whatever sends Monsters itself, the Salvage Writ,
// areas of a Boss among Civilians, and a battle without a round limit. The numbers in brackets are lines of the book.
import { beforeAll, describe, expect, it } from 'vitest';
import { battleOf, openCampaign, type Campaign } from '../../src/campaign/index.ts';
import { Camp, heroes } from '../../src/campaign/bench.ts';
import { boardOf } from '../../src/campaign/battle.ts';
import { ctx } from '../../src/engine/flow.ts';
import { newGame, step } from '../../src/engine/index.ts';
import { stand } from '../../src/engine/setup.ts';
import type { Ask, RuleSpec, State, Unit } from '../../src/engine/types.ts';
import { noteOf } from '../../src/game/battle.ts';
import { briefing, facts, roundsOf } from '../../src/game/brief.ts';
import type { Plan } from '../../src/game/plan.ts';
import { placements } from '../../src/monsters/area.ts';
import { arriveGroup, layGroup, reinforce } from '../../src/scenarios/arrivals.ts';
import { spoils } from '../../src/scenarios/index.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { civilians } from '../../src/scenarios/triumph.scn.ts';
import { legal, ready, table, type Db, type Roll, type Table } from '../kit.ts';
import { define, load, scene, type SceneOpts } from '../scenario/kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); await load(); expect(openCampaign(db)).toEqual([]); });

/* -------------------------------------------------------------- 11.2.1 */

describe('two effects with one timing (15254)', () => {
  /** The setup of a rival battle where these Expedition Events were rolled. `first`: the side that the winner names. */
  const setup = (a: number, b: number, first?: number): { s: State; asks: Ask[] } => {
    const x = battleOf(Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, a], [10, b]).c), asks: Ask[] = [];
    let s = newGame(x.opts, x.setup).state;
    for (let i = 0; i < 400 && s.ask && s.round < 1; i++) { asks.push(s.ask); s = step(s, /resolved first/.test(s.ask.title) && first !== undefined ? { n: s.ask.n, pick: [`side:${first}`] } : legal.fallback(s, s.ask)!).state; }
    return { s, asks };
  };
  const order = (l: Ask[]): number[] => l.filter((q) => /up to 4" from here/.test(q.title)).map((q) => q.side as number);
  it('rule.11-2-1 (15254): the winner of the Setup Roll-off chooses which of two Scout\'s Vantages is resolved first', () => {
    for (const first of [0, 1]) {
      const { s, asks } = setup(8, 8, first), q = asks.filter((x) => /resolved first/.test(x.title));
      expect(q.map((x) => [x.side, x.options.length])).toEqual([[s.scen.winner, 2]]);
      expect(order(asks)).toEqual([first, 1 - first]);
    }
  });
  it('rule.11-2-1 (15254): one Vantage alone leaves nothing to choose, whoever has it', () => {
    for (const [a, b, side] of [[8, 5, 0], [5, 8, 1]]) { const { asks } = setup(a, b); expect(asks.some((x) => /resolved first/.test(x.title))).toBe(false); expect(order(asks)).toEqual([side]); }
  });
});

/* ------------------------------------------------------------ 11.3, Mire 19 */

const FERRY = (...sides: number[]) => ({ ferry: sides.map((side) => ({ side, n: 1, ent: 'jny.mire.19' })) });
const S = 'scn.greenmark-1', M = 'scn.greenmark-2';
describe('the Hidden Ferry (15452), where code sends the Monsters', () => {
  const on = (t: Table): number => t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in').length;
  const field = (carried: object, rows = ['A.......', '........', '.......B']): Table => table({ rows, who: { A: { plain: [0, 0, 0, 0] }, B: { plain: [0, 0, 0, 0], side: 1 } } }).set((s) => { s.scen.winner = 0; s.scen.carried = carried as never; });
  const send = (t: Table, key = 'k', x: object = {}): Table => t.run((g) => { reinforce(g, { key, units: [{ m: 'mon.goblin', n: 2 }], sq: 5, ...x }); });
  const asks = (t: Table): number[] => t.asked.filter((q) => /ignore these reinforcements/.test(q.title)).map((q) => q.side as number);
  it('jny.mire.19 (15452): the party is asked, and may let the first event come', () => {
    const yes = field(FERRY(0)).say('jny.mire.19', 'yes'); send(yes); expect([on(yes), yes.s.groups.length, asks(yes)]).toEqual([0, 0, [0]]); send(yes); expect([on(yes), asks(yes)]).toEqual([2, [0]]);
    const no = field(FERRY(0)).say('jny.mire.19', 'no'); send(no); send(no, 'other'); expect([on(no), asks(no)]).toEqual([4, [0]]);
  });
  it('jny.mire.19 (15452): with a ferry on both sides the second party is asked when the first lets them come', () => {
    const t = field(FERRY(0, 1)).say('jny.mire.19', 'no').say('jny.mire.19', 'yes'); send(t); expect([on(t), asks(t)]).toEqual([0, [0, 1]]);
  });
  it('jny.mire.19 (15452): an event without room is no spawn yet, and the party is asked when it places its Monsters', () => {
    const t = field(FERRY(0), ['A#######', '########', '.......B']).say('jny.mire.19', 'yes');
    t.set((s) => { s.map = { ...s.map, type: s.map.type.map((_, q) => (q && q !== 2 * s.map.w + 7 ? 3 : 0)) }; }); send(t);
    expect([on(t), asks(t), Number(t.s.scen.$ferry ?? 0)]).toEqual([0, [], 0]);
    t.set((s) => { s.map = { ...s.map, type: s.map.type.map(() => 0) }; s.round++; }).run((g) => { g.push('x:arriveLate', { c: ctx({ self: -1, own: -1, ent: 'core.arrivals' }) }); });
    expect([on(t), asks(t), t.s.scen.$ferry]).toEqual([0, [0], 1]);
  });
  it('jny.mire.19 (11037, 15452): a Group of the setup that is deployed later is no reinforcement event, so nobody is asked, and the ferry is kept', () => {
    const t = field(FERRY(0)).run((g) => { layGroup(g, { name: 'Goblins', at: 5, units: [{ m: 'mon.goblin' }, { m: 'mon.goblin' }], wait: true, awake: true }); }).run((g) => { arriveGroup(g, 1, 5); });
    expect([on(t), asks(t), t.s.scen.$ferry]).toEqual([2, [], undefined]);
  });
});

/* ------------------------------------------------------ the Salvage Writ */

describe('the Salvage Writ (15525, 15528)', () => {
  const made = (def: Parameters<typeof define>[1], o: SceneOpts = {}, specs: Record<string, RuleSpec> = {}): State => {
    const was = SCN.scenarios.get(M);
    try { define(M, def, specs); return scene(M, o).s; } finally { if (was) SCN.scenarios.set(M, was); else SCN.scenarios.delete(M); }
  };
  const seen = (def: Parameters<typeof define>[1], o: SceneOpts = {}, specs: Record<string, RuleSpec> = {}): boolean => {
    const was = SCN.scenarios.get(M);
    try { define(M, def, specs); return spoils(scene(M, o).s); } finally { if (was) SCN.scenarios.set(M, was); else SCN.scenarios.delete(M); }
  };
  const chest = { at: 's1', kind: 'chest', name: 'Chest', rolls: {} }, idol = { at: 's1', kind: 'objective', key: 'idol', name: 'Idol', carry: true, cv: '5' };
  it('town.accept-contract (15525): the object of the primary objective is not enough, and another one is', () => {
    expect(made({ objects: () => [{ ...idol, primary: true }] }).objs).toHaveLength(1);
    expect([seen({ objects: () => [{ ...idol, primary: true }] }), seen({ objects: () => [idol] }), seen({})]).toEqual([false, true, false]);
  });
  it('town.accept-contract (15525): a chest is treasure to carry out in solo play, and in competitive play only where the scenario has it carried', () => {
    const l = { objects: () => [chest] };
    expect([seen(l), seen(l, { mode: 'pvpve' }), seen({ ...l, carryLoot: true }, { mode: 'pvpve' }), seen({ objects: () => [{ ...chest, rolls: { banked: true } }] })]).toEqual([true, false, true, false]);
  });
  it('town.accept-contract (15525): what a rule brings later counts too, but not the prize of the primary objective', () => {
    const drops = (x: object): Record<string, RuleSpec> => ({ [`fx.gaps.${x && 'x' in x ? 'prize' : 'relic'}`]: { on: [{ at: 'roundEnd', do: [{ op: 'object', how: 'place', at: 'centre', kind: 'relic', name: 'Relic', carry: true, ...x }] }] } as never });
    expect([seen({ rules: ['fx.gaps.relic'] }, {}, drops({})), seen({ rules: ['fx.gaps.prize'] }, {}, drops({ x: { primary: 1 } }))]).toEqual([true, false]);
  });
  const race = (scn: number, ...r: Roll[]): Camp => Camp.at('rival', undefined, (c: Campaign) => { c.parties[1].x.contract = { made: 0, tap: 1 }; }, [6, 1], [6, scn], [10, 5], [10, 5], ...r);
  const term = (t: Camp): string => (t.p(1).x.contract as { term: string }).term;
  it('town.accept-contract (15528): Hunt the Wild Beast in competitive play has nothing to extract but the Pelt, so a Salvage Writ is rolled again', () => {
    const t = race(1, [6, 3, 'Contract term'], [6, 4, 'Contract term'], [6, 1, 'Contract term']);
    expect([t.q.k, t.left, term(t)]).toEqual(['battle', 0, 'monster']);
  });
  it('town.accept-contract (15528): in solo play its three chests can be carried out, so the Salvage Writ stands', () => {
    const t = Camp.at('solo', [1, 1], (c) => { c.parties[0].x.contract = { made: 0, tap: 1 }; }).dice([6, 1, 'Core Scenario'], [10, 5, 'Event'], [6, 3, 'Contract term']).go('h1', 'h2').say('greenmark');
    expect([t.q.k, t.left, (t.p().x.contract as { term: string }).term]).toEqual(['battle', 0, 'salvage']);
  });
  it('town.accept-contract (15523): the board that decides it is that of the battle, with the same Secondary Objectives and Monsters', () => {
    const t = race(1, [6, 1, 'Contract term']), a = boardOf(t.c)!, b = battleOf(t.c), s = newGame({ ...b.opts, variants: [...(b.opts.variants ?? []), 'auto-setup'] }, b.setup).state;
    expect([a.scen.sec, a.units.map((u) => u.key)]).toEqual([s.scen.sec, s.units.map((u) => u.key)]);
    // A Core Scenario that is not in this build has no board, and no term is refused because of it. This one is taken away for the moment. (The Salvage Writ is refused for want of a route: 12153.)
    const was = SCN.scenarios.get(M);
    SCN.scenarios.delete(M);
    try { for (const [r, id] of [[1, 'monster'], [2, 'monster'], [5, 'survey'], [6, 'survey']] as const) { const u = race(2, [6, r, 'Contract term']); expect(boardOf(u.c)).toBeNull(); expect([u.left, term(u)]).toEqual([0, id]); } } finally { if (was) SCN.scenarios.set(M, was); }
  });
});

/* ------------------------------------------------------- the Triumph Finale */

/** A Finale before Round 1 is over, and nobody but the Boss, the first Hero, and the Civilians on the board. */
const finale = (slug: string): State => {
  let r = newGame({ seed: 3, mode: 'pve', profile: 'core', scenario: `tobj.${slug}`, size: 1, weather: 'none', variants: [`ground:${S}`, 'boss:mon.the-last-colossus', 'sec:none'] }, { parties: [{ side: 0, name: 'Party', heroes: heroes(9) }] } as never);
  for (let i = 0; i < 300 && r.state.ask && !(r.state.phase === 'party' && r.state.round === 1); i++) r = step(r.state, legal.fallback(r.state, r.state.ask)!);
  return r.state;
};
describe('Defend the Innocent (16094)', () => {
  const BURST = { t: 'area', shape: { burst: 2 }, range: 12 }, AURA = { t: 'area', shape: { aura: 2 } };
  const field = (hero: [number, number] | null, civ: [number, number][]): { s: State; boss: Unit; other: Unit; civ: number[]; hero: number } => {
    const s = finale('defend-the-innocent'), w = s.map.w, l = civilians(s), boss = s.units.find((u) => u.x?.key === 'boss')!, other = s.units.find((u) => u.kind === 'monster' && u !== boss)!, h = s.units.find((u) => u.kind === 'hero')!;
    s.map.type.fill(0); s.map.elev.fill(0); s.map.tags.fill(0); s.map.feat.fill(-1); s.map = { ...s.map };
    for (const u of s.units) if (u.at === 'in' && ![boss, other, h, ...l].includes(u)) u.at = 'gone';
    stand(s, boss, 17 * w + 17); stand(s, other, 17 * w + 12);
    if (hero) stand(s, h, hero[1] * w + hero[0]); else h.at = 'gone';
    l.forEach((u, i) => stand(s, u, civ[i][1] * w + civ[i][0]));
    return { s, boss, other, civ: l.map((u) => u.id), hero: h.id };
  };
  const lay = (s: State, u: Unit, t: object) => placements(s, u, t as never, ctx({ self: u.id, tgt: u.id, by: u.id, own: u.id, ent: 'rule.11-5-4.triumph-boss-rules', sel: [] }));
  it('tobj.defend-the-innocent (16094): Civilians neither draw an area of the Boss nor keep it away, and are in it all the same', () => {
    const f = field([22, 24], [[23, 24], [30, 24]]), l = lay(f.s, f.boss, BURST), hit = (cells: number[], u: number): boolean => cells.includes(f.s.units[u].sq);
    // One Hero is all that counts: every placement over them is as good as any other, with the Civilian beside them or without.
    expect(new Set(l.map((x) => x.foes.join()))).toEqual(new Set([String(f.hero)]));
    const all = placements(f.s, f.boss, BURST as never, ctx({ self: f.boss.id, tgt: f.boss.id, by: f.boss.id, own: f.boss.id, ent: 'x', sel: [] }), [], true);
    expect([all.some((x) => hit(x.cells, f.civ[0])), all.some((x) => !hit(x.cells, f.civ[0]))]).toEqual([true, true]);
  });
  it('tobj.defend-the-innocent (16094): without a legal Hero the Boss places no area for the Civilians, and an Aura, which nobody places, still counts them', () => {
    const f = field(null, [[20, 20], [21, 20]]);
    expect(lay(f.s, f.boss, BURST)).toEqual([]);
    expect(lay(f.s, f.boss, { ...AURA, shape: { aura: 4 } }).map((x) => [...x.foes].sort())).toEqual([[...f.civ].sort()]);
  });
  it('tobj.defend-the-innocent (16094): other Monsters count them normally', () => {
    const f = field([30, 5], [[12, 21], [13, 21]]);
    expect(new Set(lay(f.s, f.other, BURST).map((x) => [...x.foes].sort().join()))).toEqual(new Set([[...f.civ].sort().join()]));
  });
});
describe('a battle without a round limit (15875)', () => {
  const plan = (scenario: string): Plan => ({ scenario, mode: 'pve', parties: [{ name: 'Party' }] }) as unknown as Plan;
  it('15875: a Finale says its round alone, that there is no limit, and never Infinity, except for the objective that prints 10 rounds', () => {
    const s = { ...finale('defend-the-innocent'), round: 3 } as State, p = plan('tobj.defend-the-innocent');
    expect(noteOf(s, p)).toBe('Round 3, against the wilds');
    expect(facts(db, p.scenario, 'pve').find((x) => x.k === 'rounds')!.text).toBe('There is no round limit.');
    const b = briefing(db, s, p, []);
    expect([b.rounds, JSON.stringify(b).includes('Infinity')]).toEqual([0, false]);
    const tide = 'tobj.the-endless-tide';
    expect([noteOf(s, plan(tide)), roundsOf(tide), facts(db, tide, 'pve').find((x) => x.k === 'rounds')!.text]).toEqual(['Round 3 of 10, against the wilds', 10, '**10** rounds.']);
  });
  it('15875: every other scenario still says its limit', () => { expect([noteOf({ ...finale('the-gauntlet'), round: 3 } as State, plan(S)), roundsOf(S)]).toEqual(['Round 3 of 8, against the wilds', 8]); });
});
