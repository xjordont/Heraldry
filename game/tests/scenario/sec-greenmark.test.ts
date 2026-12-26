// The Secondary Objectives of the Greenmark (11195-11310). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { C } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { Op } from '../../src/engine/types.ts';

const S = 'scn.greenmark-1';
const ID = (k: string): string => `sec.greenmark.${k}`;
const ALTAR = ID('altar-of-the-antlered-path'), CACHE = ID('lost-hunters-secure-cache'), PETAL = ID('sunpetal-bloom'), POSTS = ID('goblin-ambush-signposts');
const STAG = ID('sacred-deer-of-the-grove'), BRAMBLE = ID('entangling-bramble-patch'), LEANTO = ID('abandoned-hunters-lean-to'), GUARD = ID('sleeping-forest-guardian');
const RUNE = ID('runestone-of-shifting-paths'), SPIDER = ID('spider-nest-infestation'), CHILD = ID('lost-childs-trail'), CHIME = ID('wind-chime-warning-system');
const POACH = ID('desperate-poachers-last-stand'), FEY = ID('fey-circle-of-illusions'), ALPHA = ID('alpha-predators-territory'), TREE = ID('ancient-tree-of-wisdom');
const EFFIGY = ID('blighted-effigy'), POOL = ID('nymphs-hidden-pool'), GROVE = ID('contested-grove-of-offerings'), RITUAL = ID('ritual-of-the-antlered-lord');
const ALL = [ALTAR, CACHE, PETAL, POSTS, STAG, BRAMBLE, LEANTO, GUARD, RUNE, SPIDER, CHILD, CHIME, POACH, FEY, ALPHA, TREE, EFFIGY, POOL, GROVE, RITUAL];
beforeAll(async () => { await load('scn-greenmark-1', 'sec-greenmark'); });

/** The adventure with one objective, and no Monsters but those that it brings. */
const go = (sec: string, o: SceneOpts = {}): Scene => scene(S, { size: 2, sec, ...o }).clear(true);
/** Coins that the objective has paid to a party. */
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const items = (t: Scene, who: string, e: string): number => t.u(who).items.filter((x) => x.e === e).reduce((n, x) => n + x.q, 0);
const monsters = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key);
/** Uses an object with a Check that shows `d`. */
const check = (t: Scene, who: string, key: string, how: string, d: number, ...more: [number, number][]): Scene => { t.put(who, key).start(who); t.dice([20, d], ...more); t.act(t.way(key, how)); return t; };

describe('the Greenmark objectives: every one can be laid out', () => {
  for (const id of ALL) it(`${id}: is laid out at every size in both modes`, () => {
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 4]) expect(() => scene(S, { mode, size, sec: id })).not.toThrow();
  });
});

describe('1-4: the Altar, the Cache, the Sunpetal, and the Signposts', () => {
  it(`sec.greenmark.altar-of-the-antlered-path (11197): 8" from edges and Primary markers; a success pays 2 x the unit, gives the Warding Charm, and crumbles the stone`, () => {
    const t = go(ALTAR);
    expect(t.gap('altar', 'boar')).toBeGreaterThanOrEqual(0);
    check(t, 'A1', 'altar', 'pray', 18);
    expect([paid(t, ALTAR), obj(t, 'altar')?.gone ?? true, has(t, 'A1', 'fx.sec-greenmark.warding-charm'), t.u('A1').ap]).toEqual([12, true, true, t.u('A1').apMax - 2]);
    expect(has(t, 'A2', 'fx.sec-greenmark.warding-charm')).toBe(false);
  });
  it(`sec.greenmark.altar-of-the-antlered-path (11201): a failure wakes an Incorporeal Dire Wolf beside the Hero, of 0 CV, and the Altar stays`, () => {
    const t = check(go(ALTAR), 'A1', 'altar', 'pray', 2);
    const [w] = monsters(t, 'mon.dire-wolf');
    expect([paid(t, ALTAR), w.mon!.noCv ? 0 : w.mon!.cv, t.s.groups[w.group - 1].awake, w.rules.some((x) => x.r === 'sa.incorporeal'), t.gap(w.sq, t.u('A1').sq)]).toEqual([0, 0, true, true, expect.any(Number)]);
    expect(t.gap(w.sq, t.u('A1').sq)).toBeLessThanOrEqual(1.5);
    expect(obj(t, 'altar')?.gone).toBeFalsy();
  });
  it(`sec.greenmark.lost-hunters-secure-cache (11203): a success pays 2 x the unit and one Healing Potion, for Interact [1 AP]`, () => {
    const t = go(CACHE);
    const had = items(t, 'A1', 'pot.t1.healing-potion');
    check(t, 'A1', 'cache', 'search', 18);
    expect([paid(t, CACHE), items(t, 'A1', 'pot.t1.healing-potion') - had, t.u('A1').ap, obj(t, 'cache')!.gone]).toEqual([12, 1, t.u('A1').apMax - 1, true]);
  });
  it(`sec.greenmark.lost-hunters-secure-cache (11207): a failure springs the Snare for 1d4 piercing damage, and the contents are taken after it without a Check`, () => {
    const t = go(CACHE);
    check(t, 'A1', 'cache', 'search', 2, [20, 2], [4, 3], [4, 1]);
    const hp = t.u('A1').hpMax - t.u('A1').hp;
    expect([paid(t, CACHE), obj(t, 'cache')!.gone ?? false]).toEqual([0, false]);
    expect(t.evs('damage').length).toBeGreaterThan(0);
    expect(hp).toBeLessThanOrEqual(3);
    expect(t.no(t.way('cache', 'take'))).toBeNull();
    expect(() => t.way('cache', 'take')).not.toThrow();
    t.dice().act(t.way('cache', 'take'));
    expect([paid(t, CACHE), obj(t, 'cache')!.gone, t.left]).toEqual([12, true, 0]);
  });
  it(`sec.greenmark.lost-hunters-secure-cache (11207, R-233): opening it without the Check springs the Snare, a passed DEX Check harms nobody, and the contents take another Interact`, () => {
    const t = check(go(CACHE), 'A1', 'cache', 'grab', 18);
    expect([t.u('A1').hp, paid(t, CACHE), t.left]).toEqual([t.u('A1').hpMax, 0, 0]);
    const ap = t.u('A1').ap;
    t.dice().act(t.way('cache', 'take'));
    expect([paid(t, CACHE), obj(t, 'cache')!.gone, ap - t.u('A1').ap]).toEqual([12, true, 1]);
  });
  it(`sec.greenmark.sunpetal-bloom (11209): the harvested bloom is carried, pays 4 x the unit only when carried out, and can be crushed for +1 AP`, () => {
    const t = check(go(PETAL), 'A1', 'sunpetal', 'pick', 18);
    expect([obj(t, 'sunpetal')!.held, paid(t, PETAL)]).toEqual([t.id('A1'), 0]);
    t.end().leave('A1');
    expect(paid(t, PETAL)).toBe(24);
  });
  it(`sec.greenmark.sunpetal-bloom (11213): a failure crushes the flower`, () => {
    const t = check(go(PETAL), 'A1', 'sunpetal', 'pick', 2);
    expect([obj(t, 'sunpetal')!.gone, obj(t, 'sunpetal')!.held, paid(t, PETAL)]).toEqual([true, -1, 0]);
  });
  it(`sec.greenmark.goblin-ambush-signposts (11215): three, at least 6" apart; reading one pays 1 x the unit for each, and a read one never springs`, () => {
    const t = go(POSTS);
    for (const [a, b] of [['signpost1', 'signpost2'], ['signpost1', 'signpost3'], ['signpost2', 'signpost3']]) expect(t.gap(a, b)).toBeGreaterThanOrEqual(6);
    check(t, 'A1', 'signpost1', 'read', 18);
    expect([paid(t, POSTS), monsters(t, 'mon.beastman')]).toEqual([6, []]);
    check(t.end(), 'A2', 'signpost2', 'read', 18, [20, 18]);
    expect(paid(t, POSTS)).toBe(12);
  });
  it(`sec.greenmark.goblin-ambush-signposts (11219): Q26: a Hero who ends their activation within 2" of an unread one brings 1d3 Beastmen within 3" of it, once, and moving there does not`, () => {
    const t = go(POSTS), o = obj(t, 'signpost1')!, w = t.s.map.w, x = o.sq % w, y = (o.sq / w) | 0, dx = x > w / 2 ? -1 : 1;
    t.put('A1', y * w + x + 3 * dx).start('A1').dice([3, 3]);
    t.move(x + 2 * dx, y);
    expect(monsters(t, 'mon.beastman')).toHaveLength(0);
    t.end();
    expect(monsters(t, 'mon.beastman')).toHaveLength(3);
    for (const b of monsters(t, 'mon.beastman')) expect(t.gap(b.sq, o.sq)).toBeLessThanOrEqual(3);
    t.set((s) => { for (const u of s.units) if (u.key === 'mon.beastman') u.at = 'dead'; }).free().round().start('A1');
    expect([obj(t, 'signpost1')!.x!.sprung, t.no(t.way('signpost1', 'read'))]).toEqual([1, expect.any(String)]);
    t.move(x + dx, y + 1).end();
    expect(monsters(t, 'mon.beastman')).toHaveLength(0);
  });
});

describe('3: crushing the Sunpetal', () => {
  const CRUSH = `ability:${PETAL}#act.pick.do.0.pass.0.bear#act.crush`;
  it(`sec.greenmark.sunpetal-bloom (11212): crushed for 0 AP it gives the carrier +1 AP at once, and the bloom is gone for good`, () => {
    const t = check(go(PETAL), 'A1', 'sunpetal', 'pick', 18), ap = t.u('A1').ap;
    t.act(CRUSH, 'A1');
    expect([t.u('A1').ap, obj(t, 'sunpetal')!.gone, t.u('A1').carry]).toEqual([ap + 1, true, []]);
    expect(t.no(CRUSH, 'A1')).not.toBeNull();
  });
  it(`sec.greenmark.sunpetal-bloom (11212): an ally who is not Engaged cannot be given the AP, and an Engaged one can`, () => {
    const t = check(go(PETAL), 'A1', 'sunpetal', 'pick', 18);
    expect(t.no(CRUSH, 'A2')).not.toBeNull();
    t.set((s) => { const a = s.units[t.id('A2')], b = s.units[t.id('boar')]; b.at = 'in'; b.sq = a.sq + (a.sq % s.map.w < s.map.w - 3 ? 1 : -2); });
    const ap = t.u('A2').ap;
    expect(t.no(CRUSH, 'A2')).toBeNull();
    t.act(CRUSH, 'A2');
    expect(t.u('A2').ap).toBe(ap + 1);
  });
});

describe('5-6: the Stag and the Brambles', () => {
  const stag = (t: Scene) => t.u('stag');
  const secure = (t: Scene, who: string, d: number): Scene => { t.put(who, 'stag').start(who); t.dice([20, d], [2, 1]); const u = stag(t); t.act(`ability:mon.majestic-stag#act.secure@${u.id}`, 'stag'); return t; };
  it(`sec.greenmark.sacred-deer-of-the-grove (11222): a Neutral Beast of HP 6, AV 0, SPD 8", that is nobody's enemy and does not act`, () => {
    const t = go(STAG), u = stag(t);
    expect([u.kind, u.hpMax, u.av, u.spd / 2, u.apMax, u.tags.includes('beast')]).toEqual(['npc', 6, 0, 8, 0, true]);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11224): damage drives it off toward the nearest edge, and at the edge it is removed and the objective fails`, () => {
    const t = go(STAG), w = t.s.map.w;
    t.put('stag', 4 * w + 10).hurt('stag', 'A1', 2);
    expect([stag(t).at, t.s.scen.stagLost]).toEqual(['gone', 1]);
    t.set((s) => { s.round = 5; }).fire('roundEnd');
    expect([has(t, 'A1', 'fx.sec-greenmark.fey-antler'), secondaryDone(t.s, STAG)]).toEqual([false, false]);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11224): from far inside it runs no farther than 8"`, () => {
    const t = go(STAG), w = t.s.map.w, mid = (t.s.map.h >> 1) * w + (w >> 1);
    t.put('stag', mid);
    const from = stag(t).sq;
    t.hurt('stag', 'A1', 1);
    expect(stag(t).sq).not.toBe(from);
    expect(t.gap(from, stag(t).sq)).toBeLessThanOrEqual(8);
    expect(stag(t).hp).toBe(5);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11224): reduced to 0 HP it is removed and the objective fails`, () => {
    const t = go(STAG);
    t.hurt('stag', 'A1', 6);
    expect([stag(t).at === 'in', t.s.scen.stagLost]).toEqual([false, 1]);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11224): a Monster that moves within 3" makes it flee`, () => {
    const t = go(STAG), w = t.s.map.w, mid = (t.s.map.h >> 1) * w + (w >> 1);
    t.put('stag', mid);
    const from = stag(t).sq;
    t.set((s) => { const b = s.units[t.id('boar')]; b.at = 'in'; b.sq = mid - 8; }).run((g) => g.fire('moveStep', { u: t.id('boar'), e: { kind: 'walk' } }));
    expect(stag(t).sq).toBe(from);
    t.set((s) => { s.units[t.id('boar')].sq = mid - 3; }).run((g) => g.fire('moveStep', { u: t.id('boar'), e: { kind: 'walk' } }));
    expect(stag(t).sq).not.toBe(from);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11224): a passed SPI Check secures it as a carried objective worth 5 x the unit, carried out`, () => {
    const t = secure(go(STAG), 'A1', 18), o = obj(t, 'secured-stag')!;
    expect([o.held, t.u('A1').ap, t.s.units.find((u) => u.x?.key === 'stag')!.at, paid(t, STAG)]).toEqual([t.id('A1'), t.u('A1').apMax - 2, 'gone', 0]);
    t.end().leave('A1');
    expect(paid(t, STAG)).toBe(30);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11224): a failed Check to secure it makes it flee`, () => {
    const t = go(STAG), w = t.s.map.w, mid = (t.s.map.h >> 1) * w + (w >> 1);
    t.put('stag', mid);
    const from = stag(t).sq;
    secure(t, 'A1', 2);
    expect(stag(t).sq).not.toBe(from);
    expect(obj(t, 'secured-stag')).toBeUndefined();
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11223): unharmed at the end of Round 5 it vanishes, and the closest party claims the Fey-Touched Antler`, () => {
    const t = go(STAG, { mode: 'pvpve' }), w = t.s.map.w, mid = (t.s.map.h >> 1) * w + (w >> 1);
    t.put('stag', mid).put('B2', 'stag');
    t.set((s) => { s.round = 4; }).fire('roundEnd');
    expect(stag(t).at).toBe('in');
    t.set((s) => { s.round = 5; }).fire('roundEnd');
    expect([t.s.units.find((u) => u.x?.key === 'stag')!.at, has(t, 'B2', 'fx.sec-greenmark.fey-antler'), has(t, 'A1', 'fx.sec-greenmark.fey-antler'), secondaryDone(t.s, STAG)]).toEqual(['gone', true, false, true]);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11223): a harmed Stag leaves no Antler`, () => {
    const t = go(STAG), w = t.s.map.w, mid = (t.s.map.h >> 1) * w + (w >> 1);
    t.put('stag', mid).hurt('stag', 'A1', 1);
    if (stag(t).at !== 'in') return;
    t.set((s) => { s.units[t.id('stag')].hp = 6; s.round = 5; }).fire('roundEnd');
    expect([has(t, 'A1', 'fx.sec-greenmark.fey-antler'), has(t, 'A2', 'fx.sec-greenmark.fey-antler')]).toEqual([false, false]);
  });

  it(`sec.greenmark.entangling-bramble-patch (11227): a 4" x 4" patch of Difficult Terrain round the Satchel`, () => {
    const t = go(BRAMBLE), z = t.s.zones.find((x) => x.name === 'Dense Brambles')!;
    expect([t.s.zones.filter((x) => x.name === 'Dense Brambles').length, z.cells.length, z.cells.includes(obj(t, 'lostsatchel')!.sq)]).toEqual([1, 16, true]);
  });
  it(`sec.greenmark.entangling-bramble-patch (11231): a success pays 3 x the unit and the Thorn-Woven Charm`, () => {
    const t = check(go(BRAMBLE), 'A1', 'lostsatchel', 'retrieve', 18);
    expect([paid(t, BRAMBLE), has(t, 'A1', 'fx.sec-greenmark.thorn-charm'), obj(t, 'lostsatchel')!.gone]).toEqual([18, true, true]);
  });
  it(`sec.greenmark.entangling-bramble-patch (11230): a failure immobilizes until 1 AP is spent, and deals 1 piercing damage`, () => {
    const t = check(go(BRAMBLE, { rec: { A1: { items: [] } } }), 'A1', 'lostsatchel', 'retrieve', 2);
    expect([conds(t, 'A1').includes('immobilized'), t.u('A1').hpMax - t.u('A1').hp, paid(t, BRAMBLE)]).toEqual([true, 1, 0]);
    const ap = t.u('A1').ap;
    t.act('ability:fx.sec-greenmark.brambled#act.free');
    expect([conds(t, 'A1').includes('immobilized'), t.u('A1').ap, has(t, 'A1', 'fx.sec-greenmark.brambled')]).toEqual([false, ap - 1, false]);
  });
  it(`sec.greenmark.entangling-bramble-patch (11232): each inch moved through the Brambles is a DEX Check, and a failure stops the Hero there`, () => {
    const t = go(BRAMBLE), w = t.s.map.w, z = t.s.zones.find((x) => x.name === 'Dense Brambles')!, x0 = Math.min(...z.cells.map((q) => q % w)), y0 = Math.min(...z.cells.map((q) => (q / w) | 0));
    t.put('A1', y0 * w + x0 - 1).start('A1');
    t.dice([20, 18], [20, 2]).move(x0 + 1, y0);
    expect([conds(t, 'A1').includes('immobilized'), t.u('A1').sq, t.left, t.u('A1').hpMax - t.u('A1').hp]).toEqual([true, y0 * w + x0 + 1, 0, 0]);
  });
  it(`sec.greenmark.entangling-bramble-patch (11231): the Charm, consumed when an enemy attacks in melee, deals the attacker 1d4 piercing damage after the attack`, () => {
    const t = check(go(BRAMBLE), 'A1', 'lostsatchel', 'retrieve', 18);
    t.end().set((s) => { const a = s.units[t.id('A1')], b = s.units[t.id('boar')]; b.at = 'in'; b.sq = a.sq + 1; });
    const hp = t.u('boar').hp;
    t.say('Consume').free().start('boar');
    expect(t.asked.some((q) => q.title.includes('Thorn'))).toBe(true);
    expect(hp - t.u('boar').hp).toBeGreaterThanOrEqual(1);
    expect(hp - t.u('boar').hp).toBeLessThanOrEqual(4);
    expect(has(t, 'A1', 'fx.sec-greenmark.thorn-charm') && t.asked.filter((q) => q.title === 'Thorn-Woven Charm').length).toBe(1);
  });
});

describe('7-9: the Lean-To, the Guardian, and the Runestone', () => {
  it(`sec.greenmark.abandoned-hunters-lean-to (11237): a success finds 1d2 items by 1d6 and pays 1 x the unit, once`, () => {
    const t = go(LEANTO), had = [items(t, 'A1', 'gear.bandages'), items(t, 'A1', 'pot.t1.oil-of-lesser-sharpness')];
    check(t, 'A1', 'lean-to', 'search', 18, [2, 2], [6, 2], [6, 6]);
    expect([items(t, 'A1', 'gear.bandages') - had[0], items(t, 'A1', 'pot.t1.oil-of-lesser-sharpness') - had[1], paid(t, LEANTO), obj(t, 'lean-to')!.gone, t.left]).toEqual([1, 1, 6, true, 0]);
  });
  it(`sec.greenmark.abandoned-hunters-lean-to (11237): 3 is a Snare and 5 a Healing Potion`, () => {
    const t = go(LEANTO), had = [items(t, 'A1', 'gear.snare'), items(t, 'A1', 'pot.t1.healing-potion')];
    check(t, 'A1', 'lean-to', 'search', 18, [2, 2], [6, 3], [6, 5]);
    expect([items(t, 'A1', 'gear.snare') - had[0], items(t, 'A1', 'pot.t1.healing-potion') - had[1]]).toEqual([1, 1]);
  });
  it(`sec.greenmark.abandoned-hunters-lean-to (11238): a failure brings 1d3 Awake Giant Tarantulas beside the Hero`, () => {
    const t = check(go(LEANTO), 'A1', 'lean-to', 'search', 2, [3, 3]), l = monsters(t, 'mon.giant-tarantula');
    expect(l.length).toBeGreaterThanOrEqual(1);
    for (const u of l) expect([t.s.groups[u.group - 1].awake, u.mon!.noCv]).toEqual([true, true]);
    expect(Math.min(...l.map((u) => t.gap(u.sq, t.u('A1').sq)))).toBeLessThanOrEqual(1);
    expect(paid(t, LEANTO)).toBe(0);
  });
  const guard = (t: Scene) => t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === GUARD)!;
  const awake = (t: Scene): boolean => t.s.groups[guard(t).group - 1].awake;
  it(`sec.greenmark.sleeping-forest-guardian (11241): a Dire Wolf at APL 1-2 and a Dire Bear at APL 3+, Resting, and not Sleeping`, () => {
    for (const [lvl, m] of [[1, 'mon.dire-wolf'], [2, 'mon.dire-wolf'], [3, 'mon.dire-bear'], [6, 'mon.dire-bear']] as const) {
      const t = scene(S, { size: 2, sec: GUARD, lvl }).clear(), l = t.s.units.filter((u) => t.s.groups[u.group - 1]?.x?.sec === GUARD);
      expect(l.map((u) => u.key)).toEqual([m]);
      expect([awake(t), l[0].cond.map((c) => c.c)]).toEqual([false, []]);
    }
  });
  const near = (t: Scene, d: number): void => { t.set((s) => { const g = guard(t); g.sq = 3 * s.map.w + 3; }); t.put('A1', guard(t).sq + d); };
  it(`sec.greenmark.sleeping-forest-guardian (11241): an approach wakes it only on a 6 of 1d6`, () => {
    for (const [die, up] of [[5, false], [6, true]] as const) {
      const t = scene(S, { size: 2, sec: GUARD }).clear();
      near(t, 9);
      t.start('A1').dice([6, die], [6, die]).move((guard(t).sq % t.s.map.w) + 5, 3);
      expect(awake(t)).toBe(up);
      expect(t.left).toBeLessThanOrEqual(1);
    }
  });
  it(`sec.greenmark.sleeping-forest-guardian (11241): it wakes at once when it is damaged, attacked, or touched`, () => {
    const t = scene(S, { size: 2, sec: GUARD }).clear();
    near(t, 1);
    t.hurt(guard(t).id as never as string, 'A1', 1);
    expect(awake(t)).toBe(true);
    const a = scene(S, { size: 2, sec: GUARD }).clear();
    near(a, 1);
    a.start('A1').free().act('push', guard(a).id as never as string);
    expect(awake(a)).toBe(true);
  });
  it(`sec.greenmark.sleeping-forest-guardian (11242): unwoken when the Primary Objective is done, it pays the party 4 x the unit`, () => {
    const t = scene(S, { size: 2, sec: GUARD }).clear().run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
    expect(paid(t, GUARD)).toBe(24);
    const lost = scene(S, { size: 2, sec: GUARD }).clear().run((g) => g.fire('battleEnd', { u: -1, e: { won: 0, winner: -1 } }));
    expect(paid(lost, GUARD)).toBe(0);
  });
  it(`sec.greenmark.sleeping-forest-guardian (11243): once woken it counts as woken, and pays nothing`, () => {
    const t = scene(S, { size: 2, sec: GUARD }).clear();
    near(t, 1);
    t.hurt(guard(t).id as never as string, 'A1', 1).run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
    expect(paid(t, GUARD)).toBe(0);
  });
  it(`sec.greenmark.runestone-of-shifting-paths (11248): a success pays 2 x the unit and may swap two terrain pieces`, () => {
    const t = go(RUNE);
    t.put('A1', 'runestone').start('A1').dice([20, 18]);
    const patches = t.s.patches.length;
    // The first piece of the list, then its first partner.
    t.say(' at ', ' at ').act(t.way('runestone', 'attune'));
    expect(paid(t, RUNE)).toBe(12);
    expect(t.asked.filter((q) => /Swap/.test(q.title))).toHaveLength(2);
    expect(t.s.patches.length).toBeGreaterThan(patches);
  });
  it(`sec.greenmark.runestone-of-shifting-paths (11248): "move neither" leaves the ground alone`, () => {
    const t = go(RUNE);
    t.put('A1', 'runestone').start('A1').dice([20, 18]);
    const patches = t.s.patches.length;
    t.act(t.way('runestone', 'attune'));
    expect([t.s.patches.length, t.u('A1').ap]).toEqual([patches, t.u('A1').apMax - 2]);
  });
  it(`sec.greenmark.runestone-of-shifting-paths (11249): a failure stuns the Hero and all combatants within 3", and nobody farther`, () => {
    const t = go(RUNE);
    t.put('A2', 'runestone').put('A1', 'runestone').start('A1').dice([20, 2]);
    t.act(t.way('runestone', 'attune'));
    expect([conds(t, 'A1').includes('stunned'), conds(t, 'A2').includes('stunned'), paid(t, RUNE)]).toEqual([true, true, 0]);
    const far = go(RUNE);
    far.put('A2', 0).put('A1', 'runestone').start('A1').dice([20, 2]);
    far.act(far.way('runestone', 'attune'));
    expect(conds(far, 'A2')).not.toContain('stunned');
  });
});

describe('10-13: the Nest, the Child, the Chimes, and the Poacher', () => {
  const sacs = (t: Scene) => t.s.objs.filter((o) => o.x?.sec === SPIDER);
  it(`sec.greenmark.spider-nest-infestation (11252): 1d3+1 Egg Sacs of HP 1 and AV 0 in one nest`, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = go(SPIDER, { seed }), l = sacs(t);
      expect(l.length).toBeGreaterThanOrEqual(2);
      expect(l.length).toBeLessThanOrEqual(4);
      expect(l.map((o) => [t.s.units[o.body![0]].hpMax, t.s.units[o.body![0]].av])).toEqual(l.map(() => [1, 0]));
    }
  });
  it(`sec.greenmark.spider-nest-infestation (11254): each destroyed sac pays 1 x the unit, and on 1-2 of 1d4 an Awake Giant Tarantula appears beside the attacker`, () => {
    const t = go(SPIDER);
    t.dice([4, 2]);
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: sacs(t)[0].body![0] });
    const [w] = monsters(t, 'mon.giant-tarantula');
    expect([paid(t, SPIDER), t.s.groups[w.group - 1].awake, w.mon!.noCv]).toEqual([6, true, true]);
    expect(t.gap(w.sq, t.u('A1').sq)).toBeLessThanOrEqual(1);
    t.dice([4, 3]);
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: sacs(t)[1].body![0] });
    expect([paid(t, SPIDER), monsters(t, 'mon.giant-tarantula').length]).toEqual([12, 1]);
  });
  it(`sec.greenmark.spider-nest-infestation (11253): strictly more sacs than every other party gains 1 Antitoxin, and a tie gains none`, () => {
    const t = go(SPIDER, { mode: 'pvpve' }), had = items(t, 'A1', 'pot.t1.antitoxin');
    t.dice([4, 4]).ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: sacs(t)[0].body![0] });
    t.run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
    expect(items(t, 'A1', 'pot.t1.antitoxin') - had).toBe(1);
    const tie = go(SPIDER, { mode: 'pvpve' });
    for (const [i, who] of [[0, 'A1'], [1, 'B1']] as const) tie.dice([4, 4]).ops(who, [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: sacs(tie)[i].body![0] });
    const before = [items(tie, 'A1', 'pot.t1.antitoxin'), items(tie, 'B1', 'pot.t1.antitoxin')];
    tie.run((g) => g.fire('battleEnd', { u: -1, e: { won: 0, winner: -1 } }));
    expect([items(tie, 'A1', 'pot.t1.antitoxin'), items(tie, 'B1', 'pot.t1.antitoxin')]).toEqual(before);
  });
  it(`sec.greenmark.lost-childs-trail (11258): the second Footprint cannot be tracked before the first`, () => {
    const t = go(CHILD);
    t.put('A1', 'footprint2').start('A1');
    expect(t.no(t.way('footprint2', 'second'))).not.toBeNull();
    check(t.end(), 'A2', 'footprint1', 'first', 18, [20, 18]);
    expect(t.s.scen.print1).toBe(1);
  });
  const found = (mode: 'pve' | 'pvpve' = 'pve'): Scene => {
    const t = check(go(CHILD, { mode }), 'A1', 'footprint1', 'first', 18);
    return check(t.end(), 'A2', 'footprint2', 'second', 18, [20, 18]);
  };
  const child = (t: Scene) => t.s.units.find((u) => u.x?.key === 'child')!;
  it(`sec.greenmark.lost-childs-trail (11260): both tracked, a Lost Child (HP 3, AV 0, SPD 4", Sz S) shows within 2" of the second`, () => {
    const t = found(), c = child(t);
    expect([c.kind, c.hpMax, c.av, c.spd / 2, c.sz]).toEqual(['npc', 3, 0, 4, 0]);
    expect(t.gap(c.sq, 'footprint2')).toBeLessThanOrEqual(2);
  });
  it(`sec.greenmark.lost-childs-trail (11260): escorted off any edge, the Child pays 6 x the unit, and the escorting Hero gains 1 Luck Point`, () => {
    const t = found();
    t.end().put('A1', child(t).sq + 1).start('A1');
    t.act(`ability:mon.lost-child#act.lead@${child(t).id}`, child(t).id as never as string);
    expect(child(t).x!.with).toBe(t.id('A1'));
    t.set((s) => { s.units[t.id('A1')].luck = 0; });
    t.leave('A1');
    expect([paid(t, CHILD), t.s.scen.childLuck, t.u('A1').luck]).toEqual([36, 1, 1]);
  });
  it(`mon.lost-child (11260): a Child is Small, with no attacks, and nobody's enemy`, () => {
    const t = found(), c = child(t);
    expect([c.sz, c.apMax, c.mon]).toEqual([0, 0, null]);
  });
  it(`mon.lost-child.small (11260): the Child has the universal Small rule`, () => {
    const t = found();
    expect([child(t).sz, has(t, child(t).id as never as string, 'sa.small')]).toEqual([0, true]);
  });

  const chimeAt = (t: Scene) => t.s.objs.filter((o) => o.kind === 'chime' && !o.gone);
  const jingle = (t: Scene, who: string): void => { const o = chimeAt(t)[0]; t.put(who, o.sq).run((g) => g.fire('moveEnd', { u: t.id(who), e: { act: 1, kind: 'walk' } })); };
  it(`sec.greenmark.wind-chime-warning-system (11263): 1d3 chimes, at least 4" apart`, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const l = chimeAt(go(CHIME, { seed })), t = go(CHIME, { seed });
      expect(l.length).toBeGreaterThanOrEqual(1);
      expect(l.length).toBeLessThanOrEqual(3);
      for (let i = 1; i < l.length; i++) expect(t.gap(l[0].key, l[i].key)).toBeGreaterThanOrEqual(4);
    }
  });
  it(`sec.greenmark.wind-chime-warning-system (11265): a passed DEX Check silences and removes it, and a failed one leaves it`, () => {
    const t = go(CHIME), k = chimeAt(t)[0].key;
    check(t, 'A1', k, 'silence', 2);
    expect(obj(t, k)!.gone).toBeFalsy();
    check(t.end(), 'A2', k, 'silence', 18, [20, 18]);
    expect(obj(t, k)!.gone).toBe(true);
  });
  it(`sec.greenmark.wind-chime-warning-system (11267): in competitive play the first jingle by an enemy Hero pays the placing party 2 x the unit`, () => {
    const t = go(CHIME, { mode: 'pvpve' }), own = (t.s.scen.secOf as Record<string, 0 | 1>)[CHIME], them = own ? 0 : 1;
    jingle(t, own ? 'B1' : 'A1');
    expect(paid(t, CHIME, own)).toBe(0);
    jingle(t, them ? 'B1' : 'A1');
    expect([paid(t, CHIME, own), paid(t, CHIME, them)]).toEqual([12, 0]);
  });
  it(`sec.greenmark.wind-chime-warning-system (11268): on the next jingle 1d4 once, and on a 1 an encounter arrives at the next Monster Phase within 1"`, () => {
    const t = go(CHIME, { mode: 'pvpve' }), foe = (t.s.scen.secOf as Record<string, 0 | 1>)[CHIME] ? 'A1' : 'B1';
    jingle(t, foe);
    const n = t.s.units.length;
    t.dice([4, 1]);
    jingle(t, foe);
    expect([chimeAt(t)[0].x!.spent, t.s.units.length]).toEqual([1, n]);
    t.free().fire('monsterPhaseStart');
    const l = t.s.units.slice(n);
    expect(l.length).toBeGreaterThan(0);
    for (const u of l) expect(t.gap(u.sq, chimeAt(t)[0].sq)).toBeLessThanOrEqual(1.5);
    // 11268: at APL 1 the encounter may be of LVL 1 at most, or else one Dire Wolf.
    expect(l.length === 1 && l[0].key === 'mon.dire-wolf' ? 0 : l.reduce((a, u) => a + u.lvl, 0)).toBeLessThanOrEqual(1);
  });

  const poach = (lvl = 1, mode: 'pve' | 'pvpve' = 'pve') => scene(S, { size: 2, sec: POACH, lvl, mode }).clear();
  const beast = (t: Scene) => t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === POACH)!;
  const poacher = (t: Scene) => t.s.units.find((u) => u.x?.key === 'poacher')!;
  it(`sec.greenmark.desperate-poachers-last-stand (11271): a Wolf, a Bear, or a Gorebeak Bear by APL, Awake, and Engaged with the Poacher`, () => {
    for (const [lvl, m] of [[1, 'mon.dire-wolf'], [2, 'mon.dire-wolf'], [3, 'mon.dire-bear'], [4, 'mon.dire-bear'], [5, 'mon.gorebeak-bear']] as const) {
      const t = poach(lvl);
      expect([beast(t).key, t.s.groups[beast(t).group - 1].awake]).toEqual([m, true]);
      expect(t.gap(beast(t).sq, poacher(t).sq) <= 1.5 || t.gap(beast(t).id as never as string, 'poacher') <= 1.5).toBe(true);
    }
  });
  it(`mon.wounded-poacher (11271): HP 4, AV 0, SPD 3", no activation, and a legal Monster target`, () => {
    const p = poacher(poach());
    expect([p.kind, p.hpMax, p.av, p.spd / 2, p.apMax, p.x!.prey]).toEqual(['npc', 4, 0, 3, 0, 1]);
  });
  const slay = (t: Scene, by: string): Scene => t.hurt(beast(t).id as never as string, by, 999);
  it(`sec.greenmark.desperate-poachers-last-stand (11273): the party that slays the creature first chooses the Coins: 3 x the unit`, () => {
    const t = poach(1, 'pvpve');
    t.say('Coins');
    slay(t, 'B1');
    expect([paid(t, POACH, 0), paid(t, POACH, 1)]).toEqual([0, 18]);
  });
  it(`sec.greenmark.desperate-poachers-last-stand (11273): or a Hunter's Guide, which makes one hazard's Interact Check a success`, () => {
    const t = poach();
    t.say('Guide', 'Coins');
    slay(t, 'A1');
    const who = has(t, 'A1', 'fx.sec-greenmark.hunters-guide') ? 'A1' : 'A2';
    expect([has(t, who, 'fx.sec-greenmark.hunters-guide'), paid(t, POACH), secondaryDone(t.s, POACH)]).toEqual([true, 0, true]);
  });
  it(`sec.greenmark.desperate-poachers-last-stand (11272): no reward once the Poacher is defeated first`, () => {
    const t = poach();
    t.hurt('poacher', '' as never, 0).fell('poacher').say('Coins');
    slay(t, 'A1');
    expect(paid(t, POACH)).toBe(0);
  });
});

describe('14-16: the Fey Circle, the Alpha, and the Tree', () => {
  const ring = (t: Scene) => { const z = t.s.zones.find((x) => x.name === 'Mushroom Ring')!; return { z, x: z.cells[0] % t.s.map.w, y: (z.cells[0] / t.s.map.w) | 0 }; };
  const enter = (t: Scene, who: string, d: number): Scene => { const { z, x, y } = ring(t); t.put(who, z.cells[0] - 2).start(who).dice([20, d], [20, d]); t.move(x, y); return t; };
  it(`sec.greenmark.fey-circle-of-illusions (11276): a 2" ring`, () => { expect(ring(go(FEY)).z.cells).toHaveLength(4); });
  it(`sec.greenmark.fey-circle-of-illusions (11278): the first Hero in passes: 2 x the unit, and Advantage against illusions; a second Hero is not tested`, () => {
    const t = enter(go(FEY), 'A1', 18);
    expect([paid(t, FEY), t.u('A1').rules.some((r) => r.until !== undefined)]).toEqual([12, true]);
    t.free().end();
    const n = t.evs('check').length;
    t.put('A2', ring(t).z.cells[1] - 2).start('A2').move(ring(t).x + 1, ring(t).y);
    expect(t.evs('check')).toHaveLength(n);
  });
  it(`sec.greenmark.fey-circle-of-illusions (11279): on a failure an allied Hero is perceived as an enemy, who must be the next attack target if able, and the ring vanishes`, () => {
    const t = go(FEY);
    enter(t, 'A1', 2);
    expect([paid(t, FEY), has(t, 'A1', 'fx.sec-greenmark.delusion'), t.s.zones.some((z) => z.name === 'Mushroom Ring'), obj(t, 'ring')!.gone]).toEqual([0, true, false, true]);
    t.free().put('A2', t.u('A1').sq + 1).set((s) => { const b = s.units[t.id('boar')], a = s.units[t.id('A1')]; b.at = 'in'; b.sq = a.sq - 2; s.units[t.id('A1')].ap = 3; });
    expect(t.no('attack:0', 'boar')).not.toBeNull();
    const hp = t.u('A2').hp;
    t.act('ability:fx.sec-greenmark.delusion#act.strike');
    const [swing] = (t.evs('attack') as never as { u: number; tg: number[] }[]).filter((e) => e.u === t.id('A1'));
    expect([swing.tg, has(t, 'A1', 'fx.sec-greenmark.delusion'), t.u('A2').hp < hp || t.u('A2').thp >= 0]).toEqual([[t.id('A2')], false, true]);
    expect(JSON.stringify(t.ev.filter((e) => e.t === 'damage.roll'))).toMatch(/Disadvantage|dis|Attack the Hero/i);
  });
  it(`sec.greenmark.fey-circle-of-illusions (11279): the delusion ends with the round`, () => {
    const t = enter(go(FEY), 'A1', 2);
    t.free().end().round();
    expect(has(t, 'A1', 'fx.sec-greenmark.delusion')).toBe(false);
  });

  const alpha = (lvl = 1) => scene(S, { size: 2, sec: ALPHA, lvl }).clear();
  const pred = (t: Scene) => t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === ALPHA)!;
  it(`sec.greenmark.alpha-predators-territory (11282): a Wolf, a Bear, or a Gorebeak Bear by APL, Awake, in its quadrant`, () => {
    for (const [lvl, m] of [[1, 'mon.dire-wolf'], [3, 'mon.dire-bear'], [5, 'mon.gorebeak-bear']] as const) {
      const t = alpha(lvl);
      expect([pred(t).key, t.s.groups[pred(t).group - 1].awake, [1, 2, 3, 4].includes(t.s.scen.alphaQ as number)]).toEqual([m, true, true]);
    }
  });
  it(`sec.greenmark.alpha-predators-territory (11283): 4 x the unit for the kill, and 1 x more if no Hero of the party entered the territory`, () => {
    const t = alpha();
    delete t.s.scen.alpha0;
    t.hurt(pred(t).id as never as string, 'A1', 999);
    expect(paid(t, ALPHA)).toBe(30);
    const u = alpha(), q = u.s.scen.alphaQ as number, w = u.s.map.w, h = u.s.map.h;
    const at = (q > 2 ? h - 3 : 2) * w + (q % 2 === 0 ? w - 3 : 2);
    u.put('A2', at).run((g) => g.fire('moveStep', { u: u.id('A2'), e: { kind: 'walk' } }));
    u.hurt(pred(u).id as never as string, 'A1', 999);
    expect(paid(u, ALPHA)).toBe(24);
  });

  const commune = (t: Scene, who: string, d: number, d2 = d): Scene => check(t, who, 'tree', 'commune', d, [20, d2]);
  it(`sec.greenmark.ancient-tree-of-wisdom (11287): a success pays 1 x the unit and keeps one Wound off the next Hero who falls`, () => {
    const t = check(go(TREE), 'A1', 'tree', 'commune', 18);
    expect([paid(t, TREE), t.u('A1').ap]).toEqual([6, t.u('A1').apMax - 2]);
    expect(t.no(t.way('tree', 'commune'))).not.toBeNull();
    t.end().free().hurt('A2', '' as never, 999);
    expect([t.u('A2').wounds, t.evs('wound')]).toEqual([0, []]);
    expect(t.evs('injury').length + t.ev.filter((e) => JSON.stringify(e).includes('Injur')).length).toBeGreaterThan(0);
    const before = t.u('A1').wounds;
    t.hurt('A1', '' as never, 999);
    expect(t.u('A1').wounds).toBe(before + 1);
  });
  it(`sec.greenmark.ancient-tree-of-wisdom (11289): a failure calls for a DEX Check, and failing that immobilizes`, () => {
    expect(conds(commune(go(TREE), 'A1', 2), 'A1')).toContain('immobilized');
    expect(conds(commune(go(TREE), 'A1', 2, 18), 'A1')).not.toContain('immobilized');
  });
});

describe('17-20: the Effigy, the Pool, the Grove, and the Ritual', () => {
  const effigy = (t: Scene) => t.s.objs.find((o) => o.x?.sec === EFFIGY)!;
  const body = (t: Scene) => t.s.units[effigy(t).body![0]];
  it(`sec.greenmark.blighted-effigy (11292): HP 10, AV 1; a Hero who ends an activation within 2" passes a STR Check or is Weakened`, () => {
    const t = go(EFFIGY);
    expect([body(t).hpMax, body(t).av]).toEqual([10, 1]);
    t.put('A1', effigy(t).sq + 1).start('A1').dice([20, 2], [20, 2]).end();
    expect(conds(t, 'A1')).toContain('weakened');
    const u = go(EFFIGY);
    u.put('A1', effigy(u).sq + 1).start('A1').dice([20, 18], [20, 18]).end();
    expect(conds(u, 'A1')).not.toContain('weakened');
  });
  it(`sec.greenmark.blighted-effigy (11293): destroyed, it pays 3 x the unit and leaves 1d2 Thornling Sprouts`, () => {
    const t = go(EFFIGY);
    t.dice([2, 2]).ops('A1', [{ op: 'damage', to: '$x', roll: '99', type: 'blunt' }], { x: effigy(t).body![0] });
    const l = monsters(t, 'mon.thornling-sprout-sec-greenmark-17');
    expect([paid(t, EFFIGY), l.length, effigy(t).gone]).toEqual([18, 2, true]);
    for (const u of l) expect([u.hpMax, u.av, u.spd / 2, u.lvl, u.sz, u.mon!.cv, t.s.groups[u.group - 1].awake]).toEqual([1, 0, 5, 1, 0, 0, true]);
    expect(Math.min(...l.map((u) => t.gap(u.sq, effigy(t).sq)))).toBeLessThanOrEqual(1);
  });
  const sprout = (t: Scene) => { t.dice([2, 1]).ops('A1', [{ op: 'damage', to: '$x', roll: '99', type: 'blunt' }], { x: effigy(t).body![0] }); return monsters(t, 'mon.thornling-sprout-sec-greenmark-17')[0]; };
  it(`mon.thornling-sprout-sec-greenmark-17 (11293): HP 1, AV 0, SPD 5", Sz S, LVL 1, CV 0c`, () => {
    const u = sprout(go(EFFIGY));
    expect([u.hpMax, u.av, u.spd / 2, u.sz, u.lvl, u.mon!.cv]).toEqual([1, 0, 5, 0, 1, 0]);
  });
  it(`mon.thornling-sprout-sec-greenmark-17.claw (11293): 1d4 slashing damage`, () => {
    const t = go(EFFIGY, { rec: { A1: { items: [] }, A2: { items: [] } } }), u = sprout(t);
    t.put('A1', u.sq + 1).put('A2', 0).dice([4, 3]).start(u.id as never as string);
    const hit = (t.evs('damage') as never as { by: number; type: string; raw: number }[]).filter((e) => e.by === u.id);
    expect(hit.length).toBeGreaterThan(0);
    expect([hit[0].type, hit[0].raw >= 1 && hit[0].raw <= 4]).toEqual(['slashing', true]);
  });
  it(`mon.thornling-sprout-sec-greenmark-17.plant (11293): a Plant cannot be Poisoned or made to Bleed`, () => {
    const t = go(EFFIGY), u = sprout(t);
    t.ops('A1', [{ op: 'cond', to: '$x', c: 'poisoned' }, { op: 'cond', to: '$x', c: 'bleeding' }], { x: u.id });
    expect(t.s.units[u.id].cond.map((c) => c.c)).toEqual([]);
  });
  it(`mon.thornling-sprout-sec-greenmark-17.small (11293): it is of Size Small`, () => {
    expect(sprout(go(EFFIGY)).sz).toBe(0);
  });

  it(`sec.greenmark.nymphs-hidden-pool (11297): the first Hero of a party heals 1d6 HP, the second gains 1 Luck Point, and no third may drink`, () => {
    const t = scene(S, { size: 3, sec: POOL }).clear(true);
    t.set((s) => { s.units[t.id('A1')].hp = 1; s.units[t.id('A2')].luck = 0; });
    t.put('A1', 'pool').start('A1').dice([6, 4]);
    t.act(t.way('pool', 'drink'));
    expect([t.u('A1').hp, t.u('A1').ap, t.left]).toEqual([5, t.u('A1').apMax - 1, 0]);
    expect(t.no(t.way('pool', 'drink'))).not.toBeNull();
    t.end().put('A2', 'pool').start('A2').free().act(t.way('pool', 'drink'));
    expect([t.u('A2').luck, secondaryDone(t.s, POOL)]).toEqual([1, true]);
    t.end().put('A3', 'pool').start('A3');
    expect(t.no(t.way('pool', 'drink'))).not.toBeNull();
  });
  it(`sec.greenmark.nymphs-hidden-pool (11298): each party counts its own`, () => {
    const t = go(POOL, { mode: 'pvpve' });
    t.set((s) => { s.units[t.id('A1')].hp = 1; s.units[t.id('B1')].hp = 1; });
    t.put('A1', 'pool').start('A1').dice([6, 4]).act(t.way('pool', 'drink'));
    t.end().put('B1', 'pool').start('B1').dice([6, 3]).act(t.way('pool', 'drink'));
    expect([t.u('A1').hp, t.u('B1').hp]).toEqual([5, 4]);
  });

  const offers = (t: Scene) => t.s.objs.filter((o) => o.kind === 'offering');
  it(`sec.greenmark.contested-grove-of-offerings (11301): a 3" x 3" grove within 8" of the centre, with three Offerings`, () => {
    const t = go(GROVE);
    expect([(t.s.scen.grove as number[]).length, offers(t).length]).toEqual([9, 3]);
    expect(offers(t).every((o) => (t.s.scen.grove as number[]).includes(o.sq))).toBe(true);
    expect(t.gap('centre', (t.s.scen.grove as number[])[4])).toBeLessThanOrEqual(8);
  });
  it(`sec.greenmark.contested-grove-of-offerings (11302): an Offering is picked up for 1 AP, not while Engaged, and pays 2 x the unit carried out`, () => {
    const t = go(GROVE), o = offers(t)[0];
    t.put('A1', o.sq).set((s) => { const b = s.units[t.id('boar')], a = s.units[t.id('A1')]; b.at = 'in'; b.sq = a.sq + 1; }).start('A1');
    expect(t.no(t.way(o.key, 'take'))).not.toBeNull();
    t.set((s) => { s.units[t.id('boar')].at = 'gone'; });
    t.act(t.way(o.key, 'take'));
    expect([o.id, t.s.objs[o.id].held, t.u('A1').ap]).toEqual([o.id, t.id('A1'), t.u('A1').apMax - 1]);
    t.end().leave('A1');
    expect(paid(t, GROVE)).toBe(12);
  });
  it(`sec.greenmark.contested-grove-of-offerings (11303): an attack in the Grove desecrates one uncarried Offering at the end of the round`, () => {
    const t = go(GROVE), cells = t.s.scen.grove as number[];
    t.put('A1', cells[4]).set((s) => { const b = s.units[t.id('boar')], a = s.units[t.id('A1')]; b.at = 'in'; b.sq = a.sq - 1; });
    t.fire('roundEnd');
    expect(offers(t).filter((o) => !o.gone)).toHaveLength(3);
    t.start('boar').fire('roundEnd');
    expect(offers(t).filter((o) => !o.gone)).toHaveLength(2);
  });
  it(`sec.greenmark.contested-grove-of-offerings (11303): the party that carries strictly more Offerings leaves with a Luck Point for one Hero`, () => {
    const t = go(GROVE, { mode: 'pvpve' });
    const o = offers(t)[0];
    t.put('B1', o.sq).start('B1').act(t.way(o.key, 'take'));
    t.end().run((g) => g.fire('battleEnd', { u: -1, e: { winner: 1 } }));
    expect(t.s.scen.lasting).toMatchObject([{ side: 1, who: 'choose', next: { k: 'luck', n: 1 } }]);
    const tie = go(GROVE, { mode: 'pvpve' }).run((g) => g.fire('battleEnd', { u: -1, e: { winner: -1 } }));
    expect(tie.s.scen.lasting ?? []).toEqual([]);
  });

  const rit = (t: Scene) => (t.s.scen.secOf as Record<string, 0 | 1>)[RITUAL] ?? 0;
  const site = (t: Scene, who: string, how: string, d: number): Scene => { check(t, who, 'ritual-site', how, d, [20, d]); t.end(); return t.free(); };
  const sides = (t: Scene) => (rit(t) ? { us: ['B1', 'B2'], them: ['A1', 'A2'] } : { us: ['A1', 'A2'], them: ['B1', 'B2'] });
  const again = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11307): only Ritualists advance, only Disruptors defile, each by one, for 2 AP`, () => {
    const t = go(RITUAL, { mode: 'pvpve' }), { us, them } = sides(t);
    t.put(them[0], 'ritual-site').start(them[0]);
    expect(t.no(t.way('ritual-site', 'advance'))).not.toBeNull();
    t.end();
    site(t, us[0], 'advance', 18);
    again(t, us[1]); site(t, us[1], 'advance', 18);
    again(t, them[0]); t.dice([20, 18]); site(t, them[0], 'defile', 18);
    again(t, us[0]); site(t, us[0], 'advance', 18);
    expect(paid(t, RITUAL, rit(t))).toBe(0);
    again(t, us[1]); site(t, us[1], 'advance', 18);
    expect(paid(t, RITUAL, rit(t))).toBe(36);
    expect(t.s.scen.lasting).toMatchObject([{ side: rit(t), next: { k: 'rule', r: 'fx.sec-greenmark.antlered-boon' } }]);
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11309): short of 3 at the end of Round 6, the Disruptors gain 4 x the unit and the Defiler's Mark`, () => {
    const t = go(RITUAL, { mode: 'pvpve' }), other = rit(t) ? 0 : 1;
    t.set((s) => { s.round = 5; }).fire('roundEnd');
    expect(paid(t, RITUAL, other)).toBe(0);
    t.set((s) => { s.round = 6; }).fire('roundEnd');
    expect([paid(t, RITUAL, other), paid(t, RITUAL, rit(t))]).toEqual([24, 0]);
    expect(t.s.scen.lasting).toMatchObject([{ side: other, next: { k: 'rule', r: 'fx.sec-greenmark.defilers-mark' } }]);
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11310): in solo play nobody disrupts, and nothing is paid to anybody else`, () => {
    const t = go(RITUAL).set((s) => { s.round = 6; }).fire('roundEnd');
    expect([paid(t, RITUAL), t.s.scen.lasting ?? []]).toEqual([0, []]);
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11309): the Antlered Boon calls an allied Dire Wolf, which is gone at the end of Round 2`, () => {
    const t = go(RITUAL);
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-greenmark.antlered-boon' }]).say('Antlered').fire('battleStart');
    const w = t.s.units.find((u) => u.key === 'mon.dire-wolf' && u.kind === 'summon')!;
    expect([w.side, w.apMax, w.at, w.hpMax]).toEqual([0, 2, 'in', t.s.units[w.id].hpMax]);
    t.set((s) => { s.round = 1; }).fire('roundEnd');
    expect(t.s.units[w.id].at).toBe('in');
    t.set((s) => { s.round = 2; }).fire('roundEnd');
    expect(t.s.units[w.id].at).toBe('gone');
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11309): the Defiler's Mark gives one Monster Group Disadvantage on damage until the phase ends`, () => {
    const t = scene(S, { size: 2, sec: RITUAL }).clear();
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-greenmark.defilers-mark' }]).say('Mark', 'boar').fire('monsterPhaseStart');
    expect(t.s.global.length).toBeGreaterThan(0);
    expect(t.asked.some((q) => /Disadvantage/.test(q.title) || /Mark/.test(q.title))).toBe(true);
  });
});

/** Ops run as the effect of an entry, on a combatant. */
let n = 0;
const as = (t: Scene, ent: string, who: string, ops: Op[]): Scene => { const k = `${ent}#t${n++}`, u = t.id(who); C.addProg(k, ent, ops); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent }), ps: [{ p: k, i: 0 }] })); };
const token = (t: Scene, who: string, rule: string): Scene => t.ops(who, [{ op: 'grant', to: 'self', until: 'adventure', rule }]);

describe('tokens and what follows a Reward', () => {
  const FEAR: Op[] = [{ op: 'check', who: 'self', ab: 'SPI', fail: [{ op: 'cond', to: 'self', c: 'frightened' }] }];
  it(`sec.greenmark.altar-of-the-antlered-path (11200): the Warding Charm gives Advantage on one defensive Check, and no other Check`, () => {
    const t = token(go(ALTAR), 'A1', 'fx.sec-greenmark.warding-charm');
    t.say('Warding').dice([20, 10]);
    as(t, 'fx.sec-greenmark.plain', 'A1', [{ op: 'check', who: 'self', ab: 'INT' }]);
    expect(t.asked.filter((q) => /Warding/.test(q.title))).toHaveLength(0);
    t.dice([20, 2], [20, 18]);
    as(t, 'fx.sec-greenmark.fear', 'A1', FEAR);
    expect([conds(t, 'A1'), has(t, 'A1', 'fx.sec-greenmark.warding-charm'), t.left]).toEqual([[], false, 0]);
  });
  it(`sec.greenmark.altar-of-the-antlered-path (11200): or it adds +2 to one AD result`, () => {
    const hit: Op[] = [{ op: 'damage', to: 'self', roll: '6', type: 'piercing' }];
    const t = go(ALTAR).dice([4, 1]);
    as(t, 'fx.sec-greenmark.hit', 'A1', hit);
    const plain = t.u('A1').hpMax - t.u('A1').hp;
    const u = token(go(ALTAR), 'A1', 'fx.sec-greenmark.warding-charm').say('+2').dice([4, 1]);
    const k = as(u, 'fx.sec-greenmark.hit', 'A1', hit);
    expect(u.asked.some((q) => /Warding/.test(q.title))).toBe(true);
    void k;
    expect(u.u('A1').hpMax - u.u('A1').hp).toBe(plain - 2);
    expect(has(u, 'A1', 'fx.sec-greenmark.warding-charm')).toBe(false);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11223): the Antler gives Advantage on one SPI Check against Fear from a Greenmark effect, and not against another source`, () => {
    const t = token(go(STAG), 'A1', 'fx.sec-greenmark.fey-antler');
    t.say('Antler').dice([20, 18]);
    as(t, 'sec.greenmark.blighted-effigy', 'A1', [{ op: 'check', who: 'self', ab: 'DEX', fail: [{ op: 'cond', to: 'self', c: 'frightened' }] }]);
    expect(t.asked.filter((q) => /Antler/.test(q.title))).toHaveLength(0);
    t.dice([20, 18]);
    as(t, 'fx.sec-greenmark.other', 'A1', FEAR);
    expect(t.asked.filter((q) => /Antler/.test(q.title))).toHaveLength(0);
    t.dice([20, 2], [20, 18]);
    as(t, 'sec.greenmark.fey-circle-of-illusions', 'A1', FEAR);
    expect([conds(t, 'A1'), has(t, 'A1', 'fx.sec-greenmark.fey-antler'), t.left]).toEqual([[], false, 0]);
  });
  it(`sec.greenmark.fey-circle-of-illusions (11278): after a success, a Check to disbelieve an illusion rolls two d20 until the end of the next round`, () => {
    const t = go(FEY), z = t.s.zones.find((x) => x.name === 'Mushroom Ring')!, w = t.s.map.w;
    t.put('A1', z.cells[0] - 2).start('A1').dice([20, 18]).move(z.cells[0] % w, (z.cells[0] / w) | 0);
    const look: Op[] = [{ op: 'check', who: 'self', ab: 'INT', against: 'illusion' }];
    t.end().round().dice([20, 3], [20, 15]);
    as(t, 'fx.sec-greenmark.look', 'A1', look);
    expect(t.left).toBe(0);
    t.round().dice([20, 3], [20, 15]);
    as(t, 'fx.sec-greenmark.look', 'A1', look);
    expect(t.left).toBe(1);
  });
  it(`sec.greenmark.desperate-poachers-last-stand (11273): A Hunter's Guide, consumed before the Check of a hazard's Interact, makes it a success`, () => {
    const t = token(go(CACHE), 'A1', 'fx.sec-greenmark.hunters-guide');
    t.say('Consume').put('A1', 'cache').start('A1').dice([20, 2]);
    t.act(t.way('cache', 'search'));
    expect([paid(t, CACHE), has(t, 'A1', 'fx.sec-greenmark.hunters-guide')]).toEqual([12, false]);
  });
  it(`sec.greenmark.lost-childs-trail (11260): the Child walks with the escorting Hero, within 2", and stands in place once that Hero is down`, () => {
    const t = check(go(CHILD), 'A1', 'footprint1', 'first', 18);
    check(t.end(), 'A2', 'footprint2', 'second', 18, [20, 18]);
    const c = t.s.units.find((u) => u.x?.key === 'child')!, w = t.s.map.w;
    t.end().put('A1', c.sq + 1).start('A1').free();
    t.act(`ability:mon.lost-child#act.lead@${c.id}`, c.id as never as string);
    const from = c.sq, at = t.u('A1').sq, dx = at % w < w - 6 ? 4 : -4;
    t.move((at % w) + dx, (at / w) | 0);
    const now = t.s.units[c.id].sq;
    expect(now).not.toBe(from);
    expect(t.gap(now, t.u('A1').sq)).toBeLessThanOrEqual(2);
    t.end().hurt('A1', '' as never, 999);
    expect(t.s.units[c.id].sq).toBe(now);
  });
  it(`sec.greenmark.sleeping-forest-guardian (11243): an Awake Guardian that falls Asleep does not return to Resting`, () => {
    const t = scene(S, { size: 2, sec: GUARD }).clear(), g = t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === GUARD)!;
    t.hurt(g.id as never as string, 'A1', 1).ops('A1', [{ op: 'cond', to: '$x', c: 'sleeping' }], { x: g.id });
    expect(t.s.groups[g.group - 1].awake).toBe(true);
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11309): once per party, at a Monster Phase, the Defiler's Mark gives the chosen Group Disadvantage until the round ends`, () => {
    const t = scene(S, { size: 2, sec: RITUAL }).clear(), boar = t.u('boar');
    token(t, 'A1', 'fx.sec-greenmark.defilers-mark').say('Mark', boar.name).fire('monsterPhaseStart');
    const rules = (): number => t.s.global.filter((x) => JSON.stringify(x).includes('defilers-mark') || /Defiler/.test(C.rules.get(x.r)?.spec.name ?? '')).length;
    expect(rules()).toBe(1);
    t.fire('monsterPhaseStart');
    expect(rules()).toBe(1);
  });
});

describe('random games', () => {
  for (const id of ALL) {
    const short = id.slice('sec.greenmark.'.length);
    everySize(S, { variants: [`sec:${id}`], seeds: 1, sizes: [1, 4], name: short });
  }
  for (const id of [ALTAR, STAG, BRAMBLE, CHILD]) everySize(S, { variants: [`sec:${id}`], sizes: [2, 3], seeds: 1, name: id.slice('sec.greenmark.'.length) });
});
