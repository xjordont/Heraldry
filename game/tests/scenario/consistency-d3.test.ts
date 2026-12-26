// What consistency-d3 corrected: the marker of a trap is a hazard for a failed Jump (1405) and for the way of a Monster (7698), for those whom it would harm (R-331). Every expected result comes from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { ready } from '../kit.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { G2, occFor } from '../../src/engine/space.ts';
import { addCond } from '../../src/engine/unit.ts';

beforeAll(async () => { await load(); await ready('monsters-basic'); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const sit = (t: Scene, q: number, id = t.id('A1')): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] }); });
/** One marker alone on a flat board, and a Wolf far away from it. */
const trap = (id: string, kind: RegExp): [Scene, number, number, number] => {
  const sec = id.startsWith('sec'), t = scene(sec ? `scn.${id.split('.')[1]}-1` : id, { size: 2, lvl: 1, sec: sec ? id : 'none', rec: bare }).clear(true) as Scene, w = t.s.map.w, q = 18 * w + 18, o = t.s.objs.find((x) => !x.gone && kind.test(x.name)); if (!o) throw new Error(t.s.objs.map((x) => x.name).join());
  t.set((s) => { s.map = { ...s.map, type: s.map.type.map(() => 0), tags: s.map.tags.map(() => 0), elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = []; s.zones = []; for (const u of s.units) if (u.kind === 'hero') { u.sq = 0; u.hp = u.hpMax = 60; } for (const x of s.objs) if (x.id !== o.id) x.gone = true; const y = s.objs[o.id]; y.sq = q; delete y.cells; for (const i of y.body ?? []) Object.assign(s.units[i], { sq: q, z: 0 }); s.terrKey = 'd3'; });
  t.ops('', [{ op: 'arrive', key: 'd3', units: [{ m: 'mon.dire-wolf' }], at: '$q', awake: true } as never], { q: placeAt(q - 12) }); return [t, q, t.s.units.at(-1)!.id, o.id];
};
/** Where a failed Jump from `far` squares before the marker to `far` squares behind it ends, counted from the marker. */
const end = (t: Scene, q: number, far: number, id = t.id('A1')): number => { sit(t, q - far, id); const u = t.s.units[id]; return jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), q - far, q + far).sq - q; };
/** How many squares in the row of the marker a Monster takes for a hazard. */
const row = (t: Scene, q: number, id: number): number => { const { hot } = moverOf(t.s, t.s.units[id], 'walk'); return [-4, -3, -2, -1, 0, 1, 2, 3, 4].filter((d) => hot.includes(q + d)).length; };

describe('the markers of traps as hazards (1405, 7698, R-331)', () => {
  const LIST: [string, RegExp, number, number, number][] = [
    // The line of the text, where the failed Jump over it ends, and how wide it is to a Monster.
    ['sec.sun-drowned.ancient-tomb-entrance-hazard', /Pressure Plate/, 11710, -1, 1], ['sec.pale-city.icy-rune-hazard', /Frost Rune/, 11582, -1, 0], ['sec.pale-city.glyph-of-absolute-zero', /Glyph/, 11665, -1, 1],
    ['sec.pale-city.precarious-icicle-formation', /Icicle/, 11562, -1, 1], ['sec.sun-drowned.glyph-of-the-burning-sun', /Glyph/, 11783, -2, 3], ['sec.mire.glyph-of-a-thousand-bites', /Glyph/, 11906, -2, 3], ['scn.sun-drowned-3', /Pressure Plate/, 14005, -2, 0],
  ];
  for (const [id, name, line, at, wide] of LIST) it(`d3 rule.4-4-9, rule.9-5.movement-priorities: ${id} (${line}) stops a failed Jump before the ground where it harms, and a Monster goes round it ${wide ? 'too' : 'never, because only a Hero springs it'}`, () => {
    const [t, q, wolf, o] = trap(id, name); expect([end(t, q, 4), row(t, q, wolf)]).toEqual([at, wide]);
    // Neutralized, or sprung, it is nothing any more.
    t.set((s) => { s.objs[o].gone = true; }); expect([end(t, q, 4), row(t, q, wolf)]).toEqual([3, 0]);
  });
  it('d3 rule.4-4-9 (11910): a Gas Seep is a hazard within 2" to somebody who is Burning, and to nobody else', () => {
    const [t, q, wolf] = trap('sec.mire.marsh-gas-seep-and-ignition', /Gas Seep/), a = row(t, q, wolf); t.run((g) => { addCond(g, g.s.units[wolf], 'burning', {}); }); const b = row(t, q, wolf);
    // The Seep has a body, so nobody passes over its own square; the Jump goes by in the row beside it, where 2 squares to the side and 1 down are 2.5" away.
    const by = q + t.s.map.w, c = end(t, by, 4); t.run((g) => { addCond(g, g.s.units[t.id('A1')], 'burning', {}); }); expect([a, b, c, end(t, by, 4)]).toEqual([0, 5, 3, -2]);
  });
  it('d3 rule.9-5.movement-priorities (11710, 11783): a plate that has been neutralized or sprung is no hazard, and neither is a spent glyph', () => {
    for (const [id, name, x] of [[LIST[0][0], /Pressure Plate/, 'safe'], [LIST[0][0], /Pressure Plate/, 'sprung'], [LIST[4][0], /Glyph/, 'spent']] as const) { const [t, q, wolf, o] = trap(id, name), a = row(t, q, wolf); t.set((s) => { s.objs[o].x = { ...s.objs[o].x, [x]: 1 }; }); expect([a > 0, row(t, q, wolf), end(t, q, 4)]).toEqual([true, 0, 3]); }
  });
  it('d3 rule.9-5.movement-priorities (11783, 11710): beside a glyph each further step within 1" of it would set it off, and whoever stands on a plate has it behind them', () => {
    const [t, q, wolf] = trap(LIST[4][0], /Glyph/); sit(t, q - 1, wolf); const a = row(t, q, wolf); const [p, r, dog] = trap(LIST[0][0], /Pressure Plate/); sit(p, r, dog); expect([a, row(p, r, dog)]).toEqual([3, 0]);
  });
});
