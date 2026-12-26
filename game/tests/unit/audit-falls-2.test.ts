// Every fall, whatever caused it, on the maps of the 36 scenarios: Pushes, Pulls, and Slides in all eight directions, Jumps, Teleportation into the air, and ground that gives way.
// The oracle reads the numbers of the map and compares the whole set of landings that is offered, not only the one that is taken. The numbers are lines of the manuscript.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { OPS } from '../../src/engine/core.ts';
import { ctx } from '../../src/engine/flow.ts';
import { moved } from '../../src/engine/query.ts';
import { teleSquares } from '../../src/engine/move.ts';
import { G2, cells, on } from '../../src/engine/space.ts';
import { TAG, type MapData, type Op, type PathStep, type RuleSpec, type State, type Unit } from '../../src/engine/types.ts';
import { deal, loadArena, start } from '../../tools/arena.ts';

const ID = 'fx.audit-falls-2.';
let n = 0;
type One = Record<string, unknown>;
type Land = Pick<MapData, 'w' | 'h' | 'type' | 'tags' | 'elev'>;
const land = (s: State): Land => { const g = G2(s); return { w: s.map.w, h: s.map.h, type: g.type, tags: g.tags, elev: g.elev } as unknown as Land; };
const maps: [string, MapData][] = [];
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 0, hp: 60, ...x });
const dice = (seed: number): ((k: number) => number) => { let x = seed * 2654435761 >>> 0 || 1; return (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; }; };
const DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [-1, -1, 0, 1, 1, 1, 0, -1];

const foot = (m: Land, q: number, sz: number): number[] | null => { const k = Math.max(1, sz), x = q % m.w, y = (q / m.w) | 0; return q < 0 || x + k > m.w || y + k > m.h ? null : Array.from({ length: k * k }, (_, i) => q + (i % k) + ((i / k) | 0) * m.w); };
const pit = (m: Land, c: number): boolean => !!(m.tags[c] & TAG.pit);
const top = (m: Land, l: number[]): number => Math.max(...l.map((c) => m.elev[c]));
/** 627, 945, and 1321: one surface, or a stair with a step of 1", and nothing Impassable or Blocking. The floor of a pit holds whoever is wholly on it. */
const holds = (m: Land, l: number[]): boolean => {
  const lo = Math.min(...l.map((c) => m.elev[c])), hi = top(m, l);
  if (l.every((c) => pit(m, c))) return lo === hi;
  return l.every((c) => m.type[c] < 2) && (lo === hi || (hi - lo === 1 && l.some((c) => m.tags[c] & TAG.stair)));
};
const free = (s: State, l: number[], u: Unit): boolean => !s.units.some((v) => v.id !== u.id && on(v) && cells(s, v).some((c) => l.includes(c)));
const far = (w: number, a: number, b: number): number => { const x = Math.abs(a % w - b % w), y = Math.abs(((a / w) | 0) - ((b / w) | 0)); return Math.max(x, y) + Math.min(x, y) / 2; };
const xy = (m: Land, q: number): string => `${q % m.w},${(q / m.w) | 0}`;
/**
 * 1417 and R-336: directly below, or else every nearest legal point below. Points level with the origin count only where a part of the footprint is over ground at that height
 * already, or where nothing lower is left, and then no pit is taken where ground is as near.
 */
const lands = (s: State, u: Unit, q: number, z: number): number[] => {
  const m = land(s), here = foot(m, q, u.sz), even = !!here && here.some((c) => !pit(m, c) && m.elev[c] >= z);
  if (here && holds(m, here) && free(s, here, u) && (top(m, here) <= z || here.every((c) => pit(m, c)))) return [q];
  for (const level of even ? [true] : [false, true]) {
    let best = 1e9, out: number[] = [];
    for (let c = 0; c < m.w * m.h; c++) {
      const l = foot(m, c, u.sz), d = far(m.w, q, c);
      if (!l || d > best || !holds(m, l) || !(top(m, l) < z || (top(m, l) === z && (level || l.every((x) => pit(m, x))))) || !free(s, l, u)) continue;
      if (d < best) { best = d; out = []; }
      out.push(c);
    }
    const dry = out.filter((c) => !foot(m, c, u.sz)!.some((x) => pit(m, x)));
    if (out.length) return dry.length ? dry : out;
  }
  return [];
};

/** What the falls of this file did, by kind: FAR is farther than the nearest point, FEW leaves out points that are as near, and OTHER is anything else. */
const bad: Record<'FAR' | 'FEW' | 'OTHER', string[]> = { FAR: [], FEW: [], OTHER: [] }, tally: Record<string, number> = {};
const add = (k: string): void => { tally[k] = (tally[k] ?? 0) + 1; };
let say = '';
const real = OPS.fall;
beforeAll(async () => {
  const { db } = await loadArena(), seen = new Set<string>();
  for (let seed = 1; seen.size < 36 && seed < 400; seed++) { const d = deal(db, seed); if (d.theme || seen.has(d.opts.scenario)) continue; seen.add(d.opts.scenario); maps.push([d.opts.scenario, start(d).map]); }
  await ready();
  OPS.fall = (g, f) => {
    const s = g.s, a = f.v, u = s.units[a.u], first = f.step === 0 && on(u), want = first ? lands(s, u, a.sq, a.z) : [], m = land(s);
    real(g, f);
    if (!first) return;
    const got = [...(a.places as number[])].sort((x, y) => x - y), l = [...want].sort((x, y) => x - y), show = (x: number[]): string => x.slice(0, 9).map((c) => `${xy(m, c)}@${top(m, foot(m, c, u.sz)!)}`).join(' ');
    if (!l.length) { add('nothing below'); return; }
    add(l[0] === a.sq ? 'under' : 'beside');
    if (String(got) === String(l)) return;
    const text = `${say}: Size ${u.sz} falls from ${xy(m, a.sq)}@${a.z} to ${show(got)}, and not ${show(l)}`;
    bad[got.length && far(m.w, a.sq, got[0]) > far(m.w, a.sq, l[0]) ? 'FAR' : got.length && got.every((c) => l.includes(c)) ? 'FEW' : 'OTHER'].push(text);
  };
}, 300000);
afterAll(() => { OPS.fall = real; if (process.env.FALLS_OUT) console.log(JSON.stringify(tally), Object.entries(bad).map(([k, l]) => `\n${k} ${l.length}\n${l.slice(0, 15).join('\n')}`).join('')); });

/** One of the maps with nine Heroes and a Monster on it, most of them near an edge. A can fly. */
const crowd = (seed: number, r: (k: number) => number): { t: Table; name: string } => {
  const [name, map] = maps[seed % maps.length], who: Record<string, One> = {};
  for (let i = 0; i < 9; i++) who[String.fromCharCode(65 + i)] = hero({ side: i % 2, ...(i ? {} : { rules: [rule('Wings', { mods: [{ q: 'fly', v: 40 }] })] }) });
  who.M = { m: 'mon.dire-bear', hp: 60 };
  const t = table({ rows: ['.'], who, seed } as never), w = map.w, edge: number[] = [], all: number[] = [];
  for (let c = 0; c < w * map.h; c++) { if (map.type[c] > 1) continue; all.push(c); if ([0, 2, 4, 6].some((d) => { const x = c % w + DX[d], y = ((c / w) | 0) + DY[d], q = y * w + x; return x >= 0 && y >= 0 && x < w && y < map.h && (map.elev[q] < map.elev[c] || pit(map, q)); })) edge.push(c); }
  t.set((s) => {
    s.map = { ...map, id: `${ID}${n++}` }; s.terrKey = s.map.id;
    const heart = edge.length ? edge[r(edge.length)] : all[r(all.length)], near = all.filter((c) => far(w, c, heart) <= 5);
    for (const u of s.units) { u.at = 'off' as never; u.sq = -1; if (u.kind === 'hero') u.sz = (1 + r(3)) as never; }
    for (const u of s.units) for (let i = 0; i < 80 && !on(u); i++) { const p = i < 60 ? near : all, q = p[r(p.length)], l = foot(map, q, u.sz); if (l && holds(map, l) && !l.some((c) => pit(map, c)) && free(s, l, u)) { u.at = 'in'; u.sq = q; u.z = top(map, l); moved(s); } }
  });
  return { t, name };
};
/** After whatever happened: nobody shares a square, hangs in the air, or stands badly. */
const sane = (t: Table, part = false): string[] => {
  const s = t.s, m = land(s), out: string[] = [], taken = new Map<number, number>();
  for (const u of s.units) if (on(u)) {
    const l = foot(m, u.sq, u.sz); if (!l) { out.push(`${u.name} is off the board`); continue; }
    if ((!part && !holds(m, l)) || u.z !== top(m, l)) out.push(`${u.name} (Size ${u.sz}) stands badly at ${xy(m, u.sq)}, height ${u.z} over ${l.map((c) => `${m.elev[c]}${pit(m, c) ? 'o' : ''}`).join()}`);
    for (const c of l) { if (taken.has(c)) out.push(`${u.name} shares ${xy(m, c)}`); taken.set(c, u.id); }
  }
  return out;
};
const to = (m: Land, q: number, d: number): number => { const x = q % m.w + DX[d], y = ((q / m.w) | 0) + DY[d]; return x < 0 || y < 0 || x >= m.w || y >= m.h ? -1 : y * m.w + x; };
const prone = (u: Unit): boolean => u.cond.some((c) => c.c === 'prone');
/** The loss of a fall is 1 HP for each full inch beyond the first (1419), whoever falls is Prone, and nobody comes down without a fall. */
const after = (t: Table, was: State, down = false): string[] => {
  const out: string[] = [], m = land(t.s), falls = t.evs('fall') as unknown as { u: number; from: number; to: number; n: number; sq: number }[];
  for (const e of falls) {
    const u = t.u(e.u), gone = !on(u), own = foot(m, e.sq, u.sz)!.some((c) => t.s.map.features[G2(t.s).feat[c]]?.fall);
    if (e.to > e.from) out.push(`${u.name} fell upward`);
    if (!own && e.n !== Math.max(0, e.from - e.to - 1)) out.push(`${u.name} fell ${e.from - e.to}" and lost ${e.n}`);
    if (!gone && !own && !prone(u) && !cells(t.s, u).some((c) => m.tags[c] & TAG.deep)) out.push(`${u.name} is not Prone`);
  }
  // Along stairs the height changes by steps, and a Jump that is made may lead down.
  const stair = (q: number, u: Unit): boolean => foot(m, q, u.sz)!.some((c) => m.tags[c] & TAG.stair);
  if (!down) for (const u of t.s.units) { const v = was.units[u.id]; if (!on(u) || !on(v) || u.z === v.z || falls.some((e) => e.u === u.id)) continue; const way = t.evs('forced').filter((e) => e.u === u.id).flatMap((e) => (e as unknown as { path: number[] }).path); if (![v.sq, u.sq, ...way].some((q) => stair(q, u))) out.push(`${u.name} went from height ${v.z} to ${u.z} without a fall`); }
  return out;
};
const N = Number(process.env.FALLS_N ?? 720);
const each = (salt: number, times: number, f: (t: Table, r: (k: number) => number, u: Unit, l: Unit[]) => boolean, down = false, part = false): string[] => {
  const out: string[] = [];
  for (let seed = 1; seed <= N; seed++) {
    const r = dice(seed + salt), { t, name } = crowd(seed, r);
    for (let k = 0; k < times; k++) {
      const l = t.s.units.filter(on); if (l.length < 3) break;
      const u = l[r(l.length)], was = t.s; say = `${name} seed ${seed}.${k}: ${u.name} from ${xy(land(was), u.sq)}@${u.z}`; t.ev = [];
      if (!f(t, r, u, l)) continue;
      out.push(...[...after(t, was, down), ...sane(t, part)].map((x) => `${say}: ${x}`));
      if (out.length > 200) return out;
    }
  }
  if (process.env.FALLS_OUT) console.log(salt, out.length, `\n${out.slice(0, 25).join('\n')}`);
  return out;
};

describe('on the maps of the 36 scenarios', () => {
  it('Slides in all eight directions: everybody ends on ground that holds them, or falls (1337, 1365, 1371, 1377, 1419)', () => {
    expect(each(210000, 6, (t, r, u) => { const dir = r(8), d = 1 + r(6); say += `, Slide ${d}" toward ${dir}`; t.run((g) => g.push('forced', { u: u.id, k: 'slide', d, by: -1, sid: -1, dir })); return true; })).toEqual([]);
  }, 600000);
  it('Pushes and Pulls by a player, who chooses the way and the landing (1361, 1363, 1369, 1417)', () => {
    expect(each(230000, 6, (t, r, u, l) => { const by = l.filter((x) => x.id !== u.id)[r(l.length - 1)], k = r(3) ? 'push' : 'pull', d = 1 + r(5); say += `, ${k} ${d}" by ${by.name}`; t.run((g) => g.push('forced', { u: u.id, k, d, by: by.id, from: by.id, sid: -1 })); return true; })).toEqual([]);
  }, 600000);
  it('ground that rises and gives way under a crowd: everybody on it falls straight down (1413, 1417)', () => {
    expect(each(250000, 2, (t, r, u) => {
      if (cells(t.s, u).some((c) => G2(t.s).tags[c] & TAG.stair)) return false;
      const ent = `${ID}p${n++}`, up = 2 + r(4), size = r(3), say0 = say; say = `${say0}, ground up ${up}", burst ${size}`;
      const at = size ? { shape: { burst: size } } : {};
      for (const h of [up, 0]) C.addProg(`${ent}#${h}`, ent, [{ op: 'terrain', at: 'self', ...at, h } as unknown as Op]);
      for (const h of [up, 0]) t.run((g) => g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: u.id, own: u.id, ent }), ps: [{ p: `${ent}#${h}`, i: 0 }] }));
      return true;
      // Whoever still has a part of their space on the higher ground is held by it.
    }, false, true)).toEqual([]);
  }, 600000);
  it('a flier who teleports into the air above a crowd or an edge, and cannot stay there, falls (1325, 1355)', () => {
    const more: string[] = []; let air = 0; const bad = each(270000, 3, (t, r) => {
      const u = t.u('A'); if (!on(u)) return false;
      // The places that a player is offered, those above a pit first.
      const m = land(t.s), l = teleSquares(t.s, u, { d: 28, los: false, air: true }), odd = l.filter((q) => foot(m, q, u.sz)!.some((c) => pit(m, c))), p = odd.length ? odd : l;
      if (!p.length) return false;
      const q = p[r(p.length)]; say += `, A to ${xy(m, q)}`; t.run((g) => g.push('place', { u: u.id, sq: q, by: u.id, k: 'teleport' })); if (odd.length) { air++; if (on(t.u('A')) && !t.evs('fall').length) more.push(`${say}: stayed in the air`); } return true;
    }, true); expect([...bad, ...more]).toEqual([]); expect(air).toBeGreaterThan(10);
  }, 600000);
  it('a Jump, failed or not, ends on its line, never higher than 1" and never in the pit, and a lower end is a fall (1405, 1407, R-258)', () => {
    const more: string[] = []; let failed = 0;
    const l = each(290000, 5, (t, r, u) => {
      const m = land(t.s), dir = r(8), x = u.sq % m.w, y = (u.sq / m.w) | 0, way: number[] = [u.sq];
      if (u.kind !== 'hero' || prone(u)) return false;
      for (let i = 1; i <= 1 + r(4); i++) { const a = x + DX[dir] * i, b = y + DY[dir] * i; if (a < 0 || b < 0 || !foot(m, b * m.w + a, u.sz)) break; way.push(b * m.w + a); }
      const q = way[way.length - 1], f = foot(m, q, u.sz)!; if (way.length < 2 || !holds(m, f) || f.some((c) => pit(m, c)) || !free(t.s, f, u) || top(m, f) > u.z + 1) return false;
      t.run((g) => g.push('move', { u: u.id, mode: 'walk', path: [[q, 'j']] as PathStep[], max: 40 }));
      const v = t.u(u.id), e = t.evs('move.end')[0] as { why?: string } | undefined; say += `, Jump to ${xy(m, q)}: ${e?.why ?? 'made'}`;
      if (e?.why === 'Jump failed') { failed++; if (on(v) && !t.evs('forced').length && !way.slice(0, -1).includes(v.sq)) more.push(`${say}: ended at ${xy(m, v.sq)}`); if (on(v) && !prone(v) && !cells(t.s, v).some((c) => m.tags[c] & TAG.deep)) more.push(`${say}: not Prone`); }
      if (on(v) && cells(t.s, v).some((c) => pit(m, c))) more.push(`${say}: in the pit`);
      if (e?.why === 'Jump failed' && on(v) && v.z < u.z && !t.evs('fall').some((x) => x.u === u.id)) more.push(`${say}: lower without a fall`);
      return true;
    }, true);
    if (process.env.FALLS_OUT) console.log('jumps', failed, more.length, more.slice(0, 20).join('\n'));
    expect([...l, ...more]).toEqual([]); expect(failed).toBeGreaterThan(100);
  }, 600000);
  it('none of those falls ends anywhere but on a legal point (1417)', () => { expect(tally.beside).toBeGreaterThan(20); expect(bad.OTHER).toEqual([]); });
  it('each of them ends on the nearest legal point below, and on level ground only as R-336 allows (1417)', () => expect(bad.FAR).toEqual([]));
  it('and all points that are equally near are offered, whatever their height (1417, R-336)', () => expect(bad.FEW).toEqual([]));
  it('the Chasm Crossing: whoever can Fly or Climb and is carried into the Chasm is caught, Prone, on the nearest Ledge that holds them, for 1 AP or as a Monster, and nobody else is (13052, 13054)', () => {
    const map = maps.find(([k]) => k === 'scn.undermarches-2')![1], out: string[] = [], seen: Record<string, number> = {};
    const ledge = (c: number): boolean => !!map.features[map.feat[c]]?.sem?.includes('ledge'), rim = Array.from({ length: map.w * map.h }, (_, c) => c).filter((c) => map.type[c] < 2 && !pit(map, c));
    for (const [kind, sz] of [['flier', 1], ['flier', 2], ['climber', 1], ['climber', 2], ['spent', 1], ['walker', 1], ['mon', 1], ['mon', 2]] as const) for (let seed = 1; seed <= 20; seed++) {
      const r = dice(seed + 310000), mods = kind === 'walker' ? [] : [{ q: kind === 'flier' || kind === 'spent' ? 'fly' : 'climb', v: 5 }], w = rule('Limbs', { mods } as never);
      const t = table({ rows: ['.'], who: { A: kind === 'mon' ? { m: 'mon.dire-bear', hp: 60, rules: [w] } : hero({ ap: kind === 'spent' ? 0 : 2, rules: [w] }), B: hero({ side: 1 }) }, seed } as never);
      const spots = rim.flatMap((c) => [0, 2, 4, 6].map((d) => ({ c, d, q: c + DX[d] + DY[d] * map.w }))).filter(({ c, q }) => { const f = foot(map, c, sz), g = foot(map, q, sz); return f && g && holds(map, f) && !f.some((x) => pit(map, x)) && g.some((x) => pit(map, x)) && !g.some((x) => map.type[x] === 3) && g.every((x) => map.elev[x] <= map.elev[c]) && !g.some((x) => !pit(map, x) && !f.includes(x)); });
      if (!spots.length) continue;
      const p = spots[r(spots.length)]; t.set((s) => { s.map = { ...map, id: `${ID}${n++}` }; s.terrKey = s.map.id; const u = s.units[t.id('A')]; u.sz = sz as never; u.at = 'in'; u.sq = p.c; u.z = map.elev[p.c]; s.units[t.id('B')].at = 'off' as never; s.units[t.id('B')].sq = -1; moved(s); });
      const was = t.s, ap = t.u('A').ap; t.ev = []; t.say('yes', 'Spend 1 AP'); t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d: 3, by: -1, sid: -1, dir: p.d }));
      const u = t.u('A'), text = `${kind} Size ${sz} seed ${seed} from ${xy(map, p.c)} toward ${p.d}`, over = foot(map, p.q, sz)!, room = Array.from({ length: map.w * map.h }, (_, c) => c).filter((c) => { const f = foot(map, c, sz); return f && f.every(ledge) && holds(map, f) && free(was, f, was.units[t.id('A')]); });
      if (!t.evs('fall').length || !over.length) { seen.none = (seen.none ?? 0) + 1; continue; }
      const key = `${kind}${sz}${room.length ? '' : ' without a Ledge'}: ${on(u) ? (cells(t.s, u).every(ledge) ? 'Ledge' : cells(t.s, u).some((c) => pit(map, c)) ? 'IN THE CHASM' : 'ground') : u.at}`; seen[key] = (seen[key] ?? 0) + 1;
      if (on(u) && cells(t.s, u).some((c) => pit(map, c))) out.push(`${text}: is in the Chasm`);
      const caught = kind !== 'walker' && kind !== 'spent';
      if (caught !== on(u)) { out.push(`${text}: ${on(u) ? 'is in play' : 'is gone'}`); continue; }
      if (!caught) continue;
      // No Ledge is wide enough for a Large one: they are Prone in the nearest legal space beside the Chasm (R-338).
      if (!room.length) {
        if (!prone(u)) out.push(`${text}: not Prone`);
        const down = t.evs('fall')[0] as unknown as { sq: number }, dry = Array.from({ length: map.w * map.h }, (_, c) => c).filter((c) => { const f = foot(map, c, sz); return f && holds(map, f) && !f.some((x) => pit(map, x)) && free(was, f, was.units[t.id('A')]); }), least = Math.min(...dry.map((c) => far(map.w, down.sq, c)));
        if (cells(t.s, u).some((c) => pit(map, c)) || far(map.w, down.sq, u.sq) !== least) out.push(`${text}: at ${xy(map, u.sq)}, ${far(map.w, down.sq, u.sq)}" off, and not ${least}"`);
        if (kind !== 'mon' && u.ap !== ap - 1) out.push(`${text}: ${u.ap} AP of ${ap}`);
        continue;
      }
      if (!cells(t.s, u).every(ledge) || !prone(u)) out.push(`${text}: at ${xy(map, u.sq)}, ${prone(u) ? '' : 'not '}Prone`);
      if (kind !== 'mon' && u.ap !== ap - 1) out.push(`${text}: ${u.ap} AP of ${ap}`);
      const fall = t.evs('fall')[0] as unknown as { sq: number }, best = Math.min(...room.map((c) => far(map.w, fall.sq, c))); if (far(map.w, fall.sq, u.sq) !== best) out.push(`${text}: ${far(map.w, fall.sq, u.sq)}" off, and not ${best}"`);
    }
    if (process.env.FALLS_OUT) console.log(JSON.stringify(seen), out.slice(0, 20).join('\n')); expect(out).toEqual([]);
  }, 600000);
  it('the Push action at every edge of the maps, with somebody at its foot: the pusher may choose each of the nearest points below, the lower ones too (1417, 1731)', () => {
    const out: string[] = []; let tried = 0;
    for (const [name, map] of maps) for (let q = 0; q < map.w * map.h; q++) for (let d = 0; d < 8; d++) {
      const over = to(map, q, d), back = to(map, q, (d + 4) & 7); if (over < 0 || back < 0) continue;
      if ([q, back, over].some((c) => map.type[c] > 1 || pit(map, c)) || Math.abs(map.elev[back] - map.elev[q]) > 1 || map.elev[over] > map.elev[q] - 2 || [q, over].some((c) => map.tags[c] & TAG.stair)) continue;
      // Only edges where the nearest points below differ in height.
      const near = [0, 2, 4, 6].map((x) => to(map, over, x)).filter((c) => c >= 0 && map.type[c] < 2 && map.elev[c] < map.elev[q]); if (new Set(near.map((c) => map.elev[c])).size < 2) continue;
      const t = table({ rows: ['.'], who: { A: hero({ plain: [30, 0, 0, 0], ap: 3 }), B: hero({ side: 1 }), D: hero() }, seed: q + 1 } as never); t.stop = true;
      t.set((s) => { s.map = { ...map, id: `${ID}${n++}` }; s.terrKey = s.map.id; for (const [k, c] of [['A', back], ['B', q], ['D', over]] as const) { const u = s.units[t.id(k)]; u.at = 'in'; u.sq = c; u.z = map.elev[c]; } moved(s); });
      const want = lands(t.s, t.u('B'), over, map.elev[q]); t.start('A'); if (t.no('push', 'B')) continue;
      const act = t.act('push', 'B'), o = act.s.ask?.options.filter((x) => x.sq !== undefined).map((x) => x.sq!) ?? []; if (!want.some((c) => o.includes(c)) && !act.evs('fall').some((e) => want.includes(e.sq as number))) continue; tried++;
      const miss = want.filter((c) => !o.includes(c)); if (miss.length && !(o.length === 0 && want.length === 1)) out.push(`${name}: B from ${xy(map, q)}@${map.elev[q]} over ${xy(map, over)}: ${miss.map((c) => `${xy(map, c)}@${map.elev[c]}`).join(' ')} not offered, but ${o.map((c) => `${xy(map, c)}@${map.elev[c]}`).join(' ') || act.evs('fall').map((e) => xy(map, e.sq as number)).join()}`);
    }
    if (process.env.FALLS_OUT) console.log('edges', tried, out.length, `\n${out.slice(0, 14).join('\n')}`); expect(tried).toBeGreaterThan(5); expect(out).toEqual([]);
  }, 600000);
});
