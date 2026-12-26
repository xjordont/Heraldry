// What an independent reader of the campaigns had to look up, by taps, from the built file: the terms on the map, a dead Hero whom a sale can bring back, the
// Hirelings, a list that knows what has just been played, and the report of a draw between rivals. Two adventures against the wilds, and one against rivals.
// node tests/e2e/campaign-ways.ts [--shots folder] [--size 1440x900] [--browser chromium] [--file path]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import { launch, type BrowserName } from '../../tools/browsers.ts';
import { audit } from './audit.ts';

const flag = (n: string, d = ''): string => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const [width, height] = flag('size', '1440x900').split('x').map(Number), shots = flag('shots'), url = pathToFileURL(resolve(flag('file', 'dist/heraldry.html'))).href;
const bad: string[] = [];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await launch(flag('browser', 'chromium') as BrowserName), page: Page = await (await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => bad.push(`error: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') bad.push(`console: ${m.text()}`); });
const settle = (ms = 300): Promise<void> => page.waitForTimeout(ms), hs = <T,>(js: string): Promise<T> => page.evaluate(js) as Promise<T>, at = (): Promise<string> => hs('__hs.camp.place()');
const check = (ok: unknown, why: string): void => { if (!ok) bad.push(why); };
let n = 0;
async function see(name: string, whole = false): Promise<void> {
  await settle();
  const a = await audit(page), l = Object.entries(a).filter(([, v]) => (Array.isArray(v) ? v.length : v)).map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 300)}`);
  if (l.length) bad.push(`${name}: ${l.join('; ')}`);
  if (!shots) return;
  const file = `${shots}/${width}-${String(++n).padStart(2, '0')}-${name}`;
  await page.screenshot({ path: `${file}.png` });
  if (whole) for (let i = 1; i < 6; i++) { if (!await page.evaluate(() => { const s = [...document.querySelectorAll('.scroll')].filter((x) => x.scrollHeight > x.clientHeight + 40).at(-1); if (!s) return false; const was = s.scrollTop; s.scrollTop += s.clientHeight - 60; return s.scrollTop > was; })) break; await settle(); await page.screenshot({ path: `${file}-${i}.png` }); }
}
const words = (sel = 'body'): Promise<string> => page.locator(sel).last().innerText();
const foot = async (name: string | RegExp): Promise<void> => { await page.locator('.page-foot').getByRole('button', { name, exact: typeof name === 'string' }).click(); await settle(); };
async function start(mode: 'solo' | 'rival'): Promise<void> {
  await hs("location.hash = '#campaign'"); await settle(500);
  await foot('New campaign');
  if (mode === 'rival') await page.getByRole('radio', { name: 'A rival party' }).or(page.getByRole('button', { name: 'A rival party' })).first().click();
  await foot('Choose for me'); await foot('Begin'); await page.waitForFunction('__hs.camp.place()', undefined, { timeout: 60_000 }); await hs('__hs.camp.settled()');
}
async function brief(name: string, rival = false): Promise<void> {
  await settle(700);
  const on = page.locator('.page-foot').getByRole('button', { name: /^(On the road|To the battle)$/ }); if (await on.count()) { await on.click(); await settle(); }
  for (let i = 0; i < 40 && (await at()) !== 'brief'; i++) {
    if ((await at()) === 'wait') { await hs('__hs.camp.settled()'); await settle(); continue; }
    await foot('Choose for me'); if ((await at()) === 'road') await page.locator('.page-foot .btn.main').click(); await settle();
  }
  const t = await words();
  check(/Secondary Objective/i.test(t), `${name}: the briefing says nothing of the Secondary Objective`);
  check(rival || /counts as completed|MAJOR VICTORY|Major Victory/.test(t), `${name}: the briefing does not say what a Major Victory needs`);
  await see(`${name}-brief`, true);
  await foot('Begin'); await page.waitForFunction('__hs.camp.place() === "battle" && __hs.now()', undefined, { timeout: 60_000 }); await hs('__hs.wait()'); await see(`${name}-battle`);
  // The name in the Objectives opens the card of the Secondary Objective.
  if (!await page.locator('.goal-name').first().isVisible().catch(() => false)) { await page.getByRole('button', { name: /Objectives/ }).first().click(); await settle(); }
  await see(`${name}-goals`, true);
  await page.locator('.goal-name').last().click(); await see(`${name}-second`);
  check(/Setup/i.test(await words()), `${name}: the name of the Secondary Objective opens no card`);
  await page.keyboard.press('Escape'); await settle(); await page.keyboard.press('Escape'); await settle();
}
async function over(name: string, end: string): Promise<void> {
  await hs('__hs.auto(6)'); await hs('__hs.wait()');
  check((await hs(`__hs.camp.end(${JSON.stringify(end)})`)) === null, `${name}: the battle did not end`);
  await page.waitForFunction('__hs.now()?.over', undefined, { timeout: 30_000 }); await see(`${name}-report`);
}
async function toTown(name: string): Promise<void> {
  await page.getByRole('button', { name: 'To the Aftermath' }).last().click(); await settle(); await hs('__hs.camp.settled()');
  for (let i = 0; i < 25 && (await at()) !== 'town'; i++) { const f = page.locator('.page-foot'), b = f.getByRole('button', { name: 'To Town' }); if (await b.count()) await b.click(); else if (await f.getByRole('button', { name: 'Choose for me' }).count()) { await foot('Choose for me'); if (await f.getByRole('button', { name: 'Choose for me' }).count() && await f.locator('.btn.main:not([disabled])').count()) await f.locator('.btn.main').last().click(); } else await f.locator('.btn.main').click(); await hs('__hs.camp.settled()'); await settle(); }
  check((await at()) === 'town', `${name}: no Town`); await see(`${name}-town`, true);
}
const place = async (x: string): Promise<void> => { await page.locator('.places button', { hasText: x }).click(); await settle(); };
try {
  await page.goto(url); await page.waitForFunction('window.__hs?.camp');
  await start('solo'); await brief('one'); await over('one', '{"wounds":{"0":3,"1":1},"injuries":{"1":7},"coins":[["The primary objective",2]]}'); await toTown('one');
  await place('The Chapel'); await see('chapel', true);
  const dead = await hs<number>('__hs.camp.state().parties[0].dead.length'); check(dead === 1, 'nobody died');
  await foot('Back to Town'); await place('Hirelings'); await see('hirelings', true); await foot('Back to Town');
  // The list has to know of it without a reload.
  await hs("location.hash = '#campaign'"); await settle(700); const l = await words(); await see('list'); console.log(l.replace(/\n+/g, ' | ').slice(0, 300));
  await page.goBack(); await settle(600);
  const told = /gives up what they have in use|Even if everything|which is enough|Bring back /.test(await words()); await see('usual-before');
  await foot('Do the usual'); await hs('__hs.camp.settled()'); await settle(1500); await see('usual');
  check(await hs<number>('__hs.camp.state().parties[0].dead.length') === 0 || told, 'the usual leaves a Hero dead whom a sale could bring back');
  if (await page.locator('.page-foot').getByRole('button', { name: 'Leave Town' }).count()) await foot('Leave Town');
  await hs('__hs.camp.settled()'); await settle(500); if (await page.locator('.sheet').count()) { await see('leaving'); await page.locator('.sheet .btn.main').last().click(); await hs('__hs.camp.settled()'); await settle(); }
  await see('hub'); await brief('two'); await over('two', '{"injuries":{"1":7},"coins":[["The primary objective",90]]}'); await toTown('two');
} catch (e) { bad.push((e as Error).message.slice(0, 600)); if (shots) await page.screenshot({ path: `${shots}/${width}-stopped.png` }); }
try {
  await page.goto(url); await page.waitForFunction('window.__hs?.camp');
  await start('rival'); await brief('rival', true); await over('rival', '{"winner":-1,"grade":"draw","coins":[],"rivals":{"coins":3}}');
  const t = await words(); check(!/Neither came out ahead/.test(t), 'the report of a draw contradicts itself'); console.log(t.replace(/\n+/g, ' | ').slice(0, 900));
  await toTown('rival');
} catch (e) { bad.push((e as Error).message.slice(0, 600)); if (shots) await page.screenshot({ path: `${shots}/${width}-stopped-rival.png` }); }
await browser.close();
for (const x of bad) console.log(`FAIL ${x}`);
console.log(bad.length ? `${bad.length} wrong` : 'All right');
process.exit(bad.length ? 1 : 0);
