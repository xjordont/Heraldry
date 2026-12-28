// The player's side of one question: what is chosen so far, what that would do, and when it can be confirmed. It knows no rule.
// Every legal answer, reason, and chance comes from the session. No page is needed, so tests drive it directly.
import { batch, computed, signal, type ReadonlySignal } from '@preact/signals';
import type { ActionButton, MoveMap, Need, PathInfo, Preview, Targets } from '../engine/api.ts';
import { distHalf } from '../engine/geom.ts';
import { T_BLOCKING } from '../engine/types.ts';
import type { ActionDecl, Ask, Choice, Decision, Sel, Sq, State, Uid } from '../engine/types.ts';
import { walkUpTo, type Approach, type Marks, type Session } from './session.ts';

export interface Plan {
  act: ActionDecl;
  /** Null when legal, otherwise the engine's reason. */
  no: string | null;
  pre: Preview;
}
export const DIRS: readonly [dx: number, dy: number, name: string][] = [[-1, -1, 'north-west'], [0, -1, 'north'], [1, -1, 'north-east'], [-1, 0, 'west'], [1, 0, 'east'], [-1, 1, 'south-west'], [0, 1, 'south'], [1, 1, 'south-east']];
const none: Preview = { cells: [], hits: [], odds: [], notes: [], reactions: [] };
/** What is chosen for the need on the table. `ids` answers a `pick`. */
type Part = Sel & { ids?: string[] };
const toggled = (now: readonly number[], v: number, max: number): number[] => (now.includes(v) ? now.filter((x) => x !== v) : max === 1 ? [v] : now.length < max ? [...now, v] : [...now]);

export class Play {
  readonly s: Session;
  /** The question on the table: the session's, once the events before it have been shown. */
  readonly ask = signal<Ask | null>(null);
  readonly button = signal<ActionButton | null>(null);
  readonly opts = signal<string[]>([]);
  /** Finished choices, one Sel for each target specification, and the needs that they answered, in order. */
  readonly sels = signal<Sel[]>([]);
  readonly past = signal<{ sels: Sel[]; opts: string[]; part: Part }[]>([]);
  readonly part = signal<Part>({});
  readonly via = signal<Sq[]>([]);
  readonly to = signal<Sq>(-1);
  readonly far = signal<{ u: Uid; a: Approach } | null>(null);
  /** Combatant whose card is open. */
  readonly shown = signal<Uid>(-1);
  /** Ids chosen for a question that lists its options. */
  readonly chosen = signal<string[]>([]);
  /** Why the last thing did not work, in the engine's words. */
  readonly said = signal<string | null>(null);
  /** A second tap on the same thing confirms. Off: only the button does. */
  readonly twice: ReadonlySignal<boolean>;
  #next: { u: Uid; button: string; target: Uid; at: Sq } | null = null;
  /** The question on the table is the one that a 'yes' leads to, and the session still asks the first (session.ts, foresee). */
  readonly ahead = signal<Ask | null>(null);
  #then: { title: string; d: Decision } | null = null;
  /** What a tap wanted when the Move on the table leads only to it, or toward it. */
  readonly aimed = signal<{ name: string; beside: boolean } | null>(null);

  constructor(s: Session, twice: ReadonlySignal<boolean> = signal(true)) { this.s = s; this.twice = twice; }

  get view(): State { return this.s.view.value; }
  readonly acting = computed(() => { const a = this.ask.value; return a?.point === 'act' && a.u >= 0 ? a.u : -1; });
  readonly buttons = computed<ActionButton[]>(() => (this.acting.value < 0 ? [] : (void this.s.view.value, this.s.q.actions(this.acting.value).filter((b) => !b.no || !/lockpicks.*door/.test(b.id) || this.view.map.features.some((f) => f.sem?.includes('door'))))));
  /** Legal answers to the need on the table, which is `targets.need`. */
  readonly targets = computed<Targets | null>(() => {
    const a = this.ask.value, b = this.button.value;
    if (a?.domain === 'sel') return this.s.q.selects?.(a, this.sels.value) ?? null;
    return b && this.acting.value >= 0 ? this.s.q.targets(this.acting.value, b.id, this.sels.value, this.opts.value) : null;
  });
  readonly need = computed<Need | null>(() => this.targets.value?.need ?? null);
  /** Of targets that are named one after another, such as those of three damage instances: who has been named, how many there have to be, and whether one may be named twice. */
  readonly tally = computed<{ who: Uid[]; of: number; twice: boolean } | null>(() => {
    const n = this.need.value, t = this.targets.value, a = this.ask.value, b = this.button.value;
    if (!n?.of || n.max !== 1 || !t || !a) return null;
    const past = this.sels.value.flatMap((x) => x.u ?? []), one = t.units.find((x) => !x.no), sel = one && [{ u: [one.u] }];
    // Before the first of them has been named, the engine is asked what would follow.
    const next = past.length || !sel ? t : a.domain === 'sel' ? this.s.q.selects?.(a, sel) : b && this.s.q.targets(this.acting.value, b.id, sel, this.opts.value);
    return { who: [...past, ...(this.part.value.u ?? [])], of: n.of, twice: !!next?.units.some((x) => !x.no && (past.length ? past.includes(x.u) : x.u === one?.u)) };
  });
  /** Set while a path is being chosen: by the Move button, by a question for a path, or before anything is chosen. */
  readonly walk = computed<{ u: Uid; mode: MoveMap['mode'] } | null>(() => {
    const a = this.ask.value, b = this.button.value;
    if (a?.domain === 'path') return { u: a.u, mode: (a.ctx.mode as MoveMap['mode']) ?? 'walk' };
    if (this.acting.value < 0) return null;
    const m = b ? (this.need.value?.k === 'path' ? b : undefined) : this.buttons.value.find((x) => x.group === 'move' && !x.no && x.need[0]?.k === 'path');
    return m ? { u: a!.u, mode: m.id === 'shift' ? 'shift' : ((m.id.split(':')[1] as MoveMap['mode'] | undefined) ?? 'walk') } : null;
  });
  /** The path that is chosen goes on over the edge: the Hero leaves the battlefield. */
  readonly leaving = computed(() => /^leave\b/.test(this.button.value?.id ?? ''));
  /** The way off the battlefield that goes with the Move on the table: its button, when leaving from the chosen square is legal. */
  readonly off = computed<ActionButton | null>(() => {
    const w = this.walk.value, to = this.to.value;
    if (!w || to < 0 || this.leaving.value || this.far.value || this.acting.value < 0) return null;
    const b = this.buttons.value.find((x) => x.id === (w.mode === 'walk' ? 'leave' : `leave:${w.mode}`) && !x.no);
    return b && this.s.q.targets(this.acting.value, b.id, [], []).squares.includes(to) ? b : null;
  });
  readonly reach = computed<MoveMap | null>(() => { const w = this.walk.value; 
    if (!w) return null;
    void this.s.view.value;
    const a = this.ask.value;
    if (a?.domain !== 'path') return this.s.q.moves(w.u, w.mode);
    if (this.s.q.askMoves) return this.s.q.askMoves(a);
    // A question about a short Move lets nobody go further than it says. Its limit counts in half inches, as every length in the engine does.
    const m = this.s.q.moves(w.u, w.mode), max = typeof a.ctx.max === 'number' ? Math.min(a.ctx.max, m.max) : m.max;
    return { ...m, max, cost: m.cost.map((c) => (c > max ? -1 : c)) };
  });
  readonly path = computed<PathInfo | null>(() => {
    const w = this.walk.value, a = this.ask.value, to = this.to.value;
    if (!w || to < 0) return null;
    if (a?.domain !== 'path') return this.s.q.path(w.u, w.mode, to, this.via.value);
    if (this.s.q.askPath) return this.s.q.askPath(a, to, this.via.value);
    const p = this.s.q.path(w.u, w.mode, to, this.via.value);
    return p && p.cost <= this.reach.value!.max ? p : null;
  });

  /** Is the need on the table answered? */
  readonly filled = computed(() => {
    const n = this.need.value, p = this.part.value;
    if (!n) return true;
    switch (n.k) {
      case 'path': return !!this.path.value || (this.leaving.value && this.to.value >= 0);
      case 'area': return p.at !== undefined;
      case 'dir': return p.dir !== undefined;
      case 'pick': return (p.ids?.length ?? 0) >= Math.max(1, n.min);
      default: return ((n.k === 'unit' ? p.u : n.k === 'square' ? p.sq : p.o)?.length ?? 0) >= n.min;
    }
  });
  /** Everything chosen so far, with the answer on the table. */
  #merged(): { sels: Sel[]; opts: string[] } {
    const n = this.need.value, { ids, ...p } = this.part.value, sels = this.sels.value.slice();
    if (!n) return { sels, opts: this.opts.value };
    if (n.k === 'pick') return { sels, opts: [...this.opts.value, ...(ids ?? [])] };
    while (sels.length <= n.i) sels.push({});
    sels[n.i] = { ...sels[n.i], ...(n.k === 'unit' ? { u: p.u ?? [] } : n.k === 'square' ? { sq: p.sq ?? [] } : n.k === 'object' || n.k === 'item' ? { o: p.o ?? [] } : p) };
    return { sels, opts: this.opts.value };
  }
  /** The need is answered, and another one follows. */
  readonly more = computed(() => {
    const a = this.ask.value, b = this.button.value;
    if (!this.need.value || !this.filled.value || this.need.value.k === 'path') return false;
    const m = this.#merged();
    return !!(a?.domain === 'sel' ? this.s.q.selects?.(a, m.sels) : b && this.s.q.targets(this.acting.value, b.id, m.sels, m.opts))?.need;
  });
  /** The whole action, once nothing is missing. */
  readonly plan = computed<Plan | null>(() => {
    const a = this.ask.value, b = this.button.value;
    if (!a) return null;
    const make = (act: ActionDecl): Plan => { const no = this.ahead.value ? null : this.s.q.check({ n: a.n, act }); return { act, no, pre: act.k === 'sel' ? none : this.s.q.preview(a.u, act) }; };
    const p = this.path.value, w = this.walk.value;
    if (this.far.value) return make(this.#walkAct(this.far.value.a.mode, this.far.value.a.path));
    // Whoever leaves may stand on the edge already: then there is no path, and the engine still names the exit.
    if (w && this.leaving.value) return this.to.value >= 0 ? make(this.s.q.declare(a.u, b!.id, [{ sq: [this.to.value, ...this.via.value] }], this.opts.value)) : null;
    if (w) return p ? make(this.#walkAct(w.mode, p)) : null;
    if ((!b && a.domain !== 'sel') || !this.filled.value || this.more.value) return null;
    const m = this.#merged();
    return make(b ? this.s.q.declare(a.u, b.id, m.sels, m.opts) : { k: 'sel', sel: m.sels });
  });
  #walkAct(mode: MoveMap['mode'], p: PathInfo): ActionDecl { return mode === 'shift' ? { k: 'shift', path: p.path } : { k: 'move', mode, path: p.path }; }
  /** The answer to a question with listed options, when it can be given. */
  readonly pick = computed<Decision | null>(() => {
    const a = this.ask.value, c = this.chosen.value;
    if (!a || a.point === 'act' || !c.length) return null;
    return c.length >= (a.min ?? 1) && c.length <= Math.max(1, a.max ?? 1) ? { n: a.n, pick: c } : null;
  });
  readonly ready = computed(() => this.more.value || (this.plan.value ? !this.plan.value.no : !!this.pick.value));

  /** Something on the map is chosen, and waits for a second tap or the button. */
  readonly held = computed(() => { const x = this.part.value; return this.to.value >= 0 || !!this.far.value || x.at !== undefined || x.dir !== undefined || !!(x.u?.length || x.sq?.length || x.o?.length) || this.chosen.value.length > 0; });

  readonly marks = computed<Marks>(() => {
    const a = this.ask.value, m: Marks = { shown: this.shown.value }, view = this.s.view.value;
    if (!a) return m;
    m.active = a.u >= 0 ? a.u : view.active;
    const p = this.path.value, plan = this.plan.value, t = this.targets.value, far = this.far.value, b = this.button.value;
    const units = new Map<Uid, NonNullable<Marks['units']>[number]['as']>();
    const leaving = this.leaving.value;
    if (this.walk.value && !far && !leaving) m.reach = this.reach.value ?? undefined;
    if (leaving && t) { m.squares = t.squares; m.exits = [{ cells: t.squares, label: p ? '' : 'Leave here' }]; if (this.to.value >= 0 && !p) m.area = [this.to.value]; }
    const route = far?.a.path ?? p;
    if (route && a.u >= 0) m.path = { path: route.path, from: view.units[a.u].sq, cost: route.cost, provokes: route.provokes, wakes: route.wakes, bad: this.s.q.risky?.(a.u, route) };
    // The way out for whoever carries the prize, the edges while Heroes are placed, and how far the chosen attack reaches.
    if (a.point === 'act' && a.u >= 0 && !leaving) { const x = this.s.q.exits?.(a.u); if (x?.length) m.exits = x; }
    if (a.point === 'deploy' || a.point === 'setup') { const z = a.ctx.zones as string[] | undefined; m.deploy = Array.isArray(z) ? { both: z.flatMap((k) => view.map.zones[k] ?? []) } : this.s.q.zones?.() ?? undefined; }
    if (b && a.u >= 0 && b.group === 'fight' && this.need.value?.k === 'unit') m.range = this.s.q.range?.(a.u, b.id) ?? undefined;
    if (t && this.need.value?.k !== 'path') {
      for (const x of t.units) units.set(x.u, x.no ? 'no' : x.cover ? 'cover' : 'legal');
      if (t.squares.length) m.squares = this.need.value?.k === 'dir' ? this.#sides(t.squares) : t.squares;
      if (t.objects.length) m.objects = t.objects.map((o) => ({ o, chosen: this.part.value.o?.includes(o) }));
    } else if (a.point !== 'act' && !a.domain) {
      for (const o of a.options) { const u = unitOf(a, o); if (u >= 0 && !(o.no && a.point === 'activate')) units.set(u, o.no ? 'no' : this.chosen.value.includes(o.id) ? 'chosen' : 'legal'); }
      const q = a.options.filter((o) => o.sq !== undefined && !o.no).map((o) => o.sq!), at = a.options.filter((o) => o.sq !== undefined && this.chosen.value.includes(o.id)).map((o) => o.sq!);
      // An edge is a whole zone, and not the one square that stands for it.
      if (a.options.some((o) => this.#zone(o))) { const mine = a.options.flatMap((o) => (this.chosen.value.includes(o.id) ? this.#zone(o) ?? [] : [])); if (mine.length) m.deploy = { yours: mine }; return m; }
      if (q.length) m.squares = q;
      // A piece of terrain shows all that it would cover, from the corner that was chosen (11107).
      const shape = a.ctx.shape as [number, number][] | undefined;
      // A marker shows all the ground that it would take, and the map what those before it have taken.
      if (at.length) m.area = shape ? at.flatMap((sq) => shape.map(([x, y]) => sq + y * view.map.w + x)) : at.flatMap((sq) => this.s.q.ground?.(a, sq) ?? [sq]);
      if (a.point === 'setup' && (a.ctx.k === 'sec' || a.ctx.k === 'group')) { const l = this.s.q.taken?.() ?? []; if (l.length) m.shut = l; }
      if (at.length > 1) m.words = at.map((sq, i) => ({ sq, text: String(i + 1) }));
    }
    for (const x of this.sels.value) for (const u of x.u ?? []) units.set(u, 'chosen');
    for (const u of this.part.value.u ?? []) units.set(u, 'chosen');
    if (far) units.set(far.u, 'chosen');
    if (plan) {
      if (plan.pre.cells.length) { m.area = plan.pre.cells; m.loose = this.part.value.at !== undefined || this.part.value.dir !== undefined; }
      if (!route) for (const u of plan.pre.hits) if (units.get(u) !== 'chosen') units.set(u, 'hit');
      const only = plan.pre.odds.length === 1 && plan.act.k === 'attack' ? plan.pre.odds[0] : null;
      if (only) m.line = { from: a.u, to: only.u, cover: only.cover };
    } else if (this.part.value.at !== undefined || this.need.value?.k === 'dir') {
      const at = this.part.value.at ?? this.sels.value[this.need.value!.i]?.at;
      m.loose = true;
      m.area = (b && this.s.q.area?.(a.u, b.id, this.#merged().sels, this.opts.value)) || (at === undefined ? undefined : [at]);
    } else if (this.part.value.sq?.length) { m.area = this.part.value.sq; if (m.area.length > 1) m.words = m.area.map((sq, i) => ({ sq, text: String(i + 1) })); }
    if (units.size) m.units = [...units].map(([u, as]) => ({ u, as }));
    return m;
  });

  /** The squares of a zone of the map, when an option stands for one, such as an edge to start from. */
  #zone(o: Choice): readonly Sq[] | undefined { const a = this.ask.value; return a?.point === 'setup' && Array.isArray(a.ctx.zones) && (a.ctx.zones as string[]).includes(o.id) ? this.view.map.zones[o.id] : undefined; }

  /* ------------------------------------------------------------- choosing */

  clear(): void { batch(() => { this.button.value = null; this.opts.value = []; this.sels.value = []; this.past.value = []; this.part.value = {}; this.via.value = []; this.to.value = -1; this.far.value = null; this.said.value = null; this.chosen.value = []; this.aimed.value = null; }); }
  /** A new question arrives. The second half of "move there and attack" goes on only if nothing changed on the way. */
  arrive(a: Ask | null): void {
    const n = this.#next, then = this.#then;
    this.#next = null; this.#then = null;
    // The answer to the second of two questions was given with the first.
    if (a && then && a.title === then.title && this.s.submit({ ...then.d, n: a.n }) === null) { batch(() => { this.clear(); this.ask.value = null; this.ahead.value = null; }); return; }
    const next = (a && this.s.q.foresee?.(a)) ?? null;
    batch(() => { this.clear(); this.ahead.value = next && a; this.ask.value = next && a ? { ...next, n: a.n, title: next.title.startsWith(a.title) ? next.title : `${a.title}: ${next.title}`, options: [{ id: 'no', label: 'No' }, ...next.options.filter((o) => o.id !== 'no')] } : a; });
    if (!a || next || !n || a.point !== 'act' || a.u !== n.u || this.view.units[n.u].sq !== n.at) return;
    const b = this.buttons.value.find((x) => x.id === n.button);
    if (!b || b.no) { this.said.value = b?.no ?? null; return; }
    const t = this.s.q.targets(n.u, b.id, [], []).units.find((x) => x.u === n.target);
    if (!t || t.no) { this.said.value = t?.no ?? null; return; }
    this.#send({ n: a.n, act: this.s.q.declare(n.u, b.id, [{ u: [n.target] }], []) });
  }
  press(b: ActionButton): void {
    if (b.no) { this.said.value = b.no; return; }
    if (this.button.value?.id === b.id) { this.clear(); return; }
    batch(() => { this.clear(); this.button.value = b; });
    this.#obvious();
  }
  /** Harmful, and nobody can be chosen but the one who acts and allies. */
  spares(t: Targets | null | undefined): boolean { const l = t?.units.filter((x) => !x.no) ?? [], me = this.view.units[this.acting.value]; return !!t?.harms && !!me && l.length > 0 && l.every((x) => this.view.units[x.u].side === me.side); }
  /** The buttons of which that is true now: they are legal, and yet nothing that a player waits for. */
  readonly vain = computed<ReadonlySet<string>>(() => { const u = this.acting.value; return new Set(u < 0 ? [] : this.buttons.value.filter((b) => !b.no && b.need[0]?.k === 'unit' && this.spares(this.s.q.targets(u, b.id, [], []))).map((b) => b.id)); });
  /** One legal answer: take it, and go straight on to the preview. Never harm for one's own side, nor help for somebody who has nothing of it while others are out of reach: whoever plays has to see that first. */
  #obvious(): void {
    const t = this.targets.value, n = t?.need;
    if (t && this.leaving.value) { const own = this.view.units[this.acting.value].sq; const c = this.s.q.moves(this.acting.value, 'walk').cost, near = [...t.squares].filter((q) => c[q] > 0).sort((x, y) => c[x] - c[y])[0] ?? t.squares[0]; if (t.squares.includes(own)) this.to.value = own; else if (near !== undefined) this.to.value = near; return; }
    if (!t || !n || n.min !== 1 || n.max !== 1) return;
    const units = t.units.filter((x) => !x.no);
    if (n.k === 'unit' && units.length === 1 && !this.spares(t)) { this.part.value = { u: [units[0].u] }; if (t.units.length > 1 && this.plan.value?.pre.waste) this.part.value = {}; }
    else if (n.k === 'object' && t.objects.length === 1) this.part.value = { o: [t.objects[0]] };
  }
  option(id: string): void {
    const b = this.button.value, o = b?.opts?.find((x) => x.id === id);
    if (o?.no) { this.said.value = o.no; return; }
    // Options of one family ('emp:1', 'emp:2', 'type:fire') replace each other.
    const kin = (x: string): boolean => id.includes(':') && x.split(':')[0] === id.split(':')[0];
    batch(() => { this.opts.value = this.opts.value.includes(id) ? this.opts.value.filter((x) => x !== id) : [...this.opts.value.filter((x) => !kin(x)), id]; this.sels.value = []; this.past.value = []; const k = this.need.value?.k; if (k !== 'unit') this.part.value = {}; });
  }
  choose(c: Choice): void {
    if (c.no) { this.said.value = c.no; return; }
    const a = this.ask.value!, max = a.max ?? 1, now = this.chosen.value;
    this.said.value = null;
    if (max <= 1) { if (now[0] === c.id) { if (this.twice.value) this.confirm(); } else this.chosen.value = [c.id]; return; }
    this.chosen.value = now.includes(c.id) ? now.filter((x) => x !== c.id) : now.length < max ? [...now, c.id] : now;
  }
  /** Answers at once, without a second tap: for questions whose buttons already say everything. */
  answer(id: string): void { const a = this.ask.value; if (a) this.#send({ n: a.n, pick: [id] }); }

  unit(u: Uid): void {
    const a = this.ask.value, name = this.view.units[u].name;
    this.said.value = null;
    if (!a) { this.shown.value = u; return; }
    if (a.point !== 'act' && !a.domain) {
      const c = a.options.find((o) => unitOf(a, o) === u);
      if (c) { if (a.point === 'activate') this.shown.value = -1; this.choose(c); } else this.shown.value = u;
      return;
    }
    if (this.leaving.value) { this.square(this.view.units[u].sq); return; }
    // Somebody fallen on something worth taking hides it: a tap there means the thing, when the one who acts can reach it, or can walk to it.
    if (a.point === 'act' && !this.button.value && !this.far.value && u !== a.u && this.view.units[u].hp <= 0) {
      const sq = this.view.units[u].sq, o = this.view.objs.find((x) => !x.gone && x.held < 0 && !!x.acts?.length && (x.sq === sq || x.cells?.includes(sq)));
      if (o && this.aimed.value?.name === o.name && this.path.value) { if (this.twice.value) this.confirm(); return; }
      if (this.#thing(sq) || (o && this.#toward(sq))) return;
      if (o && this.view.units[u].side === this.view.units[a.u].side) { batch(() => { this.shown.value = u; this.said.value = `The ${o.name} lies in the same square as ${name}, and is out of reach for now.`; }); return; }
    }
    // Whoever stands at the way out, and has a reason to go, leaves by a tap on their own piece.
    if (u === a.u && a.point === 'act' && !this.button.value && this.s.q.exits?.(u)?.length) {
      const b = this.buttons.value.find((x) => x.id === 'leave' && !x.no);
      if (b && this.s.q.targets(u, b.id, [], []).squares.includes(this.view.units[u].sq)) { this.press(b); return; }
    }
    const n = this.need.value, t = this.targets.value;
    if (n?.k === 'unit') {
      const x = t!.units.find((y) => y.u === u);
      if (!x || x.no) { this.said.value = x?.no ?? `${name} is not a legal target.`; return; }
      if (n.max === 1 && this.part.value.u?.[0] === u) { if (this.twice.value) this.confirm(); return; }
      this.part.value = { u: toggled(this.part.value.u ?? [], u, n.max) };
      if (n.max === 1 && this.more.value) this.confirm();
      return;
    }
    if (n && n.k !== 'path' && n.k !== 'pick' && n.k !== 'item') { this.square(this.view.units[u].sq); return; }
    if (this.button.value || a.point !== 'act' || u === a.u || this.view.units[u].side === this.view.units[a.u].side) { this.shown.value = u; return; }
    if (this.far.value?.u === u) { if (this.twice.value) this.confirm(); return; }
    // Nothing chosen yet: the best attack that reaches, or the way there.
    let best: { b: ActionButton; avg: number } | null = null, why: string | null = null, with1: ActionButton | null = null;
    for (const b of this.buttons.value) {
      if (!/^(attack|nat)\b/.test(b.id) || b.need.length !== 1 || b.need[0].k !== 'unit') continue;
      const x = b.no ? undefined : this.s.q.targets(a.u, b.id, [], []).units.find((y) => y.u === u);
      if (b.no || !x || x.no) { if (why === null) { why = b.no ?? x?.no ?? null; with1 = b.no ? null : b; } continue; }
      const avg = this.s.q.preview(a.u, this.s.q.declare(a.u, b.id, [{ u: [u] }], [])).odds.find((o) => o.u === u)?.avg ?? 0;
      if (!best || avg > best.avg) best = { b, avg };
    }
    // Without a weapon that reaches, a Power that does. Nothing is cast before the player has seen what it would do.
    let spell: { b: ActionButton; avg: number } | null = null;
    if (!best) for (const b of this.buttons.value) {
      if (b.group !== 'power' || b.no || b.need.length !== 1 || b.need[0].k !== 'unit') continue;
      const x = this.s.q.targets(a.u, b.id, [], []).units.find((y) => y.u === u);
      if (!x || x.no) { if (x?.no) { why = x.no; with1 = b; } continue; }
      const pre = this.s.q.preview(a.u, this.s.q.declare(a.u, b.id, [{ u: [u] }], [])), avg = (pre.odds.find((o) => o.u === u)?.avg ?? 0) * (pre.check ?? 1);
      if (avg > 0 && (!spell || avg > spell.avg)) spell = { b, avg };
    }
    const far = best ? null : this.s.q.approach ? this.s.q.approach(a.u, u) : walkUpTo(this.s.q, this.view, a.u, u);
    if (spell && (!far?.odds || spell.avg > far.odds.avg)) best = spell;
    batch(() => {
      this.clear();
      if (best) { this.button.value = best.b; this.part.value = { u: [u] }; } else if (far) this.far.value = { u, a: far };
      else { this.shown.value = u; this.said.value = !why || /^(Out of range|No enemy is within reach|No enemy is in range and in sight)\.$/.test(why) ? `${name} is out of reach: ${this.view.units[a.u].name} cannot attack them from here, nor after one Move.` : with1 && !why.includes(name) ? `${this.view.units[a.u].name} cannot attack ${name} from here, nor after one Move. ${with1.label}: ${why}${/in the way|Line of Sight/.test(why) ? ' Move to where the way to them is clear, or choose another enemy.' : ''}` : why; }
    });
  }
  /** A tap on a square. True when it was used for something. */
  square(sq: Sq): boolean {
    const a = this.ask.value;
    if (!a) return false;
    this.said.value = null;
    if (a.point !== 'act' && !a.domain) { const c = a.options.find((o) => o.sq === sq) ?? a.options.find((o) => this.#zone(o)?.includes(sq)); if (c) this.choose(c); else if (a.point === 'deploy') this.said.value = 'You cannot place anybody there. Your start is the grey area with the thick border.'; else if (a.options.some((o) => o.sq !== undefined)) this.said.value = 'That square cannot be chosen. Choose one of the marked squares.'; return !!c; }
    if (this.leaving.value) {
      if (this.to.value === sq) { if (this.twice.value) this.confirm(); return true; }
      if (!this.targets.value?.squares.includes(sq)) { this.said.value = 'Nobody can leave the battlefield from that square now. Choose one of the marked squares.'; return false; }
      batch(() => { this.shown.value = -1; this.via.value = []; this.to.value = sq; });
      return true;
    }
    if (a.point === 'act' && !this.button.value && this.to.value < 0 && this.#thing(sq)) return true;
    if (this.walk.value) {
      if (this.to.value === sq && !this.far.value) { if (this.path.value && this.twice.value) this.confirm(); return true; }
      batch(() => { this.far.value = null; this.shown.value = -1; this.to.value = sq; this.aimed.value = null; });
      if (!this.path.value) { batch(() => { this.via.value = []; this.to.value = sq; }); }
      if (!this.path.value) { this.to.value = -1; if (this.#toward(sq)) return true; this.said.value = a.domain === 'path' ? `That square is not legal here. ${this.bound() ?? 'Choose one of the marked squares'}.` : 'That square is out of reach.'; return false; }
      return true;
    }
    const n = this.need.value, t = this.targets.value;
    if (!n || !t) return false;
    if (n.k === 'dir') { const d = this.#aim(sq, t.squares, n.i); if (d < 0) return false; if (this.part.value.dir === d) { if (sq === d && this.twice.value) this.confirm(); } else this.part.value = { dir: d }; return true; }
    if (n.k !== 'square' && n.k !== 'area') return false;
    if (!t.squares.includes(sq)) { this.said.value = this.#whyNot(sq); return false; }
    if (n.k === 'area') { if (this.part.value.at === sq) { if (this.twice.value) this.confirm(); return true; } this.part.value = { at: sq, rot: this.part.value.rot }; if (this.part.value.rot === undefined) this.part.value = { at: sq }; } else {
      if (n.max === 1 && this.part.value.sq?.[0] === sq) { if (this.twice.value) this.confirm(); return true; }
      this.part.value = { sq: toggled(this.part.value.sq ?? [], sq, n.max) };
    }
    if (n.max === 1 && this.more.value && this.#follows() === 'dir') this.confirm();
    return true;
  }
  /** Why a square cannot be chosen: how far it is and how far one may go, or else what the engine says of it. */
  #whyNot(sq: Sq): string {
    const a = this.ask.value!, u = this.view.units[a.u], w = this.view.map.w, b = this.button.value, m = this.#merged(), t = this.targets.value!, away = (q: Sq): number => distHalf(w, u.sq, u.sz, q, 1);
    if (this.view.map.type[sq] === T_BLOCKING) return 'That square is Blocking Terrain.';
    const n = this.need.value!, no = b && this.s.q.check({ n: a.n, act: this.s.q.declare(a.u, b.id, [...m.sels.slice(0, n.i), n.k === 'area' ? { at: sq } : { sq: [sq] }], m.opts) }), vague = !no || /not legal|cannot start there|Choose a direction/i.test(no);
    // What the engine knows for certain comes before what the distances of the legal squares suggest.
    if (!vague && !/out of range/i.test(no)) return no;
    const most = Math.max(0, ...t.squares.map(away));
    if (u && t.squares.length && away(sq) > most) return `That square is out of range: it is ${away(sq) / 2}" away, and the farthest that can be chosen is ${most / 2}".`;
    return vague ? `${b?.label ?? 'This'} does not allow that square. The marked ones can be chosen.` : no;
  }
  /** Something to fetch lies there, out of reach for now: the Move that ends beside it, or as near as one Move comes. */
  #toward(sq: Sq): boolean {
    const o = this.ask.value?.point === 'act' ? this.view.objs.find((x) => !x.gone && x.held < 0 && !!x.acts?.length && (x.sq === sq || x.cells?.includes(sq))) : undefined, r = this.reach.value, w = this.view.map.w;
    if (!o || !r) return false;
    const spots = o.cells?.length ? o.cells : [o.sq], far = (q: Sq): number => Math.min(...spots.map((c) => { const x = Math.abs((q % w) - (c % w)), y = Math.abs(Math.floor(q / w) - Math.floor(c / w)); return Math.max(x, y) + Math.min(x, y) / 2; })), own = far(this.view.units[this.ask.value!.u].sq);
    let best = -1, score = Infinity;
    r.cost.forEach((c, q) => { if (c <= 0) return; const d = far(q), v = (d < 2 ? 0 : d) * 1000 + c; if (v < score) { score = v; best = q; } });
    if (best < 0 || far(best) >= own) return false;
    batch(() => { this.via.value = []; this.to.value = best; this.aimed.value = { name: o.name, beside: far(best) < 2 }; });
    if (this.path.value) return true;
    batch(() => { this.to.value = -1; this.aimed.value = null; });
    return false;
  }
  /** Something lies there that the one who acts can reach from here: offer to use it. */
  #thing(sq: Sq): boolean {
    const l = this.view.objs.filter((o) => !o.gone && o.held < 0 && (o.sq === sq || o.cells?.includes(sq))), of = (no: boolean): ActionButton | undefined => this.buttons.value.find((b) => !!b.no === no && l.some((o) => b.id.startsWith(`interact:${o.id}:`)));
    const b = l.length ? of(false) : undefined;
    if (b) { this.press(b); return true; }
    // Too far to touch is no refusal: the Move beside it comes next.
    const no = l.length && this.path.value === null && !((this.reach.value?.cost[sq] ?? -1) > 0) && l.every((o) => besideOf(this.view, this.acting.value, o)) ? of(true) : undefined;
    if (no) { const o = l.find((x) => no.id.startsWith(`interact:${x.id}:`)) ?? l[0]; this.said.value = `${o.name}: ${no.no}`; return true; }
    return false;
  }
  #follows(): Need['k'] | undefined { const a = this.ask.value, b = this.button.value, m = this.#merged(); return (a?.domain === 'sel' ? this.s.q.selects?.(a, m.sels) : b && this.s.q.targets(this.acting.value, b.id, m.sels, m.opts))?.need?.k; }
  /** A tap anywhere turns a cone or line towards it: the legal direction nearest to that angle. */
  #aim(sq: Sq, legal: Sq[], i: number): Sq {
    const w = this.view.map.w, u = this.view.units[this.ask.value!.u], at = this.sels.value[i]?.at ?? u.sq, cx = at % w, cy = Math.floor(at / w), dx = (sq % w) - cx, dy = Math.floor(sq / w) - cy;
    if (legal.includes(sq)) return sq;
    let best = -1, score = -2;
    for (const q of legal) { const x = (q % w) - cx, y = Math.floor(q / w) - cy, c = (x * dx + y * dy) / (Math.hypot(x, y) * Math.hypot(dx, dy) || 1); if (c > score) { score = c; best = q; } }
    return best;
  }
  /** The nearest square on each of the eight sides, and none once a side is chosen: they only say which way it can face. */
  #sides(legal: readonly Sq[]): Sq[] | undefined {
    if (this.part.value.dir !== undefined) return undefined;
    const w = this.view.map.w, u = this.view.units[this.ask.value!.u], at = this.sels.value[this.need.value!.i]?.at ?? u.sq, near = new Map<number, { q: Sq; d: number }>();
    for (const q of legal) { if (this.view.map.type[q] === T_BLOCKING) continue; const x = (q % w) - (at % w), y = Math.floor(q / w) - Math.floor(at / w), k = (Math.round((Math.atan2(y, x) / Math.PI) * 4) + 8) % 8, d = Math.max(Math.abs(x), Math.abs(y)) + Math.min(Math.abs(Math.abs(x) - Math.abs(y)), Math.abs(x), Math.abs(y)) / 10, had = near.get(k); if (!had || d < had.d) near.set(k, { q, d }); }
    return [...near.values()].map((x) => x.q);
  }
  /** What a square has to be for the Move that a question asks for: 'Choose a marked square, up to 2" away and nearer to Goblin 2'. */
  bound(): string | null {
    const c = this.ask.value?.ctx as { max?: number; toward?: Uid; away?: Uid } | undefined, name = (u: Uid | undefined): string | undefined => (u !== undefined && u >= 0 ? this.view.units[u]?.name : undefined), to = name(c?.toward), off = name(c?.away);
    const l = [...(typeof c?.max === 'number' ? [`up to ${c.max % 2 ? (c.max / 2).toFixed(1) : c.max / 2}" away`] : []), ...(to ? [`nearer to ${to}`] : []), ...(off ? [`farther from ${off}`] : [])];
    return l.length ? `Choose a marked square, ${l.join(' and ')}` : null;
  }
  object(o: number): void {
    const t = this.targets.value, n = this.need.value;
    if (n?.k === 'object' && t!.objects.includes(o)) { if (n.max === 1 && this.part.value.o?.[0] === o) { if (this.twice.value) this.confirm(); } else this.part.value = { o: toggled(this.part.value.o ?? [], o, n.max) }; return; }
    const x = this.view.objs.find((y) => y.id === o);
    if (x && x.sq >= 0) this.square(x.sq);
  }
  /** One of the listed answers of a `pick` or an `item` need. */
  pickOne(id: string, no?: string): void {
    const n = this.need.value;
    if (no || !n) { this.said.value = no ?? null; return; }
    if (n.k === 'item') { const i = Number(id); if (n.max === 1 && this.part.value.o?.[0] === i) { if (this.twice.value) this.confirm(); } else this.part.value = { o: toggled(this.part.value.o ?? [], i, n.max) }; return; }
    const now = this.part.value.ids ?? [];
    if (n.max === 1 && now[0] === id) { if (this.twice.value) this.confirm(); return; }
    this.part.value = { ids: now.includes(id) ? now.filter((x) => x !== id) : n.max === 1 ? [id] : now.length < n.max ? [...now, id] : now };
  }
  /** Turns a direction round to the next legal one, or an even rectangle about its origin. */
  turn(): void {
    const p = this.part.value, n = this.need.value, t = this.targets.value;
    if (n?.k === 'area' && p.at !== undefined) { this.part.value = { ...p, rot: ((p.rot ?? 0) + 1) % 4 }; return; }
    if (n?.k !== 'dir' || !t?.squares.length) return;
    const w = this.view.map.w, at = this.sels.value[n.i]?.at ?? this.view.units[this.ask.value!.u].sq, angle = (q: Sq): number => Math.atan2(Math.floor(q / w) - Math.floor(at / w), (q % w) - (at % w));
    const round = [...t.squares].sort((a, b) => angle(a) - angle(b)), i = p.dir === undefined ? -1 : round.indexOf(p.dir);
    this.part.value = { dir: round[(i + 1) % round.length] };
  }
  #step(sq: Sq, dx: number, dy: number): Sq { const { w, h } = this.view.map, x = (sq % w) + dx, y = Math.floor(sq / w) + dy; return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x; }
  /** The square that the arrows move. */
  readonly loose = computed<Sq>(() => { if (this.far.value) return -1; const p = this.part.value; return this.to.value >= 0 ? this.to.value : p.at ?? p.sq?.at(-1) ?? this.ask.value?.options.find((o) => o.id === this.chosen.value[0])?.sq ?? -1; });
  /** Moves the chosen square one step. */
  nudge(dx: number, dy: number): void {
    const now = this.loose.value, q = now < 0 ? -1 : this.#step(now, dx, dy);
    if (q < 0) return;
    this.said.value = null;
    if (this.leaving.value) { this.square(q); return; }
    if (this.to.value >= 0) { this.to.value = q; if (!this.path.value) { this.to.value = now; this.said.value = 'That square is out of reach.'; } return; }
    const legal = this.targets.value?.squares ?? this.ask.value?.options.flatMap((o) => (o.sq !== undefined && !o.no ? [o.sq] : [])) ?? [];
    if (!legal.includes(q)) { this.said.value = this.targets.value && this.need.value ? this.#whyNot(q) : 'That square cannot be chosen.'; return; }
    if (this.part.value.at !== undefined) this.part.value = { ...this.part.value, at: q };
    else if (this.part.value.sq) this.part.value = { sq: [...this.part.value.sq.slice(0, -1), q] };
    else this.square(q);
  }
  /** Keeps the chosen square as a point that the path has to pass, so that the player shapes the way. */
  /** The Move on the table goes on, off the battlefield. */
  leaveHere(): void {
    const b = this.off.value, to = this.to.value, via = this.via.value;
    if (b) batch(() => { this.clear(); this.button.value = b; this.to.value = to; this.via.value = via; });
  }
  bend(): void { if (this.to.value >= 0 && this.path.value && this.via.value.at(-1) !== this.to.value) this.via.value = [...this.via.value, this.to.value]; }

  /* ----------------------------------------------------------- answering */

  /** One step back. False when there is nothing to go back to here. */
  back(): boolean {
    if (this.said.value) { this.said.value = null; return true; }
    if (this.leaving.value && (this.targets.value?.squares.length ?? 0) <= 1) { this.clear(); return true; }
    if (this.far.value || this.to.value >= 0) { batch(() => { this.far.value = null; this.via.value = []; this.to.value = -1; this.aimed.value = null; }); return true; }
    const p = this.part.value, some = (p.u?.length ?? 0) + (p.sq?.length ?? 0) + (p.o?.length ?? 0) + (p.ids?.length ?? 0) > 0 || p.at !== undefined || p.dir !== undefined;
    const only = this.targets.value && this.targets.value.units.filter((x) => !x.no).length + this.targets.value.objects.length + this.targets.value.squares.length + this.targets.value.picks.length === 1;
    const was = this.past.value.at(-1), row = !!was && !!this.tally.value;
    if (some && !(only && (row || !this.past.value.length))) { this.part.value = {}; return true; }
    // A tap names one target and goes on to the next, so one step back takes one name away.
    if (row && !only) { batch(() => { this.sels.value = was.sels; this.opts.value = was.opts; this.part.value = {}; this.past.value = this.past.value.slice(0, -1); }); return true; }
    if (was) { batch(() => { this.sels.value = was.sels; this.opts.value = was.opts; this.part.value = was.part; this.past.value = this.past.value.slice(0, -1); }); return true; }
    if (this.button.value) { this.clear(); return true; }
    if (this.chosen.value.length) { this.chosen.value = []; return true; }
    if (this.shown.value >= 0) { this.shown.value = -1; return true; }
    return false;
  }
  confirm(): void {
    const a = this.ask.value;
    if (!a) return;
    if (this.more.value) {
      const m = this.#merged();
      batch(() => { this.past.value = [...this.past.value, { sels: this.sels.value, opts: this.opts.value, part: this.part.value }]; this.sels.value = m.sels; this.opts.value = m.opts; this.part.value = {}; });
      this.#obvious();
      return;
    }
    const p = this.plan.value;
    if (p) {
      if (p.no) { this.said.value = p.no; return; }
      const f = this.far.value;
      if (f) this.#next = { u: a.u, button: f.a.button, target: f.u, at: f.a.path.path[f.a.path.path.length - 1][0] };
      this.#send({ n: a.n, act: p.act });
      return;
    }
    if (this.pick.value) this.#send(this.pick.value);
  }
  end(): void { const b = this.buttons.value.find((x) => x.id === 'end'), a = this.ask.value; if (b?.no) this.said.value = b.no; else if (a?.point === 'act') this.#send({ n: a.n, act: { k: 'end' } }); }
  /** Sends any decision, as the test hook does. */
  send(d: Decision): string | null { return this.#send(d); }
  #send(d: Decision): string | null {
    const first = this.ahead.value, both = !!first && d.pick?.[0] !== 'no';
    // 'Yes' now, and where to when the engine asks it.
    if (first && both) this.#then = { title: this.s.q.foresee?.(first)?.title ?? '', d };
    const no = this.s.submit(both ? { n: first!.n, pick: ['yes'] } : d);
    if (no) this.#then = null;
    if (no) { this.#next = null; this.said.value = no; return no; }
    batch(() => { this.clear(); this.ask.value = null; this.ahead.value = null; this.shown.value = -1; });
    return null;
  }
}
/** Does this combatant stand beside it, or on it? */
function besideOf(s: State, u: Uid, o: State['objs'][number]): boolean {
  const x = s.units[u], w = s.map.w, n = x.sz < 2 ? 1 : x.sz, a = x.sq % w, b = Math.floor(x.sq / w);
  return (o.cells?.length ? o.cells : [o.sq]).some((c) => { const p = c % w, q = Math.floor(c / w); return p >= a - 1 && p <= a + n && q >= b - 1 && q <= b + n; });
}
/** The combatant that an option stands for, or -1. Activation options carry it in their id. */
export function unitOf(a: Ask, o: Choice): Uid { return o.u ?? ((a.point === 'activate' || a.point === 'units') && /^\d+$/.test(o.id) ? Number(o.id) : -1); }
