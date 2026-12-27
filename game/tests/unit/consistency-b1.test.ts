// R-328 (7688): the most recent attacker among the tied. R-02 (7623): the 6" trigger needs a movement. Cleave (3583): one offer for each attack.
import { beforeAll, describe, expect, it } from 'vitest';
import { wakeCheck } from '../../src/engine/move.ts';
import { lastOf } from '../../src/engine/unit.ts';
import { ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-1', 'monsters-9', 'weapons'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0, ...x });
const lose = (t: Table, who: string, by: string): Table => t.run((g) => { g.push('lose', { u: t.id(who), n: 1, by: t.id(by), sid: -1, ent: 'x', why: 'x' }); });

describe('Who hurt a Monster (7688, R-328)', () => {
  const board = (seed: number): Table => table({ rows: ['....D....', 'B...W...C', '.........', '.........', '....E....'], who: { W: { m: 'mon.goblin', hp: 99 }, B: hero(), C: hero(), D: hero({ hp: 90 }), E: hero({ hp: 90 }) }, seed } as never).free();
  it('b1 rule.9-5.target-priorities-and-tie-breakers (7688): the order holds for each attacker, however often and in whatever order they strike', () => {
    const t = board(1);
    expect(lastOf(t.u('W'), [t.id('B'), t.id('C')])).toBe(-1);
    for (const k of ['C', 'B', 'C', 'B', 'E', 'D', 'E']) lose(t, 'W', k);
    const best = (...l: string[]): number => lastOf(t.u('W'), l.map((x) => t.id(x)));
    expect([best('B', 'C', 'D', 'E'), best('B', 'C', 'D'), best('B', 'C'), best('C')]).toEqual(['E', 'D', 'B', 'C'].map((x) => t.id(x)));
    // Plain state: it survives a save.
    const w = JSON.parse(JSON.stringify(t.u('W')));
    expect(lastOf(w, [t.id('C'), t.id('B')])).toBe(t.id('B'));
  });
  it('b1 rule.9-5.target-priorities-and-tie-breakers (7688): one who hurt it long ago comes before one who never did, and when neither did a die decides', () => {
    const prim = (seed: number, ...by: string[]): string => { const t = table({ rows: ['B...W...C.........D'], who: { W: { m: 'mon.goblin', hp: 99 }, B: hero(), C: hero(), D: hero() }, seed } as never).free(); for (const k of by) lose(t, 'W', k); t.start('W'); return ['B', 'C', 'D'].find((k) => t.id(k) === t.u('W').mon!.primary)!; };
    const all = (...by: string[]): string[] => [...new Set(Array.from({ length: 12 }, (_, i) => prim(i + 1, ...by)))].sort();
    expect([all('B', 'D'), all('C', 'B', 'D'), all('D')]).toEqual([['B'], ['B'], ['B', 'C']]);
  });
});

describe('The start of the Monster Phase (1104, 7623, R-02)', () => {
  it('b1 rule.9-4 (7623, R-02): an enemy who stands within 6" out of sight wakes nobody without a movement, one in sight does, and one who moves there does', () => {
    const make = (row: string): Table => table({ rows: ['.........', row, '.........'], who: { W: { m: 'mon.goblin', asleep: true }, A: hero() } } as never).free();
    const blind = (t: Table): Table => t.set((s) => { s.units[t.id('W')].cond.push({ c: 'blinded', src: -1, by: -1 } as never); });
    const awake = (t: Table): boolean => t.s.groups[0].awake;
    const a = blind(make('W...A....'));
    expect(awake(a.run((g) => wakeCheck(g)))).toBe(false);
    // R-207 (owner): a Push is no movement of their own.
    expect(awake(a.run((g) => { g.push('forced', { u: a.id('A'), k: 'push', d: 1, dir: 2, from: -1, by: -1, sid: -1 }); }))).toBe(false);
    expect(awake(a.run((g) => { g.push('move', { u: a.id('A'), mode: 'shift', path: [[a.u('A').sq + 1, 'w']], max: 99, granted: 1, by: -1 } as never); }))).toBe(true);
    expect(awake(make('W...A....').run((g) => wakeCheck(g)))).toBe(true);
  });
});

describe('Cleave (3583, 3588)', () => {
  it('b1 trait.cleave (3583): a Claymore whose Graze fells the target offers one free attack, not two, and the next attack of the activation offers its own', () => {
    const t = table({ rows: ['..D.....', '.AB.....', '..C.....'], who: { A: { plain: [5, 0, 0, 0], rec: { items: [{ e: 'wpn.claymore', q: 1 }] } }, B: { m: 'mon.goblin', hp: 2 }, C: { m: 'mon.goblin', hp: 2 }, D: { m: 'mon.goblin' } } } as never).start('A');
    const n = (): number => t.asked.filter((q) => q.title.startsWith('Cleave')).length;
    t.dice([12, 1]).act('attack:0', 'B');
    expect([t.u('B').hp, n(), t.left]).toEqual([0, 1, 0]);
    t.dice([12, 1], [12, 1]).act('attack:0', 'C');
    expect([t.u('C').hp, n(), t.left]).toEqual([0, 2, 0]);
  });
});
