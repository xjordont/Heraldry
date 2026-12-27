// What the interface asks before a player commits: legal answers to a question about targets, the squares of an area, the way to somebody out of
// reach, and what a Reaction or a Luck Point is worth.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Roll, type Table } from '../kit.ts';
import { advice, bindAdvice } from '../../src/engine/advice.ts';
import { picker } from '../../src/ai/random.ts';
import type { Approach } from '../../src/engine/api.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { G, run } from '../../src/engine/core.ts';
import { ctx, listens } from '../../src/engine/flow.ts';
import { step } from '../../src/engine/index.ts';
import { attackOdds } from '../../src/engine/odds.ts';
import { preview } from '../../src/engine/preview.ts';
import { moved, touch } from '../../src/engine/query.ts';
import { cells, pieceAt, reaches, unitsAt } from '../../src/engine/space.ts';
import { selNo } from '../../src/engine/target.ts';
import { attacksOf, gear } from '../../src/engine/unit.ts';
import { makeRng } from '../../src/engine/rng.ts';
import { viewFor } from '../../src/engine/view.ts';
import type { ActionDecl, Ask, CondName, Decision, Op, PowerSpec, ReactSpec, Sel, State, TargetSpec } from '../../src/engine/types.ts';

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
    expect(Object.keys(q).sort()).toEqual(['approach', 'area', 'luck', 'react', 'selects']);
    expect(q.selects(t.ask!, []).units).toEqual([]);
    expect(q.area(t.id('A'), 'power:pow.arcane.burning-hands', [{ dir: t.u('W').sq }])).toContain(t.sq(2, 0));
  });
});

/** An attack with the first natural attack of a Monster, or the first weapon of anybody else, up to the first question about it. */
const strike = (t: Table, by: string, at: string | string[], x: One = {}): Ask => {
  t.stop = true;
  t.run((g) => { const u = g.s.units[t.id(by)]; if (u.mon) u.acting = true; const nat = u.weapons.length ? undefined : attacksOf(g.s, u).find((a) => a.nat)?.nat; g.push('attack', { u: u.id, w: nat ? -1 : 0, ...(nat ? { nat } : {}), how: 'melee', t: [at].flat().map((y) => t.id(y)), ...x }); });
  return t.ask!;
};
describe('a Reaction prompt', () => {
  /** The ogre rolls 1d12 + 2, and Blackknife wears a Leather Coat, which stops 1d2. */
  const ogre = (x: One = {}): Table => put(['AM..', '....'], { A: { hero: 'hero.basic.blackknife', hp: 8, ...x }, M: { m: 'mon.basic.ogre' } });
  const of = (t: Table, q: Ask) => { const o = advice.react(viewFor(t.s, q.side), q)!; return { ...o, get: (name: string) => o.options.find((x) => x.id.includes(name))! }; };
  it('tells what comes without a Reaction, by the exact chances', () => {
    const t = ogre(), q = strike(t, 'M', 'A'), o = of(t, q);
    expect(q.point).toBe('react');
    // 8 HP are gone from a 7 on the die against 1 AV, and from an 8 against 2.
    expect(o).toMatchObject({ u: t.id('A'), ap: 3, enemies: 0, waits: true });
    expect(o.ko).toBeCloseTo(11 / 24, 6);
    expect(o.lo).toBeLessThan(o.avg); expect(o.hi).toBeGreaterThan(o.avg);
    expect(o.vague).toBeUndefined();
  });
  it('gives the chance of a Dodge and what is left after it', () => {
    const t = ogre(), q = strike(t, 'M', 'A'), o = of(t, q), d = o.get('dodge');
    // DEX +3 against 12: a 9 or more.
    expect(d.works).toBeCloseTo(0.6, 6);
    expect(d.ko).toBeCloseTo(o.ko * 0.4, 6);
    expect(d.avg).toBeCloseTo(o.avg * 0.4, 6);
    expect(d.ap).toBe(1); expect(d.last).toBeUndefined();
  });
  it('says when the last AP goes, and with it the activation', () => {
    const t = ogre({ ap: 1 }), o = of(t, strike(t, 'M', 'A'));
    expect(o).toMatchObject({ ap: 1, waits: true }); expect(o.get('dodge').last).toBe(true);
    const l = ogre({ ap: 1 }); l.set((s) => { s.units[l.id('A')].acted = true; });
    const p = of(l, strike(l, 'M', 'A'));
    expect(p.waits).toBe(false); expect(p.get('dodge').last).toBeUndefined();
  });
  it('knows a Parry with a Buckler, which has no dice of its own (4157)', () => {
    const t = put(['AM..', '....'], { A: hero({ rec: { items: [{ e: 'wpn.morningstar', q: 1 }, { e: 'shd.buckler', q: 1 }] } }, [3, 1, 0, 0]), M: { m: 'mon.basic.ogre' } }), q = strike(t, 'M', 'A'), o = of(t, q);
    const p = o.options.filter((x) => x.id.includes('parry'));
    expect(p.length).toBeGreaterThan(0);
    for (const x of p) { expect(x.avg).toBeLessThanOrEqual(o.avg); expect(x.note).toMatch(/Buckler rolls no dice/); }
  });
  it('knows a Block and a Parry', () => {
    const t = put(['AM..', '....'], { A: { hero: 'hero.basic.ironscar', hp: 8 }, M: { m: 'mon.basic.ogre' } }), o = of(t, strike(t, 'M', 'A'));
    expect(o.get('block').avg).toBeLessThan(o.avg - 2); expect(o.get('block').works).toBeUndefined();
    expect(o.get('block').note).toMatch(/^The .* adds 1d8 AV\.$/);
    const p = o.get('parry');
    expect(p.works).toBeGreaterThan(0.2); expect(p.works).toBeLessThan(0.6);
    // A Parry stops the weak rolls and lets the strong ones through. All 1s cost the AV as well, so the chance to be Knocked Out may even rise.
    expect(p.avg).toBeLessThan(o.avg); expect(p.ko).toBeGreaterThan(o.ko * (1 - p.works!));
  });
  it('counts what has been declared already', () => {
    const t = put(['AMB.', '....'], { A: { hero: 'hero.basic.ironscar', hp: 8 }, B: hero(), M: { m: 'mon.basic.ogre' } });
    const q = strike(t, 'M', 'A'), before = of(t, q);
    t.set((s) => { s.srcs[0].rx.push({ r: 'react.block', u: 0, for: 0, k: 'block', st: 0, ap: 1, nrg: 0 }); });
    expect(advice.react(t.s, q)!.avg).toBeCloseTo(before.get('block').avg, 6);
  });
  it('reads Reactions that rules give: less damage, another target, and none at all', () => {
    const rx = (id: string, x: Partial<ReactSpec>): string => { const r = `test.advice-${id}`; if (!C.rules.has(r)) C.addRule(r, r, { name: `Test ${id}`, reacts: [{ id, name: `Test ${id}`, on: 'declare', cost: { ap: 1 }, ...x }] }); return r; };
    const t = put(['AMB.', '....'], { A: { ...hero({ hp: 9 }), rules: [rx('ward-off', { effect: { k: 'cancel' }, protects: 'self' }), rx('soften', { effect: { k: 'reduce', roll: '1d6 + 2' }, protects: 'self' }), rx('harden', { effect: { k: 'none' }, protects: 'self', do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { mods: [{ q: 'av', v: 3 }] } }] })] }, B: { ...hero({ hp: 5 }), rules: [rx('step-in', { effect: { k: 'redirect', to: 'self' }, protects: 'tgt', who: 'ally', on: 'redirect' })] }, M: { m: 'mon.basic.ogre' } });
    let q = strike(t, 'M', 'A'), o = of(t, q);
    expect(q.u).toBe(t.id('B')); expect(o.u).toBe(t.id('A'));
    expect(o.get('step-in')).toMatchObject({ ko: 0, avg: 0 });
    // Against 5 HP and no AV: every 3 or more.
    expect(o.get('step-in').note).toContain('B takes it instead: 83% to be Knocked Out');
    t.answer('no'); q = t.ask!; o = of(t, q);
    expect(o.get('ward-off')).toMatchObject({ ko: 0, avg: 0 });
    expect(o.get('soften').avg).toBeLessThan(o.avg - 4); expect(o.get('soften').note).toBe('It takes 1d6 + 2 from the damage.');
    expect(o.get('harden').avg).toBeLessThan(o.avg - 2.5); expect(o.get('harden').avg).toBeGreaterThan(o.avg - 3.01);
    // A look changes nothing.
    expect(t.s.units[t.id('A')].rules.length).toBe(3);
  });
  it('is about the one in the greatest danger, and says what another faces', () => {
    const t = put(['A.B.', '.M..'], { A: { ...hero({ hp: 20 }), rec: { items: [] } }, B: hero({ hp: 5 }), M: { m: 'mon.basic.ogre' } });
    const q = strike(t, 'M', 'A'); t.set((s) => { s.srcs[0].tg.push(t.id('B')); s.srcs[0].aff.push(t.id('B')); });
    const l: Ask = { ...q, options: [...q.options, { ...q.options[0], id: `${t.id('B')}|react.dodge|${t.id('B')}`, u: t.id('B'), data: { for: t.id('B') } }] }, o = advice.react(t.s, l)!;
    expect(o.u).toBe(t.id('B'));
    expect(o.options.find((x) => x.id.startsWith(`${t.id('A')}|react.dodge`))).toMatchObject({ for: t.id('A') });
    expect(o.options.find((x) => x.id.startsWith(`${t.id('A')}|react.dodge`))!.note).toContain('Without it, A faces 5% to be Knocked Out, and 8.8 damage on average.');
  });
  it('counts the enemies who can still attack', () => {
    const wide = '.'.repeat(30), t = put([`AM${wide}F`, `N.${wide}.`, `${wide}..S`], { A: { hero: 'hero.basic.blackknife', hp: 8 }, M: { m: 'mon.basic.ogre' }, N: { m: 'mon.basic.goblin' }, F: { m: 'mon.basic.ogre' }, S: { m: 'mon.basic.goblin', group: 2, asleep: true } });
    // The attacker acts, F is too far away, and S is Asleep: N alone.
    t.set((s) => { s.units[t.id('M')].acting = true; });
    const q = strike(t, 'M', 'A');
    expect(of(t, q).enemies).toBe(1);
    t.set((s) => { s.units[t.id('N')].acted = true; });
    expect(of(t, q).enemies).toBe(0);
  });
  it('is vague when nobody is under attack, so that the interface asks', () => {
    const t = put(['AM..', '....', '....'], { A: { hero: 'hero.basic.ironscar' }, M: hero({ side: 1 }) });
    t.stop = true; t.start('M').move(3, 2);
    const q = t.ask!;
    expect(q).toMatchObject({ point: 'react', side: 0 });
    const o = of(t, q);
    expect(o).toMatchObject({ u: -1, ko: 0, avg: 0, vague: true });
    expect(o.get('reflex').note).toMatch(/damage to M on average, and (under 1|\d+)% to reduce it to 0 HP\./);
    expect(bindAdvice(() => t.s).react(q)).toBeNull();
  });
});

describe('a Luck Point', () => {
  const TRIP = 'pow.arcane.arcane-snare';
  /** Another text for a Power that no other test here uses. */
  const swap = (id: string, spec: Partial<PowerSpec> & { do: Op[] }): void => { C.powers.delete(id); C.addPower(id, spec as PowerSpec); };
  const of = (t: Table) => advice.luck(viewFor(t.s, t.ask!.side), t.ask!)!;
  const board = (a: One = {}, m = 'mon.basic.ogre'): Table => put(['AM..', '....'], { A: { hero: 'hero.basic.blackknife', hp: 8, luck: 1, ...a }, M: { m } });
  const dodged = (t: Table, ...d: Roll[]): Table => { t.dice(...d); strike(t, 'M', 'A'); t.answer(t.ask!.options.find((o) => o.id.includes('dodge'))!.id); return t.ask!.ctx.k === 'damage' ? t.answer('no') : t; };
  it('tells whether a failed Dodge is worth it: the chance of the Check, and what the blow does', () => {
    const t = dodged(board(), [12, 11], [20, 3]);
    expect(t.ask).toMatchObject({ point: 'luck', ctx: { k: 'check' } });
    // DEX +3 against 12: a 9 or more. The blow is known: 13, less 1 for the Leather Coat.
    const o = of(t);
    expect(o.better).toBeCloseTo(0.6, 6);
    expect(o).toMatchObject({ matters: true, stake: expect.stringMatching(/^Failing means \d+% to be Knocked Out, and \d+(\.\d)? damage on average\.$/) });
    expect(of(dodged(board({ hp: 1 }), [12, 11], [20, 3])).stake).toContain('100% to be Knocked Out');
    expect(of(dodged(board(), [12, 11], [20, 1])).stake).toMatch(/The natural 1 also means Prone\.$/);
  });
  it('sees nothing in a Check that passes, and what an enemy gains by one', () => {
    const t = dodged(board(), [12, 11], [20, 15]);
    expect(of(t)).toMatchObject({ matters: false, stake: 'The Check passes already.' });
    const r = put(['AB..', '....'], { A: { hero: 'hero.basic.blackknife', luck: 1 }, B: hero({ side: 1, luck: 1 }) });
    // Finesse Strike makes the 2 a 3 (gen.finesse-strike), which is no Critical Hit and rolls no other die.
    r.dice([4, 2], [20, 15]); strike(r, 'A', 'B');
    while (r.ask!.point === 'luck' && r.ask!.ctx.k === 'damage') r.answer('no');
    r.answer(r.ask!.options.find((o) => o.id.includes('dodge'))!.id);
    while (r.ask!.point === 'luck' && r.ask!.ctx.k === 'damage') r.answer('no');
    // B has DEX +2: a 10 or more, 55%, passed. A may make them roll again.
    expect(r.ask).toMatchObject({ point: 'luck', side: 0, ctx: { k: 'check' } });
    expect(of(r).better).toBeCloseTo(0.45, 6);
    expect(of(r)).toMatchObject({ matters: true, stake: expect.stringContaining('Failing would mean') });
  });
  it('weighs a damage roll for the one who dealt it', () => {
    const on = (roll: number): Table => { const t = put(['AM..', '....'], { A: { hero: 'hero.basic.ironscar', luck: 1 }, M: { m: 'mon.basic.ogre' } }), u = t.u('A'); t.stop = true; t.dice([gear(t.s, u).weapons[0].dice[0].sides, roll]); t.run((g) => g.push('attack', { u: u.id, w: 0, how: 'melee', t: [t.id('M')] })); return t; };
    const low = of(on(1)), mid = of(on(5));
    expect(low).toMatchObject({ matters: true, stake: 'A Total Miss deals no damage.' });
    // Anything but another 1 is better, unless the AV takes it all.
    expect(low.better).toBeGreaterThan(0.7); expect(low.better).toBeLessThan(1);
    expect(mid.matters).toBe(false); expect(mid.better).toBeLessThan(low.better);
  });
  it('weighs it for the one who suffers it', () => {
    const on = (hp: number, roll: number): Table => { const t = board({ hp }); t.dice([12, roll]); t.say(); strike(t, 'M', 'A'); if (t.ask!.point === 'react') t.answer('no'); return t; };
    const bad = on(8, 11), fair = on(30, 5);
    expect(bad.ask).toMatchObject({ point: 'luck', side: 0, ctx: { k: 'damage' } });
    // 13 less 1 or 2: Knocked Out for certain.
    expect(of(bad)).toMatchObject({ matters: true, stake: expect.stringMatching(/^This roll means 100% to be Knocked Out, and 11\.5 damage on average, for .+\.$/) });
    // Up to 6 on the die a new roll leaves some HP for sure, at 7 it depends on the AV: 7 of 12.
    expect(of(bad).better).toBeCloseTo(7 / 12, 6);
    expect(of(fair)).toMatchObject({ matters: false }); expect(of(fair).better).toBeCloseTo(4 / 12, 6);
  });
  it('names what a failed Check of a Power brings', () => {
    swap(TRIP, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'check', who: 't0', ab: 'STR', pass: [], fail: [{ op: 'cond', to: 'it', c: 'prone' }, { op: 'cond', to: 'it', c: 'slowed', until: 'roundEnd' }] }] } as never);
    const t = put(['A.B.', '....'], { A: caster(TRIP), B: hero({ side: 1, luck: 1 }) });
    t.stop = true; t.dice([20, 15], [20, 3]); t.run((g) => g.push('cast', { u: t.id('A'), p: TRIP, sel: [{ u: [t.id('B')] }] }));
    for (let i = 0; i < 6 && !(t.ask!.point === 'luck' && t.ask!.ctx.k === 'check' && t.ask!.ctx.u === t.id('B')); i++) t.answer('no');
    expect(of(t)).toMatchObject({ matters: true, stake: 'Failing means Prone and Slowed.' });
    expect(of(t).better).toBeCloseTo(0.55, 6);
  });
  it('says that a Power which fails has no effect', () => {
    swap(TRIP, { do: [] });
    const t = put(['A.B.', '....'], { A: { ...caster(TRIP), luck: 1 }, B: hero({ side: 1 }) });
    t.stop = true; t.dice([20, 2]); t.run((g) => g.push('cast', { u: t.id('A'), p: TRIP, sel: [{ u: [t.id('B')] }] }));
    for (let i = 0; i < 6 && t.ask!.point !== 'luck'; i++) t.answer('no');
    const o = of(t);
    expect(o.matters).toBe(true); expect(o.better).toBeGreaterThan(0.4); expect(o.better).toBeLessThan(0.8);
    expect(o.stake).toMatch(/^Failing means that .+ has no effect\.$/);
  });
  it('is null for any other question', () => {
    const t = board(); strike(t, 'M', 'A');
    expect(advice.luck(t.s, t.ask!)).toBeNull();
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
  /** Every Monster in turn steps up to a Hero and attacks. */
  const prompts = (point: 'react' | 'luck'): (() => unknown)[] => {
    const cases: (() => unknown)[] = [];
    for (let seed = 1; seed <= 2; seed++) for (const { id: m } of crowd(seed).s.units.filter((x) => x.mon)) {
      const t = crowd(seed), x = t.s.units[m], nat = attacksOf(t.s, x).find((a) => a.nat)?.nat, to = t.s.units.filter((y) => y.side === 0)[m % 4], w = t.s.map.w;
      t.stop = true; to.luck = 1;
      const old = x.sq, room = Array.from({ length: w * w }, (_, i) => i).find((i) => { x.sq = i; touch(t.s); return i % w < w - 2 && i < w * (w - 2) && reaches(t.s, x, to, 1) && cells(t.s, x).every((c) => !unitsAt(t.s, [c]).some((y) => y !== m) && !pieceAt(t.s, c)); });
      x.sq = room ?? old; touch(t.s); moved(t.s);
      if (room === undefined || !nat) continue;
      t.run((g) => g.push('attack', { u: m, w: -1, nat, how: 'melee', t: [to.id] }));
      for (let k = 0; k < 4 && t.ask?.point === 'react' && point === 'luck'; k++) t.answer('no');
      const q = t.ask, v = viewFor(t.s, 0);
      if (q?.point === point && q.side === 0) cases.push(() => { touch(v); return advice[point](v, q); });
    }
    expect(cases.every((f) => f() !== null)).toBe(true);
    return cases;
  };
  it('stays under 5 ms for a Reaction prompt and for Luck', () => {
    for (const k of ['react', 'luck'] as const) {
      const cases = prompts(k), x = worst(cases);
      say(k, x, cases.length);
      expect(cases.length).toBeGreaterThan(20); expect(x.worst).toBeLessThan(5);
    }
  });
  it('stays under 5 ms for the answers to a question, and for an area', () => {
    const sel: (() => unknown)[] = [], areas: (() => unknown)[] = [];
    for (let seed = 1; seed <= 4; seed++) {
      const t = crowd(seed), specs: TargetSpec[][] = [[{ t: 'unit', who: 'enemy', range: 24 }], [{ t: 'square', range: 24 }], [square], [{ t: 'area', range: 24, shape: { burst: 4 }, hits: 'enemy' }], [cone]];
      for (const l of specs) { const c = crowd(seed), q = asked(c, 'A', l), v = viewFor(c.s, 0); sel.push(() => { touch(v); return advice.selects(v, q, []); }); }
      const v = viewFor(t.s, 0), A = t.id('A'), at = v.units[A].sq, w = v.map.w;
      for (const d of [1, -1, w, -w]) areas.push(() => { touch(v); return advice.area(v, A, 'power:pow.arcane.burning-hands', [{ at, dir: at + d }]); });
      for (const dir of [at + 1, at + w]) areas.push(() => { touch(v); return advice.area(v, A, 'power:pow.arcane.grease', [{ at: at + 3, dir }]); });
    }
    for (const [k, l] of [['selects', sel], ['area', areas]] as const) { const x = worst(l); say(k, x, l.length); expect(x.worst).toBeLessThan(5); }
  });
});

describe('the odds against a sum by hand', () => {
  it('counts what answers the roll: Savage Attacks adds 2 to a Critical Hit with an exploding die (16723)', () => {
    // Great Falchion, 1d10 + 4, Graze 2: 0.2 for a natural 1, 7.6 for 2 to 9, and for a 10 a tenth of 14 + 5.5 / 0.9 + 2.
    const t = put(['....', '.AB.', '....', '....'], { A: { hero: 'hero.basic.gallowtusk' }, B: { m: 'mon.basic.skeleton-warrior' } }).start('A'), act = legal.declare(t.s, t.id('A'), 'attack:0', [{ u: [t.id('B')] }]);
    expect(preview(t.s, t.id('A'), act).odds[0].avg).toBeCloseTo(0.2 + 7.6 + (14 + 5.5 / 0.9 + 2) / 10, 1);
  });
  /** A Hero of Level 1 with a Longsword, 1d8: it deals nothing on a 1, so what a rule adds comes in seven cases of eight. */
  const wields = (x: One = {}, rec: One = {}): One => hero({ nrg: 9, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }], cls: 'cls.fighter', lvl: 1, nrgMax: 9, ...rec }, ...x });
  const look = (t: Table, b: string, ...at: string[]) => preview(t.s, t.id('A'), legal.declare(t.s, t.id('A'), b, [{ u: (at.length ? at : ['B']).map((k) => t.id(k)) }])).odds;
  /** The first attack, without rounding. */
  const blow = (t: Table) => attackOdds(t.s, t.u('A'), { w: 0, how: 'melee', t: [t.id('B')] }, t.u('B'));
  const duel = (a: One, b: One = {}): Table => put(['.AB...', '......'], { A: a, B: hero({ side: 1, ...b }) }).start('A');
  const rule = (id: string, x: One): string => { const r = `test.odds-${id}`; if (!C.rules.has(r)) C.addRule(r, r, { name: id, ...x } as never); return r; };
  it('counts what answers the declaration: 1 more for the first melee attack of a Soldier in a round (16690), and 2 for the first cantrip (3033)', () => {
    const t = duel(wields({ rules: ['bg.soldier'] })), p = duel(wields());
    expect(blow(t).avg - blow(p).avg).toBeCloseTo(7 / 8, 6);
    // The second attack of the round has nothing more.
    for (const x of [t, p]) { x.dice([8, 1]); x.act('attack:0', 'B'); }
    expect(blow(t).avg).toBeCloseTo(blow(p).avg, 6);
    const dart = 'pow.arcane.arcane-dart', cast = (talents: string[]): number => look(duel(wields({}, { cls: 'cls.wizard', powers: [dart], talents })), `power:${dart}`)[0].avg;
    expect(cast(['tal.wizard.empowered-cantrip']) - cast([])).toBeCloseTo(2, 6);
  });
  it('answers the question which of several effects comes first, and leaves the battle as it was', () => {
    const t = duel(wields({ rules: ['bg.soldier', rule('second', { on: [{ at: 'attackDeclared', do: [{ op: 'extra', to: 'targets', roll: '2' }] }] })] })), was = JSON.stringify(t.s);
    expect(blow(t).avg - blow(duel(wields())).avg).toBeCloseTo(3 * 7 / 8, 6);
    expect(JSON.stringify(t.s)).toBe(was);
  });
  it('counts what answers the roll of a Power: Wrath of Faith (2951), and the 1d8 of Stormcaller, unless its user has to choose whom (3203)', () => {
    const spark = 'pow.divine.sacred-spark', holy = (talents: string[]): number => look(duel(wields({}, { cls: 'cls.cleric', powers: [spark], talents })), `power:${spark}`)[0].avg;
    expect(holy(['tal.cleric.wrath-of-faith']) - holy([])).toBeCloseTo(2, 6);
    // One enemy in the Ritual, and then two: nobody knows yet whom the user takes.
    const storm = 'pow.druidic.seedbomb';
    const ritual = (talents: string[], C1: One = {}): number => { const x = put(['.AB...', '..C...'], { A: wields({}, { cls: 'cls.druid', powers: [storm], talents }), B: hero({ side: 1 }), ...C1 }).start('A'), z = x.u('B').sq; return preview(x.s, x.id('A'), legal.declare(x.s, x.id('A'), `power:${storm}`, [{ at: z, dir: z + 1 }])).odds.find((o) => o.u === x.id('B'))!.avg; };
    expect(ritual(['tal.druid.stormcaller']) - ritual([])).toBeCloseTo(4.5, 6);
    const two = { C: hero({ side: 1 }) };
    expect(ritual(['tal.druid.stormcaller'], two) - ritual([], two)).toBeCloseTo(0, 6);
  });
  it('counts harm that follows a hit, and only when there is one', () => {
    const more = rule('follow', { on: [{ at: 'attackDamaged', do: [{ op: 'lose', to: 'tgt', roll: '3' }] }] }), [a, b] = [blow(duel(wields())), blow(duel(wields({ rules: [more] })))];
    expect(a.none).toBeCloseTo(1 / 8, 9); expect(b.none).toBeCloseTo(1 / 8, 9);
    expect(b.avg - a.avg).toBeCloseTo(3 * 7 / 8, 6);
  });
  it('knows what may keep somebody above 0 HP: half of the time for a Pauper, once per adventure (16800)', () => {
    const a = look(duel(wields(), { hp: 5 }), 'attack:0')[0], t = duel(wields(), { hp: 5, rules: ['bg.pauper'] }), b = look(t, 'attack:0')[0];
    expect(a.ko).toBeGreaterThan(0.3);
    expect(b.ko).toBeCloseTo(a.ko / 2, 9);
    expect(b.avg).toBe(a.avg);
    t.set((s) => { s.units[1].used['adventure:bg.pauper#on.0'] = 1; });
    expect(look(t, 'attack:0')[0].ko).toBeCloseTo(a.ko, 9);
    // The same in a Reaction prompt, for the one who is asked.
    const asks = (rules: string[]) => { const x = put(['AM..', '....'], { A: hero({ hp: 6, rules }), M: { m: 'mon.basic.ogre' } }), q = strike(x, 'M', 'A'); return advice.react(viewFor(x.s, 0), q)!; };
    const [no, yes] = [asks([]), asks(['bg.pauper'])];
    expect(yes.ko).toBeCloseTo(no.ko / 2, 9);
    no.options.forEach((o, i) => expect(yes.options[i].ko).toBeCloseTo(o.ko / 2, 9));
  });
  it('follows several blows one after the other: whoever is left on 1 HP falls to the next one', () => {
    C.addPower('pow.arcane.arcane-snare', { target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'lose', to: 'tgt', roll: '5' }, { op: 'lose', to: 'tgt', roll: '5' }] } as unknown as PowerSpec);
    const ko = (hp: number): number => look(duel(wields({}, { cls: 'cls.wizard', powers: ['pow.arcane.arcane-snare'] }), { hp, rules: ['bg.pauper'] }), 'power:pow.arcane.arcane-snare')[0].ko;
    expect([ko(5), ko(10), ko(11)]).toEqual([1, 0.5, 0]);
  });
  it('stays under 5 ms for a prompt and a preview with rules on both sides', () => {
    const t = put(['.AB...', '......'], { A: { hero: 'hero.basic.sootfinger' }, B: wields({ side: 1, rules: ['bg.soldier', 'tal.ranger.monster-hunter', 'tal.cleric.wrath-of-faith'] }) }), q = strike(t, 'B', 'A'), v = viewFor(t.s, 0);
    const x = duel(wields({ rules: ['bg.soldier', 'tal.ranger.monster-hunter', 'tal.cleric.wrath-of-faith'] }), { rules: ['bg.pauper'] });
    for (const f of [() => { touch(v); advice.react(v, q); }, () => { touch(x.s); look(x, 'attack:0'); }]) { let best = Infinity; for (let i = 0; i < 40; i++) { const a = clock(); f(); best = Math.min(best, clock() - a); } expect(best).toBeLessThan(5); }
  });
});
describe('what a Reaction prompt counts', () => {
  const ask = (t: Table, by: string, at: string): { q: Ask; o: NonNullable<ReturnType<typeof advice.react>> } => { const q = strike(t, by, at); return { q, o: advice.react(viewFor(t.s, q.side), q)! }; };
  it('does not count the attacker as one more enemy, and says that they can attack again', () => {
    const t = put(['AV..', '....'], { A: hero({ ap: 3 }), V: hero({ side: 1, ap: 3 }) }), { o } = ask(t, 'V', 'A');
    expect(o).toMatchObject({ enemies: 0, again: true }); expect(o.folk).toMatchObject([{ u: t.id('A'), ap: 3, enemies: 0, again: true }]);
    const two = put(['AV..', '.W..'], { A: hero({ ap: 3 }), V: hero({ side: 1, ap: 3 }), W: hero({ side: 1, ap: 3 }) }), x = ask(two, 'V', 'A').o;
    expect(x).toMatchObject({ enemies: 1, again: true });
  });
});
describe('why a square cannot be chosen', () => {
  it('gives one reason: too far, not in LOS, or rock', () => {
    const t = put(['A..#........', '...#........', '...#........', '...#........'], { A: hero() }), u = t.s.units[t.id('A')], c = ctx({ self: u.id });
    const no = (x: number, y: number, spec: TargetSpec = square): string | null => selNo(t.s, u, [spec], [spec.t === 'area' ? { at: t.sq(x, y) } : { sq: [t.sq(x, y)] }], c), near: TargetSpec = { t: 'square', range: 2 };
    expect(no(3, 0)).toBe('That square is Blocking Terrain.'); expect(no(6, 0)).toBe('That square is not in LOS: something stands in the way.');
    expect(no(2, 3, near)).toBe('That square is out of range.'); expect(no(0, 0, near)).toBe('Somebody stands in that square.'); expect(no(1, 1, near)).toBeNull();
  });
});

describe('a Reflex Attack with a weapon that is not in hand yet (16172)', () => {
  it('has its odds in Learn to Play too, for every way that is offered', async () => {
    const { begin } = await import('../../src/game/battle.ts'), { makePlan } = await import('../../src/game/plan.ts'), { scripted } = await import('../../src/rival/scripted.ts');
    let seen = 0;
    for (let seed = 1; seed < 40 && seen < 3; seed++) {
      let s = begin(makePlan(db, { seed, mode: 'pvpve', scenario: 'scn.learn-1', size: 2, level: 1 })).state;
      for (let i = 0; i < 4000 && !s.over; i++) {
        const q = s.ask!, taken = q.point === 'react' ? q.options.findIndex((o) => o.id.includes('react.reflex-attack:g')) : -1;
        if (taken >= 0) { const o = advice.react(viewFor(s, q.side), q)!; seen++; expect(o.options.length).toBe(q.options.length - 1); expect(o.options[taken].note ?? '').toMatch(/damage to .* on average/); }
        s = step(s, scripted(viewFor(s, q.side), q, picker(seed + i), { react: 1 })).state;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
