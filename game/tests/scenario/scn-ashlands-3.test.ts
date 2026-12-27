// The Reliquary of Broken Saints (12751) and The Iron-Vein Vault (12825). Scenes are level 2: APL 2, so `coin` is 2 + 4 x 2 = 10.
import { beforeAll, describe, expect, it } from 'vitest';
import { ability } from '../../src/engine/query.ts';
import { table } from '../kit.ts';
import { everySize, load, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load('scn-ashlands-3'); });

const R = 'scn.ashlands-5', V = 'scn.ashlands-6';
const QUIET = 'ritual-of-quiet#act.quiet', TAKE = 'picking-up-kests-reliquary#act.take';
const SEAL = 'sealing-a-binding-point#act.seal', RESEAL = 're-sealing-a-broken-binding-point#act.reseal', FORCE = 'breaking-a-binding-point#act.force';
const five = (o: Parameters<typeof scene>[1] = {}): Scene => scene(R, { lvl: 2, ...o });
const six = (o: Parameters<typeof scene>[1] = {}): Scene => scene(V, { lvl: 2, ...o });
const solo6 = (size = 4): Scene => six({ mode: 'pve', size }).clear();
const comp5 = (roles = 'Theft,Sanctification'): Scene => five({ mode: 'pvpve', size: 2, variants: [`role:${roles}`] }).clear();
const comp6 = (): Scene => six({ mode: 'pvpve', size: 2, variants: ['role:Sealers,Openers'] }).clear();
const saints = (t: Scene) => t.s.units.filter((u) => u.key === 'mon.broken-saint-revenant');
const awake = (t: Scene): boolean => t.s.groups[saints(t)[0].group - 1].awake;
const presence = (t: Scene) => t.s.units.find((u) => u.key === 'mon.vault-presence');
const points = (t: Scene) => t.s.objs.filter((o) => o.kind === 'seal');
const body = (t: Scene, k: string) => t.s.units[t.obj(k).body![0]];
/** A free activation beside the object. */
const ready = (t: Scene, who: string, key: string): Scene => { if (t.s.ask?.point === 'act') t.end(); t.put(who, key === 'altar' ? 'rel' : key).set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; }); return t.start(who); };
const ritual = (t: Scene, who: string, die = 20): Scene => { ready(t, who, 'altar'); t.dice([20, die]); return t.act(t.way('altar', QUIET)).free(); return t.end().put(who, who.startsWith('A') ? 'c1' : 'c2'); };
const force = (t: Scene, who: string, key: string): Scene => { ready(t, who, key); t.dice(...Array.from({ length: 12 }, (): [number, number] => [20, 20])); return t.act(t.way(key, FORCE)).free(); };
const seal = (t: Scene, who: string, key: string, how = SEAL, die = 20): Scene => { ready(t, who, key); if (how === RESEAL) t.dice([20, die], [20, die]); else t.dice([20, die]); return t.act(t.way(key, how)).free(); };
const breakAll = (t: Scene, who: string): Scene => { for (const p of points(t)) force(t, who, p.key); return t; };
/** Takes the Vault Presence off the board, so that it is in nobody's way. */
const banish = (t: Scene): Scene => t.set((s) => { const p = s.units.find((u) => u.key === 'mon.vault-presence'); if (p) p.at = 'gone'; });
const patched = (t: Scene): boolean => t.s.patches.some((p) => p.name === 'Iron door, open');

describe('Scenario 5: the board', () => {
  it('scn.ashlands-5 (12778): the Reliquary, two Bone Fragments, two Chests, and two Resting Revenants beside the altar', () => {
    const t = five({ mode: 'pve', size: 4 });
    expect(t.obj('rel')).toMatchObject({ cv: 60, name: "Kest's Reliquary" });
    expect([t.obj('bf1').cv, t.obj('bf2').cv]).toEqual([20, 20]);
    for (const c of ['c1', 'c2']) expect(t.obj(c).x).toMatchObject({ mode: 'dis', n: 1 });
    expect(t.obj('altar').cells!.length).toBeGreaterThan(4);
    expect(t.gap('rel', 'altar')).toBe(0);
    expect(saints(t)).toHaveLength(2);
    for (const u of saints(t)) expect(t.gap(u.sq, 'altar')).toBeLessThanOrEqual(1.5);
    expect(awake(t)).toBe(false);
    expect(t.s.scen.clock).toBe('clock.swarm');
  });
  it('scn.ashlands-5 (12801): the two random Groups Rest in the aisles, at every size', () => {
    for (let size = 1; size <= 4; size++) {
      const t = five({ mode: 'pve', size }), rnd = t.s.groups.filter((g) => g.x?.rnd);
      expect(rnd.length).toBeGreaterThan(0);
      expect(rnd.every((g) => !g.awake)).toBe(true);
    }
  });
  it('scn.ashlands-5 (12755): solo and cooperative play takes Sanctification', () => {
    expect((five({ mode: 'pve', size: 2 }).s.scen.roles as string[])[0]).toBe('Sanctification');
  });
});

describe('the Broken Saint Revenants', () => {
  it('mon.broken-saint-revenant (12784): HP, AV, LVL, CV, and Speed from the table', () => {
    const t = five({ mode: 'pve', size: 4 });
    for (const u of saints(t)) expect(u).toMatchObject({ hp: 40, av: 2, lvl: 3, spd: 10, sz: 1 });
    expect(saints(t)[0].mon!.cv).toBe(20);
    expect(saints(five({ mode: 'pve', size: 1 }))[0].hp).toBe(10);
  });
  it('mon.broken-saint-revenant.rusted-mace (12791): 1d8 + APL/2 blunt, and no AV for the hero with none', () => {
    const t = table({ rows: ['RA......'], who: { R: { m: 'mon.broken-saint-revenant' }, A: { plain: [0, 0, 0, 0], side: 0 } } });
    const hp = t.u('A').hp;
    t.dice([20, 20], [8, 5]).start('R');
    expect(t.evs('damage').at(-1)).toMatchObject({ type: 'blunt' });
    // The table kit's APL is 1, and 1/2 rounds down: 5 + 0.
    expect(hp - t.u('A').hp).toBe(5 + Math.floor(t.s.apl / 2));
  });
  it('mon.broken-saint-revenant.undead (12795): the universal ability holds', () => {
    expect(saints(five({ mode: 'pve', size: 2 }))[0].tags).toContain('undead');
  });
  it('mon.broken-saint-revenant.bound-to-altar (12796): +1 AV within 6" of the altar, and not farther', () => {
    const t = five({ mode: 'pve', size: 2 }).clear(), u = saints(t)[0].id;
    const av = (): number => { let n = 0; t.run((g) => { n = g.s.units[u].av; }); return n; };
    expect(av()).toBe(2);
    const hit = (): number => { const hp = t.s.units[u].hp; t.ops('A1', [{ op: 'damage', to: '$x', roll: '10', type: 'slashing' }], { x: u }); const d = hp - t.s.units[u].hp; t.set((s) => { s.units[u].hp = hp; }); return d; };
    expect(hit()).toBe(7);
    const w = t.s.map.w, far = t.s.map.type.findIndex((v, q) => v === 0 && t.gap(q, 'altar') > 6 && t.gap(q, 'altar') <= 8 && q % w > 0 && t.s.units.every((x) => x.at !== 'in' || x.sq !== q));
    t.put(String(saints(t)[0].name), far);
    expect(hit()).toBe(8);
  });
  it('mon.broken-saint-revenant.condemning-gaze (12797): at the start of the activation the nearest enemy within 6" makes a SPI Check or is Frightened', () => {
    const who = { R: { m: 'mon.broken-saint-revenant' }, A: { plain: [0, 0, 0, 0] as [number, number, number, number], side: 0 as const }, B: { plain: [0, 0, 0, 0] as [number, number, number, number], side: 0 as const } };
    const t = table({ rows: ['R...A.......B'], who });
    t.dice([20, 1, 'SPI'], [8, 1]).start('R');
    expect(t.u('A').cond.map((c) => c.c)).toContain('frightened');
    expect(t.u('B').cond).toHaveLength(0);
    const pass = table({ rows: ['R...A.......B'], who });
    pass.dice([20, 20, 'SPI'], [8, 1]).start('R');
    expect(pass.u('A').cond).toHaveLength(0);
    // 12 squares are more than 6": nobody is looked at, and no die is rolled.
    const far = table({ rows: ['R...........A'], who: { R: who.R, A: who.A } });
    far.dice().start('R');
    expect(far.u('A').cond).toHaveLength(0);
  });
  it('mon.broken-saint-revenant (12799): touching the altar, the Reliquary, or a Bone Fragment wakes both', () => {
    for (const [key, how] of [['altar', QUIET], ['altar', TAKE], ['rel', ''], ['bf1', ''], ['bf2', '']]) {
      const t = five({ mode: 'pve', size: 2 }).clear();
      expect(awake(t), `${key} ${how}`).toBe(false);
      ready(t, 'A1', key);
      if (how === QUIET) t.dice([20, 1]);
      t.act(t.way(key, how));
      expect(awake(t), `${key} ${how}`).toBe(true);
    }
  });
  it('mon.broken-saint-revenant (12799): a Chest is no touch', () => {
    const t = five({ mode: 'pve', size: 2 }).clear();
    ready(t, 'A1', 'c1').act(t.way('c1'));
    expect(awake(t)).toBe(false);
  });
});

describe('the Ritual and the Reliquary', () => {
  it('scn.ashlands-5.ritual-of-quiet (12810): 2 AP and a SPI Check pay a Step and 2 x coin, a failure nothing', () => {
    const t = comp5();
    ready(t, 'B1', 'altar');
    const ap = t.u('B1').ap;
    t.dice([20, 1]).act(t.way('altar', QUIET));
    expect([t.u('B1').ap, t.coins(1), t.j.tally('step', 1)]).toEqual([ap - 2, 0, 0]);
    ritual(t, 'B1');
    expect([t.coins(1), t.j.tally('step', 1), t.coins(0)]).toEqual([20, 1, 0]);
    expect(saints(t).every((u) => u.at === 'in')).toBe(true);
    expect(t.end_).toBeNull();
  });
  it('scn.ashlands-5.ritual-of-quiet (12810): two Steps of one party, from two Heroes, sanctify: the Revenants fall, and the other party is too late', () => {
    const t = comp5();
    ritual(t, 'A1');
    ritual(t, 'B1');
    expect(t.end_).toBeNull();
    ritual(t, 'B2');
    expect(saints(t).map((u) => u.at)).toEqual(['dead', 'dead']);
    // 12818: 2 x coin, and both Steps: 6 x coin in all. The Revenants were worth 20 each to who defeated them (9.1).
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win', coins: [20, 60 + 40] });
  });
  it('scn.ashlands-5.picking-up-kests-reliquary (12812): beside the altar for 1 AP, and only while it lies on it, and it slows by 1"', () => {
    const t = comp5();
    ready(t, 'A1', 'altar');
    const ap = t.u('A1').ap;
    t.act(t.way('altar', TAKE));
    expect([t.u('A1').ap, t.j.bearer('rel')?.id]).toEqual([ap - 1, t.id('A1')]);
    expect(t.end().start('B1').put('B1', 'altar').no(t.way('altar', TAKE))).not.toBeNull();
  });
  it("scn.ashlands-5 (12780): the bearer of the Reliquary has 1\" less Speed, and a Bone Fragment costs none", () => {
    const t = comp5();
    const reach = (): number => { let n = 0; for (let q = 0; q < t.s.map.w * t.s.map.h; q++) if (!t.no('move', [q % t.s.map.w, (q / t.s.map.w) | 0])) n++; return n; };
    ready(t, 'A1', 'bf1');
    const before = reach();
    t.act(t.way('bf1'));
    expect(reach()).toBe(before);
    ready(t, 'A2', 'altar');
    const b = reach();
    t.act(t.way('altar', TAKE));
    expect(reach()).toBeLessThan(b);
  });
});

describe('Scenario 5: the endings', () => {
  it('scn.ashlands-5 (12819): carrying the Reliquary off an edge wins the Theft, with its Coin Value, for either role', () => {
    const t = comp5('Theft,Theft');
    ready(t, 'B1', 'altar').act(t.way('altar', TAKE));
    t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win', coins: [0, 60] });
  });
  it('scn.ashlands-5 (12814, X1): in competitive play a Hero with a relic may leave, and by the same edges one without', () => {
    const t = comp5();
    t.leave('B2');
    expect(t.u('B2').at).toBe('escaped');
    ready(t, 'A2', 'bf1').act(t.way('bf1'));
    t.leave('A2');
    expect(t.coins(0)).toBe(20);
    expect(t.end_).toBeNull();
  });
  it('scn.ashlands-5 (12820): the same party that sanctified and took the Reliquary gains only the higher prize, and keeps its Step Coins', () => {
    const u = comp5();
    ritual(u, 'A2');
    ready(u, 'A1', 'altar').act(u.way('altar', TAKE));
    u.set((s) => { const o = s.objs.find((x) => x.key === 'rel')!; (o.x ??= {}).out = 1; o.owner = 0; o.gone = true; s.units[o.held].carry = []; o.held = -1; s.scen.sanctified = 1; (s.parties[0]!.coins as { n: number; why: string; kind: string; banked: boolean }[]).push({ n: 60, why: "Kest's Reliquary", kind: 'objective', banked: false }); }).judge();
    expect(u.end_).toMatchObject({ winner: 0, coins: [20 + 60, 0] });
  });
  it('scn.ashlands-5 (12821): with neither objective the higher extracted Coin Value wins after Round 8, and the Tiebreaker is Monster CV', () => {
    const t = comp5();
    ready(t, 'A2', 'bf1').act(t.way('bf1'));
    t.leave('A2').until(9);
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', why: 'Round 8 is over.' });
    expect(comp5().until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
    // 12821: "the party with the most total extracted Coin Value wins." So the CV of a Saint is no match for 20 Coins of loot, and at equal loot it breaks the tie.
    const loot = (s: Scene['s'], side: 0 | 1): void => { (s.parties[side]!.coins as object[]).push({ n: 20, why: 'x', kind: 'loot', banked: true }); };
    const less = comp5();
    less.fell(String(saints(less)[0].name), 'B1').set((s) => loot(s, 0)).until(9);
    expect(less.end_).toMatchObject({ winner: 0 });
    const tie = comp5();
    tie.fell(String(saints(tie)[0].name), 'B1').set((s) => { loot(s, 0); loot(s, 1); }).until(9);
    expect(tie.end_).toMatchObject({ winner: 1 });
  });
  it('scn.ashlands-5 (12772): solo: two Steps and then half the party out is the victory, with 2 x coin more', () => {
    const t = five({ mode: 'pve', size: 2 }).clear();
    ritual(t, 'A1');
    ritual(t, 'A2');
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [20 + 20 + 40 + 20, 0] });
  });
  it('scn.ashlands-5 (12772): solo: lost when Round 8 ends without it, and leaving first is no victory', () => {
    expect(five({ mode: 'pve', size: 2 }).clear().until(9).end_).toMatchObject({ grade: 'catastrophe' });
    const t = five({ mode: 'pve', size: 2 }).clear();
    ritual(t, 'A1');
    ritual(t, 'A1');
    t.until(9);
    expect(t.end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.ashlands-5 (12772): solo: 4 Heroes need 2 out', () => {
    const t = five({ mode: 'pve', size: 4 }).clear();
    ritual(t, 'A1');
    ritual(t, 'A2');
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.ashlands-5 (12816): the rival is told what to do, and the panel counts the Steps', () => {
    const t = comp5();
    expect(t.j.def.goals!(t.j, 1).some((g) => g.obj === t.obj('altar').id)).toBe(true);
    expect(t.j.def.goals!(t.j, 0).some((g) => g.k === 'carry' && g.obj === t.obj('rel').id)).toBe(true);
    ritual(t, 'B1');
    expect(t.j.def.judge.progress!(t.j)[1]).toMatchObject({ n: 1, of: 2, side: 1 });
  });
});

describe('Scenario 6: the board and the Binding Points', () => {
  it('scn.ashlands-6 (12852): 1, 2, 3, and 3 Binding Points in solo play, and 3 in competitive play', () => {
    expect([1, 2, 3, 4].map((size) => points(solo6(size)).length)).toEqual([1, 2, 3, 3]);
    expect(points(comp6())).toHaveLength(3);
    expect(points(solo6(1))[0].key).toBe('bp2');
    const two = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => points(six({ mode: 'pve', size: 2, seed }).clear()).map((o) => o.key).sort().join()));
    expect([...two].sort()).toEqual(['bp1,bp2', 'bp2,bp3']);
  });
  it('scn.ashlands-6 (12887): three random Groups, the hall and corridor Resting, and the third Awake by the door', () => {
    const t = six({ mode: 'pve', size: 4 }), g = t.s.groups.filter((x) => x.x?.rnd);
    expect(g.slice(0, 3).map((x) => x.awake)).toEqual([false, false, true]);
    expect(presence(t)).toBeUndefined();
    expect(t.s.scen.clock).toBe('clock.ritual');
    for (const i of g[2].units) expect(t.gap(t.s.units[i].sq, 'bp2')).toBeLessThanOrEqual(4);
  });
  it('scn.ashlands-6 (12889): combat in the entrance hall wakes Group 1, and elsewhere it does not', () => {
    const t = six({ mode: 'pve', size: 2 }), g = () => t.s.groups.find((x) => x.x?.hall)!;
    const away = t.s.units.find((u) => u.group === t.s.groups.find((x) => x.awake && x.x?.rnd)!.n)!.id;
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }], { x: away });
    expect(g().awake).toBe(false);
    t.put('A1', t.s.map.features.find((f) => f.id === 'hall')!.cells[0]).ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }], { x: away });
    expect(g().awake).toBe(true);
  });
  it('scn.ashlands-6 (12850): the Vault Record is out of reach behind the iron door', () => {
    const t = solo6();
    t.put('A1', 'rec');
    expect(t.gap('A1', 'rec')).toBeGreaterThan(0);
    t.start('A1');
    expect(t.no(t.way('rec'))).not.toBeNull();
  });
  it('scn.ashlands-6.the-binding-points (12897): HP 12 + 2 x APL and AV 1', () => {
    const t = solo6();
    for (const p of points(t)) expect(t.s.units[p.body![0]]).toMatchObject({ hp: 16, hpMax: 16, av: 1 });
  });
  it('scn.ashlands-6.binding-point-states (12861): every Point begins Unsealed, and the vault opens only when all are Broken at once', () => {
    const t = solo6();
    expect(points(t).map((p) => p.x!.state)).toEqual([0, 0, 0]);
    force(t, 'A1', 'bp1');
    force(t, 'A1', 'bp2');
    expect(points(t).map((p) => p.x!.state)).toEqual([2, 2, 0]);
    expect([patched(t), presence(t)]).toEqual([false, undefined]);
    force(t, 'A1', 'bp3');
    expect([patched(t), presence(t)?.at]).toEqual([true, 'in']);
  });
  it('scn.ashlands-6.sealing-a-binding-point (12899): 2 AP and SPI: Sealed with +3 HP and +1 AV, and only by the Sealers', () => {
    const t = comp6();
    ready(t, 'B1', 'bp2');
    expect(t.no(t.way('bp2', SEAL))).not.toBeNull();
    ready(t, 'A1', 'bp2');
    const ap = t.u('A1').ap;
    t.dice([20, 20]).act(t.way('bp2', SEAL));
    expect(t.u('A1').ap).toBe(ap - 2);
    expect(t.obj('bp2').x!.state).toBe(1);
    expect(body(t, 'bp2')).toMatchObject({ hp: 19, hpMax: 19, av: 2 });
    expect(t.no(t.way('bp2', SEAL))).not.toBeNull();
  });
  it('scn.ashlands-6.sealing-a-binding-point (12901): a failure deals 1d4 necrotic, and it may be tried again', () => {
    const t = comp6();
    ready(t, 'A1', 'bp2');
    const hp = t.u('A1').hp;
    t.dice([20, 1], [4, 3]).act(t.way('bp2', SEAL));
    expect(t.u('A1').hp).toBe(hp - 3);
    expect(t.obj('bp2').x!.state).toBe(0);
    seal(t, 'A1', 'bp2');
    expect(t.obj('bp2').x!.state).toBe(1);
  });
  it('scn.ashlands-6.re-sealing-a-broken-binding-point (12903): 3 AP with Disadvantage: half HP and +3, and AV 2', () => {
    const t = comp6();
    force(t, 'B1', 'bp1');
    ready(t, 'B1', 'bp1');
    expect(t.no(t.way('bp1', RESEAL))).not.toBeNull();
    ready(t, 'A1', 'bp1');
    const ap = t.u('A1').ap;
    // Disadvantage: the lower of 20 and 1 counts, so it fails.
    const hp = t.u('A1').hp;
    t.dice([20, 20], [20, 1], [4, 2]).act(t.way('bp1', RESEAL));
    expect([t.u('A1').ap, t.obj('bp1').x!.state, t.u('A1').hp]).toEqual([ap - 3, 2, hp - 2]);
    seal(t, 'A1', 'bp1', RESEAL);
    expect(t.obj('bp1').x!.state).toBe(1);
    expect(body(t, 'bp1')).toMatchObject({ hp: 11, hpMax: 19, av: 2 });
  });
  it('scn.ashlands-6.breaking-a-binding-point (12907): a STR Check forces it to 0 HP, and it may be attacked, Sealed or not', () => {
    const t = comp6();
    ready(t, 'B1', 'bp2');
    const ap = t.u('B1').ap;
    t.dice([20, 1]).act(t.way('bp2', FORCE));
    expect([t.u('B1').ap, t.obj('bp2').x!.state]).toEqual([ap - 2, 0]);
    seal(t, 'A1', 'bp2');
    force(t, 'B1', 'bp2');
    expect(t.obj('bp2').x!.state).toBe(2);
    // Attacked: the last HP goes, past its AV.
    ready(t, 'B1', 'bp1');
    const u = t.obj('bp1').body![0];
    t.set((s) => { s.units[u].hp = 1; }).free().act('attack:0', u);
    expect(t.obj('bp1').x!.state).toBe(2);
    ready(t, 'A1', 'bp3');
    expect(t.no(t.way('bp3', FORCE))).not.toBeNull();
  });
});

describe('the vault opens', () => {
  it('scn.ashlands-6.the-vault-opens (12909): the door swings open, the Presence stands beside it, and every Hero checks SPI or is Frightened until the round ends', () => {
    const t = solo6(2);
    force(t, 'A1', 'bp1' in {} ? 'bp1' : points(t)[0].key);
    ready(t, 'A1', points(t)[1].key);
    t.dice([20, 20, 'STR'], [20, 1, 'SPI'], [20, 20, 'SPI']).act(t.way(points(t)[1].key, FORCE)).free();
    const p = presence(t)!;
    expect([p.at, t.s.groups[p.group - 1].awake, t.s.groups[p.group - 1].hostileToAll]).toEqual(['in', true, true]);
    expect(t.gap(p.sq, 'door')).toBeLessThanOrEqual(1.5);
    expect(t.u('A1').cond.map((c) => c.c)).toContain('frightened');
    expect(t.u('A2').cond).toHaveLength(0);
    t.end().round();
    expect(t.u('A1').cond).toHaveLength(0);
  });
  it('scn.ashlands-6.the-vault-opens (12909): all Sealed again removes the Presence, shuts the door for good, and loses the Record', () => {
    const t = breakAll(comp6(), 'B1');
    expect(presence(t)?.at).toBe('in');
    t.put(String(presence(t)!.name), 'c1');
    const [a, b, c] = points(t).map((p) => p.key);
    seal(t, 'A1', a, RESEAL);
    seal(t, 'A1', b, RESEAL);
    expect([presence(t)?.at, patched(t)]).toEqual(['in', true]);
    seal(t, 'A1', c, RESEAL);
    expect([presence(t)?.at, patched(t), t.obj('rec').gone]).toEqual(['gone', false, true]);
    // The first time only: broken again, the door stays shut, and no second Presence comes.
    for (const k of [a, b, c]) force(t, 'B1', k);
    expect([patched(t), t.s.units.filter((u) => u.key === 'mon.vault-presence').length]).toEqual([false, 1]);
  });
  it('scn.ashlands-6.the-vault-record (12911): after the vault opens, 1 AP beside the lectern', () => {
    const t = banish(breakAll(comp6(), 'B1'));
    ready(t, 'B1', 'rec');
    expect(t.gap('B1', 'rec')).toBeLessThanOrEqual(1.5);
    const ap = t.u('B1').ap;
    t.act(t.way('rec'));
    expect([t.u('B1').ap, t.j.bearer('rec')?.id]).toEqual([ap - 1, t.id('B1')]);
  });
});

describe('the Vault Presence', () => {
  type P = [number, number, number, number];
  const hero = { plain: [0, 0, 0, 0] as P, side: 0 as const };
  const who = (rows: string[], x: object = hero) => table({ rows, who: { P: { m: 'mon.vault-presence' }, A: x, B: hero } });
  it('mon.vault-presence (12863): HP, AV, LVL, CV, and Flying Speed from the table', () => {
    const t = breakAll(solo6(), 'A1'), p = presence(t)!;
    expect(p).toMatchObject({ hp: 100, av: 2, lvl: 6, sz: 1 });
    expect(p.mon!.cv).toBe(40);
    // In half inches.
    expect(p.spd).toBe(14);
  });
  it('mon.vault-presence.pressure-wave (12873): the Cone pushes 3" and knocks Prone who fails STR, spares who passes, and ends the activation', () => {
    const t = who(['P.A...........', '..B...........']);
    t.dice([20, 1, 'STR'], [20, 1, 'STR']).start('P');
    // From column 2, 3" directly away.
    expect(t.u('A').sq % t.s.map.w).toBe(5);
    for (const k of ['A', 'B']) expect(t.u(k).cond.map((c) => c.c)).toContain('prone');
    expect(t.evs('damage')).toHaveLength(0);
    expect(t.s.ask?.u).not.toBe(t.id('P'));
    const pass = who(['P.A...........', '..B...........']);
    pass.dice([20, 20, 'STR'], [20, 20, 'STR']).start('P');
    expect([pass.u('A').sq % pass.s.map.w, pass.u('A').cond.length]).toEqual([2, 0]);
  });
  it('mon.vault-presence.leaking-touch (12876): Reach of 2 squares for a Knocked Out target, and from beside any other (Q10), 1d10 + APL/2 necrotic, and a failed SPI Check costs 1 SPI', () => {
    const t = who(['P.A.......', '.........B']);
    const spi = (): number => ability(t.s, t.u('A'), 'SPI');
    expect(spi()).toBe(0);
    // The Wave first, and spared. It does not Recharge on a 1, so the Touch follows, once they are Engaged (Q10).
    t.dice([20, 20, 'STR']).start('P').free().round();
    const hp = t.u('A').hp, sq = t.u('P').sq;
    t.dice([6, 1, 'Recharge'], [10, 6], [20, 1, 'SPI']).start('P');
    expect(hp - t.u('A').hp).toBe(6 + Math.floor(t.s.apl / 2));
    expect(t.evs('damage').at(-1)).toMatchObject({ type: 'necrotic' });
    expect([sq, t.u('P').sq]).toEqual([0, 1]);
    expect(spi()).toBe(-1);
    t.free().round().round();
    expect(spi()).toBeLessThanOrEqual(-1);
    const far = who(['P.A.......', '.........B']);
    far.dice([20, 20, 'STR']).start('P').free().round();
    far.set((s) => { Object.assign(s.units[far.id('A')], { hp: 0, cond: [{ c: 'knockedOut' }, { c: 'prone' }] }); });
    far.dice([6, 1, 'Recharge'], [10, 6], [10, 5], [20, 20, 'SPI']).start('P');
    expect([far.u('P').sq, far.evs('attack').map((e) => e.name)]).toEqual([0, ['Leaking Touch']]);
  });
  it('mon.vault-presence.undead (12880): the universal ability holds', () => {
    expect(presence(breakAll(solo6(), 'A1'))!.tags).toContain('undead');
  });
  it('mon.vault-presence.incorporeal (12881): half of a non-magical weapon hit', () => {
    const t = who(['AP'], { plain: [12, 12, 0, 0] as P, side: 0 as const, rec: { items: [{ e: 'wpn.dagger', q: 1 }] } });
    t.start('A').dice([4, 3]).act('attack:0', 'P');
    // 3 + 12 = 15, less AV 2 is 13, and half of that, rounded down.
    expect(t.u('P').hpMax - t.u('P').hp).toBe(6);
  });
  it('mon.vault-presence.bound-to-the-door (12882): while any Point is Sealed it goes no farther than 6" from the door', () => {
    const run = (sealed: boolean): number => {
      const t = breakAll(comp6(), 'B1');
      if (sealed) seal(t, 'A1', points(t)[0].key, RESEAL);
      if (t.s.ask?.point === 'act') t.end();
      const p = presence(t)!.id, name = t.s.units[p].name, cells = t.s.map.features.find((f) => f.id === 'hall')!.cells;
      t.clear().put(name, 'door');
      for (const [i, h] of ['A1', 'A2', 'B1', 'B2'].entries()) t.put(h, cells[cells.length - 1 - i]);
      for (let i = 0; i < 3; i++) { t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.hp = u.hpMax; u.cond = []; } s.units[p].ap = s.units[p].apMax; s.units[p].acted = false; s.units[p].mon!.spent['mon.vault-presence.pressure-wave'] = true as never; }).start(p); if (t.s.ask?.point === 'act') t.end(); }
      return t.gap(t.s.units[p].sq, 'door');
    };
    expect(run(false)).toBeGreaterThan(6);
    expect(run(true)).toBeLessThanOrEqual(6);
  });
  it('mon.vault-presence.vault-pressure (12883): at the end of a round, a Hero in the Chamber fails SPI and takes 1d4 psychic, and not after the vault opens', () => {
    const t = solo6(2);
    const cell = t.s.map.features.find((f) => f.id === 'cham')!.cells[14];
    const weak = (): Scene => t.set((s) => { s.units[t.id('A1')].ab![3] = -30; s.units[t.id('A2')].ab![3] = -30; });
    weak().put('A1', cell);
    const hp = t.u('A1').hp, hp2 = t.u('A2').hp;
    t.round();
    expect(hp - t.u('A1').hp).toBeGreaterThanOrEqual(1);
    expect(hp - t.u('A1').hp).toBeLessThanOrEqual(4);
    expect(t.evs('damage').at(-1)).toMatchObject({ type: 'psychic' });
    expect(t.u('A2').hp).toBe(hp2);
    breakAll(t, 'A1');
    banish(t);
    t.end().put('A1', cell);
    const now = t.u('A1').hp;
    weak().round();
    expect(t.u('A1').hp).toBe(now);
  });
});

describe('Scenario 6: the endings', () => {
  it('scn.ashlands-6 (12917): all Sealed through the end of a round wins for the Sealers, with 8 x coin', () => {
    const t = comp6();
    for (const p of points(t)) seal(t, 'A1', p.key);
    expect(t.end_).toBeNull();
    t.end().round();
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', coins: [80, 0] });
  });
  it('scn.ashlands-6 (12917): Sealed again after the vault opened, and held to the end of the round, wins too', () => {
    const t = breakAll(comp6(), 'B1');
    t.put(String(presence(t)!.name), 'c1');
    for (const p of points(t)) seal(t, 'A1', p.key, RESEAL);
    t.end().round();
    expect(t.end_).toMatchObject({ winner: 0, coins: [80, 0] });
  });
  it('scn.ashlands-6 (12917): a Point broken before the round ends means no victory yet', () => {
    const t = comp6();
    for (const p of points(t)) seal(t, 'A1', p.key);
    force(t, 'B1', 'bp1');
    t.end().round();
    expect(t.end_).toBeNull();
  });
  it('scn.ashlands-6 (12918): the Openers escape with the Vault Record and gain its 8 x coin', () => {
    const t = banish(breakAll(comp6(), 'B1'));
    ready(t, 'B1', 'rec').act(t.way('rec'));
    t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win', coins: [0, 80] });
  });
  it('scn.ashlands-6 (12913, X1): the edges of the Openers are open to the Sealers too, for whom the Record wins nothing', () => {
    const t = banish(breakAll(comp6(), 'B1'));
    t.leave('A2');
    expect([t.u('A2').at, t.end_]).toEqual(['escaped', null]);
  });
  it('scn.ashlands-6 (12919): a killing blow on the Presence pays 4 x coin when neither has its objective, and Coin Value decides', () => {
    const t = breakAll(comp6(), 'B1');
    t.fell(String(presence(t)!.name), 'A1');
    t.until(9);
    // 40 CV and 40 for the killing blow.
    expect(t.end_).toMatchObject({ winner: 0, coins: [80, 0] });
  });
  it('scn.ashlands-6 (12922): the Tiebreaker is damage to the Vault Presence', () => {
    const t = breakAll(comp6(), 'B1');
    t.hurt(String(presence(t)!.name), 'B2', 5).until(9);
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win' });
    expect(comp6().until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
    const cv = comp6(), m = cv.s.objs.length;
    void m;
    cv.set((s) => { (s.parties[0]!.coins as object[]).push({ n: 10, why: 'x', kind: 'loot', banked: true }); (s.parties[1]!.coins as object[]).push({ n: 10, why: 'x', kind: 'cv', banked: true }); }).until(9);
    expect(cv.end_).toMatchObject({ winner: 1 });
  });
  it('scn.ashlands-6 (12846): solo: break all, take the Record, and get it and half the party out', () => {
    const t = banish(breakAll(solo6(4), 'A1'));
    ready(t, 'A1', 'rec').act(t.way('rec'));
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(t.coins(0)).toBeGreaterThanOrEqual(80);
  });
  it('scn.ashlands-6 (12915): solo: lost after Round 8, and lost at once when the Record is gone', () => {
    expect(solo6().until(9).end_).toMatchObject({ grade: 'catastrophe' });
    const t = breakAll(solo6(), 'A1');
    t.set((s) => { s.objs.find((o) => o.key === 'rec')!.gone = true; }).judge();
    expect(t.end_).toMatchObject({ grade: 'catastrophe', why: 'The Vault Record is lost.' });
  });
  it('scn.ashlands-6 (12829): 1d2 gives the roles, and the rival is told what each wants', () => {
    const roles = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => (six({ mode: 'pvpve', size: 1, seed }).s.scen.roles as string[]).join()));
    expect([...roles].sort()).toEqual(['Openers,Sealers', 'Sealers,Openers']);
    const t = comp6();
    for (const s of [0, 1] as const) expect(t.j.def.goals!(t.j, s).filter((g) => g.k === 'use' && points(t).some((p) => p.id === g.obj))).toHaveLength(3);
    expect(t.j.def.judge.progress!(t.j)[0]).toMatchObject({ n: 0, of: 3 });
  });
});

describe('random games', () => {
  everySize(R);
  everySize(V);
});
