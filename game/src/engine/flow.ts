// Checks, Luck, Reaction windows, declared Reactions, and triggers: the parts that every attack and Power share.
import { C, CHECKS, nestOf, type CAct, type CReact, type CTrig } from './content.ts';
import { defOps, take, type G, type HookCtx } from './core.ts';
import { D, type PowerProfile } from './data.ts';
import { compile, num, type ECtx } from './expr.ts';
import { near } from './who.ts';
import { whatOf } from './facts.ts';
import { cellsOf } from './geom.ts';
import { ability, asks, auraHas, best, better, flag, globals, hasCond, ignores, hooks, memo, minds, mods, ofPower, oneInstance, quelled, relates, sheltered, spend, sum, why as whyFlag, zoneEntries, entries, type Applied, type Entry, type HookRef, type Part, type QCtx } from './query.ts';
import { amount, ENDS, ledger, mark, offers, paid, price, spentTrig, waive, type Led } from './query.ts';
import { rollNumber } from './roll.ts';
import { calm, moved, named, objOf, OWN_ATTACK, SPACE, touch } from './query.ts';
import { addCond, FORCE, armed, attacksOf, canReact, expire, cond, felled, keepPoison, mute, freeAp, freeNrg, gear, granted, hasTrait, heldAs, helpless, human, isEnemy, ko, loseAp, onBoard, pastBlind, reachOf, ready, sideOrder, spendAp, spendNrg, swimming, touchUsed, WIELDS } from './unit.ts';
import { PHYSICAL, type Ability, type Choice, type CondName, type Cost, type Declared, type Frame, type GroupState, type Hook, type Mild, type Obj, type Side, type Src, type Sq, type SrcKind, type State, type Uid, type Unit, type Window } from './types.ts';

/* ------------------------------------------------------------------ context */

/** Plain context of a program: what ECtx is made from. Lives in frames. */
export interface Ctx { self: Uid; tgt: Uid; by: Uid; own: Uid; it: Uid; src: number; names?: Record<string, any>; v?: Record<string, number>; e?: Record<string, any>; sel?: any[]; ent?: string; emp?: number; opts?: string[]; /** Runs as a Reaction: attacks it grants are outside the chain. */ rx?: 1; /** A recurring or delayed effect: its own Source, which nobody can Dodge (5.5.2). */ rec?: 1; /** Runs once the attack or Power has resolved: its damage is a separate Source (5.4.1). */ late?: 1; /** Runs because something happened, not because its owner chose it (5.4.2). */ ev?: 1; /** The Power or scroll whose granted rule runs this, by the id of its Source (8.2). */ fx?: number; /** The trigger of a zone, an object, or a rule of the battle runs this: which one it is, as nobody holds it. */ key?: string; /** The zone or the granted rule that runs this, while it keeps the die of a Critical Cast. */ inst?: number }
export const ctx = (o: Partial<Ctx>): Ctx => ({ self: -1, tgt: -1, by: -1, own: o.self ?? -1, it: -1, src: -1, ...o });
export const ectx = (g: G, c: Ctx): ECtx => ({ s: g.s, self: c.self, tgt: c.tgt, by: c.by, own: c.own, it: c.it, src: g.srcOpt(c.src), names: c.names, v: c.v, e: c.e, sel: c.sel, ent: c.ent });

/* ------------------------------------------------------------------ sources */

export function makeSrc(o: Partial<Src> & { k: SrcKind; by: Uid; ent: string }): Src {
  return { id: -1, name: C.name(o.ent), side: -1, harmful: true, damaging: true, area: false, melee: false, ranged: false, types: [], tg: [], aff: [], reacted: [], protectedUnits: [], rx: [], pool: {}, dodged: {}, ward: [], opened: [], dealt: {}, ...o } as Src;
}
export function openSrc(g: G, o: Partial<Src> & { k: SrcKind; by: Uid; ent: string }): Src {
  const src = makeSrc(o);
  src.id = g.id();
  const tags = C.powers.get(src.ent)?.spec.tags ?? C.rules.get(src.ent)?.spec.tags;
  if (tags && !src.v?.tags) (src.v ??= {}).tags = [...tags];
  if (src.side === -1 && src.by >= 0) src.side = g.s.units[src.by].side;
  g.s.srcs.push(src);
  g.emit('src.start', { src: src.id, by: src.by, k: src.k, ent: src.ent, name: src.name, tg: [...src.tg], aff: [...src.aff] });
  return src;
}
/** Things that wait until the source has finished: a ranged Reflex Attack, Counter Attack, and the like, by their place in `rx`; a second part of an entry (op `later`); and a trigger with `after`. */
type Late = number | { p: string; c: Ctx; if?: string } | { h: Hook; hc: HookCtx; x: Fired };
export const afterSrc = (src: Src, i: Late): void => { const v = (src.v ??= {}); ((v.after ??= []) as Late[]).push(i); };

/* ------------------------------------------------------------------- checks */

export interface CheckArgs {
  u: Uid;
  ab: Ability | Ability[];
  kind: 'check' | 'dodge' | 'cast' | 'spot' | 'interact' | 'terrain' | 'push' | 'trip' | 'climb' | 'jump' | 'slip' | 'search';
  why: string;
  ent?: string;
  /** Source that calls for it, or -1. */
  sid?: number;
  /** Combatant that it is made against (Frightened, natural 20 Reactions). */
  vs?: Uid;
  /** Heroes besides the roller who would suffer its consequences: they may spend Luck. */
  aff?: Uid[];
  adv?: string[];
  dis?: string[];
  bonus?: { n: number; why: string }[];
  sight?: boolean;
  /** Cap on the roller's own score (Dodge). */
  cap?: number;
  /** Its purpose in one word: 'trip', 'entangle', or what the program gave. */
  against?: string;
  /** The total that passes, if it is not 12. */
  tn?: number;
  /** Optional modifiers that its maker chose to use (Mod.may). */
  may?: string[];
  /** Bought with a Dodge (2839): it is rolled once more when it fails. The name of the rule. */
  twice?: string;
  /** Chaotic Echo (5442): a natural 2 fails, whatever the total, and is no Critical Failure. */
  echo?: boolean;
  /** Facts for modifiers and events (`factsOf` in ops.ts): what, resists, about, ent, trad, tier, rx, okind, ... `with` is the weapon it is made with. */
  e?: Record<string, any>;
}
/** Every fact of a Check, as its modifiers, its events, and its Reaction window see it. */
export const checkFacts = (a: CheckArgs, ab: Ability): Record<string, any> => ({ ab, against: a.against ?? a.kind, kind: a.kind, tn: a.tn ?? 12, ent: a.ent, what: whatOf(a.ent, null), ...a.e });
export interface CheckResult { ok: boolean; nat: number; total: number; crit: boolean; fumble: boolean; auto?: boolean; mon?: boolean; ab?: Ability; /** Failed, but its consequences are ignored (op `pardon`). */ pardon?: 1 }

/** One d20 of a combatant. A rule may have a high one rolled again, and then the lower result counts (14594). */
export function d20(g: G, u: Uid, why: string): number {
  const n = g.d(20, why), top = asks(g.s, 'rerollHigh') ? best(g.s, 'rerollHigh', u, 'min') : null;
  return top !== null && n >= top ? Math.min(n, g.d(20, `${why} (reroll)`)) : n;
}

/** Everything that changes one Check, gathered so that previews can read it too. `lim`: what it uses up, `dice`: bonus dice, `nat`: a fixed result of the d20. */
function checkMods(g: G, a: CheckArgs, ab: Ability, mock?: Src): { n: number; parts: Part[]; adv: string[]; dis: string[]; auto: boolean; lim: Applied[]; dice: Applied[]; nat: number | null; /** The total from which a Casting Check is a Critical Cast, or 0: whatever the die shows. */ crit: number | null } {
  const s = g.s, u = s.units[a.u], parts: Part[] = [], adv = [...(a.adv ?? [])], dis = [...(a.dis ?? [])];
  const src = mock ?? g.srcOpt(a.sid);
  const c = { src, tgt: a.vs ?? -1, by: src?.by ?? a.vs ?? -1, e: checkFacts(a, ab), may: a.may }, lim: Applied[] = [];
  let score = u.ab ? ability(s, u, ab) : 0;
  if (a.cap !== undefined && score > a.cap) score = a.cap;
  parts.push({ n: score, why: ab, ent: '' });
  let n = score;
  if (ab === 'DEX') { const p = gear(s, u).dexPen; if (p) { n += p; parts.push({ n: p, why: 'DEX Pen', ent: 'rule.7-10' }); } }
  // One roll, one sum: what items add to it under different keys does not add up (7.4).
  const keys = a.kind === 'dodge' ? (['check', 'dodge'] as const) : a.kind === 'cast' ? (['check', 'cast'] as const) : (['check'] as const);
  n += sum(s, keys, a.u, c, parts, lim);
  const dice = keys.flatMap((k) => mods(s, k, a.u, c).filter((m) => m.m.dice));
  for (const b of a.bonus ?? []) { n += b.n; parts.push({ n: b.n, why: b.why, ent: '' }); }
  const take2 = (q: 'checkAdv' | 'checkDis' | 'castAdv' | 'castDis', to: string[]): void => { for (const m of mods(s, q, a.u, c)) { to.push(m.en.r.name); lim.push(m); } };
  take2('checkAdv', adv); take2('checkDis', dis);
  if (a.kind === 'cast') {
    take2('castAdv', adv); take2('castDis', dis);
    // What those whom the Power is aimed at, or whom its area includes, make of it (14365).
    if (asks(s, 'castDisOn')) for (const t of new Set([...(src?.tg ?? []), ...(src?.aff ?? a.aff ?? [])])) { const w = whyFlag(s, 'castDisOn', t, { src, tgt: a.u, by: a.u }); if (w && !dis.includes(w)) dis.push(w); }
  }
  if (a.sight && hasCond(u, 'blinded') && !pastBlind(s, u, 'dis', a.vs)) dis.push('Blinded');
  // A Casting Check of a Power that is aimed at the source is made against it (1884, 971, R-277).
  const fear = cond(u, 'frightened')?.of;
  if (fear !== undefined && fear >= 0 && (fear === a.vs || (a.kind === 'cast' && src?.tg.includes(fear)))) dis.push('Frightened');
  if ((ab === 'STR' || ab === 'DEX') && swimming(s, u) && best(s, 'swim', u.id, 'max') === null && !ignores(s, u.id, 'water')) dis.push('Deep Water');
  if (adv.length || dis.length) waive((q) => mods(s, q, a.u, c), adv, dis, lim);
  const auto = mods(s, 'checkAuto', a.u, c).find((m) => m.m.v === null || amount(m));
  if (auto) lim.push(auto);
  return { n, parts: parts.filter((p) => p.n || p.ent === ''), adv, dis, auto: !!auto, lim, dice, nat: best(s, 'checkNat', a.u, 'max', c, lim), crit: a.kind === 'cast' ? mods(s, 'critCast', a.u, c).reduce<number | null>((n, m) => { if (m.m.once) lim.push(m); const x = m.m.v ? amount(m) : 0; return n === null ? x : Math.min(n, x); }, null) : null };
}
/** The ability a combatant would choose when a rule offers several. */
export function pickAbility(g: G, a: CheckArgs, mock?: Src): Ability {
  if (!Array.isArray(a.ab)) return a.ab;
  // Spot takes the higher modifier, and Advantage or Disadvantage decides only between equal ones (1267). Elsewhere the choice is free.
  const w = a.kind === 'spot' ? 100 : 2;
  let bestAb = a.ab[0], v = -Infinity;
  for (const x of a.ab) { const m = checkMods(g, a, x, mock); const e = m.n * w + (m.adv.length && !m.dis.length ? 7 : 0) - (m.dis.length && !m.adv.length ? 7 : 0); if (e > v) { v = e; bestAb = x; } }
  return bestAb;
}
/** The average of a modifier in dice. */
const average = (a: Applied): number => a.m.dice!.dice.reduce((n, d) => n + (d.sign * Number(d.n(a.c)) * (Number(d.sides(a.c)) + 1)) / 2, 0) + a.m.dice!.flat.reduce((n, d) => n + d.sign * Number(d.f(a.c)), 0);
/**
 * Asks the controller of `id`, one by one, about the modifiers that they decide about before some dice (Mod.may). True while it waits: call it again at the
 * same step. Without `list` a yes holds for the Source, otherwise it goes into `list`.
 */
export function choosing(g: G, f: Frame, id: Uid, keys: Parameters<typeof offers>[1], c: QCtx, title: string, list?: string[]): boolean {
  if (!C.optional.size) return false;
  const v = f.v as { opt?: { q?: string; no: string[] } };
  if (v.opt?.q) {
    const a = take(f), k = v.opt.q;
    delete v.opt.q;
    if (Array.isArray(a) && a[0] === 'yes') { if (list) list.push(k); else ((c.src!.v ??= {}).may ??= [] as any, (c.src!.v.may as string[]).push(k)); } else v.opt.no.push(k);
  }
  // Whoever may not use Special Abilities still has those that work outside their own activation (RC532 1237), but nobody chooses while Knocked Out (1938).
  const o = id < 0 || barredNow(g.s, g.s.units[id]) ? undefined : offers(g.s, keys, id, c).find((x) => !v.opt?.no.includes(x.id));
  if (!o) { delete v.opt; return false; }
  (v.opt ??= { no: [] }).q = o.id;
  g.ask(g.s.units[id].side as Side, 'pick', id, `${title}: ${o.name}`, [{ id: 'yes', label: o.label, u: id }, { id: 'no', label: 'No' }], { ent: o.ent, ctx: { k: 'may', ...(c.src && c.src.id >= 0 ? { sid: c.src.id } : {}) } });
  return true;
}
/** Chance out of 400 that a Check passes, for previews and bots. `mock`: the Source that there would be, for rules that ask `atk.` */
export function checkOdds(g: G, a: CheckArgs, mock?: Src): number {
  const u = g.s.units[a.u];
  if (u.kind === 'monster') return a.kind === 'terrain' || a.kind === 'climb' || a.kind === 'jump' || a.kind === 'slip' ? 400 : 0;
  const m = checkMods(g, a, pickAbility(g, a, mock), mock);
  if (m.auto || m.crit === 0 || (m.nat ?? 0) >= 20) return 400;
  for (const d of m.dice) m.n += Math.floor(average(d));
  let need = (a.tn ?? 12) - m.n;
  need = Math.max(a.echo ? 3 : 2, Math.min(20, need));
  const p = 21 - need;
  const ad = (m.adv.length ? 1 : 0) - (m.dis.length ? 1 : 0);
  return ad === 0 ? p * 20 : ad > 0 ? 400 - (20 - p) * (20 - p) : p * p;
}
const TERRAIN = new Set(['terrain', 'climb', 'jump', 'slip']);
const CHECKED = [...CHECKS, 'checkDis', 'castDis', 'noAdv', 'noDis'] as const;

/* --------------------------------------------------------------------- Luck */

export const lucky = (s: State, ids: Uid[]): Uid[] => (s.rules.luck ? [...new Set(ids)].filter((i) => i >= 0 && s.units[i].kind === 'hero' && s.units[i].luck > 0 && s.units[i].at !== 'dead' && s.units[i].at !== 'gone') : []);

/** Does a reroll that this Hero pays Luck for have Advantage, whatever else is said about it (4861)? The name of the rule. */
export const luckAdv = (s: State, u: Uid, src: Src | null, tgt: Uid, kind: 'check' | 'damage'): string | null => whyFlag(s, 'custom', u, { src, tgt, by: tgt, e: { k: 'luckAdv', kind } });

/* ------------------------------------------------------------------- windows */

export const REACT = { dodge: 'react.dodge', block: 'react.block', parry: 'react.parry', reflex: 'react.reflex-attack' } as const;
export interface RxOption { id: string; u: Uid; path: string; for: Uid; name: string; ap: number; nrg: number; w?: number; w2?: number; nat?: string; item?: number; ent: string;
  /** Learn to Play only (16172): the item taken in hand for 0 AP just before this Reaction. */
  grip?: number;
  /** The Empower with which a Reaction Power is cast. */
  emp?: number;
  /** The rule bought together with a core Reaction (ReactSpec.with). */
  plus?: string;
  /** The act through which a Reaction Power is cast (ActSpec.power). */
  by?: string }

interface RxCand { u: Uid; r: CReact; power?: string; item?: number; by?: string }
/** Every combatant that has such a Reaction, looked up once under this name. */
function reactors(s: State, key: string, is: (r: CReact) => boolean): RxCand[] {
  return memo(s, `rx:${key}`, () => {
    const out: RxCand[] = [];
    for (const u of s.units) {
      if (u.at === 'dead' || u.at === 'gone') continue;
      for (const en of entries(s, u.id)) {
        for (const r of en.r.reacts) if (is(r)) out.push({ u: u.id, r });
        for (const a of en.r.acts) if (a.spec.power) for (const p of CAST.pool(s, u, a)) { const r = C.powers.get(p)?.react; if (r && is(r)) out.push({ u: u.id, r, power: p, by: a.path }); }
      }
      for (const p of u.powers) { const r = C.powers.get(p)?.react; if (r && is(r)) out.push({ u: u.id, r, power: p }); }
      u.items.forEach((it, i) => { if (it.q > 0 && it.e.startsWith('scr.')) { const r = C.powers.get(it.e)?.react; if (r && is(r)) out.push({ u: u.id, r, power: it.e, item: i }); } });
    }
    return out;
  });
}
/** Those with a Reaction for a window. One that waits for a Check is for the window of the Check itself, too. */
const candidates = (s: State, w: Window): RxCand[] => reactors(s, w, (r) => r.on.includes(w) || (w === 'check' && !!r.commit?.at.includes('check')));
export const anyReact = (s: State, w: Window): boolean => candidates(s, w).length > 0;
const BEFORE = (w: Window): boolean => w === 'declare' || w === 'resolve';
/** Those with a Reaction that a damaging Source makes them commit to this moment. */
const atMoment = (s: State, h: string): RxCand[] => (C.moments.has(h) ? reactors(s, `@${h}`, (r) => r.on.some(BEFORE) && !!r.commit?.at.includes(h as Hook)) : []);
/** Rules that somebody may buy together with a core Reaction. */
const addons = (s: State, u: Unit, k: 'dodge' | 'parry' | 'block'): CReact[] => reactors(s, `+${k}`, (r) => r.spec.with === k).filter((x) => x.u === u.id).map((x) => x.r);

/** Is this the event that such a Reaction of `u` waits for, when it protects `forU` (or nobody)? */
function called(g: G, src: Src | null, r: CReact, u: Unit, forU: Uid, h: string, c: HookCtx): boolean {
  const s = g.s, k = r.commit;
  if (!k?.at.includes(h as Hook)) return false;
  const x: ECtx = { ...ectx(g, evCtx(u.id, c)), src };
  if (k.who === undefined) { if (c.u >= 0 && c.u !== (forU >= 0 ? forU : u.id)) return false; }
  else if (c.u < 0 || !relates(s, k.who, u, s.units[c.u]) || (k.within && c.u !== u.id && !SPACE.near(s, u, s.units[c.u], near(k.within(x)), false, false, src))) return false;
  return !k.if || !!k.if(x);
}
/** Could this Source bring the moment to somebody of whom the commitment speaks: its user for what a user does, and those whom it affects for the rest? */
const concerns = (s: State, src: Src, aff: Uid[], k: NonNullable<CReact['commit']>, u: Unit): boolean => k.at.some((h) => {
  const own = h === 'baseOne' || /^(attack|dealt|defeat|cast|crit|check)/.test(h), l = own && src.by >= 0 ? [src.by, ...(h.startsWith('check') ? aff : [])] : aff;
  return l.some((x) => (k.who === undefined ? x === u.id : relates(s, k.who, u, s.units[x])));
});
/** The roles in an event, for a Reaction to it: `it` is whom it is about, and `tgt` too unless that is the reacting one, and `by` who caused it. */
const evCtx = (u: Uid, c: HookCtx): Ctx => ctx({ self: u, it: c.u, tgt: c.u >= 0 && c.u !== u ? c.u : c.tgt ?? c.by ?? -1, by: c.by ?? c.tgt ?? (c.u !== u ? c.u : -1), src: c.src ?? -1, e: c.e });
/** Does something close this Reaction to them: a rule on themselves (`noUse`), or the attack or effect itself (`barRx`)? */
function closed(s: State, src: Src, u: Unit, kinds: string[]): boolean {
  if (asks(s, 'noUse') && mods(s, 'noUse', u.id, { src, tgt: src.by, by: src.by }).some((m) => String(m.m.raw).split(' ').some((k) => k !== 'damage' && kinds.includes(k)))) return true;
  return src.by >= 0 && asks(s, 'barRx') && mods(s, 'barRx', src.by, { src, tgt: u.id, by: u.id }).some((m) => String(m.m.raw ?? 'all').split(' ').some((k) => k === 'all' || kinds.includes(k)));
}

/** Set by cast.ts: why a Power cannot be cast now, and its costs. */
/** 5360: does this act cast a Power without spending NRG, so that it allows no Empower option? */
export const unspent = (by: string | undefined): boolean => { const a = by === undefined ? undefined : C.acts.get(by)?.spec; return !!a?.power && !a.cost.nrg && !a.power.empower; };
export const CAST: { blocked: (g: G, u: Unit, id: string, item?: number, by?: string) => string | null; cost: (s: State, u: Unit, p: PowerProfile, by?: string, emp?: number) => { ap: number; nrg: number }; pool: (s: State, u: Unit, a: CAct) => string[]; info: (id: string) => PowerProfile } = { blocked: () => 'not loaded', cost: () => ({ ap: 0, nrg: 0 }), pool: () => [], info: (id) => D.power(id) };
/** Set by legal.ts: does this target specification have a legal choice for this user? */
export const TARGETS: { any: (g: G, u: Unit, specs: any[], c: Ctx) => boolean; /** Whom a word names. */ who: (g: G, c: Ctx, w: string) => Uid[]; /** What kind of effect this is: `effectOf` of target.ts. */ effect: (ent: string | undefined) => Record<string, unknown> } = { any: () => true, who: () => [], effect: () => ({}) };
/** Set by attack.ts and cast.ts, by the frame that carries a Source: could it be aimed at `to` in the place of `from` (4.6)? */
export const SWAP: Record<string, (g: G, v: any, from: Uid, to: Uid) => boolean> = {};
const swapped = (g: G, src: Src, from: Uid, to: Uid): boolean => { const f = g.s.stack.find((x) => x.v.sid === src.id && SWAP[x.op]); return !f || SWAP[f.op](g, f.v, from, to); };
/** A rule has kept the Source from this combatant (op `spare`). */
export const isSpared = (src: Src | null | undefined, u: Uid): boolean => !!(src?.v?.spared as Uid[] | undefined)?.includes(u);
/** Fires `aimed`, once for everybody whom the Source has chosen or reaches. True when somebody listens: call it again at the same step. */
export function aim(g: G, src: Src): boolean {
  if (!g.listens('aimed')) return false;
  const had = ((src.v ??= {}).aimed ??= [] as any) as Uid[], l = src.aff.filter((x) => !had.includes(x));
  had.push(...l);
  for (const u of l) g.fire('aimed', { u, by: src.by, tgt: src.by, src: src.id, e: { kind: src.k } });
  return l.length > 0;
}

export const limitKey = (limit: string, path: string): string => `${limit}:${path}`;
/** What an ability, a Reaction, or an action costs now. `used` collects the modifiers that paying it uses up (`paid`), and `prog` tells them what it does. */
export function costOf(g: G, u: Unit, cost: Cost, c: Ctx, kind: string, used?: Applied[], prog?: string | null): { ap: number; nrg: number; hp: number; luck: number; items: Item[] } {
  const k = prog ? SCAN.of(prog) : null, e = { src: g.srcOpt(c.src), tgt: c.tgt, e: { kind, ent: c.ent, ap: cost.ap ?? 0, nrg: cost.nrg ?? 0, ...(k ? { damaging: k.damaging, heals: k.heals, cures: k.cures, harmful: k.harmful } : {}) } };
  return { ap: price(g.s, 'costAp', u.id, cost.ap ?? 0, 0, e, used), nrg: cost.nrg ? price(g.s, 'costNrg', u.id, cost.nrg, 1, e, used) : 0, hp: cost.hp === undefined ? 0 : num(cost.hp, ectx(g, c)), luck: cost.luck ?? 0, items: cost.item ? [cost.item] : [] };
}
type Item = NonNullable<Cost['item']>;
/** How many of an item somebody carries, worn and held included. */
export const carried = (u: Unit, e: string): number => u.items.reduce((n, x) => n + (x.e === e ? x.q : 0), 0);
/** Uses up what a cost names: one use for each, from what is not in the hands or worn first. */
export function useItems(g: G, u: Unit, l: readonly Item[]): void {
  for (const x of l) {
    for (let n = x.q ?? 1; n > 0; n--) {
      const all = u.items.filter((y) => y.e === x.e && y.q > 0), it = all.find((y) => !y.slot) ?? all[0];
      if (!it) break;
      const left = it.charges ?? D.usesOf(it.e);
      if (left > 1) it.charges = left - 1; else { it.q--; delete it.charges; touch(g.s); }
    }
    g.emit('item', { u: u.id, k: 'used', e: x.e, n: x.q ?? 1 });
    g.fire('itemUsed', { u: u.id, e: { kind: x.e } });
  }
}
/** 1055, 1972, 1986, R-286: in their own activation, whoever is Stunned or Sleeping pays for nothing and uses nothing, whatever it costs. */
const dazed = (u: Unit): boolean => u.acting && (hasCond(u, 'stunned') || hasCond(u, 'sleeping'));
export const affords = (u: Unit, c: { ap: number; nrg: number; hp?: number; luck?: number; items?: readonly Item[] }, kind = 'other'): boolean => (!c.items?.length || c.items.every((x) => carried(u, x.e) >= (x.q ?? 1))) && freeAp(u, kind) >= c.ap && !dazed(u) && freeNrg(u) >= c.nrg && (!c.hp || u.hp >= c.hp) && (!c.luck || u.luck >= c.luck);

/** Can this melee attack of `u` reach `t` now, ignoring who may react? Set by space.ts. */
export const REACHES: { melee: (s: State, a: Unit, b: Unit, r: number) => boolean; targetable: (s: State, a: Unit, b: Unit, melee: boolean) => string | null } = { melee: () => false, targetable: () => null };

/** Set by actors.ts: what a Hero carries and could take in hand at once for a Reflex Attack, a Parry, or a Block, and taking it (16172). */
export const GRIP: { spare: (s: State, u: Unit, what: 'melee' | 'parry' | 'block') => number[]; take: (g: G, u: Unit, i: number) => void } = { spare: () => [], take: () => {} };

/** Weapons in hand that may Parry a melee attack, or a ranged one, which needs a rule that says so (4736). */
export function parryWith(s: State, u: Unit, ranged = false): { w: number; shield?: boolean }[] {
  const out: { w: number; shield?: boolean }[] = [];
  const gr = gear(s, u);
  const may = (w: number, k: string): boolean => mods(s, 'canParry', u.id, { src: { k: 'attack', weapon: w } as Src }).some((m) => (m.m.raw ?? 'melee') === k);
  gr.weapons.forEach((p, i) => { if (!ready(u, i, 'parry') && !p.traits.includes('ranged') && (hasTrait(p, 'parrying') || may(i, 'melee')) && (!ranged || may(i, 'ranged'))) out.push({ w: i }); });
  if (gr.shield?.rules.includes('shd.buckler') && (!ranged || may(-1, 'ranged'))) out.push({ w: -1, shield: true });
  return out;
}
export const mayBlock = (s: State, u: Unit): boolean => !!gear(s, u).shield && !flag(s, 'noShield', u.id) || (u.kind === 'hireling' && !!u.x?.shieldAd);

/** A Reaction that grants an attack needs a weapon for it that is in hand and loaded (1289). True when it has none, unless the attack is only a part of it that no weapon of theirs could ever make. */
function emptyHanded(s: State, u: Unit, prog: string): boolean {
  const ops = C.progs.get(prog) ?? [];
  for (const o of ops) if (o.op === 'attack' && o.who === 'self' && !o.if) { const l = WIELDS.ways(s, u, o, -1); if (l.length ? !l.some((k) => armed(u, k)) : ops.length === 1) return true; }
  return false;
}
/** AP of a core Reaction: Block, Dodge, Parry, or a Reflex Attack. */
const baseCost = (s: State, u: Unit, path: string, src: Src, t: Uid, used?: Applied[]): number => price(s, 'costAp', u.id, 1, 0, { src, tgt: t, e: { kind: path, ent: path, ap: 1 } }, used);
/** Where the uses of a limited Reaction are counted. */
function rxLed(s: State, u: Unit, r: CReact): Led {
  const en = entries(s, u.id).find((e) => e.r.reacts.includes(r)) ?? ({ inst: null, u: u.id } as Entry), l = r.spec.limit!;
  return ledger(l, l === 'next' ? nestOf(r.path) : r.path, null, en, u.id, { s, self: u.id, tgt: -1, by: -1, own: en.own ?? u.id, it: -1, src: null, v: undefined });
}
/** Uses up what made a Reaction cheaper or dearer: called when it is paid. */
function payRx(g: G, src: Src, d: Declared): void {
  if (!C.limited.has('costAp') && !C.limited.has('costNrg') && d.ap >= 1) return;
  const u = g.s.units[d.u], r = C.reacts.get(d.r), used: Applied[] = [], y = d.v?.plus ? C.reacts.get(String(d.v.plus)) : undefined;
  if (y) costOf(g, u, y.spec.cost, ctx({ self: u.id, tgt: d.for, by: src.by, src: src.id, ent: y.rule.ent }), 'react', used, y.prog);
  if (!r) baseCost(g.s, u, d.r, src, d.k === 'reflex' ? src.by : d.for, used);
  else if (!r.spec.power) costOf(g, u, r.spec.cost, ctx({ self: u.id, tgt: d.for >= 0 ? d.for : src.aff[0] ?? -1, by: src.by, src: src.id, ent: r.rule.ent }), 'react', used, r.prog);
  paid(g, u, used, src);
}
/** What a window asks: `only` narrows whom it concerns, and `now` is the moment that no damaging Source has brought. */
interface WinArgs { mover?: Uid; reactors?: Uid[]; e?: Record<string, any>; only?: Uid[]; now?: { h: string; c: HookCtx } }
/** Every legal Reaction of one side to a source, for one window. */
export function reactOptions(g: G, src: Src, w: Window | 'now', side: Side, extra: WinArgs = {}): RxOption[] {
  const s = g.s, out: RxOption[] = [], aff = extra.only ?? src.aff;
  if (src.noReact || src.cancelled) return out;
  const able = (u: Unit): boolean => u.side === side && !src.reacted.includes(u.id) && canReact(s, u);
  const push = (u: Unit, path: string, forU: Uid, name: string, ap: number, nrg: number, x: Partial<RxOption> = {}): void => { out.push({ id: `${u.id}|${path}|${forU}`, u: u.id, path, for: forU, name, ap, nrg, ent: path, ...x }); };
  const coreCost = (u: Unit, path: string, t: Uid): number => (u.kind === 'monster' ? 0 : baseCost(s, u, path, src, t)); // Monsters spend no AP (1122), so one that a rule allows to react pays none (1443)
  /** 16172, R-51: what they could take in hand for 0 AP, also when something in hand would do. */
  const spare = (u: Unit, what: 'melee' | 'parry' | 'block'): number[] => (s.rules.freeGear && u.kind === 'hero' ? GRIP.spare(s, u, what) : []);
  const itemOf = (u: Unit, i: number): string => C.title(u.items[i]);
  /** The same Reaction with what a rule adds to it for a cost of its own. */
  const more = (u: Unit, k: 'dodge' | 'parry' | 'block', o: RxOption): void => {
    for (const r of addons(s, u, k)) {
      const c = ctx({ self: u.id, tgt: u.id, by: src.by, src: src.id, ent: r.rule.ent });
      if ((r.spec.limit && spentTrig(s, rxLed(s, u, r), null, r.path)) || (r.if && !r.if({ ...ectx(g, c), src })) || (ofPower({ r: r.rule }) && quelled(s, u))) continue;
      const x = costOf(g, u, r.spec.cost, c, 'react', undefined, r.prog);
      if (affords(u, { ...x, ap: x.ap + o.ap }, 'react') && !(r.prog && emptyHanded(s, u, r.prog))) out.push({ ...o, id: `${o.id}+${r.path}`, name: `${o.name}, ${r.name}`, ap: o.ap + x.ap, nrg: x.nrg, plus: r.path });
    }
  };
  if (w === 'declare' || w === 'resolve') {
    // Of a use with several separate effects, each is Dodged or Blocked by itself (4487). A forecast has no Source for them yet.
    if (!src.v?.apart || src.id < 0) for (const id of aff) {
      const u = s.units[id];
      if (!able(u) || src.protectedUnits.includes(id)) continue;
      const one = (k: 'dodge' | 'parry' | 'block', name: string, ap: number, x: Partial<RxOption> = {}): void => { if (freeAp(u, 'react') < ap) return; push(u, REACT[k], id, name, ap, 0, x); more(u, k, out[out.length - 1]); };
      const physical = src.damaging && src.types.some((t) => PHYSICAL.has(t));
      if ((physical || (src.damaging && src.types.some((t) => named(s, 'canBlock', id, t, { src, tgt: src.by, by: src.by })))) && !hasCond(u, 'prone') && !closed(s, src, u, ['block', 'damage'])) {
        if (mayBlock(s, u)) one('block', 'Block', coreCost(u, REACT.block, id));
        for (const i of spare(u, 'block')) one('block', `Block (${itemOf(u, i)})`, coreCost(u, REACT.block, id), { id: `${id}|${REACT.block}:g${i}|${id}`, grip: i });
      }
      if (src.harmful && !src.noDodge && src.by >= 0 && src.by !== id && (src.k === 'attack' || src.k === 'power' || src.k === 'scroll' || src.k === 'ability' || src.k === 'item') && !closed(s, src, u, ['dodge', 'damage'])) one('dodge', 'Dodge', coreCost(u, REACT.dodge, id));
      if (physical && src.k === 'attack' && !hasCond(u, 'prone') && !closed(s, src, u, ['parry', 'damage'])) {
        const l = parryWith(s, u, !src.melee);
        for (const p of l) one('parry', p.shield ? 'Parry (Buckler)' : gear(s, u).weapons.length > 1 ? `Parry (${gear(s, u).weapons[p.w].name})` : 'Parry', coreCost(u, REACT.parry, id), { id: `${id}|${REACT.parry}:${p.w}|${id}`, w: p.w });
        if (src.melee) for (const i of spare(u, 'parry')) one('parry', `Parry (${itemOf(u, i)})`, coreCost(u, REACT.parry, id), { id: `${id}|${REACT.parry}:g${i}|${id}`, grip: i });
      }
    }
    if (!extra.only && src.k === 'attack' && src.ranged && !src.viaReaction && src.by >= 0 && s.units[src.by].acting) reflex(s.units[src.by]);
  }
  if (w === 'leave' && extra.mover !== undefined) reflex(s.units[extra.mover]);
  function reflex(foe: Unit): void {
    for (const u of s.units) {
      if (!able(u) || !isEnemy(s, u, foe) || (extra.reactors && !extra.reactors.includes(u.id))) continue;
      if (flag(s, 'noReflex', foe.id, { src, by: u.id }) || flag(s, 'noAttack', u.id, { tgt: foe.id, e: { how: 'melee' } })) continue;
      if (REACHES.targetable(s, u, foe, true) || closed(s, src, u, ['reflex'])) continue;
      const ap = coreCost(u, REACT.reflex, foe.id);
      if (freeAp(u, 'react') < ap || (ap > 0 && closed(s, src, u, ['paidAttack']))) continue;
      const as = attacksOf(s, u).filter((a) => a.how === 'melee' && !(a.w >= 0 && ready(u, a.w)) && REACHES.melee(s, u, foe, reachOf(s, u, a.p)));
      for (const a of as) push(u, REACT.reflex, -1, as.length > 1 ? `Reflex Attack (${a.p.name})` : 'Reflex Attack', ap, 0, { id: `${u.id}|${REACT.reflex}:${a.nat ?? a.w}|-1`, w: a.w, nat: a.nat });
      // Two Light weapons attack together as one attack, for Reactions too (3594).
      const pair = u.weapons.length === 2 ? as.filter((a) => a.w >= 0 && hasTrait(a.p, 'light')) : [];
      if (pair.length === 2) push(u, REACT.reflex, -1, `Reflex Attack (${pair[0].p.name} and ${pair[1].p.name})`, ap, 0, { id: `${u.id}|${REACT.reflex}:${pair[0].w}+${pair[1].w}|-1`, w: pair[0].w, w2: pair[1].w });
      for (const i of spare(u, 'melee')) if (REACHES.melee(s, u, foe, 2)) push(u, REACT.reflex, -1, `Reflex Attack (${itemOf(u, i)})`, ap, 0, { id: `${u.id}|${REACT.reflex}:g${i}|-1`, grip: i });
    }
  }
  const cand = w === 'now' ? atMoment(s, extra.now!.h) : w === 'resolve' && src.damaging && candidates(s, 'declare').length ? [...candidates(s, w), ...candidates(s, 'declare').filter((k) => !k.r.on.includes(w))] : candidates(s, w);
  const seen = src.v?.seen as string[] | undefined;
  for (const k of cand) {
    const u = s.units[k.u];
    if (!able(u) || (extra.reactors && !extra.reactors.includes(k.u))) continue;
    const r = k.r, sp = r.spec, prot = protects(sp), waits = r.commit;
    if (sp.effect?.k === 'redirect' && sp.effect.to === 'self' && (src.v?.no as Uid[] | undefined)?.includes(u.id)) continue;
    // Before a Source without damage nobody commits to what may come of it: they answer when it comes (1433, 1435).
    if (waits && w !== 'now' && BEFORE(w)) { if (!src.damaging || (prot === 'none' && !concerns(s, src, aff, waits, u))) continue; }
    if (sp.limit === 'source' ? src.rx.some((d) => d.r === r.path) : sp.limit && spentTrig(s, rxLed(s, u, r), null, r.path)) continue;
    if (closed(s, src, u, [...(r.guards ? ['damage'] : []), ...(sp.effect && /^(dodge|block|parry)$/.test(sp.effect.k) ? [sp.effect.k] : [])])) continue;
    if ((sp.limit || k.item !== undefined || k.by !== undefined) && promised(s, u, r.path, k.item)) continue;
    if (!k.power && ofPower({ r: r.rule }) && quelled(s, u)) continue;
    if (k.power && CAST.blocked(g, u, k.power, k.item, k.by)) continue;
    const mk = (forU: Uid): void => {
      const id = `${u.id}|${r.path}|${forU}`;
      if (seen?.some((x) => x.endsWith(`~${id}`) && !x.startsWith(`${w}~`))) return;
      if (sp.bars && src.reacted.includes(forU)) return;
      const c = w === 'now' ? evCtx(u.id, extra.now!.c) : ctx({ self: u.id, tgt: forU >= 0 ? forU : aff[0] ?? -1, by: src.by, src: src.id, ent: r.rule.ent, e: extra.e });
      if (r.if && !r.if({ ...ectx(g, c), src })) return;
      if (w === 'now' ? !called(g, src, r, u, forU, extra.now!.h, extra.now!.c) : w === 'check' && waits?.at.includes('check') && !called(g, src, r, u, forU, 'check', { u: src.by, tgt: src.v?.vs as Uid | undefined, src: src.id, e: extra.e })) return;
      if (sp.effect?.k === 'redirect' && (src.area || (sp.effect.to === 'self' && (src.tg.includes(u.id) || (sp.effect.legal && !swapped(g, src, forU, u.id)))))) return;
      const cost = k.power ? CAST.cost(s, u, CAST.info(k.power), k.by) : costOf(g, u, sp.cost, c, 'react', undefined, r.prog);
      if (!affords(u, cost, 'react')) return;
      if (cost.ap > 0 && r.prog && asks(s, 'noUse') && SCAN.of(r.prog).strikes && closed(s, src, u, ['attack', 'paidAttack'])) return;
      if (sp.target && !TARGETS.any(g, u, sp.target, c)) return;
      if (r.prog && emptyHanded(s, u, r.prog)) return;
      const label = k.by === undefined ? r.name : `${C.acts.get(k.by)!.name}: ${r.name}`, key = k.by === undefined ? id : `${u.id}|${r.path}@${k.by}|${forU}`, own = { item: k.item, ent: r.rule.ent, ...(k.by === undefined ? {} : { by: k.by }) };
      push(u, r.path, forU, label, cost.ap, cost.nrg, { ...own, id: key });
      if (k.power && k.item === undefined && !unspent(k.by)) C.powers.get(k.power)!.spec.emp?.forEach((y, i) => { const m = CAST.cost(s, u, CAST.info(k.power!), k.by, i); if (affords(u, m, 'react')) push(u, r.path, forU, `${label}, ${y.label ?? `Empower ${y.nrg} NRG`}`, m.ap, m.nrg, { ...own, id: `${key}|e${i}`, emp: i }); });
    };
    if (prot === 'none') mk(-1);
    else if (prot === 'self') { if (aff.includes(u.id) && !src.protectedUnits.includes(u.id)) mk(u.id); } else for (const t of aff) { if (prot !== 'watch' && src.protectedUnits.includes(t)) continue; const x = s.units[t]; if (sp.who && !relates(s, sp.who === 'self' ? 'self' : sp.who, u, x)) continue;
      // Whom allies cannot choose, an ally cannot guard either (4415, 4435).
      if (t !== u.id && !isEnemy(s, u, x) && asks(s, 'untargetable') && flag(s, 'untargetable', t, { by: u.id, tgt: u.id, e: { kind: 'ally', ...TARGETS.effect(k.power ?? r.rule.ent) } })) continue;
      mk(t); }
  }
  return out;
}
const protects = (sp: CReact['spec']): NonNullable<CReact['spec']['protects']> => sp.protects ?? (!sp.effect || sp.effect.k === 'cancel' || sp.effect.k === 'reroll' || sp.effect.k === 'none' ? 'none' : 'self');

/** Pays for a Reaction, or commits its cost. */
function pay(g: G, u: Unit, ap: number, nrg: number, hold: boolean, why: string): void {
  if (hold) { u.apHeld += ap; u.nrgHeld += nrg; if (ap || nrg) g.emit('held', { u: u.id, ap, nrg, why }); return; }
  spendAp(g, u, ap, why, 'react'); spendNrg(g, u, nrg, why);
  assault(g, u);
}
/** 10171: a Hero whose Reaction leaves them at 0 AP before they activate triggers Relentless Assault. Set by battle.ts. */
export const ASSAULT: { check: (g: G, u: Unit) => void } = { check: () => {} };
const assault = (g: G, u: Unit): void => { if (u.kind === 'hero' && u.ap <= 0 && !u.acted && !u.acting) ASSAULT.check(g, u); };

/** The committed Reactions of a source that wait for `when` and for this event (any when it is about nobody). */
export function waiting(g: G, src: Src, when: string, c: HookCtx): number[] {
  const out: number[] = [];
  src.rx.forEach((d, i) => { if (d.k === 'commit' && d.st === 0 && called(g, src, C.reacts.get(d.r)!, g.s.units[d.u], d.for, when, { ...c, src: src.id })) out.push(i); });
  return out;
}
/** Keeps for its program what a commitment has waited for. */
const met = (d: Declared, c: HookCtx): void => { (d.v ??= {}).ev = { u: c.u, tgt: c.tgt ?? null, by: c.by ?? null, e: (c.e ?? null) as any }; };
/** Is the limited use of this Reaction, the last copy of its item, or the one scroll of the round already committed to another source (1433, 4473)? A scroll that was paid for, and is read only after its source, is still in the pack until then. */
function promised(s: State, u: Unit, path: string, item?: number): boolean {
  let n = 0, read = 0;
  const scroll = (i: unknown): boolean => i !== undefined && u.items[i as number].e.startsWith('scr.');
  for (const x of s.srcs) for (const d of x.rx) if (d.u === u.id && (d.k === 'commit' && d.st === 0 || (d.st < 2 && d.v?.item !== undefined && !d.v.read && C.reacts.get(d.r)?.spec.power))) { if (item === undefined ? d.r === path : d.v?.item === item) n++; if (scroll(d.v?.item)) read++; }
  return n >= (item === undefined ? 1 : u.items[item].q) || (read > 0 && scroll(item) && !flag(s, 'custom', u.id, { e: { k: 'moreScrolls' } }));
}
/** Can this commitment still be paid at the moment its trigger comes (1433)? */
export const payable = (s: State, src: Src, i: number): boolean => { const d = src.rx[i], u = s.units[d.u]; return u.ap >= d.ap && u.nrg >= d.nrg && canReact(s, u); };
/** Spends a commitment. False when its AP was lost in the meantime, and it is released instead. */
export function settle(g: G, src: Src, i: number): boolean {
  const d = src.rx[i], u = g.s.units[d.u], can = payable(g.s, src, i);
  u.apHeld = Math.max(0, u.apHeld - d.ap); u.nrgHeld = Math.max(0, u.nrgHeld - d.nrg);
  if (!can) { d.st = 2; g.emit('react.release', { u: d.u, src: src.id, ent: C.reacts.get(d.r)?.rule.ent, why: 'cannot be paid' }); return false; }
  d.st = 1;
  const r = C.reacts.get(d.r)!;
  if (r.spec.limit && r.spec.limit !== 'source') mark(g, rxLed(g.s, u, r), src, d.r, true);
  payRx(g, src, d);
  pay(g, u, d.ap, d.nrg, false, r.name);
  g.fire('reactionUsed', { u: d.u, src: src.id, e: { r: d.r } });
  return true;
}
FORCE.ignored = (g, src, u, e) => {
  const c = { u: u.id, by: src.by, e }, i = src.rx.length ? waiting(g, src, 'force', c).find((x) => settle(g, src, x)) : undefined;
  if (i === undefined) return false;
  met(src.rx[i], c);
  g.emit('note', { u: u.id, k: 'immune', why: C.reacts.get(src.rx[i].r)!.name, src: src.id });
  if (C.reacts.get(src.rx[i].r)!.prog) afterSrc(src, i);
  return true;
};
FORCE.due = (g, c) => due(g, 'force', c);
/** Could somebody answer this moment now, because no damaging Source has made them commit to it before? */
function due(g: G, h: string, c: HookCtx): boolean {
  const l = atMoment(g.s, h);
  if (!l.length) return false;
  const src = g.srcOpt(c.src);
  if (src?.damaging || src?.noReact) return false;
  return l.some((k) => { const u = g.s.units[k.u], p = protects(k.r.spec); return canReact(g.s, u) && (p === 'none' || p === 'self' ? called(g, src, k.r, u, -1, h, c) : c.u >= 0 && called(g, src, k.r, u, c.u, h, c)); });
}
/** Releases what was never spent and takes the source off the table. */
export function closeSrc(g: G, src: Src): void {
  if (src.by >= 0 && (src.k === 'attack' || src.harmful)) for (const x of g.s.groups) if (x.mild) provoked(g, src, x);
  for (const d of src.rx) if (d.k === 'commit' && d.st === 0) { const u = g.s.units[d.u]; u.apHeld = Math.max(0, u.apHeld - d.ap); u.nrgHeld = Math.max(0, u.nrgHeld - d.nrg); d.st = 2; g.emit('react.release', { u: d.u, src: src.id, ent: C.reacts.get(d.r)?.rule.ent, ap: d.ap, nrg: d.nrg }); }
  const i = g.s.srcs.indexOf(src);
  if (i >= 0) g.s.srcs.splice(i, 1);
  if (src.v?.tmp) expire(g, { t: 'src', id: src.id });
  // Granted rules that were good for the next attack, Power, or Check, and this was it.
  for (const [w, id, z] of (src.v?.gone as [Uid, number, 0 | 1][] | undefined) ?? []) ENDS.inst(g, w, id, !!z);
  g.emit('src.end', { src: src.id, by: src.by, ent: src.ent });
}

/** Ends a Source that tells nobody of it, a movement or a fall. True when something waits for its end: it runs first. */
export function endSrc(g: G, src: Src): boolean {
  if (!(src.v?.after as Late[] | undefined)?.length) { closeSrc(g, src); return false; }
  g.push('srcEnd', { sid: src.id, told: 1 });
  return true;
}
/** A Monster Group that is at peace with one party becomes hostile to it when the party attacks it (R-237). One that is at peace with everybody waits for its own rule. */
function provoked(g: G, src: Src, x: GroupState): void {
  if (x.units.some((i) => src.tg.includes(i) || src.aff.includes(i))) offend(g, src.by, x);
}
/** The same for whatever else of theirs damages one of the Group (R-237). */
export function offend(g: G, by: Uid, x: GroupState): void {
  const s = g.s, side = s.units[by]?.side;
  if (side === undefined || side === 2 || !x.mild?.[side] || calm(x)) return;
  const m: [Mild, Mild] = side ? [x.mild[0], ''] : ['', x.mild[1]];
  if (m[0] || m[1]) x.mild = m; else delete x.mild;
  touch(s); moved(s);
  g.emit('note', { k: 'text', text: `${x.name}: now hostile to ${s.parties[side]?.name ?? 'the party'}.` });
}

/* ------------------------------------------------------------------ triggers */

/** Hooks a Knocked Out holder still answers about themselves. */
const LATE: ReadonlySet<Hook> = new Set<Hook>(['zeroBefore', 'zeroAfter', 'wounded', 'died', 'attached', 'removed', 'condGained', 'condEnded', 'damaged', 'lostHp', 'healed', 'roundEnd', 'roundStart', 'battleEnd', 'attackDone', 'defeats', 'treasure']);
/** What the whole Active Party answers: also who left by extraction, was banished, or is Knocked Out (2514, 2562). */
const PARTYWIDE = new Set<Hook>(['battleEnd', 'treasure']);
interface Fired { path: string; own: Uid; hold: Uid; side: Side | 3; grp: number; v?: Record<string, number>; rx?: number; /** Its limit, if it has one. */ led?: Led; z?: number; /** Combatant that a round's event reaches through an Aura or a zone. */ su?: Uid; /** The attached rule or the zone that it comes from. */ id?: number; fx?: number; /** The object whose rule it is. */ o?: number; /** Weather. */ wx?: 1 }
/** May what this combatant holds answer the event? What is Knocked Out answers for itself, and still wears what works at the start or the end of a round (1039, 1134). So does who has been swallowed: 1134 names item effects, and 7766 takes none away. */
const answers = (h: Hook, u: Uid, hold: Unit, round: boolean, last = false): boolean => (PARTYWIDE.has(h) ? hold.at !== 'dead' && hold.at !== 'gone' && hold.at !== 'reserve' : hold.id === u ? last || (hold.at !== 'dead' && hold.at !== 'gone' && (hold.hp > 0 || LATE.has(h))) : (hold.at === 'in' || (round && hold.at === 'swallowed')) && (hold.hp > 0 || (round && LATE.has(h))));
/**
 * Auras of a Knocked Out Hero go on, unasked and at no cost, and so do the modifiers of worn items (R-285). Their Special Abilities and item effects trigger nothing, but for the HP that a worn item restores at the end of the round (RC532 2001).
 */
const FELL: ReadonlySet<Hook> = new Set<Hook>(['zeroBefore', 'zeroAfter', 'wounded', 'died', 'attached', 'removed', 'battleEnd', 'treasure']);
/** Those that speak of one combatant's fall: the holder's own, never an ally's. */
const SELF: ReadonlySet<Hook> = new Set<Hook>(['zeroBefore', 'zeroAfter', 'wounded', 'died']);
const mends = (t: CTrig): boolean => t.at === 'roundEnd' && (t.spec.do ?? []).length > 0 && t.spec.do!.every((o) => o.op === 'heal' && o.to === 'self');
const silent = (h: Hook, u: Uid, hold: Unit, en: Entry, t?: CTrig): boolean => !(t && mends(t) && /^(itm|qual|arm)\./.test(en.r.ent)) && hold.kind === 'hero' && hold.hp <= 0 && !(FELL.has(h) && (u === hold.id || !SELF.has(h))) && !en.inst?.until && /^(itm|qual|arm|shd|wpn|gen|tal|cls|anc|bg|sa)\./.test(en.r.ent);
const goesOn = (u: Uid, hold: Unit, { t, aura }: HookRef): boolean => hold.kind === 'hero' && hold.hp <= 0 && hold.at === 'in' && hold.id !== u && !t.may && !t.spec.cost && !!aura;
/** Stunned or Sleeping closes the abilities of their own activation, and no others (RC532 1237). */
const barredNow = (s: State, u: Unit): boolean => helpless(s, u) && (u.hp <= 0 || u.acting);
/** May the holder choose to use an ability now? Not while swallowed, nor while Stunned or Sleeping in their own activation or for a cost (7766, RC532 1237: whatever prints a cost is activated), and Knocked Out only what speaks of that very moment (1938). */
const uses = (s: State, h: Hook, hold: Unit, t: CTrig): boolean => (hold.hp <= 0 ? hold.side === 2 || LATE.has(h) : hold.at !== 'swallowed' && !barredNow(s, hold) && !(t.spec.cost && helpless(s, hold)));
/** What waits for an event, and the rules of a Monster that the very same harm has taken off the board: it did suffer it (7721, 8531). */
function heard(s: State, h: Hook, c: HookCtx): HookRef[] {
  const l = hooks(s, h);
  return c.e?.last ? [...l, ...entries(s, c.u).flatMap((en) => en.r.on.filter((t) => t.at === h).map((t) => ({ t, en })))] : l;
}
/** Does a rule of somebody's own keep or bring them above 0 HP, which `noRise` forbids (5172)? What a Power gives them is no ability of theirs. */
/** Does the rule of this trigger or act bring its holder back into play (tag 'undying')? */
export const rises = (path: string): boolean => !!C.rules.get(path.slice(0, path.lastIndexOf('#')))?.spec.tags?.includes('undying');
const barred = (s: State, t: CTrig, en: Entry): boolean => en.u >= 0 && (!!t.undying || !!en.r.spec.tags?.includes('undying')) && asks(s, 'noRise') && !ofPower(en) && flag(s, 'noRise', en.u);
/** Is what answered the event still there when its turn comes? One before it may have ended it, or taken its holder off the board (1069, 1134, 1787). */
function lasts(s: State, h: Hook, c: HookCtx, x: Fired): boolean {
  if (x.rx !== undefined) return true;
  // Another member of the party has just used it.
  if (x.led?.o === 'party' && spentTrig(s, x.led, null, x.path)) return false;
  if (x.su !== undefined && s.units[x.su].at !== 'in') return false;
  if (x.path.startsWith('cond.')) { const u = s.units[x.hold]; return (u.at === 'in' || u.at === 'swallowed') && hasCond(u, x.path.slice(5, x.path.indexOf('#')) as CondName); }
  const opt = x.hold >= 0 ? C.trigs.get(x.path) : undefined;
  if (opt?.may && !uses(s, h, s.units[x.hold], opt)) return false;
  return heard(s, h, c).some((r) => (x.hold < 0 || answers(h, c.u, s.units[x.hold], c.u < 0, !!c.e?.last) || goesOn(c.u, s.units[x.hold], r)) && r.t.path === x.path && r.en.u === x.hold && (r.en.inst?.id === x.id || (x.hold >= 0 && !r.en.r.spec.stack)));
}

/**
 * Did this way through the board go into (or out of) an area? `ground`: only its ground counts, so whoever was in the air above it enters where their
 * feet come down on it, although the square before lay in it too (836, R-327). `air` says that the way began in the air, and `trod` which squares of a forced way were on the ground.
 */
function crosses(h: Hook, u: Unit, e: Record<string, any>, inside: (x: Unit) => boolean, touch = false, ground = false): boolean {
  const trail = e.trail as Sq[], low = (i: number): boolean => !ground || (i ? !e.trod || (e.trod as Sq[]).includes(trail[i]) : !e.air), at = (i: number): boolean => low(i) && inside({ ...u, sq: trail[i], at: 'in' });
  let was = at(0);
  for (let i = 1; i < trail.length; i++) { const now = at(i); if (h === 'enters' ? now && (touch || !was) : was && !now) return true; was = now; }
  return false;
}
/** Dangerous areas made during play hurt once for each movement (2.9.4). */
const danger = (en: Entry): boolean => !!en.r.spec.tags?.includes('dangerous');
/** What the core conditions do at this moment (5.9): `cond.<name>` entries, read from the conditions themselves. */
function fromConds(g: G, h: Hook, c: HookCtx, out: Fired[]): void {
  const s = g.s;
  for (const u of s.units) {
    if (!u.cond.length || (u.at !== 'in' && u.at !== 'swallowed') || (c.u >= 0 && c.u !== u.id)) continue;
    for (const k of u.cond) {
      const r = C.rules.get(`cond.${k.c}`);
      if (!r?.on.length || (h === 'actEnd' && k.c === 'poisoned' && k.until?.t === 'actEnd' && (k.until.n > u.acts || k.until.n <= Number(u.x?.outer ?? 0)))) continue;
      for (const t of r.on) if (t.at === h) out.push({ path: t.path, own: k.by, hold: u.id, side: u.side, grp: u.group, v: { d: k.d ?? 0 } });
    }
  }
}
/** An event of the round itself reaches everyone in an Aura or a zone, one by one, in the order of 3.6. */
function reachesAll(g: G, h: Hook, c: HookCtx, kin: Kin[]): Fired[] {
  const out: Fired[] = [];
  for (const side of sideOrder(g.s)) for (const u of g.s.units) if (u.side === side && u.at === 'in' && !u.still) for (const x of gather(g, h, { ...c, u: u.id }, true, kin)) { x.su = u.id; out.push(x); }
  return out;
}
/** One answer that does something to the combatant `u` alone, as a copy of a rule that several may have laid on them. Without `f` its uses are spent. */
interface Kin { f: Fired | null; u: Uid; en: Entry }
/** Does everything in this program happen to the combatant that the event is about? `own`: the program calls them `self` as well. */
const upon = (prog: string, own: boolean, clock: boolean): boolean => SCAN.of(prog).whom.every((w) => w === 'it' || (own && w === 'self') || (!own && clock && w === 'tgt'));
/** Same-named Auras, grounds, and abilities of several holders do not add up on one combatant: one instance does all that it does, and the others nothing (500). */
function single(s: State, out: Fired[], kin: Kin[]): Fired[] {
  const top = new Map<string, Entry>(), k = (x: Kin): string => `${x.u}|${x.en.r.key}|${x.en.wi}`;
  for (const x of kin) { const b = top.get(k(x)); if (!b || (b !== x.en && !oneInstance(b, x.en) && better(s, x.u, b, x.en))) top.set(k(x), x.en); }
  if (top.size === kin.length) return out;
  const lost = new Set<Fired>();
  for (const x of kin) if (x.f && !oneInstance(top.get(k(x))!, x.en)) lost.add(x.f);
  return lost.size ? out.filter((f) => !lost.has(f)) : out;
}
function collect(g: G, h: Hook, c: HookCtx): Fired[] {
  const kin: Kin[] = [], out = gather(g, h, c, false, kin);
  return kin.length > 1 ? single(g.s, out, kin) : out;
}
function gather(g: G, h: Hook, c: HookCtx, only: boolean, kin: Kin[]): Fired[] {
  const s = g.s, out: Fired[] = [];
  if (!only) { fromConds(g, h, c, out); if (c.u < 0 && CLOCK.has(h) && hooks(s, h).some((r) => r.aura || r.en.z !== undefined || nears(r))) out.push(...reachesAll(g, h, c, kin)); }
  const subj = c.u >= 0 ? s.units[c.u] : null;
  const src = g.srcOpt(c.src);
  const crossing = (h === 'enters' || h === 'leaves') && !!c.e?.trail;
  /** A target chosen in place of a rejected one hears the declaration too, unless the rule has answered it already (1457, 6000). */
  const anew = ({ t, en, aura }: (typeof all)[number]): boolean => {
    const no = (src?.v?.no as Uid[] | undefined) ?? [];
    return !aura && en.u === c.tgt && !!t.if && !t.if({ ...ectx(g, trigCtx(t, en, { ...c, tgt: no[0], e: { ...c.e, n: no.length, targets: no } })), src: { ...src!, tg: no, aff: no } });
  };
  const all = heard(s, h, c), chain = c.e?.chain as string[] | undefined;
  for (const ref of all) {
    const { t, en } = ref;
    // A wall that has just been laid touches those beside it (R-10), and nothing else has been entered.
    if (c.e?.laid !== undefined && (en.z === undefined || en.inst?.id !== c.e.laid)) continue;
    const hold = en.u >= 0 ? s.units[en.u] : null;
    if (only && !ref.aura && en.z === undefined && !nears(ref)) continue;
    // What happens to an object, or to its body, is a matter for its own rule, and for one of another object that waits for it close by.
    const about = en.o === undefined || (hold && h !== 'pickedUp' && h !== 'dropped') ? undefined : subj?.still ? subj.x?.obj : c.e?.obj, other = typeof about === 'number' && about >= 0 && about !== en.o ? objOf(s, about) : undefined;
    if (other && (!t.within || only)) continue;
    // A zone that acts once as a whole waits for no one in particular.
    const whole = (en.z !== undefined || en.o !== undefined) && !!t.spec.whole;
    if (whole && only) continue;
    // A Boss resolves its own start-of-activation abilities once each round (10175).
    if (h === 'actStart' && c.e?.later && en.u === c.u) continue;
    // 1972, 1986, and 4385: nor does a Monster use its own ability then that cannot use Special Abilities.
    if (h === 'actStart' && en.u === c.u && en.u >= 0 && /^(mon|sa)\./.test(en.r.ent) && t.spec.who !== 'any' && mute(s, s.units[c.u], SCAN.of(t.prog).harmful)) continue;
    // Nor does anything else of its own resolve during its own activation (R-101). Auras and what is triggered at other times go on.
    if (hold && !ref.aura && h !== 'actStart' && hold.acting && hold.kind === 'monster' && hold.hp > 0 && /^(mon|sa)\./.test(en.r.ent) && !en.inst?.until && mute(s, hold, SCAN.of(t.prog).harmful)) continue;
    // 1938: what a Knocked Out Hero wears and has learned triggers nothing, but for what speaks of that very moment (R-285).
    if (hold && !ref.aura && silent(h, c.u, hold, en, t)) continue;
    if (hold) {
      // Inside a Monster what they hold still counts the rounds (7766), and reaches nobody else.
      if (hold.at === 'swallowed' && c.u !== hold.id && (ref.aura || only)) continue;
      if (!(answers(h, c.u, hold, c.u < 0 || only, !!c.e?.last) || goesOn(c.u, hold, ref)) || (!ref.aura && ofPower(en) && quelled(s, hold))) continue;
      if (ref.aura) { if (!subj || !(crossing ? crosses(h, subj, c.e!, (x) => auraHas(s, ref, x), t.spec.inside) : auraHas(s, ref, subj))) continue; } else if (subj ? !relates(s, t.who, hold, subj) : t.who === 'self' && c.u >= 0) continue;
    } else if (en.o !== undefined) {
      const w = t.spec.who, own = about === en.o, i = en.o;
      if (ref.aura) { if (!subj || !(crossing ? crosses(h, subj, c.e!, (x) => auraHas(s, ref, x), t.spec.inside) : auraHas(s, ref, subj))) continue; }
      else if (!own) {
        if (w === 'self' || (subj?.still && !other)) continue;
        if (subj && !subj.still && w !== undefined && !minds(s, w, en.own, subj)) continue;
        if (t.within) {
          const r = Number(t.within({ ...ectx(g, trigCtx(t, en, c)), src }));
          const near = (x: Unit): boolean => (t.ground && !r ? SPACE.onObj(s, i, x) : SPACE.nearObj(s, i, x, r, false));
          if (other ? SPACE.fromObj(s, i, subj?.still ? cellsOf(s.map.w, subj.sq, subj.sz) : placeOf(s, other)) > r : h === 'resolved' ? SPACE.fromObj(s, i, (c.e?.cells as Sq[]) ?? []) > r : !subj ? !whole : !(crossing ? crosses(h, subj, c.e!, near, t.spec.inside, t.ground) : near(subj))) continue;
        } else if (crossing) continue;
      }
    } else if (en.z !== undefined) {
      const within = t.ground ? SPACE.onZone : SPACE.inZone;
      const w = t.spec.who, cs = h === 'resolved' ? (c.e?.cells as Sq[] | undefined) : undefined, thing = whole && HANDLED.has(h) && c.e?.obj >= 0 ? objOf(s, c.e!.obj) : undefined;
      // What is done with an object that stands in it concerns the zone as a whole, wherever its user stands (4639).
      if (thing && SPACE.holds(s, en.z, placeOf(s, thing))) { /* it hears that */ } else if (cs ? !SPACE.holds(s, en.z, cs) : !subj ? !whole : !(crossing ? crosses(h, subj, c.e!, (x) => within(s, x, en.z!), s.zones[en.z].rim || t.spec.inside, t.ground) : within(s, subj, en.z))) continue;
      if (subj && w !== undefined && w !== 'any' && w !== 'self' && en.own >= 0 && !relates(s, w, s.units[en.own], subj)) continue;
      if (subj && sheltered(s, subj.id, en)) continue;
      if (subj && danger(en)) { if (subj.used[`mv:${en.inst!.id}`] || flag(s, 'ignoreHazard', subj.id, { e: { kind: en.r.name } })) continue; }
    } else if (subj && (sheltered(s, subj.id, en) || (ofPower(en) && quelled(s, subj)))) continue;
    else if (subj && t.who !== 'any' && t.who !== 'self' && en.own >= 0 && !relates(s, t.who, s.units[en.own], subj)) continue;
    // No rule answers the damage that it has dealt itself, however long the way round.
    if (chain?.includes(`${en.u >= 0 ? en.u : `#${en.inst?.id}`}|${t.prog}`) || barred(s, t, en)) continue;
    // A rule printed on a weapon or a natural attack speaks for that weapon alone.
    if (OWN_ATTACK.has(h) && !t.spec.byAny && hold && hold.id === c.u && !ref.aura && (en.wi >= 0 || en.nat) && src && (src.k !== 'attack' || (en.nat ? src.nat !== en.nat : src.weapon !== en.wi))) continue;
    if (OWN_CHECK.has(h) && hold && hold.id === c.u && !ref.aura && en.wi >= 0 && c.e?.with !== undefined && c.e.with !== en.wi) continue;
    const cc = trigCtx(t, en, en.wi >= 0 ? { ...c, e: { ...c.e, wi: en.wi } } : c);
    const ex: ECtx = { ...ectx(g, cc), src, ...(en.z === undefined ? {} : { z: en.z }) };
    if (t.within && hold && h === 'resolved' ? SPACE.from(s, hold, (c.e?.cells as Sq[]) ?? []) > Number(t.within(ex)) : t.within && hold && subj && hold.id !== subj.id && !SPACE.near(s, hold, subj, near(t.within(ex)), false, false, src)) continue;
    const led = t.once ? ledger(t.once, t.led, t.uses, en, whole && en.o !== undefined ? -1 : (ref.aura || !hold ? subj : hold)?.id ?? -1, ex) : null;
    // Whom it is about, if it is one copy of what several may do to them. What somebody may choose to do is their own.
    const on = t.may || en.r.spec.stack || whole ? null : hold && !ref.aura ? (!subj ? (t.who === 'self' ? hold : null) : hold.id === subj.id || (t.within && CLOCK.has(h)) ? subj : null) : subj;
    const spent = !!led && spentTrig(s, led, src, t.path);
    if (spent && !on) continue;
    if (t.if && !t.if(ex)) continue;
    if (c.e?.again && !anew(ref)) continue;
    const k: Kin | null = on && upon(t.prog, !hold || (!ref.aura && hold.id === on.id), CLOCK.has(h)) ? { f: null, u: on.id, en: ref.aura ? { ...en, r: ref.aura.rule } : en } : null;
    if (k) kin.push(k);
    if (spent) continue;
    if (t.may && hold && t.spec.cost && !affords(hold, costOf(g, hold, t.spec.cost, cc, 'trigger', undefined, t.prog))) continue;
    if (t.may && hold && !uses(s, h, hold, t)) continue;
    const f: Fired = { path: t.path, own: cc.own, hold: en.u, side: hold ? hold.side : 3, grp: hold ? hold.group : 999, v: en.inst?.v, ...(led ? { led } : {}), z: en.z, id: en.inst?.id, ...(en.o !== undefined ? { o: en.o } : {}), ...(en.inst?.fx ? { fx: en.inst.fx } : {}), ...(en.inst?.wx ? { wx: 1 as const } : {}) };
    if (k) k.f = f;
    out.push(f);
  }
  if (src?.rx.length && !only) for (const i of waiting(g, src, h, c)) out.push({ path: src.rx[i].r, own: src.rx[i].u, hold: src.rx[i].u, side: s.units[src.rx[i].u].side, grp: 0, rx: i });
  return out;
}
/** Where an object is: its squares, or that of whoever carries it. */
const placeOf = (s: State, o: Obj): Sq[] => (o.held >= 0 ? [s.units[o.held].sq] : o.cells ?? [o.sq]);
/** The rule of an object that waits for whoever is near. */
const nears = (r: { t: CTrig; en: Entry }): boolean => r.en.o !== undefined && r.en.u < 0 && !!r.t.within && !r.t.spec.whole;
/** Roles in a trigger: self holds the rule, `it` is the combatant the event is about, tgt the other one in it, by the one who caused it. */
export function trigCtx(t: CTrig, en: Entry, c: HookCtx): Ctx {
  // An object's own end is about whoever destroyed it, as its acts are about whoever uses it.
  const zoneLike = en.u < 0, doer = en.o !== undefined && zoneLike && t.at === 'destroyed', self = en.u >= 0 ? en.u : doer && en.own < 0 ? c.by ?? -1 : en.own;
  return ctx({ self: doer ? c.by ?? -1 : zoneLike ? c.u : self, own: en.own >= 0 ? en.own : self, it: c.u, tgt: c.tgt ?? (c.u !== self ? c.u : -1), by: c.by ?? (en.u >= 0 && c.u !== self ? c.u : -1), src: c.src ?? -1, e: c.e, v: en.inst?.v, ent: en.r.ent, ...(c.e?.names || en.o !== undefined ? { names: { ...c.e?.names, ...(en.o !== undefined ? { obj: en.o } : {}) } } : {}), ...(en.inst?.fx ? { fx: en.inst.fx } : {}), ...(zoneLike || t.path.includes('#aura.') || CLOCK.has(t.at) ? { rec: 1 as const } : {}), ...(t.at === 'attackDone' || t.at === 'castDone' || t.at === 'resolved' ? { late: 1 as const } : {}), ...(t.may ? {} : { ev: 1 as const }) });
}
/** What the program of a zone finds: the zone itself, its centre, and with `whole` everyone in it now. */
export function zoneNames(s: State, c: Ctx, id: number, whole = false): void {
  const i = s.zones.findIndex((z) => z.id === id), z = s.zones[i];
  if (!z) return;
  const on = z.on === undefined ? null : s.units[z.on], at = on ? on.sq : z.at ?? -1;
  c.names = { ...c.names, zone: id, home: id, ...(at >= 0 ? { point: at, mid: [at, at, on ? on.sz : z.asz ?? 1], ...(z.org === undefined ? {} : { origin: z.org }) } : {}), ...(whole ? { area: SPACE.inside(s, i) } : {}) };
}
/** What the program of an object finds: the object, where it is, and with `whole` everyone within its distance. */
export function objNames(s: State, c: Ctx, i: number, tr?: CTrig): void {
  const o = objOf(s, i);
  if (!o) return;
  const at = o.held >= 0 ? s.units[o.held].sq : o.sq;
  c.names = { ...c.names, obj: i, okind: o.kind, okey: o.key, ...(at >= 0 ? { point: at } : {}) };
  if (tr?.spec.whole && tr.within) { const r = Number(tr.within({ s, self: c.self, tgt: c.tgt, by: c.by, own: c.own, it: c.it, src: null, names: c.names, v: c.v, e: c.e })); setNamed(c, 'area', s.units.filter((u) => u.at === 'in' && !u.still && SPACE.nearObj(s, i, u, r, false)).map((u) => u.id)); }
}
const setNamed = (c: Ctx, k: string, v: unknown): void => { (c.names ??= {})[k] = v; };
const HANDLED = new Set<Hook>(['interacted', 'pickedUp', 'dropped', 'claimed']);
const OWN_CHECK = new Set<Hook>(['checkRolled', 'checkPassed', 'checkFailed', 'checkCrit']);
const CLOCK = new Set<Hook>(['roundStart', 'roundEnd', 'actStart', 'actEnd', 'monsterPhaseStart', 'monsterPhaseEnd', 'partyPhaseStart', 'partyPhaseEnd', 'moveEnd', 'enters', 'leaves']);
/** Is anything listening, among rules and commitments? */
export function listens(s: State, h: Hook): boolean {
  if (hooks(s, h).length) return true;
  if (h === 'roundEnd' || h === 'actEnd' || h === 'actStart' || h === 'roundStart') for (const u of s.units) if (u.cond.length) return true;
  if (!C.moments.has(h)) return false;
  for (const src of s.srcs) for (const d of src.rx) if (d.k === 'commit' && d.st === 0 && C.reacts.get(d.r)?.commit?.at.includes(h)) return true;
  return atMoment(s, h).length > 0;
}

/** Set by ops.ts: what a program does, read without running it. */
export const SCAN: { of: (path: string) => { harmful: boolean; heals: boolean; buffs: boolean; damaging: boolean; cures: boolean; /** The AP that it costs are spent on an attack of its user (7286). */ strikes: boolean; /** It does something to the combatant that the event is about, and to anyone else than its holder. */ it: boolean; wide: boolean; /** To whom it does something, in the words of its ops. `?`: nobody can tell. */ whom: readonly string[] } } = { of: () => ({ harmful: true, heals: false, buffs: false, damaging: false, cures: false, strikes: false, it: false, wide: false, whom: ['?'] }) };
/** The order of the effects that nobody holds (R-294): terrain, weather, hazards, and then the scenario's. What a Power or an item has laid on the ground is a hazard when it harms, and terrain otherwise. */
function world(x: Fired): number {
  const r = C.rules.get(x.path.slice(0, x.path.lastIndexOf('#'))), ent = x.path.split('#')[0], tags = r?.spec.tags ?? [];
  if (x.wx || /^(wea|cav)\./.test(ent)) return 1;
  if (tags.some((k) => k === 'dangerous' || k === 'trap')) return 2;
  if (/^(scn|sec|clock|fx)\./.test(ent)) return 3;
  const k = x.rx === undefined ? SCAN.of(C.trigs.get(x.path)!.prog) : null;
  return k && (k.harmful || k.damaging) ? 2 : 0;
}
/** The rule of the world that an effect belongs to: 1154 orders what one rule lists. */
const worldRule = (x: Fired): string => `${x.path.split('#')[0]}|${x.id ?? ''}`;
/** Could the order of these effects change anything? Two of them must be able to concern one combatant, `u` being the one the event is about, and differ in kind. */
function matters(l: Fired[], u: Uid): boolean {
  const fs = l.map((x) => {
    const k = x.rx === undefined ? SCAN.of(C.trigs.get(x.path)!.prog) : null, who = x.su ?? x.hold;
    return { x, kind: !k ? 'rx' : k.harmful || k.damaging ? 'harm' : k.heals || k.buffs ? 'help' : 'other', wide: !!k?.wide, who, it: k?.it && x.su === undefined && u >= 0 ? u : who };
  });
  return fs.some((a, i) => fs.slice(0, i).some((b) => a.x.path !== b.x.path && (a.x.side !== 3 || worldRule(a.x) !== worldRule(b.x)) && (a.kind !== b.kind || a.kind === 'other' || a.kind === 'rx') && (a.wide || b.wide || a.who === b.who || a.it === b.it || a.it === b.who || a.who === b.it)));
}

defOps({
  check(g, f) {
    const s = g.s, a = f.v as unknown as CheckArgs & { r?: CheckResult; ab1?: Ability; re?: number; luck?: number };
    const u = s.units[a.u];
    const roll = (lucky?: string | null): void => {
      const ab = (a.ab1 ??= pickAbility(g, a));
      const m = checkMods(g, a, ab);
      if (lucky) { m.dis.length = 0; m.adv.push(lucky); waive((q) => mods(s, q, a.u, { src: g.srcOpt(a.sid), tgt: a.vs ?? -1, by: a.vs ?? -1, e: checkFacts(a, ab) }), m.adv, []); }
      const adv = m.adv.length > 0 && !m.dis.length, dis = m.dis.length > 0 && !m.adv.length;
      const d = [m.nat ?? d20(g, a.u, `${a.why}: ${ab} Check`)];
      if ((adv || dis) && m.nat === null) d.push(d20(g, a.u, `${a.why}: ${ab} Check`));
      // Bonus dice are rolled once: a reroll that a rule or a Reaction gives is one of the d20. Luck rerolls the entire Check, these dice too (973, 18165).
      for (const x of m.dice) { const k = `${x.en.r.path}|${x.en.inst?.id ?? ''}`, n = ((f.v.dice ??= {})[k] ??= rollNumber(g, String(x.m.raw), x.en.r.name, x.c, { u: a.u, ent: x.en.r.ent })); m.n += n; m.parts.push({ n, why: x.en.r.name, ent: x.en.r.ent }); }
      let nat = adv ? Math.max(...d) : dis ? Math.min(...d) : d[0];
      // Masterwork (3624): once per round, a natural 1 of a Check that the weapon's own rule requires.
      const w = a.e?.with as number | undefined, fine = nat === 1 && m.nat === null && !m.auto && w !== undefined ? gear(s, u).weapons[w] : undefined;
      if (fine && (fine.traits.includes('masterwork') || fine.quals.includes('qual.w.masterwork')) && !u.used[`round:masterwork:${heldAs(u, w!)}`]) { u.used[`round:masterwork:${heldAs(u, w!)}`] = 1; nat = g.d(20, `${a.why}: ${fine.name}, Masterwork`); d.push(nat); }
      const total = nat + m.n;
      const auto = m.auto || m.crit === 0, would = auto || nat === 20 || (nat !== 1 && total >= (a.tn ?? 12)), echo = !!a.echo && nat === 2 && !auto, ok = would && !echo;
      a.r = { ok, nat, total, crit: nat === 20 || m.crit === 0 || (m.crit !== null && nat !== 1 && ok && total >= m.crit), fumble: nat === 1 && !auto, ab, auto };
      g.emit('check', { u: a.u, why: a.why, kind: a.kind, ab, d, nat, mod: m.n, parts: m.parts, adv: m.adv, dis: m.dis, total, ok, crit: a.r.crit, fumble: a.r.fumble, ent: a.ent, src: a.sid, vs: a.vs, reroll: !!f.v.again, ...(a.tn !== undefined && a.tn !== 12 ? { tn: a.tn } : {}) });
      if (echo && would) g.emit('note', { k: 'text', u: a.u, text: 'Chaotic Echo: the natural 2 fails.', ent: 'rule.8-2.sorcerous-backlash.chaotic-echo' });
    };
    const rolledNow = (): void => { f.step = 1; g.fire('checkRolled', { u: a.u, tgt: a.vs, src: a.sid, e: { ...checkFacts(a, a.r!.ab!), r: a.r!.ok ? 1 : 0, nat: a.r!.nat, n: a.r!.total } }); };
    switch (f.step) {
      case 0:
        if (u.kind === 'monster' || u.still || !u.ab && u.kind !== 'summon' && u.kind !== 'npc' && u.kind !== 'companion') {
          const ok = TERRAIN.has(a.kind) && !u.still;
          if (!ok) g.emit('check', { u: a.u, why: a.why, kind: a.kind, ok, mon: true, ent: a.ent, src: a.sid });
          return g.pop({ ok, nat: 0, total: 0, crit: false, fumble: false, mon: true });
        }
        {
          // The one Check of the user, or the first of each target, that a harmful Power or ability of a Hidden user helps or hinders (1899, 1900). Rerolls keep it.
          const src = g.srcOpt(a.sid), hb = src?.v?.hb;
          if (hb === 2 && a.u === src!.by && !src!.tg.some((t) => t !== a.u && flag(s, 'noHiddenAdv', t, { src, by: a.u, tgt: a.u }))) { (a.adv ??= []).push('Hidden'); src!.v!.hb = 0; }
          if (hb === 3 && a.u !== src!.by && !(src!.v!.hbd as Uid[] | undefined)?.includes(a.u) && (src!.tg.includes(a.u) || src!.aff.includes(a.u)) && !flag(s, 'noHiddenAdv', a.u, { src, by: src!.by, tgt: src!.by })) { (a.dis ??= []).push('Hidden'); (src!.v!.hbd ??= [] as any, (src!.v!.hbd as Uid[]).push(a.u)); }
        }
      // falls through
      case 10: {
        const ab = (a.ab1 ??= pickAbility(g, a));
        f.step = 10;
        if (choosing(g, f, a.u, CHECKS.filter((q) => (q !== 'dodge' || a.kind === 'dodge') && ((q !== 'cast' && q !== 'castAdv' && q !== 'critCast') || a.kind === 'cast')), { src: g.srcOpt(a.sid), tgt: a.vs ?? -1, by: g.srcOpt(a.sid)?.by ?? a.vs ?? -1, e: checkFacts(a, ab), may: a.may }, a.why, (a.may ??= []))) return;
        if (!a.may.length) delete a.may;
        roll();
        rolledNow();
        return;
      }
      case 1:
        // Different rules may each reroll it once, so that the others hear of the new result (R-82).
        if (a.re) { delete a.re; f.v.again = 1; roll(); rolledNow(); return; }
        if (a.twice && !a.r!.ok) { g.emit('note', { u: a.u, k: 'reroll', why: a.twice, src: a.sid }); delete a.twice; f.v.again = 1; roll(); }
        f.step = 2;
        // A Check that follows from a damage roll opens nothing: whoever answers it has committed to that before the dice (1433).
        if (f.v.open) { f.step = 3; return; }
        f.v.open = 1;
        if (C.moments.has('check') && a.kind !== 'dodge' && a.kind !== 'cast' && g.srcOpt(a.sid)?.damaging && g.srcOpt(a.sid)!.v?.total !== undefined) {
          const own = g.src(a.sid!), c: HookCtx = { u: a.u, tgt: a.vs, src: own.id, e: { ...checkFacts(a, a.r!.ab!), r: a.r!.ok ? 1 : 0, nat: a.r!.nat, n: a.r!.total } }, i = waiting(g, own, 'check', c).find((x) => settle(g, own, x));
          if (i !== undefined) { met(own.rx[i], c); g.push('rxrun', { sid: own.id, i }); }
          return;
        }
        if (anyReact(s, 'check') && (!a.r!.ok || a.r!.nat === 20)) {
          const src = openSrc(g, { k: 'check', by: a.u, ent: a.ent ?? 'rule.2-3', name: a.why, harmful: false, damaging: false, aff: [a.u, ...(a.vs !== undefined && a.vs >= 0 ? [a.vs] : []), ...(a.aff ?? [])], v: { nat: a.r!.nat, ok: a.r!.ok, kind: a.kind } });
          f.v.csid = src.id;
          g.push('window', { sid: src.id, w: 'check', e: { ...checkFacts(a, a.r!.ab!), r: a.r!.ok ? 1 : 0, nat: a.r!.nat, n: a.r!.total } });
        }
        return;
      case 2:
        take(f);
        if (f.v.csid !== undefined) { closeSrc(g, g.src(f.v.csid)); delete f.v.csid; }
        f.step = 3;
        if (a.re) { delete a.re; f.v.again = 1; roll(); rolledNow(); return; }
      // falls through
      case 3: {
        f.step = 4;
        const who = f.v.lucked ? [] : lucky(s, [a.u, ...(a.vs !== undefined ? [a.vs] : []), ...(a.aff ?? [])]);
        if (who.length) { g.push('luck', { who, title: `${a.why}: ${a.r!.nat}${a.r!.total !== a.r!.nat ? ` (total ${a.r!.total})` : ''}, ${a.r!.ok ? 'passes' : 'fails'}`, k: 'check', r: a.r, u: a.u }); return; }
        f.v.$ = -1;
      }
      // falls through
      case 4: {
        const l = take(f);
        if (typeof l === 'number' && l >= 0) { f.v.again = 1; f.v.lucked = 1; delete f.v.dice; roll(luckAdv(s, l, g.srcOpt(a.sid), a.u, 'check')); rolledNow(); return; }
        // Its limited modifiers held for every reroll. Now they are used up.
        if (CHECKED.some((q) => C.limited.has(q))) spend(g, checkMods(g, a, a.ab1!).lim, g.srcOpt(a.sid));
        // What answers the result comes before its consequences, and may pardon a failure.
        const r = a.r!, e = { ...checkFacts(a, r.ab!), r: r.ok ? 1 : 0, n: r.total, nat: r.nat };
        f.step = 5;
        g.fire(r.ok ? 'checkPassed' : 'checkFailed', { u: a.u, tgt: a.vs, src: a.sid, e });
        if (r.crit) g.fire('checkCrit', { u: a.u, tgt: a.vs, src: a.sid, e });
        return;
      }
      case 5: g.pop(a.r);
    }
  },

  /** Offers one roll to the Heroes who may spend Luck on it (2.10). Result: the Hero who does, or -1. */
  luck(g, f) {
    const s = g.s, ans = take(f);
    if (Array.isArray(ans) && ans[0] !== 'no') {
      const u = s.units[Number(ans[0])];
      u.luck--;
      g.emit('luck', { u: u.id, was: u.luck + 1, now: u.luck });
      return g.pop(u.id);
    }
    const order = sideOrder(s).filter(human);
    while (f.step < order.length) {
      const side = order[f.step++], who = lucky(s, f.v.who).filter((i) => s.units[i].side === side);
      if (!who.length) continue;
      const lead = s.parties[side]?.leader ?? who[0];
      return g.ask(side, 'luck', who.length === 1 ? who[0] : lead, f.v.title, [...who.map((i): Choice => ({ id: String(i), label: who.length > 1 ? `${s.units[i].name}: spend Luck and reroll` : 'Spend Luck and reroll', u: i, cost: { luck: 1 } })), { id: 'no', label: 'Keep it' }], { ent: 'rule.2-10', ctx: { k: f.v.k, r: f.v.r, u: f.v.u, sid: f.v.sid } });
    }
    g.pop(-1);
  },

  /** One Reaction window for one source. Each side declares one Reaction at a time until it declines. */
  window(g, f) {
    const s = g.s, src = g.srcOpt(f.v.sid), ans = take(f);
    if (!src || src.cancelled) return g.pop(0);
    const w = f.v.w as Window | 'now';
    if (f.step === 0) { if (w !== 'now' && !f.v.only) src.opened.push(w); f.step = 1; f.v.i = 0; f.v.any = 0; }
    if (Array.isArray(ans)) {
      if (ans[0] === 'no') { f.v.i++; for (const o of f.v.last as RxOption[]) if ((C.reacts.get(o.path)?.on.length ?? 1) > 1) ((src.v ??= {}).seen ??= [] as any, (src.v.seen as string[]).push(`${w}~${o.u}|${o.path}|${o.for}`)); }
      else { f.v.any++; const o = (f.v.last as RxOption[]).find((x) => x.id === ans[0])!; delete f.v.last; g.push('react', { sid: src.id, o, w, e: f.v.e, now: f.v.now }); return; }
    }
    const order = sideOrder(s);
    while (f.v.i < order.length) {
      const side = order[f.v.i];
      const opts = reactOptions(g, src, w, side, { mover: f.v.mover, reactors: f.v.reactors, e: f.v.e, only: f.v.only, now: f.v.now });
      if (!opts.length) { f.v.i++; continue; }
      if (!human(side)) { f.v.any++; g.push('react', { sid: src.id, o: opts[g.rd(opts.length, 'which Reaction', opts.map((o) => o.name))], w, e: f.v.e, now: f.v.now }); return; }
      f.v.last = opts;
      if (!f.v.told) { f.v.told = 1; g.emit('react.window', { src: src.id, w }); }
      return g.ask(side, 'react', opts[0].u, src.name, [...opts.map((o): Choice => ({ id: o.id, label: `${o.name}`, u: o.u, cost: { ap: o.ap, nrg: o.nrg }, data: { for: o.for, ent: o.ent } })), { id: 'no', label: 'No Reaction' }], { ent: src.ent, ctx: { sid: src.id, w, by: src.by, aff: [...((f.v.only as Uid[] | undefined) ?? src.aff)], mover: f.v.mover } });
    }
    g.pop(f.v.any);
  },

  /** One Reaction, from its declaration. */
  react(g, f) {
    const s = g.s, o = f.v.o as RxOption, src = g.src(f.v.sid), u = s.units[o.u];
    const base = o.path.startsWith('react.') && !C.reacts.has(o.path) ? o.path : null;
    switch (f.step) {
      case 0: {
        const r = base ? null : C.reacts.get(o.path)!;
        const sp = r?.spec;
        // Choices first: they belong to the declaration.
        if (sp?.target && !f.v.sel) { f.step = 5; g.push('sel', { u: u.id, specs: sp.target, c: ctx({ self: u.id, tgt: o.for, by: src.by, src: src.id, e: f.v.e }), title: o.name, ent: o.ent }); return; }
        src.reacted.push(u.id);
        if (o.for >= 0 && !src.protectedUnits.includes(o.for) && !(sp && protects(sp) === 'watch')) src.protectedUnits.push(o.for);
        if (sp?.bars && !src.reacted.includes(o.for)) src.reacted.push(o.for);
        const here = f.v.now as { h: string; c: HookCtx } | undefined, hold = !!r?.commit && !here && !(f.v.w === 'check' && r.commit.at.includes('check')), y = o.plus ? C.reacts.get(o.plus)! : null;
        if (sp?.limit && sp.limit !== 'source' && !hold) mark(g, rxLed(s, u, r!), src, o.path, true);
        if (y?.spec.limit && y.spec.limit !== 'source') mark(g, rxLed(s, u, y), src, y.path, true);
        g.emit('react', { u: u.id, src: src.id, ent: o.ent, name: o.name, for: o.for, ap: o.ap, nrg: o.nrg, held: hold });
        const d: Declared = { r: o.path, u: u.id, for: o.for, k: 'mark', st: 0, ap: o.ap, nrg: o.nrg, v: { sel: f.v.sel ?? null } };
        if (o.item !== undefined) d.v!.item = o.item;
        if (o.emp !== undefined) d.v!.emp = o.emp;
        if (o.by !== undefined) d.v!.by = o.by;
        if (o.plus) d.v!.plus = o.plus;
        if (here) met(d, here.c);
        if (sp?.effect?.k === 'reduce' && sp.effect.who) { const l = TARGETS.who(g, ctx({ self: u.id, tgt: o.for >= 0 ? o.for : u.id, it: u.id, by: src.by, src: src.id, sel: f.v.sel, ent: o.ent, names: pointOf(f.v.sel) }), sp.effect.who).filter((x) => src.aff.includes(x) && !src.protectedUnits.includes(x)); src.protectedUnits.push(...l); d.v!.list = l; }
        src.rx.push(d);
        const i = src.rx.length - 1;
        if (hold) { d.k = 'commit'; pay(g, u, o.ap, o.nrg, true, o.name); return g.pop(1); }
        // A Reaction Power pays through the casting sequence; everything else pays now.
        if (sp?.power && !sp.after) { d.k = 'mark'; d.st = 1; f.step = 9; g.push('cast', { u: u.id, p: sp.power, sel: f.v.sel ?? [], item: o.item, ...(o.emp !== undefined ? { emp: o.emp } : {}), ...(o.by === undefined ? {} : { by: o.by }), rx: { sid: src.id, i, for: o.for } }); return; }
        if (o.grip !== undefined) { GRIP.take(g, u, o.grip); o.w = u.weapons.findIndex((x) => x.i === o.grip); }
        if (base === REACT.reflex) d.k = 'reflex';
        payRx(g, src, d);
        pay(g, u, o.ap, o.nrg, false, o.name);
        g.fire('reactionUsed', { u: u.id, src: src.id, e: { r: o.path } });
        if (sp?.after) { d.k = 'after'; afterSrc(src, i); return g.pop(1); }
        if (base) {
          if (base === REACT.reflex) { d.k = 'reflex'; d.v = { ...d.v, w: o.w ?? -1, nat: o.nat ?? null, ...(o.w2 !== undefined ? { w2: o.w2 } : {}) }; if (f.v.w === 'leave') { d.st = 1; f.step = 9; g.push('attack', { u: u.id, w: o.w ?? -1, ...(o.w2 !== undefined ? { w2: o.w2 } : {}), nat: o.nat, how: 'melee', t: [f.v.e?.mover ?? src.by], reflex: 1, via: 1 }); return; } afterSrc(src, i); return g.pop(1); }
          if (base === REACT.dodge) { d.k = 'dodge'; if (y?.prog && !y.spec.effect) d.v!.then = 1; if (!src.damaging || src.flat) { d.st = 1; f.step = 6; g.push('check', dodgeArgs(src, u) as any); return; } return g.pop(1); }
          if (base === REACT.block) { d.k = 'block'; if (y?.prog) afterSrc(src, plusProg(src, d)); g.fire('blocked', { u: u.id, by: src.by, src: src.id }); return g.pop(1); }
          if (base === REACT.parry) { d.k = 'parry'; d.v!.w = o.w ?? 0; return g.pop(1); }
        }
        f.step = 9;
        g.push('rxrun', { sid: src.id, i });
        return;
      }
      case 5: { const sel = take(f); if (!sel) return g.pop(0); f.v.sel = sel; f.step = 0; return; }
      case 6: { const r = take(f) as CheckResult; dodgeResult(g, src, u, r); return g.pop(1); }
      default: take(f); return g.pop(1);
    }
  },

  /** Runs what a declared Reaction does, now or when its moment has come. */
  rxrun(g, f) {
    const src = g.srcOpt(f.v.sid);
    if (f.step === 0) {
      if (!src) return g.drop();
      f.step = 1;
      const d = src.rx[f.v.i], u = g.s.units[d.u];
      // It has been paid for, and a Knocked Out Hero is still a legal target (1791).
      if (d.k === 'reflex') { const foe = g.s.units[src.by]; d.st = 1; if (canReact(g.s, u) && onBoard(foe)) g.push('attack', { u: d.u, w: d.v!.w, ...(d.v!.w2 !== undefined ? { w2: d.v!.w2 } : {}), nat: d.v!.nat ?? undefined, how: 'melee', t: [src.by], reflex: 1, via: 1 }); return; }
      const r = C.reacts.get(d.r)!, sp = r.spec;
      if (sp.power && (d.k === 'commit' || d.k === 'after')) { g.push('cast', { u: d.u, p: sp.power, sel: d.v?.sel ?? [], item: d.v?.item, ...(d.v?.emp !== undefined ? { emp: d.v.emp } : {}), ...(d.v?.by === undefined ? {} : { by: d.v.by }), paid: 1, rx: { sid: src.id, i: f.v.i, for: d.for } }); return; }
      runEffect(g, src, f.v.i);
      return;
    }
    g.drop();
  },

  /** What is left when a source has finished: Reactions that waited for the end, then the commitments. */
  srcEnd(g, f) {
    const src = g.srcOpt(f.v.sid);
    if (!src) return g.drop();
    if (!f.v.r) { f.v.r = 1; riders(g, src); if (g.pending.length) return; }
    // A Reaction whose Source did no damage that it could reduce does the rest now (1433).
    const due = src.rx.findIndex((d) => d.v?.todo && d.st < 2);
    if (due >= 0) { reduced(g, src, due, Number(src.rx[due].v!.cut ?? 0), src.rx[due].for >= 0 ? src.dealt[src.rx[due].for] ?? 0 : 0); return; }
    const after = (src.v?.after as Late[] | undefined) ?? [];
    if (f.step < after.length) {
      const x = after[f.step++];
      if (typeof x === 'number') g.push('rxrun', { sid: src.id, i: x });
      else if ('x' in x) g.push('trig', { q: [], h: x.h, c: x.hc, list: [x.x], late: 1 });
      else if (!x.if || compile(x.if)(ectx(g, x.c))) g.push('prog', { c: x.c, ps: [{ p: x.p, i: 0 }] });
      return;
    }
    if (!f.v.told && !src.cancelled && src.k !== 'loss' && src.k !== 'check') {
      f.v.told = 1;
      const loud = g.s.groups.some((x) => !x.awake) && !!(src.v?.tags as string[] | undefined)?.some((t) => t === 'explosion' || t === 'sound'), hook = g.listens('resolved');
      if (loud || hook) {
        const tags = src.v?.tags as string[] | undefined, cells = tags?.some((t) => t === 'explosion' || t === 'sound') ? source(g.s, src) : touched(g.s, src);
        if (loud) NOISE.heard(g, cells, src.by);
        if (hook) g.fire('resolved', { u: src.by, src: src.id, e: { kind: src.k, cells } });
        return;
      }
    }
    closeSrc(g, src);
    g.drop();
  },

  /** Asks now about what waits for a moment that no damaging Source has brought (1435). Result: how many Reactions were taken. */
  moment(g, f) {
    const { h, c } = f.v as { h: string; c: HookCtx };
    if (f.step === 0) {
      f.step = 1;
      let src = g.srcOpt(c.src);
      if (!src) { src = openSrc(g, { k: 'rule', by: c.by ?? -1, ent: 'rule.4-5', name: c.e?.c ? C.name(`cond.${c.e.c}`) : h === 'force' ? 'Forced movement' : h === 'damaged' || h === 'lostHp' ? 'Damage' : C.name('rule.4-5'), harmful: false, damaging: false, tg: c.u >= 0 ? [c.u] : [], aff: c.u >= 0 ? [c.u] : [] }); f.v.own = src.id; }
      g.push('window', { sid: src.id, w: 'now', now: { h, c }, only: c.u >= 0 ? [c.u] : [], e: c.e });
      return;
    }
    if (f.step === 1) { f.step = 2; f.v.n = take(f) ?? 0; if (f.v.own !== undefined) { g.push('srcEnd', { sid: f.v.own }); return; } }
    g.pop(f.v.n);
  },

  /** Orders and runs what answers an event (3.6). */
  trig(g, f) {
    const s = g.s, ans = take(f);
    let list = f.v.list as Fired[] | undefined;
    if (f.v.wait !== undefined) {
      const x = list![f.v.wait];
      const t = C.trigs.get(x.path)!;
      delete f.v.wait;
      list!.splice(list!.indexOf(x), 1);
      if (Array.isArray(ans) && ans[0] === 'yes') return start(x, t);
      return;
    }
    // Felled at the end of its own activation: whatever else would trigger there does not (1776).
    const lost = f.v.h === 'actEnd' && f.v.c.u >= 0 ? s.units[f.v.c.u] : null;
    if (lost && felled(lost)) { if (list!.some((x) => x.hold === lost.id && x.path.startsWith('cond.poisoned'))) keepPoison(lost); list = f.v.list = []; }
    if (list?.length) list = f.v.list = list.filter((x) => lasts(s, f.v.h, f.v.c, x));
    // Somebody has the Check rerolled: what else would answer it hears of the new result instead (R-82).
    if (f.v.h === 'checkRolled' && list?.length && s.stack.at(-2)?.op === 'check' && s.stack.at(-2)!.v.re) list = f.v.list = [];
    if (f.v.order) { delete f.v.order; const i = Number((ans as string[])[0]); const x = list!.splice(i, 1)[0]; list!.unshift(x); f.v.chosen = 1; }
    while (!list || !list.length) {
      const q = f.v.q as { h: Hook; c: HookCtx }[];
      if (!q.length) return g.drop();
      const e = q[0] as { h: Hook; c: HookCtx; now?: 1 };
      if (!e.now && C.moments.has(e.h) && due(g, e.h, e.c)) { e.now = 1; f.v.list = []; g.push('moment', { h: e.h, c: e.c }); return; }
      q.shift();
      f.v.h = e.h; f.v.c = e.c;
      list = collect(g, e.h, e.c);
      const own = g.srcOpt(e.c.src);
      if (own && list.some((x) => C.trigs.get(x.path)?.spec.after)) list = list.filter((x) => { if (x.rx !== undefined || !C.trigs.get(x.path)?.spec.after) return true; afterSrc(own, { h: e.h, hc: e.c, x }); return false; });
      const order = sideOrder(s);
      const rank = (x: Fired): number => (x.side === 3 ? 9000 + world(x) : order.indexOf(x.side) * 1000 + (x.side === 2 ? x.grp : 0));
      list.sort((a, b) => rank(a) - rank(b));
      f.v.list = list;
    }
    // Several from one side: the leader's controller orders them, unless they are the same. Monsters of one Group and separate rules of the world leave it to the dice (1160).
    const same = list.filter((x) => x.side === list![0].side && (x.side !== 2 || x.grp === list![0].grp) && (x.side !== 3 || world(x) === world(list![0])));
    if (!f.v.chosen && same.length > 1 && matters(same, (f.v.c as HookCtx).u)) {
      if (list[0].side === 0 || list[0].side === 1) { f.v.order = 1; const lead = s.parties[list[0].side]?.leader ?? list[0].hold; return g.ask(list[0].side, 'order', lead, 'Several effects at once: which is first?', same.map((x, i): Choice => ({ id: String(i), label: nameOf(x), u: x.hold >= 0 ? x.hold : undefined })), { ent: 'rule.3-6' }); }
      if (list[0].side === 2) { const i = g.rd(same.length, 'which effect resolves first', same.map(nameOf)); const x = list.splice(i, 1)[0]; list.unshift(x); }
      if (list[0].side === 3) { const next = same.filter((x, i) => same.findIndex((y) => worldRule(y) === worldRule(x)) === i), x = next[g.rd(next.length, 'which effect resolves first', next.map(nameOf))]; list.splice(list.indexOf(x), 1); list.unshift(x); }
    }
    delete f.v.chosen;
    const x = list[0];
    if (x.rx !== undefined) {
      list.shift();
      const src = g.srcOpt((f.v.c as HookCtx).src);
      if (!src || !settle(g, src, x.rx)) return;
      met(src.rx[x.rx], f.v.c);
      if (C.reacts.get(x.path)!.spec.after) afterSrc(src, x.rx); else g.push('rxrun', { sid: src.id, i: x.rx });
      return;
    }
    const t = C.trigs.get(x.path)!;
    if (t.may && x.side !== 3 && human(x.side as Side)) {
      f.v.wait = 0;
      const cost = t.spec.cost ? { ap: t.spec.cost.ap, nrg: t.spec.cost.nrg } : undefined;
      return g.ask(x.side as Side, 'pick', x.hold, t.name, [{ id: 'yes', label: t.may, u: x.hold, cost }, { id: 'no', label: 'No' }], { ent: C.trigs.get(x.path)!.path.split('#')[0], ctx: { h: f.v.h, c: f.v.c } });
    }
    list.shift();
    start(x, t);

    function nameOf(y: Fired): string { return (y.rx !== undefined ? C.reacts.get(y.path)?.name : C.trigs.get(y.path)?.name) ?? y.path; }
    function start(y: Fired, tr: CTrig): void {
      const c = y.su === undefined ? (f.v.c as HookCtx) : { ...(f.v.c as HookCtx), u: y.su };
      const en: Entry = { r: { ent: tr.path.split('#')[0], name: tr.name } as any, u: y.hold, inst: y.v || y.fx ? ({ v: y.v, fx: y.fx } as any) : null, own: y.own, wi: -1, item: 0, z: y.z, ...(y.o !== undefined ? { o: y.o } : {}) };
      const cc = trigCtx(tr, en, c);
      if (y.hold < 0) cc.key = `#${y.id}`;
      if (y.v?.['+die']) cc.inst = y.id;
      if (y.z !== undefined && c.u >= 0) s.units[c.u].used[`mv:${y.id}`] = 1;
      if (y.z !== undefined) zoneNames(s, cc, y.id!, !!tr.spec.whole);
      if (y.o !== undefined) objNames(s, cc, y.o, tr);
      if (f.v.late) { if (y.led && spentTrig(s, y.led, g.srcOpt(c.src), tr.path)) return; cc.late = 1; }
      if (y.led) mark(g, y.led, g.srcOpt(c.src), tr.path, true);
      if (tr.spec.cost && y.hold >= 0) { const u = s.units[y.hold], used: Applied[] = [], k = costOf(g, u, tr.spec.cost, cc, 'trigger', used, tr.prog); if (!affords(u, k)) return; paid(g, u, used, g.srcOpt(c.src)); pay(g, u, k.ap, k.nrg, false, tr.name); useItems(g, u, k.items); if (k.hp) g.push('lose', { u: u.id, n: k.hp, self: 1 }); if (k.luck) { u.luck -= k.luck; g.emit('luck', { u: u.id, was: u.luck + k.luck, now: u.luck, for: tr.name, ent: tr.path.split('#')[0] }); } }
      // To rise again, or to stay in play at 0 HP, is an ability that can be answered (5189).
      if (y.hold >= 0 && anyReact(s, 'use') && (tr.undying || rises(tr.path)) && !ofPower({ r: { ent: tr.path.split('#')[0] } })) { g.push('rise', { u: y.hold, path: tr.path, c: cc }); return; }
      g.push('prog', { c: cc, ps: [{ p: tr.prog, i: 0 }] });
    }
  },
  /** A trigger that returns its holder to play, or keeps them in it. v: { u, path, c }. */
  rise(g, f) {
    const t = C.trigs.get(f.v.path)!, src = f.step ? g.srcOpt(f.v.sid) : null;
    take(f);
    if (f.step === 0) {
      f.step = 1;
      const x = openSrc(g, { k: 'ability', by: f.v.u, ent: t.path.split('#')[0], name: t.name, harmful: false, damaging: false, tg: [], aff: [], v: { tags: ['undying'] } });
      f.v.sid = x.id;
      g.push('window', { sid: x.id, w: 'use', e: { kind: t.path, ent: x.ent, what: 'trigger' } });
      return;
    }
    if (f.step === 1) { f.step = 2; if (src?.cancelled) g.emit('note', { k: 'fails', u: f.v.u, src: src.id, why: 'It is negated.' }); else g.push('prog', { c: f.v.c, ps: [{ p: t.prog, i: 0 }] }); return; }
    if (src && endSrc(g, src)) return;
    g.drop();
  },
});

/** Set by move.ts: an Explosion or a loud effect at these squares wakes the Resting groups within 6" (7626). */
export const NOISE: { heard: (g: G, cells: Sq[], by: Uid) => void } = { heard: () => {} };
/** The squares that a Source touched: its area, or else those of everyone it reached, or else its user's. */
function touched(s: State, src: Src): Sq[] {
  const cs = [...((src.v?.cells as Sq[] | undefined) ?? [])], add = adder(s, cs);
  if (!cs.length) for (const u of new Set([...src.tg, ...src.aff])) add(u);
  if (!cs.length && src.by >= 0) add(src.by);
  return cs;
}
const adder = (s: State, cs: Sq[]) => (u: Uid): void => { const x = s.units[u]; if (x && x.sq >= 0) for (const c of cellsOf(s.map.w, x.sq, x.sz)) if (!cs.includes(c)) cs.push(c); };
/** R-313: an Explosion is heard from any part of its area, and a loud effect from the combatant or the object that produces it. */
function source(s: State, src: Src): Sq[] {
  if ((src.v?.tags as string[]).includes('explosion')) return touched(s, src);
  const cs: Sq[] = [], o = src.v?.obj === undefined ? undefined : s.objs.find((x) => x.id === src.v!.obj);
  if (o && o.held < 0 && o.sq >= 0) cs.push(...(o.cells ?? [o.sq])); else if (src.by >= 0) adder(s, cs)(src.by);
  return cs;
}
/** What waits until the source has resolved: the blunt critical rider (5.3), which also takes the AP that a Knocked Out Hero has kept (1776), and the fall after a Dodge that rolled a natural 1 (5.5.2). */
function riders(g: G, src: Src): void {
  const s = g.s;
  for (const id of (src.v?.blunt as number[] | undefined) ?? []) { const u = s.units[id]; if (!onBoard(u)) continue; if (u.kind !== 'monster' && u.ap > 0) loseAp(g, u, 1, 'blunt Critical Hit'); else if (!ko(u)) addCond(g, u, 'prone', { by: src.by, src, ent: 'rule.5-3' }); }
  for (const id of (src.v?.dodgeFall as number[] | undefined) ?? []) { const u = s.units[id]; if (onBoard(u) && !ko(u)) addCond(g, u, 'prone', { by: -1, ent: REACT.dodge }); }
}
export const dodgeArgs = (src: Src, u: Unit): CheckArgs => ({ u: u.id, ab: 'DEX', kind: 'dodge', why: `Dodge (${src.name})`, ent: REACT.dodge, sid: src.id, vs: src.by, cap: 5, against: 'dodge', ...twice(src, u), e: { ent: REACT.dodge, what: whatOf(src.ent, src), resists: src.area ? ['area'] : [], rx: 1 } });
const plusOf = (src: Src, k: Declared['k'], u: Uid): Declared | undefined => src.rx.find((d) => d.k === k && d.u === u && d.v?.plus);
const twice = (src: Src, u: Unit): { twice?: string } => { const r = C.reacts.get(String(plusOf(src, 'dodge', u.id)?.v!.plus)); return r?.spec.effect?.k === 'reroll' ? { twice: r.name } : {}; };
/** The program of a rule that was bought together with a core Reaction (ReactSpec.with). */
export function plusProg(src: Src, d: Declared): { p: string; c: Ctx } { const r = C.reacts.get(String(d.v!.plus))!; return { p: r.prog!, c: ctx({ self: d.u, tgt: src.by, by: src.by, src: src.id, ent: r.rule.ent, rx: 1 }) }; }
/** What a Parry that has succeeded brings besides its Riposte. */
export const parryPlus = (src: Src | null, u: Uid): { p: string; c: Ctx } | null => { const d = src && plusOf(src, 'parry', u); return d && C.reacts.get(String(d.v!.plus))?.prog ? plusProg(src, d) : null; };
export function dodgeResult(g: G, src: Src, u: Unit, r: CheckResult): void {
  src.dodged[u.id] = r.ok ? 1 : 0;
  g.emit('dodge', { u: u.id, by: src.by, src: src.id, ok: r.ok, nat: r.nat });
  const d = r.ok ? plusOf(src, 'dodge', u.id) : undefined;
  if (d && C.reacts.get(String(d.v!.plus))?.prog) afterSrc(src, plusProg(src, d));
  if (r.ok) g.fire('dodged', { u: u.id, by: src.by, src: src.id, e: { k: src.k } });
  else if (r.fumble) ((src.v ??= {}).dodgeFall ??= [] as any, (src.v.dodgeFall as number[]).push(u.id));
}

/** The name `point` of a Reaction that chose a place. */
const pointOf = (sel: any): Record<string, any> => { const at = (sel as { at?: Sq; sq?: Sq[] }[] | undefined)?.map((x) => x.at ?? x.sq?.[0]).find((x) => x !== undefined); return at === undefined ? {} : { point: at }; };
/** The roles in the program of a Reaction. What it has waited for is `it`, and `tgt` too when it protects nobody. */
function rxCtx(src: Src, d: Declared, r: CReact, x: Partial<Ctx> = {}): Ctx {
  const v = d.v ?? {}, ev = v.ev as { u: Uid; tgt: Uid | null; by: Uid | null; e: Record<string, any> | null } | undefined, on = ev && ev.u >= 0 && ev.u !== d.u ? ev.u : -1;
  return ctx({ self: d.u, tgt: d.for >= 0 && (d.for !== d.u || on < 0) ? d.for : on >= 0 ? on : src.by, by: ev?.by ?? src.by, it: ev ? ev.u : d.for, src: src.id, sel: (v.sel as any[]) ?? undefined, ent: r.rule.ent, rx: 1, names: { ...pointOf(v.sel), ...((v.names as any) ?? {}) }, ...(ev?.e ? { e: ev.e } : {}), ...(v.emp !== undefined ? { emp: Number(v.emp) } : {}), ...(v.fx !== undefined ? { fx: Number(v.fx) } : {}), ...(r.spec.after ? { late: 1 as const } : {}), ...x });
}
/** What a Reaction that reduces damage does once the amount is known (1433). */
export function reduced(g: G, src: Src, i: number, n: number, left: number): void {
  const d = src.rx[i], r = C.reacts.get(d.r)!;
  delete d.v!.todo;
  g.push('prog', { c: rxCtx(src, d, r, { e: { n, left } }), ps: [{ p: r.prog!, i: 0 }] });
}
/** The immediate effect of a Reaction on its source, then its own program. `cast`: what the casting of its Power has settled. */
export function runEffect(g: G, src: Src, i: number, cast?: { names?: Record<string, any>; fx?: number; emp?: number }): void {
  const d = src.rx[i], r = C.reacts.get(d.r)!, sp = r.spec, u = g.s.units[d.u];
  d.st = 1;
  if (cast) Object.assign((d.v ??= {}), cast);
  const e = sp.effect;
  if (r.prog && e?.k === 'reduce') (d.v ??= {}).todo = 1;
  else if (r.prog) g.push('prog', { c: rxCtx(src, d, r), ps: [{ p: r.prog, i: 0 }] });
  switch (e?.k) {
    case 'cancel': src.cancelled = true; g.emit('note', { k: 'cancelled', src: src.id, u: d.u, ent: r.rule.ent }); break;
    case 'redirect': {
      const to = e.to === 'self' ? d.u : (d.v?.sel as any[])?.[0]?.u?.[0] ?? -1;
      if (to < 0) break;
      const swap = (l: Uid[]): void => { const k = l.indexOf(d.for); if (k >= 0) l[k] = to; else l.push(to); };
      swap(src.tg); swap(src.aff);
      (src.v ??= {}).redirected = 1;
      if (!src.protectedUnits.includes(to)) src.protectedUnits.push(to);
      g.emit('note', { k: 'redirect', src: src.id, u: d.for, to, ent: r.rule.ent });
      break;
    }
    case 'reduce': d.k = 'reduce'; d.st = 0; (d.v ??= {}).roll = e.roll; d.v.types = (e.types as any) ?? null; if (e.for === 'area') d.v.area = 1; break;
    case 'ward': src.ward.push(d.for >= 0 ? d.for : d.u); break;
    case 'reroll': rerollBelow(g, e.adv ? r.name : undefined); break;
    case 'dodge': d.k = 'dodge'; d.st = 0; break;
    case 'block': d.k = 'block'; d.st = 0; break;
    case 'parry': d.k = 'parry'; d.st = 0; (d.v ??= {}).w ??= parryWith(g.s, u, !src.melee)[0]?.w ?? 0; break;
  }
}
/** The Check nearest to the top of the stack: the one that a program answers. */
export const checkBelow = (g: G): Frame | null => { for (let i = g.s.stack.length - 1; i >= 0; i--) if (g.s.stack[i].op === 'check') return g.s.stack[i]; return null; };
/** Marks that Check for one more roll. `adv`: with Advantage, for this reason. */
export function rerollBelow(g: G, adv?: string): void {
  const f = checkBelow(g);
  if (f) { f.v.re = 1; if (adv) f.v.adv = [...(f.v.adv ?? []), adv]; }
}
export { whyFlag };
