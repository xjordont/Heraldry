import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { newGame, SETUP } from '../../src/engine/index.ts';
import { initBonus } from '../../src/engine/battle.ts';
import { mods } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { TAG, type Ability, type State } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { battleOf, check, openCampaign, type Campaign, type Roll } from '../../src/campaign/index.ts';
import { Camp, heroes } from '../../src/campaign/bench.ts';
import { JOURNEYS_3 } from '../../src/campaign/journey-3.ts';
import { ACTIONS, cannot, toll } from '../../src/campaign/town.ts';
import { K } from '../../src/campaign/core.ts';
import { board, ready, Table } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); });

type Climate = 'sun-drowned' | 'mire';
interface Way { lvl?: number[]; go?: string[]; pre?: (c: Campaign) => void; win?: Parameters<Camp['win']>; more?: Roll[] }
/** A solo party (20c) that comes home from this Climate with this result. `more`: the rolls that the result makes. */
const home = (at: Climate, n: number, o: Way = {}): Camp => {
  const lvl = o.lvl ?? [1, 1];
  return Camp.at('solo', lvl, o.pre).dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, n, 'Journey'], ...(o.more ?? [])).go(...(o.go ?? heroes(...lvl).map((h) => h.id))).say(at).win(...(o.win ?? []));
};
/** On to the next battle, in Greenmark. */
const next = (t: Camp, go: string[] = ['h1', 'h2'], ...more: Roll[]): Camp => t.to('town.act').say('end').dice([6, 3, 'Core Scenario'], [10, 5, 'Event'], ...more).to('party').say(go, 'greenmark');
/** Two parties of two. Party 0 comes home with `a`, and party 1 with `b`. */
const rivals = (climate: number, a: number, b: number, ...more: Roll[]): Camp => Camp.at('rival', [1, 1], undefined, [6, climate, 'Climate'], [6, 2, 'Core Scenario'], [10, 5], [10, 5]).dice([20, a, 'Journey'], [20, b, 'Journey'], ...more).win();
const lost = (t: Camp): number[] => t.state().units.map((u) => u.hpMax - u.hp);
const luck = (t: Camp): number[] => t.state().units.map((u) => u.luck - u.luckMax);
const conds = (t: Camp): unknown[] => battleOf(t.c).setup.parties[0].start!.filter((x) => x.k === 'cond');
/** The battle that is due, on a small board, with its rules at work, and nobody's turn. */
const arena = (c: Campaign, rows: string[], names: string, tags: [x: number, y: number, tag: number][] = []): Table => {
  const b = battleOf(c), was = SETUP.build, map = board(rows);
  for (const [x, y, tag] of tags) map.tags[y * map.w + x] = tag;
  try {
    SETUP.build = (s) => { const at = [...names].map((n) => { const y = rows.findIndex((r) => r.includes(n)); return y * 24 + rows[y].indexOf(n); }); s.units.forEach((u, i) => stand(s, u, at[i])); };
    const s = newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map }).state;
    s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask = { ...s.ask!, point: 'pick', title: 'idle', options: [{ id: 'idle', label: 'idle' }] } as never;
    return new Table(s, Object.fromEntries([...names].map((n, i) => [n, i])));
  } finally { SETUP.build = was; }
};
const gets = (t: Table, who: string, c: 'poisoned' | 'burning' | 'bleeding' | 'frightened', d?: number): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, d ? { d } : {}); }); const has = t.u(who).cond.some((x) => x.c === c); t.set((s) => { s.units[t.id(who)].cond = []; }); return has; };
/** How many d20 this Hero rolls for a Check. */
const dice = (t: Table, who: string, ab: Ability, kind: 'check' | 'terrain' | 'slip' | 'cast' = 'check'): number => { const n = t.evs('check').length; t.free().run((g) => { g.push('check', { u: t.id(who), ab, kind, why: 'Test' }); }); const e = t.evs('check').slice(n) as unknown as { d?: number[]; dice?: number[]; adv?: string[] }[]; expect(e).toHaveLength(1); return (e[0].adv?.length ?? 0) + 1; };
const kinds = (s: State, side: 0 | 1, k: string): number => s.units.filter((u) => u.side === side).reduce((n, u) => n + mods(s, 'custom', u.id, { e: { k, side } }).length, 0);
const bonus = (s: State, side: 0 | 1): number => initBonus(s, side).reduce((n, p) => n + p.n, 0);
/** What an action costs a party in this Town Phase, by the names of the prices on offer. */
const prices = (t: Camp, act: string, coins: number, hero?: string): string[] => {
  const c = structuredClone(t.c); c.ask = null;
  const k = new K(c), f = { op: 'town.do', v: { side: 0 } };
  c.stack.push(f);
  return toll(k, f, act, coins, hero) ? [] : c.ask!.options.map((o) => o.label);
};
/** An action with a price that nobody has built yet: 10c, 1 TAP. */
const withAction = (id: string, coins: number, f: () => void): void => {
  const was = ACTIONS[id];
  ACTIONS[id] = { no: () => null, run: (k, y) => { if (!toll(k, y, id, coins)) return false; } };
  try { f(); } finally { if (was) ACTIONS[id] = was; else delete ACTIONS[id]; }
};
/** Something that a Hero carried out, and what it paid. */
const brought = (...l: { name: string; n?: number; side?: number; kind?: string; sec?: string }[]) => (_u: unknown, s: State): void => { for (const x of l) s.objs.push({ id: s.objs.length, key: x.name, kind: x.kind ?? 'objective', name: x.name, sq: 0, held: -1, gone: true, owner: x.side ?? 0, cv: x.n ?? 0, x: { out: 1, by: 0, ...(x.sec ? { sec: x.sec } : {}) } } as never); };

describe('Sun-Drowned', () => {
  it('jny.sun-drowned.1 (15409): 3 TAP instead of 4, in the very next Town Phase only', () => {
    const t = home('sun-drowned', 1);
    expect(t.p().town!.tap).toBe(3);
    const u = next(t).dice([20, 10, 'Journey']);
    u.set((c) => { c.adv!.climate = 'mire'; }).win();
    expect(u.p().town!.tap).toBe(4);
  });
  it('jny.sun-drowned.1 (15409): for the party that drew it, and not for the other one', () => {
    const t = rivals(5, 1, 10);
    expect(t.p(0).town!.tap).toBe(3);
    t.say('end');
    expect(t.p(1).town!.tap).toBe(4);
  });
  it('jny.sun-drowned.2 (15410): one random Hero begins with 1d4 HP lost and 1 fewer Luck Point', () => {
    const t = next(home('sun-drowned', 2, { more: [[2, 2], [4, 3]] }));
    expect(lost(t)).toEqual([0, 3]);
    expect(luck(t)).toEqual([0, -1]);
    // The maximum is what it was.
    expect(t.state().units[1].luckMax).toBe(t.state().units[0].luckMax);
    expect(t.left).toBe(0);
  });
  it('jny.sun-drowned.2 (15410): never below 1 HP or 0 Luck, and only among the Active Party', () => {
    const t = home('sun-drowned', 2, { lvl: [1, 1, 1], go: ['h1', 'h3'], more: [[2, 2], [4, 4]], pre: (c) => { const h = c.parties[0].heroes[2].hero; h.hpMax = 3; h.luckMax = 0; } });
    expect(t.p().next.map((x) => x.hero)).toEqual(['h3', 'h3']);
    const s = next(t, ['h1', 'h3']).state();
    expect([s.units[1].hp, s.units[1].luck]).toEqual([1, 0]);
  });
  it('jny.sun-drowned.2 (15410): whoever stays on the Bench takes nothing along, and it does not wait for them', () => {
    const t = next(home('sun-drowned', 2, { more: [[2, 2], [4, 4]] }), ['h1']);
    expect(lost(t)).toEqual([0]);
    t.set((c) => { c.adv!.climate = 'mire'; }).dice([20, 10, 'Journey']).win();
    expect(t.p().next).toEqual([]);
  });
  it('jny.sun-drowned.3 (15411): one Tier 1 consumable at half its price, rounded up, that cannot be sold', () => {
    const t = home('sun-drowned', 3), l = t.q.options.filter((o) => o.id !== 'none' && o.id !== 'pet.pack-mule');
    expect(t.q).toMatchObject({ at: 'outcome.buy', side: 0 });
    expect(new Set(l.map((o) => (db.potions.find(o.id) ?? db.poisons.find(o.id) ?? db.scrolls.find(o.id))!.tier))).toEqual(new Set([1]));
    const x = db.scrolls.all.find((s) => s.tier === 1 && s.cost === 3)!;
    t.say(x.id);
    expect(t.p().coins).toBe(18);
    expect(t.p().storage).toEqual([{ e: x.id, q: 1, noSale: 1 }]);
    // One purchase: Town comes next.
    expect(t.q.at).toBe('town.act');
  });
  it('jny.sun-drowned.3 (15411): or one Pack Mule for 8c of 16c, without any TAP', () => {
    const t = home('sun-drowned', 3, { pre: (c) => { c.parties[0].heroes[0].hero.ab = [3, 1, 1, 3]; } }).say('pet.pack-mule');
    expect(t.p().coins).toBe(12);
    expect(t.p().hirelings).toMatchObject([{ entry: 'pet.pack-mule', name: 'Pack Mule' }]);
    expect(t.p().town!.tap).toBe(4);
    expect(t.c.log.filter((e) => e.k === 'hire')).toMatchObject([{ n: 1, line: 15519 }]); // RC531 15519: the Nomad Caravan line.
    // It goes along like any other: who commands it is asked.
    t.say('end').to('party').say(['h1', 'h2']);
    expect(t.q).toMatchObject({ at: 'hireling' });
    t.say('h1').dice([6, 3, 'Core Scenario'], [10, 5, 'Event']).say('greenmark');
    expect(battleOf(t.c).setup.parties[0].hirelings).toMatchObject([{ entry: 'pet.pack-mule' }]);
  });
  it('jny.sun-drowned.3 (15411): the Mule must fit within a roster of 8, and nobody has to buy', () => {
    const full = (n: number) => (c: Campaign): void => { c.parties[0].hirelings = Array.from({ length: n }, (_, i) => ({ id: `x${i}`, entry: 'pet.pack-mule', name: `Mule ${i}` })); };
    const go = (n: number): Camp => { const t = Camp.at('solo', [1, 1], full(n)); return t.outs(JOURNEYS_3['jny.sun-drowned.3'], 'jny.sun-drowned.3'); };
    expect(check(go(8).c, 'pet.pack-mule')).toMatch(/holds 8 Hirelings/);
    expect(check(go(7).c, 'pet.pack-mule')).toBeNull();
    const t = go(8).say('none');
    expect([t.p().coins, t.p().storage, t.p().hirelings.length]).toEqual([20, [], 8]);
  });
  it('jny.sun-drowned.3 (15411): with too few Coins each thing says so', () => {
    const t = home('sun-drowned', 3, { pre: (c) => { c.parties[0].coins = 7; } });
    expect(check(t.c, 'pet.pack-mule')).toBe('It costs 8c, and the Treasury holds 7c.');
    const u = home('sun-drowned', 3, { pre: (c) => { c.parties[0].coins = 0; } });
    expect(u.q.options.filter((o) => !o.no).map((o) => o.id)).toEqual(['none']);
  });
  it('jny.sun-drowned.4 (15412): 2c', () => {
    const t = home('sun-drowned', 4);
    expect([t.p().coins, t.sum()]).toEqual([22, 2]);
    expect(t.c.log.at(-1)).toMatchObject({ k: 'coins', n: 2, line: 15520 }); // RC531 15520: the Sunken Cache line.
  });
  it('jny.sun-drowned.5 (15413): the chosen Hero ignores the first Poisoned or Burning, and the second takes hold', () => {
    const t = home('sun-drowned', 5);
    expect(t.q).toMatchObject({ at: 'outcome.who', min: 1, max: 1 });
    const b = arena(next(t.say('h2')).c, ['A..B....'], 'AB');
    expect(gets(b, 'A', 'poisoned', 6)).toBe(true);
    expect(gets(b, 'B', 'frightened')).toBe(true);
    expect(gets(b, 'B', 'burning')).toBe(false);
    // One of the two, and not one of each. A new round brings nothing back.
    b.round();
    expect([gets(b, 'B', 'poisoned', 4), gets(b, 'B', 'burning')]).toEqual([true, true]);
  });
  it('jny.sun-drowned.5 (15413): Poisoned with any die counts', () => {
    const b = arena(next(home('sun-drowned', 5).say('h1')).c, ['A..B....'], 'AB');
    expect([gets(b, 'A', 'poisoned', 10), gets(b, 'A', 'poisoned', 4)]).toEqual([false, true]);
  });
  it('jny.sun-drowned.5 (15413): only living Heroes who were there can be chosen', () => {
    const t = home('sun-drowned', 5, { lvl: [1, 1, 1, 1], go: ['h1', 'h2', 'h3'], win: [(u) => { u('h2').wounds = 3; u('h2').at = 'dead'; }] });
    expect(t.q.options.map((o) => o.id)).toEqual(['h1', 'h3']);
  });
  it('jny.sun-drowned.6 (15414): one more Random Monster Group, and one for each party that drew it', () => {
    const t = next(home('sun-drowned', 6));
    expect(battleOf(t.c).opts.variants).toContain('groups:1');
    const r = rivals(5, 6, 6).dice([6, 1], [6, 1], [10, 5], [10, 5]).to('battle');
    expect(battleOf(r.c).opts.variants).toContain('groups:2');
    // It is for one adventure.
    t.set((c) => { c.adv!.climate = 'mire'; }).dice([20, 10, 'Journey']).win();
    expect(t.p().next).toEqual([]);
  });
  it('jny.sun-drowned.7 (15415): up to 2 chosen Heroes may deploy 2" farther forward', () => {
    const t = home('sun-drowned', 7);
    // Nothing is asked now: a party that "may" says who when it deploys.
    expect(t.q.at).toBe('town.act');
    expect(battleOf(next(t).c).setup.carried).toEqual({ forward: [{ side: 0, ent: 'jny.sun-drowned.7', n: 2, v: 2 }] });
  });
  it('jny.sun-drowned.8 (15416): 1c is lost, and an empty Treasury stays at 0', () => {
    expect(home('sun-drowned', 8).p().coins).toBe(19);
    const t = home('sun-drowned', 8, { pre: (c) => { c.parties[0].coins = 0; } });
    expect([t.p().coins, t.sum()]).toEqual([0, 0]);
  });
  it('jny.sun-drowned.9 (15417): a random Hero who fails a STR Check begins with 1d4 HP lost and Poisoned [d4]', () => {
    // STR of the printed Hero: worked out from the record, so that the die misses 12 by one.
    const str = heroes(1)[0].ab[0], no = home('sun-drowned', 9, { more: [[2, 2], [20, 11 - str, 'STR Check'], [4, 2]], win: [(u) => { u('h2').luck = 0; }] }), t = next(no);
    expect(lost(t)).toEqual([0, 2]);
    expect(conds(t)).toEqual([{ k: 'cond', c: 'poisoned', d: 4, until: 'own', u: 1, ent: 'jny.sun-drowned.9' }]);
    const b = arena(t.c, ['A..B....'], 'AB');
    expect(b.u('B').cond).toMatchObject([{ c: 'poisoned', d: 4 }]);
    const ok = home('sun-drowned', 9, { more: [[2, 2], [20, 12 - str, 'STR Check']] });
    expect(ok.p().next).toEqual([]);
    expect(ok.left).toBe(0);
  });
  it('jny.sun-drowned.9 (15417): a Luck Point that is left from the adventure rolls the Check again', () => {
    const t = home('sun-drowned', 9, { more: [[2, 1], [20, 1, 'STR Check']], win: [(u) => { u('h1').luck = 1; }] });
    expect(t.q.at).toBe('outcome.luck');
    t.dice([20, 20, 'STR Check']).say('yes');
    expect(t.p().next).toEqual([]);
    expect(t.m('h1').now!.luck).toBe(0);
  });
  it('jny.sun-drowned.10 (15418): no effect', () => {
    const t = home('sun-drowned', 10);
    expect([t.p().coins, t.p().next, t.p().mods, t.p().storage, t.q.at]).toEqual([20, [], [], [], 'town.act']);
  });
  it('jny.sun-drowned.11 (15419): 4c off one paid Chapel service or Arcane Spire action, once, and never below 0', () => {
    const t = home('sun-drowned', 11);
    expect(prices(t, 'town.cleanse-affliction', 3)).toEqual(['Buried Shrine: 0c', 'The full price: 3c']);
    expect(prices(t, 'town.research-power', 24)).toEqual(['Buried Shrine: 20c', 'The full price: 24c']);
    // Neither at other places, nor where nothing is paid.
    expect([prices(t, 'town.masterwork-upgrade', 9), prices(t, 'town.recruit-hero', 10), prices(t, 'town.quiet-the-bells', 0)]).toEqual([[], [], []]);
    withAction('town.research-power', 10, () => {
      const t = home('sun-drowned', 11);
      t.say('town.research-power', 'mod0');
      expect([t.p().coins, t.p().town!.tap]).toEqual([14, 3]);
      t.say('town.research-power');
      expect([t.p().coins, t.p().town!.tap]).toEqual([4, 2]);
      expect(prices(t, 'town.cleanse-affliction', 3)).toEqual([]);
    });
  });
  it('jny.sun-drowned.11 (15419): the reduction can make a service possible, may be kept for later, and ends with this Town Phase', () => {
    const t = home('sun-drowned', 11, { pre: (c) => { c.parties[0].coins = 2; c.parties[0].heroes[0].hero.wounds = 1; }, win: [(u) => { u('h1').wounds = 1; }] });
    expect(cannot(new K(t.c), 0, 'town.chirurgeons-care', 6, 'h1')).toBeNull();
    t.say('town.chirurgeons-care', 'h1');
    expect(check(t.c, 'full')).toMatch(/holds 2c/);
    t.say('mod0');
    expect([t.p().coins, t.m('h1').hero.wounds]).toEqual([0, 0]);
    const u = home('sun-drowned', 11).say('end');
    expect(u.p().mods).toEqual([]);
  });
  it('jny.sun-drowned.12 (15420): two Initiative rolls to choose from in Round 1, for this party only', () => {
    const b = arena(next(home('sun-drowned', 12)).c, ['A..B....'], 'AB');
    expect([kinds({ ...b.s, round: 1 }, 0, 'initTwice') > 0, kinds({ ...b.s, round: 2 }, 0, 'initTwice')]).toEqual([true, 0]);
    const r = rivals(5, 12, 10).dice([6, 1], [6, 1], [10, 5], [10, 5]).to('battle'), c = arena(r.c, ['AB....CD'], 'ABCD'), one = { ...c.s, round: 1 };
    expect([kinds(one, 0, 'initTwice') > 0, kinds(one, 1, 'initTwice')]).toEqual([true, 0]);
  });
  it('jny.sun-drowned.12 (15420): in the battle the party rolls 2d20 in Round 1, and keeps the one it prefers', () => {
    const twice = battleOf(next(home('sun-drowned', 12)).c), once = battleOf(next(home('sun-drowned', 10)).c), was = SETUP.build;
    try {
      SETUP.build = (s) => { s.units.forEach((u, i) => stand(s, u, i * 3)); };
      const first = (seed: number, b = twice) => newGame({ ...b.opts, seed, scenario: 'test' }, { ...b.setup, map: board(['....']) });
      let asked = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const r = first(seed), e = r.events.find((x) => x.t === 'initiative') as unknown as { d: number[]; r: number } | undefined;
        // Either one of the two is on each side of 12, and the party says which, or the choice makes no difference.
        if (r.state.ask?.title === 'Which Initiative roll do you keep?') { asked++; expect(r.state.ask.options).toHaveLength(2); } else { expect(e!.d).toHaveLength(2); expect(e!.d.every((x) => x < 12) || e!.d.every((x) => x >= 12)).toBe(true); }
        expect((first(seed, once).events.find((x) => x.t === 'initiative') as unknown as { d: number[] }).d).toHaveLength(1);
      }
      expect(asked).toBeGreaterThan(0);
    } finally { SETUP.build = was; }
  });
  it('jny.sun-drowned.13 (15421): 1 Basic Venom and 1c', () => {
    const t = home('sun-drowned', 13);
    expect([t.p().coins, t.p().storage]).toEqual([21, [{ e: 'psn.t1.basic-venom', q: 1 }]]);
  });
  it('jny.sun-drowned.14 (15422): without a carried objective that was extracted, 1c', () => {
    // A chest is loot, and what the other party took out is not theirs.
    const t = home('sun-drowned', 14, { win: [brought({ name: 'Chest', n: 9, kind: 'loot' }), { lines: [{ why: 'Chest', n: 9, kind: 'loot' }] }] });
    expect([t.p().coins, t.q.at]).toEqual([28, 'town.act']);
    expect(home('sun-drowned', 14, { pre: (c) => { c.parties[0].coins = 0; } }).p().coins).toBe(0);
  });
  it('jny.sun-drowned.14 (15422): the party pays 1c and keeps the objective, or loses it with every Coin that it paid', () => {
    const go = (): Camp => home('sun-drowned', 14, { win: [brought({ name: 'Survey Map', n: 12 }), { lines: [{ why: 'Monsters', n: 5, kind: 'cv' }, { why: 'Survey Map', n: 12, kind: 'objective', ent: 'scn.sun-drowned-2' }] }] });
    const t = go();
    expect(t.q).toMatchObject({ at: 'outcome.pay' });
    expect(t.p().coins).toBe(37);
    t.say('pay');
    expect(t.p().coins).toBe(36);
    const u = go().say('no');
    expect(u.p().coins).toBe(25);
    expect(u.c.log.filter((e) => e.ent === 'jny.sun-drowned.14').map((e) => [e.k, e.n])).toEqual([['mark', undefined], ['coins', -12]]);
  });
  it('jny.sun-drowned.14 (15422): the party chooses among several, two of one name have a value each, and items go as well', () => {
    const e = 'pot.t1.antitoxin', t = home('sun-drowned', 14, { pre: (c) => { c.parties[0].storage = [{ e, q: 1 }]; }, win: [brought({ name: 'Satchel', n: 4 }, { name: 'Satchel', n: 6 }, { name: 'Relic', n: 0 }), { lines: [{ why: 'Satchel', n: 4, kind: 'objective', ent: 'scn.sun-drowned-2' }, { why: 'Satchel', n: 6, kind: 'objective', ent: 'scn.sun-drowned-2' }, { why: 'Relic', n: 0, kind: 'objective', ent: 'scn.sun-drowned-2', items: [{ e, q: 2 }] }] }] });
    expect(t.q).toMatchObject({ at: 'journey.objective' });
    expect(t.q.options.map((o) => [o.label, o.note])).toEqual([['Satchel', '4c'], ['Satchel', '6c'], ['Relic', undefined]]);
    const two = new Camp(t.c).say('1', 'no');
    expect(two.p().coins).toBe(24);
    // The two that came with the Relic, and not the one from before.
    const relic = new Camp(t.c).say('2', 'no');
    expect([relic.p().coins, relic.p().storage]).toEqual([30, [{ e, q: 1 }]]);
  });
  it('jny.sun-drowned.14 (15422): after a Costly Victory only what was recorded is taken back', () => {
    // 3/4 of 5 + 12 is 12, and 3/4 of 5 is 3: the Map brought 9.
    const t = home('sun-drowned', 14, { win: [brought({ name: 'Survey Map', n: 12 }), { grade: 'costly', cut: 5, lines: [{ why: 'Monsters', n: 5, kind: 'cv' }, { why: 'Survey Map', n: 12, kind: 'objective', ent: 'scn.sun-drowned-2' }] }] });
    expect(t.p().coins).toBe(32);
    expect(t.say('no').p().coins).toBe(23);
  });
  it('jny.sun-drowned.14 (15422): nobody can pay from an empty Treasury, and what the other party took out is not at stake', () => {
    const t = home('sun-drowned', 14, { pre: (c) => { c.parties[0].coins = 0; }, win: [brought({ name: 'Idol' }), {}] });
    expect([t.q.at, t.p().coins]).toEqual(['town.act', 0]);
    expect(t.c.log.some((e) => e.k === 'mark' && e.name === 'Idol')).toBe(true);
    const u = home('sun-drowned', 14, { win: [brought({ name: 'Idol', n: 8, side: 1 }), {}] });
    expect(u.p().coins).toBe(19);
  });
  it('jny.sun-drowned.15 (15423): one random Hero is Weakened until the end of their first activation', () => {
    const t = next(home('sun-drowned', 15, { more: [[2, 1]] })), b = arena(t.c, ['A..B....'], 'AB');
    expect([b.u('A').cond.map((x) => x.c), b.u('B').cond]).toEqual([['weakened'], []]);
    b.start('B').end();
    expect(b.u('A').cond).toHaveLength(1);
    b.start('A').end();
    expect(b.u('A').cond).toEqual([]);
  });
  it('jny.sun-drowned.16 (15424): the next Weather may be rolled again once, and the second result stands', () => {
    const wea = (r: number): string => db.weather.all.find((w) => w.climate === 'greenmark' && r >= w.roll[0] && r <= w.roll[1])!.id;
    const t = next(home('sun-drowned', 16), undefined, [6, 1, 'Weather']);
    expect(t.q.at).toBe('weather');
    const keep = new Camp(t.c).say('no');
    expect(battleOf(keep.c).opts.weather).toBe(wea(1));
    const again = new Camp(t.c).dice([6, 6, 'Weather']).say('yes');
    expect([again.q.k, battleOf(again.c).opts.weather]).toEqual(['battle', wea(6)]);
  });
  it('jny.sun-drowned.17 (15425): 3c', () => { expect(home('sun-drowned', 17).p().coins).toBe(23); });
  it('jny.sun-drowned.18 (15426): 1 Holy Water, and a chosen Hero ignores the first Frightened', () => {
    const t = home('sun-drowned', 18);
    expect(t.p().storage).toMatchObject([{ e: 'gear.holy-water', q: 1 }]);
    const b = arena(next(t.say('h1')).c, ['A..B....'], 'AB');
    expect([gets(b, 'B', 'frightened'), gets(b, 'A', 'poisoned', 4), gets(b, 'A', 'frightened'), gets(b, 'A', 'frightened')]).toEqual([true, true, false, true]);
  });
  it('jny.sun-drowned.19 (15427): 4c off one Ironworks action, and off nothing else', () => {
    const t = home('sun-drowned', 19);
    expect(prices(t, 'town.masterwork-upgrade', 9)).toEqual(['Buried Armoury: 5c', 'The full price: 9c']);
    expect([prices(t, 'town.cleanse-affliction', 3), prices(t, 'town.research-power', 6)]).toEqual([[], []]);
    withAction('town.masterwork-upgrade', 9, () => { const t = home('sun-drowned', 19); t.say('town.masterwork-upgrade', 'mod0'); expect(t.p().coins).toBe(15); expect(prices(t, 'town.masterwork-upgrade', 9)).toEqual([]); });
  });
  it('jny.sun-drowned.20 (15428): 5c and a random Tier 1 Scroll, arcane or divine', () => {
    const t = home('sun-drowned', 20, { more: [[2, 1], [20, 1]] }), u = home('sun-drowned', 20, { more: [[2, 2], [20, 2]] });
    expect([t.p().coins, t.p().storage]).toEqual([25, [{ e: 'scr.arcane.t1.scroll-of-arcane-salvo', q: 1 }]]);
    expect(u.p().storage).toEqual([{ e: 'scr.divine.t1.scroll-of-bless', q: 1 }]);
  });
});

describe('Mire', () => {
  it('jny.mire.1 (15434): one random Hero begins with 1d4 HP lost and Poisoned [d6]', () => {
    const t = next(home('mire', 1, { more: [[2, 1], [4, 4]] }));
    expect(lost(t)).toEqual([4, 0]);
    expect(conds(t)).toEqual([{ k: 'cond', c: 'poisoned', d: 6, until: 'own', u: 0, ent: 'jny.mire.1' }]);
    // It is a Poisoned like any other, and does not end with the first activation by itself.
    expect(arena(t.c, ['A..B....'], 'AB').u('A').cond).toMatchObject([{ c: 'poisoned', d: 6 }]);
    const low = next(home('mire', 1, { more: [[2, 1], [4, 4]], pre: (c) => { c.parties[0].heroes[0].hero.hpMax = 2; } }));
    expect(low.state().units[0].hp).toBe(1);
  });
  it('jny.mire.2 (15435): 3 TAP instead of 4', () => { expect(home('mire', 2).p().town!.tap).toBe(3); });
  it('jny.mire.3 (15436): 1 Antitoxin, and a chosen Hero ignores the first Poisoned or Bleeding', () => {
    const t = home('mire', 3);
    expect(t.p().storage).toMatchObject([{ e: 'pot.t1.antitoxin', q: 1 }]);
    const b = arena(next(t.say('h2')).c, ['A..B....'], 'AB');
    expect([gets(b, 'B', 'burning'), gets(b, 'B', 'bleeding'), gets(b, 'B', 'poisoned', 4), gets(b, 'A', 'bleeding')]).toEqual([true, false, true, true]);
  });
  it('jny.mire.4 (15437): 2c, and Advantage for a chosen Hero on the first DEX or STR Check to cross water', () => {
    const t = home('mire', 4);
    expect(t.p().coins).toBe(22);
    const b = arena(next(t.say('h1')).c, ['~~~~....', '~A~B....', '~~~~....'], 'AB', [[1, 1, TAG.shallow], [3, 1, TAG.shallow]]);
    // No other ability, no other Check, and nobody else.
    expect([dice(b, 'A', 'INT', 'terrain'), dice(b, 'A', 'STR'), dice(b, 'B', 'STR', 'terrain')]).toEqual([1, 1, 1]);
    expect(dice(b, 'A', 'STR', 'terrain')).toBe(2);
    expect(dice(b, 'A', 'DEX', 'slip')).toBe(1);
  });
  it('jny.mire.4 (15437): on dry ground it is not used up', () => {
    const b = arena(next(home('mire', 4).say('h1')).c, ['A..B....'], 'AB', [[5, 5, TAG.deep]]);
    expect(dice(b, 'A', 'DEX', 'slip')).toBe(1);
    b.set((s) => { s.units[0].sq = b.sq(5, 5); });
    // In Deep Water a swimmer has Disadvantage (927): the Advantage is there all the same.
    expect(dice(b, 'A', 'DEX', 'slip')).toBe(2);
  });
  it('jny.mire.4 (15437): a Jump across water counts, and a Jump across a dry pit does not', () => {
    const jump = (gap: string): string[] => {
      const b = arena(next(home('mire', 4).say('h1')).c, [`A${gap}...B`, `.${gap}....`, `.${gap}....`], 'AB'), n = b.evs('check').length;
      b.free().start('A');
      b.run((g) => { g.push('move', { u: b.id('A'), mode: 'walk', path: [[b.sq(3, 0), 'j']], max: 60, move: true }); });
      const e = b.evs('check').slice(n) as unknown as { adv?: string[] }[];
      expect(e).toHaveLength(1);
      return e[0].adv ?? [];
    };
    expect(jump('==')).toEqual(['Salttide Tribute Coins']);
    expect(jump('oo')).toEqual([]);
  });
  it('jny.mire.5 (15438): in competitive play the party wins the Setup Roll-off, and two such wins cancel', () => {
    const go = (a: number, b: number, ea = 5): unknown => battleOf(rivals(6, a, b).dice([6, 1], [6, 1], [10, ea], [10, 5]).to('battle').c).setup.carried?.rolloff;
    expect([go(5, 10), go(10, 5), go(5, 5)]).toEqual([0, 1, undefined]);
    // Lost and Delayed gives it to the other party: the two cancel (15261, 11078).
    expect(go(5, 10, 4)).toBeUndefined();
  });
  it('jny.mire.5 (15438): in solo play one more Core Scenario of the Climate is rolled, and the party chooses', () => {
    const t = home('mire', 5).say('end').dice([6, 3, 'Core Scenario'], [6, 5, 'Core Scenario'], [10, 5, 'Event']).to('party').say(['h1', 'h2'], 'greenmark');
    expect(t.q.options.map((o) => o.id)).toEqual(['scn.greenmark-3', 'scn.greenmark-5']);
    t.say('scn.greenmark-5');
    expect([t.c.adv!.scenario, t.left, battleOf(t.c).setup.carried]).toEqual(['scn.greenmark-5', 0, undefined]);
  });
  it('jny.mire.6 (15439): one random Hero is Weakened until the end of their first activation', () => {
    const b = arena(next(home('mire', 6, { more: [[2, 2]] })).c, ['A..B....'], 'AB');
    expect([b.u('A').cond, b.u('B').cond.map((x) => x.c)]).toEqual([[], ['weakened']]);
    b.start('B').end();
    expect(b.u('B').cond).toEqual([]);
  });
  it('jny.mire.7 (15440): one random consumable from Storage, one of a pile, and nothing that a Hero carries', () => {
    const t = home('mire', 7, { more: [[3, 3]], pre: (c) => { const p = c.parties[0]; p.storage = [{ e: 'wpn.longsword', q: 1 }, { e: 'pot.t1.antitoxin', q: 1 }, { e: 'pot.t1.healing-potion', q: 2 }]; p.heroes[0].hero.items = [{ e: 'pot.t1.antitoxin', q: 1 }]; } });
    expect(t.p().storage).toEqual([{ e: 'wpn.longsword', q: 1 }, { e: 'pot.t1.antitoxin', q: 1 }, { e: 'pot.t1.healing-potion', q: 1 }]);
    expect([t.p().coins, t.m('h1').hero.items.length]).toEqual([20, 1]);
  });
  it('jny.mire.7 (15440): 1c if there is none in Storage, and nothing from an empty Treasury', () => {
    const t = home('mire', 7, { pre: (c) => { c.parties[0].storage = [{ e: 'wpn.longsword', q: 1 }]; c.parties[0].heroes[0].hero.items = [{ e: 'pot.t1.antitoxin', q: 1 }]; } });
    expect([t.p().coins, t.p().storage.length, t.m('h1').hero.items.length]).toEqual([19, 1, 1]);
    expect(home('mire', 7, { pre: (c) => { c.parties[0].coins = 0; } }).p().coins).toBe(0);
  });
  it('jny.mire.8 (15441): a chosen Hero begins with 1 Luck Point more, 1 above the maximum and no further', () => {
    const t = home('mire', 8).say('h2');
    expect(luck(next(t))).toEqual([0, 1]);
    // A Moment of Rest for the same Hero adds nothing on top.
    const u = home('mire', 8).say('h2').say('end').dice([6, 3], [10, 7]).to('party').say(['h1', 'h2'], 'greenmark', 'h2');
    expect(luck(u)).toEqual([0, 1]);
  });
  it('jny.mire.9 (15442): 1 Antitoxin and 1 Healing Potion', () => { expect(home('mire', 9).p().storage).toEqual([{ e: 'pot.t1.antitoxin', q: 1 }, { e: 'pot.t1.healing-potion', q: 1 }]); });
  it('jny.mire.10 (15443): no effect', () => { const t = home('mire', 10); expect([t.p().coins, t.p().next, t.p().mods, t.p().storage]).toEqual([20, [], [], []]); });
  it('jny.mire.11 (15444): one more Random Monster Group in the next adventure', () => { expect(battleOf(next(home('mire', 11)).c).opts.variants).toEqual(['groups:1']); });
  it('jny.mire.12 (15445): Advantage for a chosen Hero on the first INT or SPI Check, a Casting Check included', () => {
    const c = next(home('mire', 12).say('h2')).c, b = arena(c, ['A..B....'], 'AB');
    expect([dice(b, 'B', 'STR'), dice(b, 'A', 'INT'), dice(b, 'B', 'SPI'), dice(b, 'B', 'INT')]).toEqual([1, 1, 2, 1]);
    const d = arena(c, ['A..B....'], 'AB');
    expect([dice(d, 'B', 'INT', 'cast'), dice(d, 'B', 'SPI')]).toEqual([2, 1]);
  });
  it('jny.mire.13 (15446): a random Hero who fails a STR Check has 1 Wound, and Town removes it for Coins and 0 TAP', () => {
    const t = home('mire', 13, { more: [[2, 2], [20, 1, 'STR Check']], win: [(u) => { u('h1').wounds = 1; u('h2').luck = 0; }] });
    expect([t.m('h1').hero.wounds, t.m('h2').hero.wounds]).toEqual([1, 1]);
    // The free visit is for whoever fell ill, and 6c at Level 1 are paid.
    t.say('town.chirurgeons-care', 'h1');
    expect([t.p().town!.tap, t.p().coins]).toEqual([3, 14]);
    t.say('town.chirurgeons-care', 'h2');
    expect([t.p().town!.tap, t.p().coins, t.m('h2').hero.wounds]).toEqual([3, 8, 0]);
  });
  it('jny.mire.13 (15446): once, only in this Town Phase, and nothing at all after a passed Check', () => {
    const t = home('mire', 13, { more: [[2, 2], [20, 1, 'STR Check']], win: [(u) => { u('h2').wounds = 1; u('h2').luck = 0; }] });
    expect(t.m('h2').hero.wounds).toBe(2);
    t.say('town.chirurgeons-care', 'h2');
    t.say('town.chirurgeons-care', 'h2');
    expect(t.p().town!.tap).toBe(3);
    const u = home('mire', 13, { more: [[2, 2], [20, 20, 'STR Check']] });
    expect([u.m('h2').hero.wounds, u.p().mods]).toEqual([0, []]);
  });
  it('jny.mire.13 (15446): with no TAP left the Chapel is still open, and only for the Hero who fell ill', () => {
    const t = home('mire', 13, { more: [[2, 2], [20, 1, 'STR Check']], win: [(u) => { u('h1').wounds = 1; u('h2').luck = 0; }] }).set((c) => { c.stack[c.stack.length - 1].v = { side: 0 }; c.parties[0].town!.tap = 0; }).run(() => {});
    expect(check(t.c, 'town.chirurgeons-care')).toBeNull();
    t.say('town.chirurgeons-care');
    expect(check(t.c, 'h1')).toMatch(/It takes 1 TAP/);
    t.say('h2');
    expect([t.m('h2').hero.wounds, t.p().town!.tap]).toEqual([0, 0]);
    expect(check(t.c, 'town.chirurgeons-care')).toMatch(/It takes 1 TAP/);
  });
  it('jny.mire.13 (15446): a third Wound kills, with a record that is retained, and nothing is left for the Chapel', () => {
    const t = home('mire', 13, { more: [[2, 2], [20, 1, 'STR Check']], win: [(u) => { u('h2').wounds = 2; u('h2').luck = 0; }] });
    expect(t.p().heroes.map((m) => m.hero.id)).toEqual(['h1']);
    expect(t.p().dead.map((d) => d.m.hero.id)).toEqual(['h2']);
    expect(t.p().mods).toEqual([]);
  });
  it('jny.mire.14 (15447): one Tier 1 or Tier 2 potion at half its price, for Storage, never to be sold', () => {
    const t = home('mire', 14), l = t.q.options.filter((o) => o.id !== 'none');
    expect(l.every((o) => o.id.startsWith('pot.'))).toBe(true);
    expect(new Set(l.map((o) => db.potions.get(o.id).tier))).toEqual(new Set([1, 2]));
    const price = db.potions.get('pot.t1.healing-potion').cost!;
    t.say('pot.t1.healing-potion');
    expect([t.p().coins, t.p().storage, t.q.at]).toEqual([20 - Math.ceil(price / 2), [{ e: 'pot.t1.healing-potion', q: 1, noSale: 1 }], 'town.act']);
    const poor = home('mire', 14, { pre: (c) => { c.parties[0].coins = 0; } });
    expect(poor.q.options.filter((o) => !o.no).map((o) => o.id)).toEqual(['none']);
  });
  it('jny.mire.15 (15448): 1 Holy Water and 1c', () => { const t = home('mire', 15); expect([t.p().coins, t.p().storage]).toEqual([21, [{ e: 'gear.holy-water', q: 1 }]]); });
  it('jny.mire.16 (15449): up to 2 chosen Heroes may deploy 2" farther forward', () => {
    const t = next(home('mire', 16));
    expect(battleOf(t.c).setup.carried).toEqual({ forward: [{ side: 0, ent: 'jny.mire.16', n: 2, v: 2 }] });
    // For one adventure.
    t.dice([20, 10, 'Journey']).set((c) => { c.adv!.climate = 'mire'; }).win();
    expect(t.p().next).toEqual([]);
  });
  it('jny.mire.17 (15450): +1 on the Initiative roll of Round 1, once for the party, and not for the other one', () => {
    const b = arena(next(home('mire', 17)).c, ['A..B....'], 'AB');
    expect([1, 2].map((round) => bonus({ ...b.s, round }, 0))).toEqual([1, 0]);
    const r = rivals(6, 10, 17).dice([6, 1], [6, 1], [10, 5], [10, 5]).to('battle'), c = arena(r.c, ['AB....CD'], 'ABCD'), one = { ...c.s, round: 1 };
    expect([bonus(one, 0), bonus(one, 1)]).toEqual([0, 1]);
  });
  it('jny.mire.18 (15451): 4c off one paid Chapel service, whatever the SPI Check brings', () => {
    const t = home('mire', 18, { more: [[2, 1], [20, 20, 'SPI Check']] });
    expect(prices(t, 'town.cleanse-affliction', 3)).toEqual(['Rot-God Idol: 0c', 'The full price: 3c']);
    expect([prices(t, 'town.research-power', 6), t.p().next]).toEqual([[], []]);
  });
  it('jny.mire.18 (15451): a failed SPI Check: Frightened of the nearest enemy until the end of the first activation', () => {
    const t = home('mire', 18, { more: [[2, 1], [20, 1, 'SPI Check']], win: [(u) => { u('h1').luck = 0; }] });
    expect(t.p().mods).toHaveLength(1);
    expect(conds(next(t))).toEqual([{ k: 'cond', c: 'frightened', u: 0, ent: 'jny.mire.18' }]);
    const go = Camp.at('rival', [1, 1], (c) => { c.parties[0].next = structuredClone(t.p().next); }, [6, 1], [6, 1], [10, 5], [10, 5]);
    const b = arena(go.c, ['A.C..B.D'], 'ABCD');
    expect(b.u('A').cond).toMatchObject([{ c: 'frightened', of: 2 }]);
    b.start('A').end();
    expect(b.u('A').cond).toEqual([]);
  });
  it('jny.mire.19 (15452): the battle is told that the party may ignore the first reinforcement', () => {
    expect(battleOf(next(home('mire', 19)).c).setup.carried).toEqual({ ferry: [{ side: 0, ent: 'jny.mire.19', n: 1 }] });
  });
  it('jny.mire.20 (15453): 4c and a random Tier 1 Scroll', () => {
    const t = home('mire', 20, { more: [[2, 2], [20, 1]] });
    expect([t.p().coins, t.p().storage]).toEqual([24, [{ e: 'scr.divine.t1.scroll-of-cure-wounds', q: 1 }]]);
  });
});
