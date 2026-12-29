// The rival of a campaign (src/campaign/rival.ts), what the Grand Hall tells about it (rumours.ts), and tools/campaign.ts. The numbers in brackets are lines of the book.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { audit, Camp } from '../../src/campaign/bench.ts';
import { advance, check, decide, openCampaign, rumours, type Campaign, type Roll } from '../../src/campaign/index.ts';
import { MISSED } from '../../src/campaign/rival.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { STYLES, type Style } from '../../src/setup/party.ts';
import { picker } from '../../src/ai/random.ts';
import { report } from '../../src/campaign/battle.ts';
import { begin, faults, live, standIn, summary, taleOf } from '../../tools/campaign.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); });
type Party = Campaign['parties'][0];
const home = (n = 10): Roll => [20, n, 'Journey'], mind = { seed: 5 };
/** A solo party in Town, after a quiet adventure: Journey 10 of the Greenmark is quiet. */
const town = (lvl: number[], f: (p: Party) => void = () => {}): Camp => Camp.at('solo', lvl, (c) => f(c.parties[0])).dice([6, 1, 'Core Scenario'], [10, 5, 'Event']).go(...lvl.slice(0, 4).map((_, i) => `h${i + 1}`)).say('greenmark').dice(home()).win();
/** Party 0 of a rival campaign in Town. */
const race = (lvl: number[], f: (c: Campaign) => void = () => {}): Camp => {
  const t = Camp.at('rival', lvl, f, [6, 1], [6, 1], [10, 5], [10, 5]);
  if (t.q.at === 'party') t.go(...lvl.slice(0, 4).map((_, i) => `h${i + 1}`)).go(...lvl.slice(0, 4).map((_, i) => `r${i + 1}`));
  return t.dice(home(), home()).win();
};
const says = (t: Camp, seed = mind.seed) => { const x = decide(t.c, { seed }); expect(check(t.c, x.answer)).toBeNull(); return x; };
/** Follows the bot until it leaves Town: every action of the Town Phase, in order. */
const visit = (t: Camp): string[] => {
  const out: string[] = [];
  t.free();
  for (let i = 0; i < 300 && t.c.phase === 'town' && t.q.side === 0; i++) { const at = t.q.at, x = says(t); if (at === 'town.act') out.push(typeof x.answer === 'string' ? x.answer : (x.answer as { order: string }).order); t.say(x.answer); if (at === 'town.act' && x.answer === 'end') return out; }
  throw new Error(`Never leaves Town: ${out.join(' ')}`);
};
/** Everything that a rival may not know, turned upside down. */
const disguise = (c: Campaign, me: number): Campaign => {
  const x = structuredClone(c), foe = x.parties[1 - me];
  x.seed = 99; (x.rng as unknown as Record<string, number>)[Object.keys(x.rng)[0]] = 12345; if (x.adv) x.adv.seed = 77;
  foe.coins = 999; foe.storage = [{ e: 'wpn.longsword', q: 3 }]; foe.goods = []; foe.next = []; foe.mods = []; foe.boons = []; foe.x = { commission: 1 } as never; foe.style = 'hexers';
  x.log = x.log.filter((e) => e.side === me || e.pub);
  return x;
};
/** The first `n` adventures of a rival campaign. */
function run(seed: number, n: number, see: (c: Campaign) => void): Campaign {
  let c = begin(taleOf(seed, 'rival', true));
  while (!c.over && c.n <= n) {
    if (c.ask!.k === 'battle') { c = report(c, standIn(c, picker(seed * 100 + c.n))).state; continue; }
    see(c);
    const x = decide(c, mind); expect([c.ask!.at, check(c, x.answer)]).toEqual([c.ask!.at, null]);
    expect(x.why).toMatch(/^[A-Z0-9][^\u2013\u2014\u2018\u2019\u201c\u201d\u2026]*[.?!]$/);
    c = advance(c, x.answer).state;
    expect(faults(db, c)).toEqual([]);
  }
  return c;
}

describe('the rival between the battles', () => {
  it('camp-bot: three adventures of a rival campaign: every answer is legal, is the same whatever the rival may not know, and does not depend on what was asked before', () => {
    MISSED.length = 0;
    const seen: { c: Campaign; a: string }[] = [];
    run(2, 3, (c) => { const was = JSON.stringify(c), a = JSON.stringify(decide(c, mind)); expect(JSON.stringify(c)).toBe(was); if (seen.length % 4 === 0) expect(JSON.stringify(decide(disguise(c, c.ask!.side), mind))).toBe(a); seen.push({ c, a }); });
    expect(seen.length).toBeGreaterThan(60); expect(new Set(seen.map((x) => x.c.ask!.side)).size).toBe(2);
    for (const x of [...seen].reverse().filter((_, i) => i % 3 === 0)) expect(JSON.stringify(decide(structuredClone(x.c), mind))).toBe(x.a);
    expect(MISSED).toEqual([]);
  }, 240_000);
  it('camp-bot: it never answers for a battle, and its own seed decides what is a matter of taste', () => {
    const t = Camp.at('solo', [1, 1], undefined, [6, 1, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2'); expect(t.q.at).toBe('climate');
    expect(new Set(Array.from({ length: 12 }, (_, i) => says(t, i).answer)).size).toBeGreaterThan(2);
    t.say('greenmark').to('battle'); expect(() => decide(t.c, mind)).toThrow(/between the battles/);
  });
  it('rule.11-2-4 (15494): a dead Hero comes before everything else, as long as the Treasury can pay 8c for each Level', () => {
    const f = (coins: number): Camp => town([3, 3, 3], (p) => { p.coins = coins; }).run(({ c }) => { const p = c.parties[0], m = p.heroes.pop()!; m.hero.wounds = 3; p.dead.push({ m, at: c.n, adv: c.n, why: 'test', ent: 'rule.11-2-3.step-2-resolve-the-fallen' } as never); });
    const a = f(100), x = says(a); expect(x).toMatchObject({ answer: 'town.resurrection', why: 'Cedar is lost for good unless the Chapel acts now.' });
    a.say(x.answer); if (a.q.at === 'town.hero') a.say(says(a).answer); expect([a.p().coins, a.m('h3').hero.wounds]).toEqual([76, 1]);
    expect(says(f(23)).answer).not.toBe('town.resurrection');
  });
  it('rule.11-2-4 (15493): whoever has 2 Wounds sees the Chirurgeon before anybody trains', () => {
    const l = visit(town([2, 2, 2], (p) => { p.coins = 40; p.heroes[1].hero.wounds = 2; })); expect(l).toContain('town.chirurgeons-care'); expect(l.indexOf('town.chirurgeons-care')).toBeLessThan((l.indexOf('town.train') + 99) % 99);
  });
  it('rule.11-1-5 (15660): the fifth Component comes before training, and when the other party has four, no Coin goes into a Level any more', () => {
    const four = ['comp.the-vault', 'comp.the-armoury', 'comp.the-war-room', 'comp.the-undercroft'], price = db.campaignTables.componentCost.find((x) => x.done === 4)!.cost;
    const x = says(race([4, 4], (c) => { c.parties[0].comps = [...four]; c.parties[0].coins = price; })); expect(x.answer).toMatch(/^comp\./); expect(x.why).toBe('The fifth Component completes the Stronghold.');
    const foe = (n: number): string[] => visit(race([2, 2], (c) => { c.parties[1].comps = four.slice(0, n); c.parties[0].coins = 60; }));
    expect(foe(0)).toContain('town.train'); expect(foe(4)).not.toContain('town.train');
  });
  it('rule.11-1-5.retire (15179): a Hero retires only when the payout is all that the fifth Component still needs, and the smallest payout that is enough', () => {
    const price = db.campaignTables.componentCost.find((x) => x.done === 4)!.cost, pay = (n: number): number => db.campaignTables.retirement.find((x) => x.level === n)!.coins, four = ['comp.the-vault', 'comp.the-armoury', 'comp.the-war-room', 'comp.the-undercroft'];
    expect(pay(5)).toBeGreaterThan(pay(3));
    const f = (short: number, comps = four): Camp => race([5, 5, 3], (c) => { c.parties[0].comps = [...comps]; }).set((c) => { const p = c.parties[0]; p.coins = price - short; p.town!.reserve = 0; });
    expect(says(f(pay(3))).answer).toEqual({ order: 'retire', hero: 'h3' });
    expect(says(f(pay(3) + 1)).answer).toMatchObject({ order: 'retire', hero: expect.stringMatching(/^h[12]$/) });
    expect(says(f(pay(5) + 1)).answer).not.toMatchObject({ order: 'retire' });
    expect(says(f(pay(3), four.slice(1))).answer).not.toMatchObject({ order: 'retire' });
  });
  it('rule.11-3 (15651): each style has its own first Component, and pays for it as soon as the Treasury can', () => {
    const first = (style: Style): string => { const t = race([5, 5], (c) => { c.parties[0].style = style; c.parties[0].coins = db.campaignTables.componentCost.find((x) => x.done === 0)!.cost; }); return visit(t).find((x) => x.startsWith('comp.')) ?? 'none'; };
    const l = STYLES.map(first); expect(l).not.toContain('none'); expect(new Set(l).size).toBeGreaterThanOrEqual(4);
  });
  it('camp-bot: a style shows in who is recruited and in what the party prefers to do', () => {
    const cls = STYLES.map((style) => { const t = town([1, 1, 1], (p) => { p.style = style; p.coins = 30; }).run(({ c }) => { c.parties[0].heroes.pop(); }); for (let i = 0; i < 40 && t.q.k !== 'draft'; i++) t.say(says(t).answer); expect(t.q.k).toBe('draft'); return (decide(t.c, mind).answer as { draft: { quick: { cls: string } } }).draft.quick.cls; });
    expect(new Set(cls).size).toBeGreaterThanOrEqual(3);
  });
  it('town.buy-and-sell-goods (2554, 3401, 15482): the bot sells what nobody needs, uses the Merchant once at 75%, and otherwise gets 50%', () => {
    const f = (merchant: boolean): Camp => town([1, 1], (p) => { p.coins = 5; p.storage = [{ e: 'arm.full-plate', q: 1 }]; if (merchant) p.heroes[1].hero.bg = 'bg.merchant'; });
    const t = f(true); t.say('town.buy-and-sell-goods'); const o = t.q.options.find((x) => x.id === 'sell:storage:0')!, half = Number(/(\d+)c/.exec(o.note!)![1]);
    t.say(o.id); expect(t.q.at).toBe('town.rate'); expect(says(t).answer).toBe('merchant'); t.say('merchant');
    const all = db.armours.find('arm.full-plate')!.cost!; expect([half, t.p().coins]).toEqual([Math.floor(all / 2), 5 + Math.floor((all * 3) / 4)]);
    const u = f(false).say('town.buy-and-sell-goods', 'sell:storage:0'); expect(u.p().coins).toBe(5 + Math.floor(all / 2));
  });
  it('rule.11-2-3 (15310): of two Journeys it takes the kinder one, and whoever has the best ability is sent to a Check', () => {
    const two = (a: number, b: number): Camp => Camp.at('solo', [1, 1], (c) => { c.parties[0].comps = ['comp.the-outer-walls']; }).dice([6, 1, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2').say('greenmark').dice(home(a), home(b)).win();
    for (const t of [two(2, 10), two(10, 2)]) { expect(t.q.at).toBe('journey'); expect(says(t).answer).toBe('jny.greenmark.10'); }
    // 15394: one Hero must make a SPI Check. The third has the best SPI, and the others are stronger in everything else.
    const t = Camp.at('solo', [2, 2, 1], (c) => { c.parties[0].heroes.forEach((m, i) => { m.hero.ab = [3, 0, 0, i === 2 ? 3 : 0]; }); }).dice([6, 1, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2', 'h3').say('pale-city').dice(home(11)).win();
    expect(t.q.at).toBe('outcome.who'); expect(says(t)).toEqual({ answer: 'h3', why: 'Cedar has the best SPI for it.' });
  });
});

describe('the rumours at the Grand Hall', () => {
  const words = (c: Campaign, me: 0 | 1): string => rumours(c, me).map((x) => x.text).join(' ');
  it('camp-bot: nothing in a solo campaign, and in a rival one only what is public: the Coins and Storage are told, and no plan changes a word', () => {
    // RC532 15568: "Each party's campaign records are open information. A party need not announce its plans or its pending commission until the Town Phase ends."
    expect(rumours(town([1, 1]).c, 0)).toEqual([]);
    const t = race([2, 2], (c) => { c.parties[1].comps = []; }), was = words(t.c, 0); expect(was).toMatch(/Nobody has heard anything new about/); const x = disguise(t.c, 0), foe = t.c.parties[1]; Object.assign(x.parties[1], { coins: foe.coins, storage: foe.storage }); x.parties[1].x = { ...foe.x, ...x.parties[1].x }; expect(words(x, 0)).toBe(was);
    const held = foe.coins; expect(was).toContain(`holds ${held}c in its Treasury`);
    t.run((k) => { k.coins(1, 500, 'A secret', 'rule.11-2-3.step-2-resolve-the-fallen'); }); expect(words(t.c, 0)).toBe(t.c.phase === 'town' && foe.x.shown ? was : was.replace(`holds ${held}c`, `holds ${held + 500}c`));
  });
  it('camp-bot: a death, a return, and a Component are news once, for the party that hears of them at its next visit', () => {
    const t = race([2, 2]), name = t.p(1).name, id = t.p(1).heroes[0].hero.id, who = t.p(1).heroes[0].hero.name;
    t.run((k) => { k.die(1, id, 'Died in The Whispering Grove', 'rule.11-2-3.step-2-resolve-the-fallen'); });
    // D-4 (owner): what happens in the Town Phase is news when that phase ends, and a death in battle is news at once.
    expect(words(t.c, 0)).not.toContain(`${who} of ${name} died`); t.set((c) => { c.log.at(-1)!.ph = 'battle' as never; });
    expect(rumours(t.c, 0)[0]).toMatchObject({ text: `${who} of ${name} died in The Whispering Grove.`, k: 'death', hero: id }); expect(words(t.c, 1)).not.toContain(who + ' of ' + name);
    // Party 1 builds in its own Town Phase, after party 0 has left: party 0 hears of it one adventure later, and only then.
    const u = race([2, 2]).set((c) => { c.parties[1].coins = 500; }).say('end'); expect(u.q.side).toBe(1); u.say('comp.the-vault'); while (u.q.at !== 'town.act') u.say(says(u).answer);
    expect(u.p(1).comps).toEqual(['comp.the-vault']); const n = db.campaignTables.componentCost.find((x) => x.done === 1)!.cost;
    u.free().say('end').to('town.act', 0); expect(words(u.c, 0)).toContain(`The Vault of ${name} stands. That makes 1 of 5 Components.`); expect(words(u.c, 0)).toContain(`The next would cost them ${n}c.`); expect(words(u.c, 0)).not.toContain('500');
    u.say('end').to('town.act', 0); expect(words(u.c, 0)).not.toContain('That makes 1'); expect(words(u.c, 0)).toContain(`One Component of the 5 in the Stronghold of ${name}.`);
  });
});

describe('tools/campaign.ts', () => {
  it('camp-bot: a whole solo campaign without any written scenario: every battle is a stand-in and is counted, it replays exactly, and it goes on after a stop as if nothing had happened', () => {
    const was = new Map(SCN.scenarios), tale = taleOf(6, 'solo', false);
    SCN.scenarios.clear();
    try {
      const r = live(db, tale)!; expect([r.ok, r.bad, r.missed]).toEqual([true, undefined, undefined]);
      expect(r.end).toBeTruthy(); expect(r.played).toBe(0); expect(Object.values(r.standIns).reduce((a, b) => a + b, 0)).toBe(r.adventures);
      let saved = ''; expect(live(db, tale, { until: 0, keep: (x) => { saved = JSON.stringify(x); } })).toBeNull();
      const again = live(db, tale, { from: JSON.parse(saved) })!; expect([again.print, again.steps, again.acts, again.standIns]).toEqual([r.print, r.steps, r.acts, r.standIns]);
      expect(summary([r])).toMatchObject({ campaigns: 1, bad: 0, battles: { played: 0, quick: 0, standIns: r.adventures } });
    } finally { for (const [k, d] of was) SCN.scenarios.set(k, d); }
  }, 240_000);
  it('camp-bot: an item that was better for one battle comes home as it was, without a key that a save would lose', () => {
    const t = Camp.at('solo', [1, 1], (c) => { c.parties[0].heroes[0].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main', plus: 1, was: {} } as never, { e: 'wpn.dagger', q: 1, plus: 2, was: { plus: 1, qual: ['qual.w.masterwork'] } } as never]; }).dice([6, 1, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2').say('greenmark').dice(home()).win();
    expect(t.m('h1').hero.items).toStrictEqual([{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'wpn.dagger', q: 1, qual: ['qual.w.masterwork'], plus: 1 }]);
  });
  it('rule.11-2-3.step-1-secure-coins-and-loot (15277): what was in a chest is in the ledger under its scenario, with a line of the book', () => {
    const t = Camp.at('solo', [1, 1], (c) => { c.parties[0].coins = 0; }).dice([6, 1, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2').say('greenmark').dice(home()).win(() => {}, { lines: [{ why: 'Treasure Chest', n: 9, kind: 'loot', ent: 'core.chest', items: [{ e: 'pot.t1.acid', q: 1 }] }, { why: 'Another chest', n: 4, kind: 'loot', ent: 'fx.scn-pale-city-2.chest' }, { why: 'Wolf', n: 2, kind: 'cv', ent: 'mon.dire-wolf' }] });
    expect(faults(db, t.c)).toEqual([]); expect(t.c.log.filter((e) => e.why === 'Treasure Chest').map((e) => [e.k, e.ent, e.line])).toEqual([['coins', 'scn.greenmark-1', expect.any(Number)], ['item', 'scn.greenmark-1', expect.any(Number)]]);
    expect(t.c.log.filter((e) => /^(Another chest|Wolf)$/.test(e.why)).map((e) => e.ent)).toEqual(['scn.greenmark-1', 'mon.dire-wolf']);
  });
  it('camp-bot: its checks find Coins without a source, a fourth Wound, a Component from nowhere, and a dead Hero in the Active Party', () => {
    const t = town([1, 1], (p) => { p.coins = 0; }), bad = (f: (p: Party, c: Campaign) => void): string => faults(db, structuredClone(t.c)).concat('|', faults(db, new Camp(t.c).set((c) => f(c.parties[0], c)).c)).join(' ');
    expect(faults(db, t.c)).toEqual([]);
    expect(bad((p) => { p.coins += 3; })).toMatch(/^\| .*the ledger says/); expect(bad((p) => { p.heroes[0].hero.wounds = 3; })).toMatch(/lives with 3 Wounds/); expect(bad((p) => { p.comps = ['comp.the-vault']; })).toMatch(/do not agree/);
    expect(bad((p) => { p.dead.push({ m: p.heroes[0] } as never); })).toMatch(/is dead or retired and still there/); expect(bad((p) => { p.town!.tap = -1; })).toMatch(/the Town Phase is/);
    const b = Camp.at('solo', [1, 1, 1], undefined, [6, 1, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2', 'h3').say('greenmark'); expect(faults(db, b.set((c) => { c.parties[0].heroes.pop(); }).c).join(' ')).toMatch(/the Active Party is/);
  });
});
