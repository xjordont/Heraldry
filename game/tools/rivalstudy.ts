// The study of the rival that section 10 of the brief asks for: does each level beat the one below, are the styles even, does the scripted beginner find
// Recruit fair and Warlord hard, does a side or Initiative decide the game, and how long does the rival think?
//
//   node tools/rivalstudy.ts [--workers 3] [--minutes 600] [--only levels,pairings]   plays what is missing, in shards of a few minutes each
//   node tools/rivalstudy.ts --report      every rate with its 95% interval. Exit 1 while a number is missing or outside its aim
//   node tools/rivalstudy.ts --estimate    what is still to be played, and how much work that is by the games played so far
//   node tools/rivalstudy.ts --evidence    the report as results for docs/evidence/G6.json, on the standard output
//   node tools/rivalstudy.ts --fresh ...   begins again, with the source as it is now
//   node tools/rivalstudy.ts logs <n> <folder> [--level veteran] [--from 1]   n whole battles in the words of the player's log, 01.txt and so on, for a blind
//                                                              reader. The key goes beside the folder, never into it: <folder>-key.json
//
// The first run copies the source to .cache/study/frozen, and every shard plays that copy, so that one study belongs to one source while others go on
// working. A line for each game goes to .cache/study/<shard>.jsonl at once, and what is there is not played again: stop it whenever you like. The battles are
// those of `match` in tools/duel.ts, from its set `all`: a third Basic Mode with drafted Heroes, and two thirds Core Scenarios, all 36 in turn.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { picker } from '../src/ai/random.ts';
import { filterEvents, viewFor } from '../src/engine/view.ts';
import { step } from '../src/engine/index.ts';
import type { Ev, State } from '../src/engine/types.ts';
import { begin } from '../src/game/battle.ts';
import { makePlan } from '../src/game/plan.ts';
import { STYLE_LIST, type Style } from '../src/rival/taste.ts';
import { duel, manners, MARKS, pc, player, rate, rows, say, within, type Rate, type Row, type SetName } from './duel.ts';
import { loadAll } from './load.ts';

const LIVE = process.env.HS_STUDY_LIVE ?? join(import.meta.dirname, '..'), DIR = join(LIVE, '.cache/study'), FROZEN = join(DIR, 'frozen/game');

/* ------------------------------------------------------------------- plan */

/** One comparison: A against B in so many pairs of games. `pool`: the styles of A and B are the same, and change from battle to battle. */
interface Job { id: string; group: 'levels' | 'beginner' | 'pairings' | 'captain' | 'warlord'; a: string; b: string; pairs: number }
const two = STYLE_LIST.flatMap((a, i) => STYLE_LIST.slice(i + 1).map((b): [Style, Style] => [a, b]));
const pairings = (group: 'pairings' | 'captain' | 'warlord', level: string, pairs: number): Job[] => two.map(([a, b]) => ({ id: `${level}-${a}-${b}`, group, a: `${level}/${a}`, b: `${level}/${b}`, pairs }));
export const JOBS: readonly Job[] = [
  { id: 'veteran-recruit', group: 'levels', a: 'veteran/*', b: 'recruit/*', pairs: 400 },
  { id: 'captain-veteran', group: 'levels', a: 'captain/*', b: 'veteran/*', pairs: 400 },
  // The slowest step by far: 400 games in 200 pairs, which is what the brief asks for at the least.
  { id: 'warlord-captain', group: 'levels', a: 'warlord/*', b: 'captain/*', pairs: 200 },
  { id: 'recruit-beginner', group: 'beginner', a: 'recruit/*', b: 'beginner', pairs: 400 },
  { id: 'warlord-beginner', group: 'beginner', a: 'warlord/*', b: 'beginner', pairs: 200 },
  // Each style meets the five others, so that 100 pairs for each of the 15 pairings are 500 for each style.
  ...pairings('pairings', 'veteran', 100), ...pairings('captain', 'captain', 20), ...pairings('warlord', 'warlord', 8),
];
const SET: SetName = 'all', PAIRS = 20;
interface Shard { id: string; job: Job; /** The first battle and how many of them. */ from: number; n: number }
/** Every job begins somewhere else in the set, and no two shards share a game. */
export const SHARDS: readonly Shard[] = JOBS.flatMap((job, j) => Array.from({ length: Math.ceil(job.pairs / PAIRS) }, (_, i) => ({ id: `${job.id}.${String(i).padStart(2, '0')}`, job, from: 1 + j * 1000 + i * PAIRS, n: Math.min(PAIRS, job.pairs - i * PAIRS) })));
const file = (x: Shard): string => join(DIR, `${x.id}.jsonl`);
const missing = (x: Shard): number => { const l = rows(file(x)); return x.n * 2 - new Set(l.map((r) => `${r.seed}.${r.flip}`)).size; };

/* -------------------------------------------------------------- one source */

/** One hash over what decides how a study ends: the game and the two tools that play it. */
function hashOf(root: string): string {
  const h = createHash('sha256'), walk = (p: string): void => { if (statSync(join(root, p)).isDirectory()) for (const f of readdirSync(join(root, p)).sort()) walk(`${p}/${f}`); else h.update(p).update(readFileSync(join(root, p))); };
  for (const p of ['src/engine', 'src/rival', 'src/ai', 'src/scenarios', 'src/setup', 'src/game/plan.ts', 'data/generated', 'data/effects', 'tools/duel.ts', 'tools/rivalstudy.ts']) walk(p);
  return h.digest('hex').slice(0, 16);
}
function freeze(): void {
  if (existsSync(join(FROZEN, 'hash'))) return;
  rmSync(join(DIR, 'frozen'), { recursive: true, force: true });
  mkdirSync(FROZEN, { recursive: true });
  for (const d of ['src', 'data', 'tools', 'extract', 'tests', 'package.json', 'tsconfig.json', 'vitest.config.ts']) cpSync(join(LIVE, d), join(FROZEN, d), { recursive: true });
  for (const [to, at] of [[join(LIVE, 'node_modules'), 'node_modules'], [join(LIVE, '.cache'), '.cache'], [join(LIVE, '../source'), '../source']] as const) if (existsSync(to)) symlinkSync(resolve(to), join(FROZEN, at));
  writeFileSync(join(FROZEN, 'hash'), hashOf(FROZEN));
}
const frozenHash = (): string | null => { try { return readFileSync(join(FROZEN, 'hash'), 'utf8'); } catch { return null; } };

/* ----------------------------------------------------------------- playing */

async function playShard(x: Shard, until: number): Promise<void> {
  const { db } = await loadAll(), done = new Set(rows(file(x)).map((r) => `${r.seed}.${r.flip}`));
  for (let i = 0; i < x.n; i++) for (const flip of [0, 1] as const) {
    if (done.has(`${x.from + i}.${flip}`)) continue;
    if (Date.now() > until) return;
    appendFileSync(file(x), `${JSON.stringify(duel(db, SET, x.from + i, x.job.a, x.job.b, flip))}\n`);
  }
}
const PUZZLES = join(DIR, 'puzzles.json');
const child = (args: string[], env: Record<string, string> = {}, cmd = process.execPath): Promise<number> => new Promise((ok) => { const p = spawn(cmd, args, { cwd: FROZEN, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, HS_STUDY_LIVE: LIVE, ...env } }); running.add(p); p.on('exit', (c) => { running.delete(p); ok(c ?? 1); }); });
const running = new Set<ReturnType<typeof spawn>>();
async function run(workers: number, minutes: number, only: string[]): Promise<void> {
  freeze();
  const until = Date.now() + minutes * 60_000, want = (x: Shard): boolean => !only.length || only.some((o) => x.job.group === o || x.job.id === o || x.id === o);
  for (const k of ['SIGINT', 'SIGTERM'] as const) process.on(k, () => { for (const p of running) p.kill(); process.exit(130); });
  // The first shard of every job, then the second: whenever it stops, every number has had its share.
  const at = (x: Shard): number => Number(x.id.slice(-2)) / Math.ceil(x.job.pairs / PAIRS), queue = SHARDS.filter((x) => want(x) && missing(x) > 0).sort((a, b) => at(a) - at(b)), all = queue.length;
  if ((!only.length || only.includes('puzzles')) && !existsSync(PUZZLES)) await child(['vitest', 'run', 'tests/unit/rival.test.ts', '-t', 'counted for the study'], { HS_PUZZLE_SEEDS: '8', HS_PUZZLE_OUT: PUZZLES }, 'npx');
  const fails: string[] = [];
  await Promise.all(Array.from({ length: Math.max(1, workers) }, async () => {
    for (let x = queue.shift(); x && Date.now() < until; x = queue.shift()) {
      const code = await child([join(FROZEN, 'tools/rivalstudy.ts'), '--shard', x.id, '--until', String(until)]);
      if (code) fails.push(x.id);
      console.log(`${new Date().toISOString().slice(11, 16)} ${x.id}: ${x.n * 2 - missing(x)} of ${x.n * 2} games${code ? `, exit ${code}` : ''}. ${queue.length} of ${all} shards wait.`);
    }
  }));
  if (fails.length) { console.log(`Shards that broke: ${fails.join(', ')}`); process.exitCode = 1; }
}

/* --------------------------------------------------------------- reporting */

interface Finding { group: string; text: string; ok: boolean }
const games = (j: Job): Row[] => SHARDS.filter((x) => x.job === j).flatMap((x) => { const seen = new Set<string>(); return rows(file(x)).filter((r) => { const k = `${r.seed}.${r.flip}`; if (seen.has(k)) return false; seen.add(k); return true; }); });
/** The games of a row seen from the other seat. */
const turned = (r: Row): Row => ({ ...r, a: r.b, b: r.a, w: 1 - r.w, coins: [r.coins[1], r.coins[0]], think: [r.think[1], r.think[0]], asks: [r.asks[1], r.asks[0]], nodes: [r.nodes[1], r.nodes[0]], slow: [r.slow[1], r.slow[0]], m: [r.m[1], r.m[0]], flip: (1 - r.flip) as 0 | 1 });
/** A share of single games, with its 95% interval. The two games of a pair are not alike, so each counts as one. */
const share = (l: readonly number[]): Rate => { const n = l.length, p = l.reduce((a, b) => a + b, 0) / Math.max(1, n), e = 1.96 * Math.sqrt((p * (1 - p)) / Math.max(1, n)); return { games: n, pairs: n, p, lo: Math.max(0, p - e), hi: Math.min(1, p + e) }; };
export function findings(): Finding[] {
  const out: Finding[] = [], by = new Map(JOBS.map((j) => [j.id, games(j)])), of = (g: Job['group']): Row[] => JOBS.filter((j) => j.group === g).flatMap((j) => by.get(j.id)!), all = [...by.values()].flat();
  const add = (group: string, name: string, r: Rate, lo: number, hi: number, want: number): void => { const full = r.pairs >= want, ok = full && r.p >= lo && r.p <= hi; out.push({ group, ok, text: `${name}: ${say(r)}, aim ${pc(lo)} to ${pc(hi)}%${full ? '' : ` (MISSING: ${want - r.pairs} pairs)`}${full && !ok ? ' OUTSIDE' : ''}` }); };
  const bad = all.filter((r) => r.bad), sum = (l: readonly Row[], f: (r: Row) => number): number => l.reduce((n, r) => n + f(r), 0);
  for (const j of JOBS.filter((x) => x.group === 'levels')) add('levels', j.id, rate(by.get(j.id)!), 0.65, 0.75, j.pairs);
  const beg = (id: string, name: string, lo: number, hi: number): void => { const j = JOBS.find((x) => x.id === id)!; add('beginner', name, rate(by.get(id)!.map(turned)), lo, hi, j.pairs); };
  beg('recruit-beginner', 'The scripted beginner against Recruit', 0.4, 0.6); beg('warlord-beginner', 'The scripted beginner against Warlord', 0, 0.0999);
  for (const [g, level, lo, hi] of [['pairings', 'veteran', 0.45, 0.55], ['captain', 'captain', 0.4, 0.6], ['warlord', 'warlord', 0.35, 0.65]] as const) {
    const l = of(g), n = JOBS.find((j) => j.group === g)!.pairs;
    for (const s of STYLE_LIST) add('styles', `${s} at ${level}, against the five others`, rate([...l.filter((r) => r.a === `${level}/${s}`), ...l.filter((r) => r.b === `${level}/${s}`).map(turned)]), lo, hi, n * 5);
    if (g === 'pairings') for (const j of JOBS.filter((x) => x.group === g)) add('styles', `${j.a.split('/')[1]} against ${j.b.split('/')[1]}`, rate(by.get(j.id)!), 0.35, 0.65, j.pairs);
  }
  // Equal players: whoever wins more often than half has the better seat, or the better start.
  const even = of('pairings').filter((r) => !r.bad), need = 15 * 200, seat = share(even.map((r) => (r.w === 0.5 ? 0.5 : (r.w === 1) === (r.flip === 0) ? 1 : 0))), start = share(even.filter((r) => r.first >= 0).map((r) => (r.w === 0.5 ? 0.5 : (r.w === 1) === (r.first === r.flip) ? 1 : 0)));
  add('fairness', 'The first seat wins (single games)', seat, 0.45, 0.55, need); add('fairness', 'Whoever activates first in Round 1 wins (single games)', start, 0.45, 0.55, Math.min(need, even.filter((r) => r.first >= 0).length || need));
  for (const level of ['recruit', 'veteran', 'captain', 'warlord']) {
    const l = all.filter((r) => !r.bad).flatMap((r) => [r, turned(r)]).filter((r) => r.a.startsWith(level)), acts = sum(l, (r) => r.asks[0]), mean = sum(l, (r) => r.think[0]) / Math.max(1, acts), most = within(l.map((r) => r.slow[0]), 0.95), m = (k: (typeof MARKS)[number]): number => sum(l, (r) => r.m[0][MARKS.indexOf(k)]) / Math.max(1, l.length);
    // A phone is taken to be four times slower. The next action is planned while this one is shown, and one second for each is then not felt (section 10).
    out.push({ group: 'time', ok: acts > 1000 && mean * 4 <= 1000 && most * 4 <= 4096, text: `${level}: an action takes ${mean.toFixed(0)} ms of work and ${(sum(l, (r) => r.nodes[0]) / Math.max(1, acts)).toFixed(0)} positions on average, and 95 in 100 take at most ${most} ms (${acts} actions). Aim: 250 ms and 1024 ms, for a processor four times slower` });
    out.push({ group: 'play', ok: l.length > 0 && m('idle') < 0.05 && m('Powers') > 0, text: `${level}: ${pc(m('idle'))}% of activations do nothing (aim under 5%), ${pc(m('got out'))}% of Heroes leave the battlefield, ${m('coins').toFixed(1)}c a game, ${m('Powers').toFixed(2)} Powers and ${m('Reactions').toFixed(2)} Reactions an activation, and a game lasts ${(sum(l, (r) => r.rounds) / Math.max(1, l.length)).toFixed(1)} rounds` });
  }
  out.push({ group: 'play', ok: all.length > 0 && !bad.length, text: `${bad.length} of ${all.length} games broke or never ended${bad.length ? `: ${bad.slice(0, 5).map((r) => `${r.scenario} ${r.a} against ${r.b}, battle ${r.seed}, seat ${r.flip}: ${r.bad}`).join('; ')}` : ''}` });
  const puz = existsSync(PUZZLES) ? (JSON.parse(readFileSync(PUZZLES, 'utf8')) as { of: number; right: number; recruit: number; puzzles: number; wrong: string[] }) : null;
  out.push(puz ? { group: 'puzzles', ok: puz.right >= 0.95 * puz.of && puz.puzzles >= 60 && puz.recruit > 0, text: `Warlord solves ${puz.right} of ${puz.of} runs of ${puz.puzzles} puzzles (${pc(puz.right / puz.of)}%, aim 95%), and Recruit fails ${puz.recruit} of the puzzles at least once${puz.wrong.length ? `. Missed: ${puz.wrong.join(', ')}` : ''}` } : { group: 'puzzles', ok: false, text: 'MISSING' });
  return out;
}
function estimate(): void {
  const cost = (g: (j: Job) => boolean): number => { const l = JOBS.filter(g).flatMap(games); return l.length ? l.reduce((n, r) => n + r.ms, 0) / l.length / 1000 : 0; };
  let left = 0, whole = 0, blind = 0;
  for (const g of [...new Set(JOBS.map((j) => j.group))]) for (const j of JOBS.filter((x) => x.group === g)) {
    const each = cost((x) => x === j) || cost((x) => x.group === g), miss = SHARDS.filter((x) => x.job === j).reduce((n, x) => n + missing(x), 0);
    if (!each) blind += miss;
    left += miss * each; whole += j.pairs * 2 * each;
    if (g === 'levels' || g === 'beginner') console.log(`${j.id}: ${each.toFixed(1)} s of work a game, ${miss} of ${j.pairs * 2} games to play`);
  }
  for (const g of ['pairings', 'captain', 'warlord'] as const) console.log(`${g}: ${cost((x) => x.group === g).toFixed(1)} s of work a game, ${SHARDS.filter((x) => x.job.group === g).reduce((n, x) => n + missing(x), 0)} games to play`);
  console.log(`The whole study is ${(whole / 3600).toFixed(1)} hours of work, about ${(whole / 3600 / 3).toFixed(1)} hours on three free cores. ${(left / 3600).toFixed(1)} hours of work are left${blind ? `, and ${blind} games of a kind that has not been played yet` : ''}.`);
}
function report(): boolean {
  const l = findings(), full = SHARDS.reduce((n, x) => n + missing(x), 0), now = frozenHash();
  console.log(`Source ${now ?? 'not frozen yet'}${now && now !== hashOf(LIVE) ? ' (the live source has changed since)' : ''}. ${full ? `${full} games are missing.` : 'Every game has been played.'}`);
  for (const g of new Set(l.map((x) => x.group))) { console.log(`\n${g}`); for (const x of l.filter((y) => y.group === g)) console.log(`  ${x.ok ? 'ok  ' : 'OPEN'} ${x.text}`); }
  const v = JOBS.filter((j) => j.group === 'pairings').flatMap(games).filter((r) => !r.bad);
  if (v.length) console.log(`\nWhat each style does at Veteran\n${manners(v.flatMap((r) => [r, turned(r)]))}`);
  return l.every((x) => x.ok) && !full;
}
function evidence(): boolean {
  const l = findings(), cmd = 'node tools/rivalstudy.ts --report', of = (...g: string[]): { pass: boolean; detail: string } => { const x = l.filter((y) => g.includes(y.group)); return { pass: x.every((y) => y.ok), detail: `${x.map((y) => y.text).join('; ')}. Source ${frozenHash()}, ${cmd}` }; };
  console.log(JSON.stringify({ levels: of('levels', 'play'), styles: of('styles', 'fairness'), puzzles: of('puzzles'), beginner: of('beginner'), time: of('time') }, null, 2));
  return l.every((x) => x.ok);
}

/* -------------------------------------------------------------------- logs */

/** Whole battles as a player reads them, without anything that only one side knows. The names of the parties say nothing about the style. */
async function logs(n: number, folder: string, level: string, from: number): Promise<void> {
  const { db } = await loadAll(), { nameOf, setDb } = await import('../src/ui/book.ts'), { Log, plainLine } = await import('../src/ui/log.ts'), { backlash, tells } = await import('../src/ui/table.ts');
  setDb(db);
  const to = resolve(folder), key: Record<string, object> = {}, p = picker(from * 7919 + 13), bag: Style[] = [];
  mkdirSync(to, { recursive: true });
  if (readdirSync(to).length) throw new Error(`${to} is not empty.`);
  const maps = [...new Set((db.raw as unknown as { scenarios: { id: string }[] }).scenarios.map((x) => x.id))];
  for (let i = 0; i < n; i++) {
    // Every six battles have each style once, in an order that nothing gives away.
    if (!bag.length) { const l = [...STYLE_LIST]; while (l.length) bag.push(l.splice(p(l.length), 1)[0]); }
    const style = bag.pop()!, seed = 90_000_000 + from * 1000 + i, basic = p(3) === 0, name = `${String(i + 1).padStart(2, '0')}.txt`;
    // As in the game itself, the rivals build their party toward their style where parties are built.
    const plan = makePlan(db, { seed, mode: 'pvpve', scenario: basic ? 'scn.basic-1' : maps[p(maps.length)], size: 3 + p(2), level: basic ? 1 : [1, 2, 3][p(3)], rival: { level: 'veteran', style } });
    plan.parties[0].name = 'Grey Pennon'; plan.parties[1].name = 'Ember Watch';
    const bots = [player(level, seed), player(`${level}/${style}`, seed + 1)], pick = picker(seed), log = new Log({ name: (e) => nameOf(e), backlash, tells }), hear = (evs: Ev[], s: State): void => { const v = viewFor(s, 0); for (const e of filterEvents(evs, 0)) if (e.only === undefined) log.add(e, v); };
    let r = begin(plan), s = r.state;
    hear(r.events, s);
    for (let j = 0; j < 8000 && !s.over; j++) { r = step(s, bots[s.ask!.side](s, s.ask!, pick)); s = r.state; hear(r.events, s); }
    const side = (k: 0 | 1): string => s.units.filter((u) => u.kind === 'hero' && u.side === k).map((u) => u.name).join(', '), o = s.over;
    const text = [`${nameOf(plan.scenario)}, with ${plan.size} Heroes in each party.`, `You read the log of the Grey Pennon: ${side(0)}.`, `Their rivals are the Ember Watch: ${side(1)}.`, '', ...log.lines.filter((l) => l.k !== 'voice').map((l) => (l.k === 'round' ? `\n== ${plainLine(l)} ==` : l.k === 'phase' ? `\n-- ${plainLine(l)} --` : l.k === 'act' ? `\n${plainLine(l)}` : `  ${plainLine(l)}`)), '', o ? `${o.winner === -1 ? 'Nobody wins' : `The ${s.parties[o.winner]?.name} wins`}. The Grey Pennon has ${o.coins[0]}c, and the Ember Watch has ${o.coins[1]}c.` : 'The battle did not end.', ''].join('\n');
    writeFileSync(join(to, name), text.replace(/\n{3,}/g, '\n\n'));
    key[name] = { style, level, scenario: plan.scenario, size: plan.size, seed };
  }
  const at = join(dirname(to), `${basename(to)}-key.json`);
  writeFileSync(at, `${JSON.stringify(key, null, 2)}\n`);
  console.log(`${n} battles are in ${to}. The key is ${at}: do not show it to the readers.`);
}

/* ------------------------------------------------------------------ to run */

if (import.meta.main) {
  const args = process.argv.slice(2), arg = (k: string, d: string): string => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1] ?? d; }, has = (k: string): boolean => args.includes(`--${k}`);
  mkdirSync(DIR, { recursive: true });
  if (args[0] === 'logs') {
    if (!Number(args[1]) || !args[2]) { console.error('Usage: node tools/rivalstudy.ts logs <n> <folder>'); process.exit(2); }
    await logs(Number(args[1]), args[2], arg('level', 'veteran'), Number(arg('from', '1')));
  } else if (has('shard')) await playShard(SHARDS.find((x) => x.id === arg('shard', ''))!, Number(arg('until', String(Date.now() + 3_600_000))));
  else {
    if (has('fresh')) rmSync(DIR, { recursive: true, force: true }), mkdirSync(DIR, { recursive: true });
    if (!has('report') && !has('estimate') && !has('evidence')) await run(Number(arg('workers', '3')), Number(arg('minutes', '600')), arg('only', '').split(',').filter(Boolean));
    if (has('evidence')) process.exitCode = evidence() ? 0 : 1; else { if (!has('estimate')) process.exitCode = report() && !process.exitCode ? 0 : 1; estimate(); }
  }
}
