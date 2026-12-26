// The weather of the Pale City, the Sun-Drowned, and the Mire (11976-12007). Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { ready } from './kit.ts';
import { C, table, type Table } from '../kit.ts';
import { DEF, SCN } from '../../src/scenarios/registry.ts';
import { play } from '../../tools/play.ts';
import { sightMax } from '../../src/engine/space.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { Op, State } from '../../src/engine/types.ts';

const P = 'wea.pale-city.', S = 'wea.sun-drowned.', M = 'wea.mire.';
const ALL = [...['whiteout-blizzard', 'driving-snow-and-sleet', 'freezing-fog-bank', 'biting-wind-chill', 'rime-ice-accumulation', 'clear-polar-sky'].map((x) => P + x),
  ...['howling-sandstorm', 'unbearable-sun-and-heat', 'sudden-sand-gusts', 'shimmering-heat-mirage', 'sweltering-stillness', 'clear-and-blazing-hot'].map((x) => S + x),
  ...['torrential-miasma-rain', 'dense-choking-fog-bank', 'plague-of-biting-insects', 'unnatural-swamp-bloom', 'oppressive-humidity-and-stillness', 'still-fen-air'].map((x) => M + x)];
let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { db = await ready('weather-2'); });

type Who = Record<string, unknown>;
function sky(id: string, rows: string[], who: Who, x: object = {}): Table {
  const t = table({ rows, who: who as never, ...x } as never);
  t.set((s) => { for (const r of SCN.weathers.get(id)!.rules ?? []) s.global.push({ r, id: 900 + s.global.length, own: -1, wx: 1 }); });
  return t.run((g) => g.fire('battleStart', { u: -1 }));
}
const hero = (x: object = {}): object => ({ plain: [0, 0, 0, 0], ...x });
const pair = (x: object = {}, y: object = {}): Who => ({ A: hero(x), B: hero({ side: 1, ...y }) });
const bow = { rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } };
const difficult = (t: Table, x: number, y: number): boolean => t.s.patches.some((p) => p.cells.includes(t.sq(x, y)) && !!p.addTags);
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const dis_ = (t: Table): string[] => (t.evs('damage.roll' as never)[0] as never as { dis: string[] }).dis;
/** Which squares of a row or column lie in a zone with this name. */
const covered = (t: Table, name: string, pick: (q: number, w: number) => number): number[] => {
  const z = t.s.zones.find((x) => x.name === name)!, p = t.s.patches.find((x) => x.zone === z.id);
  const cells: number[] = (p?.cells ?? (z as unknown as { cells: number[] }).cells) as number[];
  return [...new Set(cells.map((q) => pick(q, t.s.map.w)))].sort((a, b) => a - b);
};
const run = (t: Table, by: string, ops: Op[], names: Record<string, unknown> = {}): Table => { const k = `fx.w2.t${n++}`, u = t.id(by); C.addProg(`${k}#do`, k, ops); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: k, names: names as never }), ps: [{ p: `${k}#do`, i: 0 }] })); };
let n = 0;
const round = (t: Table, to: number): Table => { while (t.s.round < to) t.round(); return t; };

describe('the Pale City', () => {
  const white = P + 'whiteout-blizzard';
  it('wea.pale-city.whiteout-blizzard (11978): LOS 6", drifts, and 1 ice damage at the end of an activation outside Cover', () => {
    const t = sky(white, ['A.c....B'], pair());
    expect([sightMax(t.s, t.u('A')), difficult(t, 1, 0), difficult(t, 2, 0)]).toEqual([12, true, true]);
    t.start('A').end();
    expect(t.u('A').hp).toBe(19);
    t.set((s) => { s.units[t.id('B')].sq = t.sq(2, 0); }).start('B').end();
    expect(t.u('B').hp).toBe(20);
  });
  it('wea.pale-city.whiteout-blizzard (11978): Arctic Gear turns the cold away', () => {
    const t = sky(white, ['A.....B'], pair({ rec: { items: [{ e: 'gear.arctic-gear', q: 1, slot: 'worn' }] } }));
    t.start('A').end();
    expect(t.u('A').hp).toBe(20);
  });
  it('wea.pale-city.driving-snow-and-sleet (11979): LOS 8", drifts, and Disadvantage for a ranged weapon at any distance', () => {
    const t = sky(P + 'driving-snow-and-sleet', ['A..B'], pair(bow));
    expect([sightMax(t.s, t.u('A')), difficult(t, 1, 0)]).toEqual([16, true]);
    t.start('A').act('attack:0', 'B');
    expect(dis_(t)).toEqual(['Driving Snow and Sleet']);
  });
  const fog = P + 'freezing-fog-bank';
  it('wea.pale-city.freezing-fog-bank (11980): from Round 2, a bank 6" wide through the centre, North-South on 1', () => {
    const t = sky(fog, ['A......B'], pair());
    expect(t.s.zones).toHaveLength(0);
    t.dice([2, 1]).round();
    expect(covered(t, 'Freezing Fog', (q, w) => q % w)).toEqual([9, 10, 11, 12, 13, 14]);
    expect(covered(t, 'Freezing Fog', (q, w) => Math.floor(q / w))).toHaveLength(12);
    t.dice().round();
    expect(t.s.zones).toHaveLength(1);
  });
  it('wea.pale-city.freezing-fog-bank (11980): East-West on 2, and 1 ice damage only to who ends their activation inside', () => {
    const t = sky(fog, ['A......B'], pair());
    t.dice([2, 2]).round();
    expect(covered(t, 'Freezing Fog', (q, w) => Math.floor(q / w))).toEqual([3, 4, 5, 6, 7, 8]);
    t.start('A').end();
    expect(t.u('A').hp).toBe(20);
    t.set((s) => { s.units[t.id('A')].sq = t.sq(5, 4); }).start('A').end();
    expect(t.u('A').hp).toBe(19);
  });
  const chill = P + 'biting-wind-chill';
  const ice: Op = { op: 'terrain', at: 'map', add: ['natural', 'slippery'] };
  it('wea.pale-city.biting-wind-chill (11981): all combatants are 1" slower', () => {
    const t = sky(chill, ['A......B'], pair()), dry = table({ rows: ['A......B'], who: pair() as never });
    for (const x of [t, dry]) x.start('A');
    expect([dry.no('move', [5, 0] as never), t.no('move', [5, 0] as never) === null]).toEqual([null, false]);
  });
  /** B pushes A 1" and knocks them Prone with one ability, so that one Source does both. */
  const shove = (): object => {
    if (!C.acts.has('fx.w2.shove#act.shove')) C.addRule('fx.w2.shove', 'fx.w2.shove', { name: 'Shove', acts: [{ id: 'shove', name: 'Shove', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'push', to: 'tgt', d: 1 }, { op: 'cond', to: 'tgt', c: 'prone' }] }] });
    return hero({ side: 1, rules: ['fx.w2.shove'] });
  };
  it('wea.pale-city.biting-wind-chill (11981): Prone by a Push on ice slides 1" farther the same way, and not off ice', () => {
    // On ice: 1" of the Push, 1" of the wind (11981), and 2" of Slippery Terrain (915).
    for (const [icy, x] of [[true, 5], [false, 2]] as const) {
      const t = sky(chill, ['BA......'], { A: hero(), B: shove() });
      if (icy) run(t, 'B', [ice]);
      t.say('East').start('B').act('ability:fx.w2.shove#act.shove', 'A');
      expect([t.u('A').sq, has(t, 'A', 'prone')]).toEqual([x, true]);
    }
  });
  it('wea.pale-city.biting-wind-chill (11981): a fall onto ice slides away from where it began, or at random from straight above', () => {
    const t = sky(chill, ['BA......'], { A: hero({ hp: 60 }), B: shove() });
    run(t, 'B', [ice, { op: 'terrain', at: '$x', h: 8 } as never], { x: t.id('A') });
    t.say('East').start('B').act('ability:fx.w2.shove#act.shove', 'A');
    expect([t.u('A').sq, has(t, 'A', 'prone')]).toEqual([5, true]);
    const u = sky(chill, ['A......B'], pair({ hp: 60 }));
    run(u, 'B', [ice]);
    u.set((s) => { s.units[u.id('A')].sq = u.sq(3, 3); s.units[u.id('A')].z = 8; });
    // East for the wind's 1", and East again for the 2" of Slippery Terrain, which no combatant controls (915).
    u.dice([8, 3], [8, 3]).run((g) => g.push('fall', { u: u.id('A'), sq: u.sq(3, 3), z: 8, by: -1 }));
    expect([u.u('A').sq, u.left]).toEqual([u.sq(6, 3), 0]);
  });
  it('wea.pale-city.rime-ice-accumulation (11982): a Hero knocked Prone is Slowed too, a Monster is not', () => {
    const t = sky(P + 'rime-ice-accumulation', ['A..W...B'], { A: hero(), B: hero({ side: 1 }), W: { m: 'mon.dire-wolf' } });
    t.run((g) => { addCond(g, t.u('A'), 'prone', {}); addCond(g, t.u('W'), 'prone', {}); });
    expect([has(t, 'A', 'slowed'), has(t, 'W', 'slowed')]).toEqual([true, false]);
  });
  it('wea.pale-city.clear-polar-sky (11983): no effect', () => { expect(SCN.weathers.get(P + 'clear-polar-sky')!.rules).toEqual([]); });
});

describe('the Sun-Drowned', () => {
  it('wea.sun-drowned.howling-sandstorm (11989): LOS 6", drifts, and 1 piercing damage that AV does not stop', () => {
    const t = sky(S + 'howling-sandstorm', ['A.c....B'], pair({ av: 3 }));
    expect([sightMax(t.s, t.u('A')), difficult(t, 1, 0), difficult(t, 2, 0)]).toEqual([12, true, true]);
    t.start('A').end();
    expect(t.u('A').hp).toBe(19);
    t.set((s) => { s.units[t.id('B')].sq = t.sq(2, 0); }).start('B').end();
    expect(t.u('B').hp).toBe(20);
  });
  const heat = S + 'unbearable-sun-and-heat';
  it('wea.sun-drowned.unbearable-sun-and-heat (11990): 1 AP less in the first activation of each Hero, and never again', () => {
    const t = sky(heat, ['A......B'], pair());
    t.start('A');
    expect(t.u('A').ap).toBe(2);
    t.end().start('B');
    expect(t.u('B').ap).toBe(2);
    t.end().round().start('A');
    expect(t.u('A').ap).toBe(3);
  });
  it('wea.sun-drowned.unbearable-sun-and-heat (11990): the first attack of a Monster has Disadvantage in its first activation', () => {
    const t = sky(heat, ['W..A'], { W: { m: 'mon.dire-wolf' }, A: hero({ hp: 60 }) });
    t.start('W');
    expect(t.evs('damage.roll' as never).map((e) => (e as never as { dis: string[] }).dis.includes('Heat-Stricken'))[0]).toBe(true);
    const k = t.evs('damage.roll' as never).length;
    t.end().round().start('W');
    expect(t.evs('damage.roll' as never).slice(k).some((e) => (e as never as { dis: string[] }).dis.includes('Heat-Stricken'))).toBe(false);
  });
  it('wea.sun-drowned.unbearable-sun-and-heat (11990): no AI Step in the first activation of a Monster', () => {
    const who = (): Who => ({ G: { m: 'mon.gorebeak-bear' }, A: hero({ hp: 60 }) });
    const steps = (t: Table): number => (t.start('G').evs('ai' as never) as never as { k?: string; step?: string }[]).filter((e) => JSON.stringify(e).includes('charging-gore')).length;
    const wet = sky(heat, ['G........A'], who()), dry = table({ rows: ['G........A'], who: who() as never });
    expect([steps(wet), steps(dry) > 0]).toEqual([0, true]);
  });
  it('wea.sun-drowned.unbearable-sun-and-heat (11990): in later rounds 2 AP of Move cost 1 HP, unless a Waterskin is declared', () => {
    const t = sky(heat, ['A..............B'], pair());
    t.start('A').move(3, 0).move(6, 0).end();
    expect(t.u('A').hp).toBe(20);
    t.round().start('A').move(3, 0).move(1, 0).end();
    expect(t.u('A').hp).toBe(19);
    const u = sky(heat, ['A..............B'], pair({ rec: { items: [{ e: 'gear.waterskin', q: 1 }] } }));
    u.round().say('Declare a Waterskin', 'yes').start('A').move(3, 0).move(6, 0).end();
    expect([u.u('A').hp, u.u('A').items.reduce((a, i) => a + (i.e === 'gear.waterskin' ? i.q : 0), 0)]).toEqual([20, 0]);
  });
  const gusts = S + 'sudden-sand-gusts';
  it('wea.sun-drowned.sudden-sand-gusts (11991): not in Round 1, and on 3-6 nothing', () => {
    const t = sky(gusts, ['A'], { A: hero() });
    t.dice().run((g) => g.fire('roundStart', { u: -1 }));
    t.set((s) => { s.round = 2; });
    t.dice([6, 3]).run((g) => g.fire('roundStart', { u: -1 }));
    expect([t.u('A').sq, t.left]).toEqual([0, 0]);
  });
  it('wea.sun-drowned.sudden-sand-gusts (11991): the line 6" wide across the rolled direction slides 1d3" and Blinds on a failed STR Check', () => {
    // East: the line runs North-South, columns 9 to 14 of 24. A is in it, B is one column beyond.
    const t = sky(gusts, ['.........A.....B'], { A: hero(), B: hero({ side: 1 }) });
    t.set((s) => { s.round = 2; });
    const [a, b] = [t.u('A').sq, t.u('B').sq];
    t.dice([6, 2], [8, 3], [3, 2], [20, 2]).run((g) => g.fire('roundStart', { u: -1 }));
    expect([t.u('A').sq, t.u('B').sq, has(t, 'A', 'blinded'), has(t, 'B', 'blinded'), t.left]).toEqual([a + 2, b, true, false, 0]);
  });
  it('wea.sun-drowned.shimmering-heat-mirage (11992): Cover for a target more than 10" away', () => {
    for (const [rows, dis] of [['A..........B', true], ['A.........B', false]] as const) {
      const t = sky(S + 'shimmering-heat-mirage', [rows], pair(bow));
      t.start('A').act('attack:0', 'B');
      // 11992: "treat the target as having Cover". So the Disadvantage is that of Cover.
      expect(dis_(t)).toEqual(dis ? ['Cover'] : []);
    }
  });
  it('wea.sun-drowned.shimmering-heat-mirage (11992): an aim that ignores Cover is not troubled', () => {
    if (!C.rules.has('fx.w2.eagle')) C.addRule('fx.w2.eagle', 'fx.w2.eagle', { name: 'Eagle', mods: [{ q: 'ignoreCover' }] });
    const t = sky(S + 'shimmering-heat-mirage', ['A..........B'], pair({ ...bow, rules: ['fx.w2.eagle'] }));
    t.start('A').act('attack:0', 'B');
    expect(dis_(t)).toEqual([]);
  });
  it('wea.sun-drowned.sweltering-stillness (11993): -1" Speed, and Disadvantage on STR Checks alone', () => {
    const t = sky(S + 'sweltering-stillness', ['A......B'], pair()), dry = table({ rows: ['A......B'], who: pair() as never });
    for (const x of [t, dry]) x.start('A');
    expect([dry.no('move', [5, 0] as never), t.no('move', [5, 0] as never) === null]).toEqual([null, false]);
    t.dice([20, 9], [20, 8], [20, 7]);
    run(t, 'A', [{ op: 'check', who: 'self', ab: 'STR' }, { op: 'check', who: 'self', ab: 'DEX' }]);
    expect([t.evs('check' as never).map((e) => (e as never as { dis: string[] }).dis.length), t.left]).toEqual([[1, 0], 0]);
  });
  it('wea.sun-drowned.clear-and-blazing-hot (11994): no effect', () => { expect(SCN.weathers.get(S + 'clear-and-blazing-hot')!.rules).toEqual([]); });
});

describe('the Mire', () => {
  it('wea.mire.torrential-miasma-rain (12000): LOS 6", mud, and a failed STR Check in the open poisons with d4', () => {
    const t = sky(M + 'torrential-miasma-rain', ['A.c....B'], pair());
    expect([sightMax(t.s, t.u('A')), difficult(t, 1, 0), difficult(t, 2, 0)]).toEqual([12, true, true]);
    t.dice([20, 2]).start('A').end();
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')?.d).toBe(4);
    t.set((s) => { s.units[t.id('B')].sq = t.sq(2, 0); }).dice().start('B').end();
    expect(has(t, 'B', 'poisoned')).toBe(false);
  });
  it('wea.mire.dense-choking-fog-bank (12001): a bank 8" wide through the centre from the start', () => {
    const ns = sky(M + 'dense-choking-fog-bank', ['A'], { A: hero() }, {});
    expect(ns.s.zones).toHaveLength(1);
    const axes = [covered(ns, 'Dense Fog', (q, w) => q % w).length, covered(ns, 'Dense Fog', (q, w) => Math.floor(q / w)).length];
    // 8" across one way, and the whole board of 24 by 12 the other.
    expect([[8, 12], [24, 8]]).toContainEqual(axes);
    expect(ns.s.zones[0].cover).toBeTruthy();
  });
  const bugs = M + 'plague-of-biting-insects';
  it('wea.mire.plague-of-biting-insects (12002): a Hero swats for 1 AP, or loses 1 HP', () => {
    const t = sky(bugs, ['A......B'], pair());
    t.say('Spend 1 AP').start('A');
    expect([t.u('A').ap, t.u('A').hp]).toEqual([2, 20]);
    t.end().start('B');
    expect([t.u('B').ap, t.u('B').hp]).toEqual([3, 19]);
  });
  it('wea.mire.plague-of-biting-insects (12002): Chest armour of AD d10 spares, d8 does not, and Monsters are left alone', () => {
    const chest = (e: string): object => ({ rec: { items: [{ e, q: 1, slot: 'chest' }] } });
    for (const [e, hp] of [['arm.full-plate', 20], ['arm.leather-coat', 19]] as const) {
      const t = sky(bugs, ['A......B'], pair(chest(e)));
      t.start('A');
      expect(t.u('A').hp, e).toBe(hp);
    }
    const t = sky(bugs, ['W......A'], { W: { m: 'mon.dire-wolf', asleep: true }, A: hero() }), hp = t.u('W').hp;
    t.start('W');
    expect(t.u('W').hp).toBe(hp);
  });
  const bloom = M + 'unnatural-swamp-bloom';
  it('wea.mire.unnatural-swamp-bloom (12003): at the start of Round 3 and Round 5, 1 AP on a failure, Stunned on a natural 1', () => {
    const t = sky(bloom, ['A......B'], pair());
    t.dice().round();
    t.dice([20, 2], [20, 19]).round();
    expect([t.u('A').ap, t.u('B').ap, t.left]).toEqual([2, 3, 0]);
    t.dice().round();
    expect(t.u('A').ap).toBe(3);
    t.dice([20, 1], [20, 19]).round();
    expect([has(t, 'A', 'stunned'), t.left]).toEqual([true, 0]);
  });
  const wet = M + 'oppressive-humidity-and-stillness';
  it('wea.mire.oppressive-humidity-and-stillness (12004): the first step into Difficult Terrain each round calls for a STR Check, the second does not', () => {
    const t = sky(wet, ['A.d.d..B'], pair());
    t.dice([20, 2]).start('A').move(2, 0);
    expect([has(t, 'A', 'slowed'), t.left]).toEqual([true, 0]);
    t.end();
    expect(has(t, 'A', 'slowed')).toBe(false);
    t.round().dice([20, 19]).start('A').move(3, 0).move(4, 0);
    expect([has(t, 'A', 'slowed'), t.left]).toEqual([false, 0]);
  });
  it('wea.mire.oppressive-humidity-and-stillness (12004): a move within Difficult Terrain is no entering', () => {
    const t = sky(wet, ['Add....B'], pair());
    t.set((s) => { s.units[t.id('A')].sq = t.sq(1, 0); });
    t.dice().start('A').move(2, 0);
    expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('wea.mire.still-fen-air (12005): no effect', () => { expect(SCN.weathers.get(M + 'still-fen-air')!.rules).toEqual([]); });
});

describe('the clauses between', () => {
  it('wea.pale-city.freezing-fog-bank (11980): Arctic Gear turns away the cold of the bank', () => {
    const t = sky(P + 'freezing-fog-bank', ['A......B'], pair({ rec: { items: [{ e: 'gear.arctic-gear', q: 1, slot: 'worn' }] } }));
    t.dice([2, 2]).round();
    t.set((s) => { s.units[t.id('A')].sq = t.sq(5, 4); }).start('A').end();
    expect(t.u('A').hp).toBe(20);
  });
  it('wea.pale-city.rime-ice-accumulation (11982): a STR Check to Climb has Disadvantage, another STR Check does not', () => {
    const t = sky(P + 'rime-ice-accumulation', ['A......B'], pair());
    t.dice([20, 19], [20, 18], [20, 17]);
    for (const kind of ['climb', 'check']) t.run((g) => g.push('check', { u: t.id('A'), ab: 'STR', kind, why: kind, ent: 'act.climb' } as never));
    expect([t.evs('check' as never).map((e) => (e as never as { dis: string[] }).dis), t.left]).toEqual([[['Rime Ice Accumulation'], []], 0]);
  });
  it('wea.sun-drowned.unbearable-sun-and-heat (11990): a Waterskin used before does not save the first AP', () => {
    const t = sky(S + 'unbearable-sun-and-heat', ['A......B'], pair({ rules: [] }));
    if (!C.rules.has('fx.w2.skin')) C.addRule('fx.w2.skin', 'fx.w2.skin', { name: 'Waterskin', mods: [{ q: 'noWeather', v: 'thirst' }] });
    t.set((s) => { s.units[t.id('A')].rules.push({ r: 'fx.w2.skin', id: 950 } as never); });
    t.start('A');
    expect(t.u('A').ap).toBe(2);
    t.end().round().start('A').move(3, 0).move(6, 0).end();
    expect(t.u('A').hp).toBe(20);
  });
  it('wea.sun-drowned.sudden-sand-gusts (11991): a diagonal direction turns the line, here from North-West to South-East', () => {
    const t = sky(S + 'sudden-sand-gusts', ['.....A.......B'], { A: hero(), B: hero({ side: 1 }) });
    t.set((s) => { s.round = 2; });
    const [a, b] = [t.u('A').sq, t.u('B').sq];
    t.dice([6, 1], [8, 4], [3, 3], [20, 19]).run((g) => g.fire('roundStart', { u: -1 }));
    // South-East is direction 4: the line runs from South-West to North-East, across the centre (12, 6).
    // B at (13, 0) is in the line and A at (5, 0) is not. 3" along the diagonal is two squares.
    expect([t.u('B').sq, t.u('A').sq, t.left]).toEqual([b + 2 * 25, a, 0]);
  });
  it('wea.mire.plague-of-biting-insects (12002): without an AP there is no swatting', () => {
    const t = sky(M + 'plague-of-biting-insects', ['A......B'], pair({ ap: 0 }));
    t.say('Spend 1 AP').start('A');
    expect(t.u('A').hp).toBe(19);
  });
  it('wea.mire.oppressive-humidity-and-stillness (12004): a Push into Difficult Terrain is entering too', () => {
    const t = sky(M + 'oppressive-humidity-and-stillness', ['BA.d....'], pair());
    t.dice([20, 2]);
    run(t, 'B', [{ op: 'push', to: '$x', d: 3 }] as never, { x: t.id('A') });
    expect([has(t, 'A', 'slowed'), t.left]).toEqual([true, 0]);
  });
});

describe('random games', () => {
  for (const id of ALL) it(`${id}: random games come to an end`, () => {
    for (const [mode, size] of [['pve', 1], ['pvpve', 2], ['pve', 3], ['pvpve', 4]] as const) {
      const r = play(db, { seed: 11 + size, scenario: 'scn.greenmark-1', mode, size, variants: ['auto-setup', 'sec:none', `wea:${id}`] }, { every: 10 });
      expect(r.bad, `${mode} ${size}`).toBeUndefined();
      expect(r.rounds).toBeLessThanOrEqual(DEF.of({ opts: { scenario: 'scn.greenmark-1' } } as State)!.rounds);
    }
  }, 240000);
});
