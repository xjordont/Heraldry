// A battle from its first roll to its report: made from a plan, kept after every decision, opened again, and checked by playing it a
// second time from the seed and the decisions.
import { advice, bindAdvice } from '../engine/advice.ts';
import { engine, newGameSteps } from '../engine/index.ts';
import { atOnce, type Steps } from '../engine/steps.ts';
import type { Batch, Query } from '../ui/session.ts';
import type { BattleSetup } from '../engine/api.ts';
import type { Ask, State, StepResult } from '../engine/types.ts';
import type { Db } from '../data/load.ts';
import { remaining } from '../scenarios/ground.ts';
import { concede, groundOf, SCN, suggested } from '../scenarios/index.ts';
import { held } from '../scenarios/placing.ts';
import { HAND } from './variants.ts';
import { decode, encode, type Meta } from '../save/codec.ts';
import { learned, localSession, type LocalSession, type Move } from '../ui/local.ts';
import { briefing, leaving, printedOf, roundsOf } from './brief.ts';
import { deedsOf, type Deed } from './deeds.ts';
import { openingEngine } from './engine.ts';
import { plenty } from '../ui/log.ts';
import { exits, keeps, range, risky, zones } from './ground.ts';
import { askMoves, askPath } from '../engine/legal.ts';
import { follows, foresee } from './ahead.ts';
import { optionsOf, type Plan } from './plan.ts';
import { rivalFor, type Rival } from './rival.ts';

/** What a save of kind 'battle' holds. */
export interface Saved { v: 1; plan: Plan; state: State; moves: Move[]; deeds: Deed[]; /** Why the rivals did what they did. Older saves have none. */ whys?: Why[] }
/** One decision of the rivals: the round, and one sentence. */
export interface Why { r: number; say: string }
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
const table = (plan: Plan): BattleSetup => plan.camp?.setup ?? { parties: plan.parties.map((p, i) => ({ side: i as 0 | 1, name: p.name, heroes: p.heroes, leader: p.leader })) };
export const begin = (plan: Plan): StepResult => engine.newGame(optionsOf(plan), table(plan));
const beginning = (plan: Plan): Steps<StepResult> => newGameSteps(optionsOf(plan), table(plan));
/** What the parties lay in turn on this map when they lay the terrain by hand (11107): one line for each piece, in order. */
export function layable(plan: Plan): string[] { const s = begin({ ...plan, mode: 'pvpve', variants: plan.variants.filter((v) => v !== HAND) }).state, def = SCN.scenarios.get(plan.scenario); return def ? remaining(s, def).map((x) => x.what) : []; }
const turn = (s: State, m: Move): StepResult => ('give' in m ? concede(s, m.give) : engine.step(s, m));
/** Plays the decisions again from the seed. */
export function replay(plan: Plan, moves: readonly Move[]): State {
  let s = begin(plan).state;
  for (const m of moves) s = turn(s, m).state;
  return s;
}
/** 17665: a Torch gives light only in a free Hand. Where somebody has one, the choice that is made for the player goes to them. */
export const lit = (a: Ask, pick: string[]): string[] => { const dark = (id: string): boolean => /no free Hand/.test(a.options.find((o) => o.id === id)?.label ?? ''), other = pick.length === 1 && dark(pick[0]) ? a.options.find((o) => !o.no && !dark(o.id)) : undefined; return other ? [other.id] : pick; };
/** Advice about a Reaction or a Luck Point is a help and no more: where it fails, the question is asked without it, and the battle goes on. */
function bound(now: () => State): Partial<Query> {
  const b = bindAdvice(now), soft = <A, R>(f: (a: A) => R) => (a: A): R | null => { try { return f(a); } catch (e) { console.warn(e); return null; } };
  return { ...b, react: soft(b.react), luck: soft(b.luck), whole: soft((a: Ask) => advice.react(now(), a)) };
}
type Past = { s: State; n: number }[];
/** Everything the player has seen so far, step by step: what the log is written from when a battle is opened again. */
export const retold = (plan: Plan, moves: readonly Move[], past: Past = []): Batch[] => atOnce(retelling(plan, moves, past));
function* retelling(plan: Plan, moves: readonly Move[], past: Past): Steps<Batch[]> {
  const out: Batch[] = [];
  let r = yield* beginning(plan);
  const see = (): void => { out.push({ evs: engine.filterEvents(r.events, 0), view: r.state }); };
  see();
  for (const [n, m] of moves.entries()) {
    yield;
    const s = r.state, mine = !('give' in m) && s.ask?.side === 0;
    r = turn(s, m); see();
    // As in the session itself: a decision can be taken back until something is learned, or somebody else decides.
    const own = mine && !(m as { auto?: 1 }).auto;
    if (!mine || learned(out[out.length - 1].evs)) past.length = 0; else if (own) past.push({ s, n });
  }
  yield;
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
/** Decisions that the report gives a reason for. Placement, order, and small choices say nothing that the board does not. */
const TOLD: ReadonlySet<string> = new Set(['activate', 'act', 'react', 'luck']);
function open(o: BattleOptions, plan: Plan, first: StepResult, was: Pick<Saved, 'moves' | 'deeds' | 'whys'>, history?: Batch[], past?: Past): Battle {
  const rival = o.rival ?? rivalFor(plan), name = printedOf(o.db, plan.scenario)?.name ?? 'Battle';
  let deeds: Deed[] = [...was.deeds];
  // A decision of the rivals is never taken back, so this list only grows.
  const whys: Why[] = [...(was.whys ?? [])];
  const saved = (): Saved => ({ v: 1, plan, state: x.state, moves: [...x.moves], deeds, whys: [...whys] });
  let x: LocalSession;
  const kept = (s: State, moves: readonly Move[]): void => o.keep?.({ id: o.id, kind: 'battle', name, note: noteOf(s, plan), at: Date.now(), ...(s.over ? { done: true } : {}) }, { v: 1, plan, state: s, moves: [...moves], deeds, whys: [...whys] });
  x = localSession(engine, {
    id: o.id, title: name, first, moves: was.moves, past, extra: (now) => ({ ...bound(now), exits: (u) => exits(now(), u), keeps: (u) => keeps(now(), u), range: (u, b) => range(now(), u, b), zones: () => zones(now()), ground: (a, at) => groundOf(now(), a, at), taken: () => held(now()), askMoves: (a) => askMoves(now(), a), askPath: (a, to, via) => askPath(now(), a, to, via), foresee: (a) => foresee(now(), a), follows: (a) => follows(now(), a), risky: (u, p) => risky(now(), u, p), suggest: (a) => { const pick = suggested(a); return pick && { n: a.n, pick: lit(a, pick) }; }, ...o.extra }),
    others: async (view, ask) => {
      const d = await rival.decide(view, ask), say = rival.why;
      if (say && TOLD.has(ask.point) && !(ask.point !== 'activate' && ask.point !== 'act' && d.pick?.[0] === 'no') && whys.at(-1)?.say !== say) whys.push({ r: view.round, say });
      return d;
    },
    told: (evs, s) => { deeds = [...deeds.filter((d) => d.n <= s.turnNo), ...deedsOf(evs, s, s.turnNo)]; },
    brief: (view) => { const b = briefing(o.db, view, plan, deeds); return b.report && whys.length ? { ...b, report: { ...b.report, whys } } : b; },
    kept, waits: plan.rival ? `The ${plan.parties[1].name.replace(/^The /, '')} ${plenty(plan.parties[1].name) ? 'are' : 'is'} deciding.` : undefined,
    leave: (view) => { const l = leaving(view, plan); return { ...(l.withdraw ? { withdraw: l.withdraw } : {}), concede: { ...l.concede, go: () => { if (!x.state.over) x.force(concede(x.state, 0), { give: 0 }); } } }; },
  });
  // Not a spread: the state and the ways out are read when they are asked for.
  return Object.defineProperties(x, { plan: { value: plan }, history: { value: history }, saved: { value: saved }, close: { value: () => rival.close?.() } }) as Battle;
}
export const newBattle = (plan: Plan, o: BattleOptions): Battle => atOnce(newBattleSteps(plan, o));
export function* newBattleSteps(plan: Plan, o: BattleOptions): Steps<Battle> {
  yield* openingEngine(o.db);
  const first = yield* beginning(plan);
  yield;
  return open(o, plan, first, { moves: [], deeds: [] });
}
/** What a log must agree with to be the log of this battle: the ground, the round, and where and how everybody stands. */
const gist = (s: State): string => encode([s.map, s.round, s.units.map((u) => [u.sq, u.at, u.hp])]);
/** Opens a kept battle where it stood. */
export const reopen = (data: unknown, o: BattleOptions): Battle => atOnce(reopenSteps(data, o));
export function* reopenSteps(data: unknown, o: BattleOptions): Steps<Battle> {
  yield* openingEngine(o.db);
  const x = data as Saved;
  if (x?.v !== 1 || !x.plan || !x.state) throw new Error('This save holds no battle that this version can open.');
  if (!SCN.scenarios.has(x.plan.scenario)) throw new Error('The scenario of this battle is not in this build.');
  // A copy: the save's own objects stay as they were read.
  const state = decode<State>(encode(x.state));
  // Version 1.0.0 moved the marker of an ice wall when the wall turned solid.
  for (const o of state.objs) { const l = o.kind === 'ice-wall' && !o.gone ? (state.scen.sites as Record<string, number[]> | undefined)?.[`w${o.key.slice(-1)}`] : undefined; if (l?.length && o.sq !== l[0]) { o.sq = l[0]; o.cells = [...l]; } }
  let history: Batch[] = [], past: Past = [];
  // The log is told again from the seed. If the rules have changed since, the battle goes on, and its log starts here.
  try { history = yield* retelling(x.plan, x.moves, past); const v = history[history.length - 1].view; if (encode(v) !== encode(state)) past = []; if (gist(v) !== gist(state)) { console.warn('This battle was kept by another version, which played it otherwise, so its log starts here.'); history = []; } } catch (e) { console.warn('This battle was kept by another version, so its log starts here.', e); }
  yield;
  return open(o, x.plan, { state, events: [], next: state.ask }, x, history, past);
}
