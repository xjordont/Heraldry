// A Session over any engine that offers EngineApi. The player is side 0. Everyone else's answers come from `others`, which may
// take its time: the rival's worker, or a script. Undo goes back only while nothing new has been learned.
import { batch, signal, type Signal } from '@preact/signals';
import type { EngineApi } from '../engine/api.ts';
import type { Ask, Decision, Ev, EvType, State, StepResult } from '../engine/types.ts';
import { bindQuery, type Batch, type Briefing, type Query, type Session } from './session.ts';

/** After one of these the board is history: a die has been rolled, or something hidden has come out. */
const LEARNED: ReadonlySet<EvType> = new Set<EvType>(['roll', 'rd', 'check', 'damage.roll', 'av', 'initiative', 'secret', 'question', 'wake', 'summon', 'injury', 'reinforce', 'weather', 'clock', 'round.start', 'game.over', 'interact', 'react', 'parry']);
export const learned = (evs: Ev[]): boolean => evs.some((e) => LEARNED.has(e.t) && !(e.t === 'av' && !e.rolls?.length));

export interface LocalOptions {
  id: string;
  title: string;
  /** The engine's own state, never shown: views are made from it. */
  first: StepResult;
  /** Answers a question for the rival. */
  others(s: State, a: Ask): Decision | Promise<Decision>;
  brief(view: State): Briefing;
  /** After every decision that was taken: autosave here. */
  kept?(s: State): void;
  extra?: Partial<Query>;
  leave?: Session['leave'];
  /** A question that the player's settings answer without asking. */
  waits?: string;
}
export function localSession(api: EngineApi, o: LocalOptions): Session & { readonly state: State } {
  let s = o.first.state;
  const past: State[] = [];
  const view = signal(api.viewFor(s, 0)), ask: Signal<Ask | null> = signal(null), busy = signal<string | null>(null), canUndo = signal(false), queue = signal<readonly Batch[]>([]), brief = signal(o.brief(view.peek()));
  let run = 0;
  const settle = (r: StepResult): void => {
    s = r.state;
    const evs = api.filterEvents(r.events, 0);
    if (learned(evs)) past.length = 0;
    batch(() => { view.value = api.viewFor(s, 0); brief.value = o.brief(view.peek()); ask.value = s.ask?.side === 0 ? view.peek().ask : null; busy.value = s.ask && s.ask.side !== 0 ? o.waits ?? 'The rivals are deciding.' : null; canUndo.value = past.length > 0; queue.value = [...queue.peek(), { evs, view: view.peek() }]; });
    o.kept?.(s);
    if (s.ask && s.ask.side !== 0) void other(++run);
  };
  const other = async (n: number): Promise<void> => {
    const a = s.ask!;
    // A turn of the event loop between decisions, so that the page keeps drawing.
    const [d] = await Promise.all([o.others(s, a), new Promise((ok) => setTimeout(ok))]);
    if (n !== run || s.ask !== a) return;
    past.length = 0;
    settle(api.step(s, api.check(s, d) === null ? d : api.fallback(s, a)));
  };
  settle(o.first);
  return {
    id: o.id, title: o.title, view, ask, busy, canUndo, queue, brief, leave: o.leave,
    get state() { return s; },
    take() { const [b, ...rest] = queue.peek(); queue.value = rest; return b; },
    submit(d) {
      if (!s.ask || s.ask.side !== 0) return 'It is not your decision.';
      const no = api.check(s, d);
      if (no) return no;
      past.push(s);
      settle(api.step(s, d));
      return null;
    },
    undo() {
      const was = past.pop();
      if (!was) return;
      run++;
      s = was;
      batch(() => { view.value = api.viewFor(s, 0); brief.value = o.brief(view.peek()); ask.value = view.peek().ask; busy.value = null; canUndo.value = past.length > 0; queue.value = [{ evs: [], view: view.peek() }]; });
      o.kept?.(s);
    },
    q: { ...bindQuery(api, () => s), ...o.extra },
  };
}
