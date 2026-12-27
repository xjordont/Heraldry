// The audit of consistency-3: ties for the nearest combatant (7685 to 7690, R-174), and Resting Groups under forced movement (7618 to 7631, 1359).
import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-1', 'monsters-2', 'monsters-3', 'monsters-9', 'monsters-10'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0, ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who } as never);
const lose = (t: Table, who: string, n: number, by = ''): Table => t.run((g) => { g.push('lose', { u: t.id(who), n, by: by ? t.id(by) : -1, sid: -1, ent: 'x', why: 'x' }); });
const sick = (t: Table, k: string): boolean => t.u(k).cond.some((x) => x.c === 'poisoned');

describe('The nearest combatant (7685 to 7690, R-174)', () => {
  it('audit3 mon.fire-beetle.death-flare (9386): nearness comes before HP, a friend with fewer HP before an enemy, and nobody 2" away', () => {
    // C stands diagonally, 1.5" away.
    const t = lose(put(['..C', 'BW.', '...'], { W: { m: 'mon.fire-beetle' }, B: hero(), C: hero({ hp: 5 }) }).dice([4, 3]), 'W', 999);
    expect([60 - t.u('B').hp, 5 - t.u('C').hp, t.left]).toEqual([3, 0, 0]);
    // The Goblin has the fewest HP of all.
    const f = lose(put(['BWG'], { W: { m: 'mon.fire-beetle' }, B: hero(), G: { m: 'mon.goblin' } }).free(), 'W', 999);
    expect([f.u('B').hp, f.evs('damage').map((e) => (e as unknown as { u: number }).u)]).toEqual([60, [f.id('G')]]);
    const n = lose(put(['B.W'], { W: { m: 'mon.fire-beetle' }, B: hero() }).free(), 'W', 999);
    expect([n.u('B').hp, n.evs('damage').length]).toEqual([60, 0]);
  });
  it('audit3 mon.possessed-corpse.carrion-burst (8275): exactly 2" is within, 3" is not, and a success leaves no poison', () => {
    const go = (row: string, d: number): boolean => sick(lose(put([row], { W: { m: 'mon.possessed-corpse' }, B: hero() }).dice([20, d], [4, 2]), 'W', 999), 'B');
    expect([go('B.W', 2), go('B..W', 2), go('B.W', 19)]).toEqual([true, false, false]);
  });
  it('audit3 mon.gnoll.rampage (9452): the Shift goes 3" and no farther, toward the nearer enemy although another has fewer HP', () => {
    const t = put(['B......W.....C.....D'], { W: { m: 'mon.gnoll' }, B: hero({ hp: 5 }), C: hero(), D: hero() }).free(), x = (): number => t.u('W').sq % t.s.map.w, was = x();
    t.run((g) => { g.fire('defeats', { u: t.id('W'), tgt: t.id('D'), by: t.id('W') }); });
    // A diagonal square costs 1" of a Shift (1343), so that three squares are 3" whichever way they go.
    expect([x() - was, t.evs('step').length]).toEqual([3, 3]);
  });
  // 7688: "The TIED enemy that most recently caused HP damage or HP loss to that Monster."
  it('audit3 (7688) mon.fire-beetle.death-flare: B, then C, then an archer farther away hurt the Beetle: of the tied two C did so most recently', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = table({ rows: ['BWC......D'], who: { W: { m: 'mon.fire-beetle', hp: 9 }, B: hero(), C: hero(), D: hero() }, seed } as never).free();
      lose(t, 'W', 1, 'B'); lose(t, 'W', 1, 'C'); lose(t, 'W', 999, 'D');
      seen.add(t.u('C').hp < 60 ? 'C' : t.u('B').hp < 60 ? 'B' : '-');
    }
    expect([...seen]).toEqual(['C']);
  });
  it('audit3 (7688) rule.9-5.target-priorities-and-tie-breakers: the Primary Target by the same order', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = table({ rows: ['B...W...C.........D'], who: { W: { m: 'mon.goblin', hp: 9 }, B: hero(), C: hero(), D: hero() }, seed } as never).free();
      lose(t, 'W', 1, 'B'); lose(t, 'W', 1, 'C'); lose(t, 'W', 1, 'D');
      t.start('W');
      seen.add(t.u('W').mon!.primary === t.id('C') ? 'C' : t.u('W').mon!.primary === t.id('B') ? 'B' : `${t.u('W').mon!.primary}`);
    }
    expect([...seen]).toEqual(['C']);
  });
});

describe('A Resting Group (7618 to 7631)', () => {
  const forced = (t: Table, u: string, d: number, dir: number, k = 'push'): Table => t.run((g) => { g.push('forced', { u: t.id(u), k, d, dir, from: -1, by: -1, sid: -1 }); });
  const blind = (t: Table): Table => t.set((s) => { s.units[t.id('W')].cond.push({ c: 'blinded', src: -1, by: -1 } as never); });
  const rows = (h: number, at: Record<string, [number, number]>, wall: (x: number, y: number) => boolean = () => false): string[] => Array.from({ length: h }, (_, y) => Array.from({ length: 24 }, (_, x) => Object.keys(at).find((k) => at[k][0] === x && at[k][1] === y) ?? (wall(x, y) ? '#' : '.')).join(''));
  it('audit3 rule.9-4 (7624, 7631): sight through a gap in a wall that a Push carries them past, 10" away; not when Invisible, and not with the wall closed', () => {
    const go = (gap: boolean, inv: boolean): boolean => {
      const t = put(rows(14, { W: [12, 1], A: [8, 11] }, (x, y) => y === 9 && !(gap && x === 12)), { W: { m: 'mon.goblin', asleep: true }, A: hero() }).free();
      if (inv) t.set((s) => { s.units[t.id('A')].cond.push({ c: 'invisible', src: -1, by: -1 } as never); });
      expect(t.s.groups[0].awake).toBe(false);
      forced(t, 'A', 8, 2);
      expect(t.u('A').sq).toBe(t.sq(16, 11));
      return t.s.groups[0].awake;
    };
    expect([go(true, false), go(true, true), go(false, false)]).toEqual([true, false, false]);
  });
  it('audit3 rule.9-4 (7623): behind a wall the 6" need no LOS on the way either, and any Monster of the Group will do', () => {
    const t = blind(put(rows(14, { W: [12, 1], A: [11, 7] }, (_, y) => y === 4), { W: { m: 'mon.goblin', asleep: true }, A: hero() }).free());
    // R-207 (owner): an own Shift, for a Push moves nobody within a distance.
    t.run((g) => { g.push('move', { u: t.id('A'), mode: 'shift', path: [[t.sq(12, 7), 'w'], [t.sq(13, 7), 'w']], max: 99, granted: 1, by: -1 } as never); });
    expect(t.s.groups[0].awake).toBe(true);
  });
  it('audit3 rule.9-4 (7623, 1353): a teleport from one side to the other moves through nothing, and neither does a friend of the Group who is pushed past', () => {
    const make = (m: string | null): Table => blind(put(rows(14, { W: [12, 1], A: [11, 7] }), { W: { m: 'mon.goblin', asleep: true }, A: m ? { m, asleep: true } as never : hero() }).free());
    const t = make(null);
    t.run((g) => { g.push('place', { u: t.id('A'), sq: t.sq(13, 7), k: 'teleport' }); });
    expect([t.u('A').sq, t.s.groups[0].awake]).toEqual([t.sq(13, 7), false]);
    const f = forced(make('mon.goblin'), 'A', 2, 2);
    expect([f.u('A').sq, f.s.groups[0].awake]).toEqual([f.sq(13, 7), false]);
  });
});
