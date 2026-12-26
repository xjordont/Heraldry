// The audit of consistency-d2: the Aura of a collapse marker, and what counts as a hazard (R-329 to R-331). Every expected result comes from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { ready } from '../kit.ts';
import { C } from '../../src/engine/index.ts';
import { moverOf } from '../../src/engine/move.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { area, G2, occFor } from '../../src/engine/space.ts';
import type { State } from '../../src/engine/types.ts';
import { play } from '../../tools/play.ts';

let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { await load(); db = await ready('monsters-basic', 'druidic-2', 'druidic-3', 'divine-2', 'divine-3', 'arcane-2'); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec: 'none', rec: bare, ...o }).clear(true).set((s) => { for (const u of s.units) if (u.kind === 'hero') u.hp = u.hpMax = 60; });
const flat = (t: Scene, walls: number[] = [], kind = 3): Scene => t.set((s) => { s.map = { ...s.map, type: s.map.type.map((_, i) => (walls.includes(i) ? kind : 0)), tags: s.map.tags.map(() => 0), elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = []; for (const u of s.units) if (u.kind === 'hero') u.sq = 0; s.terrKey = `e2:${walls}`; });
const sit = (t: Scene, q: number, id = t.id('A1')): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] }); });
const beast = (t: Scene, q: number, m = 'mon.dire-wolf'): number => { t.ops('', [{ op: 'arrive', key: 'e2', units: [{ m }], at: '$q', awake: true } as never], { q: placeAt(q) }); const u = t.s.units.at(-1)!; sit(t, q, u.id); return u.id; };
const count = (t: Scene, k: string, id: number): number => t.evs(k as never).filter((e) => (e as unknown as { u: number }).u === id).length;

describe('clock.collapse (14793, 706, 739, R-329)', () => {
  /** The first marker lies in the centre m, and the only Primary Objectives 2" east of it. A1 knows the Power. */
  const lay = (power: string, cls: string): [Scene, number, number] => {
    const t = go('scn.ashlands-1', { lvl: 7, rec: { ...bare, A1: { cls, powers: [power], items: [], talents: [], ab: [0, 0, 5, 5] } as never } }), m = t.cells('centre')[0], w = t.s.map.w; flat(t);
    t.set((s) => { for (const o of s.objs) if (o.x?.primary) { o.sq = m + 2; delete o.cells; } s.round = 4; const u = s.units[t.id('A1')]; u.nrg = 9; u.ap = 6; }); sit(t, m - 5 * w); return [t, m, w];
  };
  for (const [p, cls] of [['pow.druidic.wall-of-vines', 'cls.druid'], ['pow.arcane.arcane-barrier', 'cls.wizard']] as const) it(`e2 clock.collapse: ${p}, really cast between the centre and the objective, does not save it when the round ends`, () => {
    const [t, m, w] = lay(p, cls); t.start('A1').dice([20, 15]).act(`power:${p}`, { at: [(m + 1) % w, (m / w) | 0], dir: m + 1 + w } as never); const up = G2(t.s).type[m + 1]; t.free().end(); t.round();
    expect([up, t.end_?.why]).toEqual([3, 'The Collapse has buried every Primary Objective that was left.']);
  });
  it('e2 clock.collapse: a wall raised and gone during Round 5 buries nothing before the round ends, and a carried objective is never buried (14806)', () => {
    const [t, m] = lay('pow.druidic.wall-of-vines', 'cls.druid'); t.set((s) => { for (const o of s.objs) if (o.x?.primary) o.sq = 30; }).round();
    const wall = (q: number): Scene => t.ops('A1', [{ op: 'zone', shape: { rect: [1, 3] }, at: '$q', until: 'roundEnd', name: 'Wall', terrain: { type: 3 }, rule: { name: 'Wall' } } as never], { q: placeAt(q) }) as Scene;
    wall(m + 1); const a = t.s.zones.find((z) => z.r === 'fx.clock.rubble')!.cells.includes(m + 2); t.ops('A1', [{ op: 'endZone', zone: 'Wall' } as never]);
    const b = t.s.zones.find((z) => z.r === 'fx.clock.rubble')!.cells.includes(m + 2); expect([a, b, t.end_]).toEqual([false, true, null]);
    wall(m + 1); t.set((s) => { for (const o of s.objs) if (o.x?.primary) { o.sq = m + 2; o.held = t.id('A1'); } }).round(); expect(t.end_).toBeNull();
  });
  it('e2 clock.collapse: in whole battles the ground of each marker is what its Aura reaches now, after every answer', () => {
    let seen = 0; const wrong: string[] = [];
    const see = (_: State, __: unknown, s: State): void => { for (const z of s.zones) if (z.r === 'fx.clock.rubble') { seen++; if (String(area(s, { aura: 3 }, { at: z.v!.at })) !== String(z.cells) || String(s.patches.find((p) => p.zone === z.id)?.cells) !== String(z.cells)) wrong.push(`${s.scen.id} ${s.round}`); } };
    for (const scenario of ['scn.ashlands-1', 'scn.ashlands-2', 'scn.pale-city-1', 'scn.undermarches-1', 'scn.undermarches-2', 'scn.sun-drowned-2']) for (const seed of [1, 2]) { const r = play(db, { seed, scenario, mode: 'pve', size: 2, bot: 'scripted' }, { see: see as never, replay: true, every: 50 }); expect(r.bad, `${scenario} ${seed}`).toBeUndefined(); }
    expect(wrong).toEqual([]); expect(seen).toBeGreaterThan(50);
  }, 600_000);
});

describe('what is a hazard (1405, 7698, R-331)', () => {
  const nested = (p: string): string => { const l = [...C.rules.keys()].filter((k) => k.startsWith(`${p}#`) && C.rules.get(k)!.on.some((x) => x.at === 'enters')); if (l.length !== 1) throw new Error(l.join(' ')); return l[0]; };
  for (const [p, line] of [['pow.divine.spirit-guardians', 6225], ['pow.divine.luminous-wall', 6177], ['tal.rogue.scatter-caltrops', 2847], ['gear.snare', 4651]] as const) it(`e2 rule.9-5.movement-priorities, rule.4-4-9: ${p} (${line}) is a hazard to enemies of its owner alone`, () => {
    const t = go('scn.mire-1', { mode: 'pvpve' }), w = t.s.map.w, m = 18 * w + 18; flat(t); t.set((s) => { s.global = []; });
    t.ops('A2', [{ op: 'zone', shape: { rect: [1, 1] }, until: 'adventure', rule: nested(p), name: 'e2', at: '$q', v: { spi: 1, die: 0 } } as never], { q: placeAt(m) }); const wolf = beast(t, m - 6);
    const end = (id: number): number => { sit(t, m - 1, id); const u = t.s.units[id], r = jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), m - 1, m + 2).sq; sit(t, 0, id); return r - m; };
    expect([end(t.id('B1')), end(t.id('A1')), end(wolf)]).toEqual([-1, 1, -1]);
  });

  /** A trap whose text harms or tests the first who moves onto it, or near it, alone on a flat board. */
  const trap = (sec: string, key: string): [Scene, number, number] => { const scn = sec.startsWith('scn') ? sec : `scn.${sec.split('.')[1]}-1`, t = go(scn, sec === scn ? {} : { sec }), o = t.obj(key); flat(t); t.set((s) => { for (const x of s.objs) if (x.key !== key) x.gone = true; const y = s.objs.find((x) => x.key === key)!; y.sq = 18 * s.map.w + 18; }); return [t, 18 * t.s.map.w + 18, o.id]; };
  for (const [sec, key, line] of [['sec.sun-drowned.ancient-tomb-entrance-hazard', 'plate', 11710], ['sec.pale-city.icy-rune-hazard', 'rune1', 11582], ['sec.pale-city.glyph-of-absolute-zero', 'glyph', 11665]] as const) {
    it(`e2 rule.4-4-9 (1405, ${line}, R-331): a failed Jump over the marker of ${sec} ends before it, and not on it`, () => {
      const [t, q] = trap(sec, key); sit(t, q - 1); t.dice([20, 2], [20, 2], [20, 2], [10, 1], [6, 1], [6, 1]).run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: [[q + 1, 'j']], max: 48, move: 1 } as never); });
      expect([t.u('A1').sq - q, count(t, 'damage', t.id('A1'))]).toEqual([-1, 0]);
    });
  }
  it('e2 rule.9-5.movement-priorities (7698, 11710): of two gaps that are as near, a Monster takes the one without the Pressure Plate', () => {
    const over = [-1, 1].map((side) => {
      const [t, q] = trap('sec.sun-drowned.ancient-tomb-entrance-hazard', 'plate'), w = t.s.map.w, mid = q - side * w, col = q % w;
      const o = t.obj('plate').sq; flat(t, Array.from({ length: t.s.map.h }, (_, y) => y * w + col).filter((c) => c !== q && c !== mid - side * w), 2); if (o !== q) throw new Error('moved');
      const id = beast(t, mid - 3); t.set((s) => { s.units[t.id('A2')].at = 'gone'; }); sit(t, mid + 4); t.run((g) => { g.s.phase = 'monster'; g.push('activation', { u: id }); });
      const steps = t.evs('step').filter((e) => (e as unknown as { u: number }).u === id).map((e) => (e as unknown as { sq: number }).sq); if (!steps.some((c) => c % w > col)) throw new Error(`did not pass: ${steps}`); return steps.includes(q);
    });
    expect(over).toEqual([false, false]);
  });
});
