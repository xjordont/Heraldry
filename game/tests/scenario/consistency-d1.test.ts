// What consistency-d1 corrected beyond the tests of the audit c4: when a hazard may hurt afresh (R-330), who comes down out of the air onto the ground of an area (R-327), where the Aura of a collapse marker stops (R-329), and which areas are hazards for a failed Jump (R-331).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { ready } from '../kit.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { G2, occFor } from '../../src/engine/space.ts';

beforeAll(async () => { await load(); await ready('monsters-basic'); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); for (const u of s.units) if (u.kind === 'hero') { u.hp = u.hpMax = 60; } });
/** Level and bare ground on the whole map, with these squares at these heights, and the Heroes out of the way. */
const flat = (t: Scene, high: Record<number, number> = {}): Scene => t.set((s) => { s.map = { ...s.map, type: s.map.type.map(() => 0), tags: s.map.tags.map(() => 0), elev: s.map.elev.map((_, i) => high[i] ?? 0) }; s.patches = []; for (const u of s.units) if (u.kind === 'hero') u.sq = 0; s.terrKey = `d1:${JSON.stringify(high)}`; });
const field = (rule: unknown, high: (q: number, w: number) => Record<number, number> = () => ({}), x = {}): [Scene, number, number] => {
  const t = go('scn.mire-1', 'none'), w = t.s.map.w, m = 18 * w + 18; flat(t);
  t.ops('', [{ op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', rule, name: 'd1', at: '$q', ...x } as never], { q: placeAt(m) });
  const q = Math.min(...t.s.zones.find((z) => z.name === 'd1')!.cells); flat(t, high(q, w)); return [t, q, w];
};
const sit = (t: Scene, q: number, up = 0): Scene => t.set((s) => { Object.assign(s.units[t.id('A1')], { sq: q, at: 'in', z: grid(s).elev[q] + up }); });
const wings = (t: Scene): Scene => t.set((s) => { s.units[t.id('A1')].ap = 4; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 12 }, { q: 'custom', if: "e('k') == 'hover'" }] } } as never]);
const walk = (t: Scene, path: number[]): Scene => t.run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: path.map((q) => [q, 'w']), max: 48, move: 1 } as never); });
const port = (t: Scene, sq: number, k = 'teleport'): Scene => t.run((g) => { g.push('place', { u: t.id('A1'), sq, by: t.id('A1'), k } as never); });
const drop = (t: Scene): Scene => t.run((g) => { const u = g.s.units[t.id('A1')]; g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: -1 } as never); });
const shove = (t: Scene, d: number, dir = 3): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: t.id('A1') });
const count = (t: Scene, k: string): number => t.evs(k as never).filter((e) => (e as unknown as { u: number }).u === t.id('A1')).length;

const RUBBLE = 'fx.clock.rubble', WEB = 'fx.scn-greenmark-2.web', MUCK = 'scn.mire-4.corrupted-muck';
describe('once for each movement, forced movement, fall, or teleport (905, 1355, R-330)', () => {
  it('d1 clock.collapse (14793, 905, R-330): two falls into it hurt twice, and a teleport from one square of it to another hurts again', () => {
    const [t, q] = field(RUBBLE, undefined, { hazard: true }); wings(t); drop(sit(t, q + 1, 4)); const a = count(t, 'damage'); drop(sit(t, q + 1, 4)); const b = count(t, 'damage'); port(t, q + 2); expect([a, b, count(t, 'damage')]).toEqual([1, 2, 3]);
  });
  it('d1 clock.collapse (14793, 905, 1415): pushed across it and over a ledge inside it, the fall is the end of that Push, so it hurts once, and the next fall hurts afresh', () => {
    const [t, q] = field(RUBBLE, (a) => ({ [a - 1]: 4, [a]: 4 }), { hazard: true }); shove(sit(t, q - 1), 2); const a = count(t, 'damage'), z = t.u('A1').z; wings(t); drop(sit(t, q + 2, 4)); expect([a, z, count(t, 'damage')]).toEqual([1, 0, 2]);
  });
});

describe('rule.2-9-4', () => {
  it('d1 rule.2-9-4 (905, 1415): pushed through one feature of the map and over a ledge inside it, they suffer it once, and another feature below as well', () => {
    const run = (two: boolean): number => {
      const [t, q] = field({ name: 'x' }, (a) => ({ [a]: 4, [a + 1]: 4 })), l = two ? [[q + 1], [q + 2]] : [[q + 1, q + 2]];
      t.set((s) => { const tags = s.map.tags.slice(), feat = new Int16Array(s.map.feat), features = s.map.features.slice(); for (const cells of l) { for (const c of cells) { tags[c] |= 4; feat[c] = features.length; } features.push({ id: `d1${features.length}`, name: 'Fire', cells, hazard: { roll: '1d6', type: 'fire' } } as never); } s.map = { ...s.map, tags, feat, features }; s.terrKey += 'f'; });
      shove(sit(t, q), 2); if (t.u('A1').sq !== q + 2 || t.u('A1').z !== 0) throw new Error('did not fall'); return count(t, 'damage');
    };
    expect([run(false), run(true)]).toEqual([1, 2]);
  });
});

describe('out of the air onto the ground of the same area (836, 1355, R-327)', () => {
  for (const [id, line, rule] of [['scn.greenmark-4.webbed-sections-movement-penalty', 12289, WEB], ['scn.mire-4.corrupted-muck', 14529, MUCK]] as const) {
    it(`d1 ${id} (${line}, 1355): a teleport out of the air above it down into it is an entry, and one from its ground to its ground is none`, () => {
      const by = (up: number): number => { const [t, q] = field(rule); port(sit(wings(t), q, up), q + 1); if (t.u('A1').z !== 0) throw new Error('in the air'); return count(t, 'check'); };
      expect([by(4), by(0)]).toEqual([1, 0]);
    });
    it(`d1 ${id} (${line}, 836): a Push from its ground onto more of its ground is no entry, nor is one that stays in the air above it`, () => {
      expect([0, 4].map((up) => { const [t, q] = field(rule); shove(sit(wings(t), q, up), 1); return count(t, 'check'); })).toEqual([0, 0]);
    });
  }
  it('d1 rule.4-4-5 (R-327): an area that does not speak of the ground is entered once, in the air or on it', () => {
    const [t, q] = field({ name: 'Mist', on: [{ at: 'enters', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1', type: 'arcane' }] }] }, (a) => ({ [a + 1]: 4 }));
    wings(t); shove(sit(t, q - 1, 4), 1); const a = count(t, 'damage'); shove(t, 1); expect([a, t.u('A1').sq - q, count(t, 'damage')]).toEqual([1, 1, 1]);
  });
});

describe('clock.collapse', () => {
  it('d1 clock.collapse (14793, 739, R-329): an objective in the open within 3" is buried, one round the end of a wall in plain sight too, and one behind the wall is not', () => {
    const lost = (at: (m: number, w: number) => number): boolean => {
      const t = scene('scn.ashlands-1', { size: 2 }).clear(true) as Scene, w = t.s.map.w, m = t.cells('centre')[0]; flat(t);
      t.set((s) => { const type = s.map.type.slice(); for (let r = -1; r <= 0; r++) type[m + r * w + 1] = 3; s.map = { ...s.map, type }; s.terrKey += 'wall'; for (const o of s.objs) if (o.x?.primary) { o.sq = at(m, w); delete o.cells; } s.round = 4; });
      t.fire('roundEnd').judge(); return t.end_ !== null;
    };
    expect([lost((m) => m - 3), lost((m, w) => m + 2 * w + 1), lost((m) => m + 2)]).toEqual([true, true, false]);
  });
});

describe('hazards for a failed Jump and for the ways of a Monster (1405, 7698, R-331)', () => {
  const LIST: [string, number, string, RegExp, boolean][] = [
    ['sec.greenmark.fey-circle-of-illusions', 11277, 'scn.greenmark-1', /Mushroom Ring/, false],
    ['sec.greenmark.entangling-bramble-patch', 11232, 'scn.greenmark-1', /Brambles/, false],
    ['sec.mire.territorial-lizardfolk-warrior', 11892, 'scn.mire-1', /Lily/, true],
    ['sec.mire.ancient-crocodiles-hoard', 11919, 'scn.mire-1', /Hoard/, false],
    ['sec.mire.grasping-mangrove-thicket-maze', 11833, 'scn.mire-1', /Maze/, true],
  ];
  /** Where a failed Jump over the first square of the area leaves the Hero, who starts 2" before it, and whether a Wolf counts it as a hazard. */
  const look = (id: string, scn: string, name: RegExp, more: (t: Scene) => void = () => {}): [number, boolean] => {
    const t = go(scn, id), w = t.s.map.w, c = t.s.zones.find((x) => name.test(x.name))!.cells.slice(), m = 18 * w + 18; flat(t);
    t.set((s) => { for (const z of s.zones) if (name.test(z.name)) z.cells = [m, m + w]; for (const u of s.units) if (u.kind !== 'hero' && u.at === 'in') u.sq = 2 * w + 2 + 3 * u.id; for (const o of s.objs) if (o.sq >= 0) o.sq = 30; }); if (!c.length) throw new Error('no area');
    // The board was cleared: whoever guards the area is back.
    t.set((s) => { for (const g of s.groups) if (g.x?.sec === id) for (const i of g.units) Object.assign(s.units[i], { at: 'in', hp: s.units[i].hpMax, sq: 2 * w + 2 + 3 * i }); });
    more(t); sit(t, m - 2); t.ops('', [{ op: 'arrive', key: 'd1', units: [{ m: 'mon.dire-wolf' }], at: '$q' } as never], { q: placeAt(m + 8 * w) });
    const s = t.s, u = t.u('A1'), wolf = s.units.at(-1)!;
    return [jumpFail(G2(s), occFor(s, u), moverOf(s, u, 'walk'), m - 2, m + 1).sq - m, moverOf(s, wolf, 'walk').hot.includes(m)];
  };
  for (const [id, line, scn, name, beasts] of LIST) it(`d1 ${id} (${line}, 1405, R-331): a failed Jump over it ends before it, and a Monster goes round it ${beasts ? 'too' : 'only if it speaks to Monsters'}`, () => {
    expect(look(id, scn, name)).toEqual([-1, beasts]);
  });
  it('d1 sec.greenmark.fey-circle-of-illusions (11277): once a Hero has entered the Ring it tests nobody, so it is no hazard any more', () => {
    expect(look('sec.greenmark.fey-circle-of-illusions', 'scn.greenmark-1', /Mushroom Ring/, (t) => t.set((s) => { s.scen.ringSprung = 1; }))).toEqual([0, false]);
  });
  for (const [id, line, name] of [['sec.mire.territorial-lizardfolk-warrior', 11892, /Lily/], ['sec.mire.ancient-crocodiles-hoard', 11919, /Hoard/]] as const) it(`d1 ${id} (${line}): with nobody left to attack whoever enters, it is no hazard any more`, () => {
    expect(look(id, 'scn.mire-1', name, (t) => t.set((s) => { for (const g of s.groups) if (g.x?.sec === id) for (const i of g.units) Object.assign(s.units[i], { at: 'dead', hp: 0 }); }))).toEqual([0, false]);
  });
  it('d1 rule.9-5.movement-priorities (7698, R-331): whoever may tread there unharmed has no hazard there', () => {
    const at = (rule: unknown): number[] => { const [t, q] = field(rule), s = t.s; sit(t, q - 2); return jumpFail(G2(s), occFor(s, t.u('A1')), moverOf(s, t.u('A1'), 'walk'), q - 2, q + 1).sq === q - 1 ? [1] : [0]; };
    const rule = (who: string): object => ({ name: 'x', on: [{ at: 'enters', who: 'any', if: `${who} && treads(self, 'enters')`, do: [{ op: 'damage', to: 'self', roll: '1', type: 'arcane' }] }] });
    expect([at(rule('self.hero')), at(rule('self.monster')), at(rule("e('kind') != 'fly'"))]).toEqual([[1], [0], [1]]);
  });
});
