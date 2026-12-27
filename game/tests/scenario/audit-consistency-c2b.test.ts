// The second audit of consistency-b2: over the ground and into it (1325, 1359, R-327), and what comes late (11037).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import SD3 from '../../src/scenarios/scn-sun-drowned-3.scn.ts';
import { CORE_PROGS } from '../../src/engine/corefx.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); for (const u of s.units) if (u.kind === 'hero') u.hp = u.hpMax = 60; /* No objective marker blocks the way (1333). */ for (const o of s.objs) (o.x ??= {}).pass = true; });
const sit = (t: Scene, id: number, q: number, up = 0): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] + up }); });
const shove = (t: Scene, id: number, d: number, dir = 3): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: id });
const port = (t: Scene, id: number, sq: number): Scene => t.run((g) => { g.push('place', { u: id, sq, k: 'teleport' }); });
/** Bare ground around a square with nobody on it, and some squares of it raised, in half inches. */
const flat = (t: Scene, q: number, high: number[] = [], up = 8): Scene => t.set((s) => { const w = s.map.w, type = s.map.type.slice(), tags = s.map.tags.slice(), elev = s.map.elev.slice(); for (let i = 0; i < type.length; i++) if (Math.abs(i % w - q % w) <= 7 && Math.abs(((i / w) | 0) - ((q / w) | 0)) <= 7) { type[i] = 0; tags[i] = 0; elev[i] = high.includes(i) ? up : 0; } s.map = { ...s.map, type, tags, elev }; s.patches = []; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; s.terrKey = `c2${q}:${high.join()}`; });
const wings = (t: Scene): Scene => t.set((s) => { s.units[t.id('A1')].ap = 4; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 12 }] } } as never]);
const flyTo = (t: Scene, q: number): Scene => t.run((g) => { const u = g.s.units[t.id('A1')]; g.push('move', { u: u.id, mode: 'fly', path: Array.from({ length: q - u.sq }, (_, i) => [u.sq + i + 1, 'f']), max: 48, move: 1 }); });
const enlist = (t: Scene, m: string, n: number, at: string): number[] => { const was = t.s.units.length; t.ops('', [{ op: 'arrive', key: `c2${m}`, units: [{ m, n }], at, within: 9 } as never]); return t.s.units.slice(was).filter((u) => u.key === m).map((u) => u.id); };
const burns = (t: Scene, id: number): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === id).length;
const held = (t: Scene, id: number): boolean => t.s.units[id].cond.some((c) => c.c === 'immobilized');
const F = (t: Scene): Record<string, unknown> => t.s.scen as unknown as Record<string, unknown>;
const zone = (scn: string, sec: string, name: RegExp, o: SceneOpts = {}): [Scene, number, number, number[]] => { const t = go(scn, sec, o), w = t.s.map.w, l = t.s.zones.find((z) => name.test(z.name))!.cells, q = Math.min(...l); flat(t, q); return [t, q, l.filter((c) => ((c / w) | 0) === ((q / w) | 0)).length, l]; };
const paid = (t: Scene, id: string, side = 0): number => ((t.s.parties[side as 0]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);


const checks = (t: Scene): number => t.evs('check').filter((e) => (e as unknown as { u: number }).u === t.id('A1') && !/Jump|Climb/.test(String((e as unknown as { why?: string }).why))).length;
const hop = (t: Scene, q: number): Scene => t.run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: [[q, 'j']], max: 48, move: 1 }); });
type Make = () => [Scene, number, number, number[]];
const site = (scn: string, sec: string, name: RegExp): Make => () => zone(scn, sec, name);
const laid = (rule: string, w = 3): Make => () => { const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q).ops('', [{ op: 'zone', at: '$q', shape: { rect: [w, w] }, name: 'c2', until: 'adventure', ...(/sand/.test(rule) ? { hazard: true } : {}), rule } as never], { q: placeAt(q) }); const l = t.s.zones.find((z) => z.name === 'c2')!.cells, r = Math.min(...l); return [t, r, w, l]; };
const FUNGUS = 'sec.undermarches.cavern-fungus-grove-hazard-and-boon', WILLOW = 'sec.mire.whispering-willows-of-despair', TAR = 'sec.mire.bubbling-tar-pit', WEB = 'scn.greenmark-4.webbed-sections-movement-penalty', SAND = 'scn.ashlands-3.shifting-terrain-and-hidden-treasure';
const hits = (t: Scene): number => checks(t) + burns(t, t.id('A1'));
const DIE: Record<string, [number, number]> = { [FUNGUS]: [20, 19], [WILLOW]: [20, 19], [TAR]: [4, 1], [WEB]: [20, 19], [SAND]: [4, 1] };
const AREAS: [string, number, Make, (t: Scene) => number][] = [
  [FUNGUS, 11467, site('scn.undermarches-3', FUNGUS, /Fungus Grove/), checks], [WILLOW, 11900, site('scn.mire-1', WILLOW, /Willows/), checks], [TAR, 11826, site('scn.mire-1', TAR, /Tar Pit/), (t) => burns(t, t.id('A1'))],
  [WEB, 12289, laid('fx.scn-greenmark-2.web'), checks], [SAND, 12658, laid('fx.scn-ashlands-2.sand'), (t) => burns(t, t.id('A1'))],
];

for (const [id, line, make, n] of AREAS) describe(id, () => {
  it(`c2b ${id} (${line}, 1409): a Jump over it does not enter it, a Jump into it does once, and a teleport into it does once`, () => {
    const a = make(); a[0].dice([20, 19]); hop(sit(a[0], a[0].id('A1'), a[1] - 1), a[1] + a[2]);
    const b = make(); b[0].dice([20, 19], DIE[id], DIE[id]); hop(sit(b[0], b[0].id('A1'), b[1] - 1), b[1]);
    const c = make(); port(sit(c[0], c[0].id('A1'), c[1] - 1), c[0].id('A1'), c[1]);
    expect([a[0].u('A1').sq - a[1], n(a[0]), b[0].u('A1').sq - b[1], n(b[0]), n(c[0])]).toEqual([a[2], 0, 0, 1, 1]);
  });
  it(`c2b ${id} (${line}, 1405): a failed Jump over it leaves them before it, untouched`, () => {
    const [t, q, w] = make(); t.dice([20, 1], DIE[id]); hop(sit(t, t.id('A1'), q - 1), q + w);
    expect([t.u('A1').sq - q, n(t)]).toEqual([-1, 0]);
  });
  it(`c2b ${id} (${line}): a walk in, on through it, and out again is one entry, and a second walk in is another`, () => {
    const [t, q, w] = make(); t.set((s) => { s.units[t.id('A1')].ap = 4; });
    const go2 = (from: number, d: number, m: number) => { t.set((s) => { const u = s.units[t.id('A1')]; u.cond = []; u.sq = from; }); t.run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: Array.from({ length: m }, (_, i) => [from + (i + 1) * d, 'w']), max: 48, move: 1 }); }); };
    sit(t, t.id('A1'), q - 1); go2(q - 1, 1, 1); const one = n(t); if (id !== FUNGUS) go2(q, 1, w); const two = n(t); if (id !== FUNGUS && id !== SAND) go2(q + w, -1, 1);
    expect([one, two, n(t)]).toEqual([1, 1, id === FUNGUS || id === SAND ? 1 : 2]);
  });
});

describe('Dangerous Terrain made during play (905, 1325)', () => {
  const by = (make: Make): Record<string, number> => Object.fromEntries(['over', 'above', 'land', 'push'].map((how) => { const [t, q, w] = make(), id = t.id('A1'); sit(wings(t), id, q - 1, how === 'above' ? 6 : 0).free(); if (how === 'over') flyTo(t, q + w); else if (how === 'land') flyTo(t, q); else shove(t, id, w + 1); return [how, burns(t, id)]; }));
  const RIGHT = { over: 0, above: 0, land: 1, push: 1 };
  it('c2b rule.elemental-spill (5433): the hazard of the spill does not hurt whoever is in the air above it', () => {
    expect(by(() => {
      const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q);
      t.ops('', [{ ...CORE_PROGS['core.spill.fire'][0], at: '$q', shape: { rect: [3, 3] }, name: 'c2' } as never], { q: placeAt(q) });
      const c = t.s.zones.find((z) => z.name === 'c2')!.cells; return [t, Math.min(...c), 3, c];
    })).toEqual(RIGHT);
  });
  it('c2b rule.2-9-4 (905, 836): a feature of the map with a hazard does not hurt whoever is pushed through the air above it', () => {
    expect(by(() => {
      const t = go('scn.mire-1', 'none'), w = t.s.map.w, q = 18 * w + 18, cells = [q, q + 1, q + 2]; flat(t, q);
      t.set((s) => { const tags = s.map.tags.slice(), feat = new Int16Array(s.map.feat); for (const c of cells) { tags[c] |= 4; feat[c] = s.map.features.length; } s.map = { ...s.map, tags, feat, features: [...s.map.features, { id: 'c2fire', name: 'Fire', cells, hazard: { roll: '1d6', type: 'fire' } } as never] }; s.terrKey += 'fire'; });
      return [t, q, 3, cells];
    })).toEqual(RIGHT);
  });
});

it(`c2b ${WEB} (12275, 12289): in the ravine, under a web across a rise of 1", a push down from one part of it to another is not an entry`, () => {
  const t = go('scn.greenmark-4', 'none'), w = t.s.map.w, g = grid(t.s), id = t.id('A1');
  for (const u of t.s.units) if (u.kind !== 'thing' && u.id !== id) u.at = 'gone';
  const q = Array.from(g.type.keys()).find((c) => c % w > 3 && c % w < w - 4 && c > 3 * w && c < g.type.length - 4 * w && g.elev[c] === 0 && g.elev[c + 1] === -2 && [c - 1, c, c + 1, c + 2].every((x) => !g.type[x]))!;
  // The area of Web Barrage: Aura 2" around somebody.
  t.ops('', [{ op: 'zone', at: '$q', shape: { rect: [5, 5] }, name: 'c2', until: 'adventure', rule: 'fx.scn-greenmark-2.web' } as never], { q: placeAt(q) });
  shove(sit(t, id, q), id, 1);
  const l = t.s.zones.find((z) => z.name === 'c2')!.cells;
  expect([t.u('A1').sq - q, l.includes(q), l.includes(q + 1), t.evs('fall').length]).toEqual([1, true, true, 1]);
  expect(checks(t)).toBe(0);
});

describe('What two objectives place (11037)', () => {
  const GRAVE = 'sec.ashlands.restless-grave-spirit', PACK = 'sec.pale-city.territorial-tundra-wolf-pack';
  const here = (t: Scene, was: number): string[] => t.s.units.slice(was).filter((u) => u.kind === 'monster' && u.at === 'in').map((u) => u.key!).sort();
  const pass = (t: Scene, from: number, n: number): Scene => { sit(t, t.id('A1'), from); return t.run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: Array.from({ length: n }, (_, i) => [from + i + 1, 'w']), max: 60, move: 1 }); }); };
  it(`c2b ${GRAVE} (11358): at each edge of the APL bands the right spirits, Awake, adjacent to the Hero, once; a Monster near the Grave raises none`, () => {
    const got = [1, 2, 3, 5, 6].map((lvl) => {
      const t = go('scn.ashlands-1', GRAVE, { lvl }), q = t.obj('grave').sq; flat(t, q);
      const m = enlist(t, 'mon.kobold', 1, 'obj:grave')[0]; t.stepIn(m, q + 4).stepIn(m, q + 1); // R-207 (owner): an own Shift
      const none = t.s.scen.ashSpirit ?? 0; t.set((s) => { s.units[m].at = 'gone'; });
      const was = t.s.units.length; t.stepIn('A1', q + 2); const l = here(t, was), at = t.u('A1').sq;
      const near = t.s.units.slice(was).every((u) => t.gap(u.sq, at) <= 1.5 && t.s.groups[u.group - 1].awake);
      t.stepIn('A2', q - 2);
      return [none, l.map((k) => k.slice(4)).join(), near, here(t, was).length === l.length];
    });
    const C = 'possessed-corpse', S = 'spectre';
    expect(got).toEqual([[0, C, true, true], [0, C, true, true], [0, S, true, true], [0, S, true, true], [0, `${S},${S}`, true, true]]);
  });
  it(`c2b ${PACK} (11639): at each edge of the APL bands the right pack, Awake, once; 6 1/2" away nothing, and to walk by within 6" is enough`, () => {
    const got = [1, 2, 3, 4, 5].map((lvl) => {
      const t = go('scn.pale-city-1', PACK, { lvl }), den = t.obj('den').sq, w = t.s.map.w; flat(t, den);
      const all = Array.from({ length: w * t.s.map.h }, (_, i) => i), was = t.s.units.length;
      const out = all.find((c) => !grid(t.s).type[c] && t.gap(c, den) > 6 && t.gap(c, den) <= 7)!, into = all.find((c) => !grid(t.s).type[c] && t.gap(c, den) > 5 && t.gap(c, den) <= 6)!;
      t.stepIn('A1', out); const far = here(t, was).length;
      t.stepIn('A1', into); const l = here(t, was);
      const near = t.s.units.slice(was).every((u) => t.gap(u.sq, den) <= 3 && t.s.groups[u.group - 1].awake);
      t.stepIn('A2', all.find((c) => c !== into && !grid(t.s).type[c] && t.gap(c, den) > 5 && t.gap(c, den) <= 6)!);
      return [far, l.filter((k) => /hound/.test(k)).length, l.filter((k) => /wolf/.test(k)).length, near, here(t, was).length === l.length];
    });
    expect(got.slice(0, 4)).toEqual([[0, 0, 1, true, true], [0, 0, 1, true, true], [0, 1, 0, true, true], [0, 1, 0, true, true]]);
    expect([got[4][0], got[4][1], got[4][3], got[4][4]]).toEqual([0, 1, true, true]);
    expect([1, 2]).toContain(got[4][2]);
  });
  it(`c2b ${PACK} (11638): the party that defeats the Alpha is paid, whoever's Hero drew the pack, and it is paid once`, () => {
    const t = go('scn.pale-city-1', PACK, { mode: 'pvpve', rec: {}, lvl: 1 }), den = t.obj('den').sq; flat(t, den);
    const was = t.s.units.length, at = Array.from({ length: t.s.map.w * t.s.map.h }, (_, i) => i).find((c) => !grid(t.s).type[c] && t.gap(c, den) > 5 && t.gap(c, den) <= 6)!;
    t.stepIn('A1', at); // R-207 (owner): an own Shift
    const [a] = t.s.units.slice(was);
    expect([a.key, (a.mon as { noCv?: boolean }).noCv ?? false]).toEqual(['mon.tundra-wolf', false]);
    t.fell(a.name, 'B1');
    // 4 x (2 + 4 x 1).
    expect([paid(t, PACK, 0), paid(t, PACK, 1)]).toEqual([0, 24]);
  });
  it(`c2b ${GRAVE} (11358, 1359): a walk that only passes within 3" raises it, at the first square that is near enough`, () => {
    const t = go('scn.ashlands-1', GRAVE), q = t.obj('grave').sq, w = t.s.map.w; flat(t, q);
    const row = q + 3 * w < t.s.map.type.length ? q + 3 * w : q - 3 * w, was = t.s.units.length;
    pass(t.free(), row - 6, 12);
    expect(here(t, was)).toEqual(['mon.possessed-corpse']);
    expect(t.s.scen.ashSpirit).toBe(1);
  });
});

describe('Who wins when nobody has escaped (12015, R-332)', () => {
  const give = (t: Scene, side: 0 | 1, n: number, kind: string): void => { t.set((s) => { (s.parties[side]!.coins as unknown[]).push({ n, why: 'x', kind, banked: false }); }); };
  const out = (t: Scene, who: string): Scene => t.set((s) => { s.units[t.id(who)].at = 'escaped'; });
  const last = (t: Scene): Scene => { t.set((s) => { s.round = t.j.def.rounds; }); t.round(); return t; };
  for (const id of ['scn.pale-city-1', 'scn.pale-city-2', 'scn.ashlands-3', 'scn.sun-drowned-3']) it(`c2b ${id} (12015): every Hero Defeated, the richer party wins and is paid nothing more; with one out on each side the richer of the two wins`, () => {
    const t = scene(id, { mode: 'pvpve', size: 2 }).clear(true); give(t, 0, 6, 'cv'); give(t, 1, 30, 'cv');
    for (const h of ['A1', 'A2', 'B1', 'B2']) if (!t.end_) t.fell(h);
    if (!t.end_) last(t);
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win', coins: [6, 30] });
    const u = scene(id, { mode: 'pvpve', size: 2 }).clear(true); give(u, 0, 30, 'cv'); give(u, 1, 6, 'cv'); out(u, 'A1'); out(u, 'B1'); if (!u.end_) last(u);
    expect(u.end_).toMatchObject({ winner: 0, grade: 'win' });
    // 12667: the bonus of 2 x the unit is for the party that escapes.
    expect((u.end_!.coins as number[])[0] - 30).toBe(id === 'scn.ashlands-3' ? 2 * u.j.coin : 0);
  });
});

describe('Areas that do count for whoever flies, by their own text', () => {
  const across = (make: Make, n: (t: Scene) => number): number => { const [t, q, w] = make(), id = t.id('A1'); sit(wings(t), id, q - 1).free(); flyTo(t, q + w); return n(t); };
  it('c2b mon.bound-cinder-lord.cinder-wall (14193): what lets somebody cross the Cinder Wall, flight included, lets them take 1d8 fire damage once in the round', () => {
    // As the Cinder Lord lays it.
    const l = Object.entries(SD3.specs as Record<string, unknown>).find(([k]) => k.endsWith('.cinder-wall'))![1] as { acts: { do: { rule: unknown }[] }[] }, WALL = l.acts[0].do[0].rule;
    expect(across(() => {
      const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q);
      t.ops('', [{ op: 'zone', at: '$q', shape: { rect: [3, 3] }, name: 'c2', until: 'roundEnd', rule: WALL } as never], { q: placeAt(q) });
      const c = t.s.zones.find((z) => z.name === 'c2')!.cells; return [t, Math.min(...c), 3, c];
    }, (t) => burns(t, t.id('A1')))).toBe(1);
  });
  it('c2b scn.ashlands-4.dust-hazards (12731, 955, R-325): to fly within 1" of the marker is to move within 1" of it, and springs it once', () => {
    const t = go('scn.ashlands-4', 'none', { }), o = t.obj('dh1'), q = o.sq; flat(t, q);
    sit(wings(t), t.id('A1'), q - 3).free(); flyTo(t, q + 3);
    expect([checks(t), t.s.objs.some((x) => x.key === 'dh1' && !x.gone)]).toEqual([1, false]);
  });
});

it('c2b scn.greenmark-3.bandit-reinforcements (12223, 11037): a Bandit who had to wait for room is placed touching that edge too', () => {
  const t = scene('scn.greenmark-3', { size: 2, lvl: 1 }), w = t.s.map.w, h = t.s.map.h, was = t.s.units.length;
  const all = Array.from({ length: w * h }, (_, i) => i), rim = (c: number): boolean => c < w || c >= w * (h - 1) || c % w === 0 || c % w === w - 1;
  const wall = (cells: number[]): Scene => t.set((s) => { s.patches = s.patches.filter((x) => x.name !== 'c2'); if (cells.length) s.patches.push({ id: s.nextId++, name: 'c2', type: 2, cells } as never); s.terrKey += 'c2'; });
  const l = () => t.s.units.slice(was).filter((u) => u.key === 'mon.bandit' && u.at === 'in');
  // Nowhere on the board but where somebody stands already.
  wall(all.filter((c) => !t.s.units.some((u) => u.at === 'in' && t.gap(u.sq, c) < 2))).set((s) => { s.round = 3; }).free().fire('roundEnd');
  const now = l().length;
  // Later there is room a little way in, and at the edge itself, but for its very middle.
  const mid = [w >> 1, (h - 1) * w + (w >> 1), (h >> 1) * w, (h >> 1) * w + w - 1];
  wall(all.filter((c) => mid.some((m) => t.gap(m, c) <= 1))).set((s) => { s.round = 4; }).fire('monsterPhaseEnd');
  expect(now).toBe(0);
  expect(l().length).toBeGreaterThan(0);
  expect(l().map((u) => rim(u.sq))).toEqual(l().map(() => true));
});
