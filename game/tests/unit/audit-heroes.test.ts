// The independent audit of batch heroes: each printed sheet (16175-17570) in a battle, where a careless reading goes wrong. Every number is worked out from the sheet.
import { beforeAll, describe, expect, it } from 'vitest';
import { legal } from '../../src/engine/index.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { stand } from '../../src/engine/setup.ts';
import { begin } from '../../src/game/battle.ts';
import { makePlan } from '../../src/game/plan.ts';
import type { Db } from '../../src/data/load.ts';
import { conclude } from '../../src/engine/battle.ts';
import { ability, hasCond, maxHp } from '../../src/engine/query.ts';
import { grips } from '../../src/engine/legal.ts';
import { addCond, speed } from '../../src/engine/unit.ts';
import { ready, table, Table, type Who } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready('heroes', 'class-5', 'basic-1'); });
const H = (n: string, x: Partial<Who> = {}): Who => ({ hero: n.includes('.') ? n : `hero.basic.${n}`, ...x });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x }), friend = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...x });
const sword = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], side: 1, rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, ...x });
const archer = (x: Partial<Who> = {}): Who => ({ plain: [0, 3, 0, 0], side: 1, rec: { items: [{ e: 'wpn.shortbow', q: 1 }] }, ...x });
const basic = (rows: string[], who: Record<string, Who>): Table => table({ rows, who, profile: 'basic' });
const learn = (rows: string[], who: Record<string, Who>): Table => table({ rows, who, profile: 'learn' });
const hold = (t: Table, e: string): Table => { const u = t.u('A'), i = u.items.findIndex((x) => x.e === e), g = grips(t.s, u).find((x) => x.h.main === i && Object.keys(x.h).length === 1)!; return t.act('gear', { opts: [g.id] }); };
const lost = (t: Table, who = 'B'): number => maxHp(t.s, t.u(who)) - t.u(who).hp;
const pow = (id: string): string => `power:pow.${id}`;

describe('Learn to Play', () => {
  it('hero.learn.edric (16175): Dodge rolls 1d20 + 1, because the teaching game ignores the DEX Pen of the Brigandine and the shield', () => {
    const t = learn(['AB'], { A: H('hero.learn.edric'), B: sword() });
    // 11 + 1 = 12. Any DEX Pen would make it fail.
    t.start('B').say('react.dodge').dice([10, 5], [20, 11]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.u('A').luck]).toEqual([0, 0]);
  });
  it('hero.learn.mara (16185): Backstab against an enemy Engaged by an ally, once in the activation, and never with the Shortbow', () => {
    const t = learn(['ABC'], { A: H('hero.learn.mara'), B: foe(), C: friend() });
    hold(t.start('A'), 'wpn.dagger').dice([4, 3]).act('attack:0', 'B');
    expect(lost(t)).toBe(3 + 3 + 3);
    // Agile: one die for the second attack.
    t.dice([4, 2]).act('attack:0', 'B');
    expect([lost(t), t.left]).toEqual([9 + 2 + 3, 0]);
  });
  it('hero.learn.varek (16197): the Javelin flies 6" and no farther, and is one weapon', () => {
    const t = learn(['A.....B'], { A: H('hero.learn.varek'), B: foe() }), far = learn(['A......B'], { A: H('hero.learn.varek'), B: foe() });
    hold(far.start('A'), 'wpn.javelin');
    expect(far.no('attack:0:thrown', 'B')).toBeTruthy();
    hold(t.start('A'), 'wpn.javelin').dice([6, 4]).act('attack:0:thrown', 'B');
    expect(lost(t)).toBe(4 + 3);
    expect(t.no('attack:0:thrown', 'B')).toBeTruthy();
  });
  it('hero.learn.senna (16206): Backstab against a Weakened enemy with the Dagger, but not with the Shortbow', () => {
    const w = (rows: string[]): Table => learn(rows, { A: H('hero.learn.senna'), B: foe({ cond: { weakened: true } }) });
    const t = w(['A....B']);
    t.start('A').dice([6, 4]).act('attack:0', 'B');
    expect(lost(t)).toBe(4 + 3);
    const d = w(['AB']);
    hold(d.start('A'), 'wpn.dagger').dice([4, 2]).act('attack:0', 'B');
    expect(lost(d)).toBe(2 + 3 + 3);
  });
});

describe('Basic Mode', () => {
  it('hero.basic.ironscar (16677): Shield Drill does nothing against a ranged attack, and the carried Spear cannot be held', () => {
    const t = basic(['A...B'], { A: H('ironscar'), B: archer() });
    t.start('B').dice([6, 5], [6, 2]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(5 + 3 - 2);
    const i = t.u('A').items.findIndex((z) => z.e === 'wpn.spear');
    expect(grips(t.s, t.u('A')).some((g) => Object.values(g.h).includes(i))).toBe(false);
  });
  it('hero.basic.gallowtusk (16727): Vagabond does not reroll a natural 1 on a Dodge, which is a Reaction', () => {
    const t = basic(['AB'], { A: H('gallowtusk'), B: sword() });
    t.start('B').say('react.dodge').dice([10, 5], [20, 1], [6, 2]).act('attack:0', 'A');
    expect([lost(t, 'A'), hasCond(t.u('A'), 'prone'), t.left]).toEqual([5 + 3 - 2, true, 0]);
  });
  it('hero.basic.blackknife (16593): at 0 HP the Hero is Knocked Out without a Wound, and further damage removes them from the game', () => {
    const t = basic(['AB'], { A: H('blackknife', { hp: 2 }), B: sword() });
    t.start('B').dice([10, 6], [2, 1]).act('attack:0', 'A');
    expect([t.u('A').hp, hasCond(t.u('A'), 'knockedOut'), t.u('A').luck, t.u('A').wounds]).toEqual([0, true, 2, 0]);
    // Advantage against the Prone, and Disadvantage for the second attack: one die (2.4).
    t.dice([10, 6], [2, 1]).act('attack:0', 'A');
    expect(['dead', 'gone']).toContain(t.u('A').at);
  });
  it('hero.basic.blackknife (16759): Determined Resolve has no effect in Basic Mode, so it never asks for a Luck Point', () => {
    const t = basic(['AB'], { A: H('blackknife', { hp: 2 }), B: sword() });
    t.start('B').say('yes').dice([10, 6], [2, 1]).act('attack:0', 'A');
    expect([t.u('A').hp, hasCond(t.u('A'), 'knockedOut'), t.u('A').luck, t.u('A').wounds, t.left]).toEqual([0, true, 2, 0, 0]);
  });
  // RC532 2633: "you may roll 1d6. On 4-6, remain at 1 HP instead."
  it('hero.basic.sootfinger (16800): Pauper rolls once an adventure, so the second blow brings them to 0 HP without a roll', () => {
    const t = basic(['AB'], { A: H('sootfinger', { hp: 2 }), B: sword({ ap: 3 }) });
    t.start('B').say('yes').dice([10, 6], [2, 1], [6, 4]).act('attack:0', 'A');
    expect(t.u('A').hp).toBe(1);
    t.dice([10, 6], [10, 7], [2, 1]).act('attack:0', 'A');
    expect([t.u('A').hp, hasCond(t.u('A'), 'knockedOut'), t.left]).toEqual([0, true, 0]);
  });
  it('hero.basic.hearthbell (16851): Healing Hands adds nothing when the cleric heals themselves, for they are no ally of their own', () => {
    const t = basic(['A....B'], { A: H('hearthbell', { hp: 3 }), B: foe() });
    t.start('A').dice([20, 15], [10, 5]).act(pow('divine.healing-touch'), 'A');
    expect(t.u('A').hp).toBe(3 + 5 + 4);
  });
  it('hero.basic.embervow (16881): Holy Water is neither a Power nor a weapon attack, so Wrath of Faith adds nothing, and the living are unaffected', () => {
    const t = basic(['A...B', '...C.'], { A: H('embervow'), B: { m: 'mon.zombie' }, C: friend() });
    const base = basic(['A...B', '...C.'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'gear.holy-water', q: 1 }] } }, B: { m: 'mon.zombie' }, C: friend() });
    t.start('A').dice([6, 3]).act('item:2', { at: [4, 0] });
    base.start('A').dice([6, 3]).act('item:0', { at: [4, 0] });
    expect(lost(t)).toBeGreaterThan(0);
    expect([lost(t), lost(t, 'C'), t.u('A').items[2].q]).toEqual([lost(base), 0, 1]);
  });
  it("hero.basic.embervow (16875): the Noble's coin reward has no effect in Basic Mode", () => {
    const t = basic(['A...B'], { A: H('embervow'), B: foe() });
    t.run((g) => conclude(g, { winner: 0, grade: 'major', why: 'test', coins: [10, 0], detail: { accounts: [{ coins: 10, items: [], lines: [], cut: 0 }, null] } }));
    expect(t.s.over!.coins[0]).toBe(10);
  });
  it('hero.basic.graveglass (16926): Empower makes four instances for 1 more NRG, and INT is shared out once, not added to each', () => {
    const t = basic(['A.....B'], { A: H('graveglass'), B: foe({ hp: 40 }) });
    t.start('A').dice([20, 4], [4, 1], [4, 1], [4, 1], [4, 1]).act(pow('arcane.arcane-salvo'), 'B', 'B', 'B', 'B', { opts: ['emp:0'] });
    expect([40 - t.u('B').hp, t.u('A').nrg, t.u('A').ap]).toEqual([4 * 3 + 6, 15 - 3, 1]);
  });
  it('hero.basic.starcinder (16969): Masterwork rerolls one natural 1 in a round, and the Ice Ray takes 3" of Speed until the round ends', () => {
    const t = basic(['AB'], { A: H('starcinder'), B: foe() });
    t.start('A').dice([6, 1], [6, 3]).act('attack:0', 'B');
    expect(lost(t)).toBe(3 - 2);
    // The second attack is at Disadvantage: the lower die is a 1, and is not rolled again. A Total Miss.
    t.dice([6, 1], [6, 4]).act('attack:0', 'B');
    expect([lost(t), t.left]).toEqual([1, 0]);
    const i = basic(['A.....B'], { A: H('starcinder'), B: foe() }), was = speed(i.s, i.u('B'));
    i.start('A').dice([20, 10], [10, 4]).act(pow('arcane.ice-ray'), 'B');
    expect([lost(i), was - speed(i.s, i.u('B'))]).toEqual([4 + 5, 6]);
    expect(speed(i.end().round().s, i.u('B'))).toBe(was);
  });
  it('hero.basic.redhand (16999): Rage at 9 of 19 HP, not at 10, and Vicious adds nothing against a foe who stands', () => {
    for (const [hp, more] of [[10, 0], [9, 2]] as const) {
      const t = basic(['AB'], { A: H('redhand', { hp }), B: foe({ hp: 40 }) });
      t.start('A').dice([12, 5]).act('attack:0', 'B');
      expect([hp, 40 - t.u('B').hp]).toEqual([hp, 5 + 1 + 4 + more]);
    }
  });
  it('hero.basic.cairnwrath (17036): Weapon Specialist is for slashing alone and for the first such attack, and Blood Frenzy ends above half', () => {
    const d = basic(['AB'], { A: H('cairnwrath'), B: foe({ hp: 40 }) });
    hold(d.start('A'), 'wpn.dagger').dice([4, 3]).act('attack:0', 'B');
    // The dagger adds DEX +0, and the Hide Cuirass takes 2 from any total that adds DEX (17030).
    expect(40 - d.u('B').hp).toBe(3 + 0 - 2);
    const t = basic(['AB'], { A: H('cairnwrath'), B: foe({ hp: 40 }) });
    t.start('A').dice([10, 5]).act('attack:0', 'B').dice([10, 5], [10, 6]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBe(5 + 3 + 2 + 5 + 3);
  });
  it("hero.basic.thornmere (17074): Hunter's Mark adds 2 to a damaging Power, once in the activation, and the Elven Sickle does not stop a Ritual", () => {
    const t = basic(['A.....B'], { A: H('thornmere'), B: foe() });
    t.start('A').act('ability:tal.ranger.hunters-mark#act.mark', 'B');
    t.dice([20, 12], [8, 4], [20, 15]).act(pow('druidic.thorn-shot'), 'B');
    expect(lost(t)).toBe(4 + 1 + 2);
    t.dice([20, 12], [8, 4], [20, 15]).act(pow('druidic.thorn-shot'), 'B');
    expect([lost(t), t.u('A').nrg, t.u('A').ap]).toEqual([7 + 5, 0, 1]);
    const s = basic(['A.....B'], { A: H('thornmere'), B: foe() });
    hold(s.start('A'), 'wpn.sickle');
    expect([s.u('A').ap, s.no(pow('druidic.thorn-shot'), 'B')]).toEqual([2, null]);
  });
  it('hero.basic.galefletch (17113): Ambush Archer adds nothing against an enemy who has activated, and no effect puts the elf to sleep', () => {
    const t = basic(['A.....B'], { A: H('galefletch'), B: foe() });
    t.start('B').end().start('A').dice([6, 3]).act('attack:0', 'B');
    expect(lost(t)).toBe(3 + 3);
    const l = basic(['AB'], { A: H('nightloom'), B: H('galefletch', { side: 1 }) });
    l.start('A').free().act(`${pow('arcane.lull')}@anc.deep-elf.deep-elf-magic#act.cast`, 'B');
    expect(hasCond(l.u('B'), 'sleeping')).toBe(false);
  });
  it('hero.basic.oathscale (17132): a Breath Weapon whose SPI Check fails harms nobody and is spent, and fire is halved for the user', () => {
    const t = basic(['AB'], { A: H('oathscale'), B: H('ashborn', { side: 1 }) });
    // 9 + 2 = 11.
    t.start('A').dice([20, 9]).act('ability:anc.drakeblood.breath-weapon#act.line', { at: [0, 0], dir: 3 });
    expect([lost(t), t.u('A').ap, t.left]).toEqual([0, 1, 0]);
    t.end().start('B').dice([20, 15], [4, 3]).act(pow('sorcery.ember-pulse'), 'A');
    // 3, and 1 of Burning Soul, halved.
    expect(lost(t, 'A')).toBe(2);
  });
  it('hero.basic.dawnwarden (17178): the Targe Blocks for d4 + 1 against a melee attack and d4 against an arrow, and Headlong Rush wants 4" in a straight line', () => {
    const m = basic(['AB'], { A: H('dawnwarden'), B: sword() });
    m.start('B').say('react.block').dice([10, 7], [6, 2], [4, 2]).act('attack:0', 'A');
    expect(lost(m, 'A')).toBe(7 + 3 - 2 - 3);
    const r = basic(['A...B'], { A: H('dawnwarden'), B: archer() });
    r.start('B').say('react.block').dice([6, 5], [6, 2], [4, 2]).act('attack:0', 'A');
    expect(lost(r, 'A')).toBe(5 + 3 - 2 - 2);
    const t = basic(['A....B'], { A: H('dawnwarden'), B: foe() });
    t.start('A').say('yes').move(4, 0).dice([6, 3], [6, 2]).act('attack:0', 'B'); // RC532 441: the extra die is asked for.
    expect(lost(t)).toBe(3 + 2 + 2);
    const s = basic(['A...B'], { A: H('dawnwarden'), B: foe() });
    s.start('A').move(3, 0).dice([6, 3]).act('attack:0', 'B');
    expect(lost(s)).toBe(3 + 2);
  });
  it('hero.basic.mossgrave (17218): the Wolf bites for 1d6 + SPI and 2 more beside an ally, casts no Ritual, and there is no Wild Shape after a Tier 1 Ritual', () => {
    const t = basic(['ABC'], { A: H('mossgrave'), B: foe(), C: friend() });
    t.start('A').act('ability:tal.druid.wild-shape#act.wolf').dice([6, 3]).act('nat:tal.druid.wild-shape.wolf.bite', 'B');
    expect(lost(t)).toBe(3 + 4 + 2);
    expect(t.no(pow('druidic.pebble-ward'), 'A')).toBeTruthy();
    const c = basic(['A...B'], { A: H('mossgrave'), B: foe() });
    c.start('A').dice([20, 15]).act(pow('druidic.ironbark'), 'A');
    expect(c.no('ability:tal.druid.wild-shape#act.wolf')).toBeTruthy();
    // A Minor Ritual is Tier 0, and forbids nothing.
    const m = basic(['A...B'], { A: H('mossgrave'), B: foe() });
    m.start('A').dice([20, 15]).act(pow('druidic.pebble-ward'), 'A');
    expect(m.no('ability:tal.druid.wild-shape#act.wolf')).toBeNull();
  });
  it('hero.basic.furrowroot (17248): the Sling must be reloaded for 1 AP, and Thornwhip works once in an activation', () => {
    const t = basic(['A.....B'], { A: H('furrowroot'), B: foe() });
    t.start('A').dice([4, 3]).act('attack:1', 'B');
    expect(lost(t)).toBe(3 + 1);
    expect(t.no('attack:1', 'B')).toBeTruthy();
    t.act('reload:1');
    expect([t.no('attack:1', 'B'), t.u('A').ap]).toEqual([null, 1]);
    const w = basic(['A.....B'], { A: H('furrowroot'), B: foe({ hp: 40 }) });
    w.start('A').dice([6, 4]).act('ability:tal.druid.thornwhip#act.lash', 'B');
    expect(w.no('ability:tal.druid.thornwhip#act.lash', 'B')).toBeTruthy();
  });
  it('hero.basic.thoughtwake (17299): Observant rolls a Spot Check with two dice, and Telekinetic Push collides for 1d8 + INT psychic damage', () => {
    const t = basic(['A....B'], { A: H('thoughtwake'), B: foe({ hidden: true }) });
    t.start('A').dice([20, 3], [20, 15]).act('spot', 'B');
    expect(hasCond(t.u('B'), 'hidden')).toBe(false);
    const p = basic(['######', 'A.B..#', '######'], { A: H('thoughtwake'), B: foe() });
    p.start('A').dice([20, 10], [8, 3]).act(pow('psychic.telekinetic-push'), 'B');
    expect([p.u('B').sq, lost(p)]).toEqual([p.sq(4, 1), 3 + 4]);
  });
  it('hero.basic.gnawthought (17333): a given potion brings back a Knocked Out ally on a diagonal, never an enemy or oneself, and the two are used up', () => {
    const t = basic(['A....', 'BC...', '.....'], { A: H('gnawthought'), B: foe({ hp: 5 }), C: friend({ hp: 0 }) }), give = 'ability:hero.basic.gnawthought#act.give';
    t.start('A');
    expect([t.no(give, 'B'), t.no(give, 'A')].map(Boolean)).toEqual([true, true]);
    t.dice([6, 2]).act(give, 'C');
    expect([t.u('C').hp, hasCond(t.u('C'), 'knockedOut'), t.u('A').items[3].q]).toEqual([2, false, 1]);
    t.dice([6, 6]).act(give, 'C');
    expect([t.u('C').hp, t.u('A').ap]).toEqual([8, 1]);
    expect(t.no(give, 'C')).toBeTruthy();
  });
  it('hero.basic.gnawthought (17333): only their own sheet has the button, and another Ratkin with a potion gives it by using it (R-88)', () => {
    const t = basic(['AC...B'], { A: { plain: [0, 0, 0, 0], rules: ['anc.ratkin.teeth'], rec: { items: [{ e: 'pot.t1.healing-potion', q: 1 }] } }, C: friend({ hp: 2 }), B: foe() });
    t.start('A');
    expect(t.no('ability:hero.basic.gnawthought#act.give', 'C')).toBeTruthy();
    expect(t.dice([6, 3]).act('item:0', 'C').u('C').hp).toBe(5);
  });
  it('hero.basic.ashborn (17363): Dark Devotion restores 2 HP for a kill, once a round, and Burning Soul burns with the Club too', () => {
    const t = basic(['BAC', '..D'], { A: H('ashborn', { hp: 5 }), B: foe({ hp: 1 }), C: foe({ hp: 1 }), D: foe() });
    t.start('A').say('yes').dice([4, 3]).act('attack:0', 'B'); // RC532 2601: "you may restore up to 2 HP to yourself".
    expect([t.u('B').hp, t.u('A').hp]).toEqual([0, 7]);
    t.dice([4, 3], [4, 3]).act('attack:0', 'C');
    expect([t.u('C').hp, t.u('A').hp]).toEqual([0, 7]);
    const c = basic(['AB'], { A: H('ashborn'), B: foe() });
    c.start('A').dice([4, 3]).act('attack:0', 'B');
    expect(lost(c)).toBe(3 - 1 + 1);
  });
  it('hero.basic.stormcrook (17407): Infernal Grace spares the first Blood Price of a round and not the second, and each Jolt pushes 1"', () => {
    const t = basic(['AB.....'], { A: H('stormcrook'), B: foe({ hp: 40 }) });
    t.start('A').say('yes').dice([20, 2], [6, 4]).act(pow('sorcery.crackling-jolt'), 'B'); // RC532 3206: "you may reduce that HP loss by 2".
    expect([t.u('A').hp, 40 - t.u('B').hp, t.u('B').sq]).toEqual([11, 4 + 4, t.sq(2, 0)]);
    t.dice([20, 2], [6, 4]).act(pow('sorcery.crackling-jolt'), 'B');
    expect([t.u('A').hp, t.u('A').nrg, t.u('B').sq]).toEqual([10, 9 - 4, t.sq(3, 0)]);
  });
  it("hero.basic.silkshade (17445): Performer takes 1 off the victim's next attack alone", () => {
    const t = basic(['AB'], { A: H('silkshade'), B: sword({ hp: 40 }) });
    t.start('A').say('yes').dice([4, 2]).act('attack:0', 'B').end(); // RC532 2545: "you may reduce the final damage dealt to each target by that enemy's next attack this round by 1".
    expect(40 - t.u('B').hp).toBe(2 + 2);
    t.start('B').dice([10, 2], [2, 1]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(2 + 3 - 1 - 1);
    t.dice([10, 2], [10, 4], [2, 1]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(3 + 4);
  });
  it('hero.basic.nightloom (17477): Lull is cast with INT 2, costs the only Luck Point, and works once a round; standing up is free', () => {
    const lull = `${pow('arcane.lull')}@anc.deep-elf.deep-elf-magic#act.cast`, t = basic(['AB'], { A: H('nightloom', { luck: 1, cond: { prone: true } }), B: foe() });
    t.start('A').act('stand');
    expect(t.u('A').ap).toBe(3);
    // 10 + 2 = 12.
    t.dice([20, 10], [20, 3]).act(lull, 'B');
    expect([hasCond(t.u('B'), 'sleeping'), t.u('A').luck, t.u('A').ap]).toEqual([true, 0, 2]);
    expect(t.no(lull, 'B')).toBeTruthy();
    // 9 + 2 = 11 fails.
    const f = basic(['AB'], { A: H('nightloom'), B: foe() });
    f.start('A').dice([20, 9]).act(lull, 'B');
    expect([hasCond(f.u('B'), 'sleeping'), f.left]).toEqual([false, 0]);
  });
  it('hero.basic.crowwick (17534): Force Push against a wall deals 1d4 + INT, and the Halfling is never Frightened', () => {
    const t = basic(['####', 'A.B#', '####'], { A: H('crowwick'), B: foe() });
    t.start('A').dice([20, 12], [4, 3]).act(pow('arcane.force-push'), 'B');
    expect([lost(t), t.u('A').nrg, t.u('A').ap]).toEqual([3 + 2, 5, 1]);
    expect([ability(t.s, t.u('A'), 'INT'), maxHp(t.s, t.u('A'))]).toEqual([2, 9]);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'frightened', {}); });
    expect(hasCond(t.u('A'), 'frightened')).toBe(false);
  });
  it('hero.basic.gildmirror (17563): Tumble passes through an enemy for the Shift action and may not end on them', () => {
    const t = basic(['AB..', '####'], { A: H('gildmirror'), B: foe() });
    t.start('A');
    expect(() => t.shift(1, 0)).toThrow();
    t.shift(2, 0);
    expect([t.u('A').sq, t.u('A').ap]).toEqual([t.sq(2, 0), 2]);
  });
  // 17555: the Rapier "does not count as metal for the restrictions in 8.2", and the metal Sickle is carried.
  it('hero.basic.gildmirror (17555): the Hero begins with their Cantrips at hand, for the Elven Rapier is not metal (engine)', () => {
    const t = basic(['AB'], { A: H('gildmirror'), B: foe() });
    expect(t.start('A').no(pow('arcane.false-footing'), 'B')).toBeNull();
  });
});

describe('the Scroll of Minor Illusion', () => {
  const S = 'scr.arcane.basic.scroll-of-minor-illusion (17525)';
  it(`${S}: one roll is spoiled, a Spot Check or a ranged attack, whichever comes first`, () => {
    const t = basic(['A....B'], { A: H('crowwick'), B: archer() });
    t.start('A').dice([20, 15]).act('item:2', [5, 0]).end().run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden', {}); });
    t.start('B').dice([20, 17], [20, 13]).act('spot', 'A');
    expect(t.left).toBe(0);
    t.dice([6, 4], [2, 1]).act('attack:0', 'A');
    expect([t.left, lost(t, 'A')]).toEqual([0, 4 + 3 - 1]);
  });
  it(`${S}: a melee attack from beside the point and a ranged attack of an ally use nothing up`, () => {
    const t = basic(['A...B', 'E...D', 'C....'], { A: H('crowwick'), B: archer(), C: archer({ side: 0 }), D: foe(), E: sword() });
    t.start('A').dice([20, 15]).act('item:2', [2, 0]).end();
    t.start('E').dice([10, 2], [2, 1]).act('attack:0', 'A').end();
    t.start('C').dice([6, 3]).act('attack:0', 'D').end();
    t.start('B').dice([6, 5], [6, 2], [2, 1]).act('attack:0', 'A');
    expect(t.left).toBe(0);
  });
  it(`${S}: the edges: 3" from the point is within it, 4" is not, and the point is at most 6" away`, () => {
    for (const [x, dice] of [[3, 2], [2, 1]] as const) {
      const t = basic(['A.....B'], { A: H('crowwick'), B: archer() });
      t.start('A').dice([20, 15]).act('item:2', [x, 0]).end();
      t.start('B').dice(...(dice === 2 ? [[6, 5], [6, 4]] as [number, number][] : [[6, 4]] as [number, number][]), [2, 1]).act('attack:0', 'A');
      expect([x, t.left, lost(t, 'A')]).toEqual([x, 0, 4 + 3 - 1]);
    }
    const f = basic(['A.......B'], { A: H('crowwick'), B: foe() });
    f.start('A');
    expect([f.no('item:2', [6, 0]), Boolean(f.no('item:2', [7, 0]))]).toEqual([null, true]);
  });
  it(`${S}: the distraction is gone when the round ends`, () => {
    const t = basic(['A....B'], { A: H('crowwick'), B: archer() });
    t.start('A').dice([20, 15]).act('item:2', [4, 0]).end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  // 17525: "This is an Arcane scroll: make an INT Casting Check against 12". A Trickster has access to Arcane Spells, so it is one die.
  it(`${S}: a natural 1 also rolls on Arcane Mishaps (engine)`, () => {
    const t = basic(['A....B'], { A: H('crowwick', { luck: 0 }), B: archer() });
    // 3 is the Wild Spark: the Power fails, and nothing more. One die of the Check, for a Trickster has access to Arcane Spells.
    t.start('A').dice([20, 1], [6, 3, 'Arcane Mishap']).act('item:2', [4, 0]);
    expect([t.left, t.s.zones.length, t.u('A').items[2].q]).toEqual([0, 0, 0]);
  });
});

describe('the closing audit', () => {
  /** The Courier's Strongbox with the Traps variant, and this Hero 1" from the Strongbox, with no Monster about. */
  const beside = (hero: string): [Table, string] => {
    const ids = [`hero.basic.${hero}`, 'hero.basic.ironscar'], r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 2, seed: 5, variants: ['auto-setup', 'traps'], parties: [{ ids }, { ids: ['hero.basic.gallowtusk', 'hero.basic.redhand'] }] }));
    const u = r.state.units.find((x) => x.key === `hero:${ids[0]}`)!, t = new Table(r.state, { A: u.id }), o = t.s.objs.find((x) => x.key === 'sb')!;
    t.set((s) => {
      s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask!.title = 'idle';
      for (const x of s.units) if (x.kind === 'monster') x.at = 'gone';
      const w = s.map.w;
      for (let q = 0; q < w * s.map.h; q++) if (distHalf(w, q, 1, o.sq, 1) === 2 && s.map.type[q] === 0 && !s.units.some((x) => x.at === 'in' && x.sq === q)) { stand(s, s.units[u.id], q); return; }
      throw new Error('no square');
    });
    return [t, `interact:${o.id}:variant.traps#act.`];
  };
  for (const [hero, line, int] of [['blackknife', 16769, 1], ['sootfinger', 16807, 1], ['nightloom', 17489, 2]] as const) {
    it(`hero.basic.${hero} (${line}): Lockpicks give Advantage on the INT Check that inspects a trapped marker, and none on Remove Trap`, () => {
      const [t, b] = beside(hero);
      t.start('A').dice([20, 3], [20, 15]).act(`${b}look`);
      expect([t.left, t.evs('check').at(-1)]).toMatchObject([0, { nat: 15, total: 15 + int }]);
      t.dice([20, 19]).act(`${b}remove`);
      expect([t.left, t.evs('check').at(-1)]).toMatchObject([0, { nat: 19 }]);
    });
    it(`hero.basic.${hero} (${line}): without the Lockpicks the marker is inspected with one die`, () => {
      const [t, b] = beside(hero);
      t.set((s) => { const u = s.units[t.id('A')]; u.items.find((x) => x.e === 'gear.lockpicks')!.q = 0; }).start('A').dice([20, 15]).act(`${b}look`);
      expect(t.left).toBe(0);
    });
  }
  it('hero.basic.blackknife (16769): a Hero whose sheet has no Lockpicks inspects a marker with one die', () => {
    const [t, b] = beside('cairnwrath');
    t.start('A').dice([20, 15]).act(`${b}look`);
    expect(t.left).toBe(0);
  });

  it('hero.basic.gnawthought (17333): no other Ratkin has the button at all, and no other Hero with a potion', () => {
    for (const w of [{ plain: [0, 0, 0, 0], rules: ['anc.ratkin.teeth'], rec: { items: [{ e: 'pot.t1.healing-potion', q: 1 }] } }, H('oathscale')] as Who[]) {
      const t = basic(['AC...B'], { A: w, C: friend({ hp: 2 }), B: foe() });
      t.start('A');
      expect(legal.actions(t.s, t.id('A')).filter((x) => x.id.includes('act.give'))).toEqual([]);
    }
  });
  it('hero.basic.gnawthought (17333): a potion restores no more than Max HP, needs 1 AP, and leaves the acid flasks alone', () => {
    const t = basic(['AC...B'], { A: H('gnawthought'), C: friend({ hp: 18 }), B: foe() }), give = 'ability:hero.basic.gnawthought#act.give';
    t.start('A').dice([6, 6]).act(give, 'C');
    expect([t.u('C').hp, t.u('A').items.map((i) => i.q)]).toEqual([20, [1, 1, 2, 1]]);
    t.set((s) => { s.units[t.id('A')].ap = 0; });
    expect(t.no(give, 'C')).toMatch(/AP/);
  });
  it('hero.basic.gnawthought (17338): Mind Spear adds 3 to the psychic damage of a Power, and nothing to the Dagger or the acid', () => {
    const t = basic(['AB'], { A: H('gnawthought'), B: foe({ hp: 40 }) });
    t.start('A').dice([20, 15], [6, 2]).act(pow('psychic.mind-needle'), 'B');
    expect(40 - t.u('B').hp).toBe(2 + 3);
    // 1d6 + INT, and any target that is no Monster makes an INT Check.
    t.dice([20, 15], [6, 2], [20, 15]).act(pow('psychic.neural-jolt'), 'B');
    expect(40 - t.u('B').hp).toBe(5 + 2 + 3 + 3);
    t.dice([4, 2]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBe(13 + 2 + 2);
    const a = basic(['A...B'], { A: H('gnawthought'), B: foe() });
    a.start('A').dice([6, 2]).act('item:2', { at: [4, 0] });
    expect(lost(a)).toBe(2);
  });
  it('hero.basic.thoughtwake (17300): Mental Shield takes 6 from the whole psychic Power for 1 AP, and is not offered against a sword', () => {
    const t = basic(['A...B'], { A: H('thoughtwake'), B: H('gnawthought', { side: 1 }) });
    // 5 + INT 3 + Mind Spear 3 - 6, and the INT Check is made all the same.
    t.start('B').say('Mental Shield').dice([20, 15], [6, 5], [20, 15]).act(pow('psychic.neural-jolt'), 'A');
    expect([lost(t, 'A'), t.u('A').ap, t.left]).toEqual([5, 2, 0]);
    const s = basic(['AB'], { A: H('thoughtwake'), B: sword() });
    s.start('B').say('Mental Shield').dice([10, 2], [2, 1]).act('attack:0', 'A');
    expect([lost(s, 'A'), s.u('A').ap]).toEqual([2 + 3 - 1, 3]);
  });

  for (const [hero, line] of [['crowwick', 17529], ['gildmirror', 17562]] as const) {
    it(`hero.basic.${hero} (${line}): Practised Vanishing hides 2" from an enemy and stays Hidden there, until they are Engaged, and nobody hides without Cover`, () => {
      const t = basic(['A....B', '.c....'], { A: H(hero), B: foe() });
      expect(t.start('A').no('hide')).toBeTruthy();
      t.move(1, 1).act('hide');
      expect(hasCond(t.u('A'), 'hidden')).toBe(true);
      t.end().start('B').move(3, 1);
      expect(hasCond(t.u('A'), 'hidden')).toBe(true);
      t.move(2, 1);
      expect(hasCond(t.u('A'), 'hidden')).toBe(false);
      t.end().start('A');
      expect(t.no('hide')).toBeTruthy();
    });
  }
  it('hero.basic.crowwick (17531): Smoke and Mirrors Shifts 2" after a cast Spell and hides in Cover, once a round', () => {
    const t = basic(['BA.c.....', '.........'], { A: H('crowwick', { luck: 0 }), B: foe({ hp: 40, ap: 0 }) });
    t.start('A').stop = true;
    t.dice([20, 15]).act(pow('arcane.false-footing'), 'B');
    t.answer(t.ask!.options.find((o) => o.id === 'yes' || o.label.includes('Smoke and Mirrors'))!.id);
    t.decide({ n: t.ask!.n, act: { k: 'shift', path: [[t.sq(2, 0), 'w'], [t.sq(3, 0), 'w']] } } as never);
    expect([t.u('A').sq, hasCond(t.u('B'), 'prone'), hasCond(t.u('A'), 'hidden'), t.u('A').ap]).toEqual([t.sq(3, 0), true, true, 2]);
    // The second Spell of the round asks nothing: the next question is what to do next.
    t.dice([20, 15]).act(pow('arcane.stage-smoke'), [6, 0]);
    expect([t.ask!.point, t.s.zones.length, t.left]).toEqual(['act', 1, 0]);
  });
  it('hero.basic.crowwick (17531): a failed casting brings no Smoke and Mirrors, and a Cantrip costs 1 AP without Sleight of Spell', () => {
    const t = basic(['BA.c.'], { A: H('crowwick', { luck: 0 }), B: foe() });
    t.start('A').say('Smoke and Mirrors').dice([20, 2]).act(pow('arcane.false-footing'), 'B');
    expect([t.u('A').sq, t.u('A').ap, hasCond(t.u('B'), 'prone')]).toEqual([t.sq(1, 0), 2, false]);
  });
  it('hero.basic.crowwick (17534): Empower costs 1 more NRG, Pushes 4", and never harms without a Collision', () => {
    const t = basic(['A.B.......'], { A: H('crowwick'), B: foe() });
    t.start('A').dice([20, 12]).act(pow('arcane.force-push'), 'B', { opts: ['emp:0'] });
    expect([t.u('B').sq, t.u('A').nrg, t.u('A').ap, lost(t), t.left]).toEqual([t.sq(6, 0), 7 - 3, 1, 0, 0]);
  });
  it('hero.basic.gildmirror (17564): the first Cantrip of each activation costs 0 AP, Grease is none, and the second costs 1', () => {
    const t = basic(['AB..........', '............', '............'], { A: H('gildmirror'), B: foe({ hp: 40 }) }), shard = (): Table => t.dice([20, 15], [6, 2]).act(pow('arcane.glamour-shard'), 'B');
    t.start('A').dice([20, 15]).act(pow('arcane.grease'), { at: [8, 1] });
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([2, 6]);
    expect([shard().u('A').ap, 40 - t.u('B').hp]).toEqual([2, 2 + 3]);
    expect(shard().u('A').ap).toBe(1);
    t.end().round().start('A');
    expect([shard().u('A').ap, t.u('A').nrg]).toEqual([3, 6]);
  });
  it('hero.basic.gildmirror (17570): Static Field deals 1d4 + INT, and who fails the INT Check has no Reaction', () => {
    for (const [die, none] of [[11, true], [12, false]] as const) {
      const t = basic(['AB'], { A: H('gildmirror'), B: sword() });
      t.start('A').dice([20, 15], [4, 2], [20, die]).act(pow('arcane.static-field'), 'B');
      expect(lost(t)).toBe(2 + 3);
      t.say('react.dodge').dice([8, 2], ...(none ? [] : [[20, 15]] as [number, number][])).act('attack:0', 'B');
      expect([t.left, lost(t)]).toEqual([0, none ? 5 + 2 + 2 : 5]);
    }
  });
  it('hero.basic.gildmirror (17547): Gnome Cunning rolls the SPI Check against Lull with Advantage', () => {
    const t = basic(['AB'], { A: H('gildmirror'), B: H('nightloom', { side: 1 }) });
    t.start('B').dice([20, 15], [20, 3], [20, 14]).act(`${pow('arcane.lull')}@anc.deep-elf.deep-elf-magic#act.cast`, 'A');
    expect([t.left, hasCond(t.u('A'), 'sleeping')]).toEqual([0, false]);
  });
  it('hero.basic.gildmirror (17558): with the metal Sickle in hand no Cantrip can be cast (5271)', () => {
    const t = basic(['AB'], { A: H('gildmirror'), B: foe() });
    hold(t.start('A'), 'wpn.sickle');
    expect(t.no(pow('arcane.false-footing'), 'B')).toMatch(/metal/i);
  });

  const S = 'scr.arcane.basic.scroll-of-minor-illusion (17525)';
  it(`${S}: no NRG is needed, and a second scroll waits for the next round`, () => {
    const t = basic(['A....B'], { A: H('crowwick', { nrg: 0 }), B: foe() });
    t.set((s) => { s.units[t.id('A')].items[2].q = 2; }).start('A').dice([20, 10]).act('item:2', [4, 0]);
    expect([t.u('A').nrg, t.u('A').ap, t.u('A').items[2].q, t.s.zones.length]).toEqual([0, 2, 1, 1]);
    expect(t.no('item:2', [4, 0])).toBeTruthy();
    t.end().round().start('A');
    expect(t.no('item:2', [4, 0])).toBeNull();
  });
  it(`${S}: 9 + 2 fails, destroys the scroll, and distracts nobody, and no Mishap is rolled`, () => {
    const t = basic(['A....B'], { A: H('crowwick', { luck: 0 }), B: archer() });
    t.start('A').dice([20, 9]).act('item:2', [4, 0]).end();
    expect([t.left, t.u('A').items[2].q, t.s.zones.length]).toEqual([0, 0, 0]);
    t.start('B').dice([6, 4], [2, 1]).act('attack:0', 'A');
    expect(t.left).toBe(0);
  });
  it(`${S}: an enemy's Power uses nothing up, and a thrown weapon is a ranged attack`, () => {
    const t = basic(['A....B', '.....C'], { A: H('crowwick'), B: H('hearthbell', { side: 1 }), C: { plain: [3, 3, 0, 0], side: 1, rec: { items: [{ e: 'wpn.javelin', q: 1 }] } } });
    t.start('A').dice([20, 15]).act('item:2', [4, 0]).end();
    t.start('B').dice([20, 15], [4, 2]).act(pow('divine.sacred-spark'), 'A').end();
    t.start('C').dice([6, 5], [6, 2], [2, 1]).act('attack:0:thrown', 'A');
    expect([t.left, lost(t, 'A')]).toEqual([0, 2 + 2 + 3 - 1]);
  });
});

describe('the second sweep', () => {
  it("hero.basic.blackknife (16774, 16775): Finesse Strike turns a 3 of the Dagger into a Critical Hit, and Backstab adds DEX to the activation's first melee attack alone", () => {
    const t = basic(['ABC'], { A: H('blackknife'), B: foe({ hp: 40 }), C: friend() });
    t.start('A').say('yes').dice([4, 3], [4, 2]).act('attack:0', 'B');
    // 4 and 2 of the bonus die, +3 DEX, and +3 of Backstab.
    expect([40 - t.u('B').hp, t.left]).toEqual([12, 0]);
    // Agile: one die, a 2 that Finesse Strike makes a 3, which is no Critical Hit.
    t.dice([4, 2]).act('attack:0', 'B');
    expect([40 - t.u('B').hp, t.left]).toEqual([12 + 3 + 3, 0]);
  });
  it('hero.basic.sootfinger (16796): Vicious Opportunist adds 1 at exactly half of the Max HP and nothing above it, and the second attack with the Rapier is one die', () => {
    for (const [hp, more] of [[10, 1], [11, 0]] as const) {
      const t = basic(['AB'], { A: H('sootfinger'), B: foe({ hp }) });
      t.start('A').dice([8, 2]).act('attack:0', 'B');
      expect([hp, hp - t.u('B').hp]).toEqual([hp, 2 + 4 + more]);
      const now = t.u('B').hp;
      t.dice([8, 1], [8, 1]).free().set((s) => { s.units[t.id('B')].hp = 11; }).dice([8, 2]).act('attack:0', 'B');
      expect([11 - t.u('B').hp, t.left, now > 0]).toEqual([6, 0, true]);
    }
  });
  it("hero.basic.embervow (16888, 16873): Sacred Flame costs 2 NRG and has the 2 of Wrath of Faith once, Sign of Warding gives 1 AV once, and the Noble's Luck is 1", () => {
    const t = basic(['A...B'], { A: H('embervow'), B: sword({ hp: 40 }) });
    expect(t.u('A').luck).toBe(1);
    t.start('A').dice([20, 15], [10, 5]).act(pow('divine.sacred-flame'), 'B');
    expect([40 - t.u('B').hp, t.u('A').nrg, t.u('A').ap]).toEqual([5 + 4 + 2, 7, 2]);
    const w = basic(['AB'], { A: H('embervow'), B: sword() });
    w.start('A').dice([20, 15]).act(pow('divine.sign-of-warding'), 'A').end();
    w.start('B').dice([10, 2], [3, 1]).act('attack:0', 'A');
    expect([lost(w, 'A'), w.u('A').nrg]).toEqual([2 + 3 - 1 - 1, 9]);
    w.dice([10, 4], [10, 4], [3, 1]).act('attack:0', 'A');
    expect(lost(w, 'A')).toBe(3 + 4 + 3 - 1);
  });
  it('hero.basic.thornmere (17073, 17063): Keen Shot turns a 5 of the Shortbow into a Critical Hit, and Scout ignores the first 1" of additional cost in each Move', () => {
    const t = basic(['A.....B'], { A: H('thornmere'), B: foe({ hp: 40 }) });
    t.start('A').say('yes').dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([40 - t.u('B').hp, t.left]).toEqual([6 + 3 + 3, 0]);
    const m = basic(['Add.....B'], { A: H('thornmere'), B: foe() });
    // Speed 5": two squares of Difficult Terrain cost 4", less 1". 2" are left, and not 3".
    expect(() => { m.start('A').move(5, 0); }).toThrow();
    m.move(4, 0);
    expect(m.u('A').sq).toBe(m.sq(4, 0));
  });
  it('hero.basic.dawnwarden (17186, 17184): Smite is for the next melee damage alone, and Oathspark has 1d6 + SPI', () => {
    const t = basic(['AB'], { A: H('dawnwarden'), B: foe({ hp: 40 }) });
    t.start('A').dice([20, 15]).act(pow('divine.smite')).dice([6, 3], [8, 4]).act('attack:0', 'B');
    expect([40 - t.u('B').hp, t.u('A').nrg]).toEqual([3 + 2 + 4 + 2, 3]);
    t.dice([6, 3], [6, 4]).act('attack:0', 'B');
    expect([40 - t.u('B').hp, t.left, t.u('A').ap]).toEqual([11 + 3 + 2, 0, 0]);
    const o = basic(['AB'], { A: H('dawnwarden'), B: foe({ hp: 40 }) });
    o.start('A').dice([20, 15], [6, 4]).act(pow('divine.oathspark'), 'B');
    expect([40 - o.u('B').hp, o.u('A').nrg]).toEqual([6, 4]);
  });
  it('hero.basic.mossgrave (17220): the Boar pushes after 3" in a straight line, has AV 2 instead of the coat, and keeps the HP', () => {
    const t = basic(['A...B.....'], { A: H('mossgrave', { hp: 9 }), B: sword({ hp: 40 }) });
    t.start('A').act('ability:tal.druid.wild-shape#act.boar').move(3, 0).dice([6, 3]).act('nat:tal.druid.wild-shape.boar.tusks', 'B');
    expect([40 - t.u('B').hp, t.u('B').sq, t.u('A').hp]).toEqual([3 + 4, t.sq(5, 0), 9]);
    t.end().start('B').move(4, 0).dice([10, 4]).act('attack:0', 'A');
    expect([9 - t.u('A').hp, t.left]).toEqual([4 + 3 - 2, 0]);
  });
  it('hero.basic.thoughtwake (17303, 17301): Mind Spike costs 2 AP and 1 NRG for 1d10 + INT, and Thought Barrier gives 2 on one Check against a Power', () => {
    const t = basic(['A...B'], { A: H('thoughtwake'), B: H('gnawthought', { side: 1 }) });
    t.start('A').dice([20, 15], [10, 1]).act(pow('psychic.mind-spike'), 'B');
    expect([lost(t), t.u('A').nrg, t.u('A').ap]).toEqual([1 + 4, 8, 1]);
    t.dice([20, 15]).act(pow('psychic.thought-barrier'), 'A').end();
    // SPI +0: 10 + 2 = 12 passes, and the next Check has only its 11.
    t.start('B').dice([20, 15], [20, 10]).act(pow('psychic.thought-snare'), 'A');
    expect([hasCond(t.u('A'), 'immobilized'), t.left]).toEqual([false, 0]);
    t.dice([20, 15], [20, 11]).act(pow('psychic.thought-snare'), 'A');
    expect([hasCond(t.u('A'), 'immobilized'), t.left]).toEqual([true, 0]);
  });
  it('hero.basic.gnawthought (17337, 17323): Combat Assessment adds 1 to the first weapon attack of an ally in a round, and Pack Hunter 1 to their own against somebody whom an ally Engages', () => {
    const t = basic(['A..BC'], { A: H('gnawthought'), B: foe({ hp: 40 }), C: sword({ side: 0 }) });
    t.start('C').say('Combat Assessment').dice([10, 5]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBe(5 + 3 + 1);
    t.say('Combat Assessment').dice([10, 5], [10, 6]).act('attack:0', 'B').end();
    expect(40 - t.u('B').hp).toBe(9 + 5 + 3);
    t.start('A').move(2, 0).dice([4, 2]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBe(17 + 2 + 2 + 1);
  });
  it('hero.basic.silkshade (17455, 17456): Surprise Attack adds 2 to each attack on somebody who had no LOS to them at the start of the activation, and the mark ends at 0 HP', () => {
    const t = basic(['A#B', '...'], { A: H('silkshade'), B: foe({ hp: 40 }) });
    t.start('A').move(1, 1).dice([4, 2]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBe(2 + 2 + 2);
    t.dice([4, 2]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBe(12);
    const m = basic(['AB'], { A: H('silkshade'), B: sword({ hp: 40 }), });
    m.start('A').act('ability:tal.assassin.marked-for-death#act.mark', 'B').end();
    m.set((s) => { s.units[m.id('A')].hp = 1; }).start('B').dice([10, 5], [2, 1]).act('attack:0', 'A').end();
    expect(hasCond(m.u('A'), 'knockedOut')).toBe(true);
    m.set((s) => { const u = s.units[m.id('A')]; u.hp = 9; u.cond = []; }).round().start('A').dice([4, 2]).act('attack:0', 'B');
    expect(40 - m.u('B').hp).toBe(2 + 2);
  });
  it('hero.basic.nightloom (17488, 17480, 17493): in the smoke they are in Cover and Hide 2" from an enemy, and nothing makes them Immobilized', () => {
    const t = basic(['A..B'], { A: H('nightloom'), B: foe() });
    expect(t.start('A').no('hide')).toBeTruthy();
    const i = t.u('A').items.findIndex((x) => x.e === 'pot.t1.smokestick');
    t.act(`item:${i}`);
    expect([t.u('A').items[i].q, t.u('A').ap, t.no('hide')]).toEqual([0, 2, null]);
    t.act('hide');
    expect(hasCond(t.u('A'), 'hidden')).toBe(true);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'immobilized', {}); });
    expect(hasCond(t.u('A'), 'immobilized')).toBe(false);
  });
});
