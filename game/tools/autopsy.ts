// Why parties of Heroes win, fall, and die in solo and cooperative play. It plays one adventure for each seed, and keeps what happened to every Hero.
//   node tools/autopsy.ts --name a --from 1 --to 72 --size 3 --apl 1 --bot scripted --workers 2 --minutes 9    the same command goes on where it stopped
//   node tools/autopsy.ts --name a --report                                                                    numbers only, for every line of the file
//   node tools/autopsy.ts --tell 17 --size 3 --apl 1 --bot scripted                                            that battle, in the words of the log
// The seed chooses the Core Scenario in turn, the party, and the dice, so two players of the same seeds meet the same adventures. A finished battle is one line of
// .cache/campaign/deaths/<name>.jsonl. tools/campaign.ts keeps the same facts of every battle of a campaign.
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { picker } from '../src/ai/random.ts';
import type { Db } from '../src/data/load.ts';
import * as E from '../src/engine/index.ts';
import { viewFor } from '../src/engine/view.ts';
import type { Decision, Ev, State, Uid, Unit } from '../src/engine/types.ts';
import { scripted } from '../src/rival/scripted.ts';
import { think } from '../src/rival/think.ts';
import { TUNE } from '../src/rival/look.ts';
import { QUEST } from '../src/rival/quest.ts';
import type { Level } from '../src/rival/taste.ts';
import { SCN } from '../src/scenarios/registry.ts';
import { quickParty, STYLES } from '../src/setup/party.ts';
import { nameOf, setDb } from '../src/ui/book.ts';
import { Log, plainLine } from '../src/ui/log.ts';
import type { Bot } from './play.ts';
import { loadAll } from './load.ts';

/** Every time that a Hero fell, was hurt while down, or died, with what did it. */
export interface Fall { hero: string; round: number; k: 'fall' | 'wound' | 'death'; by: string; injury?: number; wounds: number }
export interface Brief {
  scenario: string; clock: string; size: number; apl: number; grade: string; why: string; rounds: number; coins: number;
  /** Each Monster Group: who, its LVL and HP in all, the round in which it woke, and why. */
  groups: { name: string; lvl: number; hp: number; n: number; woke?: number; why?: string; slain: number }[];
  falls: Fall[]; dead: number; down: number; out: number; hurt: number; done: Record<string, number>; taken: number; dealt: number; healed: number;
  /** Rounds in which one Monster had more than one activation: there should be none that no rule explains. */
  twice: number;
}
const cap = (t: string): string => t.replace(/\*\*/g, '');
/** Watches one battle by its events. */
export class Watch {
  falls: Fall[] = []; woke = new Map<number, { r: number; why: string }>(); done: Record<string, number> = {}; taken = 0; dealt = 0; healed = 0; twice = 0;
  #last = new Map<Uid, string>(); #down: Fall | null = null; #acts = new Map<string, number>(); #round = 0;
  private count(k: string): void { this.done[k] = (this.done[k] ?? 0) + 1; }
  /** An action that changed nothing. */
  idle(what: string): void { this.count('AP for nothing'); this.count(`nothing: ${what}`); }
  see(e: Ev, s: State): void {
    if (e.t === 'round.start') this.#round = Number(e.r ?? e.n ?? s.round);
    const x = e as Ev & Record<string, any>, u: Unit | undefined = typeof x.u === 'number' ? s.units[x.u] : undefined, r = this.#round;
    const from = (by: Uid): string => (by >= 0 && s.units[by] ? (s.units[by].side === 0 ? 'one of ours' : s.units[by].key.replace(/^mon\./, '')) : String(x.why ?? x.ent ?? x.kind ?? 'no one'));
    switch (e.t) {
      case 'wake': this.woke.set(x.g, { r, why: String(x.why) }); break;
      case 'damage': case 'hploss': if (!u) break; this.#last.set(u.id, x.kind && x.kind !== 'damage' ? `${x.kind}` : from(x.by ?? -1)); if (u.kind === 'hero') this.taken += x.n; else if (u.side === 2) this.dealt += x.n; break;
      case 'heal': if (u?.kind === 'hero' && !String(x.ent).startsWith('inj.')) { this.healed += x.n; this.count(x.was <= 0 ? 'revived' : 'healed'); } break;
      case 'ko': if (u?.kind === 'hero') this.falls.push((this.#down = { hero: u.name, round: r, k: 'fall', by: from(x.by ?? -1) === 'no one' ? this.#last.get(u.id) ?? 'no one' : Number(x.by) >= 0 ? from(Number(x.by)) : this.#last.get(u.id) ?? 'no one', wounds: 0 })); break;
      case 'injury': if (this.#down) this.#down.injury = x.n; break;
      // The first Wound after a fall belongs to it.
      case 'wound': if (!u || (x.was ?? 0) > x.n) break; if (this.#down?.hero === u.name && !this.#down.wounds) this.#down.wounds = x.n; else this.falls.push({ hero: u.name, round: r, k: 'wound', by: this.#last.get(u.id) ?? '', wounds: x.n }); break;
      case 'death': if (u?.kind === 'hero') this.falls.push({ hero: u.name, round: r, k: 'death', by: cap(String(x.why)), wounds: u.wounds }); break;
      case 'act.start': if (u?.kind === 'monster' && !x.extra) { const k = `${r}.${u.id}`, n = (this.#acts.get(k) ?? 0) + 1; this.#acts.set(k, n); if (n > 1) this.twice++; } break;
      case 'extract': if (u?.kind === 'hero') this.count(x.kind === 'withdraw' ? 'withdrew' : 'extracted'); break;
      case 'attack': if (u?.kind === 'hero') this.count('attacks'); else if (u?.kind === 'monster') this.count('monster attacks'); break;
      case 'dodge': this.count('dodges'); break;
      case 'interact': this.count('interactions'); break;
      default:
    }
  }
  brief(s: State): Brief {
    const h = s.units.filter((u) => u.key.startsWith('hero:') && u.side === 0), o = s.over!;
    return {
      scenario: s.opts.scenario, clock: String(s.scen.clock ?? '').replace('clock.', ''), size: s.opts.size, apl: s.apl, grade: String(o.grade), why: String(o.why), rounds: s.round, coins: o.coins[0],
      groups: s.groups.map((g) => { const l = g.units.map((i) => s.units[i]), w = this.woke.get(g.n); return { name: g.name, lvl: l.reduce((n, u) => n + (u.mon?.lvl ?? 0), 0), hp: l.reduce((n, u) => n + u.hpMax, 0), n: l.length, ...(w ? { woke: w.r, why: w.why } : g.awake ? { woke: 0, why: 'setup' } : {}), slain: l.filter((u) => u.at === 'dead').length }; }),
      falls: this.falls, dead: h.filter((u) => u.at === 'dead').length, down: h.filter((u) => u.at === 'in' && u.hp <= 0).length, out: h.filter((u) => u.at === 'escaped').length, hurt: h.reduce((n, u) => n + u.wounds, 0),
      done: this.done, taken: this.taken, dealt: this.dealt, healed: this.healed, twice: this.twice,
    };
  }
}
/** Everything of a battle that an action could change, without what the action itself costs. */
const sketch = (s: State): string => JSON.stringify([s.round, s.units.map((u) => [u.sq, u.hp, u.thp, u.at, u.cond.map((c) => c.c), u.rules.length, u.weapons, u.carry, u.items.length, u.luck, u.mon?.shaken]), s.objs.map((o) => [o.gone, o.held, o.sq, o.x, o.owner]), s.zones.length, s.patches.length, s.groups.map((g) => g.awake), s.scen, s.parties.map((p) => p?.coins.length)]);
/** A player by name: 'scripted', or a level of the planner. */
export function playerOf(name: string): Bot { return name === 'scripted' ? scripted : (s, q, pick) => think(viewFor(s, q.side), q, { level: name as Level, seed: pick(1 << 30) }).decision; }

const CORE = (): string[] => [...SCN.scenarios.keys()].filter((x) => /^scn\.(greenmark|ashlands|undermarches|pale-city|sun-drowned|mire)-\d$/.test(x)).sort((a, b) => Number(a.at(-1)) - Number(b.at(-1)) || (a < b ? -1 : 1));
/** The adventure of a seed, with a party of the builder. */
export function adventure(db: Db, seed: number, size: number, apl: number): { state: State; events: Ev[] } {
  const all = CORE(), p = quickParty(db, picker(seed * 7919), { size, lvl: apl, style: STYLES[seed % STYLES.length] });
  return E.newGame({ seed: seed * 104729, mode: 'pve', profile: 'core', scenario: all[(seed - 1) % all.length], size, variants: [] }, { parties: [{ side: 0, name: 'The Company', heroes: p.heroes, leader: p.leader }] } as never);
}
export function play(db: Db, seed: number, size: number, apl: number, bot: Bot, tell?: (e: Ev, s: State) => void, on?: (s: State, d: Decision) => void): Brief {
  const w = new Watch(), first = adventure(db, seed, size, apl), pick = picker(seed * 31 + 5);
  let s = first.state, n = 0;
  for (const e of first.events) { w.see(e, s); tell?.(e, s); }
  while (!s.over) {
    if (!s.ask || n++ > 8000) throw new Error('The battle does not end');
    const d = bot(s, s.ask, pick);
    on?.(s, d);
    const r = E.step(s, d), was = s;
    s = r.state;
    if (d.act && d.act.k !== 'end' && sketch(was) === sketch(s)) w.idle(d.act.k === 'ability' ? d.act.r : d.act.k === 'interact' ? d.act.how : d.act.k === 'power' ? d.act.p : d.act.k);
    for (const e of r.events) { w.see(e, s); tell?.(e, s); }
  }
  return w.brief(s);
}

const pct = (a: number, b: number): string => `${b ? Math.round((100 * a) / b) : 0}%`;
const tally = (l: string[]): Record<string, number> => { const o: Record<string, number> = {}; for (const k of l) o[k] = (o[k] ?? 0) + 1; return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1])); };
/** What many battles have in common. */
export function report(l: Brief[]): Record<string, unknown> {
  const n = l.length, won = l.filter((b) => b.grade === 'major' || b.grade === 'costly'), sum = (f: (b: Brief) => number): number => l.reduce((a, b) => a + f(b), 0), heroes = sum((b) => b.size), avg = (f: (b: Brief) => number): number => Math.round((10 * sum(f)) / Math.max(1, n)) / 10, falls = l.flatMap((b) => b.falls);
  return {
    battles: n, won: pct(won.length, n), grades: tally(l.map((b) => b.grade)), rounds: avg((b) => b.rounds), ends: tally(l.filter((b) => !won.includes(b)).map((b) => b.why.replace(/Round \d+/, 'The last round'))),
    'coins each': avg((b) => b.coins), 'Heroes dead': pct(sum((b) => b.dead), heroes), 'down at the end': pct(sum((b) => b.down), heroes), 'Heroes out': pct(sum((b) => b.out), heroes), 'Wounds for each Hero': Math.round((100 * sum((b) => b.hurt)) / heroes) / 100,
    'falls each': avg((b) => b.falls.filter((f) => f.k === 'fall').length), 'Wounds while down': avg((b) => b.falls.filter((f) => f.k === 'wound').length), 'falls in round': tally(falls.filter((f) => f.k === 'fall').map((f) => String(f.round))),
    deaths: tally(falls.filter((f) => f.k === 'death').map((f) => f.by)), 'felled by': Object.fromEntries(Object.entries(tally(falls.filter((f) => f.k === 'fall').map((f) => f.by))).slice(0, 14)),
    monsters: { groups: avg((b) => b.groups.length), lvl: avg((b) => b.groups.reduce((a, g) => a + g.lvl, 0)), hp: avg((b) => b.groups.reduce((a, g) => a + g.hp, 0)), 'awake by round 1, 2, 3, 4': [1, 2, 3, 4].map((r) => avg((b) => b.groups.filter((g) => g.woke !== undefined && g.woke <= r).length)), woke: tally(l.flatMap((b) => b.groups.flatMap((g) => (g.why ? [g.why] : [])))), slain: avg((b) => b.groups.reduce((a, g) => a + g.slain, 0)), of: avg((b) => b.groups.reduce((a, g) => a + g.n, 0)) },
    'damage dealt, taken, healed': [avg((b) => b.dealt), avg((b) => b.taken), avg((b) => b.healed)], did: Object.fromEntries(Object.entries(l.reduce<Record<string, number>>((o, b) => { for (const k in b.done) o[k] = (o[k] ?? 0) + b.done[k]; return o; }, {})).map(([k, v]) => [k, Math.round((10 * v) / n) / 10])), twice: sum((b) => b.twice),
    'won by scenario': Object.fromEntries(Object.entries(tally(l.map((b) => b.scenario))).sort().map(([k, m]) => [k.slice(4), `${won.filter((b) => b.scenario === k).length}/${m}`])),
  };
}

if (process.argv[1] === import.meta.filename) {
  const arg = (k: string, d = ''): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : (process.argv[i + 1] ?? ''); };
  const dir = join(import.meta.dirname, '../.cache/campaign/deaths'), file = join(dir, `${arg('name', 'a')}.jsonl`), from = Number(arg('from', '1')), to = Number(arg('to', '36')), size = Number(arg('size', '3')), apl = Number(arg('apl', '1')), bot = arg('bot', 'scripted'), workers = Number(arg('workers', '2'));
  const done = (): (Brief & { seed: number })[] => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)) : []);
  mkdirSync(dir, { recursive: true });
  // Other numbers for the scripted player, to compare them: --tune quest.flee=0.4,look.life=5
  for (const x of arg('tune').split(',').filter(Boolean)) { const [, m, k, v] = /^(\w+)\.(\w+)=(.+)$/.exec(x)!; (m === 'quest' ? QUEST : TUNE)[k] = Number(v); }
  if (process.argv.includes('--tell')) {
    const { db } = await loadAll(); setDb(db);
    const log = new Log({ name: nameOf }), b = play(db, Number(arg('tell')), size, apl, playerOf(bot), (e, s) => { log.add(e, s); });
    for (const x of log.lines) console.log(x.k === 'round' || x.k === 'phase' ? `== ${plainLine(x)}` : `${x.k === 'act' ? '  > ' : '    '}${plainLine(x)}`);
    console.log(JSON.stringify(b, null, 1));
  } else if (process.env.HS_SHARD) {
    const [k, of] = process.env.HS_SHARD.split('/').map(Number), { db } = await loadAll(), had = new Set(done().map((x) => x.seed)), until = performance.now() + Number(arg('minutes', '9')) * 60_000;
    for (let seed = from; seed <= to; seed++) {
      if ((seed - from) % of !== k || had.has(seed)) continue;
      if (performance.now() > until) process.exit(3);
      try { appendFileSync(file, `${JSON.stringify({ seed, ...play(db, seed, size, apl, playerOf(bot)) })}\n`); } catch (e) { console.log(`Seed ${seed}: ${String((e as Error).stack).slice(0, 500)}`); }
    }
    process.exit(0);
  } else {
    if (!process.argv.includes('--report')) await Promise.all(Array.from({ length: workers }, (_, k) => new Promise<void>((ok) => { fork(import.meta.filename, process.argv.slice(2), { env: { ...process.env, HS_SHARD: `${k}/${workers}` } }).on('exit', () => ok()); })));
    const l = done().filter((x) => !process.argv.includes('--from') || (x.seed >= from && x.seed <= to));
    console.log(JSON.stringify(report(l), null, 1));
  }
}
