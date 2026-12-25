// Times the geometry against its limits: LOS under 50 ns cached and 3 microseconds uncached, reach() for Speed 6" under 40 microseconds, and a distance
// field of a whole 36x36 board under 400. Run: node tools/bench-geom.ts. It prints JSON, and exits with 1 when a limit is missed.
import { cpus } from 'node:os';
import { areaWays, buildOcc, emptyOcc, grid, gridOf, isFree, los, occPut, onBoard, stance, terrKeyOf } from '../src/engine/geom.ts';
import type { Grid, Occ } from '../src/engine/geom.ts';
import { moverFor, pathTo, reach, verifyPath } from '../src/engine/path.ts';
import type { Mover } from '../src/engine/path.ts';
import { TAG } from '../src/engine/types.ts';
import type { Feature, MapData, SizeCode, State, Unit } from '../src/engine/types.ts';

let seed = 36;
const int = (n: number): number => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return ((seed >>> 8) % n); };
/** A board like a wilderness or a ruin: about a third of it holds terrain, with a hill, a platform, and a chasm when `relief` is set. */
function map(relief: boolean): MapData {
  const w = 36; const h = 36; const n = w * h;
  const m = { id: 'bench', w, h, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [] as Feature[], marks: {}, zones: {}, dark: false, climate: 'greenmark' } as unknown as MapData;
  const put = (x0: number, y0: number, a: number, b: number, type: number, tags: number, elev = 0, body = 0): void => {
    const cells: number[] = []; for (let y = y0; y < Math.min(h, y0 + b); y++) for (let x = x0; x < Math.min(w, x0 + a); x++) { const c = y * w + x; m.type[c] = type; m.tags[c] = tags; m.elev[c] = elev; m.feat[c] = m.features.length; cells.push(c); }
    m.features.push({ id: `f${m.features.length}`, name: 'f', type: body || type, tags: [], cells } as unknown as Feature);
  };
  const kinds: [number, number][] = [[3, 0], [2, 0], [1, TAG.natural], [1, TAG.difficult | TAG.natural], [0, TAG.difficult | TAG.natural], [0, TAG.shallow | TAG.natural], [2, TAG.climbable], [0, TAG.dangerous]];
  for (let i = 0; i < 44; i++) { const [t, g] = kinds[int(kinds.length)]; put(int(34), int(34), 1 + int(5), 1 + int(5), t, g); }
  if (relief) { put(4, 4, 7, 6, 0, 0, 2); put(6, 10, 2, 1, 0, TAG.stair, 1); put(24, 20, 4, 4, 0, TAG.climbable, 2, 2); put(16, 16, 3, 9, 2, TAG.pit, -4); }
  return m;
}
function people(g: Grid): Occ {
  const o = emptyOcc(g.w, g.h, 32);
  for (let u = 0; u < 32; u++) { const sz = (u % 9 === 8 ? 2 : 1) as SizeCode; o.info[u] = sz | ((u < 4 ? 0 : u < 8 ? 1 : 2) << 8); for (;;) { const s = int(g.n); if (onBoard(g.w, g.h, s, sz) && stance(g, s, sz) === 1 && isFree(g.w, o, s, sz)) { occPut(g.w, o, u, s); break; } } }
  return o;
}
/** Nanoseconds for one call: the best of several rounds, after a warm-up. */
function time(fn: (i: number) => unknown, reps: number, rounds = 7): number {
  let best = Infinity; let sink = 0;
  for (let r = 0; r <= rounds; r++) { const t = process.hrtime.bigint(); for (let i = 0; i < reps; i++) sink += fn(i) ? 1 : 0; const d = Number(process.hrtime.bigint() - t) / reps; if (r && d < best) best = d; }
  if (sink < 0) throw new Error('never');
  return best;
}
const pairs = Array.from({ length: 4096 }, () => [int(1296), int(1296)] as const);
const rows: { what: string; ns: number; limit: number | null }[] = [];
const row = (what: string, ns: number, limit: number | null = null): void => { rows.push({ what, ns: Math.round(ns * 10) / 10, limit }); };
for (const relief of [false, true]) {
  const m = map(relief); const g = gridOf(m); const o = people(g); const where = relief ? 'relief' : 'flat';
  const see = (occ: Occ | null) => (i: number): boolean => { const p = pairs[i & 4095]; return los(g, p[0], 1, g.elev[p[0]], p[1], 1, g.elev[p[1]], occ).ok; };
  row(`los uncached, ${where}`, time((i) => { if ((i & 4095) === 0) for (const s of g.seen) s?.fill(0); return see(null)(i); }, 40960), 3000);
  row(`los cached, ${where}`, time(see(null), 400_000), 50);
  row(`los cached with combatants in the way, ${where}`, time(see(o), 400_000));
  row(`los Large to Large, ${where}`, time((i) => { const p = pairs[i & 4095]; const a = p[0] % 36 === 35 || p[0] >= 1260 ? 0 : p[0]; const b = p[1] % 36 === 35 || p[1] >= 1260 ? 0 : p[1]; return los(g, a, 2, 0, b, 2, 0, null).ok; }, 100_000));
  const movers: Mover[] = Array.from({ length: 32 }, (_, u) => moverFor({ groups: [] }, { id: u, kind: u < 8 ? 'hero' : 'monster', side: o.info[u] >> 8, group: 0, sz: o.info[u] & 3, sq: o.at[u], z: g.elev[o.at[u]], spd: 12, cond: [] } as unknown as Unit));
  row(`reach Speed 6", ${where}`, time((i) => reach(g, o, movers[i & 31]).order.length, 6400), 40_000);
  row(`distance field of the board, ${where}`, time((i) => reach(g, o, movers[i & 31], 400).order.length, 1600), 400_000);
  const flyers = movers.map((q) => ({ ...q, mode: 'fly' as const })); row(`reach Fly 6", ${where}`, time((i) => reach(g, o, flyers[i & 31]).order.length, 6400));
  const routes = movers.map((q) => { const r = reach(g, o, q); return pathTo(r, r.order[r.order.length - 1]) ?? []; }); row(`verifyPath, ${where}`, time((i) => verifyPath(g, o, movers[i & 31], routes[i & 31]).ok, 6400));
  row(`movement tables for one kind of mover, ${where}`, time(() => { g.fields.clear(); return reach(g, o, { ...movers[0], speed: 0 }).order.length; }, 400));
  const units = movers.map((q) => ({ id: q.u, side: o.info[q.u] >> 8, group: 0, sz: q.sz, sq: q.sq, at: 'in', hp: 5, cond: [], z: 0 })); const s = { map: m, units, objs: [], groups: [] } as unknown as State; row(`buildOcc, 32 combatants, ${where}`, time(() => buildOcc(s).marks, 20_000));
  // Every way to lay a cone or a line from one square. The first call for each shape builds its table of patterns.
  for (const shape of [{ cone: 6 }, { line: [6, 1] as [number, number] }, { line: [12, 1] as [number, number] }]) {
    const at = (i: number): number => pairs[i & 4095][0]; const ways = (i: number): number => areaWays(g, shape, at(i), { self: { sq: at(i), sz: 1 } }).length; const name = 'cone' in shape ? 'Cone 6"' : `Line ${shape.line[0]}"`;
    if (!relief) { const t = process.hrtime.bigint(); ways(0); row(`areaWays ${name}, first call`, Number(process.hrtime.bigint() - t)); }
    row(`areaWays ${name}, ${where}`, time(ways, 200));
  }
  let k = 0; row(`Grid after a change of terrain, ${where}`, time(() => { k = (k + 1) % 1000; const q = { map: m, patches: [{ id: 1, cells: [k, k + 1, k + 2], type: 3 }], zones: [], terrKey: '' } as unknown as State; q.terrKey = `${terrKeyOf(q)}/${k}/${int(1e9)}`; return grid(q).flat; }, 300));
}
const slow = rows.filter((r) => r.limit !== null && r.ns > r.limit);
console.log(JSON.stringify({ node: process.version, cpu: cpus()[0]?.model, rows, ok: slow.length === 0 }, null, 1).replace(/\{\n\s+"what": (.*?),\n\s+"ns": (.*?),\n\s+"limit": (.*?)\n\s+\}/g, '{ "what": $1, "ns": $2, "limit": $3 }'));
if (slow.length) process.exitCode = 1;
