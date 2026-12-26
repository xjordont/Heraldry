// Shows what happened. The board plays the events, the numbers on the page follow each one, and both arrive at the engine's
// own state at the end. The first half is pure.
import { signal, type Signal } from '@preact/signals';
import type { CondInst, Ev, State, Uid, Unit } from '../engine/types.ts';
import { maxHp, maxLuck, maxNrg } from '../engine/query.ts';
import type { Board, Speed } from './session.ts';

/* --------------------------------------------------------- the shown state */

/** A copy that events may change. The map and everything that events do not touch stay shared. */
export function copyView(s: State): State {
  return { ...s, units: s.units.map((u) => ({ ...u, cond: u.cond.slice() })), objs: s.objs.map((o) => ({ ...o })), groups: s.groups.map((g) => ({ ...g })), parties: s.parties.map((p) => p && { ...p }), zones: s.zones.slice() };
}
/** Whoever joined the battle since `s` was made stands in `end`: they come in with the first event that speaks of them. */
export function join(s: State, end: State, e: Ev): void {
  const ids = [e.u, e.by, ...(Array.isArray(e.units) ? e.units : []), ...(Array.isArray(e.tg) ? e.tg : [e.tg])].filter((x): x is Uid => typeof x === 'number');
  for (const top = Math.min(end.units.length - 1, Math.max(-1, ...ids)); s.units.length <= top;) { const u = end.units[s.units.length]; s.units.push({ ...u, at: 'reserve', sq: -1, hp: u.hpMax, acted: false, acting: false, cond: [] }); }
  for (const g of end.groups) if (!s.groups.some((x) => x.n === g.n) && (e.g === g.n || g.units.some((u) => ids.includes(u)))) s.groups.push({ ...g, awake: false });
  for (const o of end.objs) if (o.id === e.obj && !s.objs.some((x) => x.id === o.id)) s.objs.push({ ...o });
}
/** Moves the shown state past one event. Unknown events change nothing: the batch's own view puts all right at its end. */
export function apply(s: State, e: Ev): void {
  const u: Unit | undefined = e.u !== undefined && e.u >= 0 ? s.units[e.u] : undefined;
  switch (e.t) {
    case 'round.start': s.round = e.r; s.phase = 'initiative'; for (const x of s.units) { x.acted = false; if (x.apMax && x.hp > 0) x.ap = x.apMax; } for (const g of s.groups) g.acted = false; break;
    case 'phase': s.phase = e.k; break;
    case 'act.start': s.active = e.u!; if (u) { u.acting = true; if (typeof e.ap === 'number' && u.apMax) u.ap = e.ap; } break;
    case 'act.end': s.active = -1; if (u) { u.acting = false; u.acted = true; } break;
    case 'ap': if (u) u.ap = e.now; break;
    case 'nrg': if (u) u.nrg = e.now; break;
    case 'luck': if (u) u.luck = e.now; break;
    case 'hploss': case 'heal': if (u && typeof e.now === 'number') u.hp = e.now; break;
    case 'thp': if (u) u.thp = e.now; break;
    case 'summon': if (u && typeof e.sq === 'number') { u.sq = e.sq; u.at = 'in'; } break;
    case 'step': case 'place': case 'teleport': case 'forced': case 'move.end': if (u && typeof e.sq === 'number') { u.sq = e.sq; if (typeof e.z === 'number') u.z = e.z; if (e.sq >= 0 && (u.at === 'reserve' || e.t === 'place')) u.at = 'in'; } break;
    case 'fall': if (u) { u.z = e.to as number; if (typeof e.sq === 'number') u.sq = e.sq; } break;
    case 'cond': if (u) u.cond = [...u.cond.filter((c) => c.c !== e.c), { c: e.c, by: e.by ?? -1, ...(e.d ? { d: e.d } : {}) } as CondInst]; break;
    case 'cond.end': if (u) u.cond = u.cond.filter((c) => c.c !== e.c); break;
    case 'ko': if (u) { u.hp = 0; if (!u.cond.some((c) => c.c === 'knockedOut')) u.cond = [...u.cond, { c: 'knockedOut', by: e.by ?? -1 }]; } break;
    case 'wound': if (u && typeof e.n === 'number') u.wounds = e.n; break;
    case 'death': if (u) u.at = 'dead'; break;
    case 'defeat': if (u) { u.hp = 0; u.at = 'dead'; } break;
    case 'remove': if (u) u.at = 'gone'; break;
    case 'extract': if (u) u.at = 'escaped'; break;
    case 'wake': { const g = s.groups.find((x) => x.n === e.g); if (g) g.awake = true; break; }
    case 'pickup': { const o = s.objs.find((x) => x.id === e.obj); if (o) o.held = e.u!; break; }
    case 'drop': { const o = s.objs.find((x) => x.id === e.obj); if (o) { o.held = -1; o.sq = e.sq; } break; }
    default:
  }
}

/* ------------------------------------------------------- the end of a phase */

export interface Hurt { u: Uid; text: string; /** It was their end: 'dies'. It stands with the name, before all numbers. */ end?: string; /** Where its story starts and ends in the events, to show it again. */ from: number; to: number }
const COND: Record<string, string> = { knockedOut: 'Knocked Out' };
/** The number on the battlefield counts what traits, conditions, and items change (maxHp in src/engine/query.ts). */
const real = (f: (s: State, u: Unit) => number, own: 'hpMax' | 'nrgMax' | 'luckMax') => (s: State, u: Unit): number => { try { return f(s, u); } catch { return u[own]; } };
export const hpOf = real(maxHp, 'hpMax'), nrgOf = real(maxNrg, 'nrgMax'), luckOf = real(maxLuck, 'luckMax');
export const condName = (c: string): string => COND[c] ?? c[0].toUpperCase() + c.slice(1);
/** One line for each Hero that a Monster Phase hurt: 'Edric: 3 attacks, -9 HP, Prone'. */
export function hurts(evs: Ev[], s: State): Hurt[] {
  const by = new Map<Uid, { n: number; hp: number; held: boolean; end?: string; c: Set<string>; from: number; to: number }>();
  const of = (u: Uid, i: number) => { let h = by.get(u); if (!h) by.set(u, (h = { n: 0, hp: 0, held: false, c: new Set(), from: i, to: i })); h.to = i; return h; };
  evs.forEach((e, i) => {
    const mine = (u: Uid | undefined): u is Uid => u !== undefined && s.units[u]?.side === 0 && s.units[u].kind !== 'monster';
    if (e.t === 'attack') for (const u of (Array.isArray(e.tg) ? e.tg : [e.tg]) as Uid[]) { if (mine(u)) of(u, i).n++; }
    if (!mine(e.u)) return;
    if (e.t === 'hploss') { const h = of(e.u, i); h.hp -= e.n; if (e.held && e.now > 0) h.held = true; }
    else if (e.t === 'heal') { if (by.has(e.u)) of(e.u, i).hp += e.n; } else if (e.t === 'cond') of(e.u, i).c.add(e.c);
    else if (e.t === 'cond.end') by.get(e.u)?.c.delete(e.c);
    else if (e.t === 'ko') of(e.u, i).c.add('knockedOut');
    else if (e.t === 'death') of(e.u, i).end = s.rules.wounds ? 'dies' : 'is removed from the game';
  });
  // Whoever has died needs no conditions, and whoever is Knocked Out lies there anyway.
  const conds = (h: { c: Set<string>; end?: string }): string[] => (h.end ? [] : h.c.has('knockedOut') ? ['knockedOut', ...[...h.c].filter((c) => c !== 'knockedOut' && c !== 'prone')] : [...h.c]);
  return [...by].filter(([, h]) => h.n || h.hp || h.end || h.c.size).sort((a, b) => +!!b[1].end - +!!a[1].end).map(([u, h]) => ({
    u, from: h.from, to: h.to, ...(h.end ? { end: h.end } : {}),
    text: [...(h.n ? [`${h.n} attack${h.n > 1 ? 's' : ''}`] : []), h.hp ? `${h.hp < 0 ? '-' : '+'}${Math.abs(h.hp)} HP` : 'no HP lost', ...(h.held && !h.end && !h.c.has('knockedOut') ? ['stayed up'] : []), ...conds(h).map(condName)].join(', '),
  }));
}

/* ------------------------------------------------------------------ playing */

export interface StageHooks {
  speed(): Speed;
  /** The event is on the screen now. In the engine's order. */
  told(e: Ev, s: State): void;
  board(): Pick<Board, 'play' | 'onEvent' | 'skip'> | null;
}
/** Plays batches one after another. The board keeps the time, and the numbers on the page follow it. */
export class Stage {
  readonly shown: Signal<State>;
  /** True from the first event to the last. */
  readonly playing = signal(false);
  /** Events of the last Monster Phase, and the state that it began from. A question in its middle cuts it into batches, so they are joined here; `over` says that the whole of it is told. */
  readonly last = signal<{ start: State; evs: Ev[]; over: boolean } | null>(null);
  #h: StageHooks;
  constructor(first: State, h: StageHooks) { this.shown = signal(first); this.#h = h; }
  /** Shows the rest at once. */
  skip(): void { if (this.playing.peek()) this.#h.board()?.skip(); }
  async play(evs: Ev[], end: State, silent = false): Promise<void> {
    const h = this.#h, b = h.board(), at = evs.findIndex((e) => e.t === 'phase' && e.k === 'monster'), on = at < 0 && this.shown.peek().phase === 'monster', from = on ? 0 : at, close = from < 0 ? -1 : evs.findIndex((e, i) => (on ? i >= from : i > from) && e.t === 'phase'), had = this.last.peek();
    let s = copyView(this.shown.peek()), done = 0, late: ReturnType<typeof setTimeout> | undefined;
    this.playing.value = true;
    const push = (): void => { late = undefined; this.shown.value = s; s = copyView(s); };
    const to = (i: number): void => {
      while (done <= i && done < evs.length) {
        if (done === from && !silent) { const more = close < 0 ? evs.slice(from) : evs.slice(from, close), over = close >= 0 || end.phase !== 'monster'; this.last.value = on && had && !had.over ? { start: had.start, evs: [...had.evs, ...more], over } : { start: copyView(s), evs: more, over }; }
        const e = evs[done++];
        // One event that cannot be shown must not stop the battle: the state at the end puts all right.
        try { join(s, end, e); apply(s, e); if (!silent) h.told(e, s); } catch (x) { console.error(`The event ${e.t} could not be shown.`, x); }
      }
      late ??= setTimeout(push, 30);
    };
    if (b) { b.onEvent(to); try { await b.play(evs, { after: end, speed: h.speed() }); } catch (x) { console.error('The board could not play these events.', x); } }
    to(evs.length - 1);
    clearTimeout(late);
    this.shown.value = end;
    this.playing.value = false;
  }
}
