// An independent look at what tests/unit/arena-1.test.ts corrected: flights through solid ground, combatants above one another in the middle of a movement, and states that were given away.
// The numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { moved } from '../../src/engine/query.ts';
import { ctx } from '../../src/engine/flow.ts';
import { step } from '../../src/engine/index.ts';
import { cells, occBut, on } from '../../src/engine/space.ts';
import { canPlace, grid, level } from '../../src/engine/geom.ts';
import type { Op, PathStep, RuleSpec, State } from '../../src/engine/types.ts';

const ID = 'fx.audit-arena-1.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 0, ...x });
const put = (rows: string[], who: Record<string, One>, more: One = {}): Table => table({ rows, who, ...more } as never);
const run = (t: Table, who: string, tgt: string, ops: Op[]): Table => {
  const ent = `${ID}p${n++}`, u = t.id(who);
  C.addProg(`${ent}#do`, ent, ops);
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
const lay = (t: Table, who: string, at: [number, number][], ops: Op[]): Table =>
  run(t, who, who, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', do: ops }] }, name: 'Laid', until: 'roundEnd' } as Op]).set((s) => { s.zones[s.zones.length - 1].cells = at.map(([x, y]) => t.sq(x, y)); s.terrKey = `audit${n++}`; });
const HALT: Op[] = [{ op: 'halt', who: 'it' }];
const xy = (t: Table, who: string): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
/** Everybody who shares a square with somebody else. */
const shared = (s: State): string[] => {
  const l = s.units.filter((u) => on(u)), out: string[] = [];
  for (const a of l) for (const b of l) if (a.id < b.id && cells(s, a).some((q) => cells(s, b).includes(q))) out.push(`${a.name}/${b.name}`);
  return out;
};
const wings = (d: number, more: RuleSpec['mods'] = []): string => rule('Wings', { mods: [{ q: 'fly', v: d }, ...more!] });
const ghost = (d: number): string => wings(d, [{ q: 'moveThrough', v: 'all' }]);
const line = (x: number, to: number, y = 0): [number, number][] => Array.from({ length: Math.abs(to - x) }, (_, i) => [x + (to > x ? i + 1 : -i - 1), y]);
const soar = (t: Table, path: [number, number][]): Table => t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path: path.map(([x, y]): PathStep => [t.sq(x, y), 'f']) } });
/** The movement of anybody, whoever controls them. */
const send = (t: Table, who: string, path: [number, number][], max = 40): Table => t.run((g) => g.push('move', { u: t.id(who), mode: 'fly', path: path.map(([x, y]) => [t.sq(x, y), 'f']), max }));
/** A small generator for the sweeps, so that each run plays the same boards. */
const dice = (seed: number): ((k: number) => number) => { let x = seed * 2654435761 >>> 0 || 1; return (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; }; };

beforeAll(async () => { await ready(); });

describe('a flight that ends early above others', () => {
  const both = (first: 'A' | 'B', b: One, a: One = {}): Record<string, One> => { const A = hero({ ap: 3, rules: [wings(10)], ...a }), B = hero(b); return first === 'A' ? { A, B } : { B, A }; };
  for (const first of ['A', 'B'] as const) {
    it(`above a Prone combatant, ${first} first in the list (1321, 1325)`, () => {
      const t = lay(put(['A..B......', '..........'], both(first, { cond: { prone: true } })), 'B', [[3, 0]], HALT).start('A');
      soar(t, line(0, 6));
      expect(xy(t, 'B')).toEqual([3, 0]); expect(xy(t, 'A')).not.toEqual([0, 0]); expect(shared(t.s)).toEqual([]);
    });
    it(`above a Knocked Out combatant, ${first} first in the list (1321, 1325)`, () => {
      const t = lay(put(['A..B......', '..........'], both(first, {})), 'B', [[3, 0]], HALT).set((s) => { s.units.find((u) => u.name === 'B')!.hp = 0; }).start('A');
      soar(t, line(0, 6));
      expect(shared(t.s)).toEqual([]);
    });
    it(`because the flier is Knocked Out above somebody, ${first} first in the list (1325, 4.4.10)`, () => {
      const t = lay(put(['A..B......', '..........'], both(first, {}, { hp: 3 })), 'B', [[3, 0]], [{ op: 'lose', to: 'it', roll: '30' } as Op]).start('A');
      soar(t, line(0, 6));
      expect(t.u('A').hp).toBe(0); expect(shared(t.s)).toEqual([]);
    });
  }
  it('a Large one above two others, one of them on a hill (1321, 1325)', () => {
    const t = lay(put(['A......', '...B...', '....2..', '.......', '.......'], { B: hero(), D: hero(), A: { m: 'mon.dire-bear', side: 0, rules: [wings(10)] } }), 'B', [[3, 1]], HALT);
    t.set((s) => { const d = s.units[t.id('D')]; d.at = 'in'; d.sq = t.sq(4, 2); d.z = 2; });
    send(t, 'A', line(0, 5));
    expect(t.u('A').sq).not.toBe(0); expect(shared(t.s)).toEqual([]);
    expect(t.u('A').z).toBe(level(grid(t.s), t.u('A').sq, t.u('A').sz));
  });
  it('where every square around is taken, it comes down on the nearest free one (4.4.10)', () => {
    const who: Record<string, One> = {}; for (const k of 'BCDEFGHIJ') who[k] = hero();
    who.A = hero({ ap: 3, rules: [wings(12)] });
    const t = lay(put(['..........', '....BCD...', 'A...EFG...', '....HIJ...', '..........'], who), 'F', [[5, 2]], HALT).start('A');
    soar(t, line(0, 8, 2));
    const [x, y] = xy(t, 'A');
    expect(shared(t.s)).toEqual([]); expect(Math.max(Math.abs(x - 5), Math.abs(y - 2))).toBe(2);
  });
});

describe('two sides that move one another', () => {
  const PUSH = (d: number): Op[] => [{ op: 'push', to: 'it', d, from: 'self' } as Op];
  for (const [what, ops] of [['pushed', PUSH(2)], ['pulled', [{ op: 'pull', to: 'it', d: 2, from: 'self' } as Op]], ['slid', [{ op: 'slide', to: 'it', d: 1, dir: 'random' } as Op]], ['shifted', [{ op: 'shift', who: 'it', d: 1 } as Op]]] as [string, Op[]][])
    it(`a flier who is ${what} above an enemy never stays there (1371, 1325)`, () => {
      for (const seed of [1, 2, 3, 4]) {
        const t = lay(put(['..........', 'A..B...C..', '..........'], { B: { m: 'mon.dire-wolf' }, C: hero({ side: 1 }), A: hero({ ap: 3, rules: [wings(10)] }) }, { seed }), 'C', [[3, 1]], ops).start('A');
        soar(t, line(0, 5, 1));
        expect(shared(t.s)).toEqual([]);
      }
    });
  it('the one below, moved while somebody is above, does not stay under them (1371)', () => {
    for (const ops of [[{ op: 'push', to: 'self', d: 1, from: 'it' }], [{ op: 'shift', who: 'self', d: 1 }], [{ op: 'teleport', who: 'self', d: 3 }]] as unknown as Op[][]) {
      const t = lay(put(['..........', 'A..B......', '..........'], { B: hero({ side: 1 }), A: hero({ ap: 3, rules: [wings(10)] }) }), 'B', [[3, 1]], ops).start('A');
      soar(t, line(0, 5, 1));
      expect(shared(t.s)).toEqual([]);
    }
  });
});

describe('a flight through solid ground', () => {
  it('that is halted inside a hill comes to a legal place, without the loss of a fall (1325, 4263, 7745)', () => {
    const t = lay(put(['A..222....', '...222....', '...222....'], { B: hero(), A: hero({ ap: 3, hp: 20, rules: [ghost(10)] }) }), 'A', [[4, 0]], HALT).start('A');
    soar(t, line(0, 7));
    const a = t.u('A');
    expect(shared(t.s)).toEqual([]); expect(a.z).toBe(level(grid(t.s), a.sq, a.sz)); expect(a.hp).toBe(20);
  });
  it('goes as far as was offered on boards of every kind (1325, R-257)', () => {
    let played = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = dice(seed), rows = Array.from({ length: 10 }, () => Array.from({ length: 14 }, () => '......11223'[r(11)]).join(''));
      const t = put(rows, { A: hero({ ap: 3, rules: [seed % 3 ? ghost(6) : wings(6)] }) });
      t.set((s) => { const u = s.units[0]; u.at = 'in'; u.sz = (seed % 2 ? 1 : 2) as never; u.sq = t.sq(2 + r(9), 2 + r(5)); u.z = level(grid(s), u.sq, u.sz); }).start('A');
      const was = t.s, ends = Array.from({ length: 140 }, (_, i) => t.sq(i % 14, (i / 14) | 0)).map((q) => ({ q, p: legal.path(was, 0, 'fly', q) })).filter((x) => x.p && x.p.path.length);
      for (let i = 0; i < 6 && ends.length; i++) {
        const { q, p } = ends[r(ends.length)];
        t.s = was; t.ev = [];
        t.decide({ n: was.ask!.n, act: { k: 'move', mode: 'fly', path: p!.path } });
        expect([seed, t.u('A').sq, t.u('A').z, t.evs('move.end')[0]?.why]).toEqual([seed, q, level(grid(t.s), q, t.u('A').sz), undefined]);
        played++;
      }
    }
    expect(played).toBeGreaterThan(200);
  });
});

describe('a crowd', () => {
  it('nobody shares a square after a flight that something stops, pushes, or knocks out halfway (1321, 1371)', () => {
    const OPS: Op[][] = [HALT, [{ op: 'push', to: 'it', d: 2, from: 'self' }], [{ op: 'pull', to: 'it', d: 3, from: 'self' }], [{ op: 'lose', to: 'it', roll: '99' }], [{ op: 'cond', to: 'it', c: 'immobilized', until: 'roundEnd' }], [{ op: 'cond', to: 'it', c: 'prone' }], [{ op: 'shift', who: 'it', d: 1 }], [{ op: 'teleport', who: 'it', d: 2 }]] as unknown as Op[][];
    let stopped = 0;
    for (let seed = 1; seed <= 160; seed++) {
      const r = dice(seed + 1000), who: Record<string, One> = {}, w = 16, grid0 = Array.from({ length: 10 }, () => Array.from({ length: w }, () => '.........12'[r(11)]));
      for (let i = 0; i < 9; i++) who['BCDEFGHIJ'[i]] = i % 3 === 2 ? { m: 'mon.dire-wolf' } : hero({ side: i % 2 });
      const A = r(2) ? { m: 'mon.dire-bear', side: 0, rules: [wings(20)] } : hero({ rules: [r(2) ? wings(20) : ghost(20)] });
      const t = put(grid0.map((l) => l.join('')), r(2) ? { ...who, A } : { A, ...who }, { seed });
      t.set((s) => {
        const seat = (k: string, x: number, y: number): boolean => { const u = s.units[t.id(k)], q = t.sq(x, y), l = cells(s, { ...u, sq: q }); if (x + u.sz > w || y + u.sz > 10 || s.units.some((v) => on(v) && cells(s, v).some((c) => l.includes(c)))) return false; u.at = 'in'; u.sq = q; u.z = level(grid(s), q, u.sz); return true; };
        for (const u of s.units) { u.at = 'off' as never; u.sq = -1; }
        seat('A', 0, 4);
        for (const k of Object.keys(who)) for (let i = 0; i < 50 && !seat(k, 3 + r(8), 2 + r(6)); i++);
      });
      expect(shared(t.s)).toEqual([]);
      const col = 4 + r(6), kind = r(OPS.length);
      lay(t, 'B', Array.from({ length: 10 }, (_, y) => [col, y]), OPS[kind]);
      send(t, 'A', line(0, 13, 4), 60);
      if (xy(t, 'A')[0] !== 13) stopped++;
      expect([seed, kind, shared(t.s)]).toEqual([seed, kind, []]);
    }
    expect(stopped).toBeGreaterThan(60);
  });
  it('nobody who walks, flies, or goes through everything ends in the space of another, in the air, or in Impassable Terrain, whatever happens on the way (1321, 1371, 1892)', () => {
    const OPS = [HALT, [{ op: 'push', to: 'it', d: 2, from: 'self' }], [{ op: 'pull', to: 'it', d: 3, from: 'self' }], [{ op: 'lose', to: 'it', roll: '99' }], [{ op: 'cond', to: 'it', c: 'immobilized', until: 'roundEnd' }], [{ op: 'cond', to: 'it', c: 'prone' }], [{ op: 'shift', who: 'it', d: 1 }], [{ op: 'teleport', who: 'it', d: 2 }], [{ op: 'cond', to: 'it', c: 'slowed', until: 'roundEnd' }], [{ op: 'place', who: 'it' }], [{ op: 'shift', who: 'self', d: 1 }], [{ op: 'push', to: 'self', d: 1, from: 'it' }], [{ op: 'terrain', at: 'it', h: 3 }]] as unknown as Op[][];
    const bad: string[] = []; let played = 0, stopped = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const r = dice(seed + 5000), rows = Array.from({ length: 10 }, () => Array.from({ length: 16 }, () => '..............1123oi'[r(20)]).join('')), who: Record<string, One> = {};
      for (let i = 0; i < 10; i++) who['BCDEFGHIJK'[i]] = i % 4 === 3 ? { m: 'mon.dire-wolf' } : hero({ side: i % 4 === 2 ? 1 : 0, hidden: i % 4 === 2 });
      const how = r(4), rules = [() => [], () => [rule('Ghost', { mods: [{ q: 'moveThrough', v: 'all' }] })], () => [wings(8)], () => [ghost(8)]][how]();
      const A = hero({ ap: 3, spd: 8, rules }), t = put(rows, r(2) ? { ...who, A } : { A, ...who }, { seed });
      t.set((s) => {
        for (const u of s.units) { u.at = 'off' as never; u.sq = -1; }
        for (const k of ['A', ...Object.keys(who)]) {
          const u = s.units[t.id(k)];
          if (k === 'A') u.sz = r(3) as never;
          for (let i = 0; i < 80 && !on(u); i++) { const q = t.sq(r(14), r(8)); if (canPlace(grid(s), occBut(s, u.id), q, u.sz, u.id)) { u.at = 'in'; u.sq = q; u.z = level(grid(s), q, u.sz); moved(s); } }
        }
      });
      if (!on(t.u('A'))) continue;
      const kind = r(OPS.length), spots = t.s.units.filter((u) => on(u) && u.name !== 'A').flatMap((u) => cells(t.s, u)).filter(() => r(3) === 0);
      lay(t, r(2) ? 'B' : 'C', spots.map((q) => [q % t.s.map.w, (q / t.s.map.w) | 0]), OPS[kind]).start('A');
      const mode = how > 1 ? 'fly' : 'walk', ends = Array.from({ length: 160 }, (_, i) => t.sq(i % 16, (i / 16) | 0)).map((q) => legal.path(t.s, t.id('A'), mode, q)).filter((p) => p?.path.some(([q]) => spots.includes(q)));
      if (!ends.length) continue;
      const p = ends[r(ends.length)]!;
      t.decide({ n: t.s.ask!.n, act: { k: 'move', mode, path: p.path } });
      played++; if (t.u('A').sq !== p.path[p.path.length - 1][0]) stopped++;
      for (const x of shared(t.s)) bad.push(`${seed}: ${x} share a space`);
      for (const u of t.s.units) if (on(u)) { if (u.z !== level(grid(t.s), u.sq, u.sz)) bad.push(`${seed}: ${u.name} is not on the ground`); if (cells(t.s, u).some((c) => t.s.map.type[c] > 1 && t.s.map.elev[c] >= 0)) bad.push(`${seed}: ${u.name} is in Impassable Terrain`); }
    }
    expect(bad).toEqual([]);
    expect(played).toBeGreaterThan(100); expect(stopped).toBeGreaterThan(50);
  });
  it('whoever may Shift in the middle of a flight, above another, can take every square that is offered (1351, 1321)', () => {
    for (const d of [1, 2]) {
      const t = lay(put(['........', '........', 'A..B....', '....C...', '........'], { B: hero(), C: { m: 'mon.dire-wolf' }, A: hero({ ap: 3, rules: [wings(10)] }) }), 'B', [[3, 2]], [{ op: 'shift', who: 'it', d, may: true } as Op]).start('A');
      t.stop = true; soar(t, line(0, 6, 2));
      const s = t.s, q = s.ask!, offered = legal.askMoves(s, q).cost; let taken = 0;
      for (let sq = 0; sq < offered.length; sq++) if (offered[sq] > 0) {
        let y = step(s, { n: q.n, act: { k: 'shift', path: legal.askPath(s, q, sq)!.path } }).state;
        for (let i = 0; i < 20 && y.ask && y.ask.point !== 'act'; i++) y = step(y, legal.fallback(y, y.ask)).state;
        expect([y.units[q.u].sq, shared(y)]).toEqual([sq, []]); taken++;
      }
      expect(taken).toBeGreaterThan(5);
    }
  });
});

describe("Vane's Formula", () => {
  it('lengthens a spell by 1 round, also when two of its parts hold one record of their end (5012)', () => {
    const spell = 'pow.arcane.mana-shield', t = put(['A...'], { A: hero({ hp: 20 }) }), until = { t: 'roundEnd', r: 1 };
    t.set((s) => { s.units[0].cond.push({ c: 'slowed', ent: spell, by: 0, until } as never, { c: 'weakened', ent: spell, by: 0, until } as never); });
    const was = t.s, copy = JSON.stringify(was);
    t.say('4 HP', 'mana').run((g) => g.push('x:items-5.formula', { c: ctx({ self: 0, own: 0 }) }));
    // 4 HP buy two rounds, both for the one spell there is.
    expect(t.u('A').cond.filter((c) => c.ent === spell).map((c) => (c.until as { r: number }).r)).toEqual([3, 3]);
    expect(JSON.stringify(was)).toBe(copy);
  });
});
