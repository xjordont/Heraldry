// The Mire Titan's Fen (14391) and The Blighted Heartwood (14466). Every expected number is worked out from those lines and the rules that they name.
import { task } from '../../src/game/tasks.ts';
import { labelsOf } from '../../src/board/pieces.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { C, table, type Table } from '../kit.ts';
import type { Op } from '../../src/engine/types.ts';
import { ctx } from '../../src/engine/flow.ts';
import { hasLos } from '../../src/engine/space.ts';

const S3 = 'scn.mire-3', S4 = 'scn.mire-4', TITAN = 'mon.mire-titan-mire-3', TREANT = 'mon.blighted-treant-guardian', SPROUT = 'mon.thornling-sprout-mire-4';
const HUNT = ['role:The Hunt,The Heist'];
beforeAll(async () => { await load('scn-mire-2'); });
let n = 0;
/** Runs ops on a small board as an effect of one combatant on themselves. */
const run = (t: Table, who: string, ops: Op[]): Table => { const k = `fx.mire2test.p${n++}`; C.addProg(`${k}#do`, k, ops); const u = t.id(who); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: k }), ps: [{ p: `${k}#do`, i: 0 }] })); };

const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const geodes = (t: Scene) => t.s.objs.filter((o) => o.name === 'Glimmering Geode');
const uid = (t: Table, m: string): number => t.s.units.find((u) => u.key === m)!.id;
const hw = (t: Scene): number => t.obj('hw').body![0];
const hwHp = (t: Scene): number => t.s.units[hw(t)].hp;
/** Heroes of the party with that role in the Heartwood scenario. */
const party = (t: Scene, role: string): 'A' | 'B' => (t.j.role(0) === role ? 'A' : 'B');
const side = (p: 'A' | 'B'): 0 | 1 => (p === 'A' ? 0 : 1);

/* ------------------------------------------------------------- scenario 3 */

describe('scn.mire-3: the board', () => {
  it('scn.mire-3 (14391): the Titan stands Awake in the Fen, Group 1 waits at its marker, and Group 2 rests on a bank', () => {
    const t = scene(S3, { mode: 'pvpve', size: 4 });
    expect(t.gap('titan', 'fen')).toBe(0);
    expect(t.s.groups.find((g) => g.name === 'Mire Titan')!.awake).toBe(true);
    const [g1, g2] = t.s.groups.filter((g) => g.x?.rnd);
    expect(g1.awake).toBe(false);
    expect(g1.units.every((i) => t.s.units[i].at === 'reserve')).toBe(true);
    expect(g2.awake).toBe(false);
    expect(g2.units.every((i) => t.s.units[i].at === 'in')).toBe(true);
    expect(t.s.groups.length).toBeLessThanOrEqual(6);
    // 14450: opposite corner zones.
    for (const p of ['A', 'B']) for (let i = 1; i <= 4; i++) expect(t.gap(`${p}${i}`, (t.s.scen.zone as string[])[p === 'A' ? 0 : 1])).toBe(0);
    expect(t.gap('reeds1', 'g1')).toBe(0);
    expect(Math.min(...geodes(t).map((o) => t.gap('reeds1', o.key)))).toBeLessThanOrEqual(3);
  });
  it('scn.mire-3 (14408): 1, 2, 3, and 3 Geodes for 1 to 4 solo Heroes, 3 in competitive play, each worth 3 x (2 + 4 x APL)', () => {
    expect([1, 2, 3, 4].map((size) => geodes(scene(S3, { size })).length)).toEqual([1, 2, 3, 3]);
    expect(geodes(scene(S3, { mode: 'pvpve', size: 1 })).length).toBe(3);
    expect(geodes(scene(S3, { lvl: 3 })).map((o) => o.cv)).toEqual([42, 42]);
  });
  it('mon.mire-titan-mire-3 (14420): HP, AV, SPD, LVL, CV, and Size follow Party Size and APL', () => {
    const of = (size: number, lvl: number) => { const u = scene(S3, { size, lvl }).u('titan'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz, !!u.mon!.boss]; };
    expect(of(1, 1)).toEqual([15, 2, 5, 6, 24, 3, false]);
    expect(of(4, 3)).toEqual([80, 3, 5, 6, 56, 3, false]);
    expect(of(3, 8)).toEqual([97, 6, 5, 9, 136, 3, false]);
  });
  it('mon.mire-titan-mire-3.amphibious (14436): Shallow Water costs it nothing: 5" through a pool', () => {
    const t = table({ rows: ['T..~~~~~~~~...A', '...~~~~~~~~....', '...~~~~~~~~....'], who: { T: { m: TITAN }, A: { plain: [0, 0, 0, 0] } } });
    t.dice().set((s) => { s.phase = 'monster'; }).start('T');
    expect(t.u('T').sq % 15).toBe(5);
  });
  it('mon.mire-titan-mire-3.standing-leap (14437): it has the leap of 5"', () => {
    const t = table({ rows: ['T.......', '........', '........'], who: { T: { m: TITAN } } });
    expect(t.u('T').rules.some((r) => r.r === 'sa.standing-leap' && r.v?.x === 5)).toBe(true);
  });
});

describe('the Mire Titan', () => {
  const plain = { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 40 };
  const field = (rows: string[], who: Record<string, object>): Table => table({ rows, who: { T: { m: TITAN }, ...who } } as never);
  const rows = (first: string): string[] => [first, '...............', '...............'];
  it('mon.mire-titan-mire-3.target-priority (14428): a Geode comes first, then whoever is in the Fen, then the nearest', () => {
    const go = (carry: boolean, fen: boolean): string => {
      const t = scene(S3, { mode: 'pvpve', size: 1 }).clear();
      const all = Array.from({ length: 1296 }, (_, q) => q).filter((q) => t.s.map.type[q] === 0), inFen = t.cells('fen');
      // The Titan at the western rim of the Fen, A1 the nearer of the two, B1 farther, each in the Fen or outside it.
      t.put('titan', [...inFen].sort((a, b) => (a % 36) - (b % 36))[0]);
      t.put('A1', all.find((q) => inFen.includes(q) === carry && t.gap(q, 'titan') === 3)!);
      // Razor Reeds may hide a square: the first one from which the Titan sees B1.
      all.filter((q) => t.gap(q, 'titan') >= 5 && t.gap(q, 'titan') <= 8 && inFen.includes(q) === fen && t.gap(q, 'A1') > 2).find((q) => hasLos(t.put('B1', q).s, t.u('titan'), t.u('B1')));
      if (carry) t.set((s) => { const o = s.objs.find((x) => x.name === 'Glimmering Geode')!; o.held = t.id('B1'); s.units[t.id('B1')].carry.push(o.id); });
      // Without the tongue, which would pull A1 into the Fen beside the Titan.
      t.set((s) => { const u = s.units[t.id('titan')]; u.rules = u.rules.filter((r) => r.r !== `${TITAN}.sticky-tongue`); s.phase = 'monster'; }).start('titan');
      // Whom it wants first: where the way to them is blocked, the event says who that was.
      const ai = t.evs('ai')[0] as never as { prim: number; blocked?: number };
      return (ai.blocked ?? ai.prim) === t.id('B1') ? 'B' : 'A';
    };
    // The last: both stand in the Fen, and B1, the farther, carries a Geode.
    expect([go(false, false), go(false, true), go(true, true)]).toEqual(['A', 'B', 'B']);
  });
  it('mon.mire-titan-mire-3.bite (14431): 1d12 + APL piercing', () => {
    const t = field(rows('T..A...........'), { A: plain }).dice([12, 7, 'Bite'], [8, 2], [8, 2]).set((s) => { s.apl = 3; }).start('T');
    expect((t.evs('attack')[0] as never as { types: string[] }).types).toEqual(['piercing']);
    // 7 + 3, and two slams of 2 + 1.
    expect(40 - t.u('A').hp).toBe(10 + 3 + 3);
  });
  it('mon.mire-titan-mire-3.tentacle-slam (14432): 1d8 + APL/2 blunt, at Reach', () => {
    // One empty square between: the Bite cannot reach, the Titan closes in.
    const t = field(rows('T...A..........'), { A: plain }).set((s) => { s.apl = 4; });
    t.dice([12, 2, 'Bite'], [8, 5], [8, 6]).start('T');
    expect(40 - t.u('A').hp).toBe(6 + 7 + 8);
    expect((t.evs('attack')[2] as never as { types: string[] }).types).toEqual(['blunt']);
  });
  it('mon.mire-titan-mire-3.multi-attack (14438): one Bite and two Tentacle Slams', () => {
    const t = field(rows('T..A...........'), { A: plain }).dice([12, 2], [8, 3], [8, 4]).start('T');
    expect([t.evs('damage').length, t.left, 40 - t.u('A').hp]).toEqual([3, 0, 3 + 3 + 4]);
  });
  it('mon.mire-titan-mire-3.sticky-tongue (14439): the nearest enemy within 4" is pulled beside it and held, and nobody farther', () => {
    const t = field(rows('T......A......B'), { A: plain, B: plain }).start('T').end();
    // Squares 0 to 2 are the Titan: A at 7 is 5" away, so out of reach of the tongue.
    expect(has(t, 'A', 'immobilized')).toBe(false);
    const u = field(rows('T.....A.B......'), { A: plain, B: plain });
    u.dice([12, 1], [8, 1], [8, 1]).start('T');
    expect([u.u('A').sq, has(u, 'A', 'immobilized'), has(u, 'B', 'immobilized')]).toEqual([3, true, false]);
  });
  it('mon.mire-titan-mire-3.sticky-tongue (14439): 1 AP and a passed STR or DEX Check escape it, and a failed one does not', () => {
    const t = field(rows('T.....A........'), { A: { ...plain, ap: 3 } });
    t.dice([12, 1], [8, 1], [8, 1]).start('T').end().round();
    const b = 'ability:fx.scn-mire-2.tongue#act.escape';
    t.free().start('A');
    const ap = t.u('A').ap;
    t.dice([20, 1]).say('STR').act(b);
    expect([has(t, 'A', 'immobilized'), ap - t.u('A').ap]).toEqual([true, 1]);
    t.dice([20, 20]).say('DEX').act(b);
    expect([has(t, 'A', 'immobilized'), ap - t.u('A').ap]).toEqual([false, 2]);
    expect(t.no(b)).not.toBeNull();
  });
  it('mon.mire-titan-mire-3.swallow-whole (14440): a Bite that drops an Immobilized Hero who survives swallows them, with one Injuries Roll and no damage inside', () => {
    const t = field(rows('T..A...........'), { A: { ...plain, hp: 5, cond: { immobilized: true } }, B: { ...plain } });
    t.dice([12, 8, 'Bite'], [20, 10, 'Injuries']).start('T').end();
    expect([t.u('A').at, t.u('A').by, t.u('A').hp, t.u('A').wounds, t.left]).toEqual(['swallowed', t.id('T'), 1, 1, 0]);
    t.dice().round();
    expect(t.u('A').hp).toBe(1);
  });
  it('mon.mire-titan-mire-3.swallow-whole (14440): a Knocked Out survivor is swallowed too, and a dead one is not', () => {
    const go = (injury: number): Table => { const t = field(rows('T..A...........'), { A: { ...plain, hp: 5, cond: { immobilized: true } }, B: { ...plain } }); t.dice([12, 8, 'Bite'], [20, injury, 'Injuries']).start('T').end(); return t; };
    expect([go(5).u('A').at, go(5).u('A').hp]).toEqual(['swallowed', 0]);
    expect(go(1).u('A').at).toBe('dead');
  });
  it('mon.mire-titan-mire-3.swallow-whole (14440): not one who is free, and not by a Tentacle Slam', () => {
    const t = field(rows('T..A...........'), { A: { ...plain, hp: 5 }, B: plain });
    // The tongue holds only the nearest within 4", which is A, so it is taken off them again.
    t.set((s) => { s.units[t.id('T')].rules = s.units[t.id('T')].rules.filter((r) => r.r !== `${TITAN}.sticky-tongue`); });
    t.set((s) => { s.rules.injuries = false; s.rules.wounds = false; }).start('T').end();
    expect([t.u('A').at, t.u('A').hp]).toEqual(['in', 0]);
    const u = field(rows('T..A...........'), { A: { ...plain, hp: 12, cond: { immobilized: true } }, B: plain });
    u.dice([12, 2, 'Bite'], [8, 6], [8, 6], [20, 10, 'Injuries']).start('T').end();
    expect(u.u('A').at).toBe('in');
  });
  it('mon.mire-titan-mire-3.swallow-whole (14440): the swallowed Hero is set down Prone when the Titan dies', () => {
    const t = field(rows('T..A...........'), { A: { ...plain, hp: 5, cond: { immobilized: true } }, B: { ...plain } });
    t.dice([12, 8, 'Bite'], [20, 10, 'Injuries']).start('T').end().free();
    run(t, 'T', [{ op: 'lose', to: 'self', roll: '999', sure: true }]);
    expect([t.u('T').at, t.u('A').at, has(t, 'A', 'prone')]).toEqual(['dead', 'in', true]);
  });
  it('mon.mire-titan-mire-3.shocking-bile (14441): the bile answers also the blow that kills it', () => {
    const t = table({ rows: ['T..A....', '........', '........'], who: { T: { m: TITAN, hp: 5 }, A: { plain: [9, 0, 0, 0], hp: 40, rec: { items: [{ e: 'wpn.shortsword', q: 1 }] } } } });
    t.start('A').dice([6, 5], [8, 5]).act('attack:0', 'T');
    expect([t.u('T').at, 40 - t.u('A').hp, t.left]).toEqual(['dead', 5, 0]);
  });
  it('mon.mire-titan-mire-3.shocking-bile (14441): a melee attack that takes more than 10 costs the attacker 1d8 lightning, and 10 does not', () => {
    const go = (die: number): [number, number] => {
      const t = table({ rows: ['T..A....', '........', '........'], who: { T: { m: TITAN, hp: 40 }, A: { plain: [9, 0, 0, 0], hp: 40, rec: { items: [{ e: 'wpn.shortsword', q: 1 }] } } } });
      t.set((s) => { s.units[t.id('T')].av = 2; }).start('A');
      t.dice([6, die], ...(die + 9 - 2 > 10 ? [[8, 5] as [number, number]] : [])).act('attack:0', 'T');
      return [40 - t.u('T').hp, 40 - t.u('A').hp];
    };
    expect(go(3)).toEqual([10, 0]);
    expect(go(4)).toEqual([11, 5]);
  });
  it('mon.mire-titan-mire-3.shocking-bile (14441): no bile for a ranged attack, however hard', () => {
    const t = table({ rows: ['T........A', '..........', '..........'], who: { T: { m: TITAN, hp: 40 }, A: { plain: [9, 9, 0, 0], hp: 40, rec: { items: [{ e: 'wpn.shortbow', q: 1 }] } } } });
    t.start('A').dice([6, 6], [6, 6], [6, 3]).act('attack:0', 'T');
    expect(t.u('T').hp).toBeLessThan(30);
    expect(t.u('A').hp).toBe(40);
  });
});

describe('scn.mire-3: special rules', () => {
  it('scn.mire-3.looting-geodes (14454): an adjacent Hero takes a Geode for 1 AP as a carried objective, and it pays when escaped with', () => {
    const t = scene(S3, { size: 4, lvl: 1 }).clear(true);
    t.put('A1', 'ge1').start('A1');
    const ap = t.u('A1').ap;
    t.act(t.way('ge1'));
    expect([t.obj('ge1').held, ap - t.u('A1').ap]).toEqual([t.id('A1'), 1]);
    t.end().leave('A1');
    expect(t.coins(0)).toBe(18);
  });
  it('scn.mire-3 (14447): Group 1 arrives Resting at the marker when a Hero comes within 6" of it, and not at 7"', () => {
    const t = scene(S3, { size: 4 }).clear(true);
    const g = t.s.groups.find((x) => x.x?.reeds)!, here = () => g && t.s.groups[g.n - 1].units.filter((i) => t.s.units[i].at === 'in').length;
    t.set((s) => { for (const i of s.groups[g.n - 1].units) s.units[i].at = 'reserve'; });
    const at = (inches: number): number => Array.from({ length: 1296 }, (_, q) => q).find((q) => t.gap(q, 'g1') === inches && t.s.map.type[q] === 0 && t.s.units.every((u) => u.at !== 'in' || t.gap(q, u.sq) > 1))!;
    t.put('A1', at(8)).start('A1');
    expect(here()).toBe(0);
    t.put('A1', at(6.5)).run((G) => G.fire('moveStep', { u: t.id('A1') }));
    expect(here()).toBe(0);
    t.put('A1', at(6)).run((G) => G.fire('moveStep', { u: t.id('A1') }));
    expect(here()).toBe(g.units.length);
    expect(t.gap(t.s.units[g.units[0]].sq, 'g1')).toBeLessThanOrEqual(2);
    // R-247: placed Resting within 12" and in sight of a Hero, the Group wakes at once.
    expect(t.s.groups[g.n - 1].awake).toBe(true);
  });
  it('scn.mire-3 (14447): an Interact within 6" of the marker brings Group 1 too', () => {
    const t = scene(S3, { size: 4 }).clear(true);
    const g = t.s.groups.find((x) => x.x?.reeds)!;
    t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; });
    const key = geodes(t).map((o) => o.key).sort((a, b) => t.gap(a, 'g1') - t.gap(b, 'g1'))[0];
    t.use('A1', key);
    expect(t.s.groups[g.n - 1].units.every((i) => t.s.units[i].at === 'in')).toBe(true);
  });
});

describe('scn.mire-3: how it ends', () => {
  it('scn.mire-3 (14412): solo, the Titan dead and half the party out is a victory', () => {
    const t = scene(S3, { size: 4 }).clear().fell('titan', 'A1');
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('scn.mire-3 (14458): solo, lost after Round 8 with the Titan alive, also with Geodes in hand, and lost when all fall', () => {
    expect(scene(S3).clear().until(9).end_).toMatchObject({ grade: 'catastrophe' });
    const t = scene(S3, { size: 1 }).clear();
    t.use('A1', 'ge1').end().leave('A1');
    expect(t.end_).toMatchObject({ grade: 'withdrawal' });
    expect(scene(S3, { size: 2 }).clear().fell('A1').fell('A2').judge().end_).toMatchObject({ grade: 'catastrophe' });
  });
  const comp = (): Scene => scene(S3, { mode: 'pvpve', size: 2, variants: HUNT }).clear();
  it('scn.mire-3 (14460): The Hunt wins with the killing blow', () => {
    const t = comp().fell('titan', 'A1').judge();
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
  });
  it('scn.mire-3 (14461): The Heist wins by escaping with 2 of 3 Geodes, and not with 1', () => {
    const t = comp();
    t.use('B1', 'ge1').end().leave('B1');
    expect(t.end_).toBeNull();
    t.use('B2', 'ge2').end().leave('B2');
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win' });
  });
  it('scn.mire-3 (14456): in competitive play only a Hero with a Geode may leave', () => {
    const t = comp();
    t.put('B1', t.s.map.zones.x[0]).start('B1');
    const w = t.s.map.w, q = t.u('B1').sq;
    expect(t.no('leave', [q % w, (q / w) | 0])).not.toBeNull();
  });
  it('scn.mire-3 (14462): The Heist kills the Titan, so nobody met their objective and Coin Value decides', () => {
    const t = comp();
    t.use('A1', 'ge1').end().leave('A1');
    t.fell('titan', 'B1').judge();
    // A has 1 Geode (18), and B the Titan (24 Coins at APL 1).
    expect([t.end_!.winner, t.end_!.coins]).toEqual([1, [18, 24]]);
  });
  it('scn.mire-3 (14458): a Hunt party that escapes with 2 Geodes ends it, and the higher Coin Value wins', () => {
    const t = comp();
    t.use('A1', 'ge1').end().leave('A1');
    t.use('A2', 'ge2').end().leave('A2');
    expect([t.end_!.winner, t.end_!.coins]).toEqual([0, [36, 0]]);
  });
  it('scn.mire-3 (14464): after Round 8 with equal Coin Value, the most damage to the Titan wins, and none at all is a draw', () => {
    const t = comp().hurt('titan', 'B1', 5).hurt('titan', 'A1', 3);
    expect(t.until(9).end_).toMatchObject({ winner: 1 });
    expect(comp().until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it('scn.mire-3 (14412): the rival is told to kill, to take, and to leave with a Geode', () => {
    const t = comp(), goals = () => t.j.def.goals!(t.j, 1);
    expect(goals().filter((g) => g.k === 'carry')).toHaveLength(3);
    expect(goals().some((g) => g.k === 'kill')).toBe(true);
    t.use('B1', 'ge1');
    expect(goals().some((g) => g.k === 'exit' && g.who === t.id('B1'))).toBe(true);
    expect(t.j.def.judge.progress!(t.j).map((l) => l.label)).toContain('Glimmering Geodes escaped with');
  });
});

/* ------------------------------------------------------------- scenario 4 */

describe('scn.mire-4: the board', () => {
  it('scn.mire-4 (14466): the Heartwood, two Chests, the Guardian, one Awake Group of Sprouts, one waiting, and a Random Group', () => {
    for (const size of [1, 2, 3, 4]) {
      const t = scene(S4, { mode: 'pvpve', size, seed: size });
      const sprouts = t.s.groups.filter((g) => g.name === 'Thornling Sprouts');
      expect(sprouts.map((g) => g.awake)).toEqual([true, false]);
      for (const g of sprouts) expect([1, 2]).toContain(g.units.length);
      expect(sprouts[0].units.every((i) => t.s.units[i].at === 'in')).toBe(true);
      expect(sprouts[1].units.every((i) => t.s.units[i].at === 'reserve')).toBe(true);
      expect(t.s.groups.filter((g) => g.x?.rnd).every((g) => !g.awake)).toBe(true);
      expect(t.s.groups.length).toBeLessThanOrEqual(6);
      expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
      expect(t.gap('treant', 'hw')).toBeLessThanOrEqual(3);
      for (let i = 1; i <= size; i++) { expect(t.gap(`A${i}`, (t.s.scen.zone as string[])[0])).toBe(0); }
    }
  });
  it('scn.mire-4 (14493): the Heartwood has 20 + 10 x APL HP and AV 2 + APL/3', () => {
    const of = (lvl: number) => { const t = scene(S4, { lvl }); return [t.s.units[hw(t)].hpMax, t.s.units[hw(t)].av]; };
    expect([of(1), of(3), of(6)]).toEqual([[30, 2], [50, 3], [80, 4]]);
  });
  it('mon.blighted-treant-guardian (14495): HP, AV, SPD, LVL, CV, and Size follow Party Size and APL', () => {
    const of = (size: number, lvl: number) => { const u = scene(S4, { size, lvl }).u('treant'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(1, 1)).toEqual([15, 3, 4, 5, 24, 3]);
    expect(of(4, 4)).toEqual([90, 4, 4, 6, 72, 3]);
    expect(of(2, 8)).toEqual([65, 5, 4, 8, 136, 3]);
  });
  it('mon.thornling-sprout-mire-4 (14519): HP 1, AV 0, SPD 5", Small, LVL 1, and 0 CV', () => {
    const t = scene(S4), u = t.s.units.find((x) => x.key === SPROUT && x.at === 'in')!;
    expect([u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]).toEqual([1, 0, 5, 1, 0, 0]);
  });
  it('scn.mire-4 (14519): the second Group arrives at the vine marker when a Hero comes within 6" of it', () => {
    const t = scene(S4, { size: 2 }).clear(true);
    const g = t.s.groups.find((x) => x.x?.vines)!;
    t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; });
    const at = (inches: number): number => Array.from({ length: 1296 }, (_, q) => q).find((q) => t.gap(q, 'th2') === inches && t.s.map.type[q] === 0 && t.s.units.every((u) => u.at !== 'in' || t.gap(q, u.sq) > 1))!;
    t.put('A1', at(6.5)).run((G) => G.fire('moveStep', { u: t.id('A1') }));
    expect(g.units.every((i) => t.s.units[i].at === 'reserve')).toBe(true);
    t.put('A1', at(6)).run((G) => G.fire('moveStep', { u: t.id('A1') }));
    expect(t.s.groups[g.n - 1].units.every((i) => t.s.units[i].at === 'in' && t.gap(t.s.units[i].sq, 'th2') <= 3)).toBe(true);
  });
});

describe('the Blighted Treant Guardian', () => {
  const plain = { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 40 };
  const field = (rows: string[], who: Record<string, object>): Table => table({ rows, who: { G: { m: TREANT }, ...who } } as never);
  const rows = (first: string): string[] => [first, '.'.repeat(first.length), '.'.repeat(first.length)];
  const lose = (t: Table): Table => t.set((s) => { s.units[t.id('G')].rules = s.units[t.id('G')].rules.filter((r) => r.r !== `${TREANT}.aura-of-blight`); });
  it('mon.blighted-treant-guardian.corrupting-spores (14505): 1d6 + APL poison to the enemies in the area, no HP regained until the end of the round, and no Slam', () => {
    const t = field(rows('G.....AB.......'), { A: plain, B: plain }).set((s) => { s.apl = 3; });
    t.dice([6, 4, 'Corrupting Spores']).start('G');
    expect([40 - t.u('A').hp, 40 - t.u('B').hp, t.left]).toEqual([7, 7, 0]);
    const heal = (who: string): number => { const was = t.u(who).hp; t.free(); t.run((g) => g.push('prog', { c: ctx({ self: t.id(who), tgt: t.id(who), by: t.id(who), own: t.id(who), ent: 'fx.test' }), ps: [{ p: 'fx.test.heal#do', i: 0 }] })); return t.u(who).hp - was; };
    C.addProg('fx.test.heal#do', 'fx.test.heal', [{ op: 'heal', to: 'self', roll: '2' }]);
    expect([heal('A'), heal('B')]).toEqual([0, 0]);
    t.round();
    expect([heal('A'), heal('B')]).toEqual([2, 2]);
  });
  it('mon.blighted-treant-guardian.corrupting-spores (14505): a Dodge avoids the damage and the bar on healing alike', () => {
    const t = field(rows('G.....AB.......'), { A: plain, B: plain });
    t.say('react.dodge').dice([20, 20], [6, 4]).start('G');
    expect([40 - t.u('A').hp, 40 - t.u('B').hp, t.left]).toEqual([0, 5, 0]);
    expect(t.evs('rule').map((e) => (e as never as { u: number }).u)).toEqual([t.id('B')]);
  });
  it('mon.blighted-treant-guardian.corrupting-spores (14505): with nobody within reach of the area, the step is passed over', () => {
    const t = field(rows('G...................A'), { A: plain });
    t.dice().start('G');
    expect([t.u('A').hp, t.evs('damage').length]).toEqual([40, 0]);
    expect((t.evs('ai')[0] as never as { skip: { id: string }[] }).skip.map((x) => x.id)).toEqual([`${TREANT}.corrupting-spores`]);
  });
  const slams = (t: Table, ...r: [number, number][]): Table => { t.dice([6, 1, 'Corrupting Spores']).start('G').end(); t.round(); t.dice([6, 1, 'Recharge'], ...r).start('G'); return t; };
  it('mon.blighted-treant-guardian.blighted-slam (14508): 1d8 + APL/2 blunt and 1d4 necrotic, and a failed STR Check after damage is Weakened', () => {
    const t = lose(field(rows('G..A...........'), { A: plain }).set((s) => { s.apl = 4; }));
    slams(t, [8, 3], [4, 2], [20, 1], [8, 2], [4, 1], [20, 20]);
    // The spores did 1 + 4 = 5, and the slams 3 + 2 + 2 and 2 + 2 + 1.
    expect([40 - t.u('A').hp, has(t, 'A', 'weakened'), t.left]).toEqual([5 + 7 + 5, true, 0]);
  });
  it('mon.blighted-treant-guardian.multi-attack (14514): two Blighted Slams', () => {
    const t = lose(field(rows('G..A...........'), { A: plain }));
    slams(t, [8, 3], [4, 2], [20, 20], [8, 3], [4, 2], [20, 20]);
    expect([t.evs('damage').length, t.left]).toEqual([3, 0]);
    expect(has(t, 'A', 'weakened')).toBe(false);
  });
  it('mon.blighted-treant-guardian.plant (14512): a Plant is never Poisoned or Bleeding, but may be Prone', () => {
    const t = field(rows('G..A...........'), { A: plain });
    run(t, 'G', (['poisoned', 'bleeding', 'prone'] as const).map((c) => ({ op: 'cond' as const, to: 'self', c })));
    expect(t.u('G').cond.map((c) => c.c)).toEqual(['prone']);
  });
  it('mon.blighted-treant-guardian.vulnerable (14513): fire is doubled after the AV, and other damage is not', () => {
    const t = field(rows('G..A...........'), { A: plain });
    const hit = (type: string): number => { const was = t.u('G').hp; run(t, 'G', [{ op: 'damage', to: 'self', roll: '5', type: type as never }]); return was - t.u('G').hp; };
    // AV 3 + 1/4 = 3 meets physical damage only.
    expect([hit('fire'), hit('holy'), hit('slashing')]).toEqual([10, 5, 2]);
  });
  it('mon.blighted-treant-guardian.aura-of-blight (14515): a living combatant who ends their activation within 2" suffers 1d4 necrotic, and not at 3"', () => {
    const t = field(rows('G...AB.........'), { A: plain, B: plain });
    t.start('A').dice([4, 3]).end();
    expect([40 - t.u('A').hp, t.left]).toEqual([3, 0]);
    t.dice().start('B').end();
    expect(t.u('B').hp).toBe(40);
  });
  it('mon.blighted-treant-guardian.aura-of-blight (14515): the Guardian does not blight itself, and its own Sprouts are living', () => {
    const t = field(rows('G...S..........'), { S: { m: SPROUT, group: 2 } });
    t.dice().start('G').end();
    expect(t.u('G').hp).toBe(t.u('G').hpMax);
    t.dice([4, 1]).set((s) => { s.phase = 'monster'; }).start('S').end();
    expect(t.u('S').at).toBe('dead');
  });
  it('mon.blighted-treant-guardian.target-priority (14503): whoever damaged or syphoned the Heartwood comes before the nearest', () => {
    const go = (hurt: boolean): number => {
      const t = scene(S4, { mode: 'pvpve', size: 1 }).clear(true);
      t.set((s) => { s.units[t.id('treant')].at = 'in'; });
      t.put('treant', 'trt');
      const q = t.u('treant').sq;
      const all = Array.from({ length: 1296 }, (_, i) => i).filter((i) => t.s.map.type[i] === 0);
      t.put('A1', all.find((i) => t.gap(i, q) === 4)!).put('B1', all.find((i) => t.gap(i, 'treant') >= 6 && t.gap(i, 'treant') <= 7)!);
      if (hurt) t.hurt(hw(t) as never, 'B1', 9);
      t.set((s) => { s.phase = 'monster'; }).start('treant');
      return t.u('treant').mon!.primary ?? -1;
    };
    const t = scene(S4, { mode: 'pvpve', size: 1 });
    expect([go(false), go(true)]).toEqual([t.id('A1'), t.id('B1')]);
  });
  it('mon.blighted-treant-guardian.target-priority (14503): a Hero who Interacted with the Heartwood comes first too', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1 }).clear(true);
    const a = `${party(t, 'Cleansers')}1`, b = `${party(t, 'Corruptors')}1`;
    t.set((s) => { s.units[t.id('treant')].at = 'in'; }).put(b, 'hw').set((s) => { s.units[t.id(b)].ap = 3; }).start(b).dice([20, 1]).act(t.way('hw', 'syphon'));
    t.end().free().put('treant', 'trt');
    const all = Array.from({ length: 1296 }, (_, i) => i).filter((i) => t.s.map.type[i] === 0), q = t.u('treant').sq;
    t.put(a, all.find((i) => t.gap(i, q) === 4)!).put(b, all.find((i) => t.gap(i, 'treant') >= 6 && t.gap(i, 'treant') <= 7)!);
    t.set((s) => { s.phase = 'monster'; }).start('treant');
    const ai = t.evs('ai')[0] as never as { prim: number; blocked?: number };
    expect(ai.blocked ?? ai.prim).toBe(t.id(b));
  });
  it('mon.thornling-sprout-mire-4.claw (14519): 1d4 slashing', () => {
    const t = table({ rows: ['SA......'], who: { S: { m: SPROUT }, A: plain } });
    t.dice([4, 3]).start('S');
    expect([40 - t.u('A').hp, t.left]).toEqual([3, 0]);
  });
  it('mon.thornling-sprout-mire-4.plant (14519): a Plant is never Poisoned or Bleeding', () => {
    expect(table({ rows: ['S.'], who: { S: { m: SPROUT } } }).u('S').rules.some((r) => r.r === 'sa.plant')).toBe(true);
  });
  it('mon.thornling-sprout-mire-4.small (14519): it is Small', () => {
    const u = table({ rows: ['S.'], who: { S: { m: SPROUT } } }).u('S');
    expect([u.sz, u.rules.some((r) => r.r === 'sa.small')]).toEqual([0, true]);
  });
});

describe('scn.mire-4: special rules', () => {
  const muck = (t: Scene): number => t.s.zones.find((z) => z.name === 'Corrupted Muck')!.cells.find((q) => t.s.map.type[q] < 2 && t.s.units.every((u) => u.at !== 'in' || t.gap(q, u.sq) > 2))!;
  it('scn.mire-4.corrupted-muck (14529): a Hero who ends an activation in it makes a STR Check, and a failure is Poisoned [d4]', () => {
    const t = scene(S4, { size: 2 }).clear(true);
    t.put('A1', muck(t)).start('A1').dice([20, 1], [20, 1]).end();
    expect([t.u('A1').cond.find((c) => c.c === 'poisoned')?.d, t.left]).toEqual([4, 0]);
    t.put('A2', muck(t)).start('A2').dice([20, 20]).end();
    expect([has(t, 'A2', 'poisoned'), t.left]).toEqual([false, 0]);
  });
  it('scn.mire-4.corrupted-muck (14529): walking into it makes the Check, once while inside, and a Monster makes none', () => {
    const t = scene(S4, { size: 1 }).clear(true);
    const z = t.s.zones.find((x) => x.name === 'Corrupted Muck')!.cells, w = t.s.map.w;
    const pair = z.map((q) => ({ q, from: [q - 1, q + 1, q - w, q + w].find((p) => !z.includes(p) && t.s.map.type[p] === 0) })).find((p) => p.from !== undefined && z.includes(p.q))!;
    t.put('A1', pair.from!).start('A1').dice([20, 1], [20, 1]).move(pair.q % w, (pair.q / w) | 0);
    expect([has(t, 'A1', 'poisoned'), t.left]).toEqual([true, 0]);
    t.put('treant', muck(t)).dice().set((s) => { s.phase = 'monster'; }).run((G) => G.fire('actEnd', { u: t.id('treant') }));
    expect(has(t, 'treant', 'poisoned')).toBe(false);
  });
  it('scn.mire-4 (14491): the Thorny Vines of the Grove deal 1 piercing damage to whoever enters them', () => {
    const t = scene(S4, { size: 1 }).clear(true);
    const z = t.cells('grove'), w = t.s.map.w;
    const pair = z.map((q) => ({ q, from: [q - 1, q + 1, q - w, q + w].find((p) => !z.includes(p) && t.s.map.type[p] === 0 && !t.s.zones.some((x) => x.cells.includes(p))) })).find((p) => p.from !== undefined && !t.cells('hw').includes(p.q) && t.s.units.every((u) => u.at !== 'in' || t.gap(p.q, u.sq) > 2))!;
    t.put('A1', pair.from!).start('A1');
    t.free().move(pair.q % w, (pair.q / w) | 0);
    expect(t.evs('damage').map((e) => (e as never as { raw: number; type: string })).map((e) => [e.raw, e.type])).toEqual([[1, 'piercing']]);
  });
  it('scn.mire-4.destroying-the-heartwood (14531): Vulnerable to fire and holy, Resistant to necrotic and poison', () => {
    const t = scene(S4, { lvl: 6 }).clear(true);
    const hit = (type: string): number => { const was = hwHp(t); t.ops('A1', [{ op: 'damage', to: '$x', roll: '10', type: type as never }], { x: hw(t) }); return was - hwHp(t); };
    // AV 4 meets physical damage only.
    expect([hit('fire'), hit('holy'), hit('necrotic'), hit('poison'), hit('psychic')]).toEqual([20, 20, 5, 5, 10]);
  });
  it('scn.mire-4.destroying-the-heartwood (14531): destroyed, it pays Party A 8 x (2 + 4 x APL), whoever struck', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1, lvl: 3 }).clear(true);
    const a = party(t, 'Cleansers'), b = party(t, 'Corruptors');
    t.hurt(hw(t) as never, `${a}1`, 999).judge();
    expect([t.coins(side(a)), t.coins(side(b)), t.end_!.winner]).toEqual([112, 0, side(a)]);
  });
  const adj = (t: Scene, who: string): Scene => { t.put(who, 'hw').set((s) => { s.units[t.id(who)].ap = 3; }).start(who); return t; };
  it('scn.mire-4.syphoning-the-heartwood (14533): 3 AP and an INT Check: a success gains a Step and heals 1d6 + APL/2, up to the maximum', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1, lvl: 3 }).clear(true);
    const a = party(t, 'Cleansers'), b = party(t, 'Corruptors'), who = `${b}1`;
    t.hurt(hw(t) as never, `${a}1`, 23);
    const hp = hwHp(t);
    expect(hp).toBe(50 - (23));
    adj(t, who).dice([20, 20], [6, 4]).act(t.way('hw', 'syphon'));
    expect([t.u(who).ap, t.j.tally('syphon', side(b)), hwHp(t), t.left]).toEqual([0, 1, hp + 5, 0]);
    t.end();
    adj(t, who).dice([20, 1]).act(t.way('hw', 'syphon'));
    expect([t.j.tally('syphon', side(b)), hwHp(t)]).toEqual([1, hp + 5]);
    t.end().set((s) => { for (const i of s.objs.find((o) => o.key === 'hw')!.body!) s.units[i].hp = 49; });
    adj(t, who).dice([20, 20], [6, 6]).act(t.way('hw', 'syphon'));
    expect(hwHp(t)).toBe(50);
  });
  it('scn.mire-4.syphoning-the-heartwood (14533): the third Step pays 8 x (2 + 4 x APL), gives Dark Favour, and wins', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1, lvl: 1 }).clear(true);
    const b = party(t, 'Corruptors'), who = `${b}1`;
    for (let i = 0; i < 3; i++) { adj(t, who).dice([20, 20], [6, 1]).act(t.way('hw', 'syphon')); if (!t.end_) t.end(); }
    expect([t.coins(side(b)), t.end_!.winner]).toEqual([48, side(b)]);
    expect(t.s.scen.lasting).toEqual([expect.objectContaining({ side: side(b), name: 'Dark Favour', next: { k: 'rule', r: 'fx.scn-mire-2.dark-favour' } })]);
  });
  it('scn.mire-4.syphoning-the-heartwood (14533): only Party B, only with 3 AP', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1 }).clear(true);
    const a = `${party(t, 'Cleansers')}1`, b = `${party(t, 'Corruptors')}1`;
    adj(t, a);
    expect(t.no(t.way('hw', 'syphon'))).not.toBeNull();
    t.end();
    adj(t, b);
    expect(t.no(t.way('hw', 'syphon'))).toBeNull();
    t.set((s) => { s.units[t.id(b)].ap = 2; });
    expect(t.no(t.way('hw', 'syphon'))).not.toBeNull();
  });
  it('scn.mire-4.syphoning-the-heartwood (14533): Dark Favour rerolls a failed Check once for the party, and the new result counts', () => {
    const rules = ['fx.scn-mire-2.dark-favour'];
    const t = table({ rows: ['AB......'], who: { A: { plain: [0, 0, 0, 0], rules }, B: { plain: [0, 0, 0, 0], rules } } });
    const check = (who: string): boolean => { run(t, who, [{ op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 5 }] }]); return t.u(who).thp === 5; };
    t.say('Dark Favour').dice([20, 1], [20, 20]);
    expect([check('A'), t.left]).toEqual([true, 0]);
    // The party has had its one reroll: B's failure stands.
    t.say('Dark Favour').dice([20, 1]);
    expect([check('B'), t.left]).toEqual([false, 0]);
  });
});

describe('scn.mire-4: how it ends', () => {
  it('scn.mire-4 (14487): solo, the Heartwood destroyed and half the party out is a victory', () => {
    const t = scene(S4, { size: 4 }).clear(true);
    t.hurt(hw(t) as never, 'A1', 999);
    expect(t.end_).toBeNull();
    t.leave('A1').leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(t.coins(0)).toBeGreaterThanOrEqual(48);
  });
  it('scn.mire-4 (14539): solo, lost after Round 8 with the Heartwood standing', () => {
    expect(scene(S4).clear().until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.mire-4 (14535): no escape in competitive play', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1 }).clear(true);
    t.put('A1', t.s.map.zones.x[0]).start('A1');
    const w = t.s.map.w, q = t.u('A1').sq;
    expect(t.no('leave', [q % w, (q / w) | 0])).not.toBeNull();
  });
  it('scn.mire-4 (14541): after Round 8 the higher Coin Value wins, then the most damage to the Heartwood, and else it is a draw', () => {
    const make = (): Scene => scene(S4, { mode: 'pvpve', size: 1 }).clear(true);
    const t = make();
    t.hurt(hw(t) as never, 'B1', 9).hurt(hw(t) as never, 'A1', 5);
    expect(t.until(9).end_).toMatchObject({ winner: 1 });
    expect(make().until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it('scn.mire-4 (14470): Cleansers and Corruptors are one of each, and solo plays the Cleansers', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1 });
    expect([t.j.role(0), t.j.role(1)].sort()).toEqual(['Cleansers', 'Corruptors']);
    expect(scene(S4).j.role(0)).toBe('Cleansers');
  });
  it('scn.mire-4 (14472): the rival is told what its role wants', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1 }), goals = (p: 'A' | 'B') => t.j.def.goals!(t.j, side(p));
    expect(goals(party(t, 'Cleansers')).some((g) => g.k === 'kill' && g.u === hw(t))).toBe(true);
    expect(goals(party(t, 'Corruptors')).some((g) => g.k === 'use' && g.obj === t.obj('hw').id)).toBe(true);
  });
});

everySize(S3);
everySize(S4);

describe('scn.mire-3: which Mire Titan counts', () => {
  // 10995 to 11011: at APL 7 to 10 the random Groups may hold Mire Titans of the bestiary.
  it('scn.mire-3 (14391, 10995): a Mire Titan of the random table has a name and a label of its own, and the panel tells them apart', () => {
    let met = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const t = scene(S3, { size: 4, lvl: 8, seed }), l = t.s.units.filter((u) => u.key === 'mon.mire-titan');
      expect(t.s.units.filter((u) => u.name === 'Mire Titan').map((u) => u.key)).toEqual([TITAN]);
      if (!l.length) { expect(task(t.s, 'The Mire Titan is defeated')).not.toMatch(/Wandering/); continue; }
      met++;
      expect(l.map((u) => u.name)).toEqual(l.map((_, i) => `Wandering Mire Titan${i ? ` ${i + 1}` : ''}`));
      expect(t.s.groups.find((g) => g.units.includes(l[0].id))!.name).toMatch(/^2 Wandering Mire Titan, 2 /);
      const marks = labelsOf(t.s.units);
      for (const u of l) expect(marks.get(u.id)!.replace(/\d/g, '')).not.toBe(marks.get(uid(t, TITAN))!.replace(/\d/g, ''));
      expect(task(t.s, 'The Mire Titan is defeated')).toMatch(/A Wandering Mire Titan is another Monster, and does not count\./);
      for (const u of l) t.hurt(u.name, 'A1', 999);
      expect(t.j.def.judge.progress!(t.j)[0]).toMatchObject({ n: 0, of: 1 });
    }
    expect(met).toBeGreaterThan(0);
  });
  it('scn.mire-3 (14391): one that a rule sends later is told apart too', () => {
    const t = scene(S3, { size: 2 }).clear();
    t.ops('', [{ op: 'arrive', units: [{ m: 'mon.mire-titan', n: 1 }], at: '$x', key: 'late' } as unknown as Op], { x: t.id('A1') });
    expect(t.s.units.find((u) => u.key === 'mon.mire-titan')!.name).toBe('Wandering Mire Titan');
  });
});
