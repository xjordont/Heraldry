// The scripted rival: always legal, never stuck, the same answer for the same state, and clearly better than somebody who only attacks.
// HS_BOT_GAMES sets how many games each scenario gets (the full count is 300), and how many pairs decide who is better (the full count is 100).
import { describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { step } from '../../src/engine/index.ts';
import * as legal from '../../src/engine/legal.ts';
import type { State } from '../../src/engine/types.ts';
import type { ActionDecl, Op, RuleSpec, TargetSpec } from '../../src/engine/types.ts';
import { beginner } from '../../src/rival/beginner.ts';
import { scripted } from '../../src/rival/scripted.ts';
import { loadAll, newGame } from '../../tools/load.ts';
import { BOTS, play, type Bot } from '../../tools/play.ts';
import { C, ready, table, type Who } from '../kit.ts';

const { db } = await loadAll();
const FULL = Number(process.env.HS_BOT_GAMES ?? 0), GAMES = FULL || 24, PAIRS = FULL ? Math.max(20, Math.round(FULL / 3)) : 20;
const SCENARIOS: { id: string; sizes: number[]; both?: true }[] = [{ id: 'scn.learn-1', sizes: [2] }, { id: 'scn.basic-1', sizes: [1, 2, 3, 4] }, { id: 'scn.greenmark-1', sizes: [1, 2, 3, 4], both: true }];

interface Tally { w: number; l: number; d: number; treasure: number; onPoints: number; ms: number; games: number }
/** Paired games with the sides swapped, from the first player's side. */
function match(a: Bot, b: Bot, scenario: string, sizes: number[], pairs: number, from = 1): Tally {
  const t: Tally = { w: 0, l: 0, d: 0, treasure: 0, onPoints: 0, ms: 0, games: 0 };
  for (let i = 0; i < pairs; i++) for (const flip of [0, 1]) {
    let end: State | null = null;
    const r = play(db, { seed: from + i, scenario, size: sizes[i % sizes.length] }, { every: 1000, bot: (s, q, pick) => ((q.side ^ flip) === 0 ? a : b)(s, q, pick), see: (_s, _d, x) => { if (x.over) end = x; } });
    expect(r.bad ?? [], `${scenario}, seed ${from + i}`).toEqual([]);
    const s = end as State | null;
    t.games++; t.ms += r.ms;
    if (r.winner === -1) t.d++; else if (r.winner === flip) t.w++; else t.l++;
    const own = s!.parties[flip]!, rivals = s!.parties[1 - flip]!;
    if (own.coins.some((c) => c.kind === 'objective' && c.n > 0)) t.treasure++;
    // Won while Heroes of the other side were still standing.
    if (r.winner === flip && rivals.heroes.some((h) => s!.units[h].hp > 0)) t.onPoints++;
  }
  return t;
}
const share = (t: Tally): number => (t.w + t.d / 2) / t.games;

describe('the scripted player', () => {
  for (const { id, sizes, both } of SCENARIOS) it(`is always legal, never stuck, and replays exactly in ${id}`, { timeout: 900_000 }, () => {
    for (let i = 1; i <= GAMES; i++) {
      const r = play(db, { seed: 5000 + i, scenario: id, size: sizes[i % sizes.length], mode: both && (i >> 2) % 2 ? 'pve' : 'pvpve', bot: 'scripted' }, { every: 7, replay: true, most: 1500 });
      expect(r.bad ?? [], `${id}, seed ${5000 + i}`).toEqual([]);
    }
  });

  it('needs no fallback: what it answers is legal as it stands, and the same state gives the same answer', { timeout: 300_000 }, () => {
    for (let seed = 1; seed <= 6; seed++) {
      let s = newGame(db, { seed, scenario: 'scn.basic-1', size: 1 + (seed % 4) } as never, picker(seed)).state, n = 0;
      while (!s.over && n++ < 1500) {
        const q = s.ask!, miss: string[] = [], d = scripted(s, q, picker(n), { miss: (x, y) => miss.push(`${x.point} "${x.title}": ${JSON.stringify(y)}`) }), was = JSON.stringify(s);
        expect(miss, `seed ${seed}`).toEqual([]);
        expect(legal.check(s, d), `${q.title}: ${JSON.stringify(d)}`).toBeNull();
        if (n % 9 === 0) expect(scripted(cloneState(s), q, picker(n))).toEqual(d);
        if (n % 25 === 0) expect(JSON.stringify(s)).toBe(was);
        s = step(s, d).state;
      }
      expect(s.over).toBeTruthy();
    }
  });

  it('beats the beginner in clearly more than half of the paired games', { timeout: 900_000 }, () => {
    const t = match(scripted, beginner, 'scn.basic-1', [1, 2, 3, 4], PAIRS);
    console.log(`scripted against beginner: ${t.w} won, ${t.l} lost, ${t.d} drawn (${(share(t) * 100).toFixed(0)}%), ${(t.ms / t.games).toFixed(0)} ms a game`);
    expect(share(t)).toBeGreaterThan(0.6);
    // It carries treasure out, and wins by the score while the others still stand.
    expect(t.treasure / t.games).toBeGreaterThan(0.4);
    expect(t.onPoints / Math.max(1, t.w)).toBeGreaterThan(0.2);
  });

  it('beats random play nearly always', { timeout: 900_000 }, () => {
    const t = match(scripted, BOTS.random, 'scn.basic-1', [2, 3, 4], Math.max(9, PAIRS >> 1), 300);
    // A Hero who is alone against twelve Monsters often falls before anything is won, and then it is a draw.
    const one = match(scripted, BOTS.random, 'scn.basic-1', [1], Math.max(6, PAIRS >> 2), 300);
    console.log(`scripted against random: ${t.w} won, ${t.l} lost, ${t.d} drawn (${(share(t) * 100).toFixed(0)}%); alone: ${one.w} won, ${one.l} lost, ${one.d} drawn`);
    expect(share(t)).toBeGreaterThan(0.9);
    expect(share(one)).toBeGreaterThan(0.65);
  });
});

describe('the habits of the scripted player', () => {
  it('takes what it walked to, stays where it hides, never waits with treasure when no rival is left, and answers only some attacks', { timeout: 300_000 }, () => {
    let hide = 0, shown = 0, moves = 0, back = 0, idle = 0, yes = 0, asked = 0;
    for (let seed = 1; seed <= 24; seed++) {
      let who = '', trail: number[] = [], hid = false;
      play(db, { seed, scenario: 'scn.basic-1', size: 1 + (seed % 4), bot: 'scripted' }, { every: 1000, see: (s, d, x) => {
        const q = s.ask!;
        if (q.point === 'react') { asked++; if (d.pick?.[0] !== 'no') yes++; }
        if (q.point !== 'act') return;
        const u = s.units[q.u], v = x.units[q.u], now = `${s.round}.${u.id}`;
        if (now !== who) { who = now; trail = [u.sq]; hid = false; }
        if (d.act?.k === 'hide') { hide++; hid = true; }
        if (d.act?.k === 'move') { moves++; if (hid && !v.cond.some((c) => c.c === 'hidden')) shown++; if (v.sq !== u.sq && trail.includes(v.sq)) back++; trail.push(v.sq); }
        if (d.act?.k === 'end' && u.ap > 1 && u.carry.length && !s.units.some((z) => z.kind === 'hero' && z.side !== u.side && z.at === 'in' && z.hp > 0)) idle++;
      } });
    }
    expect(hide).toBeGreaterThan(5);
    expect(shown / hide).toBeLessThan(0.2);
    expect(back / moves).toBeLessThan(0.02);
    expect(idle).toBeLessThan(3);
    expect(yes).toBeGreaterThan(5);
    expect(yes).toBeLessThan(asked);
  });
});

// Abilities that no book has, so that nothing but what they do can tell the player what they are good for.
describe('one decision', async () => {
  await ready();
  const ID = 'fx.bot-test.', near: TargetSpec[] = [{ t: 'unit', who: 'ally', range: 12 }], far: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }], self: TargetSpec[] = [{ t: 'self' }];
  const act = (name: string, target: TargetSpec[], ...ops: unknown[]): string => { C.addRule(ID + name, ID + name, { name, acts: [{ id: 'go', name, cost: { ap: 1 }, target, do: ops as Op[] }] } as RuleSpec); return ID + name; };
  const hero = (x: Partial<Who> = {}, items: string[] = ['wpn.longsword']): Who => ({ plain: [3, 1, 0, 0], ap: 3, hp: 20, ...x, rec: { hpMax: 20, items: items.map((e) => ({ e, q: 1 })) } } as Who), foe = (x: Partial<Who> = {}): Who => hero({ side: 1, ...x });
  const does = (rows: string[], who: Record<string, Who>): { a: ActionDecl; id: (n: string) => number } => { const t = table({ rows, who }).start('A').free(), d = scripted(t.s, t.s.ask!, picker(1)); return { a: d.act!, id: (n) => t.id(n) }; };
  const mend = act('one', near, { op: 'heal', to: 'tgt', roll: '1d8+2' }), stun = act('two', far, { op: 'cond', to: 'tgt', c: 'stunned' }), burst = act('three', [{ t: 'area', shape: { burst: 2 }, range: 24, hits: 'enemy' } as never], { op: 'damage', to: 'area', roll: '1d6', type: 'fire' });
  const hurtful = act('four', self, { op: 'damage', to: 'self', roll: '2d6', type: 'fire' });

  it('strikes down whoever is about to fall', () => { const x = does(['.B...', '.A...', '.C...'], { A: hero(), B: foe(), C: foe({ hp: 1 }) }); expect(x.a).toMatchObject({ k: 'attack', t: [x.id('C')] }); });
  it('heals the ally who is about to fall', () => { const x = does(['.B...', '.D...', '.A...'], { A: hero({ rules: [mend] }), B: foe({ hp: 30 }), D: hero({ hp: 2 }) }); expect(x.a).toMatchObject({ k: 'ability', r: `${mend}#act.go`, sel: [{ u: [x.id('D')] }] }); });
  it('stops a strong enemy whom it cannot fell', () => { expect(does(['.B...', '.A...'], { A: hero({ rules: [stun] }), B: foe({ hp: 30 }) }).a).toMatchObject({ k: 'ability', r: `${stun}#act.go` }); });
  it('hits three at once rather than walking', () => { expect(does(['...........BC', '.A.........D.'], { A: hero({ rules: [burst] }), B: foe({ hp: 5 }), C: foe({ hp: 5 }), D: foe({ hp: 5 }) }).a).toMatchObject({ k: 'ability', r: `${burst}#act.go` }); });
  it('leaves alone what only hurts itself', () => { expect(does(['.B...', '.A...'], { A: hero({ rules: [hurtful] }), B: foe({ hp: 30 }) }).a.k).not.toBe('ability'); });
  it('steps back from an enemy at its side before it shoots', () => { expect(does(['.AB..........'], { A: hero({ plain: [0, 3, 0, 0] }, ['wpn.shortbow']), B: foe({ hp: 30 }) }).a.k).toBe('shift'); });
});

describe('the beginner', () => {
  it('is legal, attacks, and never reacts', { timeout: 300_000 }, () => {
    let hits = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const r = play(db, { seed, scenario: 'scn.basic-1', size: 1 + (seed % 4), bot: 'beginner' }, { every: 7, replay: true, see: (s, d) => { if (s.ask!.point === 'react') expect(d).toMatchObject({ pick: ['no'] }); if (d.act?.k === 'attack') hits++; } });
      expect(r.bad ?? []).toEqual([]);
    }
    expect(hits).toBeGreaterThan(10);
  });
});
