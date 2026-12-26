// Proof that every Core Scenario plays to every ending (gate 5): whole battles without a person, from their seeds, until each ending has been seen.
//   node tools/outcomes.ts --name g5 --workers 2 --minutes 20     plays what is still missing, for so many minutes of the processor in each worker; again: goes on
//   node tools/outcomes.ts --name g5 --only scn.mire-2,sec.mire   only cells whose id begins so
//   node tools/outcomes.ts --name g5 --report                     the table. Exit code 1 while anything is missing
//   node tools/outcomes.ts --maps [--sheet /tmp/maps36]           every map against the data, at every size, and a contact sheet
// A cell is a scenario, a mode, and a size. Each is played by the plain player for both sides first (--plain times, default 2), and that alone is the win rate. Then, while an
// ending has not been seen, by a strong party (a higher Level, coins to spend, a better player), a poor one (Level 1, a player who knows no goals), or one that walks off. Where every strong
// party has failed, one that goes from step to step of the objective takes over (`STEPS`).
// A finished battle is one line of .cache/outcomes/<name>.jsonl. Battles that broke something are played again by the next run.
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { picker } from '../src/ai/random.ts';
import type { Db } from '../src/data/load.ts';
import * as E from '../src/engine/index.ts';
import { C } from '../src/engine/content.ts';
import { actions, check, declare, fallback, moves, path, targets } from '../src/engine/legal.ts';
import { EXITS } from '../src/engine/move.ts';
import type { Ask, Decision, Ev, Obj, Side, State, StepResult, Unit } from '../src/engine/types.ts';
import { distHalf, grid } from '../src/engine/geom.ts';
import { flood } from '../src/rival/look.ts';
import { QUEST } from '../src/rival/quest.ts';
import { SCN } from '../src/scenarios/registry.ts';
import { quickParty } from '../src/setup/party.ts';
import { loadAll } from './load.ts';
import { player } from './duel.ts';
import { play, type Bot } from './play.ts';

const DIR = join(import.meta.dirname, '../.cache/outcomes');
export type Mode = 'pve' | 'pvpve';
/** Who plays, how high, and with how many coins beyond the starting ones. */
export interface Hand { bot: string; lvl: number; coins?: number; /** Never turns back while the objective can still be met, and holds it dearer than its life. */ bold?: true }
export interface Plan { id: string; cell: string; k: number; seed: number; scenario: string; mode: Mode; size: number; how: 'plain' | 'strong' | 'poor' | 'off'; hands: Hand[]; sec: string[]; wea: string }
export interface Row extends Plan { ok: boolean; bad?: string[]; end?: string; winner?: number; grade?: string; coins?: number[]; rounds: number; steps: number; acts: number; ms: number; /** Of each Secondary Objective: was it tried, and was it completed? */ secs?: Record<string, { tried: boolean; done: boolean }>; print?: string }

export const CORE = ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'].flatMap((c) => [1, 2, 3, 4, 5, 6].map((n) => `scn.${c}-${n}`));
export const GRADES = ['major', 'costly', 'withdrawal', 'catastrophe'];
const climate = (scenario: string): string => scenario.slice(4, -2);
const MODES: Mode[] = ['pve', 'pvpve'], SIZES = [1, 2, 3, 4];
/** Ever richer, and too bold to turn back; the Level goes round, because the Monsters grow with it. The last ones also think longer. And poorer and poorer. */
const rich = (bot: string, lvl: number, coins: number): Hand => ({ bot, lvl, coins, bold: true });
const STRONG: Hand[] = [rich('scripted', 5, 6000), rich('captain', 4, 40000), rich('scripted', 4, 20000), rich('scripted', 8, 6000), rich('captain', 8, 40000), rich('scripted', 2, 20000), rich('captain', 5, 40000), rich('scripted', 10, 40000), rich('scripted', 5, 40000), rich('scripted', 4, 40000)];
/** How often a strong party tries. */
const TRIES = 240;
/** How often in all, with those who go from step to step, and who they are. A lone Hero wins scn.sun-drowned-2 about once in 1000 battles. */
const SEEKS = 4000, SEEKERS = ['seeker', 'seeker 8/6', 'seeker 12/5', 'seeker 3/9'];
const POOR: Hand[] = [{ bot: 'beginner', lvl: 1 }, { bot: 'random', lvl: 1 }];
const LEVELS = [3, 5, 2, 7, 4, 1, 6, 8];
const hash = (t: string): number => { let a = 0x811c9dc5; for (let i = 0; i < t.length; i++) a = Math.imul(a ^ t.charCodeAt(i), 0x01000193); return ((a >>> 0) % 0x3fffffff) + 1; };

/* ------------------------------------------------------------------- plans */

export interface Cell { id: string; scenario: string; mode: Mode; size: number; about?: 'grade' | 'sec' | 'wea' }
/** Every scenario in both modes at every size. Then what is asked of a scenario as a whole, of a Secondary Objective, and of a Weather result. */
export function cells(): Cell[] {
  const out: Cell[] = [];
  for (const mode of MODES) for (const size of SIZES) for (const s of CORE) out.push({ id: `${s}/${mode}/${size}`, scenario: s, mode, size });
  for (const s of CORE) out.push({ id: `${s}/grades`, scenario: s, mode: 'pve', size: 3, about: 'grade' });
  for (const [about, ids] of [['sec', [...SCN.secondaries.keys()].filter((x) => x.startsWith('sec.'))], ['wea', [...SCN.weathers.keys()]]] as const) ids.forEach((id, i) => { const l = CORE.filter((s) => climate(s) === id.split('.')[1]); if (l.length) out.push({ id, scenario: l[i % 6], mode: 'pve', size: 3, about }); });
  return out;
}
const won = (r: Row, side: number): boolean => r.ok && r.winner === side;
const good = (rows: Row[]): Row[] => rows.filter((r) => r.ok);
/** What a cell still lacks: 'win' and 'loss', or a grade, or that something is tried. */
export function lacks(c: Cell, all: readonly Row[], plain = 2): string[] {
  if (c.about === 'grade') { const l = all.filter((r) => r.ok && r.scenario === c.scenario && r.mode === 'pve'); return GRADES.filter((g) => !l.some((r) => r.grade === g)); }
  if (c.about === 'sec') { const l = all.filter((r) => r.ok && r.secs?.[c.id]); return !l.length ? ['set out'] : l.some((r) => r.secs![c.id].tried || r.secs![c.id].done) ? [] : ['tried']; }
  if (c.about === 'wea') return all.some((r) => r.ok && r.wea === c.id) ? [] : ['in play'];
  const l = good(all.filter((r) => r.cell === c.id)), out: string[] = [];
  if (l.filter((r) => r.how === 'plain').length < plain) out.push('plain');
  // A battle for the grades, or for an objective, is a battle of this scenario, mode, and size as well.
  const any = good(all.filter((r) => r.scenario === c.scenario && r.mode === c.mode && r.size === c.size));
  if (!any.some((r) => won(r, 0))) out.push('win');
  if (!any.some((r) => (c.mode === 'pve' ? !won(r, 0) : won(r, 1)))) out.push('loss');
  return out;
}
/** The next battle of a cell, or null when nothing is missing or enough has been tried. The same rows give the same battle. */
export function next(c: Cell, all: readonly Row[], db: Db, plain = 2): Plan | null {
  const no = lacks(c, all, plain), mine = all.filter((r) => r.cell === c.id && r.ok), k = mine.length, tries = (h: string): number => mine.filter((r) => r.how === h).length;
  if (!no.length) return null;
  const at = cellNo(c), base = { id: `${c.id}#${k}`, cell: c.id, k, seed: hash(`${c.id}#${k}`), scenario: c.scenario, mode: c.mode, size: c.size };
  const secs = db.secondary.all.filter((x) => x.climate === climate(c.scenario)).map((x) => x.id), weas = db.weather.all.filter((x) => x.climate === climate(c.scenario)).map((x) => x.id);
  // The decks of the climate go round, so that a few battles set out everything.
  const n = at + 24 * k, sec = c.about === 'sec' ? [c.id] : c.mode === 'pve' ? [secs[n % 20]] : [secs[(2 * n) % 20], secs[(2 * n + 1) % 20]], wea = c.about === 'wea' ? c.id : weas[(n + k + Math.floor(n / 6)) % 6];
  const plainHand: Hand = { bot: 'scripted', lvl: LEVELS[(c.size - 1 + k * 4 + CORE.indexOf(c.scenario)) % LEVELS.length] };
  const fill = (how: Plan['how'], ...hands: Hand[]): Plan => ({ ...base, how, hands: c.mode === 'pve' ? hands.slice(0, 1) : hands.length > 1 ? hands : [hands[0], hands[0]], sec, wea });
  const strong = tries('strong'), poor = tries('poor');
  if (c.about === 'sec' || c.about === 'wea') {
    if (c.about === 'sec' && k % 2) { const p = fill('strong', { bot: 'curious', lvl: k < 4 ? 4 : 2, coins: 6000, bold: true }); return k >= 10 ? null : { ...p, wea: climate(c.scenario) === 'sun-drowned' ? 'wea.sun-drowned.unbearable-sun-and-heat' : p.wea }; }
    return k >= 10 ? null : fill(k ? 'strong' : 'plain', k ? STRONG[(k / 2 | 0) % 3] : { bot: 'scripted', lvl: 5 });
  }
  if (c.about === 'grade') {
    if (no.includes('withdrawal') && tries('off') < 3) return fill('off', { bot: 'deserter', lvl: 3 });
    if (no.includes('catastrophe') && poor < 4) return fill('poor', POOR[poor % 2]);
    return (no.includes('major') || no.includes('costly')) && strong < TRIES ? { ...fill('strong', STRONG[strong % STRONG.length]), size: 2 + (strong % 3) } : null;
  }
  if (no.includes('plain')) return fill('plain', plainHand);
  if (c.mode === 'pvpve') return no.includes('win') ? (strong < 60 ? fill('strong', STRONG[strong % STRONG.length], POOR[0]) : null) : strong < 60 ? fill('strong', POOR[0], STRONG[strong % STRONG.length]) : null;
  if (no.includes('win')) return strong < TRIES ? fill('strong', STRONG[strong % STRONG.length]) : STEPS[c.scenario] && strong < SEEKS ? fill('strong', rich(SEEKERS[strong % 4], 1 + (strong >> 2) % 10, 40000)) : null;
  return poor < 4 ? fill('poor', POOR[poor % 2]) : null;
}
/** The place of a cell among the 24 of one mode in its climate. */
const cellNo = (c: Cell): number => (CORE.indexOf(c.scenario) % 6) + 6 * (c.size - 1) + (c.about ? 5 : 0);

/* ----------------------------------------------------------------- players */

/** It wants nothing but to be gone: straight to the nearest way out. */
export const deserter: Bot = (s, q, pick) => {
  if (q.domain !== 'act') return q.ctx.suggest !== undefined ? { n: q.n, pick: [String(q.ctx.suggest)] } : fallback(s, q, pick);
  const u = s.units[q.u], x = EXITS.of(s, u), ok = (d: Decision): boolean => check(s, d) === null, bs = u.sq < 0 || !x?.cells.length ? [] : actions(s, u.id).filter((b) => !b.no);
  for (const id of ['stand', 'leave']) { const b = bs.find((y) => y.id === id); if (!b) continue; const l = id === 'leave' ? targets(s, u.id, id, [], []).squares : [-1]; for (const z of l.slice(0, 6)) { const d = { n: q.n, act: declare(s, u.id, id, z < 0 ? [] : [{ sq: [z] }], []) }; if (ok(d)) return d; } }
  if (bs.some((b) => b.id === 'move')) {
    const far = flood(grid(s), x!.cells); let to = -1, top = far[u.sq] < 0 ? 1e9 : far[u.sq];
    moves(s, u.id, 'walk').cost.forEach((c, z) => { if (c > 0 && far[z] >= 0 && far[z] < top) { top = far[z]; to = z; } });
    const p = to < 0 ? null : path(s, u.id, 'walk', to), d: Decision | null = p && { n: q.n, act: { k: 'move', mode: 'walk', path: p.path } };
    if (d && ok(d)) return d;
  }
  return fallback(s, q, pick);
};
/** What an objective needs that no shop list has: the only thing in the book that explodes (4238), for the echoes of 11479, and water in the heat, for 11789. */
const KIT = ['pot.t3.dragon-egg', 'gear.waterskin'];
/** It has come for the Secondary Objectives: it goes to where the first one is, and uses there what it brought. For the rest it plays as the scripted player does. */
export const curious = (id: string): Bot => { const plain = player('scripted', 1); return (s, q, pick) => {
  if (q.domain !== 'act') { const o = q.options?.find((x) => !x.no && /Waterskin/.test(x.label)); return o ? { n: q.n, pick: [o.id] } : plain(s, q, pick); }
  const u = s.units[q.u], w = s.map.w, lie = s.objs.filter((o) => o.x?.sec === id && !o.gone && o.held < 0).flatMap((o) => o.cells ?? [o.sq]), site = lie.length ? lie : ((s.scen as { drowned?: number[] }).drowned ?? []);
  if (u.sq < 0 || u.hp <= 0 || !site.length) return plain(s, q, pick);
  const far = flood(grid(s), site), ok = (d: Decision): boolean => check(s, d) === null, near = (z: number): number => Math.min(...site.map((c) => distHalf(w, z, 1, c, 1))), bs = actions(s, u.id).filter((b) => !b.no);
  if (near(u.sq) <= 8) for (const [i, it] of u.items.entries()) if (it.e === KIT[0] && it.q > 0 && bs.some((b) => b.id === `item:${i}`)) for (const z of targets(s, u.id, `item:${i}`, [], []).squares.slice(0, 8)) { const d = { n: q.n, act: declare(s, u.id, `item:${i}`, [{ sq: [z] }], []) }; if (ok(d)) return d; }
  for (const b of bs) { const o = b.id.startsWith('interact:') ? s.objs[Number(b.id.split(':')[1])] : null, d = o?.x?.sec === id ? { n: q.n, act: declare(s, u.id, b.id, []) } : null; if (d && ok(d)) return d; }
  if (bs.some((b) => b.id === 'move')) {
    let to = -1, top = far[u.sq] < 0 ? 1e9 : far[u.sq];
    moves(s, u.id, 'walk').cost.forEach((c, z) => { if (c > 0 && far[z] >= 0 && far[z] < top) { top = far[z]; to = z; } });
    const p = to < 0 ? null : path(s, u.id, 'walk', to), d: Decision | null = p && { n: q.n, act: { k: 'move', mode: 'walk', path: p.path } };
    if (d && ok(d)) return d;
  }
  return plain(s, q, pick);
}; };
/** The steps of a scenario that the other players see too late, one after another: where to go, and what to use there. Nothing at all is the way out. */
const STEPS: Record<string, (s: State, u: Unit) => Obj[]> = {
  // 13900: three Loci, the Lost Brazier, the Altar of Binding, and out. Whoever is not the bearer goes ahead.
  'scn.sun-drowned-2': (s, u) => {
    const b = s.objs.find((o) => o.key === 'brazier');
    return !b ? s.objs.filter((o) => o.kind === 'locus' && !o.x?.found) : b.gone || s.scen.claimed ? [] : b.held < 0 ? [b] : b.held === u.id ? s.objs.filter((o) => o.key === 'altar') : [];
  },
};
/** It goes from step to step of the objective. With `near` it first fights whatever is Awake within so many inches, as the scripted player does, until the round `till` or until nothing but the way out is left. For a scenario without `STEPS` it is the scripted player. */
export const seeker = (near = 0, till = 0): Bot => { const plain = player('scripted', 1); return (s, q, pick) => {
  const steps = STEPS[s.opts.scenario], u = s.units[q.u];
  if (!steps || q.domain !== 'act' || u.sq < 0 || u.hp <= 0) return plain(s, q, pick);
  if (s.round < till && steps(s, u).length && s.units.some((x) => x.kind === 'monster' && x.at === 'in' && x.hp > 0 && s.groups[x.group - 1]?.awake && distHalf(s.map.w, x.sq, x.sz, u.sq, 1) <= 2 * near)) return plain(s, q, pick);
  const w = s.map.w, ok = (d: Decision): boolean => check(s, d) === null, bs = actions(s, u.id).filter((b) => !b.no), to = steps(s, u), site = to.length ? to.flatMap((o) => o.cells ?? [o.sq]) : EXITS.of(s, u)?.cells ?? [];
  for (const id of to.length ? ['stand'] : ['stand', 'leave']) { const b = bs.find((y) => y.id === id); if (!b) continue; const l = id === 'leave' ? targets(s, u.id, id, [], []).squares : [-1]; for (const z of l.slice(0, 6)) { const d = { n: q.n, act: declare(s, u.id, id, z < 0 ? [] : [{ sq: [z] }], []) }; if (ok(d)) return d; } }
  for (const b of bs) if (b.id.startsWith('interact:') && to.some((o) => o.id === Number(b.id.split(':')[1]))) { const d = { n: q.n, act: declare(s, u.id, b.id, []) }; if (ok(d)) return d; }
  if (bs.some((b) => b.id === 'move')) {
    const far = flood(grid(s), site); let z = -1, top = far[u.sq] < 0 ? 1e9 : far[u.sq];
    moves(s, u.id, 'walk').cost.forEach((c, y) => { if (c > 0 && far[y] >= 0 && far[y] < top) { top = far[y]; z = y; } });
    const p = z < 0 ? null : path(s, u.id, 'walk', z), d: Decision | null = p && { n: q.n, act: { k: 'move', mode: 'walk', path: p.path } };
    if (d && ok(d)) return d;
  }
  // Beside it with too few AP: the next activation has them all.
  if (to.length && u.ap < 3 && site.some((z) => distHalf(w, z, 1, u.sq, 1) <= 2)) { const d: Decision = { n: q.n, act: { k: 'end' } }; if (ok(d)) return d; }
  return plain(s, q, pick);
}; };
/** The same player with more at stake: what a party without a rival fears (`QUEST`) is set for its own decisions alone. */
const BOLD: Record<string, number> = { flee: 0, coin: 1.6, wound: 1, late: -3 };
const bold = (b: Bot): Bot => (s, q, pick) => { const was = { ...QUEST }; Object.assign(QUEST, BOLD); try { return b(s, q, pick); } finally { Object.assign(QUEST, was); } };
const bot = (h: Hand, seed: number, sec = ''): Bot => { const b = h.bot === 'deserter' ? deserter : h.bot === 'curious' ? curious(sec) : h.bot.startsWith('seeker') ? seeker(...(h.bot.split(' ')[1] ?? '0/0').split('/').map(Number)) : player(h.bot, seed); return h.bold ? bold(b) : b; };

/* ------------------------------------------------------------------ battles */

export function lay(db: Db, p: Plan): StepResult {
  const pick = picker(p.seed);
  const parties = p.hands.map((h, side) => { const m = quickParty(db, pick, { size: p.size, lvl: h.lvl, id: side ? 'b' : 'a', ...(h.coins ? { coins: h.coins * p.size } : {}) }); if (h.bot === 'curious') for (const x of m.heroes) for (const e of KIT) x.items.push({ e, q: 3 }); return { side: side as Side, name: side ? 'Rivals' : 'Party', heroes: m.heroes, leader: m.leader }; });
  return E.newGame({ seed: p.seed, mode: p.mode, profile: 'core', scenario: p.scenario, size: p.size, weather: p.wea, variants: ['auto-setup', ...p.sec.map((x) => `sec:${x}`)] } as never, { parties } as never);
}
/** Has somebody done something about a Secondary Objective: used what belongs to it, set off its trap or its Check, hurt whoever guards it or was brought in by it, or gained its Reward? */
function touched(s: State, d: Decision, after: State, ev: Ev[], id: string): boolean {
  const a = 'act' in d ? (d.act as { k: string; o?: number }) : null;
  if (a && ((a.o !== undefined && s.objs[a.o]?.x?.sec === id) || JSON.stringify(a).includes(id))) return true;
  const its = JSON.stringify(C.rules.get(id)?.spec ?? '');
  for (const e of ev as (Ev & Record<string, unknown>)[]) {
    if (e.t !== 'damage' && e.t !== 'check') continue;
    const t = after.units[Number(e.u)], by = after.units[Number(e.by ?? -1)], x = t && after.groups[t.group - 1]?.x;
    if (e.ent === id && t?.kind === 'hero') return true;
    if (e.t === 'damage' && t && by && by.side !== 2 && (t.x?.sec === id || after.objs[Number(t.x?.obj ?? -1)]?.x?.sec === id || x?.sec === id || (x?.sent && its.includes(`"${String(x.sent)}"`)))) return true;
  }
  return after.units.some((u) => u.kind === 'npc' && u.x?.sec === id && u.x.with !== undefined) || (after.scen.$sec as Record<string, unknown> | undefined)?.[id] !== undefined;
}
export function battle(db: Db, p: Plan): Row {
  const t0 = process.cpuUsage(), bots = p.hands.map((h, i) => bot(h, p.seed * 7 + i, p.sec[0])), secs: NonNullable<Row['secs']> = Object.fromEntries(p.sec.map((x) => [x, { tried: false, done: false }]));
  let end: State | null = null;
  const r = play(db, { seed: p.seed, scenario: p.scenario, mode: p.mode, size: p.size }, {
    every: 8, replay: true, make: () => lay(db, p), bot: (s: State, q: Ask, pick) => bots[q.side === 1 ? 1 : 0](s, q, pick),
    see: (s, d, after, ev) => { end = after; for (const x of p.sec) if (!secs[x].tried && touched(s, d, after, ev, x)) secs[x].tried = true; },
  });
  const o = (end as State | null)?.over, c = process.cpuUsage(t0);
  for (const x of (o?.detail as { secondaries?: { id: string; done: boolean }[] } | undefined)?.secondaries ?? []) if (secs[x.id]) secs[x.id].done = x.done;
  if (r.ok && o?.detail && (end as State | null)!.scen.wea !== p.wea) { /* The Weather may change on the way (11427). */ }
  return { ...p, ok: r.ok, ...(r.bad ? { bad: r.bad } : {}), ...(o ? { end: o.why, winner: o.winner, grade: o.grade, coins: o.coins } : {}), rounds: r.rounds, steps: r.steps, acts: r.acts, ms: Math.round((c.user + c.system) / 1000), secs, ...(r.print ? { print: r.print } : {}) };
}

/* ------------------------------------------------------------------- report */

/** The last line of each battle counts: one that was played again takes the place of the first. */
export function read(f: string): Row[] { const m = new Map<string, Row>(); if (existsSync(f)) for (const l of readFileSync(f, 'utf8').split('\n')) if (l) { try { const r = JSON.parse(l) as Row; m.set(r.id, r); } catch { /* A line cut off by a stop. */ } } return [...m.values()]; }
const pct = (n: number, of: number): string => (of ? `${Math.round((100 * n) / of)}%` : '-');
const median = (l: number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0;
export interface Line { scenario: string; mode: Mode; plain: number; win: number; draw: number; loss: number; rounds: number; of: number; ends: [string, number][]; note: string }
export function table(all: Row[]): Line[] {
  return CORE.flatMap((scenario) => MODES.map((mode): Line => {
    const l = good(all).filter((r) => r.scenario === scenario && r.mode === mode && !/^(sec|wea)\./.test(r.cell)), p = l.filter((r) => r.how === 'plain'), n = (f: (r: Row) => boolean): number => p.filter(f).length, ends = new Map<string, number>(), notes: string[] = [];
    for (const r of p) { const w = `${r.winner === 0 ? '+' : r.winner === 1 ? '-' : mode === 'pve' ? '-' : '='} ${r.end}`; ends.set(w, (ends.get(w) ?? 0) + 1); }
    const win = n((r) => r.winner === 0), draw = mode === 'pve' ? 0 : n((r) => r.winner === -1), loss = p.length - win - draw;
    if (p.length) {
      // A win for either party is the same thing in competitive play: there only draws are an outlier.
      if (mode === 'pve') { if (!win) { const s = l.filter((r) => r.how === 'strong' && r.winner === 0); notes.push(s.length ? `never won by plain parties; won by ${[...new Set(s.map((r) => `${r.hands[0].bold ? 'a bold ' : ''}${r.hands[0].bot} at Level ${r.hands[0].lvl}${r.hands[0].coins ? ` with ${r.hands[0].coins} coins each` : ''}`))].slice(0, 2).join(' and ')}` : 'NEVER WON'); } else if (!loss) notes.push('never lost by plain parties'); else if (win > 0.9 * p.length) notes.push('won over 90%'); }
      else if (draw > 0.5 * p.length) notes.push('mostly draws');
    }
    return { scenario, mode, plain: p.length, win, draw, loss, rounds: median(p.map((r) => r.rounds)), of: SCN.scenarios.get(scenario)?.rounds ?? 0, ends: [...ends].sort((a, b) => b[1] - a[1]), note: notes.join('; ') };
  }));
}
export function missing(all: Row[], only: string[] = [], plain = 2): string[] {
  const broken = all.filter((r) => !r.ok && hit(r.cell, only)).map((r) => `${r.id}: broken: ${r.bad?.join(' | ').slice(0, 300)}`);
  return [...broken, ...cells().filter((c) => hit(c.id, only)).flatMap((c) => { const l = lacks(c, all, plain); return l.length ? [`${c.id}: ${l.join(', ')}`] : []; })];
}
const hit = (id: string, only: string[]): boolean => !only.length || only.some((o) => id === o || id.startsWith(`${o}/`) || (!/\d$/.test(o) && id.startsWith(o)));

/* ---------------------------------------------------------------------- run */

const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
if (import.meta.main) {
  const name = arg('name', 'g5'), file = join(DIR, `${name}.jsonl`), only = arg('only', '').split(',').filter(Boolean), plain = Number(arg('plain', '2')), workers = Math.min(3, Number(arg('workers', '2')));
  mkdirSync(DIR, { recursive: true });
  const { db, problems } = await loadAll();
  if (process.argv.includes('--maps')) {
    const { contact, maps } = await import('./outcomes-maps.ts'), hand = { bot: 'scripted', lvl: 5 };
    const { rows, pictures } = maps(db, CORE.filter((s) => hit(s, only)), arg('seeds', '1,2,3').split(',').map(Number), (scenario, mode, size, seed) => lay(db, { id: '', cell: '', k: 0, seed, scenario, mode, size, how: 'plain', hands: mode === 'pve' ? [hand] : [hand, hand], sec: ['none'], wea: 'none' }).state);
    for (const r of rows) { console.log(`${r.id.slice(4).padEnd(18)}${String(r.boards).padStart(3)} boards ${String(r.checks).padStart(5)} checks${r.fallback ? `  ${r.fallback} as printed` : ''}${r.shut.size ? `  shut by the text: ${[...r.shut].join('; ').replaceAll(' cannot be reached', '')}` : ''}  ${r.bad.size ? `${r.bad.size} WRONG` : 'right'}`); for (const [x, n] of [...r.bad].slice(0, 6)) console.log(`    ${n}x ${x}`); }
    if (process.argv.includes('--sheet')) console.log((await contact(pictures, arg('sheet', '/tmp/maps36'))).join('\n'));
    process.exit(rows.some((r) => r.bad.size) ? 1 : 0);
  }
  if (process.env.HS_SHARD) {
    const [i, of] = process.env.HS_SHARD.split('/').map(Number), most = Number(arg('minutes', '20')) * 60e6, mine = cells().filter((c) => hit(c.id, only)).filter((_, j) => j % of === i);
    const spent = (): number => { const c = process.cpuUsage(); return c.user + c.system; }, again = new Set<string>();
    if (!i && problems.length) console.log(`${problems.length} problems, first: ${problems[0]}`);
    for (let some = true; some;) {
      some = false;
      for (const c of mine) {
        // What the others have played counts as well: a Secondary Objective may have been tried anywhere.
        const p = next(c, read(file), db, plain);
        if (!p || again.has(p.id)) continue;
        if (spent() > most) process.exit(3);
        const r = battle(db, p);
        some = true;
        if (!r.ok) again.add(p.id);
        appendFileSync(file, `${JSON.stringify(r)}\n`);
        if (!r.ok) console.log(`${r.id} (${p.hands.map((h) => `${h.bot} ${h.lvl}`).join(' against ')}): ${r.bad!.join(' | ').slice(0, 500)}`);
      }
    }
    process.exit(0);
  }
  if (!process.argv.includes('--report')) await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((ok) => { fork(import.meta.filename, process.argv.slice(2), { env: { ...process.env, HS_SHARD: `${i}/${workers}` } }).on('exit', ok); })));
  const all = read(file), no = missing(all, only, plain), sum = all.reduce((n, r) => n + r.ms, 0);
  console.log('scenario'.padEnd(22) + 'mode   plain   won  draw  lost  rounds  how it ended (+ won, - lost, = drawn), of the plain battles');
  for (const l of table(all)) if (l.plain && hit(l.scenario, only)) console.log(`${l.scenario.slice(4).padEnd(22)}${l.mode.padEnd(6)}${String(l.plain).padStart(6)}${pct(l.win, l.plain).padStart(6)}${pct(l.draw, l.plain).padStart(6)}${pct(l.loss, l.plain).padStart(6)}${`${l.rounds}/${l.of}`.padStart(8)}  ${l.ends.slice(0, 3).map(([w, n]) => `${n}x ${w.slice(0, 64)}`).join(' ')}${l.note ? `  << ${l.note}` : ''}`);
  if (!only.length) {
    const of = (id: string): { tried: boolean; done: boolean }[] => all.flatMap((r) => (r.ok && r.secs?.[id] ? [r.secs[id]] : [])), secs = cells().filter((c) => c.about === 'sec').map((c) => c.id), never = secs.filter((id) => !of(id).some((x) => x.done)), kept = secs.filter((id) => of(id).length && of(id).every((x) => x.done));
    console.log(`Secondary Objectives: ${secs.filter((id) => of(id).length).length} of 120 set out, ${secs.filter((id) => of(id).some((x) => x.tried || x.done)).length} tried or completed, ${120 - never.length} completed, ${secs.filter((id) => of(id).some((x) => !x.done)).length} failed.${never.length ? ` Never completed: ${never.map((x) => x.slice(4)).join(', ')}.` : ''}${kept.length ? ` Never failed: ${kept.map((x) => x.slice(4)).join(', ')}.` : ''}`);
    console.log(`Weather results: ${new Set(good(all).map((r) => r.wea)).size} of 36 in play. Grades: ${GRADES.map((g) => `${g} in ${CORE.filter((s) => all.some((r) => r.ok && r.scenario === s && r.mode === 'pve' && r.grade === g)).length}`).join(', ')} of 36 scenarios.`);
  }
  const st = all.filter((r) => r.ok && r.mode === 'pve' && r.how === 'strong');
  if (st.length) console.log(`Strong parties won ${st.filter((r) => r.winner === 0).length} of ${st.length} adventures without a rival. They play only where a plain party has not won.`);
  console.log(`${all.length} battles, ${all.filter((r) => !r.ok).length} broken, ${(sum / 60000).toFixed(1)} minutes of the processor, ${Math.round(median(all.map((r) => r.ms)))} ms in the middle, the longest ${Math.max(0, ...all.map((r) => r.ms))} ms.`);
  console.log(no.length ? `${no.length} missing:\n${no.slice(0, Number(arg('list', '60'))).join('\n')}` : 'Nothing is missing.');
  process.exit(no.length ? 1 : 0);
}
