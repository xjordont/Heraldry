// The planner of the rival: fair, legal, the same on every run, better the higher its level, and with a reason for everything.
// HS_RIVAL_GAMES sets how many full games each level plays here (the full count is 60). The rates between the levels come from tools/duel.ts.
import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { bundle } from '../../extract/bundle.ts';
import { picker } from '../../src/ai/random.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { step } from '../../src/engine/index.ts';
import * as legal from '../../src/engine/legal.ts';
import type { State } from '../../src/engine/types.ts';
import { viewFor } from '../../src/engine/view.ts';
import { look } from '../../src/rival/look.ts';
import { chance } from '../../src/rival/score.ts';
import { scripted } from '../../src/rival/scripted.ts';
import { fits, profile, wayFor } from '../../src/rival/style.ts';
import { LEVELS, STYLE_LIST, STYLES, tasteOf, type Level, type Way } from '../../src/rival/taste.ts';
import { hushed, think } from '../../src/rival/think.ts';
import { brain, type WorkerLike } from '../../src/worker/client.ts';
import { player, rate, type Row } from '../../tools/duel.ts';
import { loadAll, newGame } from '../../tools/load.ts';
import { play } from '../../tools/play.ts';
import { PUZZLES } from '../puzzles/basic.ts';
import { stage, wrong } from '../puzzles/stage.ts';
import { ready, table, type Who } from '../kit.ts';

const { db } = await loadAll();
const FULL = Number(process.env.HS_RIVAL_GAMES ?? 0), NAMES = Object.keys(LEVELS) as Level[], GAMES: Record<Level, number> = { recruit: FULL || 6, veteran: FULL || 6, captain: FULL || 1, warlord: FULL || 1 };
/** Questions from the middle of real battles, `every` so many answers apart. */
function moments(seed: number, every: number, o: { size?: number; scenario?: string; variants?: string[] } = {}): State[] {
  let s = newGame(db, { seed, scenario: o.scenario ?? 'scn.basic-1', size: o.size ?? 2, variants: o.variants } as never, picker(seed)).state, n = 0;
  const out: State[] = [];
  while (!s.over && n++ < 1200) { if (s.phase !== 'setup' && n % every === 0) out.push(s); s = step(s, scripted(s, s.ask!, picker(n))).state; }
  return out;
}
/** A sentence as a player may read it. */
const plain = (x: string): void => { expect(x).toMatch(/^[A-Z].*\.$/); expect(x).not.toMatch(/[\u2014\u2013\u2018\u2019\u201c\u201d\u2026]|undefined|NaN|\$\{|\bnull\b/); };

describe('hiding', () => {
  it('that an AP has just paid for is not given away by a walk that brings nothing', () => {
    const t = table({ rows: ['............', '.A..........', '............', '...##.......', '...##.......', '............', '............', '..........B.', '............'], who: { A: { plain: [1, 3, 0, 0], side: 0 }, B: { plain: [2, 1, 0, 0], side: 1 } }, mode: 'pvpve' }).start('A'), u = t.s.units[t.id('A')];
    u.acting = true; u.spentAp = 1; u.used['act:ap:hide'] = 1; u.ap = 2; u.cond.push({ c: 'hidden', by: u.id } as never);
    // Behind the wall nobody sees A, and in the open B does.
    const cost = legal.moves(t.s, u.id, 'walk').cost, find = (stays: boolean): number => cost.findIndex((c, q) => c > 0 && legal.path(t.s, u.id, 'walk', q)?.staysHidden === stays), dark = find(true), bare = find(false), go = (to: number) => () => ({ k: 'move', mode: 'walk', path: legal.path(t.s, u.id, 'walk', to)!.path }) as never;
    expect(dark).toBeGreaterThanOrEqual(0); expect(bare).toBeGreaterThanOrEqual(0);
    const l = [{ why: `walk to ${bare}`, v: 9, make: go(bare) }, { why: `go for ${bare}`, v: 8, make: go(bare), point: () => ({ k: 'toward' as const }) }, { why: `walk to ${bare}, take something`, v: 7, make: go(bare), point: () => ({ k: 'take' as const }) }, { why: `walk to ${bare}, strike with 1 AP`, v: 6, make: go(bare), point: () => ({ k: 'strike' as const }) }, { why: `walk to ${dark}`, v: 5, make: go(dark) }, { why: 'end', v: 4, make: () => ({ k: 'end' }) as never }];
    expect(hushed(t.s, u, l).map((y) => y.why)).toEqual([l[2], l[4], l[5], l[3]].map((y) => y.why));
    // For whoever is still Hidden from an earlier activation nothing changes, whatever else they have paid for, nor for whoever is not Hidden.
    delete u.used['act:ap:hide']; expect(hushed(t.s, u, l)).toEqual(l); u.used['act:ap:hide'] = 1; u.cond = []; expect(hushed(t.s, u, l)).toEqual(l);
  });
});

describe('fairness', () => {
  it('decides the same when the seed of the game, its dice, and hidden tokens are different, and on every repeat', { timeout: 300_000 }, () => {
    let seen = 0, tokens = 0;
    for (const variants of [[], ['traps']]) for (const s of moments(41, 8, { variants }).slice(0, 14)) {
      const q = s.ask!, x = cloneState(s);
      x.opts = { ...x.opts, seed: 987654 }; x.rng = { setup: 1, dice: 22, rd: 333, cos: 4444 };
      // A token without `known` has been turned over: everybody sees it, and then it is no secret that could change.
      const hid = x.objs.filter((o) => o.secret && o.known && !o.known.includes(q.side)), all = hid.map((o) => o.secret);
      hid.forEach((o, i) => { o.secret = all[(i + 1) % all.length]; });
      tokens += hid.length;
      for (const level of ['veteran', 'captain', 'warlord'] as const) {
        const a = think(viewFor(s, q.side), q, { level, seed: 7 }), b = think(viewFor(x, q.side), x.ask!, { level, seed: 7 }), was = viewFor(s, q.side), text = JSON.stringify(was), c = think(was, q, { level, seed: 7 });
        expect(b).toEqual(a); expect(c).toEqual(a);
        // It works on copies.
        expect(JSON.stringify(was)).toBe(text);
        expect(legal.check(s, a.decision)).toBeNull();
        plain(a.reason);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(40);
    expect(tokens).toBeGreaterThan(5);
  });
  it('counts its work in answers and never runs far over its budget', { timeout: 300_000 }, () => {
    for (const s of moments(42, 17, { size: 4 }).slice(0, 10)) for (const level of NAMES) {
      const n = think(viewFor(s, s.ask!.side), s.ask!, { level, seed: 3 }).nodes;
      expect(n).toBeLessThanOrEqual(LEVELS[level].nodes * 3.5);
    }
  });
});

describe('legal play', () => {
  for (const level of NAMES) it(`${level}: whole games against the scripted player, every answer legal, and each with a reason`, { timeout: 3_600_000 }, () => {
    for (let i = 0; i < GAMES[level]; i++) {
      const way: Way = { first: STYLE_LIST[i % 6], ...(i % 3 ? {} : { second: STYLE_LIST[(i + 2) % 6] }) };
      const r = play(db, { seed: 7100 + i, scenario: i % 5 === 4 ? 'scn.greenmark-1' : 'scn.basic-1', size: 1 + ((i + 1) % 4), mode: i % 10 === 9 ? 'pve' : 'pvpve' }, { every: 9, bot: (s, q, pick) => {
        if (q.side !== (i & 1)) return scripted(s, q, pick);
        const t = think(viewFor(s, q.side), q, { level, seed: i, way });
        expect(legal.check(s, t.decision), `${q.title}: ${JSON.stringify(t.decision)}`).toBeNull();
        plain(t.reason);
        return t.decision;
      } });
      expect(r.bad ?? []).toEqual([]);
    }
  });
});

describe('levels and styles', () => {
  it('have more of everything the higher they are, and nothing but numbers', () => {
    for (let i = 1; i < NAMES.length; i++) { const a = LEVELS[NAMES[i - 1]], b = LEVELS[NAMES[i]]; for (const k of ['squares', 'beam', 'plans', 'samples', 'look', 'team', 'react', 'sees', 'nodes'] as const) expect(b[k], k).toBeGreaterThanOrEqual(a[k]); expect(b.noise).toBeLessThan(a.noise); }
    expect(tasteOf(null)).toEqual({ coin: 1, blood: 1, care: 1, keep: 1, hex: 1, area: 1, far: 0, lure: 0, focus: 0, wake: 1, near: 0, early: 0 });
    for (const s of STYLE_LIST) expect(tasteOf({ first: s })).not.toEqual(tasteOf(null));
  });
  it('fit the party: archers become Skirmishers more often than Shieldwall, and nearly a third have a second style', () => {
    const s = moments(43, 1, { size: 4 })[0], r = profile(s, 1);
    for (const k in r) { expect(r[k as keyof typeof r]).toBeGreaterThanOrEqual(0); expect(r[k as keyof typeof r]).toBeLessThanOrEqual(1); }
    const bows = { melee: 0.2, ranged: 1, guard: 0.1, heal: 0, control: 0.2, speed: 0.5 }, wall = { melee: 0.8, ranged: 0, guard: 1, heal: 0.6, control: 0.1, speed: 0 };
    expect(Math.max(...STYLE_LIST.map((x) => fits(bows, x)))).toBe(fits(bows, 'skirmishers'));
    expect(Math.max(...STYLE_LIST.map((x) => fits(wall, x)))).toBe(fits(wall, 'shieldwall'));
    const l = Array.from({ length: 400 }, (_, i) => wayFor(s, 1, i)), two = l.filter((w) => w.second).length;
    expect(two).toBeGreaterThan(80); expect(two).toBeLessThan(160);
    expect(new Set(l.map((w) => w.first)).size).toBeGreaterThan(3);
    expect(wayFor(s, 1, 5)).toEqual(wayFor(s, 1, 5));
    expect(wayFor(s, 1, 5, 'hexers').first).toBe('hexers');
    expect(Object.keys(STYLES)).toHaveLength(6);
  });
  it('change what is done somewhere', { timeout: 300_000 }, () => {
    const l = [44, 45].flatMap((x) => moments(x, 3, { size: 3 })).filter((s) => s.ask!.domain === 'act');
    for (const first of STYLE_LIST) expect(l.filter((s) => JSON.stringify(think(viewFor(s, s.ask!.side), s.ask!, { level: 'veteran', seed: 1, way: { first } }).decision) !== JSON.stringify(think(viewFor(s, s.ask!.side), s.ask!, { level: 'veteran', seed: 1 }).decision)).length, first).toBeGreaterThan(0);
  });
  it('the report counts pairs, and its interval holds the rate', () => {
    const row = (seed: number, flip: 0 | 1, w: number): Row => ({ a: '', b: '', set: 'tune', seed, size: 2, lvl: 1, flip, scenario: 'x', slow: [[], []], m: [[], []], first: 0, w, coins: [0, 0], rounds: 1, ms: 1, think: [0, 0], asks: [1, 1], nodes: [0, 0] }), r = rate([row(1, 0, 1), row(1, 1, 1), row(2, 0, 0), row(2, 1, 1), row(3, 0, 1)]);
    expect(r).toMatchObject({ pairs: 2, p: 0.75 });
    expect(r.lo).toBeLessThan(0.75); expect(r.hi).toBeGreaterThan(0.75);
    expect(() => player('nobody', 1)).toThrow(/called "nobody"/);
  });
});

describe('the score of a position', () => {
  it('is a chance, and what one side gains the other loses', () => {
    for (const s of moments(45, 13, { size: 3 })) { const a = chance(s, 0), b = chance(s, 1); expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThanOrEqual(1); expect(a + b).toBeCloseTo(1, 1); }
  });
  it('rises with coins and with a rival who falls, whatever the scenario', () => {
    for (const scenario of ['scn.basic-1', 'scn.greenmark-1']) for (const s of moments(46, 29, { scenario }).slice(1, 4)) {
      const x = cloneState(s), y = cloneState(s), foe = y.units.find((u) => u.kind === 'hero' && u.side === 1 && u.hp > 0 && u.at === 'in');
      x.parties[0]!.coins.push({ n: 6, why: 'test', banked: true, kind: 'cv' } as never);
      expect(chance(x, 0)).toBeGreaterThanOrEqual(chance(s, 0));
      if (foe && s.ask!.u !== foe.id) { foe.hp = 0; foe.at = 'dead'; foe.sq = -1; expect(chance(y, 0)).toBeGreaterThan(chance(s, 0) - 0.02); }
    }
  });
});

describe('puzzles', async () => {
  await ready();
  for (const p of PUZZLES) it(`Warlord ${p.name}`, () => {
    const x = stage(p), q = x.s.ask!;
    if (!p.first) expect(q.u).toBe(x.t.id(p.ask));
    for (const seed of [11, 12]) {
      let told = '';
      const a = think(viewFor(x.s, q.side), q, { level: 'warlord', seed, see: (l) => { told = l.map((y) => `${y.why} ${y.v.toFixed(0)}/${y.est.toFixed(1)}/${y.n}`).join('; '); } });
      expect(legal.check(x.s, a.decision)).toBeNull();
      expect(wrong(p, x, a.decision), `${a.reason} ${told}`).toBeNull();
      plain(a.reason);
    }
  });
  it('are about 60, and Recruit fails some of them, but not the plainest', () => {
    expect(PUZZLES.length).toBeGreaterThanOrEqual(60);
    const fails = new Map<string, number>(), N = 4;
    for (const p of PUZZLES) { const x = stage(p), q = x.s.ask!; let n = 0; for (let i = 0; i < N; i++) if (wrong(p, x, think(viewFor(x.s, q.side), q, { level: 'recruit', seed: 11 + i * 7 }).decision)) n++; if (n) fails.set(p.name, n); }
    // Short-sighted, and never random: most are solved by most seeds, and nobody misses the way out in the last round.
    expect(fails.size).toBeGreaterThanOrEqual(5);
    expect([...fails.values()].reduce((a, b) => a + b, 0)).toBeLessThan(PUZZLES.length * N * 0.3);
    expect(fails.has('leaves with the treasure in the last round')).toBe(false);
  });
  // For tools/rivalstudy.ts: every puzzle with more seeds, and the count in a file.
  const to = process.env.HS_PUZZLE_OUT, N = Number(process.env.HS_PUZZLE_SEEDS ?? 8);
  if (to) it('are counted for the study', { timeout: 3_600_000 }, () => {
    const out = { puzzles: PUZZLES.length, of: 0, right: 0, recruit: 0, wrong: [] as string[] };
    for (const p of PUZZLES) {
      const x = stage(p), q = x.s.ask!, ok = (level: Level, seed: number): boolean => wrong(p, x, think(viewFor(x.s, q.side), q, { level, seed }).decision) === null;
      let n = 0, weak = false;
      for (let i = 0; i < N; i++) { out.of++; if (ok('warlord', 101 + i * 13)) out.right++; else n++; weak ||= !ok('recruit', 101 + i * 13); }
      if (n) out.wrong.push(`${p.name} (${n} of ${N})`);
      if (weak) out.recruit++;
    }
    writeFileSync(to, JSON.stringify(out));
    expect(out.right).toBeGreaterThanOrEqual(out.of * 0.95);
  });
});

describe('what an answer rests on', async () => {
  await ready();
  const SWORD = { plain: [3, 1, 1, 1] as [number, number, number, number], ap: 3, hp: 16, rec: { hpMax: 16, items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } as Who;
  it('the kept danger of a square is worked out again when an ally hides', () => {
    const t = table({ rows: ['M....B.................', '........A...............'], who: { A: SWORD, B: SWORD, M: { m: 'mon.basic.bandit' } }, profile: 'basic' } as never), s = cloneState(t.s), A = t.id('A'), all = (x: State): number => look(x, 0).danger(x.units[A], x.units[A].sq).all, was = all(s), x = cloneState(s);
    x.units[t.id('B')].cond.push({ c: 'hidden' } as never);
    expect(all(x)).toBeCloseTo(all(structuredClone(x)), 9);
    expect(all(x)).toBeGreaterThan(was);
  });
  it('a question that differs in a condition, in NRG, in Luck, in coins, or in what is asked is another question', async () => {
    const s = moments(48, 17)[1], view = viewFor(s, s.ask!.side), q = { view, ask: view.ask!, level: 'recruit' as const, seed: 9 }, b = brain({});
    try {
      const a = b.ask(q);
      expect(b.ask({ ...q, view: structuredClone(view), ask: structuredClone(view.ask!) })).toBe(a);
      const twist: ((v: State) => void)[] = [(v) => { v.units[0].cond.push({ c: 'hidden' } as never); }, (v) => { v.units[0].nrg++; }, (v) => { v.units[0].luck++; }, (v) => { v.parties[0]!.coins.push({ n: 1, why: 'x', banked: true } as never); }, (v) => { v.ask!.title += '?'; }];
      for (const f of twist) { const v = structuredClone(view); f(v); expect(b.ask({ ...q, view: v, ask: v.ask! })).not.toBe(a); }
      await a;
    } finally { b.close(); }
  });
});

describe('reasons', () => {
  it('what is said when a Hero is chosen is what that Hero then sets out to do, as a rule', { timeout: 300_000 }, () => {
    let kept = 0, all = 0;
    for (const seed of Array.from({ length: 12 }, (_, i) => 9000 + i)) {
      let s = newGame(db, { seed, scenario: 'scn.basic-1', size: 1 + (seed % 4) }, picker(seed)).state, n = 0, said = '', did = '';
      const close = (): void => { const o = /with the (.*) in mind/.exec(said)?.[1], hit = /to strike/.test(said); if (o || hit) { all++; if (o ? did.includes(o) : /attacks|strikes|struck|blow/.test(did)) kept++; } };
      while (!s.over && n++ < 3000) {
        const q = s.ask!;
        let d;
        if (q.side === 1 && s.phase !== 'setup') { const a = think(viewFor(s, 1), q, { level: 'veteran', seed }); d = a.decision; plain(a.reason); if (q.point === 'activate') { close(); said = a.reason; did = ''; } else if (q.domain === 'act') did += ` ${a.reason}`; } else d = scripted(s, q, picker(n));
        s = step(s, d).state;
      }
      close();
    }
    expect(all).toBeGreaterThan(10);
    expect(kept / all).toBeGreaterThanOrEqual(0.8);
  });
});

describe('the worker', async () => {
  const data = bundle().data, out = await build({ bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2022', entryPoints: [join(import.meta.dirname, '../../src/worker/main.ts')] }), script = out.outputFiles[0].text;
  const make = (x: string): WorkerLike => new Worker(x, { eval: true }) as unknown as WorkerLike;
  const s = moments(47, 23)[1], view = viewFor(s, s.ask!.side), q = { view, ask: view.ask!, level: 'captain' as const, style: { first: 'hexers' as const }, seed: 9 }, mine = think(view, view.ask!, { level: 'captain', way: q.style, seed: 9 });
  it('answers as the main thread does: the decision, its reason, and the nodes', { timeout: 120_000 }, async () => {
    const b = brain({ script, data, make });
    try {
      expect(b.where).toBe('worker');
      b.ahead(q);
      const a = b.ask(q);
      // What was thought of ahead of time is not thought of twice.
      expect(b.ask(q)).toBe(a);
      expect(await a).toEqual(mine);
      expect(b.where).toBe('worker');
    } finally { b.close(); }
  });
  it('falls back to the main thread without a worker, with one that cannot start, and with one that fails on its way', { timeout: 120_000 }, async () => {
    const broken = [brain({}), brain({ script, data, make: () => { throw new Error('no workers here'); } }), brain({ script: 'throw new Error("broken")', data, make }), brain({ script, data: 'not the rules', make })];
    for (const b of broken) { try { expect(await b.ask(q)).toEqual(mine); expect(b.where).toBe('page'); } finally { b.close(); } }
  });
});
