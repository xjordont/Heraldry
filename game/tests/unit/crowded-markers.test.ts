// The markers of two Secondary Objectives, set down as close together as the questions allow: nothing may end inside or across something else.
import { describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { buildOcc, cellsOf, distSq, grid, markerBlocks, terrKeyOf } from '../../src/engine/geom.ts';
import { moverFor, reach } from '../../src/engine/path.ts';
import { viewFor } from '../../src/engine/view.ts';
import { groundOf, SCN } from '../../src/scenarios/index.ts';
import { step } from '../../src/engine/index.ts';
import { decode, encode } from '../../src/save/codec.ts';
import { fingerprint } from '../../tools/invariants.ts';
import { objCells } from '../../src/engine/space.ts';
import type { State } from '../../src/engine/types.ts';
import * as DATA from '../../src/scenarios/data.ts';
import { soundness } from '../../tools/invariants.ts';
import { loadAll, newGame } from '../../tools/load.ts';
import { randomBot } from '../../tools/play.ts';

const { db } = await loadAll();
/** What lies on solid ground, or on a chasm, that is not its own. */
const across = (s: State): string[] => s.objs.filter((o) => !o.gone && o.held < 0 && o.x?.sec).flatMap((o) => s.patches
  .filter((p) => (p.type ?? 0) >= 2 && p.obj !== o.id && p.cells.some((q) => (o.cells ?? [o.sq]).includes(q)))
  // The ground that an objective makes for its own marker.
  .filter((p) => !(p.name === 'Solid Ice Wall' && o.kind === 'ice-wall') && !(p.name === 'Ruined walls' && o.kind === 'door') && !(p.name === 'Chasm' && o.kind === 'chasm') && p.name !== o.name)
  .map((p) => `${o.name} lies across ${p.name}`));

/** Markers of a Secondary Objective that share a square with a marker of anybody else (11181). A dune that is there already is no marker of its own: whatever lies on it stays. */
const shared = (s: State): string[] => { const l = s.objs.filter((o) => !o.gone && o.held < 0 && !(o.key === 'dune' && s.map.features.some((f) => f.sem?.includes('dune')))); return l.filter((o) => o.x?.sec).flatMap((o) => l.filter((p) => p !== o && p.x?.sec !== o.x?.sec && objCells(p).some((q) => objCells(o).includes(q))).map((p) => `${o.name} lies on ${p.name}`)); };

/** Sets a battle up, each marker as near as may be to one that stands already. */
function crowd(id: string, a: string, b: string, seed: number, mode: 'pve' | 'pvpve' = 'pvpve', centre = false): string[] {
  const pick = picker(seed * 77 + 5), near: number[] = [], where = `${id}, ${a} and ${b}, ${seed}`;
  let s = newGame(db, { seed, scenario: id, mode, size: 1 + pick(4), variants: [`sec:${a}`, `sec:${b}`] }, picker(seed)).state;
  if (centre) near.push(...s.map.features.filter((f) => f.id === 'alt' || f.sem?.includes('colossus')).flatMap((f) => f.cells));
  for (let k = 0; k < 400 && s.phase === 'setup' && !s.over; k++) {
    const q = s.ask!, l = /^Place /.test(q.title) ? q.options.filter((o) => !o.no && o.sq !== undefined) : [];
    let d = randomBot(s, q, pick);
    if (l.length) {
      if (near.length && pick(4)) { const c = near[pick(near.length)], far = l.map((o) => distSq(s.map.w, o.sq!, c) + pick(6)); d = { n: q.n, pick: [l[far.indexOf(Math.min(...far))].id] }; }
      near.push(Number(String(d.pick![0]).split(':')[1]));
    }
    s = step(s, d).state;
    const bad = [...soundness(s), ...across(s)];
    if (bad.length) return [`${where}, after "${q.title}": ${bad[0]}`];
  }
  const on = shared(s);
  return on.length ? [`${where}: ${on[0]}`] : s.phase === 'setup' ? [`${where}: the setup does not end`] : s.scen.$held ? [`${where}: squares are still held`] : [];
}

describe('markers that are set down close together', () => {
  newGame(db, { seed: 1, scenario: 'scn.pale-city-5' }, picker(1));
  const S = (k: string): string => `sec.pale-city.${k}`;
  it('an iced-over crate keeps off an ice wall that is chosen already (seed 445888301 of the long sample)', () => {
    for (let seed = 1; seed <= 25; seed++) expect(crowd('scn.pale-city-5', S('shifting-mirror-maze-illusory-ice-walls'), S('ice-bound-supply-cache'), seed)).toEqual([]);
  });
  it('nothing is laid on the Altar of the Broken Saints or on the Colossus, which cover more than their markers show before the battle', () => {
    const A = (k: string): string => `sec.ashlands.${k}`, D = (k: string): string => `sec.sun-drowned.${k}`;
    for (let seed = 1; seed <= 12; seed++) {
      expect(crowd('scn.ashlands-5', A('sealed-sarcophagus-chamber'), A('haunted-sarcophagus'), seed, seed % 2 ? 'pve' : 'pvpve', true)).toEqual([]);
      expect(crowd('scn.sun-drowned-5', D('abandoned-smugglers-sandcrawler'), D('shimmering-oasis-contested'), seed, seed % 2 ? 'pve' : 'pvpve', true)).toEqual([]);
    }
  });
  /** The setup by "Choose for me" alone. */
  const easy = (scenario: string, seed: number, sec: string[], mode: 'pve' | 'pvpve' = 'pve', size = 2): State => { let s = newGame(db, { seed, scenario, mode, size, variants: sec.map((x) => `sec:${x}`) }, picker(seed)).state; while (s.phase === 'setup') s = step(s, { n: s.ask!.n, pick: [String(s.ask!.ctx.suggest)] }).state; return s; };
  it('ground that a rule lays when the battle starts keeps off the Primary Objectives and the deployment zones', { timeout: 120_000 }, () => {
    const bad: string[] = [], cases = [['greenmark', 'entangling-bramble-patch', 'Dense Brambles'], ['greenmark', 'fey-circle-of-illusions', 'Mushroom Ring'], ['sun-drowned', 'scorched-earth-scar', 'Scorched Ground']];
    for (const [climate, sec, name] of cases) for (let n = 1; n <= 6; n++) for (let seed = 1; seed <= 12; seed++) {
      const s = easy(`scn.${climate}-${n}`, seed, [`sec.${climate}.${sec}`]), z = s.zones.find((x) => x.name === name)!, zone = ((s.scen.zones ?? []) as string[]).flatMap((k) => s.map.zones[k] ?? []);
      expect(z, `${name}, ${climate} ${n}, ${seed}`).toBeDefined();
      for (const o of s.objs) if (!o.gone && o.held < 0 && !o.x?.sec && objCells(o).some((q) => z.cells!.includes(q))) bad.push(`${climate} ${n}, ${seed}: ${name} on ${o.name}`);
      if (z.cells!.some((q) => zone.includes(q))) bad.push(`${climate} ${n}, ${seed}: ${name} in a deployment zone`);
    }
    expect(bad).toEqual([]);
  });
  it('11445: the chasm with its Rock Bridge comes in every cavern, however narrow, and parts nothing', { timeout: 120_000 }, () => {
    for (const n of [3, 5]) for (const seed of [21, 582, 1128, 1230, 1572, 1650, 1, 2, 3, 4, 5, 6]) {
      const s = easy(`scn.undermarches-${n}`, seed, ['sec.undermarches.unstable-rock-bridge-hazard']), o = s.objs.find((x) => x.key === 'bridge');
      expect(o?.cells?.length, `undermarches ${n}, ${seed}`).toBe(3);
      expect(s.patches.filter((p) => p.name === 'Chasm').flatMap((p) => p.cells).length, `undermarches ${n}, ${seed}`).toBeGreaterThanOrEqual(6);
    }
  });
  it('11543: the flooded tunnel is laid where the party put it', () => {
    for (const seed of [79, 127, 3, 9, 15]) {
      let s = newGame(db, { seed, scenario: 'scn.undermarches-3', mode: 'pve', size: 1, variants: ['sec:sec.undermarches.flooded-section-with-hidden-current'] }, picker(seed)).state, at = -1;
      while (s.phase === 'setup') { const q = s.ask!, d = String(q.ctx.suggest); if (q.ctx.k === 'sec') at = Number(d.split(':')[1]); s = step(s, { n: q.n, pick: [d] }).state; }
      if (at >= 0) expect(s.scen.flood, `${seed}`).toContain(at);
      expect((s.scen.flood as number[]).length).toBeGreaterThanOrEqual(4);
    }
  });
  /** What stands beside no square that the first Hero can walk to, by open ground alone. */
  const sealed = (s: State): string[] => {
    const g = grid(s), { w, h } = s.map, hero = s.units.find((u) => u.kind === 'hero' && u.at === 'in')!, l = s.objs.filter((o) => !o.gone && o.held < 0 && o.sq >= 0), shut = new Set(l.filter(markerBlocks).flatMap(objCells));
    const next = (q: number): number[] => { const x = q % w, y = (q / w) | 0; return [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1].filter((c) => c >= 0); };
    const seen = new Set([hero.sq]), todo = [hero.sq];
    for (let q = todo.pop(); q !== undefined; q = todo.pop()) for (const c of next(q)) if (!seen.has(c) && g.type[c] <= 1 && !shut.has(c)) { seen.add(c); todo.push(c); }
    const off = (cells: number[]): boolean => !cells.some((q) => seen.has(q) || next(q).some((c) => seen.has(c)));
    return [...l.filter((o) => o.kind !== 'study' && off(objCells(o))).map((o) => o.name), ...s.units.filter((u) => u.at === 'in' && u.kind !== 'thing' && off(cellsOf(w, u.sq, u.sz))).map((u) => u.name)];
  };
  it.each([
    ['undermarches-5', 'flooded-section-with-hidden-current', '', 'pve', [10322, 10343]],
    ['undermarches-1', 'flooded-section-with-hidden-current', '', 'pve', [10307]],
    ['undermarches-1', 'flooded-section-with-hidden-current', 'echoing-chasm-of-nightmares', 'pvpve', [10184, 10140]],
    ['undermarches-5', 'flooded-section-with-hidden-current', 'echoing-chasm-of-nightmares', 'pvpve', [10362, 32040, 3008]],
    ['undermarches-1', 'flooded-section-with-hidden-current', 'unstable-rock-bridge-hazard', 'pvpve', [10184, 10140]],
    ['undermarches-1', 'chasm-echoes-of-warning', '', 'pve', [926]],
    ['pale-city-1', 'frozen-sages-hidden-study', '', 'pve', [1]],
    ['pale-city-5', 'frozen-sages-hidden-study', '', 'pve', [11, 17, 60014, 60335, 60256]],
    ['pale-city-6', 'frozen-sages-hidden-study', '', 'pve', [24, 60034, 60223, 60332, 60405]],
    ['pale-city-3', 'frozen-sages-hidden-study', '', 'pvpve', [51447, 60331, 60543, 52815]],
    ['pale-city-3', 'shifting-mirror-maze-illusory-ice-walls', 'ice-bound-supply-cache', 'pvpve', [40557, 40015]],
    ['pale-city-2', 'shifting-mirror-maze-illusory-ice-walls', '', 'pve', [52989]],
    ['sun-drowned-3', 'abandoned-smugglers-sandcrawler', '', 'pve', [2218]],
  ] as [string, string, string, 'pve' | 'pvpve', number[]][])('nothing is walled off: %s, %s %s', (at, a, b, mode, seeds) => {
    const S = (k: string): string => `sec.${at.replace(/-\d$/, '')}.${k}`;
    for (const seed of seeds) for (const size of [1, 2, 4]) expect(sealed(easy(`scn.${at}`, seed, [a, b].filter(Boolean).map(S), mode, size)), `${at}, ${seed}, ${size}`).toEqual([]);
  });
  it.each(['unstable-rock-bridge-hazard', 'echoing-chasm-of-nightmares', 'chasm-echoes-of-warning'])('13008: %s keeps off the landings of the Path of Ledges', { timeout: 120_000 }, (sec) => {
    const over = (s: State, solid: number[], speed: number): boolean => {
      const hero = s.units.find((u) => u.kind === 'hero')!, x = { ...s, patches: [...s.patches, ...(solid.length ? [{ id: 99999, cells: solid, type: 2 as const, name: 'x' }] : [])], terrKey: '' }; x.terrKey = terrKeyOf(x);
      const g = grid(x), from = s.map.zones[(s.scen.zones as string[])[0]][0], u = { ...hero, sq: from, z: g.elev[from], sz: 1 as const, at: 'in' as const }, r = reach(g, buildOcc({ map: s.map, units: [], objs: s.objs.filter((o) => o.key !== 'map'), groups: s.groups }), moverFor(s, u, { u: 9999, sq: from, speed }), 30000);
      return r.cost.slice((s.map.h - 6) * s.map.w).some((c) => c >= 0);
    };
    for (const seed of [12, 16, 27, 30, 34, 44]) {
      let s = newGame(db, { seed, scenario: 'scn.undermarches-2', mode: 'pve', size: 2, variants: [`sec:sec.undermarches.${sec}`] }, picker(seed)).state;
      while (s.phase === 'setup' && s.ask!.ctx.k !== 'sec') s = step(s, { n: s.ask!.n, pick: [String(s.ask!.ctx.suggest)] }).state;
      const q = s.ask!, spot = SCN.secondaries.get(String(q.ctx.id))!.place![0].spot;
      // A Speed of 6", 5", and 4".
      for (const speed of [12, 10, 8]) {
        expect(over(s, [], speed), `${seed}`).toBe(true);
        expect(q.options.filter((o) => !over(s, spot.solid!(s, o.sq!, groundOf(s, q, o.sq!)!), speed)).map((o) => o.sq), `${seed}, ${speed / 2}"`).toEqual([]);
      }
    }
  });
  it('13012: whoever has a Speed of 4" can cross the Path of Ledges on every map', { timeout: 60_000 }, () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = easy('scn.undermarches-2', seed, ['none']), hero = s.units.find((u) => u.kind === 'hero')!, g = grid(s), from = s.map.zones[(s.scen.zones as string[])[0]][0], u = { ...hero, sq: from, z: g.elev[from], sz: 1 as const, at: 'in' as const };
      const r = reach(g, buildOcc({ map: s.map, units: [], objs: s.objs.filter((o) => o.key !== 'map'), groups: s.groups }), moverFor(s, u, { u: 9999, sq: from, speed: 8 }), 30000);
      expect(r.cost.slice((s.map.h - 6) * s.map.w).some((c) => c >= 0), `${seed}`).toBe(true);
    }
  });
  it('11613: the Weather lies on all three ice walls alike, and tells nobody which is solid', () => {
    let n = 0;
    for (const [k, seed] of [[2, 13], [2, 19], [2, 25], [1, 18], [4, 3], [5, 22], [5, 34], [2, 37]]) {
      const s = easy(`scn.pale-city-${k}`, seed, ['sec.pale-city.shifting-mirror-maze-illusory-ice-walls']), walls = [0, 1, 2].map((i) => (s.scen.sites as Record<string, number[]>)[`w${i}`]);
      for (const side of [0, 1] as const) { const v = viewFor(s, side), laid = [...v.patches, ...v.zones].filter((p) => (p.cells?.length ?? 0) > 100); if (laid.length) n++; for (const p of laid) expect(new Set(walls.map((l) => l.filter((q) => p.cells!.includes(q)).length)).size, `${k}, ${seed}: ${p.name}`).toBe(1); }
    }
    expect(n).toBeGreaterThan(4);
  });
  it('a Monster Group that a party has placed keeps its square', () => {
    let s = newGame(db, { seed: 3, scenario: 'scn.pale-city-1', mode: 'pve', size: 4 }, picker(3)).state; const had: number[] = [];
    while (s.phase === 'setup') { const q = s.ask!; if (q.ctx.k === 'group') { expect(q.options.map((o) => o.sq)).not.toEqual(expect.arrayContaining([had.length ? had[0] : -9])); had.push(Number(String(q.ctx.suggest).split(':')[1])); } s = step(s, { n: q.n, pick: [String(q.ctx.suggest)] }).state; }
    expect(had.length).toBeGreaterThan(1); expect(new Set(had).size).toBe(had.length); expect(s.scen.$held).toBeUndefined();
  });
  it('13645: a battle that is kept and opened again between two Clockwork Guardians still offers the same squares', () => {
    let s = newGame(db, { seed: 1, scenario: 'scn.pale-city-4', mode: 'pvpve', size: 2 }, picker(1)).state, n = 0;
    while (s.phase === 'setup') {
      const d = { n: s.ask!.n, pick: [String(s.ask!.ctx.suggest)] }, a = step(s, d).state, b = step(decode(encode(s)) as State, d).state;
      if (/Clockwork Guardian/.test(a.ask?.title ?? '')) { n++; expect(b.ask!.options.length).toBe(a.ask!.options.length); expect(a.ask!.options.length).toBeLessThan(40); }
      expect(fingerprint(b)).toBe(fingerprint(a));
      s = a;
    }
    expect(n).toBeGreaterThan(1);
  });
  it.each(['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'])('%s: every pair of objectives', { timeout: 240_000 }, (climate) => {
    const l = DATA.T.secondary.get(climate)!.map((x) => x.id as string), bad: string[] = [];
    let n = 0;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { n++; bad.push(...crowd(`scn.${climate}-${1 + (n % 6)}`, n % 2 ? l[i] : l[j], n % 2 ? l[j] : l[i], n, n % 5 ? 'pvpve' : 'pve')); }
    expect(n).toBe(190);
    expect(bad).toEqual([]);
  });
});
