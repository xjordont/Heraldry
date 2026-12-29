// The independent audit of consistency-1 in the scenarios: every text that says "moves within" (R-325, 1353 to 1355, 1359), and one roll for all (R-267).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { grid } from '../../src/engine/geom.ts';
import { placeAt } from '../../src/engine/place.ts';
import { TAG } from '../../src/engine/types.ts';

beforeAll(async () => { await load(); });

/** The squares under somebody. */
const body = (t: Scene, u: { sq: number; sz: number }): number[] => Array.from({ length: Math.max(1, u.sz) ** 2 }, (_, i) => u.sq + (i % Math.max(1, u.sz)) + Math.floor(i / Math.max(1, u.sz)) * t.s.map.w);

type Site = { scn: string; sec?: string; line: number; r: number; what: string; monster?: true };
const SITES: Site[] = [
  { scn: 'scn.ashlands-4', line: 12731, r: 1, what: 'Dust Hazard' },
  { scn: 'scn.sun-drowned-3', line: 14005, r: 1, what: 'Pressure Plate' },
  // 11219 is no longer one of them: a Signpost is sprung by a failed read, or by a Hero who ends their activation beside it (Q26).
  { scn: 'scn.ashlands-1', sec: 'sec.ashlands.restless-grave-spirit', line: 11358, r: 3, what: 'grave' },
  { scn: 'scn.undermarches-3', sec: 'sec.undermarches.spider-ambush-ledge-and-eggs', line: 11458, r: 2, what: 'sac1' },
  { scn: 'scn.undermarches-3', sec: 'sec.undermarches.predators-glowing-lure', line: 11510, r: 1, what: 'glow' },
  { scn: 'scn.pale-city-3', sec: 'sec.pale-city.frozen-skeleton-lair-entrance', line: 11609, r: 2, what: 'crack' },
  { scn: 'scn.pale-city-3', sec: 'sec.pale-city.territorial-tundra-wolf-pack', line: 11639, r: 6, what: 'den' },
  { scn: 'scn.sun-drowned-1', sec: 'sec.sun-drowned.glyph-of-the-burning-sun', line: 11783, r: 1, what: 'glyph' },
  { scn: 'scn.mire-1', sec: 'sec.mire.crocodiles-guarded-nest', line: 11852, r: 3, what: 'unit:mon.crocodile' },
  { scn: 'scn.mire-1', sec: 'sec.mire.glyph-of-a-thousand-bites', line: 11906, r: 1, what: 'glyph' },
  { scn: 'scn.mire-1', sec: 'sec.mire.marsh-gas-seep-and-ignition', line: 11910, r: 2, what: 'Gas Seep' },
  { scn: 'scn.greenmark-1', sec: 'sec.greenmark.sacred-deer-of-the-grove', line: 11224, r: 3, what: 'unit:mon.majestic-stag', monster: true },
];

describe('5. Moving within a distance (R-325, 1353 to 1355, 1359)', () => {
  for (const S of SITES) {
    const tag = `${S.sec ?? S.scn} (${S.line})`;
    const cellsOf = (t: Scene): number[] => S.what.startsWith('unit:') ? t.s.units.filter((u) => u.key === S.what.slice(5) && u.at === 'in').flatMap((u) => body(t, u)) : t.s.objs.filter((o) => !o.gone && o.held < 0 && (o.key === S.what || o.name === S.what)).flatMap((o) => o.cells ?? [o.sq]);
    /** The mover stands at the start of a straight way of open floor that begins and ends farther off and passes within the distance. */
    const place = (): { t: Scene; who: number; way: number[]; dir: number; mid: number } => {
      for (let seed = 1; seed < 40; seed++) {
        const t = scene(S.scn, { size: 2, seed, lvl: 1, ...(S.sec ? { sec: S.sec } : {}), rec: { A1: { items: [] }, A2: { items: [] } } });
        t.clear();
        const c = cellsOf(t), g = grid(t.s), w = t.s.map.w, h = t.s.map.h;
        if (!c.length) continue;
        let who = t.id('A1');
        const taken = (q: number): boolean => t.s.units.some((u) => u.at === 'in' && u.id !== who && body(t, u).includes(q)) || t.s.objs.some((x) => !x.gone && (x.cells ?? [x.sq]).includes(q));
        const free = (q: number): boolean => !g.type[q] && !g.elev[q] && !(g.tags[q] & (TAG.shallow | TAG.deep)) && !taken(q), d = (q: number): number => Math.min(...c.map((x) => t.gap(q, x)));
        for (let n = 3; n <= 2 * S.r + 3; n++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [dx, dy, dir] of [[1, 0, 3], [0, 1, 5]]) {
          if (x + dx * (n - 1) >= w || y + dy * (n - 1) >= h) continue;
          const way = Array.from({ length: n }, (_, i) => (y + dy * i) * w + x + dx * i), k = way.map(d);
          if (!way.every(free) || k[0] <= S.r || k[n - 1] <= S.r || Math.min(...k) > S.r) continue;
          if (S.monster) { const was = t.s.units.length; t.ops('', [{ op: 'arrive', key: 'aud', units: [{ m: 'mon.goblin' }], at: '$q', within: 3 }] as never, { q: placeAt(way[0]) }); who = was; t.set((s) => { s.units[was].sq = way[0]; }); } else t.put('A1', way[0]);
          if (S.what === 'Gas Seep') t.set((s) => { s.units[who].cond.push({ c: 'burning', src: -1, by: -1 } as never); });
          t.set((s) => { s.units[who].hp = s.units[who].hpMax = 200; });
          return { t: t.free(), who, way, dir, mid: way[k.indexOf(Math.min(...k))] };
        }
      }
      throw new Error(`no way past ${tag}`);
    };
    const state = (t: Scene): string => JSON.stringify([S.what === 'unit:mon.majestic-stag' ? cellsOf(t) : 0, t.s.objs.map((o) => [o.gone ?? false, o.x ?? null]), t.s.units.filter((u) => u.at === 'in').length, t.s.groups.map((g) => g.awake), t.s.scen]);
    it(`audit ${tag}: their own Shift past it, from outside to outside, counts, and a Push ${S.what === 'unit:mon.crocodile' ? 'does not, for it wakes them' : 'does as well'}`, () => {
      // RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count. Only a combatant's own Move or Shift counts for waking Monsters and for claiming an objective."
      const { t, who, way, dir } = place(), was = state(t);
      t.ops('', [{ op: 'push', to: '$x', d: way.length - 1, dir } as never], { x: who });
      expect([t.s.units[who].sq !== way[0], state(t) === was]).toEqual([true, S.what === 'unit:mon.crocodile']);
      const p = place(), then = state(p.t);
      p.t.stride(p.who, p.way.slice(1));
      expect(state(p.t)).not.toBe(then);
    });
    it(`audit ${tag}: a teleport does not count, over it or to within the distance (R-207)`, () => {
      const go = (to: 'far' | 'mid'): boolean => { const { t, who, way, mid } = place(), was = state(t); t.ops('', [{ op: 'teleport', who: '$x', d: 99, to: '$q' } as never], { x: who, q: placeAt(to === 'far' ? way[way.length - 1] : mid) }); expect(t.s.units[who].sq === way[0]).toBe(false); return state(t) !== was; };
      expect([go('far'), go('mid')]).toEqual([false, false]);
    });
  }
});

describe('8. One roll for all whom a hazard harms (R-267, 750)', () => {
  const go = (scn: string, sec: string, seed = 1): Scene => { const t = scene(scn, { size: 2, seed, lvl: 1, sec, rec: { A1: { items: [] }, A2: { items: [] } } }).clear(); return t.set((s) => { for (const w of ['A1', 'A2']) { const u = s.units[t.id(w)]; u.rules = []; u.hp = u.hpMax = 200; } }); };
  const W = (t: Scene): number => t.s.map.w;
  const obj = (t: Scene, k: string) => t.s.objs.find((o) => o.key === k && !o.gone);
  const open = (t: Scene, q: number): boolean => { const g = grid(t.s); return q >= 0 && q < W(t) * t.s.map.h && !g.type[q] && !t.s.units.some((u) => u.at === 'in' && body(t, u).includes(q)) && !t.s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q)); };
  const set = (t: Scene, who: string, q: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = q; u.z = grid(s).elev[q]; });
  const hits = (t: Scene): [string, number][] => (t.evs('damage') as unknown as { u: number; raw: number }[]).map((e) => [e.u === t.id('A1') ? 'A1' : e.u === t.id('A2') ? 'A2' : 'other', e.raw]);
  const prone = (t: Scene, who: string): boolean => t.u(who).cond.some((c) => c.c === 'prone');
  it('audit sec.ashlands.rigged-offering-urn (11349): 1d6 for the interactor, and one 1d4 for every other combatant within 1"', () => {
    for (let seed = 1; seed < 40; seed++) {
      const t = go('scn.ashlands-1', 'sec.ashlands.rigged-offering-urn', seed), q = obj(t, 'urn')!.sq, l = [1, -1, W(t), -W(t)].map((d) => q + d).filter((x) => open(t, x) && grid(t.s).elev[x] === grid(t.s).elev[q]);
      if (l.length < 3) continue;
      t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.dire-wolf' }], at: '$q', within: 9 }] as never, { q: placeAt(l[2]) });
      const m = t.s.units.at(-1)!;
      t.set((s) => { s.units[m.id].sq = l[2]; s.units[m.id].z = grid(s).elev[l[2]]; });
      set(t, 'A1', l[0]); set(t, 'A2', l[1]).start('A1').dice([20, 1], [6, 6], [4, 2]).act(t.way('urn', 'neutralize'));
      expect([hits(t).sort(), t.left]).toEqual([[['A1', 6], ['A2', 2], ['other', 2]], 0]);
      return;
    }
    throw new Error('no room');
  });
  it('audit sec.undermarches.ancient-cave-hazard-swinging-log (11492): two on the line behind the wire share one 2d6, and both fall Prone', () => {
    for (let seed = 1; seed < 40; seed++) {
      const t = go('scn.undermarches-3', 'sec.undermarches.ancient-cave-hazard-swinging-log', seed), o = obj(t, 'wire')!, l = o.cells ?? [o.sq];
      if (l.length < 2) continue;
      const d = l[1] - l[0] === 1 ? W(t) : 1;
      if (![l[0] - d, l[0] + 2 * d].every((q) => open(t, q))) continue;
      set(t, 'A1', l[0] - d); set(t, 'A2', l[0] + 2 * d).dice([20, 1], [20, 1], [6, 3], [6, 4]);
      t.run((g) => { const u = g.s.units[t.id('A1')], was = u.sq; u.sq = l[0]; g.fire('moveStep', { u: u.id, e: { trail: [was, l[0]], kind: 'walk' } }); });
      expect([hits(t).sort(), prone(t, 'A1'), prone(t, 'A2'), t.left]).toEqual([[['A1', 7], ['A2', 7]], true, true, 0]);
      return;
    }
    throw new Error('no room');
  });
  it('audit sec.undermarches.sulphur-pool-and-geyser (11505): two in the Line share one 1d8, and whoever passes the DEX Check has nothing of it and is not Pushed', () => {
    const run = (pass: boolean): void => {
      const t = go('scn.undermarches-3', 'sec.undermarches.sulphur-pool-and-geyser'), q = obj(t, 'vent')!.sq, w = W(t);
      const [d, die] = ([[1, 3], [-1, 7], [-w, 1], [w, 5]] as const).find(([x]) => [1, 2, 3, 4].every((i) => open(t, q + x * i)))!;
      set(t, 'A1', q + 3 * d); set(t, 'A2', q + d).dice([6, 2], [8, die], [20, pass ? 20 : 1], [20, 1], [8, 5]);
      t.run((g) => { g.s.opts.script!.push({ d: 2, r: 1, why: 'direction' }, { d: 2, r: 1, why: 'direction' }); g.fire('monsterPhaseStart', { u: -1 }); });
      expect([hits(t).sort(), t.u('A1').sq, t.u('A2').sq]).toEqual(pass ? [[['A2', 5]], q + 3 * d, q + 2 * d] : [[['A1', 5], ['A2', 5]], q + 4 * d, q + 2 * d]);
    };
    run(false); run(true);
  });
  it('audit sec.undermarches.rumbling-forewarning-of-collapse (11555): two under the ceiling share one 1d10', () => {
    const t = go('scn.undermarches-3', 'sec.undermarches.rumbling-forewarning-of-collapse').until(2).set((s) => { s.global = s.global.filter((x) => x.r.includes('rumbling')); });
    t.dice([20, 19], [20, 1]).round().free();
    const l = t.s.scen.fall as unknown as number[];
    set(t, 'A1', l[0]); set(t, 'A2', l[1]);
    const n = hits(t).length;
    t.dice([20, 1], [20, 1], [10, 7]).fire('monsterPhaseStart');
    expect([hits(t).slice(n).sort(), t.left]).toEqual([[['A1', 7], ['A2', 7]], 0]);
  });
  it('audit sec.sun-drowned.glyph-of-the-burning-sun (11783): one 1d10 for those who fail, who alone become Weakened', () => {
    const t = go('scn.sun-drowned-1', 'sec.sun-drowned.glyph-of-the-burning-sun'), q = obj(t, 'glyph')!.sq, w = W(t), d = [1, -1, w, -w].find((x) => [1, 2, 3].every((i) => open(t, q + x * i)))!;
    set(t, 'A2', q + 3 * d); set(t, 'A1', q + 2 * d).dice([20, 1], [20, 1], [10, 6]).stride('A1', [q + d]);
    expect([hits(t).sort(), ['A1', 'A2'].map((x) => t.u(x).cond.some((c) => c.c === 'weakened')), t.left]).toEqual([[['A1', 6], ['A2', 6]], [true, true], 0]);
  });
});

describe('Placed adjacent, with every adjacent square taken (11037)', () => {
  for (const [sec, what, line] of [['sec.undermarches.spider-ambush-ledge-and-eggs', 'sac1', 11458], ['sec.undermarches.predators-glowing-lure', 'glow', 11510]] as const)
    it(`audit ${sec} (${line}, 11037): the Widow comes at once to the nearest legal space within 2"`, () => {
      for (let seed = 1; seed < 60; seed++) {
        const t = scene('scn.undermarches-3', { size: 2, seed, lvl: 1, sec, rec: { A1: { items: [] }, A2: { items: [] } } }).clear(), o = t.s.objs.find((x) => x.key === what)!, w = t.s.map.w, was = t.s.units.length;
        const ok = (x: number): boolean => x >= 0 && x < w * t.s.map.h && !grid(t.s).type[x] && !t.s.units.some((u) => u.at === 'in' && u.sq === x), d = [1, -1, w, -w].find((x) => [1, 2, 3].every((i) => ok(o.sq + x * i)));
        if (!d) continue;
        // The Hero comes to 1" from it. Every square around them is taken, and one 2" away is free.
        const q = o.sq + d, ring = [1, -1, w, -w, w + 1, w - 1, 1 - w, -w - 1].map((x) => q + x).filter((x) => x !== o.sq);
        const go = (full: boolean): number => {
          const x = scene('scn.undermarches-3', { size: 2, seed, lvl: 1, sec, rec: { A1: { items: [] }, A2: { items: [] } } }).clear().set((s) => { s.units[t.id('A1')].sq = q; if (full) { s.patches.push({ id: 9998, name: 'full', type: 3, cells: [...ring, o.sq] } as never); s.terrKey = `${s.terrKey}x` as never; } });
          x.run((g) => g.fire('enters', { u: x.id('A1'), e: { trail: [q + d, q], kind: 'walk' } }));
          return x.s.units.slice(was).filter((u) => u.at === 'in').length;
        };
        expect([go(false), go(true)]).toEqual([1, 1]);
        return;
      }
      throw new Error('no room');
    });
});
