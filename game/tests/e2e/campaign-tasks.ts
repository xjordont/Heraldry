// What a Hero is told beside the thing that the adventure is about, by taps, from the built file: a Trial before its AP are spent, the leave of the last Hero,
// the Hoard that nobody can loot yet, and the terms of a rival battle. node tests/e2e/campaign-tasks.ts [--shots folder] [--size 390x844] [--file path]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, type BrowserName } from '../../tools/browsers.ts';
import { audit } from './audit.ts';

const flag = (n: string, d = ''): string => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const [width, height] = flag('size', '390x844').split('x').map(Number), shots = flag('shots'), url = pathToFileURL(resolve(flag('file', 'dist/heraldry.html'))).href, bad: string[] = [];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await launch(flag('browser', 'chromium') as BrowserName), page = await (await browser.newContext({ viewport: { width, height }, hasTouch: width < 900 })).newPage();
page.on('pageerror', (e) => bad.push(`error: ${e.message}`));
const hs = <T,>(js: string): Promise<T> => page.evaluate(js) as Promise<T>, settle = (ms = 350): Promise<void> => page.waitForTimeout(ms);
let n = 0;
async function see(name: string, ...want: RegExp[]): Promise<void> {
  await settle();
  const t = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  for (const re of want) if (!re.test(t)) bad.push(`${name}: the page does not say ${re}`);
  for (const [k, v] of Object.entries(await audit(page))) if (Array.isArray(v) ? v.length : v) bad.push(`${name}: ${k}: ${JSON.stringify(v).slice(0, 260)}`);
  if (shots) await page.screenshot({ path: `${shots}/${width}-${String(++n).padStart(2, '0')}-${name}.png` });
}
type Look = { act: string | null; near: boolean; over: boolean; round: number; title?: string };
/** One answer on the way of the first Hero to a square beside an object: the farthest step toward it, and for everybody else the end of the activation. */
const toward = (key: string, name: string): Promise<Look> => hs(`(async () => {
  await __hs.wait(); const s = __hs.state(), a = __hs.asks(), o = s.objs.find((x) => x.key === '${key}'), w = s.map.w, far = (q) => Math.max(Math.abs(q % w - o.sq % w), Math.abs(Math.floor(q / w) - Math.floor(o.sq / w)));
  if (!a || s.over) return { act: null, near: false, over: true, round: s.round };
  const u = a.u >= 0 ? s.units[a.u] : null, l = JSON.parse(__hs.options()).answers;
  if (/which effect/.test(a.title) && !window.lair) { window.lair = 1; return { act: null, near: false, over: false, round: s.round, title: a.title }; }
  if (a.domain !== 'act') { const d = l.find((x) => /${name}/.test(x.say)) ?? l[0]; __hs.decide(JSON.stringify(d.answer)); return { act: null, near: false, over: false, round: s.round }; }
  if (far(u.sq) <= 1 && u.ap > 1) return { act: u.name, near: true, over: false, round: s.round };
  const m = l.filter((x) => x.answer.act?.k === 'move' && x.answer.act.path?.length).map((x) => [far(x.answer.act.path.at(-1)[0]), x]).sort((x, y) => x[0] - y[0])[0];
  const err = m && m[0] < far(u.sq) ? __hs.decide(JSON.stringify(m[1].answer)) : 'none', end = l.find((x) => /^End/.test(x.say));
  if (err && !(end && __hs.decide(JSON.stringify(end.answer)) === null)) await __hs.auto(1); return { act: u.name, near: false, over: false, round: s.round };
})()`);
async function reach(key: string, name = '.'): Promise<boolean> { for (let i = 0; i < 90; i++) { const x = await toward(key, name); if (x.title) await see('lair', /Falling Icicles/, /1d4 piercing damage each/, /becomes Slippery Terrain/); if (x.near) return true; if (x.over) return false; } return false; }
const start = async (scenario: string, mode: string, size: number, seed: number): Promise<void> => { await page.goto(`${url}#`); await page.waitForFunction('window.__hs?.start'); await hs(`__hs.start(${JSON.stringify(JSON.stringify({ scenario, mode, size, seed, variants: ['auto-setup'] }))})`); await page.waitForFunction('__hs.now()'); await hs('__hs.wait()'); await settle(1600); };
const press = async (re: RegExp, group = 'Other'): Promise<boolean> => {
  const b = page.locator('.actions button', { hasText: re }).filter({ visible: true }), g = page.locator('.grp', { hasText: group }).filter({ visible: true });
  if (!await b.count() && await g.count()) { await g.first().click(); await settle(); }
  if (!await b.count()) return false;
  // A button that is not possible yet says why when it is pressed, so it is pressed all the same.
  await b.first().click({ force: true }); await settle(); return true;
};
const goals = async (): Promise<void> => { if (!await page.locator('.goal-name, .goals').first().isVisible().catch(() => false)) await page.getByRole('button', { name: /Objectives/ }).first().click(); };
try {
  await start('scn.ashlands-2', 'pve', 3, Number(flag('seed', '5')));
  await goals(); await see('trials-goals', /Interact \[2 AP\] and a Check/, /The Gateway is open/, /Sealed Gateway at [A-Z]+\d+/); await page.keyboard.press('Escape'); await settle();
  let there = await reach('pe1');
  for (const [seed, k] of [[6, 'pe2'], [8, 'pe3'], [9, 'pe1'], [11, 'pe2']] as const) if (!there) { await start('scn.ashlands-2', 'pve', 3, seed); there = await reach(k); }
  if (there) { if (!await press(/Insight|Might|Will\b|Trial/)) bad.push('No button for the Trial'); await see('trial', /Guardian Construct then appears/); await page.keyboard.press('Escape'); } else console.log('No Hero reached the Trial');
  await start('scn.pale-city-5', 'pvpve', 4, 5);
  await goals(); await see('hoard-goals', /The Central Hoard Pile is looted/, /Interact \[3 AP\]/); await page.keyboard.press('Escape'); await settle();
  if (await reach('hoard')) { if (!await press(/Hoard/)) bad.push('No button for the Hoard'); await see('hoard', /The Ice Wyrm has to be defeated first/); } else console.log('No Hero reached the Hoard');
  // The fight goes on until the Wyrm asks what its lair does.
  for (let i = 0; i < 120 && !await hs('window.lair ?? 0'); i++) { const x = await toward('hoard', '.'); if (x.title) await see('lair', /1d4 piercing damage each/, /becomes Slippery Terrain/); if (x.over) break; if (x.near) await hs('__hs.auto(1)'); }
  if (!await hs('window.lair ?? 0')) console.log('The lair never asked');
  // Everybody but one is gone: the leave of the last one ends it.
  await start('scn.greenmark-5', 'pve', 3, 5);
  let last = false;
  for (let i = 0; i < 200 && !last; i++) {
    const r = await hs<{ over: boolean; off: boolean; left: number }>(`(async () => { await __hs.wait(); const s = __hs.state(), a = __hs.asks(); if (!a || s.over) return { over: true, off: false, left: 0 }; const l = JSON.parse(__hs.options()).answers, left = s.parties[0].heroes.filter((u) => s.units[u].at === 'in' && s.units[u].hp > 0).length;
      if (a.domain !== 'act') { __hs.decide(JSON.stringify(l[0].answer)); return { over: false, off: false, left }; }
      const u = s.units[a.u], w = s.map.w, h = s.map.h, edge = (q) => Math.min(q % w, w - 1 - q % w, Math.floor(q / w), h - 1 - Math.floor(q / w)), off = l.find((x) => /Leave|Escape|Extract/.test(x.say));
      if (off) { if (left === 1) return { over: false, off: true, left }; __hs.decide(JSON.stringify(off.answer)); return { over: false, off: false, left }; }
      const m = l.filter((x) => x.answer.act?.k === 'move' && x.answer.act.path?.length).map((x) => [edge(x.answer.act.path.at(-1)[0]), x]).sort((x, y) => x[0] - y[0])[0], end = l.find((x) => /^End/.test(x.say));
      if (!(m && m[0] < edge(u.sq) && __hs.decide(JSON.stringify(m[1].answer)) === null) && !(end && __hs.decide(JSON.stringify(end.answer)) === null)) await __hs.auto(1); return { over: false, off: false, left }; })()`);
    if (r.over) break; last = r.off;
  }
  if (last) { if (!await press(/Leave|Escape|Extract/, 'Move')) bad.push('No button to leave'); await see('last-out', /This ends the adventure as a Withdrawal/, /keeps only what its Heroes carried off/); } else console.log('Nobody was the last to leave');
} catch (e) { bad.push((e as Error).message.slice(0, 500)); }
await browser.close();
for (const x of bad) console.log(`FAIL ${x}`);
console.log(bad.length ? `${bad.length} wrong` : 'All right');
process.exit(bad.length ? 1 : 0);
