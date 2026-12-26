// The independent audit of the Ranger and the Cleric (2894 to 2966). Expected results come from the manuscript's text alone.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type TableOpts, type Who } from '../kit.ts';
import * as legal from '../../src/engine/legal.ts';
import { addCond, speed } from '../../src/engine/unit.ts';
import { hasCond } from '../../src/engine/query.ts';
import { powerNo, talentNo } from '../../src/setup/create.ts';
import { CAUSE, TAG, type CondName, type Op, type PowerSpec, type RuleSpec } from '../../src/engine/types.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-3'); });

const R = 'tal.ranger.', S = 'tal.cleric.';
let fx = 0;
const rule = (spec: RuleSpec): string => { const id = `fx.audit-class-3.${++fx}`; C.addRule(id, id, { name: id, ...spec }); return id; };
/** A rule with one free button that does this to anybody. */
const kit = (...ops: Op[]): string => rule({ acts: [{ id: 'go', name: 'go', cost: {}, harmful: false, target: [{ t: 'unit', who: 'any', range: 24 }], do: ops }] });
let NRG = '';
beforeAll(() => { NRG = rule({ mods: [{ q: 'nrgMax', v: 9 }] }); });
type Ab = [number, number, number, number];
/** STR 0, DEX 2, SPI 3, 9 NRG, and a Shortbow (1d6, +2), unless it says otherwise. */
const pc = (talents: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.shortbow'], ab: Ab = [0, 2, 0, 3]): Who => ({ plain: ab, ap: 9, nrg: 9, luck: 0, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), talents, ...x.rec }, rules: [NRG, ...(x.rules ?? [])] });
const foe = (x: Partial<Who> = {}, items: string[] = []): Who => pc([], { side: 1, hp: 60, ...x }, items, [0, 0, 0, 0]);
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x });
const lost = (t: Table, who = 'B'): number => 60 - t.u(who).hp;
const cond = (t: Table, who: string, c: string): boolean => hasCond(t.u(who), c as CondName);
const give = (t: Table, who: string, c: CondName, by?: string, d?: number): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c, { ...(by ? { by: t.id(by) } : {}), ...(d ? { d } : {}) }); });
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const asked = (t: Table, what: string): number => t.asked.filter((q) => JSON.stringify(q).includes(what)).length;

/** The items of a package as the manuscript prints them. */
const BOOK = readFileSync(new URL('../../../source/Heraldry_RC529.md', import.meta.url), 'utf8').split('\n');
const printed = (line: number): { items: Record<string, number>; coins: number } => {
  const items: Record<string, number> = {}; let coins = 0;
  for (const x of BOOK[line - 1].replace(/^.*:\*\* /, '').replace(/\.$/, '').split(', ')) {
    const c = /^(\d+)c$/.exec(x), m = /^(?:(\d+) )?(.+)$/.exec(x)!;
    if (c) coins = Number(c[1]); else items[m[2].replace(/^Daggers$/, 'Dagger').replace(/^Snares$/, 'Snare')] = Number(m[1] ?? 1);
  }
  return { items, coins };
};
/** Powers of this file, in the place of printed ones. */
const power = (id: string, spec: Omit<PowerSpec, 'id'>): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };
const BOLT = 'pow.arcane.arcane-bolt', SMITE = 'pow.divine.smite', HEAL = 'pow.divine.guiding-light';
const any = { t: 'unit', who: 'any', range: 12 } as const;
beforeAll(() => {
  power(BOLT, { target: [{ ...any, n: 2, upTo: true }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'arcane' }] });
  // Holy damage to the first, and healing to the second.
  power(SMITE, { target: [{ ...any }, { ...any, n: 1, upTo: true }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'holy' }, { op: 'heal', to: 't1', roll: '3' }] });
  power(HEAL, { target: [{ ...any, n: 2, upTo: true }], do: [{ op: 'heal', to: 't0', roll: '3' }] });
});
const has = (x: string[]): Partial<Who> => ({ rec: { powers: x } });

describe('classes and packages', () => {
  const tiers = (cls: string, had: string[] = []): number[] => ['novice', 'adept', 'master'].map((tier) => db.classes.get(cls).talents.filter((x) => talentNo(db, cls, x, tier, had) === null).length);
  it("cls.ranger (2894): the statline, and Twin Hunt waits for Hunter's Mark", () => {
    const k = db.classes.get('cls.ranger');
    expect([k.archetype, k.mods, k.hp, k.hpLevel, k.cast, k.nrg]).toEqual(['Hybrid', [0, 1, 0, 1], 5, 2, 'SPI', true]);
    expect([tiers('cls.ranger'), tiers('cls.ranger', [`${R}hunters-mark`])[2]]).toEqual([[4, 4, 2], 3]);
  });
  it('cls.cleric (2932): the statline, and four, four, and three talents', () => {
    const k = db.classes.get('cls.cleric');
    expect([k.archetype, k.mods, k.hp, k.hpLevel, k.cast, k.nrg]).toEqual(['Caster', [0, -1, -1, 3], 3, 2, 'SPI', true]);
    expect(tiers('cls.cleric')).toEqual([4, 4, 3]);
  });
  const legalAt = (cls: string, lvl: number, trad: string, tier: number): boolean => powerNo(db, cls, lvl, db.powers.all.find((p) => p.trad === trad && p.tier === tier)!.id, []) === null;
  it('cls.ranger.tier-0-ranger-minor-rituals (2901) and cls.ranger.starting-druidic-rituals (2902): Tier 2 from Level 7, never Tier 3, and no other tradition', () => {
    expect(db.powers.all.filter((p) => p.tier === 0 && p.trad === 'druidic' && /ranger/i.test(JSON.stringify(p))).length).toBeGreaterThanOrEqual(3);
    expect([legalAt('cls.ranger', 1, 'druidic', 1), legalAt('cls.ranger', 6, 'druidic', 2), legalAt('cls.ranger', 7, 'druidic', 2), legalAt('cls.ranger', 9, 'druidic', 3), legalAt('cls.ranger', 1, 'divine', 1)]).toEqual([true, false, true, false, false]);
    expect(db.classes.get('cls.ranger').powers).toMatchObject({ start: 2, learn: [3, 5, 7, 9] });
  });
  it('cls.cleric.tier-0-orisons (2939) and cls.cleric.starting-divine-prayers (2940): Tier 2 from Level 5, Tier 3 from Level 9, and no other tradition', () => {
    expect([legalAt('cls.cleric', 4, 'divine', 2), legalAt('cls.cleric', 5, 'divine', 2), legalAt('cls.cleric', 8, 'divine', 3), legalAt('cls.cleric', 9, 'divine', 3), legalAt('cls.cleric', 9, 'arcane', 1)]).toEqual([false, true, false, true, false]);
    expect(db.classes.get('cls.cleric').powers).toMatchObject({ start: 3, learn: [3, 5, 7, 9] });
  });
  for (const [id, line] of [['pkg.ranger.a', 2906], ['pkg.ranger.b', 2907], ['pkg.ranger.c', 2908], ['pkg.cleric.a', 2944], ['pkg.cleric.b', 2945], ['pkg.cleric.c', 2946]] as const) {
    it(`${id} (${line}): every printed item, by the name of the entry it points to, and every Coin`, () => {
      const p = db.packages.get(id), want = printed(line), got: Record<string, number> = {};
      for (const i of p.items) got[`${i.qual === 'qual.w.elven' ? 'Elven ' : ''}${C.names.get(i.e)!}`] = i.q;
      expect([got, p.coins]).toEqual([want.items, want.coins]);
    });
  }
});

describe('Ranger', () => {
  const MARK = `ability:${R}hunters-mark#act.mark`;
  it("tal.ranger.hunters-mark (2912): no NRG, no mark, and two Rangers have a mark each on one enemy", () => {
    expect(put(['A...B'], { A: pc([`${R}hunters-mark`], { nrg: 0 }), B: foe() }).start('A').no(MARK, 'B')).toBeTruthy();
    const t = put(['A...B', 'C....'], { A: pc([`${R}hunters-mark`]), C: pc([`${R}hunters-mark`]), B: foe() }).start('A').act(MARK, 'B').end().start('C').act(MARK, 'B');
    t.dice([6, 4]).act('attack:0', 'B').end().round().start('A').free().dice([6, 4]).act('attack:0', 'B');
    expect(lost(t)).toBe(8 + 8);
  });
  it("tal.ranger.hunters-mark (2912): a Power over two enemies gives the 2 to the mark alone, and then it is used for the activation (R-73)", () => {
    const t = put(['A...B', '....C'], { A: pc([`${R}hunters-mark`], has([BOLT])), B: foe(), C: foe() }).start('A').act(MARK, 'B');
    t.dice([20, 15], [6, 3]).act(`power:${BOLT}`, ['B', 'C']);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([5, 3]);
    t.free().dice([6, 4], [6, 4]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(5 + 6);
  });
  it('tal.ranger.fieldcraft (2913): only on Natural ground, and with the Hide distance 0" an enemy 2" away does not stop you from hiding', () => {
    const go = (tal: string[], tag: number = TAG.natural): boolean => { const x = put(['Ac.B'], { A: pc(tal), B: foe() }); x.set((q) => { q.map.tags[1] = tag; q.terrKey += `tag${tag}`; }).start('A').move(1, 0); return x.no('hide') === null; };
    // In Cover Terrain 2" from B, within the usual Hide distance.
    expect([go([]), go([`${R}fieldcraft`]), go([`${R}fieldcraft`], 0)]).toEqual([false, true, false]);
  });
  it('tal.ranger.ambush-archer (2914): each round anew, also with a thrown weapon, and not once the enemy has activated', () => {
    const t = put(['A...B'], { A: pc([`${R}ambush-archer`]), B: foe() }).start('A').dice([6, 4]).act('attack:0', 'B').end().start('B').end().start('A').free().dice([6, 4]).act('attack:0', 'B');
    expect(lost(t)).toBe(8 + 6);
    t.end().round().start('A').free().dice([6, 4]).act('attack:0', 'B');
    expect(lost(t)).toBe(14 + 8);
    const j = put(['A...B'], { A: pc([`${R}ambush-archer`], {}, ['wpn.javelin'], [2, 2, 0, 0]), B: foe() }).start('A').dice([6, 4]).act('attack:0:thrown', 'B');
    const k = put(['A...B'], { A: pc([], {}, ['wpn.javelin'], [2, 2, 0, 0]), B: foe() }).start('A').dice([6, 4]).act('attack:0:thrown', 'B');
    expect(lost(j) - lost(k)).toBe(2);
  });
  it('tal.ranger.monster-hunter (2915): nothing against a Hero, and 2 more each from the mark and from the hunt', () => {
    const h = put(['A...B'], { A: pc([`${R}monster-hunter`]), B: foe() }).start('A').dice([6, 4]).act('attack:0', 'B');
    expect(lost(h)).toBe(6);
    const w = put(['A...W'], { A: pc([`${R}monster-hunter`, `${R}hunters-mark`]), W: { m: 'mon.dire-wolf', hp: 60, av: 0 } }).start('A').act(MARK, 'W').dice([6, 4]).act('attack:0', 'W');
    const base = put(['A...W'], { A: pc(), W: { m: 'mon.dire-wolf', hp: 60, av: 0 } }).start('A').dice([6, 4]).act('attack:0', 'W');
    expect(base.u('W').hp - w.u('W').hp).toBe(4);
  });
  it('tal.ranger.skirmish-shot (2919): each damaging shot, 2" and no more', () => {
    const t = put(['A...B'], { A: pc([`${R}skirmish-shot`]), B: foe() }).start('A');
    t.stop = true;
    t.dice([6, 4]).act('attack:0', 'B');
    while (t.ask?.point === 'react') t.answer('no');
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 4 });
  });
  const cost = (t: Table, who: string, x: number, y: number): number => legal.reachFor(t.s, t.u(who), 'walk').cost[t.sq(x, y)] / 2;
  it('tal.ranger.trailblazer (2920): an ally diagonally beside you is adjacent, one 2" away is not, and neither is an enemy helped', () => {
    const go = (rows: string[], side = 0): number => { const t = put(rows, { A: pc([`${R}trailblazer`]), C: pc([], { side: side as never }), B: foe() }).start('C'); return cost(t, 'C', 2, 1); };
    expect(go(['A......', '.Cn...B'])).toBe(1);
    expect(go(['.......', 'ACn...B'])).toBe(1);
    expect(go(['.......', '.Cn...B', '.......', '.A.....'])).toBe(2);
    expect(go(['A......', '.Cn...B'], 1)).toBe(2);
  });
  it('tal.ranger.ambusher (2921): gone in the second round, and a melee weapon reaches no farther', () => {
    const t = put(['A' + '.'.repeat(15) + 'B'], { A: pc([`${R}ambusher`]), B: foe() }).start('A'), was = speed(t.s, t.u('A'));
    // A Shortbow carries 12", and 16 squares are 16".
    expect(t.no('attack:0', 'B')).toBeNull();
    t.end().round().set((s) => { s.round = 2; }).start('A');
    expect([!!t.no('attack:0', 'B'), was - speed(t.s, t.u('A'))]).toEqual([true, 4]);
    const m = put(['A..B'], { A: pc([`${R}ambusher`], {}, ['wpn.longsword'], [3, 0, 0, 0]), B: foe() }).start('A');
    expect(m.no('attack:0', 'B')).toBeTruthy();
  });
  const SNARE = `ability:${R}hazard-setter#act.snare`;
  it('tal.ranger.hazard-setter (2922): not at 1.5", one square diagonally off, but at 1"', () => {
    const t = put(['A.....B', '.......', '.......'], { A: pc([`${R}hazard-setter`]), B: foe() }).start('A').act(SNARE, [1, 1]).end().start('B').move(2, 0);
    expect([lost(t), cond(t, 'B', 'immobilized')]).toEqual([0, false]);
    t.dice([10, 4]).move(2, 1);
    expect([lost(t), cond(t, 'B', 'immobilized'), t.left]).toEqual([4 + 3, true, 0]);
  });
  it('tal.ranger.twin-hunt (2926): once per round, and the next ordinary attack is the second of the chain', () => {
    const t = put(['A...B'], { A: pc([`${R}twin-hunt`, `${R}hunters-mark`]), B: foe() }).start('A').act(MARK, 'B').say('Twin Hunt', 'Twin Hunt');
    t.dice([6, 4], [6, 3]).act('attack:0', 'B');
    expect([lost(t), t.u('A').ap, t.left]).toEqual([4 + 2 + 2 + 3 + 2, 7, 0]);
    // Disadvantage of the second attack, not of the third, and no second Twin Hunt.
    t.free().dice([6, 5], [6, 2]).act('attack:0', 'B');
    expect([lost(t), t.u('A').ap, t.left]).toEqual([13 + 4, 6, 0]);
  });
  it("tal.ranger.stalker (2927): the d8 is of the weapon's own type, and AV takes from the sum once", () => {
    const t = put(['A...B', '#....'], { A: pc([`${R}stalker`], { hidden: true }), B: foe({ av: 3 }) }).start('A').dice([6, 2], [6, 4], [8, 6]).act('attack:0', 'B');
    expect(lost(t)).toBe(4 + 2 + 6 - 3);
  });
  it("tal.ranger.predators-patience (2928): a melee attack before it does not use it, and being pushed is not voluntary", () => {
    const slide = kit({ op: 'slide', to: 't0', d: 1, dir: '3' });
    const t = put(['.A...B'], { A: pc([`${R}predators-patience`], { rules: [slide] }), B: foe() }).start('A').act(`ability:${slide}#act.go`, 'A');
    expect(at(t, 'A')).toEqual([2, 0]);
    t.dice([6, 4], [8, 5]).act('attack:0', 'B');
    expect(lost(t)).toBe(4 + 2 + 5);
  });
});

describe('Cleric', () => {
  const MACE = ['wpn.mace'], FLAIL = ['wpn.crushing-flail'], P: Ab = [3, 0, 0, 3];
  it('tal.cleric.healing-hands (2950): 2 for each ally of one Power, and no 2 for an enemy or for you', () => {
    const t = put(['AC', 'D.', '...B'], { A: pc([`${S}healing-hands`], has([HEAL])), C: pc([], { hp: 5 }), D: pc([], { hp: 6 }), B: foe({ hp: 30 }) });
    t.set((s) => { for (const [w, hp] of [['A', 5], ['C', 5], ['D', 6], ['B', 5]] as const) s.units[t.id(w)].hp = hp; });
    t.start('A').dice([20, 12]).act(`power:${HEAL}`, ['C', 'D']).free().dice([20, 12]).act(`power:${HEAL}`, ['A', 'B']);
    expect([t.u('C').hp, t.u('D').hp, t.u('A').hp, t.u('B').hp]).toEqual([10, 11, 8, 8]);
  });
  it("tal.cleric.healing-hands (2950): the Healer's Kit, 1d4 HP for an ally", () => {
    const go = (talents: string[]): number => { const t = put(['AC', '...B'], { A: pc(talents, {}, ['gear.healers-kit']), C: pc([], { hp: 20 }), B: foe() }); t.set((s) => { s.units[t.id('C')].hp = 1; s.units[t.id('C')].hpMax = 40; }); t.start('A').dice([20, 18], [4, 2]).act('item:0', 'C'); return t.u('C').hp; };
    expect([go([]), go([`${S}healing-hands`])]).toEqual([3, 5]);
  });
  it('tal.cleric.wrath-of-faith (2951): an ally whom the same Power heals suffers nothing, and neither does anyone after a miss', () => {
    const t = put(['A...B', 'C....'], { A: pc([`${S}wrath-of-faith`], has([SMITE])), C: pc([], { hp: 20 }), B: foe() });
    t.set((s) => { s.units[t.id('C')].hp = 5; });
    t.start('A').dice([20, 12], [6, 4]).act(`power:${SMITE}`, 'B', 'C');
    expect([lost(t), t.u('C').hp]).toEqual([4 + 2, 8]);
    const m = put(['AB'], { A: pc([`${S}wrath-of-faith`, `${S}blessed-weapon`], {}, MACE, P), B: foe() }).start('A').dice([6, 1]).act('attack:0', 'B', { opts: ['blessed'] });
    expect(lost(m)).toBe(0);
  });
  it('tal.cleric.protective-prayer (2952): 6" and not 7", and two Clerics give 1 and not 2 (500)', () => {
    const go = (rows: string[]): number => { const t = put(rows, { A: pc([`${S}protective-prayer`]), D: pc([`${S}protective-prayer`]), C: pc([], { hp: 20 }), B: pc([], { side: 1 }, ['wpn.longsword'], [3, 0, 0, 0]) }).start('B').dice([10, 5]).act('attack:0', 'C'); return 20 - t.u('C').hp; };
    expect([go(['A.....CB', '', '', '', '', '', '', '', '', '', 'D']), go(['A......CB', '', '', '', '', '', '', '', '', '', 'D']), go(['A.....CB', 'D'])]).toEqual([7, 8, 7]);
  });
  const TURN = `ability:${S}turn-undead#act.turn`;
  it('tal.cleric.turn-undead (2953): a Hero turned into an Undead rolls a SPI Check, and a success is nothing at all', () => {
    const t = put(['A.B....'], { A: pc([`${S}turn-undead`]), B: foe() });
    t.set((s) => { s.units[t.id('B')].tags = [...(s.units[t.id('B')].tags ?? []), 'undead']; });
    t.start('A').dice([20, 19]).act(TURN, 'B');
    expect([at(t, 'B'), cond(t, 'B', 'stunned'), t.left]).toEqual([[2, 0], false, 0]);
  });
  it('tal.cleric.turn-undead (2953): a Boss is not Stunned but shaken (10165)', () => {
    const t = put(['A...W.......'], { A: pc([`${S}turn-undead`]), W: { m: 'mon.captain-veyr-of-the-forsaken' } }).start('A');
t.act(TURN, 'W');
    expect([cond(t, 'W', 'stunned'), at(t, 'W')[0] >= 4]).toEqual([false, true]);
  });
  it('tal.cleric.battle-theurge (2957): never less than with STR, a negative STR is replaced, and no other weapon', () => {
    const go = (ab: Ab, w: string, die: number): number => { const t = put(['AB'], { A: pc([`${S}battle-theurge`], {}, [w], ab), B: foe() }).start('A').dice([die, 3]).act('attack:0', 'B'); return lost(t); };
    expect([go([4, 0, 0, 2], 'wpn.mace', 6), go([1, 0, 0, 4], 'wpn.mace', 6)]).toEqual([7, 7]);
    // A Longsword is slashing.
    expect(go([3, 0, 0, 5], 'wpn.longsword', 10)).toBe(6);
  });
  it('tal.cleric.battle-theurge (2957): with Wrath of Faith, one attack a round is holy and deals 2 more', () => {
    const t = put(['AB'], { A: pc([`${S}battle-theurge`, `${S}wrath-of-faith`], {}, MACE, P), B: foe() }).start('A').dice([6, 3]).act('attack:0', 'B', { opts: ['theurge'] });
    expect(lost(t)).toBe(3 + 3 + 2);
    expect(t.no('attack:0', 'B', { opts: ['theurge'] })).toBeTruthy();
  });
  it('tal.cleric.cleansing-light (2958): one of two conditions, also of a Knocked Out ally, and nobody without one', () => {
    const CL = `ability:${S}cleansing-light#act.cleanse`;
    const t = put(['A.....C', 'D.....B'], { A: pc([`${S}cleansing-light`]), C: pc([], { cond: { slowed: 1, weakened: 1 } }), D: pc(), B: foe() }).start('A');
    expect(t.no(CL, 'D')).toBeTruthy();
    t.say('Weakened').act(CL, 'C');
    expect([cond(t, 'C', 'slowed'), cond(t, 'C', 'weakened'), t.u('A').ap, t.u('A').nrg]).toEqual([true, false, 8, 8]);
  });
  const sweep = (talents: string[], opts: string[] = [], ...more: [number, number][]): [number, number] => {
    const t = put(['.S', 'AC'], { A: pc(talents, {}, FLAIL, P), S: { m: 'mon.basic.skeleton-warrior', hp: 60 }, C: foe() });
    // A Skeleton without AV, and with nothing special about blunt or holy damage.
    t.set((s) => { const u = s.units[t.id('S')]; u.av = 0; u.rules = u.rules.filter((r) => !/vulnerable|resist/i.test(r.r)); });
    t.start('A').say('Sacred Champion').dice([8, 5], [8, 5], ...more).act('attack:0', ['S', 'C'], { opts: ['sweep', ...opts] });
    return [60 - t.u('S').hp, lost(t, 'C')];
  };
  it('tal.cleric.blessed-weapon (2959): in a Sweep the 2 go to the Undead alone, and Wrath of Faith follows only the holy damage', () => {
    const plain = sweep([]), bless = sweep([`${S}blessed-weapon`]), both = sweep([`${S}blessed-weapon`, `${S}wrath-of-faith`]), other = sweep([`${S}wrath-of-faith`, `${S}blessed-weapon`]);
    expect([bless[1] - plain[1], both[1] - plain[1], other[1] - plain[1]]).toEqual([0, 0, 0]);
    expect([bless[0] > plain[0], both[0] > bless[0], other[0]]).toEqual([true, true, both[0]]);
    // All of it holy: the living one suffers the 2 of Wrath of Faith.
    expect(sweep([`${S}blessed-weapon`, `${S}wrath-of-faith`], ['blessed'])[1]).toBe(8 + 2);
  });
  it('tal.cleric.blessed-weapon (2959): against one Undead, an attack that is not made holy deals the 2, and with Wrath of Faith 4', () => {
    const go = (talents: string[]): number => { const t = put(['AW'], { A: pc(talents, {}, MACE, P), W: foe() }); t.set((s) => { s.units[t.id('W')].tags = ['undead']; }); t.start('A').dice([6, 3]).act('attack:0', 'W'); return lost(t, 'W'); };
    expect([go([]), go([`${S}blessed-weapon`]), go([`${S}blessed-weapon`, `${S}wrath-of-faith`])]).toEqual([6, 8, 10]);
  });
  it('tal.cleric.radiant-rebuke (2960): a Power that damages an ally is answered once, for exactly 6"', () => {
    const go = (rows: string[]): Table => put(rows, { A: pc([`${S}radiant-rebuke`]), C: pc([], { hp: 20 }), B: pc([], { side: 1, hp: 60, ...has([BOLT]) }) }).start('B').say('Radiant Rebuke').dice([20, 14], [6, 2], [8, 4]).act(`power:${BOLT}`, 'C');
    const t = go(['A.....B', '...C...']);
    expect([lost(t), t.u('A').ap, t.u('A').nrg, t.u('C').hp]).toEqual([4 + 3, 8, 8, 18]);
    const far = go(['A......B', '...C....']);
    expect([lost(far), far.u('A').ap]).toEqual([0, 9]);
  });
  it('tal.cleric.miracle-worker (2964): not a Prayer that only damages, which does not use it up either', () => {
    const t = put(['A...B', 'C....'], { A: pc([`${S}miracle-worker`], has([SMITE, HEAL, 'pow.divine.purify'])), C: pc([], { hp: 20 }), B: foe() });
    power('pow.divine.purify', { target: [any], do: [{ op: 'damage', to: 't0', roll: '1', type: 'holy' }] });
    const ap = (f: () => void): number => { const was = t.u('A').ap; f(); return was - t.u('A').ap; };
    t.start('A').free();
    const p = db.powers.get('pow.divine.purify'), h = db.powers.get(HEAL);
    t.dice([20, 14]);
    expect(ap(() => t.act('power:pow.divine.purify', 'B'))).toBe((p as unknown as { ap: number }).ap);
    t.free().dice([20, 14]);
    expect(ap(() => t.act(`power:${HEAL}`, 'C'))).toBe(Math.max(1, (h as unknown as { ap: number }).ap - 1));
  });
  it('tal.cleric.final-benediction (2965): a blow that would not have felled the ally does its damage, and you are Stunned all the same', () => {
    const t = put(['AB', '.C'], { A: pc([], { hp: 20 }), B: pc([], { side: 1 }, ['wpn.longsword'], [3, 0, 0, 0]), C: pc([`${S}final-benediction`]) }).start('B').say('Final Benediction').dice([10, 4]).act('attack:0', 'A');
    expect([t.u('A').hp, cond(t, 'C', 'stunned'), t.u('C').nrg]).toEqual([13, true, 4]);
  });
  it('tal.cleric.final-benediction (2965): the other effects of the source stay', () => {
    const hex = kit({ op: 'damage', to: 't0', roll: '9', type: 'necrotic' }, { op: 'cond', to: 't0', c: 'slowed' });
    const t = put(['AB', '.C'], { A: pc([], { hp: 20 }), B: foe({ rules: [hex] }), C: pc([`${S}final-benediction`]) });
    t.set((s) => { s.units[t.id('A')].hp = 4; });
    t.start('B').say('Final Benediction').act(`ability:${hex}#act.go`, 'A');
    expect([t.u('A').hp, cond(t, 'A', 'slowed'), cond(t, 'C', 'stunned')]).toEqual([1, true, true]);
  });
  it('tal.cleric.sacred-champion (2966): in a Sweep 1d10 for the Undead and 1d6 for the living one, and declined, it waits for the next attack', () => {
    const plain = sweep([]), all = sweep([`${S}sacred-champion`], [], [10, 9], [6, 4]);
    expect(all[1] - plain[1]).toBe(4);
    expect(all[0]).toBeGreaterThan(plain[0]);
    const t = put(['AB'], { A: pc([`${S}sacred-champion`], {}, MACE, P), B: foe() }).start('A').dice([6, 3]).act('attack:0', 'B');
    t.free().say('Sacred Champion').dice([6, 3], [6, 3], [6, 5]).act('attack:0', 'B');
    expect(lost(t)).toBe(6 + 6 + 5);
  });
});

describe('The closer: Trailblazer and Blessed Weapon', () => {
  const T = `${R}trailblazer`;
  const cost = (t: Table, who: string, x: number, y: number): number => legal.reachFor(t.s, t.u(who), 'walk').cost[t.sq(x, y)] / 2;
  const ally = (): Who => pc([], { hp: 20 });
  it('tal.ranger.trailblazer (2920): closer: the first 1" is one for the whole activation, over two Moves, and new in the next', () => {
    const t = put(['A.........', '.Cnnnnnn.B'], { A: pc([T]), C: ally(), B: foe() }).start('C');
    expect([cost(t, 'C', 2, 1), cost(t, 'C', 3, 1)]).toEqual([1, 3]);
    t.move(2, 1);
    // Back beside the Ranger, who follows: the inch is used.
    t.set((s) => { s.units[t.id('A')].sq = t.sq(1, 0); });
    expect(cost(t, 'C', 3, 1)).toBe(2);
    t.end().round().start('C');
    expect(cost(t, 'C', 3, 1)).toBe(1);
  });
  it('tal.ranger.trailblazer (2920): the inch is waived only for a step that begins beside the Ranger, and an offered path is priced so', () => {
    const away = put(['A.......', '.C..nn.B'], { A: pc([T]), C: ally(), B: foe() }).start('C');
    expect([cost(away, 'C', 3, 1), cost(away, 'C', 4, 1)]).toEqual([2, 4]);
    const past = put(['..A....', 'C..nn.B'], { A: pc([T]), C: ally(), B: foe() }).start('C');
    expect([cost(past, 'C', 3, 1), cost(past, 'C', 4, 1)]).toEqual([3, 5]);
    // What is offered is what the Move then costs, by way of a square too, and it arrives.
    for (const [t, x, n] of [[away, 4, 4], [past, 4, 5]] as const) {
      const via = legal.path(t.s, t.id('C'), 'walk', t.sq(x, 1), [t.sq(x - 1, 1)])!;
      expect(via.cost / 2).toBe(n);
      t.move(x, 1);
      expect(t.u('C').sq).toBe(t.sq(x, 1));
    }
  });
  it('tal.ranger.trailblazer (2920): closer: two Rangers waive the same inch, and made ground is not waived', () => {
    const two = put(['A.......', '.Cnnn..B', 'D.......'], { A: pc([T]), D: pc([T]), C: ally(), B: foe() }).start('C');
    expect([cost(two, 'C', 2, 1), cost(two, 'C', 3, 1)]).toEqual([1, 3]);
    const made = put(['A.......', '.Cd....B'], { A: pc([T]), C: ally(), B: foe() }).start('C');
    expect(cost(made, 'C', 2, 1)).toBe(2);
  });
  it('tal.ranger.trailblazer (2920): closer: weather-created Difficult Terrain is waived for a diagonal ally, and magical is not', () => {
    const go = (cause?: number): number => {
      const t = put(['A......', '.C....B'], { A: pc([T]), C: ally(), B: foe() });
      t.set((s) => { s.patches.push({ id: 901, cells: [t.sq(2, 1), t.sq(2, 0), t.sq(2, 2)].filter((c) => c < s.map.w * 2), addTags: TAG.difficult, ...(cause ? { cause } : {}) }); s.terrKey += `closer${cause}`; }).start('C');
      return cost(t, 'C', 2, 1);
    };
    expect([go(CAUSE.weather), go()]).toEqual([1, 2]);
  });
  it('tal.ranger.trailblazer (2920): closer: adjacent to any square of a Large Ranger, and not 2" from it', () => {
    const go = (rows: string[], y: number): number => {
      const t = put(rows, { A: pc([T]), C: ally(), B: foe() });
      t.set((s) => { s.units[t.id('A')].sz = 2; }).start('C');
      return cost(t, 'C', 4, y);
    };
    // The Ranger stands on (0, 0) to (1, 1). C is diagonally off its corner at (2, 2), and then 1 square farther.
    const rows = (x: string): string[] => ['A.......', '........', x, '.......B'];
    const near = put(rows('..Cn....'), { A: pc([T]), C: ally(), B: foe() }).set((s) => { s.units[0].sz = 2; }).start('C');
    expect([cost(near, 'C', 3, 2), go(rows('...Cn...'), 2)]).toEqual([1, 2]);
  });

  const FLAIL = ['wpn.crushing-flail'], P: Ab = [3, 0, 0, 3], BL = `${S}blessed-weapon`, W = `${S}wrath-of-faith`, SC = `${S}sacred-champion`;
  const orders = [[BL, W, SC], [BL, SC, W], [W, BL, SC], [W, SC, BL], [SC, BL, W], [SC, W, BL]];
  /** B is an Undead (or what `tags` says), and C is alive. A roll of 5 and STR 3: 8 for each. */
  const duel = (talents: string[], b: Partial<Who> = {}, c: Partial<Who> = {}, tags: [string[], string[]] = [['undead'], []]): Table => {
    const t = put(['.B', 'AC'], { A: pc(talents, {}, FLAIL, P), B: foe({ ap: 0, ...b }), C: foe({ ap: 0, ...c }) });
    return t.set((s) => { s.units[t.id('B')].tags = tags[0]; s.units[t.id('C')].tags = tags[1]; }).start('A');
  };
  const swing = (t: Table, opts: string[] = [], ...more: [number, number][]): [number, number] => {
    const was = [lost(t, 'B'), lost(t, 'C')];
    t.free().dice([8, 5], [8, 5], ...more).act('attack:0', ['B', 'C'], { opts: ['sweep', ...opts] });
    expect(t.left).toBe(0);
    return [lost(t, 'B') - was[0], lost(t, 'C') - was[1]];
  };
  it('tal.cleric.blessed-weapon (2959): closer: 2 for an Undead and for a Fiend, in every attack, and not for the living', () => {
    const t = duel([BL]);
    expect([swing(t), swing(t)]).toEqual([[10, 8], [10, 8]]);
    expect(swing(duel([BL], {}, {}, [['fiend'], ['undead']]))).toEqual([10, 10]);
    expect(swing(duel([BL], {}, {}, [['beast'], []]))).toEqual([8, 8]);
  });
  it('tal.cleric.blessed-weapon (2959): closer: the 2 are holy: AV takes nothing from them, and who is immune to holy damage suffers none', () => {
    expect(swing(duel([BL], { av: 3 }, { av: 3 }))).toEqual([8 - 3 + 2, 8 - 3]);
    expect(swing(duel([BL], { rules: [rule({ mods: [{ q: 'immune', v: 'holy' }] })] }))).toEqual([8, 8]);
    // Made holy, all of it passes AV.
    expect(swing(duel([BL], { av: 3 }, { av: 3 }), ['blessed'])).toEqual([10, 8]);
  });
  it('tal.cleric.blessed-weapon (2959): closer: a Dodge by either leaves the other what they suffer', () => {
    const go = (b: number, c: number): number[] => { const t = duel([BL, W], { ap: b }, { ap: c }).say('react.dodge').dice([8, 5], [8, 5], [20, 19]).act('attack:0', ['B', 'C'], { opts: ['sweep'] }); return [lost(t, 'B'), lost(t, 'C')]; };
    expect([go(1, 0), go(0, 1)]).toEqual([[0, 8], [12, 0]]);
  });
  it('tal.cleric.blessed-weapon (2959): closer: a bow too, holy or not', () => {
    const go = (opts: string[]): number => { const t = put(['A...B'], { A: pc([BL]), B: foe({ av: 3 }) }).set((s) => { s.units[1].tags = ['undead']; }).start('A').dice([6, 4]).act('attack:0', 'B', { opts }); return lost(t); };
    expect([go([]), go(['blessed'])]).toEqual([4 + 2 - 3 + 2, 4 + 2 + 2]);
  });
  it('tal.cleric.wrath-of-faith (2951): closer: with Blessed Weapon in a Sweep, 2 more for whoever suffers holy damage, once each', () => {
    for (const x of [[BL, W], [W, BL]]) expect([swing(duel(x)), swing(duel(x), ['blessed']), swing(duel(x, {}, {}, [['undead'], ['fiend']]))]).toEqual([[12, 8], [12, 10], [12, 12]]);
  });
  it('tal.cleric.sacred-champion (2966): closer: with Blessed Weapon and Wrath of Faith in a mixed Sweep, the living one suffers the 2 of Wrath of Faith as well', () => {
    // Undead: 8, 2, 1d10 of 9, and 2. Living: 8, 1d6 of 4, and 2. The order of the talents changes nothing.
    for (const x of orders) {
      const t = duel(x).say('Sacred Champion');
      expect([x, swing(t, [], [10, 9], [6, 4])]).toEqual([x, [8 + 2 + 9 + 2, 8 + 4 + 2]]);
      // Used for the activation: the next Sweep has none of it, and each mark is gone.
      expect(swing(t)).toEqual([12, 8]);
    }
  });
  it('tal.cleric.sacred-champion (2966): closer: an attack that is holy already has the 2 once, and declined, the living one has none', () => {
    for (const x of orders) {
      expect([x, swing(duel(x).say('Sacred Champion'), ['blessed'], [10, 9], [6, 4])]).toEqual([x, [21, 14]]);
      expect([x, swing(duel(x))]).toEqual([x, [12, 8]]);
    }
  });
  it('tal.cleric.sacred-champion (2966): closer: one target, all three talents, in any order', () => {
    for (const x of orders) for (const [tags, want, die] of [[['undead'], 8 + 2 + 2 + 5, 10], [[], 8 + 2 + 5, 6]] as [string[], number, number][]) {
      const t = duel(x, {}, {}, [tags, []]).say('Sacred Champion').dice([8, 5], [die, 5]).act('attack:0', 'B');
      expect([x, tags, lost(t)]).toEqual([x, tags, want]);
    }
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  const P2: Ab = [3, 0, 0, 3];
  it('tal.cleric.wrath-of-faith (2951, R-77): an area of a Power that hurts one enemy after the other brings the 2 to each of them', () => {
    const g = power('pow.divine.consecrated-ground', { target: [{ t: 'area', shape: { burst: 1 }, range: 12 }], do: [{ op: 'zone', at: 'area', until: 'adventure', name: 'Ground', rule: { name: 'Ground', on: [{ at: 'actStart', who: 'enemy', do: [{ op: 'damage', to: 'it', roll: '1d6', type: 'holy' }] }] } }] });
    const t = put(['A...BC..'], { A: pc([`${S}wrath-of-faith`], has([g])), B: foe(), C: foe() }).start('A');
    t.dice([20, 15]).act(`power:${g}`, { at: [4, 0] } as never).end();
    t.dice([6, 3]).start('B').end(); t.dice([6, 4]).start('C').end();
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([5, 6]);
  });
  it('tal.cleric.wrath-of-faith (2951, R-77): a zone that hurts the same enemy again in a later round brings no second 2, and a new casting does', () => {
    const g = power('pow.divine.consecrated-ground', { target: [{ t: 'area', shape: { burst: 1 }, range: 12 }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'holy' }, { op: 'zone', at: 'area', until: 'adventure', name: 'Ground', rule: { name: 'Ground', on: [{ at: 'actStart', who: 'enemy', do: [{ op: 'damage', to: 'it', roll: '1d6', type: 'holy' }] }] } }] });
    const t = put(['A...B...C'], { A: pc([`${S}wrath-of-faith`], has([g])), B: foe(), C: foe() }).start('A');
    t.dice([20, 15], [6, 1]).act(`power:${g}`, { at: [4, 0] } as never).end();
    expect(lost(t, 'B')).toBe(1 + 2);
    // The casting has given B the 2, and so its zone has not. C comes into the zone later, and has them once.
    t.dice([6, 3]).start('B').end(); expect(lost(t, 'B')).toBe(3 + 3);
    t.set((s) => { s.units[t.id('C')].sq = 5; }); t.dice([6, 4]).start('C').end(); expect(lost(t, 'C')).toBe(4 + 2);
    t.round(); t.dice([6, 4]).start('C').end(); expect(lost(t, 'C')).toBe(6 + 4);
    // Another casting is another Power: both have the 2 again, and only the first zone and the second hurt whoever starts there.
    t.start('A').dice([20, 15], [6, 1]).act(`power:${g}`, { at: [4, 0] } as never);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([6 + 3, 10 + 3]);
  });
  it('tal.cleric.blessed-weapon (2959): "your weapon attacks" are those of a Reaction too, with the choice and the 2 against a Fiend, and a Total Miss deals nothing', () => {
    // 5.5.4: a Reflex Attack rolls with Disadvantage, so two dice.
    const row = (face: number, tags: string[], ...say: string[]): [number, unknown] => { const t = put(['.AB...'], { A: pc([`${S}blessed-weapon`], {}, ['wpn.mace'], P2), B: foe() }); t.set((s) => { s.units[t.id('B')].tags = tags; }); t.start('B').say('reflex', ...say).dice([6, face], [6, 5]).move(5, 0); expect(t.left).toBe(0); return [lost(t, 'B'), t.evs('damage').at(-1)?.type]; };
    expect([row(3, ['fiend'])[0], row(1, ['fiend'])[0]]).toEqual([3 + 3 + 2, 0]);
    expect([row(3, []), row(3, [], 'blessed')]).toEqual([[6, 'blunt'], [6, 'holy']]);
  });
  it('tal.cleric.sacred-champion (2966): "during each activation": once in an enemy\'s with a Reflex Attack, and again in your own', () => {
    const t = put(['.AB...'], { A: pc([`${S}sacred-champion`], {}, ['wpn.mace'], P2), B: foe() }).start('B').say('reflex', 'Sacred Champion').dice([6, 3], [6, 4], [6, 5]).move(3, 0);
    expect([lost(t, 'B'), t.left]).toEqual([3 + 3 + 5, 0]);
    t.end().start('A').free().move(2, 0).say('Sacred Champion').dice([6, 3], [6, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([11 + 3 + 3 + 4, 0]);
    // Not a second time in the same activation: only the two dice of the second attack.
    t.say('Sacred Champion').dice([6, 3], [6, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([21 + 6, 0]);
  });
});

describe('the second sweep', () => {
  const GROUND = 'pow.divine.consecrated-ground', at = { at: [4, 0] } as never;
  /** A zone that hurts whoever starts there, after a first roll of this type, or without one. */
  const lay = (first?: string, id = GROUND): string => power(id, { target: [{ t: 'area', shape: { burst: 1 }, range: 12 }], do: [...(first ? [{ op: 'damage', to: 'area', roll: '1d6', type: first } as Op] : []), { op: 'zone', at: 'area', until: 'adventure', name: id, rule: { name: id, on: [{ at: 'actStart', who: 'enemy', do: [{ op: 'damage', to: 'it', roll: '1d6', type: 'holy' }] }] } }] });
  it('tal.cleric.wrath-of-faith (2951, R-77): two Clerics, each with a zone, have their own 2 each, and a first roll of fire does not use it up', () => {
    const g = lay('fire'), h = lay('fire', HEAL), t = put(['A...B....', 'C........'], { A: pc([`${S}wrath-of-faith`], has([g])), C: pc([`${S}wrath-of-faith`], has([h])), B: foe() });
    t.start('A').dice([20, 15], [6, 2]).act(`power:${g}`, at).end();
    expect(lost(t)).toBe(2);
    t.start('C').dice([20, 15], [6, 2]).act(`power:${h}`, at).end();
    expect(lost(t)).toBe(4);
    t.dice([6, 3], [6, 4]).start('B').end();
    expect([lost(t), t.left]).toEqual([4 + 3 + 2 + 4 + 2, 0]);
    t.round().dice([6, 3], [6, 4]).start('B').end();
    expect([lost(t), t.left]).toEqual([15 + 7, 0]);
  });
  it('tal.cleric.wrath-of-faith (2951, R-77): a zone that has given its 2 leaves the next weapon attack and the next Power their own', () => {
    const g = lay(), t = put(['A...B....'], { A: pc([`${S}wrath-of-faith`], has([g, SMITE])), B: foe() });
    t.start('A').dice([20, 15]).act(`power:${g}`, at).end();
    t.dice([6, 3]).start('B').end();
    expect(lost(t)).toBe(5);
    t.start('A').dice([20, 12], [6, 4]).act(`power:${SMITE}`, 'B');
    expect(lost(t)).toBe(5 + 6);
  });
});
