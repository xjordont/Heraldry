// A battle from its first roll to its report: made from a plan, kept after every decision, opened again, and checked by playing it a
// second time from the seed and the decisions.
import { bindAdvice } from '../engine/advice.ts';
import { engine } from '../engine/index.ts';
import type { Batch, Query } from '../ui/session.ts';
import type { State, StepResult } from '../engine/types.ts';
import type { Db } from '../data/load.ts';
import { concede, SCN, suggested } from '../scenarios/index.ts';
import { decode, encode, type Meta } from '../save/codec.ts';
import { localSession, type LocalSession, type Move } from '../ui/local.ts';
import { briefing, leaving, printedOf, roundsOf } from './brief.ts';
import { deedsOf, type Deed } from './deeds.ts';
import { openEngine } from './engine.ts';
import { exits, range, risky, zones } from './ground.ts';
import { optionsOf, type Plan } from './plan.ts';
import { rivalFor, type Rival } from './rival.ts';

/** What a save of kind 'battle' holds. */
export interface Saved { v: 1; plan: Plan; state: State; moves: Move[]; deeds: Deed[] }
export interface Battle extends LocalSession { readonly plan: Plan; saved(): Saved; close(): void }
export interface BattleOptions {
  db: Db;
  id: string;
  /** Called after every decision. */
  keep?(meta: Meta, data: Saved): void;
  /** Sits in for the rival: another player, or a test. */
  rival?: Rival;
  extra?: Partial<Query>;
}

/** The start of a battle, before anybody has answered. */
export const begin = (plan: Plan): StepResult => engine.newGame(optionsOf(plan), { parties: plan.parties.map((p, i) => ({ side: i as 0 | 1, name: p.name, heroes: p.heroes, leader: p.leader })) });
const turn = (s: State, m: Move): StepResult => ('give' in m ? concede(s, m.give) : engine.step(s, m));
/** Plays the decisions again from the seed. */
export function replay(plan: Plan, moves: readonly Move[]): State {
  let s = begin(plan).state;
  for (const m of moves) s = turn(s, m).state;
  return s;
}
/** Everything the player has seen so far, step by step: what the log is written from when a battle is opened again. */
export function retold(plan: Plan, moves: readonly Move[]): Batch[] {
  const out: Batch[] = [];
  let r = begin(plan);
  const see = (): void => { out.push({ evs: engine.filterEvents(r.events, 0), view: r.state }); };
  see();
  for (const m of moves) { r = turn(r.state, m); see(); }
  return out;
}
/** Does the seed, with the same decisions, lead to the same battle? Null when it does, otherwise what differs. */
export function replayNo(x: Pick<Saved, 'plan' | 'moves' | 'state'>): string | null {
  let s: State;
  try { s = replay(x.plan, x.moves); } catch (e) { return `The decisions cannot be played again: ${e instanceof Error ? e.message : String(e)}`; }
  const a = JSON.parse(encode(s)) as Record<string, unknown>, b = JSON.parse(encode(x.state)) as Record<string, unknown>, odd = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  return odd.length ? `The battle that was kept differs in: ${odd.join(', ')}.` : null;
}

/** One line for the title screen and the list of saves. */
export function noteOf(s: State, plan: Plan): string {
  const rounds = roundsOf(plan.scenario), who = plan.mode === 'pve' ? 'against the wilds' : `against ${s.parties[1]?.name ?? 'rivals'}`;
  return s.over ? `Finished in Round ${s.round}, ${who}` : s.phase === 'setup' ? `Setup, ${who}` : `Round ${s.round}${rounds ? ` of ${rounds}` : ''}, ${who}`;
}
function open(o: BattleOptions, plan: Plan, first: StepResult, was: Pick<Saved, 'moves' | 'deeds'>, history?: Batch[]): Battle {
  const rival = o.rival ?? rivalFor(plan), name = printedOf(o.db, plan.scenario)?.name ?? 'Battle';
  let deeds: Deed[] = [...was.deeds];
  const saved = (): Saved => ({ v: 1, plan, state: x.state, moves: [...x.moves], deeds });
  let x: LocalSession;
  const kept = (s: State, moves: readonly Move[]): void => o.keep?.({ id: o.id, kind: 'battle', name, note: noteOf(s, plan), at: Date.now(), ...(s.over ? { done: true } : {}) }, { v: 1, plan, state: s, moves: [...moves], deeds });
  x = localSession(engine, {
    id: o.id, title: name, first, moves: was.moves, extra: (now) => ({ ...bindAdvice(now), exits: (u) => exits(now(), u), range: (u, b) => range(now(), u, b), zones: () => zones(now()), risky: (u, p) => risky(now(), u, p), suggest: (a) => { const pick = suggested(a); return pick && { n: a.n, pick }; }, ...o.extra }),
    others: (view, ask) => rival.decide(view, ask),
    told: (evs, s) => { deeds = [...deeds.filter((d) => d.n <= s.turnNo), ...deedsOf(evs, s, s.turnNo)]; },
    brief: (view) => briefing(o.db, view, plan, deeds),
    kept, waits: plan.rival ? `The ${plan.parties[1].name} are deciding.` : undefined,
    leave: (view) => { const l = leaving(view, plan); return { ...(l.withdraw ? { withdraw: l.withdraw } : {}), concede: { ...l.concede, go: () => { if (!x.state.over) x.force(concede(x.state, 0), { give: 0 }); } } }; },
  });
  // Not a spread: the state and the ways out are read when they are asked for.
  return Object.defineProperties(x, { plan: { value: plan }, history: { value: history }, saved: { value: saved }, close: { value: () => rival.close?.() } }) as Battle;
}
export function newBattle(plan: Plan, o: BattleOptions): Battle {
  openEngine(o.db);
  return open(o, plan, begin(plan), { moves: [], deeds: [] });
}
/** Opens a kept battle where it stood. */
export function reopen(data: unknown, o: BattleOptions): Battle {
  openEngine(o.db);
  const x = data as Saved;
  if (x?.v !== 1 || !x.plan || !x.state) throw new Error('This save holds no battle that this version can open.');
  if (!SCN.scenarios.has(x.plan.scenario)) throw new Error('The scenario of this battle is not in this build.');
  // A copy: the save's own objects stay as they were read.
  const state = decode<State>(encode(x.state));
  let history: Batch[] = [];
  // The log is told again from the seed. If the rules have changed since, the battle goes on, and its log starts here.
  try { history = retold(x.plan, x.moves); } catch (e) { console.warn('This battle was kept by another version, so its log starts here.', e); }
  return open(o, x.plan, { state, events: [], next: state.ask }, x, history);
}
