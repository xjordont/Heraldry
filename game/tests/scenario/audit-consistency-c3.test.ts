// The audit of consistency-b3: Dangerous Terrain made during play (905, 836, R-327), at its edges and at heights. Every expected number comes from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { VOC } from '../../src/engine/expr.ts';
import { moverOf } from '../../src/engine/move.ts';
import { CORE_PROGS } from '../../src/engine/corefx.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); for (const u of s.units) if (u.kind === 'hero') u.hp = u.hpMax = 60; /* No objective marker blocks the way (1333). */ for (const o of s.objs) (o.x ??= {}).pass = true; });
const sit = (t: Scene, id: number, q: number, up = 0): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] + up }); });
const shove = (t: Scene, id: number, d: number, dir = 3): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: id });
/** Level ground round `q`, with these squares at these heights. */
const flat = (t: Scene, q: number, high: Record<number, number> = {}): Scene => t.set((s) => { const w = s.map.w, type = s.map.type.slice(), tags = s.map.tags.slice(), elev = s.map.elev.slice(); for (let i = 0; i < type.length; i++) if (Math.abs(i % w - q % w) <= 8 && Math.abs(((i / w) | 0) - ((q / w) | 0)) <= 8) { type[i] = 0; tags[i] = 0; elev[i] = high[i] ?? 0; } s.map = { ...s.map, type, tags, elev }; s.patches = []; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; s.terrKey = `c3${q}:${JSON.stringify(high)}`; });
/** They fly and can hover, as somebody with a Potion of Levitation (4289), so they stay in the air between movements. */
const wings = (t: Scene): Scene => t.set((s) => { s.units[t.id('A1')].ap = 4; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 12 }, { q: 'custom', if: "e('k') == 'hover'" }] } } as never]);
/** They fly, and cannot hover. */
const wingless = (t: Scene): Scene => t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 12 }] } } as never]);
const go1 = (t: Scene, path: [number, string][], mode = 'walk'): Scene => t.run((g) => { g.push('move', { u: t.id('A1'), mode, path, max: 48, move: 1 } as never); });
const hurt = (t: Scene, id = t.id('A1')): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === id).length;
/** A 3" x 3" patch of it on level ground, its top left square, and the width of the map. */
const zoneOf = (op: object, high: (q: number) => Record<number, number> = () => ({})): [Scene, number, number] => { const t = go('scn.mire-1', 'none'), m = 18 * t.s.map.w + 18; flat(t, m); t.ops('', [{ ...op, at: '$q', name: 'c3' } as never], { q: placeAt(m) }); const q = Math.min(...t.s.zones.find((z) => z.name === 'c3')!.cells); flat(t, m, high(q)); return [t, q, t.s.map.w]; };
const KINDS: [string, number, object][] = [
  ['clock.collapse', 14793, { op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', hazard: true, rule: 'fx.clock.rubble' }],
  ['rule.8-2.primal-backlash.elemental-spill', 5433, { ...CORE_PROGS['core.spill.fire'][0], shape: { rect: [3, 3] } }],
];

for (const [id, line, op] of KINDS) describe(`c3 ${id} (${line})`, () => {
  it(`c3 ${id} (${line}, 905): a walk that begins and ends inside it ends movement in it, so it hurts once`, () => {
    const [t, q] = zoneOf(op); go1(sit(t, t.id('A1'), q), [[q + 1, 'w']]);
    expect([t.u('A1').sq, hurt(t)]).toEqual([q + 1, 1]);
  });
  it(`c3 ${id} (${line}, 905): a Push that begins and ends inside it ends forced movement in it, so it hurts once`, () => {
    const [t, q] = zoneOf(op); shove(sit(t, t.id('A1'), q), t.id('A1'), 1);
    expect([t.u('A1').sq, hurt(t)]).toEqual([q + 1, 1]);
  });
  it(`c3 ${id} (${line}, 905): out and in again in one Move is once; a walk that only leaves it is nothing; a Monster and a Knocked Out Hero suffer it too`, () => {
    const [t, q, w] = zoneOf(op); go1(sit(t, t.id('A1'), q - 1), [[q, 'w'], [q - 1, 'w'], [q - 1 + w, 'w'], [q + w, 'w']]);
    const [o, p] = zoneOf(op); go1(sit(o, o.id('A1'), p), [[p - 1, 'w']]);
    const [k, r] = zoneOf(op); k.set((s) => { const u = s.units[k.id('A1')]; u.hp = 0; }); shove(sit(k, k.id('A1'), r - 1), k.id('A1'), 1);
    const [m, x] = zoneOf(op); m.ops('', [{ op: 'arrive', key: 'c3', units: [{ m: 'mon.dire-wolf' }], at: '$q' } as never], { q: placeAt(x + 5) }); const id = m.s.units.at(-1)!.id; shove(sit(m, id, x - 1), id, 1);
    expect([hurt(t), hurt(o), hurt(k), hurt(m, id)]).toEqual([1, 0, 1, 1]);
  });
  it(`c3 ${id} (${line}, 1405, 1409): a Jump over it touches nothing, and a failed one ends before it`, () => {
    expect([20, 1].map((d) => { const [t, q] = zoneOf(op); t.dice([20, d]); go1(sit(t, t.id('A1'), q - 1), [[q + 3, 'j']]); return [t.u('A1').sq - q, hurt(t)]; })).toEqual([[3, 0], [-1, 0]]);
  });
  it(`c3 ${id} (${line}, 836, R-327): pushed through the air above it onto a ledge as high as they are, they did not enter it`, () => {
    const [t, q] = zoneOf(op, (a) => ({ [a + 3]: 4 })); shove(sit(wings(t), t.id('A1'), q - 1, 4), t.id('A1'), 4);
    expect([t.u('A1').sq - q, t.u('A1').z, hurt(t)]).toEqual([3, 4, 0]);
  });
  it(`c3 ${id} (${line}, 905, R-327): a flyer pushed along the ground through it, and out over lower ground, did cross it`, () => {
    const [t, q] = zoneOf(op, (a) => Object.fromEntries([-1, 0, 1, 2].map((i) => [a + i, 4]))); shove(sit(wings(t), t.id('A1'), q - 1), t.id('A1'), 4);
    expect([t.u('A1').sq - q, hurt(t)]).toEqual([3, 1]);
  });
});

describe('c3 the same heights over areas that make a Check', () => {
  const WEB = { op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', rule: 'fx.scn-greenmark-2.web' };
  const checks = (t: Scene): number => t.evs('check').filter((e) => (e as unknown as { u: number }).u === t.id('A1')).length;
  it('c3 scn.greenmark-4.webbed-sections-movement-penalty (12289, 836, R-327): through the air above the web onto a ledge is no entry', () => {
    const [t, q] = zoneOf(WEB, (a) => ({ [a + 3]: 4 })); shove(sit(wings(t), t.id('A1'), q - 1, 4), t.id('A1'), 4);
    expect([t.u('A1').sq - q, checks(t)]).toEqual([3, 0]);
  });
  it('c3 scn.greenmark-4.webbed-sections-movement-penalty (12289, 1409): a Jump over it asks for no Check of the web, a walk within it neither, and an activation that ends there does', () => {
    const [t, q] = zoneOf(WEB); go1(sit(t, t.id('A1'), q), [[q + 1, 'w']]); const a = checks(t); t.run((g) => { g.fire('actEnd', { u: t.id('A1') }); });
    expect([a, checks(t)]).toEqual([0, 1]);
  });
});

describe('c3 rule.2-9-4 (905, 836): features of the map', () => {
  /** Fire on one square, `at` squares right of the middle, with these heights. */
  const run = (from: number, up: number, d: number, high: Record<number, number>, fire = [1]): number => {
    const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18, id = t.id('A1'); flat(t, q, Object.fromEntries(Object.entries(high).map(([k, v]) => [q + Number(k), v])));
    t.set((s) => { const tags = s.map.tags.slice(), feat = new Int16Array(s.map.feat), cells = fire.map((i) => q + i); for (const c of cells) { tags[c] |= 4; feat[c] = s.map.features.length; } s.map = { ...s.map, tags, feat, features: [...s.map.features, { id: 'c3fire', name: 'Fire', cells, hazard: { roll: '1d6', type: 'fire' } } as never] }; s.terrKey += 'f'; });
    shove(sit(wingless(t), id, q + from, up), id, d); return hurt(t, id);
  };
  it('c3 rule.2-9-4 (905, 836): pushed through the air above the fire onto a ledge as high as they are: nothing', () => { expect(run(0, 4, 2, { 2: 4 })).toBe(0); });
  it('c3 rule.2-9-4 (905): a flyer who stands on a ledge without flying, pushed out over the fire below, falls into it, and it hurts once', () => { expect(run(0, 0, 2, { 0: 4 })).toBe(1); });
  it('c3 rule.9-5.movement-priorities (7698): a Monster knows a Tar Pit for a hazard when equally short routes tie, as it knows a collapse marker', () => {
    const known = (t: Scene, c: number): boolean => { t.ops('', [{ op: 'arrive', key: 'c3', units: [{ m: 'mon.dire-wolf' }], at: '$q' } as never], { q: placeAt(c + 6) }); const u = t.s.units.at(-1)!, m = moverOf(t.s, u, 'walk'); return m.hot.includes(c); };
    const [a, q] = zoneOf(KINDS[0][2]), b = go('scn.mire-1', 'sec.mire.bubbling-tar-pit');
    expect([known(a, q), known(b, Math.min(...b.s.zones.find((z) => z.name === 'Tar Pit')!.cells))]).toEqual([true, true]);
  });
  it('c3 rule.2-9-4 (905): a Push along the ground that begins and ends in the fire hurts once', () => { expect(run(1, 0, 1, {}, [1, 2])).toBe(1); });
});

describe('c3 a Push through the air above an area, onto a ledge as high (836, 1325, R-327)', () => {
  const M = 'sec.mire.', LIST: [string, number, string, RegExp][] = [[`${M}leech-infested-shallows`, 11806, 'scn.mire-1', /Leech/], [`${M}bubbling-tar-pit`, 11826, 'scn.mire-1', /Tar Pit/], [`${M}territorial-lizardfolk-warrior`, 11892, 'scn.mire-1', /Lily/], [`${M}whispering-willows-of-despair`, 11900, 'scn.mire-1', /Willows/], [`${M}ancient-crocodiles-hoard`, 11919, 'scn.mire-1', /Hoard/], ['sec.greenmark.fey-circle-of-illusions', 11277, 'scn.greenmark-1', /./], ['sec.undermarches.cavern-fungus-grove-hazard-and-boon', 11467, 'scn.undermarches-1', /Fungus Grove/]];
  /** Whether the area did something: what is in the log besides the Push itself. */
  const hunted = (t: Scene): boolean => t.evs('wake').some((e) => /Hoard|Lily|Lizardfolk/.test(String((e as { why?: string }).why))) /* D-845: the water wakes them, to strike once */;
  const told = (t: Scene): string[] => t.evs('check').concat(t.evs('damage'), t.evs('cond'), t.evs('attack')).map((e) => String(e.t)).concat(Number(t.u('A1').x?.leeches ?? 0) ? ['leeches'] : []);
  const push = (sec: string, scn: string, name: RegExp, up: number): string[] => {
    const t = go(scn, sec), w = t.s.map.w, z = t.s.zones.find((x) => name.test(x.name))!.cells, q = Math.min(...z), n = z.filter((c) => ((c / w) | 0) === ((q / w) | 0)).length;
    flat(t, q, { [q + n]: up });
    t.set((s) => { for (const g of s.groups) if (g.x?.sec === sec) { g.awake = false; for (const i of g.units) Object.assign(s.units[i], { at: 'in', sq: s.map.type.length - 3 } /* D-845: far off, so that nothing but the water wakes them */); } });
    wings(t); const u = t.id('A1'); shove(sit(t, u, q - 1, up), u, n + 1); if (t.u('A1').sq !== q + n && up) throw new Error(`stopped at ${t.u('A1').sq - q}`); return /lizardfolk|crocodiles/.test(sec) ? (hunted(t) ? ['hunted'] : []) : told(t);
  };
  for (const [id, line, scn, name] of LIST) it(`c3 ${id} (${line}, 836, R-327): above it nothing, along the ground through it something`, () => {
    expect([push(id, scn, name, 4), push(id, scn, name, 0).length > 0]).toEqual([[], true]);
  });
  it('c3 scn.mire-4.corrupted-muck (14529, 836, R-327): above it onto a ledge no Check, along the ground one', () => {
    expect([4, 0].map((up) => { const [t, q] = zoneOf({ op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', rule: 'scn.mire-4.corrupted-muck' }, (a) => ({ [a + 3]: up })); shove(sit(wings(t), t.id('A1'), q - 1, up), t.id('A1'), 4); return t.evs('check').length; })).toEqual([0, 1]);
  });
  it('c3 mon.blackfire-hound.ember-trail (9163, 836, R-327): above it onto a ledge nothing, along the ground 1d4', () => {
    expect([4, 0].map((up) => {
      const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q);
      t.ops('', [{ op: 'arrive', key: 'c3', units: [{ m: 'mon.blackfire-hound' }], at: '$q' } as never], { q: placeAt(q) });
      const h = t.s.units.at(-1)!.id; sit(t, h, q - 4); t.run((g) => { g.push('move', { u: h, mode: 'walk', path: Array.from({ length: 5 }, (_, i) => [q - 3 + i, 'w']), max: 48, move: 1 } as never); });
      const c = Math.min(...t.s.zones.find((z) => z.name === 'Ember Trail')!.cells); flat(t, q, { [c + 1]: up }); t.set((s) => { s.units[h].at = 'gone'; });
      shove(sit(wings(t), t.id('A1'), c - 1, up), t.id('A1'), 2); return hurt(t);
    })).toEqual([0, 1]);
  });
});

it('c3 scn.greenmark-3.bandit-reinforcements (12223, 11037): at every APL the right number, in one new Group, Awake, all touching one edge, as near its midpoint as there is room', () => {
  for (const [lvl, n] of [[1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [7, 4]]) {
    const t = scene('scn.greenmark-3', { size: 2, lvl }), w = t.s.map.w, h = t.s.map.h, was = t.s.units.length; t.set((s) => { s.round = 3; }).free().fire('roundEnd');
    const l = t.s.units.slice(was).filter((u) => u.key === 'mon.bandit' && u.at === 'in'), off = l.map((u) => { const x = u.sq % w, y = (u.sq / w) | 0; return y === 0 || y === h - 1 ? Math.abs(x - (w >> 1)) : x === 0 || x === w - 1 ? Math.abs(y - (h >> 1)) : 99; });
    expect([lvl, l.length, new Set(l.map((u) => u.group)).size, l.every((u) => t.s.groups[u.group - 1].awake), Math.max(...off) <= 3]).toEqual([lvl, n, 1, true, true]);
  }
});

it('c3 sa.pack-tactics (7752): the body of a real Blighted Effigy beside the target is no ally; a Wolf there is one', () => {
  const roll = (mate: boolean): number => {
    const t = go('scn.greenmark-1', 'sec.greenmark.blighted-effigy'), o = t.s.objs.find((x) => x.x?.sec === 'sec.greenmark.blighted-effigy')!, w = t.s.map.w, q = o.sq; expect(t.s.units[o.body![0]].still).toBe(1);
    t.ops('', [{ op: 'arrive', key: 'c3', units: [{ m: 'mon.dire-wolf', n: 2 }], at: '$q' } as never], { q: placeAt(q + 5) });
    const [a, b] = t.s.units.slice(-2).map((u) => u.id), body = o.body![0]; flat(t, q); t.set((s) => { s.units[body].sq = q; }); sit(t, t.id('A1'), q + 1); sit(t, a, q + 2); sit(t, b, mate ? q + 1 + w : q + 7 * w);
    return VOC.fn.pack.run({ s: t.s } as never, a as never, t.id('A1') as never) ? 1 : 0;
  };
  expect([roll(false), roll(true)]).toEqual([0, 1]);
});
