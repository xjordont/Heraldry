// The audit of consistency-b2: over the ground and into it (1325, 1359, R-327), and what comes late (11037).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';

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

describe('The Tar Pit and the Shallows', () => {
  const TAR = 'sec.mire.bubbling-tar-pit', LEECH = 'sec.mire.leech-infested-shallows';
  it(`c2 ${TAR} (11826): pushed off a ledge into it, or teleported into it, they are caught once; teleported across, or walking off along its edge, they are not; a Monster is caught too`, () => {
    const run = (f: (t: Scene, q: number, n: number, id: number) => unknown, mon = false): [number, boolean] => { const [t, q, n] = zone('scn.mire-1', TAR, /Tar Pit/); const id = mon ? enlist(t, 'mon.lizardfolk-warrior', 1, 'obj:bone')[0] : t.id('A1'); flat(t, q); t.free(); f(t, q, n, id); return [burns(t, id), held(t, id)]; };
    expect(run((t, q, n, id) => { flat(t, q, [q - 1]); shove(sit(t, id, q - 1), id, 1); expect(t.s.units[id].sq).not.toBe(q - 1); })).toEqual([1, true]);
    expect(run((t, q, _n, id) => port(sit(t, id, q - 1), id, q))).toEqual([1, true]);
    expect(run((t, q, n, id) => port(sit(t, id, q - 1), id, q + n))).toEqual([0, false]);
    expect(run((t, q, n, id) => shove(sit(t, id, q - 1 - t.s.map.w), id, n + 1))).toEqual([0, false]);
    expect(run((t, q, _n, id) => shove(sit(t, id, q - 1), id, 1), true)).toEqual([1, true]);
  });
  it(`c2 ${TAR} (11826): 1 AP and a STR Check: a failure changes nothing but the AP, a success frees them and sets them on the nearest legal space outside`, () => {
    const [t, q, , l] = zone('scn.mire-1', TAR, /Tar Pit/), id = t.id('A1');
    sit(t, id, q).start('A1');
    expect(held(t, id)).toBe(true);
    const ap = t.u('A1').ap;
    t.dice([20, 1]).act('ability:fx.sec-mire.tarred#act.free');
    expect([held(t, id), t.u('A1').sq, t.u('A1').ap]).toEqual([true, q, ap - 1]);
    t.free().dice([20, 20], [2, 1]).act('ability:fx.sec-mire.tarred#act.free').free();
    expect([held(t, id), l.includes(t.u('A1').sq), t.gap(t.u('A1').sq, q) <= 1.5, t.u('A1').ap]).toEqual([false, false, true, ap - 2]);
  });
  it(`c2 ${LEECH} (11806): a Monster gains none and does not use it up; the first Hero gains 1d3, by ending an activation there as well; the second none; hovering above none`, () => {
    const n = (t: Scene, who: string): number => Number(t.u(who).x?.leeches ?? 0);
    const [t, q] = zone('scn.mire-1', LEECH, /Leech/), m = enlist(t, 'mon.lizardfolk-warrior', 1, 'obj:shallows')[0];
    flat(t, q); t.dice();
    shove(sit(t, m, q - 1), m, 2);
    expect([F(t).leeched ?? null, t.s.units[m].x?.leeches ?? null]).toEqual([null, null]);
    sit(t, m, 0).free(); sit(t, t.id('A1'), q + 1, 6).start('A1').end();
    expect(n(t, 'A1')).toBe(0);
    sit(t, t.id('A2'), q + 1).start('A2').end();
    const k = n(t, 'A2');
    expect(k >= 1 && k <= 3).toBe(true);
    shove(sit(t, t.id('A1'), q - 1), t.id('A1'), 2);
    expect(n(t, 'A1')).toBe(0);
  });
});

describe('Plates', () => {
  const PLATE = 'sec.ashlands.pressure-plate-alarm';
  const two = (): [Scene, number] => { for (let seed = 1; seed < 40; seed++) { const t = go('scn.ashlands-1', PLATE, { seed }); if (t.s.objs.filter((o) => o.kind === 'plate').length < 2) continue; const q = t.obj('plate1').sq; flat(t, q); return [t, q]; } throw new Error('no two plates'); };
  const up = (t: Scene): number => t.s.objs.filter((o) => o.kind === 'plate' && !o.gone).length;
  it(`c2 ${PLATE} (11337): pushed off a ledge onto it sounds it; a teleport onto it does and one across does not; a Large Monster pushed so that its far side passes sounds it; a Push along beside it does not`, () => {
    const run = (f: (t: Scene, q: number, id: number) => unknown, m = ''): boolean => { const [t, q] = two(), id = m ? enlist(t, m, 1, 'obj:plate1')[0] : t.id('A1'); flat(t, q).set((s) => { for (const o of s.objs) if (o.kind !== 'plate') o.gone = true; }).free(); f(t, q, id); return t.obj('plate1').gone === true; };
    const w = 36;
    expect(run((t, q, id) => { flat(t, q, [q - 1]); shove(sit(t, id, q - 1), id, 1); })).toBe(true);
    expect(run((t, q, id) => port(sit(t, id, q - 1), id, q))).toBe(true);
    expect(run((t, q, id) => port(sit(t, id, q - 1), id, q + 1))).toBe(false);
    expect(run((t, q, id) => shove(sit(t, id, q - 1 - w), id, 3))).toBe(false);
    expect(run((t, q, id) => { expect(t.s.units[id].sz).toBe(2); shove(sit(t, id, q - 2 - w), id, 4); expect(t.s.units[id].sq).toBe(q + 2 - w); }, 'mon.dire-bear')).toBe(true);
  });
  it(`c2 ${PLATE} (11336): once a plate has sounded, disabling the others pays each its own reward and no bonus`, () => {
    const [t, q] = two(), n = up(t);
    shove(sit(t, t.id('A1'), q - 1), t.id('A1'), 2);
    expect(up(t)).toBe(n - 1);
    for (const o of t.s.objs.filter((x) => x.kind === 'plate' && !x.gone)) { t.set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.acted = false; }).put('A1', o.key).start('A1').free(); for (let i = 0; i < 12 && !t.s.objs[o.id].gone; i++) { t.set((s) => { s.units[t.id('A1')].ap = 3; }); t.act(t.way(o.key)); } t.end().free(); }
    expect(up(t)).toBe(0);
    expect(paid(t, PLATE)).toBe(6 * (n - 1));
  });
});

describe('Over the ground and then off a ledge (1359, R-327)', () => {
  const PLATE = 'sec.ashlands.pressure-plate-alarm', TAR = 'sec.mire.bubbling-tar-pit', LEECH = 'sec.mire.leech-infested-shallows';
  it(`c2 ${PLATE} (11337): a Push over a plate on a height, and on over the edge, sounds it`, () => {
    const t = go('scn.ashlands-1', PLATE), q = t.obj('plate1').sq;
    flat(t, q, [q - 2, q - 1, q]); shove(sit(t, t.id('A1'), q - 1), t.id('A1'), 3);
    expect(t.u('A1').sq - q).toBeGreaterThan(0);
    expect([t.u('A1').z, t.obj('plate1').gone === true]).toEqual([0, true]);
  });
  it(`c2 ${TAR} (11826): a Push through a Tar Pit on a height, and on over the edge, catches them`, () => {
    const [t, q, n, l] = zone('scn.mire-1', TAR, /Tar Pit/);
    flat(t, q, [q - 1, ...l]); shove(sit(t, t.id('A1'), q - 1), t.id('A1'), n + 2);
    expect(t.u('A1').z).toBe(0);
    expect([burns(t, t.id('A1')), held(t, t.id('A1'))]).toEqual([1, true]);
  });
  it(`c2 ${LEECH} (11806): a Push through Shallows on a height, and on over the edge, brings leeches`, () => {
    const [t, q, n, l] = zone('scn.mire-1', LEECH, /Leech/);
    flat(t, q, [q - 1, ...l]); shove(sit(t, t.id('A1'), q - 1), t.id('A1'), n + 2);
    expect([t.u('A1').z, Number(t.u('A1').x?.leeches ?? 0) > 0]).toEqual([0, true]);
  });
});

describe('Late arrivals', () => {
  /** Nobody finds room near a square but on `keep`. */
  const block = (t: Scene, at: number, on: boolean, keep: number[] = []): Scene => t.set((s) => { s.patches = s.patches.filter((p) => p.name !== 'c2'); if (on) s.patches.push({ id: s.nextId++, name: 'c2', type: 2, cells: Array.from({ length: s.map.w * s.map.h }, (_, i) => i).filter((i) => !keep.includes(i) && t.gap(i, at) <= 4.5) } as never); s.terrKey += 'c2'; });
  const late = (t: Scene): Scene => t.set((s) => { s.round++; }).fire('monsterPhaseEnd');
  it('c2 sec.pale-city.territorial-tundra-wolf-pack (11638, 11639): with room for one alone it is the Hound, the Alpha, who comes first; the Wolves who come later pay neither the reward nor CV', () => {
    const PACK = 'sec.pale-city.territorial-tundra-wolf-pack', t = go('scn.pale-city-1', PACK, { lvl: 5 }), den = t.obj('den').sq, w = t.s.map.w;
    flat(t, den);
    const spot = Array.from({ length: w * t.s.map.h }, (_, i) => i).find((c) => t.gap(c, den) === 1)!, at = Array.from({ length: w * t.s.map.h }, (_, i) => i).find((c) => !grid(t.s).type[c] && t.gap(c, den) > 4.5 && t.gap(c, den) <= 6)!;
    const l = () => t.s.units.filter((u) => /tundra-wolf|blackfire/.test(u.key ?? '') && u.at === 'in');
    block(t, den, true, [spot]).free(); t.stepIn('A1', at); // R-207 (owner): an own Shift
    expect(l().map((u) => u.key)).toEqual(['mon.blackfire-hound']);
    late(block(t, den, false));
    expect(l().length).toBeGreaterThan(1);
    expect(l().map((u) => !(u.mon as { noCv?: boolean }).noCv)).toEqual(l().map((_, i) => i === 0));
    expect(l().every((u) => t.s.groups[u.group - 1].awake)).toBe(true);
    const wolf = l()[1].name, hound = l()[0].name;
    t.fell(wolf, 'A1'); expect(paid(t, PACK)).toBe(0);
    t.fell(hound, 'A1'); expect(paid(t, PACK)).toBe(88);
  });
  it('c2 sec.ashlands.restless-grave-spirit (11358): of two Spectres with room for one, the late one is of the same Group, Awake, and hostile to that party alone', () => {
    const t = go('scn.ashlands-1', 'sec.ashlands.restless-grave-spirit', { mode: 'pvpve', lvl: 6, rec: {} }), q = t.obj('grave').sq;
    flat(t, q);
    const at = q + 2, keep = [at, at + 1];
    block(t, at, true, keep).free(); t.stepIn('B1', at); // R-207 (owner): an own Shift
    const l = () => t.s.units.filter((u) => u.key === 'mon.spectre' && u.at === 'in');
    expect(l()).toHaveLength(1);
    const g = l()[0].group;
    late(block(t, at, false));
    expect(l().map((u) => u.group)).toEqual([g, g]);
    expect([t.s.groups[g - 1].awake, t.s.groups[g - 1].mild]).toEqual([true, ['all', '']]);
  });
  it('c2 sec.undermarches.kobold-scavenger-warren-exit (11483, 11484): a late Kobold takes a Chest that nobody attends, carries it off on a later activation, and then nobody is paid', () => {
    const KOB = 'sec.undermarches.kobold-scavenger-warren-exit', t = go('scn.undermarches-3', KOB), q = t.obj('tunnel').sq;
    flat(t, q);
    t.set((s) => { s.round = 3; });
    block(t, q, true).free().fire('roundStart');
    const l = () => t.s.units.filter((u) => u.key === 'mon.kobold' && u.at === 'in');
    expect(l()).toHaveLength(0);
    late(block(t, q, false));
    expect(l().length).toBeGreaterThanOrEqual(2);
    expect(l().every((u) => t.gap(u.sq, q) <= 1.5)).toBe(true);
    const k = l()[0];
    t.ops('', [{ op: 'object', how: 'place', at: '$q', kind: 'chest', name: 'Treasure Chest', rule: 'core.chest', x: { n: 1 } } as never], { q: placeAt(q) });
    const act = () => { t.set((s) => { const u = s.units[k.id]; u.ap = u.apMax; u.acted = false; }); t.start(t.s.units[k.id].name).free(); };
    const near = t.s.objs.filter((o) => o.kind === 'chest' && !o.gone);
    expect(near.length).toBeGreaterThan(0);
    t.set((s) => { const o = s.objs[near[0].id]; o.sq = q + (q % s.map.w < 18 ? 4 : -4); delete o.cells; for (const i of o.body ?? []) s.units[i].sq = o.sq; for (const x of near.slice(1)) s.objs[x.id].gone = true; });
    for (let i = 0; i < 3 && !t.s.units[k.id].carry.length; i++) act();
    expect(t.s.units[k.id].carry).toEqual([near[0].id]);
    for (let i = 0; i < 3 && t.s.units[k.id].at === 'in'; i++) act();
    expect(t.s.units[k.id].at).toBe('gone');
    t.fell(l()[0].name, 'A1').fire('battleEnd');
    expect(paid(t, KOB)).toBe(0);
  });
});

describe('Flight above other ground hazards (1325, R-327)', () => {
  type Way = 'over' | 'above' | 'land' | 'push';
  const ways = (make: () => [Scene, number, number], hit: (t: Scene) => boolean): Record<Way, boolean> => Object.fromEntries((['over', 'above', 'land', 'push'] as const).map((how) => {
    const [t, q, n] = make(), id = t.id('A1');
    sit(wings(t), id, q - 1, how === 'above' ? 6 : 0).free();
    if (how === 'over') flyTo(t, q + n); else if (how === 'land') flyTo(t, q); else shove(t, id, n + 1);
    return [how, hit(t)];
  })) as Record<Way, boolean>;
  const RIGHT = { over: false, above: false, land: true, push: true };
  const checked = (t: Scene): boolean => t.evs('check').length > 0, hunted = (t: Scene): boolean => t.evs('wake').some((e) => /Hoard|Lily|Lizardfolk/.test(String((e as { why?: string }).why))) /* D-845: the water wakes them, to strike once */;
  const ROWS: [string, number, string, RegExp, (t: Scene) => boolean][] = [
    ['sec.undermarches.cavern-fungus-grove-hazard-and-boon', 11467, 'scn.undermarches-3', /Fungus Grove/, checked],
    ['sec.greenmark.fey-circle-of-illusions', 11277, 'scn.greenmark-1', /Mushroom Ring/, checked],
    ['sec.mire.whispering-willows-of-despair', 11900, 'scn.mire-1', /Willows/, checked],
    ['sec.mire.territorial-lizardfolk-warrior', 11891, 'scn.mire-1', /Lily/, hunted],
    ['sec.mire.ancient-crocodiles-hoard', 11918, 'scn.mire-1', /Hoard/, hunted],
  ];
  for (const [id, line, scn, name, hit] of ROWS) it(`c2 ${id} (${line}): whoever flies over it, or is pushed through the air above it, has not entered it; whoever lands in it or is pushed through it has`, () => {
    expect(ways(() => { const [t, q, n] = zone(scn, id, name); t.set((s) => { for (const g of s.groups) if (g.x?.sec === id) { g.awake = false; for (const i of g.units) Object.assign(s.units[i], { at: 'in', sq: s.map.type.length - 3 } /* D-845: far off, so that nothing but the water wakes them */); } }); return [t, q, n]; }, hit)).toEqual(RIGHT);
  });
  for (const [id, line, rule] of [['scn.greenmark-4.webbed-sections-movement-penalty', 12289, 'fx.scn-greenmark-2.web'], ['scn.ashlands-3.shifting-terrain-and-hidden-treasure', 12658, 'fx.scn-ashlands-2.sand'], ['clock.collapse', 14793, 'fx.clock.rubble']] as const) it(`c2 ${id} (${line}): whoever flies over it, or is pushed through the air above it, has not entered it; whoever lands in it or is pushed through it has`, () => {
    expect(ways(() => {
      const t = go('scn.mire-1', 'none'), w = t.s.map.w, q = 18 * w + 18;
      flat(t, q).ops('', [{ op: 'zone', at: '$q', shape: { rect: [3, 3] }, name: 'c2', until: 'adventure', rule } as never], { q: placeAt(q) });
      const row = t.s.zones.find((z) => z.name === 'c2')!.cells.filter((c) => ((c / w) | 0) === 18);
      return [t, Math.min(...row), row.length];
    }, (t) => t.evs('check').length + burns(t, t.id('A1')) > 0)).toEqual(RIGHT);
  });
});
