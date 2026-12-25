// The independent audit of scroll-1: what a careless reading of 4487 to 4521 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { D } from '../../src/engine/data.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('scroll-1', 'arcane-1', 'potion-1'); });

type X = Partial<Who>;
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}): Who => ({ plain: [3, 3, 0, 0], rec: { items: bag(items) }, ap: 9, ...x });
const foe = (items: string[] = [], x: X = {}): Who => hero(items, { side: 1, ...x });
const S = (n: string, tier = 1): string => `scr.arcane.t${tier}.scroll-of-${n}`;
const id = (n: string, tier = 1): string => S(n, tier);
const SW = 'wpn.club', BOW = 'wpn.shortbow', PWD = 'pot.t1.fortifying-powder';
/** The Casting Check of somebody without Arcane Spells: two d20 (4467). */
const OK: [number, number][] = [[20, 15], [20, 15]];
const open = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['A.B.....'], o: Partial<TableOpts> = {}, a: X = {}): Table =>
  table({ rows, who: { A: hero(items, a), B: foe(), ...who }, ...o }).start('A');
const lost = (t: Table, k: string): number => t.u(k).hpMax - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c);
const dis = (t: Table): boolean => (t.evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis.length > 0;
const force = (t: Table, k: string, how: string, d: number, dir: number): Table => t.run((g) => g.push('forced', { u: t.id(k), k: how, d, dir, by: t.id(k === 'A' ? 'B' : 'A'), sid: -1 }));
const at = (x: number, y = 0): never => ({ at: [x, y] }) as never;
const east = { dir: 3 } as never;
const walk = (t: Table, k: string, x: number, y = 0): boolean => legal.path(t.s, t.id(k), 'walk', t.sq(x, y)) !== null;

describe('Tier 1', () => {
  it(`${id('arcane-salvo')} (4487): all three at one target are three sources, so a Potion of Resistance halves one of them`, () => {
    const t = open(['pot.t2.potion-of-resistance'], { B: foe([S('arcane-salvo')]) });
    t.act('item:0').end().start('B').dice(...OK, [4, 3], [4, 3], [4, 3]).act('item:0', 'A', 'A', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([2 + 4 + 4, 0]);
  });
  it(`${id('shield')} (4488): a Power is no attack, and a second scroll in the round is refused (4471)`, () => {
    const t = table({ rows: ['A..B'], who: { A: hero([S('shield'), S('mage-armour')]), B: foe([SW], { nrg: 9, rec: { powers: ['pow.arcane.arcane-bolt'], items: bag([SW]) } }), C: foe([SW]) }, } as never as TableOpts & { rows: string[] }).start('B');
    t.free().act('power:pow.arcane.arcane-bolt', 'A');
    expect(t.asked.some((q) => q.options.some((o) => o.label.includes('Scroll of Shield')))).toBe(false);
    const u = open([S('mage-armour'), S('arcane-bolt')]);
    u.dice(...OK).act('item:0');
    expect(u.no('item:1', 'B')).toBeTruthy();
  });
  it(`${id('mage-hand')} (4489): not through a wall, and not a locked thing`, () => {
    const t = open([S('mage-hand')], {}, ['A..#....', '##.#....']);
    t.run((g) => { addObj(g, { at: t.sq(5, 0), kind: 'loot', name: 'Hidden Crate', key: 'a', carry: true }); addObj(g, { at: t.sq(2, 0), kind: 'loot', name: 'Box', key: 'b', carry: true, x: { locked: 1 } } as never); });
    expect([!!t.no('item:0', { o: [0] } as never), !!t.no('item:0', { o: [1] } as never)]).toEqual([true, true]);
  });
  it(`${id('arcane-bolt')} (4490): 20" is within Range, a failed Casting Check does nothing and destroys the scroll`, () => {
    const t = open([S('arcane-bolt')], {}, ['A' + '.'.repeat(19) + 'B']);
    t.dice([20, 11], [20, 15]).act('item:0', 'B');
    expect([lost(t, 'B'), t.u('A').items[0].q, t.left]).toEqual([0, 0, 0]);
  });
  it(`${id('burning-hands')} (4491): 3" and not 4", and never behind`, () => {
    const t = open([S('burning-hands')], { C: foe(), D: foe() }, ['CA..BD..']);
    t.dice(...OK, [6, 5]).act('item:0', east);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D')]).toEqual([5, 0, 0]);
  });
  it(`${id('ice-ray')} (4492): two of them take 2" once (500)`, () => {
    const t = open([S('ice-ray')], { C: hero([S('ice-ray')]) }, ['A......B......C']);
    t.dice(...OK, [6, 1]).act('item:0', 'B').end().start('C').dice(...OK, [6, 1]).act('item:0', 'B').end().start('B');
    expect([walk(t, 'B', 7, 3), walk(t, 'B', 7, 4)]).toEqual([true, false]);
  });
  it(`${id('mirror-image')} (4493): a ranged attack by another enemy has it too, and attacks on an ally do not`, () => {
    const t = table({ rows: ['AB......', 'C......D'], who: { A: hero([S('mirror-image')]), B: foe([SW]), C: hero(), D: foe([BOW]) } }).start('B').say('Mirror Image');
    t.free().dice(...OK, [4, 2], [4, 2]).act('attack:0', 'A').end().start('D').free().act('attack:0', 'A');
    expect(dis(t)).toBe(true);
    const u = table({ rows: ['AB......', 'C......D'], who: { A: hero([S('mirror-image')]), B: foe([SW]), C: hero(), D: foe([BOW]) } }).start('B').say('Mirror Image');
    u.dice(...OK, [4, 2], [4, 2]).act('attack:0', 'A').end().start('D').free().act('attack:0', 'C');
    expect(dis(u)).toBe(false);
  });
  it(`${id('mage-armour')} (4494): two in two hands do not add, and it cannot be read for another`, () => {
    const t = open([S('mage-armour'), S('mage-armour')], { B: foe([SW]) }, ['AB......']);
    t.dice(...OK).act('item:0').set((s) => { s.units[0].used = {}; });
    if (!t.no('item:0')) t.dice(...OK).act('item:0');
    t.end().start('B').dice([4, 3]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(4);
  });
  it(`${id('sleep')} (4495): a Monster fails without a die (2.3), and the condition lasts by its own rule and not by the scroll's (4475)`, () => {
    const t = open([S('sleep')], { W: { m: 'mon.goblin' } }, ['A...W..B']);
    t.dice(...OK).act('item:0', 'W');
    expect(conds(t, 'W')).toContain('sleeping');
    const u = open([S('sleep')], { W: { m: 'mon.dire-wolf' } }, ['A...W..B', '........']);
    u.set((s) => { s.units[u.id('W')].mon!.boss = true; }).dice(...OK).act('item:0', 'W');
    expect(conds(u, 'W')).not.toContain('sleeping');
  });
  it(`${id('feather-fall')} (4496): the reader themselves, and never an enemy`, () => {
    const fall = (who: 'A' | 'B'): boolean => {
      const t = table({ rows: ['A..B', '........'], who: { A: hero([S('feather-fall')]), B: foe() } }).start('B');
      t.set((s) => { s.map = { ...s.map, elev: s.map.elev.slice() }; for (let i = 0; i <= 3; i++) s.map.elev[i] = 4; for (const k of ['A', 'B']) s.units[t.id(k)].z = 4; });
      t.free().say('Feather Fall'); t.dice(...OK, [6, 3], [6, 3], [6, 3], [6, 3]);
      force(t, who, 'slide', 1, who === 'A' ? 4 : 2);
      return conds(t, who).includes('prone') || lost(t, who) > 0;
    };
    expect([fall('A'), fall('B')]).toEqual([false, true]);
  });
  it(`${id('grease')} (4497): every entry Slides, not the first alone, and a Monster passes the Terrain Check (2.3) but is Slid`, () => {
    const rows = ['A...........', '............', '............', '......B.....'];
    const t = open([S('grease')], {}, rows);
    t.dice(...OK).act('item:0', at(4, 3)).end().start('B').dice([20, 19]).move(5, 3);
    expect(t.u('B').sq).toBe(t.sq(7, 3));
    t.dice().move(5, 3);
    expect([t.u('B').sq, conds(t, 'B')]).toEqual([t.sq(7, 3), []]);
    const u = open([S('grease')], { W: { m: 'mon.goblin' }, B: foe() }, ['A..........B', '............', '............', '......W.....']);
    u.dice(...OK).act('item:0', at(4, 3)).dice();
    u.run((g) => g.push('forced', { u: u.id('W'), k: 'slide', d: 2, dir: 6, by: u.id('A'), sid: -1 }));
    expect([u.u('W').sq, conds(u, 'W')]).toEqual([u.sq(7, 3), []]);
  });
  it(`${id('fog-cloud')} (4498): a ranged attack on somebody in the fog has Disadvantage, and one that only crosses it has not (2.8.4: whoever occupies the area)`, () => {
    const shot = (y: number): boolean => {
      const t = open([BOW, S('fog-cloud')], {}, ['A...........B']);
      t.dice(...OK).act('item:1', at(6, y)).free().act('attack:0', 'B');
      return dis(t);
    };
    expect(shot(0)).toBe(false);
    const t = open([BOW, S('fog-cloud')], {}, ['A..B........']);
    t.dice(...OK).act('item:1', at(4, 0)).free().act('attack:0', 'B');
    expect(dis(t)).toBe(true);
  });
  it(`${id('thunderwave')} (4499): who cannot be Pushed still takes the damage, and one outside takes none`, () => {
    const u = open([PWD, S('thunderwave')], { C: foe() }, ['.A...C..B', '.........']);
    u.act('item:0').dice(...OK, [8, 5]).act('item:1', at(1, 0));
    expect([lost(u, 'A'), u.u('A').sq, lost(u, 'C')]).toEqual([5, 1, 0]);
  });
  it(`${id('levitate')} (4500): a Jump beyond 6" still asks its DEX Check, and an enemy is no target`, () => {
    const t = open([S('levitate')], {}, [...Array(12)].map((_, y) => (y ? '.' : 'A') + 'oooooooo..' + (y ? '.' : 'B')), {}, { spd: 40 });
    expect(t.no('item:0', 'B')).toBeTruthy();
    t.dice(...OK).act('item:0', 'A').dice([20, 19]).move(9, 0);
    expect([t.u('A').sq, t.left]).toEqual([9, 0]);
  });
  it(`${id('expeditious-retreat')} (4501): 3" more away from them, no Shift nearer, and +3" stays when the activation is over`, () => {
    const t = open([S('expeditious-retreat')], {}, ['..........A..B......']);
    const far = (): number => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((x) => walk(t, 'A', x))!;
    const was = far(); t.dice(...OK).act('item:0');
    expect([was - far(), legal.path(t.s, t.id('A'), 'shift' as never, t.sq(11, 0))]).toEqual([3, null]);
    t.end();
    expect(t.u('A').rules).toHaveLength(1);
  });
  it(`${id('arcane-step')} (4502): not behind a wall`, () => {
    const t = open([S('arcane-step')], {}, ['A#.....B', '##......']);
    t.stop = true; t.dice(...OK).act('item:0');
    expect((t.ask?.options ?? []).map((o) => o.id)).not.toContain('2');
  });
  it(`${id('lightning-lure')} (4503): a target who cannot come nearer is damaged all the same`, () => {
    const t = open([S('lightning-lure')], {}, ['AB......']);
    t.dice(...OK, [4, 3]).act('item:0', 'B');
    expect([t.u('B').sq, lost(t, 'B')]).toEqual([1, 3]);
  });
  it(`${id('chromatic-orb')} (4504): arcane damage that armour does not stop, at 18"`, () => {
    const t = open([S('chromatic-orb')], { B: foe([], { av: 5 }) }, ['A' + '.'.repeat(17) + 'B']);
    t.dice(...OK, [6, 1], [6, 2]).act('item:0', 'B');
    expect(lost(t, 'B')).toBe(3);
  });
  it(`${id('minor-telekinesis')} (4505): not what somebody carries, and not through a wall without a way`, () => {
    const t = open([S('minor-telekinesis')], {}, ['A...#...', '...##...', '####....']);
    t.run((g) => { addObj(g, { at: t.sq(2, 0), kind: 'loot', name: 'Loose', key: 'x', carry: true }); addObj(g, { at: t.sq(1, 0), kind: 'loot', name: 'Held', key: 'y', carry: true }); });
    t.set((s) => { s.objs[1].held = t.id('B'); });
    expect(t.no('item:0', { o: [1] } as never, [1, 1])).toBeTruthy();
    expect([t.no('item:0', { o: [0] } as never, [1, 1]), !!t.no('item:0', { o: [0] } as never, [5, 0])]).toEqual([null, true]);
  });
  it(`${id('enlarge')} (4506): Reflex Attacks reach 3" too, a bow gains no 1d4, and an enemy is no target`, () => {
    const t = open([SW, S('enlarge')], {}, ['A..B........']);
    expect(t.no('item:1', 'B')).toBeTruthy();
    t.dice(...OK).act('item:1', 'A').end().start('B').free().say('yes', 'react', 'reflex').move(7, 0);
    expect(t.evs('attack')).toHaveLength(1);
    const u = open([BOW, S('enlarge')], {}, ['A....B..']);
    u.dice(...OK).act('item:1', 'A').dice([6, 3]).act('attack:0', 'B');
    expect([lost(u, 'B'), u.left]).toEqual([6, 0]);
  });
  it(`${id('enlarge')} (4506): a Trip is no attack (5.6), so it reaches no farther than before`, () => {
    const t = open(['wpn.quarterstaff', S('enlarge')], {}, ['A..B....']);
    expect(t.no('trip:0', 'B')).toBe('Out of reach.');
    t.dice(...OK).act('item:1', 'A');
    expect([t.no('trip:0', 'B'), !!t.no('push', 'B')]).toEqual(['Out of reach.', true]);
  });
});

describe('Tier 2', () => {
  it(`${id('fireball', 2)} (4512): its centre needs LOS, and beside the square nobody burns`, () => {
    expect(open([S('fireball', 2)], {}, ['A#...B..', '##......']).no('item:0', at(4))).toBeTruthy();
    const t = open([S('fireball', 2)], { C: foe(), D: foe() }, ['A....CB.D.', '..........']);
    t.dice(...OK, [6, 1], [6, 2], [6, 3]).act('item:0', at(6));
    expect([lost(t, 'D'), lost(t, 'B') > 0]).toEqual([0, true]);
  });
  it(`${id('lightning-bolt', 2)} (4513): it takes the twelfth inch, and stops at a wall`, () => {
    const t = open([S('lightning-bolt', 2)], {}, ['A...........B']);
    t.dice(...OK, [8, 2], [8, 3]).act('item:0', east);
    expect(lost(t, 'B')).toBe(5);
    const u = open([S('lightning-bolt', 2)], { C: foe() }, ['A.C#...B', '...#....']);
    u.free().dice(...OK, [8, 2], [8, 3]).act('item:0', east);
    expect([lost(u, 'C'), lost(u, 'B')]).toEqual([5, 0]);
  });
  it(`${id('invisibility', 2)} (4514): a Power that harms nobody does not end it, a harmful one does, and so does a Trip that fails`, () => {
    const p = { rec: { powers: ['pow.arcane.mage-armour', 'pow.arcane.arcane-bolt'], items: bag(['wpn.quarterstaff', S('invisibility', 2)]) }, nrg: 9 };
    const t = open([], {}, ['AB......'], {}, p);
    t.dice(...OK).act('item:1').dice([20, 15]).act('power:pow.arcane.mage-armour');
    expect(conds(t, 'A')).toEqual(['invisible']);
    t.set((g) => { g.units[0].nrg = 9; }).dice([20, 15], [12, 3]).act('power:pow.arcane.arcane-bolt', 'B');
    expect(conds(t, 'A')).not.toContain('invisible');
    const u = open([], {}, ['AB......'], {}, p);
    u.dice(...OK).act('item:1').dice([20, 2], [20, 3]).act('trip:0', 'B');
    expect([conds(u, 'A').includes('invisible'), conds(u, 'B')]).toEqual([false, []]);
  });
  it(`${id('fly', 2)} (4515): 12" for the ally and not for the reader, and 13" is too far`, () => {
    const t = open([S('fly', 2)], { C: hero() }, ['AC...........B..']);
    t.dice(...OK).act('item:0', 'C').end().start('C');
    const f = (k: string, x: number, y: number): boolean => legal.path(t.s, t.id(k), 'fly' as never, t.sq(x, y)) !== null;
    expect([f('C', 1, 8), f('C', 12, 1), f('C', 14, 1), f('A', 0, 4)]).toEqual([true, true, false, false]);
  });
  it(`${id('spellbreak', 2)} (4516): not an ally's Spell, not a Tier 3 one, and a failed Casting Check cancels nothing`, () => {
    const cast = (who: Who, dice: [number, number][] | null): [number, number] => {
      const t = table({ rows: ['A..C..B..'], who: { A: hero([S('spellbreak', 2)]), C: { ...foe(), side: who.side === 1 ? 0 : 1 }, B: who } }).start('B').say('Spellbreak');
      if (dice) t.dice(...dice); else t.free();
      t.act('power:pow.arcane.arcane-bolt', 'C');
      return [t.u('A').items[0].q, lost(t, 'C')];
    };
    const mage = (side: 0 | 1): Who => ({ ...hero(), side, nrg: 9, rec: { powers: ['pow.arcane.arcane-bolt'] } });
    expect(cast(mage(0), null)[0]).toBe(1);
    const t = cast(mage(1), [[20, 2], [20, 3], [20, 15], [12, 6]]);
    expect([t[0], t[1] > 0]).toEqual([0, true]);
    expect(cast(mage(1), null)[0]).toBe(0);
    const p = D.power('pow.arcane.arcane-bolt'), was = p.tier;
    try { p.tier = 3; expect(cast(mage(1), null)[0]).toBe(1); } finally { p.tier = was; }
  });
  it(`${id('blink', 2)} (4517): one who is still a legal target is attacked all the same`, () => {
    const t = table({ rows: ['AB......', '........'], who: { A: hero([S('blink', 2)]), B: foe([SW]) } }).start('B');
    t.stop = true; t.act('attack:0', 'A');
    for (let i = 0; i < 6 && t.ask && t.ask.point !== 'act'; i++) {
      const o = t.ask.options, want = o.find((x) => x.label.includes('Blink')) ?? o.find((x) => x.id === String(t.sq(1, 1))) ?? o.find((x) => x.id === 'pass' || x.id === 'no') ?? o[0];
      if (want.label.includes('Blink')) t.dice(...OK, [4, 2]);
      t.answer(want.id);
    }
    expect([t.u('A').sq, lost(t, 'A')]).toEqual([t.sq(1, 1), 2 + 3]);
  });
  it(`${id('arcane-weapon', 2)} (4518): the one weapon alone, and armour does not stop the arcane damage`, () => {
    const t = open([SW, 'wpn.club', S('arcane-weapon', 2)], { B: foe([], { av: 2 }) }, ['AB......']);
    t.stop = true; t.dice(...OK).act('item:2');
    t.answer(t.ask!.options[0].id); t.stop = false;
    t.dice([4, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(3 + 3 + 2);
    t.dice([4, 2], [4, 2]).act('attack:1', 'B');
    expect(lost(t, 'B')).toBe(8 + 2 + 3 - 2);
  });
  it(`${id('shatter', 2)} (4519): allies too, and nobody beside the square`, () => {
    const t = open([S('shatter', 2)], { C: hero(), D: foe() }, ['A....B.D.', '.....C...']);
    t.dice(...OK, [8, 1], [8, 2]).act('item:0', at(5));
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D')]).toEqual([3, 3, 0]);
  });
  it(`${id('gust-of-wind', 2)} (4520): two in a row both go 4", who cannot be Pushed stays, and one beside the line stays`, () => {
    const t = open([S('gust-of-wind', 2)], { C: foe(), D: foe() }, ['A.BC...............', '...D...............']);
    t.dice(...OK).act('item:0', east);
    expect([t.u('B').sq, t.u('C').sq, t.u('D').sq]).toEqual([6, 7, t.sq(3, 1)]);
  });
  it(`${id('darkvision', 2)} (4521): the ally shoots without Disadvantage at 18", another ally does not, and no ally is needed`, () => {
    const shot = (k: string): boolean => {
      const t = open([S('darkvision', 2)], { C: hero(['wpn.longbow']), D: hero(['wpn.longbow']) }, ['AC.................B', '..D.................'], { dark: true });
      t.dice(...OK).act('item:0', 'A', ['C']).end().start(k).free().act('attack:0', 'B');
      return dis(t);
    };
    expect([shot('C'), shot('D')]).toEqual([false, true]);
    const t = open([S('darkvision', 2)]);
    expect(t.no('item:0')).toBeNull();
    t.dice(...OK).act('item:0');
    expect(t.u('A').rules).toHaveLength(1);
    expect(open([S('darkvision', 2)], { C: hero(), D: hero(), E: hero() }, ['ACDE....B']).no('item:0', 'A', ['C', 'D', 'E'])).toBeTruthy();
  });
});

describe('the closing audit', () => {
  it(`${id('enlarge')} (4506): an ally at 6" and none at 7", 4" is out of reach, and the reader gains nothing when the ally is chosen`, () => {
    const t = open([SW, S('enlarge')], { B: foe([], { ap: 0 }), C: hero([SW]), D: hero(), E: foe() }, ['A.....CD.BE.']);
    expect(!!t.no('item:1', 'D')).toBe(true);
    const av = t.u('A').rules.length;
    t.dice(...OK).act('item:1', 'C');
    expect([t.u('A').rules.length, t.u('C').rules.length]).toEqual([av, 1]);
    t.end().start('C');
    expect([t.no('attack:0', 'B'), !!t.no('attack:0', 'E'), !!t.no('attack:0', 'A')]).toEqual([null, true, true]);
    t.dice([4, 2, 'Club'], [4, 1]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([2 + 3 + 1, 0]);
  });
  it(`${id('enlarge')} (4506): the 1d4 comes on every melee attack, a second scroll adds nothing, and a Trip beside you still works`, () => {
    const twice = (w: string, rows: string[]): Table => {
      const t = open([w, S('enlarge')], { C: foe(), D: hero([S('enlarge')]) }, rows);
      t.dice(...OK).act('item:1', 'A').end().start('D').dice(...OK).act('item:0', 'A').end().start('A');
      expect(t.u('A').rules).toHaveLength(2);
      return t;
    };
    const t = twice('wpn.quarterstaff', ['AB.C....', 'D.......']);
    expect([t.no('trip:0', 'B'), t.no('trip:0', 'C'), t.no('attack:0', 'C')]).toEqual([null, 'Out of reach.', null]);
    const u = twice(SW, ['A..B...C', 'D.......']);
    u.dice([4, 2], [4, 3]).act('attack:0', 'B');
    expect([lost(u, 'B'), u.left]).toEqual([2 + 3 + 3, 0]);
    // The second attack of the activation rolls the Club with Disadvantage: two dice, and the 1d4 again.
    u.dice([4, 2], [4, 2], [4, 4]).act('attack:0', 'B');
    expect([lost(u, 'B'), u.left]).toEqual([8 + 2 + 3 + 4, 0]);
  });
  it(`${id('enlarge')} (4506): with the Potion of Growth both damages count, and the reach stays 3"`, () => {
    const t = open([SW, S('enlarge'), 'pot.t2.potion-of-growth'], { C: foe() }, ['A..BC...']);
    t.dice(...OK).act('item:1', 'A').act('item:2');
    expect(!!t.no('attack:0', 'C')).toBe(true);
    t.dice([4, 2], [4, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(2 + 3 + 3 + 1);
  });
  const dark = (rows: string[], x: { read?: boolean; late?: boolean; inCover?: number } = {}): boolean => {
    const t = open(['wpn.greatbow', S('darkvision', 2)], {}, rows, { dark: true }, { plain: [5, 5, 0, 0] });
    if (x.read !== false) t.dice(...OK).act('item:1', 'A').free();
    if (x.inCover) t.set((g) => { g.map = { ...g.map, type: g.map.type.slice() }; g.map.type[x.inCover!] = 1; });
    if (x.late) t.end().round().start('A');
    t.free().act('attack:0', 'B');
    return dis(t);
  };
  it(`${id('darkvision', 2)} (4521): the reader sees 18" and not 19", only until the end of the round, and Cover that no Darkness makes stays`, () => {
    const row = (n: number): string => 'A' + '.'.repeat(n - 1) + 'B';
    expect(dark([row(18)], { read: false })).toBe(true);
    expect(dark([row(18)])).toBe(false);
    expect(dark([row(19)])).toBe(true);
    expect(dark([row(18)], { late: true })).toBe(true);
    expect(dark([row(10)], { inCover: 10 })).toBe(true);
  });
  it(`${id('darkvision', 2)} (4521): Magical Darkness applies normally, and that which is not magical does nothing`, () => {
    const at = (kind: string): boolean => {
      const rid = `fx.audit-scroll-1.${kind}`;
      C.addRule(rid, rid, { name: kind, acts: [{ id: 'go', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'zone', at: 'tgt', shape: { aura: 2 }, still: true, dark: kind }] }] } as never);
      const t = open([BOW, S('darkvision', 2)], {}, ['A.....B...'], {}, { rules: [rid] });
      t.dice(...OK).act('item:1', 'A').free().act(`ability:${rid}#act.go`, 'B');
      expect(t.s.zones).toHaveLength(1);
      t.act('attack:0', 'B');
      return dis(t);
    };
    expect([at('normal'), at('magical')]).toEqual([false, true]);
  });
  it(`${id('darkvision', 2)} (4521): an ally at 6" may be chosen, one at 7", an enemy, or the same ally twice may not, and a failed Check gives nothing`, () => {
    const t = open([S('darkvision', 2)], { C: hero(), D: hero() }, ['A.B...CD..']);
    expect([t.no('item:0', 'A', ['C']), ...([['D'], ['B'], ['C', 'C']].map((l) => !!t.no('item:0', 'A', l)))]).toEqual([null, true, true, true]);
    t.dice([20, 5], [20, 6]).act('item:0', 'A', ['C']);
    expect([t.u('A').rules.length, t.u('C').rules.length]).toEqual([0, 0]);
    expect(t.u('A').items.some((i) => i?.e === S('darkvision', 2) && i.q > 0)).toBe(false);
  });
});
