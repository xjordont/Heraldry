// What the audit c1 found: whoever is carried over the ground touches it, whoever is in the air above does not, and lands in it (1359, 1325, R-327), and what a rule says of an arrival holds for a late one (11037).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); });
const sit = (t: Scene, q: number, up = 0): Scene => t.set((s) => { Object.assign(s.units[t.id('A1')], { sq: q, at: 'in', z: grid(s).elev[q] + up, hp: 60, hpMax: 60 }); });
const shove = (t: Scene, d: number): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir: 3 } as never], { x: t.id('A1') });
/** Bare ground around a square, with nobody on it. */
const flat = (t: Scene, q: number): Scene => t.set((s) => { const w = s.map.w, type = s.map.type.slice(), tags = s.map.tags.slice(), elev = s.map.elev.slice(); for (let i = 0; i < type.length; i++) if (Math.abs(i % w - q % w) <= 6 && Math.abs(((i / w) | 0) - ((q / w) | 0)) <= 6) { type[i] = 0; tags[i] = 0; elev[i] = 0; } s.map = { ...s.map, type, tags, elev }; s.patches = []; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; s.terrKey = `b2${q}`; });
const drop = (t: Scene, q: number): Scene => t.run((g) => { g.push('fall', { u: t.id('A1'), sq: q, z: grid(g.s).elev[q] + 8, by: -1 }); });
const wings = (t: Scene): Scene => t.set((s) => { s.units[t.id('A1')].ap = 4; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 6 }] } } as never]);
const flyTo = (t: Scene, q: number): Scene => t.run((g) => { const u = g.s.units[t.id('A1')]; g.push('move', { u: u.id, mode: 'fly', path: Array.from({ length: q - u.sq }, (_, i) => [u.sq + i + 1, 'f']), max: 24, move: 1 }); });

describe('Above a hazard of the ground, and into it (1325, 1359, R-327)', () => {
  const TAR = 'sec.mire.bubbling-tar-pit', LEECH = 'sec.mire.leech-infested-shallows', PLATE = 'sec.ashlands.pressure-plate-alarm';
  const zone = (sec: string, name: RegExp): [Scene, number, number] => { const t = go('scn.mire-1', sec), w = t.s.map.w, l = t.s.zones.find((z) => name.test(z.name))!.cells, q = Math.min(...l); flat(t, q); return [t, q, l.filter((c) => ((c / w) | 0) === ((q / w) | 0)).length]; };
  const hurt = (t: Scene): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === t.id('A1')).length;
  it(`b2 ${TAR} (11826): whoever flies over is not caught, whoever lands or falls in is, once, and so is whoever starts an activation in it, but not in the air above it`, () => {
    const ways: Record<string, (t: Scene, q: number, n: number) => unknown> = {
      over: (t, q, n) => flyTo(wings(sit(t, q - 1)), q + n), land: (t, q) => flyTo(wings(sit(t, q - 1)), q), fall: (t, q) => drop(sit(t, q, 8), q), aside: (t, q) => { sit(t, q - 1, 8); return drop(t, q); },
      start: (t, q) => sit(t, q).start('A1'), hover: (t, q) => sit(t, q, 8).start('A1'),
    };
    const got = Object.fromEntries(Object.entries(ways).map(([k, f]) => { const [t, q, n] = zone(TAR, /Tar Pit/); f(t, q, n); return [k, [hurt(t), t.u('A1').cond.some((c) => c.c === 'immobilized')]]; }));
    expect(got).toEqual({ over: [0, false], land: [1, true], fall: [1, true], aside: [1, true], start: [1, true], hover: [0, false] });
  });
  it(`b2 ${LEECH} (11806): whoever flies over gains no leeches, and whoever lands or falls in, or is pushed through, does`, () => {
    const got = (f: (t: Scene, q: number, n: number) => unknown): boolean => { const [t, q, n] = zone(LEECH, /Leech/); f(t, q, n); return Number(t.u('A1').x?.leeches ?? 0) > 0; };
    expect([got((t, q, n) => flyTo(wings(sit(t, q - 1)), q + n)), got((t, q) => flyTo(wings(sit(t, q - 1)), q)), got((t, q) => drop(sit(t, q, 8), q)), got((t, q, n) => shove(sit(t, q - 1), n + 1))]).toEqual([false, true, true, true]);
  });
  it(`b2 ${PLATE} (11337): one Push across a plate sounds it and wakes who rests within 10", a flight over it does not, a landing and a fall on it do, and a plate sounds once`, () => {
    const run = (f: (t: Scene, q: number) => unknown): [number, boolean] => { const t = go('scn.ashlands-1', PLATE), q = t.obj('plate1').sq; flat(t, q); f(t, q); return [Number(t.s.scen.ashAlarm ?? 0), !t.s.objs.some((o) => o.key === 'plate1' && !o.gone)]; };
    expect([run((t, q) => shove(sit(t, q - 1), 3)), run((t, q) => flyTo(wings(sit(t, q - 1)), q + 2)), run((t, q) => flyTo(wings(sit(t, q - 1)), q)), run((t, q) => drop(sit(t, q, 8), q))]).toEqual([[1, true], [0, false], [1, true], [1, true]]);
    const t = go('scn.ashlands-1', PLATE), q = t.obj('plate1').sq; flat(t, q);
    t.ops('', [{ op: 'arrive', key: 'x', awake: false, units: [{ m: 'mon.kobold' }], at: 'obj:plate1', within: 3 }]);
    t.set((s) => { s.units.at(-1)!.sq = q + 4 * s.map.w; });
    const g = () => t.s.groups.find((x) => x.x?.sent === 'x')!.awake;
    expect(g()).toBe(false);
    shove(sit(t, q - 1), 2);
    expect(g()).toBe(true);
    const n = t.evs('note').filter((e) => /sounds the alarm/.test(String((e as unknown as { text?: string }).text))).length;
    shove(sit(t, q - 1), 2);
    expect([n, t.evs('note').filter((e) => /sounds the alarm/.test(String((e as unknown as { text?: string }).text))).length]).toEqual([1, 1]);
  });
});

describe('Late arrivals (11037)', () => {
  it('b2 sec.ashlands.restless-grave-spirit (11358): by APL one Corpse, one Spectre, or two, and with one party alone they are hostile to it as any Monster is', () => {
    const come = (lvl: number, mode?: 'pvpve'): unknown[] => {
      const t = go('scn.ashlands-1', 'sec.ashlands.restless-grave-spirit', { lvl, ...(mode ? { mode, rec: {} } : {}) }), was = t.s.units.length, q = t.obj('grave').sq; flat(t, q);
      t.run((g) => { g.push('place', { u: t.id('A1'), sq: q + 2, k: 'teleport' }); });
      const l = t.s.units.slice(was).filter((u) => u.kind === 'monster' && u.at === 'in');
      return [l.map((u) => u.key), t.s.groups[l[0].group - 1].mild ?? null];
    };
    expect([come(1), come(3), come(6), come(3, 'pvpve')]).toEqual([[['mon.possessed-corpse'], null], [['mon.spectre'], null], [['mon.spectre', 'mon.spectre'], null], [['mon.spectre'], ['', 'all']]]);
  });
  it('b2 sec.pale-city.territorial-tundra-wolf-pack (11638, 11639): at APL 5 the Hound is the Alpha and pays 4 x the unit, and a Wolf that waited with it pays nothing', () => {
    const PACK = 'sec.pale-city.territorial-tundra-wolf-pack', t = go('scn.pale-city-1', PACK, { lvl: 5 }), den = t.obj('den').sq;
    const g = grid(t.s), at = Array.from(g.type.keys()).find((c) => !g.type[c] && t.gap(c, den) >= 5 && t.gap(c, den) <= 6)!;
    const wall = (on: boolean): Scene => t.set((s) => { s.patches = on ? [...s.patches, { id: s.nextId++, name: 'b2', type: 2, cells: Array.from({ length: s.map.w * s.map.h }, (_, i) => i).filter((i) => t.gap(i, den) <= 4.5) } as never] : s.patches.filter((p) => p.name !== 'b2'); s.terrKey += 'b2'; });
    const l = () => t.s.units.filter((u) => /tundra-wolf|blackfire/.test(u.key ?? '') && u.at === 'in');
    wall(true).free().run((x) => { x.push('place', { u: t.id('A1'), sq: at, k: 'teleport' }); });
    expect(l()).toHaveLength(0);
    wall(false).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect(l().map((u) => u.key)[0]).toBe('mon.blackfire-hound');
    const paid = (): number => ((t.s.parties[0]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === PACK).reduce((n, c) => n + c.n, 0), wolves = l().slice(1);
    expect(wolves.length).toBeGreaterThan(0);
    t.fell(wolves[0].name, 'A1'); expect(paid()).toBe(0);
    t.fell(l().find((u) => /blackfire/.test(u.key ?? ''))!.name, 'A1');
    // 4 x (2 + 4 x 5).
    expect(paid()).toBe(88);
  });
});

describe('More areas of the ground (1325, 1359, R-327)', () => {
  const checks = (t: Scene): number => t.evs('check').filter((e) => (e as unknown as { u: number }).u === t.id('A1')).length, hurt = (t: Scene): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === t.id('A1')).length;
  type Make = () => [Scene, number, number];
  /** How often it takes hold of whoever crosses it from the west, or is there, each time on a new board. `q` is its first square, and `n` the width. */
  const tally = (make: Make, n_: (t: Scene) => number): Record<string, number> => {
    const ways: Record<string, (t: Scene, q: number, n: number) => unknown> = {
      over: (t, q, n) => flyTo(wings(sit(t, q - 1)), q + n), above: (t, q, n) => shove(sit(wings(t), q - 1, 8), n + 1), port: (t, q, n) => t.run((g) => { g.push('place', { u: t.id('A1'), sq: q + n, k: 'teleport' }); }),
      land: (t, q) => flyTo(wings(sit(t, q - 1)), q), fall: (t, q) => drop(sit(t, q, 8), q), push: (t, q, n) => shove(sit(t, q - 1), n + 1),
      off: (t, q) => { t.set((s) => { const elev = s.map.elev.slice(); elev[q - 1] = 8; s.map = { ...s.map, elev }; s.terrKey += 'off'; }); shove(sit(t, q - 1), 1); },
      hover: (t, q) => sit(wings(t), q, 8).start('A1').end(), stay: (t, q) => sit(t, q).start('A1').end(),
    };
    return Object.fromEntries(Object.entries(ways).map(([k, f]) => { const [t, q, n] = make(); f(t, q, n); return [k, n_(t)]; }));
  };
  const sec = (scn: string, id: string, name: RegExp): Make => () => { const t = go(scn, id), w = t.s.map.w, l = t.s.zones.find((z) => name.test(z.name))!.cells, q = Math.min(...l); return [flat(t, q), q, l.filter((c) => ((c / w) | 0) === ((q / w) | 0)).length]; };
  const laid = (rule: string): Make => () => { const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q).ops('', [{ op: 'zone', at: '$q', shape: { rect: [3, 3] }, name: 'b2', until: 'adventure', rule } as never], { q: placeAt(q) }); const l = t.s.zones.find((z) => z.name === 'b2')!.cells, r = Math.min(...l); return [t, r, 3]; };
  const once = { over: 0, above: 0, port: 0, land: 1, fall: 1, push: 1, off: 1 };
  it('b2 sec.undermarches.cavern-fungus-grove-hazard-and-boon (11467): the Check is for whoever is in the Grove, once for each way in, and not for whoever is above it or ends an activation there', () => {
    expect(tally(sec('scn.undermarches-3', 'sec.undermarches.cavern-fungus-grove-hazard-and-boon', /Fungus Grove/), checks)).toEqual({ ...once, hover: 0, stay: 1 });
  });
  it('b2 sec.mire.whispering-willows-of-despair (11900): the Check is for whoever is among the Willows, once for each way in, and not for whoever is above them or ends an activation there', () => {
    expect(tally(sec('scn.mire-1', 'sec.mire.whispering-willows-of-despair', /Willows/), checks)).toEqual({ ...once, hover: 0, stay: 1 });
  });
  it('b2 scn.greenmark-4.webbed-sections-movement-penalty (12289): the web asks whoever is in it, once for each way in, and not whoever is above it or ends an activation there', () => {
    expect(tally(laid('fx.scn-greenmark-2.web'), checks)).toEqual({ ...once, hover: 0, stay: 1 });
  });
  it('b2 scn.ashlands-3.shifting-terrain-and-hidden-treasure (12658): the minor hazard hurts the next Hero who treads on it, and one above it leaves it unspent', () => {
    const make = laid('fx.scn-ashlands-2.sand'), left: boolean[] = [];
    expect(tally(make, (t) => { left.push(t.s.zones.some((z) => z.name === 'b2')); return hurt(t); })).toEqual({ ...once, hover: 0, stay: 0 });
    // Spent on a landing, a fall, a Push across, and a Push off a ledge into it.
    expect(left).toEqual([true, true, true, false, false, false, false, true, true]);
  });
});
