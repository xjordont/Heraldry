// What random battles with everything in chapters 6 to 9 have found (tools/arena.ts). Each case is the cause on a small board, and not the battle itself. The numbers are lines of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { cells } from '../../src/engine/space.ts';
import type { Op, PathStep, RuleSpec } from '../../src/engine/types.ts';

const ID = 'fx.arena-1.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 0, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const run = (t: Table, who: string, tgt: string, ops: Op[]): Table => {
  const ent = `${ID}p${n++}`, u = t.id(who);
  C.addProg(`${ent}#do`, ent, ops);
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
/** Somebody's zone on these squares. */
const lay = (t: Table, who: string, at: [number, number][], spec: RuleSpec, v: One = {}): Table =>
  run(t, who, who, [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, rule: spec, name: 'Laid', until: 'roundEnd', v } as Op]).set((s) => { s.zones[s.zones.length - 1].cells = at.map(([x, y]) => t.sq(x, y)); s.terrKey = `arena${n++}`; });
const at = (t: Table, who: string): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
const share = (t: Table, a: string, b: string): boolean => { const l = cells(t.s, t.u(b)); return cells(t.s, t.u(a)).some((q) => l.includes(q)); };
const fly = (d: number, more: RuleSpec['mods'] = []): string => rule('Wings', { mods: [{ q: 'fly', v: d }, ...more!] });
const soar = (t: Table, path: [number, number][]): Table => t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path: path.map(([x, y]): PathStep => [t.sq(x, y), 'f']) } });
const line = (x: number, to: number, y = 0): [number, number][] => Array.from({ length: to - x }, (_, i) => [x + i + 1, y]);
/** Whoever comes in is stopped there, like the Move that Nature's Grasp ends (6872). */
const HALT: RuleSpec = { on: [{ at: 'enters', who: 'any', once: 'adventure', do: [{ op: 'halt', who: 'it' }] }] };

beforeAll(async () => { await ready(); });

describe('a flight through solid ground', () => {
  it('goes all the way that was offered, also when it is inside a hill on the way (1325, 4263)', () => {
    // 6" along the ground and through a hill of 2" cost 6", and nobody pays for coming down from a hill on which they never stood.
    const t = put(['A..22......'], { A: hero({ ap: 3, rules: [fly(6, [{ q: 'moveThrough', v: 'all' }])] }) }).start('A');
    const p = legal.path(t.s, t.id('A'), 'fly', t.sq(6, 0))!;
    expect(p.cost).toBe(12);
    soar(t, line(0, 6));
    expect([at(t, 'A'), t.u('A').z, t.evs('move.end')[0].why]).toEqual([[6, 0], 0, undefined]);
  });
  it('still pays for the way up when it ends on the hill (1325)', () => {
    const t = put(['A..22......'], { A: hero({ ap: 3, rules: [fly(6, [{ q: 'moveThrough', v: 'all' }])] }) }).start('A');
    expect(legal.path(t.s, t.id('A'), 'fly', t.sq(4, 0))!.cost).toBe(12);
  });
});

describe('a movement that ends in the space of somebody else', () => {
  // The board remembers one combatant for each square, the last in the list. So the one who flies has to come after the one below.
  it('a flight that is stopped above a combatant comes down beside them (1321, 1325, 4.4.10)', () => {
    const t = lay(put(['A..B......', '..........'], { B: hero(), A: hero({ ap: 3, rules: [fly(8)] }) }), 'B', [[3, 0]], HALT).start('A');
    soar(t, line(0, 6));
    expect(share(t, 'A', 'B')).toBe(false);
    expect([at(t, 'B'), Math.max(Math.abs(at(t, 'A')[0] - 3), at(t, 'A')[1])]).toEqual([[3, 0], 1]);
  });
  it('the same for a Large one that is only partly above them', () => {
    const t = lay(put(['A.........', '...B......', '..........', '..........'], { B: hero(), A: { m: 'mon.dire-bear', side: 0, rules: [fly(8)] } }), 'B', [[3, 1]], HALT);
    t.run((g) => g.push('move', { u: t.id('A'), mode: 'fly', path: line(0, 5).map(([x, y]) => [t.sq(x, y), 'f']), max: 16 }));
    expect(t.u('A').sq).not.toBe(t.sq(0, 0));
    expect(share(t, 'A', 'B')).toBe(false);
  });
  it('a Push that begins partly above somebody does not end there (1371)', () => {
    // Pushed 1" to the East, the Large body would still cover B.
    const t = put(['A.........', '..B.......', '..........', '..........'], { B: hero(), A: { m: 'mon.dire-bear', side: 0 } });
    t.set((s) => { s.units[t.id('A')].sq = t.sq(1, 0); });
    t.run((g) => g.push('forced', { u: t.id('A'), k: 'push', d: 1, dir: 2, by: -1, sid: -1 }));
    expect(at(t, 'A')).toEqual([1, 0]);
  });
});

describe('a state that was given to the engine', () => {
  it('keeps what its zones remember: a Gravity Knot gives the die of a Critical Cast once, and only in the new state (5753, 8.2)', () => {
    const knot = C.rules.get('pow.arcane.gravity-knot#do.1.rule') ? 'pow.arcane.gravity-knot#do.1.rule' : '';
    expect(knot).not.toBe('');
    const t = lay(put(['A.........', '.........K'], { K: hero(), A: hero({ ap: 3, hp: 30 }) }), 'K', [[0, 0]], {}, { die: 1 });
    t.set((s) => { s.zones[0].r = knot; }).start('A');
    const was = t.s, copy = JSON.stringify(was.zones);
    t.move(3, 0);
    expect(t.s.zones[0]?.v?.die).toBe(0);
    expect(JSON.stringify(was.zones)).toBe(copy);
  });
  it("keeps the end of a spell that Vane's Formula lengthens (5012)", () => {
    const spell = 'pow.arcane.mana-shield', t = put(['A...'], { A: hero({ hp: 20 }) });
    t.set((s) => { s.zones = []; s.units[0].cond.push({ c: 'slowed', ent: spell, by: 0, until: { t: 'roundEnd', r: 1 } } as never); });
    const was = t.s, copy = JSON.stringify(was.units[0].cond);
    t.say('4 HP', 'mana').run((g) => g.push('x:items-5.formula', { c: ctx({ self: 0, own: 0 }) }));
    expect((t.u('A').cond.find((x) => x.c === 'slowed')!.until as { r: number }).r).toBeGreaterThan(1);
    expect(JSON.stringify(was.units[0].cond)).toBe(copy);
  });
  it('shares no zone values with its copy', () => {
    const t = lay(put(['A...'], { A: hero() }), 'A', [[0, 0]], {}, { die: 1 }), c = cloneState(t.s);
    c.zones[0].v!.die = 0;
    expect(t.s.zones[0].v!.die).toBe(1);
  });
});
