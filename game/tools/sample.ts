// A new sample of games for gate 10: seeds that nobody has played, every scenario, for as long as is asked. `node tools/sample.ts [--minutes 10]`.
// tools/sim.ts skips what it has played before, so the seeds begin at a place that the clock gives. They are printed, and play the same games again.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { read, summary } from './sim.ts';

const i = process.argv.indexOf('--minutes'), minutes = i < 0 ? 10 : Number(process.argv[i + 1]), root = join(import.meta.dirname, '..');
const scenarios = JSON.parse(readFileSync(join(root, 'data/generated/scenarios.json'), 'utf8')) as { id: string }[];
const ids = [...new Set(['scn.learn-1', 'scn.basic-1', ...scenarios.map((s) => s.id)])], from = 1_000_000 + Math.floor(Date.now() / 1000) % 1_000_000 * 1000, name = `sample-${from}`;
const r = spawnSync(process.execPath, [join(root, 'tools/sim.ts'), '--name', name, '--from', String(from), '--to', String(from + 999_999), '--scenarios', ids.join(), '--every', '8', '--replay', '4', '--minutes', String(minutes)], { encoding: 'utf8', maxBuffer: 1 << 26 });
const l = read(join(root, '.cache/sim', `${name}.jsonl`)), s = summary(l), seen = new Set(l.map((x) => x.scenario)), left = ids.filter((x) => !seen.has(x));
// 3: every worker played until its time was up, which is how a sample ends.
const why = r.status !== 3 ? `the workers ended with ${r.status}: ${`${r.stdout}${r.stderr}`.slice(0, 600)}` : s.bad ? `${s.bad} bad: ${JSON.stringify(s.firstBad).slice(0, 900)}` : left.length ? `not played: ${left.join(', ')}` : null;
console.log(JSON.stringify({ ok: !why, ...(why ? { why } : {}), minutes, seedsFrom: from, games: s.games, bad: s.bad, activations: s.activations, answers: s.answers, scenarios: seen.size }));
process.exit(why ? 1 : 0);
