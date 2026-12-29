import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { picker, randomAnswer } from '../../src/ai/random.ts';
import { initBonus } from '../../src/engine/battle.ts';
import { lasting, stand } from '../../src/engine/setup.ts';
import { C, newGame, step, SETUP } from '../../src/engine/index.ts';
import type { State } from '../../src/engine/types.ts';
import { ACTIONS, advance, battleOf, check, EVENTS, fallback, JOURNEYS, migrate, newCampaign, openCampaign, PERKS, report, viewOf, type Answer, type Campaign, type CampEv, type Gear, type Roll } from '../../src/campaign/index.ts';
import { STEPS } from '../../src/campaign/save.ts';
import { checkOf, cut } from '../../src/campaign/outcomes.ts';
import { audit, Camp, heroes } from '../../src/campaign/bench.ts';
import { board, ready, Table } from '../kit.ts';

let db: Db;
const own = { journeys: { ...JOURNEYS }, perks: { ...PERKS } };
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); });
const restore = (): void => { for (const [o, was] of [[JOURNEYS, own.journeys], [PERKS, own.perks]] as [Record<string, unknown>, Record<string, unknown>][]) { for (const k in o) delete o[k]; Object.assign(o, was); } };
afterAll(restore);
/** Journeys that nobody has written yet do nothing here, so that a test can cross them. */
const quiet = async (f: () => void | Promise<void>): Promise<void> => { for (const j of db.journeys.all) JOURNEYS[j.id] = []; for (const x of db.components.all) PERKS[x.id] ??= {}; try { await f(); } finally { restore(); } };
/** Climate, Core Scenario, and event of an adventure, for a solo party that goes to Greenmark. */
const road = (scenario: number, event: number): Roll[] => [[6, scenario, 'Core Scenario'], [10, event, 'Event']];
/** A solo party of these Levels, with everybody in it, just before the battle. */
const solo = (event: number, lvl = [1, 1, 1], more: Roll[] = [], f?: (c: Campaign) => void): Camp => Camp.at('solo', lvl, f).dice(...road(2, event), ...more).go(...heroes(...lvl).map((h) => h.id)).say('greenmark');
/** Nobody's turn, as on the boards of tests/kit.ts. */
const rest = (s: State): State => { s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask = { ...s.ask!, point: 'pick', title: 'idle', options: [{ id: 'idle', label: 'idle' }] } as never; return s; };
/** The battle that is due, on a small board, with its battle rules at work. */
const arena = (c: Campaign, rows: string[], names: string): Table => {
  const b = battleOf(c), was = SETUP.build;
  try { SETUP.build = (s) => { const at = [...names].map((n) => { const y = rows.findIndex((r) => r.includes(n)); return y * 24 + rows[y].indexOf(n); }); s.units.forEach((u, i) => stand(s, u, at[i])); }; return new Table(rest(newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(rows) }).state), Object.fromEntries([...names].map((n, i) => [n, i]))); } finally { SETUP.build = was; }
};

describe('setup', () => {
  /** Answers every question of the setup with the quick choice. */
  const begin = (mode: 'solo' | 'rival', size?: number, seed = 3): Camp => { const t = new Camp(newCampaign({ seed, mode, ...(size ? { size } : {}) }).state); while (t.c.phase === 'setup') t.say(fallback(t.c)); return t; };

  it('rule.11-1-2 (15067): a Roster of up to 8, an Active Party of up to 4, and the Bench is everyone else', () => {
    const t = Camp.at('rival', [1, 1, 1, 1, 1, 1]);
    expect(t.q).toMatchObject({ at: 'party', min: 4, max: 4 });
    expect(check(t.c, ['h1', 'h2', 'h3', 'h4', 'h5'])).toBe('Choose 4.');
    t.say(['h2', 'h3', 'h5', 'h6']);
    expect(t.p().active).toEqual(['h2', 'h3', 'h5', 'h6']);
    expect(t.c.adv!.apl[0]).toBe(1);
    // A side with fewer Heroes brings the other one down to its number.
    const u = Camp.at('rival', [1, 1, 1, 1], (c) => { c.parties[1].heroes.pop(); });
    expect(u.q).toMatchObject({ min: 3, max: 3 });
    // Solo: anywhere from 1 to 4.
    const v = Camp.at('solo', [1, 1, 1, 1, 1]);
    expect(v.q).toMatchObject({ min: 1, max: 4 });
    expect(check(v.c, ['h1'])).toBeNull();
    // The choice is free again before every adventure (11.1.2, swapping).
    v.dice(...road(2, 5), [20, 6, 'Journey']).say(['h1']).say('greenmark').win().say('0', 'end');
    expect(v.q.at).toBe('party');
    expect(v.q.options.every((o) => !o.no)).toBe(true);
  });
  it('rule.11-1-3 (15077): each party makes its Heroes, records its Treasury and Storage, and confirms before the first Expedition', () => {
    const c = newCampaign({ seed: 3, mode: 'rival' }).state, t = new Camp(c);
    expect(c.phase).toBe('setup');
    expect(c.ask).toMatchObject({ k: 'draft', side: 0 });
    t.to('leader', 0); expect(t.p().heroes.length).toBe(4); expect(t.p(1).heroes.length).toBe(0);
    t.to('setup.outfit', 0); expect(t.q.orders).toEqual(['gear']);
    t.to('leader', 1); t.to('setup.outfit', 1);
    expect(t.c.phase).toBe('setup');
    t.say('ready');
    expect(t.c).toMatchObject({ phase: 'expedition', n: 1 });
  });
  it('rule.11-1-3.starting-roster (15081): 4 Heroes at Level 1, one rare ancestry at most, an empty Bench, and a Party Leader', () => {
    const t = begin('rival');
    for (const p of t.c.parties) {
      expect(p.heroes.length).toBe(4);
      expect(p.heroes.every((m) => m.hero.lvl === 1)).toBe(true);
      expect(p.active.length).toBe(4);
      expect(p.heroes.map((m) => m.hero.id)).toContain(p.leader);
    }
    // The second rare ancestry is not on offer.
    const rare = db.ancestries.all.find((a) => a.rare)!.id, two = new Camp(newCampaign({ seed: 5, mode: 'solo', size: 2 }).state);
    expect(two.q.format).toEqual({ matched: false, rare: false });
    two.say({ draft: { quick: { anc: rare } } });
    expect(two.p().heroes[0].hero.anc).toBe(rare);
    expect(two.q.format).toEqual({ matched: false, rare: true });
    expect(check(two.c, { draft: { set: 'anc', ids: [rare] } })).toMatch(/rare/i);
    expect(check(two.c, { draft: { set: 'anc', ids: ['anc.human'] } })).toBeNull();
    // A nomination is needed, and it is not open again before the leader meets their Fate (2018).
    const l = new Camp(newCampaign({ seed: 5, mode: 'solo', size: 2 }).state).to('leader');
    expect(l.q.options.length).toBe(2);
    expect(() => newCampaign({ seed: 1, mode: 'solo', size: 5 })).toThrow('1 to 4');
  });
  it('rule.11-1-3.starting-treasury-and-storage (15091): every starting coin with its source, and what nobody can equip goes to Storage', () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = begin('solo', 4, seed), p = t.p(), n = p.heroes.reduce((s, m) => s + (db.backgrounds.get(m.hero.bg).coins ?? 0), 0);
      expect(t.sum()).toBe(p.coins);
      expect(t.c.log.filter((e) => e.k === 'coins' && e.ent!.startsWith('bg.')).reduce((s, e) => s + e.n!, 0)).toBe(n);
      expect(t.c.log.filter((e) => e.k === 'coins').every((e) => e.line! > 0)).toBe(true);
    }
    // Before the first adventure a Hero takes what they carry out of Storage, and puts it back.
    const t = begin('solo', 2).set((c) => { c.parties[0].storage = [{ e: 'gear.rope', q: 2 }]; c.stack = [{ op: 'setup.outfit', v: { side: 0 } }]; c.ask = null; }).run(() => {}), h = t.p().heroes[0].hero, had = h.items.length;
    t.say({ order: 'gear', op: 'move', from: 'storage', i: 0, to: h.id });
    expect(t.p().storage).toEqual([{ e: 'gear.rope', q: 1 }]);
    expect(t.p().heroes[0].hero.items.slice(had)).toEqual([{ e: 'gear.rope', q: 1 }]);
    expect(t.q.at).toBe('setup.outfit');
    // An item that this Hero cannot use is refused as equipment, not as something to carry (3386).
    t.set((c) => { c.parties[0].heroes[0].hero.ab = [-1, -1, -1, -1]; c.parties[0].heroes[0].hero.items = [{ e: 'wpn.greataxe', q: 1 }]; });
    expect(check(t.c, { order: 'gear', op: 'wear', hero: h.id, i: 0, slot: 'both' })).toMatch(/needs STR/);
    expect(check(t.c, { order: 'gear', op: 'move', from: h.id, i: 0, to: 'storage' })).toBeNull();
  });
  it('rule.11-1-3.no-starting-hirelings-or-summons (15099): 0 Hirelings, and none on the field in the first adventure', () => {
    const t = begin('rival');
    expect(t.c.parties.map((p) => p.hirelings)).toEqual([[], []]);
    t.to('battle');
    expect(battleOf(t.c).setup.parties.map((p) => p.hirelings)).toEqual([[], []]);
    // 15101: a Summon of the last battle is not in the next one.
    const u = solo(5, [1], [[20, 6, 'Journey']]).win((_, s) => { const x = structuredClone(s.units[0]); s.units.push({ ...x, id: s.units.length, key: 'summon.x', kind: 'summon' }); });
    expect(JSON.stringify(u.c)).not.toContain('summon.x');
  });
  it('rule.11-1-3.starting-stronghold (15105): no Component at the start', () => {
    expect(begin('rival').c.parties.map((p) => p.comps)).toEqual([[], []]);
    expect(begin('solo').p().comps).toEqual([]);
  });
  it('rule.11-1-3.solo-and-cooperative-campaigns (15137): 1 to 4 Heroes at Level 1, 3 when nobody says otherwise, with random-creation bonuses', () => {
    expect(begin('solo').p().heroes.length).toBe(3);
    for (const n of [1, 2, 4]) expect(begin('solo', n).p().heroes.length).toBe(n);
    const c = newCampaign({ seed: 1, mode: 'solo' }).state;
    expect(c.parties.length).toBe(1);
    expect(c.ask!.format!.matched).toBe(false);
  });
  it('rule.11-1-3.matched-play-parity (15141): both sides begin alike, and random creation gives no bonus', () => {
    const t = begin('rival', 3);
    expect(t.c.parties.map((p) => p.heroes.length)).toEqual([3, 3]);
    expect(t.c.parties.flatMap((p) => p.heroes.map((m) => m.hero.lvl))).toEqual([1, 1, 1, 1, 1, 1]);
    expect(newCampaign({ seed: 1, mode: 'rival' }).state.ask!.format!.matched).toBe(true);
    const roll = (mode: 'solo' | 'rival'): Camp => new Camp(newCampaign({ seed: 9, mode, size: 1 }).state).say({ draft: { roll: 'anc' } }, { draft: { roll: 'bg' } }, { draft: { roll: 'cls' } });
    expect(roll('rival').q.draft!.a.anc).toEqual(roll('solo').q.draft!.a.anc);
    // A roll stands: neither a second one nor a choice replaces it.
    expect(check(roll('solo').c, { draft: { roll: 'anc' } })).toMatch(/stands/);
    expect(check(roll('solo').c, { draft: { set: 'cls', ids: ['cls.fighter'] } })).toMatch(/stands/);
    expect(check(roll('solo').c, { draft: { quick: {} } })).toMatch(/stands/);
  });
  it('rule.11-1-3.persistent-and-per-adventure-elements (15109): Wounds, injuries, gear, and people stay, while HP, NRG, Luck, and conditions begin anew', () => {
    const t = solo(5, [2, 2], [[20, 6, 'Journey']], (c) => { c.parties[0].hirelings = [{ id: 'x1', entry: 'hire.porter', name: 'Tam' }]; c.parties[0].storage = [{ e: 'gear.rope', q: 1 }]; c.parties[0].comps = []; c.parties[0].heroes[0].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }]; });
    t.win((u) => { Object.assign(u('h1'), { hp: 3, luck: 0, nrg: 0, wounds: 1, injuries: [7] }); u('h1').cond.push({ c: 'poisoned', by: -1, until: { t: 'adventure' } } as never); });
    expect(t.m('h1')).toMatchObject({ now: { hp: 3, luck: 0 }, hero: { wounds: 1, injuries: [7], lvl: 2, items: [{ e: 'wpn.longsword', slot: 'main' }] } });
    t.say('0', 'end').dice(...road(3, 5)).say(['h1', 'h2']).to('battle');
    expect(t.p()).toMatchObject({ leader: 'h1', storage: [{ e: 'gear.rope', q: 1 }], hirelings: [{ id: 'x1' }] });
    const s = t.state(), a = s.units[0], b = s.units[1];
    expect(a).toMatchObject({ wounds: 1, injuries: [7], cond: [], luck: a.luckMax });
    expect(a.hp).toBeGreaterThan(3);
    expect(b.hp).toBe(b.hpMax);
    expect(t.m('h1').now).toBeUndefined();
  });
});

describe('money and Fates', () => {
  it('rule.11-1-4 (15145): secured coins and items are recorded once, losses stop at 0c, and a reduced price is rounded up and never below 0c', () => {
    const t = solo(5, [1, 1], [[20, 6, 'Journey']]);
    t.win(() => {}, { lines: [{ why: 'Chest', n: 9, kind: 'loot', items: [{ e: 'pot.t1.acid', q: 2 }] }, { why: 'Left behind', n: 50, kept: false, items: [{ e: 'gear.rope', q: 1 }] }, { why: 'Dropped gear', n: -4 }] });
    expect(t.p().coins).toBe(20 + 9 - 4);
    expect(t.p().storage).toEqual([{ e: 'pot.t1.acid', q: 2, road: 1 }]);
    t.say('1');
    expect(t.p().storage).toEqual([{ e: 'pot.t1.acid', q: 2 }]);
    // Loss cannot reduce the Treasury below 0c.
    expect(t.outs([{ o: 'coins', n: -99 }]).p().coins).toBe(0);
    expect([cut(5, 75), cut(10, 90), cut(1, 50), cut(0, 50)]).toEqual([4, 9, 1, 0]);
    // One reduction for one price: the party picks which.
    const u = solo(5, [1, 1], [[20, 6, 'Journey']]).win().say('1');
    u.set((c) => { c.parties[0].mods.push({ k: 'off', n: 2, at: ['the-grand-hall'], uses: 1, ent: 'jny.greenmark.7' }, { k: 'off', n: 99, at: ['town.recruit-hero'], ent: 'jny.greenmark.19' }); });
    u.say('town.recruit-hero');
    expect(u.q.options.map((o) => o.label)).toEqual(['Greythorn Forester: 8c', 'Woodland Pilgrims: 0c', 'The full price: 10c']);
    u.say(u.q.options[0].id);
    expect(u.p().coins).toBe(12);
    expect(u.p().mods.map((m) => m.uses)).toEqual([undefined, 0, undefined]);
    // Gear that a dead Hero did not get out is lost, and Storage stays.
    const v = solo(5, [1, 1], [[20, 6, 'Journey']], (c) => { c.parties[0].storage = [{ e: 'gear.rope', q: 1 }]; c.parties[0].heroes[1].hero.items = [{ e: 'wpn.longsword', q: 1 }]; }).win((x) => { x('h2').at = 'dead'; });
    expect(v.p().storage).toEqual([{ e: 'gear.rope', q: 1 }]);
    expect(v.c.log.find((e) => e.k === 'item' && e.n === -1)).toMatchObject({ e: 'wpn.longsword', why: 'Lost with Birch' });
  });
  it('rule.11-1-5 (15157): a Hero leaves the Roster by death, by retirement, or in Triumph, and in no other way', () => {
    const t = solo(5, [3, 3, 3], [[20, 6, 'Journey']]).win((u) => { u('h3').at = 'dead'; }).say('1').say({ order: 'retire', hero: 'h2' });
    expect(t.p().heroes.map((m) => m.hero.id)).toEqual(['h1']);
    expect(t.p().dead.map((d) => d.m.hero.id)).toEqual(['h3']);
    expect(t.p().retired.map((d) => d.hero.id)).toEqual(['h2']);
    expect(check(t.c, { order: 'dismiss', id: 'h1' })).toBe('There is no such Hireling.');
    expect(t.c.log.filter((e) => ['death', 'retire', 'fate'].includes(e.k)).map((e) => [e.k, e.hero])).toEqual([['death', 'h3'], ['retire', 'h2']]);
  });
  it('rule.11-1-5.die (15165): the record is kept until the next adventure begins, counts for nothing, and is then discarded', () => {
    const t = solo(5, [1, 1, 5], [[20, 6, 'Journey']], (c) => { c.parties[0].heroes[2].hero.items = [{ e: 'wpn.longsword', q: 1 }]; }).win((u) => { u('h3').at = 'dead'; u('h3').wounds = 3; });
    expect(t.p()).toMatchObject({ active: ['h1', 'h2', 'h3'], dead: [{ adv: 1, scenario: 'scn.greenmark-2', round: 4, m: { hero: { id: 'h3' } } }] });
    expect(t.p().heroes.length).toBe(2);
    expect(t.p().storage).toEqual([]);
    t.say('1');
    // A recruit takes the free place while the record is still there.
    t.set((c) => { c.parties[0].heroes.push(...heroes(1, 1, 1, 1, 1).map((hero, i) => ({ hero: { ...hero, id: `x${i}` }, joined: 0, done: 0, marks: [] }))); });
    expect(t.run(() => {}).q.options.find((o) => o.id === 'town.recruit-hero')!.no).toBeUndefined();
    t.say('end');
    expect(t.p()).toMatchObject({ dead: [], graves: [{ m: { hero: { id: 'h3' } } }] });
    expect(t.q.options.map((o) => o.id)).not.toContain('h3');
    expect(t.c.log.filter((e) => e.k === 'grave').length).toBe(1);
    // 15167: back to life while the record is there, once in a campaign, and not into a full Roster.
    const r = solo(5, [1, 1, 1], [[20, 6, 'Journey']]).win((x) => { x('h3').at = 'dead'; x('h3').wounds = 3; }).say('1').run((k) => { k.raise(0, 'h3', 'town.resurrection'); expect(k.raiseNo(0, 'h3')).toMatch(/no death record/); });
    expect(r.p()).toMatchObject({ dead: [], heroes: [{}, {}, { raised: 1, hero: { id: 'h3', wounds: 1, items: [] } }] });
    r.run((k) => { k.die(0, 'h3', 'test', 'rule.11-1-5.die'); expect(k.raiseNo(0, 'h3')).toMatch(/once in this campaign/); });
    expect(() => solo(5, [1, 1], [[20, 6, 'Journey']]).win((x) => { x('h2').at = 'dead'; }).set((c) => { c.parties[0].heroes.push(...heroes(1, 1, 1, 1, 1, 1, 1).map((hero, i) => ({ hero: { ...hero, id: `x${i}` }, joined: 0, done: 0, marks: [] }))); }).run((k) => k.raise(0, 'h2', 'town.resurrection'))).toThrow('it is full');
    // 15169: whoever dies between two battles leaves everything to the party. A third Wound kills.
    const u = solo(5, [1, 1], [[20, 6, 'Journey']], (c) => { const h = c.parties[0].heroes[0].hero; h.wounds = 2; h.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }]; }).win();
    u.set((c) => { c.parties[0].active = ['h1']; }).outs([{ o: 'who', how: 'random' }, { o: 'wound' }]);
    expect(u.p().dead.map((d) => d.m.hero.id)).toEqual(['h1']);
    expect(u.p().storage).toEqual([{ e: 'wpn.longsword', q: 1 }]);
    // The leader is dead: another one is nominated before the next adventure (2024).
    const v = solo(5, [1, 1, 1], [[20, 6, 'Journey']]).win((x) => { x('h1').at = 'dead'; }).say('1', 'end');
    expect(v.q).toMatchObject({ at: 'leader', options: [{ id: 'h2' }, { id: 'h3' }] });
  });
  it('rule.11-1-5.die (15165): four permanent deaths end a solo campaign, and a side with nobody left has lost', () => {
    const t = solo(5, [1, 1, 1, 1, 1].slice(0, 4), [[20, 6, 'Journey']]).set((c) => { c.parties[0].graves = [1, 2, 3].map((i) => ({ m: { hero: { ...heroes(1)[0], id: `g${i}` }, joined: 0, done: 0, marks: [] }, adv: 0, why: 'test' })); });
    t.win((u) => { u('h4').at = 'dead'; }).say('1');
    expect(t.c.over).toBeNull();
    t.say('end');
    expect(t.c.over).toMatchObject({ winners: [], ent: 'rule.11-5-1' });
    const r = Camp.at('rival', [1, 1], (c) => { c.parties[1].heroes = []; });
    expect(r.c.over).toMatchObject({ winners: [0] });
  });
  it('rule.11-1-5.recover-gear (15171): 1 AP beside a dead ally moves their gear into the pack, and it is saved only by a Hero who extracts', () => {
    const c = solo(5, [1, 1, 1], [], (x) => { x.parties[0].heroes[1].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'pot.t1.acid', q: 2 }]; });
    const t = arena(c.c, ['ABC.....'], 'ABC');
    t.start('A');
    const at = t.s.ask!, btn = 'ability:rule.11-1-5.recover-gear#act.recover';
    expect(at.point).toBe('act');
    // Nobody is dead yet.
    expect(() => t.act(btn, 'B')).toThrow();
    t.end();
    t.set((s) => { s.units[1].at = 'dead'; s.units[1].hp = 0; });
    t.start('A');
    const ap = t.u('A').ap;
    // D-1037 (owner): the Hero picks which items to take.
    t.stop = true; t.act(btn, 'B'); expect(t.s.ask!.options.map((o) => o.id)).toEqual(['0', '1']); t.decide({ n: t.s.ask!.n, pick: ['0', '1'] } as never); t.stop = false;
    expect(t.u('A').ap).toBe(ap - 1);
    expect(t.u('B').items).toEqual([]);
    expect(t.u('A').items.map((i) => [i.e, i.q, i.slot, (i as Gear).from])).toEqual([['wpn.longsword', 1, undefined, 'hero:h2'], ['pot.t1.acid', 2, undefined, 'hero:h2']]);
    // Too far away: C is two squares from B's marker after a step back.
    const far = arena(c.c, ['AB......', '........', '........', '....C...'], 'ABC').set((s) => { s.units[1].at = 'dead'; s.units[1].hp = 0; }).start('C');
    expect(() => far.act(btn, 'B')).toThrow();
    // Out with the Hero, or lost with them.
    const end = (out: boolean): Gear[] => { const x = solo(5, [1, 1, 1], [[20, 6, 'Journey']]).win((u) => { u('h2').at = 'dead'; u('h1').at = out ? 'escaped' : 'in'; u('h1').items = [{ e: 'pot.t1.acid', q: 2, from: 'hero:h2' } as never]; }); return x.m('h1').hero.items as Gear[]; };
    expect(end(true)).toEqual([{ e: 'pot.t1.acid', q: 2 }]);
    expect(end(false)).toEqual([]);
  });
  it('rule.11-1-5.retire (15177): one Hero in Town, their things to Storage, and a Level 10 Hero becomes a Legendary Veteran', () => {
    const town = (lvl: number[]): Camp => solo(5, lvl, [[20, 6, 'Journey']], (c) => { c.parties[0].heroes[0].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }]; }).win().say('1');
    const t = town([10, 9, 1]);
    expect(t.q.orders).toContain('retire');
    t.say({ order: 'retire', hero: 'h1' });
    expect(t.q.at).toBe('town.act');
    expect(t.p()).toMatchObject({ vets: [{ id: 'h1', name: 'Ash', made: 1 }], storage: [{ e: 'wpn.longsword', q: 1 }], retired: [{ adv: 1, coins: 216 }] });
    expect(t.p().vets[0].comp).toBeUndefined();
    expect(check(t.c, { order: 'retire', hero: 'h2' })).toMatch(/already/);
    // Retiring costs no TAP, and leaves room for a recruit in the same phase.
    expect(t.p().town!.tap).toBe(3);
    const u = town([10, 9, 1]).say({ order: 'retire', hero: 'h2' });
    expect(u.p().vets).toEqual([]);
    // The Level 10 Hero may stay, and may go on another adventure.
    u.say('end');
    expect(u.q.options.map((o) => o.id)).toEqual(['h1', 'h3']);
    expect(check(u.c, { order: 'retire', hero: 'h1' })).toBe('That is not possible now.');
  });
  it('rule.11-1-5.retirement-payout (15191): the printed payout for each Level', () => {
    const pay = [0, 8, 20, 36, 56, 80, 108, 140, 176, 216];
    pay.forEach((n, i) => {
      const t = solo(5, [i + 1, 1], [[20, 6, 'Journey']]).win().say('1').say({ order: 'retire', hero: 'h1' });
      expect(t.p().coins).toBe(20 + n);
      if (n) expect(t.c.log[t.c.log.length - (i === 9 ? 2 : 1)]).toMatchObject({ k: 'coins', n, line: 15298 });
    });
  });
  it('rule.11-1-6 (15220): one recruit in each Town Phase for 1 TAP and 10c, at Level 1, with personal issue and no coins', () => {
    const t = solo(5, [4, 4], [[20, 6, 'Journey']], (c) => { c.parties[0].storage = [{ e: 'gear.rope', q: 1 }]; }).win().say('1').say('town.recruit-hero');
    expect(t.q).toMatchObject({ k: 'draft', format: { matched: true, rare: false } });
    t.say({ draft: { quick: { cls: 'cls.fighter' } } });
    const h = t.p().heroes[2], id = h.hero.id, items = h.hero.items as Gear[];
    expect(h.hero.lvl).toBe(1);
    expect(t.p().coins).toBe(10);
    expect(t.p().town).toMatchObject({ tap: 2, apl: 4 });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((x) => x.issue)).toBe(true);
    expect(t.q.options.find((o) => o.id === 'town.recruit-hero')!.no).toMatch(/already/);
    // Not to be moved, and Storage is open to them.
    expect(check(t.c, { order: 'gear', op: 'move', from: id, i: 0, to: 'storage' })).toMatch(/Personal issue/);
    expect(check(t.c, { order: 'gear', op: 'move', from: id, i: 0, to: 'h1' })).toMatch(/Personal issue/);
    expect(check(t.c, { order: 'gear', op: 'move', from: 'storage', i: 0, to: id })).toBeNull();
    // Leaving before their first adventure is over, they take it along.
    const gone = new Camp(t.c).say({ order: 'retire', hero: id });
    expect(gone.p().storage).toEqual([{ e: 'gear.rope', q: 1 }]);
    // Nor does an ally who recovers it on the battlefield keep it for the party.
    const taken = new Camp(t.c).say('end').dice(...road(3, 5), [20, 6, 'Journey']).say(['h1', id]).to('battle').win((u) => { u(id).at = 'dead'; u('h1').at = 'escaped'; u('h1').items = [{ ...items[0], from: `hero:${id}` } as never]; });
    expect(taken.m('h1').hero.items).toEqual([]);
    // On the Bench it stays an issue; after an adventure in the Active Party it is gear like any other.
    const next = (who: string[]): Gear[] => { const u = new Camp(t.c).say('end').dice(...road(3, 5), [20, 6, 'Journey']).say(who).to('battle').win(); return u.m(id).hero.items as Gear[]; };
    expect(next(['h1', 'h2']).every((x) => x.issue)).toBe(true);
    expect(next(['h1', id]).some((x) => x.issue)).toBe(false);
    // A recruit who dies in that first adventure loses it all, and a full Roster takes nobody.
    const full = solo(5, [1, 1, 1, 1], [[20, 6, 'Journey']], (c) => { c.parties[0].heroes.push(...heroes(1, 1, 1, 1).map((hero, i) => ({ hero: { ...hero, id: `x${i}` }, joined: 0, done: 0, marks: [] }))); }).win().say('1');
    expect(full.q.options.find((o) => o.id === 'town.recruit-hero')!.no).toMatch(/full/);
    const poor = solo(5, [1, 1], [[20, 6, 'Journey']], (c) => { c.parties[0].coins = 9; }).win().say('1');
    expect(poor.q.options.find((o) => o.id === 'town.recruit-hero')!.no).toMatch(/costs 10c/);
  });
  it('rule.11-1-1 (15063): five different Components win a rival campaign, once both Town Phases are over', () => quiet(() => {
    const comps = db.components.all.map((x) => x.id), t = Camp.at('rival', [1, 1, 1, 1], (c) => { c.parties.forEach((p) => { p.comps = comps.slice(0, 4); p.coins = 400; }); });
    t.to('town.act', 0).say(comps[4]);
    expect(t.p().comps.length).toBe(5);
    expect(t.p().coins).toBe(400 - 290);
    expect(t.q.options.find((o) => o.id === comps[5])!.no).toMatch(/already/);
    expect(t.c.over).toBeNull();
    const alone = new Camp(t.c).say('end');
    expect(alone.q).toMatchObject({ at: 'town.act', side: 1 });
    alone.say('end');
    expect(alone.c.over).toMatchObject({ winners: [0], ent: 'rule.11-1-5.triumph' });
    // Both in the same Town Phase: a shared victory (15657).
    const both = new Camp(t.c).say('end').say(comps[7], 'end');
    expect(both.c.over!.winners).toEqual([0, 1]);
    // The cost follows the number that stand: 130, 170, 210, 250, 290.
    [130, 170, 210, 250, 290].forEach((n, i) => { const u = Camp.at('solo', [1, 1], (c) => { c.parties[0].comps = comps.slice(0, i); c.parties[0].coins = n; }).to('town.act').set((c) => { c.parties[0].coins = n; }).run(() => {}).say(comps[i]); expect(u.p().coins).toBe(0); });
  }));
  it('rule.11-1-5.triumph (15208): everyone on the Roster shares in it, the retired do not, and the campaign is over', () => quiet(() => {
    const comps = db.components.all.map((x) => x.id), t = Camp.at('rival', [1, 1, 1, 1, 1], (c) => { c.parties[0].comps = comps.slice(0, 5); }).to('town.act', 0).say({ order: 'retire', hero: 'h2' }, 'end', 'end');
    expect(t.c.over!.winners).toEqual([0]);
    expect(t.c.log.filter((e) => e.k === 'fate').map((e) => e.hero)).toEqual(['h1', 'h3', 'h4', 'h5']);
    // 15214: a retired Hero who serves as an assigned Veteran is part of the legacy, and one without a place is not.
    const v = Camp.at('rival', [1, 1, 1, 1], (c) => { c.parties[0].comps = comps.slice(0, 5); c.parties[0].vets = [{ id: 'v1', name: 'Old Ash', cls: 'cls.fighter', made: 0, comp: comps[0] }, { id: 'v2', name: 'Old Birch', cls: 'cls.fighter', made: 0 }]; });
    for (const x of db.veterans.all) PERKS[x.id] ??= {};
    v.to('town.act', 0).say('end', 'end');
    expect(v.c.log.filter((e) => e.k === 'fate').map((e) => e.hero)).toEqual(['h1', 'h2', 'h3', 'h4', 'v1']);
    // No recruit, and nothing else, after Triumph.
    expect(check(t.c, 'town.recruit-hero')).toBe('The campaign is over.');
    // Solo: five Components end nothing (15797). The Finale does, one way or the other.
    const s = Camp.at('solo', [9, 9], (c) => { c.parties[0].comps = comps.slice(0, 5); }).to('town.act').say('end');
    expect(s.c.over).toBeNull();
    const fin = (win: boolean): Camp => solo(5, [9, 9]).set((c) => { c.adv!.finale = {}; }).win((u) => { u('h2').at = 'dead'; }, { winner: win ? 0 : -1, grade: win ? 'major' : 'catastrophe' });
    expect(fin(true).c.over).toMatchObject({ winners: [0], ent: 'rule.11-1-5.triumph' });
    expect(fin(true).c.log.filter((e) => e.k === 'fate').map((e) => e.hero)).toEqual(['h1']);
    expect(fin(false).c.over).toMatchObject({ winners: [], ent: 'rule.11-5-4.defeat' });
    expect(fin(false).p().town).toBeUndefined();
  }));
});

describe('the cycle', () => {
  it('rule.11-1.campaign-reference (15051): Expedition, Skirmish, Aftermath, and Town, in that order and again', () => quiet(() => {
    const t = Camp.at('solo', [1, 1]).to('town.act').say('end').to('town.act').say('end');
    expect(t.ev.filter((e): e is CampEv & { t: 'phase' } => e.t === 'phase').map((e) => `${e.id} ${e.n}`)).toEqual(['expedition 0', 'skirmish 1', 'aftermath 1', 'town 1', 'expedition 1', 'skirmish 2', 'aftermath 2', 'town 2', 'expedition 2']);
    expect(t.c.past.map((p) => p.n)).toEqual([1, 2]);
  }));
  it('rule.11-2 (15243): after a defeat too, the Aftermath and the Town Phase follow, for each party by itself', () => quiet(() => {
    const t = Camp.at('rival').to('battle').win(() => {}, { winner: 1, grade: 'conceded' });
    expect(t.c.phase).toBe('town');
    expect(t.q).toMatchObject({ at: 'town.act', side: 0 });
    t.say('end');
    expect(t.q).toMatchObject({ at: 'town.act', side: 1 });
    const u = Camp.at('solo', [1, 1]).to('battle').win(() => {}, { winner: -1, grade: 'catastrophe' });
    expect(u.q.at).toBe('town.act');
    expect(u.c.past[0].grade).toBe('catastrophe');
  }));
  it('rule.11-2-1 (15254): one d10 for each party, after the Active Party and before the battlefield', () => {
    const t = Camp.at('rival', undefined, undefined, [6, 1, 'Climate'], [6, 1, 'Core Scenario'], [10, 5, 'Event'], [10, 9, 'Event']);
    expect(t.q.k).toBe('battle');
    expect(t.left).toBe(0);
    expect(t.ev.filter((e) => e.t === 'result')).toEqual([{ t: 'result', side: 0, ent: 'exp.5' }, { t: 'result', side: 1, ent: 'exp.9' }]);
    expect(Object.keys(EVENTS)).toEqual(db.expedition.all.map((x) => x.id));
    // 15815: the same Core Scenario twice in a row is rolled again, once.
    const u = solo(5, [1, 1], [[20, 6, 'Journey']]).win().say('1', 'end').dice([6, 2, 'Core Scenario'], [6, 2, 'Core Scenario'], [10, 5]).say(['h1'], 'greenmark');
    expect(u.c.adv!.scenario).toBe('scn.greenmark-2');
    expect(u.left).toBe(0);
  });
  it('rule.11-2-2 (15271): the battle is a value, made of the scenario and of what the campaign knows', () => {
    const t = solo(5, [2, 3], [], (c) => { c.variants = ['auto-setup']; c.parties[0].hirelings = [{ id: 'x1', entry: 'hire.porter', name: 'Tam' }]; }), a = battleOf(t.c);
    expect(a).toEqual(battleOf(t.c));
    expect(a.opts).toEqual({ seed: t.c.adv!.seed, mode: 'pve', profile: 'core', scenario: 'scn.greenmark-2', size: 2, variants: ['auto-setup'] });
    expect(a.setup.parties.length).toBe(1);
    expect(a.setup.parties[0]).toMatchObject({ side: 0, name: 'The Company', leader: 0, heroes: [{ id: 'h1', lvl: 2 }, { id: 'h2', lvl: 3 }], hirelings: [] });
    expect(() => battleOf(Camp.at('solo').c)).toThrow('No battle is due');
    // The wrong battle, or one that is not over, is refused.
    expect(() => report(t.c, t.state())).toThrow('not over');
    const s = t.state(); s.opts.seed++; s.over = { winner: 0, grade: 'major', why: '', coins: [0, 0] };
    expect(() => report(t.c, s)).toThrow('another adventure');
    expect(check(t.c, 'x')).toBe('The battle has to be played first.');
  });
  it('rule.11-2-2 (15271): Hirelings go with a Hero who can command them (15543)', () => {
    const t = Camp.at('solo', [1, 1], (c) => { c.parties[0].hirelings = [1, 2, 3].map((i) => ({ id: `x${i}`, entry: 'hire.porter', name: `Porter ${i}` })); c.parties[0].heroes[0].hero.ab = [3, 2, 1, 2]; c.parties[0].heroes[1].hero.ab = [3, 2, 1, 1]; }).dice(...road(2, 5)).say(['h1']);
    // One Hero: 3 Hirelings, all under that Hero.
    t.say('h1', 'none', 'h1', 'greenmark');
    expect(battleOf(t.c).setup.parties[0].hirelings!.map((x) => x.id)).toEqual(['x1', 'x3']);
    // One who is slain is gone. One who is left behind is not (15293).
    t.dice([20, 6, 'Journey']).win((u) => { u('x1').hp = 0; u('x1').at = 'dead'; u('x3').at = 'gone'; });
    expect(t.p().hirelings.map((x) => x.id)).toEqual(['x2', 'x3']);
  });
  it('rule.11-2-2 (15271): a real battle on a real board, from the campaign and back', () => quiet(() => {
    const t = Camp.at('solo', [1, 1, 1, 1], (c) => { c.variants = ['auto-setup']; }).go('h1', 'h2', 'h3', 'h4').to('battle').set((c) => { c.adv!.scenario = 'scn.basic-1'; }), b = battleOf(t.c), pick = picker(5);
    let r = newGame({ ...b.opts, profile: 'basic' }, b.setup);
    for (let i = 0; !r.state.over && i < 20_000; i++) r = step(r.state, randomAnswer(r.state, r.next!, pick));
    expect(r.state.over).toBeTruthy();
    const was = t.p().coins;
    t.took(report(t.c, r.state));
    expect(t.p().coins).toBe(was + r.state.over!.coins[0]);
    for (const m of t.p().heroes) expect(m.done).toBe(1);
    expect(t.p().heroes.length + t.p().dead.length).toBe(4);
    t.to('town.act');
  }));
  it('rule.11-2-3 (15275): coins first, then the fallen, then the Journey', () => {
    const t = solo(5, [1, 1, 1], [[20, 6, 'Journey']]).win((u) => { u('h3').at = 'dead'; u('h1').wounds = 1; }, { lines: [{ why: 'Chest', n: 5, kind: 'loot' }] });
    const l = t.ev.filter((e) => e.t === 'log').map((e) => (e as { x: { k: string } }).x.k), at = t.ev.findIndex((e) => e.t === 'result' && e.ent.startsWith('jny'));
    expect(l).toEqual(['coins', 'wound', 'death']);
    expect(at).toBeGreaterThan(t.ev.findIndex((e) => e.t === 'log' && e.x.k === 'death'));
  });
  it('rule.11-2-3.step-1-secure-coins-and-loot (15279): every secured line once, with its source, and the share that a costly victory loses', () => {
    const t = solo(5, [1], [[20, 6, 'Journey']]).win(() => {}, { grade: 'costly', cut: 3, lines: [{ why: 'Dire Wolf', n: 4, kind: 'cv', ent: 'mon.dire-wolf' }, { why: 'Chest', n: 8, kind: 'loot', items: [{ e: 'itm.whisper', q: 1 }] }, { why: 'Fallen by the way', n: 7, kept: false }] });
    expect(t.p().coins).toBe(20 + 12 - 3);
    expect(t.c.log.map((e) => [e.k, e.n, e.why])).toEqual([['coins', 4, 'Dire Wolf'], ['coins', 8, 'Chest'], ['item', 1, 'Chest'], ['coins', -3, 'The share that a costly victory takes']]);
    expect(t.p().storage).toEqual([{ e: 'itm.whisper', q: 1, road: 1 }]);
    // Used up in the battle is used up, and what the battle did to an item is undone.
    const u = solo(5, [1], [[20, 6, 'Journey']], (c) => { c.parties[0].heroes[0].hero.items = [{ e: 'pot.t1.acid', q: 2 }, { e: 'wpn.longsword', q: 1, slot: 'main', noSale: 1 } as Gear]; }).win((x) => { x('h1').items[0].q = 0; Object.assign(x('h1').items[1], { coat: 'psn.t1.basic-venom', was: {} }); });
    expect(u.m('h1').hero.items).toEqual([{ e: 'wpn.longsword', q: 1, slot: 'main', noSale: 1 }]);
  });
  it('rule.11-2-3.step-2-resolve-the-fallen (15285): the Wounds and injuries of the battle stand, the dead leave the Roster, and slain Hirelings are gone', () => {
    const t = solo(5, [1, 1, 1], [[20, 6, 'Journey']], (c) => { c.parties[0].heroes[0].hero.injuries = [4]; }).win((u) => { Object.assign(u('h1'), { hp: 0, wounds: 1, injuries: [4, 9], x: { injuryMod: -2 } }); Object.assign(u('h2'), { wounds: 3, hp: 0 }); u('h3').at = 'escaped'; });
    expect(t.m('h1')).toMatchObject({ injuryMod: -2, hero: { wounds: 1, injuries: [4, 9] } });
    expect(t.p().heroes.map((m) => m.hero.id)).toEqual(['h1', 'h3']);
    expect(t.p().dead.length).toBe(1);
    expect(t.c.log.filter((e) => e.k === 'injury').map((e) => e.n)).toEqual([9]);
    // 11748: the modifier waits for the next Injuries Roll, in whichever adventure that comes.
    t.say('1', 'end').dice(...road(3, 5)).say(['h1', 'h3'], 'greenmark');
    expect(t.state().units[0].x!.injuryMod).toBe(-2);
  });
  it('rule.11-2-3.step-3-journey-home (15295): a d20 on the table of the Climate, for living Heroes who were there, before Expedition Events count', () => {
    const t = solo(5, [2, 3, 3], [[20, 2, 'Journey'], [8, 6, 'Dire Wolf Trail']], (c) => { c.parties[0].heroes[2].hero.wounds = 0; });
    // Two living Heroes of the Active Party: the dead one is not among those drawn.
    t.set((c) => { c.script!.splice(-1, 0, [2, 2, 'Dire Wolf']); }).win((u) => { u('h1').at = 'dead'; });
    expect(t.left).toBe(0);
    // APL of that adventure: 2, half of it 1.
    expect(t.p().next).toEqual([{ ent: 'jny.greenmark.2', from: 'journey', hero: 'h3', x: { k: 'hp', n: 7 } }]);
    // The road first, then the event, on top of full strength.
    t.set((c) => { c.parties[0].boons = []; }).say('end').dice([6, 3], [10, 3], [4, 4, 'Treacherous']).to('party').say(['h2', 'h3'], 'greenmark', 'h3');
    expect(battleOf(t.c).setup.parties[0].start!.slice(1)).toEqual([{ k: 'hp', u: 1, n: 7 }, { k: 'hp', u: 1, n: 4 }]);
    const u = t.state().units;
    expect(u.map((x) => x.hpMax - x.hp)).toEqual([0, 11]);
  });
  it('rule.11-2-3.step-3-journey-home (15295): nobody begins below 1 HP, Frightened comes from the nearest enemy, and without one it does not come', () => {
    const c = solo(5, [1, 1], [], (x) => { x.parties[0].next = [{ ent: 'jny.greenmark.2', from: 'journey', hero: 'h1', x: { k: 'hp', n: 99 } }, { ent: 'jny.mire.1', from: 'journey', hero: 'h2', x: { k: 'cond', c: 'frightened' } }]; });
    expect(c.state().units.map((u) => u.hp === 1)).toEqual([true, false]);
    const alone = arena(c.c, ['AB......'], 'AB');
    expect(alone.u('B').cond).toEqual([]);
    const r = Camp.at('rival', [1, 1], (x) => { x.parties[0].next = [{ ent: 'jny.mire.1', from: 'journey', hero: 'h2', x: { k: 'cond', c: 'frightened' } }, { ent: 'jny.mire.1', from: 'journey', hero: 'h1', x: { k: 'cond', c: 'poisoned', d: 4 } }]; }, [6, 1], [6, 1], [10, 5], [10, 5]), t = arena(r.c, ['A.B..C.....D'], 'ABCD');
    expect(t.u('B').cond).toMatchObject([{ c: 'frightened', of: 2 }]);
    expect(t.u('A').cond).toMatchObject([{ c: 'poisoned' }]);
  });
});

describe('Expedition events', () => {
  it('exp.1 (15258): -1 on the Initiative roll of the party in Round 1 only', () => {
    const t = arena(solo(1, [1, 1]).c, ['AB......'], 'AB'), at = (n: number): number => { const s: State = { ...t.s, round: n }; return initBonus(s, 0).reduce((x, p) => x + p.n, 0); };
    expect([at(1), at(2)]).toEqual([-1, 0]);
    // Of the party that drew it, once, however many Heroes it has.
    const r = Camp.at('rival', undefined, undefined, [6, 1], [6, 1], [10, 1], [10, 5]), u = arena(r.c, ['ABCDEFGH'], 'ABCDEFGH');
    const one = { ...u.s, round: 1 };
    expect([initBonus(one, 0), initBonus(one, 1)].map((l) => l.reduce((x, p) => x + p.n, 0))).toEqual([-1, 0]);
  });
  it('exp.2 (15259): the Weather roll counts as 1', () => {
    const w = db.weather.all.find((x) => x.climate === 'greenmark' && x.roll[0] === 1)!.id;
    expect(battleOf(solo(2).c).opts.weather).toBe(w);
    expect(battleOf(solo(5).c).opts.weather).toBeUndefined();
    // Nothing is rolled in matched play, so the event has no effect there.
    expect(battleOf(solo(2, [1], [], (c) => { c.variants = ['matched']; }).c).opts.weather).toBeUndefined();
  });
  it('exp.3 (15260): a chosen Hero has lost 1d4 HP, and keeps 1', () => {
    const t = solo(3, [1, 1], [[4, 3, 'Treacherous']]);
    expect(t.q).toMatchObject({ at: 'outcome.who', side: 0 });
    t.say('h2');
    const s = t.state();
    expect(s.units.map((u) => u.hpMax - u.hp)).toEqual([0, 3]);
    // After the Journey: 1 HP is the end of it.
    const u = solo(3, [1, 1], [[4, 4]], (c) => { c.parties[0].next = [{ ent: 'jny.greenmark.2', from: 'journey', hero: 'h1', x: { k: 'hp', n: 40 } }]; }).say('h1');
    expect(u.state().units[0].hp).toBe(1);
  });
  it('exp.4 (15261): the opposing party wins the Setup Roll-off, two such wins cancel, and nobody wins it in solo play', () => {
    const both = (a: number, b: number): unknown => battleOf(Camp.at('rival', undefined, undefined, [6, 1], [6, 1], [10, a], [10, b]).c).setup.carried?.rolloff;
    expect([both(4, 5), both(5, 4), both(4, 4), both(5, 5)]).toEqual([1, 0, undefined, undefined]);
    expect(battleOf(solo(4).c).setup.carried).toBeUndefined();
  });
  it('exp.5 (15262): no effect', () => {
    const t = solo(5), a = battleOf(t.c);
    expect(t.p().next).toEqual([]);
    expect(a.setup.carried).toBeUndefined();
    expect(a.setup.parties[0].start).toEqual([{ k: 'rule', r: 'rule.11-1-5.recover-gear' }]);
  });
  it('exp.6 (15263): one Tier 1 or 2 consumable at half its price, for a Hero who goes along, never to be sold', () => {
    const t = solo(6, [1, 1]);
    expect(t.q.at).toBe('outcome.buy');
    const of = t.q.options.filter((o) => o.id !== 'none');
    expect(of.every((o) => /^(pot|psn|scr)\./.test(o.id))).toBe(true);
    expect(new Set(of.map((o) => (db.potions.find(o.id) ?? db.poisons.find(o.id) ?? db.scrolls.find(o.id))!.tier))).toEqual(new Set([1, 2]));
    const x = db.scrolls.all.find((s) => s.tier === 1 && s.cost === 3)!;
    expect(t.q.options.find((o) => o.id === x.id)!.note).toBe('2c');
    t.say(x.id, 'h2');
    expect(t.p().coins).toBe(18);
    expect(t.m('h2').hero.items).toEqual([{ e: x.id, q: 1, noSale: 1 }]);
    expect(battleOf(t.c).setup.parties[0].heroes[1].items[0].e).toBe(x.id);
    // It keeps its mark through a battle, and does not pile up with one that can be sold.
    t.dice([20, 6]).win().say('1').set((c) => { c.parties[0].storage = [{ e: x.id, q: 1 }]; }).say({ order: 'gear', op: 'move', from: 'h2', i: 0, to: 'storage' });
    expect(t.p().storage).toEqual([{ e: x.id, q: 1 }, { e: x.id, q: 1, noSale: 1 }]);
    const poor = solo(6, [1], [], (c) => { c.parties[0].coins = 0; });
    expect(poor.q.options.filter((o) => !o.no).map((o) => o.id)).toEqual(['none']);
  });
  it('exp.7 (15264): a chosen Hero has 1 more Luck Point, 1 above the maximum and no further', () => {
    const t = solo(7, [1, 1]).say('h1'), u = t.state().units;
    expect(u.map((x) => x.luck - x.luckMax)).toEqual([1, 0]);
    const twice = solo(7, [1, 1], [], (c) => { c.parties[0].next = [{ ent: 'jny.greenmark.15', from: 'journey', hero: 'h1', x: { k: 'luck', n: 1 } }]; }).say('h1').state().units[0];
    expect(twice.luck).toBe(twice.luckMax + 1);
  });
  it('exp.8 (15265): the setup sequence is told that one random Monster Group may be repositioned', () => {
    expect(battleOf(solo(8).c).setup.carried).toEqual({ shift: [{ side: 0, ent: 'exp.8', n: 1 }] });
    expect(solo(8).state().scen.carried).toEqual({ shift: [{ side: 0, ent: 'exp.8', n: 1 }] });
  });
  it('exp.9 (15266): 1c, unbanked, for the first enemy Hero or Elite that the party reduces to 0 HP', () => {
    const r = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, 9], [10, 5]), t = arena(r.c, ['A.B..C.....D'], 'ABCD');
    const fell = (by: string, who: string): void => { t.run((g) => { g.push('damage', { u: t.id(who), by: t.id(by), n: 99 } as never); }); };
    const pay = (side: 0 | 1): unknown[] => t.s.parties[side]!.coins.filter((c) => c.ent === 'exp.9');
    t.run((g) => { g.fire('defeats', { u: 2, tgt: 0 }); });
    expect([pay(0).length, pay(1).length]).toEqual([0, 0]);
    t.run((g) => { g.fire('defeats', { u: 0, tgt: 2 }); });
    expect(pay(0)).toMatchObject([{ n: 1, banked: false }]);
    t.run((g) => { g.fire('defeats', { u: 1, tgt: 3 }); });
    expect(pay(0).length).toBe(1);
    void fell;
  });
  it('exp.10 (15267): the setup sequence is told that Heroes may deploy up to 2" outside their zone', () => {
    expect(battleOf(solo(10).c).setup.carried).toEqual({ outside: [{ side: 0, ent: 'exp.10', n: 2 }] });
  });
});

describe('the architecture', () => {
  it('two Journeys as models: Dire Wolf Trail and Broken Cart Track (15310, 15314)', () => {
    const cart = (a: string): Camp => solo(5, [1, 1], [[20, 6, 'Journey']]).win().say(a);
    expect(cart('0').p()).toMatchObject({ coins: 17, town: { tap: 4 } });
    expect(cart('1').p()).toMatchObject({ coins: 20, town: { tap: 3 } });
    // For the very next Town Phase only.
    const t = cart('1').say('end').dice(...road(3, 5), [20, 6]).say(['h1']).to('battle').win().say('0');
    expect(t.p().town!.tap).toBe(4);
    const poor = solo(5, [1, 1], [[20, 6, 'Journey']], (c) => { c.parties[0].coins = 2; }).win();
    expect(check(poor.c, '0')).toMatch(/costs 3c/);
  });
  it('two Town actions as models: Recruit Hero above, and Chirurgeon\'s Care (15491)', () => {
    const t = solo(5, [2, 3], [[20, 6, 'Journey']], (c) => { c.parties[0].heroes[0].hero.wounds = 2; }).win().say('1').say('town.chirurgeons-care');
    expect(t.q.options.map((o) => [o.id, o.note, o.no])).toEqual([['h1', '12c', undefined], ['h2', '18c', 'Birch has no Wound.']]);
    // Going back costs nothing.
    expect(new Camp(t.c).say('back').p()).toMatchObject({ coins: 20, town: { tap: 3 } });
    t.say('h1');
    expect(t.p()).toMatchObject({ coins: 8, town: { tap: 2 } });
    expect(t.m('h1').hero.wounds).toBe(1);
    t.say('town.chirurgeons-care');
    expect(check(t.c, 'h1')).toMatch(/costs 12c/);
  });
  it('what is not built says so', () => {
    const was = JOURNEYS['jny.greenmark.1'];
    delete JOURNEYS['jny.greenmark.1'];
    try { expect(() => solo(5, [1], [[20, 1, 'Journey']]).win()).toThrow('jny.greenmark.1) is not built'); } finally { JOURNEYS['jny.greenmark.1'] = was; }
    const t = solo(5, [1, 1], [[20, 6, 'Journey']]).win().say('1');
    for (const o of t.q.options) if (o.id.startsWith('town.') && !ACTIONS[o.id]) expect(o.no).toMatch(/is not built/);
    expect(t.q.options.filter((o) => o.id.startsWith('comp.')).every((o) => PERKS[o.id] || /not built/.test(o.no!))).toBe(true);
    const vault = PERKS['comp.the-vault'];
    delete PERKS['comp.the-vault'];
    try { expect(() => t.set((c) => { c.parties[0].comps = ['comp.the-vault']; }).say('end').say(['h1']).to('battle').state()).toThrow('is not built'); } finally { if (vault) PERKS['comp.the-vault'] = vault; }
    expect(() => t.outs([{ o: 'custom', fn: 'nobody' }])).toThrow('is not built');
  });
  it('the vocabulary: coins, items, Checks with Luck, losses, and Heroes by choice', () => {
    const t = (more: Roll[] = [], f?: (c: Campaign) => void): Camp => solo(5, [1, 1], [], f).set((c) => { c.parties[0].heroes[0].now = { hp: 5, nrg: 0, luck: 1 }; }).dice(...more);
    expect(t([[8, 3], [8, 4]]).outs([{ o: 'coins', n: '2d8 - 1 + coin' }]).p().coins).toBe(20 + 6 + 6);
    expect(t().outs([{ o: 'item', e: 'gear.bandages' }]).p().storage).toEqual([{ e: 'gear.bandages', q: 1 }]);
    // 12 is needed. A failure may be rolled again for 1 Luck Point, and the new result stands.
    const c = (r: Roll[]): Camp => t([[2, 1], ...r]).outs([{ o: 'who', how: 'random' }, { o: 'check', ab: 'SPI', pass: [{ o: 'coins', n: 5 }], fail: [{ o: 'coins', n: -5 }] }]);
    expect(c([[20, 20]]).p().coins).toBe(25);
    const luck = c([[20, 1], [20, 20]]);
    expect(luck.q.at).toBe('outcome.luck');
    expect(new Camp(luck.c).say('no').p().coins).toBe(15);
    luck.say('yes');
    expect(luck.p().coins).toBe(25);
    expect(luck.m('h1').now!.luck).toBe(0);
    // Losing something that is carried, or paying for it. Rope is a consumable since RC531 (3467: "Adventuring equipment that its use hangs, places, throws, or drives in is also expended"), so the Crowbar is the mundane piece.
    const pack = (x: Campaign): void => { x.parties[0].heroes[1].hero.items = [{ e: 'gear.crowbar', q: 1 }, { e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'pot.t1.acid', q: 1 }]; };
    expect(t([], pack).outs([{ o: 'lose', what: 'mundane', from: 'carried', pay: 1 }]).say('no').m('h2').hero.items.map((i) => i.e)).toEqual(['wpn.longsword', 'pot.t1.acid']);
    expect(t([], pack).outs([{ o: 'lose', what: 'consumable', from: 'storage', none: [{ o: 'coins', n: -1 }] }]).p().coins).toBe(19);
    const w = t().outs([{ o: 'who', how: 'choose' }, { o: 'next', x: { k: 'rule', r: 'exp.1' } }]).say('h2');
    expect(w.p().next).toEqual([{ ent: 'jny.greenmark.10', from: 'journey', hero: 'h2', x: { k: 'rule', r: 'exp.1' } }]);
    // Tables of the book, with the dice of the campaign.
    expect(t([[20, 1, 'Potions']]).outs([{ o: 'item', table: 'tier-1-potions' }]).p().storage[0].e).toMatch(/^pot\.t1\./);
    const found = t().free().outs([{ o: 'treasure', n: 3 }]);
    expect(found.p().coins + found.p().storage.length).toBeGreaterThan(20);
    expect(found.ev.filter((e) => e.t === 'roll' && e.d === 100).length).toBe(3);
    const hurt = t().outs([{ o: 'who', how: 'all' }, { o: 'injury', n: 5 }, { o: 'injury', n: 5 }]);
    expect(hurt.p().heroes.map((m) => m.hero.injuries)).toEqual([[5], [5]]);
    // The Check counts what the engine counts: the score, and the DEX Pen of armour.
    const m = t().m('h1'), mail = db.armours.all.find((x) => x.dexPen)!;
    m.hero.ab = [3, 1, 0, -1];
    expect((['STR', 'DEX', 'INT', 'SPI'] as const).map((ab) => checkOf(m, ab, 'jny.greenmark.10'))).toEqual([3, 1, 0, -1].map((n) => ({ n, mode: 'normal' })));
    m.hero.ab = [9, 1, 0, -1]; m.hero.items = [{ e: mail.id, q: 1, slot: 'chest' }];
    expect(checkOf(m, 'DEX', 'jny.greenmark.10').n).toBe(1 - Math.abs(mail.dexPen!));
  });
  it('lasting rewards (11303, 11792, 12466, 13940, 14007): kept by the outcome, used once, or sold in Town', () => {
    const f = (grade: string): Camp => solo(5, [1, 1, 1], [[20, 6, 'Journey']]).win((_, s) => {
      lasting(s, { side: 0, who: 'each', ent: 'scn.greenmark-2', name: "Forest's Blessing", kind: 'primary', next: { k: 'luck', n: 1 } });
      lasting(s, { side: 0, u: 1, ent: 'scn.greenmark-2', name: "Cinder Lord's Boon", kind: 'primary', boon: 'exp.1' });
      lasting(s, { side: 0, ent: 'scn.ashlands-1', name: 'Map Piece', kind: 'loot', goods: { n: 30, pair: 60 } });
      lasting(s, { side: 0, who: 'choose', ent: 'scn.greenmark-1', name: 'Grove', kind: 'mark', next: { k: 'luck', n: 1 } });
      lasting(s, { side: 0, ent: 'scn.mire-1', name: 'Dark Favour', kind: 'primary', next: { k: 'global', r: 'exp.9' } });
    }, { grade });
    const t = f('major');
    expect(t.q).toMatchObject({ at: 'lasting', title: 'Grove: choose a Hero.' });
    t.say('h3', '1');
    expect(t.p()).toMatchObject({ boons: [{ hero: 'h2', r: 'exp.1' }], goods: [{ name: 'Map Piece', n: 30, pair: 60 }] });
    expect(f('withdrawal').say('h1', '1').p()).toMatchObject({ boons: [], goods: [{ name: 'Map Piece' }], next: [{ hero: 'h1' }] });
    // Two pieces: each for itself, or both together, which uses them up.
    t.set((c) => { c.parties[0].goods.push({ ...c.parties[0].goods[0], id: 'g999', pair: 100 }); });
    const id = t.p().goods[0].id;
    expect(new Camp(t.c).say({ order: 'sell', id }).p()).toMatchObject({ coins: 50, goods: [{ id: 'g999' }] });
    expect(new Camp(t.c).say({ order: 'sell', id, pair: true }).p()).toMatchObject({ coins: 20 + 30 + 30 + 100, goods: [] });
    // The next adventure of each Hero, and the boon until it has been used.
    t.say('end').dice(...road(3, 5), [20, 6]).say(['h1', 'h2'], 'greenmark');
    const s = t.state();
    expect(s.units.map((u) => u.luck - u.luckMax)).toEqual([1, 1]);
    expect(s.global.map((r) => r.r)).toContain('exp.9');
    expect(s.parties[0]!.x['exp.9']).toBe(1);
    expect(s.units.map((u) => u.rules.filter((r) => r.r === 'exp.1').length)).toEqual([0, 1]);
    t.win((u) => { u('h2').used['adventure:exp.1#on.0'] = 1; });
    expect(t.p().boons).toEqual([]);
    // h3 stayed at home, and still has their own Blessing to come.
    expect(t.p().next.map((n) => n.hero)).toEqual(['h3']);
    // 14007: one Trinket for each Hero, who carries it by choice.
    const u = Camp.at('solo', [1, 1], (c) => { c.parties[0].goods = ['g1', 'g2'].map((x) => ({ id: x, ent: 'scn.sun-drowned-1', name: "Desert King's Trinket", n: 6, luck: 1 })); }).dice(...road(2, 5)).say(['h1', 'h2'], 'h1');
    expect(u.q.options.find((o) => o.id === 'h1')!.no).toMatch(/more than 1/);
    expect(u.say('h2', 'greenmark').state().units.map((x) => x.luck - x.luckMax)).toEqual([1, 1]);
  });
  it('a boon is gone once it has been used on a real board, by its Hero or for the party (13397, 13940)', () => {
    C.load({ batch: 'camp-core-test', source: '', rules: Object.fromEntries((['adventure', 'party'] as const).map((limit) => [`test.boon-${limit}`, { name: `Boon ${limit}`, acts: [{ id: 'use', cost: {}, limit, harmful: false, do: [{ op: 'note', text: 'used' }] }] }])) });
    for (const limit of ['adventure', 'party']) {
      const r = `test.boon-${limit}`, c = solo(5, [1, 1], [[20, 6, 'Journey']], (x) => { x.parties[0].boons = [{ ent: 'scn.ashlands-5', name: 'Boon', r, ...(limit === 'adventure' ? { hero: 'h1' } : {}) }]; }), t = arena(c.c, ['AB......'], 'AB').start('A');
      expect(new Camp(c.c).win().p().boons.length).toBe(1);
      t.act(`ability:${r}#act.use`);
      expect(c.win((u, s) => { u('h1').used = { ...t.u('A').used }; if (t.s.scen.$party) s.scen.$party = t.s.scen.$party; }).p().boons).toEqual([]);
    }
  });
  it('an answer never changes the state it is given, and the same seed and answers give the same campaign', () => quiet(() => {
    const play = (mode: 'solo' | 'rival'): Campaign => { const t = new Camp(newCampaign({ seed: 42, mode }).state); for (let i = 0; i < 3; i++) { t.to('town.act', mode === 'rival' ? 1 : 0); t.say(fallback(t.c)); } return t.c; };
    for (const mode of ['solo', 'rival'] as const) { const a = play(mode); expect(play(mode)).toEqual(a); expect(audit(a)).toEqual([]); expect(a.n).toBe(4); expect(JSON.parse(JSON.stringify(a))).toEqual(a); }
    const c = newCampaign({ seed: 1, mode: 'solo' }).state, was = JSON.stringify(c);
    advance(c, fallback(c));
    expect(JSON.stringify(c)).toBe(was);
  }));
  it('saves: an old campaign is brought up to date, and what cannot be opened says why', () => {
    const c = Camp.at('solo').c;
    expect(migrate(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(() => migrate({ ...c, v: 99 })).toThrow('newer version');
    expect(() => migrate({ ...c, v: 0 })).toThrow('version 0');
    for (const x of [null, 7, 'x', [], {}, { v: 1 }]) expect(() => migrate(x)).toThrow('not a campaign');
    STEPS[1] = (x) => ({ ...x, extra: 1 });
    try { expect(migrate(c, 2)).toMatchObject({ v: 2, extra: 1 }); } finally { delete STEPS[1]; }
    // The rival sees no dice, but the purse: "Each party's campaign records are open information." (RC532 15568)
    const v = viewOf(Camp.at('rival').c, 1);
    expect([v.seed, v.parties[0].coins, v.parties[1].coins, v.stack, v.ask!.options]).toEqual([0, 20, 20, [], []]);
  });
  it('gear: one place, one item, and no more than fits', () => {
    const t = solo(5, [1, 1], [[20, 6, 'Journey']], (c) => { const h = c.parties[0].heroes[0].hero; h.ab = [3, 3, 3, 3]; h.items = [{ e: 'wpn.dagger', q: 2 }, { e: 'wpn.quarterstaff', q: 1 }, { e: 'shd.buckler', q: 1 }]; }).win().say('1').set((c) => { for (const x of c.parties[0].heroes[0].hero.items) delete x.slot; });
    const wear = (i: number, slot: string): Answer => ({ order: 'gear', op: 'wear', hero: 'h1', i, slot }), on = (): string[] => t.m('h1').hero.items.filter((x) => x.slot).map((x) => `${x.slot} ${x.e}`).sort();
    t.say(wear(0, 'main'));
    expect(on()).toEqual(['main wpn.dagger']);
    t.say(wear(t.m('h1').hero.items.findIndex((x) => x.e.startsWith('shd')), 'off'));
    expect(on()).toEqual(['main wpn.dagger', 'off shd.buckler']);
    t.say(wear(t.m('h1').hero.items.findIndex((x) => x.e === 'wpn.quarterstaff'), 'both'));
    expect(on()).toEqual(['both wpn.quarterstaff']);
    expect(t.m('h1').hero.items.reduce((n, x) => n + x.q, 0)).toBe(4);
    expect(check(t.c, wear(0, 'chest'))).toBe('It does not go there.');
    expect(check(t.c, { order: 'gear', op: 'move', from: 'h1', i: 0, q: 9, to: 'storage' })).toBe('There is no such item.');
    expect(check(t.c, { order: 'gear', op: 'dress', hero: 'h1' })).toBeNull();
  });
});
