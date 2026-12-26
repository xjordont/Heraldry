// An audit of the paths beside a Trailblazer (2920): what is offered, what it costs, and what the Move then does, held to a small model of the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import * as legal from '../../src/engine/legal.ts';
import { speedOf } from '../../src/engine/move.ts';
import { CAUSE, TAG } from '../../src/engine/types.ts';

beforeAll(async () => { await ready('class-3', 'items-1'); });

const T = 'tal.ranger.trailblazer';
const pc = (talents: string[], x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], rec: { items: [], cls: 'cls.ranger', lvl: 3, talents }, ...x }) as Who;
const cost = (t: Table, who: string, x: number, y: number): number => legal.reachFor(t.s, t.u(who), 'walk').cost[t.sq(x, y)] / 2;

/**
 * The cheapest cost to every place, in half inches, from the text: 2" and 3" for a square of Difficult Terrain (901), the first 1" of what is added waived beside a Ranger (2920).
 * `any` is what a Vanguard's Targe still waives in this Move, of any Difficult Terrain (4695): the same inch counts for both.
 */
function model(rows: string[], side: number, from: [number, number], rangers: [number, number][], left: number, any: number, max: number): Map<string, number> {
  const h = rows.length, w = rows[0].length, best = new Map<string, number>(), out = new Map<string, number>();
  const at = (x: number, y: number): string[] => { const l: string[] = []; for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) l.push(rows[y + j][x + i]); return l; };
  const beside = (x: number, y: number): boolean => rangers.some(([a, b]) => a >= x - 1 && a <= x + side && b >= y - 1 && b <= y + side);
  const open: [number, number, number, number, number][] = [[from[0], from[1], left, any, 0]];
  while (open.length) {
    open.sort((a, b) => a[4] - b[4]);
    const [x, y, l, v, c] = open.shift()!, k = `${x},${y},${l},${v}`;
    if ((best.get(k) ?? 999) <= c) continue;
    best.set(k, c);
    const p = `${x},${y}`; if ((out.get(p) ?? 999) > c) out.set(p, c);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy;
      if ((!dx && !dy) || X < 0 || Y < 0 || X + side > w || Y + side > h) continue;
      const g = at(X, Y), base = dx && dy ? 3 : 2, hard = g.some((q) => q === 'n' || q === 'd'), soft = hard && !g.includes('d');
      const a = soft && beside(x, y) ? l : 0, b = hard ? v : 0, off = Math.min(base, Math.max(a, b)), e = c + (hard ? 2 * base : base) - off;
      if (e <= max) open.push([X, Y, l - Math.min(a, off), v - Math.min(b, off), e]);
    }
  }
  return out;
}
/** A small fixed series of numbers, so that every run is the same. */
const series = (n: number): (() => number) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };

describe('paths beside a Trailblazer', () => {
  it('tal.ranger.trailblazer (2920): a Ranger who stands almost a whole Move away is met on the way', () => {
    // C walks 5" to the square beside the Ranger, and the step from there into the undergrowth costs 1".
    const t = table({ rows: ['......A.....', 'C.....n....B'], who: { A: pc([T]), C: pc([]), B: { plain: [0, 0, 0, 0], side: 1 } } }).set((s) => { s.units[t0(s, 'C')].spd = 12; }).start('C');
    expect(cost(t, 'C', 6, 1)).toBe(6);
    t.move(6, 1);
    expect(t.u('C').sq).toBe(t.sq(6, 1));
  });
  // `long`: an idle Aura of another kind is about, so that the engine takes its general way (landsOf). `targe`: the mover has a Vanguard's Targe too.
  for (const [side, how] of [[1, 'plain'], [2, 'plain'], [1, 'long'], [2, 'long'], [1, 'targe'], [2, 'targe']] as const) it(`tal.ranger.trailblazer (2920): on 40 battlefields a ${side === 1 ? 'Medium' : 'Large'} ally (${how}) is offered exactly what the text allows, and every Move costs what was said and arrives`, () => {
    const r = series(side * 77 + how.length);
    if (!C.rules.has('fx.audit-trail.idle')) C.addRule('fx.audit-trail.idle', 'fx.audit-trail.idle', { name: 'Idle', aura: [{ r: 3, who: 'ally', mods: [{ q: 'ignoreTerrain', v: 'ice' }] }] } as never);
    // The model walks. A 1" Jump costs 2" and nothing more for Difficult Terrain, so it can save the allowance: that has a test of its own.
    if (!C.rules.has('fx.audit-trail.walks')) C.addRule('fx.audit-trail.walks', 'fx.audit-trail.walks', { name: 'Walks', mods: [{ q: 'noJump' }] } as never);
    for (let n = 0; n < 40; n++) {
      const w = 15, h = 7, pick = (k: number): number => Math.floor(r() * k);
      const rows = Array.from({ length: h }, () => Array.from({ length: w }, () => { const v = r(); return v < 0.45 ? 'n' : v < 0.52 ? 'd' : '.'; }).join(''));
      const cx = 2 + pick(9), cy = pick(h - 1), rangers: [number, number][] = [];
      while (rangers.length < 1 + pick(2)) { const a = pick(w - 1), b = pick(h - 1); if (a >= cx && a < cx + side && b >= cy && b < cy + side) continue; if (!rangers.some((q) => q[0] === a && q[1] === b)) rangers.push([a, b]); }
      const who: Record<string, Who> = { C: pc([], { ap: 9, rules: ['fx.audit-trail.walks'] }), A: pc([T], how === 'long' ? { rules: ['fx.audit-trail.idle'] } : {}) };
      if (how === 'targe') (who.C.rec as { items: unknown[] }).items = [{ e: 'itm.vanguards-targe', q: 1, slot: 'off' }];
      if (rangers.length > 1) who.D = pc([T]);
      const grid = [...rows]; const setAt = (x: number, y: number, k: string): void => { grid[y] = grid[y].slice(0, x) + k + grid[y].slice(x + 1); };
      // The letters stand on open ground in the kit, and so in the model.
      setAt(cx, cy, 'C'); rangers.forEach(([a, b], i) => setAt(a, b, 'AD'[i]));
      const t = table({ rows: grid, who }).set((s) => { s.units[t0(s, 'C')].sz = side === 1 ? 1 : 2; });
      // The kit adds open ground up to the size of a battlefield.
      const plain = Array.from({ length: t.s.map.h }, (_, y) => (grid[y] ?? '').replace(/[ACD]/g, '.').padEnd(t.s.map.w, '.'));
      t.start('C');
      let from: [number, number] = [cx, cy], left = 2;
      for (let mv = 0; mv < 2; mv++) {
        const max = speedOf(t.s, t.u('C'), 'walk'), any = how === 'targe' ? 2 : 0, want = model(plain, side, from, rangers, left, any, max), r0 = legal.reachFor(t.s, t.u('C'), 'walk'), free: [number, number, number][] = [];
        for (let y = 0; y + side <= plain.length; y++) for (let x = 0; x + side <= plain[0].length; x++) {
          if (rangers.some(([a, b]) => a >= x && a < x + side && b >= y && b < y + side)) continue;
          const c = want.get(`${x},${y}`) ?? -1;
          expect(r0.cost[t.sq(x, y)], `board ${n}, Move ${mv}, from ${from} to ${x},${y}, Rangers ${rangers.join(' ')}\n${grid.join('\n')}`).toBe(c);
          if (c > 0) free.push([x, y, c]);
        }
        if (!free.length) break;
        const far = free.filter((q) => q[2] >= max - 3), [x, y, c] = (far.length ? far : free)[pick((far.length ? far : free).length)];
        const p = legal.path(t.s, t.id('C'), 'walk', t.sq(x, y))!;
        expect(p.cost).toBe(c);
        // By way of another square: never cheaper, never dearer than one Move, and the Move is legal as it was offered.
        const [vx, vy] = free[pick(free.length)], by = legal.path(t.s, t.id('C'), 'walk', t.sq(x, y), [t.sq(vx, vy)]);
        if (by) {
          expect(by.cost).toBeGreaterThanOrEqual(c); expect(by.cost).toBeLessThanOrEqual(max);
          expect(legal.check(t.s, { n: t.s.ask!.n, act: { k: 'move', mode: 'walk', path: by.path } })).toBeNull();
        }
        const was = t.evs('step').length, go = by && n % 2 ? by : p;
        t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'walk', path: go.path } });
        expect(t.u('C').sq, `board ${n}, Move ${mv}, from ${from} to ${x},${y}\n${grid.join('\n')}`).toBe(t.sq(x, y));
        const steps = t.evs('step').slice(was) as unknown as { cost: number }[];
        expect(steps.reduce((k, e) => k + e.cost, 0)).toBe(go.cost);
        left = 2 - (t.u('C').used['act:waive'] ?? 0); from = [x, y];
      }
    }
  });
  it('tal.ranger.trailblazer (2920): a Jump into undergrowth costs what a Jump costs, and leaves the inch for the step after it', () => {
    const t = table({ rows: ['.A......', 'Cnn.....'], who: { A: pc([T]), C: pc([], { ap: 9 }) } }).start('C').dice([20, 20]);
    t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(1, 1), 'j'], [t.sq(2, 1), 'w']] } });
    // 2" for the Jump, and 1" for the step out of the square beside the Ranger.
    expect([t.u('C').sq, (t.evs('step') as unknown as { cost: number }[]).at(-1)?.cost, t.u('C').used['act:waive']]).toEqual([t.sq(2, 1), 2, 2]);
  });
  it('tal.ranger.trailblazer (2920): the inch is that of the activation, for Moves and Shifts together, and it is there again in the next', () => {
    const t = table({ rows: ['.A......', 'Cnn.....'], who: { A: pc([T]), C: pc([], { ap: 9 }) } }).start('C');
    // A Shift goes 1", and into undergrowth that is 2" without the Ranger.
    expect(cost(t, 'C', 1, 1)).toBe(1);
    t.shift(1, 1);
    expect(t.u('C').sq).toBe(t.sq(1, 1));
    expect(cost(t, 'C', 2, 1)).toBe(2);
    t.end().round().start('C');
    expect(cost(t, 'C', 2, 1)).toBe(1);
  });
});
describe('a Trailblazer, by the second auditor of the sweep', () => {
  const foe = (): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 30 }) as Who;
  const rule = (id: string, spec: object): string => { const k = `fx.audit-trail.${id}`; if (!C.rules.has(k)) C.addRule(k, k, { name: id, ...spec } as never); return k; };
  const paint = (t: Table, cells: [number, number][], cause?: number): Table => t.set((s) => { s.patches.push({ id: s.nextId++, cells: cells.map(([x, y]) => t.sq(x, y)), addTags: TAG.difficult, ...(cause ? { cause } : {}) } as never); s.terrKey += `a2${cause ?? 0}.${s.patches.length}`; });

  it('tal.ranger.trailblazer (2920): a2: whatever the Speed and however far the Ranger, along a row and along a diagonal, the last step is met', () => {
    // C walks k squares to stand beside the Ranger, whose own square is one farther on the other row. The undergrowth follows: 1" and not 2".
    for (const spd of [3, 4, 5, 6, 7, 9]) for (let k = 1; k < spd; k++) {
      const row = `C${'.'.repeat(k)}n${'.'.repeat(12 - k)}`, up = `${'.'.repeat(k + 1)}A${'.'.repeat(12 - k)}`;
      const t = table({ rows: [up, row], who: { A: pc([T]), C: pc([]) } }).set((s) => { s.units[t0(s, 'C')].spd = spd * 2; }).start('C');
      expect(cost(t, 'C', k + 1, 1), `Speed ${spd}, ${k} squares`).toBe(k + 1);
    }
    for (const spd of [4, 6, 7, 9]) for (let k = 1; 1.5 * k + 1 <= spd; k++) {
      // k diagonal steps at 1.5", then one straight into the undergrowth, past a Ranger who stands diagonally beyond.
      const rows = Array.from({ length: 9 }, () => '.'.repeat(14)), at = (x: number, y: number, c: string): void => { rows[y] = rows[y].slice(0, x) + c + rows[y].slice(x + 1); };
      at(0, 0, 'C'); at(k + 1, k + 1, 'A'); at(k + 1, k, 'n');
      const t = table({ rows, who: { A: pc([T]), C: pc([]) } }).set((s) => { s.units[t0(s, 'C')].spd = spd * 2; }).start('C');
      expect(cost(t, 'C', k + 1, k), `Speed ${spd}, ${k} diagonal squares`).toBe(1.5 * k + 1);
    }
  });
  it('tal.ranger.trailblazer (2920): a2: a Large Ranger, and a long Shift, are met on the way as well', () => {
    const big = table({ rows: ['.....A......', '............', 'C....n......'], who: { A: pc([T]), C: pc([]) } }).set((s) => { s.units[t0(s, 'A')].sz = 2; s.units[t0(s, 'C')].spd = 10; }).start('C');
    expect(cost(big, 'C', 5, 2)).toBe(5);
    // A Shift of 4": three diagonal squares of a Shift cost 1" each, and the fourth step is the waived one.
    const far = rule('far-shift', { mods: [{ q: 'custom', v: 4, if: "e('k') == 'shiftAction'" }] });
    const t = table({ rows: ['C.....', '......', '......', '....n.', '....A.', '......'], who: { A: pc([T]), C: pc([], { rules: [far] }) } }).start('C');
    // From 3,3 the undergrowth at 4,3 is beside, and so is the Ranger at 4,4.
    expect(legal.reachFor(t.s, t.u('C'), 'shift').cost[t.sq(4, 3)]).toBe(8);
  });
  it('tal.ranger.trailblazer (2920): a2: magical ground on top of natural ground is ignored by neither, weather on top of it by both', () => {
    const go = (cause?: number): number[] => {
      const t = paint(table({ rows: ['A.....', '.C....', '.nn...'], who: { A: pc([T]), C: pc([]) } }), [[1, 2], [2, 2], [0, 1]], cause), a = cost(t.start('C'), 'C', 1, 2), b = cost(t, 'C', 0, 1);
      return [a, b, cost(t.end().start('A'), 'A', 0, 1)];
    };
    expect(go()).toEqual([2, 2, 2]);
    expect(go(CAUSE.weather)).toEqual([1, 1, 1]);
  });
  it('tal.ranger.trailblazer (2920): a2: an enemy Ranger beside the way, or an enemy beside the Ranger, changes nothing', () => {
    const t = table({ rows: ['.A......', 'Bn......'], who: { A: pc([T]), B: foe() } }).start('B');
    expect(cost(t, 'B', 1, 1)).toBe(2);
  });
  it('tal.ranger.trailblazer (2920): a2: a Knocked Out Ranger still helps (D-190), and one who has left play does not', () => {
    const go = (f: (u: { hp: number; at: string }) => void): number => cost(table({ rows: ['A.....', 'Cn....'], who: { A: pc([T]), C: pc([]) } }).set((s) => f(s.units[t0(s, 'A')] as never)).start('C'), 'C', 1, 1);
    expect([go((u) => { u.hp = 0; }), go((u) => { u.at = 'dead'; })]).toEqual([1, 2]);
  });
  it('tal.ranger.trailblazer (2920): a2: only during the activations of the ally: movement granted in that of somebody else pays in full', () => {
    const idle = rule('idle-2', { aura: [{ r: 3, who: 'ally', mods: [{ q: 'ignoreTerrain', v: 'ice' }] }] });
    const go = (who: 'A' | 'C', more: string[] = []): number => {
      const g = rule(`grant-${who}`, { acts: [{ id: 'go', name: 'Go', cost: {}, harmful: false, target: [{ t: 'unit', who: 'any', range: 20 }], do: [{ op: 'move', who: 't0', d: 4 }] }] });
      const t = table({ rows: ['A.....', 'Cnn...'], who: { A: pc([T], { rules: [g, ...more] }), C: pc([], { rules: [g] }) } });
      t.stop = true; t.start(who).act(`ability:${g}#act.go`, 'C');
      t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(1, 1), 'w']] } } as never);
      expect(t.u('C').sq).toBe(t.sq(1, 1));
      return (t.evs('step') as unknown as { cost: number }[]).at(-1)!.cost / 2;
    };
    // In the activation of C the first 1" is waived, whoever grants the movement.
    expect([go('C'), go('A')]).toEqual([1, 2]);
    // The same where the engine takes its general way, because an Aura of another kind is about.
    expect([go('C', [idle]), go('A', [idle])]).toEqual([1, 2]);
  });
  it('tal.ranger.trailblazer (2920): a2: movement outside it does not use up the inch of the next activation', () => {
    const g = rule('grant-first', { acts: [{ id: 'go', name: 'Go', cost: {}, harmful: false, target: [{ t: 'unit', who: 'any', range: 20 }], do: [{ op: 'move', who: 't0', d: 4 }] }] });
    const t = table({ rows: ['.A....', 'Cnn...'], who: { A: pc([T], { rules: [g] }), C: pc([]) } });
    t.stop = true; t.start('A').act(`ability:${g}#act.go`, 'C');
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(1, 1), 'w']] } } as never);
    t.end().start('C');
    expect(cost(t, 'C', 2, 1)).toBe(1);
  });
});
describe('a Trailblazer, by the third auditor of the sweep', () => {
  const grant = (d: number): string => { const k = `fx.audit-trail.a3-${d}`; if (!C.rules.has(k)) C.addRule(k, k, { name: k, acts: [{ id: 'go', name: 'Go', cost: {}, harmful: false, target: [{ t: 'unit', who: 'any', range: 20 }], do: [{ op: 'move', who: 't0', d }] }] } as never); return k; };
  const last = (t: Table): number => (t.evs('step') as unknown as { cost: number }[]).at(-1)!.cost / 2;

  it('tal.ranger.trailblazer (2920): a3: the Ranger ignores the cost in the activation of somebody else too: only the inch of the allies is tied to an activation', () => {
    const go = (talents: string[]): number => {
      const t = table({ rows: ['C.....', '.Ann..'], who: { A: pc(talents), C: pc([], { rules: [grant(4)] }) } });
      t.stop = true; t.start('C').act(`ability:${grant(4)}#act.go`, 'A');
      t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(2, 1), 'w']] } } as never);
      expect(t.u('A').sq).toBe(t.sq(2, 1));
      return last(t);
    };
    expect([go([T]), go([])]).toEqual([1, 2]);
  });
  it('tal.ranger.trailblazer (2920): a3: "each of their activations": a second one in the same round has an inch of its own, and that of another ally is untouched', () => {
    const t = table({ rows: ['.A......', 'Cnn.....', 'D.......'], who: { A: pc([T]), C: pc([], { ap: 9 }), D: pc([]) } }).start('C');
    t.move(1, 1);
    expect(cost(t, 'C', 2, 1)).toBe(2);
    t.end().set((s) => { const u = s.units[t.id('C')]; u.acted = false; u.ap = 9; }).start('C');
    expect(cost(t, 'C', 2, 1)).toBe(1);
    t.end().set((s) => { s.units[t.id('C')].sq = t.sq(5, 2); s.units[t.id('D')].sq = t.sq(0, 1); }).start('D');
    expect(cost(t, 'D', 1, 1)).toBe(1);
  });
  it('tal.ranger.trailblazer (2920): a3: snow, which is ice and weather at once, is weather, and ice that is neither natural nor weather is not', () => {
    const go = (cause: number): number[] => {
      const t = table({ rows: ['A.....', 'C.....'], who: { A: pc([T]), C: pc([]) } }).set((s) => { s.patches.push({ id: s.nextId++, cells: [1, 0].map((y) => s.map.w * y + 1), addTags: TAG.difficult | TAG.slippery, cause } as never); s.terrKey += `a3${cause}`; }).start('C');
      const c = cost(t, 'C', 1, 1);
      return [c, cost(t.end().start('A'), 'A', 1, 0)];
    };
    expect([go(CAUSE.weather | CAUSE.ice), go(CAUSE.ice)]).toEqual([[1, 1], [2, 2]]);
  });
  it('tal.ranger.trailblazer (2920): a3: the 2" for each 1" climbed stay (1387), and only the undergrowth on top is ignored', () => {
    // Up 2" for 4", and 1" onto the ledge, which is 2" where undergrowth grows on it.
    const go = (talents: string[], who: 'A' | 'C', green: boolean): number => {
      const t = table({ rows: ['A2222222', 'C2222222', '########'], who: { A: pc(talents), C: pc([]) } }).set((s) => {
        for (const u of s.units) u.spd = 14;
        const up = [0, 1].map((y) => s.map.w * y + 1);
        s.patches.push({ id: s.nextId++, cells: [...up, ...up.map((c) => c - 1)], addTags: TAG.climbable } as never);
        if (green) s.patches.push({ id: s.nextId++, cells: up, addTags: TAG.difficult, cause: CAUSE.natural } as never);
        s.terrKey += `a3climb${green}`;
      }).start(who);
      return cost(t, who, 1, who === 'A' ? 0 : 1);
    };
    for (const who of ['A', 'C'] as const) expect([go([], who, false), go([T], who, false), go([], who, true), go([T], who, true)], who).toEqual([5, 5, 6, 5]);
  });
  it('tal.ranger.trailblazer (2920): a3: natural Deep Water is Difficult Terrain for a swimmer (2.9.7): nothing more for the Ranger, and the first 1" for an ally', () => {
    const go = (talents: string[], who: 'A' | 'C'): number[] => { const t = table({ rows: ['A==...', 'C==...'], who: { A: pc(talents), C: pc([]) } }).start(who), y = who === 'A' ? 0 : 1; return [cost(t, who, 1, y), cost(t, who, 2, y)]; };
    expect([go([T], 'A'), go([T], 'C'), go([], 'C')]).toEqual([[1, 2], [1, 3], [2, 4]]);
  });
});
function t0(s: { units: { name: string; key?: string }[] }, _k: string): number { return s.units.findIndex((u) => u.name === _k); }
