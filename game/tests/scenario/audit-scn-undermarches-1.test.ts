// The auditor's tests of The Crystal Harvest (12926) and The Chasm Crossing (12992). Expected values are worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { distHalf, inPit } from '../../src/engine/geom.ts';
import type { SizeCode } from '../../src/engine/types.ts';
import { flag, mods } from '../../src/engine/query.ts';
import { G2, view } from '../../src/engine/space.ts';
import { priority } from '../../src/monsters/target.ts';

const H = 'scn.undermarches-1', C = 'scn.undermarches-2', ST = 'mon.chasm-stalker';
beforeAll(async () => { await load('scn-undermarches-1'); });

type XY = [number, number];
const has = (t: Scene, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const xy = (t: Scene, q: number): XY => [q % t.s.map.w, (q / t.s.map.w) | 0];
const at = (t: Scene, x: number, y: number): number => y * t.s.map.w + x;
const stand = (t: Scene, who: string | number, x: number, y: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = at(t, x, y); u.at = 'in'; u.z = 0; });
const fresh = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; });
const bald = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const w of who) { const u = s.units[t.id(w)]; u.rules = []; u.items = []; u.av = 0; } });
const harvest = (t: Scene, who: string, key: string, d6 = 4): Scene => { bald(t, who); fresh(t, who); t.dice([20, 19], [6, d6]); t.use(who, key, 'harvest'); t.free(); if (t.s.ask?.point === 'act') t.end(); return t; };
const gems = (t: Scene) => t.s.objs.filter((o) => o.kind === 'cluster');
const grant = (t: Scene, who: string, name: string, mod: Record<string, unknown>): Scene => t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: { name, mods: [mod as never] } }], { x: t.id(who) });

describe('The Crystal Harvest', () => {
  it('scn.undermarches-1 (12948): over many layouts, Nodes and Chests stand where the text puts them, and the Lurker within 1" of the centre', () => {
    for (let seed = 1; seed <= 14; seed++) for (const size of [1, 4]) {
      const t = scene(H, { mode: 'pvpve', size, seed });
      const cave = (id: string, q: number): boolean => t.s.map.features.find((f) => f.id === id)!.cells.includes(q);
      expect([cave('mc1', t.obj('n1').sq), cave('mc2', t.obj('n2').sq)], `seed ${seed}`).toEqual([true, true]);
      for (const k of ['n0', 'n3', 'n4']) expect(['mc1', 'mc2'].some((c) => cave(c, t.obj(k).sq))).toBe(false);
      const home = (k: string) => t.s.map.features.find((f) => f.name === 'Side alcove' && f.cells.includes(t.obj(k).sq))?.id;
      expect(home('c1')).toBeTruthy(); expect(home('c2')).toBeTruthy(); expect(home('c1')).not.toBe(home('c2'));
      expect(t.gap('lurker', 'n0'), `seed ${seed}`).toBeLessThanOrEqual(1.5);
      const occ = t.s.units.filter((u) => u.at === 'in' && u.key !== 'mon.vaultfang').flatMap((u) => t.cells(String(u.x?.key ?? '') === 'lurker' ? 'lurker' : u.sq));
      expect(new Set(occ).size).toBe(occ.length);
    }
  });
  it('scn.undermarches-1 (13076): Group 1 is placed "within 4\" of one Crystal Node (not the central one)", and a start 4" away is not pulled in to 3"', () => {
    const near = (t: Scene, q: number, sz: SizeCode): number => Math.min(...t.s.objs.filter((o) => o.kind === 'node' && o.key !== 'n0').map((o) => distHalf(t.s.map.w, q, sz, o.sq, 1) / 2));
    for (let seed = 1; seed <= 30; seed++) for (const size of [1, 4]) {
      const t = scene(H, { mode: 'pvpve', size, seed });
      for (const u of t.s.units.filter((x) => x.group === 1)) expect(near(t, u.sq, u.sz), `seed ${seed}, size ${size}`).toBeLessThanOrEqual(4);
    }
    // Seed 2: the map puts Group 1 4" from a Node. That is within 4", so the start stands where the map drew it.
    const t = scene(H, { mode: 'pvpve', size: 1, seed: 2 }), g = t.s.map.marks.g1[0];
    expect([(t.s.scen.marks as Record<string, number> | undefined)?.g1, near(t, g, 1)]).toEqual([undefined, 4]);
  });
  it('scn.undermarches-1 (12974): Group 3 arrives Awake at the start of Round 3 at the midpoint of an edge', () => {
    const t = scene(H, { mode: 'pvpve', size: 4, seed: 3 }), g = t.s.groups.filter((x) => x.x?.rnd)[2], mine = [...g.units];
    expect(g.units.every((i) => t.s.units[i].at !== 'in')).toBe(true);
    t.set((s) => { for (const u of s.units) if (u.kind === 'hero') u.hp = 99; for (const o of s.groups) for (const i of o.units) if (!mine.includes(i)) s.units[i].at = 'gone'; });
    t.round(); expect(g.units.every((i) => t.s.units[i].at !== 'in')).toBe(true);
    t.round();
    const now = t.s.groups.filter((x) => x.x?.rnd)[2], u = t.s.units[now.units[0]];
    expect([t.s.round, u.at, now.awake]).toEqual([3, 'in', true]);
    const [x, y] = xy(t, u.sq);
    // 36 squares a side: the middle is between 17 and 18, and 11037 allows the nearest legal space.
    const off = Math.min(Math.max(Math.abs(x - 17.5), Math.min(y, 35 - y)), Math.max(Math.abs(y - 17.5), Math.min(x, 35 - x)));
    expect(off).toBeLessThanOrEqual(3);
  });
  it('scn.undermarches-1.harvesting-crystals (12982): two Clusters with two bearers are two objects, each worth 2 x (2 + 4 x APL), and each bearer is told to leave', () => {
    const t = scene(H, { mode: 'pvpve', size: 2, lvl: 3 }).clear(true);
    harvest(t, 'A1', 'n0'); harvest(t, 'B1', 'n1'); harvest(t, 'A1', 'n3');
    expect(gems(t).map((o) => [o.held, o.cv])).toEqual([[t.id('A1'), 28], [t.id('B1'), 28], [t.id('A1'), 28]]);
    const goal = t.j.def.goals!(t.j, 0);
    expect(goal.filter((g) => g.k === 'exit').map((g) => g.who)).toEqual([t.id('A1'), t.id('A1')]);
    expect(goal.filter((g) => g.k === 'deny').map((g) => g.u)).toEqual([t.id('B1')]);
    t.leave('A1');
    expect([t.j.extracted('cluster', 0).length, t.j.worth(0, 'objective'), t.j.worth(1, 'objective')]).toEqual([2, 56, 0]);
  });
  it('scn.undermarches-1.harvesting-crystals (12982): it takes 2 AP and an adjacent Hero, cornerwise too; from 2" away it is refused', () => {
    const t = scene(H, { size: 1 }).clear(true), [x, y] = xy(t, t.obj('n0').sq), b = t.way('n0', 'harvest');
    const free = (dx: number, dy: number): boolean => G2(t.s).type[at(t, x + dx, y + dy)] === 0;
    const diag = ([[1, 1], [-1, 1], [1, -1], [-1, -1]] as XY[]).find(([a, c]) => free(a, c))!;
    stand(t, 'A1', x + diag[0], y + diag[1]); fresh(t, 'A1').start('A1');
    expect(t.no(b)).toBeNull();
    t.set((s) => { s.units[t.id('A1')].ap = 1; }); expect(t.no(b)).toBeTruthy(); t.end();
    const far = ([[2, 0], [-2, 0], [0, 2], [0, -2]] as XY[]).find(([a, c]) => free(a, c))!;
    stand(t, 'A1', x + far[0], y + far[1]); fresh(t, 'A1').start('A1');
    expect(t.no(b)).toBeTruthy();
  });
  it('scn.undermarches-1.unstable-formations (12984): a Monster passes its DEX Check without a die (529), an ally at 0 HP is hit too, cornerwise is within 1" (2.6, owner), and Reactions work again afterwards', () => {
    const t = scene(H, { size: 4 }).clear(), [x, y] = xy(t, t.obj('n0').sq);
    bald(t, 'A1', 'A2', 'A3', 'A4');
    // A1 on the Node; A2 (Knocked Out) and the Lurker beside them; A3 cornerwise. The hollow is wide enough for all.
    const spots: XY[][] = [[[1, 0], [-1, 0]], [[0, 1], [0, -1]]];
    const open = (dx: number, dy: number): boolean => G2(t.s).type[at(t, x + dx, y + dy)] === 0;
    const a = spots.flat().filter(([p, q]) => open(p, q)), d = ([[1, 1], [-1, 1], [1, -1], [-1, -1]] as XY[]).find(([p, q]) => open(p, q))!;
    expect(a.length).toBeGreaterThanOrEqual(2);
    stand(t, 'A4', ...xy(t, t.obj('c1').sq));
    stand(t, 'A1', x, y); stand(t, 'A2', x + a[0][0], y + a[0][1]); stand(t, 'lurker', x + a[1][0], y + a[1][1]); stand(t, 'A3', x + d[0], y + d[1]);
    t.fell('A2'); const w = t.u('A2').wounds;
    t.set((s) => { s.units[t.id('A1')].hp = 10; s.units[t.id('A3')].hp = 10; s.units[t.id('lurker')].hp = 20; s.units[t.id('lurker')].av = 0; });
    fresh(t, 'A1').start('A1');
    // INT 19, the cave-in, A1 passes DEX, A2 fails; then one 1d8 for A2 (R-267). The Lurker succeeds: the Crystal Node that the scenario places brings the ceiling down (529, R-333).
    t.dice([20, 19], [6, 1], [20, 18, 'DEX'], [20, 1, 'DEX'], [20, 18, 'DEX'], [8, 5]);
    t.act(t.way('n0', 'harvest'));
    expect([t.left, t.u('A1').hp, t.u('A3').hp, t.u('lurker').hp, t.u('A2').wounds]).toEqual([0, 10, 10, 20, w + 1]);
    expect(flag(t.s, 'noReact', t.id('A3'), {})).toBe(false);
  });
  it('scn.undermarches-1.unstable-formations (12984): a harvester whom the cave-in fells drops the Cluster where they are', () => {
    const t = scene(H, { size: 1 }).clear(true); bald(t, 'A1');
    t.put('A1', 'n0'); t.set((s) => { s.units[t.id('A1')].hp = 3; }); fresh(t, 'A1').start('A1');
    t.dice([20, 19], [6, 1], [20, 1, 'DEX'], [8, 8], [20, 20]); t.act(t.way('n0', 'harvest')); t.free();
    expect([t.u('A1').carry.length, gems(t)[0].held, gems(t)[0].gone ?? false]).toEqual([0, -1, false]);
    expect(t.gap(gems(t)[0].sq, 'A1')).toBeLessThanOrEqual(1);
  });
  it('scn.undermarches-1.ambient-darkness (12980): the Lurker has no Light Source and sees 2"; to stand in the light of Fungi is not to have one; Darkvision and a light of one\'s own say otherwise', () => {
    const t = scene(H, { size: 2 }).clear(); bald(t, 'A1', 'A2');
    const row = t.s.map.features.find((f) => f.id === 'mc1')!.cells.filter((q) => G2(t.s).type[q] === 0), [x, y] = row.map((q) => xy(t, q)).find(([a, b]) => [1, 2, 3, 4].every((d) => row.includes(at(t, a + d, b))))!;
    stand(t, 'lurker', x, y); stand(t, 'A1', x + 2, y); stand(t, 'A2', x + 3, y);
    const see = (a: string, b: string): boolean => view(t.s, t.u(a), t.u(b)).ok;
    expect([see('lurker', 'A1'), see('lurker', 'A2')]).toEqual([true, false]);
    // A patch of Fungi under the watcher.
    t.set((s) => { s.objs.find((o) => o.kind === 'light')!.sq = at(t, x + 3, y); });
    expect(see('A2', 'lurker')).toBe(false);
    grant(t, 'A2', 'Eyes', { q: 'darkvision', v: 12 }); expect(see('A2', 'lurker')).toBe(true);
    stand(t, 'A2', x + 1, y); stand(t, 'A1', x + 4, y); expect(see('A1', 'lurker')).toBe(false);
    grant(t, 'A1', 'Glow', { q: 'light', v: 3 }); expect(see('A1', 'lurker')).toBe(true);
  });
  it('scn.undermarches-1 (12988): a Cluster on the ground is not secured; one that the other party carries is, and it does not count for anybody', () => {
    const t = scene(H, { mode: 'pvpve', size: 1, lvl: 1 }).clear(true);
    harvest(t, 'A1', 'n0'); for (const k of ['n1', 'n2', 'n3', 'n4']) harvest(t, 'B1', k);
    t.set((s) => { const o = gems(t)[0]; s.units[t.id('A1')].carry = []; s.objs[o.id].held = -1; s.objs[o.id].sq = t.s.map.marks.n0[0]; });
    t.leave('A1'); expect(t.end_).toBeNull();
    const u = scene(H, { mode: 'pvpve', size: 1, lvl: 1 }).clear(true);
    harvest(u, 'A1', 'n0'); for (const k of ['n1', 'n2', 'n3', 'n4']) harvest(u, 'B1', k);
    u.leave('A1');
    // One Cluster out against four that never left.
    expect(u.end_).toMatchObject({ winner: 0, grade: 'win' });
    expect(u.j.worth(1, 'objective')).toBe(0);
  });
  it('scn.undermarches-1 (12942): four Heroes need 3 of 5 Clusters and 2 Heroes out', () => {
    const t = scene(H, { size: 4 }).clear(true);
    for (const k of ['n0', 'n1', 'n2']) harvest(t, 'A1', k);
    t.leave('A1'); expect(t.end_).toBeNull();
    t.leave('A2'); expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
});

describe('The Alpha Crystal Lurker', () => {
  it('mon.alpha-crystal-lurker (12954): Size 1, Level at most 6, and its CV goes to the party that defeats it', () => {
    const t = scene(H, { mode: 'pvpve', size: 3, lvl: 7 }).clear(), l = t.u('lurker');
    // 5 x 3 x (3 + 7) / 2 = 75. 2 + 7/3 = 4.
    expect([l.hp, l.av, l.lvl, l.sz]).toEqual([75, 4, 6, 1]);
    t.fell('lurker', 'B2'); expect([t.coins(0), t.coins(1)]).toEqual([0, 60]);
  });
  it('mon.alpha-crystal-lurker.target-priority (12958): the harvest counts for the latest activation alone', () => {
    const t = scene(H, { size: 2 }).clear(); bald(t, 'A1', 'A2');
    t.dice([20, 1]); t.use('A1', 'n0', 'harvest'); t.free().end(); t.set((s) => { s.round++; }); fresh(t, 'A1').start('A1').end();
    const [x, y] = xy(t, t.u('lurker').sq), n = ([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as XY[]).map(([a, b]) => at(t, x + a, y + b)).filter((q) => G2(t.s).type[q] === 0);
    stand(t, 'A1', ...xy(t, n[0])); stand(t, 'A2', ...xy(t, n[1]));
    t.set((s) => { s.units[t.id('A1')].hp = 12; s.units[t.id('A2')].hp = 3; });
    t.start('lurker');
    expect(t.last.filter((e) => e.t === 'ai' && e.prim !== undefined).at(0)!.prim).toBe(t.id('A2'));
  });
  it('mon.alpha-crystal-lurker.crystal-camouflage (12965): cornerwise is adjacent, 2" is not, and a Power is no attack', () => {
    const t = scene(H, { size: 1 }).clear(), [x, y] = xy(t, t.obj('n0').sq);
    const q = (k: string): boolean => flag(t.s, 'defDis', t.id('lurker'), { by: t.id('A1'), tgt: t.id('A1'), src: { k, ent: k === 'attack' ? 'act.attack' : 'pow.fireball', by: t.id('A1'), tg: [t.id('lurker')], aff: [] } as never });
    stand(t, 'lurker', x + 1, y + 1); expect([q('attack'), q('power')]).toEqual([true, false]);
    stand(t, 'lurker', x + 2, y); expect(q('attack')).toBe(false);
  });
  it('mon.alpha-crystal-lurker.resonating-hum (12966): one instance each, so a spoiled damage roll leaves the Casting Check spoiled, and a second Hum adds nothing', () => {
    const t = scene(H, { size: 1, rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }, { e: 'gear.torch', q: 1, slot: 'off' as const }] } } }).clear();
    const [x, y] = xy(t, t.u('lurker').sq), q = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as XY[]).find(([a, b]) => G2(t.s).type[at(t, x + a, y + b)] === 0)!;
    stand(t, 'A1', x + q[0], y + q[1]); t.set((s) => { s.units[t.id('A1')].hp = 90; s.units[t.id('A1')].av = 9; });
    for (let i = 0; i < 2; i++) { fresh(t, 'lurker'); t.free(); t.dice([20, 1, 'SPI'], [8, 2]); try { t.start('lurker'); } catch { /* recharge not rolled */ } t.free(); if (t.s.ask) t.end(); }
    expect([mods(t.s, 'dmgDis', t.id('A1')).length, mods(t.s, 'castDis', t.id('A1')).length]).toEqual([1, 1]);
    t.set((s) => { s.units[t.id('lurker')].hp = 50; });
    fresh(t, 'A1').start('A1'); t.act('attack:0', 'lurker');
    expect([mods(t.s, 'dmgDis', t.id('A1')).length, mods(t.s, 'castDis', t.id('A1')).length]).toEqual([0, 1]);
  });
});

const ledges = (t: Scene, weak?: boolean) => t.s.map.features.filter((f) => f.sem?.includes('ledge') && (weak === undefined || f.sem.includes('crumbling-ledge') === weak));
const pit = (t: Scene, q: number): boolean => inPit(G2(t.s), q, 1);
const onEdge = (t: Scene, weak?: boolean): XY => { for (const f of ledges(t, weak)) for (const q of f.cells) if (pit(t, q - 1) || pit(t, q + 1)) return xy(t, q); throw new Error('no ledge'); };
const only = (t: Scene, ...keep: string[]): Scene => t.set((s) => { for (const u of s.units) if (u.key === ST) u.at = keep.includes(String(u.x?.key)) ? 'in' : 'gone'; });
const bare = (o: Parameters<typeof scene>[1] = {}): Scene => only(scene(C, o)).clear();
const shove = (t: Scene, who: string, by = ''): Scene => t.ops(by, [{ op: 'push', to: '$x', d: 1, dir: pit(t, t.u(who).sq + 1) ? '3' : '7' }], { x: t.id(who) });
/** The Stalkers back at their markers, as before anybody has seen them. */
const hide = (t: Scene): Scene => t.set((s) => {
  for (const u of s.units) if (u.key === ST) { const k = u.x!.key === 'stalker1' ? 'w1' : 'w2', o = s.objs.find((x) => x.key === k)!; u.x!.lurk = k; u.at = 'reserve'; u.sq = -1; delete o.gone; o.sq = s.map.marks[k][0]; }
});

describe('The Chasm Crossing', () => {
  it('scn.undermarches-2 (13016): over many layouts, the Map and the Stone are 3" from the first and last Ledge on their sides, and each side has a Chest', () => {
    for (let seed = 1; seed <= 14; seed++) {
      const t = scene(C, { mode: 'pvpve', size: 2, seed }), l = ledges(t), start = xy(t, t.s.map.zones.s[0])[1] < 18, y = (k: string): number => { const v = xy(t, t.obj(k).sq)[1]; return start ? v : 35 - v; };
      expect([Math.min(...l[0].cells.map((q) => t.gap('map', q))), Math.min(...l.at(-1)!.cells.map((q) => t.gap('stone', q)))], `seed ${seed}`).toEqual([3, 3]);
      expect([y('map') < 14, y('stone') > 21]).toEqual([true, true]);
      expect(new Set(['c1', 'c2', 'c3'].map((k) => y(k) < 14)).size).toBe(2);
      // 13012: one square wide, and gaps of 1" or 2" between Ledges.
      for (let i = 1; i < l.length; i++) { const g = Math.min(...l[i - 1].cells.flatMap((a) => l[i].cells.map((b) => Math.abs(xy(t, a)[1] - xy(t, b)[1]) - 1))); expect([1, 2]).toContain(g); }
    }
  });
  it('scn.undermarches-2.picking-up-the-survey-map (13048): it can be handed to an ally, and the 1" goes with it', () => {
    const t = bare({ size: 2 }); bald(t, 'A1', 'A2');
    t.put('A1', 'map').put('A2', 'A1'); fresh(t, 'A1').start('A1').act(t.way('map', 'take'));
    const slow = (w: string): number => mods(t.s, 'speed', t.id(w)).filter((m) => m.m.raw === -1).length;
    expect([slow('A1'), slow('A2')]).toEqual([1, 0]);
    t.act('ability:core.bearer#act.give', 'A2');
    expect([slow('A1'), slow('A2'), t.obj('map').held]).toEqual([0, 1, t.id('A2')]);
  });
  it('scn.undermarches-2 (13058): a Hero of Size 2 beside the Stone delivers the Map, whichever of their squares is the near one', () => {
    for (const [dx, dy] of [[-2, 0], [1, 0], [0, -2], [0, 1]] as XY[]) {
      const t = bare({ mode: 'pvpve', size: 1 });
      t.put('A1', 'map'); fresh(t, 'A1').start('A1').act(t.way('map', 'take')).end();
      const [x, y] = xy(t, t.obj('stone').sq);
      t.set((s) => { for (const o of s.objs) if (o.kind === 'chest') o.sq = 0; });
      grant(t, 'A1', 'Huge', { q: 'size', v: 1 }); t.set((s) => { s.units[t.id('A1')].sz = 2; }); stand(t, 'A1', x + dx, y + dy);
      if (y + dy + 1 > 35 || t.cells('A1').some((q) => G2(t.s).type[q] !== 0 || pit(t, q))) continue;
      fresh(t, 'A1').start('A1').act(t.way('stone', 'deliver'));
      expect(t.end_, `${dx},${dy}`).toMatchObject({ winner: 0, grade: 'win' });
    }
  });
  it('scn.undermarches-2 (13058): a bearer who falls beside the Stone drops the Map there, and has not placed it', () => {
    const t = bare({ mode: 'pvpve', size: 2 });
    t.put('A1', 'map'); fresh(t, 'A1').start('A1').act(t.way('map', 'take')).end();
    t.put('A1', 'stone').fell('A1');
    expect([t.obj('map').held, t.gap('map', 'stone') <= 1.5, t.end_]).toEqual([-1, true, null]);
  });
  it('mon.chasm-stalker.lurker (13038): "or when that Stalker attacks": in the Monster Phase it comes out at Heroes who cannot see its marker, if it can reach them', () => {
    for (const near of [true, false]) {
      const t = bare({ size: 2 }), [x, y] = xy(t, t.s.map.marks.w1[0]), away = y < xy(t, t.s.map.marks.w2[0])[1] ? -1 : 1;
      stand(t, 'A1', x, y + away * (near ? 4 : 11)); stand(t, 'A2', x + 1, y + away * (near ? 4 : 11));
      for (const w of ['A1', 'A2']) grant(t, w, 'Fog', { q: 'sight', v: 2 });
      hide(t); t.fire('monsterPhaseStart');
      expect([t.u('stalker1').at, t.u('stalker2').at], String(near)).toEqual([near ? 'in' : 'reserve', 'reserve']);
      if (near) expect([t.obj('w1').gone, t.gap('stalker1', t.s.map.marks.w1[0])]).toEqual([true, 0]);
    }
  });
  it('mon.chasm-stalker.lurker (13038): whoever stands on the marker keeps their place, and a Knocked Out Hero sees nothing', () => {
    const t = bare({ size: 2 }), q = t.s.map.marks.w1[0]; bald(t, 'A1', 'A2');
    stand(t, 'A1', ...xy(t, q)); stand(t, 'A2', 0, 0); t.fell('A1').fell('A2'); hide(t); t.fire('moveEnd');
    expect(t.u('stalker1').at).toBe('reserve');
    t.set((s) => { const u = s.units[t.id('A1')]; u.hp = 5; u.cond = []; }); t.fire('actStart');
    expect([t.u('stalker1').at, t.u('A1').sq]).toEqual(['in', q]);
    expect(t.gap('stalker1', q)).toBeLessThanOrEqual(1);
  });
  it('mon.chasm-stalker.entangling-spittle (13028): 6" is in reach and 7" is not; a nearer Hero who is Knocked Out or Invisible is not the nearest visible enemy', () => {
    const go = (d: number, second?: (t: Scene) => void): boolean => {
      const t = only(scene(C, { size: 2 }).clear(), 'stalker1'); bald(t, 'A1', 'A2');
      t.set((s) => { for (const o of s.objs) if (o.kind === 'chest') o.sq = 0; });
      // Rows 10 to 13 of the start side, in front of the Chasm, are open round the Map.
      stand(t, 'stalker1', 12, 11); stand(t, 'A1', 12 + d, 11); stand(t, 'A2', 0, 0);
      t.set((s) => { for (const h of ['A1', 'A2']) s.units[t.id(h)].hp = 30; });
      if (second) { stand(t, 'A2', 12, 9); second(t); } else t.set((s) => { s.units[t.id('A2')].at = 'gone'; });
      t.free().start('stalker1'); return has(t, 'A1', 'immobilized') && !has(t, 'A2', 'immobilized');
    };
    expect([go(6), go(7)]).toEqual([true, false]);
    expect(go(4, (t) => t.fell('A2'))).toBe(true);
    expect(go(4, (t) => t.ops('', [{ op: 'cond', to: '$x', c: 'invisible', until: 'adventure' }], { x: t.id('A2') }))).toBe(true);
  });
  const clawed = (hp: number, av: number, o: { cond?: string; z?: number } = {}): Scene => {
    const t = only(scene(C, { size: 2, lvl: 1 }).clear(), 'stalker1'), [x, y] = onEdge(t, false); bald(t, 'A1', 'A2');
    stand(t, 'A2', 2, 2); stand(t, 'A1', x, y); stand(t, 'stalker1', x, y - 1);
    t.set((s) => { const u = s.units[t.id('A1')]; u.hp = hp; u.av = av; });
    if (o.cond) grant(t, 'A1', 'Rooted', { q: 'noForced' });
    t.ops('', [{ op: 'cond', to: '$x', c: 'immobilized' }], { x: t.id('A1') });
    if (o.z) { grant(t, 'A1', 'Wings', { q: 'fly', v: 5 }); grant(t, 'A1', 'Hover', { q: 'custom', if: "e('k') == 'hover'" }); t.set((s) => { s.units[t.id('A1')].z = o.z!; }); }
    return t.free().start('stalker1');
  };
  it('mon.chasm-stalker.clinging-claws (13031): no damage, no Slide; and no Slide of somebody who cannot be moved', () => {
    expect(clawed(30, 20).u('A1').at).toBe('in');
    expect(clawed(30, 0, { cond: 'x' }).u('A1').at).toBe('in');
  });
  it('mon.chasm-stalker.clinging-claws (13031): a Hero in the air above a Ledge is not on it, so the claws hurt and do not Slide', () => {
    const t = clawed(16, 0, { z: 1 });
    expect([t.u('A1').hp < 16, t.evs('forced').length, t.u('A1').at]).toEqual([true, 0, 'in']);
  });
  it('mon.chasm-stalker.clinging-claws (13031), chasm-fall (13052): a Hero whom the claws bring to 0 HP goes over the edge too, and marks a second Wound there (D-926)', () => {
    const t = clawed(1, 0);
    expect([t.u('A1').at, t.u('A1').wounds, t.u('A1').hp]).toEqual(['gone', 2, 0]);
  });
  it('scn.undermarches-2.chasm-fall (13052): Temporary HP does not help, an Injuries Roll that restores HP does not either, and a third Wound is death', () => {
    const t = bare({ size: 2 }); bald(t, 'A1', 'A2');
    stand(t, 'A1', ...onEdge(t)); t.set((s) => { const u = s.units[t.id('A1')]; u.hp = 12; u.thp = 6; });
    shove(t, 'A1'); expect([t.u('A1').at, t.u('A1').wounds]).toEqual(['gone', 1]);
    stand(t, 'A2', ...onEdge(t)); t.set((s) => { const u = s.units[t.id('A2')]; u.hp = 12; u.wounds = 2; });
    shove(t, 'A2'); expect([t.u('A2').at, t.u('A2').wounds]).toEqual(['dead', 3]);
    for (let die = 1; die <= 20; die++) {
      const v = bare({ size: 2 }); bald(v, 'A1'); stand(v, 'A1', ...onEdge(v)); v.dice([20, die]); try { shove(v, 'A1'); } catch { continue; }
      expect(['gone', 'dead'], `die ${die}`).toContain(v.u('A1').at); expect(v.j.left(0).map((u) => u.id)).not.toContain(v.id('A1'));
    }
  });
  it('scn.undermarches-2.chasm-fall (13052): the last Hero in the Chasm ends solo play, and in competitive play the others go on', () => {
    const t = bare({ size: 1 }); bald(t, 'A1'); stand(t, 'A1', ...onEdge(t)); shove(t, 'A1');
    expect(t.judge().end_).toMatchObject({ grade: 'catastrophe' });
    const u = bare({ mode: 'pvpve', size: 1 }); bald(u, 'A1'); stand(u, 'A1', ...onEdge(u)); shove(u, 'A1');
    expect(u.judge().end_).toBeNull();
  });
  it('scn.undermarches-2.chasm-fall (13054): a Hero may decline, and one with a Fly Speed may pay 1 of 3 AP; the Map stays with whoever is caught', () => {
    for (const yes of [true, false]) {
      const t = bare({ size: 2 }); bald(t, 'A1'); t.put('A1', 'map'); fresh(t, 'A1').start('A1').act(t.way('map', 'take')).end();
      grant(t, 'A1', 'Wings', { q: 'climb', v: 5 }); stand(t, 'A1', ...onEdge(t)); t.set((s) => { s.units[t.id('A1')].ap = 3; });
      t.say(yes ? 'yes' : 'no'); shove(t, 'A1');
      expect([t.u('A1').at, t.obj('map').gone ?? false]).toEqual(yes ? ['in', false] : ['gone', true]);
      if (yes) expect([t.u('A1').ap, t.obj('map').held]).toEqual([2, t.id('A1')]);
    }
  });
  it('scn.undermarches-2.chasm-fall (13054): caught on a failed Crumbling Check, they are Prone on a Ledge with their HP', () => {
    const t = bare({ size: 1 }); bald(t, 'A1'); grant(t, 'A1', 'Claws', { q: 'climb', v: 5 });
    stand(t, 'A1', ...onEdge(t, true)); const hp = t.u('A1').hp; fresh(t, 'A1').start('A1');
    t.say('yes'); t.dice([20, 1]); t.end();
    expect([t.u('A1').at, has(t, 'A1', 'prone'), t.u('A1').hp, t.u('A1').ap]).toEqual(['in', true, hp, t.u('A1').apMax - 2]); // Wait, and the 1 AP
    expect(ledges(t).some((f) => f.cells.includes(t.u('A1').sq))).toBe(true);
  });
  it('scn.undermarches-2.chasm-fall (13012): the Check of a Crumbling Ledge is a Terrain Check (529)', () => {
    const t = bare({ size: 1 }); bald(t, 'A1');
    grant(t, 'A1', 'Sure foot', { q: 'checkAdv', if: "kind == 'terrain' || resists('terrain')" });
    stand(t, 'A1', ...onEdge(t, true)); fresh(t, 'A1').start('A1');
    t.dice([20, 1], [20, 20]); t.end();
    expect([t.left, t.u('A1').at]).toEqual([0, 'in']);
  });
  it('scn.undermarches-2.chasm-fall (13012): who hovers above a Crumbling Ledge does not stand on it', () => {
    const t = bare({ size: 1 }); bald(t, 'A1'); grant(t, 'A1', 'Wings', { q: 'fly', v: 5 }); grant(t, 'A1', 'Hover', { q: 'custom', if: "e('k') == 'hover'" });
    stand(t, 'A1', ...onEdge(t, true)); t.set((s) => { s.units[t.id('A1')].z = 6; }); fresh(t, 'A1').start('A1'); t.dice([20, 1], [20, 1]); t.end();
    expect(t.left).toBe(2);
  });
  it('mon.chasm-stalker (13022): each is worth 2 x (2 + 4 x APL), and mon.chasm-stalker.tenacious (13036) covers no other condition', () => {
    const t = only(scene(C, { mode: 'pvpve', size: 1, lvl: 2 }).clear(), 'stalker1', 'stalker2');
    t.ops('A1', [{ op: 'cond', to: '$x', c: 'prone' }], { x: t.id('stalker1') }); expect(has(t, 'stalker1', 'prone')).toBe(true);
    t.fell('stalker1', 'A1').fell('stalker2', 'B1'); expect([t.coins(0), t.coins(1)]).toEqual([20, 20]);
  });
  it('mon.chasm-stalker.target-priority (13026): the bearer goes before a Hero on a Ledge, however hurt, and a Hero who is only near one has no rank', () => {
    const t = only(scene(C, { size: 3 }).clear(), 'stalker1'), [x, y] = onEdge(t);
    stand(t, 'A1', x, y);
    const rank = (w: string): number => priority(t.s, t.u('stalker1'), t.u(w)) ?? -1, first = xy(t, ledges(t)[0].cells[0]);
    stand(t, 'A2', first[0], 13);
    t.set((s) => { const o = s.objs.find((q) => q.key === 'map')!; o.held = t.id('A3'); o.sq = -1; s.units[t.id('A3')].carry = [o.id]; });
    expect(rank('A3')).toBeGreaterThan(rank('A1')); expect(rank('A1')).toBeGreaterThan(rank('A2')); expect(rank('A2')).toBe(0);
    // Above a Ledge is not on it.
    t.set((s) => { s.units[t.id('A1')].z = 6; }); expect(rank('A1')).toBe(0);
  });
});

describe('The closer: the corrections of the first audit', () => {
  const bearer = (o: Parameters<typeof scene>[1] = {}): Scene => { const t = bare({ mode: 'pvpve', size: 2, ...o }); bald(t, 'A1', 'A2'); t.put('A1', 'map'); fresh(t, 'A1').start('A1').act(t.way('map', 'take')).end(); return t; };
  /** An open 2x2 place for a Hero of Size 2 whose nearest square is `d` from the Stone. */
  const wide = (t: Scene, d: number): XY => {
    t.set((s) => { for (const o of s.objs) if (o.kind === 'chest') o.sq = 0; }); grant(t, 'A1', 'Huge', { q: 'size', v: 1 }); t.set((s) => { s.units[t.id('A1')].sz = 2; });
    const [x, y] = xy(t, t.obj('stone').sq);
    for (const [dx, dy] of [[-1 - d, 0], [d, 0], [0, -1 - d], [0, d]] as XY[]) {
      const l = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => at(t, x + dx + a, y + dy + b));
      if (y + dy >= 0 && y + dy + 1 < 36 && l.every((q) => G2(t.s).type[q] === 0 && !pit(t, q) && t.s.units.every((u) => u.at !== 'in' || u.id === t.id('A1') || u.sq !== q))) return [x + dx, y + dy];
    }
    throw new Error('no room');
  };
  it('scn.undermarches-2 (13058), closer: "place" is a deed: an enemy effect that makes the bearer drop the Map beside the Stone delivers nothing', () => {
    const t = bearer(); t.put('A1', 'stone'); expect(t.gap('A1', 'stone')).toBeLessThanOrEqual(1);
    t.ops('stalker1', [{ op: 'object', how: 'drop', of: 'carried', to: '$x', if: "o('goal')" }], { x: t.id('A1') }).judge();
    expect([t.obj('map').held, t.u('A1').hp > 0, t.end_]).toEqual([-1, true, null]);
    // Whoever picks it up and puts it down there has placed it.
    t.put('B1', t.obj('map').sq); fresh(t, 'B1').start('B1').act(t.way('map', 'take')).end(); t.put('B1', 'stone'); fresh(t, 'B1').start('B1').act('ability:core.bearer#act.place');
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win' });
  });
  it('scn.undermarches-2 (13058), closer: to hand the Map over beside the Stone is not to place it', () => {
    const t = bearer(); t.put('A1', 'stone').put('A2', 'A1'); fresh(t, 'A1').start('A1').act('ability:core.bearer#act.give', 'A2');
    expect([t.obj('map').held, t.end_]).toEqual([t.id('A2'), null]);
  });
  it('scn.undermarches-2 (13058), closer: a Hero of Size 2 who puts the Map down beside the Stone delivers it, and from 2" away does not', () => {
    for (const d of [1, 2]) {
      const t = bearer(), p = wide(t, d); stand(t, 'A1', ...p); expect(t.gap('A1', 'stone')).toBe(d);
      fresh(t, 'A1').start('A1');
      if (d === 2) expect(t.no(t.way('stone', 'deliver'))).toBeTruthy();
      t.act('ability:core.bearer#act.place');
      if (d === 2) { expect([t.obj('map').held, t.end_]).toEqual([-1, null]); continue; }
      expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
      expect(t.gap('map', 'stone')).toBeLessThanOrEqual(1.5);
      expect(t.coins(0)).toBe(8 * t.j.coin);
    }
  });
  /** A Hero so many inches straight out from the first marker, who sees 2" only. */
  const stalked = (d: number, more?: (t: Scene) => void): Scene => {
    const t = bare({ size: 2 }), [x, y] = xy(t, t.s.map.marks.w1[0]), away = y < xy(t, t.s.map.marks.w2[0])[1] ? -1 : 1; bald(t, 'A1', 'A2');
    t.set((s) => { for (const o of s.objs) if (o.kind === 'chest') o.sq = 0; });
    stand(t, 'A1', x, y + away * d); t.set((s) => { s.units[t.id('A2')].at = 'gone'; s.units[t.id('A1')].hp = 60; });
    grant(t, 'A1', 'Fog', { q: 'sight', v: 2 }); hide(t); more?.(t); return t;
  };
  it('mon.chasm-stalker.lurker (13038), closer: Speed 5" and 1" of reach is 6": at 6" it comes out, at 7" not, and at no other moment; not at a Hero who is Hidden or at 0 HP', () => {
    const out = (d: number, more?: (t: Scene) => void): string => stalked(d, more).fire('monsterPhaseStart').u('stalker1').at;
    expect([out(6), out(7)]).toEqual(['in', 'reserve']);
    expect(stalked(6).fire('moveEnd').fire('actEnd').u('stalker1').at).toBe('reserve');
    expect(out(6, (t) => t.set((s) => { s.units[t.id('A1')].cond.push({ c: 'hidden' } as never); }))).toBe('reserve');
    expect(out(6, (t) => { t.fell('A1'); hide(t); })).toBe('reserve');
  });
  it('mon.chasm-stalker.lurker (13038), closer: whoever comes out to attack is Awake and acts in that same Monster Phase', () => {
    const t = stalked(4); t.free().run((g) => g.push('phase.monster', {}));
    expect(t.u('stalker1').at).toBe('in');
    expect(t.last.some((e) => e.t === 'ai' && e.u === t.id('stalker1'))).toBe(true);
    expect(has(t, 'A1', 'immobilized') || t.evs('attack').length > 0).toBe(true);
  });
  it('scn.undermarches-2.chasm-fall (13012), closer: the Check is DEX, comes at the end of each activation, and falls on a Hero with wings who stands on the Ledge', () => {
    const t = bare({ size: 2 }); bald(t, 'A1'); grant(t, 'A1', 'Wings', { q: 'fly', v: 5 }); stand(t, 'A1', ...onEdge(t, true));
    for (let i = 0; i < 2; i++) { fresh(t, 'A1').start('A1'); t.dice([20, 20, 'DEX']); t.end(); expect([t.left, t.u('A1').at]).toEqual([0, 'in']); }
    fresh(t, 'A1').start('A1'); t.dice([20, 1, 'DEX'], [20, 20]); t.say('no'); t.end(); expect(t.u('A1').at).toBe('gone');
    // An ally's activation asks nothing of whoever stands there.
    const v = bare({ size: 2 }); bald(v, 'A1', 'A2'); stand(v, 'A1', ...onEdge(v, true)); stand(v, 'A2', 2, 2); fresh(v, 'A2').start('A2'); v.dice([20, 1]); v.end(); expect(v.left).toBe(1);
  });
  it('scn.undermarches-2.chasm-fall (13052), closer: a bearer who fails the Check of a Crumbling Ledge is Defeated, and the Map is lost for good', () => {
    const t = bearer(); stand(t, 'A1', ...onEdge(t, true)); fresh(t, 'A1').start('A1'); t.dice([20, 1, 'DEX'], [20, 20]); t.end();
    expect([t.u('A1').at, t.u('A1').wounds, t.obj('map').gone, t.end_]).toEqual(['gone', 1, true, null]);
  });
  it('scn.undermarches-2.chasm-fall (13054), closer: a Hireling with a Climb Speed may catch themselves for 1 AP too, and one without falls', () => {
    for (const climbs of [true, false]) {
      const t = bare({ size: 2 }); bald(t, 'A1', 'A2'); if (climbs) grant(t, 'A2', 'Claws', { q: 'climb', v: 5 });
      stand(t, 'A2', ...onEdge(t)); t.set((s) => { const u = s.units[t.id('A2')]; u.kind = 'hireling'; u.ap = 1; }); t.say('yes'); shove(t, 'A2');
      if (climbs) expect([t.u('A2').at, t.u('A2').ap, has(t, 'A2', 'prone')]).toEqual(['in', 0, true]); else expect(t.u('A2').at).not.toBe('in');
    }
  });
  it('mon.chasm-stalker.clinging-claws (13031), closer: a Crumbling Ledge is a Ledge, and wings do not help a Hero who stands on it without AP', () => {
    const t = only(scene(C, { size: 2, lvl: 1 }).clear(), 'stalker1'), [x, y] = onEdge(t, true); bald(t, 'A1', 'A2');
    stand(t, 'A2', 2, 2); stand(t, 'A1', x, y); stand(t, 'stalker1', x, y - 1); grant(t, 'A1', 'Wings', { q: 'fly', v: 5 });
    t.set((s) => { const u = s.units[t.id('A1')]; u.hp = 30; u.av = 0; u.ap = 0; });
    t.ops('', [{ op: 'cond', to: '$x', c: 'immobilized' }], { x: t.id('A1') }); t.free().start('stalker1');
    expect([t.u('A1').at, t.u('A1').wounds]).toEqual(['gone', 1]);
  });
  it('mon.chasm-stalker.target-priority (13026), closer: a Crumbling Ledge counts, wings folded or not, and two such Heroes rank alike', () => {
    const t = only(scene(C, { size: 3 }).clear(), 'stalker1'); bald(t, 'A1', 'A2', 'A3');
    stand(t, 'A1', ...onEdge(t, true)); stand(t, 'A2', ...onEdge(t, false)); stand(t, 'A3', 2, 2); grant(t, 'A1', 'Wings', { q: 'fly', v: 5 });
    const rank = (w: string): number => priority(t.s, t.u('stalker1'), t.u(w)) ?? -1;
    expect(rank('A1')).toBe(rank('A2')); expect(rank('A1')).toBeGreaterThan(rank('A3'));
    // The Map on the far shore still goes first.
    t.set((s) => { const o = s.objs.find((q) => q.key === 'map')!; o.held = t.id('A3'); o.sq = -1; s.units[t.id('A3')].carry = [o.id]; });
    expect(rank('A3')).toBeGreaterThan(rank('A1'));
  });
});

describe('sweep 3', () => {
  it('scn.undermarches-2 (13058), sweep 3: a Push that ends beside the Stone delivers nothing, and the placing wins at once, although the rivals have more Coins', () => {
    const t = bare({ mode: 'pvpve', size: 2 }); bald(t, 'A1', 'A2', 'B1');
    t.put('A1', 'map'); fresh(t, 'A1').start('A1').act(t.way('map', 'take')).end();
    t.ops('B1', [{ op: 'coins', n: '900' }]);
    t.put('A1', 'stone'); t.fire('forcedEnd').judge();
    expect([t.obj('map').held, t.end_]).toEqual([t.id('A1'), null]);
    fresh(t, 'A1').start('A1').act(t.way('stone', 'deliver'));
    expect(t.end_).toMatchObject({ winner: 0 });
    expect(t.coins(0)).toBe(8 * t.j.coin);
  });
  it('scn.undermarches-2 (13058), sweep 3: put down two squares from the Stone it is not delivered, and a bearer who falls after that does not deliver it either', () => {
    const t = bare({ mode: 'pvpve', size: 2 }); bald(t, 'A1', 'A2');
    t.put('A1', 'map'); fresh(t, 'A1').start('A1').act(t.way('map', 'take')).end();
    const [x, y] = xy(t, t.obj('stone').sq), far = ([[3, 0], [-3, 0], [0, 3], [0, -3]] as XY[]).find(([a, b]) => { const q = at(t, x + a, y + b); return x + a >= 0 && x + a < 36 && y + b >= 0 && y + b < 36 && G2(t.s).type[q] === 0 && !pit(t, q) && t.s.units.every((u) => u.at !== 'in' || u.sq !== q); })!;
    stand(t, 'A1', x + far[0], y + far[1]); fresh(t, 'A1').start('A1').act('ability:core.bearer#act.place').end();
    expect([t.obj('map').held, t.end_]).toEqual([-1, null]);
    t.put('A1', 'stone').fell('A1');
    expect(t.end_).toBeNull();
  });
});
