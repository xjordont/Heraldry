// Corrections after auditor placed-e2: cutting somebody free of a web is an Interact Check (12289), and Slippery Terrain is a hazard for a failed Jump (1405, R-331).
import { beforeAll, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { ready } from '../kit.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { grid } from '../../src/engine/geom.ts';
import { G2, occFor } from '../../src/engine/space.ts';
import { OPS } from '../../src/engine/core.ts';
import type { Sq, Unit } from '../../src/engine/types.ts';

const asked: { u: number; kind: string; ent: string }[] = [];
beforeAll(async () => {
  await load(); await ready('monsters-basic');
  const was = OPS.check; OPS.check = (g, f) => { if (!f.step) asked.push({ u: f.v.u as number, kind: String(f.v.kind), ent: String(f.v.ent) }); return was(g, f); };
});
const FREE = 'ability:fx.scn-greenmark-2.webbed#act.free';
const none = { items: [], talents: [] };
const lay = (scn: string, rec: object = { A1: none, A2: none }): Scene => {
  const t = scene(scn, { size: 2, rec: rec as never }).clear(true) as Scene;
  return t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.hp = u.hpMax = 60; u.av = 0; u.rules = u.rules.filter((r) => !r.r.startsWith('anc')); } else u.at = 'gone'; });
};
const sit = (t: Scene, id: number, q: Sq): void => { t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] }); }); };
const held = (t: Scene, id: number): boolean => t.s.units[id].cond.some((c) => c.c === 'immobilized');
/** Caught by the web, and at the start of an activation. */
const caught = (t: Scene): { a: number; cells: Sq[] } => {
  const z = t.s.zones.find((x) => x.name === 'Webbed Section' && x.cells.length)!, a = t.id('A1'); sit(t, a, z.cells[0]); sit(t, t.id('A2'), 0);
  t.dice([20, 2]); t.run((g) => { g.fire('actEnd', { u: a }); }); expect(held(t, a)).toBe(true); t.start('A1').free(); asked.length = 0; return { a, cells: z.cells };
};

it('scn.greenmark-4.webbed-sections-movement-penalty (12289, 2181): the Telescoping Pole gives Advantage on cutting free, and only one Check is rolled', () => {
  const pole = lay('scn.greenmark-4', { A1: { items: [{ e: 'trinket.4', q: 1 }], talents: [] }, A2: none }), bare = lay('scn.greenmark-4');
  for (const [t, dice] of [[pole, 2], [bare, 1]] as const) {
    const { a, cells } = caught(t); t.say('STR').act(FREE, 'A1');
    expect(asked.map((x) => [x.u, x.kind])).toEqual([[a, 'interact']]);
    const e = t.evs('check').at(-1) as unknown as { d: number[]; ok: boolean }; expect(e.d).toHaveLength(dice); expect([held(t, a), cells.includes(t.s.units[a].sq)]).toEqual([!e.ok, !e.ok]);
  }
});
it('scn.greenmark-4.webbed-sections-movement-penalty (12289, 529, R-333): a Monster in a web cuts themself free without a roll', () => {
  const t = lay('scn.greenmark-4'), z = t.s.zones.find((x) => x.name === 'Webbed Section' && x.cells.length)!, m = t.s.units.find((u) => u.key === 'mon.giant-tarantula')!.id; sit(t, t.id('A1'), 0); sit(t, t.id('A2'), 2); sit(t, m, z.cells[0]);
  t.ops('', [{ op: 'cond', to: '$x', c: 'immobilized' } as never, { op: 'grant', to: '$x', until: 'adventure', rule: 'fx.scn-greenmark-2.webbed' } as never], { x: m }); expect(held(t, m)).toBe(true); asked.length = 0;
  t.free(); t.run((g) => { g.push('ability', { u: m, r: 'fx.scn-greenmark-2.webbed#act.free', sel: [{ u: [m] }], free: 1 } as never); }); expect([held(t, m), z.cells.includes(t.s.units[m].sq)]).toEqual([false, false]); expect(asked).toEqual([]);
});

/** A level, empty board with ice on some squares of one row. */
const ice = (cells: number[], edit?: (u: Unit) => void): { t: Scene; q: Sq; a: number } => {
  const t = lay('scn.greenmark-1'), a = t.id('A1'), w = t.s.map.w, q = (t.s.map.h >> 1) * w + (w >> 1);
  t.set((s) => { const tags = s.map.tags.map(() => 0); for (const c of cells) tags[q + c] = 8 | 1; s.map = { ...s.map, type: s.map.type.map(() => 0), tags, elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = []; s.zones = []; s.objs = s.objs.map((o) => ({ ...o, gone: true })); s.terrKey = `pd3${cells}`; edit?.(s.units[a]); });
  sit(t, a, q); sit(t, t.id('A2'), 0); return { t, q, a };
};
const end = ({ t, q, a }: { t: Scene; q: Sq; a: number }, to: number): number => { const u = t.s.units[a]; return jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), q, q + to).sq - q; };
it('rule.4-4-9.jump (1405, 913, R-331): a failed Jump stops before Slippery Terrain on any board, and still when the Check of this activation is made, because a fall there would Slide them (915)', () => {
  expect(end(ice([2]), 4)).toBe(1); expect(end(ice([1, 2]), 3)).toBe(0); expect(end(ice([]), 4)).toBe(3);
  // The landing point itself was never reached.
  expect(end(ice([3]), 3)).toBe(2);
  expect(end(ice([1], (u) => { u.used['turn:slip'] = 1; }), 3)).toBe(0);
});
it('rule.4-4-9.jump (1405, 2920, 7743, R-334): ice is no hazard to whoever ignores it', () => {
  const x = ice([1, 2]); x.t.ops('A1', [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Glide', mods: [{ q: 'ignoreTerrain', v: 'ice' }] } } as never]); expect(end(x, 3)).toBe(2);
  const y = ice([1, 2]); y.t.ops('A1', [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Sure', mods: [{ q: 'ignoreTerrain', v: 'slippery' }] } } as never]); expect(end(y, 3)).toBe(2);
});
it('rule.4-4-9.jump (1405, 915): in a Move the jumper falls Prone at the takeoff, on dry ground, and does not Slide', () => {
  const { t, q, a } = ice([1, 2]); t.dice([20, 2]); t.run((g) => { g.push('move', { u: a, mode: 'walk', path: [[q + 3, 'j']], max: 96, move: 1 } as never); });
  expect([t.s.units[a].sq - q, t.s.units[a].cond.map((c) => c.c), t.left]).toEqual([0, ['prone'], 0]);
});
