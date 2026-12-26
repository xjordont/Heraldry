// The game without a mouse, from the built file: a battle, a Hero, a Town Phase, the settings, and the Codex with the keyboard alone, and what a screen reader
// would be told meanwhile. Then every screen at every size, with the largest text, with high contrast, and at 200% zoom.
// node tests/e2e/accessibility.ts [--file=path] [--shots=folder] [--only=battle|hero|town|settings|codex|still|covered|screens|states|rooms|sheets|tabs|large|heroes] [--size=390x844]
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserContextOptions, Page } from 'playwright';
import { launch } from '../../tools/browsers.ts';
import { audit } from './audit.ts';

const args = process.argv.slice(2), opt = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const url = pathToFileURL(opt('file') ?? join(import.meta.dirname, '../../dist/heraldry.html')).href, shots = opt('shots'), only = opt('only');
if (shots) mkdirSync(shots, { recursive: true });
const SIZES = [[360, 640], [390, 844], [820, 1180], [1180, 820], [1440, 900]] as const;
const SCREENS = ['', '#codex', '#codex/52-the-attack-sequence', '#codex/78-melee-weapons', '#codex/greenmark-bestiary', '#settings', '#campaign', '#campaign/new', '#play', '#skirmish', '#learn', '#muster', '#draft', '#heroes', '#heroes/b/hero.basic.ironscar', '#heroes/make/mini',
  ...['act', 'caster', 'activate', 'react', 'luck', 'order', 'pick', 'units', 'square', 'first', 'crowd', 'over'].map((s) => `#demo/${s}`)];
const OVERLAYS: [string, string, string][] = [['menu', '#demo/act', 'Menu'], ['objectives', '#demo/act', 'Objectives']];

let bad = 0, good = 0, where = '';
const told = new Map<string, number>();
const check = (ok: unknown, what: string, more: unknown = ''): void => {
  if (ok) { good++; return; }
  bad++;
  const m = typeof more === 'string' ? more : JSON.stringify(more), k = `${where.split(' ')[0]} ${what} ${m}`, n = (told.get(k) ?? 0) + 1;
  told.set(k, n); if (n <= 3) console.log(`  FAIL ${where}: ${what}${m ? ` ${m}` : ''}`);
};
const browser = await launch('chromium');
async function open(size: readonly [number, number], hash = '', keep: Record<string, unknown> = {}, more: BrowserContextOptions = {}): Promise<Page> {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, ...more }), p = await c.newPage();
  await p.addInitScript((k) => { if (Object.keys(k).length && !localStorage.getItem('heraldry.settings')) localStorage.setItem('heraldry.settings', JSON.stringify(k)); }, keep);
  // Every sentence that a live region is given is kept, as a screen reader would hear it.
  await p.addInitScript(() => {
    const said: string[] = ((window as any).__said = []), was = new WeakMap<Element, string>();
    const look = (): void => { for (const e of document.querySelectorAll('[aria-live=polite], [aria-live=assertive], [role=status], [role=alert]')) { const t = (e.textContent ?? '').trim(); if (t && was.get(e) !== t) said.push(t); was.set(e, t); } };
    document.addEventListener('DOMContentLoaded', () => new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true }));
  });
  p.setDefaultTimeout(15_000);
  p.on('pageerror', (e) => check(false, 'an error', `${e.message} ${(e.stack ?? '').split('\n').slice(1, 4).map((x) => x.trim().slice(0, 40)).join(' < ')}`));
  await p.goto(url + hash); await p.waitForFunction(() => !!(window as any).__hs); await p.waitForSelector('h1'); await p.waitForTimeout(250);
  return p;
}
const shot = async (p: Page, name: string): Promise<void> => { if (shots) await p.screenshot({ path: join(shots, `${name}.png`) }); };

/* ------------------------------------------------------------ the keyboard */

interface Stop { name: string; role: string; tag: string; lost: boolean; ring: boolean; off: boolean; under: string; box: string; modal: boolean; dock: boolean }
/** Where the focus is, and whether it can be seen there. */
const focus = (p: Page): Promise<Stop> => p.evaluate(() => {
  const e = document.activeElement as HTMLElement | null, dialog = document.querySelector('dialog[open]');
  if (!e || e === document.body || e === document.documentElement) return { name: '', role: '', tag: 'body', lost: true, ring: false, off: true, under: '', box: '', modal: !!dialog, dock: false };
  // A card that is higher than the screen is looked at in its middle. A link that runs over two lines has a box with other words in it: its first line is looked at.
  const s = getComputedStyle(e), r = s.display === 'inline' && e.getClientRects().length > 1 ? e.getClientRects()[0] : e.getBoundingClientRect(), x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + (r.height > innerHeight * 0.8 ? r.height / 2 : Math.min(r.height / 2, 20)))), top = document.elementFromPoint(x, y);
  const name = (e.getAttribute('aria-label') ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.textContent ?? '').replace(/\s+/g, ' ').trim();
  return { name: name.slice(0, 160), role: e.getAttribute('role') ?? '', tag: e.tagName.toLowerCase(), lost: false, modal: !!dialog && dialog.contains(e), dock: !!e.closest('.dock') && e.getAttribute('aria-disabled') !== 'true',
    ring: e.matches(':focus-visible') && ((s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || parseFloat(s.borderTopWidth) >= 3),
    off: r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight || r.width < 2 || r.height < 2,
    under: top && !e.contains(top) && !top.contains(e) ? `${top.tagName.toLowerCase()}.${String((top as HTMLElement).className)}`.slice(0, 40) : '', box: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}` };
});
/** The focus after something was pressed: never nowhere. */
async function kept(p: Page, after: string): Promise<Stop> { const f = await focus(p); check(!f.lost, 'the focus is lost after', after); return f; }
let presses = 0;
/** Walks with Tab, as a person does, and looks at every stop on the way. */
async function tabTo(p: Page, want: RegExp | ((s: Stop) => boolean), most = 160, key = 'Tab'): Promise<Stop | null> {
  const is = (s: Stop): boolean => !s.lost && (typeof want === 'function' ? want(s) : want.test(s.name)), first = await focus(p);
  if (is(first)) return first;
  for (let i = 0; i < most; i++) {
    await p.keyboard.press(key); presses++;
    let s = await focus(p);
    if (s.off && !s.lost) { await p.waitForTimeout(120); s = await focus(p); }
    if (!s.lost) {
      const say = `${s.tag} "${s.name.slice(0, 50)}" ${s.box}`;
      check(s.name || s.tag === 'canvas' || s.tag === 'div', 'a stop of the Tab key has no name', say);
      check(s.ring, 'the focus cannot be seen on', say);
      check(!s.off, 'the focus is off the screen on', say);
      if (s.under && !told.has(`${where} under`)) { told.set(`${where} under`, 1); await shot(p, `under-${where.replace(/\W+/g, '-')}`); }
      // One line for each kind of place, not one for each square.
      check(!s.under, 'the focus lies under something:', `${s.tag} ${s.name.replace(/^[A-Z]+\d+.*/, 'of the list of squares').slice(0, 40)} under ${s.under}`);
    }
    if (is(s)) return s;
  }
  return null;
}
async function press(p: Page, want: RegExp, key = 'Enter', wait = 250): Promise<Stop> {
  const s = await tabTo(p, want);
  if (!s) { await shot(p, `stuck-${where.replace(/\W+/g, '-')}`); throw new Error(`Tab never reaches ${want}. The page says: ${(await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300)}`); }
  await p.keyboard.press(key); presses++; await p.waitForTimeout(wait);
  return kept(p, `"${s.name.slice(0, 50)}"`);
}
/** Names and roles as the browser hands them to a screen reader. */
async function tree(p: Page): Promise<{ role: string; name: string }[]> {
  const c = await p.context().newCDPSession(p), { nodes } = (await c.send('Accessibility.getFullAXTree')) as { nodes: any[] };
  await c.detach();
  return nodes.filter((n) => !n.ignored).map((n) => ({ role: n.role?.value ?? '', name: String(n.name?.value ?? '') }));
}
async function named(p: Page): Promise<void> {
  const t = await tree(p), l = t.filter((n) => /^(button|link|checkbox|radio|switch|tab|textbox|searchbox|combobox|listbox|slider|spinbutton|dialog|image|img|menuitem|option)$/.test(n.role) && !n.name.trim());
  check(!l.length, 'without a name for a screen reader:', l.slice(0, 6));
}
/** A dialog takes the focus, keeps it through a whole round of Tab, and gives it back. */
async function dialog(p: Page, opener: RegExp): Promise<void> {
  const from = await tabTo(p, opener);
  if (!from) { check(false, 'Tab never reaches', String(opener)); return; }
  await p.keyboard.press('Enter'); await p.waitForTimeout(350);
  check(await p.locator('dialog[open]').count() === 1, 'a dialog opens from', from.name);
  check((await focus(p)).modal, 'the dialog does not take the focus', from.name);
  await named(p);
  for (let i = 0; i < 25; i++) { await p.keyboard.press('Tab'); const s = await focus(p); if (!s.lost && !s.modal) { check(false, 'Tab leaves the dialog for', s.name); break; } }
  await p.keyboard.press('Escape'); await p.waitForTimeout(350);
  check(await p.locator('dialog[open]').count() === 0, 'Escape does not close', from.name);
  const back = await focus(p);
  check(back.name === from.name, 'the dialog does not give the focus back', { from: from.name.slice(0, 60), to: back.name.slice(0, 60) || back.tag });
}

/* -------------------------------------------------------------- the stories */

type Now = { ask: string | null; n: number; playing: boolean; phase: string; round: number; over: boolean; lesson: string | null } | null;
const now = (p: Page): Promise<Now> => p.evaluate(() => (window as any).__hs.now());
async function ready(p: Page): Promise<Now> { for (let i = 0; i < 900; i++) { const n = await now(p); if (n && (n.over || (n.ask && !n.playing))) return n; await p.waitForTimeout(60); } throw new Error('Nothing to do for a minute'); }

/** The Courier's Strongbox by keyboard: from the title through several rounds. */
async function battle(size: readonly [number, number], rounds: number, keep: Record<string, unknown> = {}): Promise<void> {
  const p = await open(size, '', { taught: true, ...keep });
  await press(p, /^Skirmish/); await press(p, /Strongbox/, 'Enter', 700); await named(p);
  await press(p, /^(Begin|Start|Fight)/, 'Enter', 3200);
  await p.waitForSelector('canvas'); let n = await ready(p), acts = 0, moved = 0, hit = 0, lines = 0, unsaid = 0, first = true, asks = 0, dumb = 0, far = 0, placed = false;
  const lost: Record<string, number> = {}, met = new Set<string>(), t0 = Date.now(), tell = (x: string): void => { if (args.includes('--tell')) console.log(`    ${((Date.now() - t0) / 1000).toFixed(0)} s, ${presses} Tabs: ${x}`); };
  const seen = async (what: string): Promise<void> => { if ((await focus(p)).lost) lost[what] = (lost[what] ?? 0) + 1; };
  const done = async (was: number): Promise<boolean> => { for (let i = 0; i < 30; i++) { const x = await now(p); if (!x || x.over || x.n !== was) return true; await p.waitForTimeout(50); } return false; };
  for (let i = 0; i < 220 && n && !n.over && n.round <= rounds; i++) {
    tell(`round ${n.round} ${n.ask} ${n.n}, moves ${moved}, attacks ${hit}`); const was = n.n, q = await p.evaluate(() => { const o = JSON.parse((window as any).__hs.options()); return { kinds: [...new Set(o.answers.map((a: any) => a.answer.act?.k))] as string[], suggested: o.suggested as string[] | undefined }; });
    if (n.ask === 'act' && first && await p.locator('.mirror .cells button').count() === 0) {
      first = false; await named(p); await dialog(p, /^Menu$/); await dialog(p, /Objectives$/);
    }
    if (n.ask === 'act') {
      acts++;
      if (q.kinds.includes('attack')) {
        await p.keyboard.press('f'); await p.waitForTimeout(200); await seen('the key F');
        const a = await tabTo(p, (s) => s.dock && /\d+ ?AP/.test(s.name) && !/^\d?Push|not |cannot/i.test(s.name), 200);
        if (a) { await p.keyboard.press('Enter'); await p.waitForTimeout(250); await seen('choosing an attack'); }
        const t = p.locator('.mirror button', { hasText: /legal target/ });
        if (a && await t.count()) {
          const foe = await tabTo(p, /, legal target|, chosen/, 140); if (foe) { await p.keyboard.press('Enter'); await p.waitForTimeout(250); await seen('choosing a target'); if (await p.locator('.dock .btn.main:not([aria-disabled=true])').count()) { await p.keyboard.press('Enter'); if (await done(was)) { hit++; await seen('an attack is confirmed'); n = await ready(p); await seen('the next question after an attack'); continue; } } }
        }
        if (a && await p.locator('.dock .btn.main:not([aria-disabled=true])').count()) { const go = await tabTo(p, /^(Attack|Confirm|Cast|Do it|Strike|Shoot)/, 140); if (go) { await p.keyboard.press('Enter'); if (await done(was)) { hit++; await seen('an attack is confirmed'); n = await ready(p); await seen('the next question after an attack'); continue; } } }
        for (let k = 0; k < 3; k++) await p.keyboard.press('Escape');
      }
      if (q.kinds.includes('move') && moved < acts) {
        await p.keyboard.press('m'); await p.waitForTimeout(200); await seen('the key M'); await p.keyboard.press('1'); await p.waitForTimeout(250); await seen('choosing Move');
        const cells = p.locator('.mirror .cells button'), c = await cells.count();
        if (c) {
          check((await cells.allInnerTexts()).every((x) => /\d/.test(x)), 'a square has no name');
          const s = await tabTo(p, (x) => /^[A-Z]+\d+, /.test(x.name), 160);
          if (!s) check(false, 'Tab never reaches the list of squares', await cells.first().innerText());
          else {
            // The square nearest to an enemy, so that there is somebody to attack soon.
            const to = await p.evaluate(() => { const v = (window as any).__hs.state(), w = v.map.w, me = v.units[(window as any).__hs.asks().u], foes = v.units.filter((u: any) => u.at === 'in' && u.hp > 0 && u.side !== me.side).map((u: any) => [u.sq % w, Math.floor(u.sq / w)]); const at = (t: string): number[] => { const m = /^([A-Z]+)(\d+)/.exec(t)!; return [[...m[1]].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1, Number(m[2]) - 1]; }; const far = (t: string): number => { const [x, y] = at(t); return Math.min(...foes.map((f: number[]) => Math.max(Math.abs(f[0] - x), Math.abs(f[1] - y)))); }; return [...document.querySelectorAll('.mirror .cells button')].map((e) => e.textContent!).sort((a, b) => far(a) - far(b))[0]; });
            await tabTo(p, (x) => x.name === to, 160);
            await p.keyboard.press('Enter'); await p.waitForTimeout(250); await seen('choosing a square');
            // The same key again on the same square confirms, as the settings say.
            await p.keyboard.press('Enter'); if (await done(was)) { moved++; await seen('a Move is confirmed'); n = await ready(p); await seen('the next question after a Move'); continue; }
            const go = await tabTo(p, /^(Move|Confirm|Go)/, 160); if (go) { await p.keyboard.press('Enter'); if (await done(was)) { moved++; await seen('a Move is confirmed'); n = await ready(p); await seen('the next question after a Move'); continue; } }
          }
        }
        for (let k = 0; k < 3; k++) await p.keyboard.press('Escape');
      }
      await p.keyboard.press('e'); await p.waitForTimeout(200);
      if (!(await done(was))) { const go = await tabTo(p, /^(End|Confirm)/, 100); if (go) await p.keyboard.press('Enter'); await done(was); }
      moved = acts; await seen('the activation ends'); n = await ready(p); await seen('the next question after an activation'); continue;
    }
    // Something is asked, and a screen reader has to hear of it: from a live region, or because the focus is there.
    { const title = await p.evaluate(() => (window as any).__hs.asks()?.title as string | undefined), s = await focus(p), heard = await p.evaluate((x) => !!x && (window as any).__said.some((y: string) => y.includes(x.replace(/[.?]$/, ''))), title), inDock = await p.evaluate(() => !!document.activeElement?.closest('.dock')); asks++; { const h = await p.evaluate(() => document.querySelector('.dock h2')?.textContent?.trim()); check(!h || await p.evaluate((x) => (window as any).__said.some((y: string) => y.includes(x.replace(/[.?]$/, ''))), h), 'the live region does not say the question', h); } if (!heard && !inDock) { dumb++; if (dumb <= 3) console.log(`    not said: the question "${title}" (${n.ask}), the focus is on ${s.name || s.tag}`); } }
    // The first thing that Tab reaches and that answers it will do.
    if (!met.has(n.ask!)) { met.add(n.ask!); await named(p); await shot(p, `ask-${n.ask}-${size[0]}`); }
    let ok = false; const before = presses;
    // Once each kind of question of the setup has been answered by hand, the button that does the rest may be used.
    // The first Hero is placed on a square of the list.
    if (n.ask === 'deploy' && !placed) { placed = true; const m = await tabTo(p, /^[A-Z]+\d+(,|$)/, 160); if (m) { await p.keyboard.press('Enter'); await p.waitForTimeout(250); if (!(await done(was))) await p.keyboard.press('Enter'); ok = await done(was); } check(ok, 'a Hero cannot be placed with the keyboard'); }
    if (!ok && /setup|deploy/.test(n.ask!) && asks > 3 && await p.locator('.dock .btn', { hasText: 'Choose the whole setup for me' }).count()) { const m = await tabTo(p, /^Choose the whole setup for me/, 160); if (m) { await p.keyboard.press('Enter'); ok = await done(was); } }
    for (let k = 0; k < 6 && !ok; k++) {
      const go = p.locator('.dock .btn.main:not([aria-disabled=true])'), said = (await go.count()) ? (await go.last().innerText()).trim() : '';
      const s = said ? await tabTo(p, (x) => x.name === said, 160) : await tabTo(p, (x) => n!.ask === 'activate' || n!.ask === 'units' ? / legal target/.test(x.name) : n!.ask === 'setup' || n!.ask === 'square' ? /^[A-Z]+\d+(,|$)/.test(x.name) || (x.dock && /^\d/.test(x.name)) : x.dock && /^\d|^Choose for me/.test(x.name), 200);
      if (!s) break;
      far = Math.max(far, presses - before); await p.keyboard.press('Enter'); ok = await done(was); if (!ok) { if (await p.locator('dialog[open]').count()) await p.keyboard.press('Escape'); await p.keyboard.press('Tab'); }
    }
    if (!ok) { const mine = await tabTo(p, /^Choose for me/, 160); if (mine) { await p.keyboard.press('Enter'); ok = await done(was); } }
    if (!ok) { check(false, `the question "${n.ask}" cannot be answered with the keyboard`, (await p.locator('.dock').innerText()).replace(/\s+/g, ' ').slice(0, 200)); await p.evaluate(() => (window as any).__hs.auto(1)); }
    await seen(`the answer to "${n.ask}"`); n = await ready(p); 
  }
  check((n?.round ?? 0) > rounds || n?.over, `${rounds} rounds were played`, n);
  check(hit > 0, 'no attack was made with the keyboard');
  const l = Object.entries(lost).filter(([k, v]) => v && !k.startsWith('q '));
  check(!l.length, 'the focus falls back to the page after', l.map(([k, v]) => `${k} (${v})`).join('; '));
  check(asks > 0 && !dumb, 'questions that a screen reader never hears of:', `${dumb} of ${asks}`);
  // Every line that the log says has to reach the live region.
  // The question can stand there a moment before the last lines are said, so the region is given time to catch up.
  await p.waitForTimeout(1000);
  const heard = (await p.evaluate(() => (window as any).__said as string[])).join('\n').replace(/\s+/g, ' ');
  const log = await p.evaluate(() => { const d = (window as any).__hs.text() as string; return d.split('\n').filter((x) => / (attacks|moves|takes|falls|is Knocked Out|wakes|casts) /.test(x)); });
  for (const x of new Set(log)) { const s = x.trim().split(/(?<=\.) /)[0].slice(0, 40).trim(); lines++; if (!heard.includes(s)) { unsaid++; if (unsaid <= 4) console.log(`    not said: ${x.slice(0, 140)}`); } }
  check(lines > 5 && unsaid === 0, 'lines of the log are never said:', `${unsaid} of ${lines}`);
  check(/Round [23]/.test(heard), 'a new round is never said');
  console.log(`  ${where}: ${acts} choices of an action, ${moved} moves, ${hit} attacks, ${presses} presses of Tab, ${lines} lines, at most ${far} presses to an answer, round ${n?.round}`);
  await shot(p, `battle-${size[0]}`);
  await p.context().close();
}
async function hero(size: readonly [number, number]): Promise<void> {
  const p = await open(size);
  await press(p, /^Heroes/, 'Enter', 500); await press(p, /^Make a Hero/, 'Enter', 500);
  for (let i = 0; i < 16; i++) {
    const at = await p.locator('.maker-head h2').innerText(); await named(p);
    if (at === 'Hero record') break;
    if (at === 'Class') { await press(p, /^Fighter/); await press(p, /^Choose (?!for me|the rest)/); }
    const go = p.locator('.page-foot .btn.main'), label = async (): Promise<string> => (await go.innerText()).trim();
    if (await go.evaluate((e) => e.classList.contains('no'))) await press(p, /^Choose for me$/);
    const s = await label(), t = await tabTo(p, (x) => x.name === s, 200);
    if (!t) { check(false, `Tab never reaches "${s}" at`, at); break; }
    await p.keyboard.press('Enter'); await p.waitForTimeout(400); await kept(p, `"${s}" at ${at}`);
    check(await p.locator('.maker-head h2').innerText() !== at, 'the next page does not open after', at);
  }
  await press(p, /for me$/);
  check((await p.getByLabel('Name', { exact: true }).inputValue()).length > 1, 'the Hero has no name');
  const s = (await p.locator('.page-foot .btn.main').innerText()).trim(); await tabTo(p, (x) => x.name === s, 200); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  check(await p.locator('.record-more').count() > 0, 'the record does not open'); await kept(p, 'the Hero is made'); await named(p); await shot(p, `hero-${size[0]}`);
  await p.context().close();
}
async function town(size: readonly [number, number]): Promise<void> {
  const p = await open(size, '#/campaign'), hs = <T,>(js: string): Promise<T> => p.evaluate(js) as Promise<T>;
  await hs(`__hs.camp.start('{"mode":"solo","seed":11,"name":"Quiet Bell","size":3}')`); await hs('__hs.camp.settled()');
  for (let i = 0; i < 400; i++) {
    const at = await hs<string>('__hs.camp.place()');
    if (at === 'town' && (await hs('__hs.camp.ask().at')) === 'town.act') break;
    if (at === 'wait') await hs('__hs.camp.settled()'); else if (at === 'home') { if (!(await hs('__hs.camp.read()'))) await hs('__hs.camp.choose()'); }
    else if (at === 'brief' || at === 'battle') await hs(`__hs.camp.quick('{"wounds":{"0":1},"coins":[["The primary objective",300]]}')`); else await hs('__hs.camp.choose()');
  }
  await p.goto(`${url}#/campaign/${await hs<string>('__hs.camp.id()')}/go`); await p.waitForFunction("document.querySelector('.town-round') && !document.querySelector('.usual.thinking')", undefined, { timeout: 60_000 }); await p.waitForTimeout(300);
  await named(p); await shot(p, `town-${size[0]}`);
  for (const place of ['The Grand Hall', 'The Chapel', 'The Stronghold', 'The Training Grounds', 'The Arcane Spire']) { await press(p, new RegExp(`^${place}`), 'Enter', 400); await named(p); await shot(p, `town-${place.split(' ').at(-1)}-${size[0]}`); await press(p, /^Back to Town/, 'Enter', 400); }
  await dialog(p, /^Equipment/);
  await p.waitForFunction("!document.querySelector('.usual.thinking')"); const purse = await hs<number>('__hs.camp.state().parties[0].coins');
  await press(p, /^Do the usual/, 'Enter', 600); check(await hs<number>('__hs.camp.state().parties[0].coins') < purse, 'the usual round does nothing');
  await p.waitForFunction("!document.querySelector('.usual.thinking')"); await press(p, /^Leave Town/, 'Enter', 500);
  if (await p.locator('dialog[open]').count()) await press(p, /^Leave Town/, 'Enter', 800);
  await hs('__hs.camp.settled()'); check(await hs<number>('__hs.camp.state().n') === 2, 'the party does not leave Town');
  await p.context().close();
}
async function options(size: readonly [number, number]): Promise<void> {
  const p = await open(size); await press(p, /^Settings/, 'Enter', 400); await named(p);
  const groups = await p.locator('[role=radiogroup]').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')));
  const kept0 = await p.evaluate(() => localStorage.getItem('heraldry.settings'));
  for (let i = 0; i < 60; i++) { const s = await tabTo(p, (x) => x.role === 'radio', 1); if (s) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(60); await kept(p, `an arrow on ${s.name}`); } await p.keyboard.press('Tab'); if ((await focus(p)).lost) break; }
  check(groups.length > 3 && groups.every(Boolean), 'the settings have no names', groups);
  check(await p.evaluate(() => localStorage.getItem('heraldry.settings')) !== kept0, 'the arrows change nothing');
  const switches = await p.locator('[role=switch]').count(); check(switches > 0, 'no switches');
  await p.context().close();
}
async function codex(size: readonly [number, number]): Promise<void> {
  const p = await open(size); await press(p, /^Codex/, 'Enter', 600);
  check((await focus(p)).tag === 'h1', 'the heading of a new screen does not take the focus', await focus(p));
  await p.keyboard.press('/'); await p.waitForTimeout(100); check((await focus(p)).tag === 'input', 'the key / does not reach the search', await focus(p));
  await p.keyboard.type('Flanking', { delay: 30 }); await p.waitForTimeout(500);
  check(await p.locator('.hits button').count() > 0, 'nothing was found');
  const said = await p.evaluate(() => (window as any).__said as string[]); check(said.some((x) => /\d+|result|found/i.test(x)), 'the number of results is never said', said.slice(-3)); await named(p);
  check(said.some((x) => /^\d+ results?\.$/.test(x)), 'the search does not say how many results it found', said.slice(-3));
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(100); const f = await focus(p); check(f.tag === 'button', 'the arrow does not reach the first result', f); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  await kept(p, 'a result is opened'); check(/Flank/i.test(await p.locator('#app').innerText()), 'the entry does not open'); await named(p); await shot(p, `codex-${size[0]}`);
  await p.context().close();
}
/** On a phone the list of squares ends where the dock begins, and what an open sheet covers cannot be reached. */
async function covered(): Promise<void> {
  for (const size of [[360, 640], [390, 844]] as const) for (const list of [false, true]) {
    where = `covered ${size.join('x')}${list ? ' with the list' : ''}`; const p = await open(size, '#demo/act', { taught: true, list });
    await ready(p); await p.waitForTimeout(200); await p.keyboard.press('f'); await p.waitForTimeout(300);
    check(await p.evaluate(() => [...document.querySelectorAll('.who, .last')].every((e) => !!e.closest('[inert]')) && ![...document.querySelectorAll('.grp')].some((e) => e.closest('[inert]'))), 'the portraits can be reached under the open sheet, or the bar cannot');
    await p.keyboard.press('m'); await p.waitForTimeout(200); await p.keyboard.press('1'); await p.waitForTimeout(400); await tabTo(p, /^[A-Z]+\d+, /, 60);
    const [low, top] = await p.evaluate(() => [document.querySelector('.mirror')!.getBoundingClientRect().bottom, document.querySelector('.dock')!.getBoundingClientRect().top]); check(low <= top + 1, 'the list of squares runs under the dock:', `${Math.round(low)} over ${Math.round(top)}`);
    await p.context().close();
  }
}
/** With reduced motion nothing on the page moves, whether the device or the player asks for it. */
async function still(): Promise<void> {
  for (const [name, keep, more] of [['the device', { taught: true }, { reducedMotion: 'reduce' }], ['the player', { taught: true, still: 'on' }, {}]] as [string, Record<string, unknown>, BrowserContextOptions][]) {
    where = `still for ${name}`; const p = await open([390, 844], '#demo/act', keep, more); await p.waitForTimeout(500);
    check(await p.evaluate(() => document.documentElement.dataset.still) === 'yes', 'the page does not know'); 
    check(await p.evaluate(() => document.getAnimations().length) === 0, 'something moves', await p.evaluate(() => document.getAnimations().map((a) => (a as any).animationName ?? 'transition').join()));
    await p.context().close();
  }
}

/* ----------------------------------------------------------------- screens */

/** What audit() does not look for: controls that lie over one another, or outside what can be scrolled to, and words cut off at the edge of their box. */
const shape = (p: Page): Promise<{ over: string[]; off: string[]; clipped: string[]; wide: string[]; shear: string[]; piled: string[]; torn: string[]; board: string }> => p.evaluate(() => {
  const top = document.querySelector('dialog[open]') ?? document.body, say = (e: Element): string => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).split(' ')[0]} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 28)}"`;
  const seen = (e: Element): boolean => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && !e.closest('.sr, [inert], .mirror:not(.on)') && e.checkVisibility({ contentVisibilityAuto: true }); }; // What a closed part keeps has a box, and is not on the page.
  const rolls = (e: Element, axis: 'X' | 'Y'): Element | null => { for (let x = e.parentElement; x; x = x.parentElement) { const s = getComputedStyle(x); if (/auto|scroll/.test(axis === 'X' ? s.overflowX : s.overflowY) && /* A row that slides sideways is said to scroll both ways. */ !(axis === 'Y' && x.matches('.targets') && x.scrollHeight <= x.clientHeight + 1)) return x; } return null; };
  const c = [...top.querySelectorAll('button, input, select, textarea, summary, a[href]')].filter(seen), over: string[] = [], off: string[] = [];
  for (const e of c) {
    const r = getComputedStyle(e).display === 'inline' && e.getClientRects().length > 1 ? e.getClientRects()[0] : e.getBoundingClientRect(), v = rolls(e, 'Y'), h = rolls(e, 'X');
    if ((r.right > innerWidth + 1 || r.left < -1) && !h) off.push(`${say(e)} ${Math.round(r.left)} to ${Math.round(r.right)}`);
    if ((r.bottom > innerHeight + 1 || r.top < -1) && !v) off.push(`${say(e)} ${Math.round(r.top)} to ${Math.round(r.bottom)} high`);
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) continue;
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!t || e.contains(t) || t.contains(e) || t.closest('label')?.contains(e)) continue;
    const box = v?.getBoundingClientRect(), y = r.top + r.height / 2; if (box && (y < box.top || y > box.bottom)) continue;
    // Half of it is scrolled out, just at the edge: it is looked at again where a player would scroll it to.
    if (box && Math.min(y - box.top, box.bottom - y) < 2) { const was = v!.scrollTop; e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect(), u = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); v!.scrollTop = was; if (u && (e.contains(u) || u.contains(e))) continue; }
    over.push(`${say(e)} under ${say(t)}`);
  }
  const clipped = [...top.querySelectorAll('button, h1, h2, h3, p, b, span, td, th, small, dt, dd, li')].filter((e) => seen(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue!.trim())).filter((e) => { const s = getComputedStyle(e); return /hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0; }).map((e) => `${say(e)} ${e.scrollWidth} in ${e.clientWidth}`);
  // Words that the edge of a box above them cuts off, and words that lie over other words.
  const torn = new Set<string>(), runs: { e: Element; t: string; r: DOMRect }[] = [], walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement!; if (!n.nodeValue!.trim() || !seen(e) || e.closest('svg, script, style, [aria-hidden=true], .opening')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    // A word broken in the middle: more lines than words.
    const lines = new Set([...g.getClientRects()].map((b) => Math.round(b.top))).size; if (lines > n.nodeValue!.trim().split(/[\s-]+/).length) torn.add(`"${n.nodeValue!.trim().slice(0, 28)}" on ${lines} lines`);
    for (const b of g.getClientRects()) if (b.width > 3 && b.height > 3 && b.bottom > 0 && b.top < innerHeight) runs.push({ e, t: n.nodeValue!.trim().slice(0, 28), r: b });
  }
  const shear = new Set<string>(), piled = new Set<string>();
  for (const { e, t, r } of runs) for (let x: Element | null = e; x && x !== document.body; x = x.parentElement) {
    const s = getComputedStyle(x); if (/auto|scroll/.test(s.overflowX + s.overflowY)) break; if (s.position === 'fixed') break;
    const b = x.getBoundingClientRect(); if (b.width < 3 || b.height < 3 || x.matches('.facts-line, .sr, thead')) break; // Only for a screen reader, or facts that give way by design: the objectives have them all.
    if (/hidden|clip/.test(s.overflowX) && (r.right > b.right + 2 || r.left < b.left - 2) && s.textOverflow !== 'ellipsis') { shear.add(`"${t}" in ${say(x).slice(0, 30)} by ${Math.round(Math.max(r.right - b.right, b.left - r.left))}`); break; }
    if (/hidden|clip/.test(s.overflowY) && (r.bottom - r.height * 0.22 > b.bottom || r.top + r.height * 0.22 < b.top)) { shear.add(`"${t}" in ${say(x).slice(0, 30)} from above or below`); break; }
  }
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length && j < i + 60; j++) {
    const a = runs[i], b = runs[j]; if (a.e === b.e) continue; // A button that stands within the words is looked at too.
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w <= 3 || h <= Math.min(a.r.height, b.r.height) * 0.45) continue;
    // Only what can be seen at that place counts: a sheet or a foot that lies over the page covers it on purpose.
    const cx = Math.max(a.r.left, b.r.left) + w / 2, cy = Math.max(a.r.top, b.r.top) + h / 2, hit = document.elementsFromPoint(cx, cy);
    // Words that stick out of their own narrow column are not found at that place, but they are drawn there.
    const inside = (x: Element): boolean => { const q = rolls(x, 'Y')?.getBoundingClientRect(); for (let y = x.parentElement; y; y = y.parentElement) if (/hidden|clip/.test(getComputedStyle(y).overflowY)) { const v = y.getBoundingClientRect(); if (cy < v.top || cy > v.bottom || cx < v.left || cx > v.right) return false; /* Cut away there, and not drawn. */ } return !q || (cy > q.top && cy < q.bottom); }, sticks = (x: { e: Element; r: DOMRect }): boolean => !hit.includes(x.e) && inside(x.e) && getComputedStyle(x.e).overflowX === 'visible' && x.r.right > x.e.getBoundingClientRect().right + 3; if ((sticks(a) && hit.includes(b.e)) || (sticks(b) && hit.includes(a.e))) piled.add(`"${a.t}" and "${b.t}"`);
    if (hit.includes(a.e) && hit.includes(b.e)) { const k = hit.findIndex((x) => x === a.e || x === b.e), low = hit.findIndex((x, n) => n > k && (x === a.e || x === b.e)); if (hit.slice(k, low).every((x) => { const c = getComputedStyle(x).backgroundColor; return c === 'transparent' || /[,/] ?0\)$/.test(c); })) piled.add(`"${a.t}" and "${b.t}"`); }
  }
  const wide = [...top.querySelectorAll('.scroll, .sheet-body, .dock, .log, .statbar')].filter((e) => seen(e) && e.scrollWidth > e.clientWidth + 1).map((e) => `${say(e).slice(0, 24)} ${e.scrollWidth} in ${e.clientWidth}`);
  const m = document.querySelector('.map')?.getBoundingClientRect();
  return { over, off, clipped, wide, shear: [...shear], piled: [...piled], torn: [...torn], board: m ? `${Math.round(m.width)}x${Math.round(m.height)}` : '' };
});
async function measure(p: Page, short = false): Promise<void> {
  const a = await audit(p), b = await shape(p);
  check(a.wide <= 0, 'the page is wider than the screen by', a.wide); check(a.tall <= 0, 'the root scrolls by', a.tall);
  for (const [k, what] of [['lost', 'content outside the part that scrolls'], ['small', 'controls under 44 pixels'], ['cut', 'words stick out of'], ['nameless', 'controls with no name'], ['faint', 'text under 4.5 to 1'], ['twice', 'ids used twice']] as const) check(!a[k].length, what, a[k].slice(0, 5));
  check(!b.over.length, 'controls lie under something', b.over.slice(0, 4)); check(!b.off.length, 'controls off the screen', b.off.slice(0, 4)); check(!b.clipped.length, 'words cut off', b.clipped.slice(0, 5)); check(!b.wide.length, 'too wide for its place', b.wide);
  check(!b.shear.length, 'words cut off by the box around them', b.shear.slice(0, 6)); check(!b.piled.length, 'words over other words', b.piled.slice(0, 5)); check(!b.torn.length, 'words torn apart', b.torn.slice(0, 5));
  if (b.board && !short) { const [w, h] = b.board.split('x').map(Number); check(w > 150 && h > 100, 'hardly anything is left of the map', b.board); }
}
/** The question itself has to be on the screen: while events play, only Skip is. */
async function asked(p: Page, s: string): Promise<void> {
  const over = s.endsWith('/over'), on = await p.waitForFunction((x) => { const n = (window as any).__hs.now(); return n && !n.playing && (x ? n.over : n.ask); }, over, { timeout: 12_000 }).then(() => true, () => false);
  check(on, 'the question never comes'); await p.waitForTimeout(400);
}
async function screens(size: readonly [number, number], name: string, keep: Record<string, unknown>): Promise<void> {
  where = `${size.join('x')} ${name}`; const p = await open(size, '', { taught: true, ...keep });
  for (const s of SCREENS) { where = `${size.join('x')} ${name} ${s || 'title'}`; await p.evaluate((x) => { location.hash = x; }, s); await p.waitForTimeout(280); if (s.startsWith('#demo')) await asked(p, s); await measure(p); await shot(p, where.replace(/\W+/g, '-')); }
  for (const [what, s, b] of OVERLAYS) { where = `${size.join('x')} ${name} ${what}`; await p.evaluate((x) => { location.hash = x; }, s); await asked(p, s); await p.locator('.status button', { hasText: b === 'Menu' ? 'Menu' : /./ }).first().click(); await p.waitForTimeout(350); check(await p.locator('dialog[open]').count(), 'it does not open'); await measure(p); await named(p); await shot(p, where.replace(/\W+/g, '-')); await p.keyboard.press('Escape'); await p.waitForTimeout(200); }
  await p.context().close();
}

/** Looks at what stands open now: the shape of it, and what a screen reader is given. */
async function look(p: Page, name: string): Promise<void> {
  const was = where; where = `${was} ${name}`; await p.waitForTimeout(260); await measure(p, true); await named(p);
  // What one part says of another has to lead somewhere, and nothing may be a control within a control.
  const odd = await p.evaluate(() => { const l: string[] = []; for (const a of ['aria-controls', 'aria-labelledby', 'aria-describedby']) for (const e of document.querySelectorAll(`[${a}]`)) for (const id of e.getAttribute(a)!.split(/\s+/)) if (id && !document.getElementById(id) && !(a === 'aria-controls' && (e.getAttribute('aria-expanded') === 'false' || e.getAttribute('aria-selected') === 'false'))) l.push(`${a}=${id}`); for (const e of document.querySelectorAll('button button, button a[href], a[href] button, button input')) l.push(`a control within a control: ${(e.textContent ?? '').slice(0, 30)}`); for (const e of document.querySelectorAll('[role=radio]')) if (!e.closest('[role=radiogroup]')) l.push(`a radio without a group: ${(e.textContent ?? '').slice(0, 30)}`); for (const e of document.querySelectorAll('img')) if (!e.hasAttribute('alt')) l.push('a picture without a word about it'); return [...new Set(l)]; });
  check(!odd.length, 'the page tells a screen reader what is not so:', odd.slice(0, 5));
  await shot(p, where.replace(/\W+/g, '-')); where = was;
}
/** The pages that no address leads to: each page of the maker, the setup, the sheets of a battle, its report, and the campaign with its Town. */
async function rooms(size: readonly [number, number], keep: Record<string, unknown>): Promise<void> {
  where = `rooms ${size.join('x')} ${Object.values(keep).join(' ') || 'plain'}`;
  let p = await open(size, '#heroes', { taught: true, ...keep });
  await p.getByRole('button', { name: /^Make a Hero/ }).first().click(); await p.waitForSelector('.maker');
  for (let i = 0; i < 16; i++) {
    const at = await p.locator('.maker-head h2').innerText(); await look(p, `maker ${at}`); if (at === 'Hero record') break;
    const mine = p.locator('.page-foot button:not([aria-disabled=true])', { hasText: /^Choose for me$/ }); if (await mine.count()) { await mine.first().click(); await p.waitForTimeout(150); if (at !== 'Levels') await look(p, `maker ${at} chosen`); }
    await p.locator('.page-foot .btn.main').click(); await p.waitForFunction((x) => document.querySelector('.maker-head h2')?.textContent?.trim() !== x, at, { timeout: 8000 }).catch(() => check(false, 'the next page does not open after', at));
  }
  await p.context().close();
  p = await open(size, '#skirmish', { taught: true, ...keep });
  await p.getByRole('button', { name: /Strongbox/ }).first().click(); await look(p, 'briefing'); for (const row of ['Scenario', 'Variants']) { await p.locator('.scroll', { hasText: row }).getByText(row, { exact: true }).last().scrollIntoViewIfNeeded().catch(() => {}); await look(p, `briefing at ${row}`); }
  for (const b of await p.locator('.scroll button[aria-haspopup], .scroll .btn').all()) { if (!(await b.isVisible().catch(() => false))) continue; const n = (await b.innerText()).replace(/\s+/g, ' ').slice(0, 20); await b.click().catch(() => {}); await p.waitForTimeout(250); if (await p.locator('dialog[open]').count()) { await look(p, `briefing sheet ${n}`); await p.keyboard.press('Escape'); await p.waitForTimeout(250); } }
  await p.context().close();
  p = await open(size, '#demo/act', { taught: true, ...keep }); await asked(p, 'act');
  for (const k of ['m', 'f', 'p', 'i', 'o']) { await p.keyboard.press(k); await look(p, `group ${k}`); const b = p.locator('.dock .action, .dock .opts button').first(); if (await b.count()) { await b.click().catch(() => {}); await look(p, `chosen ${k}`);
      // What the choice would do is on the screen before it is made, and not under something.
      const first = await p.locator('.dock').evaluate((d) => { const e = d.querySelector('.choosing-body .odds, .choosing-facts .odds, .choosing-body .way, .choosing-body .quiet, .choosing-body .ask, .choosing-body .target'); if (!e) return ''; const l = document.createRange(); l.selectNodeContents(e); const r = [...l.getClientRects()].find((y) => y.width > 8 && y.height > 8) ?? e.getBoundingClientRect(), x = document.elementFromPoint(r.left + 4, r.top + r.height / 2); return x && (e.contains(x) || x.contains(e)) && !x.matches('.choosing-end') ? '' : `${e.className} at ${Math.round(r.top)}`; }).catch(() => ''); check(!first, `what the choice does cannot be seen, chosen ${k}:`, first);
      // Whoever can be chosen has to be seen when the focus comes to them, and not lie under the buttons that end the choice.
      const t = p.locator('.dock .target'); for (let n = 0; n < Math.min(3, await t.count()); n++) { await t.nth(n).focus(); await p.waitForTimeout(80); const hid = await t.nth(n).evaluate((e) => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return x && (e.contains(x) || x.contains(e)) ? '' : `${e.textContent!.slice(0, 24)} at ${Math.round(r.top)}`; }); check(!hid, `a target cannot be seen with the focus on it, chosen ${k}:`, hid); } } for (let n = 0; n < 3; n++) await p.keyboard.press('Escape'); }
  if (await p.locator('dialog[open]').count()) await p.keyboard.press('Escape');
  await p.locator('.who').first().click(); await look(p, 'a Hero'); await p.keyboard.press('Escape');
  await p.context().close();
  p = await open(size, '#campaign', { taught: true, ...keep }); const hs = <T,>(js: string): Promise<T> => p.evaluate(js) as Promise<T>;
  await hs(`__hs.camp.start('{"mode":"solo","seed":11,"name":"Quiet Bell","size":3}')`); await hs('__hs.camp.settled()');
  await p.goto(`${url}#/campaign/${await hs<string>('__hs.camp.id()')}/go`); await p.waitForTimeout(500);
  const met = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const at = await hs<string>('__hs.camp.place()'), a = await hs<string | undefined>('__hs.camp.ask()?.at'), k = `${at} ${a ?? ''}`;
    if (at === 'town' && a === 'town.act') break;
    if (at === 'wait') { await hs('__hs.camp.settled()'); continue; }
    if (!met.has(k)) { met.add(k); await look(p, `campaign ${k}`); }
    if (at === 'home') { if (!(await hs('__hs.camp.read()'))) await hs('__hs.camp.choose()'); } else if (at === 'brief' || at === 'battle') await hs(`__hs.camp.quick('{"wounds":{"0":1},"coins":[["The primary objective",300]]}')`); else await hs('__hs.camp.choose()');
  }
  await p.waitForFunction("document.querySelector('.town-round') && !document.querySelector('.usual.thinking')", undefined, { timeout: 60_000 }); await look(p, 'town');
  for (const place of await p.locator('.places button').allInnerTexts()) {
    const n = place.split('\n').find((x) => /[a-z]/.test(x))!.trim(); await p.locator('.places button', { hasText: n }).first().click(); await look(p, `town ${n}`);
    const back = p.getByRole('button', { name: /^Back to Town/ }); if (await back.count()) await back.first().click(); else await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  }
  await p.getByRole('button', { name: /^Equipment/ }).first().click(); await look(p, 'town Equipment');
  await p.context().close();
}
/** What the board shows about somebody has to stand in the list as well. */
async function states(): Promise<void> {
  where = 'states 1440x900';
  for (const s of ['act', 'crowd', 'caster', 'react']) {
    const p = await open([1440, 900], `#demo/${s}`, { taught: true, list: true }); await asked(p, s);
    // The piece on the map shows a condition, and that somebody has acted: the list has to say it too.
    const r = await p.evaluate(() => { const v = (window as any).__hs.state(), rows = [...document.querySelectorAll('.mirror li button')].map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '')); return v.units.filter((u: any) => u.at === 'in').map((u: any) => ({ name: u.name, cond: u.cond.map((c: any) => c.c as string), acted: !!u.acted, rests: v.groups.some((g: any) => g.n === u.group && !g.awake), row: rows.find((x) => x.startsWith(`${u.name},`)) ?? '' })); }) as { name: string; cond: string[]; acted: boolean; rests: boolean; row: string }[];
    check(r.length > 1 && r.every((x) => x.row), `somebody on the map is not in the list at ${s}`, r.filter((x) => !x.row).map((x) => x.name));
    const mute = r.filter((x) => x.cond.some((c) => !x.row.toLowerCase().includes(c.replace(/-/g, ' ')))); check(!mute.length, `the list does not say the conditions at ${s}`, mute.map((x) => `${x.cond.join()}: "${x.row}"`));
    const asleep = r.filter((x) => x.rests !== /Resting/.test(x.row)); check(!asleep.length, `the list does not say who is Resting at ${s}`, asleep.map((x) => x.row));
    const spent = r.filter((x) => x.acted && !/acted/i.test(x.row)); check(!spent.length, `the list does not say who has acted at ${s}`, spent.map((x) => x.row));
    await shot(p, `states-${s}`); await p.context().close();
  }
}

/** Sheets that open and close at almost the same moment never lead out of the game. */
async function sheets(size: readonly [number, number]): Promise<void> {
  where = `sheets ${size.join('x')}`; const p = await open(size, '#demo/act', { taught: true }); await asked(p, 'act');
  for (const gap of [0, 1, 3, 5, 10, 30]) { for (let n = 0; n < 8; n++) { await p.evaluate(async (ms) => { const w = (): Promise<void> => new Promise((f) => { setTimeout(f, ms); }); ([...document.querySelectorAll('.status button')].find((b) => /Menu/.test(b.textContent!)) as HTMLElement).click(); await w(); (document.querySelector('dialog[open] button') as HTMLElement | null)?.click(); await w(); }, gap).catch(() => {}); } await p.waitForTimeout(400); check(/#\/?demo/.test(p.url()), `the player is thrown out with a gap of ${gap} ms, to`, p.url().slice(-20)); if (!/demo/.test(p.url())) break; }
  await p.context().close();
}

/** Every stop of the Tab key on every screen, and in the sheets over a battle: it has a name, a ring that shows, and nothing lies over it. */
async function tabs(size: readonly [number, number], keep: Record<string, unknown>): Promise<void> {
  const p = await open(size, '', { taught: true, ...keep });
  const walk = async (name: string): Promise<void> => {
    where = `tabs ${size.join('x')} ${Object.values(keep).join(' ') || 'plain'} ${name}`; let first = '', stops = 0;
    for (let i = 0; i < 90; i++) {
      await p.keyboard.press('Tab'); presses++; await p.waitForTimeout(25);
      let s = await focus(p); if (!s.lost && (s.off || s.under)) { await p.waitForTimeout(200); s = await focus(p); }
      if (s.lost) continue;
      const k = `${s.tag} "${s.name.slice(0, 40)}" ${s.box}`; if (k === first) break; first ||= k; stops++;
      check(s.name || s.tag === 'canvas' || s.tag === 'div', 'a stop of the Tab key has no name', k); check(s.ring, 'the focus cannot be seen on', k); check(!s.off, 'the focus is off the screen on', k); check(!s.under, 'the focus lies under something:', `${k} under ${s.under}`);
    }
    check(stops > 0, 'Tab reaches nothing');
  };
  for (const s of SCREENS) { await p.evaluate((x) => { location.hash = x; }, s); await p.waitForTimeout(300); if (s.startsWith('#demo')) await asked(p, s); await walk(s || 'title'); }
  await p.evaluate(() => { location.hash = '#demo/act'; }); await asked(p, 'act');
  for (const [name, open1] of [['menu', () => p.locator('.status button', { hasText: 'Menu' }).first().click()], ['a Hero', () => p.locator('.who').first().click()]] as [string, () => Promise<void>][]) { await open1(); await p.waitForTimeout(350); await walk(name); await p.keyboard.press('Escape'); await p.waitForTimeout(250); }
  await p.context().close();
}
/** The sheet of each Hero of the book from the briefing holds their name whole, however long it is. */
async function heroes(size: readonly [number, number], keep: Record<string, unknown>): Promise<void> {
  where = `heroes ${size.join('x')} ${Object.values(keep).join(' ') || 'plain'}`; const p = await open(size, '#skirmish', { taught: true, ...keep });
  await p.getByRole('button', { name: /Strongbox/ }).first().click(); await p.waitForTimeout(400);
  // The parties are dealt: each name of the book is written into the same heading, one after another.
  const all = [...new Set((JSON.parse(readFileSync(join(import.meta.dirname, '../../data/generated/heroes.json'), 'utf8')) as { name: string }[]).map((h) => h.name))];
  await p.locator('.scroll .troop button, .scroll button:has(.face)').first().click(); await p.waitForTimeout(400); check(await p.locator('dialog[open]').count() === 1, 'the sheet of a Hero does not open');
  const wide = await p.evaluate((names) => { const d = document.querySelector('dialog[open]')!, h = [...d.querySelectorAll('h1, h2, h3')].find((e) => names.includes(e.textContent!.trim())); if (!h) return ['no heading with the name']; const n = [...h.childNodes].find((x) => x.nodeType === 3 && x.nodeValue!.trim())! as Text, was = n.nodeValue; const l = names.filter((x) => { n.nodeValue = x; const g = document.createRange(); g.selectNodeContents(n); return [...g.getClientRects()].some((b) => b.right > innerWidth - 2); }); n.nodeValue = was; return l; }, all);
  check(!wide.length, 'a name is cut off at the edge of the sheet:', `${wide.length} of ${all.length}: ${wide.slice(0, 8).join(', ')}`); await shot(p, where.replace(/\W+/g, '-'));
  await p.context().close();
}
/** What a Power or an item does, and what is asked, stand on the screen as soon as it is chosen, without a scroll. */
async function chosen(size: readonly [number, number], keep: Record<string, unknown>): Promise<void> {
  for (const [s, k, b] of [['caster', 'p', /Arcane Dart/], ['act', 'i', /Acid/]] as [string, string, RegExp][]) {
    where = `large ${size.join('x')} ${Object.values(keep).join(' ')} ${s}`; const p = await open(size, `#demo/${s}`, { taught: true, ...keep }); await asked(p, s);
    await p.keyboard.press(k); await p.waitForTimeout(200); await p.locator('.dock button', { hasText: b }).first().click(); await p.waitForTimeout(350);
    const hid = await p.evaluate(() => [...document.querySelectorAll('.choosing-body p.quiet, .choosing-body p.ask, .choosing-facts p')].filter((e) => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getClientRects()[0]; if (!r) return false; const x = document.elementFromPoint(r.left + 3, r.top + r.height / 2); return !(x && (e.contains(x) || x.contains(e))) || !e.closest('.dock')!.contains(x); }).map((e) => e.textContent!.slice(0, 50)));
    check(!hid.length, 'what the choice does is out of sight:', hid);
    const cut = await p.evaluate(() => [...document.querySelectorAll('.choosing .give')].filter((e) => e.scrollWidth > e.clientWidth + 1 && !e.querySelector('.targets')?.matches(':where(.targets)') || [...e.querySelectorAll('.target')].some((t) => getComputedStyle(t.parentElement!).display === 'grid' && t.getBoundingClientRect().right > e.getBoundingClientRect().right + 1)).map((e) => `${e.scrollWidth} in ${e.clientWidth}`));
    check(!cut.length, 'the targets are cut off at the side:', cut); await shot(p, where.replace(/\W+/g, '-')); await p.context().close();
  }
}

const story = async (k: string, tag: string, run: () => Promise<void>): Promise<void> => { if (only && only !== k) return; where = `${k} ${tag}`; presses = 0; try { await run(); } catch (e) { check(false, 'the story stops:', (e as Error).message.split('\n').slice(0, 5).join(' ').slice(0, 400)); } };
const one = opt('size')?.split('x').map(Number) as unknown as readonly [number, number] | undefined;
for (const size of one ? [one] : [[1440, 900], [390, 844]] as const) {
  const tag = size.join('x');
  await story('battle', tag, () => battle(size, 3)); await story('hero', tag, () => hero(size)); await story('town', tag, () => town(size)); await story('settings', tag, () => options(size)); await story('codex', tag, () => codex(size));
}
await story('still', '', still); await story('covered', '', covered);
for (const size of one ? [one] : SIZES) { await story('screens', size.join('x'), () => screens(size, 'plain', {})); await story('screens', size.join('x'), () => screens(size, 'largest', { text: 150 })); }
// 200% zoom halves the page that a desktop shows.
if (!one) { await story('screens', '360x640', () => screens([360, 640], 'contrast', { contrast: 'on', list: true })); await story('screens', '720x450', () => screens([720, 450], 'zoomed', {})); await story('screens', '590x410', () => screens([590, 410], 'zoomed', {})); for (const size of [[720, 450], [590, 410]] as const) await story('screens', size.join('x'), () => screens(size, 'zoomed largest', { text: 150 })); }
await story('states', '', states); await story('sheets', '', () => sheets([360, 640]));
for (const size of one ? [one] : [...SIZES, [720, 450], [590, 410]] as const) for (const keep of [{ text: 150 }, {}] as Record<string, unknown>[]) await story('rooms', size.join('x'), () => rooms(size, keep));
// The whole battle again on the smallest phone with the largest text, and every stop of the Tab key where the most is covered.
if (!one) await story('battle', '360x640 large', () => battle([360, 640], 2, { text: 150 }));
for (const [size, keep] of (one ? [[one, { text: 150 }]] : [[[360, 640], { text: 150 }], [[1180, 820], { text: 150 }], [[390, 844], {}], [[1440, 900], {}]]) as [readonly [number, number], Record<string, unknown>][]) await story('tabs', size.join('x'), () => tabs(size, keep));
for (const size of one ? [one] : [[360, 640], [390, 844], [1180, 820]] as const) await story('heroes', size.join('x'), () => heroes(size, { text: 150 }));
for (const [size, text] of (one ? [[one, 150]] : [[[360, 640], 150], [[1180, 820], 125], [[1180, 820], 150], [[1440, 900], 100], [[1440, 900], 150], [[820, 1180], 150]]) as [readonly [number, number], number][]) await story('large', size.join('x'), () => chosen(size, { text }));
await browser.close();
console.log(bad ? `${bad} of ${good + bad} checks failed.` : `All ${good} checks passed.`);
process.exit(bad ? 1 : 0);
