// npm run extract: parses the manuscript and writes data/generated/ and data/ledger/entries.json.
//   --only a,b        run these modules and what they need; write only their own files, not the shared ones
//   --orphans [sec]   print the paragraphs that no entry covers, for all sections or one ('9.7')
//   --check           write nothing; exit with 1 if anything would change
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { LedgerInput, Oddity, RuleGen } from '../src/data/gen.ts';
import codex from './codex.ts';
import { countMarks, findOrphans, mergeLedger } from './ledger.ts';
import { GAME, ledger, loadCtx, writeJson } from './lib/index.ts';
import type { Ctx, ExtractModule, ModuleResult } from './lib/index.ts';
import rules from './rules.ts';

/** Files that run.ts writes from the results of every module. */
const SHARED = ['rules.json', 'orphans.json', 'oddities.json'];
const MODULES = join(GAME, 'extract/modules');

/** The built-in modules, then extract/modules/*.ts by filename. */
export async function findModules(only?: string[]): Promise<ExtractModule[]> {
  const names = readdirSync(MODULES).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3)).sort();
  const out: ExtractModule[] = [];
  const load = async (name: string): Promise<void> => {
    if (out.some((m) => m.name === name)) return;
    let m = [codex, rules].find((x) => x.name === name);
    if (!m) {
      if (!names.includes(name)) throw new Error(`there is no module extract/modules/${name}.ts`);
      m = ((await import(pathToFileURL(join(MODULES, `${name}.ts`)).href)) as { default?: ExtractModule }).default;
      if (!m || m.name !== name) throw new Error(`extract/modules/${name}.ts must default-export a module named '${name}'`);
    }
    out.push(m);
    for (const need of m.needs ?? []) await load(need);
  };
  for (const name of only ?? [codex.name, rules.name, ...names]) await load(name);
  return out;
}

/** Runs modules, each after what it needs. */
export function runModules(ctx: Ctx, modules: ExtractModule[]): Map<string, ModuleResult> {
  const done = new Map<string, ModuleResult>();
  const files = new Map<string, string>(SHARED.map((f) => [f, 'run.ts']));
  const visit = (m: ExtractModule, path: string[]): void => {
    if (done.has(m.name)) return;
    if (path.includes(m.name)) throw new Error(`modules need each other: ${[...path, m.name].join(' > ')}`);
    for (const need of m.needs ?? []) {
      const n = modules.find((x) => x.name === need);
      if (!n) throw new Error(`module ${m.name} needs ${need}, which is not here`);
      visit(n, [...path, m.name]);
    }
    const r = m.run({ ...ctx, use: <T>(name: string): T => {
      if (!m.needs?.includes(name)) throw new Error(`module ${m.name} uses ${name} but does not list it in needs`);
      return done.get(name)!.data as T;
    } });
    for (const f of Object.keys(r.files)) {
      if (files.has(f)) throw new Error(`${m.name} and ${files.get(f)!} both write ${f}`);
      files.set(f, m.name);
    }
    done.set(m.name, r);
  };
  for (const m of modules) visit(m, []);
  return done;
}

export interface Built { files: Map<string, unknown>; shared: Map<string, unknown>; summary: string[] }
/** Everything a run writes, by path relative to game/. */
export function build(ctx: Ctx, done: Map<string, ModuleResult>): Built {
  const results = [...done.values()];
  const files = new Map<string, unknown>();
  for (const r of results) for (const [f, v] of Object.entries(r.files)) files.set(`data/generated/${f}`, v);
  const byLine = (a: { lines: [number, number] }, b: { lines: [number, number] }): number => a.lines[0] - b.lines[0] || b.lines[1] - a.lines[1];
  const prose: RuleGen[] = results.flatMap((r) => r.rules ?? []).sort(byLine);
  const inputs: LedgerInput[] = [...results.flatMap((r) => r.ledger), ...prose.flatMap((e) => ledger(e.kind, [e]))];
  const entries = mergeLedger(ctx, inputs);
  const orphans = findOrphans(ctx, entries);
  const oddities: Oddity[] = results.flatMap((r) => r.oddities ?? []).sort((a, b) => a.line - b.line || (a.what < b.what ? -1 : 1));
  const shared = new Map<string, unknown>([
    ['data/generated/rules.json', prose], ['data/generated/orphans.json', orphans], ['data/generated/oddities.json', oddities], ['data/ledger/entries.json', entries],
  ]);
  const list = (x: object): string => Object.entries(x).map(([k, v]) => `${v} ${k}`).join(', ');
  const kinds: Record<string, number> = {};
  for (const e of entries) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
  const summary = [
    ...[...done].map(([name, r]) => `  ${name.padEnd(12)} ${r.counts ? list(r.counts) : ''}`),
    `  ledger       ${entries.length} entries: ${list(kinds)}`,
    `  orphans      ${list(countMarks(orphans))}`,
    `  oddities     ${oddities.length}`,
  ];
  return { files, shared, summary };
}

async function main(argv: string[]): Promise<void> {
  const value = (flag: string): string | undefined => { const i = argv.indexOf(flag); const v = i < 0 ? undefined : argv[i + 1]; return v?.startsWith('--') ? undefined : v; };
  const unknown = argv.filter((a) => a.startsWith('--') && !['--only', '--orphans', '--check'].includes(a));
  if (unknown.length) throw new Error(`unknown option ${unknown[0]}`);
  const only = argv.includes('--only') ? value('--only')?.split(',') ?? [] : undefined;
  if (only && !only.length) throw new Error('--only needs a module name');
  const ctx = loadCtx();
  const out = build(ctx, runModules(ctx, await findModules(only)));
  const check = argv.includes('--check');
  const changed: string[] = [];
  for (const [path, v] of [...out.files, ...(only ? [] : out.shared)]) if (writeJson(join(GAME, path), v, check)) changed.push(path);
  console.log(`RC${ctx.ms.rc} ${ctx.ms.sha256.slice(0, 12)}${only ? ` (only ${only.join(', ')}; shared files are not written)` : ''}`);
  console.log(out.summary.join('\n'));
  if (argv.includes('--orphans')) {
    const sec = value('--orphans');
    const rows = (out.shared.get('data/generated/orphans.json') as { lines: [number, number]; sec: string; mark: string; text: string }[])
      .filter((o) => !sec || o.sec === sec || o.sec.startsWith(`${sec}.`));
    for (const o of rows) console.log(`${o.lines.join('-').padEnd(12)} ${o.sec.padEnd(8)} ${o.mark.padEnd(8)} ${o.text.slice(0, 110)}`);
  }
  console.log(changed.length ? `${check ? 'would change' : 'wrote'}: ${changed.join(', ')}` : 'no change');
  if (check && changed.length) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e: unknown) => {
    console.error(e instanceof Error && e.name === 'ExtractError' ? e.message : e);
    process.exitCode = 1;
  });
}
