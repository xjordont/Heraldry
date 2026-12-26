// The machine: frames, questions, dice, and the ledger. The steps themselves are in the files named in phases.ts.
import type { Db } from '../data/load.ts';
import { copyData } from '../engine/clone.ts';
import { die, makeRng, rdDie } from '../engine/rng.ts';
import type { Rng, Side } from '../engine/types.ts';
import { itemName } from '../setup/create.ts';
import type { Answer, CampAsk, Campaign, CampEv, Entry, Frame, Gear, Member, Num, Option, Options, Order, Out, Party, PhaseId } from './types.ts';
import { VERSION } from './types.ts';

export let DB: Db;
export const setDb = (db: Db): void => { DB = db; };

/** A handler returns WAIT when it has asked something or pushed a frame. It then runs again from its first line, and finds what it knows already in its frame. */
export const WAIT = false as const;
export type Handler = (k: K, f: Frame) => typeof WAIT | void;
export const OPS: Record<string, Handler> = Object.create(null);
export function defOps(o: Record<string, Handler>): void { for (const x in o) { if (OPS[x]) throw new Error(`Step "${x}" is defined twice`); OPS[x] = o[x]; } }
/** A step without a string: `{ each }` runs its steps for one party, then for the other. */
export type Step = string | { each: string[] };
export const PHASES = {} as Record<PhaseId, { steps: Step[]; then: PhaseId }>;

export interface OrderDef { /** Why it is not possible, or null. */ no: (k: K, side: Side, o: Order) => string | null; run: (k: K, side: Side, o: Order) => void }
export const ORDERS: Record<string, OrderDef> = Object.create(null);
/** What a move does to the draft of a Hero (setup.ts). Throws with the reason when it is not allowed. */
export const DRAFT: { move: (k: K, f: Frame, m: any) => void } = { move: () => {} };

export class Illegal extends Error {}
export class NotBuilt extends Error { constructor(what: string) { super(`${what} is not built.`); } }

export const ROSTER_MAX = 8;
export const WOUNDS_MAX = 3;
/** One pile for each kind of thing, marks included. */
export function pile(l: Gear[], it: Gear): void {
  const key = (x: Gear): string => JSON.stringify(Object.entries(x).filter(([k, v]) => k !== 'q' && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)));
  const y = it.slot || it.name ? undefined : l.find((x) => !x.slot && key(x) === key(it));
  if (y) y.q += it.q; else l.push({ ...it });
}
/** Takes some of a pile away. */
/** How many a printed price is for: Throwing Knives are bought and sold in sets of three (3688). */
export const lotOf = (e: string): number => Number(DB.weapons.find(e)?.qty ?? 1);
export function part(l: Gear[], i: number, q = 1): Gear { const x = l[i], out = { ...x, q }; x.q -= q; if (x.q <= 0) l.splice(i, 1); return out; }

export class K {
  c: Campaign; ev: CampEv[] = [];
  constructor(c: Campaign) { this.c = c; }
  get db(): Db { return DB; }
  get rival(): boolean { return this.c.mode === 'rival'; }
  get sides(): Side[] { return this.c.parties.map((p) => p.side); }
  party(side: Side): Party { return this.c.parties[side]; }
  /** A living Hero of the Roster. */
  member(side: Side, id: string): Member { const m = this.party(side).heroes.find((x) => x.hero.id === id); if (!m) throw new Error(`No Hero "${id}" in the Roster`); return m; }
  /** The living Heroes of the Active Party: those whom Journeys and events are about (15299). */
  crew(side: Side): Member[] { const p = this.party(side); return p.heroes.filter((m) => p.active.includes(m.hero.id)); }
  apl(side: Side): number { return this.party(side).town?.apl ?? this.c.adv?.apl[side] ?? 1; }
  name(ent: string): string { return DB.entry(ent).name ?? ent; }

  /* ------------------------------------------------------------ the frames */

  push(op: string, v: Record<string, any> = {}): typeof WAIT { if (!OPS[op]) throw new Error(`No step "${op}"`); this.c.stack.push({ op, v }); return WAIT; }
  /** The frame that a frame was pushed from. */
  below(f: Frame): Frame { return this.c.stack[this.c.stack.indexOf(f) - 1]; }
  /** True only once in the life of a frame: for what must not happen again when the handler runs again. */
  first(f: Frame, key: string): boolean { const d = (f.v.did ??= {}); if (d[key]) return false; d[key] = 1; return true; }
  /** Runs a frame above this one, once. False while it is not finished: return WAIT then. */
  call(f: Frame, key: string, op: string, v: Record<string, any>): boolean { if (!this.first(f, key)) return true; return this.push(op, { side: f.v.side, ...v }); }
  /** Runs a list of outcomes for the party of this frame. False while it is not finished: return WAIT then. */
  outs(f: Frame, key: string, l: readonly Out[], ent: string, from = 'journey'): boolean { return !l.length || this.call(f, key, 'outs', { l, ent, from, that: f.v.that ?? null, i: 0 }); }
  /** Leaves everything, and begins a phase. */
  go(id: PhaseId): typeof WAIT { this.c.stack = [{ op: 'phase', v: { id } }]; return WAIT; }
  end(winners: Side[], why: string, ent: string): typeof WAIT {
    const c = this.c;
    for (const s of winners) for (const m of c.parties[s].heroes) this.log(s, { k: 'fate', hero: m.hero.id, name: m.hero.name, why: 'Shares in Triumph', ent: 'rule.11-1-5.triumph', pub: 1 });
    // 15214: an assigned Veteran is part of the legacy.
    for (const s of winners) for (const v of c.parties[s].vets) if (v.comp) this.log(s, { k: 'fate', hero: v.id, name: v.name, why: 'Part of the legacy as a Legendary Veteran', ent: 'rule.11-1-5.triumph', pub: 1 });
    c.over = { winners, why, ent }; c.phase = 'over'; c.stack = []; c.ask = null;
    this.ev.push({ t: 'phase', id: 'over', n: c.n });
    return WAIT;
  }

  /* --------------------------------------------------------- the questions */

  /** The answer, or null: return WAIT then. A question with only one legal set of answers is not asked. */
  ask(f: Frame, key: string, q: Omit<CampAsk, 'n' | 'k' | 'key'>): string[] | null {
    const was = f.v.a?.[key] as string[] | undefined;
    if (was) return was;
    const open = q.options.filter((o) => !o.no), min = q.min ?? 1;
    if (open.length < min && !q.back) throw new Error(`${q.at}: nothing can be chosen`);
    if (!q.back && !q.orders && open.length === min && open.length === q.options.length) return ((f.v.a ??= {})[key] = open.map((o) => o.id));
    this.put({ ...q, k: 'pick', key });
    return null;
  }
  one(f: Frame, key: string, q: Omit<CampAsk, 'n' | 'k' | 'key' | 'min' | 'max'>): string | null { return this.ask(f, key, q)?.[0] ?? null; }
  put(q: Omit<CampAsk, 'n'>): void { this.c.ask = { ...q, n: this.c.next++ }; }
  heroes(l: readonly Member[], no?: (m: Member) => string | null | undefined): Option[] { return l.map((m) => { const x = no?.(m); return { id: m.hero.id, label: m.hero.name, ...(x ? { no: x } : {}) }; }); }

  /* -------------------------------------------------------------- the dice */

  private raw(d: number, why: string, st: 'dice' | 'rd'): number {
    const c = this.c;
    if (!c.script) return die(c.rng, st, d);
    const x = c.script[c.at ??= 0];
    if (!x || x[0] !== d || (x[2] && !why.includes(x[2])) || x[1] < 1 || x[1] > d) throw new Error(`The script has ${x ? `d${x[0]} = ${x[1]} (${x[2] ?? ''})` : 'no more rolls'}, and the campaign rolls d${d} for "${why}"`);
    c.at++;
    return x[1];
  }
  /** A roll that is not kept in a frame: only where nothing is asked afterwards. */
  throw(d: number, why: string, ent?: string): number { const r = this.raw(d, why, 'dice'); this.ev.push({ t: 'roll', d, r, why, ...(ent ? { ent } : {}) }); return r; }
  /** A roll that the frame remembers under this key. */
  roll(f: Frame, key: string, d: number, why: string, ent?: string): number { return ((f.v.r ??= {})[key] ??= this.throw(d, why, ent)); }
  /** Random Determination (2.6.3): the index. */
  rd(l: readonly string[], why: string): number {
    if (l.length < 2) return 0;
    const d = rdDie(l.length);
    let r: number;
    do r = this.raw(d, why, 'rd'); while (r > l.length);
    this.ev.push({ t: 'rd', why, of: [...l], i: r - 1 });
    return r - 1;
  }
  num(side: Side, n: Num, why: string, ent?: string): number {
    if (typeof n === 'number') return n;
    const apl = this.apl(side), at: Record<string, number> = { apl, half: Math.ceil(apl / 2), coin: 2 + 4 * apl };
    let out = 0;
    for (const [all, sign, x] of n.replace(/\s+/g, '').matchAll(/([+-]?)([^+-]+)/g)) {
      const d = /^(\d+)d(\d+)$/.exec(x);
      let v = d ? 0 : at[x] ?? Number(x);
      if (d) for (let i = 0; i < Number(d[1]); i++) v += this.throw(Number(d[2]), why, ent);
      if (!Number.isInteger(v)) throw new Error(`"${all}" is no number`);
      out += sign === '-' ? -v : v;
    }
    return out;
  }

  /* ------------------------------------------------------------ the ledger */

  log(side: Side, x: Omit<Entry, 'i' | 'adv' | 'ph' | 'side'>): void {
    const c = this.c;
    let line = x.line;
    if (line === undefined && x.ent) try { const e = DB.entry(x.ent); line = e.lines?.[0] ?? e.line; } catch { /* a rule of the engine without an entry */ }
    const e: Entry = { i: c.log.length, adv: c.n, ph: c.phase, side, ...x, ...(line !== undefined ? { line } : {}) };
    c.log.push(e);
    this.ev.push({ t: 'log', x: e });
  }
  /** Coins in or out, with a reason. A loss stops at 0 (15299), and a price has to be there. */
  coins(side: Side, n: number, why: string, ent: string): number {
    const p = this.party(side), d = n < 0 ? -Math.min(-n, p.coins) : n;
    if (!d) return 0;
    p.coins += d;
    this.log(side, { k: 'coins', n: d, why, ent });
    return d;
  }
  pay(side: Side, n: number, why: string, ent: string): void { if (n > this.party(side).coins) throw new Illegal(`${why} costs ${n}c, and the Treasury holds ${this.party(side).coins}c.`); this.coins(side, -n, why, ent); }
  /** An item for Storage, or for a Hero. */
  give(side: Side, it: Gear, why: string, ent?: string, hero?: string): void {
    pile(hero ? this.member(side, hero).hero.items as Gear[] : this.party(side).storage, it);
    this.log(side, { k: 'item', n: it.q, e: it.e, name: itemName(DB, it), why, ...(hero ? { hero } : {}), ...(ent ? { ent } : {}) });
  }
  gone(side: Side, it: Gear, why: string, ent?: string, hero?: string): void { this.log(side, { k: 'item', n: -it.q, e: it.e, name: itemName(DB, it), why, ...(hero ? { hero } : {}), ...(ent ? { ent } : {}) }); }
  /** Marks Wounds outside of a battle. The third kills (1797). */
  wound(side: Side, id: string, n: number, why: string, ent: string): void {
    const h = this.member(side, id).hero;
    h.wounds += n;
    this.log(side, { k: 'wound', n, hero: id, name: h.name, why, ent });
    if (h.wounds >= WOUNDS_MAX) this.die(side, id, `${why}: a third Wound`, ent, { keep: true });
  }
  /** Off the Roster, with a record that is retained until the next adventure (15167). `keep`: not on a battlefield, so the party keeps their things (15169). */
  die(side: Side, id: string, why: string, ent: string, o: { keep?: boolean; round?: number; sq?: number } = {}): void {
    const p = this.party(side), m = this.member(side, id), items = m.hero.items as Gear[];
    m.hero.items = [];
    // 15237: personal issue goes with the recruit.
    for (const { slot: _, ...it } of items) if (o.keep && !it.issue) pile(p.storage, it); else this.gone(side, it, `Lost with ${m.hero.name}`, it.issue ? 'rule.11-1-6' : 'rule.11-1-5.die', id);
    for (const g of p.goods) if (g.hero === id && o.keep) delete g.hero;
    p.goods = p.goods.filter((g) => g.hero !== id);
    p.boons = p.boons.filter((b) => b.hero !== id);
    p.heroes = p.heroes.filter((x) => x !== m);
    p.dead.push({ m, adv: this.c.n, why, ...(this.c.adv?.scenario ? { scenario: this.c.adv.scenario } : {}), ...(o.round ? { round: o.round } : {}), ...(o.sq !== undefined ? { sq: o.sq } : {}) });
    this.log(side, { k: 'death', hero: id, name: m.hero.name, why, ent, pub: 1 });
  }
  /** Why this Hero cannot be returned to life, or null (15167, 15494). */
  raiseNo(side: Side, id: string): string | null {
    const p = this.party(side), d = p.dead.find((x) => x.m.hero.id === id);
    return !d ? 'There is no death record of this Hero.' : d.m.raised ? `${d.m.hero.name} has been resurrected once in this campaign already.` : p.heroes.length >= ROSTER_MAX ? `The Roster holds ${ROSTER_MAX} Heroes, and it is full.` : null;
  }
  /** Back on the Roster with 1 Wound, and with nothing in their hands: what they had was lost, or is in Storage. */
  raise(side: Side, id: string, ent: string): void {
    const no = this.raiseNo(side, id), p = this.party(side);
    if (no) throw new Illegal(no);
    const { m } = p.dead.find((x) => x.m.hero.id === id)!, was = m.hero.wounds;
    p.dead = p.dead.filter((x) => x.m !== m);
    m.raised = 1; m.hero.wounds = 1;
    p.heroes.push(m);
    this.log(side, { k: 'raise', hero: id, name: m.hero.name, why: 'Returned to life', ent, pub: 1 });
    if (was !== 1) this.log(side, { k: 'wound', n: 1 - was, hero: id, name: m.hero.name, why: 'Returned to life', ent });
  }
}

/* --------------------------------------------------------------- the loop */

const LIMIT = 20_000;
export function run(k: K): void {
  const c = k.c;
  for (let i = 0; !c.ask && !c.over; i++) {
    const n = c.stack.length, f = c.stack[n - 1];
    if (!f) throw new Error('The campaign has nothing to do');
    if (OPS[f.op](k, f) !== WAIT) c.stack = c.stack.filter((x) => x !== f);
    else if (!c.ask && !c.over && c.stack[c.stack.length - 1] === f) throw new Error(`"${f.op}" waits for nothing`);
    if (i > LIMIT) throw new Error(`No progress: ${c.stack.map((x) => x.op).join(' > ')}`);
  }
}
defOps({
  phase(k, f) {
    const id = f.v.id as PhaseId, d = PHASES[id];
    if (k.first(f, 'start')) {
      k.c.phase = id;
      k.ev.push({ t: 'phase', id, n: k.c.n });
      f.v.q = d.steps.flatMap((x) => (typeof x === 'string' ? [[x, 0]] : k.sides.flatMap((side) => x.each.map((y) => [y, side]))));
    }
    const x = (f.v.q as [string, Side][]).shift();
    return x ? k.push(x[0], { side: x[1] }) : k.go(d.then);
  },
});

const list = (a: Answer): string[] => (typeof a === 'string' ? [a] : (a as string[]));
/** Why this answer is not possible, or null. */
export function check(c: Campaign, a: Answer): string | null {
  const q = c.ask;
  if (c.over || !q) return 'The campaign is over.';
  if (typeof a === 'object' && !Array.isArray(a)) {
    if ('draft' in a) {
      if (q.k !== 'draft') return 'Nobody is being created now.';
      try { const k = new K(copyData(c)); DRAFT.move(k, k.c.stack[k.c.stack.length - 1], a.draft); return null; } catch (e) { return (e as Error).message; }
    }
    const o = a as Order;
    return q.orders?.includes(o.order) ? ORDERS[o.order].no(new K(c), q.side, o) : 'That is not possible now.';
  }
  if (q.k === 'battle') return 'The battle has to be played first.';
  if (q.k === 'draft') return 'Create the Hero first.';
  const l = list(a), min = q.min ?? 1, max = q.max ?? min;
  if (l.length === 1 && l[0] === 'back' && q.back) return null;
  for (const id of l) { const o = q.options.find((x) => x.id === id); if (!o) return `"${id}" is not an option.`; if (o.no) return o.no; }
  if (new Set(l).size !== l.length) return 'Choose each option only once.';
  if (l.length < min || l.length > max) return min === max ? `Choose ${min}.` : `Choose ${min} to ${max}.`;
  return q.one && l.filter((x) => q.one!.ids.includes(x)).length > 1 ? q.one.no : null;
}
export interface Stepped { state: Campaign; events: CampEv[] }
/** The one door: an answer goes in, and the campaign comes out at its next question. The state given is never changed. */
export function advance(was: Campaign, a: Answer): Stepped {
  const no = check(was, a);
  if (no) throw new Illegal(no);
  const k = new K(copyData(was)), c = k.c, q = c.ask!, f = c.stack[c.stack.length - 1];
  c.ask = null;
  if (typeof a === 'object' && !Array.isArray(a)) { if ('draft' in a) DRAFT.move(k, f, a.draft); else ORDERS[(a as Order).order].run(k, q.side, a as Order); }
  else if (q.back && list(a)[0] === 'back') c.stack.pop();
  else (f.v.a ??= {})[q.key] = list(a);
  run(k);
  return { state: c, events: k.ev };
}
/** Runs a frame above everything else, in place of the open question. For report(), and for tests. */
export function inject(was: Campaign, f: (k: K) => void): Stepped {
  const k = new K(copyData(was));
  k.c.ask = null;
  f(k);
  run(k);
  return { state: k.c, events: k.ev };
}
/** A safe answer: the one that commits to the least. For a bot that knows nothing. */
export function fallback(c: Campaign): Answer {
  const q = c.ask;
  if (!q || q.k === 'battle') throw new Error('There is nothing to answer.');
  if (q.k === 'draft') return { draft: { quick: {} } };
  const open = q.options.filter((o) => !o.no).map((o) => o.id), calm = open.find((x) => x === 'end' || x === 'ready' || x === 'none' || x === 'no'), l: string[] = [];
  if (calm) return calm;
  for (const x of open) if (l.length < Math.max(1, q.min ?? 1) && !(q.one?.ids.includes(x) && l.some((y) => q.one!.ids.includes(y)))) l.push(x);
  return l;
}

export const newParty = (side: Side, name: string): Party => ({ side, name, heroes: [], active: [], leader: '', dead: [], graves: [], retired: [], vets: [], hirelings: [], command: {}, coins: 0, storage: [], goods: [], comps: [], next: [], boons: [], mods: [], x: {} });
/** A new campaign, at its first question (11.1.3). */
export function newCampaign(o: Options): Stepped {
  const size = o.size ?? (o.mode === 'solo' ? 3 : 4);
  if (!Number.isInteger(size) || size < 1 || size > 4) throw new Illegal('A party begins with 1 to 4 Heroes.');
  const names = o.names ?? ['The Company'], parties = [newParty(0, names[0])];
  if (o.mode === 'rival') parties.push({ ...newParty(1, names[1] ?? 'The Rivals'), ...(o.style ? { style: o.style } : {}) });
  const c: Campaign = { v: VERSION, mode: o.mode, size, variants: [...(o.variants ?? [])], seed: o.seed, rng: makeRng(o.seed) as Rng, n: 0, phase: 'setup', parties, adv: null, past: [], log: [], next: 1, stack: [{ op: 'phase', v: { id: 'setup' } }], ask: null, over: null };
  const k = new K(c);
  run(k);
  return { state: c, events: k.ev };
}
