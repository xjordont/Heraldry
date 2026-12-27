// What the game says when it matters most: the report that counts as the battle does, the terms of the Triumph Finale, the usual round with the dead, and the choices it makes for a new Hero.
import { beforeAll, describe, expect, it } from 'vitest';
import { Camp } from '../../src/campaign/bench.ts';
import { decide, openCampaign, type Campaign } from '../../src/campaign/index.ts';
import type { Db } from '../../src/data/load.ts';
import { cloneState } from '../../src/engine/clone.ts';
import type { State } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { briefing, facts, leaving } from '../../src/game/brief.ts';
import { newGame } from '../../src/engine/index.ts';
import { openRules } from '../../src/game/campaign.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import * as R from '../../src/game/roster.ts';
import { lastOut } from '../../src/game/tasks.ts';
import { usual } from '../../src/game/town.ts';
import { picker } from '../../src/ai/random.ts';
import { priceOf } from '../../src/scenarios/data.ts';
import { account, SCN } from '../../src/scenarios/index.ts';
import { verdict } from '../../src/scenarios/judge.ts';
import { printed } from '../../src/setup/heroes.ts';
import { misfits } from '../../src/setup/party.ts';
import { setDb } from '../../src/ui/book.ts';
import { ending } from '../../src/ui/campaign/words.ts';
import { ready, Table } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); setDb(db); openRules(db); expect(openCampaign(db)).toEqual([]); });
type Party = Campaign['parties'][0];

describe('the report counts Coin Value as the battle does (3458)', () => {
  const POTION = { e: 'pot.t1.healing-potion', q: 1 };
  /** The battle as if its last round had ended with these Coins and items. */
  const ended = (coins: { n: number; kind?: string; items?: (typeof POTION)[] }[][]) => {
    const p = makePlan(db, { from: 'skirmish', seed: 7, scenario: 'scn.greenmark-3', mode: 'pvpve', size: 2, variants: ['auto-setup'] }), s = cloneState(begin(p).state);
    s.phase = 'end'; s.round = SCN.scenarios.get('scn.greenmark-3')!.rounds;
    s.parties = s.parties.map((x, i) => ({ ...x, name: ['Grey Pennon', 'Split Crown'][i] })) as never;
    coins.forEach((l, i) => { (s.parties[i]!.coins as unknown[]).push(...l.map((c) => ({ why: c.items ? 'Treasure' : 'Mule Train', kind: 'loot', banked: false, ...c, ...(c.items ? { worth: c.items.reduce((n, it) => n + priceOf(it as never) * it.q, 0) } : {}) }))); });
    s.stack = [{ op: 'test:idle', step: 0, v: {} }] as never;
    const t = new Table(s, {}).run((g) => verdict(g, true));
    return { s: t.s, r: briefing(db, t.s, p, []).report! };
  };
  const total = (l: { n: number }[]): number => l.reduce((n, x) => n + x.n, 0);
  it('names every looted item with its price, for both sides, and its totals are those of the battle screen', () => {
    const price = priceOf(POTION as never), { s, r } = ended([[{ n: 10 }, { n: 2, items: [POTION, { ...POTION }] }], [{ n: 12 }, { n: 0, items: [POTION] }]]);
    expect(price).toBeGreaterThan(0);
    expect([total(r.coins), total(r.theirs!)]).toEqual([account(s, 0), account(s, 1)]);
    expect(r.coins).toContainEqual({ n: 2 * price, why: '2 × Healing Potion, at the list price', item: true });
    expect(r.theirs).toContainEqual({ n: price, why: 'Healing Potion, at the list price', item: true });
    expect(r.lines[0]).toBe(`Grey Pennon finished with **${12 + 2 * price}c** (12c in Coins, and ${2 * price}c in items), and Split Crown with **${12 + price}c** (12c in Coins, and ${price}c in items). A looted item counts toward Coin Value at its list price.`);
    // The Coins alone are level, and the items decide.
    expect(s.over!.winner).toBe(0);
    expect(r.lines[1]).toMatch(new RegExp(`^Grey Pennon won by ${price}c\\. Their Coin Value came from .*for the looted 2 × Healing Potion`));
    expect(r.rival).toContain(`Their ${12 + price}c: 12c for Mule Train, and ${price}c for the looted Healing Potion.`.replace(', and', ' and'));
  });
  it('whoever has fewer Coins and more Coin Value has not won "though not with the most Coins"', () => {
    const { s, r } = ended([[{ n: 3, items: [POTION, POTION, POTION] }], [{ n: 5 }]]), all = r.lines.join(' ');
    expect(s.over!.winner).toBe(0);
    expect(all).toContain(`Grey Pennon won by ${account(s, 0) - account(s, 1)}c.`);
    expect(all).not.toMatch(/though not/);
  });
  it('a level Coin Value is told as it stands, and not by the Coins', () => {
    const price = priceOf(POTION as never), { r } = ended([[{ n: 0, items: [POTION] }], [{ n: price }]]);
    expect(r.lines.join(' ')).toMatch(new RegExp(`(?:Both sides have|Both have) ${price}c`));
  });
  it('names the party that defeated the Monsters', () => {
    const p = makePlan(db, { from: 'skirmish', seed: 7, scenario: 'scn.greenmark-3', mode: 'pvpve', size: 2, variants: ['auto-setup'] }), s = cloneState(begin(p).state);
    s.over = { winner: 0, grade: 'win', why: 'Round 6 is over.', coins: [2, 1] } as never;
    const r = briefing(db, s, p, Array.from({ length: 8 }, () => ({ k: 'slew', side: 1, r: 1 })) as never).report!;
    expect(r.rival).toContain(`${s.parties[1]!.name} defeated 8 Monsters.`);
    expect(r.rival).not.toMatch(/They defeated/);
  });
});

describe('the Triumph Finale (15799, 15875, 15877)', () => {
  const GOAL = 'tobj.the-moving-storm';
const p = { scenario: GOAL, mode: 'pve', size: 2, parties: [{ name: 'Last Road', heroes: [] }] } as never as Plan;
  const finale = () => ({ p, s: cloneState(newGame({ seed: 5, mode: 'pve', profile: 'core', scenario: GOAL, size: 2, weather: 'none', variants: ['ground:scn.ashlands-5', 'boss:mon.the-last-colossus', 'sec:none', 'auto-setup'] } as never, { parties: [{ side: 0, name: 'Last Road', heroes: ['hero.basic.ironscar', 'hero.basic.hearthbell'].map((h) => printed(db, h)), leader: 0 }] } as never).state) });
  /** The Boss is slain, so the North edge is open (15871). */
  const open = (s: State): State => { for (const u of s.units) if (u.mon?.boss) { u.hp = 0; u.at = 'dead'; } return s; };
  it('says in the briefing, and in both ways to give up, that it costs the campaign', () => {
    const f = facts(db, GOAL, 'pve').find((x) => x.head === 'If the party leaves early')!;
    expect(f.text).toMatch(/the \*\*Triumph Finale\*\* is lost, and the campaign ends in defeat/);
    expect(f.text).not.toMatch(/keeps/);
    // Before the way out opens nobody can leave at all (14820, R-58), and to concede costs the same.
    const { p, s } = finale(), shut = leaving(s, p);
    expect(shut.withdraw).toEqual({ no: 'No way out is open yet', text: '' });
    expect(shut.concede.text).toContain('the campaign ends in defeat'); expect(shut.concede.text).not.toMatch(/keep only|costs less|Catastrophe/);
    const l = leaving(open(s), p);
    for (const t of [l.withdraw!.text, l.concede.text]) { expect(t).toContain('the campaign ends in defeat'); expect(t).not.toMatch(/keep only|costs less|Catastrophe/); }
    // An ordinary adventure keeps its own terms.
    expect(facts(db, 'scn.ashlands-5', 'pve').find((x) => x.head === 'If the party leaves early')!.text).toMatch(/keeps only what the Heroes carried/);
  });
  it('says it to the last Hero who would leave, and in the report', () => {
    const { p, s } = finale(), [a, ...rest] = s.parties[0]!.heroes;
    for (const u of rest) s.units[u].at = 'escaped';
    expect(lastOut(s, a)).toMatch(/^\*\*This loses the Triumph Finale, and the campaign with it\*\*/);
    s.over = { winner: -1, grade: 'withdrawal', why: 'Every Hero who still stood has left the battlefield.', coins: [0, 0] } as never;
    const r = briefing(db, s as State, p, []).report!;
    expect(r.grade).toBe('Defeat');
    expect(r.lines.join(' ')).toContain('the campaign ends in defeat');
    expect(r.lines.join(' ')).not.toMatch(/keeps only/);
  });
  it('the last page gives the reason, and not that nobody is left', () => {
    const c = { over: { winners: [], why: '' }, adv: { finale: {} }, parties: [{ name: 'Last Road', heroes: [{}], graves: [], dead: [] }] } as never as Campaign;
    expect(ending(c)).toBe('Last Road have lost the Triumph Finale.');
    expect(ending({ ...c, adv: {} } as never)).toBe('Last Road have nobody left to send.');
  });
});

describe('the usual round and the dead (15494)', () => {
  /** In Town with these Levels: the Heroes of `dead` have died, the first ones in the list. */
  const town = (mode: 'solo' | 'rival', lvl: number[], dead: number[], coins: number): Camp => {
    const t = Camp.at(mode, lvl, undefined, ...(mode === 'solo' ? [[6, 1, 'Core Scenario'], [10, 5, 'Event']] : [[6, 1], [6, 1], [10, 5], [10, 5]]) as never[]), ids = (x: string): string[] => lvl.map((_, i) => `${x}${i + 1}`);
    if (mode === 'solo') t.go(...ids('h')).say('greenmark').dice([20, 10, 'Journey']).win();
    else { if (t.q.at === 'party') t.go(...ids('h')).go(...ids('r')); t.dice([20, 10, 'Journey'], [20, 10, 'Journey']).win(); }
    return t.run(({ c }) => {
      const p = c.parties[0] as Party; p.coins = coins; p.storage = [];
      for (const m of p.heroes) m.hero.items = m.hero.items.filter((x) => x.slot && x.e.startsWith('wpn.'));
      for (const i of dead) { const m = p.heroes.find((x) => x.hero.id === `h${i}`)!; p.heroes = p.heroes.filter((x) => x !== m); m.hero.wounds = 3; m.hero.items = []; p.dead.push({ m, adv: c.n, why: 'test' } as never); }
    });
  };
  const plan = (t: Camp) => usual(t.c, 5, [], async () => {});
  for (const mode of ['solo', 'rival'] as const) it(`${mode}: the dearest one whom the Treasury can pay for comes back, when a dearer one is out of reach`, () => {
    const t = town(mode, [3, 2, 1, 1], [1, 2, 3], 17), x = decide(t.c, { seed: 5 });
    expect(x).toMatchObject({ answer: 'town.resurrection' });
    expect(x.why).toContain(t.p().dead.find((d) => d.m.hero.id === 'h2')!.m.hero.name);
    t.say(x.answer);
    if (t.q.at === 'town.hero') t.say(decide(t.c, { seed: 5 }).answer);
    expect([t.p().heroes.some((m) => m.hero.id === 'h2'), t.p().coins]).toEqual([true, 1]);
  });
  it('names and saves them in one press', async () => {
    const t = town('solo', [3, 1, 1], [1, 2], 15), u = await plan(t);
    expect(u.lines[0]).toMatchObject({ key: 'town.resurrection|h2', coins: 8 });
    expect(u.then!.parties[0].heroes.map((m) => m.hero.id)).toContain('h2');
  });
  it('with nobody alive a return comes first, and then a recruit is offered in place of "nothing else"', async () => {
    const a = await plan(town('solo', [2, 3, 1], [1, 2, 3], 19));
    expect(a.lines[0].key).toBe('town.resurrection|h1');
    // Too dear, all of them: the round spends nothing, and says what is left to do.
    const t = town('solo', [2, 3], [1, 2], 12), b = await plan(t);
    expect(b.coins).toBe(12);
    expect(b.why).toBe('Nobody is left to send, and the Treasury can still sign on a recruit for 10c.');
    expect(decide(t.c, { seed: 5 }).answer).toBe('town.recruit-hero');
    // Struck out by the player: it is still said.
    const c = await usual(town('solo', [2, 3], [1, 2], 19).c, 5, ['town.resurrection|h1'], async () => {});
    expect(c.why).toMatch(/can still bring back .+ for 16c, or sign on a recruit for 10c\.$/);
    expect((await plan(town('solo', [2, 3], [1, 2], 4))).why).toMatch(/nothing else|Nothing else/i);
  });
});

describe('a new Hero', () => {
  const step = (m: R.Making, l: [string, string[]][]): R.Making => l.reduce((x, [id, ids]) => R.answer(db, x, id, ids), m);
  it('gets no Talent that does nothing with their gear, by "Choose for me" on the page of Talents and Equipment', () => {
    for (const [anc, bg, cls] of [['anc.dwarf', 'bg.sailor', 'cls.rogue'], ['anc.elf', 'bg.hermit', 'cls.ranger'], ['anc.orc', 'bg.soldier', 'cls.fighter']]) for (let i = 1; i <= 25; i++) {
      let m = R.chooseRest(db, step(R.start(`w.${i}`), [['anc', [anc]], ['bg', [bg]], ['cls', [cls]]]), picker(i), (q) => q.step < 5);
      m = R.chooseRest(db, m, picker(i * 7), (q) => q.step >= 5);
      const h = R.view(db, m).hero;
      expect([cls, i, h && misfits(db, h).filter((x) => / needs /.test(x))]).toEqual([cls, i, []]);
    }
  });
  it('the line of the Pauper says what the roll does (2570)', () => {
    const rule = (id: string): string => R.ruleInShort(String((db.backgrounds.get(id) as unknown as { rule: string }).rule)).replace(/\*/g, '');
    expect(rule('bg.pauper')).toMatch(/roll 1d6\. On 4.6, remain at 1 HP instead\.$/);
    expect(rule('bg.sailor')).toMatch(/water, ice, or weather\.$/);
  });
});
