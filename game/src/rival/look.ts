// What a sensible player sees at a glance: who stands where, how hard everyone hits, what is worth having, and what it costs to stand somewhere.
// Everything is an estimate in points. One point is about one HP of a Hero, and COIN points are one coin of the final score. Nothing here reads the
// random streams or anybody's secrets, and every question is asked once for each state.
import { D, type Term } from '../engine/data.ts';
import { avPlan, mult } from '../engine/hp.ts';
import { C } from '../engine/content.ts';
import { actCtx, castCost, castAbility, castCtx, info, isScroll, specsOf } from '../engine/cast.ts';
import { checkOdds } from '../engine/flow.ts';
import { distHalf, sight, SIGHT, type Grid } from '../engine/geom.ts';
import { EXITS } from '../engine/move.ts';
import { interactNo, probe } from '../engine/legal.ts';
import { terms } from '../engine/roll.ts';
import { G2, on } from '../engine/space.ts';
import { lookCtx, rangeOfSpec, shapeOf } from '../engine/target.ts';
import { abilityMod, armed, attacksOf, canReact, freeAp, freeNrg, helpless, reachOf, speed, type Prof } from '../engine/unit.ts';
import { rangeOf } from '../engine/attack.ts';
import { TAG, type DmgType, type Half, type Obj, type Op, type Side, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import { account, J } from '../scenarios/judge.ts';
import { DEF, SCN } from '../scenarios/registry.ts';
import type { Goal } from '../scenarios/types.ts';
import { PLAIN, type Taste } from './taste.ts';
import { ALONE, alone, clockLeft, last, LAST, outlook, plain, QUEST, quest } from './quest.ts';

/** Points for one coin of the final score. */
export const COIN = 6;
/** Half of what it is worth to win, in coins. */
export const STAKE = 8;

export const TUNE: Record<string, number> = { hurt: 0.85, life: 4, hope: 0.16, foe: 3.2, dmg: 0.55, near: 0.28, wake: 0.35, pull: 0.004, haste: 3.4, alone: 4, first: 0.3, held: 0.9, vital: 3 };

/** What draws a Hero who has nothing better to do, in points: the most that it counts for, and what each Move of the way takes off. */
export const DRAW = { most: 4, leg: 0.8 };

/* ------------------------------------------------------------- quick dice */

/** Chances of each amount from 0 up. */
export type Pmf = readonly number[];
const pmfs = new Map<string, Pmf>();
const keep = (k: string, make: () => Pmf): Pmf => { let p = pmfs.get(k); if (!p) { if (pmfs.size > 6000) pmfs.clear(); pmfs.set(k, (p = make())); } return p; };
const conv = (a: Pmf, b: Pmf): number[] => { const o = new Array<number>(Math.min(160, a.length + b.length - 1)).fill(0); for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) o[Math.min(159, i + j)] += a[i] * b[j]; return o; };
export const mean = (p: Pmf): number => { let n = 0; for (let i = 1; i < p.length; i++) n += i * p[i]; return n; };
/** The chance of at least `n`. */
export const atLeast = (p: Pmf, n: number): number => { let x = 0; for (let i = Math.max(0, n); i < p.length; i++) x += p[i]; return x; };
/** One die that explodes on its maximum. `adv`: 1 keeps the higher of two, -1 the lower. */
const die = (d: number, adv: number, boom: boolean): Pmf => keep(`d${d}.${adv}.${boom ? 1 : 0}`, () => {
  const out = new Array<number>(boom ? d * 3 + 1 : d + 1).fill(0), p = (r: number): number => (adv === 0 ? 1 / d : adv > 0 ? (2 * r - 1) / (d * d) : (2 * (d - r) + 1) / (d * d));
  for (let r = 1; r <= d; r++) { if (r < d || !boom) { out[r] += p(r); continue; } for (let x = 1; x <= d; x++) { if (x < d) out[d + x] += p(r) / d; else for (let y = 1; y <= d; y++) out[d + d + y] += p(r) / d / d; } }
  return out;
});
/**
 * The damage that gets through, near enough: dice with their explosion, a natural 1 on a single die that misses, armour, and resistance.
 * The engine's own odds are exact, and ten times slower. They have the last word about an attack that is about to be made.
 */
export function quick(ds: { n: number; d: number }[], flat: number, adv: number, av: number, avd: number[], m = 1, miss = true): Pmf {
  return keep(`${ds.map((x) => `${x.n}d${x.d}`).join('+')}|${flat}|${adv}|${av}|${avd.join()}|${m}|${miss ? 1 : 0}`, () => {
    let sum: Pmf = [1], first = true;
    for (const x of ds) for (let i = 0; i < x.n; i++) { sum = conv(sum, die(x.d, first ? adv : 0, miss)); first = false; }
    let arm: Pmf = [1];
    for (const d of avd) arm = conv(arm, die(d, 0, false));
    const out = new Array<number>(160).fill(0), ones = ds.reduce((n, x) => n + x.n, 0);
    for (let i = 0; i < sum.length; i++) if (sum[i]) for (let j = 0; j < arm.length; j++) if (arm[j]) { const none = miss && ones > 0 && i === ones; out[none ? 0 : Math.min(159, Math.max(0, Math.floor((i + flat - av - j) * m)))] += sum[i] * arm[j]; }
    let e = out.length;
    while (e > 1 && !out[e - 1]) e--;
    return out.slice(0, e);
  });
}

/* ----------------------------------------------------------------- ground */

const floods = new WeakMap<Grid, Map<string, Int16Array>>();
const DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [-1, -1, 0, 1, 1, 1, 0, -1];
/** Walking distance in half inches from the nearest of these squares to every other, with nobody in the way, or -1. Climbs and hazards are counted as detours. */
export function flood(g: Grid, from: readonly Sq[]): Int16Array {
  let m = floods.get(g);
  if (!m) floods.set(g, (m = new Map()));
  const k = from.join(), hit = m.get(k);
  if (hit) return hit;
  if (m.size > 900) m.clear();
  const out = new Int16Array(g.n).fill(-1), { w, h } = g, q: Sq[][] = [];
  const put = (s: Sq, c: number): void => { if (out[s] >= 0 && out[s] <= c) return; out[s] = c; (q[c] ??= []).push(s); };
  for (const s of from) put(s, 0);
  for (let c = 0; c < q.length; c++) for (const s of q[c] ?? []) {
    if (out[s] !== c) continue;
    const x = s % w, y = (s / w) | 0;
    for (let d = 0; d < 8; d++) {
      const X = x + DX[d], Y = y + DY[d];
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const t = Y * w + X;
      if (g.type[t] >= 2) {
        // A gap of 1" or 2" in the ground can be jumped (4.4.9), at 2" for each inch and the risk of a failed Check.
        if (g.tags[t] & TAG.pit) for (let n = 2; n <= 3; n++) {
          const A = x + n * DX[d], B = y + n * DY[d], q2 = B * w + A;
          if (A < 0 || B < 0 || A >= w || B >= h) break;
          if (g.type[q2] < 2) { if (Math.abs(g.elev[q2] - g.elev[s]) <= 1) put(q2, c + n * (d & 1 ? 6 : 4) + 4); break; }
          if (!(g.tags[q2] & TAG.pit)) break;
        }
        continue;
      }
      if (d & 1 && g.type[y * w + X] >= 2 && g.type[Y * w + x] >= 2) continue;
      const up = Math.abs(g.elev[t] - g.elev[s]), step = (d & 1 ? 3 : 2) * (g.tags[t] & TAG.difficult ? 2 : 1);
      put(t, c + step + (up ? (g.tags[t] | g.tags[s]) & TAG.stair ? 0 : up * 4 : 0) + (g.tags[t] & TAG.dangerous ? 12 : 0) + (g.tags[t] & TAG.deep ? 6 : 0));
    }
  }
  m.set(k, out);
  return out;
}
/** Squares of a footprint. */
export const cellsAt = (w: number, sq: Sq, sz: number): Sq[] => { if (sz < 2) return [sq]; const out: Sq[] = []; for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) out.push(sq + y * w + x); return out; };
/** King's moves between two footprints: 1 is adjacent. */
export function gap(w: number, a: Sq, na: number, b: Sq, nb: number): number {
  const ax = a % w, ay = (a / w) | 0, bx = b % w, by = (b / w) | 0, k = (n: number): number => (n < 2 ? 0 : n - 1);
  return Math.max(ax > bx + k(nb) ? ax - bx - k(nb) : bx > ax + k(na) ? bx - ax - k(na) : 0, ay > by + k(nb) ? ay - by - k(nb) : by > ay + k(na) ? by - ay - k(na) : 0);
}

/* ------------------------------------------------------------------- arms */

/** One way of hurting somebody: a weapon, a pair of them, an attack of its own, or a damaging Power. */
export interface Arm {
  id: string; w: number; w2?: number; nat?: string; how: 'melee' | 'ranged' | 'thrown'; power?: string;
  /** Adjacent squares for melee, half inches for the rest. */
  reach: number; range: Half;
  ds: { n: number; d: number }[]; flat: number; type: DmgType;
  ap: number;
  /** Chance that it works at all: a Casting Check. */
  sure: number;
  agile: boolean;
  /** Squares of an area around the target, or 0. */
  area: number;
  /** Usable now, or only after reloading or picking something up. */
  ready: boolean;
}
const ONE = { n: 1, d: 1 };

/** How one enemy bears on us. */
interface Foe {
  u: Unit; arms: Arm[]; from: Int16Array; spd: Half; mon: boolean;
  /** How much of what it can do comes in this round, and how much after it but before our next activation: 1 is all of it. */
  now: number; later: number;
  /** Attacks of a Monster in one go, and AP that walking and attacking share (0: a Monster, one Move is free). */
  hits: number; ap: number;
  /** The number of a Monster Group that still sleeps, and would wake if somebody came near. */
  rest: number;
}
export interface Danger { all: number; now: number; blows: number }
/** `near`: others whom this enemy could turn to instead. `far`: how far away the nearest of them is that a Monster sees. `held`: the HP of the weakest who is Engaged with it. */
interface Bearing { f: Foe; dmg: number[]; near: number; far: Half; held: number; rest: number }
interface Dangers { key: string; foes: Bearing[]; at: (Danger | undefined)[]; shade: (boolean | undefined)[] }
const kept = new WeakMap<Grid, Map<number, Dangers>>(), slows = new WeakMap<Grid, Map<string, Half>>();

export interface GroupSight { n: number; units: Unit[]; hp: number; dpr: number; bounty: number; net: number }

/** What a goal is worth to one Hero at a square: see `Job`. */
export interface Job {
  goal: Goal; obj: Obj | null; worth: number;
  /** A combatant beside whom it is done, and the AP that it takes. */
  unit?: Unit; ap?: number;
  /** AP that go into Checks that fail, on average. */
  tries?: number;
  /** AP that are needed from each square, with `legs` in half inches: to the thing, and from there to the way out. */
  to: Int16Array | null; out: Int16Array | null; outFrom: number;
  /** AP to clear away whoever stands guard. */
  guard: number;
  /** AP that the rival needs to get there first. */
  rival: number;
}

/** How the side that thinks sees things. The scripted player has no taste of its own, and neither has anybody whom it imagines. */
export interface Mood { side: Side; taste: Taste; sees: number; /** See Skill.team. */ team: number; /** Spares whoever is Knocked Out. */ mercy?: boolean }
let mood: Mood | null = null;
/** Runs `f` while one side judges by a taste of its own. Whatever looks at a state for the first time in there keeps that taste. */
export function inMood<T>(m: Mood, f: () => T): T { const was = mood; mood = m; try { return f(); } finally { mood = was; } }

const has = (u: Unit, c: string): boolean => u.cond.some((x) => x.c === c);
export { has };

export class Look {
  readonly s: State; readonly side: Side; readonly g: Grid; readonly w: number;
  /** Ours and theirs, on the board and standing. */
  readonly mine: Unit[] = []; readonly foes: Unit[] = []; readonly mercy: boolean;
  /** Ours who are down, but could be brought back. */
  readonly fallen: Unit[] = [];
  /** Rounds after this one. */
  left: number;
  readonly judge: J | null;
  readonly taste: Taste;
  /** TUNE, or what a party without a rival goes by instead. */
  readonly tune: Record<string, number>;
  /** How much of the danger is seen: 1 is all of it. */
  readonly sees: number;
  /** Is the work shared out among us, and are the enemy's plans spoiled? 1 for the scripted player: shared, and no more. */
  readonly shares: boolean; readonly denies: number;
  /** Does this side think for itself, and not only as the scripted player? */
  readonly moody: boolean;
  private memo = new Map<string, unknown>();
  /** What it is worth to somebody whose plan has been made to be moved so many inches, along the ground or not. */
  readonly hops = new Map<Uid, (d: number, along: boolean) => number>();

  constructor(s: State, side: Side) {
    this.s = s; this.side = side; this.g = G2(s); this.w = s.map.w;
    const m = mood?.side === side ? mood : null;
    this.taste = m?.taste ?? PLAIN; this.sees = m?.sees ?? 1; this.mercy = !!m?.mercy; this.moody = !!m; this.shares = !m || m.team > 1; this.denies = m && m.team > 2 ? 1.5 : 1;
    for (const u of s.units) {
      if (!on(u) || u.still) continue;
      if (u.hp <= 0) { if (u.side === side && u.kind === 'hero' && !s.rules.koIsOut) this.fallen.push(u); continue; }
      if (u.side === side) this.mine.push(u); else if (!u.x?.inert) this.foes.push(u);
    }
    const def = DEF.of(s);
    this.left = Math.max(0, (def?.rounds ?? 8) - s.round);
    this.judge = def && s.parties[0] ? new J(s, def) : null;
    const solo = alone(this);
    if (solo) { this.left = Math.min(this.left, clockLeft(this)); this.taste = { ...this.taste, care: this.taste.care * (last(this) ? QUEST.brave : QUEST.care), keep: this.taste.keep * QUEST.keep }; }
    this.tune = solo ? { ...TUNE, ...ALONE, ...(last(this) ? LAST : {}) } : TUNE;
    // A thing that never moves is nobody's enemy, unless the scenario wants it destroyed: an Orb, an Effigy, the Heartwood.
    for (const g of this.goals()) if (g.k === 'kill' && g.u !== undefined) { const u = s.units[g.u]; if (u?.still && on(u) && u.hp > 0 && u.side !== side && !this.foes.includes(u)) this.foes.push(u); }
  }
  once<T>(k: string, make: () => T): T { let v = this.memo.get(k) as T | undefined; if (v === undefined) { v = make(); this.memo.set(k, v); } return v; }

  /** Is this a contest, that the higher score wins? Otherwise a coin is a coin. */
  get contest(): boolean { return this.s.opts.mode !== 'pve' && !!this.s.parties[1]; }
  /** Coins that are ours already. */
  own(): number { return account(this.s, this.side); }
  /** Our score, less the best of the others. */
  margin(): number {
    return this.once('margin', () => {
      const j = this.judge, of = (x: Side): number => { try { return j?.def.judge.total?.(j, x) ?? account(this.s, x); } catch { return account(this.s, x); } };
      return this.contest ? of(this.side) - of((1 - this.side) as Side) : 0;
    });
  }
  /**
   * Points for so many coins. In a contest they are worth the most where they decide it: near the end, one coin that takes the lead is worth a great
   * deal, and the tenth coin of a lead is worth little.
   */
  coins(n: number): number { return this.taste.coin * this.price2(n); }
  private price2(n: number): number { return this.contest ? COIN * ((0.45 * n) / this.unit + STAKE * (Math.tanh((this.margin() + n) / this.haze) - Math.tanh(this.margin() / this.haze))) : COIN * n * this.purse; }
  /** Without a rival a coin is measured by the unit of the adventure, and against the lives of the party. */
  private get purse(): number { return this.once('purse', () => (alone(this) ? (6 * QUEST.coin) / this.judge!.coin : 1)); }
  /** Walking distance to the nearest of these squares, in half inches, or -1. */
  way(u: Unit, cells: readonly Sq[]): number { return cells.length ? flood(this.g, cells)[u.sq] : -1; }
  /** How dear this battle is: 1 where the Monsters and the treasure are worth about 44 coins together, as in the first scenario, and more where there is more to win. */
  get unit(): number {
    return this.once('unit', () => { let n = 0; for (const u of this.s.units) if (u.mon && !u.mon.noCv) n += u.mon.cv; for (const o of this.s.objs) n += o.cv ?? 0; return Math.max(1, Math.min(12, n / 44)); });
  }
  /** How much the score may still change. */
  get haze(): number {
    return this.once('haze', () => { const n = this.foes.filter((f) => f.kind === 'hero').length; return n || !this.contest ? this.unit * (1.5 + (0.6 + 0.6 * n) * this.left) : Math.max(0.7 * this.unit, -0.6 * this.margin()); });
  }

  /* ------------------------------------------------------------- hitting */

  /** Everything this combatant could hurt somebody with. */
  arms(u: Unit): Arm[] {
    return this.once(`arms${u.id}`, () => {
      const s = this.s, out: Arm[] = [];
      const of = (id: string, a: { w: number; nat?: string; how: Arm['how'] }, p: Prof): Arm => ({
        id, w: a.w, ...(a.nat ? { nat: a.nat } : {}), how: a.how, reach: p.melee ? reachOf(s, u, p) : 0, range: p.melee ? 0 : rangeOf(s, u, p), ds: p.dice.map((t: Term) => ({ n: t.n, d: t.sides })), ap: 1, sure: 1, area: 0,
        flat: p.flat.reduce((n, f) => n + f.n, 0) + p.plus + (p.ab ? (p.ab === 'best' ? Math.max(abilityMod(s, u, 'STR'), abilityMod(s, u, 'DEX')) : abilityMod(s, u, p.ab)) : 0), type: p.dice[0]?.type ?? p.flat[0]?.type ?? 'blunt', agile: p.traits.includes('agile') && !a.nat, ready: armed(u, a),
      });
      for (const a of attacksOf(s, u)) out.push(of(a.nat ? `nat:${a.nat}${a.how === 'melee' ? '' : `/${a.how}`}` : `attack:${a.w}${a.how === 'thrown' ? ':thrown' : ''}`, a, a.p));
      if (u.weapons.length === 2) { const l = out.filter((a) => a.how === 'melee' && a.w >= 0); const ps = attacksOf(s, u).filter((a) => a.how === 'melee' && a.w >= 0); if (l.length === 2 && ps.every((a) => a.p.traits.includes('light'))) out.push({ ...l[0], id: 'attack:0+1', w2: 1 }); }
      if (u.kind !== 'monster') for (const p of u.powers) { const a = this.spell(u, p); if (a) out.push(a); }
      return out;
    });
  }
  /** What a weapon in the pack would do in hand. */
  unpacked(u: Unit, i: number, both: boolean): Arm[] {
    const it = u.items[i], p = it ? D.weapon(it) : null;
    if (!p) return [];
    const s = this.s, ds = (both && p.dice2 ? p.dice2 : p.dice).map((t) => ({ n: t.n, d: t.sides })), flat = (both && p.flat2 ? p.flat2 : p.flat).reduce((n, f) => n + f.n, 0) + p.plus, str = abilityMod(s, u, 'STR'), dex = abilityMod(s, u, 'DEX'), shoots = p.traits.includes('ranged'), type = p.dice[0]?.type ?? 'blunt';
    const arm = (how: Arm['how'], ab: number): Arm => ({ id: `pack:${i}`, w: -8, how, reach: how === 'melee' ? (p.traits.includes('reach') ? 2 : 1) : 0, range: how === 'melee' ? 0 : (p.range ?? 6) * 2, ds, flat: flat + ab, type, ap: 1, sure: 1, agile: false, area: 0, ready: true });
    return shoots ? [arm('ranged', dex)] : [arm('melee', p.traits.includes('finesse') ? dex : str), ...(p.traits.includes('thrown') ? [arm('thrown', Math.max(str, dex))] : [])];
  }
  /** A Power that deals damage, as one more way of hurting somebody. */
  private spell(u: Unit, id: string): Arm | null {
    const s = this.s, P = C.powers.get(id);
    if (!P || P.spec.react || isScroll(id)) return null;
    const specs = specsOf(P.spec), t = specs.find((x) => x.t === 'unit' || x.t === 'area' || x.t === 'point');
    if (!t || (t.t === 'unit' && t.who !== undefined && t.who !== 'enemy' && t.who !== 'any' && t.who !== 'other')) return null;
    const c = castCtx(id, u), e = lookCtx(s, c), ds: Arm['ds'] = [];
    let flat = 0, type: DmgType | null = null;
    const walk = (ops: Op[], p: number): void => { for (const o of ops) {
      if (o.op === 'damage' && o.to !== 'self') { try { const r = terms(o.roll, 'blunt', e); if (p > 0.5 || !type) { for (const d of r.base) ds.push({ n: d.n, d: d.sides }); flat += r.flat.reduce((n, f) => n + f.n, 0); } } catch { ds.push(ONE); } type ??= /^[a-z]+$/.test(o.type) ? (o.type as DmgType) : 'blunt'; }
      const x = o as unknown as Record<string, unknown>;
      for (const k of ['then', 'do', 'fail'] as const) if (Array.isArray(x[k])) walk(x[k] as Op[], k === 'fail' ? p * 0.5 : p);
    } };
    walk(P.spec.do, 1);
    if (!type) return null;
    const cost = castCost(s, u, id), r = t.t === 'unit' || t.range !== undefined ? rangeOfSpec(s, u, t, c) : 0;
    if (cost.nrg > freeNrg(u)) return null;
    let area = 0;
    if (t.t === 'area') { const sh = shapeOf(s, t, c); area = !sh ? 1 : 'burst' in sh ? Number(sh.burst) : 'aura' in sh ? Number(sh.aura) : 'cone' in sh ? Number(sh.cone) / 2 : 2; if (sh && 'cone' in sh) return { id: `power:${id}`, w: -9, how: 'ranged', power: id, reach: 0, range: Number(sh.cone) * 2, ds, flat, type, ap: cost.ap, sure: this.casts(u, id), agile: false, area, ready: true }; if (sh && 'aura' in sh) return { id: `power:${id}`, w: -9, how: 'ranged', power: id, reach: 0, range: Number(sh.aura) * 2, ds, flat, type, ap: cost.ap, sure: this.casts(u, id), agile: false, area, ready: true }; }
    return { id: `power:${id}`, w: -9, how: r === 'melee' ? 'melee' : 'ranged', power: id, reach: r === 'melee' ? 1 : 0, range: typeof r === 'number' ? r + (area ? area : 0) : 0, ds, flat, type, ap: cost.ap, sure: this.casts(u, id), agile: false, area, ready: true };
  }
  /** Chance of a Casting Check, without what the moment adds: 12 or more with the ability. */
  casts(u: Unit, id: string): number { const n = abilityMod(this.s, u, castAbility(info(id).trad)); return Math.max(0.05, Math.min(0.95, (9 + n) / 20)); }

  private armour(t: Unit): { n: number; ds: number[] } { return this.once(`av${t.id}`, () => { const p = avPlan(this.s, t, null, -1, false); return { n: p.n, ds: p.dice.map((d) => d.d) }; }); }
  /** What armour takes off a blow, on average. */
  mail(t: Unit): number { const a = this.armour(t); return a.n + a.ds.reduce((n, d) => n + (d + 1) / 2, 0); }
  private resist(t: Unit, type: DmgType): number { return this.once(`rs${t.id}${type}`, () => mult(this.s, t, type, null, -1).m); }
  /** What one use of an arm does to somebody, before the Casting Check. */
  hit(a: Arm, t: Unit, adv: number): Pmf {
    const phys = a.type === 'blunt' || a.type === 'piercing' || a.type === 'slashing', av = this.armour(t);
    return quick(a.ds, a.flat, a.w2 !== undefined ? Math.min(1, adv + 1) : adv, phys ? av.n : 0, phys ? av.ds : [], this.resist(t, a.type), !a.power);
  }
  avg(a: Arm, t: Unit, adv = 0): number { return mean(this.hit(a, t, adv)) * a.sure; }

  /* ------------------------------------------------------------- worth */

  /** Damage in one round, roughly, against the usual kind of target. */
  dpr(u: Unit): number {
    return this.once(`dpr${u.id}`, () => {
      if (helpless(this.s, u)) return 0;
      const vs = u.side === this.side ? this.foes : this.mine, l = vs.length ? vs : this.mine;
      let best = 0;
      for (const a of this.arms(u)) { let n = 0; for (const t of l.slice(0, 4)) n += this.avg(a, t); n /= Math.max(1, Math.min(4, l.length)); if (a.area) n *= 1.5; best = Math.max(best, n / Math.max(1, a.ap)); }
      return u.kind === 'monster' ? best * this.strikes(u) : best * (u.kind === 'hero' ? 2 : 1.6);
    });
  }
  /**
   * How far along somebody is on that square, in points: what draws them, less the way that is left by real walking distance. It settles what is worth the
   * same otherwise, so that whoever has nothing else to do comes closer to the objective, to what was dropped, or to the fight, and never walks back.
   */
  draw(u: Unit, sq: Sq): number { return this.lead(u, sq).v; }
  /** The same, with the thing or the combatant that draws them the most from there. */
  lead(u: Unit, sq: Sq): { v: number; o?: number; u?: Uid } {
    if (sq < 0 || u.kind !== 'hero' || !this.moody) return { v: 0 };
    const l = this.once(`draw${u.id}`, () => {
      const spd = this.pace(u), out: { to: Int16Array; off: Half; v: number; o?: number; u?: Uid }[] = [], jobs = this.jobs(u), exit = jobs.find((j) => j.goal.k === 'exit' && j.out);
      if (exit && (u.carry.length || (!this.contest && outlook(this) !== 'on'))) return { spd, out: [{ to: exit.out!, off: 0, v: DRAW.most }] };
      const top = Math.max(1e-6, ...jobs.map((j) => j.worth)), time = 3 * this.left + Math.max(0, u.acted && !u.acting ? 0 : freeAp(u));
      let reach = 3; for (const a of this.arms(u)) if (a.ready) reach = Math.max(reach, a.how === 'melee' ? a.reach * 3 : a.range);
      for (const j of jobs) {
        if (j.goal.k === 'exit' || j.goal.k === 'spare' || !j.to || j.worth <= 0 || j.to[u.sq] < 0) continue;
        const fight = j.goal.k === 'kill' || j.goal.k === 'deny', off = fight ? reach : j.goal.enter ? 0 : j.goal.k === 'hold' || j.goal.k === 'guard' ? 2 : 3;
        if (Math.ceil(Math.max(0, j.to[u.sq] - off) / spd) + (j.goal.k === 'carry' ? Math.ceil(Math.max(0, j.outFrom) / this.laden(u, j.obj)) : 0) > time) continue;
        out.push({ to: j.to, off, v: DRAW.most * (0.4 + (0.6 * j.worth) / top), ...(j.obj ? { o: j.obj.id } : j.goal.u !== undefined ? { u: j.goal.u } : {}) });
      }
      for (const t of this.foes) if (!t.still && (t.kind === 'hero' || this.s.groups[t.group - 1]?.awake)) out.push({ to: flood(this.g, [t.sq]), off: reach, v: DRAW.most * 0.4, u: t.id });
      // Within reach of several things every square would be as good as the next, so what is worth the most always draws a little as well.
      const main = out.filter((x) => x.v > DRAW.most * 0.4).sort((a, b) => b.v - a.v)[0];
      return { spd, out, ...(main ? { main } : {}) };
    }) as { spd: number; out: { to: Int16Array; off: Half; v: number; o?: number; u?: Uid }[]; main?: { to: Int16Array; off: Half } };
    let best: { v: number; o?: number; u?: Uid } = { v: l.out.length ? -DRAW.most * 2 : 0 };
    // Whoever has done nothing but walk since they left a square does not go back to it.
    const been = this.once(`been${u.id}`, () => { const t = (u.acting ? u.x?.trail : undefined) as Sq[] | undefined, moves = ((u.x?.acts ?? []) as number[]).length; return t && moves && u.spentAp <= moves ? t.filter((_, i) => t[i - 1] === -1) : []; });
    if (been.includes(sq) && sq !== u.sq) return { v: best.v - DRAW.most };
    for (const x of l.out) if (x.to[sq] >= 0) { const v = x.v - (DRAW.leg * Math.max(0, x.to[sq] - x.off)) / l.spd; if (v > best.v) best = { v, ...(x.o === undefined ? {} : { o: x.o }), ...(x.u === undefined ? {} : { u: x.u }) }; }
    if (l.main) best = { ...best, v: best.v - (l.main.to[sq] >= 0 ? (DRAW.leg * 0.5 * Math.max(0, l.main.to[sq] - l.main.off)) / l.spd : DRAW.most) };
    return best;
  }
  /** Would the battle be won at once by whoever leaves with this thing? */
  decides(o: Obj): boolean {
    return this.once(`decides${o.id}`, () => {
      const f = this.judge?.def.judge;
      if (!f?.winner || !f.ends || !this.contest || o.gone) return false;
      try { const j = new J({ ...this.s, objs: this.s.objs.map((x) => (x.id === o.id ? { ...x, gone: true, held: -1, owner: this.side as 0 | 1, x: { ...x.x, out: 1 } } : x)) }, this.judge!.def); return !!f.ends(j) && f.winner(j) === this.side; } catch { return false; }
    });
  }
  /** Will this combatant get to attack anybody before the round is over? 1 if so, and less the farther everybody is. */
  fights(u: Unit): number {
    return this.once(`fights${u.id}`, () => {
      if (u.sq < 0) return 0.2;
      const ap = u.kind === 'monster' ? 2 : u.acted && !u.acting ? 0 : Math.max(0, freeAp(u)), l = u.side === this.side ? this.foes : this.mine, spd = this.pace(u);
      if (ap <= 0) return 0.25;
      let best = 99;
      for (const a of this.arms(u)) if (!a.power || a.ready) for (const t of l) best = Math.min(best, Math.ceil(Math.max(0, a.how === 'melee' ? (gap(this.w, u.sq, u.sz, t.sq, t.sz) <= a.reach ? 0 : distHalf(this.w, u.sq, u.sz, t.sq, t.sz) - a.reach * 2) : distHalf(this.w, u.sq, u.sz, t.sq, t.sz) - a.range) / spd));
      return best >= ap ? 0.2 : 1 - best * 0.2;
    });
  }
  /** Does anybody threaten this combatant? 1 if so, and less if nobody is near. */
  met(u: Unit): number { return u.side === this.side && u.sq >= 0 ? Math.min(1, 0.25 + this.danger(u, u.sq).blows * 0.6) : u.sq < 0 ? 0.3 : 0.8; }
  /** Attacks of a Monster in one activation. */
  strikes(u: Unit): number { return u.mon?.boss ? 3 : (u.mon?.lvl ?? 1) >= 4 ? 2 : 1; }
  /** Coins that somebody carries. */
  loot(u: Unit): number { let n = 0; for (const i of u.carry) n += this.s.objs[i]?.cv ?? 0; return n; }
  /** What any damage to this enemy costs us, because the scenario wants it spared. */
  spares(t: Unit): number { return this.once(`spare${t.id}`, () => this.goals().reduce((n, g) => n + (g.k === 'spare' && g.u === t.id ? this.coins(g.worth) : 0), 0)); }
  /** What it is worth to us to see this enemy fall: less than nothing for one who is to be spared. */
  kill(t: Unit): number { return this.falling(t) - this.spares(t); }
  private falling(t: Unit): number {
    return this.once(`kill${t.id}`, () => {
      const rest = Math.min(2.5, this.left + 0.4);
      if (t.kind === 'monster') {
        const g = this.s.groups[t.group - 1], cv = t.mon && !t.mon.noCv ? t.mon.cv : 0, n = (cv ? this.coins(cv) : 0) + 1 + this.dpr(t) * rest * 0.5 + this.wanted(t);
        // Those who sleep hurt nobody. Whether they are worth waking is a question about the whole group.
        return g && !g.awake ? Math.max(0, n + Math.min(0, this.group(g.n).net) * 0.4) : n;
      }
      if (t.kind !== 'hero') return 2 + this.dpr(t) * rest * 0.5 + this.wanted(t);
      return this.taste.blood * (4 + Math.min(4, this.left + 0.6) * TUNE.foe * Math.max(0.5, Math.min(1.6, this.dpr(t) / 8)) + (t.nrg ? 1 : 0)) + this.coins(this.loot(t)) * 0.8 + this.wanted(t) + this.taste.focus * this.eyed(t);
    });
  }
  /** From 0 to 1: how much this rival is everybody's target, because most of us reach them and they are hurt already. */
  private eyed(t: Unit): number {
    let n = 0;
    for (const u of this.mine) if (u.kind === 'hero' && distHalf(this.w, u.sq, u.sz, t.sq, t.sz) <= this.pace(u) * 2 + 4) n++;
    return (1.4 - Math.min(1, (t.hp + t.thp) / Math.max(1, t.hpMax))) * Math.min(1, n / 2);
  }
  /** What a goal of the scenario adds for this enemy, and for whoever stands in the way of one. */
  private wanted(t: Unit): number {
    let n = 0;
    for (const g of this.goals()) {
      if (g.k === 'kill' && g.u === t.id) n += this.coins(g.worth);
      else if (g.k === 'deny' && g.u === t.id) n += t.carry.length ? this.coins(g.worth) * 0.5 * (this.denies - 1) : this.coins(g.worth) * 0.5;
      else if (g.obj !== undefined && t.side === 2) { const o = this.s.objs[g.obj]; if (o && o.held < 0 && o.sq >= 0 && gap(this.w, o.sq, 1, t.sq, t.sz) <= 2) n += Math.min(4, g.worth * 0.35); }
    }
    return n;
  }
  /** On the way home, whoever falls does not come home: what their way out is worth is lost with them. */
  private owed(u: Unit): number {
    if (this.contest || !this.judge || outlook(this) === 'on') return 0;
    let n = 0;
    for (const g of this.goals()) if (g.k === 'exit' && (g.who === undefined || g.who === u.id)) n = Math.max(n, g.worth);
    return QUEST.home * this.coins(n);
  }
  /** What it costs us to fall: all that this combatant could still do, and what they carry. */
  life(u: Unit): number { return this.once(`life${u.id}`, () => (u.kind === 'hero' ? this.owed(u) + (this.contest ? 2 : 8) + Math.min(4, this.left) * this.tune.life + this.coins(this.loot(u)) * 0.95 + (this.mine.length <= 1 && this.left > 0 ? 6 : 0) + (this.contest ? 0 : u.wounds * QUEST.wound) : 2 + Math.min(3, this.left))); }
  hurt(u: Unit): number { return (u.kind === 'hero' ? TUNE.hurt : 0.3) * this.taste.care; }
  /** A blow against an enemy, in points: most of it for the last HP. */
  blow(t: Unit, p: Pmf, sure = 1): number {
    // Whoever lies there already is worth a blow only if somebody could still bring them back.
    if (t.hp <= 0 && this.mercy && t.kind === 'hero') return p.length > 1 ? -8 * sure : 0;
    if (t.hp <= 0) return p.length > 1 ? sure * this.kill(t) * (this.left > 0 ? 0.25 : 0) : 0;
    const hp = t.hp + t.thp, spare = this.spares(t), k = this.kill(t) + spare;
    let n = 0, any = 0;
    for (let i = 1; i < p.length; i++) { n += p[i] * (i >= hp ? 1 : (TUNE.dmg * i) / hp); any += p[i]; }
    return (n * k - any * spare) * sure;
  }
  /** A blow against one of ours. */
  wound(t: Unit, p: Pmf, sure = 1): number {
    const hp = t.hp + t.thp;
    let n = 0;
    for (let i = 1; i < p.length; i++) n += p[i] * (i >= hp ? hp * this.hurt(t) + this.life(t) : i * this.hurt(t) * (1 + (0.5 * i) / hp));
    return n * sure;
  }

  /** Is it worth waking them? Their coins and what they guard, less what they do to us until they are dead. */
  group(n: number): GroupSight {
    return this.once(`grp${n}`, () => {
      const g = this.s.groups[n - 1], l = g.units.map((i) => this.s.units[i]).filter((u) => on(u) && u.hp > 0), hp = l.reduce((a, u) => a + u.hp + 1, 0);
      let dpr = 0; for (const u of l) dpr += this.dpr(u);
      let bounty = this.coins(l.reduce((a, u) => a + (u.mon && !u.mon.noCv ? u.mon.cv : 0), 0)) * 0.85;
      for (const o of this.goals()) if (o.obj !== undefined) { const x = this.s.objs[o.obj]; if (x && x.held < 0 && l.some((u) => gap(this.w, u.sq, u.sz, x.sq, 1) <= 2)) bounty += this.coins(o.worth) * 0.5; }
      let ours = 0, pool = 0;
      for (const u of this.mine) { const far = l.length ? flood(this.g, [u.sq])[l[0].sq] : 0, near = far < 0 ? 0 : far <= 24 ? 1 : far <= 40 ? 0.6 : 0.25; ours += this.dpr(u) * near; pool += u.hp * near; }
      // Others who are awake already keep us busy.
      let busy = 0; for (const u of this.foes) if (u.kind === 'monster' && this.s.groups[u.group - 1]?.awake && this.near(u, 12)) busy += u.hp;
      const t = ours > 0 ? (hp + busy * 0.7) / ours : 9, done = Math.min(1, (this.left + 0.8) / Math.max(0.5, t)), harm = dpr * (Math.min(t, this.left + 1) * 0.55 + 0.2), much = pool > 0 ? harm / pool : 9;
      return { n, units: l, hp, dpr, bounty, net: bounty * done * done - harm * (1 + Math.max(0, much - 0.45) * 3) };
    });
  }
  /** Is somebody of ours within so many half inches? */
  near(u: Unit, d: Half): boolean { for (const x of this.mine) if (distHalf(this.w, x.sq, x.sz, u.sq, u.sz) <= d) return true; return false; }

  /* ------------------------------------------------------------- danger */

  /** Enemies who can still do something to us, and what they reach. */
  private enemies(): Foe[] {
    return this.once('enemies', () => {
      const s = this.s, out: Foe[] = [], past = s.phase === 'monster' || s.phase === 'end' || (s.monstersFirst && s.phase === 'party'), more = this.left > 0 ? 1 : 0;
      for (const u of this.foes) {
        const mon = u.kind === 'monster', g = mon ? s.groups[u.group - 1] : null;
        if (has(u, 'sleeping') || has(u, 'stunned')) continue;
        const arms = this.arms(u).filter((a) => a.ready || mon);
        if (!arms.length) continue;
        // Every Monster acts once between two activations of ours: later in this round, or in the next one. A Hero may do both.
        const done = mon ? past || !!g?.acted : u.acted || (u.acting ? freeAp(u) <= 0 : u.ap <= 0);
        out.push({ u, mon, arms, from: flood(this.g, [u.sq]), spd: has(u, 'immobilized') ? 1 : this.pace(u), now: done ? 0 : 1, later: more * (mon ? (done ? 0.9 : 0) : 0.15), hits: this.strikes(u), rest: g && !g.awake ? g.n : 0, ap: mon ? 0 : done ? 3 : u.acting ? freeAp(u) : Math.max(1, u.ap) });
      }
      return out;
    });
  }
  /** Who wakes a sleeping group from where they stand now: at the latest it looks around at the start of the Monster Phase (9.4). */
  up(n: number): Uid[] {
    return this.once(`up${n}`, () => { const l = this.group(n).units; return [...this.mine, ...this.foes].filter((y) => y.kind !== 'monster' && this.hears(l, y.sq, y.sz, has(y, 'hidden'))).map((y) => y.id); });
  }
  /** Would these Monsters wake for somebody on that square? */
  hears(at: readonly Unit[], sq: Sq, sz: number, quiet: boolean): boolean {
    for (const m of at) { const d = distHalf(this.w, m.sq, m.sz, sq, sz as 1); if (quiet ? d <= 4 : d <= 12 || (d <= 24 && sight(this.g, m.sq, sq) >= SIGHT.cover)) return true; }
    return false;
  }
  /** What the enemies do to `u` if it ends up on a square: the expected damage before its next activation, the part of it that comes this round, and in how many blows. */
  danger(u: Unit, sq: Sq): Danger {
    const m = this.once(`danger${u.id}`, () => this.dangers(u)), d = m.at[sq] ??= this.bears(m, u, sq), k = this.sees;
    return k === 1 ? d : { all: d.all * k, now: d.now * k, blows: d.blows * k };
  }
  /**
   * The same enemies bear on somebody in the same way before and after a step, so the answers are kept from one question to the next for as long as
   * nothing that they rest on has changed. Whether one of the others is Hidden is part of that: it decides whom a Monster sees, and who wakes one.
   */
  private dangers(u: Unit): Dangers {
    const s = this.s, bare = (x: Unit): unknown => ({ ...x, hp: x.hp * 2 <= x.hpMax ? 1 : 2, thp: 0, dmgBy: 0, stats: 0 }), others = [...this.mine, ...this.foes].filter((x) => x !== u && x.kind !== 'monster');
    const key = `${s.round}|${s.phase}|${this.side}|${s.global.length}|${this.once('foesKey', () => JSON.stringify(this.foes.map(bare)) + JSON.stringify(s.zones) + s.groups.map((g) => `${g.awake ? 1 : 0}${g.acted ? 1 : 0}`).join())}|${JSON.stringify([u.items, u.weapons, u.cond, u.rules, u.sz, u.hp])}|${others.map((x) => `${x.sq}.${x.hp}.${x.sz}.${x.rules.length}.${x.cond.map((c) => c.c).join('+')}`).join()}`;
    let g = kept.get(this.g);
    if (!g) kept.set(this.g, (g = new Map()));
    const was = g.get(u.id * 4 + this.side);
    if (was?.key === key) return was;
    const f = this.enemies().map((e): Bearing => {
      let near = 0, far = 999, held = 0;
      if (e.mon) for (const x of others) {
        const d = distHalf(this.w, e.u.sq, e.u.sz, x.sq, x.sz);
        if (gap(this.w, e.u.sq, e.u.sz, x.sq, x.sz) <= 1) held = held ? Math.min(held, x.hp) : x.hp;
        if (d < far && !has(x, 'hidden') && sight(this.g, e.u.sq, x.sq) >= SIGHT.cover) far = d;
      } else for (const x of [...this.mine, ...this.foes]) if (x !== u && x !== e.u && x.side !== e.u.side) { const z = e.from[x.sq]; if (z >= 0 && z <= e.spd * 2 + 4) near += x.kind !== 'monster' ? 1 : s.groups[x.group - 1]?.awake ? 0.8 : 0.3; }
      // A copy: the figure itself walks on when the battle is played ahead, and this is kept for where it stands now.
      return { f: { ...e, u: { ...e.u } }, dmg: e.arms.map((a) => this.avg(a, u)), near, far, held, rest: e.rest && !this.up(e.rest).some((i) => i !== u.id) ? e.rest : 0 };
    }).filter((x) => x.dmg.some((n) => n > 0));
    const m: Dangers = { key, foes: f, at: new Array(this.g.n), shade: new Array(this.g.n) };
    g.set(u.id * 4 + this.side, m);
    return m;
  }
  /** Would somebody who is Hidden stay so on that square (5.9)? Nobody may see them without Cover, and nobody with LOS may be close. */
  shade(u: Unit, sq: Sq, m = this.once(`danger${u.id}`, () => this.dangers(u))): boolean {
    return (m.shade[sq] ??= this.foes.every((e) => { if (e.still) return true; if (gap(this.w, e.sq, e.sz, sq, u.sz) <= 1) return false; const v = sight(this.g, e.sq, sq); return v < SIGHT.cover || ((v === SIGHT.cover || !!this.g.hide[sq]) && distHalf(this.w, e.sq, e.sz, sq, u.sz) > 4); }));
  }
  private bears(m: Dangers, u: Unit, sq: Sq): Danger {
    let all = 0, now = 0, blows = 0;
    const w = this.w, g = this.g, quiet = has(u, 'hidden') && this.shade(u, sq, m), woken: boolean[] = [];
    for (const { f, dmg, near, far: other, held, rest } of m.foes) {
      const walk = f.from[sq] < 0 ? 999 : f.from[sq], e = f.u, close = gap(w, e.sq, e.sz, sq, u.sz), off = distHalf(w, e.sq, e.sz, sq, u.sz), see = close <= 1 ? SIGHT.clear : sight(g, e.sq, sq);
      let best = 0, count = 0;
      for (let i = 0; i < dmg.length; i++) {
        const a = f.arms[i];
        if (!dmg[i]) continue;
        let steps: number, ease = 1;
        if (a.how === 'melee') { const need = close <= a.reach ? 0 : walk - a.reach * 2.5; steps = need <= 0 ? 0 : Math.ceil(need / f.spd); if (steps >= (f.ap || 2)) continue; } else {
          if (off > a.range + f.spd * 2) continue;
          steps = off > a.range ? Math.ceil((off - a.range) / f.spd) : see >= SIGHT.cover ? 0 : 1;
          if (steps >= (f.ap || 2)) continue;
          if (close <= 1) ease = 0.8; else if (see === SIGHT.cover || g.hide[sq]) ease = 0.72; else if (see < SIGHT.cover) ease = 0.6;
        }
        const n = f.ap ? Math.floor((f.ap - steps) / Math.max(1, a.ap)) : f.hits;
        if (n <= 0) continue;
        const x = dmg[i] * ease * (1 + (n - 1) * 0.65);
        if (x > best) { best = x; count = Math.min(2.5, n); }
      }
      if (!best || (rest && !(woken[rest] ??= this.hears(this.group(rest).units, sq, u.sz, quiet)))) continue;
      let share: number;
      if (f.mon) {
        // Step 2 of their script: the weakest who is Engaged. Step 3: the nearest in sight. The shares are what 90 battles of the bot showed: Monsters
        // fall before they act, others step closer, and somebody stands in the way.
        const d = off - other;
        if (close <= 1) share = !held || u.hp < held ? 0.55 : u.hp === held ? 0.4 : 0.25;
        else if (held) share = 0.08;
        else if (see < SIGHT.cover || (quiet && off > 4)) share = 0.03;
        else share = 0.4 / (1 + Math.exp((d - 1.5) / 1.5)) + (d <= 8 ? 0.05 : 0.01);
      } else share = (0.42 / (1 + 0.06 * near)) * (quiet && close > 1 ? 0.4 : 1);
      all += best * share * (f.now + f.later); now += best * share * f.now; blows += count * share * f.now;
    }
    for (const z of this.s.zones) if (z.hazard && z.cells.includes(sq)) all += 4;
    return { all, now, blows };
  }
  /** What the taste of this side adds to a square: distance, Cover, and height for whoever shoots, and Monsters who have somebody else to turn to. */
  site(u: Unit, sq: Sq): number {
    const { far, lure, near: close } = this.taste;
    if ((!far && !lure && !close) || u.kind !== 'hero') return 0;
    let n = 0;
    if (close) { let k = 0; for (const x of this.mine) if (x !== u && x.kind === 'hero') k += Math.max(0, 1 - Math.max(0, distHalf(this.w, x.sq, x.sz, sq, u.sz) - 4) / 16); n += close * Math.min(2, k); }
    if (far) {
      const shoots = this.once(`shoots${u.id}`, () => { let a = 0, b = 0; for (const x of this.arms(u)) { const v = mean(quick(x.ds, x.flat, 0, 0, [])) * x.sure; if (x.how === 'melee') a = Math.max(a, v); else b = Math.max(b, v); } return b >= a * 0.8; });
      if (shoots) { let near = 99, open = 0; for (const f of this.foes) { if (f.kind === 'monster' && !this.s.groups[f.group - 1]?.awake) continue; near = Math.min(near, distHalf(this.w, f.sq, f.sz, sq, u.sz)); if (sight(this.g, f.sq, sq) === SIGHT.clear) open++; } n += far * (Math.min(1, near / 26) - Math.min(1, open * 0.2) + (this.g.elev[sq] > 0 ? 0.3 : 0)); }
    }
    if (lure) for (const f of this.foes) if (f.kind === 'monster' && this.s.groups[f.group - 1]?.awake) {
      const d = distHalf(this.w, f.sq, f.sz, sq, u.sz);
      let other = 99; for (const x of this.foes) if (x.kind === 'hero') other = Math.min(other, distHalf(this.w, f.sq, f.sz, x.sq, x.sz));
      if (other < 30) n += lure * 0.5 * Math.max(-1, Math.min(1, (d - other) / 6));
    }
    return n;
  }
  /** The price of being there, in points. `extra` is damage that is already on its way. */
  price(u: Unit, sq: Sq, extra = 0): number {
    const d = this.danger(u, sq).all + extra;
    return d * this.hurt(u) + falls(d, u.hp + u.thp) * this.life(u);
  }

  /* -------------------------------------------------------------- goals */

  /** What the scenario and its Secondary Objectives want done, before the party has thought about it. */
  private get asked(): Goal[] {
    return this.once('asked', () => {
      const j = this.judge, out: Goal[] = [];
      if (!j) return out;
      try { out.push(...(j.def.goals?.(j, this.side) ?? [])); for (const id of (this.s.scen.sec ?? []) as string[]) out.push(...(SCN.secondaries.get(id)?.goals?.(j, this.side) ?? [])); } catch { /* A scenario may ask about something that a view hides. */ }
      if (alone(this)) return plain(this, out);
      // Whatever has a price has to come out to count, also where no list of goals names it: treasure from a trapped pile, or what somebody dropped.
      const price = (o: Obj): number => (o.cv ?? 0) + (typeof o.x?.coins === 'number' ? o.x.coins : 0);
      for (const o of this.s.objs) {
        const n = o.gone ? 0 : price(o), u = o.held >= 0 ? this.s.units[o.held] : undefined;
        if (!n || (u ? u.side !== this.side || out.some((g) => g.k === 'exit' && (g.who === undefined || g.who === u.id)) : o.kind !== 'loot' || out.some((g) => g.obj === o.id))) continue;
        out.push(u ? { k: 'exit', who: u.id, worth: n } : { k: 'carry', obj: o.id, worth: n });
      }
      return out;
    });
  }
  goals(): Goal[] {
    return this.once('goals', () => {
      const j = this.judge, out = this.asked;
      if (!j) return out;
      // A Treasure roll brought 19 coins on average at APL 1, and never less than 11. Where coins do not decide the battle, they are only kept.
      return (alone(this) ? quest(this, out) : out).map((g) => { const o = g.k === 'use' && g.obj !== undefined ? this.s.objs[g.obj] : null, n = typeof o?.x?.n === 'number' && o.x.mode !== undefined ? o.x.n * j.coin * (j.def.judge.winner ? 1.3 : 2) : 0; return n > g.worth ? { ...g, worth: n } : g; });
    });
  }
  /** What each half inch of the way to a goal takes off its worth. With no rival left there is nothing to wait for: the Monsters only come closer. */
  get pull(): number {
    return this.once('pull', () => {
      if (this.foes.some((f) => f.kind === 'hero')) return TUNE.pull;
      // Alone, the longest way out may cost at most half of what is carried, or nobody would touch what has to go across the whole board (13008).
      const u = this.mine.find((x) => x.kind === 'hero'), x = u && this.exits(u);
      let far = 1;
      if (x?.cells.length) for (const d of flood(this.g, x.cells)) if (d > far) far = d;
      return Math.min(TUNE.pull * TUNE.alone, 0.5 / far);
    });
  }
  exits(u: Unit): { cells: Sq[]; cost: Half; kind: string } | null { return this.once(`exit${u.id}`, () => EXITS.of(this.s, u) as { cells: Sq[]; cost: Half; kind: string } | null); }

  /** The way out for this Hero with a thing in their arms, where there is none without it. */
  private beyond(u: Unit, o: Obj): Int16Array | null {
    return this.once(`beyond${u.id}.${o.id}`, () => { const by = { ...u, carry: [...u.carry, o.id] }, x = EXITS.of({ ...this.s, units: this.s.units.map((y) => (y.id === u.id ? by : y)), objs: this.s.objs.map((y) => (y.id === o.id ? { ...y, held: u.id } : y)) }, by) as { cells: Sq[] } | null; return x?.cells.length ? flood(this.g, x.cells) : null; });
  }
  /** Could this Hero do that with a thing, if they stood beside it? What asks for the ground under the Hero is judged from the place of the thing itself (14685). */
  private may(u: Unit, o: Obj, how: string): boolean {
    const s = this.s;
    if (interactNo(probe(s), u, o, how, true) === null) return true;
    if (!C.acts.get(how)?.spec.if?.includes('terrain(self')) return false;
    const t: State = { ...s, units: s.units.map((x) => (x.id === u.id ? { ...x, sq: o.sq } : x)) };
    return interactNo(probe(t), t.units[u.id], o, how, true) === null;
  }
  /** Without a rival nothing makes up for an objective that is not met (10.5.10): what the scenario itself asks for counts for more than its coins. */
  private vital(g: Goal): number {
    if (this.contest) return 1;
    if (g.k === 'kill' || g.k === 'deny' || (g.obj !== undefined && this.s.objs[g.obj]?.kind === 'chest')) return 1;
    return g.worth >= 1.5 * (this.judge?.coin ?? 1e9) ? this.tune.vital : 1;
  }
  /** The chance that this Hero passes the Check that an act begins with, or 1 without one. */
  private chance(u: Unit, ops: readonly Op[]): number {
    const k = ops.find((x) => x.op === 'check');
    if (k?.op !== 'check' || k.who !== 'self' || !k.pass) return 1;
    return this.once(`check${u.id}.${String(k.ab)}.${k.against ?? ''}`, () => { try { return checkOdds(probe(this.s), { u: u.id, ab: k.ab === 'cast' ? 'INT' : k.ab === 'best' ? ['STR', 'DEX', 'INT', 'SPI'] : k.ab, kind: 'check', why: '', against: k.against }) / 400; } catch { return 0.5; } });
  }
  /** Alone, all of the work has to be done, and not only the next piece of it: AP that each of us still owes to it, with the way out. */
  get backlog(): number {
    return this.once('backlog', () => {
      const j = this.judge, heroes = this.mine.filter((u) => u.kind === 'hero');
      if (this.contest || !j || !heroes.length) return 0;
      let n = 0, dpa = 0, out = 0;
      for (const u of this.mine) dpa += this.dpr(u) / 2;
      for (const g of this.asked) {
        // Chests and other small change can wait.
        if (g.k === 'exit' || g.k === 'spare' || g.k === 'guard' || g.worth < 1.5 * j.coin) continue;
        if (g.k === 'kill' || g.k === 'deny') { const t = g.u === undefined ? null : this.s.units[g.u]; if (t && on(t)) n += Math.min(12, ((t.hp + t.thp + 2) / Math.max(1, dpa)) * heroes.length); continue; }
        n += 4;
      }
      for (const u of heroes) { const x = this.exits(u), d = x ? this.way(u, x.cells) : -1; if (x && d >= 0) out = Math.max(out, (d + x.cost) / this.pace(u)); }
      return n / heroes.length + out * 0.7;
    });
  }
  /** What one of ours could do for the scenario. */
  jobs(u: Unit): Job[] {
    return this.once(`jobs${u.id}`, () => {
      const s = this.s, out: Job[] = [], x = this.exits(u), away = x?.cells.length ? flood(this.g, x.cells) : null;
      const rival = (sq: Sq): number => { let n = 99; for (const e of this.foes) if (e.kind === 'hero') { const d = flood(this.g, [e.sq])[sq]; if (d >= 0) n = Math.min(n, Math.ceil(Math.max(0, d - 3) / this.pace(e)) + (e.acted ? 3 - freeAp(e) : 0)); } return n; };
      const guard = (sq: Sq): number => { let hp = 0, dpa = 0; for (const e of this.foes) if (e.kind === 'monster' && gap(this.w, e.sq, e.sz, sq, 1) <= 2) hp += e.hp + 1; for (const m of this.mine) dpa += this.dpr(m) / 2; return hp ? hp / Math.max(1, dpa) : 0; };
      // The last of ours, ahead, with nobody left who could catch up: to leave is to win.
      if (this.contest && away && this.margin() > 0 && !this.fallen.length && this.mine.every((m) => m === u || m.kind !== 'hero') && this.foes.every((f) => f.kind !== 'hero')) out.push({ goal: { k: 'exit', worth: 0 }, obj: null, worth: COIN * STAKE * (1 - Math.tanh(this.margin() / this.haze)) + 6, to: null, out: away, outFrom: -1, guard: 0, rival: 99 });
      for (const g of this.goals()) {
        if (g.who !== undefined && g.who !== u.id) continue;
        const o = g.obj !== undefined ? s.objs[g.obj] ?? null : null, worth = this.coins(g.worth) * this.vital(g);
        if (g.k === 'exit') { if (away) out.push({ goal: g, obj: null, worth, to: null, out: away, outFrom: -1, guard: 0, rival: 99 }); continue; }
        if (g.k === 'kill' || g.k === 'deny') { const t = g.u !== undefined ? s.units[g.u] : null; if (t && on(t)) out.push({ goal: g, obj: null, worth: worth * (this.contest || g.k === 'deny' || g.worth < 1.5 * (this.judge?.coin ?? 1e9) ? 0.25 : QUEST.prey), to: flood(this.g, [t.sq]), out: null, outFrom: 0, guard: 0, rival: 99 }); continue; }
        if (g.k === 'use' && g.u !== undefined) {
          const t = s.units[g.u], a = C.acts.get(g.act ?? ''), c = t && a ? actCtx(s, u, a, undefined, undefined, t.id) : null;
          // Whom the act is not open to walks nowhere for it.
          if (!t || !a || !c || !on(t) || (a.if && !a.if(lookCtx(s, c)))) continue;
          const sure = this.chance(u, a.spec.do);
          out.push({ goal: g, obj: null, unit: t, ap: Number(a.spec.cost.ap ?? 0), worth: worth * sure, to: flood(this.g, cellsAt(this.w, t.sq, t.sz)), out: null, outFrom: 0, guard: 0, rival: 99 });
          continue;
        }
        const at = o ? (o.held >= 0 ? s.units[o.held].sq : o.sq) : g.sq ?? -1;
        if (at < 0 || (o && (o.gone || o.held >= 0))) continue;
        // Nothing is left to be done with it, whatever the scenario still says of its worth: nobody walks there for that.
        const open = u.sq < 0 ? o?.acts ?? [] : (o?.acts ?? []).filter((h) => this.may(u, o!, h));
        if (g.k === 'use' && o?.acts?.length && !open.length) continue;
        const cells = g.enter?.length ? g.enter : g.by ?? o?.cells ?? [at], to = flood(this.g, cells);
        // Not every Interact takes 1 AP: whoever plans with less than it costs stands beside the thing forever.
        const costs = open.map((h) => Number(C.acts.get(h)?.spec.cost?.ap ?? 1)), ap = costs.length ? Math.max(1, Math.min(...costs)) : 1;
        // A way out may open only for whoever has the thing in their arms.
        const off = g.k === 'carry' && o ? away ?? this.beyond(u, o) : away;
        if (g.k === 'carry') { if (!off) continue; let from = -1; for (let i = 0; i < 9; i++) { const q = at + ((i % 3) - 1) + (((i / 3) | 0) - 1) * this.w; if (q >= 0 && q < this.g.n && off[q] >= 0 && (from < 0 || off[q] < from)) from = off[q]; } out.push({ goal: g, obj: o, ap, worth, to, out: off, outFrom: from, guard: guard(at), rival: rival(at) }); continue; }
        // Alone, whoever is good at it does it: a Check that fails costs its AP again.
        const sure = this.contest || g.k !== 'use' || !open.length ? 1 : Math.max(0.05, ...open.map((h) => this.chance(u, C.acts.get(h)?.spec.do ?? [])));
        out.push({ goal: g, obj: o, ap, tries: ap / sure - ap, worth: worth * (0.4 + 0.6 * sure), to, out: null, outFrom: 0, guard: guard(at), rival: rival(at) });
      }
      return out;
    });
  }
  /** Speed of `u` with this object in its arms, in half inches. The rules that slow a bearer are asked by trying it. */
  laden(u: Unit, o: Obj | null): Half {
    const s = this.s;
    if (!o) return this.pace(u);
    // It is asked for every Hero and every object, and changes with little else than their own Speed.
    const now = this.pace(u), k = `${u.id}.${o.id}.${now}.${u.carry.join()}.${u.rules.length}`;
    let m = slows.get(this.g);
    if (!m) slows.set(this.g, (m = new Map()));
    const hit = m.get(k);
    if (hit !== undefined) return hit;
    const v = ((): Half => {
      const t: State = { ...s, units: s.units.map((x) => (x.id === u.id ? { ...x, carry: [...x.carry, o.id] } : x)), objs: s.objs.map((x) => (x.id === o.id ? { ...x, held: u.id } : x)) };
      return Math.max(1, speed(t, t.units[u.id]));
    })();
    m.set(k, v);
    return v;
  }
  /** Speed now, in half inches. */
  pace(u: Unit): Half { return this.once(`pace${u.id}`, () => Math.max(1, speed(this.s, u))); }
  /** Can this combatant still answer something? */
  answers(u: Unit): boolean { return canReact(this.s, u); }
}

/** The chance to fall when so much damage is to be expected: what the battles of the bot showed. */
export const falls = (d: number, hp: number): number => (d <= 0 ? 0 : Math.min(0.96, 1 - Math.exp(-((d / Math.max(1, hp)) ** 1.8) * 1.1)));
/** How likely a plan is to come off with so many AP to spare: none when it is already too late. */
export function slack(x: number): number {
  if (x <= -1) return 0;
  if (x < 0) return 0.45 * (1 + x);
  return x >= 10 ? 1 : 1 - 0.55 * Math.exp(-x / TUNE.haste);
}

const looks = new WeakMap<State, { n: number; l: (Look | undefined)[] }>();
/** The look of one side at a state. It is made once for each question. */
export function look(s: State, side: Side): Look {
  let x = looks.get(s);
  const n = s.ask?.n ?? -1;
  if (!x || x.n !== n) looks.set(s, (x = { n, l: [] }));
  return (x.l[side] ??= new Look(s, side));
}
