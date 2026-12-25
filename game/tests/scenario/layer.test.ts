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
import type { Op, RuleSpec } from '../../src/engine/types.ts';

const S = 'scn.greenmark-1', M = 'scn.greenmark-2', WOLF = 'mon.dire-wolf';
let real: ReturnType<typeof SCN.scenarios.get>;
beforeAll(async () => { await load('scn-greenmark-1', 'sec-greenmark', 'weather-1', 'gear'); real = SCN.scenarios.get(S); });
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
    const t = made({ groups: () => [{ name: 'Guardians', units: [1, 2].map((i) => ({ m: WOLF, at: 'none', key: `gd${i}`, place: { min: [['zone', 8]] as [string, number][] } })) }] }, { mode: 'pvpve' });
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
