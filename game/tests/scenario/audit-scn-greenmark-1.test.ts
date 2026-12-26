// The audit of batch scn-greenmark-1. Every expected number was worked out from the manuscript lines that the names give, before the first run.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { C, legal, table, type Table, type Unit } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { Obj } from '../../src/engine/types.ts';

const S1 = 'scn.greenmark-1', S2 = 'scn.greenmark-2', BOAR = 'mon.great-forest-boar', WARDEN = 'mon.antlered-warden', FX = 'fx.scn-greenmark-1';
beforeAll(async () => {
  await load('scn-greenmark-1');
  // Something that could still bring a fallen Hero back, and never does.
  C.addRule('fx.audit.hope', 'fx.audit.hope', { name: 'Hope', on: [{ at: 'roundStart', do: [{ op: 'heal', to: 'heroes()', roll: '1', if: 'round > 90' }] }] });
});
const plain = { plain: [0, 0, 0, 0] as [number, number, number, number] };
const has = (u: Unit, c: string): boolean => u.cond.some((x) => x.c === c);
const steps = (t: Table, who: string): number => t.evs('step').filter((e) => e.u === t.id(who)).length;
const field = (rows: string[], who: Record<string, unknown>, x: object = {}): Table => table({ rows, who, ...x } as never);
const down = (t: Scene, ...who: string[]): Scene => { t.set((s) => { s.global.push({ r: 'fx.audit.hope', id: s.nextId++, own: -1 }); for (const w of who) { s.units[t.id(w)].hp = 0; s.units[t.id(w)].luck = 0; } }); return t; };

describe('scn.greenmark-1: the audit', () => {
  it('scn.greenmark-1 (12041, 12043, 12069, 12070): terrain, Chests, and random Groups stand where the text says', () => {
    for (let seed = 1; seed <= 12; seed++) for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene(S1, { mode, size: 2, seed }), f = t.s.map.features, why = `seed ${seed}, ${mode}`;
      expect([t.s.map.w, t.s.map.h], why).toEqual([36, 36]);
      const n = (kind: string): number => f.filter((x) => x.sem?.includes(kind)).length;
      expect(n('tree'), why).toBeGreaterThanOrEqual(5); expect(n('tree'), why).toBeLessThanOrEqual(7);
      expect(n('thicket'), why).toBeGreaterThanOrEqual(3); expect(n('thicket'), why).toBeLessThanOrEqual(4);
      expect(t.cells('wallow'), why).toHaveLength(4);
      for (const c of ['c1', 'c2', 'c3']) expect(t.gap(c, 'trail'), why).toBeLessThanOrEqual(1.5);
      const [g1, g2] = t.s.groups.filter((g) => g.x?.rnd);
      // A Group is placed at its point, and its Monsters stand together there.
      expect(t.gap(t.s.map.marks.g1[0], 'trail'), why).toBeLessThanOrEqual(4);
      expect(t.gap(t.s.map.marks.g1[0], 'wallow'), why).toBeGreaterThanOrEqual(10);
      expect(t.cells('thicket'), why).toContain(t.s.map.marks.g2[0]);
      for (const z of ['A', 'B']) expect(t.gap(t.s.map.marks.g2[0], z), why).toBeGreaterThanOrEqual(8);
      expect([g1.awake, g2.awake], why).toEqual([false, false]);
    }
  });
  it('mon.great-forest-boar.target-priority (12053): the last of two attackers, and nobody who has fallen', () => {
    const go = (last: string, ko = false): number => { const t = field(['G...A......', '...........', '...........', '.........B.'], { G: { m: BOAR }, A: plain, B: plain }); t.set((s) => { s.units[t.id('G')].mon!.lastHit = t.id(last); if (ko) s.units[t.id(last)].at = 'gone'; }); t.start('G'); const p = t.u('G').mon!.primary ?? -1; return p === t.id('A') ? 1 : p === t.id('B') ? 2 : 0; };
    expect(go('B')).toBe(2);
    expect(go('A')).toBe(1);
    expect(go('B', true)).toBe(1);
  });
  it('mon.great-forest-boar.ferocious-charge (12060): exactly 4" is a charge, and a second activation without a run is none', () => {
    const t = field(['G.....A.'], { G: { m: BOAR }, A: plain });
    t.dice([10, 4, 'Gore'], [6, 2]).start('G').end();
    expect([t.u('A').hp, steps(t, 'G'), t.left]).toEqual([20 - 5 - 2, 4, 0]);
    t.round();
    t.dice([10, 4, 'Gore']).start('G');
    expect([t.u('A').hp, t.left]).toEqual([13 - 5, 0]);
  });
  it('mon.great-forest-boar.gore (12056): 1d10 + APL, and AV counts', () => {
    const t = field(['G.A'], { G: { m: BOAR }, A: { ...plain, av: 2 } });
    t.dice([10, 7, 'Gore']).start('G');
    expect(20 - t.u('A').hp).toBe(7 + 1 - 2);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
  });
  it('mon.great-forest-boar.trample (12061): two enemies on the way suffer and fall, and no second movement follows', () => {
    // After 7" the Primary Target is still 2" away: the Boar stops there, and makes no normal movement (7790).
    const t = field(['G..B..C....A'], { G: { m: BOAR }, A: plain, B: plain, C: plain });
    t.set((s) => { s.units[t.id('G')].mon!.lastHit = t.id('A'); });
    t.start('G');
    expect(steps(t, 'G')).toBe(7);
    for (const w of ['B', 'C']) { expect(t.u(w).hp, w).toBeLessThan(20); expect(has(t.u(w), 'prone'), w).toBe(true); }
    expect([t.u('A').hp, has(t.u('A'), 'prone')]).toEqual([20, false]);
  });
  it('mon.great-forest-boar.trample (12061): whoever takes no damage does not fall Prone', () => {
    const t = field(['G..B.......A'], { G: { m: BOAR }, A: plain, B: { ...plain, av: 30 } });
    t.set((s) => { s.units[t.id('G')].mon!.lastHit = t.id('A'); });
    t.start('G');
    expect([t.u('B').hp, has(t.u('B'), 'prone'), steps(t, 'G')]).toEqual([20, false, 7]);
  });
  it('mon.great-forest-boar.enraged-bellow (12062): Advantage is for the base die alone, and not for the die of the Charge', () => {
    const t = field(['', '', 'G.......A...........'], { G: { m: BOAR }, A: plain });
    t.set((s) => { s.units[t.id('G')].rules.push({ r: `${FX}.fury`, id: s.nextId++, own: -1 }); });
    // 3 is East (10.1), toward A. 6" of run, then 1d10 twice and 1d6 once: 8 + 1 + 2.
    t.dice([8, 3], [10, 3, 'Gore'], [10, 8, 'Gore'], [6, 2]).start('G');
    expect([20 - t.u('A').hp, t.left]).toEqual([11, 0]);
  });
  it('mon.great-forest-boar.enraged-bellow (12062): a loss of HP counts too, and an Engaged Boar bellows without a Trample', () => {
    const t = field(['G.A'], { G: { m: BOAR }, A: { ...plain, hp: 60 } });
    C.addProg('fx.audit.lose#do', 'fx.audit.lose', [{ op: 'lose', to: '$x', roll: '40' }]);
    t.run((g) => g.push('prog', { c: ctx({ self: t.id('A'), tgt: t.id('A'), by: t.id('A'), own: t.id('A'), ent: 'fx.audit.lose', names: { x: t.id('G') } }), ps: [{ p: 'fx.audit.lose#do', i: 0 }] }));
    expect(t.u('G').hp).toBe(10);
    const hp = t.u('A').hp;
    t.dice([10, 3, 'Gore'], [10, 8, 'Gore']).start('G');
    expect([hp - t.u('A').hp, steps(t, 'G'), t.left]).toEqual([9, 0, 0]);
  });
  it('mon.great-forest-boar.thick-hide (12063): thrown is ranged too, and a Power is no weapon attack', () => {
    const t = field(['G.....A'], { G: { m: BOAR }, A: { ...plain, rec: { items: [{ e: 'wpn.javelin', q: 1, slot: 'main' }] } } });
    t.start('A').dice([6, 3]).act('attack:0:thrown', 'G');
    // 3, less 1 AV, less 2 is nothing. Never a gain.
    expect(t.u('G').hp).toBe(50);
    const p = field(['G.....A'], { G: { m: BOAR }, A: { plain: [0, 0, 0, 3], rec: { powers: ['pow.divine.sacred-flame'] } } });
    p.set((s) => { const u = s.units[p.id('A')]; if (u.x) delete u.x.martial; u.nrgMax = 9; u.nrg = 9; });
    p.start('A').dice([20, 15], [10, 4]).act('power:pow.divine.sacred-flame', 'G');
    // 1d10 + SPI holy: AV is for physical damage, and Thick Hide for weapons.
    expect(50 - p.u('G').hp).toBe(7);
  });
  it('scn.greenmark-1.claiming-the-pelt (12076): no other Monster leaves a Pelt, and only one Pelt lies there', () => {
    const t = scene(S1, { size: 3 }), rnd = t.s.units.filter((u) => u.kind === 'monster' && u.key !== BOAR);
    (t as unknown as { names: Record<string, number> }).names.M = rnd[0].id;
    t.fell('M', 'A1');
    expect(t.s.objs.filter((o) => o.key === 'pelt')).toHaveLength(0);
    t.clear().fell('boar', 'A1');
    expect(t.s.objs.filter((o) => o.key === 'pelt')).toHaveLength(1);
  });
  it('scn.greenmark-1 (12080, 12083): a carrier who has not left by the end of Round 8 has no Pelt, and the damage decides', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear().hurt('boar', 'B1', 10).fell('boar', 'A1');
    t.use('B2', 'pelt').end();
    t.until(9);
    // 25 HP at Party Size 2 and APL 1: 10 for B, 15 for A.
    expect(t.end_).toMatchObject({ winner: 0, coins: [18, 0] });
  });
  it('scn.greenmark-1 (1570, 12083): a loss of HP is no damage, so it counts for nobody', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear().hurt('boar', 'A1', 3);
    t.ops('B1', [{ op: 'lose', to: '$x', roll: '10' }], { x: t.id('boar') });
    expect(t.u('boar').hp).toBe(25 - 13);
    expect(t.until(9).end_).toMatchObject({ winner: 0, coins: [18, 0] });
  });
  it('mon.great-forest-boar.target-priority (1570, 12053): who took HP from the Boar without damage does not draw it, before the damage or after', () => {
    const go = (...how: [string, string][]): number => {
      const t = scene(S1, { mode: 'pvpve', size: 1 }).clear(), b = t.id('boar'), w = t.s.map.w, open = { ...t.s.map, type: new Uint8Array(w * w), tags: new Uint16Array(w * w) };
      // B1 stands nearer, 5" from the Boar, and A1 8" away.
      t.set((s) => { s.map = open; s.units[b].sq = 10 * w + 10; s.units[t.id('A1')].sq = 10 * w + 19; s.units[t.id('B1')].sq = 16 * w + 10; });
      for (const [who, op] of how) t.ops(who, [op === 'lose' ? { op: 'lose', to: '$x', roll: '1' } : { op: 'damage', to: '$x', roll: '1', type: 'psychic' }], { x: b });
      t.start('boar');
      return t.u('boar').mon!.primary === t.id('A1') ? 1 : 2;
    };
    expect(go()).toBe(2);
    expect(go(['A1', 'lose'])).toBe(2);
    expect(go(['A1', 'damage'])).toBe(1);
    expect(go(['A1', 'damage'], ['B1', 'lose'])).toBe(1);
    expect(go(['A1', 'damage'], ['B1', 'damage'])).toBe(2);
  });
  it('scn.greenmark-1 (12080): Round 8 is the last also while every Hero is Knocked Out and might yet rise', () => {
    const t = down(scene(S1).clear(true).until(8), 'A1', 'A2');
    expect(t.end_).toBeNull();
    expect(t.round().end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    const c = down(scene(S1, { mode: 'pvpve', size: 1 }).clear(true).until(8), 'A1', 'B1');
    expect(c.round().end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
});

describe('scn.greenmark-2: the audit', () => {
  const tryIt = (t: Scene, who: string, key: string, d20: number): Scene => { t.put(who, key).set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; }); t.start(who).say('Heal').dice([20, d20], [6, 1]).act(t.way(key)); t.free(); if (t.s.ask?.point === 'act') t.end(); return t; };
  const wardens = (t: Scene): Unit[] => t.s.units.filter((u) => u.key === WARDEN);
  it('scn.greenmark-2 (12109, 12111, 12139 to 12141): terrain, Chests, and random Groups stand where the text says', () => {
    for (let seed = 1; seed <= 12; seed++) for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene(S2, { mode, size: 4, seed }), f = t.s.map.features, why = `seed ${seed}, ${mode}`, w = t.s.map.w, m = t.s.map.marks;
      const n = (kind: string): number => f.filter((x) => x.sem?.includes(kind)).length;
      expect(n('tree'), why).toBeGreaterThanOrEqual(3); expect(n('tree'), why).toBeLessThanOrEqual(5);
      expect(n('undergrowth'), why).toBeGreaterThanOrEqual(6); expect(n('undergrowth'), why).toBeLessThanOrEqual(7);
      for (const k of ['s1', 's2', 's3']) expect(t.cells('clr'), why).toContain(m[k][0]);
      for (const c of ['c1', 'c2']) { expect(t.cells('tree'), why).toContain(m[c][0]); for (const k of ['s1', 's2', 's3']) expect(t.gap(m[c][0], m[k][0]), why).toBeGreaterThanOrEqual(8); }
      // Near different edges.
      const edge = (q: number): string => { const d: [string, number][] = [['W', q % w], ['E', w - 1 - (q % w)], ['N', (q / w) | 0], ['S', w - 1 - ((q / w) | 0)]]; return d.sort((a, b) => a[1] - b[1])[0][0]; };
      expect(edge(m.c1[0]), why).not.toBe(edge(m.c2[0]));
      expect(Math.min(...['s1', 's2', 's3'].map((k) => t.gap(m.g1[0], m[k][0]))), why).toBeLessThanOrEqual(3);
      expect(t.cells('clr'), why).toContain(m.g2[0]);
      expect(Math.min(...['c1', 'c2'].map((k) => t.gap(m.g3[0], m[k][0]))), why).toBeLessThanOrEqual(3);
      // 12119: whatever slows anybody in this forest is natural, or the Warden would be slowed.
      for (const x of f.filter((y) => y.sem?.some((z) => z === 'tree' || z === 'undergrowth'))) expect(x.cells.length, why).toBeGreaterThan(0);
    }
  });
  it('mon.antlered-warden (12119): their full 6" through natural Difficult Terrain, where anybody else has 3"', () => {
    C.addProg('fx.audit.walk#do', 'fx.audit.walk', [{ op: 'move', who: 'self', d: 'self.spd', toward: '$x', straight: true, must: true }]);
    const go = (free: boolean): number => {
      const t = field(['W' + 'n'.repeat(12) + 'A', 'n'.repeat(14)], { W: { m: WARDEN, ...(free ? { rules: [`${FX}.forest-stride`] } : {}) }, A: plain }), w = t.id('W');
      t.run((g) => g.push('prog', { c: ctx({ self: w, tgt: w, by: w, own: w, ent: 'fx.audit.walk', names: { x: t.id('A') } }), ps: [{ p: 'fx.audit.walk#do', i: 0 }] }));
      return steps(t, 'W');
    };
    expect(go(true)).toBe(6);
    expect(go(false)).toBe(3);
  });
  it('mon.antlered-warden (11039, 12119, 12135): a Warden who found no room at first comes later, and still ignores the forest', () => {
    const t = scene(S2, { size: 2, mode: 'pvpve' }).clear(true), c = t.obj('s1').sq, w = t.s.map.w;
    let was = t.s.map;
    t.put('A1', 's1');
    // Nothing big has room within 4" of the Stone.
    t.set((s) => { was = s.map; s.map = { ...was, type: was.type.slice() }; for (let q = 0; q < s.map.type.length; q++) if (q !== t.u('A1').sq && q !== c && Math.abs((q % w) - (c % w)) <= 5 && Math.abs(((q / w) | 0) - ((c / w) | 0)) <= 5) s.map.type[q] = 2; });
    t.start('A1').dice([20, 1]).act(t.way('s1'));
    t.free().end();
    expect(wardens(t)).toHaveLength(0);
    t.set((s) => { s.map = was; });
    t.fire('monsterPhaseEnd');
    expect(wardens(t)).toHaveLength(1);
    expect(wardens(t)[0].rules.map((r) => r.r)).toContain(`${FX}.forest-stride`);
    // And no second one for the next Stone.
    tryIt(t, 'B1', 's2', 1);
    expect(wardens(t)).toHaveLength(1);
  });
  it('mon.antlered-warden.entangling-roots (12125): the roots are for the Primary Target alone', () => {
    // A tried a Stone and is 11" away. B, 4" away, is not entangled.
    const t = field(['W....B......A'], { W: { m: WARDEN }, A: plain, B: plain });
    t.set((s) => { (s.units[t.id('A')].x ??= {}).stoneAt = 1; }).start('W');
    expect(t.u('W').mon!.primary).toBe(t.id('A'));
    expect([has(t.u('A'), 'immobilized'), has(t.u('B'), 'immobilized')]).toEqual([false, false]);
  });
  it('mon.antlered-warden.thorny-vine-lash (12128): 1d6 and half of APL 5, slashing, against AV', () => {
    const t = field(['W.A'], { W: { m: WARDEN }, A: { ...plain, av: 1, cond: { immobilized: true } } });
    t.set((s) => { s.apl = 5; }).dice([6, 3]).start('W');
    // 3 + 2 - 1.
    expect([20 - t.u('A').hp, steps(t, 'W'), t.left]).toEqual([4, 0, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'slashing' });
  });
  it('mon.antlered-warden.mystic-bolt (12129): 1d4 and all of APL 5, which no AV stops, at exactly 10"', () => {
    const t = field(['W..........A'], { W: { m: WARDEN }, A: { ...plain, av: 4 } });
    t.set((s) => { s.apl = 5; }).dice([4, 2]).start('W');
    expect([20 - t.u('A').hp, steps(t, 'W'), t.left]).toEqual([7, 0, 0]);
  });
  it('mon.antlered-warden.fey-resistance (12133): other types and other conditions work as on anybody', () => {
    const t = field(['W...A'], { W: { m: WARDEN }, A: plain }), hp = t.u('W').hp, w = t.id('W'), a = t.id('A');
    C.addProg('fx.audit.fey#do', 'fx.audit.fey', [{ op: 'damage', to: '$x', roll: '4', type: 'fire' }, { op: 'cond', to: '$x', c: 'prone' }, { op: 'cond', to: '$x', c: 'sleeping' }]);
    t.run((g) => g.push('prog', { c: ctx({ self: a, tgt: a, by: a, own: a, ent: 'fx.audit.fey', names: { x: w } }), ps: [{ p: 'fx.audit.fey#do', i: 0 }] }));
    expect([hp - t.u('W').hp, has(t.u('W'), 'prone'), has(t.u('W'), 'sleeping')]).toEqual([4, true, false]);
  });
  it('scn.greenmark-2.activating-a-standing-stone (12147): worth 2 x (2 + 4 x 3) at APL 3, and a Hero who is not beside it cannot', () => {
    const t = scene(S2, { mode: 'pvpve', lvl: 3 }).clear(true);
    tryIt(t, 'A1', 's1', 20);
    expect(t.coins(0)).toBe(0);
    tryIt(t, 'A2', 's2', 20);
    expect(t.end_).toMatchObject({ winner: 0, coins: [56, 0] });
    const far = scene(S2, { mode: 'pvpve' }).clear(true).start('A1');
    expect(far.no(far.way('s1'))).not.toBeNull();
  });
  it('scn.greenmark-2 (12101): one of two Stones is no majority, and both are', () => {
    const t = scene(S2, { size: 2 }).clear(true), [a, b] = t.j.objs('stone').map((o: Obj) => o.key);
    tryIt(t, 'A1', a, 20);
    expect(t.j.def.judge.done!(t.j)).toBe(false);
    tryIt(t, 'A1', b, 20);
    expect(t.j.def.judge.done!(t.j)).toBe(true);
  });
  it("scn.greenmark-2.groves-boon (12149): each success brings it again, and never above the Max HP", () => {
    const t = scene(S2, { size: 4 }).clear(true).put('A1', 's1');
    t.set((s) => { const u = s.units[t.id('A1')]; u.hp = 5; });
    t.start('A1').say('Heal').dice([20, 20], [6, 4]).act(t.way('s1'));
    expect([t.u('A1').hp, t.left]).toEqual([9, 0]);
    t.free().end();
    t.put('A1', 's2').set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.acted = false; u.hp = u.hpMax - 1; });
    t.start('A1').say('Heal').dice([20, 20], [6, 4]).act(t.way('s2'));
    expect([t.u('A1').hp, t.left]).toEqual([t.u('A1').hpMax, 0]);
  });
  it('scn.greenmark-2 (12155): Round 7 is the last also while every Hero is Knocked Out and might yet rise', () => {
    const t = down(scene(S2).clear(true).until(7), 'A1', 'A2');
    expect(t.end_).toBeNull();
    expect(t.round().end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    // A victory is not taken away by it: the Hero is out before.
    const c = down(scene(S2, { mode: 'pvpve', size: 1 }).clear(true).until(7), 'A1', 'B1');
    expect(c.round().end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it('scn.greenmark-2 (12155): the end of Round 7 takes nothing from those who stand', () => {
    const t = scene(S2, { size: 4 }).clear(true);
    tryIt(t, 'A1', 's1', 20); tryIt(t, 'A1', 's2', 20);
    t.until(7);
    expect(t.end_).toBeNull();
    expect(t.leave('A3').end_).toMatchObject({ winner: 0, grade: 'major', coins: [24, 0] });
  });
});

describe('scn.greenmark-2.wild-magic-flux: the audit', () => {
  const mage = (powers: string[]) => ({ plain: [0, 0, 3, 3], rec: { powers } }), foe = { ...plain, side: 1 };
  const grove = (rows: string[], who: Record<string, unknown>, stone = 1): Table => {
    const t = field(rows, who);
    return t.set((s) => { s.global.push({ r: `${S2}.wild-magic-flux`, id: s.nextId++, own: -1 }); s.objs.push({ id: s.objs.length, kind: 'stone', key: 's1', name: 'Standing Stone', sq: stone, held: -1 } as never); for (const u of s.units) if (u.powers.length) { if (u.x) delete u.x.martial; u.nrgMax = 9; u.nrg = 9; } });
  };
  const SF = 'pow.divine.sacred-flame', SLEEP = 'pow.arcane.sleep';
  it('scn.greenmark-2.wild-magic-flux (12151): 4" from the target is too far, and then nothing changes', () => {
    const t = grove(['A.....B...C'], { A: mage([SF]), B: foe, C: foe });
    t.start('A').dice([6, 1], [3, 2], [20, 15], [10, 4]).act(`power:${SF}`, 'B');
    expect([t.u('B').hp, t.u('C').hp, t.left]).toEqual([13, 20, 0]);
  });
  it('scn.greenmark-2.wild-magic-flux (12151): two within 3" are settled by a roll', () => {
    const t = grove(['A.....B..', '.........', '....D....', '......C..'], { A: mage([SF]), B: foe, C: foe, D: foe });
    t.start('A').dice([6, 1], [3, 2], [2, 2, 'Wild Magic Flux'], [20, 15], [10, 4]).act(`power:${SF}`, 'B');
    expect([t.u('B').hp, [t.u('C').hp, t.u('D').hp].sort(), t.left]).toEqual([20, [13, 20], 0]);
  });
  it('scn.greenmark-2.wild-magic-flux (12151): a Reaction Power near a Stone rolls too, for the one who casts it', () => {
    const t = grove(['AB'], { A: { ...plain, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }, B: { ...mage(['pow.arcane.shield-pulse']), side: 1 } });
    t.start('A').say('shield-pulse').act('attack:0', 'B');
    expect(t.evs('roll').some((e) => JSON.stringify(e).includes('Wild Magic Flux'))).toBe(true);
  });
  it('scn.greenmark-2.wild-magic-flux (12151): who takes the place of the first of two targets must leave the Power legal', () => {
    // The second target has to be within 4" of the first. C is 2" from B, but 5" from D, so nobody can stand in for B, and the Power still resolves.
    const t = grove(['A..D..B.C'], { A: mage([SLEEP]), B: foe, C: foe, D: foe });
    t.start('A').dice([6, 1], [3, 2], [20, 19], [20, 19], [20, 2], [20, 2]).act(`power:${SLEEP}`, 'B', 'D', { opts: ['emp:0'] });
    expect(t.evs('cast.result').map((e) => e.illegal)).toEqual([undefined]);
    expect(['B', 'C', 'D'].map((w) => has(t.u(w), 'sleeping'))).toEqual([true, false, true]);
  });
});

// The closer: every correction of the audit, and what the engine author put right.
describe('scn.greenmark-1 and 2: the closer', () => {
  /** An open field, with the Boar at column 10 and row 10. */
  const open = (t: Scene, at: Record<string, [number, number]>): Scene => t.set((s) => { const n = s.map.w * s.map.h; s.map = { ...s.map, type: new Uint8Array(n), tags: new Uint16Array(n) }; for (const k in at) s.units[t.id(k)].sq = at[k][1] * s.map.w + at[k][0]; });
  const hit = (t: Scene, who: string, on: string, n = 1): Scene => t.ops(who, [{ op: 'damage', to: '$x', roll: String(n), type: 'psychic' }], { x: t.id(on) });

  it('scn.greenmark-1 (12035, 12083): the closer: the prize at APL 3 is 3 x (2 + 4 x 3), Monsters and HP loss count for nobody, and the panel shows the same number', () => {
    const t = scene(S1, { mode: 'pvpve', lvl: 3 }), m = t.s.units.find((u) => u.kind === 'monster' && u.key !== BOAR)!;
    (t as unknown as { names: Record<string, number> }).names.M = m.id;
    hit(t, 'M', 'boar', 9); hit(t, 'A1', 'boar', 2); hit(t, 'A2', 'boar', 2); hit(t, 'B1', 'boar', 3);
    t.ops('B2', [{ op: 'lose', to: '$x', roll: '5' }], { x: t.id('boar') });
    t.clear();
    expect(t.j.def.judge.progress!(t.j).filter((x) => x.label === 'Damage to the Boar').map((x) => x.n)).toEqual([4, 3]);
    expect(t.until(9).end_).toMatchObject({ winner: 0, coins: [42, 0] });
  });
  it('scn.greenmark-1 (12083): the closer: an escaped Pelt beats any damage, and brings no prize besides', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear().hurt('boar', 'A1', 24).fell('boar', 'B1').use('B2', 'pelt').leave('B2');
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 30] });
  });
  it('scn.greenmark-1 (12087, 1570): the closer: equal damage and unequal HP loss is a tie, which Coin Value settles', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear().hurt('boar', 'A1', 3).hurt('boar', 'B1', 3);
    t.ops('A1', [{ op: 'lose', to: '$x', roll: '9' }], { x: t.id('boar') }).ops('B1', [{ op: 'coins', n: 1, kind: 'loot' }]);
    expect(t.until(9).end_).toMatchObject({ winner: 1, coins: [0, 1] });
  });
  it('scn.greenmark-1 (14831, 12080): the closer: a lost Pelt ends the adventure while every Hero is down, and the end of Round 7 does not', () => {
    const t = down(scene(S1).clear().fell('boar', 'A1').until(7), 'A1', 'A2');
    expect(t.round().end_).toBeNull();
    t.set((s) => { s.objs.find((o) => o.key === 'pelt')!.gone = true; }).judge();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe', why: 'The Pristine Boar Pelt is lost.' });
  });
  it('mon.great-forest-boar.target-priority (12053): the closer: damage by another Monster does not make it forget the enemy who damaged it last', () => {
    const t = scene(S1, { mode: 'pvpve', size: 1 }), m = t.s.units.find((u) => u.kind === 'monster' && u.key !== BOAR)!;
    (t as unknown as { names: Record<string, number> }).names.M = m.id;
    t.clear(); open(t, { boar: [10, 10], A1: [19, 10], B1: [10, 16] });
    hit(t, 'A1', 'boar'); hit(t, 'M', 'boar'); hit(t, 'boar', 'boar');
    t.start('boar');
    expect(t.u('boar').mon!.primary).toBe(t.id('A1'));
  });

  it('scn.greenmark-2 (12155): the closer: with every Hero down but with hope, the end of Round 6 ends nothing, and the end of Round 7 does', () => {
    const t = down(scene(S2).clear(true).until(6), 'A1', 'A2');
    expect(t.round().end_).toBeNull();
    expect(t.s.round).toBe(7);
    expect(t.round().end_).toMatchObject({ winner: -1, grade: 'catastrophe', why: 'Round 7 is over, and the objective is not complete.' });
  });
  it('scn.greenmark-2 (12149, 12155): the closer: the Boon is no hope for a party that is down, so it ends at once, and the most Stones win', () => {
    const go = (mode: 'pve' | 'pvpve'): Scene => { const t = scene(S2, { mode, size: 1 }).clear(true); t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.luck = 0; u.powers = []; u.items = []; u.rules = []; } }); return t; };
    const solo = go('pve').fell('A1').judge();
    expect(solo.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    expect(solo.s.round).toBe(1);
    const t = go('pvpve');
    t.put('B1', 's3').start('B1').say('Heal').dice([20, 20], [6, 1]).act(t.way('s3'));
    t.free().end();
    t.ops('A1', [{ op: 'coins', n: 50, kind: 'loot' }]).fell('A1').fell('B1').judge();
    expect(t.end_).toMatchObject({ winner: 1, coins: [50, 12] });
  });
  it('scn.greenmark-2 (12107): the closer: Swarm wakes one Group at the end of Round 3 and one more each round', () => {
    const t = scene(S2, { size: 2 }), awake = (): number => t.s.groups.filter((g) => g.awake).length;
    // Nobody is near enough to wake or be hurt: the Monsters do nothing here, because `round` runs no phases.
    t.until(3); expect([t.s.scen.clock, awake()]).toEqual(['clock.swarm', 0]);
    t.round(); expect(awake()).toBe(1);
    t.round(); expect(awake()).toBe(2);
  });
  it('scn.greenmark-2 (12140): the closer: Group 2 is 4" from the edge of the Clearing', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(S2, { mode: 'pvpve', size: 2, seed }), clr = new Set(t.cells('clr')), rim = Array.from({ length: t.s.map.w * t.s.map.h }, (_, q) => q).filter((q) => !clr.has(q));
      const d = Math.min(...rim.map((q) => t.gap(t.s.map.marks.g2[0], q)));
      expect(d, `seed ${seed}`).toBeGreaterThanOrEqual(3.5); expect(d, `seed ${seed}`).toBeLessThanOrEqual(5);
    }
  });
  const touchStone = (t: Scene): Scene => { t.start('A1').dice([20, 1]).act(t.way('s1')); return t.free().end(); };
  const warden = (t: Scene): Unit | undefined => t.s.units.find((u) => u.key === WARDEN);
  it('scn.greenmark-2 (11037, 12135): the closer: with no room beside the Stone the Warden takes the nearest legal space within 2" at once', () => {
    const t = open(scene(S2, { size: 2, mode: 'pvpve' }).clear(true), {}), c = t.obj('s1').sq, w = t.s.map.w;
    // Every square beside the Stone is shut, the diagonal ones too, but for the one where the Hero stands.
    t.put('A1', 's1').set((s) => { s.map = { ...s.map, type: s.map.type.slice() }; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const q = c + dx + dy * w; if (q !== c && q !== t.u('A1').sq) s.map.type[q] = 2; } });
    touchStone(t);
    expect(warden(t)?.at).toBe('in');
    (t as unknown as { names: Record<string, number> }).names.W = warden(t)!.id;
    expect(t.gap('W', 's1')).toBe(2);
    expect(t.s.groups[warden(t)!.group - 1].awake).toBe(true);
  });
  it('mon.antlered-warden (12119): the closer: the statistics at APL 1 and 5, where LVL has a floor and a cap', () => {
    // (5 x 2 x 3) / 2 = 15 and (5 x 2 x 7) / 2 = 35 HP, AV 1 and 2, LVL 2 and 5, 6 and 22 Coins.
    for (const [lvl, want] of [[1, [15, 1, 2, 6, 2, 12]], [5, [35, 2, 5, 22, 2, 12]]] as const) {
      const t = scene(S2, { mode: 'pvpve', size: 2, lvl }).clear(true).put('A1', 's1'), u = warden(touchStone(t))!;
      expect([u.hpMax, u.av, u.lvl, u.mon!.cv, u.sz, u.spd]).toEqual([...want]);
    }
  });
  it('mon.antlered-warden (11039, 12119): the closer: placed at once or late, the Warden of the scenario walks 6" through forest, and other causes still slow them', () => {
    C.addProg('fx.audit.stroll#do', 'fx.audit.stroll', [{ op: 'move', who: 'self', d: 'self.spd', toward: '$x', straight: true, must: true }]);
    const go = (late: boolean, cause: string): number => {
      const t = open(scene(S2, { size: 2, mode: 'pvpve' }).clear(true), {}).put('A1', 's1'), c = t.obj('s1').sq, w = t.s.map.w, a = t.u('A1').sq;
      if (late) t.set((s) => { s.map = { ...s.map, type: s.map.type.slice() }; for (let q = 0; q < s.map.type.length; q++) if (q !== c && q !== a) s.map.type[q] = 2; });
      touchStone(t);
      expect(!!warden(t)).toBe(!late);
      if (late) t.set((s) => { s.map = { ...s.map, type: new Uint8Array(s.map.type.length) }; }).fire('monsterPhaseEnd');
      const u = warden(t)!.id;
      // A row of ground with nobody on it, slowed for the cause that is asked for.
      t.set((s) => { for (const x of s.units) if (x.id !== u && x.id !== t.id('A1')) x.at = 'gone'; s.units[u].sq = 2 * w + 2; s.units[t.id('A1')].sq = 2 * w + 20; });
      t.ops('A1', [{ op: 'terrain', at: 'sq:self', shape: { aura: 19 }, add: ['difficult'], cause }] as never);
      const from = t.u(u).sq;
      t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: 'fx.audit.stroll', names: { x: t.id('A1') } }), ps: [{ p: 'fx.audit.stroll#do', i: 0 }] }));
      return t.u(u).sq - from;
    };
    expect([go(false, 'natural'), go(true, 'natural'), go(false, 'ice')]).toEqual([6, 6, 3]);
  });

  const SALVO = 'pow.arcane.arcane-salvo';
  const salvo = (rows: string[], aim: string[], ...dice: [number, number][]): Table => {
    const foe = { ...plain, side: 1 }, t = field(rows, { A: { plain: [0, 0, 0, 0], rec: { powers: [SALVO] } }, B: foe, C: foe });
    t.set((s) => { s.global.push({ r: `${S2}.wild-magic-flux`, id: s.nextId++, own: -1 }); s.objs.push({ id: s.objs.length, kind: 'stone', key: 's1', name: 'Standing Stone', sq: 1, held: -1 } as never); const u = s.units[t.id('A')]; if (u.x) delete u.x.martial; u.nrgMax = 9; u.nrg = 9; });
    return t.start('A').dice([6, 1], [3, 2], ...dice).act(`power:${SALVO}`, ...aim);
  };
  it('scn.greenmark-2.wild-magic-flux (12151): the closer: a Power that chose the original target three times leaves them alone altogether', () => {
    // INT 0: a Casting Check, and 1d4 + 2 for each missile.
    const t = salvo(['A.....B..', '........C'], ['B', 'B', 'B'], [20, 15], [4, 2], [4, 2], [4, 2]);
    expect([t.u('B').hp, t.u('C').hp, t.left]).toEqual([20, 20 - 3 * 4, 0]);
    // Two at B and one at C: this Power may choose one combatant more than once, so C is valid, and suffers all three.
    const u = salvo(['A.....B..', '........C'], ['B', 'C', 'B'], [20, 15], [4, 2], [4, 2], [4, 2]);
    expect([u.u('B').hp, u.u('C').hp, u.left]).toEqual([20, 8, 0]);
  });
  it('scn.greenmark-2.wild-magic-flux (12151): the closer: where every choice must be another combatant, one who is chosen already cannot stand in', () => {
    const foe = { ...plain, side: 1 }, t = field(['A.....B.C'], { A: { plain: [0, 0, 3, 3], rec: { powers: ['pow.arcane.chain-spark'] } }, B: foe, C: foe });
    t.set((s) => { s.global.push({ r: `${S2}.wild-magic-flux`, id: s.nextId++, own: -1 }); s.objs.push({ id: s.objs.length, kind: 'stone', key: 's1', name: 'Standing Stone', sq: 1, held: -1 } as never); const u = s.units[t.id('A')]; if (u.x) delete u.x.martial; u.nrgMax = 9; u.nrg = 9; });
    t.start('A').dice([6, 1], [3, 2], [20, 15], [20, 15], [6, 2], [6, 2], [4, 2], [4, 2], [4, 2], [4, 2]).act('power:pow.arcane.chain-spark', 'B', ['C']);
    expect(t.evs('note').some((e) => e.k === 'redirect')).toBe(false);
    expect(t.evs('cast.result').map((e) => [e.ok, e.illegal])).toEqual([[true, undefined]]);
    expect([t.u('B').hp < 20, t.u('C').hp < 20]).toEqual([true, true]);
  });
});

describe('sweep 3, auditor e1', () => {
  const S = `${S2}.wild-magic-flux`, SF = 'pow.divine.sacred-flame', foe = { ...plain, side: 1 };
  const grove = (rows: string[], who: Record<string, unknown>, stone = 1): Table => field(rows, who).set((s) => { s.global.push({ r: S, id: s.nextId++, own: -1 }); s.objs.push({ id: s.objs.length, kind: 'stone', key: 's1', name: 'Standing Stone', sq: stone, held: -1, owner: 1, x: { claim: 1 } } as never); for (const u of s.units) if (u.powers.length) { if (u.x) delete u.x.martial; u.nrgMax = 9; u.nrg = 9; } });
  const mage = { plain: [0, 0, 3, 3], rec: { powers: [SF] } };
  const flux = (t: Table): number => t.evs('roll').filter((e) => JSON.stringify(e).includes('Wild Magic Flux')).length;
  it('scn.greenmark-2.wild-magic-flux (12151): a claimed Stone still does it, at 6" and not at 7"', () => {
    for (const [stone, n] of [[6, 1], [7, 0]] as const) {
      const t = grove(['A........B'], { A: mage, B: foe }, stone);
      t.start('A').act(`power:${SF}`, 'B');
      expect([stone, flux(t)]).toEqual([stone, n]);
    }
  });
  it('scn.greenmark-2.wild-magic-flux (12151): an enemy within 3" is no valid target for a healing Power, so the caster alone takes the place of their ally', () => {
    // Healing Touch (5930): 1 ally or yourself within 1", and 1d10 + SPI.
    const HT = 'pow.divine.healing-touch', t = grove(['BAC'], { A: { ...mage, rec: { powers: [HT] } }, B: { ...plain, side: 0 }, C: foe });
    t.set((s) => { for (const u of s.units) u.hp = 5; });
    t.start('A').dice([6, 1], [3, 2], [20, 15], [10, 4]).act(`power:${HT}`, 'B');
    expect([t.u('A').hp, t.u('B').hp, t.u('C').hp, t.left]).toEqual([12, 5, 5, 0]);
  });
  it('scn.greenmark-2.wild-magic-flux (12151): the roll comes before a Reaction to the Power, which is asked of the new target', () => {
    const t = grove(['A.....B..', '........C'], { A: mage, B: foe, C: foe });
    // Both could Dodge or block, and only the new target is asked.
    t.start('A').dice([6, 1], [3, 2], [20, 15], [10, 4]).act(`power:${SF}`, 'B');
    const asked = t.ev.filter((e) => ['react', 'ask', 'reaction'].includes(e.t));
    expect(asked.map((e) => (e as unknown as { u: number }).u)).not.toContain(t.id('B'));
    const l = t.ev.map((e) => JSON.stringify(e)), first = l.findIndex((x) => x.includes('Wild Magic Flux')), check = l.findIndex((x) => x.includes('Casting Check'));
    expect([first >= 0, check > first]).toEqual([true, true]);
    expect([t.u('B').hp, t.u('C').hp]).toEqual([20, 13]);
  });

  it('mon.great-forest-boar.target-priority (12053): damage that AV stops entirely is no damage, and the later of two damagers counts', () => {
    const t = scene(S1, { mode: 'pvpve', size: 1 }).clear(), id = t.id('boar');
    t.set((s) => { const n = s.map.w * s.map.h; s.map = { ...s.map, type: new Uint8Array(n), tags: new Uint16Array(n) }; s.terrKey = 'bare'; s.units[id].sq = 10 * s.map.w + 10; s.units[id].av = 5; s.units[t.id('A1')].sq = 10 * s.map.w + 19; s.units[t.id('B1')].sq = 16 * s.map.w + 10; });
    const hit = (who: string, n: number): unknown => t.ops(who, [{ op: 'damage', to: '$x', roll: String(n), type: 'slashing' }], { x: id });
    hit('B1', 9); hit('A1', 9); hit('B1', 2);
    t.start('boar');
    expect(t.u('boar').mon!.primary).toBe(t.id('A1'));
  });
  it('mon.great-forest-boar.target-priority (12053): the last damager is Invisible, so the normal priorities choose', () => {
    const t = scene(S1, { mode: 'pvpve', size: 1 }).clear(), id = t.id('boar');
    t.set((s) => { const n = s.map.w * s.map.h; s.map = { ...s.map, type: new Uint8Array(n), tags: new Uint16Array(n) }; s.terrKey = 'bare'; s.units[id].sq = 10 * s.map.w + 10; s.units[t.id('A1')].sq = 10 * s.map.w + 19; s.units[t.id('B1')].sq = 16 * s.map.w + 10; });
    t.hurt('boar', 'A1', 1).set((s) => { s.units[t.id('A1')].cond = [{ c: 'hidden', by: -1 } as never, { c: 'invisible', by: -1 } as never]; });
    t.start('boar');
    expect(t.u('boar').mon!.primary).toBe(t.id('B1'));
  });

  it('scn.greenmark-2 (12105, 12155): solo, a majority alone ends nothing, and all Heroes out without one is a loss', () => {
    const t = scene(S2, { size: 1 }).clear(true), go = (k: string): void => { t.put('A1', k).start('A1').dice([20, 20], [6, 1]).say('Heal').act(t.way(k)); t.free().end(); t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; for (const m of s.units) if (m.kind === 'monster') m.at = 'gone'; }); };
    for (const o of t.j.objs('stone').slice(0, Math.floor(t.j.objs('stone').length / 2) + 1)) { expect(t.end_).toBeNull(); go(o.key); }
    expect(t.end_).toBeNull();
    const u = scene(S2, { size: 1 }).clear(true).leave('A1');
    expect(u.end_).not.toBeNull();
    expect(u.end_!.winner).toBe(-1);
  });
  it('scn.greenmark-2 (12135): a second Hero at another Stone, of the other party, brings no second Warden', () => {
    const t = scene(S2, { mode: 'pvpve', size: 2 }).clear(true);
    for (const [who, k] of [['A1', 's1'], ['B1', 's2']] as const) { t.put(who, k).start(who).dice([20, 1]).act(t.way(k)); t.free().end(); }
    expect(t.s.units.filter((u) => u.key === WARDEN)).toHaveLength(1);
    expect(t.u('A1').x?.stoneAt! < t.u('B1').x?.stoneAt!).toBe(true);
  });
});
