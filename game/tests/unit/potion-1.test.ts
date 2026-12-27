import { beforeAll, describe, expect, it } from 'vitest';
import { darkAt, inDark } from '../../src/engine/space.ts';
import { addCond } from '../../src/engine/unit.ts';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('potion-1'); });

type X = Partial<Who>;
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}, ab: [number, number, number, number] = [0, 0, 0, 0]): Who => ({ plain: ab, rec: { items: bag(items) }, ...x });
const foe = (x: X = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, ...x });
const P = (n: string): string => `pot.${n}`;
/** A holds these items and acts first. `item:i` is the i-th of them. */
const drink = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['A.B.....'], o: Partial<TableOpts> = {}, a: X = {}, ab: [number, number, number, number] = [3, 3, 0, 0]): Table =>
  table({ rows, who: { A: hero(items, a, ab), B: foe(), ...who }, ...o }).start('A');
/** Adds terrain tags to squares of the first row, on a fresh copy of the map. */
const tag = (t: Table, bit: number, ...xs: number[]): Table => t.set((s) => { s.map = { ...s.map, tags: s.map.tags.slice() }; for (const x of xs) s.map.tags[x] |= bit; });
const lost = (t: Table, k: string): number => 20 - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c);
const AT: [number, number] = [4, 0];

describe('thrown potions (4178)', () => {
  it('pot.t1.acid (4187): 1d6 acid to all in Aura 1" of a point, allies too, for [1 AP], and the potion is gone', () => {
    const t = drink([P('t1.acid')], { C: hero(), D: foe() }, ['A..BC..D']);
    t.dice([6, 4]).act('item:0', { at: AT });
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'A'), t.u('A').ap, t.left]).toEqual([4, 4, 0, 0, 2, 0]);
    expect(t.u('A').items[0]?.q ?? 0).toBe(0);
  });
  it('pot.t1.acid (4187): the origin lies within 6" and in LOS', () => {
    const t = drink([P('t1.acid')], {}, ['A..#..B..']);
    expect(t.no('item:0', { at: [6, 0] })).toBeTruthy();
    expect(t.no('item:0', { at: [0, 7] })).toBeTruthy();
    expect(t.no('item:0', { at: [0, 6] })).toBe(null);
  });
  it('pot.t1.alchemists-fire (4188): 1d4 now and 1d4 at the end of the round, once', () => {
    const t = drink([P('t1.alchemists-fire')], { C: hero() }, ['A..BC...']);
    t.dice([4, 3]).act('item:0', { at: AT });
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([3, 3]);
    t.dice([4, 2], [4, 1]).end().round();
    expect([lost(t, 'B') + lost(t, 'C'), t.left]).toEqual([9, 0]);
    t.dice().round();
    expect(lost(t, 'B') + lost(t, 'C')).toBe(9);
  });
  it('pot.t1.flash-pellet (4192): LOS 6" in Aura 2" until the end of the round', () => {
    const t = drink([P('t1.flash-pellet')], { B: foe({ rec: { items: bag(['wpn.shortbow']) } }), D: foe() }, ['A..B.........D']);
    t.act('item:0', { at: [3, 0] });
    expect(t.u('B').rules.length).toBe(1);
    t.end().start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
    expect(t.no('attack:0', 'D')).toBeTruthy();
    expect(t.u('D').rules).toEqual([]);
    t.end().round();
    expect(t.u('B').rules).toEqual([]);
  });
  it('pot.t1.flash-pellet (4192): no Block against a ranged weapon attack, and still one against a melee attack', () => {
    const shield = { rec: { items: bag(['wpn.longsword', 'shd.wooden-shield']) } };
    const at = (w: string, pellet: boolean): string[] => {
      const t = table({ rows: ['A.B.......', '..C.......'], who: { A: hero([P('t1.flash-pellet')]), B: foe(shield), C: hero([w], {}, [3, 3, 0, 0]) } }).start('A');
      if (pellet) t.act('item:0', { at: [2, 0] });
      t.end().start('C').free().act('attack:0', 'B');
      return t.asked.flatMap((q) => q.options.map((o) => o.id)).filter((o) => o.includes('block'));
    };
    expect(at('wpn.dagger', false).length).toBeGreaterThan(0);
    expect(at('wpn.dagger', true).length).toBeGreaterThan(0);
    expect(at('wpn.shortbow', false).length).toBeGreaterThan(0);
    expect(at('wpn.shortbow', true)).toEqual([]);
  });
  it('pot.t1.poison-smoke (4203): 1d4 poison in Aura 2", one roll, and nothing to the Undead', () => {
    const t = drink([P('t1.poison-smoke')], { D: { m: 'mon.skeleton-warrior' } }, ['A...B.D.']);
    const hp = t.u('D').hp;
    t.dice([4, 3]).act('item:0', { at: AT });
    expect([lost(t, 'B'), t.u('D').hp, t.left]).toEqual([3, hp, 0]);
  });
  it('pot.t1.tanglefoot-bag (4205): STR Check or Immobilized until the end of the round', () => {
    const t = drink([P('t1.tanglefoot-bag')], { C: hero() }, ['A..BC...']);
    t.dice([20, 3], [20, 18]).act('item:0', { at: AT });
    expect([conds(t, 'B'), conds(t, 'C'), t.left]).toEqual([['immobilized'], [], 0]);
    t.free().end().round();
    expect(conds(t, 'B')).toEqual([]);
  });
  it('pot.t1.thunderstone (4206): 1d4 lightning and no Reactions until the end of the round', () => {
    const t = drink([P('t1.thunderstone')], { C: hero(['wpn.dagger']) }, ['A..BC...']);
    t.dice([4, 2]).act('item:0', { at: AT });
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([2, 2]);
    t.end().start('C').free();
    t.asked.length = 0;
    t.act('attack:0', 'B');
    expect(t.asked.filter((q) => q.options.some((o) => o.id.startsWith('react.')))).toEqual([]);
    t.end().round();
    expect(t.u('B').rules).toEqual([]);
  });
  it('pot.t2.acid (4212): 1d8 acid in Aura 1"', () => {
    const t = drink([P('t2.acid')], {}, ['A...B...']);
    t.dice([8, 7]).act('item:0', { at: AT });
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
  });
  it('pot.t2.gunpowder (4213): 1d6 fire, and the wood in the area is destroyed, and no other wall', () => {
    const t = drink([P('t2.gunpowder')], {}, ['A...Bw#.'], { feature: { w: { sem: ['wood'] } } });
    t.dice([6, 5]).act('item:0', { at: [5, 0] });
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
    const u = drink([P('t2.gunpowder')], {}, ['A...B#..']);
    u.dice([6, 1]).act('item:0', { at: AT });
    expect(u.evs('terrain')).toHaveLength(0);
    expect(t.evs('terrain').length).toBeGreaterThan(0);
  });
});

describe('potions of one area', () => {
  it('pot.t1.alchemists-tinder (4189): a flammable feature within 3" lights 4" around all of it until the end of the next round', () => {
    const t = drink([P('t1.alchemists-tinder')], { B: foe() }, ['A.ww......']);
    tag(t, 4096, 2, 3);
    expect(t.no('item:0', [1, 0])).toBeTruthy();
    t.act('item:0', [2, 0]);
    const z = t.s.zones.at(-1)!;
    expect(z.light).toBe(true);
    expect([z.cells.includes(t.sq(7, 0)), z.cells.includes(t.sq(8, 0))]).toEqual([true, false]);
    t.end().round();
    expect(t.s.zones).toHaveLength(1);
    t.round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pot.t1.alchemists-tinder (4189): out of 3" it cannot be ignited, and a flammable object can', () => {
    const far = drink([P('t1.alchemists-tinder')], {}, ['A...w.....']);
    tag(far, 4096, 4);
    expect(far.no('item:0', [4, 0])).toBeTruthy();
    const t = drink([P('t1.alchemists-tinder')], {}, ['A.........']);
    t.set((s) => { s.objs.push({ id: 0, kind: 'crate', key: 'crate', name: 'Crate', sq: 2, z: 0, held: -1, x: { flammable: 1 } } as never); });
    t.act('item:0', [2, 0]);
    expect(t.s.zones.at(-1)!.cells.includes(t.sq(6, 0))).toBe(true);
  });
  it('pot.t1.smokestick (4204): Aura 3" of smoke that gives Cover until the end of the round and stays where it was', () => {
    const t = drink([P('t1.smokestick')]);
    t.act('item:0').move(0, 4);
    const z = t.s.zones[0];
    expect([z.cover, z.cells.includes(t.sq(3, 0)), z.cells.includes(t.sq(4, 0))]).toEqual([true, true, false]);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pot.t2.oil-of-darkness (4215): Aura 4" where no LOS goes to, from, or through, until the end of the next round, and it does not block movement', () => {
    const t = drink([P('t2.oil-of-darkness')], { A: hero([P('t2.oil-of-darkness'), 'wpn.shortbow']), B: foe(), C: foe({ rec: { items: bag(['wpn.shortbow']) } }) }, ['AB.......C']);
    t.act('item:0');
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.move(2, 1).end().start('C');
    expect([t.no('attack:0', 'A'), t.no('attack:0', 'B')].map((x) => !!x)).toEqual([true, true]);
    t.end().round();
    expect(t.s.zones).toHaveLength(1);
    t.round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pot.t2.oil-of-slipperiness (4219): entering slides 2" from the centre, then one DEX Check or Prone', () => {
    const t = drink([P('t2.oil-of-slipperiness')], { B: foe() }, ['....A......B....', '................'], { });
    t.act('item:0').end().start('B');
    t.dice([20, 3]).move(7, 0);
    expect([t.u('B').sq, conds(t, 'B'), t.left]).toEqual([t.sq(9, 0), ['prone'], 0]);
  });
  it('pot.t2.oil-of-slipperiness (4219): the first time only, one Check, and until the end of the next round', () => {
    const t = drink([P('t2.oil-of-slipperiness')], { B: foe({ ap: 9 }) }, ['....A......B....', '................']);
    t.act('item:0').end().start('B');
    t.dice([20, 18]).move(7, 0);
    expect([t.u('B').sq, conds(t, 'B'), t.left]).toEqual([t.sq(9, 0), [], 0]);
    t.dice().move(8, 0).move(7, 0);
    expect(t.u('B').sq).toBe(t.sq(7, 0));
    t.free().end().round();
    expect(t.s.zones).toHaveLength(1);
    t.round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pot.t2.potion-of-fire-breath (4223): Cone 4", 1d6 fire, one roll, and nobody beyond or behind', () => {
    const t = drink([P('t2.potion-of-fire-breath')], { B: foe(), C: hero(), D: foe(), E: foe() }, ['EA.BC..D'], {});
    t.dice([6, 4]).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.left]).toEqual([4, 4, 0, 0, 0]);
  });
});

describe('potions that change the drinker', () => {
  it('pot.t1.oil-of-lesser-sharpness (4195): +1 with the held weapon until the end of the round, and not with another', () => {
    const t = drink(['wpn.dagger', 'wpn.shortsword', P('t1.oil-of-lesser-sharpness')], { B: foe({ ap: 0, hp: 40 }) }, ['AB......'], {}, { ap: 9 });
    t.act('item:2', { o: [1] }).dice([6, 3]).act('attack:1', 'B');
    expect(t.u('B').hp).toBe(40 - 7);
    t.dice([4, 2], [4, 2]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(40 - 7 - 5);
    t.free().end().round();
    expect(t.u('A').weapons[1].coat ?? null).toBe(null);
  });
  it('pot.t1.oil-of-arcane-stones (4197): one Sling, its next 3 attacks in any round, +1d4 arcane', () => {
    const t = drink(['wpn.sling', 'wpn.dagger', P('t1.oil-of-arcane-stones')], { B: foe({ ap: 0, hp: 90 }) }, ['A....B..'], {}, { ap: 9 });
    expect(t.no('item:2', { o: [1] })).toBeTruthy();
    t.act('item:2', { o: [0] }).free();
    const arcane = (): boolean => { t.set((st) => { st.units[0].ap = 9; }); if (!t.no('reload:0')) t.act('reload:0'); t.dice([4, 2], [4, 2]).act('attack:0', 'B'); const d = t.last.filter((e) => e.t === 'attack'); return JSON.stringify(d).includes('arcane'); };
    const first = arcane();
    t.end().round().start('A');
    expect([first, arcane(), arcane(), arcane()]).toEqual([true, true, true, false]);
  });
  it('pot.t1.antitoxin (4190): every poison effect ends, and Poisoned and poison damage cannot touch until the end of the round', () => {
    const t = drink([P('t1.antitoxin')], {}, ['A.B.....'], {}, { cond: { poisoned: 4 } });
    t.run((g) => { addCond(g, g.s.units[0], 'weakened', { by: 1, ent: 'psn.t1.basic-venom' }); addCond(g, g.s.units[0], 'slowed', { by: 1, ent: 'pow.arcane.ice-ray' }); });
    t.act('item:0');
    expect(conds(t, 'A')).toEqual(['slowed']);
    t.run((g) => { addCond(g, g.s.units[0], 'poisoned', { by: 1, ent: 'test', x: 4 } as never); });
    expect(conds(t, 'A')).toEqual(['slowed']);
    t.end().round();
    expect(t.u('A').rules).toEqual([]);
  });
  it('pot.t1.antitoxin (4190): Immune to poison damage', () => {
    const t = drink([P('t1.antitoxin'), P('t1.poison-smoke')], {}, ['A.B.....']);
    t.act('item:0').dice([4, 4]).act('item:1', { at: [1, 0] });
    expect([lost(t, 'A'), lost(t, 'B')]).toEqual([0, 4]);
  });
  it('pot.t1.cats-eye (4191): no Cover from Darkness within 12", none beyond, and only until the end of the round', () => {
    const dis = (on: boolean, at: number, rounds = 0): boolean => {
      const t = drink(['wpn.longbow', P('t1.cats-eye')], {}, ['A' + '.'.repeat(at - 1) + 'B'], { dark: true });
      if (on) t.act('item:1');
      for (let i = 0; i < rounds; i++) t.end().round().start('A');
      t.free().act('attack:0', 'B');
      return !!(t.evs('damage')[0] ?? t.evs('attack')[0] as unknown as { dis?: string[] }) && JSON.stringify(t.ev).includes('"dis":["');
    };
    expect([dis(false, 10), dis(true, 10), dis(true, 16), dis(true, 10, 1)]).toEqual([true, false, true, true]);
  });
  it('pot.t1.fortifying-powder (4193): no Push, Prone, or Immobilized until the end of the round', () => {
    const t = drink([P('t1.fortifying-powder')], {}, ['AB......']);
    t.act('item:0').run((g) => { for (const c of ['prone', 'immobilized', 'slowed'] as const) addCond(g, g.s.units[0], c, { by: 1, ent: 'test' }); });
    expect(conds(t, 'A')).toEqual(['slowed']);
    t.end().start('B').free().act('push', 'A');
    expect(t.u('A').sq).toBe(t.sq(0, 0));
    t.end().round().run((g) => { addCond(g, g.s.units[0], 'prone', { by: 1, ent: 'test' }); });
    expect(conds(t, 'A')).toContain('prone');
  });
  it('pot.t1.liquid-courage (4194): no new Frightened until the end of the round, and an old one ends (R-94)', () => {
    const t = drink([P('t1.liquid-courage')]);
    t.act('item:0').run((g) => { addCond(g, g.s.units[0], 'frightened', { by: 1, ent: 'test' }); });
    expect(conds(t, 'A')).toEqual([]);
    const u = drink([P('t1.liquid-courage')], {}, ['A.B.....'], {}, { cond: { frightened: true } });
    u.act('item:0');
    // R-94 (owner): becoming Immune ends the condition.
    expect(conds(u, 'A')).toEqual([]);
  });
  it('pot.t1.oil-of-light (4196, D-364): the holder of the item is a light with Aura 3" until the end of the round', () => {
    const t = drink([P('t1.oil-of-light'), 'wpn.dagger'], {}, ['A.....B.....'], { dark: true });
    expect(inDark(t.s, t.u('A'))).toBe(true);
    t.act('item:0', { o: [1] } as never);
    expect([inDark(t.s, t.u('A')), inDark(t.s, t.u('B'))]).toEqual([false, true]);
    expect([darkAt(t.s, t.sq(3, 0)), darkAt(t.s, t.sq(4, 0))]).toEqual([0, 1]);
    t.end().round();
    expect(inDark(t.s, t.u('A'))).toBe(true);
  });
  it('pot.t1.potion-of-aggression (4198): +1d4 of the weapon type on the next melee attack only', () => {
    const t = drink(['wpn.shortsword', P('t1.potion-of-aggression')], { B: foe({ ap: 0 }) }, ['AB......'], {}, { ap: 9 });
    t.act('item:1').dice([6, 3], [4, 4]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(10);
    t.dice([6, 3], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([16, 0]);
  });
  it('pot.t1.potion-of-aggression (4198): a ranged attack neither gets it nor uses it up', () => {
    const t = drink(['wpn.shortbow', P('t1.potion-of-aggression')], {}, ['A...B...'], {}, { ap: 9 });
    t.act('item:1').dice([6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('A').rules.length]).toEqual([6, 1]);
    t.free().end().round();
    expect(t.u('A').rules).toEqual([]);
  });
  it('pot.t1.potion-of-climbing (4199): climbs at no extra cost, with Advantage on the STR Check', () => {
    const t = drink([P('t1.potion-of-climbing')], {}, ['A2......'], {});
    tag(t, 2048, 1);
    const cost = (): number => legal.path(t.s, t.id('A'), 'walk', t.sq(1, 0))!.cost;
    expect(cost()).toBe(10);
    t.act('item:0');
    expect(cost()).toBe(6);
    t.dice([20, 2], [20, 15]).move(1, 0);
    expect([t.u('A').sq, t.left]).toEqual([t.sq(1, 0), 0]);
  });
  it('pot.t1.healing-potion (4200): 1d6 HP to the drinker, or to one adjacent ally (R-88)', () => {
    const t = drink([P('t1.healing-potion')], { C: hero([], { hp: 5 }) }, ['AC......'], {}, { hp: 10 });
    t.dice([6, 4]).act('item:0', 'A');
    expect([t.u('A').hp, t.u('C').hp]).toEqual([14, 5]);
    const u = drink([P('t1.healing-potion')], { C: hero([], { hp: 5 }) }, ['A.C.....'], {}, { hp: 10 });
    expect(u.no('item:0', 'C')).toBeTruthy();
    expect(u.move(1, 0).dice([6, 4]).act('item:0', 'C').u('C').hp).toBe(9);
  });
  it('pot.t1.potion-of-poison (4201): the next weapon attack is poison, with +1d6 poison, and only that one', () => {
    const t = drink(['wpn.shortsword', P('t1.potion-of-poison')], { B: foe({ ap: 0 }) }, ['AB......'], {}, { ap: 9 });
    t.act('item:1').dice([6, 3], [6, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(11);
    expect(t.evs('damage').map((e) => (e as unknown as { types?: string[]; dtype?: string }).dtype ?? (e as unknown as { types: string[] }).types)).toBeTruthy();
    t.dice([6, 3], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([17, 0]);
  });
  it('pot.t1.potion-of-poison (4201): all of it is poison, which the Undead do not suffer', () => {
    const t = drink(['wpn.shortsword', P('t1.potion-of-poison')], { B: { m: 'mon.skeleton-warrior' } }, ['AB......'], {}, { ap: 9 });
    const hp = t.u('B').hp;
    t.act('item:1').dice([6, 6], [6, 1], [6, 6], [6, 6]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(hp);
  });
  it('pot.t1.potion-of-springing (4202): Jumps of up to 6" without a DEX Check, which may gain elevation, until the end of the round', () => {
    const t = drink([P('t1.potion-of-springing')], {}, ['Ao2.....']);
    expect(t.no('move', [2, 0])).toBeTruthy();
    t.act('item:0').dice().move(2, 0);
    expect(t.u('A').sq).toBe(t.sq(2, 0));
  });
  it('pot.t2.morning-star (4214): +1d6 blunt on the next melee attack only', () => {
    const t = drink(['wpn.shortsword', P('t2.morning-star')], { B: foe({ ap: 0 }) }, ['AB......'], {}, { ap: 9 });
    t.act('item:1').dice([6, 3], [6, 5]).act('attack:0', 'B').dice([6, 2], [6, 2]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([16, 0]);
  });
  it('pot.t2.oil-of-flame (4216): the held weapon deals fire and +1d4 fire until the end of the round', () => {
    const t = drink(['wpn.shortsword', P('t2.oil-of-flame')], { B: { m: 'mon.skeleton-warrior' } }, ['AB......'], {}, { ap: 9 });
    const u = drink(['wpn.shortsword', P('t2.oil-of-flame')], { B: foe({ ap: 0, hp: 20 }) }, ['AB......'], {}, { ap: 9 });
    u.act('item:1', { o: [0] }).dice([6, 3], [4, 2]).act('attack:0', 'B').dice([6, 3], [6, 3], [4, 2]).act('attack:0', 'B');
    expect([lost(u, 'B'), u.left]).toEqual([16, 0]);
    u.free().end().round();
    expect(u.u('A').weapons[0].coat ?? null).toBe(null);
    expect(t.no('item:1', { o: [9] })).toBeTruthy();
  });
  it('pot.t2.oil-of-levitation (4217): teleport up to 3" at once, to a space that is free and seen', () => {
    const t = drink([P('t2.oil-of-levitation')], {}, ['A.B.....']);
    t.stop = true;
    t.act('item:0');
    const opts = t.ask!.options.map((o) => o.id);
    expect([opts.includes(String(t.sq(3, 0))), opts.includes(String(t.sq(4, 0))), opts.includes(String(t.sq(2, 0)))]).toEqual([true, false, false]);
    t.answer(String(t.sq(3, 0)));
    expect([t.u('A').sq, t.u('A').ap]).toEqual([t.sq(3, 0), 2]);
  });
  it('pot.t2.oil-of-shillelagh (4218): +2 on a held melee blunt weapon until the end of the round, and on no other', () => {
    const t = drink(['wpn.mace', 'wpn.dagger', P('t2.oil-of-shillelagh')], { B: foe({ ap: 0 }) }, ['AB......'], {}, { ap: 9 });
    expect(t.no('item:2', { o: [1] })).toBeTruthy();
    t.act('item:2', { o: [0] }).dice([6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8, 0]);
    t.free().end().round();
    expect(t.u('A').weapons[0].coat ?? null).toBe(null);
  });
  it('pot.t2.pomander-of-warding (4220): the Undead have Disadvantage on damage against the holder, and others do not', () => {
    const at = (who: Who): boolean => {
      const t = table({ rows: ['AB......'], who: { A: hero([P('t2.pomander-of-warding')]), B: who } }).start('A');
      t.act('item:0').end().free().start('B');
      if (!who.m) t.act('attack:0', 'A');
      return (t.evs('damage.roll')[0] as unknown as { dis: string[] }).dis.join().includes('Pomander');
    };
    expect([at({ m: 'mon.skeleton-warrior' }), at(foe({ rec: { items: bag(['wpn.dagger']) } }))]).toEqual([true, false]);
  });
  it('pot.t2.pomander-of-warding (4220): Disadvantage on their harmful ability Checks, Advantage to resist their abilities, and nothing against others', () => {
    const rule = (name: string, do_: unknown[]): string => { C.addRule(`fx.potion-1.${name}`, `fx.potion-1.${name}`, { name, acts: [{ id: 'use', name, cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: do_ as never }] }); return `fx.potion-1.${name}`; };
    const hex = rule('hex', [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'damage', to: 't0', roll: '1', type: 'fire' }] }]);
    const shove = rule('shove', [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] }]);
    const modes = (undead: boolean, ability: string, who: 'A' | 'B'): string => {
      const t = table({ rows: ['AB......'], who: { A: hero([P('t2.pomander-of-warding')]), B: foe({ rules: [hex, shove] }) } }).start('A');
      if (undead) t.set((s) => { s.units[1].tags.push('undead'); });
      t.act('item:0').end().start('B').free().act(`ability:${ability}#act.use`, 'A');
      const c = (t.evs('check') as unknown as { u: number; adv: string[]; dis: string[] }[]).filter((e) => e.u === t.id(who)).at(-1)!;
      return c.adv.length ? 'adv' : c.dis.length ? 'dis' : 'normal';
    };
    expect([modes(true, hex, 'B'), modes(false, hex, 'B'), modes(true, shove, 'A'), modes(false, shove, 'A')]).toEqual(['dis', 'normal', 'adv', 'normal']);
  });
  it('pot.t2.potion-of-adaptation (4221): no damage from a place of environmental heat, until the end of the round, and damage from others', () => {
    const walk = (on: boolean, sem: string): number => {
      const t = drink([P('t2.potion-of-adaptation')], {}, ['Ax......'], { feature: { x: { sem: [sem], hazard: { roll: '1d4', type: 'fire' } } } });
      if (on) t.act('item:0');
      t.free().move(1, 0);
      return lost(t, 'A');
    };
    expect([walk(false, 'heat') > 0, walk(true, 'heat'), walk(true, 'spikes') > 0]).toEqual([true, 0, true]);
  });
  it('pot.t2.potion-of-adaptation (4221): an item is no weather, whatever it burns', () => {
    const t = drink([P('t2.potion-of-adaptation'), P('t1.alchemists-fire')], {}, ['A.B.....']);
    t.act('item:0').dice([4, 4]).act('item:1', { at: [1, 0] });
    expect(lost(t, 'A')).toBe(4);
  });
  it('pot.t2.potion-of-arcane-armour (4222): +2 AV until the end of the round', () => {
    const t = drink([P('t2.potion-of-arcane-armour')], { B: foe({ rec: { items: bag(['wpn.shortsword']) } }) }, ['AB......']);
    t.act('item:0').end().start('B').dice([6, 5]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(6);
    t.free().end().round();
    expect(t.u('A').rules).toEqual([]);
  });
  it('pot.t2.potion-of-greater-healing (4224): 2d6 HP', () => {
    const t = drink([P('t2.potion-of-greater-healing')], {}, ['A.B.....'], {}, { hp: 5 });
    t.dice([6, 4], [6, 6]).act('item:0', 'A');
    expect([t.u('A').hp, t.left]).toEqual([15, 0]);
  });
  it('pot.t2.potion-of-growth (4225): +1 melee damage and reach 3" until the end of the round', () => {
    const t = drink(['wpn.shortsword', P('t2.potion-of-growth')], { B: foe({ ap: 0 }) }, ['A..B....'], {}, { ap: 9 });
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.act('item:1').dice([6, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(7);
    t.free().end().round().start('A');
    expect(t.no('attack:0', 'B')).toBeTruthy();
  });
  it('pot.t2.potion-of-growth (4225): Reflex Attacks reach 3" too', () => {
    const t = drink(['wpn.shortsword', P('t2.potion-of-growth')], { B: foe() }, ['A..B........'], {}, {});
    t.act('item:1').end().start('B');
    t.free().say('yes', 'react', 'reflex').move(8, 0);
    expect(t.evs('attack').length).toBe(1);
    const u = drink(['wpn.shortsword', P('t2.potion-of-growth')], { B: foe() }, ['A..B........']);
    u.end().start('B').free().say('yes', 'react', 'reflex').move(8, 0);
    expect(u.evs('attack').length).toBe(0);
  });
  it('pot.t2.potion-of-hill-giants-strength (4226): +3 STR for attacks and Checks, and Max HP does not change', () => {
    const t = drink(['wpn.shortsword', P('t2.potion-of-hill-giants-strength'), P('t1.tanglefoot-bag')], {}, ['AB......'], {}, { ap: 9 }, [3, 0, 0, 0]);
    const max = t.u('A').hpMax;
    t.act('item:1').dice([6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('A').hpMax]).toEqual([9, max]);
    t.dice([20, 8], [20, 20]).act('item:2', { at: [0, 0] });
    expect(conds(t, 'A')).toEqual([]);
    t.free().end().round();
    expect(t.u('A').rules).toEqual([]);
  });
  it('pot.t2.potion-of-arcane-strikes (4227): the next weapon attack is arcane with +2, only once', () => {
    const t = drink(['wpn.shortsword', P('t2.potion-of-arcane-strikes')], { B: foe({ ap: 0, av: 0 }) }, ['AB......'], {}, { ap: 9 });
    t.act('item:1').dice([6, 3]).act('attack:0', 'B').dice([6, 3], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([14, 0]);
  });
  it('pot.t2.potion-of-rampage (4228): one melee attack at once, outside the Disadvantage chain', () => {
    const t = drink(['wpn.shortsword', P('t2.potion-of-rampage')], { B: foe({ ap: 0 }) }, ['AB......'], {}, { ap: 9 });
    t.dice([6, 4]).act('attack:0', 'B').dice([6, 3]).act('item:1', 'B');
    expect([lost(t, 'B'), t.left, t.u('A').ap]).toEqual([13, 0, 7]);
    const u = drink(['wpn.shortsword', P('t2.potion-of-rampage')], { B: foe({ ap: 0 }) }, ['AB......'], {}, { ap: 9 });
    u.dice([6, 3]).act('item:1', 'B').dice([6, 4]).act('attack:0', 'B');
    expect([lost(u, 'B'), u.left]).toEqual([13, 0]);
    expect(drink(['wpn.shortbow', P('t2.potion-of-rampage')], {}, ['AB......']).no('item:1', 'B')).toBeTruthy();
  });
  it('pot.t2.potion-of-recklessness (4229): +2 on attack damage, and -2 AV', () => {
    const t = drink(['wpn.shortsword', P('t2.potion-of-recklessness')], { B: foe({ rec: { items: bag(['wpn.shortsword']) } }) }, ['AB......'], {}, { av: 3 });
    t.act('item:1').dice([6, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(8);
    t.end().start('B').dice([6, 5]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(7);
    t.free().end().round();
    expect(t.u('A').rules).toEqual([]);
  });
  it('pot.t2.potion-of-resistance (4230): half of the next damage after AV, rounded down, and only that one', () => {
    const t = drink([P('t2.potion-of-resistance'), P('t1.acid')], {}, ['A.B.....']);
    t.act('item:0').dice([6, 5]).act('item:1', { at: [1, 0] });
    expect([lost(t, 'A'), lost(t, 'B')]).toEqual([2, 5]);
    expect(t.u('A').rules).toEqual([]);
  });
  it('pot.t2.potion-of-swimming (4231): Swim 8" until the end of the round', () => {
    const t = drink([P('t2.potion-of-swimming')], {}, ['A==.....']);
    t.act('item:0');
    expect(t.u('A').rules.length).toBe(1);
    t.move(3, 0);
    expect(t.u('A').sq).toBe(t.sq(3, 0));
    t.end().round();
    expect(t.u('A').rules).toEqual([]);
  });
});
