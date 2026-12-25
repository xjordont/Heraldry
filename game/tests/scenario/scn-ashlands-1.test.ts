// The Fallen Observatory (12474) and The Guardian's Test (12542). Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { table, type Table, type Who } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { lightOf } from '../../src/engine/space.ts';
import { progress } from '../../src/scenarios/index.ts';

const O = 'scn.ashlands-1', G = 'scn.ashlands-2', SEN = 'mon.observatory-sentinel', GUARD = 'mon.guardian-construct';
beforeAll(async () => { await load('scn-ashlands-1'); });

const plain: Who = { plain: [0, 0, 0, 0] };
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, (t.u(who).sq / t.s.map.w) | 0];
const prone = (t: Table, who: string): boolean => t.u(who).cond.some((c) => c.c === 'prone');
/** The squares of a feature of the map. */
const piece = (t: Scene, id: string): number[] => t.s.map.features.find((f) => f.id === id)!.cells;
const stand = (t: Scene, who: string, q: number): Scene => { t.put(who, q); expect(t.u(who).sq).toBe(q); return t; };
/** Every Hero but one of each party is out of the way of a moment. */
const open = (t: Scene, x: number, y: number): number => y * t.s.map.w + x;

describe(`scn.ashlands-1: the board and the endings`, () => {
  for (const [mode, size, groups] of [['pve', 1, 2], ['pve', 2, 3], ['pve', 3, 4], ['pve', 4, 4], ['pvpve', 1, 3], ['pvpve', 2, 4], ['pvpve', 3, 5], ['pvpve', 4, 5]] as const)
    it(`scn.ashlands-1 (12474): laid out for ${size} a side, ${mode}`, () => {
      const t = scene(O, { mode, size, lvl: 2 }), rnd = t.s.groups.filter((g) => g.x?.rnd);
      expect(rnd).toHaveLength(groups);
      expect(rnd.every((g) => !g.awake)).toBe(true);
      expect(t.s.groups[t.u('sen').group - 1]).toMatchObject({ awake: true });
      expect(t.gap('sen', 'lens')).toBeLessThanOrEqual(2);
      expect(piece(t, 'dome')).toContain(t.u('sen').sq);
      // 12498 to 12500: 7 and 1 times 2 + 4 x 2, three fragments whatever the size (no scaling), and two Chests at Disadvantage on the platforms.
      expect(['lens', 'or1', 'or2', 'or3'].map((k) => t.obj(k).cv)).toEqual([70, 10, 10, 10]);
      expect(['pc1', 'pc2'].map((k) => [t.obj(k).x?.n, t.obj(k).x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
      expect(piece(t, 'p1')).toContain(t.obj('pc1').sq);
      expect(piece(t, 'p2')).toContain(t.obj('pc2').sq);
      for (const h of t.j.heroes(0)) expect(t.gap(h.sq, (t.s.scen.zone as string[])[0])).toBe(0);
      if (mode === 'pvpve') for (const h of t.j.heroes(1)) expect(t.gap(h.sq, (t.s.scen.zone as string[])[1])).toBe(0);
      expect(t.s.scen.clock).toBe(mode === 'pve' ? 'clock.collapse' : undefined);
    });
  const out = (t: Scene, who: string, ...keys: string[]): Scene => { for (const k of keys) { t.use(who, k); t.end(); t.set((s) => { s.units[t.id(who)].ap = 3; s.units[t.id(who)].acted = false; }); } return t.leave(who); };
  it(`scn.ashlands-1 (12490): solo, the Lens and one Fragment and half the party out is the victory`, () => {
    const t = scene(O, { size: 2 }).clear(true);
    out(t, 'A1', 'lens', 'or1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [7 * 6 + 6, 0] });
  });
  it(`scn.ashlands-1 (12490): solo, the Lens without a Fragment is no victory, and half of 4 is 2 Heroes`, () => {
    const t = scene(O, { size: 4 }).clear(true);
    out(t, 'A1', 'lens');
    expect(t.end_).toBeNull();
    out(t, 'A2', 'or2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    const u = scene(O, { size: 4 }).clear(true);
    out(u, 'A1', 'lens', 'or1');
    expect(u.end_).toBeNull();
    u.leave('A2');
    expect(u.end_).toMatchObject({ winner: 0 });
  });
  it(`scn.ashlands-1 (12490): solo, lost at the end of Round 8 with nothing out, and as a Withdrawal when all leave without the Lens`, () => {
    expect(scene(O).clear(true).until(9).end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    expect(scene(O).clear(true).leave('A1').leave('A2').end_).toMatchObject({ winner: -1, grade: 'withdrawal' });
  });
  it(`scn.ashlands-1 (12492): solo, the Collapse starts at the end of Round 4, and the Lens and the Fragments are its Primary Objectives`, () => {
    const t = scene(O).clear(true).until(4);
    expect(t.s.zones.filter((z) => z.name === 'Collapse')).toHaveLength(0);
    t.until(5);
    expect(t.s.zones.filter((z) => z.name === 'Collapse')).toHaveLength(1);
    expect(t.s.objs.filter((o) => o.x?.primary).map((o) => o.key)).toEqual(['lens', 'or1', 'or2', 'or3']);
  });
  it(`scn.ashlands-1 (12536): a relic goes out by any edge, and Chest contents must be carried out`, () => {
    const t = scene(O, { mode: 'pvpve' }).clear(true);
    t.use('A1', 'pc1');
    expect(t.s.objs.filter((o) => o.kind === 'loot' && o.held === t.id('A1'))).toHaveLength(1);
    expect(t.coins(0)).toBe(0);
  });
  it(`scn.ashlands-1 (12538): competitive, it ends when all surviving Heroes of a party have escaped, and the most extracted Coin Value wins`, () => {
    const t = scene(O, { mode: 'pvpve', size: 2 }).clear(true);
    t.use('B1', 'lens').end();
    out(t, 'A1', 'or1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    // B has the Lens on the battlefield, which is not extracted: A wins with 6.
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', coins: [6, 0], why: 'All surviving Heroes of a party have escaped.' });
  });
  it(`scn.ashlands-1 (12538): competitive, it ends after Round 8 and not sooner, or when every Hero is defeated`, () => {
    const t = scene(O, { mode: 'pvpve' }).clear(true).until(8);
    expect(t.end_).toBeNull();
    expect(t.round().end_).toMatchObject({ winner: -1, grade: 'draw', why: 'Round 8 is over.' });
    const u = scene(O, { mode: 'pvpve', size: 1 }).clear(true).ops('', [{ op: 'remove', who: '$x', how: 'gone' }], { x: 0 });
    expect(u.end_).toBeNull();
    u.ops('', [{ op: 'remove', who: '$x', how: 'gone' }], { x: 1 }).judge();
    expect(u.end_).toMatchObject({ winner: -1 });
  });
  it(`scn.ashlands-1 (12540): a tie of Coin Value goes to the most Monster CV`, () => {
    const t = scene(O, { mode: 'pvpve' }).clear(true).ops('A1', [{ op: 'coins', n: 12, kind: 'loot' }]).ops('B1', [{ op: 'coins', n: 12, kind: 'cv' as never }]).until(9);
    expect(t.end_).toMatchObject({ winner: 1 });
  });
  it(`scn.ashlands-1 (12476): the goals and the panel follow the Lens`, () => {
    const t = scene(O, { mode: 'pvpve' }).clear(), goals = (side: 0 | 1) => t.j.def.goals!(t.j, side).filter((g) => g.obj === t.obj('lens').id || g.who === t.id('A1'));
    expect(goals(0)).toMatchObject([{ k: 'carry' }]);
    t.use('A1', 'lens');
    expect(goals(0)).toMatchObject([{ k: 'exit', who: t.id('A1'), worth: 42 }]);
    expect(goals(1)).toMatchObject([{ k: 'deny', u: t.id('A1') }]);
    expect(progress(t.s)).toContainEqual({ label: 'Coin Value', n: 0, side: 1 });
  });
  everySize(O);
});

describe('the Unstable Floors and the Star Lens', () => {
  const floor = (): Scene => scene(O, { size: 2, rec: { A1: { items: [] }, A2: { items: [] } } }).clear(true);
  const walk = (t: Scene, who: string, from: number, to: number): Scene => { const w = t.s.map.w; t.set((s) => { s.units[t.id(who)].ap = 3; s.units[t.id(who)].acted = false; }); stand(t, who, from); t.start(who).move(to % w, (to / w) | 0); t.end(); return t; };
  /** A square of the section u1, and the dome square west of it. */
  const spot = (t: Scene, id = 'u1'): [number, number] => { const c = piece(t, id)[0]; return [c - 1, c]; };
  it(`scn.ashlands-1.unstable-floors (12532): on a 1 or 2 the Hero falls Prone, takes 1d6 blunt, and the section is Difficult Terrain for good`, () => {
    for (const die of [1, 2]) {
      const t = floor(), [from, to] = spot(t), hp = t.u('A1').hp;
      t.dice([6, die], [6, 6]);
      walk(t, 'A1', from, to);
      expect([prone(t, 'A1'), t.left]).toEqual([true, 0]);
      const d = t.evs('damage').at(-1) as unknown as { raw: number; type: string; n: number };
      expect([d.raw, d.type, hp - t.u('A1').hp]).toEqual([6, 'blunt', d.n]);
      expect(d.n).toBeGreaterThanOrEqual(5);
      expect(t.s.patches.filter((p) => p.name === 'Collapsed floor')[0].cells).toEqual(piece(t, 'u1'));
      expect(t.asked.map((a) => a.title).join()).not.toMatch(/Dodge/);
    }
  });
  it(`scn.ashlands-1.unstable-floors (12532): on a 3 nothing happens, and the same Hero is not asked again in that round, but is in the next`, () => {
    const t = floor(), [from, to] = spot(t);
    t.dice([6, 3]);
    walk(t, 'A1', from, to);
    walk(t, 'A1', from, to);
    expect([prone(t, 'A1'), t.left]).toEqual([false, 0]);
    t.free().round().dice([6, 6]);
    walk(t, 'A1', from, to);
    expect(t.left).toBe(0);
  });
  it(`scn.ashlands-1.unstable-floors (12532): another Hero rolls for themself, and a collapsed section cannot collapse again`, () => {
    const t = floor(), [from, to] = spot(t);
    t.dice([6, 3], [6, 1], [6, 2]);
    walk(t, 'A1', from, to);
    t.put('A1', 0);
    walk(t, 'A2', from, to);
    expect([prone(t, 'A2'), t.left]).toEqual([true, 0]);
    t.put('A2', 40).put('A1', 0).free().round();
    const hp = t.u('A1').hp;
    t.dice();
    walk(t, 'A1', from, to);
    expect(t.u('A1').hp).toBe(hp);
  });
  it(`scn.ashlands-1.unstable-floors (12532): a Push that ends in a section counts (R-227), and a Monster never rolls`, () => {
    const t = floor(), [from, to] = spot(t);
    stand(t, 'A1', from);
    t.dice([6, 6]);
    t.ops('A2', [{ op: 'push', to: '$x', d: 1, dir: 3 as never }], { x: t.id('A1') });
    expect([t.u('A1').sq, t.left]).toEqual([to, 0]);
    const u = scene(O).clear(), w = u.s.map.w;
    stand(u, 'sen', from);
    u.dice().ops('', [{ op: 'push', to: '$x', d: 1, dir: 3 as never }], { x: u.id('sen') });
    expect([u.u('sen').sq % w, u.u('sen').hp]).toEqual([to % w, u.u('sen').hpMax]);
  });
  it(`scn.ashlands-1.star-lens (12534): whoever carries the Lens is a Light Source with Aura 3", and the Lens on its pedestal is not`, () => {
    const t = scene(O).clear(true);
    expect(t.obj('lens').x?.light).toBeUndefined();
    expect(lightOf(t.s, t.u('A1'))).toBe(0);
    t.use('A1', 'lens');
    expect(lightOf(t.s, t.u('A1'))).toBe(3);
    t.end().fell('A1');
    expect(lightOf(t.s, t.u('A1'))).toBe(0);
  });
});

describe('the Observatory Sentinel', () => {
  it(`mon.observatory-sentinel (12502): HP (5 x Size x (3 + APL)) / 2, AV 3 + APL/4, SPD 5", LVL APL + 1 from 3 to 7, CV 2 x (2 + 4 x APL), Medium`, () => {
    const of = (size: number, lvl: number) => { const u = scene(O, { size, lvl }).u('sen'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(1, 1)).toEqual([10, 3, 5, 3, 12, 1]);
    expect(of(3, 4)).toEqual([52, 4, 5, 5, 36, 1]);
    expect(of(4, 8)).toEqual([110, 5, 5, 7, 68, 1]);
  });
  const field = (rows: string[], who: Record<string, Who>): Table => table({ rows, apl: 4, who: { S: { m: SEN }, ...who } });
  it(`mon.observatory-sentinel.target-priority (12510): the carrier of the Star Lens first, then whoever is inside the dome, then the usual`, () => {
    const t = scene(O, { size: 3 }).clear(true), w = t.s.map.w;
    const inside = piece(t, 'dome').filter((q) => !t.s.objs.some((o) => o.sq === q) && !piece(t, 'u1').concat(piece(t, 'u2'), piece(t, 'u3')).includes(q));
    const primary = (): number => { t.set((s) => { s.units[t.id('sen')].mon!.primary = -1; }); t.free().start('sen'); const p = t.u('sen').mon!.primary!; t.end(); return p; };
    stand(t, 'sen', inside[0]);
    stand(t, 'A1', inside.at(-1)!);
    t.put('A2', inside[0] - 2 * w).put('A3', inside[0] - 5 * w);
    expect(piece(t, 'dome')).not.toContain(t.u('A2').sq);
    expect(t.gap('sen', 'A2')).toBeLessThan(t.gap('sen', 'A1'));
    expect(primary()).toBe(t.id('A1'));
    t.set((s) => { const o = t.obj('lens'); const u = s.units[t.id('A3')]; s.objs[o.id].held = u.id; u.carry.push(o.id); });
    expect(primary()).toBe(t.id('A3'));
  });
  it(`mon.observatory-sentinel.arcane-beam (12513): a ranged attack to 12", 1d8 + APL/2 arcane`, () => {
    const t = field(['S...........A'], { A: { ...plain, lvl: 4 } });
    t.dice([8, 5, 'Arcane Beam']).start('S');
    expect(t.u('A').hp).toBe(20 - 7);
    expect(t.evs('damage').at(-1)).toMatchObject({ n: 7 });
    expect(t.left).toBe(0);
    const u = field(['S..............A'], { A: plain }).dice().start('S');
    expect(u.u('A').hp).toBe(20);
  });
  it(`mon.observatory-sentinel.stone-fist (12514): 1d10 + APL/2 blunt in melee`, () => {
    const t = field(['SA'], { A: { ...plain, lvl: 4 } });
    t.dice([10, 6, 'Stone Fist']).start('S');
    expect([t.u('A').hp, t.left]).toEqual([20 - 8, 0]);
  });
  it(`mon.observatory-sentinel.construct (12518): Immune to Poisoned, Bleeding, Frightened, Weakened, and Sleeping`, () => {
    const t = field(['S.A'], { A: plain });
    const took: boolean[] = [];
    for (const c of ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping', 'blinded'] as const) t.run((g) => { took.push(addCond(g, t.u('S'), c, { by: t.id('A') })); });
    expect(took).toEqual([false, false, false, false, false, true]);
  });
  /** Two Heroes of the loser's party, and the platforms. */
  const lens = (mode: 'pve' | 'pvpve' = 'pvpve'): Scene => scene(O, { mode, size: 3 }).clear(true).set((s) => { for (const u of s.units) if (u.key === SEN) u.at = 'in'; });
  const bare = (t: Scene, id: string): number => piece(t, id).find((q) => !t.s.objs.some((o) => o.sq === q))!;
  const beside = (t: Scene, id: string, dx: number, dy: number): number => { const c = piece(t, id)[0], w = t.s.map.w; return c + dx + dy * w; };
  it(`mon.observatory-sentinel.rotating-lens (12519): the loser of the Roll-off chooses first, then it alternates, and it strikes enemies on the platform or beside it for 1d6 arcane`, () => {
    const t = lens(), win = Number(t.s.scen.winner), loser = 1 - win, L = loser ? 'B' : 'A', W = loser ? 'A' : 'B';
    // On p1, diagonally beside it (beyond its south-east corner), and 2 squares off.
    stand(t, `${L}1`, bare(t, 'p1'));
    t.put(`${W}1`, beside(t, 'p1', 2, 2)); t.put(`${W}2`, beside(t, 'p1', -2, 0));
    stand(t, `${W}1`, beside(t, 'p1', 2, 2)); stand(t, `${W}2`, beside(t, 'p1', -2, 0));
    stand(t, `${L}2`, bare(t, 'p2'));
    const hp = () => [`${L}1`, `${W}1`, `${W}2`, `${L}2`].map((k) => t.u(k).hp);
    const was = hp();
    t.dice([6, 3]).say('p1').fire('monsterPhaseStart');
    expect(t.asked.find((a) => /Observation Platform/.test(a.title))!.side).toBe(loser);
    expect(hp()).toEqual([was[0] - 3, was[1] - 3, was[2], was[3]]);
    expect(t.left).toBe(0);
    t.dice([6, 2]).fire('monsterPhaseStart');
    expect(hp()).toEqual([was[0] - 3, was[1] - 3, was[2], was[3] - 2]);
    t.dice([6, 1]).fire('monsterPhaseStart');
    expect(hp()).toEqual([was[0] - 4, was[1] - 4, was[2], was[3] - 2]);
    expect(t.asked.filter((a) => /Observation Platform/.test(a.title))).toHaveLength(1);
  });
  it(`mon.observatory-sentinel.rotating-lens (12519): no damage while the Sentinel is Engaged, though the platform still alternates, and none once it has fallen`, () => {
    const t = lens(), loser = 1 - Number(t.s.scen.winner), L = loser ? 'B' : 'A';
    stand(t, `${L}1`, bare(t, 'p1'));
    stand(t, `${L}2`, bare(t, 'p2'));
    const home = t.u('sen').sq;
    t.put(`${L}3`, home);
    const hp = [t.u(`${L}1`).hp, t.u(`${L}2`).hp];
    t.dice().say('p1').fire('monsterPhaseStart');
    expect([t.u(`${L}1`).hp, t.u(`${L}2`).hp]).toEqual(hp);
    t.put(`${L}3`, open(t, 2, 2)).dice([6, 4]).fire('monsterPhaseStart');
    expect([t.u(`${L}1`).hp, t.u(`${L}2`).hp]).toEqual([hp[0], hp[1] - 4]);
    t.free().fell('sen', `${L}1`).dice().fire('monsterPhaseStart');
    expect(t.left).toBe(0);
  });
  it(`mon.observatory-sentinel.rotating-lens (12519): in solo play Random Determination chooses the first platform (R-240)`, () => {
    const t = lens('pve');
    stand(t, 'A1', bare(t, 'p1'));
    stand(t, 'A2', bare(t, 'p2'));
    const hp = [t.u('A1').hp, t.u('A2').hp];
    t.fire('monsterPhaseStart');
    expect(t.asked.filter((a) => /Observation Platform/.test(a.title))).toHaveLength(0);
    const first = [hp[0] - t.u('A1').hp > 0, hp[1] - t.u('A2').hp > 0];
    expect(first.filter(Boolean)).toHaveLength(1);
    t.fire('monsterPhaseStart');
    expect(t.u('A1').hp).toBeLessThan(hp[0]);
    expect(t.u('A2').hp).toBeLessThan(hp[1]);
  });
});

/* ------------------------------------------------------------ The Guardian */

const gate = (mode: 'pve' | 'pvpve' = 'pve', size = 2, x: object = {}): Scene => scene(G, { mode, size, ...x }).clear(true);
/** A Hero makes a Trial: the d20 is 20 or 1. */
const trial = (t: Scene, who: string, key: 'pe1' | 'pe2' | 'pe3', ok = true): Scene => { t.set((s) => { s.units[t.id(who)].ap = 3; s.units[t.id(who)].acted = false; }); t.put(who, key); t.start(who).dice([20, ok ? 20 : 1]).act(t.way(key)); t.free().end(); return t; };
/** A Hero opens the Gateway: beside it, with 3 AP. */
const openGate = (t: Scene, who: string): Scene => { t.set((s) => { s.units[t.id(who)].ap = 3; s.units[t.id(who)].acted = false; }); t.put(who, 'gateway'); t.start(who).act(t.way('gateway')); return t; };
const away = (t: Scene): Scene => t.set((s) => { for (const u of s.units) if (u.key === GUARD) u.at = 'gone'; });

describe(`scn.ashlands-2: the board and the endings`, () => {
  for (const [mode, size, groups] of [['pve', 1, 2], ['pve', 2, 3], ['pve', 4, 4], ['pvpve', 1, 3], ['pvpve', 3, 5], ['pvpve', 4, 5]] as const)
    it(`scn.ashlands-2 (12542): laid out for ${size} a side, ${mode}, without the Guardian`, () => {
      const t = scene(G, { mode, size }), rnd = t.s.groups.filter((g) => g.x?.rnd);
      expect(rnd).toHaveLength(groups);
      expect(t.s.units.some((u) => u.key === GUARD)).toBe(false);
      expect(t.s.objs.map((o) => o.key)).toEqual(['pe1', 'pe2', 'pe3', 'gateway', 'c1', 'c2']);
      for (const [a, b] of [['pe1', 'pe2'], ['pe1', 'pe3'], ['pe2', 'pe3']]) expect(t.gap(a, b)).toBeGreaterThanOrEqual(5);
      for (const k of ['c1', 'c2']) expect([t.obj(k).x?.n, t.obj(k).x?.mode]).toEqual([1, 'dis']);
      // 12593: opposite short edges, within 6".
      for (const h of t.j.heroes(0)) expect(t.gap(h.sq, (t.s.scen.zone as string[])[0])).toBe(0);
      expect(t.s.scen.clock).toBe(mode === 'pve' ? 'clock.pursuit' : undefined);
    });
  it(`scn.ashlands-2 (12591): Group 2 arrives at the start of Round 3, Awake, on the East or West edge, which no party deploys on`, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(G, { seed }), g = t.s.groups.filter((x) => x.x?.rnd)[1], us = () => g.units.map((i) => t.s.units[i]);
      expect(us().every((u) => u.at === 'reserve')).toBe(true);
      const t2 = scene(G, { seed }).until(2);
      expect(t2.s.groups[g.n - 1].units.every((i) => t2.s.units[i].at === 'reserve')).toBe(true);
      t2.until(3);
      const l = t2.s.groups[g.n - 1].units.map((i) => t2.s.units[i]), w = t2.s.map.w;
      expect(l.every((u) => u.at === 'in')).toBe(true);
      expect(t2.s.groups[g.n - 1].awake).toBe(true);
      for (const u of l) expect(Math.min(u.sq % w, w - 1 - (u.sq % w))).toBeLessThanOrEqual(3);
    }
  });
  it(`scn.ashlands-2 (12590): Group 1 wakes when combat occurs within the Courtyard, and not outside it`, () => {
    const t = scene(G, { mode: 'pvpve' }), g = t.s.groups.filter((x) => x.x?.court)[0];
    const hit = (where: number): boolean => { const u = scene(G, { mode: 'pvpve' }); stand(u, 'A1', where); stand(u, 'B1', where + 1); u.start('A1').free().act('attack:0', 'B1'); return !!u.s.groups[g.n - 1].awake; };
    const w = t.s.map.w, mid = t.s.map.zones.mid[4];
    expect(hit(mid)).toBe(true);
    expect(hit(2 * w + 2)).toBe(false);
  });
  it(`scn.ashlands-2 (12599): each party gains one Trial Point from each Pedestal once, for 2 AP and its own Check`, () => {
    const t = gate('pvpve');
    trial(t, 'A1', 'pe1', false);
    expect(t.j.tally('trial', 0)).toBe(0);
    trial(t, 'A1', 'pe1');
    away(t);
    expect(t.j.tally('trial', 0)).toBe(1);
    t.put('A2', 'pe1'); t.set((s) => { s.units[t.id('A2')].ap = 3; s.units[t.id('A2')].acted = false; }); t.start('A2');
    expect(t.no(t.way('pe1'))).not.toBeNull();
    t.end();
    trial(t, 'B1', 'pe1');
    away(t);
    expect([t.j.tally('trial', 0), t.j.tally('trial', 1)]).toEqual([1, 1]);
    t.set((s) => { s.units[t.id('A2')].ap = 1; s.units[t.id('A2')].acted = false; }); t.put('A2', 'pe2'); t.start('A2');
    expect(t.no(t.way('pe2'))).toMatch(/AP/);
  });
  it(`scn.ashlands-2.the-trials (12597): Insight is an INT Check, Might a STR Check, and Will a SPI Check`, () => {
    const acts = [['pe1', [0, 0, 3, 0]], ['pe2', [3, 0, 0, 0]], ['pe3', [0, 0, 0, 3]]] as const;
    for (const [key, stats] of acts) {
      const t = gate('pve', 1, { rec: { A1: { stats: { STR: stats[0], DEX: stats[1], INT: stats[2], SPI: stats[3] } } } });
      t.put('A1', key); t.start('A1').dice([20, 10]).act(t.way(key));
      expect(t.evs('check').at(-1)).toMatchObject({ ab: key === 'pe1' ? 'INT' : key === 'pe2' ? 'STR' : 'SPI' });
      expect(t.u('A1').ap).toBe(1);
    }
  });
  it(`scn.ashlands-2.opening-the-gateway (12608): 2 Trial Points, adjacent, and 3 AP, and the Hero claims the Keystone worth 8 x (2 + 4 x APL)`, () => {
    const t = gate('pvpve', 2, { lvl: 2 });
    trial(t, 'A1', 'pe1'); away(t);
    t.put('A1', 'gateway'); t.set((s) => { s.units[t.id('A1')].ap = 3; s.units[t.id('A1')].acted = false; }); t.start('A1');
    expect(t.no(t.way('gateway'))).not.toBeNull();
    t.end();
    trial(t, 'A2', 'pe2'); away(t);
    openGate(t, 'A1');
    expect(t.obj('keystone')).toMatchObject({ held: t.id('A1'), cv: 80 });
    // 12612: the adventure ends, the claimer wins, and gains the Keystone's Coin Value.
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', coins: [80, 0], why: 'The Vault Keystone has been claimed.' });
  });
  it(`scn.ashlands-2.opening-the-gateway (12608): not while the Guardian is Awake within 6" with LOS, but yes when it is farther, asleep, or fallen`, () => {
    const can = (f: (t: Scene) => void): boolean => {
      const t = gate('pvpve');
      trial(t, 'A1', 'pe1'); trial(t, 'A1', 'pe2');
      t.put('A1', 'gateway'); t.set((s) => { s.units[t.id('A1')].ap = 3; s.units[t.id('A1')].acted = false; });
      (t as unknown as { names: Record<string, number> }).names.K = t.s.units.find((u) => u.key === GUARD)!.id;
      f(t);
      t.start('A1');
      return t.no(t.way('gateway')) === null;
    };
    const near = (d: number) => (t: Scene): void => { const q = t.u('A1').sq; stand(t, 'K', q - d); };
    expect(can(near(3))).toBe(false);
    expect(can(near(6))).toBe(false);
    expect(can(near(7))).toBe(true);
    expect(can((t) => { near(3)(t); t.set((s) => { s.groups[t.u('K').group - 1].awake = false; }); })).toBe(true);
    expect(can((t) => { t.set((s) => { s.units[t.id('K')].at = 'dead'; }); })).toBe(true);
  });
  it(`scn.ashlands-2 (12612): unclaimed after Round 8, the most Coin Value wins, and then the most Trial Points`, () => {
    const t = gate('pvpve').ops('A1', [{ op: 'coins', n: 5, kind: 'loot' }]).until(8);
    expect(t.end_).toBeNull();
    expect(t.round().end_).toMatchObject({ winner: 0, coins: [5, 0] });
    const u = gate('pvpve');
    trial(u, 'B1', 'pe1'); away(u);
    expect(u.until(9).end_).toMatchObject({ winner: 1, grade: 'win', coins: [0, 0] });
    expect(gate('pvpve').until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it(`scn.ashlands-2 (12558): solo, 3 Trial Points, the Gateway, and half the party out through it is the victory`, () => {
    const t = gate('pve', 4, { lvl: 1 });
    trial(t, 'A1', 'pe1'); trial(t, 'A2', 'pe2'); trial(t, 'A3', 'pe3'); away(t);
    openGate(t, 'A1');
    expect(t.end_).toBeNull();
    const arch = t.s.map.marks.arch, w = t.s.map.w;
    const through = (who: string, q: number): void => { t.set((s) => { s.units[t.id(who)].ap = 3; s.units[t.id(who)].acted = false; }); stand(t, who, q); if (t.s.ask?.point !== 'act' || t.s.ask.u !== t.id(who)) t.start(who); t.act('leave', [q % w, (q / w) | 0]); };
    t.end();
    through('A1', arch[0]);
    expect(t.end_).toBeNull();
    through('A2', arch[1]);
    // The Keystone went out with A1, and pays once: 8 x 6.
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [48, 0] });
  });
  it(`scn.ashlands-2 (12558): solo, with 2 Trial Points the Gateway opens but the objective is not complete, and Round 8 ends it as a loss`, () => {
    const t = gate('pve', 2);
    trial(t, 'A1', 'pe1'); trial(t, 'A1', 'pe2'); away(t);
    openGate(t, 'A1');
    t.end();
    t.until(9);
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    expect(gate().until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it(`scn.ashlands-2 (12542): the goals go from the Pedestals to the Gateway`, () => {
    const t = gate('pvpve'), of = () => t.j.def.goals!(t.j, 0).filter((g) => g.k === 'use').map((g) => t.s.objs[g.obj!].key);
    expect(of()).toEqual(['pe1', 'pe2', 'pe3', 'c1', 'c2']);
    trial(t, 'A1', 'pe1'); away(t);
    expect(of()).toEqual(['pe2', 'pe3', 'c1', 'c2']);
    trial(t, 'A1', 'pe2'); away(t);
    expect(of()).toEqual(['gateway', 'c1', 'c2']);
    expect(progress(t.s)).toContainEqual({ label: 'Trial Points', n: 2, of: 2, side: 0 });
  });
  everySize(G);
});

describe('the Guardian Construct', () => {
  const field = (rows: string[], who: Record<string, Who>): Table => table({ rows, apl: 4, who: { K: { m: GUARD }, ...who } });
  it(`mon.guardian-construct (12566): HP (5 x Size x (5 + APL)) / 2, AV 2 + APL/2, SPD 5", LVL APL + 2 from 4 to 8, CV 3 x (2 + 4 x APL), Medium`, () => {
    const of = (size: number, lvl: number) => { const t = gate('pve', size, { lvl }); trial(t, 'A1', 'pe1'); const u = t.s.units.find((x) => x.key === GUARD)!; return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz, u.mon!.noCv ?? false]; };
    expect(of(1, 1)).toEqual([15, 2, 5, 4, 18, 1, false]);
    expect(of(3, 4)).toEqual([67, 4, 5, 6, 54, 1, false]);
    expect(of(4, 8)).toEqual([130, 6, 5, 8, 102, 1, false]);
  });
  it(`mon.guardian-construct.awaken-protocol (12584): the first success places it at the centre of the Courtyard, Awake and hostile to all, and only once`, () => {
    const t = gate('pvpve');
    trial(t, 'A1', 'pe1', false);
    expect(t.s.units.some((u) => u.key === GUARD)).toBe(false);
    trial(t, 'A1', 'pe1');
    const g = t.s.units.filter((u) => u.key === GUARD);
    expect(g).toHaveLength(1);
    expect(g[0].sq).toBe(t.s.map.zones.mid[4]);
    expect(t.s.groups[g[0].group - 1]).toMatchObject({ awake: true, hostileToAll: true });
    trial(t, 'B1', 'pe2');
    expect(t.s.units.filter((u) => u.key === GUARD)).toHaveLength(1);
  });
  it(`mon.guardian-construct.target-priority (12574): whoever is Interacting with the Gateway, then a party with 2 Trial Points, then the usual`, () => {
    const t = gate('pvpve'), w = t.s.map.w;
    trial(t, 'B1', 'pe1'); trial(t, 'B1', 'pe2');
    const k = t.s.units.find((u) => u.key === GUARD)!.id;
    (t as unknown as { names: Record<string, number> }).names.K = k;
    const mid = t.s.map.zones.mid[4];
    stand(t, 'K', mid);
    stand(t, 'A1', mid - 3); stand(t, 'B2', mid + 6); t.put('B1', 2 * w + 2); t.put('A2', 2 * w + 4);
    const primary = (): number => { t.set((s) => { s.units[k].mon!.primary = -1; s.units[k].acted = false; }); t.free().start('K'); const p = t.u('K').mon!.primary!; t.end(); stand(t, 'K', mid); return p; };
    expect(primary()).toBe(t.id('B2'));
    t.set((s) => { (s.scen.$did ??= {} as never); (s.scen.$did as unknown as Record<string, [number, number][]>).gateway = [[t.id('A1'), s.round]]; });
    stand(t, 'A1', mid - 7);
    expect(primary()).toBe(t.id('A1'));
  });
  it(`mon.guardian-construct.energy-bolt (12577): a ranged attack to 12", 1d8 + APL/2 arcane`, () => {
    const t = field(['K...........A'], { A: { ...plain, lvl: 4 } });
    t.dice([8, 5, 'Energy Bolt']).start('K');
    expect([t.u('A').hp, t.left]).toEqual([13, 0]);
  });
  it(`mon.guardian-construct.arcane-slam (12578): 1d10 + APL/2 blunt, and the target is Pushed 1" directly away`, () => {
    const t = field(['.KA...'], { A: { ...plain, lvl: 4 } });
    const was = at(t, 'A');
    t.dice([10, 4, 'Arcane Slam']).start('K');
    expect([t.u('A').hp, at(t, 'A'), t.left]).toEqual([14, [was[0] + 1, was[1]], 0]);
  });
  it(`mon.guardian-construct.construct (12582): Immune to Poisoned, Bleeding, Frightened, Weakened, and Sleeping`, () => {
    const t = field(['K.A'], { A: plain });
    const took: boolean[] = [];
    for (const c of ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping', 'blinded'] as const) t.run((g) => { took.push(addCond(g, t.u('K'), c, { by: t.id('A') })); });
    expect(took).toEqual([false, false, false, false, false, true]);
  });
  it(`mon.guardian-construct.nullification-protocol (12583): a Power that targets it does nothing to it, and a weapon attack does`, () => {
    const mage: Who = { plain: [0, 0, 3, 0], ap: 9, nrg: 9, rec: { powers: ['pow.arcane.arcane-bolt'] } };
    const t = field(['A...K'], { A: mage });
    const hp = t.u('K').hp;
    t.start('A').free().act('power:pow.arcane.arcane-bolt', 'K');
    expect(t.u('K').hp).toBe(hp);
    const u = field(['A...M'], { A: mage, M: { m: 'mon.dire-wolf' } });
    u.start('A').dice([20, 15], [12, 6]).act('power:pow.arcane.arcane-bolt', 'M');
    expect(u.u('M').hp).toBeLessThan(u.u('M').hpMax);
    const v = field(['AK'], { A: { ...plain, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } });
    v.start('A').dice([8, 7]).act('attack:0', 'K');
    expect(v.u('K').hp).toBeLessThan(v.u('K').hpMax);
  });
  it(`mon.guardian-construct.nullification-protocol (12583): a special item effect does nothing to it either`, () => {
    const worn: Who = { ...plain, rec: { items: [{ e: 'itm.cloak-of-infernal-embers', q: 1, slot: 'back' as never }] } };
    const t = field(['KA'], { A: worn });
    const hp = t.u('K').hp;
    t.dice([10, 4, 'Arcane Slam']).start('K');
    expect(t.u('K').hp).toBe(hp);
    const u = field(['MA'], { A: worn, M: { m: 'mon.dire-wolf' } });
    u.free().start('M');
    expect(u.u('M').hp).toBeLessThan(u.u('M').hpMax);
  });
});
