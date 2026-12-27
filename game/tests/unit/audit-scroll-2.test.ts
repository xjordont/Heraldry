// The independent audit of scroll-2: what a careless reading of 4522 to 4556 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { flag } from '../../src/engine/query.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('scroll-2', 'scroll-1', 'arcane-1', 'arcane-2', 'arcane-3', 'monsters-basic', 'monsters-14', 'items-3'); });

type X = Partial<Who>;
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}): Who => ({ plain: [3, 3, 0, 0], rec: { items: bag(items) }, ap: 9, ...x });
const foe = (items: string[] = [], x: X = {}): Who => hero(items, { side: 1, ...x });
const mage = (powers: string[], items: string[] = [], x: X = {}): Who => ({ plain: [3, 3, 0, 0], ap: 9, nrg: 20, rec: { items: bag(items), powers, cls: 'cls.wizard', lvl: 7 }, ...x });
const S = (n: string): string => `scr.arcane.t2.scroll-of-${n}`;
const S3 = (n: string): string => `scr.arcane.t3.scroll-of-${n}`;
const SW = 'wpn.club', BOLT = 'pow.arcane.arcane-bolt', COL = 'mon.the-last-colossus', WOLF = 'mon.dire-wolf';
/** The Casting Check of somebody without Arcane Spells: two d20 (4467). */
const OK: [number, number][] = [[20, 15], [20, 15]];
const dice = (n: number, d: number, r: number): [number, number][] => Array.from({ length: n }, () => [d, r]);
const open = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['A.B.....'], a: X = {}): Table =>
  table({ rows, who: { A: hero(items, a), B: foe(), ...who } } as never).start('A');
const lost = (t: Table, k: string): number => t.u(k).hpMax - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c);
const rules = (t: Table, k: string): number => t.u(k).rules.length;
const roll = (t: Table): { adv: string[]; dis: string[] } => t.evs('damage.roll').at(-1) as never;
const at = (x: number, y = 0): never => ({ at: [x, y] }) as never;
const east = { dir: 3 } as never;
const gaps = (n: number): string[] => ['A' + '.'.repeat(n - 1) + 'B'];
const walk = (t: Table, k: string, x: number, y = 0) => legal.path(t.s, t.id(k), 'walk', t.sq(x, y));

describe('Tier 2', () => {
  it(`${S('hold-person')} (4522): a Boss is shaken and not Stunned, a Monster fails without a roll, and one of a higher LVL gives Disadvantage on the Casting Check`, () => {
    const t = table({ rows: ['A.B.....'], who: { A: mage([], [S('hold-person')]), B: { m: WOLF } } } as never).start('A');
    t.dice([20, 12]).act('item:0', 'B');
    expect([conds(t, 'B'), t.left]).toEqual([['stunned'], 0]);
    const u = table({ rows: ['A.B.....', '........', '........', '........'], who: { A: mage([], [S('hold-person')]), B: { m: COL } } } as never).start('A');
    u.dice([20, 15], [20, 11]).act('item:0', 'B');
    expect([u.left, u.u('A').items[0].q, conds(u, 'B')]).toEqual([0, 0, []]);
    const v = open([S('hold-person')], { B: { m: COL } }, ['A.B.....', '........', '........', '........']);
    v.dice(...OK).act('item:0', 'B');
    expect(conds(v, 'B')).not.toContain('stunned');
  });
  it(`${S('arcane-shield')} (4523): it stands against every hit of the round, and not against arcane damage`, () => {
    const t = table({ rows: ['AB......'], who: { A: hero([S('arcane-shield')]), B: mage([BOLT], [SW], { side: 1 }) } } as never).start('A');
    t.dice(...OK).act('item:0').end().start('B');
    t.dice([4, 3]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(2);
    t.dice([4, 2], [4, 3]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBeLessThanOrEqual(4);
    const was = lost(t, 'A');
    t.dice([20, 15], [12, 7]).act(`power:${BOLT}`, 'A');
    expect(lost(t, 'A') - was).toBe(7);
  });
  it(`${S('dispel-magic')} (4524): one zone of a Power within 12", not one farther off, and not a condition alone`, () => {
    const mk = (n: number, x: number): Table => {
      const t = table({ rows: ['A' + '.'.repeat(n) + 'B...'], who: { A: hero([S('dispel-magic')]), B: mage(['pow.arcane.stage-smoke']) } } as never).start('B');
      return t.dice([20, 15]).act('power:pow.arcane.stage-smoke', [x, 0]).end().start('A');
    };
    const t = mk(9, 8);
    t.dice(...OK).act('item:0');
    expect(t.s.zones).toHaveLength(0);
    expect(mk(22, 21).no('item:0')).toBeTruthy();
    const c = open([S('dispel-magic')]);
    c.run((g) => addCond(g, g.s.units[c.id('B')], 'slowed', {}));
    expect(c.no('item:0')).toBeTruthy();
  });
  it(`${S('web')} (4525): the reader too must pass, a Large combatant with one square in it as well, and the ground costs double`, () => {
    const t = open([S('web')], { B: { m: COL } }, ['..........', '..A.......', '...B......', '..........', '..........', '..........']);
    t.dice(...OK, [20, 2]).act('item:0', at(2, 1));
    expect(conds(t, 'A')).toContain('immobilized');
    expect([t.left, t.evs('check').length > 0]).toEqual([0, true]);
    const u = open([S('web')], { B: foe() }, ['A.......B']);
    const free = walk(u, 'B', 5)!.cost;
    u.dice(...OK).act('item:0', at(6)).end().start('B');
    expect(walk(u, 'B', 5)!.cost).toBeGreaterThan(free);
  });
  it(`${S('detect-thoughts')} (4526): the enemy is still Hidden and Invisible to your allies, and your Powers gain no Advantage`, () => {
    const t = table({ rows: ['A.B.', 'C...'], who: { A: mage([BOLT], [S('detect-thoughts')]), B: foe(), C: hero(['wpn.longbow']) } } as never).start('A');
    t.dice([20, 15]).act('item:0', 'B');
    t.run((g) => addCond(g, g.s.units[t.id('B')], 'invisible', {}));
    t.dice([20, 15], [12, 5]).act(`power:${BOLT}`, 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
    t.end().start('C');
    expect(t.no('attack:0', 'B')).toBeTruthy();
  });
  it(`${S('misty-step')} (4527): whoever is still a legal target is hit, a harmful scroll loses a target out of its Range, and no second scroll in the round`, () => {
    const t = table({ rows: ['AB......', '........'], who: { A: hero([S('misty-step')]), B: foe([SW]) } } as never).start('B');
    t.say(C.name(S('misty-step'))).say('A2').dice(...OK, [4, 3]).act('attack:0', 'A');
    expect([t.u('A').sq, lost(t, 'A'), t.left]).toEqual([t.sq(0, 1), 6, 0]);
    const u = table({ rows: ['B.........A.........'], who: { A: hero([S('misty-step')]), B: foe([S('hold-person')]) } } as never).start('B');
    u.say(C.name(S('misty-step'))).say('S1').dice(...OK, ...OK).act('item:0', 'A');
    expect([u.u('A').sq, conds(u, 'A'), u.left]).toEqual([u.sq(18, 0), [], 0]);
    const v = table({ rows: ['AB......', '........'], who: { A: hero([S('misty-step'), S('arcane-shield')]), B: foe([SW]) } } as never).start('A');
    v.dice(...OK).act('item:1').end().start('B').free();
    v.say(C.name(S('misty-step'))).act('attack:0', 'A');
    expect([v.u('A').sq, v.u('A').items[0].q]).toEqual([v.sq(0, 0), 1]);
  });
  it(`${S('haste')} (4528): an ally spends it in their own activation, and nobody reads a second scroll in the round`, () => {
    const t = open([S('haste'), S('haste')], { C: hero([], { ap: 0 }) }, ['A.....C.B']);
    t.dice(...OK).act('item:0', 'C');
    expect(t.u('C').ap).toBe(1);
    expect(t.no('item:0', 'A')).toBeTruthy();
    t.end().start('C').move(5, 0);
    expect(t.u('C').ap).toBe(0);
  });
  it(`${S('elemental-weapon')} (4529): one of two weapons only, and a ranged one will do`, () => {
    const t = open([SW, 'wpn.sling', S('elemental-weapon')], { B: foe([], { hp: 20 }) }, ['A...B...']);
    t.say('Fire', 'Club').dice(...OK).act('item:2');
    t.free().act('attack:1', 'B');
    expect(JSON.stringify(t.evs('damage').at(-1))).not.toContain('fire');
    const u = open(['wpn.shortbow', S('elemental-weapon')], {}, ['A...B...']);
    u.say('Lightning').dice(...OK).act('item:1').free().act('attack:0', 'B');
    expect(JSON.stringify(u.evs('damage').at(-1))).toContain('lightning');
  });
  it(`${S('spectral-hand')} (4530): a ranged attack does not use it up, it needs LOS, and it makes nobody Engaged`, () => {
    const t = open([SW, 'wpn.sling', S('spectral-hand')], {}, ['A....B..', '........']);
    t.dice(...OK).act('item:2');
    expect(t.no('trip:0', 'B')).toBeTruthy();
    t.free().act('attack:1', 'B');
    expect(t.no('attack:0', 'B')).toBeNull();
    const w = open([SW, S('spectral-hand')], {}, ['A.#..B..', '..#.....']);
    w.dice(...OK).act('item:1');
    expect(w.no('attack:0', 'B')).toBeTruthy();
  });
  it(`${S('spectral-hand')} (4530): with a Reach weapon too, no farther than 6"`, () => {
    const t = open(['wpn.weighted-cord', S('spectral-hand')], {}, gaps(7));
    t.dice(...OK).act('item:1');
    expect(t.no('attack:0', 'B')).toBeTruthy();
  });
  it(`${S('glyph-of-warding')} (4531): an ally sets it off, once, and so does a Large combatant with one square, or a Push`, () => {
    const t = open([S('glyph-of-warding')], { C: hero() }, ['A.....C.B']);
    t.dice(...OK).act('item:0', [4, 0]).end().start('C').dice([6, 2], [6, 2]).move(3, 0);
    expect([lost(t, 'C'), t.s.zones.length, t.left]).toEqual([4, 0, 0]);
    const p = open([S('glyph-of-warding')], {}, ['.AB.....', '........']);
    p.dice(...OK).act('item:0', [3, 0]).dice([6, 3], [6, 3]);
    p.run((g) => g.push('forced', { u: p.id('B'), k: 'push', d: 1, from: p.sq(1, 0), by: p.id('A'), sid: -1 }));
    expect([p.u('B').sq, lost(p, 'B'), p.s.zones.length]).toEqual([p.sq(3, 0), 6, 0]);
    const l = open([S('glyph-of-warding')], { B: { m: COL } }, ['A.........', '..........', '.....B....', '..........', '..........', '..........']);
    l.dice(...OK).act('item:0', [4, 4]).dice([6, 3], [6, 3]);
    l.run((g) => g.push('forced', { u: l.id('B'), k: 'slide', d: 1, dir: 6, by: l.id('A'), sid: -1 }));
    expect([l.u('B').sq, l.s.zones.length]).toEqual([l.sq(4, 2), 0]);
  });
});

describe('Tier 3', () => {
  it(`${S3('disintegrate')} (4537): a survivor keeps nothing of it, and a Boss is removed like any other`, () => {
    const t = open([S3('disintegrate')], { B: { m: COL } }, ['A.B.....', '........', '........', '........']);
    t.set((s) => { s.units[t.id('B')].hp = 5; });
    t.dice(...OK, ...dice(8, 6, 3)).act('item:0', 'B');
    expect(t.u('B').at).not.toBe('in');
    const w = open([S3('disintegrate')], { B: { m: COL } }, ['A.B.....', '........', '........', '........']);
    const had = rules(w, 'B');
    w.dice(...OK, ...dice(8, 6, 3)).act('item:0', 'B');
    // 24, halved by Siege Frame: the reader is of Level 1.
    expect([lost(w, 'B'), rules(w, 'B')]).toEqual([12, had]);
  });
  it(`${S3('meteor-swarm')} (4538): a Large combatant in two blasts suffers it once, the reader is not spared, and a blast needs LOS`, () => {
    const t = open([S3('meteor-swarm')], { B: { m: COL } }, ['A.........', '..........', '....B.....', '..........', '..........', '..........']);
    t.dice(...OK, ...dice(4, 6, 4)).act('item:0', at(0, 0), at(4, 2), at(6, 2), at(4, 4));
    expect([lost(t, 'B'), lost(t, 'A'), t.left, t.evs('damage').length]).toEqual([8, 16, 0, 2]);
    const w = open([S3('meteor-swarm')], {}, ['A.#......', '..#......', '..#......', '..#......', 'B.#......']);
    expect(w.no('item:0', at(7, 1), at(1, 1), at(1, 3), at(1, 4))).toBeTruthy();
  });
  it(`${S3('time-stop')} (4539): the 2 AP serve an Attack, and neither a Power nor a Push, and are lost with the activation`, () => {
    const t = table({ rows: ['AB......'], who: { A: mage([BOLT], [SW, S3('time-stop')], { ap: 1 }), B: foe() } } as never).start('A');
    t.dice(...OK).act('item:1');
    expect(t.u('A').ap).toBe(2);
    expect(t.no(`power:${BOLT}`, 'B')).toBeTruthy();
    expect(t.no('push', 'B')).toBeTruthy();
    expect(t.no('attack:0', 'B')).toBeNull();
    expect(t.no('spot')).not.toMatch(/AP/);
    t.end();
    expect(t.u('A').ap).toBe(0);
  });
  it(`${S3('teleport')} (4540): without an ally as well, not out of LOS or onto somebody, and a Knocked Out ally may come along (D-432, owner)`, () => {
    const t = open([S3('teleport')], { C: hero([], { hp: 0, cond: { knockedOut: true } }) }, ['AC......B', '..........'.slice(0, 9)]);
    expect(t.no('item:0', [5, 1], 'C')).toBeNull();
    expect(t.no('item:0', [5, 1], 'B')).toBeTruthy();
    expect(t.no('item:0', [8, 0])).toBeTruthy();
    t.dice(...OK).act('item:0', [5, 1]);
    expect([t.u('A').sq, t.u('C').sq]).toEqual([t.sq(5, 1), t.sq(1, 0)]);
    const w = open([S3('teleport')], {}, ['AB#....', '..#....']);
    expect(w.no('item:0', [5, 0])).toBeTruthy();
    expect(w.no('item:0', [1, 1], 'B')).toBeTruthy();
  });
  it(`${S3('dominate-monster')} (4541): the Monster bites its own friend for its printed damage, and may be left where it is`, () => {
    const t = open([S3('dominate-monster')], { B: { m: WOLF }, C: { m: WOLF }, D: { m: WOLF } }, ['A.BC....', '........', '.......D']);
    const b = t.u('B').sq;
    t.say('Bite: C').dice(...OK, [8, 4]).act('item:0', 'B');
    expect([t.u('B').sq, t.left]).toEqual([b, 0]);
    expect(lost(t, 'C')).toBe(4 + 2 - 1);
    expect([lost(t, 'A'), rules(t, 'B')]).toEqual([0, rules(t, 'D')]);
  });
  it(`${S3('dominate-monster')} (4541): a Boss keeps the loss of its AI Steps after an attack outside its activation`, () => {
    const t = open([S3('dominate-monster')], { B: { m: COL }, C: hero() }, ['A.B.....C', '.........', '.........', '.........']);
    t.dice(...OK).act('item:0', 'B').free();
    t.run((g) => g.push('attack', { u: t.id('B'), tg: [t.id('A')], nat: `${COL}.ruin-hammer`, free: true, cost: 0 } as never));
    const mine = (): number => t.u('B').rules.filter((r) => r.r.includes('dominate')).length;
    expect(mine()).toBe(1);
  });
  it(`${S3('reverse-gravity')} (4542): the reader and Monsters alike, and a Monster that cannot be knocked Prone only suffers the damage`, () => {
    const t = open([S3('reverse-gravity')], { B: { m: COL }, C: { m: WOLF } }, ['........', '.A..C...', '..B.....', '........', '........', '........']);
    t.dice(...OK, ...dice(3, 6, 4)).act('item:0', at(2, 2));
    expect([lost(t, 'A'), lost(t, 'C'), conds(t, 'A'), conds(t, 'C'), conds(t, 'B')]).toEqual([12, 11, ['prone'], ['prone'], []]);
    expect(t.evs('fell')).toHaveLength(0);
  });
  it(`${S3('chain-lightning')} (4543): every pair within 8", not only each with the first, one target will do, and nobody twice`, () => {
    const t = open([S3('chain-lightning')], { B: foe(), C: foe(), D: foe() }, ['A.', '..'].map((x) => x + '.'.repeat(14)).map((r, y) => (y ? r : 'A..C....B....D..')));
    expect(t.no('item:0', ['B', 'C', 'D'])).toBeTruthy();
    expect(t.no('item:0', ['B', 'B'])).toBeTruthy();
    expect(t.no('item:0', ['B', 'C'])).toBeNull();
    expect(t.no('item:0', ['B'])).toBeNull();
  });
  it(`${S3('maze')} (4544): no Reflex attack against whoever walks away, nothing after a passed Check, and a Monster is shaken for the lost AP`, () => {
    const mk = (r: number): Table => {
      const t = open([S3('maze')], { B: foe([SW]) }, ['AB......', '........']);
      return t.dice(...OK, [20, r]).act('item:0', 'B').free().move(0, 1).move(2, 1);
    };
    const reflex = (t: Table): boolean => t.asked.some((q) => q.u === t.id('B'));
    const p = mk(19);
    expect([rules(p, 'B'), conds(p, 'B'), p.u('B').ap]).toEqual([0, [], 9]);
    p.move(6, 1);
    expect(reflex(p)).toBe(true);
    const f = mk(2);
    f.move(6, 1);
    expect(reflex(f)).toBe(false);
    const m = open([S3('maze')], { B: { m: COL } }, ['A.B.....', '........', '........', '........']);
    m.dice(...OK).act('item:0', 'B');
    expect(conds(m, 'B')).not.toContain('immobilized');
    expect(JSON.stringify(m.u('B')).toLowerCase()).toMatch(/shak/);
  });
  it(`${S3('mind-blank')} (4545): a thrown special weapon, and the hazard of a scroll, are halved, and its end is the end of the round`, () => {
    const t = table({ rows: ['A...B...'], who: { A: hero([S3('mind-blank')]), B: foe(['itm.the-returning-spear-of-salttide']) } } as never).start('A');
    t.dice(...OK).act('item:0').end().start('B').dice([8, 5]).act('attack:0:thrown', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([4, 0]);
    const g = table({ rows: ['A...B...'], who: { A: hero([S3('mind-blank')]), B: foe([S('glyph-of-warding')]) } } as never).start('B');
    g.dice(...OK).act('item:0', [2, 0]).end().start('A').dice(...OK, [6, 5], [6, 4]).act('item:0').move(2, 0);
    expect(lost(g, 'A')).toBe(4);
    g.end().round();
    expect(rules(g, 'A')).toBe(0);
  });
  it(`${S3('prismatic-spray')} (4546): exactly 8" is in, and whoever stands behind the reader is not`, () => {
    const t = open([S3('prismatic-spray')], { C: hero() }, ['CA.......B']);
    t.dice(...OK, ...dice(4, 6, 2)).act('item:0', east);
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([8, 0, 0]);
  });
  it(`${S3('power-word-kill')} (4547): a Boss on 10 HP falls, resistances and all, and a Monster on 11 does not`, () => {
    const t = open([S3('power-word-kill')], { B: { m: COL } }, ['A.B.....', '........', '........', '........']);
    t.set((s) => { s.units[t.id('B')].hp = 10; });
    t.dice(...OK).act('item:0', 'B');
    expect([t.u('B').hp, t.u('B').at === 'in']).toEqual([0, false]);
    const w = open([S3('power-word-kill')], { B: { m: WOLF, hp: 11 } });
    w.dice(...OK).act('item:0', 'B');
    expect(w.u('B').hp).toBe(11);
  });
  it(`${S3('arcane-gate')} (4548): the way back and enemies as well, only from beside a gate, and never out of sight`, () => {
    const t = open([S3('arcane-gate')], {}, ['A..........B..']);
    t.dice(...OK).act('item:0', { sq: [t.sq(2, 0), t.sq(12, 0)] } as never);
    const step = () => legal.actions(t.s, t.s.ask!.u).find((x) => !x.no && x.id.includes('act.step'))?.id;
    expect(step()).toBeUndefined();
    t.move(1, 0);
    expect(step()).toBeDefined();
    t.end().start('B').say('D1').act(step()!);
    expect(t.u('B').sq).toBe(t.sq(3, 0));
    const w = open([S3('arcane-gate')], {}, ['A..#...B', '...#....']);
    expect(w.no('item:0', { sq: [w.sq(1, 0), w.sq(5, 0)] } as never)).toBeTruthy();
  });
  it(`${S3('sunburst')} (4549): a Boss suffers the damage and is not Stunned, and nobody has a Check`, () => {
    const t = open([S3('sunburst')], { B: { m: COL }, C: foe() }, Array.from({ length: 6 }, (_, y) => (y === 2 ? 'A..B..C.' : '........')));
    t.dice(...OK, ...dice(4, 6, 4)).act('item:0', at(3, 2));
    expect([lost(t, 'B'), lost(t, 'A'), lost(t, 'C'), conds(t, 'C')]).toEqual([8, 0, 16, ['stunned']]);
    expect(conds(t, 'B')).not.toContain('stunned');
  });
  it(`${S3('mass-polymorph')} (4550): Powers deal 4 less too, no Reactions, and a fourth target is one too many`, () => {
    const t = open([S3('mass-polymorph')], { B: mage([BOLT], [SW], { side: 1 }), C: foe(), D: foe(), E: foe() }, ['AB..CDE.', '........', '........']);
    expect(t.no('item:0', ['B', 'C', 'D', 'E'])).toBeTruthy();
    t.dice(...OK, [20, 2]).act('item:0', ['B']).free().move(0, 2);
    expect(t.asked.some((q) => q.u === t.id('B'))).toBe(false);
    t.end().start('B');
    const was = lost(t, 'A');
    t.dice([20, 15], [12, 7]).act(`power:${BOLT}`, 'A');
    expect(lost(t, 'A') - was).toBe(3);
  });
  it(`${S3('spell-siphon')} (4551): the NRG is still paid, so with none there is nothing to cast, and a failed Casting Check of the scroll casts nothing`, () => {
    const mk = (nrg: number): Table => table({ rows: ['A....B..'], who: { A: mage([BOLT], [S3('spell-siphon')], { ap: 1, nrg }), B: foe() } } as never).start('A');
    const t = mk(20);
    t.say('Arcane Bolt', 'B').dice(...OK, [20, 15], [12, 7]).act('item:0');
    expect([lost(t, 'B'), t.u('A').ap, t.left]).toEqual([7, 0, 0]);
    const f = mk(20);
    f.dice([20, 15], [20, 5]).act('item:0');
    expect([lost(f, 'B'), f.u('A').nrg, f.u('A').items[0].q]).toEqual([0, 20, 0]);
  });
  it(`${S3('antimagic-field')} (4552): Difficult Terrain of a Power is suppressed only where they overlap, comes from outside in as before, and no Reaction scroll inside`, () => {
    const t = table({ rows: ['A.....C.........', '................', '...............B', '................'], who: { A: hero([S3('antimagic-field')]), B: mage(['pow.arcane.web-field', BOLT], [], { side: 1 }), C: hero([S('misty-step')]) } } as never);
    t.start('C');
    const base = walk(t, 'C', 8)!.cost;
    t.end().start('B').dice([20, 15]).act('power:pow.arcane.web-field', at(8, 1)).end().start('C');
    const slow = walk(t, 'C', 8)!.cost;
    expect(slow).toBeGreaterThan(base);
    t.end().start('A').dice(...OK).act('item:0', at(4, 1)).end().start('C');
    const half = walk(t, 'C', 8)!.cost;
    expect([half < slow, half > base]).toEqual([true, true]);
    t.end().start('B').say(C.name(S('misty-step'))).dice([20, 15], [12, 7]).act(`power:${BOLT}`, 'C');
    expect([lost(t, 'C'), t.u('C').items[0].q, t.left]).toEqual([7, 1, 0]);
  });
  it(`${S3('gravity-well')} (4553): whoever stands on the centre stays and is Immobilized all the same, and a Boss is moved but shaken`, () => {
    const t = open([S3('gravity-well')], { C: { m: WOLF } }, ['A.......', '........', '...B.C..', '........']);
    t.dice(...OK, [20, 2]).act('item:0', at(3, 2));
    expect([t.u('B').sq, conds(t, 'B'), conds(t, 'C')]).toEqual([t.sq(3, 2), ['immobilized'], ['immobilized']]);
    // The Pull of a failed Check goes before Immobilized, and 3" is a limit: it ends at the combatant on the centre.
    const c = t.u('C').sq;
    expect([t.sq(4, 2), t.sq(5, 2), t.sq(4, 1), t.sq(4, 3)]).toContain(c);
  });
  it(`${S3('storm-of-vengeance')} (4554): 1" wide, stopped by a wall, and an ally in it is struck`, () => {
    const t = open([S3('storm-of-vengeance')], { C: hero(), D: foe() }, ['A.C.#..B', '...D....']);
    t.dice(...OK, ...dice(6, 6, 2)).act('item:0', east);
    expect([lost(t, 'C'), lost(t, 'D'), lost(t, 'B'), t.left]).toEqual([12, 0, 0, 0]);
  });
  it(`${S3('foresight')} (4555): neither your Powers nor those against you are touched`, () => {
    const t = table({ rows: ['A.B.....'], who: { A: mage([BOLT], [S3('foresight')]), B: mage([BOLT], [], { side: 1 }) } } as never).start('A');
    t.dice(...OK).act('item:0').dice([20, 15], [12, 5]).act(`power:${BOLT}`, 'B');
    expect([lost(t, 'B'), roll(t).adv]).toEqual([5, []]);
    t.end().start('B').dice([20, 15], [12, 6]).act(`power:${BOLT}`, 'A');
    expect([lost(t, 'A'), roll(t).dis, t.left]).toEqual([6, [], 0]);
  });
  it(`${S3('arcane-mass-healing')} (4556): each of them loses one condition, a Knocked Out ally rises, and a fourth is too many`, () => {
    const t = open([S3('arcane-mass-healing')], { C: hero([], { hp: 0 }), D: hero([], { hp: 5 }), E: hero() }, ['ACDE...B'], { hp: 5 });
    expect(t.no('item:0', ['A', 'C', 'D', 'E'])).toBeTruthy();
    t.run((g) => { for (const k of ['A', 'D']) for (const c of ['slowed', 'weakened'] as const) addCond(g, g.s.units[t.id(k)], c, {}); });
    t.dice(...OK, ...dice(3, 6, 2)).say('Slowed', 'Weakened').act('item:0', ['A', 'C', 'D']);
    expect([t.u('A').hp, t.u('C').hp, t.u('D').hp]).toEqual([11, 6, 11]);
    expect([conds(t, 'A').length, conds(t, 'D').length, t.left]).toEqual([1, 1, 0]);
  });
});

describe('Critical Casts (4470, 5321 to 5326)', () => {
  const NAT: [number, number][] = [[20, 20], [20, 20]];
  it(`${S('glyph-of-warding')} (4531): a Critical Cast adds one base die to what the hazard deals later`, () => {
    const t = open([S('glyph-of-warding')], {}, ['A.....B.']);
    t.dice(...NAT).act('item:0', [4, 0]).end().start('B').dice([6, 3], [6, 4], [6, 2]).move(4, 0);
    expect([lost(t, 'B'), t.left]).toEqual([9, 0]);
  });
  it(`${S('detect-thoughts')} (4526): with one more target it counts against both`, () => {
    const t = open(['wpn.longbow', S('detect-thoughts')], { C: foe() }, ['A....B..', '.....C..']);
    t.say('One more target').dice(...NAT).act('item:1', 'B').free();
    for (const k of ['B', 'C']) {
      t.act('attack:0', k);
      expect(roll(t).adv).toContain('Detect Thoughts');
    }
  });
  it(`${S('arcane-shield')} (4523): +5 AV, or the end of the next round`, () => {
    const t = open([S('arcane-shield')], { B: foe([SW]) }, ['AB......']);
    t.say('+1 to its AV').dice(...NAT).act('item:0').end().start('B').dice([4, 3]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(3 + 3 - 5);
    const u = open([S('arcane-shield')]);
    u.say('Lasts until').dice(...NAT).act('item:0').end().round();
    expect(rules(u, 'A')).toBe(1);
    u.round();
    expect(rules(u, 'A')).toBe(0);
  });
  it(`${S('misty-step')} (4527): 2" farther`, () => {
    const t = table({ rows: ['BA...........'], who: { A: hero([S('misty-step')]), B: foe([SW]) } } as never).start('B');
    t.say(C.name(S('misty-step'))).say('L1').dice(...NAT).act('attack:0', 'A');
    expect([t.u('A').sq, lost(t, 'A')]).toEqual([t.sq(11, 0), 0]);
  });
  it(`${S3('disintegrate')} (4537): nine dice, and ${S3('mind-blank')} may last a round longer`, () => {
    const t = open([S3('disintegrate')], { B: foe([], { hp: 20 }) });
    t.dice(...NAT, ...dice(9, 6, 1)).act('item:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([9, 0]);
    const m = open([S3('mind-blank')]);
    m.dice(...NAT).act('item:0').end().round();
    expect(rules(m, 'A')).toBe(1);
  });
  it(`${S3('arcane-gate')} (4548) and ${S3('antimagic-field')} (4552) may last until the end of the next round`, () => {
    const t = open([S3('arcane-gate')]);
    t.dice(...NAT).act('item:0', { sq: [t.sq(1, 0), t.sq(5, 0)] } as never).end().round();
    expect(t.s.zones).toHaveLength(1);
    const u = open([S3('antimagic-field')]);
    u.dice(...NAT).act('item:0', at(4)).end().round();
    expect(u.s.zones).toHaveLength(1);
  });
});

describe('More clauses', () => {
  it(`${S3('mind-blank')} (4545): what the zone of a Power deals later is halved too`, () => {
    const t = table({ rows: ['A.......', '........', '........', '.......B'], who: { A: hero([S3('mind-blank')]), B: { ...mage([], [], { side: 1 }), rec: { cls: 'cls.wizard', lvl: 9, powers: ['pow.arcane.vacuum-sphere'] } } } } as never).start('A');
    t.dice(...OK).act('item:0').end().start('B').dice([20, 15], ...dice(3, 6, 4)).act('power:pow.arcane.vacuum-sphere', at(1, 1));
    expect(lost(t, 'A')).toBe(6);
    t.end().start('A').dice([6, 4]).move(4, 0);
    expect([lost(t, 'A'), t.left]).toEqual([8, 0]);
  });
  it(`${S3('maze')} (4544): no contesting of objectives until the end of the round`, () => {
    const t = open([S3('maze')]);
    t.dice(...OK, [20, 2]).act('item:0', 'B');
    expect(flag(t.s, 'noContest', t.id('B'))).toBeTruthy();
    t.end().round();
    expect(flag(t.s, 'noContest', t.id('B'))).toBeFalsy();
  });
  it(`${S('detect-thoughts')} (4526): Hidden does not keep it from you`, () => {
    const t = open(['wpn.longbow', S('detect-thoughts')], {}, ['A....B..']);
    t.dice(...OK).act('item:1', 'B');
    t.run((g) => addCond(g, g.s.units[t.id('B')], 'hidden' as never, {}));
    expect(conds(t, 'B')).toContain('hidden');
    expect(t.no('attack:0', 'B')).toBeNull();
  });
  it(`${S('dispel-magic')} (4524): the reader chooses one of two`, () => {
    const t = table({ rows: ['A.BC....'], who: { A: hero([S('dispel-magic')]), B: mage(['pow.arcane.stage-smoke', 'pow.arcane.grease'], [], { side: 1 }), C: foe() } } as never).start('B');
    t.dice([20, 15]).act('power:pow.arcane.stage-smoke', [5, 0]).dice([20, 15]).act('power:pow.arcane.grease', at(6)).end().start('A');
    expect(t.s.zones).toHaveLength(2);
    t.say('Grease').dice(...OK).act('item:0');
    expect(t.s.zones.map((z) => z.name)).toEqual(['Stage Smoke']);
  });
});

describe('The second audit', () => {
  const NAT: [number, number][] = [[20, 20], [20, 20]];
  const GLYPH = S('glyph-of-warding'), BLANK = S3('mind-blank'), READ = S('detect-thoughts');
  /** Mind Blank on A, then the activation of B. */
  const blank = (rows: string[], b: Who, a: X = {}): Table =>
    table({ rows, who: { A: hero([BLANK], a), B: b } } as never).start('A').dice(...OK).act('item:0').end().start('B');

  it(`${GLYPH} (4531): whoever flies over it is spared, and whoever lands on it has entered it (1325)`, () => {
    const u = table({ rows: ['A.....B......'], who: { A: hero([GLYPH]), B: foe([], { rules: [{ r: 'sa.fly', v: { x: 12 } }] }) } } as never).start('A');
    const fly = (x: number) => u.decide({ n: u.s.ask!.n, act: { k: 'move', mode: 'fly', path: legal.path(u.s, u.id('B'), 'fly', u.sq(x, 0))!.path } });
    u.dice(...OK).act('item:0', [4, 0]).end().start('B');
    fly(2);
    expect([lost(u, 'B'), u.s.zones.length]).toEqual([0, 1]);
    u.dice([6, 3], [6, 4]);
    fly(4);
    expect([lost(u, 'B'), u.s.zones.length, u.left]).toEqual([7, 0, 0]);
  });
  it(`${GLYPH} (4531): a teleport into it is an entry, and whoever comes next suffers nothing`, () => {
    const u = open([GLYPH], { B: foe([S3('teleport')]), C: hero() }, ['A......B..', '.....C....']);
    u.dice(...OK).act('item:0', [4, 0]).end().start('B').dice(...OK, [6, 2], [6, 3]).act('item:0', [4, 0]);
    expect([lost(u, 'B'), u.s.zones.length, u.left]).toEqual([5, 0, 0]);
    u.end().start('C').move(4, 1);
    expect(lost(u, 'C')).toBe(0);
  });
  it(`${GLYPH} (4531): the die of a Critical Cast belongs to that casting alone`, () => {
    const t = table({ rows: ['A.....B..', '.........', 'C........'], who: { A: hero([GLYPH]), C: hero([GLYPH]), B: foe() } } as never).start('A');
    t.dice(...NAT).act('item:0', [5, 0]).end().start('C').dice(...OK).act('item:0', [3, 0]).end().start('B');
    t.dice([6, 1], [6, 1], [6, 1]).move(5, 0);
    expect([lost(t, 'B'), t.left]).toEqual([3, 0]);
    t.dice([6, 1], [6, 1]).move(3, 0);
    expect([lost(t, 'B'), t.left, t.s.zones.length]).toEqual([5, 0, 0]);
  });

  it(`${READ} (4526): Advantage against that enemy alone, for the reader alone, and not past the round`, () => {
    const t = open([SW, READ], { C: foe(), D: hero([SW]) }, ['CAB.', '.D..']);
    t.dice(...OK).act('item:1', 'B').free();
    t.act('attack:0', 'C');
    expect(roll(t).adv).not.toContain('Detect Thoughts');
    t.act('attack:0', 'B');
    expect(roll(t).adv).toContain('Detect Thoughts');
    t.end().start('D').act('attack:0', 'B');
    expect(roll(t).adv).not.toContain('Detect Thoughts');
  });
  it(`${READ} (4526): 8" is within, an ally is no enemy, and one who is already Invisible cannot be chosen`, () => {
    const t = open([READ], { C: hero() }, ['AC......B']);
    expect([t.no('item:0', 'B') === null, t.no('item:0', 'C') === null]).toEqual([true, false]);
    t.run((g) => addCond(g, g.s.units[t.id('B')], 'invisible', {}));
    expect(t.no('item:0', 'B')).toBeTruthy();
  });
  it(`${READ} (4526): adjacent and Invisible, it brings the reader no Disadvantage, but the ally suffers it`, () => {
    const t = open([SW, READ], { D: hero([SW]) }, ['.AB.', '..D.']);
    t.dice(...OK).act('item:1', 'B').free();
    t.run((g) => addCond(g, g.s.units[t.id('B')], 'invisible', {}));
    t.act('attack:0', 'B');
    expect(roll(t).dis).toEqual([]);
    t.end().start('D').act('attack:0', 'B');
    expect(roll(t).dis).not.toEqual([]);
  });
  it(`${READ} (4526): of three enemies a Critical Cast adds one, and both are seen when Invisible`, () => {
    const t = open(['wpn.longbow', READ], { C: foe(), D: foe() }, ['A....B..', '.....C..', '.....D..']);
    t.say('One more target', 'C').dice(...NAT).act('item:1', 'B').free();
    t.run((g) => { for (const k of ['B', 'C', 'D']) addCond(g, g.s.units[t.id(k)], 'invisible', {}); });
    expect(['B', 'C', 'D'].map((k) => t.no('attack:0', k) === null)).toEqual([true, true, false]);
  });

  it(`${BLANK} (4545): an effect of a special item that is no attack is not halved (4627 names those, 4545 does not)`, () => {
    const t = blank(['AB......'], { plain: [0, 0, 0, 3], side: 1, ap: 9, rec: { items: [{ e: 'itm.kests-iron-reliquary', q: 1, slot: 'neck' }] } } as never);
    t.dice([8, 5], [8, 4], [20, 15]).act('ability:itm.kests-iron-reliquary#act.open', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([9, 0]);
  });
  it(`${BLANK} (4545): what a special weapon's attack leaves to burn is halved, and so is a poison on it (7.14.1)`, () => {
    // The blow and 2d6 at the end of the round (4798).
    const t = blank(['AB......'], { plain: [2, 4, 0, 0], side: 1, ap: 9, rec: { items: [{ e: 'itm.maelthorns-chain', q: 1 }] } } as never);
    t.free().run((g) => g.push('prog', { c: { self: t.id('A'), own: t.id('B'), by: t.id('B'), it: t.id('A'), tgt: t.id('A'), src: -1, ent: 'itm.maelthorns-chain', names: {}, e: {} }, ps: [{ p: 'itm.maelthorns-chain#on.0.do', i: 0 }] }));
    const had = lost(t, 'A');
    t.end().dice([6, 5], [6, 4]).round();
    expect([lost(t, 'A') - had, t.left]).toEqual([4, 0]);
    const v = blank(['AB......'], foe(['itm.blink-dagger']));
    v.set((s) => { s.units[v.id('B')].weapons[0].coat = { r: 'psn.t1.basic-venom', by: v.id('B') } as never; });
    // 2 + 3, halved to 2, and 3 poison, halved to 1.
    v.dice([4, 2], [4, 3]).act('attack:0', 'A');
    expect([lost(v, 'A'), v.left]).toEqual([3, 0]);
  });
  it(`${BLANK} (4545): of two Light weapons the one that is chosen counts (3590)`, () => {
    const pair = { plain: [3, 3, 0, 0], side: 1, ap: 9, rec: { items: [{ e: 'wpn.shortsword', q: 1, slot: 'main' }, { e: 'itm.blink-dagger', q: 1, slot: 'off' }] } } as never;
    const t = blank(['AB......'], pair).dice([6, 4], [4, 2]).act('attack:0+1', 'A');
    expect(lost(t, 'A')).toBe(7);
    const u = blank(['AB......'], pair).say('Blink Dagger').dice([6, 2], [4, 3]).act('attack:0+1', 'A');
    expect(lost(u, 'A')).toBe(3);
  });
  it(`${BLANK} (4545): a plain weapon is not halved, and the user's allies gain nothing`, () => {
    const t = blank(['AB......'], foe([SW]));
    t.dice([4, 3]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(6);
    const u = table({ rows: ['A.B.....', '.C......'], who: { A: hero([BLANK]), B: mage([BOLT], [], { side: 1 }), C: hero() } } as never).start('A');
    u.dice(...OK).act('item:0').end().start('B').dice([20, 15], [12, 5]).act(`power:${BOLT}`, 'C').dice([20, 15], [12, 5]).act(`power:${BOLT}`, 'A');
    expect([lost(u, 'C'), lost(u, 'A'), u.left]).toEqual([5, 2, 0]);
  });
  it(`${S('dispel-magic')} (4524): with nothing but a scroll's Summon in range there is nothing to end, and the Summon of a Power will do (R-110)`, () => {
    const HOST = 'scr.divine.t3.scroll-of-spirit-host', D = S('dispel-magic');
    const n = (t: Table): number => t.s.units.filter((x) => x.kind === 'summon' && x.at === 'in').length;
    const t = table({ rows: ['A..B....', '........'], who: { A: hero([D]), B: foe([HOST]) } } as never).start('B');
    t.dice(...OK).act('item:0', [4, 0], { opts: ['one'] }).free().end().end();
    expect(n(t)).toBe(1);
    t.start('A');
    expect(t.no('item:0')).toBeTruthy();
    const HOUND = 'pow.sorcery.summon-rift-hound';
    const u = table({ rows: ['A..B....', '........'], who: { A: hero([D]), B: mage([HOUND], [], { side: 1 }) } } as never).start('B');
    u.dice([20, 15]).act(`power:${HOUND}`, [4, 0]).free().end().end();
    expect(n(u)).toBe(1);
    u.start('A').dice(...OK).act('item:0');
    expect(n(u)).toBe(0);
  });
});

describe('sweep 2', () => {
  const D = S('dispel-magic'), G = S('glyph-of-warding'), M = S3('mind-blank');
  /** An effect on somebody that this entry has made, until the end of the round. */
  const made = (t: Table, who: string, ent: string, by = who): Table => {
    const id = `${ent}#sweep`;
    if (!C.rules.has(id)) C.addRule(id, ent, { name: ent, mods: [{ q: 'check', v: 1 }] } as never);
    return t.run((g) => { attach(g, g.s.units[t.id(who)], id, t.id(by), { t: 'roundEnd', r: g.s.round }); });
  };
  const holds = (t: Table, who: string, ent: string): boolean => t.u(who).rules.some((r) => r.r === `${ent}#sweep`);
  it(`sweep 2 ${D} (4524): the effect of a special item ends as that of a Power does, at 12" and not at 13", and not behind a wall`, () => {
    const at = (row: string): Table => made(table({ rows: [row], who: { A: hero([D]), B: foe() } } as never), 'B', 'itm.sweep').start('A');
    const t = at('A...........B').dice(...OK).act('item:0');
    expect(holds(t, 'B', 'itm.sweep')).toBe(false);
    expect([at('A............B').no('item:0') === null, at('A...#...B').no('item:0') === null]).toEqual([false, false]);
  });
  it(`sweep 2 ${D} (4524, R-110): neither a potion, nor a scroll, nor a Special Ability, and a failed Casting Check ends nothing`, () => {
    for (const e of ['pot.sweep', 'scr.sweep', 'mon.sweep.boon']) expect(made(table({ rows: ['A..B....'], who: { A: hero([D]), B: foe() } } as never), 'B', e).start('A').no('item:0'), e).not.toBeNull();
    const t = made(table({ rows: ['A..B....'], who: { A: hero([D]), B: foe() } } as never), 'B', 'pow.arcane.mage-armour').start('A').dice([20, 11], [20, 15]).act('item:0');
    expect([holds(t, 'B', 'pow.arcane.mage-armour'), t.u('A').items[0].q]).toEqual([true, 0]);
  });
  const glyph = (rows: string[], at: [number, number], who: Record<string, Who> = {}): Table => table({ rows, who: { A: hero([G]), B: foe([], { hp: 40 }), ...who } } as never).start('A').dice(...OK).act('item:0', at).free();
  it(`sweep 2 ${G} (4531): to 6" and in LOS, for the round alone`, () => {
    const t = table({ rows: ['A.......B', '#........', '.........'], who: { A: hero([G]), B: foe() } } as never).start('A');
    expect([t.no('item:0', [6, 0]), t.no('item:0', [7, 0]) === null, t.no('item:0', [0, 2]) === null]).toEqual([null, false, false]);
    const g = glyph(['A..B....'], [2, 0]);
    expect([g.s.zones.length, g.end().round().s.zones.length]).toEqual([1, 0]);
  });
  it(`sweep 2 ${G} (4531): a teleport into its space enters it, one step beside it does not`, () => {
    const blink = 'fx.audit-scroll-2.blink';
    if (!C.rules.has(blink)) C.addRule(blink, blink, { name: 'Blink', acts: [{ id: 'go', name: 'Blink', cost: {}, target: [{ t: 'square', range: 9 }], do: [{ op: 'teleport', who: 'self', d: 9, to: 't0' }] }] } as never);
    const t = glyph(['A....B..', '........'], [3, 0], { B: foe([], { hp: 40, rules: [blink] }) }).end().start('B');
    t.move(4, 0);
    expect(t.s.zones).toHaveLength(1);
    t.dice([6, 2], [6, 3]).act(`ability:${blink}#act.go`, [3, 0]);
    expect([t.s.zones.length, t.evs('damage').at(-1)]).toMatchObject([0, { n: 5, type: 'arcane' }]);
  });
  it(`sweep 2 ${M} (4545): a Special Ability is not halved, psychic damage of any source is nothing, and it is for the reader alone`, () => {
    const r = (type: string): string => { const id = `mon.sweep.${type}`; if (!C.rules.has(id)) C.addRule(id, id, { name: type, acts: [{ id: 'go', name: type, cost: {}, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '6', type }] }] } as never); return id; };
    const t = open([M], { B: foe([], { rules: [r('fire'), r('psychic')] }), C: hero() }, ['A.B.C...']).dice(...OK).act('item:0').free().end().start('B');
    const hit = (type: string, who: string): number => { const was = t.u(who).hp; t.act(`ability:mon.sweep.${type}#act.go`, who); return was - t.u(who).hp; };
    expect([hit('fire', 'A'), hit('psychic', 'A'), hit('psychic', 'C')]).toEqual([6, 0, 6]);
  });
});
