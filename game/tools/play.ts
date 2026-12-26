// One unattended battle, from its seed: what it was, how it ended, and whether every state on the way was sound.
import { picker, randomAnswer } from '../src/ai/random.ts';
import type { Db } from '../src/data/load.ts';
import { cloneState } from '../src/engine/clone.ts';
import { step } from '../src/engine/index.ts';
import type { Ask, Decision, Ev, GameOptions, State, StepResult } from '../src/engine/types.ts';
import { beginner } from '../src/rival/beginner.ts';
import { scripted } from '../src/rival/scripted.ts';
import { fingerprint, invariants, soundness } from './invariants.ts';
import { newGame } from './load.ts';

export type Bot = (s: State, q: Ask, pick: (n: number) => number) => Decision;
/** Anything legal, but it often follows what the scenario suggests. */
export const randomBot: Bot = (s, q, pick) => (q.ctx.suggest !== undefined && pick(2) ? { n: q.n, pick: [q.ctx.suggest] } : randomAnswer(s, q, pick));
/** The players by name. 'scripted' plays both sides, and 'scripted:beginner' the first party against the second. */
export const BOTS: Record<string, Bot> = { random: randomBot, beginner, scripted };
export function botOf(name: string): Bot {
  const l = name.split(':').map((x) => { const b = BOTS[x]; if (!b) throw new Error(`No player is called "${x}". There are: ${Object.keys(BOTS).join(', ')}`); return b; });
  return l.length < 2 ? l[0] : (s, q, pick) => l[q.side === 1 ? 1 : 0](s, q, pick);
}
export interface Game { seed: number; scenario: string; mode?: GameOptions['mode']; size?: number; variants?: string[]; bot?: string }
export interface Result { seed: number; scenario: string; mode: string; size: number; ok: boolean; steps: number; acts: number; rounds: number; ms: number; end?: string; winner?: number; grade?: string; print?: string; bad?: string[] }
export interface Watch { every?: number; replay?: boolean; most?: number; bot?: Bot; see?: (s: State, d: Decision, next: State, ev: Ev[]) => void; /** Lays the battle out in place of the ready-made parties, the same way each time: it is asked again for the replay. */ make?: () => StepResult }

/** Plays to the end. A crash, a stall, an illegal state, or a replay that differs comes back as `bad`. */
export function play(db: Db, o: Game, w: Watch = {}): Result {
  const t0 = performance.now(), pick = picker(o.seed * 2654435761), bot = w.bot ?? (o.bot ? botOf(o.bot) : randomBot), every = w.every ?? 1, log: Decision[] = [];
  const out: Result = { seed: o.seed, scenario: o.scenario, mode: o.mode ?? 'pvpve', size: o.size ?? 2, ok: false, steps: 0, acts: 0, rounds: 0, ms: 0 };
  let s: State | null = null;
  const bad = (l: string[]): Result => { out.bad = l.slice(0, 5); out.ms = Math.round(performance.now() - t0); if (s) { out.steps = log.length; out.rounds = s.round; } return out; };
  try {
    const first = w.make ? w.make() : newGame(db, o, picker(o.seed));
    s = first.state;
    while (!s.over) {
      const q = s.ask;
      if (!q) return bad([`Nothing is asked, and the battle is not over: ${s.stack.map((f) => `${f.op}:${f.step}`).join(' ')}`]);
      if (log.length >= (w.most ?? 8000)) return bad([`Not over after ${log.length} answers, in Round ${s.round}`]);
      const d = bot(s, q, pick), was = s, r = step(s, d);
      log.push(d);
      for (const e of r.events) if (e.t === 'act.start') out.acts++;
      s = r.state;
      const no = log.length % every ? invariants(s) : soundness(s);
      if (no.length) return bad([`After answer ${log.length}, "${q.title}": ${JSON.stringify(d).slice(0, 200)}`, ...no]);
      w.see?.(was, d, s, r.events);
    }
    out.print = fingerprint(s);
    if (w.replay) {
      let x = (w.make ? w.make() : newGame(db, o, picker(o.seed))).state;
      for (const d of log) x = step(x, JSON.parse(JSON.stringify(d))).state;
      if (fingerprint(x) !== out.print) return bad([`The replay ended differently: ${out.print} and ${fingerprint(x)}`]);
      if (fingerprint(cloneState(x)) !== out.print) return bad(['A copy of the last state differs']);
    }
    Object.assign(out, { ok: true, end: s.over.why, winner: s.over.winner, grade: s.over.grade });
    bad([]); delete out.bad;
    return out;
  } catch (e) { return bad([String((e as Error).message), ...String((e as Error).stack).split('\n').slice(1, 6).map((x) => x.trim().replace(/file:\/\/.*\/game\//, ''))]); }
}
