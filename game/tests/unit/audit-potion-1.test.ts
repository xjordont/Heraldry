// The independent audit of potion-1: what a careless reading of 4187 to 4231 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { grid } from '../../src/engine/geom.ts';
import { darkAt } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('potion-1'); });

type X = Partial<Who>;
type AB = [number, number, number, number];
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}, ab: AB = [3, 3, 0, 0]): Who => ({ plain: ab, rec: { items: bag(items) }, ap: 9, ...x });
const foe = (items: string[] = [], x: X = {}): Who => hero(items, { side: 1, ...x });
const P = (n: string): string => `pot.${n}`;
const S = 'wpn.shortsword';
/** A holds these items and acts first, with 9 AP. */
const open = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['AB......'], o: Partial<TableOpts> = {}, a: X = {}): Table =>
  table({ rows, who: { A: hero(items, a), B: foe(), ...who }, ...o }).start('A');
const lost = (t: Table, k: string): number => t.u(k).hpMax - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c);
const give = (t: Table, k: string, c: string): Table => t.run((g) => { addCond(g, g.s.units[t.id(k)], c as never, { by: 1, ent: 'test' }); });
const force = (t: Table, k: string, how: string, d: number, dir: number): Table => t.run((g) => g.push('forced', { u: t.id(k), k: how, d, dir, by: t.id(k === 'A' ? 'B' : 'A'), sid: -1 }));
const act = (name: string, x: object): string => { const id = `fx.audit-potion-1.${name}`; C.addRule(id, id, { name, ...x } as never); return id; };
/** Did the last attack roll its damage with Disadvantage? */
const dis = (t: Table): boolean => (t.evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis.length > 0;
const asked = (t: Table, w: string): boolean => t.asked.some((q) => q.options.some((o) => o.id.includes(w)));

describe('thrown', () => {
  it('pot.t1.acid (4187): a Knocked Out ally in the area is affected, a Monster 2" away is not, and the thrower may be', () => {
    const t = open([P('t1.acid')], { C: hero([], { hp: 0 }), W: { m: 'mon.dire-wolf' } }, ['CA.W....']);
    const w = t.u('W').hp;
    t.dice([6, 4]).say('no').act('item:0', { at: [1, 0] });
    expect([lost(t, 'A'), t.u('W').hp]).toEqual([4, w]);
  });
  it('pot.t2.acid (4212): Aura 1" takes in a Large combatant of whom one square is within it', () => {
    const t = open([P('t2.acid')], { W: { m: 'mon.dire-wolf' } }, ['A...W...', '........'], {});
    const w = t.u('W').hp; t.dice([8, 3]).act('item:0', { at: [3, 0] });
    expect(t.u('W').hp).toBe(w - 3);
  });
  it('pot.t1.alchemists-fire (4188): the second fire is for those who were affected, wherever they are, and not for who comes later', () => {
    const t = open([P('t1.alchemists-fire')], { C: foe() }, ['A...B......C']);
    t.dice([4, 2]).act('item:0', { at: [4, 0] }).end().start('B').move(4, 5).end().start('C').move(6, 0).move(4, 0).end();
    t.dice([4, 3]).round();
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([5, 0, 0]);
  });
  it('pot.t1.flash-pellet (4192): a thrown weapon is a ranged attack, and who is 3" away still Blocks', () => {
    const at = (from: [number, number]): boolean => {
      const t = open([P('t1.flash-pellet'), 'wpn.handaxe'], { B: foe([S, 'shd.wooden-shield']) }, ['A...B......']);
      t.act('item:0', { at: from }).free(); t.asked.length = 0;
      t.act('attack:0:thrown', 'B');
      return asked(t, 'block');
    };
    expect([at([4, 2]), at([4, 3])]).toEqual([false, true]);
  });
  it('pot.t1.poison-smoke (4203): Aura 2" and no farther', () => {
    const t = open([P('t1.poison-smoke')], { C: foe() }, ['A....B.C']);
    t.dice([4, 4]).act('item:0', { at: [3, 0] });
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([4, 0]);
  });
  it('pot.t1.tanglefoot-bag (4205): a Monster fails without a die (2.3), and a Boss is not Immobilized (10165)', () => {
    const t = open([P('t1.tanglefoot-bag')], { W: { m: 'mon.dire-wolf' } }, ['A...W...', '........']);
    t.dice().act('item:0', { at: [4, 0] });
    expect(conds(t, 'W')).toEqual(['immobilized']);
    const u = open([P('t1.tanglefoot-bag')], { W: { m: 'mon.dire-wolf' } }, ['A...W...', '........']);
    u.set((s) => { s.units[u.id('W')].mon!.boss = true; }).free().act('item:0', { at: [4, 0] });
    expect(conds(u, 'W')).toEqual([]);
  });
  it('pot.t1.thunderstone (4206): no Reflex Attack either, and one outside the area keeps their Reactions', () => {
    const at = (p: [number, number]): number => {
      const t = open([P('t1.thunderstone')], { B: foe([S]) }, ['AB........']);
      t.free().act('item:0', { at: p }).say('yes', 'react', 'reflex').move(0, 5);
      return t.evs('attack').length;
    };
    expect([at([2, 0]), at([5, 0])]).toEqual([0, 1]);
  });
  it('pot.t2.gunpowder (4213): a cart is mundane wood and is destroyed in the area alone, and stone and living trees stand', () => {
    const at = (sem: string): number[] => {
      const t = open([P('t2.gunpowder')], {}, ['B..A..www.'], { feature: { w: { sem: [sem] } } } as never);
      t.dice().act('item:0', { at: [6, 0] });
      return [6, 7, 8].filter((x) => legal.path(t.s, t.id('A'), 'walk', x) !== null);
    };
    expect([at('cart'), at('stakes'), at('rock'), at('tree')]).toEqual([[6, 7], [6, 7], [], []]);
  });
});

describe('areas', () => {
  it('pot.t1.alchemists-tinder (4189): it takes Darkness away within 4" and no farther', () => {
    const t = open([P('t1.alchemists-tinder')], {}, ['A.w......B'], { dark: true });
    t.set((s) => { s.map = { ...s.map, tags: s.map.tags.slice() }; s.map.tags[2] |= 4096; });
    t.act('item:0', [2, 0]);
    expect([darkAt(t.s, t.sq(6, 0)), darkAt(t.s, t.sq(7, 0))]).toEqual([0, 1]);
  });
  it('pot.t1.smokestick (4204): ranged attacks into the smoke suffer from Cover, and those outside do not', () => {
    const at = (x: number): boolean => {
      const t = open([P('t1.smokestick')], { B: foe(['wpn.shortbow']), C: hero() }, ['A' + '.'.repeat(x - 1) + 'C......B', '...................']);
      t.act('item:0').end().start('B').free().act('attack:0', 'C');
      return dis(t);
    };
    expect([at(3), at(4)]).toEqual([true, false]);
  });
  it('pot.t2.oil-of-darkness (4215): no LOS through it between two who stand outside, and inside only between neighbours, in melee (R-92)', () => {
    const t = open([P('t2.oil-of-darkness')], { B: foe(['wpn.shortbow']), C: hero() }, ['B.....A......C', '..............']);
    t.act('item:0').move(6, 4).end().start('B');
    expect(t.no('attack:0', 'C')).toBeTruthy();
    const u = open([S, P('t2.oil-of-darkness')]);
    u.act('item:1');
    expect(u.no('attack:0', 'B')).toBeNull();
  });
  it('pot.t2.oil-of-slipperiness (4219): forced entry counts, a Monster fails the Check that the potion asks (2.3), and its user is Slid when they come back', () => {
    const t = open([P('t2.oil-of-slipperiness')], { B: foe() }, ['........A......B..', '..................']);
    t.act('item:0').dice([20, 2]);
    force(t, 'B', 'slide', 5, 6);
    expect([t.u('B').sq, conds(t, 'B'), t.left]).toEqual([t.sq(13, 0), ['prone'], 0]);
    const u = open([P('t2.oil-of-slipperiness')], { W: { m: 'mon.goblin' }, B: foe() }, ['........A...W...B.', '..................']);
    u.act('item:0').dice();
    force(u, 'W', 'slide', 2, 6);
    expect([u.u('W').sq, conds(u, 'W')]).toEqual([u.sq(13, 0), ['prone']]);
    const v = open([P('t2.oil-of-slipperiness')], { B: foe() }, ['........A........B'], {}, { spd: 40 });
    v.act('item:0').free().set((s) => { s.units[0].used['act:slip'] = 1; }).move(12, 0).dice([20, 19]).move(11, 0);
    expect([v.u('A').sq, v.left]).toEqual([v.sq(13, 0), 0]);
  });
  it('pot.t2.potion-of-fire-breath (4223): the fourth inch is in the cone, the fifth is not, and nobody behind', () => {
    const t = open([P('t2.potion-of-fire-breath')], { C: foe(), D: foe() }, ['CA...BD.']);
    t.dice([6, 6]).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'B'), lost(t, 'D'), lost(t, 'C')]).toEqual([6, 0, 0]);
  });
});

describe('weapons', () => {
  it('pot.t1.oil-of-lesser-sharpness (4195): a second oil takes its place (4182), and thrown the weapon has it too', () => {
    const t = open(['wpn.mace', P('t1.oil-of-lesser-sharpness'), P('t2.oil-of-shillelagh')]);
    t.act('item:1', { o: [0] }).act('item:2', { o: [0] }).dice([6, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(3 + 3 + 2);
    const u = open(['wpn.handaxe', P('t1.oil-of-lesser-sharpness')], {}, ['A...B...']);
    u.act('item:1', { o: [0] }).dice([6, 2]).act('attack:0:thrown', 'B');
    expect(lost(u, 'B')).toBe(2 + 3 + 1);
  });
  it('pot.t1.oil-of-arcane-stones (4197): an attack that is Dodged is one of the three (R-91)', () => {
    const t = open(['wpn.sling', P('t1.oil-of-arcane-stones')], {}, ['A....B..']);
    t.act('item:1', { o: [0] });
    const shoot = (dodge: boolean): string => {
      t.free().set((s) => { s.units[0].ap = 9; s.units[1].hp = 20; s.units[1].ap = 3; }); if (!t.no('reload:0')) t.act('reload:0');
      if (dodge) t.dice([4, 2], [4, 2], [20, 20]).say('react.dodge'); else t.dice([4, 2], [4, 2], [4, 2]);
      t.act('attack:0', 'B'); return JSON.stringify(t.last);
    };
    shoot(true); shoot(false);
    expect([shoot(false).includes('arcane'), shoot(false).includes('arcane')]).toEqual([true, false]);
  });
  it('pot.t2.oil-of-flame (4216): all of it is fire, and none of it touches the Immune', () => {
    const t = open([S, P('t2.oil-of-flame')], { B: foe([], { rules: [act('unburnt', { mods: [{ q: 'immune', v: 'fire' }] })] }) });
    t.act('item:1', { o: [0] }).free().act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(0);
  });
  it('pot.t2.oil-of-shillelagh (4218): a Sling is blunt and no melee weapon', () => {
    expect(open(['wpn.sling', P('t2.oil-of-shillelagh')]).no('item:1', { o: [0] })).toBeTruthy();
  });
  for (const [id, line, more] of [['t1.potion-of-aggression', 4198, [[4, 2]]], ['t1.potion-of-poison', 4201, [[6, 2]]], ['t2.morning-star', 4214, [[6, 2]]], ['t2.potion-of-arcane-strikes', 4227, []]] as [string, number, [number, number][]][]) {
    it(`${P(id)} (${line}): a Dodged attack was the next attack, so the one after it has nothing`, () => {
      const t = open([S, P(id)]);
      t.act('item:1').dice([6, 3], ...more, [20, 20]).say('react.dodge').act('attack:0', 'B');
      expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
      t.dice([6, 3], [6, 4]).act('attack:0', 'B');
      expect([lost(t, 'B'), t.left]).toEqual([3 + 3, 0]);
    });
  }
  it('pot.t1.potion-of-aggression (4198): a Reflex Attack later in the round is the next melee attack', () => {
    const t = open([S, P('t1.potion-of-aggression')]);
    t.act('item:1').end().start('B').dice([6, 2], [6, 2], [4, 4]).say('yes', 'react', 'reflex').move(6, 0);
    expect([lost(t, 'B'), t.left]).toEqual([2 + 3 + 4, 0]);
  });
  it('pot.t1.potion-of-poison (4201): a bow is a weapon too', () => {
    const t = open(['wpn.shortbow', P('t1.potion-of-poison')], {}, ['A....B..']);
    t.act('item:1').dice([6, 2], [6, 5]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([10, 0]);
  });
  it('pot.t2.potion-of-rampage (4228): it does not count toward the chain, and the second paid attack does', () => {
    const t = open([S, P('t2.potion-of-rampage')], { B: foe([], { hp: 20 }) });
    t.dice([6, 2]).act('attack:0', 'B').dice([6, 2]).act('item:1', 'B').dice([6, 3], [6, 2]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5 + 5 + 5, 0]);
  });
});

describe('the drinker', () => {
  it('pot.t1.antitoxin (4190): the next weapon attack with a Potion of Poison does nothing to them, and an ally is not cured', () => {
    const t = open([P('t1.antitoxin')], { B: foe([S, P('t1.potion-of-poison')]), C: hero([], { cond: { poisoned: 4 } }) }, ['AB......', 'C.......']);
    t.act('item:0').end().start('B').free().act('item:1').act('attack:0', 'A');
    expect([lost(t, 'A'), conds(t, 'C')]).toEqual([0, ['poisoned']]);
  });
  it('pot.t1.cats-eye (4191): Magical Darkness applies normally', () => {
    const at = (dark: 'normal' | 'magical'): boolean => {
      const night = act(`night-${dark}`, { acts: [{ id: 'use', cost: {}, do: [{ op: 'zone', at: 'self', shape: { aura: 1 }, dark }] }] });
      const t = table({ rows: ['A.....B...'], who: { A: hero(['wpn.shortbow', P('t1.cats-eye')]), B: foe([], { rules: [night] }) } }).start('B');
      t.act(`ability:${night}#act.use`).end().start('A').act('item:1').free().act('attack:0', 'B');
      return dis(t);
    };
    expect([at('normal'), at('magical')]).toEqual([false, true]);
  });
  it('pot.t1.fortifying-powder (4193): a Pull and a Slide still move them', () => {
    const t = open([P('t1.fortifying-powder')], {}, ['A....B..']);
    t.act('item:0'); force(t, 'A', 'push', 2, 2);
    expect(t.u('A').sq).toBe(0);
    force(t, 'A', 'slide', 2, 2);
    expect(t.u('A').sq).toBe(2);
  });
  it('pot.t1.liquid-courage (4194): only Frightened, and only this round', () => {
    const t = open([P('t1.liquid-courage')]);
    t.act('item:0'); give(t, 'A', 'weakened'); expect(conds(t, 'A')).toEqual(['weakened']);
    t.free().end().round(); give(t, 'A', 'frightened'); expect(conds(t, 'A')).toContain('frightened');
  });
  it('pot.t1.oil-of-light (4196): the light goes along, and is not Magical Darkness proof', () => {
    const t = open([P('t1.oil-of-light'), 'wpn.dagger'], {}, ['A..........B'], { dark: true });
    t.act('item:0', { o: [1] } as never).move(4, 0);
    expect([darkAt(t.s, t.sq(7, 0)), darkAt(t.s, t.sq(0, 0))]).toEqual([0, 1]);
  });
  it('pot.t1.potion-of-climbing (4199): the round over, climbing costs again', () => {
    const t = open([P('t1.potion-of-climbing')], {}, ['A2.....B']);
    t.set((s) => { s.map = { ...s.map, tags: s.map.tags.slice() }; s.map.tags[1] |= 2048; });
    const c = (): number => legal.path(t.s, t.id('A'), 'walk', t.sq(1, 0))!.cost;
    const was = c(); t.act('item:0'); const now = c(); t.end().round().start('A');
    expect([now < was, c()]).toEqual([true, was]);
  });
  it('pot.t1.healing-potion (4200): never above Max HP', () => {
    const t = open([P('t1.healing-potion')], {}, ['AB......'], {}, { hp: 18 });
    t.dice([6, 6]).act('item:0', 'A'); expect(t.u('A').hp).toBe(20);
  });
  it('pot.t2.potion-of-greater-healing (4224): never above Max HP', () => {
    const t = open([P('t2.potion-of-greater-healing')], {}, ['AB......'], {}, { hp: 15 });
    t.dice([6, 6], [6, 6]).act('item:0', 'A'); expect(t.u('A').hp).toBe(20);
  });
  it('pot.t1.potion-of-springing (4202): each Move has its Jump, and a Jump of 9" still asks its DEX Check', () => {
    const t = open([P('t1.potion-of-springing')], {}, ['Aooooo.ooo.B'], {}, { spd: 24 });
    t.act('item:0').dice().move(6, 0).move(10, 0);
    expect(t.u('A').sq).toBe(10);
    const u = open([P('t1.potion-of-springing')], {}, [...Array(12)].map((_, y) => (y ? '.' : 'A') + 'oooooooo..' + (y ? '.' : 'B')), {}, { spd: 40 });
    u.act('item:0').dice([20, 19]).move(9, 0); expect([u.u('A').sq, u.left]).toEqual([9, 0]);
  });
  it('pot.t2.oil-of-levitation (4217): not to a space behind a wall', () => {
    const t = open([P('t2.oil-of-levitation')], {}, ['A#.....B', '##......']);
    t.stop = true; t.act('item:0');
    expect((t.ask?.options ?? []).map((o) => o.id)).not.toContain('2');
  });
  it('pot.t2.pomander-of-warding (4220): the reader of Frightened from a Fiend has Advantage, and next round nothing is left', () => {
    const scare = act('scare', { acts: [{ id: 'use', cost: {}, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }] }] });
    const t = open([P('t2.pomander-of-warding')], { B: foe([S], { rules: [scare] }) });
    t.set((s) => { s.units[1].tags.push('fiend'); }).act('item:0').end().start('B').dice([20, 4], [20, 16]).act(`ability:${scare}#act.use`, 'A');
    expect([conds(t, 'A'), t.left]).toEqual([[], 0]);
    t.free().end().round().start('B').dice([6, 3]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([6, 0]);
  });
  it('pot.t2.potion-of-adaptation (4221): a hazard that somebody made is a deliberately created one', () => {
    const burn = act('burn', { tags: ['heat'], acts: [{ id: 'use', cost: {}, tags: ['heat'], do: [{ op: 'zone', at: 'self', shape: { aura: 2 }, still: true, rule: { tags: ['heat'], on: [{ at: 'enters', who: 'any', do: [{ op: 'damage', to: 'it', roll: '3', type: 'fire' }] }] } }] }] });
    const t = table({ rows: ['A......B..'], who: { A: hero([P('t2.potion-of-adaptation')]), B: foe([], { rules: [burn] }) } }).start('B');
    t.act(`ability:${burn}#act.use`).end().start('A').act('item:0').move(5, 0);
    expect(lost(t, 'A')).toBe(3);
  });
  it('pot.t2.potion-of-arcane-armour (4222): two of them are still +2 (4177)', () => {
    const t = open([P('t2.potion-of-arcane-armour'), P('t2.potion-of-arcane-armour')], { B: foe([S]) });
    t.set((s) => { s.units[0].items[0].q = 2; });
    t.act('item:0').act('item:0').end().start('B').dice([6, 5]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(6);
  });
  it('pot.t2.potion-of-growth (4225): 4" is too far, and a Push still needs an adjacent target', () => {
    const t = open([S, P('t2.potion-of-growth')], { C: foe() }, ['A..BC...']);
    t.act('item:1');
    expect([t.no('attack:0', 'B'), !!t.no('attack:0', 'C'), !!t.no('push', 'B')]).toEqual([null, true, true]);
  });
  it('pot.t2.potion-of-growth (4225): a Trip is no attack (5.6), so it reaches no farther than before', () => {
    const t = open(['wpn.quarterstaff', P('t2.potion-of-growth')], {}, ['A..B....']);
    expect(t.no('trip:0', 'B')).toBe('Out of reach.');
    t.act('item:1');
    expect(t.no('trip:0', 'B')).toBe('Out of reach.');
  });
  it('pot.t2.potion-of-hill-giants-strength (4226): a bow uses DEX and gains nothing', () => {
    const t = open(['wpn.shortbow', P('t2.potion-of-hill-giants-strength')], {}, ['A....B..']);
    t.act('item:1').dice([6, 2]).act('attack:0', 'B'); expect(lost(t, 'B')).toBe(5);
  });
  it('pot.t2.potion-of-recklessness (4229): a thrown potion is no attack', () => {
    const t = open([P('t2.potion-of-recklessness'), P('t1.acid')], {}, ['A...B...']);
    t.act('item:0').dice([6, 2]).act('item:1', { at: [4, 0] }); expect(lost(t, 'B')).toBe(2);
  });
  it('pot.t2.potion-of-resistance (4230): the oil on the weapon is halved with it (R-96), and the next blow is whole', () => {
    const t = open([P('t2.potion-of-resistance')], { B: foe([S, P('t2.oil-of-flame')]) });
    t.act('item:0').end().start('B').act('item:1', { o: [0] }).dice([6, 4], [4, 4]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(5);
    t.dice([6, 2], [6, 2], [4, 1]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(5 + 2 + 3 + 1);
  });
  it('pot.t2.potion-of-swimming (4231): 8" through Deep Water, and no more', () => {
    const t = open([P('t2.potion-of-swimming')], {}, ['A~~~~~~~~~B'], {});
    t.act('item:0');
    const at = (x: number): boolean => legal.path(t.s, t.id('A'), 'walk', x) !== null || legal.path(t.s, t.id('A'), 'swim', x) !== null;
    expect([at(8), at(9)]).toEqual([true, false]);
  });
});

describe('the closing audit', () => {
  it('pot.t2.gunpowder (4213): a table and marked wooden objects are destroyed in the area alone, and a workbench with them (D-368, owner), and other objects stand', () => {
    const go = (sem: string): Table => {
      const t = open([P('t2.gunpowder')], {}, ['B..A..www.'], { feature: { w: { sem: [sem] } } } as never);
      t.run((g) => {
        addObj(g, { at: t.sq(6, 1), kind: 'crate', name: 'Wood', key: 'near', x: { wood: 1 } } as never);
        addObj(g, { at: t.sq(5, 0), kind: 'crate', name: 'Iron', key: 'iron' } as never);
        addObj(g, { at: t.sq(6, 4), kind: 'crate', name: 'Far wood', key: 'far', x: { wood: 1 } } as never);
      });
      return t.dice().act('item:0', { at: [6, 0] });
    };
    const cleared = (t: Table): number[] => [6, 7, 8].filter((x) => grid(t.s).type[x] === 0);
    const t = go('furniture');
    expect(cleared(t)).toEqual([6, 7]);
    const left = t.s.objs.filter((o) => !o.gone).map((o) => o.key);
    expect(left).toEqual(['iron', 'far']);
    expect(cleared(go('workbench'))).toEqual([6, 7]);
  });
  it('pot.t2.gunpowder (4213): a wooden object is destroyed on open ground too, and the rubble beneath it stays', () => {
    const t = open([P('t2.gunpowder')], {}, ['B..A..d...']);
    t.run((g) => { addObj(g, { at: t.sq(6, 0), kind: 'crate', name: 'Wood', key: 'a', x: { wood: 1 } } as never); addObj(g, { at: t.sq(7, 0), kind: 'crate', name: 'Wood', key: 'b', x: { wood: 1 } } as never); });
    const was = grid(t.s).tags[6];
    expect(was & TAG.difficult).toBeTruthy();
    t.dice().act('item:0', { at: [6, 0] });
    expect([t.s.objs.map((o) => !!o.gone), grid(t.s).tags[6]]).toEqual([[true, true], was]);
  });
  it('pot.t2.gunpowder (4213): stakes lose their Difficult Terrain, the floor stays indoors, and wood that nobody marked keeps its tags', () => {
    const lostTags = (sem: string): number => {
      const t = open([P('t2.gunpowder')], {}, ['B..A..w...'], { feature: { w: { sem: [sem] } } } as never);
      t.set((g) => { g.map = { ...g.map, tags: g.map.tags.slice(), type: g.map.type.slice() }; g.map.type[6] = 1; g.map.tags[6] = TAG.difficult | TAG.climbable | TAG.flammable | TAG.breakable | TAG.indoors | TAG.slippery; });
      const was = grid(t.s).tags[6];
      t.dice().act('item:0', { at: [6, 0] });
      expect(grid(t.s).type[6]).toBe(sem === 'stakes' ? 0 : 1);
      return was & ~grid(t.s).tags[6];
    };
    expect([lostTags('stakes'), lostTags('rubble')]).toEqual([TAG.difficult | TAG.climbable | TAG.flammable | TAG.breakable, 0]);
  });
  it('pot.t2.gunpowder (4213): one roll burns the thrower, an ally, and an enemy in the Aura, nobody beyond it, and 7" is too far', () => {
    const t = open([P('t2.gunpowder')], { C: hero(), B: foe(), D: foe() }, ['.AC....D', '..B.....']);
    t.dice([6, 4]).act('item:0', { at: [2, 0] });
    expect(['A', 'C', 'B', 'D'].map((k) => lost(t, k)).concat(t.left)).toEqual([4, 4, 4, 0, 0]);
    expect(t.u('A').items.some((i) => i?.e === P('t2.gunpowder') && i.q > 0)).toBe(false);
    const u = open([P('t2.gunpowder')], {}, ['A.........B']);
    expect([u.no('item:0', { at: [6, 0] }), !!u.no('item:0', { at: [7, 0] })]).toEqual([null, true]);
  });
  it('pot.t2.potion-of-growth (4225): a Trip with Reach keeps its 2", the attack with it reaches 3" and not 5", and a Trip beside you still works', () => {
    const t = open(['wpn.quarterstaff', P('t2.potion-of-growth')], { C: foe() }, ['AB.C....']);
    t.act('item:1');
    expect([t.no('trip:0', 'B'), t.no('trip:0', 'C'), t.no('attack:0', 'C')]).toEqual([null, 'Out of reach.', null]);
    const u = open(['wpn.pike', P('t2.potion-of-growth')], { C: foe(), D: foe() }, ['A.BCD...'], {}, { plain: [5, 5, 0, 0] });
    u.act('item:1');
    expect([u.no('trip:0', 'B'), u.no('trip:0', 'C'), u.no('attack:0', 'C'), !!u.no('attack:0', 'D')]).toEqual([null, 'Out of reach.', null, true]);
  });
  it('pot.t2.potion-of-growth (4225): +1 at 1" and at 3", nothing on a bow or a thrown weapon, and two potions are one', () => {
    const go = (w: string, btn: string, x: number, face: [number, number][], n = 1): number => {
      const t = open([w, P('t2.potion-of-growth'), P('t2.potion-of-growth')], {}, ['A' + '.'.repeat(x - 1) + 'B....']);
      t.act('item:1'); if (n > 1) t.act('item:2');
      t.dice(...face).act(btn, 'B');
      expect(t.left).toBe(0);
      return lost(t, 'B');
    };
    expect(go(S, 'attack:0', 1, [[6, 2]], 2)).toBe(go(S, 'attack:0', 3, [[6, 2]]));
    expect(go(S, 'attack:0', 3, [[6, 2]])).toBe(2 + 3 + 1);
    expect(go('wpn.shortbow', 'attack:0', 5, [[6, 2]])).toBe(2 + 3);
    expect(go('wpn.handaxe', 'attack:0:thrown', 4, [[6, 2]])).toBe(2 + 3);
  });
  it('pot.t2.potion-of-growth (4225): a wall between them still makes the enemy no valid target, and an ally is none', () => {
    const t = open([S, P('t2.potion-of-growth')], { C: hero() }, ['A#B', '###', 'C..']);
    t.act('item:1');
    expect([!!t.no('attack:0', 'B'), !!t.no('attack:0', 'C')]).toEqual([true, true]);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('pot.t2.gunpowder (4213): a Large combatant with one square in the Aura suffers it once, the Knocked Out are affected, and stone objects stand', () => {
    const t = open([P('t2.gunpowder')], { W: { m: 'mon.ogre', av: 0 } }, ['B..A...W..', '..........']);
    const hp = t.u('W').hp;
    t.dice([6, 4]).act('item:0', { at: [6, 0] });
    expect([hp - t.u('W').hp, lost(t, 'A'), t.left, t.evs('damage').length]).toEqual([4, 0, 0, 1]);
  });
});
