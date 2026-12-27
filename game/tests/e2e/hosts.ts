// The built file wherever it may be opened: from disk, over HTTP, where storage throws, and inside a frame that allows nothing but scripts. In each place a battle is
// played, and where the game can be kept it is left, loaded again, exported, deleted, imported, and played to its end. Nothing may ask the network for anything.
// node tests/e2e/hosts.ts [chromium firefox webkit] [--file=path] [--size=390x844]
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Frame, Page } from 'playwright';
import { ALL, launch, type BrowserName } from '../../tools/browsers.ts';

const args = process.argv.slice(2), opt = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const file = opt('file') ?? join(import.meta.dirname, '../../dist/heraldry.html'), html = readFileSync(file), names = args.filter((a): a is BrowserName => (ALL as string[]).includes(a)), [width, height] = (opt('size') ?? '390x844').split('x').map(Number);
const FRAME = '<!DOCTYPE html><title>frame</title><body style="margin:0"><iframe sandbox="allow-scripts" src="/" style="border:0;width:100vw;height:100vh"></iframe>';
const server = createServer((q, r) => { if (q.url === '/favicon.ico') { r.statusCode = 204; return r.end(); } r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/frame' ? FRAME : html); });
await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
let good = 0, bad = 0;
const check = (ok: boolean, what: string, more: unknown = ''): void => { if (ok) good++; else { bad++; console.log(`  FAIL ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`.slice(0, 500)); } };
type Hook = { start(o: object): Promise<unknown>; auto(n: number): Promise<number>; check(): string; state(): { over: unknown; round: number } | null };
const hs = (f: Frame | Page) => ({
  start: async (o: object) => { await f.waitForFunction(() => !!(window as unknown as { __hs?: Hook }).__hs?.start); return f.evaluate((x) => (window as unknown as { __hs: Hook }).__hs.start(x).then(() => null), o); },
  auto: (n: number) => f.evaluate((x) => (window as unknown as { __hs: Hook }).__hs.auto(x), n),
  check: () => f.evaluate(() => (window as unknown as { __hs: Hook }).__hs.check()),
  over: () => f.evaluate(() => !!(window as unknown as { __hs: Hook }).__hs.state()?.over),
});
const end = async (h: ReturnType<typeof hs>): Promise<boolean> => { for (let i = 0; i < 60 && !(await h.over()); i++) await h.auto(40); return h.over(); };

async function place(name: BrowserName, where: 'disk' | 'http' | 'no storage' | 'frame'): Promise<void> {
  const b = await launch(name), say = `${name}, ${where}:`, errors: string[] = [], out: string[] = [];
  try {
    const ctx = await b.newContext({ viewport: { width, height }, acceptDownloads: true }), p = await ctx.newPage();
    p.setDefaultTimeout(30_000);
    p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url()) && !r.url().startsWith(site)) out.push(r.url()); });
    if (where === 'no storage') await p.addInitScript(() => { const no = (): never => { throw new DOMException('denied', 'SecurityError'); }; for (const k of ['localStorage', 'sessionStorage', 'indexedDB']) Object.defineProperty(window, k, { get: no }); });
    await p.goto(where === 'disk' ? pathToFileURL(file).href : where === 'frame' ? `${site}/frame` : `${site}/`);
    const f = where === 'frame' ? p.frames().find((x) => x.parentFrame())! : p, h = hs(f);
    await f.waitForSelector('h1');
    await h.start({ scenario: 'scn.basic-1', size: 2, seed: 11 });
    await h.auto(12);
    check((await h.check()) === 'The same.', `${say} the battle replays from its seed`, await h.check());
    if (where === 'disk' || where === 'http') {
      // The save waits for nothing, so give it a moment to land.
      await p.waitForTimeout(1500);
      await p.evaluate(() => { location.hash = ''; }); await p.reload(); await p.waitForSelector('h1');
      await p.goto(`${p.url().split('#')[0]}#settings`); await p.locator('.saves').waitFor(); await p.reload();
      const row = p.locator('.saves li').first();
      await row.getByRole('button', { name: 'Export' }).click();
      const code = await p.getByLabel('Code for this game').inputValue();
      check(code.length > 500, `${say} a game can be exported`);
      const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download a file' }).click()]);
      check(/^heraldry-.*\.txt$/.test(d.suggestedFilename()), `${say} as a file`, d.suggestedFilename());
      await row.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
      await p.getByText('No games are saved here yet.').waitFor();
      await p.getByRole('button', { name: 'Import a game' }).click();
      await p.getByLabel('Code to import').fill(code);
      await p.getByRole('button', { name: 'Use this code' }).click();
      await row.getByRole('button', { name: 'Continue' }).click();
      await p.waitForFunction(() => !!(window as unknown as { __hs: Hook }).__hs.state());
      check((await h.check()) === 'The same.', `${say} the imported game is the same`);
    }
    check(await end(h), `${say} the battle comes to its end`);
    check((await h.check()) === 'The same.', `${say} and replays to the end`);
    // A page without storage says so where the games are listed.
    if (where === 'no storage') { await p.evaluate(() => { location.hash = 'settings'; }); check(await p.getByText('does not let the game keep anything').first().isVisible().catch(() => false) || await p.getByText('does not let the game keep anything').first().waitFor({ timeout: 5000 }).then(() => true, () => false), `${say} the player is told that nothing is kept`); }
  } catch (e) { check(false, say, (e as Error).message); }
  check(!errors.length, `${say} no errors`, errors); check(!out.length, `${say} nothing asks the network`, out);
  await b.close();
}
await Promise.all((names.length ? names : ALL).map(async (n) => { for (const w of ['disk', 'http', 'no storage', 'frame'] as const) await place(n, w); }));
server.close();
console.log(`${good} checks passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
