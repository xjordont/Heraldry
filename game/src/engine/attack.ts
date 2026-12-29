// Weapon and natural attacks (5.2), and the damage of Powers, hazards, and everything else that rolls dice against combatants.
import { AIMS, C, ROLLS } from './content.ts';
import { PHYSICAL } from './types.ts';
import { defOps, take, type G } from './core.ts';
import { D, type Term } from './data.ts';
import { aim, choosing, closeSrc, ctx, ectx, isSpared, listens, lucky, luckAdv, makeSrc, openSrc, payable, settle, SWAP, waiting, type CheckArgs, type CheckResult } from './flow.ts';
import { calmed, fixed, LEAVE, type DmgArgs, type DmgResult } from './hp.ts';
import { mockSrc } from './odds.ts';
import { compile, type ECtx } from './expr.ts';
import { allied, amount, asks, best, entries, flag, hasCond, ignores, inPlay, ledger, lurking, mark, mods, span, spend, spentTrig, sum, tidy, touch, type Led } from './query.ts';
import { apart, buildRoll, pool, rollNumber, terms, type Rolled, type RollSpec } from './roll.ts';
import { abilityMod, addCond, attach, attacksOf, cut, detach, endCond, facts, firedNat, FLEW, granted, hasTrait, helpless, human, isEnemy, isFoe, isOffhand, profile, reachOf, ready, swimming, heldAs, touchUsed, until, WIELDS, type Prof } from './unit.ts';
import { coatedAs, coatOpts, cond, pastBlind, UNARMED, uncoat } from './unit.ts';
import { adj, covered, dist, higherThan, ignoresInvisible, reaches, unseen, view } from './space.ts';
import { AUTO, WAYS } from './target.ts';
import type { Choice, DmgType, Src, State, Uid, Unit } from './types.ts';

export type How = 'melee' | 'ranged' | 'thrown';
export interface AtkDecl { w: number; w2?: number; nat?: string; how: How; t: Uid[]; sweep?: boolean; two?: boolean }
export interface AtkArgs extends AtkDecl {
  u: Uid;
  /** Rolls with Disadvantage or Advantage by the rule that grants it. */
  dis?: string[];
  adv?: string[];
  /** Reflex Attack. */
  reflex?: 1;
  /** Granted by a Reaction: outside the Multiple Attacks chain. */
  via?: 1;
  /** A free attack (3405): it creates no other free attack, unless Cleave made it. It counts in the chain by default. */
  free?: 1;
  /** Granted by a rule, so that it had no button, whatever was paid for it. */
  granted?: 1;
  noChain?: 1;
  cleave?: 1;
  /** Began after the attacker's own activation was cut short, so that does not stop it. */
  late?: 1;
  /** Does not add STR or DEX. */
  noAb?: 1;
  /** Against an ally too (8977). */
  any?: 1;
  /** Rule that applies to this attack only. */
  rule?: string;
  ruleV?: Record<string, number>;
  opts?: string[];
  /** Range allowed by the rule that grants it, in inches. */
  range?: number;
  /** Targets whose choice is fixed by a rule skip nothing else. */
  ent?: string;
}

/** How this weapon of the attack is used: of two that attack at range together, one that shoots nothing is thrown (D-342). */
export const howOf = (u: Unit, a: Pick<AtkDecl, 'w2' | 'how'>, w: number): How => (a.w2 !== undefined && a.how === 'ranged' && w >= 0 && !D.weapon(u.items[u.weapons[w].i])?.traits.includes('ranged') ? 'thrown' : a.how);
/** Range in half inches of a ranged or thrown attack. */
export function rangeOf(s: State, u: Unit, p: Prof): number {
  const src = { weapon: p.weapon, nat: p.nat, ranged: true, thrown: p.thrown, k: 'attack', ent: p.ent, v: { traits: p.traits, tags: C.rules.get(p.ent)?.spec.tags } } as unknown as Src;
  let r = p.range;
  const set = best(s, 'rangeSet', u.id, 'max', { src });
  if (set !== null) r = Math.max(r, set);
  r = span(s, 'range', u.id, r, { src, e: { kind: 'attack' } });
  const cap = best(s, 'rangeMax', u.id, 'min', { src });
  if (cap !== null) r = Math.min(r, cap);
  return Math.max(0, r) * 2;
}

/** Why this combatant cannot make that attack at all, whoever the target is, or null. */
export function weaponNo(s: State, u: Unit, a: AtkDecl & { via?: 1 }): string | null {
  if (u.at !== 'in') return 'Not on the board.';
  if (helpless(s, u)) return 'Cannot attack now.';
  if (mods(s, 'noAttack', u.id, { e: { how: a.how } }).some((x) => !x.m.aimed && (x.m.v === null || amount(x)))) return 'A rule prevents attacks.';
  if (!a.nat) { const r = ready(u, a.w, howOf(u, a, a.w)); if (r) return r; } else if (a.how === 'ranged' && firedNat(u).includes(a.nat)) return 'It must be reloaded.';
  if (a.w2 !== undefined) {
    const r = ready(u, a.w2, howOf(u, a, a.w2));
    if (r) return r;
    if (!hasTrait(profile(s, u, a.w, undefined, howOf(u, a, a.w)), 'light') || !hasTrait(profile(s, u, a.w2, undefined, howOf(u, a, a.w2)), 'light')) return 'Both weapons must be Light.';
  }
  const p = profile(s, u, a.w, a.nat, howOf(u, a, a.w));
  if (p.melee ? p.reach <= 0 : p.range <= 0) return a.how === 'melee' ? 'It cannot be used in melee.' : 'It cannot be used at range.';
  if (!a.via && u.acting) { const m = best(s, 'attackMax', u.id, 'min'); if (m !== null && (u.used['act:attacks'] ?? 0) >= m) return `No more than ${m} weapon attack${m === 1 ? '' : 's'} in an activation.`; }
  return null;
}
/** Rules that may speak for some attacks only, and are asked before one is declared. */
const PICKY = ['ignoreCover', 'sightFree', 'cover', 'noCover', 'seeHidden', 'seeInvisible', 'untargetable', 'noAttack'] as const;
/** What they are told about it, or null while there is no such rule. */
const aimed = (s: State, u: Unit, a: AtkDecl, t: Uid, w: number): Src | null => (PICKY.some((q) => asks(s, q)) ? mockSrc(s, u, { ...a, t: [t] }, w, { via: true }) : null);
/** What an attack sees of its target, with the rules for this attack. For lists and previews. */
export const aimView = (s: State, u: Unit, t: Unit, a: AtkDecl): ReturnType<typeof view> => {
  const src = aimed(s, u, a, t.id, a.w), v = view(s, u, t, rangeOf(s, u, profile(s, u, a.w, a.nat, howOf(u, a, a.w))), false, src);
  return v.ok ? v : view(s, u, t, 999, false, src);
};
/** Why `t` is not a legal target for it, or null. */
export function targetNo(s: State, u: Unit, t: Unit, a: AtkDecl & { range?: number; any?: 1 }): string | null {
  if (t.at !== 'in') return 'It is not on the board.';
  if (!a.any && !isFoe(s, u, t)) return 'It is not an enemy.';
  if (t.x?.inert) return 'It cannot be attacked.';
  const src = aimed(s, u, a, t.id, a.w), hid = unseen(s, u, t, src, { what: 'attack' });
  if (hid) return hid;
  if (flag(s, 'noAttack', u.id, { src, tgt: t.id, e: { how: a.how } })) return 'A rule prevents that attack.';
  for (const w of a.w2 === undefined ? [a.w] : [a.w, a.w2]) {
    const p = profile(s, u, w, a.nat, howOf(u, a, w));
    if (p.melee) { if (!reaches(s, u, t, reachOf(s, u, p))) return 'Out of reach.'; } else { const v = view(s, u, t, a.range === undefined ? rangeOf(s, u, p) : a.range * 2, false, w === a.w ? src : aimed(s, u, a, t.id, w)); if (!v.ok) return v.why; }
  }
  return null;
}
export function attackNo(s: State, u: Unit, a: AtkArgs | (AtkDecl & { u?: Uid; via?: 1; range?: number; any?: 1 })): string | null {
  const no = weaponNo(s, u, a);
  if (no) return no;
  if (!a.t.length) return 'No target.';
  if (a.t.length > 1 && !a.sweep) return 'One target only.';
  if (a.sweep) {
    if (a.how !== 'melee' || !hasTrait(profile(s, u, a.w, a.nat, 'melee'), 'sweep')) return 'It has no Sweep.';
    if (a.t.some((t) => flag(s, 'custom', t, { by: u.id, tgt: u.id, e: { k: 'noSweep' } }))) return 'Sweep cannot be used there.';
  }
  for (const t of a.t) { const n = targetNo(s, u, s.units[t], a); if (n) return n; }
  return null;
}

/** All enemies within the melee distance of the weapon: whom a Sweep strikes (3595). */
export const sweepAll = (s: State, u: Unit, d: Omit<AtkDecl, 't'>): Uid[] => s.units.filter((t) => t.at === 'in' && !t.still && !targetNo(s, u, t, { ...d, t: [t.id], sweep: true })).map((t) => t.id);

/** Writes on the Source what the rules may ask about this attack with this weapon. */
function describe(s: State, src: Src, u: Unit, p: Prof, a: AtkArgs): void {
  src.ent = p.ent; src.name = p.name;
  src.weapon = p.weapon >= 0 ? p.weapon : undefined; src.nat = p.nat;
  if (src.weapon === undefined) delete src.weapon;
  if (src.nat === undefined) delete src.nat;
  src.melee = p.melee; src.ranged = p.ranged; if (p.thrown) src.thrown = true;
  Object.assign((src.v ??= {}), facts(s, u, p, a.w2 !== undefined));
  src.types = printed(p, src.v!.dtype as DmgType | undefined);
}
/** The types of the weapon's own damage, before any rule changes them. What rules ask while the dice are gathered. */
const printed = (p: Prof, choice?: DmgType): DmgType[] => { const own = p.dice[0]?.type; return [...new Set([...p.dice, ...p.flat].map((t) => (choice && t.type === own ? choice : t.type)))]; };
/** Every type of damage that the attack may deal, as the rules stand now. The Source ends up described by the first weapon. */
function kinds(s: State, u: Unit, a: AtkArgs, src: Src): DmgType[] {
  const out = new Set<DmgType>(), name = src.name;
  for (const w of a.w2 === undefined ? [a.w] : [a.w, a.w2]) { describe(s, src, u, profile(s, u, w, a.nat, howOf(u, a, w), a.two), a); for (const t of typesOf(s, attackRoll(s, u, a, src, w), src)) out.add(t); }
  if (a.w2 !== undefined) { describe(s, src, u, profile(s, u, a.w, a.nat, howOf(u, a, a.w), a.two), a); src.name = name; }
  for (const l of Object.values((src.v!.extra ?? {}) as Record<number, { type: DmgType }[]>)) for (const x of l) out.add(x.type);
  return [...out];
}
/** A choice that a rule offers at the declaration of this attack (RuleSpec.atkOpts), and where its limit is counted. */
export interface AtkOpt { id: string; label: string; ent: string; led?: Led; path: string }
export function atkOpts(s: State, u: Unit, a: AtkDecl & { opts?: string[]; via?: 1 }): AtkOpt[] {
  const out: AtkOpt[] = [];
  for (const en of entries(s, u.id)) for (const o of en.r.opts ?? []) {
    if (out.some((x) => x.id === o.id)) continue;
    const ws = (a.w2 === undefined ? [a.w] : [a.w, a.w2]).filter((w) => (en.nat ? en.nat === a.nat : en.wi < 0 || en.wi === w));
    const c = (w: number): ECtx => ({ s, self: u.id, tgt: a.t.length === 1 ? a.t[0] : -1, by: -1, own: en.own, it: -1, src: mockSrc(s, u, a, w, { via: !!a.via }), v: en.inst?.v });
    if (!ws.length || (o.if && !ws.some((w) => o.if!(c(w))))) continue;
    const led = o.limit ? ledger(o.limit, o.path, null, en, u.id, c(ws[0])) : undefined;
    if (led && spentTrig(s, led, null, o.path)) continue;
    out.push({ id: o.id, label: o.label, ent: en.r.ent, path: o.path, ...(led ? { led } : {}) });
  }
  return out;
}
/** What a rule asks of the weapon of an attack that nobody has declared yet: op `attack` with `with`, and TargetSpec.attack. */
export const fits = (s: State, u: Unit, k: { w: number; nat?: string; how: How }, t: Uid, f: (c: ECtx) => any, own = u.id): boolean => !!f({ s, self: u.id, tgt: t, by: -1, own, it: -1, src: mockSrc(s, u, { ...k, t: t >= 0 ? [t] : [] }, k.w, { via: true }) });
/** The ways to attack that a rule grants: op `attack`, and TargetSpec.attack. */
export const waysOf = (s: State, u: Unit, o: { nat?: string; how?: string; with?: string }, t: Uid, own = u.id): ReturnType<typeof attacksOf> => attacksOf(s, u).filter((k) => granted(o, k) && (!o.with || fits(s, u, k, t, compile(o.with), own)));
WAYS.no = (s, u, t, o, own) => {
  let why = 'No weapon in hand can make that attack.';
  for (const k of waysOf(s, u, o, t.id, own)) { const no = attackNo(s, u, { w: k.w, nat: k.nat, how: k.how, t: [t.id] }); if (!no) return null; why = no; }
  return why;
};
WIELDS.ways = waysOf;
/** One of them thrown and the other shot: both are ranged attacks (D-342). */
const mixed = (l: ReturnType<typeof attacksOf>): { how: How; two: ReturnType<typeof attacksOf> }[] => { const a = l.find((k) => k.how === 'ranged'), b = l.find((k) => k.how === 'thrown' && k.w !== a?.w); return a && b ? [{ how: 'ranged', two: [a, b] }] : []; };
/** Two Light weapons in hand that can attack together (3590, D-342), and how: both of them in melee, or both at range, thrown or shot. */
export function pairsOf(s: State, u: Unit): { how: How; two: ReturnType<typeof attacksOf> }[] {
  if (u.weapons.length !== 2) return [];
  const l = attacksOf(s, u).filter((k) => k.w >= 0 && hasTrait(k.p, 'light'));
  return (['melee', 'thrown', 'ranged'] as const).map((how) => ({ how, two: l.filter((k) => k.how === how) })).filter((x) => x.two.length === 2).concat(mixed(l));
}
/** Does a rule that speaks for this weapon, or for its wielder, say so? */
const says = (s: State, u: Unit, w: number, k: string): boolean => mods(s, 'custom', u.id, { src: { k: 'attack', by: u.id, weapon: w, ent: u.weapons[w]?.w ?? '', types: [], v: {} } as unknown as Src, e: { k } }).some((m) => (m.en.wi < 0 || m.en.wi === w) && (m.m.v === null || !!amount(m)));
export const typesOf = (s: State, sp: RollSpec, src: Src): DmgType[] => { const p = pool(s, sp, src); const out: DmgType[] = []; for (const x of [...p.base, ...p.flat, ...p.bonus]) if (!out.includes(x.type)) out.push(x.type); return out; };

/** Does the user of a Source gain from Hidden against all of these (1898)? One roll for several is one benefit, and a target that refuses it (8436) refuses it for the roll. */
export const hides = (s: State, u: Unit, src: Src, tg: readonly Uid[]): boolean => !!src.v?.hid && !tg.some((t) => t !== u.id && flag(s, 'noHiddenAdv', t, { src, by: u.id, tgt: u.id }));
/** Agile counts the attacks made with a weapon and with others from the same entry (3582, Q18). An attack with two of them is one. */
export const withEntry = (u: Unit, a: { w: number; w2?: number }): void => { for (const e of new Set([a.w, a.w2 ?? -1].filter((w) => w >= 0).map((w) => u.weapons[w]?.w))) touchUsed(u, `act:with:${e}`); };
/** The damage roll of an attack as the rules stand now (5.2 step 3, 2.4.1). */
export function attackRoll(s: State, u: Unit, a: AtkArgs, src: Src, w: number): RollSpec {
  const p = profile(s, u, w, a.nat, howOf(u, a, w), a.two);
  const one = a.t.length === 1 ? s.units[a.t[0]] : null;
  const adv = [...(a.adv ?? [])], dis = [...(a.dis ?? [])];
  const nth = Number(src.v?.nth ?? 0);
  if (nth >= 2) {
    // An attack that is only looked at has not been counted yet.
    const agile = hasTrait(p, 'agile') && !a.nat && (u.used[`act:with:${u.weapons[w]?.w}`] ?? 0) + (src.id < 0 ? 1 : 0) === 2;
    if (!agile && !flag(s, 'noChain', u.id, { src, tgt: one?.id })) dis.push('Multiple Attacks');
  }
  if (a.reflex && !flag(s, 'custom', u.id, { src, tgt: one?.id, e: { k: 'reflexPlain' } })) dis.push('Reflex Attack');
  if (a.sweep) dis.push('Sweep');
  if (u.mon?.shakenRoll) dis.push('Shaken');
  if (hides(s, u, src, a.t)) adv.push('Hidden');
  if (hasCond(u, 'blinded') && !(a.t.length ? a.t.every((t) => pastBlind(s, u, 'dis', t)) : pastBlind(s, u, 'dis'))) dis.push('Blinded');
  if (hasCond(u, 'weakened')) dis.push('Weakened');
  if (swimming(s, u) && best(s, 'swim', u.id, 'max') === null && !ignores(s, u.id, 'water')) dis.push('Deep Water');
  // What helps a shared roll must hold for every target, and what hinders it, Cover too, for any of them (744, R-16, Q2).
  const tg = a.t.map((x) => s.units[x]), all = (is: (x: Unit) => boolean): boolean => tg.length > 0 && tg.every(is);
  if (all((x) => higherThan(u, x))) adv.push('higher elevation');
  if (p.melee) { if (all((x) => hasCond(x, 'prone'))) adv.push('Prone target'); } else if (tg.some((x) => hasCond(x, 'prone') && dist(s, u, x) > 4)) dis.push('Prone target');
  if (tg.some((x) => hasCond(x, 'invisible') && !ignoresInvisible(s, u, x, src))) dis.push('Invisible target');
  if (tg.length) {
    if (tg.some((x) => cond(u, 'frightened')?.of === x.id)) dis.push('Frightened');
    if (p.ranged && covered(s, u, a.t, a.range === undefined ? rangeOf(s, u, p) : a.range * 2, src)) dis.push('Cover');
  }
  const type = p.dice[0]?.type ?? p.flat[0]?.type ?? 'blunt';
  const flat = p.flat.map((f) => ({ ...f }));
  // A weapon whose Damage is "-" deals none, so nothing is added to it (3690).
  const deals = p.dice.length > 0 || p.flat.length > 0;
  if (p.plus && deals) flat.push({ n: p.plus, type, why: `Enchanted +${p.plus}` });
  if (p.ab && !a.noAb && deals) {
    const n = p.ab === 'best' ? Math.max(abilityMod(s, u, 'STR'), abilityMod(s, u, 'DEX')) : abilityMod(s, u, p.ab);
    if (n) flat.push({ n, type, why: p.ab === 'best' ? (abilityMod(s, u, 'STR') >= abilityMod(s, u, 'DEX') ? 'STR' : 'DEX') : p.ab });
  }
  const choice = src.v?.dtype as DmgType | undefined;
  const base: Term[] = p.dice.map((d, i) => (i === 0 && choice ? { ...d, type: choice } : { ...d }));
  if (choice) for (const f of flat) if (f.type === type) f.type = choice;
  const mw = hasTrait(p, 'masterwork') || p.quals.includes('qual.w.masterwork'), fine = `round:masterwork:${heldAs(u, w)}`;
  return { u: u.id, sid: src.id, tgt: one ? one.id : -1, ...(one ? {} : { tgs: [...a.t] }), base, flat, adv, dis, traits: p.traits, why: p.name, ...(p.one || a.sweep || (p.offhand && a.w2 === undefined && !flag(s, 'custom', u.id, { src, e: { k: 'offhandDice' } })) ? { one: true } : {}), ...(mw && !u.used[fine] ? { master: fine } : {}) };
}

SWAP.attack = (g, v: AtkArgs, _from, to) => !targetNo(g.s, g.s.units[v.u], g.s.units[to], v);

/** Heroes who may spend Luck on a damage roll: its source, and those it directly affects (2.10). */
const luckFor = (s: State, src: Src, tg: Uid[]): Uid[] => lucky(s, [src.by, ...tg.filter((t) => src.dodged[t] !== 1)]);
const roman = (r: Rolled): string => (r.tm ? 'Total Miss' : `${r.total}${r.crit ? ', Critical Hit' : ''}`);

/** Builds a roll, paying for what it used. A Luck rebuild has every reroll that is still unused: a Masterwork that the first roll did not need, too (1536). */
function build(g: G, src: Src, sp: RollSpec): Rolled {
  const u = sp.u >= 0 ? g.s.units[sp.u] : null;
  // Only a commitment that can still be paid rerolls the 1 (1433). One that no 1 has called on yet may answer a roll rebuilt with Luck.
  const conv = u ? waiting(g, src, 'baseOne', { u: -1 }).filter((i) => src.rx[i].u === u.id && payable(g.s, src, i)) : [];
  const o = buildRoll(g, { ...sp, one1: conv.length > 0 });
  if (o.usedOne) settle(g, src, conv[0]);
  if (o.usedMaster && sp.master && u) u.used[sp.master] = 1;
  (src.v ??= {}).spent = 1;
  SPENT.set(src, o.spend);
  return o.r;
}
/** Limited modifiers that the latest roll used: marked as used once the roll is final. Never outlives one step chain: rebuilt from the pool when missing. */
const SPENT = new WeakMap<Src, ReturnType<typeof buildRoll>['spend']>();
/** RC532 1602: a Total Miss uses up what waits for the next attack or damage roll, and not what waits for a damage instance (`inst`). */
function commitSpend(g: G, src: Src, sp: RollSpec, tm = false): void { const s = g.s, m = s.units[sp.u]?.mon; if (m?.shakenRoll && (src.k === 'attack' || src.k === 'riposte')) m.shakenRoll = false; spend(g, (SPENT.get(src) ?? pool(s, sp, src).spend).filter((x) => !tm || !x.m.inst), src); SPENT.delete(src); }

defOps({
  /** Every target of this attack was rejected: its attacker must choose another legal one, or the attack is lost and its cost with it (1457, 4566, 6000). */
  divert(g, f) {
    const s = g.s, src = g.srcOpt(f.v.sid), a = s.stack.find((x) => x.op === 'attack' && x.v.sid === f.v.sid)?.v as AtkArgs | undefined;
    if (!src || !a) return g.pop();
    if (f.step === 0) {
      const u = s.units[src.by], no = src.v!.no as Uid[], l = s.units.filter((t) => !no.includes(t.id) && (human(u.side) || !t.still) && !targetNo(s, u, t, a)).map((t) => t.id);
      if (!l.length) { src.cancelled = true; return g.pop(); }
      f.step = 1;
      if (human(u.side)) return g.ask(u.side, 'units', u.id, `${src.name}: choose another target`, l.map((t): Choice => ({ id: String(t), label: s.units[t].name, u: t })), { ctx: { sid: src.id } });
      f.v.$ = AUTO.units(g, u, l, 1, src.name).map(String);
      return;
    }
    const t = Number((take(f) as string[])[0]);
    src.tg = [t]; src.aff = [t];
    g.emit('note', { k: 'redirect', src: src.id, u: src.by, to: t });
    g.pop();
    // Whoever guards the new target answers this declaration as well (4566, 6000).
    g.fire('attackDeclared', { u: src.by, tgt: t, src: src.id, e: { how: a.how, n: 1, targets: [t], again: 1 } });
  },
  attack(g, f) {
    const s = g.s, a = f.v as unknown as AtkArgs & Record<string, any>;
    const u = s.units[a.u];
    const src = f.step > 0 && a.sid !== undefined ? g.srcOpt(a.sid) : null;
    /** The activation is over, although the attack began in it. */
    const halted = (): boolean => cut(u) && !a.via && !a.late;
    /** Whoever falls in their own activation still finishes the attack that is being resolved (RC532 1835). What else keeps them from acting, or ends their activation, stops it. */
    const fell = (): boolean => u.acting && u.x?.cut === 1 && !a.via;
    const stopped = (): boolean => !fell() && (helpless(s, u) || halted());
    const lost = (why: string): void => {
      g.emit('note', { k: 'fails', u: u.id, src: a.sid, why }); f.step = 10;
      // Lost before its damage dice: it does not count toward a limited number of attacks (3473). Every loss comes before them.
      if (a.counted) { u.used['act:attacks'] = Math.max(0, (u.used['act:attacks'] ?? 0) - 1); a.counted = 0; }
    };
    switch (f.step) {
      case 0: {
        const no = attackNo(s, u, a);
        if (no) { g.emit('note', { k: 'illegal', u: u.id, why: no }); return g.pop(null); }
        const p = profile(s, u, a.w, a.nat, howOf(u, a, a.w), a.two), p2 = a.w2 === undefined ? null : profile(s, u, a.w2, undefined, howOf(u, a, a.w2));
        const can = [...atkOpts(s, u, a), ...coatOpts(u, a).map((o): AtkOpt => ({ ...o, path: '' }))];
        // An attack that a rule grants has no button of its own: its choices are made here.
        if (can.length && a.opts === undefined && (a.granted || a.free || a.via) && human(u.side)) { f.step = 21; return g.ask(u.side, 'pick', u.id, `${p.name}: use anything with this attack?`, [...can.map((o): Choice => ({ id: o.id, label: o.label })), { id: 'no', label: 'Nothing' }], { max: can.length, ent: can[0].ent }); }
        // 4318, R-90: the coating that this attack uses, if it is not the foremost one.
        if (a.opts?.some((o: string) => o.startsWith('coat:'))) { u.weapons = coatedAs(u, a.opts); touch(s); }
        if (cut(u)) a.late = 1;
        const chained = !a.via && !a.noChain && u.acting && (u.kind === 'hero' || u.kind === 'hireling' || u.kind === 'companion');
        if (chained) u.chain++;
        if (u.acting && !a.via) { u.used['act:attacks'] = (u.used['act:attacks'] ?? 0) + 1; a.counted = 1; withEntry(u, a); }
        const n = openSrc(g, { k: 'attack', by: u.id, ent: p.ent, name: p2 ? `${p.name} and ${p2.name}` : p.name, melee: p.melee, ranged: p.ranged, thrown: p.thrown, tg: [...a.t], aff: [...a.t], viaReaction: !!a.via });
        a.sid = n.id;
        a.ws = p2 ? [a.w, a.w2!] : [a.w];
        n.v = { nth: chained ? u.chain : 0, ...lurking(u), moved: Number(u.x?.moved ?? 0), free: !!a.free, reflex: !!a.reflex, ...(a.opts ? { opts: a.opts } : {}), ...(p.rolled ? { dtype: p.rolled[g.roll(p.rolled.length, `${p.name}: damage type`, { u: u.id, ent: p.ent }) - 1] } : p.choice ? { dtype: (a.opts ?? []).map((o) => o.replace(/^type:/, '')).find((o) => p.choice!.includes(o as DmgType)) ?? p.choice[0] } : {}) };
        if (a.rule) { attach(g, u, a.rule, a.u, { t: 'src', id: n.id }, a.ruleV); n.v.tmp = 1; }
        for (const o of can) if (o.led && a.opts?.includes(o.id)) mark(g, o.led, null, o.path, true);
        describe(s, n, u, p, a);
        const r1 = attackRoll(s, u, a, n, a.w);
        if (p2) n.name = `${p.name} and ${p2.name}`;
        n.damaging = r1.base.length > 0 || r1.flat.length > 0;
        n.types = n.damaging ? kinds(s, u, a, n) : [];
        for (const w of p2 ? [a.w, a.w2!] : [a.w]) if (w >= 0) { const x = u.weapons[w], q = profile(s, u, w, undefined, howOf(u, a, w)); if (howOf(u, a, w) === 'thrown') x.out = (x.out ?? 0) + 1; else if (a.how === 'ranged' && hasTrait(q, 'reload')) { x.spent = true; const it = u.items[x.i]; if (it) it.spent = true; } }
        if (a.nat && a.how === 'ranged' && hasTrait(p, 'reload')) (u.x ??= {}).fired = [...firedNat(u), a.nat];
        g.emit('attack', { u: u.id, tg: [...a.t], src: n.id, how: a.how, name: n.name, ent: p.ent, types: n.types, nth: n.v.nth, sweep: !!a.sweep, reflex: !!a.reflex, free: !!a.free, cleave: !!a.cleave, w: a.w, w2: a.w2, from: u.sq });
        // 7764: a Monster in Still Form that attacks rests no longer. No other free attack wakes the attacker's Group (7618, R-08).
        if (u.group > 0 && asks(s, 'custom') && flag(s, 'custom', u.id, { e: { k: 'stillForm' } })) LEAVE.harmed(g, u, u.id, 'attacks');
        f.step = 1;
        g.fire('attackDeclared', { u: u.id, tgt: a.t[0], src: n.id, e: { how: a.how, n: a.t.length, targets: [...a.t] } });
        return;
      }
      case 21: a.opts = (take(f) as string[]).filter((x) => x !== 'no'); f.step = 0; return;
      case 1:
        f.step = 2;
        if (src!.cancelled) return lost('It is lost.');
        // What answered the declaration may have changed the type of damage, and Block and Parry look at it (2959).
        if (src!.damaging) src!.types = kinds(s, u, a, src!);
        g.push('window', { sid: a.sid, w: 'redirect' });
        return;
      case 2: {
        take(f);
        a.t = [...src!.tg];
        if (src!.cancelled) return lost('It is lost.');
        if (stopped() || !inPlay(u)) return lost('The attacker cannot attack any more.');
        a.t = a.t.filter((t) => !targetNo(s, u, s.units[t], a));
        src!.tg = [...a.t]; src!.aff = [...a.t];
        if (!a.t.length) return lost('No legal target is left.');
        if (aim(g, src!)) return;
        // An attack without a single damage die: a Dodge against it is rolled when it is declared (1641).
        if (src!.damaging && [a.w, a.w2].every((w) => w === undefined || (!profile(s, u, w, a.nat, howOf(u, a, w), a.two).dice.length && !pool(s, attackRoll(s, u, a, src!, w), src!).bonus.length))) src!.flat = true;
        f.step = 3;
        g.push('window', { sid: a.sid, w: 'declare' });
        return;
      }
      case 3: {
        take(f);
        if (src!.cancelled) return lost('It is lost.');
        if (stopped() || !inPlay(u)) return lost('The attacker cannot attack any more.');
        a.t = src!.tg.filter((t) => !targetNo(s, u, s.units[t], a));
        if (!a.t.length) return lost('No legal target is left.');
        src!.tg = [...a.t]; src!.aff = [...a.t];
        if (!src!.damaging) { f.step = 9; a.i = 0; return; }
        f.step = 4; a.k = 0; a.first = true; a.rolls = [];
        // One target of several suffers the poison, chosen before the roll (7.14.1).
        if (a.t.length > 1 && !a.nat && [a.w, a.w2].some((w: number | undefined) => w !== undefined && !!u.weapons[w]?.coat && !!C.rules.get(u.weapons[w].coat!.r)?.venom)) {
          f.step = 20;
          if (human(u.side)) return g.ask(u.side, 'units', u.id, 'Which target does the coating affect?', a.t.map((t: Uid): Choice => ({ id: String(t), label: s.units[t].name, u: t })), { ent: 'rule.7-14-1', ctx: { sid: a.sid } });
          f.v.$ = AUTO.units(g, u, a.t, 1, 'Coating').map(String);
          return;
        }
      }
      // falls through
      case 4: {
        const ws = a.w2 === undefined ? [a.w] : [a.w, a.w2];
        if (a.first && choosing(g, f, u.id, ROLLS, { src: src!, tgt: a.t.length === 1 ? a.t[0] : -1, by: -1 }, src!.name)) return;
        a.rolls = [];
        const types = src!.types, called = src!.name;
        for (const w of ws) { describe(s, src!, u, profile(s, u, w, a.nat, howOf(u, a, w), a.two), a); const sp = attackRoll(s, u, a, src!, w); if (a.lucky) sp.lucky = a.lucky; const r = build(g, src!, sp); a.rolls.push({ w, r, sp }); }
        src!.types = types; src!.name = called;
        for (const x of a.rolls) g.emit('damage.roll', { u: u.id, src: a.sid, w: x.w, name: x.sp.why, dice: x.r.dice, flat: x.r.flat, adv: x.r.adv, dis: x.r.dis, tm: x.r.tm, crit: x.r.crit, by: x.r.by, total: x.r.total, again: !a.first, tg: [...a.t] });
        f.step = 5;
        const who = a.first && !src!.luck ? luckFor(s, src!, a.t) : [];
        a.first = false;
        if (!who.length) { f.v.$ = -1; return; }
        g.push('luck', { who, title: `${src!.name}: ${a.rolls.map((x: any) => roman(x.r)).join(' or ')}`, k: 'damage', r: a.rolls.map((x: any) => x.r), u: u.id, sid: a.sid });
        return;
      }
      case 20: { (src!.v ??= {}).coatOn = Number((take(f) as string[])[0]); f.step = 4; return; }
      case 5: {
        const l = take(f);
        if (typeof l === 'number' && l >= 0) { src!.luck = true; a.lucky = luckAdv(s, l, src!, u.id, 'damage'); f.step = 4; return; }
        f.step = 6;
        if (a.rolls.length < 2) { f.v.$ = ['0']; return; }
        const [x, y] = a.rolls;
        if (!human(u.side)) { f.v.$ = [y.r.total > x.r.total ? '1' : '0']; return; }
        if (x.r.tm && y.r.tm) { f.v.$ = ['0']; return; }
        return g.ask(u.side, 'pick', u.id, 'Two Light weapons: which one counts?', a.rolls.map((z: any, i: number): Choice => ({ id: String(i), label: `${z.sp.why}: ${roman(z.r)}`, data: { by: z.r.by } })), { ent: 'trait.light', ctx: { sid: a.sid } });
      }
      case 6: {
        const pick = a.rolls[Number((take(f) as string[])[0])] as { w: number; r: Rolled; sp: RollSpec };
        describe(s, src!, u, profile(s, u, pick.w, a.nat, howOf(u, a, pick.w), a.two), a);
        // Of two weapons only the chosen one uses anything up.
        if (a.rolls.length > 1) SPENT.delete(src!);
        commitSpend(g, src!, pick.sp, pick.r.tm);
        // Every thrown weapon whose own dice were all 1s is lost, chosen or not (7.7).
        if (u.kind === 'hero') a.lose = (a.rolls as (typeof pick)[]).filter((x) => x.r.tm && x.w >= 0 && howOf(u, a, x.w) === 'thrown').map((x) => x.w).sort((x, y) => y - x);
        a.w = pick.w; a.r = pick.r;
        src!.types = [...new Set<DmgType>([...(pick.r.by.length ? pick.r.by.map((x) => x[0]) : pick.sp.base.map((b) => b.type))])];
        src!.crit = pick.r.crit; src!.tm = pick.r.tm;
        src!.v!.total = pick.r.total; src!.v!.base = pick.r.dice.filter((d) => d.k === 'base' && d.kept).reduce((n, d) => n + d.r, 0); src!.v!.exploded = pick.r.dice.filter((d) => d.k === 'explode').length; src!.v!.burst = pick.r.dice.find((d) => d.k === 'explode')?.type ?? null;
        firstDie(src!, pick.r);
        a.i = 0;
        if (pick.r.tm) {
          g.emit('totalmiss', { u: u.id, tg: [...a.t], src: a.sid });
          f.step = 7;
          g.fire('attackMissed', { u: u.id, tgt: a.t[0], src: a.sid, e: { targets: [...a.t] } });
          return;
        }
        f.step = 8;
        if (pick.r.crit) g.emit('crit', { u: u.id, tg: [...a.t], src: a.sid, type: src!.types[0] });
        rolled(g, src!, u.id, pick.r, a.t);
        return;
      }
      case 7: {
        // Total Miss: no damage, and the attack ends. Graze still costs 2 HP.
        take(f);
        const t = a.t[a.i++];
        if (t === undefined || !(src!.v!.traits as string[]).includes('graze')) { f.step = 10; return; }
        if (s.units[t].at === 'in') g.push('lose', { u: t, n: 2, by: u.id, sid: a.sid, why: 'Graze', ent: 'trait.graze' });
        return;
      }
      case 8: {
        const last = take(f) as DmgResult | null;
        // What follows a hit is settled before the roll goes on to the next target (3595).
        if (last && a.i > 0) { const n = s.stack.length; after(a.t[a.i - 1], last); if (s.stack.length > n) return; }
        const t = a.t[a.i++];
        if (t === undefined) { a.i = 0; f.step = 10; return; }
        if (src!.cancelled) return;
        const plus = extraFor(g, src!, t, a.r, u.id, a.t.length > 1 ? a.t : null);
        g.push('dmg', { u: t, sid: a.sid, by: u.id, r: a.r, ...(a.t.length > 1 ? { tgs: [...a.t] } : {}), ...(plus ? { plus } : {}) } satisfies DmgArgs);
        return;
      }
      case 9: {
        // An attack without damage (Net, Lasso): Dodge resolves when declared, and then the Check decides.
        take(f);
        const t = a.t[a.i++];
        if (t === undefined) { f.step = 10; return; }
        if (src!.dodged[t] === 1) return;
        const p = profile(s, u, a.w, a.nat, howOf(u, a, a.w));
        if (hasTrait(p, 'entangle')) g.push('entangle', { u: u.id, t, sid: a.sid, thrown: howOf(u, a, a.w) === 'thrown' ? a.w : -1 });
        return;
      }
      case 10: {
        take(f);
        f.step = 11;
        if (src) g.fire('attackDone', { u: u.id, tgt: a.t[0] ?? -1, src: a.sid, e: { n: Object.values(src.dealt).reduce((x, y) => x + y, 0), r: src.crit ? 1 : 0, zero: ((src.v?.killed as number[]) ?? []).length, targets: [...a.t] } });
        return;
      }
      case 11: {
        f.step = 12;
        if (!src) return;
        a.out = { sid: a.sid, tm: !!src.tm, crit: !!src.crit, dealt: { ...src.dealt }, killed: [...((src.v?.killed as number[]) ?? [])], dodged: { ...src.dodged }, t: [...a.t], types: [...src.types] };
        // A free attack creates no other one, but Cleave says that its own may (3405, 3583). A Total Miss whose Graze reduces the target to 0 HP counts (3588).
        a.cleaver = (!a.free || !!a.cleave) && src.melee && (src.v?.traits as string[]).includes('cleave') && !a.t.some((t) => flag(s, 'custom', t, { by: u.id, tgt: u.id, e: { k: 'noSweep' } }));
        unhide(g, u, src);
        tidy(g, u.id, AIMS.filter((q) => (src.melee ? !q.startsWith('range') : !q.startsWith('reach'))), { src, tgt: a.t[0] ?? -1, e: { kind: 'attack' } });
        wear(s, u, a.rolls ?? []);
        g.push('srcEnd', { sid: a.sid });
        return;
      }
      case 12: {
        f.step = 13;
        // A weapon that comes back can do everything else at once, but it has been thrown (4797).
        if (!a.nat) for (const w of (a.ws as number[]).filter((x) => howOf(u, a, x) === 'thrown')) { const x = u.weapons[w]; if (x?.out && says(s, u, w, 'returns')) { if (x.out > 1) x.out--; else delete x.out; u.used[FLEW + x.i] = 1; g.emit('item', { u: u.id, k: 'back', e: x.w }); } }
        for (const w of (a.lose as number[] | undefined) ?? []) loseThrown(g, u, w);
        g.push('unseen', {});
        return;
      }
      case 13: {
        take(f);
        // Cleave: a free attack for reducing a target to 0 HP (7.7).
        const killed = (a.out?.killed as number[] | undefined)?.filter((k) => a.t.includes(k)) ?? [];
        if (a.cleaver && killed.length && !helpless(s, u) && !halted() && inPlay(u) && !weaponNo(s, u, { ...a, t: [] } as AtkDecl)) {
          const c = s.units.filter((x) => x.at === 'in' && x.hp > 0 && !killed.includes(x.id) && !flag(s, 'custom', x.id, { by: u.id, tgt: u.id, e: { k: 'noSweep' } }) && !targetNo(s, u, x, { ...a, w2: undefined, t: [x.id] }));
          if (c.length) {
            f.step = 14;
            if (human(u.side)) return g.ask(u.side, 'units', u.id, 'Cleave: attack another target for free?', [...c.map((x): Choice => ({ id: String(x.id), label: x.name, u: x.id })), { id: 'no', label: 'No' }], { ent: 'trait.cleave' });
            f.v.$ = [String(c[g.rd(c.length, 'Cleave target', c.map((x) => x.name))].id)];
            return;
          }
        }
        return g.pop(a.out ?? null);
      }
      default: {
        const p = take(f) as string[] | null;
        const out = a.out;
        if (!Array.isArray(p) || p[0] === 'no') return g.pop(out);
        f.step = 15;
        // Its result replaces nothing: the first attack's own result is what the parent asked for.
        f.op = 'after'; f.v = { out };
        g.push('attack', { u: u.id, w: a.w, nat: a.nat, how: a.how, t: [Number(p[0])], free: 1, cleave: 1, two: a.two, ...(a.via ? { via: 1 } : {}), ...(a.noChain ? { noChain: 1 } : {}) });
        return;
      }
    }

    /** Step 5 of 5.2 for one target: critical effects and riders that need the target to still be there. */
    function after(t: Uid, r: DmgResult): void {
      if (r.dodged) return;
      const x = s.units[t];
      const crit = src!.crit && !(src!.v!.calm as Uid[] | undefined)?.includes(t) && !flag(s, 'defNoCrit', t, { src: src!, tgt: u.id, by: u.id });
      g.fire('attackHit', { u: u.id, tgt: t, src: a.sid, e: { n: r.n, crit: crit ? 1 : 0, zero: r.zero ? 1 : 0, parried: r.parried ? 1 : 0, targets: [...a.t] } });
      // The rider asks for no damage, so a Parry does not stop it (1691).
      if (crit && src!.types[0] === 'blunt' && !r.calm) ((src!.v!.blunt ??= []) as number[]).push(t);
      const traits = src!.v!.traits as string[];
      if (traits.includes('entangle') && x.at === 'in') g.push('entangle', { u: u.id, t, sid: a.sid, thrown: -1 });
      if (crit && traits.includes('heavy') && x.at === 'in' && x.hp > 0) g.push('heavy', { u: u.id, t, sid: a.sid });
    }
  },

  /** Hands an earlier result to the parent once a later frame has finished. */
  after(g, f) { take(f); g.pop(f.v.out); },

  /** Heavy: on a Critical Hit, Push 2" or Prone, or neither (7.7). */
  heavy(g, f) {
    const s = g.s, u = s.units[f.v.u], t = s.units[f.v.t];
    if (f.step === 0) {
      f.step = 1;
      const opts: Choice[] = [{ id: 'push', label: `Push ${t.name} 2"` }, { id: 'prone', label: `Knock ${t.name} Prone` }, { id: 'no', label: 'Neither' }];
      if (human(u.side)) return g.ask(u.side, 'pick', u.id, 'Heavy: the Critical Hit also', opts, { ent: 'trait.heavy', ctx: { sid: f.v.sid, t: t.id } });
      f.v.$ = ['prone'];
      return;
    }
    if (f.step === 2) return g.drop();
    const p = (take(f) as string[])[0], src = g.srcOpt(f.v.sid);
    if (p === 'push') { f.step = 2; g.push('forced', { u: t.id, k: 'push', d: 2, from: u.id, by: u.id, sid: f.v.sid }); return; }
    if (p === 'prone') addCond(g, t, 'prone', { by: u.id, src, ent: 'trait.heavy' });
    g.drop();
  },

  /** Entangle: a DEX Check with Disadvantage (7.7). */
  entangle(g, f) {
    const s = g.s, u = s.units[f.v.u], t = s.units[f.v.t], src = g.srcOpt(f.v.sid);
    if (f.step === 0) { f.step = 1; g.push('check', { u: u.id, ab: 'DEX', kind: 'check', why: 'Entangle', ent: 'trait.entangle', sid: f.v.sid, vs: t.id, dis: ['Entangle'], ...(src && hides(s, u, src, [t.id]) && !src.damaging ? { adv: ['Hidden'] } : {}), against: 'entangle', e: { ent: 'trait.entangle', what: 'attack', ...(src?.weapon !== undefined ? { with: src.weapon, weapon: 1 } : {}) } } satisfies CheckArgs as any); return; }
    const r = take(f) as CheckResult;
    if (r.fumble && f.v.thrown >= 0 && u.kind === 'hero') loseThrown(g, u, f.v.thrown);
    if (r.ok && t.at === 'in') addCond(g, t, 'immobilized', { by: u.id, src, ent: 'trait.entangle', until: until(s, 'ownNextActStart', t.id, u.id) });
    g.drop();
  },

  /**
   * One damage expression of a Power, item, hazard, or rule against its targets. v: { u (user or -1), sid, tg, base, flat, crit?, half?, sep?, noAv? }.
   * Result: { dealt: {uid: n}, crit }.
   */
  harm(g, f) {
    const s = g.s, a = f.v as { u: Uid; sid: number; tg: Uid[]; base: Term[]; flat: { n: number; type: DmgType; why?: string }[]; bonus?: Term[]; adv?: string[]; dis?: string[]; half?: Uid[]; sep?: boolean; noAv?: boolean; plain?: boolean; fixed?: boolean; rider?: boolean; chain?: string[]; why?: string; [k: string]: any };
    const src = g.src(a.sid);
    switch (f.step) {
      case 0: {
        if (!a.rider && a.base[0]) (src.v ??= {}).die = { d: a.base[0].sides, type: a.base[0].type };
        const open = !src.opened.includes('declare') && !src.opened.includes('resolve');
        if (!src.noReact) {
          a.more ??= a.tg.filter((t) => !src.aff.includes(t) && !isSpared(src, t));
          for (const t of a.more as Uid[]) if (!src.aff.includes(t)) src.aff.push(t);
          if (open) for (const x of [...a.base, ...a.flat]) if (!src.types.includes(x.type)) src.types.push(x.type);
          if (aim(g, src)) return;
        }
        const tg = a.tg.filter((t) => !isSpared(src, t));
        a.q = a.sep ? tg.map((t) => [t]) : [tg];
        a.j = 0; a.dealt = {}; f.step = 1;
        // Whom nobody could know of when the window for the whole use was open reacts now, before the dice (4.5).
        if (!src.noReact && (open || a.more.length)) g.push('window', { sid: a.sid, w: 'declare', ...(open ? {} : { only: a.more }) });
        return;
      }
      case 1: {
        take(f);
        const tg = (a.q as Uid[][])[a.j]?.filter((t) => s.units[t].at === 'in' || s.units[t].at === 'swallowed');
        if (!tg || src.cancelled) return g.pop({ dealt: a.dealt, crit: !!a.crit });
        a.now = tg; a.first = true; delete a.lucky;
        if (!tg.length) { a.j++; return; }
        f.step = 2; return;
      }
      case 2: {
        const tg = a.now as Uid[], u = a.u >= 0 ? s.units[a.u] : null;
        if (a.first && u && !a.plain && !a.fixed && choosing(g, f, u.id, ROLLS, { src, tgt: tg.length === 1 ? tg[0] : -1, by: -1 }, src.name)) return;
        const one = tg.length === 1 ? s.units[tg[0]] : null;
        const adv = [...(a.adv ?? [])], dis = [...(a.dis ?? [])];
        const power = src.k === 'power' || src.k === 'scroll' || src.k === 'ability' || src.k === 'item';
        if (power && u) {
          if (hides(s, u, src, tg)) adv.push('Hidden');
          // Weakened hinders the damage roll of a damaging Power as it does that of an attack, and Blinded only that of an attack (R-40, 1992). What another rule adds is no roll of the Power (R-310).
          if ((src.k === 'power' || src.k === 'scroll') && !a.plain && !a.rider && hasCond(u, 'weakened')) dis.push('Weakened');
          // Cover is for Powers and scrolls only: 816 names no other ability or item. A shared roll meets it when one of its targets has it.
          if ((src.k === 'power' || src.k === 'scroll') && !src.area && src.ranged && covered(s, u, one ? tg : tg.filter((t) => src.tg.includes(t)), Number(src.v?.far ?? 999), src)) dis.push('Cover');
        }
        const sp: RollSpec = { u: a.u, sid: a.sid, tgt: one ? one.id : -1, ...(one ? {} : { tgs: [...tg] }), base: a.base, flat: a.flat, bonus: a.bonus, adv, dis, noTm: true, traits: [], why: a.why ?? src.name, ...(a.plain ? { bare: true, noCrit: true } : a.fixed ? { fixed: true, noCrit: true } : {}), ...(a.burst ? { burst: true } : {}), ...(a.ones ? { ones: true } : {}), ...(a.lucky ? { lucky: a.lucky } : {}) };
        const r = a.base.length || a.bonus?.length ? build(g, src, sp) : (() => { const x = buildRoll(g, sp); SPENT.set(src, x.spend); return x.r; })();
        a.r = r; a.sp = sp;
        if (r.dice.length) g.emit('damage.roll', { u: a.u, src: a.sid, name: sp.why, dice: r.dice, flat: r.flat, adv: r.adv, dis: r.dis, tm: false, crit: r.crit, by: r.by, total: r.total, again: !a.first, tg });
        f.step = 3;
        const who = a.first && r.dice.length ? luckFor(s, src, tg) : [];
        a.first = false;
        if (!who.length) { f.v.$ = -1; return; }
        g.push('luck', { who, title: `${sp.why}: ${roman(r)}`, k: 'damage', r: [r], u: a.u, sid: a.sid });
        return;
      }
      case 3: {
        const l = take(f);
        if (typeof l === 'number' && l >= 0) { a.lucky = luckAdv(s, l, src, a.u, 'damage'); f.step = 2; return; }
        commitSpend(g, src, a.sp);
        f.step = 4; a.i = 0;
        // The Source keeps the facts of its own roll.
        if (a.rider) return;
        a.crit = a.crit || a.r.crit;
        src.crit = src.crit || a.r.crit;
        (src.v ??= {}).total = a.r.total; src.v.exploded = a.r.dice.filter((d: { k: string }) => d.k === 'explode').length; src.v.burst = a.r.dice.find((d: { k: string }) => d.k === 'explode')?.type ?? null;
        firstDie(src, a.r);
        for (const [t] of a.r.by) if (!src.types.includes(t)) src.types.push(t);
        if (a.u >= 0) rolled(g, src, a.u, a.r, a.now, a.fixed);
        return;
      }
      default: {
        const last = take(f) as DmgResult | null, tg = a.now as Uid[];
        if (last && a.i > 0) { const t = tg[a.i - 1]; a.dealt[t] = (a.dealt[t] ?? 0) + last.n; if (last.crit && src.types[0] === 'blunt' && !last.dodged && !last.parried && !last.calm) ((src.v!.blunt ??= []) as number[]).push(t); }
        const t = tg[a.i++];
        if (t === undefined) { a.j++; f.step = 1; if (!a.rider) delete src.v!.extra; return; }
        const plus = extraFor(g, src, t, a.r, a.u, a.sp.tgt < 0 ? a.sp.tgs ?? [t] : null, !!a.rider, a.sp);
        g.push('dmg', { u: t, sid: a.sid, by: a.u, r: a.r, ...(a.sp.tgs ? { tgs: a.sp.tgs } : {}), ...(a.half?.includes(t) ? { half: true } : {}), ...(a.noAv ? { noAv: true } : {}), ...(a.plain ? { plain: true } : {}), ...(a.rider ? { rider: true } : {}), ...(a.chain ? { chain: a.chain } : {}), ...(plus ? { plus } : {}) } satisfies DmgArgs);
      }
    }
  },

  /** 5.9: whenever an action, Power, Reaction, or movement finishes, Hidden combatants may be revealed. */
  unseen(g, f) { REVEAL.check(g); f.step = 1; g.drop(); },
});

/** What answers the final roll, before mitigation. A Critical Hit is one only for those whom it does more to than exploding dice (7762). */
function rolled(g: G, src: Src, u: Uid, r: Rolled, tg: Uid[], fixed?: boolean): void {
  const quiet = r.crit ? calmed(g, src, tg, u) : [], hit = quiet.length ? tg.filter((t) => !quiet.includes(t)) : tg;
  g.fire('attackRolled', { u, tgt: tg[0], src: src.id, e: { n: r.total, r: r.crit ? 1 : 0, targets: [...tg], ...(fixed ? { fixed: 1 } : {}) } });
  if (r.crit && hit.length) g.fire('attackCrit', { u, tgt: hit[0], src: src.id, e: { n: r.total, targets: [...hit] } });
}
/** The first base damage die of the roll, for whatever adds another one like it (3078, 7965). */
const firstDie = (src: Src, r: Rolled): void => { const d = r.dice.find((x) => x.k === 'base'); if (d) (src.v ??= {}).die = { d: d.d, type: d.type }; };
/** Set by cond.ts. */
export const REVEAL: { check: (g: G) => void } = { check: () => {} };
/** What is added for this target alone: by the op `extra`, and, when it shares the roll with others, by its own `defDmg` (5552) and by the flat bonuses that hold for it and not for all (RC532 768). */
function extraFor(g: G, src: Src, t: Uid, r: Rolled, by: Uid, shared: readonly Uid[] | null, rider = false, sp?: RollSpec): DmgArgs['plus'] {
  const own = rider ? undefined : (src.v?.extra as Record<number, DmgArgs['plus']> | undefined)?.[t];
  if (!shared) return own;
  const l = [...(asks(g.s, 'defDmg') ? mods(g.s, 'defDmg', t, { src, tgt: by, by }) : []), ...(sp?.bare || r.tm ? [] : apart(g.s, by, src, shared, t).filter((m) => !sp?.fixed || m.m.fixed))];
  if (!l.length) return own;
  spend(g, l, src);
  return [...(own ?? []), ...l.map((m) => ({ type: (m.m.type as DmgType | undefined) ?? r.by[0]?.[0] ?? src.types[0], n: m.m.dice ? rollNumber(g, String(m.m.raw), m.en.r.name, m.c, { u: t, ent: m.en.r.ent }) : amount(m), why: m.en.r.name }))];
}

/** Hidden and Invisible end after the first attack or harmful effect has resolved (5.9). */
/** Hidden and Invisible end with an attack or another harmful effect, unless a rule holds them. */
export function unhide(g: G, u: Unit, src: Src | null = null, how: string = src?.k ?? 'attack'): void {
  if (u.at !== 'in') return;
  const held = (kind: string): boolean => { const l = mods(g.s, 'stayHidden', u.id, { src, tgt: src?.tg[0] ?? -1, e: { kind, how } }); spend(g, l, src); return l.length > 0; };
  if (hasCond(u, 'hidden') && !held('attack')) endCond(g, u, 'hidden', { why: 'attacked' });
  if (hasCond(u, 'invisible') && !held('invisible')) endCond(g, u, 'invisible', { why: 'attacked' });
}

/** What a Trip is made with, for the rules that ask what knocks somebody Prone (4726). It is not an attack. */
export function tripSrc(s: State, u: Unit, w: number): Src {
  const p = profile(s, u, w, w < 0 ? UNARMED : undefined, 'melee');
  return makeSrc({ k: 'rule', by: u.id, ent: 'act.trip', damaging: false, tg: [], ...(w >= 0 ? { weapon: w } : {}), v: facts(s, u, p) as Src['v'] });
}

/** A thrown weapon is gone for good (7.7). */
export function loseThrown(g: G, u: Unit, w: number): void {
  const x = u.weapons[w];
  if (!x) return;
  if (says(g.s, u, w, 'keepThrown')) return;
  const it = u.items[x.i];
  g.emit('item', { u: u.id, k: 'lost', e: x.w, name: it?.name });
  if (x.qty !== undefined) x.qty = Math.max(0, x.qty - 1);
  if (x.out) x.out--;
  if (!it) return;
  it.q = Math.max(0, it.q - 1);
  if (it.q > 0 && x.qty !== 0) return;
  const k = heldAs(u, w);
  LOST.item(g, u, x.i);
  // The others of its kind are still carried, and nothing that happened to the lost one has happened to them.
  if (it.q > 0) { delete it.out; delete it.spent; delete it.coat; delete it.coat2; for (const y of [`round:masterwork:${k}`, FLEW + x.i]) delete u.used[y]; }
}
/** An attack with the weapon has used up one of the few that its coating lasts, unless it was a Total Miss (4197, R-91). */
function wear(s: State, u: Unit, rolls: { w: number; r: Rolled }[]): void {
  for (const { w, r } of rolls) { if (r.tm) continue; const x = u.weapons[w], k = x?.coat; if (k?.uses !== undefined) { x.coat = k.uses > 1 ? { ...k, uses: k.uses - 1 } : uncoat(k); if (k.uses <= 1) touch(s); } }
}
/** Set by battle.ts: takes an item that is gone out of the hands. */
export const LOST: { item: (g: G, u: Unit, i: number) => void } = { item: () => {} };

export { adj, allied, amount, C, closeSrc, ctx, detach, ectx, fixed, isOffhand, listens, mods, terms };
