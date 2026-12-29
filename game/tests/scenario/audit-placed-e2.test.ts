// Auditor placed-e2: what tests/scenario/placed-hazards.test.ts and tests/scenario/audit-placed-e1.test.ts leave thin. Every expectation comes from the text at the line named.
import { beforeAll, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { ready } from '../kit.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { G2, occFor } from '../../src/engine/space.ts';
import { OPS } from '../../src/engine/core.ts';
import type { Sq } from '../../src/engine/types.ts';

const asked: { u: number; kind: string; ent: string; ab: string }[] = [];
beforeAll(async () => {
  await load(); await ready('monsters-basic');
  const was = OPS.check; OPS.check = (g, f) => { if (!f.step) asked.push({ u: f.v.u as number, kind: String(f.v.kind), ent: String(f.v.ent), ab: String(f.v.ab) }); return was(g, f); };
});
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const lay = (scn: string, sec = 'none', rec: object = bare, lvl = 1): Scene => {
  const t = scene(scn, { size: 2, lvl, sec, rec: rec as never }).clear(true) as Scene;
  return t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.hp = u.hpMax = 60; u.av = 0; u.rules = u.rules.filter((r) => !r.r.startsWith('anc')); } });
};
const flat = (t: Scene): Scene => t.set((s) => { s.map = { ...s.map, type: s.map.type.map(() => 0), tags: s.map.tags.map(() => 0), elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = []; s.terrKey = 'pe2'; });
const sit = (t: Scene, id: number, q: Sq, up = 0): void => { t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] + up }); }); };
const beast = (t: Scene, m = 'mon.dire-wolf'): number => { t.ops('', [{ op: 'arrive', key: 'pe', units: [{ m }], at: '$q', awake: true } as never], { q: placeAt(0) }); const u = t.s.units.at(-1)!; t.set((s) => { const x = s.units[u.id]; x.hp = x.hpMax = 60; x.av = 0; }); return u.id; };
const raw = (t: Scene, id: number): number => (t.evs('damage') as unknown as { u: number; raw: number }[]).filter((v) => v.u === id).reduce((a, v) => a + v.raw, 0);
const lost = (t: Scene, id: number): number => 60 - t.s.units[id].hp;
const walk = (t: Scene, id: number, path: Sq[], mode: 'walk' | 'fly' = 'walk'): void => { t.run((g) => { g.push('move', { u: id, mode, path: path.map((c) => [c, mode === 'walk' ? 'w' : 'f']), max: 96, move: 1 } as never); }); };
const conds = (t: Scene, id: number): string[] => t.s.units[id].cond.map((c) => c.c);
const levitate = (t: Scene, who: string): void => { t.ops(who, [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Levitation', mods: [{ q: 'fly', v: 14 }, { q: 'custom', if: "e('k') == 'hover'" }] } } as never]); };
const only = (scn: string, sec: string, key: string, rec: object = bare): { t: Scene; q: Sq; w: number } => {
  const t = flat(lay(scn, sec, rec)), w = t.s.map.w, mid = (t.s.map.h >> 1) * w + (w >> 1), o = t.obj(key);
  t.set((s) => { for (const u of s.units) u.at = u.kind === 'hero' ? 'in' : 'gone'; for (const y of s.objs) if (y.id !== o.id && !y.gone) { y.sq = w * s.map.h - 1; if (y.cells) y.cells = [y.sq]; for (const b of y.body ?? []) s.units[b].sq = y.sq; } const y = s.objs[o.id]; y.sq = mid; if (y.cells) y.cells = [mid]; for (const b of y.body ?? []) Object.assign(s.units[b], { sq: mid, z: 0, at: 'in' }); });
  sit(t, t.id('A1'), 0); sit(t, t.id('A2'), 2);
  return { t, q: mid, w };
};
const jumpEnd = (t: Scene, id: number, from: Sq, to: Sq): Sq => { sit(t, id, from); const u = t.s.units[id]; return jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), from, to).sq; };

it('scn.greenmark-4.webbed-sections-movement-penalty (12289, 2651): cutting somebody free is an Interact Check, to which an Explorer nearby adds 2', () => {
  const t = lay('scn.greenmark-4', 'none', { A1: { items: [], talents: [] }, A2: { items: [], talents: ['gen.explorer'] } }), z = t.s.zones.find((x) => /web/i.test(x.name) && x.cells.length)!, a = t.id('A1');
  t.set((s) => { for (const u of s.units) if (u.kind !== 'hero') u.at = 'gone'; }); const q = z.cells[0]; sit(t, a, q); sit(t, t.id('A2'), q + 3);
  t.dice([20, 2]); t.run((g) => { g.fire('actEnd', { u: a }); }); expect(conds(t, a)).toContain('immobilized'); asked.length = 0;
  t.start('A1').free().act(`ability:${t.s.units[a].rules.find((r) => /web/i.test(r.r))!.r}#act.free`, 'A1');
  expect(asked.map((y) => y.kind)).toEqual(['interact']); expect((t.evs('check').at(-1) as unknown as { parts: { n: number }[] }).parts.map((y) => y.n)).toContain(2);
});
it('scn.pale-city-2.slippery-ground (13520, 913, 1405, R-331): on the board of the game, a failed Jump stops before the exposed icy ground, which tests whoever enters it', () => {
  const t = lay('scn.pale-city-2'), w = t.s.map.w, n = w * t.s.map.h, a = t.id('A1'), g = grid(t.s); t.set((s) => { for (const u of s.units) if (u.id !== a) u.at = 'gone'; });
  const free = (c: Sq): boolean => g.type[c] < 2 && g.elev[c] === 0 && !(g.tags[c] & 4) && t.s.objs.every((o) => o.gone || o.sq !== c), icy = (c: Sq): boolean => free(c) && !!(g.tags[c] & 8), dry = (c: Sq): boolean => free(c) && !(g.tags[c] & 8);
  const found: [Sq, number][] = []; for (let c = 0; c < n; c++) for (const d of [1, -1, w, -w]) { const l = [c, c + d, c + 2 * d, c + 3 * d]; if (l.every((x) => x >= 0 && x < n) && (Math.abs(d) > 1 || ((l[0] / w) | 0) === ((l[3] / w) | 0)) && dry(c) && icy(l[1]) && icy(l[2]) && free(l[3])) found.push([c, d]); }
  const [q, d] = found[0]; expect(jumpEnd(t, a, q, q + 3 * d) - q).toBe(0);
});
it('sec.pale-city.thin-ice-and-the-sunken-relic (11632, 1325): an Explosion on the ice drops everybody who stands on it, a Monster too, and nobody who hovers', () => {
  const t = lay('scn.pale-city-1', 'sec.pale-city.thin-ice-and-the-sunken-relic'); const cs = (t.s.scen.sites as Record<string, Sq[]>).thin, m = beast(t), a = t.id('A1'), b = t.id('A2');
  sit(t, a, cs[0]); sit(t, m, cs[5]); levitate(t, 'A2'); sit(t, b, cs[10], 2);
  t.ops('A1', [{ op: 'area', at: '$q', shape: { aura: 1 }, tags: ['explosion'] } as never, { op: 'damage', to: 'area', roll: '0', type: 'fire' }], { q: placeAt(cs[0]) }); 
  expect([raw(t, a) > 0, raw(t, m) > 0, raw(t, b), conds(t, a), conds(t, m), conds(t, b)]).toEqual([true, true, 0, ['prone'], ['prone'], []]);
});
it('sec.ashlands.pressure-plate-alarm (11337, R-327): whoever hovers above a plate has not moved onto it', () => {
  for (const up of [0, 2]) { const { t, q } = only('scn.ashlands-1', 'sec.ashlands.pressure-plate-alarm', 'plate1'), a = t.id('A1'); t.set((s) => { for (const z of s.zones) if (z.name === 'Pressure Plate') z.cells = z === s.zones.find((y) => y.name === 'Pressure Plate') ? [q] : []; });
    if (up) levitate(t, 'A1'); sit(t, a, q - 2, up); walk(t, a, [q - 1, q], 'fly'); expect([up, !!t.s.scen.ashAlarm]).toEqual([up, up === 0]); }
});
it('sec.undermarches.the-lodestone-anomaly (11531, 955): a Large Monster that comes beside it is held until the end of its next activation, and a Hero 1" up as well', () => {
  const { t, q } = only('scn.undermarches-1', 'sec.undermarches.the-lodestone-anomaly', 'lodestone'), m = beast(t, 'mon.dire-bear'); const big = t.s.units[m].sz; sit(t, m, q + 3); walk(t, m, [q + 2, q + 1]); expect([big > 0, conds(t, m)]).toEqual([true, ['immobilized']]);
  t.set((s) => { s.units[m].at = 'gone'; }); const a = t.id('A1'); sit(t, a, q + 5); t.fire('roundStart'); expect([t.s.units[a].sq, conds(t, a)]).toEqual([q + 5, []]);
  sit(t, a, q + 4); t.fire('roundStart'); expect([t.s.units[a].sq, conds(t, a)]).toEqual([q + 3, []]); sit(t, a, q + 2); t.fire('roundStart'); expect([t.s.units[a].sq, conds(t, a)]).toEqual([q + 1, ['immobilized']]);
});
it('sec.sun-drowned.collapsing-dune-hazard (11738): a Monster that ends its activation on the dune passes, and the slope is Difficult afterwards', () => {
  const { t, q } = only('scn.sun-drowned-1', 'sec.sun-drowned.collapsing-dune-hazard', 'dune'), m = beast(t), a = t.id('A1'); t.set((s) => { s.objs[t.obj('dune').id].cells = [q, q + 1, q + 2]; }); sit(t, m, q); sit(t, a, q + 2);
  t.dice([20, 2], [4, 3]); t.run((g) => { g.fire('actEnd', { u: m }); }); expect([lost(t, m), t.s.units[m].sq, raw(t, a), conds(t, a), t.s.units[a].sq]).toEqual([0, q, 3, ['prone'], q + 5]);
  expect((G2(t.s).tags[q] & G2(t.s).tags[q + 2]) !== 0).toBe(true); t.run((g) => { g.fire('actEnd', { u: m }); }); expect(t.left).toBe(0);
});
it('scn.ashlands-1.unstable-floors (12532): a Monster is never asked, a second Hero in the same round is, and a collapsed section tests nobody', () => {
  const t = lay('scn.ashlands-1'), cs = t.s.map.features.find((f) => f.id === 'u1')!.cells, a = t.id('A1'), b = t.id('A2'), m = beast(t); t.set((s) => { for (const u of s.units) if (![a, b, m].includes(u.id)) u.at = 'gone'; }); sit(t, a, 0); sit(t, b, 2);
  const w = t.s.map.w, q = cs.find((c) => cs.includes(c + 1) && cs.includes(c + w))!; sit(t, m, q + 1); walk(t, m, [q]); expect(lost(t, m)).toBe(0); sit(t, m, 4);
  sit(t, a, q + 1); t.dice([6, 5]); walk(t, a, [q]); expect(raw(t, a)).toBe(0); sit(t, a, 0);
  sit(t, b, q + 1); t.dice([6, 2], [6, 4]); walk(t, b, [q]); expect([raw(t, b), conds(t, b)]).toEqual([4, ['prone']]);
  sit(t, b, 2); t.set((s) => { s.round++; }); sit(t, a, q + 1); walk(t, a, [q]); expect([raw(t, a), t.left]).toEqual([0, 0]);
});
it('sec.mire.bloated-corpse-discovery (11866, 2257): the explosion reaches 1", spares a Monster, and still comes after a failed Check', () => {
  const { t, q, w } = only('scn.mire-1', 'sec.mire.bloated-corpse-discovery', 'corpse'), m = beast(t); sit(t, t.id('A1'), q - 1); sit(t, t.id('A2'), q + 2); sit(t, m, q + w); asked.length = 0;
  t.start('A1').dice([20, 2], [6, 3], [20, 3]).act(t.way('corpse', 'search')).free(); expect([conds(t, t.id('A1')), conds(t, t.id('A2')), conds(t, m), asked.map((y) => y.kind)]).toEqual([['poisoned'], [], [], ['interact', 'terrain']]);
});

/** Each thing that answers whoever comes near: a step, a landing, and, where the text measures a distance (955), a flight overhead. A Push does too, and a teleport does not. RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count." */
// 11219 is no longer one of them (Q26).
it('proximity (11358, 11458, 11510, 11609, 11639, 1359, R-325, R-327): a Hero sets it off by an own Move or a Push, and a teleport or a Monster never does', () => {
  const out: unknown[] = [];
  for (const [scn, sec, key, r] of [['scn.ashlands-1', 'sec.ashlands.restless-grave-spirit', 'grave', 3], ['scn.undermarches-1', 'sec.undermarches.spider-ambush-ledge-and-eggs', 'sac', 2], ['scn.undermarches-1', 'sec.undermarches.predators-glowing-lure', 'glow', 1], ['scn.pale-city-1', 'sec.pale-city.frozen-skeleton-lair-entrance', 'crack', 2], ['scn.pale-city-1', 'sec.pale-city.territorial-tundra-wolf-pack', 'den', 6]] as const)
    for (const who of ['H', 'M']) for (const way of ['step', 'land', 'push', 'teleport', 'over'] as const) {
      const p0 = lay(scn, sec), k = p0.s.objs.find((o) => !o.gone && o.key?.startsWith(key))?.key; if (!k) { out.push(['NOKEY', sec, p0.s.objs.filter((o) => !o.gone).map((o) => o.key)]); break; }
      const { t, q } = only(scn, sec, k), id = who === 'H' ? t.id('A1') : beast(t), near = q - r, n = t.s.units.length; sit(t, id, near - 1); if (who === 'M') sit(t, t.id('A1'), 0);
      if (way === 'step') walk(t, id, [near]); else if (way === 'land') walk(t, id, [near], 'fly'); else if (way === 'over') { sit(t, id, near - 1 - 0); walk(t, id, [near, near - 1], 'fly'); } else if (way === 'teleport') { sit(t, id, near - 6); t.run((g) => { g.push('place', { u: id, sq: near, k: 'teleport' } as never); }); } else t.ops('', [{ op: 'push', to: '$x', d: 1, from: '$p' } as never], { x: id, p: placeAt(near - 4) });
      if ((t.s.units.length > n) !== (who === 'H' && way !== 'teleport')) out.push([sec, who, way, t.s.units.length - n]);
    }
  expect(out).toEqual([]);
});
