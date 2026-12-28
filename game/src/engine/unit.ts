// One combatant: gear, statistics, permissions, conditions, resources, and attached rules. Nothing here asks a question.
import { C, type CRule } from './content.ts';
import type { G, HookCtx } from './core.ts';
import { dirOf, grid, level, terrKeyOf, wallBeside } from './geom.ts';
import { D, type ArmourProfile, type Flat, type Term, type WeaponProfile } from './data.ts';
import { dice, VOC } from './expr.ts';
import { whatOf } from './facts.ts';
import { ability, allied, amount, asks, best, ENDS, entries, flag, gearOff, hasCond, inPlay, maxHp, maxLuck, maxNrg, memo, mods, moved, named, neutral, SPACE, spend, spurns, sum, touch, type Applied, type QCtx } from './query.ts';
import { type ItemInst, type MonsterState, NEGATIVE, type Ability, type CondInst, type CondName, type DmgType, type Expiry, type Obj, type RuleInst, type Side, type SizeCode, type Sq, type Src, type State, type Uid, type Unit, type Until, type Zone, type Coat, type WeaponInst } from './types.ts';

/* -------------------------------------------------------------------- gear */

export interface Gear { chest: ArmourProfile | null; shield: ArmourProfile | null; /** The items that these two are, or -1. */ chestAt: number; shieldAt: number; weapons: WeaponProfile[]; dexPen: number; maxSpeed: number | null; metalChest: boolean; metalAny: boolean; /** The same, for the casting restrictions of 8.2 alone, which Elven work lifts (3772). */ castChest: boolean; castAny: boolean; hands: number; /** Words of `gearOff`: what does nothing now. */ off: ReadonlySet<string> }
export function gear(s: State, u: Unit): Gear {
  return memo(s, `gear${u.id}`, () => {
    const g: Gear = { chest: null, shield: null, chestAt: -1, shieldAt: -1, weapons: [], dexPen: 0, maxSpeed: null, metalChest: false, metalAny: false, castChest: false, castAny: false, hands: 0, off: gearOff(u) };
    if (u.x?.nogear) return g;
    // Learn to Play prints Speed and ability scores as they are used, and names no DEX Pen or Max Speed (16172 to 16216).
    const free = !s.rules.gearLimits, cap = (n: number | null): void => { if (n !== null && !free) g.maxSpeed = g.maxSpeed === null ? n : Math.min(g.maxSpeed, n); };
    u.items.forEach((it, i) => {
      // Armour that helps nobody still weighs (4436). What cannot be used at all does not (4273).
      if (it.slot === 'chest' && !g.off.has('chest')) { const a = D.armour(it); if (a) { if (!g.off.has('armour')) { g.chest = a; g.chestAt = i; } g.dexPen += Math.min(0, a.dexPen + (a.dexPen ? sum(s, 'dexPen', u.id, { e: { str: a.req.STR ?? 0 } }) : 0)); cap(a.maxSpeed); if (a.metal) g.metalChest = g.metalAny = true; if (a.castMetal) g.castChest = g.castAny = true; } }
      if (it.slot === 'main' || it.slot === 'off' || it.slot === 'both') {
        const sh = D.shield(it);
        if (sh && !g.off.has('shield') && !g.off.has('hands')) { if (!g.off.has('armour')) { g.shield = sh; g.shieldAt = i; } g.dexPen += sh.dexPen; cap(sh.maxSpeed); if (sh.metal) g.metalAny = true; if (sh.castMetal) g.castAny = true; }
        g.hands += it.slot === 'both' ? 2 : 1;
      }
    });
    g.weapons = u.weapons.map((w) => { const p = D.weapon(u.items[w.i] ?? { e: w.w, q: 1 }); if (!p) throw new Error(`No weapon profile for ${w.w}`); if (p.metal) { g.metalAny = true; if (!p.traits.includes('elven')) g.castAny = true; } return p; });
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
  /** Types among which a die decides at the declaration. */
  rolled?: DmgType[];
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
  ab: Ability | 'best' | null;
  one: boolean;
  two: boolean;
  unarmed: boolean;
  offhand: boolean;
}
export const UNARMED = 'wpn.unarmed-combat';
export const hasTrait = (p: { traits: string[] }, t: string): boolean => p.traits.includes(t);

/** Of several abilities the one that adds most, the first among equals. */
const highest = (s: State, u: Unit, l: readonly Ability[]): Ability => l.reduce((a, b) => (abilityMod(s, u, b) > abilityMod(s, u, a) ? b : a));
export function profile(s: State, u: Unit, w: number, nat: string | undefined, how: 'melee' | 'ranged' | 'thrown', two = false): Prof {
  if (nat && nat !== UNARMED) {
    const n = D.nat(nat), form = u.form?.id !== undefined && u.nat.includes(nat) ? u.form : undefined;
    const key = `nat|${nat}`;
    const parsed = memo(s, key, () => {
      const terms: Term[] = [], flat: Flat[] = [], more: { f: (c: any) => number; type: DmgType; sign: number }[] = [];
      for (const part of n.dmg) {
        const e = dice(part.roll);
        for (const d of e.dice) terms.push({ n: d.n({} as any), sides: d.sides({} as any), type: part.type });
        for (const f of e.flat) if (/^\d+$/.test(f.raw)) flat.push({ n: Number(f.raw) * f.sign, type: part.type }); else more.push({ f: f.f, type: part.type, sign: f.sign });
      }
      return { terms, flat, more, traits: n.traits ? [...n.traits, ...(n.thrown ? THROWN : n.reload ? RELOAD : NONE)] : n.thrown ? THROWN : n.reload ? RELOAD : NONE };
    });
    const flat = parsed.more.length ? [...parsed.flat, ...parsed.more.map((m) => ({ n: m.f({ s, self: u.id, tgt: -1, by: -1, own: u.id, it: -1, src: null }) * m.sign, type: m.type }))] : parsed.flat;
    const melee = n.kind !== 'ranged' && how === 'melee';
    return { ent: nat, name: n.name, weapon: -1, nat, dice: form?.dice ? parsed.terms.map((t) => ({ ...t, n: t.n * form.dice! })) : parsed.terms, flat, traits: parsed.traits, choice: null, ...(n.rolled ? { rolled: n.rolled } : {}), reach: melee ? n.reach : 0, range: melee ? 0 : n.range ?? 0, melee, ranged: !melee, thrown: !!n.thrown && !melee, metal: false, magical: false, plus: 0, quals: [], ab: form?.ab ? highest(s, u, form.ab) : n.ab ?? null, one: false, two: false, unarmed: false, offhand: false };
  }
  const gr = gear(s, u);
  if (nat === UNARMED) {
    const p = D.weapon({ e: UNARMED, q: 1 })!;
    return { ent: UNARMED, name: p.name, weapon: -1, nat, dice: p.dice, flat: p.flat, traits: p.traits, choice: null, reach: 1, range: 0, melee: true, ranged: false, thrown: false, metal: false, magical: false, plus: 0, quals: [], ab: hasTrait(p, 'finesse') ? 'DEX' : 'STR', one: false, two: false, unarmed: true, offhand: false };
  }
  const p = gr.weapons[w];
  if (!p) throw new Error(`${u.name} has no weapon ${w}`);
  const wi = u.weapons[w];
  const both = (p.hands === 2 && !wi.pair) || (p.versatile && (two || wi.hands === 2));
  const fin = p.traits.includes('finesse');
  const base: Pick<Prof, 'ent' | 'name' | 'weapon' | 'dice' | 'flat' | 'traits' | 'choice' | 'metal' | 'magical' | 'plus' | 'quals' | 'one' | 'two' | 'unarmed' | 'offhand'> = {
    ent: p.id, name: u.items[wi.i] ? C.title(u.items[wi.i]) : p.name, weapon: w, dice: both && p.dice2 ? p.dice2 : p.dice, flat: both && p.flat2 ? p.flat2 : p.flat, traits: p.traits, choice: p.choice, metal: p.metal, magical: p.magical, plus: p.plus, quals: p.quals, one: !!p.one, two: both, unarmed: false, offhand: isOffhand(u, w),
  };
  const shooter = p.traits.includes('ranged');
  if (how === 'melee') return { ...base, reach: shooter ? 0 : p.traits.includes('reach') ? 2 : 1, range: 0, melee: !shooter, ranged: false, thrown: false, ab: fin ? 'DEX' : 'STR' };
  const thrown = how === 'thrown';
  return { ...base, reach: 0, range: thrown ? (p.traits.includes('thrown') ? p.range ?? 6 : 0) : shooter ? p.range ?? 0 : 0, melee: false, ranged: true, thrown, ab: thrown ? (fin ? 'DEX' : 'best') : 'DEX' };
}
const THROWN = ['thrown'], RELOAD = ['reload'], NONE: string[] = [];
/** What the `atk` words of an expression may ask about an attack with this profile. `light`: it is one of two Light weapons that attack together (7.7). */
export function facts(s: State, u: Unit, p: Prof, light = false): NonNullable<Src['v']> {
  return {
    traits: p.traits, metal: p.metal, magical: p.magical, two: p.two, offhand: p.offhand && !light, unarmed: p.unarmed, light, primary: p.weapon >= 0 && primaryOf(u) === p.weapon,
    twoHanded: p.weapon >= 0 && gear(s, u).weapons[p.weapon].hands === 2 && !u.weapons[p.weapon].pair, ab: p.ab === 'best' ? (abilityMod(s, u, 'STR') >= abilityMod(s, u, 'DEX') ? 'STR' : 'DEX') : p.ab ?? '',
    natural: !!p.nat && p.nat !== UNARMED && D.nat(p.nat).weapon === false,
  };
}
/** The second of two one-handed weapons (6.13). u.x.primary holds the index of the Primary Weapon when it is not the first. */
export const primaryOf = (u: Unit): number => { const p = u.x?.primary as number | undefined; return p !== undefined && p < u.weapons.length ? p : 0; };
export const isOffhand = (u: Unit, w: number): boolean => u.weapons.length > 1 && u.weapons[w]?.hands === 1 && w !== primaryOf(u);

/** Under what the uses of a held weapon are counted: its item, wherever it is held, and which half of a pair. */
export const heldAs = (u: Unit, w: number): string => { const x = u.weapons[w]; return !x ? `w${w}` : x.pair && u.weapons[w - 1]?.i === x.i ? `${x.i}b` : String(x.i); };
/** Marks an item that has been thrown in this activation and has come back already (4797). */
export const FLEW = 'turn:flew:';
/** A thrown weapon is out until its wielder's next activation starts (7.7), and a Reload weapon needs reloading. */
export function ready(u: Unit, w: number, how: 'melee' | 'ranged' | 'thrown' | 'parry' = 'melee'): string | null {
  const x = u.weapons[w];
  if (!x) return 'That weapon is not in hand.';
  const off = gearOff(u);
  if (off.size && (off.has('weapons') || off.has('hands'))) return 'It cannot be used now.';
  if (how === 'thrown' && u.used[FLEW + x.i]) return 'It can be thrown once in each activation.';
  if (x.qty !== undefined && x.qty - (x.out ?? 0) <= 0) return 'It has been thrown, and returns at the start of your next activation.';
  return x.spent && how === 'ranged' ? 'It must be reloaded.' : null;
}
/** Attacks of its own profile that a combatant has fired and not reloaded (1291). Held weapons keep that themselves. */
export const firedNat = (u: Unit): string[] => (u.x?.fired as string[] | undefined) ?? NONE;
type Way = { w: number; nat?: string; how: 'melee' | 'ranged' | 'thrown' };
/** Is this attack ready to be made: in hand, not thrown away, and loaded? */
export const armed = (u: Unit, k: Way): boolean => (k.nat ? k.how !== 'ranged' || !firedNat(u).includes(k.nat) : !ready(u, k.w, k.how));
/** Is it one of the attacks that a rule grants: that natural attack, or that kind of attack? */
export const granted = (o: { nat?: string; how?: string }, k: Way): boolean => (!o.nat || k.nat === o.nat) && (o.how !== 'melee' || k.how === 'melee') && (o.how !== 'ranged' || k.how !== 'melee') && (o.how !== 'weapon' || !k.nat || (k.nat !== UNARMED && D.nat(k.nat).weapon === true));

/** Set by attack.ts: the ways to attack that a rule grants, among those that a combatant has. */
export const WIELDS: { ways: (s: State, u: Unit, o: { nat?: string; how?: string; with?: string }, t: Uid, own?: Uid) => ReturnType<typeof attacksOf> } = { ways: () => [] };
/** Every way this combatant could attack, ignoring targets. */
export function attacksOf(s: State, u: Unit): { w: number; nat?: string; how: 'melee' | 'ranged' | 'thrown'; p: Prof }[] {
  return memo(s, `atk${u.id}`, () => {
    const out: { w: number; nat?: string; how: 'melee' | 'ranged' | 'thrown'; p: Prof }[] = [];
    const add = (w: number, nat: string | undefined, how: 'melee' | 'ranged' | 'thrown'): void => { const p = profile(s, u, w, nat, how); if (p.melee ? p.reach > 0 : p.range > 0) out.push({ w, nat, how, p }); };
    const gr = gear(s, u);
    if (!gr.off.has('weapons') && !gr.off.has('hands')) u.weapons.forEach((_, i) => { const p = gr.weapons[i]; if (!p.traits.includes('ranged')) add(i, undefined, 'melee'); else add(i, undefined, 'ranged'); if (p.traits.includes('thrown')) add(i, undefined, 'thrown'); });
    for (const n of u.nat) { const a = D.nat(n); if (a.special) continue; if (a.kind !== 'ranged') add(-1, n, 'melee'); if (a.kind !== 'melee') add(-1, n, a.thrown ? 'thrown' : 'ranged'); }
    if (u.kind === 'hero' && !u.weapons.length && !gr.shield && !u.nat.length && gr.hands === 0) add(-1, UNARMED, 'melee');
    return out;
  });
}
/** Farthest melee distance of this combatant's melee attacks, in inches (0: none). */
export function meleeReach(s: State, u: Unit): number {
  return memo(s, `mr${u.id}${u.acting ? '+' : ''}`, () => { let r = 0; for (const a of attacksOf(s, u)) if (a.how === 'melee') r = Math.max(r, reachOf(s, u, a.p)); return r; });
}
/** Melee distance with this profile, in inches. A Trip is measured by the weapon too, and is no attack: `k` is then 'rule', so that a rule may tell them apart (1719, 1727, 4225). */
export function reachOf(s: State, u: Unit, p: Prof, k: 'attack' | 'rule' = 'attack'): number {
  if (!p.melee) return 0;
  const c = { src: { k, weapon: p.weapon, nat: p.nat, melee: true } as Src }, m = best(s, 'reach', u.id, 'max', c);
  return Math.max(p.reach, m ?? 0) + sum(s, 'reachPlus', u.id, c);
}

/* -------------------------------------------------------------- statistics */

/** Damage modifier or Check modifier from an ability score, after DEX Pen (7.10). */
export const abilityMod = (s: State, u: Unit, a: 'STR' | 'DEX' | 'INT' | 'SPI'): number => ability(s, u, a) + (a === 'DEX' && u.ab ? gear(s, u).dexPen : 0);

VOC.member.dexMod = (c, u) => abilityMod(c.s, c.s.units[u], 'DEX');

/** Speed for one Move, in half inches. */
export function speed(s: State, u: Unit, mode: 'walk' | 'fly' | 'swim' | 'climb' | 'burrow' = 'walk'): number {
  if (hasCond(u, 'immobilized')) return 0;
  // A listed Fly, Climb, Swim, or Burrow is a Speed as well: whatever changes Speed changes it (R-220). A value of 0 is one at the ground Speed.
  const b = mode === 'walk' ? 0 : best(s, mode, u.id, 'max');
  if (b === null) return 0;
  let v = (b || u.spd / 2) + sum(s, 'speed', u.id);
  // The Max Speed of armour caps the ground Speed: a harness of Max Speed 7" gives Fly (12") (3715, 4814).
  let cap = b ? null : gear(s, u).maxSpeed;
  const m = best(s, 'speedMax', u.id, 'min');
  if (m !== null) cap = cap === null ? m : Math.min(cap, m);
  if (cap !== null) v = Math.min(v, cap);
  const lo = best(s, 'speedMin', u.id, 'max');
  if (lo !== null) v = Math.max(v, lo);
  v = Math.max(0, v);
  if (v > 0 && (hasCond(u, 'slowed') || flag(s, 'speedHalve', u.id))) v = Math.max(1, Math.floor(v / 2));
  return v * 2;
}
/** Hide distance in inches (4.3.2), toward one enemy when a rule asks where they stand. */
export const hideDistance = (s: State, u: Unit, by?: Unit): number => { const m = best(s, 'hideDist', u.id, 'min', by ? { by: by.id, tgt: by.id } : undefined); return m === null ? 2 : m; };
/** Does the Blindsight of `a` reach `b` (7726)? One without a number has no limit. */
export function blindsees(s: State, a: Unit, b: Unit): boolean {
  for (const m of mods(s, 'blindsight', a.id, { by: b.id, tgt: b.id })) if (m.m.raw === undefined || SPACE.near(s, a, b, amount(m), false)) return true;
  return false;
}
/** Is this combatant free of a part of Blinded: 'sight', the limit of LOS, or 'dis', its Disadvantage? Toward `t`, if somebody is looked at. */
export const pastBlind = (s: State, u: Unit, part: 'sight' | 'dis', t: Uid = -1): boolean => named(s, 'ignoreBlind', u.id, part, { by: t, tgt: t }) || (t >= 0 && blindsees(s, u, s.units[t]));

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
/** Special Abilities that are used are closed to this Monster: AI Steps, activated ones, and those at the start of its activation. Passive ones and Auras go on, and so does what is triggered outside its own activation (R-101, R-217, R-318). */
export const mute = (s: State, u: Unit, harmful: boolean): boolean => u.kind === 'monster' && (helpless(s, u) || named(s, 'noUse', u.id, 'ability', { e: { harmful } }));
export function canReact(s: State, u: Unit): boolean {
  if (u.at !== 'in' || helpless(s, u) || flag(s, 'noReact', u.id)) return false;
  if (u.kind === 'hero' || u.kind === 'hireling' || u.kind === 'companion') return true;
  return flag(s, 'canReact', u.id);
}
/** AP that nothing holds back. For one kind of action, without those that are meant for others (4539). */
export const freeAp = (u: Unit, kind?: string): number => u.ap - u.apHeld - (u.purse && kind !== undefined ? u.purse.reduce((n, p) => (p.for && !p.for.split(' ').includes(kind) ? n + p.n : n), 0) : 0);
/** Takes AP out of the purses first (R-195): those for a few kinds of action before those for all. */
function unpurse(u: Unit, n: number, kind: string): void {
  for (const own of [true, false]) u.purse = u.purse!.map((p) => { if (!!p.for !== own || (p.for && !p.for.split(' ').includes(kind))) return p; const k = Math.min(n, p.n); n -= k; return { ...p, n: p.n - k }; });
  u.purse = u.purse!.filter((p) => p.n > 0);
  if (!u.purse.length) delete u.purse;
}
export const freeNrg = (u: Unit): number => u.nrg - u.nrgHeld;
export const tags = (u: Unit, t: string): boolean => u.tags.includes(t);
export const isEnemy = (s: State, a: Unit, b: Unit): boolean => a.id !== b.id && !allied(s, a, b);
/** The rule by which somebody of another party decides in place of `u` in this activation of theirs (`soon`: or in the next), about their path, their targets, or the whole of it (mod `steer`). Null: their own side does. */
export function steered(s: State, u: Unit, what: 'path' | 'targets' | 'attacks', soon = false): Applied | null {
  if (!(soon || u.acting) || !asks(s, 'steer')) return null;
  for (const a of mods(s, 'steer', u.id)) { const by = s.units[a.en.own]; if (by && human(by.side) && by.side !== u.side && String(a.m.raw).split(' ').includes(what)) return a; }
  return null;
}
/** An enemy, a Monster that is at peace with them, or something that is no combatant and has HP (15883): what an attack may choose. */
export const isFoe = (s: State, a: Unit, b: Unit): boolean => a.id !== b.id && (!!b.still || !allied(s, a, b) || neutral(s, a, b));
/** As it resolves, the source damages an enemy of its user, imposes a condition on them, moves them, or makes them make a Check: a Special Ability is harmful only then (1967). */
export const harms = (s: State, src: Src | null | undefined, x: Unit): void => { const by = src && src.by >= 0 ? s.units[src.by] : undefined; if (by && isFoe(s, by, x)) (src!.v ??= {}).harmed = 1; };
export const isAlly = (s: State, a: Unit, b: Unit): boolean => a.id !== b.id && !a.still && !b.still && allied(s, a, b) && !neutral(s, a, b);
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
  if (t?.startsWith('roundEnd+')) return { t: 'roundEnd', r: s.round + Number(t.slice(9)) };
  switch (t) {
    // 6973: the end of whichever activation is in progress.
    case 'curActEnd': { const a = s.units.find((x) => x.acting); return a ? { t: 'actEnd', u: a.id, n: a.acts } : { t: 'roundEnd', r: s.round }; }
    case 'nextRoundEnd': return { t: 'roundEnd', r: s.round + 1 };
    case 'nextRoundStart': return { t: 'roundStart', r: s.round + 1 };
    case 'actEnd': return h ? { t: 'actEnd', u: h.id, n: h.acting ? h.acts : h.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'nextActEnd': return h ? { t: 'actEnd', u: h.id, n: h.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'nextActStart': return h ? { t: 'actStart', u: h.id, n: h.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'ownActEnd': return o ? { t: 'actEnd', u: o.id, n: o.acting ? o.acts : o.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'ownNextActEnd': return o ? { t: 'actEnd', u: o.id, n: o.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'ownNextActStart': return o ? { t: 'actStart', u: o.id, n: o.acts + 1 } : { t: 'roundEnd', r: s.round };
    case 'adventure': case 'lasting': return { t };
    case 'source': return { t: 'src', id: srcId };
    case 'zone': return { t: 'zone', id: zone };
    default: return { t: 'roundEnd', r: s.round };
  }
}
/** Does expiry `e` end at moment `m`? `after`: what belongs to this activation of theirs, or to an earlier one, waits, because it is still going on around the one that ends (7519). */
export function ends(e: Expiry | undefined, m: Expiry, after = 0): boolean {
  if (!e || e.t !== m.t) return false;
  if (after && e.t === 'actEnd' && e.n <= after) return false;
  switch (e.t) {
    case 'roundEnd': return e.r <= (m as { r: number }).r;
    case 'roundStart': return e.r <= (m as { r: number }).r;
    case 'actEnd': case 'actStart': return e.u === (m as { u: Uid }).u && e.n <= (m as { n: number }).n;
    case 'src': case 'zone': return e.id === (m as { id: number }).id;
    case 'adventure': return true;
    case 'lasting': return false;
  }
}
/** Where an expiry stands on its own clock: the rounds, the activations of one combatant, a Source, or a zone. */
const clock = (e: Expiry): [string, number] => {
  switch (e.t) { case 'roundStart': return ['r', e.r * 2]; case 'roundEnd': return ['r', e.r * 2 + 1]; case 'actStart': return [`u${e.u}`, e.n * 2]; case 'actEnd': return [`u${e.u}`, e.n * 2 + 1]; case 'src': case 'zone': return [`${e.t}${e.id}`, 0]; case 'adventure': case 'lasting': return ['', e.t === 'lasting' ? 1 : 0]; }
};
/**
 * "Keep the longer duration" (1850), from the ends of both copies. On one clock the later moment counts. Between two clocks only play can tell, because nobody
 * activates exactly once in every round, so both are kept, and the last one to come ends it (`expire`). An empty list has no end.
 */
export function later(a: readonly Expiry[], b: readonly Expiry[]): Expiry[] {
  if (!a.length || !b.length) return [];
  const out = [...a];
  for (const e of b) { const [k, n] = clock(e), i = out.findIndex((x) => clock(x)[0] === k); if (i < 0) out.push(e); else if (n > clock(out[i])[1]) out[i] = e; }
  const ever = out.find((e) => e.t === 'lasting') ?? out.find((e) => e.t === 'adventure');
  return ever ? [ever] : out;
}
/** Everything that has to come before a condition ends by itself. Empty: it has no end. */
const endsOf = (c: CondInst): Expiry[] => (c.until ? [c.until, ...(c.also ?? [])] : []);
function lastTo(c: CondInst, l: readonly Expiry[]): void {
  if (l.length) c.until = l[0]; else delete c.until;
  if (l.length > 1) c.also = l.slice(1); else delete c.also;
}
/** Size with everything that changes it now (633). `u.sz` follows in the frame `resize`. */
export const sizeNow = (s: State, u: Unit): SizeCode => Math.max(0, Math.min(3, (u.form?.sz ?? u.sz0 ?? u.sz) + sum(s, 'size', u.id))) as SizeCode;
/** Set by space.ts: the legal footprints among those nearest to the same centre, for this combatant at another Size (633). */
export const SIZE: { room: (s: State, u: Unit, to: SizeCode) => Sq[] } = { room: (_s, u) => [u.sq] };
const resizes = (r: string): boolean => !!C.rules.get(r)?.mods.size;
/** Could this rule hold somebody up in the air (1325, 4289)? */
export const lifts = (r: string): boolean => { const m = C.rules.get(r)?.mods; return !!m && !!(m.fly || m.custom); };
/** Gives a rule to a combatant. One that would change their Size without room for it does not resolve (633): it is not on them afterwards. */
export function attach(g: G, u: Unit, r: string, own: Uid, exp: Expiry | undefined, v?: Record<string, number>, slot?: string, fx?: number, item?: number): RuleInst {
  const inst: RuleInst = { r, id: g.id(), own, ...(exp ? { until: exp } : {}), ...(v ? { v } : {}), ...(slot ? { slot } : {}), ...(fx ? { fx } : {}), ...(item === undefined ? {} : { item }) };
  u.rules.push(inst);
  touch(g.s);
  if (resizes(r)) {
    const to = sizeNow(g.s, u);
    if (to !== u.sz && u.at === 'in' && !SIZE.room(g.s, u, to).length) { u.rules.pop(); touch(g.s); g.emit('note', { k: 'noRoom', u: u.id, ent: C.rules.get(r)?.ent, name: C.rules.get(r)?.name }); return inst; }
    if (to !== u.sz) g.then('resize', { u: u.id, id: inst.id });
  }
  g.emit('rule', { u: u.id, by: own, ent: C.rules.get(r)?.ent, name: C.rules.get(r)?.name, id: inst.id, until: exp, v });
  if (grants(C.rules.get(r))) cured(g, u);
  g.fire('attached', { u: u.id, by: own, e: { r, id: inst.id } });
  clampPools(g, u);
  return inst;
}
const grants = (r: CRule | undefined): boolean => !!r?.mods.condImmune;
/** Whoever becomes Immune to a condition that they have loses it (R-94). A rule that forbids to become Hidden or Invisible is no Immunity, and ends neither (7378). */
export function cured(g: G, u: Unit): void {
  for (const x of [...u.cond]) if (x.c !== 'hidden' && x.c !== 'invisible' && x.c !== 'knockedOut' && named(g.s, 'condImmune', u.id, x.c, { src: null, by: x.by, e: { c: x.c, ent: x.ent, what: whatOf(x.ent, null), how: '' } })) endCond(g, u, x.c, { why: 'Immune' });
}
export function detach(g: G, u: Unit, f: (r: RuleInst) => boolean, why = 'ends'): number {
  let n = 0, size = false, air = false;
  for (let i = u.rules.length - 1; i >= 0; i--) if (f(u.rules[i])) { const [r] = u.rules.splice(i, 1); n++; size ||= resizes(r.r); air ||= lifts(r.r); for (const k in u.used) if (k.endsWith(`@${r.id}`)) delete u.used[k]; touch(g.s); g.emit('rule.end', { u: u.id, ent: C.rules.get(r.r)?.ent, name: C.rules.get(r.r)?.name, id: r.id, why }); }
  // The form is over: their own body is back, and what came with the form goes.
  const old = u.form && !u.rules.some((r) => r.id === u.form!.id) ? u.form : undefined;
  if (old) { Object.assign(u, old.was); delete u.form; u.used['act:unform'] = 1; touch(g.s); detach(g, u, (r) => old.also.includes(r.id), why); }
  if ((size || old) && sizeNow(g.s, u) !== u.sz) g.then('resize', { u: u.id });
  if (air && u.at === 'in') g.then('ground', { cells: [u.sq], air: 1 });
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
  // Ground that was raised, lowered, or made solid for a time comes back: whoever stands there falls, or is moved out of it.
  if (s.patches.some((p) => p.zone === z.id && (p.type !== undefined || p.elev !== undefined))) g.then('ground', { cells: s.patches.flatMap((p) => (p.zone === z.id ? p.cells : [])) });
  if (s.patches.some((p) => p.zone === z.id)) { s.patches = s.patches.filter((p) => p.zone !== z.id); }
  s.terrKey = terrKeyOf(s);
  touch(s);
  g.emit('zone.end', { id: z.id, name: z.name, why });
  expire(g, { t: 'zone', id: z.id });
}
/** A Weather Shift has begun or is over: the areas of the Weather rest as long as it lasts (5315). */
export function shifted(s: State): void {
  const off = s.global.some((r) => r.wx === 2);
  if (!s.zones.some((z) => z.wx && !!z.off !== off)) return;
  for (const z of s.zones) if (z.wx) { if (off) z.off = true; else delete z.off; }
  s.terrKey = terrKeyOf(s);
  touch(s); moved(s);
}
/** Ends everything that lasts until moment `m`. */
/** Set by object.ts: the time of an object is over (13781). */
export const OBJECTS: { end: (g: G, o: Obj) => void } = { end: () => {} };
export function expire(g: G, m: Expiry, after?: number): void {
  const s = g.s;
  for (const u of s.units) {
    // What forbids a return "this round" ends for the dead too (4434, 4440).
    if (u.at === 'dead' && u.rules.length) detach(g, u, (r) => ends(r.until, m, after));
    if (u.at === 'dead' || u.at === 'gone') continue;
    if (u.at === 'banished' && ends(u.x?.back as unknown as Expiry, m, after)) g.then('back', { u: u.id });
    if (u.rules.length) detach(g, u, (r) => ends(r.until, m, after));
    for (let i = u.cond.length - 1; i >= 0; i--) {
      const c = u.cond[i];
      if (c?.also) { const l = endsOf(c).filter((e) => !ends(e, m, after)); if (l.length) { lastTo(c, l); continue; } } else if (!c || !ends(c.until, m, after)) continue;
      endCond(g, u, c.c, { why: 'ends' });
    }
    if (u.lock.length) u.lock = u.lock.filter((l) => !ends(l.until, m, after));
    if (u.purse?.some((p) => ends(p.until, m, after))) {
      const k = Math.min(u.ap, u.purse.reduce((n, p) => (ends(p.until, m, after) ? n + p.n : n), 0)), l = u.purse.filter((p) => !ends(p.until, m, after));
      if (l.length) u.purse = l; else delete u.purse;
      if (k > 0) { u.ap -= k; u.apHeld = Math.min(u.apHeld, u.ap); g.emit('ap', { u: u.id, was: u.ap + k, now: u.ap, why: 'Not spent in time', lost: true }); }
    }
    const old = (c: Coat): boolean => ends(c.until, m, after);
    for (const w of u.weapons) if (coatsOn(w.coat).some(old)) { w.coat = stacked(coatsOn(w.coat).filter((c) => !old(c))); touch(s); }
    for (const it of u.items) for (const k of ['coat', 'coat2'] as const) if (coatsOn(it[k]).some(old)) { const c = stacked(coatsOn(it[k]).filter((x) => !old(x))); if (c) it[k] = c; else delete it[k]; }
    for (const it of u.items) if (it.lit && ends(it.lit.until, m, after)) { delete it.lit; touch(s); }
  }
  for (const o of s.objs) { const it = o.x?.item as unknown as ItemInst | undefined; if (it?.lit && ends(it.lit.until, m, after)) { const { lit: _, ...rest } = it; o.x = { ...o.x, item: rest as never }; touch(s); } }
  for (const z of [...s.zones]) if (ends(z.until, m, after)) endZone(g, z);
  for (const o of s.objs) if (o.until && !o.gone && ends(o.until, m, after)) OBJECTS.end(g, o);
  if (s.global.some((r) => ends(r.until, m, after))) { s.global = s.global.filter((r) => { const x = ends(r.until, m, after); if (x) g.emit('rule.end', { u: -1, ent: C.rules.get(r.r)?.ent, name: C.rules.get(r.r)?.name, id: r.id }); return !x; }); touch(s); shifted(s); }
  for (const p of s.parties) if (p?.rules?.some((r) => ends(r.until, m, after))) unhold(g, p.side, (r) => ends(r.until, m, after));
}
/** Ends rules that a party holds, or, without a side, rules of the whole battle. The Weather is not for this. */
export function unhold(g: G, side: Side | null, f: (r: RuleInst) => boolean, why?: string): void {
  const s = g.s, p = side === null ? null : s.parties[side], keep: RuleInst[] = [], out: RuleInst[] = [];
  for (const r of p ? p.rules ?? [] : s.global) (r.wx === undefined && f(r) ? out : keep).push(r);
  if (!out.length) return;
  if (p) p.rules = keep; else s.global = keep;
  touch(s);
  for (const r of out) g.emit('rule.end', { u: -1, ...(p ? { side: p.side } : {}), ent: C.rules.get(r.r)?.ent, name: C.rules.get(r.r)?.name, id: r.id, ...(why ? { why } : {}) });
}

/** A granted rule, a zone, or a rule for everyone that has been used up. What somebody has for good stays, and its count with it. */
ENDS.inst = (g, w, id, zone) => {
  const s = g.s;
  if (zone) { const z = s.zones.find((x) => x.id === id); if (z) endZone(g, z, 'used up'); return; }
  if (w >= 0) { detach(g, s.units[w], (r) => r.id === id && !!r.until, 'used up'); return; }
  const r = s.global.find((x) => x.id === id && x.until);
  if (r) { s.global = s.global.filter((x) => x !== r); touch(s); shifted(s); g.emit('rule.end', { u: -1, ent: C.rules.get(r.r)?.ent, name: C.rules.get(r.r)?.name, id, why: 'used up' }); }
  else for (const p of s.parties) if (p?.rules?.some((x) => x.id === id && x.until)) unhold(g, p.side, (x) => x.id === id, 'used up');
};

/** All that is on a weapon, the one that its next attack uses first. */
export const coatsOn = (c: Coat | null | undefined): Coat[] => { if (!c) return []; const { more, ...x } = c; return [x, ...(more ?? [])]; };
/** Several coatings as one weapon holds them. */
export const stacked = (l: Coat[]): Coat | null => (l.length > 1 ? { ...l[0], more: l.slice(1) } : l[0] ?? null);
/** The active coating of a weapon is gone: the next one, if there is one, takes its place. */
export const uncoat = (c: Coat | null | undefined): Coat | null => stacked(coatsOn(c).slice(1));
/** What an attack with these weapons may use in place of the active coating (4318, R-90). The ids are `coat:`, the place of the weapon in the list, and the rule. */
export const coatOpts = (u: Unit, a: { w: number; w2?: number; nat?: string }): { id: string; label: string; ent: string }[] => (a.nat ? [] : [a.w, a.w2].flatMap((w) => (w === undefined || w < 0 ? [] : coatsOn(u.weapons[w]?.coat).slice(1).map((c) => { const r = C.rule(c.r); return { id: `coat:${w}:${c.r}`, label: `Use ${r.name}${a.w2 === undefined ? '' : ` on ${C.name(u.weapons[w].w)}`}`, ent: r.ent }; }))));
/** The weapons with the chosen coatings foremost. */
export const coatedAs = (u: Unit, opts: readonly string[]): WeaponInst[] => u.weapons.map((x, w) => {
  const o = opts.find((y) => y.startsWith(`coat:${w}:`))?.slice(`coat:${w}:`.length), l = coatsOn(x.coat), c = l.find((y) => y.r === o);
  return c && c !== l[0] ? { ...x, coat: stacked([c, ...l.filter((y) => y !== c)]) } : x;
});
/** Puts a coating on the weapon that is item `i` of a combatant. Oils and a poison stay together, and each attack uses one of them, the newest unless its user says otherwise (4318, R-90). A new poison replaces the old one (4317), and so does another dose of the same thing. It lasts to the end of the round, unless `o` says otherwise (7.14.1). Of a pair, the weapon that has none is coated first. */
export function coat(g: G, u: Unit, i: number, rule: string, by: Uid, o: { until?: 'roundEnd' | 'adventure'; uses?: number } = {}): boolean {
  const l = u.weapons.filter((x) => x.i === i), w = l.find((x) => !x.coat) ?? l[0];
  if (!w || !C.rules.has(rule)) return false;
  const venom = !!C.rule(rule).venom, kept = coatsOn(w.coat).filter((c) => c.r !== rule && !(venom && C.rules.get(c.r)?.venom));
  w.coat = stacked([{ r: rule, by, until: o.until === 'adventure' ? { t: 'adventure' } : { t: 'roundEnd', r: g.s.round }, ...(o.uses === undefined ? {} : { uses: o.uses }) }, ...kept]);
  touch(g.s);
  g.emit('item', { u: u.id, k: 'coated', e: C.rule(rule).ent, on: w.w });
  return true;
}
/** The weapons that a combatant has, by their place among its items: those in hand first. */
export function weaponsOf(u: Unit): number[] {
  const out = new Set(u.weapons.map((w) => w.i));
  u.items.forEach((it, i) => { if (it.q > 0 && D.weapon(it)) out.add(i); });
  return [...out];
}

/* -------------------------------------------------------------- conditions */

const NO_LOCK: ReadonlySet<CondName> = new Set<CondName>(['hidden', 'invisible', 'prone', 'knockedOut']);
const TIMED: ReadonlySet<CondName> = new Set<CondName>(['blinded', 'frightened', 'immobilized', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened', 'poisoned']);
const BOSS_SUB: ReadonlySet<CondName> = new Set<CondName>(['stunned', 'sleeping', 'immobilized']);
/** 10165. The first three have a substitute: see `addCond`. */
const BOSS_IMMUNE: ReadonlySet<CondName> = new Set<CondName>([...BOSS_SUB, 'silenced', 'frightened']);
export const cond = (u: Unit, c: CondName): CondInst | undefined => u.cond.find((x) => x.c === c);

/** The forced movement that a condition comes with: `fall`, or `push`, `pull`, or `slide` when the same Source moved them (915, 4859, 11981). */
const swept = (u: Unit, ent: string | undefined, src: Src | null | undefined): string => {
  const mv = u.x?.force as { k: string; sid: number } | undefined;
  return mv && (mv.k === 'fall' ? ent === 'rule.4-4-10' : !!src && src.id >= 0 && mv.sid === src.id) ? mv.k : '';
};
/** Why a condition would not take hold, or null. */
export function condBlocked(s: State, u: Unit, c: CondName, by: Uid, src?: Src | null, ent?: string): string | null {
  if (c === 'knockedOut') return null;
  if (u.still) return 'It is no combatant';
  if (u.mon?.boss && BOSS_IMMUNE.has(c)) return 'Immune';
  const e = { c, ent, what: whatOf(ent, src ?? null), how: swept(u, ent, src), crash: (u.x?.force as { crash?: 1 } | undefined)?.crash ?? 0 };
  if (src?.ward.includes(u.id) && c !== 'hidden' && c !== 'invisible') return 'Resist Power';
  if (named(s, 'condImmune', u.id, c, { src, by, e })) return 'Immune';
  if (c === 'prone' && (flag(s, 'noProne', u.id, { src, by, e }) || swimming(s, u) || clings(s, u))) return 'cannot be Prone';
  if (by >= 0 && by !== u.id && !NO_LOCK.has(c) && isEnemy(s, s.units[by], u) && u.lock.some((l) => l.c === c)) return 'Immune after the last one ended';
  if ((c === 'hidden' || c === 'invisible') && u.x?.[`no_${c}`] === s.round) return 'lost it this round';
  return null;
}
/** Set by space.ts. */
export const WATER: { swimming: (s: State, u: Unit) => boolean; any: (s: State, u: Unit) => boolean; /** Stands on Slippery Terrain. */ slick: (s: State, u: Unit) => boolean } = { swimming: () => false, any: () => false, slick: () => false };
export const swimming = (s: State, u: Unit): boolean => WATER.swimming(s, u);
export const inWater = (s: State, u: Unit): boolean => WATER.any(s, u);

/** Set by flow.ts: does a Reaction committed against forced movement and Prone answer this source now (1433)? It is paid for with the question. */
export const FORCE: { ignored: (g: G, src: Src, u: Unit, e?: Record<string, any>) => boolean; /** Would somebody answer it at this very moment, because no damaging Source has made them commit to it (1435)? `moment` then asks. */ due: (g: G, c: HookCtx) => boolean } = { ignored: () => false, due: () => false };
/**
 * The way a combatant goes in the middle of a movement (915): of its own, that of the last square they entered, or before the first one that of the step which something has interrupted. What forced
 * movement sets off, a fall over an edge or a hazard, has its direction. -1 when it goes nowhere, or only up or down, as a Climb does.
 */
export function heading(s: State, u: Unit): number {
  for (let i = s.stack.length - 1; i >= 0; i--) {
    const f = s.stack[i], a = f.v;
    if (a.u !== u.id) continue;
    if (f.op === 'forced' && a.n > 0) return a.rd;
    if (f.op !== 'move' || f.step > 10 || !a.trail || a.trail[a.trail.length - 1] !== u.sq) continue;
    const [to, how] = a.info && a.info.sq !== u.sq ? [a.info.sq, a.info.how] : a.dir < 0 && a.path[0] ? a.path[0] : [-1, 'w'], d = to < 0 || how === 'c' ? -1 : dirOf(s.map.w, u.sq, to);
    return a.dir >= 0 ? a.dir : d;
  }
  return -1;
}
/** R-168: do they hang on a wall that still stands beside them, and does what lets them cling still last (R-98)? That is legal support, and nobody is Prone there. */
export const clings = (s: State, u: Unit): boolean => u.x?.cling !== undefined && u.x.cling === u.z && flag(s, 'custom', u.id, { e: { k: 'cling' } }) && u.at === 'in' && u.sq >= 0 && u.z > level(grid(s), u.sq, u.sz) && wallBeside(grid(s), u.sq, u.sz, u.z);
export function addCond(g: G, u: Unit, c: CondName, o: { by?: Uid; d?: number; until?: Expiry; ent?: string; src?: Src | null; of?: Uid; /** Direction of travel, for Slippery Terrain (2.9.5). */ dir?: number; /** Does not slide. */ calm?: boolean } = {}): boolean {
  const s = g.s, by = o.by ?? -1;
  if (u.at === 'dead' || u.at === 'gone' || (u.hp <= 0 && u.kind !== 'hero')) return false;
  // R-179: one to which they are Immune, or which a rule keeps from them, counts as well.
  // Unyielding Will (10203): one effect of an enemy, with every condition that it would have applied, and whatever would have taken their place.
  if (by >= 0 && by !== u.id && isEnemy(s, s.units[by], u)) {
    const w = mods(s, 'condWard', u.id, { src: o.src, by, tgt: by, e: { c } });
    if (w.length) { spend(g, w, o.src); g.emit('note', { u: u.id, c, why: w[0].en.r.name, k: 'immune', src: o.src?.id }); return false; }
  }
  if (u.mon?.boss && by >= 0 && BOSS_SUB.has(c)) { shake(g, u, C.name(`cond.${c}`)); return false; }
  const no = condBlocked(s, u, c, by, o.src, o.ent);
  if (no) { g.emit('note', { u: u.id, c, why: no, k: 'immune', src: o.src?.id }); return false; }
  const exp = o.until ?? (TIMED.has(c) ? ({ t: 'actEnd', u: u.id, n: u.acts + 1 } as Expiry) : undefined);
  const old = cond(u, c);
  if (c === 'prone' && !old && o.src && FORCE.ignored(g, o.src, u, { kind: 'prone', ent: o.ent })) return false;
  if (old) {
    const was = endsOf(old), ends = later(was, exp ? [exp] : []);
    // The copy with the longer duration stays, and its source with it (R-305). Where only play can tell which one lasts longer, the first stays.
    if (was.length && ends.length <= 1 && (!ends.length || JSON.stringify(ends) !== JSON.stringify(was))) {
      old.by = by;
      if (o.of !== undefined) old.of = o.of; else delete old.of;
      if (o.ent) old.ent = o.ent; else delete old.ent;
    }
    lastTo(old, ends);
    if (o.d !== undefined && o.d > (old.d ?? 0)) old.d = o.d;
    return false;
  }
  if (c === 'burning' && inWater(s, u)) return false;
  // "The first time they would become ..., ignore that condition" (15316, 15413): it is never gained, so nothing hears of it, and no immunity follows (D-1052, owner).
  const skip = mods(s, 'condSkip', u.id, { src: o.src, by, e: { c } }).slice(0, 1);
  if (skip.length) { spend(g, skip, o.src); g.emit('note', { u: u.id, c, why: skip[0].en.r.name, k: 'immune', src: o.src?.id }); return false; }
  const inst: CondInst = { c, by };
  if (o.d !== undefined) inst.d = o.d;
  if (exp) inst.until = exp;
  if (o.ent) inst.ent = o.ent;
  if (o.of !== undefined) inst.of = o.of;
  u.cond.push(inst);
  harms(s, o.src, u);
  g.emit('cond', { u: u.id, by, c, d: o.d, until: exp, ent: o.ent, src: o.src?.id });
  const how = swept(u, o.ent, o.src);
  g.fire('condGained', { u: u.id, by, src: o.src?.id, e: { c, ent: o.ent, what: whatOf(o.ent, o.src ?? null), how } });
  if (c === 'prone' || c === 'hidden' || c === 'knockedOut') moved(s);
  if (c === 'prone' && !o.calm && u.at === 'in' && WATER.slick(s, u)) g.then('slip', { u: u.id, by, dir: o.dir !== undefined && o.dir >= 0 ? o.dir : how && how !== 'fall' ? (u.x!.force as { dir: number }).dir : heading(s, u) });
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
export function spendAp(g: G, u: Unit, n: number, why: string, kind = 'other'): void {
  if (n <= 0) return;
  const was = u.ap;
  u.ap = Math.max(0, u.ap - n);
  if (u.purse) unpurse(u, was - u.ap, kind);
  if (u.acting) { u.spentAp += was - u.ap; const k = `act:ap:${kind}`; u.used[k] = (u.used[k] ?? 0) + was - u.ap; }
  g.emit('ap', { u: u.id, was, now: u.ap, why });
  g.fire('apSpent', { u: u.id, e: { n: was - u.ap, kind } });
}
/** Is this what no effect takes from them (7298)? For a Monster it also stops what stands for a loss of AP. */
const keeps = (g: G, u: Unit, what: 'ap' | 'nrg', why: string): boolean => { if (!asks(g.s, 'noLose') || !named(g.s, 'noLose', u.id, what)) return false; g.emit('note', { u: u.id, k: 'noLose', what, why }); return true; };
/** No effect removes them from play while they have HP left (4854). */
export const stays = (g: G, u: Unit, why: string): boolean => { if (u.hp <= 0 || !asks(g.s, 'noRemove') || !flag(g.s, 'noRemove', u.id)) return false; g.emit('note', { u: u.id, k: 'noRemove', why }); return true; };
/** Forced loss reaches committed AP too (4.5). Returns what was lost. */
export function loseAp(g: G, u: Unit, n: number, why: string): number {
  if (n <= 0 || keeps(g, u, 'ap', why)) return 0;
  if (u.kind === 'monster') { shake(g, u, why); return 0; }
  const k = Math.min(n, u.ap);
  if (k > 0) { u.ap -= k; if (u.apHeld > u.ap) u.apHeld = u.ap; g.emit('ap', { u: u.id, was: u.ap + k, now: u.ap, why, lost: true }); }
  return k;
}
const barsGain = (g: G, u: Unit, what: string, why: string, by: Uid): boolean => { if (!named(g.s, 'noGain', u.id, what, { by, tgt: by }) && !spurns(g.s, u.id, by, what)) return false; g.emit('note', { u: u.id, k: 'noGain', what, why }); return true; };
/** `bonus`: the Power or scroll behind it, by the id of its Source. Only one of those may grant, refund, or save somebody AP in a round (8.2). */
export function gainAp(g: G, u: Unit, n: number, why: string, bonus = 0, by: Uid = -1): number {
  if (u.kind === 'monster') { shake(g, u, why); return 0; }
  if (bonus) { if (u.apBonus !== undefined && u.apBonus !== bonus) { g.emit('note', { u: u.id, k: 'apBonus', why }); return 0; } u.apBonus = bonus; }
  if (n <= 0 || barsGain(g, u, 'ap', why, by)) return 0;
  u.ap += n;
  g.emit('ap', { u: u.id, was: u.ap - n, now: u.ap, why });
  return n;
}
/** NRG that an effect takes away: no cost, so `noLose` forbids it. Returns what was lost. */
export function loseNrg(g: G, u: Unit, n: number, why: string): number {
  const k = Math.min(n, u.nrg);
  if (k <= 0 || keeps(g, u, 'nrg', why)) return 0;
  spendNrg(g, u, k, why);
  return k;
}
export function spendNrg(g: G, u: Unit, n: number, why: string): void {
  if (n <= 0) return;
  const was = u.nrg;
  u.nrg = Math.max(0, u.nrg - n);
  if (u.nrgHeld > u.nrg) u.nrgHeld = u.nrg;
  g.emit('nrg', { u: u.id, was, now: u.nrg, why });
}
export function gainNrg(g: G, u: Unit, n: number, why: string, by: Uid = -1): number {
  const was = u.nrg;
  if (n > 0 && barsGain(g, u, 'nrg', why, by)) return 0;
  u.nrg = Math.max(was, Math.min(maxNrg(g.s, u), was + n));
  if (u.nrg !== was) g.emit('nrg', { u: u.id, was, now: u.nrg, why });
  return u.nrg - was;
}
export function giveThp(g: G, u: Unit, n: number, ent?: string, by: Uid = -1): void {
  if (n <= u.thp || u.hp <= 0 || u.at !== 'in' || u.still || barsGain(g, u, 'thp', ent ?? '', by)) return;
  g.emit('thp', { u: u.id, was: u.thp, now: n, ent });
  u.thp = n;
  // What gave them can be ended (3408, R-192).
  if (ent) (u.x ??= {}).thpOf = ent; else if (u.x) delete u.x.thpOf;
}
export const canHeal = (s: State, u: Unit, by: Uid = -1): string | null => {
  if (u.at === 'dead' || u.at === 'gone') return 'is not in play';
  if (u.still) return 'is no combatant';
  if (hasCond(u, 'cursed')) return 'is Cursed';
  if (flag(s, 'noHeal', u.id, { by, tgt: by })) return 'cannot regain HP';
  if (u.hp <= 0 && asks(s, 'noRise') && flag(s, 'noRise', u.id)) return 'cannot be brought back above 0 HP';
  if (spurns(s, u.id, by, 'hp')) return 'gains nothing from that ally';
  if (u.hp <= 0 && s.rules.koIsOut) return 'is out of the game';
  return null;
};
/** Does something keep them at 0 HP (5801)? */
export function noRise(g: G, u: Unit, why: string): boolean {
  if (!asks(g.s, 'noRise') || !flag(g.s, 'noRise', u.id)) return false;
  g.emit('note', { u: u.id, k: 'noRise', why });
  return true;
}
/** Restores HP (5.4.1, 5.8). Returns the amount. */
export function heal(g: G, u: Unit, n: number, o: { by?: Uid; src?: Src | null; ent?: string } = {}): number {
  const s = g.s, no = canHeal(s, u, o.by);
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

/* ------------------------------------------------------ who hurt a Monster */

/** Somebody has hurt this Monster: they are its most recent attacker, and the others keep their order. */
export function hitBy(m: MonsterState, by: Uid): void {
  if (m.lastHit === by) return;
  if (m.lastHit >= 0) m.hits = [m.lastHit, ...(m.hits ?? []).filter((x) => x !== m.lastHit && x !== by)];
  m.lastHit = by;
}
/** 7688, R-328: the one among these who hurt the Monster most recently, whoever else has hurt it since, or -1 when none of them ever did. */
export const lastOf = (u: Unit | undefined, l: readonly Uid[]): Uid => { const m = u?.mon; return !m ? -1 : l.includes(m.lastHit) ? m.lastHit : m.hits?.find((x) => l.includes(x)) ?? -1; };
