// Falls on the maps of the 36 scenarios once more, after R-336, R-338, and R-339: every edge for Sizes 1 to 3 in a crowd, each landing that a player may choose, the die, the whole
// Chasm, and Large combatants whom a part of the ground still holds. The oracle reads the numbers of the map alone, and the numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { emptyOcc, fallPlaces, gridOf } from '../../src/engine/geom.ts';
import { ctx } from '../../src/engine/flow.ts';
import { moved } from '../../src/engine/query.ts';
import { cells, on } from '../../src/engine/space.ts';
import { TAG, type MapData, type RuleSpec, type SizeCode, type State, type Unit } from '../../src/engine/types.ts';
import { deal, loadArena, start } from '../../tools/arena.ts';

const ID = 'fx.audit-falls-3.';
let n = 0;
type One = Record<string, unknown>;
const maps: [string, MapData][] = [];
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 0, hp: 40, ...x });
const dice = (seed: number): ((k: number) => number) => { let x = seed * 2654435761 >>> 0 || 1; return (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; }; };
const DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [-1, -1, 0, 1, 1, 1, 0, -1];

const foot = (m: MapData, q: number, sz: number): number[] | null => { const x = q % m.w, y = (q / m.w) | 0; return q < 0 || x + sz > m.w || y + sz > m.h ? null : Array.from({ length: sz * sz }, (_, i) => q + (i % sz) + ((i / sz) | 0) * m.w); };
const pit = (m: MapData, c: number): boolean => !!(m.tags[c] & TAG.pit);
const top = (m: MapData, l: number[]): number => Math.max(...l.map((c) => m.elev[c]));
/** 627, 945, and 1321: one surface, or a stair with a step of 1", and nothing Impassable or Blocking. The floor of a pit holds whoever is wholly on it. */
const holds = (m: MapData, l: number[]): boolean => {
  const lo = Math.min(...l.map((c) => m.elev[c])), hi = top(m, l);
  if (l.every((c) => pit(m, c))) return lo === hi;
  return l.every((c) => m.type[c] < 2) && (lo === hi || (hi - lo === 1 && l.some((c) => m.tags[c] & TAG.stair)));
};
const far = (w: number, a: number, b: number): number => { const x = Math.abs(a % w - b % w), y = Math.abs(((a / w) | 0) - ((b / w) | 0)); return Math.max(x, y) + Math.min(x, y) / 2; };
const xy = (m: MapData, q: number): string => `${q % m.w},${(q / m.w) | 0}`;
const to = (m: MapData, q: number, sz: number, d: number): number => { const x = q % m.w + DX[d], y = ((q / m.w) | 0) + DY[d]; return x < 0 || y < 0 || x + sz > m.w || y + sz > m.h ? -1 : y * m.w + x; };
const sorted = (l: number[]): string => String([...l].sort((a, b) => a - b));
/** The nearest legal points below (1417), of all heights (R-336). Level ground counts only where a part of the footprint is over ground at that height, or where nothing lower is left. */
const lands = (m: MapData, taken: Set<number>, sz: number, q: number, z: number): number[] => {
  const here = foot(m, q, sz), even = !!here && here.some((c) => !pit(m, c) && m.elev[c] >= z), clear = (l: number[]): boolean => !l.some((c) => taken.has(c));
  if (here && holds(m, here) && clear(here) && (top(m, here) <= z || here.every((c) => pit(m, c)))) return [q];
  for (const level of even ? [true] : [false, true]) {
    let best = 1e9, out: number[] = [];
    for (let c = 0; c < m.w * m.h; c++) {
      const d = far(m.w, q, c); if (d > best) continue;
      const l = foot(m, c, sz); if (!l || !holds(m, l) || !clear(l) || !(top(m, l) < z || l.every((x) => pit(m, x)) || (level && top(m, l) === z))) continue;
      if (d < best) { best = d; out = []; }
      out.push(c);
    }
    if (out.length) return out;
  }
  return [];
};
const prone = (u: Unit): boolean => u.cond.some((c) => c.c === 'prone');
const wet = (t: Table, u: Unit): boolean => cells(t.s, u).some((c) => t.s.map.tags[c] & TAG.deep);
/** The combatants on this map, each at a square, with a Size. Whoever is not named is off the board. */
const put = (map: MapData, who: Record<string, One>, at: Record<string, [q: number, sz: number]>, seed = 1): Table => {
  const t = table({ rows: ['.'], who, seed } as never);
  t.set((s) => { s.map = { ...map, id: `${ID}${n++}` }; s.terrKey = s.map.id; for (const k in who) { const u = s.units[t.id(k)], p = at[k]; if (!p) { u.at = 'off' as never; u.sq = -1; continue; } u.at = 'in'; u.sq = p[0]; u.sz = p[1] as SizeCode; u.z = top(map, foot(map, p[0], p[1])!); } moved(s); });
  t.ev = []; return t;
};
interface Edge { stand: number; q: number; over: number; d: number; z: number }
/** Every step over an edge: the last position that a part of the ground holds, the one beyond, the direction, the height, and where somebody of this Size stood before (627, 1377). */
const edges = (m: MapData, sz: number): Edge[] => {
  const out: Edge[] = [], stood = (q: number): boolean => { const f = foot(m, q, sz)!; return holds(m, f) && !f.some((c) => pit(m, c)); }, open = (q: number): boolean => foot(m, q, sz)!.every((c) => pit(m, c) || m.type[c] < 2);
  for (let q = 0; q < m.w * m.h; q++) {
    const f = foot(m, q, sz); if (!f || !open(q) || f.every((c) => pit(m, c))) continue;
    const z = Math.max(...f.filter((c) => !pit(m, c)).map((c) => m.elev[c]));
    for (let d = 0; d < 8; d++) {
      const over = to(m, q, sz, d); if (over < 0 || !foot(m, over, sz)!.every((c) => pit(m, c) || (m.type[c] < 2 && m.elev[c] < z))) continue;
      let stand = q; for (let i = 0; i < sz && stand >= 0 && open(stand) && !stood(stand); i++) stand = to(m, stand, sz, (d + 4) & 7);
      if (stand >= 0 && open(stand) && stood(stand) && top(m, foot(m, stand, sz)!) === z) out.push({ stand, q, over, d, z });
    }
  }
  return out;
};

beforeAll(async () => {
  const { db } = await loadArena(), seen = new Set<string>();
  for (let seed = 1; seen.size < 36 && seed < 400; seed++) { const d = deal(db, seed); if (d.theme || seen.has(d.opts.scenario)) continue; seen.add(d.opts.scenario); maps.push([d.opts.scenario, start(d).map]); }
  await ready();
}, 300000);

describe('on the maps of the 36 scenarios', () => {
  it('over every edge, for Sizes 1 to 3 and with crowds at its foot, the landings are all the nearest legal points below (1417, 604, R-336)', () => {
    const bad: string[] = []; let tried = 0, taken = 0, ties = 0; expect(maps.length).toBe(36);
    for (const [name, m] of maps) { const g = gridOf(m), r = dice(name.length * 977 + m.w); for (const sz of [1, 2, 3]) for (const e of edges(m, sz)) for (let k = 0; k < 4; k++) {
      const o = emptyOcc(m.w, m.h), full = new Set<number>(), own = [...foot(m, e.q, sz)!, ...foot(m, e.stand, sz)!], reach: number[] = []; for (let c = 0; c < m.w * m.h; c++) if (far(m.w, c, e.over) <= 4 && !own.includes(c)) reach.push(c);
      for (let i = 0; i < k * 5; i++) { const c = reach[r(reach.length)]; if (m.type[c] < 2) { o.who[c] = 9; full.add(c); } }
      const want = lands(m, full, sz, e.over, e.z), got = fallPlaces(g, o, e.over, sz as SizeCode, e.z, 0).places; tried++; if (want[0] !== e.over) taken++; if (new Set(want.map((c) => top(m, foot(m, c, sz)!))).size > 1) ties++;
      // Where the Chasm and lower ground are equally near, either reading of R-336 lets the ground be offered, and only that is asked here.
      const dry = want.filter((c) => !foot(m, c, sz)!.some((x) => pit(m, x)));
      if (sorted(got) !== sorted(dry.length ? dry : want)) bad.push(`${name}: Size ${sz} from ${xy(m, e.q)}@${e.z} over ${xy(m, e.over)}: ${got.map((c) => xy(m, c)).join(' ')}, and not ${want.map((c) => xy(m, c)).join(' ')}`);
    } }
    if (process.env.FALLS_OUT) console.log('edges', tried, taken, ties, bad.length, bad.slice(0, 12).join('\n'));
    expect(bad).toEqual([]); expect(taken).toBeGreaterThan(1000); expect(ties).toBeGreaterThan(20);
  }, 600000);

  it('a player who Slides somebody over an edge, with somebody at its foot, gets each nearest point once, and the height, the HP, and Prone follow the one chosen (1417, 1419)', () => {
    const bad: string[] = []; let tried = 0, mixed = 0;
    for (const [name, m] of maps) for (const sz of [1, 2, 3]) {
      const l = edges(m, sz).filter((e) => e.z - top(m, foot(m, e.over, sz)!) > 1 && !foot(m, e.over, sz)!.some((c) => pit(m, c))), r = dice(sz * 31 + name.length), rows: typeof l = [], own = (e: (typeof l)[0]): number => foot(m, e.over, sz)!.find((c) => !foot(m, e.q, sz)!.includes(c))!;
      const two = (e: (typeof l)[0]): boolean => new Set(lands(m, new Set([own(e)]), sz, e.over, e.z).map((c) => top(m, foot(m, c, sz)!))).size > 1, odd = l.filter(two);
      for (let i = 0; i < 24 && odd.length; i++) rows.push(odd[r(odd.length)]); for (let i = 0; i < 8 && l.length; i++) rows.push(l[r(l.length)]);
      for (const e of rows) {
        const foe = own(e), by = Array.from({ length: m.w * m.h }, (_, c) => c).find((c) => m.type[c] < 2 && far(m.w, c, e.q) > 8 && !pit(m, c))!, want = lands(m, new Set([foe, by]), sz, e.over, e.z); if (want.some((c) => foot(m, c, sz)!.some((x) => pit(m, x)))) continue;
        const t = put(m, { A: hero(), B: hero({ side: 1 }), D: hero({ side: 1 }) }, { A: [by, 1], B: [e.stand, sz], D: [foe, 1] }, e.q + 1), was = t.s; t.stop = true;
        const go = (): void => { t.s = was; t.ev = []; t.run((g) => g.push('forced', { u: t.id('B'), k: 'slide', d: 6, by: t.id('A'), sid: -1, dir: e.d })); };
        go(); const say = `${name}: Size ${sz} from ${xy(m, e.stand)}@${e.z} toward ${e.d} over ${xy(m, e.over)}`, ask = t.s.ask?.point === 'pick' ? t.s.ask : null, over = ask?.options.filter((o) => o.label.includes('over the edge')) ?? [];
        // Whoever stands at the foot is in the way only when their body reaches the edge (948), and somebody else may be struck before the edge.
        // How far is a choice too (owner, D-322), so that the places below are among the ways offered.
        if (!over.length) continue;
        tried++; const opts = over.map((o) => ({ id: o.id, q: o.sq!, label: o.label }));
        if (sorted(opts.map((o) => o.q)) !== sorted(want)) { bad.push(`${say}: offered ${opts.map((o) => xy(m, o.q)).join(' ')}, and not ${want.map((c) => xy(m, c)).join(' ')}`); continue; }
        if (new Set(want.map((c) => top(m, foot(m, c, sz)!))).size > 1) mixed++;
        for (const o of opts) {
          go(); t.stop = false; if (o.id) t.answer(o.id); t.stop = true;
          const x = t.evs('fall')[0] as unknown as { sq: number; from: number; to: number; n: number } | undefined, z = top(m, foot(m, o.q, sz)!), loss = Math.max(0, e.z - z - 1), b = t.u('B');
          if (!x || x.sq !== o.q || x.to !== z || x.from !== e.z || x.n !== loss) bad.push(`${say} to ${xy(m, o.q)}: ${JSON.stringify(x)}`);
          if (o.label && !o.label.includes(`${e.z - z}" down`)) bad.push(`${say} to ${xy(m, o.q)}: is called ${o.label}`);
          if (!t.evs('forced').slice(1).length && !t.evs('hazard').length && (b.sq !== o.q || b.z !== z || b.hp !== 40 - loss)) bad.push(`${say} to ${xy(m, o.q)}: is at ${xy(m, b.sq)}@${b.z} with ${b.hp} HP`);
          if (!prone(b) && !wet(t, b)) bad.push(`${say} to ${xy(m, o.q)}: not Prone`);
        }
      }
    }
    if (process.env.FALLS_OUT) console.log('chosen', tried, mixed, bad.length, bad.slice(0, 12).join('\n'));
    expect(bad).toEqual([]); expect(tried).toBeGreaterThan(100); expect(mixed).toBeGreaterThan(20);
  }, 600000);

  it('where nobody controls the fall, the die may take each of them, the deeper ones too (1417, R-336)', () => {
    let tried = 0; const bad: string[] = [];
    for (const [name, m] of maps) for (const sz of [1, 2, 3]) {
      const spot = (e: { q: number; over: number }): number => foot(m, e.over, sz)!.find((c) => !foot(m, e.q, sz)!.includes(c))!;
      const e = edges(m, sz).find((x) => { if (foot(m, x.over, sz)!.some((c) => pit(m, c))) return false; const l = lands(m, new Set([spot(x)]), sz, x.over, x.z); return l.length < 7 && new Set(l.map((c) => top(m, foot(m, c, sz)!))).size > 1; }); if (!e) continue;
      const want = lands(m, new Set([spot(e)]), sz, e.over, e.z), seen = new Set<number>(); tried++;
      for (let seed = 1; seed <= 60; seed++) { const t = put(m, { B: hero(), D: hero({ side: 1 }) }, { B: [e.stand, sz], D: [spot(e), 1] }, seed); t.run((g) => g.push('fall', { u: t.id('B'), sq: e.over, z: e.z, by: -1 })); seen.add(t.evs('fall')[0].sq as number); }
      if (sorted([...seen]) !== sorted(want)) bad.push(`${name}: Size ${sz} over ${xy(m, e.over)}: ${[...seen].map((c) => xy(m, c)).join(' ')}, and not ${want.map((c) => xy(m, c)).join(' ')}`);
    }
    expect(bad).toEqual([]); expect(tried).toBeGreaterThan(5);
  }, 600000);

  it('the Chasm: whoever is caught lies on the nearest free Ledge, and whom none can hold beside the Chasm, for Sizes 1 to 3 and for a Hireling, with free and with occupied Ledges (13014, 13054, R-338)', () => {
    const m = maps.find(([k]) => k === 'scn.undermarches-2')![1], bad: string[] = [], seen: Record<string, number> = {}, ledge = (c: number): boolean => !!m.features[m.feat[c]]?.sem?.includes('ledge'), all = Array.from({ length: m.w * m.h }, (_, c) => c), planks = all.filter(ledge);
    expect(planks.length).toBeGreaterThan(2);
    for (const kind of ['hero', 'hireling', 'monster', 'acting'] as const) for (const sz of [1, 2, 3]) for (const full of [false, true]) {
      const r = dice(sz * 7 + kind.length), l = edges(m, sz).filter((e) => foot(m, e.over, sz)!.some((c) => pit(m, c)) && ![e.q, e.stand].some((q) => foot(m, q, sz)!.some(ledge)) && !(e.d & 1)); expect(l.length).toBeGreaterThan(0);
      for (let i = 0; i < 8; i++) {
        const e = l[r(l.length)], limbs = rule('Limbs', { mods: [{ q: i % 2 ? 'fly' : 'climb', v: 5 }] }), who: Record<string, One> = { A: kind === 'hero' ? hero({ ap: 2, rules: [limbs] }) : kind === 'hireling' ? { hire: 'hire.porter', ap: 2, hp: 20, rules: [limbs] } : { m: 'mon.dire-bear', hp: 40, rules: [limbs] }, B: hero({ side: 1 }) }, at: Record<string, [number, number]> = { A: [e.stand, sz] };
        if (full) planks.forEach((c, k) => { who[`P${k}`] = hero(); at[`P${k}`] = [c, 1]; });
        const t = put(m, who, at, i + 1), was = t.s, taken = new Set(full ? planks : []), ap = t.u('A').ap; t.say('yes', 'Spend 1 AP');
        t.run((g) => { if (kind === 'acting') { const u = g.s.units[t.id('A')]; u.acting = true as never; } g.push('forced', { u: t.id('A'), k: 'slide', d: 6, by: -1, sid: -1, dir: e.d }); });
        const u = t.u('A'), f = t.evs('fall')[0] as unknown as { sq: number } | undefined, say = `${kind} Size ${sz}${full ? ', Ledges full' : ''}, from ${xy(m, e.q)}@${e.z} toward ${e.d}`; if (!f || !foot(m, f.sq, sz)!.some((c) => pit(m, c))) { seen.other = (seen.other ?? 0) + 1; continue; }
        const can = (c: number, ok: (l: number[]) => boolean): boolean => { const h = foot(m, c, sz); return !!h && holds(m, h) && !h.some((x) => pit(m, x) || taken.has(x)) && ok(h); };
        const room = all.filter((c) => can(c, (h) => h.every(ledge))), goal = room.length ? room : all.filter((c) => can(c, () => true)), best = Math.min(...goal.map((c) => far(m.w, f.sq, c))), key = `${kind} ${sz} ${full ? 'full' : 'free'} ${room.length ? 'Ledge' : 'beside'}`; seen[key] = (seen[key] ?? 0) + 1;
        if (!on(u)) { bad.push(`${say}: is gone`); continue; }
        if (!goal.includes(u.sq) || far(m.w, f.sq, u.sq) !== best) bad.push(`${say}: at ${xy(m, u.sq)}, ${far(m.w, f.sq, u.sq)}" off, and not ${best}"`);
        if (!prone(u) || u.hp !== was.units[u.id].hp || u.z !== top(m, foot(m, u.sq, sz)!)) bad.push(`${say}: ${prone(u) ? '' : 'not '}Prone, ${u.hp} HP, height ${u.z}`);
        if (u.ap !== ap - (kind === 'hero' || kind === 'hireling' ? 1 : 0) && kind !== 'acting') bad.push(`${say}: ${u.ap} AP of ${ap}`);
      }
    }
    if (process.env.FALLS_OUT) console.log(JSON.stringify(seen), bad.length, bad.slice(0, 20).join('\n')); expect(bad).toEqual([]);
  }, 600000);

  it('a Large combatant whom a part of the ground still holds keeps the height, and falls as soon as they step off it (1413, R-339)', () => {
    const bad: string[] = [], say: string[] = []; let tried = 0;
    const flat = maps.filter(([, m]) => m.elev.every((z) => z === 0) && !m.tags.some((x) => x & (TAG.pit | TAG.stair))); expect(flat.length).toBeGreaterThan(5);
    for (const [name, m] of flat) for (const sz of [2, 3]) {
      const q = Array.from({ length: m.w * m.h }, (_, c) => c).find((c) => { const x = c % m.w, y = (c / m.w) | 0; if (x < 2 || y < 2 || x + sz + 4 > m.w || y + sz + 2 > m.h) return false; for (let b = -1; b <= sz; b++) for (let a = -1; a <= sz + 3; a++) { const k = c + a + b * m.w; if (m.type[k] || m.tags[k] || m.feat[k] >= 0) return false; } return true; }); if (q === undefined) continue;
      const high = { ...m, elev: m.elev.slice() }; for (const c of foot(m, q, sz)!) high.elev[c] = 4;
      const t = put(high, { A: hero({ ap: 3 }), B: hero({ side: 1 }) }, { A: [q, sz] }); const last = { ...high, elev: m.elev.slice(), id: `${ID}${n++}` }; last.elev[q] = 4;
      t.run((g) => { g.s.map = last; g.s.terrKey = last.id; moved(g.s); g.push('ground', { cells: foot(m, q, sz)! }); });
      if (t.u('A').z !== 4 || t.evs('fall').length) { bad.push(`${name}: Size ${sz} is at ${t.u('A').z}`); continue; }
      tried++; t.start('A'); t.ev = [];
      // Slid by a step they are off the last square that held them.
      const u = t.u('A'), s0: State = t.s; t.run((g) => g.push('forced', { u: u.id, k: 'slide', d: 1, by: -1, sid: -1, dir: 2 })); const v = t.u('A'), e = t.evs('fall')[0];
      if (!e || e.n !== 3 || v.z !== 0 || !prone(v) || v.hp !== 37) bad.push(`${name}: Size ${sz} slid to ${xy(m, v.sq)}@${v.z}, ${v.hp} HP`);
      t.s = s0; t.ev = []; try { t.move(q % m.w + 1, (q / m.w) | 0); const w = t.u('A'); say.push(`${name} ${sz}: walks to ${xy(m, w.sq)}@${w.z}, ${w.hp} HP, ${t.ev.map((x) => x.t).join()}`); } catch (x) { say.push(`${name} ${sz}: ${(x as Error).message}`); }
    }
    if (process.env.FALLS_OUT) console.log('held', tried, say.join('\n'), bad.join('\n')); expect(bad).toEqual([]); expect(tried).toBeGreaterThan(5);
  }, 600000);

  it('the Chasm Crossing: a flier who is stopped above somebody on the rim goes to the ground, however near the Chasm is, because it is never chosen over level ground (1325, 1417, R-336)', () => {
    const m = maps.find(([k]) => k === 'scn.undermarches-2')![1], wings = rule('Wings', { mods: [{ q: 'fly', v: 20 }] }), all = Array.from({ length: m.w * m.h }, (_, c) => c), bad: string[] = [], free = (l: number[], b: number[]): boolean => holds(m, l) && !l.some((c) => pit(m, c) || b.includes(c)); let tried = 0;
    // North to south over the rim, stopped above B at the rim, for every column.
    for (const bs of [1, 2, 3]) for (const sz of [1, 2]) for (let x = 0; x + 3 < m.w; x++) for (let dx = 0; dx < bs; dx++) {
      const rim = all.filter((c) => c % m.w === x && !pit(m, c) && c + m.w < m.w * m.h && pit(m, c + m.w) && m.type[c] < 2 && ((c / m.w) | 0) < 18)[0]; if (rim === undefined) continue;
      const goal = rim, b = rim - (bs - 1) * m.w - dx, fr = goal - 6 * m.w; if (x < dx || fr < 0) continue;
      const bf = foot(m, b, bs), ff = foot(m, fr, sz); if (!bf || !ff || !holds(m, bf) || !holds(m, ff) || bf.concat(ff).some((c) => pit(m, c)) || m.elev[b] !== m.elev[rim] || m.elev[fr] !== m.elev[rim] || ff.some((c) => bf.includes(c))) continue;
      const path: number[] = []; for (let q = fr + m.w; foot(m, q, sz); q += m.w) { path.push(q); if (q > goal + 8 * m.w && holds(m, foot(m, q, sz)!) && !foot(m, q, sz)!.some((c) => pit(m, c))) break; }
      const t = put(m, { A: hero({ rules: [wings] }), B: hero(), C: hero({ side: 1 }) }, { A: [fr, sz], B: [b, bs] }), ent = `${ID}p${n++}`;
      C.addProg(`${ent}#do`, ent, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: [{ op: 'cond', to: 'it', c: 'immobilized' }] }] }, name: 'Laid', until: 'roundEnd' } as never]);
      t.run((g) => g.push('prog', { c: ctx({ self: t.id('B'), tgt: t.id('B'), by: t.id('B'), own: t.id('B'), ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
      t.set((s) => { s.zones[s.zones.length - 1].cells = [goal + (sz - 1) * m.w]; s.terrKey = `${ID}${n++}`; }); t.ev = [];
      t.run((g) => g.push('move', { u: t.id('A'), mode: 'fly', path: path.map((q) => [q, 'f']), max: 80 } as never));
      const f = t.evs('fall')[0]; if (!f) continue;
      // Some free ground at the same height is always left on this side of the Chasm.
      if (!all.some((c) => { const l = foot(m, c, sz); return !!l && free(l, bf) && top(m, l) <= m.elev[rim]; })) continue;
      tried++; if (foot(m, f.sq as number, sz)!.some((c) => pit(m, c))) bad.push(`Size ${sz}, stopped at ${xy(m, goal)} above a Size ${bs} at ${xy(m, b)}: into the Chasm at ${xy(m, f.sq as number)}, and ${t.u('A').at}`);
    }
    if (process.env.FALLS_OUT) console.log('stopped', tried, bad.length, bad.slice(0, 6).join('\n')); expect(tried).toBeGreaterThan(40); expect(bad).toEqual([]);
  }, 600000);
});
