// Opens the built file from disk in three browsers and checks for errors, network requests, and a working worker.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ALL, launch } from './browsers.ts';

const file = pathToFileURL(join(import.meta.dirname, '../dist/heraldry.html')).href;
let bad = 0;
for (const name of ALL) {
  const b = await launch(name);
  const page = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) requests.push(r.url()); });
  const t0 = Date.now();
  await page.goto(file);
  await page.waitForSelector('h1');
  const ms = Date.now() - t0;
  const worker = await page.evaluate(() => new Promise<boolean>((ok) => {
    const src = document.getElementById('hs-worker')?.textContent;
    if (!src) return ok(false);
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = () => ok(true);
    w.onerror = () => ok(false);
    w.postMessage({ ping: 1 });
    setTimeout(() => ok(false), 5000);
  }));
  const title = await page.title();
  await b.close();
  const pass = !errors.length && !requests.length && worker;
  if (!pass) bad++;
  console.log(JSON.stringify({ browser: name, version: b.version(), pass, ms, title, worker, errors, requests }));
}
process.exit(bad ? 1 : 0);
