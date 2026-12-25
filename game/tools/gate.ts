// `npm run gate -- <n>`: runs a gate's fast checks and verifies its committed evidence. Exit 0 means that the gate passes.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GATES } from './gates.ts';

const root = join(import.meta.dirname, '..');
export interface Evidence {
  gate: string;
  when: string;
  /** Git tree or commit that was tested. */
  source: string;
  /** Results by name. Each has to say pass: true. */
  results: Record<string, { pass: boolean; detail: string; [k: string]: unknown }>;
  /** Reviewers' verdicts. No open blocker or major finding may remain. */
  verdicts?: { by: string; verdict: 'pass' | 'fail'; open: { severity: 'blocker' | 'major' | 'minor'; text: string }[] }[];
}
export type Check = { name: string } & ({ cmd: string[]; timeout?: number } | { fn: () => string | null | Promise<string | null> } | { evidence: string });

export function readEvidence(n: number): Evidence | null {
  const p = join(root, `docs/evidence/G${n}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as Evidence) : null;
}

export async function runGate(n: number, quiet = false): Promise<boolean> {
  const checks = GATES[n];
  if (!checks) throw new Error(`No gate G${n}`);
  const ev = readEvidence(n);
  let ok = true;
  const say = (pass: boolean, name: string, detail: string): void => {
    if (!pass) ok = false;
    if (!quiet || !pass) console.log(`${pass ? 'pass' : 'FAIL'}  G${n}  ${name}${detail ? `: ${detail}` : ''}`);
  };
  for (const c of checks) {
    if ('cmd' in c) {
      const t = Date.now();
      const r = spawnSync(c.cmd[0], c.cmd.slice(1), { cwd: root, encoding: 'utf8', timeout: c.timeout ?? 900_000, maxBuffer: 1 << 28 });
      const pass = r.status === 0;
      const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(pass ? -1 : -30).join('\n');
      say(pass, c.name, `${((Date.now() - t) / 1000).toFixed(1)} s. ${pass ? tail.slice(0, 160) : `exit ${r.status}\n${tail}`}`);
    } else if ('fn' in c) {
      let err: string | null;
      try { err = await c.fn(); } catch (e) { err = String(e); }
      say(err === null, c.name, err ?? '');
    } else {
      const r = ev?.results[c.evidence];
      say(!!r?.pass, c.name, r ? r.detail : `no evidence named "${c.evidence}" in docs/evidence/G${n}.json`);
    }
  }
  for (const v of ev?.verdicts ?? []) {
    const bad = v.open.filter((o) => o.severity !== 'minor');
    say(v.verdict === 'pass' && !bad.length, `verdict of ${v.by}`, bad.length ? bad.map((b) => `${b.severity}: ${b.text}`).join('; ') : v.verdict);
  }
  console.log(`${ok ? 'PASSED' : 'NOT PASSED'}  G${n}`);
  return ok;
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const n = Number(process.argv[2]);
  if (!Number.isInteger(n)) { console.error('Usage: npm run gate -- <0 to 10>'); process.exit(2); }
  process.exit((await runGate(n)) ? 0 : 1);
}
