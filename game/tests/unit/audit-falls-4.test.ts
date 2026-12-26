// Falls on the maps of the 36 scenarios, a fourth time: flights that are stopped at every square round the Chasm, in all directions and Sizes, by a condition or by a blow; changes of Size at every edge;
// and forced movement of whoever may stay in the air. The oracle reads the numbers of the map alone, and the numbers in the names are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { moved } from '../../src/engine/query.ts';
import { cells, on } from '../../src/engine/space.ts';
import { TAG, type MapData, type Op, type PathStep, type RuleSpec, type SizeCode } from '../../src/engine/types.ts';
import { deal, loadArena, start } from '../../tools/arena.ts';

const ID = 'fx.audit-falls-4.';
let n = 0;
type One = Record<string, unknown>;
const maps: [string, MapData][] = [];
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 0, hp: 40, ...x });
const dice = (seed: number): ((k: number) => number) => { let x = seed * 2654435761 >>> 0 || 1; return (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; }; };
const DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [-1, -1, 0, 1, 1, 1, 0, -1];

/** 616 to 627: Small and Medium take one square, Large 2 by 2, and Huge 3 by 3. */
const foot = (m: MapData, q: number, sz: number): number[] | null => { const k = Math.max(1, sz), x = q % m.w, y = Math.floor(q / m.w); return q < 0 || x + k > m.w || y + k > m.h ? null : Array.from({ length: k * k }, (_, i) => q + (i % k) + Math.floor(i / k) * m.w); };
const step = (m: MapData, q: number, sz: number, d: number): number => { const x = q % m.w + DX[d], y = Math.floor(q / m.w) + DY[d]; return x < 0 || y < 0 ? -1 : x < m.w && foot(m, y * m.w + x, sz) ? y * m.w + x : -1; };
const pit = (m: MapData, c: number): boolean => !!(m.tags[c] & TAG.pit);
const top = (m: MapData, l: number[]): number => Math.max(...l.map((c) => m.elev[c]));
/** Ground that holds all of a footprint (627, 945, 1321): one height, or a stair with a step of 1", with nothing Impassable or Blocking and no pit. */
const firm = (m: MapData, l: number[] | null): l is number[] => { if (!l || l.some((c) => pit(m, c) || m.type[c] > 1)) return false; const d = top(m, l) - Math.min(...l.map((c) => m.elev[c])); return d === 0 || (d === 1 && l.some((c) => !!(m.tags[c] & TAG.stair))); };
/** 604: a diagonal square costs 1.5". */
const far = (w: number, a: number, b: number): number => { const x = Math.abs(a % w - b % w), y = Math.abs(Math.floor(a / w) - Math.floor(b / w)); return Math.max(x, y) + Math.min(x, y) / 2; };
const xy = (m: MapData, q: number): string => `${q % m.w},${Math.floor(q / m.w)}`;
const sorted = (l: number[]): string => String([...l].sort((a, b) => a - b));
/** The nearest firm and free ground at this height at most. */
const nearest = (m: MapData, taken: Set<number>, sz: number, q: number, ok: (l: number[]) => boolean): number[] => { let best = 1e9, out: number[] = []; for (let c = 0; c < m.w * m.h; c++) { const d = far(m.w, q, c); if (d > best) continue; const l = foot(m, c, sz); if (!firm(m, l) || l.some((x) => taken.has(x)) || !ok(l)) continue; if (d < best) { best = d; out = []; } out.push(c); } return out; };
const prone = (t: Table, k: string): boolean => t.u(k).cond.some((c) => c.c === 'prone');
const wet = (t: Table, k: string): boolean => cells(t.s, t.u(k)).some((c) => !!(t.s.map.tags[c] & TAG.deep));
const put = (map: MapData, who: Record<string, One>, at: Record<string, [q: number, sz: number]>, seed = 1): Table => {
  const t = table({ rows: ['.'], who, seed } as never);
  t.set((s) => { s.map = { ...map, id: `${ID}${n++}` }; s.terrKey = s.map.id; for (const k in who) { const u = s.units[t.id(k)], p = at[k]; if (!p) { u.at = 'off' as never; u.sq = -1; continue; } u.at = 'in'; u.sq = p[0]; u.sz = p[1] as SizeCode; u.z = top(map, foot(map, p[0], p[1])!); } moved(s); });
  t.ev = []; return t;
};
const run = (t: Table, who: string, ops: Op[], tgt = who): void => { const ent = `${ID}p${n++}`, u = t.id(who); C.addProg(`${ent}#do`, ent, ops); t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent }), ps: [{ p: `${ent}#do`, i: 0 }] })); };
const chasm = (): MapData => maps.find(([k]) => k === 'scn.undermarches-2')![1];

beforeAll(async () => {
  const { db } = await loadArena(), seen = new Set<string>();
  for (let seed = 1; seen.size < 36 && seed < 400; seed++) { const d = deal(db, seed); if (d.theme || seen.has(d.opts.scenario)) continue; seen.add(d.opts.scenario); maps.push([d.opts.scenario, start(d).map]); }
  await ready();
}, 300000);

describe('a flight that is stopped round the Chasm (1325, 1417, 13052, R-335, R-336)', () => {
  /** A flies from somewhere over `goal`, at `up` inches above where they stood, and is stopped there. B, if any, is beneath, and a crowd of single squares stands about. */
  const flights = (many: number, blow: boolean): { bad: string[]; tally: Record<string, number> } => {
    const m = chasm(), wings = rule('Wings', { mods: [{ q: 'fly', v: 40 }] }), bad: string[] = [], tally: Record<string, number> = {}, r = dice(blow ? 71 : 17), all = Array.from({ length: m.w * m.h }, (_, c) => c);
    const rim = all.filter((c) => all.some((p) => pit(m, p) && far(m.w, c, p) <= 3) && (m.type[c] < 2 || pit(m, c))), count = (k: string): void => { tally[k] = (tally[k] ?? 0) + 1; };
    for (let i = 0; i < many; i++) {
      const sz = r(4), bs = r(4), dir = r(8), up = r(3), goal = rim[r(rim.length)], gf = foot(m, goal, sz); if (!gf) continue;
      // From firm ground some squares before it, and on to firm ground behind it, as nobody may declare a way without a legal end.
      const back: number[] = []; for (let q = step(m, goal, sz, (dir + 4) & 7); q >= 0; q = step(m, q, sz, (dir + 4) & 7)) back.push(q);
      const on1: number[] = []; for (let q = step(m, goal, sz, dir); q >= 0; q = step(m, q, sz, dir)) on1.push(q);
      const fr = back.find((q, k) => k >= Math.max(sz, bs) && firm(m, foot(m, q, sz))), last = on1.findIndex((q, k) => k >= Math.max(sz, bs) && firm(m, foot(m, q, sz))); if (fr === undefined || last < 0) continue;
      const spots = all.filter((c) => { const l = foot(m, c, bs); return firm(m, l) && l.some((x) => gf.includes(x)); }), b = spots.length && r(5) ? spots[r(spots.length)] : -1, bf = b < 0 ? [] : foot(m, b, bs)!;
      const taken = new Set<number>(bf), keep = new Set([...foot(m, fr, sz)!, ...foot(m, on1[last], sz)!]); if (bf.some((c) => keep.has(c))) continue;
      const who: Record<string, One> = { A: hero({ ap: blow ? 3 : 0, rules: [wings] }), Z: hero({ side: 1 }) }, at: Record<string, [number, number]> = { A: [fr, sz] };
      if (b >= 0) { who.B = hero({ side: r(2) }); at.B = [b, bs]; }
      const near = all.filter((c) => far(m.w, c, goal) <= 3 && firm(m, [c]) && !keep.has(c) && !taken.has(c)); for (let k = 0, c = r(9); k < c && near.length; k++) { const q = near.splice(r(near.length), 1)[0]; who[`C${k}`] = hero(); at[`C${k}`] = [q, 1]; taken.add(q); }
      const t = put(m, who, at, i + 1), z0 = t.u('A').z, path: PathStep[] = []; for (let k = 0; k < up; k++) path.push([fr, 'f']);
      for (const q of [...back.slice(0, back.indexOf(fr)).reverse(), goal, ...on1.slice(0, last + 1)]) path.push([q, 'f']);
      const ent = `${ID}p${n++}`; C.addProg(`${ent}#do`, ent, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: [blow ? { op: 'lose', to: 'it', roll: '99' } : { op: 'cond', to: 'it', c: 'immobilized' }] }] }, name: 'Laid', until: 'roundEnd' } as unknown as Op]);
      const z = Object.keys(who).find((k) => k !== 'A' && k !== 'Z') ?? 'Z'; if (z === 'Z') continue;
      t.run((g) => g.push('prog', { c: ctx({ self: t.id(z), tgt: t.id(z), by: t.id(z), own: t.id(z), ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
      // The last square of the goal that the way has not touched before.
      const before = new Set(path.slice(0, path.findIndex((p) => p[0] === goal)).flatMap((p) => foot(m, p[0], sz)!)), mark = gf.find((c) => !before.has(c)); if (mark === undefined) continue;
      t.set((s) => { s.zones[s.zones.length - 1].cells = [mark]; s.terrKey = `${ID}${n++}`; }); t.ev = [];
      // A blow comes in the flier's own activation, which ends with it (1776), and so does the flight.
      if (!blow) t.run((g) => g.push('move', { u: t.id('A'), mode: 'fly', path, max: 400 } as never));
      else { t.start('A'); t.ev = []; try { t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path } } as never); } catch { count('no such flight'); continue; } if (t.u('A').at === 'dead' && !t.evs('fall').length) { count('dies in the air'); continue; } }
      const end = t.evs('step').filter((e) => !e.land).at(-1); if (!end || end.sq !== goal) { count(`other: ${String(t.evs('move.end')[0]?.why ?? 'elsewhere').slice(0, 40)}`); continue; }
      const h = end.z as number, f = t.evs('fall')[0], u = t.u('A'), say = `#${i} Size ${sz} toward ${dir}, stopped at ${xy(m, goal)}@${h}${b >= 0 ? ` above a Size ${bs} at ${xy(m, b)}` : ''}, crowd ${Object.keys(at).filter((k) => k[0] === 'C').map((k) => xy(m, at[k][0])).join(' ')}`;
      if (gf.some((c) => !pit(m, c) && (m.elev[c] > h || m.type[c] > 1))) { count('inside'); continue; }
      if (firm(m, gf) && !gf.some((c) => taken.has(c))) { count('lands'); if (u.sq !== goal || u.z !== top(m, gf)) bad.push(`${say}: is at ${xy(m, u.sq)}@${u.z}`); continue; }
      if (!f) { bad.push(`${say}: no fall`); continue; }
      if (gf.every((c) => pit(m, c))) { count('Chasm'); if (f.sq !== goal || on(u)) bad.push(`${say}: wholly above the Chasm, and at ${xy(m, f.sq as number)}, ${u.at}`); continue; }
      const level = gf.some((c) => !pit(m, c) && m.elev[c] >= h), want = nearest(m, taken, sz, goal, (l) => top(m, l) < h || (level && top(m, l) === h)); if (!want.length) { count('no room'); continue; }
      count(`beside, ${h - z0}" up${gf.some((c) => pit(m, c)) ? ', half over it' : ''}`);
      if (!want.includes(f.sq as number)) { bad.push(`${say}: fell to ${xy(m, f.sq as number)}, and not ${want.map((c) => xy(m, c)).join(' ')}`); continue; }
      const loss = Math.max(0, h - top(m, foot(m, f.sq as number, sz)!) - 1);
      if (f.n !== loss || (!blow && u.hp !== 40 - loss)) bad.push(`${say}: lost ${f.n}, has ${u.hp} HP, and not ${loss} lost`);
      if (!blow && (!on(u) || (!prone(t, 'A') && !wet(t, 'A')))) bad.push(`${say}: ${u.at}, ${prone(t, 'A') ? '' : 'not '}Prone`);
    }
    if (process.env.FALLS_OUT) console.log(blow ? 'blow' : 'held', JSON.stringify(tally), bad.length, `\n${bad.slice(0, 12).join('\n')}`);
    return { bad, tally };
  };
  it('by a condition, at any square within 3", from every side, for Sizes 0 to 3: the nearest free ground, or the Chasm only for whoever is wholly above it', () => {
    const { bad, tally } = flights(4000, false); expect(bad).toEqual([]); expect(tally.Chasm).toBeGreaterThan(100); for (const k of ['beside, 0" up', 'beside, 2" up', 'beside, 0" up, half over it', 'beside, 2" up, half over it']) expect(tally[k]).toBeGreaterThan(20);
  }, 600000);
  it('by a blow that takes the last HP: whoever is Knocked Out in the air falls as well, to the same places', () => {
    const { bad, tally } = flights(2500, true); expect(bad).toEqual([]); expect(tally.Chasm).toBeGreaterThan(30); expect(tally['beside, 0" up']).toBeGreaterThan(20);
  }, 600000);
});

describe('a change of Size on the maps of the 36 scenarios (633)', () => {
  it('beside every kind of edge and in a crowd: the legal ones of the nearest footprints are offered, nobody is displaced, nobody falls, and the way back follows the same rule', () => {
    const bad: string[] = [], tally: Record<string, number> = {}, count = (k: string): void => { tally[k] = (tally[k] ?? 0) + 1; };
    const grow = [1, 2, -1, -2].map((v) => rule(`Size ${v}`, { mods: [{ q: 'size', v }] } as RuleSpec)); expect(maps.length).toBe(36);
    /** The footprints whose centres are nearest the old one: the middle, or the four round it where the Sizes differ by an odd number. */
    const ideal = (m: MapData, q: number, a: number, b: number): number[] => { const A = Math.max(1, a), B = Math.max(1, b), d = Math.abs(A - B), at = (s: number): number[] => (d % 2 === 0 ? [s * d / 2] : [s * (d - 1) / 2, s * (d + 1) / 2]), sign = B > A ? -1 : 1, out: number[] = []; for (const dy of at(sign)) for (const dx of at(sign)) { const x = q % m.w + dx, y = Math.floor(q / m.w) + dy; if (x >= 0 && y >= 0 && x + B <= m.w && y + B <= m.h) out.push(y * m.w + x); } return out; };
    for (const [name, m] of maps) {
      const r = dice(name.length * 131 + m.w + m.h), all = Array.from({ length: m.w * m.h }, (_, c) => c), edge = all.filter((c) => m.type[c] < 2 && !pit(m, c) && [0, 2, 4, 6].some((d) => { const q = step(m, c, 1, d); return q >= 0 && (pit(m, q) || m.elev[q] !== m.elev[c] || m.type[q] > 1); })), open = all.filter((c) => firm(m, [c]));
      for (let i = 0; i < 40; i++) {
        const from = r(4), v = [1, 2, -1, -2][r(4)], to = Math.max(0, Math.min(3, from + v)), pool = edge.length && r(4) ? edge : open, q = pool[r(pool.length)], f = foot(m, q, from); if (to === from || !firm(m, f)) continue;
        const taken = new Set<number>(), who: Record<string, One> = { A: hero() }, at: Record<string, [number, number]> = { A: [q, from] }, near = open.filter((c) => far(m.w, c, q) <= 4 && !f.includes(c)); for (let k = 0, c = r(6); k < c && near.length; k++) { const x = near.splice(r(near.length), 1)[0]; who[`C${k}`] = hero(); at[`C${k}`] = [x, 1]; taken.add(x); }
        const t = put(m, who, at, i + 1), say = `${name} #${i}: Size ${from} to ${to} at ${xy(m, q)}, crowd ${[...taken].map((c) => xy(m, c)).join(' ')}`, can = (l: number[], sz: number): number[] => l.filter((c) => { const h = foot(m, c, sz); return firm(m, h) && !h.some((x) => taken.has(x)); });
        const good = (sz: number): void => { const u = t.u('A'), l = foot(m, u.sq, sz); if (u.sz !== sz || !firm(m, l) || u.z !== top(m, l) || l.some((c) => taken.has(c)) || u.hp !== 40 || t.evs('fall').length) bad.push(`${say}: is Size ${u.sz} at ${xy(m, u.sq)}@${u.z}, ${u.hp} HP, ${t.evs('fall').length} falls`); };
        t.stop = true;
        for (const back of [false, true]) {
          const a = t.u('A').sq, was = t.u('A').sz, sz = back ? from : to, all4 = ideal(m, a, was, sz), want = can(all4, sz);
          run(t, 'A', [(back ? { op: 'revoke', to: 'self', rule: grow[[1, 2, -1, -2].indexOf(v)] } : { op: 'grant', to: 'self', rule: grow[[1, 2, -1, -2].indexOf(v)], until: 'adventure' }) as unknown as Op]);
          const ask = t.s.ask?.point === 'square' ? t.s.ask : null;
          if (ask) { count(back ? 'back, asked' : 'asked'); if (sorted(ask.options.map((o) => o.sq!)) !== sorted(want)) bad.push(`${say}${back ? ', back' : ''}: offered ${ask.options.map((o) => xy(m, o.sq!)).join(' ')}, and not ${want.map((c) => xy(m, c)).join(' ')}`); const o = ask.options[r(ask.options.length)]; t.answer(o.id); if (t.u('A').sq !== o.sq) bad.push(`${say}: is not where they chose`); good(sz); }
          else if (want.length > 1) { bad.push(`${say}${back ? ', back' : ''}: nobody was asked, with ${want.length} places`); break; }
          else if (want.length === 1) { count(back ? 'back, one place' : 'one place'); if (t.u('A').sq !== want[0]) bad.push(`${say}: is at ${xy(m, t.u('A').sq)}, and not ${xy(m, want[0])}`); good(sz); }
          else if (!back) { count('no room'); if (t.u('A').sq !== q) bad.push(`${say}: moved without room`); good(from); break; }
          else { count('back, elsewhere'); good(sz); const c = (k: number, z: number): [number, number] => [2 * (k % m.w) + Math.max(1, z), 2 * Math.floor(k / m.w) + Math.max(1, z)], o = c(a, was), dist = (k: number): number => { const p = c(k, sz), x = Math.abs(p[0] - o[0]), y = Math.abs(p[1] - o[1]); return Math.max(x, y) + Math.min(x, y) / 2; }, best = Math.min(...can(all, sz).map(dist)); if (dist(t.u('A').sq) !== best) bad.push(`${say}, back: is ${dist(t.u('A').sq) / 2}" off, and not ${best / 2}"`); }
        }
      }
    }
    if (process.env.FALLS_OUT) console.log('size', JSON.stringify(tally), bad.length, `\n${bad.slice(0, 14).join('\n')}`);
    expect(bad).toEqual([]); for (const k of ['asked', 'one place', 'no room', 'back, asked']) expect(tally[k]).toBeGreaterThan(10);
  }, 600000);
});

describe('whoever has drunk the Potion of Levitation does not fall until the end of the round (4289)', () => {
  const POTION = 'pot.t5.potion-of-levitation';
  /** Slid by B across an edge of this map, 3" to the south or north, from ground right beside it. */
  const slid = (m: MapData, drunk: boolean, ok: (q: number, over: number) => boolean): { t: Table; over: number; z: number } => {
    for (let q = 0; q < m.w * m.h; q++) if (firm(m, [q])) for (const d of [0, 4]) {
      const over = step(m, q, 1, d); if (over < 0 || !ok(q, over)) continue;
      const by = Array.from({ length: m.w * m.h }, (_, c) => c).find((c) => firm(m, [c]) && far(m.w, c, q) > 8)!;
      const t = put(m, { A: hero({ ap: 3, rec: { items: [{ e: POTION, n: 1 }] } }), B: hero({ side: 1 }) }, { A: [q, 1], B: [by, 1] }), z = t.u('A').z;
      if (drunk) t.start('A').act('item:0');
      t.ev = []; t.run((g) => g.push('forced', { u: t.id('A'), k: 'slide', d: 1, by: t.id('B'), sid: -1, dir: d })); return { t, over, z };
    }
    throw new Error('no such edge');
  };
  it('neither off raised ground', () => {
    const m = maps.find(([k]) => k === 'scn.undermarches-4')![1], drop = (q: number, o: number): boolean => m.elev[q] === 2 && firm(m, [o]) && m.elev[o] === 0;
    expect(slid(m, false, drop).t.evs('fall').length).toBe(1);
    const { t, z } = slid(m, true, drop); expect([t.evs('fall').length, t.u('A').z, t.u('A').hp, prone(t, 'A')]).toEqual([0, z, 40, false]);
  });
  it('nor into the Chasm, which would take them out of play (13052)', () => {
    const m = chasm(), rim = (q: number, o: number): boolean => pit(m, o);
    expect(on(slid(m, false, rim).t.u('A'))).toBe(false);
    const { t } = slid(m, true, rim); expect([t.evs('fall').length, on(t.u('A'))]).toEqual([0, true]);
  });
});
