// The markers of two Secondary Objectives, set down as close together as the questions allow: nothing may end inside or across something else.
import { describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { distSq } from '../../src/engine/geom.ts';
import { step } from '../../src/engine/index.ts';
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

/** Sets a battle up, each marker as near as may be to one that stands already. */
function crowd(id: string, a: string, b: string, seed: number, mode: 'pve' | 'pvpve' = 'pvpve'): string[] {
  const pick = picker(seed * 77 + 5), near: number[] = [], where = `${id}, ${a} and ${b}, ${seed}`;
  let s = newGame(db, { seed, scenario: id, mode, size: 1 + pick(4), variants: [`sec:${a}`, `sec:${b}`] }, picker(seed)).state;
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
  return s.phase === 'setup' ? [`${where}: the setup does not end`] : s.scen.$held ? [`${where}: squares are still held`] : [];
}

describe('markers that are set down close together', () => {
  newGame(db, { seed: 1, scenario: 'scn.pale-city-5' }, picker(1));
  const S = (k: string): string => `sec.pale-city.${k}`;
  it('an iced-over crate keeps off an ice wall that is chosen already (seed 445888301 of the long sample)', () => {
    for (let seed = 1; seed <= 25; seed++) expect(crowd('scn.pale-city-5', S('shifting-mirror-maze-illusory-ice-walls'), S('ice-bound-supply-cache'), seed)).toEqual([]);
  });
  it.each(['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'])('%s: every pair of objectives', { timeout: 240_000 }, (climate) => {
    const l = DATA.T.secondary.get(climate)!.map((x) => x.id as string), bad: string[] = [];
    let n = 0;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { n++; bad.push(...crowd(`scn.${climate}-${1 + (n % 6)}`, n % 2 ? l[i] : l[j], n % 2 ? l[j] : l[i], n, n % 5 ? 'pvpve' : 'pve')); }
    expect(n).toBe(190);
    expect(bad).toEqual([]);
  });
});
