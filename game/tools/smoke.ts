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
  await page.waitForSelector('#hs-run', { state: 'attached' });
  await page.waitForSelector('h1');
  const ms = Date.now() - t0;
  const worker = await page.evaluate(() => new Promise<boolean>((ok) => {
    const src = document.getElementById('hs-run')?.textContent;
    if (!src) return ok(false);
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    // The rival's thread has opened the rules, and found nothing wrong with them.
    w.onmessage = (e) => ok(e.data?.t === 'ready' && !e.data.problems.length);
    w.onerror = () => ok(false);
    w.postMessage({ t: 'open', data: document.getElementById('hs-data')!.textContent });
    setTimeout(() => ok(false), 20000);
  }));
  const title = await page.title();
  await b.close();
  const pass = !errors.length && !requests.length && worker;
  if (!pass) bad++;
  console.log(JSON.stringify({ browser: name, version: b.version(), pass, ms, title, worker, errors, requests }));
}
process.exit(bad ? 1 : 0);
