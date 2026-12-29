// What RC532 changed in the scenarios and Secondary Objectives. Every expected value comes from the quoted sentence.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C } from '../kit.ts';
import { compile, type ECtx } from '../../src/engine/expr.ts';
import { openSrc } from '../../src/engine/flow.ts';
import { mods } from '../../src/engine/query.ts';
import { G2, unseen } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { canRevive } from '../../src/scenarios/judge.ts';

beforeAll(async () => {
  for (const k of ['sec-ashlands', 'sec-pale-city', 'sec-greenmark', 'sec-undermarches', 'sec-sun-drowned', 'scn-ashlands-2', 'scn-mire-1', 'scn-pale-city-1', 'weather-2']) await load(k);
});
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const here = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key && !o.gone) ?? null;
/** Has this party Advantage on its next Initiative roll? */
const ahead = (t: Scene, side: 0 | 1): boolean => t.s.units.some((u) => u.side === side && u.kind === 'hero' && mods(t.s, 'custom', u.id, { e: { k: 'initAdv', side } }).length > 0);
/** Nobody has a face-down marker left to look at. */
const allKnown = (t: Scene): Scene => t.set((s) => { for (const o of s.objs) if (o.known) o.known = [0, 1] as never; });
const ask = (t: Scene, what: string, self = 0): unknown => compile(what)({ s: t.s, self, tgt: self, by: self, own: self, it: self, v: {}, e: {} } as unknown as ECtx);
const xy = (t: Scene, q: number): [number, number] => [q % t.s.map.w, (q / t.s.map.w) | 0];
/** Flat, empty ground of 21" x 9" around the middle of the map; returns its centre. */
const lawn = (t: Scene): number => {
  const w = t.s.map.w, c = (t.s.map.h >> 1) * w + (w >> 1);
  t.set((s) => {
    s.patches.push({ id: 9997, cells: Array.from({ length: 21 * 9 }, (_, i) => c + (i % 21) - 10 + (((i / 21) | 0) - 4) * w), name: 'Lawn', type: 0, clearTags: 0xffff, elev: 0 } as never);
    s.terrKey = `${s.terrKey}p` as never;
    for (const u of s.units) if (u.at === 'in' && u.kind !== 'thing') { u.sq = u.id; u.z = 0; }
  });
  return c;
};

describe('looking at markers', () => {
  it('sec.ashlands.oracle-heads-cryptic-clue (11462): with no face-down marker to look at, the party gains Advantage on its next Initiative roll', () => {
    // "If there is none, that party gains Advantage on its next Initiative roll instead."
    const id = 'sec.ashlands.oracle-heads-cryptic-clue', t = allKnown(scene('scn.ashlands-1', { size: 2, sec: id }).clear(true));
    expect(ahead(t, 0)).toBe(false);
    t.use('A1', 'oracle', 'ask');
    expect([ahead(t, 0), paid(t, id)]).toEqual([true, 6]);
  });
  it('sec.pale-city.oracles-frozen-scrying-shard (11718): the same for the Shard, and nothing on a failure', () => {
    const id = 'sec.pale-city.oracles-frozen-scrying-shard';
    for (const [d, won] of [[19, true], [2, false]] as const) {
      const t = allKnown(scene('scn.pale-city-1', { size: 2, sec: id }).clear(true));
      t.put('A1', 'scrying').start('A1').dice([20, d], ...(won ? [] : [[4, 1] as [number, number]])).act(t.way('scrying', 'gaze'));
      expect([ahead(t, 0), paid(t, id) > 0]).toEqual([won, won]);
    }
  });
});

describe('Secondary Objectives', () => {
  it('sec.greenmark.sacred-deer-of-the-grove (1505): a Monster that is pushed to within 3" of the Stag drives it off', () => {
    // "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it."
    for (const [from, flees] of [[4, true], [6, false]] as const) {
      const t = scene('scn.greenmark-1', { size: 2, sec: 'sec.greenmark.sacred-deer-of-the-grove' }).clear(true), c = lawn(t), m = t.s.units.find((u) => u.kind === 'monster')!.id;
      t.set((s) => { s.units[t.id('stag')].sq = c - 3; const u = s.units[m]; u.at = 'in'; u.sq = c - 3 + from; });
      t.ops('A1', [{ op: 'push', to: '$x', d: 1, dir: '7' }] as never, { x: m });
      expect(t.u('stag').sq !== c - 3, `${from}"`).toBe(flees);
    }
  });
  it('sec.greenmark.sleeping-forest-guardian (11341): the check at the start of the Monster Phase neither wakes the Guardian nor calls for a roll', () => {
    const id = 'sec.greenmark.sleeping-forest-guardian', t = scene('scn.greenmark-1', { size: 2, sec: id }).clear(), c = lawn(t), g = t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === id)!;
    t.set((s) => { const u = s.units[g.id]; u.at = 'in'; u.sq = c; s.units[t.id('A1')].sq = c + 3; });
    // No die is scripted: a roll would stop the test.
    t.dice().round();
    expect([t.s.groups[g.group - 1].awake, t.gap(t.u('A1').sq, t.s.units[g.id].sq)]).toEqual([false, 3]);
  });
  it('sec.undermarches.unstable-rock-bridge-hazard (11547): whoever stands on the section that crumbles passes a DEX Check, or suffers 1d6 blunt damage and is Prone', () => {
    // "A combatant on it must pass a DEX Check or suffer 1d6 blunt damage and become Prone; then move them to the nearest legal space."
    for (const [d, hurt] of [[20, false], [1, true]] as const) {
      const t = scene('scn.undermarches-3', { size: 2, sec: 'sec.undermarches.unstable-rock-bridge-hazard', rec: { A1: { items: [] } } }).clear(true), o = here(t, 'bridge')!, q = o.cells![1];
      t.set((s) => { const u = s.units[t.id('A1')]; u.sq = q; u.z = G2(s).elev[q]; u.av = 0; });
      const hp = t.u('A1').hp;
      t.dice([6, 2], [3, 2], [20, d], ...(hurt ? [[6, 4] as [number, number]] : [])).hurt(o.body![0] as never, 'A2', 5);
      expect([hp - t.u('A1').hp, t.u('A1').cond.some((x) => x.c === 'prone'), t.u('A1').sq === q, t.left]).toEqual([hurt ? 4 : 0, hurt, false, 0]);
    }
  });
  it('sec.undermarches.subterranean-spring-of-vigour (11562) and sec.sun-drowned.shimmering-oasis (11794): one drink for each Hero who starts the adventure, up to 4', () => {
    const drinks = (S: string, o: SceneOpts): unknown => ask(scene(S, o), "fn('drinks')");
    expect([1, 2, 3, 4].map((size) => drinks('scn.undermarches-3', { size }))).toEqual([1, 2, 3, 4]);
    expect([1, 2, 3].map((size) => drinks('scn.undermarches-3', { size, mode: 'pvpve' }))).toEqual([2, 4, 4]);
    // Whoever falls afterwards changes nothing.
    expect(ask(scene('scn.undermarches-3', { size: 3 }).fell('A1'), "fn('drinks')")).toBe(3);
  });
  it('sec.undermarches.chasm-echoes-of-warning (11625): the caller\'s party alone is ahead at the next Initiative roll', () => {
    const t = scene('scn.undermarches-3', { size: 2, mode: 'pvpve', sec: 'sec.undermarches.chasm-echoes-of-warning' }).clear(true);
    t.use('B1', 'echo', 'shout');
    expect([ahead(t, 0), ahead(t, 1)]).toEqual([false, true]);
  });
  it('sec.pale-city.precarious-icicle-formation (11665): when Heroes of both parties are hurt, a die names the party that is paid', () => {
    const id = 'sec.pale-city.precarious-icicle-formation';
    for (const pays of [1, 2] as const) {
      const t = scene('scn.pale-city-1', { size: 1, mode: 'pvpve', sec: id }).clear(true), [a, b] = (t.s.scen.sites as Record<string, number[]>).line;
      t.set((s) => { for (const [w, q] of [['A1', a], ['B1', b]] as const) { const u = s.units[t.id(w)]; u.sq = q; u.z = G2(s).elev[q]; u.items = []; u.weapons = []; u.av = 0; } });
      // A failed Check for each Hero, the 1d10 for both, and the party.
      t.dice([20, 2], [20, 2], [10, 3], [2, pays, 'which party']).run((g) => { const src = openSrc(g, { k: 'ability', by: t.id('A1'), ent: 'test.blast', v: { tags: ['explosion'] } }); g.fire('resolved', { u: t.id('A1'), src: src.id, e: { cells: [a] } }); });
      expect([t.left, paid(t, id, 0), paid(t, id, 1)]).toEqual([0, pays === 1 ? 12 : 0, pays === 2 ? 12 : 0]);
    }
  });
});

describe('scenarios and Weather', () => {
  it('scn.ashlands-4 (12792): when the Greater Cache is first picked up, only it still counts as the Primary Objective', () => {
    const t = scene('scn.ashlands-4', { mode: 'pvpve', size: 2 }).clear(true), prim = (): number => t.s.objs.filter((o) => o.kind === 'cache' && o.x?.primary !== false).length;
    const take = (who: string, face: string): void => { const o = t.s.objs.find((x) => x.kind === 'cache' && x.secret === face && x.held < 0 && !x.gone)!; t.set((s) => { s.units[t.id(who)].ap = 4; }).use(who, o.key, 'take'); t.end(); };
    const all = prim();
    take('B1', 'Lesser');
    expect([all, prim()]).toEqual([3, 3]);
    take('A1', 'Greater');
    expect([prim(), t.s.objs.find((o) => o.secret === 'Greater')!.x?.primary !== false]).toEqual([1, true]);
  });
  it('scn.mire-1.murky-water (14409): "A Giant Leech Swarm in the Barrow\'s water can be seen only from within 1"."', () => {
    const t = scene('scn.mire-1', { size: 1 }), sw = t.s.units.find((u) => u.key === 'mon.giant-leech-swarm')!, w = t.s.map.w, g = G2(t.s);
    // A row of water in the Barrow, 4" long.
    const wet = [...g.type.keys()].filter((q) => !g.type[q] && !!(g.tags[q] & TAG.shallow)), inside = new Set(wet.filter((q) => { t.set((s) => { const u = s.units[sw.id]; u.at = 'in'; u.sq = q; }); return ask(t, "terrain(self, 'indoors')", sw.id); }));
    const a = [...inside].find((q) => q % w < w - 4 && [1, 2, 3].every((d) => inside.has(q + d)))!;
    expect(a).toBeDefined();
    const seen = (d: number): boolean => { t.set((s) => { for (const u of s.units) if (u.at === 'in') u.sq = u.id; const h = s.units[t.id('A1')], l = s.units[sw.id]; h.sq = a; l.at = 'in'; l.sq = a + d; }); return unseen(t.s, t.u('A1'), t.s.units[sw.id]) === null; };
    expect([1, 2, 3].map(seen)).toEqual([true, false, false]);
  });
  it('wea.pale-city.biting-wind-chill (12081): "When a combatant becomes Prone on Slippery Terrain of ice, snow, or frost, the Slide in 2.9.5 is 3" instead of 2"."', () => {
    for (const [wea, d] of [['wea.pale-city.biting-wind-chill', 3], ['', 2]] as const) {
      const t = scene('scn.pale-city-1', { size: 2, ...(wea ? { wea } : {}) }).clear(true), c = lawn(t), w = t.s.map.w;
      t.set((s) => { s.patches.push({ id: 9999, cells: Array.from({ length: 17 * 5 }, (_, i) => c + (i % 17) - 8 + (((i / 17) | 0) - 2) * w), name: 'Ice', type: 0, addTags: TAG.natural | TAG.slippery, elev: 0 } as never); s.terrKey = `${s.terrKey}i` as never; s.units[t.id('A1')].sq = c; });
      expect(ask(t, "terrain(self, 'slippery')", t.id('A1'))).toBe(true);
      t.free().run((g) => { addCond(g, g.s.units[t.id('A1')], 'prone', {}); });
      const [x, y] = xy(t, t.u('A1').sq), [p, q] = xy(t, c);
      expect(Math.max(Math.abs(x - p), Math.abs(y - q)), wea || 'no Weather').toBe(d);
    }
  });
});

describe('Slippery Ground of the Laboratory (13623)', () => {
  it('scn.pale-city-2.slippery-ground (13623): "Heroes make the Slippery Terrain Check in 2.9.5 once during each Move action", indoors as well', () => {
    for (const indoors of [true, false]) {
      const t = scene('scn.pale-city-2', { size: 1 }).clear(true), c = lawn(t), w = t.s.map.w;
      t.set((s) => { s.patches.push({ id: 9999, cells: Array.from({ length: 17 * 5 }, (_, i) => c + (i % 17) - 8 + (((i / 17) | 0) - 2) * w), name: 'Ice', type: 0, addTags: TAG.natural | TAG.slippery | (indoors ? TAG.indoors : 0), elev: 0 } as never); s.terrKey = `${s.terrKey}i` as never; for (const o of s.objs) if (!o.cells) o.sq = w * (s.map.h - 1); s.units[t.id('A1')].sq = c - 4; });
      expect(ask(t, "terrain(self, 'indoors')", t.id('A1'))).toBe(indoors);
      const checks = (): number => t.evs('check').filter((e) => JSON.stringify(e).includes('Slippery')).length, [x, y] = xy(t, c), was = checks();
      t.start('A1').dice([20, 20]).move(x - 2, y);
      expect([checks() - was, t.left]).toEqual([1, 0]);
      t.dice([20, 20]).move(x, y);
      expect([checks() - was, t.left]).toEqual([2, 0]);
    }
  });
});

describe('who can still revive', () => {
  it('rule.10-6 (11111): "not met while an ally still on the battlefield can revive one of them"', () => {
    const t = scene('scn.greenmark-1', { size: 2 }).clear().fell('A1');
    // A Hero without a healing act cannot; an ally with one can, unless they are down as well.
    t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.rules = []; u.items = []; } });
    expect(canRevive(t.s, 0)).toBe(false);
    C.addRule('fx.rc532.mend', 'fx.rc532.mend', { name: 'Mend', acts: [{ id: 'go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 1 }], do: [{ op: 'heal', to: 't0', n: '1' }] }] } as never);
    t.set((s) => { s.units[t.id('A2')].rules = [{ r: 'fx.rc532.mend', own: t.id('A2') } as never]; });
    expect([canRevive(t.s, 0), canRevive(t.s, 1)]).toEqual([true, false]);
    t.set((s) => { s.units[t.id('A2')].hp = 0; });
    expect(canRevive(t.s, 0)).toBe(false);
  });
  it('rule.10-6 (14939): with one Hero down and the other gone, the adventure goes on while a Summon can revive, and is lost when they fall', () => {
    // "every allied Hero is Defeated, and no ally still on the battlefield can revive one of them"
    if (!C.rules.has('fx.rc532.mend')) C.addRule('fx.rc532.mend', 'fx.rc532.mend', { name: 'Mend', acts: [{ id: 'go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 1 }], do: [{ op: 'heal', to: 't0', n: '1' }] }] } as never);
    const t = scene('scn.greenmark-1', { size: 2 }).clear(), m = t.s.units.find((u) => u.kind === 'monster')!.id;
    t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.rules = []; u.items = []; } const u = s.units[m]; u.kind = 'summon'; u.side = 0; u.at = 'in'; u.rules = [{ r: 'fx.rc532.mend', own: m } as never]; });
    t.fell('A1').set((s) => { s.units[t.id('A2')].at = 'dead'; s.units[t.id('A2')].hp = 0; }).judge();
    expect([t.u('A1').at, t.end_ ?? null]).toEqual(['in', null]);
    t.set((s) => { s.units[m].hp = 0; s.units[m].at = 'gone'; }).judge();
    expect(t.end_).toMatchObject({ winner: -1 });
  });
});
