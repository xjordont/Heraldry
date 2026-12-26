// What a player is told in a campaign, held against the state behind it: a solo campaign of 3 through two adventures and both Town Phases, the choice of the
// Map Room, a question on the way home, a Town with nobody left, and a rival campaign with two roles. The battles are ended by the hidden hook.
// node tests/e2e/campaign-terms.ts [--shots folder] [--size 390x844] [--browser chromium] [--file path]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import { launch, type BrowserName } from '../../tools/browsers.ts';
import { audit } from './audit.ts';

const flag = (n: string, d = ''): string => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const [width, height] = flag('size', '390x844').split('x').map(Number), shots = flag('shots'), url = pathToFileURL(resolve(flag('file', 'dist/heraldry.html'))).href;
const bad: string[] = [], errors: string[] = [];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await launch(flag('browser', 'chromium') as BrowserName), page: Page = await (await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const settle = (): Promise<void> => page.waitForTimeout(260), hs = <T,>(js: string): Promise<T> => page.evaluate(js) as Promise<T>, at = (): Promise<string> => hs('__hs.camp.place()');
const must = (ok: unknown, why: string): void => { if (!ok) throw new Error(why); };
const text = (sel = '.scroll'): Promise<string> => page.locator(sel).last().innerText().then((t) => t.replace(/\s+/g, ' '));
const foot = async (name: string | RegExp): Promise<void> => { await page.locator('.page-foot').getByRole('button', { name, exact: typeof name === 'string' }).click(); await settle(); };
let n = 0;
/** Measures the page, and keeps a picture of its whole length. */
async function see(name: string): Promise<string> {
  await settle();
  const l = Object.entries(await audit(page)).filter(([, v]) => (Array.isArray(v) ? v.length : v)).map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 260)}`), t = await text('body');
  if (l.length) bad.push(`${name}: ${l.join('; ')}`);
  for (const re of [/after scaling/, /\bAPL\)/, /10\.6\./, /Never returned:/, /Accept Contract: For/, /The term of the side contract/, /undefined|NaN/, /None\.$/m]) if (re.test(t)) bad.push(`${name}: the page says ${re.exec(t)![0]}`);
  if (shots) {
    n++;
    const long = await page.evaluate(() => { const s = [...document.querySelectorAll('.scroll')].at(-1); return s ? Math.max(0, s.scrollHeight - s.clientHeight) : 0; });
    if (long > 40) await page.setViewportSize({ width, height: Math.min(5000, height + long) });
    await settle(); await page.screenshot({ path: `${shots}/${width}-${String(n).padStart(2, '0')}-${name}.png` });
    if (long > 40) { await page.setViewportSize({ width, height }); await settle(); }
  }
  return t;
}
/** On to a place, by the game's own choices, without drawing each step. */
const until = (place: string): Promise<boolean> => hs(`(async () => { const c = __hs.camp; for (let i = 0; i < 400 && c.place() !== '${place}'; i++) { const p = c.place(); if (p === 'over') return false; if (p === 'wait') { await c.settled(); continue; } if (p === 'home' && c.read() !== false) continue; if (p === 'brief' || p === 'battle') return false; c.choose(); } c.go(); return c.place() === '${place}'; })()`);
// From the list: the page of another campaign would open that one again.
const start = async (json: object): Promise<void> => { await page.goto(`${url}#/campaign`); await settle(); await hs(`__hs.camp.start('${JSON.stringify(json)}')`); }, quick = (json: object): Promise<string | null> => hs(`__hs.camp.quick('${JSON.stringify(json)}')`);
const goal = [['The primary objective', 170]];
try {
  await page.goto(url); await page.waitForFunction('window.__hs?.camp');
  await start({ mode: 'solo', size: 3, seed: 21, name: 'Quiet Bell' });
  must(await until('brief'), 'No first briefing'); await see('brief-1');
  must((await quick({ coins: goal, wounds: { 0: 1 }, injuries: { 0: 7 } })) === null, 'The first battle was not taken home');
  await hs('__hs.camp.go()');
  must(await until('town'), 'No first Town Phase'); await see('town-1');
  // A contract and the Map Room by taps, and the Chapel, which says what an injury does.
  await page.locator('.places button', { hasText: 'Guild' }).first().click(); await settle(); const guild = await see('guild');
  must(/pays 5c? for each point of APL/.test(guild.replace(/(\d) ?c\b/g, '$1c')), 'The Guild does not say what a side contract pays');
  must(!/In competitive play/.test(guild), 'The Map Room speaks of competitive play');
  await foot('Back to Town'); await page.locator('.places button', { hasText: 'Chapel' }).first().click(); await see('chapel'); await foot('Back to Town');
  must((await hs('__hs.camp.say(\'"town.accept-contract"\')')) === null && (await hs('__hs.camp.say(\'"town.map-room"\')')) === null, 'No contract, or no maps');
  await hs('__hs.camp.go()'); await settle();
  await page.locator('.places button', { hasText: 'Training' }).first().click(); await settle(); await page.locator('.act', { hasText: 'Train' }).first().locator('.hero-row button').first().click(); await settle();
  const lvl = await see('level'); must(/Nothing is paid before you have chosen/.test(lvl) && /1 TAP/.test(lvl), 'A Level does not say its price');
  await hs('__hs.camp.go()'); await settle();
  await page.locator('.page-foot').getByRole('button', { name: 'Leave Town' }).click(); await settle(); await see('leave'); await page.keyboard.press('Escape'); await settle();
  await hs('__hs.camp.say(\'"end"\')');
  for (let i = 0; i < 60 && (await hs('__hs.camp.ask()?.at')) !== 'scenario'; i++) { must((await at()) !== 'brief', 'The Map Room gave no choice'); await hs('__hs.camp.settled()'); if ((await at()) === 'road') await hs('__hs.camp.choose()'); }
  await hs('__hs.camp.go()'); const two = await see('two-scenarios'); must((two.match(/Rounds? /g) ?? []).length >= 2 && /lose/i.test(two), 'The choice does not say how long, and how it is lost');
  must(await until('brief'), 'No second briefing');
  const b = await see('brief-2'), pay = 5 * (await hs<number>('__hs.camp.state().adv.apl[0]'));
  must(b.includes('Side contract: ') && new RegExp(`It pays ${pay} ?(Coins|c)`).test(b), 'The briefing does not tell the side contract');
  must(!/Map Room/.test(b.split('The terms')[0]), 'The maps are named after they have been used');
  must((await quick({ coins: goal })) === null, 'The second battle was not taken home');
  must(await until('home') , 'No Aftermath'); await see('aftermath-2'); must(await until('town'), 'No second Town Phase'); await see('town-2');
  // A question on the way home stands in sight.
  let asked = false;
  for (let seed = 1; seed < 60 && !asked; seed++) {
    await start({ mode: 'solo', size: 3, seed, name: 'The Road' }); if (!(await until('brief'))) continue;
    await quick({ coins: goal }); await hs('__hs.camp.settled()');
    asked = await hs("(() => { const c = __hs.camp; for (let i = 0; i < 9 && c.place() === 'home' && c.ask()?.k; i++) { if (c.ask().at === 'outcome.luck') return true; if (c.state().phase !== 'aftermath') return false; c.choose(); } return false; })()");
  }
  must(asked, 'No road home asked for a Luck Point');
  await hs('__hs.camp.go()'); await settle();
  const box = await page.locator('.question .choice').first().boundingBox(), end = (await page.locator('.page-foot').boundingBox())!.y;
  must(box && box.y >= 0 && box.y + Math.min(44, box.height) <= end, `The question opens out of sight, at ${box?.y} of ${end}`);
  must(/% to pass/.test(await see('question')), 'The second roll has no chance beside it');
  // Nobody left.
  await start({ mode: 'solo', size: 3, seed: 5, name: 'Last Light' }); must(await until('brief'), 'No briefing');
  await quick({ dead: [0, 1, 2], grade: 'catastrophe', winner: -1, coins: [] }); await hs('__hs.camp.go()'); await settle(); must(/Nobody is left on the Roster/.test(await see('aftermath-dead')), 'The Aftermath does not say that nobody is left');
  must(await until('town'), 'No Town for the dead'); await see('town-nobody'); await foot('Leave Town');
  must(/End the campaign\?/.test(await see('leave-nobody')), 'Leaving Town ends the campaign, and nobody says so');
  await page.locator('.sheet').getByRole('button', { name: 'End the campaign', exact: true }).click(); await settle(); must((await at()) === 'over', 'The campaign did not end');
  must(!/Next: /.test(await see('end')), 'A lost campaign names the price of the next Component');
  // A rival, and a scenario with two roles.
  let roles = false;
  for (let seed = 1; seed < 60 && !roles; seed++) { await start({ mode: 'rival', size: 4, seed, name: 'Red Lantern' }); if (await until('brief')) { await settle(); roles = (await page.locator('.duties > div').count()) === 2; } }
  must(roles, 'No scenario with two roles was found'); await see('brief-roles');
  await foot('Begin'); await page.waitForFunction('__hs.camp.place() === "battle" && __hs.now()', undefined, { timeout: 60_000 });
  must(await hs('(() => { const s = __hs.state(); return !!s.scen.roles?.[0]; })()'), 'No roles in the battle'); await see('battle-roles');
  // Some turns of it, played by the game itself, and then the Objectives: whose role is whose stands first.
  await hs('__hs.auto(6)'); await hs('__hs.wait()'); await page.locator('.status-line').first().click(); await settle();
  const track = await see('objectives'); must(/Your role: /.test(track) && !/Party [AB]\b/.test(track), 'The Objectives do not name the role'); await page.keyboard.press('Escape'); await settle();
  await hs(`__hs.camp.end('${JSON.stringify({ coins: goal })}')`); await page.waitForFunction('__hs.now()?.over', undefined, { timeout: 30_000 }); await settle();
  must(!/Coinhounds|Hexers|Shieldwall|played as/i.test(await see('report')), 'The report gives the style of the rivals away');
} catch (e) { bad.push(String(e)); if (shots) await page.screenshot({ path: `${shots}/${width}-failed.png` }); }
await browser.close();
for (const x of [...bad, ...new Set(errors)]) console.error(x);
console.log(bad.length + errors.length ? `${bad.length + errors.length} findings at ${width} x ${height}` : `The campaign tells what a player needs, at ${width} x ${height}`);
process.exitCode = bad.length + errors.length ? 1 : 0;
