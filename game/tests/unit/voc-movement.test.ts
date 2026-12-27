// Movement, forced movement, granted movement, falls, Speeds, and what a mover may ignore. The numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { attach } from '../../src/engine/unit.ts';
import { ctx, type Ctx } from '../../src/engine/flow.ts';
import { compile } from '../../src/engine/expr.ts';
import { lookCtx } from '../../src/engine/target.ts';
import { moverOf } from '../../src/engine/move.ts';
import { verifyPath, type Mover } from '../../src/engine/path.ts';
import { placeAt } from '../../src/engine/place.ts';
import { G2, losToSq, occ } from '../../src/engine/space.ts';
import { speed } from '../../src/engine/unit.ts';
import { nav, toward } from '../../src/monsters/route.ts';
import { CAUSE, TAG, type ActSpec, type CauseName, type Op, type PowerSpec, type RuleSpec, type TagName, type TerrainPatch } from '../../src/engine/types.ts';

const ID = 'fx.voc-movement.';
let n = 0;
const rule = (name: string, spec: RuleSpec, id = ID + name): string => { if (!C.rules.has(id)) C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 0, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, ap: 0, ...x });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
/** Runs ops as an effect of `who` that comes from the entry `ent`. */
const run = (t: Table, who: string, ops: Op[], x: Partial<Ctx> = {}, ent = `${ID}p${n++}`): Table => {
  C.addProg(`${ent}#do`, ent, ops);
  const u = who ? t.id(who) : -1;
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent, ...x }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
const on = (t: Table, who: string, tgt: string, ops: Op[], ent?: string): Table => run(t, who, ops, { tgt: t.id(tgt) }, ent);
/** A rule with one ability, and the button for it. */
const act = (name: string, a: Omit<ActSpec, 'id'>, more: RuleSpec = {}): { r: string; go: string } => { const r = rule(name, { ...more, acts: [{ id: 'go', name, ...a }] }); return { r, go: `ability:${r}#act.go` }; };
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
const says = (t: Table, e: string, who: string, tgt = who): unknown => compile(e)(lookCtx(t.s, ctx({ self: t.id(who), own: t.id(who), tgt: t.id(tgt) })));
const buttons = (t: Table): string[] => legal.actions(t.s, t.s.ask!.u).filter((x) => !x.no).map((x) => x.id);
const paint = (t: Table, cells: [number, number][], tags: TagName[], cause: CauseName[] = [], x: Partial<TerrainPatch> = {}): Table =>
  t.set((s) => { s.patches.push({ id: 900 + s.patches.length, cells: cells.map(([a, b]) => t.sq(a, b)), addTags: tags.reduce((k, y) => k | TAG[y], 0), ...(cause.length ? { cause: cause.reduce((k, y) => k | CAUSE[y], 0) } : {}), ...x }); s.terrKey = `test${n++}`; });
const box = (x: number, y: number, w: number, h = 1): [number, number][] => Array.from({ length: w * h }, (_, i) => [x + (i % w), y + ((i / w) | 0)]);
/** Inches that a walk along these squares costs with the Move action, or why it is not legal. */
const costs = (t: Table, who: string, path: [number, number][], o: Partial<Mover> = {}): number | string => {
  const u = t.u(who), v = verifyPath(G2(t.s), occ(t.s), { ...moverOf(t.s, u, 'walk', { act: 1 }), ...o }, path.map(([x, y]) => [t.sq(x, y), 'w']), 40);
  return v.ok ? v.cost / 2 : v.why;
};
const row = (x: number, to: number, y = 0): [number, number][] => Array.from({ length: Math.abs(to - x) }, (_, i) => [x + (i + 1) * Math.sign(to - x), y]);
const bad = (spec: RuleSpec): (() => unknown) => () => C.addRule(`${ID}bad${n++}`, ID, { name: 'Bad', ...spec });
const badOp = (o: One): (() => unknown) => () => C.addProg(`${ID}bad${n++}#do`, ID, [o as never]);

beforeAll(async () => { await ready(); });

describe('runs toward a target, and which movement it was', () => {
  // 2802: a melee attack after using Move to move at least 3" in a straight line toward the target deals 2 more damage.
  const CHARGE: RuleSpec = { mods: [{ q: 'dmg', v: 2, if: "atk.melee && run(self, tgt, 'act') >= 3" }] };
  // classes.12, heroes.10, monsters.3, monsters.4 (e('run'))
  it("run(self, tgt, 'act') is the longest straight run toward the target with the Move action (2802, 3002, 3231, 3235, 2626)", () => {
    const t = put(['A.....B', '', '', '....C'], { A: hero({ ap: 3, spd: 12, rules: [rule('Reckless Charge', CHARGE)] }), B: foe(), C: foe() }).start('A').move(5, 0);
    expect(says(t, "run(self, tgt, 'act')", 'A', 'B')).toBe(5);
    // Every square of the run must come closer to that target, and the last ones lead past C.
    expect(says(t, "run(self, tgt, 'act')", 'A', 'C')).toBeLessThan(5);
    // An unarmed attack deals 1 (1306), and 2 more after a run of 3".
    expect(lost(t.act('nat:wpn.unarmed-combat', 'B'), 'B')).toBe(1 + 2);
    const near = put(['A..B'], { A: hero({ ap: 3, rules: [rule('Reckless Charge', CHARGE)] }), B: foe() }).start('A').move(2, 0).act('nat:wpn.unarmed-combat', 'B');
    expect(lost(near, 'B')).toBe(1);
  });
  it('does not count a Shift, or a Move that a rule grants, but run() without the word does (2809, R-66, 7729)', () => {
    const smash = act('Smash', { cost: { ap: 2 }, target: [{ t: 'unit', who: 'enemy', range: 'global' }], do: [{ op: 'move', who: 'self', d: 6, straight: true, toward: 't0' }] });
    const t = put(['A.....B'], { A: hero({ ap: 3, rules: [smash.r] }), B: foe() }).start('A').say('East, 5').act(smash.go, 'B');
    expect(at(t, 'A')).toEqual([5, 0]);
    expect(says(t, "run(self, tgt, 'act')", 'A', 'B')).toBe(0);
    expect(says(t, 'run(self, tgt)', 'A', 'B')).toBe(5);
    const s = put(['A.B'], { A: hero({ ap: 3 }), B: foe() }).start('A').shift(1, 0);
    expect(says(s, 'run(self, tgt)', 'A', 'B')).toBe(0);
  });
  // heroes.9
  it('moveStart, moveStep, and moveEnd tell the action from granted movement, and a finished path from one that was cut short (2273)', () => {
    // 2273: once per round, after completing a Move, Shift 1".
    const grace = rule('Elven Grace', { on: [{ at: 'moveEnd', if: "e('act') && e('done') && kind != 'shift'", once: 'round', do: [{ op: 'shift', who: 'self', d: 1 }] }] });
    const t = put(['A.......'], { A: hero({ ap: 3, rules: [grace] }) }).start('A');
    t.stop = true;
    t.move(3, 0);
    expect(t.ask).toMatchObject({ domain: 'path', ctx: { mode: 'shift', max: 2 } });
    t.stop = false;
    t.answer('no');
    // A Shift is no Move (R-140), and neither is movement that a rule grants.
    const s = put(['A.......'], { A: hero({ ap: 3, rules: [grace] }) }).start('A');
    s.shift(1, 0);
    expect(s.asked).toEqual([]);
    const g = run(put(['A.......'], { A: hero({ ap: 3, rules: [grace] }) }), 'A', [{ op: 'move', who: 'self', d: 3, dir: '3', must: true }]);
    expect([at(g, 'A'), g.asked]).toEqual([[3, 0], []]);
    // Slipping on the way: the path was not completed.
    const cut = paint(put(['A.......'], { A: hero({ ap: 3, rules: [grace] }) }), box(1, 0, 6, 2), ['slippery']).start('A').dice([20, 2, 'Slippery']);
    cut.stop = true;
    cut.move(4, 0);
    expect(cut.ask?.domain).not.toBe('path');
  });
  it('the universal Shift alone goes 2" and through enemies (2637)', () => {
    const tumble = rule('Tumble', { mods: [{ q: 'custom', v: 2, if: "e('k') == 'shiftAction'" }, { q: 'moveThrough', if: "e('how') == 'shift' && e('act')" }] });
    const t = put(['#######', '#AB...#', '#######'], { A: hero({ ap: 3, rules: [tumble] }), B: foe() }).start('A');
    expect(legal.path(t.s, 0, 'shift', t.sq(3, 1))).not.toBeNull();
    expect(legal.path(t.s, 0, 'shift', t.sq(2, 1))).toBeNull();
    // Not with a Move, and not with a Shift that something else grants.
    expect(legal.path(t.s, 0, 'walk', t.sq(3, 1))).toBeNull();
    t.act('wait').end();
    t.stop = true;
    run(t, 'A', [{ op: 'shift', who: 'self', d: 2 }]);
    expect(legal.check(t.s, { n: t.ask!.n, act: { k: 'shift', path: [[t.sq(2, 1), 'w'], [t.sq(3, 1), 'w']] } })).not.toBeNull();
  });
  it('moveEnd says whether the way led through Cover or Difficult Terrain (2638)', () => {
    const camo = rule('Camouflage', { on: [{ at: 'moveEnd', if: "e('act') && kind != 'shift' && (e('cover') || e('difficult'))", once: 'act', do: [{ op: 'thp', to: 'self', n: 1 }] }] });
    const go = (rows: string[], x: number): number => put(rows, { A: hero({ ap: 3, spd: 12, rules: [camo] }) }).start('A').move(x, 0).u('A').thp;
    expect(go(['A.d....'], 4)).toBe(1);
    expect(go(['A.c....'], 4)).toBe(1);
    expect(go(['A......'], 4)).toBe(0);
  });
  // monsters.4
  it("moveEnd gives the longest straight run and the last square left, and counts per movement (9163, R-175)", () => {
    // 9163: moving at least 4" in a straight line leaves a hazard on the last square that the Monster leaves.
    const ember = rule('Ember Trail', { on: [{ at: 'moveEnd', if: "e('run') >= 4", do: [{ op: 'zone', at: '$left', name: 'Embers', hazard: true, rule: { on: [{ at: 'enters', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1d4', type: 'fire' }] }] }, until: 'roundEnd' }] }] });
    const go = (x: number, y: number, ...via: [number, number][]): Table => put(['A.......'], { A: hero({ ap: 3, spd: 16, rules: [ember] }) }).start('A').move(x, y, ...via);
    const t = go(4, 0);
    expect(t.s.zones.map((z) => z.cells)).toEqual([[t.sq(3, 0)]]);
    expect(go(3, 0).s.zones).toEqual([]);
    // 3" east and then 3" south: no run of 4".
    expect(go(3, 3, [3, 0]).s.zones).toEqual([]);
  });
  // gear.32
  it("e('jump') is the longest jump of the movement (4865)", () => {
    // 4865: jump up to 10" without a Check. After jumping at least 4", the next melee attack this round deals 3 more damage.
    const boots = rule('Boots of the Limitless Leap', { mods: [{ q: 'jumpFree', v: 10 }], on: [{ at: 'moveEnd', if: "e('jump') >= 4", do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Limitless Leap', mods: [{ q: 'dmg', v: 3, if: 'atk.melee', once: 'next' }] } }] }] });
    const go = (rows: string[], x: number): string[] => put(rows, { A: hero({ ap: 3, spd: 16, rules: [boots] }) }).start('A').dice().move(x, 0).u('A').rules.map((r) => r.r);
    const wall = '#'.repeat(24), pit = (k: number): string[] => [`A${'o'.repeat(k)}...`, wall];
    expect(go(pit(4), 5).length).toBe(2);
    expect(go(pit(2), 3).length).toBe(1);
  });
});

describe('forced movement', () => {
  const PUSH = (d: number, x: One = {}): Op[] => [{ op: 'push', to: 'tgt', d, ...x } as Op];
  const line = (a: One = {}, b: One = {}, rows = ['.....AB..........']): Table => put(rows, { A: hero(a), B: foe(b) });
  // gear.9
  it('forcedOn changes the distance for whoever is moved, never below 0 (4717, 4726, 4850)', () => {
    const less = rule('Stormwrack Plate', { mods: [{ q: 'forcedOn', v: -1, if: 'enemy(self, by)' }] });
    expect(at(on(line({}, { rules: [less] }), 'A', 'B', PUSH(3)), 'B')).toEqual([8, 0]);
    expect(at(on(line(), 'A', 'B', PUSH(3)), 'B')).toEqual([9, 0]);
    const belt = rule('Belt of the Titans', { mods: [{ q: 'forcedOn', v: -2 }] });
    const none = on(line({}, { rules: [belt] }), 'A', 'B', PUSH(1));
    expect([at(none, 'B'), none.evs('forced')]).toEqual([[6, 0], []]);
    // "Enemy forced movement": what an ally does goes the whole way.
    expect(at(on(put(['.....AB...'], { A: hero(), B: hero({ rules: [less] }) }), 'A', 'B', PUSH(3)), 'B')).toEqual([9, 0]);
  });
  // gear.9
  it('forcedBy changes it for whoever moves somebody, and e(ent) names the universal Push (4833)', () => {
    const gloves = rule('Deadhand Gauntlets', { mods: [{ q: 'forcedBy', v: 1, if: "e('ent') == 'act.push'" }, { q: 'tripSize', v: 1 }] });
    const go = (r: string[]): [number, number] => at(line({ ap: 3, plain: [2, 0, 0, 0], rules: r }).start('A').dice([20, 19], [20, 18]).act('push', 'B'), 'B');
    const [x] = go([]);
    expect(go([gloves])[0]).toBe(x + 1);
    // A Push of an ability is not the universal action.
    expect(at(on(line({ rules: [gloves] }), 'A', 'B', PUSH(3)), 'B')).toEqual([9, 0]);
  });
  // classes.27
  it("forcedBy with type 'may' lets its maker choose up to so much more (3079)", () => {
    const tk = rule('Master Telekinetic', { mods: [{ q: 'forcedBy', v: 4, type: 'may' }] });
    const t = line({ rules: [tk] }), u = line({ rules: [tk] }), v = line({ rules: [tk] });
    t.stop = true;
    on(t, 'A', 'B', PUSH(2));
    // From 1" to 6" (owner, D-322: a Push is "up to"), in the one direction that leads away in a straight line.
    const east = t.ask!.options.filter((o) => o.label.startsWith('East,')).map((o) => o.label.split(' ')[1]);
    expect(east).toEqual(['6"', '5"', '4"', '3"', '2"', '1"']);
    expect(t.ask!.options.some((o) => o.id === 'no')).toBe(false);
    expect(at(on(u.say('East, 5'), 'A', 'B', PUSH(2)), 'B')).toEqual([11, 0]);
    expect(at(on(v.say('East, 2'), 'A', 'B', PUSH(2)), 'B')).toEqual([8, 0]);
  });
  // powers-2.18
  it('a global forcedOn reaches everybody (7112)', () => {
    const wind = rule('Galefront', { mods: [{ q: 'forcedOn', v: 2, if: "kind == 'push'" }] });
    const go = (k: 'push' | 'slide'): [number, number] => { const t = line().set((s) => { s.global.push({ id: s.nextId++, r: wind, own: -1, d: { k: 'forever' } } as never); }); return at(on(t.say('East,'), 'A', 'B', [{ op: k, to: 'tgt', d: 2 }]), 'B'); };
    expect(go('push')).toEqual([10, 0]);
    expect(go('slide')).toEqual([8, 0]);
  });
  // consumables.28
  it('upTo: the controller chooses how far, or not at all, in one straight run (4395, 4443, 4541, 4577, R-108)', () => {
    const t = line();
    t.stop = true;
    on(t, 'A', 'B', [{ op: 'slide', to: 'tgt', d: 3, upTo: true }]);
    expect(t.ask!.options[0]).toEqual({ id: 'no', label: 'Do not move them' });
    expect(t.ask!.options.filter((o) => o.label.startsWith('East,'))).toHaveLength(3);
    t.answer('no');
    expect(at(t, 'B')).toEqual([6, 0]);
    expect(at(on(line().say('East, 2'), 'A', 'B', [{ op: 'slide', to: 'tgt', d: 3, upTo: true }]), 'B')).toEqual([8, 0]);
    // Half of their Speed, 5" for this one.
    expect(at(on(line().say('East, 2'), 'A', 'B', [{ op: 'slide', to: 'tgt', d: 'tgt.spd / 2', upTo: true }]), 'B')).toEqual([8, 0]);
    // Every other Slide is "up to" as well (owner, D-322), with the way that goes farthest first.
    const all = line();
    all.stop = true;
    on(all, 'A', 'B', [{ op: 'slide', to: 'tgt', d: 3 }]);
    expect(all.ask!.options.filter((o) => o.label.startsWith('East,'))).toHaveLength(3);
    expect(all.ask!.options.at(-1)!.id).toBe('stay');
  });
  // heroes.29
  it("collided says how, by what, and in which direction (2622, R-153)", () => {
    const vicious = rule('Vicious', { on: [{ at: 'collided', who: 'any', if: "same(by, self) && e('ent') == 'act.push'", do: [{ op: 'lose', to: 'it', roll: '1' }] }] });
    const rows = ['.....AB#...', '#######'];
    const t = put(rows, { A: hero({ ap: 3, plain: [2, 0, 0, 0], rules: [vicious] }), B: foe() }).start('A').dice([20, 19], [20, 18]).act('push', 'B');
    expect(t.evs('collision')).toHaveLength(1);
    expect(t.evs('hploss').filter((e) => e.u === 1 && e.asked === 1)).toHaveLength(1);
    const other = on(put(rows, { A: hero({ rules: [vicious] }), B: foe() }), 'A', 'B', PUSH(2));
    expect(other.evs('collision')).toHaveLength(1);
    expect(other.evs('hploss').filter((e) => e.u === 1 && e.asked === 1)).toHaveLength(0);
  });
  // scenarios.36
  it("slide { dir: '$d' } takes a 1d8 rolled once for everybody (11991)", () => {
    const t = put(['.....', '..A.B..'], { A: foe(), B: foe() }).dice([8, 5], [3, 2], [3, 1]);
    run(t, '', [{ op: 'set', key: 'd', v: '1d8' }, { op: 'each', of: 'any', do: [{ op: 'set', key: 'far', v: '1d3' }, { op: 'slide', to: 'it', d: '$far', dir: '$d' }] }]);
    expect([at(t, 'A'), at(t, 'B')]).toEqual([[2, 3], [4, 2]]);
  });
  it("slide { dir: 'last' } goes on in the direction of the Push, and away from where they fell (11981)", () => {
    const chill = rule('Biting Wind Chill', { on: [{ at: 'condGained', who: 'any', if: "cname == 'prone' && e('how') == 'push'", do: [{ op: 'slide', to: 'self', d: 1, dir: 'last' }] }, { at: 'condGained', who: 'any', if: "cname == 'prone' && e('how') == 'fall'", do: [{ op: 'slide', to: 'self', d: 1, dir: 'last' }] }] });
    const shove = act('Shove and trip', { cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 'global' }], do: [{ op: 'push', to: 't0', d: 2 }, { op: 'cond', to: 't0', c: 'prone' }] });
    const trip = act('Trip alone', { cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 'global' }], do: [{ op: 'cond', to: 't0', c: 'prone' }] });
    const off = act('Off the ledge', { cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 'global' }], do: [{ op: 'push', to: 't0', d: 1 }] });
    const go = (rows: string[]): Table => put(rows, { A: hero({ ap: 3, rules: [shove.r, trip.r, off.r] }), B: foe() }).set((s) => { s.global.push({ id: s.nextId++, r: chill, own: -1, d: { k: 'forever' } } as never); }).start('A');
    const open = ['.....AB..........'];
    expect(at(go(open).say('East,').act(shove.go, 'B'), 'B')).toEqual([9, 0]);
    // Prone by itself, with no Push from the same Source.
    expect(at(go(open).act(trip.go, 'B'), 'B')).toEqual([6, 0]);
    // Off a ledge 3" high: they land beside it, and slide on.
    const t = paint(go(['...AB.....']), box(3, 0, 2), [], [], { elev: 3 }).set((s) => { for (const u of s.units) u.z = 3; });
    t.say('East,').act(off.go, 'B');
    expect([at(t, 'B'), t.u('B').z, has(t, 'B', 'prone')]).toEqual([[6, 0], 0, true]);
  });
});

describe('what a mover may ignore', () => {
  const one = (r: string[], rows: string[], x: One = {}): Table => put(rows, { A: hero({ ap: 3, spd: 16, rules: r, ...x }) }).start('A');
  // classes.40, heroes.19, monsters.37
  it('ignoreTerrain takes several words, each for what it names (2920, 2442, 7743, 7727, 7751, 8492, 10382)', () => {
    const trail = rule('Trailblazer', { mods: [{ q: 'ignoreTerrain', v: 'natural weather' }] }), storm = rule('Stormbound', { mods: [{ q: 'ignoreTerrain', v: 'wind rain ice shallow' }] });
    const ice = rule('Ice Glide', { mods: [{ q: 'ignoreTerrain', v: 'ice' }] }), stride = rule('Forest Stride', { mods: [{ q: 'ignoreTerrain' }] });
    const go = (r: string[], cell: string, cause?: CauseName): number | string => { const t = one(r, [`A${cell}${cell}..`]); if (cause) paint(t, box(1, 0, 2), ['difficult'], ['weather', cause]); return costs(t, 'A', row(0, 3)); };
    // Two squares of Difficult Terrain cost 1" more each. "d" is made by hands, "n" is natural, and "~" is Shallow Water.
    expect([go([], 'd'), go([], 'n'), go([], '~'), go([], '.', 'rain')]).toEqual([5, 5, 5, 5]);
    expect([go([trail], 'd'), go([trail], 'n'), go([trail], '.', 'rain')]).toEqual([5, 3, 3]);
    expect([go([storm], 'd'), go([storm], 'n'), go([storm], '~'), go([storm], '.', 'rain'), go([storm], '.', 'wind'), go([storm], '.', 'ice')]).toEqual([5, 5, 3, 3, 3, 3]);
    expect([go([ice], 'n'), go([ice], '.', 'ice'), go([ice], '.', 'rain')]).toEqual([5, 3, 5]);
    expect([go([stride], 'd'), go([stride], 'n'), go([stride], '.', 'rain')]).toEqual([3, 3, 3]);
  });
  it('natural ground on which a Power has laid Difficult Terrain is magical, and is not ignored (2920, classes.40)', () => {
    const trail = rule('Trailblazer', { mods: [{ q: 'ignoreTerrain', v: 'natural weather' }] });
    const go = (cell: string, ent: string): number | string => { const t = one([trail], [`A${cell}${cell}..`]); if (ent) run(t, '', [{ op: 'zone', at: 'map', name: 'Laid', until: 'adventure', terrain: { tags: ['difficult'] } }], {}, ent); return costs(t, 'A', row(0, 3)); };
    expect([go('n', ''), go('n', 'pow.druidic.voc-movement-1'), go('.', 'pow.druidic.voc-movement-2'), go('.', 'wea.voc-movement.mud')]).toEqual([3, 6, 6, 3]);
  });
  it("Ice Glide takes away the Checks on ice, and on no other Slippery Terrain (7743)", () => {
    const ice = rule('Ice Glide', { mods: [{ q: 'ignoreTerrain', v: 'ice' }] });
    const go = (r: string[], cause: CauseName[]): number => { const t = one(r, ['A....']); paint(t, box(1, 0, 3, 3), ['slippery'], cause).dice([20, 19], [20, 19], [20, 19]).move(4, 0); return t.evs('check').length; };
    expect([go([], ['ice']), go([ice], ['ice']), go([ice], [])]).toEqual([1, 0, 1]);
  });
  // heroes.19
  it('Slippery Terrain made by rain, ice, or water is nothing to a Stormbound, and any other is (2442)', () => {
    const storm = rule('Stormbound', { mods: [{ q: 'ignoreTerrain', v: 'wind rain ice shallow' }] });
    const go = (cause: CauseName[]): number => { const t = one([storm], ['A....']); paint(t, box(1, 0, 3, 3), ['slippery'], cause).dice([20, 19], [20, 19], [20, 19]).move(4, 0); return t.evs('check').length; };
    expect([go(['rain']), go(['ice']), go(['water']), go([])]).toEqual([0, 0, 0, 1]);
  });
  // heroes.20, gear.11
  it('waive: the first inches of additional cost in each Move, and none in a Shift or a granted movement (2474, 4695, 4847, 2622)', () => {
    const targe = rule('Vanguard\'s Targe', { mods: [{ q: 'waive', v: 1 }] }), boots = rule('Boots of the Infinite Gale', { mods: [{ q: 'waive', v: 2 }] });
    const rows = ['Addd..'];
    expect([[], [targe], [boots], [targe, boots]].map((r) => costs(one(r, rows), 'A', row(0, 4)))).toEqual([7, 6, 5, 5]);
    // The next Move has its own.
    const t = one([targe], ['Add..dd..'], { spd: 4 });
    t.move(2, 0);
    expect([at(t, 'A'), t.u('A').ap]).toEqual([[2, 0], 2]);
    expect(legal.path(t.s, 0, 'walk', t.sq(5, 0))).not.toBeNull();
    // Movement of 2" that a rule grants reaches the first square only.
    const g = one([targe], rows);
    run(g, 'A', [{ op: 'move', who: 'self', d: 2, dir: '3', must: true }]);
    expect(at(g, 'A')).toEqual([1, 0]);
  });
  // classes.40
  it("waive with 'natural act' counts natural and weather-made terrain, once in an activation (2920)", () => {
    const aura = rule('Trailblazer beside', { aura: [{ r: 1, who: 'ally', mods: [{ q: 'waive', v: 1, type: 'natural act', if: 'adj(self, own)' }] }] });
    const T = (cell: string): Table => put([`A${cell}${cell}.....`, 'B.......'], { A: hero({ ap: 3, spd: 16 }), B: hero({ rules: [aura] }) }).start('A');
    expect([costs(T('n'), 'A', row(0, 3)), costs(T('d'), 'A', row(0, 3))]).toEqual([4, 5]);
    const t = T('n').move(1, 0);
    expect(t.u('A').used['act:waive']).toBe(2);
    expect(costs(t, 'A', [[2, 0], [3, 0]])).toBe(3);
  });
  // monsters.17
  it('allDifficult: every square costs 1" more, and no more than that, on the ground (10337, 10482, R-180)', () => {
    const law = rule('Aura of Frozen Law', { aura: [{ r: 4, who: 'enemy', area: true, mods: [{ q: 'allDifficult' }] }] });
    const T = (x: One = {}): Table => put(['A..d....', '........', '...B....'], { A: hero({ ap: 3, spd: 16, ...x }), B: foe({ rules: [law] }) }).start('A');
    expect(costs(T(), 'A', row(0, 4))).toBe(8);
    const t = T(), u = t.u('A');
    expect(moverOf(t.s, u, 'fly', { act: 1 }).rough ?? false).toBe(false);
    // Out of the Aura it is over.
    expect(costs(put(['A..d....', '........', '........', '........', '........', '........', '.......B'], { A: hero({ ap: 3, spd: 16 }), B: foe({ rules: [law] }) }).start('A'), 'A', row(0, 4))).toBe(5);
  });
  it("windy makes flight cost double, but not for those who ignore wind (11946, 2442)", () => {
    const gust = rule('Strong Gusting Winds', { mods: [{ q: 'custom', if: "e('k') == 'windy'" }] }), wings = rule('Fly', { mods: [{ q: 'fly', v: 6 }] }), storm = rule('Stormbound', { mods: [{ q: 'ignoreTerrain', v: 'wind rain ice shallow' }] });
    const go = (r: string[]): boolean => { const t = one([wings, ...r], ['A.......']); return moverOf(t.s, t.u('A'), 'fly', { act: 1 }).windy; };
    expect([go([]), go([gust]), go([gust, storm])]).toEqual([false, true, false]);
  });
});

describe('who may not move, and where', () => {
  // consumables.9, gear.23
  it('noMove and noTeleport ask whether something granted the movement (4345, 4397, 4763)', () => {
    // 4397: no movement or teleport through a Talent, Power, or item. The Move and Shift actions, and forced movement, are unaffected.
    const oil = rule('Hollowheart Oil', { mods: [{ q: 'noMove', if: "e('granted')" }, { q: 'noTeleport' }] });
    const T = (r: string[]): Table => put(['A.........'], { A: hero({ ap: 3, rules: r }) }).start('A');
    const walk: Op[] = [{ op: 'move', who: 'self', d: 3, dir: '3', must: true }], jump: Op[] = [{ op: 'teleport', who: 'self', d: 6 }];
    expect(at(run(T([]), 'A', walk), 'A')).toEqual([3, 0]);
    expect(at(run(T([oil]), 'A', walk), 'A')).toEqual([0, 0]);
    const free = T([oil]);
    expect(at(free.move(2, 0), 'A')).toEqual([2, 0]);
    expect(at(free.shift(3, 0), 'A')).toEqual([3, 0]);
    const t = T([oil]);
    t.stop = true;
    expect(run(t, 'A', jump).ask?.point).not.toBe('square');
    const u = T([]);
    u.stop = true;
    expect(run(u, 'A', jump).ask?.point).toBe('square');
    expect(at(run(T([oil]), 'A', [{ op: 'slide', to: 'self', d: 2, dir: '3' }]), 'A')).toEqual([2, 0]);
  });
  // consumables.9
  it('noShift, noForced, and noMove can turn away what an ally does (4345, 4361)', () => {
    const venom = rule('Seastrider Venom', { mods: [{ q: 'noShift' }, { q: 'noForced', if: 'ally(self, by)' }, { q: 'custom', if: "e('k') == 'noAllyMove'" }] });
    const T = (r: string[], side = 0): Table => put(['AB........'], { A: hero(side ? { side } : {}), B: hero({ ap: 3, rules: r }) });
    const push: Op[] = [{ op: 'push', to: 'tgt', d: 2 }], step: Op[] = [{ op: 'move', who: 'tgt', d: 2, dir: '3', must: true }];
    expect(at(on(T([]).say('East,'), 'A', 'B', push), 'B')).toEqual([3, 0]);
    expect(at(on(T([venom]), 'A', 'B', push), 'B')).toEqual([1, 0]);
    expect(at(on(T([venom], 1).say('East,'), 'A', 'B', push), 'B')).toEqual([3, 0]);
    expect([at(on(T([]), 'A', 'B', step), 'B'), at(on(T([venom]), 'A', 'B', step), 'B')]).toEqual([[3, 0], [1, 0]]);
    const t = T([venom]).start('B');
    expect(buttons(t)).toContain('move');
    expect(buttons(t)).not.toContain('shift');
  });
  // powers-2.8
  it('noTeleport asks who teleports them (7274, 7381)', () => {
    const chain = rule('Chain Anchor', { mods: [{ q: 'noTeleport' }, { q: 'noForced' }] }), t = put(['A.B.......'], { A: hero(), B: foe({ rules: [chain] }) });
    t.stop = true;
    on(t, 'A', 'B', [{ op: 'teleport', who: 'tgt', d: 6 }]);
    expect([t.ask?.point === 'square', at(t, 'B')]).toEqual([false, [2, 0]]);
    const u = put(['A.B.......'], { A: hero(), B: foe() });
    u.stop = true;
    expect(on(u, 'A', 'B', [{ op: 'teleport', who: 'tgt', d: 6 }]).ask?.point).toBe('square');
  });
  // consumables.10, powers-1.20
  it('shun: no step ends closer to those whom it names (4501, 6006, R-109)', () => {
    const scroll = rule('Expeditious Retreat', { mods: [{ q: 'speed', v: 3 }, { q: 'shun', if: 'enemy(self, tgt)' }] });
    const t = put(['C...A....B', '..........', '..........', '..........'], { A: hero({ ap: 3, rules: [scroll] }), B: foe(), C: hero() }).start('A');
    expect(speed(t.s, t.u('A'))).toBe(16);
    expect(typeof costs(t, 'A', [[5, 0]])).toBe('string');
    expect([costs(t, 'A', [[3, 0]]), costs(t, 'A', [[4, 1]])]).toEqual([1, 1]);
    // An ally is no reason, and without the rule there is none at all.
    expect(costs(put(['C...A....B'], { A: hero(), B: foe(), C: hero() }), 'A', [[5, 0]])).toBe(1);
    // Neither may a teleport of their own come closer (8860: "cannot move closer").
    t.stop = true;
    run(t, 'A', [{ op: 'teleport', who: 'self', d: 3 }]);
    const l = t.ask!.options.map((o) => Number(o.id));
    expect(l).toContain(t.sq(2, 0));
    expect(l).not.toContain(t.sq(6, 0));
  });
  // monsters.25
  it("shun with same(tgt, own): not closer to whoever made the rule (8860)", () => {
    const word: Op[] = [{ op: 'shift', who: 'tgt', d: 3, away: 'self', straight: true, must: true }, { op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Compelling Word', mods: [{ q: 'shun', if: 'same(tgt, own)' }] } }];
    const t = on(put(['.....AB.......', '..............', 'C.............'], { A: foe(), B: hero({ ap: 3 }), C: foe() }), 'A', 'B', word).start('B');
    expect(at(t, 'B')).toEqual([9, 0]);
    expect([typeof costs(t, 'B', [[8, 0]]), costs(t, 'B', [[10, 0], [10, 1]])]).toEqual(['string', 2]);
    // It says nothing of C, who is as far away on the same side.
    expect(costs(put(['.....AB.......', '..............', 'C.............'], { A: foe(), B: hero({ ap: 3 }), C: foe() }).start('B'), 'B', [[6, 1]])).toBe(1);
  });
  // scenarios.34
  it('leash: not farther than so many inches from its maker, an object, a mark, or a saved place (12882, 13276, 13921, 14289)', () => {
    const heart = rule('Bound to Heart', { mods: [{ q: 'leash', v: 3, type: 'obj:heart' }] });
    const T = (r: string[], x = 0): Table => { const t = put(['A.........'], { A: hero({ ap: 3, spd: 12, rules: r }) }); t.set((s) => { s.objs.push({ id: 0, kind: 'site', key: 'heart', name: 'Heart of Shadow', sq: t.sq(x, 0), z: 0, held: -1, acts: [], x: { pass: true } } as never); }); return t.start('A'); };
    expect([legal.path(T([heart]).s, 0, 'walk', 3) !== null, legal.path(T([heart]).s, 0, 'walk', 4)]).toEqual([true, null]);
    expect(legal.path(T([]).s, 0, 'walk', 4)).not.toBeNull();
    // Whoever is outside already may come nearer, and not go farther.
    const far = put(['....A.....'], { A: hero({ ap: 3, spd: 12, rules: [heart] }) }).set((s) => { s.objs.push({ id: 0, kind: 'site', key: 'heart', name: 'Heart of Shadow', sq: 0, z: 0, held: -1, acts: [], x: { pass: true } } as never); }).start('A');
    expect([costs(far, 'A', [[3, 0]]), typeof costs(far, 'A', [[5, 0]])]).toEqual([1, 'string']);
    // Forced movement is not willing (13276).
    expect(at(run(T([heart]), 'A', [{ op: 'slide', to: 'self', d: 5, dir: '3' }]), 'A')).toEqual([5, 0]);
    // 13921: the place where they entered, kept by the rule.
    const locus: Op = { op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Bound to Locus', mods: [{ q: 'leash', v: 6, type: 'v:home' }] }, v: { home: 'at(self)' } };
    const g = run(put(['A.........'], { A: hero({ ap: 3, spd: 20 }) }), 'A', [locus]).start('A');
    expect([legal.path(g.s, 0, 'walk', 6) !== null, legal.path(g.s, 0, 'walk', 7)]).toEqual([true, null]);
    expect(typeof costs(g.move(4, 0), 'A', row(4, 7))).toBe('string');
    // From whoever made the rule, when nothing is named.
    const near = act('Bind', { cost: { ap: 0 }, target: [{ t: 'unit', who: 'enemy', range: 'global' }], do: [{ op: 'grant', to: 't0', rule: { name: 'Bound', mods: [{ q: 'leash', v: 2 }] } }] });
    const b = put(['A.B.......'], { A: hero({ rules: [near.r] }), B: foe({ ap: 3 }) }).start('A').act(near.go, 'B');
    expect([costs(b, 'B', [[1, 1], [0, 1]]), typeof costs(b, 'B', [[3, 0]])]).toEqual([2.5, 'string']);
  });
  it('leash to an object goes by the Hero who carries it (14289, scenarios.34)', () => {
    const bound = rule('Bound to Reliquary', { mods: [{ q: 'leash', v: 3, type: 'obj:reliquary' }] });
    const t = put(['A.B.......'], { A: foe({ ap: 3, spd: 24, rules: [bound] }), B: hero() });
    t.set((s) => { s.objs.push({ id: 0, kind: 'goal', key: 'reliquary', name: 'Reliquary', sq: 0, z: 0, held: 1, acts: [], x: { pass: true } } as never); s.units[1].carry.push(0); }).start('A');
    expect([5, 6].map((x) => legal.path(t.s, 0, 'walk', x) !== null)).toEqual([true, false]);
  });
  // classes.35
  it('tether: neither may move farther from the other, whatever the distance (2990)', () => {
    const duelists = rule('Divine Challenge', { mods: [{ q: 'custom', v: 'own', if: "e('k') == 'tether'" }] });
    const T = (): Table => put(['..AB......'], { A: hero(), B: foe({ ap: 3 }) }).run((g) => attach(g, g.s.units[1], duelists, 0, undefined)).start('B');
    expect([typeof costs(T(), 'B', [[4, 0]]), costs(T(), 'B', [[2, 1]])]).toEqual(['string', 1.5]);
    const t = T();
    t.stop = true;
    run(t, 'B', [{ op: 'teleport', who: 'self', d: 4 }]);
    const l = t.ask!.options.map((o) => Number(o.id));
    expect([l.includes(t.sq(1, 0)), l.includes(t.sq(6, 0))]).toEqual([true, false]);
    // The same for a square that is chosen in advance (classes.35).
    const step = act('Tethered Step', { cost: { ap: 1 }, target: [{ t: 'square', range: 9 }], do: [{ op: 'teleport', who: 'self', d: 9, to: 't0' }] });
    const u = put(['..AB......'], { A: hero(), B: foe({ ap: 3, rules: [step.r] }) }).run((g) => attach(g, g.s.units[1], duelists, 0, undefined)).start('B');
    expect([u.no(step.go, [1, 0]), u.no(step.go, [6, 0]) === null]).toEqual([null, false]);
  });
});

describe('movement that something ends, and places that are closed', () => {
  // 4640: the first enemy to enter or be moved into a space within 2" of the marker must immediately end their movement.
  const TRAP: RuleSpec = { on: [{ at: 'enters', who: 'enemy', once: 'adventure', do: [{ op: 'halt', who: 'it' }] }] };
  const lay = (t: Table, who: string, cells: [number, number][], spec: RuleSpec, x: One = {}): Table => run(t, who, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: spec, name: 'Laid', until: 'roundEnd', ...x } as Op]).set((s) => { s.zones[s.zones.length - 1].cells = cells.map(([a, b]) => t.sq(a, b)); s.terrKey = `lay${n++}`; });
  // gear.18
  it('halt ends a Move where it is, and only for whoever is named (4640)', () => {
    const T = (): Table => lay(put(['K...A.........'], { A: foe({ ap: 3, spd: 20 }), K: hero() }), 'K', box(7, 0, 2, 3), TRAP).start('A');
    const t = T().move(12, 0);
    expect([at(t, 'A'), t.evs('step').length]).toEqual([[7, 0], 3]);
    // The first one only (R-132): the next Move goes on.
    expect(at(t.move(12, 0), 'A')).toEqual([12, 0]);
    // An ally of its maker walks through.
    const f = lay(put(['K...A.........'], { A: hero({ ap: 3, spd: 20 }), K: hero() }), 'K', box(7, 0, 2, 3), TRAP).start('A').move(12, 0);
    expect(at(f, 'A')).toEqual([12, 0]);
  });
  it('halt ends forced movement too (4640: "or be moved into")', () => {
    const T = (): Table => lay(put(['K....AB........'], { A: hero(), B: foe(), K: hero() }), 'K', box(8, 0, 2, 3), TRAP);
    const t = T();
    t.say('East,');
    on(t, 'A', 'B', [{ op: 'push', to: 'tgt', d: 5 }]);
    expect(at(t, 'B')).toEqual([8, 0]);
    expect(t.evs('forced').map((e) => (e.path as number[]).length)).toEqual([2]);
  });
  // gear.18
  it('halt { back } stops before the threshold, and endAct ends the activation of a non-Boss (4965)', () => {
    const undead = "it.undead || it.fiend";
    const bridge: RuleSpec = { on: [{ at: 'enters', who: 'any', if: `(${undead}) && it.monster`, do: [{ op: 'halt', who: 'it', back: true }, { op: 'if', if: '!it.boss', then: [{ op: 'endAct', who: 'it' }] }] }, { at: 'enters', who: 'any', if: `(${undead}) && !it.monster`, do: [{ op: 'check', who: 'it', ab: 'SPI', fail: [{ op: 'halt', who: 'it', back: true }, { op: 'endAct', who: 'it' }] }] }] };
    const T = (types: string[]): Table => lay(put(['K...A.........'], { A: foe({ ap: 3, spd: 20 }), K: hero() }).set((s) => { s.units[0].tags = types; }), 'K', box(7, 0, 1, 12), bridge).start('A');
    const live = T([]).move(12, 0);
    expect([at(live, 'A'), live.u('A').acting]).toEqual([[12, 0], true]);
    const dead = T(['undead']).dice([20, 2]).move(12, 0);
    expect([at(dead, 'A'), dead.u('A').acting ?? false]).toEqual([[6, 0], false]);
    const firm = T(['undead']).dice([20, 19]).move(12, 0);
    expect(at(firm, 'A')).toEqual([12, 0]);
  });
  it('barred closes a zone to whoever its if names, but not to those inside or to forced movement (5114)', () => {
    const vial: RuleSpec = { mods: [{ q: 'barred', if: 'enemy(self, own)' }] };
    const T = (w: One, r = vial): Table => lay(put(['K...A.........', '#######.######', '#######.######'], { A: w, K: hero() }), 'K', box(7, 0, 1), r).start('A');
    const wall = put(['K...A.........', '##############'], { A: foe({ ap: 3, spd: 20 }), K: hero() });
    lay(wall, 'K', box(7, 0, 1), vial).start('A');
    expect([legal.path(wall.s, 0, 'walk', wall.sq(6, 0)) !== null, legal.path(wall.s, 0, 'walk', wall.sq(8, 0))]).toEqual([true, null]);
    expect(legal.path(T(hero({ ap: 3, spd: 20 })).s, 0, 'walk', 8)).not.toBeNull();
    const w = put(['K..A..B.......', '##############'], { A: hero(), B: foe(), K: hero() });
    lay(w, 'K', box(8, 0, 1), vial).say('East,');
    expect(at(on(w, 'A', 'B', [{ op: 'push', to: 'tgt', d: 3 }]), 'B')).toEqual([9, 0]);
    // Whoever stands in it may walk out.
    const inside = lay(put(['K......A......', '##############'], { A: foe({ ap: 3, spd: 20 }), K: hero() }), 'K', box(6, 0, 3), vial).start('A');
    expect(legal.path(inside.s, 0, 'walk', 10)).not.toBeNull();
  });
  it("barred with type 'avoid': a Monster goes round when there is a way, and walks up to it when there is none (4965, R-128)", () => {
    const shut: RuleSpec = { mods: [{ q: 'barred', type: 'avoid', if: 'enemy(self, own)' }] };
    const T = (rows: string[]): Table => lay(put(rows, { M: { m: 'mon.goblin', group: 'g' }, H: hero() }), 'H', box(5, 0, 1), shut);
    const way = (t: Table): number[] => (toward(nav(t.s, t.u('M'), { max: 40 }), (q) => q === t.sq(9, 0)) ?? []).flatMap((g) => g.path.map((x) => x[0]));
    const round = T(['M.........H', '..#######..', '...........']), none = T(['M.........H', '###########']);
    expect([way(round).includes(round.sq(5, 0)), way(round).some((q) => q >= round.sq(0, 2))]).toEqual([false, true]);
    expect(way(none).includes(none.sq(5, 0))).toBe(true);
    // A whole activation: an Undead Warrior walks up to the threshold, stops before it, and is done (4965).
    const bridge: RuleSpec = { mods: [{ q: 'barred', type: 'avoid', if: 'self.monster && self.undead' }], on: [{ at: 'enters', who: 'any', if: 'it.monster && it.undead', do: [{ op: 'halt', who: 'it', back: true }, { op: 'if', if: '!it.boss', then: [{ op: 'endAct', who: 'it' }] }] }] };
    const go = (m: string): Table => lay(put(['M....H', '######'], { M: { m, group: 'g' }, H: hero() }), 'H', box(3, 0, 1), bridge).start('M');
    const dead = go('mon.undead-warrior'), live = go('mon.beastman');
    expect([at(dead, 'M'), dead.evs('attack').length]).toEqual([[2, 0], 0]);
    expect(at(live, 'M')).toEqual([4, 0]);
  });
});

describe('movement that a rule makes somebody take', () => {
  // heroes.12, monsters.24
  it('straight and away: one straight run directly away, and no other way (2305, 8860, 8977)', () => {
    const go = (rows: string[], o: One): Table => on(put(rows, { A: hero({ side: 1 }), B: hero() }), 'A', 'B', [{ op: 'shift', who: 'tgt', d: 3, away: 'self', straight: true, ...o } as Op]);
    const back = go(['.....AB.......'], { must: true });
    expect([at(back, 'B'), back.evs('step').every((e) => e.mode === 'shift')]).toEqual([[9, 0], true]);
    // Round a wall in another of the directions that lead away (1369), and in a passage as far as it goes.
    expect(at(go(['.....AB.#.....'], { must: true }), 'B')).toEqual([9, 3]);
    expect(at(go(['.....AB.#.....', '##############'], { must: true }), 'B')).toEqual([7, 0]);
    // Without `must`, whoever moves may choose how far, or stay.
    const t = put(['.....AB.......'], { A: hero({ side: 1 }), B: hero() });
    t.stop = true;
    on(t, 'A', 'B', [{ op: 'shift', who: 'tgt', d: 3, away: 'self', straight: true }]);
    const l = t.ask!.options.map((o) => o.id);
    expect([t.ask!.u, l.includes('no')]).toEqual([1, true]);
    expect(t.ask!.options.filter((o) => o.id !== 'no').length).toBeGreaterThanOrEqual(3);
  });
  it('nobody who cannot move is made to, and an Immobilized one stays (5.3)', () => {
    const t = on(put(['.....AB.......'], { A: hero({ side: 1 }), B: hero({ cond: { immobilized: true } }) }), 'A', 'B', [{ op: 'shift', who: 'tgt', d: 3, away: 'self', straight: true, must: true }]);
    expect(at(t, 'B')).toEqual([6, 0]);
  });
  // scenarios.36, classes.12
  it('straight, toward, and through: a Trample passes everybody on the line and $passed holds them (12061)', () => {
    const trample: Op[] = [{ op: 'move', who: 'self', d: 'self.spd', toward: 'tgt', straight: true, must: true, through: true }, { op: 'damage', to: '$passed', roll: '1d8', type: 'blunt' }, { op: 'cond', to: '$passed', c: 'prone' }];
    // Every step comes closer to the target (R-03), so that the line ends before them. C is passed, and D stands beside the line.
    const T = (spd: number): Table => put(['A..C...B..', '...D......', '..........'], { A: foe({ spd }), B: hero(), C: hero(), D: hero() });
    const t = on(T(8).dice([8, 5]), 'A', 'B', trample);
    expect([at(t, 'A'), lost(t, 'C'), has(t, 'C', 'prone'), lost(t, 'B') + lost(t, 'D')]).toEqual([[6, 0], 5, true, 0]);
    // It cannot end in the space of somebody: with 3" it stops in front of C, and nobody has been passed.
    const s = on(T(3), 'A', 'B', trample);
    expect([at(s, 'A'), lost(s, 'C')]).toEqual([[2, 0], 0]);
    // Nor is a way through anybody open without the word.
    const r = on(put(['A..C...B..', '##########'], { A: foe({ spd: 8 }), B: hero(), C: hero() }), 'A', 'B', [{ ...trample[0], through: false } as Op]);
    expect(at(r, 'A')).toEqual([2, 0]);
  });
  it("dir: 'random' and dir: '$d' make the line for them (12062, 13642)", () => {
    const t = put(['.......', '.......', '...A...', '.......', '.......'], { A: foe({ spd: 5 }) }).dice([3, 2], [8, 5]);
    run(t, 'A', [{ op: 'set', key: 'far', v: '1d3' }, { op: 'move', who: 'self', d: "n('far')", dir: 'random', must: true }]);
    expect(at(t, 'A')).toEqual([3, 4]);
    // One line for a Trample that a 1d8 has turned.
    const s = put(['.......', '.......', '...A...', '.......', '.......'], { A: foe({ spd: 2 }) }).dice([8, 3]);
    run(s, 'A', [{ op: 'set', key: 'd', v: '1d8' }, { op: 'move', who: 'self', d: 'self.spd', dir: '$d', through: true, must: true }]);
    expect(at(s, 'A')).toEqual([5, 2]);
  });
  it('$walked is how far they came, and one who does not move has 0 (8860)', () => {
    const ops: Op[] = [{ op: 'move', who: 'self', d: 3, dir: '3', must: true }, { op: 'if', if: "n('walked') >= 3", then: [{ op: 'thp', to: 'self', n: 1 }] }];
    expect(run(put(['A.....'], { A: hero() }), 'A', ops).u('A').thp).toBe(1);
    expect(run(put(['A.#...', '###...', '......'], { A: hero() }), 'A', ops).u('A').thp).toBe(0);
  });
  // monsters.5
  it("approach { to: 'cover' } is the Shift of a Monster that ends in Cover Terrain (7750, 7911)", () => {
    const sly = rule('Sly', { on: [{ at: 'actEnd', do: [{ op: 'approach', to: 'cover', d: 1, mode: 'shift', extra: true }] }] });
    const go = (rows: string[]): [number, number] => { const t = put(rows, { M: { m: 'mon.goblin', group: 'g', rules: [sly] }, H: hero() }).run((g) => g.fire('actEnd', { u: 0, by: 0 })); return at(t, 'M'); };
    expect(go(['.c........', '.M.......H'])).toEqual([1, 0]);
    expect(go(['..........', '.M.......H'])).toEqual([1, 1]);
  });
});

describe('falls, and what holds somebody up', () => {
  // The three squares in the middle are a ledge, `h` inches high.
  const ledge = (h: number, r: string[] = [], x: One = {}): Table => paint(put(['...AB......'], { A: hero(), B: foe({ rules: r, ...x }) }), box(2, 0, 3, 3), [], [], { elev: h }).set((s) => { for (const u of s.units) u.z = h; });
  const off = (t: Table): Table => on(t.say('East,').dice([4, 3], [4, 3], [4, 3]), 'A', 'B', [{ op: 'push', to: 'tgt', d: 1 }]);
  // heroes.3
  it('noFallLoss and noFallProne ask how far the fall is, and whether the landing had to be moved (2182, R-136)', () => {
    const slippers = rule('Strange Slippers', { mods: ['noFallLoss', 'noFallProne'].map((k) => ({ q: 'custom' as const, if: `e('k') == '${k}' && e('d') <= 6 && !e('moved')` })) });
    const go = (h: number, r: string[]): [number, boolean] => { const t = off(ledge(h, r)); expect(at(t, 'B')).toEqual([5, 0]); return [lost(t, 'B'), has(t, 'B', 'prone')]; };
    expect(go(4, [])[1]).toBe(true);
    expect(go(4, [])[0]).toBeGreaterThan(0);
    expect(go(6, [slippers])).toEqual([0, false]);
    expect(go(8, [slippers])[1]).toBe(true);
    expect(go(8, [slippers])[0]).toBeGreaterThan(0);
  });
  it('fell tells how far, and whether the landing was moved (1417)', () => {
    const thud = rule('Thud', { on: [{ at: 'fell', if: '!e(\'moved\')', do: [{ op: 'thp', to: 'self', n: 'amount' }] }] });
    expect(off(ledge(5, [thud])).evs('thp')[0]).toMatchObject({ u: 1, was: 0, now: 5 });
  });
  // scenarios.37
  it('a feature with a program of its own for falls replaces the loss and Prone (11521: 2" into soft guano, no damage, and Prone)', () => {
    C.addProg(`${ID}guano#fall`, ID, [{ op: 'cond', to: 'self', c: 'prone' }]);
    const T = (x: One): Table => put(['.AB.oo...'], { A: hero(), B: foe() }, x);
    const plain = T({}), soft = T({ feature: { o: { fall: `${ID}guano#fall` } } });
    for (const t of [plain, soft]) on(t.say('East,').dice([4, 3], [4, 3]), 'A', 'B', [{ op: 'push', to: 'tgt', d: 2 }]);
    expect([lost(plain, 'B') > 0, has(plain, 'B', 'prone')]).toEqual([true, true]);
    expect([lost(soft, 'B'), has(soft, 'B', 'prone')]).toEqual([0, true]);
  });
  it('a Chasm Fall: 0 HP with its Wound, and gone, unless a Hero with a Fly or Climb Speed pays 1 AP and is put on the nearest Ledge (13052, 13054, scenarios.37)', () => {
    C.addProg(`${ID}chasm#fall`, ID, [
      { op: 'if', if: 'self.flies || self.climbs', then: [{ op: 'may', who: 'self', label: 'Catch yourself', cost: { ap: 1 }, do: [{ op: 'set', key: 'caught', v: 1 }] }] },
      { op: 'if', if: "n('caught') > 0", then: [{ op: 'place', who: 'self', where: "terrain($sq, 'ledge')" }, { op: 'cond', to: 'self', c: 'prone' }], else: [{ op: 'lose', to: 'self', roll: 'self.hp' }, { op: 'remove', who: 'self', how: 'gone' }] },
    ]);
    const climber = rule('Climb Speed', { mods: [{ q: 'climb', v: 6 }] });
    const T = (x: One, ...say: string[]): Table => {
      const t = put(['..AB.ood', '....dood'], { A: foe(), B: hero({ ap: 1, ...x }) }, { feature: { o: { fall: `${ID}chasm#fall` }, d: { sem: ['ledge'] } } });
      return on(t.say('East,', ...say).dice([20, 20], [20, 20], [20, 20]), 'A', 'B', [{ op: 'push', to: 'tgt', d: 2 }]);
    };
    // Gone even when the Injuries Roll, a natural 20, restores HP.
    const t = T({});
    expect([t.u('B').at, t.u('B').hp > 0, t.u('B').wounds]).toEqual(['gone', true, 1]);
    const c = T({ rules: [climber] }, 'yes');
    expect([c.u('B').at, at(c, 'B'), c.u('B').z, c.u('B').ap, has(c, 'B', 'prone'), lost(c, 'B')]).toEqual(['in', [4, 1], 0, 0, true, 0]);
    // Without the AP, or without such a Speed, nobody is asked.
    expect([T({ rules: [climber], ap: 0 }, 'yes').u('B').at, T({}, 'yes').u('B').at]).toEqual(['gone', 'gone']);
  });
  it('place: the nearest legal space, outside an area or on some terrain, and whoever is there already stays (11826, 12289)', () => {
    const T = (): Table => put(['B...X....', '.........', '...ddd...', '...ddd...', '...ddd...'], { X: hero(), B: hero() }, { feature: { d: { sem: ['tar'] } } }).set((s) => { s.units[1].sq = 3 * s.map.w + 4; });
    const free: Op[] = [{ op: 'place', who: 'tgt', where: "!terrain($sq, 'tar')" }], t = on(T(), 'X', 'B', free);
    const [x, y] = at(t, 'B');
    expect([Math.max(Math.abs(x - 4), Math.abs(y - 3)), t.evs('place').length, t.evs('teleport').length]).toEqual([2, 1, 0]);
    expect(on(T(), 'B', 'X', free).evs('place')).toEqual([]);
    // Round some other place, and never on somebody.
    const [p, q] = at(on(T(), 'X', 'B', [{ op: 'place', who: 'tgt', at: 'self' }]), 'B');
    expect(Math.abs(p - 4) + q).toBe(1);
  });
  // consumables.53
  it('whoever is in the air falls when the last rule that held them up ends (1325, 4269, 4289, 4515)', () => {
    const wings: Op[] = [{ op: 'grant', to: 'self', until: 'actEnd', rule: { name: 'Potion of Levitation', mods: [{ q: 'fly', v: 14 }, { q: 'custom', if: "e('k') == 'hover'" }] } }];
    const T = (r: string[] = []): Table => run(put(['A.....'], { A: hero({ ap: 3, rules: r }) }), 'A', wings).start('A').set((s) => { s.units[0].z = 6; });
    const t = T().dice([4, 2], [4, 2], [4, 2]);
    t.act('wait').end();
    expect([t.u('A').z, has(t, 'A', 'prone'), t.evs('fall').length]).toEqual([0, true, 1]);
    // Another rule that lets them stay in the air still holds them.
    const s = T([rule('Hover', { mods: [{ q: 'custom', if: "e('k') == 'hover'" }] })]);
    s.act('wait').end();
    expect([s.u('A').z, s.evs('fall').length]).toEqual([6, 0]);
  });
});

describe('where the geometry decides', () => {
  it('a failed Jump over lower ground stays before the gap, and falls nowhere (1405, 13050, R-258)', () => {
    // Two ledges 3" high with 2" of lower ground between them.
    const T = (h: number): Table => paint(paint(put(['A...........', '############'], { A: hero({ ap: 3, spd: 16 }) }), [...box(0, 0, 3), ...box(5, 0, 3)], [], [], { elev: 3 }), box(3, 0, 2), [], [], { elev: h }).set((s) => { s.units[0].z = 3; }).start('A');
    const over = (t: Table): Table => t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'walk', path: [[1, 'w'], [2, 'w'], [5, 'j']] } });
    const t = over(T(0).dice([20, 2, 'Jump']));
    expect([at(t, 'A'), t.u('A').z, has(t, 'A', 'prone'), lost(t, 'A'), t.evs('fall')]).toEqual([[2, 0], 3, true, 0, []]);
    // Level ground up to the landing point is no gap: the last legal point lies beside it.
    expect(at(over(T(3).dice([20, 2, 'Jump'])), 'A')).toEqual([4, 0]);
    expect(at(over(T(0).dice([20, 19, 'Jump'])), 'A')).toEqual([5, 0]);
  });
  it('losing sight of an enemy inside their melee distance sets off no Reflex Attack, and leaving it does (961, 1707, R-259)', () => {
    const T = (): Table => put(['E.A....', '.#.....', '.......'], { A: hero({ ap: 3 }), E: foe({ ap: 2, plain: [1, 1, 0, 0], rec: { items: [{ e: 'wpn.spear', q: 1 }] } }) }).start('A');
    const t = T();
    expect(losToSq(t.s, t.u('E'), t.sq(2, 1))).toBe(false);
    expect([legal.path(t.s, 0, 'walk', t.sq(2, 1))!.provokes, legal.path(t.s, 0, 'walk', t.sq(3, 0))!.provokes]).toEqual([[], [1]]);
    expect([t.move(2, 1).asked.length, T().move(3, 0).asked.length]).toEqual([0, 1]);
  });
});

describe('Speeds', () => {
  // powers-2.20
  it('a change of Speed reaches Fly, Climb, Swim, and Burrow, down to 0 and up (6937, 6943, 6577, 6955, 7074, R-220)', () => {
    const drake = rule('Wings and claws', { mods: [{ q: 'fly', v: 8 }, { q: 'climb', v: 4 }, { q: 'swim', v: 0 }] });
    const T = (...r: RuleSpec['mods'][]): number[] => { const t = put(['A.....'], { A: hero({ spd: 6, rules: [drake, ...r.map((m) => rule(`speed ${JSON.stringify(m)}`, { mods: m }))] }) }); return (['walk', 'fly', 'climb', 'swim'] as const).map((m) => speed(t.s, t.u('A'), m) / 2); };
    expect(T()).toEqual([6, 8, 4, 6]);
    expect(T([{ q: 'speed', v: -4 }])).toEqual([2, 4, 0, 2]);
    expect(T([{ q: 'speed', v: 2 }])).toEqual([8, 10, 6, 8]);
    expect(T([{ q: 'speedHalve' }])).toEqual([3, 4, 2, 3]);
    expect(T([{ q: 'speedMax', v: 3 }])).toEqual([3, 3, 3, 3]);
  });
});

describe('Speeds in the statistics', () => {
  it('a Fly, Climb, Swim, or Burrow Speed counts from the stat line as well as from an ability (13691, 12264)', () => {
    const of = (m: string): number[] => { const t = put(['M.....', '......', '......'], { M: { m } }); return (['walk', 'fly', 'swim', 'climb', 'burrow'] as const).map((k) => speed(t.s, t.u('M'), k) / 2); };
    // The Ice Wyrm prints 6" (Fly 8"), and the Dire Wolf no other Speed.
    expect([of('mon.ice-wyrm'), of('mon.broodmother-spider'), of('mon.rock-elemental-guardian'), of('mon.great-swamp-serpent')]).toEqual([[6, 8, 0, 0, 0], [6, 0, 0, 6, 0], [4, 0, 0, 0, 3], [4, 0, 8, 0, 0]]);
    expect(of('mon.dire-wolf').slice(1)).toEqual([0, 0, 0, 0]);
    // Not twice for one that has the ability.
    expect(put(['M'], { M: { m: 'mon.gargoyle' } }).u('M').rules.filter((r) => r.r === 'sa.fly' || r.r.endsWith('.move'))).toHaveLength(1);
  });
});

describe('small keys of actions', () => {
  // gear.10
  it('tripSize: Trip a combatant one Size larger than otherwise (4833)', () => {
    const gloves = rule('Deadhand Gauntlets', { mods: [{ q: 'forcedBy', v: 1, if: "e('ent') == 'act.push'" }, { q: 'tripSize', v: 1 }] });
    const sizes = (r: string[]): boolean[] => ([1, 2, 3] as const).map((sz) => put(['AB....', '......', '......', '......'], { A: hero({ ap: 3, rec: {}, rules: r }), B: foe() }).set((s) => { s.units[1].sz = sz; }).start('A').no('trip:-1', 'B') === null);
    expect([sizes([]), sizes([gloves])]).toEqual([[true, false, false], [true, true, false]]);
  });
  it('spotRange and noSpot (4663, 4818)', () => {
    const glass = rule('Spyglass', { mods: [{ q: 'spotRange', v: 24 }] }), cloak = rule('Shadow Cloak', { mods: [{ q: 'noSpot', if: '!adj(self, tgt)' }] });
    const T = (d: number, r: string[], b: string[] = []): string | null => put([`A${'.'.repeat(d - 1)}B`], { A: hero({ ap: 3, rules: r }), B: foe({ hidden: true, rules: b }) }).start('A').no('spot', 'B');
    expect([T(12, []), T(13, []) === null, T(24, [glass]), T(25, [glass]) === null]).toEqual([null, false, null, false]);
    expect([T(6, [], [cloak]) === null, T(1, [], [cloak])]).toEqual([false, null]);
  });
  it("noUse 'gear' forbids what changes hands, and no other interaction (4656)", () => {
    const cuffs = rule('Manacled', { mods: [{ q: 'noUse', v: 'gear attack' }, { q: 'noClimb' }] });
    const T = (r: string[]): string[] => buttons(put(['A.B'], { A: hero({ ap: 3, rec: { items: [{ e: 'wpn.club', q: 1 }, { e: 'wpn.shortsword', q: 1 }] }, rules: r }), B: foe() }).start('A'));
    const free = T([]), bound = T([cuffs]);
    expect([free.some((x) => x.startsWith('gear')), bound.some((x) => x.startsWith('gear'))]).toEqual([true, false]);
    expect(bound).toContain('move');
  });
  // powers-1.15, powers-2.7
  it('clear: no place beside an enemy, seen from whoever teleports them (5612, 6408, 6473)', () => {
    const T = (o: One): number[] => { const t = put(['A.......B...'], { A: hero(), B: foe() }); t.stop = true; run(t, 'A', [{ op: 'teleport', who: 'self', d: 9, ...o } as Op]); return t.ask!.options.map((x) => Number(x.id)); };
    const all = T({}), l = T({ clear: true });
    expect([all.includes(7), all.includes(9), l.includes(7), l.includes(9), l.includes(6)]).toEqual([true, true, false, false, true]);
    // A Shift or a movement that is granted never leads beside an enemy, not even on its way (6071, 6236, 6473; powers-1.15, powers-2.7).
    for (const op of ['shift', 'move'] as const) {
      const g = put(['A.B....E'], { A: hero(), B: hero(), E: foe() }); g.stop = true;
      on(g, 'A', 'B', [{ op, who: 'tgt', d: 6, clear: true }]);
      const no = (l: [number, number][]): string | null => legal.check(g.s, { n: g.ask!.n, act: { k: op, ...(op === 'move' ? { mode: 'walk' } : {}), path: l.map(([x, y]) => [g.sq(x, y), 'w']) } } as never);
      expect([no(row(2, 5)), no(row(2, 6)) === null, no([...row(2, 5), [6, 1], [6, 2]]) === null]).toEqual([null, false, false]);
    }
    // Whoever is teleported by somebody else goes to a place in the LOS of that one (6402, 5281, R-198; powers-2.7).
    const w = put(['A.#B....'], { A: hero(), B: hero() }); w.stop = true;
    const seen = on(w, 'A', 'B', [{ op: 'teleport', who: 'tgt', d: 6 }]).ask!.options.map((x) => Number(x.id));
    expect([seen.includes(w.sq(1, 0)), seen.includes(w.sq(4, 0))]).toEqual([true, false]);
    // The same word for a square chosen in advance.
    const step = act('Phase Step', { cost: { ap: 1 }, target: [{ t: 'square', range: 9, los: true, clear: true, air: true }], do: [{ op: 'teleport', who: 'self', d: 9, to: 't0' }] });
    const t = put(['A.......B...'], { A: hero({ ap: 3, rules: [step.r] }), B: foe() }).start('A');
    expect([t.no(step.go, [7, 0]) === null, t.no(step.go, [6, 0])]).toEqual([false, null]);
  });
});

describe('around somebody who has fallen, and what the surroundings do', () => {
  // consumables.46
  it('enemies(sq:tgt, n) goes round the last square of whoever was reduced to 0 HP (4419, 4438)', () => {
    const kill = (name: string, ops: Op[], hp: number): Table => {
      const poison = rule(name, { on: [{ at: 'attackDone', if: "e('zero')", do: ops }] });
      const t = put(['AB.C.D'], { A: hero({ ap: 3, rules: [poison] }), B: { m: 'mon.goblin', group: 'g', hp }, C: foe(), D: foe() }).start('A').dice([6, 4], [6, 4]);
      t.stop = true;
      return t.act('nat:wpn.unarmed-combat', 'B');
    };
    const hit = (t: Table): number[] => t.evs('damage').filter((e) => e.type === 'poison').map((e) => e.u as number);
    // 4438: all enemies within 2" of the target suffer 1d6 poison damage. C is 2" away, and D is 4" away.
    expect(hit(kill('Grave King', [{ op: 'damage', to: 'enemies(sq:tgt, 2)', roll: '1d6', type: 'poison' }], 1))).toEqual([2]);
    // 4419: if the target is reduced to 0 HP, choose one enemy within 3" of them.
    const orchid: Op[] = [{ op: 'area', at: 'sq:tgt', shape: { aura: 3 } }, { op: 'pickUnits', from: { t: 'unit', who: 'enemy', if: 'dist(tgt, at(point)) <= 3' }, as: 'one', title: 'Whom does the poison reach?' }, { op: 'damage', to: '$one', roll: '1d6', type: 'poison' }];
    expect(hit(kill('Grave Orchid', orchid, 1))).toEqual([2]);
    // Not when the target is still on their feet.
    expect(hit(kill('Grave Orchid', orchid, 5))).toEqual([]);
  });
  // consumables.51
  it("tagged('heat') knows a rule or a feature of the surroundings, and not a Power (4221)", () => {
    const words = ['heat', 'cold', 'gas', 'smoke'].map((w) => `tagged('${w}')`).join(' || '), env = `atk.hazard && (atk.weather || ${words})`;
    const potion = rule('Potion of Adaptation', { mods: [{ q: 'immune', v: 'all', if: env }, { q: 'condImmune', v: 'burning poisoned stunned', if: `by < 0 && (e('what') == 'weather' || ${words})` }] });
    const vent = rule('Geyser', { tags: ['heat'] }), cave = rule('Rockfall', {});
    const hit = (ent: string, ops: Op[], by = -1): Table => { const t = put(['A.B'], { A: hero({ rules: [potion] }), B: foe() }); C.addProg(`${ent}#do${n}`, ent, ops); return t.dice([6, 4], [6, 4]).run((g) => g.push('prog', { c: ctx({ self: 0, tgt: 0, it: 0, by, own: by, ent }), ps: [{ p: `${ent}#do${n++}`, i: 0 }] })); };
    const burn: Op[] = [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' }, { op: 'cond', to: 'tgt', c: 'burning' }];
    const res = (t: Table): [number, boolean] => [lost(t, 'A') > 0, has(t, 'A', 'burning')].map(Number) as never;
    expect([res(hit(vent, burn)), res(hit(cave, burn))]).toEqual([[0, 0], [1, 1]]);
    // Dangerous Terrain, through the labels of its feature.
    const step = (sem: string[]): number => lost(put(['A.x..', '#####'], { A: hero({ ap: 3, rules: [potion] }) }, { feature: { x: { sem, hazard: { roll: '1d6', type: 'fire', name: 'Vent' } } } }).start('A').dice([6, 4]).move(3, 0), 'A');
    expect([step(['heat']), step([])]).toEqual([0, 4]);
  });
});

describe('what the content checker refuses', () => {
  it('misspelt words of movement', () => {
    expect(bad({ mods: [{ q: 'ignoreTerrain', v: 'snowy' }] })).toThrow(/snowy/);
    expect(bad({ mods: [{ q: 'waive', v: 1, type: 'nature' }] })).toThrow(/nature/);
    expect(bad({ mods: [{ q: 'barred', type: 'avoided' }] })).toThrow(/avoided/);
    expect(bad({ mods: [{ q: 'leash', v: 3, type: 'hart' }] })).toThrow();
    expect(bad({ on: [{ at: 'roundEnd', do: [{ op: 'halt', who: 'self' }] }] })).toThrow(/halt/);
    expect(badOp({ op: 'move', who: 'self', d: 3, strait: true })).toThrow(/strait/);
    expect(badOp({ op: 'slide', to: 'self', d: 3, dir: 'lst' })).toThrow();
    expect(badOp({ op: 'slide', to: 'self', d: 3, dir: '2', from: 'own' })).toThrow();
    expect(badOp({ op: 'push', to: 'self', d: 3, upto: true })).toThrow(/upto/);
    expect(badOp({ op: 'halt', whom: 'self' })).toThrow();
    expect(badOp({ op: 'place', who: 'self', were: 'round > 1' })).toThrow(/were/);
    expect(badOp({ op: 'place', who: 'self', where: 'terrain($sq' })).toThrow();
  });
});
