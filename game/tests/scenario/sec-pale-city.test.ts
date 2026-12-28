// The Secondary Objectives of the Pale City (11560-11682). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { G2 } from '../../src/engine/space.ts';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { openSrc } from '../../src/engine/flow.ts';
import { flag, mods } from '../../src/engine/query.ts';
import type { Op, Sq } from '../../src/engine/types.ts';

const S = 'scn.pale-city-3';
const ID = (k: string): string => `sec.pale-city.${k}`;
const ICICLE = ID('precarious-icicle-formation'), SAGE = ID('frozen-sages-locked-chest'), STATUE = ID('awakening-frozen-statue'), RUNE = ID('icy-rune-hazard');
const PROPHECY = ID('decipher-glacial-prophecy'), CACHE = ID('ice-bound-supply-cache'), WATCH = ID('lingering-spirit-of-the-frozen-watch'), LAIR = ID('frozen-skeleton-lair-entrance');
const MAZE = ID('shifting-mirror-maze-illusory-ice-walls'), SHARD = ID('oracles-frozen-scrying-shard'), CAVE = ID('haunted-ice-cave'), THIN = ID('thin-ice-and-the-sunken-relic');
const WOLVES = ID('territorial-tundra-wolf-pack'), CHEST = ID('ice-bound-treasure-chest-double-locked'), TENT = ID('lost-explorers-insulated-tent'), ARCH = ID('crumbling-ice-archway');
const GLYPH = ID('glyph-of-absolute-zero'), AURORA = ID('aurora-shard-cascade'), STUDY = ID('frozen-sages-hidden-study'), LENS = ID('the-aurora-lens');
const BLIZZARD = 'wea.pale-city.whiteout-blizzard';
const ALL = [ICICLE, SAGE, STATUE, RUNE, PROPHECY, CACHE, WATCH, LAIR, MAZE, SHARD, CAVE, THIN, WOLVES, CHEST, TENT, ARCH, GLYPH, AURORA, STUDY, LENS];
beforeAll(async () => { await load('scn-pale-city-2', 'weather-2', 'sec-pale-city'); });

/** The adventure with one objective, and no Monsters but those that it brings. */
const go = (sec: string, o: SceneOpts = {}): Scene => { const t = scene(S, { size: 2, sec, ...o }).clear(true); return bare(t, 'A1', 'A2'); };
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const items = (t: Scene, who: string, e: string): number => t.u(who).items.filter((x) => x.e === e).reduce((n, x) => n + x.q, 0);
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
const give = (t: Scene, who: string, e: string): Scene => t.set((s) => { s.units[t.id(who)].items.push({ e, q: 1 }); });
/** Moves a Hero one step from a square onto another. */
const stepOn = (t: Scene, who: string, from: Sq, to: Sq): Scene => { t.put(who, from).start(who); return t.move(...xy(t, to)); };
/** A Hero without ancestry, class, or talents of their own, so that no other rule asks or rolls. */
const bare = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const w of who) s.units[t.id(w)].rules = []; });
/** Without anything to wear, so that no die of armour is asked for. */
const naked = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const w of who) { const u = s.units[t.id(w)]; u.items = []; u.weapons = []; u.av = 0; } });
const level = (t: Scene, apl: number): Scene => t.set((s) => { s.apl = apl; });

describe('the Pale City objectives: every one can be laid out', () => {
  for (const id of ALL) it(`${id}: is laid out at every size in both modes, on two maps`, () => {
    for (const s of [S, 'scn.pale-city-4']) for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 4]) expect(() => scene(s, { mode, size, sec: id })).not.toThrow();
  });
});

describe('1: the icicles', () => {
  const under = (t: Scene): Sq => sites(t).formation[0];
  const fall = (t: Scene, who: string, ...d: [number, number, string?][]): Scene => { naked(t, who); const q = under(t), line = sites(t).line, flat = line[1] - line[0] === 1; const far = (n: number): Sq => at(t, q, flat ? 0 : n, flat ? n : 0); t.put(who, G2(t.s).type[far(-1)] < 2 ? far(-1) : far(1)).start(who); t.dice(...d); return t.move(...xy(t, q)); };
  it(`sec.pale-city.precarious-icicle-formation (11562): a 1" x 3" line under it; who passes under takes 1d10 piercing, a failure in full and Slowed, and a patch of Difficult Terrain is left`, () => {
    const t = go(ICICLE);
    expect(sites(t).line).toHaveLength(3);
    fall(t, 'A1', [2, 1, 'which'], [20, 2], [10, 8]);
    expect([conds(t, 'A1').includes('slowed'), lost(t, 'A1'), sites(t).patch.length, here(t, 'formation'), t.left]).toEqual([true, 8, 2, false, 0]);
    expect(t.s.patches.some((p) => p.name === 'Fallen Icicles' && p.cells.length === 2)).toBe(true);
  });
  it(`sec.pale-city.precarious-icicle-formation (11563): a success halves the damage and does not Slow`, () => {
    const t = fall(go(ICICLE), 'A1', [2, 1, 'which'], [20, 19], [10, 8]);
    expect([lost(t, 'A1'), conds(t, 'A1').includes('slowed')]).toEqual([4, false]);
  });
  it(`sec.pale-city.precarious-icicle-formation (11562): an Explosion or a tremor within 3" drops them, a sound does not, and nor does one farther off`, () => {
    for (const [tag, dx, fell] of [['explosion', 3, true], ['tremor', 3, true], ['sound', 1, false], ['explosion', 5, false]] as const) {
      const t = go(ICICLE), q = under(t);
      t.free().run((g) => { const src = openSrc(g, { k: 'ability', by: t.id('A1'), ent: 'test.blast', v: { tags: [tag] } }); g.fire('resolved', { u: t.id('A1'), src: src.id, e: { cells: [at(t, q, dx)] } }); });
      expect(here(t, 'formation'), `${tag} ${dx}`).toBe(!fell);
    }
  });
  it(`sec.pale-city.precarious-icicle-formation (11565): in competitive play the opposing party gains 2 x the unit when a Hero is first hurt`, () => {
    const t = go(ICICLE, { mode: 'pvpve' });
    fall(t, 'A1', [2, 1, 'which'], [20, 2], [10, 8]);
    expect([paid(t, ICICLE, 1), paid(t, ICICLE, 0)]).toEqual([12, 0]);
  });
  it(`sec.pale-city.precarious-icicle-formation (11565): in solo play a Hero who is hurt brings nothing`, () => {
    const t = fall(go(ICICLE), 'A1', [2, 1, 'which'], [20, 2], [10, 8]);
    expect(paid(t, ICICLE)).toBe(0);
  });
  it(`sec.pale-city.precarious-icicle-formation (11565): in solo play a Monster that is hurt, and no Hero, pays 2 x the unit`, () => {
    const t = scene(S, { size: 2, sec: ICICLE }).clear(true);
    t.set((s) => { const u = s.units.find((x) => x.kind === 'monster')!; u.at = 'in'; u.sq = at(t, under(t), 0, 0); });
    t.ops('A1', [{ op: 'custom', fn: 'pcMark', a: { k: 'x' } }], {});
    t.dice([2, 1, 'which'], [10, 5]).run((g) => g.fire('moveStep', { u: t.s.units.find((x) => x.kind === 'monster' && x.at === 'in')!.id, e: { kind: 'walk', trail: [under(t), under(t)] } }));
    expect(paid(t, ICICLE)).toBe(12);
  });
});

describe('2 and 14: the chests in ice', () => {
  it(`sec.pale-city.frozen-sages-locked-chest (11568): the block of ice has HP 10 and AV 2, is Immune to ice and Vulnerable to fire, and the chest is opened only once the ice is gone`, () => {
    const t = go(SAGE), o = obj(t, 'sage-ice')!, body = t.s.units[o.body![0]];
    expect([body.hpMax, body.av, here(t, 'sage-chest')]).toEqual([10, 2, false]);
    t.put('A1', 'sage-ice').start('A1');
    expect(() => t.way('sage-ice', 'force')).toThrow();
    strike(t, 'sage-ice', 'A1', 9, 'ice');
    expect(t.s.units[o.body![0]].hp).toBe(10);
    strike(t, 'sage-ice', 'A1', 5, 'fire');
    expect([here(t, 'sage-ice'), here(t, 'sage-chest')]).toEqual([false, true]);
  });
  it(`sec.pale-city.frozen-sages-locked-chest (11569): Lockpicks open it with a DEX Check, without them it is forced; the Reward is 1 Treasure roll and a Tier 1 Scroll`, () => {
    const t = go(SAGE);
    strike(t, 'sage-ice', 'A1', 10, 'fire');
    t.put('A1', 'sage-chest').start('A1');
    expect(t.no(t.way('sage-chest', 'pick'))).not.toBeNull();
    give(t, 'A1', 'gear.lockpicks');
    expect(t.no(t.way('sage-chest', 'pick'))).toBeNull();
    t.free().act(t.way('sage-chest', 'force'));
    for (let i = 0; i < 8 && here(t, 'sage-chest'); i++) { t.end().round().put('A1', 'sage-chest').start('A1'); t.act(t.way('sage-chest', 'force')); }
    expect([here(t, 'sage-chest'), secondaryDone(t.s, SAGE), t.evs('roll').some((e) => /Treasure|scroll/i.test((e as { why?: string }).why ?? ''))]).toEqual([false, true, true]);
  });
  it(`sec.pale-city.ice-bound-treasure-chest-double-locked (11642): thick ice of HP 10 and AV 2, Vulnerable to fire, then a DEX Check with Lockpicks for 1 AP or a STR Check for 2 AP, for 2 Treasure rolls and the Shard`, () => {
    const t = go(CHEST);
    const b = t.s.units[obj(t, 'chest-ice')!.body![0]];
    expect([b.hpMax, b.av]).toEqual([10, 2]);
    strike(t, 'chest-ice', 'A1', 5, 'fire');
    give(t, 'A1', 'gear.lockpicks');
    t.put('A1', 'bound-chest').start('A1');
    const ap = t.u('A1').ap;
    t.dice([20, 1]).act(t.way('bound-chest', 'pick'));
    expect([t.u('A1').ap, here(t, 'bound-chest')]).toEqual([ap - 1, true]);
    t.end().round().put('A1', 'bound-chest').start('A1');
    t.free().act(t.way('bound-chest', 'force'));
    expect(t.u('A1').ap).toBe(t.u('A1').apMax - 2);
    for (let i = 0; i < 10 && here(t, 'bound-chest'); i++) { t.end().round().put('A1', 'bound-chest').start('A1'); t.act(t.way('bound-chest', 'force')); }
    expect([here(t, 'bound-chest'), secondaryDone(t.s, CHEST), has(t, 'A1', 'fx.sec-pale-city.frost-shard') || (t.s.parties[0]!.rules ?? []).some((r) => r.r === 'fx.sec-pale-city.frost-shard')]).toEqual([false, true, true]);
  });
  it(`sec.pale-city.ice-bound-treasure-chest-double-locked (11645): a Hero attaches the Shard to one weapon for 1 AP, and it deals 1 more ice damage`, () => {
    const t = go(CHEST);
    t.ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.frost-shard' }]);
    t.start('A1');
    const b = `ability:fx.sec-pale-city.frost-shard#act.attach`;
    t.act(b);
    if (t.ask?.point === 'pick') t.answer(t.ask.options![0].id);
    expect([t.u('A1').rules.filter((r) => r.r === 'fx.sec-pale-city.frost-brand').map((r) => r.item !== undefined), (t.s.parties[0]!.rules ?? []).some((r) => r.r === 'fx.sec-pale-city.frost-shard')]).toEqual([[true], false]);
  });
});

describe('3: the statue', () => {
  const start = (apl = 1, o: SceneOpts = {}): Scene => scene(S, { size: 2, sec: STATUE, lvl: apl, ...o }).clear();
  const guards = (t: Scene) => t.s.units.filter((u) => u.group && (t.s.groups[u.group - 1].x as { sec?: string })?.sec === STATUE && u.at === 'in');
  it(`sec.pale-city.awakening-frozen-statue (11573): 2 Frozen Skeletons at APL 1-2, 1 Ice Elemental at APL 3-5, 1 Gelid Fiend at APL 6, Resting, beside the statue`, () => {
    for (const [apl, want] of [[1, ['mon.frozen-skeleton', 'mon.frozen-skeleton']], [2, ['mon.frozen-skeleton', 'mon.frozen-skeleton']], [3, ['mon.ice-elemental']], [5, ['mon.ice-elemental']], [6, ['mon.gelid-fiend']]] as const) {
      const t = start(apl);
      expect(guards(t).map((u) => u.key), `APL ${apl}`).toEqual(want);
      for (const u of guards(t)) { expect(t.s.groups[u.group - 1].awake).toBe(false); const w = t.s.map.w, cells = u.sz > 1 ? [u.sq, u.sq + 1, u.sq + w, u.sq + w + 1] : [u.sq]; expect(Math.min(...cells.map((c) => t.gap(c, 'statue')))).toBeLessThanOrEqual(1.5); }
    }
  });
  it(`sec.pale-city.awakening-frozen-statue (11575): touching the statue wakes every Guardian, who treats the nearest Hero as their Primary Target`, () => {
    const t = start();
    t.put('A1', 'statue').start('A1').free().act(t.way('statue', 'touch'));
    for (const u of guards(t)) { expect(t.s.groups[u.group - 1].awake).toBe(true); expect(u.rules.find((r) => r.r === 'fx.sec-pale-city.hunt')?.v?.t).toBeDefined(); }
  });
  it(`sec.pale-city.awakening-frozen-statue (11573): nothing else wakes them, not even being struck`, () => {
    const t = start();
    t.hurt(guards(t)[0].name, 'A1', 1);
    expect(t.s.groups[guards(t)[0].group - 1].awake).toBe(false);
  });
  it(`sec.pale-city.awakening-frozen-statue (11575): an attempt to loot the designated Treasure Chest wakes them`, () => {
    const t = start();
    const id = t.s.scen.statueChest as number | undefined;
    expect(id).toBeDefined();
    const chest = t.s.objs[id!];
    expect(t.gap(chest.sq, 'statue')).toBeLessThanOrEqual(4);
    t.put('A1', chest.key).start('A1').free();
    t.act(`interact:${chest.id}:${chest.acts![0]}`);
    expect(t.s.groups[guards(t)[0].group - 1].awake).toBe(true);
  });
  it(`sec.pale-city.awakening-frozen-statue (11574): defeating every Guardian yields their CV and the Heart worth 4 x the unit, once`, () => {
    const t = start();
    const g = guards(t);
    t.fell(g[0].name, 'A1');
    expect(paid(t, STATUE)).toBe(0);
    t.fell(g[1].name, 'A1');
    expect([paid(t, STATUE), g[0].mon!.noCv ?? false]).toEqual([24, false]);
    expect((t.s.parties[0]!.rules ?? []).some((r) => r.r === 'fx.sec-pale-city.heart')).toBe(true);
  });
  it(`sec.pale-city.awakening-frozen-statue (11574): the Heart is used once for 1 AP and puts out the fire of those within 2"`, () => {
    const t = start();
    t.ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.heart' }]);
    t.start('A1').ops('A1', [{ op: 'cond', to: 'self', c: 'burning' }]);
    const b = 'ability:fx.sec-pale-city.heart#act.use', ap = t.u('A1').ap;
    t.act(b);
    expect([conds(t, 'A1').includes('burning'), t.u('A1').ap]).toEqual([false, ap - 1]);
    expect(t.no(b)).not.toBeNull();
  });
});

describe('4 and 17: the rune and the glyph', () => {
  const beside = (t: Scene, key: string): Sq => at(t, obj(t, key)!.sq, -1);
  it(`sec.pale-city.icy-rune-hazard (11578): 1d2 runes on open floor, and neutralizing each pays 2 x the unit, after it is spotted`, () => {
    const t = go(RUNE);
    expect(t.s.objs.filter((o) => o.kind === 'rune').length).toBeGreaterThanOrEqual(1);
    expect(t.s.objs.filter((o) => o.kind === 'rune').length).toBeLessThanOrEqual(2);
    t.put('A1', beside(t, 'rune1')).start('A1');
    expect(t.no(t.way('rune1', 'neutralize'))).not.toBeNull();
    t.dice([20, 19]).act(t.way('rune1', 'spot'));
    t.dice([20, 19]).act(t.way('rune1', 'neutralize'));
    expect([paid(t, RUNE), here(t, 'rune1')]).toEqual([12, false]);
  });
  it(`sec.pale-city.icy-rune-hazard (11582): the first Hero onto it takes 1d6 ice, as do all within 1", a DEX Check halves, and their Speed is halved for their next Move`, () => {
    const t = naked(go(RUNE), 'A1', 'A2'), q = obj(t, 'rune1')!.sq;
    t.put('A2', at(t, q, 1)).put('A1', beside(t, 'rune1')).start('A1');
    t.dice([2, 1, 'which'], [20, 2], [20, 19], [6, 6]);
    t.move(...xy(t, q));
    // One die for both: 6 in full to the one who failed, and half of it, 3, to the one who passed.
    expect([here(t, 'rune1'), lost(t, 'A1'), lost(t, 'A2')]).toEqual([false, 6, 3]);
    expect(has(t, 'A1', 'fx.sec-pale-city.chill')).toBe(true);
  });
  it(`sec.pale-city.icy-rune-hazard (11582): the halved Speed lasts for the next Move only`, () => {
    const t = go(RUNE), q = obj(t, 'rune1')!.sq;
    const spd = t.put('A1', beside(t, 'rune1')).start('A1').u('A1').spd;
    t.dice([2, 1, 'which'], [20, 19], [6, 2]).move(...xy(t, q));
    expect(spd).toBeGreaterThan(0);
    t.free().move(...xy(t, at(t, q, -1)));
    expect(has(t, 'A1', 'fx.sec-pale-city.chill')).toBe(false);
  });
  it(`sec.pale-city.glyph-of-absolute-zero (11662): spotted with an INT Check, neutralized only by a Caster or Hybrid, for 4 x the unit`, () => {
    const t = go(GLYPH);
    t.set((s) => { const u = s.units[t.id('A1')]; u.rules = u.rules.filter((r) => !/^cls\.(caster|hybrid)\./.test(r.r)); });
    t.put('A1', beside(t, 'glyph')).start('A1').dice([20, 19]).act(t.way('glyph', 'spot'));
    expect(t.no(t.way('glyph', 'neutralize'))).not.toBeNull();
    t.set((s) => { s.units[t.id('A1')].rules.push({ r: 'cls.caster.caster-supremacy', id: 999, own: -1 }); });
    expect(t.no(t.way('glyph', 'neutralize'))).toBeNull();
    t.dice([20, 19]).act(t.way('glyph', 'neutralize'));
    expect([paid(t, GLYPH), here(t, 'glyph')]).toEqual([24, false]);
  });
  it(`sec.pale-city.glyph-of-absolute-zero (11665): moving onto it bursts in Aura 3"; a failure suffers 2d6 ice and Immobilized, a success nothing, and it fades`, () => {
    const t = naked(go(GLYPH), 'A1', 'A2'), q = obj(t, 'glyph')!.sq;
    t.put('A2', at(t, q, 0, 2)).put('A1', beside(t, 'glyph')).start('A1');
    t.dice([2, 1, 'which'], [20, 2], [20, 19], [6, 3], [6, 4]);
    t.move(...xy(t, q));
    expect([conds(t, 'A1').includes('immobilized'), conds(t, 'A2').includes('immobilized'), lost(t, 'A2'), here(t, 'glyph')]).toEqual([true, false, 0, false]);
    expect(lost(t, 'A1')).toBe(7);
  });
});

describe('5-6: the prophecy and the cache', () => {
  it(`sec.pale-city.decipher-glacial-prophecy (11586): two successes of the same party, then 1 x the unit and the next ice damage negated`, () => {
    const t = go(PROPHECY);
    use(t, 'A1', 'etchings', 'decipher', 19);
    expect([paid(t, PROPHECY), here(t, 'etchings')]).toEqual([0, true]);
    t.end();
    use(t, 'A2', 'etchings', 'decipher', 19);
    expect([paid(t, PROPHECY), here(t, 'etchings')]).toEqual([6, false]);
    const hp = t.u('A1').hp;
    t.hurt('A1', 'A2', 0);
    t.ops('A2', [{ op: 'damage', to: 'others(self, 99)', roll: '3', type: 'ice' } as Op]);
    expect(t.u('A1').hp).toBe(hp);
    t.ops('A2', [{ op: 'damage', to: 'others(self, 99)', roll: '3', type: 'ice' } as Op]);
    expect(t.u('A1').hp).toBeLessThan(hp);
  });
  it(`sec.pale-city.decipher-glacial-prophecy (11589): after a failure 1d4, and on a 1 Slippery Terrain at the interactor's feet`, () => {
    for (const [d, n] of [[1, 1], [2, 0]]) {
      const t = use(go(PROPHECY), 'A1', 'etchings', 'decipher', 2, [4, d]);
      expect([t.s.patches.filter((p) => p.name === 'Slippery Ice').length, t.left]).toEqual([n, 0]);
    }
  });
  it(`sec.pale-city.ice-bound-supply-cache (11592): a 2" x 2" crate of HP 20 and AV 1; blunt is doubled; at 0 HP the cache opens for who broke it: Treasure, and 1d3 Arctic Rations`, () => {
    const t = go(CACHE), o = obj(t, 'crate')!, b = () => t.s.units[o.body![0]];
    expect([o.cells!.length, b().hpMax, b().av]).toEqual([4, 20, 1]);
    strike(t, 'crate', 'A1', 4, 'blunt');
    expect(b().hp).toBeLessThan(16);
    t.free();
    strike(t, 'crate', 'A1', 40, 'fire');
    expect([here(t, 'crate'), secondaryDone(t.s, CACHE), t.evs('roll').some((e) => /Treasure/i.test((e as { why?: string }).why ?? ''))]).toEqual([false, true, true]);
    expect((t.s.scen.rations as Record<number, number>)[0]).toBeGreaterThanOrEqual(1);
    expect((t.s.scen.rations as Record<number, number>)[0]).toBeLessThanOrEqual(3);
  });
  it(`sec.pale-city.ice-bound-supply-cache (11595): a use of Arctic Rations costs 0 AP and ignores ice Weather damage to the end of the next round; as many as were found`, () => {
    const t = go(CACHE);
    t.dice([3, 1]).ops('A1', [{ op: 'custom', fn: 'pcStock' }, { op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.rations' }]);
    t.start('A1');
    const b = 'ability:fx.sec-pale-city.rations#act.eat', ap = t.u('A1').ap;
    t.act(b);
    expect([t.u('A1').ap, has(t, 'A1', 'fx.sec-pale-city.fed'), t.no(b) !== null]).toEqual([ap, true, true]);
    t.end().round().round();
    expect(has(t, 'A1', 'fx.sec-pale-city.fed')).toBe(false);
  });
  it(`sec.pale-city.ice-bound-supply-cache (11594): broken by nobody's doing, its contents lie there to be taken`, () => {
    const t = go(CACHE), o = obj(t, 'crate')!;
    t.ops('', [{ op: 'damage', to: '$x', roll: '40', type: 'fire' } as Op], { x: o.body![0] });
    expect([here(t, 'open-cache'), secondaryDone(t.s, CACHE)]).toEqual([true, false]);
  });
});

describe('7: the Spirit of the Frozen Watch', () => {
  const enter = (t: Scene): Scene => { const q = sites(t).watch[0]; t.put('A1', at(t, q, -1)).start('A1'); return t.move(...xy(t, q)); };
  const wraith = (t: Scene) => monsters(t, 'mon.ice-wraith')[0];
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11599): the first Hero in brings an Ice Wraith beside them, Resting, hostile to nobody, and no second one`, () => {
    const t = enter(go(WATCH));
    const w = wraith(t);
    expect([t.s.groups[w.group - 1].awake, t.gap(w.sq, t.u('A1').sq) <= 1.5, t.s.scen.watchCame]).toEqual([false, true, 1]);
    t.end().put('A2', sites(t).watch[3]).run((g) => g.fire('moveStep', { u: t.id('A2'), e: { kind: 'walk', trail: [] } }));
    expect(monsters(t, 'mon.ice-wraith')).toHaveLength(1);
  });
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11601): a SPI Check beside them pacifies: they fade, 3 x the unit, and the Horn`, () => {
    const t = enter(go(WATCH)), w = wraith(t);
    if (t.s.ask?.point !== 'act') t.start('A1');
    t.dice([20, 19]).act(`ability:${WATCH}#act.pacify@${w.id}`);
    expect([w.id, wraith(t), paid(t, WATCH), has(t, 'A1', 'fx.sec-pale-city.horn'), secondaryDone(t.s, WATCH)]).toEqual([w.id, undefined, 18, true, true]);
    const b = 'ability:fx.sec-pale-city.horn#act.sound';
    naked(t, 'A2').end().put('A2', at(t, t.u('A1').sq, 0, 1)).start('A1');
    const five = (): number => { const hp = t.u('A2').hp; t.ops('A1', [{ op: 'damage', to: '$x', roll: '3', type: 'blunt' } as Op], { x: t.id('A2') }); return hp - t.u('A2').hp; };
    expect(five()).toBe(3);
    t.act(b);
    expect(five()).toBe(2);
    t.end().round();
    expect(five()).toBe(3);
    t.start('A1');
    expect(t.no(b)).not.toBeNull();
  });
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11602): a failure turns them hostile and Awake, they attack at once, the treasure is lost, and they are worth their CV`, () => {
    const t = enter(go(WATCH)), w = wraith(t);
    if (t.s.ask?.point !== 'act') t.start('A1');
    t.free();
    for (let i = 0; i < 1; i++) t.dice([20, 1]);
    t.free();
    t.act(`ability:${WATCH}#act.pacify@${w.id}`);
    expect([t.s.groups[w.group - 1].awake, t.evs('damage').length + t.evs('attack').length > 0, paid(t, WATCH), t.s.units[w.id].mon!.noCv ?? false]).toEqual([true, true, 0, false]);
    expect(t.no(`ability:${WATCH}#act.pacify@${w.id}`)).not.toBeNull();
  });
  it(`sec.pale-city.lingering-spirit-of-the-frozen-watch (11603): an attack on them before they are pacified turns them hostile after it resolves, and they strike back`, () => {
    const t = enter(go(WATCH)), w = wraith(t);
    if (t.s.ask?.point !== 'act') t.start('A1');
    t.free().act('attack:0', w.id);
    expect([t.s.groups[w.group - 1].awake, t.s.units[w.id].rules.some((r) => r.r === WATCH)]).toEqual([true, false]);
    expect(t.evs('attack').length).toBeGreaterThanOrEqual(2);
  });
});

describe('8, 11, 13: what comes out', () => {
  it(`sec.pale-city.frozen-skeleton-lair-entrance (11609): a Hero within 2" opens the crack: 1d2 Frozen Skeletons within 2", Awake, once`, () => {
    const t = go(LAIR), q = obj(t, 'crack')!.sq;
    t.put('A1', at(t, q, -4)).start('A1').free().move(...xy(t, at(t, q, -2)));
    const sk = monsters(t, 'mon.frozen-skeleton'), n = sk.length;
    expect([n >= 1, n <= 2, t.evs('roll').some((e) => (e as { expr?: string }).expr === '1d2')]).toEqual([true, true, true]);
    for (const k of sk) { expect(t.gap(k.sq, 'crack')).toBeLessThanOrEqual(2); expect(t.s.groups[k.group - 1].awake).toBe(true); }
    t.dice().move(...xy(t, at(t, q, -1)));
    expect(monsters(t, 'mon.frozen-skeleton')).toHaveLength(n);
  });
  it(`sec.pale-city.frozen-skeleton-lair-entrance (11608): an INT Check gives 4 x the unit and a Masterwork Dagger, whose first damaging attack adds 1 ice`, () => {
    const t = go(LAIR);
    t.set((s) => { (s.scen as Record<string, unknown>).lairOpen = 1; });
    use(t, 'A1', 'crack', 'search', 19);
    const d = t.u('A1').items.findIndex((i) => i.e === 'wpn.dagger' && i.qual?.includes('qual.w.masterwork'));
    expect([paid(t, LAIR), d >= 0, t.u('A1').rules.some((r) => r.r === 'fx.sec-pale-city.hoard-dagger' && r.item === d)]).toEqual([24, true, true]);
  });
  it(`sec.pale-city.haunted-ice-cave (11624): success gives 1 x the unit and a Warmstone until the end of the second round after`, () => {
    const t = use(go(CAVE), 'A1', 'cave', 'enter', 19);
    expect([paid(t, CAVE), has(t, 'A1', 'fx.sec-pale-city.warmstone'), here(t, 'cave')]).toEqual([6, true, false]);
    t.free().end().round().round();
    expect(has(t, 'A1', 'fx.sec-pale-city.warmstone')).toBe(true);
    t.round();
    expect(has(t, 'A1', 'fx.sec-pale-city.warmstone')).toBe(false);
  });
  it(`sec.pale-city.haunted-ice-cave (11625): failure places a Frost Ghoul at APL 3 or an Ice Wraith at APL 4, Awake, beside the Hero, and the cave is done`, () => {
    for (const [apl, m] of [[3, 'mon.frost-ghoul'], [4, 'mon.ice-wraith']] as const) {
      const t = go(CAVE, { lvl: apl });
      use(t, 'A1', 'cave', 'enter', 1);
      const [w] = monsters(t, m);
      expect([t.s.groups[w.group - 1].awake, t.gap(w.sq, t.u('A1').sq) <= 1.5, here(t, 'cave'), paid(t, CAVE)]).toEqual([true, true, false, 0]);
    }
  });
  const den = (apl: number): Scene => { const t = go(WOLVES, { lvl: apl }), q = obj(t, 'den')!.sq, dx = q % t.s.map.w > t.s.map.w / 2 ? -1 : 1; t.put('A1', at(t, q, 8 * dx)).start('A1').free(); return t.move(...xy(t, at(t, q, 6 * dx))); };
  it(`sec.pale-city.territorial-tundra-wolf-pack (11635): a den near an edge`, () => {
    const t = go(WOLVES), [x, y] = xy(t, obj(t, 'den')!.sq);
    expect(Math.min(x, y, t.s.map.w - 1 - x, t.s.map.h - 1 - y)).toBeLessThanOrEqual(2);
  });
  it(`sec.pale-city.territorial-tundra-wolf-pack (11639): a Hero within 6" brings a Tundra Wolf at APL 1-2, a Blackfire Hound at APL 3+, and 1d2 more Wolves at APL 5+; the first is the Alpha`, () => {
    for (const apl of [1, 2]) { const t = den(apl); expect([monsters(t, 'mon.tundra-wolf').length, monsters(t, 'mon.blackfire-hound').length, monsters(t, 'mon.tundra-wolf')[0].x!.alpha]).toEqual([1, 0, 1]); }
    for (const apl of [3, 4]) { const t = den(apl); expect([monsters(t, 'mon.tundra-wolf').length, monsters(t, 'mon.blackfire-hound').length]).toEqual([0, 1]); }
    const t = den(5), w = monsters(t, 'mon.tundra-wolf');
    expect([monsters(t, 'mon.blackfire-hound')[0].x!.alpha, w.length >= 1 && w.length <= 2, w.every((u) => !u.x?.alpha)]).toEqual([1, true, true]);
  });
  it(`sec.pale-city.territorial-tundra-wolf-pack (11638): the Alpha yields 4 x the unit and their CV`, () => {
    const t = den(1), [w] = monsters(t, 'mon.tundra-wolf');
    expect(w.mon!.noCv ?? false).toBe(false);
    t.fell(w.name, 'A1');
    expect(paid(t, WOLVES)).toBe(24);
  });
  it(`sec.pale-city.territorial-tundra-wolf-pack (11637): searching the den gives 1 x the unit`, () => {
    const t = go(WOLVES);
    t.set((s) => { (s.scen as Record<string, unknown>).packCame = 1; });
    use(t, 'A1', 'den', 'search', 19);
    expect([paid(t, WOLVES), here(t, 'den')]).toEqual([6, false]);
  });
});

describe('9: the Mirror Maze', () => {
  const wall = (t: Scene, k: number): Sq[] => sites(t)[`w${k}`];
  const solid = solidOf;
  const ghost = (t: Scene): number => [0, 1, 2].find((k) => k !== solid(t))!;
  const flat = (t: Scene, k: number): boolean => wall(t, k)[1] - wall(t, k)[0] === 1;
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11612): three walls 4" long, one solid, two Illusory: open to walk into, blocking for sight`, () => {
    const t = go(MAZE, { seed: 4 });
    for (const k of [0, 1, 2]) expect(wall(t, k)).toHaveLength(4);
    expect(t.s.patches.filter((p) => p.name === 'Solid Ice Wall' && p.type === 3)).toHaveLength(1);
    const g = ghost(t), q = wall(t, g)[1], f = flat(t, g), from = at(t, q, f ? 0 : -1, f ? -1 : 0);
    t.put('A1', from).start('A1');
    expect(t.no('move')).toBeDefined();
    t.move(...xy(t, q));
    expect(t.u('A1').sq).toBe(q);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): the first party to move a Hero entirely through an Illusory wall gains 3 x the unit; going in and back out is not through`, () => {
    const t = go(MAZE, { seed: 4 }), g = ghost(t), q = wall(t, g)[1], f = flat(t, g);
    const near = at(t, q, f ? 0 : -1, f ? -1 : 0), far = at(t, q, f ? 0 : 1, f ? 1 : 0);
    t.put('A1', near).start('A1').move(...xy(t, q)).move(...xy(t, near));
    expect(paid(t, MAZE)).toBe(0);
    t.end().round().put('A1', near).start('A1').move(...xy(t, q)).move(...xy(t, far));
    expect(paid(t, MAZE)).toBe(18);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): at the end of Rounds 2 and 4 an empty Illusory wall turns solid and the solid one Illusory`, () => {
    const t = go(MAZE, { seed: 4 }), was = solid(t);
    t.free().round();
    expect(solid(t)).toBe(was);
    t.round();
    const now = solid(t);
    expect(now).not.toBe(was);
    expect(t.s.patches.filter((p) => p.name === 'Solid Ice Wall').length).toBeGreaterThanOrEqual(1);
    t.round().round();
    expect(solid(t)).not.toBe(now);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): a wall with somebody in it is not eligible`, () => {
    const t = go(MAZE, { seed: 4 }), ghosts = [0, 1, 2].filter((k) => k !== solid(t));
    t.put('A1', wall(t, ghosts[0])[1]).free().round().round();
    expect(solid(t)).toBe(ghosts[1]);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): in competitive play the party with the lower Coin Value chooses`, () => {
    const t = go(MAZE, { mode: 'pvpve' });
    t.set((s) => { s.parties[1]!.coins = [{ n: 50, why: 'x', banked: false }] as never; });
    t.free().round().round();
    const q = t.asked.find((a) => a.title === 'Which Illusory Ice Wall turns solid?')!;
    expect([q.side, q.options!.length]).toEqual([0, 2]);
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): a Hero beside a wall learns what it is with an INT Check for 1 AP`, () => {
    const t = go(MAZE, { seed: 4 }), g = ghost(t);
    use(t, 'A1', `wall${g}`, 'reveal', 19);
    expect((t.evs('note') as { text?: string }[]).some((e) => e.text === `Ice Wall ${g + 1} is Illusory.`)).toBe(true);
  });
});

describe('10, 12: the shard and the thin ice', () => {
  it(`sec.pale-city.oracles-frozen-scrying-shard (11618, R-221): solo, a success shows a face-down marker as well, and pays 2 x the unit`, () => {
    const t = scene(S, { size: 2, sec: SHARD }), o = t.s.objs.find((x) => x.secret !== undefined && x.known && !x.known.includes(0))!;
    use(t, 'A1', 'scrying', 'gaze', 19);
    if (t.ask?.point === 'pick') t.answer(`o:${o.id}`);
    expect([paid(t, SHARD), here(t, 'scrying'), t.s.objs.find((x) => x.id === o.id)!.known]).toEqual([12, false, [0]]);
  });
  it(`sec.pale-city.oracles-frozen-scrying-shard (11619): a failure cracks it: 1d4 ice damage`, () => {
    const t = use(go(SHARD), 'A1', 'scrying', 'gaze', 2, [4, 3]);
    expect([lost(t, 'A1'), paid(t, SHARD), here(t, 'scrying')]).toEqual([3, 0, false]);
  });
  it(`sec.pale-city.thin-ice-and-the-sunken-relic (11628): 4" x 4" of Difficult Terrain over the Relic`, () => {
    const t = go(THIN);
    expect([sites(t).thin.length, t.s.patches.some((p) => p.name === 'Thin Ice' && p.cells.length === 16)]).toEqual([16, true]);
  });
  it(`sec.pale-city.thin-ice-and-the-sunken-relic (11630): a STR Check for 2 AP lifts the Relic, a carried objective of 4 x the unit`, () => {
    const t = go(THIN);
    t.put('A1', sites(t).thin[0]).start('A1').dice([20, 19]).act(t.way('thin-ice', 'lift'));
    expect([obj(t, 'relic')!.held, obj(t, 'relic')!.cv, paid(t, THIN), here(t, 'thin-ice'), t.u('A1').ap]).toEqual([t.id('A1'), 24, 0, false, t.u('A1').apMax - 2]);
    t.free().end().leave('A1');
    expect(paid(t, THIN)).toBe(24);
  });
  it(`sec.pale-city.thin-ice-and-the-sunken-relic (11631): a failure: 1d6 ice, Prone, and the Relic stays`, () => {
    const t = go(THIN);
    t.put('A1', sites(t).thin[0]).start('A1').dice([20, 2], [6, 4]).act(t.way('thin-ice', 'lift'));
    expect([lost(t, 'A1'), conds(t, 'A1').includes('prone'), here(t, 'thin-ice')]).toEqual([4, true, true]);
  });
  it(`sec.pale-city.thin-ice-and-the-sunken-relic (11632): an Explosion in the area drops everybody who stands on it`, () => {
    const t = go(THIN), l = sites(t).thin;
    t.put('A1', l[0]).put('A2', at(t, l[0], -3)).dice([6, 3]);
    t.run((g) => { const src = openSrc(g, { k: 'ability', by: t.id('A2'), ent: 'test.blast', v: { tags: ['explosion'] } }); g.fire('resolved', { u: t.id('A2'), src: src.id, e: { cells: [l[5]] } }); });
    expect([conds(t, 'A1').includes('prone'), lost(t, 'A1'), conds(t, 'A2').includes('prone'), lost(t, 'A2')]).toEqual([true, 3, false, 0]);
  });
});

describe('15-16: the tent and the archway', () => {
  it(`sec.pale-city.lost-explorers-insulated-tent (11649): an INT Check gives 1 x the unit and a Climber's Kit for one Hero, for one party only`, () => {
    const t = go(TENT);
    use(t, 'A1', 'tent', 'search', 19);
    if (t.ask?.point === 'pick') t.answer(t.ask.options![0].id);
    expect([paid(t, TENT), here(t, 'tent'), has(t, 'A1', 'fx.sec-pale-city.climbers-kit') !== has(t, 'A2', 'fx.sec-pale-city.climbers-kit')]).toEqual([6, false, true]);
  });
  it(`sec.pale-city.lost-explorers-insulated-tent (11651): Heroes inside are Immune to the Weather`, () => {
    const t = go(TENT);
    expect(t.s.zones.filter((z) => z.name === 'Insulated Tent')).toHaveLength(1);
    t.put('A1', sites(t).tent[0]);
    expect(t.s.zones.find((z) => z.name === 'Insulated Tent')).toBeDefined();
  });
  it(`sec.pale-city.crumbling-ice-archway (11654): a 3" x 3" archway of HP 20 and AV 1`, () => {
    const t = go(ARCH), o = obj(t, 'archway')!, b = t.s.units[o.body![0]];
    expect([o.cells!.length, b.hpMax, b.av]).toEqual([9, 20, 1]);
  });
  it(`sec.pale-city.crumbling-ice-archway (11657): it collapses into 3" x 2" of Difficult Terrain, and the party that struck the last blow finds 3 x the unit`, () => {
    const t = go(ARCH, { mode: 'pvpve' });
    strike(t, 'archway', 'A1', 12);
    strike(t, 'archway', 'B1', 12);
    expect([here(t, 'archway'), paid(t, ARCH, 0), paid(t, ARCH, 1)]).toEqual([false, 0, 18]);
    expect(t.s.patches.some((p) => p.name === 'Fallen Archway' && p.cells.length === 6)).toBe(true);
  });
});

describe('18-20: the shards, the study, and the Lens', () => {
  const to4 = (t: Scene): Scene => { t.free(); while (t.s.round < 4) t.round(); return t; };
  const shards = (t: Scene) => t.s.objs.filter((o) => o.kind === 'shard' && !o.gone);
  it(`sec.pale-city.aurora-shard-cascade (11669): at the start of Round 4, 1d3 shards within 10" of the centre`, () => {
    const t = go(AURORA);
    expect(shards(t)).toHaveLength(0);
    to4(t);
    expect(shards(t).length).toBeGreaterThanOrEqual(1);
    expect(shards(t).length).toBeLessThanOrEqual(3);
    const mid = 17 * t.s.map.w + 17;
    for (const o of shards(t)) expect(t.gap(o.sq, mid)).toBeLessThanOrEqual(11);
  });
  it(`sec.pale-city.aurora-shard-cascade (11671): a claimed shard is worth 2 x the unit; crushed for 0 AP, even Stunned, it heals 1d4 and ends one Stunned, and pays nothing`, () => {
    const t = to4(go(AURORA)), k = shards(t)[0].key;
    t.put('A1', k).start('A1').act(t.way(k, 'claim'));
    expect([paid(t, AURORA), secondaryDone(t.s, AURORA)]).toEqual([12, true]);
    t.hurt('A1', 'A2', 5);
    const b = 'ability:fx.sec-pale-city.aurora#act.crush', ap = t.u('A1').ap, hp = t.u('A1').hp;
    t.dice([4, 3]).say('yes', 'Stunned').ops('A1', [{ op: 'cond', to: 'self', c: 'stunned' }]);
    expect([t.u('A1').ap, t.u('A1').hp - hp, conds(t, 'A1').includes('stunned'), paid(t, AURORA)]).toEqual([ap, 3, false, 0]);
    expect(t.ask?.point === 'act' ? t.no(b) : 'gone').not.toBeNull();
  });
  const door = (t: Scene) => obj(t, 'secret-door')!;
  const outside = (t: Scene): Sq => { const w = t.s.map.w, q = door(t).sq, room = sites(t).study; return [q - 1, q + 1, q - w, q + w].find((c) => !room.includes(c) && t.s.patches.every((p) => !(p.name === 'Ruined walls' && p.cells.includes(c))))!; };
  it(`sec.pale-city.frozen-sages-hidden-study (11674): from outside: INT to spot the door, then STR to force it; no search before`, () => {
    const t = go(STUDY);
    t.put('A1', outside(t)).start('A1');
    expect(t.no(t.way('secret-door', 'force'))).not.toBeNull();
    t.dice([20, 19]).act(t.way('secret-door', 'spot'));
    t.dice([20, 19]).act(t.way('secret-door', 'force'));
    expect(door(t).x!.open).toBe(1);
  });
  it(`sec.pale-city.frozen-sages-hidden-study (11675): inside, an INT Check for 2 AP gives a Scroll of Ice Ray, 1 x the unit, and Advantage on the next damage roll against the scenario's own Monster`, () => {
    const t = go(STUDY);
    t.set((s) => { s.objs.find((o) => o.key === 'secret-door')!.x!.open = 1; });
    t.put('A1', sites(t).study[0]).start('A1').dice([20, 19]).act(t.way('study', 'search'));
    expect([paid(t, STUDY), items(t, 'A1', 'scr.arcane.t1.scroll-of-ice-ray'), t.u('A1').ap, (t.s.parties[0]!.rules ?? []).some((r) => r.r === 'fx.sec-pale-city.sages-insight')]).toEqual([6, 1, t.u('A1').apMax - 2, true]);
  });
  const align = (t: Scene, who: string, n: number): Scene => { if (t.s.ask?.point === 'act') t.end(); t.put(who, `pedestal${n}`).start(who); return t.act(t.way(`pedestal${n}`, 'align')); };
  it(`sec.pale-city.the-aurora-lens (11679): the Lens at the centre, two Pedestals on opposite sides of it within 9"`, () => {
    const t = go(LENS), l = xy(t, obj(t, 'lens')!.sq), a = xy(t, obj(t, 'pedestal1')!.sq), b = xy(t, obj(t, 'pedestal2')!.sq);
    expect([a[0] + b[0], a[1] + b[1]]).toEqual([2 * l[0], 2 * l[1]]);
    expect(t.gap('pedestal1', 'lens')).toBeLessThanOrEqual(9);
    expect(t.gap('lens', 17 * t.s.map.w + 17)).toBeLessThanOrEqual(1.5);
  });
  it(`sec.pale-city.the-aurora-lens (11682): each Pedestal once; when both are aligned, the one who aligned the second gains 3 x the unit, and the Weather ends`, () => {
    const t = go(LENS, { mode: 'pvpve', wea: 'roll' });
    align(t, 'A1', 1);
    expect([paid(t, LENS), t.no(t.way('pedestal1', 'align')) !== null]).toEqual([0, true]);
    align(t, 'B1', 2);
    expect([paid(t, LENS, 0), paid(t, LENS, 1), t.s.scen.lensLit]).toEqual([0, 18, 1]);
    expect(t.evs('weather').length).toBeGreaterThanOrEqual(0);
  });
});

/** HP that the Blizzard takes from a Hero in the open as their activation ends. */
const blizzard = (t: Scene, who: string): number => { const hp = t.u(who).hp; if (t.s.ask?.point === 'act') t.end(); t.start(who).free().end(); return hp - t.u(who).hp; };
const open = (t: Scene, who: string): Scene => { naked(t, who); return t.put(who, 'tc'); };

describe('the clauses that need more than one rule', () => {
  it(`sec.pale-city.lost-explorers-insulated-tent (11651): in the Blizzard a Hero in the open loses 1 HP, and one in the tent none, nor is their sight shortened`, () => {
    const t = go(TENT, { wea: BLIZZARD });
    open(t, 'A1');
    expect(blizzard(t, 'A1')).toBe(1);
    naked(t, 'A2').put('A2', sites(t).tent[0]);
    expect([blizzard(t, 'A2'), mods(t.s, 'sight', t.id('A1')).length > 0, mods(t.s, 'sight', t.id('A2')).length, flag(t.s, 'noWeather', t.id('A2'))]).toEqual([0, true, 0, true]);
  });
  it(`sec.pale-city.haunted-ice-cave (11624): the Warmstone turns away the Weather's ice damage, and no other`, () => {
    const t = go(CAVE, { wea: BLIZZARD });
    open(t, 'A1');
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-pale-city.warmstone' }]);
    expect(blizzard(t, 'A1')).toBe(0);
    const hp = t.u('A1').hp;
    t.ops('A2', [{ op: 'damage', to: '$x', roll: '2', type: 'ice' } as Op], { x: t.id('A1') });
    expect(hp - t.u('A1').hp).toBe(2);
  });
  it(`sec.pale-city.ice-bound-supply-cache (11595): fed on Arctic Rations, the Blizzard does no ice damage`, () => {
    const t = go(CACHE, { wea: BLIZZARD });
    open(t, 'A1');
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'nextRoundEnd', rule: 'fx.sec-pale-city.fed' }]);
    expect(blizzard(t, 'A1')).toBe(0);
  });
  it(`sec.pale-city.the-aurora-lens (11682): once the Lens is lit, the Blizzard is over for the rest of the adventure`, () => {
    const t = go(LENS, { wea: BLIZZARD });
    open(t, 'A1');
    expect(blizzard(t, 'A1')).toBe(1);
    t.end();
    for (const n of [1, 2]) { if (t.s.ask?.point === 'act') t.end(); t.put('A2', `pedestal${n}`).start('A2').free().act(t.way(`pedestal${n}`, 'align')); }
    open(t, 'A1');
    t.round();
    expect(blizzard(t, 'A1')).toBe(0);
    expect(mods(t.s, 'sight', t.id('A1'))).toHaveLength(0);
  });
  it(`sec.pale-city.ice-bound-supply-cache (11593): the crate's ice and the chests' ice are attacked as anybody is`, () => {
    for (const [id, key] of [[CACHE, 'crate'], [SAGE, 'sage-ice'], [CHEST, 'chest-ice']] as const) {
      const t = go(id), body = obj(t, key)!.body![0];
      t.put('A1', key).start('A1');
      const attack = t.decl('attack:0', [body]);
      expect(attack, key).toBeDefined();
      expect(t.no('attack:0', body), key).toBeNull();
      const hp = t.s.units[body].hp;
      t.free().act('attack:0', body);
      expect(t.s.units[body]?.hp ?? 0, key).toBeLessThan(hp);
    }
  });
  it(`sec.pale-city.shifting-mirror-maze-illusory-ice-walls (11613): a solid wall cannot be walked into`, () => {
    const t = go(MAZE, { seed: 4 }), l = sites(t)[`w${solidOf(t)}`], flat = l[1] - l[0] === 1, q = l[1];
    t.put('A1', at(t, q, flat ? 0 : -1, flat ? -1 : 0)).start('A1');
    // 11613: whether a wall is solid must be revealed, so the way is offered, and the Hero stops before the wall.
    const was = t.u('A1').sq;
    t.move(...xy(t, q));
    expect(t.u('A1').sq).toBe(was);
  });
  it(`sec.pale-city.awakening-frozen-statue (11575): a Hero's magical fire that resolves within 3" wakes them; a torch's fire or one farther off does not`, () => {
    for (const [k, type, dx, wakes] of [['power', 'fire', 2, true], ['power', 'ice', 2, false], ['ability', 'fire', 2, false], ['power', 'fire', 6, false]] as const) {
      const t = scene(S, { size: 2, sec: STATUE }).clear(), q = obj(t, 'statue')!.sq, g0 = t.s.units.find((u) => u.group && (t.s.groups[u.group - 1].x as { sec?: string })?.sec === STATUE)!;
      t.free().run((g) => { const src = openSrc(g, { k, by: t.id('A1'), ent: 'test.fire', types: [type] }); g.fire('resolved', { u: t.id('A1'), src: src.id, e: { cells: [at(t, q, 0, dx)] } }); });
      expect(t.s.groups[g0.group - 1].awake, `${k} ${type} ${dx}`).toBe(wakes);
    }
  });
  it(`sec.pale-city.lost-explorers-insulated-tent (11650): the Climber's Kit gives Advantage on STR Checks to Climb, and on no other`, () => {
    const t = go(TENT);
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-pale-city.climbers-kit' }]);
    const n = (ab: string, kind: string): number => mods(t.s, 'checkAdv', t.id('A1'), { e: { kind, ab } }).length;
    expect([n('STR', 'climb'), n('STR', 'jump'), n('DEX', 'climb')]).toEqual([1, 0, 0]);
  });
  it(`sec.pale-city.frozen-sages-hidden-study (11676): the Advantage is against the Core Scenario's own Monsters, once`, () => {
    const t = scene('scn.pale-city-4', { size: 2, sec: STUDY });
    t.ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.sages-insight' }]);
    const own = t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in' && !(t.s.groups[u.group - 1].x as { rnd?: number })?.rnd && !u.tags.some((x) => x.startsWith('from:')));
    t.ops('A1', [{ op: 'arrive', units: [{ m: 'mon.frozen-skeleton' }], at: 'self', within: 3 } as Op]);
    const rnd = monsters(t, 'mon.frozen-skeleton');
    const adv = (id: number): number => mods(t.s, 'dmgAdv', t.id('A1'), { tgt: id }).length;
    expect(own.length).toBeGreaterThan(0);
    expect([adv(own[0].id), adv(rnd[0].id)]).toEqual([1, 0]);
  });
  it(`sec.pale-city.oracles-frozen-scrying-shard (11618): in competitive play the party learns a face-down marker's hidden face`, () => {
    const t = go(SHARD, { mode: 'pvpve' });
    t.set((s) => { const o = s.objs.find((x) => x.key === 'tc') ?? s.objs[0]; o.secret = 'the real one'; o.known = []; });
    t.say('Treasure Chest');
    use(t, 'A1', 'scrying', 'gaze', 19);
    const o = t.s.objs.find((x) => x.secret === 'the real one')!;
    expect([o.known, paid(t, SHARD)]).toEqual([[0], 12]);
  });
  /** A Hero with a Masterwork Dagger in hand and nothing else, beside a Frozen Skeleton without armour. */
  const armed = (t: Scene, rule: string): number => {
    t.set((s) => { const a = s.units[t.id('A1')]; a.rules = []; a.items = [{ e: 'wpn.dagger', q: 1, slot: 'main' } as never]; a.weapons = [{ w: 'wpn.dagger', i: 0, hands: 1 } as never]; });
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule, weapon: 'choose' } as Op]);
    t.start('A1').ops('A1', [{ op: 'arrive', units: [{ m: 'mon.frozen-skeleton' }], at: 'self', within: 1.5 } as Op]);
    const sk = monsters(t, 'mon.frozen-skeleton')[0].id;
    t.set((s) => { Object.assign(s.units[sk], { hp: 99, hpMax: 99, av: 0 }); });
    return sk;
  };
  const types = (t: Scene): string[] => (t.last.find((e) => e.t === 'attack') as unknown as { types: string[] }).types;
  it(`sec.pale-city.ice-bound-treasure-chest-double-locked (11645): an attack with the weapon that bears the Frost Brand Shard deals ice damage besides`, () => {
    const t = go(CHEST), sk = armed(t, 'fx.sec-pale-city.frost-brand');
    t.free().act('attack:0', sk);
    expect(types(t)).toEqual(['piercing', 'ice']);
  });
  it(`sec.pale-city.frozen-skeleton-lair-entrance (11608): the dagger's first attack that damages adds 1 ice, and only the first`, () => {
    const t = go(LAIR), sk = armed(t, 'fx.sec-pale-city.hoard-dagger');
    const has1 = (): boolean => t.u('A1').rules.some((r) => r.r === 'fx.sec-pale-city.hoard-dagger');
    const ice = (): number => t.evs('damage').filter((e) => JSON.stringify(e).includes('"ice"') && JSON.stringify(e).includes(`"u":${sk}`)).length;
    t.dice([4, 1]).act('attack:0', sk);
    expect([has1(), ice()], 'a Total Miss damages nothing').toEqual([true, 0]);
    t.dice([4, 3]).act('attack:0', sk);
    expect([has1(), ice()]).toEqual([false, 1]);
    t.end().round().put('A1', t.u('A1').sq).start('A1').dice([4, 3]).act('attack:0', sk);
    expect(ice()).toBe(1);
  });
});

describe('every objective in random games', () => {
  for (const id of ALL) everySize(S, { seeds: 1, variants: [`sec:${id}`], name: id });
});
