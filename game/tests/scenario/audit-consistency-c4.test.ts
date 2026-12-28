// The audit of consistency-b4, and of the rows that waited beside it: areas of the ground reached by a teleport, a flight, a fall, and a Push; the Ice Wyrm's Aura; who wins; and reinforcement events. Every expected number comes from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { ready, table } from '../kit.ts';
import { moverOf } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { CORE_PROGS } from '../../src/engine/corefx.ts';
import { roleOf } from '../../src/scenarios/random.ts';
import type { Coin } from '../../src/scenarios/types.ts';
import type { Op, Side } from '../../src/engine/types.ts';

beforeAll(async () => { await load(); await ready('monsters-basic'); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); for (const u of s.units) if (u.kind === 'hero') u.hp = u.hpMax = 60; /* No objective marker blocks the way (1333). */ for (const o of s.objs) (o.x ??= {}).pass = true; });
/** Level and bare ground round `q`, with these squares at these heights. */
const flat = (t: Scene, q: number, high: Record<number, number> = {}): Scene => t.set((s) => { const w = s.map.w, type = s.map.type.slice(), tags = s.map.tags.slice(), elev = s.map.elev.slice(); for (let i = 0; i < type.length; i++) if (Math.abs(i % w - q % w) <= 8 && Math.abs(((i / w) | 0) - ((q / w) | 0)) <= 8) { type[i] = 0; tags[i] = 0; elev[i] = high[i] ?? 0; } s.map = { ...s.map, type, tags, elev }; s.patches = []; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; s.terrKey = `c4${q}:${JSON.stringify(high)}`; });
const sit = (t: Scene, q: number, up = 0, id = t.id('A1')): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] + up }); });
/** They fly, and with `hover` stay in the air between movements (4289). */
const wings = (t: Scene, hover = true): Scene => t.set((s) => { s.units[t.id('A1')].ap = 4; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 12 }, ...(hover ? [{ q: 'custom', if: "e('k') == 'hover'" }] : [])] } } as never]);
const move = (t: Scene, path: [number, string][], mode = 'walk'): Scene => t.run((g) => { g.push('move', { u: t.id('A1'), mode, path, max: 48, move: 1 } as never); });
const port = (t: Scene, sq: number): Scene => t.run((g) => { g.push('place', { u: t.id('A1'), sq, by: t.id('A1'), k: 'teleport' } as never); });
const drop = (t: Scene): Scene => t.run((g) => { const u = g.s.units[t.id('A1')]; g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: -1 } as never); });
const shove = (t: Scene, d: number, dir = 3, id = t.id('A1')): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: id });
/** A 3" x 3" patch of it, its top left square, and the width of the map. */
const zoneOf = (op: object, high: (q: number, w: number) => Record<number, number> = () => ({})): [Scene, number, number] => { const t = go('scn.mire-1', 'none'), w = t.s.map.w, m = 18 * w + 18; flat(t, m); t.ops('', [{ ...op, at: '$q', name: 'c4' } as never], { q: placeAt(m) }); const q = Math.min(...t.s.zones.find((z) => z.name === 'c4')!.cells); flat(t, m, high(q, w)); return [t, q, w]; };
const hurt = (t: Scene, id = t.id('A1')): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === id).length;
const checks = (t: Scene): number => t.evs('check').filter((e) => (e as unknown as { u: number }).u === t.id('A1')).length;
const area = (rule: unknown, x = {}): object => ({ op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', rule, ...x });

describe('Dangerous Terrain made during play', () => {
  const KINDS: [string, number, () => object][] = [
    ['clock.collapse', 14793, () => area('fx.clock.rubble', { hazard: true })],
    ['rule.8-2.primal-backlash.elemental-spill', 5433, () => ({ ...CORE_PROGS['core.spill.fire'][0], shape: { rect: [3, 3] } })],
  ];
  for (const [id, line, op] of KINDS) {
    it(`c4 ${id} (${line}, 1355): a teleport into it hurts once`, () => { const [t, q] = zoneOf(op()); port(sit(t, q - 2), q + 1); expect(hurt(t)).toBe(1); });
    it(`c4 ${id} (${line}, 905, 1355): whoever has walked through it, and is teleported into it later, suffers it again`, () => {
      const [t, q] = zoneOf(op()); move(sit(t, q - 1), [0, 1, 2, 3].map((i) => [q + i, 'w'])); const a = hurt(t); port(t, q + 1); expect([a, hurt(t)]).toEqual([1, 2]);
    });
    it(`c4 ${id} (${line}, 905, 1355): two teleports into it hurt twice`, () => { const [t, q] = zoneOf(op()); port(port(port(sit(t, q - 2), q + 1), q - 2), q + 1); expect(hurt(t)).toBe(2); });
    it(`c4 ${id} (${line}, 905, 1410): whoever has walked through it, and later falls into it out of the air, suffers it again`, () => {
      const [t, q] = zoneOf(op()); move(sit(t, q - 1), [0, 1, 2, 3].map((i) => [q + i, 'w'])); const a = hurt(t); wings(t); drop(sit(t, q + 1, 4)); expect([a, hurt(t)]).toEqual([1, 2]);
    });
    it(`c4 ${id} (${line}, 905, 1325): a flight above it is nothing, one that lands in it hurts once, also when it began there`, () => {
      expect([[-1, 3], [-1, 1], [0, 2]].map(([a, b]) => { const [t, q] = zoneOf(op()); move(sit(wings(t, false), q + a), Array.from({ length: b - a }, (_, i) => [q + a + 1 + i, 'f']), 'fly'); if (t.u('A1').sq !== q + b) throw new Error('did not fly'); return hurt(t); })).toEqual([0, 1, 1]);
    });
    it(`c4 ${id} (${line}, 836, 905): a Large Monster pushed so that one column of them touches it suffers it once, and beside it nothing`, () => {
      expect([1, 2, 4].map((d) => { const [t, q] = zoneOf(op()); t.ops('', [{ op: 'arrive', key: 'c4', units: [{ m: 'mon.gorebeak-bear' }], at: '$q' } as never], { q: placeAt(q + 5) }); const u = t.s.units.at(-1)!; if (u.sz !== 2) throw new Error('not Large'); shove(sit(t, q - 3, 0, u.id), d, 3, u.id); return hurt(t, u.id); })).toEqual([0, 1, 1]);
    });
  }
  it('c4 clock.collapse (14793, 706, 739): its Aura stops at Blocking Terrain, as every Aura does: behind a wall nothing is Dangerous, and an objective there is not buried', () => {
    const t = scene('scn.ashlands-1', { size: 2 }).clear(true) as Scene, w = t.s.map.w, m = t.cells('centre')[0]; flat(t, m);
    t.set((s) => { const type = s.map.type.slice(); for (let r = -8; r <= 8; r++) type[m + r * w + 1] = 3; s.map = { ...s.map, type }; s.terrKey += 'wall'; for (const o of s.objs) { if (o.x?.primary) { o.sq = m + 2; delete o.cells; } } s.round = 4; });
    // The same Aura, laid by the word `zone`, does stop there.
    t.ops('', [{ op: 'zone', shape: { aura: 3 }, until: 'adventure', rule: { name: 'x' }, at: '$q', name: 'like' } as never], { q: placeAt(m) });
    const like = t.s.zones.find((x) => x.name === 'like')!.cells; expect([m - 3, m + 2, m + 3].map((q) => like.includes(q))).toEqual([true, false, false]);
    t.fire('roundEnd').judge(); const z = t.s.zones.find((x) => x.r === 'fx.clock.rubble')!;
    expect([z.v!.at, z.cells.includes(m - 3), z.cells.includes(m + 2), z.cells.includes(m + 3), t.end_]).toEqual([m, true, false, false, null]);
  });
  it('c4 mon.blackfire-hound.ember-trail (9163, 1355): a teleport into it hurts, and a second one again', () => {
    const t = go('scn.mire-1', 'none'), q = 18 * t.s.map.w + 18; flat(t, q);
    t.ops('', [{ op: 'arrive', key: 'c4', units: [{ m: 'mon.blackfire-hound' }], at: '$q' } as never], { q: placeAt(q) });
    const h = t.s.units.at(-1)!.id; sit(t, q - 4, 0, h); t.run((g) => { g.push('move', { u: h, mode: 'walk', path: Array.from({ length: 5 }, (_, i) => [q - 3 + i, 'w']), max: 48, move: 1 } as never); });
    const c = t.s.zones.find((z) => z.name === 'Ember Trail')!.cells[0]; t.set((s) => { s.units[h].at = 'gone'; });
    port(sit(t, c - 2), c); const a = hurt(t); port(port(t, c - 2), c); expect([a, hurt(t)]).toEqual([1, 2]);
  });
});

describe('areas that ask or do something once somebody enters', () => {
  const RULES: [string, number, string][] = [['scn.greenmark-4.webbed-sections-movement-penalty', 12289, 'fx.scn-greenmark-2.web'], ['scn.mire-4.corrupted-muck', 14529, 'scn.mire-4.corrupted-muck']];
  for (const [id, line, rule] of RULES) {
    it(`c4 ${id} (${line}, 1355, 1325): a teleport, a flight, and a fall into it make one Check each, and a flight or an activation that ends above it none`, () => {
      const by = (f: (t: Scene, q: number) => void): number => { const [t, q] = zoneOf(area(rule)); f(t, q); return checks(t); };
      expect([
        by((t, q) => { port(sit(t, q - 2), q + 1); }),
        by((t, q) => { move(sit(wings(t, false), q - 1), [[q, 'f'], [q + 1, 'f']], 'fly'); }),
        by((t, q) => { drop(sit(wings(t), q + 1, 4)); }),
        by((t, q) => { sit(wings(t), q + 1, 4).run((g) => { g.fire('actEnd', { u: t.id('A1') }); }); }),
      ]).toEqual([1, 1, 1, 0]);
    });
    it(`c4 ${id} (${line}, 1359): pushed off a ledge into it they enter once, also when the ledge is part of it`, () => {
      expect([-1, 0].map((k) => { const [t, q] = zoneOf(area(rule), (a) => ({ [a - 1]: 4, ...(k ? {} : { [a]: 4 }) })); shove(sit(t, q - 1), k ? 1 : 2); if (t.u('A1').z !== 0) throw new Error('did not fall'); return checks(t); })).toEqual([1, 1]);
    });
    it(`c4 ${id} (${line}, 836, R-327): in the air above it, and pushed onto a ledge that is part of it, they enter it there`, () => {
      const [t, q] = zoneOf(area(rule), (a) => ({ [a + 1]: 4 })); shove(sit(wings(t), q, 4), 1); expect([t.u('A1').sq - q, t.u('A1').z, checks(t)]).toEqual([1, 4, 1]);
    });
  }
  const M = 'sec.mire.', LIST: [string, number, string, RegExp][] = [[`${M}leech-infested-shallows`, 11806, 'scn.mire-1', /Leech/], [`${M}bubbling-tar-pit`, 11826, 'scn.mire-1', /Tar Pit/], [`${M}territorial-lizardfolk-warrior`, 11892, 'scn.mire-1', /Lily/], [`${M}whispering-willows-of-despair`, 11900, 'scn.mire-1', /Willows/], [`${M}ancient-crocodiles-hoard`, 11919, 'scn.mire-1', /Hoard/], ['sec.greenmark.fey-circle-of-illusions', 11277, 'scn.greenmark-1', /./], ['sec.undermarches.cavern-fungus-grove-hazard-and-boon', 11467, 'scn.undermarches-1', /Fungus Grove/]];
  for (const [id, line, scn, name] of LIST) for (const above of [false, true]) it(above ? `c4 ${id} (${line}, 836, R-327): whoever is in the air above it, and is pushed onto a ledge that is part of it, enters it there` : `c4 ${id} (${line}, 1355, 1325): a teleport, a flight, and a fall into it count, and a flight above it does not`, () => {
    const by = (f: (t: Scene, q: number, n: number) => void): boolean => {
      const t = go(scn, id), w = t.s.map.w, z = t.s.zones.find((x) => name.test(x.name))!.cells, q = Math.min(...z), n = z.filter((c) => ((c / w) | 0) === ((q / w) | 0)).length; flat(t, q);
      t.set((s) => { for (const g of s.groups) if (g.x?.sec === id) { g.awake = false; for (const i of g.units) Object.assign(s.units[i], { at: 'in', sq: s.map.type.length - 3 } /* D-845: far off, so that nothing but the water wakes them */); } }); f(t, q, n);
      return /lizardfolk|crocodiles/.test(id) ? t.evs('wake').some((e) => /Hoard|Lily|Lizardfolk/.test(String((e as { why?: string }).why))) /* D-845: the water wakes them, to strike once */ || t.evs('attack').length > 0 : t.evs('check').length + t.evs('damage').length + Number(t.u('A1').x?.leeches ?? 0) > 0;
    };
    const fly = (t: Scene, q: number, d: number): void => { move(sit(wings(t, false), q - 1), Array.from({ length: d }, (_, i) => [q + i, 'f']), 'fly'); if (t.u('A1').sq !== q + d - 1) throw new Error('did not fly'); };
    if (above) return void expect(by((t, q) => { flat(t, q, { [q + 1]: 4 }); shove(sit(wings(t), q, 4), 1); if (t.u('A1').z !== 4) throw new Error('not on the ledge'); })).toBe(true);
    expect([by((t, q) => { port(sit(t, q - 2), q); }), by((t, q) => fly(t, q, 1)), by((t, q) => { drop(sit(wings(t), q, 4)); }), by((t, q, n) => fly(t, q, n + 1))]).toEqual([true, true, true, false]);
  });
});

describe('rule.9-5.movement-priorities', () => {
  it('c4 rule.9-5.movement-priorities (7698): a web is a hazard to a Wolf and not to the Broodmother, and what asks Heroes alone is a hazard to no Monster', () => {
    const hot = (rule: string, m: string): boolean => { const [t, q] = zoneOf(area(rule)); t.ops('', [{ op: 'arrive', key: 'c4', units: [{ m }], at: '$q' } as never], { q: placeAt(q + 6) }); return moverOf(t.s, t.s.units.at(-1)!, 'walk').hot.includes(q); };
    expect([hot('fx.scn-greenmark-2.web', 'mon.dire-wolf'), hot('fx.scn-greenmark-2.web', 'mon.broodmother-spider'), hot('scn.mire-4.corrupted-muck', 'mon.dire-wolf')]).toEqual([true, false, false]);
  });
});

describe('mon.ice-wyrm.terror-aura', () => {
  const W = 'mon.ice-wyrm', A = { plain: [0, 0, 0, 0] as never }, n = (rows: string[], who: object): number => table({ rows, who: { A, ...who } } as never).start('A').last.filter((e) => e.t === 'check').length;
  /** A stands `x` right of and `y` below the last square of the Wyrm. */
  const off = (x: number, y: number): string[] => Array.from({ length: Math.max(2, y + 2) }, (_, r) => Array.from({ length: x + 3 }, (_, c) => (r < 2 && c < 2 ? 'W' : r === y + 1 && c === x + 1 ? 'A' : '.')).join(''));
  // RC531 13811: "within 6" of this Monster" is a distance counted on the grid (2.6: 1.5" a diagonal), no longer an Aura (RC529 13707).
  it('c4 mon.ice-wyrm.terror-aura (13811, 2.6): a grid distance, so 6" straight is within, and 5" by 3" (6.5"), 5" by 4", and 7" are not', () => {
    expect([[6, 0], [5, 3], [5, 4], [7, 0]].map(([x, y]) => n(off(x, y), { W: { m: W } }))).toEqual([1, 0, 0, 0]);
  });
  it('c4 mon.ice-wyrm.terror-aura (13811, 500): with two Wyrms, one beyond a wall, one Check is made', () => {
    expect(n(['WW.A.#.XX', 'WW...#.XX', '.....#...', '.....#...'], { W: { m: W }, X: { m: W } })).toBe(1);
  });
});

describe('who wins (12015, R-332)', () => {
  const board = (id: string): Scene => scene(id, { mode: 'pvpve', size: 2 }).clear(true) as Scene;
  const give = (t: Scene, side: Side, n: number, kind: Coin['kind']): void => { t.set((s) => { (s.parties[side]!.coins as unknown[]).push({ n, why: 'x', kind, banked: false }); }); };
  const last = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const x of who) s.units[t.id(x)].at = 'escaped'; s.round = t.j.def.rounds; }).round() as Scene;
  for (const [id, line] of [['scn.pale-city-3', 13599], ['scn.pale-city-4', 13659], ['scn.ashlands-1', 12538]] as const) it(`c4 ${id} (${line}): whoever escaped with nothing ties at 0 with a party that stayed, and the total Coin Value decides`, () => {
    const t = board(id); give(t, 1, 40, 'cv'); last(t, 'A1'); expect(t.end_).toMatchObject({ winner: 1 });
  });
  it('c4 scn.ashlands-1 (12540): as much on both sides, so the most Monster CV wins', () => { const t = board('scn.ashlands-1'); give(t, 0, 12, 'loot'); give(t, 0, 4, 'cv'); give(t, 1, 10, 'loot'); give(t, 1, 6, 'cv'); last(t, 'A1', 'B1'); expect(t.end_).toMatchObject({ winner: 1 }); });
});

describe('reinforcement events', () => {
  const MINION = 'mon.frozen-skeleton';
  it('c4 rule.10-6-8 (14973): the Monster of these tests is a Minion', () => { expect(roleOf(MINION)).toBe('Minion'); });
  const ev = (key: string, units: object[], more = {}): Op => ({ op: 'arrive', units, at: 'self', within: 8, key, ...more }) as Op;
  const here = (t: Scene, m: string): number => t.s.units.filter((u) => u.key === m && u.at === 'in').length;
  it('c4 rule.10-6-8 (14973): six Minions of one rule and no seventh, another rule has six of its own, and the defeated make room', () => {
    const t = go('scn.mire-1', 'none'), m = MINION, e = (k: string, n: number): void => { t.ops('A1', [ev(k, [{ m, n }])]); };
    e('a', 4); e('a', 4); const a = here(t, m); e('a', 1); const b = here(t, m); e('b', 1); const c = here(t, m); t.set((s) => { s.units.find((u) => u.key === m && u.at === 'in')!.at = 'dead'; }); e('a', 4);
    expect([a, b, c, here(t, m)]).toEqual([6, 6, 7, 7]);
  });
  it('c4 rule.10-5-8 (14812): an event at the limit of Minions uses none of the two of a Monster Phase, one that brings a single Minion does, and the third fails', () => {
    const t = go('scn.mire-1', 'none'), m = MINION, e = (k: string, n: number): void => { t.ops('A1', [ev(k, [{ m, n }])]); };
    e('a', 6); t.set((s) => { s.phase = 'monster'; delete s.scen.$sent; }); e('a', 1); e('a', 1); e('b', 1); e('c', 1); e('d', 1);
    expect(here(t, m)).toBe(8);
  });
});
