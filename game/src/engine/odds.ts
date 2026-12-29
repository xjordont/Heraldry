// The exact chances of a damage roll, worked out without rolling: what a preview, a Reaction prompt, and a bot look at.
// It reads the same pool, armour plan, and modifiers as the roll itself, so it cannot disagree with the rules.
import type { AtkDecl } from './attack.ts';
import { attackRoll, howOf, withEntry } from './attack.ts';
import { cloneState } from './clone.ts';
import { C, type CTrig } from './content.ts';
import { defOps, G, run } from './core.ts';
import { compile, dice, num, test, type DExpr, type ECtx } from './expr.ts';
import { isSpared, listens, payable, trigCtx, type Ctx } from './flow.ts';
import { avNet, avPlan, dropOf, mult, noFatal, quiets, type AvPlan } from './hp.ts';
import { bothHands } from './actors.ts';
import { amount, asks, auraHas, best, flag, hooks, ledger, lurking, mods, ofPower, OWN_ATTACK, quelled, relates, shareIx, SPACE, spentTrig, sum, type HookRef } from './query.ts';
import { makeRng } from './rng.ts';
import { apart, pool, stepDie, type Rolled, type RollSpec } from './roll.ts';
import { abilityMod, facts, gear, hasTrait, heldAs, profile, coatedAs, touchUsed } from './unit.ts';
import { keepsTgt, lookCtx, reachOf, resolveWho } from './target.ts';
import { near } from './who.ts';
import { PHYSICAL, type Ask, type DmgType, type Hook, type Op, type Src, type State, type Uid, type Unit } from './types.ts';

/** Chances of every result, by whether it is a Critical Hit. Keys hold one amount for each damage type, base 256. */
/** With `mark`, the place after the last type holds 1 for a roll with an exploding die. */
export interface Dist { types: DmgType[]; mark?: true; tm: number; plain: Map<number, number>; crit: Map<number, number> }
type M = Map<number, number>;
const put = (m: M, k: number, p: number): void => { m.set(k, (m.get(k) ?? 0) + p); };
const fold = (a: M, b: [number, number][]): M => { if (b.length === 1 && b[0][0] === 0) { if (b[0][1] === 1) return a; } const o: M = new Map(); for (const [k, p] of a) for (const [j, q] of b) put(o, k + j, p * q); return o; };
const scale = (i: number): number => 256 ** i;
/** Is a die that shows `r` rolled again once (`rerollLow`)? */
const weak = (r: number, d: number, low: number): boolean => r <= low && 2 * r < d + 1;
/** The chance of each face of a die, of which those up to `low` are rolled again once. The first entry is empty. */
const faces = (d: number, low: number): number[] => { let k = 0; for (let r = 1; r <= d; r++) if (weak(r, d, low)) k++; return Array.from({ length: d + 1 }, (_, r) => (r ? (weak(r, d, low) ? 0 : 1 / d) + k / d / d : 0)); };
/** An exploding die that has just been earned: roll it, and again on its maximum. */
function explosion(d: number, unit: number, low = 0): [number, number][] {
  const out: [number, number][] = [], w = faces(d, low);
  let p = 1, sum = 0;
  for (let n = 0; n < 12 && p > 1e-7; n++) { for (let r = 1; r < d; r++) out.push([(sum + r) * unit, p * w[r]]); p *= w[d]; sum += d; if (sum > 200) break; }
  if (p > 0) out.push([sum * unit, p]);
  return out;
}
/** Several of them, when the target ignores some of the dice: the best, or those rolled first. */
function dropped(l: { d: number; u: number }[], o: { n: number; first: boolean }): [number, number][] {
  let st = new Map<string, { v: number[][]; p: number }>([['', { v: [], p: 1 }]]);
  for (const { d, u } of l) {
    const next = new Map<string, { v: number[][]; p: number }>();
    // The dice of one chain: all but the last show the maximum. Beyond four in a row the chance does not matter.
    for (const { v, p } of st.values()) for (let n = 0; n < 5; n++) for (let r = 1; r < d; r++) { const w = [...v, ...Array.from({ length: n }, () => [d, u]), [r, u]], k = o.first ? `${w.slice(0, o.n).join()}|${w.slice(o.n).reduce((a, x) => a + x[0] * x[1], 0)}` : w.map((x) => x.join('.')).sort().join(), q = p / d ** (n + 1), y = next.get(k); if (y) y.p += q; else next.set(k, { v: w, p: q }); }
    st = next;
  }
  const m: M = new Map();
  let sure = 0;
  for (const { v, p } of st.values()) { const w = o.first ? v.slice(o.n) : [...v].sort((a, b) => b[0] - a[0]).slice(o.n); put(m, w.reduce((a, x) => a + x[0] * x[1], 0), p); sure += p; }
  return [...m].map(([k, p]) => [k, p / sure]);
}
const flatDie = (d: number, unit: number, low = 0): [number, number][] => { const w = faces(d, low); return Array.from({ length: d }, (_, i) => [(i + 1) * unit, w[i + 1]]); };
const LIMIT = 60_000;
const cache = new Map<string, Dist>();

/** The distribution of one damage roll, before anyone mitigates it. */
export function rollDist(s: State, sp: RollSpec, src: Src | null): Dist {
  const p = pool(s, sp, src);
  const types: DmgType[] = [];
  for (const x of [...p.base, ...p.flat, ...p.bonus]) if (!types.includes(x.type)) types.push(x.type);
  const at = (t: DmgType): number => scale(types.indexOf(t));
  const ones = p.ones.map((m) => (m.m.raw === 'all' || amount(m) === 0 ? 'a' : '1')).join('') + (sp.master ? '1' : '') + (sp.one1 ? '1' : '');
  const key = JSON.stringify([p.base, p.flat.map((f) => [f.n, f.type]), p.bonus, p.mode, p.crit, p.noCrit, p.noEx, ones, p.bump, p.max, p.fatal, p.deadly, !!sp.noTm, !!sp.mark, sp.drop?.n, sp.drop?.first, ...(p.low || p.minus.length ? [p.low, p.minus.map((m) => [m.n, m.sides, m.type])] : [])]);
  const hit = cache.get(key);
  if (hit) return hit;
  const ds: { d: number; u: number }[] = [];
  for (const b of p.base) for (let i = 0; i < b.n; i++) ds.push({ d: b.sides, u: at(b.type) });
  const n = ds.length;
  let top = p.base[0];
  for (const b of p.base) if (b.sides > top.sides) top = b;
  if (p.mode && n) ds.push({ d: top.sides, u: at(top.type) });
  let tm = 0, plain: M = new Map(), crit: M = new Map();
  if (!n) plain.set(0, 1);
  else if (!p.mode && !ones && !p.bump && !p.max && !sp.drop && !sp.mark) {
    // Independent dice: fold them in one by one, keeping track of "all 1s" and "at least one critical face".
    let st: { ones: number; base: number; plain: M; crit: M } = { ones: 1, base: 0, plain: new Map(), crit: new Map() };
    for (const { d, u } of ds) {
      const boom = p.noEx ? null : explosion(p.fatal ? stepDie(d, 1) : d, u, p.low), soft: [number, number][] = [], hard: [number, number][] = [], fw = faces(d, p.low);
      for (let r = 1; r <= d; r++) { const c = !p.noCrit && r >= d - p.crit; if (c && r === d && boom) for (const [k, q] of boom) hard.push([r * u + k, q * fw[d]]); else (c ? hard : soft).push([r * u, fw[r]]); }
      const all = [...soft, ...hard], next = { ones: st.ones * fw[1], plain: fold(st.plain, soft), crit: fold(st.crit, all) };
      for (const [k, q] of st.plain) for (const [j, w] of hard) put(next.crit, k + j, q * w);
      // From "all 1s so far".
      const base = st.base;
      for (const [j, w] of soft) if (j !== u) put(next.plain, base + j, st.ones * w);
      for (const [j, w] of hard) if (!(d === 1 && j === u)) put(next.crit, base + j, st.ones * w);
      st = { ...next, base: base + u };
    }
    plain = st.plain; crit = st.crit;
    if (sp.noTm) put(p.noCrit || !ds.some((x) => x.d - p.crit <= 1) ? plain : crit, st.base, st.ones); else tm = st.ones;
  } else {
    const combos = ds.reduce((a, x) => a * x.d, 1);
    const groups = new Map<string, { w: number; k: number; c: boolean; ex: number[] }>();
    const seen = (f: number[], w: number): void => {
      let drop = -1;
      if (p.mode) for (let i = 0; i < f.length; i++) if (ds[i].d === top.sides && (drop < 0 || (p.mode > 0 ? f[i] < f[drop] : f[i] > f[drop]))) drop = i;
      alter(f, drop, w, 0, new Array(f.length).fill(false));
    };
    // Permitted rerolls: each one branches over the faces of the new die.
    const alter = (f: number[], drop: number, w: number, i: number, done: boolean[]): void => {
      const z = p.low ? f.findIndex((r, x) => x !== drop && !done[x] && weak(r, ds[x].d, p.low)) : -1;
      if (z >= 0) { for (let r = 1; r <= ds[z].d; r++) { const h = f.slice(), e = done.slice(); h[z] = r; e[z] = true; alter(h, drop, w / ds[z].d, i, e); } return; }
      if (i < ones.length) {
        const j = f.findIndex((r, x) => x !== drop && r === 1 && !done[x]);
        if (j < 0) { alter(f, drop, w, i + 1, done); return; }
        for (let r = 1; r <= ds[j].d; r++) { const h = f.slice(), e = done.slice(); h[j] = r; e[j] = true; alter(h, drop, w / ds[j].d, ones[i] === 'a' ? i : i + 1, e); }
        return;
      }
      const g = f.slice(), keep = g.map((_, x) => x).filter((x) => x !== drop);
      const score = (x: number): number => (g[x] === ds[x].d - 1 ? 1000 + ds[x].d : g[x] === 1 ? 500 : 100 - ds[x].d);
      for (let b = 0; b < p.bump; b++) { let z = -1; for (const x of keep) if (g[x] < ds[x].d && (z < 0 || score(x) > score(z))) z = x; if (z >= 0) g[z]++; }
      for (let b = 0; b < p.max; b++) { let z = -1; for (const x of keep) if (g[x] < ds[x].d && (z < 0 || ds[x].d - g[x] > ds[z].d - g[z])) z = x; if (z >= 0) g[z] = ds[z].d; }
      if (!sp.noTm && keep.every((x) => g[x] === 1)) { tm += w; return; }
      const c = !p.noCrit && keep.some((x) => g[x] >= ds[x].d - p.crit), ex = c && !p.noEx ? keep.filter((x) => g[x] === ds[x].d) : [];
      const k = keep.reduce((a, x) => a + g[x] * ds[x].u, 0), id = `${c ? 1 : 0}|${k}|${ex.map((x) => `${ds[x].d}.${ds[x].u}`).sort().join()}`;
      const o = groups.get(id);
      if (o) o.w += w; else groups.set(id, { w, k, c, ex });
    };
    if (combos <= LIMIT) {
      const f = ds.map(() => 1), w = 1 / combos;
      for (;;) { seen(f, w); let i = 0; while (i < f.length && f[i] === ds[i].d) f[i++] = 1; if (i === f.length) break; f[i]++; }
    } else {
      // Too many faces to list: a fixed, evenly weighted sample. Always the same one, so nothing about the real dice shows.
      let x = 0x9e3779b9;
      const N = 20_000;
      for (let i = 0; i < N; i++) seen(ds.map((y) => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % y.d) + 1; }), 1 / N);
    }
    const byEx = new Map<string, { ex: number[]; m: M }>();
    for (const g of groups.values()) { if (!g.c) { put(plain, g.k, g.w); continue; } const id = g.ex.map((x) => `${ds[x].d}.${ds[x].u}`).sort().join(); let b = byEx.get(id); if (!b) byEx.set(id, (b = { ex: g.ex, m: new Map() })); put(b.m, g.k, g.w); }
    for (const b of byEx.values()) { let m = b.m; const boom = b.ex.map((x) => ({ d: p.fatal ? stepDie(ds[x].d, 1) : ds[x].d, u: ds[x].u })); if (sp.drop) m = fold(m, dropped(boom, sp.drop)); else for (const x of boom) m = fold(m, explosion(x.d, x.u, p.low)); for (const [k, q] of m) put(crit, k + (sp.mark && b.ex.length ? scale(types.length) : 0), q); }
  }
  if (p.deadly && p.base[0]) crit = fold(crit, flatDie(p.base[0].sides, at(p.base[0].type), p.low));
  for (const b of p.bonus) for (let i = 0; i < b.n; i++) { const e = flatDie(b.sides, at(b.type), p.low); plain = fold(plain, e); crit = fold(crit, e); }
  // Flat modifiers last: no type falls below 0.
  const flat = types.map((t) => p.flat.reduce((a, f) => a + (f.type === t ? f.n : 0), 0));
  const shift = (m: M): M => { const o: M = new Map(); for (const [k, q] of m) { let j = sp.mark ? part(k, types.length) * scale(types.length) : 0; types.forEach((_, i) => { j += Math.min(255, Math.max(0, part(k, i) + flat[i])) * scale(i); }); put(o, j, q); } return o; };
  // Dice that are subtracted, from the damage of their type and not below 0.
  const less = (m: M): M => { for (const b of p.minus) { const j = types.indexOf(b.type); if (j >= 0) for (let i = 0; i < b.n; i++) { const o: M = new Map(); for (const [k, q] of m) { const x = part(k, j); for (let r = 1; r <= b.sides; r++) put(o, k - Math.min(x, r) * scale(j), q / b.sides); } m = o; } } return m; };
  const out: Dist = { types, ...(sp.mark ? { mark: true as const } : {}), tm, plain: less(shift(plain)), crit: less(shift(crit)) };
  if (cache.size > 4000) cache.clear();
  cache.set(key, out);
  return out;
}
const part = (k: number, i: number): number => Math.floor(k / scale(i)) % 256;

export interface Odds { avg: number; lo: number; hi: number; ko: number; none: number; /** Chance of a Critical Hit. */ crit: number; dist: Float64Array; /** Chance that a Parry stops all of it. */ foiled?: number }
/** Reads averages, the usual range (10th to 90th percentile), and the chance to reach 0 HP out of a distribution of final damage. `falls`: that chance, when a rule may keep somebody up. */
export function summary(dist: Float64Array, need: number, crit: number, falls?: number): Odds {
  let avg = 0, ko = 0, acc = 0, lo = -1, hi = -1;
  for (let i = 0; i < dist.length; i++) { const p = dist[i]; if (!p) continue; avg += i * p; if (i >= need) ko += p; acc += p; if (lo < 0 && acc >= 0.1 - 1e-9) lo = i; if (hi < 0 && acc >= 0.9 - 1e-9) hi = i; }
  return { avg, lo: Math.max(0, lo), hi: Math.max(0, hi), ko: Math.min(1, falls ?? ko), none: Math.min(1, dist[0] ?? 0), crit, dist };
}
const armour = new Map<string, Float64Array>();
/** Chances of every total of the AV dice. `adv`: the items whose roll has Advantage. */
function avDice(dice: AvPlan['dice'], adv?: AvPlan['adv']): Float64Array {
  const twice = (x: AvPlan['dice'][0]): boolean => !x.max && !!adv?.some((y) => y.item === x.item), key = dice.map((x) => `${x.d}${x.max ? 'x' : x.master ? 'm' : ''}${twice(x) ? x.item : ''}`).join();
  const hit = armour.get(key);
  if (hit) return hit;
  let r: Float64Array = new Float64Array([1]);
  const used = new Set<string>(), done = new Set<string>();
  for (const x of dice) {
    if (twice(x)) {
      if (done.has(x.item)) continue;
      done.add(x.item);
      // One die more than the item has: every way they can fall, without the lowest, and then the Masterwork reroll of a 1 that is left.
      const n = dice.filter((y) => y.item === x.item).length, o: Float64Array = new Float64Array(r.length + n * x.d), again = x.master && !used.has('m');
      if (again) used.add('m');
      const put = (sum: number, p: number): void => { for (let i = 0; i < r.length; i++) o[i + sum] += r[i] * p; };
      const roll = (k: number, sum: number, low: number, ones: number, p: number): void => {
        if (k > n) { if (again && ones > 1) for (let f = 1; f <= x.d; f++) put(sum - low - 1 + f, p / x.d); else put(sum - low, p); return; }
        for (let f = 1; f <= x.d; f++) roll(k + 1, sum + f, Math.min(low, f), ones + (f === 1 ? 1 : 0), p / x.d);
      };
      roll(0, 0, x.d, 0, 1);
      r = o;
      continue;
    }
    const o: Float64Array = new Float64Array(r.length + x.d), m = x.master && !used.has('m');
    if (x.max) { for (let i = 0; i < r.length; i++) o[i + x.d] = r[i]; r = o; continue; }
    if (m) used.add('m');
    for (let i = 0; i < r.length; i++) for (let k = 1; k <= x.d; k++) o[i + k] += (r[i] / x.d) * (m ? (k === 1 ? 1 / x.d : 1 + 1 / x.d) : 1);
    r = o;
  }
  if (armour.size > 200) armour.clear();
  armour.set(key, r);
  return r;
}
/** The chance of each result of a plain rolled number, from 0. */
export function rolled(e: DExpr, c: ECtx, more = 0, low = 0): Float64Array {
  let flat = more, m: M = new Map([[0, 1]]);
  for (const f of e.flat) flat += (Number(f.f(c)) || 0) * f.sign;
  for (const d of e.dice) { const n = Math.max(0, Number(d.n(c))), sides = Number(d.sides(c)), face = flatDie(sides, d.sign, low); for (let i = 0; i < n; i++) m = fold(m, face); }
  const out = new Float64Array(256);
  for (const [k, p] of m) out[Math.max(0, Math.min(255, k + flat))] += p;
  return out;
}
const exactly = (n: number): Float64Array => { const o = new Float64Array(256); o[Math.max(0, Math.min(255, n))] = 1; return o; };
/** A flat reduction: the chance of each amount, and the types that it takes damage from (null: every type). */
export interface Cut { d: Float64Array; types: readonly string[] | null }
/** A Parry: the chance that it stops a roll of each total, and the chance of all 1s, after which AV does not count (5.5.3). */
export interface Foil { stop: Float64Array; fumble: number }
export interface SoakOpts {
  block?: boolean; noAv?: boolean;
  /** Not an attack or a Power: no critical rider. */
  plain?: boolean;
  /** Halved after a passed Check. */
  half?: boolean;
  /** Joins the roll against this combatant alone. */
  plus?: { n: number; type: DmgType }[];
  /** What Reactions take off. The combatant's own reductions are counted anyway. */
  cuts?: Cut[];
  /** A coating follows, and what changes the final damage waits for it. */
  wet?: boolean;
  foil?: Foil;
  /** Another rule deals it, inside somebody's attack or Power: nothing answers the roll. */
  rider?: boolean;
  /** Told of every result of the roll that counts apart: how likely it is, and what it would leave. The array is used again. */
  each?: (p: number, left: Float64Array) => void;
}
/** What a rule adds to a roll: the chance of each amount. */
interface Add { type: DmgType; l: [number, number][] }
type Adds = [Add[], Add[], Add[]];
const sure = (l: { n: number; type: DmgType }[]): Add[] => l.map((p) => ({ type: p.type, l: [[p.n, 1]] }));
/** The roll with what joins it for one target: nothing joins a Total Miss. */
function joined(d: Dist, adds: Add[]): Dist {
  const types = d.types.slice();
  for (const p of adds) if (!types.includes(p.type)) types.push(p.type);
  const more = types.map((t) => adds.reduce((n, p) => n + (p.type === t && p.l.length === 1 ? p.l[0][0] : 0), 0)), open = adds.filter((p) => p.l.length > 1).map((p) => ({ i: types.indexOf(p.type), l: p.l }));
  const go = (m: M): M => {
    let o: M = new Map();
    for (const [k, q] of m) { let j = 0; types.forEach((_, i) => { j += Math.min(255, part(k, i) + more[i]) * scale(i); }); put(o, j, q); }
    for (const { i, l } of open) { const z: M = new Map(); for (const [k, q] of o) { const x = part(k, i); for (const [n, p] of l) put(z, k + (Math.min(255, x + n) - x) * scale(i), q * p); } o = z; }
    return o;
  };
  return { types, tm: d.tm, plain: go(d.plain), crit: go(d.crit) };
}

/* What rules do around a roll that nobody has made yet. Simple programs are followed op by op, with the chance of every branch. What answers a
 * declaration may do anything, so the engine runs it, on a copy. What somebody may choose to do is left out, as Reactions and Luck are. */

/** Stops the engine at this point of a copy. */
export const HALT = 'odds.halt';
defOps({ [HALT]: (g) => { g.s.ask = { n: -1, side: 0, point: 'pick', u: -1, title: '', domain: 'options', min: 0, max: 0, options: [], ctx: {} } as unknown as Ask; } });
/** A copy on which the engine can run one program of this Source, down to `HALT`. */
function copy(s: State, src: Src | null): { s: State; src: Src | null; g: G } {
  const t = cloneState(s), at = src ? t.srcs.findIndex((x) => x.id === src.id) : -1, y = src && { ...src, id: at < 0 ? t.nextId++ : src.id, types: [...src.types], tg: [...src.tg], aff: [...src.aff], dealt: { ...src.dealt }, dodged: { ...src.dodged }, pool: { ...src.pool }, v: structuredClone(src.v ?? {}) };
  shareIx(s, t);
  if (y) { if (at < 0) t.srcs.push(y); else t.srcs[at] = y; }
  t.rng = makeRng(1); t.ask = null; t.stack = [{ op: HALT, step: 0, v: {} }];
  const g = new G(t);
  g.listens = (h) => listens(t, h);
  return { s: t, src: y, g };
}
/** Does this trigger answer the event for certain? Then what its program finds, and else null. The conditions are those of `gather` in flow.ts, for rules that a combatant holds. */
/** Something that an ally of the attacker may add to an attack for nothing, such as Combat Assessment (17337). */
const lent = (k: CTrig, hold: Unit, u: Unit): boolean => k.at === 'attackDeclared' && k.spec.who === 'ally' && !k.spec.cost && hold.side === u.side && hold.id !== u.id;
function due(s: State, ref: HookRef, u: Unit, src: Src | null, h: { tgt?: Uid; by?: Uid; e: Record<string, unknown> }): Ctx | null {
  const { t: k, en, aura } = ref, hold = en.u >= 0 ? s.units[en.u] : null;
  // Monsters use whatever they may use, and nobody keeps back what costs nothing and helps an ally's attack, or what may keep them on their feet for nothing.
  if (!hold || (k.may && (hold.side !== 2 || k.spec.cost) && !lent(k, hold, u) && !(k.at === 'zeroBefore' && hold.id === u.id && !k.spec.cost && has(k, 'survive'))) || (hold.id !== u.id && (hold.at !== 'in' || hold.hp <= 0))) return null;
  if (aura ? !auraHas(s, ref, u) : !relates(s, k.who, hold, u) || (ofPower(en) && quelled(s, hold))) return null;
  if (hold.id === u.id && !aura && src && OWN_ATTACK.has(k.at) && !k.spec.byAny && (en.nat || en.wi >= 0) && (src.k !== 'attack' || (en.nat ? src.nat !== en.nat : src.weapon !== en.wi))) return null;
  if ((k.undying || en.r.spec.tags?.includes('undying')) && asks(s, 'noRise') && !ofPower(en) && flag(s, 'noRise', hold.id)) return null;
  const c = trigCtx(k, en, { u: u.id, ...h, src: src?.id ?? -1 }), x: ECtx = { ...lookCtx(s, c), src };
  if (k.within && hold.id !== u.id && !SPACE.near(s, hold, u, near(k.within(x)), false, false, src)) return null;
  if (k.if && !k.if(x)) return null;
  return k.once && spentTrig(s, ledger(k.once, k.led, k.uses, en, aura ? u.id : hold.id, x), src, k.path) ? null : c;
}
/** Does an op of this kind stand anywhere in what the trigger does? */
const words = new WeakMap<CTrig, string>();
const has = (k: CTrig, ...ops: string[]): boolean => { let w = words.get(k); if (w === undefined) words.set(k, (w = JSON.stringify(k.spec.do))); return ops.some((o) => w!.includes(`"op":"${o}"`)); };
/** Whom an op is about. A Source that has not been declared is on no list, so its own targets are read here. */
function whom(s: State, src: Src | null, c: Ctx, op: Op, who: string, cond?: string): Uid[] {
  const l = src && who === 'targets' ? src.tg : src && who === 'affected' ? src.aff : resolveWho(quiet(s), c, who, undefined, reachOf(op)), x: ECtx = { ...lookCtx(s, c), src }, keep = keepsTgt(who);
  return l.filter((u) => (s.units[u].at === 'in' || s.units[u].at === 'swallowed') && !(src && c.own !== u && (src.dodged[u] === 1 || isSpared(src, u))) && test(cond, keep ? x : { ...x, tgt: u }));
}
const quiet = (s: State): G => { const g = new G(s); g.listens = () => false; return g; };
/** Set by preview.ts: how likely the Check that a program asks for passes, and what a program does to everybody. */
export const AHEAD: { check: (s: State, src: Src | null, c: Ctx, path: string, o: Extract<Op, { op: 'check' }>, u: Uid) => number; harm: (s: State, u: Unit, prog: string, c: Ctx, src: Src) => Map<Uid, Toll> } = { check: () => 0, harm: () => new Map() };
/** What a custom op saves, with the chance of each outcome, from as many runs on a copy as its dice have faces. Null when it asks somebody, or has too many outcomes to try. */
function tried(s: State, src: Src | null, c: Ctx, path: string, o: Extract<Op, { op: 'custom' }>): { names?: Record<string, unknown>; p: number }[] | null {
  const out: { names?: Record<string, unknown>; p: number }[] = [], face: number[] = [], of: number[] = [];
  for (let runs = 0; runs < 64; runs++) {
    const { s: t, src: y, g } = copy(s, src);
    let i = 0;
    const next = (n: number): number => { if (n <= 1) return 0; if (i === face.length) { face.push(0); of.push(n); } return face[i++]; };
    g.rd = (n) => next(n); g.d = (n) => next(n) + 1;
    g.push(`x:${o.fn}`, { a: o.a ?? {}, c: { ...c, names: { ...c.names }, src: y?.id ?? c.src }, path });
    run(g);
    if (t.ask?.n !== -1) return null;
    out.push({ names: (t.stack[0].v.$ as { names?: Record<string, unknown> } | null)?.names, p: of.reduce((p, n) => p / n, 1) });
    while (face.length && face[face.length - 1] === of[of.length - 1] - 1) { face.pop(); of.pop(); }
    if (!face.length) return out;
    face[face.length - 1]++;
  }
  return null;
}
type Look = (o: Op, c: Ctx, p: number) => void;
const NOTHING_MORE = (): void => {};
/** Does anything after this op add damage or keep somebody up? What else a custom op may do need not be tried. */
const later = new WeakMap<Op, boolean>();
const matters = (ops: readonly Op[], i: number): boolean => { let x = later.get(ops[i]); if (x === undefined) later.set(ops[i], (x = /"op":"(extra|survive)"/.test(JSON.stringify(ops.slice(i + 1))))); return x; };
/** Follows a program without running it, and shows every op that would run, with its chance. Where somebody has to choose, nothing is certain any more. */
function follow(s: State, src: Src | null, path: string, c: Ctx, see: Look, p = 1, i = 0, then: (c: Ctx, p: number) => void = NOTHING_MORE): void {
  const ops = C.progs.get(path) ?? [], o = ops[i], at = `${path}.${i}`;
  if (!o) return then(c, p);
  if (p < 1e-9) return;
  const on = (y: Ctx, q: number): void => follow(s, src, path, { ...y, tgt: c.tgt, it: c.it }, see, q, i + 1, then), sub = (k: string, y: Ctx, q: number, next = on): void => follow(s, src, `${at}.${k}`, y, see, q, 0, next), x: ECtx = { ...lookCtx(s, c), src };
  switch (o.op) {
    case 'if': return sub(test(o.if, x) ? 'then' : 'else', c, p);
    case 'set': {
      const e = dice(o.v), save = (n: unknown, q: number): void => on({ ...c, names: { ...c.names, [o.key]: n } }, q);
      if (!e.dice.length) return save(typeof o.v === 'number' ? o.v : compile(o.v)(x), p);
      return rolled(e, x).forEach((q, n) => { if (q) save(n, p * q); });
    }
    case 'custom': { if (then === NOTHING_MORE && !matters(ops, i)) return; const l = tried(s, src, c, at, o); for (const y of l ?? []) on({ ...c, names: { ...c.names, ...y.names } }, p * y.p); return; }
    case 'each': {
      if (o.own) return on(c, p);
      const l = whom(s, src, c, o, o.of, o.if), go = (j: number, y: Ctx, q: number): void => (j < l.length ? sub('do', { ...y, tgt: l[j], it: l[j] }, q, (z, r) => go(j + 1, z, r)) : on(y, q));
      return go(0, c, p);
    }
    case 'check': {
      const l = whom(s, src, c, o, o.who, o.if);
      if (l.length !== 1) return on(c, p);
      const q = AHEAD.check(s, src, c, at, o, l[0]), y = keepsTgt(o.who) ? c : { ...c, tgt: l[0] };
      sub('pass', y, p * q); return sub('fail', y, p * (1 - q));
    }
    default: see(o, c, p); on(c, p);
  }
}
/** The Source once what answers its declaration has been done, and the battle as it is then: null when nothing answers, or when that takes a decision. */
export function declared(s: State, src: Src, h: Hook, e: Record<string, unknown>): { s: State; src: Src; /** What allies add to it for nothing, by name, with what each does. */ gave: Map<string, string> } | null {
  const u = src.by >= 0 ? s.units[src.by] : null, c = { tgt: src.tg[0], e };
  if (!u || !hooks(s, h).some((r) => due(s, r, u, src, c))) return null;
  const x = copy(s, src), y = x.src!;
  x.s.stack.push({ op: 'trig', step: 0, v: { q: [{ h, c: { ...c, u: u.id, src: y.id } }] } });
  const gave = new Map<string, string>();
  // What an ally gives without being asked (R-159).
  for (const r of hooks(s, h)) if (!r.t.may && r.en.u >= 0 && lent(r.t, s.units[r.en.u], u) && due(s, r, u, src, c)) gave.set(r.t.name, r.t.spec.do.some((o) => o.op === 'grant' && typeof o.rule === 'object' && o.rule.mods?.some((m) => m.q === 'baseDice')) ? 'one more base damage die' : 'more damage');
  for (let i = 0; i < 20; i++) {
    run(x.g);
    const a = x.s.ask;
    if (!a) return null;
    if (a.n === -1) { x.s.ask = null; x.s.stack = s.stack; return { s: x.s, src: y, gave }; }
    const f = x.s.stack[x.s.stack.length - 1];
    // Which of several answers comes first is theirs to say, and the listed order is as good as any.
    if (f.op === 'trig' && f.v.order) f.v.$ = [a.options[0].id]; else if (f.op === 'trig' && a.options.some((o) => o.id === 'yes' && !o.no) && lent(C.trigs.get(f.v.list?.[0]?.path) ?? ({ spec: {} } as CTrig), x.s.units[f.v.list?.[0]?.hold], x.s.units[u.id])) { gave.set(a.title, a.options.find((o) => o.id === 'yes')!.label.replace(/^[^:]*: /, '')); f.v.$ = ['yes']; } else if (a.options.some((o) => o.id === 'no')) f.v.$ = ['no']; else return null;
    x.s.ask = null;
  }
  return null;
}
/** What answers a damage roll with more damage for one target (hook attackRolled, op `extra`), by whether the roll is no Critical Hit, one, or one with an exploding die (16723). `die`: the first base die. */
function answers(s: State, u: Unit, src: Src, t: Unit, targets: Uid[], die: { d: number; type: DmgType } | undefined): Adds | null {
  const l = hooks(s, 'attackRolled').filter((r) => has(r.t, 'extra'));
  if (!l.length) return null;
  const out: Adds = [[], [], []];
  for (const ref of l) out.forEach((add, i) => {
    const y: Src = { ...src, crit: i > 0, v: { ...src.v, exploded: i > 1 ? 1 : 0, ...(die ? { die } : {}) } }, c = due(s, ref, u, y, { tgt: targets[0], e: { r: i ? 1 : 0, targets } });
    if (c) follow(s, y, ref.t.prog, c, (o, z, p) => {
      if (o.op !== 'extra' || !whom(s, y, z, o, o.to, o.if).includes(t.id) || (o.roll === 'baseDie' && !die)) return;
      const x: ECtx = { ...lookCtx(s, z), src: y, tgt: keepsTgt(o.to) ? z.tgt : t.id }, base = o.roll === 'baseDie', e = dice(base ? `1d${die!.d}` : o.roll), r = rolled(e, x, 0, e.dice.length ? best(s, 'rerollLow', u.id, 'max', { src: y, tgt: t.id }) ?? 0 : 0), m: [number, number][] = [];
      // R-36: one more base die explodes like the others.
      r.forEach((q, n) => { if (q && o.base && base && n === die!.d && n > 1) for (const [k, w] of explosion(n, 1)) m.push([n + k, q * p * w]); else if (q) m.push([n, q * p]); });
      if (p < 1) m.push([0, 1 - p]);
      add.push({ type: o.type === 'exploded' ? die?.type ?? y.types[0] : o.type ?? (base ? die!.type : y.types[0]), l: m });
    });
  });
  return out.some((x) => x.length) ? out : null;
}
/** Does anything answer this roll of a Source for certain? */
export function answering(s: State, src: Src, targets: Uid[]): boolean {
  const u = src.by >= 0 ? s.units[src.by] : null;
  return !!u && hooks(s, 'attackRolled').some((r) => due(s, r, u, src, { tgt: targets[0], e: { r: 0, targets } }));
}
/** The roll with these answers, and without its mark. */
function answered(d: Dist, by: Adds): Dist {
  const at = scale(d.types.length), some = (m: M, boom: number): M => { const o: M = new Map(); for (const [k, p] of m) if (part(k, d.types.length) === boom) put(o, k - boom * at, p); return o; };
  const none: M = new Map(), ds = [joined({ types: d.types, tm: 0, plain: d.plain, crit: none }, by[0]), ...(d.mark ? [0, 1] : [0]).map((b) => joined({ types: d.types, tm: 0, plain: none, crit: d.mark ? some(d.crit, b) : d.crit }, by[b + 1]))];
  const types = [...new Set(ds.flatMap((x) => x.types))], out: Dist = { types, tm: d.tm, plain: new Map(), crit: new Map() };
  for (const x of ds) for (const [to, m] of [[out.plain, x.plain], [out.crit, x.crit]] as const) for (const [k, p] of m) { let j = 0; x.types.forEach((y, i) => { j += part(k, i) * scale(types.indexOf(y)); }); put(to, j, p); }
  return out;
}
/** The distribution of a roll, with what will answer it for one target. The roll tells its types, and marks its explosions only when that makes a difference, because it costs time. */
function heard(s: State, sp: RollSpec, u: Unit | null, src: Src | null, t: Unit, targets: Uid[]): { d: Dist; plus: Adds | null } {
  const d = rollDist(s, sp, src);
  if (!u || !src || !hooks(s, 'attackRolled').length) return { d, plus: null };
  const b = sp.base[0], plus = answers(s, u, { ...src, types: src.k === 'attack' ? d.types : [...new Set([...src.types, ...d.types])] }, t, targets, b && { d: b.sides, type: b.type });
  return { d: plus && JSON.stringify(plus[1]) !== JSON.stringify(plus[2]) ? rollDist(s, { ...sp, mark: true }, src) : d, plus };
}
/** A damage roll that is no attack, with what answers it for one target. */
export function harmRoll(s: State, sp: RollSpec, src: Src | null, t: Unit): Dist {
  const x = heard(s, sp, sp.u >= 0 ? s.units[sp.u] : null, src, t, sp.tgt >= 0 ? [sp.tgt] : sp.tgs ?? [t.id]);
  return x.plus ? answered(x.d, x.plus) : x.d;
}

/* ---------------------------------------------------- down to 0 HP, or not */

/** What one blow after another does to one combatant. */
export interface Toll {
  /** All that they suffer. */
  dist: Float64Array;
  /** What they have suffered, while that is less than their HP. */
  up: Float64Array;
  /** The chance that a rule has kept them from falling. */
  low: number;
  /** The chance that they have been reduced to 0 HP. */
  ko: number;
  crit: number;
}
export const UNHURT: Toll = { dist: Float64Array.of(1), up: Float64Array.of(1), low: 0, ko: 0, crit: 0 };
/** Up to how much somebody stands. */
export const needOf = (u: Unit): number => (u.hp > 0 ? u.hp + u.thp : 1);
/** How likely a rule keeps them from falling (hook zeroBefore, op `survive`): this time, and once it has done so in the same Source. `hp`: what it leaves. */
export interface Hold { p: number; again: number; hp: number }
export const FALLS: Hold = { p: 0, again: 0, hp: 1 };
export function holds(s: State, u: Unit, src: Src | null, by: Uid, kind: 'damage' | 'loss' = 'damage'): Hold {
  if (u.hp <= 0 || u.kind === 'thing') return FALLS;
  const l = hooks(s, 'zeroBefore').filter((r) => has(r.t, 'survive'));
  if (!l.length) return FALLS;
  let no = 1, twice = 1, hp = 255;
  for (const ref of l) {
    const c = due(s, ref, u, src, { ...(by >= 0 ? { by } : {}), e: { n: needOf(u), kind, type: src?.types[0], sure: 0 } });
    let q = 0;
    if (c) follow(s, src, ref.t.prog, c, (o, z, p) => { if (o.op === 'survive' && whom(s, src, z, o, o.to, o.if).includes(u.id)) { q += p; hp = Math.min(hp, Math.max(1, num(o.hp, { ...lookCtx(s, z), src, tgt: u.id }))); } });
    no *= 1 - Math.min(1, q);
    if (!ref.t.once) twice *= 1 - Math.min(1, q);
  }
  return { p: 1 - no, again: 1 - twice, hp: Math.min(hp, 254) };
}
/** One blow more. Its chances may add up to less than 1, for a part of what can happen. */
export function blow(t: Toll, d: Float64Array, need: number, h: Hold, crit = 0): Toll {
  const dist = new Float64Array(256), up = new Float64Array(Math.max(1, Math.min(need, 256)));
  let ko = 0, low = 0, all = 0, soft = 0;
  for (let j = 0; j < d.length; j++) if (d[j]) { all += d[j]; if (j < h.hp) soft += d[j]; }
  for (let i = 0; i < t.dist.length; i++) if (t.dist[i]) for (let j = 0; j < d.length; j++) if (d[j]) dist[Math.min(255, i + j)] += t.dist[i] * d[j];
  for (let i = 0; i < t.up.length; i++) if (t.up[i]) for (let j = 0; j < d.length; j++) if (d[j]) { const p = t.up[i] * d[j]; if (i + j < need) up[Math.min(up.length - 1, i + j)] += p; else { ko += p * (1 - h.p); low += p * h.p; } }
  return { dist, up, low: low + t.low * (soft + (all - soft) * h.again), ko: ko + t.ko * all + t.low * (all - soft) * (1 - h.again), crit: Math.max(t.crit, crit) };
}
/** One thing or the other, each with its chance. */
export function either(a: Toll, p: number, b: Toll, q = 1 - p): Toll {
  const mix = (x: Float64Array, y: Float64Array): Float64Array => Float64Array.from({ length: Math.max(x.length, y.length) }, (_, i) => (x[i] ?? 0) * p + (y[i] ?? 0) * q);
  return { dist: mix(a.dist, b.dist), up: mix(a.up, b.up), low: a.low * p + b.low * q, ko: a.ko * p + b.ko * q, crit: a.crit * p + b.crit * q };
}
/** What rules do to somebody whom a Source has just damaged: harm of their own, apart from its roll. */
export function riders(s: State, src: Src | null, t: Unit, crit: boolean): Toll[] {
  const u = src && src.by >= 0 ? s.units[src.by] : null, out: Toll[] = [];
  if (!u || !src) return out;
  const attack = src.k === 'attack';
  for (const h of ['attackCrit', 'damaged', 'dealtDamage', 'attackDamaged', 'attackDone'] as const) {
    if ((h === 'attackCrit' && !crit) || (!attack && (h === 'attackDamaged' || h === 'attackDone'))) continue;
    for (const ref of hooks(s, h)) if (has(ref.t, 'damage', 'lose')) {
      const y: Src = { ...src, crit, dealt: { ...src.dealt, [t.id]: Math.max(1, src.dealt[t.id] ?? 0) } }, c = due(s, ref, h === 'damaged' ? t : u, y, { tgt: h === 'damaged' ? u.id : t.id, ...(h === 'damaged' ? { by: u.id } : {}), e: { n: 1, r: crit ? 1 : 0, crit: crit ? 1 : 0, zero: 0, type: src.types[0], types: [...src.types], targets: [...src.tg] } });
      const x = c && AHEAD.harm(s, c.self >= 0 ? s.units[c.self] : u, ref.t.prog, c, y).get(t.id);
      if (x) out.push(x);
    }
  }
  return out;
}
/** What rules do to everybody when a combatant loses HP by the Blood Price (8.5), as a Source of theirs. */
export function bled(s: State, u: Unit, n: number, mock: (prog: string, c: Ctx) => Src): Map<Uid, Toll[]> {
  const out = new Map<Uid, Toll[]>();
  for (const ref of hooks(s, 'lostHp')) if (has(ref.t, 'damage', 'lose')) {
    const c = due(s, ref, u, null, { e: { n, thp: Math.min(n, u.thp), ent: 'rule.8-5', what: 'rule', was: u.hp, zero: 0 } });
    if (c) for (const [t, x] of AHEAD.harm(s, c.self >= 0 ? s.units[c.self] : u, ref.t.prog, c, mock(ref.t.prog, c))) out.set(t, [...(out.get(t) ?? []), x]);
  }
  return out;
}
/** A blow, and what follows for whomever it damages. */
export function struck(t: Toll, d: Float64Array, need: number, h: Hold, more: Toll[], crit = 0): Toll {
  if (!more.length) return blow(t, d, need, h, crit);
  const no = new Float64Array(1), yes = d.slice();
  no[0] = d[0]; yes[0] = 0;
  let x = blow(t, yes, need, h, crit);
  for (const m of more) x = blow(x, m.dist, need, h, crit);
  return either(x, 1, blow(t, no, need, h, crit), 1);
}

/** What a Parry with weapon `w` (-1: the Buckler) is worth against `on`. The dice are those of `parryRoll` in hp.ts. */
export function foilOf(s: State, u: Unit, w: number, on: Src | null, by: Uid): Foil {
  const foe = by >= 0 ? sum(s, 'custom', by, { src: on, tgt: u.id, e: { k: 'parryFoe' } }) : 0, stop = new Float64Array(256);
  const reach = (dist: [number, number][], mod: number, fumble: number): Foil => { for (const [n, p] of dist) for (let i = 0; i <= Math.min(255, n + mod); i++) stop[i] += p; return { stop, fumble }; };
  if (w < 0) return reach([[0, 1]], Math.max(abilityMod(s, u, 'STR'), abilityMod(s, u, 'DEX')) + foe, 0);
  const p = profile(s, u, w, undefined, 'melee', bothHands(s, u, w)), t = p.dice[0];
  const src = { k: 'attack', weapon: w, melee: true, ranged: false, types: [t?.type ?? 'blunt'], v: { parry: 1, ...facts(s, u, p) } } as unknown as Src;
  let n = p.one ? 1 : t.n;
  for (const m of mods(s, 'baseDice', u.id, { src, e: { kind: 'parry' } })) if (/martial-supremacy/.test(m.en.r.ent) || m.en.r.spec.tags?.includes('parry')) n += amount(m);
  const mod = abilityMod(s, u, p.ab === 'DEX' ? 'DEX' : 'STR') + p.flat.reduce((a, f) => a + f.n, 0) + p.plus + sum(s, 'custom', u.id, { src, tgt: by, by, e: { k: 'parry' } }) + foe;
  const d = t.sides, boom = explosion(d, 1), top: [number, number][] = boom.map(([k, q]) => [d + k, q]);
  let st: M = new Map([[0, 1]]);
  if (mods(s, 'maxAd', u.id, { src: on, tgt: by, by }).length) { for (let i = 0; i < n; i++) st = fold(st, top); return reach([...st], mod, 0); }
  // One die that shows a 1 waits for the Masterwork reroll, or stays as it is. `low`: nothing but 1s so far.
  const again = hasTrait(p, 'masterwork') && !u.used[`round:masterwork:${heldAs(u, w)}`], high: [number, number][] = [...Array.from({ length: d - 2 }, (_, i): [number, number] => [i + 2, 1 / d]), ...top.map(([k, q]): [number, number] => [k, q / d])];
  let none: M = new Map([[0, 1]]), one: M = new Map(), low: M = new Map();
  for (let i = 0; i < n; i++) {
    const a = fold(none, high), b = fold(one, [...high, [1, 1 / d]]);
    for (const [k, q] of fold(low, high)) put(b, k, q);
    if (i === 0) { low = new Map([[0, 1 / d]]); } else { for (const [k, q] of none) put(b, k, q / d); low = fold(low, [[1, 1 / d]]); }
    none = a; one = b;
  }
  const all: [number, number][] = [...none, ...fold(one, again ? [[1, 1 / d], ...high] : [[1, 1]])];
  if (again) all.push(...fold(low, high));
  return reach(all, mod, [...low.values()].reduce((a, q) => a + q, 0) * (again ? 1 / d : 1));
}
/** A distribution of damage by type as [physical, everything else after its multipliers, chance], one after the other. `rollDist` keeps its results, so this does too. */
const GOT = new WeakMap<M, Map<string, { l: Float64Array; p: number }>>();
function gathered(map: M, phys: boolean[], m: number[], half: boolean): { l: Float64Array; p: number } {
  let by = GOT.get(map);
  if (!by) GOT.set(map, (by = new Map()));
  const key = `${half ? 'h' : ''}${m.join()}`, hit = by.get(key);
  if (hit) return hit;
  const got = new Map<number, number>();
  let sum = 0;
  for (const [k, p] of map) {
    let ph = 0, rest = 0;
    for (let i = 0; i < phys.length; i++) { const x = part(k, i), v = half ? x >> 1 : x; if (phys[i]) ph += v; else rest += Math.floor(v * m[i]); }
    put(got, ph * 4096 + rest, p); sum += p;
  }
  const l = new Float64Array(got.size * 3);
  let i = 0;
  for (const [k, p] of got) { l[i++] = k >> 12; l[i++] = k & 4095; l[i++] = p; }
  const r = { l, p: sum };
  by.set(key, r);
  return r;
}
const fits = (types: readonly string[] | null, t: DmgType): boolean => !types || types.includes(t) || (types.includes('physical') && PHYSICAL.has(t));
/** The 2 HP that Graze costs whoever dodges the attack, or is missed by it entirely (7.2). */
export const grazes = (src: Src | null, t: Uid): number => (src?.k === 'attack' && !(src.v?.grazed as Uid[] | undefined)?.includes(t) && ((src.v?.traits as string[] | undefined) ?? []).includes('graze') ? 2 : 0);
/** What one combatant would suffer from a roll: Parry, AV, reductions, and damage-type traits (5.1.1), as chances for each amount. */
export function soak(s: State, u: Unit, d0: Dist, src: Src | null, by: Uid, o: SoakOpts = {}): { dist: Float64Array; crit: number; foiled: number } {
  const sum0 = new Float64Array(256), d = o.plus?.length ? joined(d0, sure(o.plus)) : d0;
  let out = sum0;
  out[grazes(src, u.id)] += d.tm;
  const plan = avPlan(s, u, src, by, !!o.block), dice = avDice(plan.dice, plan.adv), prim = (src?.k === 'attack' ? d.types[0] : null) ?? src?.types[0] ?? d.types[0] ?? 'blunt';
  const m = d.types.map((t) => mult(s, u, t, src, by).m), phys = d.types.map((t) => PHYSICAL.has(t));
  const noCrit = flag(s, 'defNoCrit', u.id, { src, tgt: by, by });
  const cuts: Cut[] = [...mods(s, 'reduce', u.id, { src, tgt: by, by }).filter((x) => x.m.type !== 'half').map((x): Cut => ({ d: x.m.dice ? rolled(x.m.dice, x.c, Number(x.en.inst?.v?.['+reduce'] ?? 0)) : exactly(amount(x)), types: x.m.type ? x.m.type.split(' ') : null })), ...(o.cuts ?? [])].filter((c) => d.types.some((t) => fits(c.types, t)));
  const halves = mods(s, 'reduce', u.id, { src, tgt: by, by, e: { k: 'half' } }).some((x) => x.m.type === 'half');
  // Against two Light weapons a Parry fails when the one that counts deals no physical damage (3594).
  const foil = o.foil && !(src?.v?.light && !phys.includes(true)) ? o.foil : null;
  // Of a Critical Hit, its rider may not reach them. Some damage gets past any AV, and what the attacker finally deals may change (4834, 4750, 2482).
  const calm = asks(s, 'defNoRider') && flag(s, 'defNoRider', u.id, { src, tgt: by, by }), past = by >= 0 && !o.plain ? sum(s, 'sureDmg', by, { src, tgt: u.id }) : 0, last = by >= 0 && !o.wet ? sum(s, 'finalDmg', by, { src, tgt: u.id }) : 0;
  const body = phys.indexOf(true), quick = !cuts.length && !halves && !foil && !o.each && past <= 0 && !last && (phys.lastIndexOf(true) === body || m.every((x, i) => !phys[i] || x === 1));
  let critP = 0, foiled = 0;
  // Types that everything here treats alike are one type.
  const cls: number[] = [], kind: { m: number; phys: boolean; fit: boolean[] }[] = [];
  if (!quick) { const sig = new Map<string, number>(); d.types.forEach((t, i) => { const fit = cuts.map((c) => fits(c.types, t)), k = `${phys[i]}|${m[i]}|${fit.join()}|${m[i] === 0.5 || halves ? i : ''}`; let n = sig.get(k); if (n === undefined) { sig.set(k, (n = kind.length)); kind.push({ m: m[i], phys: phys[i], fit }); } cls.push(n); }); }
  /** Every way in which the reductions may fall together. */
  let ways: { n: number[]; p: number }[] = [{ n: [], p: 1 }];
  if (!quick) for (const c of cuts) { const l: { n: number[]; p: number }[] = []; for (const w of ways) c.d.forEach((p, n) => { if (p > 0) l.push({ n: [...w.n, n], p: w.p * p }); }); ways = l; }
  const v = new Float64Array(8), w = new Float64Array(8), nk = kind.length, order = cuts.map((_, i) => i);
  const spread = (av: number, p: number): void => {
    let left = av;
    if (past > 0) { let n = 0; for (let i = 0; i < nk; i++) if (kind[i].phys) n += v[i]; left = Math.max(0, Math.min(av, n - past)); }
    for (let i = 0; i < nk; i++) { w[i] = v[i]; if (kind[i].phys && left > 0) { const c = Math.min(w[i], left); w[i] -= c; left -= c; } }
    // What fits the fewest of the types that are left goes first (1509).
    if (cuts.length > 1) { const n = cuts.map((c, j) => { let k = 0; for (let i = 0; i < nk; i++) if (w[i] > 0 && kind[i].fit[j]) k++; return c.types ? k : 99; }); order.sort((a, b) => n[a] - n[b] || a - b); }
    for (const y of ways) {
      let n = 0;
      if (cuts.length === 1) { let l = y.n[0]; for (let i = 0; i < nk; i++) { let x = w[i]; if (l > 0 && x > 0 && kind[i].fit[0]) { const c = Math.min(x, l); x -= c; l -= c; } x = Math.floor(x * kind[i].m); n += halves ? Math.floor(x / 2) : x; } }
      else {
        const z = w.slice(0, nk);
        for (const j of order) { let l = y.n[j]; for (let i = 0; i < nk && l > 0; i++) if (z[i] > 0 && kind[i].fit[j]) { const c = Math.min(z[i], l); z[i] -= c; l -= c; } }
        for (let i = 0; i < nk; i++) { const x = Math.floor(z[i] * kind[i].m); n += halves ? Math.floor(x / 2) : x; }
      }
      out[n > 0 ? Math.max(0, Math.min(255, n + last)) : 0] += p * y.p;
    }
  };
  const pass = (map: M, crit: boolean): void => {
    // The AV total matters only through what is left of it: gather equal results first.
    const net = new Map<number, number>();
    for (let i = 0; i < dice.length; i++) if (dice[i]) put(net, avNet(s, u, src, by, Math.max(0, plan.n + i), prim, { crit: crit && !o.plain && !calm, noAv: o.noAv }).n, dice[i]);
    if (quick) {
      // Most rolls: nothing but the AV against them. Only the physical damage and the rest in all matter, so equal ones are gathered first.
      const g = gathered(map, phys, m, !!o.half), l = g.l, f = body < 0 ? 1 : m[body];
      if (crit) critP += g.p;
      for (const [av, q] of net) for (let i = 0; i < l.length; i += 3) { const ph = l[i]; out[Math.min(255, (ph > av ? Math.floor((ph - av) * f) : 0) + l[i + 1])] += l[i + 2] * q; }
      return;
    }
    const got: M = new Map();
    for (const [k, p] of map) { let j = 0; for (let i = 0; i < cls.length; i++) { const x = part(k, i); j += (o.half ? x >> 1 : x) * 1024 ** cls[i]; } put(got, j, p); }
    const one = o.each && new Float64Array(256);
    for (const [k, p] of got) {
      if (crit) critP += p;
      if (one) out = one.fill(0);
      let all = 0;
      for (let i = 0; i < nk; i++) all += v[i] = Math.floor(k / 1024 ** i) % 1024;
      let hit = p;
      if (foil) { const no = p * foil.stop[Math.min(255, all)], bad = p * foil.fumble; out[0] += no; foiled += no; hit = p - no - bad; if (bad > 0) spread(0, bad); }
      if (hit > 0) for (const [av, q] of net) spread(av, hit * q);
      if (one) { for (let i = 0; i < 256; i++) if (one[i]) { sum0[i] += one[i]; one[i] /= p; } o.each!(p, one); }
    }
  };
  if (o.each && d.tm) { out = new Float64Array(256); out[grazes(src, u.id)] = 1; o.each(d.tm, out); }
  pass(d.plain, false); pass(d.crit, !noCrit);
  return { dist: sum0, crit: critP, foiled };
}
/** A roll that has been made, as a distribution with one result. */
export function known(r: Rolled): Dist {
  const types = r.by.map((x) => x[0]), one: M = new Map([[r.by.reduce((n, x, i) => n + Math.min(255, x[1]) * scale(i), 0), 1]]);
  return { types, tm: r.tm ? 1 : 0, plain: r.tm || r.crit ? new Map() : one, crit: !r.tm && r.crit ? one : new Map() };
}

/** A Source that exists only to ask questions about an attack that has not been declared. */
export function mockSrc(s: State, u: Unit, a: AtkDecl & { opts?: string[] }, w: number, x: { via?: boolean } = {}): Src {
  const p = profile(s, u, w, a.nat, howOf(u, a, w), a.two), chained = !x.via && u.acting && u.kind !== 'monster' && u.kind !== 'summon';
  return {
    id: -9, k: 'attack', by: u.id, side: u.side, ent: p.ent, name: p.name, harmful: true, damaging: true, melee: p.melee, ranged: p.ranged, ...(p.thrown ? { thrown: true } : {}), ...(p.weapon >= 0 ? { weapon: p.weapon } : {}), ...(p.nat ? { nat: p.nat } : {}),
    types: [...new Set([...p.dice, ...p.flat].map((t) => t.type))], tg: [...a.t], aff: [...a.t], rx: [], reacted: [], opened: [], dodged: {}, dealt: {}, pool: {}, protectedUnits: [],
    v: { nth: chained ? u.chain + 1 : 0, ...lurking(u), moved: Number(u.x?.moved ?? 0), ...facts(s, u, p, a.w2 !== undefined), ...(a.opts ? { opts: a.opts } : {}), ...(p.choice ? { dtype: (a.opts ?? []).map((o) => o.replace(/^type:/, '')).find((o) => p.choice!.includes(o as DmgType)) ?? p.choice[0] } : {}) },
  } as unknown as Src;
}
/** The roll as it counts for one target, which may ignore some dice of a Critical Hit, or the whole of it. */
export function guarded(s: State, sp: RollSpec, src: Src | null, t: Unit): RollSpec {
  const drop = dropOf(s, t, src, sp.u, sp.tgt < 0 ? sp.tgs : undefined), all = sp.tgt < 0 && !sp.noCrit && flag(s, 'defNoCrit', t.id, { src, tgt: sp.u, by: sp.u }), one = sp.tgt >= 0 || !(sp.traits.includes('fatal') || sp.traits.includes('deadly')), traits = one ? sp.traits : noFatal(s, t, src, sp.u) || quiets(s, t.id, src, sp.u) ? sp.traits.filter((x) => x !== 'fatal' && x !== 'deadly') : sp.traits;
  const mark = sp.tgt < 0 ? [...(asks(s, 'defDmg') ? mods(s, 'defDmg', t.id, { src, tgt: sp.u, by: sp.u }) : []), ...(sp.tgs && !sp.bare ? apart(s, sp.u, src, sp.tgs, t.id).filter((m) => !sp.fixed || m.m.fixed) : [])] : [], type = sp.base[0]?.type ?? sp.flat[0]?.type ?? 'blunt';
  if (mark.length) sp = { ...sp, flat: [...sp.flat, ...mark.filter((m) => !m.m.dice).map((m) => ({ n: amount(m), type: (m.m.type as DmgType | undefined) ?? type }))], bonus: [...(sp.bonus ?? []), ...mark.flatMap((m) => m.m.dice?.dice.map((d) => ({ n: Number(d.n(m.c)), sides: Number(d.sides(m.c)), type: (m.m.type as DmgType | undefined) ?? type })) ?? [])] };
  return drop || all || traits !== sp.traits ? { ...sp, traits, ...(all ? { noCrit: true } : {}), ...(drop ? { drop: { n: drop.n, first: drop.first } } : {}) } : sp;
}
/** The coating of a weapon joins an attack that still deals at least 1 (7.14.1). */
function coated(s: State, u: Unit, w: number, t: Unit, src: Src, r: Float64Array): Float64Array {
  const k = w >= 0 ? u.weapons[w]?.coat : null, rule = k ? C.rules.get(k.r) : undefined;
  if (!k || !rule?.venom || (src.v?.coatOn !== undefined && src.v.coatOn !== t.id)) return r;
  const c = { src, tgt: t.id, by: u.id }, plus = sum(s, 'custom', k.by, { src, tgt: t.id, e: { k: 'venom', ent: rule.ent } });
  let m: M = new Map([[0, 1]]), n = 0;
  for (const x of mods(s, 'venom', u.id, c)) {
    if (x.en.wi !== w || x.en.r.path !== k.r) continue;
    const type = (x.m.type ?? 'poison') as DmgType, f = mult(s, t, type, src, u.id).m, d = x.m.dice ? rolled(x.m.dice, x.c, n ? 0 : plus) : exactly(amount(x) + (n ? 0 : plus)), l: [number, number][] = [];
    d.forEach((p, i) => { if (p > 0) l.push([Math.floor(i * f), p]); });
    m = fold(m, l); n++;
  }
  if (!n) return r;
  const o = new Float64Array(256);
  o[0] = r[0];
  for (let i = 1; i < 256; i++) if (r[i]) for (const [j, p] of m) o[Math.min(255, i + j)] += r[i] * p;
  return o;
}
/** The same damage with so much more or less of it wherever there is any. */
function shifted(r: Float64Array, n: number): Float64Array {
  if (!n) return r;
  const o = new Float64Array(256);
  r.forEach((p, i) => { if (p) o[i ? Math.max(0, Math.min(255, i + n)) : 0] += p; });
  return o;
}
/** A Source that is under way, as it is while this one of its weapons is rolled. */
function wielded(s: State, u: Unit, a: AtkDecl & { opts?: string[] }, src: Src, w: number): Src {
  if (a.w2 === undefined) return src;
  const m = mockSrc(s, u, a, w), x: Src = { ...src, melee: m.melee, ranged: m.ranged, types: m.types, v: { ...src.v, ...facts(s, u, profile(s, u, w, a.nat, howOf(u, a, w), a.two), true) } };
  if (m.weapon === undefined) delete x.weapon; else x.weapon = m.weapon;
  return x;
}
/** How likely each total of a roll is, and at most each total. */
function totals(d: Dist): Float64Array { const o = new Float64Array(1024); o[0] = d.tm; for (const m of [d.plain, d.crit]) for (const [k, p] of m) { let n = 0; for (let i = 0; i < d.types.length; i++) n += part(k, i); o[Math.min(1023, n)] += p; } for (let i = 1; i < 1024; i++) o[i] += o[i - 1]; return o; }
/** The rolls of an attack as they count for one target. Of two Light weapons, each roll counts as often as the other one is lower, and of two equal ones the first (3594). */
export function rollsOf(s: State, u: Unit, a: AtkDecl & { opts?: string[]; reflex?: 1; via?: 1 }, t: Unit, now?: Src, lucky?: string | null): { w: number; src: Src; d: Dist }[] {
  type One = { w: number; src: Src; d: Dist; plus: ReturnType<typeof answers> };
  const done = ({ plus, ...x }: One): { w: number; src: Src; d: Dist } => (plus ? { ...x, d: answered(x.d, plus) } : x);
  const roll = (w: number): One | null => {
    const src = now ? wielded(s, u, a, now, w) : mockSrc(s, u, a, w, { via: !!a.via }), one = guarded(s, attackRoll(s, u, { ...a, u: u.id }, src, w), src, t);
    // Conviction has been committed already, and rolls one 1 again.
    const again = now && now.rx.some((d, i) => d.u === u.id && d.k === 'commit' && d.st === 0 && C.reacts.get(d.r)!.commit!.at.includes('baseOne') && payable(s, now, i));
    return one.base.length || one.flat.length ? { w, src, ...heard(s, { ...one, sid: -1, ...(again ? { one1: true } : {}), ...(lucky ? { lucky } : {}) }, u, src, t, src.tg) } : null;
  };
  const x = roll(a.w), y = a.w2 === undefined ? null : roll(a.w2);
  if (!x || !y) return x ? [done(x)] : [];
  const fx = totals(x.d), fy = totals(y.d), only = (d: Dist, tm: number, p: (n: number) => number): Dist => { const go = (m: M): M => { const q: M = new Map(); for (const [k, v] of m) { let n = 0; for (let i = 0; i < d.types.length; i++) n += part(k, i); const z = v * p(Math.min(1023, n)); if (z > 0) q.set(k, z); } return q; }; return { ...d, tm: d.tm * tm, plain: go(d.plain), crit: go(d.crit) }; };
  return [done({ ...x, d: only(x.d, fy[0], (n) => fy[n]) }), done({ ...y, d: only(y.d, 0, (n) => (n ? fx[n - 1] : 0)) })];
}
/** What costs a combatant 2 HP who is missed by an attack with Graze: loss of HP, and no damage. */
export function grazed(s: State, u: Unit, src: Src | null, by: Uid): Toll {
  const n = grazes(src, u.id);
  return n ? blow(UNHURT, exactly(n), needOf(u), holds(s, u, src, by, 'loss')) : UNHURT;
}
/** An attack as it stands once it has been declared, with all that answers that. Null when nothing does. */
export const announced = (s: State, u: Unit, a: AtkDecl & { opts?: string[]; via?: 1 }): ReturnType<typeof declared> => declared(s, mockSrc(s, u, a, a.w, { via: !!a.via }), 'attackDeclared', { how: a.how, n: a.t.length, targets: [...a.t] });
/** Exact chances of an attack against one of its targets, if nobody reacts. Without `src` it has not been declared, and what answers the declaration comes first. */
export function attackOdds(s: State, u: Unit, a: AtkDecl & { opts?: string[]; reflex?: 1; via?: 1 }, t: Unit, o: SoakOpts & { src?: Src } = {}): Odds {
  // The coating that it would use (4318, R-90) is foremost on a copy.
  if (a.opts?.some((x) => x.startsWith('coat:'))) {
    const z: State = { ...s, units: s.units.map((x) => (x.id === u.id ? { ...x, weapons: coatedAs(x, a.opts!) } : x)) };
    return attackOdds(z, z.units[u.id], { ...a, opts: a.opts.filter((x) => !x.startsWith('coat:')) }, z.units[t.id], o);
  }
  if (!o.src && hooks(s, 'attackDeclared').length) {
    const z = announced(s, u, a);
    if (z) { const y = z.s.units[u.id]; if (y.acting && !a.via) withEntry(y, a); }
    if (z) return attackOdds(z.s, z.s.units[u.id], a, z.s.units[t.id], { ...o, src: z.src, plus: [...(o.plus ?? []), ...((z.src.v?.extra as Record<Uid, { n: number; type: DmgType }[]> | undefined)?.[t.id] ?? [])] });
  }
  const l = rollsOf(s, u, a, t, o.src), need = needOf(t), empty: M = new Map();
  let all: Toll | undefined, crit = 0, foiled = 0;
  const add = (was: Toll | undefined, x: Toll, p = 1): Toll => (was ? either(was, 1, x, p) : p === 1 ? x : either(x, p, UNHURT, 0));
  for (const x of l) {
    if (x.d.tm) all = add(all, grazed(s, t, x.src, u.id), x.d.tm);
    const h = holds(s, t, x.src, u.id), on = riders(s, x.src, t, true).length > 0;
    // Only what waits for a Critical Hit, or for damage, has to know which of the two it was.
    for (const [d, c] of on ? [[{ ...x.d, tm: 0, crit: empty }, false], [{ ...x.d, tm: 0, plain: empty }, true]] as const : [[{ ...x.d, tm: 0 }, false]] as const) {
      // What changes the final damage comes after the coating (2482).
      const k = x.w >= 0 ? u.weapons[x.w]?.coat : undefined, wet = !!k && !!C.rules.get(k.r)?.venom && (x.src.v?.coatOn === undefined || x.src.v.coatOn === t.id), r = soak(s, t, d, x.src, u.id, wet ? { ...o, wet } : o);
      all = add(all, struck(UNHURT, wet ? shifted(coated(s, u, x.w, t, x.src, r.dist), sum(s, 'finalDmg', u.id, { src: x.src, tgt: t.id })) : r.dist, need, h, on ? riders(s, x.src, t, c) : []));
      crit += r.crit; foiled += r.foiled;
    }
  }
  return { ...summary((all ?? UNHURT).dist, need, crit, all?.ko), foiled };
}
/** Exact chances of damage that is not an attack: a Power, a hazard, an ability. */
export function harmOdds(s: State, sp: RollSpec, src: Src | null, t: Unit, o: SoakOpts & { save?: number } = {}): Odds {
  const g = guarded(s, sp, src, t), d = o.rider ? rollDist(s, g, src) : harmRoll(s, g, src, t), full = soak(s, t, d, src, sp.u, o);
  if (o.save) { const h = soak(s, t, d, src, sp.u, { ...o, half: true }); for (let i = 0; i < 256; i++) full.dist[i] = full.dist[i] * (1 - o.save) + h.dist[i] * o.save; full.foiled = full.foiled * (1 - o.save) + h.foiled * o.save; }
  return { ...summary(full.dist, needOf(t), full.crit, fallen(s, t, full.dist, src, sp.u)), foiled: full.foiled };
}
/** The chance that this much damage at once reduces them to 0 HP. */
export const fallen = (s: State, u: Unit, d: Float64Array, src: Src | null, by: Uid): number => blow(UNHURT, d, needOf(u), holds(s, u, src, by)).ko;
/** What answers a roll that lies there already, for one target. */
export function toldOf(s: State, u: Unit | null, src: Src, r: Rolled, t: Unit, targets: Uid[]): Dist {
  const d = known(r), b = r.dice.find((x) => x.k === 'base'), plus = u && !r.tm && hooks(s, 'attackRolled').length ? answers(s, u, { ...src, types: [...new Set([...(src.k === 'attack' ? [] : src.types), ...d.types])] }, t, targets, b && { d: b.d, type: b.type }) : null;
  if (plus && r.dice.some((x) => x.k === 'explode')) plus[1] = plus[2];
  return plus ? answered(d, plus) : d;
}
