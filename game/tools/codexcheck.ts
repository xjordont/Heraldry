// The Codex in the built file against the manuscript: turns every page in a browser, and looks for each paragraph, item, heading, and table cell.
// node tools/codexcheck.ts [--file dist/heraldry.html] [--write]: with --write, the result goes to docs/evidence/G1.json as "codex".
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CodexBlock, CodexItem } from '../src/data/gen.ts';
import { loadDb } from '../src/data/load.ts';
import { launch } from './browsers.ts';

const root = join(import.meta.dirname, '..'), arg = (k: string): string | undefined => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? undefined : process.argv[i + 1]; };
const file = pathToFileURL(resolve(arg('file') ?? join(root, 'dist/heraldry.html'))).href, db = await loadDb();
/** Letters and digits only: how a word is set, and whether a coin is a letter or a picture, is not the question here. */
const bare = (t: string): string => t.replace(/\[([^\]]*)\]\(#[^)]*\)/g, '$1').replace(/\b(\d+)c\b/g, '$1').replace(/\(c\)/g, '').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
interface Bit { n: number; x: string }
const bits: Bit[] = []; let tables = 0, rows = 0, cells = 0, heads = 0;
const item = (i: CodexItem, n: number): void => { if (typeof i === 'string') bits.push({ n, x: i }); else { bits.push({ n, x: i.x }); i.b.forEach((b) => take(b, n)); } };
function take(b: CodexBlock, at?: number): void {
  const n = ('n' in b ? b.n : undefined) ?? at ?? 0;
  if (b.t === 'h') { heads++; const m = /^(?:([\dABC]+(?:\.\d+)*)\.? )?(.*?)(?: \[([^\]]*)\])?$/.exec(b.x)!; bits.push({ n, x: m[2] }); if (m[3]) bits.push({ n, x: m[3] }); if (m[1] && b.l > 2) bits.push({ n, x: m[1] }); } else if (b.t === 'p' || b.t === 'q') b.x.split('\n').forEach((x, i) => bits.push({ n: n + i, x }));
  else if (b.t === 'ul' || b.t === 'ol') b.i.forEach((i) => item(i, n));
  else if (b.t === 'table') { tables++; rows += b.r.length; for (const c of [...b.h, ...b.r.flat()]) { cells++; bits.push({ n, x: c }); } }
}
// The title page and the printed table of contents have their own screens: the title, and Contents.
const start = db.codex.findIndex((x) => x.t === 'h' && x.l === 2 && /^1\./.test(x.x)), first = db.codex[start] as { id: string };
db.codex.slice(start).forEach((b) => take(b));

const b = await launch('chromium'), page = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${file}#/codex/${first.id}`);
await page.waitForSelector('.codex-text article');
/** A long page comes part by part. */
const whole = (): boolean => !document.querySelector('.codex-text article[aria-busy]');
let text = '', pages = 0; const seen = { tables: 0, rows: 0, cells: 0, wide: 0 }, marks: string[] = [];
for (; pages < 5000;) {
  await page.waitForFunction(whole);
  const p = await page.evaluate(() => { const a = document.querySelector('.codex-text article')!, q = (s: string): number => a.querySelectorAll(s).length, box = document.querySelector('.codex-text')!;
    // The lists of a page's own sections repeat headings that stand on their own pages.
    const c = a.cloneNode(true) as HTMLElement; c.querySelectorAll('.kids, .up').forEach((x) => x.remove());
    const l: string[] = [], w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); while (w.nextNode()) l.push(w.currentNode.textContent ?? '');
    return { t: l.join(' '), tables: q('table') + q('.stat-bar, .statbar'), rows: q('tbody tr'), cells: q('td, th'), over: box.scrollWidth > box.clientWidth + 1, id: location.hash }; });
  text += `\n${bare(p.t)}`; pages++; seen.tables += p.tables; seen.rows += p.rows; seen.cells += p.cells; if (p.over) seen.wide++;
  // bare() drops all punctuation, so a mark of the manuscript that was not read is looked for here.
  for (const m of p.t.matchAll(/.{0,30}\*.{0,30}/g)) marks.push(`${p.id}: ${m[0]}`);
  const next = page.locator('.turns button', { hasText: /^Next/ });
  if (!(await next.count())) break;
  await next.click();
  await page.waitForFunction((h) => location.hash !== h, p.id);
}
// Again on a phone, for the width alone.
const phone = await b.newPage({ viewport: { width: 360, height: 640 } }), narrow: string[] = [];
await phone.goto(`${file}#/codex/${first.id}`);
await phone.waitForSelector('.codex-text article');
for (let i = 0; i < 5000; i++) {
  await phone.waitForFunction(whole);
  const p = await phone.evaluate(() => { const box = document.querySelector('.codex-text')!; return { over: box.scrollWidth > box.clientWidth + 1, id: location.hash }; });
  if (p.over) narrow.push(p.id);
  const next = phone.locator('.turns button', { hasText: /^Next/ });
  if (!(await next.count())) break;
  await next.click();
  await phone.waitForFunction((h) => location.hash !== h, p.id);
}
await b.close();
const miss = bits.filter((x) => { const t = bare(x.x); return t && !text.includes(t); });
const pass = !miss.length && !errors.length && !marks.length && !seen.wide && !narrow.length && pages > 100;
const detail = `${pages} pages turned: ${bits.length - miss.length} of ${bits.length} headings, paragraphs, items, and cells found, with ${heads} headings and ${tables} tables of ${rows} rows and ${cells} cells. ${seen.wide} pages too wide at 1440 px and ${narrow.length} at 360 px, ${marks.length} asterisks left in the text, ${errors.length} console errors`;
console.log(detail);
for (const m of miss.slice(0, 40)) console.log(`  line ${m.n}: ${m.x.slice(0, 160)}`);
for (const m of marks.slice(0, 20)) console.log(`  an asterisk: ${m}`);
for (const h of narrow) console.log(`  too wide on a phone: ${h}`);
for (const e of errors.slice(0, 5)) console.log(`  ${e}`);
if (process.argv.includes('--write')) {
  const p = join(root, 'docs/evidence/G1.json'), e = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { gate: 'G1', when: '', source: '', results: {} };
  e.when = new Date().toISOString().slice(0, 10); e.results.codex = { pass, detail };
  writeFileSync(p, `${JSON.stringify(e, null, 2)}\n`);
}
process.exit(pass ? 0 : 1);
