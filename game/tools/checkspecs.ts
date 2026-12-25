// npm run specs [-- <batch> ...]: every spec compiles, names only things that exist, and prints no number that its entry does not have.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadDb } from '../src/data/load.ts';
import { OPS } from '../src/engine/core.ts';
import { C, init } from '../src/engine/index.ts';
import type { CustomFile } from '../src/engine/content.ts';
import type { ScenarioFile } from '../src/scenarios/types.ts';
import type { EffectFile, Hook, Op, QKey } from '../src/engine/types.ts';

const root = join(import.meta.dirname, '..'), dir = join(root, 'data/effects');
const want = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const files = readdirSync(dir).filter((f) => f.endsWith('.ts')).sort();
const db = await loadDb(), bad: string[] = [], effects: [string, unknown][] = [], customs: [string, unknown][] = [];
for (const f of files) {
  try { const m = (await import(join(dir, f))) as { default: unknown }; (f.endsWith('.custom.ts') ? customs : effects).push([f, m.default]); } catch (e) { bad.push(`${f.replace(/(\.custom)?\.ts$/, '')}: cannot be loaded: ${(e as Error).message}`); }
}
/** Scenario files hold rules under `specs`, checked in the same way. */
const sdir = join(root, 'src/scenarios'), scenarios: [string, unknown][] = [];
for (const f of readdirSync(sdir).filter((x) => x.endsWith('.scn.ts')).sort()) {
  try { scenarios.push([f, ((await import(join(sdir, f))) as { default: unknown }).default]); } catch (e) { bad.push(`${f.replace('.scn.ts', '')}: cannot be loaded: ${(e as Error).message}`); }
}
bad.push(...init(db.raw as never, { effects, customs, scenarios }));
const books: [string, unknown][] = [...effects, ...scenarios.map(([f, x]): [string, unknown] => { const y = x as ScenarioFile; return [f, { batch: y.batch, source: y.source, rules: y.specs, numbers: y.numbers }]; })];

/* ------------------------------------------------------------ vocabulary */

import { readFileSync } from 'node:fs';
const types = readFileSync(join(root, 'src/engine/types.ts'), 'utf8');
/** The literals of a string union in types.ts, so that the list lives in one place. */
const union = (name: string): Set<string> => { const at = types.indexOf(`export type ${name} =`), end = types.indexOf(';', at); return new Set([...types.slice(at, end).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').matchAll(/'([^']+)'/g)].map((m) => m[1])); };
const QKEYS = union('QKey') as Set<QKey>, HOOKS = union('Hook') as Set<Hook>, UNTIL = union('Until'), WINDOWS = union('Window'), LIMITS = union('Limit');
const OPKEYS: Record<string, string> = {};
for (const m of types.slice(types.indexOf('export type Op =')).matchAll(/\| \(?\{ op: ((?:'\w+'(?: \| )?)+);?([^\n]*)/g)) for (const o of m[1].matchAll(/'(\w+)'/g)) OPKEYS[o[1]] = m[2];
OPKEYS.cast += ' p?: with?:';
OPKEYS.object = types.slice(types.indexOf('export interface ObjMake '), types.indexOf('\n};', types.indexOf('export type ObjectOp =')));
const keysOf = (name: string): Set<string> => { const at = types.indexOf(`export interface ${name} `); let depth = 0, i = types.indexOf('{', at); const from = i; do { if (types[i] === '{') depth++; if (types[i] === '}') depth--; i++; } while (depth); const body = types.slice(from + 1, i - 1).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''); let d = 0, flat = ''; for (const ch of body) { if ('{(['.includes(ch)) d++; if (!d) flat += ch; if ('})]'.includes(ch)) d--; } return new Set([...flat.matchAll(/(\w+)\??:/g)].map((m) => m[1])); };
const RULE = keysOf('RuleSpec'), POWER = keysOf('PowerSpec'), ACT = keysOf('ActSpec'), REACT = keysOf('ReactSpec'), MOD = keysOf('Mod'), TRIG = keysOf('Trigger'), TARGET = keysOf('TargetSpec');

/* ---------------------------------------------------------------- numbers */

const WORDS: Record<string, string[]> = { one: ['1'], a: [], an: [], two: ['2'], three: ['3'], four: ['4'], five: ['5'], six: ['6'], seven: ['7'], eight: ['8'], nine: ['9'], ten: ['10'], twelve: ['12'], once: ['1'], twice: ['2'], double: ['2'], doubled: ['2'], half: ['2'], halve: ['2'], halves: ['2'], halved: ['2'] };
const strip = (t: string): string => t.replace(/[*_]/g, '').replace(/\u2212/g, '-');
function printed(text: string): { nums: Set<string>; dice: Set<string> } {
  const t = strip(text).toLowerCase(), nums = new Set<string>(['0', '1']), dice = new Set<string>();
  for (const m of t.matchAll(/(\d*)d(\d+)/g)) { dice.add(`${m[1] || '1'}d${m[2]}`); dice.add(`d${m[2]}`); nums.add(m[2]); if (m[1]) nums.add(m[1]); }
  for (const m of t.matchAll(/\d+/g)) nums.add(String(Number(m[0])));
  for (const w of t.match(/[a-z]+/g) ?? []) for (const n of WORDS[w] ?? []) nums.add(n);
  return { nums, dice };
}
/** Strings that are names, labels, or paths, and hold no rules number. */
const SKIP = new Set(['op', 'id', 'name', 'label', 'title', 'text', 'why', 'to', 'who', 'of', 'at', 'on', 'as', 'by', 'from', 'to', 'fn', 'rule', 'key', 'c', 'type', 'meta', 'tags', 'custom', 'stack', 'until', 'limit', 'once', 'protects', 'commit', 't', 'q', 'ab', 'die', 'say']);
function numbers(x: unknown, k: string, out: Set<string>): void {
  if (typeof x === 'number') { if (!(k === 'die' || k === 'min')) out.add(String(Math.abs(x))); return; }
  if (typeof x === 'string') {
    if (SKIP.has(k) && !(k === 'to' || k === 'who' || k === 'of') ) return;
    let s = x.replace(/'[^']*'/g, ' ').replace(/\$?[A-Za-z_][A-Za-z0-9_.]*(?<!\d*d\d+)/g, (m) => (/^d\d+$/.test(m) ? m : ' '));
    for (const m of x.replace(/'[^']*'/g, ' ').matchAll(/(?<![\w$.)])(\d*)d(\d+)\b/g)) out.add(`${m[1] || '1'}d${m[2]}`);
    s = s.replace(/(?<![\w$.)])\d*d\d+\b/g, ' ');
    for (const m of s.matchAll(/(?<![\w.$])\d+/g)) out.add(String(Number(m[0])));
    return;
  }
  if (Array.isArray(x)) { if (k === 'rows') { for (const r of x as [number, number, unknown][]) numbers(r[2], '', out); return; } for (const y of x) numbers(y, k, out); return; }
  if (x && typeof x === 'object') for (const j in x) if (j !== 'meta' && j !== 'numbers') numbers((x as Record<string, unknown>)[j], j, out);
}

/* ------------------------------------------------------------------- walk */

const known = (id: string): boolean => C.names.has(id) || C.rules.has(id) || C.powers.has(id) || C.uses.has(id) || C.acts.has(id) || C.reacts.has(id) || C.progs.has(id);
const ID = /^(psn|pot|scr|itm|gear|wpn|arm|shd|trait|qual|mat|tal|gen|anc|bg|cls|pow|mon|sa|cond|act|react|inj|clock|trinket|rule|sec|wea|scn|jny|exp|town|hire|pet|comp|vet|tboss|tobj|pkg|fx|core)\.[a-z0-9]/;
const ledger = new Map((JSON.parse(readFileSync(join(root, 'data/ledger/entries.json'), 'utf8')) as { id: string; lines: [number, number] }[]).map((e) => [e.id, e.lines]));
const book = readFileSync(join(root, '../source', `${JSON.parse(readFileSync(join(root, '../source/versions.json'), 'utf8')).active_file ?? 'Heraldry_RC529.md'}`), 'utf8').split('\n');
/** The entry's own text, or the lines that the ledger gives it. */
function textFor(id: string): string | null {
  // The adapter attaches '<quality>#shield' to a shield: what counts is the Shield half of that quality (7.11), if it has one.
  if (id.endsWith('#shield')) return db.qualities.find(id.slice(0, -'#shield'.length))?.shield ?? null;
  let own = '';
  try { own = db.textOf(db.entry(id)); } catch { /* a section, or part of one */ }
  const l = ledger.get(id);
  if (!own && !l) return null;
  return l && l[1] - l[0] < 60 ? `${own}\n${book.slice(l[0] - 1, l[1]).join('\n')}` : own || book.slice(l![0] - 1, l![1]).join('\n');
}
const stands = (p: { nums: Set<string>; dice: Set<string> }, n: string): boolean => (n.includes('d') ? p.dice : p.nums).has(n);
/** The lines of the book that a file says it is about: '11195-11310, 15526'. */
const linesOf = (source: string): string => source.split(',').map((x) => x.trim().split('-').map(Number)).map(([a, b]) => book.slice(a - 1, b ?? a).join('\n')).join('\n');
/**
 * The numbers in the definitions of a scenario file, by entry: the round limit, distances, how many markers there are, and what is written out in their
 * functions as `cv`, `hp`, `av`, or `rolls`. What a function works out in another way is for its tests.
 */
function definitions(f: ScenarioFile | undefined): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>(), read = (x: unknown, k: string, got: Set<string>): void => {
    if (typeof x === 'function') { for (const m of String(x).matchAll(/\b(?:cv|hp|av)\s*:\s*(?:(\d+)|(['"])(.*?)\2)/g)) numbers(m[1] ? Number(m[1]) : m[3], 'cv', got); for (const m of String(x).matchAll(/\brolls\s*:\s*\{[^}]*?\bn\s*:\s*(\d+)/g)) got.add(m[1]); } else if (Array.isArray(x)) for (const y of x) read(y, k, got);
    else if (x && typeof x === 'object') for (const j in x) { if (!['id', 'marks', 'key', 'at', 'zones', 'judge', 'goals'].includes(j)) read((x as Record<string, unknown>)[j], j, got); } else if (typeof x === 'number') { if (x !== Infinity) got.add(String(Math.abs(x))); } else if (k === 'n' || k === 'cv') numbers(x, k, got);
  };
  for (const d of [...(f?.scenarios ?? []), ...(f?.secondaries ?? []), ...(f?.weathers ?? [])]) { const got = new Set<string>(); read(d, '', got); out.set(d.id, got); }
  return out;
}
let entries = 0;
for (const [file, x] of books) {
  const f = x as EffectFile, batch = f.batch ?? file;
  if (want.length && !want.includes(file.replace(/(\.scn)?\.ts$/, '')) && !want.includes(batch)) continue;
  const say = (id: string, what: string): void => { bad.push(`${batch}: ${id}: ${what}`); };
  if (file !== `${f.batch}.ts` && !file.endsWith('.scn.ts')) bad.push(`${file}: batch is "${f.batch}"`);
  const extra = (o: object | undefined, keys: Set<string>, id: string, what: string): void => { for (const k in o ?? {}) if (!keys.has(k) && k !== 'meta') say(id, `unknown key "${k}" in ${what}`); };
  const strings = (o: unknown, id: string): void => {
    if (typeof o === 'string') {
      for (const m of o.matchAll(/'([^']*)'/g)) if (ID.test(m[1]) && !known(m[1])) say(id, `nothing is called ${m[1]}`);
      if (ID.test(o) && !/[\s(]/.test(o) && !known(o)) say(id, `nothing is called ${o}`);
      for (const m of o.matchAll(/\bfn\('(\w+)'/g)) if (!C.customFns[m[1]]) say(id, `no custom function "${m[1]}"`);
    } else if (Array.isArray(o)) for (const y of o) strings(y, id); else if (o && typeof o === 'object') for (const k in o) if (!['label', 'title', 'text', 'name', 'why'].includes(k)) strings((o as Record<string, unknown>)[k], id);
  };
  const target = (ts: unknown[] | undefined, id: string): void => { for (const t of ts ?? []) extra(t as object, TARGET, id, 'a target'); };
  const prog = (ops: Op[] | undefined, id: string): void => {
    for (const o of ops ?? []) {
      const y = o as Record<string, any>;
      if (!OPKEYS[y.op]) { say(id, `unknown op "${y.op}"`); continue; }
      for (const k in y) if (k !== 'op' && !new RegExp(`\\b${k}\\??:`).test(OPKEYS[y.op])) say(id, `unknown key "${k}" in op ${y.op}`);
      if (y.until && !UNTIL.has(y.until) && !/^roundEnd\+\d+$/.test(y.until)) say(id, `unknown duration "${y.until}"`);
      if (y.op === 'custom' && !OPS[`x:${y.fn}`]) say(id, `no custom op "${y.fn}"`);
      for (const k of ['pass', 'fail', 'crit', 'fumble', 'then', 'else', 'do', 'collide']) if (Array.isArray(y[k])) prog(y[k], id);
      if (y.op === 'choose') for (const c of y.opts) prog(c.do, id);
      if (y.op === 'table') for (const r of y.rows) prog(r[2], id);
      if (y.rule && typeof y.rule === 'object') rule(y.rule, id);
      if (y.bear && typeof y.bear === 'object') rule(y.bear, id);
      if (y.mods) mods(y.mods, id);
      if (y.from && typeof y.from === 'object') target([y.from], id);
    }
  };
  const mods = (ms: any[] | undefined, id: string): void => { for (const m of ms ?? []) { extra(m, MOD, id, 'a mod'); if (!QKEYS.has(m.q)) say(id, `unknown question "${m.q}"`); if (m.once && !LIMITS.has(m.once)) say(id, `unknown limit "${m.once}"`); } };
  const act = (a: any, id: string): void => { extra(a, ACT, id, 'an ability'); target(a.target, id); prog(a.do, id); if (a.limit && !LIMITS.has(a.limit)) say(id, `unknown limit "${a.limit}"`); };
  const trigs = (l: any[] | undefined, id: string): void => { for (const t of l ?? []) { extra(t, TRIG, id, 'a trigger'); if (!HOOKS.has(t.at)) say(id, `unknown hook "${t.at}"`); prog(t.do, id); } };
  const react = (r: any, id: string): void => { extra(r, REACT, id, 'a Reaction'); if (!r.on && !r.with) say(id, 'a Reaction without a window'); for (const w of r.on ? [r.on].flat() : []) if (!WINDOWS.has(w)) say(id, `unknown window "${w}"`); for (const m of r.commit ? [typeof r.commit === 'object' && !Array.isArray(r.commit) ? r.commit.at : r.commit].flat() : []) if (!HOOKS.has(m) && !['baseOne', 'force', 'check'].includes(m)) say(id, `unknown commitment "${m}"`); target(r.target, id); prog(r.do, id); };
  const rule = (r: any, id: string): void => { extra(r, RULE, id, 'a rule'); mods(r.mods, id); trigs(r.on, id); for (const a of r.acts ?? []) act(a, id); for (const a of r.reacts ?? []) react(a, id); for (const a of r.aura ?? []) { mods(a.mods, id); trigs(a.on, id); } };
  for (const group of ['rules', 'powers', 'uses'] as const) for (const id in f[group] ?? {}) {
    entries++;
    const o = (f[group] as Record<string, any>)[id];
    if (group === 'rules') rule(o, id);
    if (group === 'uses') act(o, id);
    if (group === 'powers') { extra(o, POWER, id, 'a Power'); target(o.target, id); prog(o.do, id); if (Array.isArray(o.crit)) prog(o.crit, id); if (o.react) react(o.react, id); for (const e of o.emp ?? []) { prog(e.do, id); target(e.target, id); } }
    strings(o, id);
    if (/^(fx|core)\./.test(id)) continue;
    const text = textFor(id.replace(/#shield$/, ''));
    if (text === null) { say(id, 'no such entry in the rulebook (use fx.<name> for a helper)'); continue; }
    const p = printed(text), got = new Set<string>();
    numbers(o, '', got);
    const why = f.numbers?.[id];
    for (const n of got) if (!stands(p, n)) { if (!why) say(id, `${n} does not appear in the entry: "${strip(text).slice(0, 160).replace(/\n/g, ' ')}"`); }
  }
  const defs = definitions(scenarios.find(([y]) => y === file)?.[1] as ScenarioFile | undefined);
  if (file.endsWith('.scn.ts')) {
    // A helper has no entry of its own: its numbers stand somewhere in the lines that the file is about.
    const all = printed(linesOf(f.source));
    for (const id in f.rules ?? {}) if (/^fx\./.test(id) && !f.numbers?.[id]) { const got = new Set<string>(); numbers(f.rules![id], '', got); for (const n of got) if (!stands(all, n)) say(id, `${n} does not appear in lines ${f.source}`); }
    for (const [id, got] of defs) {
      entries++;
      const text = textFor(id);
      if (text === null) { say(id, 'no such entry in the rulebook'); continue; }
      if (!f.numbers?.[id]) for (const n of got) if (!stands(printed(text), n)) say(id, `${n} of the definition does not appear in the entry: "${strip(text).slice(0, 160).replace(/\n/g, ' ')}"`);
    }
  }
  for (const id in f.numbers ?? {}) if (!f.rules?.[id] && !f.powers?.[id] && !f.uses?.[id] && !defs.has(id)) say(id, 'has a number exception but no spec');
}
for (const [file, x] of customs) if (!effects.some(([f]) => f === file.replace('.custom.ts', '.ts'))) bad.push(`${file}: has no effect file beside it (${Object.keys((x as CustomFile).ops ?? {}).length} ops)`);
const shown = want.length ? bad.filter((b) => want.some((w) => b.startsWith(`${w}:`) || b.startsWith(`${w}.`))) : bad;
for (const b of shown) console.log(b);
console.log(`${books.length} batches, ${entries} specs checked, ${shown.length} problems${want.length && bad.length > shown.length ? ` (${bad.length - shown.length} more in other batches)` : ''}`);
process.exit(shown.length ? 1 : 0);
