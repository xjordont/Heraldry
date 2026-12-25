// What the interface asks before a player commits: legal answers to a question about targets, the squares of an area, the way to somebody out of
// reach, and what a Reaction or a Luck Point is worth.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Ev, type Roll, type Table } from '../kit.ts';
import { advice, bindAdvice } from '../../src/engine/advice.ts';
import { picker } from '../../src/ai/random.ts';
import type { Approach } from '../../src/engine/api.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { G, run } from '../../src/engine/core.ts';
import { listens } from '../../src/engine/flow.ts';
import { step } from '../../src/engine/index.ts';
import { preview } from '../../src/engine/preview.ts';
import { moved, touch } from '../../src/engine/query.ts';
import { cells, pieceAt, reaches, unitsAt } from '../../src/engine/space.ts';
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
    r.dice([4, 3], [20, 15]); strike(r, 'A', 'B');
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

/* The oracle: what odds.ts, preview.ts, and advice.react promise, against 4,000 runs of the engine for each case. HS_SEED draws other cases. */
const RUNS = 4000;
interface Played { n: number; ko: number; none: number; avg: number; sd: number; pass: number; runs: number }
/** Plays one decision again and again, with no other Reaction and no Luck, and measures what `u` suffers. A Power counts only when it takes effect. */
function played(s: State, d: Decision, u: number, from = 1, runs = RUNS): Played {
  let n = 0, ko = 0, none = 0, sum = 0, sq = 0, pass = 0;
  /** An answer that has been found legal before. */
  const go = (c: State, x: Decision): Ev[] => { c.stack[c.stack.length - 1].v.$ = x.act ?? x.pick ?? null; c.ask = null; c.turnNo++; const g = new G(c); g.listens = (h) => listens(c, h); run(g); return g.ev; };
  for (let i = from; i < from + runs; i++) {
    const c = cloneState(s); c.rng = makeRng(Math.imul(i, 0x9e3779b1) >>> 0);
    const ev = go(c, d);
    for (let k = 0; k < 20 && c.ask && c.ask.point !== 'act' && c.ask.title !== 'idle'; k++) ev.push(...go(c, c.ask.options.some((o) => o.id === 'no') ? { n: c.ask.n, pick: ['no'] } : better(c)));
    let hurt = 0, down = false, took = true, ok = true;
    for (const e of ev) {
      if (e.t === 'cast.result') { took = !!e.ok; ok = !!(e.checked ?? e.ok); }
      if (e.u !== u) continue;
      if (e.t === 'damage') hurt += Number(e.n);
      // An Injury may give some HP back at once, so that the HP at the end tell nothing.
      if (e.t === 'hploss') { if (e.kind === 'loss') hurt += Number(e.asked); if (Number(e.now) <= 0) down = true; }
    }
    if (ok) pass++;
    if (!took) continue;
    n++; sum += hurt; sq += hurt * hurt; if (down) ko++; if (!hurt) none++;
  }
  return { n, ko: ko / n, none: none / n, avg: sum / n, sd: Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)), pass: pass / runs, runs };
}
/** Of two Light weapons the higher roll counts. */
const better = (c: State): Decision => {
  const q = c.ask!, f = c.stack[c.stack.length - 1], l = f.op === 'attack' ? (f.v.rolls as { r: { total: number } }[] | undefined) : undefined;
  return l?.length === 2 && q.options.length === 2 ? { n: q.n, pick: [q.options[l[1].r.total > l[0].r.total ? 1 : 0].id] } : legal.fallback(c, q);
};
/** What is more than four standard errors away. A chance of nearly nothing may still turn up four times. */
function differs(o: { ko: number; avg: number; none?: number; check?: number }, g: Played): string[] {
  const out: string[] = [], se = (p: number, n: number): number => Math.sqrt(Math.max(p * (1 - p), 1 / n) / n);
  const near = (k: string, want: number, got: number, e: number): void => { if (Math.abs(want - got) > 4 * e) out.push(`${k} ${want.toFixed(3)}, but played ${got.toFixed(3)}, ${Math.abs((want - got) / e).toFixed(1)} standard errors away`); };
  near('ko', o.ko, g.ko, se(o.ko, g.n)); near('avg', o.avg, g.avg, Math.max(g.sd, 1 / Math.sqrt(g.n)) / Math.sqrt(g.n));
  if (o.none !== undefined) near('none', o.none, g.none, se(o.none, g.n));
  if (o.check !== undefined) near('check', o.check, g.pass, se(o.check, g.runs));
  return out;
}
/** Among hundreds of comparisons one strays by chance now and then. So a difference is played again with other dice and ten times as many runs, which shows errors a third as large. */
function odd(o: { ko: number; avg: number; none?: number; check?: number }, s: State, d: Decision, u: number): string[] {
  if (!differs(o, played(s, d, u)).length) return [];
  const g = played(s, d, u, RUNS + 1, 10 * RUNS), bad = differs(o, g);
  console.log(`played again: avg ${o.avg.toFixed(3)} promised, ${g.avg.toFixed(3)} played; ko ${o.ko.toFixed(4)} promised, ${g.ko.toFixed(4)} played: ${bad.length ? 'an error' : 'chance'}`);
  return bad;
}
describe('the odds against the engine itself', () => {
  const pick = picker(Number(process.env.HS_SEED ?? 1)), one = <X>(l: readonly X[]): X => l[pick(l.length)], ailing: CondName[] = ['prone', 'stunned', 'weakened', 'blinded', 'immobilized', 'slowed', 'cursed', 'frightened', 'poisoned', 'burning'];
  const state = (): One => ({ ...(pick(3) ? {} : { cond: { [one(ailing)]: 2 } }), ...(pick(4) ? {} : { thp: 1 + pick(4) }) });
  const monsters = (): string[] => [...C.names.keys()].filter((k) => /^mon\.basic\.[a-z-]+$/.test(k)), foe = (): One => (pick(2) ? { hero: one(heroIds()), side: 1 } : { m: one(monsters()) });
  const tell = (what: string, n: number, bad: string[]): void => { console.log(`${what}: ${n} cases with ${RUNS} runs each, ${bad.length} of them differ`); expect(bad).toEqual([]); };
  const who = (t: Table, ...l: unknown[]): string => t.s.units.map((u, i) => `${l[i]} (${u.hp} HP${u.thp ? ` + ${u.thp}` : ''}${u.cond.map((c) => `, ${c.c}`).join('')})`).join(' against ');
  it('counts what answers the roll: Savage Attacks adds 2 to a Critical Hit with an exploding die (16723)', () => {
    // Great Falchion, 1d10 + 4, Graze 2: 0.2 for a natural 1, 7.6 for 2 to 9, and for a 10 a tenth of 14 + 5.5 / 0.9 + 2.
    const t = put(['....', '.AB.', '....', '....'], { A: { hero: 'hero.basic.gallowtusk' }, B: { m: 'mon.basic.skeleton-warrior' } }).start('A'), act = legal.declare(t.s, t.id('A'), 'attack:0', [{ u: [t.id('B')] }]);
    expect(preview(t.s, t.id('A'), act).odds[0].avg).toBeCloseTo(0.2 + 7.6 + (14 + 5.5 / 0.9 + 2) / 10, 1);
  });
  it('holds for attacks and Powers of ready-made Heroes', () => {
    const bad: string[] = [];
    const heroes = heroIds();
    let n = 0;
    for (let i = 0; n < 110 && i < 500; i++) {
      const h = heroes[i % heroes.length], rows = ['..............', pick(3) ? '.AB...........' : '.A......B.....', '..............', '..............'];
      const by = foe(), t = put(rows, { A: { hero: h, nrg: 9, ...(pick(5) ? {} : { hidden: true }), ...state() }, B: { ...by, ...state(), ...(pick(2) ? { hp: 3 + pick(8) } : {}) } }).start('A'), s = t.s, A = t.id('A'), B = t.id('B'), all: { b: string; act: ActionDecl; o: ReturnType<typeof preview> }[] = [];
      for (const b of legal.actions(s, A)) for (const opts of b.no || !/^(attack|power):/.test(b.id) ? [] : [undefined, ...(b.opts ?? []).filter((o) => !o.no && o.id !== 'sweep').map((o) => [o.id])]) {
        const a = t.u('A').sq, z = t.u('B').sq;
        for (const sel of [{ u: [B] }, { at: a, dir: z }, { at: z, dir: z + 1 }]) {
          const act = legal.declare(s, A, b.id, [sel], opts);
          if (legal.check(s, { n: s.ask!.n, act })) continue;
          const o = preview(s, A, act);
          if (o.odds.some((x) => x.u === B && x.avg > 0)) { all.push({ b: `${b.id}${opts ? ` with ${opts}` : ''}`, act, o }); break; }
        }
      }
      for (let k = 0; k < 3 && all.length; k++) {
        const x = all.splice(pick(all.length), 1)[0], o = x.o.odds.find((y) => y.u === B)!;
        n++;
        for (const y of odd({ ko: o.ko, avg: o.avg, none: o.none, ...(x.o.check !== undefined ? { check: x.o.check } : {}) }, s, { n: s.ask!.n, act: x.act }, B)) bad.push(`${who(t, h, by.hero ?? by.m)}, ${x.b}: ${y}`);
      }
    }
    expect(n).toBeGreaterThanOrEqual(110);
    tell('attacks and Powers', n, bad);
  }, 900_000);
  it('holds for Reactions to Monsters and to Heroes, and for none', () => {
    const bad: string[] = [];
    let n = 0;
    for (const h of heroIds()) for (const by of [{ m: one(monsters()) }, { hero: one(heroIds()), side: 1 }]) {
      const t = put(['....', '.AB.', '....', '....'], { A: { hero: h, hp: 4 + pick(10), ...state() }, B: { ...by, ...state() } }), q = strike(t, 'B', 'A'), A = t.id('A');
      if (q.point !== 'react') continue;
      const o = advice.react(viewFor(t.s, 0), q)!;
      for (const x of [{ id: 'no', ko: o.ko, avg: o.avg }, ...o.options]) { n++; for (const y of odd(x, t.s, { n: q.n, pick: [x.id] }, A)) bad.push(`${who(t, h, 'hero' in by ? by.hero : by.m)}, ${x.id}: ${y}`); }
    }
    expect(n).toBeGreaterThan(90);
    tell('Reactions', n, bad);
  }, 900_000);
});
