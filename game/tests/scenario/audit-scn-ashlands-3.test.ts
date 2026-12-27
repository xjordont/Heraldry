// The auditor's tests of Scenarios 5 and 6 of The Ashlands (12751 to 12922). Every expected value is worked out from the manuscript line in the test's name.
import { beforeAll, describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { legal, newGame, step } from '../../src/engine/index.ts';
import { EXITS, speedOf } from '../../src/engine/move.ts';
import { ability, mods } from '../../src/engine/query.ts';
import { G2 } from '../../src/engine/space.ts';
import type { GameOptions, State } from '../../src/engine/types.ts';
import { profileOf, ready as dealt } from '../../tools/load.ts';
import { ready, table } from '../kit.ts';
import { load, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load('scn-ashlands-3'); });

const R = 'scn.ashlands-5', V = 'scn.ashlands-6', SAINT = 'mon.broken-saint-revenant', PRES = 'mon.vault-presence';
const QUIET = 'ritual-of-quiet#act.quiet', TAKE = 'picking-up-kests-reliquary#act.take';
const SEAL = 'sealing-a-binding-point#act.seal', RESEAL = 're-sealing-a-broken-binding-point#act.reseal', FORCE = 'breaking-a-binding-point#act.force';
type P = [number, number, number, number];
const five = (o: object = {}): Scene => scene(R, { lvl: 2, mode: 'pve', size: 2, ...o });
const six = (o: object = {}): Scene => scene(V, { lvl: 2, mode: 'pve', size: 2, ...o });
const comp5 = (): Scene => five({ mode: 'pvpve', variants: ['role:Theft,Sanctification'] }).clear();
const comp6 = (o: object = {}): Scene => six({ mode: 'pvpve', variants: ['role:Sealers,Openers'], ...o }).clear();
const all = (t: Scene, key: string) => t.s.units.filter((u) => u.key === key);
const presence = (t: Scene) => all(t, PRES)[0];
const cells = (t: Scene, id: string): number[] => t.s.map.features.find((f) => f.id === id)!.cells;
const foot = (t: Scene, u: { sq: number; sz: number }): number[] => { const n = Math.max(1, u.sz); return Array.from({ length: n * n }, (_, i) => u.sq + (i % n) + ((i / n) | 0) * t.s.map.w); };
const go = (t: Scene, who: string, key: string, ap?: number): Scene => { if (t.s.ask?.point === 'act') t.end(); t.put(who, key === 'altar' ? 'rel' : key).set((s) => { const u = s.units[t.id(who)]; u.ap = ap ?? u.apMax; u.acted = false; }); return t.start(who).set((s) => { if (ap) s.units[t.id(who)].ap = ap; }); };
const act = (t: Scene, who: string, key: string, how: string, ...dice: [number, number][]): Scene => go(t, who, key).dice(...dice).act(t.way(key, how)).free();
const force = (t: Scene, who: string, key: string): Scene => act(t, who, key, FORCE, ...Array.from({ length: 12 }, (): [number, number] => [20, 20]));
const POINTS = ['bp1', 'bp2', 'bp3'];
const state = (t: Scene, k: string) => t.obj(k).x!.state;
const body = (t: Scene, k: string) => t.s.units[t.obj(k).body![0]];
const breakAll = (t: Scene, who: string): Scene => { for (const p of t.s.objs.filter((o) => o.kind === 'seal')) force(t, who, p.key!); return t; };

describe('Scenario 5', () => {
  it('audit scn.ashlands-5 (12803): every member of the first two random Groups stands in its own side aisle, whatever the roll', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = five({ size: 4, seed }), g = t.s.groups.filter((x) => x.x?.rnd).slice(0, 2);
      const used = g.map((x) => ['ai1', 'ai2'].find((a) => x.units.every((i) => t.s.units[i].at !== 'in' || foot(t, t.s.units[i]).every((q) => cells(t, a).includes(q)))));
      expect([...used].sort(), `seed ${seed}`).toEqual(['ai1', 'ai2']);
    }
  });
  it('audit scn.ashlands-5 (12820): solo, both Steps and the Reliquary: 4 x coin of Steps and 6 x coin, not 2 x coin more', () => {
    const t = five().clear();
    act(t, 'A1', 'altar', TAKE);
    act(t, 'A2', 'altar', QUIET, [20, 20]);
    act(t, 'A2', 'altar', QUIET, [20, 20]);
    const before = t.coins(0);
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(t.end_!.coins[0] - before).toBe(60);
  });
  it('audit mon.broken-saint-revenant (12784): 3 Heroes of APL 6: 60 HP, AV 3, Level 5 at most, and 52 Coins', () => {
    // 5 x 3 x (2 + 6) / 2 = 60; 2 + 6/4 = 3; 2 x (2 + 24) = 52.
    for (const u of all(five({ lvl: 6, size: 3 }), SAINT)) { expect(u).toMatchObject({ hp: 60, av: 3, lvl: 5 }); expect(u.mon!.cv).toBe(52); }
  });
  it('audit mon.broken-saint-revenant.rusted-mace (12791): half the APL is added, rounded down', () => {
    const t = table({ rows: ['RA......'], who: { R: { m: SAINT }, A: { plain: [0, 0, 0, 0], side: 0 } } });
    t.set((s) => { s.apl = 5; });
    const hp = t.u('A').hp;
    t.dice([20, 20], [8, 5]).start('R');
    expect(hp - t.u('A').hp).toBe(7);
  });
  it('audit mon.broken-saint-revenant.undead (12795): Immune to Poisoned, Bleeding, Frightened, and Sleeping, and not to Slowed', () => {
    const t = five().clear(), u = all(t, SAINT)[0].id;
    t.ops('A1', ['poisoned', 'bleeding', 'frightened', 'sleeping', 'slowed'].map((c) => ({ op: 'cond', to: '$x', c, ...(c === 'poisoned' ? { d: 6 } : {}) })) as never, { x: u });
    expect(t.s.units[u].cond.map((c) => c.c)).toEqual(['slowed']);
  });
  it('audit mon.broken-saint-revenant.bound-to-altar (12796): exactly 6" is within, 6.5" is not, and each Revenant has it for itself', () => {
    const t = five().clear(), [a, b] = all(t, SAINT), free = (d: number) => t.s.map.type.findIndex((v, q) => v === 0 && t.gap(q, 'altar') === d && t.s.units.every((x) => x.at !== 'in' || x.sq !== q));
    const plus = (u: number): number => mods(t.s, 'av', u).length;
    t.put(a.name, free(6));
    expect([plus(a.id), plus(b.id)]).toEqual([1, 1]);
    t.put(a.name, free(6.5));
    expect([plus(a.id), plus(b.id)]).toEqual([0, 1]);
  });
  it('audit mon.broken-saint-revenant.condemning-gaze (12797): 6" is within, only the nearest is looked at, a Knocked Out one too (X2)', () => {
    const plain: P = [0, 0, 0, 0], h = { plain, side: 0 as const };
    const edge = table({ rows: ['R.....A.B'], who: { R: { m: SAINT }, A: h, B: h } });
    edge.dice([20, 1, 'SPI'], [8, 1]).start('R');
    expect(edge.u('A').cond.map((c) => c.c)).toContain('frightened');
    expect(edge.u('B').cond).toHaveLength(0);
    const ko = table({ rows: ['R.A..B...'], who: { R: { m: SAINT }, A: { ...h, hp: 0 }, B: h } });
    // X2: a Knocked Out enemy counts as the nearest.
    ko.free().start('R');
    expect(ko.u('B').cond.map((c) => c.c)).not.toContain('frightened');
  });
  it('audit scn.ashlands-5.ritual-of-quiet (12810): one Step for each party is no Ritual, one Hero may do both, and 1 AP is too little', () => {
    const t = comp5();
    act(t, 'A1', 'altar', QUIET, [20, 20]);
    act(t, 'B1', 'altar', QUIET, [20, 20]);
    expect(t.end_).toBeNull();
    expect(all(t, SAINT).every((u) => u.at === 'in')).toBe(true);
    go(t, 'A1', 'altar', 1);
    expect(t.no(t.way('altar', QUIET))).not.toBeNull();
    act(t, 'A1', 'altar', QUIET, [20, 20]);
    expect(t.end_).toMatchObject({ winner: 0 });
    expect(all(t, SAINT).every((u) => u.at !== 'in')).toBe(true);
  });
  it('audit scn.ashlands-5.picking-up-kests-reliquary (12812): a bearer who falls drops it, the next Hero takes it from the ground, and the altar has none to give', () => {
    const t = comp5();
    act(t, 'A1', 'altar', TAKE);
    t.end().put('A1', 'c1').hurt('A1', 'B1', 500);
    expect(t.j.bearer('rel')).toBeNull();
    expect(mods(t.s, 'speed', t.id('A1')).filter((m) => m.m.raw === -1)).toHaveLength(0);
    t.start('B2').put('B2', 'altar');
    expect(t.no(t.way('altar', TAKE))).not.toBeNull();
    act(t, 'B2', 'rel', '');
    expect(t.j.bearer('rel')?.id).toBe(t.id('B2'));
  });
});

describe('Scenario 6', () => {
  it('audit scn.ashlands-6 (12889): the Groups stand in the hall, in one corridor, and in the Chamber, and nobody inside the sealed vault', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = six({ size: 4, seed }), g = t.s.groups.filter((x) => x.x?.rnd).slice(0, 3);
      const inside = (n: number, id: string): boolean => g[n].units.every((i) => t.s.units[i].at !== 'in' || foot(t, t.s.units[i]).every((q) => cells(t, id).includes(q)));
      expect([inside(0, 'hall'), inside(1, 'fc1') || inside(1, 'fc2'), inside(2, 'cham')], `seed ${seed}`).toEqual([true, true, true]);
      expect(Math.min(...g[2].units.map((i) => Math.min(...foot(t, t.s.units[i]).map((q) => t.gap(q, 'door')))))).toBeLessThanOrEqual(1.5);
      expect(t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in' && foot(t, u).some((q) => cells(t, 'vault').includes(q)))).toEqual([]);
    }
  });
  it('audit scn.ashlands-6.binding-point-states (12861): all Broken one after the other, but never at the same time, does not open the vault', () => {
    const t = comp6();
    force(t, 'B1', 'bp1');
    force(t, 'B1', 'bp2');
    act(t, 'A1', 'bp1', RESEAL, [20, 20], [20, 20]);
    force(t, 'B1', 'bp3');
    expect([POINTS.map((k) => state(t, k)), presence(t)]).toEqual([[1, 2, 2], undefined]);
    force(t, 'B1', 'bp1');
    expect(presence(t)?.at).toBe('in');
  });
  it('audit scn.ashlands-6.the-binding-points (12897): 22 HP at APL 5, and AV 1 takes 1 from a blow', () => {
    const t = comp6({ lvl: 5 });
    expect(body(t, 'bp2')).toMatchObject({ hp: 22, av: 1 });
    t.ops('B1', [{ op: 'damage', to: '$x', roll: '5', type: 'slashing' }], { x: body(t, 'bp2').id });
    expect(body(t, 'bp2').hp).toBe(18);
  });
  it('audit scn.ashlands-6.sealing-a-binding-point (12901): after a failure the same Point waits for a later activation, but another Point does not', () => {
    const t = comp6();
    go(t, 'A1', 'bp2', 8).dice([20, 1], [4, 1]).act(t.way('bp2', SEAL)).free();
    expect(t.no(t.way('bp2', SEAL))).not.toBeNull();
    t.put('A1', 'bp1');
    expect(t.no(t.way('bp1', SEAL))).toBeNull();
    act(t, 'A2', 'bp2', SEAL, [20, 1], [4, 1]);
    act(t, 'A1', 'bp2', SEAL, [20, 20]);
    expect(state(t, 'bp2')).toBe(1);
  });
  it('audit scn.ashlands-6.sealing-a-binding-point (12900): a damaged Point gains 3 HP and is not mended', () => {
    const t = comp6();
    t.set(() => { body(t, 'bp2').hp = 5; });
    act(t, 'A1', 'bp2', SEAL, [20, 20]);
    expect(body(t, 'bp2')).toMatchObject({ hp: 8, av: 2 });
  });
  it('audit scn.ashlands-6.re-sealing-a-broken-binding-point (12904): at APL 1 half of 14 and 3 more, AV 2 after a Sealed Point broke, and no second try at once', () => {
    const t = comp6({ lvl: 1 });
    act(t, 'A1', 'bp2', SEAL, [20, 20]);
    force(t, 'B1', 'bp2');
    go(t, 'A1', 'bp2', 8).dice([20, 1], [20, 20], [4, 1]).act(t.way('bp2', RESEAL)).free();
    expect(t.no(t.way('bp2', RESEAL))).not.toBeNull();
    act(t, 'A1', 'bp2', RESEAL, [20, 20], [20, 20]);
    expect(body(t, 'bp2')).toMatchObject({ hp: 10, av: 2 });
  });
  it('audit scn.ashlands-6.breaking-a-binding-point (12907): a failed attempt may be repeated at once, and a Broken Point cannot be forced', () => {
    const t = comp6();
    go(t, 'B1', 'bp2', 8).dice([20, 1]).act(t.way('bp2', FORCE)).free();
    expect(t.no(t.way('bp2', FORCE))).toBeNull();
    t.dice([20, 20]).act(t.way('bp2', FORCE)).free();
    expect(state(t, 'bp2')).toBe(2);
    expect(t.no(t.way('bp2', FORCE))).not.toBeNull();
  });
  it('audit scn.ashlands-6.the-vault-opens (12885): the Vault Presence stands adjacent to the iron door, also when the Chamber side is crowded', () => {
    const t = comp6({ size: 4 });
    force(t, 'B1', 'bp1');
    force(t, 'B1', 'bp3');
    go(t, 'B1', 'bp2');
    const near = cells(t, 'cham').filter((q) => t.gap(q, 'door') <= 1.5 && t.s.units.every((u) => u.at !== 'in' || u.kind !== 'hero' || u.sq !== q)).sort((a, b) => t.gap(a, 'bp2') - t.gap(b, 'bp2'));
    ['A1', 'A2', 'A3', 'A4', 'B2', 'B3', 'B4'].forEach((h, i) => { if (near[i] !== undefined) t.put(h, near[i]); });
    t.set((s) => { s.units[t.id('B1')].ab![0] = 40; });
    const n = t.ev.length;
    t.act(t.way('bp2', FORCE));
    expect(t.ev.slice(n).filter((e) => e.t === 'check' && e.ab === 'SPI')).toHaveLength(8);
    expect(presence(t).at).toBe('in');
    expect(t.gap(presence(t).sq, 'door')).toBeLessThanOrEqual(1.5);
  });
  it('audit scn.ashlands-6.the-vault-record (12911): not before the vault opens, even for a Hero beside the lectern, and not after it is shut', () => {
    const t = comp6();
    go(t, 'B1', 'rec');
    expect(t.no(t.way('rec'))).not.toBeNull();
    breakAll(t, 'B1');
    go(t, 'B1', 'rec');
    expect(t.no(t.way('rec'))).toBeNull();
  });
  it('audit mon.vault-presence (12863): 3 Heroes of APL 8: 165 HP, AV 4, Level 10 at most, and 136 Coins', () => {
    // 5 x 3 x (6 + 16) / 2 = 165; 2 + 8/3 = 4; 8 + 3 = 11, at most 10; 4 x (2 + 32) = 136.
    const p = presence(breakAll(six({ lvl: 8, size: 3 }).clear(), 'A1'));
    expect(p).toMatchObject({ hpMax: 165, av: 4, lvl: 10 });
    expect(p.mon!.cv).toBe(136);
  });
  it('audit mon.vault-presence.pressure-wave (12873): being hostile to all, it takes another Monster in the cone, which fails without a roll', () => {
    const t = table({ rows: ['P.A...........', '..W...........'], who: { P: { m: PRES }, A: { plain: [0, 0, 0, 0], side: 0 }, W: { m: 'mon.dire-wolf', group: 2 } } });
    t.set((s) => { s.groups[t.u('P').group - 1].hostileToAll = true; });
    t.dice([20, 20, 'STR']).start('P');
    expect(t.u('W').cond.map((c) => c.c)).toContain('prone');
    expect(t.u('A').cond).toHaveLength(0);
    expect(t.left).toBe(0);
  });
  it('audit mon.vault-presence.leaking-touch (12876): two failures cost 1 SPI, not 2, and it lasts beyond the round', () => {
    const t = table({ rows: ['P.A.......'], who: { P: { m: PRES }, A: { plain: [0, 0, 0, 0], side: 0, hp: 60 } } });
    t.dice([20, 20, 'STR']).start('P').free();
    for (let i = 0; i < 2; i++) { t.round(); t.dice([6, 1, 'Recharge'], [10, 6], [20, 1, 'SPI']).start('P').free(); }
    expect(ability(t.s, t.u('A'), 'SPI')).toBe(-1);
    t.round().round();
    expect(ability(t.s, t.u('A'), 'SPI')).toBe(-1);
  });
  it('audit mon.vault-presence.undead (12880): Immune to Poisoned, Bleeding, Frightened, and Sleeping', () => {
    const t = breakAll(comp6(), 'B1'), u = presence(t).id;
    t.ops('A1', ['poisoned', 'bleeding', 'frightened', 'sleeping'].map((c) => ({ op: 'cond', to: '$x', c, ...(c === 'poisoned' ? { d: 6 } : {}) })) as never, { x: u });
    expect(t.s.units[u].cond).toHaveLength(0);
  });
  it('audit mon.vault-presence.incorporeal (12881): fire damage that is no weapon is not halved', () => {
    const t = breakAll(comp6(), 'B1'), u = presence(t).id, hp = t.s.units[u].hp;
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '10', type: 'fire' }], { x: u });
    expect(hp - t.s.units[u].hp).toBe(10);
  });
  it('audit mon.vault-presence.bound-to-the-door (12882): one Sealed Point binds it to 6", and it is free again when that Point breaks', () => {
    const t = breakAll(comp6(), 'B1'), u = presence(t).id, leash = (): number => mods(t.s, 'leash', u).length;
    t.put(presence(t).name, 'c1');
    expect(leash()).toBe(0);
    act(t, 'A1', 'bp3', RESEAL, [20, 20], [20, 20]);
    expect(leash()).toBe(1);
    force(t, 'B1', 'bp3');
    expect(leash()).toBe(0);
  });
  it('audit mon.vault-presence.vault-pressure (12883): it works on Sealers too while Points are Sealed, and not on the square outside the Chamber', () => {
    const t = comp6(), hall = cells(t, 'hall');
    act(t, 'A1', 'bp1', SEAL, [20, 20]);
    t.end();
    t.put('A1', cells(t, 'cham')[20]).put('B1', cells(t, 'cham')[27]).put('A2', hall[0]).put('B2', hall[5]);
    const hp = ['A1', 'A2', 'B1', 'B2'].map((k) => t.u(k).hp);
    t.dice([20, 1, 'SPI'], [4, 2], [20, 1, 'SPI'], [4, 2]);
    t.fire('roundEnd');
    expect(['A1', 'A2', 'B1', 'B2'].map((k, i) => hp[i] - t.u(k).hp).map(Boolean)).toEqual([true, false, true, false]);
  });
  it('audit scn.ashlands-6 (12922): damage to the Presence breaks the tie also after it was removed', () => {
    const t = breakAll(comp6(), 'B1');
    t.hurt(presence(t).name, 'A2', 5).put(presence(t).name, 'c1');
    for (const k of POINTS) act(t, 'A1', k, RESEAL, [20, 20], [20, 20]);
    expect(presence(t).at).toBe('gone');
    force(t, 'B1', 'bp1');
    t.until(9);
    expect(t.end_).toMatchObject({ winner: 0, coins: [0, 0] });
  });
});

/* ---- The second auditor, who closed the batch. ---- */
describe('Scenarios 5 and 6: the corrections, looked at again', () => {
  const beside = (t: Scene, u: { sq: number; sz: number }, k: string): boolean => foot(t, u).some((q) => t.gap(q, k) <= 1.5);
  it('closer scn.ashlands-6 (12891): with fewer Binding Points, Group 3 still stands at one that was placed, and adjacent to the door', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = six({ size: 2, seed }), g = t.s.groups.filter((x) => x.x?.rnd)[2], pts = t.s.objs.filter((o) => o.kind === 'seal').map((o) => o.key!);
      expect(pts).toHaveLength(2);
      expect(g.awake).toBe(true);
      expect(g.units.some((i) => pts.some((k) => beside(t, t.s.units[i], k)) && beside(t, t.s.units[i], 'door')), `seed ${seed}, ${pts}`).toBe(true);
    }
  });
  it('closer scn.ashlands-6 (12889): in competitive play and at other Levels the Groups keep to their places as well, and share no square', () => {
    for (const lvl of [1, 8]) for (let seed = 21; seed <= 25; seed++) {
      const t = six({ mode: 'pvpve', size: 4, lvl, seed }), g = t.s.groups.filter((x) => x.x?.rnd).slice(0, 3);
      const inside = (n: number, id: string): boolean => g[n].units.every((i) => t.s.units[i].at === 'in' && foot(t, t.s.units[i]).every((q) => cells(t, id).includes(q)));
      expect([inside(0, 'hall'), inside(1, 'fc1') || inside(1, 'fc2'), inside(2, 'cham')], `level ${lvl}, seed ${seed}`).toEqual([true, true, true]);
      const l = t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in').flatMap((u) => foot(t, u));
      expect(new Set(l).size).toBe(l.length);
    }
  });
  it('closer scn.ashlands-5 (12803): in competitive play and at other Levels the Groups keep to their aisles as well', () => {
    for (const lvl of [1, 8]) for (let seed = 21; seed <= 25; seed++) {
      const t = five({ mode: 'pvpve', size: 4, lvl, seed }), g = t.s.groups.filter((x) => x.x?.rnd).slice(0, 2);
      const used = g.map((x) => ['ai1', 'ai2'].find((a) => x.units.every((i) => t.s.units[i].at === 'in' && foot(t, t.s.units[i]).every((q) => cells(t, a).includes(q)))));
      expect([...used].sort(), `level ${lvl}, seed ${seed}`).toEqual(['ai1', 'ai2']);
    }
  });
  it("closer scn.ashlands-5 (12803, 15265): a Group that Scout's Vantage has repositioned into the nave stays there", async () => {
    const db = await ready('scn-ashlands-3');
    let moved = 0;
    for (let seed = 1; seed <= 12 && moved < 2; seed++) {
      const parties = dealt(db, R, 1, 1, picker(seed));
      let s: State = newGame({ seed, mode: 'pve', profile: profileOf(R), scenario: R, size: 1, weather: 'none', variants: ['sec:none'] } as GameOptions, { parties, carried: { shift: [{ side: 0, n: 4, ent: 'jny.ashlands.8' }] } } as never).state;
      const nave = s.map.features.find((f) => f.id === 'nave')!.cells;
      let to = -1;
      for (let i = 0; i < 400 && s.ask && s.round < 1; i++) {
        const sq = /up to 4" from here/.test(s.ask.title) ? s.ask.options.map((o) => Number(o.id.slice(3))).filter((q) => nave.includes(q)).at(-1) : undefined;
        if (sq !== undefined) to = sq;
        s = step(s, sq !== undefined ? { n: s.ask.n, pick: [`sq:${sq}`] } : legal.fallback(s, s.ask)!).state;
      }
      if (to < 0) continue;
      moved++;
      expect(s.units.some((u) => u.kind === 'monster' && u.at === 'in' && u.sq === to), `seed ${seed}`).toBe(true);
    }
    expect(moved).toBe(2);
  });
  it('closer scn.ashlands-5 (12821): only what was extracted counts: a Bone Fragment still in the hand after Round 8 wins nothing', () => {
    const t = comp5();
    act(t, 'A1', 'bf1', '');
    act(t, 'B1', 'bf2', '');
    t.leave('B1').until(9);
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 20] });
  });
  it('closer scn.ashlands-5 (12755): a party with the role of Theft may still win by the Ritual, 4 x coin of Steps and 2 x coin', () => {
    const t = comp5();
    all(t, SAINT).forEach((u) => t.set((s) => { s.units[u.id].at = 'gone'; }));
    act(t, 'A1', 'altar', QUIET, [20, 20]);
    act(t, 'A2', 'altar', QUIET, [20, 20]);
    expect(t.end_).toMatchObject({ winner: 0, coins: [60, 0] });
  });
  it('closer scn.ashlands-6.sealing-a-binding-point (12901): a failure closes that Point to this Hero alone, two Points at once, and the next round opens both', () => {
    const t = comp6();
    go(t, 'A1', 'bp2', 9).dice([20, 1], [4, 1]).act(t.way('bp2', SEAL)).free();
    t.put('A1', 'bp1').dice([20, 1], [4, 1]).act(t.way('bp1', SEAL)).free();
    expect(t.no(t.way('bp1', SEAL))).not.toBeNull();
    t.put('A1', 'bp2');
    expect(t.no(t.way('bp2', SEAL))).not.toBeNull();
    t.put('A1', 'c1');
    go(t, 'A2', 'bp2');
    expect(t.no(t.way('bp2', SEAL))).toBeNull();
    t.end().round();
    go(t, 'A1', 'bp2');
    expect(t.no(t.way('bp2', SEAL))).toBeNull();
    expect([state(t, 'bp1'), state(t, 'bp2')]).toEqual([0, 0]);
  });
  it('closer scn.ashlands-6.sealing-a-binding-point (12899): not a Broken Point, not for 1 AP, and not in solo play, which has no Sealers (12846)', () => {
    const t = comp6();
    go(t, 'A1', 'bp2', 1);
    expect(t.no(t.way('bp2', SEAL))).not.toBeNull();
    force(t, 'B1', 'bp2');
    go(t, 'A1', 'bp2', 9);
    expect(t.no(t.way('bp2', SEAL))).not.toBeNull();
    const solo = six().clear();
    go(solo, 'A1', 'bp2', 9);
    expect(solo.no(solo.way('bp2', SEAL))).not.toBeNull();
  });
  it('closer scn.ashlands-6.re-sealing-a-broken-binding-point (12903): 3 AP and not 2, not an Unsealed Point, and after a failure another Hero may try', () => {
    const t = comp6();
    go(t, 'A1', 'bp1', 9);
    expect(t.no(t.way('bp1', RESEAL))).not.toBeNull();
    force(t, 'B1', 'bp2');
    go(t, 'A1', 'bp2', 2);
    expect(t.no(t.way('bp2', RESEAL))).not.toBeNull();
    const hp = t.u('A1').hp;
    go(t, 'A1', 'bp2', 9).dice([20, 20], [20, 1], [4, 4]).act(t.way('bp2', RESEAL)).free();
    expect([hp - t.u('A1').hp, state(t, 'bp2')]).toEqual([4, 2]);
    expect(t.no(t.way('bp2', RESEAL))).not.toBeNull();
    t.put('A1', 'c1');
    act(t, 'A2', 'bp2', RESEAL, [20, 20], [20, 20]);
    // Printed 16, half of it 8, and 3 more.
    expect([state(t, 'bp2'), body(t, 'bp2').hp, body(t, 'bp2').av]).toEqual([1, 11, 2]);
  });
  it('closer scn.ashlands-6.the-vault-opens (12909): "each Hero on the battlefield" is also one who is Knocked Out, and none who has left', () => {
    const t = comp6();
    force(t, 'B1', 'bp1');
    force(t, 'B1', 'bp3');
    t.end().fell('A2', 'B1').set((s) => { s.units[t.id('A1')].at = 'escaped'; s.units[t.id('A1')].sq = -1; });
    go(t, 'B1', 'bp2').set((s) => { s.units[t.id('B1')].ab![0] = 40; });
    expect(t.u('A2')).toMatchObject({ hp: 0, at: 'in' });
    const n = t.ev.length;
    t.act(t.way('bp2', FORCE));
    const who = t.ev.slice(n).filter((e) => e.t === 'check' && e.ab === 'SPI').map((e) => (e as unknown as { u: number }).u);
    expect(who.sort()).toEqual(['A2', 'B1', 'B2'].map((k) => t.id(k)).sort());
  });
  it('closer scn.ashlands-6.the-vault-opens (12885): with every square of the Chamber beside the door taken, it stands beside the door in the vault', () => {
    const t = comp6({ size: 4 });
    force(t, 'B1', 'bp1');
    force(t, 'B1', 'bp3');
    t.end();
    const row = cells(t, 'cham').filter((q) => t.gap(q, 'door') <= 1.5);
    expect(row).toHaveLength(6);
    // D-912: the Binding Point is in the door itself, so B1 stands on one of the six.
    ['A1', 'A2', 'A3', 'A4', 'B2', 'B3'].forEach((h) => t.put(h, 'c1'));
    const own = row.find((q) => t.gap(q, 'bp2') === 1)!;
    t.put('B4', 'c2').put('B1', own);
    ['A1', 'A2', 'A3', 'A4', 'B2'].forEach((h, i) => t.put(h, row.filter((q) => q !== own)[i]));
    t.set((s) => { const u = s.units[t.id('B1')]; u.ap = u.apMax; u.acted = false; }).start('B1').set((s) => { s.units[t.id('B1')].ab![0] = 40; });
    t.act(t.way('bp2', FORCE));
    expect(t.gap(presence(t).sq, 'door')).toBeLessThanOrEqual(1.5);
    expect(row).not.toContain(presence(t).sq);
    expect(cells(t, 'vault')).toContain(presence(t).sq);
  });
  it('closer scn.ashlands-6.the-vault-opens (12909): when it closes, a Record still inside is lost also from the hands of a Hero inside, and one that was carried out is not', () => {
    for (const inside of [true, false]) {
      const t = breakAll(comp6(), 'B1');
      t.put(presence(t).name, 'c1');
      act(t, 'B1', 'rec', '');
      t.end().put('B1', inside ? cells(t, 'vault')[20] : 'c2');
      // D-912: beside each Point in the Chamber, and not in the open door.
      for (const k of POINTS) { go(t, 'A1', k); t.end().put('A1', cells(t, 'cham').find((q) => t.gap(q, k) === 1)!).set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; }).start('A1').dice([20, 20], [20, 20]).act(t.way(k, RESEAL)).free(); }
      expect(presence(t).at).toBe('gone');
      expect([!!t.obj('rec').gone, t.j.bearer('rec')?.id]).toEqual(inside ? [true, undefined] : [false, t.id('B1')]);
      expect(t.u('B1').carry).toHaveLength(inside ? 0 : 1);
    }
  });
  it('closer scn.ashlands-6 (12918, 12919): a Record escaped with wins for the Openers, and the killing blow then pays nothing', () => {
    const t = breakAll(comp6(), 'B1');
    t.fell(presence(t).name, 'A1');
    act(t, 'B1', 'rec', '');
    t.leave('B1');
    // 4 x coin of CV for A1's party, and no 4 x coin more.
    expect(t.end_).toMatchObject({ winner: 1, coins: [40, 80] });
  });
  it('closer mon.vault-presence.vault-pressure (12883): "each Hero in the central Chamber" is also one who is Knocked Out: 1 Wound more', () => {
    const t = comp6();
    t.put('A1', cells(t, 'cham')[20]).fell('A1', 'B1').set((s) => { const u = s.units[t.id('A1')]; u.ab![3] = -40; u.wounds = 1; u.hp = 0; });
    t.fire('roundEnd');
    expect(t.ev.filter((e) => e.t === 'damage').at(-1)).toMatchObject({ type: 'psychic' });
    expect(t.u('A1').wounds).toBe(2);
  });
});

/* ---- Sweep 3: the corrections of the closer, by another auditor. ---- */
describe('sweep 3, auditor e1', () => {
  const seal = (t: Scene, who: string, k: string): Scene => act(t, who, k, SEAL, [20, 20]);
  it("sweep scn.ashlands-6 (12890, 15265): a Group that Scout's Vantage has taken out of its area stays there", async () => {
    const db = await ready('scn-ashlands-3');
    let moved = 0;
    for (let seed = 1; seed <= 16 && moved < 2; seed++) {
      const parties = dealt(db, V, 1, 1, picker(seed));
      let s: State = newGame({ seed, mode: 'pve', profile: profileOf(V), scenario: V, size: 1, weather: 'none', variants: ['sec:none'] } as GameOptions, { parties, carried: { shift: [{ side: 0, n: 4, ent: 'jny.ashlands.8' }] } } as never).state;
      const own = s.map.features.filter((f) => ['hall', 'fc1', 'fc2', 'cham'].includes(f.id)).flatMap((f) => f.cells);
      let to = -1;
      for (let i = 0; i < 400 && s.ask && s.round < 1; i++) {
        const sq = /up to 4" from here/.test(s.ask.title) ? s.ask.options.map((o) => Number(o.id.slice(3))).filter((q) => !own.includes(q)).at(-1) : undefined;
        if (sq !== undefined) to = sq;
        s = step(s, sq !== undefined ? { n: s.ask.n, pick: [`sq:${sq}`] } : legal.fallback(s, s.ask)!).state;
      }
      if (to < 0) continue;
      moved++;
      expect(s.units.some((u) => u.kind === 'monster' && u.at === 'in' && u.sq === to), `seed ${seed}`).toBe(true);
    }
    expect(moved).toBe(2);
  });
  it('sweep scn.ashlands-6 (12848, 12858, 12859): the Chamber is 6" by 6", the Record lies 3" beyond the door, and the Chests in the flanking corridors', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const t = six({ seed, size: 3 }), w = t.s.map.w, xs = cells(t, 'cham').map((q) => q % w), ys = cells(t, 'cham').map((q) => Math.floor(q / w));
      expect([cells(t, 'cham').length, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]).toEqual([36, 5, 5]);
      expect(cells(t, 'vault')).toContain(t.obj('rec').sq);
      expect(t.gap('rec', 'door')).toBe(3);
      for (const c of ['c1', 'c2']) expect([...cells(t, 'fc1'), ...cells(t, 'fc2')], `seed ${seed}`).toContain(t.obj(c).sq);
    }
  });
  it('sweep scn.ashlands-6 (12917): all Sealed within the round ends nothing, and one Point broken before its end takes the victory away', () => {
    const t = comp6();
    for (const k of POINTS) seal(t, 'A1', k);
    expect(t.end_).toBeNull();
    force(t, 'B1', 'bp1');
    t.end().round();
    expect(t.end_).toBeNull();
    act(t, 'A1', 'bp1', RESEAL, [20, 20], [20, 20]);
    t.end().round();
    expect(t.end_).toMatchObject({ winner: 0, coins: [80, 0] });
  });
  it('sweep scn.ashlands-6 (12846): solo, the Record out alone is not half of three Heroes, and two are', () => {
    const t = six({ size: 3 }).clear();
    breakAll(t, 'A1');
    t.put(presence(t).name, 'c1');
    act(t, 'A1', 'rec', '');
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('sweep scn.ashlands-6.the-vault-opens (12909): the first time only: broken again after a new Seal, there is no second Presence and no Check', () => {
    const t = breakAll(comp6(), 'B1');
    t.put(presence(t).name, 'c1');
    act(t, 'A1', 'bp2', RESEAL, [20, 20], [20, 20]);
    const n = t.ev.length;
    force(t, 'B1', 'bp2');
    expect(all(t, PRES)).toHaveLength(1);
    expect(t.ev.slice(n).filter((e) => e.t === 'check' && e.ab === 'SPI')).toHaveLength(0);
  });
  it('sweep scn.ashlands-6.the-vault-opens (12909): Frightened ends with the round, the door is a way while it is open, and shut for good it is none, whatever breaks', () => {
    const t = comp6(), door = cells(t, 'door');
    const shut = (): boolean => door.every((q) => G2(t.s).type[q] !== 0);
    expect(shut()).toBe(true);
    force(t, 'B1', 'bp1'); force(t, 'B1', 'bp2');
    go(t, 'B1', 'bp3').set((s) => { for (const u of s.units) if (u.kind === 'hero') u.luck = 0; });
    t.set((s) => { s.units[t.id('B1')].ab![0] = 40; for (const k of ['A1', 'A2', 'B1', 'B2']) s.units[t.id(k)].ab![3] = -40; });
    t.act(t.way('bp3', FORCE)).free();
    const scared = (): number => ['A1', 'A2', 'B1', 'B2'].filter((k) => t.u(k).cond.some((c) => c.c === 'frightened')).length;
    // B2 is a Believer, who is Immune to Frightened (2522).
    expect([scared(), shut()]).toEqual([3, false]);
    t.end().round();
    expect(scared()).toBe(0);
    t.set((s) => { for (const k of ['A1', 'A2']) s.units[t.id(k)].ab![3] = 3; });
    t.put(presence(t).name, 'c1');
    for (const k of POINTS) act(t, 'A1', k, RESEAL, [20, 20], [20, 20]);
    expect([shut(), presence(t).at, t.coins(0)]).toEqual([true, 'gone', 0]);
    for (const k of POINTS) force(t, 'B1', k);
    expect([shut(), all(t, PRES).filter((u) => u.at === 'in').length]).toEqual([true, 0]);
  });
  it('sweep mon.vault-presence.vault-pressure (12883): a pass hurts nobody, and once the vault has opened nobody checks, also after it is shut again', () => {
    const t = comp6();
    t.put('A1', cells(t, 'cham')[20]);
    const hp = t.u('A1').hp;
    t.dice([20, 20, 'SPI']).fire('roundEnd');
    expect([t.u('A1').hp, t.left]).toEqual([hp, 0]);
    breakAll(t.free(), 'B1'); t.end();
    const spi = (): number => { const n = t.ev.length; t.put('A1', cells(t, 'cham')[20]).free().fire('roundEnd'); return t.ev.slice(n).filter((e) => e.t === 'check' && e.ab === 'SPI').length; };
    expect(spi()).toBe(0);
    t.put(presence(t).name, 'c1');
    for (const k of POINTS) act(t, 'A1', k, RESEAL, [20, 20], [20, 20]);
    t.end();
    expect(spi()).toBe(0);
  });
  it('sweep mon.vault-presence.vault-pressure (12883): two of three Points Broken is not open, and the doorway of the Chamber counts as the square it is', () => {
    const t = comp6();
    force(t, 'B1', 'bp1'); force(t, 'B1', 'bp3'); t.end();
    for (const k of ['A1', 'A2', 'B1', 'B2']) t.put(k, 'c1');
    t.put('A1', cells(t, 'cham')[0]);
    const n = t.ev.length;
    t.fire('roundEnd');
    expect(t.ev.slice(n).filter((e) => e.t === 'check' && e.ab === 'SPI').map((e) => (e as unknown as { u: number }).u)).toEqual([t.id('A1')]);
  });
  it('sweep scn.ashlands-5 (12780, 12814): the Reliquary slows its carrier by 1" until it is put down, and any edge will do', () => {
    const t = comp5(), was = speedOf(t.s, t.u('A1'), 'walk');
    act(t, 'A1', 'altar', TAKE);
    expect(speedOf(t.s, t.u('A1'), 'walk')).toBe(was - 2);
    t.end().fell('A1', 'B1');
    expect(t.j.bearer('rel')).toBeFalsy();
    expect(EXITS.of(t.s, t.u('A1')) ?? null).toBeNull();
    act(t, 'A2', 'rel', '');
    const x = EXITS.of(t.s, t.u('A2'))!.cells, w = t.s.map.w;
    expect([x.some((q) => q < w), x.some((q) => q >= w * (t.s.map.h - 1)), x.some((q) => q % w === 0), x.some((q) => q % w === w - 1)]).toEqual([true, true, true, true]);
  });
  it('sweep scn.ashlands-5 (12810, 12818): one Step of each party completes nothing, and each keeps its Coins', () => {
    const t = comp5();
    act(t, 'A1', 'altar', QUIET, [20, 20]);
    act(t, 'B1', 'altar', QUIET, [20, 20]);
    expect(t.end_).toBeNull();
    expect([t.coins(0), t.coins(1)]).toEqual([20, 20]);
    act(t, 'B2', 'altar', QUIET, [20, 20]);
    // 3 times 2 x coin for two Steps and the Ritual, and the CV of the two Revenants who fall, 20 each.
    expect(t.end_).toMatchObject({ winner: 1, coins: [20, 60 + 40] });
  });
});
