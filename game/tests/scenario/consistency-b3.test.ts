// What the audit c2 found: a failed Jump stops before a hazard (1405), nobody in the air enters the ground below (1325, R-327), a fall within one area is no entry, and who comes late touches the edge too (12223, 11037).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { CORE_PROGS } from '../../src/engine/corefx.ts';
import { reach } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { G2, occ } from '../../src/engine/space.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); for (const u of s.units) if (u.kind === 'hero') u.hp = u.hpMax = 60; /* No objective marker blocks the way (1333). */ for (const o of s.objs) (o.x ??= {}).pass = true; });
const sit = (t: Scene, id: number, q: number, up = 0): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] + up }); });
const shove = (t: Scene, id: number, d: number, dir = 3): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: id });
const flat = (t: Scene, q: number, high: number[] = [], up = 8): Scene => t.set((s) => { const w = s.map.w, type = s.map.type.slice(), tags = s.map.tags.slice(), elev = s.map.elev.slice(); for (let i = 0; i < type.length; i++) if (Math.abs(i % w - q % w) <= 7 && Math.abs(((i / w) | 0) - ((q / w) | 0)) <= 7) { type[i] = 0; tags[i] = 0; elev[i] = high.includes(i) ? up : 0; } s.map = { ...s.map, type, tags, elev }; s.patches = []; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; s.terrKey = `c2${q}:${high.join()}`; });
const wings = (t: Scene): Scene => t.set((s) => { s.units[t.id('A1')].ap = 4; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 12 }] } } as never]);
const flyTo = (t: Scene, q: number): Scene => t.run((g) => { const u = g.s.units[t.id('A1')]; g.push('move', { u: u.id, mode: 'fly', path: Array.from({ length: q - u.sq }, (_, i) => [u.sq + i + 1, 'f']), max: 48, move: 1 }); });
const burns = (t: Scene, id: number): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === id).length;
const checks = (t: Scene): number => t.evs('check').filter((e) => (e as unknown as { u: number }).u === t.id('A1') && !/Jump|Climb/.test(String((e as unknown as { why?: string }).why))).length;
const hop = (t: Scene, q: number): Scene => t.run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: [[q, 'j']], max: 48, move: 1 }); });
type Make = () => [Scene, number, number, number[]];
const laid = (rule: string, w = 3): Make => () => { const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q).ops('', [{ op: 'zone', at: '$q', shape: { rect: [w, w] }, name: 'c2', until: 'adventure', ...(/sand/.test(rule) ? { hazard: true } : {}), rule } as never], { q: placeAt(q) }); const l = t.s.zones.find((z) => z.name === 'c2')!.cells, r = Math.min(...l); return [t, r, w, l]; };

const WEB = 'fx.scn-greenmark-2.web', RUBBLE = 'fx.clock.rubble';
const spill = (): [Scene, number, number, number[]] => { const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q); t.ops('', [{ ...CORE_PROGS['core.spill.fire'][0], at: '$q', shape: { rect: [3, 3] }, name: 'c2' } as never], { q: placeAt(q) }); const c = t.s.zones.find((z) => z.name === 'c2')!.cells; return [t, Math.min(...c), 3, c]; };

describe('A failed Jump stops before a hazard of the ground (1405)', () => {
  it('b3 sec.mire.leech-infested-shallows (11806, 1405): a failed Jump over the Shallows leaves the Hero before them, with no leech', () => {
    const t = go('scn.mire-1', 'sec.mire.leech-infested-shallows'), w = t.s.map.w, l = t.s.zones.find((z) => /Leech/.test(z.name))!.cells, q = Math.min(...l), n = l.filter((c) => ((c / w) | 0) === ((q / w) | 0)).length;
    flat(t, q); t.dice([20, 1]); hop(sit(t, t.id('A1'), q - 1), q + n);
    expect([t.u('A1').sq - q, Number(t.u('A1').x?.leeches ?? 0)]).toEqual([-1, 0]);
  });
  it('b3 scn.mire-4.corrupted-muck (14529, 1405): a failed Jump over the muck leaves the Hero before it, without a Check', () => {
    const [t, q, w] = laid('scn.mire-4.corrupted-muck')(); t.dice([20, 1]); hop(sit(t, t.id('A1'), q - 1), q + w);
    expect([t.u('A1').sq - q, checks(t)]).toEqual([-1, 0]);
  });
  it('b3 scn.greenmark-4.webbed-sections-movement-penalty (12289, 1405): the web stops a failed Jump of a Hero, and not one of the Broodmother; it closes no way', () => {
    const [t, q, w] = laid(WEB)(), id = t.id('A1'); sit(t, id, q - 1);
    const m = moverOf(t.s, t.s.units[id], 'walk'), r = reach(G2(t.s), occ(t.s), m, 24);
    expect([m.brink.includes(q), m.shut.includes(q), r.cost[q] > 0, r.cost[q + w] > 0]).toEqual([true, false, true, true]);
    t.set((s) => { s.units[id].key = 'mon.broodmother-spider'; });
    expect(moverOf(t.s, t.s.units[id], 'walk').brink).toEqual([]);
  });
});

describe('Dangerous Terrain made during play (905, 1325, R-327)', () => {
  for (const [id, line, make] of [['clock.collapse', 14793, laid(RUBBLE)], ['rule.8-2.primal-backlash.elemental-spill', 5433, spill], ['mon.blackfire-hound.ember-trail', 9163, null]] as [string, number, Make | null][]) it(`b3 ${id} (${line}): over it nothing, a landing, a fall, a walk, and a Push each once`, () => {
    const mk: Make = make ?? (() => {
      // The hound's own trail, laid by its run.
      const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q);
      t.ops('', [{ op: 'arrive', key: 'b3', units: [{ m: 'mon.blackfire-hound' }], at: '$q' } as never], { q: placeAt(q) });
      const h = t.s.units.at(-1)!.id; sit(t, h, q - 4);
      t.run((g) => { g.push('move', { u: h, mode: 'walk', path: Array.from({ length: 5 }, (_, i) => [q - 3 + i, 'w']), max: 48, move: 1 }); });
      t.set((s) => { s.units[h].at = 'gone'; });
      const c = t.s.zones.find((z) => z.name === 'Ember Trail')!.cells; return [t, Math.min(...c), 1, c];
    });
    const ways: Record<string, (t: Scene, q: number, n: number) => unknown> = {
      over: (t, q, n) => flyTo(sit(wings(t), t.id('A1'), q - 1).free(), q + n), above: (t, q, n) => shove(sit(wings(t), t.id('A1'), q - 1, 6), t.id('A1'), n + 1),
      land: (t, q) => flyTo(sit(wings(t), t.id('A1'), q - 1).free(), q), push: (t, q, n) => shove(sit(t, t.id('A1'), q - 1), t.id('A1'), n + 1),
      fall: (t, q) => { sit(t, t.id('A1'), q, 8); t.run((g) => { g.push('fall', { u: t.id('A1'), sq: q, z: grid(g.s).elev[q] + 8, by: -1 }); }); },
      walk: (t, q, n) => { sit(t, t.id('A1'), q - 1); t.run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: Array.from({ length: n + 1 }, (_, i) => [q + i, 'w']), max: 48, move: 1 }); }); },
    };
    expect(Object.fromEntries(Object.entries(ways).map(([k, f]) => { const [t, q, n] = mk(); f(t, q, n); return [k, burns(t, t.id('A1'))]; }))).toEqual({ over: 0, above: 0, land: 1, push: 1, fall: 1, walk: 1 });
  });
  it('b3 rule.2-9-4 (905, 836): pushed at a height, a flyer still suffers a hazard on ground as high as they are, and not the one below', () => {
    const run = (up: number): number => {
      const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18, id = t.id('A1'); flat(t, q, [q + 1], 4);
      t.set((s) => { const tags = s.map.tags.slice(), feat = new Int16Array(s.map.feat); tags[q + 1] |= 4; feat[q + 1] = s.map.features.length; s.map = { ...s.map, tags, feat, features: [...s.map.features, { id: 'b3fire', name: 'Fire', cells: [q + 1], hazard: { roll: '1d6', type: 'fire' } } as never] }; s.terrKey += 'b3'; });
      shove(sit(wings(t), id, q, up), id, 2); return burns(t, id);
    };
    expect([run(4), run(8)]).toEqual([1, 0]);
  });
});

describe('A fall within one area of the ground (12289, R-327)', () => {
  /** Two squares of the web on a height of 1", the third below. */
  const step = (from: number): Scene => { const [t, q] = laid(WEB)(), w = t.s.map.w; flat(t, q, [q - 1, q, q + 1].flatMap((c) => [c, c + w, c + 2 * w]), 2); shove(sit(t, t.id('A1'), q + from), t.id('A1'), 2 - from); return t; };
  it('b3 scn.greenmark-4.webbed-sections-movement-penalty (12289): down a rise inside the web is no entry; from outside, in and down, is one; and off a ledge outside into it is one', () => {
    expect([0, -1].map((f) => { const t = step(f); return [t.evs('fall').length, checks(t)]; })).toEqual([[1, 0], [1, 1]]);
    const [t, q] = laid(WEB)(); flat(t, q, [q - 1], 2); shove(sit(t, t.id('A1'), q - 1), t.id('A1'), 1);
    expect([t.evs('fall').length, checks(t)]).toEqual([1, 1]);
  });
});

it('b3 scn.greenmark-3.bandit-reinforcements (12223, 11037): with room for one at the edge, the others come a round later, and every one of them touches that edge', () => {
  const t = scene('scn.greenmark-3', { size: 2, lvl: 5 }), w = t.s.map.w, h = t.s.map.h, was = t.s.units.length, all = Array.from({ length: w * h }, (_, i) => i);
  const wall = (cells: number[]): Scene => t.set((s) => { s.patches = s.patches.filter((x) => x.name !== 'b3'); if (cells.length) s.patches.push({ id: s.nextId++, name: 'b3', type: 2, cells } as never); s.terrKey += 'b3'; });
  const mids = [w >> 1, (h - 1) * w + (w >> 1), (h >> 1) * w, (h >> 1) * w + w - 1], l = () => t.s.units.slice(was).filter((u) => u.key === 'mon.bandit' && u.at === 'in');
  wall(all.filter((c) => !mids.includes(c) && !t.s.units.some((u) => u.at === 'in' && t.gap(u.sq, c) < 2))).set((s) => { s.round = 3; }).free().fire('roundEnd');
  expect(l()).toHaveLength(1);
  wall([]).set((s) => { s.round = 4; }).fire('monsterPhaseEnd');
  // APL 5: 5 / 2, rounded up.
  expect(l()).toHaveLength(3);
  const side = (c: number): string => [c < w, c >= w * (h - 1), c % w === 0, c % w === w - 1].map(Number).join('');
  expect(new Set(l().map((u) => side(u.sq))).size).toBe(1);
  expect(side(l()[0].sq)).toContain('1');
});
