// The Cursed Colossus of the Waste (14079) and The Cinder Lord's Obsidian Prison (14156). Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C, legal, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';

const C5 = 'scn.sun-drowned-5', C6 = 'scn.sun-drowned-6', COL = 'mon.cursed-colossus', LORD = 'mon.bound-cinder-lord';
beforeAll(async () => {
  await load('scn-sun-drowned-3');
  if (!C.rules.has('fx.sd3test.wings')) C.addRule('fx.sd3test.wings', 'fx.sd3test.wings', { name: 'Test Wings', mods: [{ q: 'fly', v: 10 }] });
  if (!C.rules.has('fx.sd3test.ember')) C.addRule('fx.sd3test.ember', 'fx.sd3test.ember', { name: 'Ember Blood', mods: [{ q: 'resist', v: 'fire' }] });
});

const SWORD = { A1: { items: [{ e: 'wpn.longsword', q: 1 }] } };
const five = (o: SceneOpts = {}): Scene => scene(C5, { size: 2, rec: SWORD, ...o }).clear();
const six = (o: SceneOpts = {}): Scene => scene(C6, { size: 2, ...o }).clear();
const xy = (t: Scene, q: number): [number, number] => [q % t.s.map.w, (q / t.s.map.w) | 0];
const at = (t: Scene, x: number, y: number): number => y * t.s.map.w + x;
/** A body of the statue on the squares of one part. */
const body = (t: Scene, part: 'colb' | 'cols' | 'colc' | 'coll'): any => {
  const cs = t.s.map.features.find((f) => f.id === part)!.cells;
  return t.obj('statue').body!.find((i) => cs.includes(t.s.units[i].sq))!;
};
const wake = (t: Scene): Scene => { t.hurt(body(t, 'coll'), 'A1', 15); return t; };
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const skeletons = (t: Scene) => t.s.units.filter((u) => u.key === 'mon.skeleton-warrior' && u.at === 'in' && t.s.groups[u.group - 1].name === 'Skeletons of the Curse');

describe('scn.sun-drowned-5: the board', () => {
  for (const [mode, size] of [['pve', 1], ['pve', 4], ['pvpve', 2], ['pvpve', 4]] as const)
    it(`scn.sun-drowned-5 (14079): laid out for ${size} a side, ${mode}`, () => {
      const t = scene(C5, { size, mode }), u = t.u('colossus'), heart = t.obj('heart');
      // 14103: 10 x (2 + 4 x APL) Coins, and 2 Chests with one roll with Disadvantage each.
      expect(heart.cv).toBe(60);
      expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
      expect(u.hpMax).toBe(Math.floor((5 * size * 6) / 2));
      expect([u.av, u.lvl, u.sz, u.spd / 2, u.mon!.cv]).toEqual([4, 6, 3, 5, 24]);
      // 14126: inert, and treated as terrain.
      expect(u.still).toBe(1);
      expect(t.obj('statue').body!.length).toBeGreaterThan(40);
      // 14134, 14135: two Resting Groups, and Minion Swarm.
      expect(t.s.groups.filter((g) => g.x?.rnd).every((g) => !g.awake)).toBe(true);
      expect(t.gap('g1', 'hs')).toBeLessThanOrEqual(8);
    });
  it('scn.sun-drowned-5.colossus-elevation (14101): legs 1", the Rune 2", shoulders and chest 3"', () => {
    const t = five();
    for (const [part, z] of [['coll', 1], ['colb', 2], ['cols', 3], ['colc', 3]] as const) expect(t.s.units[t.id(body(t, part))].z, part).toBe(z);
    expect(t.s.map.features.find((f) => f.id === 'colb')!.cells).toContain(t.obj('rune').sq);
  });
  it('scn.sun-drowned-5.scenario-minions (14141): the Minion Swarm keyword', () => {
    const count = (seed: number) => scene(C5, { size: 2, seed }).s.units.filter((u) => u.kind === 'monster' && u.mon?.cv !== undefined && u.key !== COL).length;
    expect([1, 2, 3, 4, 5].some((n) => count(n) >= 4)).toBe(true);
  });
  it('scn.sun-drowned-5 (14147): in competitive play as in solo anybody may leave (X1)', () => {
    const p = five({ mode: 'pvpve' }), s = five();
    p.put('A1', p.s.map.zones.x[0]); s.put('A1', s.s.map.zones.x[0]);
    p.start('A1'); s.start('A1');
    expect(p.no('leave', [...xy(p, p.u('A1').sq)])).toBeNull();
    expect(s.no('leave', [...xy(s, s.u('A1').sq)])).toBeNull();
  });
});

/** A1 beside the awake and Prone Colossus. */
const fallen = (): Scene => {
  const t = wake(five()), u = t.u('colossus');
  t.ops('', [{ op: 'cond', to: '$x', c: 'prone' }], { x: u.id });
  t.set((s) => { s.units[t.id('A1')].sq = u.sq - 1; });
  return t;
};
const climb = (t: Scene): string => `ability:mon.cursed-colossus.awaken-protocol#act.climb@${t.id('colossus')}`;
const lift = (t: Scene): string => `ability:mon.cursed-colossus.awaken-protocol#act.take@${t.id('colossus')}`;

describe('the Colossus, inert and awake', () => {
  it('mon.cursed-colossus (14105): HP, AV, LVL, CV, Speed, and Size follow Party Size and APL', () => {
    const of = (size: number, lvl: number) => { const u = scene(C5, { size, lvl }).u('colossus'); return [u.hpMax, u.av, u.lvl, u.mon!.cv, u.spd / 2, u.sz]; };
    // (5 x Party Size x (5 + APL)) / 2, 4 + APL/2, APL + 3 between 6 and 10, and 4 x (2 + 4 x APL) Coins.
    expect(of(1, 1)).toEqual([15, 4, 6, 24, 5, 3]);
    expect(of(4, 6)).toEqual([110, 7, 9, 104, 5, 3]);
    expect(of(2, 9)).toEqual([70, 8, 10, 152, 5, 3]);
  });
  it('mon.cursed-colossus.awaken-protocol (14126): 14 damage leaves it inert, and the 15th wakes it, hostile to all', () => {
    const t = five();
    t.hurt(body(t, 'coll'), 'A1', 14);
    expect([t.u('colossus').still, t.u('colossus').hp]).toEqual([1, 16]);
    t.hurt(body(t, 'cols'), 'A1', 1);
    const u = t.u('colossus'), g = t.s.groups[u.group - 1];
    expect([u.still, u.hp, g.awake, g.hostileToAll]).toEqual([undefined, 15, true, true]);
    expect(t.obj('statue').gone).toBe(true);
    // 14128: its 3" x 3" space where the statue's centre was, and the statue's terrain is gone.
    expect(xy(t, u.sq)).toEqual([16, 16]);
    expect(t.s.patches.some((p) => p.elev === 0)).toBe(true);
    // Damage counts toward the Tiebreaker.
    expect(t.j.dealt(0, 'colossus')).toBe(15);
  });
  it('mon.cursed-colossus.awaken-protocol (14126): whoever stood on it is put down and falls from where they were', () => {
    const t = five();
    const q = t.s.map.features.find((f) => f.id === 'cols')!.cells[0];
    t.set((s) => { const u = s.units[t.id('A2')]; u.sq = q; u.z = 3; });
    wake(t);
    const a = t.u('A2');
    expect(a.z).toBe(0);
    expect(t.evs('fell').length + t.evs('fall').length).toBeGreaterThan(0);
  });
  it('mon.cursed-colossus.awaken-protocol (14126): picking up the Heartstone wakes it at once, at 2 AP', () => {
    const t = five();
    const q = t.s.map.features.find((f) => f.id === 'colc')!.cells[0];
    t.set((s) => { const u = s.units[t.id('A1')]; u.sq = q; u.z = 3; });
    t.start('A1').act(t.way('heart'));
    expect(t.u('A1').carry).toContain(t.obj('heart').id);
    // 3 AP, of which the first taking costs 2.
    expect([t.u('A1').ap, t.u('colossus').still, t.u('colossus').hp]).toEqual([1, undefined, 30]);
    expect(t.u('A1').z).toBe(0);
  });
  it('mon.cursed-colossus.awaken-protocol (14128): upright, the chest is out of reach, and a Prone one is climbed with a STR Check and then robbed for 2 AP', () => {
    const t = wake(five()), u = t.u('colossus');
    t.set((s) => { s.units[t.id('A1')].sq = u.sq - 1; });
    t.start('A1');
    expect(t.no(t.way('heart'))).not.toBeNull();
    expect(t.no(climb(t))).not.toBeNull();
    const f = fallen();
    f.start('A1');
    expect(f.no(lift(f))).not.toBeNull();
    f.dice([20, 20]).act(climb(f)).act(lift(f));
    expect(f.u('A1').carry).toContain(f.obj('heart').id);
    expect(f.u('A1').ap).toBe(0);
  });
  it('mon.cursed-colossus.awaken-protocol (14128): a failed Climb leaves them Prone and on the ground', () => {
    const t = fallen();
    t.dice([20, 1]).start('A1').act(climb(t));
    expect([conds(t, 'A1'), t.u('A1').x?.on]).toEqual([['prone'], undefined]);
  });
  it('mon.cursed-colossus.awaken-protocol (14128): when it is no longer Prone, those on it fall', () => {
    const t = fallen();
    t.dice([20, 20]).start('A1').act(climb(t)).end().free();
    const before = t.u('A1').hp;
    t.ops('', [{ op: 'uncond', to: '$x', c: 'prone' }], { x: t.u('colossus').id });
    expect([t.u('A1').x?.on, t.u('A1').hp < before || conds(t, 'A1').includes('prone')]).toEqual([undefined, true]);
  });
  it('mon.cursed-colossus.awaken-protocol (14128): defeated, it drops whoever is on it, and the Heartstone lies on the ground, at 2 AP', () => {
    const t = fallen();
    t.dice([20, 20]).start('A1').act(climb(t)).end().free();
    t.hurt('colossus', 'A2', 999);
    expect(t.u('colossus').at).toBe('dead');
    expect(t.u('A1').x?.on).toBeUndefined();
    const heart = t.obj('heart');
    t.use('A2', 'heart');
    expect([t.u('A2').ap, t.u('A2').carry]).toEqual([1, [heart.id]]);
  });
  it('mon.cursed-colossus.awaken-protocol (14126): a blow that takes all of its HP at once wakes and defeats it', () => {
    const t = five({ size: 1 });
    t.hurt(body(t, 'coll'), 'A1', 40);
    expect(t.u('colossus').at).toBe('dead');
    expect(t.s.objs.find((o) => o.key === 'heart')!.gone).toBeFalsy();
  });
  it('mon.cursed-colossus.cursed (14124): permanently Cursed, and no healing', () => {
    const t = wake(five()), u = t.u('colossus');
    expect(conds(t, 'colossus')).toContain('cursed');
    t.ops('', [{ op: 'uncond', to: '$x', c: 'cursed' }], { x: u.id });
    expect(conds(t, 'colossus')).toContain('cursed');
    t.ops('', [{ op: 'heal', to: '$x', roll: '5' }], { x: u.id });
    expect(t.u('colossus').hp).toBe(15);
  });
  it('mon.cursed-colossus.construct (14122): a Construct', () => {
    expect(five().u('colossus').tags).toContain('construct');
  });
  it('mon.cursed-colossus.siege-monster (14123): double damage to objects', () => {
    const t = five();
    t.ops('', [{ op: 'object', how: 'place', at: 'centre', key: 'crate', kind: 'crate', name: 'Crate', hp: 20, av: 0 }]);
    const b: any = t.obj('crate').body![0];
    t.hurt(b, 'colossus', 3);
    expect(t.s.units[b].hp).toBe(14);
  });
  it('mon.cursed-colossus.glowing-rune-weakness (14125): from within 1" of the marker the AV counts for nothing', () => {
    const t = five();
    // Standing on the back beside the marker, attacking the next square of it.
    const cs = t.s.map.features.find((f) => f.id === 'colb')!.cells, q = t.obj('rune').sq;
    const part = t.obj('statue').body!.find((i) => t.s.units[i].sq === cs[cs.indexOf(q) === 0 ? 1 : cs.indexOf(q) - 1])!;
    t.set((s) => { const h = s.units[t.id('A1')]; h.sq = q; h.z = 2; });
    t.dice([10, 5]).start('A1').act('attack:0', part);
    const near = 30 - t.u('colossus').hp;
    // From the ground beside a leg, far from the marker, AV 4 counts.
    const f = five(), leg = body(f, 'coll');
    f.set((s) => { const h = s.units[f.id('A1')]; h.sq = s.units[leg].sq + s.map.w; h.z = 0; });
    f.dice([10, 5]);
    f.start('A1').act('attack:0', leg);
    const far = 30 - f.u('colossus').hp;
    expect(near - far).toBe(4);
  });
  it('mon.cursed-colossus.glowing-rune-weakness (14125): from on top of it the AV counts for nothing, from the ground beside it it does', () => {
    const go = (onIt: boolean): number => {
      const t = fallen();
      // West of it, and away from the marker.
      t.set((s) => { s.units[t.id('A1')].sq = t.u('colossus').sq - 1 + 2 * s.map.w; });
      if (onIt) t.ops('A1', [{ op: 'mount', who: 'self', on: '$c', h: 2 }], { c: t.id('colossus') });
      // Advantage against whoever is Prone: two dice.
      t.dice([10, 5], [10, 5]).start('A1').act('attack:0', 'colossus');
      return (t.evs('av').at(-1) as unknown as { used: number }).used;
    };
    expect([go(true), go(false)]).toEqual([0, 4]);
  });
  it('mon.cursed-colossus.target-priority (14113): the bearer of the Heartstone comes first', () => {
    const go = (carried: boolean): boolean => {
      const t = wake(five());
      t.put('A1', at(t, 16, 14)).put('A2', at(t, 16, 22));
      if (carried) t.set((s) => { const o = s.objs.find((x) => x.key === 'heart')!; delete o.cells; o.held = t.id('A2'); s.units[t.id('A2')].carry.push(o.id); s.scen.heart = 1; });
      t.start('colossus');
      return t.u('colossus').mon!.primary === t.id('A2');
    };
    expect([go(false), go(true)]).toEqual([false, true]);
  });
  it('mon.cursed-colossus.falling-rubble (14115): a target 3" to 8" away, 1d8 blunt and Prone, and the activation ends', () => {
    const t = wake(five()), u = t.u('colossus');
    t.set((s) => { s.units[t.id('A1')].sq = at(t, 16, 23); s.units[t.id('A2')].sq = at(t, 17, 23); });
    const hp = [t.u('A1').hp, t.u('A2').hp];
    t.start('colossus');
    // One 1d8 blunt for both.
    const dealt = t.evs('damage').map((e) => e as unknown as { u: number; type: string }).filter((e) => e.type === 'blunt');
    expect(dealt.map((e) => e.u).sort()).toEqual([t.id('A1'), t.id('A2')].sort());
    expect(hp).toHaveLength(2);
    expect([conds(t, 'A1'), conds(t, 'A2')]).toEqual([['prone'], ['prone']]);
    expect(t.u('colossus').sq).toBe(u.sq);
  });
  it('mon.cursed-colossus.falling-rubble (14115): none when Engaged, and none past 8"', () => {
    const t = wake(five());
    t.put('A1', at(t, 16, 19)).put('A2', at(t, 2, 2));
    t.start('colossus');
    expect(conds(t, 'A1')).not.toContain('prone');
    const f = wake(five());
    f.put('A1', at(f, 16, 32)).put('A2', at(f, 2, 2));
    f.start('colossus');
    expect(conds(f, 'A1')).not.toContain('prone');
  });
  it('mon.cursed-colossus.crushing-fist (14118): 1d12 + APL blunt', () => {
    const t = table({ rows: ['C...A'], who: { C: { m: COL }, A: { plain: [0, 0, 0, 0] } } });
    t.dice([12, 7, 'Crushing Fist']).start('C');
    expect(t.u('A').hp).toBe(20 - 7 - t.s.apl);
  });
});

describe('scn.sun-drowned-5: the Heartstone and the Curse', () => {
  const taken = (o: SceneOpts = {}): Scene => {
    const t = five(o), q = t.s.map.features.find((f) => f.id === 'colc')!.cells[0];
    t.set((s) => { const u = s.units[t.id('A1')]; u.sq = q; u.z = 3; });
    t.start('A1').act(t.way('heart'));
    t.end();
    return t;
  };
  it('scn.sun-drowned-5.retrieving-the-heartstone (14143): a Hero beside the chest cavity takes it for 2 AP, and from the ground it is out of reach', () => {
    const t = five();
    t.put('A1', at(t, 17, 24));
    t.start('A1');
    expect(t.no(t.way('heart'))).not.toBeNull();
    expect(taken().u('A1').carry).toHaveLength(1);
  });
  it('scn.sun-drowned-5.curse-of-binding (14145): none before the Heartstone is taken', () => {
    const t = five();
    t.fire('monsterPhaseStart');
    expect(skeletons(t)).toHaveLength(0);
  });
  it('scn.sun-drowned-5.curse-of-binding (14145): 1d2 Skeleton Warriors within 3" of a Hero, hostile to all, at most 6 at once and 8 in all', () => {
    const t = taken();
    t.fire('monsterPhaseStart');
    const first = skeletons(t);
    expect(first.length).toBeGreaterThanOrEqual(1);
    expect(first.length).toBeLessThanOrEqual(2);
    expect(t.s.groups[first[0].group - 1].hostileToAll).toBe(true);
    expect(Math.min(t.gap(first[0].sq, t.u('A1').sq), t.gap(first[0].sq, t.u('A2').sq))).toBeLessThanOrEqual(3);
    // A new round each time: only two reinforcement events resolve in one Monster Phase (11037).
    const phase = () => t.set((s) => { s.round++; }).fire('monsterPhaseStart');
    for (let i = 0; i < 8; i++) phase();
    expect(skeletons(t)).toHaveLength(6);
    t.set((s) => { for (const u of skeletons(t)) s.units[u.id].at = 'dead'; });
    for (let i = 0; i < 8; i++) phase();
    expect(skeletons(t)).toHaveLength(2);
  });
});

describe('scn.sun-drowned-5: the endings', () => {
  const take = (t: Scene, who: string): Scene => t.set((s) => { const o = s.objs.find((x) => x.key === 'heart')!; delete o.cells; o.held = t.id(who); s.units[t.id(who)].carry.push(o.id); s.scen.heart = 1; });
  it('scn.sun-drowned-5 (14095): solo, won with the Heartstone and half the party out', () => {
    const t = take(five(), 'A1');
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(t.coins(0)).toBeGreaterThanOrEqual(60);
  });
  it('scn.sun-drowned-5 (14095): solo with 4 goes on until half the party is out, and the Curse stops once the Heartstone has left', () => {
    const t = take(five({ size: 4 }), 'A1');
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.set((s) => { s.round++; }).fire('monsterPhaseStart');
    expect(skeletons(t)).toHaveLength(0);
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('scn.sun-drowned-5 (14149): lost in solo, and over in competitive play, when every Hero has fallen', () => {
    expect(five().fell('A1').fell('A2').until(9).end_).toMatchObject({ grade: 'catastrophe' });
    expect(five({ mode: 'pvpve' }).fell('A1').fell('A2').fell('B1').fell('B2').until(9).end_).not.toBeNull();
  });
  it('mon.cursed-colossus.awaken-protocol (14126): inert, it fails every Check', () => {
    const t = five();
    t.ops('', [{ op: 'check', who: '$x', ab: 'DEX', as: 'ok' }, { op: 'damage', to: '$x', roll: '3', type: 'fire', half: 'in($ok, tgt)' }], { x: t.id(body(t, 'coll')) });
    expect(t.u('colossus').hp).toBe(27);
  });
  it('scn.sun-drowned-5 (14095): solo, lost after Round 8 without it', () => {
    expect(five().until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.sun-drowned-5 (14151): competitive, the party that escapes with it wins and gains its Coin Value', () => {
    const t = take(five({ mode: 'pvpve' }), 'B1');
    t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 1 });
    expect(t.coins(1)).toBe(60);
  });
  it('scn.sun-drowned-5 (14152, 14154): competitive, else the most Coin Value, and on a tie the most damage to the Colossus', () => {
    const t = five({ mode: 'pvpve' });
    t.hurt(body(t, 'coll'), 'B1', 5).hurt(body(t, 'coll'), 'A1', 3).until(9);
    expect(t.end_).toMatchObject({ winner: 1 });
    expect(five({ mode: 'pvpve' }).until(9).end_!.winner).toBe(-1);
  });
  it('scn.sun-drowned-5 (14145): goals follow the Heartstone', () => {
    const t = five({ mode: 'pvpve' }), goals = () => t.j.def.goals!(t.j, 0).map((g) => g.k);
    expect(goals()).toContain('carry');
    take(t, 'A1');
    expect(goals()).toContain('exit');
    expect(t.j.def.goals!(t.j, 1).map((g) => g.k)).toContain('deny');
  });
});

/* ------------------------------------------------------------- scenario 6 */

const stone = (t: Scene, k: string): any => t.obj(k).body![0];
const live = (t: Scene) => t.s.objs.filter((o) => o.kind === 'stone' && !o.gone);
const lord = (t: Scene) => t.s.units.find((u) => u.key === LORD);
const lib = (t: Scene): 'A' | 'B' => ((t.s.scen.roles as string[])[0] === 'Liberators' ? 'A' : 'B');
const jail = (t: Scene): 'A' | 'B' => (lib(t) === 'A' ? 'B' : 'A');
const freed = (t: Scene, by = `${lib(t)}1`): Scene => { t.hurt(stone(t, 'gs1'), by, 99).hurt(stone(t, 'gs2'), by, 99); return t; };

describe('scn.sun-drowned-6: the board', () => {
  for (const [mode, size] of [['pve', 1], ['pve', 4], ['pvpve', 1], ['pvpve', 4]] as const)
    it(`scn.sun-drowned-6 (14156): laid out for ${size} a side, ${mode}`, () => {
      const t = scene(C6, { size, mode });
      expect(live(t).length).toBe(t.s.objs.filter((o) => o.kind === 'stone').length);
      expect(live(t).length).toBeGreaterThanOrEqual(1);
      expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => o.x?.n)).toEqual([1, 1]);
      // 14207: no Cinder Lord at setup, two Awake Flame Mephits.
      expect(lord(t)).toBeUndefined();
      const g = t.s.groups.find((x) => x.name === 'Flame Mephits')!;
      expect([g.awake, g.units.length]).toEqual([true, 2]);
      expect(t.s.groups.filter((x) => x.x?.rnd).every((x) => !x.awake)).toBe(true);
      if (mode === 'pve') expect((t.s.scen.roles as string[])[0]).toBe('Liberators');
    });
  it('scn.sun-drowned-6.glyphic-stones (14220): HP 10 + 2 x APL, and AV 2', () => {
    const t = six();
    expect([t.s.units[stone(t, 'gs1')].hpMax, t.s.units[stone(t, 'gs1')].av]).toEqual([12, 2]);
    const l = six({ lvl: 4 });
    expect(l.s.units[stone(l, 'gs1')].hpMax).toBe(18);
  });
  it('scn.sun-drowned-6.shatter (14226): at 0 HP it is removed, and a Hero may attack it', () => {
    const t = six({ rec: SWORD });
    t.put('A1', 'gs1');
    t.start('A1');
    expect(t.no('attack:0', stone(t, 'gs1'))).toBeNull();
    t.end().hurt(stone(t, 'gs1'), 'A1', 12);
    expect(t.obj('gs1').gone).toBe(true);
    expect(lord(t)).toBeUndefined();
  });
  it('scn.sun-drowned-6.reinforce (14222): Party A, 2 AP, SPI; +5 Max HP and 5 HP, and once only', () => {
    const t = six({ mode: 'pvpve' }), who = `${jail(t)}1`;
    t.hurt(stone(t, 'gs1'), `${lib(t)}1`, 8);
    const hp = t.s.units[stone(t, 'gs1')].hp;
    t.put(who, 'gs1');
    t.dice([20, 20]).start(who).act(t.way('gs1', 'reinforce'));
    const b = t.s.units[stone(t, 'gs1')];
    expect([b.hp, b.hpMax, t.u(who).ap]).toEqual([hp + 5, 17, 1]);
    t.end().free().start(who);
    expect(t.no(t.way('gs1', 'reinforce'))).not.toBeNull();
    const f = six({ mode: 'pvpve' }), foe = `${lib(f)}1`;
    f.put(foe, 'gs1').start(foe);
    expect(f.no(f.way('gs1', 'reinforce'))).not.toBeNull();
  });
  it('scn.sun-drowned-6.reinforce (14222): a failed Check marks nothing, and solo play has no Jailers', () => {
    const t = six({ mode: 'pvpve' }), who = `${jail(t)}1`;
    t.put(who, 'gs1');
    t.dice([20, 1]).start(who).act(t.way('gs1', 'reinforce'));
    expect([t.obj('gs1').x?.reinforced, t.s.units[stone(t, 'gs1')].hpMax]).toEqual([undefined, 12]);
    const p = six();
    p.put('A1', 'gs1').start('A1');
    expect(p.no(p.way('gs1', 'reinforce'))).not.toBeNull();
  });
  it('scn.sun-drowned-6.maintain-a-reinforced-stone (14224): 1 AP, 3 HP, up to the maximum, and only when damaged', () => {
    const t = six({ mode: 'pvpve' }), who = `${jail(t)}1`;
    t.put(who, 'gs1').start(who);
    expect(t.no(t.way('gs1', 'maintain'))).not.toBeNull();
    t.set(() => { t.obj('gs1').x = { ...t.obj('gs1').x, reinforced: 1 }; });
    expect(t.no(t.way('gs1', 'maintain'))).not.toBeNull();
    t.set((s) => { s.units[stone(t, 'gs1')].hp = 5; });
    t.act(t.way('gs1', 'maintain'));
    expect([t.s.units[stone(t, 'gs1')].hp, t.u(who).ap]).toEqual([8, 2]);
    t.set((s) => { s.units[stone(t, 'gs1')].hp = 11; });
    t.act(t.way('gs1', 'maintain'));
    expect(t.s.units[stone(t, 'gs1')].hp).toBe(12);
  });
});

describe('the Cinder Lord', () => {
  it("scn.sun-drowned-6.cinder-lords-release (14228): a majority shattered places them Awake at the centre of the Dais, unable to attack until the next round ends", () => {
    const t = freed(six()), u = lord(t)!;
    expect(u).toBeDefined();
    expect(t.s.groups[u.group - 1].awake).toBe(true);
    expect([xy(t, u.sq), u.z]).toEqual([[17, 17], 2]);
    expect(t.evs('note').length).toBeGreaterThan(0);
    t.put('A1', at(t, 16, 17));
    const hp = t.u('A1').hp;
    t.round();
    t.start(u.id);
    expect(t.u('A1').hp).toBe(hp);
  });
  it("scn.sun-drowned-6.cinder-lords-release (14228): unattacked, their next activation grants the Boon, and competitive play ends", () => {
    const t = freed(six({ mode: 'pvpve' })), who = lib(t);
    t.say(`${who}2`).start(lord(t)!.id);
    expect(t.end_).toMatchObject({ winner: who === 'A' ? 0 : 1 });
    expect(t.s.scen.lasting).toEqual([expect.objectContaining({ name: "Cinder Lord's Boon", u: t.id(`${who}2`), boon: 'fx.scn-sun-drowned-3.boon' })]);
  });
  it("scn.sun-drowned-6.cinder-lords-release (14228): solo play goes on to the extraction, and pays 8 x (2 + 4 x APL)", () => {
    const t = freed(six({ size: 2 }));
    t.say('A1').start(lord(t)!.id);
    expect(t.s.scen.boon).toBe(1);
    expect(t.end_).toBeNull();
    expect(t.s.groups[lord(t)!.group - 1].mild).toEqual(['all', 'all']);
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(t.coins(0)).toBe(48);
  });
  it('scn.sun-drowned-6.cinder-lords-release (14228): a Liberator who attacks them forfeits the Boon, and they are hostile to all', () => {
    const t = freed(six({ rec: SWORD }));
    t.attacked(lord(t)!.id as never, 'A1');
    expect([t.s.scen.forfeit, t.s.groups[lord(t)!.group - 1].hostileToAll]).toEqual([1, true]);
    expect(t.judge().end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.sun-drowned-6.cinder-lords-release (14228): attacked by the other side, they are hostile to all but the Liberators, and still grant the Boon', () => {
    const t = freed(six({ mode: 'pvpve' })), j = jail(t), who = lib(t);
    t.attacked(lord(t)!.id as never, `${j}1`);
    const g = t.s.groups[lord(t)!.group - 1];
    expect([g.hostileToAll, g.mild]).toEqual([true, who === 'A' ? ['all', ''] : ['', 'all']]);
    t.say(`${who}1`).start(lord(t)!.id);
    expect(t.s.scen.boon).toBe(who === 'A' ? 1 : 2);
  });
  it('scn.sun-drowned-6.cinder-lords-release (14228): the Boon lets one d20 count as a natural 20', () => {
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], rules: ['fx.scn-sun-drowned-3.boon'] } } });
    t.say("Spend the Cinder Lord's Boon", 'yes').dice([20, 1]);
    t.run((g) => g.push('check', { u: t.id('A'), ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact' }));
    expect(t.evs('check').at(-1)).toMatchObject({ ok: true });
  });
  it('mon.bound-cinder-lord (14185): statistics', () => {
    const u = lord(freed(six()))!;
    // (5 x 2 x 7) / 2, 3 + 0, 7" (Fly 10"), LVL 7, 18 Coins, Large.
    expect([u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]).toEqual([35, 3, 7, 7, 18, 2]);
  });
  const arena = (who: Record<string, unknown>, rows = ['L.......A.']) => table({ rows, who: { L: { m: LORD }, ...who } } as never);
  const plain = { plain: [0, 0, 0, 0], hp: 60 };
  it('mon.bound-cinder-lord.cinder-wall (14193): two enemies within 8" bring a wall of 6", and the activation ends', () => {
    const t = arena({ A: plain, B: plain }, ['L.....A...', '......B...', '..........', '..........', '..........', '..........', '..........']);
    t.start('L');
    const z = t.s.zones.find((x) => x.name === 'Cinder Wall')!;
    expect(z).toBeDefined();
    expect(t.evs('damage')).toHaveLength(0);
  });
  it('mon.bound-cinder-lord.cinder-wall (14193): nobody may walk into it, those on it may leave, and it goes at the end of the round', () => {
    const t = arena({ A: plain, B: plain }, ['L.....A...', '......B...', '..........', '..........', '..........', '..........', '..........']);
    t.start('L').end();
    const z = t.s.zones.find((x) => x.name === 'Cinder Wall')!;
    const inside = z.cells as number[];
    const free = t.sq(9, 6);
    const clear = inside.find((q) => !t.s.units.some((u) => u.sq === q))!;
    t.set((s) => { s.units[t.id('A')].sq = free; s.units[t.id('A')].ap = 2; });
    t.start('A');
    expect(t.no('move', xy(t as never, clear))).not.toBeNull();
    t.end().round();
    expect(t.s.zones.find((x) => x.name === 'Cinder Wall')).toBeUndefined();
  });
  it('mon.bound-cinder-lord.cinder-volley (14194): three ranged attacks of 1d6 + 1 fire, then nothing more', () => {
    const t = arena({ A: plain });
    t.dice([6, 3], [6, 4], [6, 5]).start('L');
    expect([60 - t.u('A').hp, t.left]).toEqual([4 + 5 + 6, 0]);
  });
  it('mon.bound-cinder-lord.cinder-volley (14194): not when Engaged', () => {
    const t = arena({ A: plain }, ['L.A']);
    t.start('L');
    expect(t.evs('damage').filter((e) => (e as { why?: string }).why?.includes('Volley'))).toHaveLength(0);
  });
  it('mon.bound-cinder-lord.scimitar-of-cinders (14197): 1d10 + APL/2 slashing and 1d6 fire, twice by Multi-Attack (14204)', () => {
    const t = arena({ A: plain }, ['L.A']);
    t.dice([10, 5], [6, 2], [10, 5], [6, 2]).start('L');
    // APL 1: APL/2 is 0.
    expect([60 - t.u('A').hp, t.left]).toEqual([14, 0]);
  });
  it('mon.bound-cinder-lord.multi-attack (14204): two Scimitars', () => {
    const t = arena({ A: plain }, ['L.A']);
    t.start('L');
    expect(t.evs('attack').length).toBeGreaterThanOrEqual(2);
  });
  it('mon.bound-cinder-lord.immune (14201): no fire damage', () => {
    const t = arena({ A: plain });
    const hp = t.u('L').hp;
    hurtBy(t, 'fire', 6);
    expect(t.u('L').hp).toBe(hp);
  });
  it('mon.bound-cinder-lord.vulnerable (14202): double ice damage', () => {
    const t = arena({ A: plain });
    const hp = t.u('L').hp;
    hurtBy(t, 'ice', 6);
    // AV 3 comes off first, and the rest is doubled, or the other way round: more than without.
    expect(hp - t.u('L').hp).toBeGreaterThan(3);
  });
  it('mon.bound-cinder-lord.cinder-haste (14203): at half HP the next attack rolls one more base die, once', () => {
    const t = arena({ A: plain }, ['L.A']);
    t.set((s) => { const u = s.units[t.id('L')]; u.hp = Math.floor(u.hpMax / 2); });
    t.dice([10, 5], [10, 5], [6, 2], [10, 5], [6, 2]).start('L');
    expect([60 - t.u('A').hp, t.left]).toEqual([19, 0]);
    const f = arena({ A: plain }, ['L.A']);
    f.set((s) => { const u = s.units[f.id('L')]; u.hp = Math.floor(u.hpMax / 2) + 1; });
    f.dice([10, 5], [6, 2], [10, 5], [6, 2]).start('L');
    expect([60 - f.u('A').hp, f.left]).toEqual([14, 0]);
  });
  it('mon.bound-cinder-lord.cinder-haste (14194): in that activation there is no Cinder Volley', () => {
    const t = arena({ A: plain });
    t.set((s) => { s.units[t.id('L')].hp = 5; });
    t.start('L');
    expect(t.evs('attack').length).toBeLessThan(3);
  });
  it('mon.bound-cinder-lord.wish (14205): a pointer to the Release, and nothing of its own', () => {
    expect(lord(freed(six()))).toBeDefined();
  });
  it('scn.sun-drowned-6.dais-energy (14230): 1d4 fire at the end of an activation on the Dais, unless the Hero resists or is immune', () => {
    const t = six({ rec: { A1: { items: [] } } });
    const on = t.s.map.features.find((f) => f.id === 'dais')!.cells[0];
    t.set((s) => { const u = s.units[t.id('A1')]; u.sq = on; u.z = 2; });
    t.dice([4, 3]).start('A1').end();
    // The die is what is printed. What a Hero's own rules take off comes after.
    expect([(t.evs('damage').at(-1) as unknown as { raw: number }).raw, t.left]).toEqual([3, 0]);
    const g = six();
    g.put('A1', at(g, 5, 5));
    g.dice().start('A1').end();
    expect(g.evs('damage')).toHaveLength(0);
    const r = six();
    r.set((s) => { const u = s.units[r.id('A1')]; u.sq = on; u.z = 2; u.rules.push({ r: 'fx.sd3test.ember', id: s.nextId++, own: -1 } as never); });
    r.dice().start('A1').end();
    expect(r.evs('damage')).toHaveLength(0);
  });
});

describe('scn.sun-drowned-6: the endings', () => {
  const reinforceAll = (t: Scene) => t.set(() => { for (const o of live(t)) o.x = { ...o.x, reinforced: 1 }; });
  it('scn.sun-drowned-6 (14234): the Jailers win at the end of Round 4, not before, with every Stone Reinforced and a majority intact', () => {
    const t = reinforceAll(six({ mode: 'pvpve' }));
    t.until(4);
    expect(t.end_).toBeNull();
    t.round();
    const side = jail(t) === 'A' ? 0 : 1;
    expect(t.end_).toMatchObject({ winner: side });
    expect(t.coins(side)).toBe(48);
  });
  it('scn.sun-drowned-6 (14234): one Stone not Reinforced keeps the adventure going until Round 8 ends, and then the Coin Value decides', () => {
    const t = six({ mode: 'pvpve' });
    t.until(8);
    expect(t.end_).toBeNull();
    t.round();
    expect(t.end_!.winner).toBe(-1);
    expect(t.coins(0) + t.coins(1)).toBe(0);
  });
  it('scn.sun-drowned-6 (14236): a shattered Stone does not stop the Jailers while a majority stands', () => {
    const t = six({ mode: 'pvpve' });
    t.hurt(stone(t, 'gs1'), `${lib(t)}1`, 99);
    reinforceAll(t).until(5);
    expect(t.end_?.winner).toBe(jail(t) === 'A' ? 0 : 1);
  });
  it('scn.sun-drowned-6 (14177): solo, lost when Round 8 ends without the Boon', () => {
    expect(six().until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.sun-drowned-6 (14156): goals by role', () => {
    const t = six({ mode: 'pvpve' });
    const of = (letter: 'A' | 'B') => t.j.def.goals!(t.j, letter === 'A' ? 0 : 1).map((g) => g.k);
    expect(of(jail(t))).toContain('use');
    expect(of(lib(t))).toContain('kill');
  });
});

describe('scn.sun-drowned-6: more', () => {
  it('scn.sun-drowned-6 (14160): the roles are dealt by 1d2, and both ways come up', () => {
    const seen = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => (scene(C6, { seed, mode: 'pvpve' }).s.scen.roles as string[]).join()));
    expect([...seen].sort()).toEqual(['Jailers,Liberators', 'Liberators,Jailers']);
  });
  it('scn.sun-drowned-6 (14173): 3 Stones x Party Size / 4, rounded up, in solo play', () => {
    expect([1, 2, 3, 4].map((size) => live(scene(C6, { size })).length)).toEqual([1, 2, 3, 3]);
  });
  it('scn.sun-drowned-6 (14232): no escape in competitive play', () => {
    const t = six({ mode: 'pvpve' });
    t.put('A1', t.s.map.zones.x[0]).start('A1');
    expect(t.no('leave', xy(t, t.u('A1').sq))).not.toBeNull();
  });
  it('scn.sun-drowned-6 (14238): a hostile Cinder Lord who is defeated pays their CV to the party that struck the blow', () => {
    const t = freed(six({ mode: 'pvpve' })), j = jail(t), side = j === 'A' ? 0 : 1;
    t.hurt(lord(t)!.id as never, `${j}1`, 1);
    const before = t.coins(side);
    t.hurt(lord(t)!.id as never, `${j}1`, 999);
    expect(t.coins(side) - before).toBe(18);
  });
  it('scn.sun-drowned-6 (14239, 14241): with neither objective done, the Coin Value decides, and a tie in it is settled by Monster CV', () => {
    const t = six({ mode: 'pvpve' });
    t.ops('A1', [{ op: 'coins', n: '5' }]).until(9);
    expect(t.end_).toMatchObject({ winner: 0 });
    const u = six({ mode: 'pvpve' });
    u.ops('A1', [{ op: 'coins', n: '18' }]);
    freed(u, `${jail(u)}1`);
    const side = jail(u) === 'A' ? 0 : 1;
    expect(u.j.def.judge.tie!(u.j, side)).toBe(u.j.worth(side, 'cv'));
  });
  // RC531 14297: "Movement treats it as Impassable Terrain, which a Jump or a flying Move may cross": a walk may not enter it, nor end on it.
  it('mon.bound-cinder-lord.cinder-wall (14193): a walk does not enter it, and no Move ends on it', () => {
    const t = table({ rows: ['L.....A...', '......B...', '..........', '..........', '..........', '..........', '..........'], who: { L: { m: LORD }, A: { plain: [3, 3, 0, 0], hp: 60 }, B: { plain: [0, 0, 0, 0], hp: 60 } } });
    t.start('L').end();
    const z = t.s.zones.find((x) => x.name === 'Cinder Wall')!, w = t.s.map.w;
    const q = z.cells.find((c) => !t.s.units.some((u) => u.sq === c) && c % w > 0)!;
    t.set((s) => { const a = s.units[t.id('A')]; a.sq = q - 1; a.ap = 3; });
    t.start('A');
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq((q + 1) % w, (q / w) | 0))?.path ?? []).not.toContain(q);
    expect(t.no('move', [q % w, (q / w) | 0])).not.toBeNull();
  });
  it('mon.bound-cinder-lord.cinder-wall (14193): whoever can cross it takes 1d8 fire, once each round', () => {
    const t = table({ rows: ['L.....A...', '......B...', '..........', '..........', '..........', '..........', '..........'], who: { L: { m: LORD }, A: { plain: [0, 0, 0, 0], hp: 60 }, B: { plain: [0, 0, 0, 0], hp: 60 } } });
    t.start('L').end();
    const z = t.s.zones.find((x) => x.name === 'Cinder Wall')!, w = t.s.map.w;
    const q = z.cells.find((c) => !t.s.units.some((u) => u.sq === c) && c % w > 0)!;
    // A flier who starts beside the wall goes into it and on.
    t.set((s) => { const a = s.units[t.id('A')]; a.sq = q - 1; a.ap = 3; a.rules.push({ r: 'fx.sd3test.wings', id: s.nextId++, own: -1 } as never); });
    const hp = t.u('A').hp;
    t.dice([8, 4]).start('A');
    const path = legal.path(t.s, t.id('A'), 'fly', t.sq((q + 1) % w, (q / w) | 0))!.path;
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'fly', path } });
    expect([hp - t.u('A').hp, t.left]).toEqual([4, 0]);
  });
});

describe('Flame Mephit', () => {
  const fight = () => table({ rows: ['AFB.C'], who: { A: { plain: [0, 0, 0, 0] }, F: { m: 'mon.flame-mephit' }, B: { plain: [0, 0, 0, 0] }, C: { plain: [0, 0, 0, 0] } } });
  it('mon.flame-mephit (14209): HP 8, AV 1, SPD 5", LVL 2, CV 2, Small', () => {
    const u = fight().u('F');
    expect([u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]).toEqual([8, 1, 5, 2, 2, 0]);
  });
  it('mon.flame-mephit.cinder-claws (14209): 1d6 fire', () => {
    const t = table({ rows: ['F.A'], who: { F: { m: 'mon.flame-mephit' }, A: { plain: [0, 0, 0, 0] } } });
    t.dice([6, 4]).start('F');
    expect(t.u('A').hp).toBe(16);
  });
  it('mon.flame-mephit.death-burst (14209): 1d4 fire to each combatant within 1" when it is defeated', () => {
    const t = fight();
    t.dice([4, 3]);
    hurtBy(t, 'psychic', 20, 'F');
    expect([t.u('A').hp, t.u('B').hp, t.u('C').hp]).toEqual([17, 17, 20]);
  });
  it('mon.flame-mephit.immune (14209): immune to fire', () => {
    const t = fight();
    hurtBy(t, 'fire', 6, 'F');
    expect(t.u('F').hp).toBe(8);
  });
  it('mon.flame-mephit.vulnerable (14209): double ice damage', () => {
    const t = fight();
    hurtBy(t, 'ice', 3, 'F');
    expect(t.u('F').hp).toBeLessThan(6);
  });
  it('mon.flame-mephit.small (14209): Small', () => {
    expect(fight().u('F').sz).toBe(0);
  });
});

let n = 0;
/** A takes so much damage of a type from nobody in particular. */
function hurtBy(t: Table, type: string, amount: number, who = 'L'): void {
  const k = `fx.sd3test.${n++}`;
  C.addProg(`${k}#do`, k, [{ op: 'damage', to: '$x', roll: String(amount), type: type as never }]);
  t.run((g) => g.push('prog', { c: ctx({ self: -1, tgt: -1, by: -1, own: -1, ent: k, names: { x: t.id(who) } as never }), ps: [{ p: `${k}#do`, i: 0 }] }));
}

describe('random', () => { everySize(C5); everySize(C6); });

it('scn.sun-drowned-6.cinder-lords-release (14228, 14238): what the log says once the Boon is given', () => {
  const t = freed(six({ size: 2 })), from = t.ev.length;
  t.say('A2').start(lord(t)!.id);
  const said = t.ev.slice(from).filter((e) => e.t === 'note' && e.k === 'text').map((e) => String(e.text));
  expect(said).toContain('Bound Cinder Lord: at peace with everybody.');
  expect(said).toContain("Cinder Lord's Release: from now on nobody gains Coins for the defeat of Bound Cinder Lord.");
  expect(said.join(' ')).not.toMatch(/hostile to nobody|worth 0/);
});
