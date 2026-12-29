// The independent audit of the Rogue and the Assassin (2820 to 2890). Expected results come from the manuscript's text alone.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { hasCond } from '../../src/engine/query.ts';
import { talentNo } from '../../src/setup/create.ts';
import type { CondName, Op, RuleSpec } from '../../src/engine/types.ts';
import { readManuscript } from '../../extract/lib/source.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-2'); });

const R = 'tal.rogue.', S = 'tal.assassin.';
let fx = 0;
const rule = (spec: RuleSpec): string => { const id = `fx.audit-class-2.${++fx}`; C.addRule(id, id, { name: id, ...spec }); return id; };
/** A rule with one free button that does this to anybody. */
const kit = (...ops: Op[]): string => rule({ acts: [{ id: 'go', name: 'go', cost: {}, harmful: false, target: [{ t: 'unit', who: 'any', range: 24 }], do: ops }] });
type Ab = [number, number, number, number];
/** STR 3, DEX 2, and a Longsword (1d10, +3), unless it says otherwise. */
const pc = (talents: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [3, 2, 0, 0]): Who => ({ plain: ab, ap: 9, luck: 0, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), talents, ...x.rec } });
const foe = (x: Partial<Who> = {}, items: string[] = []): Who => pc([], { side: 1, hp: 60, ...x }, items, [0, 0, 0, 0]);
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x });
const lost = (t: Table, who = 'B'): number => 60 - t.u(who).hp;
const cond = (t: Table, who: string, c: string): boolean => hasCond(t.u(who), c as CondName);
const give = (t: Table, who: string, c: CondName, by?: string, d?: number): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c, { ...(by ? { by: t.id(by) } : {}), ...(d ? { d } : {}) }); });
const veil = (t: Table, who = 'A'): Table => t.set((s) => { const u = s.units[t.id(who)]; if (!hasCond(u, 'hidden')) u.cond.push({ c: 'hidden', by: -1 } as never); });
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const have = (t: Table, who: string, e: string): number => t.u(who).items.filter((i) => i.e === e).reduce((n, i) => n + i.q, 0);
const asked = (t: Table, what: string): number => t.asked.filter((q) => JSON.stringify(q).includes(what)).length;

/** The items of a package as the manuscript prints them. */
const BOOK = readManuscript().lines;
const printed = (line: number): { items: Record<string, number>; coins: number } => {
  const items: Record<string, number> = {}; let coins = 0;
  for (const x of BOOK[line - 1].replace(/^.*:\*\* /, '').replace(/\.$/, '').split(', ')) {
    const c = /^(\d+)c$/.exec(x), m = /^(?:(\d+) )?(.+)$/.exec(x)!;
    if (c) coins = Number(c[1]); else items[m[2].replace(/^Daggers$/, 'Dagger').replace(/^Snares$/, 'Snare')] = Number(m[1] ?? 1);
  }
  return { items, coins };
};
const bare = (s: string): string => s.replace(/ \(.*\)$/, '');

describe('classes and packages', () => {
  it('cls.rogue (2820): four Novice, four Adept, and three Master talents, and no other class may take them', () => {
    const k = db.classes.get('cls.rogue');
    expect([k.mods, k.hp, k.hpLevel, k.nrg]).toEqual([[0, 2, 1, 0], 3, 2, false]);
    const of = (tier: string): number => k.talents.filter((x) => talentNo(db, 'cls.rogue', x, tier, []) === null).length;
    expect([of('novice'), of('adept'), of('master')]).toEqual([4, 4, 3]);
    expect(talentNo(db, 'cls.assassin', `${R}backstab`, 'novice', [])).toBeTruthy();
  });
  it('cls.assassin (2857): four Novice, four Adept, and three Master talents, and Death Mark waits for Marked for Death', () => {
    const k = db.classes.get('cls.assassin');
    expect([k.mods, k.hp, k.hpLevel, k.nrg]).toEqual([[-1, 1, 1, 0], 3, 2, false]);
    const of = (tier: string, has: string[] = []): number => k.talents.filter((x) => talentNo(db, 'cls.assassin', x, tier, has) === null).length;
    expect([of('novice'), of('adept'), of('master'), of('master', [`${S}marked-for-death`])]).toEqual([4, 4, 2, 3]);
  });
  for (const [id, line] of [['pkg.rogue.a', 2894], ['pkg.rogue.b', 2895], ['pkg.rogue.c', 2896], ['pkg.assassin.a', 2931], ['pkg.assassin.b', 2932], ['pkg.assassin.c', 2933]] as const) {
    it(`${id} (${line}): every printed item, by the name of the entry it points to, and every Coin`, () => {
      const p = db.packages.get(id), want = printed(line);
      const got: Record<string, number> = {};
      for (const i of p.items) got[bare(C.names.get(i.e)!)] = i.q;
      const names: Record<string, number> = {};
      for (const [k, v] of Object.entries(want.items)) names[bare(k)] = v;
      expect([got, p.coins]).toEqual([names, want.coins]);
    });
  }
});

describe('Rogue', () => {
  it('tal.rogue.backstab (2837): two Light weapons are one attack and get the DEX once, and the next attack does not', () => {
    const t = put(['AB'], { A: pc([`${R}backstab`], {}, ['wpn.dagger', 'wpn.dagger']), B: foe({ cond: { weakened: 1 } }) }).start('A');
    // 1d4 and DEX 2, and DEX 2 again: the first is kept.
    t.dice([4, 3], [4, 2]).act('attack:0+1', 'B');
    expect(lost(t)).toBe(3 + 2 + 2);
    t.free().dice([4, 3], [4, 3], [4, 3], [4, 3]).act('attack:0+1', 'B');
    expect(lost(t)).toBe(7 + 5);
  });
  it('tal.rogue.backstab (2837): a Knocked Out ally engages nobody (5.1)', () => {
    const go = (hp: number): number => { const t = put(['ABC'], { A: pc([`${R}backstab`]), B: foe(), C: pc() }); t.set((s) => { s.units[t.id('C')].hp = hp; }); t.start('A').dice([10, 4]).act('attack:0', 'B'); return lost(t); };
    expect([go(10), go(0)]).toEqual([9, 7]);
  });
  it('tal.rogue.backstab (2837): the first use in each of your activations, after an attack on somebody in the open', () => {
    const t = put(['CAB'], { A: pc([`${R}backstab`]), B: foe({ cond: { weakened: 1 } }), C: foe() }).start('A');
    t.dice([10, 4]).act('attack:0', 'C').free().dice([10, 4], [10, 4]).act('attack:0', 'B').free().dice([10, 4], [10, 4]).act('attack:0', 'B');
    expect([lost(t, 'C'), lost(t, 'B')]).toEqual([7, 9 + 7]);
  });
  it('tal.rogue.quick-step (2838): 4" and no 5", without a Reflex Attack', () => {
    const t = put(['BA..........'], { A: pc([`${R}quick-step`]), B: foe({}, ['wpn.longsword']) }).start('A');
    expect(() => t.shift(6, 0)).toThrow();
    t.shift(5, 0);
    expect([at(t, 'A'), t.u('A').ap, asked(t, 'react.reflex')]).toEqual([[5, 0], 8, 0]);
  });
  it('tal.rogue.evasion (2839): with 1 AP only the plain Dodge, and a natural 1 that is rolled again leaves no Prone', () => {
    const t = (ap: number, say: string, ...d: [number, number][]): Table => put(['AB'], { A: pc(), B: foe({ ap, rec: { talents: [`${R}evasion`] } }) }).start('A').say(say).dice([10, 4], ...d).act('attack:0', 'B');
    const one = t(1, 'Dodge, Evasion');
    expect([one.u('B').ap, lost(one)]).toEqual([1, 7]);
    const two = t(2, 'Dodge, Evasion', [20, 1], [20, 18]);
    expect([two.u('B').ap, lost(two), cond(two, 'B', 'prone'), two.left]).toEqual([0, 0, false, 0]);
  });
  const P = `ability:${R}pickpocket#act.steal`;
  it('tal.rogue.pickpocket (2840): from Hidden with Advantage, still Hidden, 2 of one potion one after the other, and a new use in the next round', () => {
    const t = put(['A..B', '#...'], { A: pc([`${R}pickpocket`, `${R}ghost`], { hidden: true }), B: foe({ rec: { items: [{ e: 'pot.t1.smokestick', q: 2 }] } }) }, { mode: 'pvpve', apl: 1 }).start('A');
    t.dice([20, 2], [20, 15]).act(P, 'B');
    expect([have(t, 'A', 'pot.t1.smokestick'), have(t, 'B', 'pot.t1.smokestick'), cond(t, 'A', 'hidden')]).toEqual([1, 1, true]);
    expect(t.no(P, 'B')).toBeTruthy();
    t.free().end().round().start('A').dice([20, 15], [20, 15]).act(P, 'B');
    expect([have(t, 'A', 'pot.t1.smokestick'), have(t, 'B', 'pot.t1.smokestick')]).toEqual([2, 0]);
  });
  it('tal.rogue.pickpocket (2840): not an ally, and a Hidden enemy is not visible', () => {
    const t = put(['A.B', 'C..'], { A: pc([`${R}pickpocket`]), B: foe({ hidden: true }), C: pc() }, { mode: 'pvpve' }).start('A');
    expect([t.no(P, 'B'), t.no(P, 'C')]).toEqual([expect.any(String), expect.any(String)]);
  });
  const SAND = `ability:${R}throw-sand#act.throw`;
  it('tal.rogue.throw-sand (2844): a Monster is Blinded too, the thrower is no longer Hidden, and a failure does nothing', () => {
    const t = put(['A.W', '#..'], { A: pc([`${R}throw-sand`, `${R}ghost`], { hidden: true }), W: { m: 'mon.dire-wolf' } }).start('A').dice([20, 12], [20, 3]).act(SAND, 'W');
    expect([cond(t, 'W', 'blinded'), cond(t, 'A', 'hidden'), t.u('A').ap]).toEqual([true, false, 8]);
    const f = put(['A.W'], { A: pc([`${R}throw-sand`]), W: { m: 'mon.dire-wolf' } }).start('A').dice([20, 2]).act(SAND, 'W');
    expect([cond(f, 'W', 'blinded'), !!f.no(SAND, 'W')]).toEqual([false, true]);
  });
  it('tal.rogue.fade-from-sight (2845): a second Move in one activation brings no second Hide, and the next activation does', () => {
    const t = put(['A.#.........B', '..#..........'], { A: pc([`${R}fade-from-sight`]), B: foe() }).start('A').say('Fade').move(0, 1);
    expect([cond(t, 'A', 'hidden'), t.u('A').ap]).toEqual([true, 8]);
    t.set((s) => { s.units[t.id('A')].cond = []; }).say('Fade').move(0, 0);
    expect(cond(t, 'A', 'hidden')).toBe(false);
    t.end().round().start('A').move(0, 1);
    expect(cond(t, 'A', 'hidden')).toBe(true);
  });
  it('tal.rogue.opportunist (2846): answers your own Throw Sand, with the better of two base dice', () => {
    const t = put(['AB'], { A: pc([`${R}opportunist`, `${R}throw-sand`]), B: foe() }).start('A').say('Opportunist').dice([20, 12], [10, 3], [10, 7]).act(SAND, 'B');
    expect([cond(t, 'B', 'blinded'), lost(t), t.u('A').ap, t.left]).toEqual([true, 10, 7, 0]);
  });
  it('tal.rogue.opportunist (2846): not for an enemy who has the condition already, and not for an ally', () => {
    const sand = kit({ op: 'cond', to: 't0', c: 'slowed' });
    const t = put(['AB', 'C.'], { A: pc([`${R}opportunist`], { rules: [sand] }), B: foe({ cond: { slowed: 1 } }), C: pc() }).start('A').say('Opportunist', 'Opportunist');
    t.act(`ability:${sand}#act.go`, 'B').act(`ability:${sand}#act.go`, 'C');
    expect([lost(t), t.u('A').ap]).toEqual([0, 9]);
  });
  const CAL = `ability:${R}scatter-caltrops#act.scatter`;
  it('tal.rogue.scatter-caltrops (2847): a Large enemy is struck once, by the space that comes within 2", not 3"', () => {
    const t = put(['A......WW', '.......WW'], { A: pc([`${R}scatter-caltrops`]), W: { m: 'mon.dire-bear', hp: 60 } });
    const big = t.u('W').sz; // A Dire Bear takes 2 squares by 2.
    expect(big).toBeGreaterThan(1);
    t.start('A').act(CAL, [1, 0]).end();
    const pull = kit({ op: 'pull', to: 't0', d: 4, from: 'self' }), one = kit({ op: 'pull', to: 't0', d: 1, from: 'self' });
    t.set((s) => { for (const r of [pull, one]) s.units[t.id('A')].rules.push({ r, id: 9000 + ++fx, by: -1 } as never); });
    t.start('A').dice([6, 4]).act(`ability:${pull}#act.go`, 'W');
    // 4, less the AV 2 of a Dire Bear, who is Resistant to piercing: 1.
    expect([60 - t.u('W').hp, cond(t, 'W', 'slowed'), t.left]).toEqual([1, true, 0]);
    t.act(`ability:${one}#act.go`, 'W');
    expect(60 - t.u('W').hp).toBe(1);
  });
  it('tal.rogue.scatter-caltrops (2847): with a Reach weapon still only your own or an adjacent space, and two Rogues have a marker each', () => {
    const t = put(['A.....B', 'C......'], { A: pc([`${R}scatter-caltrops`], {}, ['wpn.halberd']), C: pc([`${R}scatter-caltrops`]), B: foe() }).start('A');
    expect([!!t.no(CAL, [2, 0]), t.no(CAL, [0, 0]), t.no(CAL, [1, 1])]).toEqual([true, null, null]);
    t.act(CAL, [1, 0]).end().start('C').act(CAL, [1, 0]).end().start('B').dice([6, 2], [6, 3]).move(3, 0);
    expect([lost(t), t.left]).toEqual([5, 0]);
  });
  it('tal.rogue.ghost (2851): 2" from the wall you stay Hidden in the open, and 3" from it no more', () => {
    const t = put(['#.A..........B', '..............'], { A: pc([`${R}ghost`]), B: foe() }).start('A').act('hide');
    expect(cond(t, 'A', 'hidden')).toBe(true);
    t.move(1, 1);
    expect(cond(t, 'A', 'hidden')).toBe(true);
    t.move(3, 0);
    expect(cond(t, 'A', 'hidden')).toBe(false);
  });
  it('tal.rogue.impossible-fortune (2852): 3 more than the same Hero without it', () => {
    const t = put(['A.C'], { A: pc([`${R}impossible-fortune`], { luck: undefined, rec: { luckMax: 2 } }), C: pc([], { luck: undefined, rec: { luckMax: 2 } }) });
    expect(t.u('A').luck - t.u('C').luck).toBe(3);
  });
  const LEAP = `ability:${R}leap-from-shadows#act.leap`;
  it('tal.rogue.leap-from-shadows (2853): with a bow, no step at all, and only the die that is kept counts as its maximum', () => {
    const t = put(['#..', 'A....B'], { A: pc([`${R}leap-from-shadows`], { hidden: true }, ['wpn.shortbow']), B: foe() }).start('A');
    // Advantage from Hidden: 2 and 3, of which the 3 counts as 6 and explodes into 4. DEX 2.
    t.dice([6, 2], [6, 3], [6, 4]).act(LEAP);
    expect([lost(t), t.u('A').ap, cond(t, 'A', 'hidden'), t.left]).toEqual([6 + 4 + 2, 8, false, 0]);
  });
});

describe('Assassin', () => {
  const MARK = `ability:${S}marked-for-death#act.mark`;
  it('tal.assassin.marked-for-death (2874): not on an attack outside your own activation, and it ends when the target escapes the battlefield', () => {
    const off = kit({ op: 'remove', who: 't0', how: 'escaped' });
    const t = put(['AB'], { A: pc([`${S}marked-for-death`], { rules: [off] }), B: pc([], { side: 1, hp: 60 }, ['wpn.shortbow']) }).start('A').act(MARK, 'B').end().start('B');
    t.say('react.reflex').free().act('attack:0', 'A');
    const back = t.evs('damage').find((e) => (e as unknown as { u: number }).u === t.id('B')) as unknown as { parts: { why?: string }[] } | undefined;
    expect(JSON.stringify(back ?? {})).not.toContain('Marked');
    t.end().start('A').act(`ability:${off}#act.go`, 'B');
    expect(t.u('B').rules.some((r) => /marked/.test(r.r))).toBe(false);
  });
  it('tal.assassin.marked-for-death (2874): a thrown Handaxe gets the 3, and a second attack in the activation does not', () => {
    const t = put(['A...B'], { A: pc([`${S}marked-for-death`], {}, ['wpn.handaxe', 'wpn.handaxe'], [1, 2, 0, 0]), B: foe() }).start('A').act(MARK, 'B');
    t.dice([6, 2]).act('attack:0:thrown', 'B');
    const one = lost(t);
    t.free().dice([6, 2], [6, 2]).act('attack:1:thrown', 'B');
    expect(one - (lost(t) - one)).toBe(3);
  });
  /** One roll of 5, +3 for STR, over B and C at once. */
  const sweep = (talents: string[], b: Partial<Who>, before: (t: Table) => void = () => {}): [number, number] => {
    const t = put(['.B', 'AC'], { A: pc(talents, {}, ['wpn.crushing-flail']), B: foe(b), C: foe() }).start('A');
    before(t);
    t.dice([8, 5], [8, 5]).act('attack:0', ['B', 'C'], { opts: ['sweep'] });
    return [lost(t, 'B'), lost(t, 'C')];
  };
  it('tal.assassin.marked-for-death (2874): a Sweep over the mark and another deals the 3 to the mark alone', () => {
    expect(sweep([`${S}marked-for-death`], {}, (t) => void t.act(MARK, 'B'))).toEqual([8 + 3, 8]);
  });
  it('tal.rogue.backstab (2837): in a Sweep, only the Weakened one suffers the DEX', () => {
    expect(sweep([`${R}backstab`], { cond: { weakened: 1 } })).toEqual([8 + 2, 8]);
    // Both of them, and still once for each.
    expect(sweep([`${R}backstab`], { cond: { weakened: 1 } }, (t) => void give(t, 'C', 'weakened'))).toEqual([10, 10]);
  });
  it('tal.assassin.coup-de-grace (2882): in a Sweep, only the one below 25% suffers the 6', () => {
    expect(sweep([`${S}coup-de-grace`], {}, (t) => void t.set((s) => { s.units[t.id('B')].hpMax = 400; }))).toEqual([8 + 6, 8]);
  });
  it("tal.assassin.poison-hand (2875): an ally's poison gets nothing from you, and nor does one that you do not deliver", () => {
    const t = put(['ABC'], { A: pc([`${S}poison-hand`]), B: foe(), C: pc([], {}, ['wpn.longsword', 'psn.t1.basic-venom']) }).start('C').act('item:1', { o: [0] }).dice([10, 5], [4, 2]).act('attack:0', 'B');
    expect(lost(t)).toBe(10);
  });
  it('tal.assassin.black-formula (2890): the die of a Poisoned condition that you caused explodes, and only yours', () => {
    const go = (by: string, ...d: [number, number][]): [number, number] => {
      const t = put(['A...B', 'C....'], { A: pc([`${S}black-formula`]), B: foe(), C: pc() });
      give(t, 'B', 'poisoned', by, 4).start('B').dice(...d).end();
      return [lost(t), t.left];
    };
    // 4, 4, and a 1 that an explosion has made and that stays.
    expect(go('A', [4, 4], [4, 4], [4, 1])).toEqual([9, 0]);
    // A 1 is rolled again, once.
    expect(go('A', [4, 1], [4, 1])).toEqual([1, 0]);
    expect(go('C', [4, 4])).toEqual([4, 0]);
  });
  const VAN = `ability:${S}vanish#act.vanish`;
  it('tal.assassin.vanish (2876): not after Spot has revealed you this round (2.8.5)', () => {
    const t = put(['Ac...B'], { A: pc([`${S}vanish`]), B: foe() }).start('A').move(1, 0);
    expect(t.no(VAN)).toBeNull();
    t.act(VAN).end().start('B').dice([20, 19]).act('spot', 'A').end().start('A');
    expect([cond(t, 'A', 'hidden'), !!t.no(VAN)]).toEqual([false, true]);
    t.end().round().start('A');
    expect(t.no(VAN)).toBeNull();
  });
  it('tal.assassin.heartseeker (2877): a thrown weapon too, and no more once the first attack has revealed you', () => {
    const t = put(['#.....', 'A...B.'], { A: pc([`${S}heartseeker`], { hidden: true }, ['wpn.handaxe', 'wpn.handaxe'], [1, 2, 0, 0]), B: foe() }).start('A');
    t.dice([6, 2], [6, 3]).act('attack:0:thrown', 'B');
    const one = lost(t);
    t.free().dice([6, 3], [6, 3]).act('attack:1:thrown', 'B');
    expect(one - (lost(t) - one)).toBe(3);
  });
  it('tal.assassin.silent-killer (2881): a failed Check loses Hidden, and a kill while seen asks for none', () => {
    const go = (hidden: boolean, ...d: [number, number][]): Table => put(['#......', 'A...G.B'], { A: pc([`${S}silent-killer`, `${R}ghost`], { hidden }, ['wpn.shortbow']), G: { m: 'mon.basic.goblin', hp: 2 }, B: foe() }).start('A').dice(...d).act('attack:0', 'G');
    expect(cond(go(true, [6, 3], [6, 4], [20, 15]), 'A', 'hidden')).toBe(true);
    expect(cond(go(true, [6, 3], [6, 4], [20, 2]), 'A', 'hidden')).toBe(false);
    expect(go(false, [6, 4]).evs('check')).toHaveLength(0);
  });
  it('tal.assassin.coup-de-grace (2882): 15 of 60 is not below a quarter, 14 is, also for an enemy whom your last attack brought there', () => {
    const go = (hp: number): number => { const t = put(['AB'], { A: pc([`${S}coup-de-grace`]), B: foe({ hp: 60 }) }); t.set((s) => { s.units[t.id('B')].hpMax = 60; s.units[t.id('B')].hp = hp; }); t.start('A').dice([10, 2]).act('attack:0', 'B'); return hp - t.u('B').hp; };
    expect([go(15), go(14)]).toEqual([5, 11]);
    const t = put(['AB'], { A: pc([`${S}coup-de-grace`]), B: foe() });
    t.set((s) => { s.units[t.id('B')].hpMax = 100; s.units[t.id('B')].hp = 28; });
    t.start('A').dice([10, 2]).act('attack:0', 'B').free().dice([10, 2], [10, 2]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(28 - 5 - 11);
  });
  const JUMP = `ability:${S}shadow-jump#act.jump`;
  it("tal.assassin.shadow-jump (2883): beside an enemy who sees you Hidden lasts until the activation ends, and away from all of them longer", () => {
    const t = put(['A......c.B', '..........'], { A: pc([`${S}shadow-jump`], { hidden: true }), B: foe() }).start('A').act(JUMP, [7, 0]);
    // RC532 2946: "You remain Hidden when you arrive, however close an enemy is. Check Hidden normally after your next action or at the end of your activation, whichever comes first."
    expect([at(t, 'A'), cond(t, 'A', 'hidden')]).toEqual([[7, 0], true]);
    expect(cond(t.end(), 'A', 'hidden')).toBe(false);
    const u = put(['A..c.......B', '............'], { A: pc([`${S}shadow-jump`], { hidden: true }), B: foe() }).start('A').act(JUMP, [3, 0]);
    expect([at(u, 'A'), cond(u, 'A', 'hidden')]).toEqual([[3, 0], true]);
  });
  it('tal.assassin.shadow-jump (2883): exactly 8" and once in each activation', () => {
    const t = put(['A.......c....', 'c............', '............B'], { A: pc([`${S}shadow-jump`], { hidden: true }), B: foe() }).start('A');
    expect([t.no(JUMP, [8, 0]), t.no(JUMP, [0, 1])]).toEqual([null, null]);
    t.act(JUMP, [8, 0]);
    expect([at(t, 'A'), !!t.no(JUMP, [0, 1])]).toEqual([[8, 0], true]);
  });
  it('tal.assassin.cloak-killer (2884): with Perfect Ambush and Heartseeker, the first attack after the move has both, and Hidden is gone after it', () => {
    const t = put(['A.....B', '..#....'], { A: pc([`${S}cloak-killer`, `${S}perfect-ambush`, `${S}heartseeker`], { hidden: true }, ['wpn.shortbow']), B: foe() }).start('A');
    t.dice([6, 1], [6, 4]).act(`ability:${S}cloak-killer#act.stalk`);
    expect([lost(t), cond(t, 'A', 'hidden'), t.u('A').ap]).toEqual([4 + 2 + 5 + 3, false, 8]);
  });
  it('tal.assassin.death-mark (2888): a second attack from Hidden in the activation has AV against it, and a new activation starts again', () => {
    const t = put(['A...B', '#....'], { A: pc([`${S}marked-for-death`, `${S}death-mark`, `${R}ghost`], { hidden: true }, ['wpn.shortbow']), B: foe({ av: 4 }) }).start('A').act(MARK, 'B');
    // Advantage: 2 and 5, the 5 counts as 6, explodes into 3. DEX 2 and the mark's 3.
    t.dice([6, 2], [6, 5], [6, 3]).act('attack:0', 'B');
    expect(lost(t)).toBe(6 + 3 + 2 + 3);
    veil(t).free().dice([6, 5]).act('attack:0', 'B');
    expect(lost(t)).toBe(14 + 5 + 2 - 4);
  });
  it('tal.assassin.perfect-ambush (2889): with a bow it is piercing damage, and AV takes from it', () => {
    const t = put(['A...B', '#....'], { A: pc([`${S}perfect-ambush`], { hidden: true }, ['wpn.shortbow']), B: foe({ av: 4 }) }).start('A').dice([6, 2], [6, 4]).act('attack:0', 'B');
    expect(lost(t)).toBe(4 + 2 + 5 - 4);
  });
});

describe('The closer: the corrections for a Sweep', () => {
  const MARK = `ability:${S}marked-for-death#act.mark`;
  /** A has a Crushing Flail, with a roll of 5 and STR 3: 8 for each. DEX is 2. */
  const duel = (talents: string[], b: Partial<Who> = {}, c: Partial<Who> = {}, more: Record<string, Who> = {}, rows = ['.B', 'AC']): Table =>
    put(rows, { A: pc(talents, {}, ['wpn.crushing-flail']), B: foe({ ap: 0, ...b }), C: foe({ ap: 0, ...c }), ...more }).start('A');
  const swing = (t: Table, on: string[] = ['B', 'C'], die = 5): [number, number] => {
    const was = [lost(t, 'B'), lost(t, 'C')];
    t.free().dice([8, die], [8, die]).act('attack:0', on, { opts: ['sweep'] });
    return [lost(t, 'B') - was[0], lost(t, 'C') - was[1]];
  };
  const weak = { cond: { weakened: 1 } } as Partial<Who>, stab = [`${R}backstab`], mark = [`${S}marked-for-death`], coup = [`${S}coup-de-grace`];

  it('tal.rogue.backstab (2837): closer: whoever is named first, one use in the activation, and a new one in the next', () => {
    const t = duel(stab, weak);
    expect([swing(t, ['C', 'B']), swing(t)]).toEqual([[10, 8], [8, 8]]);
    t.end().round().start('A');
    give(t, 'B', 'weakened');
    expect(swing(t)).toEqual([10, 8]);
  });
  it('tal.rogue.backstab (2837): closer: the DEX is of the primary type and comes before AV, which takes from the sum once', () => {
    expect(swing(duel(stab, { ...weak, av: 3 }, { av: 3 }))).toEqual([8 + 2 - 3, 8 - 3]);
  });
  it('tal.rogue.backstab (2837): closer: a Sweep that one of them Dodges, or a Total Miss, is the first attack all the same', () => {
    const c = duel(stab, weak, { ap: 1 });
    c.say('react.dodge').dice([8, 5], [8, 5], [20, 19]).act('attack:0', ['B', 'C'], { opts: ['sweep'] });
    expect([lost(c, 'B'), lost(c, 'C')]).toEqual([10, 0]);
    const b = duel(stab, { ...weak, ap: 1 });
    b.say('react.dodge').dice([8, 5], [8, 5], [20, 19]).act('attack:0', ['B', 'C'], { opts: ['sweep'] });
    expect([lost(b, 'B'), lost(b, 'C')]).toEqual([0, 8]);
    expect(swing(b)).toEqual([8, 8]);
    const m = duel(stab, weak);
    expect([swing(m, ['B', 'C'], 1), swing(m)]).toEqual([[0, 0], [8, 8]]);
  });
  it('tal.rogue.backstab (2837): closer: Prone and Engaged by an ally are asked of each target, and a Sweep over two in the open uses nothing', () => {
    // D is adjacent to B alone.
    expect(swing(duel(stab, {}, {}, { D: pc() }, ['D..', '.B.', 'A..', '.C.']))).toEqual([10, 8]);
    const t = duel(stab);
    expect(swing(t)).toEqual([8, 8]);
    give(t, 'C', 'prone');
    expect(swing(t)).toEqual([8, 10]);
  });
  it('tal.assassin.marked-for-death (2874): closer: the first attack against the mark, wherever it stands in the Sweep, and once in each activation', () => {
    const t = duel(mark).act(MARK, 'B');
    // An attack on the other one alone does not use it.
    t.dice([8, 5]).act('attack:0', 'C');
    expect([swing(t, ['C', 'B']), swing(t)]).toEqual([[11, 8], [8, 8]]);
    t.end().round().start('A');
    expect(swing(t)).toEqual([11, 8]);
  });
  it('tal.assassin.marked-for-death (2874): closer: a Dodge by the mark uses it, a Dodge by the other does not take it away, and AV takes from the sum', () => {
    const go = (b: number, c: number): Table => duel(mark, { ap: b, av: 2 }, { ap: c, av: 2 }).act(MARK, 'B').say('react.dodge').dice([8, 5], [8, 5], [20, 19]).act('attack:0', ['B', 'C'], { opts: ['sweep'] });
    const c = go(0, 1), b = go(1, 0);
    expect([lost(c, 'B'), lost(c, 'C'), lost(b, 'B'), lost(b, 'C')]).toEqual([8 + 3 - 2, 0, 0, 8 - 2]);
    expect(swing(b)).toEqual([6, 6]);
  });
  it("tal.assassin.marked-for-death (2874): closer: another Assassin's mark is nothing to you, also in a Sweep over both", () => {
    const t = duel(mark, {}, {}, { D: pc(mark) }, ['.B.', 'ACD']).act(MARK, 'B').end().start('D').act(MARK, 'C').end().start('A');
    expect(swing(t)).toEqual([11, 8]);
  });
  it('tal.assassin.marked-for-death (2874): closer: a new target or your own fall ends the mark', () => {
    const t = duel(mark).act(MARK, 'B').end().round().start('A').act(MARK, 'C');
    expect(swing(t)).toEqual([8, 11]);
    const fall = kit({ op: 'lose', to: 't0', roll: '99', sure: true });
    const k = table({ rows: ['.B', 'AC'], who: { A: pc(mark, { rules: [fall] }), B: foe(), C: foe() } }).start('A').act(MARK, 'B');
    expect(k.u('B').rules.some((r) => /marked/.test(r.r))).toBe(true);
    k.free().act(`ability:${fall}#act.go`, 'A');
    expect([k.u('A').hp, k.u('B').rules.some((r) => /marked/.test(r.r))]).toEqual([0, false]);
  });
  it('tal.assassin.coup-de-grace (2882): closer: in a Sweep exactly 25% is not below it, both below suffer 6 each, and a second Sweep does it again', () => {
    // 25% of 80 is 20.
    const x = duel(coup), ids = { B: x.id('B'), C: x.id('C') };
    const go = (b: number, c: number): Table => duel(coup).set((s) => { for (const [w, hp] of [['B', b], ['C', c]] as const) { const u = s.units[ids[w]]; u.hpMax = 80; u.hp = hp; } });
    const hit = (t: Table): number[] => { const was = [t.u('B').hp, t.u('C').hp]; t.free().dice([8, 2], [8, 2]).act('attack:0', ['B', 'C'], { opts: ['sweep'] }); return [was[0] - t.u('B').hp, was[1] - t.u('C').hp]; };
    expect([hit(go(20, 19)), hit(go(19, 19))]).toEqual([[5, 11], [11, 11]]);
    // 20 becomes 15, and is below 25% when the second one is declared. 60 stays far above.
    const t = go(20, 60);
    expect([hit(t), hit(t)]).toEqual([[5, 5], [11, 5]]);
  });
  it('tal.assassin.coup-de-grace (2882): closer: it comes before AV, follows a Dodge by the other, and does nothing on a Total Miss', () => {
    const low = (t: Table): Table => t.set((s) => { s.units[t.id('B')].hpMax = 400; });
    expect(swing(low(duel(coup, { av: 3 }, { av: 3 })))).toEqual([8 + 6 - 3, 8 - 3]);
    const d = low(duel(coup, {}, { ap: 1 })).say('react.dodge').dice([8, 5], [8, 5], [20, 19]).act('attack:0', ['B', 'C'], { opts: ['sweep'] });
    expect([lost(d, 'B'), lost(d, 'C')]).toEqual([14, 0]);
    expect(swing(low(duel(coup)), ['B', 'C'], 1)).toEqual([0, 0]);
  });
  it('closer: Backstab, Marked for Death, and Coup de Grace in one Sweep go each to its own target', () => {
    const t = duel([...stab, ...mark, ...coup], weak).act(MARK, 'B');
    t.set((s) => { s.units[t.id('C')].hpMax = 400; });
    expect(swing(t)).toEqual([8 + 2 + 3, 8 + 6]);
  });
});
