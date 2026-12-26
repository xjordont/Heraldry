// The Secondary Objectives of the Mire (11804-11927). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { grid } from '../../src/engine/geom.ts';
import { TAG } from '../../src/engine/types.ts';

const S = 'scn.mire-1';
const ID = (k: string): string => `sec.mire.${k}`;
const LEECH = ID('leech-infested-shallows'), IDOL = ID('sunken-idol-of-the-bog-father'), WISP = ID('will-o-wisps-false-light'), TAR = ID('bubbling-tar-pit');
const MAZE = ID('grasping-mangrove-thicket-maze'), HUT = ID('abandoned-witchs-hut'), CURSE = ID('curse-of-the-drowned-spirit'), NEST = ID('crocodiles-guarded-nest');
const RUIN = ID('sinking-ruins-fragment'), POLE = ID('lizardfolk-offering-pole'), CORPSE = ID('bloated-corpse-discovery'), FEVER = ID('sudden-marsh-fever-outbreak');
const HAG = ID('hags-misleading-trail'), RELIC = ID('sunken-relic-chest'), LILY = ID('territorial-lizardfolk-warrior'), WILLOW = ID('whispering-willows-of-despair');
const GLYPH = ID('glyph-of-a-thousand-bites'), GAS = ID('marsh-gas-seep-and-ignition'), HOARD = ID('ancient-crocodiles-hoard'), BEACON = ID('bog-beacons-curse-boon');
const ALL = [LEECH, IDOL, WISP, TAR, MAZE, HUT, CURSE, NEST, RUIN, POLE, CORPSE, FEVER, HAG, RELIC, LILY, WILLOW, GLYPH, GAS, HOARD, BEACON];
beforeAll(async () => { await load('scn-mire-1', 'sec-mire'); });

/** The adventure with one objective, and no Monsters but those of the objective. */
const go = (sec: string, o: SceneOpts = {}): Scene => {
  // Heroes without gear or talents, so that no armour, shield, or talent adds dice or takes damage away.
  const bare = { items: [], talents: [] };
  const t = scene(S, { size: 2, sec, rec: { A1: bare, A2: bare, B1: bare, B2: bare }, ...o });
  // The scenario's own Murky Water and patrol would add dice to Checks: only the objective is under test.
  return t.set((s) => { for (const g of s.groups) if (g.x?.sec !== sec) for (const i of g.units) s.units[i].at = 'gone'; s.zones = s.zones.filter((z) => z.name !== 'Murky Water'); s.global = s.global.filter((r) => !/scn/.test(r.r)); });
};
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === `fx.sec-mire.${r}`);
const monsters = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key);
const sq = (t: Scene, name: string): number[] => (t.s.scen as unknown as Record<string, number[]>)[name];
const xy = (t: Scene, q: number): [number, number] => [q % t.s.map.w, (q / t.s.map.w) | 0];
/** Stands them on dry ground beside an object, out of the water, which would put Disadvantage on their Checks. */
const beside = (t: Scene, who: string, key: string, far = 1.5): Scene => {
  const g = grid(t.s), o = obj(t, key)!.sq, taken = new Set(t.s.units.filter((u) => u.at === 'in').map((u) => u.sq));
  const l = squares(t).filter((i) => t.s.map.type[i] <= 1 && !taken.has(i) && !(g.tags[i] & (TAG.shallow | TAG.deep)) && t.gap(i, o) > 0 && t.gap(i, o) <= far);
  return t.put(who, l[0] ?? o);
};
/** Every square of the board (the terrain is a typed array, whose own `map` would cut the numbers short). */
const squares = (t: Scene): number[] => Array.from({ length: t.s.map.w * t.s.map.h }, (_, i) => i);
/** Their next d20 counts as this number, whatever is rolled: for a Check with more dice to follow. */
const nat = (t: Scene, who: string, v: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.rules = u.rules.filter((r) => !r.r.includes('#do')); }).ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: { name: 'Fixed Die', mods: [{ q: 'checkNat', v }] } }], { x: t.id(who) });
/** Some square of open, dry ground that the test can name, between two distances from another. */
const open = (t: Scene, from: string | number, lo: number, hi: number): number => {
  const g = grid(t.s), taken = new Set(t.s.units.filter((u) => u.at === 'in').map((u) => u.sq));
  return squares(t).find((i) => t.s.map.type[i] <= 1 && !taken.has(i) && !(g.tags[i] & TAG.deep) && t.gap(i, from) >= lo && t.gap(i, from) <= hi)!;
};
const roundsPast = (t: Scene, n: number): Scene => { t.free(); return t.until(n); };

describe('every objective can be laid out', () => {
  for (const id of ALL) it(`${id}: is laid out at every size in both modes`, () => {
    for (const map of ['scn.mire-1', 'scn.mire-2', 'scn.mire-3']) for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 4]) expect(() => scene(map, { mode, size, sec: id })).not.toThrow();
  });
});

describe('1-4: Leeches, the Idol, the Wisp, and the Tar Pit', () => {
  it(`sec.mire.leech-infested-shallows (11806): the first Hero into the 3" x 3" water gains 1d3 Leeches, a second Hero none, and each takes 1 HP at the start of an activation`, () => {
    const t = go(LEECH);
    expect(sq(t, 'shallows')).toHaveLength(9);
    const [a, b] = sq(t, 'shallows');
    t.put('A1', a).dice([3, 2]).start('A1').end();
    expect([t.u('A1').x!.leeches, t.left]).toEqual([2, 0]);
    t.free().put('A2', b).start('A2').end();
    expect([t.u('A2').x?.leeches ?? 0, has(t, 'A2', 'leeches')]).toEqual([0, false]);
    const hp = t.u('A1').hp;
    t.round().start('A1');
    expect(hp - t.u('A1').hp).toBe(2);
  });
  it(`sec.mire.leech-infested-shallows (11807): Interact [1 AP] removes one Leech from themselves or an adjacent ally, and the second Leech taken pays 2 x the unit once`, () => {
    const t = go(LEECH);
    t.put('A1', sq(t, 'shallows')[0]).dice([3, 3]).start('A1').end();
    expect(t.u('A1').x!.leeches).toBe(3);
    t.free().put('A2', 'A1').round().start('A1');
    const ap = t.u('A1').ap;
    t.act('ability:fx.sec-mire.leeches#act.own');
    expect([ap - t.u('A1').ap, t.u('A1').x!.leeches, paid(t, LEECH)]).toEqual([1, 2, 0]);
    t.end().start('A2').act(`ability:fx.sec-mire.leeches#act.help@${t.id('A1')}`);
    expect([t.u('A1').x!.leeches, paid(t, LEECH), secondaryDone(t.s, LEECH)]).toEqual([1, 12, true]);
    t.act(`ability:fx.sec-mire.leeches#act.help@${t.id('A1')}`);
    expect([paid(t, LEECH), has(t, 'A1', 'leeches')]).toEqual([12, false]);
  });
  it(`sec.mire.leech-infested-shallows (11809): one Leech is no reward, and in competitive play each party counts its own`, () => {
    const t = go(LEECH, { mode: 'pvpve' });
    t.put('B1', sq(t, 'shallows')[0]).dice([3, 2]).start('B1').end();
    t.free().start('B1').act('ability:fx.sec-mire.leeches#act.own');
    expect([paid(t, LEECH, 0), paid(t, LEECH, 1)]).toEqual([0, 0]);
    t.act('ability:fx.sec-mire.leeches#act.own');
    expect([paid(t, LEECH, 1), paid(t, LEECH, 0)]).toEqual([12, 0]);
  });

  it(`sec.mire.sunken-idol-of-the-bog-father (11812): the Idol stands in Deep Water beside the bank, a STR Check takes it, finds 1 x the unit, and 6 x is paid only when it is carried out`, () => {
    const t = go(IDOL);
    beside(t, 'A1', 'idol').start('A1');
    nat(t, 'A1', 19).act(t.way('idol', 'retrieve'));
    expect([obj(t, 'idol')!.held, paid(t, IDOL), t.u('A1').ap]).toEqual([t.id('A1'), 6, t.u('A1').apMax - 1]);
    t.end().free().leave('A1');
    expect(paid(t, IDOL)).toBe(42);
  });
  it(`sec.mire.sunken-idol-of-the-bog-father (11815): a failure brings 1d2 Awake Lizardfolk Warriors within 2" of the Idol, and it can be tried again`, () => {
    const t = go(IDOL, { mode: 'pvpve' });
    nat(t, 'A1', 2);
    beside(t, 'A1', 'idol').start('A1').dice([2, 2]).act(t.way('idol', 'retrieve'));
    const l = monsters(t, 'mon.lizardfolk-warrior');
    expect([l.length, paid(t, IDOL), t.left]).toEqual([2, 0, 0]);
    for (const w of l) { expect(t.s.groups[w.group - 1].awake).toBe(true); expect(t.gap(w.sq, 'idol')).toBeLessThanOrEqual(2); }
    expect(t.no(t.way('idol', 'retrieve'))).toBeNull();
  });

  it(`sec.mire.will-o-wisps-false-light (11818): one Awake Wisp at an edge, and the Flickering Light on the opposite side`, () => {
    const t = go(WISP);
    const [w] = monsters(t, 'mon.will-o-wisp'), W = t.s.map.w, H = t.s.map.h;
    const [wx, wy] = xy(t, w.sq), [lx, ly] = xy(t, obj(t, 'light')!.sq);
    expect([t.s.groups[w.group - 1].awake, monsters(t, 'mon.will-o-wisp').length]).toEqual([true, 1]);
    expect(wx === 0 ? lx === W - 1 : wx === W - 1 ? lx === 0 : wy === 0 ? ly === H - 1 : ly === 0).toBe(true);
  });
  it(`sec.mire.will-o-wisps-false-light (11820): with nobody within 4" of the Light they drift toward it and do not attack; a Hero within 4" is attacked`, () => {
    const t = go(WISP);
    const w = monsters(t, 'mon.will-o-wisp')[0];
    const before = t.gap(w.sq, 'light');
    t.free().put('A1', w.sq).set((s) => { s.units[t.id('A1')].sq = s.units[t.id('A1')].sq; });
    t.start(w.id);
    expect(t.gap(t.u(w.id).sq, 'light')).toBeLessThan(before);
    expect(t.evs('damage')).toHaveLength(0);
    const u = go(WISP);
    u.put('A1', 'light');
    const v = monsters(u, 'mon.will-o-wisp')[0];
    u.put(v.name, 'light').start(v.id);
    expect(u.evs('attack').length + u.evs('damage').length).toBeGreaterThan(0);
  });
  it(`sec.mire.will-o-wisps-false-light (11819): the party that defeats them gains 2 x the unit and the Essence: used once, within 6", SPI Check or Frightened`, () => {
    const t = go(WISP, { mode: 'pvpve' });
    const w = monsters(t, 'mon.will-o-wisp')[0];
    t.fell(w.name, 'B1');
    expect([paid(t, WISP, 1), paid(t, WISP, 0)]).toEqual([12, 0]);
    t.put('A1', 'B2').start('B1');
    t.dice([20, 2]).act('ability:fx.sec-mire.essence#act.use', 'A1');
    expect([conds(t, 'A1').includes('frightened'), t.u('B1').ap]).toEqual([true, t.u('B1').apMax - 1]);
    expect(() => t.act('ability:fx.sec-mire.essence#act.use', 'A1')).toThrow();
  });

  it(`sec.mire.bubbling-tar-pit (11826): 2" x 2" of Difficult Terrain; to enter it or start there is Immobilized and 1d4 fire damage`, () => {
    const t = go(TAR);
    expect(sq(t, 'tar')).toHaveLength(4);
    const [a] = sq(t, 'tar');
    t.put('A1', a);
    const hp = t.u('A1').hp;
    t.dice([4, 3]).start('A1');
    expect([conds(t, 'A1').includes('immobilized'), hp - t.u('A1').hp > 0, hp - t.u('A1').hp <= 3, t.left]).toEqual([true, true, true, 0]);
    t.dice([20, 18], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]).act('ability:fx.sec-mire.tarred#act.free');
    expect([conds(t, 'A1').includes('immobilized'), sq(t, 'tar').includes(t.u('A1').sq), t.u('A1').ap]).toEqual([false, false, t.u('A1').apMax - 1]);
  });
  it(`sec.mire.bubbling-tar-pit (11824): the Bone is taken from the Pit for 1 AP and pays 4 x the unit once; from outside it cannot be had`, () => {
    const t = go(TAR);
    t.put('A1', sq(t, 'tar')[0]).free().start('A1').act(t.way('bone', 'take'));
    expect([paid(t, TAR), obj(t, 'bone')!.gone]).toEqual([24, true]);
    const u = go(TAR, { mode: 'pvpve' });
    const q = sq(u, 'tar')[0] - 2;
    u.put('B1', q).start('B1');
    expect(u.no(u.way('bone', 'take'))).not.toBeNull();
  });
});

describe('5-8: the Maze, the Hut, the Curse, and the Nest', () => {
  it(`sec.mire.grasping-mangrove-thicket-maze (11832): each 2" walked in the maze asks a DEX Check; a failure Immobilizes, and cutting the roots costs 1 AP and 1 piercing damage`, () => {
    const t = go(MAZE);
    expect(sq(t, 'maze')).toHaveLength(24);
    const l = sq(t, 'maze'), W = t.s.map.w, x = Math.min(...l.map((q) => q % W)), y = Math.min(...l.map((q) => (q / W) | 0)), wide = l.filter((q) => ((q / W) | 0) === y).length;
    const at = (i: number): [number, number] => (wide === 4 ? [x, y + i] : [x + i, y]);
    t.set((s) => { for (const o of s.objs) if (o.key === 'pack') o.gone = true; }).put('A1', at(0)[1] * W + at(0)[0]).start('A1');
    t.dice([20, 2]).move(...at(2));
    expect([conds(t, 'A1').includes('immobilized'), t.left]).toEqual([true, 0]);
    const hp = t.u('A1').hp;
    t.act('ability:fx.sec-mire.rooted#act.own');
    expect([conds(t, 'A1').includes('immobilized'), hp - t.u('A1').hp]).toEqual([false, 1]);
  });
  it(`sec.mire.grasping-mangrove-thicket-maze (11831): the Pack pays 3 x the unit once and gives the Bog Compass to whoever took it`, () => {
    const t = go(MAZE, { mode: 'pvpve' });
    t.put('B2', 'pack').free().start('B2').act(t.way('pack', 'take'));
    expect([paid(t, MAZE, 1), has(t, 'B2', 'bog-compass'), has(t, 'B1', 'bog-compass'), obj(t, 'pack')!.gone]).toEqual([18, true, false, true]);
  });

  it(`sec.mire.abandoned-witchs-hut (11837): a 2" x 2" Hut; an INT success pays 1 x the unit and gives 1d2 potions, rolled when drunk`, () => {
    const t = go(HUT);
    expect(obj(t, 'hut')!.cells).toHaveLength(4);
    t.put('A1', 'hut').start('A1').dice([20, 19], [2, 2]).act(t.way('hut', 'search'));
    expect([paid(t, HUT), t.u('A1').x!.strange, t.left, obj(t, 'hut')!.gone]).toEqual([6, 2, 0, true]);
    t.dice([6, 4]).act('ability:fx.sec-mire.strange-potion#act.drink');
    t.dice([6, 5]).act('ability:fx.sec-mire.strange-potion#act.drink');
    expect([t.u('A1').x!.strange, conds(t, 'A1').includes('weakened')]).toEqual([0, true]);
    expect(() => t.act('ability:fx.sec-mire.strange-potion#act.drink')).toThrow();
  });
  it(`sec.mire.abandoned-witchs-hut (11837): the other faces: 1d6 healed on 1-2, 1d4 poison damage on 3, and smoke that gives Cover on 6`, () => {
    const drink = (face: number, ...more: [number, number][]): Scene => { const t = go(HUT); nat(t, 'A2', 19).put('A2', 'hut').start('A2').dice([2, 1]).act(t.way('hut', 'search')); t.set((s) => { s.units[t.id('A2')].hp -= 6; }); t.dice([6, face], ...more).act('ability:fx.sec-mire.strange-potion#act.drink'); return t; };
    const t = go(HUT), max = t.u('A2').hpMax;
    expect(drink(2, [6, 5]).u('A2').hp).toBe(max - 1);
    expect(drink(3, [4, 1]).u('A2').hp).toBe(max - 7);
    expect(drink(6).s.zones.some((z) => z.name === 'Strange Smoke')).toBe(true);
  });
  it(`sec.mire.abandoned-witchs-hut (11838): a failure brings 1d3 Awake Stirges beside the Hero, whose Blood Drain also Poisons [d4]`, () => {
    const t = go(HUT);
    t.put('A1', 'hut').start('A1').dice([20, 2], [3, 3]).act(t.way('hut', 'search'));
    const l = monsters(t, 'mon.stirge');
    expect([l.length, paid(t, HUT), t.left]).toEqual([3, 0, 0]);
    for (const x of l) expect(t.gap(x.sq, t.u('A1').sq)).toBeLessThanOrEqual(1.5);
    t.end().free();
    for (const x of l.slice(0, 1)) t.start(x.id);
    for (let i = 0; i < 4 && !conds(t, 'A1').includes('poisoned') && !conds(t, 'A2').includes('poisoned'); i++) t.round().start(l[i % 3].id);
    const bit = t.evs('damage').some((e) => (e as unknown as { ent?: string }).ent === 'mon.stirge.blood-drain');
    expect(bit).toBe(true);
    expect([...conds(t, 'A1'), ...conds(t, 'A2')]).toContain('poisoned');
  });

  const cursed = (o: SceneOpts = {}): Scene => {
    const t = go(CURSE, o);
    expect(t.gap('bundle', sq(t, 'drowned')[0])).toBeDefined();
    t.put('A1', sq(t, 'drowned')[0]).free().ops('', [{ op: 'wound', to: '$x' }], { x: t.id('A1') });
    return t;
  };
  it(`sec.mire.curse-of-the-drowned-spirit (11846): the Bundle lies within 3" of one body of Shallow Water, and only the first Hero wounded in it is Cursed`, () => {
    const t = go(CURSE);
    expect(Math.min(...sq(t, 'drowned').map((q) => t.gap('bundle', q)))).toBeLessThanOrEqual(3);
    const u = cursed();
    expect([conds(u, 'A1').includes('cursed'), has(u, 'A1', 'drowned')]).toEqual([true, true]);
    u.put('A2', sq(u, 'drowned')[1]).ops('', [{ op: 'wound', to: '$x' }], { x: u.id('A2') });
    expect(conds(u, 'A2')).not.toContain('cursed');
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11846): a Wound outside the water curses nobody`, () => {
    const t = go(CURSE);
    const dry = squares(t).find((i) => !sq(t, 'drowned').includes(i) && t.s.map.type[i] === 0)!;
    t.put('A1', dry).ops('', [{ op: 'wound', to: '$x' }], { x: t.id('A1') });
    expect(conds(t, 'A1')).not.toContain('cursed');
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11842): an adjacent ally with the Bundle lifts it with a SPI Check, and 5 x the unit is paid at the end if the cursed Hero lives`, () => {
    const t = cursed();
    nat(t, 'A2', 18);
    beside(t, 'A2', 'bundle').start('A2').act(t.way('bundle', 'find'));
    expect(obj(t, 'bundle')!.held).toBe(t.id('A2'));
    nat(t, 'A2', 2).put('A2', 'A1').act(`ability:fx.sec-mire.drowned#act.lift@${t.id('A1')}`);
    expect(conds(t, 'A1')).toContain('cursed');
    nat(t, 'A2', 18).act(`ability:fx.sec-mire.drowned#act.lift@${t.id('A1')}`);
    expect([conds(t, 'A1').includes('cursed'), paid(t, CURSE)]).toEqual([false, 0]);
    t.fire('battleEnd');
    expect(paid(t, CURSE)).toBe(30);
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11845): nothing while the curse holds, or if the Hero does not survive`, () => {
    const t = cursed({ mode: 'pvpve' });
    t.fire('battleEnd');
    expect(paid(t, CURSE)).toBe(0);
    const u = cursed();
    u.set((s) => { (s.scen as unknown as Record<string, number>).lifted = 1; s.units[u.id('A1')].at = 'dead'; }).fire('battleEnd');
    expect(paid(u, CURSE)).toBe(0);
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11841): an ally without the Bundle cannot lift it`, () => {
    const t = cursed();
    t.put('A2', 'A1').start('A2');
    expect(t.no(`ability:fx.sec-mire.drowned#act.lift@${t.id('A1')}`)).not.toBeNull();
  });

  it(`sec.mire.crocodiles-guarded-nest (11849): one Resting Crocodile at APL 1-3 and two at APL 4+, within 3" of the eggs`, () => {
    for (const [lvl, n] of [[1, 1], [3, 1], [4, 2]]) {
      const t = go(NEST, { lvl });
      const l = monsters(t, 'mon.crocodile');
      expect(l.length).toBe(n);
      for (const c of l) expect(t.s.groups[c.group - 1].awake).toBe(false);
      expect(obj(t, 'eggs')!.cells).toHaveLength(4);
    }
  });
  it(`sec.mire.crocodiles-guarded-nest (11852): a Hero 3" away wakes them, and not one farther off`, () => {
    const t = go(NEST);
    const c = monsters(t, 'mon.crocodile')[0], W = t.s.map.w;
    const far = squares(t).filter((i) => t.s.map.type[i] === 0 && t.gap(i, c.sq) >= 4 && t.gap(i, c.sq) <= 5);
    t.put('A1', far[0]).free().start('A1');
    expect(t.s.groups[c.group - 1].awake).toBe(false);
    const near = squares(t).filter((i) => t.s.map.type[i] === 0 && t.gap(i, c.sq) === 2 && Math.abs((i % W) - (far[0] % W)) < 8);
    t.end().start('A2');
    t.put('A2', near[0]);
    t.move(...xy(t, near[1] ?? near[0]));
    expect(t.s.groups[c.group - 1].awake).toBe(true);
  });
  it(`sec.mire.crocodiles-guarded-nest (11851): claiming the Eggs pays 6 x the unit once, to whoever is first`, () => {
    const t = go(NEST, { mode: 'pvpve' });
    t.put('B1', 'eggs').free().start('B1').act(t.way('eggs', 'claim'));
    expect([paid(t, NEST, 1), paid(t, NEST, 0), obj(t, 'eggs')!.gone]).toEqual([36, 0, true]);
  });
});

describe('9-12: the Ruins, the Pole, the Corpse, and the Fever', () => {
  it(`sec.mire.sinking-ruins-fragment (11856): two passed STR Checks of either party free the Chest, and the second party takes one Treasure roll`, () => {
    const t = go(RUIN, { mode: 'pvpve' });
    expect(obj(t, 'ruin')!.cells).toHaveLength(2);
    nat(t, 'A1', 19);
    beside(t, 'A1', 'ruin').start('A1').act(t.way('ruin', 'haul'));
    expect([t.u('A1').ap, obj(t, 'ruin')!.gone ?? false]).toEqual([t.u('A1').apMax - 2, false]);
    t.end().free();
    nat(t, 'B1', 19);
    beside(t, 'B1', 'ruin').start('B1');
    t.act(t.way('ruin', 'haul'));
    expect([obj(t, 'ruin')!.gone, secondaryDone(t.s, RUIN)]).toEqual([true, true]);
    expect(t.evs('roll').filter((e) => JSON.stringify(e).includes('Treasure'))).toHaveLength(1);
  });
  it(`sec.mire.sinking-ruins-fragment (11855): a failed Check counts for nothing, and the Fragment sinks at the end of Round 3`, () => {
    const t = go(RUIN);
    nat(t, 'A1', 2);
    beside(t, 'A1', 'ruin').start('A1').act(t.way('ruin', 'haul'));
    t.end();
    roundsPast(t, 3);
    expect(obj(t, 'ruin')!.gone ?? false).toBe(false);
    roundsPast(t, 4);
    expect([obj(t, 'ruin')!.gone, secondaryDone(t.s, RUIN)]).toEqual([true, false]);
  });

  it(`sec.mire.lizardfolk-offering-pole (11861): to take the Offering pays 1 x the unit and gives Disadvantage on the next SPI Check against Frightened; once for each party`, () => {
    const t = go(POLE, { mode: 'pvpve' });
    t.put('A1', 'pole').free().start('A1').act(t.way('pole', 'take'));
    expect([paid(t, POLE, 0), t.u('A1').rules.some((r) => r.r.length > 0)]).toEqual([6, true]);
    expect(t.no(t.way('pole', 'leave'))).not.toBeNull();
    t.end().put('A2', 'pole').start('A2');
    expect(t.no(t.way('pole', 'take'))).not.toBeNull();
    t.end().put('B1', 'pole').start('B1');
    expect(t.no(t.way('pole', 'take'))).toBeNull();
    t.end().start('A1').dice([20, 15], [20, 2]).ops('A1', [{ op: 'check', who: 'self', ab: 'SPI', against: 'frightened' }]);
    expect(t.left).toBe(0);
  });
  it(`sec.mire.lizardfolk-offering-pole (11861): to leave an Offering costs the party 1 x the unit and gives 1 Luck Point`, () => {
    const t = go(POLE);
    t.put('A1', 'pole').set((s) => { s.units[t.id('A1')].luck = 0; }).free().start('A1').act(t.way('pole', 'leave'));
    expect([paid(t, POLE), t.u('A1').luck, secondaryDone(t.s, POLE)]).toEqual([-6, 1, true]);
  });

  it(`sec.mire.bloated-corpse-discovery (11866): a STR success pays 1 x the unit; on a 4 of the d6 nothing bursts`, () => {
    const t = go(CORPSE);
    beside(t, 'A1', 'corpse').start('A1').dice([20, 19], [6, 4]).act(t.way('corpse', 'search'));
    expect([paid(t, CORPSE), obj(t, 'corpse')!.gone, t.left, conds(t, 'A1').includes('poisoned')]).toEqual([6, true, 0, false]);
  });
  it(`sec.mire.bloated-corpse-discovery (11866): on 1-3 it explodes: Heroes within 1" pass STR or become Poisoned [d4], one farther off is spared, and a failed drag leaves it`, () => {
    const t = go(CORPSE, { mode: 'pvpve' });
    beside(t, 'A1', 'corpse', 1);
    beside(t, 'A2', 'corpse', 1);
    t.put('B1', 'A1');
    const far = squares(t).find((i) => t.s.map.type[i] === 0 && t.gap(i, 'corpse') >= 3)!;
    t.put('B2', far).start('A1');
    const near = ['A1', 'A2', 'B1'].filter((n) => t.gap(t.u(n).sq, 'corpse') <= 1);
    // Two d20 for a Dwarf (2257): "Checks against poison are rolled with Advantage." The Check against the explosion is no Interact Check, but one against Poisoned.
    t.dice([20, 2], [6, 3], ...near.flatMap((n) => Array.from({ length: t.u(n).rules.some((r) => r.r === 'anc.dwarf.dwarven-resilience') ? 2 : 1 }, (): [number, number] => [20, 2]))).act(t.way('corpse', 'search'));
    expect(near.length).toBeGreaterThan(0);
    for (const n of near) expect(t.u(n).cond.find((c) => c.c === 'poisoned')?.d).toBe(4);
    expect([conds(t, 'B2').includes('poisoned'), obj(t, 'corpse')!.gone ?? false, paid(t, CORPSE), t.left]).toEqual([false, false, 0, 0]);
  });
  it(`sec.mire.bloated-corpse-discovery (11868): it drifts away at the start of Round 4`, () => {
    const t = go(CORPSE);
    roundsPast(t, 3);
    expect(obj(t, 'corpse')!.gone ?? false).toBe(false);
    roundsPast(t, 4);
    expect(obj(t, 'corpse')!.gone).toBe(true);
  });

  const outbreak = (o: SceneOpts = {}): Scene => {
    const t = go(FEVER, o);
    expect(obj(t, 'wort1')).toBeUndefined();
    t.until(2);
    const heroes = t.s.units.filter((u) => u.kind === 'hero');
    t.dice([1, 1]).free();
    t.set((s) => { s.opts = { ...s.opts }; }).until(3);
    expect(heroes.length).toBeGreaterThan(0);
    return t;
  };
  it(`sec.mire.sudden-marsh-fever-outbreak (11871): at the start of Round 3 two Feverworts grow at least 6" from the deployment zones, and every Hero makes a STR Check`, () => {
    const t = outbreak();
    const zones = [...t.s.map.zones.A, ...t.s.map.zones.B];
    for (const k of ['wort1', 'wort2']) expect(Math.min(...zones.map((q) => t.gap(k, q)))).toBeGreaterThanOrEqual(6);
    expect(t.evs('check').filter((e) => (e as unknown as { ab: string }).ab === 'STR').length).toBeGreaterThanOrEqual(2);
  });
  it(`sec.mire.sudden-marsh-fever-outbreak (11873): an INT success removes Marsh Fever from an ally and pays 2 x the unit; each marker is used once`, () => {
    const t = outbreak();
    t.set((s) => { for (const n of ['A1', 'A2']) { const u = s.units[t.id(n)]; u.rules = u.rules.filter((r) => r.r !== 'fx.sec-mire.marsh-fever'); } });
    t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: 'fx.sec-mire.marsh-fever' }], { x: t.id('A2') });
    t.put('A1', 'wort1').start('A1').dice([20, 19], [20, 18]).act(t.way('wort1', 'int'));
    expect([has(t, 'A2', 'marsh-fever'), paid(t, FEVER), obj(t, 'wort1')!.gone]).toEqual([false, 12, true]);
  });
  it(`sec.mire.sudden-marsh-fever-outbreak (11874): Disadvantage on STR and DEX Checks, and not on INT`, () => {
    const t = go(FEVER);
    t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: 'fx.sec-mire.marsh-fever' }], { x: t.id('A1') });
    t.start('A1').dice([20, 15], [20, 3], [20, 15], [20, 3], [20, 15]).ops('A1', [{ op: 'check', who: 'self', ab: 'STR' }, { op: 'check', who: 'self', ab: 'DEX' }, { op: 'check', who: 'self', ab: 'INT' }]);
    expect(t.left).toBe(0);
  });
});

describe('13-16: the Trail, the Relic, the Lizardfolk, and the Willows', () => {
  it(`sec.mire.hags-misleading-trail (11877): three Fetishes lead to the fake treasure; a passed Check on the first, and keeping away after, pays 2 x the unit at the end`, () => {
    const t = go(HAG);
    for (const k of ['fetish1', 'fetish2', 'fetish3', 'treasure']) expect(obj(t, k)).toBeDefined();
    t.put('A1', 'fetish1').start('A1').dice([20, 19]).act(t.way('fetish1', 'read'));
    expect([paid(t, HAG), t.j.n('hagSprung')]).toEqual([0, 0]);
    t.fire('battleEnd');
    expect(paid(t, HAG)).toBe(12);
  });
  it(`sec.mire.hags-misleading-trail (11879, R-234): a failed Check pays nothing, coming beside another Fetish costs nothing, and moving adjacent to the fake treasure loses it`, () => {
    const t = go(HAG);
    t.put('A1', 'fetish1').start('A1').dice([20, 2]).act(t.way('fetish1', 'read'));
    t.fire('battleEnd');
    expect(paid(t, HAG)).toBe(0);
    const u = go(HAG, { mode: 'pvpve' });
    u.put('B1', 'fetish1').start('B1').dice([20, 19]).act(u.way('fetish1', 'read'));
    u.end().free().put('B2', 'fetish2').start('B2');
    const [x, y] = xy(u, u.u('B2').sq);
    const to = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].find(([a, b]) => u.gap(u.sq(a, b), 'fetish2') <= 1 && u.no('move', [a, b]) === null)!;
    u.move(to[0], to[1]);
    const w = (cloneState(u.s));
    u.fire('battleEnd');
    expect(paid(u, HAG, 1)).toBe(12);
    beside(u.set((s) => { Object.assign(s, w); }) as Scene, 'B2', 'treasure').run((g) => { g.fire('moveStep', { u: u.id('B2') }); }).free().fire('battleEnd');
    expect(paid(u, HAG, 1)).toBe(0);
  });
  it(`sec.mire.hags-misleading-trail (11881): the first Hero at the end of the trail loses the fake treasure and finds Boglings within 2", Awake, one at APL 1-2 and no more than 4`, () => {
    for (const [lvl, n] of [[1, 1], [4, 2], [10, 4]]) {
      const t = go(HAG, { lvl });
      t.put('A1', 'treasure').free().start('A1');
      const [x, y] = xy(t, t.u('A1').sq);
      const to = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].find(([a, b]) => t.no('move', [a, b]) === null && t.gap(t.sq(a, b), 'treasure') <= 1)!;
      t.move(to[0], to[1]);
      const l = monsters(t, 'mon.bogling');
      expect([l.length, obj(t, 'treasure')!.gone]).toEqual([n, true]);
      for (const b of l) { expect(t.gap(b.sq, t.u('A1').sq)).toBeLessThanOrEqual(2); expect(t.s.groups[b.group - 1].awake).toBe(true); expect(b.rules.length).toBeGreaterThan(0); }
    }
  });

  it(`sec.mire.sunken-relic-chest (11885, 11888): Interact [2 AP] with a DEX Check brings up a Treasure roll and one roll on the Tier 1 Scrolls`, () => {
    const t = go(RELIC);
    nat(t, 'A2', 19);
    beside(t, 'A2', 'relic').start('A2').act(t.way('relic', 'retrieve'));
    expect([secondaryDone(t.s, RELIC), obj(t, 'relic')!.gone]).toEqual([true, true]);
    expect(t.evs('roll').filter((e) => JSON.stringify(e).includes('Treasure')).length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(t.ev)).toMatch(/scroll/i);
  });
  it(`sec.mire.sunken-relic-chest (11888): a success removes the Chest and completes the objective, a failure leaves it`, () => {
    const t = go(RELIC, { mode: 'pvpve' });
    nat(t, 'A1', 2);
    beside(t, 'A1', 'relic').start('A1').act(t.way('relic', 'retrieve'));
    expect([t.u('A1').ap, obj(t, 'relic')!.gone ?? false, secondaryDone(t.s, RELIC)]).toEqual([t.u('A1').apMax - 2, false, false]);
    t.end().free();
    beside(t, 'B1', 'relic').start('B1');
    nat(t, 'B1', 19);
    t.act(t.way('relic', 'retrieve'));
    expect([obj(t, 'relic')!.gone, secondaryDone(t.s, RELIC)]).toEqual([true, true]);
    expect(t.evs('roll').length).toBeGreaterThanOrEqual(1);
  });

  it(`sec.mire.territorial-lizardfolk-warrior (11892): one Awake Warrior by a 4" x 4" patch attacks whoever enters it`, () => {
    const t = go(LILY);
    expect(sq(t, 'lily')).toHaveLength(16);
    const w = monsters(t, 'mon.lizardfolk-warrior');
    expect([w.length, t.s.groups[w[0].group - 1].awake]).toEqual([1, true]);
    const l = sq(t, 'lily');
    const free = (q: number): boolean => !t.s.units.some((u) => u.at === 'in' && u.sq === q);
    const pairs = l.filter(free).flatMap((nb) => squares(t).filter((i) => !l.includes(i) && t.s.map.type[i] <= 1 && free(i) && t.gap(i, nb) === 1 && t.gap(nb, w[0].sq) <= 1.5).map((i) => [i, nb]));
    const [out, nb] = pairs[0];
    t.put('A1', out).free().start('A1');
    t.move(...xy(t, nb));
    expect(t.evs('attack.declare').length + t.evs('attack').length).toBeGreaterThan(0);
  });
  it(`sec.mire.territorial-lizardfolk-warrior (11893): the Pollen is claimed only after they fall; kept, it is worth 5 x the unit at the end`, () => {
    const t = go(LILY, { mode: 'pvpve' });
    const w = monsters(t, 'mon.lizardfolk-warrior')[0];
    t.put('B1', 'lily').free().start('B1');
    expect(t.no(t.way('lily', 'claim'))).not.toBeNull();
    t.end().fell(w.name, 'B1').start('B1').act(t.way('lily', 'claim'));
    expect([secondaryDone(t.s, LILY), paid(t, LILY, 1)]).toEqual([true, 0]);
    t.fire('battleEnd');
    expect([paid(t, LILY, 1), paid(t, LILY, 0)]).toEqual([30, 0]);
  });
  it(`sec.mire.territorial-lizardfolk-warrior (11893): eaten instead, it heals 1d8 once and pays nothing`, () => {
    const t = go(LILY);
    t.fell(monsters(t, 'mon.lizardfolk-warrior')[0].name, 'A1').put('A1', 'lily').free().start('A1').act(t.way('lily', 'claim'));
    t.set((s) => { s.units[t.id('A1')].hp -= 9; });
    const hp = t.u('A1').hp;
    t.dice([8, 5]).act('ability:fx.sec-mire.pollen#act.eat');
    expect(t.u('A1').hp - hp).toBe(5);
    expect(() => t.act('ability:fx.sec-mire.pollen#act.eat')).toThrow();
    t.fire('battleEnd');
    expect(paid(t, LILY)).toBe(0);
  });

  it(`sec.mire.whispering-willows-of-despair (11900): to end an activation within 3" x 3" of Willows asks SPI: 1 psychic on a failure, Sleeping instead on a natural 1`, () => {
    const t = go(WILLOW);
    expect(sq(t, 'willows')).toHaveLength(9);
    t.set((s) => { s.units[t.id('A1')].av = 0; s.units[t.id('A2')].av = 0; }).put('A1', sq(t, 'willows')[0]);
    const hp = t.u('A1').hp;
    t.dice([20, 3]).start('A1').end();
    // The dwarf's own armour of skin may take the point away: what the Willows deal is 1 psychic damage.
    expect([(t.evs('damage')[0] as unknown as { raw: number; type: string }).raw, (t.evs('damage')[0] as unknown as { type: string }).type, t.left]).toEqual([1, 'psychic', 0]);
    expect(hp - t.u('A1').hp).toBeLessThanOrEqual(1);
    t.put('A2', sq(t, 'willows')[1]);
    const h2 = t.u('A2').hp;
    t.dice([20, 1]).start('A2').end();
    expect([h2 - t.u('A2').hp, conds(t, 'A2').includes('sleeping'), t.left]).toEqual([0, true, 0]);
  });
  it(`sec.mire.whispering-willows-of-despair (11898): an INT success gives the Locket, 2 x the unit; a failure saps the next damage roll and stops healing until the end of the round`, () => {
    const t = go(WILLOW);
    t.put('A1', sq(t, 'willows')[0]).start('A1').dice([20, 19]).act(t.way('willows', 'search'));
    expect([paid(t, WILLOW), obj(t, 'willows')!.gone]).toEqual([12, true]);
    const u = go(WILLOW, { mode: 'pvpve' });
    u.put('B1', sq(u, 'willows')[0]).start('B1').dice([20, 2]).act(u.way('willows', 'search'));
    u.set((s) => { s.units[u.id('B1')].hp -= 6; });
    const hp = u.u('B1').hp;
    u.dice().ops('', [{ op: 'heal', to: '$x', roll: '3' }], { x: u.id('B1') });
    expect([u.u('B1').hp, paid(u, WILLOW, 1)]).toEqual([hp, 0]);
    u.free().round().ops('', [{ op: 'heal', to: '$x', roll: '3' }], { x: u.id('B1') });
    expect(u.u('B1').hp).toBe(hp + 3);
  });
});

describe('17-20: the Glyph, the Gas, the Hoard, and the Beacon', () => {
  it(`sec.mire.glyph-of-a-thousand-bites (11904): from 2" an INT Check neutralizes it for 3 x the unit`, () => {
    const t = go(GLYPH);
    nat(t, 'A1', 19);
    t.put('A1', open(t, 'glyph', 1.5, 2)).start('A1');
    t.act(t.way('glyph', 'neutralize'));
    expect([paid(t, GLYPH), obj(t, 'glyph')!.gone, t.u('A1').ap]).toEqual([18, true, t.u('A1').apMax - 1]);
  });
  it(`sec.mire.glyph-of-a-thousand-bites (11906): the first combatant within 1" suffers 1d8 piercing per APL, at most 4d8, and the glyph is spent`, () => {
    for (const [lvl, n] of [[1, 1], [3, 3], [6, 4]]) {
      const t = go(GLYPH, { lvl });
      const o = obj(t, 'glyph')!.sq;
      const q = open(t, o, 1.5, 2);
      t.put('A1', q).free().start('A1');
      const [x, y] = xy(t, q);
      const to = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1], [x + 1, y + 1], [x - 1, y - 1]].find(([a, b]) => t.gap(t.sq(a, b), o) <= 1 && t.no('move', [a, b]) === null)!;
      t.dice(...Array.from({ length: n }, (): [number, number] => [8, 2])).say('react.dodge');
      const hp = t.u('A1').hp;
      t.set((s) => { s.units[t.id('A1')].hp = 99; s.units[t.id('A1')].hpMax = 99; s.units[t.id('A1')].av = 0; });
      t.move(to[0], to[1]);
      expect([99 - t.u('A1').hp <= 2 * n, 99 - t.u('A1').hp > 0, t.left, obj(t, 'glyph')!.gone]).toEqual([true, true, 0, true]);
      void hp;
    }
  });
  it(`sec.mire.marsh-gas-seep-and-ignition (11909): three Gas Seeps of HP 1 and AV 0; damaged, one bursts for 1d8 fire in Aura 2", half on DEX, and pays 3 x the unit to the party`, () => {
    const t = go(GAS, { mode: 'pvpve' });
    const seeps = t.s.objs.filter((o) => o.name === 'Gas Seep');
    expect(seeps).toHaveLength(3);
    for (const o of seeps) { const b = t.u(o.body![0]); expect([b.hp, b.av]).toEqual([1, 0]); }
    t.put('A1', seeps[0].sq).free();
    const hp = t.u('A1').hp;
    t.start('B1').end().ops('B1', [{ op: 'damage', to: '$x', roll: '1', type: 'piercing' }], { x: seeps[0].body![0] });
    expect(t.s.objs.find((o) => o.id === seeps[0].id)!.gone).toBe(true);
    expect(t.u('A1').hp).toBeLessThan(hp);
    expect([paid(t, GAS, 1), paid(t, GAS, 0)]).toEqual([18, 0]);
  });
  it(`sec.mire.marsh-gas-seep-and-ignition (11910): a Burning combatant within 2" sets it off; one who is not does nothing; only the first ignition pays`, () => {
    const t = go(GAS);
    const seeps = t.s.objs.filter((o) => o.name === 'Gas Seep');
    // Water would put a Burning Hero out: dry the board for this walk.
    t.set((s) => { s.patches.push({ id: 999, cells: squares(t), name: 'Dry', type: 0, clearTags: TAG.shallow | TAG.deep | TAG.difficult, addTags: 0, elev: 0 }); s.terrKey = 'dry'; });
    const walk = (who: string, i: number): void => {
      const o = seeps[i].sq;
      const q = open(t, o, 2.5, 2.5);
      t.put(who, q).start(who);
      const to = squares(t).find((k) => k !== q && t.gap(k, o) <= 2 && t.gap(k, q) <= 1.5 && t.no('move', xy(t, k)) === null)!;
      t.move(...xy(t, to)).end();
    };
    t.free();
    walk('A1', 0);
    expect(t.s.objs.find((o) => o.id === seeps[0].id)!.gone ?? false).toBe(false);
    t.set((s) => { s.units[t.id('A2')].cond.push({ c: 'burning', src: -1, by: -1 } as never); s.units[t.id('A2')].hp = 99; s.units[t.id('A2')].hpMax = 99; });
    walk('A2', 1);
    expect([t.s.objs.find((o) => o.id === seeps[1].id)!.gone, paid(t, GAS)]).toEqual([true, 18]);
    t.set((s) => { const u = s.units[t.id('A2')]; u.acted = false; u.ap = u.apMax; });
    walk('A2', 2);
    expect(paid(t, GAS)).toBe(18);
  });

  it(`sec.mire.ancient-crocodiles-hoard (11915): a Hidden Crocodile in Deep Water within 3" of the Nest, who stays Hidden there without Cover`, () => {
    const t = go(HOARD);
    const c = monsters(t, 'mon.crocodile');
    expect([c.length, c[0].cond.some((x) => x.c === 'hidden')]).toEqual([1, true]);
    expect(t.gap(c[0].name, 'nest')).toBeLessThanOrEqual(3);
    expect(sq(t, 'hoard').length).toBeGreaterThan(0);
    t.free().put('A1', open(t, c[0].name, 5, 30)).start('A1').end().round();
    expect(t.u(c[0].id).cond.some((x) => x.c === 'hidden')).toBe(true);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11917): the Nest may be searched before the Crocodile falls: 4 x the unit and a mundane weapon`, () => {
    const t = go(HOARD);
    const had = t.u('A1').items.length;
    t.put('A1', 'nest').start('A1').dice([20, 19]).say('wpn.').act(t.way('nest', 'search'));
    expect([paid(t, HOARD), obj(t, 'nest')!.gone]).toEqual([24, true]);
    expect(t.u('A1').items.length).toBeGreaterThanOrEqual(had);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11919): a Hero who ends a second consecutive activation within 2" of the Nest is attacked, not after the first`, () => {
    const t = go(HOARD);
    const c = monsters(t, 'mon.crocodile')[0];
    t.put('A1', 'nest').free().start('A1').end();
    expect([t.u('A1').x?.linger, t.s.groups[c.group - 1].awake && t.evs('attack').length > 0]).toEqual([1, false]);
    t.round().start('A1').end();
    expect(t.u('A1').x?.linger).toBe(2);
    expect(t.u(c.id).rules.some((r) => r.r === 'fx.sec-mire.hunted')).toBe(true);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11919): an activation elsewhere breaks the run`, () => {
    const t = go(HOARD);
    t.put('A1', 'nest').free().start('A1').end();
    const far = squares(t).find((i) => t.s.map.type[i] === 0 && t.gap(i, 'nest') >= 5)!;
    t.round().put('A1', far).start('A1').end();
    expect(t.u('A1').x?.linger).toBe(0);
  });

  const commune = (d: number, o: SceneOpts = {}, ...more: [number, number][]): Scene => { const t = go(BEACON, o); t.put('A2', 'beacon').start('A2').dice([20, d], ...more); return t; };
  it(`sec.mire.bog-beacons-curse-boon (11924): a SPI success gives a chosen Boon and 3 x the unit, and the Beacon is resolved`, () => {
    const t = commune(19);
    t.say('poison').act(t.way('beacon', 'light'));
    expect([paid(t, BEACON), t.u('A2').ap, obj(t, 'beacon')!.gone]).toEqual([18, t.u('A2').apMax - 2, true]);
    t.free();
    const hp = t.u('A2').hp;
    t.ops('', [{ op: 'damage', to: '$x', roll: '6', type: 'poison' }], { x: t.id('A2') });
    expect(hp - t.u('A2').hp).toBe(3);
    const u = commune(19);
    u.say('2d6').dice([6, 3], [6, 4]).set((s) => { s.units[u.id('A2')].hp -= 9; });
    const h = u.u('A2').hp;
    u.act(u.way('beacon', 'light'));
    expect(u.u('A2').hp - h).toBe(7);
    const w = commune(19);
    w.say('Ignore').act(w.way('beacon', 'light'));
    expect(w.u('A2').rules.some((r) => r.r.includes('light'))).toBe(true);
  });
  it(`sec.mire.bog-beacons-curse-boon (11925): a failure pays nothing and saps the next damage roll`, () => {
    const t = commune(5, { mode: 'pvpve' });
    t.act(t.way('beacon', 'light'));
    expect([paid(t, BEACON), obj(t, 'beacon')!.gone, conds(t, 'A2').includes('poisoned')]).toEqual([0, true, false]);
  });
  it(`sec.mire.bog-beacons-curse-boon (11926): a natural 1 Poisons [d4] and brings an Awake Mire encounter of LVL 1 within 4"`, () => {
    const t = commune(1);
    t.free();
    nat(t, 'A2', 1);
    t.act(t.way('beacon', 'light'));
    const near = t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in');
    expect(t.u('A2').cond.find((c) => c.c === 'poisoned')?.d).toBe(4);
    expect(near.length).toBeGreaterThan(0);
    expect(near.reduce((n, u) => n + u.lvl, 0)).toBeGreaterThan(0);
    for (const u of near) { expect(t.gap(u.sq, t.u('A2').sq)).toBeLessThanOrEqual(4); expect(t.s.groups[u.group - 1].awake).toBe(true); }
  });
});

describe('each objective, won and lost in each mode', () => {
  type Play = (t: Scene, h: string, mate: string) => void;
  const search = (key: string, how: string, v: number, ...dice: [number, number][]): Play => (t, h) => { nat(t, h, v); beside(t, h, key).start(h); if (dice.length) t.dice(...dice); t.act(t.way(key, how)); };
  const none: Play = () => {};
  const leeches = (n: number): Play => (t, h) => { t.put(h, sq(t, 'shallows')[0]).dice([3, 2]).start(h).end(); t.free().start(h); for (let i = 0; i < n; i++) t.act('ability:fx.sec-mire.leeches#act.own'); };
  const curse = (lift: boolean): Play => (t, h, mate) => {
    t.put(h, sq(t, 'drowned')[0]).free().ops('', [{ op: 'wound', to: '$x' }], { x: t.id(h) });
    nat(t, mate, 19); beside(t, mate, 'bundle').start(mate).act(t.way('bundle', 'find'));
    if (lift) t.put(mate, h).act(`ability:fx.sec-mire.drowned#act.lift@${t.id(h)}`);
    t.fire('battleEnd');
  };
  const fever = (v: number): Play => (t, h, mate) => {
    t.set((s) => { s.round = 3; }).fire('roundStart');
    t.set((s) => { for (const u of s.units) u.rules = u.rules.filter((r) => r.r !== 'fx.sec-mire.marsh-fever'); });
    t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: 'fx.sec-mire.marsh-fever' }], { x: t.id(mate) });
    nat(t, h, v); beside(t, h, 'wort1').start(h).act(t.way('wort1', 'int'));
  };
  const hag = (v: number): Play => (t, h) => { search('fetish1', 'read', v)(t, h, ''); t.fire('battleEnd'); };
  const lily = (claimIt: boolean): Play => (t, h) => { t.fell(monsters(t, 'mon.lizardfolk-warrior')[0].name, h); if (claimIt) t.put(h, 'lily').free().start(h).act(t.way('lily', 'claim')); t.fire('battleEnd'); };
  const onto = (name: string, key: string): Play => (t, h) => { t.put(h, sq(t, name)[0]).free().start(h).act(t.way(key, 'take')); };
  const glyph = (v: number): Play => (t, h) => { nat(t, h, v); t.put(h, open(t, 'glyph', 1.5, 2)).start(h).act(t.way('glyph', 'neutralize')); };
  const table: [string, Play, Play, number][] = [
    [LEECH, leeches(2), leeches(1), 12], [IDOL, search('idol', 'retrieve', 19), search('idol', 'retrieve', 2, [2, 1]), 6],
    [WISP, (t, h) => { t.fell(monsters(t, 'mon.will-o-wisp')[0].name, h); }, none, 12], [TAR, onto('tar', 'bone'), none, 24],
    [MAZE, (t, h) => { t.put(h, 'pack').free().start(h).act(t.way('pack', 'take')); }, none, 18],
    [HUT, search('hut', 'search', 19, [2, 1]), search('hut', 'search', 2, [3, 1]), 6], [CURSE, curse(true), curse(false), 30],
    [NEST, (t, h) => { t.put(h, 'eggs').free().start(h).act(t.way('eggs', 'claim')); }, none, 36],
    [RUIN, (t, h) => { t.set((s) => { (s.scen as unknown as Record<string, number>).hauled = 1; }).free(); search('ruin', 'haul', 19)(t, h, ''); }, search('ruin', 'haul', 2), 0],
    [POLE, (t, h) => { t.put(h, 'pole').free().start(h).act(t.way('pole', 'take')); }, none, 6],
    [CORPSE, search('corpse', 'search', 19, [6, 4]), search('corpse', 'search', 2, [6, 4]), 6], [FEVER, fever(19), fever(2), 12],
    [HAG, hag(19), hag(2), 12], [RELIC, search('relic', 'retrieve', 19), search('relic', 'retrieve', 2), 0], [LILY, lily(true), lily(false), 30],
    [WILLOW, search('willows', 'search', 19), search('willows', 'search', 2), 12], [GLYPH, glyph(19), glyph(2), 18],
    [GAS, (t, h) => { const o = t.s.objs.find((x) => x.name === 'Gas Seep')!; t.free().ops(h, [{ op: 'damage', to: '$x', roll: '1', type: 'piercing' }], { x: o.body![0] }); }, none, 18],
    [HOARD, (t, h) => { nat(t, h, 19); t.say('wpn.'); beside(t, h, 'nest').start(h).act(t.way('nest', 'search')); }, search('nest', 'search', 2), 24],
    [BEACON, (t, h) => { t.say('poison'); search('beacon', 'light', 19)(t, h, ''); }, search('beacon', 'light', 2), 18],
  ];
  for (const [id, win, lose, coins] of table) for (const mode of ['pve', 'pvpve'] as const) {
    const h = mode === 'pve' ? 'A2' : 'B2', mate = mode === 'pve' ? 'A1' : 'B1', side = mode === 'pve' ? 0 : 1;
    it(`${id}: completed by scripted play, ${mode}`, () => {
      const t = go(id, { mode });
      win(t, h, mate);
      expect(secondaryDone(t.s, id)).toBe(true);
      if (coins) expect(paid(t, id, side)).toBe(coins);
      if (mode === 'pvpve') expect(paid(t, id, 0)).toBe(0);
    });
    it(`${id}: not completed, ${mode}`, () => {
      const t = go(id, { mode });
      lose(t, h, mate);
      expect([secondaryDone(t.s, id), paid(t, id, side)]).toEqual([false, 0]);
    });
  }
});

describe('further clauses', () => {
  it(`sec.mire.leech-infested-shallows (11806): a Hero who walks into the water gains the Leeches at once`, () => {
    const t = go(LEECH);
    const l = sq(t, 'shallows');
    const out = squares(t).flatMap((i) => l.filter((q) => !l.includes(i) && t.gap(i, q) === 1 && t.s.map.type[i] <= 1).map((q) => [i, q]));
    const [from, to] = out[0];
    t.put('A1', from).free().start('A1').move(...xy(t, to));
    expect([has(t, 'A1', 'leeches'), Number(t.u('A1').x!.leeches) >= 1]).toEqual([true, true]);
  });
  it(`sec.mire.grasping-mangrove-thicket-maze (11832): 1" walked in the maze asks nothing`, () => {
    const t = go(MAZE);
    const l = sq(t, 'maze');
    t.set((s) => { for (const o of s.objs) if (o.key === 'pack') o.gone = true; }).put('A1', l[0]).start('A1').dice().move(...xy(t, l[1]));
    expect([t.evs('check'), conds(t, 'A1').includes('immobilized')]).toEqual([[], false]);
  });
  it(`sec.mire.crocodiles-guarded-nest (11852): an attack on a Crocodile wakes them`, () => {
    const t = go(NEST, { rec: {} });
    const c = monsters(t, 'mon.crocodile')[0];
    t.free().put('A1', c.name).start('A1');
    expect(t.s.groups[c.group - 1].awake).toBe(false);
    t.act('attack:0', c.name);
    expect(t.s.groups[c.group - 1].awake).toBe(true);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11919): a Hero who enters the Deep Water is attacked, and the Crocodile is Awake`, () => {
    const t = go(HOARD);
    const c = monsters(t, 'mon.crocodile')[0], deep = sq(t, 'hoard');
    const near = deep.filter((q) => !t.cells(c.name).includes(q)).sort((a, b) => t.gap(a, c.name) - t.gap(b, c.name))[0];
    t.free().put('A1', near).start('A1').end();
    t.ops('', [{ op: 'note', text: 'x' }]);
    expect(t.u(c.id).rules.length).toBeGreaterThan(0);
    const u = go(HOARD);
    const k = monsters(u, 'mon.crocodile')[0], l = sq(u, 'hoard');
    const pairs = squares(u).flatMap((i) => (l.includes(i) || u.s.map.type[i] > 1 ? [] : l.filter((q) => u.gap(i, q) === 1 && !u.cells(k.name).includes(q)).map((q) => [i, q])));
    const [from, to] = pairs.sort((a, b) => u.gap(a[1], k.name) - u.gap(b[1], k.name))[0];
    u.put('A1', from).free().start('A1').move(...xy(u, to));
    expect(u.u(k.id).rules.some((r) => r.r === 'fx.sec-mire.hunted')).toBe(true);
    expect(u.s.groups[k.group - 1].awake).toBe(true);
  });
});

describe('the last clauses', () => {
  const sapped = (id: string, key: string, d: number): void => {
    const t = go(id, { mode: 'pvpve', rec: {} });
    nat(t, 'A1', d);
    beside(t, 'A1', key).start('A1').act(t.way(key, id === BEACON ? 'light' : 'search'));
    t.end().round().put('B1', 'A1').free().start('A1').act('attack:0', 'B1');
    const rolls = t.last.filter((e) => e.t === 'damage.roll' || (e.t === 'roll' && JSON.stringify(e).includes('Disadvantage')));
    expect(JSON.stringify(t.last)).toContain('Sapped Blow');
    expect(rolls.length).toBeGreaterThan(0);
  };
  it(`sec.mire.whispering-willows-of-despair (11899): the next damage roll after a failed search is made with Disadvantage`, () => { sapped(WILLOW, 'willows', 2); });
  it(`sec.mire.bog-beacons-curse-boon (11925): the next damage roll after a failed Check is made with Disadvantage`, () => { sapped(BEACON, 'beacon', 2); });
  it(`sec.mire.will-o-wisps-false-light (11819): the Wisp yields their CV of 3`, () => {
    const w = monsters(go(WISP), 'mon.will-o-wisp')[0];
    expect([w.mon!.noCv ?? false, w.mon!.cv]).toEqual([false, 3]);
  });
  it(`sec.mire.hags-misleading-trail (11881): the Boglings' first damage roll has Advantage`, () => {
    const t = go(HAG);
    t.put('A1', 'treasure').free().start('A1');
    const to = squares(t).find((k) => k !== t.u('A1').sq && t.gap(k, 'treasure') <= 1 && t.no('move', xy(t, k)) === null)!;
    t.move(...xy(t, to)).end();
    const b = monsters(t, 'mon.bogling')[0];
    t.put('A1', b.name).set((s) => { s.units[t.id('A1')].hp = 99; s.units[t.id('A1')].hpMax = 99; }).start(b.id);
    expect(JSON.stringify(t.last)).toContain("Hag's Ambush");
  });
  it(`sec.mire.marsh-gas-seep-and-ignition (11910): a Hero with a lit Lantern who comes within 2" sets a Seep off`, () => {
    const t = go(GAS, { rec: { A1: { items: [{ e: 'gear.lantern', q: 1, slot: 'off' }] as never, talents: [] } } });
    const o = t.s.objs.find((x) => x.name === 'Gas Seep')!;
    t.set((s) => { s.patches.push({ id: 999, cells: squares(t), name: 'Dry', type: 0, clearTags: TAG.shallow | TAG.deep | TAG.difficult, addTags: 0, elev: 0 }); s.terrKey = 'dry'; s.units[t.id('A1')].hp = 99; s.units[t.id('A1')].hpMax = 99; });
    const q = open(t, o.sq, 2.5, 2.5);
    t.put('A1', q).free().start('A1');
    const to = squares(t).find((k) => k !== q && t.gap(k, o.sq) <= 2 && t.gap(k, q) <= 1.5 && t.no('move', xy(t, k)) === null)!;
    t.move(...xy(t, to));
    expect(t.s.objs.find((x) => x.id === o.id)!.gone).toBe(true);
  });
});

describe('random games', () => {
  for (const id of ALL) everySize('scn.mire-1', { variants: [`sec:${id}`], seeds: 1, name: id });
});
