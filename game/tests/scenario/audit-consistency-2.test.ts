// The second independent audit of consistency-1 in the scenarios: the Crocodiles (11852) and the Stag (11224) under R-325. Distances and results come from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { grid } from '../../src/engine/geom.ts';
import { placeAt } from '../../src/engine/place.ts';
import { TAG } from '../../src/engine/types.ts';

beforeAll(async () => { await load(); });

const NEST = 'sec.mire.crocodiles-guarded-nest', STAG = 'sec.greenmark.sacred-deer-of-the-grove';
const squares = (t: Scene, u: { sq: number; sz: number }): number[] => Array.from({ length: Math.max(1, u.sz) ** 2 }, (_, i) => u.sq + (i % Math.max(1, u.sz)) + Math.floor(i / Math.max(1, u.sz)) * t.s.map.w);
const who = (t: Scene, key: string) => t.s.units.filter((u) => u.key === key && u.at === 'in');

/** A straight way of open floor whose nearest square is exactly `near` inches from one of `of`, and whose ends are farther than 3" (or begins there, with `start`). */
function way(t: Scene, of: number[], near: number, x: { mover?: number; start?: boolean } = {}): { sqs: number[]; dir: number } | undefined {
  const g = grid(t.s), { w, h } = t.s.map, d = (q: number): number => Math.min(...of.map((c) => t.gap(q, c)));
  const free = (q: number): boolean => !g.type[q] && !g.elev[q] && !(g.tags[q] & (TAG.shallow | TAG.deep)) && !t.s.units.some((u) => u.at === 'in' && u.id !== x.mover && squares(t, u).includes(q)) && !t.s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q));
  for (let n = 2; n <= 9; n++) for (let y = 0; y < h; y++) for (let c = 0; c < w; c++) for (const [dx, dy, dir] of [[1, 0, 3], [0, 1, 5]]) {
    if (c + dx * (n - 1) >= w || y + dy * (n - 1) >= h) continue;
    const sqs = Array.from({ length: n }, (_, i) => (y + dy * i) * w + c + dx * i), k = sqs.map(d);
    if (!sqs.every(free) || Math.min(...k) !== near || k[n - 1] <= 3) continue;
    if (x.start ? k[0] !== near || k.slice(1).some((v) => v <= 3) : near <= 3 ? k[0] <= 3 : false) continue;
    return { sqs, dir };
  }
  return undefined;
}
/** Their own Shift that way: a Push moves nobody within a distance (R-207, owner). */
const stride = (t: Scene, id: number, l: { sqs: number[]; dir: number }): Scene => t.set((s) => { const u = s.units[id]; u.sq = l.sqs[0]; u.hp = u.hpMax = 200; }).free().stride(id, l.sqs.slice(1));
const push = (t: Scene, id: number, l: { sqs: number[]; dir: number }): Scene => { t.set((s) => { const u = s.units[id]; u.sq = l.sqs[0]; u.hp = u.hpMax = 200; }).free().ops('', [{ op: 'push', to: '$x', d: l.sqs.length - 1, dir: l.dir } as never], { x: id }); expect(t.s.units[id].sq).toBe(l.sqs.at(-1)); return t; };
const shift = (t: Scene, id: number, from: number, to: number): Scene => { t.set((s) => { const u = s.units[id]; u.sq = from; u.hp = u.hpMax = 200; }).free().ops('', [{ op: 'teleport', who: '$x', d: 99, to: '$q' } as never], { x: id, q: placeAt(to) }); expect(t.s.units[id].sq).toBe(to); return t; };

describe('sec.mire.crocodiles-guarded-nest (11852)', () => {
  const nest = (lvl: number, seed: number): Scene => scene('scn.mire-1', { size: 2, seed, lvl, sec: NEST, rec: { A1: { items: [] }, A2: { items: [] } } }).clear();
  const awake = (t: Scene): boolean[] => who(t, 'mon.crocodile').map((u) => !!t.s.groups[u.group - 1].awake);
  const run = (near: number, start: boolean, by = stride): boolean => {
    for (let seed = 1; seed < 60; seed++) {
      const t = nest(1, seed), c = who(t, 'mon.crocodile').flatMap((u) => squares(t, u)), l = way(t, c, near, { mover: t.id('A1'), start });
      if (!l) continue;
      expect(awake(t)).toEqual([false]);
      return awake(by(t, t.id('A1'), l))[0];
    }
    throw new Error(`no way at ${near}`);
  };
  it('audit2 sec.mire.crocodiles-guarded-nest (11852): a Shift past at exactly 3" wakes the Crocodile, one past at 3.5" does not, and neither does a Push past at 3" (R-207)', () => {
    expect([run(3, false), run(3.5, false), run(3, false, push)]).toEqual([true, false, false]);
  });
  it('audit2 sec.mire.crocodiles-guarded-nest (11849, 11852): "each Crocodile": of two at APL 4, a Shift past one alone wakes that one alone', () => {
    for (let seed = 1; seed < 90; seed++) {
      const t = nest(4, seed), l = who(t, 'mon.crocodile');
      expect(l).toHaveLength(2);
      const a = squares(t, l[0]), b = squares(t, l[1]), ww = way(t, a, 3, { mover: t.id('A1') });
      if (!ww || ww.sqs.some((q) => Math.min(...b.map((c) => t.gap(q, c))) <= 3)) continue;
      expect(awake(stride(t, t.id('A1'), ww))).toEqual([true, false]);
      return;
    }
    throw new Error('no such map');
  });
});

describe('sec.greenmark.sacred-deer-of-the-grove and mon.majestic-stag (11224)', () => {
  const grove = (seed: number): Scene => scene('scn.greenmark-1', { size: 2, seed, lvl: 1, sec: STAG, rec: { A1: { items: [] }, A2: { items: [] } } }).clear(true);
  const goblin = (t: Scene): number => { const id = t.s.units.length; t.ops('', [{ op: 'arrive', key: 'aud', units: [{ m: 'mon.goblin' }], at: '$q', within: 9 }] as never, { q: placeAt(t.s.map.w * 2 + 2) }); return id; };
  const run = (near: number, how: 'push' | 'jump' | 'shift', mover: 'monster' | 'hero', start = false): boolean => {
    for (let seed = 1; seed < 60; seed++) {
      const t = grove(seed), m = mover === 'monster' ? goblin(t) : t.id('A1'), was = t.u('stag').sq, l = way(t, [was], near, { mover: m, start });
      if (!l) continue;
      if (how === 'push') push(t, m, l); else if (how === 'shift') stride(t, m, l); else shift(t, m, l.sqs.at(-1)!, l.sqs.find((q) => t.gap(q, was) === near)!);
      return t.u('stag').sq !== was;
    }
    throw new Error('no way');
  };
  it('audit2 sec.greenmark.sacred-deer-of-the-grove (11224): a Monster whose Shift goes past at exactly 3" makes the Stag flee, and not at 3.5", and a Push past does so too', () => {
    // RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count."
    expect([run(3, 'shift', 'monster'), run(3.5, 'shift', 'monster'), run(3, 'push', 'monster'), run(3.5, 'push', 'monster')]).toEqual([true, false, true, false]);
  });
  it('audit2 sec.greenmark.sacred-deer-of-the-grove (11224): no teleport of a Monster makes them flee (R-207), and a Hero never does', () => {
    expect([run(3, 'jump', 'monster'), run(3, 'shift', 'hero'), run(3, 'jump', 'hero')]).toEqual([false, false, false]);
  });
  it('audit2 mon.majestic-stag (11222, 11224): a Push of the Stag is no movement of a Monster, so they do not flee', () => {
    const t = grove(1), u = t.u('stag'), w = t.s.map.w, g = grid(t.s);
    let q = -1;
    for (let y = 8; y < 28 && q < 0; y++) for (let x = 8; x < 28 && q < 0; x++) if (Array.from({ length: 3 }, (_, i) => y * w + x + i).every((c) => !g.type[c] && !g.elev[c] && !g.tags[c] && !t.s.units.some((z) => z.at === 'in' && squares(t, z).includes(c)))) q = y * w + x;
    t.set((s) => { s.units[u.id].sq = q; }).free().ops('', [{ op: 'push', to: '$x', d: 2, dir: 3 } as never], { x: u.id });
    expect(t.u('stag').sq).toBe(q + 2);
  });
  it('audit2 mon.majestic-stag (11224): in flight they go no farther than 8", and end nearer to an edge', () => {
    for (let seed = 1; seed < 60; seed++) {
      const t = grove(seed), m = goblin(t), was = t.u('stag').sq, l = way(t, [was], 3, { mover: m }), { w, h } = t.s.map;
      if (!l) continue;
      stride(t, m, l);
      const u = t.u('stag'), edge = (q: number): number => Math.min(q % w, Math.floor(q / w), w - 1 - (q % w), h - 1 - Math.floor(q / w));
      expect(u.at === 'gone' || t.gap(was, u.sq) <= 8).toBe(true);
      expect(edge(u.sq)).toBeLessThan(edge(was));
      return;
    }
  });
});

// An entry of the same wording that the lane did not change.
describe('5. Others of the wording (R-325, 1359)', () => {
  it('audit2 sec.greenmark.alpha-predators-territory (11283): a Hero whom a Push carries into the quadrant has entered it (1359)', () => {
    const t = scene('scn.greenmark-1', { size: 2, seed: 1, lvl: 1, sec: 'sec.greenmark.alpha-predators-territory', rec: { A1: { items: [] }, A2: { items: [] } } }).clear();
    const f = t.s.scen as unknown as Record<string, number>, { w, h } = t.s.map, Q = f.alphaQ, g = grid(t.s), quad = (q: number): number => 1 + (2 * (q % w) + 1 > w ? 1 : 0) + (2 * Math.floor(q / w) + 1 > h ? 2 : 0);
    const free = (q: number): boolean => !g.type[q] && !g.elev[q] && !g.tags[q] && !t.s.units.some((u) => u.at === 'in' && squares(t, u).includes(q));
    const go = (how: 'push' | 'teleport'): number => {
      for (let y = 1; y < h - 1; y++) for (const [a, b, dir] of [[w / 2 - 1, w / 2, 3], [w / 2, w / 2 - 1, 7]]) {
        const p = y * w + a, q = y * w + b;
        if (!free(p) || !free(q) || quad(q) !== Q || quad(p) === Q) continue;
        t.set((s) => { (s.scen as unknown as Record<string, unknown>).alpha0 = 0; s.units[t.id('A1')].sq = p; }).free();
        t.ops('', [how === 'push' ? { op: 'push', to: '$x', d: 1, dir } : { op: 'teleport', who: '$x', d: 9, to: '$q' }] as never, { x: t.id('A1'), q: placeAt(q) });
        expect(t.u('A1').sq).toBe(q);
        return (t.s.scen as unknown as Record<string, number>).alpha0;
      }
      throw new Error('no place');
    };
    expect([go('teleport'), go('push')]).toEqual([1, 1]);
  });
  it('audit2 scn.mire-3 (14447): a Hero whom a Push carries through the 6" of the Razor Reeds marker has entered them, as one who walks has', () => {
    const go = (how: 'push' | 'walk'): boolean => {
      for (let seed = 1; seed < 40; seed++) {
        const t = scene('scn.mire-3', { size: 2, seed, lvl: 1, rec: { A1: { items: [] }, A2: { items: [] } } }).clear(true), g = grid(t.s), q = t.s.map.marks.g1[0], { w, h } = t.s.map, x = q % w, y = Math.floor(q / w) + 6;
        const l = [y * w + x - 1, y * w + x, y * w + x + 1];
        if (x < 1 || x > w - 2 || y >= h || l.some((c) => g.type[c] || g.elev[c] || g.tags[c] || t.s.units.some((u) => u.at === 'in' && squares(t, u).includes(c)) || t.s.objs.some((o) => !o.gone && (o.cells ?? [o.sq]).includes(c)))) continue;
        t.set((s) => { s.units[t.id('A1')].sq = l[0]; }).free();
        if (how === 'push') t.ops('', [{ op: 'push', to: '$x', d: 2, dir: 3 } as never], { x: t.id('A1') }); else t.start('A1').move(x + 1, y);
        expect(t.u('A1').sq).toBe(l[2]);
        return !!(t.s.scen as unknown as Record<string, unknown>).reeds;
      }
      throw new Error('no such map');
    };
    expect([go('walk'), go('push')]).toEqual([true, true]);
  });
});
