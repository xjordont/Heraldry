// The Shifting Sands of Time (12616) and The Sealed Archive (12671), with the Libram Warden. Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { table } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { viewFor } from '../../src/engine/view.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { progress } from '../../src/scenarios/index.ts';
import { edgeCells, edgesOf } from '../../src/scenarios/objects.ts';
import { EXITS } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import type { Sq } from '../../src/engine/types.ts';

const A3 = 'scn.ashlands-3', A4 = 'scn.ashlands-4', LIB = 'mon.libram-warden';
beforeAll(async () => { await load('scn-ashlands-2'); });

const SIZES = [['pve', 1, 2], ['pve', 2, 3], ['pve', 3, 4], ['pve', 4, 4], ['pvpve', 1, 3], ['pvpve', 2, 4], ['pvpve', 3, 5], ['pvpve', 4, 5]] as const;
const pvp = (o: SceneOpts = {}): SceneOpts => ({ mode: 'pvpve', size: 1, ...o });
const chests = (t: Scene) => t.s.objs.filter((o) => o.kind === 'chest');
const shiftedCells = (t: Scene, i: number): Sq[] => t.s.map.features.find((f) => f.id === `uz${i}`)!.cells;
const zoneMid = (t: Scene, i: number): Sq => { const w = t.s.map.w, l = shiftedCells(t, i); return Math.round(l.reduce((n, q) => n + (((q / w) | 0)), 0) / l.length) * w + Math.round(l.reduce((n, q) => n + (q % w), 0) / l.length); };
/** The start of a round, with the shift scripted: which zone (1 to 4 among those left) and the d6. */
function shift(t: Scene, round: number, roll: number | null, pick = 1): Scene {
  const left = 4 - ((t.s.scen.shifted as number[] | undefined)?.length ?? 0);
  t.set((s) => { s.round = round; });
  const dice: [number, number][] = [];
  if (t.s.opts.mode === 'pve' && left > 1) dice.push([left, pick]);
  if (roll !== null) dice.push([6, roll]);
  t.dice(...dice);
  t.fire('roundStart');
  expect(t.left).toBe(0);
  return t.free() as Scene;
}
/** A chest appears in a zone, is opened by A1, and its loot is in their hands. */
function loot(t: Scene, who = 'A1'): Scene {
  const c = chests(t).find((o) => !o.gone)!;
  t.use(who, c.key).end();
  return t;
}
const carries = (t: Scene, who: string): string[] => t.u(who).carry.map((i) => t.s.objs[i].kind);

describe('scn.ashlands-3: the board', () => {
  for (const [mode, size, groups] of SIZES) it(`scn.ashlands-3 (12616): laid out for ${size} a side, ${mode}`, () => {
    const t = scene(A3, { mode, size }), rnd = t.s.groups.filter((g) => g.x?.rnd);
    expect(rnd).toHaveLength(groups);
    // 12646 to 12649: Groups 1 to 3 rest; Group 4 is off the board until Round 2. More Groups repeat without their special words (14957).
    expect(rnd.map((g) => g.awake)).toEqual(rnd.map(() => false));
    expect(rnd.filter((g) => g.x?.wait).length).toBe(groups >= 4 ? 1 : 0);
    // 12640, 12642: no scenario Monster or Boss; 12638: no Chest at first.
    expect(t.s.groups).toHaveLength(groups);
    expect(chests(t)).toHaveLength(0);
    for (const i of [1, 2, 3, 4]) expect(shiftedCells(t, i)).toHaveLength(9);
    for (const [a, b] of [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]]) expect(t.gap(`uz${a}`, `uz${b}`)).toBeGreaterThanOrEqual(6);
    for (const i of [1, 2, 3, 4]) expect(t.gap(`uz${i}`, 'ruin')).toBeLessThanOrEqual(6);
    // Groups 1 and 2 within 4" of different zones, Group 3 in the ruin.
    expect(Math.min(...t.s.groups[0].units.map((i) => t.gap(t.s.units[i].sq, 'uz1')))).toBeLessThanOrEqual(4);
    if (groups >= 3) expect(Math.min(...t.s.groups[2].units.map((i) => t.gap(t.s.units[i].sq, 'ruin')))).toBeLessThanOrEqual(1);
    // 12651: opposite corner zones of 8" x 8".
    const zones = (t.s.scen.zone as string[]).map((z) => t.s.map.zones[z]);
    expect(zones[0]).toHaveLength(64);
    expect(edgesOf(t.s, zones[0])).toHaveLength(2);
    for (let i = 1; i <= size; i++) expect(zones[0]).toContain(t.u(`A${i}`).sq);
    if (mode === 'pvpve') { expect([...edgesOf(t.s, zones[1])].every((e) => !edgesOf(t.s, zones[0]).includes(e))).toBe(true); for (let i = 1; i <= size; i++) expect(zones[1]).toContain(t.u(`B${i}`).sq); }
  });
  it('scn.ashlands-3 (12649): Group 4 arrives at an edge at the start of Round 2, Awake', () => {
    const t = scene(A3, pvp({ size: 2 }));
    const g = t.s.groups.find((x) => x.x?.wait)!;
    t.round();
    expect(t.s.round).toBe(2);
    expect(g.n && t.s.groups[g.n - 1].awake).toBe(true);
    const w = t.s.map.w, edge = edgeCells(t.s);
    for (const i of t.s.groups[g.n - 1].units) if (t.s.units[i].at === 'in') expect(Math.min(...edge.map((q) => distHalf(w, t.s.units[i].sq, 1, q, 1)))).toBeLessThanOrEqual(8);
  });
  it('scn.ashlands-3 (12634): the Collapse clock in solo play, and none in competitive play', () => {
    expect(scene(A3).s.scen.clock).toBe('clock.collapse');
    expect(scene(A3, pvp()).s.scen.clock).toBeUndefined();
  });
});

describe('scn.ashlands-3: Shifting Terrain and Hidden Treasure', () => {
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12655): no shift in Round 1 or Round 6, and one at the start of Rounds 2 to 5', () => {
    const t = scene(A3).clear(true) as Scene;
    t.set((s) => { s.round = 6; }).dice().fire('roundStart');
    expect(t.s.scen.shifted).toBeUndefined();
    for (const r of [2, 3, 4, 5]) shift(t, r, r < 4 ? 1 : null);
    expect((t.s.scen.shifted as number[]).slice().sort()).toEqual([1, 2, 3, 4]);
  });
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12657): on 1 to 2 the zone is Difficult Terrain for good, and it cannot be chosen again', () => {
    const t = scene(A3).clear(true) as Scene;
    shift(t, 2, 2, 1);
    expect(t.s.patches.filter((p) => p.addTags).flatMap((p) => p.cells).sort()).toEqual([...shiftedCells(t, 1)].sort());
    shift(t, 3, 1, 1);
    expect(t.s.scen.shifted).toEqual([1, 2]);
  });
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12658): on 3 to 4 the next Hero who enters suffers 1d4 piercing, AV applies, and it is spent', () => {
    for (const roll of [3, 4]) {
      const t = scene(A3, { size: 2, rec: { A1: { items: [] } } }).clear(true) as Scene;
      shift(t, 2, roll, 1);
      const mid = zoneMid(t, 1), w = t.s.map.w;
      // A Monster does not spring it.
      expect(t.s.zones.filter((z) => z.name === 'Minor hazard')).toHaveLength(1);
      t.set((s) => { const u = s.units[t.id('A1')]; u.av = 2; u.rules = []; });
      const hp = t.u('A1').hp, from = [-2 * w, 2 * w, -2, 2].find((d) => { t.put('A1', mid + d); return t.u('A1').sq === mid + d; })!;
      expect(from).toBeDefined();
      t.start('A1').dice([4, 4]).move((mid + from / 2) % w, ((mid + from / 2) / w) | 0);
      expect(t.u('A1').hp).toBe(hp - 2);
      expect(t.s.zones.filter((z) => z.name === 'Minor hazard')).toHaveLength(0);
    }
  });
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12659): on 5 to 6 a Chest appears in the centre, with 1 Treasure roll, and the zone is stable', () => {
    const t = scene(A3).clear(true) as Scene;
    shift(t, 2, 5, 2);
    const c = chests(t)[0];
    expect(c.sq).toBe(zoneMid(t, 2));
    expect(c.x).toMatchObject({ n: 1, primary: 1 });
    expect(c.x?.mode ?? 'normal').toBe('normal');
    expect(t.s.scen.shifted).toEqual([2]);
    t.use('A1', c.key);
    expect(chests(t)[0].gone).toBe(true);
  });
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12661): with no Chest the Round 4 shift is a Chest, and with fewer than 2 the Round 5 shift is too', () => {
    const t = scene(A3).clear(true) as Scene;
    shift(t, 4, null);
    expect(chests(t)).toHaveLength(1);
    shift(t, 5, null);
    expect(chests(t)).toHaveLength(2);
    const u = scene(A3).clear(true) as Scene;
    shift(u, 2, 6); shift(u, 3, 6); shift(u, 4, 2);
    expect(chests(u)).toHaveLength(2);
    shift(u, 5, 2);
    expect(chests(u)).toHaveLength(2);
  });
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12655): the party that lost the Setup Roll-off chooses the zone', () => {
    const t = scene(A3, pvp()).clear(true) as Scene, loser = 1 - Number(t.s.scen.winner);
    t.set((s) => { s.round = 2; }).dice([6, 6]).say('z3').fire('roundStart');
    expect(t.asked.find((a) => a.title.includes('Unstable Ground'))?.side).toBe(loser);
    expect(t.s.scen.shifted).toEqual([3]);
  });
});

describe('scn.ashlands-3: Temporal Instability', () => {
  it('scn.ashlands-3.temporal-instability (12663): in solo play one Hero is chosen at random, and on a failed SPI Check they lose 1 AP at their next activation', () => {
    const t = scene(A3, { size: 2 }).clear(true) as Scene;
    t.dice([2, 1], [2, 2], [20, 1], [2, 1]).fire('roundEnd');
    expect(t.left).toBe(0);
    t.free();
    const max = t.u('A2').apMax;
    t.start('A2');
    expect(t.u('A2').ap).toBe(max - 1);
    t.end().set((s) => { s.units[t.id('A2')].ap = max; }).start('A2');
    expect(t.u('A2').ap).toBe(max);
  });
  it('scn.ashlands-3.temporal-instability (12663): a passed Check does nothing', () => {
    const t = scene(A3, { size: 2 }).clear(true) as Scene, at = t.u('A1').sq;
    t.dice([2, 1], [2, 1], [20, 20]).fire('roundEnd');
    expect(t.left).toBe(0);
    expect(t.u('A1').sq).toBe(at);
    expect(t.u('A1').rules.some((r) => r.r.includes('temporal'))).toBe(false);
  });
  it('scn.ashlands-3.temporal-instability (12663): or a Slide of 1d3" in a random direction', () => {
    const t = scene(A3, { size: 1 }).clear(true) as Scene;
    t.put('A1', 'centre');
    const at = t.u('A1').sq;
    t.dice([2, 1], [20, 1], [2, 2], [3, 2], [8, 3]).fire('roundEnd');
    expect(t.gap(at, t.u('A1').sq)).toBe(2);
  });
  it('scn.ashlands-3.temporal-instability (12663): both parties choose one opposing Hero, and the chooser picks the effect', () => {
    const t = scene(A3, pvp({ size: 2 })).clear(true) as Scene;
    t.put('A2', 'centre');
    t.say('A2', 'B1', 'loses 1 AP', 'loses 1 AP').dice([20, 1], [20, 1]).fire('roundEnd');
    expect(t.left).toBe(0);
    expect(t.asked.filter((a) => a.title === 'Temporal Instability').map((a) => a.side).sort()).toEqual([0, 0, 1, 1]);
    for (const who of ['A2', 'B1']) expect(t.u(who).rules.length).toBeGreaterThan(0);
    t.free();
    const max = t.u('B1').apMax;
    t.start('B1');
    expect(t.u('B1').ap).toBe(max - 1);
  });
});

describe('scn.ashlands-3: the end', () => {
  it('scn.ashlands-3 (12665): competitive Heroes leave by the two edges that do not touch their corner, also empty-handed', () => {
    const t = scene(A3, pvp());
    for (const who of ['A1', 'B1']) {
      const zone = t.s.map.zones[(t.s.scen.zone as string[])[t.u(who).side]], bad = edgesOf(t.s, zone);
      expect([...edgesOf(t.s, EXITS.of(t.s, t.u(who))!.cells)].length).toBe(4);
      const cells = EXITS.of(t.s, t.u(who))!.cells, good = [...'NESW'].filter((e) => !bad.includes(e)).join('');
      expect(cells).toEqual(edgeCells(t.s, good));
    }
  });
  it('scn.ashlands-3 (12632): solo and cooperative Heroes leave by any edge', () => {
    const t = scene(A3);
    expect(EXITS.of(t.s, t.u('A1'))!.cells).toEqual(edgeCells(t.s));
  });
  it('scn.ashlands-3 (12632): two Chests looted and half the party out is the victory', () => {
    const t = scene(A3, { size: 2 }).clear(true) as Scene;
    shift(t, 2, 6); loot(t); shift(t, 3, 6); loot(t);
    expect(t.end_).toBeNull();
    expect(carries(t, 'A1')).toContain('loot');
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
    expect(t.end_!.grade).toBe('major');
    expect(progress(t.s).find((p) => p.label.startsWith('Treasure'))).toMatchObject({ n: 2, of: 2 });
  });
  it('scn.ashlands-3 (12632): one Chest is not enough, and the round limit is the loss', () => {
    const t = scene(A3, { size: 2 }).clear(true) as Scene;
    shift(t, 2, 6); loot(t); t.leave('A1');
    expect(t.end_).toBeNull();
    t.set((s) => { s.round = 8; }).round();
    expect(t.end_).toMatchObject({ winner: -1 });
    expect(t.end_!.grade).not.toBe('major');
  });
  it('scn.ashlands-3 (12667): the escaped party with the most Coin Value wins, plus 2 x (2 + 4 x APL)', () => {
    const t = scene(A3, pvp()).clear(true) as Scene, coin = 2 + 4 * t.s.apl;
    shift(t, 2, 6); loot(t, 'A1');
    const carried = Number(t.s.objs.find((o) => o.kind === 'loot')!.x!.coins);
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
    expect(t.end_!.coins[0]).toBe(carried + 2 * coin);
  });
  it('scn.ashlands-3 (12667): a party that did not escape cannot win on Coins', () => {
    const t = scene(A3, pvp()).clear(true) as Scene;
    t.ops('B1', [{ op: 'coins', n: '500' }]).leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.ashlands-3 (12669): equal Coin Value goes to the party with the most Monster CV, and equal CV is a draw', () => {
    for (const [cv, winner] of [[[10, 0], 0], [[0, 10], 1], [[0, 0], -1]] as const) {
      const t = scene(A3, pvp()).clear(true) as Scene;
      for (const [who, side] of [['A1', 0], ['B1', 1]] as const) t.ops(who, [{ op: 'coins', n: String(20 - cv[side]) }]);
      t.set((s) => { for (const p of [0, 1] as const) if (cv[p]) (s.parties[p]!.coins as unknown[]).push({ n: cv[p], why: 'Monster', kind: 'cv', banked: false }); });
      t.set((s) => { for (const h of ['A1', 'B1']) { const u = s.units[t.id(h)]; u.at = 'escaped'; } }).judge();
      expect(t.end_?.winner).toBe(winner);
    }
  });
  // 12015: "If a scenario's **Victory Conditions** name no winner for an outcome, the party with the most total Coin Value wins." The bonus of 12667 is for a party that escapes.
  it('scn.ashlands-3 (12667, 12015): after Round 8 with nobody escaped the most total Coin Value wins, without the bonus', () => {
    const t = scene(A3, pvp()).clear(true) as Scene;
    t.ops('A1', [{ op: 'coins', n: '50' }]).set((s) => { s.round = 8; }).round();
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', coins: [50, 0] });
  });
  it('scn.ashlands-3 (12667): the adventure does not end when one party has merely fallen', () => {
    const t = scene(A3, pvp()).clear(true) as Scene;
    t.fell('B1');
    expect(t.end_).toBeNull();
  });
  it('scn.ashlands-3 (12616): the rival goes for Chests, and leaves with what it carries', () => {
    const t = scene(A3, pvp()).clear(true) as Scene;
    const goals = () => t.s.parties[0] && t.j.def.goals!(t.j, 0);
    expect(goals()).toEqual([]);
    shift(t, 2, 6);
    expect(goals()).toMatchObject([{ k: 'use' }]);
    loot(t);
    t.set((s) => { s.round = 5; });
    expect(goals()).toMatchObject([{ k: 'exit', who: t.id('A1') }]);
  });
});

describe('scn.ashlands-4: the board', () => {
  for (const [mode, size, groups] of SIZES) it(`scn.ashlands-4 (12671): laid out for ${size} a side, ${mode}`, () => {
    const t = scene(A4, { mode, size }), rnd = t.s.groups.filter((g) => g.x?.rnd);
    // The Warden keeps room under the six.
    expect(rnd).toHaveLength(Math.min(groups, 5));
    expect(rnd.every((g) => !g.awake)).toBe(true);
    // 12723 to 12725: the side chambers and an outer corridor.
    const inside = (g: number, id: string): number => Math.min(...t.s.groups[g].units.map((i) => t.gap(t.s.units[i].sq, id)));
    expect(Math.min(inside(0, 'ch1'), inside(0, 'ch2'))).toBeLessThanOrEqual(2);
    expect(Math.min(inside(1, 'ch1'), inside(1, 'ch2'))).toBeLessThanOrEqual(2);
    if (groups >= 3) expect(Math.min(inside(2, 'gn'), inside(2, 'gs'))).toBeLessThanOrEqual(2);
    // 12719: Resting, in the hall, within 2" of the lectern.
    expect(t.gap('warden', 'lectern')).toBeLessThanOrEqual(2);
    expect(t.gap('warden', 'hall')).toBe(0);
    expect(t.s.groups[t.u('warden').group - 1].awake).toBe(false);
    expect(t.obj('codex').sq).toBe(t.obj('lectern').sq);
    expect(t.obj('codex').cv).toBe(6 * (2 + 4 * t.s.apl));
    const caches = t.s.objs.filter((o) => o.kind === 'cache');
    expect(caches.map((o) => o.secret).sort()).toEqual(['Greater', 'Lesser', 'Lesser']);
    expect(chests(t).map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
    expect(t.s.zones.filter((z) => z.name === 'Dust Hazard')).toHaveLength(3);
    // 12727: opposite short edges, within 6".
    const z = (t.s.scen.zone as string[]).map((id) => t.s.map.zones[id]);
    for (let i = 1; i <= size; i++) expect(z[0]).toContain(t.u(`A${i}`).sq);
    expect(z[0]).toHaveLength(216);
    // 12742: any edge.
    expect(EXITS.of(t.s, t.u('A1'))!.cells).toEqual(edgeCells(t.s));
  });
});

describe('mon.libram-warden', () => {
  it('mon.libram-warden (12699): HP, AV, SPD, LVL, CV, and Size by APL and Party Size', () => {
    for (const [size, lvl] of [[1, 1], [2, 4], [4, 6]] as const) {
      const t = scene(A4, { size, lvl }), w = t.u('warden');
      expect(w.hpMax).toBe(Math.floor((5 * size * (3 + lvl)) / 2));
      expect(w.av).toBe(2 + Math.floor(lvl / 4));
      expect(w.spd).toBe(10); // 5" in half-inches
      expect(w.lvl).toBe(Math.max(3, Math.min(6, lvl + 1)));
      expect((w as { mon?: { cv: number } }).mon?.cv).toBe(2 * (2 + 4 * lvl));
      expect(w.sz).toBe(1);
    }
  });
  const G = (rows = ['W.A.B'], who = {}) => table({ rows, who: { W: { m: LIB }, A: { plain: [0, 0, 0, 0], side: 0 }, B: { plain: [0, 0, 0, 0], side: 1 }, ...who } });
  it('mon.libram-warden.paper-knife-swarm (12710): 1d8 + APL/2 slashing', () => {
    const t = G(['WA'], {});
    t.set((s) => { s.apl = 5; }).dice([2, 1], [8, 5]).start('W');
    expect(t.u('A').hp).toBe(20 - 7);
    expect(JSON.stringify(t.evs('damage').at(-1))).toMatch(/slashing/);
  });
  it('mon.libram-warden.crushing-tome (12711) and mon.libram-warden.whispering-hex (12717): 1d10 + APL/2 blunt, and a failed INT Check Stuns', () => {
    for (const [nat, stunned] of [[1, true], [20, false]] as const) {
      const t = G(['WA']);
      t.set((s) => { s.apl = 4; }).dice([2, 2], [10, 3], [20, nat]).start('W');
      expect(t.u('A').hp).toBe(20 - 5);
      expect(t.u('A').cond.some((c) => c.c === 'stunned')).toBe(stunned);
    }
  });
  it('mon.libram-warden.target-priority (12707): the enemy with the Codex, then the normal priorities', () => {
    const t = scene(A4, { size: 2, mode: 'pvpve' }).clear() as Scene;
    t.set((s) => { s.groups[t.u('warden').group - 1].awake = true; }).put('warden', 'centre').put('A1', 'centre').put('B1', 'centre');
    const far = t.u('warden').sq + 3 * t.s.map.w;
    t.put('A2', far);
    t.set((s) => { const o = s.objs.find((x) => x.key === 'codex')!, u = s.units[t.id('A2')]; o.held = u.id; u.carry.push(o.id); });
    t.free().start('warden');
    const ai = t.last.filter((e) => e.t === 'ai');
    // Engaged, it strikes whom it is engaged with: the Primary Target is the bearer, farther off than the others.
    expect(ai[0]).toMatchObject({ prim: t.id('A2'), why: 'priority' });
  });
  it('mon.libram-warden.construct (12715): what 9.6 says of Constructs', () => {
    const t = G(['W.A']);
    expect(t.u('W').rules.map((r) => r.r)).toContain('sa.construct');
    t.run((g) => { addCond(g, g.s.units[t.id('W')], 'poisoned', {}); addCond(g, g.s.units[t.id('W')], 'bleeding', {}); });
    expect(t.u('W').cond).toEqual([]);
  });
  it('mon.libram-warden.still-form (12716): scenery until damaged, or an enemy ends an activation within 3"', () => {
    const t = table({ rows: ['W....A....'], who: { W: { m: LIB, asleep: true }, A: { plain: [0, 0, 0, 0] } } });
    t.start('A').end();
    expect(t.s.groups[t.u('W').group - 1].awake).toBe(false);
    t.start('A').move(3, 0).end();
    expect(t.s.groups[t.u('W').group - 1].awake).toBe(true);
    const u = scene(A4).clear() as Scene;
    u.hurt('warden', 'A1', 3);
    expect(u.s.groups[u.u('warden').group - 1].awake).toBe(true);
  });
});

describe('scn.ashlands-4: the rules', () => {
  it('scn.ashlands-4.dust-hazards (12731): the first combatant within 1" rolls DEX; on a failure 1d4 piercing and Blinded, and the marker goes', () => {
    for (const [nat, hurt] of [[1, true], [20, false]] as const) {
      const t = scene(A4, { size: 2, rec: { A1: { items: [] } } }).clear(true) as Scene, m = t.obj('dh1').sq, w = t.s.map.w;
      t.set((s) => { s.units[t.id('A1')].rules = []; }).put('A1', m + 4 * w);
      const at = t.u('A1').sq;
      const hp = t.u('A1').hp;
      t.start('A1').dice(...(hurt ? [[20, nat], [4, 3]] as const : [[20, nat]] as const) as [number, number][]);
      t.move(m % w, (m / w) | 0);
      expect(t.obj('dh1').gone, String(at)).toBe(true);
      expect(t.s.zones.filter((z) => z.name === 'Dust Hazard')).toHaveLength(2);
      expect(t.u('A1').hp).toBe(hurt ? hp - 3 : hp);
      expect(t.u('A1').cond.some((c) => c.c === 'blinded')).toBe(hurt);
    }
  });
  it('scn.ashlands-4.dust-hazards (12731): a square diagonally off the marker is within 1" (2.6, owner), and a Monster springs it too and passes without rolling (529)', () => {
    const t = scene(A4, { size: 2 }).clear() as Scene, m = t.obj('dh2').sq, w = t.s.map.w;
    const z = t.s.zones.filter((x) => x.name === 'Dust Hazard'), all = z.flatMap((x) => x.cells ?? []);
    for (const q of [m, m + 1, m - 1, m + w, m - w]) if (t.s.map.type[q] !== 3) expect(all).toContain(q);
    if (t.s.map.type[m + w + 1] !== 3) expect(all).toContain(m + w + 1);
    expect(all).not.toContain(m + 2 * w);
    const hp = t.u('warden').hp;
    // 529 and R-333: a Monster succeeds on the Check of a hazard marker, and the hazard is spent.
    t.stepIn('warden', m); // R-207 (owner): an own Shift, for a teleport moves nobody within a distance
    expect(t.u('warden').hp).toBe(hp);
    expect(t.u('warden').cond.some((c) => c.c === 'blinded')).toBe(false);
    expect(t.obj('dh2').gone).toBe(true);
  });
  it('scn.ashlands-4.hidden-information (12733): a face is seen only by the party that was shown it', () => {
    const t = scene(A4, pvp()).clear(true) as Scene;
    for (const side of [0, 1] as const) expect(viewFor(t.s, side).objs.filter((o) => o.kind === 'cache').map((o) => o.secret)).toEqual([null, null, null]);
    t.dice([20, 20]).use('A1', 'lectern');
    expect(viewFor(t.s, 0).objs.filter((o) => o.kind === 'cache').every((o) => o.secret !== null)).toBe(true);
    expect(viewFor(t.s, 1).objs.filter((o) => o.kind === 'cache').map((o) => o.secret)).toEqual([null, null, null]);
    expect(t.evs('secret').every((e) => (e as { only?: number }).only === 0)).toBe(true);
  });
  it('scn.ashlands-4.reading-the-codex (12735): Interact [2 AP] and an INT Check; a failure shows nothing and may be tried again', () => {
    const t = scene(A4, pvp()).clear(true) as Scene;
    t.put('A1', 'lectern').start('A1');
    const ap = t.u('A1').ap;
    t.dice([20, 1]).act(t.way('lectern', 'read'));
    expect(t.u('A1').ap).toBe(ap - 2);
    expect(t.s.scen.read0).toBeUndefined();
    expect(t.s.objs.filter((o) => o.kind === 'cache').every((o) => o.known!.length === 0)).toBe(true);
    t.end().set((s) => { s.units[t.id('A1')].ap = 4; }).start('A1').dice([20, 20]).act(t.way('lectern', 'read'));
    expect(t.s.scen.read0).toBe(1);
    expect(t.no(t.way('lectern', 'read'))).not.toBeNull();
  });
  it('scn.ashlands-4.picking-up-the-codex (12740): Interact [1 AP] takes the Codex, and reading and taking fit one activation', () => {
    const t = scene(A4, pvp()).clear(true) as Scene;
    t.put('A1', 'lectern').set((s) => { s.units[t.id('A1')].ap = 3; }).start('A1').dice([20, 20]).act(t.way('lectern', 'read'));
    t.free().act(t.way('codex', 'take'));
    expect(t.u('A1').ap).toBe(0);
    expect(t.obj('codex').held).toBe(t.id('A1'));
  });
  it('scn.ashlands-4.picking-up-the-codex (12740): the Codex cannot be read once it has been taken', () => {
    const t = scene(A4, pvp()).clear(true) as Scene;
    t.use('A1', 'codex', 'take').end();
    t.put('B1', 'lectern').start('B1');
    expect(t.no(t.way('lectern', 'read'))).not.toBeNull();
  });
});

/** Takes a Cache by its face. */
function takeCache(t: Scene, who: string, face: string): Scene {
  const o = t.s.objs.find((x) => x.kind === 'cache' && x.secret === face && x.held < 0 && !x.gone)!;
  t.set((s) => { s.units[t.id(who)].ap = 4; }).use(who, o.key, 'take');
  t.end();
  return t;
}

describe('scn.ashlands-4: the end', () => {
  it('scn.ashlands-4 (12696): a Cache\'s value is revealed when it is picked up, to everyone', () => {
    const t = scene(A4, pvp()).clear(true) as Scene, coin = 2 + 4 * t.s.apl;
    takeCache(t, 'A1', 'Greater'); takeCache(t, 'B1', 'Lesser');
    expect(t.s.objs.find((o) => o.secret === 'Greater')!.cv).toBe(2 * coin);
    expect(t.s.objs.filter((o) => o.kind === 'cache' && o.held >= 0).map((o) => o.cv).sort((a, b) => a! - b!)).toEqual([coin, 2 * coin]);
    expect(viewFor(t.s, 1).objs.filter((o) => o.kind === 'cache' && o.held >= 0).every((o) => o.secret !== null)).toBe(true);
  });
  it('scn.ashlands-4 (12746): the first party to extract the Codex wins, with its value and the Caches that it extracted', () => {
    const t = scene(A4, pvp()).clear(true) as Scene, coin = 2 + 4 * t.s.apl;
    takeCache(t, 'A1', 'Greater');
    t.use('A1', 'codex', 'take');
    t.ops('B1', [{ op: 'coins', n: '999' }]).leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
    expect(t.end_!.coins[0]).toBe(8 * coin);
  });
  it('scn.ashlands-4 (12737): the Greater Cache is worth 2 + 4 x APL more for the party that read the Codex, only for it', () => {
    const t = scene(A4, pvp()).clear(true) as Scene, coin = 2 + 4 * t.s.apl;
    t.dice([20, 20]).use('A1', 'lectern').end().free();
    takeCache(t, 'A1', 'Greater');
    t.set((s) => { s.units[t.id('A1')].ap = 4; }).use('A1', 'codex', 'take');
    t.leave('A1');
    expect(t.end_!.coins[0]).toBe(9 * coin);
    const u = scene(A4, pvp()).clear(true) as Scene;
    u.put('B1', 'lectern').start('B1').dice([20, 20], [20, 20]).act(u.way('lectern', 'read')).end().free();
    expect(u.s.scen.read1).toBe(1);
    takeCache(u, 'A1', 'Greater');
    u.set((s) => { s.units[u.id('A1')].ap = 4; }).use('A1', 'codex', 'take'); u.leave('A1');
    expect(u.end_!.coins[0]).toBe(8 * coin);
  });
  it('scn.ashlands-4 (12747): with no Codex out after Round 8, the most extracted Coin Value wins, and Monster CV breaks a tie', () => {
    const t = scene(A4, pvp()).clear(true) as Scene;
    takeCache(t, 'A1', 'Lesser'); takeCache(t, 'B1', 'Greater');
    t.leave('A1'); t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 1 });
    for (const [cv, winner] of [[[5, 0], 0], [[0, 0], -1]] as const) {
      const u = scene(A4, pvp()).clear(true) as Scene;
      u.set((s) => { for (const p of [0, 1] as const) if (cv[p]) (s.parties[p]!.coins as unknown[]).push({ n: cv[p], why: 'Monster', kind: 'cv', banked: false }); });
      u.set((s) => { s.round = 8; }).round();
      expect(u.end_!.winner).toBe(winner);
    }
  });
  it('scn.ashlands-4 (12687): solo victory is the Greater Cache and half the party out, not the Codex', () => {
    const t = scene(A4, { size: 2 }).clear(true) as Scene;
    t.use('A2', 'codex', 'take'); t.leave('A2');
    expect(t.end_).toBeNull();
    takeCache(t, 'A1', 'Greater');
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('scn.ashlands-4 (12687): a Lesser Cache is not the objective, and the round limit is the loss', () => {
    const t = scene(A4, { size: 2 }).clear(true) as Scene;
    takeCache(t, 'A1', 'Lesser');
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.set((s) => { s.round = 8; }).round();
    expect(t.end_).toMatchObject({ winner: -1 });
  });
  it('scn.ashlands-4 (12671): the rival wants the Codex and the Caches, then the way out with them', () => {
    const t = scene(A4, pvp()).clear(true) as Scene, goals = () => t.j.def.goals!(t.j, 0);
    expect(goals().filter((g) => g.k === 'carry')).toHaveLength(4);
    t.use('A1', 'codex', 'take');
    expect(goals().filter((g) => g.k === 'exit')).toMatchObject([{ who: t.id('A1') }]);
  });
});

everySize('scn.ashlands-3');
everySize('scn.ashlands-4');
