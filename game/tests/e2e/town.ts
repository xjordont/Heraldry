// The Town Phase and the Triumph Finale by taps, from the built file: the usual round, one step back, a purchase, a Component, a level-up by hand, care, and
// every other page behind them, each measured as in shell.ts. The adventures before it are ended by the hidden hook.
// node tests/e2e/town.ts [--shots folder] [--size 390x844] [--browser chromium] [--file path] [--mode solo|rival] [--part town|people|late]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import { launch, type BrowserName } from '../../tools/browsers.ts';
import { fromFile, seal, toFile, unseal } from '../../src/save/codec.ts';
import { audit } from './audit.ts';

const flag = (n: string, d = ''): string => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const [width, height] = flag('size', '390x844').split('x').map(Number), shots = flag('shots'), mode = flag('mode', 'solo'), part = flag('part'), url = pathToFileURL(resolve(flag('file', 'dist/heraldry.html'))).href;
const bad: string[] = [], errors: string[] = [], times: string[] = [];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await launch(flag('browser', 'chromium') as BrowserName), page: Page = await (await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.setDefaultTimeout(15_000);
const settle = (): Promise<void> => page.waitForTimeout(260), hs = <T,>(js: string): Promise<T> => page.evaluate(js) as Promise<T>, at = (): Promise<string> => hs('__hs.camp.place()');
const must = (ok: unknown, why: string): void => { if (!ok) throw new Error(why); };
let n = 0;
async function see(name: string): Promise<void> {
  await settle();
  const a = await audit(page), l = Object.entries(a).filter(([, v]) => (Array.isArray(v) ? v.length : v)).map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 260)}`), text = await page.evaluate(() => document.body.innerText);
  if (l.length) bad.push(`${name}: ${l.join('; ')}`);
  for (const w of text.match(/undefined|NaN|\[object|\*\*|[\u2014\u2018\u2019\u201c\u201d\u2026]/g) ?? []) bad.push(`${name}: the page says ${JSON.stringify(w)}`);
  if (!shots) return;
  n++;
  await page.screenshot({ path: `${shots}/${mode}-${width}-${String(n).padStart(2, '0')}-${name}.png` });
  if (await page.evaluate(() => { const s = [...document.querySelectorAll('.scroll')].at(-1); if (!s) return false; const more = s.scrollHeight > s.clientHeight + 200; if (more) s.scrollTo(0, 1e6); return more; })) { await settle(); await page.screenshot({ path: `${shots}/${mode}-${width}-${String(n).padStart(2, '0')}-${name}-end.png` }); await page.evaluate(() => [...document.querySelectorAll('.scroll')].at(-1)!.scrollTo(0, 0)); }
}
let taps = 0;
const press = async (l: ReturnType<Page['locator']>): Promise<void> => { await l.click(); taps++; await settle(); };
const tap = (name: string | RegExp): Promise<void> => press(page.getByRole('button', { name, exact: typeof name === 'string' }).last()), foot = (name: string | RegExp): Promise<void> => press(page.locator('.page-foot').getByRole('button', { name, exact: typeof name === 'string' }));
const place = (name: string): Promise<void> => press(page.locator('.places button', { hasText: name })), shut = async (): Promise<void> => { await page.keyboard.press('Escape'); await settle(); };
const us = <T,>(js: string): Promise<T> => hs(`(() => { const c = __hs.camp.state(), p = c.parties[0]; return ${js}; })()`);
/** The plan of the usual round is reckoned in the background. */
const planned = async (): Promise<void> => { const t = Date.now(); await page.waitForFunction("document.querySelector('.town-round') && !document.querySelector('.usual.thinking')", undefined, { timeout: 60_000 }); times.push(`${Date.now() - t} ms`); };
/** Through everything that is asked, until the party stands here. */
async function until(where: string, end = '{}'): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const p = await at();
    if (p === where && (p !== 'town' || (await hs('__hs.camp.ask().at')) === 'town.act')) return;
    if (p === 'over') throw new Error('The campaign is over');
    if (p === 'wait') { await hs('__hs.camp.settled()'); continue; }
    if (p === 'home') { if (!(await hs('__hs.camp.read()'))) await hs('__hs.camp.choose()'); continue; }
    if (p === 'brief' || p === 'battle') { must((await hs(`__hs.camp.quick(${JSON.stringify(end)})`)) === null, 'The battle was not taken back'); continue; }
    await hs('__hs.camp.choose()');
  }
  throw new Error(`No ${where}, but ${await at()}`);
}
const start = async (o: object): Promise<void> => { await page.goto(`${url}#/campaign`); await settle(); await hs(`__hs.camp.start(${JSON.stringify(JSON.stringify({ mode, seed: 11, name: 'Quiet Bell', size: 3, ...o }))})`); await hs('__hs.camp.settled()'); };
const front = async (): Promise<void> => { await page.goto(`${url}#/campaign/${await hs<string>('__hs.camp.id()')}/go`); await settle(); };
try {
  await page.goto(url); await page.waitForFunction('window.__hs?.camp');
  if (!part || part === 'town') {
    await start({}); await until('town', '{"wounds":{"0":1},"injuries":{"0":7},"coins":[["The primary objective",300]]}'); await front(); await planned(); await see('town');
    // The way out says what is left undone.
    await foot('Leave Town'); must(/Component/.test(await page.locator('.sheet .undone').innerText()), 'The way out does not name the Component'); await see('leave'); await tap('Stay'); await planned();
    // The usual round: one press does it, one press takes it back, and a line can be struck out.
    // Three trainings take every Town action of this party. Without them, the round goes on to a Component.
    for (let i = 0; i < 6; i++) { const l = page.locator('.usual [role=switch][aria-checked=true]', { hasText: /^Train/ }); if (!(await l.count())) break; await press(l.first()); await planned(); }
    const had = await us<number>('p.coins');
    await foot('Do the usual'); await planned(); await see('usual-done');
    must((await us<number>('p.coins')) < had && (await us<number>('p.comps.length')) === 1, 'The usual round did nothing');
    await tap('Take back'); must((await us<number>('p.coins')) === had, 'The usual round was not taken back'); await planned();
    await press(page.locator('.usual [role=switch]', { hasText: /^Build / })); await planned(); must(await page.locator('.usual .off').count(), 'Nothing was struck out'); await see('struck');
    // A purchase: for one Hero, with one press.
    await place('The Grand Hall'); await see('hall'); await tap('Buy'); await see('shop');
    await press(page.getByRole('radio').filter({ has: page.locator('.face') }).nth(1)); const coins = await us<number>('p.coins'), things = await us<number>('p.heroes[1].hero.items.reduce((n, i) => n + i.q, 0)');
    await press(page.getByRole('button', { name: /^Buy .* coins, for / }).first()); await see('bought');
    must((await us<number>('p.coins')) < coins && (await us<number>('p.heroes[1].hero.items.reduce((n, i) => n + i.q, 0)')) === things + 1, 'The purchase did not reach the Hero');
    await press(page.locator('summary', { hasText: /^Armour/ })); await see('shop-armour');
    await press(page.getByRole('tab', { name: 'Sell' })); await see('sell'); const before = await us<number>('p.coins'); await press(page.getByRole('button', { name: /^Sell .* coins$/ }).first()); must((await us<number>('p.coins')) >= before, 'Nothing was sold');
    await foot('Two at 70%'); await see('fence'); await press(page.locator('.choice button[role=checkbox]').first()); await see('fence-ready'); for (let i = 0; i < 3; i++) { await page.goBack(); await settle(); }
    await place('The Grand Hall'); await tap('Choose an item'); await see('commission'); await press(page.locator('.choice:not(.no) button[role=radio]').first()); await foot(/^Do it/); must(await us('!!p.x.commission'), 'Nothing was commissioned'); await see('hall-after'); await foot('Back to Town');
    // Care for the wounded, with one press.
    await place('The Chapel'); await see('chapel'); await press(page.locator('.act', { hasText: "Chirurgeon's Care" }).locator('.hero-row button').first()); must((await us<number>('p.heroes[0].hero.wounds')) === 0, 'The Wound is still there'); await foot('Back to Town');
    // A Component.
    await place('The Stronghold'); await see('stronghold'); await tap(/^Build The Arcanum$/); must((await us<string>('p.comps[0]')) === 'comp.the-arcanum', 'The Arcanum does not stand'); await see('built'); await foot('Back to Town');
    // A Level by hand: every choice has its card, and the game may choose the rest.
    await place('The Training Grounds'); await see('training'); await press(page.locator('.act', { hasText: 'Train' }).first().locator('.hero-row button').first()); await see('level');
    const opt = page.locator('.asking .opt-line:not(.no) .line-head > button').first(); await press(opt); await see('level-more'); await foot('Choose for me').catch(() => {}); await see('level-ready'); await foot(/^Do it/);
    must((await us<number>('p.heroes.reduce((n, m) => n + m.hero.lvl, 0)')) === 4, 'Nobody gained a Level'); await see('level-done'); await foot('Back to Town');
    for (const [name, k] of [['The Arcane Spire', 'spire'], ['The Ironworks', 'ironworks'], ['The Guild of Keys', 'keys'], ['Hirelings', 'hirelings'], ['Heroes', 'heroes']]) { await place(name); await see(k); await foot('Back to Town'); }
    await place('Heroes'); await press(page.getByRole('button', { name: /^Retire / }).first()); await see('retire'); await tap('Keep them'); await foot('Back to Town');
    await place('Equipment'); await see('gear'); await press(page.locator('.sheet .gear').first()); await see('gear-item'); await shut(); await shut();
    await planned(); await foot('Leave Town'); if (await page.locator('.sheet').count()) await press(page.locator('.sheet').getByRole('button', { name: 'Leave Town', exact: true })); await hs('__hs.camp.settled()');
    must((await us<number>('c.n')) === 2, 'The next adventure did not begin');
    // The second Town Phase, as a routine: how many taps, from the first look to the road?
    await until('town', '{"dead":[2],"coins":[["The primary objective",60]]}'); await front(); await planned(); await see('second'); await place('The Chapel'); await see('dead'); await foot('Back to Town'); await planned(); taps = 0;
    if (await page.locator('.page-foot').getByRole('button', { name: 'Do the usual' }).count()) await foot('Do the usual');
    await foot('Leave Town'); if (await page.locator('.sheet').count()) await press(page.locator('.sheet').getByRole('button', { name: 'Leave Town', exact: true })); await hs('__hs.camp.settled()');
    must((await us<number>('c.n')) === 3 && taps <= 4, `A routine Town Phase took ${taps} taps`);
  }
  if (!part || part === 'people') {
    // A save with a Veteran, a Hireling, finds, and a Hero of Level 10, brought in as a player would: everything here is free, and can be taken back.
    await start({ seed: 12 }); await until('town', '{"coins":[["The primary objective",300]]}'); await hs('__hs.camp.kept()');
    await page.goto(`${url}#/campaign`); await settle(); await page.locator('.camp-list').getByRole('button', { name: /^Export / }).first().click(); await page.waitForSelector('.sheet textarea');
    const [rec] = await fromFile(await page.locator('.sheet textarea').inputValue()), x = unseal<{ c: any }>(rec); if (!('data' in x)) throw new Error('The save cannot be read');
    const p = x.data.c.parties[0], find = { ent: 'gear.lantern', name: 'Silver Idol' };
    p.vets = [{ id: 'v1', name: 'Old Marrow', cls: 'cls.fighter', made: 0 }]; p.comps = ['comp.the-vault', 'comp.the-barracks']; p.hirelings = [{ id: 'x900', entry: 'hire.porter', name: 'Porter' }]; p.goods = [{ id: 'g901', ...find, n: 4, pair: 6 }, { id: 'g902', ...find, n: 4, pair: 6 }, { id: 'g903', ent: 'gear.rope', name: 'Sealed Letter', n: 9 }]; p.heroes[0].hero.lvl = 10;
    await page.keyboard.press('Escape'); await settle(); await tap('Import a campaign'); await page.locator('.sheet textarea').fill(await toFile([seal({ ...rec.meta, id: 'camp-people', name: 'People' }, x.data, 1)])); await tap('Use this code'); await settle();
    await page.locator('.camp-list').getByRole('button', { name: /^Open People/ }).first().click(); await page.waitForFunction('__hs.camp.id() === "camp-people" && __hs.camp.place() === "town"'); await front(); await planned(); await see('people');
    await place('The Stronghold'); await see('veteran'); await tap('Post Old Marrow here'); must(await us('p.vets[0].comp'), 'The Veteran has no post'); await see('veteran-posted'); await foot('Back to Town');
    await place('Hirelings'); await press(page.getByRole('button', { name: /^Dismiss Porter/ })); must((await us<number>('p.hirelings.length')) === 0, 'The Porter is still there'); await press(page.getByRole('button', { name: /^Hire Porter/ })); must((await us<number>('p.hirelings.length')) === 1, 'Nobody was hired'); await see('hired'); await foot('Back to Town');
    const purse = await us<number>('p.coins'); await place('The Grand Hall'); await tap('Sell'); await see('finds'); await press(page.getByRole('button', { name: 'Sell Sealed Letter for 9 coins' })); must((await us<number>('p.coins')) === purse + 9, 'The find was not sold'); await press(page.getByRole('button', { name: /^Sell two Silver Idol/ })); must((await us<number>('p.coins')) === purse + 23 && !(await us<number>('p.goods.length')), 'The pair was not sold for what both are worth'); await foot('Back to Town');
    await place('Heroes'); await press(page.getByRole('button', { name: /^Retire / }).first()); await see('retire-10'); await press(page.locator('.sure .btn.main')); must((await us<number>('p.vets.length')) === 2 && (await us<number>('p.heroes.length')) === 2, 'Nobody retired'); await see('retired'); await tap('Take back'); must((await us<number>('p.heroes.length')) === 3, 'The retirement was not taken back'); await foot('Back to Town');
    await place('Equipment'); await press(page.locator('.sheet .gear').first()); const mine = await us<number>('p.heroes[1].hero.items.reduce((n, i) => n + i.q, 0)'); await press(page.locator('.sheet .choice button:not([aria-disabled])').nth(-2)); must((await us<number>('p.heroes[2].hero.items.reduce((n, i) => n + i.q, 0) + p.heroes[1].hero.items.reduce((n, i) => n + i.q, 0)')) >= mine, 'Nothing was handed over'); await see('handed'); await shut();
    // A new Power, and another Talent, each with its card and its price.
    for (const [name, act, k] of [['The Arcane Spire', 'Research Power', 'power'], ['The Training Grounds', 'Retrain', 'retrain']]) { await place(name); const who = page.locator('.act', { hasText: act }).first().locator('.hero-row button').first(); if (await who.count()) { await press(who); await see(k); if (await page.locator('.page-foot').getByRole('button', { name: 'Choose for me' }).count()) await foot('Choose for me'); await see(`${k}-ready`); if (await page.locator('.page-foot').getByRole('button', { name: /^Do it/ }).count()) await foot(/^Do it/); } await front(); await planned(); }
    await place('The Guild of Keys'); await press(page.getByRole('button', { name: 'Accept a contract' })); must(await us('!!p.x.contract'), 'There is no contract'); await foot('Back to Town');
  }
  if (!part || part === 'late') {
    // A rich campaign, to its end.
    await start({ seed: 21, size: 4, name: 'Last Road' });
    const end = JSON.stringify({ coins: [['The primary objective', 900]] });
    if (mode === 'rival') {
      // Until there is something to tell about the other party.
      const richly = JSON.stringify({ coins: [['The primary objective', 120]], rivals: { coins: 400, dead: [0] } });
      await until('town', richly); await hs('__hs.camp.say(\'"end"\')'); await hs('__hs.camp.settled()'); await until('town', richly);
      await front(); await planned(); await see('rival-town'); await place('The Grand Hall'); await see('hall-rumours'); must(await page.locator('.talk').count(), 'Nobody talks about the rivals'); must(await page.locator('.talk .face, .talk .picture').count(), 'The talk shows nobody');
    }
    else {
      for (let i = 0; i < 40 && !(await us('c.adv && c.adv.finale')); i++) {
        if ((await hs('__hs.camp.ask()?.at')) === 'finale') break;
        const p = await at();
        if (p === 'over') throw new Error('The campaign is over before its Finale');
        if (p === 'town' && (await hs('__hs.camp.ask().at')) === 'town.act') { await front(); if (i === 6 || (await us<number>('p.heroes[0].hero.lvl')) >= 4) { if (!(await page.evaluate('window.$late'))) { await page.evaluate('window.$late = 1'); await planned(); await see('late-town'); await place('The Arcane Spire'); await see('late-spire'); await foot('Back to Town'); await place('The Ironworks'); await see('late-ironworks'); await tap('Choose an item'); await see('late-upgrade'); await page.goBack(); await settle(); await foot('Back to Town'); } }
          // One Level for each Hero who can, and then what the game would do.
          await planned(); const b = page.locator('.page-foot').getByRole('button', { name: 'Do the usual' }); if (await b.count()) { await b.click(); await settle(); await planned(); } await hs('__hs.camp.say(\'"end"\')'); }
        for (let j = 0; j < 400; j++) { const q = await at(), a = await hs('__hs.camp.ask()?.at'); if (a === 'finale' || q === 'over' || (q === 'town' && a === 'town.act')) break; if (q === 'wait') await hs('__hs.camp.settled()'); else if (q === 'home') { if (!(await hs('__hs.camp.read()'))) await hs('__hs.camp.choose()'); } else if (q === 'brief' || q === 'battle') await hs(`__hs.camp.quick(${JSON.stringify(end)})`); else await hs('__hs.camp.choose()'); }
      }
      must((await hs('__hs.camp.ask()?.at')) === 'finale', 'The Finale was never offered');
      // A 16 or more on the d20 leaves the Boss to the party. The same save with other dice comes there sooner or later.
      await hs('__hs.camp.kept()'); await page.goto(`${url}#/campaign`); await settle(); await page.locator('.camp-list').getByRole('button', { name: /^Export Last Road/ }).last().click(); await page.waitForSelector('.sheet textarea');
      const code = await page.locator('.sheet textarea').inputValue(), [rec] = await fromFile(code), late = unseal<{ c: any }>(rec); if (!('data' in late)) throw new Error('The save cannot be read');
      await page.keyboard.press('Escape'); await settle(); let chosen = false;
      for (let k = 1; k <= 24 && !chosen; k++) {
        const x = structuredClone(late.data); x.c.rng = Array.isArray(x.c.rng) ? x.c.rng.map((v: number, i: number) => (typeof v === 'number' && !i ? (v + k * 7919) >>> 0 : v)) : typeof x.c.rng === 'number' ? (x.c.rng + k * 7919) >>> 0 : Object.fromEntries(Object.entries(x.c.rng).map(([y, v]) => [y, typeof v === 'number' ? (v + k * 7919) >>> 0 : v]));
        await tap('Import a campaign'); await page.locator('.sheet textarea').fill(await toFile([seal({ ...rec.meta, id: `camp-boss-${k}`, name: `Boss ${k}` }, x, 1)])); await tap('Use this code'); await page.locator('.camp-list').getByRole('button', { name: `Open Boss ${k}`, exact: true }).click(); await page.waitForFunction(`__hs.camp.id() === "camp-boss-${k}" && __hs.camp.ask()?.at === "finale"`);
        await hs('__hs.camp.say(\'"yes"\')'); for (let i = 0; i < 12 && (await at()) !== 'brief' && (await hs('__hs.camp.ask()?.at')) !== 'boss'; i++) await hs('__hs.camp.choose()');
        chosen = (await hs('__hs.camp.ask()?.at')) === 'boss'; if (chosen) { await front(); await see('finale-boss'); await press(page.locator('.bosses li > button:first-child').nth(5)); await see('finale-boss-chosen'); await press(page.locator('.page-foot .btn.main')); must((await at()) === 'brief', 'The Boss was not chosen'); await see('finale-boss-arrives'); }
        await page.goto(`${url}#/campaign`); await settle();
      }
      must(chosen, 'The Boss was never left to the party');
      await page.goto(`${url}#/campaign`); await settle(); await page.locator('.camp-list').getByRole('button', { name: /^Open Last Road/ }).last().click(); await page.waitForFunction('__hs.camp.ask()?.at === "finale"');
      await front(); await see('finale'); await press(page.getByRole('radio', { name: /^Attempt/ })); await foot('Attempt the Finale'); await see('finale-climate');
      for (let i = 0; i < 12 && (await at()) !== 'brief'; i++) { await foot('Choose for me'); if (await page.locator('.page-foot .btn.main').count() && (await at()) !== 'brief') await press(page.locator('.page-foot .btn.main')); if ((await hs('__hs.camp.ask()?.at')) === 'boss') await see('finale-boss'); }
      await see('finale-arrival'); must(/Victory: \S/.test(await page.locator('.arrival').innerText()), 'The last battle does not say what wins it');
      await foot('Begin'); await page.waitForFunction('__hs.camp.place() === "battle" && __hs.now()', undefined, { timeout: 60_000 }); await see('finale-battle');
    }
  }
} catch (e) { bad.push(`STOPPED: ${(e as Error).message.split('\n').slice(0, 3).join(' ')} at ${await page.evaluate(() => location.hash).catch(() => '')}`); if (shots) await page.screenshot({ path: `${shots}/${mode}-${width}-stopped.png` }).catch(() => {}); }
await browser.close();
for (const e of errors) bad.push(`Error on the page: ${e}`);
console.log(bad.length ? bad.join('\n') : `The Town of a ${mode} campaign at ${width} x ${height}: every step works, and every page fits. The usual round is planned in ${times.join(', ')}.`);
process.exit(bad.length ? 1 : 0);
