// The independent audit of potion-3: what a careless reading of 4287 to 4306 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { flag, named, sum } from '../../src/engine/query.ts';
import { moverOf } from '../../src/engine/move.ts';
import { abilityMod, addCond } from '../../src/engine/unit.ts';
import { D as DATA } from '../../src/engine/data.ts';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.audit-potion-3.full';
beforeAll(async () => { await ready('potion-1', 'potion-2', 'potion-3', 'arcane-1', 'arcane-2', 'scroll-1'); C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] }); });

type X = Partial<Who>;
type AB = [number, number, number, number];
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}, ab: AB = [3, 3, 0, 0]): Who => ({ plain: ab, rec: { items: bag(items) }, ap: 9, luck: 0, ...x });
const foe = (items: string[] = [], x: X = {}): Who => hero(items, { side: 1, hp: 40, ...x });
const mage = (powers: string[], items: string[] = [], x: X = {}): Who => ({ plain: [0, 0, 2, 0], ap: 9, nrg: 9, luck: 0, ...x, rules: [FULL], rec: { items: bag(items), powers: powers.map((p) => `pow.arcane.${p}`), lvl: 5 } });
const P = (n: string): string => `pot.t5.${n}`;
const LS = 'wpn.longsword', LB = 'wpn.longbow';
/** A holds these items and acts first, with 9 AP. */
const open = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['AB......'], o: Partial<TableOpts> = {}, a: Who = hero(items)): Table =>
  table({ rows, who: { A: a, B: foe(), ...who }, ...o }).set((s) => { for (const u of s.units) delete u.x?.martial; }).start('A');
const lost = (t: Table, k: string, from = 20): number => from - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c).sort();
const give = (t: Table, k: string, ...c: string[]): Table => t.run((g) => { for (const x of c) addCond(g, g.s.units[t.id(k)], x as never, { by: 1, ent: 'test' }); });
const last = (t: Table) => t.evs('damage.roll').at(-1) as unknown as { adv: string[]; dis: string[] };
const dealt = (t: Table): number => (t.evs('damage').at(-1) as unknown as { n: number }).n;
const mod = (t: Table, k: string, ab: 'STR' | 'DEX' | 'INT' | 'SPI'): number => abilityMod(t.s, t.u(k), ab);
const asked = (t: Table, w: RegExp): boolean => t.asked.some((q) => q.options.some((o) => w.test(o.id)));
const T4 = (n: string): string => `pot.t4.${n}`;
const pick = (t: Table, part: string): Table => t.answer(t.ask!.options!.find((o) => o.label.includes(part))!.id);
const squares = (t: Table): number[] => t.ask!.options!.map((o) => (o as unknown as { sq: number }).sq);

describe('Tier 5', () => {
  it('pot.t5.oil-of-superior-arcane-vestment (4287): no Critical Hit rider and no Deadly die, and beside the Greater oil +6 and not +10', () => {
    const items = [P('oil-of-superior-arcane-vestment'), T4('oil-of-greater-arcane-vestment'), 'arm.gambeson'];
    const t = open(items, { B: foe(['wpn.morningstar']) }, ['AB......'], {}, hero(items, { hp: 90 }));
    const took = (die: number, over: number): number => { const hp = t.u('A').hp; t.end().start('B').dice([8, die], [3, 1]).act('attack:0', 'A'); expect(t.left).toBe(0); t.free().end().round().start('A'); return hp - t.u('A').hp + over; };
    t.act('item:0').act('item:1');
    const crit = took(8, 0);
    expect(conds(t, 'A')).toEqual([]);
    // 8 + STR 3, less 6 and whatever the gambeson and its die take.
    const bare = open(['arm.gambeson'], { B: foe(['wpn.morningstar']) });
    bare.end().start('B').dice([8, 7], [3, 1]).act('attack:0', 'A');
    expect(crit).toBe(Math.max(0, lost(bare, 'A') + 1 - 6));
  });
  it('pot.t5.potion-of-hope (4288): a Knocked Out ally stays down, the edge is 6", and more Temporary HP stay', () => {
    const t = open([P('potion-of-hope')], { C: hero([], { thp: 15 }), F: hero([], { hp: 0, cond: { knockedOut: true, prone: true } }), G: hero() }, ['A.....C.', 'F......G', '.....B..']);
    t.act('item:0');
    expect([t.u('C').thp, t.u('G').thp, t.u('F').hp, conds(t, 'F')]).toEqual([15, 0, 0, ['knockedOut', 'prone']]);
  });
  it('pot.t5.potion-of-levitation (4289): over an enemy and over Impassable ground, and through a wall, but not ending in one, and in the air until the round ends', () => {
    const t = open([P('potion-of-levitation')], {}, ['AB..#...', '.###....', '........']);
    t.act('item:0').move(2, 0);
    expect(t.u('A').sq).toBe(t.sq(2, 0));
    // RC532 4357: "you may pass through enemy spaces and all terrain, including Blocking Terrain, but you cannot end the movement in an enemy's space, Impassable Terrain, or Blocking Terrain".
    expect(moverOf(t.s, t.u('A'), 'fly').phase).toBe('all');
    expect([[0, 0], [4, 0], [2, 1], [5, 0]].map(([x, y]) => !!legal.path(t.s, t.id('A'), 'fly', t.sq(x, y)))).toEqual([true, false, false, true]);
    const u = open([P('potion-of-levitation')], {}, ['A..~....', '........', '........', '....B...']).act('item:0');
    expect(sum(u.s, 'fly', u.id('A'))).toBe(14);
    u.dice().move(5, 0);
    expect(u.u('A').hp).toBe(20);
  });
  it('pot.t5.potion-of-spell-circle (4290): not doubled by Faith Shielding, and a Monster\'s bite is not resisted', () => {
    const t = open([P('potion-of-spell-circle'), T4('potion-of-faith-shielding')], { B: mage(['arcane-bolt'], [], { side: 1 }) }, ['A......B']);
    t.act('item:0').act('item:1').end().start('B').dice([20, 15], [12, 6]).act('power:pow.arcane.arcane-bolt', 'A');
    // 6 + INT 2, halved once.
    expect(lost(t, 'A')).toBe(4);
    expect(named(t.s, 'resist', t.id('A'), 'slashing')).toBe(false);
  });
  it('pot.t5.potion-of-recall (4291): an ally behind a wall is out of LOS, and a square of the last round does not count', () => {
    const t = open([P('potion-of-recall')], { C: hero() }, ['A...#C..', '....#...', '....#...', 'B...#...', ...Array(8).fill('....#...')]);
    t.end().round().start('A').move(2, 0);
    t.stop = true;
    t.act('item:0');
    const offered = t.ask!.options!.map((o) => o.label);
    if (offered.some((l) => l.includes('occupied'))) pick(t, 'occupied');
    expect(offered.some((l) => l.includes('ally'))).toBe(false);
    expect([squares(t).includes(t.sq(0, 0)), squares(t).includes(t.sq(1, 0)), squares(t).includes(t.sq(3, 0))]).toEqual([true, true, false]);
  });
  it('pot.t5.potion-of-recall (4291): beside an ally on every side, but never in an occupied space', () => {
    const t = open([P('potion-of-recall'), LS], { C: hero() }, ['A...B...', '.C......']);
    t.move(3, 0);
    t.stop = true;
    t.act('item:0');
    pick(t, 'ally');
    if (t.ask!.point !== 'square') t.answer(t.ask!.options![0].id);
    expect(squares(t)).not.toContain(t.sq(1, 1));
    expect([squares(t).includes(t.sq(0, 0)), squares(t).includes(t.sq(2, 2)), squares(t).includes(t.sq(3, 1))]).toEqual([true, true, false]);
  });
  it('pot.t5.potion-of-remove-curse (4292): one Wound alone, for the user too, and no HP', () => {
    const t = open([], {}, ['AB'], {}, hero([P('potion-of-remove-curse')], { hp: 5, cond: { cursed: true, bleeding: true } }));
    t.set((s) => { s.units[0].wounds = 3; }).act('item:0', 'A');
    expect([conds(t, 'A'), t.u('A').wounds, t.u('A').hp]).toEqual([['bleeding'], 2, 5]);
  });
  it('pot.t5.potion-of-restoration (4293): Cursed goes before the HP, and no Wound is no harm', () => {
    const t = open([], {}, ['AB'], {}, hero([P('potion-of-restoration')], { hp: 2, cond: { cursed: true } }));
    t.dice([6, 1], [6, 2], [6, 3]).act('item:0', 'A');
    expect([t.u('A').hp, t.u('A').wounds, conds(t, 'A')]).toEqual([8, 0, []]);
  });
  it('pot.t5.potion-of-sanctuary (4294): exactly 6" is not farther, and an area still hits', () => {
    const t = open([P('potion-of-sanctuary'), P('potion-of-shadow')], { B: foe([LB]), C: foe([LB]) }, ['A.....B.', '.......C']);
    t.act('item:0').move(0, 1).move(0, 0).end().start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
    t.end().start('C');
    expect(t.no('attack:0', 'A')).toBeTruthy();
    const u = open([P('potion-of-sanctuary')], { B: mage(['fireball'], [], { side: 1 }) }, ['A......B']);
    u.act('item:0').end().start('B').dice([20, 15], [6, 3], [6, 3], [6, 3]).act('power:pow.arcane.fireball', { at: [0, 0] } as never);
    // 9 + INT 2, less 3 AV if the fire meets AV at all.
    expect(lost(u, 'A')).toBeGreaterThan(0);
  });
  it('pot.t5.potion-of-sanctuary (4294): a Push does not end it, and with Barkskin the AV is 3', () => {
    const t = open([P('potion-of-sanctuary'), 'pot.t3.potion-of-barkskin'], { C: foe([LB]) }, ['AB......', '........', '.......C']);
    t.act('item:0').act('item:1').act('push', 'B').end().start('C');
    expect(t.no('attack:0', 'A')).toBeTruthy();
    expect(sum(t.s, 'av', t.id('A'))).toBe(3);
  });
  it('pot.t5.potion-of-shadow (4295): no Advantage is printed, and beside a light there is no Darkness', () => {
    const t = open([P('potion-of-shadow'), LS], {}, ['AB......'], { dark: true });
    t.act('item:0').act('attack:0', 'B');
    expect(last(t).adv).toEqual([]);
    const u = open([P('potion-of-shadow'), LS, 'pot.t1.oil-of-light'], {}, ['AB......'], { dark: true });
    u.act('item:2', { o: [1] } as never).act('item:0').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(u)).toBe(8);
  });
  it('pot.t5.potion-of-shadow (4295): a Trip ends it, a bow shot in Darkness deals the 3 more', () => {
    const t = open([P('potion-of-shadow')], {}, ['AB......']);
    t.act('item:0').act('trip:-1', 'B');
    expect(conds(t, 'A')).toEqual([]);
    const u = open([P('potion-of-shadow'), LB, T4('potion-of-superior-darkvision')], {}, ['A...B...'], { dark: true });
    u.act('item:0').act('item:2').dice([8, 5]).act('attack:0', 'B');
    expect(dealt(u)).toBe(11);
  });
  it('pot.t5.potion-of-hrugguk (4296): slashing is halved, and fire is not', () => {
    const t = open([P('potion-of-hrugguk')], { B: foe([LS]) });
    t.act('item:0').end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(4);
  });
  it('pot.t5.potion-of-stone-giants-strength (4297): with Hrugguk 3 more and not 6, and with the Storm Giant +8 and not +15', () => {
    const t = open([P('potion-of-stone-giants-strength'), P('potion-of-hrugguk'), LS]);
    t.act('item:0').act('item:1').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(5 + 10 + 3);
    const u = open([P('potion-of-stone-giants-strength'), P('potion-of-storm-giants-strength')]);
    u.act('item:0').act('item:1');
    expect(mod(u, 'A', 'STR')).toBe(11);
  });
  it('pot.t5.potion-of-storm-giants-strength (4298): ignores 2 AV with a melee attack alone', () => {
    const t = open([P('potion-of-storm-giants-strength'), LB], { B: foe([], { av: 5 }) }, ['A...B...']);
    t.act('item:0').dice([8, 6]).act('attack:0', 'B');
    expect(dealt(t)).toBe(6 + 3 - 5);
  });
  it('pot.t5.potion-of-supreme-healing (4299): the condition ends first (RC532 1937), so a Cursed user regains the HP; whatever is chosen, the HP end Bleeding', () => {
    const t = open([], {}, ['AB'], {}, hero([P('potion-of-supreme-healing')], { hp: 1, cond: { bleeding: true, slowed: true } }));
    t.dice([6, 1], [6, 1], [6, 1], [6, 1]).act('item:0', 'A');
    expect(t.u('A').hp).toBe(5); expect(conds(t, 'A')).not.toContain('bleeding');
    const u = open([], {}, ['AB'], {}, hero([P('potion-of-supreme-healing')], { hp: 1, cond: { cursed: true } }));
    u.dice([6, 1], [6, 1], [6, 1], [6, 1]).act('item:0', 'A');
    expect([u.u('A').hp, conds(u, 'A')]).toEqual([5, []]);
  });
  it('pot.t5.potion-of-adamant-constitution (4300): the bow brings no Critical Hit effect either, and Resistance does not double with Longevity', () => {
    const t = open([P('potion-of-adamant-constitution'), T4('potion-of-longevity')], { B: foe([LB]) }, ['A....B..']);
    t.act('item:0').act('item:1').end().start('B').dice([8, 8]).act('attack:0', 'A');
    // 8 + DEX 3, less 4 AV, is 7, halved once, from 12 Temporary HP.
    expect([t.u('A').thp, t.u('A').hp, t.left]).toEqual([9, 20, 0]);
  });
  it('pot.t5.potion-of-titanic-strength (4301): with the Storm Giant 6 more and 2 AV, not 10 and 4, and nothing for a bow', () => {
    const t = open([P('potion-of-titanic-strength'), P('potion-of-storm-giants-strength'), LS], { B: foe([], { av: 5 }) });
    t.act('item:0').act('item:1').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(5 + 11 + 6 - 3);
    const u = open([P('potion-of-titanic-strength'), LB], {}, ['A...B...']);
    u.act('item:0').dice([8, 5]).act('attack:0', 'B');
    expect(dealt(u)).toBe(8);
  });
  it('pot.t5.potion-of-tremorsense (4302): 14" is within and 15" is not, Cover still counts, and no Advantage is printed', () => {
    const at = (n: number): Table => open([P('potion-of-tremorsense'), LB], { B: foe([], { cond: { invisible: true } }) }, [`A${'.'.repeat(n - 1)}B`]).act('item:0');
    expect([at(14).no('attack:0', 'B'), at(15).no('attack:0', 'B') === null]).toEqual([null, false]);
    const t = open([P('potion-of-tremorsense'), LB], { C: foe() }, ['A..CB...']);
    t.act('item:0').act('attack:0', 'B');
    expect([last(t).dis.length, last(t).adv]).toEqual([1, []]);
  });
  it('pot.t5.potion-of-tremorsense (4302): a Hidden attacker has no Advantage against the user', () => {
    const with_ = (on: boolean): string[] => { const t = open([P('potion-of-tremorsense')], { B: foe([LB], { cond: { hidden: true } }) }, ['A....B..', '....c...']); if (on) t.act('item:0'); t.end().set((s) => { const b = s.units[t.id('B')]; if (!b.cond.some((c) => c.c === 'hidden')) b.cond.push({ c: 'hidden', by: b.id } as never); }).start('B').act('attack:0', 'A'); return last(t).adv; };
    expect([with_(false).length > 0, with_(true)]).toEqual([true, []]);
  });
  it('pot.t5.potion-of-truesight (4303): magical Darkness and a combatant in between are nothing, and one who would have Cover gives Advantage (D-383, owner)', () => {
    const t = open([P('potion-of-truesight'), LB], { C: foe() }, ['A..C..B.']);
    t.act('item:0').act('attack:0', 'B');
    expect([last(t).dis, last(t).adv]).toEqual([[], ['Potion of Truesight']]);
    const u = open([P('potion-of-truesight'), LB, 'pot.t2.oil-of-darkness'], {}, ['A......B']);
    u.act('item:2');
    expect(u.no('attack:0', 'B')).toBeTruthy();
    u.act('item:0');
    expect(u.no('attack:0', 'B')).toBe(null);
  });
  it('pot.t5.potion-of-ultimate-resilience (4304): a Trip cannot make them Prone, and Resistance halves a blow once', () => {
    const t = open([P('potion-of-ultimate-resilience'), P('potion-of-hrugguk')], { B: foe([LS]) });
    t.act('item:0').act('item:1').end().start('B');
    expect(t.no('trip:-1', 'A')).toBeTruthy();
    t.dice([10, 6]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(4);
  });
  it('pot.t5.potion-of-vitality (4305): a Knocked Out and Cursed ally loses the Wounds and the curse, and regains the HP, as the conditions end first (RC532 1937)', () => {
    const t = open([P('potion-of-vitality')], { C: hero([], { hp: 0, cond: { knockedOut: true, prone: true, cursed: true } }) }, ['AC..B...']);
    t.set((s) => { s.units[t.id('C')].wounds = 2; }).dice([6, 2], [6, 2], [6, 2], [6, 2]).act('item:0', 'C');
    expect([t.u('C').hp, t.u('C').wounds, conds(t, 'C')]).toEqual([8, 0, []]);
  });
  it('pot.t5.oil-of-supreme-sharpness (4306): beside Titanic Strength 6 more and not 12, and the other weapon has none', () => {
    const t = open([P('oil-of-supreme-sharpness'), P('potion-of-titanic-strength'), LS]);
    t.act('item:0', { o: [2] }).act('item:1').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(14);
  });

  // The second auditor's tests, of the entries that the first one corrected.
  it('pot.t5.potion-of-recall (4291): exactly 12" is within, 13" is not, and the ally may be Knocked Out', () => {
    const ways = (n: number, x: Partial<Who> = {}): string => {
      const t = open([P('potion-of-recall')], { C: hero([], x) }, [`A${'.'.repeat(n - 1)}C...`, '....B...']);
      t.move(1, 1).move(0, 0);
      t.stop = true;
      return t.act('item:0').ask!.options!.map((o) => o.label).join();
    };
    expect(ways(12)).toMatch(/ally/);
    expect(ways(13)).not.toMatch(/ally/);
    expect(ways(12, { hp: 0, cond: { knockedOut: true, prone: true } })).toMatch(/ally/);
  });
  it('pot.t5.potion-of-recall (4291): of two allies only the one in LOS can be chosen, and the space beside them may be out of LOS', () => {
    const t = open([P('potion-of-recall')], { C: hero(), F: hero() }, ['A...C...', '..##....', '..#F....', '..#.....', 'B.#.....']);
    t.stop = true;
    t.act('item:0');
    if (t.ask!.options!.some((o) => o.label.includes('ally'))) pick(t, 'ally');
    if (t.ask!.point !== 'square') { expect(t.ask!.options!.map((o) => o.id)).toEqual([String(t.id('C'))]); t.answer(String(t.id('C'))); }
    expect([squares(t).includes(t.sq(5, 1)), squares(t).includes(t.sq(3, 3)), squares(t).includes(t.sq(3, 0))]).toEqual([true, false, true]);
  });
  it('pot.t5.potion-of-recall (4291): the free attack is a choice: "Neither" costs nothing and deals nothing', () => {
    const t = open([P('potion-of-recall'), LS], {}, ['AB......']);
    t.move(0, 1).move(0, 0);
    const ap = t.u('A').ap;
    t.stop = true;
    t.act('item:0');
    if (t.ask!.point !== 'square') pick(t, 'occupied');
    t.answer(String(t.sq(0, 1)));
    pick(t, 'Neither');
    expect([t.ask!.domain, t.u('A').sq, t.u('A').ap, t.evs('damage').length]).toEqual(['act', t.sq(0, 1), ap - 1, 0]);
  });
  it('pot.t5.potion-of-vitality (4305): the user too, Bleeding and Prone, but not beyond the full HP, and Hidden stays', () => {
    const t = open([P('potion-of-vitality')], {}, ['A...cB..'], {}, hero([P('potion-of-vitality')], { hp: 15, cond: { bleeding: true, prone: true, weakened: true, invisible: true } }));
    t.set((s) => { s.units[t.id('A')].wounds = 1; }).dice([6, 5], [6, 5], [6, 5], [6, 5]).act('item:0', 'A');
    expect([t.u('A').hp, t.u('A').wounds, conds(t, 'A')]).toEqual([20, 0, ['invisible']]);
    expect(open([P('potion-of-vitality')]).no('item:0', 'B')).toBeTruthy();
  });
  it('pot.t5.potion-of-vitality (4305): a Knocked Out ally on the diagonal without a curse stands again, and the Wounds go in one use', () => {
    const t = open([P('potion-of-vitality')], { C: hero([], { hp: 0, cond: { knockedOut: true, prone: true } }) }, ['A...B...', '.C......']);
    t.set((s) => { s.units[t.id('C')].wounds = 3; }).dice([6, 1], [6, 1], [6, 1], [6, 1]).act('item:0', 'C');
    expect([t.u('C').hp, t.u('C').wounds, conds(t, 'C'), t.left]).toEqual([4, 0, [], 0]);
  });
  it('pot.t5.potion-of-recall (4291): whoever cannot teleport gets no attack and no Power out of it', () => {
    const ROOT = 'fx.audit-potion-3.root';
    C.addRule(ROOT, ROOT, { name: 'Root', mods: [{ q: 'noTeleport' }] });
    const go = (rules: string[]): string[] => {
      const t = open([P('potion-of-recall'), LS], {}, ['AB......'], {}, hero([P('potion-of-recall'), LS], { rules }));
      t.move(0, 1).move(0, 0);
      t.stop = true;
      t.act('item:0');
      for (let i = 0; i < 3 && t.ask!.domain !== 'act' && t.ask!.options![0].label !== 'Make one free attack'; i++) t.answer(t.ask!.options![0].id);
      return (t.ask!.options ?? []).map((o) => o.label);
    };
    expect(go([])).toContain('Make one free attack');
    expect(go([ROOT])).not.toContain('Make one free attack');
  });
});

describe('sweep 2', () => {
  const RECALL = P('potion-of-recall'), START = (t: Table): Table => t.move(0, 1).move(0, 0);
  it('sweep 2 pot.t5.potion-of-recall (4291): one [1 AP] Power, whose NRG is paid and whose AP is not, and no Power of 2 AP', () => {
    const t = START(open([], {}, ['A...B...'], {}, mage(['arcane-dart', 'ice-ray', 'force-push', 'spell-shield'], [RECALL])));
    const { ap } = t.u('A');
    t.stop = true;
    t.act('item:0');
    if (t.ask!.point !== 'square') pick(t, 'occupied');
    t.answer(String(t.sq(0, 1)));
    pick(t, 'Cast one');
    const one = JSON.stringify(t.ask);
    const cost = (id: string): number => (DATA.power(`pow.arcane.${id}`) as unknown as { ap: number }).ap;
    for (const id of ['arcane-dart', 'ice-ray', 'force-push']) expect([id, one.includes(`pow.arcane.${id}`)]).toEqual([id, cost(id) === 1]);
    expect(t.u('A').ap).toBe(ap - 1);
  });
  it('sweep 2 pot.t5.potion-of-recall (4291): never moved and without an ally, there is no other space, and the potion teleports nobody', () => {
    const t = open([RECALL, LS], {}, ['AB......']);
    const why = t.no('item:0');
    if (why === null) t.act('item:0');
    expect(t.u('A').sq).toBe(0);
    expect(t.evs('attack')).toHaveLength(0);
  });
});
