// The loop: a stack of frames, one handler for each kind, and a list of events. No rules live here.
import { die, rdDie } from './rng.ts';
import type { AskPoint, Choice, Ev, EvType, Frame, Hook, Side, Src, State, Uid } from './types.ts';

export type Handler = (g: G, f: Frame) => void;
export const OPS: Record<string, Handler> = Object.create(null);
export const defOps = (o: Record<string, Handler>): void => { for (const k in o) { if (OPS[k]) throw new Error(`Frame op "${k}" is defined twice`); OPS[k] = o[k]; } };

export class IllegalDecision extends Error {}
export class EngineError extends Error {}

/**
 * One event that rules may answer. `u` is the combatant it is about, `tgt` and `by` the others in it,
 * `src` the Source id, and `e` its facts (n, c, ab, r, d, type, kind).
 */
export interface HookCtx { u: Uid; tgt?: Uid; by?: Uid; src?: number; e?: Record<string, any> }

/** What a side may be offered. Set by space.ts: squares that would tell it what it does not know are left out. */
export const OFFER: { fair: (s: State, side: Side, u: Uid, options: Choice[], sz?: number) => Choice[] } = { fair: (_s, _side, _u, l) => l };

/** The engine at work on one state. Handlers receive it; nothing outside a step keeps it. */
export class G {
  s: State;
  ev: Ev[] = [];
  /** Events of the current step that rules may answer. The loop pushes a `trig` frame for them as soon as the handler returns. */
  pending: { h: Hook; c: HookCtx }[] = [];
  /** Frames to push once the current handler has returned and its events have been answered. */
  next: { op: string; v: Record<string, any> }[] = [];
  /** Set by index.ts: does anything wait for this hook? Keeps quiet events free. */
  listens: (h: Hook) => boolean = () => true;
  /** The loop runs it. Anything else only looks at a state: it rolls nothing, and what a roll would settle stays open. */
  live = false;
  constructor(s: State) { this.s = s; }

  /** Announces an event. Whatever answers it runs after the current handler returns and before anything else goes on. */
  fire(h: Hook, c: HookCtx): void { if (this.listens(h)) this.pending.push({ h, c }); }
  /** Runs a frame after the current handler, once its events have been answered. */
  then(op: string, v: Record<string, any>): void { this.next.push({ op, v }); }
  /** Ends the top frame without a result: the frame beneath keeps what it was waiting for. */
  drop(): void { this.s.stack.pop(); }

  emit(t: EvType, d: Omit<Ev, 't'> = {}): void { this.ev.push({ t, ...d }); }
  push(op: string, v: Record<string, any> = {}, step = 0): Frame {
    if (!OPS[op]) throw new EngineError(`No frame op "${op}"`);
    const f: Frame = { op, step, v };
    this.s.stack.push(f);
    if (this.s.stack.length > 400) throw new EngineError(`Stack overflow: ${this.s.stack.slice(-8).map((x) => x.op).join(' > ')}`);
    return f;
  }
  /** Ends the top frame and hands its result to the frame beneath as v.$ . */
  pop(result: unknown = null): void {
    this.s.stack.pop();
    const p = this.s.stack[this.s.stack.length - 1];
    if (p) p.v.$ = result === undefined ? null : result;
  }
  /** Asks a side. The answer arrives in the top frame's v.$ : option ids, or an action. */
  ask(side: Side, point: AskPoint, u: Uid, title: string, options: Choice[], x: { min?: number; max?: number; domain?: 'act' | 'path' | 'sel'; ent?: string; ctx?: Record<string, any>; /** The options come from what the side knows already. */ fair?: boolean } = {}): void {
    if (!x.fair) options = OFFER.fair(this.s, side, u, options, x.ctx?.sz ?? (point === 'square' ? this.s.units[u]?.sz : undefined));
    this.s.ask = { n: this.s.turnNo, side, point, u, title, options, min: x.min ?? 1, max: x.max ?? 1, ctx: x.ctx ?? {}, ...(x.domain ? { domain: x.domain } : {}), ...(x.ent ? { ent: x.ent } : {}) };
  }
  id(): number { return this.s.nextId++; }
  src(id: number): Src {
    for (let i = this.s.srcs.length - 1; i >= 0; i--) if (this.s.srcs[i].id === id) return this.s.srcs[i];
    throw new EngineError(`No source ${id}`);
  }
  srcOpt(id: number | undefined | null): Src | null {
    if (id == null || id < 0) return null;
    for (let i = this.s.srcs.length - 1; i >= 0; i--) if (this.s.srcs[i].id === id) return this.s.srcs[i];
    return null;
  }

  private scripted(d: number, why: string): number | null {
    const sc = this.s.opts.script;
    if (!sc) return null;
    const r = sc[this.s.scriptAt];
    if (!r) throw new EngineError(`Script ran out: the engine wants a d${d} for "${why}"`);
    if (r.d !== d || (r.why && !why.toLowerCase().includes(r.why.toLowerCase()))) throw new EngineError(`Script roll ${this.s.scriptAt} is a d${r.d}${r.why ? ` for "${r.why}"` : ''}, but the engine wants a d${d} for "${why}"`);
    if (r.r < 1 || r.r > d) throw new EngineError(`Script roll ${this.s.scriptAt}: ${r.r} is not on a d${d}`);
    this.s.scriptAt++;
    return r.r;
  }
  /** One die from the dice stream. Callers log it, usually as part of a larger roll. */
  d(sides: number, why: string): number { return this.scripted(sides, why) ?? die(this.s.rng, 'dice', sides); }
  /** One die, logged on its own. */
  roll(sides: number, why: string, x: Partial<Ev> = {}): number {
    const r = this.d(sides, why);
    this.emit('roll', { d: sides, r, why, ...x });
    return r;
  }
  /** Random Determination (2.6.3) among n options: 0 to n - 1. One option needs no roll. */
  rd(n: number, why: string, labels?: string[], x: Partial<Ev> = {}): number {
    if (n <= 1) return 0;
    // More than 100 options: one d10 for each digit of the highest number, with 10 read as 0, and 0 rolled again.
    const long = n > 100, d = long ? 10 : rdDie(n), one = (): number => this.scripted(d, why) ?? die(this.s.rng, 'rd', d);
    let r: number;
    do { r = long ? 0 : one(); if (long) for (let k = n; k > 0; k = Math.floor(k / 10)) r = r * 10 + (one() % 10); } while (r < 1 || r > n);
    this.emit('rd', { d, ...(long ? { digits: String(n).length } : {}), r, n, why, pick: labels?.[r - 1], labels, ...x });
    return r - 1;
  }
}

const LIMIT = 100_000;
/** Set by src/scenarios/clock.ts: areas that stay for the whole adventure reach as far as the ground lets them now. Asked whenever the ground has changed. */
export const GROUND: { follow: (g: G) => void } = { follow: () => {} };
/** Runs until the next question or the end of the game. */
export function run(g: G): void {
  const s = g.s;
  g.live = true;
  let i = 0;
  GROUND.follow(g);
  let map = s.map, key = s.terrKey;
  while (!s.ask && !s.over) {
    const f = s.stack[s.stack.length - 1];
    if (!f) throw new EngineError('The stack is empty, but the game is not over');
    const h = OPS[f.op];
    if (!h) throw new EngineError(`No frame op "${f.op}"`);
    h(g, f);
    // The answer goes to whoever is on top. Nothing may be laid over the one who asks.
    if (s.ask && !s.over && (g.next.length || g.pending.length)) throw new EngineError(`${f.op}:${f.step} asks something, and also sets off ${g.next[0]?.op ?? g.pending[0].h}`);
    if (g.next.length) { const q = g.next; g.next = []; if (!s.over) for (let j = q.length - 1; j >= 0; j--) s.stack.push({ op: q[j].op, step: 0, v: q[j].v }); }
    if (g.pending.length) { const q = g.pending; g.pending = []; if (!s.over) s.stack.push({ op: 'trig', step: 0, v: { q } }); }
    if (s.terrKey !== key || s.map !== map) { GROUND.follow(g); map = s.map; key = s.terrKey; }
    if (++i > LIMIT) throw new EngineError(`No progress: ${s.stack.slice(-6).map((x) => `${x.op}:${x.step}`).join(' > ')}`);
  }
}
/** Reads and clears a child's result or an answer. */
export const take = (f: Frame): any => { const r = f.v.$; delete f.v.$; return r; };
