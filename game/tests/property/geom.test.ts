// The geometry, held to slower and simpler versions of itself: sight lines by exact clipping, and routes by exhaustive search on single steps.
import { describe, expect, it } from 'vitest';
import { aim, areaCells, areaDirs, areaWays, bands, cellsOf, distHalf, distSq, emptyOcc, footprint, forcedRun, gridOf, isFree, level, los, losSq, NO_EASE, occPut, OCC, onBoard, SIDE, sight, stance, stepHalf, stepSq, zOf } from '../../src/engine/geom.ts';
import type { Grid, Occ, Shape } from '../../src/engine/geom.ts';
import { moverFor, pathTo, reach, reachSlow, verifyPath } from '../../src/engine/path.ts';
import type { Mover } from '../../src/engine/path.ts';
import { TAG } from '../../src/engine/types.ts';
import type { Feature, MapData, SizeCode, Sq, Unit } from '../../src/engine/types.ts';

/** Small seeded generator, so that a failure can be repeated. */
class Rand {
  s: number;
  constructor(seed: number) { this.s = seed | 0; }
  int(n: number): number { this.s = (this.s + 0x6d2b79f5) | 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }
  chance(p: number): boolean { return this.int(100) < p; }
}

/** A board of clumps: walls, low obstacles, cover, pits, mud, water, ice, fire, stairs, raised ground, platforms, and rooftops. */
function randomMap(r: Rand, w: number, h: number, density: number, relief: boolean): MapData {
  const n = w * h;
  const m: MapData = { id: 'r', w, h, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [], marks: {}, zones: {}, dark: false, climate: 'greenmark' } as MapData;
  const kinds: [number, number, number, number][] = [ // type, tags, elev (also `Feature.h`), body
    [3, 0, 0, 0], [3, 0, 0, 0], [2, 0, 0, 0], [2, TAG.climbable, 0, 0], [1, TAG.natural, 0, 0], [1, TAG.difficult | TAG.natural, 0, 0], [0, TAG.difficult, 0, 0],
    [0, TAG.difficult | TAG.dangerous, 0, 0], [0, TAG.dangerous, 0, 0], [0, TAG.slippery | TAG.natural, 0, 0], [0, TAG.shallow | TAG.natural, 0, 0], [0, TAG.deep | TAG.natural, 0, 0], [2, TAG.climbable, 0, 0],
  ];
  if (relief) kinds.push([2, TAG.pit, -4, 0], [2, TAG.pit | TAG.climbable, -2, 0], [0, 0, 2, 0], [0, 0, 1, 0], [0, TAG.stair, 1, 0], [0, TAG.climbable, 2, 2], [0, TAG.climbable, 3, 3], [0, 0, 2, 3], [0, TAG.stair, 1, 0], [2, TAG.climbable, 1, 0], [3, TAG.climbable, 2, 0], [2, 0, 3, 0]);
  const clumps = ((n * density) / 400) | 0;
  for (let i = 0; i < clumps; i++) {
    const [type, tags, elev, body] = kinds[r.int(kinds.length)]; const a = 1 + r.int(3); const b = 1 + r.int(4); const x0 = r.int(w); const y0 = r.int(h);
    const cells: Sq[] = [];
    for (let y = y0; y < Math.min(h, y0 + a); y++) for (let x = x0; x < Math.min(w, x0 + b); x++) { const c = y * w + x; m.type[c] = type; m.tags[c] = tags; m.elev[c] = elev; m.feat[c] = m.features.length; cells.push(c); }
    m.features.push({ id: `f${i}`, name: 'f', type: body || type, tags: [], cells, h: elev } as unknown as Feature);
  }
  return m;
}
/** Combatants on every kind of surface, and some of them in the air. */
function crowdBoard(r: Rand, g: Grid, count: number, big: boolean): Occ {
  const o = emptyOcc(g.w, g.h, count);
  for (let u = 0; u < count; u++) {
    const sz = (big ? r.int(4) : r.int(2)) as SizeCode;
    o.info[u] = sz | (r.chance(15) ? OCC.low : 0) | (r.chance(10) ? OCC.hidden : 0) | (r.int(3) << 8);
    for (let t = 0; t < 40; t++) { const sq = r.int(g.n); if (onBoard(g.w, g.h, sq, sz) && stance(g, sq, sz) === 1 && isFree(g.w, o, sq, sz)) { if (r.chance(75)) occPut(g.w, o, u, sq); else occPut(g.w, o, u, sq, level(g, sq, sz) + r.int(5)); break; } }
  }
  return o;
}

/* ------------------------------------------------------- exact sight lines */

/**
 * The segment between two centres against one square, by clipping: 2 when it passes through the interior, 1 when it only touches the edge or a corner,
 * and 0 when it misses. All in whole numbers: coordinates are doubled, and the parameter of each crossing is a fraction with a positive denominator.
 */
function clip(ax: number, ay: number, bx: number, by: number, x: number, y: number): 0 | 1 | 2 {
  let lo: [number, number] = [0, 1]; let hi: [number, number] = [1, 1];
  for (const [p, d, a] of [[ax, bx - ax, x], [ay, by - ay, y]]) {
    const near = 2 * a; const far = 2 * a + 2;
    if (d === 0) { if (p < near || p > far) return 0; if (p === near || p === far) throw new Error('A centre is never on an edge.'); continue; }
    const s = d > 0 ? 1 : -1; const q = d * s;
    const t0: [number, number] = [(d > 0 ? near - p : far - p) * s, q]; const t1: [number, number] = [(d > 0 ? far - p : near - p) * s, q];
    if (t0[0] * lo[1] > lo[0] * t0[1]) lo = t0;
    if (t1[0] * hi[1] < hi[0] * t1[1]) hi = t1;
  }
  const c = lo[0] * hi[1] - hi[0] * lo[1];
  return c < 0 ? 2 : c === 0 ? 1 : 0;
}
interface Ends { a: Sq; asz: SizeCode; az: number; b: Sq; bsz: SizeCode; bz: number }
/** LOS and Cover straight from the text (670 to 702, 795 to 818), one pair of squares at a time. 0 blocked, 1 with Cover, 2 clear. */
function plain(m: MapData, o: Occ | null, e: Ends, ua: number, ub: number, max = 1e9): { v: 0 | 1 | 2; dist: number } {
  const { w, h } = m; const own = new Set<Sq>();
  for (const d of footprint(w, e.asz)) own.add(e.a + d);
  for (const d of footprint(w, e.bsz)) own.add(e.b + d);
  const low = Math.min(e.az, e.bz); let best: 0 | 1 | 2 = 0; let dist = 1e9;
  const near = bands(w, e.a, e.asz, e.az, e.b, e.bsz, e.bz) <= 1;
  for (const da of footprint(w, e.asz)) for (const db of footprint(w, e.bsz)) {
    const p = e.a + da; const q = e.b + db; const px = p % w; const py = (p / w) | 0; const qx = q % w; const qy = (q / w) | 0;
    const far = distSq(w, p, q);
    if (far > max) continue;
    const x1 = 2 * px + 1; const y1 = 2 * py + 1; const x2 = 2 * qx + 1; const y2 = 2 * qy + 1;
    let ok = true; let cover = m.type[q] === 1 && !near; const touched = new Map<string, number>();
    for (let y = Math.max(0, Math.min(py, qy) - 1); y <= Math.min(h - 1, Math.max(py, qy) + 1) && ok; y++) for (let x = Math.max(0, Math.min(px, qx) - 1); x <= Math.min(w - 1, Math.max(px, qx) + 1); x++) {
      const c = y * w + x;
      if (own.has(c)) continue;
      const hit = clip(x1, y1, x2, y2, x, y);
      if (!hit) continue;
      const body = m.feat[c] >= 0 && m.type[c] < 2 && m.elev[c] > low ? m.features[m.feat[c]].type : 0;
      const pit = !!(m.tags[c] & TAG.pit); const blocking = m.type[c] === 3 || body === 3;
      if (blocking && hit === 2) ok = false;
      if (m.type[c] === 1 && hit === 2) ok = false;
      if (blocking || m.type[c] === 1 || (m.type[c] === 2 && !pit) || body === 2) cover = true;
      if (blocking) for (const [vx, vy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
        // Is this corner on the segment? Collinear, and between the ends.
        if ((x2 - x1) * (2 * vy - y1) === (y2 - y1) * (2 * vx - x1) && (2 * vx - x1) * (2 * vx - x2) <= 0 && (2 * vy - y1) * (2 * vy - y2) <= 0) touched.set(`${vx},${vy}`, (touched.get(`${vx},${vy}`) ?? 0) + 1);
      }
      if (hit === 2 && o) { const u = o.who[c]; if (u >= 0 && u !== ua && u !== ub && !(o.info[u] & OCC.low) && (o.info[u] & 3) >= e.bsz) cover = true; }
    }
    for (const k of touched.values()) if (k >= 2) ok = false;
    const v = ok ? (cover ? 1 : 2) : 0;
    if (v > best) { best = v; dist = far; } else if (v && v === best && far < dist) dist = far;
  }
  return { v: best, dist };
}

describe('sight lines', () => {
  it('agrees with exact clipping on 100,000 random pairs', () => {
    const r = new Rand(20261225); let pairs = 0; const seen = [0, 0, 0];
    while (pairs < 100_000) {
      const g = gridOf(randomMap(r, 12 + r.int(25), 12 + r.int(25), 20 + r.int(90), r.chance(50))); const o = crowdBoard(r, g, 16, true);
      for (let i = 0; i < 1000; i++, pairs++) {
        const one = i % 4 !== 0; const asz = (one ? r.int(2) : r.int(4)) as SizeCode; const bsz = (one ? r.int(2) : r.int(4)) as SizeCode;
        const a = r.int(g.n); const b = r.int(g.n);
        if (a === b || !onBoard(g.w, g.h, a, asz) || !onBoard(g.w, g.h, b, bsz)) continue;
        const e: Ends = { a, asz, az: r.int(5), b, bsz, bz: r.int(5) }; const who = i % 2 ? o : null;
        const ua = who ? o.who[a] : -1; const ub = who ? o.who[b] : -1;
        const f = los(g, a, asz, e.az, b, bsz, e.bz, who); const want = plain(g.map, who, e, ua, ub).v; const got = f.ok ? (f.cover ? 1 : 2) : 0;
        seen[want]++;
        if (got !== want) throw new Error(`${JSON.stringify(e)} on ${g.w}x${g.h}: got ${got} (${f.by}), want ${want}`);
        if (one) continue;
        // With a range, one pair must satisfy everything: the least Cover, then the shortest (608, 678).
        const max = 2 + r.int(60); const t = aim(g, a, asz, e.az, b, bsz, e.bz, max, who, ua, ub); const w = plain(g.map, who, e, ua, ub, max);
        if ((t.ok ? (t.cover ? 1 : 2) : 0) !== w.v || (t.ok && (t.dist !== w.dist || distSq(g.w, t.from, t.to) !== t.dist))) throw new Error(`${JSON.stringify(e)} within ${max}: ${JSON.stringify(t)}, want ${JSON.stringify(w)}`);
      }
    }
    // The boards are varied enough to mean something.
    for (const n of seen) expect(n).toBeGreaterThan(5000);
  });
  it('works both ways, and so does distance', () => {
    const r = new Rand(7);
    for (let k = 0; k < 40; k++) {
      const g = gridOf(randomMap(r, 20, 20, 60, true));
      for (let i = 0; i < 1000; i++) {
        const a = r.int(400); const b = r.int(400); const z = r.int(4); const asz = r.int(4) as SizeCode; const bsz = r.int(4) as SizeCode;
        expect(sight(g, a, b, z)).toBe(sight(g, b, a, z)); expect(losSq(g, a, b)).toBe(losSq(g, b, a));
        expect(distSq(20, a, b)).toBe(distSq(20, b, a));
        if (!onBoard(20, 20, a, asz) || !onBoard(20, 20, b, bsz)) continue;
        expect(distHalf(20, a, asz, b, bsz)).toBe(distHalf(20, b, bsz, a, asz));
        expect(los(g, a, asz, z, b, bsz, 1).ok).toBe(los(g, b, bsz, 1, a, asz, z).ok);
      }
    }
  });
  it('measures distance between footprints as the shortest of all pairs of squares', () => {
    const r = new Rand(11); const w = 24;
    for (let i = 0; i < 4000; i++) {
      const a = r.int(w * w); const b = r.int(w * w); const asz = r.int(4) as SizeCode; const bsz = r.int(4) as SizeCode;
      if (!onBoard(w, w, a, asz) || !onBoard(w, w, b, bsz)) continue;
      let best = 1e9;
      for (const p of footprint(w, asz)) for (const q of footprint(w, bsz)) best = Math.min(best, distSq(w, a + p, b + q));
      expect(distHalf(w, a, asz, b, bsz)).toBe(best);
    }
  });
});

/* ------------------------------------------------------------------- areas */

describe('areas and forced movement', () => {
  it('areaWays() offers what every direction tried in turn gives, once each', () => {
    const r = new Rand(714); let ways = 0;
    for (let k = 0; k < 150; k++) {
      const g = gridOf(randomMap(r, 12 + r.int(14), 12 + r.int(14), 20 + r.int(60), r.chance(60))); const shape: Shape = r.chance(40) ? { cone: 2 + r.int(6) } : { line: [3 + r.int(10), 1 + r.int(2)] };
      const at = r.int(g.n); const sz = r.int(4) as SizeCode; const sq = Math.max(0, at - r.int(2) - g.w * r.int(2));
      const o = { ...(r.chance(50) ? { z: r.int(6) } : {}), ...(r.chance(50) && onBoard(g.w, g.h, sq, sz) ? { self: { sq, sz } } : {}), ...(r.chance(15) ? { through: true } : {}) };
      const want = new Set<string>(); for (const dir of areaDirs(g, at)) { const c = areaCells(g, shape, { at, dir, ...o }); if (c.length) want.add(c.join()); }
      const got = areaWays(g, shape, at, o); ways += got.length;
      expect(new Set(got.map((q) => q.cells.join()))).toEqual(want); expect(got.length).toBe(want.size);
      for (const q of got) if (areaCells(g, shape, q.place).join() !== q.cells.join()) throw new Error(`${JSON.stringify([shape, q.place])} covers other squares`);
    }
    expect(ways).toBeGreaterThan(5000);
  });
  it('forced movement stops where the text says, for everyone at every height (1369 to 1385)', () => {
    const r = new Rand(1371); const stops = new Map<string, number>();
    for (let k = 0; k < 400; k++) {
      const g = gridOf(randomMap(r, 14, 14, 20 + r.int(90), r.chance(80))); const o = crowdBoard(r, g, 10, r.chance(50));
      for (let u = 0; u < 10; u++) for (let dir = 0; dir < 8; dir++) {
        const sq = o.at[u]; const sz = (o.info[u] & 3) as SizeCode;
        if (sq < 0) continue;
        const z = zOf(g, o, u); const air = z > level(g, sq, sz); const max = 2 + r.int(14); const f = forcedRun(g, o, { u, sq, sz, z, ease: NO_EASE }, dir, max); const say = JSON.stringify({ k, u, sq, sz, z, dir, max, f });
        stops.set(f.stop, (stops.get(f.stop) ?? 0) + 1);
        // It ends in a legal place that nobody else holds, within its distance, and only a wall or someone at its own height makes a Collision.
        if (f.end !== sq && (!isFree(14, o, f.end, sz, u) || (!air && stance(g, f.end, sz) !== 1))) throw new Error(`Illegal end: ${say}`);
        if (f.cost > max || f.collision !== (f.stop === 'terrain' || f.stop === 'unit') || (f.hit >= 0) !== (f.stop === 'unit')) throw new Error(say);
        if (f.z !== (air ? z : level(g, f.end, sz))) throw new Error(`Wrong height: ${say}`);
        // Whoever is struck on the very next step is at that height, or 1" off where a stair leads. After a ledge, the target may first have gone down.
        const next = stepSq(14, 14, f.end, sz, dir);
        if (f.stop === 'unit' && (air || (next >= 0 && cellsOf(14, next, sz).some((c) => o.who[c] === f.hit))) && Math.abs(zOf(g, o, f.hit) - f.z) > (air ? 0 : 1)) throw new Error(`Struck someone out of reach: ${say}`);
        if (air) { if (f.stop === 'drop' || f.cost !== f.path.length * stepHalf(dir)) throw new Error(`Ground in the air: ${say}`); for (const c of f.path) for (const d of cellsOf(14, c, sz)) if (g.type[d] === 3 || g.elev[d] > z) throw new Error(`Through something: ${say}`); }
      }
    }
    for (const k of ['done', 'edge', 'terrain', 'unit', 'drop', 'rise', 'ledge']) expect(stops.get(k) ?? 0, k).toBeGreaterThan(30);
  });
});

/* ------------------------------------------------------------------ routes */

function randomMover(r: Rand, g: Grid, o: Occ, wet: boolean): Mover | null {
  const sz = [1, 1, 0, 2, 3][r.int(5)] as SizeCode; let sq = -1;
  for (let t = 0; t < 60 && sq < 0; t++) { const c = r.int(g.n); if (onBoard(g.w, g.h, c, sz) && (stance(g, c, sz) === 1) && isFree(g.w, o, c, sz)) sq = c; }
  if (sq < 0) return null;
  let z = -99; for (const d of footprint(g.w, sz)) z = Math.max(z, g.elev[sq + d]);
  const u = { id: 99, kind: r.chance(40) ? 'monster' : 'hero', side: r.int(3), group: 0, sz, sq, z, spd: 6 + r.int(12), cond: [] } as unknown as Unit;
  const yes = (p: number): boolean => r.chance(p); const list = (p: number): Sq[] => (yes(p) ? Array.from({ length: 1 + r.int(4) }, () => r.int(g.n)).filter((c) => c !== sq) : []);
  const mode = wet && yes(70) ? 'swim' : (['walk', 'walk', 'walk', 'walk', 'shift', 'fly', 'fly', 'burrow'] as const)[r.int(8)];
  return moverFor({ groups: [] }, u, {
    mode, z: mode === 'fly' ? z + (yes(20) ? r.int(4) : 0) : z, hover: yes(mode === 'fly' ? 40 : 10), windy: yes(15), noDanger: yes(10), noSlip: yes(20), careful: yes(15), prone: yes(8), noClimb: yes(8), noJump: yes(8),
    climbAny: yes(15), climbCheap: yes(20), climbSure: yes(15), strong: yes(20), jumpFree: yes(15) ? 12 : 0, leap: yes(15) ? 4 + r.int(9) : 0, jumpRise: yes(10) ? 6 : 1, through: yes(10), alone: yes(8),
    phase: yes(mode === 'fly' ? 15 : 8) ? 'thin' : yes(mode === 'fly' ? 15 : 8) ? 'all' : 'none', glide: yes(30), noDifficult: yes(8), noNatural: yes(8), iceGlide: yes(8), water: yes(12), waive: yes(12) ? 2 : 0, shut: list(12), hot: list(20),
    tethers: yes(12) ? [{ sq: r.int(g.n), sz: 1, hold: yes(70) ? 'away' : 'near' }] : yes(6) ? [{ sq: r.int(g.n), sz: 1, hold: 'within', r: 4 + r.int(16) }] : [],
    waiveAny: yes(10) ? 2 + 2 * r.int(2) : 0, wade: yes(8), rough: yes(6), easy: yes(8) ? r.int(64) : 0, grip: yes(8) ? r.int(64) : 0,
  });
}

describe('routes', () => {
  it('reach() finds what an exhaustive search finds, and verifyPath() accepts every route, on 1,000 random maps', () => {
    const r = new Rand(Number(process.env.GEOM_SEED ?? 529)); let maps = 0; let routes = 0; let passed = 0; let perched = 0; const modes = new Map<string, number>(); const hows = new Map<string, number>();
    while (maps < 1000) {
      const w = 10 + r.int(8); const h = 10 + r.int(8); const map = randomMap(r, w, h, 30 + r.int(80), r.chance(60)); const wet = r.chance(10);
      if (wet) for (let i = 0; i < w * h; i++) if (map.type[i] === 0 && map.elev[i] === 0 && map.tags[i] === 0) map.tags[i] = TAG.shallow | TAG.natural;
      const g = gridOf(map); const o = crowdBoard(r, g, 3 + r.int(8), r.chance(40));
      if (r.chance(30)) for (let i = 0; i < 4; i++) { const c = r.int(g.n); if (o.who[c] < 0) o.marks.push(c); }
      const m = randomMover(r, g, o, wet);
      if (!m) continue;
      maps++;
      const max = r.chance(30) ? 60 : m.speed; const a = reach(g, o, m, max); const b = reachSlow(g, o, m, max);
      const say = (s: Sq): string => `map ${maps}, square ${s}: ${JSON.stringify(m)} max ${max}, fast ${a.cost[s]}/${a.risk[s]} slow ${b.cost[s]}/${b.risk[s]}`;
      for (let s = 0; s < g.n; s++) {
        if (a.cost[s] !== b.cost[s] || a.risk[s] !== b.risk[s]) throw new Error(say(s));
        if (a.cost[s] < 0) { if (pathTo(a, s) !== null && s !== m.sq) throw new Error(say(s)); continue; }
        if (s === m.sq) continue;
        for (const q of [a, b]) {
          const p = pathTo(q, s)!; const v = verifyPath(g, o, m, p, max);
          if (!v.ok || v.cost !== a.cost[s] || p[p.length - 1][0] !== s) throw new Error(`${say(s)} route ${JSON.stringify(p)}: ${v.why} at ${v.at}, cost ${v.cost}`);
          for (const [, x] of p) hows.set(x, (hows.get(x) ?? 0) + 1);
          if (q === a) {
            // The boards must hold what the heights are for: enemies passed above or beneath, and flights that end over what nobody can stand on.
            let at = m.sq;
            for (const x of v.steps) { for (const c of cellsOf(w, x.sq, m.sz)) { const u = o.who[c]; if (u >= 0 && m.mode !== 'fly' && !x.over.includes(u) && Math.abs(zOf(g, o, u) - x.z) >= 1) passed++; } at = x.sq; }
            if (at !== s) throw new Error(say(s));
            if (m.mode === 'fly' && m.hover && stance(g, s, m.sz) !== 1) perched++;
          }
          // Half an inch less is not enough.
          if (verifyPath(g, o, m, p, a.cost[s] - 1).ok) throw new Error(`${say(s)} is too cheap`);
        }
        routes++; modes.set(m.mode, (modes.get(m.mode) ?? 0) + 1);
      }
    }
    expect(routes).toBeGreaterThan(20_000);
    for (const k of ['walk', 'shift', 'fly', 'swim', 'burrow']) expect(modes.get(k) ?? 0, k).toBeGreaterThan(20);
    for (const k of ['w', 'c', 'j', 'f']) expect(hows.get(k) ?? 0, k).toBeGreaterThan(200);
    expect(passed).toBeGreaterThan(50); expect(perched).toBeGreaterThan(200);
  });
  it('never costs less than the grid distance on foot, and costs exactly that on open ground (604, 1329)', () => {
    const r = new Rand(3); const n = 20; const flat = gridOf(randomMap(r, n, n, 0, false)); const o = emptyOcc(n, n);
    for (let i = 0; i < 20; i++) {
      const m = moverFor({ groups: [] }, { id: 0, kind: 'hero', side: 0, group: 0, sz: 1, sq: r.int(400), z: 0, spd: 200, cond: [] } as unknown as Unit); const a = reach(flat, o, m);
      for (let s = 0; s < 400; s++) expect(a.cost[s]).toBe(distSq(n, m.sq, s));
      const g = gridOf(randomMap(r, n, n, 60, true)); const b = reach(g, o, m);
      for (let s = 0; s < 400; s++) if (b.cost[s] >= 0) expect(b.cost[s]).toBeGreaterThanOrEqual(distSq(n, m.sq, s));
    }
    expect(SIDE).toEqual([1, 1, 2, 3]);
  });
});
