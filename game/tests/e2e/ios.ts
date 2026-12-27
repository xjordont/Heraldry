// The built file on iPhones and iPads: WebKit, touch, the room that Safari's own bars leave, and the notch and the home bar, whose sizes are written into a copy of the page
// because no emulator reports them. Every screen, a battle as it is dealt and played, its menu, and a turn of the device in the middle of it.
// node tests/e2e/ios.ts [--file=path] [--shots=folder] [--only=part of a name]
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { devices, type Page } from 'playwright';
import { launch } from '../../tools/browsers.ts';

const args = process.argv.slice(2), opt = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const html = readFileSync(opt('file') ?? join(import.meta.dirname, '../../dist/heraldry.html'), 'utf8'), shots = opt('shots'), only = opt('only'); if (shots) mkdirSync(shots, { recursive: true });
type Edges = [top: number, right: number, bottom: number, left: number];
/** Safe areas: Safari in portrait keeps the page clear of the notch itself. A game on the home screen has the whole screen. */
const LIST: [string, Edges, [number, number]?][] = [
  ['iPhone SE', [0, 0, 0, 0]], ['iPhone SE (3rd gen)', [0, 0, 0, 0]], ['iPhone SE (3rd gen) landscape', [0, 0, 0, 0]], ['iPhone 17', [0, 0, 0, 0]], ['iPhone 17 landscape', [0, 59, 21, 59]], ['iPhone 17 Pro Max landscape', [0, 62, 21, 62]], ['iPhone 17', [59, 0, 34, 0], [402, 874]],
  ['iPad Mini', [0, 0, 20, 0]], ['iPad Mini landscape', [0, 0, 20, 0]], ['iPad (gen 11)', [0, 0, 20, 0]], ['iPad (gen 11) landscape', [0, 0, 20, 0]], ['iPad Pro 11 landscape', [0, 0, 20, 0]], ['iPad Pro 11', [0, 0, 20, 0], [507, 1110]],
];
const EDGE = ['top', 'right', 'bottom', 'left'], page = (e: Edges): string => html.replace(/env\(safe-area-inset-(top|right|bottom|left)[^)]*\)/g, (_, k: string) => `${e[EDGE.indexOf(k)]}px`);
const server = createServer((q, r) => { if (q.url === '/favicon.ico') { r.statusCode = 204; return r.end(); } r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(page((q.url ?? '/').slice(1).split('-').map(Number) as Edges)); });
await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
let good = 0, bad = 0;
const check = (ok: boolean, what: string, more: unknown = ''): void => { if (ok) good++; else { bad++; console.log(`  FAIL ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`.slice(0, 700)); } };
type Hook = { start(o: object): Promise<unknown>; auto(n: number): Promise<number>; now(): { ask: string | null } | null };
declare const __hs: Hook;

/** What a player on this device could not see, reach, or read. */
const faults = (p: Page, e: Edges): Promise<string[]> => p.evaluate(([top, right, , left]) => {
  const W = innerWidth, H = innerHeight, bad = new Set<string>(), seen = (x: Element): boolean => { const c = getComputedStyle(x), r = x.getBoundingClientRect(); return c.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const name = (x: Element): string => `${x.className || x.tagName} "${((x as HTMLElement).innerText || x.getAttribute('aria-label') || '').trim().slice(0, 30)}"`;
  if (document.scrollingElement!.scrollWidth > W + 1) bad.add(`the page is ${document.scrollingElement!.scrollWidth} wide`);
  for (const x of (document.querySelector('dialog[open]') ?? document).querySelectorAll<HTMLInputElement>('button, a[href], input, select, textarea')) {
    // The list of squares for a screen reader is not on the screen.
    if (!seen(x) || x.closest('.mirror, .sr')) continue;
    const r = x.getBoundingClientRect(), css = getComputedStyle(x); let slides = false; for (let s = x.parentElement; s; s = s.parentElement) if (/auto|scroll/.test(getComputedStyle(s).overflowX) && s.scrollWidth > s.clientWidth + 1) slides = true;
    if (!slides && (r.left < left - 1 || r.right > W - right + 1)) bad.add(`beyond the side: ${name(x)}`);
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(x.tagName) && !/checkbox|radio|range|file/.test(x.type) && parseFloat(css.fontSize) < 16) bad.add(`Safari would zoom in on ${name(x)}`);
    const more = getComputedStyle(x, '::after'), wide = more.content !== 'none' && more.position === 'absolute' ? 2 * Math.max(0, -parseFloat(more.top)) : 0;
    if (x.tagName === 'BUTTON' && !/term|word|last/.test(x.className) && css.display !== 'inline' && r.top < H && r.bottom > 0 && r.height + wide < 43) bad.add(`small to tap: ${name(x)} ${Math.round(r.width)} x ${Math.round(r.height)}`);
  }
  const st = document.querySelector('.status'), ft = document.querySelector('.foot');
  if (st && ft && seen(ft)) {
    const a = st.getBoundingClientRect(), f = ft.getBoundingClientRect(), cut = /hidden|clip/.test(getComputedStyle(ft).overflowY);
    if (a.top < top - 1) bad.add('the status stands under the notch');
    if (f.bottom > H + 1) bad.add('the panel ends below the screen');
    for (const x of ft.querySelectorAll('.who, .voice, .dock')) { const r = x.getBoundingClientRect(); if (seen(x) && (cut ? r.top < f.top - 1 : r.top < a.bottom - 2 && r.right > a.left && r.left < a.right && r.bottom > a.top)) { bad.add(`the panel climbs over the status: ${name(x)}`); break; } }
    const c = document.querySelector('.board canvas')!.getBoundingClientRect(); if (c.width < Math.min(240, W - left - right) || c.height < 200) bad.add(`the map has only ${Math.round(c.width)} x ${Math.round(c.height)}`);
  }
  return [...bad];
}, e);

const b = await launch('webkit');
async function device([name, edges, size]: (typeof LIST)[number]): Promise<void> {
  const say = `${name}${size ? ` at ${size.join(' x ')}` : ''}:`, c = await b.newContext({ ...devices[name], ...(size ? { viewport: { width: size[0], height: size[1] } } : {}) }), p = await c.newPage(), errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const look = async (what: string): Promise<void> => { const f = await faults(p, edges); check(!f.length, `${say} ${what}`, f.slice(0, 5)); if (shots) await p.screenshot({ path: join(shots, `${say.replace(/\W+/g, '-')}${what.replace(/\W+/g, '-')}.jpg`), type: 'jpeg', quality: 70 }); };
  const ask = (): Promise<string | null> => p.evaluate(() => __hs.now()?.ask ?? null);
  try {
    await p.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${edges.join('-')}`); await p.waitForFunction(() => '__hs' in window && !!document.querySelector('h1')); await p.waitForTimeout(900); await look('title');
    for (const s of ['play', 'skirmish', 'campaign', 'heroes', 'codex', 'codex/burning', 'settings', 'learn']) { await p.evaluate((x) => { location.hash = `#/${x}`; }, s); await p.waitForTimeout(400); await look(s); }
    await p.evaluate(() => __hs.start({ scenario: 'scn.greenmark-5', size: 3, seed: 5 }).then(() => null)); await p.waitForFunction(() => !!document.querySelector('.voice.grand'), null, { polling: 30, timeout: 4000 }).catch(() => {}); await p.waitForTimeout(350); await look('the weather is told');
    await p.waitForTimeout(1300); await look('setup'); for (let i = 0; i < 40 && (await ask()) !== 'act'; i++) { await p.evaluate(() => __hs.auto(1)); await p.waitForTimeout(40); } await p.waitForTimeout(900); check((await ask()) === 'act', `${say} a Hero comes to act`); await look('acting');
    await p.locator('.bar .grp').nth(2).tap({ timeout: 4000 }); await p.waitForTimeout(350); await look('a group is open');
    const v = p.viewportSize()!; await p.setViewportSize({ width: v.height, height: v.width }); await p.waitForTimeout(700); await look('the device is turned'); await p.setViewportSize(v); await p.waitForTimeout(500); await look('and turned back');
    await p.locator('.status').getByText('Menu', { exact: true }).tap({ timeout: 4000 }); await p.waitForTimeout(350); check((await p.locator('dialog[open]').count()) === 1, `${say} the menu opens`); await look('menu');
  } catch (e) { check(false, `${say} stopped`, String(e).slice(0, 400)); }
  check(!errors.length, `${say} no errors`, errors.slice(0, 3)); await c.close();
}
const list = LIST.filter((x) => !only || x[0].includes(only)); await Promise.all([0, 1, 2].map(async () => { for (let x = list.shift(); x; x = list.shift()) await device(x); }));
await b.close(); server.close(); console.log(bad ? `${bad} of ${good + bad} checks failed.` : `All ${good} checks passed.`); process.exit(bad ? 1 : 0);
