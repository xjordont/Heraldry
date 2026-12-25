// npm run coverage [-- --gate <n>] [-- --list <status>] [-- --batch <name>]: how much of the rulebook is implemented, tested, and audited.
// Fails when an entry is unknown or claimed twice, when someone audited their own work, when a text changed after its audit,
// and, with --gate, when anything up to that gate is not audited.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Status = 'parsed' | 'implemented' | 'tested' | 'audited';
export interface Entry { id: string; kind: string; name: string; lines: [number, number]; textHash: string; gate: string }
export interface StatusRow { id: string; status: Status; tests?: string[]; implementedBy?: string; auditedBy?: string; auditedHash?: string; ruling?: string }
const root = join(import.meta.dirname, '..');
const RANK: Record<Status, number> = { parsed: 0, implemented: 1, tested: 2, audited: 3 };

export interface Coverage { entries: (Entry & { status: Status; batch?: string })[]; problems: string[] }
export function coverage(): Coverage {
  const all = JSON.parse(readFileSync(join(root, 'data/ledger/entries.json'), 'utf8')) as Entry[], by = new Map(all.map((e) => [e.id, e]));
  const got = new Map<string, StatusRow & { batch: string }>(), problems: string[] = [], dir = join(root, 'data/ledger/status');
  if (by.size !== all.length) problems.push('the ledger has two entries with one id');
  for (const f of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.json')).sort() : []) {
    const batch = f.slice(0, -5);
    let rows: StatusRow[] = [];
    try { rows = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch (e) { problems.push(`${f}: ${(e as Error).message}`); continue; }
    const testFile = [`tests/unit/${batch}.test.ts`, `tests/golden/${batch}.test.ts`, `tests/scenario/${batch}.test.ts`, `tests/campaign/${batch}.test.ts`].map((x) => join(root, x)).filter(existsSync).map((x) => readFileSync(x, 'utf8')).join('\n');
    for (const r of rows) {
      const e = by.get(r.id);
      if (!e) { problems.push(`${batch}: no entry "${r.id}"`); continue; }
      if (!(r.status in RANK)) { problems.push(`${batch}: ${r.id}: unknown status "${r.status}"`); continue; }
      const had = got.get(r.id);
      if (had) { problems.push(`${r.id} is claimed by ${had.batch} and ${batch}`); continue; }
      if (RANK[r.status] >= 1 && !r.implementedBy) problems.push(`${batch}: ${r.id}: nobody implemented it`);
      if (RANK[r.status] >= 2) {
        if (!r.tests?.length) problems.push(`${batch}: ${r.id}: no tests are named`);
        for (const t of r.tests ?? []) { const [file] = t.split('#'); if (file.includes('/') ? !existsSync(join(root, file)) : !testFile.includes(t)) problems.push(`${batch}: ${r.id}: no test "${t}"`); }
      }
      if (r.status === 'audited') {
        if (!r.auditedBy) problems.push(`${batch}: ${r.id}: nobody audited it`);
        if (r.auditedBy && r.auditedBy === r.implementedBy) problems.push(`${batch}: ${r.id}: ${r.auditedBy} audited their own work`);
        if (r.auditedHash !== e.textHash) problems.push(`${batch}: ${r.id}: its text changed after the audit`);
      }
      got.set(r.id, { ...r, batch });
    }
  }
  return { entries: all.map((e) => { const r = got.get(e.id); return { ...e, status: r?.status ?? 'parsed', ...(r ? { batch: r.batch } : {}) }; }), problems };
}
export const gateNo = (g: string): number => Number(g.replace(/\D/g, ''));
/** What keeps a gate shut: entries due by then that are not audited. */
export const missing = (c: Coverage, gate: number): Coverage['entries'] => c.entries.filter((e) => gateNo(e.gate) <= gate && e.status !== 'audited');

if (import.meta.main) {
  const arg = (k: string): string | undefined => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? undefined : process.argv[i + 1] ?? ''; };
  const c = coverage(), gate = arg('gate'), list = arg('list'), batch = arg('batch');
  const shown = c.entries.filter((e) => (!gate || gateNo(e.gate) <= Number(gate)) && (!batch || e.batch === batch));
  if (list !== undefined) { for (const e of shown) if (!list || e.status === list) console.log(`${e.status}\t${e.gate}\t${e.kind}\t${e.id}\t${e.lines[0]}\t${e.name}`); } else {
    const rows = new Map<string, number[]>();
    const add = (k: string, s: Status): void => { const r = rows.get(k) ?? [0, 0, 0, 0]; r[RANK[s]]++; rows.set(k, r); };
    for (const e of shown) add(`${e.gate.padEnd(4)}${e.kind}`, e.status);
    for (const e of shown) add(`${e.gate.padEnd(4)}= all`, e.status);
    console.log(`${'gate and kind'.padEnd(28)}${['parsed', 'implem.', 'tested', 'audited', 'total'].map((x) => x.padStart(9)).join('')}`);
    for (const k of [...rows.keys()].sort()) { const r = rows.get(k)!; console.log(`${k.padEnd(28)}${[...r, r.reduce((a, b) => a + b, 0)].map((n) => String(n || '.').padStart(9)).join('')}`); }
    const n = shown.length, done = shown.filter((e) => e.status === 'audited').length;
    console.log(`${done} of ${n} audited (${((done / n) * 100).toFixed(1)}%)`);
  }
  for (const p of c.problems) console.log(`PROBLEM ${p}`);
  const open = gate ? missing(c, Number(gate)) : [];
  if (gate && open.length) console.log(`${open.length} entries due by gate ${gate} are not audited`);
  process.exit(c.problems.length || open.length ? 1 : 0);
}
