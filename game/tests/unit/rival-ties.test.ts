// What the rival does when nothing much is to be gained: it lays nothing twice, wastes nothing, harms nobody of its own, and comes closer to what matters.
import { describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { step } from '../../src/engine/index.ts';
import * as legal from '../../src/engine/legal.ts';
import type { Decision, State } from '../../src/engine/types.ts';
import { moved, touch } from '../../src/engine/query.ts';
import { viewFor } from '../../src/engine/view.ts';
import { begin } from '../../src/game/battle.ts';
import { makePlan } from '../../src/game/plan.ts';
import { flood, inMood, look } from '../../src/rival/look.ts';
import { aim, Turn } from '../../src/rival/plan.ts';
import { scripted } from '../../src/rival/scripted.ts';
import { LEVELS, PLAIN, STYLE_LIST, type Level } from '../../src/rival/taste.ts';
import { think } from '../../src/rival/think.ts';
import { loadAll, newGame } from '../../tools/load.ts';
import { stage, type Puzzle } from '../puzzles/stage.ts';
import { ready } from '../kit.ts';

const { db } = await loadAll();
await ready();
const ALL = Object.keys(LEVELS) as Level[], E = '........................', far = { side: 1, plain: [3, 1, 1, 1], ap: 0, acted: true, hp: 16, rec: { hpMax: 16, items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } };
const JUNK = [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'gear.rope', q: 1 }, { e: 'gear.caltrops', q: 3 }, { e: 'gear.candles', q: 3 }, { e: 'pot.healing', q: 1 }];
const put = (o: object): State => stage({ name: '', round: 3, coins: [4, 4], ask: 'A', want: {}, ...o } as unknown as Puzzle).s;
const who = (x: object = {}): object => ({ plain: [3, 1, 1, 3], ap: 3, hp: 16, ...x, rec: { hpMax: 16, items: JUNK, ...((x as { rec?: object }).rec ?? {}) } });
/** One activation, with everything that was decided in it. */
function through(s: State, level: Level, seed = 1): { s: State; did: { d: Decision; why: string }[]; at: number[] } {
  const me = s.ask!.u, did: { d: Decision; why: string }[] = [], at = [s.units[me].sq];
  for (let i = 0; i < 20 && s.ask && !s.over && s.units[me].acting; i++) {
    const q = s.ask, t = think(viewFor(s, q.side), q, { level, seed });
    if (q.point === 'act') did.push({ d: t.decision, why: t.reason });
    s = step(s, t.decision).state;
    if (s.units[me].sq !== at.at(-1)) at.push(s.units[me].sq);
  }
  return { s, did, at };
}

describe('nothing to gain', () => {
  const board = { rows: [E, 'A.......................', E, E, E, '.......................B'], who: { A: who(), B: far } };
  for (const level of ALL) it(`${level}: with nobody near, no Rope, Caltrops, candle, or potion is spent, and no way is walked twice`, () => {
    for (const seed of [1, 2, 3]) {
      const x = through(put(board), level, seed);
      expect(x.did.length).toBeGreaterThan(0);
      for (const { d, why } of x.did) { expect(d.act?.k, why).not.toBe('item'); expect(why).not.toMatch(/to recover|as many enemies/); }
      expect(new Set(x.at).size).toBe(x.at.length);
    }
  });
  it('whoever has only walked does not go back to where they began', () => {
    let s = put(board);
    const me = s.ask!.u, from = s.units[me].sq, p = legal.path(s, me, 'walk', from + 3)!;
    s = step(s, { n: s.ask!.n, act: { k: 'move', mode: 'walk', path: p.path } }).state;
    const u = s.units[me], l = inMood({ side: 0, taste: PLAIN, sees: 1, team: 2 }, () => look(s, 0));
    expect(u.sq).toBe(from + 3);
    expect(l.draw(u, from)).toBeLessThan(l.draw(u, from + 1) - 2);
  });
  it('what lies or burns there already is worth nothing a second time, and light is for the dark', () => {
    const s = put({ ...board, who: { A: who({ rec: { powers: ['pow.divine.lantern-of-faith'] } }), B: far } }), u = s.units[s.ask!.u];
    inMood({ side: u.side, taste: PLAIN, sees: 1, team: 2 }, () => {
      const t = new Turn(look(s, u.side), u), bs = legal.actions(s, u.id).filter((b) => !b.no && (b.id.startsWith('item:') || b.id.includes('lantern-of-faith')));
      expect(bs.length).toBeGreaterThan(1);
      for (const b of bs) expect(aim(t, b)?.v ?? 0, b.label).toBeLessThanOrEqual(0.45);
      expect(t.steps(legal.actions(s, u.id)).filter((y) => y.trick)).toEqual([]);
    });
  });
});

describe('harm to its own side', () => {
  it('a Power whose only target is its own caster is never a step', () => {
    const s = put({ rows: [E, 'A.......................', E, E, E, '.......................B'], who: { A: who({ rec: { items: [], powers: ['pow.arcane.glamour-shard'] } }), B: far } }), u = s.units[s.ask!.u];
    const b = legal.actions(s, u.id).find((x) => x.id.includes('glamour-shard'))!;
    expect(b?.no).toBeFalsy();
    inMood({ side: u.side, taste: PLAIN, sees: 0, team: 0 }, () => {
      const t = new Turn(look(s, u.side), u);
      expect(aim(t, b)?.v ?? -1000).toBeLessThan(-100);
      expect(t.steps(legal.actions(s, u.id)).some((y) => y.why.startsWith(b.label))).toBe(false);
    });
  });
});

describe('a dropped treasure', () => {
  for (const level of ['veteran', 'captain', 'warlord'] as const) it(`${level}: whoever has nothing else to do goes for it, by the way that can be walked`, () => {
    const s = put({ rows: [E, 'A.......................', E, '............1...........', E, '.......................B'], who: { A: who(), B: far }, loot: { 1: { name: 'Strongbox', cv: 12 } } }), me = s.ask!.u, o = s.objs.find((y) => y.name === 'Strongbox')!;
    const way = flood(look(s, 0).g, [o.sq]), x = through(s, level), end = x.s.units[me];
    expect(end.carry.includes(o.id) || way[end.sq] < way[s.units[me].sq] - 12, x.did.map((y) => y.why).join(' ')).toBe(true);
  });
});

describe('what would win at once', () => {
  it('a dropped Pelt is taken home by whoever is close enough, at every level but the first, however much is behind', { timeout: 300_000 }, () => {
    let s = newGame(db, { seed: 2, scenario: 'scn.greenmark-1', size: 3 } as never, picker(2)).state;
    const loose = (): boolean => s.objs.some((o) => o.key === 'pelt' && o.held < 0 && !o.gone), mine = (): boolean => s.ask!.point === 'act' && s.units[s.ask!.u].kind === 'hero' && s.units[s.ask!.u].ap === 3;
    for (let n = 1; !(loose() && mine()); n++) { expect(s.over).toBeFalsy(); s = step(s, scripted(s, s.ask!, picker(n))).state; }
    const x = cloneState(s), me = x.ask!.u, pelt = x.objs.find((o) => o.key === 'pelt')!, way = flood(look(x, x.ask!.side).g, [pelt.sq]);
    // The last round but one: 6 to 8 inches from it, and everybody else has acted.
    x.round = 7;
    for (const u of x.units) if (u.kind === 'hero' && u.id !== me) { u.acted = true; u.ap = 0; }
    x.units[me].sq = way.findIndex((d, q) => d >= 12 && d <= 16 && !x.units.some((u) => u.sq === q)); x.units[me].carry = [];
    touch(x); moved(x);
    const t = cloneState(x), side = t.ask!.side;
    expect(look(t, side).decides(t.objs[pelt.id])).toBe(true);
    for (const level of ['veteran', 'captain', 'warlord'] as const) {
      const y = through(t, level, 3), u = y.s.units[me];
      expect(u.carry.includes(pelt.id) || way[u.sq] <= 3, `${level}: ${y.did.map((z) => z.why).join(' ')}`).toBe(true);
      expect(y.did[0].why).toContain('Pelt');
    }
  });
});

describe('the battles in which it was seen', () => {
  /** Battle `n` of those that the study writes out for a reader. */
  function battle(n: number, level: Level, see: (s: State, d: Decision, why: string, next: State) => void): State {
    const p = picker(7932), bag: string[] = [], maps = [...new Set((db.raw as unknown as { scenarios: { id: string }[] }).scenarios.map((x) => x.id))];
    for (let i = 0; ; i++) {
      if (!bag.length) { const l: string[] = [...STYLE_LIST]; while (l.length) bag.push(l.splice(p(l.length), 1)[0]); }
      const style = bag.pop()!, seed = 90_001_000 + i, basic = p(3) === 0, plan = makePlan(db, { seed, mode: 'pvpve', scenario: basic ? 'scn.basic-1' : maps[p(maps.length)], size: 3 + p(2), level: basic ? 1 : [1, 2, 3][p(3)], rival: { level: 'veteran', style } } as never);
      if (i !== n) continue;
      let s = begin(plan).state;
      for (let j = 0; j < 8000 && !s.over; j++) { const q = s.ask!, t = think(viewFor(s, q.side), q, { level, seed: seed + q.side, way: q.side ? { first: style as never } : null }), next = step(s, t.decision).state; see(s, t.decision, t.reason, next); s = next; }
      return s;
    }
  }
  for (const [n, level] of [[5, 'captain'], [3, 'captain'], [2, 'recruit']] as [number, Level][]) it(`${level}, seed ${90_001_000 + n}: nothing is laid twice on one square, no shape is taken and dropped at once, and every reason is true`, { timeout: 600_000 }, () => {
    const laid = new Set<string>();
    let shape = '';
    const end = battle(n, level, (s, d, why, next) => {
      const q = s.ask!, a = d.act, u = q.u >= 0 ? s.units[q.u] : null;
      if (!a || !u || q.point !== 'act') return;
      if (a.k === 'item' || a.k === 'power') {
        const e = a.k === 'item' ? u.items[a.i].e : a.p;
        if (/rope|caltrops|lantern|candles/.test(e)) { const k = `${s.round}.${e}.${JSON.stringify(a.sel)}`; expect(laid.has(k), why).toBe(false); laid.add(k); }
        if (/glamour-shard/.test(e)) expect(a.sel.flatMap((y) => y.u ?? []).every((i) => s.units[i].side !== u.side), why).toBe(true);
      }
      if (a.k === 'ability' && /wild-shape/.test(a.r)) { const k = `${u.id}.${u.acts}`; if (/end$/.test(a.r)) expect(shape, why).not.toBe(k); else shape = k; }
      if (/to recover before/.test(why)) expect(u.hp).toBeLessThan(u.hpMax);
      expect(why).not.toMatch(/as many enemies as possible/);
      expect(next.units[u.id]).toBeDefined();
    });
    expect(end.over).toBeTruthy();
  });
});
