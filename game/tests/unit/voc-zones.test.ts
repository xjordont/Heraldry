// Zones, areas laid in the middle of a program, terrain that changes, Darkness, veils, and Weather. The numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { ctx, type Ctx } from '../../src/engine/flow.ts';
import { G2, hasLos, losToSq, occ, terrainAt, view } from '../../src/engine/space.ts';
import { flag, sum } from '../../src/engine/query.ts';
import { compile } from '../../src/engine/expr.ts';
import { placeAt } from '../../src/engine/place.ts';
import { lookCtx } from '../../src/engine/target.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { TAG, type ActSpec, type EffectTag, type Op, type RuleSpec } from '../../src/engine/types.ts';

const ID = 'fx.voc-zones.';
let n = 0;
const rule = (name: string, spec: RuleSpec, id = ID + name): string => { C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 0, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, ap: 0, ...x });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
/** Runs ops as an effect of `who` that comes from the entry `ent`. */
const run = (t: Table, who: string, ops: Op[], x: Partial<Ctx> = {}, ent = `${ID}p${n++}`): Table => {
  C.addProg(`${ent}#do`, ent, ops);
  const u = who ? t.id(who) : -1;
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent, ...x }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
/** A rule with one ability, and the button for it. */
const act = (name: string, a: Omit<ActSpec, 'id'>, more: RuleSpec = {}): { r: string; go: string } => { const r = rule(name, { ...more, acts: [{ id: 'go', name, ...a }] }); return { r, go: `ability:${r}#act.go` }; };
/** Registered at the first use, when the content has been loaded. */
const once = <T,>(f: () => T): (() => T) => { let x: T | undefined; return () => (x ??= f()); };
const DART = 'pow.arcane.arcane-dart';
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
const pt = (t: Table, x: number, y: number): number => placeAt(t.sq(x, y));
const says = (t: Table, e: string, who: string, x: Partial<Ctx> = {}): unknown => compile(e)(lookCtx(t.s, ctx({ self: t.id(who), own: t.id(who), ...x })));
const buttons = (t: Table): string[] => legal.actions(t.s, t.s.ask!.u).filter((x) => !x.no).map((x) => x.id);
const cloneOf = (t: Table): Table => { t.s = cloneState(t.s); return t; };
const tag = (t: Table, x: number, y: number, k: keyof typeof TAG): boolean => (G2(t.s).tags[t.sq(x, y)] & TAG[k]) !== 0;
const type = (t: Table, x: number, y: number): number => G2(t.s).type[t.sq(x, y)];

beforeAll(async () => { await ready(); });

describe('zones that end, and who sets them off', () => {
  // 2847: the first enemy to enter a space within 2" of the marker suffers 1d6 piercing damage and becomes Slowed. The marker is then removed. Only one at a time.
  const CALTROPS: Op[] = [
    { op: 'endZone', zone: 'mine' },
    { op: 'zone', at: 't0', shape: { aura: 2 }, name: 'Caltrops', until: 'adventure', rule: { name: 'Caltrops', on: [{ at: 'enters', who: 'enemy', do: [{ op: 'damage', to: 'self', roll: '1d6', type: 'piercing' }, { op: 'cond', to: 'self', c: 'slowed' }, { op: 'endZone' }] }] } },
  ];
  const lay = once(() => act('scatter', { cost: { ap: 1 }, target: [{ t: 'square', range: 1 }], do: CALTROPS }));
  // classes.28, gear.16, powers-1.24
  it('a trigger of a zone answers only for `who`, and endZone ends the zone that it belongs to (2847, 4640, 4651)', () => {
    const t = put(['..A.....C', '', '', '.........B..'], { A: hero({ rules: [lay().r], ap: 3 }), B: foe({ ap: 3 }), C: hero({ ap: 3 }) }).start('A');
    t.act(lay().go, [3, 0]).end();
    expect(t.s.zones.map((z) => z.name)).toEqual(['Caltrops']);
    // An ally walks through, and nothing happens.
    t.start('C').dice().move(5, 0).act('wait').end();
    expect(lost(t, 'C')).toBe(0);
    expect(t.s.zones).toHaveLength(1);
    t.start('B').dice([6, 4]).move(6, 2).move(4, 1);
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(4);
    expect(has(t, 'B', 'slowed')).toBe(true);
    expect(t.s.zones).toEqual([]);
  });
  it("endZone { zone: 'mine' } leaves one marker of a user, and those of somebody else", () => {
    const t = put(['A...........C'], { A: hero({ rules: [lay().r], ap: 3 }), C: hero({ rules: [lay().r], ap: 3 }) }).start('C').act(lay().go, [11, 0]).end().start('A').act(lay().go, [1, 0]).act(lay().go, [0, 1]);
    expect(t.s.zones.map((z) => [z.own, z.at])).toEqual([[t.id('C'), t.sq(11, 0)], [t.id('A'), t.sq(0, 1)]]);
  });
  it('endZone by a name, by a saved name, and only at a place (12299: a web that burns)', () => {
    const t = put(['A...........'], { A: hero() });
    run(t, 'A', [{ op: 'zone', at: '$p', shape: { aura: 1 }, name: 'Web', until: 'adventure' }, { op: 'zone', at: '$q', shape: { aura: 1 }, name: 'Web', until: 'adventure' }, { op: 'zone', at: '$q', shape: { aura: 1 }, name: 'Oil', until: 'adventure' }], { names: { p: pt(t, 3, 5), q: pt(t, 9, 5) } });
    expect(t.s.zones.map((z) => z.name)).toEqual(['Web', 'Web', 'Oil']);
    run(t, 'A', [{ op: 'endZone', zone: 'Web', at: '$b' }], { names: { b: pt(t, 9, 6) } });
    expect(t.s.zones.map((z) => [z.name, z.at])).toEqual([['Web', t.sq(3, 5)], ['Oil', t.sq(9, 5)]]);
    run(t, 'A', [{ op: 'endZone', zone: 'Oil', if: 'round > 5' }]);
    expect(t.s.zones).toHaveLength(2);
    run(t, 'A', [{ op: 'endZone', zone: 'Oil' }]);
    expect(t.s.zones.map((z) => z.name)).toEqual(['Web']);
  });
  // gear.16, consumables.30
  it("the who-word `zone` is everyone inside (4657): 1d4 fire damage and Burning for each, then the area is gone", () => {
    // Oil, ignited by an act that the zone itself offers.
    const t = put(['.AB..C.'], { A: hero(), B: foe(), C: foe() });
    run(t, 'A', [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, name: 'Oil', rule: { on: [{ at: 'roundEnd', whole: true, do: [{ op: 'damage', to: 'zone', roll: '1d4', type: 'fire' }, { op: 'cond', to: 'zone', c: 'burning' }, { op: 'endZone' }] }] } }]);
    t.dice([4, 3]).round();
    expect(t.left).toBe(0);
    expect([lost(t, 'A'), lost(t, 'B'), lost(t, 'C')]).toEqual([3, 3, 0]);
    expect(t.s.zones).toEqual([]);
  });
  // consumables.31
  it('whole: a marker acts once at the end of the round, with one roll and without its owner (4238)', () => {
    const egg = act('egg', { cost: { ap: 1 }, target: [{ t: 'square', range: 1 }], do: [{ op: 'zone', at: 't0', shape: { aura: 3 }, name: 'Dragon Egg', rule: { on: [{ at: 'roundEnd', whole: true, do: [{ op: 'damage', to: 'area', roll: '2d6', type: 'fire' }] }] } }] });
    const t = put(['A......D', '...B....', '...C....'], { A: hero({ rules: [egg.r], ap: 3 }), B: foe({ hp: 20 }), C: foe(), D: foe() }).start('A').act(egg.go, [1, 0]).end();
    t.set((s) => { s.units[t.id('A')].at = 'gone'; });
    t.dice([6, 2], [6, 3]).round();
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D')]).toEqual([5, 5, 0]);
    expect(t.evs('src.start').filter((e) => (e.aff as number[]).length > 1)).toHaveLength(1);
  });
  it('whole does nothing and does not fail when nobody is there', () => {
    const t = put(['A'], { A: hero() });
    run(t, 'A', [{ op: 'zone', at: '$p', shape: { aura: 1 }, rule: { on: [{ at: 'roundEnd', whole: true, do: [{ op: 'damage', to: 'area', roll: '2d6', type: 'fire' }] }] } }], { names: { p: pt(t, 9, 9) } });
    t.dice().round();
    expect(lost(t, 'A')).toBe(0);
  });
});

describe('the centre of an area', () => {
  // consumables.27
  it('a square of even width has a centre of four squares, and everyone goes directly away from it (4499)', () => {
    const wave = act('wave', { cost: { ap: 1 }, target: [{ t: 'area', range: 12, shape: { rect: [2, 2] } }], do: [{ op: 'damage', to: 'area', roll: '1d8', type: 'arcane' }, { op: 'push', to: 'area', d: 2, from: 'point' }] });
    const t = put(['A', '', '', '', '....BC', '....D.', ''], { A: hero({ rules: [wave.r], ap: 3 }), B: foe(), C: foe(), D: foe() }).start('A');
    t.dice([8, 5]).act(wave.go, { at: [4, 4] });
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D')]).toEqual([5, 5, 5]);
    // One diagonal step is 1", and the next would be 2" more.
    expect([at(t, 'B'), at(t, 'C'), at(t, 'D')]).toEqual([[3, 3], [6, 3], [3, 6]]);
  });
  // 4497: a 3"x3" square of Difficult and Slippery Terrain. Slide a combatant entering it 2" directly away from the centre of that area.
  const grease = once(() => act('grease', { cost: { ap: 1 }, target: [{ t: 'area', range: 12, shape: { rect: [3, 3] } }], do: [{ op: 'zone', at: 'area', name: 'Grease', terrain: { tags: ['difficult', 'slippery'] }, rule: { on: [{ at: 'enters', do: [{ op: 'slide', to: 'self', d: 2, from: 'point' }] }] } }] }));
  // consumables.27
  it('a trigger of a zone knows its centre, and slide { from } goes directly away from it (4497, 4219)', () => {
    const t = put(['A', '', '', '', '..........B'], { A: hero({ rules: [grease().r], ap: 3 }), B: foe({ ap: 3 }) }).start('A').act(grease().go, { at: [6, 4] }).end();
    expect([tag(t, 5, 3, 'slippery'), tag(t, 7, 5, 'difficult'), tag(t, 8, 4, 'slippery')]).toEqual([true, true, false]);
    t.start('B').move(7, 4);
    expect(at(t, 'B')).toEqual([9, 4]);
    expect(t.evs('forced').map((e) => e.k)).toEqual(['slide']);
  });
  it('a walk beside it slides nobody', () => {
    const t = put(['A', '', '', '', '..........B'], { A: hero({ rules: [grease().r], ap: 3 }), B: foe({ ap: 3 }) }).start('A').act(grease().go, { at: [6, 4] }).end().start('B').move(8, 5);
    expect(at(t, 'B')).toEqual([8, 5]);
    expect(t.evs('forced')).toEqual([]);
  });
});

const inside = (t: Table, k = 'x'): [number, number][] => ((t.s.scen[k] as number[]) ?? []).map((q) => [q % t.s.map.w, (q / t.s.map.w) | 0]);
describe('areas in the middle of a program', () => {
  // scenarios.3
  it('area at a marker: everyone in Aura 2" makes a DEX Check for half of one roll of 1d8 fire damage (11908)', () => {
    const t = put(['A.....', '..B...', '....C.'], { A: hero(), B: hero(), C: foe() });
    t.dice([20, 1], [20, 19], [8, 6]);
    run(t, '', [{ op: 'area', at: '$gas', shape: { aura: 2 } }, { op: 'check', who: 'area', ab: 'DEX', as: 'ok' }, { op: 'damage', to: 'area', roll: '1d8', type: 'fire', half: 'in($ok, tgt)' }], { names: { gas: pt(t, 1, 0) } });
    expect(t.left).toBe(0);
    expect([lost(t, 'A'), lost(t, 'B'), lost(t, 'C')]).toEqual([6, 3, 0]);
  });
  it('area round a combatant leaves out nobody but them, and `hits` says whom it takes (14115)', () => {
    const go = (hits?: 'enemy'): number[] => {
      const t = put(['AB....', '.C....', '....D.'], { A: hero(), B: foe(), C: hero(), D: foe() });
      run(t, 'A', [{ op: 'area', at: '$b', shape: { aura: 2 }, ...(hits ? { hits } : {}) }, { op: 'lose', to: 'area', roll: '2' }], { names: { b: t.id('B') } });
      return ['A', 'B', 'C', 'D'].map((x) => lost(t, x));
    };
    // Resolved on a combatant, the area does not take the one whose Aura it is, as with every Aura (2.7.3). Name them beside it if the text does.
    expect(go()).toEqual([2, 0, 2, 0]);
    expect(go('enemy')).toEqual([0, 2, 0, 0]);
  });
  it('area with `as` keeps the area that was chosen, and `where` picks its squares', () => {
    const t = put(['A.B...', '......'], { A: hero(), B: foe() });
    run(t, 'A', [{ op: 'area', at: '$p', shape: { rect: [3, 3] } }, { op: 'area', at: 'self', shape: { aura: 1 }, as: 'near', where: "terrain($sq, 'open') && dist($sq, self) <= 1" }, { op: 'lose', to: 'area', roll: '1' }, { op: 'lose', to: '$near', roll: '5' }], { names: { p: pt(t, 3, 1) } });
    expect(lost(t, 'B')).toBe(1);
  });
  it('a line both ways through the centre, perpendicular to a Random Direction (11991)', () => {
    const t = put(['A', '', '', '', '', '.B..........C.........D.'], { A: hero(), B: foe(), C: foe(), D: foe() });
    // North, and so the line runs from east to west. The 6" wide line reaches 3" to both sides of the centre row.
    t.dice([8, 1]);
    run(t, '', [{ op: 'set', key: 'dir', v: '1d8' }, { op: 'area', at: 'centre', shape: { line: [40, 6] }, dir: '$dir + 2', both: true }, { op: 'lose', to: 'area', roll: '1' }] as Op[]);
    expect(['A', 'B', 'C', 'D'].map((x) => lost(t, x))).toEqual([0, 1, 1, 1]);
  });
  it('area: a wall runs from a place in a direction', () => {
    const t = put(['.A......', '.B......', '..C.....'], { A: hero(), B: foe(), C: foe() });
    run(t, 'A', [{ op: 'area', at: '$p', shape: { wall: 6 }, dir: '5', as: 'ice' }, { op: 'lose', to: '$ice', roll: '1' }], { names: { p: pt(t, 1, 1) } });
    expect(['A', 'B', 'C'].map((x) => lost(t, x))).toEqual([0, 1, 0]);
  });
  it("area in a random direction rolls the 1d8 of 10.1 and keeps it as $dir", () => {
    const t = put(['....', '.A.B', '....'], { A: hero(), B: foe() });
    t.dice([8, 3, 'Random Direction']);
    run(t, 'A', [{ op: 'area', at: 'self', shape: { line: [6, 1] }, dir: 'random' }, { op: 'lose', to: 'area', roll: '$dir' }]);
    expect([lost(t, 'A'), lost(t, 'B')]).toEqual([0, 3]);
  });
  // monsters.19
  it('pickArea: a player chooses an area in the middle of a program, and a Monster takes the one that 9.6 gives (10292)', () => {
    const web: Op[] = [{ op: 'pickArea', from: { t: 'area', range: 10, shape: { burst: 3 }, hits: 'enemy' }, title: 'Entombing Web' }, { op: 'cond', to: 'area', c: 'immobilized' }];
    const t = put(['W...........', '........A...', '.........B..', '', '.C..........'], { W: { m: 'mon.dire-wolf' }, A: hero(), B: hero(), C: hero() });
    run(t, 'W', web);
    expect(['A', 'B', 'C', 'W'].map((x) => has(t, x, 'immobilized'))).toEqual([true, true, false, false]);
    const p = put(['A...........', '........B...'], { A: hero(), B: foe() });
    p.stop = true;
    run(p, 'A', web);
    expect(p.s.ask).toMatchObject({ domain: 'sel', title: 'Entombing Web' });
    p.decide({ n: p.s.ask!.n, act: { k: 'sel', sel: [{ at: p.sq(6, 1) }] } });
    expect(has(p, 'B', 'immobilized')).toBe(true);
  });
  // monsters.20
  it('zone still: the Aura of a Monster is laid down where they stand, and stays there (9933, 10259)', () => {
    const t = put(['.M......'], { M: { m: 'mon.dire-wolf', ap: 0 } });
    run(t, 'M', [{ op: 'zone', at: 'self', shape: { aura: 3 }, still: true, name: 'Miasma Cloud', until: 'nextActStart' }, { op: 'zone', at: 'self', shape: { aura: 3 }, name: 'Aura' }]);
    t.set((s) => { s.units[0].sq = t.sq(15, 5); });
    const [cloud, aura] = t.s.zones;
    expect([cloud.cells.includes(t.sq(1, 0)), cloud.cells.includes(t.sq(15, 5)), cloud.on, aura.on]).toEqual([true, false, undefined, 0]);
  });
  it('"every area of Open Terrain and Cover Terrain within 6" of this Monster" is a distance, and not an Area of Effect: at map and where (10259, 10524, 11944)', () => {
    const t = put(['.M......', '.....#cc'], { M: { m: 'mon.dire-wolf', ap: 0 } });
    run(t, 'M', [{ op: 'zone', at: 'map', name: 'Entangling Field', where: "dist($sq, self) <= 6 && terrain($sq, 'open cover')", terrain: { tags: ['difficult'] } }]);
    // The second Cover square is 6.5" away: six across, one of them a first diagonal.
    expect([tag(t, 1, 0, 'difficult'), tag(t, 7, 0, 'difficult'), tag(t, 6, 1, 'difficult'), tag(t, 5, 1, 'difficult'), tag(t, 7, 1, 'difficult'), tag(t, 8, 0, 'difficult')]).toEqual([true, true, true, false, false, false]);
    expect([type(t, 5, 1), type(t, 6, 1)]).toEqual([3, 1]);
    t.round();
    expect(tag(t, 1, 0, 'difficult')).toBe(false);
  });
});

describe('which way an area may be laid', () => {
  it('a cone or a line may run through the centre of any other square, and each way to lay it is offered once (714, 715, R-251)', () => {
    const cone = act('breath', { cost: { ap: 1 }, target: [{ t: 'area', shape: { cone: 4 } }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] }), line = act('ray', { cost: { ap: 1 }, target: [{ t: 'area', shape: { line: [6, 1] } }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] });
    const t = put(['A.......', '........', '........', '...B....', '........', '........', '........', '..............C'], { A: hero({ rules: [cone.r, line.r], ap: 3 }), B: foe(), C: foe() }).set((s) => { s.units[0].sq = 5 * s.map.w + 5; }).start('A');
    const ways = (b: string): number[][] => { const l = legal.targets(t.s, 0, b).squares.map((dir) => legal.area(t.s, 0, b, [{ dir }])); return l; };
    for (const b of [cone.go, line.go]) {
      const l = ways(b), all = new Set<string>();
      expect(l.length).toBe(new Set(l.map((x) => x.join())).size);
      // Every square of the battlefield as a direction: nothing that it covers is missing from the offer.
      for (let q = 0; q < t.s.map.w * t.s.map.h; q++) if (q !== t.u('A').sq) all.add(legal.area(t.s, 0, b, [{ dir: q }]).join());
      expect(new Set(l.map((x) => x.join()))).toEqual(all);
    }
    // A corner with walls all round: nothing can be covered, and the direction can still be chosen.
    const shut = put(['A#', '##'], { A: hero({ rules: [cone.r], ap: 3 }) }).start('A');
    expect(legal.targets(shut.s, 0, cone.go).squares.length).toBeGreaterThan(0);
  });
});

describe('what a zone hides', () => {
  const sees = (t: Table, a: string, b: string): boolean => hasLos(t.s, t.u(a), t.u(b));
  const veil = (v: 'through' | 'opaque' | 'wall', x: One = {}): Table => { const t = put(['A.I...B', '......C'], { A: hero(x), B: foe(), C: foe(), I: foe() }); return run(t, 'A', [{ op: 'zone', at: '$p', shape: { aura: 1 }, veil: v }], { names: { p: pt(t, 3, 0) } }); };
  // powers-1.37, powers-2.12
  it('through: LOS through the area is blocked. Whoever stands at its edge is seen from that side (6177, 6811)', () => {
    const t = veil('through');
    expect([sees(t, 'A', 'B'), sees(t, 'A', 'I'), sees(t, 'I', 'B')]).toEqual([false, true, false]);
  });
  // consumables.26
  it('opaque: no LOS to, from, or through any point, whatever special sight (4215)', () => {
    const t = veil('opaque', { rules: [rule('truesight', { mods: [{ q: 'superDark' }, { q: 'blindsight', v: 12 }] })] });
    expect([sees(t, 'A', 'B'), sees(t, 'A', 'I'), sees(t, 'I', 'B'), sees(t, 'B', 'C')]).toEqual([false, false, false, true]);
    // It is no obstacle for a movement.
    expect(legal.path(t.set((s) => { s.units[0].ap = 3; }).start('A').s, 0, 'walk', t.sq(3, 1), [])).not.toBeNull();
  });
  it('wall: Open Terrain for movement, and Blocking Terrain for LOS and areas (11613)', () => {
    const t = veil('wall');
    expect(sees(t, 'A', 'B')).toBe(false);
    run(t, 'A', [{ op: 'area', at: 'self', shape: { line: [8, 1] }, toward: '$b' }, { op: 'lose', to: 'area', roll: '1' }], { names: { b: t.id('B') } });
    expect(lost(t, 'B')).toBe(0);
    expect(type(t, 3, 0)).toBe(0);
  });
});

describe('fields of light and Darkness', () => {
  const field = (x: Record<string, unknown>): Op => ({ op: 'zone', at: '$p', shape: { aura: 3 }, until: 'roundEnd', name: 'Field', ...x }) as unknown as Op;
  const T = (ops: Op[], r: string[] = []): Table => { const t = put(['A..........B', '...C'], { A: hero({ rules: r }), B: foe(), C: foe() }); return run(t, 'A', ops, { names: { p: pt(t, 11, 0) } }); };
  const cover = (t: Table, who = 'B'): boolean => view(t.s, t.u('A'), t.u(who)).cover;
  it('dark gives Cover inside the field alone, and a field of light takes it away (791, 783)', () => {
    expect([cover(T([])), cover(T([field({ dark: 'normal' })])), cover(T([field({ dark: 'normal' })]), 'C'), cover(T([field({ dark: 'normal' }), field({ light: true })]))]).toEqual([false, true, false, false]);
    const t = T([field({ dark: 'normal' })]).round();
    expect(cover(t)).toBe(false);
  });
  it("dark: 'magical' stops Darkvision too, and with a veil nobody sees through it (793, 8859)", () => {
    const eyes = rule('Night Eyes', { mods: [{ q: 'darkvision', v: 12 }] });
    expect([cover(T([field({ dark: 'normal' })], [eyes])), cover(T([field({ dark: 'magical' })], [eyes]))]).toEqual([false, true]);
    const t = put(['A.....x.....B'], { A: hero(), B: foe() });
    run(t, 'A', [field({ dark: 'magical', veil: 'through' })], { names: { p: pt(t, 6, 0) } });
    expect([hasLos(t.s, t.u('A'), t.u('B')), hasLos(t.round().s, t.u('A'), t.u('B'))]).toEqual([false, true]);
  });
});

describe('places where no magic works', () => {
  // 5813: Powers cannot be cast from within the zone, and ongoing Power effects are suppressed while inside.
  // powers-1.22
  it('quell powers: what a Power has left counts for nothing inside, and again outside; other effects stay (5813)', () => {
    const boon = rule('boon', { name: 'Boon', mods: [{ q: 'speed', v: 2 }] }, 'pow.arcane.voc-zones-boon'), drill = rule('drill', { name: 'Drill', mods: [{ q: 'speed', v: 1 }] });
    const t = put(['.A......', '........'], { A: hero({ rules: [boon, drill] }), B: foe() });
    const speed = (): number => says(t, 'self.spd', 'A') as number, was = speed();
    run(t, 'B', [{ op: 'zone', at: '$p', shape: { burst: 2 }, name: 'Antimagic Zone', quell: 'powers', rule: { mods: [{ q: 'noPower' }] } }], { names: { p: pt(t, 1, 0) } }, 'pow.arcane.voc-zones-antimagic');
    expect(speed()).toBe(was - 2);
    expect(flag(t.s, 'noPower', t.id('A'), {})).toBe(true);
    t.set((s) => { s.units[t.id('A')].sq = t.sq(10, 0); });
    expect(speed()).toBe(was);
    expect(flag(t.s, 'noPower', t.id('A'), {})).toBe(false);
  });
  // consumables.32
  it('quell areas: only the areas of Powers and special items lose the squares they share with it (4552)', () => {
    const t = put(['.A......', '........'], { A: hero(), B: foe() }), boon = rule('boon2', { name: 'Boon', mods: [{ q: 'speed', v: 2 }] }, 'pow.arcane.voc-zones-boon2');
    t.set((s) => { s.units[t.id('A')].rules.push({ r: boon, id: 900, own: t.id('A'), until: { t: 'adventure' } } as never); });
    const was = says(t, 'self.spd', 'A');
    run(t, 'B', [{ op: 'zone', at: '$p', shape: { rect: [5, 1] }, name: 'Fire', hazard: true, rule: { mods: [{ q: 'noHeal' }] } }, { op: 'zone', at: '$p', shape: { rect: [5, 1] }, name: 'Fog', cover: true }], { names: { p: pt(t, 3, 0) } }, 'pow.arcane.voc-zones-fire');
    run(t, 'B', [{ op: 'zone', at: '$p', shape: { rect: [5, 1] }, name: 'Pit', rule: { mods: [{ q: 'noReact' }] } }], { names: { p: pt(t, 3, 0) } });
    expect([flag(t.s, 'noHeal', t.id('A')), flag(t.s, 'noReact', t.id('A')), says(t, "terrain(self, 'cover')", 'A')]).toEqual([true, true, true]);
    run(t, 'B', [{ op: 'zone', at: '$p', shape: { rect: [3, 3] }, name: 'Antimagic Field', quell: 'areas', rule: { mods: [{ q: 'noPower' }] } }], { names: { p: pt(t, 1, 0) } }, 'scr.arcane.voc-zones-antimagic');
    expect(flag(t.s, 'noPower', t.id('A'))).toBe(true);
    expect([flag(t.s, 'noHeal', t.id('A')), flag(t.s, 'noReact', t.id('A')), tag(t, 1, 0, 'dangerous'), tag(t, 3, 0, 'dangerous'), says(t, "terrain(self, 'cover')", 'A')]).toEqual([false, true, false, true, false]);
    expect(says(t, 'self.spd', 'A')).toBe(was);
  });
  // 8944: at the start of its activation it projects a Cone 10" along the straight line to the nearest visible enemy, until the end of the round.
  // monsters.27, monsters.19
  it('seal, laid with area { toward }: no Power by a caster in the cone, at anything in it, or along a sight line that crosses it (8944)', () => {
    if (!C.powers.has(DART)) C.addPower(DART, { id: DART, target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] });
    const eye = rule('eye', { on: [{ at: 'actStart', if: "count('enemies', self, 99, 'los(self, tgt)') > 0", do: [{ op: 'area', at: 'self', shape: { cone: 10 }, toward: 'nearest(enemies(self, 99, los))' }, { op: 'zone', at: 'area', name: 'Antimagic Cone', seal: true }] }] });
    const mage = (): One => hero({ ap: 3, nrg: 5, rec: { powers: [DART] } }, [0, 0, 2, 0]);
    const t = put(['..............B.', '.......G........', '', '', '', '', '.E.....A.Y....X.', '', '', '', '.......C........'], { E: foe({ ap: 3, rules: [eye] }), A: mage(), B: mage(), C: mage(), G: foe(), Y: foe(), X: foe() });
    const why = (a: string, b: string): string | null => { t.set((s) => { s.units[t.id(a)].ap = 3; }).start(a); const x = t.no(`power:${DART}`, b); t.end(); return x; };
    expect([why('A', 'Y'), why('B', 'Y'), why('C', 'G'), why('B', 'X')]).toEqual([null, null, null, null]);
    t.start('E').end();
    const z = t.s.zones[0];
    expect([z.on, z.cells.includes(t.sq(7, 6)), z.cells.includes(t.sq(11, 6)), z.cells.includes(t.sq(12, 6)), z.cells.includes(t.sq(0, 6))]).toEqual([undefined, true, true, false, false]);
    expect([why('A', 'Y'), why('B', 'Y'), why('C', 'G'), why('B', 'X')]).toEqual(['No magic works here.', 'No magic works there.', 'No magic works there.', null]);
    // It does not move with the Monster, and an attack is no Power.
    t.set((s) => { s.units[t.id('E')].sq = t.sq(20, 10); });
    expect(t.s.zones[0].cells).toEqual(z.cells);
  });
});

describe('things that anyone near can use', () => {
  // 5870: a combatant adjacent to either gate may teleport to a legal unoccupied space adjacent to the other gate once per activation. It costs no movement.
  const gates: Op[] = [{ op: 'zone', at: 't0', name: 'Gate', rule: { name: 'Gate', acts: [{ id: 'step', name: 'Step Through', cost: { ap: 0 }, limit: 'act', do: [{ op: 'teleport', who: 'self', d: 99, near: ['there', 'adj'] }] }] } }];
  const open = once(() => act('gate', { cost: { ap: 1 }, target: [{ t: 'square', range: 24, n: 2 }], do: gates }));
  const step = (t: Table): string[] => buttons(t).filter((x) => x.includes('#act.step'));
  // powers-1.35, consumables.33
  it('an act of a zone is offered to whoever stands in or beside it, once in each activation (5870)', () => {
    const t = put(['A.............', '', '.B..C.........', '.M'], { A: hero({ rules: [open().r], ap: 3 }), B: hero({ ap: 3 }), C: hero({ ap: 3 }), M: { m: 'mon.goblin' } });
    t.start('A').act(open().go, { sq: [t.sq(1, 1), t.sq(12, 1)] });
    expect(t.s.zones[0].cells).toEqual([t.sq(1, 1), t.sq(12, 1)]);
    t.end().start('B');
    expect(step(t)).toHaveLength(1);
    t.stop = true;
    t.act(step(t)[0]);
    const to = t.s.ask!.options.map((x) => x.sq!).sort((a, b) => a - b);
    expect(to).toEqual([[11, 0], [12, 0], [13, 0], [11, 1], [13, 1], [11, 2], [12, 2], [13, 2]].map(([x, y]) => t.sq(x, y)));
    t.answer(String(t.sq(13, 2)));
    expect(at(t, 'B')).toEqual([13, 2]);
    expect(step(t)).toEqual([]);
    t.stop = false;
    t.end().start('C');
    // Not beside a gate.
    expect(step(t)).toEqual([]);
  });
});

describe('terrain that changes', () => {
  const change = (t: Table, op: Record<string, unknown>, p?: [number, number]): Table => run(t, 'A', [{ op: 'terrain', ...op } as unknown as Op], p ? { names: { p: pt(t, ...p) } } : {});
  // gear.19
  it('clears Difficult Terrain round a point for good, and no more than that: not what a Power keeps there (4660)', () => {
    const t = put(['A.nnnnn', '..nxnnn'], { A: hero() });
    run(t, 'A', [{ op: 'zone', at: '$p', name: 'Briars', until: 'adventure', terrain: { tags: ['difficult'] } }], { names: { p: pt(t, 4, 0) } }, 'pow.druidic.voc-zones-briars');
    t.set((s) => { s.map.tags[t.sq(3, 1)] |= TAG.difficult; });
    change(t, { at: '$p', shape: { burst: 1 }, clear: ['difficult'], where: "!terrain($sq, 'dangerous')" }, [3, 0]);
    expect([2, 3, 4, 5].map((x) => tag(t, x, 0, 'difficult'))).toEqual([false, false, true, true]);
    expect([tag(t, 3, 1, 'difficult'), tag(t, 3, 1, 'dangerous')]).toEqual([true, true]);
    t.round();
    expect(tag(t, 3, 0, 'difficult')).toBe(false);
    // When the briars are gone, the ground below is clear too.
    run(t, 'A', [{ op: 'endZone', zone: 'Briars' }]);
    expect(tag(t, 4, 0, 'difficult')).toBe(false);
  });
  it('clears all natural Difficult Terrain on the battlefield, and no other (5095)', () => {
    const t = change(put(['A.nndd', 'n....~'], { A: hero() }), { at: 'map', where: "terrain($sq, 'natural')", clear: ['difficult'] });
    expect([tag(t, 2, 0, 'difficult'), tag(t, 0, 1, 'difficult'), tag(t, 4, 0, 'difficult'), tag(t, 5, 1, 'shallow')]).toEqual([false, false, true, true]);
  });
  // 4796: Destroy one terrain piece, door, or wall segment within your melee distance, leaving its area as Difficult Terrain.
  const breaker = once(() => act('breaker', { cost: { ap: 1 }, target: [{ t: 'feature', range: 'melee' }], do: [{ op: 'terrain', at: 't0', whole: true, type: 0, clear: 'all', add: ['difficult'], h: 0 }] }));
  // gear.19, consumables.34
  it("t: 'feature' and whole: a whole piece becomes Difficult Terrain (4796)", () => {
    const t = put(['.Aii...', '..ii...', '......c'], { A: hero({ rules: [breaker().r], ap: 3 }) }).start('A');
    expect(t.no(breaker().go, [6, 2])).not.toBeNull();
    expect(t.no(breaker().go, [1, 1])).not.toBeNull();
    t.act(breaker().go, [2, 0]);
    for (const [x, y] of [[2, 0], [3, 0], [2, 1], [3, 1]]) expect([type(t, x, y), tag(t, x, y, 'difficult')]).toEqual([0, true]);
    expect(terrainAt(t.s, { ...t.u('A'), sq: t.sq(2, 0) }, 'any')).toBe(false);
    expect(type(t, 6, 2)).toBe(1);
  });
  it('of a long wall it takes only the segment beside the user (4796)', () => {
    const t = put(['.A.....', '#######'], { A: hero({ rules: [breaker().r], ap: 3 }) }).start('A').act(breaker().go, [1, 1]);
    expect([0, 1, 2, 3, 4, 6].map((x) => type(t, x, 1))).toEqual([0, 0, 0, 3, 3, 3]);
  });
  // scenarios.28
  it('who stands where terrain becomes solid goes to the nearest legal space (13117, 11322)', () => {
    const t = put(['A....', '..B..', '.....'], { A: hero(), B: hero() });
    t.dice([2, 1]);
    change(t, { at: '$p', shape: { rect: [3, 1] }, type: 3, name: 'Main Exit' }, [2, 1]);
    expect([type(t, 1, 1), type(t, 2, 1), type(t, 3, 1), type(t, 4, 1)]).toEqual([3, 3, 3, 0]);
    const [x, y] = at(t, 'B');
    expect([Math.abs(y - 1), Math.abs(x - 2) <= 1]).toEqual([1, true]);
    expect(at(t, 'A')).toEqual([0, 0]);
  });
  it('who stands on ground that goes away falls (11444)', () => {
    const t = put(['A.33..', '..33..', 'B.....'], { A: hero(), B: hero() }).set((s) => { const b = s.units.at(-1)!; b.sq = 2; b.z = 3; });
    expect(t.u('B').z).toBe(3);
    t.dice([6, 2], [20, 20], [20, 20]);
    change(t, { at: '$p', whole: true, type: 0, h: 0, clear: 'all', add: ['difficult'] }, [3, 1]);
    expect(t.u('B').z).toBe(0);
    expect(t.evs('fall').length + t.evs('fell').length).toBeGreaterThan(0);
  });
  it('until: a change that lasts for a time ends by itself (12221), and `if` can stop it', () => {
    const t = put(['A.....'], { A: hero() });
    change(t, { at: '$p', type: 2, until: 'roundEnd' }, [2, 0]);
    change(t, { at: '$p', type: 2, if: 'round > 9' }, [4, 0]);
    expect([type(t, 2, 0), type(t, 4, 0)]).toEqual([2, 0]);
    t.round();
    expect(type(t, 2, 0)).toBe(0);
  });
  // consumables.34
  it('objects: destroys what fits in the area, and nothing else (4213)', () => {
    const t = put(['A......'], { A: hero() });
    run(t, 'A', [{ op: 'object', how: 'place', kind: 'crate', at: '$p', x: { wood: 1 } }, { op: 'object', how: 'place', kind: 'statue', at: '$q' }, { op: 'object', how: 'place', kind: 'crate', at: '$r', x: { wood: 1 } }] as Op[], { names: { p: pt(t, 2, 0), q: pt(t, 3, 0), r: pt(t, 6, 0) } });
    change(t, { at: '$p', shape: { burst: 1 }, objects: "o('wood')" }, [2, 0]);
    expect(t.s.objs.map((o) => [o.kind, !!o.gone])).toEqual([['crate', true], ['statue', false], ['crate', false]]);
  });
  it('a step onto or beside terrain in a teleport: where (4254)', () => {
    const jump = act('jump', { cost: { ap: 0 }, if: "nearTerrain(self, 'cover', 'adj')", do: [{ op: 'teleport', who: 'self', d: 18, where: "nearTerrain($sq, 'cover', 'adj')" }] });
    const t = put(['.c.........c..', 'A.........', '...B......'], { A: hero({ rules: [jump.r], ap: 3 }), B: hero({ rules: [jump.r], ap: 3 }) }).start('B');
    expect(t.no(jump.go)).not.toBeNull();
    t.end().start('A');
    t.stop = true;
    t.act(jump.go);
    const l = t.s.ask!.options.map((x) => x.sq!);
    expect([l.includes(t.sq(10, 0)), l.includes(t.sq(12, 1)), l.includes(t.sq(9, 0)), l.includes(t.sq(5, 1))]).toEqual([true, true, false, false]);
    // "Adjacent to" a chosen square.
    const u = put(['A...........'], { A: hero() });
    u.stop = true;
    run(u, 'A', [{ op: 'teleport', who: 'self', d: 12, near: ['$gate', 'adj'] }], { names: { gate: pt(u, 6, 0) } });
    expect(u.s.ask!.options.map((x) => x.sq!).sort((a, b) => a - b)).toEqual([[5, 0], [7, 0], [5, 1], [6, 1], [7, 1]].map(([x, y]) => u.sq(x, y)));
  });
});

describe('Weather', () => {
  const wea = (t: Table, r: string): Table => t.set((s) => { s.global.push({ r, id: 800 + s.global.length, own: -1, wx: 1 } as never); });
  // 10.3 with a -1" Speed for the test, and the Shifts of 6823, 6963, and 7048.
  const storm = once(() => rule('storm', { name: 'Test Storm', tags: ['ice'], mods: [{ q: 'speed', v: -1 }, { q: 'sight', v: 6 }], on: [{ at: 'actEnd', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1', type: 'ice' }] }] }, 'wea.voc-zones.storm'));
  const speed = (t: Table, who: string): unknown => says(t, 'self.spd', who);
  // powers-1.34, powers-2.16
  it('a Weather Shift holds the Weather back for a time, and it comes back; a later Shift takes the place of an earlier one (5315, 7048)', () => {
    const t = wea(put(['A.B'], { A: hero(), B: foe() }), storm()), dry = speed(put(['A'], { A: hero() }), 'A') as number;
    expect(speed(t, 'A')).toBe(dry - 1);
    run(t, 'A', [{ op: 'weather', rule: { name: 'Blizzard', mods: [{ q: 'speed', v: -2, if: '!self.flies' }] } }], {}, 'pow.druidic.voc-zones-blizzard');
    expect(speed(t, 'A')).toBe(dry - 2);
    expect(sum(t.s, 'speed', t.id('B'))).toBe(-2);
    run(t, 'A', [{ op: 'weather', rule: { name: 'Blue Skies', mods: [{ q: 'range', v: 2, if: 'atk.ranged && atk.weapon' }] } }], {}, 'pow.druidic.voc-zones-blue');
    expect(speed(t, 'A')).toBe(dry);
    expect(t.s.global.filter((x) => x.wx === 2)).toHaveLength(1);
    t.round();
    expect(speed(t, 'A')).toBe(dry - 1);
    expect(t.s.global.map((x) => x.wx)).toEqual([1]);
  });
  // powers-1.34, powers-2.16
  it('a Critical Cast that extends a Weather Shift keeps it for one round more, and a Shift without one ends with its round (5315, 17892)', () => {
    const dry = speed(put(['A'], { A: hero() }), 'A') as number;
    const after = (names: Record<string, number>): number[] => { const t = wea(put(['A.B'], { A: hero(), B: foe() }), storm()); run(t, 'A', [{ op: 'weather', rule: { name: 'Blue Skies' } }], { names } as never, 'pow.druidic.voc-zones-long'); return [0, 1, 2].map((k) => { if (k) t.round(); return (speed(t, 'A') as number) - dry; }); };
    expect(after({})).toEqual([0, -1, -1]);
    expect(after({ critExtend: 1 })).toEqual([0, 0, -1]);
  });
  it('what the Weather has laid on the ground stays during a Shift, and only a rule of the Weather itself is held back (5315)', () => {
    const plain = rule('scn', { name: 'Scenario Rule', mods: [{ q: 'speed', v: -3 }] }), t = put(['A..'], { A: hero() });
    t.set((s) => { s.global.push({ r: plain, id: 700, own: -1 } as never); });
    run(t, '', [{ op: 'zone', at: 'map', where: "terrain($sq, 'open cover') && !terrain($sq, 'indoors rocky')", until: 'adventure', name: 'Mud', terrain: { tags: ['difficult'] } }], {}, 'wea.greenmark.heavy-rain-and-mud');
    const was = speed(t, 'A');
    run(t, 'A', [{ op: 'weather', rule: { name: 'Blue Skies' } }], {}, 'pow.druidic.voc-zones-blue');
    expect([speed(t, 'A'), tag(t, 5, 5, 'difficult')]).toEqual([was, true]);
  });
  it('an area that the Weather has laid rests during a Shift with its Cover and its rule, and does nothing to whoever has noWeather (5315, 6826, 11945, 11980, 11647; powers-1.34, scenarios.26)', () => {
    const bank: Op = { op: 'zone', at: '$p', shape: { rect: [6, 6] }, until: 'adventure', name: 'Freezing Fog', cover: true, rule: { name: 'Freezing Fog', on: [{ at: 'actEnd', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1', type: 'ice' }] }] } };
    const T = (ent: string): Table => { const t = put(['A.......B', '........C'], { A: hero(), B: foe({ ap: 3 }), C: foe({ ap: 3, rules: [rule('snug tent', { mods: [{ q: 'noWeather' }] })] }) }); return run(t, '', [bank], { names: { p: pt(t, 8, 1) } }, ent); };
    const now = (t: Table): [boolean, number, number] => { const l = [lost(t, 'B'), lost(t, 'C')]; t.start('B').end(); t.start('C').end(); return [view(t.s, t.u('A'), t.u('B')).cover, lost(t, 'B') - l[0], lost(t, 'C') - l[1]]; };
    const blue = (t: Table): Table => run(t, 'A', [{ op: 'weather', rule: { name: 'Blue Skies' } }], {}, 'pow.druidic.voc-zones-blue');
    const t = T('wea.voc-zones.fog');
    expect(now(t)).toEqual([true, 1, 0]);
    expect(now(blue(t))).toEqual([false, 0, 0]);
    expect(now(cloneOf(t))).toEqual([false, 0, 0]);
    expect(now(t.round())).toEqual([true, 1, 0]);
    // Fog that something else has made is not the Weather.
    expect(now(blue(T('sec.voc-zones.fog')))).toEqual([true, 1, 1]);
  });
  // scenarios.4
  it('a field over the whole map leaves out squares by type and by label: Open and Cover Terrain that is not Indoors or Rocky (11944)', () => {
    const t = put(['A.c#in', '......'], { A: hero() }, { feature: { n: { sem: ['rocky'], tags: 0 } } });
    t.set((s) => { s.map = { ...s.map, tags: s.map.tags.slice() }; s.map.tags[t.sq(3, 1)] |= TAG.indoors; s.map.tags[t.sq(5, 0)] = 0; });
    run(t, '', [{ op: 'zone', at: 'map', where: "terrain($sq, 'open cover') && !terrain($sq, 'indoors rocky')", until: 'adventure', name: 'Mud', terrain: { tags: ['difficult'] } }], {}, 'wea.greenmark.heavy-rain-and-mud');
    expect([1, 2, 3, 4, 5].map((x) => [type(t, x, 0), tag(t, x, 0, 'difficult')])).toEqual([[0, true], [1, true], [3, false], [2, false], [0, false]]);
    expect([tag(t, 3, 1, 'difficult'), tag(t, 4, 1, 'difficult')]).toEqual([false, true]);
  });
  // scenarios.26
  it("weather { do: 'end' }: the rules, the areas, and the objects of the Weather go, and nothing else (11427)", () => {
    const t = wea(put(['A..'], { A: hero() }), storm()), dry = speed(put(['A'], { A: hero() }), 'A');
    run(t, '', [{ op: 'zone', at: 'map', until: 'adventure', name: 'Snow', terrain: { tags: ['difficult'] } }], {}, 'wea.voc-zones.storm');
    run(t, 'A', [{ op: 'zone', at: '$p', until: 'adventure', name: 'Trap', rule: { name: 'Trap' } }], { names: { p: pt(t, 3, 3) } });
    run(t, 'A', [{ op: 'weather', do: 'end' }]);
    expect([speed(t, 'A'), tag(t, 5, 5, 'difficult'), t.s.global.length, t.s.zones.map((z) => z.name).join()]).toEqual([dry, false, 0, 'Trap']);
  });
  it('noWeather: nothing of the Weather reaches them, or only the kinds that `v` names (11651, 11776)', () => {
    const tent = rule('tent', { mods: [{ q: 'noWeather' }] }), cloak = rule('cloak', { mods: [{ q: 'noWeather', v: 'sand' }] });
    const t = wea(put(['A.B.C..........D'], { A: hero({ ap: 3 }), B: hero({ ap: 3, rules: [tent] }), C: hero({ ap: 3, rules: [cloak] }), D: foe() }), storm());
    const dry = speed(put(['A'], { A: hero() }), 'A') as number;
    expect(['A', 'B', 'C'].map((x) => speed(t, x))).toEqual([dry - 1, dry, dry - 1]);
    expect(['A', 'B', 'C'].map((x) => view(t.s, t.u(x), t.u('D')).ok)).toEqual([false, true, false]);
    for (const x of ['A', 'B', 'C']) t.start(x).end();
    expect(['A', 'B', 'C'].map((x) => lost(t, x))).toEqual([1, 0, 1]);
  });
  // powers-2.16
  it('a mod of the Weather reaches every damage roll of its type, a hazard included, and no other type (6963)', () => {
    const t = put(['A.B'], { A: hero(), B: foe() });
    run(t, 'A', [{ op: 'weather', rule: { name: 'Downpour', mods: [{ q: 'dmg', v: '1d4', type: 'lightning', if: "atk.hasType('lightning')" }] } }], {}, 'pow.druidic.voc-zones-downpour');
    t.dice([8, 5], [4, 3]);
    run(t, '', [{ op: 'damage', to: '$b', roll: '1d8', type: 'lightning' }], { names: { b: t.id('B') } });
    expect([lost(t, 'B'), t.left]).toEqual([8, 0]);
    t.dice([8, 5]);
    run(t, '', [{ op: 'damage', to: '$b', roll: '1d8', type: 'acid' }], { names: { b: t.id('B') } });
    expect([lost(t, 'B'), t.left]).toEqual([13, 0]);
  });
  // powers-2.19
  it('flies, and nearTerrain that leaves out the ground and what they stand on (7048, 7112)', () => {
    const t = put(['A.c.d..', '...F.B.', '.......', '.......', '..11...', 'C.11..D'], { A: hero(), B: hero(), C: hero(), D: hero(), F: hero({ rules: [rule('wings', { mods: [{ q: 'fly', v: 6 }] })] }) });
    const by = (who: string): unknown => says(t, "nearTerrain(self, 'any', 'adj', 1)", who);
    // B and F stand beside the difficult ground. A and D are 1" and more away from anything.
    expect(['A', 'B', 'D', 'F'].map(by)).toEqual([false, true, false, true]);
    t.set((s) => { const u = s.units[t.id('D')]; u.sq = t.sq(3, 4); u.z = 1; });
    expect([by('D'), says(t, "nearTerrain(self, 'any', 'adj')", 'D')]).toEqual([false, true]);
    expect([says(t, 'self.flies', 'A'), says(t, 'self.flies', 'F')].map(Boolean)).toEqual([false, true]);
  });
  it('dark is the Darkness of this moment', () => {
    const t = put(['A..'], { A: hero() }, { dark: true });
    expect(says(t, 'dark ? 1 : 0', 'A')).toBe(1);
    t.set((s) => { s.scen.lit = 1; });
    expect(says(t, 'dark ? 1 : 0', 'A')).toBe(0);
  });
});

describe('durations', () => {
  // powers-2.23
  it('curActEnd: to the end of the activation in progress, whoever it is, or of the round (6973)', () => {
    const t = put(['A.B'], { A: hero({ ap: 3 }), B: foe({ ap: 3 }) });
    t.start('B');
    run(t, 'A', [{ op: 'grant', to: '$b', rule: { name: 'Rooted', mods: [{ q: 'noMove' }] }, until: 'curActEnd' }], { names: { b: t.id('B') } });
    expect(flag(t.s, 'noMove', t.id('B'))).toBe(true);
    t.end();
    expect(flag(t.s, 'noMove', t.id('B'))).toBe(false);
    run(t, 'A', [{ op: 'grant', to: '$b', rule: { name: 'Rooted', mods: [{ q: 'noMove' }] }, until: 'curActEnd' }], { names: { b: t.id('B') } });
    t.start('A').end();
    expect(flag(t.s, 'noMove', t.id('B'))).toBe(true);
    t.round();
    expect(flag(t.s, 'noMove', t.id('B'))).toBe(false);
  });
  // scenarios.35
  it('roundEnd+2: at the end of the second round after this one (13781)', () => {
    const t = put(['A......'], { A: hero() });
    run(t, 'A', [{ op: 'zone', at: '$p', shape: { rect: [1, 6] }, name: 'Wall of Ice', until: 'roundEnd+2', terrain: { type: 3, h: 3 } }], { names: { p: pt(t, 4, 5) } });
    expect(type(t, 4, 5)).toBe(3);
    t.round();
    expect(type(t, 4, 5)).toBe(3);
    t.round();
    expect(type(t, 4, 5)).toBe(3);
    t.round();
    expect(type(t, 4, 5)).toBe(0);
  });
});

describe('when an effect has resolved, and loud ones', () => {
  const near = once(() => rule('listener', { on: [{ at: 'resolved', who: 'any', within: 6, if: "atk.tag('explosion') || atk.tag('sound')", do: [{ op: 'thp', to: 'own', n: 1 }] }] }));
  const heard = (t: Table): number => t.u('L').thp;
  const boom = once(() => act('boom', { cost: { ap: 1 }, tags: ['explosion'], target: [{ t: 'area', range: 24, shape: { burst: 1 } }], do: [{ op: 'damage', to: 'area', roll: '1', type: 'fire' }] }));
  const quiet = once(() => act('quiet', { cost: { ap: 1 }, target: [{ t: 'area', range: 24, shape: { burst: 1 } }], do: [{ op: 'damage', to: 'area', roll: '1', type: 'fire' }] }));
  // scenarios.29
  it('resolved goes by the squares that were affected, and atk.tag names what the text says that it is (11476, 9.4)', () => {
    const t = put(['L.....................A'], { L: hero({ rules: [near()] }), A: hero({ rules: [boom().r, quiet().r], ap: 9 }) }).start('A');
    t.act(boom().go, { at: [9, 0] });
    expect(heard(t)).toBe(0);
    t.act(quiet().go, { at: [6, 0] });
    expect(heard(t)).toBe(0);
    t.act(boom().go, { at: [7, 0] });
    expect(heard(t)).toBe(1);
  });
  it('a sound is heard from whoever makes it too, wherever it is aimed', () => {
    const horn = act('horn', { cost: { ap: 1 }, tags: ['sound'], target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'lose', to: 't0', roll: '1' }] });
    const t = put(['L....A................B'], { L: hero({ rules: [near()] }), A: hero({ rules: [horn.r], ap: 3 }), B: foe() }).start('A').act(horn.go, 'B');
    expect(heard(t)).toBe(1);
  });
  it('an Aura of a marker hears it: whole (11518). An area in the middle of a program has tags of its own', () => {
    const t = put(['A.......'], { A: hero({ rules: [boom().r, quiet().r], ap: 9 }) });
    run(t, '', [{ op: 'zone', at: '$p', shape: { aura: 6 }, name: 'Guano', until: 'adventure', rule: { on: [{ at: 'resolved', whole: true, if: "atk.tag('explosion')", do: [{ op: 'endZone' }] }] } }], { names: { p: pt(t, 1, 0) } });
    t.start('A');
    t.act(quiet().go, { at: [5, 5] }).act(boom().go, { at: [14, 0] });
    expect(t.s.zones).toHaveLength(1);
    const u = cloneState(t.s);
    t.act(boom().go, { at: [5, 5] });
    expect(t.s.zones).toEqual([]);
    t.s = u;
    const blast = (tags: EffectTag[]): number => { run(t, '', [{ op: 'area', at: '$q', shape: { aura: 2 }, tags }, { op: 'damage', to: 'area', roll: '1', type: 'fire' }], { names: { q: pt(t, 1, 0) } }); return t.s.zones.length; };
    expect([blast([]), blast(['explosion'])]).toEqual([1, 0]);
  });
  it('an Explosion or a loud effect within 6" wakes a Resting group, and nothing else does from afar (7626, scenarios.29)', () => {
    const horn = act('horn3', { cost: { ap: 1 }, tags: ['sound'], target: [{ t: 'area', range: 24, shape: { burst: 1 } }], do: [{ op: 'lose', to: 'area', roll: '1' }] });
    const T = (b: string, x: number): boolean => put([`A${'.'.repeat(26)}M`, ''], { A: hero({ ap: 3, rules: [boom().r, quiet().r, horn.r] }), M: { m: 'mon.goblin', asleep: true } }).start('A').act(b, { at: [x, 0] }).s.groups[0].awake;
    expect([T(boom().go, 20), T(horn.go, 20), T(quiet().go, 20), T(boom().go, 19)]).toEqual([true, false, false, false]); // R-313: a loud effect is measured from its maker.
  });
  it('rangeMult doubles the listed range of what makes a sound (11969)', () => {
    const horn = act('horn2', { cost: { ap: 1 }, tags: ['sound'], target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'lose', to: 't0', roll: '1' }] }), dart = act('dart2', { cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'lose', to: 't0', roll: '1' }] });
    const t = put(['A...........B.C'], { A: hero({ rules: [horn.r, dart.r], ap: 3 }), B: foe(), C: foe() }).start('A');
    expect([t.no(horn.go, 'B'), t.no(dart.go, 'B')].map((x) => x === null)).toEqual([false, false]);
    t.set((s) => { s.global.push({ r: rule('echoes', { mods: [{ q: 'rangeMult', v: 2, if: "atk.tag('sound')" }] }, 'wea.voc-zones.echoes'), id: 801, own: -1, wx: 1 } as never); });
    expect([t.no(horn.go, 'B'), t.no(dart.go, 'B'), t.no(horn.go, 'C')].map((x) => x === null)).toEqual([true, false, false]);
  });
});

describe('overhead', () => {
  // 8662 to 8669
  const roof = once(() => rule('roof', { mods: [{ q: 'noSpace' }, { q: 'noAttack', if: '!below(self, tgt)' }] }));
  const at2 = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { s.units[t.id(who)].sq = t.sq(x, y); });
  // monsters.28
  it('noSpace: nobody is in the way of it or by it, and below(a, b) is a shared square (8669)', () => {
    const t = put(['A.V..B', '######'], { A: hero({ ap: 3 }), V: foe({ m: 'mon.goblin', plain: undefined, rules: [roof()] }), B: foe() }).start('A');
    expect(occ(t.s).who[t.sq(2, 0)]).toBe(-1);
    expect(view(t.s, t.u('A'), t.u('B')).cover).toBe(false);
    t.dice().move(2, 0);
    expect(at(t, 'A')).toEqual(at(t, 'V'));
    expect([says(t, 'below(tgt, self) ? 1 : 0', 'A', { tgt: t.id('V') }), says(t, 'below(tgt, self) ? 1 : 0', 'A', { tgt: t.id('B') })]).toEqual([1, 0]);
  });
  it('noAttack with `tgt`: only somebody directly below is a target (8665)', () => {
    const t = put(['.AV...'], { A: hero(), V: foe({ rules: [roof()], rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, plain: [3, 0, 0, 0] }) });
    const drop = (): string | null => { t.set((s) => { s.units[t.id('V')].ap = 2; }).start('V'); const no = t.no('attack:0', 'A'), l = buttons(t).includes('attack:0'); t.end(); expect(l).toBe(no === null); return no; };
    expect(drop()).toBe('A rule prevents that attack.');
    at2(t, 'A', 2, 0);
    expect(drop()).toBeNull();
  });
});

describe('the rest of it', () => {
  it("weather { do: 'roll' } rolls once on the table of this Climate, and the new result applies (11427)", () => {
    const mud = 'wea.greenmark.heavy-rain-and-mud', t = put(['A..'], { A: hero() }).set((s) => { s.map = { ...s.map, climate: 'greenmark' }; s.scen.wea = 'wea.greenmark.dappled-sunlight'; });
    t.dice([6, 2, 'Weather']);
    run(t, 'A', [{ op: 'weather', do: 'roll' }]);
    expect([t.s.scen.wea, t.left]).toEqual([mud, 0]);
  });
  // scenarios.40
  it('acts of a stretch of water, for those who swim in it (14685)', () => {
    const t = put(['A==B.'], { A: hero({ ap: 3 }), B: hero({ ap: 3 }) });
    run(t, '', [{ op: 'zone', at: 'map', where: "terrain($sq, 'deep')", name: 'Sinkhole Pool', until: 'adventure', rule: { acts: [{ id: 'chest', name: 'Retrieve a Hoard Chest', cost: { ap: 3 }, if: "terrain(self, 'deep')", do: [{ op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 1 }] }] }] } }]);
    t.set((s) => { const u = s.units[t.id('A')]; u.sq = t.sq(1, 0); u.z = G2(s).elev[u.sq]; });
    t.start('A');
    const b = buttons(t).find((x) => x.includes('#act.chest'))!;
    // Deep Water gives Disadvantage on the Check.
    t.dice([20, 19], [20, 18]).act(b);
    expect(t.u('A').thp).toBe(1);
    t.end().start('B');
    expect(buttons(t).some((x) => x.includes('#act.chest'))).toBe(false);
  });
  it('once on a trigger of a zone counts for each combatant: the first time each enemy passes through (6177)', () => {
    const t = put(['A....', '..B..', '.....'], { A: hero(), B: foe({ ap: 9, hp: 20 }) });
    run(t, 'A', [{ op: 'zone', at: '$p', shape: { rect: [5, 1] }, name: 'Luminous Wall', veil: 'through', rule: { on: [{ at: 'enters', who: 'enemy', once: 'round', do: [{ op: 'damage', to: 'self', roll: '1d6', type: 'holy' }] }] } }], { names: { p: pt(t, 2, 2) } });
    t.start('B').dice([6, 4]).move(2, 3).move(2, 1);
    expect([lost(t, 'B'), t.left]).toEqual([4, 0]);
  });
  it('a zone without a rule is a zone like any other: it lasts, shows, and ends', () => {
    const t = put(['A....'], { A: hero({ ap: 3 }) });
    run(t, 'A', [{ op: 'zone', at: '$p', shape: { aura: 2 }, name: 'Lantern', light: true }], { names: { p: pt(t, 2, 0) } });
    t.start('A').move(2, 0);
    expect(t.s.zones).toHaveLength(1);
    t.end().round();
    expect(t.s.zones).toEqual([]);
  });
  it('misspelt words are refused when the content is loaded', () => {
    const bad = (...ops: unknown[]): string => { const id = `${ID}bad${n++}`; try { C.addProg(id, id, ops as Op[]); return ''; } catch (e) { return String((e as Error).message); } };
    const box = { shape: { rect: [2, 2] } };
    expect(bad({ op: 'zone', at: 't0', ...box, veil: 'opaq' })).toMatch(/veil/);
    expect(bad({ op: 'zone', at: 't0', ...box, quell: 'magic' })).toMatch(/quell/);
    expect(bad({ op: 'zone', at: 't0', ...box, terrain: { tags: ['dificult'] } })).toMatch(/dificult/);
    expect(bad({ op: 'zone', at: 't0', ...box, opaque: true })).toMatch(/opaque/);
    expect(bad({ op: 'zone', at: 't0', ...box, until: 'roundEnd+x' })).toMatch(/roundEnd\+x/);
    expect(bad({ op: 'zone', at: 'self', shape: { aura: 2 }, terrain: { tags: ['difficult'] } })).toMatch(/still/);
    expect(bad({ op: 'zone', at: 'self', shape: { cone: 4 } })).toMatch(/direction/);
    expect(bad({ op: 'area', at: 'self', shape: { cone: 4 } })).toMatch(/cone/);
    expect(bad({ op: 'area', at: 'nowhere', ...box })).not.toBe('');
    expect(bad({ op: 'area', at: 'self', ...box, tags: ['bang'] })).toMatch(/bang/);
    expect(bad({ op: 'pickArea', title: 'x', from: { t: 'unit', range: 3 } })).toMatch(/area/);
    expect(bad({ op: 'pickArea', title: 'x', from: { t: 'area', range: 3, shape: { aura: 3 } } })).toMatch(/burst/);
    expect(bad({ op: 'terrain', at: 't0', kind: 3 })).toMatch(/kind/);
    expect(bad({ op: 'terrain', at: 't0' })).toMatch(/terrain/);
    expect(bad({ op: 'weather' })).toMatch(/weather/);
    expect(bad({ op: 'weather', do: 'stop' })).toMatch(/stop/);
    expect(bad({ op: 'endZone', which: 'mine' })).toMatch(/which/);
    expect(() => rule('bad-shelter', { mods: [{ q: 'noWeather', v: 'snow' }] })).toThrow(/snow/);
    expect(() => rule('bad-tag', { tags: ['loud' as never] })).toThrow(/loud/);
    expect(() => rule('bad-space', { mods: [{ q: 'noSpace', if: 'self.prone' }] })).toThrow(/noSpace/);
    expect(bad({ op: 'zone', at: 't0', ...box, veil: 'opaque', quell: 'areas', until: 'roundEnd+2' }, { op: 'endZone', zone: 'mine' })).toBe('');
  });
});
