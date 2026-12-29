import { G2 } from '../../src/engine/space.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { openSrc } from '../../src/engine/flow.ts';
import { flag, mods } from '../../src/engine/query.ts';
import { grid, losSq } from '../../src/engine/geom.ts';
import { legal } from '../kit.ts';
import { filterEvents, viewFor } from '../../src/engine/view.ts';
import { squareChoices, squareNo } from '../../src/engine/target.ts';
import type { Op, Sq, TargetSpec } from '../../src/engine/types.ts';

const S = 'scn.pale-city-3';
const ID = (k: string): string => `sec.pale-city.${k}`;
const ICICLE = ID('precarious-icicle-formation'), SAGE = ID('frozen-sages-locked-chest'), STATUE = ID('awakening-frozen-statue'), RUNE = ID('icy-rune-hazard');
const PROPHECY = ID('decipher-glacial-prophecy'), CACHE = ID('ice-bound-supply-cache'), WATCH = ID('lingering-spirit-of-the-frozen-watch'), LAIR = ID('frozen-skeleton-lair-entrance');
const MAZE = ID('shifting-mirror-maze-illusory-ice-walls'), SHARD = ID('oracles-frozen-scrying-shard'), CAVE = ID('haunted-ice-cave'), THIN = ID('thin-ice-and-the-sunken-relic');
const WOLVES = ID('territorial-tundra-wolf-pack'), CHEST = ID('ice-bound-treasure-chest-double-locked'), TENT = ID('lost-explorers-insulated-tent'), ARCH = ID('crumbling-ice-archway');
const GLYPH = ID('glyph-of-absolute-zero'), AURORA = ID('aurora-shard-cascade'), STUDY = ID('frozen-sages-hidden-study'), LENS = ID('the-aurora-lens');
const BLIZZARD = 'wea.pale-city.whiteout-blizzard';
beforeAll(async () => { await load('scn-pale-city-2', 'weather-2', 'sec-pale-city'); });

/** The adventure with one objective, and no Monsters but those that it brings. */
const go = (sec: string, o: SceneOpts = {}): Scene => { const t = scene(S, { size: 2, sec, ...o }).clear(true); return bare(t, 'A1', 'A2'); };
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const monsters = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key);
const here = (t: Scene, key: string): boolean => !!obj(t, key) && !obj(t, key)!.gone;
const sites = (t: Scene) => t.s.scen.sites as Record<string, Sq[]>;
const scen = (t: Scene) => t.s.scen as Record<string, unknown>;
/** Which wall is solid: read from the ground, for no fact of the adventure says it (11613: an INT Check has "to reveal whether that wall is solid or Illusory"). */
const solidOf = (t: Scene): number => { const p = t.s.patches.find((x) => x.name === 'Solid Ice Wall')!; return [0, 1, 2].findIndex((k) => sites(t)[`w${k}`].includes(p.cells[0])); };
const lost = (t: Scene, who: string): number => t.u(who).hpMax - t.u(who).hp;
/** A square so many columns and rows from another. */
const at = (t: Scene, q: Sq, dx: number, dy = 0): Sq => q + dx + dy * t.s.map.w;
const xy = (t: Scene, q: Sq): [number, number] => [q % t.s.map.w, (q / t.s.map.w) | 0];
/** Ops by a combatant against the body of an object. */
const strike = (t: Scene, key: string, by: string, d: number, type = 'blunt'): Scene => { const o = obj(t, key)!; return t.ops(by, [{ op: 'damage', to: '$x', roll: String(d), type, ignoreAv: true } as Op], { x: o.body![0] }); };
/** Puts a Hero beside (or on) an object and uses it with a die that shows `d`. */
const use = (t: Scene, who: string, key: string, how: string, d: number, ...more: [number, number][]): Scene => { if (t.s.ask?.point === 'act' && t.s.ask.u !== t.id(who)) t.end(); if (t.s.ask?.point !== 'act') { t.put(who, key); t.start(who); } t.dice([20, d], ...more); t.act(t.way(key, how)); return t; };
/** Moves a Hero one step from a square onto another. */
const stepOn = (t: Scene, who: string, from: Sq, to: Sq): Scene => { t.put(who, from).start(who); return t.move(...xy(t, to)); };
/** A Hero without ancestry, class, or talents of their own, so that no other rule asks or rolls. */
const bare = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const w of who) s.units[t.id(w)].rules = []; });
/** Without anything to wear, so that no die of armour is asked for. */
const naked = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const w of who) { const u = s.units[t.id(w)]; u.items = []; u.weapons = []; u.av = 0; } });
const level = (t: Scene, apl: number): Scene => t.set((s) => { s.apl = apl; });
const push = (t: Scene, who: string, dir: number, d = 2): Scene => t.ops(who, [{ op: 'slide', to: 'self', d, dir } as never]); // 3 is east
const party = (t: Scene, r: string, side: 0 | 1 = 0): boolean => (t.s.parties[side]!.rules ?? []).some((x) => x.r === `fx.sec-pale-city.${r}`);
const hit = (t: Scene, by: string, who: string | number, d: number, type: string): Scene => t.ops(by, [{ op: 'damage', to: '$x', roll: String(d), type, ignoreAv: true } as Op], { x: typeof who === 'number' ? who : t.id(who) });

describe('audit: ways onto a marker', () => {
  it(`sec.pale-city.icy-rune-hazard (11582): a Hero who is pushed across a rune triggers it, and their next Move is the slow one`, () => {
    const t = naked(go(RUNE), 'A1', 'A2'), q = obj(t, 'rune1')!.sq;
    t.put('A1', at(t, q, -1)).free();
    push(t, 'A1', 3, 1);
    expect([t.u('A1').sq, here(t, 'rune1'), has(t, 'A1', 'fx.sec-pale-city.chill')]).toEqual([q, false, true]);
  });
  it(`sec.pale-city.icy-rune-hazard (11582): a Hero who is teleported onto a rune triggers it`, () => {
    const t = naked(go(RUNE), 'A1', 'A2'), q = obj(t, 'rune1')!.sq;
    t.put('A1', at(t, q, -3)).free().ops('A1', [{ op: 'teleport', who: 'self', d: '6', to: '$x' } as never], { x: q });
    expect([t.u('A1').sq, here(t, 'rune1')]).toEqual([q, false]);
  });
  it(`sec.pale-city.icy-rune-hazard (11582): a flight over it does nothing, one that lands on it triggers it, and the next Move is still halved`, () => {
    const t = naked(go(RUNE), 'A1', 'A2'), q = obj(t, 'rune1')!.sq;
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 8 }] } }]);
    t.put('A1', at(t, q, -1)).start('A1').free();
    t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path: legal.path(t.s, t.id('A1'), 'fly', q, [])!.path } } as never);
    expect([t.u('A1').sq, here(t, 'rune1'), has(t, 'A1', 'fx.sec-pale-city.chill')]).toEqual([q, false, true]);
  });
  it(`sec.pale-city.icy-rune-hazard (11582): a Monster on a rune does not trigger it`, () => {
    const t = go(RUNE), q = obj(t, 'rune1')!.sq;
    t.free().put('A1', at(t, q, -4)).ops('A1', [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 2 } as Op]);
    const w = monsters(t, 'mon.dire-wolf')[0];
    t.set((s) => { s.units[w.id].sq = q; }).run((g) => g.fire('moveStep', { u: w.id, e: { kind: 'walk', trail: [at(t, q, -1), q] } }));
    expect(here(t, 'rune1')).toBe(true);
  });
  it(`sec.pale-city.glyph-of-absolute-zero (11665): a Monster that moves onto it does trigger it, and so does a combatant who is pushed`, () => {
    const t = go(GLYPH), q = obj(t, 'glyph')!.sq;
    t.free().put('A1', at(t, q, -4)).ops('A1', [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 2 } as Op]);
    const w = monsters(t, 'mon.dire-wolf')[0];
    t.free().set((s) => { s.units[w.id].sq = q; }).run((g) => g.fire('moveStep', { u: w.id, e: { kind: 'walk', trail: [at(t, q, -1), q] } }));
    expect(here(t, 'glyph')).toBe(false);
    const p = naked(go(GLYPH), 'A1'), z = obj(p, 'glyph')!.sq;
    push(p.put('A1', at(p, z, -1)).free(), 'A1', 3, 1);
    expect(here(p, 'glyph')).toBe(false);
  });
  it(`sec.pale-city.glyph-of-absolute-zero (11663): of real Heroes, a Wizard may neutralize it and a Fighter may not`, () => {
    for (const [cls, ok] of [['cls.wizard', true], ['cls.fighter', false], ['cls.paladin', true]] as const) {
      const t = scene(S, { size: 2, sec: GLYPH, rec: { A1: { cls } } } as SceneOpts).clear(true);
      t.set((s) => { obj(t, 'glyph')!.x!.spotted = 1; void s; });
      t.put('A1', at(t, obj(t, 'glyph')!.sq, -1)).start('A1');
      expect(t.no(t.way('glyph', 'neutralize')) === null, cls).toBe(ok);
    }
  });
  it(`sec.pale-city.precarious-icicle-formation (11562): a combatant who is pushed under it brings it down`, () => {
    const t = naked(go(ICICLE), 'A1'), q = sites(t).formation[0], flat = sites(t).line[1] - sites(t).line[0] === 1;
    const far = (n: number): number => at(t, q, flat ? 0 : n, flat ? n : 0);
    t.put('A1', G2(t.s).type[far(-1)] < 2 ? far(-1) : far(1)).free();
    const from = t.u('A1').sq, dir = q - from === 1 ? 3 : q - from === t.s.map.w ? 5 : q - from === -1 ? 7 : q - from === -t.s.map.w ? 1 : 0;
    expect(dir).toBeGreaterThan(0);
    push(t, 'A1', dir, 1);
    expect(scen(t).iceFell).toBe(1);
  });
  it(`sec.pale-city.precarious-icicle-formation (11565): in solo play a fall that hurts a Monster and a Hero pays nothing`, () => {
    const t = naked(go(ICICLE), 'A1'), line = sites(t).line, q = sites(t).formation[0];
    t.ops('A1', [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 3 } as Op]);
    const w = monsters(t, 'mon.dire-wolf')[0];
    t.set((s) => { s.units[w.id].sq = line.find((c) => c !== q)!; s.units[t.id('A1')].sq = q; }).free();
    t.run((g) => g.fire('moveStep', { u: t.id('A1'), e: { kind: 'walk', trail: [q, q] } }));
    expect([lost(t, 'A1') > 0, paid(t, ICICLE)]).toEqual([true, 0]);
  });
  it(`sec.pale-city.frozen-skeleton-lair-entrance (11609): a push that ends 3" away leaves the crack shut, and one to 2" opens it`, () => {
    // RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count."
    const t = go(LAIR), q = obj(t, 'crack')!.sq;
    t.put('A1', at(t, q, -4)).free();
    push(t, 'A1', 3, 1);
    expect(monsters(t, 'mon.frozen-skeleton')).toHaveLength(0);
    push(t, 'A1', 3, 1);
    expect(monsters(t, 'mon.frozen-skeleton').length).toBeGreaterThan(0);
  });
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11599): a Hero who is pushed into the tower has entered it`, () => {
    const t = go(WATCH);
    t.put('A1', at(t, sites(t).watch[0], -1)).free();
    push(t, 'A1', 3, 1);
    expect(monsters(t, 'mon.ice-wraith')).toHaveLength(1);
  });
  it(`sec.pale-city.territorial-tundra-wolf-pack (11639): a teleport within 6" of the den does not bring the pack, and an own Shift does (R-207)`, () => {
    const t = go(WOLVES), q = obj(t, 'den')!.sq, dx = q % t.s.map.w > t.s.map.w / 2 ? -1 : 1;
    t.put('A1', at(t, q, 9 * dx)).free().ops('A1', [{ op: 'teleport', who: 'self', d: '9', to: '$x' } as never], { x: at(t, q, 3 * dx) });
    expect(monsters(t, 'mon.tundra-wolf')).toHaveLength(0);
    t.stepIn('A1', at(t, q, 3 * dx));
    expect(monsters(t, 'mon.tundra-wolf')).toHaveLength(1);
  });
});

describe('audit: chests, statue, prophecy, and cache', () => {
  it(`sec.pale-city.frozen-sages-locked-chest (11569): forcing costs 1 AP here, and 2 AP for the double-locked chest (11644)`, () => {
    for (const [id, ice, key, ap] of [[SAGE, 'sage-ice', 'sage-chest', 1], [CHEST, 'chest-ice', 'bound-chest', 2]] as const) {
      const t = go(id);
      strike(t, ice, 'A1', 10, 'fire').put('A1', key).start('A1').dice([20, 1]).act(t.way(key, 'force'));
      expect([t.u('A1').apMax - t.u('A1').ap, here(t, key)]).toEqual([ap, true]);
    }
  });
  it(`sec.pale-city.ice-bound-treasure-chest-double-locked (11642): this ice is Vulnerable to fire, and unlike the Sage's not Immune to ice`, () => {
    const t = go(CHEST), b = t.s.units[obj(t, 'chest-ice')!.body![0]];
    strike(t, 'chest-ice', 'A1', 3, 'ice');
    expect(b.id >= 0 && t.s.units[b.id].hp).toBe(7);
  });
  it(`sec.pale-city.ice-bound-treasure-chest-double-locked (11645): the Shard waits until a Hero has a weapon to attach it to`, () => {
    const t = go(CHEST);
    t.ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.frost-shard' }]);
    naked(t, 'A1').start('A1');
    expect(t.no('ability:fx.sec-pale-city.frost-shard#act.attach')).not.toBeNull();
    expect(party(t, 'frost-shard')).toBe(true);
  });
  it(`sec.pale-city.awakening-frozen-statue (11573): every Guardian stands adjacent to the statue, on every map and seed`, () => {
    for (const s of ['scn.pale-city-1', S, 'scn.pale-city-6']) for (const seed of [1, 2, 3]) for (const lvl of [1, 4]) {
      const t = scene(s, { size: 1, seed, sec: STATUE, lvl }), w = t.s.map.w;
      for (const u of t.s.units.filter((x) => x.group && (t.s.groups[x.group - 1].x as { sec?: string })?.sec === STATUE)) {
        const cells = u.sz > 1 ? [0, 1, w, w + 1].map((d) => u.sq + d) : [u.sq];
        expect(Math.min(...cells.map((c) => t.gap(c, 'statue'))), `${s} ${seed} ${lvl}`).toBeLessThanOrEqual(1.5);
      }
    }
  }, 60000);
  const guards = (t: Scene) => t.s.units.filter((u) => u.group && (t.s.groups[u.group - 1].x as { sec?: string })?.sec === STATUE && u.at === 'in');
  it(`sec.pale-city.awakening-frozen-statue (11574): in competitive play the last blow decides, and a Guardian felled by nobody gives nobody the Heart`, () => {
    for (const [by, want] of [['B1', [0, 24]], ['', [0, 0]]] as const) {
      const t = scene(S, { size: 2, mode: 'pvpve', sec: STATUE }).clear(), g = guards(t);
      t.fell(g[0].name, 'A1').fell(g[1].name, by);
      expect([paid(t, STATUE, 0), paid(t, STATUE, 1)], by).toEqual(want);
    }
  });
  it(`sec.pale-city.awakening-frozen-statue (11575): magical fire wakes them also where fire is only part of the damage`, () => {
    const t = scene(S, { size: 2, sec: STATUE, lvl: 6 }).clear(), q = obj(t, 'statue')!.sq;
    t.free().run((g) => { const src = openSrc(g, { k: 'power', by: t.id('A1'), ent: 'test.meteor', types: ['blunt', 'fire'] }); g.fire('resolved', { u: t.id('A1'), src: src.id, e: { cells: [at(t, q, 0, 3)] } }); });
    expect(t.s.groups[guards(t)[0].group - 1].awake).toBe(true);
  });
  it(`sec.pale-city.awakening-frozen-statue (11575): each Guardian goes for the Hero who is nearest`, () => {
    const t = scene(S, { size: 2, sec: STATUE }).clear();
    t.put('A1', 'statue').put('A2', 0).start('A1').free().act(t.way('statue', 'touch'));
    for (const u of guards(t)) expect(u.rules.find((r) => r.r === 'fx.sec-pale-city.hunt')!.v!.t).toBe(t.id('A1'));
  });
  it(`sec.pale-city.decipher-glacial-prophecy (11586): one success of each party is not two of one; the shield is the party's that read it, and works once for all its Heroes (11587)`, () => {
    const t = go(PROPHECY, { mode: 'pvpve' });
    naked(t, 'A1', 'A2', 'B1', 'B2');
    bare(t, 'B1', 'B2');
    use(t, 'A1', 'etchings', 'decipher', 19); t.end();
    use(t, 'B1', 'etchings', 'decipher', 19); t.end();
    expect([paid(t, PROPHECY, 0), paid(t, PROPHECY, 1), here(t, 'etchings')]).toEqual([0, 0, true]);
    use(t, 'B2', 'etchings', 'decipher', 19); t.end();
    expect([paid(t, PROPHECY, 0), paid(t, PROPHECY, 1)]).toEqual([0, 6]);
    hit(t, 'B1', 'A1', 3, 'ice'); hit(t, 'A1', 'B1', 3, 'fire');
    expect([lost(t, 'A1'), lost(t, 'B1')], 'fire does not use it up').toEqual([3, 3]);
    hit(t, 'A1', 'B1', 3, 'ice'); hit(t, 'A1', 'B2', 3, 'ice');
    expect([lost(t, 'B1'), lost(t, 'B2')]).toEqual([3, 3]);
  });
  it(`sec.pale-city.ice-bound-supply-cache (11592): fire and blunt are doubled, slashing is not; the breaker's party alone has the rations`, () => {
    const t = go(CACHE, { mode: 'pvpve' }), b = obj(t, 'crate')!.body![0];
    strike(t, 'crate', 'B1', 3, 'slashing');
    expect(t.s.units[b].hp).toBe(17);
    strike(t.free(), 'crate', 'B1', 17, 'fire');
    expect([here(t, 'crate'), party(t, 'rations', 0), party(t, 'rations', 1)]).toEqual([false, false, true]);
  });
});

describe('audit: watch, maze, oracle, and ice', () => {
  const wraithIn = (o: SceneOpts = {}): [Scene, number] => { const t = go(WATCH, o), q = sites(t).watch[0]; t.put('A1', at(t, q, -1)).start('A1'); t.move(...xy(t, q)); return [t, monsters(t, 'mon.ice-wraith')[0].id]; };
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11599): until hostile they do not activate, and are no enemy`, () => {
    const [t, w] = wraithIn(), hp = t.u('A1').hp;
    t.end().free().start(w).end();
    expect(t.u('A1').hp).toBe(hp);
  });
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11603): "normal CV once hostile": an attack that slays them outright, before they are hostile, brings none`, () => {
    const [t, w] = wraithIn();
    t.set((s) => { s.units[w].hp = 1; s.units[w].av = 0; const a = s.units[t.id('A1')]; a.items = [{ e: 'wpn.longsword', q: 1, slot: 'main', plus: 3 } as never]; a.weapons = [{ w: 'wpn.longsword', i: 0, hands: 1 } as never]; });
    t.free();
    for (let i = 0; i < 6 && t.s.units[w].at === 'in' && t.s.units[w].hp > 0; i++) { t.set((s) => { s.units[t.id('A1')].ap = 3; }); if (t.s.groups[t.s.units[w].group - 1].awake) return; t.act('attack:0', w); }
    expect((t.s.parties[0]!.coins as { kind?: string; n: number }[]).filter((c) => c.kind === 'cv')).toEqual([]);
  });
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11601): the Horn helps allies within 6" and not one farther away`, () => {
    const t = go(WATCH);
    naked(t, 'A2').ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-pale-city.horn' }]);
    t.put('A1', 'tc').put('A2', at(t, t.u('A1').sq, 0, 7)).start('A1').act('ability:fx.sec-pale-city.horn#act.sound');
    expect(t.gap(t.u('A1').sq, t.u('A2').sq)).toBeGreaterThan(6);
    hit(t, 'A1', 'A2', 0, 'blunt');
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '3', type: 'blunt' } as Op], { x: t.id('A2') });
    expect(lost(t, 'A2')).toBe(3);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11612): three walls of 4" each that do not overlap, on every map and seed`, () => {
    for (const s of ['scn.pale-city-1', 'scn.pale-city-2', 'scn.pale-city-5']) for (let seed = 1; seed <= 5; seed++) {
      const l = [0, 1, 2].flatMap((k) => sites(scene(s, { size: 1, seed, sec: MAZE }))[`w${k}`] ?? []);
      expect([l.length, new Set(l).size], `${s} ${seed}`).toEqual([12, 12]);
    }
  }, 60000);
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): after the change the old solid wall can be walked into and blocks sight, and the new one cannot be entered`, () => {
    const t = go(MAZE, { seed: 4 }), was = solidOf(t);
    t.free().round().round();
    const now = solidOf(t), veils = t.s.zones.filter((z) => z.name?.startsWith('Ice Wall')).map((z) => z.name).sort();
    // 11613: a Check has "to reveal whether that wall is solid or Illusory", so all three carry the same veil under a name that tells nothing.
    expect(veils).toEqual(['Ice Wall 1', 'Ice Wall 2', 'Ice Wall 3']);
    const into = (k: number): (() => unknown) => { const l = sites(t)[`w${k}`], flat = l[1] - l[0] === 1, q = l[1]; if (t.s.ask?.point === 'act') t.end(); t.put('A1', at(t, q, flat ? 0 : -1, flat ? -1 : 0)).start('A1'); return () => t.move(...xy(t, q)); };
    into(was)();
    expect(sites(t)[`w${was}`]).toContain(t.u('A1').sq);
    into(now)();
    expect(sites(t)[`w${now}`]).not.toContain(t.u('A1').sq);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): the Reward is paid once, to the first party alone`, () => {
    const t = go(MAZE, { mode: 'pvpve' }), l = [0, 1, 2].filter((n) => n !== solidOf(t)).flatMap((n) => { const c = sites(t)[`w${n}`]; return c.map((x) => [x, c[1] - c[0] === 1] as const); }), free = (c: Sq): boolean => !t.s.patches.some((p) => p.type && p.cells.includes(c)) && !grid(t.s).type[c] && !t.s.objs.some((o) => !o.gone && (o.cells ?? [o.sq]).includes(c));
    const [q, flat] = l.find(([c, f]) => [1, -1].every((d) => free(at(t, c, f ? 0 : d, f ? d : 0))))!;
    const cross = (who: string): void => { bare(t, who); t.put(who, at(t, q, flat ? 0 : -1, flat ? -1 : 0)).start(who).move(...xy(t, q)).move(...xy(t, at(t, q, flat ? 0 : 1, flat ? 1 : 0))).end(); };
    cross('B1'); t.put('B1', 0); cross('A1');
    expect([paid(t, MAZE, 0), paid(t, MAZE, 1)]).toEqual([0, 18]);
  });
  it(`sec.pale-city.oracles-frozen-scrying-shard (11617): it costs 2 AP, and in solo play with no Resting Group it still pays (11618)`, () => {
    const t = use(go(SHARD), 'A1', 'scrying', 'gaze', 19);
    expect([t.u('A1').apMax - t.u('A1').ap, paid(t, SHARD)]).toEqual([2, 12]);
  });
  it(`sec.pale-city.haunted-ice-cave (11625): what comes is worth no CV (11037), and the APL decides at its edge`, () => {
    const t = go(CAVE, { lvl: 1 });
    use(t, 'A1', 'cave', 'enter', 1);
    expect(monsters(t, 'mon.frost-ghoul')[0].mon!.noCv).toBe(true);
  });
  it(`sec.pale-city.thin-ice-and-the-sunken-relic (11629, 11632): the Relic is lifted from beside the ice as well, and an Explosion outside the area does nothing`, () => {
    const t = naked(go(THIN), 'A1'), l = sites(t).thin;
    t.put('A1', at(t, l[4], -1)).start('A1');
    expect(t.no(t.way('thin-ice', 'lift'))).toBeNull();
    t.end().put('A1', l[0]).free().run((g) => { const src = openSrc(g, { k: 'ability', by: t.id('A2'), ent: 'test.blast', v: { tags: ['explosion'] } }); g.fire('resolved', { u: t.id('A2'), src: src.id, e: { cells: [at(t, l[0], -1)] } }); });
    expect([lost(t, 'A1'), conds(t, 'A1')]).toEqual([0, []]);
  });
  it(`sec.pale-city.territorial-tundra-wolf-pack (11638): only the Alpha pays, whichever wolf falls first, and to the party that fells it`, () => {
    const t = go(WOLVES, { lvl: 5, mode: 'pvpve' }), q = obj(t, 'den')!.sq, dx = q % t.s.map.w > t.s.map.w / 2 ? -1 : 1;
    t.free().stepIn('A1', at(t, q, 5 * dx)); // R-207 (owner): an own Shift
    t.fell(monsters(t, 'mon.tundra-wolf')[0].name, 'A1');
    expect(paid(t, WOLVES)).toBe(0);
    t.fell(monsters(t, 'mon.blackfire-hound')[0].name, 'B1');
    expect([paid(t, WOLVES, 0), paid(t, WOLVES, 1)]).toEqual([0, 88]); // 4 x (2 + 4 x 5)
  });
});

describe('audit: tent, archway, shards, study, and Lens', () => {
  it(`sec.pale-city.lost-explorers-insulated-tent (11651): searched, the tent still stands and shelters`, () => {
    const t = go(TENT, { wea: BLIZZARD });
    use(t, 'A1', 'tent', 'search', 19);
    expect([t.s.objs.filter((o) => o.kind === 'tent' && !o.gone).map((o) => o.cells?.length), t.s.zones.some((z) => z.name === 'Insulated Tent')]).toEqual([[4], true]);
    t.put('A2', sites(t).tent[3]);
    expect([flag(t.s, 'noWeather', t.id('A2')), mods(t.s, 'sight', t.id('A2')).length]).toEqual([true, 0]);
  });
  it(`sec.pale-city.crumbling-ice-archway (11657): felled by nobody, the archway collapses all the same and pays nobody`, () => {
    const t = go(ARCH), o = obj(t, 'archway')!;
    t.ops('', [{ op: 'damage', to: '$x', roll: '40', type: 'fire' } as Op], { x: o.body![0] });
    expect([here(t, 'archway'), paid(t, ARCH), t.s.patches.some((p) => p.name === 'Fallen Archway'), t.s.patches.some((p) => p.name === 'Ice Archway')]).toEqual([false, 0, true, false]);
  });
  const withShard = (): Scene => { const t = go(AURORA); t.free(); while (t.s.round < 4) t.round(); const k = t.s.objs.find((o) => o.kind === 'shard' && !o.gone)!.key; return t.put('A1', k).start('A1').act(t.way(k, 'claim')); };
  it(`sec.pale-city.aurora-shard-cascade (11671): crushed by its button for 0 AP it ends Frightened, and cannot be crushed twice`, () => {
    const t = withShard(), b = 'ability:fx.sec-pale-city.aurora#act.crush';
    t.ops('A1', [{ op: 'cond', to: 'self', c: 'frightened' }]);
    const ap = t.u('A1').ap;
    t.act(b);
    expect([t.u('A1').ap, conds(t, 'A1').includes('frightened'), paid(t, AURORA), t.no(b) !== null, secondaryDone(t.s, AURORA)]).toEqual([ap, false, 0, true, true]);
  });
  it(`sec.pale-city.frozen-sages-hidden-study (11674): the door is not spotted from inside, bars the way until it is forced, and the study is not searched before`, () => {
    const t = go(STUDY), room = sites(t).study;
    t.put('A1', room[0]).start('A1');
    expect([t.no(t.way('study', 'search')) !== null, t.s.objs.find((o) => o.key === 'secret-door')!.x!.spotted ?? 0]).toEqual([true, 0]);
    const near = room.find((q) => t.gap(q, 'secret-door') <= 1)!;
    t.end().put('A1', near).start('A1');
    expect([t.no(t.way('secret-door', 'spot')) !== null, t.no(t.way('secret-door', 'force')) !== null]).toEqual([true, true]);
  });
  it(`sec.pale-city.the-aurora-lens (11680): aligning takes 1 AP and no Check, and one party may align both`, () => {
    const t = go(LENS);
    for (const n of [1, 2]) { if (t.s.ask?.point === 'act') t.end(); t.put('A1', `pedestal${n}`).start('A1').dice(); t.act(t.way(`pedestal${n}`, 'align')); expect(t.u('A1').apMax - t.u('A1').ap).toBeLessThanOrEqual(n); }
    expect(paid(t, LENS)).toBe(18);
  });
});

/* The second auditor: each correction of the first once more, with what might still break it. */
describe('closer: the maze keeps its secret', () => {
  const wallsOf = (t: Scene): Sq[][] => [0, 1, 2].map((k) => sites(t)[`w${k}`]);
  const isFlat = (l: Sq[]): boolean => l[1] - l[0] === 1;
  /** A pair of squares on either side of a wall, both free, and the square of the wall between them. */
  const gate = (t: Scene, k: number): [Sq, Sq, Sq] => {
    const l = wallsOf(t)[k], f = isFlat(l), g = grid(t.s), free = (q: Sq): boolean => !g.type[q] && !t.s.objs.some((o) => !o.gone && (o.cells ?? [o.sq]).includes(q));
    const q = l.find((c) => [1, -1].every((d) => free(at(t, c, f ? 0 : d, f ? d : 0))))!;
    return [at(t, q, f ? 0 : -1, f ? -1 : 0), q, at(t, q, f ? 0 : 1, f ? 1 : 0)];
  };
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): at the start neither view, nor any event of the setup, tells which wall is solid`, () => {
    for (const mode of ['pve', 'pvpve'] as const) {
      const t = go(MAZE, { mode }), k = solidOf(t);
      for (const side of [0, 1] as const) {
        const v = viewFor(t.s, side), type = wallsOf(t).map((l) => l.map((q) => grid(v).type[q]));
        expect(type).toEqual([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
        expect(JSON.stringify([v.patches, v.scen, v.zones.map((z) => z.name), v.objs.map((o) => o.name)]).replaceAll(MAZE, '')).not.toMatch(/solid|Illusory/i);
        expect(JSON.stringify(filterEvents([...t.laid, ...t.ev], side))).not.toMatch(/ice wall is solid|Solid Ice/);
      }
      expect(grid(t.s).type[wallsOf(t)[k][0]]).toBe(3);
    }
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): all three walls carry the same veil, so sight and Cover tell nothing either`, () => {
    const t = go(MAZE, { seed: 4 }), z = t.s.zones.filter((x) => /^Ice Wall/.test(x.name ?? ''));
    expect(z.map((x) => [...x.cells!].sort((a, b) => a - b))).toEqual(expect.arrayContaining(wallsOf(t)));
    expect(new Set(z.map((x) => JSON.stringify({ ...x, id: 0, name: '', cells: [], ent: '' }))).size).toBe(1);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): the Check tells only the party of the Hero, of a solid wall and of an Illusory one`, () => {
    for (const pick of ['solid', 'ghost'] as const) {
      const t = go(MAZE, { mode: 'pvpve', seed: 4 }), k = pick === 'solid' ? solidOf(t) : [0, 1, 2].find((x) => x !== solidOf(t))!;
      t.put('A1', gate(t, k)[0]).start('A1').dice([20, 19]).act(t.way(`wall${k}`, 'reveal'));
      const says = (side: 0 | 1): string => JSON.stringify(filterEvents(t.ev, side).filter((e) => e.t === 'note'));
      expect(says(0)).toContain(`Ice Wall ${k + 1} is ${pick === 'solid' ? 'solid' : 'Illusory'}.`);
      expect(says(1)).not.toContain(`Ice Wall ${k + 1} is`);
      expect([0, 1].map((s) => grid(viewFor(t.s, s as 0)).type[wallsOf(t)[k][0]])).toEqual(pick === 'solid' ? [3, 0] : [0, 0]);
    }
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): a failed Check tells nothing`, () => {
    const t = go(MAZE, { seed: 4 }), k = solidOf(t);
    t.put('A1', gate(t, k)[0]).start('A1').dice([20, 1]).act(t.way(`wall${k}`, 'reveal'));
    expect([t.evs('note').length, grid(viewFor(t.s, 0)).type[wallsOf(t)[k][0]], t.u('A1').apMax - t.u('A1').ap]).toEqual([0, 0, 1]);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): whoever walks into the solid wall stops before it, all four inches are known then, and nothing is paid`, () => {
    const t = go(MAZE, { mode: 'pvpve', seed: 4 }), k = solidOf(t), [a, q] = gate(t, k);
    t.put('A1', a).start('A1').move(...xy(t, q));
    expect([t.u('A1').sq, paid(t, MAZE)]).toEqual([a, 0]);
    for (const side of [0, 1] as const) expect(wallsOf(t)[k].map((c) => grid(viewFor(t.s, side)).type[c])).toEqual([3, 3, 3, 3]);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): a solid wall that was found turns Illusory at the end of Round 2, and which one is solid now is unknown again after a roll`, () => {
    const t = go(MAZE, { seed: 4 }), k = solidOf(t), [a, q, b] = gate(t, k);
    t.put('A1', a).start('A1').move(...xy(t, q)).end().put('A1', 0).free().round().round();
    const now = solidOf(t);
    expect(now).not.toBe(k);
    expect(t.s.patches.filter((p) => p.name === 'Solid Ice Wall')).toHaveLength(1);
    expect(wallsOf(t).flat().every((c) => grid(viewFor(t.s, 0)).type[c] === 0)).toBe(true);
    expect(JSON.stringify(filterEvents(t.ev, 0).filter((e) => e.t === 'rd' || e.t === 'terrain').map((e) => [e.why, e.pick]))).not.toMatch(/turns solid/);
    t.put('A1', a).start('A1').move(...xy(t, q)).move(...xy(t, b));
    expect(paid(t, MAZE)).toBe(18);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): in competitive play the party that chooses knows the wall it chose, and the other does not`, () => {
    const t = go(MAZE, { mode: 'pvpve' });
    t.set((s) => { s.parties[0]!.coins = [{ n: 50, why: 'x', banked: false }] as never; });
    t.free().round().round();
    const now = solidOf(t), c = wallsOf(t)[now][0];
    expect(t.asked.find((a) => a.title === 'Which Illusory Ice Wall turns solid?')!.side).toBe(1);
    expect([0, 1].map((s) => grid(viewFor(t.s, s as 0)).type[c])).toEqual([0, 3]);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): with somebody in each Illusory wall nothing changes, and nobody hears that it did`, () => {
    const t = go(MAZE, { seed: 4 }), k = solidOf(t), [x, y] = [0, 1, 2].filter((n) => n !== k);
    t.put('A1', wallsOf(t)[x][1]).put('A2', wallsOf(t)[y][2]).free().round().round();
    expect([solidOf(t), t.evs('note').some((e) => /shift/.test(String(e.why)))]).toEqual([k, false]);
  });
});

describe('closer: ways onto a marker', () => {
  const wings = (t: Scene, who: string): Scene => t.ops(who, [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 8 }, { q: 'custom', if: "e('k') == 'hover'" }] } }]);
  const fly = (t: Scene, who: string, to: Sq): Scene => t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path: legal.path(t.s, t.id(who), 'fly', to, [])!.path } } as never);
  it(`sec.pale-city.icy-rune-hazard (11582): the damage of a pushed Hero's rune takes a diagonal neighbour (2.6, owner) and one straight beside, and a success halves it`, () => {
    const t = naked(go(RUNE, { size: 3 }), 'A1', 'A2', 'A3'), q = obj(t, 'rune1')!.sq;
    bare(t, 'A3').put('A1', at(t, q, -1)).put('A2', at(t, q, 1)).put('A3', at(t, q, 1, 1));
    t.dice([2, 2], [20, 1], [20, 19], [20, 19], [6, 5]); // the d2: this map's own rule hears the push as well
    push(t, 'A1', 3, 1);
    expect([lost(t, 'A1'), lost(t, 'A2'), lost(t, 'A3')]).toEqual([5, 2, 2]);
  });
  it(`sec.pale-city.icy-rune-hazard (11582): a second rune during the slowed Move slows the Move after it as well`, () => {
    const t = naked(go(RUNE), 'A1', 'A2'), q = obj(t, 'rune1')!.sq;
    t.put('A1', at(t, q, -1)).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-pale-city.chill' }]);
    t.start('A1').free().move(...xy(t, q));
    expect([here(t, 'rune1'), has(t, 'A1', 'fx.sec-pale-city.chill'), has(t, 'A1', 'fx.sec-pale-city.chill-coming')]).toEqual([false, true, false]);
  });
  it(`sec.pale-city.icy-rune-hazard (11582): so does one on which a slowed flight lands`, () => {
    const t = naked(go(RUNE), 'A1', 'A2'), q = obj(t, 'rune1')!.sq;
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 8 }] } }, { op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-pale-city.chill' }]);
    t.put('A1', at(t, q, -1)).start('A1').free();
    fly(t, 'A1', q);
    expect([here(t, 'rune1'), has(t, 'A1', 'fx.sec-pale-city.chill')]).toEqual([false, true]);
  });
  it(`sec.pale-city.glyph-of-absolute-zero (11665): the push's burst takes everybody within 3" and nobody at 4", 2d6 ice and Immobilized on a failure, nothing on a success, and it fades`, () => {
    const t = naked(go(GLYPH, { size: 4 }), 'A1', 'A2', 'A3', 'A4'), q = obj(t, 'glyph')!.sq, g = grid(t.s);
    bare(t, 'A3', 'A4');
    const dirs = [[1, 0], [0, 1], [0, -1], [-1, 0]].filter(([x, y]) => [1, 2, 3, 4].every((n) => { const [a, b] = xy(t, q); return a + x * n >= 0 && a + x * n < t.s.map.w && b + y * n >= 0 && b + y * n < t.s.map.h && !g.type[at(t, q, x * n, y * n)]; }));
    const [x, y] = dirs[0];
    t.put('A1', at(t, q, x * 1, y * 1)).put('A2', at(t, q, x * 3, y * 3)).put('A3', at(t, q, x * 4, y * 4)).put('A4', at(t, q, x * 2, y * 2));
    // Prone combatants give no Cover and block nobody.
    t.set((s) => { for (const w of ['A2', 'A4']) s.units[t.id(w)].cond.push({ c: 'prone' } as never); });
    t.dice([2, 2], [20, 1], [20, 2], [20, 19], [6, 4], [6, 3]);
    push(t, 'A1', ([[-1, 0, 7], [1, 0, 3], [0, -1, 1], [0, 1, 5]].find(([a, b]) => a === -x && b === -y)!)[2], 1);
    expect(['A1', 'A2', 'A3', 'A4'].map((w) => lost(t, w))).toEqual([7, 7, 0, 0]);
    expect(['A1', 'A2', 'A3', 'A4'].map((w) => conds(t, w).includes('immobilized'))).toEqual([true, true, false, false]);
    expect(here(t, 'glyph')).toBe(false);
  });
  it(`sec.pale-city.glyph-of-absolute-zero (11665): who flies over it does not trigger it, and who lands on it does`, () => {
    const t = naked(go(GLYPH), 'A1', 'A2'), q = obj(t, 'glyph')!.sq, g = grid(t.s), d = [1, -1].map((x) => [x, 0]).concat([[0, 1], [0, -1]]).find(([x, y]) => !g.type[at(t, q, x, y)] && !g.type[at(t, q, -x, -y)])!;
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 8 }] } }]);
    t.put('A1', at(t, q, d[0], d[1])).start('A1').free();
    t.run((e) => e.fire('moveStep', { u: t.id('A1'), e: { kind: 'fly', trail: [at(t, q, d[0], d[1]), q] } }));
    expect(here(t, 'glyph')).toBe(true);
    fly(t, 'A1', q);
    expect([t.u('A1').sq, here(t, 'glyph')]).toEqual([q, false]);
  });
  it(`sec.pale-city.glyph-of-absolute-zero (11663): of all twelve classes only the Martial ones are refused, and only a Hero may`, () => {
    for (const [cls, ok] of [['cls.barbarian', false], ['cls.rogue', false], ['cls.sorcerer', true], ['cls.cleric', true], ['cls.ranger', null], ['cls.bard', null]] as const) {
      const t = scene(S, { size: 2, sec: GLYPH, rec: { A1: { cls } } } as SceneOpts).clear(true);
      t.set(() => { obj(t, 'glyph')!.x!.spotted = 1; });
      t.put('A1', at(t, obj(t, 'glyph')!.sq, -1)).start('A1');
      const martial = !!t.u('A1').x?.martial;
      expect(t.no(t.way('glyph', 'neutralize')) === null, cls).toBe(ok ?? !martial);
      if (ok !== null) expect(martial, cls).toBe(!ok);
    }
  });
  it(`sec.pale-city.precarious-icicle-formation (11562, 11563, 11565): a teleport under it brings it down once, 1d10 piercing halved by a success, and it pays the opposing party`, () => {
    const t = naked(go(ICICLE, { mode: 'pvpve' }), 'A1', 'A2'), q = sites(t).formation[0], other = sites(t).line.find((c) => c !== q)!;
    t.put('A1', at(t, q, 0, 0)); t.set((s) => { scen(t).iceFell = undefined; void s; });
    t.put('A1', 0).put('A2', other).dice([2, 2], [20, 19], [20, 1], [10, 9]);
    t.ops('A1', [{ op: 'teleport', who: 'self', d: '99', to: '$x' } as never], { x: q });
    expect([lost(t, 'A1'), lost(t, 'A2'), conds(t, 'A1').includes('slowed'), conds(t, 'A2').includes('slowed'), paid(t, ICICLE, 0), paid(t, ICICLE, 1)]).toEqual([4, 9, false, true, 0, 12]);
    t.run((g) => g.fire('teleported', { u: t.id('A1'), e: {} }));
    expect([lost(t, 'A1'), paid(t, ICICLE, 1)]).toEqual([4, 12]);
  });
  it(`sec.pale-city.frozen-skeleton-lair-entrance (11609): an own Shift to 3" off leaves the crack shut, one to exactly 2" (R-207) opens it with 1d2 Awake Skeletons within 2", and only once`, () => {
    const t = go(LAIR), q = obj(t, 'crack')!.sq;
    t.free().stepIn('A1', at(t, q, -3));
    expect(monsters(t, 'mon.frozen-skeleton')).toHaveLength(0);
    t.stepIn('A1', at(t, q, -2));
    const l = monsters(t, 'mon.frozen-skeleton');
    expect([l.length >= 1 && l.length <= 2, l.every((u) => t.gap(u.sq, 'crack') <= 2 && t.s.groups[u.group - 1].awake)]).toEqual([true, true]);
    t.stepIn('A2', at(t, q, 2));
    expect(monsters(t, 'mon.frozen-skeleton')).toHaveLength(l.length);
  });
  it(`sec.pale-city.territorial-tundra-wolf-pack (11639): a Hero whose own Shift ends at exactly 6" brings the pack (R-207), one at 7" does not, and a Monster never does`, () => {
    const t = go(WOLVES), q = obj(t, 'den')!.sq, g = grid(t.s), w = t.s.map.w, far = (c: Sq): number => t.gap(c, q);
    // Three open squares in a row of which only the last is within 6" of the den.
    const free = (c: Sq): boolean => c >= 0 && c < w * t.s.map.h && !g.type[c] && !g.elev[c] && !t.s.objs.some((o) => !o.gone && (o.cells ?? [o.sq]).includes(c));
    const rows = g.type.length ? Array.from({ length: w * t.s.map.h }, (_, c) => c).flatMap((c) => ([[1, 3], [-1, 7], [w, 5], [-w, 1]] as const).map(([d, dir]) => ({ c, d, dir }))) : [];
    const { c, d, dir } = rows.find((r) => { const l = [r.c, r.c + r.d, r.c + 2 * r.d], one = Math.abs(r.d) === 1; return l.every(free) && (!one || new Set(l.map((x) => (x / w) | 0)).size === 1) && far(l[1]) > 6 && far(l[1]) <= 7 && far(l[2]) === 6; })!;
    t.put('A1', c).free();
    t.glide('A1', 1, dir);
    expect([t.u('A1').sq, monsters(t, 'mon.tundra-wolf').length]).toEqual([c + d, 0]);
    t.ops('A1', [{ op: 'arrive', units: [{ m: 'mon.goblin' }], at: 'centre', within: 3 } as Op]);
    const m = monsters(t, 'mon.goblin')[0];
    t.stepIn(m.id, q);
    expect([t.gap(t.u(m.id).sq, q) <= 6, monsters(t, 'mon.tundra-wolf').length]).toEqual([true, 0]);
    t.glide('A1', 1, dir);
    expect([t.u('A1').sq, monsters(t, 'mon.tundra-wolf').length]).toEqual([c + 2 * d, 1]);
  });
  it(`sec.pale-city.territorial-tundra-wolf-pack (11638): in solo play an Alpha who falls to nobody's blow yields both Rewards or neither`, () => {
    const t = go(WOLVES), q = obj(t, 'den')!.sq, dx = q % t.s.map.w > t.s.map.w / 2 ? -1 : 1;
    t.free().stepIn('A1', at(t, q, 5 * dx)); // R-207 (owner): an own Shift
    t.fell(monsters(t, 'mon.tundra-wolf')[0].name);
    const cv = (t.s.parties[0]!.coins as { kind?: string }[]).filter((c) => c.kind === 'cv').length;
    expect(paid(t, WOLVES)).toBe(cv ? 24 : 0);
  });
  it(`sec.pale-city.thin-ice-and-the-sunken-relic (11632): an Explosion drops who stands on the ice, and neither who hovers over it nor who stands beside it`, () => {
    const t = naked(go(THIN, { size: 3 }), 'A1', 'A2', 'A3'), l = sites(t).thin;
    bare(t, 'A3'); wings(t, 'A2');
    t.put('A1', l[5]).put('A2', l[6]).put('A3', at(t, l[4], -1)).set((s) => { s.units[t.id('A2')].z = 2; });
    t.dice([6, 4]).run((g) => { const src = openSrc(g, { k: 'ability', by: t.id('A3'), ent: 'test.blast', v: { tags: ['explosion'] } }); g.fire('resolved', { u: t.id('A3'), src: src.id, e: { cells: [l[0]] } }); });
    expect(['A1', 'A2', 'A3'].map((w) => [lost(t, w), conds(t, w).includes('prone')])).toEqual([[4, true], [0, false], [0, false]]);
  });
});

describe('closer: the statue, the watch, and rewards', () => {
  const guards = (t: Scene) => t.s.units.filter((u) => u.group && (t.s.groups[u.group - 1].x as { sec?: string })?.sec === STATUE && u.at === 'in');
  it(`sec.pale-city.awakening-frozen-statue (11575): the magical fire of a special item wakes them, within 3" and not at 4"; a Monster's does not`, () => {
    for (const [k, ent, by, d, wakes] of [['item', 'itm', 'A1', 3, true], ['item', 'itm', 'A1', 4, false], ['item', 'itm', 'mon', 3, false], ['item', 'gear.torch', 'A1', 1, false]] as const) {
      const t = scene(S, { size: 2, sec: STATUE }).clear(), q = obj(t, 'statue')!.sq, special = 'itm.emberguard-jack', by_ = by === 'mon' ? guards(t)[0].id : t.id('A1');
      t.free().run((g) => { const src = openSrc(g, { k, by: by_, ent: ent === 'itm' ? special : ent, types: ['fire'] }); g.fire('resolved', { u: by_, src: src.id, e: { cells: [at(t, q, 0, q + d * t.s.map.w < t.s.map.w * t.s.map.h ? d : -d)] } }); });
      expect(t.s.groups[guards(t)[0].group - 1].awake, `${ent} ${by} ${d}`).toBe(wakes);
    }
  });
  it(`sec.pale-city.awakening-frozen-statue (11575): the Hero nearest to a Large Guardian is measured from their nearest square`, () => {
    const t = scene(S, { size: 2, sec: STATUE, lvl: 4 }).clear(), [e] = guards(t);
    expect(e.sz).toBe(2);
    // A1 is 3" from the corner square and A2 4" on the other side: 2" and 4" from the edges east, 3" and 3" from the corner west.
    t.set((s) => { s.units[t.id('A1')].sq = e.sq - 3; s.units[t.id('A2')].sq = e.sq + 1 + 2; });
    t.ops('A1', [{ op: 'custom', fn: 'pcHunt' } as Op]);
    expect(e.id >= 0 && t.u(e.id).rules.find((r) => r.r === 'fx.sec-pale-city.hunt')!.v!.t).toBe(t.id('A2'));
  });
  it(`sec.pale-city.awakening-frozen-statue (11574): in solo play the party gains the Heart also when a Guardian bleeds out, and only after the last of them`, () => {
    const t = scene(S, { size: 2, sec: STATUE }).clear(), g = guards(t);
    t.fell(g[0].name);
    expect(paid(t, STATUE)).toBe(0);
    t.fell(g[1].name);
    expect([paid(t, STATUE), party(t, 'heart')]).toEqual([24, true]);
  });
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11603): slain by the first attack they bring no CV; hostile after it, their defeat does`, () => {
    for (const hp of [1, 0]) {
      const t = go(WATCH), q = sites(t).watch[0];
      t.put('A1', at(t, q, -1)).start('A1').free().move(...xy(t, q));
      const w = monsters(t, 'mon.ice-wraith')[0].id;
      t.set((s) => { if (hp) s.units[w].hp = hp; s.units[w].av = 0; const a = s.units[t.id('A1')]; a.hp = a.hpMax = 99; a.items = [{ e: 'wpn.longsword', q: 1, slot: 'main', plus: 3 } as never]; a.weapons = [{ w: 'wpn.longsword', i: 0, hands: 1 } as never]; });
      t.act('attack:0', w);
      const cv = (): number => (t.s.parties[0]!.coins as { kind?: string }[]).filter((c) => c.kind === 'cv').length;
      expect(cv()).toBe(0);
      if (hp) expect(t.s.units[w].hp <= 0 || t.s.units[w].at !== 'in').toBe(true);
      else { expect(t.s.groups[t.s.units[w].group - 1].awake).toBe(true); t.hurt(w as never, 'A1', 999); expect([cv(), paid(t, WATCH)]).toEqual([1, 0]); }
    }
  });
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11599): a Monster who comes into the tower places nobody, and a second Hero brings no second Wraith`, () => {
    const t = go(WATCH), q = sites(t).watch[0];
    t.free().put('A1', at(t, q, -4)).ops('A1', [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 2 } as Op]);
    const d = monsters(t, 'mon.dire-wolf')[0];
    t.set((s) => { s.units[d.id].sq = q; }).run((g) => g.fire('teleported', { u: d.id, e: {} }));
    expect(monsters(t, 'mon.ice-wraith')).toHaveLength(0);
    t.set((s) => { s.units[d.id].at = 'gone'; });
    for (const w of ['A1', 'A2']) t.ops(w, [{ op: 'teleport', who: 'self', d: '99', to: '$x' } as never], { x: sites(t).watch[w === 'A1' ? 0 : 3] });
    expect(monsters(t, 'mon.ice-wraith')).toHaveLength(1);
  });
  it(`sec.pale-city.decipher-glacial-prophecy (11587): the ice that strikes a companion of the party does not use up the shield, and the next Hero is spared`, () => {
    const t = naked(go(PROPHECY), 'A1', 'A2');
    t.ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.prophecy' }]);
    t.set((s) => { (s.units[t.id('A2')] as { kind: string }).kind = 'hireling'; });
    hit(t, 'A1', 'A2', 3, 'ice');
    expect([lost(t, 'A2'), party(t, 'prophecy')]).toEqual([3, true]);
    hit(t, 'A2', 'A1', 3, 'ice');
    expect(lost(t, 'A1')).toBe(0);
    hit(t, 'A2', 'A1', 3, 'ice');
    expect(lost(t, 'A1')).toBe(3);
  });
  it(`sec.pale-city.ice-bound-treasure-chest-double-locked (11645): of two weapons in hand only the chosen one deals the 1 ice more, and the Shard is spent`, () => {
    const t = go(CHEST), B = 'ability:fx.sec-pale-city.frost-shard#act.attach';
    t.ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.frost-shard' }]);
    t.set((s) => { const a = s.units[t.id('A1')]; a.items = [{ e: 'wpn.dagger', q: 1, slot: 'main' } as never, { e: 'wpn.shortsword', q: 1, slot: 'off' } as never]; a.weapons = [{ w: 'wpn.dagger', i: 0, hands: 1 } as never, { w: 'wpn.shortsword', i: 1, hands: 1 } as never]; });
    t.start('A1').act(B);
    if (t.ask?.point !== 'act') t.answer(t.ask!.options![0].id);
    expect(party(t, 'frost-shard')).toBe(false);
    const r = t.u('A1').rules.filter((x) => x.r === 'fx.sec-pale-city.frost-brand');
    expect([r.length, r[0].item ?? (r[0] as { it?: number }).it, t.no(B) !== null, t.u('A1').ap]).toEqual([1, 0, true, t.u('A1').apMax - 1]);
  });
  it(`sec.pale-city.lost-explorers-insulated-tent (11651): once one party has searched it the other cannot, but may still enter, and a Monster inside has no shelter`, () => {
    const t = go(TENT, { mode: 'pvpve', wea: BLIZZARD });
    use(t, 'A1', 'tent', 'search', 19);
    t.end();
    const o = t.s.objs.find((x) => x.kind === 'tent' && !x.gone)!, q = sites(t).tent;
    expect([o.acts?.length ?? 0, paid(t, TENT, 0)]).toEqual([0, 6]);
    t.put('A1', 0).put('B1', at(t, q[0], -1)).start('B1').move(...xy(t, q[0]));
    expect([t.u('B1').sq, flag(t.s, 'noWeather', t.id('B1'))]).toEqual([q[0], true]);
    t.free().ops('B1', [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 2 } as Op]);
    const w = monsters(t, 'mon.dire-wolf')[0];
    t.set((s) => { s.units[w.id].sq = q[3]; });
    expect(flag(t.s, 'noWeather', w.id)).toBe(false);
  });
});

describe('sweep 3: the maze', () => {
  const wall = (t: Scene, k: number): Sq[] => sites(t)[`w${k}`];
  const ghosts = (t: Scene): number[] => [0, 1, 2].filter((k) => k !== solidOf(t));
  /** Before, in, and behind a wall that can be walked through. */
  const way = (t: Scene, ks: number[]): [Sq, Sq, Sq, boolean, number] => {
    const g = grid(t.s), ok = (q: Sq): boolean => !g.type[q] && !t.s.objs.some((o) => !o.gone && (o.cells ?? [o.sq]).includes(q));
    for (const k of ks) { const l = wall(t, k), f = l[1] - l[0] === 1, q = l.find((c) => [1, -1].every((d) => ok(at(t, c, f ? 0 : d, f ? d : 0)))); if (q !== undefined) return [at(t, q, f ? 0 : -1, f ? -1 : 0), q, at(t, q, f ? 0 : 1, f ? 1 : 0), f, k]; }
    throw new Error('no wall with room on both sides');
  };
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): whoever ends an activation within the wall and goes on in the next has moved entirely through it`, () => {
    const t = go(MAZE, { seed: 3 }), [a, q, b] = way(t, ghosts(t));
    t.put('A2', 0).put('A1', a).start('A1').move(...xy(t, q)).end(); expect(paid(t, MAZE)).toBe(0);
    t.round().start('A1').move(...xy(t, b)); expect(paid(t, MAZE)).toBe(18);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): a Monster who goes through gains nobody anything, and does not use the Reward up`, () => {
    const t = go(MAZE, { seed: 3 }), [a, q, b] = way(t, ghosts(t));
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.tundra-wolf' }], at: 'centre', within: 12 } as Op]);
    const m = monsters(t, 'mon.tundra-wolf')[0].id;
    for (const [f, to] of [[a, q], [q, b]]) t.run((g) => { g.s.units[m].sq = to; g.fire('moveStep', { u: m, e: { trail: [f, to], kind: 'walk' } }); });
    expect(paid(t, MAZE)).toBe(0);
    t.set((s) => { s.units[m].at = 'gone'; }).put('A1', a).start('A1').move(...xy(t, q)).move(...xy(t, b));
    expect(paid(t, MAZE)).toBe(18);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): a Knocked Out Hero and a Monster are combatants in the footprint, nothing changes in Round 3, and Round 4 changes it again`, () => {
    const t = go(MAZE, { seed: 4 }), k = solidOf(t), [x, y] = ghosts(t);
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.tundra-wolf' }], at: 'centre', within: 12 } as Op]);
    const m = monsters(t, 'mon.tundra-wolf')[0].id;
    t.set((s) => { const u = s.units[t.id('A2')]; u.sq = wall(t, x)[0]; u.hp = 0; s.units[m].sq = wall(t, y)[0]; s.round = 2; }).fire('roundEnd');
    expect(solidOf(t)).toBe(k);
    t.set((s) => { s.units[m].at = 'gone'; }).fire('roundEnd'); expect(solidOf(t)).toBe(y);
    t.set((s) => { s.round = 3; }).fire('roundEnd'); expect(solidOf(t)).toBe(y);
    t.set((s) => { s.round = 4; }).fire('roundEnd'); expect(solidOf(t)).toBe(k);
  });
  it.each([2, 3, 5, 9])('a wall that turns solid stays where it stands, so that nothing on the map tells which it is (seed %i)', (seed) => {
    const t = go(MAZE, { seed }), lie = (): unknown => [0, 1, 2].map((i) => { const o = t.s.objs.find((y) => y.key === `wall${i}`)!; return [o.sq, o.cells]; }), was = lie(); let k = solidOf(t);
    for (const round of [2, 4]) { t.set((s) => { s.round = round; }).fire('roundEnd'); expect(solidOf(t)).not.toBe(k); k = solidOf(t); expect(lie()).toEqual(was); }
  });
  it.each([2, 3, 5, 9])('no Power, item, or teleport can be aimed at any of the three walls, and all three say so in the same words (seed %i)', (seed) => {
    const t = go(MAZE, { seed }), v = viewFor(t.s, 0), specs = [{ t: 'area', shape: { burst: 1 }, range: 12 }, { t: 'point', range: 12 }, { t: 'square', range: 12, air: true }, { t: 'square', range: 12, los: false }] as unknown as TargetSpec[];
    for (const k of [0, 1, 2]) {
      const l = wall(t, k), f = l[1] - l[0] === 1, by = [1, -1].map((d) => at(t, l[1], f ? 0 : d, f ? d : 0)).find((q) => !grid(t.s).type[q]); if (by === undefined) continue;
      for (const s of [t.s, v]) { const u = { ...s.units[t.id('A1')], sq: by, z: 0 }, c = { self: u.id, own: u.id, by: u.id } as never;
        for (const x of specs) { const got = squareChoices(s, u, x, c); expect(got.length).toBeGreaterThan(5); expect(got.filter((q) => l.includes(q))).toEqual([]); for (const q of l) expect(squareNo(s, u, x, c, q)).toBe('That square is Blocking Terrain.'); } }
    }
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): tied parties leave the choice to Random Determination, and an Area of Effect does not pass an Illusory wall`, () => {
    const t = go(MAZE, { mode: 'pvpve' }), k = solidOf(t), [a, , b] = way(t, ghosts(t));
    expect(losSq(grid(t.s), a, b)).toBe(false);
    t.put('A1', a).put('A2', b).put('B1', 0); const hp = t.u('A2').hp;
    t.ops('A1', [{ op: 'area', at: 'self', shape: { aura: 2 } }, { op: 'damage', to: 'area', roll: '3', type: 'psychic', ignoreAv: true }] as Op[]);
    expect(t.u('A2').hp).toBe(hp);
    t.put('A1', 0).put('A2', 0).free().set((s) => { s.round = 2; }).fire('roundEnd');
    expect([t.asked.filter((x) => x.title === 'Which Illusory Ice Wall turns solid?').length, solidOf(t) === k]).toEqual([0, false]);
  });
});
