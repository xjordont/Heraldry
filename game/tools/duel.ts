// Paired games between two players: the same seed, map, Monsters, and parties, with the sides swapped, so that each pair is one fair comparison.
//
//   node tools/duel.ts <A> <B> [--pairs 50] [--from 1] [--sizes 1,2,3,4] [--scenario scn.basic-1] [--jobs 2] [--name tag] [--minutes 20]
//   node tools/duel.ts report [text in the file name]
//
// A player is beginner, scripted, random, or a level, with a style, a second style, and other numbers than the level's own if you like:
// warlord, captain/hexers, veteran/wolf-pack+hexers, warlord:samples=8,plans=6. A line for each game goes to .cache/duel/<name>.jsonl at once, and what is
// there already is not played again, so a run that was stopped goes on where it was. Two jobs at the most: the computer is shared.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { viewFor } from '../src/engine/view.ts';
import type { State } from '../src/engine/types.ts';
import type { Level, Style } from '../src/rival/taste.ts';
import { LEVELS } from '../src/rival/taste.ts';
import { think } from '../src/rival/think.ts';
import { loadAll } from './load.ts';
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
function report(what: string): void {
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.jsonl') && x.includes(what)).sort()) {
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
  else {
    const name = arg('name', `${a}-${b}`.replace(/[^a-z0-9=,.+-]/g, '_')), file = join(DIR, `${name}.jsonl`), part = arg('part', '');
    if (part) { const [i, n] = part.split('/').map(Number); await shard(a, b, file, i, n); } else {
      const n = Math.min(2, Number(arg('jobs', '2')));
      await Promise.all(Array.from({ length: n }, (_, i) => new Promise<void>((ok) => { spawn(process.execPath, [import.meta.filename, ...process.argv.slice(2), '--part', `${i}/${n}`], { stdio: 'inherit' }).on('exit', () => ok()); })));
      report(name);
    }
  }
}
