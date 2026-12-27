// Paired games between two players: the same battle (seed, map, Monsters, and both parties) twice, with the players changing seats, so that each pair is one
// fair comparison.
//
//   node tools/duel.ts <A> <B> [--set tune|proof|basic|all] [--pairs 50] [--from 1] [--jobs 2] [--name tag] [--minutes 20]
//   node tools/duel.ts styles [--set tune] [--level veteran] [--pairs 30] [--jobs 2]   every style against a rival of the same level without one: how often it
//                                                              wins, what it does, and how often its games give it away
//   node tools/duel.ts report [text in the file name]
//
// A player is beginner, scripted, random, or a level, with a style, a second style, and other numbers than the level's own if you like: warlord,
// captain/hexers, veteran/wolf-pack+hexers, recruit/* (a style that changes from battle to battle, and is the same for both), warlord:samples=8,plans=6, veteran/hexers:taste.hex=3 (a number of its style). A line for each game goes to
// .cache/duel/<name>.jsonl at once, and what is there already is not played again, so a run that was stopped goes on where it was.
//
// The battles come from `match`: a third of them the Basic Mode scenario with drafted Heroes, and the others Core Scenarios with parties that were built for a
// style at Levels 1 to 5. `tune` and `proof` share no scenario of the Core Mode, no seed, and so no party: numbers are tuned on the first, and believed after the second.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../src/data/load.ts';
import { distHalf } from '../src/engine/geom.ts';
import { legal, step } from '../src/engine/index.ts';
import type { Decision, Ev, Side, State } from '../src/engine/types.ts';
import { viewFor } from '../src/engine/view.ts';
import { picker } from '../src/ai/random.ts';
import { begin } from '../src/game/battle.ts';
import { makePlan, type Plan } from '../src/game/plan.ts';
import type { Level, Style, Taste } from '../src/rival/taste.ts';
import { LEVELS, STYLE_LIST } from '../src/rival/taste.ts';
import { think } from '../src/rival/think.ts';
import { loadAll } from './load.ts';
import { BOTS, type Bot } from './play.ts';

const DIR = join(import.meta.dirname, '../.cache/duel');
/* ----------------------------------------------------------------- battles */

const CLIMATES = ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'], core = (...n: number[]): string[] => n.flatMap((k) => CLIMATES.map((c) => `scn.${c}-${k}`));
export type SetName = 'tune' | 'proof' | 'basic' | 'all';
/** The Core Scenarios of each set. */
export const SETS: Record<SetName, readonly string[]> = { tune: core(1, 3, 5), proof: core(2, 4, 6), all: core(1, 2, 3, 4, 5, 6), basic: [] };
/** Battle number `n` of a set: always the same one. The seeds of two sets never meet. */
export function match(db: Db, set: SetName, n: number): Plan {
  const seed = (Object.keys(SETS).indexOf(set) + 1) * 10_000_000 + n, l = SETS[set], p = picker(Math.imul(seed, 0x9e3779b1) >>> 0 || 1);
  p(2); p(2);
  if (!l.length || n % 3 === 0) return makePlan(db, { seed, scenario: 'scn.basic-1', mode: 'pvpve', size: 2 + (Math.floor(n / (l.length ? 3 : 1)) % 3) });
  const style = (): Style => STYLE_LIST[p(6)], a = style(), b = style();
  return makePlan(db, { seed, scenario: l[(n - 1 - Math.floor(n / 3)) % l.length], mode: 'pvpve', size: 1 + p(4), level: [1, 1, 2, 3, 5][p(5)], parties: [{ style: a }, { style: b }] });
}

/* ----------------------------------------------------------------- players */

/** A player by name, who sees what one side may see. `tell` hears what each decision cost. */
export function player(name: string, seed: number, tell?: (nodes: number) => void): Bot {
  if (BOTS[name]) return BOTS[name];
  const [who, more] = name.split(':'), [level, style] = who.split('/'), [one, two] = (style ?? '').split('+'), skill: Record<string, number> = {}, taste: Record<string, number> = {};
  for (const x of (more ?? '').split(',').filter(Boolean)) { const [k, v] = x.split('='); if (k.startsWith('taste.')) taste[k.slice(6)] = Number(v); else skill[k] = Number(v); }
  if (!LEVELS[level as Level]) throw new Error(`No player is called "${name}".`);
  return (s, q) => { const t = think(viewFor(s, q.side), q, { level: level as Level, seed, way: one ? { first: one as Style, ...(two ? { second: two as Style } : {}) } : null, skill, taste: taste as Partial<Taste> }); tell?.(t.nodes); return t.decision; };
}

/* ------------------------------------------------------------------- games */

/** What a party shows in a game to whoever only watches it. */
export const MARKS = ['kept AP', 'conditions', 'distance', 'focus', 'on Heroes', 'steered', 'coins', 'treasure', 'hides', 'Reactions', 'on Monsters', 'moves', 'Powers', 'first out', 'got out', 'idle', 'Items'] as const;
/** Watches one side of a battle. */
export function watcher(side: Side): { see: (s: State, next: State, evs: Ev[]) => void; marks: () => number[] } {
  let acts = 0, kept = 0, cond = 0, far = 0, onHeroes = 0, onOthers = 0, mine = 0, theirs = 0, took = 0, hides = 0, reacts = 0, moves = 0, powers = 0, items = 0, focus = 0, rounds = 0, now = -1, first = 0, idle = 0, did = 0, end: State | null = null;
  let hit = new Map<number, number>();
  const close = (): void => { const l = [...hit.values()], n = l.reduce((a, b) => a + b, 0); if (l.length && n > 0) { focus += Math.max(...l) / n; rounds++; } hit = new Map(); };
  return {
    see(s, next, evs) {
      if (s.round !== now) { close(); now = s.round; }
      end = next;
      if (!first && next.units.some((u) => u.side === side && u.kind === 'hero' && u.at === 'escaped')) first = Math.max(1, s.round);
      for (const e of evs) {
        const x = e as Ev & Record<string, unknown>, u = s.units[Number(x.u)], by = s.units[Number(x.by ?? -1)], own = u?.side === side && u.kind === 'hero';
        if (x.t === 'act.start' && own) did = 0;
        if (own && (x.t === 'move.start' || x.t === 'interact' || x.t === 'cast' || x.t === 'action')) did++;
        if (x.t === 'act.end' && own) {
          acts++; kept += Number(x.ap ?? 0); if (!did && u.hp > 0) idle++;
          let d = 60; for (const f of next.units) if (f.side === 1 - side && f.kind === 'hero' && f.hp > 0 && f.at === 'in' && next.units[u.id].at === 'in') d = Math.min(d, distHalf(next.map.w, next.units[u.id].sq, 1, f.sq, 1) / 2);
          far += Math.min(30, d);
        } else if (x.t === 'damage' && u) {
          const n = Number(x.n ?? 0);
          if (by?.side === side && u.side !== side) { if (u.kind === 'monster') onOthers += n; else { onHeroes += n; hit.set(u.id, (hit.get(u.id) ?? 0) + n); } } else if (by?.kind === 'monster') { if (u.side === side) mine += n; else if (u.side === 1 - side) theirs += n; }
        } else if (x.t === 'cond' && by?.side === side && u && u.side !== side) cond++; else if (x.t === 'react' && own) reacts++; else if (x.t === 'move.start' && own) moves++; else if (x.t === 'interact' && own) took++; else if (x.t === 'cast' && own) powers++; else if (x.t === 'action' && own && x.k === 'hide') hides++; else if (x.t === 'action' && own && x.k === 'item') items++;
      }
    },
    marks() {
      close();
      const n = Math.max(1, acts), c: readonly number[] = end?.over?.coins ?? [0, 0], hs = end?.units.filter((u) => u.side === side && u.kind === 'hero') ?? [];
      return [kept / n, cond / n, far / n, focus / Math.max(1, rounds), onHeroes / n, (theirs - mine) / n, c[side], took / n, hides / n, reacts / n, onOthers / n, moves / n, powers / n, first || 9, hs.filter((u) => u.at === 'escaped').length / Math.max(1, hs.length), idle / n, items / n].map((v) => Math.round(v * 1000) / 1000);
    },
  };
}
export interface Row {
  a: string; b: string; set: string; seed: number; size: number; lvl: number; flip: 0 | 1; scenario: string;
  /** 1: A won, 0.5: a draw. */ w: number; coins: [number, number]; rounds: number; ms: number;
  /** For A and B: milliseconds of work on actions, how many of them, positions, and how many actions took up to 1, 2, 4, 8 milliseconds and so on. */
  think: [number, number]; asks: [number, number]; nodes: [number, number]; slow: [number[], number[]];
  /** What A and B showed. */ m: [number[], number[]];
  /** The seat that activated first in Round 1. */ first: number; bad?: string;
}
/** Milliseconds of work, which a busy computer does not stretch as it does the clock. */
const cpu = (): number => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
/** One battle. `flip`: the seat of A. */
export function duel(db: Db, set: SetName, seed: number, a: string, b: string, flip: 0 | 1, see?: (s: State, d: Decision, next: State, evs: Ev[]) => void): Row {
  const t0 = cpu(), plan = match(db, set, seed), think: [number, number] = [0, 0], asks: [number, number] = [0, 0], nodes: [number, number] = [0, 0], slow: [number[], number[]] = [[], []], eyes = [watcher(flip), watcher((1 - flip) as Side)];
  const any = STYLE_LIST[(Math.imul(seed, 0x2545f491) >>> 12) % 6], two = [a, b].map((x, j) => player(x.replace('/*', `/${any}`), (Math.imul(seed + 17, 7919) + j * 104729) >>> 0, (y) => { nodes[j] += y; })), pick = picker(seed * 2654435761 >>> 0 || 1);
  const row: Row = { a, b, set, seed, size: plan.size, lvl: plan.level, flip, scenario: plan.scenario, w: 0.5, coins: [0, 0], rounds: 0, ms: 0, think, asks, nodes, slow, m: [[], []], first: -1 };
  let s: State | null = null;
  try {
    const r0 = begin(plan);
    s = r0.state; see?.(s, null as never, s, r0.events);
    for (let i = 0; !s.over; i++) {
      const q = s.ask;
      if (!q) throw new Error('Nothing is asked, and the battle is not over');
      if (i >= 8000) throw new Error(`Not over after ${i} answers, in Round ${s.round}`);
      const j = q.side ^ flip, t = cpu(), said = two[j](s, q, pick), d = legal.check(s, said) === null ? said : legal.fallback(s, q); // As in the page (src/ui/local.ts): ground that a party cannot know of may refuse its answer.
      if (q.point === 'act' || q.point === 'activate') { const x = cpu() - t, k = Math.max(0, Math.ceil(Math.log2(Math.max(1, x)))); think[j] += x; asks[j]++; slow[j][k] = (slow[j][k] ?? 0) + 1; }
      const r = step(s, d);
      if (row.first < 0) for (const e of r.events) if (e.t === 'act.start' && row.first < 0) { const u = s.units[Number((e as { u?: number }).u)]; if (u?.kind === 'hero') row.first = u.side; }
      for (const e of eyes) e.see(s, r.state, r.events);
      see?.(s, d, r.state, r.events);
      s = r.state;
    }
    row.w = s.over.winner === flip ? 1 : s.over.winner === 1 - flip ? 0 : 0.5; row.coins = [s.over.coins[flip], s.over.coins[1 - flip]];
  } catch (e) { row.bad = [String((e as Error).message), ...String((e as Error).stack).split('\n').slice(1, 5).map((x) => x.trim().replace(/file:\/\/.*\/game\//, ''))].join(' | ').slice(0, 600); }
  row.rounds = s?.round ?? 0; row.m = [eyes[0].marks(), eyes[1].marks()]; row.ms = Math.round(cpu() - t0);
  for (const i of [0, 1]) { think[i] = Math.round(think[i]); nodes[i] = Math.round(nodes[i]); for (let k = 0; k < slow[i].length; k++) slow[i][k] ??= 0; }
  return row;
}

/* ----------------------------------------------------------------- results */

export const rows = (f: string): Row[] => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap((x) => { try { return [JSON.parse(x) as Row]; } catch { return []; } }) : []);
export interface Rate { games: number; pairs: number; p: number; lo: number; hi: number }
/** The share of A with its 95% interval, from the results of whole pairs. */
export function rate(l: readonly Pick<Row, 'seed' | 'w' | 'bad' | 'a' | 'b' | 'set'>[]): Rate {
  const by = new Map<string, number[]>();
  for (const r of l) if (!r.bad) { const k = `${r.set}.${r.seed}.${r.a}.${r.b}`; by.set(k, [...(by.get(k) ?? []), r.w]); }
  const full = [...by.values()].filter((x) => x.length === 2).map((x) => (x[0] + x[1]) / 2), n = full.length, p = full.reduce((a, b) => a + b, 0) / Math.max(1, n), v = full.reduce((a, b) => a + (b - p) ** 2, 0) / Math.max(1, n - 1), e = 1.96 * Math.sqrt((v + 0.02) / Math.max(1, n));
  return { games: l.length, pairs: n, p, lo: Math.max(0, p - e), hi: Math.min(1, p + e) };
}
export const pc = (x: number): string => (x * 100).toFixed(0);
export const say = (r: Rate): string => `${pc(r.p)}% (${pc(r.lo)} to ${pc(r.hi)}) in ${r.pairs} pairs`;
/** The time in milliseconds that this share of the actions kept to, from the counts of `slow`. */
export function within(l: readonly number[][], share: number): number { const n: number[] = []; for (const x of l) x.forEach((v, i) => { n[i] = (n[i] ?? 0) + v; }); const all = n.reduce((a, b) => a + (b ?? 0), 0); let sum = 0; for (let i = 0; i < n.length; i++) { sum += n[i] ?? 0; if (sum >= all * share) return 2 ** i; } return 0; }
/** Names the style of each pair of games by the average of the others: how often is that right? A guess is right once in six. */
export function told(l: readonly { style: string; seed: number; m: number[] }[]): { right: number; of: number; by: Record<string, number> } {
  const names = [...new Set(l.map((r) => r.style))], n = l[0]?.m.length ?? 0, mid = Array.from({ length: n }, (_, i) => l.reduce((a, r) => a + r.m[i], 0) / l.length), wide = mid.map((c, i) => Math.sqrt(l.reduce((a, r) => a + (r.m[i] - c) ** 2, 0) / l.length) || 1), by: Record<string, number> = {};
  let right = 0, of = 0;
  for (const seed of new Set(l.map((r) => r.seed))) {
    const rest = l.filter((r) => r.seed !== seed), avg = names.map((s) => { const x = rest.filter((r) => r.style === s); return mid.map((_, i) => x.reduce((a, r) => a + r.m[i], 0) / Math.max(1, x.length)); });
    // Both games of a pair are read together, as a report about a rival would be.
    for (const style of names) { const x = l.filter((r) => r.seed === seed && r.style === style); if (!x.length) continue; of++; const m = mid.map((_, i) => x.reduce((a, r) => a + r.m[i], 0) / x.length); let best = 0, top = 1e9; avg.forEach((c, j) => { const d = c.reduce((a, v, i) => a + ((v - m[i]) / wide[i]) ** 2, 0); if (d < top) { top = d; best = j; } }); if (names[best] === style) { right++; by[style] = (by[style] ?? 0) + 1; } }
  }
  return { right, of, by };
}
const styleOf = (name: string): string => name.split(':')[0].split('/')[1] ?? 'none';
/** What each style did, in one table, and whether that gives it away. */
export function manners(l: readonly Row[]): string {
  const names = [...new Set(l.map((r) => r.a))], out = [['', ...MARKS].map((x) => x.slice(0, 11).padStart(12)).join('')];
  for (const s of names) { const x = l.filter((y) => y.a === s); out.push((styleOf(s) + (s.includes(':') ? `:${s.split(':')[1]}` : '')).slice(-14).padStart(14).slice(2) + MARKS.map((_, i) => (x.reduce((a, y) => a + y.m[0][i], 0) / x.length).toFixed(2).padStart(12)).join('') + `   ${s} wins ${say(rate(x))}`); }
  const t = told(l.filter((r) => !r.bad && styleOf(r.a) !== 'none').map((r) => ({ style: r.a, seed: r.seed, m: r.m[0] })));
  out.push(`A reader of the numbers names the style in ${pc(t.right / Math.max(1, t.of))}% of ${t.of} pairs of games (a guess: 17%): ${Object.entries(t.by).map(([k, v]) => `${styleOf(k)} ${v}`).join(', ')}.`);
  return out.join('\n');
}
/** The rate, its parts, and what an action costs. */
export function lines(name: string, l: readonly Row[]): string {
  const sum = (k: 'think' | 'asks' | 'nodes', i: 0 | 1): number => l.reduce((n, x) => n + x[k][i], 0), cost = ([0, 1] as const).map((i) => `${(sum('think', i) / Math.max(1, sum('asks', i))).toFixed(0)} ms and ${(sum('nodes', i) / Math.max(1, sum('asks', i))).toFixed(0)} nodes`), bad = l.filter((x) => x.bad);
  const part = (what: string, f: (r: Row) => string | number): string => `${what} ${[...new Set(l.map(f))].sort().map((k) => `${k}: ${pc(rate(l.filter((x) => f(x) === k)).p)}%`).join(', ')}`;
  return `${name}: ${say(rate(l))}; ${part('size', (r) => r.size)}; ${part('mode', (r) => (r.scenario === 'scn.basic-1' ? 'basic' : 'core'))}; draws ${pc(l.filter((r) => r.w === 0.5).length / Math.max(1, l.length))}%; a game ${(l.reduce((n, r) => n + r.ms, 0) / 1000 / Math.max(1, l.length)).toFixed(1)} s; an action ${cost[0]} against ${cost[1]}${bad.length ? `; ${bad.length} BAD: ${bad[0].scenario} ${bad[0].seed}/${bad[0].flip} ${bad[0].bad}` : ''}`;
}

/* ------------------------------------------------------------------ to run */

const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
if (import.meta.main) {
  mkdirSync(DIR, { recursive: true });
  const [, , a, b] = process.argv, show = (f: string): void => { const l = rows(f); if (l.length) console.log(new Set(l.map((r) => r.a)).size > 1 ? manners(l) : lines(f.split('/').pop()!.slice(0, -6), l)); };
  if (a === 'report') { for (const f of readdirSync(DIR).filter((x) => x.endsWith('.jsonl') && x.includes(b ?? '')).sort()) try { show(join(DIR, f)); } catch { /* A file of an older kind. */ } } else {
    const set = arg('set', 'tune') as SetName, level = arg('level', 'veteran'), more = arg('with', ''), only = arg('only', '').split(',').filter(Boolean), games = a === 'styles' ? [...STYLE_LIST, 'none'].filter((s) => !only.length || only.includes(s)).map((s): [string, string] => [(s === 'none' ? level : `${level}/${s}`) + (more ? `:${more}` : ''), level]) : [[a, b] as [string, string]];
    const name = arg('name', `${set}-${a === 'styles' ? `styles-${level}` : `${a}-${b}`}`.replace(/[^a-z0-9=,.+-]/g, '_')), file = join(DIR, `${name}.jsonl`), part = arg('part', '');
    if (part) {
      const { db } = await loadAll(), [i, n] = part.split('/').map(Number), from = Number(arg('from', '1')), until = performance.now() + Number(arg('minutes', '600')) * 60_000, done = new Set(rows(file).map((r) => `${r.a}.${r.b}.${r.set}.${r.seed}.${r.flip}`));
      for (let k = i; k < Number(arg('pairs', '50')); k += n) for (const [x, y] of games) for (const flip of [0, 1] as const) {
        if (done.has(`${x}.${y}.${set}.${from + k}.${flip}`)) continue;
        if (performance.now() > until) process.exit(0);
        appendFileSync(file, `${JSON.stringify(duel(db, set, from + k, x, y, flip))}\n`);
      }
    } else {
      const n = Math.min(3, Number(arg('jobs', '2')));
      await Promise.all(Array.from({ length: n }, (_, i) => new Promise<void>((ok) => { spawn(process.execPath, [import.meta.filename, ...process.argv.slice(2), '--part', `${i}/${n}`], { stdio: 'inherit' }).on('exit', () => ok()); })));
      show(file);
    }
  }
}
