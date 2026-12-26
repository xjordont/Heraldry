// An independent look at what tests/unit/arena-2.test.ts corrected: movements that have to stop inside something solid, or in somebody else's space. The numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { step } from '../../src/engine/index.ts';
import { ctx } from '../../src/engine/flow.ts';
import { moved } from '../../src/engine/query.ts';
import { cells, on } from '../../src/engine/space.ts';
import type { Op, PathStep, RuleSpec, State, Unit } from '../../src/engine/types.ts';

const ID = 'fx.audit-arena-2.', OIL = 'pot.t4.oil-of-etherealness';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 3, hp: 20, ...x });
const put = (rows: string[], who: Record<string, One>, more: One = {}): Table => table({ rows, who, ...more } as never);
const STUCK: Op[] = [{ op: 'cond', to: 'it', c: 'immobilized' }], HURT: Op[] = [{ op: 'lose', to: 'it', roll: '3' } as Op], OUT: Op[] = [{ op: 'lose', to: 'it', roll: '99' } as Op];
/** Something happens to whoever enters these squares, by the hand of `who`. */
const lay = (t: Table, at: [number, number][], ops: Op[] = STUCK, who = 'A', more: One = {}): Table => {
  const ent = `${ID}p${n++}`, u = t.id(who);
  C.addProg(`${ent}#do`, ent, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: ops }] }, name: 'Laid', until: 'roundEnd', ...more } as unknown as Op]);
  t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
  return t.set((s) => { s.zones[s.zones.length - 1].cells = at.map(([x, y]) => t.sq(x, y)); s.terrKey = `audit2${n++}`; });
};
/** As the hazards of play are written: a flight enters where it lands (R-327). */
const COALS = { hazard: true, rule: { tags: ['dangerous'], on: ([['enters', 'enters'], ['moveEnd', 'moveEnd'], ['fell', 'lands']] as const).map(([hook, how]) => ({ at: hook, who: 'any', if: `treads(self, '${how}')`, do: [{ op: 'lose', to: 'self', roll: '3' }] })) } };
const oil = (sp = 12): string => rule('Oil', { mods: [{ q: 'moveThrough', v: 'all' }, { q: 'custom', if: "e('k') == 'nearest'" }, { q: 'fly', v: sp }, { q: 'speed', v: 6 }] });
const hover = (): string => rule('Hover', { mods: [{ q: 'custom', if: "e('k') == 'hover'" }] });
const line = (x: number, to: number, y = 0): [number, number][] => Array.from({ length: Math.abs(to - x) }, (_, i) => [x + (to > x ? i + 1 : -i - 1), y]);
type Way = 'walk' | 'fly';
const go = (t: Table, path: [number, number][], mode: Way = 'walk'): Table => t.decide({ n: t.s.ask!.n, act: { k: 'move', mode, path: path.map(([x, y]): PathStep => [t.sq(x, y), mode === 'fly' ? 'f' : 'w']) } } as never);
const send = (t: Table, who: string, path: [number, number][], mode: Way = 'walk', max = 60): Table => t.run((g) => g.push('move', { u: t.id(who), mode, path: path.map(([x, y]) => [t.sq(x, y), mode === 'fly' ? 'f' : 'w']), max }));
const at = (t: Table, who = 'A'): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
const has = (t: Table, c: string, who = 'A'): boolean => t.u(who).cond.some((x) => x.c === c);
const dice = (seed: number): ((k: number) => number) => { let x = seed * 2654435761 >>> 0 || 1; return (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; }; };

/* The oracle works from the map alone, and not from the engine's geometry. */
const foot = (s: State, sq: number, sz: number): number[] | null => { const { w, h } = s.map, k = Math.max(1, sz), x = sq % w, y = (sq / w) | 0; return x + k > w || y + k > h ? null : Array.from({ length: k * k }, (_, i) => sq + (i % k) + ((i / k) | 0) * w); };
const flat = (s: State, l: number[]): boolean => l.every((c) => s.map.type[c] < 2 && s.map.elev[c] === s.map.elev[l[0]]);
const free = (s: State, l: number[], u: Unit): boolean => !s.units.some((v) => v.id !== u.id && on(v) && cells(s, v).some((c) => l.includes(c)));
const good = (s: State, sq: number, u: Unit): boolean => { const l = foot(s, sq, u.sz); return !!l && flat(s, l) && free(s, l, u); };
/** 1" for each square and 1.5" for a diagonal (1329), between the centres. */
const far = (s: State, a: number, b: number): number => { const w = s.map.w, x = Math.abs(a % w - b % w), y = Math.abs(((a / w) | 0) - ((b / w) | 0)); return Math.max(x, y) + Math.min(x, y) / 2; };
const nearest = (s: State, sq: number, u: Unit): number[] => { const l = Array.from({ length: s.map.w * s.map.h }, (_, q) => q).filter((q) => good(s, q, u)), d = Math.min(...l.map((q) => far(s, sq, q))); return l.filter((q) => far(s, sq, q) === d); };

beforeAll(async () => { await ready(); });

describe('Oil of Etherealness (4263), by surprise', () => {
  for (const mode of ['walk', 'fly'] as Way[]) {
    it(`${mode}: whatever the Size, the ground, and the crowd, they end in one of the nearest legal spaces, and nobody falls`, () => {
      const bad: string[] = []; let placed = 0, asked = 0, stayed = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const r = dice(seed + 900), rows = Array.from({ length: 12 }, () => Array.from({ length: 18 }, () => '........##i12'[r(13)]).join('')), who: Record<string, One> = {};
        for (let i = 0; i < 8; i++) who['BCDEFGHI'[i]] = i % 4 === 3 ? { m: 'mon.dire-bear' } : hero({ side: i % 2, cond: i % 3 ? {} : { prone: true } });
        const A = hero({ rules: [oil(20)] }), t = put(rows, r(2) ? { ...who, A } : { A, ...who }, { seed });
        t.set((s) => {
          for (const u of s.units) { u.at = 'off' as never; u.sq = -1; }
          for (const k of ['A', ...Object.keys(who)]) { const u = s.units[t.id(k)]; if (k === 'A') u.sz = (1 + r(3)) as never; for (let i = 0; i < 80 && !on(u); i++) { const q = t.sq(r(17), r(11)); if (good(s, q, u)) { u.at = 'in'; u.sq = q; u.z = s.map.elev[q]; moved(s); } } }
          if (r(3) === 0) { const b = s.units[t.id('B')]; b.hp = 0; }
        });
        if (!on(t.u('A'))) continue;
        t.start('A');
        const ends = Array.from({ length: 216 }, (_, i) => t.sq(i % 18, (i / 18) | 0)).map((q) => legal.path(t.s, t.id('A'), mode, q)).filter((p) => p && p.path.length > 2);
        if (!ends.length) continue;
        const p = ends[r(ends.length)]!.path, k = 1 + r(p.length - 2), stop = p[k][0];
        // They cannot go on after that square.
        const id = t.id('A'); let hit = false;
        const before = new Set(p.slice(0, k).flatMap(([q]) => foot(t.s, q, t.u('A').sz)!).concat(cells(t.s, t.u('A'))));
        const fresh = foot(t.s, stop, t.u('A').sz)!.filter((c) => !before.has(c)); if (!fresh.length) continue;
        lay(t, fresh.map((c) => [c % t.s.map.w, (c / t.s.map.w) | 0]), STUCK, 'B');
        if (t.s.units.some((u) => u.id !== id && has(t, 'immobilized', u.name))) continue;
        const legalStop = good(t.s, stop, t.u('A')), want = legalStop ? [stop] : nearest(t.s, stop, t.u('A'));
        t.asked = []; t.ev = [];
        t.decide({ n: t.s.ask!.n, act: { k: 'move', mode, path: p } });
        hit = has(t, 'immobilized');
        if (!hit) continue;
        const u = t.u('A'), q = t.asked.find((x) => x.title.includes('nearest legal space'));
        if (legalStop) stayed++; else placed++;
        if (!want.includes(u.sq)) bad.push(`${seed}: ${at(t)} from ${stop % t.s.map.w},${(stop / t.s.map.w) | 0} Size ${u.sz}, and not ${want.map((x) => [x % t.s.map.w, (x / t.s.map.w) | 0].join())}`);
        if (u.z !== t.s.map.elev[u.sq]) bad.push(`${seed}: height ${u.z}`);
        if (has(t, 'prone') || t.evs('fall').length || u.hp !== 20) bad.push(`${seed}: fell`);
        if (!legalStop && (want.length > 1) !== !!q) bad.push(`${seed}: ${want.length} spaces, and ${q ? 'a' : 'no'} question`);
        if (q) { asked++; if (q.options.map((o) => o.sq).sort().join() !== want.slice().sort().join()) bad.push(`${seed}: other options`); }
      }
      expect(bad).toEqual([]); expect(placed).toBeGreaterThan(60); expect(asked).toBeGreaterThan(15); expect(stayed).toBeGreaterThan(20);
    });
    it(`${mode}: whoever is Knocked Out inside a wall lies in the nearest legal space, once`, () => {
      const t = lay(put(['A.###...', '..###...', '..###...'], { A: hero({ rules: [oil()] }), B: hero() }), [[4, 0]], OUT).start('A');
      go(t, line(0, 7), mode);
      expect([at(t), t.u('A').hp, t.u('A').z]).toEqual([[5, 0], 0, 0]);
    });
    it(`${mode}: pushed by an enemy in the middle of the wall, they are not left inside it`, () => {
      for (const op of ['push', 'pull', 'slide']) for (const x of [2, 3, 4]) {
        const t = lay(put(['..###...', 'A.###..B', '..###...'], { A: hero({ rules: [oil()] }), B: hero({ side: 1 }) }), [[x, 1]], [{ op, to: 'it', d: 1, from: 'own' } as unknown as Op], 'B').start('A');
        go(t, line(0, 6, 1), mode);
        expect([op, x, good(t.s, t.u('A').sq, t.u('A')), t.u('A').z]).toEqual([op, x, true, 0]);
      }
    });
    it(`${mode}: slid out of the space of a Large enemy, they do not end in it`, () => {
      for (const d of [1, 2]) for (const x of [2, 3]) {
        for (let seed = 1; seed <= 8; seed++) { const t = lay(put(['........', 'A.B.....', '........', '........'], { A: hero({ rules: [oil()] }), B: { m: 'mon.dire-bear' }, D: hero({ side: 1 }) }, { seed }), [[x, 1]], [{ op: 'slide', to: 'it', d, dir: 'random' } as unknown as Op], 'B').start('A');
        go(t, line(0, 6, 1), mode);
        expect([d, x, good(t.s, t.u('A').sq, t.u('A'))]).toEqual([d, x, true]); }
      }
    });
  }
  it('on the floor of a pit the nearest legal space may be on that floor (1321, 4263)', () => {
    const rows = Array.from({ length: 6 }, () => 'ooooooo..');
    // Without the Oil they would be back on that floor, so it is a place where they may stand.
    for (const drunk of [false, true]) {
      const t = put(rows, { A: hero({ rules: [drunk ? oil() : rule('Ghost', { mods: [{ q: 'moveThrough', v: 'all' }] })] }), B: hero({ side: 1 }) });
      t.set((s) => { for (const [k, x] of [['A', 0], ['B', 3]] as const) { const u = s.units[t.id(k)]; u.at = 'in'; u.sq = t.sq(x, 3); u.z = -4; } moved(s); });
      lay(t, [[3, 3]], STUCK, 'B').start('A');
      go(t, line(0, 5, 3));
      expect([drunk, t.u('A').z, far(t.s, t.u('A').sq, t.sq(3, 3))]).toEqual([drunk, -4, 1]);
    }
  });
  it('stopped in a space that its owner has just left, they stay there (1321)', () => {
    for (const mode of ['walk', 'fly'] as Way[]) {
      const t = lay(put(['.......', 'A.B....', '.......'], { A: hero({ rules: [oil()] }), B: hero({ side: 1 }) }), [[2, 1]], [{ op: 'teleport', who: 'own', d: 3 } as unknown as Op, ...STUCK], 'B').start('A');
      go(t, line(0, 5, 1), mode);
      expect([mode, at(t, 'B').join() !== '2,1', at(t)]).toEqual([mode, true, [2, 1]]);
    }
  });
  it('Monsters who arrive together in a crowd each find a legal space of their own, and so does whoever drank the Oil and stops among them (11037, 4263)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = put(['..#......', 'A.#......', '..#......', '..#......'], { A: hero({ rules: [oil(20)] }) }, { seed });
      const ent = `${ID}p${n++}`, a = t.id('A');
      C.addProg(`${ent}#do`, ent, [{ op: 'arrive', at: 'mark:here', units: [{ m: 'mon.dire-bear', n: '2' }, { m: 'mon.dire-wolf', n: '3' }] } as unknown as Op]);
      t.set((s) => { s.map.marks.here = [t.sq(4, 1)] as never; });
      t.run((g) => g.push('prog', { c: ctx({ self: a, tgt: a, by: a, own: a, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
      const l = t.s.units.filter((u) => on(u) && u.id !== a); expect(l.length).toBeGreaterThan(2);
      for (const u of l) expect([seed, u.name, good(t.s, u.sq, u)]).toEqual([seed, u.name, true]);
      const spot = cells(t.s, l[0])[0] % t.s.map.w, y = (cells(t.s, l[0])[0] / t.s.map.w) | 0;
      if (y !== 1 || spot < 3) continue;
      lay(t, [[spot, 1]]); send(t, 'A', line(0, spot + 6, 1), seed % 2 ? 'fly' : 'walk', 80);
      expect([seed, good(t.s, t.u('A').sq, t.u('A')), t.u('A').z]).toEqual([seed, true, 0]);
    }
  });
  it('two of them in one wall do not get the same space', () => {
    const t = lay(put(['A.###....', 'B.###....', '..###....'], { A: hero({ rules: [oil()] }), B: hero({ rules: [oil()] }) }), [[4, 0]]);
    send(t, 'A', line(0, 7)); expect(at(t)).toEqual([5, 0]);
    lay(t, [[4, 0]], STUCK, 'B');
    send(t, 'B', [[1, 1], [2, 0], [3, 0], [4, 0], [5, 1], [6, 1]]);
    expect(at(t, 'B')).toEqual([5, 1]);
  });
  it('each answer to the question holds after a save, and any other is refused', () => {
    const t = lay(put(['..###...', 'A.###...', '..###...'], { A: hero({ rules: [oil()] }) }), [[3, 1]]).start('A');
    t.stop = true; go(t, line(0, 6, 1));
    const s = t.s, q = s.ask!, text = JSON.stringify(s);
    expect(q.title).toContain('nearest legal space'); expect(q.options.map((o) => o.sq)).toEqual(nearest(s, t.sq(3, 1), s.units[t.id('A')])); expect(q.options.length).toBe(3);
    for (const o of q.options) { const y = step(cloneState(s), { n: q.n, pick: [o.id] } as never).state; expect([y.units[t.id('A')].sq, y.units[t.id('A')].z]).toEqual([o.sq, 0]); }
    let y: State | null = null; try { y = step(s, { n: q.n, pick: [String(t.sq(3, 1))] } as never).state; } catch { /* refused */ }
    if (y) expect(y.units[t.id('A')].sq).not.toBe(t.sq(3, 1));
    expect(JSON.stringify(s)).toBe(text);
  });
  it('a hoverer at some height comes out at that height, above the hazards of the ground (836, R-327)', () => {
    for (const [up, hp] of [[0, 17], [1, 20], [2, 20]] as const) for (const cover of [[[5, 0]], [[4, 0], [5, 0]]] as [number, number][][]) {
      const t = put(['A.###....', '..###....', '..###....'], { A: hero({ rules: [oil(20), hover()] }) });
      lay(lay(t, cover, HURT, 'A', COALS), [[4, 0]], STUCK, 'A').start('A');
      go(t, [...Array.from({ length: up }, (): [number, number] => [0, 0]), ...line(0, 7)], 'fly');
      expect([up, cover.length, at(t), t.u('A').z, has(t, 'prone')]).toEqual([up, cover.length, [5, 0], up, false]);
      expect([up, cover.length, t.u('A').hp]).toEqual([up, cover.length, hp]);
    }
  });
  it('a hoverer who is Knocked Out inside a wall hangs beside it, as they would over open ground (4289)', () => {
    for (const wall of ['###', '...']) {
      const t = lay(put([`A.${wall}....`, `..${wall}....`, `..${wall}....`], { A: hero({ rules: [oil(20), hover()] }) }), [[4, 0]], OUT, 'A').start('A');
      go(t, [[0, 0], [0, 0], ...line(0, 7)], 'fly');
      expect([wall, at(t), t.u('A').z, t.evs('fall').length]).toEqual([wall, wall === '###' ? [5, 0] : [4, 0], 2, 0]);
    }
  });
  it('a flier who drops out of a wall over a hazard on both sides of its edge enters it once', () => {
    const t = put(['A.###....', '..###....', '..###....'], { A: hero({ rules: [oil(20)] }) });
    lay(lay(t, [[4, 0], [5, 0], [6, 0]], HURT, 'A', COALS), [[4, 0]], STUCK, 'A').start('A');
    go(t, [[0, 0], ...line(0, 7)], 'fly');
    expect([at(t), t.u('A').z, t.u('A').hp]).toEqual([[5, 0], 0, 17]);
  });
  it('the hazard of the terrain where they are placed hurts once, whichever way they came', () => {
    const feature = { x: { name: 'Coals', hazard: { roll: '3', type: 'fire' } } };
    for (const mode of ['walk', 'fly'] as Way[]) {
      const t = lay(put(['..###xx..', 'A.###xx..', '..###xx..'], { A: hero({ rules: [oil(20)] }) }, { feature }), [[4, 1]], STUCK, 'A').start('A');
      go(t, line(0, 7, 1), mode);
      expect([mode, at(t), t.u('A').hp]).toEqual([mode, [5, 1], 17]);
    }
  });
});

describe('without the Oil: Incorporeal, and whoever may end in the air (1321, 1465, 7745, 4289)', () => {
  for (const kind of ['walk', 'fly', 'hover'] as const)
    it(`${kind}: whatever the Size, the ground, and the crowd, they are back at the last legal position, and nobody falls`, () => {
      const bad: string[] = [], mode: Way = kind === 'walk' ? 'walk' : 'fly'; let back = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const r = dice(seed + 7100), rows = Array.from({ length: 12 }, () => Array.from({ length: 18 }, () => '.........##12'[r(13)]).join('')), who: Record<string, One> = {};
        for (let i = 0; i < 8; i++) who['BCDEFGHI'[i]] = i % 4 === 3 ? { m: 'mon.dire-bear' } : hero({ side: i % 2 });
        const A = hero({ rules: ['sa.incorporeal', rule('Wings', { mods: [{ q: 'fly', v: 20 }, { q: 'speed', v: 6 }] }), ...(kind === 'hover' ? [hover()] : [])] }), t = put(rows, r(2) ? { ...who, A } : { A, ...who }, { seed });
        t.set((s) => {
          for (const u of s.units) { u.at = 'off' as never; u.sq = -1; }
          for (const k of ['A', ...Object.keys(who)]) { const u = s.units[t.id(k)]; if (k === 'A') u.sz = (1 + r(3)) as never; for (let i = 0; i < 80 && !on(u); i++) { const q = t.sq(r(17), r(11)); if (good(s, q, u)) { u.at = 'in'; u.sq = q; u.z = s.map.elev[q]; moved(s); } } }
        });
        if (!on(t.u('A'))) continue;
        t.start('A');
        const ends = Array.from({ length: 216 }, (_, i) => t.sq(i % 18, (i / 18) | 0)).map((q) => legal.path(t.s, t.id('A'), mode, q)).filter((p) => p && p.path.length > 2);
        if (!ends.length) continue;
        const p = ends[r(ends.length)]!.path, k = 1 + r(p.length - 2), stop = p[k][0], from = t.u('A').sq;
        const before = new Set([from, ...p.slice(0, k).map(([q]) => q)].flatMap((q) => foot(t.s, q, t.u('A').sz)!)), fresh = foot(t.s, stop, t.u('A').sz)!.filter((c) => !before.has(c)); if (!fresh.length) continue;
        lay(t, fresh.map((c) => [c % t.s.map.w, (c / t.s.map.w) | 0]), STUCK, 'B');
        // In the air it is no matter how the ground lies, as long as no wall and nobody is there.
        const may = (q: number): boolean => kind === 'hover' ? free(t.s, foot(t.s, q, t.u('A').sz)!, t.u('A')) && foot(t.s, q, t.u('A').sz)!.every((c) => t.s.map.type[c] < 2) : good(t.s, q, t.u('A'));
        // Without a place to hover, whoever is stopped above somebody falls (1325): the next tests look at that.
        if (kind === 'fly' && !free(t.s, foot(t.s, stop, t.u('A').sz)!, t.u('A'))) continue;
        const want = [from, ...p.slice(0, k + 1).map(([q]) => q)].filter(may).at(-1)!;
        t.ev = [];
        t.decide({ n: t.s.ask!.n, act: { k: 'move', mode, path: p } });
        if (!has(t, 'immobilized')) continue;
        const u = t.u('A'), top = Math.max(...foot(t.s, u.sq, u.sz)!.map((c) => t.s.map.elev[c]));
        if (want !== stop) back++;
        if (u.sq !== want) bad.push(`${seed}: ${at(t)}, Size ${u.sz}, and not ${want % t.s.map.w},${(want / t.s.map.w) | 0}, stopped at ${stop % t.s.map.w},${(stop / t.s.map.w) | 0}, ${good(t.s, stop, u) ? 'legal' : 'illegal'}, falls ${t.evs('fall').length}`);
        if (kind === 'hover' ? u.z < top : u.z !== top) bad.push(`${seed}: height ${u.z}, ground ${top}`);
        if (has(t, 'prone') || t.evs('fall').length || u.hp !== 20) bad.push(`${seed}: fell`);
      }
      expect(bad).toEqual([]); expect(back).toBeGreaterThan(20);
    });
  it('a Shift through the space of an enemy ends the same way', () => {
    for (const drunk of [true, false]) {
      const t = lay(put(['......', 'A.B...', '......'], { A: hero({ rules: [drunk ? oil() : 'sa.incorporeal'] }), B: hero({ side: 1 }) }), [[2, 1]], STUCK, 'B');
      t.run((g) => g.push('move', { u: t.id('A'), mode: 'shift', path: line(0, 4, 1).map(([x, y]) => [t.sq(x, y), 'w']), max: 20 }));
      expect([drunk, good(t.s, t.u('A').sq, t.u('A')), far(t.s, t.u('A').sq, t.sq(2, 1))]).toEqual([drunk, true, 1]);
    }
  });
});

describe('a flight that is stopped above somebody (1325, 4.4.10)', () => {
  const rows = ['..2......', 'A.B......', '.........'];
  const fall = (seed: number, up = 0, side = 0): Table => {
    const t = lay(put(rows, { A: hero({ rules: [rule('Wings', { mods: [{ q: 'fly', v: 20 }] })] }), B: hero({ side }) }, { seed }), [[2, 1]], STUCK, 'B').start('A');
    return go(t, [...Array.from({ length: up }, (): [number, number] => [0, 1]), ...line(0, 5, 1)], 'fly');
  };
  it('comes down on the ground of the square where they land, whichever of the equals it is', () => {
    const bad: string[] = [], seen = new Set<string>();
    for (const up of [0, 1, 3]) for (let seed = 1; seed <= 40; seed++) {
      const t = fall(seed, up), u = t.u('A'); seen.add(at(t).join());
      if (u.z !== t.s.map.elev[u.sq]) bad.push(`up ${up}, seed ${seed}: at ${at(t)} and ${u.z}", where the ground is ${t.s.map.elev[u.sq]}"`);
    }
    expect(bad).toEqual([]); expect(seen.size).toBeGreaterThan(1);
  });
  it('nobody falls upward: the nearest legal point is one below (1417)', () => {
    const bad: string[] = [];
    for (const up of [0, 1, 3]) for (let seed = 1; seed <= 40; seed++) for (const e of fall(seed, up).evs('fall') as unknown as { from: number; to: number }[]) if (e.to > e.from) bad.push(`up ${up}, seed ${seed}: from ${e.from} to ${e.to}`);
    expect(bad).toEqual([]);
  });
});
