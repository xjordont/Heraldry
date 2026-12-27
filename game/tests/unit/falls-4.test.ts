// Falls once more: a flier who is stopped beside a chasm, a Push from above where the chasm is as near as the ground, and a change of Size on ground that has partly given way.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { emptyOcc, fallPlaces, gridOf } from '../../src/engine/geom.ts';
import { moved } from '../../src/engine/query.ts';
import { TAG, type MapData, type RuleSpec, type SizeCode } from '../../src/engine/types.ts';

const ID = 'fx.falls-4.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const hero = (x: Record<string, unknown> = {}): Record<string, unknown> => ({ plain: [0, 0, 0, 0], ap: 0, hp: 40, ...x });
const W = 24, H = 24, at = (x: number, y: number): number => y * W + x;
/** Heights by square, and 'o' for a pit whose floor is 4" down, or for the Chasm, which takes whoever falls into it. */
const ground = (t: Table, rows: string[], chasm = false): MapData => { const m = { ...t.s.map, elev: t.s.map.elev.slice(), tags: t.s.map.tags.slice(), type: t.s.map.type.slice(), feat: t.s.map.feat.slice(), features: [...t.s.map.features, ...(chasm ? [{ name: 'Chasm', sem: ['chasm'], fall: 'fx.scn-undermarches-1.chasm#act.fall.do' } as unknown as MapData['features'][number]] : [])], id: `${ID}${n++}` }; rows.forEach((r, y) => [...r].forEach((c, x) => { const q = at(x, y); m.elev[q] = c === 'o' ? -4 : c === '.' ? 0 : Number(c); if (c === 'o') { m.tags[q] |= TAG.pit; m.type[q] = 2; if (chasm) m.feat[q] = m.features.length - 1; } })); return m; };
const board = (): Table => table({ rows: Array.from({ length: H }, () => '.'.repeat(W)), who: { A: hero(), B: hero({ side: 1 }) } } as never);
const where = (t: Table): number[] => { const u = t.u('A'); return [u.sq % W, (u.sq / W) | 0, u.z]; };
const prone = (t: Table): boolean => t.u('A').cond.some((c) => c.c === 'prone');
const xy = (l: number[]): string[] => l.map((q) => `${q % W},${(q / W) | 0}`);
beforeAll(async () => { await ready(); });

describe('a pit beside the place where somebody comes down (1321, 1417, R-336)', () => {
  // The rim is row 3, and everything south of it is pit. B, or a crowd, fills the ground near the rim, so that the pit is strictly nearer.
  const rows = Array.from({ length: H }, (_, y) => (y < 4 ? '.' : 'o').repeat(W));
  const crowd = (chasm: boolean): { m: MapData; o: ReturnType<typeof emptyOcc>; full: number[] } => { const m = ground(board(), rows, chasm), o = emptyOcc(W, H), full: number[] = []; for (let y = 2; y < 4; y++) for (let x = 0; x < W; x++) { o.who[at(x, y)] = 9; full.push(at(x, y)); } return { m, o, full }; };
  it('if it is a chasm, takes nobody who is stopped above ground, at the height of the ground or above it, while any ground is free', () => {
    const { m, o } = crowd(true), g = gridOf(m);
    for (const z of [0, 2]) {
      expect(xy(fallPlaces(g, o, at(5, 3), 1, z, 0).places)).toEqual(['5,1']);
      expect(xy(fallPlaces(g, o, at(5, 3), 2, z, 0).places)).toEqual(['5,0']);
    }
    // Without any free ground there is only the pit, and whoever is wholly above it goes down into it.
    o.who.fill(9, 0, 4 * W); expect(xy(fallPlaces(g, o, at(5, 3), 1, 2, 0).places)).toEqual(['5,4']);
    expect(fallPlaces(g, emptyOcc(W, H), at(5, 5), 2, 2, 0)).toEqual({ places: [at(5, 5)], z: -4, dist: 6, loss: 5 });
  });
  it('with a floor to stand on is a point below like any other for whoever is higher up, and for whoever is level with the ground', () => {
    const { m, o } = crowd(false), g = gridOf(m), to = (z: number): string[] => xy(fallPlaces(g, o, at(5, 3), 1, z, 0).places);
    // R-336 (owner): the nearest legal point no higher than the origin, and nothing else, so the floor of the pit counts at either height.
    expect([to(0), to(2)]).toEqual([['5,4'], ['5,4']]);
  });
  it('in a real fall as well, with the loss of HP from the height where the flight ended', () => {
    for (const z of [0, 2]) {
      const t = board(); t.set((s) => { s.map = ground(t, rows, true); s.terrKey = s.map.id; const a = s.units[t.id('A')], b = s.units[t.id('B')]; a.at = b.at = 'in'; b.sq = at(4, 1); b.sz = 3 as SizeCode; b.z = 0; a.sq = at(5, 3); a.z = z; a.sz = 2 as SizeCode; moved(s); }); t.ev = [];
      t.run((g) => g.push('fall', { u: t.id('A'), sq: at(5, 3), z, by: -1, air: 1 }));
      expect([where(t)[2], where(t)[1] < 3, prone(t), t.u('A').hp]).toEqual([0, true, true, z ? 39 : 40]);
    }
  });
  it('is offered to whoever is carried over an edge when ground is equally near (R-336, owner)', () => {
    const m = ground(board(), Array.from({ length: H }, (_, y) => (y < 3 ? '2' : y < 4 ? '.' : 'o').repeat(W))), g = gridOf(m), o = emptyOcc(W, H);
    o.who[at(5, 3)] = 9; expect(xy(fallPlaces(g, o, at(5, 3), 1, 2, 0).places)).toEqual(['5,2', '4,3', '6,3', '5,4']);
    o.who[at(4, 3)] = o.who[at(6, 3)] = 9; expect(xy(fallPlaces(g, o, at(5, 3), 1, 2, 0).places)).toEqual(['5,2', '5,4']);
  });
});

describe('a change of Size on ground that has partly given way (633, 1413, R-339)', () => {
  /** A has Size 2 at 5,3, at height 4, and only the squares in `high` are still up. */
  const half = (high: [number, number][], extra: string[] = []): Table => {
    const t = table({ rows: Array.from({ length: H }, () => '.'.repeat(W)), who: { A: hero({ rules: extra }), B: hero({ side: 1 }) } } as never);
    t.set((s) => { const m = ground(t, []); for (const [x, y] of high) m.elev[at(x, y)] = 4; s.map = m; s.terrKey = m.id; const a = s.units[t.id('A')], b = s.units[t.id('B')]; a.at = b.at = 'in'; b.sq = at(11, 7); a.sq = at(5, 3); a.sz = 2 as SizeCode; a.sz0 = 1 as SizeCode; a.z = 4; moved(s); }); t.ev = []; t.stop = true;
    t.run((g) => g.push('resize', { u: t.id('A') })); return t;
  };
  it('whoever then stands where the ground is gone falls from the height where they were, and whoever stays on the rest of it does not', () => {
    const l = half([[5, 3]]).s.ask!.options; expect(l.map((o) => [o.sq, /, (\d+)" down/.exec(o.label)?.[1]])).toEqual([[at(5, 3), undefined], [at(6, 3), '4'], [at(5, 4), '4'], [at(6, 4), '4']]);
    for (const o of l) {
      const t = half([[5, 3]]); t.stop = false; t.answer(o.id); const up = o.sq === at(5, 3);
      expect([t.u('A').sq, t.u('A').z, t.u('A').hp, prone(t), t.evs('fall').map((e) => [e.from, e.to, e.n])]).toEqual([o.sq, up ? 4 : 0, up ? 40 : 37, !up, up ? [] : [[4, 0, 3]]]);
    }
  });
  it('whoever hovers stays in the air, and whoever stood on whole ground goes on standing', () => {
    const t = half([[5, 3]], [rule('Hover', { mods: [{ q: 'custom', if: "e('k') == 'hover'" }] } as RuleSpec)]); t.stop = false; t.answer(String(at(6, 4))); expect([where(t), t.u('A').hp, t.evs('fall').length]).toEqual([[6, 4, 4], 40, 0]);
    const v = half([[5, 3], [6, 3], [5, 4], [6, 4]]); v.stop = false; v.answer(v.s.ask!.options[3].id); expect([v.u('A').z, v.u('A').hp, v.evs('fall').length]).toEqual([4, 40, 0]);
  });
});
