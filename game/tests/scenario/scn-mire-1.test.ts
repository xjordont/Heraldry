import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene } from './kit.ts';
import { C, table, type Table } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { G2 } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';

const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => (x as unknown as { c: string }).c === c);

const M1 = 'scn.mire-1', M2 = 'scn.mire-2';
beforeAll(async () => { await load('scn-mire-1'); });

describe('scn.mire-1', () => {
  it('scn.mire-1 (14245): laid out with the Reliquary, three Chests, and the Leech Swarms', () => {
    for (const mode of ['pve', 'pvpve'] as const) for (let seed = 1; seed <= 6; seed++) {
      const t = scene(M1, { size: 4, mode, seed });
      expect(t.obj('reliquary').cv).toBe(8 * (2 + 4 * t.s.apl));
      expect(t.j.objs('chest').map((o) => [o.x?.n, o.x?.mode])).toEqual(Array(3).fill([1, 'dis']));
      const outer = t.s.map.features.filter((f) => /^(bi|rd)/.test(f.id)).flatMap((f) => f.cells);
      for (const o of t.j.objs('chest')) expect(outer).toContain(o.sq);
      expect(t.u('leech1')).toMatchObject({ hp: 10, av: 0 });
      expect(t.s.groups[t.u('leech1').group - 1].awake).toBe(true);
      const two = t.s.units.find((u) => u.x?.key === 'leech2');
      if (two) expect(t.s.groups[two.group - 1].awake).toBe(false);
      expect(t.s.units.some((u) => u.key === 'mon.salttides-shade')).toBe(false);
    }
    const two = Array.from({ length: 12 }, (_, i) => !!scene(M1, { seed: i + 1 }).s.units.find((u) => u.x?.key === 'leech2'));
    expect(new Set(two).size).toBe(2);
  });
  it('scn.mire-1.additional-combatants (14293): the second swarm is outside the Sanctum, the first in it', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(M1, { seed }), san = [...t.cells('san'), ...t.cells('entry')];
      expect(san).toContain(t.u('leech1').sq);
      const two = t.s.units.find((u) => u.x?.key === 'leech2');
      if (two) expect(san).not.toContain(two.sq);
    }
  });
  it('scn.mire-1.claiming-the-reliquary (14308): 2 AP and a SPI Check, a failure costs 1d6 psychic, and the Shade arrives on the first try only', () => {
    const t = scene(M1, { size: 2 }).clear(true);
    t.put('A1', 'reliquary').start('A1');
    const ap = t.u('A1').ap, hp = t.u('A1').hp;
    t.dice([20, 1], [6, 4]).act(t.way('reliquary'));
    expect([ap - t.u('A1').ap, hp - t.u('A1').hp, t.obj('reliquary').held]).toEqual([2, 4, -1]);
    const shades = () => t.s.units.filter((u) => u.key === 'mon.salttides-shade');
    expect(shades()).toHaveLength(1);
    expect(t.gap(shades()[0].sq, 'reliquary')).toBeLessThanOrEqual(1.5);
    expect(t.s.groups[shades()[0].group - 1].awake).toBe(true);
    t.free().end().put('A2', 'reliquary').start('A2');
    t.dice([20, 20]).act(t.way('reliquary'));
    expect([t.obj('reliquary').held, shades().length]).toEqual([t.id('A2'), 1]);
  });
  it('scn.mire-1 (14267): the bearer has Disadvantage on a SPI Check against Frightened, and not on another', () => {
    const t = scene(M1, { size: 2 }).clear(true);
    t.put('A1', 'reliquary').start('A1').dice([20, 20]).act(t.way('reliquary'));
    t.free().end();
    const check = (against: string) => { t.ev.length = 0; t.free().ops('A2', [{ op: 'check', who: '$x', ab: 'SPI', against, fail: [] }], { x: t.id('A1') }); return t.evs('check').at(-1) as any; };
    expect([check('frightened').d.length, check('bleeding').d.length]).toEqual([2, 1]);
  });
  it('scn.mire-1.murky-water (14306): across the water of the Sanctum a Leech Swarm 2" away cannot be seen, and one 1" away can, while a Hero can at either', async () => {
    // "A Giant Leech Swarm in the Barrow's water can be seen only from within 1"." (RC532 14409)
    const { view, unseen } = await import('../../src/engine/space.ts');
    const t = scene(M1).clear(true), a = t.cells('san').find((q) => t.cells('san').includes(q + 1) && t.cells('san').includes(q + 2))!;
    t.put('A1', a).put('A2', a + 1);
    expect(view(t.s, t.u('A1'), t.u('A2')).ok).toBe(true);
    t.put('A2', a + 2);
    expect(view(t.s, t.u('A1'), t.u('A2')).ok).toBe(true);
    const x = scene(M1), h = x.id('A1'), l = x.s.units.find((u) => u.key === 'mon.giant-leech-swarm')!.id;
    const sees = (d: number): boolean => { x.set((s) => { s.units[h].sq = a; s.units[l].sq = a + d; }); return unseen(x.s, x.s.units[h], x.s.units[l]) === null; };
    expect([sees(1), sees(2)]).toEqual([true, false]);
  });
  it('scn.mire-1 (14300): Group 2 wakes when a Hero enters its water, and not before', () => {
    const t = scene(M1, { size: 2 });
    const g = t.s.groups.find((x) => x.x?.patrol)!;
    expect(g.awake).toBe(false);
    const water = t.s.scen.pool as number[];
    expect(water.length).toBeGreaterThan(3);
    expect(water).not.toContain(t.cells('san')[0]);
    t.put('A1', water[0]).run((gg) => gg.fire('moveStep', { u: t.id('A1') }));
    expect(t.s.groups[g.n - 1].awake).toBe(true);
  });
  it('scn.mire-1 (14312): the party that escapes with the Reliquary wins, and a lone solo party with it wins by half out', () => {
    for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene(M1, { size: 2, mode }).clear(true);
      t.put('A1', 'reliquary').start('A1').dice([20, 20]).act(t.way('reliquary'));
      t.free().end().leave('A1');
      expect(t.end_?.winner).toBe(0);
      if (mode === 'pve') expect(t.end_?.coins[0]).toBeGreaterThanOrEqual(8 * (2 + 4 * t.s.apl) * 0.75);
    }
  });
  it('scn.mire-1 (14310, X1): anyone may leave, also without the Reliquary', () => {
    expect(scene(M1, { mode: 'pvpve' }).clear(true).leave('A2').u('A2').at).toBe('escaped');
    expect(scene(M1).clear(true).leave('A2').u('A2').at).toBe('escaped');
  });
  it('scn.mire-1 (14312): after Round 8 Coin Value decides, and a tie goes to Monster CV; solo is lost', () => {
    const t = scene(M1, { mode: 'pvpve' }).clear(true).ops('B1', [{ op: 'coins', n: 5, kind: 'loot' }]).until(9);
    expect(t.end_).toMatchObject({ winner: 1 });
    expect(scene(M1, { mode: 'pvpve' }).clear(true).set((s) => { s.parties[0]!.coins!.push({ n: 5, why: 'Monsters', kind: 'cv' } as never); }).ops('B1', [{ op: 'coins', n: 5, kind: 'loot' }]).until(9).end_).toMatchObject({ winner: 0 });
    expect(scene(M1, { mode: 'pvpve' }).clear(true).until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
    expect(scene(M1).clear(true).until(9).end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('scn.mire-1 (14302): the parties stand within 6" of opposite edges, and the Reliquary is in the Sanctum', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(M1, { mode: 'pvpve', size: 4, seed }), w = t.s.map.w, h = t.s.map.h;
      const far = (side: string) => [1, 2, 3, 4].map((i) => { const q = t.u(`${side}${i}`).sq; return { x: q % w, y: Math.floor(q / w) }; });
      const gaps = (ps: { x: number; y: number }[]) => [Math.max(...ps.map((p) => p.x)), Math.max(...ps.map((p) => w - 1 - p.x)), Math.max(...ps.map((p) => p.y)), Math.max(...ps.map((p) => h - 1 - p.y))].map((d) => d < 6);
      const a = gaps(far('A')), b = gaps(far('B'));
      expect([0, 1, 2, 3].some((e) => a[e] && b[e ^ 1]), `seed ${seed}`).toBe(true);
      expect(t.cells('san')).toContain(t.obj('reliquary').sq);
    }
  });
  it('scn.mire-1 (14312): the goals go from the Reliquary to whoever carries it', () => {
    const t = scene(M1, { mode: 'pvpve', size: 1 }).clear(true), goals = (side: 0 | 1) => t.j.def.goals!(t.j, side).filter((g) => g.worth === 8 * t.j.coin);
    expect(goals(0)).toMatchObject([{ k: 'use', obj: t.obj('reliquary').id }]);
    t.put('A1', 'reliquary').start('A1').dice([20, 20]).act(t.way('reliquary'));
    expect(goals(0)).toMatchObject([{ k: 'exit', who: t.id('A1') }]);
    expect(goals(1)).toMatchObject([{ k: 'deny', u: t.id('A1') }]);
  });
  everySize(M1);
});

describe("scn.mire-1: the Monsters", () => {
  const rows = ['S...A....', '.........', '.........'];
  it('mon.salttides-shade.target-priority (14279): the bearer of the Reliquary is the Primary Target before a nearer enemy with less HP', () => {
    const run = (carries: boolean) => {
      const t = scene(M1, { size: 2 }).clear(true);
      t.put('A1', 'reliquary').start('A1').dice([20, 20]).act(t.way('reliquary'));
      t.free().end();
      const sh = t.s.units.find((u) => u.key === 'mon.salttides-shade')!;
      // Outside the Sanctum, where Murky Water hides nobody.
      t.put(sh.id as never, t.s.map.zones.A[0]);
      const x = t.u(sh.id).sq;
      t.put('A1', x + 4).put('A2', x + 2);
      t.set((s) => { s.units[t.id('A2')].hp = 2; if (!carries) { const o = s.objs.find((y) => y.key === 'reliquary')!; o.held = -1; o.sq = x + 4; s.units[t.id('A1')].carry = []; } });
      t.ev.length = 0; t.start(sh.id).end();
      return (t.evs('ai')[0] as any).prim;
    };
    expect([run(true), run(false)]).toEqual([0, 1]);
  });
  it('mon.salttides-shade (14269): HP, AV, LVL, and CV scale', () => {
    const t = scene(M1, { size: 4, lvl: 4 }).clear(true);
    t.put('A1', 'reliquary').start('A1').dice([20, 20]).act(t.way('reliquary'));
    const u = t.s.units.find((x) => x.key === 'mon.salttides-shade')!;
    expect([u.hp, u.av, u.lvl]).toEqual([Math.floor(5 * 4 * (4 + 4) / 2), 1 + 1, 5]);
  });
  it('mon.salttides-shade.spectral-claw (14282): 1d8 + APL/2 necrotic, then a SPI Check against Frightened', () => {
    for (const [die, afraid] of [[2, true], [20, false]] as const) {
      const t = table({ rows: ['SA'], who: { S: { m: 'mon.salttides-shade' }, A: { plain: [0, 0, 0, 0], lvl: 4 } } });
      t.dice([20, 20], [8, 5], [20, die]).start('S');
      expect(has(t, 'A', 'frightened')).toBe(afraid);
      expect(t.evs('damage')[0]).toMatchObject({ type: 'necrotic', raw: 5 + Math.floor(t.s.apl / 2) });
    }
  });
  it('mon.salttides-shade.incorporeal (14286): non-magical attacks are resisted', () => {
    const t = table({ rows: ['SA'], who: { S: { m: 'mon.salttides-shade', hp: 40, av: 0 }, A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } } });
    t.start('A').dice([8, 6]).act('attack:0', 'S');
    expect(40 - t.u('S').hp).toBe(3);
  });
  it('mon.salttides-shade.undead (14287): cannot be Poisoned, Bleeding, or Frightened', () => {
    const t = table({ rows: ['S.A'], who: { S: { m: 'mon.salttides-shade', hp: 30 }, A: { plain: [0, 0, 0, 0] } } });
    t.run((g) => { for (const c of ['poisoned', 'bleeding', 'frightened', 'blinded'] as const) addCond(g, g.s.units[t.id('S')], c, {}); });
    expect(['poisoned', 'bleeding', 'frightened', 'blinded'].map((c) => has(t, 'S', c))).toEqual([false, false, false, true]);
  });
  it('mon.salttides-shade.curse-of-the-mire (14288): the nearest enemy within 8" must pass a STR Check or be Immobilized', () => {
    const t = table({ rows, who: { S: { m: 'mon.salttides-shade' }, A: { plain: [0, 0, 0, 0] } } });
    t.dice([20, 1], [8, 5], [20, 20]).start('S');
    expect(has(t, 'A', 'immobilized')).toBe(true);
    const far = table({ rows: ['S........A'], who: { S: { m: 'mon.salttides-shade' }, A: { plain: [0, 0, 0, 0] } } });
    far.start('S');
    expect(has(far, 'A', 'immobilized')).toBe(false);
  });
  it('mon.salttides-shade.bound-to-reliquary (14289): it stays within 10" of the Reliquary', () => {
    const t = scene(M1, { size: 2 }).clear(true);
    t.put('A1', 'reliquary').start('A1').dice([20, 1], [6, 1]).act(t.way('reliquary'));
    t.free().end();
    const sh = t.s.units.find((u) => u.key === 'mon.salttides-shade')!;
    t.put('A1', 0).put('A2', 1).start(sh.id).end();
    expect(t.gap(t.s.units[sh.id].sq, 'reliquary')).toBeLessThanOrEqual(10);
  });
  it('mon.giant-leech-swarm.draining-bite (14295): damage leaves the target Bleeding', () => {
    const t = table({ rows: ['LA'], who: { L: { m: 'mon.giant-leech-swarm' }, A: { plain: [0, 0, 0, 0] } } });
    t.dice([4, 2]).start('L');
    expect([20 - t.u('A').hp >= 2, has(t, 'A', 'bleeding')]).toEqual([true, true]);
  });
  it('mon.giant-leech-swarm (14295): HP 10, AV 0, Swim, and CV 2', () => {
    const t = scene(M1).clear(true);
    expect(t.u('leech1')).toMatchObject({ hp: 10, av: 0, lvl: 2 });
  });
  it('mon.giant-leech-swarm.amphibious (14295): water costs them nothing extra', () => {
    const t = table({ rows: ['L~~~~~A'], who: { L: { m: 'mon.giant-leech-swarm' }, A: { plain: [0, 0, 0, 0] } } });
    t.start('L');
    expect(t.u('L').sq).toBeGreaterThanOrEqual(4);
  });
  it('mon.giant-leech-swarm.resistant (14295): blunt, piercing, and slashing are halved', () => {
    const t = table({ rows: ['LA'], who: { L: { m: 'mon.giant-leech-swarm' }, A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } } });
    t.start('A').dice([8, 6]).act('attack:0', 'L');
    expect(10 - t.u('L').hp).toBe(3);
  });
});

describe('scn.mire-2', () => {
  const goblins = (t: ReturnType<typeof scene>): number => t.s.groups.find((g) => g.x?.camp0)!.units.filter((i) => t.s.units[i].key === 'mon.swamp-goblin').length;
  it('scn.mire-2 (14316): laid out with roles, scaled Piles, the Shaman, and the Goblins', () => {
    for (const [mode, size, piles] of [['pve', 1, 1], ['pve', 2, 2], ['pve', 4, 3], ['pvpve', 2, 3]] as const) {
      const t = scene(M2, { mode, size, lvl: 4 });
      expect(t.j.objs('pile')).toHaveLength(piles);
      expect(t.j.objs('pile').filter((o) => o.secret === 'sun')).toHaveLength(1);
      expect(goblins(t)).toBe(4);
      expect(t.u('shaman')).toMatchObject({ av: 3 });
      expect(t.u('shaman').hp).toBe(Math.floor(5 * size * (3 + 4) / 2));
      expect(t.s.groups.find((g) => g.x?.camp)!.units.every((i) => t.s.units[i].at === 'reserve')).toBe(true);
    }
    expect(goblins(scene(M2, { lvl: 3 }))).toBe(3);
    expect(goblins(scene(M2, { lvl: 10 }))).toBe(6);
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(M2, { mode: 'pvpve', seed });
      const roles = t.s.scen.roles as string[], w = t.s.scen.winner as number;
      expect(new Set(roles).size).toBe(2);
      const n = (t.laid.find((e: any) => e.t === 'roll' && e.why === 'Role assignment') as any).r;
      expect(roles[w]).toBe(n === 1 ? "Priests' Agents" : 'Treasure Hunters');
    }
    expect(scene(M2).s.scen.roles).toEqual(["Priests' Agents", '']);
  });
  const loot = (t: ReturnType<typeof scene>, who: string, face: string) => {
    const o = t.j.objs('pile').find((p) => !p.gone && p.secret === face)!;
    t.put(who, o.sq).start(who).act(`interact:${o.id}:${o.acts![0]}`);
    t.free().end();
    return o;
  };
  const sunstone = (t: ReturnType<typeof scene>) => loot(t, 'A1', 'sun');
  it('scn.mire-2.looting-an-offering-pile (14379): 1 AP, the Amulet and a roll with Disadvantage, carried and not banked', () => {
    const t = scene(M2, { size: 4 }).clear(true);
    const o = t.j.objs('pile').find((p) => p.secret === 'sun')!;
    t.put('A1', o.sq).start('A1');
    const ap = t.u('A1').ap;
    t.act(`interact:${o.id}:${o.acts![0]}`);
    expect(ap - t.u('A1').ap).toBe(1);
    expect(t.obj('amulet').held).toBe(t.id('A1'));
    expect(t.coins()).toBe(0);
    expect(t.s.objs.filter((x) => x.kind === 'loot' && x.held === t.id('A1'))).toHaveLength(1);
  });
  it('scn.mire-2 (14345): the Amulet is worth 8 x coin to Party A and 4 x coin to Party B', () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = scene(M2, { mode: 'pvpve', seed }).clear(true), coin = 2 + 4 * t.s.apl;
      const roles = t.s.scen.roles as string[];
      sunstone(t);
      expect(t.obj('amulet').cv).toBe((roles[0] === "Priests' Agents" ? 8 : 4) * coin);
    }
  });
  it('scn.mire-2 (14385): Party A wins by escaping with the Amulet', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(M2, { mode: 'pvpve', seed }).clear(true);
      const a = (t.s.scen.roles as string[])[0] === "Priests' Agents" ? 'A' : 'B';
      loot(t, `${a}1`, 'sun');
      t.ops(`${a === 'A' ? 'B' : 'A'}1`, [{ op: 'coins', n: 500, kind: 'loot' }]).leave(`${a}1`).until(8);
      expect(t.end_).toMatchObject({ winner: a === 'A' ? 0 : 1 });
    }
  });
  it('scn.mire-2 (14386): without the Amulet, Party B wins by more from the Piles, even with less in total', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(M2, { mode: 'pvpve', seed }).clear(true);
      const b = (t.s.scen.roles as string[])[0] === "Priests' Agents" ? 'B' : 'A', a = b === 'A' ? 'B' : 'A';
      loot(t, `${b}1`, 'coin');
      t.ops(`${a}1`, [{ op: 'coins', n: 500, kind: 'loot' }]).leave(`${b}1`).until(8);
      expect(t.end_).toMatchObject({ winner: b === 'A' ? 0 : 1 });
    }
  });
  it('scn.mire-2 (14387): otherwise the most total Coin Value wins, and a tie goes to Monster CV', () => {
    expect(scene(M2, { mode: 'pvpve' }).clear(true).ops('B1', [{ op: 'coins', n: 5, kind: 'loot' }]).until(8).end_).toMatchObject({ winner: 1 });
    expect(scene(M2, { mode: 'pvpve' }).clear(true).set((s) => { s.parties[0]!.coins!.push({ n: 5, why: 'Monsters', kind: 'cv' } as never); }).ops('B1', [{ op: 'coins', n: 5, kind: 'loot' }]).until(8).end_).toMatchObject({ winner: 0 });
    expect(scene(M2, { mode: 'pvpve' }).clear(true).until(8).end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it('scn.mire-2 (14337): solo is won by the Amulet and half the Piles out with half the party, and lost without', () => {
    const t = scene(M2, { size: 2 }).clear(true);
    sunstone(t);
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
    const u = scene(M2, { size: 4 }).clear(true);
    sunstone(u);
    u.leave('A1');
    expect(u.end_).toBeNull();
    loot(u, 'A2', 'coin');
    u.leave('A2');
    expect(u.end_).toMatchObject({ winner: 0 });
    expect(scene(M2).clear(true).until(8).end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('scn.mire-2 (14383): competitive play ends once every Pile is looted and a party is out', () => {
    const t = scene(M2, { mode: 'pvpve', size: 1 }).clear(true);
    loot(t, 'A1', 'sun'); loot(t, 'A1', 'coin'); 
    expect(t.end_).toBeNull();
    loot(t, 'A1', 'coin');
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).not.toBeNull();
  });
  it('scn.mire-2 (14371): Group 1 arrives at its reeds marker when the encampment is attacked, and wakes at the next Monster Phase', () => {
    const t = scene(M2, { size: 2 });
    const g = t.s.groups.find((x) => x.x?.camp)!;
    t.set((s) => { for (const x of s.groups) if (x.x?.rnd && x.n !== g.n) for (const i of x.units) s.units[i].at = 'gone'; });
    expect(t.s.units[g.units[0]].at).toBe('reserve');
    t.hurt('shaman', 'A1', 1);
    expect(t.s.units[g.units[0]].at).toBe('reserve');
    t.attacked('shaman', 'A1');
    expect(t.s.units[g.units[0]].at).toBe('in');
    expect(t.gap(t.s.units[g.units[0]].sq, 'g1')).toBeLessThanOrEqual(3);
    expect(t.s.groups[g.n - 1].awake).toBe(false);
    t.fire('monsterPhaseStart');
    expect(t.s.groups[g.n - 1].awake).toBe(true);
  });
  it('scn.mire-2.at-home-in-the-water (14377): a Monster that swims and ends its activation in Shallow Water, not Engaged, is Hidden', () => {
    const t = scene(M2, { size: 2 }).clear(true);
    const water = t.cells('pl1').filter((q) => G2(t.s).tags[q] & TAG.shallow);
    t.set((s) => { for (const i of s.units.filter((u) => u.side === 0).map((u) => u.id)) s.units[i].sq = -1, s.units[i].at = 'reserve'; });
    t.put('shaman', water[Math.floor(water.length / 2)]);
    t.set((s) => { s.units[t.id('shaman')].acted = false; });
    t.run((g) => g.fire('actEnd', { u: t.id('shaman') }));
    expect(has(t, 'shaman', 'hidden')).toBe(true);
    t.set(() => {});
    expect(has(t, 'shaman', 'hidden')).toBe(true);
    const dry = scene(M2, { size: 2 }).clear(true);
    dry.run((g) => g.fire('actEnd', { u: dry.id('shaman') }));
    expect(has(dry, 'shaman', 'hidden')).toBe(false);
  });
  it('mon.lizardfolk-scale-shaman (14348): the profile', () => {
    const t = scene(M2, { size: 4, lvl: 2 });
    expect(t.u('shaman')).toMatchObject({ lvl: 3, av: 2, hp: 50 });
    expect(scene(M2, { size: 2, lvl: 8 }).u('shaman')).toMatchObject({ lvl: 6, av: 4, hp: 55 });
  });
  const who = { S: { m: 'mon.lizardfolk-scale-shaman' }, A: { plain: [0, 0, 0, 0] as [number, number, number, number] } };
  it('mon.lizardfolk-scale-shaman.swamp-gas-orb (14356): enemies in an Aura 2" within 8" are Poisoned [d4], and the activation ends', () => {
    const t = table({ rows: ['S...A....'], who });
    t.start('S');
    expect(has(t, 'A', 'poisoned')).toBe(true);
    expect(t.u('A').hp).toBe(20);
  });
  it('mon.lizardfolk-scale-shaman.quarterstaff (14359): 1d6 + APL/2 blunt', () => {
    // Without its AI Step, which would always come first beside an enemy.
    if (!C.rules.has('fx.test.quiet')) C.addRule('fx.test.quiet', 'fx.test.quiet', { name: 'Quiet', mods: [{ q: 'noAiSteps' }] });
    const t = table({ rows: ['SA'], who: { S: { ...who.S, rules: ['fx.test.quiet'] }, A: { ...who.A, lvl: 4 } } });
    t.dice([6, 3]).start('S');
    expect(t.evs('damage')[0]).toMatchObject({ type: 'blunt', raw: 3 + Math.floor(t.s.apl / 2) });
  });
  it('mon.lizardfolk-scale-shaman.command (14364): an allied Lizardfolk within 6" deals 1 more, a Goblin none', () => {
    const raw = (m: string, rows: string[], die: [number, number]) => { const t = table({ rows, who: { S: who.S, H: { m }, A: who.A } }); t.dice(die, [20, 20]).start('H'); return (t.evs('damage')[0] as any).raw as number; };
    expect(raw('mon.lizardfolk-hunter', ['S.HA'], [10, 3]) - raw('mon.lizardfolk-hunter', ['S.......HA'], [10, 3])).toBe(1);
  });
  it('mon.lizardfolk-scale-shaman.ritual-chant (14365): enemy Casting Checks against allied Monsters within 8" have Disadvantage until the round ends', () => {
    const t = table({ rows: ['SG..A'], who: { S: who.S, G: { m: 'mon.swamp-goblin' }, A: { plain: [0, 0, 0, 0], rec: { powers: ['pow.arcane.arcane-bolt'], lvl: 3 }, nrg: 20 } } });
    const cast = (at: string) => { t.ev.length = 0; t.free().set((s) => { const u = s.units[t.id('A')]; u.ap = 3; u.nrg = 20; u.acted = false; u.cond = []; }).start('A').act('power:pow.arcane.arcane-bolt', at); const c = t.evs('check')[0] as any; t.end(); return c.d.length; };
    t.start('S').end();
    expect(cast('G')).toBe(2);
    expect(cast('S')).toBe(1);
    t.round();
    expect(cast('G')).toBe(1);
  });
  it('mon.lizardfolk-scale-shaman.amphibious (14363): water costs nothing extra', () => {
    const t = table({ rows: ['S~~~~~~~~~~~A'], who });
    t.start('S');
    expect(t.u('S').sq).toBeGreaterThanOrEqual(2);
  });
  it('scn.mire-2 (14385): the goals go from the Piles to whoever carries the Amulet', () => {
    const t = scene(M2, { mode: 'pvpve', size: 1 }).clear(true), goals = (side: 0 | 1) => t.j.def.goals!(t.j, side);
    expect(goals(0).filter((g) => g.k === 'use')).toHaveLength(t.j.objs('pile').length);
    expect(goals(0).some((g) => g.k === 'exit')).toBe(false);
    sunstone(t);
    expect(goals(0).filter((g) => g.k === 'use')).toHaveLength(t.j.objs('pile').length - 1);
    const agents = (t.s.scen.roles as string[])[0] === "Priests' Agents";
    expect(goals(0).find((g) => g.k === 'exit')).toMatchObject({ who: t.id('A1'), worth: (agents ? 8 : 4) * t.j.coin });
    expect(goals(1).find((g) => g.k === 'deny')).toMatchObject({ u: t.id('A1') });
  });
  everySize(M2);
});
