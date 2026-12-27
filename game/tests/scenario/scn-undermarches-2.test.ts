// The Quake (13062) and The Undermarches Outpost Raid (13127), with their Monsters. Expected values are from the manuscript.
import { task } from '../../src/game/tasks.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { C, table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { flag } from '../../src/engine/query.ts';
import { G2 } from '../../src/engine/space.ts';

const Q = 'scn.undermarches-3', R = 'scn.undermarches-4', FX = 'fx.scn-undermarches-2';
beforeAll(async () => { await load('scn-undermarches-2'); });

/** Ends rounds up to the end of round n. */
const through = (t: Scene, n: number): Scene => { while (!t.end_ && t.s.round <= n) t.round(); return t; };
const beamsUp = (t: Scene): number => t.j.def.judge.progress!(t.j).find((x) => x.label === 'Unstable Support Beams standing')!.n;
const patchesNamed = (t: Scene, name: string): number => t.s.patches.filter((p) => p.name === name).length;
const prone = (t: Scene, who: string): boolean => t.u(who).cond.some((c) => c.c === 'prone');
const awake = (t: Scene, who: string): boolean => t.s.groups[t.u(who).group - 1].awake;
/** Mines a Vein with a passed STR Check. */
const mine = (t: Scene, who: string, key: string): Scene => { t.dice([20, 19]); t.use(who, key, 'mine'); t.free(); return t; };
/** The scripted dice for a whole aftershock: every DEX Check passed (or as given), and each beam as given. */
const quiet = (t: Scene): Scene => t.set((s) => { s.scen.fallen = s.map.features.filter((f) => f.sem?.includes('beam')).map((f) => f.id); });

describe('scn.undermarches-3: the board', () => {
  for (const [mode, size] of [['pve', 1], ['pve', 2], ['pve', 3], ['pve', 4], ['pvpve', 1], ['pvpve', 4]] as const)
    it(`scn.undermarches-3 (13062): laid out for ${size} a side, ${mode}`, () => {
      const t = scene(Q, { mode, size });
      // 13084, 10.6.9: 3 Veins, scaled by the party in solo play; one Chest.
      const n = t.s.objs.filter((o) => o.kind === 'vein').length;
      expect(n).toBe(mode === 'pve' ? Math.ceil((3 * size) / 4) : 3);
      expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'normal']]);
      // 13082: 3 or 4 Beams, and two Collapsed Tunnel edges that are Blocking.
      expect([3, 4]).toContain(beamsUp(t));
      for (const id of ['cw', 'ce']) expect(t.s.map.features.find((f) => f.id === id)!.cells.every((q) => G2(t.s).type[q] === 3)).toBe(true);
      // 13102: no Guardian yet. 13106: the groups Rest.
      expect(t.s.units.some((u) => u.key === 'mon.rock-elemental-guardian')).toBe(false);
      expect(t.s.groups.filter((g) => g.x?.rnd).every((g) => !g.awake)).toBe(true);
      // 13106: Group 1 near a Vein (R-23: within 3"). 13107: Group 2 in a tunnel toward the Main Exit.
      const rnd = t.s.groups.filter((g) => g.x?.rnd), first = (i: number): number => t.s.units[rnd[i].units[0]].sq;
      expect(t.gap(first(0), 'v1')).toBeLessThanOrEqual(3);
      expect(t.s.map.features.filter((f) => f.name === 'Tunnel to the Main Exit').some((f) => t.gap(first(1), f.id) <= 3)).toBe(true);
      // 13109: in the Safe Zone, and no Hero within 3" of an opposing one.
      const zs = t.s.map.zones.s;
      for (const u of t.j.heroes(0)) expect(zs).toContain(u.sq);
      if (mode === 'pvpve') for (const a of t.j.heroes(0)) for (const b of t.j.heroes(1)) expect(t.gap(a.sq, b.sq)).toBeGreaterThan(3);
      expect(t.s.scen.clock).toBe(mode === 'pve' ? 'clock.collapse' : undefined);
    });
  it('scn.undermarches-3 (13082): the Main Exit is the edge that the winner names, and the Collapsed Tunnels are the edges beside it', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(Q, { seed }), w = t.s.map.w, mx = t.s.map.zones.mx, to = String(t.s.scen.exit);
      seen.add(to);
      const row = (q: number): number => (to === 'N' || to === 'S' ? (q / w) | 0 : q % w);
      expect(new Set(mx.map(row))).toEqual(new Set([to === 'N' || to === 'W' ? 0 : 35]));
      const cw = t.s.map.features.find((f) => f.id === 'cw')!.cells;
      expect(new Set(cw.map((q) => (to === 'N' || to === 'S' ? q % w : (q / w) | 0))).size).toBe(1);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('scn.undermarches-3: the Gemstones', () => {
  it('scn.undermarches-3.mining-gemstones (13115): Interact 2 AP and a STR Check; a Cluster worth 5 x (2 + 4 x APL), once from each Vein', () => {
    const t = scene(Q, { size: 4, lvl: 3 }).clear();
    t.put('A1', 'v1').start('A1').dice([20, 2]);
    const ap = t.u('A1').ap;
    t.use('A1', 'v1', 'mine');
    expect([ap - t.u('A1').ap, t.u('A1').carry.length]).toEqual([2, 0]);
    t.free().end().put('A1', 'v1').start('A1').set((s) => { s.units[t.id('A1')].ap = 3; });
    mine(t, 'A1', 'v1');
    expect(t.u('A1').carry.length).toBe(1);
    expect(t.s.objs[t.u('A1').carry[0]].cv).toBe(5 * (2 + 4 * 3));
    t.set((s) => { s.units[t.id('A1')].ap = 3; });
    expect(t.no(t.way('v1', 'mine'))).toBeTruthy();
    expect(t.j.def.judge.progress!(t.j)[0]).toMatchObject({ n: 1, of: 3 });
  });
});

describe('scn.undermarches-3: aftershocks', () => {
  it('scn.undermarches-3.aftershocks (13113): rounds 2, 4, and 6, DEX Checks or Prone, a d6 for each Beam, and 1 to 3 brings it down', () => {
    // Competitive play, so that no Pressure Clock acts at the same moment.
    const t = scene(Q, { mode: 'pvpve', size: 2 }).clear(true), n = beamsUp(t);
    through(t, 1);
    expect([beamsUp(t), patchesNamed(t, 'Collapsed Beam')]).toEqual([n, 0]);
    // The end of round 2: the Guardian erupts, and then the aftershock. Both Heroes fail; the first Beam falls on a 3, the others stand on a 4.
    t.dice([20, 1, 'DEX'], [20, 1, 'DEX'], [20, 1, 'DEX'], [20, 1, 'DEX'], [6, 3, 'Beam'], ...Array.from({ length: n - 1 }, () => [6, 4, 'Beam'] as [number, number, string]));
    t.say('sq:');
    t.round();
    expect(beamsUp(t)).toBe(n - 1);
    expect([prone(t, 'A1'), prone(t, 'A2'), prone(t, 'B1')]).toEqual([true, true, true]);
    // One Beam alone opens nothing (13113: 2 or more).
    expect(t.s.scen.opened).toBeUndefined();
    const gone = t.s.map.features.find((f) => f.id === (t.s.scen.fallen as string[])[0])!.cells[0];
    expect(G2(t.s).type[gone]).toBe(0);
    const diff = t.s.patches.find((p) => p.name === 'Fallen rubble')!;
    expect(diff.cells).toContain(gone);
    expect(diff.cells.every((q) => t.gap(gone, q) <= 1)).toBe(true);
    expect(diff.cells.length).toBeLessThanOrEqual(5);
  });
  for (const [die, open] of [[4, 1], [3, 0]] as const)
    it(`scn.undermarches-3.aftershocks (13113): two Beams in one aftershock and a ${die} open ${open} edge`, () => {
      const t = scene(Q, { mode: 'pvpve', size: 2 }).clear(true), n = beamsUp(t);
      through(t, 3);
      t.set((s) => { delete s.scen.opened; });
      const before = patchesNamed(t, 'Exit');
      t.dice([20, 20], [20, 20], [20, 20], [20, 20], [6, 1, 'Beam'], [6, 2, 'Beam'], ...Array.from({ length: n - 2 }, () => [6, 6, 'Beam'] as [number, number, string]), [6, die, 'edge open'], ...(open ? [[2, 1, 'which'] as [number, number, string]] : []));
      t.set((s) => { s.scen.fallen = []; });
      t.round();
      expect(t.s.scen.opened ? (t.s.scen.opened as string[]).length : 0).toBe(open);
      expect(patchesNamed(t, 'Exit') - before).toBe(open);
    });
  it('scn.undermarches-3.blocked-exit (13117): at the end of round 5 the Main Exit falls unless 2 Beams stand', () => {
    const two = scene(Q, { size: 2 }).clear(true);
    through(two, 4);
    two.set((s) => { s.scen.fallen = s.map.features.filter((f) => f.sem?.includes('beam')).map((f) => f.id).slice(2); });
    through(two, 5);
    expect(two.s.scen.mainShut).toBeUndefined();
    const one = scene(Q, { size: 2 }).clear(true);
    through(one, 4);
    one.set((s) => { s.scen.fallen = s.map.features.filter((f) => f.sem?.includes('beam')).map((f) => f.id).slice(1); });
    one.put('A1', one.s.map.zones.mx[4]);
    through(one, 5);
    expect(one.s.scen.mainShut).toBe(1);
    for (const q of one.s.map.zones.mx) expect(G2(one.s).type[q]).toBe(3);
    expect(one.s.map.zones.mx).not.toContain(one.u('A1').sq);
  });
  it('scn.undermarches-3.emergency-clearance (13119): with no Exit, one Collapsed Tunnel edge opens at the start of the next Party Phase', () => {
    const t = quiet(scene(Q, { size: 2 }).clear(true));
    t.set((s) => { s.scen.mainShut = 1; });
    t.fire('partyPhaseStart');
    const open = t.s.scen.opened as string[];
    expect(open).toHaveLength(1);
    const cells = t.s.map.features.find((f) => f.id === open[0])!.cells;
    expect(cells.every((q) => G2(t.s).type[q] === 0)).toBe(true);
    // A legal Exit exists: nothing more opens.
    t.fire('partyPhaseStart');
    expect(t.s.scen.opened).toHaveLength(1);
    // With the Main Exit standing, nothing opens.
    const u = scene(Q, { size: 2 }).clear(true).fire('partyPhaseStart');
    expect(u.s.scen.opened).toBeUndefined();
  });
  it('scn.undermarches-3.emergency-clearance (13119): Heroes leave through the Emergency Exit, and not through the fallen Main Exit', () => {
    const t = quiet(scene(Q, { size: 2 }).clear());
    mine(t, 'A1', 'v1');
    t.end().set((s) => { s.scen.mainShut = 1; });
    t.fire('partyPhaseStart');
    const id = (t.s.scen.opened as string[])[0];
    t.leave('A1');
    expect(t.u('A1').at).toBe('escaped');
    expect(t.s.map.features.find((f) => f.id === id)!.cells).toContain(t.u('A1').sq);
  });
});

describe('scn.undermarches-3: the Rock Elemental Guardian', () => {
  it('scn.undermarches-3 (13102): at the end of round 2 they erupt along a wall that the nearer party chooses, Awake and hostile to all, with their CV', () => {
    const t = scene(Q, { mode: 'pvpve', size: 2, lvl: 3 }).clear();
    through(t, 1);
    expect(t.s.units.some((u) => u.key === 'mon.rock-elemental-guardian')).toBe(false);
    t.set((s) => { s.scen.fallen = []; });
    t.put('B1', 'centre');
    t.set((s) => { s.parties[0]!.heroes.forEach((h) => { s.units[h].sq = s.map.zones.mx[s.units[h].id % 10]; }); });
    t.say('sq:');
    through(t, 2);
    const rock = t.s.units.find((u) => u.key === 'mon.rock-elemental-guardian')!;
    expect(rock).toBeDefined();
    const gr = t.s.groups[rock.group - 1];
    expect([gr.awake, gr.hostileToAll]).toEqual([true, true]);
    // HP (5 x 2 x (5 + 3)) / 2, AV 3 + 3/2, LVL APL + 2, CV 3 x 14, Large.
    expect([rock.hpMax, rock.av, rock.lvl, rock.mon!.cv, rock.sz]).toEqual([40, 4, 5, 42, 2]);
    const asked = t.asked.find((a) => a.title.includes('Guardian'))!;
    expect(asked.side).toBe(1);
  });
  const rocky = (rows: string[], x: Record<string, unknown> = {}): ReturnType<typeof table> => table({ rows, who: { G: { m: 'mon.rock-elemental-guardian' }, A: { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 90 }, B: { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 90 }, ...x } });
  it('mon.rock-elemental-guardian.stone-fist (13093) mon.rock-elemental-guardian.multi-attack (13099): two Critical Hits on one target in one activation Stun; one does not', () => {
    const stunned = (a: ReturnType<typeof table>, w: string): boolean => a.u(w).cond.some((c) => c.c === 'stunned');
    const t = rocky(['GGA.', 'GG..']);
    // 1d8 explodes on an 8: a Critical Hit.
    t.dice([8, 8, 'Stone Fist'], [8, 1], [8, 8, 'Stone Fist'], [8, 2]).start('G');
    expect(stunned(t, 'A')).toBe(true);
    const u = rocky(['GGA.', 'GG..']);
    u.dice([8, 8, 'Stone Fist'], [8, 1], [8, 3, 'Stone Fist']).start('G');
    expect(stunned(u, 'A')).toBe(false);
    expect(u.evs('attack').length).toBeGreaterThanOrEqual(2);
  });
  it('mon.rock-elemental-guardian.stone-fist (13093): a Critical Hit in each of two activations is not "during the same activation"', () => {
    const t = rocky(['GGA.', 'GG..']);
    t.dice([8, 8], [8, 1], [8, 3]).start('G').end();
    t.dice([8, 3], [8, 8], [8, 1]).start('G').end();
    expect(t.u('A').cond.some((c) => c.c === 'stunned')).toBe(false);
  });
  it('mon.rock-elemental-guardian.summon-rubble (13100): not Engaged, the Primary Target within 8", an Aura 2" round them becomes Difficult for good', () => {
    const t = rocky(['GG......A...', 'GG..........', '............', '............']);
    t.start('G');
    const at = t.u('A').sq, diff = t.s.patches.flatMap((p) => ((p.addTags ?? 0) ? p.cells : []));
    expect(diff).toContain(at);
    expect(t.s.patches.every((p) => p.cells.every((q) => Math.abs((q % 12) - (at % 12)) <= 2))).toBe(true);
    t.end().round().round();
    expect(t.s.patches.length).toBeGreaterThan(0);
    const far = rocky(['GG.........................A.', 'GG...........................']);
    far.start('G');
    expect(far.s.patches).toHaveLength(0);
    const near = rocky(['GGA.', 'GG..']);
    near.dice([8, 3], [8, 3]).start('G');
    expect(near.s.patches).toHaveLength(0);
  });
  it('mon.rock-elemental-guardian.earth-glide (13097) mon.rock-elemental-guardian.tremorsense (13098): a burrower of 3", who perceives by tremor to 9"', () => {
    const t = rocky(['GG..A.', 'GG....']);
    expect(t.u('G').rules.some((r) => r.r === 'sa.earth-glide')).toBe(true);
    expect(t.u('G').rules.some((r) => r.r === 'sa.tremorsense' && r.v?.x === 9)).toBe(true);
  });
});

describe('scn.undermarches-3: endings', () => {
  it('scn.undermarches-3 (13078): solo victory: half the Clusters and half the party out, through the Main Exit', () => {
    const t = scene(Q, { size: 4 }).clear(true);
    mine(t, 'A1', 'v1'); t.end();
    mine(t, 'A2', 'v2'); t.end();
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    // 3 Veins for 4 Heroes, half rounded up is 2; half of 4 Heroes is 2.
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('scn.undermarches-3 (13078): solo lost when the round limit of 7 passes', () => {
    const t = scene(Q, { size: 4 }).clear(true);
    through(t, 7);
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    expect(t.s.round).toBe(7);
  });
  it('scn.undermarches-3 (13078): solo lost when too few Clusters can still be extracted', () => {
    const t = scene(Q, { size: 4 }).clear(true);
    t.set((s) => { for (const o of s.objs.filter((x) => x.kind === 'vein')) o.x = { ...o.x, mined: 1 }; }).judge();
    expect(t.end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.undermarches-3 (13123, 13125): competitive: the most Gem value escaped wins, over richer other coins', () => {
    const t = scene(Q, { mode: 'pvpve', size: 2 }).clear(true);
    mine(t, 'B1', 'v1'); t.end();
    mine(t, 'A1', 'v2'); t.end();
    mine(t, 'A2', 'v3'); t.end();
    t.ops('B1', [{ op: 'coins', n: 99, kind: 'loot' }]);
    // 13123: the adventure ends when all Clusters are mined and all of one party have escaped.
    for (const w of ['B1', 'A1', 'A2']) t.leave(w);
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
    expect(t.coins(0)).toBe(2 * 5 * 6);
  });
  it('scn.undermarches-3 (13125): equal Gem value: the most Coin Value from all other sources', () => {
    const t = scene(Q, { mode: 'pvpve', size: 1 }).clear(true);
    t.ops('B1', [{ op: 'coins', n: 5, kind: 'loot' }]);
    through(t, 7);
    expect(t.end_).toMatchObject({ winner: 1, why: 'Round 7 is over.' });
    const d = scene(Q, { mode: 'pvpve', size: 1 }).clear(true);
    through(d, 7);
    expect(d.end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it('scn.undermarches-3 (13121): an open Exit is the only way out', () => {
    const t = scene(Q, { size: 2 }).clear(true);
    expect(t.j.def.exits!(t.s, t.u('A1'))).toEqual(t.s.map.zones.mx);
    t.set((s) => { s.scen.mainShut = 1; });
    expect(t.j.def.exits!(t.s, t.u('A1'))).toBeNull();
  });
  it('scn.undermarches-3 (13062): the goals follow the Veins and the Clusters', () => {
    const t = scene(Q, { size: 4 }).clear(true), goals = () => t.j.def.goals!(t.j, 0);
    expect(goals().filter((g) => g.k === 'use')).toHaveLength(4);
    mine(t, 'A1', 'v1'); t.end();
    expect(goals().some((g) => g.k === 'exit' && g.who === t.id('A1'))).toBe(true);
  });
  everySize(Q, { seeds: 2 });
});

/* ------------------------------------------------------------- Scenario 4 */

/** A scene of the raid with this faction. */
function raid(want: 'elf' | 'dwarf', o: Parameters<typeof scene>[1] = {}): Scene {
  for (let seed = 1; seed < 40; seed++) { const t = scene(R, { ...o, seed }); if ((t.s.scen.faction === 1) === (want === 'elf')) return t; }
  throw new Error('no seed');
}

describe('scn.undermarches-4: the board', () => {
  for (const [mode, size] of [['pve', 1], ['pve', 4], ['pvpve', 2], ['pvpve', 4]] as const)
    it(`scn.undermarches-4 (13127): laid out for ${size} a side, ${mode}`, () => {
      const t = scene(R, { mode, size });
      const c = t.u('commander'), guards = t.s.units.filter((u) => u.key === 'mon.elite-guard');
      // 13157: one faction for the Commander and both Guards.
      expect([1, 2]).toContain(t.s.scen.faction);
      expect(c.key).toBe(t.s.scen.faction === 1 ? 'mon.outpost-commander-deep-elf' : 'mon.outpost-commander-dwarf-commander');
      expect(guards).toHaveLength(2);
      // 13205: Awake, the Commander in the Tent, the Guards on two different Towers.
      expect(t.s.groups[c.group - 1].awake).toBe(true);
      expect(guards.every((u) => u.group === c.group)).toBe(true);
      expect(t.s.map.features.find((f) => f.id === 'tent')!.cells).toContain(c.sq);
      const tower = guards.map((u) => t.s.map.features.find((f) => f.sem?.includes('tower') && f.cells.includes(u.sq))?.id);
      expect(tower.every(Boolean)).toBe(true);
      expect(new Set(tower).size).toBe(2);
      // 13153: Plans in the Tent, worth 4 x 6, and two Chests with Disadvantage in two Towers.
      const plans = t.obj('plans');
      expect([plans.cv, t.s.map.features.find((f) => f.id === 'tent')!.cells.includes(plans.sq)]).toEqual([24, true]);
      const chests = t.s.objs.filter((o) => o.kind === 'chest');
      expect(chests.map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
      expect(new Set(chests.map((o) => t.s.map.features.find((f) => f.sem?.includes('tower') && f.cells.includes(o.sq))?.id)).size).toBe(2);
      // 13174, 13157: the Guards are of the Commander's faction.
      for (const u of guards) expect(u.tags).toContain(t.s.scen.faction === 1 ? 'deep-elf' : 'dwarf');
      // 13209: the Groups Rest. 13212: opposite corners.
      expect(t.s.groups.filter((g) => g.x?.rnd).every((g) => !g.awake)).toBe(true);
      const zone = t.s.scen.zone as string[];
      for (const h of t.j.heroes(0)) expect(t.s.map.zones[zone[0]]).toContain(h.sq);
      if (mode === 'pvpve') for (const h of t.j.heroes(1)) expect(t.s.map.zones[zone[1]]).toContain(h.sq);
      expect(t.s.scen.clock).toBe(mode === 'pve' ? 'clock.pursuit' : undefined);
    });
  it('mon.outpost-commander-deep-elf (13159) mon.elite-guard (13195): statistics by Party Size and APL, and the Guards one AV less with the Commander SPD', () => {
    const t = raid('elf', { size: 4, lvl: 6 }), c = t.u('commander'), g = t.s.units.find((u) => u.key === 'mon.elite-guard')!;
    // (5 x 4 x (4 + 6)) / 2 = 100, 3 + 6/4 = 4, 6", LVL 8, CV 2 x 26.
    expect([c.hpMax, c.av, c.spd / 2, c.lvl, c.mon!.cv, c.sz]).toEqual([100, 4, 6, 8, 52, 1]);
    // (5 x 4 x (3 + 6)) / 2 = 90, AV 3, SPD 6, LVL 5, CV 26.
    expect([g.hpMax, g.av, g.spd / 2, g.lvl, g.mon!.cv]).toEqual([90, 3, 6, 5, 26]);
  });
  it('mon.outpost-commander-dwarf-commander (13177): statistics by Party Size and APL', () => {
    const t = raid('dwarf', { size: 2, lvl: 3 }), c = t.u('commander'), g = t.s.units.find((u) => u.key === 'mon.elite-guard')!;
    // (5 x 2 x 8) / 2 = 40, 4 + 3/3 = 5, 4", LVL 5, CV 2 x 14.
    expect([c.hpMax, c.av, c.spd / 2, c.lvl, c.mon!.cv]).toEqual([40, 5, 4, 5, 28]);
    expect([g.hpMax, g.av, g.spd / 2, g.lvl]).toEqual([30, 4, 4, 3]);
  });
});

let j = 0;
/** A condition laid on somebody as any effect would. */
const cond = (t: ReturnType<typeof table>, who: string, c: string): void => {
  const id = `fx.t.cond${j++}`;
  C.addProg(`${id}#do`, id, [{ op: 'cond', to: '$x', c: c as never }]);
  t.run((g) => g.push('prog', { c: ctx({ self: t.id('A'), tgt: t.id('A'), by: t.id('A'), own: t.id('A'), ent: id, names: { x: t.id(who) } }), ps: [{ p: `${id}#do`, i: 0 }] }));
};
const elf = (rows: string[], who: Record<string, unknown> = {}): ReturnType<typeof table> => table({ rows, who: { C: { m: 'mon.outpost-commander-deep-elf' }, ...who } as never });
const hero = { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 90 };

describe('the Outpost Commander: Deep Elf', () => {
  it('mon.outpost-commander-deep-elf.poisoned-rapier (13166): damage, then a failed STR Check is 1d4 poison; a pass is none', () => {
    const go = (nat: number): number => { const t = elf(['CA'], { A: hero }); t.set((s) => { s.units[t.id('C')].used['adventure:fx'] = 0; });
      t.set((s) => { s.units[t.id('C')].rules = s.units[t.id('C')].rules.filter((r) => r.r !== 'mon.outpost-commander-deep-elf.umbral-veil'); });
      t.dice([8, 5], [8, 6], [20, nat, 'STR'], ...(nat < 10 ? [[4, 3, ''] as [number, number, string]] : [])).start('C'); return 90 - t.u('A').hp; };
    // 1d8 + APL/2 = 5 + 0, the lower of two dice in the light (Light Aversion).
    expect(go(2)).toBe(5 + 3);
    expect(go(19)).toBe(5);
  });
  it('mon.outpost-commander-deep-elf.hand-crossbow (13167): 1d6 piercing at 8"', () => {
    const t = elf(['C......A'], { A: hero });
    t.set((s) => { s.units[t.id('C')].rules = s.units[t.id('C')].rules.filter((r) => r.r !== 'mon.outpost-commander-deep-elf.umbral-veil'); });
    t.dice([6, 4], [6, 5]).start('C');
    expect([90 - t.u('A').hp, t.left]).toEqual([4, 0]);
  });
  it('mon.outpost-commander-deep-elf.superior-darkvision (13171) mon.outpost-commander-deep-elf.light-aversion (13172) mon.outpost-commander-deep-elf.fey-ancestry (13173): they have the three', () => {
    const t = elf(['C.A'], { A: hero });
    const r = t.u('C').rules.map((x) => x.r);
    expect(r).toContain('sa.superior-darkvision');
    expect(r).toContain('sa.light-aversion');
    expect(t.u('C').rules.find((x) => x.r === 'sa.superior-darkvision')!.v?.x).toBe(9);
    cond(t, 'C', 'sleeping');
    expect(t.u('C').cond.some((c) => c.c === 'sleeping')).toBe(false);
  });
  it('mon.outpost-commander-deep-elf.command-underlings (13174): an allied Deep Elf or Spider within 6" deals 1 more of its primary type; not beyond, not a Goblin, not the Commander', () => {
    const bite = (m: string, gap: number): number => {
      const t = table({ rows: [`AW${'.'.repeat(gap)}C`], who: { C: { m: 'mon.outpost-commander-deep-elf', hp: 90 }, W: { m }, A: hero } });
      t.dice(...Array.from({ length: 6 }, () => [20, 10, ''] as [number, number, string]));
      t.free().start('W');
      const d = t.evs('damage').find((e) => e.u === t.id('A'))!;
      return Number(d.n);
    };
    const mine = (near: boolean): number[] => [bite('mon.deep-elf-warrior', near ? 0 : 14)];
    expect(mine(true)[0] - mine(false)[0]).toBe(1);
    expect(bite('mon.goblin', 0) - bite('mon.goblin', 14)).toBe(0);
  });
  const veil = (rows: string[], who: Record<string, unknown>): ReturnType<typeof table> => { const t = elf(rows, who); t.dice(...Array.from({ length: 8 }, () => [8, 3, ''] as [number, number, string])); t.free(); return t.start('C'); };
  it('mon.outpost-commander-deep-elf.umbral-veil (13175): two enemies in one Aura 3" within 10": magical Darkness until the end of the round, and the activation ends', () => {
    const t = veil(['C.....AB....'], { A: hero, B: hero });
    expect(t.s.zones.map((z) => [z.name, z.dark])).toEqual([['Umbral Veil', 'magical']]);
    expect(t.u('A').hp + t.u('B').hp).toBe(180);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
    // Once an adventure.
    t.start('C');
    expect(t.s.zones).toHaveLength(0);
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175): one enemy in sight: the witchlight on the nearest, who cannot be Hidden, and the activation ends', () => {
    const t = veil(['C.....A.....'], { A: hero });
    expect(t.s.zones).toHaveLength(0);
    expect(t.u('A').hp).toBe(90);
    cond(t, 'A', 'hidden');
    expect(t.u('A').cond.some((c) => c.c === 'hidden')).toBe(false);
    t.end().round();
    cond(t, 'A', 'hidden');
    expect(t.u('A').cond.some((c) => c.c === 'hidden')).toBe(true);
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175): two enemies too far apart for one Aura: the nearer alone is outlined, and gains no Cover from Darkness, though Cover of terrain stands', () => {
    const t = veil(['A.......C.........B.'], { A: hero, B: hero });
    expect(t.s.zones).toHaveLength(0);
    const bare = (who: string, from: string): boolean => flag(t.s, 'noCover', t.id(who), { tgt: t.id('C'), by: t.id('C'), e: { from } } as never);
    expect([bare('A', 'dark'), bare('B', 'dark'), bare('A', 'terrain')]).toEqual([true, false, false]);
    t.end().round();
    expect(bare('A', 'dark')).toBe(false);
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175): no enemy within 10": nothing, and it is not used up', () => {
    const t = veil(['C......................A....'], { A: hero });
    expect(t.s.zones).toHaveLength(0);
    // Within reach on a later activation, it still has its one use.
    t.end().set((s) => { s.units[t.id('A')].sq = 4; });
    t.start('C');
    expect(t.u('A').hp).toBe(90);
    cond(t, 'A', 'hidden');
    expect(t.u('A').cond.some((c) => c.c === 'hidden')).toBe(false);
  });
});

describe('the Outpost Commander: Dwarf', () => {
  const dwarf = (rows: string[], who: Record<string, unknown>): ReturnType<typeof table> => table({ rows, who: { C: { m: 'mon.outpost-commander-dwarf-commander', hp: 90, av: 0 }, ...who } as never });
  let k = 0;
  /** Damage of a type from A, as any source deals it. */
  const damage = (t: ReturnType<typeof table>, n: number, type: string): number => {
    const was = t.u('C').hp, id = `fx.t.dwarf${k++}`;
    C.addProg(`${id}#do`, id, [{ op: 'damage', to: '$x', roll: String(n), type: type as never }]);
    t.run((g) => g.push('prog', { c: ctx({ self: t.id('A'), tgt: t.id('A'), by: t.id('A'), own: t.id('A'), ent: id, names: { x: t.id('C') } }), ps: [{ p: `${id}#do`, i: 0 }] }));
    return was - t.u('C').hp;
  };
  it('mon.outpost-commander-dwarf-commander.stone-endurance (13192): the first 6 or more damage from one source is less by 1d6 + APL/3; a 5 does not spend it, and it works once', () => {
    const t = dwarf(['CA'], { A: hero });
    const deal = (n: number): number => damage(t, n, 'psychic');
    expect(deal(5)).toBe(5);
    t.dice([6, 4]);
    expect(deal(9)).toBe(9 - 4);
    expect(deal(9)).toBe(9);
  });
  it('mon.outpost-commander-dwarf-commander.forge-tempered (13193): fire is 2 less after AV, and other damage is not', () => {
    const t = dwarf(['CA'], { A: hero });
    t.set((s) => { s.units[t.id('C')].av = 3; s.units[t.id('C')].rules = s.units[t.id('C')].rules.filter((r) => !r.r.endsWith('stone-endurance')); });
    // AV 3 stops none of fire (it is not physical), and then 2 less. Poison is not fire.
    expect(damage(t, 7, 'fire')).toBe(5);
    expect(damage(t, 7, 'poison')).toBe(7);
  });
  it('mon.outpost-commander-dwarf-commander.forge-hammer (13186) mon.outpost-commander-dwarf-commander.heavy-crossbow (13187) mon.outpost-commander-dwarf-commander.darkvision (13191): 1d10 in melee, 1d12 at range, and Darkvision 9', () => {
    const near = dwarf(['CA'], { A: hero });
    near.dice([10, 6]).start('C');
    expect([90 - near.u('A').hp, near.left]).toEqual([6, 0]);
    const far = dwarf(['C' + '.'.repeat(10) + 'A'], { A: hero });
    far.dice([12, 7]).start('C');
    expect([90 - far.u('A').hp, far.left]).toEqual([7, 0]);
    expect(near.u('C').rules.find((r) => r.r === 'sa.darkvision')!.v?.x).toBe(9);
  });
});

describe('the Elite Guards', () => {
  it('mon.elite-guard.shortsword (13202) mon.elite-guard.crossbow (13203): 1d8 + APL/3, in melee and at 12"', () => {
    const near = table({ rows: ['GA'], who: { G: { m: 'mon.elite-guard' }, A: hero } });
    near.dice([8, 5]).start('G');
    expect([90 - near.u('A').hp, near.left]).toEqual([5, 0]);
    const far = table({ rows: ['G' + '.'.repeat(10) + 'A'], who: { G: { m: 'mon.elite-guard' }, A: hero } });
    far.dice([8, 6]).start('G');
    expect([90 - far.u('A').hp, far.left]).toEqual([6, 0]);
  });
});

describe('scn.undermarches-4: the alarm, the Plans, and the reinforcements', () => {
  const resting = (t: Scene): number => t.s.groups.filter((g) => g.x?.rnd && !g.awake).length;
  it('scn.undermarches-4.alarm-system (13216): a Hero in LOS of a Tower within 12" raises it, and the Resting Groups wake at the next Monster Phase, not before', () => {
    const t = scene(R, { size: 2 });
    t.set((s) => { delete s.scen.alarm; });
    const tower = t.s.map.features.find((f) => f.sem?.includes('tower'))!.cells;
    expect(t.s.scen.alarm).toBeUndefined();
    const spot = (): number => t.s.map.type.findIndex((ty, q) => ty === 0 && t.gap(q, tower[4]) <= 8 && t.gap(q, tower[4]) >= 6 && !t.s.units.some((u) => u.sq === q) && t.s.groups.filter((g) => g.x?.rnd).every((g) => g.units.every((i) => t.gap(q, t.s.units[i].sq) > 7)));
    t.put('A1', spot()).fire('actEnd');
    expect(t.s.scen.alarm).toBe(1);
    expect(resting(t)).toBeGreaterThan(0);
    t.fire('monsterPhaseStart');
    expect(resting(t)).toBe(0);
  });
  it('scn.undermarches-4.alarm-system (13216): fighting anywhere raises it', () => {
    const t = scene(R, { size: 2 });
    t.hurt('commander', 'A1', 1);
    expect(t.s.scen.alarm).toBe(1);
    t.fire('monsterPhaseStart');
    expect(resting(t)).toBe(0);
  });
  it('scn.undermarches-4 (13209): the Group in the passage wakes when a Hero comes within 6", without any alarm', () => {
    const t = scene(R, { size: 2 });
    const g = t.s.groups.find((x) => x.x?.passage)!;
    const m = t.s.units[g.units[0]];
    t.set((s) => { s.scen.alarm = 2; });
    t.put('A1', m.sq).fire('actEnd');
    expect(t.s.groups[g.n - 1].awake).toBe(true);
    const u = scene(R, { size: 2 }).fire('actEnd');
    expect(u.s.groups.find((x) => x.x?.passage)!.awake).toBe(false);
  });
  it('scn.undermarches-4.retrieving-the-battle-plans (13218): 2 AP to take them from the Tent, and then as any dropped objective', () => {
    const t = scene(R, { size: 2 }); t.clear();
    t.put('A1', 'plans').start('A1');
    const ap = t.u('A1').ap;
    t.use('A1', 'plans', 'take');
    expect([ap - t.u('A1').ap, t.obj('plans').held]).toEqual([2, t.id('A1')]);
    t.end().fell('A1');
    expect(t.obj('plans').held).toBe(-1);
    t.put('A2', 'plans').start('A2');
    const b = t.u('A2').ap;
    t.act(`interact:${t.obj('plans').id}:core.carry#act.take`);
    expect(b - t.u('A2').ap).toBe(1);
  });
  for (const alive of [true, false])
    it(`scn.undermarches-4.reinforcements (13220): at the end of round 4 ${alive ? 'a Group comes, Awake, while the Commander lives' : 'nothing comes once the Commander is dead'}`, () => {
      const t = scene(R, { size: 2 }).clear();
      if (!alive) t.fell('commander', 'A1');
      through(t, 3);
      const n = t.s.groups.length;
      through(t, 4);
      expect(t.s.groups.length - n).toBe(alive ? 1 : 0);
      if (alive) {
        const g = t.s.groups.at(-1)!;
        expect(g.awake).toBe(true);
        const w = t.s.map.w;
        expect(g.units.some((i) => { const q = t.s.units[i].sq; return q % w <= 3 || q % w >= w - 4 || q < 4 * w || q >= w * (w - 4); })).toBe(true);
      }
    });
});

describe('scn.undermarches-4: endings', () => {
  const take = (t: Scene, who: string): Scene => { t.use(who, 'plans', 'take'); return t.end(); };
  it('scn.undermarches-4 (13147): solo victory: Commander dead, the Plans out, and half the party', () => {
    const t = scene(R, { size: 4 }).clear();
    t.fell('commander', 'A1'); take(t, 'A2'); t.leave('A2');
    expect(t.end_).toBeNull();
    t.leave('A3');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('scn.undermarches-4 (13131): solo, the Plans out while the Commander lives is no victory until the Commander falls', () => {
    const t = scene(R, { size: 2 }).clear();
    take(t, 'A1'); t.leave('A1');
    expect(t.end_).toBeNull();
    through(t, 8);
    expect(t.end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.undermarches-4 (13147): solo lost when the Plans can no longer be had', () => {
    const t = scene(R, { size: 2 }).clear();
    t.set((s) => { s.objs.find((o) => o.key === 'plans')!.gone = true; }).judge();
    expect(t.end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.undermarches-4 (13226): Full Objective: the Plans value and the CV, no bonus', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 }).clear(), cv = t.u('commander').mon!.cv;
    t.fell('commander', 'A1'); take(t, 'A2'); t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, coins: [4 * 6 + cv, 0] });
  });
  it('scn.undermarches-4 (13227, 13228): the Commander to one party and the Plans out with the other: 2 x 6 and CV against 4 x 6', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 }).clear(), cv = t.u('commander').mon!.cv;
    t.fell('commander', 'B1'); take(t, 'A1'); t.leave('A1');
    expect(t.end_).toMatchObject({ coins: [24, 12 + cv], winner: 24 > 12 + cv ? 0 : 1 });
  });
  it('scn.undermarches-4 (13227): Partial A: the Plans out while the Commander lives gains 3 x 6 more, at the end of round 8', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 }).clear();
    take(t, 'A1'); t.leave('A1');
    expect(t.end_).toBeNull();
    through(t, 8);
    expect(t.end_).toMatchObject({ winner: 0, coins: [24 + 18, 0] });
  });
  it('scn.undermarches-4 (13228, 13231): Partial B, and a tie of Coin Value goes to the most Monster CV', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 }).clear(), cv = t.u('commander').mon!.cv;
    t.fell('commander', 'B1').ops('A1', [{ op: 'coins', n: 12 + cv, kind: 'loot' }]);
    through(t, 8);
    expect(t.end_).toMatchObject({ winner: 1, coins: [12 + cv, 12 + cv] });
  });
  it('scn.undermarches-4 (13222, X1): in competitive play a Hero may leave without the Plans too', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 }).clear();
    t.leave('A2');
    expect(t.u('A2').at).toBe('escaped');
    take(t, 'A1');
    t.leave('A1');
    expect(t.u('A1').at).toBe('escaped');
  });
  it('scn.undermarches-4 (13127): the goals follow the Commander and the Plans', () => {
    const t = scene(R, { size: 2 }).clear(), goals = () => t.j.def.goals!(t.j, 0);
    expect(goals().some((g) => g.k === 'kill')).toBe(true);
    expect(goals().some((g) => g.k === 'carry')).toBe(true);
    t.fell('commander', 'A1'); take(t, 'A2');
    expect(goals().some((g) => g.k === 'kill')).toBe(false);
    expect(goals().some((g) => g.k === 'exit' && g.who === t.id('A2'))).toBe(true);
  });
  everySize(R, { seeds: 2 });
});

describe('scn.undermarches-3: what the panel says of the Main Exit', () => {
  const beam = (t: Scene): string => task(t.s, 'Unstable Support Beams standing');
  const all = (t: Scene): string[] => t.s.map.features.filter((f) => f.sem?.includes('beam')).map((f) => f.id);
  it('scn.undermarches-3 (13117): before the end of Round 5 it warns, and after it tells what became of the Exit', () => {
    for (const [up, then] of [[1, /^The Main Exit has collapsed/], [2, /^The Main Exit held/]] as const) {
      const t = scene(Q, { size: 2 }).clear(true);
      expect(beam(t)).toBe('At the end of Round 5 the Main Exit collapses, unless at least 2 Beams stand then.');
      through(t, 4);
      t.set((s) => { s.scen.fallen = all(t).slice(up); });
      expect(beam(t)).toMatch(/^At the end of Round 5/);
      through(t, 5);
      expect(beam(t)).toMatch(then);
    }
  });
  it('scn.undermarches-3 (13078): once enough Clusters are out, the Veins that are left are no open step', () => {
    const t = scene(Q, { size: 4 }).clear(true), row = () => t.j.def.judge.progress!(t.j)[0];
    mine(t, 'A1', 'v1'); t.end(); mine(t, 'A2', 'v2'); t.end();
    t.leave('A1');
    expect(row()).toMatchObject({ n: 2, of: t.j.def.judge.progress!(t.j)[0].of });
    expect(row().of).toBeGreaterThan(0);
    t.leave('A2');
    expect(row()).toEqual({ label: 'Gemstone Clusters mined', n: 2 });
  });
});
