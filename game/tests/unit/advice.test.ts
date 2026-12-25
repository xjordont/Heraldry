// What the interface asks before a player commits: legal answers to a question about targets, the squares of an area, the way to somebody out of
// reach, and what a Reaction or a Luck Point is worth.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { advice, bindAdvice } from '../../src/engine/advice.ts';
import { picker } from '../../src/ai/random.ts';
import type { Approach } from '../../src/engine/api.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { step } from '../../src/engine/index.ts';
import { preview } from '../../src/engine/preview.ts';
import { touch } from '../../src/engine/query.ts';
import { viewFor } from '../../src/engine/view.ts';
import type { Ask, Op, PowerSpec, Sel, TargetSpec } from '../../src/engine/types.ts';

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (x: One = {}, ab: Abs = [2, 2, 2, 2]): One => ({ plain: ab, hp: 20, ...x });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
/** A Power as a test needs it, unless the batch with the real one is there. */
const power = (id: string, spec: Partial<PowerSpec> & { do: Op[] }): string => { if (!C.powers.has(id)) C.addPower(id, spec as PowerSpec); return id; };
const caster = (...powers: string[]): One => hero({ nrg: 9, rec: { powers, nrgMax: 9, cls: 'cls.wizard' } });
const cone: TargetSpec = { t: 'area', shape: { cone: 3 }, hits: 'enemy' }, square: TargetSpec = { t: 'area', range: 18, shape: { rect: [4, 2] }, hits: 'enemy' };

let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => {
  db = await ready('monsters-basic');
  C.addPower('pow.arcane.burning-hands', { target: [cone], do: [{ op: 'damage', to: 'area', roll: '1d6 + INT', type: 'fire' }], emp: [{ nrg: 1, target: [{ ...cone, shape: { cone: 6 } }] }] } as unknown as PowerSpec);
  C.addPower('pow.arcane.grease', { target: [square], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] } as unknown as PowerSpec);
  power('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] });
});

/** A question about targets, as an effect asks it. */
const asked = (t: Table, who: string, specs: TargetSpec[], may = false): Ask => {
  t.stop = true;
  t.run((g) => { g.push('sel', { u: t.id(who), specs, c: { self: t.id(who), own: t.id(who), by: t.id(who), tgt: t.id(who), src: -1, it: -1 }, ...(may ? { may: 1 } : {}) }); });
  expect(t.ask?.domain).toBe('sel');
  return t.ask!;
};
describe('legal answers to a question about targets', () => {
  const rows = ['A..B....W', '.........', '...#.....'];
  const board = (): Table => put(rows, { A: hero(), B: hero(), W: hero({ side: 1 }) });
  it('lists units with the reason against each, and has no need left once it is answered', () => {
    const t = board(), q = asked(t, 'A', [{ t: 'unit', who: 'any', range: 5 }]);
    const l = advice.selects(viewFor(t.s, 0), q, []);
    expect(l.need).toMatchObject({ k: 'unit', i: 0, min: 1, max: 1 });
    expect(l.units.filter((x) => !x.no).map((x) => x.u)).toContain(t.id('B'));
    expect(l.units.find((x) => x.u === t.id('W'))?.no).toBeTruthy();
    const sel: Sel[] = [{ u: [t.id('B')] }];
    expect(advice.selects(t.s, q, sel).need).toBeUndefined();
    expect(legal.check(t.s, { n: q.n, act: { k: 'sel', sel } })).toBeNull();
  });
  it('goes on to the second choice, which may depend on the first', () => {
    const t = board(), q = asked(t, 'A', [{ t: 'unit', who: 'ally', range: 12 }, { t: 'square', range: 12, near: [0, 2] }]);
    const sel: Sel[] = [{ u: [t.id('B')] }], l = advice.selects(t.s, q, sel);
    expect(l.need).toMatchObject({ k: 'square', i: 1 });
    expect(l.squares.length).toBeGreaterThan(5);
    for (const sq of l.squares) expect(legal.check(t.s, { n: q.n, act: { k: 'sel', sel: [...sel, { sq: [sq] }] } })).toBeNull();
    const all = Array.from({ length: t.s.map.w * t.s.map.h }, (_, i) => i).filter((sq) => !l.squares.includes(sq));
    for (const sq of all) expect(legal.check(t.s, { n: q.n, act: { k: 'sel', sel: [...sel, { sq: [sq] }] } })).not.toBeNull();
  });
  it('asks for the origin of a cone, which is only the own square, and then for its direction', () => {
    const t = board(), q = asked(t, 'A', [cone]), at = t.u('A').sq;
    expect(advice.selects(t.s, q, [])).toMatchObject({ need: { k: 'area', i: 0 }, squares: [at] });
    const l = advice.selects(t.s, q, [{ at }]);
    expect(l.need?.k).toBe('dir');
    expect(l.squares.length).toBeGreaterThan(0);
    expect(legal.check(t.s, { n: q.n, act: { k: 'sel', sel: [{ at, dir: l.squares[0] }] } })).toBeNull();
    expect(advice.selects(t.s, q, [{ at, dir: l.squares[0] }]).need).toBeUndefined();
  });
  it('answers nothing for other questions', () => {
    const t = board().start('A');
    expect(advice.selects(t.s, t.ask!, [])).toMatchObject({ units: [], squares: [], min: 0, max: 0 });
  });
});
describe('the squares of an area', () => {
  const t = (): Table => put(['..........', '.A..W.....', '....W.....'.replace('W', '.'), '..........'], { A: caster('pow.arcane.burning-hands', 'pow.arcane.grease', 'pow.arcane.arcane-dart'), W: hero({ side: 1 }) }).start('A');
  it('are those that the preview shows, for a cone in every direction and with an option', () => {
    const x = t(), A = x.id('A'), b = 'power:pow.arcane.burning-hands';
    for (const opts of [undefined, ['emp:0']]) for (const dir of legal.targets(x.s, A, b, [], opts).squares) {
      const l = advice.area(x.s, A, b, [{ dir }], opts);
      expect(l.length).toBeGreaterThan(0);
      expect(l).toEqual(preview(x.s, A, legal.declare(x.s, A, b, [{ dir }], opts)).cells);
    }
    expect(advice.area(x.s, A, b, [])).toEqual([]);
  });
  it('are those of a rectangle, turned as chosen', () => {
    const x = t(), A = x.id('A'), b = 'power:pow.arcane.grease', at = x.sq(4, 1);
    expect(advice.area(x.s, A, b, [])).toEqual([]);
    for (const rot of [undefined, 1, 2, 3]) { const sel = [{ at, ...(rot === undefined ? {} : { rot }) }], l = advice.area(viewFor(x.s, 0), A, b, sel); expect(l).toHaveLength(8); expect(l).toEqual(preview(x.s, A, legal.declare(x.s, A, b, sel)).cells); }
  });
  it('are none for a button without an area', () => { const x = t(); expect(advice.area(x.s, x.id('A'), 'power:pow.arcane.arcane-dart', [{ u: [x.id('W')] }])).toEqual([]); expect(advice.area(x.s, x.id('A'), 'move', [])).toEqual([]); });
});

describe('the way to somebody out of reach', () => {
  const at = (t: Table, who: string, whom: string): Approach | null => advice.approach(viewFor(t.s, t.u(who).side), t.id(who), t.id(whom));
  const end = (a: Approach | null): number => a!.path.path.at(-1)![0];
  const iron = 'hero.basic.ironscar', goblin = 'mon.basic.goblin';
  it('walks beside the target for a melee weapon, and says what both cost', () => {
    const t = put(['A....W....'], { A: { hero: iron }, W: { m: goblin } }).start('A'), a = at(t, 'A', 'W');
    expect(a).toMatchObject({ mode: 'walk', ap: 2, path: { provokes: [], wakes: [] } });
    // The promise holds: the Move is legal, and the attack after it.
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: a!.path.path } });
    expect(t.no(a!.button, 'W')).toBeNull();
  });
  it('takes a square in sight and without Cover for a bow', () => {
    const t = put(['A..#......W', '...#.......', '...#.......', '...........', '...........'], { A: { hero: 'hero.basic.thornmere' }, W: { m: goblin } }).start('A'), a = at(t, 'A', 'W');
    expect(a!.button).toBe('attack:0');
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: a!.path.path } });
    expect(legal.targets(t.s, t.id('A'), 'attack:0', []).units.find((x) => x.u === t.id('W'))).toEqual({ u: t.id('W') });
  });
  it('shifts when a Move would provoke a Reflex Attack', () => {
    const t = put(['.....', '.AB..', '...W.', '.....'], { A: { hero: iron }, B: { m: goblin }, W: { m: goblin } }).start('A'), a = at(t, 'A', 'W');
    expect(a).toMatchObject({ mode: 'shift', ap: 2, path: { provokes: [] } });
    // Both squares beside W that A can shift to are 1" away.
    expect(a!.path.cost).toBeLessThanOrEqual(3);
  });
  it('says which Group it would wake', () => {
    const t = put(['A.......B', '.........', '....W....'], { A: { hero: iron }, B: { m: goblin, group: 2, asleep: true }, W: { m: goblin } }).start('A');
    expect(at(t, 'A', 'W')!.path.wakes).toEqual([2]);
  });
  it('finds nothing with too little AP, too far away, behind walls, or against an ally', () => {
    const rows = ['A....W....', '..........'], who = { A: { hero: iron }, W: { m: goblin } };
    expect(at(put(rows, who).start('A'), 'A', 'W')).not.toBeNull();
    expect(at(put(rows, { ...who, A: { hero: iron, ap: 1 } }).start('A'), 'A', 'W')).toBeNull();
    expect(at(put(['A......................W'], who).start('A'), 'A', 'W')).toBeNull();
    const shut = ['A..#W.', '...#..', ...Array.from({ length: 10 }, () => '...#..')];
    expect(at(put(shut, who).start('A'), 'A', 'W')).toBeNull();
    expect(at(put(rows, { A: { hero: iron }, W: { hero: iron } }).start('A'), 'A', 'W')).toBeNull();
    expect(at(put(rows, { ...who, A: { hero: iron, cond: { immobilized: true } } }).start('A'), 'A', 'W')).toBeNull();
  });
  it('agrees with every Move and Shift played out by the engine, over random boards', () => {
    const heroes = heroIds(), kinds = ['mon.basic.goblin', 'mon.basic.ogre', 'mon.learn.dire-wolf', 'mon.basic.skeleton-warrior'];
    let some = 0, none = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const pick = picker(seed), w = 13, h = 12, rows = Array.from({ length: h }, () => Array.from({ length: w }, () => '...........d#cd~1'[pick(17)]));
      const spot = (k: string, side: number): void => { for (;;) { const x = pick(w - side + 1), y = pick(h - side + 1); let ok = true; for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) if (/[A-Z]/.test(rows[y + j][x + i])) ok = false; if (!ok) continue; for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) rows[y + j][x + i] = '.'; rows[y][x] = k; if (side > 1) return; return; } };
      const kind = kinds[pick(kinds.length)], who: Record<string, One> = { A: { hero: heroes[pick(heroes.length)], ap: 2 + pick(2) }, W: { m: kind }, B: { m: 'mon.basic.goblin' } };
      for (const k of ['W', 'A', 'B']) spot(k, k === 'W' ? 2 : 1);
      let t: Table;
      try { t = put(rows.map((r) => r.join('') + '#'.repeat(24 - w)), who).start('A'); } catch { continue; }
      const A = t.id('A'), W = t.id('W'), a = at(t, 'A', 'W');
      let least = Infinity;
      // Nobody answers, so that every Move ends where it leads.
      const quiet = cloneState(t.s);
      for (const x of quiet.units) if (x.id !== A) x.cond.push({ c: 'stunned', by: -1 } as never);
      for (const mode of ['walk', 'shift'] as const) for (const sq of legal.targets(t.s, A, mode === 'walk' ? 'move' : 'shift', []).squares) {
        const p = legal.path(t.s, A, mode, sq);
        if (!p || p.risks.length) continue;
        const r = step(quiet, { n: quiet.ask!.n, act: mode === 'shift' ? { k: 'shift', path: p.path } : { k: 'move', mode, path: p.path } });
        if (r.state.ask?.point !== 'act' || r.state.units[A].sq !== sq) continue;
        for (const b of legal.actions(r.state, A)) if (/^(attack|nat):/.test(b.id) && !b.no && !legal.targets(r.state, A, b.id, []).units.find((x) => x.u === W)!.no) least = Math.min(least, t.u('A').ap - r.state.units[A].ap + b.cost.ap);
      }
      if (least < Infinity) { expect(a, `seed ${seed}`).not.toBeNull(); expect(a!.ap, `seed ${seed}`).toBeLessThanOrEqual(least); some++; } else none++;
      if (a) {
        const r = step(quiet, { n: quiet.ask!.n, act: a.mode === 'shift' ? { k: 'shift', path: a.path.path } : { k: 'move', mode: a.mode as 'walk', path: a.path.path } });
        if (r.state.units[A].sq === end(a)) { const b = legal.actions(r.state, A).find((x) => x.id === a.button)!; expect(b.no, `seed ${seed}`).toBeUndefined(); expect(legal.targets(r.state, A, a.button, []).units.find((x) => x.u === W)!.no, `seed ${seed}`).toBeUndefined(); expect(t.u('A').ap - r.state.units[A].ap + b.cost.ap).toBe(a.ap); }
      }
    }
    expect(some).toBeGreaterThan(8);
    expect(some + none).toBeGreaterThan(15);
  });
});
/** Every ready-made Hero of Basic Mode. */
const heroIds = (): string[] => db.heroes.all.filter((h) => h.id.startsWith('hero.basic.')).map((h) => h.id);

/** 8 Heroes and 24 Monsters on 36 by 36 squares, a third of them close together, with the first Hero choosing an action. */
function crowd(seed: number): Table {
  const pick = picker(seed), n = 36, kinds = ['mon.basic.goblin', 'mon.basic.skeleton-warrior', 'mon.basic.bandit', 'mon.basic.ogre', 'mon.learn.dire-wolf'], heroes = heroIds();
  const rows = Array.from({ length: n }, () => Array.from({ length: n }, () => '.nd1~sw2#cx'[pick(45)] ?? '.')), taken = new Set<number>(), who: Record<string, One> = {};
  for (let i = 0; i < 32; i++) {
    const side = i < 8 ? 1 : 3, k = String.fromCharCode(i < 26 ? 65 + i : 0x391 + i - 26);
    for (;;) {
      const near = i % 3 === 0, x = near ? 12 + pick(12) : pick(n - side), y = near ? 12 + pick(12) : pick(n - side), c: [number, number][] = [];
      for (let b = 0; b < side; b++) for (let a = 0; a < side; a++) c.push([x + a, y + b]);
      if (c.some(([a, b]) => taken.has(b * n + a))) continue;
      for (const [a, b] of c) { taken.add(b * n + a); rows[b][a] = '.'; }
      rows[y][x] = k;
      break;
    }
    who[k] = i < 8 ? { hero: heroes[pick(heroes.length)], side: i % 2 } : { m: kinds[pick(kinds.length)], group: 1 + (i % 6), ...(i % 6 === 5 ? { asleep: true } : {}) };
  }
  return put(rows.map((r) => r.join('')), who, { seed, apl: 4, round: 2 }).start('A');
}
const clock = (): number => Number(process.hrtime.bigint()) / 1e6;
describe('the way into the interface', () => {
  it('binds every question to the newest view', () => {
    const t = put(['A...W'], { A: caster('pow.arcane.burning-hands'), W: hero({ side: 1 }) }).start('A'), q = bindAdvice(() => viewFor(t.s, 0));
    expect(Object.keys(q).sort()).toEqual(['approach', 'area', 'selects']);
    expect(q.selects(t.ask!, []).units).toEqual([]);
    expect(q.area(t.id('A'), 'power:pow.arcane.burning-hands', [{ dir: t.u('W').sq }])).toContain(t.sq(2, 0));
  });
});

describe('what an answer costs', () => {
  /** The least of several times for each case, which is what it costs when no other program has the processor. The worst case has to keep the limit. */
  const worst = (cases: (() => unknown)[], reps = 12): { worst: number; mean: number } => {
    const l = cases.map(() => Infinity);
    for (let r = 0; r < reps; r++) cases.forEach((f, i) => { const a = clock(); f(); l[i] = Math.min(l[i], clock() - a); });
    return { worst: Math.max(...l), mean: l.reduce((a, b) => a + b, 0) / l.length };
  };
  const say = (name: string, x: { worst: number; mean: number }, n: number): void => { console.log(`${name}: ${x.mean.toFixed(2)} ms on average, ${x.worst.toFixed(2)} ms at worst (${n} cases, 8 Heroes and 24 Monsters)`); };
  it('stays under 5 ms for the way to anybody', () => {
    const cases: (() => unknown)[] = [];
    for (let seed = 1; seed <= 4; seed++) { const t = crowd(seed), v = viewFor(t.s, 0), A = t.id('A'); for (const x of v.units) if (x.side === 2) cases.push(() => { touch(v); return advice.approach(v, A, x.id); }); }
    const x = worst(cases);
    say('approach', x, cases.length);
    expect(x.worst).toBeLessThan(5);
  });
});
