// The independent audit of camp-town: what a careless reading of 15459 to 15785 gets wrong. The numbers in brackets are lines of the book.
// Prices from chapter 7: a Longsword is 12c and 18c as Masterwork, a Gambeson 2c and 3c, a Buckler 3c and 4c.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { Camp } from '../../src/campaign/bench.ts';
import { contractFacts } from '../../src/campaign/town.ts';
import { SONG } from '../../src/campaign/journey-2.ts';
import { battleOf, check, openCampaign, type Campaign, type Roll } from '../../src/campaign/index.ts';
import { checkOdds } from '../../src/engine/flow.ts';
import { initBonus } from '../../src/engine/battle.ts';
import { G } from '../../src/engine/core.ts';
import { newGame, SETUP } from '../../src/engine/index.ts';
import { wound } from '../../src/engine/hp.ts';
import { hasCond } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { speedOf } from '../../src/engine/move.ts';
import type { HeroRecord } from '../../src/engine/api.ts';
import type { State } from '../../src/engine/types.ts';
import { printed } from '../../src/setup/heroes.ts';
import { board, ready, Table } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); });
type Party = Campaign['parties'][0];
const road: Roll[] = [[6, 1, 'Core Scenario'], [10, 5, 'Event']], home = (n = 10): Roll => [20, n, 'Journey'];
const field = (lvl: number[], f: (p: Party) => void = () => {}): Camp => Camp.at('solo', lvl, (c) => f(c.parties[0])).dice(...road).go(...lvl.slice(0, 4).map((_, i) => `h${i + 1}`)).say('greenmark');
const town = (lvl: number[], f: (p: Party) => void = () => {}, n = 10): Camp => { const w = (p: Party): number => (p.vets.some((v) => v.comp === 'comp.the-outer-walls') ? 4 : p.comps.includes('comp.the-outer-walls') ? 2 : 1), t = field(lvl, f); return t.dice(...Array.from({ length: w(t.p()) }, () => home(n))).win(); };
const next = (t: Camp): Camp => { t.say('end').dice([6, t.c.past.at(-1)!.scenario.endsWith('-1') ? 2 : 1, 'Core Scenario'], [10, 5, 'Event']); if (t.q.at === 'party') t.say(t.p().heroes.slice(0, 4).map((m) => m.hero.id)); return t.say('greenmark').dice(home()).win(); };
const no = (t: Camp, id: string): string | undefined => t.q.options.find((o) => o.id === id)?.no;
const ids = (t: Camp): string[] => t.q.options.map((o) => o.id);
/** Coins, TAP, and the Vault Reserve. The ledger has to agree at the same time. */
const purse = (t: Camp, was: number): number[] => { expect(t.sum()).toBe(t.p().coins - was); return [t.p().coins, t.p().town!.tap, t.p().town!.reserve]; };
const as = (id: string, h: string, more: Partial<HeroRecord> = {}): HeroRecord => ({ ...printed(db, `hero.basic.${h}`), id, items: [], ...more });
const vet = (comp: string) => ({ id: 'v1', name: 'Old Ash', cls: 'cls.fighter', made: 0, comp });
const pick = (t: Camp, label: RegExp): Camp => t.say(t.q.options.find((o) => label.test(o.label))!.id);
const SWORD = { e: 'wpn.longsword', q: 1 };
const rest = (s: State): State => { s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask = { ...s.ask!, point: 'pick', title: 'idle', options: [{ id: 'idle', label: 'idle' }] } as never; return s; };
/** The battle that is due, on a small board. */
const arena = (c: Campaign, rows: string[], names: string): Table => {
  const b = battleOf(c), was = SETUP.build;
  try { SETUP.build = (s) => { const at = [...names].map((n) => { const y = rows.findIndex((r) => r.includes(n)); return y * 24 + rows[y].indexOf(n); }); s.units.forEach((u, i) => stand(s, u, at[i])); }; return new Table(rest(newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(rows) }).state), Object.fromEntries([...names].map((n, i) => [n, i]))); } finally { SETUP.build = was; }
};

const both = (p: Partial<Party>, lvl = [1, 1]): Table => { const n = 'ABC'.slice(0, lvl.length); return arena(field(lvl, (x) => { Object.assign(x, p); }).c, [`${n}......`], n); };

describe('the Town actions', () => {
  it('audit rule.11-2-4 (15459): TAP are not carried over, and a rival has 4 of their own', () => {
    const t = next(town([1, 1], (p) => { p.mods = [{ k: 'tap', n: 3, ent: 'jny.greenmark.6' }]; })); expect(t.p().town!.tap).toBe(4);
    const r = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, 5], [10, 5]).dice(home(), home()).win().say('town.accept-contract', 'end'); expect([r.q.side, r.p(1).town!.tap, r.p(0).town]).toEqual([1, 4, undefined]);
  });
  it('audit town.buy-and-sell-goods (15482, 15151): a Merchant on the Bench counts, for one purchase rounded up or one sale rounded down, and not on top of a Journey', () => {
    const f = (p: Party): void => { p.heroes[4].hero.bg = 'bg.merchant'; p.storage = [{ ...SWORD, q: 2 }]; }, hall = (t: Camp): Camp => t.say('town.buy-and-sell-goods');
    const b = hall(town([1, 1, 1, 1, 1], f)).say('buy:wpn.longsword||0'); pick(b, /Merchant.*: 11c/); expect(purse(b, 20)).toEqual([9, 4, 0]);
    b.say('sell:storage:0'); expect(b.q.at).toBe('town.shop'); expect(purse(b, 20)).toEqual([15, 4, 0]);
    const s = hall(town([1, 1, 1, 1, 1], f)).say('sell:storage:0'); pick(s, /Merchant, at 75%: 9c/); expect(purse(s, 20)).toEqual([29, 4, 0]); expect(no(s, 'buy:wpn.longsword||0')).toBeUndefined(); s.say('buy:wpn.longsword||0'); expect(purse(s, 20)).toEqual([17, 4, 0]);
    // 15315: 2c off, or 90%, but never both.
    const j = hall(town([1, 1, 1, 1, 1], (p) => { f(p); p.mods = [{ k: 'off', n: 2, at: ['the-grand-hall'], uses: 1, ent: 'jny.greenmark.7' }]; })).say('buy:wpn.longsword||0'); expect(j.q.options.map((o) => Number(/(\d+)c$/.exec(o.label)![1]))).toEqual([11, 10, 12]);
  });
  it('audit town.buy-and-sell-goods (3688): 2c buy a set of three Throwing Knives, the set goes for 1c, and it is moved, held, and sold as one', () => {
    const t = town([1, 1], (p) => { p.storage = []; }).say('town.buy-and-sell-goods', 'buy:wpn.throwing-knives||0'); expect(purse(t, 20)).toEqual([18, 4, 0]);
    expect(t.p().storage).toEqual([{ e: 'wpn.throwing-knives', q: 3 }]);
    expect(t.q.options.find((o) => o.id === 'sell:storage:0')!.note).toBe('1c'); t.say('sell:storage:0'); expect(purse(t, 20)).toEqual([19, 4, 0]); expect(t.p().storage).toEqual([]);
    // Four of them are a set and one more, which is worth its share: a third of 2c, halved, and rounded down.
    const four = town([1, 1], (p) => { p.storage = [{ e: 'wpn.throwing-knives', q: 4 }]; }).say('town.buy-and-sell-goods', 'sell:storage:0'); expect(four.p().storage).toEqual([{ e: 'wpn.throwing-knives', q: 1 }]); expect(four.q.options.find((o) => o.id === 'sell:storage:0')!.note).toBe('0c');
    const held = town([1, 1], (p) => { Object.assign(p.heroes[0].hero, as('h1', 'ironscar')); p.heroes[0].hero.items = [{ e: 'wpn.throwing-knives', q: 5 }]; }).say({ order: 'gear', op: 'wear', hero: 'h1', i: 0, slot: 'main' } as never), l = held.p().heroes[0].hero.items; expect(l.find((x) => x.slot === 'main')!.q).toBe(3); expect(l.reduce((n, x) => n + x.q, 0)).toBe(5);
  });
  it('audit town.commission-rare-item (15483): it waits for one Town Phase, no longer, and leaves room for another once it is collected', () => {
    const it_ = 'itm.sunblade||0', t = town([1, 1], (p) => { p.coins = 400; }).say('town.commission-rare-item', it_), n = (t.p().x.commission as unknown as { cost: number }).cost; expect(purse(t, 400)).toEqual([400, 3, 0]);
    const a = next(new Camp(t.c)).say('town.buy-and-sell-goods', 'commission'); expect(purse(a, 400)).toEqual([400 - n, 4, 0]); expect(ids(a)).not.toContain('commission'); a.say('none'); expect(no(a, 'town.commission-rare-item')).toBeUndefined();
    const b = next(next(new Camp(t.c))); expect(b.p().x.commission).toBeUndefined(); expect(ids(b.say('town.buy-and-sell-goods'))).not.toContain('commission');
  });
  it('audit town.appraise-and-fence (15484): 70% for each, rounded down for each, two of one pile, and nothing that may not be sold', () => {
    const t = town([1, 1], (p) => { p.storage = [{ ...SWORD, q: 3 }, { ...SWORD, noSale: 1 }, { e: 'shd.buckler', q: 1 }]; }).say('town.appraise-and-fence'); expect(no(t, 'storage:1')).toMatch(/cannot be sold/); expect(check(t.c, ['storage:0', 'storage:0:2', 'storage:2'])).not.toBeNull();
    t.say(['storage:0', 'storage:0:2']); expect(purse(t, 20)).toEqual([36, 3, 0]); expect(t.p().storage).toEqual([SWORD, { ...SWORD, noSale: 1 }, { e: 'shd.buckler', q: 1 }]);
  });
  it('audit town.recruit-hero (15485): with 9c, or without TAP, nobody comes, and the Vault Reserve pays (D-1085, owner)', () => {
    expect(no(town([1, 1], (p) => { p.coins = 9; }), 'town.recruit-hero')).toMatch(/10c/); expect(no(town([1, 1], (p) => { p.coins = 9; p.comps = ['comp.the-vault']; }), 'town.recruit-hero')).toBeUndefined(); expect(no(town([1, 1], (p) => { p.mods = [{ k: 'tap', n: 0, ent: 'jny.greenmark.6' }]; }), 'town.recruit-hero')).toMatch(/TAP/);
  });
  it('audit town.chirurgeons-care (15491): the Level of the Hero sets the price, one Wound for each action', () => {
    const t = town([5, 1], (p) => { p.coins = 61; p.heroes[0].hero.wounds = 2; p.heroes[1].hero.wounds = 1; }).say('town.chirurgeons-care', 'h1'); expect([purse(t, 61), t.m('h1').hero.wounds, t.m('h2').hero.wounds]).toEqual([[31, 3, 0], 1, 1]);
    t.say('town.chirurgeons-care', 'h1', 'town.chirurgeons-care'); expect([no(t, 'h1'), no(t, 'h2')]).toEqual([expect.stringMatching(/no Wound/), expect.stringMatching(/6c/)]);
  });
  it('audit town.cleanse-affliction (15492): one of two injuries, whatever the Level, and a Wound stays', () => {
    const t = town([9, 1], (p) => { p.heroes[0].hero.injuries = [4, 7]; p.heroes[0].hero.wounds = 1; }).say('town.cleanse-affliction', 'h1|inj.4'); expect([purse(t, 20), t.m('h1').hero.injuries, t.m('h1').hero.wounds]).toEqual([[17, 3, 0], [7], 1]);
  });
  it('audit town.quiet-the-bells (15493): what a Bell Tower View has left is lifted from one Hero, with an empty Treasury', () => {
    const t = town([1, 1], (p) => { p.coins = 0; for (const m of p.heroes) m.marks = [{ r: SONG, name: 'Heard the Song' }]; }).say('town.quiet-the-bells', 'h2'); expect([purse(t, 0), t.m('h1').marks.length, t.m('h2').marks.length]).toEqual([[0, 3, 0], 1, 0]);
  });
  it('audit town.resurrection (15494): 8c for each Level, and 2 TAP that have to be there', () => {
    const go = (): Camp => field([3, 1, 1], (p) => { p.coins = 25; }).dice(home()).win((u) => { const a = u('h1'); a.at = 'dead'; a.hp = 0; });
    const t = go().say('town.resurrection', 'h1'); expect(purse(t, 25)).toEqual([1, 2, 0]);
    const u = go().set((c) => { c.parties[0].town!.tap = 1; }).say('town.map-room'); expect(no(u, 'town.resurrection')).toMatch(/2 TAP/);
    // The Reserve pays for a service.
    expect(no(field([3, 1, 1], (p) => { p.coins = 4; p.comps = ['comp.the-vault']; }).dice(home()).win((x) => { const a = x('h1'); a.at = 'dead'; a.hp = 0; }).say('town.resurrection'), 'h1')).toBeUndefined();
  });
  it('audit rule.11-2-4.the-arcane-spire, town.research-power, town.transcribe-lore, town.scribe-scroll (15498 to 15504): one study for each Hero, any number of scrolls, and the prices', () => {
    const t = town([1, 1], (p) => { p.coins = 100; p.heroes[0].hero = as('h1', 'graveglass', { lvl: 3, powers: ['pow.arcane.ice-ray'] }); p.heroes[1].hero = as('h2', 'starcinder', { lvl: 3, powers: ['pow.arcane.ice-ray'] }); }).say('town.research-power', 'h1');
    expect(ids(t)).not.toContain('pow.arcane.ice-ray'); const x = ids(t).find((i) => db.powers.get(i).tier === 1)!; t.say(x); expect([purse(t, 100), t.m('h1').hero.powers]).toEqual([[94, 3, 0], ['pow.arcane.ice-ray', x]]);
    t.say('town.transcribe-lore'); expect(no(t, 'h1')).toMatch(/already/); t.say('h2', 'pow.arcane.ice-ray', ids(new Camp(t.c).say('h2', 'pow.arcane.ice-ray'))[0]); expect(purse(t, 100)).toEqual([91, 2, 0]); expect(t.m('h2').hero.powers).toHaveLength(1);
    // Ice Ray: 60% of 3c is 1.8c.
    for (const [i, c] of [[0, 89], [1, 87]]) { t.say('town.scribe-scroll', 'h1', 'scr.arcane.t1.scroll-of-ice-ray'); expect(purse(t, 100)).toEqual([c, 1 - i, 0]); } expect(t.p().storage).toEqual([{ e: 'scr.arcane.t1.scroll-of-ice-ray', q: 2, noSale: 1 }]);
  });
  it('audit town.train (15510, 3309): without Catch-Up one Level, with it no higher than the APL of the adventure, and each Level paid', () => {
    const t = town([5, 5, 2], (p) => { p.coins = 200; }); expect(t.p().town!.apl).toBe(4); t.say('town.train', 'h3'); expect(ids(t)).toEqual(['3', '4']); t.say('4');
    for (let i = 0; i < 20 && t.q.at !== 'town.act'; i++) t.say(t.q.options.filter((o) => !o.no).slice(0, t.q.min ?? 1).map((o) => o.id)); expect(t.m('h3').hero.lvl).toBe(4); expect(purse(t, 200)).toEqual([144, 3, 0]);
  });
  it('audit town.retrain (15511): 4c for each Level, for one Talent of the same list, and the others stay', () => {
    const t = town([3, 1], (p) => { p.coins = 50; p.heroes[0].hero.talents = ['tal.fighter.x', ...p.heroes[0].hero.talents].filter((x) => db.talents.has(x)); }), was = [...t.m('h1').hero.talents]; t.say('town.retrain', 'h1');
    const out = t.q.options.find((o) => !o.no)!.id; t.say(out); const into = t.q.options.find((o) => !o.no)!.id; t.say(into); if (t.q.at === 'town.pick') t.say(t.q.options[0].id);
    expect(purse(t, 50)).toEqual([38, 3, 0]); expect(t.m('h1').hero.talents).toEqual(was.map((x) => (x === out ? into : x))); const [a, b] = [db.talents.get(out), db.talents.get(into)]; expect([b.tier, b.cls, b.list]).toEqual([a.tier, a.cls, a.list]);
  });
  it('audit town.masterwork-upgrade (15517): the value from before when it is fenced as well, and no second quality', () => {
    const t = town([1, 1], (p) => { p.storage = [{ ...SWORD }, { e: 'shd.buckler', q: 1 }]; }).say('town.masterwork-upgrade', 'storage:0', 'storage:1'); expect(purse(t, 20)).toEqual([13, 3, 0]); expect(no(t, 'town.masterwork-upgrade')).toMatch(/no mundane/);
    t.say('town.appraise-and-fence', ids(new Camp(t.c).say('town.appraise-and-fence'))); expect(purse(t, 20)).toEqual([13 + 8 + 2, 2, 0]);
  });
  it('audit town.accept-contract (15523, 15530): 5c times the APL at the start, not that of a Hero who has trained since, and nothing for a failure', () => {
    const go = (out: boolean): Camp => { const t = town([3, 3]).say('town.accept-contract', 'end').dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [6, 3, 'Contract term'], home()).go('h1', 'h2').say('greenmark'); return t.win((u, s) => { if (out) { u('h1').at = 'escaped'; s.objs.push({ id: s.objs.length, kind: 'chest', name: 'Chest', key: 'c', sq: 0, held: -1, gone: true, owner: 0, x: { out: 1 } } as never); } }); };
    expect(purse(go(true), 20)[0]).toBe(35); expect(purse(go(false), 20)[0]).toBe(20); expect(go(false).p().x.contract).toBeUndefined();
  });
  it('audit town.accept-contract (15528): a Hero on an edge counts only where the scenario has no way out, only while alive, and stays on the battlefield', () => {
    const c = Camp.at('rival').to('battle').c, look = (scn: string, hp = 9): [boolean, boolean, string] => { const s = structuredClone(new Camp(c).state()); s.opts = { ...s.opts, scenario: scn }; s.objs = []; s.units.forEach((u) => { u.sq = 5 * s.map.w + 5; u.at = 'in'; }); const u = s.units[s.parties[0]!.heroes[0]]; u.sq = 5; u.hp = hp; if (hp <= 0) u.at = 'dead'; const f = contractFacts(c, s)[0]; return [f.out, f.edge, u.at]; };
    expect([look('scn.greenmark-2'), look('scn.greenmark-1'), look('scn.greenmark-2', 0)]).toEqual([[false, true, 'in'], [false, false, 'in'], [false, false, 'dead']]);
  });
  it('audit town.map-room (15531): both have paid, both automatic wins cancel, and it is gone after that adventure', () => {
    const go = (two: boolean): Camp => { const t = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, 5], [10, 5]).dice(home(), home()).win().say('town.map-room', 'end'); if (two) t.say('town.map-room'); return t.dice([6, 1], [6, 2], [10, 5], [10, 5]).say('end').to('battle'); };
    expect(battleOf(go(true).c).setup.carried?.rolloff).toBeUndefined(); const t = go(false); expect(battleOf(t.c).setup.carried?.rolloff).toBe(0);
    t.dice(home(), home()).win(); expect(t.p().next).toEqual([]);
  });
});

describe('the Stronghold', () => {
  it('audit rule.11-3 (15647): the printed cost for each number that stands, 1050c for five', () => {
    const l = db.components.all.map((x) => x.id); expect(l).toHaveLength(10); let all = 0;
    [130, 170, 210, 250, 290, 290, 290].forEach((n, i) => { const f = (coins: number) => town([1, 1], (p) => { p.comps = l.slice(3, 3 + i).filter((x) => x !== 'comp.the-outer-walls'); while (p.comps.length < i) p.comps.push(l.filter((x) => x !== 'comp.the-outer-walls' && !p.comps.includes(x)).at(-1)!); p.coins = coins; }); const t = f(n), id = ids(t).find((x) => x.startsWith('comp.'))!; if (i < 5) all += n; expect(no(f(n - 1), id)).toMatch(new RegExp(`${n}c`)); t.say(id); expect([t.p().coins, t.p().town!.tap]).toEqual([0, 3]); expect(ids(t)).not.toContain(id); expect(no(t.set((c) => { c.parties[0].coins = 900; }).say('town.map-room'), ids(t).find((x) => x.startsWith('comp.'))!)).toMatch(/already/); });
    expect(all).toBe(1050);
  });
  it('audit comp.the-vault, vet.master-of-the-treasury (15674, 15776): it pays a part, what it helped to buy is never sold, it is no Coin of the Treasury, and it does not pile up', () => {
    const f = (v: Party['vets'] = []): Camp => town([1, 1], (p) => { p.comps = ['comp.the-vault']; p.vets = v; p.coins = 0; });
    const t = f().say('town.buy-and-sell-goods', 'buy:wpn.longsword||0'); expect(purse(t, 0)).toEqual([0, 4, 8]); expect(no(t, 'sell:storage:0')).toMatch(/cannot be sold/); t.say('none'); expect(next(t).p().town!.reserve).toBe(20);
    expect(f([vet('comp.the-vault')]).p().town!.reserve).toBe(40); expect(no(f().say('town.train'), 'h1')).toMatch(/16c/);
    const h = f().say('hire', 'hire.porter'); expect(purse(h, 0)).toEqual([0, 3, 8]);
  });
  it('audit comp.the-barracks, vet.drillmaster-of-the-old-guard (15684, 15777): one Train action, never below 0c, and the other price next to it', () => {
    const f = (v: Party['vets']): Camp => town([1, 1], (p) => { p.comps = ['comp.the-barracks']; p.vets = v; }), train = (t: Camp, h: string): Camp => { t.say('town.train', h); for (let i = 0; i < 20 && t.q.at !== 'town.act' && t.q.at !== 'town.price'; i++) t.say(t.q.options.filter((o) => !o.no).slice(0, t.q.min ?? 1).map((o) => o.id)); if (t.q.at === 'town.price') t.say(t.q.options[0].id); return t; };
    const a = train(f([]), 'h1'); expect(purse(a, 20)).toEqual([14, 3, 0]); a.say('town.train'); expect(no(a, 'h2')).toMatch(/16c/);
    expect(purse(train(f([vet('comp.the-barracks')]), 'h1'), 20)).toEqual([20, 3, 0]);
  });
  it('audit comp.the-armoury, vet.keeper-of-relics (15694, 15778): the item is as it was afterwards, also when it is sold, and a second Hero needs the Keeper', () => {
    const f = (v: Party['vets']): Camp => field([1, 1], (p) => { p.comps = ['comp.the-armoury']; p.vets = v; for (const m of p.heroes) m.hero.items = [{ ...SWORD, slot: 'main' }]; }).say('h1:0');
    const t = f([]); expect(t.q.k).toBe('battle'); expect(t.state().units.map((u) => u.items[0].plus)).toEqual([1, undefined]); t.dice(home()).win().say('town.buy-and-sell-goods', 'sell:h1:0'); expect(purse(t, 20)).toEqual([26, 4, 0]);
    const k = f([vet('comp.the-armoury')]); expect(ids(k)).toEqual(['h2:0', 'none']); expect(k.say('h2:0').state().units.map((u) => u.items[0].plus)).toEqual([1, 1]);
  });
  it('audit comp.the-apothecary, vet.physician-of-last-resort (15704, 15779): one for the party, and with the Physician one for each Hero and one more', () => {
    const go = (v: Party['vets']): number[] => { const t = both({ comps: ['comp.the-apothecary'], vets: v }); for (const h of ['A', 'A', 'B', 'B']) t.say('Ignore this Wound').run((g) => { wound(g, g.s.units[t.id(h)], 1); }); return [t.u('A').wounds, t.u('B').wounds]; };
    expect([go([]), go([vet('comp.the-apothecary')])]).toEqual([[1, 2], [0, 1]]);
  });
  it('audit comp.the-outer-walls, vet.warden-of-the-threshold (15714, 15780): 2 or 4 dice, one result, and only that one counts', () => {
    const go = (v: Party['vets'], ...d: number[]): Camp => { const t = field([1, 1], (p) => { p.comps = ['comp.the-outer-walls']; p.vets = v; }).dice(...d.map((n) => home(n))).win(); expect(t.left).toBe(0); return t; };
    const a = go([], 1, 9).say('jny.greenmark.9'); expect(purse(a, 20)).toEqual([21, 4, 0]); const b = go([vet('comp.the-outer-walls')], 1, 1, 6, 9); expect(ids(b)).toEqual(['jny.greenmark.1', 'jny.greenmark.6', 'jny.greenmark.9']);
  });
  it('audit comp.the-arcanum, vet.archmage-of-the-arcanum (15724, 15781): a STR Check is no Casting Check, and nobody has to', () => {
    const t = both({ comps: ['comp.the-arcanum'] }); expect(t.s.units.map((u) => u.rules.some((r) => r.r === 'comp.the-arcanum'))).toEqual([true, true]);
    const odds = (x: Table): number => checkOdds(new G(x.s), { u: 0, ab: 'STR', kind: 'check', why: 'test', ent: 'rule.2-9' }); expect(odds(t)).toBe(odds(both({}))); t.dice([20, 2]).run((g) => { g.push('check', { u: 0, ab: 'STR', kind: 'check', why: 'test', ent: 'rule.2-9' }); }); expect([t.left, t.s.parties[0]!.x.arcanum]).toEqual([0, undefined]);
    const v = both({ comps: ['comp.the-arcanum'], vets: [vet('comp.the-arcanum')] }); expect(v.s.units[0].rules.some((r) => r.r === 'vet.archmage-of-the-arcanum')).toBe(true);
  });
  it('audit comp.the-stronghold-chapel, vet.saint-of-the-hearth (15734, 15782): the TAP is due all the same, once a Town Phase or every time', () => {
    const f = (v: Party['vets']): Camp => town([5, 5], (p) => { p.coins = 0; p.comps = ['comp.the-stronghold-chapel']; p.vets = v; for (const m of p.heroes) m.hero.wounds = 2; });
    const a = f([]).say('town.chirurgeons-care', 'h1'); pick(a, /Stronghold Chapel/); expect(purse(a, 0)).toEqual([0, 3, 0]); a.say('town.chirurgeons-care'); expect(no(a, 'h2')).toMatch(/30c/);
    const s = f([vet('comp.the-stronghold-chapel')]); for (const h of ['h1', 'h1', 'h2', 'h2']) s.say('town.chirurgeons-care', h); expect(purse(s, 0)).toEqual([0, 0, 0]); expect(s.p().heroes.every((m) => m.hero.wounds === 0)).toBe(true);
  });
  it('audit comp.the-war-room, vet.marshal-of-the-campaign, comp.the-expedition-hall, vet.master-of-expeditions (15744 to 15784): the numbers, for Heroes and not for a Hireling, and without the Component no Veteran helps', () => {
    const init = (comps: string[], v: Party['vets'] = []): number => initBonus(both({ comps, vets: v }).s, 0).reduce((n, p) => n + p.n, 0), W = 'comp.the-war-room', E = 'comp.the-expedition-hall';
    expect([init([W]) - init([]), init([W], [vet(W)]) - init([]), init([], [vet(W)]) - init([])]).toEqual([2, 4, 0]);
    const speed = (comps: string[], v: Party['vets'] = []): number[] => { const s = field([1, 1], (p) => { p.comps = comps; p.vets = v; p.hirelings = [{ id: 'x1', entry: 'hire.porter', name: 'Porter' }]; }).set((c) => { c.parties[0].command = { x1: 'h1' }; }).state(); return s.units.map((u) => speedOf(s, u, 'walk')); }, [a, b, c] = speed([]);
    expect([speed([E]), speed([E], [vet(E)])]).toEqual([[a + 2, b + 2, c], [a + 4, b + 4, c]]);
  });
  it('audit comp.the-undercroft, vet.master-of-whispers (15764, 15785): nobody is Hidden in the open, and the distance is the Veteran\'s', () => {
    const at = (v: Party['vets']): number => { const s = field([1, 1], (p) => { p.comps = ['comp.the-undercroft']; p.vets = v; }).state(); return Number(s.units[0].rules.find((r) => r.r === 'comp.the-undercroft')!.v!.n); }; expect([at([]), at([vet('comp.the-undercroft')])]).toEqual([3, 8]);
    const t = both({ comps: ['comp.the-undercroft'] }); expect(t.s.units.some((u) => hasCond(u, 'hidden'))).toBe(false);
  });
  it('audit rule.11-4 (15768): not in the Town Phase of the retirement, not to a Component that is not built, never a second time, and one for each', () => {
    const t = town([10, 1, 1], (p) => { p.comps = ['comp.the-vault', 'comp.the-barracks']; p.vets = [{ ...vet('comp.the-barracks'), id: 'v0' }]; }).say({ order: 'retire', hero: 'h1' }), o = (hero: string, comp: string) => ({ order: 'assign', hero, comp }); expect(check(t.c, o('h1', 'comp.the-vault'))).toMatch(/next Town Phase/);
    t.free().say('end').to('town.act');
    expect([check(t.c, o('h1', 'comp.the-arcanum')), check(t.c, o('h1', 'comp.the-barracks')), check(t.c, o('v0', 'comp.the-vault'))]).toEqual([expect.stringMatching(/not been completed/), expect.stringMatching(/already/), expect.stringMatching(/reassigned/)]);
    t.say(o('h1', 'comp.the-vault')); expect(t.p().town!.reserve).toBe(40); expect(check(t.c, o('h1', 'comp.the-vault'))).not.toBeNull();
  });
});

it('audit town.accept-contract (15525, 11039): a Group that an event has sent is not defeated while more of that event wait for room, whatever waits for another event is no matter, and nobody has the Monsters that no party felled', () => {
  const c = Camp.at('rival').to('battle').c, look = (wait: unknown[], felled: Record<number, number> = { 1: 0 }): number => {
    const s = structuredClone(new Camp(c).state()), mon = (id: number, at: string) => ({ ...s.units[0], id, key: 'mon.goblin', kind: 'monster', side: 2, group: 1, at }) as never;
    s.units = [...s.units.slice(0, 8), mon(8, 'dead'), mon(9, 'gone')];
    s.groups = [{ n: 1, name: 'Goblins', units: [8, 9], awake: true, x: { sent: 'pack' } }] as never;
    s.scen.$late = wait as never; s.scen.$felled = felled as never; // D-1068 (owner): the party that fells the last Monster of a Group.
    return contractFacts(c, s)[0].groups;
  };
  const late = (key: string): unknown => ({ t: 'new', d: { key, units: [{ m: 'mon.goblin', n: 1 }], sq: 0 }, sq: 0, r: 1 });
  expect([look([]), look([late('pack')]), look([late('other'), { t: 'object', sq: 0, r: 1 }]), look([], { 1: 1 }), look([], {})]).toEqual([1, 0, 1, 0, 0]);
});
