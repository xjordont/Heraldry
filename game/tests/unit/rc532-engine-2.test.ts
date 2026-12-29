// RC532, second part: Monster perception, swallowed Heroes, optional rules out of one's activation, and where a movement ends. Lines are those of Heraldry_RC532.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';
import type { RuleSpec } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { pathNo } from '../../src/engine/move.ts';
import { view } from '../../src/engine/space.ts';
import { onHit, swallow } from '../../data/effects/universal-2.ts';

beforeAll(async () => { await ready('monsters-8', 'universal-2', 'potion-1', 'potion-3', 'backgrounds', 'scroll-1', 'divine-2'); });
const ID = 'fx.rc532-engine-2.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, luck: 0, ...x } as Who);
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who });

describe('9.5 B: how far a Monster perceives (7749)', () => {
  const shots = (m: string, n: number, spd?: number): string[] => put([`A${'.'.repeat(n - 1)}W`, '.'.repeat(n + 1)], { A: hero(), W: { m, ...(spd === undefined ? {} : { spd }) } }).free().start('W').last.filter((e) => e.t === 'attack').map((e) => String(e.name));
  it('"A listed ranged attack extends the Monster\'s perception to that attack\'s range, for that attack only": every 18" bow shoots at 18", and not at 19"', () => {
    for (const [m, name] of [['mon.white-court-archer', 'Frostbow'], ['mon.gnoll', 'Longbow']]) expect([shots(m, 13, 0), shots(m, 18, 0), shots(m, 19, 0)], m).toEqual([[name], [name], []]);
  });
  it('one without a ranged attack still sees nobody beyond 12"', () => {
    const go = (n: number): number => { const t = put([`A${'.'.repeat(n - 1)}W`], { A: hero(), W: { m: 'mon.dire-wolf' } }), was = t.u('W').sq; return Math.abs(t.start('W').u('W').sq - was); };
    expect([go(12) > 0, go(13)]).toEqual([true, 0]);
  });
});

describe('swallowed (7850): "they may use an item that affects only themselves"', () => {
  const gulp = (): Table => put(['.AW....B'], { A: hero({ hp: 20, ap: 3, rec: { items: [{ e: 'pot.t1.healing-potion', q: 1 }, { e: 'pot.t1.smokestick', q: 1 }, { e: 'gear.caltrops', q: 1 }] } as never }), B: hero({ side: 0 }), W: { m: 'mon.dire-wolf', rules: [rule('gulp', onHit([swallow('2d6')]))] } }).free().start('W').start('A');
  it('a drink heals them, and what works on the board, or on somebody else, is refused', () => {
    const t = gulp(), hp = t.u('A').hp; expect(t.u('A').at).toBe('swallowed');
    const l = legal.actions(t.s, t.id('A')).filter((x) => x.id.startsWith('item:') && !x.no).map((x) => x.id); expect(l).toEqual(['item:0']);
    expect(t.no('item:1')).toMatch(/Swallowed/); expect(t.no('item:0', 'B')).toBe('Not on the board.');
    t.act('item:0', 'A'); expect([t.u('A').hp > hp, t.u('A').at, t.u('A').items.some((x) => x.e === 'pot.t1.healing-potion' && x.q > 0)]).toEqual([true, 'swallowed', false]);
  });
});

describe('who may not use Special Abilities (1237)', () => {
  it('a Stunned Pauper still chooses, since the rule does not work during their own activation', () => {
    const blow = rule('blow', { acts: [{ id: 'go', name: 'Blow', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 9 }], do: [{ op: 'damage', to: 't0', roll: '9', type: 'psychic' }] }] });
    const t = put(['A..B'], { A: hero({ hp: 5, rules: ['bg.pauper'] }), B: hero({ side: 1, rules: [blow] }) });
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'stunned', {}); });
    t.say('yes').start('B').dice([6, 4]).act(`ability:${blow}#act.go`, 'A');
    expect([t.u('A').hp, t.left]).toEqual([1, 0]);
  });
  it('bg.nomad (2501): they decide about HP loss too, and a no keeps the use of the round', () => {
    const lose = (yes: string): number => { const t = put(['A...'], { A: hero({ rules: ['bg.nomad'] }) }).say(yes); return t.run((g) => { g.push('lose', { u: t.id('A'), n: 3, by: -1, ent: 'rule.2-9-4', why: 'Dangerous Terrain' }); }).u('A').hp; };
    expect([lose('yes'), lose('no')]).toEqual([38, 37]);
  });
});

describe('Scroll of Expeditious Retreat (4573): "you cannot willingly end a movement closer"', () => {
  it('a way that leads past the enemy and ends no closer is open, and one that ends closer is not', () => {
    const t = put(['........', '........', '...A....', '........', '...B....', '........', '........'], { A: hero({ spd: 9, rec: { items: [{ e: 'scr.arcane.t1.scroll-of-expeditious-retreat', q: 1 }] } as never }), B: hero({ side: 1 }) }).start('A').dice([20, 15], [20, 15]).act('item:0');
    const go = (...l: [number, number][]): string | null => pathNo(t.s, t.u('A'), { mode: 'walk', path: l.map(([x, y]) => [t.sq(x, y), 'w']), act: 1 } as never);
    expect(go([4, 3])).toMatch(/A rule stops you/);
    expect(go([4, 3], [5, 4])).toBeNull();
    expect(go([3, 1])).toBeNull();
  });
});

describe('Luminous Wall (6251)', () => {
  it('"except to or from a combatant standing in it": also along the wall, through its other squares', () => {
    const t = put(['.........', '...C.....', 'A.......B', '.........'], { A: { ...hero({ ap: 9, nrg: 9, rec: { powers: ['pow.divine.luminous-wall'] } as never }), plain: [0, 0, 0, 3] } as Who, B: hero({ side: 1 }), C: hero() }).start('A').dice([20, 15]).act('power:pow.divine.luminous-wall', { at: [1, 2], dir: 50 } as never).end().start('C').move(3, 2);
    const cells = t.s.zones[0].cells, see = (x: string, y: string): boolean => view(t.s, t.u(x), t.u(y)).ok;
    expect(cells.includes(t.u('C').sq) && !cells.includes(t.u('A').sq)).toBe(true);
    expect([see('C', 'A'), see('A', 'C'), see('A', 'B')]).toEqual([true, true, false]);
  });
});
