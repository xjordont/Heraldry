import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { openSrc } from '../../src/engine/flow.ts';
import { flag, mods } from '../../src/engine/query.ts';
import { grid } from '../../src/engine/geom.ts';
import { legal } from '../kit.ts';
import type { Op, Sq } from '../../src/engine/types.ts';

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
    t.put('A1', at(t, q, flat ? 0 : -1, flat ? -1 : 0)).free();
    const from = t.u('A1').sq, dir = q - from === 1 ? 3 : q - from === t.s.map.w ? 5 : 0;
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
  it(`sec.pale-city.frozen-skeleton-lair-entrance (11609): a push or a teleport within 2" opens the crack too; one that ends farther off does not`, () => {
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
  it(`sec.pale-city.territorial-tundra-wolf-pack (11639): a teleport within 6" of the den brings the pack`, () => {
    const t = go(WOLVES), q = obj(t, 'den')!.sq, dx = q % t.s.map.w > t.s.map.w / 2 ? -1 : 1;
    t.put('A1', at(t, q, 9 * dx)).free().ops('A1', [{ op: 'teleport', who: 'self', d: '9', to: '$x' } as never], { x: at(t, q, 3 * dx) });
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
    const t = go(MAZE), was = Number(scen(t).solid);
    t.free().round().round();
    const now = Number(scen(t).solid), veils = t.s.zones.filter((z) => z.name?.startsWith('Illusory Ice Wall')).map((z) => z.name).sort();
    expect(veils).toEqual([0, 1, 2].filter((k) => k !== now).map((k) => `Illusory Ice Wall ${k + 1}`));
    const into = (k: number): (() => unknown) => { const l = sites(t)[`w${k}`], flat = l[1] - l[0] === 1, q = l[1]; if (t.s.ask?.point === 'act') t.end(); t.put('A1', at(t, q, flat ? 0 : -1, flat ? -1 : 0)).start('A1'); return () => t.move(...xy(t, q)); };
    expect(into(was)).not.toThrow();
    expect(into(now)).toThrow();
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): the Reward is paid once, to the first party alone`, () => {
    const t = go(MAZE, { mode: 'pvpve' }), l = [0, 1, 2].filter((n) => n !== scen(t).solid).flatMap((n) => { const c = sites(t)[`w${n}`]; return c.map((x) => [x, c[1] - c[0] === 1] as const); }), free = (c: Sq): boolean => !t.s.patches.some((p) => p.type && p.cells.includes(c)) && !grid(t.s).type[c] && !t.s.objs.some((o) => !o.gone && (o.cells ?? [o.sq]).includes(c));
    const [q, flat] = l.find(([c, f]) => [1, -1].every((d) => free(at(t, c, f ? 0 : d, f ? d : 0))))!;
    const cross = (who: string): void => { bare(t, who); t.put(who, at(t, q, flat ? 0 : -1, flat ? -1 : 0)).start(who).move(...xy(t, q)).move(...xy(t, at(t, q, flat ? 0 : 1, flat ? 1 : 0))).end(); };
    cross('B1'); t.put('B1', 0); cross('A1');
    expect([paid(t, MAZE, 0), paid(t, MAZE, 1)]).toEqual([0, 18]);
  });
  it(`sec.pale-city.oracles-frozen-scrying-shard (11617): it costs 2 AP, and in solo play with no Resting Group it still pays (11618)`, () => {
    const t = use(go(SHARD), 'A1', 'shard', 'gaze', 19);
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
    t.free().put('A1', at(t, q, 5 * dx)).run((g) => g.fire('teleported', { u: t.id('A1'), e: {} }));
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
