// What the second audit of consistency-1 found: ties for the nearest combatant (R-174 as amended), and Resting Groups under forced movement (1359, R-325).
import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-1', 'monsters-3', 'monsters-9'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0, ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who } as never);

describe('The nearest combatant (R-174, 7685 to 7690)', () => {
  const fall = (t: Table): Table => t.run((g) => { g.push('lose', { u: t.id('W'), n: 999, by: -1, sid: -1, ent: 'x', why: 'x' }); });
  it('c3 mon.fire-beetle.death-flare (9386): at equal HP whoever hurt the Beetle last suffers it, and without one a die decides', () => {
    for (const k of ['B', 'C']) {
      const t = put(['.....', '.BWC.', '.....'], { W: { m: 'mon.fire-beetle' }, B: hero(), C: hero() }).dice([4, 3]);
      t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id(k); });
      fall(t);
      expect([60 - t.u('B').hp, 60 - t.u('C').hp, t.left]).toEqual(k === 'B' ? [3, 0, 0] : [0, 3, 0]);
    }
    const t = fall(put(['.BWC.'], { W: { m: 'mon.fire-beetle' }, B: hero(), C: hero() }).dice([2, 2], [4, 3]));
    expect([t.u('B').hp, t.u('C').hp, t.left]).toEqual([60, 57, 0]);
  });
  it('c3 mon.possessed-corpse.carrion-burst (8275): of two equally near, the one with the lower HP, without a die', () => {
    for (const [b, c] of [[50, 40], [40, 50]]) {
      const t = fall(put(['.BWC.'], { W: { m: 'mon.possessed-corpse' }, B: hero({ hp: b }), C: hero({ hp: c }) }).dice([20, 2]));
      const sick = (k: string): boolean => t.u(k).cond.some((x) => x.c === 'poisoned');
      expect([sick('B'), sick('C'), t.left]).toEqual([b < c, c < b, 0]);
    }
  });
});

describe('A Resting Group (7623, 7624, 1359)', () => {
  const field = (y: number, x: Partial<Who> = {}, blind = true, from = 11): Table => {
    const rows = Array.from({ length: 16 }, () => '.'.repeat(24));
    rows[1] = `${'.'.repeat(12)}W${'.'.repeat(11)}`; rows[y] = `${'.'.repeat(from)}A${'.'.repeat(23 - from)}`;
    const t = put(rows, { W: { m: 'mon.goblin', asleep: true }, A: hero(x) }).free();
    if (blind) t.set((s) => { s.units[t.id('W')].cond.push({ c: 'blinded', src: -1, by: -1 } as never); });
    return t;
  };
  const push = (t: Table, k: 'push' | 'slide' = 'push'): boolean => { t.run((g) => { g.push('forced', { u: t.id('A'), k, d: 2, dir: 2, from: -1, by: -1, sid: -1 }); }); return t.s.groups[0].awake; };
  it('c3 rule.9-4 (7623): an own Shift past at 6" wakes them, one past at 7", a Slide, and a Push do not (R-207, owner), and the combatant ends where the Push left them', () => {
    const stride = (t: Table, y: number): boolean => { t.run((g) => { g.push('move', { u: t.id('A'), mode: 'shift', path: [[t.sq(12, y), 'w'], [t.sq(13, y), 'w']], max: 99, granted: 1, by: -1 } as never); }); return t.s.groups[0].awake; };
    expect([stride(field(7), 7), stride(field(8), 8), push(field(7), 'slide'), push(field(7))]).toEqual([true, false, false, false]);
    const t = field(7), z = t.u('A').z;
    push(t);
    expect([t.u('A').sq, t.u('A').z]).toEqual([t.sq(13, 7), z]);
  });
  it('c3 rule.9-4 (7631): a Hidden one, and a Knocked Out one, wake nobody on their way', () => {
    const t = field(7);
    t.set((s) => { s.units[t.id('A')].cond.push({ c: 'hidden', src: -1, by: -1 } as never); });
    expect(push(t)).toBe(false);
    expect(push(field(7, { hp: 0 }))).toBe(false);
  });
  it('c3 rule.9-4 (7624): a visible enemy whom a Push carries past in LOS at 12" wakes them, and one at 13" does not', () => {
    // 12.5" at both ends of the way.
    expect([push(field(13, {}, false)), push(field(14, {}, false))]).toEqual([true, false]);
  });
});
