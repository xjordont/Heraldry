import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { C, newGame, SETUP, step } from '../../src/engine/index.ts';
import { stand } from '../../src/engine/setup.ts';
import type { EffectFile, RuleSpec, State } from '../../src/engine/types.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { battleOf, check, JOURNEYS, newCampaign, openCampaign, type Campaign, type Roll } from '../../src/campaign/index.ts';
import { audit, Camp, heroes } from '../../src/campaign/bench.ts';
import { crewFacts, enrol } from '../../src/campaign/crew.ts';
import { lightOf } from '../../src/engine/space.ts';
import { sum } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';
import { K } from '../../src/campaign/core.ts';
import { DATA, board, ready, table, Table, type Who } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready('camp-crew'); expect(openCampaign(db)).toEqual([]); });

/** A Journey that nobody has written yet does nothing here. */
const quiet = <T,>(f: () => T): T => { const was = { ...JOURNEYS }; for (const j of db.journeys.all) JOURNEYS[j.id] ??= []; try { return f(); } finally { for (const k in JOURNEYS) if (!was[k]) delete JOURNEYS[k]; } };

/* ------------------------------------------------------------ the campaign */

type Pick = { id: string; entry: string; name: string };
const h = (id: string, entry: string): Pick => ({ id, entry, name: id });
const road: Roll[] = [[6, 2, 'Core Scenario'], [10, 5, 'Event']];
/** SPI of each Hero, and the Hirelings of the roster. */
const camp = (spi: number[], roster: Pick[] = [], f?: (c: Campaign) => void): Camp => Camp.at('solo', spi.map(() => 1), (c) => { c.parties[0].hirelings = roster; spi.forEach((n, i) => { c.parties[0].heroes[i].hero.ab = [3, 2, 1, n]; }); f?.(c); });
/** In Town after a won adventure, with these Coins and this roster. */
const town = (coins: number, roster: Pick[] = [], spi = [2, 2], f?: (c: Campaign) => void): Camp => {
  const t = camp(spi, roster).dice(...road, [20, 10, 'Journey']);
  t.go(...heroes(...spi).map((x) => x.id));
  return t.to('battle').run((k) => { const c = k.c, p = c.parties[0]; delete c.script; delete c.at; p.coins = coins; f?.(c); c.phase = 'town'; k.c.stack = [{ op: 'phase', v: { id: 'town' } }]; });
};
const opt = (t: Camp, id: string) => t.q.options.find((o) => o.id === id)!;
const full = (n: number, e = 'hire.porter'): Pick[] => Array.from({ length: n }, (_, i) => h(`x${100 + i}`, e));

describe('recruiting (11.2.5)', () => {
  it('rule.11-2-5 (15537): recruiting costs 1 TAP and the listed price, and the Hireling stays without upkeep', () => {
    const t = town(50);
    expect(t.q.at).toBe('town.act');
    t.say('hire', 'hire.squire');
    // 50 - 32.
    expect(t.p().coins).toBe(18);
    expect(t.p().town!.tap).toBe(3);
    expect(t.p().hirelings).toMatchObject([{ entry: 'hire.squire', name: 'Squire' }]);
    expect(t.c.log.filter((e) => e.k === 'coins' || e.k === 'hire').slice(-2)).toMatchObject([{ k: 'coins', n: -32 }, { k: 'hire', n: 1, e: 'hire.squire' }]);
    t.say('end').to('party');
    expect(t.p().coins).toBe(18);
    expect(t.p().hirelings.length).toBe(1);
  });
  it('rule.11-2-5 (15537): with nothing to pay, with no TAP, and one Coin short, it is refused', () => {
    expect(opt(town(11), 'hire').no).toMatch(/costs 12c/);
    expect(opt(town(0), 'hire').no).toMatch(/holds 0c/);
    const t = town(31).say('hire');
    expect(check(t.c, 'hire.squire')).toMatch(/costs 32c, and the Treasury holds 31c/);
    expect(check(t.c, 'hire.porter')).toBeNull();
    // Going back costs nothing.
    t.say('back');
    expect(t.p()).toMatchObject({ coins: 31, town: { tap: 4 }, hirelings: [] });
    expect(opt(t.set((c) => { c.parties[0].town!.tap = 0; }).run((k) => { k.c.stack[k.c.stack.length - 1].v = { side: 0 }; }), 'hire').no).toMatch(/1 TAP/);
  });
  it('rule.11-2-5 (15539): 8 on the roster at most, Animal Companions included, as many of one kind as you like, and as many in one Town Phase as TAP allow', () => {
    const t = town(100, [...full(4), ...full(3, 'pet.pack-mule').map((x) => ({ ...x, id: `y${x.id}` }))]);
    t.say('hire', 'hire.porter');
    expect(t.p().hirelings.length).toBe(8);
    expect(opt(t, 'hire').no).toMatch(/holds 8 Hirelings/);
    // Dismissing one makes room, and brings nothing back.
    t.say({ order: 'dismiss', id: 'x100' });
    expect(t.p()).toMatchObject({ coins: 88, town: { tap: 3 } });
    expect(opt(t, 'hire').no).toBeUndefined();
    const u = town(100).say('hire', 'hire.porter', 'hire', 'hire.porter', 'hire', 'hire.porter', 'hire', 'hire.porter');
    expect(u.p()).toMatchObject({ coins: 52, town: { tap: 0 } });
    expect(u.p().hirelings.map((x) => x.name)).toEqual(['Porter', 'Porter 2', 'Porter 3', 'Porter 4']);
    expect(new Set(u.p().hirelings.map((x) => x.id)).size).toBe(4);
  });
  it('rule.11-2-5 (15539): a dismissal is only for the Town Phase, and for good', () => {
    const t = town(0, [h('x1', 'pet.bear')]).say({ order: 'dismiss', id: 'x1' });
    expect(t.p()).toMatchObject({ hirelings: [], coins: 0, town: { tap: 4 } });
    expect(check(t.c, { order: 'dismiss', id: 'x1' })).toBe('There is no such Hireling.');
    expect(check(camp([2, 2, 2, 2, 2], [h('x1', 'pet.bear')]).c, { order: 'dismiss', id: 'x1' })).toBe('That is not possible now.');
  });
  it('rule.11-2-5 (15155): a reduction for this kind of action counts, and once', () => {
    const t = town(20, [], [2, 2], (c) => { c.parties[0].mods = [{ ent: 'jny.greenmark.3', k: 'off', n: 6, at: ['hire.porter'], uses: 1 }]; }).say('hire', 'hire.porter', 'mod0');
    expect(t.p().coins).toBe(14);
    t.say('hire', 'hire.porter');
    expect(t.p().coins).toBe(2);
  });
  it('rule.11-2-5.specialist-hireling-roster (15566): the 15 of the table are on offer at their price, whoever may command them', () => {
    const t = town(999).say('hire'), l = t.q.options.filter((o) => o.id.startsWith('hire.'));
    expect(l.length).toBe(15);
    expect(l.every((o) => !o.no)).toBe(true);
    expect(opt(t, 'hire.priest').note).toBe('96c, Min SPI 7, and nobody on the Roster can command them now');
    expect(opt(t, 'hire.porter').note).toBe('12c, Min SPI 2');
  });
  it('rule.11-2-6.animal-companion-roster (15619): the 11 of the table at their price, and each is worth 0 CV', () => {
    const t = town(999).say('hire');
    expect(Object.fromEntries(t.q.options.filter((o) => o.id.startsWith('pet.')).map((o) => [o.id.slice(4), parseInt(o.note!, 10)]))).toEqual({ 'pack-mule': 16, 'war-hound': 32, hawk: 32, 'wild-boar': 52, 'venomous-snake': 44, 'dire-wolf': 48, wolverine: 56, lynx: 44, leopard: 76, bear: 104, lion: 96 });
    for (const x of db.companions.all) expect(DATA.actors.get(x.id)!.cv).toBe(0);
  });
  it('rule.11-2-6 (15615): a gift joins the roster for nothing, and with a full roster somebody makes room or it does not come', () => {
    const gift = [{ o: 'custom' as const, fn: 'crew.gift', v: 'pet.bear' }];
    const t = camp([2, 2, 2, 2, 2]).outs(gift);
    expect(t.p().hirelings).toMatchObject([{ entry: 'pet.bear', name: 'Bear' }]);
    expect(t.p().coins).toBe(20);
    const u = camp([2, 2, 2, 2, 2], full(8)).outs(gift);
    expect(u.q).toMatchObject({ at: 'crew.room' });
    const no = new Camp(u.c).say('none'), yes = new Camp(u.c).say('x103');
    expect(no.p().hirelings.length).toBe(8);
    expect(no.p().hirelings.some((x) => x.entry === 'pet.bear')).toBe(false);
    expect(yes.p().hirelings.length).toBe(8);
    expect(yes.p().hirelings.some((x) => x.id === 'x103')).toBe(false);
    expect(yes.p().hirelings[7].entry).toBe('pet.bear');
    // Nobody gets past the limit by another door.
    expect(() => enrol(new K(structuredClone(u.c)), 0, 'pet.bear', 'x', 'rule.11-2-6')).toThrow(/holds 8/);
  });
});

describe('deployment (15543)', () => {
  /** Offers everybody to the first Hero who may command them, and tells how many came along. */
  const most = (n: number, spi = 9): Record<string, string> => { const t = camp(Array(n).fill(spi), full(8)).dice(...road); t.go(...heroes(...Array(n).fill(1)).map((x) => x.id)); while (t.q.at === 'hireling') t.say(t.q.options.find((o) => o.id !== 'none' && !o.no)!.id); return t.p().command; };
  const id = 'rule.11-2-5.active-hirelings-and-summon-limits';
  it(`${id} (15547): 4, 3, 4, and 3 Hirelings for 4, 3, 2, and 1 Heroes, with 1, 1, 2, and 3 under each`, () => {
    const by = (c: Record<string, string>): number[] => Object.values(Object.values(c).reduce<Record<string, number>>((o, x) => ({ ...o, [x]: (o[x] ?? 0) + 1 }), {}));
    expect(by(most(4))).toEqual([1, 1, 1, 1]);
    expect(by(most(3))).toEqual([1, 1, 1]);
    expect(by(most(2))).toEqual([2, 2]);
    expect(by(most(1))).toEqual([3]);
  });
  it(`${id} (15558): Min SPI against the SPI on the sheet: equal is enough, an item adds nothing, and nobody is asked about a Hireling whom no one can command`, () => {
    const t = camp([3, 4], [h('a', 'hire.sellsword'), h('b', 'pet.lion')], (c) => { c.parties[0].heroes[0].hero.items = [{ e: 'gear.rope', q: 1 }]; }).dice(...road).go('h1', 'h2');
    expect(t.q).toMatchObject({ at: 'hireling', key: 'a' });
    expect(opt(t, 'h1').no).toMatch(/SPI 4 or higher, and Ash has SPI 3/);
    expect(opt(t, 'h2').no).toBeUndefined();
    t.say('h2');
    expect(t.q.at).not.toBe('hireling');
    expect(t.p().command).toEqual({ a: 'h2' });
  });
  it(`${id} (15543): a Hero on the Bench commands nobody, and those who stay at the Stronghold stay on the roster`, () => {
    const t = camp([1, 9], [h('a', 'pet.bear')]).dice(...road, [20, 10, 'Journey']).say(['h1']);
    expect(t.q.at).not.toBe('hireling');
    t.say('greenmark');
    expect(battleOf(t.c).setup.parties[0].hirelings).toEqual([]);
    expect(battleOf(t.c).setup.carried).toBeUndefined();
    expect(t.p().hirelings.length).toBe(1);
  });
  it(`${id} (15556): the assignment goes into the battle, and is free again for the next adventure`, () => {
    const t = camp([9, 9], [h('a', 'pet.bear'), h('b', 'hire.porter')]).dice(...road).go('h1', 'h2').say('h2', 'h1', 'greenmark');
    expect(crewFacts(new K(t.c))).toMatchObject([{ hero: 'h1', n: 9, v: ['b'] }, { hero: 'h2', n: 9, v: ['a'] }]);
    const a = arena(t.c, ['ABCD....'], 'ABCD');
    expect(a.s.units.map((u) => u.key)).toEqual(['hero:h1', 'hero:h2', 'hire:a', 'hire:b']);
    expect(a.u('C').x!.own).toBe(a.id('B'));
    expect(a.u('D').x!.own).toBe(a.id('A'));
  });
  it(`${id} (15562): Hirelings leave the party-wide limit of 2 allied Summons alone`, () => {
    // They are of another kind, and only Summons are counted.
    const t = table({ rows: ['ABC.....'], who: { A: { plain: [0, 0, 0, 9] }, B: { hire: 'pet.bear' }, C: { hire: 'hire.porter' } } });
    expect([t.u('B').kind, t.u('C').kind]).toEqual(['companion', 'hireling']);
    expect(t.s.units.filter((u) => u.kind === 'summon').length).toBe(0);
  });
  it('rule.11-2-5.specialist-hireling-rules (15592): no Hireling counts for Party Size, APL, or the size of the battle', () => {
    const t = camp([9, 9], [h('a', 'pet.bear'), h('b', 'hire.priest')]).dice(...road).go('h1', 'h2').say('h1', 'h2', 'greenmark'), b = battleOf(t.c);
    expect(b.opts.size).toBe(2);
    expect(b.setup.parties[0].hirelings!.length).toBe(2);
    const a = arena(t.c, ['ABCD....'], 'ABCD');
    expect(a.s.apl).toBe(1);
    expect(a.s.parties[0]!.heroes.length).toBe(2);
  });
  it('rule.11-2-5.specialist-hireling-rules (15590): whoever falls to 0 HP is crossed off, and the others stay, those who only left the field too', () => {
    const t = camp([9, 9], [h('a', 'pet.bear'), h('b', 'hire.priest'), h('c', 'pet.lynx')]).dice(...road, [20, 10, 'Journey']).go('h1', 'h2').say('h1', 'h2', 'h1', 'greenmark');
    const u = quiet(() => t.win((x) => { Object.assign(x('a'), { hp: 0, at: 'gone' }); Object.assign(x('b'), { hp: 5, at: 'gone' }); }));
    expect(u.p().hirelings.map((x) => x.id)).toEqual(['b', 'c']);
    expect(u.c.log.filter((e) => e.k === 'slain').map((e) => e.name)).toEqual(['a']);
    expect(u.p().command).toEqual({});
  });
  it('rule.11-2-5.specialist-hireling-rules (15591): nothing from Storage goes to a Hireling', () => {
    const t = town(0, [h('a', 'hire.guard')], [2, 2], (c) => { c.parties[0].storage = [{ e: 'wpn.longsword', q: 1 }]; });
    expect(check(t.c, { order: 'gear', op: 'move', from: 'storage', i: 0, to: 'a' })).toMatch(/No Hero "a"/);
    expect(check(t.c, { order: 'gear', op: 'move', from: 'storage', i: 0, to: 'h1' })).toBeNull();
  });
  it('rule.11-2-6.companion-control-and-replacement (15641): a slain companion is gone, and a replacement costs the full price again', () => {
    const t = camp([9], [h('a', 'pet.bear')]).dice(...road, [20, 10, 'Journey']).go('h1').say('h1', 'greenmark');
    quiet(() => t.win((x) => { Object.assign(x('a'), { hp: 0, at: 'gone' }); }).to('town.act'));
    expect(t.p().hirelings).toEqual([]);
    t.run((k) => { k.c.parties[0].coins = 110; k.c.stack = [{ op: 'town.act', v: { side: 0 } }]; }).say('hire', 'pet.bear');
    expect(t.p()).toMatchObject({ coins: 6, hirelings: [{ entry: 'pet.bear' }] });
    expect(t.p().hirelings[0].id).not.toBe('a');
  });
  it('rule.11-2-5 (15535): the ledger accounts for every Coin of it', () => {
    const t = new Camp(newCampaign({ seed: 3, mode: 'solo', size: 1 }).state).to('setup.outfit').run((k) => { k.coins(0, 60, 'test', 'rule.11-2-5'); k.c.adv = { n: 1, seed: 1, climate: '', scenario: '', apl: [1], size: 1 }; k.c.stack = [{ op: 'phase', v: { id: 'town' } }]; }).say('hire', 'pet.war-hound');
    expect(audit(t.c)).toEqual([]);
  });
});

/* -------------------------------------------------------------- the battle */

const rest = (s: State): State => { s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask = { ...s.ask!, point: 'pick', title: 'idle', options: [{ id: 'idle', label: 'idle' }] } as never; return s; };
/** The battle that is due, on a small board. */
function arena(c: Campaign, rows: string[], names: string): Table {
  const b = battleOf(c), was = SETUP.build;
  try { SETUP.build = (s) => { const at = [...names].map((n) => { const y = rows.findIndex((r) => r.includes(n)); return y * 24 + rows[y].indexOf(n); }); s.units.forEach((u, i) => stand(s, u, at[i])); }; return new Table(rest(newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(rows) }).state), Object.fromEntries([...names].map((n, i) => [n, i]))); } finally { SETUP.build = was; }
}
let nr = 0;
const rule = (name: string, x: RuleSpec): string => { const id = `fx.test-crew.${name}${nr++}`; C.load({ batch: 'test-crew', source: '-', rules: { [id]: { name, ...x } } } as EffectFile); return id; };
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x }), man = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...x });
/** The button of their attack: a ranged one has its own ending. */
const nat = (e: string): string => `nat:${e}.attack${DATA.attacks.get(`${e}.attack`)!.kind === 'ranged' ? '/ranged' : ''}`;
/** One attack of this Hireling against B, and the HP that B lost. */
const hit = (rows: string[], e: string, dice: Roll[], more: Record<string, Who> = {}, b: Partial<Who> = {}, f?: (t: Table) => void): number => { const t = table({ rows, who: { H: { hire: e }, B: foe(b), ...more } }).start('H'); f?.(t); const was = t.u('B').hp; t.dice(...dice).act(nat(e), 'B'); expect(t.left).toBe(0); return was - t.u('B').hp; };

describe('Specialist Hirelings in battle', () => {
  it('rule.11-2-5.specialist-hireling-rules (15588): each has the statistics of the table and 2 AP', () => {
    for (const x of [...db.hirelings.all, ...db.companions.all]) {
      const u = table({ rows: ['H.......'], who: { H: { hire: x.id } } }).u('H');
      expect([x.id, u.hp, u.av, u.spd, u.sz, u.apMax, u.kind]).toEqual([x.id, x.hp, x.av, x.spd * 2, x.sz, 2, x.kind === 'companion' ? 'companion' : 'hireling']);
      expect(u.nat.length).toBe(x.attack ? 1 : 0);
    }
  });
  it('hire.porter (15570): cannot attack', () => {
    const t = table({ rows: ['HB......'], who: { H: { hire: 'hire.porter' }, B: foe() } }).start('H');
    expect(t.no('attack:0', 'B')).not.toBeNull();
    expect(t.no('push', 'B')).toBeNull();
  });
  const MAP = { kind: 'relic', name: 'Relic', key: 'map', carry: true }, ORB = { kind: 'relic', name: 'Orb', key: 'orb', carry: true };
  const on = (t: Table, key: string): string => { const o = t.s.objs.find((x) => x.key === key)!; return `interact:${o.id}:${o.acts!.find((x) => x.endsWith('take')) ?? o.acts![0]}`; };
  /** The scenarios lay this rule on the battle, so that whoever carries something can put it down or hand it over. */
  const bearer = (t: Table): Table => t.set((s) => { s.global.push({ r: 'core.bearer', id: s.nextId++, own: -1 }); });
  const laid = (e: string): Table => { const lever = rule('lever', { acts: [{ id: 'pull', name: 'Pull', cost: { ap: 1 }, harmful: false, do: [{ op: 'note', text: 'pulled' } as never] }] }); return bearer(table({ rows: ['.HA.....', '........'], who: { H: { hire: e, ap: 6 }, A: man() } })).run((g) => { const w = g.s.map.w; addObj(g, { ...MAP, at: w }); addObj(g, { ...ORB, at: w + 1 }); addObj(g, { at: w + 2, kind: 'altar', key: 'altar', name: 'Altar', primary: true, rule: lever }); addObj(g, { at: 0, kind: 'lever', key: 'lever', name: 'Lever', rule: lever }); }); };
  it('hire.porter (15570): picks up one relic, hands it over, and controls no other objective', () => {
    const t = laid('hire.porter').start('H');
    t.act(on(t, 'map'));
    expect(t.u('H').carry.length).toBe(1);
    expect(t.no(on(t, 'orb'))).toMatch(/prevents/);
    expect(t.no(on(t, 'altar'))).not.toBeNull();
    t.act('ability:core.bearer#act.give', 'A');
    expect(t.u('A').carry.length).toBe(1);
    expect(t.u('H').carry.length).toBe(0);
    // With free hands the next one is legal, and a lever is as for anybody.
    expect(t.no(on(t, 'orb'))).toBeNull();
    expect(t.no(on(t, 'lever'))).toBeNull();
    // A second thing that somebody hands over falls at once.
    t.act(on(t, 'orb')).end().start('A').act('ability:core.bearer#act.give', 'H');
    expect(t.u('H').carry.map((i) => t.s.objs[i].key)).toEqual(['orb']);
    expect(t.s.objs.find((o) => o.key === 'map')).toMatchObject({ held: -1 });
  });
  it('hire.porter (15570): Drag moves an adjacent Knocked Out Hero 2" for 1 AP, a diagonal neighbour too, and nobody else', () => {
    const t = table({ rows: ['H.......', '.A.C....', 'S.......'], who: { H: { hire: 'hire.porter' }, A: man({ hp: 0, cond: { knockedOut: true } }), C: man({ hp: 0, cond: { knockedOut: true } }), S: man() } }).start('H'), d = 'ability:hire.porter#act.drag';
    expect(t.no(d, 'C')).not.toBeNull();
    expect(t.no(d, 'S')).not.toBeNull();
    const was = t.u('A').sq;
    // D-1073 (owner): up to 2", so the Porter chooses how far.
    t.stop = true; t.act(d, 'A'); expect(t.s.ask!.options.some((o) => o.id === 'no')).toBe(true); t.answer(t.s.ask!.options.find((o) => o.id !== 'no')!.id); t.stop = false;
    const at = t.u('A').sq, w = t.s.map.w;
    expect(Math.max(Math.abs((at % w) - (was % w)), Math.abs(Math.floor(at / w) - Math.floor(was / w)))).toBeGreaterThan(0);
    expect(t.u('H').ap).toBe(1);
    expect(t.evs('hploss')).toEqual([]);
  });
  it('hire.torchbearer (15571): a Light Source with Aura 3": no Darkness within it, and never Hidden', () => {
    const t = table({ rows: ['H.........', '..........'], dark: true, who: { H: { hire: 'hire.torchbearer' } } });
    expect(says(t, 'light', 'H')).toBe(3);
    expect(t.start('H').no('hide')).toMatch(/Light Source/);
  });
  const says = (t: Table, q: 'light' | 'av', who: string): number => { let n = 0; const id = rule('ask', {}); void id; t.run((g) => { n = q === 'light' ? lightOf(g.s, g.s.units[t.id(who)]) : sum(g.s, 'av', t.id(who)); }); return n; };
  it('hire.squire (15572): +1 AV for an adjacent Hero, once for two Squires, and nothing for a Hireling, for a Hero 2" away, or for the enemy', () => {
    const go = (rows: string[], who: Record<string, Who>, x: string): number => says(table({ rows, who: { S: { hire: 'hire.squire' }, T: { hire: 'hire.squire' }, ...who } }), 'av', x);
    expect(go(['SA......', '.T......'], { A: man() }, 'A')).toBe(1);
    expect(go(['S.......', '.A......'], { A: man() }, 'A')).toBe(1);
    expect(go(['S.A.....'], { A: man() }, 'A')).toBe(0);
    expect(go(['SG......'], { G: { hire: 'hire.guard' } }, 'G')).toBe(0);
    expect(go(['SB......'], { B: foe() }, 'B')).toBe(0);
    expect(hit(['HB......'], 'hire.squire', [[6, 4, 'Shortsword']])).toBe(4);
  });
  /** What a Hireling with a shield loses to 9 damage. */
  const block = (e: string, die: number, face: number): number => { const t = table({ rows: ['BH......'], who: { H: { hire: e }, B: foe({ plain: [5, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }) } }).start('B').say('react.block'), was = t.u('H').hp; t.dice([10, 4, 'Longsword'], [die, face]).act('attack:0', 'H'); expect(t.left).toBe(0); expect(t.u('H').ap).toBe(1); return was - t.u('H').hp; };
  it('hire.sellsword (15573): Block adds d6 AD to the 1 AV, for 1 AP', () => {
    // 4 + 5 STR = 9, less 1 AV and 3 AD.
    expect(block('hire.sellsword', 6, 3)).toBe(5);
    expect(hit(['HB......'], 'hire.sellsword', [[6, 3, 'Shortsword']])).toBe(3);
  });
  it('hire.guard (15578): Block adds d8 AD to the 2 AV, and the Mace does 1d6 + 1', () => {
    expect(block('hire.guard', 8, 5)).toBe(2);
    expect(hit(['HB......'], 'hire.guard', [[6, 3, 'Mace']])).toBe(4);
  });
  it('hire.apothecary (15574): Remedy costs 2 AP, heals an adjacent Hero by 2, and ends Poisoned', () => {
    const t = table({ rows: ['HA.C....', '.G......'], who: { H: { hire: 'hire.apothecary' }, A: man({ hp: 10, cond: { poisoned: 6 } }), C: man({ hp: 5 }), G: { hire: 'hire.guard', hp: 3 } } }).start('H'), r = 'ability:hire.apothecary#act.remedy';
    expect(t.no(r, 'C')).not.toBeNull();
    expect(t.no(r, 'G')).not.toBeNull();
    t.dice().act(r, 'A');
    expect(t.u('A').hp).toBe(12);
    expect(t.u('A').cond).toEqual([]);
    expect(t.u('H').ap).toBe(0);
    // At full HP it still cures.
    const u = table({ rows: ['HA......'], who: { H: { hire: 'hire.apothecary' }, A: man({ cond: { poisoned: 4 } }) } }).start('H').act(r, 'A');
    expect([u.u('A').hp, u.u('A').cond.length]).toEqual([20, 0]);
  });
  it('hire.archer (15575): Steady Shot ignores Cover for the first ranged attack of the round, whether it had Cover or not, up to 16"', () => {
    const shot = nat('hire.archer'), mk = (rows: string[]): Table => table({ rows, who: { H: { hire: 'hire.archer' }, B: foe(), D: foe() } }).start('H');
    // First shot through Cover: one die. The second has Disadvantage from Multiple Attacks as well.
    const t = mk(['H..i.B..', '......D.']).dice([6, 4, 'Shortbow']).act(shot, 'B');
    expect(t.u('B').hp).toBe(16);
    // The first shot in the open uses it up: in the next one Cover is a reason for Disadvantage again.
    const why = (x: Table): string[] => x.evs('attack.roll').concat(x.evs('damage.roll')).flatMap((e) => (e as unknown as { dis: string[] }).dis ?? []);
    const u = mk(['H..i.B..', '........', '........', '...D....']).dice([6, 4], [6, 5], [6, 3]).act(shot, 'D').act(shot, 'B');
    expect(u.u('D').hp).toBe(16);
    expect(u.u('B').hp).toBe(17);
    expect(why(u).join()).toMatch(/Cover/i);
    expect(why(t).join()).not.toMatch(/Cover/i);
    // A new round, and it is back.
    u.free().end().round().start('H').dice([6, 2]).act(shot, 'B');
    expect(u.u('B').hp).toBe(15);
    expect(mk([`H${'.'.repeat(16)}B....`, 'D']).no(shot, 'B')).not.toBeNull();
    expect(mk([`H${'.'.repeat(15)}B....`, '.......D']).no(shot, 'B')).toBeNull();
  });
  it('hire.scout (15576): Advantage on Spot, on observation-based Interact Checks, and on STR Checks to Climb, and on no other', () => {
    const t = table({ rows: ['H...iB..'], who: { H: { hire: 'hire.scout', ap: 4 }, B: foe({ hidden: true }) } }).start('H');
    t.dice([20, 3], [20, 15]).act('spot', 'B');
    expect(t.u('B').cond).toEqual([]);
    const look = rule('look', { acts: [{ id: 'read', name: 'Read', cost: { ap: 1 }, harmful: false, do: [{ op: 'check', who: 'self', ab: 'INT', about: 'sight' }] }] }), pick = rule('lock', { acts: [{ id: 'pick', name: 'Pick', cost: { ap: 1 }, harmful: false, do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'lock' }] }] });
    const u = table({ rows: ['.H......'], who: { H: { hire: 'hire.scout', ap: 4 } } }).run((g) => { addObj(g, { at: 0, kind: 'post', key: 'post', name: 'Post', rule: look }); addObj(g, { at: 2, kind: 'box', key: 'box', name: 'Box', rule: pick }); }).start('H');
    u.dice([20, 3], [20, 15]).act(on(u, 'post'));
    u.dice([20, 3]).act(on(u, 'box'));
    expect(u.left).toBe(0);
    // As src/engine/move.ts asks for them: Climb with STR, and a Jump for comparison.
    const go = (kind: string, ab: string, ...d: Roll[]): number => table({ rows: ['H.......'], who: { H: { hire: 'hire.scout' } } }).dice(...d).run((g) => { g.push('check', { u: 0, ab, kind, why: kind, ent: `act.${kind}`, against: kind }); }).left;
    expect([go('climb', 'STR', [20, 3], [20, 15]), go('jump', 'STR', [20, 3])]).toEqual([0, 0]);
    expect(hit(['HB......'], 'hire.scout', [[6, 5, 'Shortsword']])).toBe(5);
  });
  it('hire.crossbowman (15577): after a shot the Heavy Crossbow needs Reload [1 AP]', () => {
    const t = table({ rows: ['H....B..'], who: { H: { hire: 'hire.crossbowman', ap: 3 }, B: foe() } }).start('H'), x = nat('hire.crossbowman');
    t.dice([10, 5, 'Heavy Crossbow']).act(x, 'B');
    expect(t.u('B').hp).toBe(13);
    expect(t.no(x, 'B')).not.toBeNull();
    t.act('reload:-1');
    expect(t.u('H').ap).toBe(1);
    expect(t.no(x, 'B')).toBeNull();
  });
  it('hire.longbowman (15579): 1d8 + 1 at up to 18", and no Reload', () => {
    const row = (n: number): string[] => [`H${'.'.repeat(n - 1)}B....`];
    const t = table({ rows: row(18), who: { H: { hire: 'hire.longbowman' }, B: foe() } }).start('H').dice([8, 5, 'Longbow']).act(nat('hire.longbowman'), 'B');
    expect(t.u('B').hp).toBe(14);
    expect(t.no(nat('hire.longbowman'), 'B')).toBeNull();
    expect(table({ rows: row(19), who: { H: { hire: 'hire.longbowman' }, B: foe() } }).start('H').no(nat('hire.longbowman'), 'B')).not.toBeNull();
  });
  it('hire.alchemist (15580): Bomb: one roll of 1d6 fire damage for everybody within 2" of the point, allies too, and 8" away at most', () => {
    const t = table({ rows: ['H....A.B.D', '..........'], who: { H: { hire: 'hire.alchemist' }, A: man(), B: foe(), D: foe() } }).start('H'), b = 'ability:hire.alchemist#act.bomb';
    expect(t.no(b, { at: [9, 1] })).not.toBeNull();
    t.dice([6, 4, 'Alchemist']).act(b, { at: [6, 0] });
    expect(['A', 'B', 'D', 'H'].map((x) => t.u(x).hp)).toEqual([16, 16, 20, 6]);
    expect(t.u('H').ap).toBe(0);
    expect(t.left).toBe(0);
  });
  it('hire.apprentice (15581): Arcane Dart: 2d4 arcane damage within 12" for 2 AP, without a Casting Check, and without a Critical Cast', () => {
    const d = 'ability:hire.apprentice#act.dart', t = table({ rows: ['H...........B.'], who: { H: { hire: 'hire.apprentice' }, B: foe() } }).start('H').dice([4, 2, 'Apprentice'], [4, 3, 'Apprentice']).act(d, 'B');
    expect(t.u('B').hp).toBe(15);
    expect(t.evs('check')).toEqual([]);
    expect(t.u('H').ap).toBe(0);
    expect(table({ rows: ['H............B'], who: { H: { hire: 'hire.apprentice' }, B: foe() } }).start('H').no(d, 'B')).not.toBeNull();
  });
  it('hire.apprentice (15581): it is a Tier 0 Arcane Spell: what answers, wards off, or forbids one does so', () => {
    const d = 'ability:hire.apprentice#act.dart', go = (b: string[], h1: string[] = []): Table => table({ rows: ['H...B...'], who: { H: { hire: 'hire.apprentice', rules: h1 }, B: foe({ rules: b }) } }).start('H');
    const ward = rule('Ward', { mods: [{ q: 'reduce', v: 3, if: "atk.spell && atk.tier == 0 && atk.trad == 'arcane'" }] });
    expect(go([ward]).dice([4, 2], [4, 3]).act(d, 'B').u('B').hp).toBe(18);
    const counter = rule('Counter', { reacts: [{ id: 'counter', on: 'cast', cost: { ap: 1 }, if: "trig.trad == 'arcane'", protects: 'none', effect: { k: 'cancel' }, do: [] }] } as RuleSpec);
    const t = go([counter]).say('counter').dice().act(d, 'B');
    expect(t.u('B').hp).toBe(20);
    expect(t.u('H').ap).toBe(0);
    expect(go([], [rule('Null', { mods: [{ q: 'noPower', v: 'arcane' }] })]).no(d, 'B')).not.toBeNull();
    const heard = rule('Heard', { on: [{ at: 'castDeclared', who: 'enemy', do: [{ op: 'damage', to: 'it', roll: '1', type: 'fire' }] }] });
    expect(go([heard]).dice([4, 2], [4, 3]).act(d, 'B').u('H').hp).toBe(5);
  });
  it('hire.acolyte (15582): Heal: a Hero within 6" regains 1d6 + 2 HP for 2 AP, and nobody else does', () => {
    const t = table({ rows: ['H.....A...', 'G.........', '.......C..'], who: { H: { hire: 'hire.acolyte' }, A: man({ hp: 10 }), G: { hire: 'hire.guard', hp: 2 }, C: man({ hp: 4 }) } }).start('H'), k = 'ability:hire.acolyte#act.heal';
    expect(t.no(k, 'G')).not.toBeNull();
    expect(t.no(k, 'C')).not.toBeNull();
    t.dice([6, 4, 'Acolyte']).act(k, 'A');
    expect([t.u('A').hp, t.u('H').ap]).toEqual([16, 0]);
    expect(hit(['HB......'], 'hire.acolyte', [[4, 3, 'Quarterstaff']])).toBe(3);
  });
  it('hire.priest (15584): Heal: a Hero within 8" regains 2d6 + 2 HP', () => {
    const t = table({ rows: ['H.......A.', '.........C'], who: { H: { hire: 'hire.priest' }, A: man({ hp: 5 }), C: man({ hp: 4 }) } }).start('H'), k = 'ability:hire.priest#act.heal';
    expect(t.no(k, 'C')).not.toBeNull();
    t.dice([6, 4, 'Priest'], [6, 3, 'Priest']).act(k, 'A');
    expect(t.u('A').hp).toBe(14);
    expect(hit(['HB......'], 'hire.priest', [[6, 3, 'Quarterstaff']])).toBe(3);
  });
  it('hire.mauler (15583): the War Maul does 1d10 + 2, and nothing else is added', () => {
    expect(hit(['HB......'], 'hire.mauler', [[10, 6, 'War Maul']])).toBe(8);
  });
});

describe('Animal Companions in battle', () => {
  const beasts = (): string[] => db.companions.all.map((x) => x.id);
  it('rule.11-2-6 (15602): all have the Beast tag, act in the Party Phase, and take no Interact action', () => {
    for (const e of beasts()) {
      const lever = rule('lever', { acts: [{ id: 'pull', name: 'Pull', cost: { ap: 1 }, harmful: false, do: [] }] });
      const t = table({ rows: ['.HA.....'], who: { H: { hire: e }, A: man({ cond: { sleeping: true } }) } }).run((g) => { addObj(g, { at: 0, kind: 'lever', key: 'lever', name: 'Lever', rule: lever }); addObj(g, { at: 24, kind: 'relic', name: 'Relic', key: 'map', carry: true }); }).start('H');
      expect(t.u('H').tags).toContain('beast');
      const use = (k: string): string => { const o = t.s.objs.find((x) => x.key === k)!; return `interact:${o.id}:${o.acts![0]}`; };
      expect([e, t.no(use('lever'))]).toEqual([e, expect.stringMatching(/prevents/)]);
      expect(t.no(use('map'))).not.toBeNull();
      expect(t.no('wake', 'A')).toMatch(/prevents/);
    }
  });
  it('rule.11-2-6 (15611): at 0 HP it leaves play at once, without a Wound or an Injury', () => {
    const t = table({ rows: ['BH......'], who: { H: { hire: 'pet.hawk' }, B: foe({ plain: [9, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }) } }).start('B').dice([10, 4, 'Longsword']).act('attack:0', 'H');
    expect(t.u('H')).toMatchObject({ hp: 0, at: 'gone', wounds: 0 });
    expect(t.left).toBe(0);
  });
  it('pet.pack-mule (15623): picks up one relic with Burden Bearer, and controls, opens, and pulls nothing', () => {
    const w = 24, t = table({ rows: ['.HA.....', '........', 'ddd.....'], who: { H: { hire: 'pet.pack-mule', ap: 6 }, A: man() } }).set((s) => { s.global.push({ r: 'core.bearer', id: s.nextId++, own: -1 }); }).run((g) => { addObj(g, { kind: 'relic', name: 'Relic', key: 'map', carry: true, at: w }); addObj(g, { kind: 'relic', name: 'Orb', key: 'orb', carry: true, at: w + 1 }); addObj(g, { at: w + 2, kind: 'chest', key: 'chest', name: 'Chest', rolls: { n: 1 } }); }).start('H');
    const b = 'ability:pet.pack-mule#act.bear', o = (k: string) => ({ o: [t.s.objs.find((x) => x.key === k)!.id] });
    expect(t.no(b, o('chest'))).not.toBeNull();
    t.act(b, o('map'));
    expect(t.u('H').carry.length).toBe(1);
    expect(t.u('H').ap).toBe(5);
    expect(t.no(b, o('orb'))).not.toBeNull();
    t.act('ability:core.bearer#act.give', 'A');
    expect(t.u('A').carry.length).toBe(1);
    expect(t.no('hide')).toMatch(/prevents/);
    expect(hit(['HB......'], 'pet.pack-mule', [[4, 3, 'Hooves']])).toBe(3);
  });
  it('pet.pack-mule (15623): Difficult Terrain costs nothing more while it carries an objective, and does otherwise', () => {
    const go = (load: boolean): Table => { const t = table({ rows: ['Hdddddd..'], who: { H: { hire: 'pet.pack-mule' } } }); if (load) t.run((g) => { addObj(g, { kind: 'relic', name: 'Relic', key: 'map', carry: true, at: 24 }); }).start('H').act('ability:pet.pack-mule#act.bear', { o: [0] }); else t.start('H'); return t; };
    expect(() => go(false).move(6, 0)).toThrow(/No legal/);
    expect(go(true).move(6, 0).u('H').sq).toBe(6);
  });
  const pack = (e: string, w: string, die: number, n: number): void => {
    // Alone: one die. With an ally beside the target: two, and the higher counts.
    expect(hit(['HB......'], e, [[die, 3, w]])).toBe(3 + n);
    expect(hit(['HBA.....'], e, [[die, 3, w], [die, 5, w]], { A: man() })).toBe(5 + n);
    // Not for somebody 2" away, for the Knocked Out, nor for another enemy.
    expect(hit(['HB.A....'], e, [[die, 3, w]], { A: man() })).toBe(3 + n);
    expect(hit(['HBA.....'], e, [[die, 3, w]], { A: man({ hp: 0, cond: { knockedOut: true } }) })).toBe(3 + n);
    expect(hit(['HBA.....'], e, [[die, 3, w]], { A: foe() })).toBe(3 + n);
  };
  it('pet.war-hound (15624): Pack Hunter with an ally beside the target', () => pack('pet.war-hound', 'Bite', 6, 1));
  it('pet.war-hound (15624): Scout: a free Move of up to 3" before Round 1, once', () => {
    const t = camp([9, 9], [h('a', 'pet.war-hound')]).dice(...road).go('h1', 'h2').say('h1', 'greenmark'), b = battleOf(t.c), was = SETUP.build;
    let s: State;
    try { SETUP.build = (x) => { x.units.forEach((u, i) => stand(x, u, i * 2 + 48)); }; s = newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(['']) }).state; } finally { SETUP.build = was; }
    // Round 0: Initiative has not been rolled. It asks once, for up to 3", and no AP are spent.
    expect(s.round).toBe(0);
    expect(s.ask).toMatchObject({ u: 2, side: 0, title: 'War Hound: move up to 3"', options: [{ id: 'no', label: 'Stay' }], ctx: { mode: 'walk', max: 6 } });
    const at = s.units[2].sq, go = (n: number) => step(s, { n: s.ask!.n, act: { k: 'move', mode: 'walk', path: Array.from({ length: n }, (_, i) => [at + (i + 1) * 24, 'w'] as [number, 'w']) } }).state;
    expect(() => go(4)).toThrow();
    const x = go(3);
    expect(x.units[2].sq).toBe(at + 72);
    expect(x.ask?.ent).not.toBe('pet.war-hound');
    expect(x.units[2].acted).toBe(false);
  });
  it('pet.hawk (15625): flies 10", and has Advantage on Spot against somebody Hidden within 8"', () => {
    const spot = (n: number): Table => table({ rows: [`H${'.'.repeat(n - 2)}iB....`], who: { H: { hire: 'pet.hawk' }, B: foe({ hidden: true }) } }).start('H');
    const a = spot(8).dice([20, 3], [20, 15]).act('spot', 'B');
    expect([a.left, a.u('B').cond.length]).toEqual([0, 0]);
    expect(spot(9).dice([20, 3]).act('spot', 'B').left).toBe(0);
    const f = table({ rows: ['Hoooooo..'], who: { H: { hire: 'pet.hawk' } } }).start('H');
    expect(f.s.units[0].sz).toBe(0);
    expect(flies(f)).toBe(20);
    expect(hit(['HB......'], 'pet.hawk', [[4, 2, 'Talons']])).toBe(3);
  });
  const flies = (t: Table): number => speedOf(t.s, t.u('H'), 'fly');
  const run = (e: string, rows: string[], to: [number, number], dice: Roll[], via: [number, number][] = [], b: Partial<Who> = {}): Table => { const t = table({ rows, who: { H: { hire: e, ap: 4 }, B: foe(b) } }).start('H').move(to[0], to[1], ...via).dice(...dice).act(nat(e), 'B'); expect(t.left).toBe(0); return t; };
  it('pet.wild-boar (15626): Charge: 3 more after 4" in a straight line, and not after 3" or round a corner', () => {
    expect(run('pet.wild-boar', ['H....B..'], [4, 0], [[8, 5, 'Tusks']]).u('B').hp).toBe(11);
    expect(run('pet.wild-boar', ['H...B...'], [3, 0], [[8, 5, 'Tusks']]).u('B').hp).toBe(14);
    expect(run('pet.wild-boar', ['H.......', '........', '...B....'], [2, 2], [[8, 5, 'Tusks']], [[2, 0]]).u('B').hp).toBe(14);
    expect(hit(['HB......'], 'pet.wild-boar', [[8, 5, 'Tusks']])).toBe(6);
  });
  const shove = (e: string, op: 'push' | 'pull', d: number): number => { const id = rule('shove', { acts: [{ id: 'go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'any', range: 6 }], do: [{ op, to: 't0', d }] }] }), t = table({ rows: ['A..H........'], who: { A: foe({ rules: [id] }), H: { hire: e } } }).start('A').act(`ability:${id}#act.go`, 'H'); return Math.abs(t.u('H').sq - 3); };
  it('pet.wild-boar (15626): Stubborn: a Push of 1" does nothing, one of 2" moves it 2", and a Pull is no Push', () => {
    expect([shove('pet.wild-boar', 'push', 1), shove('pet.wild-boar', 'push', 2), shove('pet.wild-boar', 'pull', 1)]).toEqual([0, 2, 1]);
  });
  it('pet.wolverine (15629): Stubborn, and Savage Grip: 2 more against a Prone target', () => {
    expect([shove('pet.wolverine', 'push', 1), shove('pet.wolverine', 'push', 2)]).toEqual([0, 2]);
    expect(hit(['HB......'], 'pet.wolverine', [[6, 3, 'Claws']])).toBe(5);
    const t = table({ rows: ['HB......'], who: { H: { hire: 'pet.wolverine' }, B: foe({ cond: { prone: true } }) } }).start('H').free().act(nat('pet.wolverine'), 'B'), r = t.evs('damage')[0] as unknown as { n: number }, d = t.evs('damage.roll').concat(t.evs('attack.roll'))[0] as unknown as { flat?: { n: number }[]; total: number };
    expect(r.n).toBeGreaterThan(0);
    expect((d.flat ?? []).reduce((n, x) => n + x.n, 0)).toBe(4);
  });
  it('pet.venomous-snake (15627): Venom poisons only when the bite does damage', () => {
    const go = (b: Partial<Who>): Table => table({ rows: ['HB......'], who: { H: { hire: 'pet.venomous-snake' }, B: foe(b) } }).start('H').dice([4, 2, 'Bite']).act(nat('pet.venomous-snake'), 'B');
    const t = go({});
    expect(t.u('B').hp).toBe(17);
    expect(t.u('B').cond).toMatchObject([{ c: 'poisoned', d: 4 }]);
    expect(go({ av: 5 }).u('B').cond).toEqual([]);
  });
  it('pet.venomous-snake (15627): Slither, and Low Profile against ranged attacks from more than 6"', () => {
    expect(table({ rows: ['Hdddddd..'], who: { H: { hire: 'pet.venomous-snake' } } }).start('H').move(6, 0).u('H').sq).toBe(6);
    const shoot = (n: number, e: string): number => { const t = table({ rows: [`H${'.'.repeat(n - 1)}B......`], who: { H: { hire: 'pet.venomous-snake' }, B: { hire: e, side: 1 } } }).start('B').free().act(nat(e), 'H'); return (t.evs('attack.roll').concat(t.evs('damage.roll'))[0] as unknown as { dis: string[] }).dis.length; };
    expect([shoot(6, 'hire.longbowman'), shoot(7, 'hire.longbowman')]).toEqual([0, 1]);
  });
  const down = (t: Table): boolean => t.u('B').cond.some((c) => c.c === 'prone');
  it('pet.dire-wolf (15628): Pack Hunter, and Knockdown: a STR Check or Prone when the bite does damage', () => {
    const go = (b: Partial<Who>, ...d: Roll[]): Table => { const t = table({ rows: ['HB......'], who: { H: { hire: 'pet.dire-wolf' }, B: foe(b) } }).start('H').dice([8, 4, 'Bite'], ...d).act(nat('pet.dire-wolf'), 'B'); expect(t.left).toBe(0); return t; };
    expect(down(go({}, [20, 11]))).toBe(true);
    expect(down(go({}, [20, 12]))).toBe(false);
    expect(down(go({ av: 9 }))).toBe(false);
    const t = table({ rows: ['HBA.....'], who: { H: { hire: 'pet.dire-wolf' }, B: foe(), A: man() } }).start('H').dice([8, 4], [8, 6], [20, 15]).act(nat('pet.dire-wolf'), 'B');
    expect(t.u('B').hp).toBe(13);
  });
  it('pet.lynx (15630): Pounce after 4" of any movement, also when the claws do no damage', () => {
    expect(down(run('pet.lynx', ['H....B..'], [4, 0], [[8, 5, 'Claws'], [20, 5]]))).toBe(true);
    expect(down(run('pet.lynx', ['H.......', '........', '...B....'], [2, 2], [[8, 5, 'Claws'], [20, 5]], [[2, 0]]))).toBe(true);
    expect(down(run('pet.lynx', ['H....B..'], [4, 0], [[8, 5, 'Claws'], [20, 5]], [], { av: 9 }))).toBe(true);
    expect(down(run('pet.lynx', ['H...B...'], [3, 0], [[8, 5, 'Claws']]))).toBe(false);
  });
  it('pet.leopard (15631): Ambush Predator against somebody who was out of LOS as its activation began, and Pounce', () => {
    // Behind the wall at the start: a third d6, of which the lowest is ignored (533), and the Pounce. 3 + 4 + 1.
    const t = table({ rows: ['H..#....', '...#....', '...#....', '....B...'], who: { H: { hire: 'pet.leopard' }, B: foe() } }).start('H').move(3, 3, [2, 2]);
    t.dice([6, 2], [6, 3], [6, 4], [20, 5]);
    const was = t.u('B').hp;
    t.act(nat('pet.leopard'), 'B');
    expect([was - t.u('B').hp, down(t), t.left]).toEqual([8, true, 0]);
    // In sight from the start: one roll.
    expect(hit(['HB......'], 'pet.leopard', [[6, 2], [6, 3]])).toBe(6);
  });
  it('pet.bear (15632): Durable: 1 HP instead of 0, the first time in the adventure only', () => {
    const t = table({ rows: ['BH......'], who: { H: { hire: 'pet.bear', hp: 5 }, B: foe({ plain: [9, 0, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }) } }).start('B').free();
    t.dice([10, 4, 'Longsword']).act('attack:0', 'H');
    expect(t.u('H')).toMatchObject({ hp: 1, at: 'in' });
    t.free().act('attack:0', 'H');
    expect(t.u('H')).toMatchObject({ hp: 0, at: 'gone' });
    expect(hit(['HB......'], 'pet.bear', [[6, 2, 'Maul'], [6, 3, 'Maul']])).toBe(7);
  });
  it('pet.lion (15633): Charge adds 3 after 4" in a straight line, and then a hit with damage asks for a STR Check', () => {
    const t = run('pet.lion', ['H....B..'], [4, 0], [[6, 2], [6, 3], [20, 5]]);
    expect([t.u('B').hp, down(t)]).toEqual([11, true]);
    const u = run('pet.lion', ['H.......', '........', '...B....'], [2, 2], [[6, 2], [6, 3]], [[2, 0]]);
    expect([u.u('B').hp, down(u)]).toEqual([14, false]);
    expect(down(run('pet.lion', ['H....B..'], [4, 0], [[6, 2], [6, 3]], [], { av: 19 }))).toBe(false);
  });
});

describe('who commands a companion (15637)', () => {
  const id = 'rule.11-2-6.companion-control-and-replacement';
  const field = (spi: number[], e = 'pet.wild-boar'): Table => { const t = table({ rows: ['ACD.....', 'H.......'], who: { A: man({ plain: [0, 0, 0, spi[0]] }), C: man({ plain: [0, 0, 0, spi[1]] }), D: man({ plain: [0, 0, 0, spi[2]] }), H: { hire: e } } }); return t.set((s) => { (s.units[t.id('H')].x ??= {}).own = t.id('A'); }); };
  const kill = (t: Table, who: string, how = 'dead'): Table => t.run((g) => { g.push('gone', { u: t.id(who), how }); });
  it(`${id} (15639): when the controller dies, the only other Hero with enough SPI takes over, and with several the party chooses`, () => {
    expect(kill(field([9, 4, 5]), 'A').u('H')).toMatchObject({ at: 'in', x: { own: 2 } });
    const t = kill(field([9, 5, 5]).say('D'), 'A');
    expect(t.asked.some((q) => /Who commands/.test(q.title))).toBe(true);
    expect(t.u('H').x!.own).toBe(t.id('D'));
  });
  it(`${id} (15639): without a legal controller it leaves the battlefield alive, and is not slain`, () => {
    const t = kill(field([9, 4, 4]), 'A');
    expect(t.u('H')).toMatchObject({ at: 'gone', hp: 13 });
  });
  it(`${id} (15639): a Hero who is taken from play counts as well, a Knocked Out one stays in command, and the death of another changes nothing`, () => {
    expect(kill(field([9, 4, 5]), 'A', 'gone').u('H').x!.own).toBe(2);
    expect(kill(field([9, 9, 9]), 'C').u('H').x!.own).toBe(0);
    const t = field([9, 9, 9]).run((g) => { g.push('lose', { u: 0, n: 99, sid: -1, why: 'test', ent: 'rule.5-8' }); });
    expect(t.u('A').hp).toBe(0);
    expect(t.u('H').x!.own).toBe(0);
  });
  it(`${id} (15637): a Specialist Hireling is not reassigned and stays`, () => {
    expect(kill(field([9, 1, 1], 'hire.priest'), 'A').u('H')).toMatchObject({ at: 'in' });
  });
});
