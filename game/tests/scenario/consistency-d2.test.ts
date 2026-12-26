// What consistency-d2 corrected: the Aura of a collapse marker is measured again when the ground changes (706, R-329), and an area of a Power that harms whoever enters it is a hazard (1405, 7698, R-331).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { ready } from '../kit.ts';
import { C } from '../../src/engine/index.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { G2, occFor } from '../../src/engine/space.ts';

beforeAll(async () => { await load(); await ready('monsters-basic', 'druidic-2', 'druidic-3', 'divine-2'); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const flat = (t: Scene, walls: number[] = []): Scene => t.set((s) => { s.map = { ...s.map, type: s.map.type.map((_, i) => (walls.includes(i) ? 3 : 0)), tags: s.map.tags.map(() => 0), elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = []; for (const u of s.units) if (u.kind === 'hero') { u.sq = 0; u.hp = u.hpMax = 60; } s.terrKey = `d2:${walls}`; });
const sit = (t: Scene, q: number, id = t.id('A1')): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] }); });
const walk = (t: Scene, path: number[]): Scene => t.run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: path.map((q) => [q, 'w']), max: 48, move: 1 } as never); });
const hurt = (t: Scene): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === t.id('A1')).length;
const wall = (t: Scene, q: number): Scene => t.ops('A1', [{ op: 'zone', shape: { rect: [1, 3] }, at: '$q', until: 'roundEnd', name: 'Wall', terrain: { type: 3 }, rule: { name: 'Wall' } } as never], { q: placeAt(q) }) as Scene;

describe('clock.collapse', () => {
  const lay = (walls: (m: number, w: number) => number[] = () => []): [Scene, number] => {
    const t = scene('scn.ashlands-1', { size: 2, rec: bare }).clear(true) as Scene, m = t.cells('centre')[0]; flat(t, walls(m, t.s.map.w));
    t.set((s) => { for (const o of s.objs) if (o.x?.primary) { o.sq = m + 2; delete o.cells; } s.round = 4; }); return [t, m];
  };
  const row = (m: number, w: number): number[] => [-1, 0, 1].map((r) => m + 1 + r * w);
  it('d2 clock.collapse (14793, 706, R-329): an objective behind a wall that ends with the round is buried in that same round, and one behind a lasting wall is not', () => {
    const [t, m] = lay(); wall(t, m + 1); t.round(); const [u] = lay(row); u.round();
    expect([t.end_, u.end_]).toMatchObject([{ why: 'The Collapse has buried every Primary Objective that was left.' }, null]);
  });
  it('d2 clock.collapse (706, R-329): a wall raised later shields the ground behind it while it stands, and no longer', () => {
    const [t, m] = lay(); t.set((s) => { for (const o of s.objs) if (o.x?.primary) o.sq = 30; }).fire('roundEnd'); wall(t, m + 1);
    walk(sit(t, m + 4), [m + 3, m + 2]); const a = hurt(t); t.ops('A1', [{ op: 'endZone', zone: 'Wall' } as never]); expect([a, hurt(t)]).toEqual([0, 0]);
    walk(t, [m + 3]); expect(hurt(t)).toBe(1);
  });
});

describe('areas of Powers as hazards (1405, 7698, R-331)', () => {
  const nested = (p: string): string => { const l = [...C.rules.keys()].filter((k) => k.startsWith(`${p}#`)); if (l.length !== 1) throw new Error(l.join(' ')); return l[0]; };
  /** The area of A2 in the open, 3" on a side, with a Wolf 3" west of it. */
  const field = (rule: unknown, x = {}): [Scene, number, number, number] => {
    const t = scene('scn.mire-1', { size: 2, lvl: 1, sec: 'none', rec: bare, mode: 'pvpve' }).clear(true) as Scene, w = t.s.map.w, m = 18 * w + 18; flat(t); t.set((s) => { s.global = s.global.filter((y) => !/scn/.test(y.r)); });
    t.ops('A2', [{ op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', rule, name: 'd2', at: '$q', v: { spi: 1, die: 0 }, ...x } as never], { q: placeAt(m) });
    t.ops('', [{ op: 'arrive', key: 'd2', units: [{ m: 'mon.dire-wolf' }], at: '$q', awake: true } as never], { q: placeAt(m - 5) });
    const q = m - w - 1, id = t.s.units.at(-1)!.id; sit(t, q - 3, id); return [t, q, w, id];
  };
  const hot = (t: Scene, id: number, q: number): boolean => moverOf(t.s, t.s.units[id], 'walk').hot.includes(q);
  for (const [p, line, done] of [['pow.druidic.spike-growth', 6925, 'fx.druidic-2.spiked'], ['pow.druidic.wildfire-ring', 7141, 'fx.druidic-3.burnt']] as const) {
    it(`d2 rule.9-5.movement-priorities (7698, ${line}): the area of ${p} is a hazard to an enemy, and no more once it has harmed them this round`, () => {
      const [t, q, , id] = field(nested(p)), a = hot(t, id, q); t.ops('', [{ op: 'grant', to: '$x', rule: done, until: 'roundEnd' } as never], { x: id }); expect([a, hot(t, id, q)]).toEqual([true, false]);
    });
    it(`d2 rule.4-4-9 (1405, ${line}, R-331): a failed Jump over ${p} of the other party ends before it, and that of its own party goes on`, () => {
      const [t, q] = field(nested(p)), end = (n: string): number => { const id = t.id(n); sit(t, q - 1, id); const r = jumpFail(G2(t.s), occFor(t.s, t.s.units[id]), moverOf(t.s, t.s.units[id], 'walk'), q - 1, q + 3).sq - q; sit(t, 0, id); return r; };
      expect([end('B1'), end('A1')]).toEqual([-1, 2]);
    });
  }
  it('d2 rule.9-5.movement-priorities (7698, 6934): the squares from which a Wall of Vines is touched are a hazard, and once it has harmed the Monster they are none', () => {
    const [t, q, w, id] = field(nested('pow.druidic.wall-of-vines'), { shape: { rect: [1, 3] }, terrain: { type: 3 }, rim: true }), v = t.s.zones.find((z) => z.name === 'd2')!.cells[0];
    const a = [v - 1, v - w - 1, v - 2].map((c) => hot(t, id, c)); t.run((g) => { g.push('move', { u: id, mode: 'walk', path: [[q - 2, 'w'], [q - 1, 'w'], [q, 'w']], max: 48, move: 1 } as never); });
    if (!t.evs('damage').length) throw new Error('did not touch it'); sit(t, q - 4, id); expect([a, hot(t, id, v - 1)]).toEqual([[true, true, false], false]);
  });
  it('d2 rule.9-5.movement-priorities (7698, R-331): an area that heals, slows, or harms only others is no hazard to a Monster', () => {
    const on = (x: object): object => ({ name: 'x', on: [{ at: 'enters', ...x }] }), dmg = { op: 'damage', to: 'self', roll: '1', type: 'arcane' };
    expect([on({ who: 'enemy', do: [dmg] }), on({ who: 'ally', do: [dmg] }), on({ who: 'any', if: 'self.hero', do: [dmg] }), on({ who: 'any', do: [{ op: 'heal', to: 'self', roll: '1' }] }), on({ who: 'any', do: [{ op: 'if', if: 'self.hero', then: [dmg] }] }), on({ who: 'any', do: [{ op: 'check', who: 'self', ab: 'DEX', fail: [dmg] }] })]
      .map((r) => { const [t, q, , id] = field(r); return hot(t, id, q); })).toEqual([true, false, false, false, false, true]);
  });
});
