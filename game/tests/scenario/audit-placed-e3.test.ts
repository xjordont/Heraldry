// Auditor placed-e3: Slippery Terrain as a hazard for a failed Jump (913, 915, 1405, 13520, R-331), cutting free of a web (12289), the Pressure Plate (11710), and placed things that the table of
// placed-hazards.test.ts leaves out. Every expectation comes from the text at the line named.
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

const asked: { u: number; kind: string; ent: string }[] = [];
beforeAll(async () => {
  await load(); await ready('monsters-basic');
  const was = OPS.check; OPS.check = (g, f) => { if (!f.step) asked.push({ u: f.v.u as number, kind: String(f.v.kind), ent: String(f.v.ent) }); return was(g, f); };
});
const none = { items: [], talents: [] }, bare = { A1: none, A2: none };
const lay = (scn: string, sec = 'none', rec: object = bare): Scene => {
  const t = scene(scn, { size: 2, lvl: 1, sec, rec: rec as never }).clear(true) as Scene;
  return t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.hp = u.hpMax = 60; u.av = 0; u.rules = u.rules.filter((r) => !/^(anc|bg)/.test(r.r)); } else if (u.kind === 'monster') u.at = 'gone'; });
};
let key = 0;
/** A level, empty board with these tags on squares counted from its middle. */
const flat = (t: Scene, paint: Record<number, number> = {}): Sq => {
  const w = t.s.map.w, q = (t.s.map.h >> 1) * w + (w >> 1);
  t.set((s) => { const tags = s.map.tags.map(() => 0); for (const k in paint) tags[q + Number(k)] = paint[k]; s.map = { ...s.map, type: s.map.type.map(() => 0), tags, elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = []; s.terrKey = `pe3${key++}`; });
  return q;
};
const alone = (t: Scene, ...keep: string[]): void => { t.set((s) => { s.zones = []; for (const o of s.objs) if (!keep.includes(o.key!)) o.gone = true; }); };
const sit = (t: Scene, id: number, q: Sq, up = 0): void => { t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] + up }); }); };
const beast = (t: Scene, m = 'mon.dire-wolf'): number => { t.ops('', [{ op: 'arrive', key: 'pe', units: [{ m }], at: '$q', awake: true } as never], { q: placeAt(0) }); const u = t.s.units.at(-1)!; t.set((s) => { const x = s.units[u.id]; x.hp = x.hpMax = 60; x.av = 0; }); return u.id; };
const conds = (t: Scene, id: number): string[] => t.s.units[id].cond.map((c) => c.c);
const lost = (t: Scene, id: number): number => 60 - t.s.units[id].hp;
const go = (t: Scene, id: number, path: [Sq, string][], mode = 'walk', act?: number): void => { t.run((g) => { g.push('move', { u: id, mode, path, max: 96, move: 1, ...(act ? { act } : {}) } as never); }); };
const ends = (t: Scene, id: number, from: Sq, to: Sq): Sq => { sit(t, id, from); const u = t.s.units[id]; return jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), from, to).sq; };
const ICE = 8 | 1, WET = 8;
const hover = (t: Scene, who: string): void => { t.ops(who, [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Levitation', mods: [{ q: 'fly', v: 14 }, { q: 'custom', if: "e('k') == 'hover'" }] } } as never]); };
const blast = (t: Scene, q: Sq, r = 1): void => { t.ops('A2', [{ op: 'area', at: '$q', shape: { aura: r }, tags: ['explosion'] } as never, { op: 'damage', to: 'area', roll: '0', type: 'fire' }], { q: placeAt(q) }); };

it('rule.4-4-9.jump, rule.2-9-5 (1405, 913, R-331): on every icy board of the game, a failed Jump never ends on ice that the jumper has not stood on, and never stops short of a clean square', () => {
  const bad: unknown[] = []; const seen: Record<string, [number, number]> = {};
  for (const scn of ['scn.pale-city-2', 'scn.pale-city-3', 'scn.pale-city-5', 'scn.pale-city-6']) {
    const t = lay(scn), { w, h } = t.s.map, a = t.id('A1'); t.set((s) => { for (const u of s.units) if (u.id !== a) u.at = 'gone'; });
    let n = 0, stops = 0;
    for (let q = 0; q < w * h; q += 5) {
      const g = G2(t.s), slick = (c: Sq): boolean => (g.tags[c] & 8) !== 0, open = (c: Sq): boolean => g.type[c] === 0 && g.elev[c] === g.elev[q] && !(g.tags[c] & 4) && t.s.objs.every((o) => o.gone || (o.sq !== c && !o.cells?.includes(c)));
      if (!open(q)) continue; sit(t, a, q); const u = t.s.units[a], m = moverOf(t.s, u, 'walk'), o = occFor(t.s, u);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const x = q % w, y = (q / w) | 0, l = [1, 2, 3].map((k) => [x + dx * k, y + dy * k]); if (l.some(([i, j]) => i < 0 || j < 0 || i >= w || j >= h)) continue;
        const c = l.map(([i, j]) => j * w + i); if (!c.every(open)) continue;
        n++; const want = slick(c[0]) ? q : slick(c[1]) ? c[0] : c[1], e = jumpFail(g, o, m, q, c[2]).sq; if (want !== c[1]) stops++;
        if (e !== want) bad.push([scn, q, c, e, want]);
      }
    }
    seen[scn] = [n, stops];
  }
  expect(bad.slice(0, 5)).toEqual([]); for (const k in seen) expect([k, seen[k][0] > 50, seen[k][1] > 0]).toEqual([k, true, true]);
});
it('rule.4-4-9.jump, rule.2-9-5 (1405, 911, 915): wet stone is Slippery Terrain as well as ice; on a diagonal; for a Large combatant one square of ice under it is enough', () => {
  const t = lay('scn.greenmark-1'), w = t.s.map.w, a = t.id('A1'); alone(t); sit(t, t.id('A2'), 0);
  let q = flat(t, { [2]: WET }); expect(ends(t, a, q, q + 4) - q).toBe(1);
  q = flat(t, { [2 * w + 2]: ICE }); expect(ends(t, a, q, q + 3 * w + 3) - q).toBe(w + 1);
  // 2 x 2: the second row alone is icy at column 3, which the body reaches with its second step.
  q = flat(t, { [w + 3]: ICE }); t.set((s) => { s.units[a].sz = 2; }); expect(ends(t, a, q, q + 4) - q).toBe(1);
});
it('rule.4-4-9.jump (1405, 5571): the ice of a Power, laid during the battle, stops a failed Jump too', () => {
  const t = lay('scn.greenmark-1'), a = t.id('A1'); alone(t); sit(t, t.id('A2'), 0); const q = flat(t);
  t.ops('A2', [{ op: 'terrain', at: '$q', add: ['slippery'], until: 'roundEnd' } as never], { q: placeAt(q + 2) }); expect(grid(t.s).tags[q + 2] & 8).toBe(8);
  expect(ends(t, a, q, q + 4) - q).toBe(1);
});
it('rule.2-9-5, rule.4-4-9 (915, 1405): played out from ice, a failed Jump falls Prone at the takeoff and Slides 2" on, and one from dry ground stays dry', () => {
  for (const [paint, end] of [[{ 0: ICE, 1: ICE, 2: ICE, 3: ICE }, 2], [{ 1: ICE, 2: ICE }, 0], [{ 2: ICE }, 1], [{ 3: ICE }, 2]] as const) {
    const t = lay('scn.greenmark-1'), a = t.id('A1'); alone(t); sit(t, t.id('A2'), 0); const q = flat(t, paint); sit(t, a, q);
    t.dice([20, 2]); go(t, a, [[q + 3, 'j']]); expect([end, t.s.units[a].sq - q, conds(t, a), t.left]).toEqual([end, end, ['prone'], 0]);
  }
});
it('scn.pale-city-2.slippery-ground (13520): a Jump that lands on the ice makes the Check of the scenario, one over it does not, and flight does not', () => {
  const run = (paint: Record<number, number>, path: number[], how: string, dice: [number, number][], mode = 'walk'): unknown[] => {
    const t = lay('scn.pale-city-2'), a = t.id('A1'); alone(t); sit(t, t.id('A2'), 0); const q = flat(t, paint); sit(t, a, q); asked.length = 0; t.dice(...dice);
    go(t, a, path.map((c) => [q + c, how]), mode, 1); return [asked.map((x) => x.kind), t.s.units[a].sq - q, conds(t, a), t.left];
  };
  expect(run({ 1: ICE }, [2], 'j', [[20, 15]])).toEqual([['jump'], 2, [], 0]);
  expect(run({ 2: ICE }, [2], 'j', [[20, 15], [20, 15]])).toEqual([['jump', 'slip'], 2, [], 0]);
  expect(run({ 1: ICE, 2: ICE }, [1, 2, 3], 'f', [], 'fly')).toEqual([[], 3, [], 0]);
  // Two squares of ice, one after the other, with dry ground between: no more than one Check in the Move.
  expect(run({ 1: ICE, 3: ICE }, [1, 2, 3, 4], 'w', [[20, 15]])).toEqual([['slip'], 4, [], 0]);
});

const FREE = 'ability:fx.scn-greenmark-2.webbed#act.free';
it('scn.greenmark-4.webbed-sections-movement-penalty (12289): an ally cuts with their own Check for 1 AP, a natural 1 fails, and the freed one alone is moved out', () => {
  for (const [d, ok] of [[1, false], [20, true]] as const) {
    const t = lay('scn.greenmark-4'), z = t.s.zones.find((x) => x.name === 'Webbed Section' && x.cells.length)!, a = t.id('A1'), b = t.id('A2'), q = z.cells.find((c) => z.cells.includes(c + 1))!;
    sit(t, a, q); sit(t, b, q + 1); t.dice([20, 2]); t.run((g) => { g.fire('actEnd', { u: a }); }); expect(conds(t, a)).toEqual(['immobilized']);
    t.start('A2'); const ap = t.s.units[b].ap; asked.length = 0; t.dice([20, d], ...(ok ? [[2, 1] as [number, number]] : [])).say('DEX').act(`${FREE}@${a}`, 'A1').free();
    expect([asked.map((x) => [x.u, x.kind]), ap - t.s.units[b].ap, conds(t, a), z.cells.includes(t.s.units[a].sq), t.s.units[b].sq]).toEqual([[[b, 'interact']], 1, ok ? [] : ['immobilized'], !ok, q + 1]);
  }
});
it('sec.sun-drowned.ancient-tomb-entrance-hazard (11710, 1409): a Jump over the plate leaves it, a Jump onto it springs it, and so does one foot of a Large Monster, who passes', () => {
  const PLATE = 'sec.sun-drowned.ancient-tomb-entrance-hazard';
  const at = (): { t: Scene; q: Sq } => { const t = lay('scn.sun-drowned-1', PLATE), q = flat(t); alone(t, 'plate'); t.set((s) => { const o = s.objs[t.obj('plate').id]; o.sq = q; if (o.cells) o.cells = [q]; }); sit(t, t.id('A2'), 0); return { t, q }; };
  const sprung = (t: Scene): boolean => !!t.obj('plate').gone || !!t.obj('plate').x?.sprung;
  let { t, q } = at(); let a = t.id('A1'); sit(t, a, q - 1); t.dice([20, 15]); go(t, a, [[q + 1, 'j']]); expect([sprung(t), lost(t, a), t.left]).toEqual([false, 0, 0]);
  ({ t, q } = at()); a = t.id('A1'); sit(t, a, q - 2); t.dice([20, 15], [20, 2], [10, 7]); go(t, a, [[q, 'j']]); expect([sprung(t), lost(t, a), t.left]).toEqual([true, 7, 0]);
  ({ t, q } = at()); const m = beast(t, 'mon.dire-bear'), sz = t.s.units[m].sz; sit(t, m, q + 2 - t.s.map.w); go(t, m, [[q + 1 - t.s.map.w, 'w'], [q - t.s.map.w, 'w']]); expect([sz, sprung(t), lost(t, m)]).toEqual([2, true, 0]);
});

/* What the table of placed-hazards.test.ts leaves out. */
it('scn.undermarches-5.shadows-pull (13291): the Deep Shadow takes 1 ice damage from a Hero on the ground or in the air, not beside a lit Font, and never from a Monster', () => {
  const t = lay('scn.undermarches-5'), a = t.id('A1'), q = t.cells('hs')[0], m = beast(t); t.put('A1', q); const c = t.s.units[a].sq; sit(t, t.id('A2'), 0);
  const end = (id: number): number => { const was = lost(t, id); t.run((g) => { g.fire('actEnd', { u: id }); }); return lost(t, id) - was; };
  expect(end(a)).toBe(1); hover(t, 'A1'); sit(t, a, c, 2); expect(end(a)).toBe(1); sit(t, a, 1); sit(t, m, c); expect(end(m)).toBe(0); sit(t, m, 3);
  // 13293: a lit Font negates the Deep Shadow within its Aura 3".
  t.put('A1', 'f2'); expect(end(a)).toBe(1); t.ops('A1', [{ op: 'object', how: 'set', of: 'obj:f2', light: 3, x: { lit: 1 } } as never]); expect(end(a)).toBe(0);
});
it('sec.undermarches.the-lodestone-anomaly (11531): at the start of a round it Pulls everybody within 4" 1" nearer, a Monster too, and nobody 5" away', () => {
  const t = lay('scn.undermarches-1', 'sec.undermarches.the-lodestone-anomaly'), q = flat(t), w = t.s.map.w; alone(t, 'lodestone'); t.set((s) => { const o = s.objs[t.obj('lodestone').id]; o.sq = q; if (o.cells) o.cells = [q]; for (const b of o.body ?? []) Object.assign(s.units[b], { sq: q, z: 0, at: 'in' }); });
  const a = t.id('A1'), b = t.id('A2'), m = beast(t); sit(t, a, q + 4); sit(t, b, q - 5); sit(t, m, q + 4 * w); t.fire('roundStart');
  expect([t.s.units[a].sq - q, t.s.units[b].sq - q, (t.s.units[m].sq - q) / w]).toEqual([3, -5, 3]);
});
it('sec.sun-drowned.collapsing-dune-hazard (11738): an Explosion within 2" brings the dune down on a Hero and spares a Monster, and one 3" away does not', () => {
  for (const [off, hit] of [[2, true], [5, false]] as const) {
    const t = lay('scn.sun-drowned-1', 'sec.sun-drowned.collapsing-dune-hazard'), q = flat(t); alone(t, 'dune'); t.set((s) => { const o = s.objs[t.obj('dune').id]; o.sq = q; o.cells = [q, q + 1]; }); const a = t.id('A1'), m = beast(t); sit(t, t.id('A2'), 0); sit(t, a, q + 1); sit(t, m, q);
    asked.length = 0; blast(t, q - off); expect([off, asked.map((x) => [x.u, x.kind]).sort(), lost(t, m), conds(t, m)]).toEqual([off, hit ? [[a, 'terrain'], [m, 'terrain']].sort() : [], 0, []]);
  }
});
it('sec.pale-city.precarious-icicle-formation (11562): an Explosion within 3" brings the icicles down on whoever stands in the line', () => {
  for (const [off, hit] of [[3, true], [6, false]] as const) {
    const t = lay('scn.pale-city-1', 'sec.pale-city.precarious-icicle-formation'), q = flat(t); alone(t, 'formation'); t.set((s) => { const o = s.objs[t.obj('formation').id]; o.sq = q; if (o.cells) o.cells = [q]; Object.assign(s.scen.sites as object, { formation: [q], line: [q - 1, q, q + 1], patch: [q, q + 1] }); });
    const a = t.id('A1'); sit(t, t.id('A2'), 0); sit(t, a, q + 1); asked.length = 0; blast(t, q - off, 1); expect([off, asked.map((x) => [x.u, x.kind])]).toEqual([off, hit ? [[a, 'terrain']] : []]);
  }
});
it('sec.ashlands.animated-statue-hazard (11331): a Hero who ends an activation within 2" wakes the statue, one 3" away or a Monster does not', () => {
  for (const [who, d, n] of [['H', 2, 1], ['H', 3, 0], ['M', 2, 0]] as const) {
    const t = lay('scn.ashlands-1', 'sec.ashlands.animated-statue-hazard'), o = t.s.objs.find((x) => !x.gone && /statue/i.test(x.name ?? ''))!, q = flat(t); alone(t, o.key!); t.set((s) => { const y = s.objs[o.id]; y.sq = q; if (y.cells) y.cells = [q]; for (const b of y.body ?? []) Object.assign(s.units[b], { sq: q, z: 0, at: 'in' }); });
    const a = t.id('A1'), m = beast(t); sit(t, t.id('A2'), 0); sit(t, a, 4); sit(t, m, 8); const id = who === 'H' ? a : m; sit(t, id, q + d); const was = t.s.units.length; t.run((g) => { g.fire('actEnd', { u: id }); }); expect([who, d, t.s.units.length - was]).toEqual([who, d, n]);
  }
});
