// The Heroes by taps, from the built file: one of each class with Choose for me, one by hand, one by the dice; then the roster, files, parties, and the way into a battle.
// node tests/e2e/heroes.ts [chromium firefox webkit] [--file=path/to/heraldry.html] [--shots=folder]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserContext, Page } from 'playwright';
import { ALL, launch, type BrowserName } from '../../tools/browsers.ts';
import { picker } from '../../src/ai/random.ts';
import { loadDb } from '../../src/data/load.ts';
import * as R from '../../src/game/roster.ts';
import { seal, toFile } from '../../src/save/codec.ts';
import { audit } from './audit.ts';

const args = process.argv.slice(2), given = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), file = given('file') ?? join(import.meta.dirname, '../../dist/heraldry.html'), shots = given('shots');
const url = pathToFileURL(file).href, names = args.filter((a): a is BrowserName => (ALL as string[]).includes(a));
const SIZES = [[360, 640], [390, 844], [820, 1180], [1180, 820], [1440, 900]] as const;
const CLASSES = ['Fighter', 'Berserker', 'Rogue', 'Assassin', 'Ranger', 'Cleric', 'Paladin', 'Wizard', 'Psion', 'Druid', 'Sorcerer', 'Trickster'];

let bad = 0, good = 0, where = '';
const check = (ok: unknown, what: string, more: unknown = ''): void => { if (ok) good++; else { bad++; console.log(`  FAIL ${where}: ${what}${more === '' ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); } };
async function open(c: BrowserContext, hash = '#heroes', before?: () => void): Promise<Page> {
  const p = await c.newPage();
  if (before) await p.addInitScript(before);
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
const list = (p: Page): Promise<string[]> => p.locator('.heroes-list .hero-row button > span:not(.face) > b').allInnerTexts();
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

/** Opens the entry of an ancestry, a background, or a class, and chooses it. */
const row = (p: Page, n: string) => p.locator('.origins > li > button').filter({ has: p.locator('b', { hasText: new RegExp(`^${n}$`) }) });
const taker = (p: Page) => p.locator('.page-foot .btn.main, .origin-text > .btn.main').filter({ hasText: /^Choose (?!for me|the rest)/ });
async function take(p: Page, n: string): Promise<void> { if (await row(p, n).getAttribute('aria-expanded') !== 'true') await row(p, n).click(); await taker(p).first().click(); await p.locator('.origins li.on').filter({ hasText: n }).waitFor(); }
// A sheet that has just closed takes its step out of the history first: an address typed in the same breath would race with that in WebKit.
const step = async (p: Page, s: string): Promise<void> => { await p.waitForTimeout(300); await p.evaluate((x) => { location.hash = `heroes/make/${x}`; }, s); await p.locator(`.maker-main.at-${s}`).waitFor(); await p.waitForTimeout(100); };
const makeNew = async (p: Page): Promise<void> => { await p.evaluate(() => { location.hash = 'heroes'; }); await p.getByRole('button', { name: /^Make a Hero/ }).first().click(); };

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
      if (at === 'Class') await take(p, cls);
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
  await p.waitForTimeout(300);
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
  await take(p, 'Human'); await next(p);
  await take(p, 'Farmer'); await next(p);
  await take(p, 'Fighter'); await next(p);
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
  // Somebody with a rolled ancestry is still on the workbench.
  await p.getByRole('dialog').getByRole('button', { name: 'Begin another' }).click();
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
  const who = await p.locator('.troop.big > button > b').allInnerTexts();
  check(who.length === 4, 'four Heroes', who);
  // The longest name that the game deals, in a row of four: no word of it breaks.
  const broken = await p.evaluate(() => { const row = document.querySelector<HTMLElement>('.troop.big')!, b = row.querySelector('b')!, was = b.textContent, l = row.style.getPropertyValue('--l'); b.textContent = 'Barrowwright'; row.style.setProperty('--l', '12'); const n = b.getClientRects().length, r = document.createRange(); r.selectNodeContents(b); const lines = r.getClientRects().length; b.textContent = was; row.style.setProperty('--l', l); return [n, lines]; });
  check(broken[1] === 1, 'a long name stays whole in a row of four', broken);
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
/** What an independent reader found: nothing is lost without a word, and every number and every grey button says why. */
async function reader(c: BrowserContext): Promise<void> {
  where = `${browser} reader`;
  const p = await open(c), wide = p.viewportSize()!.width >= 900, words = (s: string): Promise<string> => p.locator(s).first().innerText(), back = (): Promise<string> => words('.put-back p');
  // Reading is not choosing.
  await makeNew(p); await next(p);
  await row(p, 'Orc').click();
  check(await p.locator('.origins li.on').count() === 0, 'a tap on an ancestry only opens it');
  await take(p, 'Orc'); await next(p);
  await hold(p, 'reader backgrounds');
  const notes = await p.locator('.origins > li > button small').allInnerTexts();
  check(new Set(notes).size === 20, 'twenty backgrounds, twenty lines', notes);
  await step(p, 'mini');
  if (!wide) await p.getByRole('button', { name: 'Steps' }).click();
  check(/Ability scores\s*Open/.test(await words('.maker-steps')) && /Purchases\s*Open/.test(await words('.maker-steps')), 'scores and purchases are open while nothing gives them', await words('.maker-steps'));
  if (!wide) await p.getByRole('dialog').getByRole('button', { name: 'Go on' }).click();
  await step(p, 'record');
  check(await p.locator('.foot-why .why').waitFor({ timeout: 3000 }).then(() => true, () => false), 'the grey button says why before it is pressed');
  // An unfinished Hero is never thrown away in silence.
  await makeNew(p);
  await p.getByRole('dialog').getByRole('button', { name: /^Go on with/ }).click();
  await step(p, 'anc');
  check(/Orc/.test(await words('.origins li.on')), 'the Hero is still on the workbench');
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('button', { name: /^Make a Hero/ }).first().click(); await hold(p, 'reader question');
  await p.getByRole('dialog').getByRole('button', { name: 'Begin another' }).click();
  await next(p);
  check(await p.locator('.origins li.on').count() === 0, 'and another begins when the player says so');
  // Another class: what goes is named before, and comes back after.
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('button', { name: /^Deal a Hero/ }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Level 3', exact: true }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Cleric' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.waitForSelector('.record');
  // The first letter of the name stands in the shield until the picture is drawn.
  const drawn = (): Promise<unknown> => p.waitForFunction(() => document.querySelector('.record') && !document.querySelector('.record .initial'));
  await drawn();
  const before = await words('.record');
  await step(p, 'cls');
  await row(p, 'Druid').click(); await p.waitForTimeout(150);
  check(/gives up .*Levels 2 and 3/.test(await words('.origin-text > .said')), 'the entry says what the Hero would give up', await words('.origin-text'));
  await hold(p, 'reader class');
  await row(p, 'Cleric').click();
  check(await p.locator('.put-back').count() === 0, 'reading costs nothing');
  await take(p, 'Druid');
  check(/Levels 2 and 3/.test(await back()), 'what went is named', await back());
  await hold(p, 'reader class changed');
  await p.getByRole('button', { name: 'Put it back' }).click();
  await step(p, 'record');
  await drawn();
  const after = await words('.record'), at = [...before].findIndex((x, i) => x !== after[i]);
  check(after === before, 'and all of it comes back', [at, before.slice(Math.max(0, at - 40), at + 60), after.slice(Math.max(0, at - 40), at + 60)]);
  check(!/Talents included/.test(before) && /exploding dice, Total Misses/.test(before), 'the average says what it counts');
  // The dice, seen where they fall.
  await foot(p).locator('.btn.main').click(); await p.waitForSelector('.record-more');
  await makeNew(p); await next(p);
  for (const k of ['anc', 'bg', 'cls']) {
    await p.locator('.roll-it summary').click();
    await p.locator('.roll-it').getByRole('button', { name: /^Roll d/ }).click();
    await p.waitForTimeout(250);
    const b = (await p.locator('.dice-said').boundingBox())!;
    check(b.y >= 0 && b.y + b.height <= p.viewportSize()!.height, `${k}: the die and its bonus are on the screen`, b);
    const t = await words('.dice-said');
    check(/Bonus/.test(t) && !/Matched play/.test(t) && /the bonus is lost/.test(t), `${k}: the bonus is told`, t);
    if (k === 'cls') await hold(p, 'reader rolled');
    await next(p);
  }
  // The market gives reasons and numbers.
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('button', { name: /^Deal a Hero/ }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Level 1', exact: true }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Wizard' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Begin another' }).click();
  await p.waitForSelector('.record');
  const left = async (): Promise<number> => (await p.locator('.maker-head').boundingBox())!.x, x0 = await left();
  await step(p, 'gear');
  check(Math.abs(await left() - x0) < 1, 'the page stays where it is on Purchases', [x0, await left()]);
  await p.getByRole('switch', { name: /^Show what is too dear/ }).click();
  await p.locator('.more-of > summary', { hasText: 'Armour' }).click();
  await p.locator('.more-of[open] .good').nth(3).waitFor();
  const armour = await p.locator('.more-of[open] .good').allInnerTexts(), ring = armour.filter((x) => /^Palesteel Ring/.test(x));
  check(armour.length > 3 && ring.every((x) => /metal stops the casting|needs STR/.test(x)), 'metal armour says that it stops the casting', ring);
  check(armour.filter((x) => /^Masterwork/.test(x)).every((x) => /reroll one natural 1/.test(x)), 'a quality says what it does', armour.slice(0, 4));
  await p.locator('.more-of[open] .good .quality').first().scrollIntoViewIfNeeded();
  await hold(p, 'reader armour');
  await p.locator('.more-of > summary', { hasText: 'Weapons' }).click();
  await p.locator('.more-of[open] .good', { hasText: 'Average damage' }).first().waitFor();
  const arms = (await p.locator('.more-of[open] .good .good-name').allInnerTexts()).filter((x) => !/needs|is Heavy|one already/.test(x));
  check(arms.length > 3 && arms.every((x) => /Average damage|Block|Nothing changes/.test(x)), 'every weapon tells its average damage', arms.filter((x) => !/Average damage/.test(x)).slice(0, 5));
  await hold(p, 'reader weapons');
  // Three Handaxes are one line.
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('tab', { name: /^Ready-made/ }).click();
  for (const n of await list(p)) {
    await p.locator('.heroes-list .hero-row button').filter({ hasText: n }).first().click();
    await p.waitForSelector('.record');
    const l = (await p.locator('.record section', { has: p.locator('.rec-band', { hasText: 'Weapons' }) }).locator('tbody tr .rec-item').allInnerTexts()).map((x) => x.replace(/ × \d+$/, ''));
    check(new Set(l).size === l.length, `${n}: no weapon stands there twice`, l);
    await p.evaluate(() => { location.hash = 'heroes'; });
    await p.waitForSelector('.heroes-list');
  }
  // A party: Initiative, and Levels that were chosen for the player.
  await p.getByRole('button', { name: /^Deal a party/ }).first().click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Level 1', exact: true }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.waitForSelector('.troop.big');
  check(/Against rivals, adds .*Against the wilds, the book adds neither/.test(await p.locator('.muster').innerText()), 'the Party Leader promises nothing against the wilds');
  const who = await p.locator('.troop.big > button > b').allInnerTexts();
  await foot(p).getByRole('button', { name: 'Into a battle' }).click();
  await p.getByRole('button', { name: 'Change: Level' }).click();
  await p.getByRole('dialog').locator('.levels button').nth(2).click();
  await p.waitForSelector('.sheet .raised li');
  const up = await words('.sheet .raised');
  check(who.every((x) => up.includes(x)) && /Level 1: \+\d+ Max HP/.test(up) && /roster stays as it is/.test(up), 'the briefing says who was raised, and what was chosen', up);
  await hold(p, 'reader raised');
  await p.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  check(/Raised to Level 3/.test(await words('.items .raised')), 'and so does the page behind it');
  await p.close();
}
/** The code of a finished Hero whose ancestry the dice made an Elf. */
async function elf(): Promise<string> {
  const d = await loadDb();
  for (let i = 0; i < 500; i++) { const m = R.rollHero(d, picker(i), 'own.elf', 0); if (m.draft.a.anc[0] === 'anc.elf' && m.draft.a['anc.item']) return toFile([seal({ id: 'roster-file', kind: 'roster', name: 'Elf', note: '', at: 0, done: true }, { v: 1, heroes: [R.setName(m, 'Elf of the Dice')], parties: [] }, 1)]); }
  throw new Error('No Elf was rolled.');
}
/** A roll that the player leaves: every bonus that goes is named, and comes back with the entry. Then a long name, and the coins of a party. */
async function rolls(c: BrowserContext): Promise<void> {
  where = `${browser} rolls`;
  const p = await open(c), gone = (): Promise<string> => p.locator('.put-back p').innerText({ timeout: 3000 }).catch(() => ''), box = (): Promise<string> => p.locator('.dice-said').first().innerText();
  await makeNew(p); await next(p);
  for (const [k, what] of [['anc', 'Random Ancestry Bonus'], ['bg', 'Random Background Bonus'], ['cls', 'Random Class Bonus']] as const) {
    await p.locator('.roll-it summary').click();
    await p.locator('.roll-it').getByRole('button', { name: /^Roll d/ }).click();
    await p.locator('.origins li.on').waitFor();
    // The name, and not the letter that stands in a shield until its picture is there.
    const got = await p.locator('.origins li.on b:not(.initial)').first().innerText(), other = (await p.locator('.origins li:not(.no) > button b:not(.initial)').allInnerTexts()).find((x) => x !== got)!, told = await box();
    await row(p, other).click(); await p.waitForTimeout(150);
    check((await p.locator('.origin-text > .said').innerText()).includes(what), `${k}: the opened entry names the bonus`, await p.locator('.origin-text').innerText().then((x) => x.slice(0, 200)));
    if (k === 'anc') await hold(p, 'rolls look');
    await take(p, other);
    check((await gone()).includes(what), `${k}: and so does the foot`, await gone());
    await hold(p, `rolls left ${k}`);
    await row(p, got).click(); await p.waitForTimeout(150);
    check(/The dice gave/.test(await p.locator('.origin-text').innerText()), `${k}: the rolled entry says that the bonus comes back`);
    await take(p, got);
    check(await box() === told, `${k}: and it does`, [told, await box()]);
    await next(p);
  }
  await forMe(p);
  await step(p, 'talents');
  if (await p.getByRole('button', { name: 'Roll d10' }).count()) await p.getByRole('button', { name: 'Roll d10' }).click();
  await step(p, 'pkg');
  await p.locator('.roll-it summary').click(); await p.locator('.roll-it').getByRole('button', { name: 'Roll d6' }).click();
  await p.locator('.dice-said', { hasText: '+4c' }).waitFor();
  const free = p.locator('.lines-of').first().locator('.opt-line:not(.no):not(.on) [role=radio]').first();
  if (await free.count()) {
    await free.click();
    check(/Random Starting Package Bonus \(\+4c\)/.test(await gone()), 'the coins of the package are named', await gone());
    await hold(p, 'rolls left pkg');
    await p.locator('.dice-said').getByRole('button', { name: /^Back to / }).click();
    check(/\+4c/.test(await box()), 'and come back');
  }
  // The numbers, and a long name.
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('button', { name: /^Deal a Hero/ }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Level 4', exact: true }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Paladin' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Begin another' }).click();
  await p.waitForSelector('.record');
  const card = await p.locator('.record').innerText();
  check(!/\d \+ (STR|DEX|INT|SPI)/.test(card), 'the record leaves no sum to the player', /.{20}\d \+ (STR|DEX|INT|SPI).{10}/.exec(card)?.[0]);
  check(/\b2d\d+/.test(await p.locator('.rec-dmg').first().innerText()) && /Martial Supremacy/.test(await p.locator('.rec-dmg').first().innerText()), 'the second die stands in the damage line', await p.locator('.rec-dmg').first().innerText());
  await step(p, 'powers');
  check(!/\d \+ (STR|DEX|INT|SPI)/.test(await p.locator('.maker-main').innerText()), 'nor does the choice of Powers');
  await hold(p, 'rolls powers');
  await step(p, 'record');
  await p.getByLabel('Name', { exact: true }).fill('Bartholomew Featherstonehaugh of Greymar');
  await foot(p).locator('.btn.main').click(); await p.waitForSelector('.record-more');
  const clear = (): Promise<number[]> => p.evaluate(() => { const h = document.querySelector('.run-head')!.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(document.querySelector('.run-head h1')!); const t = r.getBoundingClientRect(); return [t.top - h.top, h.bottom - t.bottom]; });
  check((await clear()).every((x) => x >= 4), 'a long name keeps clear of the edge and of the rule', await clear());
  check((await p.locator('.rec-field.name dd').innerText()).includes('Greymar'), 'and stands in full on the record');
  await hold(p, 'rolls long name');
  // A rolled Elf becomes a Dwarf: the quality goes, and the thing itself stays.
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('tab', { name: /^Your Heroes/ }).click();
  await p.getByRole('button', { name: 'Import Heroes' }).click();
  await p.locator('textarea.code').fill(await elf()); await p.getByRole('button', { name: 'Use this code' }).click();
  await p.waitForFunction(() => /Added 1 Hero/.test(document.querySelector('.said')?.textContent ?? ''));
  await p.locator('.heroes-list .hero-row button', { hasText: 'Elf of the Dice' }).first().click();
  await foot(p).getByRole('button', { name: 'Edit' }).click(); await step(p, 'anc');
  await row(p, 'Dwarf').click(); await p.waitForTimeout(150);
  const says = await p.locator('.origin-text > .said').innerText();
  check(/the Elven quality of the /.test(says) && /gives up the Random Ancestry Bonus \(the Elven quality of the [^)]+\)/.test(says), 'only the quality is given up', says);
  await hold(p, 'rolls elf');
  // Where the coins of a party went.
  await p.evaluate(() => { location.hash = 'heroes'; });
  await p.getByRole('button', { name: /^Deal a party/ }).first().click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.waitForSelector('.troop.big');
  const page = await p.locator('.muster').innerText(), [left, pool] = /(\d+)\s*c?\s*of\s*(\d+)\s*c?\s*left/.exec(page)!.slice(1).map(Number), paid = (await p.locator('.goods .good-name').allInnerTexts()).flatMap((x) => [...x.matchAll(/\((\d+)c\)/g)].map((y) => Number(y[1]))).reduce((a, b) => a + b, 0);
  check(left + paid === pool, 'what is left and what was paid make the pool', [left, paid, pool]);
  await p.locator('.goods').first().scrollIntoViewIfNeeded();
  await hold(p, 'rolls party');
  const who = p.locator('.goods .good', { hasText: 'On their own record' });
  if (await who.count()) {
    await who.first().locator('.btn').click();
    await p.waitForSelector('.sheet .purse'); await hold(p, 'rolls party market');
    await p.getByRole('button', { name: /^Change the purchases of/ }).click();
    if (await p.getByRole('dialog').getByRole('button', { name: 'Begin another' }).count()) await p.getByRole('dialog').getByRole('button', { name: 'Begin another' }).click();
    await p.locator('.maker-main.at-gear').waitFor();
    check(await p.getByRole('button', { name: /^Give back/ }).count() > 0, 'and the record gives the coins back');
  }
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
/** IndexedDB does not answer at the first start, and does at the second: the Heroes of the first day are still there. */
async function slow(c: BrowserContext): Promise<void> {
  where = `${browser} slow start`;
  // Each start has a page of its own. A script that writes to localStorage before the page is there makes Chromium lose all of it now and then, on an empty page too.
  let p = await open(c, '#heroes', () => { IDBFactory.prototype.open = () => { throw new Error('not today'); }; });
  await p.getByRole('button', { name: /^Deal a party/ }).first().click();
  await p.getByRole('dialog').getByRole('button', { name: 'Deal', exact: true }).click();
  await p.waitForSelector('.troop.big');
  const who = await p.locator('.troop.big > button > b').allInnerTexts();
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.endsWith('m/roster')));
  await p.close(); p = await open(c);
  await p.waitForFunction((n) => (document.querySelector('[role=tab]')?.textContent ?? '').endsWith(String(n)), who.length);
  check(await p.evaluate(() => !Object.keys(localStorage).some((k) => k.endsWith('m/roster'))), 'and they have moved to IndexedDB');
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
    // --only=reader runs one part, while it is being worked on.
    const only = given('only');
    if (only === 'reader') { await run(390, 844, reader); await run(1440, 900, reader); continue; }
    if (only === 'slow') { for (let i = 0; i < 25; i++) await run(390, 844, slow); continue; }
    if (only === 'rolls') { await run(390, 844, rolls); await run(1440, 900, rolls); continue; }
    for (const [w, h] of SIZES) await run(w, h, pages);
    await run(360, 640, rolls);
    await run(1440, 900, rolls);
    await run(390, 844, reader);
    await run(1440, 900, reader);
    await run(390, 844, classes);
    await run(1440, 900, byHand);
    await run(390, 844, party);
    await run(1440, 900, party);
    await run(390, 844, joins);
    await run(390, 844, slow);
  } finally { await b.close(); }
  console.log(`${browser}: ${good - n} checks held, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
console.log(bad ? `${bad} failed` : 'The Heroes hold.');
process.exit(bad ? 1 : 0);
