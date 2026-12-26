// One battle on the screen: the session, what is shown of it, the log, the choices being made, and the standing orders.
import { batch, computed, effect, signal } from '@preact/signals';
import type { Ask, Decision, Ev, Sq, State, Uid } from '../engine/types.ts';
import { C } from '../engine/content.ts';
import { ability } from '../engine/query.ts';
import { all, db, entry, flavourOf, nameOf, textOf } from './book.ts';
import { Log, plainLine, type Line } from './log.ts';
import { autoLuck, autoReact, gift, idle, ORDERS, type LuckOdds, type Orders, type ReactOdds } from './orders.ts';
import { Play } from './play.ts';
import type { Board, BoardPort, Marks, Session } from './session.ts';
import { settings, still } from './settings.ts';
import { soundOf } from './sound.ts';
import { apply, copyView, hurts, join, Stage, type Hurt } from './stage.ts';

export interface Voice { ent: string; name: string; text: string }
/** The screen that showed a battle last. The next one goes on from it. */
const before = new WeakMap<Session, Table>();
const TABLES: Record<string, string> = { arcane: 'Arcane Mishap', divine: 'Divine Rebuke', druidic: 'Primal Backlash', sorcery: 'Sorcerous Backlash', psychic: 'Psychic Feedback' };
export function backlash(trad: string, n: number): { table: string; name: string; text: string; ent: string } | null {
  const e = (db.peek()?.raw as unknown as { backlash?: { id: string; name: string; trad: string; roll: [number, number]; effect: string }[] } | undefined)?.backlash?.find((x) => x.trad === trad && n >= x.roll[0] && n <= x.roll[1]);
  return e ? { table: TABLES[trad] ?? 'Backlash', name: e.name, text: e.effect, ent: e.id } : null;
}
/** What a rule does, in the book's own words: the Effect of a Power, or the sentence of a talent or trait. Nothing when that would be a page. */
export function tells(ent: string, name: string, want?: RegExp): string | null {
  const own = entry(ent)?.e, x = own && (own.id === ent || own.name === name) ? own : all('talent').find((e) => e.name === name) ?? all('power').find((e) => e.name === name);
  if (!x || x.name !== name) return null;
  if (want) {
    // Of a thing that does several, only the part that is asked about: first where it stands under its own name.
    const say = (y: string): string[] => y.replace(/^[-\s]*(?:\*\*[^*]+:\*\*|\*\*[^*]+\*\*:)\s*/, '').split(/(?<=[.!?])\s+/).filter((z) => want.test(z)), lines = textOf(x).split('\n').filter((y) => want.test(y)), own = lines.find((y) => y.includes(`**${name}`)) ?? lines[0], l = own ? say(own) : [];
    return l.length && l.join(' ').length <= 230 ? l.join(' ') : null;
  }
  const t = textOf(x), m = /\*\*Effect:\*\*\s*(.+)/.exec(t)?.[1] ?? (typeof x.effect === 'string' ? x.effect : /^[-\s]*\*\*[^*]+:\*\*\s*(.+)$/.exec(t.trim())?.[1]);
  if (!m) return null;
  // What a Power that has struck does besides its damage: the damage itself has just been told.
  const rest = /^Deal .*? damage\*{0,2} and (.*)$/.exec(m.trim())?.[1], s = (rest ? rest[0].toUpperCase() + rest.slice(1) : m.trim()).split(/(?<=[.!?])\s+/);
  let out = s[0];
  for (let i = 1; i < s.length && out.length + s[i].length < 190; i++) out += ` ${s[i]}`;
  return out.length <= 230 ? out : null;
}
/** Why nothing can be taken back. */
export const SETTLED = 'Nothing to undo: a die has been rolled, something new has come to light, or somebody else has decided.';
let shifts: Set<string> | null = null;
/** The names of what offers its owner a Shift for nothing, and does nothing else. */
const strolls = (): Set<string> => (shifts ??= new Set([...C.trigs.values()].filter((x) => x.may && !x.spec.cost && x.spec.do.length > 0 && x.spec.do.every((o) => o.op === 'shift' && o.who === 'self')).map((x) => x.name)));
export class Table {
  readonly s: Session;
  readonly play: Play;
  readonly stage: Stage;
  readonly lines = signal<Line[]>([]);
  /** What a Reaction is worth. `vague`: the numbers do not tell the whole of it, so no standing order answers. */
  readonly react = signal<ReactOdds | null>(null);
  readonly luck = signal<LuckOdds | null>(null);
  readonly orders = signal<ReadonlyMap<Uid, Orders>>(new Map());
  /** Who was hurt in the last Monster Phase, until the player acts again. */
  readonly hurt = signal<Hurt[]>([]);
  readonly voice = signal<Voice | null>(null);
  readonly inset = signal({ top: 0, right: 0, bottom: 0, left: 0 });
  readonly replaying = signal(false);
  /** The name of the battle stands over the map: the board keeps its own banners back. */
  readonly quiet = signal(false);
  /** None of the player's Heroes stands on the battlefield, or can still come onto it, and yet the battle goes on. */
  readonly out = computed(() => { const s = this.stage.shown.value; return s.phase !== 'setup' && !s.over && s.round > 0 && s.units.some((u) => u.side === 0 && u.kind === 'hero') && !s.units.some((u) => u.side === 0 && u.kind === 'hero' && u.hp > 0 && ['in', 'reserve', 'swallowed', 'banished'].includes(u.at)); });
  /** No rival Hero stands on the battlefield, or can still come onto it, although there were some. */
  readonly lone = computed(() => { const s = this.stage.shown.value, r = s.units.filter((u) => u.side === 1 && u.kind === 'hero'); return s.phase !== 'setup' && s.round > 0 && r.length > 0 && !r.some((u) => u.hp > 0 && ['in', 'reserve', 'swallowed', 'banished'].includes(u.at)); });
  /** The player wants to see only how it ends. */
  #rush = false;
  /** Squares under the keyboard's cursor and the mouse. */
  readonly cursor = signal<Sq>(-1);
  readonly hover = signal<Sq>(-1);
  board: Board | null = null;
  /** Asked before events are played. They are shown as far as the event `at`, then `wait` is waited for, and then the rest is asked about. */
  before: ((evs: readonly Ev[]) => { at: number; wait: () => Promise<void> } | undefined) | null = null;
  readonly port: BoardPort;
  // The log and what has been said belong to the battle, not to the screen: another page may open and close in between.
  #log: Log;
  #seen: Set<string>;
  /** The log after each decision, by its number, for undo. */
  #marks: Map<number, () => void>;
  #running = false;
  #stop: (() => void)[];
  #gone = false;

  constructor(s: Session) {
    this.s = s;
    this.play = new Play(s, computed(() => settings.value.confirm === 'once'));
    const had = before.get(s);
    before.set(s, this);
    this.#log = had ? had.#log : new Log({ name: (e) => nameOf(e), backlash, tells }); this.#seen = had ? had.#seen : new Set(); this.#marks = had ? had.#marks : new Map();
    if (had) { this.orders.value = had.orders.peek(); this.hurt.value = had.hurt.peek(); }
    this.stage = new Stage(had && s.queue.peek().length ? had.stage.shown.peek() : s.view.peek(), {
      speed: () => (this.#rush && this.out.peek() ? 'instant' : settings.peek().speed),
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
      view: this.stage.shown, playing: this.stage.playing, marks, inset: this.inset, still, quiet: this.quiet, held: this.play.held,
      onSquare: (q) => !this.stage.playing.peek() && this.play.square(q), onUnit: (u) => { if (this.stage.playing.peek()) this.play.shown.value = u; else this.play.unit(u); }, onObject: (o) => { if (!this.stage.playing.peek()) this.play.object(o); },
      onCursor: (q) => { this.cursor.value = q; }, onHover: (q) => { this.hover.value = q; },
    };
    if (!had) for (const b of s.history ?? []) for (const e of b.evs) this.#log.add(e, b.view);
    if (had) this.stage.last.value = had.stage.last.peek();
    this.lines.value = this.#log.lines;
    // A battle that was open already has nothing in its queue, and its question waits.
    this.#running = true;
    void Promise.resolve().then(() => this.#pump());
    this.#stop = [
      effect(() => { if (s.queue.value.length && !this.#running) { this.#running = true; void Promise.resolve().then(() => this.#pump()); } }),
      // Whoever acts and whatever is chosen stay in view.
      effect(() => {
        const p = this.play, a = p.ask.value, to = p.far.value?.u ?? p.part.value.u?.at(-1), last = p.chosen.value.at(-1), q = p.to.value >= 0 ? p.to.value : p.part.value.at ?? p.part.value.sq?.at(-1) ?? (a && last !== undefined && !Array.isArray(a.ctx.zones) ? a.options.find((o) => o.id === last)?.sq : undefined);
        void this.inset.value;
        if (a && !this.stage.playing.value && (to !== undefined || q !== undefined)) this.board?.look({ units: [a.u, ...(to !== undefined ? [to] : [])], squares: q !== undefined ? [q] : [], lost: true, ...(to !== undefined ? { also: (p.targets.value?.units ?? []).filter((x) => !x.no).map((x) => x.u) } : {}) });
      }),
    ];
  }
  destroy(): void { this.#gone = true; for (const f of this.#stop) f(); this.stage.skip(); this.board?.destroy(); this.board = null; }

  async #pump(): Promise<void> {
    try {
      for (let b = this.s.take(); b && !this.#gone; b = this.s.take()) {
        const back = b.view.turnNo < this.stage.shown.peek().turnNo && this.#marks.get(b.view.turnNo);
        if (back) { back(); this.lines.value = this.#log.lines; }
        const was = this.stage.last.peek();
        let evs = b.evs;
        for (let c = this.before?.(evs); c; c = this.before?.(evs)) {
          const head = evs.slice(0, c.at + 1), mid = copyView(this.stage.shown.peek());
          for (const e of head) { join(mid, b.view, e); apply(mid, e); }
          await this.stage.play(head, mid);
          if (this.#gone) return;
          await c.wait();
          if (this.#gone) return;
          evs = evs.slice(c.at + 1);
        }
        await this.stage.play(evs, b.view);
        this.#marks.set(b.view.turnNo, this.#log.mark());
        const l = this.stage.last.peek();
        // What the Monsters did stands there until somebody of ours or of the rivals acts again.
        if (l && l !== was) this.hurt.value = l.over ? hurts(l.evs, l.start) : [];
        else if (this.hurt.peek().length && b.evs.some((e) => e.t === 'act.start' && b.view.units[e.u as number]?.side === 0)) this.hurt.value = [];
      }
    } catch (x) { console.error('These events could not be shown.', x); this.stage.shown.value = this.s.view.peek(); this.stage.playing.value = false; } finally { this.#running = false; }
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
  /** Goes on at once to the end of a battle that the player's Heroes have no more part in. Should one of them stand again, it stops there. */
  toEnd(): void { this.#rush = true; this.stage.skip(); const a = this.play.ask.peek(); if (a) void this.#arrive(a); }
  async #arrive(a: Ask | null): Promise<void> {
    if (this.#rush) { if (!this.out.peek()) this.#rush = false; else if (a && this.s.submit(this.s.q.fallback(a), true) === null) { batch(() => { this.play.clear(); this.play.ask.value = null; }); return; } }
    if (a && this.#rest) { const d = this.s.view.peek().phase === 'setup' ? this.s.q.suggest?.(a) : null; if (d && this.s.submit(d) === null) return; this.#rest = false; }
    if (a?.point === 'react' || a?.point === 'luck') {
      const o = this.ordersOf(a.u), q = this.s.q;
      let d: Decision | null = null;
      if (a.point === 'react') { const x = (await q.react?.(a)) ?? null; this.react.value = x ?? q.whole?.(a) ?? null; d = idle(a, this.react.peek()) || gift(o.react, a, this.react.peek()) ? { n: a.n, pick: ['no'] } : autoReact(o.react, a, x); } else { const x = (await q.luck?.(a)) ?? null; this.luck.value = x; d = autoLuck(o.luck, a, x); }
      if (this.#gone || this.s.ask.peek() !== a) return;
      if (d && this.s.submit(d, true) === null) return;
    }
    // Who rolls Initiative while the Party Leader is gone: the highest INT and SPI together, and at equal sums the highest DEX, which breaks a tie (3.2). No other answer can be better, so it is no question.
    if (a?.point === 'units' && /rolls Initiative/.test(a.title)) {
      const v = this.s.view.peek(), n = (o: { u?: Uid }): number => { if (o.u === undefined) return -99; const u = v.units[o.u]; return ability(v, u, 'INT') + ability(v, u, 'SPI') + ability(v, u, 'DEX') / 100; }, top = a.options.filter((o) => !o.no).sort((x, y) => n(y) - n(x))[0];
      if (top && this.s.submit({ n: a.n, pick: [top.id] }, true) === null) return;
    }
    // Movement that a rule offers where no square is open to it: to stay is the only answer.
    // The rule may ask first whether they would, and only then for the way: its first question has no square to go to either.
    const way = a && !a.domain && a.point === 'pick' && a.options.some((o) => o.id === 'yes') ? this.s.q.foresee?.(a) ?? a : a;
    if (a && way?.domain === 'path' && a.options.some((o) => o.id === 'no') && this.s.q.askMoves?.(way)?.cost.every((c) => c <= 0) && this.s.submit(way === a ? this.s.q.fallback(a) : { n: a.n, pick: ['no'] }, true) === null) return;
    // Against nobody it does not matter which party acts first.
    if (a?.point === 'initiative.order' && this.lone.peek() && this.s.submit(this.s.q.fallback(a), true) === null) return;
    // With nobody left on the battlefield, neither who acts first nor anything else about Initiative can matter to the player.
    if (a && this.out.peek() && (a.point === 'initiative.order' || /Initiative/.test(a.title)) && this.s.submit(this.s.q.fallback(a), true) === null) return;
    // One more damage once a round, for nothing (2652): whoever asks about every Reaction is asked about this as well, and nobody else.
    if (a?.point === 'pick' && /^Combat Assessment\b/.test(a.title) && a.options.some((o) => o.id === 'yes' && !o.no && !o.cost) && this.ordersOf(a.u).react.mode !== 'ask' && this.s.submit({ n: a.n, pick: ['yes'] }, true) === null) return;
    // Two short Shifts that one's own rules offer at the same moment, such as Elven Grace and Camouflage: each is asked for by itself, with the squares on the map, and which comes first makes no difference to either.
    if (a?.point === 'order' && a.options.length > 1 && a.options.every((o) => o.u === a.options[0].u && strolls().has(o.label)) && this.s.submit({ n: a.n, pick: [a.options[0].id] }, true) === null) return;
    // Aggressive asks whether, toward whom, and where to. Whoever is asked toward whom can still stay in the end, so that the first question is none.
    if (a?.point === 'pick' && /^Aggressive\b/.test(a.title) && a.options.some((o) => o.id === 'yes' && !o.no && !o.cost) && this.s.q.follows?.(a)?.point === 'units' && this.s.submit({ n: a.n, pick: ['yes'] }, true) === null) return;
    this.play.arrive(a);
    if (!this.play.ask.peek() || this.play.ask.peek()!.n !== a?.n) return;
    this.frame();
  }
  /** Brings what the question is about into view. `gentle`: only the room for the map has changed, so nothing that the player has moved or chosen moves. */
  frame(gentle = false): void {
    const a = this.play.ask.peek(), b = this.board;
    if (!a || !b || (gentle && this.play.held.peek())) return;
    const v = this.stage.shown.peek(), src = v.srcs.find((x) => x.id === Number(a.ctx.sid)) ?? this.s.view.peek().srcs.find((x) => x.id === Number(a.ctx.sid)), squares = a.options.flatMap((o) => (o.sq !== undefined ? [o.sq] : []));
    if (a.point === 'act' || a.domain === 'path') b.look({ gentle, units: [a.u], move: true });
    // An edge or a marker of the setup is chosen from the whole map.
    else if (v.phase === 'setup' && a.point === 'setup' && squares.length) b.look({ gentle, squares, whole: true });
    else if (squares.length) b.look({ gentle, squares, units: a.u >= 0 ? [a.u] : [] });
    else if (a.point === 'react' || a.point === 'luck') { const real = (l: unknown[]): Uid[] => [...new Set(l)].filter((u): u is Uid => typeof u === 'number' && u >= 0 && v.units[u]?.at === 'in'), core = real([src?.by ?? a.ctx.by, a.ctx.u, a.ctx.mover, ...(src?.tg ?? [])]); b.look({ gentle, units: real([a.u, ...core, ...a.options.map((o) => o.u)]), core: core.length > 1 ? core : real([a.u, ...core]) }); }
    else { const units = a.options.flatMap((o) => (o.u !== undefined && o.u >= 0 ? [o.u] : a.point === 'activate' && /^\d+$/.test(o.id) ? [Number(o.id)] : [])); if (units.length) b.look({ gentle, units }); else if (a.u >= 0) b.look({ gentle, units: [a.u] }); }
  }
  #follow(e: Ev, v: State): void {
    if (e.t === 'wake') for (const u of (e.units ?? []) as Uid[]) this.#speak(v.units[u]?.mon?.m);
    if (e.t === 'phase' && e.k === 'monster') { const m = v.units.find((u) => u.mon && u.at === 'in' && v.groups.find((g) => g.n === u.group)?.awake && !this.#seen.has(u.mon.m)); if (m) this.#speak(m.mon!.m); }
    if (e.t === 'weather') this.#speak(/^wea\./.test(String(e.id)) ? String(e.id) : e.ent);
    // A Boss or a Group that comes later is spoken of when it stands on the map.
    if (e.t === 'reinforce' && e.ok !== false) { this.#speak(e.ent); for (const x of v.groups.find((g) => g.n === Number(e.n))?.units ?? []) this.#speak(v.units[x]?.mon?.m); }
  }
  /** For the tests: one event as the stage would show it. */
  hear(e: Ev, v: State): void { this.#follow(e, v); }
  /** The book's own words, once for each kind. */
  #speak(id: string | undefined): void {
    if (!id || this.#seen.has(id) || !settings.peek().voice) return;
    this.#seen.add(id);
    const x = entry(id), t = x && (flavourOf(x.e) ?? (x.e.id.startsWith('wea.') ? (x.e as { effect?: string }).effect?.replace(/\*\*/g, '') : undefined));
    if (!x || !t) return;
    this.#log.voice(x.e.id, x.e.name, t);
    this.lines.value = this.#log.lines;
    this.voice.value = { ent: x.e.id, name: x.e.name, text: t };
  }

  /** In the teaching game every Reaction is asked about, because the book teaches them there (A.8). */
  ordersOf(u: Uid): Orders { const usual = settings.peek().orders ?? ORDERS; return this.orders.peek().get(u) ?? (this.s.view.peek().rules.id === 'learn' ? { ...usual, react: { ...usual.react, mode: 'ask' } } : usual); }
  setOrders(u: Uid, o: Orders): void { this.orders.value = new Map([...this.orders.peek(), [u, o]]); }
  undo(): void { if (this.s.canUndo.peek()) { this.stage.skip(); this.s.undo(); } else if (!this.stage.playing.peek() && this.play.ask.peek()) this.play.said.value = this.s.view.peek().turnNo ? SETTLED : 'There is nothing to undo yet.'; }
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
