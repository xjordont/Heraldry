// Whole campaigns without a player, from the first Hero to the last page: `node tools/campaign.ts --quick --mode solo --from 1 --to 40`.
//   --mode solo|rival|both   --size N   --workers N   --minutes N   --name X (a file of its own)   --report (count only)   --quick (every battle by the stand-in)   --tune quest.flee=0.5,solo.party=3   --finale (with --quick: only the Triumph Finale is fought)
// Without --quick the scripted players fight the battles of the scenarios that are written, and the stand-in decides the others. The report counts them.
// Each finished campaign is one line of .cache/campaign/<name>.jsonl, and one that ran out of time waits beside it. The same command again goes on where it stopped.
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { picker, type Pick } from '../src/ai/random.ts';
import { audit } from '../src/campaign/bench.ts';
import { keeps, read as readBattle } from '../src/campaign/battle.ts';
import { inject, ROSTER_MAX, WOUNDS_MAX } from '../src/campaign/core.ts';
import { advance, battleOf, check, decide, migrate, newCampaign, openCampaign, report as takeBack, type Answer, type Campaign, type CampEv, type Party, type Result } from '../src/campaign/index.ts';
import { MISSED, SOLO } from '../src/campaign/rival.ts';
import { blank } from '../src/campaign/outcomes.ts';
import { TERMS } from '../src/campaign/town.ts';
import type { Db } from '../src/data/load.ts';
import * as E from '../src/engine/index.ts';
import { emptyState, parties } from '../src/engine/setup.ts';
import type { Decision, Ev, Json, Side, State } from '../src/engine/types.ts';
import { TUNE } from '../src/rival/look.ts';
import { QUEST } from '../src/rival/quest.ts';
import { scripted } from '../src/rival/scripted.ts';
import { concede } from '../src/scenarios/index.ts';
import { SCN } from '../src/scenarios/registry.ts';
import { wares } from '../src/scenarios/treasure.ts';
import { deployNo, hirelingLimit, HIRELINGS_MAX, MAX_LEVEL } from '../src/setup/advance.ts';
import { STYLES, type Style } from '../src/setup/party.ts';
import { Watch, type Brief } from './autopsy.ts';
import { fingerprint, invariants } from './invariants.ts';
import { loadAll } from './load.ts';

type Mode = 'solo' | 'rival';
export interface Tale { seed: number; mode: Mode; quick: boolean; size: number; styles: Style[] }
export interface Run {
  seed: number; mode: Mode; size: number; styles: Style[]; ok: boolean; steps: number; ms: number;
  /** Adventures begun, and battles that were really played or decided by the stand-in because their scenario is not written. */
  adventures: number; played: number; standIns: Record<string, number>; quick: number;
  end?: string; ending?: string; winners?: number[];
  deaths: number; raised: number; graves: number[]; comps: string[][]; levels: number[][]; coins: { in: number; out: number }[]; acts: Record<string, number>;
  bad?: string[]; missed?: string[]; print?: string;
  /** What happened in each battle that was really played: for party 0, without the Monsters. */
  fights?: Fought[];
}
export interface Fought extends Omit<Brief, 'groups'> { n: number; lvls: number[]; before: number[] }
/** What a campaign in the middle of its way needs to go on. */
interface Saved { c: Campaign; log: Step[]; run: Run }
type Step = { a: Answer } | { r: Result };

export const taleOf = (seed: number, mode: Mode, quick: boolean, size = 0): Tale => ({ seed, mode, quick, size: size || (mode === 'rival' ? 4 : [3, 3, 4, 2, 3, 1][(seed - 1) % 6]), styles: Array.from({ length: mode === 'rival' ? 2 : 1 }, (_, i) => STYLES[(seed - 1 + i * (1 + (Math.floor((seed - 1) / 6) % 5))) % 6]) });
export function begin(t: Tale): Campaign {
  const c = newCampaign({ seed: t.seed * 7919, mode: t.mode, size: t.size, names: ['The Company', 'The Rivals'] }).state;
  c.parties.forEach((p, i) => { p.style = t.styles[i]; });
  return c;
}

/* ------------------------------------------------------------------ the stand-in */

const SCARS = [3, 5, 7, 9, 11, 13, 15, 17, 19];
/** A battle that is over at once, with everything that a real one may bring home. It knows no rules, and it is no measure of strength. */
export function standIn(c: Campaign, pick: Pick): State {
  const b = battleOf(c), s = emptyState(b.opts, blank()), rival = c.mode === 'rival', of = (n: number): boolean => pick(100) < n;
  parties(s, b.setup);
  s.round = 4 + pick(5);
  const might = c.parties.map((p) => p.heroes.filter((m) => p.active.includes(m.hero.id)).reduce((n, m) => n + 3 + m.hero.lvl, 0)), side = rival ? (pick(might[0] + might[1]) < might[0] ? 0 : 1) : 0, x = pick(100);
  const grade = c.adv!.finale ? (x < 65 ? 'major' : 'catastrophe') : rival ? 'win' : x < 50 ? 'major' : x < 75 ? 'costly' : x < 90 ? 'withdrawal' : 'catastrophe', winner = rival || grade === 'major' || grade === 'costly' ? (side as Side) : -1;
  const goods = wares(1).filter((w) => w.price !== null && (w.how === 'market' || w.item.e.startsWith('itm.')) && w.tier < 4);
  const accounts = c.parties.map((p) => {
    const apl = c.adv!.apl[p.side], coin = 2 + 4 * apl, lines: { why: string; n: number; kind: string; kept: boolean; items?: { e: string; q: number }[] }[] = [], add = (why: string, n: number, kind: string, items?: { e: string; q: number }[]): void => { lines.push({ why, n, kind, kept: keeps(c, { grade, winner }, p.side, kind), ...(items ? { items } : {}) }); };
    if (winner === p.side) add('The primary objective', 3 * coin, 'primary');
    if (of(45)) add('The Secondary Objective', coin, 'secondary');
    add('Monsters defeated', pick(3 * coin), 'cv');
    for (let i = pick(3); i > 0; i--) { const w = goods[pick(goods.length)]; add('A treasure chest', pick(coin), 'loot', of(60) ? [{ ...w.item, q: 1 }] : undefined); }
    const kept = lines.reduce((n, l) => n + (l.kept ? l.n : 0), 0), cut = grade === 'costly' ? kept - Math.floor((kept * 3) / 4) : 0;
    return { coins: kept - cut, cut, items: [], lines };
  });
  for (const u of s.units) {
    u.at = of(75) ? 'escaped' : 'in'; u.sq = 100 + u.id * 3;
    if (u.kind !== 'hero') { if (of(12)) { u.at = 'dead'; u.hp = 0; } continue; }
    u.hp = 1 + pick(u.hp); u.luck = pick(u.luck + 1);
    for (const it of u.items) if (/^(pot|psn|scr)\./.test(it.e) && of(50)) it.q--;
    if (of(winner === u.side ? 12 : 24)) { u.wounds++; u.hp = 0; u.at = 'in'; if (of(35)) u.injuries = [...new Set([...u.injuries, SCARS[pick(SCARS.length)]])]; }
    if (u.wounds >= 3 || of(1)) u.at = 'dead';
  }
  for (const p of c.parties) {
    if (of(40)) s.parties[p.side]!.x['contract.survey'] = 1;
    if (of(40)) s.objs.push({ id: s.objs.length, kind: 'loot', key: `l${p.side}`, name: 'Chest', sq: -1, held: -1, gone: true, owner: p.side, x: { out: 1 } } as never);
    // What scenarios leave behind: things for sale, and luck for the next adventure.
    const l = (s.scen.lasting ??= []) as unknown as Record<string, unknown>[], coin = 2 + 4 * c.adv!.apl[p.side];
    if (of(8)) l.push({ side: p.side, ent: 'rule.10-5-11', name: 'Map Piece', kind: 'loot', goods: { n: 5 * coin, pair: 10 * coin } });
    if (of(8)) l.push({ side: p.side, ent: 'rule.10-5-11', name: 'Charm', kind: 'loot', goods: { n: 2, luck: 1 } });
    if (of(8)) l.push({ side: p.side, who: 'choose', ent: 'rule.10-5-11', name: 'Blessing', kind: 'primary', next: { k: 'luck', n: 1 } });
  }
  s.over = { winner, grade, why: 'The stand-in has decided it.', coins: [accounts[0].coins, accounts[1]?.coins ?? 0], detail: { accounts, secondaries: [], round: s.round } as unknown as Json };
  return s;
}
/** With --quick, whether the Triumph Finale is fought all the same (`--finale`). */
const LATE = process.argv.includes('--finale');
/** Rounds of a Finale after which the scripted party gives up. */
const PATIENCE = 100;
/** The battle as the scripted players fight it. Throws when something is wrong with it. */
export function fight(c: Campaign, seed: number, see?: (e: Ev, s: State) => void): State {
  const b = battleOf(c), pick = picker(seed), log: Decision[] = [], start = (): State => E.newGame(b.opts, b.setup).state, first = E.newGame(b.opts, b.setup);
  let s = first.state;
  if (see) for (const e of first.events) see(e, s);
  // The Finale has no round limit, and a party may concede at the end of a round (15875, 15877). A player would long have seen that nothing moves any more.
  let gave = false;
  while (!s.over) {
    if (c.adv!.finale && s.round > PATIENCE) { s = concede(s, 0).state; gave = true; continue; }
    if (!s.ask) throw new Error(`Nothing is asked, and the battle is not over: ${s.stack.map((f) => f.op).join(' ')}`);
    if (log.length >= 8000) throw new Error(`The battle is not over after ${log.length} answers, in Round ${s.round}`);
    const d = scripted(s, s.ask, pick);
    let x: ReturnType<typeof E.step>;
    try { x = E.step(s, d); } catch (e) { throw new Error(`${(e as Error).message} Answer ${log.length}, in Round ${s.round}, to "${s.ask.point}": ${JSON.stringify(d).slice(0, 220)}`); }
    s = x.state;
    if (see) for (const e of x.events) see(e, s);
    log.push(d);
    if (log.length % 10 === 0) { const no = invariants(s); if (no.length) throw new Error(`In the battle, after answer ${log.length}: ${no.slice(0, 3).join('; ')}`); }
  }
  let y = start();
  for (const d of log) y = E.step(y, JSON.parse(JSON.stringify(d))).state;
  if (gave) y = concede(y, 0).state;
  if (fingerprint(y) !== fingerprint(s)) throw new Error('The replay of the battle ended differently');
  return s;
}

/* --------------------------------------------------------------- what must be true */

/** What is wrong with a campaign at a question, or after the end. `was`: the state before the last answer. */
export function faults(db: Db, c: Campaign, was?: Campaign): string[] {
  const out = audit(c), q = c.ask;
  if (!q === !c.over) out.push(c.over ? 'A question is open after the end' : 'Nothing is asked, and the campaign is not over');
  if (q?.k === 'pick' && !q.back && q.options.filter((o) => !o.no).length < (q.min ?? 1)) out.push(`"${q.title}" has no legal answer`);
  if (c.stack.length > 12) out.push(`${c.stack.length} frames`);
  for (const p of c.parties) {
    const ids = p.heroes.map((m) => m.hero.id), gone = [...p.dead, ...p.graves].map((d) => d.m.hero.id).concat(p.retired.map((r) => r.hero.id)), say = (t: string): void => { out.push(`${p.name}: ${t}`); };
    if (new Set(ids).size !== ids.length || gone.some((x) => ids.includes(x))) say('somebody is on the Roster twice, or is dead or retired and still there');
    if (c.phase === 'skirmish' && q?.k === 'battle') {
      if (!p.active.length || p.active.length > 4 || p.active.some((x) => !ids.includes(x))) say(`the Active Party is ${p.active.join()}, and the Roster is ${ids.join()}`);
      if (c.mode === 'rival' && p.active.length !== c.parties[0].active.length) say('the parties are not of one size');
      const crew = p.heroes.filter((m) => p.active.includes(m.hero.id)).map((m) => m.hero), l = p.hirelings.filter((x) => p.command[x.id]), no = deployNo(db, crew, l, p.command);
      if (no || l.length > hirelingLimit(db, crew.length).max || Object.values(p.command).some((x) => !p.active.includes(x))) say(`Hirelings: ${no}`);
    }
    // Between a Wound and the death of it there is no question.
    for (const m of p.heroes) { const h = m.hero; if (h.wounds < 0 || h.wounds >= WOUNDS_MAX) say(`${h.name} lives with ${h.wounds} Wounds`); if (h.lvl < 1 || h.lvl > MAX_LEVEL) say(`${h.name} is of Level ${h.lvl}`); if (m.now && Object.values(m.now).some((x) => x < 0)) say(`${h.name} has ${JSON.stringify(m.now)}`); }
    if (p.heroes.length > ROSTER_MAX || p.hirelings.length > HIRELINGS_MAX) say('the roster is too full');
    if (new Set(p.comps).size !== p.comps.length) say('a Component stands twice');
    if (p.town && (p.town.tap < 0 || p.town.reserve < 0 || (p.town.used['town.recruit-hero'] ?? 0) > 1 || (p.town.used.build ?? 0) > 1)) say(`the Town Phase is ${JSON.stringify(p.town)}`);
    for (const it of [...p.storage, ...p.heroes.flatMap((m) => m.hero.items)]) if (!Number.isInteger(it.q) || it.q < 1) say(`${it.q} of ${it.e}`);
    // 15494: once in a campaign.
    for (const d of c.log.filter((e) => e.k === 'raise' && e.side === p.side).map((e) => e.hero)) if (c.log.filter((e) => e.k === 'raise' && e.hero === d).length > 1) say(`${d} was resurrected twice`);
    if (p.x.contract && 'term' in (p.x.contract as object) && !TERMS.some((t) => t.id === (p.x.contract as { term: string }).term)) say('a contract without a term');
  }
  if (c.parties.some((p) => c.log.filter((e) => e.k === 'comp' && e.side === p.side).length !== p.comps.length)) out.push('The ledger and the Stronghold do not agree');
  // The dead do nothing: a line that names a Hero names a living one, or tells what became of them.
  if (was) for (const e of c.log.slice(was.log.length)) if (e.hero && ['level', 'wound', 'injury'].includes(e.k) && was.parties[e.side].graves.some((d) => d.m.hero.id === e.hero)) out.push(`${e.name} is dead, and yet: ${e.why}`);
  return out;
}

/* ---------------------------------------------------------------- one campaign */

const hash = (c: Campaign): string => { const t = JSON.stringify(c); let a = 0x811c9dc5, b = 0x9747b28c; for (let i = 0; i < t.length; i++) { const x = t.charCodeAt(i); a = Math.imul(a ^ x, 0x01000193); b = Math.imul(b ^ x, 0x5bd1e995) ^ (b >>> 13); } return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'); };
/** The way to a key without a value: a save would lose it. */
function hole(x: unknown, at = ''): string | null { if (x === undefined) return at; if (x && typeof x === 'object') for (const k in x) { const h = hole((x as Record<string, unknown>)[k], `${at}.${k}`); if (h) return h; } return null; }
const LONGEST = 200;
/** Plays on from `from`, or from the beginning. Null when the time is up: `keep` has what is needed to go on. */
export function live(db: Db, t: Tale, o: { from?: Saved; keep?: (x: Saved) => void; until?: number; see?: (c: Campaign, a: Answer, why: string) => void; every?: number } = {}): Run | null {
  const t0 = performance.now(), log = o.from?.log ?? [], run: Run = o.from?.run ?? { seed: t.seed, mode: t.mode, size: t.size, styles: t.styles, ok: false, steps: 0, ms: 0, adventures: 0, played: 0, standIns: {}, quick: 0, deaths: 0, raised: 0, graves: [], comps: [], levels: [], coins: [], acts: {} }, ms = run.ms;
  let c = o.from?.c ?? begin(t), lately = 0;
  MISSED.length = 0;
  const close = (bad?: string[]): Run => {
    run.steps = log.length; run.adventures = c.n; run.ms = Math.round(ms + performance.now() - t0);
    run.deaths = c.log.filter((e) => e.k === 'death').length; run.raised = c.log.filter((e) => e.k === 'raise').length;
    run.graves = c.parties.map((p) => p.graves.length); run.comps = c.parties.map((p) => [...p.comps]); run.levels = c.parties.map((p) => p.heroes.map((m) => m.hero.lvl));
    run.coins = c.parties.map((p) => ({ in: c.log.reduce((n, e) => n + (e.k === 'coins' && e.side === p.side && e.n! > 0 ? e.n! : 0), 0), out: c.log.reduce((n, e) => n - (e.k === 'coins' && e.side === p.side && e.n! < 0 ? e.n! : 0), 0) }));
    if (MISSED.length) run.missed = [...new Set([...(run.missed ?? []), ...MISSED])].slice(0, 5);
    if (bad) run.bad = bad.slice(0, 6).map((x) => x.slice(0, 400)); else run.ok = true;
    return run;
  };
  const took = (x: { state: Campaign; events: CampEv[] }): void => { c = x.state; };
  try {
    while (!c.over) {
      const was = c, before = log.length % 25 ? '' : JSON.stringify(was);
      if (c.n > LONGEST) return close([`Not over after ${LONGEST} adventures`]);
      if (c.ask!.k === 'battle') {
        if (o.until !== undefined && performance.now() > o.until) { run.ms = Math.round(ms + performance.now() - t0); o.keep?.({ c, log, run }); return null; }
        const id = c.adv!.scenario, written = SCN.scenarios.has(id), ground = c.adv!.finale?.ground as string | undefined, real = (!t.quick || (LATE && !!c.adv!.finale)) && written && (!ground || SCN.scenarios.has(ground)), seed = Math.imul(t.seed + 1, 0x9e3779b1) ^ Math.imul(c.n, 0x51ed270b);
        const eye = new Watch(), s = real ? fight(c, seed, (e, x) => { eye.see(e, x); }) : standIn(c, picker(seed));
        if (real) {
          const { groups: _, ...b } = eye.brief(s), us = c.parties[0].active.map((x) => c.parties[0].heroes.find((m) => m.hero.id === x)!.hero);
          run.played++; (run.fights ??= []).push({ ...b, n: c.n, lvls: us.map((h) => h.lvl), before: us.map((h) => h.wounds) });
        } else if (t.quick) run.quick++; else run.standIns[id] = (run.standIns[id] ?? 0) + 1;
        log.push({ r: readBattle(c, s) });
        took(takeBack(c, s));
        lately = 0;
      } else {
        const x = decide(c, { seed: t.seed * 31 + 7 }), no = check(c, x.answer);
        if (no) return close([`The bot answers "${c.ask!.title}" with ${JSON.stringify(x.answer)}: ${no}`]);
        if (!/^[A-Z0-9].*[.?!]$/.test(x.why) || /[\u2013\u2014\u2018\u2019\u201c\u201d\u2026]|undefined|null/.test(x.why)) return close([`This is no sentence: ${x.why}`]);
        if (c.ask!.at === 'town.act' && typeof x.answer === 'string') run.acts[x.answer] = (run.acts[x.answer] ?? 0) + 1;
        if (typeof x.answer === 'object' && 'order' in x.answer && x.answer.order !== 'gear') { const w = `order:${x.answer.order}`; run.acts[w] = (run.acts[w] ?? 0) + 1; }
        o.see?.(c, x.answer, x.why);
        log.push({ a: x.answer });
        took(advance(c, x.answer));
        if (++lately > 1500) return close([`No battle after ${lately} answers. The last: ${JSON.stringify(log.slice(-6))}`]);
      }
      if (before && JSON.stringify(was) !== before) return close(['The state that was given has been changed']);
      const no = log.length % (o.every ?? 1) ? [] : faults(db, c, was), gap = hole(c);
      if (gap) no.push(`The state is not plain JSON: ${gap}`);
      if (no.length) return close([`After answer ${log.length} (adventure ${c.n}, ${was.ask!.at}): ${JSON.stringify(log[log.length - 1]).slice(0, 160)}`, ...no]);
      // As if it had been saved and opened again.
      if (log.length % 20 === 0) c = migrate(JSON.parse(JSON.stringify(c)));
    }
    run.end = c.over!.why; run.winners = c.over!.winners;
    run.ending = c.mode === 'rival' ? (c.over!.winners.length > 1 ? 'shared Triumph' : c.over!.ent === 'rule.11-1-5.triumph' ? 'Triumph' : 'no Heroes left') : c.over!.ent === 'rule.11-1-5.triumph' ? 'Triumph' : c.over!.ent === 'rule.11-5-4.defeat' ? 'Finale lost' : c.parties[0].graves.length < 4 ? 'no Heroes left' : 'four deaths';
    // The same answers and the same battles again.
    let y = begin(t);
    for (const x of log) y = 'a' in x ? advance(y, JSON.parse(JSON.stringify(x.a))).state : inject(y, (k) => { k.c.adv!.result = JSON.parse(JSON.stringify(x.r)); }).state;
    run.print = hash(c);
    if (hash(JSON.parse(JSON.stringify(y))) !== hash(JSON.parse(JSON.stringify(c)))) return close(['The replay ended differently']);
    return close();
  } catch (e) { return close([`Adventure ${c.n}, ${c.adv?.scenario ?? ''}, "${c.ask?.title ?? c.phase}": ${String((e as Error).message)}`, ...String((e as Error).stack).split('\n').slice(1, 6).map((x) => x.trim().replace(/file:\/\/.*\/game\//, ''))]); }
}

/* ---------------------------------------------------------------------- report */

const mid = (l: number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0;
export function summary(l: Run[]): Record<string, unknown> {
  const tally = (x: (string | undefined)[]): Record<string, number> => { const o: Record<string, number> = {}; for (const k of x) if (k) o[k] = (o[k] ?? 0) + 1; return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1])); };
  const ok = l.filter((r) => r.ok), n = ok.map((r) => r.adventures), sum = (f: (r: Run) => number): number => l.reduce((a, r) => a + f(r), 0), wins = ok.flatMap((r) => (r.mode === 'rival' ? r.winners!.map((w) => r.styles[w]) : r.winners!.length ? [r.styles[0]] : []));
  return {
    campaigns: l.length, bad: l.length - ok.length, adventures: { least: Math.min(...n), median: mid(n), most: Math.max(...n) }, endings: tally(ok.map((r) => r.ending)), won: tally(wins),
    battles: { played: sum((r) => r.played), quick: sum((r) => r.quick), standIns: sum((r) => Object.values(r.standIns).reduce((a, b) => a + b, 0)) }, notWritten: Object.keys(Object.assign({}, ...l.map((r) => r.standIns))).sort(),
    deaths: sum((r) => r.deaths), raised: sum((r) => r.raised), forGood: sum((r) => r.graves.reduce((a, b) => a + b, 0)), components: tally(l.flatMap((r) => r.comps.flat())), levels: mid(l.flatMap((r) => r.levels.flat())),
    town: (() => { const o: Record<string, number> = {}; for (const r of l) for (const k in r.acts) if (!k.startsWith('comp.')) o[k] = (o[k] ?? 0) + r.acts[k]; return o; })(),
    ...(l.some((r) => r.fights?.length) ? { byAdventure: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
      const f = l.flatMap((r) => r.fights ?? []).filter((b) => b.n === n), g = tally(f.map((b) => b.grade)), heroes = f.reduce((a, b) => a + b.lvls.length, 0) || 1;
      return [n, `${f.length} battles, ${JSON.stringify(g)}, dead ${Math.round((100 * f.reduce((a, b) => a + b.dead, 0)) / heroes)}% of Heroes, ${Math.round(f.reduce((a, b) => a + b.coins, 0) / (f.length || 1))} Coins, Wounds before ${Math.round((10 * f.reduce((a, b) => a + b.before.reduce((x, y) => x + y, 0), 0)) / heroes) / 10}`];
    })) } : {}),
    missed: [...new Set(l.flatMap((r) => r.missed ?? []))].slice(0, 5), medianMs: mid(l.map((r) => r.ms)), firstBad: l.filter((r) => !r.ok).slice(0, 5).map((r) => ({ seed: r.seed, mode: r.mode, bad: r.bad })),
  };
}

if (process.argv[1] === import.meta.filename) {
  const arg = (k: string, d = ''): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : (process.argv[i + 1] ?? ''); }, flag = (k: string): boolean => process.argv.includes(`--${k}`);
  // Other numbers for the scripted player and for Town, to compare them: --tune quest.flee=0.4,look.life=5,solo.party=3
  // One strong Hero goes, and two from Level 8 on. `--tune solo.few=0` plays the way that the game advises a player, with everybody.
  SOLO.few = 1;
  for (const x of arg('tune').split(',').filter(Boolean)) { const [, m, k, v] = /^(\w+)\.(\w+)=(.+)$/.exec(x)!; (m === 'quest' ? QUEST : m === 'solo' ? SOLO : TUNE)[k] = Number(v); }
  const quick = flag('quick'), dir = join(import.meta.dirname, '../.cache/campaign'), name = arg('name', quick ? 'quick' : 'full'), file = join(dir, `${name}.jsonl`), from = Number(arg('from', '1')), to = Number(arg('to', '10')), modes = (arg('mode', 'both') === 'both' ? ['solo', 'rival'] : [arg('mode')]) as Mode[], size = Number(arg('size', '0')), workers = Number(arg('workers', '2'));
  if (modes.some((m) => m !== 'solo' && m !== 'rival')) throw new Error('--mode is solo, rival, or both');
  mkdirSync(dir, { recursive: true });
  const done = (): Run[] => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x) as Run) : []), wait = (seed: number, mode: Mode): string => join(dir, `${name}-${mode}-${seed}.json`);
  if (process.env.HS_SHARD) {
    const [k, of] = process.env.HS_SHARD.split('/').map(Number), { db, problems } = await loadAll(), until = performance.now() + Number(arg('minutes', '50')) * 60_000, no = [...problems, ...openCampaign(db)], had = new Set(done().map((r) => `${r.mode}${r.seed}`));
    if (k === 0 && no.length) console.log(`${no.length} content problems, first: ${no[0]}`);
    let n = 0, late = false;
    for (let seed = from; seed <= to; seed++) for (const mode of modes) {
      if (n++ % of !== k || had.has(`${mode}${seed}`)) continue;
      if (performance.now() > until) { late = true; continue; }
      const at = wait(seed, mode), r = live(db, taleOf(seed, mode, quick, size), { until, ...(existsSync(at) ? { from: JSON.parse(readFileSync(at, 'utf8')) as Saved } : {}), keep: (x) => { writeFileSync(`${at}.new`, JSON.stringify(x)); renameSync(`${at}.new`, at); } });
      if (!r) { late = true; continue; }
      appendFileSync(file, `${JSON.stringify(r)}\n`);
      rmSync(at, { force: true });
      if (!r.ok) console.log(`Campaign ${seed} (${mode}): ${r.bad!.join(' | ').slice(0, 900)}`);
    }
    process.exit(late ? 3 : 0);
  }
  const codes = flag('report') ? [0] : await Promise.all(Array.from({ length: workers }, (_, k) => new Promise<number>((ok) => fork(import.meta.filename, process.argv.slice(2), { env: { ...process.env, HS_SHARD: `${k}/${workers}` } }).on('exit', (x) => ok(x ?? 1)))));
  const l = done().filter((r) => r.seed >= from && r.seed <= to);
  for (const m of modes) { const x = l.filter((r) => r.mode === m); if (x.length) console.log(m, JSON.stringify(summary(x), null, 1)); }
  const open = readdirSync(dir).filter((f) => f.startsWith(`${name}-`) && f.endsWith('.json')).length;
  if (codes.includes(3)) console.log(`The time is up${open ? `, and ${open} campaigns wait in the middle` : ''}. Run the same command again to go on.`);
  process.exit(codes.includes(3) ? 3 : codes.some(Boolean) || l.some((r) => !r.ok) ? 1 : 0);
}
