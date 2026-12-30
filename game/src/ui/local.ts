// A Session over any engine that offers EngineApi. The player is side 0. Everyone else's answers come from `others`, which may
// take its time: the rival's worker, or a script. Undo goes back only while nothing new has been learned.
// Nobody is shown the engine's own state: the player's questions run on the player's view, and `others` gets the view of its side.
import { batch, signal, type Signal } from '@preact/signals';
import type { EngineApi } from '../engine/api.ts';
import type { Ask, Decision, Ev, EvType, State, StepResult } from '../engine/types.ts';
import { bindQuery, type Batch, type Briefing, type Query, type Session } from './session.ts';

/** After one of these the board is history: a die has been rolled, or something hidden has come out, which an event of any other kind says with `found`. */
const LEARNED: ReadonlySet<EvType> = new Set<EvType>(['roll', 'rd', 'check', 'damage.roll', 'av', 'initiative', 'secret', 'question', 'wake', 'summon', 'injury', 'reinforce', 'weather', 'clock', 'round.start', 'game.over', 'interact', 'react', 'parry']);
/** Picking up what lies open tells nobody anything new. */
const plainly = (evs: Ev[]): boolean => evs.some((e) => e.t === 'pickup') && !evs.some((e) => e.t === 'coins' || e.t === 'item' || e.t === 'note');
export const learned = (evs: Ev[]): boolean => evs.some((e) => e.found === 1 || LEARNED.has(e.t) && !(e.t === 'interact' && plainly(evs)) && !(e.t === 'av' && !e.rolls?.length));

/**
 * Luck after the fact (the owner, 2026-12-30): no Luck prompt is shown, and the Luck button rerolls the last roll instead. It can, as long as a Hero of the
 * player's could have spent Luck on that roll, and nothing new has begun since: no new die for another roll, no new action, Power, or attack, and no decision.
 * Dice that the roll itself sets off, such as Armour dice against its damage or an Injuries Roll, are part of it, and are made again with it.
 */
const BEGUN: ReadonlySet<EvType> = new Set<EvType>(['roll', 'rd', 'check', 'damage.roll', 'initiative', 'act.start', 'src.start', 'round.start', 'phase', 'game.over']);
const begun = (evs: readonly Ev[]): boolean => evs.some((e) => BEGUN.has(e.t));
/** Why the Luck button can do nothing now, in a sentence. */
export function noLuck(v: State): string {
  if (!v.rules.luck) return 'This battle is played without Luck.';
  if (!v.units.some((u) => u.side === 0 && u.kind === 'hero' && u.luck > 0 && u.at !== 'dead' && u.at !== 'gone')) return 'None of your Heroes has Luck left.';
  return 'Luck can reroll only the last roll, and the last roll is not one that your Heroes can spend Luck on.';
}

/** How a battle came to where it is: every decision of every side, and what is no decision of the engine, such as giving up. */
export type Move = (Decision & { /** Given for the player by their settings, or by the game: undo goes past it. */ auto?: 1 }) | { give: 0 | 1 };
export interface LocalOptions {
  id: string;
  title: string;
  /** The engine's own state, never shown: views are made from it. */
  first: StepResult;
  /** What led to `first`, for a battle that is opened again. */
  moves?: readonly Move[];
  /** What can still be taken back in a battle that is opened again: the state before each decision, and how many came before it. */
  past?: readonly { s: State; n: number }[];
  /** Answers a question for the rival, from what the rival may know. */
  others(view: State, a: Ask): Decision | Promise<Decision>;
  brief(view: State): Briefing;
  /** What a step brought, before the screen hears of it. */
  told?(evs: readonly Ev[], after: State): void;
  /** After every decision that was taken, and after every undo: autosave here. */
  kept?(s: State, moves: readonly Move[]): void;
  /** Questions that EngineApi has no answer for. A function gets the player's view as it is now. */
  extra?: Partial<Query> | ((now: () => State) => Partial<Query>);
  leave?: (view: State) => Session['leave'];
  /** A question that the player's settings answer without asking. */
  waits?: string;
}
export interface LocalSession extends Session {
  readonly state: State;
  readonly moves: readonly Move[];
  /** Puts a result on the table that did not come from an answer. */
  force(r: StepResult, m: Move): void;
}
/** What the Luck button did: the roll is made again, or the player chooses who pays (`n`, the question), or a sentence on why it cannot. */
export type Again = { done: true } | { n: number } | { no: string };
export function localSession(api: EngineApi, o: LocalOptions): LocalSession {
  let s = o.first.state, moves: Move[] = [...(o.moves ?? [])];
  const past: { s: State; n: number }[] = [...(o.past ?? [])];
  /** The last roll that a Hero of the player's could have spent Luck on, and the state before that was declined. */
  let chance: { s: State; n: number; a: Ask } | null = null;
  const view = signal(api.viewFor(s, 0)), ask: Signal<Ask | null> = signal(null), busy = signal<string | null>(null), canUndo = signal(false), canLuck = signal(false), queue = signal<readonly Batch[]>([]), brief = signal(o.brief(view.peek()));
  let run = 0;
  const settle = (r: StepResult): void => {
    s = r.state;
    const evs = api.filterEvents(r.events, 0);
    if (learned(evs)) past.length = 0;
    o.told?.(evs, s);
    batch(() => { view.value = api.viewFor(s, 0); brief.value = o.brief(view.peek()); ask.value = s.ask?.side === 0 ? view.peek().ask : null; busy.value = s.ask && s.ask.side !== 0 ? o.waits ?? 'The rivals are deciding.' : null; canUndo.value = past.length > 0; canLuck.value = chance !== null; queue.value = [...queue.peek(), { evs, view: view.peek() }]; });
    o.kept?.(s, moves);
    if (s.ask && s.ask.side !== 0) void other(++run);
  };
  const other = async (n: number): Promise<void> => {
    const a = s.ask!, v = api.viewFor(s, a.side);
    // A turn of the event loop between decisions, so that the page keeps drawing.
    const answer = async (): Promise<Decision> => { try { return await o.others(v, a); } catch (e) { console.warn(e); return api.fallback(s, a); } };
    const [d] = await Promise.all([answer(), new Promise((ok) => setTimeout(ok))]);
    if (n !== run || s.ask !== a) return;
    past.length = 0;
    const ok = api.check(s, d) === null ? d : api.fallback(s, a);
    moves = [...moves, ok];
    // The rivals keeping the same roll leave it the last one.
    const r = api.step(s, ok);
    if (!(a.point === 'luck' && ok.pick?.[0] === 'no') || begun(r.events)) chance = null;
    settle(r);
  };
  settle(o.first);
  return {
    id: o.id, title: o.title, view, ask, busy, canUndo, canLuck, queue, brief,
    get leave() { return s.over ? undefined : o.leave?.(view.peek()); },
    get state() { return s; },
    get moves() { return moves; },
    take() { const [b, ...rest] = queue.peek(); queue.value = rest; return b; },
    submit(d, auto) {
      if (!s.ask || s.ask.side !== 0) return 'It is not your decision.';
      const no = api.check(view.peek(), d) ?? api.check(s, d);
      if (no) return no;
      // Undo would come back to a question that answers itself again, and nothing would seem to happen.
      if (!auto) past.push({ s, n: moves.length });
      const was = s, n = moves.length, a = s.ask;
      moves = [...moves, auto ? { ...d, auto: 1 } : d];
      const r = api.step(s, d);
      chance = a.point === 'luck' && d.pick?.[0] === 'no' && !begun(r.events) ? { s: was, n, a } : null;
      settle(r);
      return null;
    },
    again() {
      const c = chance;
      if (!c) return { no: noLuck(view.peek()) };
      // The battle goes back to the moment of the roll, as though Luck had been spent then. Nothing before it can be taken back afterwards.
      run++; chance = null; past.length = 0;
      s = c.s; moves = moves.slice(0, c.n);
      o.told?.([], s);
      const pay = c.a.options.filter((x) => x.id !== 'no' && !x.no);
      batch(() => { view.value = api.viewFor(s, 0); brief.value = o.brief(view.peek()); ask.value = view.peek().ask; busy.value = null; canUndo.value = false; canLuck.value = false; queue.value = [{ evs: [], view: view.peek() }]; });
      o.kept?.(s, moves);
      if (pay.length !== 1) return { n: c.a.n };
      const d: Decision = { n: c.a.n, pick: [pay[0].id] };
      moves = [...moves, { ...d, auto: 1 }];
      settle(api.step(s, d));
      return { done: true };
    },
    undo() {
      const was = past.pop();
      if (!was) return;
      run++; chance = null;
      s = was.s; moves = moves.slice(0, was.n);
      o.told?.([], s);
      batch(() => { view.value = api.viewFor(s, 0); brief.value = o.brief(view.peek()); ask.value = view.peek().ask; busy.value = null; canUndo.value = past.length > 0; canLuck.value = false; queue.value = [{ evs: [], view: view.peek() }]; });
      o.kept?.(s, moves);
    },
    force(r, m) { run++; past.length = 0; chance = null; moves = [...moves, m]; settle(r); },
    q: { ...bindQuery(api, () => view.peek()), ...(typeof o.extra === 'function' ? o.extra(() => view.peek()) : o.extra) },
  };
}
