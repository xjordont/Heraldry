// The shell in real browsers, from the built file, opened from disk: every screen at every size, then play, reading, and saving by hand and by keyboard.
// node tests/e2e/shell.ts [chromium firefox webkit] [--file=path/to/heraldry.html]
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserContext, Page } from 'playwright';
import { ALL, launch, type BrowserName } from '../../tools/browsers.ts';
import { seal, toFile, type Meta } from '../../src/save/codec.ts';

const args = process.argv.slice(2), file = args.find((a) => a.startsWith('--file='))?.slice(7) ?? join(import.meta.dirname, '../../dist/heraldry.html');
const url = pathToFileURL(file).href, names = args.filter((a): a is BrowserName => (ALL as string[]).includes(a));
const SIZES = [[360, 640], [390, 844], [820, 1180], [1180, 820], [1440, 900], [740, 360]] as const;
const SCREENS = ['', '#codex', '#codex/52-the-attack-sequence', '#codex/78-melee-weapons', '#codex/greenmark-bestiary', '#codex/8-powers-and-traditions', '#settings', '#campaign', '#play', '#skirmish', '#learn', '#muster', '#draft',
  ...['act', 'caster', 'activate', 'react', 'luck', 'order', 'pick', 'units', 'square', 'first', 'crowd', 'over'].map((s) => `#demo/${s}`)];

let bad = 0, good = 0, where = '';
const check = (ok: unknown, what: string, more: unknown = ''): void => { if (ok) good++; else { bad++; console.log(`  FAIL ${where}: ${what}${more === '' ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); } };

async function open(c: BrowserContext, hash = ''): Promise<Page> {
  const p = await c.newPage();
  p.on('pageerror', (e) => check(false, 'an error', `${e.message} ${e.stack?.split('\n')[1] ?? ''}`));
  // Firefox notes this once for each DecompressionStream that is read as JSON. Nothing on the page waits for that order.
  p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/execution of microtasks on this page was reordered/.test(m.text())) check(false, 'a message in the console', m.text()); });
  p.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) check(false, 'a request to the network', r.url()); });
  await p.goto(url + hash);
  await p.waitForSelector('h1');
  return p;
}
/** What no screen may do, whatever it shows. */
const audit = (p: Page): Promise<{ lost: string[]; wide: number; tall: number; small: string[]; cut: string[]; nameless: string[]; faint: string[]; twice: string[] }> => p.evaluate(() => {
  const root = document.documentElement, seen = (e: Element): boolean => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('.sr, .mirror:not(.on)'); };
  const say = (e: Element): string => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).split(' ')[0]} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30)}"`;
  const controls = [...document.querySelectorAll('button, input, select, summary, [role=tab]')].filter(seen);
  const small = controls.filter((e) => {
    if (e.closest('p, li > .rich, .quiet')) return false;
    // A pseudo-element may make the area to touch larger than what is drawn.
    const r = e.getBoundingClientRect(), more = ['::before', '::after'].map((x) => getComputedStyle(e, x)).filter((x) => x.content !== 'none' && x.position === 'absolute');
    const w = Math.max(r.width, ...more.map((x) => parseFloat(x.width) || 0)), h = Math.max(r.height, ...more.map((x) => parseFloat(x.height) || 0));
    // Thumb tabs share the height of the page, as in the book, and are as narrow as the book's under a mouse.
    if (e.closest('.thumbs')) return w < (matchMedia('(pointer: fine)').matches ? 24 : 43.5) || h < 24;
    return (w < 43.5 || h < 43.5) && (e as HTMLInputElement).type !== 'file';
  }).map((e) => `${say(e)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
  // Words that stick out of a button.
  const cut = controls.filter((e) => e.scrollWidth > e.clientWidth + 2 && !/^(INPUT|SELECT)$/.test(e.tagName) && getComputedStyle(e).overflow === 'visible' && !e.closest('.thumbs')).map(say);
  const nameless = controls.filter((e) => !(e.getAttribute('aria-label') || e.textContent?.trim() || (e as HTMLInputElement).labels?.length || e.getAttribute('title'))).map(say);
  // Contrast of every run of text against the nearest ground.
  const rgb = (c: string): number[] => (/rgba?\(([^)]+)\)/.exec(c)?.[1] ?? '').split(/[\s,/]+/).map(Number);
  const lum = (c: number[]): number => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const over = (f: number[], g: number[]): number[] => { const a = f[3] ?? 1; return [0, 1, 2].map((i) => f[i] * a + g[i] * (1 - a)); };
  const ground = (e: Element | null): number[] => { const stack: number[][] = []; for (let x = e; x; x = x.parentElement) { /* A number on a shield or a shape of its own. */ const shape = x === e ? x.parentElement?.querySelector(':scope > svg path') : null, box = shape?.getBoundingClientRect(), t = x.getBoundingClientRect(), c0 = shape && box && t.left + t.width / 2 > box.left && t.left + t.width / 2 < box.right && t.top >= box.top - 4 && t.bottom <= box.bottom + 4 ? rgb(getComputedStyle(shape).fill) : []; if (c0.length >= 3) { stack.push(c0); if ((c0[3] ?? 1) === 1) break; } const c = rgb(getComputedStyle(x).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0) { stack.push(c); if ((c[3] ?? 1) === 1) break; } } return stack.reverse().reduce((g, c) => over(c, g), [252, 250, 245]); };
  const faint = new Set<string>(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement!;
    if (!n.nodeValue!.trim() || !seen(e) || e.closest('script, style, [aria-hidden=true], [aria-disabled=true], :disabled, svg')) continue;
    const g = ground(e), f = over(rgb(getComputedStyle(e).color), g), [a, b] = [lum(f), lum(g)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    if (ratio < 4.5) faint.add(`${say(e)} ${ratio.toFixed(2)}`);
  }
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  const app = document.getElementById('app')!, lost = [app, ...app.children].filter((e) => e.scrollTop > 0 || (e !== app && e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'auto')).map((e) => `${say(e)} ${e.scrollHeight} in ${e.clientHeight}`);
  return { lost, wide: root.scrollWidth - innerWidth, tall: root.scrollHeight - innerHeight, small, cut, nameless, faint: [...faint], twice: ids.filter((x, i) => ids.indexOf(x) !== i) };
});
const asks = (p: Page): Promise<any> => p.evaluate(() => (window as any).__hs.asks());
const state = (p: Page): Promise<any> => p.evaluate(() => { const s = (window as any).__hs.state(); return s && { active: s.active, units: s.units.map((u: any) => ({ name: u.name, ap: u.ap, hp: u.hp, sq: u.sq })) }; });
const text = (p: Page): Promise<string> => p.evaluate(() => (window as any).__hs.text());
/** Everything has been shown, and the game waits for the player. A phone has no dock while nothing is chosen. */
const settle = (p: Page): Promise<unknown> => p.waitForFunction(() => (window as any).__hs.asks() && ![...document.querySelectorAll('.dock button')].some((x) => x.textContent === 'Skip'), null, { timeout: 15000 });

async function screens(c: BrowserContext, w: number, h: number): Promise<void> {
  const p = await open(c);
  await p.waitForFunction(() => document.fonts.status === 'loaded');
  for (const s of SCREENS) {
    where = `${browser} ${w}x${h} ${s || 'title'}`;
    await p.evaluate((x) => { location.hash = x; }, s);
    await p.waitForTimeout(s.startsWith('#demo') ? 650 : 250);
    const a = await audit(p);
    check(a.wide <= 0, 'the page is wider than the screen by', a.wide);
    check(a.tall <= 0, 'the root scrolls by', a.tall);
    check(!a.lost.length, 'content outside the part that scrolls', a.lost);
    check(!a.small.length, 'targets under 44 px', a.small.slice(0, 5));
    check(!a.cut.length, 'words stick out of', a.cut.slice(0, 5));
    check(!a.nameless.length, 'controls with no name', a.nameless.slice(0, 5));
    check(!a.faint.length, 'text under 4.5 to 1', a.faint.slice(0, 6));
    check(!a.twice.length, 'ids used twice', a.twice.slice(0, 5));
  }
  await p.close();
}
async function battle(c: BrowserContext): Promise<void> {
  where = `${browser} battle`;
  const p = await open(c, '#demo');
  await settle(p);
  const before = await state(p), ask = await asks(p);
  check(ask?.point === 'act', 'the demo opens on an action', ask);
  // By keyboard alone: Move, the first square of the list, Enter; then undo.
  await p.keyboard.press('m');
  await p.waitForTimeout(200);
  check(await p.locator('.dock button').count() > 0, 'Move opens');
  await p.keyboard.press('1');
  await p.waitForTimeout(200);
  const squares = p.locator('.mirror .cells button');
  check(await squares.count() > 3, 'legal squares are a list of buttons');
  await squares.nth(2).focus();
  await p.keyboard.press('Enter');
  await p.waitForTimeout(200);
  await p.locator('.dock .btn.main').first().click();
  await p.waitForTimeout(300);
  await settle(p);
  const moved = await state(p);
  check(moved.units[before.active].sq !== before.units[before.active].sq, 'the Hero moved', [before.units[before.active], moved.units[before.active]]);
  await p.keyboard.press('u');
  await p.waitForTimeout(500);
  const undone = await state(p);
  check(undone.units[before.active].sq === before.units[before.active].sq && undone.units[before.active].ap === before.units[before.active].ap, 'undo gives the move back', undone.units[before.active]);
  // By touch: Fight, the attack, a target, and the odds before anything is spent.
  await p.keyboard.press('f');
  await p.waitForTimeout(200);
  await p.locator('.dock .action:not(.no)').first().click();
  await p.waitForTimeout(250);
  const near = p.locator('.mirror li button', { hasText: /, legal/ });
  if (await near.count()) { await near.first().focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(250); }
  check(/\d+%/.test(await p.locator('.foot').innerText()), 'the odds stand before the attack', (await p.locator('.dock').innerText()).slice(0, 160));
  await p.locator('.dock .btn.main').first().click();
  await p.waitForTimeout(400);
  await settle(p);
  const all = await text(p);
  check(/attacks/.test(all), 'the log tells of the attack', all.slice(0, 200));
  // Every other question can be answered with a number key or a button.
  for (const [s, point] of [['react', 'react'], ['luck', 'luck'], ['pick', 'pick'], ['first', 'initiative.order']] as const) {
    where = `${browser} battle ${s}`;
    await p.evaluate((x) => { location.hash = `#demo/${x}`; }, s);
    await p.waitForTimeout(300);
    await settle(p);
    const q = await asks(p);
    check(q?.point === point, 'asks', q?.point);
    await p.keyboard.press('1');
    await p.waitForTimeout(500);
    const n = await asks(p);
    check(!n || n.point !== point || n.n !== q.n, 'the number key answers');
  }
  where = `${browser} hook`;
  await p.evaluate(() => { location.hash = '#demo/order'; });
  await p.waitForTimeout(600);
  const o = await asks(p), said = await p.evaluate((d) => (window as any).__hs.decide(d), JSON.stringify({ pick: ['nothing'] }));
  check(typeof said === 'string' || (await asks(p))?.n === o.n, 'a decision that is not offered is refused', said);
  await p.close();
}
async function reading(c: BrowserContext): Promise<void> {
  where = `${browser} codex`;
  const p = await open(c), box = p.getByRole('searchbox');
  await p.getByRole('button', { name: /^Codex/ }).click();
  await box.fill('dire wolf');
  await p.waitForSelector('.hits button');
  check(/^Dire Wolf/.test(await p.locator('.hits button').first().innerText()), 'search finds the Dire Wolf first');
  await box.press('Enter');
  await p.waitForFunction(() => location.hash.startsWith('#/codex/'));
  await p.waitForTimeout(300);
  check(await p.evaluate(() => { const r = document.getElementById(location.hash.slice(8))?.getBoundingClientRect(); return r && r.top > 40 && r.top < innerHeight / 2 && document.querySelector('.run-head')!.getBoundingClientRect().top === 0; }), 'and opens on it', await p.evaluate(() => location.hash));
  await p.locator('.codex-text a.term').first().click();
  await p.waitForSelector('.slip');
  check((await p.locator('.slip').innerText()).length > 30, 'a bold term says what it means');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  check(await p.locator('.slip').count() === 0, 'Escape closes the slip');
  await p.goBack();
  await p.waitForTimeout(300);
  check(await p.evaluate(() => location.hash) === '#/codex', 'back goes to the contents', await p.evaluate(() => location.hash));
  await p.goBack();
  await p.waitForSelector('main.title');
  check(true, 'and back to the title');
  await p.close();
}
async function saving(c: BrowserContext): Promise<void> {
  where = `${browser} saves`;
  const m = (id: string, name: string): Meta => ({ id, kind: 'battle', name, note: 'Round 3 of 6', at: 1766600000000, done: false });
  const code = await toFile([seal(m('a', 'Hunt the Wild Beast'), { a: new Uint8Array([1, 1, 2]) }, 1), seal(m('b', 'Guard the Whispering Grove'), { a: 1 }, 1)]);
  const p = await open(c, '#settings');
  await p.getByRole('button', { name: 'Import a game' }).click();
  await p.locator('textarea.code').fill(code.slice(0, -9));
  await p.getByRole('button', { name: 'Use this code' }).click();
  await p.waitForSelector('dialog [role=alert]');
  check(await p.locator('.save-list h3').count() === 0, 'a damaged code adds nothing');
  await p.locator('textarea.code').fill(code);
  await p.getByRole('button', { name: 'Use this code' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.save-list h3').length === 2);
  await p.waitForTimeout(300);
  await p.reload();
  await p.waitForFunction(() => document.querySelectorAll('.save-list h3').length === 2, null, { timeout: 5000 }).then(() => check(true, 'kept'), () => check(false, 'games are kept over a reload'));
  // Out as a file, and in again from the file.
  await p.getByRole('button', { name: 'Export', exact: true }).first().click();
  await p.waitForSelector('dialog textarea');
  const down = p.waitForEvent('download'), dir = mkdtempSync(join(process.env.HS_TMP ?? tmpdir(), 'hs-'));
  await p.locator('dialog .btn.main').click();
  const d = await down, path = join(dir, d.suggestedFilename());
  await d.saveAs(path);
  check(/^[\w-]+\.txt$/.test(d.suggestedFilename()) && readFileSync(path, 'utf8').length > 100, 'the file has a plain name and holds the game', d.suggestedFilename());
  await p.getByRole('button', { name: 'Delete', exact: true }).first().click();
  await p.locator('dialog .btn.main').click();
  await p.waitForFunction(() => document.querySelectorAll('.save-list h3').length === 1);
  await p.getByRole('button', { name: 'Import a game' }).click();
  await p.locator('dialog input[type=file]').setInputFiles(path);
  await p.waitForFunction(() => document.querySelectorAll('.save-list h3').length === 2);
  check(true, 'and comes back from it');
  // Settings hold too.
  await p.getByRole('radio', { name: '150%' }).or(p.getByRole('button', { name: '150%' })).first().click();
  await p.waitForTimeout(300);
  await p.reload();
  await p.waitForSelector('h1');
  check(await p.evaluate(() => JSON.parse(localStorage.getItem('heraldry.settings') ?? '{}').text) === 150, 'the text size is kept');
  where = `${browser} text 150%`;
  for (const s of ['', '#codex/78-melee-weapons', '#settings', '#demo/act', '#demo/react', '#demo/crowd']) {
    await p.evaluate((x) => { location.hash = x; }, s);
    await p.waitForTimeout(600);
    const a = await audit(p);
    check(a.wide <= 0 && !a.cut.length && !a.small.length, `${s || 'title'} holds`, [a.wide, a.cut, a.small]);
  }
  await p.close();
}

let browser: BrowserName = 'chromium';
for (browser of names.length ? names : ALL) {
  const b = await launch(browser), t0 = Date.now(), n = good;
  try {
    const ctx = (w: number, h: number): Promise<BrowserContext> => b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, ...(browser === 'firefox' ? {} : { isMobile: w < 900 }), acceptDownloads: true, reducedMotion: 'reduce' });
    for (const [w, h] of SIZES) { const c = await ctx(w, h); await screens(c, w, h); await c.close(); }
    for (const run of [battle, reading, saving]) {
      const c = await ctx(390, 844);
      try { await run(c); } catch (e) { check(false, 'stopped', String((e as Error).message).slice(0, 500)); }
      await c.close();
    }
    const c = await ctx(1440, 900);
    try { await battle(c); } catch (e) { check(false, 'stopped at 1440', String((e as Error).message).slice(0, 500)); }
    await c.close();
  } finally { await b.close(); }
  console.log(`${browser}: ${good - n} checks held, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
console.log(bad ? `${bad} failed` : 'The shell holds.');
process.exit(bad ? 1 : 0);
