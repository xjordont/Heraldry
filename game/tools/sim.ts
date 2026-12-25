// Unattended games in shards that can stop and go on: `npm run sim -- --name g3 --from 1 --to 2000 --scenarios scn.basic-1 --workers 3`.
// `--bot scripted` lets the scripted player play both sides, and `--bot scripted:beginner` one side each. Without it, everything legal is played.
// Each finished game is one line of .cache/sim/<name>.jsonl. Running the same command again plays only the games that are missing.
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAll } from './load.ts';
import { play, type Result } from './play.ts';

const arg = (k: string, d = ''): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : (process.argv[i + 1] ?? ''); };
const root = join(import.meta.dirname, '..'), name = arg('name', 'default'), from = Number(arg('from', '1')), to = Number(arg('to', '100')), workers = Number(arg('workers', '3')), limit = Number(arg('minutes', '50')) * 60_000;
const file = join(root, '.cache/sim', `${name}.jsonl`);
const list = (k: string, d: string): string[] => arg(k, d).split(',').filter(Boolean);

/** What is played with a seed: every scenario, mode, and size comes up in turn. */
function gameOf(seed: number, scenarios: string[]): { seed: number; scenario: string; mode: 'pve' | 'pvpve'; size: number; variants: string[]; bot?: string } {
  const modes = list('modes', 'pvpve,pve') as ('pve' | 'pvpve')[], sizes = list('sizes', '1,2,3,4').map(Number), at = seed - 1, scenario = scenarios[at % scenarios.length], n = Math.floor(at / scenarios.length);
  const learn = scenario === 'scn.learn-1', basic = scenario === 'scn.basic-1', bot = arg('bot');
  return { seed, scenario, mode: learn || basic ? 'pvpve' : modes[n % modes.length], size: learn ? 2 : sizes[Math.floor(n / (learn || basic ? 1 : modes.length)) % sizes.length], variants: list('variants', ''), ...(bot ? { bot } : {}) };
}
export function read(path: string): Result[] { return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Result) : []; }
/** Counts and times of a file of results. */
export function summary(l: Result[]): Record<string, unknown> {
  const bad = l.filter((r) => !r.ok), ms = l.map((r) => r.ms).sort((a, b) => a - b), by: Record<string, number> = {};
  for (const r of l) by[r.scenario] = (by[r.scenario] ?? 0) + 1;
  return { games: l.length, bad: bad.length, activations: l.reduce((n, r) => n + r.acts, 0), answers: l.reduce((n, r) => n + r.steps, 0), medianMs: ms[ms.length >> 1] ?? 0, p95Ms: ms[Math.floor(ms.length * 0.95)] ?? 0, scenarios: by, firstBad: bad.slice(0, 5) };
}

if (process.argv[1] === import.meta.filename) {
  mkdirSync(join(root, '.cache/sim'), { recursive: true });
  if (process.env.HS_SHARD) {
    const [k, of] = process.env.HS_SHARD.split('/').map(Number), { db, problems } = await loadAll(), t0 = Date.now();
    if (k === 0 && problems.length) console.log(`${problems.length} content problems, first: ${problems[0]}`);
    const all = list('scenarios', 'scn.learn-1,scn.basic-1'), done = new Set(read(file).map((r) => r.seed));
    for (let seed = from + k; seed <= to; seed += of) {
      if (done.has(seed)) continue;
      if (Date.now() - t0 > limit) { console.log(`Shard ${k} stops at game ${seed}: run the same command again to go on.`); process.exit(3); }
      const r = play(db, gameOf(seed, all), { every: Number(arg('every', '1')), replay: seed % Number(arg('replay', '1')) === 0 });
      appendFileSync(file, `${JSON.stringify(r)}\n`);
      if (!r.ok) console.log(`Game ${seed} (${r.scenario}, ${r.mode}, ${r.size}): ${r.bad!.join(' | ').slice(0, 600)}`);
    }
  } else {
    const codes = await Promise.all(Array.from({ length: workers }, (_, k) => new Promise<number>((ok) => fork(import.meta.filename, process.argv.slice(2), { env: { ...process.env, HS_SHARD: `${k}/${workers}` } }).on('exit', (c) => ok(c ?? 1)))));
    const l = read(file).filter((r) => r.seed >= from && r.seed <= to), sum = summary(l);
    console.log(JSON.stringify(sum, null, 1));
    process.exit(codes.some((c) => c === 3) ? 3 : codes.some(Boolean) || sum.bad || l.length < to - from + 1 ? 1 : 0);
  }
}
