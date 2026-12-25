// Random battles with everything in chapters 6 to 9: Heroes of every class and Level with random talents, items, and Powers against random Monsters, on the maps of the book.
//   node tools/arena.ts --name a1 --from 1 --to 2000 --workers 3 --minutes 50     plays the games that are missing
//   node tools/arena.ts --name a1 --report                                         what was dealt, what fired, and what never did
// Each seed gives the same battle. The decks go round, so that a few dozen games deal every entry once. A finished game is one line of .cache/sim/<name>.jsonl, with the rules that spoke in it.
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { picker } from '../src/ai/random.ts';
import { loadDb, type Db } from '../src/data/load.ts';
import type { HeroRecord } from '../src/engine/api.ts';
import { cloneState } from '../src/engine/clone.ts';
import { OPS } from '../src/engine/core.ts';
import { entries, touch } from '../src/engine/query.ts';
import * as E from '../src/engine/index.ts';
import type { Decision, GameOptions, ItemInst, State } from '../src/engine/types.ts';
import type { ScenarioDef } from '../src/scenarios/types.ts';
import { gainLevel, randomGain } from '../src/setup/advance.ts';
import { dress, randomHero, talentPicks } from '../src/setup/create.ts';
import { fingerprint, invariants, soundness } from './invariants.ts';
import { BOTS } from './play.ts';

const root = join(import.meta.dirname, '..');
const arg = (k: string, d = ''): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : (process.argv[i + 1] ?? ''); };
type Pick = (n: number) => number;

/* ------------------------------------------------------------------ the arena */

/** Maps with two edges to start from. The Monsters stand at the marks of the random Groups. */
const MAPS = ['scn.greenmark-1', 'scn.ashlands-1', 'scn.undermarches-4', 'scn.pale-city-1', 'scn.sun-drowned-2', 'scn.mire-1'];
/** Monsters of the battle that is being set up, one list for each Group. */
let foes: string[][] = [];
const arena = (id: string): ScenarioDef => ({
  id, rounds: 5, deploy: { zones: ['A', 'B'], word: 'edge' }, exits: () => null, finalGroups: 0,
  groups: () => foes.map((l, i) => ({ name: `Group ${i + 1}`, awake: i < 3, units: l.map((m) => ({ m, at: `g${i + 1}` })) })),
  judge: { out: 'half', done: (j) => j.s.units.every((u) => u.kind !== 'monster' || u.side !== 2 || u.at !== 'in' || u.hp <= 0), tie: () => 0 },
});
export async function loadArena(): Promise<{ db: Db; problems: string[] }> {
  const db = await loadDb(), b = { effects: [] as [string, unknown][], customs: [] as [string, unknown][], scenarios: [] as [string, unknown][] };
  for (const f of readdirSync(join(root, 'data/effects')).filter((x) => x.endsWith('.ts')).sort()) (f.endsWith('.custom.ts') ? b.customs : b.effects).push([f, ((await import(join(root, 'data/effects', f))) as { default: unknown }).default]);
  // The Core Scenarios and Secondary Objectives stay out: only the clocks, the common rules, and the arena.
  for (const f of readdirSync(join(root, 'src/scenarios')).filter((x) => x.endsWith('.scn.ts') && !/^(scn|sec|weather)-/.test(x)).sort()) b.scenarios.push([f, ((await import(join(root, 'src/scenarios', f))) as { default: unknown }).default]);
  b.scenarios.push(['arena.scn.ts', { batch: 'arena', source: '', scenarios: MAPS.map(arena), secondaries: [], weathers: [], specs: {}, ops: {}, fns: {}, numbers: {} }]);
  return { db, problems: E.init(db.raw as never, b) };
}

/* ------------------------------------------------------------------- the decks */

const shuffled = <X>(l: readonly X[], salt: number): X[] => { const pick = picker(salt), o = [...l]; for (let i = o.length - 1; i > 0; i--) { const j = pick(i + 1); [o[i], o[j]] = [o[j], o[i]]; } return o; };
/** The k-th hand of n cards from a deck that is shuffled anew each time it runs out. */
function hand<X>(l: readonly X[], k: number, n: number, salt: number): X[] {
  const out: X[] = [];
  for (let i = k * n; i < k * n + n && l.length; i++) { const x = shuffled(l, salt + Math.floor(i / l.length) * 7919)[i % l.length]; if (!out.includes(x)) out.push(x); }
  return out;
}
export interface Deal { opts: GameOptions; heroes: HeroRecord[][]; foes: string[][] }
export function deal(db: Db, seed: number): Deal {
  const pick: Pick = picker(seed * 7), k = seed - 1, mode = k % 3 === 2 ? 'pve' as const : 'pvpve' as const, size = 3, lvl = 1 + (k * 3) % 10, classes = db.classes.all.map((c) => c.id);
  const heroes = Array.from({ length: mode === 'pve' ? 1 : 2 }, (_, side) => Array.from({ length: size }, (_, i): HeroRecord => {
    const at = k * 6 + side * size + i, cls = classes[at % classes.length], turn = Math.floor(at / classes.length);
    let h = randomHero(db, pick, { id: `h${side}${i}`, name: `${side ? 'Rival' : 'Hero'} ${i + 1}`, roll: ['anc', 'bg', 'pkg'], set: { cls } }).hero;
    while (h.lvl < lvl) h = gainLevel(db, h, randomGain(db, h, pick));
    // High scores, so that every item can be equipped and every scroll read.
    h.ab = h.ab.map((x) => Math.max(x, 9)) as HeroRecord['ab']; h.hpMax += 10;
    const own = hand(db.talents.all.filter((t) => t.cls === cls).map((t) => t.id), turn, 5, 11), general = hand(db.talents.all.filter((t) => !t.cls).map((t) => t.id), at, 3, 13);
    for (const t of [...own, ...general]) if (!h.talents.includes(t)) { h.talents.push(t); const p = talentPicks(db, t)?.options.filter((x) => !x.no); if (p?.length) (h.picks ??= {})[t] = p[pick(p.length)].id; }
    const trad = db.classes.get(cls).powers?.trad;
    if (trad) for (const p of hand(db.powers.all.filter((x) => x.trad === trad && x.tier > 0).map((x) => x.id), turn * 7 + classes.filter((c, n) => n < at % classes.length && db.classes.get(c).powers?.trad === trad).length, 6, 17)) if (!h.powers.includes(p)) h.powers.push(p);
    const bag = (l: string[], q = 1): ItemInst[] => l.map((e) => ({ e, q }));
    const special = hand(db.specialItems.all.map((x) => x.id), at, 4, 19), rest = [...hand(db.potions.all.map((x) => x.id), at, 3, 23), ...hand(db.poisons.all.map((x) => x.id), at, 3, 29), ...hand(db.scrolls.all.map((x) => x.id), at, 3, 31), ...hand(db.gear.all.map((x) => x.id), at, 1, 37)];
    const mine = bag(special), arms: ItemInst[] = [...bag(hand(db.weapons.all.map((x) => x.id), at, 1, 41)), ...(at % 2 ? bag(hand(db.shields.all.map((x) => x.id), at, 1, 43)) : [])];
    // A material or a quality on what is not special, and one trinket each. A quality that asks for metal finds it.
    const fine = (of: 'weapon' | 'armour'): string[] => hand(db.qualities.all.filter((x) => x.of === of && !x.plus).map((x) => x.id), at, 1, 53), wq = fine('weapon'), aq = fine('armour');
    for (const a of arms) a.qual = a.e.startsWith('wpn.') ? wq : aq;
    if (at % 3 === 0) { const l = db.armours.all.filter((x) => x.metal).map((x) => x.id); mine.unshift({ e: hand(l, at, 1, 59)[0], q: 1, qual: aq }); }
    rest.push(...hand(db.trinkets.all.map((x) => x.id), at, 1, 61));
    // The starting kit stays at home, so that the special items are the ones that are worn.
    const items = [...mine, ...arms, ...bag(rest)];
    return dress(db, { ...h, items: items.map(({ slot: _, ...x }) => x) });
  }));
  const all = db.monsters.all.map((m) => m.id), l = hand(all, k, 6, 47), groups = [[l[0], l[1]], [l[2]], [l[3], l[4]], [l[5]]].map((g) => g.filter(Boolean)).filter((g) => g.length);
  return { opts: { seed, mode, profile: 'core', scenario: MAPS[k % MAPS.length], size, variants: [] } as unknown as GameOptions, heroes, foes: groups };
}
export function start(d: Deal): State {
  foes = d.foes;
  return E.newGame(d.opts, { parties: d.heroes.map((heroes, side) => ({ side: side as 0 | 1, name: side ? 'Rivals' : 'Party', heroes, leader: 0 })) } as never).state;
}

/* ------------------------------------------------------------------ what fired */

/** Paths that spoke since it was emptied: programs that ran, and modifiers that counted. */
export const spoke = new Set<string>();
/** Listens at the compiled content, from outside the engine: a program that runs, and a modifier whose conditions all held. */
export function listen(): void {
  const prog = OPS.prog;
  OPS.prog = (g, f) => { if (typeof f.v.p === 'string') spoke.add(f.v.p); for (const x of (f.v.ps as { p: string }[] | undefined) ?? []) spoke.add(x.p); prog(g, f); };
  const seen = new Set<object>();
  const mod = (m: { path: string; if?: (c: never) => unknown; type?: string }): void => {
    if (seen.has(m)) return;
    seen.add(m);
    if (m.if) { const f = m.if; m.if = (c) => { const x = f(c); if (x) spoke.add(m.path); return x; }; } else { const t = m.type; Object.defineProperty(m, 'type', { get: () => { spoke.add(m.path); return t; }, enumerable: true, configurable: true }); }
  };
  for (const r of E.C.rules.values()) for (const l of Object.values(r.mods)) for (const m of l ?? []) mod(m as never);
}
const entry = (path: string): string => path.split('#')[0];

export interface Out { seed: number; ok: boolean; scenario: string; mode: string; lvl: number; steps: number; rounds: number; ms: number; end?: string; bad?: string[]; print?: string; fired: string[]; foes: string[][] }
export function battle(db: Db, seed: number, replay: boolean): Out {
  const t0 = performance.now(), d = deal(db, seed), pick = picker(seed * 2654435761), log: Decision[] = [], bots = [BOTS.random, BOTS.scripted];
  const out: Out = { seed, ok: false, scenario: d.opts.scenario, mode: d.opts.mode, lvl: d.heroes[0][0].lvl, steps: 0, rounds: 0, ms: 0, fired: [], foes: d.foes };
  spoke.clear();
  let s: State | null = null;
  const end = (bad?: string[]): Out => { if (bad) out.bad = bad.slice(0, 5); else out.ok = true; out.steps = log.length; out.rounds = s?.round ?? 0; out.ms = Math.round(performance.now() - t0); out.fired = [...new Set([...spoke].map(entry))]; return out; };
  try {
    s = start(d);
    while (!s.over) {
      if (!s.ask) return end([`Nothing is asked, and the battle is not over: ${s.stack.map((f) => `${f.op}:${f.step}`).join(' ')}`]);
      if (log.length >= 6000) return end([`Not over after ${log.length} answers, in Round ${s.round}`]);
      // One activation in two is played well, and the other tries anything.
      const x = bots[(s.round + Math.max(0, s.ask.u)) % 2](s, s.ask, pick), title = s.ask.title;
      const who = s.ask.u, r = E.engine.step(s, x);
      s = r.state;
      log.push(x);
      // A path that was offered is long enough, unless something happens on the way.
      const at = 'act' in x && x.act?.k === 'move' ? r.events.findIndex((e) => e.t === 'move.end' && e.u === who) : -1;
      if (at >= 0 && /^There is not enough movement/.test(String(r.events[at].why)) && r.events.slice(0, at).every((e) => /^(action|ap|move\.start|step)$/.test(e.t))) return end([`An offered path falls short after answer ${log.length}: ${JSON.stringify(x).slice(0, 200)}`]);
      const no = log.length % 10 ? invariants(s) : [...soundness(s), ...stale(s)];
      if (no.length) return end([`After answer ${log.length}, "${title}": ${JSON.stringify(x).slice(0, 200)}`, ...no]);
    }
    out.print = fingerprint(s); out.end = s.over.why;
    if (replay) {
      let y = start(deal(db, seed));
      for (const x of log) y = E.engine.step(y, JSON.parse(JSON.stringify(x))).state;
      if (fingerprint(y) !== out.print) return end(['The replay ended differently']);
      if (fingerprint(cloneState(y)) !== out.print) return end(['A copy of the last state differs']);
    }
    return end();
  } catch (e) { return end([String((e as Error).message), ...String((e as Error).stack).split('\n').slice(1, 7).map((x) => x.trim().replace(/file:\/\/.*\/game\//, ''))]); }
}

/** The rules of everyone as the engine remembers them, beside the same made afresh. A difference means that something changed a combatant and did not say so. */
function stale(s: State): string[] {
  const t = cloneState(s), of = (x: State): string[] => x.units.map((u) => entries(x, u.id).map((e) => e.r.path).sort().join(' '));
  touch(t);
  const a = of(s), b = of(t);
  return a.flatMap((x, i) => (x === b[i] ? [] : [`${s.units[i].name}: remembered and true rules differ: ${[...x.split(' ').filter((y) => !b[i].split(' ').includes(y)), '|', ...b[i].split(' ').filter((y) => !x.split(' ').includes(y))].join(' ')}`]));
}

/* --------------------------------------------------------------------- report */

const read = (f: string): Out[] => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Out) : []);
/** The entries of chapters 6 to 9 that have something to fire, by id. */
export function expected(): string[] {
  const l = JSON.parse(readFileSync(join(root, 'data/ledger/entries.json'), 'utf8')) as { id: string; gate: string }[], C = E.C, has = new Set<string>();
  for (const r of C.rules.values()) if (r.on.length || r.acts.length || r.reacts.length || r.aura.length || Object.keys(r.mods).length) has.add(entry(r.path));
  for (const p of C.powers.keys()) has.add(entry(p));
  for (const p of C.uses.keys()) has.add(entry(p));
  return l.filter((x) => x.gate === 'G4' && has.has(x.id)).map((x) => x.id);
}
export function report(files: string[]): { games: number; bad: number; expected: number; fired: number; never: string[] } {
  const l = files.flatMap(read), all = expected(), hit = new Set(l.flatMap((x) => x.fired));
  // An ability counts too when a helper rule or a part of it has spoken.
  const near = (id: string): boolean => hit.has(id) || [...hit].some((h) => h.startsWith(`${id}.`));
  const never = all.filter((x) => !near(x));
  return { games: l.length, bad: l.filter((x) => !x.ok).length, expected: all.length, fired: all.length - never.length, never };
}

if (process.argv[1] === import.meta.filename) {
  const name = arg('name', 'arena'), file = join(root, '.cache/sim', `${name}.jsonl`), workers = Number(arg('workers', '3'));
  mkdirSync(join(root, '.cache/sim'), { recursive: true });
  if (process.argv.includes('--report')) {
    await loadArena();
    const r = report([file]), by: Record<string, string[]> = {};
    for (const x of r.never) (by[x.split('.')[0]] ??= []).push(x);
    console.log(JSON.stringify({ ...r, never: r.never.length }));
    for (const [k, l] of Object.entries(by)) console.log(`${k} (${l.length}): ${l.join(' ')}`);
  } else if (process.env.HS_SHARD) {
    const [k, of] = process.env.HS_SHARD.split('/').map(Number), { db, problems } = await loadArena(), t0 = Date.now(), done = new Set(read(file).map((r) => r.seed));
    if (k === 0 && problems.length) console.log(`${problems.length} problems, first: ${problems[0]}`);
    listen();
    for (let seed = Number(arg('from', '1')) + k; seed <= Number(arg('to', '100')); seed += of) {
      if (done.has(seed)) continue;
      if (Date.now() - t0 > Number(arg('minutes', '50')) * 60_000) process.exit(3);
      const r = battle(db, seed, seed % 5 === 0);
      appendFileSync(file, `${JSON.stringify(r)}\n`);
      if (!r.ok) console.log(`Battle ${seed} (${r.mode}, Level ${r.lvl}): ${r.bad!.join(' | ').slice(0, 500)}`);
    }
  } else {
    await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((ok) => fork(import.meta.filename, process.argv.slice(2), { env: { ...process.env, HS_SHARD: `${i}/${workers}` } }).on('exit', ok))));
    const l = read(file), ms = l.map((x) => x.ms).sort((a, b) => a - b);
    console.log(JSON.stringify({ games: l.length, bad: l.filter((x) => !x.ok).length, medianMs: ms[ms.length >> 1], p95Ms: ms[Math.floor(ms.length * 0.95)] }));
  }
}
