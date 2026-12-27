// An independent look at what tests/unit/arena-3.test.ts corrected: falls that begin at the height of the ground, and places on the floor of a pit. The numbers are lines of the manuscript.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { board, C, ready, table, type Table } from '../kit.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { ctx } from '../../src/engine/flow.ts';
import { emptyOcc, fallPlaces, gridOf } from '../../src/engine/geom.ts';
import { step } from '../../src/engine/index.ts';
import { moved } from '../../src/engine/query.ts';
import { cells, on } from '../../src/engine/space.ts';
import { TAG, type MapData, type Op, type PathStep, type RuleSpec, type State, type Unit } from '../../src/engine/types.ts';
import { generate } from '../../src/setup/mapgen.ts';

const ID = 'fx.audit-arena-3.';
let n = 0;
type One = Record<string, unknown>;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 3, hp: 20, ...x });
const put = (rows: string[], who: Record<string, One>, more: One = {}): Table => table({ rows, who, ...more } as never);
const wings = (): string => rule('Wings', { mods: [{ q: 'fly', v: 20 }] });
const seat = (t: Table, k: string, x: number, y: number, z: number, more: Partial<Unit> = {}): Table => t.set((s) => { const u = s.units[t.id(k)]; Object.assign(u, { at: 'in', sq: t.sq(x, y), z }, more); moved(s); });
/** Another ground: heights, types, or the rule of a feature. */
const ground = (t: Table, f: (m: MapData) => void): Table => t.set((s) => { const m = { ...s.map, type: s.map.type.slice(), tags: s.map.tags.slice(), elev: s.map.elev.slice(), features: s.map.features.map((x) => ({ ...x })), id: `${ID}${n++}` }; f(m); s.map = m; s.terrKey = m.id; });
const run = (t: Table, who: string, ops: Op[]): Table => { const ent = `${ID}p${n++}`, u = t.id(who); C.addProg(`${ent}#do`, ent, ops); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent }), ps: [{ p: `${ent}#do`, i: 0 }] })); };
/** Whoever enters these squares can go no farther. */
const lay = (t: Table, at: [number, number][], ops: Op[] = [{ op: 'cond', to: 'it', c: 'immobilized' }], who = 'B'): Table => {
  run(t, who, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: ops }] }, name: 'Laid', until: 'roundEnd' } as unknown as Op]);
  return t.set((s) => { s.zones[s.zones.length - 1].cells = at.map(([x, y]) => t.sq(x, y)); s.terrKey = `${ID}${n++}`; });
};
const fly = (t: Table, path: [number, number][]): Table => t.run((g) => g.push('move', { u: t.id('A'), mode: 'fly', path: path.map(([x, y]): PathStep => [t.sq(x, y), 'f']), max: 60 }));
const drop = (t: Table, who: string, x: number, y: number, z: number, by = -1, more: One = {}): Table => t.run((g) => g.push('fall', { u: t.id(who), sq: t.sq(x, y), z, by, ...more }));
const east = (x: number, to: number, y: number): [number, number][] => Array.from({ length: to - x }, (_, i) => [x + i + 1, y]);
const at = (t: Table, who = 'A'): [number, number, number] => { const { sq, z } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0, z]; };
const has = (t: Table, c: string, who = 'A'): boolean => t.u(who).cond.some((x) => x.c === c);
const falls = (t: Table): { from: number; to: number; n: number; u: number }[] => t.evs('fall') as never;
const dice = (seed: number): ((k: number) => number) => { let x = seed * 2654435761 >>> 0 || 1; return (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; }; };

/* The oracle works from the map alone, and not from the engine's geometry. */
const foot = (m: MapData, sq: number, sz: number): number[] | null => { const k = Math.max(1, sz), x = sq % m.w, y = (sq / m.w) | 0; return x + k > m.w || y + k > m.h ? null : Array.from({ length: k * k }, (_, i) => sq + (i % k) + ((i / k) | 0) * m.w); };
const pit = (m: MapData, c: number): boolean => !!(m.tags[c] & TAG.pit);
const holds = (m: MapData, l: number[]): boolean => l.every((c) => m.elev[c] === m.elev[l[0]]) && (l.every((c) => pit(m, c)) || l.every((c) => m.type[c] < 2));
const free = (s: State, l: number[], u: Unit): boolean => !s.units.some((v) => v.id !== u.id && on(v) && cells(s, v).some((c) => l.includes(c)));
const far = (w: number, a: number, b: number): number => { const x = Math.abs(a % w - b % w), y = Math.abs(((a / w) | 0) - ((b / w) | 0)); return Math.max(x, y) + Math.min(x, y) / 2; };

beforeAll(async () => { await ready(); });

describe('a fall that begins at the height of the ground (1325, 1417), beside a pit', () => {
  const rows = ['....o....', 'A.B.o....', '....o....'].map((r) => r.replace('.o', 'oo'));
  /** A flight along the rim that is stopped above somebody. `deep` is the height of the floor: the Chasm of 13012 is drawn at height 0, as no depth is printed. */
  const flight = (seed: number, deep: number): Table => {
    const t = put(rows, { A: hero({ rules: [wings()] }), B: hero() }, { seed, ...(deep ? {} : { feature: { o: { name: 'Chasm', fall: 'fx.scn-undermarches-1.chasm#act.fall.do' } } }) });
    ground(t, (m) => { for (let c = 0; c < m.elev.length; c++) if (pit(m, c)) m.elev[c] = deep; });
    return fly(lay(t, [[2, 1]]), east(0, 6, 1));
  };
  for (const deep of [-4, 0])
    it(`a flier who is stopped above an ally on the rim comes down beside them, ${deep ? 'on the floor of the pit as well as on the ground (R-336, owner)' : 'and not in the Chasm, whose depth is not printed (13012, 13052)'}`, () => {
      const bad: string[] = [];
      for (let seed = 1; seed <= 24; seed++) { const t = flight(seed, deep), [x, y] = at(t); expect(falls(t).length).toBe(1); if (deep ? Math.abs(x - 2) > 1 || y > 2 : pit(t.s.map, t.u('A').sq)) bad.push(`${seed}: ${x},${y}`); }
      expect(bad).toEqual([]);
    });
  it('the Chasm Crossing: for every square of ground, the nearest points beside whoever stands there are ground (13012)', () => {
    const spec = (JSON.parse(readFileSync(join(import.meta.dirname, '../../data/generated/maps.json'), 'utf8')) as { id: string }[]).find((x) => x.id === 'undermarches-2')!;
    const m = generate(spec as never, 5).map; for (const f of m.features) if (Array.from(m.feat).some((x, c) => m.features[x] === f && pit(m, c))) f.fall = 'x'; const g = gridOf(m), bad: string[] = []; let seen = 0;
    for (let c = 0; c < m.w * m.h; c++) {
      if (m.type[c] > 1) continue;
      const near = [1, -1, m.w, -m.w].map((d) => c + d).filter((q) => q >= 0 && q < m.w * m.h && far(m.w, c, q) === 1);
      if (!near.some((q) => pit(m, q)) || !near.some((q) => m.type[q] < 2 && m.elev[q] === m.elev[c])) continue;
      const o = emptyOcc(m.w, m.h); o.who[c] = 0; seen++;
      const l = fallPlaces(g, o, c, 1, m.elev[c]).places.filter((q) => pit(m, q));
      if (l.length) bad.push(`${c % m.w},${(c / m.w) | 0}: ${l.length} in the Chasm`);
    }
    expect(seen).toBeGreaterThan(10); expect(bad).toEqual([]);
  });
  it('the rule of the Chasm itself: a Hero who is stopped above an ally on the rim is not removed from play, and pays no AP to be caught (13052, 13054)', () => {
    const bad: string[] = [];
    for (const ap of [0, 3]) for (let seed = 1; seed <= 24; seed++) {
      const t = put(rows, { A: hero({ rules: [wings()], ap }), B: hero() }, { seed, feature: { o: { name: 'Chasm', fall: 'fx.scn-undermarches-1.chasm#act.fall.do' } } });
      ground(t, (m) => { for (let c = 0; c < m.elev.length; c++) if (pit(m, c)) m.elev[c] = 0; });
      fly(lay(t, [[2, 1]]), east(0, 6, 1));
      const u = t.u('A'); if (u.at !== 'in' || u.hp !== 20 || u.ap !== ap) bad.push(`${ap} AP, seed ${seed}: ${u.at}, ${u.hp} HP, ${u.ap} AP`);
    }
    expect(bad).toEqual([]);
  });
  it('a Large flight that is stopped half over a narrow pit ends beside it, and not on low ground 14" away', () => {
    const t = put(Array.from({ length: 12 }, () => '11111o11111111111111....'), { A: hero({ rules: [wings()] }), B: hero() });
    seat(seat(t, 'A', 1, 5, 1, { sz: 2 }), 'B', 23, 0, 0); lay(t, [[5, 5]]);
    fly(t, [[2, 5], [3, 5], [4, 5], [5, 5], [6, 5], [7, 5]]);
    expect(falls(t).length).toBe(1); expect(at(t)[0]).toBeLessThan(8);
  });
  it('a Large flier, half over a narrow pit, comes down beside it, and not on low ground far away', () => {
    const m = board(Array.from({ length: 12 }, () => '....1o111111111111......').map((r) => r.replaceAll('.', '1').slice(0, 20) + '0000'.replaceAll('0', '.'))), g = gridOf(m), o = emptyOcc(m.w, m.h);
    // The ground is 1" high, the pit is one square wide, and the low ground begins at column 20.
    const f = fallPlaces(g, o, 5 * m.w + 4, 2, 1);
    expect(f.places.map((q) => q % m.w).filter((x) => x >= 12)).toEqual([]);
  });
  it('over floors of two depths, nobody falls upward (1417, 1419)', () => {
    const m = board(Array.from({ length: 3 }, () => 'oooo')); for (const c of [1, 2, 3].flatMap((x) => [x, x + m.w, x + 2 * m.w])) m.elev[c] = -2;
    const g = gridOf(m), o = emptyOcc(m.w, m.h); o.who[m.w] = 0;
    const f = fallPlaces(g, o, m.w, 1, -4);
    expect([f.dist >= 0, f.z <= -4]).toEqual([true, true]);
  });
});

describe('falls by surprise (1417 to 1420)', () => {
  it('whatever the Size, the ground, and the crowd: the nearest legal point below, the loss for that height, and Prone', () => {
    const bad: string[] = []; let under = 0, beside = 0, same = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const r = dice(seed + 4400), rows = Array.from({ length: 12 }, () => Array.from({ length: 24 }, () => (seed % 5 ? '.....1122oo#i' : '222222222222#')[r(13)]).join('')), who: Record<string, One> = { A: hero(), B: { m: 'mon.dire-bear' }, D: hero({ side: 1, hp: 1 }), E: hero(), F: { m: 'mon.dire-wolf' } };
      const t = put(rows, who, { seed });
      // Plains and pits, so that the big ones find room.
      ground(t, (m) => { for (let k = 0; k < 14; k++) { const x = r(m.w - 3), y = r(m.h - 3), pick = r(4); for (let j = 0; j < 9; j++) { const c = (y + ((j / 3) | 0)) * m.w + x + (j % 3); m.type[c] = pick === 3 ? 2 : 0; m.tags[c] = pick === 3 ? TAG.pit : 0; m.elev[c] = pick === 3 ? -4 : seed % 5 ? pick : 2; } } });
      t.set((s) => {
        for (const u of s.units) { u.at = 'off' as never; u.sq = -1; }
        s.units[t.id('A')].sz = (1 + r(3)) as never;
        for (const u of s.units) for (let i = 0; i < 120 && !on(u); i++) { const q = t.sq(r(23), r(11)), l = foot(s.map, q, u.sz); if (l && holds(s.map, l) && free(s, l, u)) { u.at = 'in'; u.sq = q; u.z = s.map.elev[q]; moved(s); } }
        if (r(4) === 0) s.units[t.id('A')].hp = 0;
      });
      const u0 = t.u('A'), m = t.s.map, spots = Array.from({ length: m.w * m.h }, (_, q) => q).filter((q) => { const l = foot(m, q, u0.sz); return l && (r(3) || !free(t.s, l, u0)) && l.every((c) => m.type[c] < 2 || pit(m, c)); });
      if (!on(u0) || !spots.length) continue;
      const crowd = spots.filter((q) => !free(t.s, foot(m, q, u0.sz)!, u0)), o = crowd.length && r(2) ? crowd[r(crowd.length)] : spots[r(spots.length)], l0 = foot(m, o, u0.sz)!, top = Math.max(...l0.map((c) => m.elev[c])), z = top + r(5), mixed = l0.some((c) => pit(m, c));
      // Whoever is as low as the ground already and stands well does not fall. A footprint partly over a pit is looked at above.
      const fine = holds(m, l0) && free(t.s, l0, u0);
      if (z === top && (fine || mixed)) continue;
      const all = Array.from({ length: m.w * m.h }, (_, q) => q).filter((q) => { const l = foot(m, q, u0.sz); return l && holds(m, l) && free(t.s, l, u0); });
      // R-336 (owner): no higher than the origin, and the floor of a pit is a point like any other.
      const pool = all.filter((q) => m.elev[q] <= z), d = Math.min(...pool.map((q) => far(m.w, o, q))), want = fine && m.elev[o] < z ? [o] : pool.filter((q) => far(m.w, o, q) === d);
      if (!want.length) continue;
      const hp = u0.hp; t.ev = [];
      drop(t, 'A', o % m.w, (o / m.w) | 0, z);
      const u = t.u('A'), e = falls(t).find((x) => x.u === u.id)!, loss = Math.max(0, z - m.elev[u.sq] - 1), say = `${seed}: Size ${u.sz}, from ${o % m.w},${(o / m.w) | 0} at ${z} to ${at(t)}`;
      if (want[0] === o) under++; else if (z === top) same++; else beside++;
      const slid = t.evs('forced').length > 0; if (slid) continue;
      if (!want.includes(u.sq)) bad.push(`${say}, and not ${want.map((q) => [q % m.w, (q / m.w) | 0].join())}`);
      if (u.z !== m.elev[u.sq] || !free(t.s, cells(t.s, u), u)) bad.push(`${say}: stands badly`);
      if (e.to > e.from || e.n !== loss) bad.push(`${say}: ${e.n} HP and not ${loss}, from ${e.from} to ${e.to}`);
      if (hp && u.hp !== Math.max(0, hp - loss)) bad.push(`${say}: ${u.hp} HP`);
      if (!has(t, 'prone')) bad.push(`${say}: not Prone`);
    }
    expect(bad).toEqual([]); expect(Math.min(under, beside, same)).toBeGreaterThan(15);
  });
  it('whoever caused the fall chooses among equals that differ in height, and each answer holds after a save (1417)', () => {
    const t = put(['1o2'].concat(Array(11).fill('###')).map((x, i) => (i ? '#'.repeat(24) : x.padEnd(24, '#'))), { A: hero(), B: hero({ side: 1 }), D: hero() });
    seat(seat(seat(t, 'D', 1, 0, -4), 'A', 0, 0, 1), 'B', 1, 0, -2, { at: 'banished' } as never); t.set((s) => { s.units[t.id('B')].at = 'in'; s.units[t.id('A')].at = 'off' as never; s.units[t.id('A')].sq = -1; moved(s); });
    t.stop = true; drop(t, 'B', 1, 0, -2, t.id('A'));
    const s = t.s, q = s.ask!; expect(q.options.map((o) => o.sq)).toEqual([t.sq(0, 0), t.sq(2, 0)]);
    for (const [k, z] of [[0, 1], [1, 2]]) { const y = step(JSON.parse(JSON.stringify({ ...s, map: undefined })) && cloneState(s), { n: q.n, pick: [q.options[k].id] } as never).state, u = y.units[t.id('B')]; expect([u.sq, u.z, u.hp]).toEqual([q.options[k].sq, z, 20]); }
  });
  it('a landing that was chosen with the way, and is taken by then, is chosen again (1369, 1417)', () => {
    const t = put(['22..', '22..', '22..'], { A: hero(), B: hero({ side: 1 }), D: hero() });
    seat(seat(seat(t, 'B', 1, 1, 2), 'D', 2, 1, 0), 'A', 0, 1, 2); t.stop = true;
    drop(t, 'B', 2, 1, 2, t.id('A'), { land: t.sq(2, 1) });
    expect(t.s.ask!.options.map((o) => o.sq)).toEqual([t.sq(2, 0), t.sq(1, 1), t.sq(3, 1), t.sq(2, 2)]);
  });
  it('two who fall onto one square do not share it, whichever side they are on', () => {
    for (const side of [0, 1]) for (let seed = 1; seed <= 6; seed++) {
      const t = put(['.....', '.....', '.....'], { A: hero(), B: hero({ side }), D: { m: 'mon.dire-bear' } }, { seed }); seat(seat(seat(t, 'A', 0, 0, 0), 'B', 4, 2, 0), 'D', 9, 9, 0);
      for (const k of ['A', 'B', 'D']) drop(t, k, 2, 1, 4);
      const l = ['A', 'B', 'D'].flatMap((k) => cells(t.s, t.u(k))); expect(new Set(l).size).toBe(6);
      expect(['A', 'B', 'D'].map((k) => [t.u(k).z, has(t, 'prone', k)])).toEqual([[0, true], [0, true], [0, true]]);
    }
  });
});

describe('on the floor of a pit, for whoever is Large, Knocked Out, or in a crowd (1321)', () => {
  const PIT = Array.from({ length: 9 }, () => 'ooooooooo..');
  it('a wall that rises under a Large one leaves it on the floor, in the nearest legal space', () => {
    const t = put(PIT, { A: { m: 'mon.dire-bear' }, B: hero({ side: 1 }) }); seat(seat(t, 'A', 3, 3, -4), 'B', 10, 0, 0);
    ground(t, (m) => { m.type[t.sq(3, 3)] = 3; m.tags[t.sq(3, 3)] = 0; });
    t.run((g) => g.push('ground', { cells: [t.sq(3, 3)] }));
    const [x, y, z] = at(t); expect([far(t.s.map.w, t.sq(x, y), t.sq(3, 3)), z, cells(t.s, t.u('A')).includes(t.sq(3, 3))]).toEqual([1, -4, false]);
  });
  it('whoever comes back from banishment while somebody else stands there is beside them on the floor, Knocked Out or not', () => {
    for (const hp of [20, 0]) {
      const t = put(PIT, { A: hero(), B: hero({ side: 1 }) }); seat(seat(t, 'A', 3, 3, -4, { hp }), 'B', 3, 3, -4);
      t.set((s) => { const u = s.units[t.id('A')]; u.fromSq = u.sq; u.at = 'banished'; moved(s); });
      t.run((g) => g.push('back', { u: t.id('A') }));
      const [x, y, z] = at(t); expect([hp, far(t.s.map.w, t.sq(x, y), t.sq(3, 3)), z]).toEqual([hp, 1, -4]);
    }
  });
  it('whoever comes out of a Monster on the floor is on the floor beside it (7766)', () => {
    const t = put(PIT, { A: hero({ side: 0 }), B: { m: 'mon.dire-bear' } }); seat(seat(t, 'B', 3, 3, -4), 'A', 9, 0, 0);
    t.set((s) => { const u = s.units[t.id('A')]; u.at = 'swallowed'; u.by = t.id('B'); moved(s); });
    t.run((g) => g.push('back', { u: t.id('A') }));
    expect(t.u('A').at).toBe('in'); expect(at(t)[2]).toBe(-4);
  });
});
