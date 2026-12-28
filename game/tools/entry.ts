// node tools/entry.ts <id>... | --lines <a>-<b> [--kind <kind>]: the exact text of entries, what the generated data holds, and who has them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDb } from '../src/data/load.ts';
import { coverage } from './coverage.ts';
import { readManuscript } from '../extract/lib/source.ts';

const root = join(import.meta.dirname, '..'), db = await loadDb(), args = process.argv.slice(2), all = coverage().entries;
const book = readManuscript().lines;
const opt = (k: string): string | undefined => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const lines = opt('lines')?.split('-').map(Number), kind = opt('kind'), short = args.includes('--ids');
const ids = lines || kind ? all.filter((e) => (!lines || (e.lines[0] >= lines[0] && e.lines[0] <= (lines[1] ?? lines[0]))) && (!kind || e.kind === kind)).map((e) => e.id) : args.filter((a) => !a.startsWith('-'));
for (const id of ids) {
  const e = all.find((x) => x.id === id);
  let x: Record<string, unknown> | null = null, text = '';
  try { x = db.entry(id) as never; text = db.textOf(x as never); } catch { /* a section of the book */ }
  if (e) console.log(`== ${id}  [${e.gate} ${e.kind}] lines ${e.lines.join('-')}  ${e.status}${e.batch ? ` (${e.batch})` : ''}`); else console.log(`== ${id}  (not in the ledger)`);
  if (short) continue;
  console.log(text || (e ? book.slice(e.lines[0] - 1, e.lines[1]).join('\n') : 'no such entry'));
  if (x) { const rest = Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([k]) => !['text', 'hash', 'lines', 'id', 'name', 'effect', 'flavour'].includes(k))); if (Object.keys(rest).length) console.log(`   data: ${JSON.stringify(rest)}`); }
}
