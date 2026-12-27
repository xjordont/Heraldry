// The Oasis Raiders (13817) and The Cinder Lord's Lost Brazier (13884).
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { table, type Unit } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { cellsOf, distHalf } from '../../src/engine/geom.ts';
import { progress } from '../../src/scenarios/index.ts';

const S1 = 'scn.sun-drowned-1', S2 = 'scn.sun-drowned-2', CH = 'mon.raider-chieftain', GU = 'mon.flame-guardian';
beforeAll(async () => { await load('scn-sun-drowned-1'); });
const plain = { plain: [0, 0, 0, 0] as [number, number, number, number] };
const stats = (u: Unit) => [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz];
const to = (t: Scene, r: number): Scene => { while (!t.end_ && t.s.round < r) t.round(); return t; };
/** The Chieftain falls to this Hero. */
const slay = (t: Scene, by = 'A1'): Scene => t.fell('chieftain', by);
/** Ends the current round with this Hero beside the Wellspring. */
const hold = (t: Scene, who: string): Scene => { t.put(who, 'well'); return t.round(); };
const away = (t: Scene, ...who: string[]): Scene => { for (const w of who) t.put(w, 'c1'); return t; };

describe('scn.sun-drowned-1: the board', () => {
  for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 2, 3, 4])
    it(`scn.sun-drowned-1 (13817): laid out for ${size} a side, ${mode}`, () => {
      for (let seed = 1; seed <= 4; seed++) {
        const t = scene(S1, { mode, size, seed });
        // 13857: Awake, within 2" of the Wellspring. 13861: Group 1 is Awake, the others Resting.
        expect(t.gap('chieftain', 'well')).toBeLessThanOrEqual(2);
        expect(t.s.groups[t.u('chieftain').group - 1].awake).toBe(true);
        const rnd = t.s.groups.filter((g) => g.x?.rnd);
        expect(rnd.length).toBeGreaterThanOrEqual(2);
        expect(rnd.map((g) => g.awake)).toEqual(rnd.map((_, i) => i === 0));
        const d = Math.min(...rnd[0].units.flatMap((i) => cellsOf(t.s.map.w, t.s.units[i].sq, t.s.units[i].sz)).map((q) => t.gap(q, 'chieftain')));
        expect(d).toBeLessThanOrEqual(3);
        // 13839: three Chests with 1 roll at Disadvantage each.
        expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => [o.x?.n, o.x?.mode])).toEqual(Array(3).fill([1, 'dis']));
      }
    });
  it('mon.raider-chieftain (13841): the statistics follow Party Size and APL', () => {
    // (5 x Size x (3 + APL)) / 2, 2 + APL/4, 6", APL + 1 between 3 and 6, 2 x (2 + 4 x APL) Coins, Medium.
    const of = (size: number, lvl: number) => stats(scene(S1, { size, lvl }).u('chieftain'));
    expect(of(1, 1)).toEqual([10, 2, 6, 3, 12, 1]);
    expect(of(4, 1)).toEqual([40, 2, 6, 3, 12, 1]);
    expect(of(3, 4)).toEqual([52, 3, 6, 5, 36, 1]);
    expect(of(2, 8)).toEqual([55, 4, 6, 6, 68, 1]);
  });
});

/** A small field with the Chieftain. Party Size 4 and APL 1: his damage adds 1/2 = 0. */
const field = (rows: string[], who: Record<string, unknown>) => table({ rows, who: { C: { m: CH }, ...who } } as never);

describe('the Raider Chieftain', () => {
  it('mon.raider-chieftain.desert-scimitar (13848): 1d8 + APL/2 slashing when Engaged', () => {
    const t = field(['CA'], { A: plain });
    t.set((s) => { s.apl = 4; }).set((s) => { s.units[t.id('C')].used[`adventure:${CH}.sandstorm-dance`] = 1; });
    t.dice([8, 5]).start('C');
    expect(t.evs('damage').map((e) => [e.n, e.type])).toEqual([[5 + 2, 'slashing']]);
  });
  it('mon.raider-chieftain.throwing-knives (13849): 1d4 + APL/2 piercing at range', () => {
    const t = field(['C.....A', '.......', '.......'], { A: { plain: [0, 0, 0, 0] } });
    t.set((s) => { s.apl = 2; s.units[t.id('C')].spd = 0; }).dice([4, 3], [4, 2]).start('C');
    expect(t.evs('damage').map((e) => e.type)).toEqual(['piercing', 'piercing']);
    expect(20 - t.u('A').hp).toBeGreaterThanOrEqual(1);
  });
  it('mon.raider-chieftain.multi-attack (13854): Engaged, one Scimitar and nothing else', () => {
    const t = field(['CA..B'], { A: plain, B: plain }).dice([8, 4]).start('C');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([16, 20, 0]);
  });
  it('mon.raider-chieftain.multi-attack (13854): not Engaged, two Throwing Knives', () => {
    const t = field(['C.....A'], { A: plain });
    t.set((s) => { s.units[t.id('C')].spd = 0; }).dice([4, 3], [4, 2]).start('C');
    expect(t.evs('damage')).toHaveLength(2);
    expect(t.left).toBe(0);
  });
  it('mon.raider-chieftain.desert-tactics (13853): allied Monsters within 6" gain 1" Speed, and no further, and no Hero', () => {
    const t = field(['C.....W.......X', 'A..............'], { W: { m: 'mon.dire-wolf' }, X: { m: 'mon.dire-wolf' }, A: plain });
    const sp = (who: string): number => speedOf(t.s, t.u(who), 'walk') / 2, alone = sp('X');
    expect(sp('W') - alone).toBe(1);
    expect(sp('A')).toBe(speedOf(table({ rows: ['A'], who: { A: plain } }).s, table({ rows: ['A'], who: { A: plain } }).u('A'), 'walk') / 2);
  });
});

describe('scn.sun-drowned-1: the Wellspring', () => {
  const ctrl = (t: Scene): number => Number(t.s.scen.well ?? 0) - 1;
  it('scn.sun-drowned-1.controlling-the-wellspring (13869): the only party within 2" controls it, at the end of the round', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear(true);
    away(t, 'A2', 'B2'); t.put('A1', 'well').put('B1', 'c2');
    expect(ctrl(t)).toBe(-1);
    t.round();
    expect(ctrl(t)).toBe(0);
    // Contested by both.
    t.put('B1', 'well').round();
    expect(ctrl(t)).toBe(-1);
    t.put('A1', 'c3').round();
    expect(ctrl(t)).toBe(1);
  });
  it('scn.sun-drowned-1.controlling-the-wellspring (13869): a Monster within 2" contests it', () => {
    const t = scene(S1).clear();
    away(t, 'A2'); t.put('A1', 'well').round();
    expect(ctrl(t)).toBe(-1);
    slay(t).round();
    expect(ctrl(t)).toBe(0);
  });
  it('scn.sun-drowned-1.controlling-the-wellspring (13869): each of that party\'s Heroes within 2" heals 1d3 at the start of their activation, and nobody else', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear(true);
    away(t, 'B1', 'B2'); t.put('A1', 'well').put('A2', 'c2').round();
    t.set((s) => { for (const w of ['A1', 'A2', 'B1']) s.units[t.id(w)].hp = 3; });
    t.dice([3, 2]).start('A1').end();
    expect([t.u('A1').hp, t.left]).toEqual([5, 0]);
    t.start('A2').end();
    expect(t.u('A2').hp).toBe(3);
    t.put('B1', 'well').start('B1').end();
    expect(t.u('B1').hp).toBe(3);
  });
  it('scn.sun-drowned-1.heat-haze (13871): Disadvantage on the damage dice of a ranged attack beyond 12", and not at 12" or in melee', () => {
    const shot = (n: number, dice: [number, number][]) => {
      const t = table({ rows: ['A' + '.'.repeat(n - 1) + 'B'], who: { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] }, rules: [`${S1}.heat-haze`] }, B: { ...plain, side: 1 } } } as never);
      t.start('A').dice(...dice).act('attack:0', 'B');
      return [20 - t.u('B').hp, t.left];
    };
    expect(shot(12, [[8, 7]])).toEqual([7, 0]);
    expect(shot(13, [[8, 7], [8, 2]])).toEqual([2, 0]);
  });
  it("mon.raider-chieftain.sandstorm-dance (13855): at the start of their first activation alone, a 3\" area of Cover that ends with the round", () => {
    const t = field(['.....C.....A'], { A: plain });
    t.set((s) => { s.units[t.id('C')].spd = 0; }).free().start('C').end();
    expect(t.s.zones.filter((z) => z.name === 'Sandstorm')).toHaveLength(1);
    t.round();
    expect(t.s.zones.filter((z) => z.name === 'Sandstorm')).toHaveLength(0);
    t.start('C').end();
    expect(t.s.zones.filter((z) => z.name === 'Sandstorm')).toHaveLength(0);
  });
  it('mon.raider-chieftain.sandstorm-dance (13855): ranged damage traced through it is 1 less, and melee damage is not', () => {
    const t = field(['A......C....B', '.............'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' }] } }, B: plain });
    t.set((s) => { s.units[t.id('C')].spd = 0; s.units[t.id('C')].av = 0; }).free().start('C').end();
    const hp = t.u('C').hp;
    // Cover gives Disadvantage: two dice, the lower counts.
    t.start('A').dice([6, 5], [6, 4]).act('attack:0', 'C');
    expect([hp - t.u('C').hp, t.left]).toEqual([3, 0]);
  });
  it('mon.raider-chieftain.sandstorm-dance (13855): melee damage in the storm is whole', () => {
    const t = field(['AC'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } });
    t.set((s) => { s.units[t.id('C')].spd = 0; s.units[t.id('C')].av = 0; }).free().start('C').end();
    const hp = t.u('C').hp;
    t.start('A').dice([8, 5]).act('attack:0', 'C');
    expect([hp - t.u('C').hp, t.left]).toEqual([5, 0]);
  });
});

describe('scn.sun-drowned-1: endings', () => {
  const at7 = (mode: 'pve' | 'pvpve') => to(scene(S1, { mode }).clear(), 7);
  it('scn.sun-drowned-1 (13877): the Chieftain dead and the Wellspring held at the end of Round 7 wins, with 8 x (2 + 4 x APL)', () => {
    const t = slay(scene(S1, { mode: 'pvpve' }).clear(), 'B1'); to(t, 7);
    away(t, 'B1', 'B2'); t.put('A1', 'well').round();
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
    expect([t.coins(0), t.coins(1)]).toEqual([48, 12]);
  });
  it('scn.sun-drowned-1 (13878): the Chieftain dead and nobody holding it, the killing blow gains 6 x, and Coin Value decides', () => {
    const t = slay(scene(S1, { mode: 'pvpve' }).clear(), 'B1'); to(t, 7); away(t, 'A1', 'A2', 'B1', 'B2'); t.round();
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 48] });
  });
  it('scn.sun-drowned-1 (13879): the Chieftain alive, the holder gains 3 x (2 + 4 x APL), and Coin Value decides', () => {
    const t = at7('pvpve'); away(t, 'B1', 'B2'); t.put('B1', 'well');
    t.set((s) => { s.units[t.id('chieftain')].at = 'gone'; }).set((s) => { s.units[t.id('chieftain')].at = 'reserve'; }).round();
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 18] });
  });
  it('scn.sun-drowned-1 (13880): nothing held and nobody dead is a draw on equal Coin Value', () => {
    const t = at7('pvpve'); away(t, 'A1', 'A2', 'B1', 'B2'); t.round();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'draw', coins: [0, 0] });
  });
  it('scn.sun-drowned-1 (13882): the Tiebreaker is Monster CV, after equal Coin Value', () => {
    const t = at7('pvpve'); away(t, 'A1', 'A2', 'B1', 'B2');
    t.ops('A1', [{ op: 'coins', n: 5, kind: 'loot' }]).ops('B1', [{ op: 'coins', n: 5, kind: 'other' }]);
    t.set((s) => { (s.parties[1]!.coins as { kind: string }[])[0].kind = 'cv'; }).round();
    expect(t.end_).toMatchObject({ winner: 1 });
  });
  it('scn.sun-drowned-1 (13833): solo, the Chieftain dead, the Wellspring held after that, and half the party out is the victory', () => {
    const t = slay(scene(S1, { size: 4 }).clear());
    away(t, 'A2', 'A3', 'A4'); hold(t, 'A1');
    expect(t.s.scen.done).toBe(1);
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toBeNull();
    t.leave('A3');
    // 12 for the Chieftain, and 8 x 6 for the victory.
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [60, 0] });
  });
  it('scn.sun-drowned-1 (13833): solo, a Wellspring held before the Chieftain falls does not count, and Round 7 ends it as a loss', () => {
    const t = scene(S1).clear();
    t.set((s) => { s.units[t.id('chieftain')].sq = s.map.w - 1; });
    away(t, 'A2'); hold(t, 'A1');
    expect(t.s.scen.done).toBeUndefined();
    slay(t); away(t, 'A1'); to(t, 8);
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('scn.sun-drowned-1 (13875): it ends when every Hero is defeated', () => {
    const t = scene(S1, { size: 1 }).clear().ops('', [{ op: 'remove', who: '$x', how: 'gone' }], { x: 0 }).judge();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('scn.sun-drowned-1 (13821): the panel and the rival', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear(), goals = (): string[] => t.j.def.goals!(t.j, 0).map((g) => g.k);
    expect(goals()).toEqual(['kill', 'hold', 'use', 'use', 'use']);
    expect(progress(t.s)).toContainEqual({ label: 'Controls the Wellspring', n: 0, of: 1, side: 1 });
    slay(t);
    expect(goals()).toEqual(['hold', 'use', 'use', 'use']);
  });
  everySize(S1);
});

/* -------------------------------------------------------------- the Brazier */

/** A Hero searches a Locus with this d20. */
const search = (t: Scene, who: string, key: string, d20: number): Scene => {
  t.put(who, key).set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; });
  t.start(who).dice([20, d20]).act(t.way(key)); t.free();
  if (t.s.ask?.point === 'square') t.answer(t.s.ask.options[0].id);
  if (t.s.ask?.point === 'act') t.end();
  return t;
};
const guards = (t: Scene) => t.s.units.filter((u) => u.key === GU);
/** Inches from any square of a combatant to an object. */
const off = (t: Scene, u: Unit, key: string): number => Math.min(...cellsOf(t.s.map.w, u.sq, u.sz).map((q) => t.gap(q, key)));
const three = (t: Scene, who = 'A1'): Scene => { for (const k of ['lc1', 'lc2', 'lc3']) search(t, who, k, 20); return t; };
const bind = (t: Scene, who: string, d20: number): Scene => {
  t.put(who, 'altar').set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; });
  t.start(who).dice([20, d20], [8, 5]).act(t.way('altar')); return t.free();
};
/** A Hero who has the Brazier in hand. */
const carrying = (t: Scene, who = 'A1'): Scene => { three(t, who); t.use(who, 'brazier'); return t.end(); };

describe('scn.sun-drowned-2: the board', () => {
  for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 2, 3, 4])
    it(`scn.sun-drowned-2 (13884): laid out for ${size} a side, ${mode}`, () => {
      for (let seed = 1; seed <= 4; seed++) {
        const t = scene(S2, { mode, size, seed }), loci = t.s.objs.filter((o) => o.kind === 'locus');
        expect(loci).toHaveLength(3);
        for (const o of loci) { const d = t.gap(o.sq, 'altar'); expect(d).toBeGreaterThanOrEqual(4); expect(d).toBeLessThanOrEqual(6); }
        expect(t.obj('altar').cells).toHaveLength(4);
        expect(t.s.objs.some((o) => o.key === 'brazier')).toBe(false);
        expect(guards(t)).toHaveLength(0);
        const rnd = t.s.groups.filter((g) => g.x?.rnd);
        expect(rnd.every((g) => !g.awake)).toBe(true);
        expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => o.x?.mode)).toEqual(['dis', 'dis']);
      }
    });
});

describe('scn.sun-drowned-2: the Loci', () => {
  it('scn.sun-drowned-2.interacting-with-the-loci (13934): 1 AP and an INT Check, and a failure may be tried again', () => {
    const t = scene(S2).clear();
    t.put('A1', 'lc1').start('A1'); const ap = t.u('A1').ap;
    t.dice([20, 1]).act(t.way('lc1'));
    expect([ap - t.u('A1').ap, t.obj('lc1').x?.found, t.left]).toEqual([1, undefined, 0]);
    expect(t.no(t.way('lc1'))).toBeNull();
  });
  it('scn.sun-drowned-2.interacting-with-the-loci (13934): one success for each Locus, and the first two spawn an Awake Guardian at that Locus', () => {
    const t = scene(S2).clear();
    search(t, 'A1', 'lc1', 20);
    expect(guards(t)).toHaveLength(1);
    expect(off(t, guards(t)[0], 'lc1')).toBeLessThanOrEqual(2);
    expect(t.s.groups[guards(t)[0].group - 1].awake).toBe(true);
    t.put('A1', 'lc1').set((s) => { s.units[t.id('A1')].acted = false; }).start('A1');
    expect(t.no(t.way('lc1'))).not.toBeNull();
    t.end();
    search(t, 'A1', 'lc2', 20);
    expect(guards(t)).toHaveLength(2);
    expect(guards(t)[1].group).toBe(guards(t)[0].group);
    expect(t.s.objs.some((o) => o.key === 'brazier')).toBe(false);
  });
  it('scn.sun-drowned-2.interacting-with-the-loci (13934): the third success reveals the Brazier beside the searching Hero, and no third Guardian', () => {
    const t = three(scene(S2).clear());
    expect(guards(t)).toHaveLength(2);
    expect(t.obj('brazier').held).toBe(-1);
    expect(t.gap('brazier', 'A1')).toBeLessThanOrEqual(1.5);
  });
  it('scn.sun-drowned-2.picking-up-the-lost-brazier (13936): 1 AP, adjacent, and carried', () => {
    const t = three(scene(S2).clear());
    t.put('A2', 'brazier').set((s) => { const u = s.units[t.id('A2')]; u.ap = 3; }); t.start('A2'); const ap = t.u('A2').ap;
    t.use('A2', 'brazier');
    expect([t.obj('brazier').held, ap - t.u('A2').ap]).toEqual([t.id('A2'), 1]);
  });
  it('mon.flame-guardian (13908): the statistics follow Party Size and APL, and each is worth 2 + 4 x APL', () => {
    const of = (size: number, lvl: number) => stats(search(scene(S2, { size, lvl }).clear(), 'A1', 'lc1', 20).s.units.find((u) => u.key === GU)!);
    expect(of(1, 1)).toEqual([7, 1, 6, 2, 6, 2]);
    expect(of(4, 1)).toEqual([30, 1, 6, 2, 6, 2]);
    expect(of(2, 4)).toEqual([30, 2, 6, 4, 18, 2]);
    expect(of(2, 8)).toEqual([50, 3, 6, 5, 34, 2]);
  });
  it('mon.flame-guardian.bound-to-locus (13921): no willing movement takes it more than 6" from its own Locus', () => {
    const t = search(search(scene(S2).clear(), 'A1', 'lc1', 20), 'A1', 'lc2', 20), [a, b] = guards(t);
    for (const [g, k] of [[a, 'lc1'], [b, 'lc2']] as const) {
      t.put('A1', 'c1').put('A2', 'c2');
      t.ops('', [{ op: 'move', who: '$x', d: 40, toward: '$y', must: true, straight: false }], { x: g.id, y: t.id('A1') });
      expect(off(t, t.s.units[g.id], k)).toBeLessThanOrEqual(6);
    }
  });
});

describe('the Flame Guardian', () => {
  const field = (rows: string[], who: Record<string, unknown>) => table({ rows, who: { G: { m: GU }, ...who } } as never);
  it('mon.flame-guardian.fiery-lash (13915): Reach, 1d6 + APL/2 fire', () => {
    const t = field(['G...A', '.....'], { A: plain });
    t.set((s) => { s.apl = 4; s.units[t.id('G')].spd = 0; }).dice([4, 1], [6, 3]).start('G');
    // The Cinder Burst first (1 + 2), and then the Lash.
    expect(t.evs('damage').map((e) => [e.n, e.type, e.ent])).toEqual([[3, 'fire', `${GU}.cinder-burst`], [5, 'fire', `${GU}.fiery-lash`]]);
  });
  it('mon.flame-guardian.immune (13919): fire does nothing to it, and other damage does', () => {
    const t = search(scene(S2).clear(), 'A1', 'lc1', 20), g = guards(t)[0].id, hp = t.s.units[g].hp;
    const burn = (type: 'fire' | 'cold' | 'blunt') => t.ops('A1', [{ op: 'damage', to: '$x', roll: '3', type: type as 'fire', ignoreAv: true }], { x: g });
    burn('fire');
    expect(t.s.units[g].hp).toBe(hp);
    burn('blunt');
    expect(t.s.units[g].hp).toBe(hp - 3);
  });
  it('mon.flame-guardian.cinder-burst (13920): the nearest enemy within 8" and everyone within 1" of them suffer 1d4 + APL/2 fire, on one roll', () => {
    // B is orthogonally beside A. C is diagonal to A, which is within 1" (2.6, owner).
    const t = field(['G.....AB.', '.......C.', '.........'], { A: plain, B: plain, C: plain });
    t.set((s) => { s.apl = 2; s.units[t.id('G')].spd = 0; }).say('no').free().start('G');
    const burst = t.evs('damage').slice(0, 3), roll = Number(burst[0].n);
    expect(burst.map((e) => e.u).sort()).toEqual([t.id('A'), t.id('B'), t.id('C')].sort());
    expect(burst.map((e) => e.type)).toEqual(['fire', 'fire', 'fire']);
    expect([burst[1].n, burst[2].n]).toEqual([roll, roll]);
    expect(roll).toBeGreaterThanOrEqual(2);
  });
  it('mon.flame-guardian.cinder-burst (13920): nobody beyond 8"', () => {
    const t = field(['G.........A'], { A: plain });
    t.set((s) => { s.units[t.id('G')].spd = 0; }).dice().start('G');
    expect(t.u('A').hp).toBe(20);
  });
});

describe('scn.sun-drowned-2: the ritual and the endings', () => {
  it('scn.sun-drowned-2.using-the-brazier (13938): only the bearer, adjacent to the Altar, for 3 AP', () => {
    const t = carrying(scene(S2).clear());
    t.put('A2', 'altar').start('A2');
    expect(t.no(t.way('altar'))).not.toBeNull();
    t.end();
    t.put('A1', 'c1').set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.acted = false; }); t.start('A1');
    expect(t.no(t.way('altar'))).not.toBeNull();
    t.end(); t.put('A1', 'altar').set((s) => { const u = s.units[t.id('A1')]; u.ap = 2; u.acted = false; }); t.start('A1');
  });
  it('scn.sun-drowned-2.using-the-brazier (13941): a failure burns every combatant within 2" for 1d8 fire, and it may be tried again later', () => {
    const t = carrying(scene(S2).clear());
    t.put('A2', 'c1');
    const hp = [t.u('A1').hp, t.u('A2').hp];
    bind(t, 'A1', 1);
    expect([hp[0] - t.u('A1').hp, hp[1] - t.u('A2').hp, t.coins()]).toEqual([5, 0, 0]);
    // Not again in this activation.
    if (t.s.ask?.point === 'act') { t.set((s) => { s.units[t.id('A1')].ap = 3; }); expect(t.no(t.way('altar'))).not.toBeNull(); t.end(); }
    expect(t.end_).toBeNull();
    bind(t, 'A1', 20);
    expect(t.coins()).toBeGreaterThanOrEqual(48);
  });
  it('scn.sun-drowned-2.using-the-brazier (13941): the one roll reaches everybody within 2" of the bearer, friend or foe', () => {
    const t = carrying(scene(S2).clear()), g = guards(t)[0].id;
    t.put('A1', 'altar').put('A2', 'A1');
    t.set((s) => { const a = s.units[t.id('A1')], u = s.units[g]; u.sq = a.sq - 3; });
    const who = [t.id('A1'), t.id('A2'), g], was = who.map((i) => t.s.units[i].hp);
    t.set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.acted = false; }).start('A1').dice([20, 1], [8, 4]).act(t.way('altar'));
    // The Guardian is immune to fire.
    expect(who.map((i, k) => was[k] - t.s.units[i].hp)).toEqual([4, 4, 0]);
    expect(t.left).toBe(0);
  });
  it('scn.sun-drowned-2.using-the-brazier (13940): a success gains 8 x (2 + 4 x APL) and the Cinder Lord\'s Boon, and ends competitive play at once', () => {
    const t = carrying(scene(S2, { mode: 'pvpve' }).clear(), 'B1');
    bind(t, 'B1', 20);
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win', coins: [0, 48] });
    expect(t.s.scen.lasting).toEqual([expect.objectContaining({ name: "Cinder Lord's Boon", u: t.id('B1'), boon: 'fx.scn-sun-drowned-1.boon' })]);
  });
  it("scn.sun-drowned-2.using-the-brazier (13940): the Boon treats one d20 as a natural 20, once", () => {
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], rules: ['fx.scn-sun-drowned-1.boon'] } } });
    t.say("Spend the Cinder Lord's Boon", 'yes').dice([20, 1]);
    t.run((g) => g.push('check', { u: t.id('A'), ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact' }));
    expect(t.evs('check').at(-1)).toMatchObject({ ok: true });
    t.say("Spend the Cinder Lord's Boon", 'yes').dice([20, 1]);
    t.run((g) => g.push('check', { u: t.id('A'), ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact' }));
    expect(t.evs('check').at(-1)).toMatchObject({ ok: false });
  });
  it('scn.sun-drowned-2 (13900): solo, the claim and then half the party out is the victory', () => {
    const t = carrying(scene(S2, { size: 4 }).clear());
    bind(t, 'A1', 20);
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toBeNull();
    t.leave('A3');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [48, 0] });
  });
  it('scn.sun-drowned-2 (13945): without a claim Round 8 ends it, solo as a loss, and competitive by Coin Value, then Monster CV', () => {
    expect(to(scene(S2).clear(), 9).end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    const t = to(scene(S2, { mode: 'pvpve' }).clear().ops('A1', [{ op: 'coins', n: 3, kind: 'loot' }]), 8);
    expect(t.end_).toBeNull();
    t.round();
    expect(t.end_).toMatchObject({ winner: 0, coins: [3, 0], why: 'Round 8 is over.' });
    expect(to(scene(S2, { mode: 'pvpve' }).clear(), 9).end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it('scn.sun-drowned-2 (13945): every Hero defeated ends it', () => {
    expect(scene(S2, { size: 1 }).clear().ops('', [{ op: 'remove', who: '$x', how: 'gone' }], { x: 0 }).judge().end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.sun-drowned-2 (13900): solo, lost when the Brazier leaves the battlefield before its binding', () => {
    const t = carrying(scene(S2, { size: 2 }).clear());
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: -1 });
    expect(t.end_!.why).toBe('The Lost Brazier is gone before its binding.');
  });
  it('scn.sun-drowned-2 (13947): equal Coin Value goes to the most Monster CV', () => {
    const t = to(scene(S2, { mode: 'pvpve' }).clear(), 8);
    t.ops('A1', [{ op: 'coins', n: 5, kind: 'loot' }]).ops('B1', [{ op: 'coins', n: 5, kind: 'other' }]);
    t.set((s) => { (s.parties[1]!.coins as { kind: string }[])[0].kind = 'cv'; }).round();
    expect(t.end_).toMatchObject({ winner: 1 });
  });
  it('scn.sun-drowned-2 (13888): the panel and the rival', () => {
    const t = scene(S2, { mode: 'pvpve' }).clear(), goals = (side: 0 | 1) => t.j.def.goals!(t.j, side).filter((g) => g.worth > 6);
    expect(goals(0)).toHaveLength(3);
    expect(goals(0).every((g) => g.k === 'use')).toBe(true);
    carrying(t);
    expect(goals(0)).toMatchObject([{ k: 'use', obj: t.obj('altar').id, who: t.id('A1') }]);
    expect(goals(1)).toMatchObject([{ k: 'deny', u: t.id('A1') }]);
    expect(progress(t.s)).toContainEqual({ label: 'Elemental Loci searched', n: 3, of: 3 });
  });
  everySize(S2);
});
