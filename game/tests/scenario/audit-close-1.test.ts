// The tests named 13012 and 12223 are red on purpose, until the findings of close-audit-1 are corrected.
// The first closing audit, on the boards of the scenarios: the Chasm under the Potion of Levitation (4289, 13052, R-342), parties without a Leader, the Swarm
// clock and the inert Colossus (14126, 14794, R-340), the Trial of the Gateway (12542 to 12614), and a Finale that is conceded (15877).
import { beforeAll, describe, expect, it } from 'vitest';
import { on } from '../../src/engine/space.ts';
import type { Op, State } from '../../src/engine/types.ts';
import { concede } from '../../src/scenarios/index.ts';
import { ready } from '../kit.ts';
import { begun, load, scene, type Scene } from './kit.ts';

const POTION = 'pot.t5.potion-of-levitation';
beforeAll(async () => { await ready(); await load(); });

describe('the Chasm Crossing (13052, R-342)', () => {
  const chasm = (t: Scene, q: number): boolean => !!t.s.map.features[t.s.map.feat[q]]?.fall, w = 36;
  /** A1 on the rim, with the Chasm beyond it, and the direction that leads over it. */
  const rim = (drunk: boolean): { t: Scene; dir: number } => {
    const t = scene('scn.undermarches-2', { size: 2, rec: { A1: { items: [{ e: POTION, n: 1 }] as never } } }).clear(true) as Scene, m = t.s.map;
    for (let q = 0; q < m.w * m.h; q++) for (const [dir, by] of [[0, -w], [2, 1], [4, w], [6, -1]]) {
      const far = [1, 2, 3].map((k) => q + k * by), free = (c: number): boolean => c >= 0 && c < m.w * m.h && m.type[c] === 0 && !m.tags[c] && m.feat[c] < 0;
      if (q % w < 4 || q % w > 31 || !free(q) || !free(q - by) || !far.every((c) => c >= 0 && c < m.w * m.h && chasm(t, c))) continue;
      t.put('A1', q); if (t.u('A1').sq !== q) continue;
      t.set((s) => { for (const u of s.units) if (u.id !== t.id('A1') && u.at === 'in') u.at = 'reserve'; });
      if (drunk) t.start('A1').act('item:0');
      return { t, dir };
    }
    throw new Error('no rim');
  };
  const push = (t: Scene, dir: number, d: number): Scene => { t.ev = []; return t.run((g) => g.push('forced', { u: t.id('A1'), k: 'slide', d, by: -1, sid: -1, dir })) as Scene; };
  it('4289: whoever hovers stays over it until the end of the round, and is lost then', () => {
    const { t, dir } = rim(true); push(t, dir, 2);
    expect([on(t.u('A1')), chasm(t, t.u('A1').sq), t.evs('fall').length]).toEqual([true, true, 0]);
    push(t, dir, 1); expect([on(t.u('A1')), t.evs('fall').length]).toEqual([true, 0]);
    t.end(); expect(on(t.u('A1'))).toBe(true);
    t.free().round(); expect([on(t.u('A1')), t.evs('fall').length]).toEqual([false, 1]);
  });
  it('4289: pushed back to the rim in the same round, they stand there, and nothing happens at the end of the round', () => {
    const { t, dir } = rim(true), q = t.u('A1').sq; push(t, dir, 2); push(t, (dir + 4) & 7, 2);
    expect([t.u('A1').sq, on(t.u('A1'))]).toEqual([q, true]);
    t.end().free().round(); expect([on(t.u('A1')), t.u('A1').sq]).toEqual([true, q]);
  });
  it('13052: anybody else is gone at once', () => { const { t, dir } = rim(false); push(t, dir, 2); expect(on(t.u('A1'))).toBe(false); });
  it('13012, 4289: no Crumbling Ledge drops whoever has drunk the potion before the end of the round', () => {
    const t = scene('scn.undermarches-2', { size: 2 }).clear(true) as Scene;
    const ledge = t.s.map.features.filter((f) => /crumbling/i.test(`${f.id} ${f.name} ${f.sem}`)).flatMap((f) => f.cells); expect(ledge.length).toBeGreaterThan(0);
    const go = (drunk: boolean): Scene => { const y = scene('scn.undermarches-2', { size: 2, rec: { A1: { items: [{ e: POTION, n: 1 }] as never } } }).clear(true) as Scene; y.put('A1', ledge[0]); expect(y.u('A1').sq).toBe(ledge[0]); y.start('A1'); if (drunk) y.act('item:0'); y.dice([20, 1], [20, 1], [20, 1], [20, 1]); y.end(); return y.free() as Scene; };
    expect(on(go(false).u('A1'))).toBe(false);
    expect(on(go(true).u('A1'))).toBe(true);
  });
});

describe('what a rule gives to a party without a Leader on the board', () => {
  const each = (f: (s: State, t: Scene) => void, side = 'each'): [number, number] => { const t = scene('scn.greenmark-1', { mode: 'pvpve', size: 2 }).clear(true) as Scene, was = [t.coins(0), t.coins(1)]; t.set((s) => f(s, t)); t.ops('', [{ op: 'party', side, do: [{ op: 'coins', n: '3' }] }] as unknown as Op[]); return [t.coins(0) - was[0], t.coins(1) - was[1]]; };
  it('goes to each of the two parties, whatever has become of its Leader', () => {
    expect(each(() => {})).toEqual([3, 3]);
    expect(each((s) => { for (const p of s.parties) p!.leader = -1; })).toEqual([3, 3]);
    // 2024: a Leader who is dead or has left remains the Party Leader.
    expect(each((s) => { for (const p of s.parties) s.units[p!.heroes[0]].at = 'dead'; })).toEqual([3, 3]);
    expect(each((s) => { for (const p of s.parties) { p!.leader = -1; for (const h of p!.heroes) s.units[h].at = 'escaped'; } })).toEqual([3, 3]);
    expect(each((s) => { for (const p of s.parties) p!.leader = -1; }, '1')).toEqual([0, 3]);
  });
  it('and a side that is not there gets nothing, and breaks nothing', () => {
    const t = scene('scn.greenmark-1', { size: 2 }).clear(true) as Scene, was = t.coins(0);
    t.set((s) => { s.parties[0]!.leader = -1; }).ops('', [{ op: 'party', side: 'each', do: [{ op: 'coins', n: '3' }] }, { op: 'party', side: '1', do: [{ op: 'coins', n: '5' }] }] as unknown as Op[]);
    expect(t.coins(0) - was).toBe(3);
  });
  for (const lead of [true, false]) it(`12223: the party that lost the Setup Roll-off is asked for the edge through one of its own Heroes, ${lead ? 'with' : 'without'} a Leader`, () => {
    const t = scene('scn.greenmark-3', { mode: 'pvpve', size: 2 }) as Scene, cap = t.s.units.find((u) => /captain/i.test(u.name))!, w = t.s.map.w;
    t.stop = true;
    t.set((s) => { s.scen.winner = 0; s.round = 3; if (!lead) s.parties[1]!.leader = -1; const u = s.units[cap.id]; u.at = 'in'; u.sq = 17 * w + 17; }).fire('roundEnd');
    expect(t.ask!.title).toMatch(/edge/);
    expect(t.ask!.side).toBe(1);
    expect(t.s.parties[1]!.heroes).toContain(t.ask!.u);
  });
});

describe('clock.swarm (14794) and mon.cursed-colossus.awaken-protocol (14126), R-340', () => {
  const end = (t: Scene, r: number): Scene => t.set((s) => { s.round = r; }).fire('roundEnd') as Scene, clocks = (t: Scene) => t.evs('clock') as unknown as { group: number; k: string }[];
  it('clock.swarm: nothing before Round 3, then one Group each round, then the bonus once for each Awake Group, and never the statue', () => {
    const t = scene('scn.sun-drowned-5', { size: 2 }).free() as Scene, stone = t.u('colossus').group;
    end(t, 1); end(t, 2); expect(clocks(t)).toHaveLength(0);
    const n = t.s.groups.filter((g) => g.n !== stone && g.units.some((i) => on(t.s.units[i]))).length, rest = t.s.groups.filter((g) => g.n !== stone && !g.awake && g.units.some((i) => on(t.s.units[i]))).length;
    for (let i = 0; i < rest + n + 2; i++) end(t, 3 + (i % 5));
    const l = clocks(t); expect(l.filter((x) => x.k === 'wakes')).toHaveLength(rest);
    expect(l.filter((x) => x.k === 'bonus')).toHaveLength(n); expect(new Set(l.filter((x) => x.k === 'bonus').map((x) => x.group)).size).toBe(n);
    expect(l.some((x) => x.group === stone)).toBe(false);
  });
  it('clock.swarm: another Resting Group holds off the loss of Round 8, and the statue beside it changes nothing', () => {
    const t = scene('scn.sun-drowned-5', { size: 2 }).free() as Scene, stone = t.u('colossus').group;
    // Two that rest: the clock wakes one at the end of Round 8, and the other holds the loss off.
    const l = t.s.groups.filter((g) => g.n !== stone && g.units.some((i) => on(t.s.units[i])));
    t.set((s) => { for (const g of l) s.groups[g.n - 1].awake = false; });
    end(t, 8).judge(); expect(t.end_ === null).toBe(l.length > 1);
  });
  it('mon.cursed-colossus.awaken-protocol: noise, sight, and a Hero beside it leave it inert, and 15 damage in two rounds wake it', () => {
    const t = scene('scn.sun-drowned-5', { size: 2 }).clear() as Scene, body = t.obj('statue').body![0] as never;
    t.put('A1', 'colossus').start('A1').end(); expect(t.u('colossus').still).toBe(1);
    t.hurt(body, 'A1', 7).free().round(); t.hurt(body, 'A2', 7); expect(t.u('colossus').still).toBe(1);
    t.hurt(body, 'A2', 1); expect([t.u('colossus').still, t.s.groups[t.u('colossus').group - 1].awake]).toEqual([undefined, true]);
  });
});

describe('scn.ashlands-2 (12542 to 12614)', () => {
  const G2 = 'scn.ashlands-2';
  it('scn.ashlands-2 (12571): the Guardian at every Party Size and APL has the printed numbers', () => {
    for (const size of [1, 2, 3, 4]) for (const lvl of [1, 3, 5]) {
      const t = scene(G2, { size, lvl }).clear(true) as Scene; t.put('A1', 'pe1'); t.set((s) => { s.units[t.id('A1')].ap = 3; }).start('A1').dice([20, 20]).act(t.way('pe1'));
      const u = t.s.units.find((x) => x.mon?.m === 'mon.guardian-construct')!;
      expect([u.hpMax, u.av, u.spd, u.lvl, u.sz, t.s.groups[u.group - 1].awake], `${size} of Level ${lvl}`).toEqual([Math.floor((5 * size * (5 + lvl)) / 2), 2 + Math.floor(lvl / 2), 10, Math.min(8, Math.max(4, lvl + 2)), 1, true]);
    }
  });
  it('scn.ashlands-2 (12601, 12605): the same Pedestal gives a party one point and no second, and a failure gives none and brings no Guardian', () => {
    const t = scene(G2, { size: 2 }).clear(true) as Scene, go = (who: string, key: string, r: number): string | null => { t.end(); t.set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; }).put(who, key).start(who); const no = t.no(t.way(key)); if (!no) t.free().dice([20, r]).act(t.way(key)).free(); return no; };
    expect(go('A1', 'pe1', 1)).toBeNull(); expect(t.s.units.some((x) => x.mon?.m === 'mon.guardian-construct' && on(x))).toBe(false);
    expect(go('A1', 'pe1', 20)).toBeNull(); expect(t.s.units.some((x) => x.mon?.m === 'mon.guardian-construct' && on(x))).toBe(true);
    expect(go('A2', 'pe1', 20)).not.toBeNull();
  });
});

describe('a Finale that is given up (15877)', () => {
  it('is a Defeat at once, asks nothing more, and is the same when it is replayed', () => {
    const { state } = begun('scn.greenmark-1', { size: 2 }), a = concede(state, 0).state, b = concede(state, 0).state;
    expect(a.over).toMatchObject({ winner: -1, grade: 'catastrophe', coins: [0, 0] }); expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(state.over).toBeNull();
  });
});
