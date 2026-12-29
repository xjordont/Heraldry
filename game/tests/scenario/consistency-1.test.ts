// Readings of scenarios that two parts of the game once took in two ways: movement near a hazard (R-325, 1353 to 1355), "near" (R-23), and one roll for all (R-267).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { grid } from '../../src/engine/geom.ts';
import { TAG } from '../../src/engine/types.ts';

beforeAll(async () => { await load(); });

/** The scenario, the entry, its object, the distance, and the line. */
const SITES: [string, string, string, number, number][] = [
  ['scn.sun-drowned-3', '', 'Pressure Plate', 1, 14005],
  // 11219 is no longer one of them (Q26).
  ['scn.undermarches-3', 'sec.undermarches.spider-ambush-ledge-and-eggs', 'sac1', 2, 11458],
  ['scn.undermarches-3', 'sec.undermarches.predators-glowing-lure', 'glow', 1, 11510],
  ['scn.mire-1', 'sec.mire.glyph-of-a-thousand-bites', 'glyph', 1, 11906],
  ['scn.mire-1', 'sec.mire.marsh-gas-seep-and-ignition', 'Gas Seep', 2, 11910],
];

describe('5. Moving within a distance of a hazard (R-325, 1353 to 1355)', () => {
  for (const [scn, sec, name, r, line] of SITES) {
    /** The first map on which a straight way of open floor goes past the hazard, beginning and ending farther off. */
    const place = (): { t: Scene; id: number; way: number[]; dir: number } => {
      for (let seed = 1; seed < 30; seed++) {
        const t = scene(scn, { size: 2, seed, lvl: 1, ...(sec ? { sec } : {}), rec: { A1: { items: [] }, A2: { items: [] } } }).clear();
        const o = t.s.objs.find((x) => !x.gone && x.held < 0 && (x.key === name || x.name === name)), g = grid(t.s), w = t.s.map.w;
        if (!o) continue;
        const free = (c: number): boolean => (name !== 'Gas Seep' || !(g.tags[c] & (TAG.shallow | TAG.deep))) && !g.type[c] && !g.elev[c] && !t.s.units.some((u) => u.at === 'in' && u.sq === c && u.key !== 'A1') && !t.s.objs.some((x) => !x.gone && (x.cells ?? [x.sq]).includes(c));
        for (let y = 0; y < t.s.map.h; y++) for (let x = 0; x < w; x++) for (const [dx, dy, dir] of [[1, 0, 3], [0, 1, 5]]) {
          const n = 2 * r + 3, way = Array.from({ length: n }, (_, i) => [x + dx * i, y + dy * i] as const);
          if (way[n - 1][0] >= w || way[n - 1][1] >= t.s.map.h) continue;
          const l = way.map(([a, b]) => b * w + a), d = l.map((c) => t.gap(c, o.sq));
          if (l.every(free) && d[0] > r && d[n - 1] > r && Math.min(...d) <= r) return { t: t.put('A1', l[0]).free(), id: o.id, way: l, dir };
        }
      }
      throw new Error(`no way past ${name}`);
    };
    const state = (t: Scene, id: number): string => JSON.stringify([t.s.objs[id].gone ?? false, t.s.objs[id].x ?? null, t.s.units.length]);
    it(`R-325, ${sec || `${scn}.ancient-hazards`} (${line}): a Hero whose own Shift goes past, from outside to outside, sets it off, and so does a Push`, () => {
      const { t, id, way, dir } = place(), was = state(t, id), own = place(), before = state(own.t, own.id);
      // Only fire lights the gas.
      if (name === 'Gas Seep') for (const x of [t, own.t]) x.set((s) => { s.units[x.id('A1')].cond.push({ c: 'burning', src: -1, by: -1 } as never); });
      // RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count."
      t.ops('', [{ op: 'push', to: '$x', d: way.length - 1, dir } as never], { x: t.id('A1') });
      expect([t.u('A1').sq !== way[0], state(t, id) === was]).toEqual([true, false]);
      own.t.put('A1', own.way[0]).stride('A1', own.way.slice(1));
      expect(state(own.t, own.id)).not.toBe(before);
    });
  }
});

describe('6. Near, with no distance, is within 3" (R-23)', () => {
  it('R-23, sec.pale-city.territorial-tundra-wolf-pack (11635): the den lies within 3" of an edge, and on some maps farther than 2"', () => {
    const l: number[] = [];
    for (let seed = 1; seed <= 24; seed++) {
      const t = scene('scn.pale-city-1', { size: 2, seed, lvl: 1, sec: 'sec.pale-city.territorial-tundra-wolf-pack' }), o = t.s.objs.find((x) => x.key === 'den')!, w = t.s.map.w, x = o.sq % w, y = Math.floor(o.sq / w);
      l.push(Math.min(x, y, w - 1 - x, t.s.map.h - 1 - y));
    }
    expect(Math.max(...l)).toBe(3);
  });
});
