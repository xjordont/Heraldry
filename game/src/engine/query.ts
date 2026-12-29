// "What does this combatant's collection of rules say about X?" Every modifier in the game is answered here.
import { C, CAUSES, CHECKS, NAMED, TAGGED, type CAura, type CMod, type CRule, type CTrig } from './content.ts';
import { D } from './data.ts';
import { ABOUT, RESISTS } from './facts.ts';
import { compile, dice, num, VOC, type DExpr, type ECtx } from './expr.ts';
import type { G } from './core.ts';
import { near as nearness, type Near } from './who.ts';
import type { CondName, GroupState, Hook, Limit, QKey, ItemInst, Obj, RuleInst, Side, Src, State, Uid, Unit } from './types.ts';

/** One active rule on one combatant (or zone, or the whole battle). */
export interface Entry {
  r: CRule;
  /** Holder. -1 for global rules. */
  u: Uid;
  inst: RuleInst | null;
  own: Uid;
  /** Weapon index that supplies it, -1 otherwise. */
  wi: number;
  /** Natural attack that supplies it. */
  nat?: string;
  item: 0 | 1 | 2;
  z?: number;
  /** The object that holds it (then `u` is -1), or that its holder carries. */
  o?: number;
  /** Their party holds it, and each of them has it. */
  p?: 1;
}
interface AuraRef { a: CAura; en: Entry }
export interface HookRef { t: CTrig; en: Entry; aura?: CAura }
interface Ix { units: (Entry[] | undefined)[]; /** Keys that any rule in play has, for so many combatants. */ keys?: Set<string>; n?: number; /** Zones that suppress what Powers have left on combatants, by index. */ quell?: number[]; auras: AuraRef[] | null; hooks: Map<Hook, HookRef[]> | null; global: Entry[] | null; zones: Entry[] | null; objs: Entry[] | null; memo: Map<string, any> }
const IX = new WeakMap<State, Ix>();
/** Call after anything that adds, removes, or suspends rules, items, or zones, and when a combatant enters or leaves 0 HP or play. */
export const touch = (s: State): void => { IX.delete(s); SPOTS.delete(s); };
/** Occupancy, light, and engagement, worked out by space.ts for the current positions. Call `moved` whenever a combatant's square, Size, Prone, or Hidden changes. */
export const SPOTS = new WeakMap<State, any>();
export const moved = (s: State): void => { SPOTS.delete(s); };
const ix = (s: State): Ix => { let x = IX.get(s); if (!x) IX.set(s, (x = { units: new Array(s.units.length), auras: null, hooks: null, global: null, zones: null, objs: null, memo: new Map() })); return x; };
/** A copy starts with the same index: rules are the same until one of the two states changes and is touched. */
export const shareIx = (from: State, to: State): void => { IX.set(to, ix(from)); };
/** Derived values that depend only on what `touch` announces. */
export const memo = <T>(s: State, key: string, make: () => T): T => { const m = ix(s).memo; let v = m.get(key); if (v === undefined) m.set(key, (v = make())); return v; };

const itemKind = (ent: string): 0 | 1 | 2 => (/^(itm|wpn|arm|shd|qual)\./.test(ent) ? 1 : /^(pot|psn|scr|gear)\./.test(ent) ? 2 : 0);
const itemCache = new Map<string, 0 | 1 | 2>();
const kindOf = (ent: string): 0 | 1 | 2 => { let k = itemCache.get(ent); if (k === undefined) itemCache.set(ent, (k = itemKind(ent))); return k; };

function dedupe(s: State, u: Uid, xs: Entry[]): Entry[] {
  let seen: Map<string, number> | null = null;
  const out: Entry[] = [];
  for (const e of xs) {
    if (e.r.spec.stack) { out.push(e); continue; }
    const k = e.wi >= 0 ? `${e.r.key}|${e.wi}` : e.r.key;
    seen ??= new Map();
    const at = seen.get(k);
    if (at === undefined) { seen.set(k, out.length); out.push(e); continue; }
    if (better(s, u, out[at], e)) out[at] = e;
  }
  return out;
}
/** Limits and distances of which the lowest counts, so that the lower one is the stronger effect. */
const LOWEST: ReadonlySet<string> = new Set<QKey>(['speedMax', 'sight', 'rangeMax', 'attackMax', 'handsMax', 'standCost', 'hideDist']);
/** Twice the highest possible result of a roll (R-270). */
const twice = (d: DExpr, c: ECtx): number => { let n = 0; for (const t of d.dice) n += 2 * t.sign * Number(t.n(c)) * (t.sign < 0 ? 1 : Number(t.sides(c))); for (const t of d.flat) n += t.sign * 2 * Number(t.f(c)); return n || 0; };
/** Twice the size of one modifier, dice by their highest result, or null when it has no number. */
const force = (m: CMod, c: ECtx): number | null => { const n = m.v ? 2 * (Number(m.v(c)) || 0) : m.dice ? twice(m.dice, c) : null; return n === null ? null : LOWEST.has(m.q) ? -n : Math.abs(n); };
/** Twice the first number that a rule has: in its modifiers, in its Auras, or in what its triggers do. */
function numberOf(r: CRule, c: ECtx): number | null {
  for (const k in r.mods) { const n = force(r.mods[k as QKey]![0], c); if (n !== null) return n; }
  for (const a of r.aura) { const n = numberOf(a.rule, c); if (n !== null) return n; }
  for (const t of r.on) for (const o of C.progs.get(t.prog) ?? []) { const x = 'roll' in o ? o.roll : 'n' in o ? o.n : undefined; if (typeof x === 'number' || (typeof x === 'string' && x !== 'baseDie')) return Math.abs(twice(dice(x), c)); }
  return null;
}
/** Strongest numerical effect wins, then the most recent (2.1.2). */
function strength(s: State, u: Uid, e: Entry): number {
  const c: ECtx = { s, self: u, tgt: -1, by: -1, own: e.own, it: -1, src: null, v: e.inst?.v };
  if (e.r.strength) return 2 * Number(e.r.strength(c)) || 0;
  let more = 0;
  if (e.inst?.v) {
    const ks = Object.keys(e.r.mods), low = ks.length > 0 && ks.every((k) => LOWEST.has(k));
    // What a Critical Cast added comes on top of the number itself (8.2).
    for (const k in e.inst.v) if (k[0] === '+') more += 2 * e.inst.v[k];
    for (const k in e.inst.v) if (k[0] !== '~' && k[0] !== '+') return 2 * (low ? -e.inst.v[k] : Math.abs(e.inst.v[k])) + more;
  }
  return (numberOf(e.r, c) ?? 0) + more;
}
/** When an effect ends, as a number that grows with the time it has left. What is printed on somebody never ends. */
function life(s: State, e: Entry): number {
  let x = e.z !== undefined ? s.zones[e.z]?.until : e.inst?.until;
  if (x?.t === 'zone') { const id = x.id; x = s.zones.find((z) => z.id === id)?.until; }
  if (!x || x.t === 'adventure' || x.t === 'zone' || x.t === 'lasting') return 1e9;
  if (x.t === 'roundEnd' || x.t === 'roundStart') return 4 * x.r + (x.t === 'roundEnd' ? 3 : 0);
  if (x.t === 'src') return 0;
  const u = s.units[x.u];
  return 4 * (s.round + (u ? Math.max(0, x.n - u.acts - (u.acted || u.acting ? 0 : 1)) : 0)) + (x.t === 'actEnd' ? 2 : 1);
}
/** Of two instances of one name, does `b`, met after `a`, take its place? The strongest applies, then the one with the longest time left, then the latest (500). */
export function better(s: State, u: Uid, a: Entry, b: Entry): boolean {
  const d = strength(s, u, b) - strength(s, u, a) || life(s, b) - life(s, a);
  return d ? d > 0 : (b.inst?.id ?? -1) >= (a.inst?.id ?? -1);
}
/** Do two entries come from one instance: one holder, zone, or object, and one attached rule? */
export const oneInstance = (a: Entry, b: Entry): boolean => a.u === b.u && a.z === b.z && a.o === b.o && a.inst?.id === b.inst?.id;

/** Own triggers that a weapon's rule hears for its own attacks only. */
export const OWN_ATTACK: ReadonlySet<Hook> = new Set<Hook>(['attackDeclared', 'attackRolled', 'attackCrit', 'attackMissed', 'attackHit', 'attackDamaged', 'attackDone', 'defeats', 'dealtDamage']);
/** What the second of two weapons that are one item adds: only what speaks for attacks with it (4766). */
const twins = new WeakMap<CRule, CRule>();
function twin(r: CRule): CRule {
  let t = twins.get(r);
  if (!t) twins.set(r, (t = { ...r, mods: Object.fromEntries(Object.entries(r.mods).filter(([k]) => PER_WEAPON.has(k as QKey))), on: r.on.filter((x) => x.who === 'self' && OWN_ATTACK.has(x.at)), acts: [], reacts: [], aura: [] }));
  return t;
}
const NOTHING: ReadonlySet<string> = new Set();
/** The equipment that does nothing for a combatant now. It is read from the rules attached to them alone, because it decides which other rules count. */
export function gearOff(u: Unit): ReadonlySet<string> {
  let out: Set<string> | null = null;
  for (const r of u.rules) if (!r.off) { const l = C.rules.get(r.r)?.mods.gearOff; if (l) for (const m of l) for (const w of String(m.raw).split(' ')) (out ??= new Set()).add(w); }
  return out ?? NOTHING;
}
/** Does what a combatant has in this slot do nothing for them? */
export const useless = (off: ReadonlySet<string>, it: ItemInst): boolean => {
  if (it.slot === 'chest') return off.has('chest') || off.has('armour');
  if (it.slot !== 'main' && it.slot !== 'off' && it.slot !== 'both') return false;
  return off.has('hands') || (D.shield(it) ? off.has('shield') || off.has('armour') : off.has('weapons') && !!D.weapon(it));
};

export function entries(s: State, id: Uid): Entry[] {
  const x = ix(s);
  const hit = x.units[id];
  if (hit) return hit;
  const u = s.units[id];
  if (u.kind === 'thing') return (x.units[id] = bodyEntries(s, u));
  const out: Entry[] = [];
  const add = (path: string, inst: RuleInst | null, wi = -1, nat?: string, second = false): void => {
    let r = C.rules.get(path);
    if (r && second) r = twin(r);
    if (r) out.push({ r, u: id, inst, own: inst ? inst.own : id, wi, nat, item: kindOf(r.ent) });
  };
  const off = gearOff(u);
  // A rule on one weapon speaks while that weapon is in the hands, and only for it (6170).
  for (const r of u.rules) if (!r.off) { if (r.item === undefined) add(r.r, r); else { const wi = u.x?.nogear || off.has('weapons') || off.has('hands') ? -1 : u.weapons.findIndex((w) => w.i === r.item); if (wi >= 0) { add(r.r, r, wi); if (u.weapons[wi].pair) add(r.r, r, wi + 1, undefined, true); } } }
  if (!u.x?.nogear) {
    for (let i = 0; i < u.items.length; i++) {
      const it = u.items[i];
      if (!it.slot && D.slotOf(it) !== null) continue;
      if (off.size && useless(off, it)) continue;
      // What a coating does begins on the weapon, not in the bag (7.14.1).
      if (it.q <= 0 || it.e.startsWith('psn.') || it.e.startsWith('pot.')) continue;
      const wi = u.weapons.findIndex((w) => w.i === i);
      for (const p of D.itemRules(it)) { add(p, null, wi); if (wi >= 0 && u.weapons[wi].pair) add(p, null, wi + 1, undefined, true); }
    }
    if (!off.has('weapons') && !off.has('hands')) for (let i = 0; i < u.weapons.length; i++) { const k = u.weapons[i].coat; if (k) { const r = C.rules.get(k.r); if (r) out.push({ r, u: id, inst: null, own: k.by, wi: i, item: 2 }); } }
  }
  if (u.injuries.length && u.hp > 0) for (const n of u.injuries) add(`inj.${n}`, null);
  for (const n of u.nat) for (const p of D.nat(n).rules ?? []) add(p, null, -1, n);
  // What a party holds speaks for each of them.
  const held = u.side === 2 ? undefined : s.parties[u.side]?.rules;
  if (held?.length) for (const r of held) { const n = out.length; add(r.r, r); if (out[n]) out[n].p = 1; }
  // A carried object works for whoever carries it.
  if (u.carry.length) for (const i of u.carry) { const y = objOf(s, i), b = y?.bear; if (b) { const n = out.length; add(b, { r: b, id: -2 - i, own: id, v: y!.v, until: { t: 'adventure' } }); if (out[n]) out[n].o = i; } }
  return (x.units[id] = out.length > 1 ? settled(s, x, id, out) : out);
}
/**
 * Which of two effects of one name is the stronger may depend on a score, and the score on this very list (Pain Mirror adds INT). While that is decided, the first of each
 * name stands for the list, and whatever was derived from it in the meantime is forgotten.
 */
function settled(s: State, x: Ix, id: Uid, all: Entry[]): Entry[] {
  const seen = new Set<string>(), first = all.filter((e) => { if (e.r.spec.stack) return true; const k = e.wi >= 0 ? `${e.r.key}|${e.wi}` : e.r.key; return !seen.has(k) && !!seen.add(k); });
  if (first.length === all.length) return all;
  const was = { auras: x.auras, hooks: x.hooks, keys: x.keys, n: x.n, quell: x.quell }, memo = x.memo;
  x.units[id] = first; x.memo = new Map(memo);
  const out = dedupe(s, id, all);
  Object.assign(x, was); x.memo = memo;
  return out;
}

/** An object by its id, which is its place in the list for every object that the engine makes. */
export const objOf = (s: State, id: number): Obj | undefined => { const o = s.objs[id]; return o?.id === id ? o : s.objs.find((x) => x.id === id); };
/** The rules of an object that lies on the battlefield. */
export function objEntries(s: State): Entry[] {
  const x = ix(s);
  if (x.objs) return x.objs;
  const out: Entry[] = [];
  for (const o of s.objs) if (o.r && !o.gone && o.held < 0 && o.sq >= 0) out.push(objEntry(o, C.rule(o.r)));
  return (x.objs = out);
}
const objEntry = (o: Obj, r: CRule): Entry => { const i = o.id, own = o.own ?? -1; return { r, u: -1, inst: { r: o.r!, id: -2 - i, own, v: o.v, until: { t: 'adventure' } }, own, wi: -1, item: 0, o: i }; };
/** What the rule of an object says about its body: its modifiers, and nothing else. */
function bodyEntries(s: State, u: Unit): Entry[] {
  const o = objOf(s, Number(u.x?.obj ?? -1)), r = o?.r ? C.rules.get(o.r) : undefined;
  if (!o || !r) return [];
  let t = bodies.get(r);
  if (!t) bodies.set(r, (t = { ...r, on: [], acts: [], reacts: [], aura: [] }));
  return [{ r: t, u: u.id, inst: { r: o.r!, id: -2 - o.id, own: o.own ?? -1, v: o.v }, own: o.own ?? -1, wi: -1, item: 0, o: o.id }];
}
const bodies = new WeakMap<CRule, CRule>();

export function globals(s: State): Entry[] {
  const x = ix(s);
  // A Weather Shift suppresses the adventure's Weather or Cavern Condition, and the last one counts (5315).
  const shift = s.global.some((r) => r.wx === 2);
  return (x.global ??= s.global.filter((r) => !r.off && !(shift && r.wx === 1)).map((inst) => ({ r: C.rule(inst.r), u: -1, inst, own: inst.own, wi: -1, item: 0 as const })));
}
export function zoneEntries(s: State): Entry[] {
  const x = ix(s);
  if (x.zones) return x.zones;
  const out: Entry[] = [];
  s.zones.forEach((z, i) => { const r = z.r && !z.off ? C.rules.get(z.r) : undefined; if (r) out.push({ r, u: -1, inst: { r: z.r, id: z.id, own: z.own, v: z.v, ...(z.wx ? { wx: z.wx } : {}) }, own: z.own, wi: -1, item: kindOf(r.ent), z: i }); });
  return (x.zones = out);
}
function auras(s: State): AuraRef[] {
  const x = ix(s);
  if (x.auras) return x.auras;
  const out: AuraRef[] = [];
  for (const u of s.units) if (u.at === 'in' && !u.still) for (const en of entries(s, u.id)) for (const a of en.r.aura) out.push({ a, en });
  for (const en of objEntries(s)) for (const a of en.r.aura) out.push({ a, en });
  return (x.auras = out);
}
/** Set by space.ts, to avoid a cycle. */
export const SPACE: { near: (s: State, a: Unit, b: Unit, r: Near, los: boolean, area?: boolean, src?: Src | null, ent?: string) => boolean; inZone: (s: State, u: Unit, z: number) => boolean; /** On its ground, with a square that holds them (836). */ onZone: (s: State, u: Unit, z: number) => boolean; /** The same for the squares of an object. */ onObj: (s: State, o: number, u: Unit) => boolean; /** Everyone in it now, by index. */ inside: (s: State, z: number) => Uid[]; /** Is a combatant within so many inches of an object? */ nearObj: (s: State, o: number, u: Unit, r: Near, los: boolean, area?: boolean) => boolean; /** Inches from an object to the nearest of these squares. */ fromObj: (s: State, o: number, cs: readonly number[]) => number; /** Does it hold one of these squares? */ holds: (s: State, z: number, cs: readonly number[]) => boolean; /** Inches from a combatant to the nearest of these squares. */ from: (s: State, u: Unit, cs: readonly number[]) => number } = { near: () => false, nearObj: () => false, fromObj: () => 99, inZone: () => false, onZone: () => false, onObj: () => false, inside: () => [], holds: () => false, from: () => 99 };
const NONE: number[] = [];
const quells = (s: State): number[] => { const x = ix(s); if (!x.quell) { x.quell = NONE; s.zones.forEach((z, i) => { if (z.quell === 'powers') x.quell = [...x.quell!, i]; }); } return x.quell; };
/** Does this combatant stand where the effects of Powers are suppressed (5813)? */
export const quelled = (s: State, u: Unit | null | undefined): boolean => { const l = quells(s); return l.length > 0 && !!u && l.some((i) => SPACE.inZone(s, u, i)); };
/** Is this rule what a Power or a scroll has left, so that such a place suppresses it? */
export const ofPower = (en: { r: Pick<CRule, 'ent'> }): boolean => /^(pow|scr)\./.test(en.r.ent);
/** What `noWeather` spares when it speaks of a part of the Weather alone. */
const PARTS: Record<string, ReadonlySet<QKey>> = { speed: new Set<QKey>(['speed', 'speedMax', 'speedHalve']), aim: new Set<QKey>(['dmgDis']) };
/** Is the combatant exempt from this rule, as a Weather, a Cavern Condition, or a climate rule of the scenario? `q`: from what it does to this question. */
export const sheltered = (s: State, id: Uid, en: Entry, q?: QKey): boolean => id >= 0 && asks(s, 'noWeather') && (!!en.inst?.wx || !!en.r.spec.tags?.includes('climate')) && mods(s, 'noWeather', id).some((a) => (a.m.type === undefined || (q !== undefined && a.m.type.split(' ').some((k) => PARTS[k].has(q)))) && (a.m.raw === undefined || a.m.raw === 'all' || !!en.r.spec.tags?.some((k) => String(a.m.raw).split(' ').includes(k))));
/** A Group at peace with everybody: it does not activate, and nobody is its enemy (11597). */
export const calm = (x: GroupState | undefined): boolean => x?.mild !== undefined && x.mild[0] === 'all' && x.mild[1] === 'all';
let asking = false;
/** 7854, R-171: scenery until it wakes. It is an enemy only for what attacks or damages it, and one that has fallen is scenery no more. */
export const scenery = (s: State, u: Unit): boolean => {
  if (asking || u.side !== 2 || !u.mon || u.hp <= 0 || s.groups[u.group - 1]?.awake !== false || !asks(s, 'custom')) return false;
  asking = true;
  try { return flag(s, 'custom', u.id, { e: { k: 'stillForm' } }); } finally { asking = false; }
};
/** Is one of them a Monster that is at peace with the other? Then they are neither enemies nor allies, and an attack may still choose either (11352, 11597). */
export const neutral = (s: State, a: Unit, b: Unit): boolean => {
  const mild = (u: Unit): GroupState | undefined => s.groups[u.group - 1];
  if (a.group !== b.group && (scenery(s, a) || scenery(s, b))) return true;
  if (a.side === 2 && b.side === 2) return a.group !== b.group && (calm(mild(a)) || calm(mild(b)));
  const x = a.side === 2 ? a : b, y = x === a ? b : a;
  // An NPC of the scenario belongs to nobody: no enemy and no ally, and an attack may still choose them (11221, 11277).
  if (x.side === 2 && x.kind === 'npc') return true;
  const m = x.side === 2 ? mild(x)?.mild?.[y.side as 0] : undefined;
  return m === 'all' || (m === 'heroes' && y.kind === 'hero');
};
/** Nobody is an enemy of what is no combatant (15883), nor of a Monster at peace with them. */
export const allied = (s: State, a: Unit, b: Unit): boolean => a.still || b.still ? true : a.side !== b.side ? (a.side === 2 || b.side === 2) && neutral(s, a, b) : a.side !== 2 || a.group === b.group && !a.x?.prey && !b.x?.prey || !(a.x?.prey || b.x?.prey || s.groups[a.group - 1]?.hostileToAll || s.groups[b.group - 1]?.hostileToAll) || neutral(s, a, b);
/** 10163: the Boss Scale for a Boss of this side and Group who is placed now: the starting Party Size, or in competitive play the starting Heroes, standing or not, of every party hostile to them. At least 1. `actor` fixes it as `mon.scale`. */
export const bossScale = (s: State, side: Side, group: number): number => {
  const x = { id: -1, kind: 'monster', side, group } as Unit;
  return Math.max(1, s.opts.mode === 'pve' ? s.opts.size : s.parties.reduce((n, p) => n + (p?.heroes.filter((h) => !allied(s, x, s.units[h])).length ?? 0), 0));
};
/** Is `other` an enemy for a rule of `holder`? What a rule of scenery itself says of an enemy, such as whose coming wakes it or whom it attacks, holds while it is scenery (R-171, R-08). */
export const hostile = (s: State, holder: Unit, other: Unit): boolean => {
  if (asking || holder.side !== 2 || !scenery(s, holder)) return !allied(s, holder, other);
  asking = true;
  try { return !allied(s, holder, other); } finally { asking = false; }
};
const relates = (s: State, who: string, holder: Unit, other: Unit): boolean => {
  if ((holder.still || other.still) && holder.id !== other.id) return false;
  switch (who) {
    case 'any': return true;
    case 'other': return holder.id !== other.id;
    case 'ally': return holder.id !== other.id && allied(s, holder, other) && !neutral(s, holder, other);
    case 'allyOrSelf': return allied(s, holder, other) && !neutral(s, holder, other);
    case 'enemy': return hostile(s, holder, other);
    default: return holder.id === other.id;
  }
};
/** Whom the rule of an object means: `ally` and `enemy` are those of whoever placed it. Without anybody, everyone may be meant but its allies. */
export const minds = (s: State, who: string, own: Uid, u: Unit): boolean => (own >= 0 && who !== 'self' && who !== 'other' ? relates(s, who, s.units[own], u) : who !== 'ally' && who !== 'allyOrSelf');
const auraReaches = (s: State, ref: AuraRef, u: Unit): boolean => {
  if (ref.en.u < 0) {
    if (u.still || !minds(s, ref.a.who, ref.en.own, u)) return false;
    const o = ref.en.o!, c: ECtx = { s, self: u.id, tgt: u.id, by: -1, own: ref.en.own, it: -1, src: null, v: ref.en.inst?.v, names: { obj: o } };
    return SPACE.nearObj(s, o, u, Number(ref.a.r(c)), ref.a.los, ref.a.area) && (!ref.a.if || !!ref.a.if(c));
  }
  const h = s.units[ref.en.u];
  if (!relates(s, ref.a.who, h, u)) return false;
  if (quells(s).length && ofPower(ref.en) && (quelled(s, u) || quelled(s, h))) return false;
  const c: ECtx = { s, self: u.id, tgt: u.id, by: h.id, own: h.id, it: -1, src: null, v: ref.en.inst?.v };
  if (h.id !== u.id && !SPACE.near(s, h, u, nearness(ref.a.r(c)), ref.a.los, ref.a.area, null, ref.a.rule.ent)) return false;
  return !ref.a.if || !!ref.a.if(c);
};
/** Every Aura in play that has this key. `auraHas` says whom it reaches, also somebody who only might stand somewhere. */
export const aurasWith = (s: State, q: QKey): AuraRef[] => auras(s).filter((x) => x.a.rule.mods[q]);

/** Does any rule in play carry this key, whoever it speaks for? For questions that few battles ever ask, before they are asked of anybody. */
export const anyHas = (s: State, q: QKey): boolean => memo(s, 'keys', () => {
  const l = new Set<string>(), add = (r: CRule): void => { for (const k in r.mods) l.add(k); for (const a of r.aura) add(a.rule); };
  for (const u of s.units) if (u.at === 'in') for (const en of entries(s, u.id)) add(en.r);
  for (const en of globals(s)) add(en.r);
  for (const en of zoneEntries(s)) add(en.r);
  for (const en of objEntries(s)) add(en.r);
  return l;
}).has(q);

/** What the moment adds: the Source, the other combatant, and event facts. */
export interface QCtx {
  src?: Src | null; tgt?: Uid; by?: Uid; e?: Record<string, unknown>; names?: Record<string, unknown>;
  /** Optional modifiers that the holder has said yes to, besides those on the Source. */
  may?: string[] | 'all';
}
export interface Applied {
  m: CMod; en: Entry; c: ECtx;
  /** Weaker potions that count for nothing beside it, and are used up with it (4177). */
  lost?: Applied[];
  /** A Power or scroll whose reduction of an AP cost counted (8.2). */
  fx?: number;
}

/** Keys that describe one attack: a weapon's own rules only speak for attacks with that weapon. */
const PER_WEAPON = new Set<QKey>(['sightFree', 'ignoreImmune', 'rerollLow', 'sureDmg', 'finalDmg', 'venom', 'dmg', 'dmgAdv', 'dmgDis', 'noAdv', 'noDis', 'baseDice', 'bonusDice', 'dieStep', 'critOn', 'noCrit', 'noExplode', 'ignoreAv', 'ignoreCover', 'ignoreResist', 'ignoreElev', 'noChain', 'dmgType', 'setDie', 'rerollOnes', 'bumpDie', 'maxDie', 'range', 'rangeSet', 'reach', 'reachPlus', 'canParry']);
/** Keys that describe one Check: when it is made with a weapon (Trip, Entangle, and what a weapon asks for), a rule on another weapon keeps silent. */
const OF_CHECKS: ReadonlySet<QKey> = new Set<QKey>([...CHECKS, 'checkDis', 'castDis']);
/** Keys that hold their owner back whoever sets them. Everything else from an ally is a benefit, unless its number says otherwise (see `noBoon`). */
const BURDEN: ReadonlySet<string> = new Set<QKey>(['dmgDis', 'noAdv', 'noCrit', 'noExplode', 'checkDis', 'castDis', 'defAdv', 'defCrit', 'vulnerable', 'noAct', 'noReact', 'noMove', 'noShift', 'noJump', 'noClimb', 'noHeal', 'noPower', 'noAttack', 'noHide', 'noUse', 'noGain', 'noBoon', 'noContest', 'noCover', 'speedMax', 'speedHalve', 'handsMax', 'noShield', 'attackMax', 'rangeMax', 'sight', 'noAiSteps', 'gearOff', 'shun', 'leash', 'barred', 'noPast', 'noRaze', 'noTeleport', 'allDifficult', 'noRise', 'steer']);
/** What no enemy effect does to a Boss: it pays the penalty of 10165 instead (`shake`). A Speed that only drops, and attacks or movement that are only limited, still count (D-403). */
const CURBS: ReadonlySet<QKey> = new Set<QKey>(['noAct', 'noMove', 'noAttack', 'speedMax', 'priority', 'steer']);
const curbs = (m: CMod): boolean => (m.q === 'speedMax' ? !m.if && Number(m.raw) === 0 : m.q === 'noAttack' || m.q === 'noMove' ? !m.if : CURBS.has(m.q));
/** Does this rule hold a restriction that a Boss is spared? 'all': nothing is left of it then. */
export function restrains(r: CRule): boolean | 'all' {
  const l = Object.values(r.mods).flat(), n = l.filter(curbs).length;
  return n > 0 && (n === l.length && !r.on.length && !r.acts.length && !r.reacts.length && !r.aura.length ? 'all' : true);
}
/**
 * 10258, D-718: the enemy zone or Aura that would now restrict this Boss in a way it is spared, so that the Boss pays the penalty instead
 * (`shake`). Its name, or null. Granted rules pay when they are granted (ops.ts); zones and Auras pay when they reach the Boss.
 */
export function curbedBy(s: State, u: Unit): string | null {
  if (!u.mon?.boss || u.at !== 'in' || u.still) return null;
  const hits = (r: CRule, own: Uid, v: unknown, names?: Record<string, unknown>): boolean => own >= 0 && own !== u.id && !!s.units[own] && !allied(s, s.units[own], u)
    && [...CURBS].some((q) => (r.mods[q] ?? []).some((m) => curbs(m) && (!m.if || !!m.if({ s, self: u.id, tgt: -1, by: -1, own, it: -1, src: null, v, names } as ECtx))));
  for (const ref of auras(s)) { const own = ref.en.u >= 0 ? ref.en.u : ref.en.own; if (hits(ref.a.rule, own, ref.en.inst?.v, ref.en.o === undefined ? undefined : { obj: ref.en.o }) && auraReaches(s, ref, u)) return ref.a.rule.name || ref.en.r.name; }
  for (const en of zoneEntries(s)) if (hits(en.r, en.own, en.inst?.v) && SPACE.inZone(s, u, en.z!)) return s.zones[en.z!].name || en.r.name;
  return null;
}
const LESS: ReadonlySet<string> = new Set<QKey>(['forcedOn', 'costAp', 'costNrg', 'costBlood', 'defDmg']);
/** Does this modifier hold its owner back, as far as its text shows without a battle? */
export const burden = (m: CMod): boolean => BURDEN.has(m.q) || (m.q !== 'dmgType' && m.q !== 'defDmg' && !NAMED.has(m.q) && (typeof m.raw === 'number' ? (LESS.has(m.q) ? m.raw > 0 : m.raw < 0) : typeof m.raw === 'string' && /^\s*-/.test(m.raw) && !LESS.has(m.q)));
const helps = (a: Applied): boolean => !BURDEN.has(a.m.q) && (a.m.v === null || (LESS.has(a.m.q) ? amount(a) < 0 : amount(a) >= 0));
/** What keeps damage away. `gearOff: 'wards'` takes from the holder as much of it as Powers and scrolls give them (4436). */
const WARDS: ReadonlySet<QKey> = new Set<QKey>(['av', 'ad', 'shieldAv', 'adAdv', 'shieldAdv', 'reduce', 'resist', 'immune', 'defAv', 'defAvMult', 'defDis', 'defDmg', 'defNoCrit', 'dropExplode']);
/** Does Power-based protection do nothing for them now? */
export const unwarded = (s: State, u: Unit | undefined): boolean => !!u && asked(s).has('gearOff') && gearOff(u).has('wards');
/** Does `id` get nothing out of what this ally gives (4398, 4444)? `kind`: 'hp', 'thp', 'ap', 'nrg', 'luck', 'cond' for the end of a condition, or 'bonus'. */
export const spurns = (s: State, id: Uid, by: Uid, kind: string): boolean => by >= 0 && id >= 0 && by !== id && asked(s).has('noBoon') && allied(s, s.units[by], s.units[id]) && flag(s, 'noBoon', id, { by, tgt: by, e: { kind } });

/** Every key that some rule in play has. Most questions end here. */
function asked(s: State): Set<string> {
  const x = ix(s);
  if (x.keys && x.n === s.units.length) return x.keys;
  const out = new Set<string>(), add = (r: CRule): void => { for (const q in r.mods) out.add(q); for (const a of r.aura) add(a.rule); };
  for (const u of s.units) for (const en of entries(s, u.id)) add(en.r);
  for (const en of globals(s)) add(en.r);
  for (const en of zoneEntries(s)) add(en.r);
  for (const en of objEntries(s)) add(en.r);
  x.n = s.units.length;
  return (x.keys = out);
}
/** For questions that few battles ever ask: does any rule in play have this key, whoever it speaks for? */
export const asks = (s: State, q: QKey): boolean => asked(s).has(q);
export function mods(s: State, q: QKey, id: Uid, c: QCtx = {}, raw = false): Applied[] {
  const out: Applied[] = [];
  // What the Power in question says of itself (PowerSpec.mods) is no rule in play.
  const mine = c.src && c.src.by === id && id >= 0 && (c.src.k === 'power' || c.src.k === 'scroll') ? C.powers.get(c.src.ent)?.own : null, self = mine?.mods[q] ? mine : null;
  if (!self && !asked(s).has(q)) return out;
  const u = s.units[id];
  const per = PER_WEAPON.has(q);
  let shy = false;
  const quiet = u !== undefined && q !== 'size' && quelled(s, u), boss = !!u?.mon?.boss && CURBS.has(q), bare = WARDS.has(q) && unwarded(s, u);
  const visit = (en: Entry, own: Uid): void => {
    const ms = en.r.mods[q];
    if (!ms || (quiet && en.z === undefined && en.r !== self && ofPower(en))) return;
    const wet = q !== 'noWeather' && sheltered(s, id, en, q);
    if (per && (en.wi >= 0 || en.nat)) { if (!c.src || (en.nat ? c.src.nat !== en.nat : c.src.weapon !== en.wi)) return; }
    if (own === id && en.wi >= 0 && c.e?.with !== undefined && c.e.with !== en.wi && OF_CHECKS.has(q)) return;
    for (const m of ms) {
      const e: ECtx = { s, self: id, tgt: c.tgt ?? -1, by: c.by ?? -1, own, it: -1, src: c.src ?? null, v: en.inst?.v, e: c.e, names: en.o === undefined ? c.names : { ...c.names, obj: en.o } };
      if (m.once && shut(s, ledger(m.once, m.led, m.uses, en, id, e), c.src, q)) continue;
      if (m.may && u?.side !== 2 && !chosen(c, `${id}|${m.path}|${m.may}`)) continue;
      if (m.type && c.e?.ab !== undefined && /^(STR|DEX|INT|SPI)$/.test(m.type) && m.type !== c.e.ab) continue;
      if (m.if && !m.if(e)) continue;
      if (boss && own >= 0 && own !== id && curbs(m) && !allied(s, s.units[own], u)) continue;
      const a: Applied = { m, en, c: e };
      if (shy && own !== id && helps(a) && spurns(s, id, own, 'bonus')) continue;
      if (wet && !helps(a)) continue;
      if (bare && ofPower(en) && helps(a) && (q !== 'defAvMult' || amount(a) > 1)) continue;
      out.push(a);
    }
  };
  // Nobody in particular (id -1): only the rules of the whole battle speak.
  if (id < 0) { for (const en of globals(s)) visit(en, en.own); return out.length > 1 ? dedupeApplied(s, id, out) : out; }
  const near = auras(s);
  shy = q !== 'noBoon' && asked(s).has('noBoon');
  for (const en of entries(s, id)) visit(en, en.own);
  if (self) visit({ r: self, u: id, inst: null, own: id, wi: -1, item: 0 }, id);
  if (u.still) return out;
  for (const ref of near) if (ref.a.rule.mods[q] && auraReaches(s, ref, u)) visit({ ...ref.en, r: ref.a.rule, wi: -1, nat: undefined }, ref.en.u >= 0 ? ref.en.u : ref.en.own);
  for (const en of globals(s)) visit(en, en.own);
  for (const en of zoneEntries(s)) if (en.r.mods[q] && SPACE.inZone(s, u, en.z!)) visit(en, en.own);
  const l = out.length > 1 ? dedupeApplied(s, id, out) : out;
  return !raw && l.length && ONE_POTION.has(q) ? onePotion(s, q, id, c, l) : l;
}
/** Auras, zones, and held rules with the same name count once: the best instance as a whole, for every key alike, and nothing of the others (500). */
function dedupeApplied(s: State, u: Uid, xs: Applied[]): Applied[] {
  if (!xs.some((a, i) => !a.en.r.spec.stack && xs.some((b, j) => j < i && b.en.r.key === a.en.r.key && b.en.wi === a.en.wi && !b.en.r.spec.stack))) return xs;
  const top = new Map<string, Entry>();
  for (const { en } of xs) { if (en.r.spec.stack) continue; const k = `${en.r.key}|${en.wi}`, b = top.get(k); if (!b || (b !== en && better(s, u, b, en))) top.set(k, en); }
  xs = xs.filter(({ en }) => en.r.spec.stack || oneInstance(en, top.get(`${en.r.key}|${en.wi}`)!));
  // Two Auras of one rule.
  const weight = (a: Applied): number => (a.m.dice ? force(a.m, a.c) ?? 0 : LOWEST.has(a.m.q) ? -2 * amount(a) : 2 * Math.abs(amount(a)));
  const by = new Map<string, number>();
  const out: Applied[] = [];
  for (const a of xs) {
    if (a.en.r.spec.stack) { out.push(a); continue; }
    const k = `${a.en.r.key}|${a.en.wi}|${a.en.r.mods[a.m.q]!.indexOf(a.m)}`;
    const i = by.get(k);
    if (i === undefined) { by.set(k, out.length); out.push(a); } else if (weight(a) > weight(out[i])) out[i] = a;
  }
  return out;
}
/** Of two potion effects that raise the same value only the higher counts, and the lower limited one is used up with it (4177, D-359). Damage is one value, whatever its type. `sum` sees to it for what it adds up. */
const ONE_POTION: ReadonlySet<QKey> = new Set<QKey>(['dmg', 'bonusDice', 'baseDice', 'dieStep', 'critOn', 'ignoreAv', 'reduce']);
const TWO: Partial<Record<QKey, QKey>> = { dmg: 'bonusDice', bonusDice: 'dmg' };
function onePotion(s: State, q: QKey, id: Uid, c: QCtx, xs: Applied[]): Applied[] {
  const pot = (a: Applied): boolean => a.en.r.ent.startsWith('pot.'), worth = (a: Applied): number => force(a.m, a.c) ?? 1e9, mine = xs.filter(pot);
  if (!mine.length) return xs;
  // A flat bonus and one in dice are both bonuses to damage. A malus is none.
  const more = TWO[q] ? mods(s, TWO[q]!, id, c, true).filter(pot) : [], all = (q === 'bonusDice' ? [...more, ...mine] : [...mine, ...more]).filter((a) => !TWO[q] || a.m.dice || amount(a) > 0);
  if (all.length < 2) return xs;
  const top = all.reduce((a, b) => (worth(b) > worth(a) ? b : a)), less = all.filter((a) => a !== top);
  if (mine.includes(top)) top.lost = less;
  return xs.filter((a) => !less.includes(a));
}
/** The value of one modifier, with the +1 that a Critical Cast may have added to it (8.2). */
export const amount = (a: Applied): number => (a.m.v ? Number(a.m.v(a.c)) || 0 : a.m.raw === undefined ? 1 : 0) + (a.en.inst?.v ? a.en.inst.v[`+${a.m.q}`] ?? 0 : 0);

export interface Part { n: number; why: string; ent: string }
/** Adds up a numeric key, with the item stacking rules of 7.4. Several keys that change one number (`check` and `cast`) are one sum. `used` collects what has a limit. */
export function sum(s: State, q: QKey | readonly QKey[], id: Uid, c: QCtx = {}, parts?: Part[], used?: Applied[]): number {
  const xs = typeof q === 'string' ? mods(s, q, id, c) : q.flatMap((k) => mods(s, k, id, c));
  if (!xs.length) return 0;
  if (used) for (const a of xs) if (a.m.once) used.push(a);
  let total = 0, hi = 0, lo = 0, eq = 0, less = 0, hiP: Part | null = null, loP: Part | null = null;
  for (const a of xs) {
    const n = amount(a);
    if (!n) continue;
    const p = { n, why: a.en.r.name, ent: a.en.r.ent };
    if (!a.en.item || a.m.stack === 'none') { total += n; parts?.push(p); } else if (q === 'av' && a.en.item === 1) { if (n > 0) eq += n; else less += n; parts?.push(p); } else if (n > 0) { if (n > hi) { hi = n; hiP = p; } } else if (n < lo) { lo = n; loP = p; }
  }
  if (q === 'av') { if (hi > eq) { total += hi; if (hiP) parts?.push(hiP); } else total += eq; } else { total += hi + eq; if (hiP) parts?.push(hiP); }
  if (loP) parts?.push(loP);
  // A malus from gear takes away from the best bonus too: it is none of the bonuses of which only one counts.
  return total + lo + less;
}
export function flag(s: State, q: QKey, id: Uid, c: QCtx = {}): boolean {
  for (const a of mods(s, q, id, c)) if (a.m.v === null || amount(a)) return true;
  return false;
}
/** The first rule that sets a flag, for "why not?" messages. */
export function why(s: State, q: QKey, id: Uid, c: QCtx = {}): string | null {
  for (const a of mods(s, q, id, c)) if (a.m.v === null || amount(a)) return a.en.r.name;
  return null;
}
/** Named answers: resist 'fire', condImmune 'prone', ... */
export function named(s: State, q: QKey, id: Uid, name: string, c: QCtx = {}, used?: Applied[]): boolean {
  for (const a of mods(s, q, id, c)) { const v = NAMED.has(q) ? String(a.m.raw ?? a.m.type ?? '') : a.m.type; if (v === undefined || v === '' || v === 'all' || v === name || v.split(' ').includes(name)) { if (used && a.m.once) used.push(a); return true; } }
  return false;
}
/** Is this cause of trouble one that the combatant ignores (`ignoreTerrain`)? 'slippery' or 'water'. Only by its name: one without a name is about the cost of Difficult Terrain alone (3233, 8492). */
export const ignores = (s: State, id: Uid, name: string, e: Record<string, any> = {}): boolean => mods(s, 'ignoreTerrain', id, { e }).some((x) => typeof x.m.raw === 'string' && x.m.raw.split(' ').includes(name));
export function best(s: State, q: QKey, id: Uid, pick: 'min' | 'max', c: QCtx = {}, used?: Applied[]): number | null {
  let r: number | null = null;
  for (const a of mods(s, q, id, c)) { const n = amount(a); if (used && a.m.once) used.push(a); if (r === null || (pick === 'min' ? n < r : n > r)) r = n; }
  return r;
}

/* ------------------------------------------------------------------ limits */

/** Where the uses of a limited part of a rule are counted. */
export interface Led {
  o: Limit; k: string;
  /** Uses that the limit gives. */
  n: number;
  /** Who counts them, or -1 for the instance itself (a zone, or a rule of the whole battle). */
  w: Uid;
  /** The granted instance, or the zone. */
  i: number; z?: 1;
  /** The rule, or the ability with a Recharge. */
  p: string;
}
/**
 * The ledger of a limited part. What is granted for a time, and every zone, counts afresh: a second dose or casting has uses of its own. `next` belongs to
 * whoever holds the rule, the others to `who`: whom an Aura, a zone, or a rule of the battle is about, and otherwise the holder.
 */
export function ledger(once: Limit, path: string, uses: ((c: ECtx) => any) | null, en: Entry, who: Uid, c: ECtx): Led {
  const inst = en.inst, own = once !== 'party' && !!inst && (!!inst.until || en.z !== undefined);
  // What a carried object does once an adventure, it does once for whoever carries it.
  if (en.o !== undefined && en.u >= 0 && once === 'adventure') who = -1;
  // What a party holds is used up for all of them at once (11584).
  if (en.p && once !== 'party') return { o: once, k: `${once}:${path}@${inst!.id}`, n: uses ? Math.max(1, Number(uses(c)) || 0) : 1, w: -1, i: inst!.id, p: path };
  return { o: once, k: own ? `${once}:${path}@${inst!.id}` : `${once}:${path}`, n: uses ? Math.max(1, Number(uses(c)) || 0) : 1, w: once === 'next' || once === 'recharge' ? en.u : who, i: inst?.id ?? -1, ...(en.z !== undefined ? { z: 1 as const } : {}), p: once === 'recharge' ? path.split('#')[0] : path };
}
const holderOf = (s: State, l: Led): { v?: Record<string, number> } | undefined => (l.i <= -2 ? objOf(s, -2 - l.i) : l.z ? s.zones.find((x) => x.id === l.i) : s.global.find((x) => x.id === l.i) ?? partyRule(s, l.i));
/** A rule that a party holds. */
export const partyRule = (s: State, id: number): RuleInst | undefined => { for (const p of s.parties) { const r = p?.rules?.find((x) => x.id === id); if (r) return r; } return undefined; };
/** Where the uses of an object itself are counted. */
const tick = (s: State, l: Led): string => { const ever = l.o === 'adventure' || l.o === 'next'; return l.i > -2 && ever ? `~${l.o}` : `~${l.k}${l.o === 'round' ? s.round : ever ? '' : `${s.round}.${s.active}`}`; };
function count(s: State, l: Led): number {
  const u = l.w >= 0 ? s.units[l.w] : null;
  if (l.o === 'recharge') return u?.mon?.spent[l.p] || u?.used[`round:recharge:${l.p}`] ? 1 : 0;
  if (l.o === 'party') return Number((s.scen.$party as Record<string, number> | undefined)?.[`${u?.side}:${l.k}`] ?? 0);
  return u ? u.used[l.k] ?? 0 : holderOf(s, l)?.v?.[tick(s, l)] ?? 0;
}
/** What it changes about one attack or Power holds until that has ended. Everything else is used up at its first answer. */
const STANDING: ReadonlySet<string> = new Set<QKey>(['ignoreAv', 'ignoreCover', 'ignoreResist', 'ignoreElev', 'noAdv', 'noDis', 'noCrit', 'noExplode', 'noChain', 'dmgType', 'range', 'rangeSet', 'rangeMax', 'reach', 'reachPlus', 'noReflex', 'defNoCrit', 'resist', 'immune', 'vulnerable', 'stayHidden', 'condWard', 'condSkip', 'ignoreImmune', 'sureDmg', 'finalDmg', 'defNoRider']);
const marks = (src: Src | null | undefined, l: Led): string[] | undefined => (src?.v?.used as Record<string, string[]> | undefined)?.[`${l.w}|${l.k}`];
/** Is nothing left of this limit? One attack or Power is one use: what else the rule says about it still holds. */
function shut(s: State, l: Led, src: Src | null | undefined, what: string): boolean {
  const m = marks(src, l);
  if (m) return !STANDING.has(what) && m.includes(what);
  return l.o !== 'source' && count(s, l) >= l.n;
}
/** The same for a trigger, of which every run is a use, and only `next` shares it with the other parts of its rule. */
export function spentTrig(s: State, l: Led, src: Src | null | undefined, path: string): boolean {
  const m = l.o === 'source' || l.o === 'next' ? marks(src, l) : undefined;
  if (l.o === 'source') return !!m;
  return !(m && !m.includes(path)) && count(s, l) >= l.n;
}
/** Set by unit.ts: ends a granted rule or a zone whose uses are gone. */
export const ENDS: { inst: (g: G, w: Uid, id: number, zone: boolean) => void } = { inst: () => {} };
/** Counts one use, once for each Source. */
export function mark(g: G, l: Led, src: Src | null | undefined, what: string, trig = false): void {
  const s = g.s, u = l.w >= 0 ? s.units[l.w] : null;
  if (src && !(trig && l.o !== 'source' && l.o !== 'next')) {
    const all = ((src.v ??= {}).used ??= {}) as Record<string, string[]>, k = `${l.w}|${l.k}`, had = all[k];
    if (had) { const again = had.includes(what); if (!again) had.push(what); if (!again || !trig) return; } else all[k] = [what];
  }
  if (l.o === 'source') return;
  if (l.o === 'party') { const k = `${u?.side}:${l.k}`, all = (s.scen.$party ??= {}) as Record<string, number>; all[k] = (all[k] ?? 0) + 1; return; }
  if (l.o === 'recharge') { if (u?.mon) { u.mon.spent[l.p] = true; u.used[`round:recharge:${l.p}`] = 1; } return; }
  const n = count(s, l) + 1;
  if (u) u.used[l.k] = n;
  else { const h = holderOf(s, l); if (h) h.v = { ...h.v, [tick(s, l)]: n }; }
  if (l.o !== 'next') return;
  // Of two that wait for the same next one, one applies and is used up, and the other waits (R-271).
  const gone = [l.i].filter(() => n >= l.n);
  if (C.rules.get(l.p)?.next) for (const i of gone) if (src) ((src.v ??= {}).gone ??= [] as any, (src.v.gone as any[]).push([l.w, i, l.z ?? 0])); else ENDS.inst(g, l.w, i, !!l.z);
}
/** Uses up limited modifiers that have just had their effect, on this Source or on their own. */
export function spend(g: G, xs: readonly Applied[], src?: Src | null): void {
  let seen: Set<string> | null = null;
  for (const a of xs) {
    if (a.lost) spend(g, a.lost, src);
    if (!a.m.once) continue;
    const l = ledger(a.m.once, a.m.led, a.m.uses, a.en, a.c.self, a.c);
    if (!src) { const k = `${l.w}|${l.k}`; seen ??= new Set(); if (seen.has(k)) continue; seen.add(k); }
    mark(g, l, src, a.m.q);
  }
}
/** Uses up the limited answers to these questions, at the end of what they were about. */
export function tidy(g: G, id: Uid, keys: readonly QKey[], c: QCtx): boolean {
  let any = false;
  if (C.limited.size && id >= 0) for (const q of keys) if (C.limited.has(q)) { const xs = mods(g.s, q, id, c).filter((a) => a.m.once); if (xs.length) { spend(g, xs, c.src); any = true; } }
  if (any) touch(g.s);
  return any;
}

/* ----------------------------------------------------------------- choices */

/** An optional modifier that its holder can decide about now. */
export interface Offer { id: string; label: string; name: string; ent: string }
const chosen = (c: QCtx, k: string): boolean => c.may === 'all' || !!c.may?.includes(k) || !!(c.src?.v?.may as string[] | undefined)?.includes(k);
/** Has the one use that this choice shares with others of its rule gone to another of them? "Advantage on that roll or +2" (11200) is one or the other, and one roll. */
function forgone(a: Applied, id: Uid, c: QCtx): boolean {
  if (!a.m.once) return false;
  const had = marks(c.src, ledger(a.m.once, a.m.led, a.m.uses, a.en, id, a.c)), all = a.en.r.mods;
  for (const q in all) for (const o of all[q as QKey]!) if (o.may && o.once === a.m.once && o.led === a.m.led && (had?.includes(q) || (o.may !== a.m.may && chosen(c, `${id}|${o.path}|${o.may}`)))) return true;
  return false;
}
export function offers(s: State, keys: readonly QKey[], id: Uid, c: QCtx): Offer[] {
  const out: Offer[] = [];
  if (!C.optional.size || id < 0 || s.units[id].side === 2) return out;
  for (const q of keys) if (C.optional.has(q)) for (const a of mods(s, q, id, { ...c, may: 'all' })) {
    const k = `${id}|${a.m.path}|${a.m.may}`;
    if (a.m.may && !chosen(c, k) && !out.some((o) => o.id === k) && !forgone(a, id, c)) out.push({ id: k, label: a.m.may, name: a.en.r.name, ent: a.en.r.ent });
  }
  return out;
}

/* ------------------------------------------------------------------- costs */

/** The Power or scroll behind a rule, as one bonus AP effect (8.2), or -1. */
const bonusFx = (en: Entry): number => (/^(pow|scr)\./.test(en.r.ent) && en.inst ? en.inst.fx ?? en.inst.id : -1);
/**
 * A cost after everything that changes it, all together, and no lower than the lowest minimum among the reductions that apply (D-524), or `floor` for one that prints none.
 * Item effects obey 7.4, and only one Power or scroll may save AP in a round (8.2).
 */
export function price(s: State, q: QKey, id: Uid, base: number, floor: number, c: QCtx, used?: Applied[]): number {
  const xs = mods(s, q, id, c);
  if (!xs.length) return Math.max(0, base);
  let n = base, up = 0, down: { a: Applied; d: number } | null = null, fx: { a: Applied; d: number } | null = null;
  const cuts: { a: Applied; d: number }[] = [];
  for (const a of xs) {
    if (used && a.m.once) used.push(a);
    const d = -amount(a), item = a.en.item && a.m.stack !== 'none';
    if (d < 0) { if (item) up = Math.max(up, -d); else n -= d; continue; }
    if (!d) continue;
    const e = q === 'costAp' ? bonusFx(a.en) : -1;
    if (e >= 0) { const held = s.units[id].apBonus; a.fx = undefined; if ((held === undefined || held === e) && (!fx || d > fx.d)) fx = { a, d }; } else if (item) { if (!down || d > down.d) down = { a, d }; } else cuts.push({ a, d });
  }
  n += up;
  if (down) cuts.push(down);
  if (fx) cuts.push(fx);
  // D-524: all increases and reductions together, and no lower than the lowest minimum among the reductions that apply. A reduction never raises a cost.
  const low = (a: Applied): number => (a.m.min ? Number(a.m.min(a.c)) || 0 : floor);
  const cut = (l: typeof cuts): number => (l.length ? Math.max(Math.min(n, ...l.map((x) => low(x.a))), l.reduce((k, x) => k - x.d, n)) : n);
  const all = cut(cuts);
  if (fx && all < cut(cuts.filter((x) => x !== fx))) { fx.a.fx = bonusFx(fx.a.en); if (used && !used.includes(fx.a)) used.push(fx.a); }
  // RC532 441: a benefit of limited use is optional, so nobody spends one that lowers nothing. What says "the next Power" ends with that Power all the same.
  if (used) for (const x of [...cuts]) if (x.a.m.once && x.a.m.once !== 'next' && x !== fx && cuts.length && cut(cuts.filter((y) => y !== x)) === all) { cuts.splice(cuts.indexOf(x), 1); const i = used.indexOf(x.a); if (i >= 0) used.splice(i, 1); }
  n = all;
  return Math.max(0, n);
}
/** A changed cost has been paid: its limited parts are used up, and a Power that saved AP is the one bonus AP effect of the round. */
export function paid(g: G, u: Unit, used: readonly Applied[], src?: Src | null): void {
  for (const a of used) if (a.fx !== undefined) u.apBonus = a.fx;
  if (used.length) spend(g, used, src);
}

/** A distance in inches after everything that changes it. A reduction with a `min` takes it no lower than that, and leaves a shorter one alone (7109). */
export function span(s: State, q: QKey, id: Uid, base: number, c: QCtx): number {
  const low = mods(s, q, id, c).filter((a) => a.m.min && amount(a) < 0);
  // A listed range is multiplied before anything is added to it (11969).
  if (q === 'range') for (const a of mods(s, 'rangeMult', id, c)) base *= amount(a);
  let n = base + sum(s, q, id, c);
  if (!low.length) return n;
  for (const a of low) n -= amount(a);
  for (const a of low) n = Math.max(Math.min(n, Number(a.m.min!(a.c)) || 0), n + amount(a));
  return n;
}

/* ------------------------------------------------------- waived Advantage */

/** Takes away the Advantage and Disadvantage that the holder does not get: all of it, or what comes from the causes that a rule names. */
export function waive(ask: (q: 'noAdv' | 'noDis') => Applied[], adv: string[], dis: string[], used?: Applied[]): void {
  for (const [q, l] of [['noAdv', adv], ['noDis', dis]] as const) if (l.length) for (const a of ask(q)) {
    const v = a.m.raw === undefined || a.m.raw === 'all' ? null : String(a.m.raw).split(' '), was = l.length;
    const left = v ? l.filter((x) => !v.includes(CAUSES[x] ?? x.toLowerCase())) : [];
    if (left.length === was) continue;
    l.length = 0; l.push(...left);
    if (used && a.m.once) used.push(a);
  }
}

/** Every trigger waiting for a hook, with its holder. */
export function hooks(s: State, h: Hook): HookRef[] {
  const x = ix(s);
  if (!x.hooks) {
    const m = (x.hooks = new Map());
    const add = (en: Entry, r: CRule, aura?: CAura): void => { for (const t of r.on) { let l = m.get(t.at); if (!l) m.set(t.at, (l = [])); l.push({ t, en, aura }); } };
    for (const u of s.units) if (u.at !== 'dead' && u.at !== 'gone' && u.at !== 'reserve' && !u.still) for (const en of entries(s, u.id)) { add(en, en.r); for (const a of en.r.aura) add(en, a.rule, a); }
    for (const en of globals(s)) add(en, en.r);
    for (const en of zoneEntries(s)) add(en, en.r);
    for (const en of objEntries(s)) { add(en, en.r); for (const a of en.r.aura) add(en, a.rule, a); }
  }
  return x.hooks!.get(h) ?? [];
}
export const auraHas = (s: State, ref: { aura?: CAura; en: Entry }, u: Unit): boolean => !ref.aura || auraReaches(s, { a: ref.aura, en: ref.en }, u);
export { relates };

/* -------------------------------------------------- facts about combatants */

export const hasCond = (u: Unit, c: CondName): boolean => { for (let i = 0; i < u.cond.length; i++) if (u.cond[i].c === c) return true; return false; };
/** What a Source remembers of its Hidden user: `hidden` for every rule that asks, and `hid` for the benefit of 5.9, which waits while they are Invisible as well (824). */
export const lurking = (u: Unit): { hidden: boolean; hid: boolean } => { const hidden = hasCond(u, 'hidden'); return { hidden, hid: hidden && !hasCond(u, 'invisible') }; };
export const isKo = (u: Unit): boolean => u.hp <= 0 && u.kind === 'hero';
/** On the board and able to be part of the fight. */
export const inPlay = (u: Unit): boolean => u.at === 'in';
/** Does it carry this rule from this maker? Two marks of the same name from two makers are two marks, though only one of them works (2.1.2). */
const madeBy = (s: State, id: Uid, path: string, by: Uid): boolean => s.units[id].rules.some((x) => x.own === by && !x.off && (x.r === path || C.rules.get(x.r)?.ent === path || C.rules.get(x.r)?.key === path));
export const hasRule = (s: State, id: Uid, path: string): boolean => entries(s, id).some((e) => e.r.path === path || e.r.ent === path);
const ABI = { STR: 0, DEX: 1, INT: 2, SPI: 3 } as const;
const ABQ = { STR: 'str', DEX: 'dex', INT: 'int', SPI: 'spi' } as const;
/** Current ability score. Monsters have none: 0. A Summon keeps the caster's INT and SPI for its printed attacks only (8.2). */
export function ability(s: State, u: Unit, a: 'STR' | 'DEX' | 'INT' | 'SPI'): number {
  return u.ab ? u.ab[ABI[a]] + sum(s, ABQ[a], u.id) : Number(u.x?.[a] ?? 0);
}
export const maxHp = (s: State, u: Unit): number => Math.max(1, u.hpMax + sum(s, 'hpMax', u.id));
export const maxNrg = (s: State, u: Unit): number => (u.x?.martial ? 0 : Math.max(0, u.nrgMax + sum(s, 'nrgMax', u.id)));
export const maxLuck = (s: State, u: Unit): number => Math.max(0, u.luckMax + sum(s, 'luckMax', u.id));

/** Fills the vocabulary of the expression language. Functions that need geometry are added by space.ts. */
const condMembers: CondName[] = ['bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'hidden', 'immobilized', 'invisible', 'knockedOut', 'poisoned', 'prone', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened'];
for (const c of condMembers) VOC.member[c] = (x, u) => hasCond(x.s.units[u], c);
Object.assign(VOC.member, {
  hp: (c, u) => c.s.units[u].hp, maxHp: (c, u) => maxHp(c.s, c.s.units[u]), thp: (c, u) => c.s.units[u].thp,
  ap: (c, u) => c.s.units[u].ap - c.s.units[u].apHeld, nrg: (c, u) => c.s.units[u].nrg - c.s.units[u].nrgHeld, luck: (c, u) => c.s.units[u].luck,
  lvl: (c, u) => c.s.units[u].lvl, died: (c, u) => (c.s.units[u].at === 'dead' ? Number(c.s.units[u].x?.died ?? 0) : 0), wounds: (c, u) => c.s.units[u].wounds, cv: (c, u) => (c.s.units[u].mon && !c.s.units[u].mon!.noCv ? c.s.units[u].mon!.cv : 0), sz: (c, u) => c.s.units[u].sz,
  STR: (c, u) => ability(c.s, c.s.units[u], 'STR'), DEX: (c, u) => ability(c.s, c.s.units[u], 'DEX'), INT: (c, u) => ability(c.s, c.s.units[u], 'INT'), SPI: (c, u) => ability(c.s, c.s.units[u], 'SPI'),
  hero: (c, u) => c.s.units[u].kind === 'hero', hireling: (c, u) => c.s.units[u].kind === 'hireling' || c.s.units[u].kind === 'companion', summon: (c, u) => c.s.units[u].kind === 'summon', companion: (c, u) => c.s.units[u].kind === 'companion',
  monster: (c, u) => c.s.units[u].kind === 'monster', npc: (c, u) => c.s.units[u].kind === 'npc', thing: (c, u) => c.s.units[u].kind === 'thing', still: (c, u) => !!c.s.units[u].still, boss: (c, u) => !!c.s.units[u].mon?.boss,
  living: (c, u) => !c.s.units[u].tags.includes('undead') && !c.s.units[u].tags.includes('construct'),
  undead: (c, u) => c.s.units[u].tags.includes('undead'), construct: (c, u) => c.s.units[u].tags.includes('construct'), fiend: (c, u) => c.s.units[u].tags.includes('fiend'),
  fey: (c, u) => c.s.units[u].tags.includes('fey'), beast: (c, u) => c.s.units[u].tags.includes('beast'), celestial: (c, u) => c.s.units[u].tags.includes('celestial'),
  tag: (c: ECtx, u: number, t: string) => c.s.units[u].tags.includes(t),
  acting: (c, u) => c.s.units[u].acting, acted: (c, u) => c.s.units[u].acted, chain: (c, u) => c.s.units[u].chain,
  awake: (c, u) => { const m = c.s.units[u]; return m.kind !== 'monster' || !!c.s.groups[m.group - 1]?.awake; },
  carrying: (c, u) => c.s.units[u].carry.length > 0, bloodied: (c, u) => c.s.units[u].hp * 2 <= maxHp(c.s, c.s.units[u]), hurt: (c, u) => c.s.units[u].hp < maxHp(c.s, c.s.units[u]),
  used: (c: ECtx, u: number, k: string) => c.s.units[u].used[k] ?? 0,
  x: (c: ECtx, u: number, k: string) => c.s.units[u].x?.[k] ?? 0,
  cls: (c, u) => c.s.units[u].cls ?? '', key: (c, u) => c.s.units[u].key, group: (c, u) => c.s.units[u].group, side: (c, u) => c.s.units[u].side,
  z: (c, u) => c.s.units[u].z, form: (c, u) => c.s.units[u].form?.ent ?? '', inPlay: (c, u) => c.s.units[u].at === 'in', id: (_c, u) => u,
} satisfies typeof VOC.member);
Object.assign(VOC.atk, {
  melee: (c) => c.src!.melee, ranged: (c) => c.src!.ranged, thrown: (c) => !!c.src!.thrown, weapon: (c) => c.src!.k === 'attack' && !c.src!.v?.natural,
  attack: (c) => c.src!.k === 'attack', power: (c) => c.src!.k === 'power', scroll: (c) => c.src!.k === 'scroll', ability: (c) => c.src!.k === 'ability', item: (c) => c.src!.k === 'item', hazard: (c) => c.src!.k === 'hazard',
  spell: (c) => c.src!.k === 'power' && c.src!.trad === 'arcane', area: (c) => c.src!.area, harmful: (c) => c.src!.harmful, damaging: (c) => c.src!.damaging,
  type: (c) => c.src!.types[0] ?? '', tier: (c) => c.src!.tier ?? 0, trad: (c) => c.src!.trad ?? '', crit: (c) => !!c.src!.crit && !(c.tgt >= 0 && (c.src!.v?.calm as Uid[] | undefined)?.includes(c.tgt)), tm: (c) => !!c.src!.tm,
  nth: (c) => Number(c.src!.v?.nth ?? 0), reflex: (c) => !!c.src!.v?.reflex, reaction: (c) => !!c.src!.viaReaction, unarmed: (c) => !!c.src!.v?.unarmed, light: (c) => !!c.src!.v?.light,
  total: (c) => Number(c.src!.v?.total ?? 0), base: (c) => Number(c.src!.v?.base ?? 0), dealt: (c) => (c.tgt >= 0 ? c.src!.dealt[c.tgt] ?? 0 : Object.values(c.src!.dealt).reduce((a, b) => a + b, 0)),
  targets: (c) => c.src!.tg.length, ent: (c) => c.src!.ent, primary: (c) => !!c.src!.v?.primary, offhand: (c) => !!c.src!.v?.offhand, twoHands: (c) => !!c.src!.v?.two,
  twoHanded: (c) => !!c.src!.v?.twoHanded, ab: (c) => c.src!.v?.ab ?? '',
  at: ((c: ECtx, u: number) => c.src!.tg.includes(u)) as never, dealtTo: ((c: ECtx, u: number) => c.src!.dealt[u] ?? 0) as never, parriedBy: ((c: ECtx, u: number) => ((c.src!.v?.parriedBy as number[] | undefined) ?? []).includes(u)) as never,
  reacts: ((c: ECtx, id: string) => c.src!.rx.filter((d) => d.r === id || C.reacts.get(d.r)?.rule.ent === id).length) as never,
  physical: (c) => c.src!.types.some((t) => t === 'blunt' || t === 'piercing' || t === 'slashing'), hasType: ((c: ECtx, t: string) => c.src!.types.includes(t as never)) as never,
  weather: (c) => c.src!.ent.startsWith('wea.') || !!(c.src!.v?.tags as string[] | undefined)?.includes('climate'), tag: ((c: ECtx, t: string) => ((c.src!.v?.tags as string[]) ?? []).includes(t)) as never,
  trait: ((c: ECtx, t: string) => ((c.src!.v?.traits as string[]) ?? []).includes(t)) as never, metal: (c) => !!c.src!.v?.metal, magical: (c) => !!c.src!.v?.magical, free: (c) => !!c.src!.v?.free, dodged: (c) => (c.tgt >= 0 ? c.src!.dodged[c.tgt] === 1 : false),
  blocked: (c) => c.src!.rx.some((d) => d.k === 'block' && d.for === c.self), parried: (c) => c.src!.rx.some((d) => d.k === 'parry' && d.for === c.self),
  ap: (c) => Number(c.src!.v?.ap ?? 0), nrg: (c) => Number(c.src!.v?.nrg ?? 0), loss: (c) => c.src!.k === 'loss' || !!c.src!.v?.loss,
  hiddenAtStart: (c) => !!c.src!.v?.hidden, moved: (c) => Number(c.src!.v?.moved ?? 0),
} satisfies typeof VOC.atk);
Object.assign(VOC.constant, {
  apl: (c) => c.s.apl, size: (c) => c.s.opts.size, round: (c) => c.s.round, amount: (c) => Number(c.e?.n ?? 0), kind: (c) => c.e?.kind ?? '', ab: (c) => c.e?.ab ?? '', against: (c) => c.e?.against ?? '', cname: (c) => c.e?.c ?? '', dtype: (c) => c.e?.type ?? '', result: (c) => c.e?.r ?? 0, inches: (c) => Number(c.e?.d ?? 0),
  emp: (c) => Number(c.names?.emp ?? 0), scale: (c) => Number(c.names?.scale ?? c.s.units[c.self]?.mon?.scale ?? c.s.scen.bossScale ?? bossScale(c.s, 2, 0)), pve: (c) => c.s.opts.mode === 'pve', dark: (c) => (c.s.map.dark && !c.s.scen.lit) || c.s.zones.some((z) => z.dark && z.on === undefined && z.cells.length === c.s.map.w * c.s.map.h),
} satisfies typeof VOC.constant);
const USES: ReadonlySet<string> = new Set(['wounds', 'injuries', 'luck', 'treasury']);
Object.assign(VOC.fn, {
  min: { args: [2, 6], run: (_c, ...a) => Math.min(...a) }, max: { args: [2, 6], run: (_c, ...a) => Math.max(...a) },
  floor: { args: 1, run: (_c, a) => Math.floor(a) }, half: { args: 1, run: (_c, a) => Math.floor(a / 2) }, ceil: { args: 2, run: (_c, a, b) => Math.ceil(a / b) }, abs: { args: 1, run: (_c, a) => Math.abs(a) },
  ally: { args: 2, run: (c, a, b) => a !== b && a >= 0 && b >= 0 && relates(c.s, 'ally', c.s.units[a], c.s.units[b]) },
  allyOrSelf: { args: 2, run: (c, a, b) => a >= 0 && b >= 0 && relates(c.s, 'allyOrSelf', c.s.units[a], c.s.units[b]) },
  enemy: { args: 2, run: (c, a, b) => a >= 0 && b >= 0 && (!allied(c.s, c.s.units[a], c.s.units[b]) || (!!c.src && c.src.by === a && c.src.tg?.includes(b) && c.s.units[a].side !== 2 && scenery(c.s, c.s.units[b]))) },
  same: { args: 2, run: (_c, a, b) => a === b },
  has: { args: [2, 3], run: (c, u, r, by?: Uid) => u >= 0 && (by === undefined ? hasRule(c.s, u, r) : madeBy(c.s, u, r, by)) },
  cond: { args: 2, run: (c, u, n) => u >= 0 && hasCond(c.s.units[u], n) },
  v: { args: [1, 2], run: (c, n, d) => c.v?.[n] ?? (c.names?.[n] as number) ?? d ?? 0 },
  n: { args: [1, 2], run: (c, n, d) => (typeof c.names?.[n] === 'number' ? c.names[n] : Array.isArray(c.names?.[n]) ? (c.names![n] as unknown[]).length : d ?? 0) },
  e: { args: 1, run: (c, k) => (k === 'won' && c.e?.winner !== undefined ? Number(c.e.winner === c.s.units[c.self]?.side) : c.e?.[k] ?? 0) },
  resists: { args: 1, words: RESISTS, run: (c, k) => ((c.e?.resists as string[] | undefined) ?? []).includes(k) },
  about: { args: 1, words: ABOUT, run: (c, k) => ((c.e?.about as string[] | undefined) ?? []).includes(k) },
  // Of the Source, or of the entry that gives a condition without one (4221).
  tagged: { args: 1, words: TAGGED, run: (c, k) => !!(c.src?.v?.tags as string[] | undefined)?.includes(k) || !!(typeof c.e?.ent === 'string' && C.rules.get(c.e.ent)?.spec.tags?.includes(k as never)) },
  in: { args: 2, run: (_c, l, u) => (Array.isArray(l) ? l.includes(u) : l === u && u >= 0) },
  first: { args: [1, 2], run: (c, scope, key) => !(c.self >= 0 && c.s.units[c.self].used[`${scope}:${key ?? c.src?.ent ?? ''}`]) },
  // Basic Mode and Learn to Play leave parts of the rules out (16759, 16875).
  uses: { args: 1, words: USES, run: (c, k) => (k === 'treasury' ? c.s.rules.id === 'core' : !!c.s.rules[k as 'wounds' | 'injuries' | 'luck']) },
  climate: { args: 1, run: (c, k) => c.s.map.climate === k },
  scen: { args: [1, 2], run: (c, k, d) => c.s.scen[k] ?? d ?? 0 },
  damagedBy: { args: [2, 3], run: (c, a, b, t) => (b < 0 ? 0 : c.s.units[b].used[`${t ?? 'adventure'}:hurt:${a}`] ?? 0) },
  pick: { args: 1, run: (c, k) => (c.src?.v?.opts as string[] | undefined)?.includes(k) ?? false },
  fn: { args: [1, 6], run: (c, k, ...a) => { const f = C.customFns[k]; if (!f) throw new Error(`No custom function "${k}"`); return f(c, ...a); } },
} satisfies typeof VOC.fn);
export { compile, num };
export type { ECtx };
