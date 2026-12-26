// Paired games between two players: the same seed, map, Monsters, and parties, with the sides swapped, so that each pair is one fair comparison.
//
//   node tools/duel.ts <A> <B> [--pairs 50] [--from 1] [--sizes 1,2,3,4] [--scenario scn.basic-1] [--jobs 2] [--name tag] [--minutes 20]
//   node tools/duel.ts report [text in the file name]
//   node tools/duel.ts styles [--level veteran] [--pairs 20] [--jobs 2]   every style against a rival of the same level without one: how often it wins,
//                                                              what it does, and how often its games give it away
//
// A player is beginner, scripted, random, or a level, with a style, a second style, and other numbers than the level's own if you like:
// warlord, captain/hexers, veteran/wolf-pack+hexers, warlord:samples=8,plans=6. A line for each game goes to .cache/duel/<name>.jsonl at once, and what is
// there already is not played again, so a run that was stopped goes on where it was. Two jobs at the most: the computer is shared.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { viewFor } from '../src/engine/view.ts';
import type { Ev, Side, State } from '../src/engine/types.ts';
import { distHalf } from '../src/engine/geom.ts';
import { step } from '../src/engine/index.ts';
import { picker } from '../src/ai/random.ts';
import type { Level, Style } from '../src/rival/taste.ts';
import { LEVELS, STYLE_LIST } from '../src/rival/taste.ts';
import { think } from '../src/rival/think.ts';
import { loadAll, newGame } from './load.ts';
import { BOTS, play, type Bot } from './play.ts';

const DIR = join(import.meta.dirname, '../.cache/duel');
export interface Row { a: string; b: string; seed: number; size: number; flip: 0 | 1; scenario: string; /** 1: A won, 0.5: a draw. */ w: number; coins: [number, number]; rounds: number; ms: number; think: [number, number]; asks: [number, number]; nodes: [number, number]; bad?: string }

/** A player by name, who sees what one side may see. `tell` hears what each decision cost. */
export function player(name: string, seed: number, tell?: (nodes: number) => void): Bot {
  if (BOTS[name]) return BOTS[name];
  const [who, more] = name.split(':'), [level, style] = who.split('/'), [one, two] = (style ?? '').split('+'), skill = Object.fromEntries((more ?? '').split(',').filter(Boolean).map((x) => { const [k, v] = x.split('='); return [k, Number(v)]; }));
  if (!LEVELS[level as Level]) throw new Error(`No player is called "${name}".`);
  return (s, q) => { const t = think(viewFor(s, q.side), q, { level: level as Level, seed, way: one ? { first: one as Style, ...(two ? { second: two as Style } : {}) } : null, skill }); tell?.(t.nodes); return t.decision; };
}
const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
/** Milliseconds of work, which a busy computer does not stretch as it does the clock. */
const cpu = (): number => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const rows = (f: string): Row[] => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x) as Row) : []);

/** The share of A with its 95% interval, from the results of whole pairs. */
export function rate(l: Row[]): { games: number; pairs: number; p: number; lo: number; hi: number } {
  const by = new Map<string, number[]>();
  for (const r of l) if (!r.bad) { const k = `${r.scenario}.${r.seed}.${r.size}`; by.set(k, [...(by.get(k) ?? []), r.w]); }
  const full = [...by.values()].filter((x) => x.length === 2).map((x) => (x[0] + x[1]) / 2), n = full.length, p = full.reduce((a, b) => a + b, 0) / Math.max(1, n), v = full.reduce((a, b) => a + (b - p) ** 2, 0) / Math.max(1, n - 1), e = 1.96 * Math.sqrt((v + 0.02) / Math.max(1, n));
  return { games: l.length, pairs: n, p, lo: Math.max(0, p - e), hi: Math.min(1, p + e) };
}
/* ------------------------------------------------------------------ styles */

/** What a style shows in a game, for whoever only sees the game. */
const MARKS = ['kept AP', 'conditions', 'distance', 'focus', 'on Heroes', 'Monster blows', 'coins', 'treasure', 'hides', 'Reactions', 'to Monsters', 'moves', 'Powers'] as const;
interface Shown { level: string; style: string; seed: number; flip: 0 | 1; w: number; m: number[] }
/** Watches one side of a battle. */
function watcher(side: Side): { see: (s: State, next: State, evs: Ev[]) => void; marks: () => number[] } {
  let acts = 0, kept = 0, cond = 0, far = 0, onHeroes = 0, onOthers = 0, mine = 0, theirs = 0, took = 0, hides = 0, reacts = 0, moves = 0, powers = 0, focus = 0, rounds = 0, now = -1, end: State | null = null;
  let hit = new Map<number, number>();
  const close = (): void => { const l = [...hit.values()], n = l.reduce((a, b) => a + b, 0); if (l.length && n > 0) { focus += Math.max(...l) / n; rounds++; } hit = new Map(); };
  return {
    see(s, next, evs) {
      if (s.round !== now) { close(); now = s.round; }
      end = next;
      for (const e of evs) {
        const x = e as Ev & Record<string, unknown>, u = s.units[Number(x.u)], by = s.units[Number(x.by ?? -1)], own = u?.side === side && u.kind === 'hero';
        if (x.t === 'act.end' && own) { acts++; kept += Number(x.ap ?? 0); let d = 60; for (const f of next.units) if (f.side === 1 - side && f.kind === 'hero' && f.hp > 0 && f.at === 'in' && next.units[u.id].at === 'in') d = Math.min(d, distHalf(next.map.w, next.units[u.id].sq, 1, f.sq, 1) / 2); far += Math.min(30, d); } else if (x.t === 'damage' && u) {
          const n = Number(x.n ?? 0);
          if (by?.side === side && u.side !== side) { if (u.kind === 'monster') onOthers += n; else { onHeroes += n; hit.set(u.id, (hit.get(u.id) ?? 0) + n); } } else if (by?.kind === 'monster') { if (u.side === side) mine += n; else if (u.side === 1 - side) theirs += n; }
        } else if (x.t === 'cond' && by?.side === side && u && u.side !== side) cond++; else if (x.t === 'react' && own) reacts++; else if (x.t === 'move.start' && own) moves++; else if (x.t === 'interact' && own) took++; else if (x.t === 'cast' && own) powers++; else if (x.t === 'action' && own && x.k === 'hide') hides++;
      }
    },
    marks() { close(); const n = Math.max(1, acts), c: readonly number[] = end?.over?.coins ?? [0, 0]; return [kept / n, cond / n, far / n, focus / Math.max(1, rounds), onHeroes / n, (theirs - mine) / n, c[side], took / n, hides / n, reacts / n, onOthers / n, moves / n, powers / n].map((v) => Math.round(v * 1000) / 1000); },
  };
}
async function styles(file: string, level: string, i: number, n: number): Promise<void> {
  const { db } = await loadAll(), from = Number(arg('from', '4001')), pairs = Number(arg('pairs', '20')), until = performance.now() + Number(arg('minutes', '600')) * 60_000;
  const done = new Set(shown(file).map((r) => `${r.style}.${r.seed}.${r.flip}`));
  for (let k = i; k < pairs; k += n) for (const style of [...STYLE_LIST, 'none']) for (const flip of [0, 1] as const) {
    const seed = from + k;
    if (done.has(`${style}.${seed}.${flip}`)) continue;
    if (performance.now() > until) return;
    const a = player(style === 'none' ? level : `${level}/${style}`, seed * 7919), b = player(level, seed * 7919 + 1), x = watcher(flip);
    let s = newGame(db, { seed, scenario: arg('scenario', 'scn.basic-1'), size: 1 + ((k + 1) % 4) } as never, picker(seed)).state;
    const pick = picker(seed * 2654435761);
    for (let j = 0; j < 8000 && !s.over; j++) { const q = s.ask!, r = step(s, (q.side === flip ? a : b)(s, q, pick)); x.see(s, r.state, r.events); s = r.state; }
    appendFileSync(file, `${JSON.stringify({ level, style, seed, flip, w: !s.over || s.over.winner === -1 ? 0.5 : s.over.winner === flip ? 1 : 0, m: x.marks() } satisfies Shown)}\n`);
  }
}
const shown = (f: string): Shown[] => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x) as Shown) : []);
/** Names the style of each game by the average of the others: how often is that right? A guess is right once in six. */
export function told(l: Shown[]): { right: number; of: number; by: Record<string, number> } {
  const names = [...new Set(l.map((r) => r.style))], n = l[0]?.m.length ?? 0, mid = Array.from({ length: n }, (_, i) => l.reduce((a, r) => a + r.m[i], 0) / l.length), wide = mid.map((c, i) => Math.sqrt(l.reduce((a, r) => a + (r.m[i] - c) ** 2, 0) / l.length) || 1), by: Record<string, number> = {};
  let right = 0;
  for (const seed of new Set(l.map((r) => r.seed))) {
    const rest = l.filter((r) => r.seed !== seed), avg = names.map((s) => { const x = rest.filter((r) => r.style === s); return mid.map((_, i) => x.reduce((a, r) => a + r.m[i], 0) / Math.max(1, x.length)); });
    // Both games of a pair are read together, as a report about a rival would be.
    for (const style of names) { const x = l.filter((r) => r.seed === seed && r.style === style); if (!x.length) continue; const m = mid.map((_, i) => x.reduce((a, r) => a + r.m[i], 0) / x.length); let best = 0, top = 1e9; avg.forEach((c, j) => { const d = c.reduce((a, v, i) => a + ((v - m[i]) / wide[i]) ** 2, 0); if (d < top) { top = d; best = j; } }); if (names[best] === style) { right++; by[style] = (by[style] ?? 0) + 1; } }
  }
  return { right, of: new Set(l.map((r) => `${r.seed}.${r.style}`)).size, by };
}
function manners(file: string): void {
  const l = shown(file), names = [...STYLE_LIST, 'none'].filter((s) => l.some((r) => r.style === s)), pc = (x: number): string => (x * 100).toFixed(0);
  if (!l.length) return;
  console.log(['', ...MARKS].map((x) => x.slice(0, 13).padStart(14)).join(''));
  for (const s of names) { const x = l.filter((y) => y.style === s), r = rate(x.map((y) => ({ ...y, scenario: '', size: 0 })) as unknown as Row[]); console.log(s.padStart(14) + MARKS.map((_, i) => (x.reduce((a, y) => a + y.m[i], 0) / x.length).toFixed(2).padStart(14)).join('') + `   wins ${pc(r.p)}% (${pc(r.lo)} to ${pc(r.hi)}) in ${r.pairs} pairs`); }
  const t = told(l.filter((r) => r.style !== 'none'));
  console.log(`A reader of the numbers names the style in ${pc(t.right / Math.max(1, t.of))}% of ${t.of} pairs of games (a guess: 17%): ${names.filter((s) => s !== 'none').map((s) => `${s} ${t.by[s] ?? 0}`).join(', ')}.`);
}
function report(what: string): void {
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.jsonl') && !x.startsWith('styles-') && x.includes(what)).sort()) {
    const l = rows(join(DIR, f));
    if (!l.length) continue;
    const r = rate(l), pc = (x: number): string => (x * 100).toFixed(0), sum = (k: 'think' | 'asks' | 'nodes', i: 0 | 1): number => l.reduce((n, x) => n + x[k][i], 0), cost = ([0, 1] as const).map((i) => `${(sum('think', i) / Math.max(1, sum('asks', i))).toFixed(0)} ms and ${(sum('nodes', i) / Math.max(1, sum('asks', i))).toFixed(0)} nodes`);
    console.log(`${f.slice(0, -6)}: ${pc(r.p)}% (${pc(r.lo)} to ${pc(r.hi)}) in ${r.pairs} pairs; by size ${[1, 2, 3, 4].map((n) => { const z = rate(l.filter((x) => x.size === n)); return z.pairs ? `${n}: ${pc(z.p)}%` : ''; }).filter(Boolean).join(', ')}; an action costs ${cost[0]} against ${cost[1]}${l.some((x) => x.bad) ? `; ${l.filter((x) => x.bad).length} BAD: ${l.find((x) => x.bad)!.bad}` : ''}`);
  }
}
async function shard(a: string, b: string, file: string, i: number, n: number): Promise<void> {
  const { db } = await loadAll(), from = Number(arg('from', '1')), pairs = Number(arg('pairs', '50')), sizes = arg('sizes', '1,2,3,4').split(',').map(Number), scenario = arg('scenario', 'scn.basic-1'), until = performance.now() + Number(arg('minutes', '600')) * 60_000;
  const done = new Set(rows(file).map((r) => `${r.scenario}.${r.seed}.${r.flip}`));
  for (let k = i; k < pairs; k += n) for (const flip of [0, 1] as const) {
    const seed = from + k, size = sizes[k % sizes.length];
    if (done.has(`${scenario}.${seed}.${flip}`)) continue;
    if (performance.now() > until) return;
    const ms: [number, number] = [0, 0], asks: [number, number] = [0, 0], nodes: [number, number] = [0, 0], two = [a, b].map((x, j) => player(x, seed * 7919 + j, (y) => { nodes[j] += y; }));
    let end: State | null = null;
    const r = play(db, { seed, scenario, size }, { every: 1000, bot: (s, q, pick) => { const j = q.side ^ flip, t = cpu(), d = two[j](s, q, pick); if (q.point === 'act' || q.point === 'activate') { ms[j] += cpu() - t; asks[j]++; } return d; }, see: (_s, _d, x) => { if (x.over) end = x; } }), o = (end as State | null)?.over;
    const row: Row = { a, b, seed, size, flip, scenario, w: r.winner === -1 || r.winner === undefined ? 0.5 : r.winner === flip ? 1 : 0, coins: o ? [o.coins[flip], o.coins[1 - flip]] : [0, 0], rounds: r.rounds, ms: r.ms, think: [Math.round(ms[0]), Math.round(ms[1])], asks, nodes, ...(r.bad ? { bad: r.bad.join(' | ').slice(0, 600) } : {}) };
    appendFileSync(file, `${JSON.stringify(row)}\n`);
  }
}
if (import.meta.main) {
  mkdirSync(DIR, { recursive: true });
  const [, , a, b] = process.argv;
  if (a === 'report') report(b ?? '');
  else if (a === 'styles') {
    const level = arg('level', 'veteran'), file = join(DIR, `styles-${arg('name', level)}.jsonl`), part = arg('part', ''), n = Math.min(2, Number(arg('jobs', '2')));
    if (part) { const [i, m] = part.split('/').map(Number); await styles(file, level, i, m); } else {
      await Promise.all(Array.from({ length: n }, (_, i) => new Promise<void>((ok) => { spawn(process.execPath, [import.meta.filename, ...process.argv.slice(2), '--part', `${i}/${n}`], { stdio: 'inherit' }).on('exit', () => ok()); })));
      manners(file);
    }
  }
  else {
    const name = arg('name', `${a}-${b}`.replace(/[^a-z0-9=,.+-]/g, '_')), file = join(DIR, `${name}.jsonl`), part = arg('part', '');
    if (part) { const [i, n] = part.split('/').map(Number); await shard(a, b, file, i, n); } else {
      const n = Math.min(2, Number(arg('jobs', '2')));
      await Promise.all(Array.from({ length: n }, (_, i) => new Promise<void>((ok) => { spawn(process.execPath, [import.meta.filename, ...process.argv.slice(2), '--part', `${i}/${n}`], { stdio: 'inherit' }).on('exit', () => ok()); })));
      report(name);
    }
  }
}
