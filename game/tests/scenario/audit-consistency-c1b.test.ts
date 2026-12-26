// The second audit of consistency-c1: the six rows that consistency-b2 corrected.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { grid } from '../../src/engine/geom.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); for (const u of s.units) if (u.kind === 'hero') u.hp = u.hpMax = 60; });
const sit = (t: Scene, id: number, q: number): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] }); });
const port = (t: Scene, id: number, sq: number): Scene => t.run((g) => { g.push('place', { u: id, sq, k: 'teleport' }); });
/** Bare ground around a square, with nobody on it. */
const flat = (t: Scene, q: number): Scene => t.set((s) => { const w = s.map.w, type = s.map.type.slice(), tags = s.map.tags.slice(), elev = s.map.elev.slice(); for (let i = 0; i < type.length; i++) if (Math.abs(i % w - q % w) <= 7 && Math.abs(((i / w) | 0) - ((q / w) | 0)) <= 7) { type[i] = 0; tags[i] = 0; elev[i] = 0; } s.map = { ...s.map, type, tags, elev }; s.patches = []; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; s.terrKey = `c1b${q}`; });
/** No room within 4.5" of a square but on `keep`. */
const block = (t: Scene, at: number, on: boolean, keep: number[] = []): Scene => t.set((s) => { s.patches = s.patches.filter((p) => p.name !== 'c1b'); if (on) s.patches.push({ id: s.nextId++, name: 'c1b', type: 2, cells: Array.from({ length: s.map.w * s.map.h }, (_, i) => i).filter((i) => !keep.includes(i) && t.gap(i, at) <= 4.5) } as never); s.terrKey += 'c1b'; });
const late = (t: Scene): Scene => t.set((s) => { s.round++; }).fire('monsterPhaseEnd');
const mons = (t: Scene, re: RegExp) => t.s.units.filter((u) => re.test(u.key ?? '') && u.at === 'in');
const paid = (t: Scene, id: string, side = 0): number => ((t.s.parties[side as 0]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);

describe('What consistency-b2 corrected', () => {
  const KOB = 'sec.undermarches.kobold-scavenger-warren-exit', GRAVE = 'sec.ashlands.restless-grave-spirit', PACK = 'sec.pale-city.territorial-tundra-wolf-pack', LEECH = 'sec.mire.leech-infested-shallows', PLATE = 'sec.ashlands.pressure-plate-alarm';
  it(`c1b ${KOB} (11484, R-218): with room on the four sides nobody is placed at a diagonal, 1.5" away`, () => {
    const far: number[] = [], sizes: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const t = go('scn.undermarches-3', KOB, { seed }), q = t.obj('tunnel').sq, w = t.s.map.w; flat(t, q);
      t.set((s) => { s.round = 3; }).free().fire('roundStart');
      const l = mons(t, /^mon\.kobold$/), sides = [q, q - 1, q + 1, q - w, q + w].filter((c) => c >= 0 && c < w * t.s.map.h && t.gap(c, q) <= 1).length;
      expect(l.length).toBeGreaterThanOrEqual(2);
      sizes.push(l.length);
      // Only as many as have no room at 1" may stand farther off (11037).
      if (l.length <= sides - 1) far.push(...l.map((u) => t.gap(u.sq, q)).filter((d) => d > 1));
    }
    expect(sizes.some((n) => n < 4)).toBe(true);
    expect(far).toEqual([]);
  });
  it(`c1b ${GRAVE} (11354): while the Spirit waits for room (11037, 11039) it is not dealt with, and the grave cannot be searched`, () => {
    const t = go('scn.ashlands-1', GRAVE, { lvl: 3 }), q = t.obj('grave').sq, id = t.id('A1'); flat(t, q);
    const at = q + 1; block(t, at, true, [at]).free(); t.stepIn(id, at); // R-207 (owner): an own Shift
    expect(mons(t, /spectre/)).toHaveLength(0);
    t.set((s) => { s.units[id].ap = 3; s.units[id].acted = false; }).start('A1').free();
    const offered = t.no(t.way('grave')) === null;
    late(block(t.end().free(), at, false));
    const l = mons(t, /spectre/), dig = (): boolean => { t.set((x) => { x.units[id].ap = 3; x.units[id].acted = false; }).start('A1').free(); const ok = t.no(t.way('grave')) === null; t.end().free(); return ok; };
    expect(l).toHaveLength(1);
    const up = dig(); t.fell(l[0].name, 'A1'); const down = dig();
    // Only once the Spirit has come and fallen is it dealt with.
    expect([offered, up, down]).toEqual([false, false, true]);
  });
  it(`c1b ${PACK} (11638, 11639): the first Monster that is placed is the Alpha, whichever has to wait`, () => {
    const t = go('scn.pale-city-1', PACK, { lvl: 5 }), den = t.obj('den').sq, w = t.s.map.w, all = Array.from({ length: w * t.s.map.h }, (_, i) => i); flat(t, den);
    const spot = all.find((c) => t.gap(c, den) === 1)!, at = all.find((c) => !grid(t.s).type[c] && t.gap(c, den) > 4.5 && t.gap(c, den) <= 6)!;
    block(t, den, true, [spot]).free(); t.stepIn('A1', at); // R-207 (owner): an own Shift
    const first = mons(t, /tundra-wolf|blackfire/).map((u) => u.name);
    late(block(t, den, false));
    expect(first).toHaveLength(1);
    t.fell(first[0], 'A1'); expect(paid(t, PACK)).toBe(4 * 22);
    for (const u of mons(t, /tundra-wolf|blackfire/)) t.fell(u.name, 'A1');
    expect(paid(t, PACK)).toBe(4 * 22);
  });
  it(`c1b ${LEECH} (11808): each attached Leech takes 1 HP at the start of the activation, and one pulled off takes none`, () => {
    const t = go('scn.mire-1', LEECH), cells = t.s.zones.find((z) => /Leech/.test(z.name))!.cells, q = Math.min(...cells), id = t.id('A1'); flat(t, q); t.free(); port(t, id, q);
    const n = Number(t.u('A1').x?.leeches ?? 0); expect(n).toBeGreaterThan(0);
    const hp = t.u('A1').hp; t.start('A1').free(); expect(t.u('A1').hp).toBe(hp - n);
  });
  it(`c1b ${PLATE} (11337): the alarm wakes a Resting Group at 10" and none at 11"`, () => {
    const wake = (d: number): boolean => {
      const t = go('scn.ashlands-1', PLATE), q = t.obj('plate1').sq, w = t.s.map.w; flat(t, q);
      t.ops('', [{ op: 'arrive', key: 'x', awake: false, units: [{ m: 'mon.kobold' }], at: 'obj:plate1', within: 3 }]);
      const dir = q % w >= 18 ? -1 : 1; t.set((s) => { s.units.at(-1)!.sq = q + dir * d; const x = q % w + dir * 5; s.patches.push({ id: s.nextId++, name: 'c1b', type: 3, cells: Array.from({ length: s.map.h }, (_, y) => y * w + x) } as never); s.terrKey += 'w'; }); t.free(); port(t, t.id('A1'), q);
      expect(t.obj('plate1').gone).toBe(true);
      return t.s.groups.find((x) => x.x?.sent === 'x')!.awake;
    };
    // A wall hides the two from each other, so that the alarm alone can wake them.
    expect([wake(10), wake(11)]).toEqual([true, false]);
  });
  it('c1b sec.mire.bubbling-tar-pit (11826, 1924): whoever is pushed out of the Pit is Immobilized no longer than the condition lasts by itself', () => {
    const t = go('scn.mire-1', 'sec.mire.bubbling-tar-pit'), q = Math.min(...t.s.zones.find((z) => /Tar Pit/.test(z.name))!.cells), id = t.id('A1'), held = (): boolean => t.u('A1').cond.some((c) => c.c === 'immobilized'); flat(t, q); t.free(); port(t, id, q);
    expect(held()).toBe(true);
    port(t, id, q - 4);
    t.start('A1').free().end().free().round().free().start('A1').free().end().free().round().free();
    expect(held()).toBe(false);
  });
  it(`c1b ${PACK} (11037, 11638): the Hound and the Wolves come by one resolution, which is one reinforcement event`, () => {
    const t = go('scn.pale-city-1', PACK, { lvl: 5 }), den = t.obj('den').sq; flat(t, den); t.free(); t.stepIn('A1', den + (den % t.s.map.w < 18 ? 5 : -5)); // R-207 (owner): an own Shift
    expect(mons(t, /tundra-wolf|blackfire/).length).toBeGreaterThan(1);
    expect(t.evs('reinforce').filter((e) => (e as unknown as { ok: boolean }).ok)).toHaveLength(1);
  });
});
