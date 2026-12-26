import { beforeAll, describe, expect, it } from 'vitest';
import { addCond } from '../../src/engine/unit.ts';
import { flag, named, sum } from '../../src/engine/query.ts';
import { moverOf, speedOf } from '../../src/engine/move.ts';
import { D as DB } from '../../src/engine/data.ts';
import { abilityMod } from '../../src/engine/unit.ts';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.potion-2.full';
beforeAll(async () => { await ready('potion-2', 'arcane-1', 'arcane-2'); C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] }); });

type X = Partial<Who>;
type Ab = [number, number, number, number];
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}, ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, rec: { items: bag(items) }, ...x });
const foe = (x: X = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, hp: 40, ap: 9, luck: 0, ...x });
const mage = (powers: string[], x: X = {}): Who => ({ plain: [0, 0, 2, 0], side: 1, ap: 9, nrg: 9, hp: 40, luck: 0, ...x, rules: [FULL], rec: { powers: powers.map((p) => `pow.arcane.${p}`), lvl: 5 } });
const P = (n: string): string => `pot.${n}`;
const D = (n: string): string => `pot.t3.${n}`;
const E = (n: string): string => `pot.t4.${n}`;
/** A holds these items and acts first. `item:i` is the i-th of them. */
const drink = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['A.B.....'], o: Partial<TableOpts> = {}, a: X = {}, ab: Ab = [3, 3, 0, 0]): Table =>
  table({ rows, who: { A: hero(items, a, ab), B: foe(), ...who }, ...o }).set((s) => { for (const u of s.units) delete u.x?.martial; }).start('A');
const lost = (t: Table, k: string, from = 20): number => from - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c);
const rules = (t: Table, k: string): number => t.u(k).rules.length;
const last = (t: Table) => t.evs('damage.roll').at(-1) as unknown as { adv: string[]; dis: string[] };
const dealt = (t: Table): number => (t.evs('damage').at(-1) as unknown as { n: number }).n;
const mod = (t: Table, k: string, ab: 'STR' | 'DEX' | 'INT' | 'SPI'): number => abilityMod(t.s, t.u(k), ab);
const types = (t: Table): string => Object.keys((t.evs('damage').at(-1) as unknown as { by: Record<string, number> }).by ?? {}).join() || String((t.evs('damage').at(-1) as unknown as { type: string }).type);
const speedBy = (t: Table, k: string): number => speedOf(t.s, t.u(k), 'walk');
const attackCrit = (t: Table): boolean => t.evs('attack').some((e) => (e as unknown as { crit?: boolean }).crit === true);
/** A wall down the second column, over the whole of the board (which is at least 12 rows). */
const walled = (first: string, col: string): string[] => [first, ...Array(11).fill(col)];
const gear = (...e: string[]): X => ({ rec: { items: bag(e) } });
/** B (a mage) casts `power` at what is named. */
const bolt = (t: Table, ...on: unknown[]): Table => { t.end().start('B'); return t.act(`power:pow.arcane.${on.shift()}`, ...(on as never[])); };

describe('Tier 3 potions', () => {
  it('pot.t3.acid (4237): 2d6 acid to all in Aura 1" of a point within 6", allies too, for [1 AP]', () => {
    const t = drink([D('acid')], { B: foe(), C: hero() }, ['A..BC..']);
    expect(t.no('item:0', { at: [0, 7] })).toBeTruthy();
    t.dice([6, 4], [6, 5]).act('item:0', { at: [4, 0] });
    expect([lost(t, 'B', 40), lost(t, 'C'), lost(t, 'A'), t.u('A').ap, t.left]).toEqual([9, 9, 0, 2, 0]);
    expect(t.u('A').items[0]?.q ?? 0).toBe(0);
  });
  it('pot.t3.dragon-egg (4238): nothing until the end of the round, then 2d6 fire in Aura 3", once', () => {
    const t = drink([D('dragon-egg')], { B: foe(), C: hero(), F: foe() }, ['A...B......', '...........', '..C.......F']);
    expect(t.no('item:0', [2, 0])).toBeTruthy();
    t.dice().act('item:0', [1, 0]);
    expect([lost(t, 'B', 40), t.u('A').ap]).toEqual([0, 2]);
    t.dice([6, 3], [6, 5]).end().round();
    expect([lost(t, 'B', 40), lost(t, 'C'), lost(t, 'A'), lost(t, 'F', 40), t.left]).toEqual([8, 8, 8, 0, 0]);
    t.dice().round();
    expect(lost(t, 'B', 40)).toBe(8);
  });
  it('pot.t3.elixir-of-health (4239): every negative condition goes, and 2d6 HP', () => {
    const t = drink([D('elixir-of-health')], {}, ['AB'], {}, { hp: 4, cond: { poisoned: true, slowed: true, bleeding: true } });
    t.dice([6, 3], [6, 4]).act('item:0', 'A');
    expect([conds(t, 'A'), t.u('A').hp, t.left]).toEqual([[], 11, 0]);
  });
  it('pot.t3.oil-of-invisibility (4240): Invisible, attack damage with Advantage, and over after the first attack', () => {
    const t = drink([D('oil-of-invisibility'), 'wpn.dagger'], {}, ['AB']);
    t.act('item:0');
    expect(conds(t, 'A')).toEqual(['invisible']);
    t.free().act('attack:0', 'B');
    expect(last(t).adv.length).toBeGreaterThan(0);
    expect(conds(t, 'A')).toEqual([]);
    t.act('attack:0', 'B');
    expect(last(t).adv).toEqual([]);
  });
  it('pot.t3.oil-of-invisibility (4240): a Push ends it, and it ends with the round', () => {
    const t = drink([D('oil-of-invisibility')], {}, ['AB...'], {}, {}, [3, 0, 0, 0]);
    t.act('item:0').free().act('push', 'B');
    expect(conds(t, 'A')).toEqual([]);
    const u = drink([D('oil-of-invisibility')], {}, ['AB...']);
    u.act('item:0').end().round();
    expect(conds(u, 'A')).toEqual([]);
  });
  it('pot.t3.oil-of-keen-edge (4241): 2 more damage of the primary type on that weapon alone, for this round', () => {
    const t = drink([D('oil-of-keen-edge'), 'wpn.longsword'], { B: foe() }, ['AB'], {}, { ap: 9 });
    const i = t.u('A').items.findIndex((x) => x.e === 'wpn.longsword');
    t.act('item:0', { o: [i] });
    t.dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(10);
    const two = { rec: { items: [{ e: D('oil-of-keen-edge'), q: 1 }, { e: 'wpn.shortsword', q: 1, slot: 'main' }, { e: 'wpn.dagger', q: 1, slot: 'off' }] } } as X;
    const u = drink([], {}, ['AB'], {}, { ...two, ap: 9 });
    u.act('item:0', { o: [1] }).dice([4, 3]).act('attack:1', 'B');
    expect(dealt(u)).toBe(6);
    t.free().end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
  });
  it('pot.t3.oil-of-arcane-vestment (4242): +2 AV on the Chest armour, for this round, and not without armour', () => {
    const t = drink([D('oil-of-arcane-vestment'), 'arm.gambeson'], { B: foe(gear('wpn.longsword')) }, ['AB'], {}, { hp: 90 });
    const took = (): number => { const hp = t.u('A').hp; t.end().start('B').dice([10, 8], [3, 2]).act('attack:0', 'A'); const n = hp - t.u('A').hp; t.free().end(); return n; };
    const was = took();
    t.round().start('A').act('item:0');
    expect(took()).toBe(was - 2);
    t.round().start('A');
    expect(took()).toBe(was);
    expect(drink([D('oil-of-arcane-vestment')], {}, ['AB']).no('item:0')).toBeTruthy();
  });
  it('pot.t3.potion-of-ability-enhancement (4243): +2 to the one ability that is chosen, until the end of the round', () => {
    for (const [pick, ab] of [['STR', 'STR'], ['SPI', 'SPI']] as const) {
      const t = drink([D('potion-of-ability-enhancement')], {}, ['AB']);
      const was = mod(t, 'A', ab);
      t.say(pick).act('item:0');
      expect(t.u('A').rules.length).toBe(1);
      expect([mod(t, 'A', ab) - was, mod(t, 'A', 'INT')]).toEqual([2, 0]);
      t.end().round();
      expect(mod(t, 'A', ab)).toBe(was);
    }
  });
  it('pot.t3.potion-of-barkskin (4244): +3 AV until the end of the round, also without armour', () => {
    const t = drink([D('potion-of-barkskin')], { B: foe(gear('wpn.longsword')) }, ['AB']);
    t.act('item:0').end().start('B').dice([10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(8);
    t.end().round().start('B').dice([10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(19);
  });
  it('pot.t3.potion-of-clairvoyance (4245): LOS through Cover Terrain within 12", never through Blocking Terrain', () => {
    const see = (row: string, drinkIt = true): string | null => {
      const t = drink([D('potion-of-clairvoyance'), 'wpn.longbow'], { B: foe() }, [row], {}, { ap: 9 });
      if (drinkIt) t.act('item:0');
      return t.no('attack:0', 'B');
    };
    expect(see('A..cc..B', false)).toBeTruthy();
    expect(see('A..cc..B')).toBe(null);
    expect(see('A..cc.........B')).toBeTruthy();
    expect(see('A..#...B')).toBeTruthy();
  });
  it('pot.t3.potion-of-courage (4246): cannot become Frightened, an old Fright ends (R-94, owner), and +2 SPI this round', () => {
    const t = drink([D('potion-of-courage')], {}, ['AB'], {}, { cond: { frightened: true } });
    t.act('item:0');
    expect([conds(t, 'A'), mod(t, 'A', 'SPI')]).toEqual([[], 2]);
    const u = drink([D('potion-of-courage')], {}, ['AB']);
    u.act('item:0').run((g) => { addCond(g, g.s.units[u.id('A')], 'frightened', { by: 1, ent: 'test' }); });
    expect(conds(u, 'A')).toEqual([]);
    u.end().round();
    expect(mod(u, 'A', 'SPI')).toBe(0);
  });
  it('pot.t3.potion-of-displacement (4247): attacks against you have Disadvantage until the end of the round', () => {
    const t = drink([D('potion-of-displacement')], { B: foe(gear('wpn.longsword')) }, ['AB']);
    t.act('item:0').end().start('B').act('attack:0', 'A');
    expect(last(t).dis.length).toBeGreaterThan(0);
    t.end().round().start('B').act('attack:0', 'A');
    expect(last(t).dis).toEqual([]);
  });
  it('pot.t3.potion-of-evasion (4248): the first harmful area misses you, the second does not, and a single-target Power hits', () => {
    const t = drink([D('potion-of-evasion')], { B: mage(['fireball']), E: mage(['fireball']), C: hero() }, ['AC......', '......EB']);
    t.act('item:0').dice([20, 15], [6, 2], [6, 2], [6, 2]);
    bolt(t, 'fireball', { at: [1, 0] });
    expect([lost(t, 'A'), lost(t, 'C')]).toEqual([0, 8]);
    t.end().start('E').dice([20, 15], [6, 1], [6, 1], [6, 1]).act('power:pow.arcane.fireball', { at: [1, 0] } as never);
    expect([lost(t, 'A'), t.left]).toEqual([5, 0]);
    const u = drink([D('potion-of-evasion')], { B: mage(['arcane-bolt']) }, ['A......B']);
    u.act('item:0').dice([20, 15], [12, 5]);
    bolt(u, 'arcane-bolt', 'A');
    expect(lost(u, 'A')).toBe(7);
  });
  it('pot.t3.potion-of-fire-giants-strength (4249): +5 STR for damage and Checks this round, and HP do not change', () => {
    const t = drink([D('potion-of-fire-giants-strength'), 'wpn.longsword'], {}, ['AB']);
    const max = t.u('A').hp;
    t.act('item:0');
    expect([mod(t, 'A', 'STR'), t.u('A').hp]).toEqual([8, max]);
    t.dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(13);
    t.end().round();
    expect(mod(t, 'A', 'STR')).toBe(3);
  });
  it('pot.t3.potion-of-gaseous-form (4250): Fly 8", through walls, no attacks, and no enemy can target you', () => {
    const t = drink([D('potion-of-gaseous-form'), 'wpn.longsword'], { B: foe(gear('wpn.longbow')), C: hero() }, walled('A#C..B..', '.#'));
    expect(t.no('move', [3, 0])).toBeTruthy();
    t.act('item:0');
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.move(3, 0);
    expect(t.u('A').sq).toBe(t.sq(3, 0));
    t.end().start('B');
    expect(t.no('attack:0', 'A')).toBeTruthy();
    t.end().round().start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
  });
  it('pot.t3.potion-of-gaseous-form (4250): Resistant to all damage, no Powers, no Block or Parry, and no objectives', () => {
    const t = drink([D('potion-of-gaseous-form'), 'wpn.longsword', 'shd.wooden-shield'], { B: mage(['fireball']) }, ['A......B'], {}, { nrg: 9, rec: { items: bag([D('potion-of-gaseous-form'), 'wpn.longsword', 'shd.wooden-shield']), powers: ['pow.arcane.arcane-bolt'] } });
    t.act('item:0');
    expect(t.no('power:pow.arcane.arcane-bolt', 'B')).toBeTruthy();
    t.dice([20, 15], [6, 3], [6, 3], [6, 3]);
    bolt(t, 'fireball', { at: [0, 0] });
    expect(lost(t, 'A')).toBe(5);
    expect(t.asked.flatMap((q) => q.options.map((o) => o.id)).filter((o) => /block|parry/.test(o))).toEqual([]);
    expect(flag(t.s, 'noContest', t.id('A'))).toBe(true);
  });
  it('pot.t3.potion-of-greater-arcane-strikes (4251): the next weapon attack deals arcane damage, 3 more, and only that one', () => {
    const t = drink([D('potion-of-greater-arcane-strikes'), 'wpn.longsword'], {}, ['AB'], {}, { ap: 9 });
    t.act('item:0').dice([10, 5]).act('attack:0', 'B');
    expect([dealt(t), types(t)]).toEqual([11, 'arcane']);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect([dealt(t), types(t)]).toEqual([8, 'slashing']);
  });
  it('pot.t3.potion-of-greater-arcane-strikes (4251): a Power counts, and it is gone with the round', () => {
    const who = { rec: { items: bag([D('potion-of-greater-arcane-strikes')]), powers: ['pow.arcane.arcane-bolt'] }, nrg: 9, ap: 9, rules: [FULL] };
    const t = drink([D('potion-of-greater-arcane-strikes')], {}, ['A...B'], {}, who);
    t.act('item:0').dice([20, 15], [12, 5]).act('power:pow.arcane.arcane-bolt', 'B');
    expect([dealt(t), types(t)]).toEqual([8, 'arcane']);
    const u = drink([D('potion-of-greater-arcane-strikes'), 'wpn.longsword'], {}, ['AB']);
    u.act('item:0').end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(u)).toBe(8);
  });
  it('pot.t3.potion-of-heroism (4252): 12 Temporary HP, +2 to Checks, and no new Fright, all for this round', () => {
    const t = drink([D('potion-of-heroism')], {}, ['AB']);
    t.act('item:0').run((g) => { addCond(g, g.s.units[t.id('A')], 'frightened', { by: 1, ent: 'test' }); });
    expect([t.u('A').thp, conds(t, 'A'), sum(t.s, 'check', t.id('A'))]).toEqual([12, [], 2]);
    t.end().round();
    expect([t.u('A').thp, sum(t.s, 'check', t.id('A'))]).toEqual([0, 0]);
  });
  it('pot.t3.potion-of-spellward (4253): a SPI Check keeps the first enemy Power away, and only the first', () => {
    const t = drink([D('potion-of-spellward')], { B: mage(['arcane-bolt']) }, ['A......B']);
    t.act('item:0').dice([20, 15], [20, 19]);
    bolt(t, 'arcane-bolt', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([0, 0]);
    t.dice([20, 15], [12, 5]).act('power:pow.arcane.arcane-bolt', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([7, 0]);
  });
  it('pot.t3.potion-of-spellward (4253): a failed Check uses it up, an area counts, and a weapon attack is not warded', () => {
    const t = drink([D('potion-of-spellward')], { B: mage(['fireball']), C: foe(gear('wpn.longsword')) }, ['AC.....B']);
    t.act('item:0').end().start('C').dice([10, 2]).act('attack:0', 'A');
    expect([lost(t, 'A'), rules(t, 'A')]).toEqual([5, 1]);
    t.dice([20, 15], [20, 2], [6, 2], [6, 2], [6, 2]);
    bolt(t, 'fireball', { at: [0, 0] });
    expect([lost(t, 'A'), rules(t, 'A'), t.left]).toEqual([13, 0, 0]);
  });
  it('pot.t3.potion-of-shadow-teleportation (4254): from beside Cover to beside Cover within 18", seen or not (R-97)', () => {
    const open = drink([D('potion-of-shadow-teleportation')], {}, ['.A........c.B']);
    expect(open.no('item:0')).toBeTruthy();
    const offered = (row: string): { t: Table; at: number[] } => {
      const t = drink([D('potion-of-shadow-teleportation')], {}, [row]);
      t.stop = true;
      t.act('item:0');
      return { t, at: (t.ask?.options ?? []).map((o) => (o as unknown as { sq: number }).sq) };
    };
    const near = offered('cA........c......B');
    expect(near.at).toContain(near.t.sq(9, 0));
    expect(near.at).toContain(near.t.sq(11, 1));
    expect(near.at).not.toContain(near.t.sq(5, 0));
    const far = offered('cA....................cB');
    expect(far.at).not.toContain(far.t.sq(21, 0));
    const edge = offered('cA................c....B');
    expect([edge.at.includes(edge.t.sq(17, 0)), edge.at.includes(edge.t.sq(19, 0))]).toEqual([true, true]);
    const wall = offered('cA..#....c.......B');
    expect(wall.at).toContain(wall.t.sq(8, 0));
  });
  it('pot.t3.potion-of-spider-climb (4255): a Climb costs no extra and needs no Check, this round', () => {
    const t = drink([D('potion-of-spider-climb')], {}, ['A2.....B']);
    t.act('item:0');
    t.dice().move(1, 0);
    expect([t.u('A').sq, t.u('A').z > 0]).toEqual([t.sq(1, 0), true]);
    expect(flag(t.s, 'custom', t.id('A'), { e: { k: 'x' } })).toBe(false);
    expect(moverOf(t.s, t.u('A')).climbAny && moverOf(t.s, t.u('A')).climbCheap && moverOf(t.s, t.u('A')).climbSure).toBe(true);
    t.end().round();
    expect(moverOf(t.s, t.u('A')).climbAny).toBe(false);
  });
  it('pot.t3.potion-of-superior-healing (4256): 3d6 HP to the user', () => {
    const t = drink([D('potion-of-superior-healing')], {}, ['AB'], {}, { hp: 2 });
    t.dice([6, 4], [6, 5], [6, 6]).act('item:0', 'A');
    expect([t.u('A').hp, t.left]).toEqual([17, 0]);
  });
});

describe('Tier 4 potions', () => {
  it('pot.t4.draught-of-fine-fettle (4262): all HP, no negative conditions, and +2 to Checks, for the user or an adjacent ally', () => {
    const t = drink([E('draught-of-fine-fettle')], { C: hero([], { hp: 3, cond: { stunned: true, poisoned: true } }), F: hero() }, ['AC..FB']);
    expect(t.no('item:0', 'F')).toBeTruthy();
    expect(t.no('item:0', 'B')).toBeTruthy();
    expect(t.no('item:0', 'A')).toBe(null);
    t.act('item:0', 'C');
    expect([t.u('C').hp, conds(t, 'C'), sum(t.s, 'check', t.id('C')), sum(t.s, 'check', t.id('A'))]).toEqual([20, [], 2, 0]);
    t.end().round();
    expect(sum(t.s, 'check', t.id('C'))).toBe(0);
  });
  it('pot.t4.oil-of-etherealness (4263): through walls and combatants, never to end inside either', () => {
    const t = drink([E('oil-of-etherealness')], {}, walled('A##B...', '.##'));
    expect(t.no('move', [4, 0])).toBeTruthy();
    t.act('item:0');
    expect(t.no('move', [1, 0])).toBeTruthy();
    expect(t.no('move', [3, 0])).toBeTruthy();
    t.move(4, 0);
    expect(t.u('A').sq).toBe(t.sq(4, 0));
    t.end().round();
    expect(moverOf(t.s, t.u('A')).phase).toBe('none');
  });
  it('pot.t4.oil-of-greater-arcane-vestment (4264): +4 AV on armour, no Critical Hit against you, and not without armour', () => {
    const t = drink([E('oil-of-greater-arcane-vestment'), 'arm.gambeson'], { B: foe(gear('wpn.longsword')) }, ['AB'], {}, { hp: 90 });
    const took = (...dice: [number, number][]): number => { const hp = t.u('A').hp; t.end().start('B').dice(...dice).act('attack:0', 'A'); const n = hp - t.u('A').hp; expect(t.left).toBe(0); t.free().end(); return n; };
    const was = took([10, 8], [3, 2]);
    t.round().start('A').act('item:0');
    expect(took([10, 8], [3, 2])).toBe(was - 4);
    t.round().start('A');
    expect(took([10, 8], [3, 2])).toBe(was);
  });
  it('pot.t4.oil-of-greater-arcane-vestment (4264): a maximum die brings no Critical Hit damage', () => {
    const t = drink([E('oil-of-greater-arcane-vestment'), 'arm.gambeson'], { B: foe(gear('wpn.longsword')) }, ['AB'], {}, { hp: 40 });
    t.act('item:0').end().start('B').dice([10, 10], [3, 2]).act('attack:0', 'A');
    expect([(t.evs('damage').at(-1) as unknown as { crit?: boolean }).crit ?? false, attackCrit(t)]).toEqual([false, false]);
    expect(drink([E('oil-of-greater-arcane-vestment')], {}, ['AB']).no('item:0')).toBeTruthy();
  });
  it('pot.t4.oil-of-sharpness (4265): 4 more damage of the primary type on that weapon, this round', () => {
    const t = drink([E('oil-of-sharpness'), 'wpn.longsword'], {}, ['AB'], {}, { ap: 9 });
    t.act('item:0', { o: [t.u('A').items.findIndex((x) => x.e === 'wpn.longsword')] }).dice([10, 5]).act('attack:0', 'B');
    expect([dealt(t), types(t)]).toEqual([12, 'slashing']);
    t.free().end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
  });
  it('pot.t4.potion-of-broodguard-transformation (4266): no new Fright, Resistant to psychic, +4 STR, +2 AV', () => {
    const t = drink([E('potion-of-broodguard-transformation')], { B: foe(gear('wpn.longsword')) }, ['AB']);
    t.act('item:0').run((g) => { addCond(g, g.s.units[t.id('A')], 'frightened', { by: 1, ent: 'test' }); });
    expect([conds(t, 'A'), mod(t, 'A', 'STR')]).toEqual([[], 7]);
    expect(named(t.s, 'resist', t.id('A'), 'psychic')).toBe(true);
    expect(named(t.s, 'resist', t.id('A'), 'fire')).toBe(false);
    t.end().start('B').dice([10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(9);
    t.round();
    expect(mod(t, 'A', 'STR')).toBe(3);
  });
  it('pot.t4.potion-of-cloud-giants-strength (4267): +6 STR, and 2 more on melee attacks alone', () => {
    const t = drink([E('potion-of-cloud-giants-strength'), 'wpn.longsword'], {}, ['AB']);
    t.act('item:0').dice([10, 5]).act('attack:0', 'B');
    expect([mod(t, 'A', 'STR'), dealt(t)]).toEqual([9, 16]);
    const u = drink([E('potion-of-cloud-giants-strength'), 'wpn.longbow'], {}, ['A....B']);
    u.act('item:0').dice([8, 5]).act('attack:0', 'B');
    expect(dealt(u)).toBe(8);
  });
  it('pot.t4.potion-of-faith-shielding (4268): Resistant to Power damage, not to weapons', () => {
    const t = drink([E('potion-of-faith-shielding')], { B: mage(['arcane-bolt']) }, ['A......B']);
    t.act('item:0').dice([20, 15], [12, 6]);
    bolt(t, 'arcane-bolt', 'A');
    expect(lost(t, 'A')).toBe(4);
    const u = drink([E('potion-of-faith-shielding')], { C: foe(gear('wpn.longsword')) }, ['AC']);
    u.act('item:0').end().start('C').dice([10, 6]).act('attack:0', 'A');
    expect(lost(u, 'A')).toBe(9);
  });
  it('pot.t4.potion-of-faith-shielding (4268): Advantage on a Check against an enemy Power, and on no other', () => {
    const t = drink([E('potion-of-faith-shielding')], { B: mage(['ice-prison']) }, ['AB']);
    t.act('item:0').dice([20, 15], [20, 3], [20, 18]);
    bolt(t, 'ice-prison', 'A');
    expect([conds(t, 'A'), t.left]).toEqual([[], 0]);
    expect(sum(t.s, 'check', t.id('A'))).toBe(0);
    expect(flag(t.s, 'checkAdv', t.id('A'))).toBe(false);
  });
  it('pot.t4.potion-of-flying (4269): Fly 12", and 2 more damage only after 4" of movement this round', () => {
    const make = (row: string): Table => drink([E('potion-of-flying'), 'wpn.longsword'], {}, [row], {}, { ap: 9 }).act('item:0');
    const t = make('A....B');
    expect(speedBy(t, 'A')).toBeGreaterThan(0);
    t.move(4, 0).dice([10, 5]).act('attack:0', 'B');
    expect([dealt(t), flag(t.s, 'custom', t.id('A'), { e: { k: 'x' } })]).toEqual([10, false]);
    expect(sum(t.s, 'fly', t.id('A'))).toBe(12);
    const u = make('A...B');
    u.move(3, 0).dice([10, 5]).act('attack:0', 'B');
    expect(dealt(u)).toBe(8);
    const w = make('A....B');
    w.move(4, 0).end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect([dealt(w), sum(w.s, 'fly', w.id('A'))]).toEqual([8, 0]);
  });
  it('pot.t4.potion-of-immunity (4270): the chosen damage type does nothing, another does', () => {
    const t = drink([E('potion-of-immunity')], { B: mage(['arcane-bolt']) }, ['A......B']);
    t.say('Lightning damage').act('item:0').dice([20, 15], [12, 6]);
    bolt(t, 'arcane-bolt', 'A');
    expect([lost(t, 'A'), named(t.s, 'immune', t.id('A'), 'fire'), named(t.s, 'condImmune', t.id('A'), 'stunned')]).toEqual([0, false, false]);
    t.round();
    expect(named(t.s, 'immune', t.id('A'), 'lightning')).toBe(false);
  });
  it('pot.t4.potion-of-immunity (4270): or the chosen condition cannot be gained', () => {
    const t = drink([E('potion-of-immunity')], {}, ['AB']);
    t.say('The Stunned condition').act('item:0').run((g) => { addCond(g, g.s.units[t.id('A')], 'stunned', { by: 1, ent: 'test' }); addCond(g, g.s.units[t.id('A')], 'slowed', { by: 1, ent: 'test' }); });
    expect(conds(t, 'A')).toEqual(['slowed']);
  });
  it('pot.t4.potion-of-invisibility (4271): a Push keeps it, an attack ends it, and attack damage has Advantage', () => {
    const t = drink([E('potion-of-invisibility'), 'wpn.dagger'], {}, ['AB...'], {}, { ap: 9 }, [3, 0, 0, 0]);
    t.act('item:0').free().act('push', 'B');
    expect(conds(t, 'A')).toEqual(['invisible']);
    const u = drink([E('potion-of-invisibility'), 'wpn.dagger'], {}, ['AB'], {}, { ap: 9 });
    u.act('item:0').free().act('attack:0', 'B');
    expect(last(u).adv.length).toBeGreaterThan(0);
    expect(conds(u, 'A')).toEqual([]);
    const w = drink([E('potion-of-invisibility')], {}, ['AB']);
    w.act('item:0').end().round();
    expect(conds(w, 'A')).toEqual([]);
  });
  it('pot.t4.potion-of-longevity (4272): 12 Temporary HP and Resistant to all damage, this round', () => {
    const t = drink([E('potion-of-longevity')], { B: foe(gear('wpn.longsword')) }, ['AB']);
    t.act('item:0');
    expect(t.u('A').thp).toBe(12);
    t.end().start('B').dice([10, 8]).act('attack:0', 'A');
    expect([t.u('A').thp, t.u('A').hp]).toEqual([7, 20]);
    t.round();
    expect([t.u('A').thp, named(t.s, 'resist', t.id('A'), 'slashing')]).toEqual([0, false]);
  });
  it('pot.t4.potion-of-polymorph (4273): a Beast of LVL 4 or lower: its Speed, AV, and one melee attack with STR once, and own HP', () => {
    const t = drink([E('potion-of-polymorph'), 'wpn.longsword', 'arm.gambeson'], {}, ['.....', '.....', '..A..', '...B.', '.....'], {}, { ap: 9 });
    t.stop = true;
    t.act('item:0');
    t.answer('mon.dire-wolf|mon.dire-wolf.bite');
    while (t.ask?.point === 'square') t.answer(t.ask.options![0].id);
    t.stop = false;
    const w = DB.profile('mon.dire-wolf');
    expect([t.u('A').hp, t.u('A').av, t.u('A').spd / 2, t.u('A').form !== undefined]).toEqual([20, w.av, w.spd, true]);
    expect(t.no('attack:0', 'B')).toBeTruthy();
    expect(named(t.s, 'gearOff', t.id('A'), 'weapons') && named(t.s, 'gearOff', t.id('A'), 'chest') && named(t.s, 'noUse', t.id('A'), 'parry')).toBe(true);
    const bite = DB.nat('mon.dire-wolf.bite').dmg[0].roll, [, n, d, flat] = /(\d+)d(\d+)(?:\s*\+\s*(\d+))?/.exec(bite)!;
    t.dice(...Array.from({ length: Number(n) }, (): [number, number] => [Number(d), 2])).act('nat:mon.dire-wolf.bite', 'B');
    expect([dealt(t), t.left]).toEqual([2 * Number(n) + Number(flat ?? 0) + 3, 0]);
    t.round();
    expect([t.u('A').form, t.u('A').sz]).toEqual([undefined, 1]);
  });
  it('pot.t4.potion-of-protection-from-arrows (4274): +4 AV and Resistance against ranged attacks, nothing against melee', () => {
    const took = (w: string, die: number, n: number, on: boolean): number => {
      const t = drink([E('potion-of-protection-from-arrows')], { B: foe(gear(w)) }, [n ? 'A....B' : 'AB']);
      if (on) t.act('item:0');
      t.end().start('B').dice([die, 7]).act('attack:0', 'A');
      return lost(t, 'A');
    };
    expect([took('wpn.longbow', 8, 1, false), took('wpn.longbow', 8, 1, true)]).toEqual([10, 3]);
    expect(took('wpn.longsword', 10, 0, true)).toBe(10);
  });
  it('pot.t4.potion-of-protection-from-arrows (4274): a ranged Power at you is resisted, so is an area with a Range (R-99, owner)', () => {
    const t = drink([E('potion-of-protection-from-arrows')], { B: mage(['arcane-bolt', 'fireball']) }, ['A......B']);
    t.act('item:0').dice([20, 15], [12, 6]);
    bolt(t, 'arcane-bolt', 'A');
    expect(lost(t, 'A')).toBe(4);
    t.dice([20, 15], [6, 2], [6, 2], [6, 2]).act('power:pow.arcane.fireball', { at: [0, 0] } as never);
    expect(lost(t, 'A')).toBe(8);
  });
  it('pot.t4.potion-of-protection-from-poison (4275): poison goes, and poison and necrotic do nothing this round', () => {
    const t = drink([E('potion-of-protection-from-poison')], {}, ['AB']);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'poisoned', { by: 1, ent: 'test' }); }).act('item:0');
    expect([conds(t, 'A'), named(t.s, 'immune', t.id('A'), 'poison'), named(t.s, 'immune', t.id('A'), 'necrotic'), named(t.s, 'immune', t.id('A'), 'fire')]).toEqual([[], true, true, false]);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'poisoned', { by: 1, ent: 'test' }); });
    expect(conds(t, 'A')).toEqual([]);
    t.end().round();
    expect(named(t.s, 'immune', t.id('A'), 'necrotic')).toBe(false);
  });
  it('pot.t4.potion-of-rage (4276): +1 AP that is lost with the activation, 2 more melee damage, and no new Fright', () => {
    const t = drink([E('potion-of-rage'), 'wpn.longsword'], {}, ['AB'], {}, { ap: 3 });
    t.act('item:0').run((g) => { addCond(g, g.s.units[t.id('A')], 'frightened', { by: 1, ent: 'test' }); });
    expect([t.u('A').ap, conds(t, 'A')]).toEqual([3, []]);
    t.dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(10);
    const u = drink([E('potion-of-rage')], {}, ['AB'], {}, { ap: 3 });
    u.act('item:0');
    expect(u.u('A').ap).toBe(3);
    u.end();
    expect(u.u('A').ap).toBe(2);
  });
  it('pot.t4.potion-of-superior-blindsight (4277): Hidden and Invisible within 18" are targeted, with Advantage, through Cover', () => {
    const make = (row: string, cond: Who['cond'], on = true): Table => { const t = drink([E('potion-of-superior-blindsight'), 'wpn.longbow'], { B: foe({ cond }) }, [row], {}, { ap: 9 }); if (on) t.act('item:0'); return t; };
    expect(make('A....B', { invisible: true }, false).no('attack:0', 'B')).toBeTruthy();
    const t = make('A....B', { invisible: true });
    t.free().act('attack:0', 'B');
    expect([last(t).adv.length > 0, last(t).dis]).toEqual([true, []]);
    expect(make('A....B', { hidden: true }).no('attack:0', 'B')).toBe(null);
    expect(make('A..cc..B', {}).no('attack:0', 'B')).toBe(null);
    expect(make('A..#...B', {}).no('attack:0', 'B')).toBeTruthy();
    expect(make('A...................B', { invisible: true }).no('attack:0', 'B')).toBeTruthy();
  });
  it('pot.t4.potion-of-superior-blindsight (4277): ignores Blinded, and physical Cover still counts', () => {
    const t = drink([E('potion-of-superior-blindsight'), 'wpn.longbow'], {}, ['A...cB'], {}, { ap: 9, cond: { blinded: true } });
    t.act('item:0').act('attack:0', 'B');
    expect(last(t).dis.join()).toMatch(/Cover/i);
    expect(last(t).dis.join()).not.toMatch(/Blinded/i);
  });
  it('pot.t4.potion-of-superior-darkvision (4278): sees in non-magical Darkness within 24"', () => {
    const t = drink([E('potion-of-superior-darkvision')], {}, ['AB']);
    t.act('item:0');
    expect(sum(t.s, 'darkvision', t.id('A'))).toBe(24);
    expect(flag(t.s, 'superDark', t.id('A'))).toBe(false);
    t.end().round();
    expect(sum(t.s, 'darkvision', t.id('A'))).toBe(0);
  });
  it('pot.t4.potion-of-superior-arcane-strikes (4279): the next two attacks or Powers, 5 more arcane damage each', () => {
    const who: Partial<Who> = { rec: { items: [{ e: E('potion-of-superior-arcane-strikes'), q: 1 }, { e: 'wpn.club', q: 1, slot: 'main' as const }], powers: ['pow.arcane.arcane-bolt'] }, nrg: 9, ap: 9, rules: [FULL] };
    const t = drink([E('potion-of-superior-arcane-strikes')], {}, ['AB'], {}, who);
    t.act('item:0').dice([4, 3]).act('attack:0', 'B');
    expect([dealt(t), types(t)]).toEqual([11, 'arcane']);
    t.dice([20, 15], [12, 4]).act('power:pow.arcane.arcane-bolt', 'B');
    expect([dealt(t), types(t)]).toEqual([9, 'arcane']);
    t.dice([4, 3], [4, 3]).act('attack:0', 'B');
    expect([dealt(t), types(t)]).toEqual([6, 'blunt']);
  });
  it('pot.t4.potion-of-speed (4280): +1 AP for this activation, and +3" Speed until the end of the round', () => {
    const t = drink([E('potion-of-speed')], {}, ['A...........B'], {}, { ap: 3 });
    const was = speedBy(t, 'A');
    t.act('item:0');
    expect([t.u('A').ap, speedBy(t, 'A')]).toEqual([3, was + 6]);
    t.end();
    expect([t.u('A').ap, speedBy(t, 'A')]).toEqual([2, was + 6]);
    t.round();
    expect(speedBy(t, 'A')).toBe(was);
  });
  it('pot.t4.stone-salve (4281): Immobilized, Stunned, and Prone go, 1d6 HP, for the user or an adjacent ally', () => {
    const t = drink([E('stone-salve')], { C: hero([], { hp: 3, cond: { immobilized: true, stunned: true, prone: true, slowed: true } }), F: hero() }, ['AC..FB']);
    expect(t.no('item:0', 'F')).toBeTruthy();
    t.dice([6, 4]).act('item:0', 'C');
    expect([conds(t, 'C'), t.u('C').hp, t.left]).toEqual([['slowed'], 7, 0]);
  });
});
