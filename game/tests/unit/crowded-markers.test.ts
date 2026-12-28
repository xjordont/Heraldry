// The markers of two Secondary Objectives, set down as close together as the questions allow: nothing may end inside or across something else.
import { describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { distSq } from '../../src/engine/geom.ts';
import { step } from '../../src/engine/index.ts';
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
  it.each(['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'])('%s: every pair of objectives', { timeout: 240_000 }, (climate) => {
    const l = DATA.T.secondary.get(climate)!.map((x) => x.id as string), bad: string[] = [];
    let n = 0;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { n++; bad.push(...crowd(`scn.${climate}-${1 + (n % 6)}`, n % 2 ? l[i] : l[j], n % 2 ? l[j] : l[i], n, n % 5 ? 'pvpve' : 'pve')); }
    expect(n).toBe(190);
    expect(bad).toEqual([]);
  });
});
