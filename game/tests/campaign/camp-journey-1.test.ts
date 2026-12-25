import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { ACTIONS, battleOf, JOURNEYS, openCampaign, type Campaign, type Roll } from '../../src/campaign/index.ts';
import { WAIT } from '../../src/campaign/core.ts';
import { toll } from '../../src/campaign/town.ts';
import { audit, Camp, heroes } from '../../src/campaign/bench.ts';
import { initBonus } from '../../src/engine/battle.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { C, newGame, SETUP, step } from '../../src/engine/index.ts';
import { stand } from '../../src/engine/setup.ts';
import type { Obj, State } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { board, ready, Table } from '../kit.ts';

let db: Db;
const acts = { ...ACTIONS };
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); C.load({ batch: 'test', source: '', rules: { 'fx.test.hex': { tags: ['curse'] } } }); });
afterEach(() => { for (const k in ACTIONS) delete ACTIONS[k]; Object.assign(ACTIONS, acts); });

type Land = 'greenmark' | 'ashlands';
const road = (scenario: number, event = 5): Roll[] => [[6, scenario, 'Core Scenario'], [10, event, 'Event']];
interface Trip { lvl?: number[]; go?: string[]; f?: (c: Campaign) => void; more?: Roll[]; win?: Parameters<Camp['win']>[0] }
/** A solo party comes home from this Climate with this result. `more`: the rolls that the result itself asks for. */
const home = (land: Land, n: number, o: Trip = {}): Camp => { const lvl = o.lvl ?? [1, 1]; return Camp.at('solo', lvl, o.f).dice(...road(2), [20, n, 'Journey'], ...(o.more ?? [])).go(...(o.go ?? heroes(...lvl).map((h) => h.id))).say(land).win(o.win); };
/** A rival campaign: both parties go to this Climate, side 0 has result n, and side 1 has a calm return. */
const duel = (land: Land, n: number, m = 10, more: Roll[] = []): Camp => Camp.at('rival', [1, 1], undefined, [6, land === 'greenmark' ? 1 : 2, 'Climate'], [6, 2, 'Core Scenario'], [10, 5, 'Event'], [10, 5, 'Event'], [20, n, 'Journey'], ...more, [20, m, 'Journey']).go('h1', 'h2').win();
/** On to the next battle: out of Town, and to the Greenmark. */
const again = (t: Camp, o: { go?: string[]; event?: number; dice?: Roll[] } = {}): Camp => { t.to('town.act').say('end').dice(...(o.dice ?? road(3, o.event))); return t.go(...(o.go ?? t.p().heroes.map((m) => m.hero.id))).say('greenmark'); };
const unit = (s: State, id: string) => s.units.find((u) => u.key === `hero:${id}`)!;
const fit = (id = 'h1'): { hp: number; luck: number } => { const s = Camp.at('solo', [1, 1]).dice(...road(2)).go('h1', 'h2').say('greenmark').state(); return { hp: unit(s, id).hp, luck: unit(s, id).luck }; };
const has = (t: Camp, e: string, side = 0): number => t.p(side).storage.reduce((n, x) => n + (x.e === e ? x.q : 0), 0);
const coins = (t: Camp): number => t.p().coins;
/** The battle that is due, on a small board, with its battle rules at work. The letters are the Heroes in order. */
const arena = (c: Campaign, rows: string[], names: string, f?: (s: State) => void): Table => {
  const b = battleOf(c), was = SETUP.build;
  try {
    SETUP.build = (s) => { const at = [...names].map((n) => { const y = rows.findIndex((r) => r.includes(n)); return y * 24 + rows[y].indexOf(n); }); s.units.forEach((u, i) => stand(s, u, at[i])); f?.(s); };
    const s = newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(rows) }).state;
    s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask = { ...s.ask!, point: 'pick', title: 'idle', options: [{ id: 'idle', label: 'idle' }] } as never;
    return new Table(s, Object.fromEntries([...names].map((n, i) => [n, i])));
  } finally { SETUP.build = was; }
};
/** One Check of a Hero with these dice. Returns its event: the last one, if Luck rolled it again. */
const chk = (t: Table, u: string, ab: string, d: number[], x: Record<string, unknown> = {}): Record<string, any> => { t.dice(...d.map((r): Roll => [20, r])).run((g) => { g.push('check', { u: t.id(u), ab, kind: 'check', why: 'Test', ent: 'rule.2-3', ...x }); }); expect(t.left).toBe(0); return t.last.concat(t.ev).filter((e) => e.t === 'check').at(-1)!; };
/** A Town action with this price in place of the real one, so that only the reduction is on trial. */
const shop = (id: string, n: number): void => { ACTIONS[id] = { no: () => null, run: (k, f) => { if (!toll(k, f, id, n)) return WAIT; } }; };
/** What the action costs with every reduction on offer, twice in a row. */
const prices = (t: Camp, id: string): number[] => { const out: number[] = []; for (let i = 0; i < 2; i++) { const was = coins(t); t.say(id); const o = t.q.at === 'town.price' ? t.q.options.find((x) => x.id !== 'full')! : null; if (o) t.say(o.id); out.push(was - coins(t)); } return out; };

/** The Coins that a result brings, and nothing else happens. */
const only = (t: Camp): void => { expect(t.p().next).toEqual([]); expect(t.p().mods).toEqual([]); expect(audit({ ...t.c, parties: [] })).toEqual([]); };

describe('the Greenmark', () => {
  it('jny.greenmark.1 (15309): Bandit Toll takes 3c, and no more than there is', () => {
    const t = home('greenmark', 1);
    expect(coins(t)).toBe(17); only(t);
    expect(coins(home('greenmark', 1, { f: (c) => { c.parties[0].coins = 2; } }))).toBe(0);
    expect(coins(home('greenmark', 1, { f: (c) => { c.parties[0].coins = 0; } }))).toBe(0);
    // Each party has its own Journey.
    const r = duel('greenmark', 1); expect([r.p(0).coins, r.p(1).coins]).toEqual([17, 20]);
  });
  it('jny.greenmark.2 (15310): Dire Wolf Trail costs one random Hero 1d8 + half APL HP, rounded up, down to 1 HP', () => {
    // APL 3: half of it is 2.
    const t = home('greenmark', 2, { lvl: [3, 3], more: [[2, 2], [8, 6]] });
    expect(t.p().next).toEqual([{ ent: 'jny.greenmark.2', from: 'journey', hero: 'h2', x: { k: 'hp', n: 8 } }]);
    const s = again(t).state(), full = unit(s, 'h1').hp;
    expect(unit(s, 'h2').hp).toBe(full - 8);
    const weak = home('greenmark', 2, { lvl: [1], more: [[8, 8]] }).set((c) => { c.parties[0].heroes[0].hero.hpMax = 5; });
    expect(weak.p().next[0].x).toEqual({ k: 'hp', n: 9 });
    expect(unit(again(weak).state(), 'h1').hp).toBe(1);
  });
  it('jny.greenmark.2 (15310): only among the living of the Active Party, and lost on nobody without one', () => {
    // h2 dies, and h3 is on the Bench: h1 is the only one left, and nobody rolls for it.
    const t = home('greenmark', 2, { lvl: [1, 1, 1], go: ['h1', 'h2'], more: [[8, 1]], win: (u) => { u('h2').wounds = 3; u('h2').at = 'dead'; } });
    expect(t.p().next.map((n) => n.hero)).toEqual(['h1']);
    const none = home('greenmark', 2, { lvl: [1, 1], go: ['h1'], more: [], win: (u) => { u('h1').wounds = 3; u('h1').at = 'dead'; } });
    expect(none.p().next).toEqual([]);
    expect(none.p().heroes.map((m) => m.hero.id)).toEqual(['h2']);
  });
  it('jny.greenmark.2 (15310): it is for the next adventure, and a Hero who stays at home then has nothing of it later', () => {
    const t = again(home('greenmark', 2, { more: [[2, 1], [8, 4]] }), { go: ['h2'] });
    expect(unit(t.state(), 'h2').hp).toBe(fit().hp);
    t.dice([20, 10, 'Journey']).win().say('end').dice(...road(4)).go('h1', 'h2').say('greenmark');
    expect(unit(t.state(), 'h1').hp).toBe(fit().hp);
  });
  it('jny.greenmark.3 (15311): Herbal Hollow gives one set of Bandages', () => { const t = home('greenmark', 3); expect(t.p().storage).toEqual([{ e: 'gear.bandages', q: 1 }]); expect(coins(t)).toBe(20); });
  it("jny.greenmark.4 (15312): Hunter's Path tells the setup sequence which one Hero may deploy 2\" farther forward", () => {
    const t = home('greenmark', 4);
    expect(t.q).toMatchObject({ at: 'outcome.who', side: 0, min: 1, max: 1 });
    expect(battleOf(again(t.say('h2')).c).setup.carried).toEqual({ forward: [{ side: 0, ent: 'jny.greenmark.4', hero: 'h2', n: 2 }] });
    expect(battleOf(again(home('greenmark', 4).say('h2'), { go: ['h1'] }).c).setup.carried).toBeUndefined();
  });
  it('jny.greenmark.5 (15313): Antlered Path Shrine lends 1 Luck Point to the first SPI Check, and takes it back unspent', () => {
    const start = (): Table => arena(again(home('greenmark', 5).say('h1')).c, ['AB......'], 'AB').set((s) => { for (const u of s.units) u.luck = 0; });
    // An INT Check is none of its business, and without Luck nobody is asked.
    const t = start();
    chk(t, 'A', 'INT', [2]); expect(t.asked.filter((a) => a.point === 'luck')).toHaveLength(0);
    t.say('Spend Luck');
    expect(chk(t, 'A', 'SPI', [2, 20]).ok).toBe(true);
    expect(t.u('A').luck).toBe(0);
    // It is gone.
    expect(chk(t, 'A', 'SPI', [2]).ok).toBe(false);
    expect(t.asked.filter((a) => a.point === 'luck')).toHaveLength(1);
    // Kept, it is lost with the first SPI Check, even one that passes.
    const u = start(); chk(u, 'A', 'SPI', [20]); expect(u.u('A').luck).toBe(0);
    chk(u, 'A', 'SPI', [2]); expect(u.asked.filter((a) => a.point === 'luck')).toHaveLength(1);
    // Nobody else has it.
    const v = start(); chk(v, 'B', 'SPI', [2]); expect(v.asked.filter((a) => a.point === 'luck')).toHaveLength(0);
  });
  it('jny.greenmark.5 (15313): or to the first Injuries Roll, whichever comes first', () => {
    const start = (): Table => arena(again(home('greenmark', 5).say('h1')).c, ['AB......'], 'AB').set((s) => { for (const u of s.units) u.luck = 0; }), hurt = (t: Table, u: string, ...d: number[]): number[] => { t.dice(...d.map((r): Roll => [20, r, 'Injuries'])).run((g) => { g.push('injury', { u: t.id(u) }); }); expect(t.left).toBe(0); return t.u(u).injuries; };
    const t = start().say('Spend the Luck');
    expect(hurt(t, 'A', 1, 8)).toEqual([8]);
    expect(t.u('A').at).toBe('in');
    // Once: neither the next one nor an SPI Check has it.
    expect(hurt(t, 'A', 4)).toEqual([8, 4]);
    chk(t, 'A', 'SPI', [2]); expect(t.asked.filter((a) => a.point === 'luck')).toHaveLength(0);
    // Kept as it is.
    expect(hurt(start().say('Keep it'), 'A', 9)).toEqual([9]);
    // After an SPI Check it is too late, and others never had it.
    const u = start(); chk(u, 'A', 'SPI', [20]); expect(hurt(u, 'A', 9)).toEqual([9]);
    const v = start(); expect(hurt(v, 'B', 9)).toEqual([9]); expect(v.asked.filter((a) => a.title.includes('Injuries'))).toHaveLength(0);
  });
  it('jny.greenmark.5 (15313): 1 above the maximum and no further, so another extra point comes to nothing', () => {
    const t = again(home('greenmark', 5).say('h1'), { event: 7 }).say('h1');
    expect(unit(t.state(), 'h1').luck).toBe(fit().luck);
    expect(unit(t.state(), 'h1').rules.some((r) => r.r === 'jny.greenmark.5')).toBe(true);
    const u = again(home('greenmark', 5).say('h1'), { event: 7 }).say('h2');
    expect(unit(u.state(), 'h2').luck).toBe(fit().luck + 1);
  });
  it('jny.greenmark.6 (15314): Broken Cart Track leaves 3 TAP, unless the party pays 3c first', () => {
    const t = home('greenmark', 6); expect(t.q).toMatchObject({ at: 'outcome.choice', side: 0 });
    const paid = home('greenmark', 6).say('0'), not = home('greenmark', 6).say('1');
    expect([coins(paid), paid.p().town!.tap, coins(not), not.p().town!.tap]).toEqual([17, 4, 20, 3]);
    const poor = home('greenmark', 6, { f: (c) => { c.parties[0].coins = 2; } });
    if (poor.q.at === 'outcome.choice') { expect(poor.q.options[0].no).toMatch(/3c/); poor.say('1'); }
    expect([coins(poor), poor.p().town!.tap]).toEqual([2, 3]);
    // The Town Phase after that has 4 again.
    again(not).dice([20, 10, 'Journey']).win(); expect(not.p().town!.tap).toBe(4);
  });
  it('jny.greenmark.7 (15315): Greythorn Forester takes 2c off one purchase at the Grand Hall in this Town Phase', () => {
    shop('town.buy-and-sell-goods', 7);
    const t = home('greenmark', 7); expect(prices(t, 'town.buy-and-sell-goods')).toEqual([5, 7]);
    // Never below 0c.
    shop('town.buy-and-sell-goods', 1); expect(prices(home('greenmark', 7), 'town.buy-and-sell-goods')).toEqual([0, 1]);
    // Not at another place, and a recruit is no purchase.
    shop('town.masterwork-upgrade', 7); expect(prices(home('greenmark', 7), 'town.masterwork-upgrade')).toEqual([7, 7]);
    shop('town.recruit-hero', 5); expect(prices(home('greenmark', 7), 'town.recruit-hero')).toEqual([5, 5]);
    // Unused, it is gone with the Town Phase.
    shop('town.buy-and-sell-goods', 7);
    const u = again(home('greenmark', 7)).dice([20, 10, 'Journey']).win(); expect(prices(u, 'town.buy-and-sell-goods')).toEqual([7, 7]);
  });
  it('jny.greenmark.8 (15316): Quiet Stream ignores the first Bleeding, Burning, or Poisoned of the chosen Hero', () => {
    const start = (): Table => arena(again(home('greenmark', 8).say('h1')).c, ['AB......'], 'AB'), names = (t: Table, u: string): string[] => t.u(u).cond.map((c) => c.c);
    for (const c of ['bleeding', 'burning', 'poisoned'] as const) {
      const t = start().run((g) => { addCond(g, g.s.units[0], 'weakened', {}); });
      expect(names(t, 'A')).toEqual(['weakened']);
      t.run((g) => { addCond(g, g.s.units[0], c, c === 'poisoned' ? { d: 6 } : {}); }); expect(names(t, 'A')).toEqual(['weakened']);
      // The first of the three only: the next one works, of whatever kind, and also of the same kind.
      t.run((g) => { addCond(g, g.s.units[0], c, c === 'poisoned' ? { d: 6 } : {}); }); expect(names(t, 'A')).toEqual(['weakened', c]);
    }
    const u = start().run((g) => { addCond(g, g.s.units[0], 'bleeding', {}); addCond(g, g.s.units[1], 'burning', {}); }).run((g) => { addCond(g, g.s.units[0], 'burning', {}); });
    expect([names(u, 'A'), names(u, 'B')]).toEqual([['burning'], ['burning']]);
  });
  it('jny.greenmark.8 (15316): what an enemy inflicts is ignored without making the Hero immune to the next one', () => {
    const t = arena(again(home('greenmark', 8).say('h1')).c, ['AB......'], 'AB').set((s) => { s.units[1].side = 1; });
    const burn = (): void => { t.run((g) => { addCond(g, g.s.units[0], 'burning', { by: 1 }); }); };
    burn(); expect(t.u('A').cond).toEqual([]); expect(t.u('A').lock).toEqual([]);
    burn(); expect(t.u('A').cond.map((c) => c.c)).toEqual(['burning']);
  });
  it('jny.greenmark.9 (15317): Buried Cache is worth 1c', () => { const t = home('greenmark', 9); expect(coins(t)).toBe(21); only(t); });
  it('jny.greenmark.10 (15318): Calm Return does nothing', () => { const t = home('greenmark', 10); expect(coins(t)).toBe(20); expect(t.p().storage).toEqual([]); only(t); });
  it('jny.greenmark.11 (15319): Game Trail tells the setup sequence that the party may reroll one Group result', () => {
    expect(battleOf(again(home('greenmark', 11)).c).setup.carried).toEqual({ regroup: [{ side: 0, ent: 'jny.greenmark.11', n: 1 }] });
  });
  it('jny.greenmark.12 (15320): Travelling Peddler sells one Tier 1 consumable at 75%, rounded up, and it may be sold again', () => {
    const t = home('greenmark', 12); expect(t.q.at).toBe('outcome.buy');
    const ids = t.q.options.map((o) => o.id);
    // Alchemist's Fire costs 2c, and 75% of that is 1.5c. The Remove Curse potion is far above Tier 1.
    expect(t.q.options.find((o) => o.id === 'pot.t1.alchemists-fire')!.note).toBe('2c');
    expect(ids.filter((x) => /\.t[2-5]\./.test(x))).toEqual([]);
    expect(ids.some((x) => x.startsWith('scr.')) && ids.some((x) => x.startsWith('psn.'))).toBe(true);
    // A price where the reduction shows: 75% of the list price, rounded up.
    for (const o of t.q.options) if (o.id.startsWith('scr.')) { const p = db.scrolls.get(o.id).cost!; expect(o.note).toBe(`${Math.ceil((p * 3) / 4)}c`); }
    t.say('pot.t1.alchemists-fire'); expect(coins(t)).toBe(18); expect(t.p().storage).toEqual([{ e: 'pot.t1.alchemists-fire', q: 1 }]); expect(t.q.at).toBe('town.act');
    const no = home('greenmark', 12).say('none'); expect([coins(no), no.p().storage.length]).toEqual([20, 0]);
    const poor = home('greenmark', 12, { f: (c) => { c.parties[0].coins = 0; } });
    if (poor.q.at === 'outcome.buy') { expect(poor.q.options.filter((o) => !o.no).map((o) => o.id)).toEqual(['none']); poor.say('none'); }
    expect(poor.p().storage).toEqual([]);
  });
  it('jny.greenmark.13 (15321): Sacred Oak gives one Hero Advantage on their first SPI Check only', () => {
    const t = arena(again(home('greenmark', 13).say('h1')).c, ['AB......'], 'AB');
    chk(t, 'B', 'SPI', [20]); chk(t, 'A', 'INT', [20]);
    expect(chk(t, 'A', 'SPI', [2, 20]).nat).toBe(20);
    chk(t, 'A', 'SPI', [20]);
  });
  it('jny.greenmark.14 (15322): Rope Bridge takes one random carried mundane item, or 1c', () => {
    const pack = (c: Campaign): void => { c.parties[0].heroes[0].hero.items = [{ e: 'pot.t1.antitoxin', q: 1 }, { e: 'wpn.dagger', q: 1 }, { e: 'wpn.longsword', q: 1, qual: ['qual.w.masterwork'], slot: 'both' }]; c.parties[0].storage = [{ e: 'wpn.mace', q: 1 }]; };
    const t = home('greenmark', 14, { f: pack }); expect(t.q).toMatchObject({ at: 'outcome.pay' }); expect(t.q.title).toMatch(/Dagger/);
    const left = (x: Camp): string[] => x.m('h1').hero.items.map((i) => i.e);
    const paid = home('greenmark', 14, { f: pack }).say('pay'), lost = home('greenmark', 14, { f: pack }).say('no');
    expect([coins(paid), left(paid).includes('wpn.dagger'), coins(lost), left(lost)]).toEqual([19, true, 20, ['pot.t1.antitoxin', 'wpn.longsword']]);
    // Storage at home is not carried.
    expect(lost.p().storage).toEqual([{ e: 'wpn.mace', q: 1 }]);
    // Without a Coin it is gone, and without such an item nothing happens.
    const poor = home('greenmark', 14, { f: (c) => { pack(c); c.parties[0].coins = 0; } }); expect(poor.q.at).toBe('town.act'); expect(left(poor)).not.toContain('wpn.dagger');
    const none = home('greenmark', 14); expect([none.q.at, coins(none)]).toEqual(['town.act', 20]);
  });
  it('jny.greenmark.15 (15323): Dry Camp gives a chosen Hero 1 more Luck Point, 1 above the maximum and no further', () => {
    const t = home('greenmark', 15); expect(t.q).toMatchObject({ at: 'outcome.who', min: 1, max: 1 });
    const s = again(t.say('h2')).state(); expect([unit(s, 'h1').luck, unit(s, 'h2').luck]).toEqual([fit().luck, fit().luck + 1]);
    expect(unit(again(home('greenmark', 15).say('h2'), { event: 7 }).say('h2').state(), 'h2').luck).toBe(fit().luck + 1);
  });
  it("jny.greenmark.16 (15324): Poacher's Notes reveals one random hidden hazard after setup, and no other token", () => {
    const token = (s: State, x: Partial<Obj>): void => { s.objs.push({ id: s.objs.length, kind: 'token', key: `o${s.objs.length}`, name: 'Token', sq: 30 + s.objs.length, held: -1, ...x } as Obj); };
    const lay = (n: number) => (s: State): void => { token(s, { kind: 'chest', secret: 'Heirloom', known: [] }); token(s, { tags: ['trap'], secret: 'Blank', known: [] }); for (let i = 0; i < n; i++) token(s, { kind: 'hazard', secret: 'Darts', known: [] }); };
    const open = (t: Table): number[] => t.s.objs.filter((o) => o.secret !== undefined && !o.known).map((o) => o.id), c = again(home('greenmark', 16)).c;
    const t = arena(c, ['AB......'], 'AB', lay(3)); expect(open(t)).toHaveLength(1); expect(open(t)[0]).toBeGreaterThan(1);
    expect(open(arena(c, ['AB......'], 'AB', lay(1)))).toEqual([2]);
    expect(open(arena(c, ['AB......'], 'AB', lay(0)))).toEqual([]);
    expect(open(arena(again(home('greenmark', 10)).c, ['AB......'], 'AB', lay(3)))).toEqual([]);
    // Two parties with the same result: two hazards.
    const r = duel('greenmark', 16, 16); r.to('town.act', 0).say('end').to('town.act', 1).free().say('end').to('battle');
    expect(open(arena(r.c, ['ABCD....'], 'ABCD', lay(3)))).toHaveLength(2);
  });
  it('jny.greenmark.17 (15325): Moonlit March adds 1 to the Round 1 Initiative roll, in solo play and against a rival', () => {
    const at = (t: Table, side: 0 | 1, round: number): number => initBonus({ ...t.s, round }, side).reduce((n, p) => n + p.n, 0);
    const t = arena(again(home('greenmark', 17)).c, ['AB......'], 'AB'); expect([at(t, 0, 1), at(t, 0, 2)]).toEqual([1, 0]);
    const r = duel('greenmark', 17).to('town.act', 0).say('end').to('town.act', 1).dice([6, 1], [6, 3], [10, 5], [10, 5]).say('end').to('battle'), u = arena(r.c, ['ABCD....'], 'ABCD');
    expect([at(u, 0, 1), at(u, 1, 1), at(u, 0, 2)]).toEqual([1, 0, 0]);
  });
  it('jny.greenmark.18 (15326): Strange Tracks adds one Resting Random Monster Group, within the cap of six', () => {
    const v = battleOf(again(home('greenmark', 18)).c).opts.variants!; expect(v).toContain('groups:1');
    const def = SCN.scenarios.get('scn.basic-1')!, id = 'scn.basic-1', set = (x: object): void => { SCN.scenarios.set(id, { ...def, groups: undefined, finalGroups: undefined, clock: undefined, random: [{ at: 'e1', awake: true, fixed: () => [{ mon: 'mon.dire-wolf', n: 1 }] }], ...x } as never); };
    const play = (variants: string[]): State => { const b = battleOf(again(home('greenmark', 10, { lvl: [1] })).c); return newGame({ ...b.opts, scenario: id, variants: [...variants, 'auto-setup', 'sec:none'], weather: 'none' }, b.setup).state; };
    try {
      set({});
      // One Hero: 2 Final Random Monster Groups (10.6.4), and now 3.
      expect([play([]).groups.length, play(['groups:1']).groups.length]).toEqual([2, 3]);
      expect(play(['groups:1']).groups[2].awake).toBe(false);
      set({ reserve: 4 }); expect(play(['groups:1']).groups.length).toBe(2);
    } finally { SCN.scenarios.set(id, def); }
  });
  it('jny.greenmark.19 (15327): Woodland Pilgrims take 2c off one paid Chapel service in this Town Phase', () => {
    // Chirurgeon's Care for a Hero at Level 1: 6c.
    const t = home('greenmark', 19, { win: (u) => { u('h1').wounds = 2; } }), pick = (): void => { t.say('town.chirurgeons-care'); if (t.q.at === 'town.hero') t.say('h1'); if (t.q.at === 'town.price') t.say(t.q.options.find((o) => o.id !== 'full')!.id); };
    pick(); expect(coins(t)).toBe(16); pick(); expect(coins(t)).toBe(10); expect(t.m('h1').hero.wounds).toBe(0);
    // A service without a price does not use it up.
    shop('town.quiet-the-bells', 0); shop('town.cleanse-affliction', 3);
    const u = home('greenmark', 19); u.say('town.quiet-the-bells'); expect(prices(u.set((c) => { c.parties[0].town!.tap = 4; }), 'town.cleanse-affliction')).toEqual([1, 3]);
    shop('town.scribe-scroll', 3); expect(prices(home('greenmark', 19), 'town.scribe-scroll')).toEqual([3, 3]);
  });
  it("jny.greenmark.20 (15328): King's Deer Crossing gives 1c and Bandages", () => { const t = home('greenmark', 20); expect([coins(t), has(t, 'gear.bandages')]).toEqual([21, 1]); });
});

describe('the Ashlands', () => {
  it('jny.ashlands.1 (15334): Falling Masonry costs one random Hero 1d6 HP, down to 1 HP, whatever the APL', () => {
    const t = home('ashlands', 1, { lvl: [5, 5], more: [[2, 1], [6, 4]] }); expect(t.p().next).toEqual([{ ent: 'jny.ashlands.1', from: 'journey', hero: 'h1', x: { k: 'hp', n: 4 } }]);
    const s = again(t).state(); expect(unit(s, 'h2').hp - unit(s, 'h1').hp).toBe(4);
    const weak = home('ashlands', 1, { lvl: [1], more: [[6, 6]] }).set((c) => { c.parties[0].heroes[0].hero.hpMax = 4; }); expect(unit(again(weak).state(), 'h1').hp).toBe(1);
  });
  it('jny.ashlands.2 (15335): Dust-Choked Lungs weaken one random Hero until the end of their first activation', () => {
    const t = arena(again(home('ashlands', 2, { more: [[2, 2]] })).c, ['AB......'], 'AB'), weak = (): string[] => ['A', 'B'].filter((x) => t.u(x).cond.some((c) => c.c === 'weakened'));
    expect(weak()).toEqual(['B']); t.start('A').end(); expect(weak()).toEqual(['B']); t.start('B'); expect(weak()).toEqual(['B']); t.end(); expect(weak()).toEqual([]);
  });
  it("jny.ashlands.3 (15336): Hollow Crown's Vault Mark gives 2c, and the party Advantage on its first INT Check on a lock or a sealed door", () => {
    const h = home('ashlands', 3); expect(coins(h)).toBe(22);
    const t = arena(again(h).c, ['AB......'], 'AB'), lock = { kind: 'interact', e: { about: ['lock'] } }, door = { kind: 'interact', e: { about: ['door'] } };
    // Not another ability, not another object, and not without an Interact.
    chk(t, 'A', 'DEX', [20], lock); chk(t, 'A', 'INT', [20], { kind: 'interact', e: { about: ['clue'] } }); chk(t, 'A', 'INT', [20], { e: { about: ['lock'] } });
    expect(chk(t, 'B', 'INT', [2, 20], door).nat).toBe(20);
    // One for the whole party.
    chk(t, 'A', 'INT', [20], lock); chk(t, 'B', 'INT', [20], lock);
  });
  it('jny.ashlands.4 (15337): Cracked Reliquary gives one random Tier 1 Scroll', () => {
    const t = Camp.at('solo', [1, 1]).dice(...road(2), [20, 4, 'Journey']).go('h1', 'h2').say('ashlands').free();
    t.outs(JOURNEYS['jny.ashlands.4'], 'jny.ashlands.4'); expect(t.p().storage).toHaveLength(1);
    const it = t.p().storage[0]; expect([it.q, db.scrolls.get(it.e).tier]).toEqual([1, 1]); expect(coins(t)).toBe(20);
  });
  it('jny.ashlands.5 (15338): Collapsed Causeway leaves 3 TAP, with nothing to pay', () => {
    const t = home('ashlands', 5); expect([t.q.at, t.p().town!.tap, coins(t)]).toEqual(['town.act', 3, 20]);
    again(t).dice([20, 10, 'Journey']).win(); expect(t.p().town!.tap).toBe(4);
  });
  it('jny.ashlands.6 (15339): Relic Broker is on the books for one sale at 75% in this Town Phase', () => {
    const t = home('ashlands', 6); expect(t.p().mods).toEqual([{ k: 'sale', pct: 75, uses: 1, ent: 'jny.ashlands.6' }]);
    t.say('end'); expect(t.p().mods).toEqual([]);
  });
  it('jny.ashlands.7 (15340): Ashen Courtyard gives 1 Antitoxin, and a chosen Hero Advantage on the first Check against a curse', () => {
    const h = home('ashlands', 7); expect(h.q.at).toBe('outcome.who'); expect(has(h, 'pot.t1.antitoxin')).toBe(1);
    const t = arena(again(h.say('h1')).c, ['AB......'], 'AB'), curse = { e: { resists: ['cursed'] } };
    chk(t, 'B', 'SPI', [20], curse); chk(t, 'A', 'SPI', [20], { e: { resists: ['frightened'] } });
    // Any ability, and once.
    expect(chk(t, 'A', 'STR', [2, 20], curse).nat).toBe(20); chk(t, 'A', 'SPI', [20], curse);
    // What calls itself a curse counts too.
    const u = arena(again(home('ashlands', 7).say('h1')).c, ['AB......'], 'AB'); expect(chk(u, 'A', 'INT', [2, 20], { ent: 'fx.test.hex' }).nat).toBe(20);
  });
  it('jny.ashlands.8 (15341): Pilfered Coin Purse takes 1c, and nothing from an empty Treasury', () => {
    const t = home('ashlands', 8); expect(coins(t)).toBe(19); only(t);
    expect(coins(home('ashlands', 8, { f: (c) => { c.parties[0].coins = 0; } }))).toBe(0);
  });
  it("jny.ashlands.9 (15342): Surveyor's Map offers a second Core Scenario of the Climate in solo play", () => {
    const t = again(home('ashlands', 9), { dice: [[6, 3, 'Core Scenario'], [6, 5, 'Core Scenario'], [10, 5, 'Event']] });
    expect(t.q).toMatchObject({ at: 'scenario', options: [{ id: 'scn.greenmark-3' }, { id: 'scn.greenmark-5' }] });
    t.say('scn.greenmark-5'); expect(t.c.adv!.scenario).toBe('scn.greenmark-5'); expect(battleOf(t.c).setup.carried).toBeUndefined();
    // For the next adventure only.
    t.dice([20, 10, 'Journey']).win(); again(t, { dice: road(2) }); expect(t.q.at).toBe('battle');
  });
  it("jny.ashlands.9 (15342): Surveyor's Map wins the Setup Roll-off against a rival, and two of them cancel", () => {
    const next = (m: number): Camp => duel('ashlands', 9, m).to('town.act', 0).say('end').to('town.act', 1).dice([6, 1], [6, 3], [10, 5], [10, 5]).say('end').to('battle');
    expect(battleOf(next(10).c).setup.carried).toEqual({ rolloff: 0 }); expect(battleOf(next(9).c).setup.carried).toBeUndefined();
  });
  it('jny.ashlands.10 (15343): Uneventful Return does nothing', () => { const t = home('ashlands', 10); expect(coins(t)).toBe(20); expect(t.p().storage).toEqual([]); only(t); });
  it('jny.ashlands.11 (15344): Broken Idol adds 1 to the first INT Check of a chosen Hero', () => {
    const t = arena(again(home('ashlands', 11).say('h2')).c, ['AB......'], 'AB'), base = chk(t, 'A', 'INT', [10]).mod;
    expect(chk(t, 'B', 'SPI', [10]).mod).toBe(chk(t, 'A', 'SPI', [10]).mod);
    expect([chk(t, 'B', 'INT', [10]).mod, chk(t, 'B', 'INT', [10]).mod]).toEqual([base + 1, base]);
  });
  it('jny.ashlands.12 (15345): Lingering Hex frightens one random Hero who fails an SPI Check', () => {
    const calm = home('ashlands', 12, { more: [[2, 2], [20, 20, 'SPI']] }); expect(calm.p().next).toEqual([]);
    // A last Luck Point may roll it again, so both have none left here.
    const t = home('ashlands', 12, { lvl: [1, 1, 1], more: [[3, 2], [20, 1, 'SPI']], win: (u) => { u('h1').luck = 0; u('h2').luck = 0; } });
    expect(t.p().next).toEqual([{ ent: 'jny.ashlands.12', from: 'journey', hero: 'h2', x: { k: 'cond', c: 'frightened' } }]);
    again(t);
    // Of the nearest enemy, until the end of their first activation. Without an enemy it does not come.
    expect(arena(t.c, ['ABC.....'], 'ABC').u('B').cond).toEqual([]);
    const u = arena(t.c, ['ABC.....'], 'ABC', (s) => { s.units[0].side = 1; }); expect(u.u('B').cond).toMatchObject([{ c: 'frightened', of: 0 }]);
    u.start('B').end(); expect(u.u('B').cond).toEqual([]);
  });
  it("jny.ashlands.13 (15346): Stone-Cutter's Kit takes 4c off one Ironworks action in this Town Phase", () => {
    shop('town.masterwork-upgrade', 9); expect(prices(home('ashlands', 13), 'town.masterwork-upgrade')).toEqual([5, 9]);
    shop('town.masterwork-upgrade', 3); expect(prices(home('ashlands', 13), 'town.masterwork-upgrade')).toEqual([0, 3]);
    shop('town.scribe-scroll', 9); expect(prices(home('ashlands', 13), 'town.scribe-scroll')).toEqual([9, 9]);
  });
  it('jny.ashlands.14 (15347): Hidden Amphora holds 1 Antitoxin and 1c', () => { const t = home('ashlands', 14); expect([coins(t), has(t, 'pot.t1.antitoxin')]).toEqual([21, 1]); });
  it('jny.ashlands.15 (15348): Old Pilgrim Road gives a chosen Hero 1 more Luck Point, 1 above the maximum', () => {
    const s = again(home('ashlands', 15).say('h1')).state(); expect([unit(s, 'h1').luck, unit(s, 'h2').luck]).toEqual([fit().luck + 1, fit().luck]);
    expect(unit(again(home('ashlands', 15).say('h1'), { go: ['h2'] }).state(), 'h2').luck).toBe(fit().luck);
  });
  it('jny.ashlands.16 (15349): Whispering Arch rolls the next Weather twice, and the players choose', () => {
    const of = (r: number): string => db.weather.all.find((w) => w.climate === 'greenmark' && r >= w.roll[0] && r <= w.roll[1])!.id, a = of(1), b = of(6);
    const t = again(home('ashlands', 16), { dice: [...road(3), [6, 1, 'Weather'], [6, 6, 'Weather']] });
    expect(t.q).toMatchObject({ at: 'weather', side: 0, options: [{ id: a }, { id: b }] });
    expect(battleOf(t.say(b).c).opts.weather).toBe(b);
    t.dice([20, 10, 'Journey']).win(); expect(battleOf(again(t, { dice: road(2) }).c).opts.weather).toBeUndefined();
  });
  it('jny.ashlands.17 (15350): Looted Burial Niche is one random Tier 2 Special Item or 4c, as the party chooses', () => {
    const t = home('ashlands', 17); expect(t.q).toMatchObject({ at: 'outcome.choice', side: 0 });
    const c = home('ashlands', 17).say('1'); expect([coins(c), c.p().storage.length]).toEqual([24, 0]);
    // Six of them: a d6.
    const i = home('ashlands', 17, { more: [[6, 2]] }).say('0'); expect(i.p().storage).toEqual([{ e: 'itm.vanes-marginal-notes', q: 1 }]); expect(coins(i)).toBe(20);
  });
  it('jny.ashlands.18 (15351): Ruin Vermin cost one random Hero 1d4 HP and leave the same Hero Poisoned [d4]', () => {
    const t = again(home('ashlands', 18, { more: [[2, 2], [4, 3]] })), s = t.state(); expect([unit(s, 'h1').hp, unit(s, 'h2').hp]).toEqual([fit().hp, fit().hp - 3]);
    const u = arena(t.c, ['AB......'], 'AB'); expect(u.u('A').cond).toEqual([]); expect(u.u('B').cond).toMatchObject([{ c: 'poisoned', d: 4 }]);
    const weak = home('ashlands', 18, { lvl: [1], more: [[4, 4]] }).set((c) => { c.parties[0].heroes[0].hero.hpMax = 3; }); expect(unit(again(weak).state(), 'h1').hp).toBe(1);
  });
  it("jny.ashlands.19 (15352): Scholar's Rubbing takes 4c off one Arcane Spire action in this Town Phase", () => {
    shop('town.research-power', 6); expect(prices(home('ashlands', 19), 'town.research-power')).toEqual([2, 6]);
    shop('town.cleanse-affliction', 6); expect(prices(home('ashlands', 19), 'town.cleanse-affliction')).toEqual([6, 6]);
  });
  it('jny.ashlands.20 (15353): Imperial Cache gives 4c and one random Tier 1 Scroll', () => {
    const t = Camp.at('solo', [1, 1]).outs(JOURNEYS['jny.ashlands.20'], 'jny.ashlands.20'); expect(coins(t)).toBe(24);
    expect(t.p().storage.map((x) => [x.q, db.scrolls.get(x.e).tier])).toEqual([[1, 1]]);
  });
  it('all 40 results are there, and every rule that they name exists', () => {
    for (const land of ['greenmark', 'ashlands']) for (let n = 1; n <= 20; n++) { const l = JOURNEYS[`jny.${land}.${n}`]; expect(l).toBeDefined(); for (const o of l) if (o.o === 'next' && 'r' in o.x) expect(C.rules.has(o.x.r)).toBe(true); }
  });
  describe('with the reader in src/scenarios/setup.ts', () => {
    /** Setup of one random Group for one Hero in the Greenmark, stopped at the first question that has this title. */
    const until = (c: Campaign, title: RegExp, o: object = {}): { s: State; next: (id: string) => State } => {
      const def = SCN.scenarios.get('scn.basic-1')!, b = battleOf(c);
      SCN.scenarios.set('scn.basic-1', { ...def, placing: undefined, groups: undefined, finalGroups: undefined, clock: undefined, random: [{ at: 'e1' }], ...o } as never);
      let s = newGame({ ...b.opts, scenario: 'scn.basic-1', variants: ['sec:none'], weather: 'none' }, b.setup).state;
      const go = (id: string): State => (s = step(s, { n: s.ask!.n, pick: [id] }).state);
      for (let i = 0; i < 20 && !title.test(s.ask!.title); i++) go(String(s.ask!.ctx.suggest ?? s.ask!.options[0].id));
      SCN.scenarios.set('scn.basic-1', def);
      return { s, next: go };
    };
    it('jny.greenmark.4 (15312): the chosen Hero alone may stand up to 2" farther forward', () => {
      const c = again(home('greenmark', 4).say('h2')).c, x = until(c, /^Place (Ash|Birch)/, { random: [], finalGroups: 0 });
      const at = (s: State): number[] => s.ask!.options.filter((o) => o.sq !== undefined).map((o) => o.sq!), zone = x.s.map.zones[(x.s.scen.zone as string[])[0]], w = x.s.map.w;
      expect(x.s.ask!.title).toMatch(/Ash/); expect(at(x.s).every((q) => zone.includes(q))).toBe(true);
      const l = at(x.next('u:1')), out = l.filter((q) => !zone.includes(q)); expect(out.length).toBeGreaterThan(0);
      for (const q of out) expect(Math.min(...zone.map((z) => distHalf(w, q, 1, z, 1)))).toBeLessThanOrEqual(4);
    });
    it('jny.greenmark.11 (15319): the party may reroll one Group, once, and may keep them all', () => {
      const def = SCN.scenarios.get('scn.basic-1')!, b = battleOf(again(home('greenmark', 11)).c), was = SETUP.build;
      try {
        SCN.scenarios.set('scn.basic-1', { ...def, placing: undefined, groups: undefined, finalGroups: undefined, clock: undefined, random: [{ at: 'e1' }] } as never);
        SETUP.build = (s, x) => { was(s, x); s.map.climate = 'greenmark'; };
        for (const keep of [false, true]) {
          let s = newGame({ ...b.opts, scenario: 'scn.basic-1', variants: ['sec:none'], weather: 'none' }, b.setup).state, seen = 0, names: string[] = [];
          const first = (): string[] => s.ask!.options.filter((o) => o.id !== 'no').map((o) => o.label.replace(/^.*?: /, ''));
          for (let i = 0; i < 30 && !/^Place (Ash|Birch)/.test(s.ask!.title); i++) {
            if (/Game Trail/.test(s.ask!.title)) { seen++; names = first(); s = step(s, { n: s.ask!.n, pick: [keep ? 'no' : '1'] }).state; } else s = step(s, { n: s.ask!.n, pick: [String(s.ask!.ctx.suggest ?? s.ask!.options[0].id)] }).state;
          }
          // Two Heroes: 3 groups. Only the chosen one can differ.
          expect(seen).toBe(1); expect(names).toHaveLength(3); const now = s.groups.map((g) => g.name); expect([now[0], now[2]]).toEqual([names[0], names[2]]); if (keep) expect(now).toEqual(names);
        }
      } finally { SCN.scenarios.set('scn.basic-1', def); SETUP.build = was; }
    });
  });
});
