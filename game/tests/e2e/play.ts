// Whole battles in real browsers, from the built file: from the title to the report by taps, with a reload in the middle and an undo.
// node tests/e2e/play.ts [chromium firefox webkit] [--file=path] [--shots=folder] [--only=learn|strongbox|play] [--size=390x844]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Locator, Page } from 'playwright';
import { ALL, launch, type BrowserName } from '../../tools/browsers.ts';

const args = process.argv.slice(2), opt = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const url = pathToFileURL(opt('file') ?? join(import.meta.dirname, '../../dist/heraldry.html')).href, names = args.filter((a): a is BrowserName => (ALL as string[]).includes(a)), shots = opt('shots');
if (shots) mkdirSync(shots, { recursive: true });
const PHONE = [390, 844] as const, DESK = [1440, 900] as const;

let bad = 0, good = 0, where = '';
const check = (ok: unknown, what: string, more: unknown = ''): void => { if (ok) good++; else { bad++; console.log(`  FAIL ${where}: ${what}${more === '' ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); } };
type Hs = { state(): any; now(): { ask: string | null; n: number; playing: boolean; phase: string; round: number; over: boolean; lesson: string | null } | null; options(): string | null; where(sq: number): { x: number; y: number; seen: boolean } | null; plan(): unknown; check(): string; text(): string };
declare const __hs: Hs;
type Act = { say: string; answer: { act?: { k: string; path?: number[][]; tgt?: unknown; sels?: { u?: number[]; o?: number[] }[]; [x: string]: unknown }; pick?: string[] } };

async function open(b: Browser, [width, height]: readonly [number, number]): Promise<Page> {
  const touch = width < 900, c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: b.browserType().name() === 'chromium' && touch ? 2 : 1, ...(touch ? { hasTouch: true } : {}) }), p = await c.newPage();
  p.on('pageerror', (e) => check(false, 'an error', `${e.message} ${e.stack?.split('\n')[1] ?? ''}`));
  p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/execution of microtasks on this page was reordered/.test(m.text())) check(false, 'a message in the console', m.text()); });
  p.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) check(false, 'a request to the network', r.url()); });
  p.setDefaultTimeout(20_000);
  await p.goto(url); await p.waitForSelector('#hs-run', { state: 'attached' }); await p.waitForSelector('h1');
  return p;
}
/** Keeps time in the page, frame by frame: how long nothing at all could be done, and how long each Monster Phase played. */
const watch = (p: Page): Promise<void> => p.evaluate(() => {
  const w = window as any; if (w.__watch) return; const all = (w.__watch = { waits: [] as number[], monster: [] as { ms: number; awake: number; acted: number }[], plays: [] as number[] }); let from = 0, phase = 0, play = 0, last = performance.now(), awake = 0;
  const tick = (): void => {
    const t = performance.now(), n = __hs.now(), dt = t - last; last = t;
    if (n && !n.over) {
      if (!n.ask && !n.playing && !n.lesson) from += dt; else if (from) { all.waits.push(from); from = 0; }
      if (n.playing) play += dt; else if (play) { all.plays.push(play); play = 0; }
      // The Hero's own reactions stop the phase, and that time is the player's.
      if (n.phase === 'monster') { if (!phase) { const s = __hs.state(); awake = s.units.filter((u: any) => u.side === 2 && u.at === 'in' && u.hp > 0 && s.groups.find((g: any) => g.n === u.group)?.awake).length; } if (n.playing || !n.ask) phase += dt; } else if (phase) { all.monster.push({ ms: Math.round(phase), awake, acted: 0 }); phase = 0; }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
interface Robot { p: Page; tag: string; taps: number; shot(name: string, once?: boolean): Promise<void>; seen: Set<string> }
const robot = (p: Page, tag: string): Robot => { const seen = new Set<string>(), r: Robot = { p, tag, taps: 0, seen, async shot(name, once = true) { if (!shots || (once && seen.has(name))) return; seen.add(name); await p.screenshot({ path: join(shots, `${tag}-${name}.png`) }); } }; return r; };
const tap = async (r: Robot, l: Locator): Promise<void> => { r.taps++; await l.click(); };
let glides = 0;
/** Presses the map at a square. False when it lies outside the view. */
async function press(r: Robot, sq: number): Promise<boolean> {
  // The map may still glide after a move: press only what stands still, as a player does.
  let at = await r.p.evaluate((q) => __hs.where(q), sq), still = 0;
  for (let i = 0; i < 60 && still < 3; i++) { await r.p.waitForTimeout(30); const b = await r.p.evaluate((q) => __hs.where(q), sq); still = JSON.stringify(b) === JSON.stringify(at) ? still + 1 : 0; if (!still && i > 0) glides++; at = b; }
  if (!at?.seen) return false;
  const top = await r.p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, at); if (top !== 'CANVAS') return false;
  r.taps++; await r.p.mouse.click(at.x, at.y); await r.p.waitForTimeout(60); return true;
}
const main = (r: Robot): Locator => r.p.locator('.dock .btn.main:not([aria-disabled=true])').last();
const now = (r: Robot): Promise<ReturnType<Hs['now']>> => r.p.evaluate(() => __hs.now());
/** Until something can be done. Resolves with the question on the screen, 'lesson', or 'over'. */
async function ready(r: Robot, skip: boolean): Promise<string> {
  for (let i = 0; i < 1200; i++) {
    const n = await now(r);
    if (n?.lesson) return 'lesson'; if (n?.over) return 'over'; if (n?.ask && !n.playing) return n.ask;
    if (n?.playing) { if (n.phase === 'monster') await r.shot(`monsters-${n.round}-${Math.floor(i / 12)}`, true); if (skip) { const b = r.p.locator('.dock .btn.main', { hasText: 'Skip' }); if (await b.count()) await b.click({ timeout: 400 }).catch(() => {}); } }
    await r.p.waitForTimeout(40);
  }
  // Whether the battle went on, and whether the browser gave the page any frames, tell a fault of the game from a machine that is too busy.
  const e = await r.p.evaluate(async () => { const at = (): string => `turn ${__hs.state().turnNo}, line "${document.querySelector('button.last')?.textContent ?? ''}"`, a = at(); let frames = 0, on = true; const f = (): void => { frames++; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); await new Promise((ok) => setTimeout(ok, 2000)); on = false; return `${a}; 2 seconds later ${at()}, after ${frames} frames, ${document.visibilityState}`; }).catch((x: Error) => x.message);
  throw new Error(`Nothing to do for 48 seconds. ${e}`);
}
/** The options as the page has them, and a sensible choice among them. */
async function answer(r: Robot, point: string, calm: number): Promise<void> {
  const { p } = r, q = JSON.parse((await p.evaluate(() => __hs.options()))!) as { question: string; suggested?: string[]; answers: Act[]; max?: number; min?: number }, was = (await now(r))!.n;
  await r.shot(`ask-${point}`);
  const gone = async (): Promise<boolean> => { for (let i = 0; i < 25; i++) { const n = await now(r); if (!n || n.n !== was || n.over) return true; await p.waitForTimeout(40); } return false; };
  if (point === 'act') {
    const s = await p.evaluate(() => { const v = __hs.state(); return { units: v.units.map((u: any) => ({ id: u.id, sq: u.sq, side: u.side, at: u.at, ap: u.ap })), objs: v.objs.map((o: any) => ({ id: o.id, sq: o.sq, name: o.name })), w: v.map.w, round: v.round }; });
    const by = (k: string): Act[] => q.answers.filter((a) => a.answer.act?.k === k), order = [...by('stand'), ...by('interact').filter((a) => !/bandage/i.test(a.say)), ...by('attack'), ...by('move'), ...q.answers.filter((a) => /^Wait/.test(a.say))].slice(0, 400);
    for (const a of order) {
      const act = a.answer.act!; if (calm > 0 && act.k === 'move' && r.seen.has(`walked ${was}`)) break;
      if (act.k === 'move') { const to = act.path!.at(-1)![0]; if (!(await press(r, to))) continue; await r.shot('move'); const go = main(r); if (!(await go.count())) continue; await tap(r, go); if (await gone()) return; continue; }
      if (act.k === 'attack') {
        const u = Number(/"u":\[(\d+)/.exec(JSON.stringify(act))?.[1] ?? (typeof act.t === 'number' ? act.t : Array.isArray(act.tg) ? act.tg[0] : -1)); if (u < 0 || !s.units[u]) continue;
        // The quick way: press the enemy, read what it would do, and press Attack.
        if (!(await press(r, s.units[u].sq))) { await tap(r, p.locator('.bar .grp', { hasText: 'Fight' })); await tap(r, p.locator('.action:not(.no)').first()); const t = p.locator('.choosing .target:not(.no)').first(); if (await t.count()) await tap(r, t); }
        await r.shot('attack'); const go = main(r); if (await go.count()) { await tap(r, go); if (await gone()) return; } await back(r); continue;
      }
      const b = p.locator('.action:not(.no)', { hasText: a.say.replace(/ \[.*$/, '') }).first();
      for (const g of await p.locator('.bar .grp:not(.end):not(.none)').all()) { await tap(r, g); await r.shot(`group-${(await g.innerText()).split('\n')[0].toLowerCase()}`); if (await b.count()) break; }
      if (!(await b.count())) { await back(r); continue; }
      await tap(r, b); if (await gone()) return; const go = main(r); if (await go.count()) { await tap(r, go); if (await gone()) return; } await back(r);
    }
    await tap(r, p.locator('.bar .grp.end')); if (await gone()) return; throw new Error(`Cannot end the activation: ${await p.locator('.dock').innerText()}`);
  }
  // A question with listed answers. Squares and combatants are pressed on the map or on their portraits.
  const pick = q.suggested ?? q.answers[0].answer.pick!, said = q.answers.find((a) => a.answer.pick?.[0] === pick[0])?.say.replace(/ \[.*$/, '').split(', ')[0] ?? '';
  const quick = p.locator('.dock .options.quick .option:not(.no), .dock .reacts .option:not(.no)');
  if (await quick.count()) { const own = point === 'react' && r.taps % 3 ? quick.first() : point === 'react' || point === 'luck' ? quick.last() : quick.filter({ hasText: said }).first(); await tap(r, (await own.count()) ? own : quick.first()); if (await gone()) return; }
  for (const id of pick) {
    const o = await p.evaluate((x) => { const a = JSON.parse(__hs.options()!).answers.find((y: Act) => y.answer.pick?.[0] === x); return { say: a?.say as string | undefined }; }, id), sq = await p.evaluate((x) => { const t = (window as any).__hs.asks(); const c = t.options.find((y: any) => y.id === x); return c?.sq ?? (c?.u >= 0 ? __hs.state().units[c.u].sq : /^\d+$/.test(x) && t.point === 'activate' ? __hs.state().units[Number(x)].sq : -1); }, id);
    if (sq >= 0 && (await press(r, sq))) { if ((await now(r))?.n !== was) return; continue; }
    const name = (o.say ?? '').split(', ')[0], l = p.locator('.dock .target, .dock .option, .whos .who', { hasText: name }).first(); if (await l.count()) await tap(r, l);
  }
  await r.shot(`chosen-${point}`);
  if (point === 'activate' && !(await main(r).count())) await tap(r, p.locator('.whos .who.legal').first());
  const go = main(r); if (await go.count()) await tap(r, go); if (await gone()) return;
  const mine = p.locator('.dock .btn', { hasText: 'Choose for me' }); if (await mine.count()) { await tap(r, mine); if (await gone()) return; }
  throw new Error(`Cannot answer "${q.question}": ${(await p.locator('.dock').innerText()).slice(0, 300)}`);
}
async function back(r: Robot): Promise<void> { for (let i = 0; i < 3; i++) { const b = r.p.locator('.dock .btn', { hasText: /^(Back|Close)$/ }).first(); if (!(await b.count())) return; await b.click(); } }

async function battle(r: Robot, o: { reload?: boolean; skip?: boolean; undo?: boolean }): Promise<void> {
  const { p } = r; let asked = 0, reloaded = !o.reload, undone = !o.undo, tried = 0; await p.waitForSelector('canvas'); await watch(p); await p.waitForTimeout(700); await r.shot('opening');
  for (; asked < 900; asked++) {
    const point = await ready(r, !!o.skip && (await now(r))!.round > 1), n = (await now(r))!;
    if (point === 'over') break;
    if (point === 'lesson') { await r.shot(`lesson-${n.lesson}`); await tap(r, p.locator('.coach .btn.main')); await p.waitForTimeout(50); continue; }
    if (!undone && point === 'act' && n.round >= 1) {
      // An undo brings back the question before the last answer, unless the dice have been thrown since.
      const b = p.locator('header button, .status button', { hasText: 'Undo' }).first(); tried++;
      if (tried > 1 && (await b.count()) && (await b.isEnabled())) { const t0 = await p.evaluate(() => __hs.state().turnNo); await tap(r, b); await p.waitForTimeout(500); const t1 = await p.evaluate(() => __hs.state().turnNo); check(t1 < t0, 'undo goes back', { t0, t1 }); undone = true; continue; }
    }
    if (!reloaded && undone && asked >= 8) {
      const f = (): Promise<string> => p.evaluate(() => { const s = __hs.state(); return JSON.stringify([s.turnNo, s.round, s.units.map((u: any) => [u.name, u.hp, u.sq, u.ap]), __hs.now()!.n]); }), was = await f();
      await p.waitForTimeout(400); const times = await p.evaluate(() => (window as any).__watch); Object.assign(r, { times }); await p.reload(); await p.waitForSelector('.map canvas, h1'); await p.waitForFunction(() => !!(window as any).__hs?.now()?.ask, null, { timeout: 20_000 }).catch(() => {}); check((await f()) === was, 'the battle is the same after a reload', { was: was.slice(0, 160), is: (await f()).slice(0, 160) }); await watch(p); await r.shot('after-reload'); reloaded = true; continue;
    }
    await answer(r, point, 0);
    if (r.taps > 4000) throw new Error('No end in sight.');
  }
  await p.waitForSelector('dialog[open], .report'); await p.waitForTimeout(300); await r.shot('report'); check(undone, 'an undo was possible'); check(reloaded, 'a reload was tried');
  const same = await p.evaluate(() => __hs.check()); check(same === 'The same.', 'the battle plays again from its seed and its decisions', same);
  const all = [(r as any).times, await p.evaluate(() => (window as any).__watch)].filter(Boolean) as { waits: number[]; monster: { ms: number; awake: number }[]; plays: number[] }[], w = all.flatMap((x) => x.waits).sort((a, b) => a - b), m = all.flatMap((x) => x.monster), at = (q: number): number => Math.round(w[Math.min(w.length - 1, Math.floor(w.length * q))] ?? 0);
  console.log(`  ${where}: ${asked} questions, ${r.taps} taps; wait before a question, median ${at(0.5)} ms, 95% ${at(0.95)} ms, longest ${at(1)} ms; Monster Phases ${m.map((x) => `${(x.ms / 1000).toFixed(1)} s with ${x.awake} Awake`).join(', ') || 'none'}; ${await p.evaluate(() => __hs.state().over.why)}`);
  await p.locator('dialog[open] .btn.main, .report .btn.main').last().click(); await p.waitForSelector('main.title, .title'); check(true, 'back at the title');
}
const STORIES: Record<string, (r: Robot, full: boolean) => Promise<void>> = {
  /** The first game: The Broken Courier with every lesson. */
  async learn(r, full) {
    const { p } = r; await r.shot('title'); await tap(r, p.locator('.toc', { hasText: 'Learn to Play' })); await p.waitForSelector('.muster, main'); await p.waitForTimeout(300); await r.shot('intro');
    await tap(r, p.locator('.btn.main', { hasText: /Begin|Start/ }).first()); await battle(r, { reload: full, undo: full, skip: !full });
  },
  /** Skirmish, The Courier's Strongbox, with Heroes placed by hand. */
  async strongbox(r, full) {
    const { p } = r; await tap(r, p.locator('.toc', { hasText: 'Skirmish' })); await p.waitForSelector('.scenes'); await r.shot('skirmish'); await tap(r, p.locator('.scenes button', { hasText: 'Strongbox' })); await p.waitForSelector('.muster'); await p.waitForTimeout(300); await r.shot('briefing');
    await tap(r, p.locator('.btn.main', { hasText: /Begin|Start|Fight/ }).first()); await battle(r, { reload: full, undo: full, skip: true });
  },
  /** Play Now: three taps from the title to Round 1. */
  async play(r) {
    const { p } = r; await tap(r, p.locator('.toc', { hasText: 'Play Now' })); await p.waitForSelector('.gate'); await r.shot('play-now'); await tap(r, p.locator('.gate:not(.no)').first()); await p.waitForSelector('.muster'); await tap(r, p.locator('.btn.main', { hasText: /Begin|Start|Fight/ }).first());
    await p.waitForFunction(() => (__hs.now()?.round ?? 0) >= 1, null, { timeout: 20_000 }); check(r.taps <= 3, 'three taps from the title to Round 1', r.taps); await p.waitForTimeout(1800); await r.shot('round-1');
  },
};
for (const name of names.length ? names : (['chromium'] as BrowserName[])) {
  const b = await launch(name), sizes = opt('size') ? [opt('size')!.split('x').map(Number) as unknown as readonly [number, number]] : name === 'chromium' ? [PHONE, DESK] : [PHONE];
  for (const size of sizes) for (const [story, run] of Object.entries(STORIES)) {
    if (opt('only') && opt('only') !== story) continue;
    where = `${name} ${size.join('x')} ${story}`; const p = await open(b, size), r = robot(p, `${name}-${size[0]}-${story}`);
    try { await run(r, name === 'chromium' || story === 'learn'); } catch (e) { check(false, 'the story stops', `${(e as Error).message.split('\n').slice(0, 3).join(' ')}\n  plan ${await p.evaluate(() => JSON.stringify(__hs.plan())).then((x) => x?.slice(0, 200), () => '')}`); console.log(`  it stands at ${await p.evaluate(() => JSON.stringify(__hs.now())).catch(() => '')}, and the page says: ${(await p.locator('.foot, dialog[open]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ').slice(0, 500)}`); await r.shot('stopped', false); }
    await p.context().close();
  }
  await b.close();
}
console.log(`The map was still gliding at ${glides} looks.`);
console.log(bad ? `${bad} of ${good + bad} checks failed.` : `All ${good} checks passed.`);
process.exit(bad ? 1 : 0);
