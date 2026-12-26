// The audit of consistency-b1: every rule that names the nearest combatant asks for the most recent attacker among the tied (7688, R-328).
import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, type Roll, type Table, type Who } from '../kit.ts';
import { wakeCheck } from '../../src/engine/move.ts';

beforeAll(async () => { await ready('monsters-2', 'monsters-3', 'monsters-4', 'monsters-9', 'monsters-10', 'monsters-basic'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0, ...x });
const lose = (t: Table, who: string, n: number, by: string): Table => t.run((g) => { g.push('lose', { u: t.id(who), n, by: t.id(by), sid: -1, ent: 'x', why: 'x' }); });
const less = (t: Table): string => ['B', 'C'].filter((k) => t.u(k).hp < 60).join('');

describe('The most recent attacker among the tied (7688, R-328)', () => {
  // B and C are equally near. A, the target, hurt the Monster last, and is not one of those who may suffer the blow.
  for (const [id, m, base, blow, at] of [
    ['mon.ogre.sweeping-blow (8123)', 'mon.ogre', [12, 'Great Club'], [8, 'Sweeping Blow'], 0], ['mon.undead-champion.sweeping-blow (8370)', 'mon.undead-champion', [12, 'War Maul'], [6, 'Sweeping Blow'], 1], ['mon.basic.ogre (17632)', 'mon.basic.ogre', [12, 'Great Club'], [8, 'Sweeping Blow'], 0],
  ] as const) it(`c1 ${id}: the target hurt them last, and of the two others the one who did so later suffers the blow, with no die between them`, () => {
    const go = (...by: string[]): string => {
      const rows = at ? ['.A..', 'BOC.'] : ['.A..', 'BOOC', '.OO.'];
      const t = table({ rows, who: { O: { m, hp: 40 }, A: hero({ hp: 30 }), B: hero(), C: hero() } } as never);
      for (const k of by) lose(t, 'O', 1, k);
      t.dice([base[0], base[0], base[1]] as unknown as Roll, [base[0], 2, base[1]] as unknown as Roll, [blow[0], 3, blow[1]] as unknown as Roll).start('O');
      return `${less(t)}${t.left}`;
    };
    expect([go('B', 'C', 'A'), go('C', 'B', 'A'), go('B', 'A')]).toEqual(['C0', 'B0', 'B0']);
  });
  it('c1 mon.possessed-corpse.carrion-burst (8275): whoever fells them from afar is not the nearest, and of the tied the later attacker checks', () => {
    const go = (...by: string[]): string => { const t = table({ rows: ['BWC......D'], who: { W: { m: 'mon.possessed-corpse' }, B: hero(), C: hero(), D: hero() } } as never); for (const k of by) lose(t, 'W', 1, k); lose(t.dice([20, 2]), 'W', 999, 'D'); return ['B', 'C'].filter((k) => t.u(k).cond.some((c) => c.c === 'poisoned')).join('') + t.left; };
    expect([go('B', 'C'), go('C', 'B'), go('C')]).toEqual(['C0', 'B0', 'C0']);
  });
  it('c1 mon.gnoll.rampage (9452): whoever has just fallen hurt them last, and they Shift toward the later attacker of the two who stand', () => {
    const go = (...by: string[]): string => { const t = table({ rows: ['B.....W.....C......D'], who: { W: { m: 'mon.gnoll', hp: 40 }, B: hero(), C: hero(), D: hero() } } as never).free(), x = t.u('W').sq; for (const k of by) lose(t, 'W', 1, k); t.set((s) => { s.units[t.id('D')].hp = 0; }).run((g) => { g.fire('defeats', { u: t.id('W'), tgt: t.id('D'), by: t.id('W') }); }); return t.u('W').sq < x ? 'B' : t.u('W').sq > x ? 'C' : '-'; };
    expect([go('B', 'C', 'D'), go('C', 'B', 'D')]).toEqual(['C', 'B']);
  });
  it('c1 rule.9-5.target-priorities-and-tie-breakers (7687, 7688): the lowest current HP comes before the most recent attacker, and somebody who only missed is no attacker', () => {
    const prim = (c: number, ...by: string[]): string => { const t = table({ rows: ['B...W...C'], who: { W: { m: 'mon.goblin', hp: 99 }, B: hero(), C: hero({ hp: c }) } } as never).free(); for (const k of by) lose(t, 'W', 1, k); t.start('W'); return t.u('W').mon!.primary === t.id('B') ? 'B' : 'C'; };
    expect([prim(59, 'C', 'B'), prim(60, 'C', 'B'), prim(61, 'B', 'C')]).toEqual(['C', 'B', 'B']);
  });
});

describe('The start of the Monster Phase (7623 to 7631, R-02)', () => {
  it('c1 rule.9-4 (7623, 7624, 7631): without a movement, a wall hides somebody 3" away, 12" in sight wake them and 13" do not, and neither does somebody Hidden or Invisible', () => {
    const go = (row: string, c = ''): boolean => { const t = table({ rows: ['.'.repeat(20).replace(/./g, row.includes('#') ? '#' : '.'), row.padEnd(20, '.'), '.'.repeat(20).replace(/./g, row.includes('#') ? '#' : '.')], who: { W: { m: 'mon.goblin', asleep: true }, A: hero() } } as never).free(); if (c) t.set((s) => { s.units[t.id('A')].cond.push({ c, src: -1, by: -1 } as never); }); return t.run((g) => wakeCheck(g)).s.groups[0].awake; };
    expect([go('W.#A'), go('W...........A'), go('W............A'), go('W..A', 'invisible'), go('W..A', 'hidden')]).toEqual([false, true, false, false, false]);
  });
});
