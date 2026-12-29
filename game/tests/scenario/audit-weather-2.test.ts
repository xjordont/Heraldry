// The audit of weather-2 (11976-12007). Every expected value is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { ready } from './kit.ts';
import { C, legal, table, type Table } from '../kit.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { sightMax } from '../../src/engine/space.ts';
import { addCond } from '../../src/engine/unit.ts';
import { sum } from '../../src/engine/query.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { Op } from '../../src/engine/types.ts';

const P = 'wea.pale-city.', S = 'wea.sun-drowned.', M = 'wea.mire.';
beforeAll(async () => { await ready('weather-2'); });

type Who = Record<string, unknown>;
function sky(id: string, rows: string[], who: Who, x: object = {}): Table {
  const t = table({ rows, who: who as never, ...x } as never);
  t.set((s) => { for (const r of SCN.weathers.get(id)!.rules ?? []) s.global.push({ r, id: 900 + s.global.length, own: -1, wx: 1 }); });
  return t.run((g) => g.fire('battleStart', { u: -1 }));
}
const hero = (x: object = {}): object => ({ plain: [0, 0, 0, 0], ...x });
const pair = (x: object = {}, y: object = {}): Who => ({ A: hero(x), B: hero({ side: 1, ...y }) });
const worn = (e: string, slot: string): object => ({ rec: { items: [{ e, q: 1, slot }] } });
const bow = worn('wpn.longbow', 'both');
const DART = 'pow.arcane.arcane-dart';   // Range 12", 1d4 arcane (5470)
const mage = { plain: [0, 0, 2, 0], nrg: 9, rec: { cls: 'cls.wizard', powers: [DART] } };
const wolf = (x: object = {}): object => ({ m: 'mon.dire-wolf', asleep: true, ...x });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const rolls = (t: Table): string[][] => t.evs('damage.roll' as never).map((e) => (e as never as { dis: string[] }).dis);
let n = 0;
const run = (t: Table, by: string, ops: Op[], names: Record<string, unknown> = {}): Table => { const k = `fx.aw2.t${n++}`, u = t.id(by); C.addProg(`${k}#do`, k, ops); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: k, names: names as never }), ps: [{ p: `${k}#do`, i: 0 }] })); };
const start = (t: Table): Table => t.run((g) => g.fire('roundStart', { u: -1 }));

describe('audit: the Pale City', () => {
  it('audit wea.pale-city.whiteout-blizzard (11978): a Monster freezes too, and Arctic Gear does not clear the sight', () => {
    const t = sky(P + 'whiteout-blizzard', ['W......A'], { W: wolf(), A: hero(worn('gear.arctic-gear', 'worn')) }), hp = t.u('W').hp;
    t.start('W').end();
    expect([t.u('W').hp, sightMax(t.s, t.u('A'))]).toEqual([hp - 1, 12]);
  });
  it('audit wea.pale-city.driving-snow-and-sleet (11979): ranged weapon attacks alone, and nobody loses HP', () => {
    const t = sky(P + 'driving-snow-and-sleet', ['A..B'], pair(mage));
    t.dice([20, 15], [4, 2]).start('A').act(`power:${DART}`, 'B').end();
    expect([rolls(t), t.u('A').hp]).toEqual([[[]], 20]);
  });
  it('audit wea.pale-city.freezing-fog-bank (11980): a target inside has Cover, one short of the bank has none', () => {
    // North-South: columns 9 to 14 of 24.
    for (const [row, want] of [['....A....B', ['Cover']], ['...A....B', []]] as const) {
      const t = sky(P + 'freezing-fog-bank', [row], pair(bow));
      t.dice([2, 1]).round().free().start('A').act('attack:0', 'B');
      expect(rolls(t)[0], row).toEqual(want);
    }
  });
  it('audit wea.pale-city.freezing-fog-bank (11980): a Monster that ends its activation inside suffers 1 ice damage as well', () => {
    const t = sky(P + 'freezing-fog-bank', ['.........W', '', '', '', '', '', '', '', '', '', '', 'A'], { W: wolf(), A: hero() }), hp = t.u('W').hp;
    t.dice([2, 1]).round().free().start('W').end();
    expect(t.u('W').hp).toBe(hp - 1);
  });
  it('audit wea.pale-city.biting-wind-chill (11981): Monsters are slower too, and Prone without a Push or a fall slides 3" on ice as well', () => {
    const t = sky(P + 'biting-wind-chill', ['W..A....'], { W: wolf(), A: hero() });
    expect(sum(t.s, 'speed', t.id('W'))).toBe(-1);
    run(t, 'A', [{ op: 'terrain', at: 'map', add: ['natural', 'slippery'] }]);
    // RC532 12081: "When a combatant becomes Prone on Slippery Terrain of ice, snow, or frost, the Slide in 2.9.5 is 3" instead of 2"."
    const a = t.u('A').sq;
    t.dice([8, 3]).run((g) => addCond(g, t.u('A'), 'prone', {}));
    expect([t.u('A').sq, t.left]).toEqual([a + 3, 0]);
  });
  it('audit wea.pale-city.rime-ice-accumulation (11982): Slowed as well when the Hero is tripped by an enemy, and once only', () => {
    const t = sky(P + 'rime-ice-accumulation', ['BA......'], pair());
    run(t, 'B', [{ op: 'cond', to: '$x', c: 'prone' }], { x: t.id('A') });
    run(t, 'B', [{ op: 'cond', to: '$x', c: 'prone' }], { x: t.id('A') });
    expect(t.u('A').cond.map((c) => c.c).sort()).toEqual(['prone', 'slowed']);
  });
  it('audit wea.pale-city.clear-polar-sky (11983): nothing on the ground', () => {
    const t = sky(P + 'clear-polar-sky', ['A..B'], pair());
    expect([t.s.zones, t.s.patches]).toEqual([[], []]);
  });
});

describe('audit: the Sun-Drowned', () => {
  it('audit wea.sun-drowned.howling-sandstorm (11989): neither AV nor the AD of plate stops it', () => {
    const t = sky(S + 'howling-sandstorm', ['A......B'], pair({ av: 2, ...worn('arm.half-plate', 'chest') }));
    t.dice().start('A').end();
    expect([t.u('A').hp, t.left]).toEqual([19, 0]);
  });
  const heat = S + 'unbearable-sun-and-heat';
  it('audit wea.sun-drowned.unbearable-sun-and-heat (11990): an Animal Companion is a Hireling (3256), and an allied Summon loses 1 AP too', () => {
    const who = { P: { hire: 'pet.bear' }, S: { m: 'mon.summon.rift-hound', side: 0 }, A: hero() }, rows = ['P..S...A'];
    const t = sky(heat, rows, who), d = table({ rows, who: who as never });
    for (const k of ['P', 'S']) {
      const ap = (x: Table): number => { const v = x.start(k).u(k).ap; x.end(); return v; };
      expect(ap(t), k).toBe(ap(d) - 1);
    }
  });
  it('audit wea.sun-drowned.unbearable-sun-and-heat (11990): never below 0 AP', () => {
    const t = sky(heat, ['A..B'], pair({ ap: 0 }));
    t.start('A');
    expect(t.u('A').ap).toBe(0);
  });
  it('audit wea.sun-drowned.unbearable-sun-and-heat (11990): the first attack alone, and not the second of a Multi-Attack', () => {
    const t = sky(heat, ['GA'], { G: { m: 'mon.gorebeak-bear' }, A: hero({ hp: 90 }) });
    t.start('G').end();
    const r = rolls(t).map((x) => x.includes('Heat-Stricken'));
    expect(r.length).toBeGreaterThan(1);
    expect([r[0], r.slice(1).some((x) => x)]).toEqual([true, false]);
  });
  it('audit wea.sun-drowned.unbearable-sun-and-heat (11990): in Round 2 an Attack costs 1 HP, 1 AP of Move does not', () => {
    const t = sky(heat, ['A.....B'], pair(bow));
    t.round().start('A').move(1, 0).end();
    expect(t.u('A').hp).toBe(20);
    t.round().start('A').act('attack:0', 'B').end();
    expect(t.u('A').hp).toBe(19);
  });
  it('audit wea.sun-drowned.sudden-sand-gusts (11991): to the North the line runs East-West, and a Monster goes blind without a roll', () => {
    // 24 by 12: rows 3 to 8. The wolf stands in row 8, the Hero in row 9.
    const rows = ['', '', '', '', '', '', '', '', '....W', '..........A'];
    const t = sky(S + 'sudden-sand-gusts', rows, { W: wolf(), A: hero() });
    t.set((s) => { s.round = 2; });
    const [w, a] = [t.u('W').sq, t.u('A').sq];
    start(t.dice([6, 1], [8, 1], [3, 3]));
    expect([t.u('W').sq, t.u('A').sq, has(t, 'W', 'blinded'), has(t, 'A', 'blinded'), t.left]).toEqual([w - 3 * 24, a, true, false, 0]);
  });
  it('audit wea.sun-drowned.shimmering-heat-mirage (11992): "ranged attacks" are no Powers', () => {
    const t = sky(S + 'shimmering-heat-mirage', ['A..........B'], pair(mage));
    t.dice([20, 15], [4, 2]).start('A').act(`power:${DART}`, 'B');
    expect(rolls(t)).toEqual([[]]);
  });
  it('audit wea.sun-drowned.sweltering-stillness (11993): Monsters are slower too', () => {
    const t = sky(S + 'sweltering-stillness', ['W..A'], { W: wolf(), A: hero() });
    expect(sum(t.s, 'speed', t.id('W'))).toBe(-1);
  });
  it('audit wea.sun-drowned.clear-and-blazing-hot (11994): nothing on the ground', () => {
    const t = sky(S + 'clear-and-blazing-hot', ['A..B'], pair());
    expect([t.s.zones, t.s.patches]).toEqual([[], []]);
  });
});

describe('audit: the Mire', () => {
  it('audit wea.mire.torrential-miasma-rain (12000): a Monster in the open is Poisoned without a roll, and a pass is free', () => {
    const t = sky(M + 'torrential-miasma-rain', ['W......A'], { W: wolf(), A: hero() });
    t.dice().start('W').end();
    expect(t.u('W').cond.find((c) => c.c === 'poisoned')?.d).toBe(4);
    t.dice([20, 19]).start('A').end();
    expect([has(t, 'A', 'poisoned'), t.left]).toEqual([false, 0]);
  });
  it('audit wea.mire.dense-choking-fog-bank (12001): each axis on its own number, 8" wide, and Cover inside', () => {
    for (const [die, cols, rows] of [[1, 8, 12], [2, 24, 8]] as const) {
      const t = table({ rows: ['A..B'], who: pair() as never });
      t.set((s) => { for (const r of SCN.weathers.get(M + 'dense-choking-fog-bank')!.rules ?? []) s.global.push({ r, id: 900, own: -1, wx: 1 }); });
      t.dice([2, die]).run((g) => g.fire('battleStart', { u: -1 }));
      const cells = (t.s.zones[0] as unknown as { cells: number[] }).cells;
      expect([new Set(cells.map((q) => q % 24)).size, new Set(cells.map((q) => Math.floor(q / 24))).size, cells.length]).toEqual([cols, rows, cols * rows]);
      expect(t.s.zones[0].cover).toBe(true);
    }
  });
  it('audit wea.mire.plague-of-biting-insects (12002): d10 is enough, it asks at every activation, and AV does not help', () => {
    const t = sky(M + 'plague-of-biting-insects', ['A......B'], pair(worn('arm.splinted-mail', 'chest'), { av: 4 }));
    t.start('A').end().start('B').end();
    expect([t.u('A').hp, t.u('B').hp]).toEqual([20, 19]);
    t.round().start('A').end().start('B').end();
    expect([t.u('A').hp, t.u('B').hp]).toEqual([20, 18]);
  });
  it('audit wea.mire.unnatural-swamp-bloom (12003): Stunned instead of the lost AP, and nothing in Round 2, 4, or 6', () => {
    const at = (r: number, ...d: [number, number][]): Table => { const t = sky(M + 'unnatural-swamp-bloom', ['A..B'], pair({}, { ap: 0 })); t.set((s) => { s.round = r; }); return start(t.dice(...d)); };
    for (const r of [2, 4, 6]) expect(at(r).left).toBe(0);
    const t = at(3, [20, 1], [20, 2]);
    expect([has(t, 'A', 'stunned'), t.evs('ap' as never).filter((e) => (e as never as { u: number }).u === t.id('A')).length, t.u('B').ap, has(t, 'B', 'stunned'), t.left]).toEqual([true, 0, 0, false, 0]);
  });
  const wet = M + 'oppressive-humidity-and-stillness';
  it('audit wea.mire.oppressive-humidity-and-stillness (12004): who is not activating stays Slowed until the end of their next activation', () => {
    const t = sky(wet, ['BA.d....'], pair());
    t.dice([20, 2]); run(t, 'B', [{ op: 'push', to: '$x', d: 3 }], { x: t.id('A') });
    t.round();
    expect(has(t, 'A', 'slowed')).toBe(true);
    t.start('A');
    expect(has(t, 'A', 'slowed')).toBe(true);
    t.end();
    expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('audit wea.mire.oppressive-humidity-and-stillness (12004): pushed through the air above it, they enter nothing', () => {
    if (!C.rules.has('fx.aw2.wings')) C.addRule('fx.aw2.wings', 'fx.aw2.wings', { name: 'Wings', mods: [{ q: 'fly', v: 6 }, { q: 'custom', if: "e('k') == 'hover'" }] });
    const t = sky(wet, ['BA.d....'], pair({ rules: ['fx.aw2.wings'] }));
    t.set((s) => { s.units[t.id('A')].z = 6; });
    t.dice(); run(t, 'B', [{ op: 'push', to: '$x', d: 3 }], { x: t.id('A') });
    expect([t.u('A').sq > 2, has(t, 'A', 'slowed')]).toEqual([true, false]);
  });
  it('audit wea.mire.oppressive-humidity-and-stillness (12004): each combatant has a first time, and a new round brings another', () => {
    const t = sky(wet, ['A.d.....', 'B.d.....'], pair());
    t.dice([20, 19], [20, 19]).start('A').move(2, 0).end().start('B').move(2, 1).end();
    expect(t.left).toBe(0);
    t.round().dice([20, 19]).start('A').move(3, 0).move(2, 0).end();
    expect(t.left).toBe(0);
  });
  it('audit wea.mire.still-fen-air (12005): nothing on the ground', () => {
    const t = sky(M + 'still-fen-air', ['A..B'], pair());
    expect([t.s.zones, t.s.patches]).toEqual([[], []]);
  });
});

describe('the closer: corrections of weather-2', () => {
  const heat = S + 'unbearable-sun-and-heat', mirage = S + 'shimmering-heat-mirage', wet = M + 'oppressive-humidity-and-stillness';
  const calmed = (t: Table): Table => run(t, 'A', [{ op: 'weather', until: 'roundEnd', rule: { name: 'Blue Skies' } }]);
  it('close wea.sun-drowned.unbearable-sun-and-heat (11990): a first activation under a Weather Shift was the first, so the second suffers nothing', () => {
    const t = sky(heat, ['A......W'], { A: hero(), W: { m: 'mon.dire-wolf' } });
    calmed(t); t.start('A');
    expect(t.u('A').ap).toBe(3);
    t.end().start('W').end().round();
    const k = rolls(t).length;
    t.start('A');
    expect(t.u('A').ap).toBe(3);
    t.end().start('W').end();
    expect(rolls(t).length).toBeGreaterThan(k);
    expect(rolls(t).slice(k).flat()).not.toContain('Heat-Stricken');
  });
  it('close wea.sun-drowned.unbearable-sun-and-heat (11990): a first activation in Round 2 still counts, a Hireling pays, and a Summon of the party is no Monster', () => {
    const who = { H: { hire: 'hire.guard' }, S: { m: 'mon.summon.rift-hound', side: 0 }, W: wolf(), A: hero() }, rows = ['H......SW......A'];
    const t = sky(heat, rows, who).round(), d = table({ rows, who: who as never }).round();
    const ap = (x: Table, k: string): number => { const v = x.start(k).u(k).ap; x.end(); return v; };
    expect(ap(t, 'H')).toBe(ap(d, 'H') - 1);
    t.round(); d.round();
    expect(ap(t, 'H')).toBe(ap(d, 'H'));
    t.start('S');
    expect(t.u('S').rules.length).toBe(d.start('S').u('S').rules.length);
  });
  it('close wea.sun-drowned.unbearable-sun-and-heat (11990): when the first attack is Dodged, the second is not the first', () => {
    const t = sky(heat, ['GA'], { G: { m: 'mon.gorebeak-bear' }, A: hero({ hp: 90, ap: 3, plain: [0, 9, 0, 0] }) });
    t.say('react.dodge', 'yes').start('G').end();
    const hit = t.evs('damage.roll' as never) as never as { dis: string[] }[];
    const attacks = t.evs('attack').length;
    expect(attacks).toBeGreaterThan(1);
    expect(hit.slice(hit.length === attacks ? 1 : 0).some((x) => x.dis.includes('Heat-Stricken'))).toBe(false);
  });
  it('close wea.sun-drowned.shimmering-heat-mirage (11992): Cover counts once with real Cover, not against a melee attack, and gives nobody a place to Hide', () => {
    const t = sky(mirage, ['A..........B'], pair(bow));
    t.set((s) => { s.map.type[t.sq(11, 0)] = 1; s.terrKey += '!'; });
    t.start('A').act('attack:0', 'B');
    expect(rolls(t)[0]).toEqual(['Cover']);
    const u = sky(mirage, ['A..........B'], pair(bow));
    expect([u.start('A').no('hide'), table({ rows: ['A..........B'], who: pair(bow) as never }).start('A').no('hide')].map((x) => !!x)).toEqual([true, true]);
  });
  it('close wea.sun-drowned.shimmering-heat-mirage (11992): one who ignores the Weather aims well, and a Weather Shift clears the air', () => {
    if (!C.rules.has('fx.cw2.calm')) C.addRule('fx.cw2.calm', 'fx.cw2.calm', { name: 'Calm', mods: [{ q: 'noWeather' }] } as never);
    const t = sky(mirage, ['A..........B'], pair({ ...bow, rules: ['fx.cw2.calm'] }));
    t.start('A').act('attack:0', 'B');
    const u = calmed(sky(mirage, ['A..........B'], pair(bow)));
    u.start('A').act('attack:0', 'B');
    expect([rolls(t), rolls(u)]).toEqual([[[]], [[]]]);
  });
  it('close wea.mire.oppressive-humidity-and-stillness (12004): a teleport into Difficult Terrain enters it (1355), a flight over it does not', () => {
    if (!C.rules.has('fx.cw2.step')) C.addRule('fx.cw2.step', 'fx.cw2.step', { name: 'Step', acts: [{ id: 'go', name: 'Step', cost: {}, harmful: false, target: [{ t: 'square', range: 6 }], do: [{ op: 'teleport', who: 'self', d: 6, to: 't0' }] }] } as never);
    const t = sky(wet, ['A...d..B'], pair({ rules: ['fx.cw2.step'] }));
    t.dice([20, 2]).start('A').act('ability:fx.cw2.step#act.go', [4, 0]);
    expect([t.u('A').sq, has(t, 'A', 'slowed'), t.left]).toEqual([4, true, 0]);
    if (!C.rules.has('fx.cw2.fly')) C.addRule('fx.cw2.fly', 'fx.cw2.fly', { name: 'Fly', mods: [{ q: 'fly', v: 6 }] } as never);
    const u = sky(wet, ['A.dd...B'], pair({ rules: ['fx.cw2.fly'] }));
    u.dice().start('A');
    u.decide({ n: u.s.ask!.n, act: { k: 'move', mode: 'fly', path: legal.path(u.s, u.id('A'), 'fly', 5, [])!.path } });
    expect([u.u('A').sq, has(u, 'A', 'slowed')]).toEqual([5, false]);
  });
  it('close wea.mire.oppressive-humidity-and-stillness (12004): pushed off a ledge, they fall into it', () => {
    const t = sky(wet, ['B2d.....'.replace('2', 'A')], pair());
    t.set((s) => { s.map.elev[0] = 3; s.map.elev[1] = 3; s.terrKey += '!'; for (const k of ['A', 'B']) s.units[t.id(k)].z = 3; });
    t.dice([20, 2]); run(t, 'B', [{ op: 'push', to: '$x', d: 1 }], { x: t.id('A') });
    expect([t.u('A').sq, t.u('A').z, has(t, 'A', 'slowed'), t.left]).toEqual([2, 0, true, 0]);
  });
  it('close wea.mire.oppressive-humidity-and-stillness (12004): a fall straight down out of the air is entering too', () => {
    const t = sky(wet, ['BAd.....'], pair());
    t.set((s) => { const u = s.units[t.id('A')]; u.sq = t.sq(2, 0); u.z = 2; });
    t.dice([20, 2]).run((g) => g.push('fall', { u: t.id('A'), sq: 2, z: 2, by: -1 }));
    expect([t.u('A').z, has(t, 'A', 'slowed'), t.left]).toEqual([0, true, 0]);
  });
  it('close wea.mire.oppressive-humidity-and-stillness (12004): a push through it and out again is entering, Shallow Water is Difficult Terrain, and a Large Monster fails without a roll', () => {
    const t = sky(wet, ['BA.d.....'], pair());
    t.dice([20, 2]); run(t, 'B', [{ op: 'push', to: '$x', d: 4 }], { x: t.id('A') });
    // 1385: the additional cost counts against the 4", so they end 3 squares away.
    expect([t.u('A').sq, has(t, 'A', 'slowed'), t.left]).toEqual([4, true, 0]);
    const w = sky(wet, ['A.~~...B'], pair());
    w.dice([20, 19]).start('A').move(2, 0);
    expect(w.left).toBe(0);
    const m = sky(wet, ['BG......', '...d....'], { B: hero(), G: { m: 'mon.gorebeak-bear', asleep: true } });
    m.dice(); run(m, 'B', [{ op: 'push', to: '$x', d: 2 }], { x: m.id('G') });
    expect(has(m, 'G', 'slowed')).toBe(true);
  });
});

/* Sweep 3, auditor b1. */
describe('sweep 3', () => {
  const heat = S + 'unbearable-sun-and-heat', mirage = S + 'shimmering-heat-mirage', wet = M + 'oppressive-humidity-and-stillness';
  it('sweep3 wea.sun-drowned.shimmering-heat-mirage (11992, 4864): a target with the Amulet of Perfect Endurance is as hard to aim at, and a shooter with it aims well', async () => {
    await ready('weather-2', 'items-4');
    const amulet = worn('itm.amulet-of-perfect-endurance', 'neck');
    const t = sky(mirage, ['A..........B'], pair(bow, amulet)); t.start('A').act('attack:0', 'B');
    expect(t.u('B').rules.length + JSON.stringify(t.u('B').items).length).toBeGreaterThan(0);
    expect(rolls(t)[0]).toEqual(['Cover']);
    const both = { rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }, { e: 'itm.amulet-of-perfect-endurance', q: 1, slot: 'neck' }] } };
    const u = sky(mirage, ['A..........B'], pair(both)); u.start('A').act('attack:0', 'B');
    expect(rolls(u)[0]).toEqual([]);
  });
  it('sweep3 wea.sun-drowned.shimmering-heat-mirage (11992): exactly 10" is not more, a hair more by the diagonal is', () => {
    const t = sky(mirage, ['A.........B'], pair(bow)); t.start('A').act('attack:0', 'B');
    expect(rolls(t)[0]).toEqual([]);
    const u = sky(mirage, ['A..........', '..........B'], pair(bow)); u.start('A').act('attack:0', 'B');
    expect(rolls(u)[0]).toEqual(['Cover']); // 9 squares and one diagonal: 10.5"
  });
  it('sweep3 wea.sun-drowned.unbearable-sun-and-heat (11990): in Round 1 nobody pays HP, in Round 2 an attack and 2 AP of Move cost 1 HP together', () => {
    const t = sky(heat, ['AB........', '..........'], pair({ ...worn('wpn.longsword', 'main'), hp: 40, ap: 3 }, { hp: 90 }));
    t.start('A').act('attack:0', 'B').end(); expect(t.u('A').hp).toBe(40);
    t.round().start('A').act('attack:0', 'B').move(0, 1).end(); expect(t.u('A').hp).toBe(39);
  });
  it('sweep3 wea.mire.oppressive-humidity-and-stillness (12004): who begins the round in Difficult Terrain and comes back to it enters it for the first time then', () => {
    const t = sky(wet, ['dA......B'], pair());
    t.set((s) => { s.units[t.id('A')].sq = 0; }).dice([20, 2]).start('A').move(1, 0);
    expect([has(t, 'A', 'slowed'), t.left]).toEqual([false, 1]);
    t.move(0, 0); expect([has(t, 'A', 'slowed'), t.left]).toEqual([true, 0]);
    t.end(); expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('sweep3 wea.mire.oppressive-humidity-and-stillness (12004): once Slowed out of turn, they stay so through the end of the round, up to the end of their next activation', () => {
    const t = sky(wet, ['BA.d.....'], pair());
    t.start('A').end().dice([20, 2]); run(t, 'B', [{ op: 'push', to: '$x', d: 3 }], { x: t.id('A') });
    expect([t.u('A').sq, has(t, 'A', 'slowed'), t.left]).toEqual([3, true, 0]);
    t.round(); expect(has(t, 'A', 'slowed')).toBe(true);
    t.start('A'); expect(has(t, 'A', 'slowed')).toBe(true);
    t.end(); expect(has(t, 'A', 'slowed')).toBe(false);
  });
});
