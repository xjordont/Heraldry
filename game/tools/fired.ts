// Has every ability of chapters 6 to 9 fired? Joins the runs of tools/arena.ts with data/fired.json, which explains what no random battle can bring about.
//   node tools/fired.ts [--runs a1,a2,a3,a4,a5]     exits 1 if an entry has neither fired nor been explained, or if an explanation names no test
//   node tools/fired.ts --weak     lists too what only the first listener heard. Give those to tools/arena.ts --want
//   node tools/fired.ts --prove [id]             empties the rule of each explained entry, and expects its test to fail
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expected, loadArena, type Out } from './arena.ts';

const root = join(import.meta.dirname, '..');
/** `test` is a file and the beginning of a test's name, as in the ledger: tests/unit/x.test.ts#name. */
export interface Explained { id: string; reason: string; test: string }
export const explained = (): Explained[] => JSON.parse(readFileSync(join(root, 'data/fired.json'), 'utf8')) as Explained[];
const parts = (t: string): [string, string] => { const i = t.indexOf('#'); return [t.slice(0, i), t.slice(i + 1)]; };
/** The first word of a test's name is often made with a template, so its id may be written `${X}name`: the line number in brackets settles it. */
export function testNo(x: Explained): string | null {
  const [file, name] = parts(x.test), path = join(root, file);
  if (!name || !file.startsWith('tests/')) return `${x.id}: "${x.test}" is no file and name of a test`;
  if (!existsSync(path)) return `${x.id}: there is no ${file}`;
  return readFileSync(path, 'utf8').split('\n').some((l) => /\b(it|test)\(/.test(l) && l.includes(name)) ? null : `${x.id}: ${file} has no test "${name}"`;
}
export interface Verdict { games: number; bad: number; minutes: number; expected: number; fired: number; explained: number; weak: string[]; never: string[]; wrong: string[] }
/** What the runs show. `weak` fired only in runs of the first listener, which also heard what a player thought about. */
export function judge(runs: Out[], all: string[], list: Explained[]): Verdict {
  const hear = (l: Out[]): Set<string> => { const s = new Set<string>(); for (const x of l) for (const f of x.fired) { s.add(f); for (let i = f.lastIndexOf('.'); i > 0; i = f.lastIndexOf('.', i - 1)) s.add(f.slice(0, i)); } return s; };
  const any = hear(runs), sure = hear(runs.filter((x) => x.v === 2)), why = new Set(list.map((x) => x.id)), wrong = list.flatMap((x) => testNo(x) ?? []);
  if (why.size !== list.length) wrong.push('An entry is explained twice');
  for (const x of list) { if (!all.includes(x.id)) wrong.push(`${x.id} is no entry that is expected to fire`); if (!x.reason) wrong.push(`${x.id}: no reason is given`); }
  const fired = all.filter((x) => any.has(x));
  return { games: runs.length, bad: runs.filter((x) => !x.ok).length, minutes: Math.round(runs.reduce((n, x) => n + x.ms, 0) / 60_000), expected: all.length, fired: fired.length, explained: all.filter((x) => !any.has(x) && why.has(x)).length, weak: fired.filter((x) => !sure.has(x) && !why.has(x)), never: all.filter((x) => !any.has(x) && !why.has(x)), wrong };
}

/** Runs one test with the rule of an entry emptied. True if it fails, as it should. */
function proves(x: Explained): boolean {
  const [file, name] = parts(x.test), dir = join(root, '.cache/fired'), conf = join(dir, 'empty.config.ts');
  mkdirSync(dir, { recursive: true });
  writeFileSync(conf, `import base from ${JSON.stringify(join(root, 'vitest.config.ts'))};
export default { ...base, root: ${JSON.stringify(root)}, plugins: [{ name: 'empty', enforce: 'pre', transform(code, id) {
  if (!/data\\/effects\\/[^/]+\\.ts$/.test(id) || id.endsWith('.custom.ts') || !/^export default /m.test(code)) return;
  return code.replace(/^export default /m, 'const emptied: any = ') + '\\nfor (const k of ["rules", "powers", "uses"]) if (emptied[k]?.[${JSON.stringify(x.id)}]) emptied[k][${JSON.stringify(x.id)}] = k === "rules" ? {} : { ...emptied[k][${JSON.stringify(x.id)}], do: [] };\\nexport default emptied;\\n';
} }] };
`);
  const go = (more: string[]): string => { const r = spawnSync('npx', ['vitest', 'run', file, '-t', name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ...more], { cwd: root, encoding: 'utf8' }); return `${r.stdout}${r.stderr}`; };
  const plain = go([]), empty = go(['-c', conf]), ok = /Tests .*\d+ passed/.test(plain) && !/Tests .*failed/.test(plain) && /Tests .*\d+ failed/.test(empty);
  console.log(`${ok ? 'proved' : 'NOT PROVED'}  ${x.id}: ${/Tests .*/.exec(empty)?.[0].trim() ?? 'nothing ran'}`);
  return ok;
}

if (import.meta.main) {
  const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1] ?? ''; };
  if (process.argv.includes('--prove')) {
    const one = arg('prove', ''), l = explained().filter((x) => !one || one.startsWith('--') || x.id === one);
    process.exit(l.map(proves).every(Boolean) ? 0 : 1);
  }
  await loadArena();
  const files = arg('runs', 'a1,a2,a3,a4,a5').split(',').map((n) => join(root, '.cache/sim', `${n}.jsonl`)), here = files.filter(existsSync);
  const v = judge(here.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Out)), expected(), explained());
  console.log(JSON.stringify({ ...v, weak: v.weak.length, never: v.never.length, wrong: v.wrong.length }));
  if (!here.length) console.log('There are no runs. Play one: node tools/arena.ts --name a4 --from 1 --to 700 --workers 1 --minutes 20');
  for (const x of v.wrong) console.log(`WRONG ${x}`);
  for (const x of v.never) console.log(`NEVER ${x}`);
  if (process.argv.includes('--weak')) for (const x of v.weak) console.log(`weak ${x}`);
  process.exit(v.never.length || v.wrong.length ? 1 : 0);
}
