// A campaign at the table: opened, kept after every decision, answered for the rival party, and handed to the battle screen and back.
// The rules are in src/campaign/. This file knows only who is asked, what has been told, and what a save holds.
import { batch, computed, signal, type ReadonlySignal } from '@preact/signals';
import { advance, battleOf, check, decide, fallback, migrate, newCampaign, openCampaign, report, viewOf, type Answer, type Campaign, type CampAsk, type CampEv, type Member, type Order, type Stepped } from '../campaign/index.ts';
import type { Db } from '../data/load.ts';
import type { Side, State } from '../engine/types.ts';
import { decode, encode, type Meta } from '../save/codec.ts';
import { answered, asks, dueRolls, type Draft } from '../setup/create.ts';
import { nameFor, type Style } from '../setup/party.ts';
import { picker } from '../ai/random.ts';
import { atOnce, type Steps } from '../engine/steps.ts';
import { begin, newBattleSteps, reopenSteps, type Battle, type Saved } from './battle.ts';
import { contractOf } from '../campaign/town.ts';
import { openEngine } from './engine.ts';
import { viewFor } from '../engine/view.ts';
import type { Deed } from './deeds.ts';
import { seats } from './faces.ts';
import type { Plan, RivalLevel } from './plan.ts';
import { counsel, forMe, planned, through, usual, type Counsel, type Errands, type Path, type Step, type Through, type Usual } from './town.ts';

/** Version of what a campaign's file holds around the campaign itself, which has its own (src/campaign/save.ts). */
export const KEPT = 1;
/** STEPS[1] turns a file of version 1 into version 2. */
const STEPS: Record<number, (x: any) => any> = {};
export type Told = CampEv & { side?: Side };
export interface Kept {
  v: number;
  c: Campaign;
  /** For the choices that the game makes: never the dice of the campaign. */
  seed: number;
  /** What happened since the adventure began, as the player may know it. */
  tale: Told[];
  /** The last adventure whose Aftermath has been read to its end. */
  seen: number;
  rival?: { level: RivalLevel; /** The player chose a surprise. */ hidden?: true };
  /** The battle of this adventure, from its first question until its result has been taken back. */
  battle?: Saved;
}
export interface Start {
  mode: 'solo' | 'rival'; seed: number; name: string; size?: number;
  /** Printed variants for every battle: 'matched' or 'draft'. */
  variants?: string[];
  /** How the player's own party leans when Heroes are dealt. */
  style?: Style;
  rival?: { name?: string; level: RivalLevel; style?: Style };
}
export interface CampOptions { db: Db; id: string; name: string; keep?(meta: Meta, data: Kept): void; /** A breath between two answers of the rival, so that the page keeps drawing. */ breath?(): Promise<void> }
/** Where the player stands: which page has the next step. */
export type Place = 'make' | 'outfit' | 'road' | 'brief' | 'battle' | 'fought' | 'home' | 'town' | 'wait' | 'over';

let ready: Db | null = null;
/** Opens the engine, and the rules that a campaign adds to it. Returns what could not be read. */
export function openRules(db: Db): string[] {
  const bad = openEngine(db);
  if (ready === db) return bad;
  ready = db;
  return [...bad, ...openCampaign(db)];
}
/** Whose each event is. A roll does not say so: it belongs to whoever it leads to, because a party finishes a step before the other begins it. */
export function sided(evs: readonly CampEv[], last: Side = 0): Told[] {
  const own = (e: CampEv): Side | undefined => (e.t === 'log' ? e.x.side : e.t === 'check' || e.t === 'result' ? e.side : undefined), out: Told[] = [];
  let next: Side | undefined;
  const after = evs.map((e) => own(e)), ahead: (Side | undefined)[] = [];
  for (let i = evs.length - 1; i >= 0; i--) { if (evs[i].t === 'phase') next = undefined; next = after[i] ?? next; ahead[i] = next; }
  let was = last;
  evs.forEach((e, i) => { const side = after[i] ?? ahead[i] ?? was; was = side; out.push(e.t === 'phase' ? e : { ...e, side } as Told); });
  return out;
}
const STYLES: readonly Style[] = ['coinhounds', 'wolf-pack', 'shieldwall', 'skirmishers', 'carrion-crows', 'hexers'];
const said = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The round in which each Hero died, by the id of the Roster: of the death itself, or of the last fall before it. */
export function diedIn(s: State, deeds: readonly Deed[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of ['fell', 'died'] as const) for (const d of deeds) { const u = d.k === k && d.u !== undefined ? s.units[d.u] : undefined; if (u?.kind === 'hero' && u.key.startsWith('hero:')) out[u.key.slice(5)] = d.r; }
  return out;
}
/** What everybody who was ever on a Roster of this campaign is shown as, on its pages and in its battles. Whoever joined first keeps their face when others come, and the dead keep theirs. */
export function campFaces(c: Campaign): Map<string, string> {
  const n = (id: string): number => Number(/\d+/.exec(id)?.[0] ?? 0);
  return seats(c.parties.flatMap((p) => [...p.heroes, ...p.dead.map((x) => x.m), ...p.graves.map((x) => x.m), ...p.retired]).map((m) => m.hero).sort((a, b) => n(a.id) - n(b.id)));
}
export class CampaignSession {
  readonly id: string;
  name: string;
  /** The campaign as the player may know it. */
  readonly c: ReadonlySignal<Campaign>;
  readonly tale: ReadonlySignal<readonly Told[]>;
  /** What each Hero is shown as, by id: those of both parties, and the dead. */
  readonly faces: ReadonlySignal<ReadonlyMap<string, string>>;
  /** The question for the player. */
  readonly ask: ReadonlySignal<CampAsk | null>;
  readonly place: ReadonlySignal<Place>;
  /** What the other party is doing, in one line. */
  readonly busy: ReadonlySignal<string | null>;
  readonly rival: Kept['rival'];
  /** How many errands in Town can still be taken back. */
  readonly undos: ReadonlySignal<number>;
  #back = signal<{ raw: Campaign; tale: Told[] }[]>([]);
  #raw; #tale; #seen; #busy = signal<string | null>(null); #battle; #live: Battle | null = null;
  #seed: number; #o: CampOptions; #gone = false; #running: Promise<void> | null = null;

  constructor(k: Kept, o: CampOptions) {
    this.id = o.id; this.name = o.name; this.#o = o; this.#seed = k.seed; this.rival = k.rival;
    this.#raw = signal(k.c); this.#tale = signal<Told[]>(k.tale); this.#seen = signal(k.seen); this.#battle = signal<Saved | undefined>(k.battle);
    this.c = computed(() => viewOf(this.#raw.value, 0));
    this.faces = computed(() => campFaces(this.#raw.value));
    this.tale = this.#tale; this.busy = this.#busy; this.undos = computed(() => this.#back.value.length);
    this.ask = computed(() => { const a = this.#raw.value.ask; return a && a.side === 0 && a.k !== 'battle' ? a : null; });
    this.place = computed((): Place => {
      const c = this.#raw.value, a = c.ask;
      if (c.over) return 'over';
      if (c.adv?.result && (c.phase === 'aftermath' || c.phase === 'town') && this.#seen.value < c.n) return 'home';
      if (a?.k === 'battle') return !this.#battle.value ? 'brief' : this.#battle.value.state.over ? 'fought' : 'battle';
      if (!a || a.side !== 0) return 'wait';
      if (c.phase === 'setup') return a.k === 'draft' ? 'make' : 'outfit';
      return c.phase === 'town' ? 'town' : c.phase === 'aftermath' ? 'home' : 'road';
    });
    void this.#others();
  }
  /** Can the Aftermath be left? Not before its last question has been answered. */
  get told(): boolean { return this.#raw.value.phase !== 'aftermath'; }
  /** The Aftermath has been read. */
  read(): void { this.#seen.value = this.#raw.peek().n; this.#keep(); }

  /* ----------------------------------------------------------- the questions */

  /** Why this answer is not possible, or null. */
  no(a: Answer): string | null { return this.ask.peek() ? check(this.#raw.peek(), a) : 'It is not your decision.'; }
  /** Null when the answer was taken, otherwise why not. */
  say(a: Answer): string | null {
    const no = this.no(a);
    if (no) return no;
    try { this.#take(advance(this.#raw.peek(), a)); } catch (e) { return said(e); }
    void this.#others();
    return null;
  }
  /** A sound answer to the open question, and why. */
  suggest(): { answer: Answer; why: string } | null {
    const c = this.#raw.peek();
    if (!this.ask.peek()) return null;
    try { return decide(c, { seed: (this.#seed ^ Math.imul(c.ask!.n + 1, 0x9e3779b1)) >>> 0 }); } catch { return { answer: fallback(c), why: 'It commits you to the least.' }; }
  }
  /* ------------------------------------------------------------- the Town Phase */

  /** What these answers would lead to. Nothing is settled, and nothing is kept. */
  look(steps: readonly Step[]): Through { const x = through(this.#raw.peek(), steps); return { ...x, state: viewOf(x.state, 0) }; }
  /** Takes these answers together, or none of them, and then says why not. */
  run(steps: readonly Step[]): string | null {
    if (!this.ask.peek()) return 'It is not your decision.';
    const x = through(this.#raw.peek(), steps);
    if (x.no) return x.no;
    this.#take(x);
    void this.#others();
    return null;
  }
  /** These choices, as far as they still fit, and what remains to be chosen before anything is paid. `help`: let the game choose the rest. */
  errand(path: Path, help = false): Errands { const c = this.#raw.peek(), x = help ? forMe(c, this.#seed, path) : planned(c, path); return { ...x, state: viewOf(x.state, 0) }; }
  /** What the game would answer after these steps, for as long as questions of this name follow. */
  counsel(steps: readonly Step[], at?: string): Counsel[] { return counsel(through(this.#raw.peek(), steps).state, this.#seed, at); }
  /** What a party like this would do with the rest of the Town Phase. */
  usual(not: readonly string[]): Promise<Usual> { return usual(this.#raw.peek(), this.#seed, not, this.#o.breath); }
  /** Takes the last errand in Town back. No die has fallen since, and nothing was learned. */
  undo(): boolean {
    const was = this.#back.peek().at(-1);
    if (!was) return false;
    batch(() => { this.#back.value = this.#back.peek().slice(0, -1); this.#raw.value = was.raw; this.#tale.value = was.tale; });
    this.#keep();
    return true;
  }
  /** Answers the open question for the player. Returns why, or null when nothing was asked. */
  choose(): string | null { const x = this.suggest(); return x && this.say(x.answer) === null ? x.why : null; }
  /** Answers whatever is still open about the Hero in the making, and rolls what is due. Nobody signs on yet. */
  fill(): boolean {
    const chance = picker((this.#seed ^ Math.imul(this.#raw.peek().next + 31, 0x9e3779b1)) >>> 0), tried = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const a = this.ask.peek(), d = a?.draft, f = a?.format ?? {};
      if (a?.k !== 'draft' || !d) return false;
      const due = dueRolls(d, f)[0], open = asks(this.#o.db, d, f).find((x) => !answered(x) && !x.wait);
      if (due) { if (this.say({ draft: { roll: due } })) return false; continue; }
      if (!open) return d.name ? true : this.say({ draft: { name: nameFor(this.#o.db, d.a.anc?.[0] ?? '', chance, this.#raw.peek().parties.flatMap((p) => p.heroes.map((m) => m.hero.name))) } }) === null;
      const left = open.options.filter((o) => !o.no && !open.picked.includes(o.id)), ids = [...open.picked];
      while (ids.length < open.need && left.length) ids.push(left.splice(chance(left.length), 1)[0].id);
      const key = `${open.id}:${ids.join()}`;
      if (tried.has(key) || this.say({ draft: { set: open.id, ids } })) return false;
      tried.add(key);
    }
    return false;
  }
  /** Creates everybody who is missing, names a Party Leader, and equips the party: a full random party. */
  deal(): void { for (let i = 0; i < 200 && this.#raw.peek().phase === 'setup' && this.ask.peek(); i++) if (this.choose() === null) throw new Error('The party could not be completed.'); }
  /** The Hero that this answer would create, before anything is settled. */
  peek(d: Extract<Answer, { draft: unknown }>): Member | string {
    const no = this.no(d);
    if (no) return no;
    try { const had = new Set(this.#raw.peek().parties[0].heroes.map((m) => m.hero.id)); return advance(this.#raw.peek(), d).state.parties[0].heroes.find((m) => !had.has(m.hero.id)) ?? 'This Hero is not finished.'; } catch (e) { return said(e); }
  }
  get draft(): Draft | undefined { return this.ask.value?.draft; }

  /* -------------------------------------------------------------- the battle */

  /** The battle that is due: set up now, or opened where it stood. `auto`: everybody is placed for the player. */
  fight(auto = false): Battle { return atOnce(this.fighting(auto)); }
  /** The same in steps. */
  *fighting(auto = false): Steps<Battle> {
    if (this.#live) return this.#live;
    const c = this.#raw.peek(), was = this.#battle.peek(), o = { db: this.#o.db, id: this.id, keep: (_: Meta, data: Saved): void => { if (this.#gone || !this.#mine(data)) return; this.#battle.value = data; this.#keep(); } };
    if (c.ask?.k !== 'battle') throw new Error('No battle is due.');
    const b = was ? yield* reopenSteps(was, o) : yield* newBattleSteps(this.#plan(c, auto), o);
    // Something else has happened between two steps: the battle that is on the table stays there, and one that is due no more never comes to it.
    if (this.#live || this.#gone || this.#raw.peek() !== c) { b.close(); if (this.#live) return this.#live; throw new Error('No battle is due.'); }
    return (this.#live = b);
  }
  /** The table as this battle will find it, as far as the party may see it: the map, and the Secondary Objectives. The campaign that a screen has does not know the seed. */
  board(auto: boolean): State | null { const c = this.#raw.peek(); return c.ask?.k === 'battle' ? viewFor(begin(this.#plan(c, auto)).state, 0) : null; }
  /** A battle that is closed may still say something: only that of this adventure counts. */
  #mine(x: Saved): boolean { const c = this.#raw.peek(); return c.ask?.k === 'battle' && c.adv?.seed === x.plan.seed; }
  #plan(c: Campaign, auto: boolean): Plan {
    const { opts, setup: bare } = battleOf(c), rival = c.parties[1], deal = contractOf(c, 0), faces = campFaces(c);
    const setup = { ...bare, parties: bare.parties.map((p) => ({ ...p, heroes: p.heroes.map((h) => (faces.has(h.id) ? { ...h, portrait: faces.get(h.id)! } : h)) })) };
    return {
      v: 1, from: 'campaign', mode: opts.mode, scenario: opts.scenario, size: opts.size, level: c.adv!.apl[0], seed: opts.seed, variants: [...(opts.variants ?? []), ...(auto ? ['auto-setup'] : [])], ...(opts.weather ? { weather: opts.weather } : {}),
      parties: setup.parties.map((p) => ({ name: p.name, heroes: p.heroes, leader: p.leader ?? -1 })), camp: { opts, setup, ...(deal ? { contract: deal } : {}) },
      ...(rival ? { rival: { level: this.rival?.level ?? 'recruit', style: rival.style ?? 'coinhounds', ...(this.rival?.hidden ? { hidden: true } : {}) } } : {}),
    };
  }
  /** Something else took the table: the battle is opened from what was kept, next time. */
  leave(): void { this.#live?.close(); this.#live = null; }
  /** Takes the finished battle back, and goes on to the Aftermath. Null, or why not. */
  finish(): string | null {
    const s: State | undefined = this.#live?.state ?? this.#battle.peek()?.state;
    if (!s?.over) return 'The battle is not over.';
    let r: Stepped;
    try { r = report(this.#raw.peek(), s, diedIn(s, this.#live?.saved().deeds ?? this.#battle.peek()?.deeds ?? [])); } catch (e) { return said(e); }
    this.#live?.close(); this.#live = null;
    batch(() => { this.#battle.value = undefined; this.#take(r); });
    void this.#others();
    return null;
  }

  /* --------------------------------------------------------------- the store */

  #take(r: Stepped): void {
    const evs = sided(r.events).filter((e) => e.side !== 1), at = evs.findIndex((e) => e.t === 'phase' && e.id === 'expedition');
    const was = this.#raw.peek(), open = (c: Campaign): boolean => c.phase === 'town' && c.ask?.at === 'town.act' && c.ask.side === 0, calm = open(was) && open(r.state) && was.n === r.state.n && JSON.stringify(was.rng) === JSON.stringify(r.state.rng);
    this.#back.value = calm ? [...this.#back.peek(), { raw: was, tale: this.#tale.peek() }] : [];
    batch(() => { this.#raw.value = r.state; this.#tale.value = at >= 0 ? evs.slice(at) : [...this.#tale.peek(), ...evs]; });
    this.#keep();
  }
  /** The rival party answers what it is asked, one question at a time. */
  #others(): Promise<void> {
    const due = (): boolean => { const a = this.#raw.peek().ask; return !this.#gone && a?.side === 1 && a.k !== 'battle'; };
    if (this.#running || !due()) return this.#running ?? Promise.resolve();
    return (this.#running = (async () => {
      const breath = this.#o.breath ?? ((): Promise<void> => new Promise((ok) => setTimeout(ok)));
      while (due()) {
        const c = this.#raw.peek(), who = c.parties[1].name;
        this.#busy.value = c.phase === 'town' ? `${who} are in Town.` : c.phase === 'setup' ? `${who} are signing on their Heroes.` : c.phase === 'aftermath' ? `${who} are on their way home.` : `${who} are making ready.`;
        await breath();
        if (this.#gone || this.#raw.peek() !== c) continue;
        let r: Stepped;
        try { r = advance(c, decide(c, { seed: (this.#seed ^ Math.imul(c.ask!.n + 7, 0x85ebca6b)) >>> 0 }).answer); } catch (e) { console.warn(e); r = advance(c, fallback(c)); }
        this.#take(r);
      }
    })().finally(() => { this.#running = null; this.#busy.value = null; }));
  }
  /** Resolves when the player, or a battle, is next. */
  async settled(): Promise<void> { while (this.#running) await this.#running; }
  saved(): Kept { const b = this.#battle.peek(); return { v: KEPT, c: this.#raw.peek(), seed: this.#seed, tale: this.#tale.peek(), seen: this.#seen.peek(), ...(this.rival ? { rival: this.rival } : {}), ...(b ? { battle: b } : {}) }; }
  #keep(): void { if (!this.#gone) this.#o.keep?.(this.meta(), this.saved()); }
  meta(): Meta { return { id: this.id, kind: 'campaign', name: this.name, note: noteOf(this.#raw.peek(), this.place.peek()), at: Date.now(), ...(this.#raw.peek().over ? { done: true } : {}) }; }
  /** Whoever holds this one keeps nothing more. */
  close(): void { this.#gone = true; this.#live?.close(); this.#live = null; }
  /** How the rivals played, which nobody learns before the end. */
  get unmasked(): Style | undefined { const c = this.#raw.value; return c.over ? c.parties[1]?.style : undefined; }
  /** For tests and the hidden hook: the battle on the table. */
  get live(): Battle | null { return this.#live; }
}

const PLACES: Record<Place, string> = { make: 'signing on the first Heroes', outfit: 'signing on the first Heroes', road: 'on the road', brief: 'before the battle', battle: 'in the middle of the battle', fought: 'the battle is over', home: 'the Aftermath', town: 'the Town Phase', wait: 'the rivals are deciding', over: '' };
/** One line for the list of saves. */
export function noteOf(c: Campaign, at: Place): string {
  const n = new Set(c.parties[0].comps).size, how = c.mode === 'solo' ? 'Solo campaign' : `Against ${c.parties[1].name}`;
  if (c.over) return `${how}: ${c.over.winners.includes(0) ? (c.over.winners.length > 1 ? 'a shared Triumph' : 'Triumph') : 'defeat'} after ${c.past.length} ${c.past.length === 1 ? 'adventure' : 'adventures'}`;
  return `${how}, ${c.n ? `adventure ${c.n}: ` : ''}${PLACES[at]}${c.n ? `. ${n} of 5 Components` : ''}`;
}
/** A new campaign, at its first question. */
export function startCampaign(w: Start, o: CampOptions): CampaignSession {
  openRules(o.db);
  // A surprise is settled now, and kept: the rivals play one way for the whole campaign.
  const style = w.rival && (w.rival.style ?? STYLES[picker((w.seed ^ 0x51ed270b) >>> 0)(STYLES.length)]);
  const { state: c, events } = newCampaign({ seed: w.seed, mode: w.mode, ...(w.size ? { size: w.size } : {}), names: [w.name, w.rival?.name], ...(w.variants?.length ? { variants: w.variants } : {}), ...(style ? { style } : {}) });
  if (w.style) c.parties[0].style = w.style;
  const s = new CampaignSession({ v: KEPT, c, seed: (w.seed ^ 0x3c6ef372) >>> 0, tale: sided(events).filter((e) => e.side !== 1), seen: 0, ...(w.rival ? { rival: { level: w.rival.level, ...(w.rival.style ? {} : { hidden: true as const }) } } : {}) }, o);
  o.keep?.(s.meta(), s.saved());
  return s;
}
/** Opens a kept campaign of any version, or says in one sentence why it cannot. */
export function openKept(data: unknown, o: CampOptions): CampaignSession {
  openRules(o.db);
  let x = data as Kept;
  if (!x || typeof x !== 'object' || !Number.isInteger(x.v) || !x.c) throw new Error('This is not a campaign, or it is damaged.');
  if (x.v > KEPT) throw new Error('This campaign was saved by a newer version of the game. Update the game to open it.');
  while (x.v < KEPT) { const step = STEPS[x.v]; if (!step) throw new Error(`This campaign was saved by version ${x.v} of the game, which this one can no longer read.`); x = { ...step(x), v: x.v + 1 }; }
  x = decode<Kept>(encode(x));
  return new CampaignSession({ ...x, c: migrate(x.c), tale: x.tale ?? [], seen: x.seen ?? 0 }, o);
}
export type { Answer, Campaign, CampAsk, Member, Order };
