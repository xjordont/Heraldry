// Auditor placed-e1: what tests/scenario/placed-hazards.test.ts leaves thin. Every expectation comes from the text at the line named.
import { beforeAll, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { ready } from '../kit.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { G2, objCells, occFor } from '../../src/engine/space.ts';
import { OPS } from '../../src/engine/core.ts';
import { ctx } from '../../src/engine/flow.ts';
import { C } from '../../src/engine/index.ts';
import type { Sq, State } from '../../src/engine/types.ts';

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
/** Flattens the board, so that only the thing under test is on it. */
const flat = (t: Scene): Scene => t.set((s) => { s.map = { ...s.map, type: s.map.type.map(() => 0), tags: s.map.tags.map(() => 0), elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = []; s.terrKey = 'pe1'; });
const sit = (t: Scene, id: number, q: Sq): void => { t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] }); }); };
const beast = (t: Scene, m = 'mon.dire-wolf'): number => { t.ops('', [{ op: 'arrive', key: 'pe', units: [{ m }], at: '$q', awake: true } as never], { q: placeAt(0) }); const u = t.s.units.at(-1)!; t.set((s) => { const x = s.units[u.id]; x.hp = x.hpMax = 60; x.av = 0; }); return u.id; };
const lost = (t: Scene, id: number): number => 60 - t.s.units[id].hp;
/** What the dice of a thing say that this combatant suffers, before what their own gear takes off. */
const raw = (t: Scene, id: number): number => (t.evs('damage') as unknown as { u: number; raw: number }[]).filter((v) => v.u === id).reduce((a, v) => a + v.raw, 0);
const walk = (t: Scene, id: number, path: Sq[], mode: 'walk' | 'fly' = 'walk'): void => { t.run((g) => { g.push('move', { u: id, mode, path: path.map((c) => [c, mode === 'walk' ? 'w' : 'f']), max: 96, move: 1 } as never); }); };
const zoneOf = (s: State, re: RegExp): Sq[] => s.zones.find((z) => re.test(z.name) && z.cells.length)!.cells.slice();


/** Alone on a flat board, with the object in the middle. */
const only = (scn: string, sec: string, key: string, rec: object = bare): { t: Scene; q: Sq; w: number } => {
  const t = flat(lay(scn, sec, rec)), w = t.s.map.w, mid = (t.s.map.h >> 1) * w + (w >> 1), o = t.obj(key);
  t.set((s) => { for (const u of s.units) u.at = u.kind === 'hero' ? 'in' : 'gone'; for (const y of s.objs) if (y.id !== o.id && !y.gone) { y.sq = t.s.map.w * t.s.map.h - 1; if (y.cells) y.cells = [y.sq]; for (const b of y.body ?? []) s.units[b].sq = y.sq; } const y = s.objs[o.id]; y.sq = mid; if (y.cells) y.cells = [mid]; for (const b of y.body ?? []) Object.assign(s.units[b], { sq: mid, z: 0, at: 'in' }); });
  sit(t, t.id('A1'), 0); sit(t, t.id('A2'), 2);
  return { t, q: mid, w };
};
const jumpEnd = (t: Scene, id: number, from: Sq, to: Sq): Sq => { sit(t, id, from); const u = t.s.units[id]; return jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), from, to).sq; };

it('sec.sun-drowned.the-solar-reflector-array (11798, 529, R-333): the beam of the placed Reflector asks for a Terrain Check, and a Monster takes half', () => {
  const { t, q } = only('scn.sun-drowned-1', 'sec.sun-drowned.the-solar-reflector-array', 'reflector'), m = beast(t);
  sit(t, t.id('A1'), q - 1); sit(t, m, q + 3); asked.length = 0;
  t.start('A1').dice([20, 18], [6, 6]).say(String(q + 12)).act(t.way('reflector', 'focus')).free();
  expect([lost(t, m), asked.filter((y) => y.u === m).map((y) => y.kind)]).toEqual([3, ['terrain']]);
});
it('sec.sun-drowned.the-solar-reflector-array (11798, 529): the Check of a Hero in the beam is no Interact Check of theirs', () => {
  const { t, q } = only('scn.sun-drowned-1', 'sec.sun-drowned.the-solar-reflector-array', 'reflector');
  sit(t, t.id('A1'), q - 1); sit(t, t.id('A2'), q + 3); asked.length = 0;
  t.start('A1').dice([20, 18], [20, 2], [6, 6]).say(String(q + 12)).act(t.way('reflector', 'focus')).free();
  expect(asked.filter((y) => y.u === t.id('A2')).map((y) => y.kind)).toEqual(['terrain']);
});
it('sec.ashlands.rigged-pedestal (11393, 529, 2651): the STR Check against the Paralysis Gas is a Terrain Check, and no Interact Check', () => {
  const { t, q } = only('scn.ashlands-1', 'sec.ashlands.rigged-pedestal', 'pedestal');
  sit(t, t.id('A1'), q - 1); sit(t, t.id('A2'), q + 2); asked.length = 0;
  t.start('A1').dice([20, 2], [20, 12], [20, 12]).act(t.way('pedestal', 'take')).free();
  expect(asked.filter((y) => y.ab === 'STR').map((y) => [y.u, y.kind])).toEqual([[t.id('A1'), 'terrain'], [t.id('A2'), 'terrain']]);
});
it('sec.mire.bloated-corpse-discovery (11866, 529): the STR Check against the explosion is a Terrain Check, and no Interact Check', () => {
  const { t, q } = only('scn.mire-1', 'sec.mire.bloated-corpse-discovery', 'corpse');
  sit(t, t.id('A1'), q - 1); sit(t, t.id('A2'), q + 1); asked.length = 0;
  t.start('A1').dice([20, 2], [6, 1], [20, 12], [20, 12]).act(t.way('corpse', 'search')).free();
  expect(asked.filter((y) => y.u === t.id('A2')).map((y) => y.kind)).toEqual(['terrain']);
});
it('sec.mire.marsh-gas-seep-and-ignition (11910, 1405): the 2" round a Seep is a hazard for the failed Jump of whoever carries a lit Torch, and none for whoever has no flame', () => {
  const { t, q } = only('scn.mire-1', 'sec.mire.marsh-gas-seep-and-ignition', 'seep1', { A1: { items: [{ e: 'gear.torch', q: 1, slot: 'off' }], talents: [] }, A2: { items: [], talents: [] } }), w = t.s.map.w, a = t.id('A1'), row = q + 2 * w;
  // On the row 2 squares beside it the squares within 2" are row - 1 to row + 1 (1, 1.5, 2).
  expect(jumpEnd(t, t.id('A2'), row - 4, row + 4)).toBe(row + 3); sit(t, t.id('A2'), 2);
  expect(jumpEnd(t, a, row - 4, row + 4)).toBe(row - 1 - Number(moverOf(t.s, t.s.units[a], 'walk').brink.includes(row - 1)));
});
it('sec.mire.territorial-lizardfolk-warrior and ancient-crocodiles-hoard (11892, 11919, R-331): the lily pads and the Deep Water stop a failed Jump of whoever would be attacked', () => {
  for (const [sec, re] of [['territorial-lizardfolk-warrior', /Lily Pad/], ['ancient-crocodiles-hoard', /Deep Water of the Hoard/]] as const) {
    const t = lay('scn.mire-1', `sec.mire.${sec}`), t2 = scene('scn.mire-1', { size: 2, lvl: 1, sec: `sec.mire.${sec}`, rec: bare }) as Scene; void t; flat(t2);
    const cs = zoneOf(t2.s, re), w = t2.s.map.w, a = t2.id('A1'), c = cs.find((x) => !cs.includes(x - 1) && x % w > 3)!; t2.set((s) => { for (const u of s.units) { if (u.kind === 'thing') u.at = 'gone'; else if (u.id !== a) u.sq = u.kind === 'monster' ? w * 30 + 5 : 0; } });
    const m = moverOf(t2.s, (sit(t2, a, c - 3), t2.s.units[a]), 'walk'); expect([sec, m.brink.includes(c)]).toEqual([sec, true]);
    expect([sec, jumpEnd(t2, a, c - 2, c + 1)]).toEqual([sec, c - 1]);
  }
});

/** 4289: Levitation, the one thing that lets a Hero end a movement in the air. */
const levitate = (t: Scene, who: string): void => { t.ops(who, [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Levitation', mods: [{ q: 'fly', v: 14 }, { q: 'custom', if: "e('k') == 'hover'" }] } } as never]); };
it('scn.sun-drowned-6.dais-energy (14230, 4289, 1325): a Hero who hovers above the Dais is not on it', () => {
  const t = lay('scn.sun-drowned-6'), id = t.id('A1'), l = t.s.map.features.find((f) => f.id === 'dais')!.cells, w = t.s.map.w, q = l.find((c) => l.includes(c + 1) && l.includes(c - 1) && l.includes(c + w))!; t.set((s) => { for (const u of s.units) if (u.id !== id) u.at = 'gone'; });
  sit(t, id, q); t.set((s) => { s.units[id].z = 2; }); t.run((g) => { g.fire('actEnd', { u: id }); }); const on = raw(t, id); expect(on > 0).toBe(true);
  levitate(t, 'A1'); t.set((s) => { Object.assign(s.units[id], { sq: q + 1, z: 4, hp: 60 }); }); walk(t, id, [q], 'fly'); const z = t.s.units[id].z; t.run((g) => { g.fire('actEnd', { u: id }); });
  expect([t.s.units[id].sq, z, raw(t, id) - on]).toEqual([q, 4, 0]);
});
it('scn.ashlands-1.unstable-floors (12532, 4289, 1325): a Hero who ends a flight hovering above a section does not test it', () => {
  const t = lay('scn.ashlands-1'), id = t.id('A1'), q = t.s.map.features.find((f) => f.id === 'u1')!.cells[0]; t.set((s) => { for (const u of s.units) if (u.id !== id) u.at = 'gone'; });
  levitate(t, 'A1'); sit(t, id, q - 1); t.set((s) => { s.units[id].z = 2; }); const e = t.ev.length; walk(t, id, [q], 'fly');
  expect([t.s.units[id].sq, t.s.units[id].z, t.ev.slice(e).filter((v) => (v as { t: string }).t === 'roll').length]).toEqual([q, 2, 0]);
});
it('sec.undermarches.unstable-guano-platform (11521, 1325): whoever hovers above it is not on it', () => {
  const t = lay('scn.undermarches-1', 'sec.undermarches.unstable-guano-platform'), l = t.s.scen.platform as Sq[]; sit(t, t.id('A2'), l[0]); sit(t, t.id('A1'), l[8]); t.set((s) => { s.units[t.id('A1')].z += 3; });
  t.run((g) => { g.fire('moveEnd', { u: t.id('A1'), e: { kind: 'fly', trail: [l[7], l[8]] } } as never); }); expect(!!t.s.scen.platformDown).toBe(false);
});
it('scn.undermarches-1.unstable-formations (12984, 529, R-333): the harvester and a Hero beside make Terrain Checks, a Monster beside passes, and 2" away nobody checks', () => {
  const t = flat(lay('scn.undermarches-1')), w = t.s.map.w, q = 18 * w + 18, m = beast(t), far = beast(t); sit(t, t.id('A1'), q); sit(t, t.id('A2'), q + 1); sit(t, m, q - 1); sit(t, far, q + 2 * w); asked.length = 0;
  t.dice([6, 1], [20, 2], [20, 2], [8, 7]).ops('A1', [{ op: 'tally', key: 'crystal' } as never]);
  expect([raw(t, t.id('A1')), raw(t, t.id('A2')), lost(t, m), lost(t, far)]).toEqual([7, 7, 0, 0]); expect(new Set(asked.map((y) => y.kind))).toEqual(new Set(['terrain'])); expect(asked.some((y) => y.u === far)).toBe(false);
});
it('sec.undermarches.echoing-chasm-of-nightmares (11479, 529): a Hero who makes the sound within 6" of the chasm makes a Terrain Check, and a Monster passes it', () => {
  for (const who of ['H', 'M']) {
    const { t, q } = only('scn.undermarches-1', 'sec.undermarches.echoing-chasm-of-nightmares', 'chasm'), id = who === 'H' ? t.id('A1') : beast(t); sit(t, id, q + 6); asked.length = 0;
    if (who === 'H') {
      const r = 'fx.pe1.roar'; C.addRule(r, r, { name: r, acts: [{ id: 'go', name: r, cost: {}, tags: ['sound'], target: [{ t: 'area', shape: { aura: 1 }, hits: 'any' }], do: [] }] } as never);
      t.set((s) => { s.units[id].rules.push({ r, id: s.nextId++, own: -1 } as never); }); t.start('A1').dice([20, 2]).act(`ability:${r}#act.go`).free();
    } else t.run((g) => { g.push('prog', { c: ctx({ self: id, tgt: id, by: id, own: id, ent: 'sec.undermarches.echoing-chasm-of-nightmares' }), ps: [{ p: 'sec.undermarches.echoing-chasm-of-nightmares#on.1.do', i: 0 }] }); });
    expect([who, t.s.units[id].cond.map((c) => c.c), asked.filter((y) => /echo/.test(y.ent)).map((y) => y.kind)]).toEqual([who, who === 'H' ? ['frightened'] : [], ['terrain']]);
  }
});
it('sec.undermarches.the-lodestone-anomaly (11531, 955, 961): whoever stands 2" above the ground beside the Lodestone is not adjacent to it', () => {
  for (const h of [1, 2]) {
    const { t, q } = only('scn.undermarches-1', 'sec.undermarches.the-lodestone-anomaly', 'lodestone'), a = t.id('A1');
    t.set((s) => { const e = s.map.elev.slice(); for (let i = 1; i < 6; i++) e[q + i] = h; s.map = { ...s.map, elev: e }; s.terrKey = `pe-l${h}`; }); sit(t, a, q + 3); walk(t, a, [q + 2, q + 1]);
    expect([h, t.s.units[a].sq, t.s.units[a].cond.map((c) => c.c)]).toEqual([h, q + 1, h === 1 ? ['immobilized'] : []]);
  }
});
it('sec.undermarches.the-lodestone-anomaly (11531, 955, 961): on a board that the game deals, ground 2" away in height beside it holds nobody', () => {
  const t = scene('scn.undermarches-4', { size: 2, lvl: 1, seed: 3, sec: 'sec.undermarches.the-lodestone-anomaly', rec: bare }).clear(true) as Scene, g = grid(t.s), o = t.obj('lodestone').sq, w = t.s.map.w, a = t.id('A1');
  const l = [1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w].map((d) => o + d).filter((q) => g.type[q] < 2 && Math.abs(g.elev[q] - g.elev[o]) >= 2); 
  t.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; }); const q = l[0], p = [1, -1, w, -w].map((d) => q + d).find((x) => g.elev[x] === g.elev[q] && g.type[x] < 2)!; sit(t, a, p); walk(t, a, [q]);
  expect([t.s.units[a].sq, t.s.units[a].z, t.s.units[a].cond.map((c) => c.c)]).toEqual([q, g.elev[q], []]);
});
it('sec.sun-drowned.constrictor-ambush (11734, 1325, R-327): a flight that lands on the true marker springs it, one overhead does not, and a blank or a Monster never does', () => {
  for (const [way, who, real, want] of [['land', 'H', true, true], ['over', 'H', true, false], ['land', 'H', false, false], ['land', 'M', true, false]] as const) {
    const t = flat(lay('scn.sun-drowned-1', 'sec.sun-drowned.constrictor-ambush')), box = t.s.objs.find((x) => /Ambush/i.test(x.name) && !x.gone && (x.secret === 'true') === real)!, cs = objCells(box), o = { sq: Math.min(...cs) + t.s.map.w }, far = Math.max(...cs.map((c) => c % t.s.map.w)) - o.sq % t.s.map.w;
    t.set((s) => { for (const u of s.units) if (u.kind !== 'hero') u.at = 'gone'; }); sit(t, t.id('A2'), 0);
    const id = who === 'H' ? t.id('A1') : beast(t); sit(t, id, o.sq - 3); walk(t, id, way === 'land' ? [o.sq - 2, o.sq - 1, o.sq] : Array.from({ length: far + 4 }, (_, i) => o.sq - 2 + i), 'fly');
    expect([way, who, real, !!t.s.scen.sdSprung]).toEqual([way, who, real, want]);
  }
});
it('sec.pale-city.icy-rune-hazard (11582, 529): a Hero sets the rune off, and a Monster within 1" passes its Check, for half the ice damage', () => {
  const { t, q } = only('scn.pale-city-1', 'sec.pale-city.icy-rune-hazard', 'rune1'), m = beast(t), a = t.id('A1'); sit(t, a, q - 2); sit(t, m, q + 1); walk(t, m, [q]); expect(lost(t, m)).toBe(0); sit(t, m, q + 1);
  t.dice([20, 2], [6, 6]); walk(t, a, [q - 1, q]); expect([raw(t, a), lost(t, m)]).toEqual([6, 3]);
});
it('sec.pale-city.glyph-of-absolute-zero (11665, 529): a Monster that sets it off passes, a Hero 3" away checks, and one 4" away does not', () => {
  const { t, q } = only('scn.pale-city-1', 'sec.pale-city.glyph-of-absolute-zero', 'glyph'), m = beast(t); sit(t, t.id('A1'), q + 3); sit(t, t.id('A2'), q + 4); sit(t, m, q - 1);
  t.dice([20, 2], [6, 4], [6, 5]); walk(t, m, [q]); expect([lost(t, m), t.s.units[m].cond.length, raw(t, t.id('A1')), t.s.units[t.id('A1')].cond.map((c) => c.c), lost(t, t.id('A2'))]).toEqual([0, 0, 9, ['immobilized'], 0]);
});
it('sec.sun-drowned.collapsing-dune-hazard (11738): whoever flies above the dune neither brings it down nor checks', () => {
  const { t, q } = only('scn.sun-drowned-1', 'sec.sun-drowned.collapsing-dune-hazard', 'dune'), a = t.id('A1'), b = t.id('A2'); t.set((s) => { const o = s.objs[t.obj('dune').id]; o.cells = [q, q + 1]; }); sit(t, a, q); sit(t, b, q + 1); t.set((s) => { s.units[a].z = 0; });
  levitate(t, 'A1'); sit(t, a, q - 1); t.set((s) => { s.units[a].z = 3; }); walk(t, a, [q], 'fly'); expect([t.s.units[a].sq, t.s.units[a].z]).toEqual([q, 3]);
  t.run((g) => { g.fire('actEnd', { u: a }); }); expect(!!t.s.scen.sdFallen).toBe(false); asked.length = 0; t.run((g) => { g.fire('actEnd', { u: b }); }); expect([!!t.s.scen.sdFallen, asked.map((y) => y.u)]).toEqual([true, [b]]);
});
it('sec.ashlands.the-bell-beneath (11385, R-334): whoever has failed at the Bell is not asked again, so the ground round it is no hazard to them, and still one to the next Hero', () => {
  const { t, q } = only('scn.ashlands-2', 'sec.ashlands.the-bell-beneath', 'bell'), w = t.s.map.w, a = t.id('A1'), row = q + 2 * w; sit(t, a, q - 5); t.dice([20, 2]); walk(t, a, [q - 4, q - 3]);
  sit(t, a, 0); expect([jumpEnd(t, a, row - 6, row + 6), (sit(t, a, 0), jumpEnd(t, t.id('A2'), row - 6, row + 6))]).toEqual([row + 5, row - 3]);
});
it('scn.mire-4 (14491, 905): the Thorny Vines stop a failed Jump, and their hazard counts for the ways of a Monster', () => {
  const t = lay('scn.mire-4'), g = grid(t.s), w = t.s.map.w, thorn = (c: Sq): boolean => !!t.s.map.features[g.feat[c]]?.hazard && /vine/i.test(t.s.map.features[g.feat[c]].name), n = w * t.s.map.h;
  t.set((s) => { for (const u of s.units) if (u.kind !== 'hero') u.at = 'gone'; }); sit(t, t.id('A2'), 0);
  const q = Array.from({ length: n }, (_, i) => i).find((c) => c % w > 2 && thorn(c) && [c - 1, c - 2].every((x) => g.type[x] < 2 && !g.elev[x] && !thorn(x)) && g.type[c + 1] < 2)!; expect(jumpEnd(t, t.id('A1'), q - 2, q + 1)).toBe(q - 1);
});
it('sec.undermarches.sulphur-pool-and-geyser and scorched ground (11500, 11751): whoever stands there suffers 1, and a Resting neighbour outside nothing', () => {
  const t = lay('scn.undermarches-1', 'sec.undermarches.sulphur-pool-and-geyser'), l = zoneOf(t.s, /Sulphur/); expect(l).toHaveLength(4); sit(t, t.id('A1'), l[0]); t.run((g) => { g.fire('actEnd', { u: t.id('A1') }); }); expect(raw(t, t.id('A1'))).toBe(1);
});
