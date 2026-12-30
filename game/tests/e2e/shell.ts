// The shell in real browsers, from the built file, opened from disk: every screen at every size, then play, reading, and saving by hand and by keyboard.
// node tests/e2e/shell.ts [chromium firefox webkit] [--file=path/to/heraldry.html] [--only=codex]
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserContext, Page } from 'playwright';
import { ALL, launch, type BrowserName } from '../../tools/browsers.ts';
import { audit } from './audit.ts';
import { seal, toFile, type Meta } from '../../src/save/codec.ts';

const args = process.argv.slice(2), file = args.find((a) => a.startsWith('--file='))?.slice(7) ?? join(import.meta.dirname, '../../dist/heraldry.html');
const url = pathToFileURL(file).href, names = args.filter((a): a is BrowserName => (ALL as string[]).includes(a));
const book = args.includes('--only=codex');
const SIZES = [[360, 640], [390, 844], [820, 1180], [1180, 820], [1440, 900], [740, 360]] as const;
const SCREENS = ['', '#codex', '#codex/52-the-attack-sequence', '#codex/78-melee-weapons', '#codex/greenmark-bestiary', '#codex/8-powers-and-traditions', '#settings', '#campaign', '#campaign/new', '#play', '#skirmish', '#learn', '#muster', '#draft', '#heroes', '#heroes/b/hero.basic.ironscar', '#heroes/make/mini',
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
const asks = (p: Page): Promise<any> => p.evaluate(() => (window as any).__hs.asks());
const state = (p: Page): Promise<any> => p.evaluate(() => { const s = (window as any).__hs.state(); return s && { active: s.active, units: s.units.map((u: any) => ({ name: u.name, ap: u.ap, hp: u.hp, sq: u.sq })) }; });
const text = (p: Page): Promise<string> => p.evaluate(() => (window as any).__hs.text());
/** Everything has been shown, and the game waits for the player. A phone has no dock while nothing is chosen. */
const settle = (p: Page): Promise<unknown> => p.waitForFunction(() => (window as any).__hs?.asks() && ![...document.querySelectorAll('.dock button')].some((x) => x.textContent === 'Skip'), null, { timeout: 15000 });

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
  // Luck is not asked about when the dice fall (the owner, 2026-12-30): the Luck button spends it afterwards.
  for (const [s, point] of [['react', 'react'], ['pick', 'pick'], ['first', 'initiative.order']] as const) {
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
/** On a wide screen, a search hit and a link land on their place, and stay there while the page comes in, until the reader moves it. */
async function landing(c: BrowserContext): Promise<void> {
  where = `${browser} codex, landing`;
  const off = (p: Page): Promise<number> => p.evaluate(() => { const b = document.querySelector('.codex-text')!, y = document.getElementById(decodeURIComponent(location.hash.slice(8)))!.getBoundingClientRect().top - b.getBoundingClientRect().top; return b.scrollHeight - b.clientHeight - b.scrollTop < 4 ? Math.min(0, y) : Math.round(y); });
  const there = async (p: Page): Promise<void> => { await p.waitForFunction(() => document.querySelector('.codex-text article') && !document.querySelector('.codex-text article[aria-busy]')); await p.waitForTimeout(700); };
  for (const q of ['Block', 'Dodge', 'Hide', 'Heavy Strike', 'Barkskin']) {
    const p = await open(c, '#codex');
    await p.locator('input[type=search]').first().fill(q);
    await p.locator('.hits button').first().click();
    await p.waitForFunction(() => location.hash.length > 9);
    await there(p);
    const y = await off(p);
    check(Math.abs(y) <= 2, `${q} stands at the top`, y);
    if (q === 'Block') { await p.locator('.codex-text').hover(); await p.mouse.wheel(0, 300); await p.waitForTimeout(300); await p.setViewportSize({ width: 1400, height: 880 }); await p.waitForTimeout(300); const z = await off(p); check(Math.abs(z) > 100, 'and the reader can leave it', z); }
    await p.close();
  }
}
/** Back returns to the line that was being read, by the browser's button and by the page's own, after a section number and after a term. */
async function returning(c: BrowserContext, w: number): Promise<void> {
  where = `${browser} codex, back at ${w}`;
  const there = async (p: Page): Promise<void> => { await p.waitForFunction(() => document.querySelector('.codex-text article') && !document.querySelector('.codex-text article[aria-busy]')); await p.waitForTimeout(900); };
  const top = (p: Page): Promise<number> => p.evaluate(() => Math.round(document.querySelector('.codex-text')!.scrollTop));
  /** Follows the first link of this kind on the screen, and tells where the text stood. */
  const follow = async (p: Page, kind: string): Promise<number> => {
    const at = await top(p), i = await p.evaluate((k) => { const b = document.querySelector('.codex-text')!.getBoundingClientRect(); return [...document.querySelectorAll(`.codex-text a.${k}`)].findIndex((e) => { const r = e.getBoundingClientRect(); return r.top > b.top + 10 && r.bottom < b.bottom - 90; }); }, kind);
    check(i >= 0, `a link of the kind ${kind} is on the screen`);
    const from = await p.evaluate(() => location.hash);
    await p.locator(`.codex-text a.${kind}`).nth(i).click();
    if (kind === 'term') await p.locator('.slip').getByRole('button', { name: 'Read it in the Codex' }).click();
    await p.waitForFunction((h) => location.hash !== h, from);
    await there(p);
    return at;
  };
  const read = async (p: Page, y: number): Promise<void> => { await p.evaluate((n) => { const b = document.querySelector('.codex-text')!; b.dispatchEvent(new WheelEvent('wheel')); b.scrollTop = n; }, y); await p.waitForTimeout(300); };
  for (const [page, kind, y] of [['27-line-of-sight-and-areas-of-effect', 'ref', 1500], ['greenmark-bestiary', 'term', 2600], ['ogre', 'term', 0]] as const) {
    const p = await open(c, '#codex');
    if (y) await p.evaluate((x) => { location.hash = `#codex/${x}`; }, page);
    // By search, and then on from the place that it opened.
    else { await p.locator('input[type=search]').first().fill(page); await p.locator('.hits button').first().click(); await p.waitForFunction(() => location.hash.length > 9); }
    await there(p);
    await read(p, y || (await top(p)) + 500);
    if (kind === 'ref' && !(await p.evaluate(() => [...document.querySelectorAll('.codex-text a.ref')].some((e) => { const r = e.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 100; })))) { const d = await p.evaluate(() => { const l = [...document.querySelectorAll('.codex-text a.ref')], e = l[l.length >> 1]; return e.getBoundingClientRect().top - 260; }); await read(p, (await top(p)) + d); }
    const one = await follow(p, kind), low = await p.evaluate(() => { const b = document.querySelector('.codex-text')!; return b.scrollHeight - b.clientHeight > 300; });
    // A second step from the middle of the next page, and back over both.
    let two = -1;
    if (low && await p.evaluate(() => document.querySelectorAll('.codex-text a.term').length > 3)) { const d = await p.evaluate(() => { const l = document.querySelectorAll('.codex-text a.term'); return l[l.length >> 1].getBoundingClientRect().top - 260; }); await read(p, (await top(p)) + d); two = await follow(p, 'term'); await p.goBack(); await there(p); const z = await top(p); check(Math.abs(z - two) <= 3, `${page}: back to the line of the second page`, [two, z]); }
    if (kind === 'term') await p.getByRole('button', { name: 'Back' }).first().click(); else await p.goBack();
    await there(p);
    const z = await top(p);
    check(one > 0 && Math.abs(z - one) <= 3, `${page}: back to the line that was being read`, [one, z]);
    // Forward opens the page that Back left, on the line where it was left, and Back returns once more.
    const here = await p.evaluate(() => location.hash);
    await p.goForward(); await there(p);
    const next = await p.evaluate(() => location.hash), f = await top(p);
    check(next !== here && next.startsWith('#/codex/') && (two < 0 || Math.abs(f - two) <= 3), `${page}: Forward returns to the page that Back left`, [here, next, two, f]);
    await p.goBack(); await there(p);
    check(await p.evaluate(() => location.hash) === here && Math.abs((await top(p)) - one) <= 3, `${page}: and Back again to the line`, [one, await top(p)]);
    // It lets go as soon as the reader moves on, and a turned page starts at its top.
    await read(p, z + 200);
    check(Math.abs((await top(p)) - z - 200) <= 2, `${page}: and the reader can read on`);
    await p.locator('.codex-text .turns button').last().click();
    await there(p);
    check(await top(p) === 0, `${page}: the next page starts at its top`, await top(p));
    await p.close();
  }
}
/** A search or the contents, from inside a page: the sheet of a phone or the column of a wide screen. Each opens the place that was picked, and Back returns to the line that was being read. */
async function picking(c: BrowserContext, w: number): Promise<void> {
  where = `${browser} codex, picking at ${w}`;
  const there = async (p: Page): Promise<void> => { await p.waitForFunction(() => document.querySelector('.codex-text article') && !document.querySelector('.codex-text article[aria-busy]')); await p.waitForTimeout(700); };
  const top = (p: Page): Promise<number> => p.evaluate(() => Math.round(document.querySelector('.codex-text')!.scrollTop)), at = (p: Page): Promise<string> => p.evaluate(() => location.hash);
  const p = await open(c, '#codex'), from = '#/codex/greenmark-bestiary', phone = w < 900;
  // Firefox lays an address that comes before the page has loaded over the one before it.
  await p.waitForLoadState('load'); await p.waitForTimeout(500);
  await p.evaluate((h) => { location.hash = h; }, from);
  await there(p);
  await p.evaluate(() => { const b = document.querySelector('.codex-text')!; b.dispatchEvent(new WheelEvent('wheel')); b.scrollTop = 4000; });
  await p.waitForTimeout(300);
  const was = await top(p);
  for (const how of ['a result', 'Enter', 'an entry of this chapter', 'an entry of another chapter'] as const) {
    if (phone) { await p.getByRole('button', { name: 'Contents', exact: true }).first().click(); await p.waitForSelector('dialog .contents'); }
    const side = p.locator(phone ? 'dialog' : '.codex-side');
    if (how === 'a result' || how === 'Enter') {
      await side.locator('input[type=search]').fill('blinded');
      await side.locator('.hits button').first().waitFor();
      if (how === 'Enter') await side.locator('input[type=search]').press('Enter'); else await side.locator('.hits button').first().click();
    } else {
      if (how === 'an entry of another chapter') await side.locator('.contents button.toc').nth(1).click();
      await side.locator('.contents ol ol button').nth(2).click();
    }
    await p.waitForFunction((h) => location.hash !== h && !document.querySelector('dialog[open]'), from, { timeout: 4000 }).catch(() => undefined);
    await there(p);
    const now = await at(p);
    check(now !== from && now.startsWith('#/codex/') && (!/result|Enter/.test(how) || /blinded/.test(now)), `${how} opens its place`, now);
    check(await p.locator('dialog[open]').count() === 0, `${how} closes the sheet`);
    check(await p.evaluate(() => { const e = document.getElementById(decodeURIComponent(location.hash.slice(8))), y = e?.getBoundingClientRect().top ?? -1; return y > 0 && y < innerHeight; }), `${how}: the place is on the screen`);
    if (how === 'Enter') await p.getByRole('button', { name: 'Back' }).first().click(); else await p.goBack();
    await there(p);
    check(await at(p) === from && Math.abs((await top(p)) - was) <= 3, `${how}: Back returns to the line that was being read`, [await at(p), was, await top(p)]);
  }
  // The steps are not piled up: one more Back is the contents.
  await p.goBack(); await p.waitForTimeout(400);
  check(await at(p) === '#/codex', 'and then to the front of the Codex', await at(p));
  await p.close();
}
/** The Codex on a phone: a name leads to its rules, no mark of the manuscript is left, and a wide figure says that it goes on. */
async function phoneBook(c: BrowserContext): Promise<void> {
  where = `${browser} codex on a phone`;
  const p = await open(c, '#codex/134-magic-in-the-dying-lands');
  await p.waitForSelector('.codex-text .flavour strong, .codex-text .flavour .term');
  check(await p.locator('.codex-text .flavour').count() >= 5, 'the five Traditions stand in the flavour face');
  check(!(await p.locator('.codex-text').innerText()).includes('*'), 'no asterisk is left');
  await p.evaluate(() => { location.hash = '#codex'; });
  await p.locator('input[type=search]').first().fill('Stalwart');
  await p.locator('.hits button').first().click();
  await p.waitForFunction(() => /^#\/codex\/rule-/.test(location.hash) && !document.querySelector('.codex-text article[aria-busy]'));
  await p.waitForTimeout(200);
  check(await p.evaluate(() => { const e = document.getElementById(location.hash.slice(8)), y = e?.getBoundingClientRect().top ?? -1; return /^Stalwart:/.test(e?.textContent ?? '') && y > 0 && y < innerHeight / 2; }), 'the name of an ability leads to its rule');
  await p.evaluate(() => { location.hash = '#codex/27-line-of-sight-and-areas-of-effect'; });
  const f = p.locator('.figure.wide').first(), b = f.locator('.figure-more button'), left = (): Promise<number> => f.locator('.figure-frame').evaluate((e) => e.scrollLeft);
  await b.waitFor();
  check(await b.innerText() === 'See the rest', 'a figure that is cut says so');
  await b.click();
  await p.waitForFunction(() => /start/.test(document.querySelector('.figure.wide .figure-more button')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => check(false, 'the figure slides to its end'));
  check(await left() > 50, 'the figure has moved');
  await b.click();
  await p.waitForTimeout(300);
  check(await left() === 0, 'and goes back to its start');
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
    if (!book) for (const [w, h] of SIZES) { const c = await ctx(w, h); await screens(c, w, h); await c.close(); }
    const back = (x: BrowserContext): Promise<void> => returning(x, 390), pick = (x: BrowserContext): Promise<void> => picking(x, 390);
    for (const run of book ? [reading, phoneBook, back, pick] : [battle, reading, phoneBook, back, pick, saving]) {
      const c = await ctx(390, 844);
      try { await run(c); } catch (e) { check(false, 'stopped', String((e as Error).message).slice(0, 500)); }
      await c.close();
    }
    const c = await ctx(1440, 900);
    try { if (!book) await battle(c); await landing(c); await returning(c, 1440); await picking(c, 1440); } catch (e) { check(false, 'stopped at 1440', String((e as Error).message).slice(0, 500)); }
    await c.close();
  } finally { await b.close(); }
  console.log(`${browser}: ${good - n} checks held, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
console.log(bad ? `${bad} failed` : 'The shell holds.');
process.exit(bad ? 1 : 0);
