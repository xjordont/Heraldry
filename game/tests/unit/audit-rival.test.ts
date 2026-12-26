// The rival, seen by somebody who did not write it (section 10 of the brief): it learns nothing hidden, answers the question that was asked and not one
// that looks like it, depends on nothing that came before, and does nothing that a person at the table would laugh at.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { step } from '../../src/engine/index.ts';
import * as legal from '../../src/engine/legal.ts';
import type { State } from '../../src/engine/types.ts';
import { viewFor } from '../../src/engine/view.ts';
import { look } from '../../src/rival/look.ts';
import { scripted } from '../../src/rival/scripted.ts';
import { LEVELS, type Level } from '../../src/rival/taste.ts';
import { think } from '../../src/rival/think.ts';
import { brain, type WorkerLike } from '../../src/worker/client.ts';
import type { Question } from '../../src/worker/protocol.ts';
import { loadAll, newGame } from '../../tools/load.ts';
import { ready, table, type Who } from '../kit.ts';
import { stage, wrong, type Puzzle } from '../puzzles/stage.ts';

const { db } = await loadAll();
beforeAll(async () => { await ready(); });
const NAMES = Object.keys(LEVELS) as Level[], json = (x: unknown): string => JSON.stringify(x);
const begin = (seed: number, size: number, variants: string[] = []): State => newGame(db, { seed, scenario: 'scn.basic-1', size, variants }, picker(seed)).state;
/** Every `every`-th question of a battle that the scripted player plays with itself. */
function moments(seed: number, every: number, size = 2, variants: string[] = []): State[] {
  let s = begin(seed, size, variants), n = 0;
  const out: State[] = [];
  while (!s.over && n++ < 1500) { if (s.phase !== 'setup' && n % every === 0) out.push(s); s = step(s, scripted(s, s.ask!, picker(n))).state; }
  return out;
}
type W = Who & { acted?: boolean };
const hero = (items: string[], x: Partial<W> = {}, hpMax = 16): W => ({ plain: [3, 1, 1, 1], ap: 3, hp: hpMax, ...x, rec: { hpMax, items: items.map((e) => ({ e, q: 1, slot: e.startsWith('shd.') ? 'off' : e === 'wpn.shortbow' ? 'both' : 'main' })) } }) as W;
const foe = (items: string[], x: Partial<W> = {}, hpMax = 16): W => hero(items, { side: 1, ...x }, hpMax);
const SWORD = ['wpn.longsword'], ROW = '........................';
const answers = (p: Puzzle, level: Level, n: number): (string | null)[] => { const x = stage(p), q = x.s.ask!; return Array.from({ length: n }, (_, i) => { const a = think(viewFor(x.s, q.side), q, { level, seed: 100 + i * 37 }); return legal.check(x.s, a.decision) ?? (wrong(p, x, a.decision) && a.reason); }); };

describe('audit rival: what it may know', () => {
  it('a view is the same, letter for letter, whatever the seed, the dice, the secrets of the other party, and the tokens nobody has turned', () => {
    let hid = 0;
    for (const s of moments(51, 11, 2, ['traps'])) for (const side of [0, 1] as const) {
      const x = cloneState(s);
      x.opts = { ...x.opts, seed: 13, script: [] as never }; x.rng = { setup: 5, dice: 6, rd: 7, cos: 8 }; x.scriptAt = 3;
      for (const y of [s, x]) y.parties[1 - side]!.secret = { pick: y === s ? 1 : 2 };
      for (const o of x.objs) if (o.secret !== undefined && o.known && !o.known.includes(side)) { hid++; o.secret = { other: 1 } as never; }
      expect(json(viewFor(x, side))).toBe(json(viewFor(s, side)));
      for (const y of [s, x]) delete y.parties[1 - side]!.secret;
    }
    expect(hid).toBeGreaterThan(5);
  });
  it('what goes to the worker is the question and nothing more: no seed of the game, and no state of its dice', () => {
    const sent: Record<string, unknown>[] = [], s = moments(52, 19)[1], v = viewFor(s, s.ask!.side), w: WorkerLike = { postMessage: (m) => { sent.push(m as Record<string, unknown>); }, terminate: () => 0 };
    const b = brain({ script: 'x', data: 'y', make: () => w });
    void b.ask({ view: v, ask: v.ask!, level: 'veteran', seed: 5 });
    b.close();
    expect(sent.map((m) => m.t)).toEqual(['open', 'ask']);
    expect(Object.keys(sent[1]).sort()).toEqual(['ask', 'id', 'level', 'seed', 't', 'view']);
    const got = sent[1].view as State;
    expect(got.rng).toEqual({ setup: 0, dice: 0, rd: 0, cos: 0 }); expect(got.opts.seed).toBe(0); expect(got.opts.script).toBeUndefined();
  });
});

describe('audit rival: the same question, the same answer', () => {
  it('a battle played in one go and each of its questions asked of somebody who has seen nothing before agree', { timeout: 300_000 }, () => {
    for (const [level, every] of [['veteran', 1], ['captain', 9], ['warlord', 25]] as const) for (const s of moments(53, every, 3)) {
      const v = viewFor(s, s.ask!.side), a = think(v, v.ask!, { level, seed: 4 }), f = structuredClone(v), b = think(f, f.ask!, { level, seed: 4 });
      expect(b).toEqual(a);
    }
  });
  // look.ts, dangers(): the key of the kept answers holds the square and the HP of the others, and not that one of them is Hidden now, which `far` and `up` ask about.
  it('the danger of a square counts an ally who has hidden since, and not the ally of the last question', () => {
    const t = table({ rows: ['M....B.................', '........A...............'], who: { A: hero(SWORD), B: hero(SWORD), M: { m: 'mon.basic.bandit' } }, profile: 'basic' } as never), s = cloneState(t.s), A = t.id('A');
    const all = (x: State): number => look(x, 0).danger(x.units[A], x.units[A].sq).all;
    all(s);
    const x = cloneState(s);
    x.units[t.id('B')].cond.push({ c: 'hidden' } as never);
    expect(all(x)).toBeCloseTo(all(structuredClone(x)), 9);
  });
  // client.ts, same(): the key of a question holds squares, HP, and AP, and neither what is asked nor conditions, NRG, Luck, and coins. After an undo the number of the question is the same again.
  it('after an undo it answers what the player does now, and not what they did before', { timeout: 120_000 }, async () => {
    const b = brain({});
    let twins = 0, stale = 0;
    try {
      // 24 moments at least, and more of them, also from other battles, as long as no such pair has turned up: which ones have a pair depends on how the player plays.
      let looked = 0;
      for (const s of [500, 501, 502, 503].flatMap((n) => moments(n, 1)).filter((x) => x.ask!.side === 0 && x.ask!.domain === 'act')) {
        if (looked++ >= 24 && twins) break;
        const u = s.ask!.u, seen: { key: string; q: Question; is: string }[] = [];
        for (const a of legal.actions(s, u)) {
          if (a.no || !/^(attack|power):/.test(a.id)) continue;
          for (const { u: t } of legal.targets(s, u, a.id).units.filter((x) => !x.no).slice(0, 4)) {
            const d = { n: s.ask!.n, act: legal.declare(s, u, a.id, [{ u: [t] }]) };
            if (legal.check(s, d) !== null) continue;
            const x = step(s, d).state;
            if (x.ask?.side !== 1) continue;
            const v = viewFor(x, 1), q: Question = { view: v, ask: v.ask!, level: 'veteran', seed: 5 }, is = json(think(v, v.ask!, { level: 'veteran', seed: 5 }).decision), key = `${v.ask!.n} ${v.units.map((y) => `${y.sq}.${y.hp}.${y.ap}`).join()}`, was = seen.find((y) => y.key === key && y.is !== is);
            seen.push({ key, q, is });
            if (!was) continue;
            twins++;
            await b.ask(was.q);
            if (json((await b.ask(q)).decision) !== is) stale++;
          }
        }
      }
    } finally { b.close(); }
    // Without such a pair this would show nothing.
    expect(twins).toBeGreaterThan(0);
    expect(stale).toBe(0);
  });
});

describe('audit rival: play that a person would notice', () => {
  const near = (hp: number): Puzzle => ({ name: 'dangerous ground', rows: ['..........xxx...........', '........A.xxx..B........', '..........xxx...........', ROW, ROW, ROW], who: { A: hero(SWORD, { hp }), B: foe(SWORD, { hp: 4, ap: 0, acted: true }) }, round: 3, coins: [2, 4], ask: 'A', want: {} });
  it('whoever has few HP left does not walk through dangerous ground, at any level', () => {
    for (const hp of [1, 2, 6]) { const x = stage(near(hp)), q = x.s.ask!; for (const level of NAMES) for (const seed of [1, 2, 3, 4]) { const a = think(viewFor(x.s, q.side), q, { level, seed }).decision.act!; for (const [sq] of 'path' in a ? a.path : []) expect(x.s.map.tags[sq] & 4, `${level}, ${hp} HP`).toBe(0); } }
  });
  it('the last round: whoever holds the Strongbox and can leave does so, at any level, with an enemy near who is hurt', () => {
    const p: Puzzle = { name: 'leaves', rows: [ROW, '..A.B...................', ROW], who: { A: hero(SWORD, { ap: 2 }), B: foe(SWORD, { hp: 6 }) }, round: 6, coins: [2, 6], loot: { 1: { name: 'Strongbox', cv: 12, held: 'A' } }, ask: 'A', want: { k: 'move', exit: true } };
    for (const level of NAMES) expect(answers(p, level, 8)).toEqual(Array(8).fill(null));
  });
  it('the last AP goes into the Strongbox at its feet when nobody is near', () => {
    const p: Puzzle = { name: 'takes', rows: [ROW, '......1A................', ...Array(8).fill(ROW), '......................B.'], who: { A: hero(SWORD, { ap: 1 }), B: foe(SWORD) }, round: 3, coins: [2, 2], loot: { 1: { name: 'Strongbox', cv: 12 } }, ask: 'A', want: { k: 'interact', o: 'Strongbox' } };
    for (const level of NAMES) expect(answers(p, level, 8)).toEqual(Array(8).fill(null));
  });
  // It hides from nobody: the rivals are down, no Monster is awake, three rounds are left, and 12 coins lie at its feet.
  it('with the field to itself, it takes the Strongbox or walks up to it, and does not hide beside it', () => {
    const p: Puzzle = { name: 'alone', rows: [ROW, '......1A................', ...Array(9).fill(ROW)].map((r, y) => (y === 10 ? '......................B.' : r)), who: { A: hero(SWORD), B: foe(SWORD, { hp: 0, ap: 0, acted: true }) }, round: 3, coins: [4, 2], loot: { 1: { name: 'Strongbox', cv: 12 } }, ask: 'A', want: { k: ['interact', 'move', 'shift'] } };
    expect(answers(p, 'warlord', 6)).toEqual(Array(6).fill(null));
  });
  it('no level names an entry of the book', () => {
    const dir = join(import.meta.dirname, '../../src/rival');
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), 'utf8').match(/['"`](pow|tal|wpn|shd|arm|mon|scn|sec|cls|anc|bg|gen|scr|psn|pot|itm|gear|hero|variant)\.[a-z][^'"`]*/g) ?? [], f).toEqual([]);
  });
  // score.ts: a chest that is still shut and near counts as much as the coins that come out of it, so the games that are played out see nothing in opening it.
  it('Warlord opens the chest that it has walked up to with its last AP, and does not walk away again', { timeout: 300_000 }, () => {
    // Several battles: in any one of them it may come to no chest.
    let there = 0; const left: string[] = [];
    for (const seed of [9301, 9302, 9303, 9304, 9305]) {
      let s = newGame(db, { seed, scenario: 'scn.greenmark-1', size: 2 }, picker(seed)).state, n = 0;
      while (!s.over && s.round < 4) {
        const q = s.ask!, v = viewFor(s, q.side), d = q.side === 1 ? think(v, q, { level: 'warlord', seed: 288338 }).decision : scripted(v, q, picker(n + 1));
        n++;
        const open = q.side === 1 && q.domain === 'act' && s.units[q.u].ap === 1 && legal.actions(s, q.u).some((b) => b.id.startsWith('interact') && !b.no);
        if (open) { if (d.act?.k === 'interact') there++; else if (d.act?.k !== 'attack') left.push(`Seed ${seed}, Round ${s.round}: ${s.units[q.u].name} does ${d.act?.k}`); }
        s = step(s, d).state;
      }
    }
    expect(there).toBeGreaterThan(0);
    expect(left).toEqual([]);
  });
});
