// The adventure layer (10 to 10.3, 10.5, 10.6), and in short made-up definitions what ten very different scenarios ask of it.
import { beforeAll, describe, expect, it } from 'vitest';
import { begun, define, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C } from '../kit.ts';
import { EXITS } from '../../src/engine/move.ts';
import { objCells } from '../../src/engine/space.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { arriveGroup, beaten, groupsOn, reinforce } from '../../src/scenarios/arrivals.ts';
import { T } from '../../src/scenarios/data.ts';
import type { Ev, Op, RuleSpec, State } from '../../src/engine/types.ts';
import { ready } from './kit.ts';
import * as E from '../../src/engine/index.ts';
import type { Db } from '../../src/data/load.ts';
import { CLIMATES } from '../../src/campaign/expedition.ts';
import { facts, printedOf } from '../../src/game/brief.ts';
import { makePlan, planNo } from '../../src/game/plan.ts';
import { chooseGround, climates, glances, standardSplit, type Die } from '../../src/scenarios/choose.ts';
import { column } from '../../src/scenarios/random.ts';
import { tierOf } from '../../src/scenarios/treasure.ts';
import { printed } from '../../src/setup/heroes.ts';
import { placeAt } from '../../src/engine/place.ts';
import { maxHp, maxNrg, sum } from '../../src/engine/query.ts';

const S = 'scn.greenmark-1', M = 'scn.greenmark-2', WOLF = 'mon.dire-wolf';
let real: ReturnType<typeof SCN.scenarios.get>, db: Db;
beforeAll(async () => { await load('scn-greenmark-1', 'sec-greenmark', 'weather-1', 'gear'); real = SCN.scenarios.get(S); db = await ready('scn-greenmark-1', 'sec-greenmark', 'weather-1', 'gear'); });
let k = 0;
/** An adventure with a definition of its own on the map of the Whispering Grove, without random Monsters. */
const made = (def: Parameters<typeof define>[1], o: SceneOpts = {}, specs: Record<string, RuleSpec> = {}): Scene => { define(M, def, specs); return scene(M, o); };
const rule = (r: RuleSpec): string => { const id = `fx.layer.r${k++}`; C.addRule(id, id, { name: id, ...r }); return id; };
const wolf = (x: object = {}): Op => ({ op: 'arrive', units: [{ m: WOLF }], at: 'edge:random', ...x }) as Op;
const carry = { at: 's1', kind: 'objective', key: 'idol', name: 'Idol', carry: true, cv: '5 * coin', primary: true } as const;
const rolls = (t: Scene, why: RegExp): number => t.laid.filter((e) => e.t === 'roll' && why.test(String(e.why))).length;

describe('10: the general rules', () => {
  it('rule.10.defeated-heroes (11019): Knocked Out or dead is Defeated, and a party is done when each of its Heroes is Defeated or has escaped', () => {
    const t = made({}, { size: 3 });
    t.leave('A1').fell('A2');
    expect([t.j.gone(0), t.j.fled(0), t.end_]).toEqual([false, false, null]);
    t.fell('A3').judge();
    expect(t.j.left(0)).toHaveLength(0);
    expect(t.end_).toMatchObject({ grade: 'withdrawal' });
  });
  it('rule.10.party-decisions (11021): one roll and one objective for each party, however many Heroes', () => {
    SCN.scenarios.set(S, real!);
    const t = scene(S, { mode: 'pvpve', size: 4, sec: [] });
    const sec = t.laid.filter((e) => e.t === 'roll' && /^Secondary Objective for/.test(String(e.why))), off = t.laid.filter((e) => e.t === 'roll' && /^Setup Roll-off/.test(String(e.why)));
    expect(new Set(sec.map((e) => e.why)).size).toBe(2);
    expect(off.length % 2).toBe(0);
    expect(t.s.scen.sec).toHaveLength(2);
  });
  it('rule.10.carried-objectives (11023): picked up, given to a friend, put down, and dropped by a fall, for 1 AP each', () => {
    const t = made({ objects: () => [carry] });
    t.put('A1', 'idol').put('A2', 'A1').start('A1');
    const ap = t.u('A1').ap;
    t.use('A1', 'idol');
    expect([t.obj('idol').held, ap - t.u('A1').ap]).toEqual([t.id('A1'), 1]);
    t.act('ability:core.bearer#act.place');
    expect([t.obj('idol').held, ap - t.u('A1').ap]).toEqual([-1, 2]);
    t.end().set((s) => { s.units[0].ap = 3; s.units[0].acted = false; }).start('A1').use('A1', 'idol').act('ability:core.bearer#act.give', 'A2');
    expect([t.obj('idol').held, ap - t.u('A1').ap]).toEqual([t.id('A2'), 2]);
    t.end().fell('A2');
    expect(t.obj('idol').held).toBe(-1);
    expect(t.gap('idol', t.u('A2').sq)).toBeLessThanOrEqual(1.5);
  });
  it('rule.10.contesting-objectives (11025): who cannot contest picks nothing up and holds nothing, and keeps what they carry', () => {
    const t = made({ objects: () => [carry] }), no = rule({ mods: [{ q: 'noContest' }] });
    t.put('A1', 'idol');
    expect(t.j.holds('idol', 2)).toBe(0);
    t.start('A1').use('A1', 'idol').end().ops('A1', [{ op: 'grant', to: 'self', rule: no, until: 'adventure' }]);
    expect(t.obj('idol').held).toBe(t.id('A1'));
    t.put('A2', 0).ops('A1', [{ op: 'object', how: 'drop', of: 'obj:idol' }]);
    expect(t.obj('idol').held).toBe(-1);
    expect(t.j.holds('idol', 2)).toBe(-1);
    t.set((s) => { s.units[0].acted = false; s.units[0].ap = 3; }).start('A1');
    expect(t.no(t.way('idol'))).toBeTruthy();
  });
  it('rule.10.secondary-objective-extraction (11027): without an exit any edge serves the Secondary Objective, other objectives are dropped, and it is no extraction for the scenario', () => {
    const t = made({ exits: () => null, objects: () => [carry, { at: 's2', kind: 'token', key: 'rose', name: 'Rose', carry: true, cv: 'coin', x: { sec: 'sec.greenmark.sunpetal-bloom' } }] }, { mode: 'pvpve' });
    expect(EXITS.of(t.s, t.u('A1'))).toBeNull();
    t.use('A1', 'idol').end();
    expect(EXITS.of(t.s, t.u('A1'))).toBeNull();
    t.set((s) => { s.units[0].ap = 3; s.units[0].acted = false; }).use('A1', 'rose');
    expect(EXITS.of(t.s, t.u('A1'))!.kind).toBe('secondary');
    t.leave('A1');
    expect([t.j.took('rose'), t.j.took('idol'), t.obj('idol').held, t.j.out(0).length, t.coins(0)]).toEqual([0, -1, -1, 0, 6]);
  });
  it('rule.10.escorted-npcs (11029): the NPC follows to within 2", and holds the Hero to moves that it can follow', () => {
    const lead = rule({ acts: [{ id: 'lead', name: 'Escort', for: 'any', interact: true, cost: { ap: 1 }, if: 'tgt.guide != self.id', do: [{ op: 'escort', who: 'tgt', with: 'self' }] }] });
    const t = made({ ready: (a) => { a.npc('mon.lost-child', 's1', { key: 'child', worth: 30, rules: [lead] }); } });
    t.put('A1', 's1').start('A1').act(`ability:${lead}#act.lead@${t.id('child')}`);
    expect([t.u('child').x?.with, t.u('A1').ap]).toEqual([t.id('A1'), 2]);
    const w = t.s.map.w, from = t.u('A1').sq, to = [...t.s.map.type.keys()].filter((q) => t.gap(q, from) >= 3 && t.gap(q, from) <= 5 && t.s.units.every((u) => u.at !== 'in' || t.gap(q, u.sq) > 1));
    let went = false;
    for (const q of to) { try { t.move(q % w, (q / w) | 0); went = true; break; } catch { /* no way there */ } }
    expect(went).toBe(true);
    expect(t.gap('child', t.u('A1').sq)).toBeLessThanOrEqual(2);
    t.leave('A1');
    expect([t.j.saved('child'), t.coins()]).toEqual([0, 30]);
  });
  it('rule.10.scenario-specific-monster-groups-at-setup (11033): numbered after the random Groups, in their order, and all of one heading are one Group', () => {
    const t = made({ finalGroups: undefined, random: [{ at: 'g1' }, { at: 'g2' }, { at: 'g3' }], groups: (a) => [{ name: 'Pack', units: a.monsters(WOLF, 2, 's1') }, { name: 'Lone', awake: true, units: [{ m: WOLF, at: 's2', key: 'lone' }] }] });
    expect(t.s.groups.map((g) => !!g.x?.rnd)).toEqual([true, true, true, false, false]);
    expect(t.s.groups.slice(3).map((g) => [g.name, g.units.length, g.awake])).toEqual([['Pack', 2, false], ['Lone', 1, true]]);
  });
  it('rule.10.monsters-placed-after-setup (11035): one event is one Group, the same rule adds to it, and what the bestiary lends is worth nothing', () => {
    const t = made({});
    t.ops('', [wolf({ key: 'pack' })]).ops('', [wolf({ key: 'pack' })]).ops('', [wolf({ key: 'other' })]);
    expect(t.s.groups.map((g) => g.units.length)).toEqual([2, 1]);
    expect(t.s.units.filter((u) => u.key === WOLF).every((u) => u.kind === 'monster' && u.mon!.noCv)).toBe(true);
  });
  it('rule.10.monsters-placed-after-setup (11037): a seventh Group fails, and a Group that is there may still grow', () => {
    const t = made({}, { mode: 'pvpve' });
    for (let i = 0; i < 6; i++) t.ops('', [wolf({ key: `p${i}` })]);
    expect(groupsOn(t.s)).toBe(6);
    t.ops('', [wolf({ key: 'p6' })]);
    expect(t.s.units.filter((u) => u.key === WOLF)).toHaveLength(6);
    t.ops('', [wolf({ key: 'p5' })]);
    expect(t.s.units.filter((u) => u.key === WOLF)).toHaveLength(7);
  });
  /** Fills everything within 3" of a square, so that nobody finds room there. */
  const wall = (t: Scene, at: number, on: boolean): Scene => t.set((s) => { const w = s.map.w, cells = [...s.map.type.keys()].filter((q) => Math.max(Math.abs((q % w) - (at % w)), Math.abs(((q / w) | 0) - ((at / w) | 0))) <= 4); s.patches = s.patches.filter((p) => p.name !== 'wall'); if (on) s.patches.push({ id: s.nextId++, cells, name: 'wall', type: 3 }); s.terrKey = terrKeyOf(s); });
  it('rule.10.monsters-placed-after-setup (11037): without room within 2" it waits for the end of the next Monster Phase, and then fails for good', () => {
    for (const free of [true, false]) {
      const t = made({}, { size: 1 }).put('A1', 0), at = t.s.map.marks.s1[0];
      wall(t, at, true).fire('monsterPhaseStart').run((g) => { reinforce(g, { key: 'x', units: [{ m: WOLF, n: 1 }], sq: at }); });
      expect(t.s.groups).toHaveLength(0);
      t.fire('monsterPhaseEnd');
      if (free) wall(t, at, false);
      expect(t.s.groups).toHaveLength(0);
      t.set((s) => { s.round++; }).fire('monsterPhaseEnd');
      expect(t.s.groups).toHaveLength(free ? 1 : 0);
      if (!free) { wall(t, at, false).set((s) => { s.round++; }).fire('monsterPhaseEnd'); expect(t.s.groups).toHaveLength(0); }
    }
  });
  it('rule.10.defeated-monster-groups (11039): defeated while nobody is left or waits, and no longer when somebody joins', () => {
    const t = made({ groups: () => [{ name: 'Lone', awake: true, units: [{ m: WOLF, at: 's1', key: 'lone' }] }] });
    expect(beaten(t.s, 1)).toBe(false);
    t.fell('lone', 'A1');
    expect(beaten(t.s, 1)).toBe(true);
    t.ops('', [wolf({ key: 'more' })]);
    expect(beaten(t.s, 2)).toBe(false);
    t.fell('Dire Wolf 2', 'A1');
    expect(beaten(t.s, 2)).toBe(true);
    t.ops('', [wolf({ key: 'more' })]);
    expect(beaten(t.s, 2)).toBe(false);
  });
});

describe('10.1 to 10.3: setting up', () => {
  it('rule.10-1.setup-roll-off (11078): one d20 a party, ties again, and the winner chooses the zone', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = made({}, { mode: 'pvpve', seed }), l = t.laid.filter((e) => e.t === 'roll' && /^Setup Roll-off/.test(String(e.why))).map((e) => Number(e.r)).slice(-2);
      expect(l[0]).not.toBe(l[1]);
      expect(t.s.scen.winner).toBe(l[0] > l[1] ? 0 : 1);
      expect(new Set(t.s.scen.zone as string[]).size).toBe(2);
    }
    expect(rolls(made({}, { mode: 'pve' }), /Roll-off/)).toBe(0);
  });
  it('rule.10-1.asymmetric-role-assignment (11082): roles come from a 1d2 or in secret, and never from the winner', () => {
    const d2 = made({ roles: { how: 'd2', names: ['Sealers', 'Openers'], pve: 'Sealers' } }, { mode: 'pvpve' }), r = Number(d2.laid.find((e) => e.t === 'roll' && e.why === 'Role assignment')!.r), win = Number(d2.s.scen.winner);
    // 12829: "on a 1, the Setup Roll-off winner is Party A".
    expect((d2.s.scen.roles as string[])[win]).toBe(r === 1 ? 'Sealers' : 'Openers');
    expect(d2.j.of('Openers')).toEqual([r === 1 ? 1 - win : win]);
    const own = made({ roles: { how: 'secret', names: ['Theft', 'Protection'], pve: 'Theft' } }, { mode: 'pvpve', variants: ['role:Theft,Theft'] });
    expect(own.j.of('Theft')).toEqual([0, 1]);
    expect(made({ roles: { how: 'secret', names: ['Theft', 'Protection'], pve: 'Theft' } }).j.role(0)).toBe('Theft');
  });
  it('rule.10-1.random-direction (11086): a 1d8 from north by the clock, and no farther than the last legal position', () => {
    const t = made({}, { size: 1 }), w = t.s.map.w, mid = t.s.map.marks.s1[0];
    const at = [...t.s.map.type.keys()].find((q) => t.gap(q, mid) <= 14 && q % w > 4 && q % w < w - 5 && q > 5 * w && q < 25 * w && [...Array(49).keys()].every((i) => t.s.map.type[q + (i % 7) - 3 + (((i / 7) | 0) - 3) * w] === 0))!;
    // 3": three squares in a row, or two on a diagonal, where the second costs 2 (2.6).
    [[0, -3], [2, -2], [3, 0], [2, 2], [0, 3], [-2, 2], [-3, 0], [-2, -2]].forEach(([x, y], i) => {
      t.set((s) => { s.units[0].sq = at; }).dice([8, i + 1]).ops('', [{ op: 'slide', to: '$x', d: 3, dir: 'random' }], { x: 0 });
      expect(t.u('A1').sq).toBe(at + x + y * w);
    });
    t.set((s) => { s.units[0].sq = w + 5; }).dice([8, 1]).ops('', [{ op: 'slide', to: '$x', d: 3, dir: 'random' }], { x: 0 });
    expect(t.u('A1').sq).toBe(5);
  });
  it('rule.10-1.battlefield-edges (11101): east and west are the long edges, and zones of 6" lie along them', () => {
    SCN.scenarios.set(S, real!);
    const t = scene(S, { mode: 'pvpve' }), { w, h, zones } = t.s.map;
    const sides = ['A', 'B'].map((z) => [Math.min(...zones[z].map((q) => q % w)), Math.max(...zones[z].map((q) => q % w)), new Set(zones[z].map((q) => (q / w) | 0)).size]);
    expect(sides.sort((a, b) => a[0] - b[0])).toEqual([[0, 5, h], [w - 6, w - 1, h]]);
  });
  it('rule.10-1.preparation-steps (11105): Secondary Objectives, Weather, the Roll-off, markers, Monsters, and then the Heroes, in this order', () => {
    SCN.scenarios.set(S, real!);
    const t = scene(S, { mode: 'pvpve', sec: ['sec.greenmark.wind-chime-warning-system', 'sec.greenmark.sunpetal-bloom'], wea: 'wea.greenmark.strong-gusting-winds' });
    const first = (f: (e: Record<string, unknown>) => boolean): number => t.laid.findIndex((e) => f(e as never));
    const at = [first((e) => e.t === 'scenario' && e.k === 'secondary'), first((e) => e.t === 'weather'), first((e) => e.t === 'scenario' && e.k === 'rolloff'), first((e) => e.t === 'scenario' && e.k === 'zones'), first((e) => e.t === 'note' && e.k === 'groupMade'), first((e) => e.t === 'place' && Number(e.u) === t.id('A1'))];
    expect(at.every((x) => x >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it('rule.10-1.competitive-matched-play-variant (11167): no Weather, and the first Secondary Objective of the Climate for both parties', () => {
    SCN.scenarios.set(S, real!);
    const t = scene(S, { mode: 'pvpve', sec: [], variants: ['matched'], wea: 'roll' });
    expect([t.s.scen.sec, t.s.scen.wea]).toEqual([['sec.greenmark.altar-of-the-antlered-path'], undefined]);
  });
  it('rule.10-1.secondary-objective-draft-variant (11175): four different results, and each party keeps one of its two', () => {
    SCN.scenarios.set(S, real!);
    const t = scene(S, { mode: 'pvpve', sec: [], variants: ['draft'] });
    expect(rolls(t, /^Secondary Objective for/)).toBeGreaterThanOrEqual(4);
    expect(new Set(t.s.scen.sec as string[]).size).toBe(2);
  });
  it('rule.10-2.generating-secondary-objectives (11181): two in competitive play, never the same, and one in solo or cooperative play', () => {
    SCN.scenarios.set(S, real!);
    for (let seed = 1; seed <= 8; seed++) {
      const two = scene(S, { mode: 'pvpve', sec: [], seed }).s.scen;
      expect(new Set(two.sec as string[]).size).toBe(2);
      expect((two.sec as string[]).map((x) => (two.secOf as Record<string, number>)[x])).toEqual([0, 1]);
      expect(scene(S, { sec: [], seed }).s.scen.sec).toHaveLength(1);
    }
  });
  it('rule.10-2.reward-claims (11193): a reward is claimed once by all parties together, and one that is printed for each marker once for each', () => {
    const t = made({ objects: () => [{ at: 's1', kind: 'rune', key: 'r1', name: 'Rune' }, { at: 's2', kind: 'rune', key: 'r2', name: 'Rune' }] }, { mode: 'pvpve' });
    const pay = (key: string, per?: string): Op[] => [{ op: 'claim', key, ...(per ? { per } : {}), do: [{ op: 'coins', n: 3 }] }];
    t.ops('A1', pay('all')).ops('B1', pay('all')).ops('A2', pay('all'));
    expect([t.coins(0), t.coins(1)]).toEqual([3, 0]);
    t.ops('A1', pay('each', 'party')).ops('B1', pay('each', 'party')).ops('A2', pay('each', 'party'));
    expect([t.coins(0), t.coins(1)]).toEqual([6, 3]);
  });
  it('rule.10-3 (11931): one Weather result for the whole adventure, by a 1d6, and its rules hold', () => {
    SCN.scenarios.set(S, real!);
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(S, { wea: 'roll', seed }), l = t.laid.filter((e) => e.t === 'roll' && e.why === 'Weather'), r = Number(l[0].r);
      expect(l).toHaveLength(1);
      expect(t.s.scen.wea).toBe(T.weather.get('greenmark')!.find((x) => r >= x.roll[0] && r <= x.roll[1])!.id);
      expect(t.until(3).laid.length && t.s.scen.wea).toBe(T.weather.get('greenmark')!.find((x) => r >= x.roll[0] && r <= x.roll[1])!.id);
    }
    const u = scene(S, { wea: 'wea.greenmark.strong-gusting-winds' });
    expect(u.s.global.some((x) => x.r === 'wea.greenmark.strong-gusting-winds')).toBe(true);
  });
});

describe('10.5: solo and cooperative play', () => {
  const clock = (id: string, def: Parameters<typeof define>[1] = {}, o: SceneOpts = {}): Scene => made({ ...def, clock: id as never }, o);
  it('clock.collapse (14793): a marker in the centre at the end of Round 4, one more beside it each round toward the nearest objective, and the loss when all lie inside', () => {
    const t = clock('clock.collapse', { rounds: 20, objects: () => [{ ...carry, at: 's1' }] }), n = (): number => t.s.zones.filter((z) => z.name === 'Collapse').length;
    t.until(4);
    expect(n()).toBe(0);
    t.until(5);
    expect(n()).toBe(1);
    const z = t.s.zones.find((x) => x.name === 'Collapse')!;
    // Aura 3" around the centre.
    expect(Math.max(...z.cells.map((q) => t.gap(q, 'centre')))).toBeLessThanOrEqual(4);
    const d0 = Math.min(...t.s.zones.filter((x) => x.name === 'Collapse').map((x) => t.gap(x.v!.at, 'idol')));
    t.until(6);
    expect(n()).toBe(2);
    expect(Math.min(...t.s.zones.filter((x) => x.name === 'Collapse').map((x) => t.gap(x.v!.at, 'idol')))).toBeLessThan(d0);
    while (!t.end_ && t.s.round < 19) t.round();
    expect(t.end_).toMatchObject({ grade: 'catastrophe' });
    expect(t.s.zones.filter((x) => x.name === 'Collapse').some((x) => x.cells.includes(t.obj('idol').sq))).toBe(true);
  });
  it('clock.collapse (14783): with no objective marker on the battlefield it goes on, and does not end the adventure', () => {
    const t = clock('clock.collapse', { rounds: 12 }).until(9);
    expect([t.s.zones.filter((z) => z.name === 'Collapse').length, t.end_]).toEqual([5, null]);
  });
  it('clock.swarm (14794): it wakes one Resting Group from Round 3 on, then gives each Awake Group 1 damage once, and is lost at the end of Round 8', () => {
    const t = clock('clock.swarm', { rounds: 12, groups: () => [1, 2].map((i) => ({ name: `G${i}`, units: [{ m: WOLF, at: `g${i}`, key: `w${i}` }] })) });
    for (const a of ['A1', 'A2']) t.set((s) => { s.units[t.id(a)].hp = 500; s.units[t.id(a)].hpMax = 500; });
    t.until(3);
    expect(t.s.groups.filter((g) => g.awake)).toHaveLength(0);
    t.fire('roundEnd');
    expect(t.s.groups.filter((g) => g.awake)).toHaveLength(1);
    t.set((s) => { s.round = 4; }).fire('roundEnd');
    expect([t.s.groups.filter((g) => g.awake).length, t.s.scen.swarmed ?? []]).toEqual([2, []]);
    t.set((s) => { s.round = 5; }).fire('roundEnd').set((s) => { s.round = 6; }).fire('roundEnd').set((s) => { s.round = 7; }).fire('roundEnd');
    expect([...(t.s.scen.swarmed as number[])].sort()).toEqual([1, 2]);
    t.set((s) => { s.round = 8; }).fire('roundEnd').judge();
    expect(t.end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('clock.ritual (14795): 1 more each round, the loss at 6, and an INT or SPI Check for 2 AP takes 1 away', () => {
    const t = clock('clock.ritual', { rounds: 12 }).until(4);
    expect(t.j.n('ritual')).toBe(3);
    t.put('A1', 'pressure-ritual').start('A1').say('INT').dice([20, 20]).act(t.way('pressure-ritual')).free();
    expect([t.j.n('ritual'), t.u('A1').ap]).toEqual([2, 1]);
    t.end();
    while (!t.end_) t.round();
    // 3 less 1, and then 4 more round ends.
    expect([t.s.round, t.end_!.why]).toEqual([7, 'The Pressure Ritual has reached 6.']);
  });
  it('clock.pursuit (14796): from the end of Round 4, the first damaging attack of each enemy each round deals that much more, and without an extraction by Round 8 it is lost', () => {
    const t = clock('clock.pursuit', { rounds: 12, groups: () => [{ name: 'W', awake: true, units: [{ m: WOLF, at: 's1', key: 'w' }] }] }).set((s) => { s.scen.pursuit = 2; });
    t.set((s) => { const u = s.units[0]; u.hp = u.hpMax = 90; }).put('A2', 0).put('A1', 'w').start('w');
    const extra = (): number[] => (t.evs('damage.roll') as unknown as { flat: { n: number; why?: string }[] }[]).map((e) => e.flat.filter((x) => x.n === 2 && x.why === 'Pursuit').length);
    expect(extra().at(-1)).toBe(1);
    // Used up for this round, and there again in the next.
    t.end().set((s) => { s.units[t.id('w')].acted = false; }).start('w');
    expect(extra().at(-1)).toBe(0);
    expect(t.until(8).end_).toBeNull();
    expect(t.until(9).end_!.why).toBe('No Hero has been extracted by the end of Round 8.');
  });
  it('rule.10-5-4 (14751): one d20 for the party, and with 12 or more its phase comes first', () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 12; seed++) {
      define(M, {}); const r = begun(M, { seed }), l = r.events.filter((e) => e.t === 'initiative') as unknown as { r: number; n: number; total: number }[];
      expect(l).toHaveLength(1);
      const first = r.events.find((e) => e.t === 'phase' && (e.k === 'party' || e.k === 'monster'))!;
      expect(first.k).toBe(l[0].total >= 12 ? 'party' : 'monster');
      expect(l[0].total).toBe(l[0].r + l[0].n);
      seen.add(first.k === 'party');
    }
    expect(seen.size).toBe(2);
  });
  it('rule.10-5-7 (14789): a scenario that assigns no clock rolls 1d4, and competitive play has none', () => {
    const l = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) { const t = made({ clock: undefined }, { seed }), r = Number(t.laid.find((e) => e.t === 'roll' && e.d === 4 && /Clock/.test(String(e.why)))!.r); expect(t.s.scen.clock).toBe(['clock.collapse', 'clock.swarm', 'clock.ritual', 'clock.pursuit'][r - 1]); l.add(String(t.s.scen.clock)); }
    expect(l.size).toBeGreaterThan(2);
    expect(made({ clock: undefined }, { mode: 'pvpve' }).s.scen.clock).toBeUndefined();
  });
  it('rule.10-5-8 (14812): no more than two reinforcement events resolve in one Monster Phase, and in competitive play they do', () => {
    const go = (mode: 'pve' | 'pvpve'): number => { const t = made({}, { mode }).fire('monsterPhaseStart'); for (let i = 0; i < 3; i++) t.ops('', [wolf({ key: `p${i}` })]); return t.s.groups.length; };
    expect([go('pve'), go('pvpve')]).toEqual([2, 3]);
    const t = made({}).fire('monsterPhaseStart').ops('', [wolf({ key: 'a' })]).ops('', [wolf({ key: 'b' })]).set((s) => { s.round++; }).ops('', [wolf({ key: 'c' })]);
    expect(t.s.groups).toHaveLength(3);
  });
  it('rule.10-5-9 (14818): whoever stands in an extraction zone when the adventure ends is extracted, with what they carry, and nobody beside it', () => {
    const zone = (t: Scene): number[] => objCells(t.obj('gate'));
    const def = { rounds: 2, exits: () => null, objects: () => [carry, { at: 's2', kind: 'portal', key: 'gate', name: 'Portal', x: { exit: 1, pass: true } }], judge: { out: 'one' as const, done: (j: { took: (k: string) => number }) => j.took('idol') === 0 } };
    const t = made(def).use('A1', 'idol').end();
    t.set((s) => { const u = s.units[0]; u.sq = zone(t)[0]; }).until(3);
    expect([t.u('A1').at, t.j.took('idol'), t.end_!.grade]).toEqual(['escaped', 0, 'major']);
    const u = made(def).use('A1', 'idol').end();
    u.put('A1', 's3').until(3);
    expect([u.u('A1').at, u.end_!.grade]).toEqual(['in', 'catastrophe']);
  });
  it('rule.10-5-10 (14829): at least half of the Heroes at the start, rounded up, whatever became of them', () => {
    for (const [size, need] of [[1, 1], [2, 1], [3, 2], [4, 2]] as const) {
      const t = made({ judge: { out: 'half', done: () => true } }, { size });
      expect(t.j.need).toBe(need);
      for (let i = 1; i < need; i++) { t.leave(`A${i}`); expect(t.end_).toBeNull(); }
      expect(t.leave(`A${need}`).end_).toMatchObject({ winner: 0, grade: 'major' });
    }
  });
  it('rule.10-5-10 (14835): an objective that has become impossible is lost at once', () => {
    const t = made({ judge: { done: () => false, lost: (j) => (j.slain('elder') ? 'The Elder is dead.' : null) }, ready: (a) => { a.npc('mon.lost-child', 's1', { key: 'elder' }); } });
    t.judge();
    expect(t.end_).toBeNull();
    t.set((s) => { s.scen.$fail = 'The Elder is dead.'; }).judge();
    expect(t.end_).toMatchObject({ grade: 'catastrophe', why: 'The Elder is dead.' });
  });
  it('rule.10-5-11 (14850): what each result banks', () => {
    // 100 Coins of Monsters, 20 of a Secondary Objective, 10 as a primary reward, and 30 for an extracted objective.
    const go = (end: 'major' | 'costly' | 'withdrawal' | 'catastrophe'): number => {
      let won = false;
      const t = made({ objects: () => [carry], judge: { out: 'one', done: () => won } }, { size: 2, ...(end === 'costly' ? { sec: 'sec.greenmark.wind-chime-warning-system' } : {}) });
      t.ops('A1', [{ op: 'coins', n: 20, kind: 'secondary' }, { op: 'coins', n: 10, kind: 'primary' }]).set((s) => { (s.parties[0]!.coins as unknown[]).push({ n: 100, why: 'Wolf', banked: false, kind: 'cv' }); });
      if (end === 'catastrophe') { t.set((s) => { s.scen.$fail = 'Lost.'; }).judge(); return t.end_!.coins[0]; }
      won = end !== 'withdrawal';
      t.use('A1', 'idol').leave('A1');
      if (end === 'withdrawal') t.leave('A2');
      expect(t.end_!.grade).toBe(end);
      return t.end_!.coins[0];
    };
    expect(go('major')).toBe(160);
    expect(go('costly')).toBe(120);
    expect(go('withdrawal')).toBe(30);
    expect(go('catastrophe')).toBe(0);
  });
});

describe('10.6: scaling', () => {
  it('rule.10-6-3.lower-apl-party-bonus (14910): 1 Luck for each point of difference, over the maximum', () => {
    const t = made({}, { mode: 'pvpve', lvl: [1, 4] }), of = (n: string): number => t.u(n).luck;
    const base = made({}, { mode: 'pvpve', lvl: [1, 1] });
    expect(of('A1') - base.u('A1').luck).toBe(3);
    expect(t.u('B1').luck).toBeLessThanOrEqual(t.u('B1').luckMax);
  });
  it('rule.10-6-3.scenario-apl-in-competitive-pvpve (14916): the average of both, rounded down, and in solo play the party\'s own', () => {
    expect(made({}, { mode: 'pvpve', lvl: [1, 4] }).s.apl).toBe(2);
    expect(made({}, { mode: 'pvpve', lvl: [3, 5] }).s.apl).toBe(4);
    expect(made({}, { lvl: 5 }).s.apl).toBe(5);
  });
  it('rule.10-6-4 (14924): the number of random Groups follows the Heroes of both parties', () => {
    const n = (mode: 'pve' | 'pvpve', size: number): number => made({ finalGroups: undefined, random: [{ at: 'g1' }, { at: 'g2' }] }, { mode, size }).s.groups.length;
    expect([1, 2, 3, 4].map((x) => n('pve', x))).toEqual([2, 3, 4, 4]);
    expect([1, 2, 3, 4].map((x) => n('pvpve', x))).toEqual([3, 4, 5, 5]);
  });
  it('rule.10-6-4.maximum-group-cap (14951): 6 less every Group of the scenario, also of one that comes later, after what a Journey adds', () => {
    const two = () => [1, 2].map((i) => ({ name: `G${i}`, units: [{ m: WOLF, at: `s${i}` }] }));
    const n = (x: object, variants: string[] = []): number => made({ finalGroups: undefined, groups: two, random: [{ at: 'g1' }], ...x }, { mode: 'pvpve', size: 4, variants }).s.groups.filter((g) => g.x?.rnd).length;
    expect([n({}), n({ reserve: 1 }), n({}, ['groups:1']), n({ reserve: 1 }, ['groups:1'])]).toEqual([4, 3, 4, 3]);
  });
  it('rule.10-6-5 (14955): more Groups than instructions start again with the first, and fewer use the lowest', () => {
    const at = (size: number): string[] => { const t = made({ finalGroups: undefined, random: [{ at: 'g1', x: { i: 1 } }, { at: 'g2', x: { i: 2 } }, { at: 'g3', x: { i: 3 } }] }, { size }); if (size === 4) expect(Math.min(...t.s.groups[3].units.map((u) => t.gap(t.s.units[u].sq, 'g4')))).toBeLessThanOrEqual(1);
      if (size === 4) for (const g of t.s.groups.slice(0, 3)) for (const a of g.units) expect(t.gap(t.s.units[a].sq, 'g4')).toBeGreaterThan(4);
      return t.s.groups.map((g) => String(g.x!.i ?? 'again')); };
    // The map has a mark g4 that meets the first instruction once more.
    expect(at(4)).toEqual(['1', '2', '3', 'again']);
    expect(at(1)).toEqual(['1', '2']);
  });
  it('rule.10-6-6 (14961): random Groups stand before the Heroes, and are Resting', () => {
    const t = made({ finalGroups: undefined, random: [{ at: 'g1' }] }), hero = t.laid.findIndex((e) => e.t === 'place' && Number(e.u) === t.id('A1')), last = t.laid.map((e) => e.t === 'note' && e.k === 'groupMade').lastIndexOf(true);
    expect(last).toBeLessThan(hero);
    expect(t.s.groups.every((g) => !g.awake)).toBe(true);
  });
  it('rule.10-6-7 (14969): only what the scenario says starts Awake', () => {
    expect(made({ finalGroups: 3, random: [{ at: 'g1' }, { at: 'g2', awake: true }, { at: 'g3' }] }).s.groups.map((g) => g.awake)).toEqual([false, true, false]);
  });
  it('rule.10-6-8 (14973): one rule keeps no more than 6 Minions on the battlefield, those of the setup not counted', () => {
    const t = made({ minionSwarm: true, groups: (a) => [{ name: 'Setup', awake: true, units: a.monsters('mon.zombie', 2, 's1') }] }, { mode: 'pvpve', size: 4 });
    const n0 = t.s.units.filter((u) => u.key === 'mon.zombie').length;
    for (let i = 0; i < 4; i++) t.ops('', [{ op: 'arrive', units: [{ m: 'mon.zombie', n: 2 }], at: 'edge:random', key: 'z' } as Op]);
    expect(t.s.units.filter((u) => u.key === 'mon.zombie').length - n0).toBe(6);
  });
  it('rule.10-6-9.solo-and-co-op-objective-scaling (14988): the printed number x Party Size / 4, rounded up, and at least 1', () => {
    const n = (mode: 'pve' | 'pvpve', size: number, printed: number): number => { let got = 0; made({ prepare: (a) => { got = a.scaled(printed); } }, { mode, size }); return got; };
    expect([1, 2, 3, 4].map((x) => n('pve', x, 3))).toEqual([1, 2, 3, 3]);
    expect([1, 2, 3, 4].map((x) => n('pve', x, 5))).toEqual([2, 3, 4, 5]);
    expect([1, 4].map((x) => n('pvpve', x, 5))).toEqual([5, 5]);
  });
});

describe('the Hidden Ferry', () => {
  it('jny.mire.19 (15452): the party may ignore the first reinforcement event, and that one alone', () => {
    const go = (yes: boolean): number[] => {
      const t = made({}, { carried: { ferry: [{ side: 0, n: 1, ent: 'jny.mire.19' }] } });
      t.say(yes ? 'yes' : 'no').ops('', [wolf({ key: 'a' })]).free();
      const n = t.s.groups.length;
      t.ops('', [wolf({ key: 'b' })]);
      return [n, t.s.groups.length];
    };
    expect(go(true)).toEqual([0, 1]);
    expect(go(false)).toEqual([1, 2]);
  });
});

describe('what ten other scenarios need, in short definitions', () => {
  it('scn.greenmark-2: standing stones that Heroes activate, scaled, and the party with more of them wins', () => {
    const t = made({ objects: (a) => a.scaledMarks('s').map((at) => ({ at, kind: 'stone', name: 'Standing Stone', primary: true, acts: ['fx.layer.wake#act.wake'] })), judge: { done: (j) => j.objs('stone').every((o) => o.x?.woken !== undefined), winner: (j) => { const n = (x: number): number => j.objs('stone').filter((o) => o.x?.woken === x).length; return n(0) === n(1) ? null : n(0) > n(1) ? 0 : 1; } } }, { mode: 'pvpve' }, { 'fx.layer.wake': { acts: [{ id: 'wake', name: 'Wake the stone', cost: { ap: 1 }, harmful: false, if: 'self.contests', do: [{ op: 'object', how: 'set', x: { woken: 'self.side' } }] }] } });
    t.use('B1', 's2').end();
    expect(t.obj('s2').x?.woken).toBe(1);
    expect(t.until(9).end_).toMatchObject({ winner: 1, grade: 'win' });
  });
  it('scn.greenmark-5: the loser chooses something before the board is laid, and the rules read it', () => {
    const def: Parameters<typeof define>[1] = { choices: [{ key: 'where', title: 'Which camp?', who: 'loser', options: () => [{ id: 's1', label: 'North' }, { id: 's2', label: 'South' }] }], objects: (a) => [{ at: a.choice('where'), key: 'tent', kind: 'marker', name: 'Tent' }] };
    const got = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) { const t = made(def, { mode: 'pvpve', seed }); expect(t.obj('tent').sq).toBe(t.s.map.marks[String(t.s.scen.where)][0]); got.add(String(t.s.scen.where)); }
    expect(got.size).toBe(2);
  });
  it('scn.greenmark-5: an emissary whom Monsters attack, whom a Hero leads away, for a sum', () => {
    const t = made({ ready: (a) => { a.npc('mon.captured-emissary', 's1', { key: 'emissary', prey: true, worth: 5 * a.coin }); }, judge: { out: 'one', done: (j) => j.saved('emissary') === 0 } });
    expect(t.u('emissary').kind).toBe('npc');
    t.put('A1', 'emissary').set((s) => { s.units[t.id('emissary')].x!.with = t.id('A1'); });
    // The exit in reach of both.
    const x = EXITS.of(t.s, t.u('A1'))!.cells[40];
    t.put('A1', x).put('emissary', x).set((s) => { const u = s.units[0]; u.ap = 3; u.acted = false; }).start('A1').act('leave', [t.u('A1').sq % t.s.map.w, (t.u('A1').sq / t.s.map.w) | 0]);
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [30, 0] });
  });
  it('scn.greenmark-5: Monsters attack an NPC who is prey, and leave another alone', () => {
    const go = (prey: boolean): number => { const t = made({ groups: () => [{ name: 'W', awake: true, units: [{ m: WOLF, at: 's1', key: 'w' }] }], ready: (a) => { a.npc('mon.captured-emissary', 's1', { key: 'e', ...(prey ? { prey: true } : {}) }); } }); t.put('A1', 0).put('A2', 1).put('e', 'w').start('w').free(); return t.evs('attack').filter((e) => (e.tg as number[]).includes(t.id('e'))).length; };
    expect([go(true) > 0, go(false)]).toEqual([true, 0]);
  });
  it('scn.sun-drowned-1: the wellspring belongs to the only party beside it, while no Monster is', () => {
    const t = made({ objects: () => [{ at: 's1', kind: 'marker', key: 'well', name: 'Wellspring', x: { landmark: 1 } }], groups: () => [{ name: 'W', awake: true, units: [{ m: WOLF, at: 'g1', key: 'w' }] }], judge: { winner: (j) => { const h = j.holds('well', 2); return h < 0 ? null : (h as 0 | 1); } } }, { mode: 'pvpve' });
    t.put('w', 0).put('B1', 'well');
    expect(t.j.holds('well', 2)).toBe(1);
    t.put('A1', 'well');
    expect(t.j.holds('well', 2)).toBe(-1);
    t.put('A1', 1).put('w', 'well');
    expect(t.j.holds('well', 2)).toBe(-1);
  });
  it('scn.ashlands-3: an exit that opens and another that closes while the ground moves', () => {
    const t = made({ exits: (s) => (Number(s.scen.gone ?? 0) ? null : s.map.zones.x), objects: () => [{ at: 's1', kind: 'marker', key: 'rift', name: 'Rift' }] }, { mode: 'pvpve' });
    expect(EXITS.of(t.s, t.u('A1'))!.cells).toHaveLength(t.s.map.zones.x.length);
    t.set((s) => { s.scen.gone = 1; });
    expect(EXITS.of(t.s, t.u('A1'))).toBeNull();
    t.ops('', [{ op: 'object', how: 'set', of: 'obj:rift', x: { exit: 1, side: 0 } }] as Op[]);
    expect([EXITS.of(t.s, t.u('A1')) !== null, EXITS.of(t.s, t.u('B1'))]).toEqual([true, null]);
  });
  it('scn.undermarches-3: both parties deploy in one zone, 3" apart', () => {
    const t = made({ deploy: { zones: ['A'], by: 'same', word: 'corner', gap: 3 } }, { mode: 'pvpve', size: 2 });
    expect(new Set(t.s.scen.zone as string[]).size).toBe(1);
    for (const a of ['A1', 'A2']) for (const b of ['B1', 'B2']) expect(t.gap(a, b)).toBeGreaterThanOrEqual(3);
  });
  it('scn.mire-6: a Group that arrives in Round 2, at the edge that the scenario names, and one that a rule calls', () => {
    const t = made({ finalGroups: 2, random: [{ at: 'g1', round: 2, awake: true, edge: () => 5 }, { at: 'g2', wait: true }] });
    expect(groupsOn(t.s)).toBe(0);
    t.set((s) => { s.round = 2; }).fire('roundStart');
    expect(groupsOn(t.s)).toBe(1);
    expect(t.s.groups[0].awake).toBe(true);
    t.run((g) => { arriveGroup(g, 2, t.s.map.marks.g2[0]); });
    expect(groupsOn(t.s)).toBe(2);
  });
  it('the arrivals of the layer do not stand in the order of effects at one moment while nothing is due (3.6)', () => {
    const own = rule({ on: [{ at: 'roundStart', do: [{ op: 'table', die: 8, rows: [[1, 8, []]] }] }, { at: 'monsterPhaseEnd', do: [{ op: 'table', die: 8, rows: [[1, 8, []]] }] }] });
    const t = made({ rules: [own] }).dice([8, 1], [8, 2]).fire('roundStart').fire('monsterPhaseEnd');
    expect(t.left).toBe(0);
  });
  it('scn.pale-city-4: guardians whose places the loser of the Roll-off chooses', () => {
    const t = made({ groups: () => [{ name: 'Guardians', units: [1, 2].map((i) => ({ m: WOLF, at: 'none', key: `gd${i}`, place: true as const })) }], posts: Object.fromEntries([1, 2].map((i) => [`gd${i}`, { min: [['zone', 8]] as [string, number][] }])) }, { mode: 'pvpve' });
    for (const x of ['gd1', 'gd2']) for (const z of ['A', 'B']) expect(t.gap(x, z)).toBeGreaterThanOrEqual(8);
  });
  it('scn.sun-drowned-4: a prize for the winner that has no part in the comparison', () => {
    const t = made({ judge: { winner: () => null, prize: (j, w) => { if (w >= 0) j.pay(w as 0 | 1, 8 * j.coin, 'The hoard'); } } }, { mode: 'pvpve' }).ops('B1', [{ op: 'coins', n: 1, kind: 'loot' }]).until(9);
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 1 + 48] });
  });
  it('scn.undermarches-6: a tracker that Heroes move, shown in the panel, and a reward that a campaign keeps', () => {
    const t = made({ rules: ['fx.layer.end'], judge: { out: 'one', done: (j) => j.tally('sealed', 0) >= 2, progress: (j) => [{ label: 'Seals', n: j.tally('sealed', 0), of: 2 }] } }, {}, { 'fx.layer.end': { on: [{ at: 'battleEnd', if: "e('won')", do: [{ op: 'party', side: "e('winner')", do: [{ op: 'custom', fn: 'lasting', a: { who: 'choose', name: 'Shadow-Touched', kind: 'boon' } }] }] }] } });
    t.ops('A1', [{ op: 'tally', key: 'sealed' } as Op]);
    expect(t.j.def.judge.progress!(t.j)).toEqual([{ label: 'Seals', n: 1, of: 2 }]);
    t.ops('A2', [{ op: 'tally', key: 'sealed' } as Op]);
    t.leave('A1').free();
    expect(t.end_).toMatchObject({ grade: 'major' });
  });
});

/* The heads of the sections, and what they announce. */

type Laid = Record<string, unknown>;
const at = (l: readonly Ev[], f: (e: Laid) => boolean): number => l.findIndex((e) => f(e as never));
const lastAt = (l: readonly Ev[], f: (e: Laid) => boolean): number => l.map((e) => f(e as never)).lastIndexOf(true);
const core = (): Laid[] => (db.raw as unknown as { scenarios: Laid[] }).scenarios;
const field = (id: string, label: string): string => printedOf(db, id)!.blocks.find((b) => b.label === label)?.text ?? '';
/** A solo or cooperative adventure on the map of the Whispering Grove with exactly these Heroes and Hirelings. */
const with_ = (n: number, hirelings: object[] = []): State => {
  define(M, { finalGroups: undefined, random: [{ at: 'g1' }, { at: 'g2' }], objects: (a) => a.scaledMarks('s').map((q) => ({ at: q, kind: 'stone', name: 'Standing Stone', primary: true })) });
  const ids = (db.raw as unknown as { heroes: { id: string }[] }).heroes.map((h) => h.id).filter((h) => h.startsWith('hero.basic.'));
  return E.newGame({ seed: 3, mode: 'pve', profile: 'core', scenario: M, size: n, weather: 'none', variants: ['auto-setup', 'sec:none'] } as never, { parties: [{ side: 0, name: 'Party', leader: 0, heroes: ids.slice(0, n).map((h) => printed(db, h)), hirelings }] } as never).state;
};
/** Stops everything that would lie or stand within `r` squares of a place. */
const block = (t: Scene, q0: number, r: number, on: boolean): Scene => t.set((s) => { const w = s.map.w, cells = [...s.map.type.keys()].filter((q) => Math.max(Math.abs((q % w) - (q0 % w)), Math.abs(((q / w) | 0) - ((q0 / w) | 0))) <= r); s.patches = s.patches.filter((p) => p.name !== 'block'); if (on) s.patches.push({ id: s.nextId++, cells, name: 'block', type: 3 }); s.terrKey = terrKeyOf(s); });

describe('10 to 10.3: what the sections announce', () => {
  it('rule.10 (11017): an adventure has a Climate, a Core Scenario, a Secondary Objective, weather, and neutral Monsters, with a rival party or without one', () => {
    SCN.scenarios.set(S, real!);
    for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene(S, { mode, sec: [], wea: 'roll' });
      expect([t.s.map.climate, t.s.opts.scenario, (t.s.scen.sec as string[]).length, /^wea\.greenmark\./.test(String(t.s.scen.wea))]).toEqual(['greenmark', S, mode === 'pve' ? 1 : 2, true]);
      expect(t.s.units.filter((u) => u.kind === 'monster').every((u) => u.side === 2)).toBe(true);
      expect(t.s.groups.length).toBeGreaterThan(1);
      expect(t.s.parties.filter(Boolean)).toHaveLength(mode === 'pve' ? 1 : 2);
    }
  });
  /** Open ground, with nothing but open ground for 3" around it. */
  const plainAt = (t: Scene): number => { const w = t.s.map.w; return [...t.s.map.type.keys()].find((q) => q % w > 4 && q % w < w - 5 && q > 5 * w && q < 30 * w && [...Array(49).keys()].every((i) => t.s.map.type[q + (i % 7) - 3 + (((i / 7) | 0) - 3) * w] === 0))!; };
  const token = (key: string): Op => ({ op: 'object', how: 'place', at: '$q', kind: 'objective', key, name: 'Lost Idol', carry: true, x: { primary: 1 } }) as Op;
  it('rule.10 (11037): a marker or an objective on illegal ground goes to the nearest legal space, up to 2" away', () => {
    const t = made({}, { size: 1 }).put('A1', 0), q = plainAt(t);
    block(t, q, 1, true).ops('', [token('near')], { q: placeAt(q) });
    expect(t.obj('near').sq).not.toBe(q);
    expect(t.gap('near', q)).toBe(2);
  });
  it('rule.10 (11037): without a legal space within 2" a marker waits for the end of the next Monster Phase, and then fails for good', () => {
    for (const free of [true, false]) {
      const t = made({}, { size: 1 }).put('A1', 0), q = plainAt(t), there = (): boolean => t.s.objs.some((o) => o.key === 'late' && !o.gone);
      block(t, q, 3, true).fire('monsterPhaseStart').ops('', [token('late')], { q: placeAt(q) });
      expect(there()).toBe(false);
      // The end of the phase that is going on is not that of the next one.
      t.fire('monsterPhaseEnd');
      expect(there()).toBe(false);
      if (free) block(t, q, 3, false);
      t.set((s) => { s.round++; }).fire('monsterPhaseEnd');
      expect(there()).toBe(free);
      if (free) expect([t.obj('late').sq, t.obj('late').name, t.obj('late').x?.primary, !!t.obj('late').acts?.length]).toEqual([q, 'Lost Idol', 1, true]);
      else { block(t, q, 3, false).set((s) => { s.round++; }).fire('monsterPhaseEnd'); expect(there()).toBe(false); }
    }
  });
  it('rule.10.scenario-reward-items (11031): a reward token takes no equipment location, is carried by no item list, and is gone with the adventure', () => {
    const charm = rule({ mods: [{ q: 'av', v: 1 }] }), t = made({ judge: { out: 'one', done: () => true } }), items = JSON.stringify(t.u('A1').items);
    t.ops('A1', [{ op: 'grant', to: 'self', rule: charm, until: 'adventure' }]);
    expect(t.u('A1').rules.some((x) => x.r === charm)).toBe(true);
    t.until(4);
    expect(t.u('A1').rules.some((x) => x.r === charm)).toBe(true);
    expect([JSON.stringify(t.u('A1').items), t.u('A1').carry]).toEqual([items, []]);
    t.leave('A1');
    expect(t.end_).toMatchObject({ grade: 'major' });
    // What a campaign takes over is only what a rule leaves to it, and the items of the account.
    expect(t.s.scen.lasting ?? []).toEqual([]);
    expect(JSON.stringify(t.end_!.detail)).not.toContain(charm);
    expect(made({}).u('A1').rules.some((x) => x.r === charm)).toBe(false);
  });
  it('rule.10.reading-a-scenario-before-setup (11043): the briefing gives what a party reads first, for both modes, and changes nothing', () => {
    SCN.scenarios.set(S, real!);
    const of = (mode: 'pve' | 'pvpve'): Record<string, string> => Object.fromEntries(facts(db, S, mode).map((x) => [x.k, x.text]));
    expect(of('pvpve')).toMatchObject({ win: field(S, 'Victory Conditions'), tie: field(S, 'Tiebreaker'), exits: field(S, 'Escape Conditions') });
    expect(of('pve')).toMatchObject({ win: field(S, 'Solo/Co-op Objective') });
    expect(of('pve').clock).toMatch(/Round 8/);
    // From Primary Objective through Tiebreaker: every entry can be read whole.
    for (const x of core()) { const l = printedOf(db, String(x.id))!.blocks.map((b) => b.label); expect(l.indexOf('Primary Objective')).toBeGreaterThanOrEqual(0); expect(l.lastIndexOf('Tiebreaker')).toBeGreaterThan(l.indexOf('Victory Conditions')); }
  });
  it('rule.10.reading-a-scenario-before-setup (11047): the state that a scenario uses is kept for the players: round, clock, Group numbers, Awake or Resting, and Guard Points', () => {
    SCN.scenarios.set(S, real!);
    const t = scene(S, { size: 3 });
    expect([t.s.round, t.s.scen.clock]).toEqual([1, 'clock.pursuit']);
    expect(t.s.groups.map((g) => g.n)).toEqual(t.s.groups.map((_, i) => i + 1));
    for (const g of t.s.groups) { expect(typeof g.awake).toBe('boolean'); expect(g.guard).toBeGreaterThanOrEqual(0); }
    expect(t.until(3).s.round).toBe(3);
  });
  it('rule.10.scenario-scaling-field-reference (11049): every scenario prints these fields, Role Assignment only where the roles differ, and each definition follows its own', () => {
    const l = (db.raw as unknown as { 'adventure-tables': { fields: { name: string }[] } })['adventure-tables'].fields.map((x) => x.name);
    expect(l).toHaveLength(18);
    let roles = 0;
    for (const x of core()) { const id = String(x.id); const own = printedOf(db, id)!.blocks.map((b) => b.label); for (const f of l) if (f !== 'Role Assignment') expect(own, id).toContain(f); if (field(id, 'Role Assignment')) roles++; }
    expect(roles).toBe(11);
    SCN.scenarios.set(S, real!);
    for (const [id, d] of SCN.scenarios) {
      if (id === M || !core().some((x) => x.id === id)) continue;
      expect(!!d.roles, id).toBe(field(id, 'Role Assignment') !== '');
      expect(!!d.minionSwarm, id).toBe(field(id, 'Minion Swarm').startsWith('Yes'));
      expect(field(id, 'Pressure Clock').toLowerCase(), id).toContain(`**${d.clock!.slice(6)}**`);
    }
  });
  it('rule.10-1 (11074): the sequence runs before every adventure, in either mode: APL, objectives, weather, Roll-off, markers, Monsters, Heroes, and then Round 1', () => {
    for (const mode of ['pve', 'pvpve'] as const) {
      define(M, { finalGroups: 2, random: [{ at: 'g1' }, { at: 'g2' }], objects: () => [carry] });
      const { events: l } = begun(M, { mode, sec: [], wea: 'roll', lvl: 3 });
      const o = [at(l, (e) => e.t === 'scenario' && e.k === 'start' && e.apl === 3), at(l, (e) => e.t === 'scenario' && e.k === 'secondary'), at(l, (e) => e.t === 'weather'), at(l, (e) => e.t === 'scenario' && e.k === 'rolloff'), at(l, (e) => e.t === 'place' && e.name === 'Idol'), at(l, (e) => e.t === 'note' && e.k === 'groupMade'), at(l, (e) => e.t === 'place' && e.how === 'deploy'), at(l, (e) => e.t === 'initiative' || (e.t === 'roll' && /Initiative/.test(String(e.why))))];
      expect(o.every((x) => x >= 0), `${mode}: ${o}`).toBe(true);
      expect([...o].sort((a, b) => a - b)).toEqual(o);
    }
  });
  /** A die that gives these numbers and remembers what it was thrown for. */
  const loaded = (...r: number[]): { die: Die; said: string[] } => { const said: string[] = []; return { said, die: (d, why) => { said.push(`d${d} ${why}`); const n = r.shift(); if (n === undefined) throw new Error('One roll too many'); return n; } }; };
  it('rule.10-1-1 (11122): 1d6 for the Climate and 1d6 for the Core Scenario, by the rows of the table', () => {
    // By hand from 11128 to 11163.
    for (const [c, r, climate, name] of [[1, 1, 'greenmark', 'Hunt the Wild Beast'], [1, 6, 'greenmark', 'Ritual of the Old Growth'], [2, 6, 'ashlands', 'The Iron-Vein Vault'], [3, 3, 'undermarches', 'The Quake'], [4, 5, 'pale-city', "The Ice Wyrm's Hoard"], [5, 1, 'sun-drowned', 'The Oasis Raiders'], [6, 6, 'mire', "The Serpent's Sunken Hoard"]] as const) {
      const d = loaded(c, r), g = chooseGround(d.die);
      expect([g.climate, core().find((x) => x.id === g.scenario)!.name, g.climateRoll, g.roll]).toEqual([climate, name, c, r]);
      expect(d.said).toEqual(['d6 Climate', 'd6 Core Scenario']);
    }
  });
  it('rule.10-1-1 (11122): what is selected is not rolled, and a scenario belongs to its own Climate', () => {
    const one = loaded(2), none = loaded();
    expect(chooseGround(one.die, { climate: 'mire' })).toEqual({ climate: 'mire', scenario: 'scn.mire-2', roll: 2 });
    expect(one.said).toEqual(['d6 Core Scenario']);
    expect(chooseGround(none.die, { scenario: 'scn.ashlands-4' })).toEqual({ climate: 'ashlands', scenario: 'scn.ashlands-4' });
    expect(chooseGround(none.die, { climate: 'ashlands', scenario: 'scn.ashlands-4' })).toEqual({ climate: 'ashlands', scenario: 'scn.ashlands-4' });
    expect(none.said).toEqual([]);
    expect(() => chooseGround(none.die, { climate: 'mire', scenario: 'scn.ashlands-4' })).toThrow(/another Climate/);
    expect(() => chooseGround(none.die, { scenario: 'scn.basic-1' })).toThrow(/no Core Scenario/);
  });
  it('rule.10-1-1 (11126): 36 rows, 6 for each Climate, with the printed names, and the campaign rolls the same way', () => {
    expect([glances().length, new Set(glances().map((x) => x.scenario)).size]).toEqual([36, 36]);
    for (const c of climates()) expect(glances(c.id).map((x) => x.roll)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(climates().map((c) => [c.id, c.name])).toEqual(CLIMATES.map((x) => [...x]));
    for (const x of glances()) { const p = core().find((y) => y.id === x.scenario)!; expect([p.name, p.climate, p.intro]).toEqual([x.name, x.climate, x.intro]); }
    expect(glances('sun-drowned')[4].glance).toBe('Retrieve and extract the Heartstone.');
  });
  const CHIME = 'sec.greenmark.wind-chime-warning-system';
  const chimes = (o: SceneOpts = {}): Scene => { SCN.scenarios.set(S, real!); return scene(S, { sec: CHIME, ...o }).clear(true); };
  it('rule.10-2 (11179): each party generates one, both are in play, and either party may use either', () => {
    SCN.scenarios.set(S, real!);
    expect([scene(S, { sec: [] }).s.scen.sec, scene(S, { sec: [], mode: 'pvpve' }).s.scen.sec].map((x) => (x as string[]).length)).toEqual([1, 2]);
    for (const who of ['A1', 'B1']) { const t = chimes({ mode: 'pvpve' }).put('A2', 0).put(who, 'chime1').start(who); expect(t.no(t.way('chime1', 'silence')), who).toBeNull(); }
  });
  it('rule.10-2 (11191): a failed Check without a printed Failure costs the AP and does nothing else', () => {
    const t = chimes(), was = { hp: t.u('A1').hp, coins: t.coins() };
    t.put('A1', 'chime1').start('A1').dice([20, 1]).act(t.way('chime1', 'silence')).free();
    expect([t.obj('chime1').gone ?? false, t.u('A1').ap, t.u('A1').hp, t.coins(), t.u('A1').at]).toEqual([false, 2, was.hp, was.coins, 'in']);
  });
  it('rule.10-2 (11183): an entry of its own for picking up takes the place of the usual one', () => {
    const own = rule({ acts: [{ id: 'lift', name: 'Lift', cost: { ap: 2 }, do: [{ op: 'object', how: 'take' }] }] });
    const t = made({ objects: () => [{ ...carry, carry: `${own}#act.lift` }] });
    expect(t.obj('idol').acts).toEqual([`${own}#act.lift`]);
    t.use('A1', 'idol');
    expect([t.obj('idol').held, t.u('A1').ap]).toEqual([t.id('A1'), 1]);
  });
  it('rule.10-2.interaction-template (11185): Success and Failure each do their own, and a field that is left out does nothing', () => {
    const go = (d: number, x: object): [number, number] => { const own = rule({ acts: [{ id: 'try', name: 'Try', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'INT', ...x }] as Op[] }] }), t = made({ objects: () => [{ at: 's1', kind: 'rune', key: 'rune', name: 'Rune', acts: [`${own}#act.try`] }] }); const hp = t.u('A1').hp; t.put('A1', 'rune').start('A1').dice([20, d]).act(t.way('rune')).free(); return [t.coins(), hp - t.u('A1').hp]; };
    const pass: Op[] = [{ op: 'coins', n: 5 }], fail: Op[] = [{ op: 'lose', to: 'self', roll: '1' }] as Op[];
    expect([go(20, { pass, fail }), go(1, { pass, fail }), go(20, { fail }), go(1, { pass })]).toEqual([[5, 0], [0, 1], [0, 0], [0, 0]]);
  });
  it('rule.10-2.secondary-objective-reward-bands (11187): 1 to 6 times 2 + (4 x APL) Coins, and every printed reward is one of the bands', () => {
    const want = { easy: [6, 14, 42], routine: [12, 28, 84], risky: [18, 42, 126], hard: [24, 56, 168], severe: [30, 70, 210], exceptional: [36, 84, 252] };
    [1, 3, 10].forEach((lvl, i) => {
      const t = made({}, { lvl });
      let n = 0;
      Object.values(want).forEach((w, k) => { t.ops('A1', [{ op: 'coins', n: `${k + 1} * coin`, kind: 'secondary' }]); n += w[i]; expect(t.coins()).toBe(n); });
    });
    const bands = (db.raw as unknown as { 'adventure-tables': { rewardBands: { name: string; coins: { expr: string } }[] } })['adventure-tables'].rewardBands;
    expect(bands.map((b) => [b.name, b.coins.expr])).toEqual(Object.keys(want).map((k, i) => [k, `${i + 1} * (2 + 4 * apl)`]));
    const odd: string[] = [];
    for (const l of T.secondary.values()) for (const x of l) for (const c of (x.coins ?? []) as { expr?: string; line: number }[]) { const m = /^(\d+) \* \(2 \+ 4 \* apl\)$/.exec(c.expr ?? ''); if (m && Number(m[1]) > 6) odd.push(`${x.id} ${m[1]}`); }
    // Two Map Pieces together, sold in the Town Phase: no reward of the objective itself.
    expect(odd).toEqual(['sec.sun-drowned.treasure-map-piece-desert-ruin 10']);
  });
  it('rule.10-2.resolving-interactions (11189): the position first, then the AP, then the Check, and then the result', () => {
    const t = chimes().put('A1', 'chime1');
    const q = t.obj('chime1').sq, far = [...t.s.map.type.keys()].find((x) => t.gap(x, q) > 6 && t.s.map.type[x] === 0)!;
    t.put('A1', far).start('A1');
    expect([t.no(t.way('chime1', 'silence')) !== null, t.u('A1').ap]).toEqual([true, 3]);
    t.end().put('A1', 'chime1').set((s) => { s.units[0].acted = false; s.units[0].ap = 3; }).start('A1').set((s) => { s.units[0].ap = 0; });
    expect(t.no(t.way('chime1', 'silence'))).toMatch(/AP/);
    const u = chimes().put('A1', 'chime1').start('A1').dice([20, 20]), n = u.ev.length;
    u.act(u.way('chime1', 'silence')).free();
    const l = u.ev.slice(n), paid = at(l, (e) => e.t === 'ap' || e.t === 'spend' || e.t === 'act'), check = at(l, (e) => e.t === 'check' || e.t === 'roll'), gone = at(l, (e) => e.t === 'object' || e.t === 'removed' || e.t === 'remove');
    expect([u.u('A1').ap, !!u.obj('chime1').gone]).toEqual([2, true]);
    expect(paid, l.map((e) => e.t).join(' ')).toBeGreaterThanOrEqual(0);
    expect(check).toBeGreaterThan(paid);
    expect(gone, l.map((e) => e.t).join(' ')).toBeGreaterThan(check);
  });
  const CAVE = 'scn.undermarches-1', GLOOM = 'wea.undermarches.deep-gloom-and-condensation';
  it('rule.10-3.climate-3-undermarches-cavern-conditions-table (11963): one Cavern Condition by a 1d6 at the time of the weather, and none of the open sky', () => {
    const was = SCN.scenarios.get(CAVE);
    define(CAVE, {});
    const l = ['deep-gloom-and-condensation', 'quiet-still-and-dark', 'disorienting-echoes', 'minor-cave-tremors', 'stagnant-foul-air', 'phosphorescent-bloom'], seen = new Set<number>();
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(CAVE, { wea: 'roll', seed }), r = t.laid.filter((e) => e.t === 'roll' && e.why === 'Weather').map((e) => Number(e.r));
      expect(r).toHaveLength(1);
      expect(t.s.scen.wea).toBe(`wea.undermarches.${l[r[0] - 1]}`);
      expect(at(t.laid, (e) => e.t === 'weather')).toBeLessThan(at(t.laid, (e) => e.t === 'scenario' && e.k === 'rolloff'));
      seen.add(r[0]);
    }
    expect(seen.size).toBeGreaterThan(2);
    if (was) SCN.scenarios.set(CAVE, was); else SCN.scenarios.delete(CAVE);
  });
  it('rule.10-3.climate-3-undermarches-cavern-conditions-table (11963): the lighting of the scenario goes before that of the Condition, whose other effects stay', () => {
    const was = SCN.scenarios.get(CAVE), wea = SCN.weathers.get(GLOOM), own = rule({ on: [{ at: 'battleStart', if: "!scen('ownLight')", do: [{ op: 'zone', at: 'map', dark: 'normal' }] as Op[] }], mods: [{ q: 'av', v: 1, if: 'self.hero' }] });
    SCN.weathers.set(GLOOM, { id: GLOOM, rules: [own] });
    // The zone of Darkness that the Condition lays, and its rule, which holds in both cases.
    const go = (light: boolean): [number, number, number] => { define(CAVE, light ? { prepare: (a) => { a.s.scen.ownLight = 1; } } : {}); const t = scene(CAVE, { wea: GLOOM }), u = scene(CAVE, {}); return [t.s.zones.filter((z) => z.cells.length === t.s.map.type.length).length, t.s.global.filter((x) => x.r === own).length, sum(t.s, 'av', 0) - sum(u.s, 'av', 0)]; };
    expect([go(false), go(true)]).toEqual([[1, 1, 1], [0, 1, 1]]);
    if (was) SCN.scenarios.set(CAVE, was); else SCN.scenarios.delete(CAVE);
    if (wea) SCN.weathers.set(GLOOM, wea); else SCN.weathers.delete(GLOOM);
  });
});

describe('10.4 to 10.6: what the sections announce', () => {
  it('rule.10-4 (12009): 36 Core Scenarios, six for each Climate, and one of each six is marked [Intro]', () => {
    const l = core(), by = (c: string): Laid[] => l.filter((x) => x.climate === c);
    expect(l).toHaveLength(36);
    for (const c of climates()) { expect(by(c.id)).toHaveLength(6); expect(by(c.id).filter((x) => x.intro).map((x) => x.n)).toEqual([1]); }
  });
  it('rule.10-4 (12015): when the Victory Conditions name nobody, the higher total Coin Value wins, then the printed Tiebreaker, and then it is a draw', () => {
    const go = (a: number, b: number, tie: [number, number]): Scene => made({ rounds: 2, judge: { winner: () => null, tie: (_, x) => tie[x as 0 | 1] } }, { mode: 'pvpve' }).ops('A1', [{ op: 'coins', n: a, kind: 'loot' }, { op: 'coins', n: 2 }]).ops('B1', [{ op: 'coins', n: b }]).until(3);
    // The total counts every kind: 5 + 2 against 6.
    expect(go(5, 6, [0, 9]).end_).toMatchObject({ winner: 0, grade: 'win' });
    expect(go(5, 7, [0, 1]).end_).toMatchObject({ winner: 1, grade: 'win' });
    // A draw: nobody wins, and both keep what they have.
    expect(go(5, 7, [3, 3]).end_).toMatchObject({ winner: -1, grade: 'draw', coins: [7, 7] });
  });
  it('rule.10-4 (12009): a party that the Victory Conditions name wins with fewer Coins', () => {
    expect(made({ rounds: 2, judge: { winner: () => 1 } }, { mode: 'pvpve' }).ops('A1', [{ op: 'coins', n: 50 }]).until(3).end_).toMatchObject({ winner: 1, coins: [50, 0] });
  });
  it('rule.10-5 (14699): no rival party, a Pressure Clock in its place, and no word that makes it easier or harder', () => {
    const plain = made({ clock: undefined }), t = made({ clock: undefined }, { variants: ['easy', 'hard', 'clock:clock.swarm', 'noclock'] });
    expect([plain.s.parties[1], plain.s.units.some((u) => u.side === 1), !!plain.s.scen.clock]).toEqual([null, false, true]);
    expect([t.s.scen.clock, t.s.groups.length, t.s.units.map((u) => u.hpMax)]).toEqual([plain.s.scen.clock, plain.s.groups.length, plain.s.units.map((u) => u.hpMax)]);
    expect(t.s.rules).toEqual(made({}, { mode: 'pvpve' }).s.rules);
  });
  it('rule.10-5-1 (14705): 1 to 4 Heroes, and no Hireling for free', () => {
    SCN.scenarios.set(S, real!);
    const no = (size: number): string | null => planNo(db, { scenario: S, mode: 'pve', size, level: 1 });
    expect([1, 2, 3, 4].map(no)).toEqual([null, null, null, null]);
    expect([no(0), no(5)].every((x) => /1 to 4 Heroes/.test(x ?? ''))).toBe(true);
    for (const n of [1, 4]) expect(scene(S, { size: n }).s.units.filter((u) => u.side === 0).map((u) => u.kind)).toEqual(Array(n).fill('hero'));
    // They may still be brought.
    expect(with_(2, [{ id: 'x1', entry: 'hire.porter', name: 'Tam' }]).units.filter((u) => u.side === 0 && u.at === 'in').map((u) => u.kind)).toEqual(['hero', 'hero', 'hireling']);
  });
  it('rule.10-5-1 (14711): the standard party is 3 Heroes for one player, 2 each for two, 3 or 4 in all for three, and 1 each for four', () => {
    expect([1, 2, 3, 4].map(standardSplit)).toEqual([{ total: [3], each: 3 }, { total: [4], each: 2 }, { total: [3, 4] }, { total: [4], each: 1 }]);
    for (const n of [0, 5]) expect(() => standardSplit(n)).toThrow();
    SCN.scenarios.set(S, real!);
    expect(makePlan(db, { scenario: S, mode: 'pve' }).parties.map((p) => p.heroes.length)).toEqual(standardSplit(1).total);
  });
  it('rule.10-5-2 (14720): the eleven steps in their order, with one Secondary Objective, one Weather result, and for three Heroes 4 Resting Groups', () => {
    // Secondary Objectives of its own: whichever is rolled brings nothing along, so that the four Groups are those of the checklist.
    const sec = T.secondary.get('greenmark')!.map((x) => x.id as string), was = sec.map((id) => SCN.secondaries.get(id));
    for (const id of sec) SCN.secondaries.set(id, { id });
    try { for (let seed = 1; seed <= 3; seed++) {
      define(M, { clock: undefined, finalGroups: undefined, random: [{ at: 'g1' }, { at: 'g2' }, { at: 'g3' }], objects: () => [carry] });
      const { state: s, events: l } = begun(M, { size: 3, sec: [], wea: 'roll', seed });
      const o = [at(l, (e) => e.t === 'scenario' && e.k === 'secondary'), at(l, (e) => e.t === 'weather'), at(l, (e) => e.t === 'place' && e.name === 'Idol'), at(l, (e) => e.t === 'note' && e.k === 'groupMade'), lastAt(l, (e) => e.t === 'note' && e.k === 'groupMade'), at(l, (e) => e.t === 'roll' && e.why === 'Pressure Clock'), at(l, (e) => e.t === 'place' && e.how === 'deploy'), lastAt(l, (e) => e.t === 'place' && e.how === 'deploy'), at(l, (e) => e.t === 'initiative')];
      expect(o.every((x) => x >= 0), String(o)).toBe(true);
      expect([...o].sort((a, b) => a - b)).toEqual(o);
      expect([(s.scen.sec as string[]).length, l.filter((e) => e.t === 'weather').length, s.groups.length]).toEqual([1, 1, 4]);
      expect(l.filter((e) => e.t === 'note' && e.k === 'groupMade').every((e) => e.awake === false)).toBe(true);
      // Every Hero begins with all their HP and NRG.
      for (const h of s.parties[0]!.heroes) expect([s.units[h].hp, s.units[h].nrg]).toEqual([maxHp(s, s.units[h]), maxNrg(s, s.units[h])]);
    } } finally { sec.forEach((id, i) => { if (was[i]) SCN.secondaries.set(id, was[i]); else SCN.secondaries.delete(id); }); }
  });
  it('rule.10-5-3 (14738): the players choose any order, each activates once and spends at least 1 AP, and then the side passes to the phase that is left', () => {
    const order = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      define(M, {});
      const b = begun(M, { size: 3, seed });
      let s = b.state;
      const l = [...b.events], offered: number[] = [], went: number[] = [];
      for (let i = 0; i < 60 && s.round === 1 && !s.over; i++) {
        const q = s.ask!;
        let d;
        if (q.point === 'activate') { offered.push(q.options.length); d = { n: q.n, pick: [q.options[q.options.length - 1].id] }; }
        else if (q.point === 'act') {
          const u = s.units[q.u];
          if (went.includes(u.id)) d = { n: q.n, act: { k: 'end' as const } };
          else { expect(E.legal.check(s, { n: q.n, act: { k: 'end' } })).toMatch(/at least 1 AP/); went.push(u.id); d = { n: q.n, act: E.legal.declare(s, u.id, 'wait', [], undefined) }; }
        } else d = E.legal.fallback(s, q);
        const was = q.point === 'act' ? q.u : -1, r = E.step(s, d);
        s = r.state; l.push(...r.events);
        // What is not spent is kept for Reactions.
        if (was >= 0 && s.round === 1 && s.ask?.u !== was) expect(s.units[was].ap).toBe(2);
      }
      // The last one needs no question. Chosen from the end of the list each time: any order will do.
      expect(offered).toEqual([3, 2]);
      expect(went).toEqual([...s.parties[0]!.heroes].reverse());
      const ph = l.filter((e) => e.t === 'phase' && (e.k === 'party' || e.k === 'monster')).slice(0, 2).map((e) => e.k), pass = at(l, (e) => e.t === 'pass' && e.side === 0), mon = at(l, (e) => e.t === 'phase' && e.k === 'monster');
      expect([...ph].sort()).toEqual(['monster', 'party']);
      expect(pass > mon).toBe(ph[0] === 'monster');
      order.add(String(ph[0]));
    }
    expect(order.size).toBe(2);
  });
  it('rule.10-5-5 (14762): every Core Scenario prints its own Solo/Co-op Objective, so that none has to be converted, and the solo role is the printed one', () => {
    for (const x of core()) expect(field(String(x.id), 'Solo/Co-op Objective'), String(x.id)).not.toBe('');
    // 14777: nobody chooses a role, and nobody rolls for one.
    const t = made({ roles: { how: 'd2', names: ['Sealers', 'Openers'], pve: 'Openers' } });
    expect([t.j.role(0), t.laid.filter((e) => e.t === 'roll' && e.why === 'Role assignment').length]).toEqual(['Openers', 0]);
  });
  it('rule.10-5-5 (14773): a completed objective does not end the adventure before the extraction, and the round limit without it is a loss', () => {
    const def: Parameters<typeof define>[1] = { rounds: 3, objects: () => [carry], judge: { out: 'half', done: (j) => j.took('idol') === 0, ends: (j) => (j.took('idol') >= 0 ? 'The Idol is gone.' : null) } };
    const go = (): Scene => made(def, { size: 3 }).use('A1', 'idol').leave('A1');
    expect(go().end_).toBeNull();
    expect(go().leave('A2').end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(go().until(4).end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    // The same departure ends the competitive adventure at once.
    expect(made(def, { size: 3, mode: 'pvpve' }).use('A1', 'idol').leave('A1').end_).toMatchObject({ winner: 0 });
  });
  it('rule.10-5-5 (14775): what the opposing party would choose is Random Determination, and what it would gain has no effect', () => {
    const def: Parameters<typeof define>[1] = { choices: [{ key: 'where', title: 'Which camp?', who: 'loser', options: () => [{ id: 's1', label: 'North' }, { id: 's2', label: 'South' }] }] }, got = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) { const t = made(def, { seed }); expect(t.laid.filter((e) => e.t === 'rd' && e.why === 'Which camp?')).toHaveLength(1); got.add(String(t.s.scen.where)); }
    expect(got.size).toBe(2);
    // The winner's choice is the party's own.
    expect(made({ choices: [{ ...def.choices![0], who: 'winner' }] }).laid.some((e) => e.t === 'rd' && e.why === 'Which camp?')).toBe(false);
    expect(made({}).ops('A1', [{ op: 'coins', n: 9, to: 'rival' }]).coins(0)).toBe(0);
  });
  it('audit rule.10-5-5 (14775): Coins for the party that lost the Setup Roll-off go to nobody in solo play', () => {
    expect(made({}).ops('', [{ op: 'party', side: 'loser', do: [{ op: 'coins', n: 9 }] }]).coins(0)).toBe(0);
  });
  it('rule.10-5-6 (14781): Heroes, Monsters, Groups, and objectives follow 10.6, and the clock, extraction, and grades hold as well', () => {
    SCN.scenarios.set(S, real!);
    // (5 x Party Size x (4 + APL)) / 2, rounded down.
    const hp = (size: number, lvl: number): number => scene(S, { size, lvl }).u('boar').hpMax;
    expect([hp(1, 1), hp(4, 1), hp(2, 3)]).toEqual([12, 50, 35]);
    expect([1, 2, 3, 4].map((size) => scene(S, { size }).s.groups.filter((g) => g.x?.rnd).length)).toEqual([2, 3, 4, 4]);
    const t = scene(S);
    expect(t.s.scen.clock).toBe('clock.pursuit');
    t.clear().fell('boar', 'A1').use('A1', 'pelt').leave('A1');
    expect(t.end_).toMatchObject({ grade: 'major' });
  });
  it('rule.10-6 (14861): Party Size, APL, and all Heroes in play are three numbers, and a scenario may set its own', () => {
    const def: Parameters<typeof define>[1] = { finalGroups: undefined, random: [{ at: 'g1' }, { at: 'g2' }] };
    const t = made(def, { mode: 'pvpve', size: 3, lvl: [2, 5] });
    // 3 a party, (2 + 5) / 2 rounded down, and 6 Heroes in all for 5 Groups.
    expect([t.j.size, t.s.apl, t.s.groups.length]).toEqual([3, 3, 5]);
    expect(made(def, { size: 3, lvl: 2 }).s.groups).toHaveLength(4);
    expect(made({ ...def, finalGroups: 1 }, { mode: 'pvpve', size: 3 }).s.groups).toHaveLength(1);
  });
  it('rule.10-6-1.solo-and-cooperative-play (14873): one party of 1, 2, 3, or 4 Heroes', () => {
    for (const size of [1, 2, 3, 4]) { const t = made({}, { size }); expect([t.s.parties.filter(Boolean).length, t.s.parties[0]!.heroes.length]).toEqual([1, size]); }
    SCN.scenarios.set(S, real!);
    expect(() => makePlan(db, { scenario: S, mode: 'pve', size: 5 })).toThrow(/1 to 4 Heroes/);
  });
  it('rule.10-6-1.competitive-pvpve-play (14877): two parties of the same size, 1 to 4, and never of different sizes', () => {
    for (const size of [1, 2, 3, 4]) expect(made({}, { size, mode: 'pvpve' }).s.parties.map((p) => p!.heroes.length)).toEqual([size, size]);
    SCN.scenarios.set(S, real!);
    const ids = (db.raw as unknown as { heroes: { id: string }[] }).heroes.map((h) => h.id).filter((h) => h.startsWith('hero.basic.'));
    expect(() => makePlan(db, { scenario: S, mode: 'pvpve', size: 3, parties: [{ ids: ids.slice(0, 3) }, { ids: ids.slice(3, 5) }] } as never)).toThrow(/takes 3 Heroes, and the party has 2/);
    expect(planNo(db, { scenario: S, mode: 'pvpve', size: 5, level: 1 })).toMatch(/1 to 4 Heroes/);
  });
  it('rule.10-6-1.hirelings-and-summons (14888): they change neither the size, the APL, the Groups, the markers, nor the Heroes to extract', () => {
    const crew = [1, 2].map((i) => ({ id: `x${i}`, entry: 'hire.sellsword', name: `Blade ${i}` })), look = (s: State): unknown[] => [s.opts.size, s.apl, s.groups.length, s.objs.filter((o) => o.kind === 'stone').length, s.units.filter((u) => u.kind === 'monster').map((u) => [u.key, u.lvl, u.hpMax])];
    const own = with_(2), more = with_(2, crew);
    expect(more.units.filter((u) => u.kind === 'hireling')).toHaveLength(2);
    expect(look(more)).toEqual(look(own));
    // A Summon in play: still 2 Heroes, 1 of them to extract, and no more Minions for a reinforcement than for 3 Heroes.
    const t = made({ minionSwarm: true }, { size: 3 }).ops('A1', [{ op: 'summon', key: 'mon.summon.infernal-imp', at: 'self', within: 3 }] as Op[]);
    expect(t.s.units.filter((u) => u.kind === 'summon')).toHaveLength(1);
    expect([t.j.size, t.j.need, t.j.heroes(0).length, t.s.apl]).toEqual([3, 2, 3, 1]);
    t.ops('', [{ op: 'arrive', units: [{ m: 'mon.zombie', n: 2 }], at: 'edge:random', key: 'z' }] as Op[]);
    expect(t.s.units.filter((u) => u.key === 'mon.zombie')).toHaveLength(2);
  });
  it('rule.10-6-2 (14892): the same Hero has the same HP, NRG, and 3 AP each round, alone or among four', () => {
    const of = (n: number): number[] => { const s = with_(n), u = s.units[s.parties[0]!.heroes[0]]; return [u.apMax, u.hpMax, u.nrgMax, u.luckMax]; };
    expect(of(1)).toEqual(of(4));
    expect(of(1)[0]).toBe(3);
    for (const size of [1, 4]) { const t = made({}, { size }).start('A1').act('wait'); expect(t.u('A1').ap).toBe(2); expect(t.end().round().u('A1').ap).toBe(3); }
    // A Hireling keeps its printed AP, whatever the size.
    const ap = (n: number): number => with_(n, [{ id: 'x1', entry: 'hire.sellsword', name: 'Blade' }]).units.find((u) => u.kind === 'hireling')!.apMax;
    expect(ap(1)).toBe(ap(4));
  });
  it('rule.10-6-3 (14898): the APL decides which Monsters come, how strong they are, the tier of treasure, and the Coins', () => {
    SCN.scenarios.set(S, real!);
    expect(column('greenmark', 1, 2)).not.toEqual(column('greenmark', 9, 2));
    expect([1, 2, 3, 10].map(tierOf)).toEqual([1, 1, 2, 5]);
    // The Boar: APL + 1, from 3 to 7.
    expect([1, 4, 9].map((lvl) => scene(S, { lvl }).u('boar').lvl)).toEqual([3, 5, 7]);
    expect([1, 4].map((lvl) => made({}, { lvl }).j.coin)).toEqual([6, 18]);
  });
  it('rule.10-6-4.scenario-specific-monster-coin-value (14938): the multiple for LVL above the APL, and a price outside the scale as printed', () => {
    const cv = (m: string, lvl: number): number => { const t = made({ groups: () => [{ name: 'X', awake: true, units: [{ m, at: 's1', key: 'x' }] }] }, { lvl }); t.fell('x', 'A1'); return t.coins(); };
    // APL 3, 14 Coins: the Warden of LVL 3, the Sentinel of 4, the Broodmother of 5, and the Treant of 6.
    expect(['mon.antlered-warden', 'mon.observatory-sentinel', 'mon.broodmother-spider', 'mon.old-growth-treant'].map((m) => cv(m, 3))).toEqual([14, 28, 42, 56]);
    // 12193: the Toll Captain has the LVL of the APL and is worth twice the Coins. 12045: the Boar is worth nothing, for the Pelt pays.
    expect([cv('mon.toll-captain', 3), cv('mon.great-forest-boar', 3)]).toEqual([28, 0]);
  });
  it('rule.10-6-9 (14984): several markers that are alike are scaled in solo and cooperative play, unless the scenario says otherwise', () => {
    const n = (mode: 'pve' | 'pvpve', size: number, own = false): number => made({ objects: (a) => (own ? a.marks('s') : a.scaledMarks('s')).map((q) => ({ at: q, kind: 'stone', name: 'Standing Stone', primary: true })) }, { mode, size }).j.objs('stone').length, all = n('pvpve', 1);
    expect([1, 2, 4].map((x) => n('pve', x))).toEqual([Math.ceil(all / 4), Math.ceil(all / 2), all]);
    expect(n('pve', 1, true)).toBe(all);
  });
  it('rule.10-6-9.scope-of-objective-scaling (15000): optional chests and a unique objective are the same for one Hero as for four', () => {
    SCN.scenarios.set(S, real!);
    for (const size of [1, 2, 3, 4]) {
      const t = scene(S, { size });
      expect(t.j.objs('chest')).toHaveLength(3);
      t.clear().fell('boar', 'A1');
      expect(t.s.objs.filter((o) => o.key === 'pelt')).toHaveLength(1);
    }
  });
});

describe('where Groups and later Monsters stand', () => {
  const crowd = (n: number) => () => [{ mon: 'mon.zombie', n }];
  it('rule.10-6-5 (10.6.5, 13448): `each` gives its terms to the Groups that repeat it, and a numbered instruction is not copied', () => {
    // Nobody may stand east of the start of their own Group, which is the nearest of the three.
    const test = (s: State, q: number): boolean => { const w = s.map.w, m = (Object.values(s.scen.starts as number[])).sort((x, y) => Math.hypot((x % w) - (q % w), ((x - q) / w) | 0) - Math.hypot((y % w) - (q % w), ((y - q) / w) | 0))[0]; return q % w <= m % w; };
    const lay = (each: boolean | null): { east: boolean[]; at: number[][] } => {
      define(M, { finalGroups: 3, random: [{ ...(each ? { each: true as const } : {}), ...(each === null ? {} : { spot: { test } }), fixed: crowd(6) }], prepare: (a) => { a.s.scen.starts = ['g1', 'g2', 'g3'].map((k) => a.mark(k)); } });
      const t = scene(M, { mode: 'pve', size: 1 }), w = t.s.map.w, gs = t.s.groups.filter((g) => g.x?.rnd);
      return { east: gs.map((g, i) => g.units.some((x) => t.s.units[x].sq % w > (t.s.scen.starts as number[])[i] % w)), at: gs.map((g) => g.units.map((x) => t.s.units[x].sq)) };
    };
    expect(lay(true).east).toEqual([false, false, false]);
    // Not copied: Groups 2 and 3 stand where they would with no terms of the scenario at all. Each still keeps its mark's printed distance (RC531 7680:
    // "A placement distance given for a Group applies to each of its Monsters"), so Group 3, within 3" of a Chest (12243), need not reach east of its start.
    const own = lay(false);
    expect(own.east[0]).toBe(false);
    expect(own.east[1]).toBe(true);
    expect(own.at.slice(1)).toEqual(lay(null).at.slice(1));
  });
  it('7600, 13513: every Monster keeps the terms of its Group, as near to the start as they allow, and without terms or with a start that breaks them 3" is all that counts', () => {
    const at = (spot?: object): { t: Scene; x: number[]; m: number } => {
      define(M, { finalGroups: 1, random: [{ at: 'g1', fixed: crowd(6), ...(spot ? { spot: spot as never } : {}) }] });
      const t = scene(M, { mode: 'pve', size: 1 }), m = t.s.map.marks.g1[0];
      return { t, m, x: t.s.groups.find((g) => g.x?.rnd)!.units.map((i) => t.s.units[i].sq) };
    };
    const { m, x, t } = at(), w = t.s.map.w, col = (q: number): number => q % w;
    expect(x.some((q) => col(q) > col(m))).toBe(true);
    const west = at({ test: (_: State, q: number) => col(q) <= col(m) });
    expect(west.x).toHaveLength(6);
    expect(west.x.every((q) => col(q) <= col(m))).toBe(true);
    for (const q of west.x) expect(west.t.gap(q, m)).toBeLessThanOrEqual(6);
    expect(at({ test: (_: State, q: number) => col(q) > col(m) }).x).toEqual(x);
  });
  it('arrive `within: "adj"` (11037, 469, 935): the eight squares beside a Hero, none 2" higher, and with none free the nearest within 2"', () => {
    const go = (raise: (dx: number, dy: number) => boolean, within: unknown, n = 8): string[] => {
      define(M, { finalGroups: 0, random: [] });
      const t = scene(M, { mode: 'pve', size: 1 }).clear(true), w = t.s.map.w, h = t.s.map.h, c = (h >> 1) * w + (w >> 1);
      t.set((s) => { s.objs = []; const z = s.map.type.map(() => 0); s.map = { ...s.map, features: [], type: [...z], tags: [...z], elev: z.map((_, q) => (raise((q % w) - (c % w), ((q / w) | 0) - ((c / w) | 0)) ? 2 : 0)) } as never; }).put('A1', c);
      t.ops('A1', [{ op: 'arrive', key: 'z', units: [{ m: 'mon.dire-wolf', n }], at: 'self', within } as never]);
      return t.s.units.filter((u) => u.key === 'mon.dire-wolf' && u.at === 'in').map((u) => `${(u.sq % w) - (c % w)},${((u.sq / w) | 0) - ((c / w) | 0)}`).sort();
    };
    const ring = ['-1,-1', '-1,0', '-1,1', '0,-1', '0,1', '1,-1', '1,0', '1,1'].sort();
    // 11037: "If a Monster ... would be placed in an illegal space, place it in the nearest legal space instead." So the fifth to the eighth, for whom nothing within 1" is left, do not wait.
    expect(go(() => false, 1, 4)).toEqual(['-1,0', '0,-1', '0,1', '1,0']);
    expect(go(() => false, 1)).toHaveLength(8);
    expect(go(() => false, 'adj')).toEqual(ring);
    expect(go((dx) => dx === 1, 'adj', 5)).toEqual(ring.filter((q) => !q.startsWith('1,')));
    const [q] = go((dx, dy) => Math.max(Math.abs(dx), Math.abs(dy)) === 1, 'adj', 1);
    expect(q).toBeDefined();
    expect(() => C.addRule('fx.test.adj', 'fx.test.adj', { name: 'x', acts: [{ id: 'a', cost: {}, do: [{ op: 'arrive', units: [{ m: 'mon.zombie' }], at: 'edge:random', within: 'adj' }] }] })).toThrow(/adj/);
  });
});
