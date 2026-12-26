// How fast the built page is, in Chromium: section 15 of the brief. The computer is shared, so what counts is the CPU time of each task in a
// performance trace, and the best of three runs over the same battle. Prints one line of JSON, and exits 1 when a hard limit is broken.
// node tests/e2e/speed.ts [--file=path] [--runs=3] [--rounds=2] [--size=1440x900] [--trace=folder] (a trace holds a CPU profile as well)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from '../../tools/browsers.ts';

const opt = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const url = pathToFileURL(opt('file') ?? join(import.meta.dirname, '../../dist/heraldry.html')).href, runs = Number(opt('runs') ?? 3), rounds = Number(opt('rounds') ?? 2), [width, height] = (opt('size') ?? '1440x900').split('x').map(Number), folder = opt('trace');
if (folder) mkdirSync(folder, { recursive: true });
/** Milliseconds: the hard limits of section 15. */
const HARD = { firstPaint: 1000, task: 100, frame: 33, decision: 3000, reaction: 500 };
/** The parts of a run, in order. Every one of them has a longest task. */
const PARTS = ['load', 'title', 'muster', 'begin', 'battle', 'monster', 'reload', 'pan', 'codex', 'search', 'heavy', 'warlord'] as const;
type Part = (typeof PARTS)[number];
declare const __hs: any;
interface TraceEvent { name: string; ph: string; ts: number; dur?: number; tdur?: number; pid: number; tid: number; args?: any }
interface Run { firstPaint: number; firstPaintWall: number; tasks: Record<Part, number>; over: number; frame: number; frame95: number; decision: number; reaction: number; asked: number; phases: number }

async function once(i: number): Promise<Run> {
  const b = await launch('chromium');
  try {
    const p = await (await b.newContext({ viewport: { width, height } })).newPage();
    p.setDefaultTimeout(30_000);
    p.on('pageerror', (e) => { console.error(e); process.exitCode = 1; });
    await p.addInitScript(() => {
      // The same seeds in every run, and a mark for each question to the rival's worker and each answer from it.
      let n = 0; const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = ((a: any) => { if (a instanceof Uint32Array && a.length === 1) { a[0] = 20261 + 7919 * n++; return a; } return real(a); }) as typeof crypto.getRandomValues;
      const W = Worker, points = new Map<number, string>();
      (window as any).Worker = class extends W {
        constructor(u: string | URL, o?: WorkerOptions) { super(u, o); this.addEventListener('message', (e) => { performance.mark(`hs:heard:${e.data.t === 'answer' ? points.get(e.data.id) : e.data.t}`); }); }
        override postMessage(m: any): void { if (m.t === 'ask') points.set(m.id, m.ask.point); super.postMessage(m); }
      };
    });
    // The two that hold the tasks and their CPU time, first paint, and the marks. No screenshots.
    await b.startTracing(p, { categories: ['-*', 'blink.user_timing', 'loading', 'devtools.timeline', 'disabled-by-default-devtools.timeline', '__metadata', ...(folder ? ['disabled-by-default-v8.cpu_profiler'] : [])] });
    const part = (x: Part): Promise<unknown> => p.evaluate((y) => { performance.mark(`hs:part:${y}`); }, x);
    await p.goto(url); await p.waitForSelector('#hs-run', { state: 'attached' }); await p.waitForSelector('.toc'); await p.waitForTimeout(1200);

    await part('title'); await p.locator('.toc', { hasText: 'Play Now' }).click(); await p.waitForSelector('.gate:not(.no)'); await p.waitForTimeout(300);
    await part('muster'); await p.locator('.gate', { hasText: 'Against rivals' }).click(); await p.waitForSelector('.muster .btn.main'); await p.waitForTimeout(500);
    await part('begin'); await p.locator('.btn.main', { hasText: /Begin|Start|Fight/ }).first().click(); await p.waitForSelector('.map canvas');
    await p.waitForFunction(() => __hs.now()?.ask && !__hs.now().playing, null, { polling: 100 }); await p.waitForTimeout(500);

    await part('battle');
    // The screen says when a Monster Phase begins and ends.
    await p.evaluate(() => { let was = ''; const f = (): void => { const x = __hs.now()?.phase ?? ''; if (x !== was) { performance.mark(`hs:phase:${x}`); was = x; } requestAnimationFrame(f); }; f(); });
    let asked = 0, shown = false;
    const play = async (rounds: number): Promise<void> => { for (let i = 0; i < 400; i++) {
      await p.waitForFunction(() => { const n = __hs.now(); return !n || n.over || (n.ask && !n.playing); }, null, { polling: 50, timeout: 120_000 });
      const n = await p.evaluate(() => __hs.now());
      if (!n || n.over || n.round > rounds) break;
      if (n.ask === 'act' && !shown) {
        // What a finger does in between: every group of actions, and a Move that is looked at before it is taken.
        shown = true;
        for (const g of await p.locator('.bar .grp:not(.end):not(.none)').all()) { await g.click(); await p.waitForTimeout(150); }
        for (let k = 0; k < 3 && (await p.locator('.dock .btn', { hasText: /^(Back|Close)$/ }).count()); k++) await p.locator('.dock .btn', { hasText: /^(Back|Close)$/ }).first().click();
        const box = (await p.locator('.map canvas').first().boundingBox())!;
        for (let k = 0; k < 24; k++) { await p.mouse.move(box.x + box.width * (0.25 + 0.02 * k), box.y + box.height * (0.35 + 0.012 * k)); await p.waitForTimeout(20); }
      }
      // To find an answer is the test's own work, so the task that does it is left out. The answer itself is taken in a task of its own, as a tap is.
      await p.evaluate(() => {
        performance.mark('hs:own');
        const q = JSON.parse(__hs.options()), s = __hs.state(), a = q.answers as { say: string; answer: any }[], n = __hs.now().n, w = s.map.w, mid = [w / 2, s.map.h / 2], far = (sq: number): number => Math.max(Math.abs((sq % w) - mid[0]), Math.abs(Math.floor(sq / w) - mid[1]));
        const kind = (k: string) => a.filter((x) => x.answer.act?.k === k), me = s.units[__hs.asks().u], moves = kind('move').map((x) => ({ x, d: far(x.answer.act.path.at(-1)[0]) })).sort((x, y) => x.d - y.d);
        const d = q.suggested ? { n, pick: q.suggested } : (kind('stand')[0] ?? kind('attack')[0] ?? (moves[0] && moves[0].d < far(me.sq) ? moves[0].x : null) ?? a.find((x) => /^(Wait|End)/.test(x.say)) ?? a[0]).answer;
        setTimeout(() => { const no = __hs.decide(JSON.stringify(d)); if (no) console.error(no); });
      });
      asked++; await p.waitForTimeout(60);
    } };
    await play(rounds);

    // The battle opens again where it stood, and its log is told from the first roll.
    await part('reload'); await p.reload(); await p.waitForFunction(() => (window as any).__hs?.now()?.ask || (window as any).__hs?.now()?.over, null, { polling: 100 }); await p.waitForTimeout(800);

    await part('pan');
    const box = (await p.locator('.map canvas').first().boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
    await p.mouse.move(x, y); await p.mouse.down();
    for (let k = 1; k <= 90; k++) { await p.mouse.move(x + 260 * Math.sin(k / 9), y + 180 * Math.sin(k / 14)); await p.waitForTimeout(12); }
    await p.mouse.up(); await p.waitForTimeout(400);

    await part('codex'); await p.evaluate(() => { location.hash = '#codex'; }); await p.waitForSelector('.search input'); await p.waitForTimeout(2500);
    await part('search'); for (const w of ['opportunity attack', 'fire', 'goblin']) { await p.locator('.search input').fill(''); await p.locator('.search input').pressSequentially(w, { delay: 40 }); await p.waitForTimeout(400); }
    // Of all scenarios, the map that takes longest to make (seed 77 of 444 battles measured), with four Heroes.
    await part('heavy'); await p.evaluate(async () => { await __hs.start({ scenario: 'scn.greenmark-1', mode: 'pve', size: 4, seed: 77 }); }); await p.waitForFunction(() => __hs.now()?.ask && !__hs.now().playing, null, { polling: 100 }); await p.waitForTimeout(500);
    // The strongest rival thinks longest.
    await part('warlord'); await p.evaluate(async () => { await __hs.start({ scenario: 'scn.greenmark-4', mode: 'pvpve', size: 4, seed: 4, rival: { level: 'warlord' } }); }); await play(1);
    await p.evaluate(() => { performance.mark('hs:part:end'); });
    const buf = await b.stopTracing();
    if (folder) writeFileSync(join(folder, `run-${i}.json`), buf);
    return read((JSON.parse(buf.toString()) as { traceEvents: TraceEvent[] }).traceEvents, asked);
  } finally { await b.close(); }
}

function read(all: TraceEvent[], asked: number): Run {
  const marks = all.filter((e) => e.name.startsWith('hs:')).sort((a, b) => a.ts - b.ts), home = marks.find((e) => e.name.startsWith('hs:part:'))!, tasks = all.filter((e) => /RunTask$/.test(e.name) && e.ph === 'X').sort((a, b) => a.ts - b.ts), cpu = (e: TraceEvent): number => (e.tdur ?? e.dur ?? 0) / 1000;
  const mine = tasks.filter((e) => e.pid === home.pid && e.tid === home.tid), own = marks.filter((e) => e.name === 'hs:own').map((e) => e.ts), inside = (e: TraceEvent, ts: number): boolean => ts >= e.ts && ts <= e.ts + (e.dur ?? 0);
  if (!mine.length || mine.every((e) => e.tdur === undefined)) throw new Error('The trace holds no CPU times.');
  const paint = all.filter((e) => e.name === 'firstPaint' && e.pid === home.pid).sort((a, b) => a.ts - b.ts)[0], start = all.filter((e) => e.name === 'navigationStart' && e.pid === home.pid && e.ts <= paint.ts).sort((a, b) => a.ts - b.ts).at(-1)!;
  const parts = marks.filter((e) => e.name.startsWith('hs:part:')), phases = marks.filter((e) => e.name.startsWith('hs:phase:'));
  const longest = Object.fromEntries(PARTS.map((x) => [x, 0])) as Record<Part, number>, end = parts.at(-1)!.ts; let over = 0, frame = 0; const frames: number[] = [];
  const draws = all.filter((e) => e.name === 'FireAnimationFrame' && e.pid === home.pid && e.tid === home.tid).map((e) => e.ts).sort((a, b) => a - b);
  let d = 0;
  for (const e of mine) {
    if (e.ts < start.ts || e.ts > end || own.some((t) => inside(e, t))) continue;
    const at = (parts.filter((m) => m.ts <= e.ts).at(-1)?.name.slice(8) ?? 'load') as Part, phase = phases.filter((m) => m.ts <= e.ts + (e.dur ?? 0)).at(-1)?.name.slice(9), x = at === 'battle' && phase === 'monster' ? 'monster' : at, c = cpu(e);
    longest[x] = Math.max(longest[x], c); if (c > HARD.task) over++;
    // A frame while panning is everything between one drawing and the next.
    if (at === 'pan') { while (d < draws.length && draws[d] < e.ts) d++; frame += c; if (d < draws.length && inside(e, draws[d])) { frames.push(frame); frame = 0; } }
  }
  frames.sort((a, b) => a - b);
  // The worker takes one question after the other, so its tasks up to an answer belong to that answer.
  const heard = marks.filter((e) => e.name.startsWith('hs:heard:')), others = tasks.filter((e) => e.pid === home.pid && e.tid !== home.tid && cpu(e) > 0), workers = new Set(all.filter((e) => e.name === 'thread_name' && /DedicatedWorker/.test(e.args?.name ?? '')).map((e) => `${e.pid} ${e.tid}`)), theirs = others.filter((e) => workers.has(`${e.pid} ${e.tid}`));
  let decision = 0, reaction = 0, k = 0;
  for (const h of heard) { let sum = 0; for (; k < theirs.length && theirs[k].ts < h.ts; k++) sum += cpu(theirs[k]); const what = h.name.slice(9); if (what === 'react' || what === 'luck') reaction = Math.max(reaction, sum); else if (what !== 'ready') decision = Math.max(decision, sum); }
  if (heard.length < 2 || !decision) throw new Error('The rival did not think in the worker.');
  return { firstPaint: mine.filter((e) => e.ts >= start.ts && e.ts < paint.ts).reduce((n, e) => n + cpu(e), 0), firstPaintWall: (paint.ts - start.ts) / 1000, tasks: longest, over, frame: frames[Math.floor(frames.length / 2)] ?? 0, frame95: frames[Math.floor(frames.length * 0.95)] ?? 0, decision, reaction, asked, phases: phases.filter((e) => e.name === 'hs:phase:monster').length };
}

const got: Run[] = [];
for (let i = 0; i < runs; i++) got.push(await once(i));
const best = (f: (r: Run) => number): number => Math.round(Math.min(...got.map(f)) * 10) / 10, tasks = Object.fromEntries(PARTS.map((x) => [x, best((r) => r.tasks[x])])) as Record<Part, number>;
const out = { firstPaint: best((r) => r.firstPaint), firstPaintWall: best((r) => r.firstPaintWall), tasks, frame: best((r) => r.frame), frame95: best((r) => r.frame95), decision: best((r) => r.decision), reaction: best((r) => r.reaction), asked: got[0].asked, monsterPhases: got[0].phases, runs };
const broken = [
  ...(out.firstPaint > HARD.firstPaint ? ['firstPaint'] : []), ...PARTS.filter((x) => tasks[x] > HARD.task).map((x) => `task:${x}`), ...(out.frame95 > HARD.frame ? ['frame95'] : []),
  ...(out.decision > HARD.decision ? ['decision'] : []), ...(out.reaction > HARD.reaction ? ['reaction'] : []), ...(out.monsterPhases ? [] : ['no Monster Phase was seen']), ...(out.frame ? [] : ['the map did not move']),
];
console.log(JSON.stringify({ ok: !broken.length, broken, ...out }));
if (broken.length) process.exitCode = 1;
