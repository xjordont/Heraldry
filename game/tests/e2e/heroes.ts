// The Heroes by taps, from the built file: one of each class with Choose for me, one by hand, one by the dice; then the roster, files, parties, and the way into a battle.
// node tests/e2e/heroes.ts [chromium firefox webkit] [--file=path/to/heraldry.html] [--shots=folder]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserContext, Page } from 'playwright';
import { ALL, launch, type BrowserName } from '../../tools/browsers.ts';
import { audit } from './audit.ts';

const args = process.argv.slice(2), given = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), file = given('file') ?? join(import.meta.dirname, '../../dist/heraldry.html'), shots = given('shots');
const url = pathToFileURL(file).href, names = args.filter((a): a is BrowserName => (ALL as string[]).includes(a));
const SIZES = [[360, 640], [390, 844], [820, 1180], [1180, 820], [1440, 900]] as const;
const CLASSES = ['Fighter', 'Berserker', 'Rogue', 'Assassin', 'Ranger', 'Cleric', 'Paladin', 'Wizard', 'Psion', 'Druid', 'Sorcerer', 'Trickster'];

let bad = 0, good = 0, where = '';
const check = (ok: unknown, what: string, more: unknown = ''): void => { if (ok) good++; else { bad++; console.log(`  FAIL ${where}: ${what}${more === '' ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); } };
async function open(c: BrowserContext, hash = '#heroes'): Promise<Page> {
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => check(false, 'an error', `${e.message} ${e.stack?.split('\n')[1] ?? ''}`));
  p.on('console', (m) => { if (m.type() === 'error') check(false, 'a message in the console', m.text()); });
  p.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) check(false, 'a request to the network', r.url()); });
  await p.goto(url + hash);
  await p.waitForSelector('.heroes-ways, .maker, .record');
  return p;
}
const foot = (p: Page) => p.locator('.page-foot'), head = (p: Page): Promise<string> => p.locator('.maker-head h2').innerText();
const next = async (p: Page): Promise<void> => { const was = await head(p); await foot(p).locator('.btn.main').click(); await p.waitForFunction((x) => document.querySelector('.maker-head h2')?.textContent !== x, was); };
const forMe = async (p: Page): Promise<void> => { await foot(p).getByRole('button', { name: /for me$/ }).first().click(); await p.waitForTimeout(60); };
const open0 = (p: Page): Promise<boolean> => foot(p).locator('.btn.main').evaluate((e) => e.classList.contains('no'));
const list = (p: Page): Promise<string[]> => p.locator('.heroes-list .hero-row b').allInnerTexts();
async function hold(p: Page, s: string): Promise<void> {
  const [w, h] = [p.viewportSize()!.width, p.viewportSize()!.height], was = where;
  where = `${browser} ${w}x${h} ${s}`;
  await p.waitForTimeout(200);
  if (shots) await p.screenshot({ path: join(shots, `${s.replace(/\W+/g, '-')}-${w}.png`) });
  const a = await audit(p);
  check(a.wide <= 0, 'the page is wider than the screen by', a.wide);
  check(a.tall <= 0, 'the root scrolls by', a.tall);
  for (const k of ['lost', 'small', 'cut', 'nameless', 'faint', 'twice'] as const) check(!a[k].length, { lost: 'content outside the part that scrolls', small: 'targets under 44 px', cut: 'words stick out of', nameless: 'controls with no name', faint: 'text under 4.5 to 1', twice: 'ids used twice' }[k], a[k].slice(0, 5));
  // Nothing inside the page is wider than its column.
  const out = await p.evaluate(() => [...document.querySelectorAll('.scroll')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.scrollWidth} in ${e.clientWidth}`));
  check(!out.length, 'the part that scrolls is too wide', out);
  where = was;
}

/** Every class, by taps: the class is chosen, and the rest is Choose for me on every page. */
async function classes(c: BrowserContext): Promise<void> {
  const p = await open(c);
  for (const [n, cls] of CLASSES.entries()) {
    where = `${browser} ${cls}`;
    await p.getByRole('button', { name: /^Make a Hero/ }).first().click();
    await p.waitForSelector('.maker');
    for (let i = 0; i < 14; i++) {
      const at = await head(p);
      if (at === 'Hero record') break;
      if (at === 'Class') await p.locator('.origins').getByRole('radio', { name: new RegExp(`^${cls}`) }).click();
      else if (at === 'Levels') { if (n % 3 === 1) { await p.getByRole('radio', { name: `Level ${n + 1 > 10 ? 10 : n + 1}`, exact: true }).click(); await forMe(p); } }
      else if (at !== 'Ability scores' || await open0(p)) await forMe(p);
      check(!(await open0(p)), `${at} is done after Choose for me`, await p.locator('.said').allInnerTexts());
      await next(p);
    }
    await forMe(p);
    const name = await p.getByLabel('Name', { exact: true }).inputValue();
    check(name.length > 1, 'a name is given', name);
    await foot(p).locator('.btn.main').click();
    await p.waitForSelector('.record-more');
    const card = await p.locator('.record').innerText();
    check(card.includes(name) && new RegExp(cls, 'i').test(card), 'the record is that Hero', card.slice(0, 120));
    check(!/undefined|NaN|\[object/.test(card), 'the record has no holes', /.{20}(undefined|NaN|\[object).{20}/.exec(card)?.[0]);
    if (cls === 'Wizard' || cls === 'Psion') check(/Powers/.test(card), 'the Powers are on it');
    await p.evaluate(() => { location.hash = 'heroes'; });
    await p.waitForSelector('.heroes-ways');
  }
  where = `${browser} roster`;
  await p.getByRole('tab', { name: /^Your Heroes/ }).click();
  check((await list(p)).length === 12, 'twelve Heroes are kept', await list(p));
  await p.waitForTimeout(400);
  await p.reload();
  await p.waitForSelector('.heroes-ways');
  await p.waitForFunction(() => /12/.test(document.querySelector('[role=tab]')?.textContent ?? ''));
  await p.getByRole('tab', { name: /^Your Heroes/ }).click();
  check((await list(p)).length === 12, 'and are there after the page is loaded again');
  await p.close();
}
/** One Hero, every choice pressed by hand, checked against the book by hand. */
async function byHand(c: BrowserContext): Promise<void> {
  where = `${browser} by hand`;
  const p = await open(c), pick = (n: string | RegExp) => p.getByRole('radio', { name: n }).first();
  await p.getByRole('button', { name: /^Make a Hero/ }).first().click();
  await pick('Ironscar').click(); await next(p);
  check(await open0(p), 'an ancestry must be chosen');
  await foot(p).locator('.btn.main').click({ force: true });
  check(/ancestry/i.test(await p.locator('.said').innerText()), 'and the page says so');
  await pick(/^Human/).click(); await next(p);
  await pick(/^Farmer/).click(); await next(p);
  await pick(/^Fighter/).click(); await next(p);
  await p.locator('.asking').getByRole('radio', { name: /^STR/ }).click();
  const sums = (await p.locator('.score-sum .sum-row td').allInnerTexts()).slice(1).map((x) => Number(x));
  // Human 0; Farmer STR +1; Fighter STR +2, DEX +1, SPI -1; Versatile STR +1.
  check(sums.join() === '4,1,0,-1', 'the scores add up as the book adds them', sums);
  await next(p);
  check(await head(p) === 'Talents', 'a Fighter learns no Powers', await head(p));
  const q = p.locator('.asking');
  await q.first().getByRole('radio').first().click();
  await q.nth(1).getByRole('radio').first().click();
  for (let i = 2; i < await q.count(); i++) if (!(await q.nth(i).locator('[aria-checked=true]').count())) await q.nth(i).getByRole('radio').first().click();
  check(!(await open0(p)), 'both Talents are chosen', await p.locator('.maker-main').innerText().then((x) => x.slice(0, 200)));
  await next(p);
  await p.locator('.asking').first().getByRole('radio').first().click();
  await next(p);
  await p.getByRole('radio', { name: 'Level 2', exact: true }).click();
  check(await open0(p), 'Level 2 asks for something');
  const s = p.locator('.asking').first();
  await s.getByRole('checkbox', { name: /STR/ }).click(); await s.getByRole('checkbox', { name: /DEX/ }).click();
  check(!(await open0(p)), 'Level 2 is done');
  await next(p);
  const purse = async (): Promise<number> => Number(/\d+/.exec(await p.locator('.purse').innerText())![0]), had = await purse();
  await p.locator('.goods .good .btn:not(.no)').first().click();
  check(await purse() < had, 'buying costs coins', [had, await purse()]);
  await p.getByRole('button', { name: /^Give back/ }).first().click();
  check(await purse() === had, 'and giving back returns them');
  await next(p);
  await p.getByLabel('Name', { exact: true }).fill('Osric of the Mill');
  await foot(p).locator('.btn.main').click();
  await p.waitForSelector('.record-more');
  const shield = (n: string): Promise<string> => p.locator('.rec-shield', { hasText: n }).locator('dd').innerText().then((x) => x.split('\n')[0]);
  check(await shield('STR') === '+5' && (await p.locator('.rec-shield', { hasText: 'DEX' }).innerText()).includes('+2'), 'Level 2 raises both scores', [await shield('STR'), await shield('DEX')]);
  check(await p.locator('.record h2').isVisible() && (await p.locator('.rec-field.name dd').innerText()) === 'Osric of the Mill', 'the record bears the name');

  where = `${browser} roster`;
  await foot(p).getByRole('button', { name: 'Edit' }).click();
  await p.getByLabel('Name', { exact: true }).fill('Osric');
  await foot(p).getByRole('button', { name: 'Keep the changes' }).click();
  await p.waitForSelector('.record-more');
  check((await p.locator('.rec-field.name dd').innerText()) === 'Osric', 'an edit changes this Hero');
  await p.getByRole('button', { name: 'Copy', exact: true }).click();
  await p.waitForTimeout(150);
  const copy = await p.locator('.rec-field.name dd').innerText();
  await p.getByRole('button', { name: 'Export', exact: true }).click();
  const code = await p.locator('textarea.code').inputValue(), [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download a file' }).click()]), saved = await dl.path();
  check(readFileSync(saved, 'utf8') === code && code.length > 100, 'the file holds the code');
  await p.getByRole('button', { name: 'Delete', exact: true }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await p.waitForSelector('.heroes-ways');
  await p.getByRole('tab', { name: /^Your Heroes/ }).click();
  check((await list(p)).join() === 'Osric', 'the copy is gone', await list(p));
  await p.getByRole('button', { name: 'Import Heroes' }).click();
  await p.locator('textarea.code').fill('nonsense');
  await p.getByRole('button', { name: 'Use this code' }).click();
  await p.waitForSelector('.sheet .said');
  await p.locator('input[type=file]').setInputFiles({ name: 'hero.txt', mimeType: 'text/plain', buffer: Buffer.from(code) });
  await p.waitForFunction(() => /Added 1 Hero/.test(document.querySelector('.said')?.textContent ?? ''));
  check((await list(p)).includes(copy), 'and comes back from the file', await list(p));
  await p.close();
}
/** Dice, a dealt party, its page, and a battle with it. */
async function party(c: BrowserContext): Promise<void> {
  where = `${browser} dice`;
  const p = await open(c);
  await p.getByRole('button', { name: /^Make a Hero/ }).first().click(); await next(p);
  await p.locator('.roll-it summary').click();
  await p.getByRole('button', { name: 'Roll d10' }).click();
  check(/Random Ancestry Bonus/i.test(await p.locator('.dice-said').innerText()), 'a rolled ancestry brings its bonus', await p.locator('.dice-said').innerText());
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('button', { name: /^Roll a Hero/ }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Roll', exact: true }).click();
  await p.waitForSelector('.record');
  check(/Bonus/.test(await p.locator('.rec-luck').innerText()), 'the record tells what the dice brought');
  await foot(p).locator('.btn.main').click();
  await p.waitForSelector('.record-more');

  where = `${browser} party`;
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('button', { name: /^Deal a party/ }).first().click();
  await p.getByRole('dialog').getByRole('radio', { name: '4', exact: true }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Level 2', exact: true }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.waitForSelector('.troop.big');
  const who = await p.locator('.troop.big b').allInnerTexts();
  check(who.length === 4, 'four Heroes', who);
  await hold(p, 'party');
  await p.locator('.goods .btn').first().click();
  await p.waitForSelector('.sheet .purse');
  await hold(p, 'party market');
  await p.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await p.getByRole('button', { name: 'Change the Heroes' }).click();
  await hold(p, 'party who');
  await p.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await foot(p).getByRole('button', { name: 'Into a battle' }).click();
  await p.waitForFunction(() => location.hash.includes('muster'));
  await p.waitForTimeout(300);
  const brief = await p.locator('.troop').first().innerText();
  check(who.every((x) => brief.includes(x)), 'the briefing has this party', brief);
  await hold(p, 'briefing');
  await p.getByRole('button', { name: 'Change: Your party' }).click();
  await p.waitForSelector('.sheet .own-parties');
  await hold(p, 'briefing change');
  check(await p.locator('.sheet .party-line').count() === 1 && await p.locator('.sheet .hero-row').count() === 5, 'Change offers the own party and the own Heroes');
  await p.locator('.sheet .party-line').first().click();
  await p.waitForTimeout(300);
  await foot(p).locator('.btn.main').click();
  await p.waitForFunction(() => (window as any).__hs?.state?.()?.units?.length > 4, null, { timeout: 30000 });
  const units: string[] = await p.evaluate(() => (window as any).__hs.state().units.map((u: any) => u.name));
  check(who.every((x) => units.includes(x)), 'and they stand on the map', units);
  await p.close();
}
/** A Hero out of the roster signs on with a new campaign. */
async function joins(c: BrowserContext): Promise<void> {
  where = `${browser} campaign`;
  const p = await open(c);
  await p.getByRole('button', { name: /^Deal a Hero/ }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Level 3', exact: true }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Cleric' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.waitForSelector('.record');
  await p.getByLabel('Name', { exact: true }).fill('Maren Oake');
  await foot(p).locator('.btn.main').click();
  await p.waitForSelector('.record-more');
  await p.waitForTimeout(400);
  await p.evaluate(() => { location.hash = 'campaign/new'; });
  await p.waitForTimeout(400);
  await p.getByText('Create each Hero').click();
  await foot(p).locator('.btn.main').click();
  await p.getByRole('button', { name: 'From your roster' }).click();
  await hold(p, 'campaign roster');
  await p.getByRole('dialog').getByRole('button', { name: /Maren Oake/ }).click();
  await p.waitForFunction(() => /Maren Oake/.test(document.querySelector('.page, .muster')?.textContent ?? '') && !document.querySelector('.sheet'));
  check(/One Hero has|Maren Oake/.test(await p.locator('.muster').innerText()), 'the Hero has signed on', (await p.locator('.muster').innerText()).slice(0, 200));
  await hold(p, 'campaign joined');
  await p.close();
}
/** Every page at every size, with a Hero on the workbench who is asked everything. */
async function pages(c: BrowserContext): Promise<void> {
  const p = await open(c);
  await hold(p, 'home');
  await p.getByRole('button', { name: /^Deal a Hero/ }).click(); await hold(p, 'deal');
  await p.getByRole('dialog').getByRole('radio', { name: 'Level 4', exact: true }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Paladin' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.waitForSelector('.record');
  await hold(p, 'record');
  for (const s of ['mini', 'anc', 'bg', 'cls', 'scores', 'powers', 'talents', 'pkg', 'levels', 'gear']) {
    await p.evaluate((x) => { location.hash = `heroes/make/${x}`; }, s);
    await p.waitForTimeout(100);
    await hold(p, s);
    if (s !== 'talents' && s !== 'gear' && s !== 'anc') continue;
    for (const x of await p.locator('.maker-main details:not([open]) > summary').all()) await x.click();
    await hold(p, `${s} open`);
  }
  await p.evaluate(() => { location.hash = 'heroes/make/record'; });
  await foot(p).locator('.btn.main').click();
  await p.waitForSelector('.record-more');
  await hold(p, 'own record');
  await p.evaluate(() => { const e = document.querySelector('.scroll')!; e.scrollTo(0, e.scrollHeight); });
  await hold(p, 'own record end');
  await p.close();
}

let browser: BrowserName = 'chromium';
for (browser of names.length ? names : ALL) {
  const b = await launch(browser), t0 = Date.now(), n = good;
  try {
    const run = async (w: number, h: number, f: (c: BrowserContext) => Promise<void>): Promise<void> => {
      const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, ...(browser === 'firefox' ? {} : { isMobile: w < 900 }), acceptDownloads: true, reducedMotion: 'reduce' });
      try { await f(c); } catch (e) { check(false, 'stopped', String((e as Error).message).slice(0, 500)); if (shots) await c.pages().at(-1)?.screenshot({ path: join(shots, 'stopped.png') }).catch(() => {}); }
      await c.close();
    };
    for (const [w, h] of SIZES) await run(w, h, pages);
    await run(390, 844, classes);
    await run(1440, 900, byHand);
    await run(390, 844, party);
    await run(1440, 900, party);
    await run(390, 844, joins);
  } finally { await b.close(); }
  console.log(`${browser}: ${good - n} checks held, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
console.log(bad ? `${bad} failed` : 'The Heroes hold.');
process.exit(bad ? 1 : 0);
