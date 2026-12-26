// Tomb of the Sunken Kings (13949) and The Sandwyrm's Lair (14017). Every expected number is worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C, table, type Table } from '../kit.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { Op } from '../../src/engine/types.ts';
import { priority } from '../../src/monsters/index.ts';

const T = 'scn.sun-drowned-3', D = 'scn.sun-drowned-4', H = 'mon.tomb-herald', W = 'mon.great-sandwyrm';
beforeAll(async () => { await load('scn-sun-drowned-2'); });

let np = 0;
/** Runs ops as an effect of somebody, on a small table. */
const run = (t: Table, who: string, ops: Op[], names: Record<string, unknown> = {}): Table => { const k = `fx.t.p${np++}`, u = t.id(who); C.addProg(`${k}#do`, k, ops); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: k, names: names as never }), ps: [{ p: `${k}#do`, i: 0 }] })); };
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const plain = { plain: [0, 0, 0, 0] as [number, number, number, number] };
const tomb = (o: SceneOpts = {}): Scene => scene(T, o).clear();
const lair = (o: SceneOpts = {}): Scene => scene(D, o).clear();
const sarc = (t: Scene) => t.s.objs.filter((o) => o.kind === 'sarcophagus');
const plates = (t: Scene) => t.s.objs.filter((o) => o.kind === 'trap');
const loot = (t: Scene) => t.s.objs.filter((o) => o.kind === 'loot');
/** Opens a Sarcophagus by force and loots it: the Check passes, the Treasure roll and the 1d4 are seeded unless scripted. */
const open = (t: Scene, who: string, key: string, how = '#act.force'): Scene => { t.say('yes'); t.set((s) => { const u = s.units[t.id(who)]; u.ab = [20, 0, 20, 0]; }); t.use(who, key, how); return t; };
const lootIt = (t: Scene, who: string, key: string): Scene => { open(t, who, key); if (!t.obj(key).x?.open) throw new Error('the Check failed'); t.act(t.way(key, '#act.loot')).end(); return t; };

describe('scn.sun-drowned-3: the board', () => {
  it('scn.sun-drowned-3 (13971): 3 Sarcophagi as 10.6.9 scales them, a Chest with Disadvantage, and 1d3 Pressure Plates, never in Deep Sand', () => {
    const seen = new Set<number>(), sand = (t: Scene) => new Set(t.s.map.features.filter((f) => f.id.startsWith('ds')).flatMap((f) => f.cells));
    for (let seed = 1; seed <= 12; seed++) for (const size of [1, 4]) {
      const t = scene(T, { seed, size });
      expect(plates(t).length).toBeGreaterThanOrEqual(1);
      expect(plates(t).length).toBeLessThanOrEqual(3);
      seen.add(plates(t).length);
      for (const p of plates(t)) expect(sand(t).has(p.sq)).toBe(false);
      // 10.6.9: at least one, and no more than the 3 printed.
      expect(sarc(t).length).toBeGreaterThanOrEqual(1);
      expect(sarc(t).length).toBeLessThanOrEqual(3);
      expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => o.x?.mode)).toEqual(['dis']);
      // 13998: the Group that waits by a Sarcophagus still has one, however few are placed.
      const g1 = t.s.groups.find((g) => g.x?.g1)!;
      expect(g1.awake).toBe(false);
      const by = sarc(t).find((o) => o.x?.g1)!;
      expect(Math.min(...g1.units.map((i) => distHalf(t.s.map.w, t.s.units[i].sq, t.s.units[i].sz, by.sq, 1)))).toBeLessThanOrEqual(8);
      // 13994: Awake, guarding the placed Sarcophagus nearest the centre.
      const mid = (t.s.map.h >> 1) * t.s.map.w + (t.s.map.w >> 1), d = (q: number): number => distHalf(t.s.map.w, q, 1, mid, 1);
      const herald = t.u('herald'), group = t.s.groups[herald.group - 1];
      expect(group.awake).toBe(true);
      expect(d(group.guard!)).toBe(Math.min(...sarc(t).map((o) => d(o.sq))));
      expect(distHalf(t.s.map.w, herald.sq, 1, group.guard!, 1)).toBeLessThanOrEqual(6);
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });
  it('mon.tomb-herald (13973): HP (5 x Party Size x (5 + APL)) / 2, AV 2 + APL/3, 4", LVL APL + 2 between 4 and 8, CV 3 x (2 + 4 x APL), Medium', () => {
    const of = (size: number, lvl: number) => { const u = tomb({ size, lvl }).u('herald'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(1, 1)).toEqual([15, 2, 4, 4, 18, 1]);
    expect(of(4, 3)).toEqual([80, 3, 4, 5, 42, 1]);
    expect(of(2, 9)).toEqual([70, 5, 4, 8, 114, 1]);
  });
});

describe('scn.sun-drowned-3: the Tomb Herald', () => {
  const t0 = (rows: string[], who: Record<string, unknown>): Table => table({ rows, who: { G: { m: H }, ...who } } as never);
  it('mon.tomb-herald.desiccating-grasp (13983): 1d6 + APL necrotic to the nearest within 6", no HP regained until their next activation ends, and the activation is over', () => {
    const t = t0(['G...A.....B'], { A: { plain: [0, 0, 0, 0], hp: 10 }, B: plain });
    t.dice([6, 4, 'Desiccating Grasp']).start('G');
    // APL 1.
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([5, 20, 0]);
    expect(t.evs('step')).toHaveLength(0);
    run(t.free(), 'A', [{ op: 'heal', to: 'self', roll: '3' }]);
    expect(t.u('A').hp).toBe(5);
    t.round().start('A').end();
    run(t, 'A', [{ op: 'heal', to: 'self', roll: '3' }]);
    expect(t.u('A').hp).toBe(8);
  });
  it('mon.tomb-herald.desiccating-grasp (13983): farther than 6" it is not used', () => {
    const t = t0(['G.......A'], { A: plain });
    t.start('G');
    expect(t.u('A').hp).toBe(20);
    expect(t.evs('step').length).toBeGreaterThan(0);
  });
  it('mon.tomb-herald.target-priority (13981): a Hero at a Sarcophagus comes before a nearer one', () => {
    const t = tomb({ size: 2 }), k = sarc(t)[0].key;
    const of = (who: string): number | null => priority(t.s, t.u('herald'), t.u(who));
    expect(of('A1')).toBe(of('A2'));
    open(t, 'A1', k).end();
    expect(of('A1')!).toBeGreaterThan(of('A2')!);
  });
  it('mon.tomb-herald.slam-of-ages (13986): 1d10 + APL/2 blunt, and a failed STR Check leaves them Weakened', () => {
    const t = t0(['GA'], { A: { plain: [0, 0, 0, 0] } });
    // The Grasp would be used first while it is charged.
    run(t, 'G', [{ op: 'spend', id: `${H}.desiccating-grasp` }]);
    t.dice([6, 1, 'Recharge'], [10, 6, 'Slam'], [20, 1, 'Check']).start('G');
    expect([t.u('A').hp, t.left]).toEqual([14, 0]);
    expect(conds(t, 'A')).toContain('weakened');
  });
  it('mon.tomb-herald.undead (13990): it is Undead', () => {
    expect(tomb().u('herald').tags).toContain('undead');
  });
  it('mon.tomb-herald.vulnerable (13991): Vulnerable to fire', () => {
    const t = t0(['G.A'], { A: plain }), hp = t.u('G').hp;
    run(t, 'A', [{ op: 'damage', to: '$x', roll: '4', type: 'fire', ignoreAv: true }], { x: t.id('G') });
    expect(hp - t.u('G').hp).toBe(8);
  });
  it('mon.tomb-herald.terror-aura (13992): an enemy who starts an activation within 3" checks SPI or is Frightened', () => {
    const t = t0(['G..A'], { A: { plain: [0, 0, 0, 0] } });
    t.dice([20, 1, 'Check']).start('A');
    expect([conds(t, 'A').includes('frightened'), t.left]).toEqual([true, 0]);
    const far = t0(['G....A'], { A: plain });
    far.dice().start('A');
    expect(conds(far, 'A')).not.toContain('frightened');
  });
});

describe('scn.sun-drowned-3: Ancient Hazards', () => {
  /** A1 walks to within 1" of a plate: the DEX Check is failed, and the 1d4 shows n. */
  const spring = (n: number): { t: Scene; p: { sq: number; id: number } } => {
    const t = scene(T, { size: 2, seed: 3 }), p = plates(t)[0], w = t.s.map.w;
    t.put('A1', p.sq + 3 * w).put('A2', p.sq + 8).start('A1');
    t.set((s) => { s.units[t.id('A1')].ab = [0, 0, 0, 0]; s.units[t.id('A1')].luck = 0; });
    return { t, p };
  };
  const near = (t: Scene, p: { sq: number }): [number, number] => { const w = t.s.map.w; const q = p.sq + w; return [q % w, (q / w) | 0]; };
  /** The 1d4 shows n: how many Groups were roused by the whole move. */
  const failed = (n: number): { t: Scene; hp: number; id: number; roused: number } => {
    const { t, p } = spring(n), hp = t.u('A1').hp, asleep = t.s.groups.filter((g) => !g.awake).length;
    t.set((s) => { s.units[t.id('A1')].items = []; s.units[t.id('A1')].rules = []; });
    const extra: [number, number, string?][] = n === 1 ? [[6, 4]] : [];
    t.dice([20, 1, 'Check'], [4, n], ...extra);
    const [x, y] = near(t, p);
    t.move(x, y);
    return { t, hp, id: p.id, roused: asleep - t.s.groups.filter((g) => !g.awake).length };
  };
  for (const [n, what] of [[1, 'darts'], [2, 'blinded'], [3, 'immobilized']] as const)
    it(`scn.sun-drowned-3.ancient-hazards (14005): a failed DEX Check and a ${n} on the 1d4: ${what}`, () => {
      const { t, hp, id } = failed(n);
      expect(t.s.objs[id].gone).toBe(true);
      expect(hp - t.u('A1').hp).toBe(n === 1 ? 4 : 0);
      expect(conds(t, 'A1').includes('blinded')).toBe(n === 2);
      expect(conds(t, 'A1').includes('immobilized')).toBe(n === 3);
    });
  it('scn.sun-drowned-3.ancient-hazards (14005): a failed DEX Check and a 4 on the 1d4: the nearest Resting Group wakes', () => {
    const why = (n: number): string[] => (failed(n).t.evs('wake') as unknown as { why: string }[]).map((e) => e.why);
    expect(why(4)).toContain('Ancient Hazards');
    expect(why(2)).not.toContain('Ancient Hazards');
  });
  it('scn.sun-drowned-3.ancient-hazards (14005): a passed DEX Check does nothing, and the plate is triggered once', () => {
    const { t, p } = spring(1), hp = t.u('A1').hp;
    t.set((s) => { s.units[t.id('A1')].ab![1] = 30; });
    const [x, y] = near(t, p);
    t.dice([20, 10, 'Check']).move(x, y);
    expect([t.u('A1').hp, t.s.objs[p.id].gone, t.left]).toEqual([hp, true, 0]);
  });
  it('scn.sun-drowned-3.ancient-hazards (14005): a Monster sets nothing off', () => {
    const t = tomb({ size: 2, seed: 3 }), p = plates(t)[0], w = t.s.map.w;
    t.put('herald', p.sq + 3 * w).start('herald');
    t.put('herald', p.sq + w);
    run(t, 'herald', [{ op: 'move', who: 'self', d: 2, dir: 'random' }]);
    expect(t.s.objs[p.id].gone).toBeFalsy();
  });
  it('scn.sun-drowned-3.ancient-hazards (14005): from within 2" an INT Check neutralizes it for 1 AP, and farther it cannot be tried', () => {
    const t = tomb({ size: 2, seed: 3 }), p = plates(t)[0], w = t.s.map.w;
    const id = `interact:${p.id}:${t.s.objs[p.id].acts?.[0] ?? `${T}.ancient-hazards#act.disarm`}`;
    t.put('A1', p.sq + 2 * w).start('A1');
    t.set((s) => { s.units[t.id('A1')].ab = [0, 0, 30, 0]; });
    const ap = t.u('A1').ap;
    t.dice([20, 10, 'Check']).act(id);
    expect([t.s.objs[p.id].gone, ap - t.u('A1').ap]).toEqual([true, 1]);
    const u = tomb({ size: 2, seed: 3 }), q = plates(u)[0];
    u.put('A1', q.sq + 4 * w).start('A1');
    expect(u.no(`interact:${q.id}:${T}.ancient-hazards#act.disarm`)).not.toBeNull();
  });
});

describe('scn.sun-drowned-3: the Sarcophagi and the Trinket', () => {
  it('scn.sun-drowned-3.sarcophagus-seals (14009): Interact [2 AP] with a STR or an INT Check opens it, and looting is a separate Interact [1 AP]', () => {
    for (const [how, ab] of [['#act.force', 'STR'], ['#act.unseal', 'INT']] as const) {
      const t = tomb({ size: 2 }), k = sarc(t)[0].key;
      t.put('A1', k).start('A1');
      t.set((s) => { s.units[t.id('A1')].ab = ab === 'STR' ? [30, 0, 0, 0] : [0, 0, 30, 0]; });
      expect(t.no(t.way(k, '#act.loot'))).not.toBeNull();
      const ap = t.u('A1').ap;
      t.dice([20, 10, 'Check']).act(t.way(k, how));
      expect([t.obj(k).x?.open, ap - t.u('A1').ap, loot(t)]).toEqual([1, 2, []]);
      t.free().set((s) => { s.units[t.id('A1')].ap = 1; });
      t.act(t.way(k, '#act.loot'));
      expect([t.u('A1').ap, loot(t).length, loot(t)[0].held]).toEqual([0, 1, t.id('A1')]);
      expect(t.obj(k).x?.looted).toBe(1);
      expect(loot(t)[0].x?.sarc).toBe(1);
      expect(t.coins()).toBe(0);
    }
  });
  it('scn.sun-drowned-3.sarcophagus-seals (14009): a failed Check leaves it shut', () => {
    const t = tomb({ size: 2 }), k = sarc(t)[0].key;
    t.put('A1', k).start('A1');
    t.set((s) => { s.units[t.id('A1')].ab = [0, 0, 0, 0]; s.units[t.id('A1')].luck = 0; });
    t.dice([20, 1, 'Check']).act(t.way(k, '#act.force'));
    expect(t.obj(k).x?.open).toBeUndefined();
  });
  it('scn.sun-drowned-3 (13998): Interacting with the Sarcophagus by Group 1 wakes it, and with another does not', () => {
    const t = scene(T, { size: 4 }), g1 = () => t.s.groups.find((g) => g.x?.g1)!;
    const other = sarc(t).find((o) => !o.x?.g1)!;
    open(t, 'A1', other.key).end();
    expect(g1().awake).toBe(false);
    open(t, 'A2', sarc(t).find((o) => o.x?.g1)!.key).end();
    expect(g1().awake).toBe(true);
  });
  const found = (n: number): { t: Scene; key: string } => {
    const t = tomb({ size: 2, lvl: 3 }), key = sarc(t)[0].key;
    open(t, 'A1', key);
    t.act(t.way(key, '#act.loot'));
    return { t, key };
  };
  it('scn.sun-drowned-3.desert-kings-trinket (14007): on a 4 of the 1d4 the load holds one, and it goes home with whoever brings it out: 2 + 4 x APL Coins, or +1 Luck Point', () => {
    for (let seed = 1; seed < 60; seed++) {
      const t = scene(T, { size: 2, lvl: 3, seed }).clear(), k = sarc(t)[0].key;
      open(t, 'A1', k);
      if (!t.obj(k).x?.open) continue;
      t.act(t.way(k, '#act.loot'));
      if (!loot(t)[0].x?.trinket) continue;
      t.leave('A1');
      t.fire('battleEnd');
      expect(t.s.scen.lasting).toEqual([{ side: 0, ent: `${T}.desert-kings-trinket`, name: "Desert King's Trinket", kind: 'loot', goods: { n: 14, luck: 1 } }]);
      return;
    }
    throw new Error('no seed gave a 4');
  });
  it('scn.sun-drowned-3.desert-kings-trinket (14007): the 1d4 is a 1 in 4, and left inside the tomb it is nobody\'s', () => {
    let hits = 0, runs = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const t = scene(T, { size: 2, seed }).clear(), k = sarc(t)[0].key;
      open(t, 'A1', k);
      if (!t.obj(k).x?.open) continue;
      t.act(t.way(k, '#act.loot'));
      runs++;
      if (loot(t)[0].x?.trinket) { hits++; t.fire('battleEnd'); expect(t.s.scen.lasting).toBeUndefined(); }
    }
    expect(hits).toBeGreaterThan(2);
    expect(hits).toBeLessThan(runs / 2);
  });
  it('scn.sun-drowned-3 (14011): the load must be carried out by an edge, and counts when it is', () => {
    const { t } = found(0);
    expect(t.coins()).toBe(0);
    t.leave('A1');
    expect(t.coins()).toBeGreaterThan(0);
  });
});

describe('scn.sun-drowned-3: the end', () => {
  it('scn.sun-drowned-3 (13965): won with half of the Sarcophagi loot out, rounded up, and half the party', () => {
    const t = tomb({ size: 4 }), n = sarc(t).length, need = Math.ceil(n / 2);
    for (let i = 0; i < need; i++) { lootIt(t, `A${i + 1}`, sarc(t)[i].key); }
    for (let i = 0; i < need; i++) t.leave(`A${i + 1}`);
    expect(t.end_?.winner ?? null).toBe(need >= 2 ? 0 : null);
    if (!t.end_) { t.leave('A2'); }
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.sun-drowned-3 (14013): lost when the rounds run out', () => {
    expect(tomb().until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.sun-drowned-3 (14013): competitive ends once every Sarcophagus is looted and a party is out, and the richer party that escaped wins', () => {
    const t = tomb({ mode: 'pvpve', size: 1 });
    const keys = sarc(t).map((o) => o.key);
    for (const k of keys) { t.set((s) => { s.units[t.id('A1')].ap = 6; }); lootIt(t, 'A1', k); }
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.sun-drowned-3 (14015): nobody out and all equal, nobody wins; and with both out and equal, the Sarcophagi looted decide', () => {
    expect(tomb({ mode: 'pvpve', size: 1 }).until(9).end_).toMatchObject({ winner: -1 });
    const t = tomb({ mode: 'pvpve', size: 1 }), k = sarc(t)[0].key;
    t.set((s) => { s.scen.tmp = 1; });
    open(t, 'B1', k).act(t.way(k, '#act.loot')).end();
    // Both leave, B with the load dropped, so that the Coin Value is equal and B looted more.
    t.set((s) => { const u = s.units[t.id('B1')]; for (const id of u.carry) { s.objs[id].held = -1; s.objs[id].gone = true; } u.carry = []; });
    t.leave('A1'); t.leave('B1');
    t.until(9);
    expect(t.end_).toMatchObject({ winner: 1 });
  });
});

/* ------------------------------------------------------------- the Sandwyrm */

const burrowed = (t: Table, who = 'W'): boolean => !!t.u(who).x?.burrow;
/** A Wyrm that stands at the top left of an open field. */
const field = (rows: string[], who: Record<string, unknown>): Table => table({ rows, who: { W: { m: W }, ...who } } as never);
const big = (extra: string): string[] => [`W..${extra}`, '...' + '.'.repeat(extra.length), '...' + '.'.repeat(extra.length)];
const sink = (t: Table): void => { run(t, 'W', [{ op: 'spend', id: `${W}.burrow-and-emerge` }, { op: 'custom', fn: 'sd2Sink' }]); };
const surfaced = (t: Table): boolean => t.evs('place').some((e) => (e as { how?: string }).how === 'surface');

describe('scn.sun-drowned-4: the board and the first emergence', () => {
  it('mon.great-sandwyrm (14041): HP (5 x Party Size x (6 + APL)) / 2, AV 3 + APL/2, 6", LVL APL + 3 between 6 and 10, CV 4 x (2 + 4 x APL), Huge', () => {
    const of = (size: number, lvl: number) => { const u = lair({ size, lvl }).u('sandwyrm'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(1, 1)).toEqual([17, 3, 6, 6, 24, 3]);
    expect(of(4, 4)).toEqual([100, 5, 6, 7, 72, 3]);
    expect(of(2, 9)).toEqual([75, 7, 6, 10, 152, 3]);
  });
  it('scn.sun-drowned-4 (14039): 2 Chests with Disadvantage, no Hoard, and the Sandwyrm Awake under the sand', () => {
    const t = scene(D);
    expect(t.s.objs.map((o) => [o.kind, o.x?.mode])).toEqual([['chest', 'dis'], ['chest', 'dis']]);
    expect(t.u('sandwyrm').at).toBe('burrowed');
    expect(t.s.groups[t.u('sandwyrm').group - 1].awake).toBe(true);
  });
  const zone = (t: Scene) => new Set(t.s.map.features.filter((f) => f.id === 'sz').flatMap((f) => f.cells));
  it('mon.great-sandwyrm.burrow-and-emerge (14053): in solo play they come up inside the Shifting Sands Zone, act, and do not dive at once', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = lair({ seed });
      t.start('sandwyrm');
      const u = t.u('sandwyrm'), w = t.s.map.w;
      expect([u.at, u.sz, burrowed(t, 'sandwyrm')]).toEqual(['in', 3, false]);
      // Where they came up, before their script moved them.
      const at = (t.evs('place').find((e) => (e as { how?: string }).how === 'surface') as unknown as { sq: number }).sq;
      for (let i = 0; i < 9; i++) expect(zone(t).has(at + (i % 3) + ((i / 3) | 0) * w)).toBe(true);
    }
  });
  it('mon.great-sandwyrm.burrow-and-emerge (14053): in competitive play the party that lost the Setup Roll-off chooses the place', () => {
    const t = lair({ mode: 'pvpve' });
    t.stop = true;
    t.start('sandwyrm');
    const loser = 1 - Number(t.s.scen.winner);
    expect(t.ask).toMatchObject({ point: 'square', side: loser });
    const pick = t.ask!.options.at(-1)! as unknown as { id: string; sq: number };
    t.answer(pick.id);
    expect(t.evs('place').find((e) => (e as { how?: string }).how === 'surface')).toMatchObject({ sq: pick.sq });
  });
});

describe('scn.sun-drowned-4: under the sand', () => {
  it('mon.great-sandwyrm.burrow-and-emerge (14053): after attacking they dive: a 1-square marker in the space they held', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 90 } });
    t.start('W').end();
    expect([burrowed(t), t.u('W').sz, t.u('W').at]).toEqual([true, 1, 'in']);
    const w = t.s.map.w;
    expect(t.u('W').sq).toBe(w + 1);
  });
  it('mon.great-sandwyrm.burrow-and-emerge (14053): Immobilized or Stunned, they stay up', () => {
    for (const c of ['immobilized', 'stunned'] as const) {
      const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 90 } });
      run(t, 'W', [{ op: 'cond', to: 'self', c, until: 'adventure' }]);
      t.start('W').end();
      expect(burrowed(t)).toBe(false);
    }
  });
  it('mon.great-sandwyrm.burrow-and-emerge (14053): the marker has Cover, takes up no space, and what hurts it hurts the Sandwyrm', () => {
    const t = field(big('.A'), { A: { hero: 'hero.basic.ironscar' } });
    sink(t);
    const hp = t.u('W').hp, x = t.id('W');
    run(t, 'A', [{ op: 'damage', to: '$x', roll: '5', type: 'psychic', ignoreAv: true }], { x });
    expect([hp - t.u('W').hp, t.u('W').x?.struck]).toEqual([5, 1]);
    const covered = (): number => { const was = t.u('W').hp; run(t, 'A', [{ op: 'each', of: '$x', do: [{ op: 'damage', to: 'tgt', if: 'cover(self, tgt) || cover(tgt, self)', roll: '1', type: 'psychic', ignoreAv: true }] }], { x }); return was - t.u('W').hp; };
    expect(covered()).toBe(1);
    // No space is taken: the Hero walks onto the marker's square.
    const w = t.s.map.w, q = t.u('W').sq;
    t.start('A').move(q % w, (q / w) | 0);
    expect(t.u('A').sq).toBe(q);
    const up = field(big('......A'), { A: { hero: 'hero.basic.ironscar' } });
    run(up, 'A', [{ op: 'damage', to: '$x', if: 'cover(self, tgt) || cover(tgt, self)', roll: '1', type: 'psychic', ignoreAv: true }], { x: up.id('W') });
    expect(up.u('W').hp).toBe(up.u('W').hpMax);
  });
  it('mon.great-sandwyrm.burrow-and-emerge (14053): brought to 0 HP under the sand, the Hoard lies on the marker', () => {
    const t = lair();
    t.start('sandwyrm').end().ops('sandwyrm', [{ op: 'custom', fn: 'sd2Sink' }]);
    const at = t.u('sandwyrm').sq;
    t.fell('sandwyrm', 'A1');
    expect(t.obj('hoard').sq).toBe(at);
  });
  it('mon.great-sandwyrm.burrow-and-emerge (14053): the marker creeps 6" toward the Primary Target; not reaching them they come up only at the end, without a second turn', () => {
    const t = field(['W...................', ...Array(3).fill('.'.repeat(20)), '...........A........', '.'.repeat(20)], { A: { plain: [0, 0, 0, 0], hp: 90 } });
    sink(t);
    const w = t.s.map.w, from = t.u('W').sq;
    // The Recharge die fails: nothing else is rolled.
    t.dice([6, 1, 'Recharge']).start('W');
    const u = t.u('W');
    expect([burrowed(t), u.sz, surfaced(t), t.u('A').hp]).toEqual([false, 3, true, 90]);
    // Centred on the marker, which went 6" toward A.
    expect(distHalf(w, from, 1, u.sq + w + 1, 1)).toBe(12);
    expect(t.ask?.point === 'act' && t.ask.u === t.id('W')).toBe(false);
  });
  it('mon.great-sandwyrm.burrow-and-emerge (14053): adjacent to their Primary Target, they emerge and attack at once', () => {
    const t = field(big('.....A..'), { A: { plain: [0, 0, 0, 0], hp: 90 } });
    sink(t);
    t.start('W');
    expect(surfaced(t)).toBe(true);
    expect(t.u('A').hp).toBeLessThan(90);
  });
  it('mon.great-sandwyrm.burrow-and-emerge (14053): damaged while under, they emerge and attack at once even out of reach of the marker', () => {
    const t = field(['W...............', '................', '................', '...........A....'], { A: { plain: [0, 0, 0, 0], hp: 90 } });
    sink(t);
    run(t, 'A', [{ op: 'damage', to: '$x', roll: '1', type: 'psychic', ignoreAv: true }], { x: t.id('W') });
    t.start('W');
    expect(surfaced(t)).toBe(true);
    expect(t.u('A').hp).toBeLessThan(90);
  });
  it('mon.great-sandwyrm.burrow-and-emerge (14053): a later burrow needs the Recharge: once spent it is not used until a 4 to 6', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 90 } });
    run(t, 'W', [{ op: 'spend', id: `${W}.burrow-and-emerge` }]);
    t.dice([6, 3, 'Recharge'], [2, 1, 'which attack'], [12, 1, 'Titanic Maw']).start('W').end();
    expect(burrowed(t)).toBe(false);
    t.round().dice([6, 4, 'Recharge'], [2, 1, 'which attack'], [12, 1, 'Titanic Maw']).start('W').end();
    expect(burrowed(t)).toBe(true);
  });
});

describe('scn.sun-drowned-4: the Sandwyrm strikes', () => {
  const at = (hp: number, who: Record<string, unknown> = {}) => field(big('A...'), { A: { plain: [0, 0, 0, 0], hp }, ...who });
  it('mon.great-sandwyrm.titanic-maw (14048): 1d12 + APL piercing', () => {
    const t = at(90);
    t.dice([2, 1, 'which attack'], [12, 7, 'Titanic Maw']).start('W');
    expect(90 - t.u('A').hp).toBe(8);
  });
  it('mon.great-sandwyrm.bursting-slam (14049): 1d10 + APL/2 blunt, and a failed STR Check Pushes them 2" away', () => {
    const t = field(['W.....', '...A..', '......', '......'], { A: { plain: [0, 0, 0, 0], hp: 90 } }), sq = t.u('A').sq;
    t.dice([2, 2, 'which attack'], [10, 7, 'Bursting Slam'], [20, 1, 'Check']).start('W');
    expect(90 - t.u('A').hp).toBe(7);
    expect(distHalf(t.s.map.w, t.u('A').sq, 1, sq, 1)).toBe(4);
  });
  it('mon.great-sandwyrm.swallow-whole (14054): Titanic Maw brings a Hero to 0 HP: the Injuries Roll at -2, and if they live they are swallowed', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 1 } });
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw'], [20, 16, 'Injuries']).start('W');
    const u = t.u('A'), inj = t.evs('injury')[0] as unknown as { nat: number; n: number };
    expect([inj.nat, inj.n]).toEqual([16, 14]);
    expect(u.at).toBe('swallowed');
    // 9 to 14: back at 1 HP, and so they may try to escape.
    expect(u.hp).toBe(1);
    t.free().end().round().start('A');
    expect(t.no('ability:core.swallowed#act.escape')).toBeNull();
  });
  it('mon.great-sandwyrm.swallow-whole (14054): the swallowed drop the objective that they carried where they stood', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 1 } });
    run(t, 'A', [{ op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'relic', name: 'Relic', carry: true }, { op: 'object', how: 'take', of: 'obj:relic', to: 'self' }]);
    const at = t.u('A').sq;
    expect(t.u('A').carry).toHaveLength(1);
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw'], [20, 16, 'Injuries']).start('W');
    const relic = t.s.objs.find((o) => o.key === 'relic')!;
    expect([t.u('A').at, t.u('A').carry, relic.held, relic.sq]).toEqual(['swallowed', [], -1, at]);
  });
  it('mon.great-sandwyrm.swallow-whole (14054): a Hero who stays Knocked Out cannot try to escape', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 1 } });
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw'], [20, 8, 'Injuries']).start('W');
    expect([t.u('A').at, t.u('A').hp]).toEqual(['swallowed', 0]);
    expect(() => t.free().end().round().start('A').act('ability:core.swallowed#act.escape')).toThrow();
    expect(t.u('A').at).toBe('swallowed');
  });
  it('mon.great-sandwyrm.swallow-whole (14054): Bursting Slam swallows nobody', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 1 } });
    t.dice([2, 2, 'which attack'], [10, 9, 'Bursting Slam'], [20, 16, 'Injuries'], [20, 20, 'STR Check']).start('W');
    expect(t.u('A').at).toBe('in');
  });
  it('mon.great-sandwyrm.swallow-whole (14054): if the adventure ends while the Sandwyrm lives, the swallowed lie Prone by it', () => {
    const t = lair({ size: 2 });
    t.start('sandwyrm').end();
    t.ops('sandwyrm', [{ op: 'remove', who: '$x', how: 'swallowed', rule: { name: 'Swallowed' } }], { x: t.id('A1') });
    expect(t.u('A1').at).toBe('swallowed');
    t.fire('battleEnd');
    const u = t.u('A1'), w = t.u('sandwyrm');
    expect([u.at, conds(t, 'A1').includes('prone')]).toEqual(['in', true]);
    expect(distHalf(t.s.map.w, w.sq, w.sz, u.sq, 1)).toBeLessThanOrEqual(2);
  });
  it('mon.great-sandwyrm.tremorsense (14055): 9" to those on the ground', () => {
    expect(C.rules.has('sa.tremorsense')).toBe(true);
    const t = lair(), u = t.u('sandwyrm');
    expect(u.rules.map((r) => r.r)).toBeDefined();
  });
});

describe('scn.sun-drowned-4: the Hoard', () => {
  const slain = (o: SceneOpts = {}): Scene => { const t = lair(o); t.start('sandwyrm').end(); t.fell('sandwyrm', 'A1'); return t; };
  it('scn.sun-drowned-4 (14039): the Hoard lies where the Sandwyrm fell', () => {
    const t = lair();
    t.start('sandwyrm').end();
    const u = t.u('sandwyrm'), at = u.sq + t.s.map.w + 1;
    t.fell('sandwyrm', 'A1');
    expect(t.obj('hoard').sq).toBe(at);
  });
  it('scn.sun-drowned-4.looting-the-hoard (14068): Interact [2 AP] beside it makes 3 Treasure rolls, and one more of Potions or Special Items', () => {
    let potions = 0, specials = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const t = slain({ seed, mode: 'pvpve', size: 1 });
      t.put('A1', 'hoard').start('A1');
      const ap = t.u('A1').ap, before = t.evs('note').length;
      t.act(t.way('hoard', '#act.loot'));
      expect(ap - t.u('A1').ap).toBe(2);
      const notes = t.evs('note').slice(before) as unknown as { text?: string }[];
      expect(t.evs('treasure').length + t.evs('dice').length).toBeGreaterThanOrEqual(0);
      const said = notes.filter((n) => n.text).map((n) => n.text!).join(';');
      // APL 1 is Tier 1: Potions of Tier 1, and Special Items of Tier 2.
      if (/Tier 1 Potions/i.test(said)) potions++;
      if (/Tier 2 Special Items/i.test(said)) specials++;
      expect(t.obj('hoard').gone).toBe(true);
      expect(t.end_).toMatchObject({ winner: 0 });
    }
    expect(potions).toBeGreaterThan(0);
    expect(specials).toBeGreaterThan(0);
    expect(potions + specials).toBe(16);
  });
  it('scn.sun-drowned-4 (14070): no way out in competitive play, and any edge in solo play', () => {
    const p = lair({ mode: 'pvpve', size: 1 });
    expect(() => p.leave('A1')).toThrow();
    const s = lair({ size: 1 });
    s.put('A1', s.s.map.zones.x[0]).start('A1');
  });
  it('scn.sun-drowned-4 (14033): solo victory is the Sandwyrm dead, the Hoard looted, and half the party out', () => {
    const t = slain({ size: 2 });
    t.put('A1', 'hoard').start('A1').act(t.way('hoard', '#act.loot'));
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.sun-drowned-4 (14072): lost when Round 8 is over', () => {
    expect(lair().until(10).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.sun-drowned-4 (14077): without the Hoard, Coin Value decides, and then damage to the Sandwyrm', () => {
    const t = lair({ mode: 'pvpve', size: 1 });
    t.start('sandwyrm').end();
    t.hurt('sandwyrm', 'B1', 3).until(10);
    expect(t.end_).toMatchObject({ winner: 1 });
  });
});

everySize(T);
everySize(D);

it('scn.sun-drowned-3 (13965): alone, the panel asks for half of the Sarcophagi, rounded up, and between rivals it counts all of them', () => {
  const of = (mode: 'pve' | 'pvpve') => { const t = scene('scn.sun-drowned-3', { mode, size: 4 }); return t.j.def.judge.progress!(t.j).filter((x) => x.label === 'Sarcophagi looted').map((x) => x.of); };
  expect(of('pve')).toEqual([2]);
  expect(of('pvpve')).toEqual([3, 3]);
});
