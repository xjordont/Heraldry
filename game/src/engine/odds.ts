// The exact chances of a damage roll, worked out without rolling: what a preview, a Reaction prompt, and a bot look at.
// It reads the same pool, armour plan, and modifiers as the roll itself, so it cannot disagree with the rules.
import type { AtkDecl } from './attack.ts';
import { attackRoll } from './attack.ts';
import { avNet, avPlan, dropOf, mult, noFatal, quiets } from './hp.ts';
import { amount, asks, flag, lurking, mods, sum as total } from './query.ts';
import { pool, stepDie, type RollSpec } from './roll.ts';
import { facts, profile } from './unit.ts';
import { PHYSICAL, type DmgType, type Src, type State, type Uid, type Unit } from './types.ts';

/** Chances of every result, by whether it is a Critical Hit. Keys hold one amount for each damage type, base 256. */
interface Dist { types: DmgType[]; tm: number; plain: Map<number, number>; crit: Map<number, number> }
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
  const ones = p.ones.map((m) => (m.m.raw === 'all' || amount(m) === 0 ? 'a' : '1')).join('') + (sp.master ? '1' : '');
  const key = JSON.stringify([p.base, p.flat.map((f) => [f.n, f.type]), p.bonus, p.mode, p.crit, p.noCrit, p.noEx, ones, p.bump, p.max, p.fatal, p.deadly, !!sp.noTm, sp.drop?.n, sp.drop?.first, ...(p.low || p.minus.length ? [p.low, p.minus.map((m) => [m.n, m.sides, m.type])] : [])]);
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
  else if (!p.mode && !ones && !p.bump && !p.max && !sp.drop) {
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
    for (const b of byEx.values()) { let m = b.m; const boom = b.ex.map((x) => ({ d: p.fatal ? stepDie(ds[x].d, 1) : ds[x].d, u: ds[x].u })); if (sp.drop) m = fold(m, dropped(boom, sp.drop)); else for (const x of boom) m = fold(m, explosion(x.d, x.u, p.low)); for (const [k, q] of m) put(crit, k, q); }
  }
  if (p.deadly && p.base[0]) crit = fold(crit, flatDie(p.base[0].sides, at(p.base[0].type), p.low));
  for (const b of p.bonus) for (let i = 0; i < b.n; i++) { const e = flatDie(b.sides, at(b.type), p.low); plain = fold(plain, e); crit = fold(crit, e); }
  // Flat modifiers last: no type falls below 0.
  const flat = types.map((t) => p.flat.reduce((a, f) => a + (f.type === t ? f.n : 0), 0));
  const shift = (m: M): M => { const o: M = new Map(); for (const [k, q] of m) { let j = 0; types.forEach((_, i) => { j += Math.min(255, Math.max(0, part(k, i) + flat[i])) * scale(i); }); put(o, j, q); } return o; };
  // Dice that are subtracted, from the damage of their type and not below 0.
  const less = (m: M): M => { for (const b of p.minus) { const j = types.indexOf(b.type); if (j >= 0) for (let i = 0; i < b.n; i++) { const o: M = new Map(); for (const [k, q] of m) { const x = part(k, j); for (let r = 1; r <= b.sides; r++) put(o, k - Math.min(x, r) * scale(j), q / b.sides); } m = o; } } return m; };
  const out: Dist = { types, tm, plain: less(shift(plain)), crit: less(shift(crit)) };
  if (cache.size > 4000) cache.clear();
  cache.set(key, out);
  return out;
}
const part = (k: number, i: number): number => Math.floor(k / scale(i)) % 256;

export interface Odds { avg: number; lo: number; hi: number; ko: number; none: number; /** Chance of a Critical Hit. */ crit: number; dist: Float64Array }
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
export interface SoakOpts { block?: boolean; noAv?: boolean; /** Not an attack or a Power: no critical rider. */ plain?: boolean; /** Halved after a passed Check. */ half?: boolean }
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
/** What one combatant would suffer from a roll: AV, reductions, and damage-type traits (5.1.1), as chances for each amount. */
export function soak(s: State, u: Unit, d: Dist, src: Src | null, by: Uid, o: SoakOpts = {}): { dist: Float64Array; crit: number } {
  const out = new Float64Array(256);
  out[0] += d.tm;
  const plan = avPlan(s, u, src, by, !!o.block), dice = avDice(plan.dice), prim = (src?.k === 'attack' ? d.types[0] : null) ?? src?.types[0] ?? d.types[0] ?? 'blunt';
  const m = d.types.map((t) => mult(s, u, t, src, by).m), phys = d.types.map((t) => PHYSICAL.has(t));
  const noCrit = flag(s, 'defNoCrit', u.id, { src, tgt: by, by });
  const reds = mods(s, 'reduce', u.id, { src, tgt: by, by }).map((x) => ({ n: x.m.dice ? x.m.dice.dice.reduce((a, z) => a + Number(z.n(x.c)) * (Number(z.sides(x.c)) + 1) / 2, 0) + x.m.dice.flat.reduce((a, z) => a + Number(z.f(x.c)) * z.sign, 0) : amount(x), t: x.m.type ? x.m.type.split(' ') : null })).sort((a, b) => (a.t ? 0 : 1) - (b.t ? 0 : 1));
  const halves = mods(s, 'reduce', u.id, { src, tgt: by, by, e: { k: 'half' } }).some((x) => x.m.type === 'half');
  // Of a Critical Hit, its rider may not reach them. Some damage gets past any AV, and what the attacker finally deals may change (4834, 4750, 2482).
  const calm = asks(s, 'defNoRider') && flag(s, 'defNoRider', u.id, { src, tgt: by, by }), sure = by >= 0 && !o.plain ? total(s, 'sureDmg', by, { src, tgt: u.id }) : 0, last = by >= 0 ? total(s, 'finalDmg', by, { src, tgt: u.id }) : 0;
  const body = phys.indexOf(true), quick = !reds.length && !halves && sure <= 0 && !last && (phys.lastIndexOf(true) === body || m.every((x, i) => !phys[i] || x === 1));
  let critP = 0;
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
    for (const [k, p] of map) {
      if (crit) critP += p;
      const v = d.types.map((_, i) => { const x = part(k, i); return o.half ? Math.floor(x / 2) : x; });
      for (const [av, q] of net) {
        let left = sure > 0 ? Math.max(0, Math.min(av, v.reduce((a, x, i) => a + (phys[i] ? x : 0), 0) - sure)) : av, sum = 0;
        const w = v.slice();
        for (let i = 0; i < w.length; i++) if (phys[i] && left > 0) { const c = Math.min(w[i], left); w[i] -= c; left -= c; }
        for (const r of reds) { let l = r.n; for (let i = 0; i < w.length && l > 0; i++) if (w[i] > 0 && (!r.t || r.t.includes(d.types[i]) || (phys[i] && r.t.includes('physical')))) { const c = Math.min(w[i], l); w[i] -= c; l -= c; } }
        for (let i = 0; i < w.length; i++) { const x = Math.floor(w[i] * m[i]); sum += halves ? Math.floor(x / 2) : x; }
        out[Math.min(255, sum > 0 ? Math.max(0, sum + last) : 0)] += p * q;
      }
    }
  };
  pass(d.plain, false); pass(d.crit, !noCrit);
  return { dist: out, crit: critP };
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
/** The roll as it counts for one target, which may ignore some dice of a Critical Hit. */
function guarded(s: State, sp: RollSpec, src: Src | null, t: Unit): RollSpec {
  const drop = dropOf(s, t, src, sp.u), one = sp.tgt >= 0 || !(sp.traits.includes('fatal') || sp.traits.includes('deadly')), traits = one ? sp.traits : noFatal(s, t, src, sp.u) ? sp.traits.filter((x) => x !== 'fatal' && x !== 'deadly') : quiets(s, t.id, src, sp.u) ? sp.traits.filter((x) => x !== 'deadly') : sp.traits;
  const mark = sp.tgt < 0 && asks(s, 'defDmg') ? mods(s, 'defDmg', t.id, { src, tgt: sp.u, by: sp.u }) : [], type = sp.base[0]?.type ?? sp.flat[0]?.type ?? 'blunt';
  if (mark.length) sp = { ...sp, flat: [...sp.flat, ...mark.filter((m) => !m.m.dice).map((m) => ({ n: amount(m), type: (m.m.type as DmgType | undefined) ?? type }))], bonus: [...(sp.bonus ?? []), ...mark.flatMap((m) => m.m.dice?.dice.map((d) => ({ n: Number(d.n(m.c)), sides: Number(d.sides(m.c)), type: (m.m.type as DmgType | undefined) ?? type })) ?? [])] };
  return drop || traits !== sp.traits ? { ...sp, traits, ...(drop ? { drop: { n: drop.n, first: drop.first } } : {}) } : sp;
}
/** Exact chances of an attack against one of its targets, if nobody reacts. */
export function attackOdds(s: State, u: Unit, a: AtkDecl & { opts?: string[]; reflex?: 1; via?: 1 }, t: Unit, o: SoakOpts & { src?: Src } = {}): Odds {
  const one = (w: number): { dist: Float64Array; crit: number } => {
    const src = o.src ?? mockSrc(s, u, a, w, { via: !!a.via }), sp = guarded(s, attackRoll(s, u, { ...a, u: u.id }, src, w), src, t);
    if (!sp.base.length && !sp.flat.length) return { dist: new Float64Array([1]), crit: 0 };
    return soak(s, t, rollDist(s, { ...sp, sid: -1 }, src), src, u.id, o);
  };
  let r = one(a.w);
  if (a.w2 !== undefined) { const q = one(a.w2), d = new Float64Array(256); let fa = 0, fb = 0, was = 0; for (let i = 0; i < 256; i++) { fa += r.dist[i] ?? 0; fb += q.dist[i] ?? 0; d[i] = fa * fb - was; was = fa * fb; } r = { dist: d, crit: 1 - (1 - r.crit) * (1 - q.crit) }; }
  return summary(r.dist, t.hp > 0 ? t.hp + t.thp : 1, r.crit);
}
/** Exact chances of damage that is not an attack: a Power, a hazard, an ability. */
export function harmOdds(s: State, sp: RollSpec, src: Src | null, t: Unit, o: SoakOpts & { save?: number } = {}): Odds {
  const d = rollDist(s, guarded(s, sp, src, t), src), full = soak(s, t, d, src, sp.u, o);
  if (o.save) { const h = soak(s, t, d, src, sp.u, { ...o, half: true }); for (let i = 0; i < 256; i++) full.dist[i] = full.dist[i] * (1 - o.save) + h.dist[i] * o.save; }
  return summary(full.dist, t.hp > 0 ? t.hp + t.thp : 1, full.crit);
}
