// A campaign by taps, from the built file: a party is dealt, one adventure is played (the battle is ended by the hidden hook), its Aftermath
// is read, the page is loaded again in every place, and the party leaves Town. Every page is measured as in shell.ts.
// node tests/e2e/campaign.ts [--shots folder] [--size 390x844] [--browser chromium] [--file path] [--mode solo|rival]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import { launch, type BrowserName } from '../../tools/browsers.ts';
import { audit } from './audit.ts';

const flag = (n: string, d = ''): string => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const [width, height] = flag('size', '390x844').split('x').map(Number), shots = flag('shots'), mode = flag('mode', 'solo'), file = resolve(flag('file', 'dist/heraldry.html')), url = pathToFileURL(file).href;
const bad: string[] = [], errors: string[] = [];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await launch(flag('browser', 'chromium') as BrowserName), page: Page = await (await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const settle = (): Promise<void> => page.waitForTimeout(260), hs = <T,>(js: string): Promise<T> => page.evaluate(js) as Promise<T>, at = (): Promise<string> => hs('__hs.camp.place()');
const must = (ok: unknown, why: string): void => { if (!ok) throw new Error(why); };
let n = 0;
async function see(name: string): Promise<void> {
  await settle();
  const a = await audit(page), l = Object.entries(a).filter(([, v]) => (Array.isArray(v) ? v.length : v)).map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 260)}`);
  if (l.length) bad.push(`${name}: ${l.join('; ')}`);
  if (!shots) return;
  n++;
  await page.screenshot({ path: `${shots}/${width}-${String(n).padStart(2, '0')}-${name}.png` });
  // The rest of a long page, once more, from its end.
  if (await page.evaluate(() => { const s = [...document.querySelectorAll('.scroll')].at(-1); if (!s) return false; const more = s.scrollHeight > s.clientHeight + 200; if (more) s.scrollTo(0, 1e6); return more; })) { await settle(); await page.screenshot({ path: `${shots}/${width}-${String(n).padStart(2, '0')}-${name}-end.png` }); await page.evaluate(() => [...document.querySelectorAll('.scroll')].at(-1)!.scrollTo(0, 0)); }
}
const tap = async (name: string | RegExp): Promise<void> => { await page.getByRole('button', { name, exact: typeof name === 'string' }).last().click(); await settle(); };
const foot = async (name: string | RegExp): Promise<void> => { await page.locator('.page-foot').getByRole('button', { name, exact: typeof name === 'string' }).click(); await settle(); };
const pages = async (): Promise<void> => { await hs('__hs.camp.kept()'); await page.reload(); await page.waitForFunction('window.__hs?.camp?.place()', undefined, { timeout: 60_000 }); await settle(); };
/** Whatever is asked before the battle, answered with Choose for me. */
async function toBattle(): Promise<void> {
  for (let i = 0; i < 40 && (await at()) !== 'brief'; i++) {
    if ((await at()) === 'wait') { await hs('__hs.camp.settled()'); await settle(); continue; }
    if (i < 3) await see(`road-${i + 1}`);
    await foot('Choose for me');
    if ((await at()) === 'road') await page.locator('.page-foot .btn.main').click();
    await settle();
  }
  must((await at()) === 'brief', `No briefing, but ${await at()}`);
}
try {
  await page.goto(url); await page.waitForFunction('window.__hs?.camp');
  await tap(/^Campaign/); await see('list-empty');
  await foot('New campaign');
  if (mode === 'rival') await page.getByRole('radio', { name: 'A rival party' }).or(page.getByRole('button', { name: 'A rival party' })).first().click();
  await foot('Choose for me'); await see('new');
  await foot('Begin'); await page.waitForFunction('__hs.camp.place()', undefined, { timeout: 60_000 }); await hs('__hs.camp.settled()');
  must((await hs<number>('__hs.camp.state().parties[0].heroes.length')) === (mode === 'rival' ? 4 : 3), 'The party is not complete');
  await see('hub');
  await page.locator('.troop button').first().click(); await see('hero'); await tap(/^Back/);
  await foot(/^(On the road|To the battle)$/); await toBattle();
  await see('brief');
  if (mode === 'rival') must((await page.locator('.muster').last().innerText()).toLowerCase().includes('if it is a tie'), 'The briefing against rivals leaves out the Tiebreaker');
  await foot('Begin'); await page.waitForFunction('__hs.camp.place() === "battle" && __hs.now()', undefined, { timeout: 60_000 }); await see('battle');
  // A reload in the middle of the battle goes back into it.
  await hs('__hs.auto(3)'); await hs('__hs.wait()'); const turn = await hs<number>('__hs.state().turnNo');
  await hs('__hs.camp.kept()'); await page.reload(); await page.waitForFunction('window.__hs?.camp?.place() === "battle" && __hs.now()', undefined, { timeout: 60_000 }); await hs('__hs.wait()');
  must((await hs<number>('__hs.state().turnNo')) === turn, 'The battle did not come back as it was');
  must((await hs('__hs.camp.end(\'{"wounds":{"0":1},"injuries":{"0":7},"coins":[["The primary objective",180],["Monsters defeated",5]]}\')')) === null, 'The battle could not be ended');
  await page.waitForFunction('__hs.now()?.over', undefined, { timeout: 30_000 }); await settle(); await see('report');
  await tap('To the Aftermath'); await hs('__hs.camp.settled()');
  must((await at()) === 'home', `No Aftermath, but ${await at()}`);
  await see('aftermath'); await pages(); must((await at()) === 'home', 'The Aftermath is lost after a reload');
  for (let i = 0; i < 20 && !(await page.locator('.page-foot').getByRole('button', { name: 'To Town' }).count()); i++) { await hs('__hs.camp.settled()'); await settle(); if (await page.locator('.page-foot').getByRole('button', { name: 'Choose for me' }).count()) { await foot('Choose for me'); if (await page.locator('.page-foot .btn.main').count()) await page.locator('.page-foot .btn.main').click(); } }
  await see('aftermath-done'); await foot('To Town'); await hs('__hs.camp.settled()'); await settle();
  must((await at()) === 'town', `No Town, but ${await at()}`);
  await see('town'); await pages(); must((await at()) === 'town', 'The Town Phase is lost after a reload');
  // A Town Phase by taps: a purchase for one Hero, a Component, and a Level that is chosen by hand. tests/e2e/town.ts goes through every other page.
  const party = <T,>(js: string): Promise<T> => hs(`(() => { const p = __hs.camp.state().parties[0]; return ${js}; })()`), place = async (name: string): Promise<void> => { await page.locator('.places button', { hasText: name }).click(); await settle(); };
  const lvl = (): Promise<number> => party('p.heroes.reduce((n, m) => n + m.hero.lvl, 0)'), had = await lvl(), purse = await party<number>('p.coins'), things = await party<number>('p.heroes[0].hero.items.reduce((n, i) => n + i.q, 0)');
  await place('The Grand Hall'); await see('town-hall'); await tap('Buy'); await see('town-shop'); await page.getByRole('button', { name: /^Buy .* coins, for / }).first().click(); await settle();
  must((await party<number>('p.coins')) < purse && (await party<number>('p.heroes[0].hero.items.reduce((n, i) => n + i.q, 0)')) === things + 1, 'The purchase did not reach the Hero');
  await foot('Back to Town'); await place('The Stronghold'); await tap(/^Build The Vault$/); must((await party<string>('p.comps[0]')) === 'comp.the-vault', 'The Component does not stand'); await see('town-built');
  await foot('Back to Town'); await place('The Training Grounds'); await page.locator('.act', { hasText: 'Train' }).first().locator('.hero-row button').first().click(); await see('town-level');
  must((await lvl()) === had, 'A Level was paid for before it was chosen');
  await page.locator('.asking .opt-line:not(.no) .line-head > button').first().click(); await settle(); if (await page.locator('.page-foot').getByRole('button', { name: 'Choose for me' }).count()) await foot('Choose for me'); await foot(/^Do it/);
  must((await lvl()) === had + 1, 'Nobody gained a Level');
  await foot('Back to Town'); await place('Equipment'); await see('gear'); await page.locator('.sheet .gear').first().click(); await see('gear-item'); await page.getByRole('button', { name: 'Back', exact: true }).last().click(); await settle(); await tap('Done');
  must((await hs<string>('__hs.camp.ask().at')) === 'town.act', 'The Town could not be left alone');
  await page.goto(`${url}#/campaign`); await see('list');
  await tap(/^Open /); await see('hub-later');
  await tap('Open: The ledger'); await see('ledger'); await tap(/^Back/);
  await foot('To Town'); await foot('Leave Town'); if (await page.locator('.sheet').count()) await page.locator('.sheet').getByRole('button', { name: 'Leave Town', exact: true }).click(); await hs('__hs.camp.settled()'); await settle();
  must((await hs<number>('__hs.camp.state().n')) === 2, 'The next adventure did not begin');
  // The end of a campaign: everybody falls, and nobody is brought back.
  if (mode === 'solo') {
    for (let round = 0; round < 3 && (await at()) !== 'over'; round++) {
      for (let i = 0; i < 60 && (await at()) !== 'brief' && (await at()) !== 'over'; i++) { if ((await at()) === 'make') { await see('make'); await page.getByRole('button', { name: 'Step by step' }).or(page.getByRole('radio', { name: 'Step by step' })).first().click(); await see('make-steps'); } await hs('__hs.camp.choose()'); await settle(); }
      if ((await at()) !== 'brief') break;
      await foot('Begin'); await page.waitForFunction('__hs.camp.place() === "battle" && __hs.now()', undefined, { timeout: 60_000 });
      await hs('__hs.camp.end(\'{"dead":[0,1,2,3],"grade":"catastrophe","winner":-1,"coins":[]}\')'); await page.waitForFunction('__hs.now()?.over', undefined, { timeout: 30_000 }); await tap('To the Aftermath');
      if (!round) await see('aftermath-dead');
      await foot(/^(To Town|How it ended)$/); await settle();
      if ((await at()) === 'town') { if (!round) await see('town-after-deaths'); await hs('__hs.camp.say(\'"end"\')'); await settle(); }
    }
    must((await at()) === 'over', `The campaign did not end, but ${await at()}`);
    await see('end');
  }
  // On to the end of the race, with rich battles: the Stronghold grows, and somebody has Triumph.
  if (mode === 'rival') {
    let grown = 0;
    for (let i = 0; i < 900 && (await at()) !== 'over'; i++) {
      const p = await at(), rooms = await hs<number>('__hs.camp.state().parties[0].comps.length');
      if (rooms >= 3 && !grown) { grown = 1; await page.goto(`${url}#/campaign/${await hs<string>('__hs.camp.id()')}`); await see('hub-grown'); await page.getByRole('button', { name: /Hero record/ }).last().click(); await see('hero-rival'); }
      if (p === 'wait') { await hs('__hs.camp.settled()'); continue; }
      if (p === 'home') { if (!(await hs('__hs.camp.read()'))) await hs('__hs.camp.choose()'); continue; }
      if (p === 'brief' || p === 'battle') { must((await hs(`__hs.camp.quick('{"coins":[["The primary objective",${rooms < 4 ? 180 : 320}]]}')`)) === null, 'The battle was not taken back'); continue; }
      await hs('__hs.camp.choose()');
    }
    must((await at()) === 'over', 'Nobody has Triumph');
    await page.goto(`${url}#/campaign/${await hs<string>('__hs.camp.id()')}/go`); await see('end');
    await hs('__hs.camp.kept()'); await page.reload(); await page.waitForFunction('window.__hs?.camp?.place() === "over"', undefined, { timeout: 60_000 });
  }
  // Out as a code, away, and in again.
  if (mode === 'solo') {
    await page.goto(`${url}#/campaign`); await settle(); await page.locator('.camp-list').getByRole('button', { name: /^Export / }).first().click(); await page.waitForSelector('.sheet textarea'); await see('export');
    const code = await page.locator('.sheet textarea').inputValue(); await page.keyboard.press('Escape'); await settle();
    await page.locator('.camp-list').getByRole('button', { name: /^Delete / }).first().click(); await settle(); await page.locator('.sheet').getByRole('button', { name: 'Delete', exact: true }).click(); await page.waitForFunction("!document.querySelector('.camp-list')");
    await tap('Import a campaign'); await page.locator('.sheet textarea').fill(code); await tap('Use this code'); await page.waitForSelector('.camp-list'); await see('import');
    await page.locator('.camp-list').getByRole('button', { name: /^Open / }).first().click(); await page.waitForFunction('__hs.camp.place() === "over"');
  }
  // Heroes by hand: dealt by class, then step by step with a die of the book.
  if (mode === 'solo') {
    await page.goto(`${url}#/campaign/new`); await settle();
    await page.getByRole('radio', { name: 'Create each Hero' }).or(page.getByRole('button', { name: 'Create each Hero' })).first().click();
    await foot('Begin'); await page.waitForFunction('__hs.camp.place() === "make"', undefined, { timeout: 60_000 }); await see('make');
    await tap('Change: Class'); await see('make-class'); await page.locator('.sheet').getByRole('radio', { name: /^Wizard/ }).click(); await settle(); await foot('Sign on');
    must((await hs<string>('__hs.camp.state().parties[0].heroes[0].hero.cls')) === 'cls.wizard', 'The Wizard did not sign on');
    await page.getByRole('radio', { name: 'Step by step' }).or(page.getByRole('button', { name: 'Step by step' })).first().click(); await settle(); await see('make-steps');
    await tap(/^Roll the d10/); must((await hs<number[]>('__hs.camp.ask().draft.dice.anc'))?.length, 'The ancestry was not rolled'); await see('make-rolled');
    await foot('Choose for me'); await see('make-ready'); await foot('Sign on');
    must((await hs<number>('__hs.camp.state().parties[0].heroes.length')) === 2, 'The second Hero did not sign on');
    await foot('Deal the rest'); must((await hs<string>('__hs.camp.state().phase')) === 'expedition', 'The party is not complete');
  }
} catch (e) { bad.push(`STOPPED: ${(e as Error).message.split('\n')[0]} at ${await page.evaluate(() => location.hash).catch(() => '')}`); if (shots) await page.screenshot({ path: `${shots}/${width}-stopped.png` }).catch(() => {}); }
await browser.close();
for (const e of errors) bad.push(`Error on the page: ${e}`);
console.log(bad.length ? bad.join('\n') : `A ${mode} campaign at ${width} x ${height}: every step works, and every page fits.`);
process.exit(bad.length ? 1 : 0);
