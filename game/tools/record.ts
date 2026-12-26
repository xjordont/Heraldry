// Writes results and verdicts that were measured elsewhere into a gate's evidence, and never touches the ones it is not given.
//   node tools/record.ts <gate> <file.json>            {"results"?: {name: {pass, detail}}, "verdicts"?: [{by, verdict, open: [{severity, text}]}]}
//   node tools/record.ts <gate> <name> -- <command...> runs the command; its exit code is the result, and its last lines are the detail
// A verdict replaces an older one by the same reviewer. Each entry keeps the hash of the source it was measured on, and the
// evidence as a whole belongs to the present source only when every entry does.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sourceHash } from './gates.ts';

interface Result { pass: boolean; detail: string; at?: string }
interface Verdict { by: string; verdict: 'pass' | 'fail'; open: { severity: string; text: string }[]; at?: string }
interface Evidence { gate: string; when: string; source: string; results: Record<string, Result>; verdicts?: Verdict[] }

const root = join(import.meta.dirname, '..'), [gate, what, dash, ...cmd] = process.argv.slice(2);
if (!/^([0-9]|10)$/.test(gate ?? '') || !what) { console.error('usage: node tools/record.ts <gate> <file.json> | <gate> <name> -- <command...>'); process.exit(2); }

let add: Partial<Evidence>;
if (dash === '--' && cmd.length) {
  const r = spawnSync(cmd[0]!, cmd.slice(1), { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const said = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-4).join(' | ').slice(-900);
  add = { results: { [what]: { pass: r.status === 0, detail: `${cmd.join(' ')}: ${said || (r.error?.message ?? 'no output')}` } } };
} else add = JSON.parse(readFileSync(what, 'utf8')) as Partial<Evidence>;

for (const [k, v] of Object.entries(add.results ?? {})) if (typeof v.pass !== 'boolean' || !v.detail) throw new Error(`result ${k} needs pass and detail`);
for (const v of add.verdicts ?? []) if (!v.by || !['pass', 'fail'].includes(v.verdict) || !Array.isArray(v.open)) throw new Error(`the verdict of ${v.by ?? '?'} is not whole`);

const now = sourceHash(); for (const v of [...Object.values(add.results ?? {}), ...(add.verdicts ?? [])]) v.at = now;
const file = join(root, `docs/evidence/G${gate}.json`), old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Partial<Evidence> : {};
const by = new Map((old.verdicts ?? []).map((v) => [v.by, v])); for (const v of add.verdicts ?? []) by.set(v.by, v);
const out: Evidence = { gate: `G${gate}`, when: new Date().toISOString().slice(0, 10), source: '', results: { ...(old.results ?? {}), ...(add.results ?? {}) } };
if (by.size) out.verdicts = [...by.values()];
const ats = new Set([...Object.values(out.results), ...(out.verdicts ?? [])].map((x) => x.at ?? 'an unknown source'));
out.source = ats.size === 1 && ats.has(now) ? `source ${now}` : `several sources: ${[...ats].filter((a) => a !== now).join(', ')}, and the present one`;
mkdirSync(join(root, 'docs/evidence'), { recursive: true });
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
for (const [k, v] of Object.entries(out.results)) console.log(`${v.pass ? 'pass' : 'FAIL'}  ${k}: ${v.detail.slice(0, 160)}`);
for (const v of out.verdicts ?? []) console.log(`${v.verdict === 'pass' ? 'pass' : 'FAIL'}  verdict of ${v.by}, ${v.open.length} open`);
if (Object.values(add.results ?? {}).some((v) => !v.pass)) process.exitCode = 1;
