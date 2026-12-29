// The complete damage roll of 5.2 step 3: base dice, Advantage, changes to retained dice, Total Miss and Critical Hit,
// exploding and bonus dice, and modifiers by type. Building it asks nothing, so Luck can simply build it again.
import type { G } from './core.ts';
import type { Flat, Term } from './data.ts';
import { dice, type ECtx } from './expr.ts';
import { amount, asks, flag, hasCond, mods, waive, type Applied, type QCtx } from './query.ts';
import type { DmgType, Src, State, Uid } from './types.ts';

/** A die that is subtracted (6963) stands among the bonus dice with a negative `r`. */
export interface DieR { d: number; r: number; type: DmgType; k: 'base' | 'explode' | 'bonus'; kept: boolean; was?: number; why?: string }
export interface Rolled {
  dice: DieR[];
  flat: Flat[];
  tm: boolean;
  crit: boolean;
  /** Totals by type, in listed order. */
  by: [DmgType, number][];
  total: number;
  /** Number of base dice rolled for the damage expression, before Advantage. */
  nBase: number;
  adv: string[];
  dis: string[];
}
export interface RollSpec {
  u: Uid;
  sid: number;
  /** Combatant that the conditional modifiers look at, or -1 for a shared roll with many targets. */
  tgt: Uid;
  /** Those targets: one that helps a shared roll must hold for every one of them, and one that hinders it for any (744, R-16). */
  tgs?: Uid[];
  /** For chances only: exploding dice that the target ignores. */
  drop?: { n: number; first: boolean };
  /** For chances only: tell the rolls with an exploding die apart. */
  mark?: boolean;
  base: Term[];
  flat: Flat[];
  bonus?: Term[];
  adv: string[];
  dis: string[];
  /** Exactly one base die, whatever adds more (Sweep, Off-Hand Weapon, Throwing Knives). */
  one?: boolean;
  /** Powers and flat damage never miss. */
  noTm?: boolean;
  noCrit?: boolean;
  traits: string[];
  /** A weapon's Masterwork reroll is still available. */
  master?: string;
  /** A committed Reaction rerolls one retained 1 (Conviction). Reported back as `usedOne`. */
  one1?: boolean;
  /** The rule that gives this reroll Advantage and frees it from Disadvantage (4861). */
  lucky?: string | null;
  /** Printed damage is complete: no modifiers beyond the listed ones. */
  bare?: boolean;
  /** No damage roll (op `damage` with `fixed`): of what adds to rolls, only a `dmg` that says so counts. */
  fixed?: boolean;
  /** Poison dice of somebody with a rule for them (2890): each maximum explodes without a Critical Hit, and each 1 is rolled again once. */
  burst?: boolean;
  ones?: boolean;
  why: string;
}
export const LADDER = [2, 3, 4, 6, 8, 10, 12, 20];
export const stepDie = (d: number, n: number, cap = 20): number => { let i = LADDER.indexOf(d); if (i < 0) i = LADDER.findIndex((x) => x >= d); i = Math.max(0, Math.min(LADDER.length - 1, i + n)); return Math.min(cap, LADDER[i]); };

export interface BuildOut { r: Rolled; spend: Applied[]; usedOne: boolean; usedMaster: boolean }

const twin = (a: Applied, b: Applied): boolean => a.m === b.m && a.en.own === b.en.own && a.en.wi === b.en.wi && a.en.nat === b.en.nat;
/** Flat bonuses and penalties to a shared roll that do not hold alike for all of its targets: each joins the damage of those it applies to alone (RC532 768). */
export function apart(s: State, u: Uid, src: Src | null, tgs: readonly Uid[], t: Uid): Applied[] {
  if (u < 0 || tgs.length < 2 || !asks(s, 'dmg')) return [];
  const l = tgs.map((x) => mods(s, 'dmg', u, { src, tgt: x, by: -1 }).filter((m) => m.m.v && !m.m.dice));
  return l[tgs.indexOf(t)]?.filter((m) => !l.every((x) => x.some((y) => twin(y, m) && amount(y) === amount(m)))) ?? [];
}
/** Modifiers without an amount that make a roll worse. */
const HINDERS = new Set<string>(['dmgDis', 'noCrit', 'noExplode']);
/** Everything that modifies the pool, gathered once so that a preview can use it too. */
export function pool(s: State, sp: RollSpec, src: Src | null): { base: Term[]; flat: Flat[]; bonus: (Term & { why?: string })[]; adv: string[]; dis: string[]; mode: -1 | 0 | 1; crit: number; noCrit: boolean; noEx: boolean; ones: Applied[]; /** The highest face that is rolled again, on every die (3040), and the rules behind it. */ low: number; lows: Applied[]; /** Dice that are subtracted. */ minus: (Term & { why: string })[]; bump: number; max: number; spend: Applied[]; fatal: boolean; deadly: boolean } {
  const qc: QCtx = { src, tgt: sp.tgt, by: -1 };
  const dq: QCtx = { src, tgt: sp.u, by: sp.u };
  const tgs = sp.tgt < 0 && sp.tgs && sp.tgs.length > 1 ? sp.tgs : null;
  const spent: Applied[] = [];
  const u = sp.u;
  let base = sp.base.map((t) => ({ ...t }));
  let flat = sp.flat.map((t) => ({ ...t }));
  const bonus: (Term & { why?: string })[] = (sp.bonus ?? []).map((t) => ({ ...t })), minus: (Term & { why: string })[] = [];
  const adv = [...sp.adv], dis = [...sp.dis];
  const primary = (): DmgType => base[0]?.type ?? flat[0]?.type ?? src?.types[0] ?? 'blunt';
  // A modifier that helps a shared roll holds for every target, and one that hinders it for any of them (RC532 768, Q2). Of several amounts the least favourable counts.
  const shared = (k: Parameters<typeof mods>[1]): Applied[] => {
    const l = tgs!.map((x) => mods(s, k, u, { ...qc, tgt: x })), out: Applied[] = [];
    const val = (m: Applied): number => (m.m.v ? amount(m) : m.m.dice ? (m.m.dice.dice.some((d) => d.sign > 0) || m.m.dice.flat.some((f) => f.sign > 0) ? 1 : -1) : HINDERS.has(k) ? -1 : 1);
    for (const m of l.flat()) {
      if (out.some((x) => twin(x, m))) continue;
      const y = l.map((x) => x.find((o) => twin(o, m))).filter((x): x is Applied => !!x), worst = y.reduce((a, b) => (val(b) < val(a) ? b : a));
      // A flat bonus or penalty that is not the same for all of them joins the damage of each alone: `apart`.
      if (k === 'dmg' && m.m.v && !m.m.dice && (y.length < l.length || y.some((x) => amount(x) !== amount(m)))) continue;
      if (y.length === l.length || val(worst) < 0) out.push(worst);
    }
    return out;
  };
  const mine = (k: Parameters<typeof mods>[1]): Applied[] => (u < 0 ? [] : tgs ? shared(k) : mods(s, k, u, qc));
  // What changes "fire damage rolls" for the whole battle, such as a Weather, changes every one of them: a hazard's too, and one that takes no bonus of its user (6963).
  const wide = (k: Parameters<typeof mods>[1]): Applied[] => (s.global.length ? mods(s, k, u, qc).filter((m) => m.en.u < 0 && m.en.z === undefined) : []);
  const q = (k: Parameters<typeof mods>[1]): Applied[] => (sp.fixed ? (k === 'dmg' ? mine(k).filter((m) => m.m.fixed) : []) : sp.bare || u < 0 ? wide(k) : mine(k));
  const is = (l: Applied[]): boolean => { let yes = false; for (const m of l) if (m.m.v === null || amount(m)) { yes = true; spent.push(m); } return yes; };
  const t = (k: Parameters<typeof mods>[1]): Applied[] => (sp.tgt < 0 ? [] : mods(s, k, sp.tgt, dq));
  /** Advantage or Disadvantage that the defence gives: to a shared roll Advantage when every target gives it, and Disadvantage when any does (R-16). */
  const def = (k: 'defAdv' | 'defDis'): Applied[] => { if (!tgs) return t(k); const l = tgs.map((x) => mods(s, k, x, dq)); return k === 'defDis' || l.every((x) => x.length) ? l.flat() : []; };
  // A defensive number of any one of several targets does not touch the others' roll.
  /** The one type that the whole roll has, whatever is added to it (5760). */
  let whole: DmgType | null = null;
  if (base.length) {
    for (const m of q('dmgType')) { const to = String(m.m.raw) as DmgType, all = m.m.type === 'all', from = primary(), is = (x: DmgType): boolean => all || x === from; if (all) whole = to; else if (whole === from) whole = null; base = base.map((b) => (is(b.type) ? { ...b, type: to } : b)); flat = flat.map((b) => (is(b.type) ? { ...b, type: to } : b)); spent.push(m); if (src) { src = { ...src, types: [...new Set(src.types.map((x) => (is(x) ? to : x)))] }; qc.src = dq.src = src; } }
    const first = base[0];
    for (const m of q('setDie')) { first.sides = Math.max(1, amount(m)); spent.push(m); }
    for (const m of q('dieStep')) { first.sides = stepDie(first.sides, amount(m), 12); spent.push(m); }
    if (sp.one) base = [{ ...first, n: 1 }];
    else { let more = 0; for (const m of q('baseDice')) { more += amount(m); spent.push(m); } if (src?.k === 'attack' && src.melee && sp.tgt >= 0 && hasCond(s.units[sp.tgt], 'sleeping')) more++; if (more) first.n = Math.max(1, first.n + more); }
    for (const m of q('dmgAdv')) { adv.push(m.en.r.name); spent.push(m); }
    for (const m of q('dmgDis')) { dis.push(m.en.r.name); spent.push(m); }
    for (const m of def('defAdv')) { adv.push(m.en.r.name); spent.push(m); }
    for (const m of def('defDis')) { dis.push(m.en.r.name); spent.push(m); }
    if (sp.lucky) { dis.length = 0; adv.push(sp.lucky); }
    if (adv.length || dis.length) waive(mine, adv, dis, spent);
  }
  const add = (m: Applied): void => {
    const type = (m.m.type as DmgType | undefined) ?? primary();
    if (m.m.dice) { for (const d of m.m.dice.dice) { const n = Number(d.n(m.c)), sides = Number(d.sides(m.c)); if (n > 0) { if (d.sign < 0) minus.push({ n, sides, type, why: m.en.r.name }); else bonus.push({ n, sides, type, why: m.en.r.name }); } } for (const f of m.m.dice.flat) { const n = Number(f.f(m.c)) * f.sign; if (n) flat.push({ n, type, why: m.en.r.name }); } } else { const n = amount(m); if (n) flat.push({ n, type, why: m.en.r.name }); }
    spent.push(m);
  };
  // 7.4: only the best bonus from items counts once when it is an enhancement; damage bonuses from different items add.
  for (const m of q('dmg')) add(m);
  for (const m of q('bonusDice')) add(m);
  if (whole) for (const l of [flat, bonus, minus]) for (const x of l) x.type = whole;
  for (const m of t('defDmg')) add(m);
  let crit = 0;
  for (const m of q('critOn')) { crit = Math.max(crit, amount(m)); spent.push(m); }
  for (const m of t('defCrit')) { crit = Math.max(crit, amount(m)); spent.push(m); }
  const noCrit = !!sp.noCrit || is(mine('noCrit')) || is(t('defNoCrit'));
  const noEx = noCrit || is(mine('noExplode'));
  let bump = 0, max = 0;
  for (const m of q('bumpDie')) { bump += amount(m); spent.push(m); }
  for (const m of q('maxDie')) { max += amount(m); spent.push(m); }
  let low = 0;
  const lows = q('rerollLow');
  for (const m of lows) low = Math.max(low, amount(m));
  const aegis = (tgs ?? (sp.tgt >= 0 ? [sp.tgt] : [])).some((x) => flag(s, 'custom', x, { ...dq, e: { k: 'noFatalDeadly' } })), quiet = sp.tgt >= 0 && asks(s, 'defNoRider') && mods(s, 'defNoRider', sp.tgt, dq).some((m) => m.m.raw === 'all');
  return { base, flat, bonus, adv, dis, mode: adv.length && !dis.length ? 1 : dis.length && !adv.length ? -1 : 0, crit, noCrit, noEx, ones: q('rerollOnes'), low, lows, minus, bump, max, spend: spent, fatal: sp.traits.includes('fatal') && !aegis && !quiet, deadly: sp.traits.includes('deadly') && !aegis && !quiet };
}

export function buildRoll(g: G, sp: RollSpec): BuildOut {
  const s = g.s, src = g.srcOpt(sp.sid);
  const p = pool(s, sp, src);
  const out: DieR[] = [];
  let usedOne = false, usedMaster = false;
  const roll = (d: number, type: DmgType, k: DieR['k'], why?: string): DieR => { const x: DieR = { d, r: g.d(d, `${sp.why}${k === 'explode' ? ' (exploding)' : k === 'bonus' ? ` (${why ?? 'bonus'})` : ''}`), type, k, kept: true, ...(why ? { why } : {}) }; out.push(x); return x; };
  for (const b of p.base) for (let i = 0; i < b.n; i++) roll(b.sides, b.type, 'base');
  const nBase = out.length;
  if (p.mode && nBase) {
    let top = p.base[0];
    for (const b of p.base) if (b.sides > top.sides) top = b;
    roll(top.sides, top.type, 'base');
    let drop: DieR | null = null;
    for (const x of out) if (x.d === top.sides && (!drop || (p.mode > 0 ? x.r < drop.r : x.r > drop.r))) drop = x;
    drop!.kept = false;
  }
  const kept = out.filter((x) => x.kept);
  const redo = (x: DieR, why: string): void => { x.was = x.r; x.why ??= why; x.r = g.d(x.d, `${sp.why} (${why})`); };
  let lower = p.lows.some((m) => m.m.once === 'next');
  const lift = (x: DieR): DieR => { if (x.r <= p.low && x.was === undefined && 2 * x.r < x.d + 1) { redo(x, p.lows[0].en.r.name); lower = true; } return x; };
  if (p.low) for (const x of kept) lift(x);
  // Permitted changes to retained dice: rerolls first, then +1, then "treat as its maximum".
  for (const m of p.ones) { const all = m.m.raw === 'all' || amount(m) === 0; let did = m.m.once === 'next'; for (const x of kept) if (x.r === 1 && x.was === undefined) { redo(x, m.en.r.name); did = true; if (!all) break; } if (did) p.spend.push(m); }
  if (sp.master) { const x = kept.find((y) => y.r === 1 && y.was === undefined); if (x) { redo(x, 'Masterwork'); usedMaster = true; } }
  if (sp.one1) { const x = kept.find((y) => y.r === 1); if (x) { redo(x, 'Conviction'); usedOne = true; } }
  for (let i = 0; i < p.bump; i++) {
    let b: DieR | null = null;
    // The +1 goes where it is worth most: a die one below its maximum, or a lone 1 that would be a Total Miss.
    for (const x of kept) if (x.r < x.d && (!b || score(x) > score(b))) b = x;
    if (b) { b.was ??= b.r; b.r++; b.why ??= '+1'; }
  }
  for (let i = 0; i < p.max; i++) { let b: DieR | null = null; for (const x of kept) if (x.r < x.d && (!b || x.d - x.r > b.d - b.r)) b = x; if (b) { b.was ??= b.r; b.r = b.d; b.why ??= 'maximum'; } }
  const tm = !sp.noTm && kept.length > 0 && kept.every((x) => x.r === 1);
  let crit = false;
  if (!tm && !p.noCrit) for (const x of kept) if (x.r >= x.d - p.crit) crit = true;
  if (!tm) {
    if (crit && !p.noEx) {
      for (const x of kept) {
        if (x.r !== x.d) continue;
        let d = x.d;
        if (p.fatal) d = stepDie(x.d, 1);
        let e = lift(roll(d, x.type, 'explode', p.fatal ? 'Fatal' : undefined)), guard = 0;
        while (e.r === e.d && ++guard < 60) e = lift(roll(d, x.type, 'explode', p.fatal ? 'Fatal' : undefined));
      }
    }
    if (crit && p.deadly && p.base[0]) lift(roll(p.base[0].sides, p.base[0].type, 'bonus', 'Deadly'));
    for (const b of p.bonus) for (let i = 0; i < b.n; i++) { const x = roll(b.sides, b.type, 'bonus'); if (b.why) x.why = b.why; lift(x); }
    if (sp.ones) for (const x of kept) if (x.r === 1 && x.d > 1 && x.was === undefined) redo(x, 'Reroll');
    if (sp.burst) for (const x of kept) if (x.r === x.d && x.d > 1) { let e = roll(x.d, x.type, 'explode'), guard = 0; while (e.r === e.d && ++guard < 60) e = roll(x.d, x.type, 'explode'); }
    for (const b of p.minus) for (let i = 0; i < b.n; i++) { const x = roll(b.sides, b.type, 'bonus', b.why); x.r = -x.r; }
  }
  if (lower) p.spend.push(...p.lows);
  const r: Rolled = { dice: out, flat: p.flat, tm, crit, by: [], total: 0, nBase, adv: p.adv, dis: p.dis };
  tally(r);
  return { r, spend: p.spend, usedOne, usedMaster };
}
const score = (x: DieR): number => (x.r === x.d - 1 ? 1000 + x.d : x.r === 1 ? 500 : 100 - x.d);

/** Totals by type, in the order listed: base dice, dropped or not, then flat parts, then bonus dice (1552). No type falls below 0. */
export function tally(r: Rolled): void {
  const m = new Map<DmgType, number>();
  if (!r.tm) {
    const has = new Set<DmgType>();
    for (const x of r.dice) { if (x.k === 'base') m.set(x.type, 0); if (x.kept && x.r > 0) has.add(x.type); }
    for (const f of r.flat) { m.set(f.type, (m.get(f.type) ?? 0) + f.n); has.add(f.type); }
    for (const x of r.dice) if (x.kept && x.r > 0) m.set(x.type, (m.get(x.type) ?? 0) + x.r);
    for (const x of r.dice) if (x.r < 0 && m.has(x.type)) m.set(x.type, m.get(x.type)! + x.r);
    // Of a type whose only die was dropped, nothing is left.
    for (const t of [...m.keys()]) if (!has.has(t)) m.delete(t);
  }
  r.by = [...m].map(([t, n]) => [t, Math.max(0, n)]);
  r.total = r.by.reduce((a, x) => a + x[1], 0);
}

/** Terms and flat parts of a dice expression at this moment. */
export function terms(roll: string, type: DmgType, c: ECtx): { base: Term[]; flat: Flat[] } {
  const e = dice(roll), base: Term[] = [], flat: Flat[] = [];
  for (const d of e.dice) { const n = Math.max(0, Number(d.n(c))); if (n) base.push({ n, sides: Number(d.sides(c)), type }); }
  for (const f of e.flat) { const n = Number(f.f(c)) * f.sign, ab = /^(STR|DEX|INT|SPI)$/i.exec(f.raw)?.[1].toUpperCase(); if (n) flat.push({ n, type, ...(ab ? { why: ab } : f.raw === "n('share')" && c.names?.shareOf ? { why: `share of ${c.names.shareOf}` } : {}) }); }
  return { base, flat };
}

/** A plain rolled number: healing, HP loss, coins, Temporary HP. Logged as one roll. */
export function rollNumber(g: G, roll: string | number, why: string, c: ECtx, x: Record<string, unknown> = {}, how: { explode?: boolean; adv?: boolean; /** Each 1 is rolled again once, but none that an explosion brought. */ ones?: boolean; /** Each die that shows this or less, too. */ low?: number } = {}): number {
  if (typeof roll === 'number') return roll;
  const e = dice(roll);
  let n = 0;
  const ds: { d: number; r: number; out?: boolean }[] = [];
  let mod = 0;
  const l: { k: number; sides: number; sign: number }[] = [];
  // With Advantage, dice of one size are one type, wherever they stand in the roll.
  for (const d of e.dice) { const k = Math.max(0, Number(d.n(c))), sides = Number(d.sides(c)), same = how.adv ? l.find((x) => x.sides === sides && x.sign === d.sign) : undefined; if (same) same.k += k; else l.push({ k, sides, sign: d.sign }); }
  // One type is affected: the one with the most sides (541).
  const top = how.adv ? l.reduce<(typeof l)[0] | null>((a, x) => (x.k && (!a || x.sides > a.sides) ? x : a), null) : null;
  for (const d of l) { const { k, sides } = d;
    const got: number[] = [];
    for (let i = 0; i < k + (d === top ? 1 : 0); i++) got.push(g.d(sides, why));
    if (d === top) { const lo = got.indexOf(Math.min(...got)); ds.push({ d: sides, r: got[lo], out: true }); got.splice(lo, 1); }
    const low = Math.max(how.ones ? 1 : 0, how.low ?? 0);
    if (low && d.sign > 0) for (let i = 0; i < got.length; i++) if (got[i] <= low && 2 * got[i] < sides + 1) { ds.push({ d: sides, r: got[i], out: true }); got[i] = g.d(sides, `${why} (rerolled)`); }
    for (const r of got) { ds.push({ d: sides, r }); n += r * d.sign; }
    if (how.explode && sides > 1) for (let i = 0; i < got.length && got.length < 60; i++) if (got[i] === sides) { const r = g.d(sides, `${why} (explodes)`); got.push(r); ds.push({ d: sides, r }); n += r * d.sign; }
  }
  for (const f of e.flat) mod += (Number(f.f(c)) || 0) * f.sign;
  n += mod;
  if (ds.length) g.emit('roll', { why, dice: ds, mod, total: n, expr: roll, ...x });
  return n;
}
