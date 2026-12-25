// The exact chances of a damage roll, worked out without rolling: what a preview, a Reaction prompt, and a bot look at.
// It reads the same pool, armour plan, and modifiers as the roll itself, so it cannot disagree with the rules.
import type { AtkDecl } from './attack.ts';
import { attackRoll } from './attack.ts';
import { C } from './content.ts';
import { test, type DExpr, type ECtx } from './expr.ts';
import { payable } from './flow.ts';
import { avNet, avPlan, dropOf, mult, noFatal, quiets } from './hp.ts';
import { amount, asks, auraHas, flag, hooks, ledger, lurking, mods, relates, spentTrig, sum } from './query.ts';
import { pool, stepDie, type Rolled, type RollSpec } from './roll.ts';
import { abilityMod, facts, gear, hasTrait, heldAs, profile } from './unit.ts';
import { PHYSICAL, type DmgType, type Src, type State, type Uid, type Unit } from './types.ts';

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
/** Reads averages, the usual range (10th to 90th percentile), and the chance to reach 0 HP out of a distribution of final damage. */
export function summary(dist: Float64Array, need: number, crit: number): Odds {
  let avg = 0, ko = 0, acc = 0, lo = -1, hi = -1;
  for (let i = 0; i < dist.length; i++) { const p = dist[i]; if (!p) continue; avg += i * p; if (i >= need) ko += p; acc += p; if (lo < 0 && acc >= 0.1 - 1e-9) lo = i; if (hi < 0 && acc >= 0.9 - 1e-9) hi = i; }
  return { avg, lo: Math.max(0, lo), hi: Math.max(0, hi), ko: Math.min(1, ko), none: Math.min(1, dist[0] ?? 0), crit, dist };
}
const armour = new Map<string, Float64Array>();
/** Chances of every total of the AV dice. */
function avDice(dice: { d: number; master: boolean; max?: boolean }[]): Float64Array {
  const key = dice.map((x) => `${x.d}${x.max ? 'x' : x.master ? 'm' : ''}`).join();
  const hit = armour.get(key);
  if (hit) return hit;
  let r: Float64Array = new Float64Array([1]);
  const used = new Set<string>();
  for (const x of dice) {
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
export function rolled(e: DExpr, c: ECtx, more = 0): Float64Array {
  let flat = more, m: M = new Map([[0, 1]]);
  for (const f of e.flat) flat += (Number(f.f(c)) || 0) * f.sign;
  for (const d of e.dice) { const n = Math.max(0, Number(d.n(c))), sides = Number(d.sides(c)), face: [number, number][] = Array.from({ length: sides }, (_, i) => [(i + 1) * d.sign, 1 / sides]); for (let i = 0; i < n; i++) m = fold(m, face); }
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
  foil?: Foil;
  /** Told of every result of the roll that counts apart: how likely it is, and what it would leave. The array is used again. */
  each?: (p: number, left: Float64Array) => void;
}
/** The roll with what joins it for one target: nothing joins a Total Miss. */
function joined(d: Dist, plus: { n: number; type: DmgType }[]): Dist {
  const types = d.types.slice();
  for (const p of plus) if (!types.includes(p.type)) types.push(p.type);
  const more = types.map((t) => plus.reduce((n, p) => n + (p.type === t ? p.n : 0), 0)), go = (m: M): M => { const o: M = new Map(); for (const [k, q] of m) { let j = 0; types.forEach((_, i) => { j += Math.min(255, part(k, i) + more[i]) * scale(i); }); put(o, j, q); } return o; };
  return { types, tm: d.tm, plain: go(d.plain), crit: go(d.crit) };
}
type Plus = { n: number; type: DmgType }[];
/** What answers the roll of an attack with more damage for one target (hook attackRolled, op `extra`), by whether the roll is no Critical Hit, one, or one with an exploding die (16723). */
function answers(s: State, u: Unit, src: Src, t: Unit): [Plus, Plus, Plus] | null {
  const l = hooks(s, 'attackRolled');
  if (!l.length) return null;
  const out: [Plus, Plus, Plus] = [[], [], []], targets = [...src.aff];
  for (const ref of l) {
    const { t: k, en } = ref, hold = en.u >= 0 ? s.units[en.u] : null, ops = k.may ? undefined : C.progs.get(k.prog);
    if (!hold || !ops?.some((o) => o.op === 'extra') || (ref.aura ? !auraHas(s, ref, u) : !relates(s, k.who, hold, u) || (hold.id === u.id && (en.nat ? src.nat !== en.nat : en.wi >= 0 && src.weapon !== en.wi)))) continue;
    out.forEach((add, i) => {
      const x: ECtx = { s, self: en.u, tgt: targets[0] ?? t.id, by: u.id, own: en.own >= 0 ? en.own : en.u, it: u.id, src: { ...src, v: { ...src.v, exploded: i > 1 ? 1 : 0 } }, v: en.inst?.v, e: { r: i ? 1 : 0, targets } };
      if (k.if && !k.if(x)) return;
      if (k.once && spentTrig(s, ledger(k.once, k.led, k.uses, en, ref.aura ? u.id : hold.id, x), src, k.path)) return;
      for (const o of ops) if (o.op === 'extra' && /^\d+$/.test(String(o.roll)) && test(o.if, { ...x, tgt: t.id })) add.push({ n: Number(o.roll), type: o.type ?? src.types[0] });
    });
  }
  return out.some((x) => x.length) ? out : null;
}
/** The roll with these answers, and without its mark. */
function answered(d: Dist, by: [Plus, Plus, Plus]): Dist {
  const at = scale(d.types.length), some = (m: M, boom: number): M => { const o: M = new Map(); for (const [k, p] of m) if (part(k, d.types.length) === boom) put(o, k - boom * at, p); return o; };
  const ds = by.map((plus, i) => joined({ types: d.types, tm: 0, plain: i ? new Map() : d.plain, crit: i ? some(d.crit, i - 1) : new Map() }, plus)), types = [...new Set(ds.flatMap((x) => x.types))], out: Dist = { types, tm: d.tm, plain: new Map(), crit: new Map() };
  for (const x of ds) for (const [to, m] of [[out.plain, x.plain], [out.crit, x.crit]] as const) for (const [k, p] of m) { let j = 0; x.types.forEach((y, i) => { j += part(k, i) * scale(types.indexOf(y)); }); put(to, j, p); }
  return out;
}
/** What a Parry with weapon `w` (-1: the Buckler) is worth against `on`. The dice are those of `parryRoll` in hp.ts. */
export function foilOf(s: State, u: Unit, w: number, on: Src | null, by: Uid): Foil {
  const foe = by >= 0 ? sum(s, 'custom', by, { src: on, tgt: u.id, e: { k: 'parryFoe' } }) : 0, stop = new Float64Array(256);
  const reach = (dist: [number, number][], mod: number, fumble: number): Foil => { for (const [n, p] of dist) for (let i = 0; i <= Math.min(255, n + mod); i++) stop[i] += p; return { stop, fumble }; };
  if (w < 0) return reach([[0, 1]], Math.max(abilityMod(s, u, 'STR'), abilityMod(s, u, 'DEX')) + foe, 0);
  const p = profile(s, u, w, undefined, 'melee'), t = p.dice[0];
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
  const sum0 = new Float64Array(256), d = o.plus?.length ? joined(d0, o.plus) : d0;
  let out = sum0;
  out[grazes(src, u.id)] += d.tm;
  const plan = avPlan(s, u, src, by, !!o.block), dice = avDice(plan.dice), prim = (src?.k === 'attack' ? d.types[0] : null) ?? src?.types[0] ?? d.types[0] ?? 'blunt';
  const m = d.types.map((t) => mult(s, u, t, src, by).m), phys = d.types.map((t) => PHYSICAL.has(t));
  const noCrit = flag(s, 'defNoCrit', u.id, { src, tgt: by, by });
  const cuts: Cut[] = [...mods(s, 'reduce', u.id, { src, tgt: by, by }).filter((x) => x.m.type !== 'half').map((x): Cut => ({ d: x.m.dice ? rolled(x.m.dice, x.c, Number(x.en.inst?.v?.['+reduce'] ?? 0)) : exactly(amount(x)), types: x.m.type ? x.m.type.split(' ') : null })), ...(o.cuts ?? [])].filter((c) => d.types.some((t) => fits(c.types, t)));
  const halves = mods(s, 'reduce', u.id, { src, tgt: by, by, e: { k: 'half' } }).some((x) => x.m.type === 'half');
  // Against two Light weapons a Parry fails when the one that counts deals no physical damage (3594).
  const foil = o.foil && !(src?.v?.light && !phys.includes(true)) ? o.foil : null;
  // Of a Critical Hit, its rider may not reach them. Some damage gets past any AV, and what the attacker finally deals may change (4834, 4750, 2482).
  const calm = asks(s, 'defNoRider') && flag(s, 'defNoRider', u.id, { src, tgt: by, by }), sure = by >= 0 && !o.plain ? sum(s, 'sureDmg', by, { src, tgt: u.id }) : 0, last = by >= 0 ? sum(s, 'finalDmg', by, { src, tgt: u.id }) : 0;
  const body = phys.indexOf(true), quick = !cuts.length && !halves && !foil && !o.each && sure <= 0 && !last && (phys.lastIndexOf(true) === body || m.every((x, i) => !phys[i] || x === 1));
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
    if (sure > 0) { let n = 0; for (let i = 0; i < nk; i++) if (kind[i].phys) n += v[i]; left = Math.max(0, Math.min(av, n - sure)); }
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
  const p = profile(s, u, w, a.nat, a.how, a.two), chained = !x.via && u.acting && u.kind !== 'monster' && u.kind !== 'summon';
  return {
    id: -9, k: 'attack', by: u.id, side: u.side, ent: p.ent, name: p.name, harmful: true, damaging: true, melee: p.melee, ranged: p.ranged, ...(p.thrown ? { thrown: true } : {}), ...(p.weapon >= 0 ? { weapon: p.weapon } : {}), ...(p.nat ? { nat: p.nat } : {}),
    types: [...new Set([...p.dice, ...p.flat].map((t) => t.type))], tg: [...a.t], aff: [...a.t], rx: [], reacted: [], opened: [], dodged: {}, dealt: {}, pool: {}, protectedUnits: [],
    v: { nth: chained ? u.chain + 1 : 0, ...lurking(u), moved: Number(u.x?.moved ?? 0), ...facts(s, u, p, a.w2 !== undefined), ...(a.opts ? { opts: a.opts } : {}), ...(p.choice ? { dtype: (a.opts ?? []).map((o) => o.replace(/^type:/, '')).find((o) => p.choice!.includes(o as DmgType)) ?? p.choice[0] } : {}) },
  } as unknown as Src;
}
/** The roll as it counts for one target, which may ignore some dice of a Critical Hit, or the whole of it. */
export function guarded(s: State, sp: RollSpec, src: Src | null, t: Unit): RollSpec {
  const drop = dropOf(s, t, src, sp.u), all = sp.tgt < 0 && !sp.noCrit && flag(s, 'defNoCrit', t.id, { src, tgt: sp.u, by: sp.u }), one = sp.tgt >= 0 || !(sp.traits.includes('fatal') || sp.traits.includes('deadly')), traits = one ? sp.traits : noFatal(s, t, src, sp.u) ? sp.traits.filter((x) => x !== 'fatal' && x !== 'deadly') : quiets(s, t.id, src, sp.u) ? sp.traits.filter((x) => x !== 'deadly') : sp.traits;
  const mark = sp.tgt < 0 && asks(s, 'defDmg') ? mods(s, 'defDmg', t.id, { src, tgt: sp.u, by: sp.u }) : [], type = sp.base[0]?.type ?? sp.flat[0]?.type ?? 'blunt';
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
/** A Source that is under way, as it is while this one of its weapons is rolled. */
function wielded(s: State, u: Unit, a: AtkDecl & { opts?: string[] }, src: Src, w: number): Src {
  if (a.w2 === undefined) return src;
  const m = mockSrc(s, u, a, w), x: Src = { ...src, melee: m.melee, ranged: m.ranged, types: m.types, v: { ...src.v, ...facts(s, u, profile(s, u, w, a.nat, a.how, a.two), true) } };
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
    const src = now ? wielded(s, u, a, now, w) : mockSrc(s, u, a, w, { via: !!a.via }), one = guarded(s, attackRoll(s, u, { ...a, u: u.id }, src, w), src, t), plus = answers(s, u, src, t);
    // Conviction has been committed already, and rolls one 1 again.
    const again = now && now.rx.some((d, i) => d.u === u.id && d.k === 'commit' && d.st === 0 && C.reacts.get(d.r)!.commit!.at.includes('baseOne') && payable(s, now, i));
    return one.base.length || one.flat.length ? { w, src, plus, d: rollDist(s, { ...one, sid: -1, ...(plus ? { mark: true } : {}), ...(again ? { one1: true } : {}), ...(lucky ? { lucky } : {}) }, src) } : null;
  };
  const x = roll(a.w), y = a.w2 === undefined ? null : roll(a.w2);
  if (!x || !y) return x ? [done(x)] : [];
  const fx = totals(x.d), fy = totals(y.d), only = (d: Dist, tm: number, p: (n: number) => number): Dist => { const go = (m: M): M => { const q: M = new Map(); for (const [k, v] of m) { let n = 0; for (let i = 0; i < d.types.length; i++) n += part(k, i); const z = v * p(Math.min(1023, n)); if (z > 0) q.set(k, z); } return q; }; return { ...d, tm: d.tm * tm, plain: go(d.plain), crit: go(d.crit) }; };
  return [done({ ...x, d: only(x.d, fy[0], (n) => fy[n]) }), done({ ...y, d: only(y.d, 0, (n) => (n ? fx[n - 1] : 0)) })];
}
/** Exact chances of an attack against one of its targets, if nobody reacts. */
export function attackOdds(s: State, u: Unit, a: AtkDecl & { opts?: string[]; reflex?: 1; via?: 1 }, t: Unit, o: SoakOpts & { src?: Src } = {}): Odds {
  const l = rollsOf(s, u, a, t, o.src), dist = new Float64Array(256);
  if (!l.length) dist[0] = 1;
  let crit = 0, foiled = 0;
  for (const x of l) { const r = soak(s, t, x.d, x.src, u.id, o), d = coated(s, u, x.w, t, x.src, r.dist); for (let i = 0; i < 256; i++) dist[i] += d[i]; crit += r.crit; foiled += r.foiled; }
  return { ...summary(dist, t.hp > 0 ? t.hp + t.thp : 1, crit), foiled };
}
/** Exact chances of damage that is not an attack: a Power, a hazard, an ability. */
export function harmOdds(s: State, sp: RollSpec, src: Src | null, t: Unit, o: SoakOpts & { save?: number } = {}): Odds {
  const d = rollDist(s, guarded(s, sp, src, t), src), full = soak(s, t, d, src, sp.u, o);
  if (o.save) { const h = soak(s, t, d, src, sp.u, { ...o, half: true }); for (let i = 0; i < 256; i++) full.dist[i] = full.dist[i] * (1 - o.save) + h.dist[i] * o.save; full.foiled = full.foiled * (1 - o.save) + h.foiled * o.save; }
  return { ...summary(full.dist, t.hp > 0 ? t.hp + t.thp : 1, full.crit), foiled: full.foiled };
}
