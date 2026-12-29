import { beforeAll, describe, expect, it } from 'vitest';
import { flag, named, sum } from '../../src/engine/query.ts';
import { moverOf, speedOf } from '../../src/engine/move.ts';
import { abilityMod, addCond } from '../../src/engine/unit.ts';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.potion-3.full';
beforeAll(async () => { await ready('potion-3', 'arcane-1', 'arcane-2'); C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] }); });

type X = Partial<Who>;
type Ab = [number, number, number, number];
type Cond = NonNullable<Who['cond']>;
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}, ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, rec: { items: bag(items) }, ...x });
const foe = (x: X = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, hp: 40, ap: 9, luck: 0, ...x });
const mage = (powers: string[], x: X = {}): Who => ({ plain: [0, 0, 2, 0], side: 1, ap: 9, nrg: 9, hp: 40, luck: 0, ...x, rules: [FULL], rec: { powers: powers.map((p) => `pow.arcane.${p}`), lvl: 5 } });
const P = (n: string): string => `pot.t5.${n}`;
const gear = (...e: string[]): X => ({ rec: { items: bag(e) } });
const walled = (first: string, col: string): string[] => [first, ...Array(11).fill(col)];
/** A holds these items and acts first. `item:i` is the i-th of them. */
const drink = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['A.B.....'], o: Partial<TableOpts> = {}, a: X = {}, ab: Ab = [3, 3, 0, 0]): Table =>
  table({ rows, who: { A: hero(items, a, ab), B: foe(), ...who }, ...o }).set((s) => { if (a.rec?.powers) delete s.units[0].x?.martial; }).start('A');
const lost = (t: Table, k: string, from = 20): number => from - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c).sort();
const last = (t: Table) => t.evs('damage.roll').at(-1) as unknown as { adv: string[]; dis: string[] };
const dealt = (t: Table): number => (t.evs('damage').at(-1) as unknown as { n: number }).n;
const mod = (t: Table, k: string, ab: 'STR' | 'SPI'): number => abilityMod(t.s, t.u(k), ab);
const gain = (t: Table, k: string, ...c: string[]): Table => t.run((g) => { for (const x of c) addCond(g, g.s.units[t.id(k)], x as never, { by: 1, ent: 'test' }); });
const all = (...c: string[]): Cond => Object.fromEntries(c.map((k) => [k, true])) as Cond;
/** B casts `power` at what is named. */
const bolt = (t: Table, power: string, on: unknown): Table => t.end().start('B').act(`power:pow.arcane.${power}`, on as never);
/** A strikes B with a longsword and the die 5: 5 + STR 3 is 8 before any bonus. */
const sword = (p: string, more: X = {}, who: Record<string, Who> = {}): Table => drink([P(p), 'wpn.longsword'], who, ['AB'], {}, more).act('item:0').dice([10, 5]).act('attack:0', 'B');

describe('Tier 5 potions', () => {
  it('pot.t5.oil-of-superior-arcane-vestment (4287): +6 AV on armour this round, not without armour, and no Critical Hit', () => {
    const t = drink([P('oil-of-superior-arcane-vestment'), 'arm.gambeson'], { B: foe(gear('wpn.longsword')) }, ['AB'], {}, { hp: 90 });
    const took = (...dice: [number, number][]): number => { const hp = t.u('A').hp; t.end().start('B').dice(...dice).act('attack:0', 'A'); const n = hp - t.u('A').hp; expect(t.left).toBe(0); t.free().end(); return n; };
    const was = took([10, 8], [3, 2]);
    t.round().start('A').act('item:0');
    expect(took([10, 8], [3, 2])).toBe(was - 6);
    const u = drink([P('oil-of-superior-arcane-vestment'), 'arm.gambeson'], { B: foe(gear('wpn.longsword')) }, ['AB'], {}, { hp: 90 });
    u.act('item:0').end().start('B').dice([10, 10], [3, 2]).act('attack:0', 'A');
    expect(u.left).toBe(0);
    expect(drink([P('oil-of-superior-arcane-vestment')], {}, ['AB']).no('item:0')).toBeTruthy();
  });
  it('pot.t5.potion-of-hope (4288): each ally within 6", not the user: 12 Temporary HP, one condition gone, Advantage on Checks', () => {
    const t = drink([P('potion-of-hope')], { C: hero([], { cond: all('slowed', 'weakened') }), D: hero(), F: hero() }, ['AC....D.......F', 'B'], {}, { cond: all('slowed') });
    t.act('item:0');
    expect([t.u('C').thp, t.u('D').thp, t.u('F').thp, t.u('A').thp, t.u('B').thp]).toEqual([12, 12, 0, 0, 0]);
    expect([conds(t, 'C').length, conds(t, 'A')]).toEqual([1, ['slowed']]);
    expect([flag(t.s, 'checkAdv', t.id('C')), flag(t.s, 'checkAdv', t.id('A')), flag(t.s, 'checkAdv', t.id('F'))]).toEqual([true, false, false]);
    t.end().round();
    expect([t.u('C').thp, flag(t.s, 'checkAdv', t.id('C'))]).toEqual([0, false]);
  });
  it('pot.t5.potion-of-levitation (4289): Fly 14", through enemies and over hard ground, staying up until the round ends', () => {
    const t = drink([P('potion-of-levitation')], { B: foe() }, ['AB......']);
    t.act('item:0');
    const m = moverOf(t.s, t.u('A'), 'fly');
    // RC532 4357: "you may pass through enemy spaces and all terrain, including Blocking Terrain, but you cannot end the movement in an enemy's space, Impassable Terrain, or Blocking Terrain".
    expect([sum(t.s, 'fly', t.id('A')), m.through, m.phase, m.noDifficult, m.noDanger, m.noCheck]).toEqual([14, true, 'all', true, true, true]);
    expect(flag(t.s, 'custom', t.id('A'), { e: { k: 'hover' } })).toBe(true);
    expect(flag(t.s, 'custom', t.id('A'), { e: { k: 'noFallLoss' } })).toBe(false);
    t.end().round();
    expect([sum(t.s, 'fly', t.id('A')), flag(t.s, 'custom', t.id('A'), { e: { k: 'hover' } })]).toEqual([0, false]);
  });
  it('pot.t5.potion-of-spell-circle (4290): Power damage halved, no psychic damage, no Fright or Silence, this round', () => {
    const t = drink([P('potion-of-spell-circle')], { B: mage(['arcane-bolt']) }, ['A......B']);
    t.act('item:0');
    gain(t, 'A', 'frightened', 'silenced', 'slowed');
    expect([conds(t, 'A'), named(t.s, 'immune', t.id('A'), 'psychic'), named(t.s, 'immune', t.id('A'), 'fire')]).toEqual([['slowed'], true, false]);
    t.dice([20, 15], [12, 6]);
    bolt(t, 'arcane-bolt', 'A');
    expect(lost(t, 'A')).toBe(4);
    t.round();
    expect(named(t.s, 'immune', t.id('A'), 'psychic')).toBe(false);
  });
  it('pot.t5.potion-of-spell-circle (4290): weapons are not resisted, and a Check against an enemy Power has Advantage', () => {
    const t = drink([P('potion-of-spell-circle')], { B: foe(gear('wpn.longsword')) }, ['AB']);
    t.act('item:0').end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(9);
    const u = drink([P('potion-of-spell-circle')], { B: mage(['ice-prison']) }, ['AB']);
    u.act('item:0').dice([20, 15], [20, 3], [20, 18]);
    bolt(u, 'ice-prison', 'A');
    expect([conds(u, 'A'), u.left]).toEqual([[], 0]);
  });
  it('pot.t5.potion-of-recall (4291): back to a space of this round, however far, and then a free attack', () => {
    const t = drink([P('potion-of-recall'), 'wpn.longsword'], {}, ['AB......'], {}, { ap: 9 });
    t.end().round().start('A').move(0, 1).move(4, 3);
    const ap = t.u('A').ap;
    t.stop = true;
    // With no ally on the board only the first way is offered, and it is taken.
    t.act('item:0');
    const sqs = t.ask!.options!.map((o) => (o as unknown as { sq: number }).sq);
    expect([sqs.includes(t.sq(0, 0)), sqs.includes(t.sq(0, 1)), sqs.includes(t.sq(6, 6))]).toEqual([true, true, false]);
    t.answer(String(t.sq(0, 0)));
    t.stop = false;
    t.say('free attack', 'attack:0', 'B', 'Longsword').dice([10, 5]);
    expect(t.u('A').sq).toBe(t.sq(0, 0));
    expect(t.ask!.options!.map((o) => o.label)).toEqual(expect.arrayContaining(['Make one free attack', 'Cast one [1 AP] Power', 'Neither']));
    t.answer(pickLabel(t, 'free attack'));
    expect([t.u('A').ap, t.evs('damage').length]).toEqual([ap - 1, 1]);
  });
  it('pot.t5.potion-of-recall (4291): beside an ally within 12" and in LOS, then a [1 AP] Power for no AP', () => {
    const who = { rec: { items: [{ e: P('potion-of-recall'), q: 1 }], powers: ['pow.arcane.arcane-dart', 'pow.arcane.arcane-bolt'], lvl: 5 }, nrg: 9, ap: 9, rules: [FULL] };
    const t = drink([P('potion-of-recall')], { C: hero(), F: hero() }, ['A.....C..........F', '.......B'], {}, who);
    t.stop = true;
    t.act('item:0').answer(pickLabel(t, 'ally'));
    if (t.ask!.point !== 'square') { expect(t.ask!.options!.map((o) => o.id)).not.toContain(String(t.id('F'))); t.answer(t.ask!.options![0].id); }
    const sqs = t.ask!.options!.map((o) => (o as unknown as { sq: number }).sq);
    expect([sqs.includes(t.sq(5, 0)), sqs.includes(t.sq(7, 0)), sqs.includes(t.sq(16, 0)), sqs.includes(t.sq(3, 0))]).toEqual([true, true, false, false]);
    t.answer(String(t.sq(7, 0)));
    const [ap, nrg] = [t.u('A').ap, t.u('A').nrg];
    t.answer(pickLabel(t, 'Power'));
    const offered = JSON.stringify(t.ask!.options);
    expect([offered.includes('Arcane Dart'), offered.includes('Arcane Bolt'), t.u('A').ap, t.u('A').nrg]).toEqual([true, false, ap, nrg]);
  });
  it('pot.t5.potion-of-remove-curse (4292): Cursed, Frightened, and one Wound leave the user or an adjacent ally, and nothing else', () => {
    const t = drink([P('potion-of-remove-curse')], { C: hero([], { cond: all('cursed', 'frightened', 'slowed') }), F: hero() }, ['AC..FB']);
    t.set((s) => { s.units[t.id('C')].wounds = 2; });
    expect(t.no('item:0', 'F')).toBeTruthy();
    t.act('item:0', 'C');
    expect([conds(t, 'C'), t.u('C').wounds]).toEqual([['slowed'], 1]);
  });
  it('pot.t5.potion-of-restoration (4293): all negative conditions, one Wound, and 3d6 HP, for the user', () => {
    const t = drink([P('potion-of-restoration')], {}, ['AB'], {}, { hp: 2, cond: all('slowed', 'bleeding') });
    t.set((s) => { s.units[0].wounds = 2; });
    t.dice([6, 4], [6, 5], [6, 6]).act('item:0', 'A');
    expect([conds(t, 'A'), t.u('A').wounds, t.u('A').hp, t.left]).toEqual([[], 1, 17, 0]);
  });
  it('pot.t5.potion-of-sanctuary (4294): +3 AV, and enemies farther than 6" cannot target you, nearer ones can', () => {
    const who = { B: foe(gear('wpn.longbow')), C: foe(gear('wpn.longbow')) };
    const t = drink([P('potion-of-sanctuary')], who, ['A....C.B'], {}, {});
    t.act('item:0').end().start('B');
    expect(t.no('attack:0', 'A')).toBeTruthy();
    t.end().start('C');
    expect(t.no('attack:0', 'A')).toBe(null);
    t.dice([8, 7]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(7);
    t.end().round().start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
  });
  it('pot.t5.potion-of-sanctuary (4294): an attack of yours ends the ward and leaves the AV', () => {
    const t = drink([P('potion-of-sanctuary'), 'wpn.longbow'], { B: foe(gear('wpn.longbow')) }, ['A......B'], {}, { ap: 9 });
    t.act('item:0').act('attack:0', 'B').end().start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
    t.dice([8, 7]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(7);
  });
  it('pot.t5.potion-of-sanctuary (4294): casting a Power ends the ward', () => {
    const who = { rec: { items: [{ e: P('potion-of-sanctuary'), q: 1 }], powers: ['pow.arcane.arcane-bolt'], lvl: 5 }, nrg: 9, ap: 9, rules: [FULL] };
    const t = drink([P('potion-of-sanctuary')], { B: foe(gear('wpn.longbow')) }, ['A......B'], {}, who);
    t.act('item:0').act('power:pow.arcane.arcane-bolt', 'B').end().start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
  });
  it('pot.t5.potion-of-shadow (4295): Invisible, and 3 more damage in Darkness alone, over after the first attack', () => {
    const at = (dark: boolean): Table => drink([P('potion-of-shadow'), 'wpn.longsword'], {}, ['AB'], { dark }, { ap: 9 });
    const t = at(true);
    t.act('item:0');
    expect(conds(t, 'A')).toEqual(['invisible']);
    t.dice([10, 5]).act('attack:0', 'B');
    expect([dealt(t), conds(t, 'A')]).toEqual([11, []]);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
    const u = at(false);
    u.act('item:0').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(u)).toBe(8);
  });
  it('pot.t5.potion-of-shadow (4295): the 3 more damage does not come back with another Invisible in the same round', () => {
    const t = drink([P('potion-of-shadow'), 'wpn.longsword'], {}, ['AB'], { dark: true }, { ap: 9 });
    t.act('item:0').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(11);
    gain(t, 'A', 'invisible').dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
  });
  it('pot.t5.potion-of-shadow (4295): a damaging Power in Darkness deals 3 more, a Push ends it, and so does the round', () => {
    const who = { rec: { items: [{ e: P('potion-of-shadow'), q: 1 }], powers: ['pow.arcane.arcane-bolt'], lvl: 5 }, nrg: 9, ap: 9, rules: [FULL] };
    const t = drink([P('potion-of-shadow')], {}, ['A..B'], { dark: true }, who);
    t.act('item:0').dice([20, 15], [20, 15], [12, 5], [12, 5]).act('power:pow.arcane.arcane-bolt', 'B');
    // The die 5, INT 0, and 3 more.
    expect([dealt(t), conds(t, 'A')]).toEqual([8, []]);
    const u = drink([P('potion-of-shadow')], {}, ['AB...']);
    u.act('item:0').free().act('push', 'B');
    expect(conds(u, 'A')).toEqual([]);
    const w = drink([P('potion-of-shadow')], {}, ['AB']);
    w.act('item:0').end().round();
    expect(conds(w, 'A')).toEqual([]);
  });
  it('pot.t5.potion-of-hrugguk (4296): 3 more on melee attacks, and Resistant to blunt, piercing, and slashing, this round', () => {
    expect(dealt(sword('potion-of-hrugguk'))).toBe(11);
    const t = drink([P('potion-of-hrugguk'), 'wpn.longbow'], {}, ['A....B']);
    t.act('item:0').dice([8, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
    expect([['blunt', 'piercing', 'slashing', 'fire'].map((k) => named(t.s, 'resist', t.id('A'), k))]).toEqual([[true, true, true, false]]);
    t.end().round();
    expect(named(t.s, 'resist', t.id('A'), 'blunt')).toBe(false);
  });
  it('pot.t5.potion-of-stone-giants-strength (4297): +7 STR, and 3 more on melee attacks alone', () => {
    const t = sword('potion-of-stone-giants-strength');
    expect([mod(t, 'A', 'STR'), dealt(t)]).toEqual([10, 18]);
    const u = drink([P('potion-of-stone-giants-strength'), 'wpn.longbow'], {}, ['A....B']);
    u.act('item:0').dice([8, 5]).act('attack:0', 'B');
    expect(dealt(u)).toBe(8);
    u.end().round();
    expect(mod(u, 'A', 'STR')).toBe(3);
  });
  it('pot.t5.potion-of-storm-giants-strength (4298): +8 STR, 4 more melee damage, and 2 AV ignored', () => {
    const t = sword('potion-of-storm-giants-strength', {}, { B: foe({ av: 5 }) });
    expect([mod(t, 'A', 'STR'), dealt(t)]).toEqual([11, 5 + 11 + 4 - 3]);
  });
  it('pot.t5.potion-of-supreme-healing (4299): 4d6 HP and one negative condition of the user', () => {
    const t = drink([P('potion-of-supreme-healing')], {}, ['AB'], {}, { hp: 1, cond: all('slowed', 'weakened') });
    t.dice([6, 4], [6, 4], [6, 4], [6, 4]).act('item:0', 'A');
    expect([t.u('A').hp, conds(t, 'A').length, t.left]).toEqual([17, 1, 0]);
  });
  it('pot.t5.potion-of-adamant-constitution (4300): 12 Temporary HP, +4 AV, Resistant to all, and no Critical Hit', () => {
    const t = drink([P('potion-of-adamant-constitution')], { B: foe(gear('wpn.longsword')) }, ['AB']);
    t.act('item:0').end().start('B').dice([10, 10]).act('attack:0', 'A');
    // 10 + 3 slashing, less 4 AV is 9, halved to 4, from the Temporary HP, and no exploding die.
    expect([t.u('A').thp, t.u('A').hp, conds(t, 'A'), t.left]).toEqual([8, 20, [], 0]);
    t.end().round();
    expect([t.u('A').thp, named(t.s, 'resist', t.id('A'), 'fire')]).toEqual([0, false]);
  });
  it('pot.t5.potion-of-titanic-strength (4301): 6 more damage, 2 AV ignored, and 2" more reach in your own activation', () => {
    const t = sword('potion-of-titanic-strength', {}, { B: foe({ av: 5 }) });
    expect(dealt(t)).toBe(5 + 3 + 6 - 3);
    const far = (row: string): string | null => drink([P('potion-of-titanic-strength'), 'wpn.longsword'], {}, [row]).act('item:0').no('attack:0', 'B');
    expect([far('A.B'), far('A..B'), far('A...B')]).toEqual([null, null, expect.any(String)]);
    const u = drink([P('potion-of-titanic-strength'), 'wpn.longsword'], {}, ['A.B']);
    u.act('item:0').end().start('B');
    expect(sum(u.s, 'reachPlus', u.id('A'), { src: { k: 'attack', melee: true } as never })).toBe(0);
  });
  it('pot.t5.potion-of-tremorsense (4302): Invisible and Hidden enemies within 14" gain nothing from it, and walls still block LOS', () => {
    const make = (row: string, cond: Cond, on = true): Table => { const t = drink([P('potion-of-tremorsense'), 'wpn.longbow'], { B: foe({ cond }) }, [row], {}, { ap: 9 }); if (on) t.act('item:0'); return t; };
    expect(make('A....B', all('invisible'), false).no('attack:0', 'B')).toBeTruthy();
    const t = make('A....B', all('invisible'));
    t.act('attack:0', 'B');
    expect(last(t).dis).toEqual([]);
    const h = (on: boolean): Table => { const x = drink([P('potion-of-tremorsense'), 'wpn.longbow'], { B: foe({ cond: all('hidden') }) }, ['A....B', '.....c'], {}, { ap: 9 }); if (on) x.act('item:0'); return x; };
    expect(h(false).no('attack:0', 'B')).toBeTruthy();
    expect(h(true).no('attack:0', 'B')).toBe(null);
    expect(make('A...................B', all('invisible')).no('attack:0', 'B')).toBeTruthy();
    expect(make('A..#..B', all('invisible')).no('attack:0', 'B')).toBeTruthy();
    const u = make('A....B', {});
    expect(flag(u.s, 'noHiddenAdv', u.id('A'), { by: u.id('B'), tgt: u.id('B') })).toBe(true);
  });
  it('pot.t5.potion-of-truesight (4303): no Cover, LOS through Cover, and Hidden and Invisible are seen, with Advantage', () => {
    const make = (row: string, cond: Cond = {}, o: Partial<TableOpts> = {}): Table => drink([P('potion-of-truesight'), 'wpn.longbow'], { B: foe({ cond }) }, [row], o, { ap: 9 }).act('item:0');
    const t = make('A....cB');
    t.act('attack:0', 'B');
    // The Cover that it ignores gives Advantage (D-383, owner).
    expect([last(t).dis, last(t).adv]).toEqual([[], ['Potion of Truesight']]);
    for (const c of ['hidden', 'invisible']) {
      // The square of Cover beside them keeps a Hidden combatant Hidden.
      const u = drink([P('potion-of-truesight'), 'wpn.longbow'], { B: foe({ cond: all(c) }) }, ['A....B', '.....c'], {}, { ap: 9 }).act('item:0');
      expect(conds(u, 'B')).toEqual(c === 'invisible' ? [c] : []);
      u.act('attack:0', 'B');
      expect([last(u).adv.length > 0, last(u).dis]).toEqual([true, []]);
    }
    expect(make('A..cc........B').no('attack:0', 'B')).toBe(null);
    expect(make('A..#...B').no('attack:0', 'B')).toBeTruthy();
    expect(make('A.............B', {}, { dark: true }).no('attack:0', 'B')).toBe(null);
  });
  it('pot.t5.potion-of-ultimate-resilience (4304): every negative condition goes, all damage is halved, and eight cannot return', () => {
    const t = drink([P('potion-of-ultimate-resilience')], {}, ['AB'], {}, { cond: all('poisoned', 'blinded', 'cursed') });
    t.act('item:0');
    expect(conds(t, 'A')).toEqual([]);
    gain(t, 'A', 'bleeding', 'burning', 'frightened', 'immobilized', 'prone', 'silenced', 'stunned', 'weakened', 'slowed');
    expect([conds(t, 'A'), named(t.s, 'resist', t.id('A'), 'psychic')]).toEqual([['slowed'], true]);
    t.end().round();
    gain(t, 'A', 'stunned');
    expect([conds(t, 'A').includes('stunned'), named(t.s, 'resist', t.id('A'), 'psychic')]).toEqual([true, false]);
  });
  it('pot.t5.potion-of-vitality (4305): all Wounds, 4d6 HP, and all negative conditions, for the user or an adjacent ally', () => {
    const t = drink([P('potion-of-vitality')], { C: hero([], { hp: 2, cond: all('slowed', 'stunned') }), F: hero() }, ['AC..FB']);
    t.set((s) => { s.units[t.id('C')].wounds = 3; });
    expect(t.no('item:0', 'F')).toBeTruthy();
    t.dice([6, 3], [6, 3], [6, 3], [6, 3]).act('item:0', 'C');
    expect([t.u('C').wounds, t.u('C').hp, conds(t, 'C'), t.left]).toEqual([0, 14, [], 0]);
  });
  it('pot.t5.oil-of-supreme-sharpness (4306): 6 more damage of the primary type on that weapon, this round', () => {
    const t = drink([P('oil-of-supreme-sharpness'), 'wpn.longsword'], {}, ['AB'], {}, { ap: 9 });
    t.act('item:0', { o: [1] }).dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(14);
    t.free().end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
  });
});

function pickLabel(t: Table, part: string): string { return t.ask!.options!.find((o) => o.label.includes(part))!.id; }
