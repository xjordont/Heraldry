// Rogue and Assassin (2820 to 2890). Expected numbers were worked out from the text. A plain Hero has 20 HP.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import * as legal from '../../src/engine/legal.ts';
import { answered, asks, check, choose, draft, dueRolls, finish, roll, sheet, talentNo, type Built, type Draft } from '../../src/setup/create.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';

let db: Awaited<ReturnType<typeof ready>>;
const ID = 'fx.test-class-2.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const kit = (name: string, ...ops: Op[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, harmful: false, target: [{ t: 'unit', who: 'any', range: 24 }], do: ops }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
beforeAll(async () => { db = await ready('class-2'); });

type Ab = [number, number, number, number];
/** A bare Hero with a Longsword (1d10 + STR), and the Class Talents given. STR 3, DEX 2. */
const pc = (talents: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [3, 2, 0, 0]): Who => ({ plain: ab, ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), talents, ...x.rec } });
const foe = (x: Partial<Who> = {}, items: string[] = []): Who => pc([], { side: 1, hp: 60, luck: 0, ...x }, items, [0, 0, 0, 0]);
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x });
const lost = (t: Table, who: string): number => 60 - t.u(who).hp;
/** The damage that one attack did to them. */
const hit = (t: Table, who: string, die: number): number => { const was = t.u(who).hp; t.free().dice([10, die], [10, die]).act('attack:0', who); return was - t.u(who).hp; };
const cond = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];

/* ------------------------------------------------------------- classes and packages */

type Picks = Record<string, string | string[]>;
function fill(d: Draft, set: Picks): Draft {
  for (let n = 0; n < 40; n++) {
    for (const x of dueRolls(d)) d = roll(db, d, x, () => 0);
    const q = asks(db, d).find((x) => !answered(x) && !x.wait);
    if (!q) break;
    d = choose(db, d, q.id, set[q.id] ?? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id));
  }
  return d;
}
const build = (cls: string, pkg: string, set: Picks = {}): Built => finish(db, fill(draft('h', 'Quillon'), { anc: 'anc.halfling', bg: pkg === 'pkg.assassin.b' ? 'bg.scout' : 'bg.soldier', cls, pkg, ...set }));
/** Item entries with their numbers, without what the Soldier brings (a Spear). The Scout serves where DEX 3 is needed. */
const gear = (b: Built): Record<string, number> => Object.fromEntries(b.hero.items.filter((i) => i.e !== 'wpn.spear').map((i) => [i.e, i.q]));

describe('the classes and their packages', () => {
  it('cls.rogue (2820): STR 0, DEX +2, INT +1, SPI 0, +3 HP and +2 each Level, and no casting or NRG', () => {
    const b = build('cls.rogue', 'pkg.rogue.a'), h = b.hero, k = db.classes.get('cls.rogue');
    // Halfling (-1, +1, 0, +1; 6 HP) and Soldier (+1 STR).
    expect([h.ab, h.hpMax]).toEqual([[0, 3, 1, 1], 9]);
    expect([k.archetype, k.hpLevel, k.cast ?? null, sheet(db, { ...h, lvl: 5 }).nrg]).toEqual(['Martial', 2, null, 0]);
    expect(check(db, { ...h, lvl: 2, hpMax: 11 }, {}).filter((f) => f.code === 'hp')).toEqual([]);
    expect(check(db, { ...h, lvl: 2, hpMax: 10 }, {}).filter((f) => f.code === 'hp')).toHaveLength(1);
    const t = table({ rows: ['A.B'], who: { A: { plain: [0, 0, 0, 0], rec: h }, B: foe() } });
    expect([t.u('A').nrgMax, t.u('A').hp]).toEqual([0, 9]);
  });
  it('cls.assassin (2857): STR -1, DEX +1, INT +1, SPI 0, +3 HP and +2 each Level, and no casting or NRG', () => {
    const b = build('cls.assassin', 'pkg.assassin.a'), h = b.hero, k = db.classes.get('cls.assassin');
    expect([h.ab, h.hpMax]).toEqual([[-1, 2, 1, 1], 9]);
    expect([k.archetype, k.hpLevel, k.cast ?? null, sheet(db, { ...h, lvl: 5 }).nrg]).toEqual(['Martial', 2, null, 0]);
    expect(check(db, { ...h, lvl: 3, hpMax: 13 }, {}).filter((f) => f.code === 'hp')).toEqual([]);
  });
  it('pkg.rogue.a (2831): Rapier, 2 Daggers, Leather Coat, Lockpicks, Smokestick', () => {
    expect(gear(build('cls.rogue', 'pkg.rogue.a'))).toEqual({ 'wpn.rapier': 1, 'wpn.dagger': 2, 'arm.leather-coat': 1, 'gear.lockpicks': 1, 'pot.t1.smokestick': 1 });
  });
  it('pkg.rogue.b (2832): Shortbow, Dagger, Leather Coat, Lockpicks, Caltrops, Bandages, Rope', () => {
    const g = gear(build('cls.rogue', 'pkg.rogue.b'));
    expect(Object.keys(g).sort()).toEqual(['arm.leather-coat', 'gear.bandages', 'gear.caltrops', 'gear.lockpicks', 'gear.rope', 'wpn.dagger', 'wpn.shortbow']);
    expect([g['wpn.dagger'], g['wpn.shortbow']]).toEqual([1, 1]);
  });
  it('pkg.rogue.c (2833): Dagger, Leather Coat, Lockpicks, Crowbar, Rope, Smokestick, Caltrops, and 6c', () => {
    const c = build('cls.rogue', 'pkg.rogue.c');
    expect(Object.keys(gear(c)).sort()).toEqual(['arm.leather-coat', 'gear.caltrops', 'gear.crowbar', 'gear.lockpicks', 'gear.rope', 'pot.t1.smokestick', 'wpn.dagger']);
    expect(c.coins - build('cls.rogue', 'pkg.rogue.a').coins).toBe(6);
  });
  it('pkg.assassin.a (2868): Shortbow, Dagger, Leather Coat, Basic Venom, Smokestick', () => {
    expect(gear(build('cls.assassin', 'pkg.assassin.a'))).toEqual({ 'wpn.shortbow': 1, 'wpn.dagger': 1, 'arm.leather-coat': 1, 'psn.t1.basic-venom': 1, 'pot.t1.smokestick': 1 });
  });
  it('pkg.assassin.b (2869): Rapier, Dagger, Leather Coat, Basic Venom, Smokestick, Caltrops, Bandages', () => {
    const b = build('cls.assassin', 'pkg.assassin.b'), g = gear(b);
    for (const e of ['wpn.rapier', 'wpn.dagger', 'arm.leather-coat', 'psn.t1.basic-venom', 'pot.t1.smokestick', 'gear.caltrops', 'gear.bandages']) expect([e, (g[e] ?? 0) >= 1]).toEqual([e, true]);
  });
  it('pkg.assassin.c (2870): Dagger, Gambeson, Basic Venom, Lockpicks, Grappling Hook, Smokestick, Bandages, and 5c', () => {
    const c = build('cls.assassin', 'pkg.assassin.c');
    expect(Object.keys(gear(c)).sort()).toEqual(['arm.gambeson', 'gear.bandages', 'gear.grappling-hook', 'gear.lockpicks', 'pot.t1.smokestick', 'psn.t1.basic-venom', 'wpn.dagger']);
    expect(c.coins - build('cls.assassin', 'pkg.assassin.a').coins).toBe(5);
  });
});

/* ------------------------------------------------------------------- Rogue */

describe('Backstab', () => {
  const B = 'tal.rogue.backstab';
  it('tal.rogue.backstab (2837): DEX more damage on the first melee attack against a Weakened enemy in each activation, and on no other', () => {
    const t = put(['AB'], { A: pc([B]), B: foe({ cond: { weakened: true } }) }).start('A');
    // 5 + 3 + 2, then 5 + 3.
    expect([hit(t, 'B', 5), hit(t, 'B', 5)]).toEqual([10, 8]);
    t.end().round().start('A');
    expect(hit(t, 'B', 5)).toBe(10);
  });
  it('tal.rogue.backstab (2837): the first attack against such an enemy, not the first attack of all (R-68)', () => {
    const t = put(['BAC'], { A: pc([B]), B: foe(), C: foe({ cond: { weakened: true } }) }).start('A');
    expect([hit(t, 'B', 5), hit(t, 'C', 5), hit(t, 'C', 5)]).toEqual([8, 10, 8]);
  });
  it('tal.rogue.backstab (2837): a miss uses it up', () => {
    const t = put(['AB'], { A: pc([B]), B: foe({ cond: { weakened: true }, av: 30 }) }).start('A');
    expect(hit(t, 'B', 2)).toBe(0);
    t.set((s) => { s.units[t.id('B')].av = 0; });
    expect(hit(t, 'B', 5)).toBe(8);
  });
  it('tal.rogue.backstab (2837): an enemy Engaged by an ally, or without LOS to you, or Prone, and no other', () => {
    expect(hit(put(['AB'], { A: pc([B]), B: foe() }).start('A'), 'B', 5)).toBe(8);
    expect(hit(put(['AB', '.C'], { A: pc([B]), B: foe(), C: pc() }).start('A'), 'B', 5)).toBe(10);
    const blind = rule('nosight', { mods: [{ q: 'sight', v: 0 }] });
    expect(hit(put(['AB'], { A: pc([B]), B: foe({ rules: [blind] }) }).start('A'), 'B', 5)).toBe(10);
    const prone = put(['AB'], { A: pc([B]), B: foe({ cond: { prone: true } }) }).start('A').dice([10, 5], [10, 2]);
    prone.act('attack:0', 'B');
    expect(lost(prone, 'B')).toBe(10);
  });
  it('tal.rogue.backstab (2837): not a ranged attack, and not an attack outside your activation', () => {
    const bow = put(['A..B'], { A: pc([B], {}, ['wpn.shortbow']), B: foe({ cond: { weakened: true } }) }).start('A').dice([6, 4]);
    bow.act('attack:0', 'B');
    // 1d6 + DEX alone.
    expect(lost(bow, 'B')).toBe(6);
    const t = put(['AB'], { A: pc([B]), B: foe({ cond: { weakened: true } }) }).start('B').dice([10, 5]);
    t.run((g) => { g.push('attack', { u: t.id('A'), w: 0, how: 'melee', t: [t.id('B')], granted: 1 }); });
    expect(lost(t, 'B')).toBe(8);
  });
});

describe('Quick Step and Fade from Sight', () => {
  const WALL = ['A.#.........B', '..#', '..#', '..#', '..#'];
  const Q = 'tal.rogue.quick-step', F = 'tal.rogue.fade-from-sight';
  it('tal.rogue.quick-step (2838): the Shift action goes 4" in place of 1"', () => {
    const t = put(['A', '.......B'], { A: pc([Q]), B: foe() }).start('A');
    t.shift(4, 0);
    expect([xy(t, 'A'), t.u('A').ap]).toEqual([[4, 0], 8]);
    const five = put(['A', '.......B'], { A: pc([Q]), B: foe() }).start('A');
    expect(() => five.shift(5, 0)).toThrow();
    const plain = put(['A', '.......B'], { A: pc(), B: foe() }).start('A');
    expect(() => plain.shift(2, 0)).toThrow();
  });
  it('tal.rogue.quick-step (2838): after you Hide, you may Shift 4"', () => {
    const t = put(['A.#.........B'], { A: pc([Q]), B: foe() }).start('A');
    t.stop = true;
    t.act('hide');
    // 4" is 8 half inches: the free Shift is offered.
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 8 });
    t.shift(4, 0);
    expect([xy(t, 'A'), cond(t, 'A', 'hidden'), t.u('A').ap]).toEqual([[4, 0], false, 8]);
    const no = put(['A.#.........B'], { A: pc(), B: foe() }).start('A');
    no.stop = true;
    expect(no.act('hide').ask?.ctx?.mode).toBeUndefined();
  });
  it('tal.rogue.fade-from-sight (2845): Hide without AP after a Move, a Shift, or an Interact, once in each activation', () => {
    const t = put(WALL, { A: pc([F]), B: foe() }).start('A').say('yes', 'Fade');
    t.shift(0, 1);
    expect([cond(t, 'A', 'hidden'), t.u('A').ap]).toEqual([true, 8]);
    // A second time in the same activation: not offered.
    t.set((s) => { s.units[t.id('A')].cond = []; });
    t.say('yes', 'Fade').shift(0, 0);
    expect([cond(t, 'A', 'hidden'), t.u('A').ap]).toEqual([false, 7]);
    t.end().round().start('A').say('yes', 'Fade').move(0, 3);
    expect(cond(t, 'A', 'hidden')).toBe(true);
  });
  it('tal.rogue.fade-from-sight (2845): Bandages are an Interact, and the free Hide lets Quick Step answer (R-71)', () => {
    const t = put(['AC#.........B', '..#', '..#', '..#', '..#'], { A: pc([F], {}, ['gear.bandages']), B: foe(), C: pc([], { cond: { bleeding: true } }) }).start('A').say('yes', 'Fade').act('item:0', 'C');
    expect(cond(t, 'A', 'hidden')).toBe(true);
    const q = put(WALL, { A: pc([F, 'tal.rogue.quick-step']), B: foe() }).start('A');
    q.stop = true;
    q.shift(1, 0).answer(q.ask!.options.find((o) => o.id !== 'no')!.id);
    expect([cond(q, 'A', 'hidden'), q.ask?.ctx]).toMatchObject([true, { mode: 'shift', max: 8 }]);
  });
  it('tal.rogue.fade-from-sight (2845): declining keeps the use, and no offer where you cannot Hide', () => {
    const t = put(WALL, { A: pc([F]), B: foe() }).start('A').shift(0, 1);
    expect(cond(t, 'A', 'hidden')).toBe(false);
    t.say('yes', 'Fade').shift(0, 0);
    expect(cond(t, 'A', 'hidden')).toBe(true);
    const seen = put(['A...........B'], { A: pc([F]), B: foe() }).start('A').say('yes', 'Fade').shift(0, 1);
    expect([cond(seen, 'A', 'hidden'), seen.asked.filter((q) => /Fade/.test(q.title + q.options.map((o) => o.label).join())).length]).toEqual([false, 0]);
  });
  it('tal.rogue.fade-from-sight (2845): an attack is not one of the three actions', () => {
    const t = put(['AB#..........C'], { A: pc([F]), B: foe(), C: foe() }).start('A').say('yes', 'Fade').dice([10, 2]);
    t.act('attack:0', 'B');
    expect(t.asked.filter((q) => /Fade/.test(q.title + q.options.map((o) => o.label).join()))).toEqual([]);
  });
});

describe('Evasion', () => {
  const go2 = (say: string, ...d: [number, number][]): Table => put(['AB'], { A: pc(), B: foe({ rules: [] , rec: { talents: ['tal.rogue.evasion'] } }) }).start('A').say(say).dice([10, 4], ...d).act('attack:0', 'B');
  it('tal.rogue.evasion (2839): 1 more AP with Dodge, and a failed Check is rolled again and stands', () => {
    const t = go2('Dodge, Evasion', [20, 5], [20, 15]);
    expect([t.u('B').ap, lost(t, 'B'), t.evs('check').length]).toEqual([7, 0, 2]);
    expect(lost(go2('Dodge, Evasion', [20, 5], [20, 6]), 'B')).toBe(7);
  });
  it('tal.rogue.evasion (2839): a Dodge that succeeds is not rolled again, and the plain Dodge stays', () => {
    expect(go2('Dodge, Evasion', [20, 15]).evs('check').length).toBe(1);
    const plain = go2('react.dodge', [20, 5]);
    expect([plain.u('B').ap, plain.evs('check').length]).toEqual([8, 1]);
  });
});

describe('Pickpocket', () => {
  const P = 'tal.rogue.pickpocket', go2 = `ability:${P}#act.steal`;
  const board = (items: string[] = ['gear.rope'], x: Partial<Who> = {}, o: Partial<TableOpts> = {}, rows = ['A..B']): Table => {
    const t = put(rows, { A: pc([P]), B: foe(x, items) }, { mode: 'pvpve', apl: 3, ...o });
    t.set((s) => { s.parties[1]!.coins.push({ n: 10, why: 'loot', banked: false }, { n: 50, why: 'Treasury', banked: true }); });
    return t.start('A');
  };
  const unbanked = (t: Table, side: number): number => t.s.parties[side]!.coins.filter((c) => !c.banked).reduce((n, c) => n + c.n, 0);
  it('tal.rogue.pickpocket (2840): on a success, 2c x APL of the unbanked Coins of that side, and a Shift of 2"', () => {
    const t = board().dice([20, 10]);
    t.stop = true;
    t.act(go2, 'B').answer('no');
    // APL 3: 6c. Then the Shift is offered, 2" and not 3".
    expect([unbanked(t, 0), unbanked(t, 1), t.u('A').ap]).toEqual([6, 4, 8]);
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 4 });
  });
  it('tal.rogue.pickpocket (2840): no more Coins than the side carries, and none from the Treasury', () => {
    const t = board([], {}, { apl: 9 }).dice([20, 10]).act(go2, 'B');
    expect([unbanked(t, 0), unbanked(t, 1)]).toEqual([10, 0]);
    expect(t.s.parties[1]!.coins.filter((c) => c.banked).reduce((n, c) => n + c.n, 0)).toBe(50);
  });
  it('tal.rogue.pickpocket (2840): or one consumable item, and nothing that is not consumed', () => {
    const t = board(['wpn.dagger', 'pot.t1.smokestick', 'gear.rope']).dice([20, 10]).say('pot.t1.smokestick').act(go2, 'B');
    const q = (who: string, e: string): number => t.u(who).items.filter((i) => i.e === e).reduce((n, i) => n + i.q, 0);
    expect([q('A', 'pot.t1.smokestick'), q('B', 'pot.t1.smokestick'), q('B', 'gear.rope'), unbanked(t, 1)]).toEqual([1, 0, 1, 10]);
    expect(t.asked.flatMap((a) => a.options.map((o) => o.id)).filter((id) => /rope|dagger/.test(id))).toEqual([]);
  });
  it('tal.rogue.pickpocket (2840): a failure steals nothing and gives no Shift, and Advantage only while Hidden', () => {
    const t = board().dice([20, 2]).act(go2, 'B');
    expect([unbanked(t, 1), t.asked.filter((q) => q.ctx?.mode === 'shift').length, t.evs('check')[0].adv ?? []]).toEqual([10, 0, []]);
    const h = put(['A..B', '', '#'], { A: pc([P, 'tal.rogue.ghost'], { hidden: true }), B: foe() }, { mode: 'pvpve' }).start('A').dice([20, 2], [20, 3]).act(go2, 'B');
    expect([h.left, (h.evs('check')[0].adv as unknown[]).length > 0, cond(h, 'A', 'hidden')]).toEqual([0, true, true]);
  });
  it('tal.rogue.pickpocket (2840): an enemy who dodges it loses nothing', () => {
    const t = board(['pot.t1.smokestick']).say('react.dodge').dice([20, 15], [20, 15]).act(go2, 'B');
    expect([unbanked(t, 1), t.u('B').items[0].q, t.u('A').items.length]).toEqual([10, 1, 1]);
  });
  it('tal.rogue.pickpocket (2840): once per round, within 3" and LOS, and a Monster is a legal target', () => {
    const t = board().dice([20, 2]).act(go2, 'B');
    expect(t.no(go2, 'B')).toBeTruthy();
    t.end().round().start('A');
    expect(t.no(go2, 'B')).toBeNull();
    expect(board([], {}, {}, ['A...B']).no(go2, 'B')).toBeTruthy();
    expect(board([], {}, {}, ['A#B']).no(go2, 'B')).toBeTruthy();
    // RC532 2903: "Choose one visible enemy within 3" and your LOS ... Monsters carry nothing to steal. ... You may then Shift 2", whatever your target."
    expect(put(['AB'], { A: pc([P]), B: { m: 'mon.goblin' } }).start('A').no(go2, 'B')).toBeNull();
  });
});

describe('Throw Sand', () => {
  const S = 'tal.rogue.throw-sand', go2 = `ability:${S}#act.throw`;
  it('tal.rogue.throw-sand (2844): a DEX Check, and the combatant becomes Blinded', () => {
    const t = put(['A.B'], { A: pc([S]), B: foe() }).start('A').dice([20, 10]).act(go2, 'B');
    expect([cond(t, 'B', 'blinded'), t.u('A').ap, t.evs('check')[0].ab]).toEqual([true, 8, 'DEX']);
    const fail = put(['A.B'], { A: pc([S]), B: foe() }).start('A').dice([20, 9]).act(go2, 'B');
    expect(cond(fail, 'B', 'blinded')).toBe(false);
  });
  it('tal.rogue.throw-sand (2844): within 2" and LOS, once per round, any combatant', () => {
    expect(put(['A..B'], { A: pc([S]), B: foe() }).start('A').no(go2, 'B')).toBeTruthy();
    expect(put(['A#B'], { A: pc([S]), B: foe() }).start('A').no(go2, 'B')).toBeTruthy();
    const t = put(['AC', 'B'], { A: pc([S]), B: foe(), C: pc() }).start('A').dice([20, 10]);
    expect(t.no(go2, 'C')).toBeNull();
    t.act(go2, 'B');
    expect(t.no(go2, 'B')).toBeTruthy();
  });
});

describe('Opportunist', () => {
  const O = 'tal.rogue.opportunist';
  const at = (c: string, rows = ['AB', '.C']): Table => {
    const act = kit(`give-${c}`, { op: 'cond', to: 't0', c });
    return put(rows, { A: pc([], { rules: [act] }), B: foe(), C: pc([O]) }).start('A').say('Opportunist').dice([10, 2], [10, 7]).act(go(`give-${c}`), 'B');
  };
  const took = (t: Table): number => t.evs('react').filter((e) => e.name === 'Opportunist').length;
  it('tal.rogue.opportunist (2846): an attack with Advantage on an adjacent enemy who gains one of the eight conditions', () => {
    for (const c of ['blinded', 'burning', 'frightened', 'immobilized', 'poisoned', 'prone', 'slowed', 'stunned']) {
      const t = at(c);
      expect([c, took(t), t.u('C').ap]).toEqual([c, 1, 8]);
      // The higher of 2 and 7, + 3 (Burning and the like do their own damage later).
      expect([c, lost(t, 'B')]).toEqual([c, 10]);
    }
  });
  it('tal.rogue.opportunist (2846): not another condition, and not an enemy who is not adjacent', () => {
    expect([took(at('weakened')), took(at('slowed', ['AB..', '...C']))]).toEqual([0, 0]);
  });
  it('tal.rogue.opportunist (2846): once per round', () => {
    const t = put(['.B', '.C'], { B: foe(), C: pc([O]) }).say('Opportunist', 'Opportunist').dice([10, 2], [10, 7]);
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'slowed'); }).run((g) => { addCond(g, g.s.units[t.id('B')], 'poisoned'); });
    expect([lost(t, 'B'), took(t)]).toEqual([10, 1]);
  });
});

describe('Scatter Caltrops', () => {
  const S = 'tal.rogue.scatter-caltrops', go2 = `ability:${S}#act.scatter`;
  const marks = (t: Table): number => t.s.zones.filter((z) => z.name === 'Caltrops').length;
  it('tal.rogue.scatter-caltrops (2847): the first enemy to enter within 2" takes 1d6 piercing and is Slowed, and the marker goes', () => {
    const t = put(['A.........', '.....B', '.....C'], { A: pc([S]), B: foe(), C: foe() }).start('A').act(go2, { sq: [t0(1, 0)] });
    expect([marks(t), t.u('A').ap]).toEqual([1, 8]);
    t.end().start('B').dice([6, 4]).move(3, 0);
    expect([lost(t, 'B'), cond(t, 'B', 'slowed'), marks(t)]).toEqual([4, true, 0]);
    t.end().start('C').move(3, 1);
    expect([lost(t, 'C'), cond(t, 'C', 'slowed')]).toEqual([0, false]);
  });
  it('tal.rogue.scatter-caltrops (2847): an enemy who already stands within 2" springs it with a step to another space within 2"', () => {
    const t = put(['A..B...', '.......'], { A: pc([S]), B: foe() }).start('A').act(go2, { sq: [t0(1, 0)] });
    expect([lost(t, 'B'), marks(t)]).toEqual([0, 1]);
    t.end().start('B').dice([6, 4]).move(2, 1);
    expect([lost(t, 'B'), cond(t, 'B', 'slowed'), marks(t)]).toEqual([4, true, 0]);
  });
  it('tal.rogue.scatter-caltrops (2847): an enemy moved in by force, and never an ally', () => {
    const push = kit('shove', { op: 'push', to: 't0', d: 1, from: 'self' });
    const t = put(['A...C.B'], { A: pc([S], { rules: [push] }), B: foe(), C: pc() }).start('A').act(go2, { sq: [t0(1, 0)] });
    t.end().start('C').shift(3, 0);
    expect([t.u('C').hp, marks(t)]).toEqual([20, 1]);
    t.end().start('A').dice([6, 2]).act(go('shove'), 'C');
    expect(marks(t)).toBe(1);
    const e = put(['A...B.', 'C'], { A: pc([S]), B: foe(), C: pc([], { rules: [kit('pull', { op: 'pull', to: 't0', d: 1 })] }) });
    e.start('A').act(go2, { sq: [t0(1, 0)] }).end().start('C').dice([6, 2]).act(go('pull'), 'B');
    expect([lost(e, 'B'), marks(e)]).toEqual([2, 0]);
  });
  it('tal.rogue.scatter-caltrops (2847): an enemy who teleports in has entered', () => {
    const t = put(['A......B'], { A: pc([S]), B: foe() }).start('A').act(go2, { sq: [t0(1, 0)] }).end();
    t.run((g) => { g.push('place', { u: t.id('B'), sq: t0(3, 0), by: t.id('B'), k: 'teleport' }); }).free();
    expect([lost(t, 'B') > 0, cond(t, 'B', 'slowed'), marks(t)]).toEqual([true, true, 0]);
  });
  it('tal.rogue.scatter-caltrops (2847): in your space or an adjacent one, and only one marker at a time', () => {
    const t = put(['A.........B'], { A: pc([S]), B: foe() }).start('A');
    expect(t.no(go2, { sq: [t0(2, 0)] })).toBeTruthy();
    expect(t.no(go2, { sq: [t0(0, 0)] })).toBeNull();
    t.act(go2, { sq: [t0(0, 0)] }).act(go2, { sq: [t0(1, 1)] });
    expect([marks(t), t.u('A').ap]).toEqual([1, 7]);
  });
});
/** A square by column and row, on a board 24 wide. */
function t0(x: number, y: number): number { return y * 24 + x; }

describe('Ghost and Impossible Fortune', () => {
  const G = 'tal.rogue.ghost';
  const can = (rows: string[], talents = [G]): boolean => put(rows, { A: pc(talents), B: foe() }).start('A').no('hide') === null;
  it('tal.rogue.ghost (2851): within 2" of terrain that is not Open, you may Hide in plain sight of every enemy', () => {
    expect(can(['A.#.........B'])).toBe(true);
    // A wall 2 squares below, which crosses no sight line.
    expect(can(['A...........B', '.', '#'])).toBe(true);
    expect(can(['A...........B', '.', 'c'])).toBe(true);
    expect(can(['A...........B', '.', '.', '#'])).toBe(false);
    expect(can(['A...........B', '.', '#'], [])).toBe(false);
    expect(can(['A...........B', '.', 'd'])).toBe(false);
  });
  it('tal.rogue.ghost (2851): not with an enemy within your Hide distance, and no Cover against attacks', () => {
    expect(can(['A.B', '.', '#'])).toBe(false);
    const t = put(['A.....B', '.', '.', '.', '.', '.', '.'], { A: pc([], {}, ['wpn.shortbow']), B: foe({ rec: { talents: [G] } }) }).start('A').dice([6, 3]);
    t.set((s) => { s.map.type[t.sq(6, 2)] = 3; }).act('attack:0', 'B');
    expect(t.left).toBe(0);
  });
  it('tal.rogue.impossible-fortune (2852): 3 more maximum Luck', () => {
    const t = put(['AB'], { A: pc([], { rec: { luckMax: 2 } }), B: foe(), C: pc(['tal.rogue.impossible-fortune'], { rec: { luckMax: 2 } }) });
    expect([t.u('A').luck, t.u('C').luck]).toEqual([2, 5]);
    const h = build('cls.rogue', 'pkg.rogue.a').hero;
    expect([sheet(db, h).luck, sheet(db, { ...h, lvl: 9, talents: [...h.talents, 'tal.rogue.impossible-fortune'] }).luck]).toEqual([2, 5]);
  });
});

describe('Leap from Shadows', () => {
  const L = 'tal.rogue.leap-from-shadows', go2 = `ability:${L}#act.leap`;
  const board = (x: Partial<Who> = { hidden: true }): Table => put(['A.......B'], { A: pc([L], x), B: foe() }).start('A');
  /** The first `n` squares of the top row, as a path. */
  const squares = (n: number): [number, 'w'][] => Array.from({ length: n }, (_, i) => [i + 1, 'w']);
  /** Shifts to the square beside B and strikes. */
  const leap = (t: Table): Table => { t.stop = true; t.dice([10, 2], [10, 4], [10, 3]).act(go2); t.decide({ n: t.ask!.n, act: { k: 'shift', path: squares(7) } as never }); while (t.ask && t.ask.point !== 'act') t.answer((t.ask.options.find((o) => o.id === 'no') ?? t.ask.options[0]).id); return t; };
  it('tal.rogue.leap-from-shadows (2853): Shift 8", one weapon attack, with a die counted as its maximum that crits and explodes', () => {
    const t = board();
    t.stop = true;
    t.act(go2);
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 16 });
    const far = put(['A............B'], { A: pc([L], { hidden: true }), B: foe() }).start('A');
    far.stop = true;
    far.act(go2);
    expect(legal.check(far.s, { n: far.ask!.n, act: { k: 'shift', path: squares(9) } })).not.toBeNull();
    expect(legal.check(far.s, { n: far.ask!.n, act: { k: 'shift', path: squares(8) } })).toBeNull();
  });
  it('tal.rogue.leap-from-shadows (2853): Hidden lasts through the Shift and is broken by the attack', () => {
    // Hidden gives Advantage (2 and 4): the 4 counts as 10, and explodes into 3. 10 + 3 + 3 (STR).
    const t = leap(board());
    expect([xy(t, 'A'), lost(t, 'B'), cond(t, 'A', 'hidden'), t.u('A').ap, t.left]).toEqual([[7, 0], 16, false, 8, 0]);
    // Without the Shift keeping Hidden, A would have been seen in the open before the attack.
  });
  it('tal.rogue.leap-from-shadows (2853): only while Hidden, and once per round', () => {
    expect(board({}).no(go2)).toBeTruthy();
    const t = leap(board());
    t.set((s) => { s.units[t.id('A')].cond = [{ c: 'hidden' } as never]; });
    expect(t.no(go2)).toBeTruthy();
  });
});

/* ------------------------------------------------------------------- Assassin */

const M = 'tal.assassin.marked-for-death', mark = `ability:${M}#act.mark`;

describe('Marked for Death', () => {
  it('tal.assassin.marked-for-death (2874): +3 on the first weapon attack against the mark in each activation, for 0 AP', () => {
    const t = put(['BAC'], { A: pc([M]), B: foe(), C: foe() }).start('A').act(mark, 'C');
    expect(t.u('A').ap).toBe(9);
    // The other enemy first, and then the mark: 8, 11, 8.
    expect([hit(t, 'B', 5), hit(t, 'C', 5), hit(t, 'C', 5)]).toEqual([8, 11, 8]);
    t.end().round().start('A');
    expect(hit(t, 'C', 5)).toBe(11);
  });
  it('tal.assassin.marked-for-death (2874): once in each activation, a visible enemy within 12"', () => {
    const t = put(['A............B', '.C'], { A: pc([M]), B: foe(), C: foe() }).start('A');
    expect([t.no(mark, 'B'), t.no(mark, 'C')]).toEqual([expect.any(String), null]);
    t.act(mark, 'C');
    expect(t.no(mark, 'C')).toBeTruthy();
    expect(put(['A#B'], { A: pc([M]), B: foe() }).start('A').no(mark, 'B')).toBeTruthy();
  });
  it('tal.assassin.marked-for-death (2874): the mark ends with a new choice, and at 0 HP', () => {
    const t = put(['BAC'], { A: pc([M]), B: foe(), C: foe() }).start('A').act(mark, 'B').end().round().start('A').act(mark, 'C');
    expect([hit(t, 'B', 5), hit(t, 'C', 5)]).toEqual([8, 11]);
    const k = put(['AC'], { A: pc([M], { hp: 1 }), C: foe({}, ['wpn.dagger']) }).start('A').act(mark, 'C').end().start('C').dice([4, 3], [20, 10]).act('attack:0', 'A');
    expect(k.evs('ko')).toHaveLength(1);
    expect(k.u('C').rules.filter((r) => r.r.includes('marked'))).toEqual([]);
  });
  it('tal.assassin.marked-for-death (2874): the mark ends when the target leaves play, and two Assassins keep their own', () => {
    const out = kit('out', { op: 'remove', who: 't0', how: 'escaped' });
    const t = put(['AC'], { A: pc([M], { rules: [out] }), C: foe() }).start('A').act(mark, 'C').act(go('out'), 'C');
    expect(t.u('C').rules.filter((r) => r.r.includes('marked'))).toEqual([]);
    const two = put(['.C.', 'A.D'], { A: pc([M]), D: pc([M]), C: foe() }).start('A').act(mark, 'C').end().start('D').act(mark, 'C');
    expect(hit(two, 'C', 5)).toBe(11);
    two.end().round().start('A');
    expect(hit(two, 'C', 5)).toBe(11);
  });
});

describe('Poison Hand and Black Formula', () => {
  const venom = (talents: string[], ...d: [number, number][]): Table => put(['AB'], { A: pc(talents, {}, ['wpn.longsword', 'psn.t1.basic-venom']), B: foe() }).start('A').act('item:1', { o: [0] }).dice(...d).act('attack:0', 'B');
  it('tal.assassin.poison-hand (2875): a poison that you apply deals 3 more poison damage', () => {
    // 5 + 3, and 1d4 + 3.
    expect(lost(venom(['tal.assassin.poison-hand'], [10, 5], [4, 2]), 'B')).toBe(13);
    expect(lost(venom([], [10, 5], [4, 2]), 'B')).toBe(10);
    const t = venom(['tal.assassin.poison-hand'], [10, 5], [4, 2]);
    expect(hit(t, 'B', 5)).toBe(8);
  });
  it('tal.assassin.black-formula (2890): a poison die at its maximum explodes, a 1 may be rolled again, and no Critical Hit', () => {
    const t = venom(['tal.assassin.black-formula'], [10, 5], [4, 1], [4, 4], [4, 4], [4, 1]);
    // 8, then the 1 becomes 4, which explodes into 4, and that into 1: 9.
    expect([t.left, lost(t, 'B'), t.evs('attack').some((e) => e.crit)]).toEqual([0, 17, false]);
    const no = venom([], [10, 5], [4, 4]);
    expect([no.left, lost(no, 'B')]).toEqual([0, 12]);
  });
});

describe('Vanish and Heartseeker', () => {
  const V = 'tal.assassin.vanish', go2 = `ability:${V}#act.vanish`;
  it('tal.assassin.vanish (2876): Hidden for 0 AP where you could Hide, once in each activation', () => {
    const t = put(['A.#.........B'], { A: pc([V]), B: foe() }).start('A').act(go2);
    expect([cond(t, 'A', 'hidden'), t.u('A').ap]).toEqual([true, 9]);
    t.set((s) => { s.units[t.id('A')].cond = []; });
    expect(t.no(go2)).toBeTruthy();
    t.end().round().start('A');
    expect(t.no(go2)).toBeNull();
    expect(put(['A...........B'], { A: pc([V]), B: foe() }).start('A').no(go2)).toBeTruthy();
    expect(put(['A...........B', '.', '.#'], { A: pc([V]), B: foe() }).start('A').no(go2)).toBeTruthy();
    expect(put(['AB'], { A: pc([V]), B: foe() }).start('A').no(go2)).toBeTruthy();
  });
  const H = 'tal.assassin.heartseeker';
  it('tal.assassin.heartseeker (2877): +3 damage while Hidden, and none when seen', () => {
    const t = put(['AB'], { A: pc([H], { hidden: true }), B: foe() }).start('A').dice([10, 5], [10, 2]);
    t.act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(11);
    expect(hit(t, 'B', 5)).toBe(8);
  });
  it('tal.assassin.heartseeker (2877): Hidden attacks ignore Cover', () => {
    const shot = (hidden: boolean): Table => put(['A.C.B'], { A: pc([H], { hidden }, ['wpn.shortbow']), B: foe(), C: pc() }).start('A').dice([6, 2], [6, 4]).act('attack:0', 'B');
    // Hidden gives Advantage, and Cover would cancel it to one die.
    const t = shot(true);
    expect([t.left, lost(t, 'B')]).toEqual([0, 4 + 2 + 3]);
    // Seen, the Cover gives Disadvantage: the 2.
    const seen = shot(false);
    expect([seen.left, lost(seen, 'B')]).toEqual([0, 4]);
  });
});

describe('Silent Killer', () => {
  const S = 'tal.assassin.silent-killer';
  const kill = (check: [number, number][], x: Partial<Who> = { hp: 3 }, talents = [S]): Table => put(['AB#......C'], { A: pc(talents, { hidden: true }), B: { m: 'mon.goblin', ...x }, C: foe() }).start('A').dice([10, 5], [10, 2], ...check).act('attack:0', 'B');
  it('tal.assassin.silent-killer (2881): a DEX Check when the attack reduces an enemy to 0 HP, and on a success Hidden stays', () => {
    const t = kill([[20, 10]]);
    expect([t.u('B').hp, cond(t, 'A', 'hidden'), t.left, t.evs('check')[0].ab]).toEqual([0, true, 0, 'DEX']);
    expect(cond(kill([[20, 2]]), 'A', 'hidden')).toBe(false);
    expect(cond(kill([], { hp: 3 }, []), 'A', 'hidden')).toBe(false);
  });
  it('tal.assassin.silent-killer (2881): no Check when the enemy stays up', () => {
    const t = kill([], { hp: 60 });
    expect([t.evs('check').length, cond(t, 'A', 'hidden')]).toEqual([0, false]);
  });
});

describe('Coup de Grace and Perfect Ambush', () => {
  const C2 = 'tal.assassin.coup-de-grace';
  it('tal.assassin.coup-de-grace (2882): +6 damage below 25% of Max HP at the declaration, and not at 25%', () => {
    const big = (hp: number, max: number): number => hit(put(['AB'], { A: pc([C2]), B: foe({ hp, rec: { hpMax: max } }) }).start('A'), 'B', 2);
    // 2 + 3 = 5, or 11. 25% of 100 is 25.
    expect([big(25, 100), big(24, 100), big(60, 100)]).toEqual([5, 11, 5]);
    const two = put(['AB'], { A: pc([C2]), B: foe({ hp: 24, rec: { hpMax: 100 } }) }).start('A');
    expect([hit(two, 'B', 2), hit(two, 'B', 2)]).toEqual([11, 11]);
  });
  const P = 'tal.assassin.perfect-ambush';
  const hide = (t: Table): Table => t.set((s) => { s.units[t.id('A')].cond = [{ c: 'hidden' } as never]; });
  it('tal.assassin.perfect-ambush (2889): 5 more damage on the first weapon attack of the activation while Hidden', () => {
    const t = put(['AB'], { A: pc([P], { hidden: true }), B: foe() }).start('A').dice([10, 5], [10, 2]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(13);
    // Hidden again: 5 + 3 and no more. The multiple attack and Hidden cancel to one die.
    expect(hit(hide(t), 'B', 5)).toBe(8);
    t.free().end().round().start('A');
    hide(t).free().dice([10, 5], [10, 2]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(13 + 8 + 13);
  });
  it('tal.assassin.perfect-ambush (2889): lost if the first attack is not made while Hidden (R-68)', () => {
    const t = put(['AB'], { A: pc([P]), B: foe() }).start('A');
    expect(hit(t, 'B', 5)).toBe(8);
    expect(hit(hide(t), 'B', 5)).toBe(8);
  });
});

describe('Shadow Jump', () => {
  const J = 'tal.assassin.shadow-jump', go2 = `ability:${J}#act.jump`;
  const sq = (x: number, y: number): number => y * 24 + x;
  const board = (x: Partial<Who> = { hidden: true }): Table => put(['A.#.......B', '', '', '', '', '', '', '', 'c', 'c'], { A: pc([J], x), B: foe() }).start('A');
  it('tal.assassin.shadow-jump (2883): teleport up to 8" into Cover Terrain that you can see, and stay Hidden', () => {
    const t = board().act(go2, { sq: [sq(0, 8)] });
    expect([xy(t, 'A'), cond(t, 'A', 'hidden'), t.u('A').ap]).toEqual([[0, 8], true, 8]);
    expect(t.no(go2, { sq: [sq(0, 9)] })).toBeTruthy();
    t.end().round().start('A');
    expect(t.no(go2, { sq: [sq(0, 9)] })).toBeNull();
  });
  it('tal.assassin.shadow-jump (2883): only while Hidden, only into Cover, within 8", unoccupied, and in sight', () => {
    expect(board({}).no(go2, { sq: [sq(0, 8)] })).toBeTruthy();
    const t = board();
    expect(t.no(go2, { sq: [sq(0, 9)] })).toBeTruthy();
    expect(t.no(go2, { sq: [sq(0, 3)] })).toBeTruthy();
    const occ = put(['Ac.......B', 'C'], { A: pc([J], { hidden: true }), B: foe(), C: pc() }).set((s) => { s.map.type[24] = 1; }).start('A');
    expect([occ.no(go2, { sq: [sq(0, 1)] }), occ.no(go2, { sq: [sq(1, 0)] })]).toEqual([expect.any(String), null]);
    const blind = put(['A#c.......B'], { A: pc([J], { hidden: true }), B: foe() }).start('A');
    expect(blind.no(go2, { sq: [sq(2, 0)] })).toBeTruthy();
  });
  it('tal.assassin.shadow-jump (2883): the teleport does not end Hidden, however close an enemy is, and the usual check waits for the end of the activation', () => {
    const t = put(['A....cB'], { A: pc([J], { hidden: true }), B: foe() }).start('A').act(go2, { sq: [sq(5, 0)] });
    // RC532 2946: "You remain Hidden when you arrive, however close an enemy is. Check Hidden normally after your next action or at the end of your activation, whichever comes first."
    expect([xy(t, 'A'), cond(t, 'A', 'hidden')]).toEqual([[5, 0], true]);
    expect(cond(t.end(), 'A', 'hidden')).toBe(false);
    const far = put(['A....c....B'], { A: pc([J], { hidden: true }), B: foe() }).start('A').act(go2, { sq: [sq(5, 0)] });
    expect([xy(far, 'A'), cond(far, 'A', 'hidden')]).toEqual([[5, 0], true]);
  });
});

describe('Cloak Killer', () => {
  const K = 'tal.assassin.cloak-killer', go2 = `ability:${K}#act.stalk`;
  const board = (x: Partial<Who> = { hidden: true }, rows = ['A...B']): Table => put(rows, { A: pc([K], x), B: foe() }).start('A');
  it('tal.assassin.cloak-killer (2884): move up to 3" and make the weapon attack, still Hidden when it is made', () => {
    const t = board();
    t.stop = true;
    t.act(go2);
    expect(t.ask?.ctx).toMatchObject({ mode: 'walk', max: 6 });
    const u = board();
    u.stop = true;
    u.dice([10, 2], [10, 7]).act(go2).move(3, 0);
    while (u.ask && u.ask.point !== 'act') u.answer((u.ask.options.find((o) => o.id === 'no') ?? u.ask.options[0]).id);
    // Advantage from Hidden: 7 + 3.
    expect([xy(u, 'A'), lost(u, 'B'), cond(u, 'A', 'hidden'), u.u('A').ap, u.left]).toEqual([[3, 0], 10, false, 8, 0]);
  });
  it('tal.assassin.cloak-killer (2884): only while Hidden, and only before the first weapon attack of the activation', () => {
    expect(board({}).no(go2)).toBeTruthy();
    const t = board({ hidden: true }, ['AB']).dice([10, 2], [10, 7]).act('attack:0', 'B');
    t.set((s) => { s.units[t.id('A')].cond = [{ c: 'hidden' } as never]; });
    expect(t.no(go2)).toBeTruthy();
    t.free().end().round().start('A').set((s) => { s.units[t.id('A')].cond = [{ c: 'hidden' } as never]; });
    expect(t.no(go2)).toBeNull();
  });
});

describe('Death Mark', () => {
  const D = 'tal.assassin.death-mark';
  const hide = (t: Table): Table => t.set((s) => { s.units[t.id('A')].cond = [{ c: 'hidden' } as never]; });
  const duel = (hidden = true): Table => { const t = put(['AB', '.C'], { A: pc([M, D]), B: foe({ av: 4 }), C: foe({ av: 4 }) }).start('A').act(mark, 'B'); return hidden ? hide(t) : t; };
  it('tal.assassin.death-mark (2888): against the mark while Hidden, no AV, a die at its maximum, and it explodes', () => {
    const t = duel().dice([10, 5], [10, 2], [10, 3]).act('attack:0', 'B');
    // The 5 (Advantage) counts as 10 and explodes into 3: 13 + 3 STR + 3 mark, and AV 4 is ignored.
    expect([t.left, lost(t, 'B')]).toEqual([0, 19]);
    // Once in each activation.
    expect(hit(hide(t), 'B', 5)).toBe(5 + 3 - 4);
  });
  it('tal.assassin.death-mark (2888): not against another enemy, which leaves it for the mark', () => {
    const t = duel();
    expect(hit(t, 'C', 5)).toBe(5 + 3 - 4);
    // The second attack: the multiple attack and Hidden cancel to one die. 10 + 3 (exploded) + 3 + 3.
    hide(t).free().dice([10, 5], [10, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(19);
  });
  it('tal.assassin.death-mark (2888): a first attack against the mark while seen loses it, and it requires Marked for Death', () => {
    const t = duel(false);
    expect(hit(t, 'B', 5)).toBe(5 + 3 + 3 - 4);
    expect(hit(hide(t), 'B', 5)).toBe(5 + 3 - 4);
    expect(talentNo(db, 'cls.assassin', D, 'master', [])).toMatch(/Marked for Death/);
    expect(talentNo(db, 'cls.assassin', D, 'master', [M])).toBeNull();
  });
});
