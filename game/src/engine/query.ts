// "What does this combatant's collection of rules say about X?" Every modifier in the game is answered here.
import { C, NAMED, type CAura, type CMod, type CRule, type CTrig } from './content.ts';
import { D } from './data.ts';
import { compile, dice, num, VOC, type DExpr, type ECtx } from './expr.ts';
import type { CondName, Hook, QKey, RuleInst, Src, State, Uid, Unit } from './types.ts';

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
}
interface AuraRef { a: CAura; en: Entry }
interface HookRef { t: CTrig; en: Entry; aura?: CAura }
interface Ix { units: (Entry[] | undefined)[]; auras: AuraRef[] | null; /** Somebody has a rule that refuses what allies give. Known once `auras` is. */ shy?: boolean; hooks: Map<Hook, HookRef[]> | null; global: Entry[] | null; zones: Entry[] | null; memo: Map<string, any> }
const IX = new WeakMap<State, Ix>();
/** Call after anything that adds, removes, or suspends rules, items, or zones, and when a combatant enters or leaves 0 HP or play. */
export const touch = (s: State): void => { IX.delete(s); SPOTS.delete(s); };
/** Occupancy, light, and engagement, worked out by space.ts for the current positions. Call `moved` whenever a combatant's square, Size, Prone, or Hidden changes. */
export const SPOTS = new WeakMap<State, any>();
export const moved = (s: State): void => { SPOTS.delete(s); };
const ix = (s: State): Ix => { let x = IX.get(s); if (!x) IX.set(s, (x = { units: new Array(s.units.length), auras: null, hooks: null, global: null, zones: null, memo: new Map() })); return x; };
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
    if (strength(s, u, e) >= strength(s, u, out[at])) out[at] = e;
  }
  return out;
}
/** Limits and distances of which the lowest counts, so that the lower one is the stronger effect. */
const LOWEST: ReadonlySet<string> = new Set<QKey>(['speedMax', 'sight', 'rangeMax', 'attackMax', 'handsMax', 'standCost', 'hideDist']);
/** Twice the average of a roll, which is a whole number. */
const twice = (d: DExpr, c: ECtx): number => { let n = 0; for (const t of d.dice) n += t.sign * Number(t.n(c)) * (Number(t.sides(c)) + 1); for (const t of d.flat) n += t.sign * 2 * Number(t.f(c)); return n || 0; };
/** Twice the size of one modifier, dice by their average, or null when it has no number. */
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
  if (e.inst?.v) { const ks = Object.keys(e.r.mods), low = ks.length > 0 && ks.every((k) => LOWEST.has(k)); for (const k in e.inst.v) return 2 * (low ? -e.inst.v[k] : Math.abs(e.inst.v[k])); }
  return numberOf(e.r, c) ?? 0;
}

export function entries(s: State, id: Uid): Entry[] {
  const x = ix(s);
  const hit = x.units[id];
  if (hit) return hit;
  const u = s.units[id];
  const out: Entry[] = [];
  const add = (path: string, inst: RuleInst | null, wi = -1, nat?: string): void => {
    const r = C.rules.get(path);
    if (r) out.push({ r, u: id, inst, own: inst ? inst.own : id, wi, nat, item: kindOf(r.ent) });
  };
  // A rule on one weapon speaks while that weapon is in the hands, and only for it (6170).
  for (const r of u.rules) if (!r.off) { if (r.item === undefined) add(r.r, r); else { const wi = u.x?.nogear ? -1 : u.weapons.findIndex((w) => w.i === r.item); if (wi >= 0) for (let i = wi; i < u.weapons.length; i++) if (u.weapons[i].i === r.item) add(r.r, r, i); } }
  if (!u.x?.nogear) {
    for (let i = 0; i < u.items.length; i++) {
      const it = u.items[i];
      if (!it.slot && D.slotOf(it) !== null) continue;
      // What a coating does begins on the weapon, not in the bag (7.14.1).
      if (it.q <= 0 || it.e.startsWith('psn.') || it.e.startsWith('pot.')) continue;
      const wi = u.weapons.findIndex((w) => w.i === i);
      for (const p of D.itemRules(it)) add(p, null, wi);
    }
    for (let i = 0; i < u.weapons.length; i++) { const k = u.weapons[i].coat; if (k) { const r = C.rules.get(k.r); if (r) out.push({ r, u: id, inst: null, own: k.by, wi: i, item: 2 }); } }
  }
  if (u.injuries.length && u.hp > 0) for (const n of u.injuries) add(`inj.${n}`, null);
  for (const n of u.nat) for (const p of D.nat(n).rules ?? []) add(p, null, -1, n);
  return (x.units[id] = out.length > 1 ? dedupe(s, id, out) : out);
}

export function globals(s: State): Entry[] {
  const x = ix(s);
  return (x.global ??= s.global.filter((r) => !r.off).map((inst) => ({ r: C.rule(inst.r), u: -1, inst, own: inst.own, wi: -1, item: 0 as const })));
}
export function zoneEntries(s: State): Entry[] {
  const x = ix(s);
  if (x.zones) return x.zones;
  const out: Entry[] = [];
  s.zones.forEach((z, i) => { const r = z.r ? C.rules.get(z.r) : undefined; if (r) out.push({ r, u: -1, inst: { r: z.r, id: z.id, own: z.own, v: z.v }, own: z.own, wi: -1, item: kindOf(r.ent), z: i }); });
  return (x.zones = out);
}
function auras(s: State): AuraRef[] {
  const x = ix(s);
  if (x.auras) return x.auras;
  const out: AuraRef[] = [];
  for (const u of s.units) if (u.at === 'in') for (const en of entries(s, u.id)) { if (en.r.mods.noBoon) x.shy = true; for (const a of en.r.aura) { if (a.rule.mods.noBoon) x.shy = true; out.push({ a, en }); } }
  return (x.auras = out);
}
/** Set by space.ts, to avoid a cycle. */
export const SPACE: { near: (s: State, a: Unit, b: Unit, r: number, los: boolean, area?: boolean) => boolean; inZone: (s: State, u: Unit, z: number) => boolean } = { near: () => false, inZone: () => false };
export const allied = (s: State, a: Unit, b: Unit): boolean => a.side === b.side && !(a.side === 2 && a.group !== b.group && (s.groups[a.group - 1]?.hostileToAll || s.groups[b.group - 1]?.hostileToAll));
const relates = (s: State, who: string, holder: Unit, other: Unit): boolean => {
  switch (who) {
    case 'any': return true;
    case 'other': return holder.id !== other.id;
    case 'ally': return holder.id !== other.id && allied(s, holder, other);
    case 'allyOrSelf': return allied(s, holder, other);
    case 'enemy': return !allied(s, holder, other);
    default: return holder.id === other.id;
  }
};
const auraReaches = (s: State, ref: AuraRef, u: Unit): boolean => {
  const h = s.units[ref.en.u];
  if (!relates(s, ref.a.who, h, u)) return false;
  const c: ECtx = { s, self: u.id, tgt: u.id, by: h.id, own: h.id, it: -1, src: null, v: ref.en.inst?.v };
  if (h.id !== u.id && !SPACE.near(s, h, u, Number(ref.a.r(c)), ref.a.los, ref.a.area)) return false;
  return !ref.a.if || !!ref.a.if(c);
};

/** What the moment adds: the Source, the other combatant, and event facts. */
export interface QCtx { src?: Src | null; tgt?: Uid; by?: Uid; e?: Record<string, unknown>; names?: Record<string, unknown> }
export interface Applied { m: CMod; en: Entry; c: ECtx }

/** Keys that describe one attack: a weapon's own rules only speak for attacks with that weapon. */
const PER_WEAPON = new Set<QKey>(['venom', 'dmg', 'dmgAdv', 'dmgDis', 'noAdv', 'noDis', 'baseDice', 'bonusDice', 'dieStep', 'critOn', 'noCrit', 'noExplode', 'ignoreAv', 'ignoreCover', 'ignoreResist', 'ignoreElev', 'noChain', 'dmgType', 'setDie', 'rerollOnes', 'bumpDie', 'maxDie', 'range', 'rangeSet', 'reach', 'reachPlus', 'canParry']);
/** Keys that hold their owner back whoever sets them. Everything else from an ally is a benefit, unless its number says otherwise (see `noBoon`). */
const BURDEN: ReadonlySet<string> = new Set<QKey>(['dmgDis', 'noAdv', 'noCrit', 'noExplode', 'checkDis', 'castDis', 'defAdv', 'defCrit', 'vulnerable', 'noAct', 'noReact', 'noMove', 'noShift', 'noJump', 'noClimb', 'noHeal', 'noPower', 'noAttack', 'noHide', 'noUse', 'noGain', 'noBoon', 'noContest', 'noCover', 'speedMax', 'speedHalve', 'handsMax', 'noShield', 'attackMax', 'rangeMax', 'sight', 'noAiSteps']);
const LESS: ReadonlySet<string> = new Set<QKey>(['costAp', 'costNrg', 'costBlood', 'defDmg']);
const helps = (a: Applied): boolean => !BURDEN.has(a.m.q) && (a.m.v === null || (LESS.has(a.m.q) ? amount(a) < 0 : amount(a) >= 0));
/** Does `id` get nothing out of what this ally gives (4398, 4444)? `kind`: 'hp', 'thp', 'ap', 'nrg', 'luck', 'cond' for the end of a condition, or 'bonus'. */
export const spurns = (s: State, id: Uid, by: Uid, kind: string): boolean => by >= 0 && id >= 0 && by !== id && (auras(s), !!ix(s).shy) && allied(s, s.units[by], s.units[id]) && flag(s, 'noBoon', id, { by, tgt: by, e: { kind } });
const usedKey = (once: string, path: string): string => `${once}:${path}`;

export function mods(s: State, q: QKey, id: Uid, c: QCtx = {}): Applied[] {
  const out: Applied[] = [];
  const u = s.units[id];
  const per = PER_WEAPON.has(q);
  let shy = false;
  const visit = (en: Entry, own: Uid): void => {
    const ms = en.r.mods[q];
    if (!ms) return;
    if (per && (en.wi >= 0 || en.nat)) { if (!c.src || (en.nat ? c.src.nat !== en.nat : c.src.weapon !== en.wi)) return; }
    for (const m of ms) {
      const e: ECtx = { s, self: id, tgt: c.tgt ?? -1, by: c.by ?? -1, own, it: -1, src: c.src ?? null, v: en.inst?.v, e: c.e, names: c.names };
      if (m.once && u?.used[usedKey(m.once, m.path)]) continue;
      if (m.type && c.e?.ab !== undefined && /^(STR|DEX|INT|SPI)$/.test(m.type) && m.type !== c.e.ab) continue;
      if (m.if && !m.if(e)) continue;
      const a: Applied = { m, en, c: e };
      if (shy && own !== id && helps(a) && spurns(s, id, own, 'bonus')) continue;
      out.push(a);
    }
  };
  // Nobody in particular (id -1): only the rules of the whole battle speak.
  if (id < 0) { for (const en of globals(s)) visit(en, en.own); return out.length > 1 ? dedupeApplied(out) : out; }
  const near = auras(s);
  shy = q !== 'noBoon' && !!ix(s).shy;
  for (const en of entries(s, id)) visit(en, en.own);
  for (const ref of near) if (ref.a.rule.mods[q] && auraReaches(s, ref, u)) visit({ ...ref.en, r: ref.a.rule, wi: -1, nat: undefined }, ref.en.u);
  for (const en of globals(s)) visit(en, en.own);
  for (const en of zoneEntries(s)) if (en.r.mods[q] && SPACE.inZone(s, u, en.z!)) visit(en, en.own);
  if (out.length > 1) return dedupeApplied(out);
  return out;
}
/** Two auras or zones with the same name count once: the stronger one. */
function dedupeApplied(xs: Applied[]): Applied[] {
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
/** The value of one modifier, with the +1 that a Critical Cast may have added to it (8.2). */
export const amount = (a: Applied): number => (a.m.v ? Number(a.m.v(a.c)) || 0 : a.m.raw === undefined ? 1 : 0) + (a.en.inst?.v ? a.en.inst.v[`+${a.m.q}`] ?? 0 : 0);

export interface Part { n: number; why: string; ent: string }
/** Adds up a numeric key, with the item stacking rules of 7.4. */
export function sum(s: State, q: QKey, id: Uid, c: QCtx = {}, parts?: Part[]): number {
  const xs = mods(s, q, id, c);
  if (!xs.length) return 0;
  let total = 0, hi = 0, lo = 0, eq = 0, hiP: Part | null = null, loP: Part | null = null;
  for (const a of xs) {
    const n = amount(a);
    if (!n) continue;
    const p = { n, why: a.en.r.name, ent: a.en.r.ent };
    if (!a.en.item || a.m.stack === 'none') { total += n; parts?.push(p); } else if (q === 'av' && a.en.item === 1) { eq += n; parts?.push(p); } else if (n > 0) { if (n > hi) { hi = n; hiP = p; } } else if (n < lo) { lo = n; loP = p; }
  }
  if (q === 'av') { if (hi > eq) { total += hi; if (hiP) parts?.push(hiP); } else total += eq; } else { total += hi + eq; if (hiP) parts?.push(hiP); }
  if (loP) parts?.push(loP);
  return total + lo;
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
export function named(s: State, q: QKey, id: Uid, name: string, c: QCtx = {}): boolean {
  for (const a of mods(s, q, id, c)) { const v = NAMED.has(q) ? String(a.m.raw ?? a.m.type ?? '') : a.m.type; if (v === undefined || v === '' || v === 'all' || v === name || v.split(' ').includes(name)) return true; }
  return false;
}
export function best(s: State, q: QKey, id: Uid, pick: 'min' | 'max', c: QCtx = {}): number | null {
  let r: number | null = null;
  for (const a of mods(s, q, id, c)) { const n = amount(a); if (r === null || (pick === 'min' ? n < r : n > r)) r = n; }
  return r;
}
/** Marks limited modifiers as used. */
export function spend(s: State, xs: Applied[]): void {
  for (const a of xs) if (a.m.once && a.c.self >= 0) s.units[a.c.self].used[usedKey(a.m.once, a.m.path)] = 1;
}

/** Every trigger waiting for a hook, with its holder. */
export function hooks(s: State, h: Hook): HookRef[] {
  const x = ix(s);
  if (!x.hooks) {
    const m = (x.hooks = new Map());
    const add = (en: Entry, r: CRule, aura?: CAura): void => { for (const t of r.on) { let l = m.get(t.at); if (!l) m.set(t.at, (l = [])); l.push({ t, en, aura }); } };
    for (const u of s.units) if (u.at !== 'dead' && u.at !== 'gone' && u.at !== 'reserve') for (const en of entries(s, u.id)) { add(en, en.r); for (const a of en.r.aura) add(en, a.rule, a); }
    for (const en of globals(s)) add(en, en.r);
    for (const en of zoneEntries(s)) add(en, en.r);
  }
  return x.hooks!.get(h) ?? [];
}
export const auraHas = (s: State, ref: { aura?: CAura; en: Entry }, u: Unit): boolean => !ref.aura || auraReaches(s, { a: ref.aura, en: ref.en }, u);
export { relates };

/* -------------------------------------------------- facts about combatants */

export const hasCond = (u: Unit, c: CondName): boolean => { for (let i = 0; i < u.cond.length; i++) if (u.cond[i].c === c) return true; return false; };
export const isKo = (u: Unit): boolean => u.hp <= 0 && u.kind === 'hero';
/** On the board and able to be part of the fight. */
export const inPlay = (u: Unit): boolean => u.at === 'in';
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
  lvl: (c, u) => c.s.units[u].lvl, wounds: (c, u) => c.s.units[u].wounds, sz: (c, u) => c.s.units[u].sz,
  STR: (c, u) => ability(c.s, c.s.units[u], 'STR'), DEX: (c, u) => ability(c.s, c.s.units[u], 'DEX'), INT: (c, u) => ability(c.s, c.s.units[u], 'INT'), SPI: (c, u) => ability(c.s, c.s.units[u], 'SPI'),
  hero: (c, u) => c.s.units[u].kind === 'hero', hireling: (c, u) => c.s.units[u].kind === 'hireling', summon: (c, u) => c.s.units[u].kind === 'summon', companion: (c, u) => c.s.units[u].kind === 'companion',
  monster: (c, u) => c.s.units[u].kind === 'monster', npc: (c, u) => c.s.units[u].kind === 'npc', boss: (c, u) => !!c.s.units[u].mon?.boss,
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
  z: (c, u) => c.s.units[u].z, inPlay: (c, u) => c.s.units[u].at === 'in', id: (_c, u) => u,
} satisfies typeof VOC.member);
Object.assign(VOC.atk, {
  melee: (c) => c.src!.melee, ranged: (c) => c.src!.ranged, thrown: (c) => !!c.src!.thrown, weapon: (c) => c.src!.k === 'attack' && !c.src!.v?.natural,
  attack: (c) => c.src!.k === 'attack', power: (c) => c.src!.k === 'power', scroll: (c) => c.src!.k === 'scroll', ability: (c) => c.src!.k === 'ability', item: (c) => c.src!.k === 'item', hazard: (c) => c.src!.k === 'hazard',
  spell: (c) => c.src!.k === 'power' && c.src!.trad === 'arcane', area: (c) => c.src!.area, harmful: (c) => c.src!.harmful, damaging: (c) => c.src!.damaging,
  type: (c) => c.src!.types[0] ?? '', tier: (c) => c.src!.tier ?? 0, trad: (c) => c.src!.trad ?? '', crit: (c) => !!c.src!.crit, tm: (c) => !!c.src!.tm,
  nth: (c) => Number(c.src!.v?.nth ?? 0), reflex: (c) => !!c.src!.v?.reflex, reaction: (c) => !!c.src!.viaReaction, unarmed: (c) => !!c.src!.v?.unarmed, light: (c) => !!c.src!.v?.light,
  total: (c) => Number(c.src!.v?.total ?? 0), base: (c) => Number(c.src!.v?.base ?? 0), dealt: (c) => (c.tgt >= 0 ? c.src!.dealt[c.tgt] ?? 0 : Object.values(c.src!.dealt).reduce((a, b) => a + b, 0)),
  targets: (c) => c.src!.tg.length, ent: (c) => c.src!.ent, primary: (c) => !!c.src!.v?.primary, offhand: (c) => !!c.src!.v?.offhand, twoHands: (c) => !!c.src!.v?.two,
  twoHanded: (c) => !!c.src!.v?.twoHanded, ab: (c) => c.src!.v?.ab ?? '',
  at: ((c: ECtx, u: number) => c.src!.tg.includes(u)) as never, dealtTo: ((c: ECtx, u: number) => c.src!.dealt[u] ?? 0) as never, parriedBy: ((c: ECtx, u: number) => ((c.src!.v?.parriedBy as number[] | undefined) ?? []).includes(u)) as never,
  reacts: ((c: ECtx, id: string) => c.src!.rx.filter((d) => d.r === id || C.reacts.get(d.r)?.rule.ent === id).length) as never,
  physical: (c) => c.src!.types.some((t) => t === 'blunt' || t === 'piercing' || t === 'slashing'), hasType: ((c: ECtx, t: string) => c.src!.types.includes(t as never)) as never,
  trait: ((c: ECtx, t: string) => ((c.src!.v?.traits as string[]) ?? []).includes(t)) as never, metal: (c) => !!c.src!.v?.metal, magical: (c) => !!c.src!.v?.magical, free: (c) => !!c.src!.v?.free, dodged: (c) => (c.tgt >= 0 ? c.src!.dodged[c.tgt] === 1 : false),
  blocked: (c) => c.src!.rx.some((d) => d.k === 'block' && d.for === c.self), parried: (c) => c.src!.rx.some((d) => d.k === 'parry' && d.for === c.self),
  hiddenAtStart: (c) => !!c.src!.v?.hid, moved: (c) => Number(c.src!.v?.moved ?? 0),
} satisfies typeof VOC.atk);
Object.assign(VOC.constant, {
  apl: (c) => c.s.apl, size: (c) => c.s.opts.size, round: (c) => c.s.round, amount: (c) => Number(c.e?.n ?? 0), kind: (c) => c.e?.kind ?? '', ab: (c) => c.e?.ab ?? '', against: (c) => c.e?.against ?? '', cname: (c) => c.e?.c ?? '', dtype: (c) => c.e?.type ?? '', result: (c) => c.e?.r ?? 0, inches: (c) => Number(c.e?.d ?? 0),
  emp: (c) => Number(c.names?.emp ?? 0), scale: (c) => Number(c.s.scen.bossScale ?? c.s.opts.size), pve: (c) => c.s.opts.mode === 'pve', dark: (c) => c.s.map.dark,
} satisfies typeof VOC.constant);
Object.assign(VOC.fn, {
  min: { args: [2, 6], run: (_c, ...a) => Math.min(...a) }, max: { args: [2, 6], run: (_c, ...a) => Math.max(...a) },
  floor: { args: 1, run: (_c, a) => Math.floor(a) }, half: { args: 1, run: (_c, a) => Math.floor(a / 2) }, ceil: { args: 2, run: (_c, a, b) => Math.ceil(a / b) }, abs: { args: 1, run: (_c, a) => Math.abs(a) },
  ally: { args: 2, run: (c, a, b) => a !== b && a >= 0 && b >= 0 && allied(c.s, c.s.units[a], c.s.units[b]) },
  allyOrSelf: { args: 2, run: (c, a, b) => a >= 0 && b >= 0 && allied(c.s, c.s.units[a], c.s.units[b]) },
  enemy: { args: 2, run: (c, a, b) => a >= 0 && b >= 0 && !allied(c.s, c.s.units[a], c.s.units[b]) },
  same: { args: 2, run: (_c, a, b) => a === b },
  has: { args: 2, run: (c, u, r) => u >= 0 && hasRule(c.s, u, r) },
  cond: { args: 2, run: (c, u, n) => u >= 0 && hasCond(c.s.units[u], n) },
  v: { args: [1, 2], run: (c, n, d) => c.v?.[n] ?? (c.names?.[n] as number) ?? d ?? 0 },
  n: { args: [1, 2], run: (c, n, d) => (typeof c.names?.[n] === 'number' ? c.names[n] : Array.isArray(c.names?.[n]) ? (c.names![n] as unknown[]).length : d ?? 0) },
  e: { args: 1, run: (c, k) => c.e?.[k] ?? 0 },
  in: { args: 2, run: (_c, l, u) => (Array.isArray(l) ? l.includes(u) : l === u && u >= 0) },
  first: { args: [1, 2], run: (c, scope, key) => !(c.self >= 0 && c.s.units[c.self].used[`${scope}:${key ?? c.src?.ent ?? ''}`]) },
  climate: { args: 1, run: (c, k) => c.s.map.climate === k },
  scen: { args: [1, 2], run: (c, k, d) => c.s.scen[k] ?? d ?? 0 },
  damagedBy: { args: 2, run: (c, a, b) => (c.s.damage[`${b}>${a}`] ?? 0) },
  pick: { args: 1, run: (c, k) => (c.src?.v?.opts as string[] | undefined)?.includes(k) ?? false },
  fn: { args: [1, 6], run: (c, k, ...a) => { const f = C.customFns[k]; if (!f) throw new Error(`No custom function "${k}"`); return f(c, ...a); } },
} satisfies typeof VOC.fn);
export { compile, num };
export type { ECtx };
