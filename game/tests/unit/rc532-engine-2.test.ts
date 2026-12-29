// RC532, second part: Monster perception, swallowed Heroes, optional rules out of one's activation, and where a movement ends. Lines are those of Heraldry_RC532.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';
import type { RuleSpec } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { pathNo } from '../../src/engine/move.ts';
import { view } from '../../src/engine/space.ts';
import { hasCond, price } from '../../src/engine/query.ts';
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

describe('what the audit of RC532 found', () => {
  const burst = (who: string, ...more: RuleSpec['acts'] & object): string => rule(`burst-${who}`, { acts: [{ id: 'go', name: 'Burst', cost: {}, harmful: true, do: [{ op: 'damage', to: who, roll: '3', type: 'fire', sep: false }] }, ...more] });
  const lost = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
  it('rule.2-7-3 (772): "Find who is affected as for an Aura of that size": a full wall protects whoever stands behind it', () => {
    const r = burst('enemies(self, 4)'), t = put(['.....#...', '.C.A.#B..', '.....#...'], { A: hero({ rules: [r] }), B: hero({ side: 1 }), C: hero({ side: 1 }) }).start('A').free().act(`ability:${r}#act.go`);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([0, 3]);
  });
  it('rule.2-7-3 (772): the edge of the distance is in it, one square on is not', () => {
    const r = burst('enemies(self, 4)'), t = put(['A...BC'], { A: hero({ rules: [r] }), B: hero({ side: 1 }), C: hero({ side: 1 }) }).start('A').free().act(`ability:${r}#act.go`);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([3, 0]);
  });
  it('rule.2-7-3 (772): the circle is that of an Aura: four across and three down is within 5"', () => {
    const r = burst('enemies(self, 5)'), t = put(['A.....', '......', '......', '....BC'], { A: hero({ rules: [r] }), B: hero({ side: 1 }), C: hero({ side: 1 }) }).start('A').free().act(`ability:${r}#act.go`);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([3, 0]);
  });
  it('rule.2-7-3 (610, 772): "within 1"" includes the diagonal neighbours, but not one behind a wall', () => {
    const r = burst('enemies(self, 1)'), t = put(['B....', '.A#D.', '..C..'], { A: hero({ rules: [r] }), B: hero({ side: 1 }), C: hero({ side: 1 }), D: hero({ side: 1 }) }).start('A').free().act(`ability:${r}#act.go`);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D')]).toEqual([3, 3, 0]);
  });
  it('rule.2-7-3 (772): a square as the source is no different: a wall protects whoever stands behind it', () => {
    const r = rule('burst-point', { acts: [{ id: 'go', name: 'Burst', cost: {}, harmful: true, target: [{ t: 'point', range: 12 }], do: [{ op: 'damage', to: 'enemies(point, 3)', roll: '3', type: 'fire', sep: false }] }] });
    const t = put(['.....#..', 'A...B#C.', '.....#..'], { A: hero({ rules: [r] }), B: hero({ side: 1 }), C: hero({ side: 1 }) }).start('A').free().act(`ability:${r}#act.go`, [3, 1]);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([3, 0]);
  });
  it('sa.still-form (7854): what only pushes or Silences "each enemy" leaves scenery alone', () => {
    const r = rule('hush', { acts: [{ id: 'go', name: 'Hush', cost: {}, harmful: true, do: [{ op: 'cond', to: 'enemies(self, 4)', c: 'silenced', until: 'roundEnd' }, { op: 'push', to: 'enemies(self, 4)', d: 1 }] }] });
    const t = put(['A.GF....'], { A: hero({ rules: [r] }), F: hero({ side: 1 }), G: { m: 'mon.gargoyle', asleep: true, av: 0 } as Who }).start('A').free(), at = t.u('G').sq;
    t.act(`ability:${r}#act.go`);
    expect([hasCond(t.u('G'), 'silenced'), t.u('G').sq === at, t.s.groups[0].awake, hasCond(t.u('F'), 'silenced')]).toEqual([false, true, false, true]);
  });
  it('sa.still-form (7854): "may be attacked or damaged as an enemy", and nobody is Engaged with it', () => {
    const r = burst('enemies(self, 4)'), t = put(['AG......'], { A: hero({ rules: [r] }), G: { m: 'mon.gargoyle', asleep: true, av: 0 } as Who }).start('A').free();
    expect(t.s.groups[0].awake).toBe(false);
    t.act(`ability:${r}#act.go`); expect(lost(t, 'G')).toBe(3);
  });
  it('sa.still-form (7854), Dark Devotion: scenery that falls at one blow was an enemy', () => {
    const r = burst('enemies(self, 5)'), kill = rule('kills', { on: [{ at: 'defeats', if: 'enemy(self, tgt)', do: [{ op: 'thp', to: 'self', n: 4 }] }] });
    const t = put(['A..G....'], { A: hero({ rules: [r, kill] }), G: { m: 'mon.gargoyle', asleep: true, av: 0, hp: 2 } as Who }).start('A').free().act(`ability:${r}#act.go`);
    expect([t.u('G').hp <= 0, t.u('A').thp]).toEqual([true, 4]);
  });
  it('rule.7-2 (3467): a mundane weapon\'s other damage is no "non-magical weapon damage" for a Monster that is Resistant to it', () => {
    const fire = rule('fire6', { mods: [{ q: 'dmg', v: 6, type: 'fire', if: 'atk.attack' }] });
    const hit = (rules: string[]): number => lost(put(['AW'], { A: hero({ ap: 9, rules, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } as never }), W: { m: 'mon.wind-elemental', av: 0 } as Who }).free().start('A').dice([8, 5]).act('attack:0', 'W'), 'W');
    expect([hit([]), hit([fire])]).toEqual([2, 8]);
  });
  it('rule.1-6 (441): what cannot lower a cost is not spent on it', () => {
    const cheap = rule('cheap', { mods: [{ q: 'costAp', v: -1, min: 1, once: 'act', if: "e('kind') == 'interact'" }] });
    const t = put(['A'], { A: hero({ rules: [cheap] }) }).start('A'), u = t.u('A'), go = (n: number): [number, number] => { const used: never[] = []; return [price(t.s, 'costAp', u.id, n, 0, { e: { kind: 'interact' } }, used), used.length]; };
    expect([go(1), go(2)]).toEqual([[1, 0], [1, 1]]);
  });
});
