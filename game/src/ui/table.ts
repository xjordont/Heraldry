// One battle on the screen: the session, what is shown of it, the log, the choices being made, and the standing orders.
import { batch, computed, effect, signal } from '@preact/signals';
import type { Ask, Decision, Ev, Sq, State, Uid } from '../engine/types.ts';
import { entry, flavourOf, nameOf } from './book.ts';
import { Log, plainLine, type Line } from './log.ts';
import { autoLuck, autoReact, ORDERS, type LuckOdds, type Orders, type ReactOdds } from './orders.ts';
import { Play } from './play.ts';
import type { Board, BoardPort, Marks, Session } from './session.ts';
import { settings, still } from './settings.ts';
import { soundOf } from './sound.ts';
import { apply, copyView, hurts, Stage, type Hurt } from './stage.ts';

export interface Voice { ent: string; name: string; text: string }
export class Table {
  readonly s: Session;
  readonly play: Play;
  readonly stage: Stage;
  readonly lines = signal<Line[]>([]);
  readonly react = signal<ReactOdds | null>(null);
  readonly luck = signal<LuckOdds | null>(null);
  readonly orders = signal<ReadonlyMap<Uid, Orders>>(new Map());
  /** Who was hurt in the last Monster Phase, until the player acts again. */
  readonly hurt = signal<Hurt[]>([]);
  readonly voice = signal<Voice | null>(null);
  readonly inset = signal({ top: 0, right: 0, bottom: 0, left: 0 });
  readonly replaying = signal(false);
  /** Squares under the keyboard's cursor and the mouse. */
  readonly cursor = signal<Sq>(-1);
  readonly hover = signal<Sq>(-1);
  board: Board | null = null;
  /** Asked before events are played: what it returns is waited for. */
  before: ((evs: readonly Ev[]) => Promise<void> | undefined) | null = null;
  readonly port: BoardPort;
  #log = new Log({ name: (e) => nameOf(e) });
  #seen = new Set<string>();
  /** The log after each decision, by its number, for undo. */
  #marks = new Map<number, () => void>();
  #running = false;
  #stop: (() => void)[];
  #gone = false;

  constructor(s: Session) {
    this.s = s;
    this.play = new Play(s, computed(() => settings.value.confirm === 'once'));
    this.stage = new Stage(s.view.peek(), {
      speed: () => settings.peek().speed,
      told: (e, v) => { if (this.#log.add(e, v)) this.lines.value = this.#log.lines; this.#follow(e, v); soundOf(e); },
      board: () => this.board,
    });
    const marks = computed<Marks>(() => {
      if (this.stage.playing.value) return {};
      const m = this.play.marks.value, q = this.hover.value, w = this.play.walk.value;
      // The mouse shows the way before anything is chosen. A finger gets the same by tapping once.
      if (q < 0 || !w || m.path || !((m.reach?.cost[q] ?? -1) > 0)) return m;
      const p = s.q.path(w.u, w.mode, q);
      return p ? { ...m, path: { path: p.path, from: s.view.peek().units[w.u].sq, cost: p.cost, provokes: p.provokes, wakes: p.wakes, bad: s.q.risky?.(w.u, p) } } : m;
    });
    this.port = {
      view: this.stage.shown, playing: this.stage.playing, marks, inset: this.inset, still,
      onSquare: (q) => !this.stage.playing.peek() && this.play.square(q), onUnit: (u) => { if (this.stage.playing.peek()) this.play.shown.value = u; else this.play.unit(u); }, onObject: (o) => { if (!this.stage.playing.peek()) this.play.object(o); },
      onCursor: (q) => { this.cursor.value = q; }, onHover: (q) => { this.hover.value = q; },
    };
    for (const b of s.history ?? []) for (const e of b.evs) this.#log.add(e, b.view);
    this.lines.value = this.#log.lines;
    this.#stop = [
      effect(() => { if (s.queue.value.length && !this.#running) { this.#running = true; void Promise.resolve().then(() => this.#pump()); } }),
      // Whoever acts and whatever is chosen stay in view.
      effect(() => {
        const p = this.play, a = p.ask.value, to = p.far.value?.u ?? p.part.value.u?.at(-1), q = p.to.value >= 0 ? p.to.value : p.part.value.at ?? p.part.value.sq?.at(-1);
        void this.inset.value;
        if (a && a.u >= 0 && !this.stage.playing.value && (to !== undefined || q !== undefined)) this.board?.look({ units: [a.u, ...(to !== undefined ? [to] : [])], squares: q !== undefined ? [q] : [], lost: true });
      }),
    ];
  }
  destroy(): void { this.#gone = true; for (const f of this.#stop) f(); this.stage.skip(); this.board?.destroy(); this.board = null; }

  async #pump(): Promise<void> {
    try {
      for (let b = this.s.take(); b && !this.#gone; b = this.s.take()) {
        const back = b.view.turnNo < this.stage.shown.peek().turnNo && this.#marks.get(b.view.turnNo);
        if (back) { back(); this.lines.value = this.#log.lines; }
        await this.before?.(b.evs);
        if (this.#gone) return;
        const was = this.stage.last.peek();
        await this.stage.play(b.evs, b.view);
        this.#marks.set(b.view.turnNo, this.#log.mark());
        const l = this.stage.last.peek();
        if (l && l !== was) this.hurt.value = l.over ? hurts(l.evs, l.start) : [];
      }
    } finally { this.#running = false; }
    if (this.#gone) return;
    if (this.s.queue.peek().length) { this.#running = true; return this.#pump(); }
    await this.#arrive(this.s.ask.peek());
  }
  /** The player leaves the rest of the setup to the game. */
  #rest = false;
  /** Answers a question of the setup for the player, or this one and all that follow. */
  chooseForMe(rest = false): void {
    const a = this.play.ask.peek(), d = a && this.s.q.suggest?.(a);
    if (!d) return;
    this.#rest = rest;
    if (this.s.submit(d) === null) batch(() => { this.play.clear(); this.play.ask.value = null; });
  }
  async #arrive(a: Ask | null): Promise<void> {
    if (a && this.#rest) { const d = this.s.view.peek().phase === 'setup' ? this.s.q.suggest?.(a) : null; if (d && this.s.submit(d) === null) return; this.#rest = false; }
    if (a?.point === 'react' || a?.point === 'luck') {
      const o = this.ordersOf(a.u), q = this.s.q;
      let d: Decision | null = null;
      if (a.point === 'react') { const x = (await q.react?.(a)) ?? null; this.react.value = x; d = autoReact(o.react, a, x); } else { const x = (await q.luck?.(a)) ?? null; this.luck.value = x; d = autoLuck(o.luck, a, x); }
      if (this.#gone || this.s.ask.peek() !== a) return;
      if (d && this.s.submit(d) === null) return;
    }
    this.play.arrive(a);
    if (this.play.ask.peek() !== a) return;
    this.frame();
  }
  /** Brings what the question is about into view. */
  frame(): void {
    const a = this.play.ask.peek(), b = this.board;
    if (!a || !b) return;
    const v = this.stage.shown.peek(), src = v.srcs.find((x) => x.id === a.ctx.sid), squares = a.options.flatMap((o) => (o.sq !== undefined ? [o.sq] : []));
    if (a.point === 'act' || a.domain === 'path') b.look({ units: [a.u], move: true });
    else if (squares.length) b.look({ squares, units: a.u >= 0 ? [a.u] : [] });
    else if (a.point === 'react' || a.point === 'luck') b.look({ units: [a.u, src?.by ?? a.ctx.by, ...(src?.tg ?? [])].filter((u): u is Uid => typeof u === 'number' && u >= 0 && v.units[u]?.at === 'in') });
    else { const units = a.options.flatMap((o) => (o.u !== undefined && o.u >= 0 ? [o.u] : a.point === 'activate' && /^\d+$/.test(o.id) ? [Number(o.id)] : [])); if (units.length) b.look({ units }); else if (a.u >= 0) b.look({ units: [a.u] }); }
  }
  #follow(e: Ev, v: State): void {
    if (e.t === 'wake') for (const u of (e.units ?? []) as Uid[]) this.#speak(v.units[u].mon?.m);
    if (e.t === 'phase' && e.k === 'monster') { const m = v.units.find((u) => u.mon && u.at === 'in' && v.groups.find((g) => g.n === u.group)?.awake && !this.#seen.has(u.mon.m)); if (m) this.#speak(m.mon!.m); }
    if (e.t === 'weather' || e.t === 'reinforce') this.#speak(e.ent);
  }
  /** The book's own words, once for each kind. */
  #speak(id: string | undefined): void {
    if (!id || this.#seen.has(id) || !settings.peek().voice) return;
    this.#seen.add(id);
    const x = entry(id), t = x && flavourOf(x.e);
    if (!x || !t) return;
    this.#log.voice(x.e.id, x.e.name, t);
    this.lines.value = this.#log.lines;
    this.voice.value = { ent: x.e.id, name: x.e.name, text: t };
  }

  ordersOf(u: Uid): Orders { return this.orders.peek().get(u) ?? settings.peek().orders ?? ORDERS; }
  setOrders(u: Uid, o: Orders): void { this.orders.value = new Map([...this.orders.peek(), [u, o]]); }
  undo(): void { if (this.s.canUndo.peek()) { this.stage.skip(); this.s.undo(); } }
  /** Shows the last Monster Phase again, or one Hero's part of it. The game itself does not move. */
  async replay(h?: Hurt): Promise<void> {
    const l = this.stage.last.peek();
    if (!l || this.replaying.peek() || this.stage.playing.peek()) return;
    const end = this.s.view.peek();
    this.replaying.value = true;
    let from = 0, to = l.evs.length;
    if (h) { for (from = h.from; from > 0 && l.evs[from].t !== 'act.start'; from--); for (to = h.to; to < l.evs.length && l.evs[to].t !== 'act.end'; to++); }
    const start = copyView(l.start);
    for (const e of l.evs.slice(0, from)) apply(start, e);
    this.stage.shown.value = start;
    await this.stage.play(l.evs.slice(from, to + 1), end, true);
    this.replaying.value = false;
  }
  text(): string { return this.lines.peek().map(plainLine).join('\n'); }
  /** The test hook's way in: any legal decision, without waiting for the screen. */
  decide(d: Decision): string | null {
    this.stage.skip();
    const no = this.s.submit(d);
    if (!no) batch(() => { this.play.clear(); this.play.ask.value = null; });
    return no;
  }
}
