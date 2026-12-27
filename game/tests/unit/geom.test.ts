// The printed numbers and examples of 2.6 to 2.9, 4.4.6, 4.4.10, and 5.1. Each test names its lines in the manuscript.
import { describe, expect, it } from 'vitest';
import * as X from '../../src/engine/geom.ts';
import { OCC } from '../../src/engine/geom.ts';
import type { Forced, Grid, Occ } from '../../src/engine/geom.ts';
import { TAG } from '../../src/engine/types.ts';
import type { Feature, MapData, SizeCode, Sq, State, TerrainPatch, Unit, Zone } from '../../src/engine/types.ts';

/** What each letter puts on its square: type, tags, height, the type of the body beneath a raised surface, and `Feature.h` where the generator states it. */
const KEY: Record<string, [number, number, number, number, number?]> = {
  '.': [0, 0, 0, 0], c: [1, 0, 0, 0], i: [2, 0, 0, 0], '#': [3, 0, 0, 0], o: [2, TAG.pit, -4, 0], d: [0, TAG.difficult, 0, 0], n: [0, TAG.difficult | TAG.natural, 0, 0],
  '~': [0, TAG.shallow | TAG.natural, 0, 0], '=': [0, TAG.deep | TAG.natural, 0, 0], '/': [0, TAG.stair, 1, 0], 1: [0, 0, 1, 0], 2: [0, 0, 2, 0], 3: [0, 0, 3, 0],
  P: [0, TAG.climbable, 2, 2], R: [0, 0, 3, 3], w: [2, TAG.climbable, 1, 0, 1], W: [3, TAG.climbable, 2, 0, 2],
};
const mapOf = (rows: string[]): MapData => {
  const w = rows[0].length; const h = rows.length; const n = w * h;
  const m = { id: 't', w, h, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [] as Feature[], marks: {}, zones: {}, dark: false, climate: 'greenmark' } as unknown as MapData;
  rows.join('').split('').forEach((ch, i) => {
    const [type, tags, elev, body, tall] = KEY[/[A-Oa-b]/.test(ch) && !KEY[ch] ? '.' : ch] ?? KEY['.'];
    m.type[i] = type; m.tags[i] = tags; m.elev[i] = elev;
    if (type || body) { m.feat[i] = m.features.length; m.features.push({ id: `f${i}`, name: ch, type: body || type, tags: [], cells: [i], ...(tall ? { h: tall } : {}) } as unknown as Feature); }
  });
  return m;
};
/** A board drawn with letters. Capital letters that KEY does not know are open squares, to be found with `at`. */
const board = (...rows: string[]): { g: Grid; at: (ch: string) => Sq; xy: (x: number, y: number) => Sq } => {
  const g = X.gridOf(mapOf(rows)); const all = rows.join('');
  return { g, at: (ch) => { const i = all.indexOf(ch); if (i < 0) throw new Error(`No ${ch}`); return i; }, xy: (x, y) => y * g.w + x };
};
const open = (n = 24): ReturnType<typeof board> => board(...Array.from({ length: n }, () => '.'.repeat(n)));
/** Everyone at a square, by uid from 0: [square, Size, bits]. They stand on the ground. */
const people = (g: Grid, ...us: [Sq, SizeCode, number?][]): Occ => { const o = X.emptyOcc(g.w, g.h, us.length); us.forEach(([sq, sz, bits], i) => { o.info[i] = sz | (bits ?? 0) | (i << 8); X.occPut(g.w, o, i, sq); }); return o; };
/** The squares of an area as rows of # and . around what it covers. */
const draw = (g: Grid, cells: Sq[]): string[] => {
  const xs = cells.map((c) => c % g.w); const ys = cells.map((c) => (c / g.w) | 0); const x0 = Math.min(...xs); const y0 = Math.min(...ys);
  return Array.from({ length: Math.max(...ys) - y0 + 1 }, (_, j) => Array.from({ length: Math.max(...xs) - x0 + 1 }, (_, i) => (cells.includes((y0 + j) * g.w + x0 + i) ? '#' : '.')).join(''));
};

describe('distance (604 to 610)', () => {
  const { g, xy } = open(); const { w } = g;
  it('counts 1" for each orthogonal square and 1.5" for each diagonal, without the source square (604)', () => {
    expect(X.distSq(w, xy(5, 5), xy(5, 5))).toBe(0);
    expect(X.distSq(w, xy(5, 5), xy(6, 5))).toBe(2);
    expect(X.distSq(w, xy(5, 5), xy(6, 6))).toBe(3);
    expect(X.distSq(w, xy(5, 5), xy(11, 5))).toBe(12);
    // Four diagonals and two orthogonals: 8".
    expect(X.distSq(w, xy(2, 2), xy(8, 6))).toBe(16);
  });
  it('uses the closest occupied squares (608), and gives the footprints of 620 to 627', () => {
    expect([0, 1, 2, 3].map((sz) => X.cellsOf(w, xy(5, 5), sz as SizeCode).length)).toEqual([1, 1, 4, 9]);
    expect(X.cellsOf(w, xy(5, 5), 2)).toEqual([xy(5, 5), xy(6, 5), xy(5, 6), xy(6, 6)]);
    // Large at (2, 2) covers up to (3, 3), so (6, 3) is 3" away, and (6, 6) three diagonals.
    expect(X.distHalf(w, xy(2, 2), 2, xy(6, 3), 1)).toBe(6);
    expect(X.distHalf(w, xy(2, 2), 2, xy(6, 6), 3)).toBe(9);
    expect(X.distHalf(w, xy(2, 2), 3, xy(3, 3), 1)).toBe(0);
  });
  it('gives centres in doubled coordinates', () => { expect([X.cx2(w, xy(4, 7), 1), X.cy2(w, xy(4, 7), 1)]).toEqual([9, 15]); expect([X.cx2(w, xy(4, 7), 2), X.cy2(w, xy(4, 7), 3)]).toEqual([10, 17]); });
});

describe('melee distance and adjacency (955 to 961, 1477 to 1483)', () => {
  const { g, xy } = open(); const { w } = g; const me = xy(10, 10);
  it('counts bands of squares, diagonals included', () => {
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) expect(X.bandsFlat(w, me, 1, xy(10 + x, 10 + y), 1)).toBe(Math.max(Math.abs(x), Math.abs(y)));
    // The corner two squares away is 3" for range and still within Reach.
    expect(X.distSq(w, me, xy(12, 12))).toBe(6);
    expect(X.inMelee(g, me, 1, 0, xy(12, 12), 1, 0, 2)).toBe(true);
    expect(X.inMelee(g, me, 1, 0, xy(12, 12), 1, 0, 1)).toBe(false);
    expect(X.inMelee(g, me, 1, 0, xy(13, 10), 1, 0, 2)).toBe(false);
  });
  it('needs a vertical separation within the melee distance as well', () => {
    expect(X.adjacent(g, me, 1, 0, xy(11, 11), 1, 1)).toBe(true);
    expect(X.adjacent(g, me, 1, 0, xy(11, 11), 1, 2)).toBe(false);
    expect(X.inMelee(g, me, 1, 0, xy(11, 11), 1, 2, 2)).toBe(true);
    expect(X.inMelee(g, me, 1, 0, xy(11, 11), 1, 3, 2)).toBe(false);
    // Squares with the same map coordinate have no horizontal separation (961).
    expect(X.bands(w, me, 1, 0, me, 1, 2)).toBe(2);
  });
  it('is stopped by a wall but not by Impassable Terrain (935)', () => {
    const b = board('A#B', 'CiD');
    expect(X.inMelee(b.g, b.at('A'), 1, 0, b.at('B'), 1, 0, 2)).toBe(false);
    expect(X.inMelee(b.g, b.at('C'), 1, 0, b.at('D'), 1, 0, 2)).toBe(true);
    const c = board('A#', '#B');
    expect(X.adjacent(c.g, 0, 1, 0, 3, 1, 0)).toBe(false);
    const d = board('A#', 'iB');
    expect(X.adjacent(d.g, 0, 1, 0, 3, 1, 0)).toBe(true);
  });
  it('lets a Large combatant use any of its squares', () => {
    expect(X.adjacent(g, xy(4, 4), 2, 0, xy(6, 6), 1, 0)).toBe(true);
    expect(X.adjacent(g, xy(4, 4), 2, 0, xy(7, 5), 1, 0)).toBe(false);
  });
});

describe('Line of Sight (690 to 700)', () => {
  const ok = (rows: string[], a = 'A', b = 'B'): string => { const q = board(...rows); const r = X.los(q.g, q.at(a), 1, 0, q.at(b), 1, 0); return `${r.ok ? (r.cover ? 'cover' : 'clear') : 'blocked'} ${r.by}`.trim(); };
  it('is blocked by Blocking Terrain, and by a corner that 2 Blocking squares share', () => {
    expect(ok(['A.#.B'])).toBe('blocked blocking');
    expect(ok(['A#', '#B'])).toBe('blocked blocking');
    expect(ok(['A.#', '...', '#.B'])).toBe('clear');
    expect(ok(['A..', '.#.', '..B'])).toBe('blocked blocking');
    // One Blocking square at the corner is only touched: LOS, with Cover (802).
    expect(ok(['A#', '.B'])).toBe('cover terrain');
    expect(ok(['A#', 'iB'])).toBe('cover terrain');
  });
  it('sees into and out of Cover Terrain, but not across a square that neither end occupies (694 to 698)', () => {
    expect(ok(['A.c.B'])).toBe('blocked depth');
    const deep = board('A.cc'); const into = X.los(deep.g, 0, 1, 0, 2, 1, 0); expect([into.ok, into.cover, into.by]).toEqual([true, true, 'space']);
    expect(X.los(deep.g, 0, 1, 0, 3, 1, 0).ok).toBe(false);
    const out = X.los(deep.g, 2, 1, 0, 0, 1, 0); expect([out.ok, out.cover]).toEqual([true, false]);
    // A line that only touches the corner of a Cover Terrain square has LOS, with Cover: the Ranger of 18391.
    expect(ok(['Ac', '.B'])).toBe('cover terrain');
  });
  it('is not blocked by Impassable Terrain, which gives Cover: the low ruined wall of 18371', () => { expect(ok(['A..i..B'])).toBe('cover terrain'); });
  it('is not stopped by pits, which give no Cover (878)', () => { expect(ok(['A.o.B'])).toBe('clear'); });
  it('is the same both ways (680), while Cover may differ', () => {
    const b = board('A.B', 'c..'); const o = null;
    expect(X.los(b.g, 0, 1, 0, 3, 1, 0, o).cover).toBe(false);
    const c = board('A...c'); expect(X.los(c.g, 0, 1, 0, 4, 1, 0).cover).toBe(true); expect(X.los(c.g, 4, 1, 0, 0, 1, 0).cover).toBe(false);
  });
  it('ignores the squares of both combatants, and any pair of squares will do (678, 682)', () => {
    const b = board('LL#....', 'LL.....', '......B');
    // The upper right square of the Large combatant is walled off, and the lower one is not.
    expect(X.losSq(b.g, b.xy(1, 0), b.xy(6, 0))).toBe(false);
    expect(X.los(b.g, 0, 2, 0, b.xy(6, 0), 1, 0).ok).toBe(true);
    const c = board('cc..B', 'cc...');
    expect(X.los(c.g, 0, 2, 0, 4, 1, 0).ok).toBe(true);
    expect(X.los(c.g, 0, 2, 0, 4, 1, 0).cover).toBe(false);
  });
  it('is blocked by a solid floor or roof between the ends, but not by the part beneath the feet (684, 690)', () => {
    // A building three squares deep with a flat roof 3" up.
    const b = board('A.RRR.B');
    const edge = b.xy(2, 0); const mid = b.xy(3, 0);
    expect(X.los(b.g, 0, 1, 0, edge, 1, 3).ok).toBe(true);
    expect(X.los(b.g, 0, 1, 0, mid, 1, 3).ok).toBe(false);
    expect(X.los(b.g, 0, 1, 0, 6, 1, 0).ok).toBe(false);
    expect(X.los(b.g, edge, 1, 3, b.xy(4, 0), 1, 3)).toBe(X.LOS['']);
    // Raised ground has no body, and height alone changes nothing (955).
    const c = board('A.222.B'); expect(X.los(c.g, 0, 1, 0, 6, 1, 0)).toBe(X.LOS['']); expect(X.los(c.g, 0, 1, 0, 3, 1, 2)).toBe(X.LOS['']);
    // A platform on supports is an Impassable feature: LOS under it, with Cover.
    const d = board('A.PPP.B'); expect(X.los(d.g, 0, 1, 0, 6, 1, 0).by).toBe('terrain');
  });
  it('is blocked by fog that a rule describes so, but areas and movement are not (6566)', () => {
    const m = mapOf(['A...B']); const s = { map: m, terrKey: 'fog', patches: [], zones: [{ id: 1, name: 'Fog', own: -1, cells: [2], v: { noLos: 1 } }] as unknown as Zone[] };
    const g = X.grid(s);
    expect(X.los(g, 0, 1, 0, 4, 1, 0).by).toBe('veil'); expect(X.areaReaches(g, 0, 4)).toBe(true); expect(X.los(g, 0, 1, 0, 4, 1, 0, null, -1, -1, X.EYES.noVeil).ok).toBe(true);
  });
});

describe('Cover (795 to 818)', () => {
  it('comes from a combatant in the way, and goes when the Ranger Shifts clear (803, 810)', () => {
    const { g, xy } = open(12); const ranger = xy(2, 5); const fighter = xy(5, 5); const skeleton = xy(9, 5);
    const o = people(g, [ranger, 1], [fighter, 1], [skeleton, 1]);
    const r = X.los(g, ranger, 1, 0, skeleton, 1, 0, o);
    expect([r.ok, r.cover, r.by]).toEqual([true, true, 'unit']);
    X.occLift(g.w, o, 0); X.occPut(g.w, o, 0, xy(2, 4));
    const after = X.los(g, xy(2, 4), 1, 0, skeleton, 1, 0, o);
    // From (2, 4) the line passes (5, 4) and (6, 5), and misses the Fighter's square.
    expect(X.lineCells(g.w, g.h, xy(2, 4), skeleton)).not.toContain(fighter);
    expect(after.cover).toBe(false);
  });
  it('does not come from someone Prone, Knocked Out, or smaller than the target (803)', () => {
    const { g, xy } = open(12); const see = (sz: SizeCode, bits: number, target: SizeCode): boolean => X.los(g, xy(1, 5), 1, 0, xy(8, 5), target, 0, people(g, [xy(1, 5), 1], [xy(4, 5), sz, bits], [xy(8, 5), target])).cover;
    expect(see(1, 0, 1)).toBe(true); expect(see(1, OCC.low, 1)).toBe(false); expect(see(0, 0, 1)).toBe(false); expect(see(2, 0, 1)).toBe(true); expect(see(1, 0, 2)).toBe(false); expect(see(2, 0, 2)).toBe(true);
  });
  it('comes from standing in Cover Terrain against enemies that are not adjacent (801)', () => {
    const b = board('A.c', '...'); expect(X.los(b.g, 0, 1, 0, 2, 1, 0).cover).toBe(true); expect(X.los(b.g, 1, 1, 0, 2, 1, 0).cover).toBe(false);
    // Two levels apart is not adjacent, so the Cover holds (961).
    expect(X.los(b.g, 1, 1, 2, 2, 1, 0).cover).toBe(true);
  });
  it('uses the square selected for a Large target (806), and the pair with the least Cover, then the shortest (608)', () => {
    const b = board('A....cc', '.....cc', '.......'); const g = b.g;
    // The target stands half in Cover Terrain: rows 1 and 2. The pair to an open square gives none.
    const a = X.aim(g, b.xy(0, 2), 1, 0, b.xy(5, 1), 2, 0, 24);
    expect([a.ok, a.cover, a.to, a.dist]).toEqual([true, false, b.xy(5, 2), 10]);
    const short = X.aim(g, b.xy(0, 2), 1, 0, b.xy(5, 1), 2, 0, 8); expect([short.ok, short.why]).toEqual([false, 'Out of range.']);
    // Fully in Cover Terrain: Cover, by the closest pair.
    const full = X.aim(g, b.xy(0, 0), 1, 0, b.xy(5, 0), 2, 0, 24); expect([full.cover, full.dist]).toEqual([true, 10]);
  });
  it('from a combatant alone is told apart, because it never serves for Hidden (814)', () => {
    const b = board('A.C.B'); const o = people(b.g, [0, 1], [2, 1], [4, 1]);
    expect(X.los(b.g, 0, 1, 0, 4, 1, 0, o).by).toBe('unit'); expect(X.los(b.g, 0, 1, 0, 4, 1, 0).cover).toBe(false);
  });
  it('fits the Hidden example: an Assassin at the edge of a thicket, 9" from a Ghoul (1918)', () => {
    const b = board('ccc.........G'); const ghoul = b.at('G'); const assassin = 2;
    // Nine squares and one more: place the Ghoul at 9".
    const at9 = assassin + 9; expect(X.distSq(b.g.w, assassin, at9)).toBe(18); expect(ghoul).toBe(12);
    const r = X.los(b.g, at9, 1, 0, assassin, 1, 0); expect([r.ok, r.cover, r.by]).toEqual([true, true, 'space']);
    // Deeper in, the thicket blocks the line.
    expect(X.los(b.g, at9, 1, 0, 1, 1, 0).ok).toBe(false);
    // At 1" the Ghoul has LOS and is within the Hide distance of 2".
    expect(X.los(b.g, 3, 1, 0, assassin, 1, 0).ok).toBe(true); expect(X.distSq(b.g.w, 3, assassin)).toBeLessThanOrEqual(4);
  });
  it('can be ignored by source, or seen through without being ignored (812)', () => {
    const b = board('A.c.B'); const q = (eyes: number): string => { const r = X.los(b.g, 0, 1, 0, 4, 1, 0, null, -1, -1, eyes); return r.ok ? (r.cover ? 'cover' : 'clear') : 'blocked'; };
    expect([q(0), q(X.EYES.through), q(X.EYES.through | X.EYES.noArea)]).toEqual(['blocked', 'cover', 'clear']);
  });
  it('comes from an area that provides Cover, without changing LOS (797)', () => {
    const m = mapOf(['A.....B']); const g = X.grid({ map: m, terrKey: 'z', patches: [], zones: [{ id: 1, name: 'Smoke', own: -1, cells: [3, 4], cover: true }] as unknown as Zone[] });
    expect(X.los(g, 0, 1, 0, 4, 1, 0).by).toBe('space'); expect(X.los(g, 0, 1, 0, 6, 1, 0)).toBe(X.LOS['']);
  });
});

describe('areas (704 to 745)', () => {
  const { g, xy } = open(); const o = xy(10, 10);
  it('cone: every centre in the triangle, ties outward', () => {
    expect(draw(g, X.areaCells(g, { cone: 3 }, { at: o, dir: xy(10, 0) }).filter((c) => c !== o))).toEqual(['###', '###', '.#.']);
    expect(draw(g, X.areaCells(g, { cone: 6 }, { at: o, dir: xy(10, 0) }).filter((c) => c !== o))).toEqual(['#######', '.#####.', '.#####.', '..###..', '..###..', '...#...']);
    // A diagonal cone reaches 6" along its centreline: 4 diagonal steps are 5.66", and 5 are too many.
    const d = X.areaCells(g, { cone: 6 }, { at: o, dir: xy(20, 20) }); expect(d).toContain(xy(14, 14)); expect(d).not.toContain(xy(15, 15));
  });
  it('cone and line leave out the combatant they start from (718)', () => {
    expect(X.areaCells(g, { cone: 3 }, { at: o, dir: xy(10, 0), self: { sq: o, sz: 1 } })).not.toContain(o);
    const big = X.areaCells(g, { cone: 4 }, { at: o, dir: xy(20, 10), self: { sq: xy(10, 9), sz: 2 } }); for (const c of X.cellsOf(g.w, xy(10, 9), 2)) expect(big).not.toContain(c);
  });
  it('line: 1" wide by default, and includes the origin when nobody is its source (715, 734)', () => {
    expect(draw(g, X.areaCells(g, { line: [6, 1] }, { at: o, dir: xy(20, 10) }))).toEqual(['#######']);
    expect(draw(g, X.areaCells(g, { line: [6, 1] }, { at: o, dir: xy(20, 10), self: { sq: o, sz: 1 } }))).toEqual(['######']);
    // Two inches wide: the centres on both edges are ties, and ties go outward.
    expect(draw(g, X.areaCells(g, { line: [3, 2] }, { at: o, dir: xy(20, 10), self: { sq: o, sz: 1 } }))).toEqual(['###', '###', '###'].map((s, i) => (i === 1 ? '.###' : '####')));
    expect(draw(g, X.areaCells(g, { line: [6, 1] }, { at: o, dir: xy(20, 20) }))).toEqual(['#....', '.#...', '..#..', '...#.', '....#']);
  });
  it('Aura and burst: straight-line distance between centres, from every source square (716, 735)', () => {
    expect(draw(g, X.areaCells(g, { burst: 1 }, { at: o }))).toEqual(['.#.', '###', '.#.']);
    expect(draw(g, X.areaCells(g, { burst: 2 }, { at: o }))).toEqual(['..#..', '.###.', '#####', '.###.', '..#..']);
    expect(X.areaCells(g, { burst: 3 }, { at: o })).toHaveLength(29);
    // A diagonal of 1.5" counts as 1.41" here, so 3" reaches (2, 2), which is 3" for range too, and not (3, 1).
    expect(X.areaCells(g, { burst: 3 }, { at: o })).toContain(xy(12, 12)); expect(X.areaCells(g, { burst: 3 }, { at: o })).not.toContain(xy(13, 11));
    expect(draw(g, X.areaCells(g, { aura: 1 }, { at: o, self: { sq: o, sz: 2 } }))).toEqual(['.##.', '####', '####', '.##.']);
  });
  it('squares and rectangles: exactly the listed squares, with the origin one of the central ones (736)', () => {
    expect(draw(g, X.areaCells(g, { rect: [3, 3] }, { at: o }))).toEqual(['###', '###', '###']);
    const four = X.areaWays(g, { rect: [4, 4] }, o); expect(four).toHaveLength(4);
    for (const w of four) { expect(w.cells).toHaveLength(16); expect(w.cells).toContain(o); }
    expect(X.areaWays(g, { rect: [3, 3] }, o)).toHaveLength(1); expect(X.areaWays(g, { rect: [4, 2] }, o)).toHaveLength(8);
    for (const n of [2, 3, 4, 5, 6, 8, 10]) expect(X.areaCells(g, { rect: [n, n] }, { at: xy(12, 12) })).toHaveLength(n * n);
    // The origin of a 4x4 square is one of its 4 central squares.
    const origins = new Set(four.map((w) => { const x = Math.min(...w.cells.map((c) => c % g.w)); const y = Math.min(...w.cells.map((c) => (c / g.w) | 0)); return `${10 - x},${10 - y}`; }));
    expect([...origins].sort()).toEqual(['1,1', '1,2', '2,1', '2,2']);
  });
  it('are stopped by Blocking Terrain and solid floors, and by nothing else (706, 739, 741)', () => {
    const b = board('.......', '...#...', '.O.#...', '...c...', '.......', '.......', '.......'); const cells = X.areaCells(b.g, { burst: 5 }, { at: b.at('O') });
    // The near face of a wall is reached, so that a door with HP can be hit. What lies behind it is not.
    expect(cells).not.toContain(b.xy(4, 2)); expect(cells).toContain(b.xy(3, 2)); expect(cells).toContain(b.xy(4, 4)); expect(cells).toContain(b.xy(3, 3));
    expect(X.areaCells(b.g, { burst: 5 }, { at: b.at('O'), through: true })).toContain(b.xy(4, 2));
    // Past Cover Terrain, LOS stops and the area does not.
    const c = board('O.c.B'); expect(X.losSq(c.g, 0, 4)).toBe(false); expect(X.areaCells(c.g, { burst: 4 }, { at: 0 })).toEqual([0, 1, 2, 3, 4]);
    // Up an open ledge it reaches, and through a building it does not.
    const d = board('O.22'); expect(X.areaCells(d.g, { burst: 3 }, { at: 0 })).toEqual([0, 1, 2, 3]);
    const e = board('O.RR.'); expect(X.areaCells(e.g, { burst: 4 }, { at: 0 })).toEqual([0, 1, 2]);
  });
  it('an Aura with several source squares needs one that is near enough and has a clear line itself (739; owner, D-24 and D-38)', () => {
    const b = board('LL#..', 'LL...', '.....'); const cells = X.areaCells(b.g, { aura: 3 }, { at: 0, self: { sq: 0, sz: 2 } });
    // (4, 0) is 3" from the upper right square, whose line is blocked. The lower right square has a clear line, but is too far away.
    expect(cells).not.toContain(b.xy(4, 0)); expect(cells).toContain(b.xy(4, 1)); expect(X.areaCells(b.g, { burst: 3 }, { at: b.xy(1, 0) })).not.toContain(b.xy(4, 0)); expect(cells).not.toContain(b.xy(3, 0));
  });
  it('affect each combatant once (743)', () => { const p = people(g, [xy(9, 9), 3], [xy(13, 10), 1]); expect(X.unitsIn(p, X.areaCells(g, { rect: [5, 5] }, { at: o }))).toEqual([0]); expect(X.unitsIn(p, X.areaCells(g, { rect: [10, 10] }, { at: o }))).toEqual([0, 1]); });
  it('have their origin within range and LOS (5281)', () => {
    const b = board('S...#..', '.......'); const at = X.areaOrigins(b.g, 0, 1, 0, 8);
    expect(at).toContain(b.xy(3, 0)); expect(at).not.toContain(b.xy(4, 0)); expect(at).not.toContain(b.xy(5, 0)); expect(X.areaOrigins(b.g, 0, 1, 0, null)).toContain(b.xy(6, 1)); expect(X.areaOrigins(b.g, 0, 1, 0, 10, true)).toContain(b.xy(5, 0));
  });
  it('offers one direction for each ray, and each result once', () => {
    expect(X.areaDirs(g, o, 1)).toHaveLength(8); expect(X.areaDirs(g, o, 2)).toHaveLength(16);
    const ways = X.areaWays(g, { cone: 3 }, o, { self: { sq: o, sz: 1 } }); expect(new Set(ways.map((w) => w.cells.join())).size).toBe(ways.length); expect(ways.length).toBeGreaterThanOrEqual(8);
  });
  it('takes a centreline through any square of the battlefield, however far beyond the area (714, 715)', () => {
    const at = xy(4, 10); const self = { sq: at, sz: 1 as SizeCode };
    // Relative to the origin: a line of 6" toward (9, 1) covers (4, 0) and (5, 1), and none toward a square within 6" covers both.
    const both = (cells: Sq[]): boolean => cells.includes(xy(8, 10)) && cells.includes(xy(9, 11));
    expect(both(X.areaCells(g, { line: [6, 1] }, { at, dir: xy(13, 11), self }))).toBe(true);
    expect(X.areaDirs(g, at, 6).some((dir) => both(X.areaCells(g, { line: [6, 1] }, { at, dir, self })))).toBe(false);
    expect(X.areaDirs(g, at)).toContain(xy(13, 11)); expect(X.areaWays(g, { line: [6, 1] }, at, { self }).some((q) => both(q.cells))).toBe(true);
  });
  it('lists the same areas as every direction tried in turn, beside walls, edges, and a Large source', () => {
    const b = board('.....#....', '..#.......', '......##..', '..........', '.#....i...', '....R.....', '..........', '...##.....', '..........', '#.........');
    for (const shape of [{ cone: 3 }, { cone: 6 }, { line: [6, 1] as [number, number] }, { line: [5, 2] as [number, number] }, { line: [12, 1] as [number, number] }]) for (const at of [0, b.xy(4, 4), b.xy(9, 5)]) for (const o2 of [{}, { through: true }, { self: { sq: at, sz: 1 as SizeCode }, z: 3 }]) {
      const want = new Set(X.areaDirs(b.g, at).map((dir) => X.areaCells(b.g, shape, { at, dir, ...o2 }).join()).filter((k) => k)); const got = X.areaWays(b.g, shape, at, o2);
      expect(new Set(got.map((q) => q.cells.join()))).toEqual(want); expect(got).toHaveLength(want.size); for (const q of got) expect(X.areaCells(b.g, shape, q.place)).toEqual(q.cells);
    }
  });
  it('walls run straight, and block a line that crosses them (ruling R-33)', () => {
    expect(X.runCells(24, 24, xy(3, 3), 2, 6)).toHaveLength(6); expect(X.runCells(24, 24, xy(20, 3), 2, 6)).toBeNull();
    const wall = X.runCells(24, 24, xy(5, 5), 3, 4)!;
    expect(X.lineCrosses(24, 24, xy(5, 6), xy(6, 5), wall)).toBe(true); expect(X.lineCrosses(24, 24, xy(5, 7), xy(7, 5), wall)).toBe(true); expect(X.lineCrosses(24, 24, xy(2, 5), xy(4, 6), wall)).toBe(false);
  });
});

describe('height (945 to 963, 1413 to 1423)', () => {
  it('is higher from 2" up (947)', () => { expect([X.higher(1, 0), X.higher(2, 0), X.higher(3, 2), X.higher(0, 2)]).toEqual([false, true, false, false]); });
  it('costs 1 HP for every full 1" beyond the first (1419)', () => { expect([0, 1, 2, 3, 5, 10].map(X.fallLoss)).toEqual([0, 0, 1, 2, 4, 9]); });
  it('stands on one surface, or on stairs (620, 1335)', () => {
    const b = board('..22', '../2', '....'); expect(X.level(b.g, 0, 2)).toBe(0); expect(X.level(b.g, 1, 2)).toBe(2);
    expect(X.stance(b.g, 1, 2)).toBe(2); expect(X.fits(b.g, 1, 2)).toBe(false);
    const c = board('./', './'); expect(X.stance(c.g, 0, 2)).toBe(1); expect(X.level(c.g, 0, 2)).toBe(1);
    const d = board('.i', '..'); expect(X.fits(d.g, 0, 2)).toBe(false); expect(X.fits(d.g, 0, 1)).toBe(true); expect(X.fits(d.g, 1, 2)).toBe(false);
  });
  it('a fall ends on the first surface below, or the nearest legal point below (1417)', () => {
    const b = board('33...', '33...'); const none = X.emptyOcc(5, 2, 2);
    expect(X.fallPlaces(b.g, none, 2, 1, 3)).toEqual({ places: [2], z: 0, dist: 3, loss: 2 });
    const o = people(b.g, [2, 1], [1, 1]);
    // Someone stands below: the nearest points are (3, 0) and (2, 1), both 1" away, and so is the ledge itself, which is no higher than the origin (R-336, owner).
    expect(X.fallPlaces(b.g, o, 2, 1, 3, 1).places).toEqual([1, 3, 7]);
    const pit = board('.oo.', '....'); expect(X.fallPlaces(pit.g, X.emptyOcc(4, 2), 1, 1, 0)).toEqual({ places: [1], z: -4, dist: 4, loss: 3 });
  });
});

describe('forced movement (1357 to 1385)', () => {
  const ease = X.NO_EASE; const body = (sq: Sq, sz: SizeCode = 1, z = 0, u = 0): Forced => ({ sq, sz, u, z, ease });
  it('pushes a Skeleton 3" toward a ledge that lies 2" away: it stops at the edge, and falls from there (1381)', () => {
    const b = board('S.T..', '.....').g; const m = mapOf(['S2222..', '.......']); const g = X.gridOf(m); void b;
    // Source at 0, target at (2, 0), edge point at (4, 0): 2" along the path.
    const o = people(g, [2, 1]); const r = X.forcedRun(g, o, body(2, 1, 2), 2, 6, { sq: 0, sz: 1 });
    expect([r.path, r.end, r.cost, r.stop, r.collision, r.over]).toEqual([[3, 4], 4, 4, 'drop', false, 5]);
    X.occLift(g.w, o, 0);
    expect(X.fallPlaces(g, o, r.over, 1, r.z, 0)).toEqual({ places: [5], z: 0, dist: 2, loss: 1 });
  });
  it('is not stopped by a chasm assigned Impassable Terrain (1377)', () => { const b = board('S.T.oo.'); const r = X.forcedRun(b.g, people(b.g, [2, 1]), body(2), 2, 8, { sq: 0, sz: 1 }); expect([r.end, r.stop, r.over]).toEqual([3, 'drop', 4]); });
  it('suffers a Collision against terrain or a combatant, and not at the edge of the battlefield or a marker (1373, 1375)', () => {
    const b = board('S.T.#.', 'S.T.i.', 'S.T.B.', 'S.T...', 'S.T.M.'); const { g, xy } = b; const o = people(g, [0, 1], [xy(4, 2), 1]); o.marks.push(xy(4, 4));
    const run = (y: number): X.ForcedRun => X.forcedRun(g, o, body(xy(2, y), 1, 0, 5), 2, 12, { sq: xy(0, y), sz: 1 });
    expect([0, 1, 2, 3, 4].map((y) => [run(y).stop, run(y).collision, run(y).path.length])).toEqual([['terrain', true, 1], ['terrain', true, 1], ['unit', true, 1], ['edge', false, 3], ['marker', false, 1]]);
    expect(run(2).hit).toBe(1);
  });
  it('counts terrain costs against the distance (1385)', () => { const b = board('STd.'); const f = (max: number): number => X.forcedRun(b.g, people(b.g, [1, 1]), body(1), 2, max, { sq: 0, sz: 1 }).end; expect([f(2), f(4), f(6)]).toEqual([1, 2, 3]); });
  it('needs every square to change the grid distance, and lists every direction that does, the most direct first (1369)', () => {
    const { g, xy } = open(15); const src = { sq: xy(7, 7), sz: 1 as SizeCode };
    const dirs = (sq: Sq, away: boolean): number[] => X.lineDirs(15, 15, { sq, sz: 1 }, src, away).map((d) => d.dir);
    // Due north of the source: north is direct. Diagonals also add distance, and so do east and west, because a diagonal counts as 1.5".
    expect(dirs(xy(7, 5), true)[0]).toBe(0); expect(dirs(xy(7, 5), true).sort()).toEqual([0, 1, 2, 6, 7]);
    expect(dirs(xy(7, 5), false)[0]).toBe(4); for (const d of dirs(xy(7, 5), false)) expect(X.distSq(15, X.stepSq(15, 15, xy(7, 5), 1, d), src.sq)).toBeLessThan(X.distSq(15, xy(7, 5), src.sq));
    expect(X.lineDirs(15, 15, { sq: xy(9, 5), sz: 1 }, src, true)[0]).toEqual({ dir: 1, direct: true });
    // The same centre: the controller chooses any direction.
    expect(dirs(src.sq, true)).toHaveLength(8); expect(X.lineDirs(15, 15, src, src, true).every((d) => d.direct)).toBe(true); expect(dirs(src.sq, false)).toHaveLength(0);
    for (const r of X.forcedRuns(g, people(g, [xy(8, 5), 1]), body(xy(8, 5)), src, 8, true)) { let at = xy(8, 5); for (const c of r.path) { expect(X.distSq(15, c, src.sq)).toBeGreaterThan(X.distSq(15, at, src.sq)); at = c; } }
  });
  it('pulls up to the source and no farther', () => { const b = board('S....T.'); const o = people(b.g, [0, 1], [5, 1]); const r = X.forcedRuns(b.g, o, body(5, 1, 0, 1), { sq: 0, sz: 1 }, 12, false)[0]; expect([r.dir, r.end, r.stop]).toEqual([6, 1, 'unit']); });
  it('ends a Pull at the point where the next square would no longer come closer (1369)', () => {
    const { g, xy } = open(15); const src = { sq: xy(7, 7), sz: 1 as SizeCode }; const r = X.forcedRun(g, people(g, [xy(9, 3), 1]), body(xy(9, 3)), 5, 40, src, false);
    // Southwest passes the source: (6, 6) is 1.5" from it, and (5, 7) would be 2".
    expect([r.path, r.stop, r.collision]).toEqual([[xy(8, 4), xy(7, 5), xy(6, 6)], 'done', false]);
    expect(X.forcedRun(g, people(g, [xy(9, 3), 1]), body(xy(9, 3)), 5, 40, src, true).path).toEqual([]);
  });
  it('a Push of 1" has no diagonal, and one of 2" does', () => { const { g, xy } = open(9); const r = (max: number): number => X.forcedRun(g, people(g, [xy(4, 4), 1]), body(xy(4, 4)), 1, max, { sq: xy(3, 5), sz: 1 }).path.length; expect([r(2), r(3), r(4), r(6)]).toEqual([0, 1, 1, 2]); });
  it('does not slip between two walls at a corner (1333)', () => { const b = board('.#.', '#T.', '...'); expect(X.forcedRun(b.g, people(b.g, [4, 1]), body(4), 7, 6).stop).toBe('terrain'); });
  it('carries a Large combatant over an edge only when nothing holds it any more', () => {
    const b = board('2222...', '2222...', '.......'); const r = X.forcedRun(b.g, people(b.g, [0, 2]), body(0, 2, 2), 2, 6); expect([r.path, r.stop]).toEqual([[1, 2], 'ledge']);
    const far = X.forcedRun(b.g, people(b.g, [0, 2]), body(0, 2, 2), 2, 10); expect([far.end, far.stop, far.over]).toEqual([2, 'drop', 4]);
  });
  const go = (rows: string[], max: number, other?: [Sq, number?], z?: number): X.ForcedRun => {
    const { g } = board(...rows); const o = people(g, [0, 1], ...(other ? [[other[0], 1] as [Sq, SizeCode]] : [])); const at = z ?? g.elev[0];
    if (other) { X.occLift(g.w, o, 1); X.occPut(g.w, o, 1, other[0], other[1]); }
    X.occLift(g.w, o, 0); X.occPut(g.w, o, 0, 0, at); return X.forcedRun(g, o, body(0, 1, at), 2, max);
  };
  it('goes over an edge although someone stands below it (1377), and ends below an edge although someone stands on it', () => {
    // From a roof 3" up: the one on the ground is not in the way, and the target falls (1417).
    expect(go(['33.'], 6, [2])).toMatchObject({ end: 1, stop: 'drop', collision: false, hit: -1, over: 2 }); expect(go(['..o'], 6, [2])).toMatchObject({ end: 1, stop: 'drop', collision: false });
    // Someone on the same roof, on the same ground, or up one stair is in the way.
    expect(go(['333'], 6, [2])).toMatchObject({ end: 1, stop: 'unit', collision: true, hit: 1 }); expect(go(['./1'], 6, [1])).toMatchObject({ end: 0, stop: 'unit', hit: 1 });
    // At the foot of a bank the bank stops the target, not whoever stands on it.
    expect(go(['..2'], 6, [2])).toMatchObject({ end: 1, stop: 'rise', collision: false, hit: -1 }); expect(go(['..R'], 6, [2])).toMatchObject({ end: 1, stop: 'terrain', hit: -1 });
  });
  it('passes beneath a flyer, and never stops there, because a square of the map holds one combatant (R-32)', () => {
    expect(go(['....'], 6, [1, 4])).toMatchObject({ path: [1, 2, 3], end: 3, stop: 'done' }); expect(go(['....'], 6, [3, 4])).toMatchObject({ path: [1, 2], end: 2, cost: 4, stop: 'ledge', collision: false, hit: -1 });
    // Whoever is at the height that a stair leads to is in the way.
    expect(go(['./2.'], 6, [2, 2])).toMatchObject({ end: 1, stop: 'unit', hit: 1 });
  });
  it('carries a target along a stair to the floor above and below (1349)', () => {
    expect(go(['./22'], 6)).toMatchObject({ path: [1, 2, 3], z: 2, stop: 'done' }); expect(go(['2/..'], 6)).toMatchObject({ path: [1, 2, 3], z: 0, stop: 'done' }); expect(go(['.22'], 6)).toMatchObject({ path: [], stop: 'rise' });
  });
  it('keeps a target in the air at its height, over whatever does not reach it, at no cost for the ground (4289, 11946)', () => {
    expect(go(['.dd.'], 6, undefined, 5)).toMatchObject({ path: [1, 2, 3], end: 3, z: 5, cost: 6, stop: 'done' }); expect(go(['.d'], 2, undefined, 5)).toMatchObject({ path: [1], z: 5 });
    // Over a pit, a drop, a stair, a low obstacle, a marker, a platform, and a combatant.
    expect(go(['2o./w2P.'], 14, undefined, 4)).toMatchObject({ end: 7, z: 4, stop: 'done', cost: 14 }); expect(go(['...'], 4, [1], 5)).toMatchObject({ end: 2, z: 5, stop: 'done', hit: -1 });
    const m = board('...').g; const mo = people(m, [0, 1]); mo.marks.push(1); expect(X.forcedRun(m, mo, body(0, 1, 3), 2, 4)).toMatchObject({ end: 2, z: 3 });
    // A low obstacle 1" high does not reach a target 1" up. A wall of any height, a tower, higher ground, and someone else at the same height do.
    expect(go(['..#'], 6, undefined, 9)).toMatchObject({ end: 1, stop: 'terrain', collision: true, z: 9 }); expect(go(['...i'], 6, undefined, 1)).toMatchObject({ end: 3 });
    expect(go(['.R'], 6, undefined, 2)).toMatchObject({ stop: 'terrain', collision: true }); expect(go(['.3'], 6, undefined, 2)).toMatchObject({ stop: 'rise', collision: false }); expect(go(['..'], 6, [1, 3], 3)).toMatchObject({ stop: 'unit', hit: 1 });
  });
});

describe('placement', () => {
  it('lists every nearest legal place, ties included (1417, 3427)', () => {
    const b = board('...', '.X.', '.#.'); const o = people(b.g, [4, 1]);
    expect(X.nearestPlaces(b.g, o, 1, { sq: 4, sz: 1 })).toEqual([1, 3, 5]);
    expect(X.nearestPlaces(b.g, o, 1, { sq: 4, sz: 1 }, { u: 0 })).toEqual([4]);
    expect(X.nearestPlaces(b.g, o, 1, { sq: 4, sz: 1 }, { ok: (c) => c > 5 })).toEqual([6, 8]);
    expect(X.nearestPlaces(b.g, o, 3, { sq: 4, sz: 1 })).toEqual([]);
  });
  it('keeps the centre when Size changes, choosing among the nearest footprints only (633)', () => {
    const { g, xy } = open(9); const o = people(g, [xy(4, 4), 1]);
    expect(X.resizePlaces(g, o, xy(4, 4), 1, 2, 0).legal).toEqual([xy(3, 3), xy(4, 3), xy(3, 4), xy(4, 4)]);
    expect(X.resizePlaces(g, o, xy(4, 4), 1, 3, 0).legal).toEqual([xy(3, 3)]);
    expect(X.resizePlaces(g, o, xy(3, 3), 3, 1, 0).legal).toEqual([xy(4, 4)]);
    expect(X.resizePlaces(g, o, xy(4, 4), 2, 3, 0).legal).toEqual([xy(3, 3), xy(4, 3), xy(3, 4), xy(4, 4)]);
    const b = board('.#.', '#X.', '..#'); const r = X.resizePlaces(b.g, people(b.g, [4, 1]), 4, 1, 2, 0); expect([r.ideal.length, r.legal]).toEqual([4, []]);
  });
});

describe('the Grid', () => {
  const m = mapOf(['.....', '.###.', '.....']); const st = (patches: TerrainPatch[], zones: Zone[] = []): State => { const s = { map: m, patches, zones, terrKey: '' } as unknown as State; s.terrKey = X.terrKeyOf(s); return s; };
  it('merges patches: a door opens, the most obstructive terrain wins, and Cover never replaces a wall (882, 941)', () => {
    expect(X.grid(st([{ id: 1, cells: [6], type: 0, clearTags: TAG.door }])).type[6]).toBe(0);
    expect(X.grid(st([{ id: 1, cells: [6, 0], type: 1 }])).type[6]).toBe(3); expect(X.grid(st([{ id: 1, cells: [6, 0], type: 1 }])).type[0]).toBe(1);
    const g = X.grid(st([{ id: 1, cells: [0], addTags: TAG.difficult, elev: 2 }])); expect([g.tags[0] & TAG.difficult, g.elev[0], g.flat]).toEqual([TAG.difficult, 2, false]);
  });
  it('is shared while terrain stays the same, and is named by content, not by id', () => {
    expect(X.grid(st([]))).toBe(X.grid(st([]))); expect(X.terrKeyOf(st([]))).toBe('');
    const a = st([{ id: 1, cells: [0], type: 3 }]); const b = st([{ id: 9, cells: [0], type: 3 }]); const c = st([{ id: 1, cells: [1], type: 3 }]);
    expect(a.terrKey).toBe(b.terrKey); expect(a.terrKey).not.toBe(c.terrKey); expect(X.grid(a)).toBe(X.grid(b)); expect(X.grid(a)).not.toBe(X.grid(c));
    expect(m.type[0]).toBe(0);
    for (let i = 0; i < 40; i++) X.grid(st([{ id: 1, cells: [i % 5], addTags: 1 << (i % 13) }]));
    expect(X.grid(a).type[0]).toBe(3);
  });
  it('ignores Auras, and zones that change no terrain', () => { expect(X.terrKeyOf(st([], [{ id: 1, name: 'a', own: 0, on: 0, cells: [1], cover: true }, { id: 2, name: 'b', own: 0, cells: [1] }] as unknown as Zone[]))).toBe(''); });
});

describe('heights of what stands on a square', () => {
  it('knows how high a Climb must go, and what a flight or a Jump may pass (844, 1399, 12221)', () => {
    const { g } = board('.i#owWPR2'); const no = X.NO_TOP;
    // Open ground, a low obstacle, a wall of unknown height, a pit, the Barricade as the generator states it, a wall 2" high, and raised surfaces.
    expect([...g.top]).toEqual([0, 1, no, -4, 1, 2, 2, 3, 2]); expect([...g.low]).toEqual([0, 0, 0, -4, 0, 0, 2, 3, 2]);
  });
  it('takes the height of terrain that a rule creates from its patch', () => {
    const m = mapOf(['.2..']); const s = { map: m, patches: [{ id: 1, cells: [0, 1], type: 3, elev: 5 }, { id: 2, cells: [2], type: 2 }, { id: 3, cells: [3], elev: 1 }], zones: [], terrKey: '' } as unknown as State; s.terrKey = X.terrKeyOf(s); const g = X.grid(s);
    expect([...g.top]).toEqual([5, 5, 1, 1]); expect([...g.low]).toEqual([0, 2, 0, 1]);
  });
});

describe('occupancy', () => {
  it('knows the height of everyone (882, 961)', () => {
    const map = mapOf(['.3o..']); const unit = (id: number, sq: Sq, z: number): Unit => ({ id, side: 0, group: 0, sz: 1, sq, z, at: 'in', hp: 5, cond: [] }) as unknown as Unit;
    const s = { map, groups: [{ n: 1 }], units: [unit(0, 0, 0), unit(1, 1, 3), unit(2, 2, -4), unit(3, 3, 6), unit(4, 4, 0)], objs: [], patches: [], zones: [], terrKey: '' } as unknown as State; const o = X.buildOcc(s); const g = X.gridOf(map);
    expect([0, 1, 2, 3, 4].map((u) => X.zOf(g, o, u))).toEqual([0, 3, -4, 6, 0]);
    // Without a height, a combatant stands on the surface, and nobody is ever beneath it.
    X.occLift(5, o, 4); X.occLift(5, o, 1); X.occPut(5, o, 4, 1); expect(X.zOf(g, o, 4)).toBe(3); X.occLift(5, o, 4); X.occPut(5, o, 4, 1, 1); expect(X.zOf(g, o, 4)).toBe(3);
  });
  it('holds everyone on the board, their Size, their team, and markers (1331, 7612)', () => {
    const map = mapOf(Array.from({ length: 6 }, () => '......')); const unit = (id: number, x: Partial<Unit>): Unit => ({ id, side: 0, group: 0, sz: 1, sq: 0, z: 0, at: 'in', hp: 5, cond: [], ...x }) as unknown as Unit;
    const s = {
      map, groups: [{ n: 1 }, { n: 2, hostileToAll: true }],
      units: [unit(0, { sq: 0 }), unit(1, { sq: 14, sz: 2, side: 2, group: 1 }), unit(2, { sq: 5, side: 2, group: 2 }), unit(3, { sq: 7, at: 'reserve' as Unit['at'] }), unit(4, { sq: 30, hp: 0 }), unit(5, { sq: 31, cond: [{ c: 'hidden', by: -1 }] }), unit(6, { sq: 32, x: { nospace: true } })],
      objs: [{ id: 0, kind: 'chest', key: 'c', name: 'c', sq: 20, held: -1 }, { id: 1, kind: 'chest', key: 'c', name: 'c', sq: 21, held: 2 }, { id: 2, kind: 'chest', key: 'c', name: 'c', sq: 22, held: -1, gone: true }, { id: 3, kind: 'chest', key: 'c', name: 'c', sq: 23, held: -1, x: { pass: true } }],
    } as unknown as State;
    const o = X.buildOcc(s);
    expect([14, 15, 20, 21].map((c) => o.who[c])).toEqual([1, 1, 1, 1]); expect(o.who[7]).toBe(-1); expect(o.who[32]).toBe(-1); expect(o.at[3]).toBe(-1);
    expect([0, 1, 2].map((u) => X.teamOf(o.info[u]))).toEqual([0, 2, 5]); expect(o.info[4] & OCC.low).toBeTruthy(); expect(o.info[5] & OCC.hidden).toBeTruthy(); expect(o.marks).toEqual([20]);
    X.occLift(6, o, 1); expect(o.who[14]).toBe(-1); X.occPut(6, o, 1, 0); expect(X.isFree(6, o, 1, 1)).toBe(false); expect(X.isFree(6, o, 1, 1, 1)).toBe(true);
  });
});
