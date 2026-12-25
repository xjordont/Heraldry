// Small boards, scripted dice, and simple answers for rules tests. Import what you need from here, and build no state by hand.
//
//   const db = await ready();
//   const t = table({ rows: ['A..W....'], who: { A: { hero: 'hero.basic.ironscar' }, W: { m: 'mon.dire-wolf' } } });
//   t.start('A');                                    // A's activation begins
//   t.dice([6, 4, 'damage'], [6, 2, 'armour']);      // the next rolls, in order: die, face, and a word of the reason (optional)
//   t.act('attack:0', 'W');                          // the button, and whom, where, or both
//   expect(t.u('W').hp).toBe(11);
//
// Questions other than "what does this combatant do" are answered with what `t.say` lined up, otherwise declined.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadDb, type Db } from '../src/data/load.ts';
import { actor, enlist } from '../src/engine/actors.ts';
import type { HeroRecord, HirelingRecord } from '../src/engine/api.ts';
import { hero as makeHero, hireling } from '../src/engine/build.ts';
import { cloneState } from '../src/engine/clone.ts';
import { defOps, EngineError, G, OPS, run } from '../src/engine/core.ts';
import { D } from '../src/engine/data.ts';
import { listens } from '../src/engine/flow.ts';
import { C, DATA, init, legal, step, type Batches } from '../src/engine/index.ts';
import { moved, touch } from '../src/engine/query.ts';
import { emptyState, group, stand } from '../src/engine/setup.ts';
import { TAG } from '../src/engine/types.ts';
import type { ActionDecl, Ask, CondName, Decision, Ev, Feature, GameOptions, MapData, ScriptRoll, Sel, Side, Sq, State, Uid, Unit } from '../src/engine/types.ts';
import { addCond } from '../src/engine/unit.ts';
import { printed } from '../src/setup/heroes.ts';

/* ------------------------------------------------------------------ loading */

let db: Db | null = null;
/** Batches that could not be loaded, by file name, with the reason. */
export const broken = new Map<string, string>();
/**
 * Loads the data and every batch in data/effects/ that can be loaded, once for each test process. Another author's broken file
 * does not stop your tests: name the batches that you need, and only those must load without a problem.
 */
export async function ready(...need: string[]): Promise<Db> {
  if (!db) {
    db = await loadDb();
    const dir = join(import.meta.dirname, '../data/effects'), b: Required<Batches> = { effects: [], customs: [], scenarios: [] };
    let files: string[] = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.ts')).sort(); } catch { /* no batches yet */ }
    for (const f of files) {
      try { const m = (await import(/* @vite-ignore */ join(dir, f))) as { default: unknown }; (f.endsWith('.custom.ts') ? b.customs : b.effects).push([f, m.default]); } catch (e) { broken.set(f.replace(/(\.custom)?\.ts$/, ''), String((e as Error).message)); }
    }
    const scn = join(import.meta.dirname, '../src/scenarios');
    for (const f of readdirSync(scn).filter((x) => x.endsWith('.scn.ts')).sort()) {
      try { b.scenarios.push([f, ((await import(/* @vite-ignore */ join(scn, f))) as { default: unknown }).default]); } catch (e) { broken.set(f.replace(/\.scn\.ts$/, ''), String((e as Error).message)); }
    }
    for (const p of init(db.raw as never, b)) broken.set(p.slice(0, p.indexOf(':')), `${broken.get(p.slice(0, p.indexOf(':'))) ?? ''}\n${p}`);
  }
  for (const n of need) if (broken.has(n)) throw new Error(`Batch "${n}" has problems: ${broken.get(n)}`);
  return db;
}

/* ------------------------------------------------------------------- boards */

/** Type, tags, height, and the height of its body. Capital letters are combatants on open ground, and 'w' and 'h' are low and high walls that can be climbed. */
const KEY: Record<string, [0 | 1 | 2 | 3, number, number, number?]> = {
  '.': [0, 0, 0], c: [1, 0, 0], i: [2, 0, 0], '#': [3, 0, 0], o: [2, TAG.pit, -4], d: [0, TAG.difficult, 0], n: [0, TAG.difficult | TAG.natural, 0], s: [0, TAG.slippery, 0], x: [0, TAG.dangerous, 0],
  '~': [0, TAG.shallow | TAG.natural, 0], '=': [0, TAG.deep | TAG.natural, 0], '/': [0, TAG.stair, 1], 1: [0, 0, 1], 2: [0, 0, 2], 3: [0, 0, 3], 4: [0, 0, 4], w: [2, TAG.climbable, 1, 1], h: [3, TAG.climbable, 2, 2],
};
export interface BoardOpts { dark?: boolean; feature?: Partial<Record<string, Partial<Feature>>> }
/** A board from rows of characters, padded with open ground to at least 24 by 12 squares. Wall is '#', Cover 'c', Difficult 'd', pit 'o', levels '1' to '4'. */
export function board(rows: string[], o: BoardOpts = {}): MapData {
  const w = Math.max(24, ...rows.map((r) => r.length)), h = Math.max(12, rows.length), n = w * h;
  const m: MapData = { id: 'test', w, h, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [], marks: {}, zones: {}, dark: !!o.dark, climate: 'none' };
  rows.forEach((r, y) => [...r].forEach((ch, x) => {
    const k = KEY[ch], sq = y * w + x;
    if (!k || ch === '.') return;
    m.type[sq] = k[0]; m.tags[sq] = k[1]; m.elev[sq] = k[2];
    let f = m.features.findIndex((z) => z.id === ch);
    if (f < 0) { f = m.features.length; m.features.push({ id: ch, name: ch, type: k[0], tags: [], cells: [], ...(k[3] ? { h: k[3] } : {}), ...o.feature?.[ch] } as unknown as Feature); }
    m.features[f].cells.push(sq); m.feat[sq] = f;
  }));
  return m;
}

/* -------------------------------------------------------------- combatants */

/** Who stands somewhere. Give one of `hero` (a printed profile), `m` (a Monster, Summon, or any profile), `hire`, or `plain` (a bare Hero with these scores). */
export interface Who {
  hero?: string; m?: string; hire?: string;
  /** A Hero with no ancestry, class, or talents, and whatever you add in `rec`. */
  plain?: [number, number, number, number];
  rec?: Partial<HeroRecord>;
  side?: Side; name?: string;
  /** Changes after it is made. */
  hp?: number; thp?: number; av?: number; ap?: number; nrg?: number; luck?: number; lvl?: number; hidden?: boolean; spd?: number;
  /** Monster Group (default 1) and whether it is Awake (default yes). */
  group?: number; asleep?: boolean;
  cond?: Partial<Record<CondName, number | true>>;
  /** Extra rules by id, with their values. */
  rules?: (string | { r: string; v?: Record<string, number> })[];
}
export interface TableOpts extends BoardOpts { rows: string[]; who: Record<string, Who>; dice?: Roll[]; seed?: number; mode?: 'pve' | 'pvpve'; profile?: GameOptions['profile']; size?: number; apl?: number; round?: number }
/** Die size, face, and a word that its reason must hold. */
export type Roll = [d: number, r: number, why?: string];

defOps({ 'test:idle'(g) { g.ask(0, 'pick', -1, 'idle', [{ id: 'idle', label: 'idle' }]); } });

export class Table {
  s: State;
  /** Every event so far, and those of the last step. */
  ev: Ev[] = [];
  last: Ev[] = [];
  /** Lined-up answers: an option id, a part of one, or a label. The first that fits a question is used once. */
  private answers: string[] = [];
  /** Questions that were declined or answered for you, by title. */
  asked: Ask[] = [];
  /** Set to stop at every question. Then use `t.answer`. */
  stop = false;
  private names: Record<string, Uid>;
  constructor(s: State, names: Record<string, Uid>) { this.s = s; this.names = names; this.settle(); }

  id(who: string | Uid): Uid { const i = typeof who === 'number' ? who : this.names[who] ?? this.s.units.findIndex((u) => u.name === who); if (i === undefined || i < 0) throw new Error(`Nobody is called "${who}"`); return i; }
  u(who: string | Uid): Unit { return this.s.units[this.id(who)]; }
  /** The square at column x and row y. */
  sq(x: number, y: number): Sq { return y * this.s.map.w + x; }
  get ask(): Ask | null { return this.s.ask; }
  /** Adds rolls to the script. From the first call on, any roll that is not in the script fails the test. */
  dice(...r: Roll[]): this { const l = r.map(([d, x, why]): ScriptRoll => ({ d, r: x, ...(why ? { why } : {}) })); this.s = cloneState(this.s); this.s.opts = { ...this.s.opts, script: [...(this.s.opts.script ?? []).slice(this.s.scriptAt), ...l] }; this.s.scriptAt = 0; return this; }
  /** Back to seeded dice. */
  free(): this { this.s = cloneState(this.s); const o = { ...this.s.opts }; delete o.script; this.s.opts = o; return this; }
  /** Rolls of the script that nobody has used. */
  get left(): number { return (this.s.opts.script?.length ?? 0) - this.s.scriptAt; }
  /** Lines up answers to questions, in any order: 'react.dodge', 'yes', a combatant's letter, or part of a label. */
  say(...a: string[]): this { this.answers.push(...a); return this; }

  /** Changes the state directly, then tells the engine that rules and places may have changed. */
  set(f: (s: State) => void): this { this.s = cloneState(this.s); f(this.s); touch(this.s); moved(this.s); return this; }
  /** Runs engine code that needs a G (addCond, spawn, a frame) outside any activation. */
  run(f: (g: G) => void): this {
    const s = cloneState(this.s), was = s.ask;
    s.ask = null;
    const g = new G(s); g.listens = (h) => listens(s, h);
    s.stack.push({ op: 'test:once', step: 0, v: {} });
    OPS['test:once'] = (gg, fr) => { if (fr.step++) { gg.s.stack.pop(); if (was && was.title !== 'idle') { gg.s.ask = { ...was, n: gg.s.turnNo }; } return; } f(gg); };
    run(g);
    this.took(s, g.ev);
    return this;
  }
  private took(s: State, ev: Ev[]): void { this.s = s; this.last = ev; this.ev.push(...ev); this.settle(); }
  /** Events of a kind, from all so far. */
  evs(k: string): Ev[] { return this.ev.filter((e) => e.t === k); }

  /** Starts an activation. Everyone else keeps their AP. */
  start(who: string | Uid, x: Record<string, unknown> = {}): this {
    const s = cloneState(this.s);
    if (s.ask?.title !== 'idle') throw new Error(`Still open: ${s.ask?.title ?? 'nothing'}`);
    s.ask = null; s.phase = 'party';
    s.stack.push({ op: 'activation', step: 0, v: { u: this.id(who), ...x } as never });
    const g = new G(s); g.listens = (h) => listens(s, h);
    run(g);
    this.took(s, g.ev);
    return this;
  }
  /** Ends the current activation. */
  end(): this { if (this.s.ask?.point === 'act' && !this.s.ask.ctx.end) this.act('wait'); return this.s.ask?.point === 'act' ? this.decide({ n: this.s.ask.n, act: { k: 'end' } }) : this; }
  /** The end of the round: durations, end-of-round effects, and new AP. */
  round(): this {
    return this.run((g) => { g.push('test:round', {}); });
  }
  decide(d: Decision): this { const r = step(this.s, d); this.took(r.state, r.events); return this; }
  /** Answers the open question by option id. */
  answer(...pick: string[]): this { if (!this.s.ask) throw new Error('Nothing is asked'); return this.decide({ n: this.s.ask.n, pick }); }
  /** What is selected, as the engine wants it: letters, uids, squares `[x, y]`, areas `{ at, dir }`, and whole Sels are understood. */
  private sel(on: On[]): Sel[] {
    return on.map((o): Sel => {
      if (typeof o === 'string') return { u: [this.id(o)] };
      if (typeof o === 'number') return { u: [o] };
      if (Array.isArray(o)) return typeof o[0] === 'string' ? { u: (o as string[]).map((x) => this.id(x)) } : { sq: [this.sq(o[0] as number, o[1] as number)] };
      const { at, dir, ...rest } = o as { at?: [number, number] | Sq; dir?: number };
      return { ...rest, ...(at !== undefined ? { at: Array.isArray(at) ? this.sq(...at) : at } : {}), ...(dir !== undefined ? { dir } : {}) };
    });
  }
  /** What pressing a button would declare. */
  decl(button: string, on: On[] = [], opts?: string[]): ActionDecl {
    if (!this.s.ask || this.s.ask.point !== 'act') throw new Error(`Nobody is choosing an action: ${this.s.ask?.title}`);
    return legal.declare(this.s, this.s.ask.u, button, this.sel(on), opts);
  }
  /** Presses a button of the active combatant, with its targets in order and its options. Throws with the reason when it is not legal. */
  act(button: string, ...a: (On | { opts: string[] })[]): this {
    const o = a.find((x): x is { opts: string[] } => typeof x === 'object' && 'opts' in x), on = a.filter((x) => x !== o) as On[];
    return this.decide({ n: this.s.ask!.n, act: this.decl(button, on, o?.opts) });
  }
  /** Why that action is not legal now, or null. */
  no(button: string, ...a: (On | { opts: string[] })[]): string | null {
    const o = a.find((x): x is { opts: string[] } => typeof x === 'object' && 'opts' in x), on = a.filter((x) => x !== o) as On[];
    return legal.check(this.s, { n: this.s.ask!.n, act: this.decl(button, on, o?.opts) });
  }
  /** Moves the active combatant to a square, by the cheapest route through `via`. */
  move(x: number, y: number, ...via: [number, number][]): this { return this.go('walk', x, y, via); }
  shift(x: number, y: number): this { return this.go('shift', x, y, []); }
  private go(mode: 'walk' | 'shift', x: number, y: number, via: [number, number][]): this {
    const p = legal.path(this.s, this.s.ask!.u, mode, this.sq(x, y), via.map((v) => this.sq(...v)));
    if (!p) throw new Error(`No legal ${mode} to ${x}, ${y}`);
    return this.decide({ n: this.s.ask!.n, act: mode === 'shift' ? { k: 'shift', path: p.path } : { k: 'move', mode: 'walk', path: p.path } });
  }
  private settle(): void {
    for (let i = 0; !this.stop && i < 200; i++) {
      const q = this.s.ask;
      if (!q || this.s.over || q.title === 'idle' || q.point === 'act' || q.point === 'activate') return;
      const d = this.reply(q);
      if (!d) return;
      this.asked.push(q);
      const r = step(this.s, d);
      this.s = r.state; this.last.push(...r.events); this.ev.push(...r.events);
    }
  }
  private reply(q: Ask): Decision | null {
    for (let i = 0; i < this.answers.length; i++) {
      const a = this.answers[i], u = this.names[a];
      const o = q.options.find((x) => !x.no && (x.id === a || (u !== undefined && (x.u === u || x.id === String(u))))) ?? q.options.find((x) => !x.no && (x.id.includes(a) || x.label.toLowerCase().includes(a.toLowerCase())));
      if (o) { this.answers.splice(i, 1); return { n: q.n, pick: [o.id] }; }
      if (q.domain === 'sel' && u !== undefined) { this.answers.splice(i, 1); return { n: q.n, act: { k: 'sel', sel: [{ u: [u] }] } }; }
    }
    return legal.fallback(this.s, q);
  }
}
/** A target: a letter or uid, several letters, a square [x, y], or { at: [x, y], dir }. */
export type On = string | Uid | string[] | [number, number] | (Omit<Sel, 'at'> & { at?: [number, number] | Sq });

defOps({
  /** One end of round and the start of the next, without Initiative or phases. */
  'test:round'(g, f) {
    if (f.step === 5) return g.pop();
    if (f.step === 0) f.step = 7;
    OPS.battle(g, f);
    if (g.s.stack[g.s.stack.length - 1].op === 'initiative') g.s.stack.pop();
  },
});

/** Sets a board with these combatants, in round 1, with nobody active. Letters in the rows are the keys of `who`. */
export function table(o: TableOpts): Table {
  if (!db) throw new Error('Call `await ready()` first');
  const map = board(o.rows, o);
  const s = emptyState({ seed: o.seed ?? 1, mode: o.mode ?? (Object.values(o.who).some((w) => w.side === 1) ? 'pvpve' : 'pve'), profile: o.profile ?? 'core', scenario: 'test', size: o.size ?? 4 }, map);
  s.apl = o.apl ?? 1; s.round = o.round ?? 1; s.phase = 'party';
  s.scen.$ra = { q: [], done: [] }; s.scen.$now = [];
  const names: Record<string, Uid> = {}, after: ((g: G) => void)[] = [];
  const at = (k: string): Sq => { for (let y = 0; y < o.rows.length; y++) { const x = o.rows[y].indexOf(k); if (x >= 0) return y * map.w + x; } return -1; };
  for (const side of [0, 1] as const) if (Object.values(o.who).some((w) => (w.side ?? (w.m ? 2 : 0)) === side)) s.parties[side] = { side, name: side ? 'Rivals' : 'Party', heroes: [], leader: -1, passed: false, coins: [], x: {} };
  const groups = Math.max(0, ...Object.values(o.who).filter((w) => w.m && (w.side ?? 2) === 2).map((w) => w.group ?? 1));
  for (let i = 0; i < groups; i++) group(s, `Group ${i + 1}`, 0, true);
  for (const [k, w] of Object.entries(o.who)) {
    const side = w.side ?? (w.m && !w.hero ? 2 : 0);
    let u: Unit;
    if (w.m) {
      if (side === 2 && w.asleep) s.groups[(w.group ?? 1) - 1].awake = false;
      u = enlist(s, actor(s, D.profile(w.m), { side, group: side === 2 ? w.group ?? 1 : 0, name: w.name ?? k }));
    } else if (w.hire) u = hireling(s, { id: k, entry: w.hire, name: w.name ?? k, ...(w.rec?.items ? { items: w.rec.items } : {}) } as HirelingRecord, side);
    else {
      const base: HeroRecord = w.hero ? printed(db, w.hero) : { id: k, name: w.name ?? k, anc: '', bg: '', cls: '', lvl: 1, ab: w.plain ?? [0, 0, 0, 0], hpMax: 20, luckMax: 0, nrgMax: 0, wounds: 0, injuries: [], talents: [], powers: [], items: [], fixed: { spd: 5 } };
      u = makeHero(s, { ...base, name: w.name ?? k, ...w.rec }, side);
      s.parties[side]!.heroes.push(u.id);
    }
    names[k] = u.id;
    const sq = at(k);
    if (sq >= 0) stand(s, u, sq);
    if (w.hp !== undefined) { u.hp = w.hp; if (w.hp > u.hpMax) u.hpMax = w.hp; }
    if (w.thp !== undefined) u.thp = w.thp;
    if (w.av !== undefined) u.av = w.av;
    if (w.ap !== undefined) u.ap = w.ap;
    if (w.spd !== undefined) u.spd = w.spd * 2;
    if (w.lvl !== undefined) u.lvl = w.lvl;
    if (w.nrg !== undefined) { u.nrgMax = Math.max(u.nrgMax, w.nrg); u.nrg = w.nrg; }
    if (w.luck !== undefined) { u.luckMax = Math.max(u.luckMax, w.luck); u.luck = w.luck; }
    for (const r of w.rules ?? []) u.rules.push(typeof r === 'string' ? { r, id: s.nextId++, own: -1 } : { r: r.r, id: s.nextId++, own: -1, v: { ...r.v } });
    for (const g of s.groups) if (g.units.includes(u.id)) g.guard = u.sq;
    after.push((g) => { if (w.hidden) addCond(g, u, 'hidden'); for (const c in w.cond ?? {}) { const v = w.cond![c as CondName]; addCond(g, u, c as CondName, typeof v === 'number' ? { d: v } : {}); } });
  }
  touch(s); moved(s);
  s.stack.push({ op: 'test:idle', step: 0, v: {} });
  const g = new G(s); g.listens = () => false;
  for (const f of after) f(g);
  g.pending = [];
  run(g);
  const t = new Table(s, names);
  t.ev = []; t.last = [];
  if (o.dice) t.dice(...o.dice);
  return t;
}

/* ----------------------------------------------------------------- facts */

/** Problems that a legal state never has. An empty list is what you want. */
export function invariants(s: State): string[] {
  const out: string[] = [], seen = new Map<Sq, Uid>(), moving = s.stack.some((f) => f.op === 'move' || f.op === 'forced' || f.op === 'fall');
  for (const u of s.units) {
    if (u.hp < 0 || u.hp > Math.max(u.hpMax, 999)) out.push(`${u.name}: ${u.hp} HP`);
    if (u.ap < 0 || u.nrg < 0 || u.luck < 0 || u.thp < 0) out.push(`${u.name}: AP ${u.ap}, NRG ${u.nrg}, Luck ${u.luck}, THP ${u.thp}`);
    for (const k of ['hp', 'ap', 'nrg', 'luck', 'thp'] as const) if (!Number.isInteger(u[k])) out.push(`${u.name}: ${k} is ${u[k]}`);
    if (u.at === 'in') {
      if (u.sq < 0) { out.push(`${u.name} is on the board without a square`); continue; }
      const n = u.sz < 2 ? 1 : u.sz, w = s.map.w;
      for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) {
        const q = u.sq + dy * w + dx, v = seen.get(q);
        if ((u.sq % w) + dx >= w || q >= w * s.map.h) out.push(`${u.name} is over the edge`);
        if (v !== undefined && !moving && u.hp > 0 && s.units[v].hp > 0) out.push(`${u.name} and ${s.units[v].name} share a square`);
        if (u.hp > 0) seen.set(q, u.id);
      }
    }
  }
  return out;
}
export { C, DATA, EngineError, legal };
export type { Db, Ev, Unit };
