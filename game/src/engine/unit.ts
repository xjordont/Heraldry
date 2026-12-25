// One combatant: gear, statistics, permissions, conditions, resources, and attached rules. Nothing here asks a question.
import { C } from './content.ts';
import type { G } from './core.ts';
import { terrKeyOf } from './geom.ts';
import { D, type ArmourProfile, type Flat, type Term, type WeaponProfile } from './data.ts';
import { dice, VOC } from './expr.ts';
import { ability, allied, amount, best, entries, flag, hasCond, inPlay, maxHp, maxLuck, maxNrg, memo, mods, moved, named, sum, touch, type QCtx } from './query.ts';
import { NEGATIVE, type CondInst, type CondName, type DmgType, type Expiry, type RuleInst, type Side, type SizeCode, type Sq, type Src, type State, type Uid, type Unit, type Until, type Zone } from './types.ts';

/* -------------------------------------------------------------------- gear */

export interface Gear { chest: ArmourProfile | null; shield: ArmourProfile | null; shieldAt: number; weapons: WeaponProfile[]; dexPen: number; maxSpeed: number | null; metalChest: boolean; metalAny: boolean; hands: number }
export function gear(s: State, u: Unit): Gear {
  return memo(s, `gear${u.id}`, () => {
    const g: Gear = { chest: null, shield: null, shieldAt: -1, weapons: [], dexPen: 0, maxSpeed: null, metalChest: false, metalAny: false, hands: 0 };
    if (u.x?.nogear) return g;
    // Learn to Play prints Speed and ability scores as they are used, and names no DEX Pen or Max Speed (16172 to 16216).
    const free = !s.rules.gearLimits, cap = (n: number | null): void => { if (n !== null && !free) g.maxSpeed = g.maxSpeed === null ? n : Math.min(g.maxSpeed, n); };
    u.items.forEach((it, i) => {
      if (it.slot === 'chest') { const a = D.armour(it); if (a) { g.chest = a; g.dexPen += a.dexPen; cap(a.maxSpeed); if (a.castMetal) { g.metalChest = true; g.metalAny = true; } } }
      if (it.slot === 'main' || it.slot === 'off' || it.slot === 'both') {
        const sh = D.shield(it);
        if (sh) { g.shield = sh; g.shieldAt = i; g.dexPen += sh.dexPen; cap(sh.maxSpeed); if (sh.castMetal) g.metalAny = true; }
        g.hands += it.slot === 'both' ? 2 : 1;
      }
    });
    g.weapons = u.weapons.map((w) => { const p = D.weapon(u.items[w.i] ?? { e: w.w, q: 1 }); if (!p) throw new Error(`No weapon profile for ${w.w}`); if (p.metal && !p.traits.includes('elven')) g.metalAny = true; return p; });
    if (free) g.dexPen = 0;
    return g;
  });
}

/** One attack that a combatant can make, with everything printed about it. */
export interface Prof {
  ent: string;
  name: string;
  weapon: number;
  nat?: string;
  dice: Term[];
  flat: Flat[];
  traits: string[];
  choice: DmgType[] | null;
  /** Inches. 0 when it cannot be used that way. */
  reach: number;
  range: number;
  melee: boolean;
  ranged: boolean;
  thrown: boolean;
  metal: boolean;
  magical: boolean;
  plus: number;
  quals: string[];
  /** Ability added to damage, 'best' for the higher of STR and DEX, or null when the printed damage is complete. */
  ab: 'STR' | 'DEX' | 'best' | null;
  one: boolean;
  two: boolean;
  unarmed: boolean;
  offhand: boolean;
}
export const UNARMED = 'wpn.unarmed-combat';
export const hasTrait = (p: { traits: string[] }, t: string): boolean => p.traits.includes(t);

export function profile(s: State, u: Unit, w: number, nat: string | undefined, how: 'melee' | 'ranged' | 'thrown', two = false): Prof {
  if (nat && nat !== UNARMED) {
    const n = D.nat(nat);
    const key = `nat|${nat}`;
    const parsed = memo(s, key, () => {
      const terms: Term[] = [], flat: Flat[] = [], more: { f: (c: any) => number; type: DmgType; sign: number }[] = [];
      for (const part of n.dmg) {
        const e = dice(part.roll);
        for (const d of e.dice) terms.push({ n: d.n({} as any), sides: d.sides({} as any), type: part.type });
        for (const f of e.flat) if (/^\d+$/.test(f.raw)) flat.push({ n: Number(f.raw) * f.sign, type: part.type }); else more.push({ f: f.f, type: part.type, sign: f.sign });
      }
      return { terms, flat, more };
    });
    const flat = parsed.more.length ? [...parsed.flat, ...parsed.more.map((m) => ({ n: m.f({ s, self: u.id, tgt: -1, by: -1, own: u.id, it: -1, src: null }) * m.sign, type: m.type }))] : parsed.flat;
    const melee = n.kind !== 'ranged' && how === 'melee';
    return { ent: nat, name: n.name, weapon: -1, nat, dice: parsed.terms, flat, traits: n.thrown ? THROWN : n.reload ? RELOAD : NONE, choice: null, reach: melee ? n.reach : 0, range: melee ? 0 : n.range ?? 0, melee, ranged: !melee, thrown: !!n.thrown && !melee, metal: false, magical: false, plus: 0, quals: [], ab: null, one: false, two: false, unarmed: false, offhand: false };
  }
  const gr = gear(s, u);
  if (nat === UNARMED) {
    const p = D.weapon({ e: UNARMED, q: 1 })!;
    return { ent: UNARMED, name: p.name, weapon: -1, nat, dice: p.dice, flat: p.flat, traits: p.traits, choice: null, reach: 1, range: 0, melee: true, ranged: false, thrown: false, metal: false, magical: false, plus: 0, quals: [], ab: hasTrait(p, 'finesse') ? 'DEX' : 'STR', one: false, two: false, unarmed: true, offhand: false };
  }
  const p = gr.weapons[w];
  if (!p) throw new Error(`${u.name} has no weapon ${w}`);
  const wi = u.weapons[w];
  const both = p.hands === 2 || (p.versatile && (two || wi.hands === 2));
  const fin = p.traits.includes('finesse');
  const base: Pick<Prof, 'ent' | 'name' | 'weapon' | 'dice' | 'flat' | 'traits' | 'choice' | 'metal' | 'magical' | 'plus' | 'quals' | 'one' | 'two' | 'unarmed' | 'offhand'> = {
    ent: p.id, name: u.items[wi.i]?.name ?? p.name, weapon: w, dice: both && p.dice2 ? p.dice2 : p.dice, flat: both && p.flat2 ? p.flat2 : p.flat, traits: p.traits, choice: p.choice, metal: p.metal, magical: p.magical, plus: p.plus, quals: p.quals, one: !!p.one, two: both, unarmed: false, offhand: isOffhand(u, w),
  };
  const shooter = p.traits.includes('ranged');
  if (how === 'melee') return { ...base, reach: shooter ? 0 : p.traits.includes('reach') ? 2 : 1, range: 0, melee: !shooter, ranged: false, thrown: false, ab: fin ? 'DEX' : 'STR' };
  const thrown = how === 'thrown';
  return { ...base, reach: 0, range: thrown ? (p.traits.includes('thrown') ? p.range ?? 6 : 0) : shooter ? p.range ?? 0 : 0, melee: false, ranged: true, thrown, ab: thrown ? (fin ? 'DEX' : 'best') : 'DEX' };
}
const THROWN = ['thrown'], RELOAD = ['reload'], NONE: string[] = [];
/** The second of two one-handed weapons (6.13). u.x.primary holds the index of the Primary Weapon when it is not the first. */
export const primaryOf = (u: Unit): number => { const p = u.x?.primary as number | undefined; return p !== undefined && p < u.weapons.length ? p : 0; };
export const isOffhand = (u: Unit, w: number): boolean => u.weapons.length > 1 && u.weapons[w]?.hands === 1 && w !== primaryOf(u);

/** A thrown weapon is out until its wielder's next activation starts (7.7), and a Reload weapon needs reloading. */
export function ready(u: Unit, w: number, how: 'melee' | 'ranged' | 'thrown' | 'parry' = 'melee'): string | null {
  const x = u.weapons[w];
  if (!x) return 'That weapon is not in hand.';
  if (x.qty !== undefined && x.qty - (x.out ?? 0) <= 0) return 'It has been thrown, and returns at the start of your next activation.';
  return x.spent && how === 'ranged' ? 'It must be reloaded.' : null;
}
/** Attacks of its own profile that a combatant has fired and not reloaded (1291). Held weapons keep that themselves. */
export const firedNat = (u: Unit): string[] => (u.x?.fired as string[] | undefined) ?? NONE;
type Way = { w: number; nat?: string; how: 'melee' | 'ranged' | 'thrown' };
/** Is this attack ready to be made: in hand, not thrown away, and loaded? */
export const armed = (u: Unit, k: Way): boolean => (k.nat ? k.how !== 'ranged' || !firedNat(u).includes(k.nat) : !ready(u, k.w, k.how === 'thrown' ? 'melee' : k.how));
/** Is it one of the attacks that a rule grants: that natural attack, or that kind of attack? */
export const granted = (o: { nat?: string; how?: string }, k: Way): boolean => (!o.nat || k.nat === o.nat) && (o.how !== 'melee' || k.how === 'melee') && (o.how !== 'ranged' || k.how !== 'melee') && (o.how !== 'weapon' || !k.nat);

/** Every way this combatant could attack, ignoring targets. */
export function attacksOf(s: State, u: Unit): { w: number; nat?: string; how: 'melee' | 'ranged' | 'thrown'; p: Prof }[] {
  return memo(s, `atk${u.id}`, () => {
    const out: { w: number; nat?: string; how: 'melee' | 'ranged' | 'thrown'; p: Prof }[] = [];
    const add = (w: number, nat: string | undefined, how: 'melee' | 'ranged' | 'thrown'): void => { const p = profile(s, u, w, nat, how); if (p.melee ? p.reach > 0 : p.range > 0) out.push({ w, nat, how, p }); };
    const gr = gear(s, u);
    u.weapons.forEach((_, i) => { const p = gr.weapons[i]; if (!p.traits.includes('ranged')) add(i, undefined, 'melee'); else add(i, undefined, 'ranged'); if (p.traits.includes('thrown')) add(i, undefined, 'thrown'); });
    for (const n of u.nat) { const a = D.nat(n); if (a.special) continue; if (a.kind !== 'ranged') add(-1, n, 'melee'); if (a.kind !== 'melee') add(-1, n, a.thrown ? 'thrown' : 'ranged'); }
    if (u.kind === 'hero' && !u.weapons.length && !gr.shield && !u.nat.length && gr.hands === 0) add(-1, UNARMED, 'melee');
    return out;
  });
}
/** Farthest melee distance of this combatant's melee attacks, in inches (0: none). */
export function meleeReach(s: State, u: Unit): number {
  return memo(s, `mr${u.id}`, () => { let r = 0; for (const a of attacksOf(s, u)) if (a.how === 'melee') r = Math.max(r, reachOf(s, u, a.p)); return r; });
}
export function reachOf(s: State, u: Unit, p: Prof): number {
  if (!p.melee) return 0;
  const m = best(s, 'reach', u.id, 'max', { src: { weapon: p.weapon, nat: p.nat, melee: true } as Src });
  return Math.max(p.reach, m ?? 0);
}

/* -------------------------------------------------------------- statistics */

/** Damage modifier or Check modifier from an ability score, after DEX Pen (7.10). */
export const abilityMod = (s: State, u: Unit, a: 'STR' | 'DEX' | 'INT' | 'SPI'): number => ability(s, u, a) + (a === 'DEX' && u.ab ? gear(s, u).dexPen : 0);

VOC.member.dexMod = (c, u) => abilityMod(c.s, c.s.units[u], 'DEX');

/** Speed for one Move, in half inches. */
export function speed(s: State, u: Unit, mode: 'walk' | 'fly' | 'swim' | 'climb' | 'burrow' = 'walk'): number {
  if (hasCond(u, 'immobilized')) return 0;
  let v: number;
  if (mode === 'walk') {
    v = u.spd / 2 + sum(s, 'speed', u.id);
    let cap = gear(s, u).maxSpeed;
    const m = best(s, 'speedMax', u.id, 'min');
    if (m !== null) cap = cap === null ? m : Math.min(cap, m);
    if (cap !== null) v = Math.min(v, cap);
    const lo = best(s, 'speedMin', u.id, 'max');
    if (lo !== null) v = Math.max(v, lo);
  } else {
    const b = best(s, mode, u.id, 'max');
    if (b === null) return 0;
    v = b;
  }
  v = Math.max(0, v);
  if (v > 0 && (hasCond(u, 'slowed') || flag(s, 'speedHalve', u.id))) v = Math.max(1, Math.floor(v / 2));
  return v * 2;
}
export const hideDistance = (s: State, u: Unit): number => { const m = best(s, 'hideDist', u.id, 'min'); return m === null ? 2 : m; };

/* ------------------------------------------------------------- permissions */

export const ko = (u: Unit): boolean => u.hp <= 0;
export const onBoard = (u: Unit): boolean => u.at === 'in';
/** Its own activation has ended under it, and only what is under way still has to come to rest (5.8 step 1). It may be back on its feet by now. */
export const cut = (u: Unit): boolean => u.acting && !!u.x?.cut;
/** It ended because this combatant fell or left, so that nothing triggers at its end (1776). An activation that a rule ends (2) still resolves its end (3.3.1). */
export const felled = (u: Unit): boolean => u.acting && u.x?.cut === 1;
/** 1776: a Poisoned that would have triggered at the end of an activation that was cut short remains, and waits for the next one. */
export function keepPoison(u: Unit): void { const p = cond(u, 'poisoned'); if (p?.until?.t === 'actEnd' && p.until.u === u.id && p.until.n <= u.acts) p.until = { ...p.until, n: u.acts + 1 }; }
/** Stunned, Sleeping, Knocked Out: no actions, attacks, Powers, or Reactions (5.9). */
export const helpless = (s: State, u: Unit): boolean => u.hp <= 0 || hasCond(u, 'stunned') || hasCond(u, 'sleeping') || flag(s, 'noAct', u.id);
export function canReact(s: State, u: Unit): boolean {
  if (u.at !== 'in' || helpless(s, u) || flag(s, 'noReact', u.id)) return false;
  if (u.kind === 'hero' || u.kind === 'hireling' || u.kind === 'companion') return true;
  return flag(s, 'canReact', u.id);
}
export const freeAp = (u: Unit): number => u.ap - u.apHeld;
export const freeNrg = (u: Unit): number => u.nrg - u.nrgHeld;
export const tags = (u: Unit, t: string): boolean => u.tags.includes(t);
export const isEnemy = (s: State, a: Unit, b: Unit): boolean => a.id !== b.id && !allied(s, a, b);
export const isAlly = (s: State, a: Unit, b: Unit): boolean => a.id !== b.id && allied(s, a, b);
export const units = (s: State, f: (u: Unit) => boolean): Unit[] => s.units.filter((u) => u.at === 'in' && f(u));
export const enemiesOf = (s: State, u: Unit): Unit[] => units(s, (x) => isEnemy(s, u, x));
/** Sides in the order of 3.6: Initiative winner, the other party, Monsters; in PvE the resolved phase order. */
export function sideOrder(s: State): Side[] {
  if (s.opts.mode === 'pve') return s.monstersFirst ? [2, 0] : [0, 2];
  return s.init === 1 ? [1, 0, 2] : [0, 1, 2];
}
/** Who answers for a side: 2 has nobody, and Random Determination or the script decides. */
export const human = (side: Side): boolean => side !== 2;

export const touchUsed = (u: Unit, key: string): void => { u.used[key] = (u.used[key] ?? 0) + 1; };

/* ----------------------------------------------------------- rules and time */

export function until(s: State, t: Until | undefined, holder: Uid, own: Uid, srcId = -1, zone = -1): Expiry {
  const h = holder >= 0 ? s.units[holder] : null, o = own >= 0 ? s.units[own] : h;
  switch (t) {
    case undefined: case 'roundEnd': return { t: 'roundEnd', r: s.round };
    case 'nextRoundEnd': return { t: 'roundEnd', r: s.round + 1 };
    case 'nextRoundStart': return { t: 'roundStart', r: s.round + 1 };
    case 'actEnd': return h ? { t: 'actEnd', u: h.id, n: h.acting ? h.acts : h.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'nextActEnd': return h ? { t: 'actEnd', u: h.id, n: h.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'nextActStart': return h ? { t: 'actStart', u: h.id, n: h.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'ownActEnd': return o ? { t: 'actEnd', u: o.id, n: o.acting ? o.acts : o.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'ownNextActEnd': return o ? { t: 'actEnd', u: o.id, n: o.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'ownNextActStart': return o ? { t: 'actStart', u: o.id, n: o.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'adventure': return { t: 'adventure' };
    case 'source': return { t: 'src', id: srcId };
    case 'zone': return { t: 'zone', id: zone };
  }
}
/** Does expiry `e` end at moment `m`? */
export function ends(e: Expiry | undefined, m: Expiry): boolean {
  if (!e || e.t !== m.t) return false;
  switch (e.t) {
    case 'roundEnd': return e.r <= (m as { r: number }).r;
    case 'roundStart': return e.r <= (m as { r: number }).r;
    case 'actEnd': case 'actStart': return e.u === (m as { u: Uid }).u && e.n <= (m as { n: number }).n;
    case 'src': case 'zone': return e.id === (m as { id: number }).id;
    case 'adventure': return true;
  }
}
/** Later of two expiries, for "keep the longer duration". */
export function later(a: Expiry | undefined, b: Expiry | undefined): Expiry | undefined {
  const w = (e: Expiry | undefined): number => {
    if (!e) return 1e9;
    switch (e.t) { case 'src': return 0; case 'actStart': return 10 + e.n * 4; case 'actEnd': return 11 + e.n * 4; case 'roundEnd': return 12 + e.r * 4; case 'roundStart': return 13 + e.r * 4; case 'zone': return 5e8; case 'adventure': return 1e9; }
  };
  return w(a) >= w(b) ? a : b;
}
/** Size with everything that changes it now (633). `u.sz` follows in the frame `resize`. */
export const sizeNow = (s: State, u: Unit): SizeCode => Math.max(0, Math.min(3, (u.sz0 ?? u.sz) + sum(s, 'size', u.id))) as SizeCode;
/** Set by space.ts: the legal footprints among those nearest to the same centre, for this combatant at another Size (633). */
export const SIZE: { room: (s: State, u: Unit, to: SizeCode) => Sq[] } = { room: (_s, u) => [u.sq] };
const resizes = (r: string): boolean => !!C.rules.get(r)?.mods.size;
/** Gives a rule to a combatant. One that would change their Size without room for it does not resolve (633): it is not on them afterwards. */
export function attach(g: G, u: Unit, r: string, own: Uid, exp: Expiry | undefined, v?: Record<string, number>, slot?: string): RuleInst {
  const inst: RuleInst = { r, id: g.id(), own, ...(exp ? { until: exp } : {}), ...(v ? { v } : {}), ...(slot ? { slot } : {}) };
  u.rules.push(inst);
  touch(g.s);
  if (resizes(r)) {
    const to = sizeNow(g.s, u);
    if (to !== u.sz && u.at === 'in' && !SIZE.room(g.s, u, to).length) { u.rules.pop(); touch(g.s); g.emit('note', { k: 'noRoom', u: u.id, ent: C.rules.get(r)?.ent, name: C.rules.get(r)?.name }); return inst; }
    if (to !== u.sz) g.then('resize', { u: u.id, id: inst.id });
  }
  g.emit('rule', { u: u.id, by: own, ent: C.rules.get(r)?.ent, name: C.rules.get(r)?.name, id: inst.id, until: exp, v });
  g.fire('attached', { u: u.id, by: own, e: { r, id: inst.id } });
  clampPools(g, u);
  return inst;
}
export function detach(g: G, u: Unit, f: (r: RuleInst) => boolean, why = 'ends'): number {
  let n = 0, size = false;
  for (let i = u.rules.length - 1; i >= 0; i--) if (f(u.rules[i])) { const [r] = u.rules.splice(i, 1); n++; size ||= resizes(r.r); touch(g.s); g.emit('rule.end', { u: u.id, ent: C.rules.get(r.r)?.ent, name: C.rules.get(r.r)?.name, id: r.id, why }); }
  if (size && sizeNow(g.s, u) !== u.sz) g.then('resize', { u: u.id });
  if (n) clampPools(g, u);
  return n;
}
/** 2100: a lower maximum pulls the current value down. */
export function clampPools(_g: G, u: Unit): void {
  const s = _g.s;
  if (u.hp > maxHp(s, u)) u.hp = maxHp(s, u);
  if (u.nrg > 0 && u.nrg > maxNrg(s, u)) u.nrg = maxNrg(s, u);
  if (u.luck > 0 && u.luck > maxLuck(s, u)) u.luck = maxLuck(s, u);
}
export function endZone(g: G, z: Zone, why = 'ends'): void {
  const s = g.s, i = s.zones.indexOf(z);
  if (i < 0) return;
  s.zones.splice(i, 1);
  if (s.patches.some((p) => p.zone === z.id)) { s.patches = s.patches.filter((p) => p.zone !== z.id); }
  s.terrKey = terrKeyOf(s);
  touch(s);
  g.emit('zone.end', { id: z.id, name: z.name, why });
  expire(g, { t: 'zone', id: z.id });
}
/** Ends everything that lasts until moment `m`. */
export function expire(g: G, m: Expiry): void {
  const s = g.s;
  for (const u of s.units) {
    if (u.at === 'dead' || u.at === 'gone') continue;
    if (u.at === 'banished' && ends(u.x?.back as unknown as Expiry, m)) g.then('back', { u: u.id });
    if (u.rules.length) detach(g, u, (r) => ends(r.until, m));
    for (let i = u.cond.length - 1; i >= 0; i--) if (u.cond[i] && ends(u.cond[i].until, m)) endCond(g, u, u.cond[i].c, { why: 'ends' });
    if (u.lock.length) u.lock = u.lock.filter((l) => !ends(l.until, m));
    for (const w of u.weapons) if (w.coat && ends(w.coat.until, m)) { w.coat = null; touch(s); }
  }
  for (const z of [...s.zones]) if (ends(z.until, m)) endZone(g, z);
  if (s.global.some((r) => ends(r.until, m))) { s.global = s.global.filter((r) => { const x = ends(r.until, m); if (x) g.emit('rule.end', { u: -1, ent: C.rules.get(r.r)?.ent, name: C.rules.get(r.r)?.name, id: r.id }); return !x; }); touch(s); }
}

/* -------------------------------------------------------------- conditions */

const NO_LOCK: ReadonlySet<CondName> = new Set<CondName>(['hidden', 'invisible', 'prone', 'knockedOut']);
const TIMED: ReadonlySet<CondName> = new Set<CondName>(['blinded', 'frightened', 'immobilized', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened', 'poisoned']);
const BOSS_SUB: ReadonlySet<CondName> = new Set<CondName>(['stunned', 'sleeping', 'immobilized']);
export const cond = (u: Unit, c: CondName): CondInst | undefined => u.cond.find((x) => x.c === c);

/** Why a condition would not take hold, or null. */
export function condBlocked(s: State, u: Unit, c: CondName, by: Uid, src?: Src | null): string | null {
  if (c === 'knockedOut') return null;
  if (src?.ward.includes(u.id) && c !== 'hidden' && c !== 'invisible') return 'Resist Power';
  if (named(s, 'condImmune', u.id, c, { src, by, e: { c } })) return 'Immune';
  if (c === 'prone' && (flag(s, 'noProne', u.id, { src, by }) || (swimming(s, u)))) return 'cannot be Prone';
  if (by >= 0 && by !== u.id && !NO_LOCK.has(c) && isEnemy(s, s.units[by], u) && u.lock.some((l) => l.c === c)) return 'Immune after the last one ended';
  if ((c === 'hidden' || c === 'invisible') && u.x?.[`no_${c}`] === s.round) return 'lost it this round';
  return null;
}
/** Set by space.ts. */
export const WATER: { swimming: (s: State, u: Unit) => boolean; any: (s: State, u: Unit) => boolean; /** Stands on Slippery Terrain. */ slick: (s: State, u: Unit) => boolean } = { swimming: () => false, any: () => false, slick: () => false };
export const swimming = (s: State, u: Unit): boolean => WATER.swimming(s, u);
export const inWater = (s: State, u: Unit): boolean => WATER.any(s, u);

export function addCond(g: G, u: Unit, c: CondName, o: { by?: Uid; d?: number; until?: Expiry; ent?: string; src?: Src | null; of?: Uid; /** Direction of travel, for Slippery Terrain (2.9.5). */ dir?: number; /** Does not slide. */ calm?: boolean } = {}): boolean {
  const s = g.s, by = o.by ?? -1;
  if (u.at === 'dead' || u.at === 'gone' || (u.hp <= 0 && u.kind !== 'hero')) return false;
  if (u.mon?.boss && by >= 0 && BOSS_SUB.has(c)) { shake(g, u, C.name(`cond.${c}`)); return false; }
  const no = condBlocked(s, u, c, by, o.src);
  if (no) { g.emit('note', { u: u.id, c, why: no, k: 'immune', src: o.src?.id }); return false; }
  const exp = o.until ?? (TIMED.has(c) ? ({ t: 'actEnd', u: u.id, n: u.acts + 1 } as Expiry) : undefined);
  const old = cond(u, c);
  if (old) {
    old.until = later(old.until, exp);
    if (!old.until) delete old.until;
    if (o.d !== undefined && o.d > (old.d ?? 0)) old.d = o.d;
    return false;
  }
  if (c === 'burning' && inWater(s, u)) return false;
  const inst: CondInst = { c, by };
  if (o.d !== undefined) inst.d = o.d;
  if (exp) inst.until = exp;
  if (o.ent) inst.ent = o.ent;
  if (o.of !== undefined) inst.of = o.of;
  u.cond.push(inst);
  g.emit('cond', { u: u.id, by, c, d: o.d, until: exp, ent: o.ent, src: o.src?.id });
  g.fire('condGained', { u: u.id, by, src: o.src?.id, e: { c } });
  if (c === 'prone' || c === 'hidden' || c === 'knockedOut') moved(s);
  if (c === 'prone' && !o.calm && u.at === 'in' && WATER.slick(s, u)) g.then('slip', { u: u.id, by, dir: o.dir ?? -1 });
  if (c === 'sleeping' && !hasCond(u, 'prone')) addCond(g, u, 'prone', { by, ent: o.ent, src: o.src });
  if (c === 'invisible' || c === 'hidden') touch(s);
  return true;
}

export function endCond(g: G, u: Unit, c: CondName, o: { why?: string; explicit?: boolean; by?: Uid } = {}): boolean {
  const i = u.cond.findIndex((x) => x.c === c);
  if (i < 0) return false;
  const [old] = u.cond.splice(i, 1);
  const s = g.s;
  if (old.by >= 0 && old.by !== u.id && !NO_LOCK.has(c) && isEnemy(s, s.units[old.by], u)) { u.lock = u.lock.filter((l) => l.c !== c); u.lock.push({ c, until: { t: 'actEnd', u: u.id, n: u.acts + 1 } }); }
  if (c === 'prone' || c === 'hidden' || c === 'knockedOut') moved(s);
  if (o.explicit && (c === 'hidden' || c === 'invisible')) (u.x ??= {})[`no_${c}`] = s.round;
  g.emit('cond.end', { u: u.id, c, why: o.why, by: o.by });
  g.fire('condEnded', { u: u.id, e: { c } });
  if (c === 'hidden') g.fire('hiddenLost', { u: u.id });
  if (c === 'invisible' || c === 'hidden') touch(s);
  return true;
}
export const negatives = (u: Unit): CondName[] => u.cond.filter((x) => NEGATIVE.has(x.c)).map((x) => x.c);
/** 9.1 and 10164: the substitute for AP changes and for restrictions that a Boss ignores. */
export function shake(g: G, u: Unit, why: string): void {
  if (!u.mon) return;
  u.mon.shaken = true;
  // 10165: a Boss pays from now to the end of their next activation. 9.1 speaks of the next activation only.
  if (u.mon.boss) { if (u.acting) u.mon.shakenNow = true; u.mon.shakenRoll = true; }
  g.emit('note', { u: u.id, k: 'shaken', why });
}

/* --------------------------------------------------------------- resources */

/** Lowest Uid pays first is never a question: callers check `freeAp` before they spend. */
export function spendAp(g: G, u: Unit, n: number, why: string): void {
  if (n <= 0) return;
  const was = u.ap;
  u.ap = Math.max(0, u.ap - n);
  if (u.acting) u.spentAp += was - u.ap;
  g.emit('ap', { u: u.id, was, now: u.ap, why });
  g.fire('apSpent', { u: u.id, e: { n: was - u.ap } });
}
/** Forced loss reaches committed AP too (4.5). Returns what was lost. */
export function loseAp(g: G, u: Unit, n: number, why: string): number {
  if (u.kind === 'monster') { shake(g, u, why); return 0; }
  const k = Math.min(n, u.ap);
  if (k > 0) { u.ap -= k; if (u.apHeld > u.ap) u.apHeld = u.ap; g.emit('ap', { u: u.id, was: u.ap + k, now: u.ap, why, lost: true }); }
  return k;
}
const barsGain = (g: G, u: Unit, what: string, why: string): boolean => { if (!named(g.s, 'noGain', u.id, what)) return false; g.emit('note', { u: u.id, k: 'noGain', what, why }); return true; };
export function gainAp(g: G, u: Unit, n: number, why: string, bonus: boolean): number {
  if (u.kind === 'monster') { shake(g, u, why); return 0; }
  if (bonus) { if (u.apBonus) { g.emit('note', { u: u.id, k: 'apBonus', why }); return 0; } u.apBonus = true; }
  if (n <= 0 || barsGain(g, u, 'ap', why)) return 0;
  u.ap += n;
  g.emit('ap', { u: u.id, was: u.ap - n, now: u.ap, why });
  return n;
}
export function spendNrg(g: G, u: Unit, n: number, why: string): void {
  if (n <= 0) return;
  const was = u.nrg;
  u.nrg = Math.max(0, u.nrg - n);
  if (u.nrgHeld > u.nrg) u.nrgHeld = u.nrg;
  g.emit('nrg', { u: u.id, was, now: u.nrg, why });
}
export function gainNrg(g: G, u: Unit, n: number, why: string): number {
  const was = u.nrg;
  if (n > 0 && barsGain(g, u, 'nrg', why)) return 0;
  u.nrg = Math.max(was, Math.min(maxNrg(g.s, u), was + n));
  if (u.nrg !== was) g.emit('nrg', { u: u.id, was, now: u.nrg, why });
  return u.nrg - was;
}
export function giveThp(g: G, u: Unit, n: number, ent?: string): void {
  if (n <= u.thp || u.hp <= 0 || u.at !== 'in' || barsGain(g, u, 'thp', ent ?? '')) return;
  g.emit('thp', { u: u.id, was: u.thp, now: n, ent });
  u.thp = n;
}
export const canHeal = (s: State, u: Unit): string | null => {
  if (u.at === 'dead' || u.at === 'gone') return 'is not in play';
  if (hasCond(u, 'cursed')) return 'is Cursed';
  if (flag(s, 'noHeal', u.id)) return 'cannot regain HP';
  if (u.hp <= 0 && s.rules.koIsOut) return 'is out of the game';
  return null;
};
/** Restores HP (5.4.1, 5.8). Returns the amount. */
export function heal(g: G, u: Unit, n: number, o: { by?: Uid; src?: Src | null; ent?: string } = {}): number {
  const s = g.s, no = canHeal(s, u);
  if (no) { g.emit('note', { u: u.id, k: 'noheal', why: no }); return 0; }
  const was = u.hp, max = risen(s, u);
  u.hp = Math.max(was, Math.min(max, was + Math.max(0, n)));
  const got = u.hp - was;
  if (got <= 0) return 0;
  g.emit('heal', { u: u.id, by: o.by, n: got, was, now: u.hp, max, ent: o.ent ?? o.src?.ent, src: o.src?.id });
  if (was <= 0) revive(g, u);
  if (u.x?.artery) delete u.x.artery;
  if (u.x?.bowel && o.src && (o.src.k === 'power' || o.src.k === 'scroll' || (o.src.k === 'item' && (o.src.tier ?? 0) >= 3))) delete u.x.bowel;
  endCond(g, u, 'bleeding', { why: 'healed' });
  g.fire('healed', { u: u.id, by: o.by ?? -1, src: o.src?.id, e: { n: got } });
  return got;
}
/** Max HP as it is once this combatant stands: lingering injuries do not count while it is Knocked Out (1809). */
export function risen(s: State, u: Unit): number {
  if (u.hp > 0) return maxHp(s, u);
  const was = u.hp;
  u.hp = 1; touch(s);
  const n = maxHp(s, u);
  u.hp = was; touch(s);
  return n;
}
/** Above 0 HP again: lingering injuries count once more, with the lower maximums (2100) and the items that they make illegal to hold (1809). */
export function revive(g: G, u: Unit, why = 'healed'): void { touch(g.s); endCond(g, u, 'knockedOut', { why }); clampPools(g, u); STOW.check(g, g.s, u); }
/** Set by actors.ts: stows what a lingering injury makes illegal to hold. */
export const STOW: { check: (g: G | null, s: State, u: Unit) => void } = { check: () => {} };

/** A numeric answer with its parts, for the log and the previews. */
export function sumParts(s: State, q: Parameters<typeof sum>[1], u: Uid, c?: QCtx): { n: number; parts: { n: number; why: string; ent: string }[] } {
  const parts: { n: number; why: string; ent: string }[] = [];
  return { n: sum(s, q, u, c, parts), parts };
}
/** 7.3: what a rule costs in the hands of a Monster never applies: Monsters have no AP. */
export const apUser = (u: Unit): boolean => u.kind !== 'monster';
export { amount, entries, inPlay, mods };
