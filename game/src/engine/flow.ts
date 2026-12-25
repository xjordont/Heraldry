// Checks, Luck, Reaction windows, declared Reactions, and triggers: the parts that every attack and Power share.
import { C, type CReact, type CTrig } from './content.ts';
import { defOps, take, type G, type HookCtx } from './core.ts';
import { D, type PowerProfile } from './data.ts';
import { num, type ECtx } from './expr.ts';
import { ability, auraHas, best, flag, globals, hasCond, hooks, memo, mods, relates, spend, sum, why as whyFlag, zoneEntries, entries, type Entry, type Part } from './query.ts';
import { SPACE } from './query.ts';
import { addCond, armed, attacksOf, canReact, expire, cond, felled, keepPoison, freeAp, freeNrg, gear, granted, hasTrait, human, isEnemy, ko, loseAp, onBoard, reachOf, ready, sideOrder, spendAp, spendNrg, swimming, touchUsed } from './unit.ts';
import { PHYSICAL, type Ability, type Choice, type CondName, type Cost, type Declared, type Frame, type Hook, type Side, type Src, type Sq, type SrcKind, type State, type Uid, type Unit, type Window } from './types.ts';

/* ------------------------------------------------------------------ context */

/** Plain context of a program: what ECtx is made from. Lives in frames. */
export interface Ctx { self: Uid; tgt: Uid; by: Uid; own: Uid; it: Uid; src: number; names?: Record<string, any>; v?: Record<string, number>; e?: Record<string, any>; sel?: any[]; ent?: string; emp?: number; opts?: string[]; /** Runs as a Reaction: attacks it grants are outside the chain. */ rx?: 1; /** A recurring or delayed effect: its own Source, which nobody can Dodge (5.5.2). */ rec?: 1; /** Runs once the attack or Power has resolved: its damage is a separate Source (5.4.1). */ late?: 1; /** Runs because something happened, not because its owner chose it (5.4.2). */ ev?: 1 }
export const ctx = (o: Partial<Ctx>): Ctx => ({ self: -1, tgt: -1, by: -1, own: o.self ?? -1, it: -1, src: -1, ...o });
export const ectx = (g: G, c: Ctx): ECtx => ({ s: g.s, self: c.self, tgt: c.tgt, by: c.by, own: c.own, it: c.it, src: g.srcOpt(c.src), names: c.names, v: c.v, e: c.e });

/* ------------------------------------------------------------------ sources */

export function makeSrc(o: Partial<Src> & { k: SrcKind; by: Uid; ent: string }): Src {
  return { id: -1, name: C.name(o.ent), side: -1, harmful: true, damaging: true, area: false, melee: false, ranged: false, types: [], tg: [], aff: [], reacted: [], protectedUnits: [], rx: [], pool: {}, dodged: {}, ward: [], opened: [], dealt: {}, ...o } as Src;
}
export function openSrc(g: G, o: Partial<Src> & { k: SrcKind; by: Uid; ent: string }): Src {
  const src = makeSrc(o);
  src.id = g.id();
  if (src.side === -1 && src.by >= 0) src.side = g.s.units[src.by].side;
  g.s.srcs.push(src);
  g.emit('src.start', { src: src.id, by: src.by, k: src.k, ent: src.ent, name: src.name, tg: [...src.tg], aff: [...src.aff] });
  return src;
}
/** Things that wait until the source has finished: a ranged Reflex Attack, Counter Attack, and the like. */
export const afterSrc = (src: Src, i: number): void => { const v = (src.v ??= {}); ((v.after ??= []) as number[]).push(i); };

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
  /** Facts for modifiers: what it resists ('frightened', 'weather', 'power'), power id, object kind, ... */
  against?: string;
  e?: Record<string, any>;
}
export interface CheckResult { ok: boolean; nat: number; total: number; crit: boolean; fumble: boolean; auto?: boolean; mon?: boolean; ab?: Ability }

function checkMods(g: G, a: CheckArgs, ab: Ability): { n: number; parts: Part[]; adv: string[]; dis: string[]; auto: boolean; lim: ReturnType<typeof mods> } {
  const s = g.s, u = s.units[a.u], parts: Part[] = [], adv = [...(a.adv ?? [])], dis = [...(a.dis ?? [])];
  const src = g.srcOpt(a.sid);
  const c = { src, tgt: a.vs ?? -1, by: src?.by ?? a.vs ?? -1, e: { ab, against: a.against ?? a.kind, kind: a.kind, ...a.e } };
  let score = u.ab ? ability(s, u, ab) : 0;
  if (a.cap !== undefined && score > a.cap) score = a.cap;
  parts.push({ n: score, why: ab, ent: '' });
  let n = score;
  if (ab === 'DEX') { const p = gear(s, u).dexPen; if (p) { n += p; parts.push({ n: p, why: 'DEX Pen', ent: 'rule.7-10' }); } }
  n += sum(s, 'check', a.u, c, parts);
  if (a.kind === 'dodge') n += sum(s, 'dodge', a.u, c, parts);
  if (a.kind === 'cast') n += sum(s, 'cast', a.u, c, parts);
  for (const b of a.bonus ?? []) { n += b.n; parts.push({ n: b.n, why: b.why, ent: '' }); }
  const lim = [...mods(s, 'check', a.u, c), ...(a.kind === 'dodge' ? mods(s, 'dodge', a.u, c) : [])];
  const take2 = (q: 'checkAdv' | 'checkDis' | 'castAdv' | 'castDis', to: string[]): void => { for (const m of mods(s, q, a.u, c)) { to.push(m.en.r.name); lim.push(m); } };
  take2('checkAdv', adv); take2('checkDis', dis);
  if (a.kind === 'cast') { take2('castAdv', adv); take2('castDis', dis); }
  if (a.sight && hasCond(u, 'blinded')) dis.push('Blinded');
  if (a.vs !== undefined && a.vs >= 0 && cond(u, 'frightened')?.of === a.vs) dis.push('Frightened');
  if ((ab === 'STR' || ab === 'DEX') && swimming(s, u) && best(s, 'swim', u.id, 'max') === null && !flag(s, 'ignoreTerrain', u.id, { e: { kind: 'water' } })) dis.push('Deep Water');
  return { n, parts: parts.filter((p) => p.n || p.ent === ''), adv, dis, auto: flag(s, 'checkAuto', a.u, c), lim };
}
/** The ability a combatant would choose when a rule offers several. */
export function pickAbility(g: G, a: CheckArgs): Ability {
  if (!Array.isArray(a.ab)) return a.ab;
  let bestAb = a.ab[0], v = -99;
  for (const x of a.ab) { const m = checkMods(g, a, x); const e = m.n * 2 + (m.adv.length && !m.dis.length ? 7 : 0) - (m.dis.length && !m.adv.length ? 7 : 0); if (e > v) { v = e; bestAb = x; } }
  return bestAb;
}
/** Chance out of 400 that a Check passes, for previews and bots. */
export function checkOdds(g: G, a: CheckArgs): number {
  const u = g.s.units[a.u];
  if (u.kind === 'monster') return a.kind === 'terrain' || a.kind === 'climb' || a.kind === 'jump' || a.kind === 'slip' ? 400 : 0;
  const m = checkMods(g, a, pickAbility(g, a));
  if (m.auto) return 400;
  let need = 12 - m.n;
  need = Math.max(2, Math.min(20, need));
  const p = 21 - need;
  const ad = (m.adv.length ? 1 : 0) - (m.dis.length ? 1 : 0);
  return ad === 0 ? p * 20 : ad > 0 ? 400 - (20 - p) * (20 - p) : p * p;
}
const TERRAIN = new Set(['terrain', 'climb', 'jump', 'slip']);

/* --------------------------------------------------------------------- Luck */

export const lucky = (s: State, ids: Uid[]): Uid[] => (s.rules.luck ? [...new Set(ids)].filter((i) => i >= 0 && s.units[i].kind === 'hero' && s.units[i].luck > 0 && s.units[i].at !== 'dead' && s.units[i].at !== 'gone') : []);

/* ------------------------------------------------------------------- windows */

export const REACT = { dodge: 'react.dodge', block: 'react.block', parry: 'react.parry', reflex: 'react.reflex-attack' } as const;
export interface RxOption { id: string; u: Uid; path: string; for: Uid; name: string; ap: number; nrg: number; w?: number; nat?: string; item?: number; ent: string;
  /** Learn to Play only (16172): the item taken in hand for 0 AP just before this Reaction. */
  grip?: number }

interface RxCand { u: Uid; r: CReact; power?: string; item?: number }
/** Every combatant that has a Reaction for a window. */
function candidates(s: State, w: Window): RxCand[] {
  return memo(s, `rx:${w}`, () => {
    const out: RxCand[] = [];
    for (const u of s.units) {
      if (u.at === 'dead' || u.at === 'gone') continue;
      for (const en of entries(s, u.id)) for (const r of en.r.reacts) if (r.on === w) out.push({ u: u.id, r });
      for (const p of u.powers) { const r = C.powers.get(p)?.react; if (r && r.on === w) out.push({ u: u.id, r, power: p }); }
      u.items.forEach((it, i) => { if (it.q > 0 && it.e.startsWith('scr.')) { const r = C.powers.get(it.e)?.react; if (r && r.on === w) out.push({ u: u.id, r, power: it.e, item: i }); } });
    }
    return out;
  });
}
export const anyReact = (s: State, w: Window): boolean => candidates(s, w).length > 0;

/** Set by cast.ts: why a Power cannot be cast now, and its costs. */
export const CAST: { blocked: (g: G, u: Unit, id: string, item?: number) => string | null; cost: (s: State, u: Unit, p: PowerProfile, item?: number, emp?: number) => { ap: number; nrg: number }; info: (id: string) => PowerProfile } = { blocked: () => 'not loaded', cost: () => ({ ap: 0, nrg: 0 }), info: (id) => D.power(id) };
/** Set by legal.ts: does this target specification have a legal choice for this user? */
export const TARGETS: { any: (g: G, u: Unit, specs: any[], c: Ctx) => boolean } = { any: () => true };

export const limitKey = (limit: string, path: string): string => `${limit}:${path}`;
export function costOf(g: G, u: Unit, cost: Cost, c: Ctx, kind: string): { ap: number; nrg: number; hp: number; luck: number } {
  const e = { src: g.srcOpt(c.src), tgt: c.tgt, e: { kind, ent: c.ent } };
  return { ap: Math.max(0, (cost.ap ?? 0) + sum(g.s, 'costAp', u.id, e)), nrg: cost.nrg ? Math.max(1, cost.nrg + sum(g.s, 'costNrg', u.id, e)) : 0, hp: cost.hp === undefined ? 0 : num(cost.hp, ectx(g, c)), luck: cost.luck ?? 0 };
}
/** 1055: in their own activation, nobody who is Stunned or Sleeping can spend AP. */
const dazed = (u: Unit): boolean => u.acting && (hasCond(u, 'stunned') || hasCond(u, 'sleeping'));
export const affords = (u: Unit, c: { ap: number; nrg: number; hp?: number; luck?: number }): boolean => freeAp(u) >= c.ap && (c.ap <= 0 || !dazed(u)) && freeNrg(u) >= c.nrg && (!c.hp || u.hp >= c.hp) && (!c.luck || u.luck >= c.luck);

/** Can this melee attack of `u` reach `t` now, ignoring who may react? Set by space.ts. */
export const REACHES: { melee: (s: State, a: Unit, b: Unit, r: number) => boolean; targetable: (s: State, a: Unit, b: Unit, melee: boolean) => string | null } = { melee: () => false, targetable: () => null };

/** Set by actors.ts: melee weapons that a Hero could take in hand at once, and taking one. */
export const GRIP: { melee: (s: State, u: Unit) => number[]; take: (g: G, u: Unit, i: number) => void } = { melee: () => [], take: () => {} };

export function parryWith(s: State, u: Unit): { w: number; shield?: boolean }[] {
  const out: { w: number; shield?: boolean }[] = [];
  const gr = gear(s, u);
  gr.weapons.forEach((p, i) => { if (!ready(u, i, 'parry') && !p.traits.includes('ranged')) if (hasTrait(p, 'parrying') || flag(s, 'canParry', u.id, { src: { weapon: i } as Src })) out.push({ w: i }); });
  if (gr.shield && /buckler/i.test(gr.shield.name)) out.push({ w: -1, shield: true });
  return out;
}
export const mayBlock = (s: State, u: Unit): boolean => !!gear(s, u).shield && !flag(s, 'noShield', u.id) || (u.kind === 'hireling' && !!u.x?.shieldAd);

/** A Reaction that grants an attack needs a weapon for it that is in hand and loaded (1289). True when it has none, unless the attack is only a part of it that no weapon of theirs could ever make. */
function emptyHanded(s: State, u: Unit, prog: string): boolean {
  const ops = C.progs.get(prog) ?? [];
  for (const o of ops) if (o.op === 'attack' && o.who === 'self' && !o.if) { const l = attacksOf(s, u).filter((k) => granted(o, k)); if (l.length ? !l.some((k) => armed(u, k)) : ops.length === 1) return true; }
  return false;
}
/** Every legal Reaction of one side to a source, for one window. */
export function reactOptions(g: G, src: Src, w: Window, side: Side, extra: { mover?: Uid; reactors?: Uid[]; e?: Record<string, any> } = {}): RxOption[] {
  const s = g.s, out: RxOption[] = [];
  if (src.noReact || src.cancelled) return out;
  const able = (u: Unit): boolean => u.side === side && !src.reacted.includes(u.id) && canReact(s, u);
  const push = (u: Unit, path: string, forU: Uid, name: string, ap: number, nrg: number, x: Partial<RxOption> = {}): void => { out.push({ id: `${u.id}|${path}|${forU}`, u: u.id, path, for: forU, name, ap, nrg, ent: path, ...x }); };
  const coreCost = (u: Unit, path: string, t: Uid): number => Math.max(0, 1 + sum(s, 'costAp', u.id, { src, tgt: t, e: { kind: path, ent: path } }));
  if (w === 'declare' || w === 'resolve') {
    for (const id of src.aff) {
      const u = s.units[id];
      if (!able(u) || src.protectedUnits.includes(id)) continue;
      const physical = src.damaging && src.types.some((t) => PHYSICAL.has(t));
      if (physical && mayBlock(s, u) && !hasCond(u, 'prone')) { const ap = coreCost(u, REACT.block, id); if (freeAp(u) >= ap) push(u, REACT.block, id, 'Block', ap, 0); }
      if (src.harmful && !src.noDodge && src.by >= 0 && src.by !== id && (src.k === 'attack' || src.k === 'power' || src.k === 'scroll' || src.k === 'ability' || src.k === 'item')) { const ap = coreCost(u, REACT.dodge, id); if (freeAp(u) >= ap) push(u, REACT.dodge, id, 'Dodge', ap, 0); }
      if (physical && src.k === 'attack' && src.melee && !hasCond(u, 'prone')) for (const p of parryWith(s, u)) { const ap = coreCost(u, REACT.parry, id); if (freeAp(u) >= ap) push(u, REACT.parry, id, p.shield ? 'Parry (Buckler)' : gear(s, u).weapons.length > 1 ? `Parry (${gear(s, u).weapons[p.w].name})` : 'Parry', ap, 0, { id: `${id}|${REACT.parry}:${p.w}|${id}`, w: p.w }); }
    }
    if (src.k === 'attack' && src.ranged && !src.viaReaction && src.by >= 0 && s.units[src.by].acting) reflex(s.units[src.by]);
  }
  if (w === 'leave' && extra.mover !== undefined) reflex(s.units[extra.mover]);
  function reflex(foe: Unit): void {
    for (const u of s.units) {
      if (!able(u) || !isEnemy(s, u, foe) || (extra.reactors && !extra.reactors.includes(u.id))) continue;
      if (flag(s, 'noReflex', foe.id, { src, by: u.id }) || flag(s, 'noAttack', u.id, { tgt: foe.id })) continue;
      if (REACHES.targetable(s, u, foe, true)) continue;
      const ap = coreCost(u, REACT.reflex, foe.id);
      if (freeAp(u) < ap) continue;
      const as = attacksOf(s, u).filter((a) => a.how === 'melee' && !(a.w >= 0 && ready(u, a.w)) && REACHES.melee(s, u, foe, reachOf(s, u, a.p)));
      for (const a of as) push(u, REACT.reflex, -1, as.length > 1 ? `Reflex Attack (${a.p.name})` : 'Reflex Attack', ap, 0, { id: `${u.id}|${REACT.reflex}:${a.nat ?? a.w}|-1`, w: a.w, nat: a.nat });
      if (s.rules.freeGear && !as.length && u.kind === 'hero') for (const i of GRIP.melee(s, u)) if (REACHES.melee(s, u, foe, 2)) push(u, REACT.reflex, -1, `Reflex Attack (${u.items[i].name ?? C.name(u.items[i].e)})`, ap, 0, { id: `${u.id}|${REACT.reflex}:g${i}|-1`, grip: i });
    }
  }
  const cand = w === 'resolve' && src.damaging && candidates(s, 'declare').length ? [...candidates(s, w), ...candidates(s, 'declare')] : candidates(s, w);
  for (const k of cand) {
    const u = s.units[k.u];
    if (!able(u)) continue;
    const r = k.r, sp = r.spec;
    if (sp.limit && u.used[limitKey(sp.limit, r.path)]) continue;
    if (k.power && CAST.blocked(g, u, k.power, k.item)) continue;
    const mk = (forU: Uid): void => {
      const c = ctx({ self: u.id, tgt: forU >= 0 ? forU : src.aff[0] ?? -1, by: src.by, src: src.id, ent: r.rule.ent, e: extra.e });
      if (r.if && !r.if({ ...ectx(g, c), src })) return;
      const cost = k.power ? CAST.cost(s, u, CAST.info(k.power), k.item) : costOf(g, u, sp.cost, c, 'react');
      if (!affords(u, cost)) return;
      if (sp.target && !TARGETS.any(g, u, sp.target, c)) return;
      if (r.prog && emptyHanded(s, u, r.prog)) return;
      push(u, r.path, forU, r.name, cost.ap, cost.nrg, { item: k.item, ent: r.rule.ent });
    };
    const prot = sp.protects ?? (sp.effect && (sp.effect.k === 'cancel' || sp.effect.k === 'reroll' || sp.effect.k === 'none') ? 'none' : sp.effect ? 'self' : 'none');
    if (prot === 'none') mk(-1);
    else if (prot === 'self') { if (src.aff.includes(u.id) && !src.protectedUnits.includes(u.id)) mk(u.id); } else for (const t of src.aff) { if (src.protectedUnits.includes(t)) continue; const x = s.units[t]; if (sp.who && !relates(s, sp.who === 'self' ? 'self' : sp.who, u, x)) continue; mk(t); }
  }
  return out;
}

/** Pays for a Reaction, or commits its cost. */
function pay(g: G, u: Unit, ap: number, nrg: number, hold: boolean, why: string): void {
  if (hold) { u.apHeld += ap; u.nrgHeld += nrg; if (ap || nrg) g.emit('held', { u: u.id, ap, nrg, why }); return; }
  spendAp(g, u, ap, why); spendNrg(g, u, nrg, why);
  assault(g, u);
}
/** 10171: a Hero whose Reaction leaves them at 0 AP before they activate triggers Relentless Assault. Set by battle.ts. */
export const ASSAULT: { check: (g: G, u: Unit) => void } = { check: () => {} };
const assault = (g: G, u: Unit): void => { if (u.kind === 'hero' && u.ap <= 0 && !u.acted && !u.acting) ASSAULT.check(g, u); };

/** The committed Reactions of a source that wait for `when` and concern combatant `u` (any when u is -1). */
export function waiting(src: Src, when: string, u: Uid): number[] {
  const out: number[] = [];
  src.rx.forEach((d, i) => { if (d.k !== 'commit' || d.st !== 0) return; const r = C.reacts.get(d.r); if (r?.spec.commit !== when) return; if (u >= 0 && d.for >= 0 ? d.for !== u : u >= 0 && d.u !== u) return; out.push(i); });
  return out;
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
  if (r.spec.limit) touchUsed(u, limitKey(r.spec.limit, d.r));
  pay(g, u, d.ap, d.nrg, false, r.name);
  g.fire('reactionUsed', { u: d.u, src: src.id, e: { r: d.r } });
  return true;
}
/** Releases what was never spent and takes the source off the table. */
export function closeSrc(g: G, src: Src): void {
  for (const d of src.rx) if (d.k === 'commit' && d.st === 0) { const u = g.s.units[d.u]; u.apHeld = Math.max(0, u.apHeld - d.ap); u.nrgHeld = Math.max(0, u.nrgHeld - d.nrg); d.st = 2; g.emit('react.release', { u: d.u, src: src.id, ent: C.reacts.get(d.r)?.rule.ent, ap: d.ap, nrg: d.nrg }); }
  const i = g.s.srcs.indexOf(src);
  if (i >= 0) g.s.srcs.splice(i, 1);
  if (src.v?.tmp) expire(g, { t: 'src', id: src.id });
  g.emit('src.end', { src: src.id, by: src.by, ent: src.ent });
}

/* ------------------------------------------------------------------ triggers */

/** Hooks a Knocked Out holder still answers about themselves. */
const LATE = new Set<Hook>(['zeroBefore', 'zeroAfter', 'wounded', 'died', 'attached', 'removed', 'condGained', 'condEnded', 'damaged', 'lostHp', 'healed', 'roundEnd', 'roundStart', 'battleEnd', 'attackDone', 'defeats']);
interface Fired { path: string; own: Uid; hold: Uid; side: Side | 3; grp: number; v?: Record<string, number>; rx?: number; key: string; z?: number; /** Combatant that a round's event reaches through an Aura or a zone. */ su?: Uid; /** The attached rule or the zone that it comes from. */ id?: number }
/** May what this combatant holds answer the event? What is Knocked Out answers for itself, and still wears what works at the start or the end of a round (1039, 1134). */
const answers = (h: Hook, u: Uid, hold: Unit, round: boolean): boolean => (hold.id === u ? hold.at !== 'dead' && hold.at !== 'gone' && (hold.hp > 0 || LATE.has(h)) : hold.at === 'in' && (hold.hp > 0 || (round && LATE.has(h))));
/** Is what answered the event still there when its turn comes? One before it may have ended it, or taken its holder off the board (1069, 1134, 1787). */
function lasts(s: State, h: Hook, c: HookCtx, x: Fired): boolean {
  if (x.rx !== undefined) return true;
  if (x.path.startsWith('cond.')) { const u = s.units[x.hold]; return (u.at === 'in' || u.at === 'swallowed') && hasCond(u, x.path.slice(5, x.path.indexOf('#')) as CondName); }
  return (x.hold < 0 || answers(h, c.u, s.units[x.hold], c.u < 0)) && hooks(s, h).some((r) => r.t.path === x.path && r.en.u === x.hold && (r.en.inst?.id === x.id || (x.hold >= 0 && !r.en.r.spec.stack)));
}

/** Did this way through the board go into (or out of) an area? */
function crosses(s: State, h: Hook, u: Unit, trail: Sq[], inside: (x: Unit) => boolean): boolean {
  void s;
  let was = inside({ ...u, sq: trail[0], at: 'in' });
  for (let i = 1; i < trail.length; i++) { const now = inside({ ...u, sq: trail[i], at: 'in' }); if (h === 'enters' ? now && !was : was && !now) return true; was = now; }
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
      if (!r?.on.length || (h === 'actEnd' && k.c === 'poisoned' && k.until?.t === 'actEnd' && k.until.n > u.acts)) continue;
      for (const t of r.on) if (t.at === h) out.push({ path: t.path, own: k.by, hold: u.id, side: u.side, grp: u.group, v: { d: k.d ?? 0 }, key: '' });
    }
  }
}
/** An event of the round itself reaches everyone in an Aura or a zone, one by one, in the order of 3.6. */
function reachesAll(g: G, h: Hook, c: HookCtx): Fired[] {
  const out: Fired[] = [];
  for (const side of sideOrder(g.s)) for (const u of g.s.units) if (u.side === side && u.at === 'in') out.push(...collect(g, h, { ...c, u: u.id }, true).map((x) => ({ ...x, su: u.id })));
  return out;
}
function collect(g: G, h: Hook, c: HookCtx, only = false): Fired[] {
  const s = g.s, out: Fired[] = [];
  if (!only) { fromConds(g, h, c, out); if (c.u < 0 && CLOCK.has(h) && hooks(s, h).some((r) => r.aura || r.en.z !== undefined)) out.push(...reachesAll(g, h, c)); }
  const subj = c.u >= 0 ? s.units[c.u] : null;
  const src = g.srcOpt(c.src);
  const crossing = (h === 'enters' || h === 'leaves') && !!c.e?.trail;
  for (const ref of hooks(s, h)) {
    const { t, en } = ref;
    const hold = en.u >= 0 ? s.units[en.u] : null;
    if (only && !ref.aura && en.z === undefined) continue;
    // A Boss resolves its own start-of-activation abilities once each round (10175).
    if (h === 'actStart' && c.e?.later && en.u === c.u) continue;
    if (hold) {
      if (!answers(h, c.u, hold, c.u < 0 || only)) continue;
      if (ref.aura) { if (!subj || !(crossing ? crosses(s, h, subj, c.e!.trail as Sq[], (x) => auraHas(s, ref, x)) : auraHas(s, ref, subj))) continue; } else if (subj ? !relates(s, t.who, hold, subj) : t.who === 'self' && c.u >= 0) continue;
    } else if (en.z !== undefined) { if (!subj || !(crossing ? crosses(s, h, subj, c.e!.trail as Sq[], (x) => SPACE.inZone(s, x, en.z!)) : SPACE.inZone(s, subj, en.z))) continue; if (danger(en)) { if (subj.used[`mv:${en.inst!.id}`] || flag(s, 'ignoreHazard', subj.id, { e: { kind: en.r.name } })) continue; } } else if (subj && t.who !== 'any' && t.who !== 'self' && en.own >= 0 && !relates(s, t.who, s.units[en.own], subj)) continue;
    // A rule printed on a weapon or a natural attack speaks for that weapon alone.
    if (OWN_ATTACK.has(h) && hold && hold.id === c.u && !ref.aura && (en.wi >= 0 || en.nat) && src && (src.k !== 'attack' || (en.nat ? src.nat !== en.nat : src.weapon !== en.wi))) continue;
    const cc = trigCtx(t, en, en.wi >= 0 ? { ...c, e: { ...c.e, wi: en.wi } } : c);
    const ex: ECtx = { ...ectx(g, cc), src };
    if (t.within && hold && subj && hold.id !== subj.id && !SPACE.near(s, hold, subj, Number(t.within(ex)), false)) continue;
    const key = t.once ? limitKey(t.once, t.path) : '';
    const led = ref.aura || !hold ? subj : hold;
    if (key && led?.used[key]) continue;
    if (t.if && !t.if(ex)) continue;
    if (t.may && hold && t.spec.cost && !affords(hold, costOf(g, hold, t.spec.cost, cc, 'trigger'))) continue;
    if (t.may && hold && hold.side !== 2 && (hold.hp <= 0 && !LATE.has(h))) continue;
    out.push({ path: t.path, own: cc.own, hold: en.u, side: hold ? hold.side : 3, grp: hold ? hold.group : 999, v: en.inst?.v, key, z: en.z, id: en.inst?.id });
  }
  if (src && !only) for (const i of waiting(src, h, c.u)) out.push({ path: src.rx[i].r, own: src.rx[i].u, hold: src.rx[i].u, side: s.units[src.rx[i].u].side, grp: 0, rx: i, key: '' });
  return out;
}
/** Roles in a trigger: self holds the rule, `it` is the combatant the event is about, tgt the other one in it, by the one who caused it. */
function trigCtx(t: CTrig, en: Entry, c: HookCtx): Ctx {
  const self = en.u >= 0 ? en.u : en.own;
  const zoneLike = en.u < 0;
  return ctx({ self: zoneLike ? c.u : self, own: en.own >= 0 ? en.own : self, it: c.u, tgt: c.tgt ?? (c.u !== self ? c.u : -1), by: c.by ?? (en.u >= 0 && c.u !== self ? c.u : -1), src: c.src ?? -1, e: c.e, v: en.inst?.v, ent: en.r.ent, ...(zoneLike || t.path.includes('#aura.') || CLOCK.has(t.at) ? { rec: 1 as const } : {}), ...(t.at === 'attackDone' || t.at === 'castDone' ? { late: 1 as const } : {}), ...(t.may ? {} : { ev: 1 as const }) });
}
const OWN_ATTACK = new Set<Hook>(['attackDeclared', 'attackRolled', 'attackCrit', 'attackMissed', 'attackDamaged', 'attackDone', 'dealtDamage', 'defeats']);
const CLOCK = new Set<Hook>(['roundStart', 'roundEnd', 'actStart', 'actEnd', 'monsterPhaseStart', 'monsterPhaseEnd', 'partyPhaseStart', 'partyPhaseEnd', 'moveEnd', 'enters', 'leaves']);
/** Is anything listening, among rules and commitments? */
export function listens(s: State, h: Hook): boolean {
  if (hooks(s, h).length) return true;
  if (h === 'roundEnd' || h === 'actEnd' || h === 'actStart' || h === 'roundStart') for (const u of s.units) if (u.cond.length) return true;
  for (const src of s.srcs) for (const d of src.rx) if (d.k === 'commit' && d.st === 0 && C.reacts.get(d.r)?.spec.commit === h) return true;
  return false;
}

/** Set by ops.ts: what a program does, read without running it. */
export const SCAN: { of: (path: string) => { harmful: boolean; heals: boolean; buffs: boolean; damaging: boolean } } = { of: () => ({ harmful: true, heals: false, buffs: false, damaging: false }) };
/** Could the order of these effects change anything? Two of them must concern one combatant, and differ in kind. */
function matters(l: Fired[]): boolean {
  const kind = (x: Fired): string => { if (x.rx !== undefined) return 'rx'; const k = SCAN.of(C.trigs.get(x.path)!.prog); return k.harmful || k.damaging ? 'harm' : k.heals || k.buffs ? 'help' : 'other'; };
  const at = new Map<string, { kind: string; path: string }>();
  for (const x of l) { const who = String(x.su ?? x.hold), k = kind(x), y = at.get(who); if (y && y.path !== x.path && (y.kind !== k || k === 'other' || k === 'rx')) return true; at.set(who, { kind: k, path: x.path }); }
  return false;
}

defOps({
  check(g, f) {
    const s = g.s, a = f.v as unknown as CheckArgs & { r?: CheckResult; ab1?: Ability; re?: number; luck?: number };
    const u = s.units[a.u];
    const roll = (): void => {
      const ab = (a.ab1 ??= pickAbility(g, a));
      const m = checkMods(g, a, ab);
      const adv = m.adv.length > 0 && !m.dis.length, dis = m.dis.length > 0 && !m.adv.length;
      const d = [g.d(20, `${a.why}: ${ab} Check`)];
      if (adv || dis) d.push(g.d(20, `${a.why}: ${ab} Check`));
      const nat = adv ? Math.max(...d) : dis ? Math.min(...d) : d[0];
      const total = nat + m.n;
      const ok = m.auto || nat === 20 || (nat !== 1 && total >= 12);
      a.r = { ok, nat, total, crit: nat === 20, fumble: nat === 1 && !m.auto, ab, auto: m.auto };
      if (m.lim.length) spend(s, m.lim);
      g.emit('check', { u: a.u, why: a.why, kind: a.kind, ab, d, nat, mod: m.n, parts: m.parts, adv: m.adv, dis: m.dis, total, ok, crit: a.r.crit, fumble: a.r.fumble, ent: a.ent, src: a.sid, vs: a.vs, reroll: !!f.v.again });
    };
    switch (f.step) {
      case 0:
        if (u.kind === 'monster' || !u.ab && u.kind !== 'summon' && u.kind !== 'npc' && u.kind !== 'companion') {
          const ok = TERRAIN.has(a.kind);
          if (!ok) g.emit('check', { u: a.u, why: a.why, kind: a.kind, ok, mon: true, ent: a.ent, src: a.sid });
          return g.pop({ ok, nat: 0, total: 0, crit: false, fumble: false, mon: true });
        }
        {
          // The one Check that a harmful Power or ability of a Hidden user helps or hinders (1899, 1900). Rerolls keep it.
          const src = g.srcOpt(a.sid), hb = src?.v?.hb;
          if (hb === 2 && a.u === src!.by) { (a.adv ??= []).push('Hidden'); src!.v!.hb = 0; }
          if (hb === 3 && a.u !== src!.by && (src!.tg.includes(a.u) || src!.aff.includes(a.u))) { (a.dis ??= []).push('Hidden'); src!.v!.hb = 0; }
        }
        roll();
        f.step = 1;
        g.fire('checkRolled', { u: a.u, tgt: a.vs, src: a.sid, e: { ab: a.r!.ab, kind: a.kind, against: a.against ?? a.kind, r: a.r!.ok ? 1 : 0, nat: a.r!.nat, n: a.r!.total } });
        return;
      case 1:
        if (a.re) { delete a.re; f.v.again = 1; roll(); f.step = 3; return; }
        f.step = 2;
        if (anyReact(s, 'check') && (!a.r!.ok || a.r!.nat === 20)) {
          const src = openSrc(g, { k: 'check', by: a.u, ent: a.ent ?? 'rule.2-3', name: a.why, harmful: false, damaging: false, aff: [a.u, ...(a.vs !== undefined && a.vs >= 0 ? [a.vs] : []), ...(a.aff ?? [])], v: { nat: a.r!.nat, ok: a.r!.ok, kind: a.kind } });
          f.v.csid = src.id;
          g.push('window', { sid: src.id, w: 'check', e: { ab: a.r!.ab, kind: a.kind, against: a.against ?? a.kind, r: a.r!.ok ? 1 : 0, nat: a.r!.nat } });
        }
        return;
      case 2:
        take(f);
        if (f.v.csid !== undefined) { closeSrc(g, g.src(f.v.csid)); delete f.v.csid; }
        f.step = 3;
        if (a.re) { delete a.re; f.v.again = 1; roll(); }
      // falls through
      case 3: {
        f.step = 4;
        const who = lucky(s, [a.u, ...(a.vs !== undefined ? [a.vs] : []), ...(a.aff ?? [])]);
        if (who.length) { g.push('luck', { who, title: `${a.why}: ${a.r!.nat}${a.r!.total !== a.r!.nat ? ` (total ${a.r!.total})` : ''}, ${a.r!.ok ? 'passes' : 'fails'}`, k: 'check', r: a.r, u: a.u }); return; }
        f.v.$ = -1;
      }
      // falls through
      case 4: {
        const l = take(f);
        if (typeof l === 'number' && l >= 0) { f.v.again = 1; roll(); }
        const r = a.r!, e = { ab: r.ab, kind: a.kind, against: a.against ?? a.kind, n: r.total, nat: r.nat };
        g.pop(r);
        g.fire(r.ok ? 'checkPassed' : 'checkFailed', { u: a.u, tgt: a.vs, src: a.sid, e });
        if (r.crit) g.fire('checkCrit', { u: a.u, tgt: a.vs, src: a.sid, e });
      }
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
    const w = f.v.w as Window;
    if (f.step === 0) { src.opened.push(w); f.step = 1; f.v.i = 0; f.v.any = 0; }
    if (Array.isArray(ans)) {
      if (ans[0] === 'no') f.v.i++;
      else { f.v.any++; const o = (f.v.last as RxOption[]).find((x) => x.id === ans[0])!; delete f.v.last; g.push('react', { sid: src.id, o, w, e: f.v.e }); return; }
    }
    const order = sideOrder(s);
    while (f.v.i < order.length) {
      const side = order[f.v.i];
      const opts = reactOptions(g, src, w, side, { mover: f.v.mover, reactors: f.v.reactors, e: f.v.e });
      if (!opts.length) { f.v.i++; continue; }
      if (!human(side)) { f.v.any++; g.push('react', { sid: src.id, o: opts[g.rd(opts.length, 'which Reaction', opts.map((o) => o.name))], w, e: f.v.e }); return; }
      f.v.last = opts;
      if (!f.v.told) { f.v.told = 1; g.emit('react.window', { src: src.id, w }); }
      return g.ask(side, 'react', opts[0].u, src.name, [...opts.map((o): Choice => ({ id: o.id, label: `${o.name}`, u: o.u, cost: { ap: o.ap, nrg: o.nrg }, data: { for: o.for, ent: o.ent } })), { id: 'no', label: 'No Reaction' }], { ent: src.ent, ctx: { sid: src.id, w, by: src.by, aff: [...src.aff], mover: f.v.mover } });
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
        if (o.for >= 0 && !src.protectedUnits.includes(o.for)) src.protectedUnits.push(o.for);
        const hold = !!sp?.commit;
        if (sp?.limit && !hold) touchUsed(u, limitKey(sp.limit, o.path));
        g.emit('react', { u: u.id, src: src.id, ent: o.ent, name: o.name, for: o.for, ap: o.ap, nrg: o.nrg, held: hold });
        const d: Declared = { r: o.path, u: u.id, for: o.for, k: 'mark', st: 0, ap: o.ap, nrg: o.nrg, v: { sel: f.v.sel ?? null } };
        if (o.item !== undefined) d.v!.item = o.item;
        src.rx.push(d);
        const i = src.rx.length - 1;
        if (hold) { d.k = 'commit'; pay(g, u, o.ap, o.nrg, true, o.name); return g.pop(1); }
        // A Reaction Power pays through the casting sequence; everything else pays now.
        if (sp?.power && !sp.after) { d.k = 'mark'; d.st = 1; f.step = 9; g.push('cast', { u: u.id, p: sp.power, sel: f.v.sel ?? [], item: o.item, rx: { sid: src.id, i, for: o.for } }); return; }
        if (o.grip !== undefined) { GRIP.take(g, u, o.grip); o.w = u.weapons.findIndex((x) => x.i === o.grip); }
        pay(g, u, o.ap, o.nrg, false, o.name);
        g.fire('reactionUsed', { u: u.id, src: src.id, e: { r: o.path } });
        if (sp?.after) { d.k = 'after'; afterSrc(src, i); return g.pop(1); }
        if (base) {
          if (base === REACT.reflex) { d.k = 'reflex'; d.v = { w: o.w ?? -1, nat: o.nat ?? null }; if (f.v.w === 'leave') { d.st = 1; f.step = 9; g.push('attack', { u: u.id, w: o.w ?? -1, nat: o.nat, how: 'melee', t: [f.v.e?.mover ?? src.by], reflex: 1, via: 1 }); return; } afterSrc(src, i); return g.pop(1); }
          if (base === REACT.dodge) { d.k = 'dodge'; if (!src.damaging || src.flat) { d.st = 1; f.step = 6; g.push('check', dodgeArgs(src, u) as any); return; } return g.pop(1); }
          if (base === REACT.block) { d.k = 'block'; g.fire('blocked', { u: u.id, by: src.by, src: src.id }); return g.pop(1); }
          if (base === REACT.parry) { d.k = 'parry'; d.v = { w: o.w ?? 0 }; return g.pop(1); }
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
      if (d.k === 'reflex') { const foe = g.s.units[src.by]; d.st = 1; if (canReact(g.s, u) && onBoard(foe) && !ko(foe)) g.push('attack', { u: d.u, w: d.v!.w, nat: d.v!.nat ?? undefined, how: 'melee', t: [src.by], reflex: 1, via: 1 }); return; }
      const r = C.reacts.get(d.r)!, sp = r.spec;
      if (sp.power && (d.k === 'commit' || d.k === 'after')) { g.push('cast', { u: d.u, p: sp.power, sel: d.v?.sel ?? [], item: d.v?.item, paid: 1, rx: { sid: src.id, i: f.v.i, for: d.for } }); return; }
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
    const after = (src.v?.after as number[] | undefined) ?? [];
    if (f.step < after.length) { g.push('rxrun', { sid: src.id, i: after[f.step++] }); return; }
    closeSrc(g, src);
    g.drop();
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
    if (f.v.order) { delete f.v.order; const i = Number((ans as string[])[0]); const x = list!.splice(i, 1)[0]; list!.unshift(x); f.v.chosen = 1; }
    while (!list || !list.length) {
      const q = f.v.q as { h: Hook; c: HookCtx }[];
      if (!q.length) return g.drop();
      const e = q.shift()!;
      f.v.h = e.h; f.v.c = e.c;
      list = collect(g, e.h, e.c);
      const order = sideOrder(s);
      const rank = (x: Fired): number => (x.side === 3 ? 9999 : order.indexOf(x.side) * 1000 + (x.side === 2 ? x.grp : 0));
      list.sort((a, b) => rank(a) - rank(b));
      f.v.list = list;
    }
    // Several from one side: the leader's controller orders them, unless they are the same.
    const same = list.filter((x) => x.side === list![0].side && (x.side !== 2 || x.grp === list![0].grp));
    if (!f.v.chosen && same.length > 1 && matters(same)) {
      if (list[0].side === 0 || list[0].side === 1) { f.v.order = 1; const lead = s.parties[list[0].side]?.leader ?? list[0].hold; return g.ask(list[0].side, 'order', lead, 'Several effects at once: which is first?', same.map((x, i): Choice => ({ id: String(i), label: nameOf(x), u: x.hold >= 0 ? x.hold : undefined })), { ent: 'rule.3-6' }); }
      if (list[0].side === 2) { const i = g.rd(same.length, 'which effect resolves first', same.map(nameOf)); const x = list.splice(i, 1)[0]; list.unshift(x); }
    }
    delete f.v.chosen;
    const x = list[0];
    if (x.rx !== undefined) {
      list.shift();
      const src = g.srcOpt((f.v.c as HookCtx).src);
      if (!src || !settle(g, src, x.rx)) return;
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
      const en: Entry = { r: { ent: tr.path.split('#')[0], name: tr.name } as any, u: y.hold, inst: y.v ? ({ v: y.v } as any) : null, own: y.own, wi: -1, item: 0, z: y.z };
      const cc = trigCtx(tr, en, c);
      if (y.z !== undefined && c.u >= 0) s.units[c.u].used[`mv:${y.id}`] = 1;
      const led = y.hold >= 0 && !tr.path.includes('#aura.') ? s.units[y.hold] : c.u >= 0 ? s.units[c.u] : null;
      if (y.key && led) touchUsed(led, y.key);
      if (tr.spec.cost && y.hold >= 0) { const u = s.units[y.hold], k = costOf(g, u, tr.spec.cost, cc, 'trigger'); if (!affords(u, k)) return; pay(g, u, k.ap, k.nrg, false, tr.name); if (k.hp) g.push('lose', { u: u.id, n: k.hp, self: 1 }); if (k.luck) u.luck -= k.luck; }
      g.push('prog', { c: cc, ps: [{ p: tr.prog, i: 0 }] });
    }
  },
});

/** What waits until the source has resolved: the blunt critical rider (5.3) and the fall after a Dodge that rolled a natural 1 (5.5.2). */
function riders(g: G, src: Src): void {
  const s = g.s;
  for (const id of (src.v?.blunt as number[] | undefined) ?? []) { const u = s.units[id]; if (!onBoard(u) || ko(u)) continue; if (u.kind !== 'monster' && u.ap > 0) loseAp(g, u, 1, 'blunt Critical Hit'); else addCond(g, u, 'prone', { by: src.by, src, ent: 'rule.5-3' }); }
  for (const id of (src.v?.dodgeFall as number[] | undefined) ?? []) { const u = s.units[id]; if (onBoard(u) && !ko(u)) addCond(g, u, 'prone', { by: -1, ent: REACT.dodge }); }
}
export const dodgeArgs = (src: Src, u: Unit): CheckArgs => ({ u: u.id, ab: 'DEX', kind: 'dodge', why: `Dodge (${src.name})`, ent: REACT.dodge, sid: src.id, vs: src.by, cap: 5, against: 'dodge' });
export function dodgeResult(g: G, src: Src, u: Unit, r: CheckResult): void {
  src.dodged[u.id] = r.ok ? 1 : 0;
  g.emit('dodge', { u: u.id, by: src.by, src: src.id, ok: r.ok, nat: r.nat });
  if (r.ok) g.fire('dodged', { u: u.id, by: src.by, src: src.id, e: { k: src.k } });
  else if (r.fumble) ((src.v ??= {}).dodgeFall ??= [] as any, (src.v.dodgeFall as number[]).push(u.id));
}

/** The immediate effect of a Reaction on its source, then its own program. */
export function runEffect(g: G, src: Src, i: number): void {
  const d = src.rx[i], r = C.reacts.get(d.r)!, sp = r.spec, u = g.s.units[d.u];
  const c = ctx({ self: d.u, tgt: d.for >= 0 ? d.for : src.by, by: src.by, src: src.id, sel: (d.v?.sel as any[]) ?? undefined, ent: r.rule.ent, rx: 1, ...(sp.after ? { late: 1 as const } : {}) });
  d.st = 1;
  const e = sp.effect;
  if (r.prog) g.push('prog', { c, ps: [{ p: r.prog, i: 0 }] });
  switch (e?.k) {
    case 'cancel': src.cancelled = true; g.emit('note', { k: 'cancelled', src: src.id, u: d.u, ent: r.rule.ent }); break;
    case 'redirect': {
      const to = e.to === 'self' ? d.u : (d.v?.sel as any[])?.[0]?.u?.[0] ?? -1;
      if (to < 0) break;
      const swap = (l: Uid[]): void => { const k = l.indexOf(d.for); if (k >= 0) l[k] = to; else l.push(to); };
      swap(src.tg); swap(src.aff);
      if (!src.protectedUnits.includes(to)) src.protectedUnits.push(to);
      g.emit('note', { k: 'redirect', src: src.id, u: d.for, to, ent: r.rule.ent });
      break;
    }
    case 'reduce': d.k = 'reduce'; d.st = 0; (d.v ??= {}).roll = e.roll; d.v.types = (e.types as any) ?? null; if (e.for === 'area') d.v.area = 1; break;
    case 'ward': src.ward.push(d.for >= 0 ? d.for : d.u); break;
    case 'reroll': rerollBelow(g); break;
    case 'dodge': d.k = 'dodge'; d.st = 0; break;
    case 'block': d.k = 'block'; d.st = 0; break;
    case 'parry': d.k = 'parry'; d.st = 0; (d.v ??= {}).w ??= parryWith(g.s, u)[0]?.w ?? 0; break;
  }
}
/** Marks the Check nearest to the top of the stack for one more roll. */
export function rerollBelow(g: G): void {
  for (let i = g.s.stack.length - 1; i >= 0; i--) if (g.s.stack[i].op === 'check') { (g.s.stack[i] as Frame).v.re = 1; return; }
}
export { whyFlag };
