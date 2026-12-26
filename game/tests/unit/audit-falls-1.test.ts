// Falls, stopped flights, and forced movement over ledges on the maps that the 36 scenarios really have, with Sizes 1 to 3 and crowds. The numbers are lines of the manuscript.
// The oracle works from the numbers of the map alone, and not from the engine's geometry.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { moved } from '../../src/engine/query.ts';
import { cells, on } from '../../src/engine/space.ts';
import { TAG, type Ev, type MapData, type Op, type PathStep, type RuleSpec, type State, type Unit } from '../../src/engine/types.ts';
import { deal, loadArena, start } from '../../tools/arena.ts';

const ID = 'fx.audit-falls-1.';
let n = 0;
type One = Record<string, unknown>;
const maps: [string, MapData][] = [];
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 0, hp: 40, ...x });
const dice = (seed: number): ((k: number) => number) => { let x = seed * 2654435761 >>> 0 || 1; return (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; }; };

const foot = (m: MapData, q: number, sz: number): number[] | null => { const k = Math.max(1, sz), x = q % m.w, y = (q / m.w) | 0; return q < 0 || x + k > m.w || y + k > m.h ? null : Array.from({ length: k * k }, (_, i) => q + (i % k) + ((i / k) | 0) * m.w); };
const pit = (m: MapData, c: number): boolean => !!(m.tags[c] & TAG.pit);
const deadly = (m: MapData, c: number): boolean => pit(m, c) && !!m.features[m.feat[c]]?.fall;
const top = (m: MapData, l: number[]): number => Math.max(...l.map((c) => m.elev[c]));
/** 627, 1321, and 945: one surface, or a stair with a step of 1", and nothing Impassable or Blocking. The floor of a pit holds whoever is wholly on it. */
const holds = (m: MapData, l: number[]): boolean => {
  const lo = Math.min(...l.map((c) => m.elev[c])), hi = top(m, l);
  if (l.every((c) => pit(m, c))) return lo === hi;
  return l.every((c) => m.type[c] < 2) && (lo === hi || (hi - lo === 1 && l.some((c) => m.tags[c] & TAG.stair)));
};
const free = (s: State, l: number[], u: Unit): boolean => !s.units.some((v) => v.id !== u.id && on(v) && cells(s, v).some((c) => l.includes(c)));
const far = (w: number, a: number, b: number): number => { const x = Math.abs(a % w - b % w), y = Math.abs(((a / w) | 0) - ((b / w) | 0)); return Math.max(x, y) + Math.min(x, y) / 2; };
const xy = (m: MapData, q: number): string => `${q % m.w},${(q / m.w) | 0}`;
/** Where a fall may end (1417, R-336): directly below, or else on the nearest legal point below.
 * Points level with the origin count only where part of the footprint is over ground at that height already, or where nothing lower is left. In no pit where ground is as near.
 * Where a part of the footprint is over ground at the origin's height, no pit is chosen over ground at all, and no flight that ends over ground ends in the Chasm while other ground is free (R-336). */
const lands = (s: State, u: Unit, q: number, z: number, flown = false): { l: number[]; under: boolean } => {
  const m = s.map, here = foot(m, q, u.sz);
  if (here && holds(m, here) && free(s, here, u) && (top(m, here) < z || here.every((c) => pit(m, c)))) return { l: [q], under: true };
  let best = 1e9, out: number[] = [];
  const even = !!here && here.some((c) => !pit(m, c) && m.elev[c] >= z);
  const ground = flown && !!here && here.some((c) => !pit(m, c)), shut = (l: number[]): boolean => l.some((c) => (even ? pit(m, c) : deadly(m, c)));
  for (const dry of even || ground ? [true, false] : [false]) for (const level of even ? [true] : [false, true]) {
    if (out.length) break;
    for (let c = 0; c < m.w * m.h; c++) {
      const l = foot(m, c, u.sz), d = far(m.w, q, c);
      if (!l || d > best || (dry && shut(l)) || !holds(m, l) || !(top(m, l) < z || (top(m, l) === z && (level || l.every((x) => pit(m, x))))) || !free(s, l, u)) continue;
      if (d < best) { best = d; out = []; }
      out.push(c);
    }
  }
  const dry = out.filter((c) => !foot(m, c, u.sz)!.some((x) => pit(m, x)));
  return { l: dry.length ? dry : out, under: false };
};

beforeAll(async () => {
  const { db } = await loadArena(), seen = new Set<string>();
  for (let seed = 1; seen.size < 36 && seed < 400; seed++) { const d = deal(db, seed); if (d.theme || seen.has(d.opts.scenario)) continue; seen.add(d.opts.scenario); maps.push([d.opts.scenario, start(d).map]); }
  await ready();
}, 300000);

/** One of the maps with a crowd on it: four in five stand near a ledge, a pit, or a wall, if there is one. */
const crowd = (seed: number, r: (k: number) => number): { t: Table; name: string } => {
  const [name, map] = maps[seed % maps.length], who: Record<string, One> = {};
  for (let i = 0; i < 10; i++) who[String.fromCharCode(65 + i)] = hero({ side: i % 2, ...(i ? {} : { rules: [rule('Wings', { mods: [{ q: 'fly', v: 40 }] })] }) });
  const t = table({ rows: ['.'], who, seed } as never), w = map.w, edge: number[] = [], all: number[] = [];
  for (let c = 0; c < w * map.h; c++) { if (map.type[c] > 1) continue; all.push(c); const x = c % w; if ((x < w - 1 && (map.elev[c + 1] !== map.elev[c] || pit(map, c + 1))) || (x && (map.elev[c - 1] !== map.elev[c] || pit(map, c - 1))) || (c >= w && (map.elev[c - w] !== map.elev[c] || pit(map, c - w))) || (c + w < w * map.h && (map.elev[c + w] !== map.elev[c] || pit(map, c + w)))) edge.push(c); }
  t.set((s) => {
    s.map = { ...map, id: `${ID}${n++}` }; s.terrKey = s.map.id;
    const heart = edge.length ? edge[r(edge.length)] : all[r(all.length)], near = all.filter((c) => far(w, c, heart) <= 6);
    for (const u of s.units) { u.at = 'off' as never; u.sq = -1; u.sz = (1 + r(3)) as never; }
    for (const u of s.units) for (let i = 0; i < 80 && !on(u); i++) { const p = i < 60 ? near : all, q = p[r(p.length)], l = foot(map, q, u.sz); if (l && holds(map, l) && !l.some((c) => pit(map, c)) && free(s, l, u)) { u.at = 'in'; u.sq = q; u.z = top(map, l); moved(s); } }
  });
  return { t, name };
};
/** After whatever happened: nobody shares a square, stands badly, or is on the floor of the Chasm. */
const sane = (t: Table): string[] => {
  const s = t.s, m = s.map, out: string[] = [], taken = new Map<number, number>();
  for (const u of s.units) if (on(u)) {
    const l = foot(m, u.sq, u.sz); if (!l) { out.push(`${u.name} is off the board`); continue; }
    if (!holds(m, l) || u.z !== top(m, l)) out.push(`${u.name} (Size ${u.sz}) stands badly at ${xy(m, u.sq)}, height ${u.z}`);
    if (l.some((c) => deadly(m, c))) out.push(`${u.name} is in the Chasm`);
    for (const c of l) { if (taken.has(c)) out.push(`${u.name} shares ${xy(m, c)}`); taken.set(c, u.id); }
  }
  return out;
};
const DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [-1, -1, 0, 1, 1, 1, 0, -1];
const to = (m: MapData, q: number, sz: number, d: number): number => { const x = q % m.w + DX[d], y = ((q / m.w) | 0) + DY[d], k = Math.max(1, sz); return x < 0 || y < 0 || x + k > m.w || y + k > m.h ? -1 : y * m.w + x; };
const prone = (u: Unit): boolean => u.cond.some((c) => c.c === 'prone');
/** Compares one fall with the oracle, from the state before it. */
const judge = (t: Table, was: State, id: number, q: number, z: number, hp: number, say: string, tally: Record<string, number>, flown = false): string[] => {
  const u = t.u(id), m = was.map, w = lands(was, was.units[id], q, z, flown), e = t.evs('fall').find((x) => x.u === id) as (Ev & { from: number; to: number; n: number; sq: number }) | undefined;
  if (!w.l.length) return [];
  const gone = w.l.every((c) => foot(m, c, u.sz)!.some((x) => deadly(m, x)));
  tally[gone ? 'chasm' : w.under ? 'under' : 'beside'] = (tally[gone ? 'chasm' : w.under ? 'under' : 'beside'] ?? 0) + 1;
  if (!e) return [`${say}: no fall`];
  const out: string[] = [];
  if (!w.l.includes(e.sq)) { const d = far(m.w, q, e.sq), b = far(m.w, q, w.l[0]); out.push(`${d > b ? 'FARTHER' : 'OTHER'} ${say}: fell to ${xy(m, e.sq)} (${d}" off, height ${e.to}), and not ${w.l.map((c) => `${xy(m, c)}@${top(m, foot(m, c, u.sz)!)}`).join(' ')} (${b}")`); }
  if (gone) { if (on(u)) out.push(`${say}: is still in play`); return out; }
  const loss = Math.max(0, z - e.to - 1);
  if (e.n !== loss || e.to > e.from) out.push(`${say}: lost ${e.n} and not ${loss}`);
  // Nobody is Prone in Deep Water (927).
  if (on(u) && !prone(u) && !cells(t.s, u).some((c) => m.tags[c] & TAG.deep)) out.push(`${say}: not Prone`);
  if (u.hp > hp - loss) out.push(`${say}: ${u.hp} HP of ${hp}`);
  return out;
};
const report = (bad: string[], tally: Record<string, number>): void => { if (process.env.FALLS_OUT) console.log(JSON.stringify(tally), bad.length, `\n${bad.slice(0, 60).join('\n')}`); };

const N = Number(process.env.FALLS_N ?? 720);
/** Falls that ended farther off than the nearest point that R-336 allows. They have a test of their own. */
const beyond: string[] = [];
const split = (l: string[]): string[] => { beyond.push(...l.filter((x) => x.startsWith('FARTHER'))); return l.filter((x) => !x.startsWith('FARTHER')); };
describe('on the maps of the 36 scenarios', () => {
  it('a Slide ends where the terrain and the crowd let it, and over an edge it is a fall to the place below (1371 to 1377, 1417, R-336)', () => {
    const bad: string[] = [], tally: Record<string, number> = {};
    for (let seed = 1; seed <= N; seed++) {
      const r = dice(seed + 70000), { t, name } = crowd(seed, r), m = t.s.map;
      for (let k = 0; k < 6; k++) {
        const l = t.s.units.filter(on); if (!l.length) break;
        const u = l[r(l.length)], dir = r(4) * 2, d = 1 + r(5), was = t.s, hp = u.hp, f0 = foot(m, u.sq, u.sz)!;
        // The oracle: square by square (1371). A position partly over a drop may be crossed, and not stopped in.
        let at = u.sq, safe = u.sq, left = d, over = -1, z = u.z, skip = f0.some((c) => m.tags[c] & TAG.stair);
        for (; left > 0 && !skip;) {
          const q = to(m, at, u.sz, dir); if (q < 0) break;
          const f = foot(m, q, u.sz)!;
          if (f.some((c) => m.tags[c] & (TAG.stair | TAG.slippery))) { skip = true; break; }
          if (f.some((c) => m.type[c] >= 2 && !pit(m, c)) || f.some((c) => m.elev[c] > z)) break;
          const held = f.some((c) => !pit(m, c) && m.elev[c] === z);
          if (was.units.some((v) => v.id !== u.id && on(v) && v.z === z && cells(was, v).some((c) => f.includes(c)))) break;
          // The space of a Size 1 body is 1" high (948): one who stands lower than that by 2" or more is not in the way.
          if (was.units.some((v) => v.id !== u.id && on(v) && v.z !== z && Math.abs(v.z - z) < 2 && cells(was, v).some((c) => f.includes(c)))) { skip = true; break; }
          if (!held) { over = q; break; }
          const cost = f.some((c) => m.tags[c] & (TAG.difficult | TAG.shallow | TAG.deep)) ? 2 : 1; if (cost > left) break;
          left -= cost; at = q; if (holds(m, f) && free(was, f, u)) safe = q;
        }
        if (skip) continue;
        t.ev = []; t.run((g) => g.push('forced', { u: u.id, k: 'slide', d, by: -1, sid: -1, dir }));
        const say = `${name} seed ${seed}.${k}: Size ${u.sz} ${u.name} from ${xy(m, u.sq)}@${u.z}, ${d}" toward ${dir}${over >= 0 ? `, over ${xy(m, over)}` : ''}`, now = t.u(u.id);
        if (over >= 0) bad.push(...split(judge(t, was, u.id, over, z, hp, say, tally)));
        else if (!t.evs('hazard').length && on(now)) { tally.stay = (tally.stay ?? 0) + 1; if (now.sq !== safe) bad.push(`STOP ${say}: ${xy(m, now.sq)}, and not ${xy(m, safe)}`); if (t.evs('fall').length) bad.push(`STOP ${say}: fell`); }
        bad.push(...sane(t).map((x) => `SANE ${say}: ${x}`));
      }
    }
    report(bad, tally); expect(bad).toEqual([]);
  }, 600000);
  it('a flight that is stopped on its way ends on the ground, or in a fall to the nearest legal point below (1325, 1465, R-335, R-336)', () => {
    const bad: string[] = [], tally: Record<string, number> = {};
    for (let seed = 1; seed <= N; seed++) {
      const r = dice(seed + 90000), { t, name } = crowd(seed, r), m = t.s.map, u = t.u('A'); if (!on(u)) continue;
      const path: PathStep[] = [], up = r(3); let q = u.sq; for (let i = 0; i < up; i++) path.push([q, 'f']);
      const dir = r(8), others = t.s.units.filter((v) => v.id !== u.id && on(v)); if (!others.length) continue;
      // Half of the flights go toward somebody, and are stopped above them.
      const goal = r(2) ? others[r(others.length)].sq : -1, way: number[] = [];
      for (let i = 0; i < 9; i++) { let d = dir; if (goal >= 0) { const dx = Math.sign(goal % m.w - q % m.w), dy = Math.sign(((goal / m.w) | 0) - ((q / m.w) | 0)); if (!dx && !dy) break; d = [0, 1, 2, 3, 4, 5, 6, 7].find((k) => DX[k] === dx && DY[k] === dy)!; } const x = to(m, q, u.sz, d); if (x < 0) break; q = x; way.push(q); path.push([q, 'f']); }
      if (!way.length) continue;
      const stop = goal >= 0 ? way[way.length - 1] : way[r(way.length)], ent = `${ID}p${n++}`; // Nobody may declare a way that has no legal end (1325), so that it goes on until there is one.
      const ends = (x: number): boolean => { const f = foot(m, x, u.sz)!; return holds(m, f) && !f.some((c) => pit(m, c)) && free(t.s, f, u); };
      for (let i = 0; i < 14 && (q === stop || !ends(q)); i++) { const x = to(m, q, u.sz, dir); if (x < 0) break; q = x; path.push([q, 'f']); }
      if (q === stop || !ends(q)) continue;
      C.addProg(`${ent}#do`, ent, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: [{ op: 'cond', to: 'it', c: 'immobilized' }] }] }, name: 'Laid', until: 'roundEnd' } as unknown as Op]);
      t.run((g) => g.push('prog', { c: ctx({ self: others[0].id, tgt: others[0].id, by: others[0].id, own: others[0].id, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
      t.set((s) => { s.zones[s.zones.length - 1].cells = [stop]; s.terrKey = `${ID}${n++}`; });
      const was = t.s, hp = u.hp; t.ev = [];
      t.run((g) => g.push('move', { u: u.id, mode: 'fly', path, max: 80 }));
      const steps = t.evs('step') as (Ev & { sq: number; z: number; land?: boolean })[], end = steps.filter((e) => !e.land).at(-1); if (!end) { const k = `none:${(t.evs('move.end')[0] as { why?: string } | undefined)?.why ?? t.ev.map((e) => e.t).join()}`; tally[k] = (tally[k] ?? 0) + 1; continue; }
      const f = foot(m, end.sq, u.sz)!, say = `${name} seed ${seed}: Size ${u.sz} from ${xy(m, u.sq)}@${u.z}, stopped at ${xy(m, end.sq)}@${end.z}`;
      const inside = f.some((c) => m.type[c] === 3 || m.elev[c] > end.z);
      const good = holds(m, f) && !f.some((c) => pit(m, c)) && free(was, f, u);
      if (good) { tally.lands = (tally.lands ?? 0) + 1; if (t.evs('fall').length || (!t.evs('hazard').length && (t.u('A').sq !== end.sq || t.u('A').z !== top(m, f)))) bad.push(`LAND ${say}: ${t.evs('fall').length ? 'fell' : xy(m, t.u('A').sq)}`); }
      else if (inside) tally.inside = (tally.inside ?? 0) + 1;
      else bad.push(...split(judge(t, was, u.id, end.sq, end.z, hp, say, tally, true)));
      bad.push(...sane(t).map((x) => `SANE ${say}: ${x}`));
    }
    report(bad, tally); expect(bad).toEqual([]);
  }, 600000);
  it('a hoverer who is stopped on the way never falls, and shares no square with anybody (1321, 1465, R-335)', () => {
    const bad: string[] = [], tally: Record<string, number> = {}, id = rule('Hover', { mods: [{ q: 'fly', v: 40 }, { q: 'custom', if: "e('k') == 'hover'" }] });
    for (let seed = 1; seed <= N / 2; seed++) {
      const r = dice(seed + 110000), { t, name } = crowd(seed, r), m = t.s.map, u = t.u('A'), others = t.s.units.filter((v) => v.id !== u.id && on(v)); if (!on(u) || !others.length) continue;
      t.set((s) => { s.units[u.id].rules.push({ r: id, id: s.nextId++, own: -1 }); });
      const goal = others[r(others.length)].sq, way: number[] = []; let q = u.sq, d = 0;
      for (let i = 0; i < 12; i++) { const dx = Math.sign(goal % m.w - q % m.w), dy = Math.sign(((goal / m.w) | 0) - ((q / m.w) | 0)); if (!dx && !dy) break; d = [0, 1, 2, 3, 4, 5, 6, 7].find((k) => DX[k] === dx && DY[k] === dy)!; const x = to(m, q, u.sz, d); if (x < 0) break; q = x; way.push(q); }
      if (q !== goal || !way.length) continue;
      const ends = (x: number): boolean => { const f = foot(m, x, u.sz)!; return holds(m, f) && free(t.s, f, u); };
      for (let i = 0; i < 14 && (q === goal || !ends(q)); i++) { const x = to(m, q, u.sz, d); if (x < 0) break; q = x; way.push(q); }
      if (q === goal || !ends(q)) continue;
      const ent = `${ID}p${n++}`, o = others[0].id; C.addProg(`${ent}#do`, ent, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: [{ op: 'cond', to: 'it', c: 'immobilized' }] }] }, name: 'Laid', until: 'roundEnd' } as unknown as Op]);
      t.run((g) => g.push('prog', { c: ctx({ self: o, tgt: o, by: o, own: o, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
      t.set((s) => { s.zones[s.zones.length - 1].cells = [goal]; s.terrKey = `${ID}${n++}`; });
      t.ev = []; t.run((g) => g.push('move', { u: u.id, mode: 'fly', path: way.map((x): PathStep => [x, 'f']), max: 80 }));
      if (!t.evs('step').length) continue;
      const v = t.u('A'), f = foot(m, v.sq, v.sz)!, say = `${name} seed ${seed}: Size ${v.sz} from ${xy(m, u.sq)} over ${xy(m, goal)}, now ${xy(m, v.sq)}@${v.z}`;
      tally[v.sq === goal ? 'there' : 'back'] = (tally[v.sq === goal ? 'there' : 'back'] ?? 0) + 1;
      if (t.evs('fall').length || !on(v) || (v.hp !== u.hp && !t.evs('damage').length)) bad.push(`${say}: fell, ${t.ev.map((e) => e.t).join()}`);
      if (!free(t.s, f, v) || f.some((c) => m.type[c] === 3) || v.z < top(m, f)) bad.push(`${say}: is in something`);
      if (v.sq !== u.sq && !way.includes(v.sq)) bad.push(`${say}: is not on the way`);
    }
    report(bad, tally); expect(bad).toEqual([]); expect(tally.back).toBeGreaterThan(20);
  }, 600000);
  it('whoever is put in the nearest legal space, or teleports, is on their feet in one, and never in the Chasm or upon somebody (1321, 1355, 13052)', () => {
    const bad: string[] = [], tally: Record<string, number> = {};
    for (let seed = 1; seed <= N / 2; seed++) {
      const r = dice(seed + 130000), { t, name } = crowd(seed, r), m = t.s.map, l = t.s.units.filter(on); if (l.length < 2) continue;
      const u = l[r(l.length)], v = l.filter((x) => x.id !== u.id)[r(l.length - 1)], ent = `${ID}p${n++}`, x = v.sq % m.w, y = (v.sq / m.w) | 0, k = Math.max(1, u.sz); if (x + k > m.w || y + k > m.h) continue;
      // Put into the space of another, as by a change that leaves no room.
      t.set((s) => { Object.assign(s.units[u.id], { sq: v.sq, z: v.z }); moved(s); });
      const was = t.s; C.addProg(`${ent}#do`, ent, [{ op: 'place', who: 'self' } as unknown as Op]); t.ev = [];
      t.run((g) => g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: u.id, own: u.id, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
      const now = t.u(u.id), say = `${name} seed ${seed}: Size ${u.sz} out of ${xy(m, v.sq)} to ${xy(m, now.sq)}`; let best = 1e9;
      for (let c = 0; c < m.w * m.h; c++) { const f = foot(m, c, u.sz); if (f && holds(m, f) && !f.some((z) => pit(m, z)) && free(was, f, u)) best = Math.min(best, far(m.w, v.sq, c)); }
      tally.put = (tally.put ?? 0) + 1;
      if (far(m.w, v.sq, now.sq) !== best) bad.push(`${say}: ${far(m.w, v.sq, now.sq)}" off, and not ${best}"`);
      if (t.evs('fall').length || (now.hp !== u.hp && !t.evs('damage').length)) bad.push(`${say}: fell, ${t.ev.map((e) => e.t).join()}`);
      bad.push(...sane(t).map((z) => `${say}: ${z}`));
    }
    report(bad, tally); expect(bad).toEqual([]);
  }, 600000);
  it('a fall whose square is taken ends on the nearest legal point below its origin, and on level ground only as R-336 allows (1417)', () => { if (process.env.FALLS_OUT) console.log(beyond.join('\n')); expect(beyond).toEqual([]); });
  it('the Push action against somebody Large on a raised place, with two beneath: they are not carried farther than the nearest legal point (1731, 1417, R-336)', () => {
    const bad: string[] = []; let tried = 0, straight = 0;
    for (const [name, map] of maps) for (let q = 0; q < map.w * map.h && tried < 40; q++) for (const d of [0, 2, 4, 6]) {
      // The Large one stands at the rim, 2" up. One step leaves it half over, and the second is the fall.
      const a = to(map, q, 2, d), over = a < 0 ? -1 : to(map, a, 2, d), back = to(map, q, 2, (d + 4) & 7); if (over < 0 || back < 0) continue;
      const f = foot(map, q, 2)!, low = foot(map, over, 2)!, half = foot(map, a, 2)!, behind = foot(map, back, 2)!.filter((c) => !f.includes(c));
      if (!f.concat(behind).every((c) => map.type[c] < 2 && map.elev[c] === 2) || !low.every((c) => map.type[c] < 2 && map.elev[c] === 0) || half.some((c) => map.tags[c] & TAG.stair)) continue;
      const t = table({ rows: ['.'], who: { A: hero({ plain: [30, 0, 0, 0], ap: 3 }), B: { m: 'mon.dire-bear' }, D: hero(), E: hero() }, seed: q + 1 } as never); t.stop = true;
      t.set((s) => { s.map = { ...map, id: `${ID}${n++}` }; s.terrKey = s.map.id; for (const [k, c] of [['A', behind[0]], ['B', q], ['D', low[1]], ['E', low[2]]] as const) { const u = s.units[t.id(k)]; u.at = 'in'; u.sq = c; u.z = map.elev[c]; } moved(s); });
      const b = t.u('B'), w = lands(t.s, b, over, 2); if (w.under || !w.l.length) continue;
      tried++; t.start('A'); if (t.no('push', 'B')) continue;
      const was = t.s;
      t.stop = false; t.ev = []; t.act('push', 'B');
      const e = t.evs('fall')[0] as unknown as { sq: number } | undefined; if (!e) continue;
      // Difficult Terrain can use up the 2" of the straight way before the edge (1385), so that only the way over another edge is left (1369). The fall is judged from where it begins.
      const f1 = t.evs('forced')[0] as unknown as { sq: number; dir: number }; let off = f1.sq; while (off >= 0 && foot(map, off, 2)!.some((c) => map.elev[c] === 2)) off = to(map, off, 2, f1.dir);
      if (off < 0) { bad.push(`${name}: from ${xy(map, q)}@2 toward ${f1.dir}: no edge there`); continue; }
      if (off === over) straight++;
      const l = lands(was, b, off, 2).l, got = far(map.w, off, e.sq), want = far(map.w, off, l[0]);
      if (got > want || !l.includes(e.sq)) bad.push(`${name}: from ${xy(map, q)}@2 toward ${f1.dir} over ${xy(map, off)}, to ${xy(map, e.sq)}, ${got}" off, and not ${want}"`);
    }
    if (process.env.FALLS_OUT) console.log('push', tried, straight, bad.length, bad.slice(0, 12).join('\n')); expect(tried).toBeGreaterThan(5); expect(straight).toBeGreaterThan(tried / 2); expect(bad).toEqual([]);
  }, 600000);
});
