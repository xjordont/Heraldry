// node tools/pack.ts <batch>: everything that an author or auditor of a batch needs to read, in one file under .cache/packs/.
// The entries with their exact text, hash, data, and status, the rulings about their lines, the words that were built for them, and the kit's methods.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDb } from '../src/data/load.ts';
import { batches } from './batches.ts';
import { coverage } from './coverage.ts';

const root = join(import.meta.dirname, '..'), read = (f: string): string => readFileSync(join(root, f), 'utf8'), name = process.argv[2] ?? '';
const all = coverage().entries, taken = new Set<string>(), list = batches(all as never), b = list.find((x) => x.name === name);
if (!b) { console.error('Usage: node tools/pack.ts <batch>. The batches: node tools/batches.ts'); process.exit(2); }
for (const x of list) { if (x === b) break; for (const e of all) if (!taken.has(e.id) && x.gate === e.gate && x.test(e as never)) taken.add(e.id); }
const mine = all.filter((e) => e.gate === b.gate && !taken.has(e.id) && b.test(e as never)).sort((p, q) => p.lines[0] - q.lines[0]);
const db = await loadDb(), book = read('../source/Heraldry_RC529.md').split('\n');
const hash = new Map((JSON.parse(read('data/ledger/entries.json')) as { id: string; textHash: string }[]).map((e) => [e.id, e.textHash]));
const at = (n: number): boolean => mine.some((e) => n >= e.lines[0] && n <= e.lines[1]);
const out: string[] = [`# Batch ${b.name}: ${b.what}`, `${mine.length} entries, gate ${b.gate}. The number after each id is its first line in the manuscript.`, '', '## Entries'];
const SKIP = new Set(['text', 'hash', 'lines', 'id', 'name', 'effect', 'flavour', 'x', 'codex', 'anchor']);
for (const e of mine) {
  let x: Record<string, unknown> | null = null, text = '';
  try { x = db.entry(e.id) as never; text = db.textOf(x as never); } catch { /* a section of the book */ }
  out.push('', `### ${e.id} (${e.lines[0]}) [${e.kind}] ${e.status}, hash ${hash.get(e.id)}`, (text || book.slice(e.lines[0] - 1, e.lines[1]).join('\n')).replace(/\n{2,}/g, '\n'));
  if (x) { const rest = Object.fromEntries(Object.entries(x).filter(([k]) => !SKIP.has(k))); if (Object.keys(rest).length) out.push(`data: ${JSON.stringify(rest)}`); }
}
const rows = read('docs/RULINGS.md').split('\n').filter((l) => /^\| R-\d/.test(l)).filter((l) => { const c = l.split('|')[2]; return [...c.matchAll(/\d{3,5}/g)].some((m) => at(Number(m[0]))) || mine.some((e) => l.includes(e.id)); });
out.push('', '## Settled rulings about these lines', ...(rows.length ? rows.map((l) => l.replace(/\| *[^|]*\|$/, '|')) : ['None.']));
const f = join(root, '.cache/words.json');
if (existsSync(f)) {
  const words = JSON.parse(readFileSync(f, 'utf8')) as { id: string; entries: string[]; clause: string; form: string }[], hit = words.filter((w) => w.entries.some((s) => mine.some((e) => s.includes(e.id)) || [...s.matchAll(/\((\d{3,5})\)/g)].some((m) => at(Number(m[1])))));
  if (hit.length) out.push('', '## Words that the engine authors built with these entries in mind', ...hit.map((w) => `- ${w.entries.filter((s) => mine.some((e) => s.includes(e.id)) || [...s.matchAll(/\((\d{3,5})\)/g)].some((m) => at(Number(m[1])))).join(', ')}: ${w.form}`));
}
out.push('', '## Methods of the test kit', ...read('tests/kit.ts').split('\n').filter((l) => /^ {2}(\/\*\*|[a-z]+\??[(:]|get )|^export|^ \*/.test(l)).map((l) => l.trim().replace(/\{ (?!.*;$).*$/, (m) => (m.length > 60 ? '{ ... }' : m)).slice(0, 230)));
mkdirSync(join(root, '.cache/packs'), { recursive: true });
const p = join(root, `.cache/packs/${b.name}.md`), t = out.join('\n');
writeFileSync(p, `${t}\n`);
console.log(`${p}  ${mine.length} entries, ${Math.round(t.length / 1024)} KB`);
