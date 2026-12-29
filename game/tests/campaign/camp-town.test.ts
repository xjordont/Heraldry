// The Town Phase (11.2.4), the Stronghold (11.3), and the Legendary Veterans (11.4).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { audit, Camp, heroes } from '../../src/campaign/bench.ts';
import { battleOf, check, JOURNEYS, openCampaign, type Campaign, type Gear, type Roll } from '../../src/campaign/index.ts';
import { contractFacts, routeOf, TERMS } from '../../src/campaign/town.ts';
import { initBonus } from '../../src/engine/battle.ts';
import { C } from '../../src/engine/content.ts';
import { newGame, SETUP } from '../../src/engine/index.ts';
import { wound } from '../../src/engine/hp.ts';
import { hasCond } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { speedOf } from '../../src/engine/move.ts';
import type { HeroRecord } from '../../src/engine/api.ts';
import type { PowerSpec, State } from '../../src/engine/types.ts';
import { printed } from '../../src/setup/heroes.ts';
import { board, ready, Table } from '../kit.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { define } from '../scenario/kit.ts';

let db: Db;
beforeAll(async () => {
  db = await ready();
  expect(openCampaign(db)).toEqual([]);
  // A Journey that does nothing, for tests of the Town.
  JOURNEYS['jny.greenmark.10'] = [];
  // Any Power with a Casting Check will do for the Arcanum, until the Arcane Spells are written.
  if (!C.powers.has('pow.arcane.mage-armour')) C.load({ batch: 'camp-town.test', source: 'none', powers: { 'pow.arcane.mage-armour': { target: [{ t: 'unit', who: 'allyOrSelf', range: 1 }], do: [{ op: 'thp', to: 't0', n: 1 }] } as PowerSpec } });
  // And whatever is not written yet does nothing, so that a test can cross it.
  for (const j of db.journeys.all) JOURNEYS[j.id] ??= [];
});
type Party = Campaign['parties'][0];
/** Core Scenario, event, and Journey of an uneventful adventure in Greenmark. */
const road: Roll[] = [[6, 1, 'Core Scenario'], [10, 5, 'Event']], home: Roll = [20, 10, 'Journey'];
/** A solo party in its first Town Phase, with 4 TAP. */
const town = (lvl: number[], f: (p: Party) => void = () => {}): Camp => Camp.at('solo', lvl, (c) => f(c.parties[0])).dice(...road, home).say(heroes(...lvl).slice(0, 4).map((h) => h.id)).say('greenmark').win();
/** From one Town Phase to the preparation of the next battle. The same Core Scenario twice is rolled again (15815), so they alternate. */
const out = (t: Camp, ...more: Roll[]): Camp => t.say('end').dice([6, t.c.past.at(-1)!.scenario.endsWith('-1') ? 3 : 1, 'Core Scenario'], [10, 5, 'Event'], ...more).say(t.p().heroes.slice(0, 4).map((m) => m.hero.id)).say('greenmark');
const next = (t: Camp): Camp => out(t).dice(home).win();
const opt = (t: Camp, id: string) => t.q.options.find((o) => o.id === id);
const no = (t: Camp, id: string): string | undefined => opt(t, id)?.no;
const ids = (t: Camp): string[] => t.q.options.map((o) => o.id);
const purse = (t: Camp): [number, number] => [t.p().coins, t.p().town!.tap];
const as = (id: string, h: string, more: Partial<HeroRecord> = {}): HeroRecord => ({ ...printed(db, `hero.basic.${h}`), id, items: [], ...more });
const put = (p: Party, i: number, h: HeroRecord): void => { p.heroes[i].hero = h; };
const vet = (comp: string) => ({ id: 'v1', name: 'Old Ash', cls: 'cls.fighter', made: 0, comp });
const rest = (s: State): State => { s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask = { ...s.ask!, point: 'pick', title: 'idle', options: [{ id: 'idle', label: 'idle' }] } as never; return s; };
/** The battle that is due, on a small board. */
const arena = (c: Campaign, rows: string[], names: string): Table => {
  const b = battleOf(c), was = SETUP.build;
  try { SETUP.build = (s) => { const at = [...names].map((n) => { const y = rows.findIndex((r) => r.includes(n)); return y * 24 + rows[y].indexOf(n); }); s.units.forEach((u, i) => stand(s, u, at[i])); }; return new Table(rest(newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(rows) }).state), Object.fromEntries([...names].map((n, i) => [n, i]))); } finally { SETUP.build = was; }
};
/** A solo party before its first battle. */
const field = (lvl: number[], f: (p: Party) => void): Camp => Camp.at('solo', lvl, (c) => f(c.parties[0])).dice(...road).say(heroes(...lvl).map((h) => h.id)).say('greenmark');

describe('the Town Phase', () => {
  it('rule.11-2-4 (15459): 4 TAP for each party, actions in any order and more than once, and what is unspent is lost', () => {
    const t = town([1, 1], (p) => { p.heroes[0].hero.wounds = 2; p.coins = 30; });
    expect(t.p().town!.tap).toBe(4);
    t.say('town.chirurgeons-care', 'h1');
    expect(purse(t)).toEqual([24, 3]);
    // The same place again, and each action is resolved when it is chosen.
    t.say('town.chirurgeons-care', 'h1');
    expect([purse(t), t.m('h1').hero.wounds]).toEqual([[18, 2], 0]);
    t.say('town.map-room', 'town.accept-contract');
    expect(purse(t)).toEqual([18, 0]);
    expect(no(t, 'town.recruit-hero')).toMatch(/TAP/);
    // 0 TAP is still possible with none left.
    expect(no(t, 'town.buy-and-sell-goods')).toBeUndefined();
    const u = next(town([1, 1]));
    expect(u.p().town!.tap).toBe(4);
    expect(audit(u.c).filter((x) => !/ledger/.test(x))).toEqual([]);
  });
  it('rule.11-2-4 (15459): a Journey changes the number for that Town Phase alone, and each rival has their own', () => {
    const t = town([1, 1], (p) => { p.mods = [{ k: 'tap', n: 3, ent: 'jny.greenmark.6' }]; });
    expect(t.p().town!.tap).toBe(3);
    expect(next(t).p().town!.tap).toBe(4);
    const r = Camp.at('rival').to('battle');
    r.dice([20, 10], [20, 10]);
    if (r.c.adv!.climate !== 'greenmark') r.set((c) => { c.adv!.climate = 'greenmark'; });
    r.win().say('town.map-room', 'end');
    expect(r.q).toMatchObject({ at: 'town.act', side: 1 });
    expect(r.p(1).town!.tap).toBe(4);
  });
});

describe('the Grand Hall', () => {
  const shop = (f: (p: Party) => void = () => {}, lvl = [1, 1]): Camp => town(lvl, f).say('town.buy-and-sell-goods');
  it('town.buy-and-sell-goods (15482): Tier 1 and 2 at list price for 0 TAP, and nothing Rare or special', () => {
    const t = shop();
    t.say('buy:wpn.longsword||0');
    expect(purse(t)).toEqual([8, 4]);
    expect(t.p().storage).toEqual([{ e: 'wpn.longsword', q: 1 }]);
    // The hall stays open. A Healing Potion is 1c, and a Masterwork Longsword of 18c is too dear now.
    t.say('buy:pot.t1.healing-potion||0');
    expect(purse(t)).toEqual([7, 4]);
    expect(no(t, 'buy:wpn.longsword|qual.w.masterwork|0')).toMatch(/costs 18c, and the Treasury holds 7c/);
    const l = ids(t);
    for (const x of ['pot.t2.potion-of-greater-healing||0', 'wpn.longsword||1', 'gear.rope||0']) expect(l).toContain(`buy:${x}`);
    // Tier 3 consumables, Enchanted +3, special items of any Tier, and Trinkets.
    for (const x of ['pot.t3.acid||0', 'wpn.flamberge||3', 'itm.ember-dagger||0', 'itm.sunblade||0']) expect(l).not.toContain(`buy:${x}`);
    expect(l.some((x) => x.startsWith('buy:trinket.') || x.startsWith('buy:wpn.unarmed'))).toBe(false);
    t.say('none');
    expect(t.q.at).toBe('town.act');
  });
  it('town.buy-and-sell-goods (15482): a sale gives half of the base value, rounded down, from Storage or from a Hero', () => {
    const t = shop((p) => { p.storage = [{ e: 'wpn.shortsword', q: 2 }, { e: 'pot.t1.healing-potion', q: 1 }, { e: 'wpn.dagger', q: 1, noSale: 1 }]; p.heroes[1].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }]; });
    // 5c: 2c. The other Shortsword of the pile stays.
    t.say('sell:storage:0');
    expect(t.p().coins).toBe(22);
    expect(t.p().storage[0]).toEqual({ e: 'wpn.shortsword', q: 1 });
    // 1c: 0c.
    t.say('sell:storage:1');
    expect(t.p().coins).toBe(22);
    expect(no(t, 'sell:storage:1')).toMatch(/cannot be sold/);
    t.say('sell:h2:0');
    expect(t.p().coins).toBe(28);
    expect(t.m('h2').hero.items).toEqual([]);
    const u = town([1, 1]).say('town.recruit-hero', { draft: { quick: { cls: 'cls.fighter' } } }), id = u.p().heroes[2].hero.id;
    u.say('town.buy-and-sell-goods');
    expect(no(u, `sell:${id}:0`)).toMatch(/Personal issue/);
  });
  it('town.buy-and-sell-goods (15482): a Merchant on the Roster helps once in a Town Phase, with one sale or one purchase, and two help no more than one', () => {
    const m = (p: Party): void => { p.heroes[2].hero.bg = 'bg.merchant'; p.heroes[1].hero.bg = 'bg.merchant'; p.storage = [{ e: 'wpn.longsword', q: 2 }]; };
    // On the Bench is on the Roster: only h1 went.
    const c = (): Camp => Camp.at('solo', [1, 1, 1], (x) => m(x.parties[0])).dice(...road, home).say(['h1'], 'greenmark').win().say('town.buy-and-sell-goods');
    const s = c().say('sell:storage:0');
    expect(ids(s)).toEqual(['half', 'merchant']);
    s.say('merchant');
    expect(s.p().coins).toBe(29);
    s.say('sell:storage:0');
    expect(s.p().coins).toBe(35);
    // 90% of 12c is 10.8c, rounded up. After it, nobody asks about the sale any more.
    const b = c().say('buy:wpn.longsword||0');
    expect(b.q.at).toBe('town.price');
    b.say('more0');
    expect(b.p().coins).toBe(9);
    // The same words for one reduction or the other, never both (15151).
    const d = Camp.at('solo', [1, 1, 1], (x) => { m(x.parties[0]); x.parties[0].mods = [{ k: 'off', n: 2, uses: 1, at: ['the-grand-hall'], ent: 'jny.greenmark.7' }]; }).dice(...road, home).say(['h1'], 'greenmark').win().say('town.buy-and-sell-goods', 'buy:wpn.longsword||0');
    expect(d.q.options.map((o) => o.label.replace(/.*: /, ''))).toEqual(['11c', '10c', '12c']);
    d.say('mod0');
    expect(d.p().coins).toBe(10);
    d.say('buy:wpn.dagger||0');
    expect(d.q.at).toBe('town.shop');
    // 12c with 11c in the Treasury: only the Merchant can close that deal. And a dead or retired one helps nobody.
    const p = c().set((x) => { x.parties[0].coins = 11; }).run(() => {});
    expect(check(p.c, 'buy:wpn.longsword||0')).toBeNull();
    const gone = c().say('none', { order: 'retire', hero: 'h3' }).set((x) => { x.parties[0].heroes[1].hero.bg = 'bg.farmer'; }).say('town.buy-and-sell-goods', 'sell:storage:0');
    expect(gone.p().coins).toBe(26);
  });
  it('town.buy-and-sell-goods (15482): Relic Broker sells one item at 75% (15339)', () => {
    const t = shop((p) => { p.storage = [{ e: 'wpn.longsword', q: 2 }]; p.mods = [{ k: 'sale', pct: 75, uses: 1, ent: 'jny.ashlands.6' }]; }).say('sell:storage:0', 'mod0');
    expect(t.p().coins).toBe(29);
    t.say('sell:storage:0');
    expect(t.p().coins).toBe(35);
  });
  it('town.commission-rare-item (15483): one reserved item, bought in the next Town Phase at its price, or never', () => {
    const t = town([1, 1], (p) => { p.coins = 100; }).say('town.commission-rare-item');
    for (const x of ['itm.ember-dagger||0', 'itm.sunblade||0', 'pot.t3.acid||0']) expect(no(t, x)).toBeUndefined();
    // RC532 15592: "one item from a Tier 4 Enhanced table only if the party's current APL is 7+": the +3 Flamberge stands in none of a lower Tier.
    for (const x of ['pot.t4.stone-salve||0', 'itm.stormwrack-plate||0', 'wpn.battleaxe||4', 'wpn.flamberge||3']) expect(no(t, x)).toMatch(/APL 7/);
    // Legendary things, and what is on the open market, are not on the list.
    expect(ids(t).some((x) => x.startsWith('pot.t5.') || x.includes('the-hollow-crown|') || x.endsWith('|5') || x.startsWith('pot.t1.') || x === 'wpn.longsword||0')).toBe(false);
    t.say('itm.sunblade||0');
    expect(purse(t)).toEqual([100, 3]);
    expect(no(t, 'town.commission-rare-item')).toMatch(/pending/);
    // Not in this Town Phase.
    t.say('town.buy-and-sell-goods');
    expect(ids(t)).not.toContain('commission');
    t.say('none');
    const u = next(t);
    expect(no(u, 'town.commission-rare-item')).toMatch(/pending/);
    const got = new Camp(u.c).say('town.buy-and-sell-goods', 'commission');
    expect(purse(got)).toEqual([46, 4]);
    expect(got.p().storage).toEqual([{ e: 'itm.sunblade', q: 1 }]);
    // Once collected, a new one may be reserved, and it waits for the Town Phase after this.
    got.say('none', 'town.commission-rare-item', 'pot.t3.acid||0', 'town.buy-and-sell-goods');
    expect(ids(got)).not.toContain('commission');
    // Not bought in time: gone.
    const late = next(u);
    expect(late.p().x.commission).toBeUndefined();
    expect(ids(late.say('town.buy-and-sell-goods'))).not.toContain('commission');
  });
  it('town.commission-rare-item (15483): Tier 4 and Enchanted +4 from APL 7 on, for a quarter more, with an empty Treasury later', () => {
    const t = town([7, 7], (p) => { p.coins = 90; p.heroes[0].hero.bg = 'bg.merchant'; }).say('town.commission-rare-item');
    expect(opt(t, 'itm.stormwrack-plate||0')).toMatchObject({ note: '95c' });
    expect(ids(t).some((x) => x.endsWith('|5'))).toBe(false);
    // The Treasury is not asked before the purchase.
    t.say('itm.stormwrack-plate||0');
    const u = next(t).say('town.buy-and-sell-goods');
    expect(no(u, 'commission')).toMatch(/costs 95c/);
    // No Merchant's price on top of another change of the price.
    const v = next(town([7, 7], (p) => { p.coins = 200; p.heroes[0].hero.bg = 'bg.merchant'; }).say('town.commission-rare-item', 'itm.stormwrack-plate||0')).say('town.buy-and-sell-goods', 'commission');
    expect(v.p().coins).toBe(105);
  });
  it('town.appraise-and-fence (15484): up to two items at 70%, each rounded down', () => {
    const t = town([1, 1], (p) => { p.storage = [{ e: 'wpn.longsword', q: 2 }, { e: 'wpn.rapier', q: 1 }]; }).say('town.appraise-and-fence');
    expect(check(t.c, ['storage:0', 'storage:0:2', 'storage:1'])).toMatch(/1 to 2/);
    // Two of one pile: 8c and 8c, not 16.8c.
    const two = new Camp(t.c).say(['storage:0', 'storage:0:2']);
    expect(purse(two)).toEqual([36, 3]);
    expect(two.p().storage).toEqual([{ e: 'wpn.rapier', q: 1 }]);
    const one = new Camp(t.c).say('storage:1');
    expect(purse(one)).toEqual([25, 3]);
    expect(no(town([1, 1]), 'town.appraise-and-fence')).toMatch(/nothing/);
    expect(no(town([1, 1], (p) => { p.storage = [{ e: 'wpn.longsword', q: 1, noSale: 1 }]; }), 'town.appraise-and-fence')).toMatch(/nothing/);
  });
  it('town.recruit-hero (15485): 10c and 1 TAP for one recruit below 8 Heroes, and from the Vault Reserve too (D-1085, owner)', () => {
    const t = town([1, 1], (p) => { p.comps = ['comp.the-vault']; p.coins = 9; });
    expect(t.p().town!.reserve).toBe(20);
    t.say('town.recruit-hero', { draft: { quick: {} } }); expect([t.p().heroes.length, t.p().coins + t.p().town!.reserve]).toEqual([3, 19]);
    expect(no(town([1, 1], (p) => { p.coins = 9; }), 'town.recruit-hero')).toMatch(/costs 10c/);
    const u = town([1, 1]).say('town.recruit-hero', { draft: { quick: {} } });
    expect(purse(u)).toEqual([10, 3]);
    expect(u.p().heroes.length).toBe(3);
    expect(no(u, 'town.recruit-hero')).toMatch(/already/);
  });
});

describe('the Chapel', () => {
  it("town.chirurgeons-care (15491): one Wound of one Hero, on the Bench too, for 6c a Level", () => {
    const t = Camp.at('solo', [1, 3], (c) => { c.parties[0].heroes[1].hero.wounds = 2; }).dice(...road, home).say(['h1'], 'greenmark').win().say('town.chirurgeons-care');
    expect(no(t, 'h1')).toMatch(/no Wound/);
    t.say('h2');
    expect([purse(t), t.m('h2').hero.wounds]).toEqual([[2, 3], 1]);
    expect(no(t.say('town.chirurgeons-care'), 'h2')).toMatch(/costs 18c/);
    expect(no(town([1, 1]), 'town.chirurgeons-care')).toMatch(/Nobody/);
  });
  it('town.cleanse-affliction (15492): one lingering injury for 3c, and the others stay', () => {
    const t = town([1, 1], (p) => { p.heroes[0].hero.injuries = [5, 16]; p.coins = 5; }).say('town.cleanse-affliction');
    expect(ids(t)).toEqual(['h1|inj.5', 'h1|inj.16']);
    expect(t.q.options[0].label).toBe('Ash: Mangled Arm');
    t.say('h1|inj.5');
    expect([purse(t), t.m('h1').hero.injuries]).toEqual([[2, 3], [16]]);
    expect(no(t, 'town.cleanse-affliction')).toMatch(/costs 3c/);
    expect(no(town([1, 1]), 'town.cleanse-affliction')).toMatch(/Nobody/);
  });
  it('town.quiet-the-bells (15493): lifts Heard the Song from one Hero for 1 TAP and no Coins', () => {
    const mark = { r: 'town.map-room', name: 'Heard the Song' };
    const t = town([1, 1, 1], (p) => { p.coins = 0; for (const m of p.heroes.slice(0, 2)) m.marks = [{ ...mark }]; });
    // That it is no injury: Cleanse Affliction does not reach it.
    expect(no(t, 'town.cleanse-affliction')).toMatch(/Nobody/);
    t.say('town.quiet-the-bells');
    expect(no(t, 'h3')).toMatch(/has not/);
    t.say('h1');
    expect(purse(t)).toEqual([0, 3]);
    expect([t.m('h1').marks.length, t.m('h2').marks.length]).toEqual([0, 1]);
    expect(no(town([1, 1]), 'town.quiet-the-bells')).toMatch(/Nobody/);
  });
  it('town.resurrection (15494): 2 TAP and 8c a Level, with 1 Wound, once in a campaign, and never beyond 8 Heroes', () => {
    const die = (t: Camp): Camp => t.dice(home).win((u) => { u('h2').at = 'dead'; u('h2').wounds = 3; });
    const first = (coins: number, lvl = [1, 2]): Camp => die(field(lvl, (p) => { p.coins = coins; p.heroes[1].hero.items = [{ e: 'wpn.longsword', q: 1 }]; }));
    const t = first(40).say('town.resurrection', 'h2');
    expect(purse(t)).toEqual([24, 2]);
    expect(t.m('h2')).toMatchObject({ raised: 1, hero: { wounds: 1, items: [], lvl: 2 } });
    expect(t.p().dead).toEqual([]);
    // A second death is for good.
    const again = die(out(t));
    expect(no(again, 'town.resurrection')).toMatch(/once in this campaign/);
    expect(no(first(15).say('town.resurrection'), 'h2')).toMatch(/costs 16c/);
    expect(no(town([1, 1]), 'town.resurrection')).toMatch(/no death record/);
    const spent = first(40).say('town.map-room', 'town.accept-contract', 'town.commission-rare-item', 'pot.t3.acid||0');
    expect(no(spent, 'town.resurrection')).toMatch(/takes 2 TAP/);
    const full = first(40).set((c) => { while (c.parties[0].heroes.length < 8) c.parties[0].heroes.push({ hero: as(`x${c.parties[0].heroes.length}`, 'ironscar', { lvl: 1 }), joined: 0, done: 0, marks: [] }); }).say('town.map-room');
    expect(no(full, 'town.resurrection')).toMatch(/full/);
    // The next adventure discards the record.
    expect(no(first(40).say('end').dice([6, 3], [10, 5], home).say('greenmark').win(), 'town.resurrection')).toMatch(/no death record/);
  });
});

describe('the Arcane Spire', () => {
  const POWERS = ['pow.arcane.arcane-dart', 'pow.arcane.mage-hand', 'pow.arcane.spark-ward', 'pow.arcane.ice-ray', 'pow.arcane.fireball', 'pow.arcane.meteor-impact'];
  const mage = (lvl: number, powers = POWERS) => (p: Party): void => { put(p, 0, as('h1', 'graveglass', { lvl, powers: [...powers] })); p.coins = 200; };
  it('rule.11-2-4.the-arcane-spire (15498): no Power above the highest Tier, and one Research or Transcribe for each Hero in a Town Phase', () => {
    // Tier 2 comes at Level 5 and Tier 3 at Level 9 for a Wizard, at Level 7 for a Trickster.
    const tiers = (h: string, lvl: number): number[] => [...new Set(town([1, 1], (p) => { put(p, 0, as('h1', h, { lvl })); p.coins = 200; }).say('town.research-power', 'h1').q.options.map((o) => db.powers.get(o.id).tier))].sort();
    expect([tiers('graveglass', 4), tiers('graveglass', 5), tiers('graveglass', 9), tiers('crowwick', 6), tiers('crowwick', 7)]).toEqual([[1], [1, 2], [1, 2, 3], [1], [1, 2]]);
    const t = town([1, 1], (p) => { mage(9)(p); put(p, 1, as('h2', 'hearthbell')); }).say('town.research-power', 'h1', 'pow.arcane.grease', 'town.transcribe-lore');
    expect(no(t, 'h1')).toMatch(/already/);
    expect(no(t, 'h2')).toBeUndefined();
    t.say('back', 'town.research-power');
    expect(no(t, 'h1')).toMatch(/already/);
    expect(next(t.say('back')).say('town.research-power').q.options[0].no).toBeUndefined();
  });
  it('town.scribe-scroll (15500): a scroll of a Tier 1 or 2 spell or prayer that a Hero knows, at 60% rounded up, never to be sold', () => {
    const t = town([1, 1, 1], (p) => { mage(9)(p); put(p, 2, as('h3', 'thornmere')); }).say('town.scribe-scroll');
    expect(no(t, 'h2')).toMatch(/no Power/);
    // Druidic Powers have no scrolls.
    expect(no(t, 'h3')).toMatch(/no Power/);
    t.say('h1');
    // Not Mage Hand, which is Tier 0, and not Meteor Impact, which is Tier 3. 60% of 3c is 1.8c, and of 10c 6c.
    expect(t.q.options.map((o) => [o.id, o.note])).toEqual([['scr.arcane.t1.scroll-of-ice-ray', '2c'], ['scr.arcane.t2.scroll-of-fireball', '6c']]);
    t.say('scr.arcane.t2.scroll-of-fireball');
    expect(purse(t)).toEqual([194, 3]);
    expect(t.p().storage).toEqual([{ e: 'scr.arcane.t2.scroll-of-fireball', q: 1, noSale: 1 }]);
    expect(no(t.say('town.buy-and-sell-goods'), 'sell:storage:0')).toMatch(/cannot be sold/);
    // It is no Research: the same Hero may write again, and study too.
    t.say('none', 'town.scribe-scroll', 'h1', 'scr.arcane.t1.scroll-of-ice-ray', 'town.research-power');
    expect(no(t, 'h1')).toBeUndefined();
    const d = town([1, 1], (p) => { put(p, 0, as('h1', 'hearthbell', { powers: ['pow.divine.sanctuary'] })); p.coins = 2; }).say('town.scribe-scroll', 'h1');
    expect(d.q.options.map((o) => o.no)).toEqual(['It costs 3c, and the Treasury holds 2c.']);
    expect(no(town([1, 1]), 'town.scribe-scroll')).toMatch(/Nobody/);
  });
  it('town.research-power (15501): 6c times the Tier times the Tier, for one new Power of the own tradition', () => {
    const t = town([1, 1], (p) => { mage(9)(p); p.coins = 53; }).say('town.research-power');
    expect(no(t, 'h2')).toMatch(/no new Power/);
    t.say('h1');
    const l = ids(t);
    expect(l.every((x) => x.startsWith('pow.arcane.'))).toBe(true);
    expect(l.some((x) => POWERS.includes(x))).toBe(false);
    expect([opt(t, 'pow.arcane.grease')!.note, opt(t, 'pow.arcane.haste')!.note]).toEqual(['Tier 1, 6c', 'Tier 2, 24c']);
    expect(no(t, 'pow.arcane.foresight')).toMatch(/costs 54c/);
    t.say('pow.arcane.haste');
    expect(purse(t)).toEqual([29, 3]);
    expect(t.m('h1').hero.powers).toEqual([...POWERS, 'pow.arcane.haste']);
    expect(no(town([1, 1]), 'town.research-power')).toMatch(/Nobody/);
  });
  it('town.transcribe-lore (15502): 3c times the new Tier times the new Tier, for a Power of the same Tier or lower', () => {
    const t = town([1, 1], mage(9)).say('town.transcribe-lore', 'h1');
    // Tier 0 Powers are never given up.
    expect(ids(t)).toEqual(['pow.arcane.ice-ray', 'pow.arcane.fireball', 'pow.arcane.meteor-impact']);
    const low = new Camp(t.c).say('pow.arcane.ice-ray');
    expect(ids(low).every((x) => db.powers.get(x).tier === 1)).toBe(true);
    // From Tier 2 to Tier 1: the new Power's Tier sets the price.
    const down = new Camp(t.c).say('pow.arcane.fireball', 'pow.arcane.grease');
    expect(purse(down)).toEqual([197, 3]);
    expect(down.m('h1').hero.powers).toEqual(POWERS.map((x) => (x === 'pow.arcane.fireball' ? 'pow.arcane.grease' : x)));
    t.say('pow.arcane.meteor-impact', 'pow.arcane.foresight');
    expect(purse(t)).toEqual([173, 3]);
    expect(no(t, 'town.transcribe-lore')).toMatch(/Nobody/);
  });
});

describe('the Training Grounds', () => {
  it('town.train (15510): one Level for the printed cost, with every choice of that Level, and going back costs nothing', () => {
    const t = town([1, 1], (p) => { p.coins = 20; }).say('town.train', 'h1');
    expect(t.q.at).toBe('town.level');
    const back = new Camp(t.c).say('back');
    expect(purse(back)).toEqual([20, 4]);
    while (t.q.at === 'town.level') t.say(t.q.options.filter((o) => !o.no).slice(0, t.q.min).map((o) => o.id));
    expect(purse(t)).toEqual([4, 3]);
    expect(t.m('h1').hero).toMatchObject({ lvl: 2, hpMax: printed(db, 'hero.basic.ironscar').hpMax + db.classes.get('cls.fighter').hpLevel });
    expect(t.c.log.filter((e) => e.k === 'level')).toHaveLength(1);
    // 24c for Level 3, and 4c are left. The other Hero needs 16c.
    t.say('town.train');
    expect([no(t, 'h1'), no(t, 'h2')]).toEqual(['It costs 24c, and the Treasury holds 4c.', 'It costs 16c, and the Treasury holds 4c.']);
    expect(no(town([10, 10]), 'town.train')).toMatch(/Level 10/);
  });
  it('town.train (15510): Catch-Up Training up to the APL of this Town Phase, each Level paid (3309)', () => {
    const t = Camp.at('solo', [4, 4, 1], (c) => { c.parties[0].coins = 60; }).dice(...road, home).say(['h1', 'h2'], 'greenmark').win().say('town.train', 'h3');
    expect(t.q.options.map((o) => [o.id, o.note, o.no])).toEqual([['2', '16c', undefined], ['3', '40c', undefined], ['4', '72c', 'It costs 72c, and the Treasury holds 60c.']]);
    t.say('3');
    while (t.q.at === 'town.level') t.say(t.q.options.filter((o) => !o.no).slice(0, t.q.min).map((o) => o.id));
    expect([purse(t), t.m('h3').hero.lvl]).toEqual([[20, 3], 3]);
    expect(t.c.log.filter((e) => e.k === 'level').map((e) => e.why)).toEqual(['Reaches Level 2', 'Reaches Level 3']);
  });
  it('town.retrain (15511): one Talent for another of the same tier or list, at 4c a Level', () => {
    const f = (p: Party): void => { p.heroes[0].hero.talents = ['tal.fighter.combat-mastery', 'gen.bulwark']; p.heroes[1].hero.talents = []; };
    const t = town([2, 1], f).say('town.retrain');
    expect([no(t, 'h1'), no(t, 'h2')]).toEqual([undefined, 'Birch has no Talent to exchange.']);
    t.say('h1');
    // Chosen Talents only, and none of the Automatic Abilities of the class.
    expect(ids(t)).toEqual(['tal.fighter.combat-mastery', 'gen.bulwark']);
    const g = new Camp(t.c).say('gen.bulwark');
    expect(ids(g).every((x) => db.talents.get(x).list === 'STR')).toBe(true);
    expect(ids(g)).not.toContain('gen.bulwark');
    // A Talent with a choice of its own asks for it.
    g.say('gen.weapon-specialist', 'blunt');
    expect(g.m('h1').hero).toMatchObject({ talents: ['tal.fighter.combat-mastery', 'gen.weapon-specialist'], picks: { 'gen.weapon-specialist': 'blunt' } });
    expect(purse(g)).toEqual([12, 3]);
    t.say('tal.fighter.combat-mastery');
    expect(ids(t)).toEqual(['tal.fighter.shield-drill', 'tal.fighter.no-escape', 'tal.fighter.duelists-riposte']);
    t.say('tal.fighter.no-escape');
    expect(t.m('h1').hero.talents).toEqual(['tal.fighter.no-escape', 'gen.bulwark']);
    expect(no(town([2, 1], (p) => { f(p); p.coins = 7; }).say('town.retrain'), 'h1')).toMatch(/costs 8c/);
  });
  it('town.retrain (15511): what another Talent requires stays, and Spell Savant takes its two spells along', () => {
    const a = town([1, 1], (p) => { put(p, 0, as('h1', 'silkshade', { lvl: 9, talents: ['tal.assassin.marked-for-death', 'tal.assassin.death-mark'] })); p.coins = 99; }).say('town.retrain', 'h1');
    expect(no(a, 'tal.assassin.marked-for-death')).toMatch(/Death Mark requires it/);
    const own = ['pow.arcane.arcane-dart', 'pow.arcane.ice-ray', 'pow.arcane.grease', 'pow.arcane.lull'];
    const w = town([1, 1], (p) => put(p, 0, as('h1', 'graveglass', { lvl: 1, talents: ['tal.wizard.spell-savant'], powers: own }))).say('town.retrain', 'h1', 'tal.wizard.spell-savant', 'tal.wizard.counterspell');
    expect(ids(w)).toEqual(own.slice(1));
    w.say(['pow.arcane.grease', 'pow.arcane.lull']);
    expect(w.m('h1').hero).toMatchObject({ talents: ['tal.wizard.counterspell'], powers: own.slice(0, 2) });
    w.say('town.retrain', 'h1', 'tal.wizard.counterspell', 'tal.wizard.spell-savant', ['pow.arcane.lull', 'pow.arcane.energize']);
    expect(w.m('h1').hero.powers).toEqual([...own.slice(0, 2), 'pow.arcane.lull', 'pow.arcane.energize']);
    expect(w.p().coins).toBe(12);
  });
});

describe('the Ironworks', () => {
  it('town.masterwork-upgrade (15517): up to 2 mundane items for the difference in value, which a sale does not give back', () => {
    const t = town([1, 1], (p) => {
      p.storage = [{ e: 'wpn.longsword', q: 2 }, { e: 'wpn.dagger', q: 1, qual: ['qual.w.silvered'] }, { e: 'wpn.stiletto', q: 1 }, { e: 'gear.rope', q: 1 }, { e: 'wpn.shortsword', q: 1, plus: 1 }];
      p.heroes[0].hero.items = [{ e: 'arm.gambeson', q: 1, slot: 'chest' }, { e: 'shd.buckler', q: 1, slot: 'off' }];
    }).say('town.masterwork-upgrade');
    // A Stiletto has no listed Masterwork value. 18 - 12, 3 - 2, and 4 - 3.
    expect(t.q.options.map((o) => [o.id, o.note])).toEqual([['storage:0', '6c'], ['storage:0:2', '6c'], ['h1:0', '1c'], ['h1:1', '1c']]);
    const two = new Camp(t.c).say('storage:0', 'storage:0:2');
    expect(purse(two)).toEqual([8, 3]);
    expect(two.p().storage.filter((x) => x.e === 'wpn.longsword').reduce((n, x) => n + (x.qual?.[0] === 'qual.w.masterwork' ? x.q : 0), 0)).toBe(2);
    t.say('storage:0', 'h1:1');
    expect(purse(t)).toEqual([13, 3]);
    expect(t.m('h1').hero.items[1]).toEqual({ e: 'shd.buckler', q: 1, slot: 'off', qual: ['qual.a.masterwork'], worth: 3 });
    expect(t.p().storage[0]).toEqual({ e: 'wpn.longsword', q: 1 });
    // 12c and not 18c: a sale gives 6c.
    const i = t.p().storage.findIndex((x) => x.e === 'wpn.longsword' && x.qual);
    t.say('town.buy-and-sell-goods', `sell:storage:${i}`);
    expect(t.p().coins).toBe(19);
    const one = town([1, 1], (p) => { p.storage = [{ e: 'wpn.longsword', q: 2 }]; p.coins = 7; }).say('town.masterwork-upgrade', 'storage:0');
    expect(no(one, 'storage:0:2')).toMatch(/costs 12c/);
    expect(purse(one.say('none'))).toEqual([1, 3]);
    expect(no(town([1, 1]), 'town.masterwork-upgrade')).toMatch(/no mundane/);
  });
});

describe('the Guild of Keys', () => {
  // The two adventures that `out` alternates between, as scenarios of these tests: a Group to defeat, and a chest to carry out. With the terrain in the middle of their maps, every term can be met.
  const OWN = ['scn.greenmark-1', 'scn.greenmark-3'], real = new Map<string, ReturnType<typeof SCN.scenarios.get>>();
  beforeAll(() => { for (const id of OWN) { real.set(id, SCN.scenarios.get(id)); define(id, { groups: () => [{ name: 'Wolves', awake: false, units: [{ m: 'mon.dire-wolf', at: 'g1' }] }], objects: () => [{ at: 'g2', kind: 'chest', name: 'Chest', rolls: {} }] }); } });
  afterAll(() => { for (const [id, d] of real) if (d) SCN.scenarios.set(id, d); else SCN.scenarios.delete(id); });
  const D = { out: true, edge: false, groups: 0, salvage: 0, survey: false };
  it('town.accept-contract (15523): a d6 before the battle settles the term, one contract at a time, and 5c times the APL if it is met', () => {
    const t = town([3, 3]).say('town.accept-contract');
    expect(purse(t)).toEqual([20, 3]);
    expect(no(t, 'town.accept-contract')).toMatch(/active/);
    expect([1, 2, 3, 4, 5, 6].map((r) => (out(new Camp(t.c), [6, r, 'Contract term']).p().x.contract as { term: string }).term)).toEqual(['monster', 'monster', 'salvage', 'salvage', 'survey', 'survey']);
    const sal = out(new Camp(t.c), [6, 3, 'Contract term']);
    const got = new Camp(sal.c).dice(home).win((u, s) => { u('h1').at = 'escaped'; s.objs.push({ id: 1, kind: 'loot', key: 'x', name: 'Chest', sq: -1, held: -1, gone: true, owner: 0, x: { out: 1, by: 0 } } as never); });
    expect(got.p().coins).toBe(35);
    expect(got.c.log.find((e) => e.ent === 'town.accept-contract' && e.k === 'coins')).toMatchObject({ n: 15, line: 15632 }); // RC532 has town.accept-contract at line 15632.
    // Over in either case, and a new one may be accepted.
    expect(no(got, 'town.accept-contract')).toBeUndefined();
    const not = new Camp(sal.c).dice(home).win((u) => { u('h1').at = 'escaped'; });
    expect(not.p().coins).toBe(20);
    expect(not.p().x.contract).toBeUndefined();
  });
  it('town.accept-contract (15523): what counts for each term, and nothing is paid unless a Hero comes out', () => {
    const met = (id: string, d: Partial<typeof D>): boolean => TERMS.find((x) => x.id === id)!.met({ ...D, ...d });
    expect([met('monster', { groups: 1 }), met('monster', {}), met('monster', { groups: 1, out: false }), met('monster', { groups: 1, out: false, edge: true })]).toEqual([true, false, false, true]);
    expect([met('salvage', { salvage: 1 }), met('salvage', {}), met('survey', { survey: true }), met('survey', {})]).toEqual([true, false, true, false]);
    const sur = out(town([2, 2]).say('town.accept-contract'), [6, 5, 'Contract term']);
    const end = (how: 'escaped' | 'in'): number => new Camp(sur.c).dice(home).win((u, s) => { u('h1').at = how; s.parties[0]!.x['contract.survey'] = 1; }).p().coins;
    expect([end('escaped'), end('in')]).toEqual([30, 20]);
  });
  it('town.accept-contract (15523): the battle is read for Groups, extracted things, and Heroes on an edge', () => {
    const c = Camp.at('rival').to('battle').c, s = new Camp(c).state(), mon = (id: number, group: number, at: string) => ({ ...s.units[0], id, key: 'mon.goblin', kind: 'monster', side: 2, group, at }) as never;
    s.units.forEach((u) => { u.sq = 30; });
    s.units.push(mon(8, 1, 'dead'), mon(9, 1, 'dead'), mon(10, 2, 'dead'), mon(11, 2, 'in'), mon(12, 3, 'dead'), mon(13, 3, 'dead'), mon(14, 4, 'dead'), mon(15, 4, 'reserve'));
    s.scen.$felled = { 1: 0, 3: 1 } as never; // D-1068 (owner): a Group counts for the party that fells its last Monster.
    s.objs = [{ x: { out: 1, primary: 1 }, owner: 0 }, { x: { out: 1 }, owner: 1 }] as never;
    s.opts = { ...s.opts, scenario: 'scn.greenmark-2' };
    s.units[4].sq = 5;
    // Group 1 is party 0's. 2 has one left, 3 fell to the last blow of party 1, and 4 has more to come. Objects of the primary objective do not count.
    expect(contractFacts(c, s)).toEqual([{ out: false, edge: false, groups: 1, salvage: 0, survey: false }, { out: false, edge: true, groups: 1, salvage: 1, survey: false }]);
    // 11039: nor is Group 1 defeated while one of its Monsters waits for room to join it.
    s.scen.$late = [{ t: 'group', n: 1, sq: 0, r: 1 }];
    expect(contractFacts(c, s)[0].groups).toBe(0);
    delete s.scen.$late;
    // Knocked Out is not standing, and a scenario with a route needs no exception.
    s.units[4].hp = 0;
    expect(contractFacts(c, s)[1].edge).toBe(false);
    s.units[4].hp = 5;
    s.opts = { ...s.opts, scenario: 'scn.greenmark-1' };
    expect(contractFacts(c, s)[1].edge).toBe(false);
  });
  it('town.accept-contract (15523): a term that cannot be met is rolled again, and without any the TAP comes back', () => {
    expect([routeOf('scn.greenmark-2', true), routeOf('scn.greenmark-2', false), routeOf('scn.greenmark-1', true)]).toEqual([false, true, true]);
    const go = (...r: Roll[]): Camp => Camp.at('rival', undefined, (c) => { c.parties[1].x.contract = { made: 0, tap: 1 }; }, [6, 1], [6, 2], [10, 5], [10, 5], ...r);
    const t = go([6, 4, 'Contract term'], [6, 3, 'Contract term'], [6, 6, 'Contract term']);
    expect(t.q.k).toBe('battle');
    expect([t.left, (t.p(1).x.contract as { term: string }).term]).toEqual([0, 'survey']);
    const was = TERMS.map((x) => x.can);
    try {
      TERMS.forEach((x) => { x.can = () => false; });
      const u = out(town([1, 1]).say('town.accept-contract'));
      expect(u.p().x.contract).toBeUndefined();
      expect(u.dice(home).win().p().town!.tap).toBe(5);
      // Clockwork Locksmith (15402): it cost nothing, and nothing comes back.
      const v = out(town([1, 1], (p) => { p.mods = [{ k: 'free', uses: 1, at: ['the-guild-of-keys'], ent: 'jny.pale-city.19' }]; }).say('town.accept-contract'));
      expect(v.dice(home).win().p().town!.tap).toBe(4);
    } finally { TERMS.forEach((x, i) => { x.can = was[i]; }); }
  });
  it('town.accept-contract (15523): the Survey Writ on the field, beside terrain within 6" of the centre and not Engaged', () => {
    const t = out(town([1, 1]).say('town.accept-contract'), [6, 5, 'Contract term']), btn = 'ability:town.accept-contract#act.survey';
    // The board is 24 by 12, and its centre is between the squares 11 and 12, and 5 and 6.
    const rows = ['A.......................', '........................', '........................', '........................', '........................', '..........Bc............'];
    const a = arena(t.c, rows, 'AB');
    expect(() => a.start('A').act(btn)).toThrow();
    a.end().start('B');
    const ap = a.u('B').ap;
    a.act(btn);
    expect(a.u('B').ap).toBe(ap - 1);
    expect(a.s.parties[0]!.x['contract.survey']).toBe(1);
    // Far from the centre, the same terrain is of no use.
    const far = arena(t.c, ['Bc......', '........', 'A.......'], 'AB').start('B');
    expect(() => far.act(btn)).toThrow();
  });
  it('town.accept-contract (15523): never for the Triumph Finale', () => {
    const t = Camp.at('solo', [9, 9], (c) => { c.parties[0].x.contract = { made: 0, tap: 1 }; }).run((k) => { k.c.adv!.finale = {}; k.push('town.ready', { side: 0 }); });
    expect(t.p().x.contract).toBeUndefined();
  });
  it('town.map-room (15531): a second Core Scenario to choose from in solo play, once for each adventure', () => {
    const t = town([1, 1]).say('town.map-room');
    expect(purse(t)).toEqual([20, 3]);
    expect(no(t, 'town.map-room')).toMatch(/already/);
    t.say('end').dice([6, 3, 'Core Scenario'], [6, 5, 'Core Scenario'], [10, 5, 'Event']).say(['h1', 'h2'], 'greenmark');
    expect(ids(t)).toEqual(['scn.greenmark-3', 'scn.greenmark-5']);
    t.say('scn.greenmark-5');
    expect(t.c.adv!.scenario).toBe('scn.greenmark-5');
    // Used up by that adventure.
    t.dice(home).win();
    expect(t.p().next).toEqual([]);
    expect(no(t, 'town.map-room')).toBeUndefined();
  });
  it('town.map-room (15531): the Setup Roll-off in a rival campaign, and nobody wins it if both have studied', () => {
    const at = (both: boolean): Campaign => { const t = Camp.at('rival').to('town.act', 0).say('town.map-room', 'end'); if (both) t.say('town.map-room'); return t.say('end').to('battle').c; };
    const one = at(false), two = at(true), e4 = (c: Campaign): boolean => c.parties.some((p) => p.next.some((n) => n.ent === 'exp.4'));
    expect(e4(one) || e4(two)).toBe(false);
    expect(battleOf(one).setup.carried).toMatchObject({ rolloff: 0 });
    expect(battleOf(two).setup.carried?.rolloff).toBeUndefined();
  });
  it('town.map-room (15531): where the adventure is fixed, Advantage on one Interact Check of the party', () => {
    const t = Camp.at('solo', [9, 9], (c) => { c.parties[0].next = [{ ent: 'town.map-room', from: 'town', x: { k: 'scenario' } }]; }).run((k) => { k.c.adv!.finale = {}; k.push('town.ready', { side: 0 }); });
    expect(t.p().next).toEqual([{ ent: 'town.map-room', from: 'town', x: { k: 'rule', r: 'town.map-room', all: true } }]);
  });
});

describe('the Stronghold', () => {
  it('rule.11-3 (15645): the cost follows the number that stand, for 1 TAP and one in each Town Phase', () => {
    const l = db.components.all.map((x) => x.id);
    expect(l).toHaveLength(10);
    // 130 + 170 + 210 + 250 + 290 = 1050, and 290 for each one after that.
    const price = (n: number): number => { const t = town([1, 1], (p) => { p.comps = []; p.coins = 300; }).set((c) => { c.parties[0].comps = l.slice(0, n); }).say('town.map-room', l[n]); expect(t.p().town!.tap).toBe(2); expect(t.p().comps).toEqual(l.slice(0, n + 1)); return 300 - t.p().coins; };
    expect([0, 1, 2, 3, 4].reduce((s, n) => s + price(n), 0)).toBe(1050);
    expect([price(5), price(9)]).toEqual([290, 290]);
    const t = town([1, 1], (p) => { p.coins = 400; }).say('comp.the-war-room');
    expect(ids(t)).not.toContain('comp.the-war-room');
    expect(no(t, 'comp.the-vault')).toMatch(/already/);
    expect(no(next(t), 'comp.the-vault')).toBeUndefined();
    expect(no(town([1, 1], (p) => { p.coins = 129; }), 'comp.the-vault')).toMatch(/costs 130c/);
  });
  it('rule.11-3 (15645): the Vault Reserve is no part of the Treasury, builds nothing, and is gone after the Town Phase', () => {
    const t = town([1, 1], (p) => { p.comps = ['comp.the-vault']; p.coins = 160; });
    expect([t.p().coins, t.p().town!.reserve]).toEqual([160, 20]);
    expect(no(t, 'comp.the-barracks')).toMatch(/costs 170c, and the Treasury holds 160c\.$/);
    const u = next(t);
    expect([u.p().coins, u.p().town!.reserve]).toEqual([160, 20]);
  });
  it('comp.the-vault (15666): 20c for goods and services, never for Training, and what it buys is never sold', () => {
    const t = town([1, 1], (p) => { p.comps = ['comp.the-vault']; p.coins = 6; p.heroes[0].hero.wounds = 1; }).say('town.train');
    expect(no(t, 'h1')).toMatch(/costs 16c/);
    // The party says who pays.
    t.say('back', 'town.chirurgeons-care', 'h1');
    expect(t.q).toMatchObject({ at: 'town.purse' });
    expect(no(t, 'coins')).toBeUndefined();
    t.say('vault');
    expect([t.p().coins, t.p().town!.reserve]).toEqual([6, 14]);
    // 18c out of 14c and 6c.
    t.say('town.buy-and-sell-goods', 'buy:wpn.longsword|qual.w.masterwork|0');
    expect([t.p().coins, t.p().town!.reserve]).toEqual([2, 0]);
    expect(t.p().storage).toEqual([{ e: 'wpn.longsword', q: 1, qual: ['qual.w.masterwork'], noSale: 1 }]);
    expect(no(t, 'sell:storage:0')).toMatch(/cannot be sold/);
    const own = town([1, 1], (p) => { p.comps = ['comp.the-vault']; }).say('town.buy-and-sell-goods', 'buy:wpn.dagger||0', 'coins');
    expect([own.p().coins, own.p().town!.reserve, own.p().storage]).toEqual([19, 20, [{ e: 'wpn.dagger', q: 1 }]]);
  });
  const learn = (t: Camp, who: string, price?: string): Camp => { t.say('town.train', who); while (t.q.at === 'town.level') t.say(t.q.options.filter((o) => !o.no).slice(0, t.q.min).map((o) => o.id)); return price ? t.say(price) : t; };
  it('comp.the-barracks (15676): 10c off one Train action in each Town Phase', () => {
    const t = town([1, 1], (p) => { p.comps = ['comp.the-barracks']; p.coins = 22; });
    learn(t, 'h1');
    expect(t.q.options.map((o) => o.label)).toEqual(['The Barracks: 6c', 'The full price: 16c']);
    t.say(t.q.options[0].id);
    expect(purse(t)).toEqual([16, 3]);
    learn(t, 'h2');
    expect(purse(t)).toEqual([0, 2]);
    // With 6c in the Treasury it is still possible, and never below 0c.
    expect(no(town([1, 1], (p) => { p.comps = ['comp.the-barracks']; p.coins = 6; }).say('town.train'), 'h1')).toBeUndefined();
  });
  it('comp.the-armoury (15686): one equipped mundane item of one Hero for one adventure', () => {
    const f = (p: Party): void => { p.comps = ['comp.the-armoury']; p.heroes[0].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'shd.buckler', q: 1, slot: 'off' }, { e: 'arm.gambeson', q: 1, slot: 'chest' }, { e: 'wpn.dagger', q: 1 }]; p.heroes[1].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main', qual: ['qual.w.masterwork'] }]; };
    const t = field([1, 1], f);
    // Not the Dagger in the pack, and not what has a quality.
    expect(t.q).toMatchObject({ at: 'armoury' });
    expect(ids(t)).toEqual(['h1:0', 'h1:1', 'h1:2', 'none']);
    const w = new Camp(t.c).say('h1:0'), a = new Camp(t.c).say('h1:2'), s = new Camp(t.c).say('h1:1');
    expect(w.state().units[0].items[0]).toMatchObject({ e: 'wpn.longsword', plus: 1 });
    expect(a.state().units[0].items[2]).toMatchObject({ e: 'arm.gambeson', plus: 1 });
    expect(s.state().units[0].items[1]).toMatchObject({ e: 'shd.buckler', qual: ['qual.a.masterwork'] });
    const plain = (c: Camp): unknown => c.dice(home).win().m('h1').hero.items.slice(0, 3);
    for (const x of [w, a, s]) expect(plain(x)).toEqual([{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'shd.buckler', q: 1, slot: 'off' }, { e: 'arm.gambeson', q: 1, slot: 'chest' }]);
    // Nobody has anything: nobody is asked.
    expect(field([1, 1], (p) => { p.comps = ['comp.the-armoury']; }).q.k).toBe('battle');
  });
  it('comp.the-apothecary (15696): the first Wound of the party in an adventure is ignored, but not a third, and the Injuries Roll is made', () => {
    const f = (vets: Party['vets'] = []) => (p: Party): void => { p.comps = ['comp.the-apothecary']; p.vets = vets; p.heroes[2].hero.wounds = 2; };
    // RC532 15813: "you may ignore that Wound", so that the party is asked.
    const t = arena(field([1, 1, 1], f()).c, ['ABC.....'], 'ABC');
    const hit = (who: string): void => { t.say('Ignore this Wound'); t.run((g) => { wound(g, g.s.units[t.id(who)], 1); }); };
    // A third Wound kills, and does not use it up.
    hit('C');
    expect(t.u('C').at).toBe('dead');
    hit('A');
    expect(t.u('A').wounds).toBe(0);
    hit('A'); hit('B');
    expect([t.u('A').wounds, t.u('B').wounds]).toEqual([1, 1]);
    const u = arena(field([1, 1, 1], f()).c, ['ABC.....'], 'ABC').dice([20, 16, 'Injuries Roll']).say('Ignore this Wound');
    u.run((g) => { g.push('lose', { u: 0, n: 99, by: -1, sid: -1, why: 'test', ent: 'comp.the-apothecary' }); });
    expect([u.left, u.u('A').wounds, u.u('A').injuries]).toEqual([0, 0, [16]]);
  });
  it('comp.the-outer-walls (15706): two rolls on the Journey Table, and the party chooses', () => {
    JOURNEYS['jny.greenmark.11'] ??= [];
    const t = field([1, 1], (p) => { p.comps = ['comp.the-outer-walls']; }).dice([20, 10, 'Journey'], [20, 11, 'Journey']).win();
    expect(ids(t)).toEqual(['jny.greenmark.10', 'jny.greenmark.11']);
    t.say('jny.greenmark.11');
    expect(t.c.past[0].journey).toEqual(['jny.greenmark.11']);
    // The same result twice leaves nothing to choose.
    expect(field([1, 1], (p) => { p.comps = ['comp.the-outer-walls']; }).dice(home, home).win().q.at).toBe('town.act');
  });
  const caster = (comps: string[], vets: Party['vets'] = []): Table => arena(field([1, 1], (p) => { put(p, 0, as('h1', 'graveglass', { powers: ['pow.arcane.grease', 'pow.arcane.ice-ray', 'pow.arcane.mage-armour'], nrgMax: 9 })); put(p, 1, as('h2', 'starcinder', { powers: ['pow.arcane.mage-armour'] })); p.comps = comps; p.vets = vets; }).c, ['AB......'], 'AB');
  const cast = (t: Table, who: string, ...d: number[]): number => { t.set((s) => { s.units.forEach((u) => { u.luck = 0; u.ap = 3; u.nrg = 5; }); }).start(who).say('yes').dice(...d.map((n): Roll => [20, n, 'Casting'])); t.act('power:pow.arcane.mage-armour', who); const left = t.left; t.end(); return left; };
  it('comp.the-arcanum (15716): one failed Casting Check of the party is rolled again, and the new result stands', () => {
    const t = caster(['comp.the-arcanum']);
    // A success asks nothing.
    expect(cast(t, 'A', 19)).toBe(0);
    expect(cast(t, 'A', 2, 3)).toBe(0);
    // Used, for the other Hero and in the next round too: one die only.
    expect(cast(t, 'B', 2)).toBe(0);
    t.round();
    expect(cast(t, 'A', 2)).toBe(0);
  });
  it("comp.the-stronghold-chapel (15726): one Chirurgeon's Care without Coins in each Town Phase, for its 1 TAP", () => {
    const t = town([5, 5], (p) => { p.comps = ['comp.the-stronghold-chapel']; p.coins = 0; p.heroes[0].hero.wounds = 2; }).say('town.chirurgeons-care', 'h1');
    expect(t.q.options.map((o) => [o.label, !!o.no])).toEqual([['The Stronghold Chapel: 0c', false], ['The full price: 30c', true]]);
    t.say(t.q.options[0].id);
    expect([purse(t), t.m('h1').hero.wounds]).toEqual([[0, 3], 1]);
    expect(no(t.say('town.chirurgeons-care'), 'h1')).toMatch(/costs 30c/);
  });
  const init = (vets: Party['vets'] = []): number => initBonus(arena(field([1, 1], (p) => { p.comps = ['comp.the-war-room']; p.vets = vets; }).c, ['AB......'], 'AB').s, 0).reduce((n, p) => n + p.n, 0);
  it('comp.the-war-room (15736): +2 on the Initiative rolls of the party, once and not for each Hero', () => { expect(init()).toBe(2); });
  // In half inches, as the engine counts.
  const speed = (comps: string[], vets: Party['vets'] = []): number => { const t = arena(field([1, 1], (p) => { p.comps = comps; p.vets = vets; }).c, ['AB......'], 'AB'); return speedOf(t.s, t.u('A'), 'walk'); };
  it('comp.the-expedition-hall (15746): +1" Speed', () => { expect(speed(['comp.the-expedition-hall']) - speed([])).toBe(2); });
  const slip = (vets: Party['vets'], x: number): Table => { const t = arena(field([1, 1], (p) => { p.comps = ['comp.the-undercroft']; p.vets = vets; }).c, ['AB.c.....c......'], 'AB'); t.stop = true; /* arena() went past the true beginning, where nobody answered. */ t.set((s) => { s.scen.$party = {}; }); t.run((g) => { g.fire('battleStart', { u: -1 }); }); t.answer(t.ask!.options.find((o) => o.id.endsWith(String(t.id('B'))))!.id); t.decide({ n: t.ask!.n, act: { k: 'shift', path: Array.from({ length: x - 1 }, (_, i) => [t.sq(i + 2, 0), 'w']) as never } }); return t; };
  it('comp.the-undercroft (15756): after deployment one Hero may Shift 3", and is then Hidden where they can Hide', () => {
    const t = slip([], 3);
    expect([t.u('B').sq, hasCond(t.u('B'), 'hidden'), hasCond(t.u('A'), 'hidden')]).toEqual([t.sq(3, 0), true, false]);
    // One Hero for the whole party: nobody else is asked.
    expect(t.ask!.title).toBe('idle');
    expect(() => slip([], 5)).toThrow();
    expect(() => slip([], 9)).toThrow();
  });

  describe('its Legendary Veterans', () => {
    it('rule.11-4 (15768): from the Town Phase after the retirement, to one completed Component, for good, and one for each', () => {
      const t = town([10, 10, 1, 1], (p) => { p.comps = ['comp.the-vault', 'comp.the-war-room']; p.leader = 'h3'; });
      t.say({ order: 'retire', hero: 'h1' });
      const go = (hero: string, comp: string) => ({ order: 'assign', hero, comp });
      expect(check(t.c, go('h1', 'comp.the-vault'))).toMatch(/next Town Phase/);
      const u = next(t);
      expect(u.p().town!.reserve).toBe(20);
      expect(check(u.c, go('h1', 'comp.the-barracks'))).toMatch(/not been completed/);
      expect(check(u.c, go('h2', 'comp.the-vault'))).toMatch(/no such/);
      u.say(go('h1', 'comp.the-vault'));
      expect(purse(u)).toEqual([236, 4]);
      expect(check(u.c, go('h1', 'comp.the-war-room'))).toMatch(/cannot be reassigned/);
      u.say({ order: 'retire', hero: 'h2' });
      const v = next(u);
      expect(check(v.c, go('h2', 'comp.the-vault'))).toMatch(/already: Ash/);
      expect(check(v.c, go('h2', 'comp.the-war-room'))).toBeNull();
      // Without a free Component they wait, and may be assigned later.
      expect(next(v).p().vets[1].comp).toBeUndefined();
      // Only in Town.
      expect(check(v.say('end').c, go('h2', 'comp.the-war-room'))).toMatch(/not possible/);
    });
    it('vet.master-of-the-treasury (15776): 40c in the Vault Reserve, in the Town Phase of the assignment too', () => {
      expect(town([1, 1], (p) => { p.comps = ['comp.the-vault']; p.vets = [vet('comp.the-vault')]; }).p().town!.reserve).toBe(40);
      const t = town([1, 1], (p) => { p.comps = ['comp.the-vault']; p.vets = [{ ...vet(''), comp: undefined }]; p.heroes[0].hero.wounds = 1; }).say('town.chirurgeons-care', 'h1', 'vault');
      expect(t.say({ order: 'assign', hero: 'v1', comp: 'comp.the-vault' }).p().town!.reserve).toBe(34);
      // A Vault that is completed now gives its first Reserve in the next Town Phase, and its Veteran does not bring it sooner.
      const u = town([1, 1], (p) => { p.coins = 130; p.vets = [{ ...vet(''), comp: undefined }]; }).say('comp.the-vault', { order: 'assign', hero: 'v1', comp: 'comp.the-vault' });
      expect(u.p().town!.reserve).toBe(0);
      expect(next(u).p().town!.reserve).toBe(40);
    });
    it('vet.drillmaster-of-the-old-guard (15777): 20c off one Train action, not 10c and not both, and any number of Talents for one Retrain', () => {
      const f = (p: Party): void => { p.comps = ['comp.the-barracks']; p.vets = [vet('comp.the-barracks')]; p.coins = 60; p.heroes[0].hero.talents = ['tal.fighter.combat-mastery', 'gen.bulwark', 'gen.vicious']; };
      const t = learn(town([2, 1], f), 'h1');
      expect(t.q.options.map((o) => o.label)).toEqual(['Drillmaster of the Old Guard: 4c', 'The full price: 24c']);
      t.say(t.q.options[0].id);
      expect(learn(t, 'h2').p().coins).toBe(40);
      const r = town([2, 1], f).say('town.retrain', 'h1', 'gen.bulwark', 'gen.crusher', 'tal.fighter.combat-mastery', 'tal.fighter.no-escape');
      // What has just been chosen is not exchanged again.
      expect(ids(r)).toEqual(['none', 'gen.vicious']);
      r.say('none');
      expect(purse(r)).toEqual([52, 3]);
      expect(r.m('h1').hero.talents).toEqual(['tal.fighter.no-escape', 'gen.crusher', 'gen.vicious']);
    });
    it('vet.keeper-of-relics (15778): up to 2 Heroes, each with one item', () => {
      const t = field([1, 1], (p) => { p.comps = ['comp.the-armoury']; p.vets = [vet('comp.the-armoury')]; p.heroes.forEach((m) => { m.hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'arm.gambeson', q: 1, slot: 'chest' }]; }); }).say('h1:0');
      expect(ids(t)).toEqual(['h2:0', 'h2:1', 'none']);
      expect(new Camp(t.c).say('none').q.k).toBe('battle');
      t.say('h2:1');
      expect(t.p().heroes.map((m) => (m.hero.items as Gear[]).map((x) => x.plus ?? 0))).toEqual([[1, 0], [0, 1]]);
    });
    it('vet.physician-of-last-resort (15779): the first Wound of each Hero, besides the one of the Apothecary', () => {
      const t = arena(field([1, 1], (p) => { p.comps = ['comp.the-apothecary']; p.vets = [vet('comp.the-apothecary')]; }).c, ['AB......'], 'AB'), hit = (who: string): number => { t.say('Ignore this Wound').run((g) => { wound(g, g.s.units[t.id(who)], 1); }); return t.u(who).wounds; };
      // RC532 15888: "Each Hero in your Active Party may ignore the first Wound they would gain during each adventure."
      expect([hit('A'), hit('B'), hit('A'), hit('B'), hit('A')]).toEqual([0, 0, 0, 1, 1]);
    });
    it('vet.warden-of-the-threshold (15780): 4 rolls instead of 2', () => {
      for (const n of [11, 12, 13]) JOURNEYS[`jny.greenmark.${n}`] ??= [];
      const t = field([1, 1], (p) => { p.comps = ['comp.the-outer-walls']; p.vets = [vet('comp.the-outer-walls')]; }).dice([20, 10], [20, 12], [20, 10], [20, 13]).win();
      expect(t.left).toBe(0);
      expect(ids(t)).toEqual(['jny.greenmark.10', 'jny.greenmark.12', 'jny.greenmark.13']);
    });
    it('vet.archmage-of-the-arcanum (15781): the reroll of the Arcanum once in each round, for the whole party', () => {
      const t = caster(['comp.the-arcanum'], [vet('comp.the-arcanum')]);
      expect(cast(t, 'A', 2, 3)).toBe(0);
      expect(cast(t, 'B', 2)).toBe(0);
      t.round();
      expect(cast(t, 'B', 2, 4)).toBe(0);
    });
    it("vet.saint-of-the-hearth (15782): no Coins for any Chirurgeon's Care", () => {
      const t = town([5, 5], (p) => { p.comps = ['comp.the-stronghold-chapel']; p.vets = [vet('comp.the-stronghold-chapel')]; p.coins = 0; p.heroes.forEach((m) => { m.hero.wounds = 2; }); });
      t.say('town.chirurgeons-care', 'h1', 'town.chirurgeons-care', 'h1', 'town.chirurgeons-care', 'h2');
      expect([purse(t), t.m('h1').hero.wounds, t.m('h2').hero.wounds]).toEqual([[0, 1], 0, 1]);
    });
    it('vet.marshal-of-the-campaign (15783): +4 on Initiative, and not +6', () => { expect(init([vet('comp.the-war-room')])).toBe(4); });
    it('vet.master-of-expeditions (15784): +2" Speed, and not +3"', () => { const c = ['comp.the-expedition-hall']; expect(speed(c, [vet(c[0])]) - speed([])).toBe(4); });
    it('vet.master-of-whispers (15785): a Shift of 8"', () => { const t = slip([vet('comp.the-undercroft')], 9); expect([t.u('B').sq, hasCond(t.u('B'), 'hidden')]).toEqual([t.sq(9, 0), true]); });
  });
});
