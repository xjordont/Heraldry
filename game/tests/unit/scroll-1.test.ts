import { beforeAll, describe, expect, it } from 'vitest';
import { addObj } from '../../src/scenarios/objects.ts';
import { darkAt } from '../../src/engine/space.ts';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('scroll-1', 'arcane-1'); });

type X = Partial<Who>;
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}, ab: [number, number, number, number] = [3, 3, 0, 0]): Who => ({ plain: ab, rec: { items: bag(items) }, ...x });
const foe = (x: X = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, hp: 20, ...x });
const S = (n: string, tier = 1): string => `scr.arcane.t${tier}.scroll-of-${n}`;
/** The Casting Check of somebody with no access to Arcane Spells: two d20, both 15 (4466, 4467). */
const OK: [number, number][] = [[20, 15], [20, 15]];
/** A holds these items, the last of them a scroll, and acts first. */
const open = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['A.B.....'], a: X = {}, o: Record<string, unknown> = {}): Table =>
  table({ rows, who: { A: hero(items, { ap: 9, ...a }), B: foe(), ...who }, ...o } as never).start('A');
const lost = (t: Table, k: string): number => t.u(k).hpMax - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c);
const rules = (t: Table, k: string): number => t.u(k).rules.length;
/** B attacks A, who answers with this scroll. */
const struck = (scroll: string, x: { rows?: string[]; weapon?: string; a?: X } = {}): Table => {
  const t = table({ rows: x.rows ?? ['AB......'], who: { A: hero([scroll], x.a), B: foe({ rec: { items: bag([x.weapon ?? 'wpn.shortsword']) } }) } }).start('B');
  return t.say(C.name(scroll));
};

describe('Tier 1 arcane scrolls', () => {
  it('scr.arcane.t1.scroll-of-arcane-salvo (4487): three 1d4 + 1 rolls, no INT, shared among 1 to 3 targets within 24", and the scroll is gone', () => {
    const t = open([S('arcane-salvo')], { C: foe() }, ['A.B.....', '........', '..C.....']);
    t.dice(...OK, [4, 1], [4, 2], [4, 3]).act('item:0', 'B', 'C', 'B');
    expect([lost(t, 'B'), lost(t, 'C'), t.left, t.u('A').ap, t.u('A').items[0].q]).toEqual([2 + 4, 3, 0, 8, 0]);
    expect(t.evs('damage')).toHaveLength(3);
    expect(open([S('arcane-salvo')], { C: foe() }, ['A.' + '.'.repeat(23) + 'B', 'C']).no('item:0', 'B', 'C', 'C')).toBeTruthy();
  });
  it('scr.arcane.t1.scroll-of-shield (4488): as a Reaction to being chosen by an attack, +3 AV until the end of the round', () => {
    const t = struck(S('shield'));
    t.dice(...OK, [6, 5]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.u('A').ap < 3, t.u('A').items[0].q]).toEqual([5 + 3 - 3, true, 0]);
    expect(rules(t, 'A')).toBe(1);
    t.free().end().round();
    expect(rules(t, 'A')).toBe(0);
    expect(open([S('shield')]).no('item:0')).toBeTruthy();
  });
  it('scr.arcane.t1.scroll-of-mage-hand (4489): Interact with one thing within 6", and no farther', () => {
    const t = open([S('mage-hand')], {}, ['A...........']);
    t.run((g) => { addObj(g, { at: t.sq(3, 0), kind: 'loot', name: 'Crate', key: 'crate', carry: true }); addObj(g, { at: t.sq(8, 0), kind: 'loot', name: 'Far Crate', key: 'far', carry: true }); });
    expect(t.no('item:0', { o: [1] } as never)).toBeTruthy();
    // D-538: a loose thing is only moved, so its new space must be named.
    expect(t.no('item:0', { o: [0] } as never)).toBe('Choose a square.');
    expect(t.no('item:0', { o: [0] } as never, [5, 0])).toBeNull();
    t.dice(...OK).act('item:0', { o: [0] } as never, [5, 0]);
    expect(t.s.objs[0].sq).toBe(t.sq(5, 0));
  });
  it('scr.arcane.t1.scroll-of-arcane-bolt (4490): 1d8 lightning at up to 20"', () => {
    const t = open([S('arcane-bolt')]);
    t.dice(...OK, [8, 6]).act('item:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([6, 0]);
    expect(open([S('arcane-bolt')], {}, ['A....................B']).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.arcane.t1.scroll-of-burning-hands (4491): 1d6 fire to all in a Cone 3", allies too, one roll', () => {
    const t = open([S('burning-hands')], { C: hero(), D: foe() }, ['A.BC...D']);
    t.dice(...OK, [6, 4]).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'A'), t.left]).toEqual([4, 4, 0, 0, 0]);
  });
  it('scr.arcane.t1.scroll-of-ice-ray (4492): 1d6 ice and -2" Speed until the end of the round, within 18"', () => {
    const t = open([S('ice-ray')]);
    t.dice(...OK, [6, 5]).act('item:0', 'B');
    expect([lost(t, 'B'), rules(t, 'B')]).toEqual([5, 1]);
    t.end().start('B');
    expect(legal.path(t.s, t.id('B'), 'walk', t.sq(6, 0))).toBeNull();
    expect(legal.path(t.s, t.id('B'), 'walk', t.sq(5, 0))).not.toBeNull();
    t.free().end().round();
    expect(rules(t, 'B')).toBe(0);
  });
  it('scr.arcane.t1.scroll-of-mirror-image (4493): attacks against the reader have Disadvantage on damage until the end of the round', () => {
    const t = struck(S('mirror-image'));
    t.dice(...OK, [6, 5], [6, 2]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([2 + 3, 0]);
    t.dice([6, 6], [6, 1]).act('attack:0', 'A');
    expect(t.left).toBe(0);
    t.free().end().round();
    expect(rules(t, 'A')).toBe(0);
  });
  it('scr.arcane.t1.scroll-of-mage-armour (4494): self only, +2 AV until the end of the round', () => {
    const t = open([S('mage-armour')], { B: foe({ rec: { items: bag(['wpn.shortsword']) } }), C: hero() }, ['ABC.....']);
    t.dice(...OK).act('item:0');
    expect([rules(t, 'A'), rules(t, 'C')]).toEqual([1, 0]);
    t.end().start('B').dice([6, 5]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(8 - 2);
    t.free().end().round();
    expect(rules(t, 'A')).toBe(0);
  });
  it('scr.arcane.t1.scroll-of-sleep (4495): a SPI Check or Sleeping, within 12"', () => {
    const t = open([S('sleep')]);
    t.dice(...OK, [20, 5]).act('item:0', 'B');
    expect([conds(t, 'B'), t.left]).toEqual([['sleeping', 'prone'], 0]);
    const u = open([S('sleep')]);
    u.dice(...OK, [20, 15]).act('item:0', 'B');
    expect(conds(u, 'B')).toEqual([]);
    expect(open([S('sleep')], {}, ['A' + '.'.repeat(12) + 'B']).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.arcane.t1.scroll-of-feather-fall (4496): an ally within 12" loses no HP and does not become Prone from the fall', () => {
    /** B stands `x` squares from A at the edge of a ledge 4" high, and is slid off it to the East. */
    const fall = (x: number, mine: boolean): [number, boolean] => {
      const t = table({ rows: ['A' + '.'.repeat(x - 1) + 'B', '.C'], who: { A: hero(mine ? [S('feather-fall')] : []), B: hero(), C: foe() } }).start('C');
      t.set((s) => { s.map = { ...s.map, elev: s.map.elev.slice() }; for (let i = 0; i <= x; i++) s.map.elev[i] = 4; s.units[t.id('A')].z = 4; s.units[t.id('B')].z = 4; });
      t.say(C.name(S('feather-fall'))).dice(...OK, [6, 3], [6, 3], [6, 3], [6, 3]);
      t.run((g) => g.push('forced', { u: t.id('B'), k: 'slide', d: 1, dir: 2, by: t.id('C'), sid: -1 }));
      return [lost(t, 'B'), conds(t, 'B').includes('prone')];
    };
    expect(fall(3, true)).toEqual([0, false]);
    for (const [x, mine] of [[3, false], [14, true]] as const) expect(fall(x, mine)[1]).toBe(true);
  });
  it('scr.arcane.t1.scroll-of-grease (4497): a 3"x3" square that Slides whoever enters it 2" from the centre, after which the ground still asks its Check', () => {
    const t = open([S('grease')], { B: foe({ ap: 3 }) }, ['A...........', '............', '............', '......B.....']);
    t.dice(...OK).act('item:0', { at: [4, 3] }).end().start('B');
    expect(t.s.zones[0].cells.length).toBe(9);
    t.dice([20, 3]).move(5, 3);
    expect([t.u('B').sq, conds(t, 'B'), t.left]).toEqual([t.sq(7, 3), ['prone'], 0]);
    t.free().end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('scr.arcane.t1.scroll-of-grease (4497): without a Range its centre is within 6", and a passed Check keeps them standing', () => {
    expect(open([S('grease')], {}, ['A...........B']).no('item:0', { at: [9, 0] })).toBeTruthy();
    const t = open([S('grease')], { B: foe({ ap: 3 }) }, ['A...........', '............', '............', '......B.....']);
    t.dice(...OK).act('item:0', { at: [4, 3] }).end().start('B').dice([20, 18]).move(5, 3);
    expect([t.u('B').sq, conds(t, 'B'), t.left]).toEqual([t.sq(7, 3), [], 0]);
  });
  it('scr.arcane.t1.scroll-of-grease (4497): a combatant Pushed into it is Slid too, and forced movement asks no Check (913)', () => {
    const t = open([S('grease')], { B: foe() }, ['A...........', '............', '............', '......B.....']);
    t.dice(...OK).act('item:0', { at: [4, 3] });
    t.run((g) => g.push('forced', { u: t.id('B'), k: 'slide', d: 2, dir: 6, by: t.id('A'), sid: -1 })).dice();
    expect([t.u('B').sq, conds(t, 'B')]).toEqual([t.sq(7, 3), []]);
  });
  it('scr.arcane.t1.scroll-of-fog-cloud (4498): a 4"x4" square of fog that gives Cover until the end of the round', () => {
    const t = open([S('fog-cloud')]);
    t.dice(...OK).act('item:0', { at: [4, 4] });
    expect([t.s.zones[0].cover, t.s.zones[0].cells.length]).toEqual([true, 16]);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('scr.arcane.t1.scroll-of-thunderwave (4499): all in a 2"x2" square take 1d8 arcane and are Pushed 2" from the centre', () => {
    const t = open([S('thunderwave')], { C: hero() }, ['A...........', '............', '............', '...BC.......']);
    t.dice(...OK, [8, 6]).act('item:0', { at: [3, 3] });
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([6, 6, 0]);
    const x = (k: string): number => t.u(k).sq % t.s.map.w;
    // R-193: B stands on the chosen centre itself, and may go any way.
    expect([t.u('B').sq !== 3 * t.s.map.w + 3, x('C') > 4]).toEqual([true, true]);
  });
  it('scr.arcane.t1.scroll-of-levitate (4500): self or ally within 6" takes nothing from a fall and Jumps 6" without a Check, until the end of the round', () => {
    const t = open([S('levitate')], { C: hero() }, ['AC.....', '.......']);
    expect(open([S('levitate')], { C: hero() }, ['A......C']).no('item:0', 'C')).toBeTruthy();
    t.dice(...OK).act('item:0', 'C');
    expect(rules(t, 'C')).toBe(1);
    const u = open([S('levitate')], {}, ['Aoo.....']);
    u.dice(...OK).act('item:0', 'A').dice().move(3, 0);
    expect(u.u('A').sq).toBe(u.sq(3, 0));
    const f = open([S('levitate')], {}, ['A.......']);
    f.dice(...OK).act('item:0', 'A').set((s) => { s.map = { ...s.map, elev: s.map.elev.slice() }; s.map.elev[0] = 4; s.units[0].z = 4; }).dice().run((g) => g.push('forced', { u: f.id('A'), k: 'slide', d: 1, dir: 2, by: -1, sid: -1 }));
    expect([lost(f, 'A'), conds(f, 'A')]).toEqual([0, []]);
    f.free().end().round();
    expect(rules(f, 'A')).toBe(0);
  });
  it('scr.arcane.t1.scroll-of-expeditious-retreat (4501): +3" Speed for the round, and no step toward an enemy in this activation', () => {
    const t = open([S('expeditious-retreat')], { B: foe() }, ['.....A..B.......']);
    t.dice(...OK).act('item:0');
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(6, 0))).toBeNull();
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(5, 6))).not.toBeNull();
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(0, 3))).not.toBeNull();
    t.end().round().start('A');
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(6, 0))).not.toBeNull();
    expect(rules(t, 'A')).toBe(0);
  });
  it('scr.arcane.t1.scroll-of-arcane-step (4502): teleport to a free space in LOS within 6"', () => {
    const t = open([S('arcane-step')]);
    t.stop = true;
    t.dice(...OK).act('item:0');
    const l = t.ask!.options.map((o) => o.id);
    expect([l.includes(String(t.sq(6, 0))), l.includes(String(t.sq(7, 0))), l.includes(String(t.sq(2, 0)))]).toEqual([true, false, false]);
    t.answer(String(t.sq(6, 0)));
    expect(t.u('A').sq).toBe(t.sq(6, 0));
  });
  it('scr.arcane.t1.scroll-of-lightning-lure (4503): Pull 4" toward the reader, then 1d4 lightning, within 12"', () => {
    const t = open([S('lightning-lure')], {}, ['A......B....']);
    t.dice(...OK, [4, 3]).act('item:0', 'B');
    expect([t.u('B').sq, lost(t, 'B')]).toEqual([t.sq(3, 0), 3]);
    expect(open([S('lightning-lure')], {}, ['A' + '.'.repeat(12) + 'B']).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.arcane.t1.scroll-of-chromatic-orb (4504): 2d6 arcane within 18"', () => {
    const t = open([S('chromatic-orb')]);
    t.dice(...OK, [6, 4], [6, 5]).act('item:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([9, 0]);
    expect(open([S('chromatic-orb')], {}, ['A' + '.'.repeat(18) + 'B']).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.arcane.t1.scroll-of-minor-telekinesis (4505): moves one unattended item that is no objective up to 12" along a path', () => {
    const t = open([S('minor-telekinesis')], {}, ['A...................']);
    t.run((g) => {
      addObj(g, { at: t.sq(10, 0), kind: 'loot', name: 'Loose', key: 'x', carry: true });
      addObj(g, { at: t.sq(3, 0), kind: 'objective', name: 'Goal', key: 'g', carry: true, goal: true } as never);
      addObj(g, { at: t.sq(4, 0), kind: 'lever', name: 'Lever', key: 'l' });
    });
    expect(t.no('item:0', { o: [1] } as never, [2, 1])).toBeTruthy();
    expect(t.no('item:0', { o: [2] } as never, [2, 1])).toBeTruthy();
    expect(t.no('item:0', { o: [0] } as never, [10, 11])).toBeNull();
    t.dice(...OK).act('item:0', { o: [0] } as never, [2, 1]);
    expect(t.s.objs[0].sq).toBe(t.sq(2, 1));
  });
  it('scr.arcane.t1.scroll-of-enlarge (4506): +1 AV, melee reach 3", and +1d4 of the weapon type on melee attacks, until the end of the round', () => {
    const t = open(['wpn.club', S('enlarge')], { B: foe({ ap: 0 }) }, ['A..B....']);
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.dice(...OK).act('item:1', 'A').dice([4, 3], [4, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3 + 3 + 4, 0]);
    t.free().end().round().start('A');
    expect(t.no('attack:0', 'B')).toBeTruthy();
  });
  it('scr.arcane.t1.scroll-of-enlarge (4506): an ally within 6" gains +1 AV', () => {
    const t = open([S('enlarge')], { B: foe({ rec: { items: bag(['wpn.shortsword']) } }), C: hero() }, ['A.CB....']);
    t.dice(...OK).act('item:0', 'C').end().start('B').dice([6, 5]).act('attack:0', 'C');
    expect(lost(t, 'C')).toBe(8 - 1);
  });
});

describe('Tier 2 arcane scrolls', () => {
  it('scr.arcane.t2.scroll-of-fireball (4512): 3d6 fire in a 2"x2" square within 24", one roll, allies too', () => {
    const t = open([S('fireball', 2)], { C: hero() }, ['A.....B.....', '......C.....']);
    t.dice(...OK, [6, 1], [6, 2], [6, 3]).act('item:0', { at: [6, 0] });
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([6, 6, 0]);
    expect(open([S('fireball', 2)]).no('item:0', { at: [20, 0] })).toBeNull();
    expect(open([S('fireball', 2)], {}, ['A' + '.'.repeat(29)]).no('item:0', { at: [27, 0] })).toBeTruthy();
  });
  it('scr.arcane.t2.scroll-of-lightning-bolt (4513): 2d8 lightning to all in a Line 12"', () => {
    const t = open([S('lightning-bolt', 2)], { C: hero(), D: foe() }, ['A.B...C......D']);
    t.dice(...OK, [8, 5], [8, 4]).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), t.left]).toEqual([9, 9, 0, 0]);
  });
  it('scr.arcane.t2.scroll-of-invisibility (4514): Invisible until the end of the round, or until the first attack resolves', () => {
    const t = open(['wpn.club', S('invisibility', 2)], { B: foe({ ap: 0 }) }, ['AB......']);
    t.dice(...OK).act('item:1');
    expect(conds(t, 'A')).toEqual(['invisible']);
    t.dice([4, 3]).act('attack:0', 'B');
    expect(conds(t, 'A')).toEqual([]);
    const u = open([S('invisibility', 2)]);
    u.dice(...OK).act('item:0').end().round();
    expect(conds(u, 'A')).toEqual([]);
  });
  it('scr.arcane.t2.scroll-of-invisibility (4514): a Push ends it too, and drinking or throwing a potion does not', () => {
    const t = open(['pot.t1.acid', S('invisibility', 2)], {}, ['AB......']);
    t.dice(...OK).act('item:1').free().act('item:0', { at: [1, 0] });
    expect(conds(t, 'A')).toEqual(['invisible']);
    t.act('push', 'B');
    expect(conds(t, 'A')).toEqual([]);
  });
  it('scr.arcane.t2.scroll-of-fly (4515): Fly 12" and no terrain cost, until the end of the round, for self or an ally within 12"', () => {
    const t = open([S('fly', 2)], { B: foe() }, ['Addddddddddddd..B']);
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(5, 0))).toBeNull();
    t.dice(...OK).act('item:0', 'A');
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(5, 0))).not.toBeNull();
    expect(legal.path(t.s, t.id('A'), 'fly' as never, t.sq(12, 0))).not.toBeNull();
    t.end().round();
    expect(rules(t, 'A')).toBe(0);
    expect(open([S('fly', 2)], { C: hero() }, ['A.' + '.'.repeat(11) + 'C']).no('item:0', 'C')).toBeTruthy();
  });
  it('scr.arcane.t2.scroll-of-spellbreak (4516): cancels an enemy Arcane Spell of Tier 0 to 2 within 12" before its Casting Check, and no scroll', () => {
    const cast = (button: string, x: number): [number, number, number] => {
      const t = table({ rows: ['A' + '.'.repeat(x - 1) + 'B'], who: { A: hero([S('spellbreak', 2)]), B: foe({ nrg: 9, rec: { powers: ['pow.arcane.arcane-bolt'], items: bag([S('arcane-bolt')]) } }) } }).start('B');
      t.say(C.name(S('spellbreak', 2)));
      t.free().act(button, 'A');
      return [t.u('A').items[0].q, t.u('B').ap, t.u('B').nrg];
    };
    const [q, ap, nrg] = cast('power:pow.arcane.arcane-bolt', 6);
    expect([q, ap, nrg]).toEqual([0, 1, 8]);
    expect(cast('power:pow.arcane.arcane-bolt', 13)[0]).toBe(1);
    expect(cast('item:0', 6)[0]).toBe(1);
  });
  it('scr.arcane.t2.scroll-of-blink (4517): teleport up to 6" when an attack chooses you, and out of reach it cannot affect you', () => {
    const t = struck(S('blink', 2));
    t.stop = true;
    t.act('attack:0', 'A');
    for (let i = 0; i < 6 && t.ask && t.ask.point !== 'act'; i++) {
      const o = t.ask.options;
      const want = o.find((x) => x.label.includes('Blink')) ?? o.find((x) => x.id === String(t.sq(5, 0))) ?? o.find((x) => x.id === 'pass' || x.id === 'no') ?? o[0];
      if (want.label.includes('Blink')) t.dice(...OK);
      t.answer(want.id);
    }
    expect([t.u('A').sq, lost(t, 'A')]).toEqual([t.sq(5, 0), 0]);
  });
  it('scr.arcane.t2.scroll-of-arcane-weapon (4518): a held weapon deals arcane damage and 2 more until the end of the round', () => {
    const t = open(['wpn.club', S('arcane-weapon', 2)], { B: foe({ ap: 0 }) }, ['AB......']);
    t.dice(...OK).act('item:1').dice([4, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3 + 3 + 2, 0]);
    const types = JSON.stringify(t.evs('attack').at(-1));
    expect(types).toContain('"types":["arcane"]');
    t.free().end().round();
    expect(rules(t, 'A')).toBe(0);
    expect(open([S('arcane-weapon', 2)]).no('item:0')).toBeTruthy();
  });
  it('scr.arcane.t2.scroll-of-shatter (4519): 2d8 arcane to all in a 2"x2" square within 24", objects too', () => {
    const t = open([S('shatter', 2)], {}, ['A.....B.....']);
    t.run((g) => { addObj(g, { at: t.sq(7, 0), kind: 'reagent', name: 'Egg', key: 'e', hp: 40, av: 0 }); });
    t.dice(...OK, [8, 5], [8, 4]).act('item:0', { at: [6, 0] });
    expect([lost(t, 'B'), t.u(t.s.objs[0].body![0]).hp, t.left]).toEqual([9, 31, 0]);
  });
  it('scr.arcane.t2.scroll-of-gust-of-wind (4520): Pushes all in a Line 12" 4" directly away from the reader', () => {
    const t = open([S('gust-of-wind', 2)], { C: hero() }, ['A.B...C.............']);
    t.dice(...OK).act('item:0', { dir: 3 } as never);
    expect([t.u('B').sq, t.u('C').sq, lost(t, 'B')]).toEqual([t.sq(6, 0), t.sq(10, 0), 0]);
  });
  it('scr.arcane.t2.scroll-of-darkvision (4521): the reader and up to 2 allies within 6" see in the dark for 18", until the end of the round', () => {
    const t = open([S('darkvision', 2)], { C: hero(), D: hero(), E: hero() }, ['ACDE....B...'], {}, { dark: true });
    t.dice(...OK).act('item:0', 'A', ['C', 'D']);
    expect(['A', 'C', 'D', 'E'].map((k) => rules(t, k))).toEqual([1, 1, 1, 0]);
    expect(darkAt(t.s, t.sq(8, 0))).toBe(1);
    t.end().round();
    expect(['A', 'C', 'D'].map((k) => rules(t, k))).toEqual([0, 0, 0]);
  });
});
