// Casting Powers and reading scrolls (8.2, 7.15), activated abilities and items, and tradition backlash.
import { AIMS, C, nestOf, type CAct, type CPower } from './content.ts';
import { defOps, G, take } from './core.ts';
import { D, type PowerProfile } from './data.ts';
import { compile, test, type ECtx } from './expr.ts';
import { affords, aim, anyReact, ASSAULT, CAST, SWAP, costOf, useItems, ctx, ectx, openSrc, rises, runEffect, zoneNames, type CheckResult, type Ctx } from './flow.ts';
import { typesOf, unhide } from './attack.ts';
import { DMG, PLUS, scan, setName, sqName } from './ops.ts';
import { asks, entries, flag, gearOff, hasCond, ledger, lurking, mark, mods, named, paid, price, spentTrig, tidy, useless, type Applied, type Entry, touch, type Led } from './query.ts';
import { cellsOf } from './geom.ts';
import { capNo, did, useCaps } from './object.ts';
import { besideZone, covered, dist, inZone, on, losToSq, squaresBeside, zoneCells } from './space.ts';
import { AUTO, effectOf, lookCtx, middle, rangeOfSpec, relation, resolveWho, selCells, selHits, selNo, shapeOf, unitChoices, unitNo } from './target.ts';
import { addCond, attach, cut, endCond, freeAp, freeNrg, gear, helpless, human, isAlly, isEnemy, loseAp, loseNrg, spendAp, spendNrg, touchUsed } from './unit.ts';
import { wakeGroup } from './move.ts';
import type { ActSpec, Choice, DmgType, Json, Obj, Op, PowerPick, PowerSpec, Sel, SizeCode, Sq, Src, State, TargetSpec, Tradition, Uid, Unit } from './types.ts';

export const isScroll = (id: string): boolean => id.startsWith('scr.');
export const info = (id: string): PowerProfile => (isScroll(id) ? D.scroll(id)! : D.power(id));
export const castAbility = (t: Tradition): 'INT' | 'SPI' => (t === 'arcane' || t === 'psychic' ? 'INT' : 'SPI');

/** Context in which a Power's targets and numbers are read. */
export function castCtx(id: string, u: Unit, emp = -1, opts?: string[]): Ctx {
  const e = emp >= 0 ? C.powers.get(id)?.spec.emp?.[emp] : undefined;
  const c = ctx({ self: u.id, tgt: u.id, by: u.id, ent: id, ...(opts?.length ? { opts } : {}) });
  if (e) { c.emp = emp; setName(c, 'emp', emp + 1); for (const k in e.set ?? {}) setName(c, k, e.set![k]); }
  return c;
}
/** Empower values may be expressions: they are worked out for the caster. */
export function settleNames(s: State, c: Ctx): Ctx { for (const k in c.names ?? {}) if (typeof c.names![k] === 'string') c.names![k] = compile(c.names![k])(lookCtx(s, c)); return c; }
export const specsOf = (spec: PowerSpec, emp = -1): TargetSpec[] => (emp >= 0 && spec.emp?.[emp]?.target) || spec.target || [];

/** What a rule that casts a Power puts in the place of its printed costs. */
export interface OwnCost { ap?: number; nrg?: number; /** Its text allows Empower although it costs no NRG. */ emp?: boolean }
export const actCost = (a: CAct): OwnCost => ({ ap: a.spec.cost.ap ?? 0, nrg: a.spec.cost.nrg ?? 0, ...(a.spec.power?.empower ? { emp: true } : {}) });
/** 5360: a rule that grants a Power without spending NRG allows none of its Empower options, unless it says so. */
export const empNo = (own: OwnCost | undefined): string | null => (own?.nrg === 0 && !own.emp ? 'It is cast without spending NRG, so it cannot be Empowered.' : null);
const TRADS = ['arcane', 'divine', 'druidic', 'psychic', 'sorcery'];
/** A Power by its id, or by the short name under which a Hero keeps a choice of creation ('spell-shield', 2355). No two Powers share one. */
const powerId = (x: string): string => { if (!C.powers.has(x)) for (const t of TRADS) if (C.powers.has(`pow.${t}.${x}`)) return `pow.${t}.${x}`; return x; };
/** The Powers that a rule can cast for somebody, whether or not anything else prevents it now. `by`: the path of the act or the op. */
export function castable(s: State, u: Unit, k: PowerPick, by: string, x: ECtx): string[] {
  const l = k.p === undefined ? [...new Set([...u.powers, ...Object.keys(u.used).filter((y) => y.startsWith('act:ok:')).map((y) => y.slice(7))])] : [powerId(String(compile(k.p)(x)))];
  return l.filter((p) => {
    if (!C.powers.has(p) || isScroll(p)) return false;
    if (k.with === undefined) return true;
    const y = info(p);
    return !!compile(k.with)({ ...x, e: { ...x.e, ...effectOf(p), ent: p, tier: y.tier, trad: y.trad, ap: y.ap, nrg: y.nrg, done: u.used[`act:ok:${p}`] ?? 0, again: u.used[`act:by:${by}:${p}`] ?? 0 } });
  });
}
/** The Powers behind an act with `power`. */
export const actPowers = (s: State, u: Unit, a: CAct): string[] => castable(s, u, a.spec.power!, a.path, lookCtx(s, actCtx(s, u, a)));
/** Why an act cannot cast this Power now, whatever its target, or null. */
export const actCastNo = (g: G, u: Unit, a: CAct | undefined, id: string, react = false): string | null => (!a?.spec.power || !actPowers(g.s, u, a).includes(id) ? 'Not with this.' : actNo(g, u, a) ?? castNo(g.s, u, id, undefined, react, true));

/** Why a Power or scroll cannot be cast now, whatever its target, or null. `any`: a rule casts it, so it need not be known. */
export function castNo(s: State, u: Unit, id: string, item?: number, react = false, any = false): string | null {
  const p = C.powers.get(id);
  if (!p) return 'This Power is not in the game.';
  if (!on(u)) return 'Not on the board.';
  if (helpless(s, u)) return 'Cannot act.';
  const x = info(id), scr = isScroll(id);
  if (!react && p.spec.react) return 'A Reaction: it waits for its trigger.';
  if (react && !p.spec.react) return 'Not a Reaction.';
  if (scr) {
    if (u.kind !== 'hero' && !flag(s, 'custom', u.id, { e: { k: 'readsScrolls' } })) return 'Only Heroes read scrolls.';
    if (item === undefined || !u.items[item] || u.items[item].q <= 0) return 'No such scroll.';
    if (u.used['round:scroll'] && !flag(s, 'custom', u.id, { e: { k: 'moreScrolls' } })) return 'One scroll each round.';
  } else {
    if (!any && !u.powers.includes(id) && item === undefined) return 'Power not known.';
    if (hasCond(u, 'silenced')) return 'Silenced.';
  }
  const g = gear(s, u), metal = !flag(s, 'custom', u.id, { e: { k: 'castInMetal', trad: x.trad } });
  if (metal && (x.trad === 'arcane' || x.trad === 'druidic') && g.castAny) return 'Metal equipment prevents it.';
  if (metal && x.trad === 'sorcery' && g.castChest) return 'Metal Chest armour prevents it.';
  if (s.zones.some((z) => z.seal && inZone(s, u, z))) return 'No magic works here.';
  if (asks(s, 'noPower')) { const c = { e: { ...effectOf(id), scroll: scr } }; if (named(s, 'noPower', u.id, x.trad, c)) { const by = mods(s, 'noPower', u.id, c)[0]?.en.r.name; return by && !/[a-z]\.[a-z]/.test(by) ? `${by} prevents that.` : 'A rule prevents it.'; } }
  // A ban on casting does not stop a scroll (D-533).
  if ((!scr && u.x?.[`no:${x.trad}`] === s.round) || u.x?.[`no:${id}`] === s.round) return 'Not again this round.';
  if (p.spec.limit && u.used[`${p.spec.limit}:cast:${id}`]) return SPENT_WHY[p.spec.limit];
  // 1195: a Power that costs 0 AP is an action of 0 AP (5771), unless a Reaction or another rule casts it.
  if (!react && !any && !p.spec.limit && u.used[`act:free:${id}`] && castCost(s, u, id).ap <= 0) return 'Once each activation.';
  if (p.spec.if && !compile(p.spec.if)(lookCtx(s, castCtx(id, u)))) return 'Its conditions are not met.';
  return null;
}
/** What a Power or a scroll costs now. `used` collects the modifiers that a real casting uses up. */
export function castCost(s: State, u: Unit, id: string, emp = -1, used?: Applied[], own?: OwnCost): { ap: number; nrg: number } {
  const p = info(id), P = C.powers.get(id), sp = P?.spec, sc = scan(P?.prog ?? ''), se = emp >= 0 && P?.emp[emp]?.prog ? scan(P.emp[emp].prog!) : sc, scr = isScroll(id);
  const c = { e: { kind: scr ? 'scroll' : 'power', ent: id, tier: p.tier, trad: p.trad, react: !!sp?.react, ap: scr ? 1 : p.ap, nrg: scr ? 0 : p.nrg, damaging: sc.damaging || se.damaging, heals: sc.heals || se.heals, cures: sc.cures || se.cures, harmful: sp?.harmful ?? sc.harmful } };
  if (scr) return { ap: price(s, 'costAp', u.id, 1, 0, c, used), nrg: 0 };
  const more = emp >= 0 ? sp?.emp?.[emp]?.nrg ?? 0 : 0;
  // "0 AP" and "0 NRG" are what they say, whatever else changes the costs of Powers, except where the rule lets Empower options and other modifiers in (2355).
  const base = own?.nrg ?? p.nrg, nrg = own?.nrg === 0 && !own.emp ? 0 : price(s, 'costNrg', u.id, base, base ? 1 : 0, c, used);
  return { ap: own?.ap === 0 ? 0 : price(s, 'costAp', u.id, own?.ap ?? p.ap, 0, c, used), nrg: nrg + (more ? price(s, 'costNrg', u.id, more, 0, { e: { ...c.e, kind: 'empower' } }, used) : 0) };
}
CAST.info = info;
CAST.blocked = (g, u, id, item, by) => (by === undefined ? castNo(g.s, u, id, item, true) : actCastNo(g, u, C.acts.get(by), id, true));
CAST.cost = (s, u, p, by, emp) => castCost(s, u, p.id, emp, undefined, by === undefined ? undefined : actCost(C.acts.get(by)!));

CAST.pool = (s, u, a) => actPowers(s, u, a);
/** Reads the state for a question, and nothing hears of it. */
export const probe = (s: State): G => { const g = new G(s); g.listens = () => false; return g; };

/** Everything about one declaration of a Power, or why it is not legal. */
export function castDeclNo(s: State, u: Unit, d: { p: string; sel: Sel[]; emp?: number; opts?: string[]; item?: number; by?: string }): string | null {
  const act = d.by === undefined ? undefined : C.acts.get(d.by), no = d.by === undefined ? castNo(s, u, d.p, d.item) : actCastNo(probe(s), u, act, d.p);
  if (no) return no;
  const sp = C.powers.get(d.p)!.spec, emp = d.emp ?? -1;
  if (emp >= 0 && (!sp.emp?.[emp] || isScroll(d.p))) return 'No such Empower option.';
  if (emp >= 0 && act) { const no = empNo(actCost(act)); if (no) return no; }
  const k = castCost(s, u, d.p, emp, undefined, act && actCost(act));
  if (freeAp(u, isScroll(d.p) ? 'scroll' : 'power') < k.ap) return `Needs ${k.ap} AP.`;
  if (freeNrg(u) < k.nrg) return `Needs ${k.nrg} NRG.`;
  const c = settleNames(s, castCtx(d.p, u, emp, d.opts));
  for (const o of d.opts ?? []) { const x = sp.opts?.find((y) => y.id === o); if (!x) return 'No such option.'; if (x.if && !test(x.if, lookCtx(s, c))) return `${x.label}: not possible.`; }
  return selNo(s, u, specsOf(sp, emp), d.sel, c);
}
/** 7.15: does this Hero have the class and Level for a Power of this tier? */
export const access = (u: Unit, trad: Tradition, tier: number): boolean => (u.cls ? (D.access(u.cls, u.lvl)?.[trad] ?? 0) >= Math.max(1, tier) : false);

export interface Reached { /** The centre of its area: the origin, and the block of squares around it. */ mid?: [Sq, Sq, SizeCode]; tg: Uid[]; aff: Uid[]; area: Uid[]; cells: Sq[] | null; point: Sq; /** The object that was chosen first. */ obj?: Obj }
/** Whom the choices reach now. */
export function reached(s: State, u: Unit, specs: TargetSpec[], sels: Sel[], c: Ctx): Reached {
  const r: Reached = { tg: [], aff: [], area: [], cells: null, point: -1 };
  specs.forEach((t, i) => {
    const sel = sels[i] ?? {};
    if (t.t === 'self') { r.tg.push(u.id); return; }
    for (const x of sel.u ?? []) if (!r.tg.includes(x)) r.tg.push(x);
    if (sel.sq?.length && r.point < 0) r.point = sel.sq[0];
    if (t.t === 'object' && sel.o?.length) r.obj ??= s.objs.find((x) => x.id === sel.o![0]);
    if (t.t === 'area') { const cs = selCells(s, u, t, sel, c); if (!r.cells) { r.cells = cs; if (sel.at !== undefined && r.point < 0) { r.point = sel.at; r.mid = middle(s, shapeOf(s, t, c), sel.at, sel.rot); } } for (const x of selHits(s, u, t, sel, c, cs)) if (!r.area.includes(x)) r.area.push(x); }
  });
  r.aff = [...new Set([...r.tg, ...r.area])];
  return r;
}
/** Fills the names that programs use for areas and points, and for a chosen object: the one at hand, though a Check about it is no Interact Check (`aimed`). */
export function place(c: Ctx, r: Reached): void { if (r.obj && c.names?.obj === undefined) { setName(c, 'obj', r.obj.id); setName(c, 'okind', r.obj.kind); setName(c, 'okey', r.obj.key); setName(c, 'aimed', 1); } setName(c, 'area', r.area); if (r.cells) setName(c, 'cells', r.cells); if (r.point >= 0) setName(c, 'point', r.point); if (r.mid) setName(c, 'mid', r.mid); c.tgt = r.tg[0] ?? r.area[0] ?? c.self; }
const extraAff = (g: G, c: Ctx, who: string[] | undefined, aff: Uid[]): Uid[] => { for (const w of who ?? []) for (const x of resolveWho(g, c, w)) if (!aff.includes(x)) aff.push(x); return aff; };
/** Heroes who suffer a harmful effect, for the Reaction list: a helpful Power concerns nobody. */
const foes = (s: State, u: Unit, l: Uid[], harmful: boolean): Uid[] => (harmful ? l.filter((x) => x !== u.id || l.length === 1) : l).filter((x) => s.units[x].at === 'in' || s.units[x].at === 'swallowed');

/**
 * Whom a harmful Reaction Power without a choice of targets is cast at: the combatant whose attack or effect it answers. Null when it has Range: Self,
 * which needs no LOS (5281), and when it is used for somebody else, who is then its target.
 */
function answered(s: State, u: Unit, x: PowerProfile, c: Ctx, by: Uid, whom: Uid): { at: Uid; far: number } | null {
  if (!x.range || by < 0 || by === u.id || (whom >= 0 && whom !== u.id && whom !== by)) return null;
  const far = rangeOfSpec(s, u, { t: 'unit', range: x.range }, c);
  return typeof far === 'number' ? { at: by, far } : null;
}
/** Does the Casting Check of a harmful Power meet Cover (816)? Only targets that must be in LOS count (5281), and areas ignore it (818). */
export const castCover = (s: State, u: Unit, specs: TargetSpec[], sels: Sel[], c: Ctx, src: Src | null = null): boolean => (src?.v?.at !== undefined && covered(s, u, [Number(src.v.at)], Number(src.v.far), src)) || !specs.some((t) => t.t === 'area') && specs.some((t, i) => { if (t.t !== 'unit' || t.los === false || t.range === 'global') return false; const r = rangeOfSpec(s, u, t, c); return covered(s, u, sels[i]?.u ?? [], typeof r === 'number' ? r : 999, src); });

/**
 * Would these ops ask a Monster for a Check to resist them, as far as their conditions can be told before they run? "Any other target must pass an INT
 * Check" (7202) asks nothing of a Monster, and "If the target is a Boss" (6652) nothing of a Boss.
 */
function asksOf(ops: readonly Op[] | undefined, e: ECtx): boolean {
  const holds = (t: string | undefined): boolean | null => (t === undefined ? true : /\$|\b(atk|e|in)\b/.test(t) ? null : test(t, e));
  return !!ops?.some((o) => {
    if (o.op === 'check') return o.who !== 'self' && o.who !== 'own' && holds(o.if) !== false; // D-523: any Check, a Terrain Check too.
    if (o.op === 'if') { const h = holds(o.if); return (h !== false && asksOf(o.then, e)) || (h !== true && asksOf(o.else, e)); }
    if (o.op === 'choose') return o.opts.some((x) => asksOf(x.do, e));
    if (o.op === 'table') return o.rows.some((x) => asksOf(x[2], e));
    return Array.isArray((o as any).do) && holds((o as any).if) !== false && asksOf((o as any).do, e);
  });
}
/** Is one of these a Monster of a higher Level that the Power would ask for a Check (5288)? */
export const tougher = (s: State, u: Unit, P: CPower, emp: number, c: Ctx, aff: readonly Uid[]): boolean => {
  const own = P.emp[emp]?.prog, l = P.spec.monsterCheck ?? (scan(P.prog).asks || (!!own && scan(own).asks));
  return !!l && aff.some((t) => { const x = s.units[t]; return x.kind === 'monster' && x.lvl > u.lvl && isEnemy(s, u, x) && (P.spec.monsterCheck === true || [P.prog, own].some((q) => !!q && asksOf(C.progs.get(q), lookCtx(s, { ...c, tgt: t, it: t })))); });
};

/** Does this Power roll damage dice, its Empower, Critical Cast, and modifiers included (1641)? */
const rollsDice = (s: State, u: Unit, src: Src, P: CPower, a: CastWork): boolean => {
  const l = [P.prog, (a.emp ?? -1) >= 0 ? P.emp[a.emp!]?.prog : null, a.r?.crit ? P.crit : null].flatMap((p) => (p ? [scan(p)] : [])), sure = l.some((x) => x.fixed) && !l.some((x) => x.rolls);
  return !!a.c.names?.critDie || l.some((x) => x.dice) || (['dmg', 'bonusDice'] as const).some((k) => mods(s, k, u.id, { src }).some((m) => m.m.dice && (!sure || m.m.fixed)));
};

/**
 * What a harmful Power or ability gains from its Hidden user (1896 to 1900): 1 Advantage on its base damage dice, 2 on its user's Check, 3 Disadvantage
 * on the target's first Check, 0 nothing. A Power's own Check is the Casting Check. An attack that it makes has its own benefit. flow.ts reads `src.v.hb`.
 */
export function hiddenHelp(s: State, u: Unit, harmful: boolean, progs: (string | null | undefined)[], power: boolean): 0 | 1 | 2 | 3 {
  if (!harmful || !hasCond(u, 'hidden') || hasCond(u, 'invisible')) return 0;
  const l = progs.flatMap((p) => (p ? [scan(p)] : []));
  return l.some((x) => x.dice || x.hits) ? 1 : power || l.some((x) => x.own) ? 2 : 3;
}

/** One combatant in the place of another, for this one choice: what the choice asks for, without what ties it to the other ones. */
const fitsIn = (s: State, u: Unit, t: TargetSpec, c: Ctx, x: Uid, before: Sel[]): boolean => !!s.units[x] && !unitNo(s, u, { ...t, chain: undefined, together: undefined, distinct: undefined }, c, s.units[x], before);
SWAP.cast = (g, v: CastWork, from, to) => { const P = C.powers.get(v.p)!, l = specsOf(P.spec, v.emp ?? -1), i = l.findIndex((t, k) => t.t === 'unit' && v.sel[k]?.u?.includes(from)); return i >= 0 && fitsIn(g.s, g.s.units[v.u], l[i], v.c, to, v.sel.slice(0, i)); };
SWAP.ability = (g, v, from, to) => { const l = C.acts.get(actPath(v.r))!.spec.target ?? [], i = l.findIndex((t, k) => t.t === 'unit' && v.sel?.[k]?.u?.includes(from)); return i >= 0 && fitsIn(g.s, g.s.units[v.u], l[i], v.c, to, v.sel.slice(0, i)); };
/**
 * The choices once its windows have closed: whoever was put in the place of another, and nobody who is no legal target any more (4.6). False when everybody at whom
 * it was aimed is gone. Its names and its Source follow.
 */
function confirmed(g: G, u: Unit, specs: TargetSpec[], a: { sel?: Sel[]; c: Ctx; [k: string]: any }, src: Src): boolean {
  const s = g.s, was = specs.flatMap((t, i) => (t.t === 'unit' ? a.sel?.[i]?.u ?? [] : [])), had = [...was, ...((a.c.names?.area as Uid[] | undefined) ?? [])], sel = [...(a.sel ?? [])];
  specs.forEach((t, i) => {
    if (t.t !== 'unit' || !sel[i]?.u) return;
    const l = sel[i].u!.map((x) => (src.tg.includes(x) || !src.v?.redirected ? x : src.tg.find((y) => !was.includes(y)) ?? x));
    sel[i] = { ...sel[i], u: l.filter((x) => (s.units[x].at === 'in' || t.who === 'corpse') && (!src.rx.length || t.who === 'corpse' || fitsIn(s, u, t, a.c, x, sel.slice(0, i)))) };
  });
  a.sel = sel;
  const r = reached(s, u, specs, sel, a.c), out = had.filter((x) => !r.aff.includes(x));
  a.c.sel = sel; place(a.c, r);
  if (out.length) { src.tg = src.tg.filter((x) => !out.includes(x)); src.aff = src.aff.filter((x) => !out.includes(x)); }
  return !was.length || r.tg.length > 0 || r.cells !== null;
}
/**
 * The damage types of a Source as far as its declaration settles them: what is printed, what its user has chosen, and what their own rules change or add
 * (2389, 4251). A type that is rolled later is still open.
 */
export function foretell(s: State, u: Unit, src: Src, progs: readonly (string | null | undefined)[], c: Ctx): void {
  const e = { ...lookCtx(s, c), src };
  if (progs.some((p) => p && scan(p).apart)) (src.v ??= {}).apart = 1;
  for (const p of progs) if (p) for (const x of scan(p).typed) { const t = /^[a-z]+$/.test(x) ? x : String(compile(x)(e)); if (DMG.has(t) && !src.types.includes(t as DmgType)) src.types.push(t as DmgType); }
  if ((src.k === 'power' || src.k === 'scroll') && src.types.length && (asks(s, 'dmgType') || asks(s, 'dmg') || asks(s, 'bonusDice'))) src.types = typesOf(s, { u: u.id, sid: src.id, tgt: src.aff.length === 1 ? src.aff[0] : -1, ...(src.aff.length > 1 ? { tgs: [...src.aff] } : {}), base: src.types.map((type) => ({ n: 1, sides: 4, type })), flat: [], adv: [], dis: [], traits: [], why: '' }, src);
}

/** Chaotic Echoes that still wait for the next Power that anybody casts within 10" of the Sorcerer (5442, D-536): of where the Sorcerer is now, or was cast from if they have left play. */
interface Echo { r: number; u: Uid; q: Sq }
const echoes = (s: State): Echo[] => ([] as Echo[]).concat((s.scen.$echo ?? []) as unknown as Echo[]).filter((x) => x.r === s.round);
const nearEcho = (s: State, u: Unit, x: Echo): boolean => dist(s, u, s.units[x.u]?.at === 'in' ? s.units[x.u] : { ...u, sq: x.q, sz: 0 } as Unit) <= 20;
/** Would an echo make a natural 2 fail on the Casting Check of this combatant now? */
export const echoed = (s: State, u: Unit): boolean => !!s.scen.$echo && echoes(s).some((x) => nearEcho(s, u, x));
/**
 * What the caster settles as they declare a Power, before its Casting Check: how points are shared out (5517, D-539), and which effect ends (D-544). Set by spells.ts. `ask` puts the
 * next question and is true if there is one, and `told` keeps its answer.
 */
export const DECLARES: { ask: (g: G, u: Unit, a: CastWork, ops: readonly Op[]) => boolean; told: (a: CastWork, l: string[]) => void } = { ask: () => false, told: () => {} };
/** The damage rolls of a Power, for the extra die of a Critical Cast (5323, D-419): where each stands in the program, or the number of a separate instance. */
function damageRolls(s: State, a: CastWork, progs: (string | null | undefined)[]): Choice[] {
  const out: Choice[] = [], sel = a.c.sel ?? a.sel, e = lookCtx(s, { ...a.c, sel }), open = (t: string | undefined, to: Uid[]): boolean => t === undefined || /\$|\b(atk|e|in|n)\b/.test(t) || (to.length ? to : [-1]).some((x) => test(t, { ...e, ...(x < 0 ? {} : { tgt: x, it: x }) }));
  const who = (w: string): Uid[] => w.split('+').flatMap((x) => { const k = x.trim(), m = /^t(\d)$/.exec(k); return m ? sel?.[Number(m[1])]?.u ?? [] : k === 'area' ? (a.c.names?.area as Uid[] | undefined) ?? [-1] : k === 'self' ? [a.u] : [-1]; });
  const label = (l: Uid[]): string => { const m = l.filter((x) => x >= 0).map((x) => s.units[x].name); return m.length > 3 ? `${m.length} combatants` : m.join(', ') || 'the next roll'; };
  for (const p of progs) (p ? C.progs.get(p) ?? [] : []).forEach((o, i) => {
    if (o.op === 'each' && o.own) { who(o.of).forEach((x, k) => out.push({ id: `die:${k}`, label: `Roll ${k + 1}: ${label([x])}` })); return; }
    if (o.op === 'damage') { const l = who(o.to); if (l.length && open(o.if, l)) out.push({ id: `die:${p}.${i}`, label: `${/^[\dd +-]+/.exec(String(o.roll))?.[0].trim() || 'Damage'} against ${label(l)}` }); }
    const hit = (o as { collide?: Op[] }).collide?.findIndex((x) => x.op === 'damage') ?? -1;
    if (hit >= 0) out.push({ id: `die:${p}.${i}.collide.${hit}`, label: 'The first Collision' });
  });
  return out;
}
interface CastWork { u: Uid; p: string; sel: Sel[]; item?: number; emp?: number; opts?: string[]; rx?: { sid: number; i: number; for: Uid }; paid?: 1; free?: 1; tag?: string; by?: string; own?: OwnCost; bonus?: { n: number; why: string }[]; rule?: string; sid: number; c: Ctx; r?: CheckResult; bl?: number; late?: number; [k: string]: any }

defOps({
  /**
   * The Universal Casting Sequence (8.2). v: { u, p, sel, item?, emp?, opts?, rx?, paid?, free? (no AP), tag? (a fact on the Source), rule? (rule for this Source only), by? (path of the act or the op that casts it), own? (costs in the place of the printed ones) }.
   * Result: { ok, crit }.
   */
  cast(g, f) {
    const s = g.s, a = f.v as CastWork, u = s.units[a.u], P = C.powers.get(a.p)!, x = info(a.p), scr = isScroll(a.p);
    const src = a.sid === undefined ? null : g.srcOpt(a.sid);
    const specs = specsOf(P.spec, a.emp ?? -1), sc = scan(P.prog);
    const end = (ok: boolean): void => { a.ok = ok; f.step = 20; };
    /** Whoever falls in their own activation still finishes the Power that is being resolved (RC532 1839). A rule that ends their activation stops it. A Reaction Power outside it goes on. */
    const stops = (): boolean => { if (!cut(u) || a.rx || u.x?.cut === 1) return false; g.emit('note', { k: 'fails', u: u.id, src: a.sid, why: 'The activation has ended, and the Power stops where it is.' }); return true; };
    switch (f.step) {
      case 0: {
        a.c = settleNames(s, castCtx(a.p, u, a.emp ?? -1, a.opts));
        const act = a.by === undefined ? undefined : C.acts.get(a.by), used: Applied[] = [], k = castCost(s, u, a.p, a.emp ?? -1, used, act ? actCost(act) : a.own);
        if (a.free) { k.ap = 0; for (const x of used) x.fx = undefined; }
        const harmful = P.spec.harmful ?? sc.harmful, area = specs.some((t) => t.t === 'area'), first = specs.find((t) => t.t === 'unit' || t.t === 'point' || t.t === 'square');
        const melee = !area && first?.range === 'melee', outer = a.rx ? g.srcOpt(a.rx.sid) : null;
        if (outer) { a.c.by = outer.by; setName(a.c, 'outer', outer.id); }
        const r = reached(s, u, specs, a.sel, a.c);
        if (a.rx && a.rx.for >= 0 && !specs.length) r.tg = [a.rx.for];
        const foe = outer && harmful && !specs.length ? answered(s, u, x, a.c, outer.by, a.rx!.for) : null, far = foe ? foe.far : first?.t === 'unit' ? rangeOfSpec(s, u, first, a.c) : null;
        const n = openSrc(g, {
          k: scr ? 'scroll' : 'power', by: u.id, ent: a.p, name: x.name, harmful, damaging: sc.damaging, area, melee, ranged: !area && !melee && (!!first || !!foe), tier: x.tier, trad: x.trad, types: [], tg: [...r.tg], aff: foes(s, u, r.aff, harmful),
          ...((P.spec.checked ?? sc.allChecked) || sc.noDodge ? { noDodge: true } : {}), ...(a.rx ? { viaReaction: true } : {}),
          v: { ...lurking(u), hb: hiddenHelp(s, u, harmful, [P.prog, P.emp[a.emp ?? -1]?.prog], true), emp: (a.emp ?? -1) + 1, ap: a.paid ? outer?.rx[a.rx!.i]?.ap ?? 0 : k.ap, nrg: a.paid ? outer?.rx[a.rx!.i]?.nrg ?? 0 : k.nrg, ...(typeof far === 'number' ? { far } : {}), ...(foe ? { at: foe.at } : {}), ...(a.opts ? { opts: a.opts } : {}), ...(r.cells ? { cells: r.cells } : {}), ...(a.tag ? { tags: [a.tag] } : {}) },
        });
        a.sid = n.id; a.c.src = n.id;
        foretell(s, u, n, [P.prog, P.emp[a.emp ?? -1]?.prog], { ...a.c, tgt: r.tg[0] ?? -1 });
        if (a.rule) { attach(g, u, a.rule, u.id, { t: 'src', id: n.id }); n.v!.tmp = 1; }
        g.emit('cast', { u: u.id, src: n.id, ent: a.p, name: x.name, tier: x.tier, trad: x.trad, ap: a.paid ? 0 : k.ap, nrg: a.paid ? 0 : k.nrg, emp: a.emp !== undefined && a.emp >= 0 ? P.spec.emp?.[a.emp]?.label ?? `Empower ${P.spec.emp?.[a.emp]?.nrg} NRG` : undefined, tg: r.tg, cells: r.cells, point: r.point, scroll: scr });
        paid(g, u, used, n);
        if (!a.paid) { spendAp(g, u, k.ap, x.name, scr ? 'scroll' : 'power'); spendNrg(g, u, k.nrg, x.name); if (a.rx) { g.fire('reactionUsed', { u: u.id, src: a.rx.sid, e: { r: a.p } }); if (u.kind === 'hero' && u.ap <= 0 && !u.acted && !u.acting) ASSAULT.check(g, u); } }
        if (scr) { const it = u.items[a.item!]; it.q--; touch(s); touchUsed(u, 'round:scroll'); if (outer) (outer.rx[a.rx!.i].v ??= {}).read = 1; g.emit('item', { u: u.id, k: 'used', e: it.e, n: 1 }); g.fire('scrollRead', { u: u.id, src: n.id }); }
        touchUsed(u, `round:cast:${a.p}`); touchUsed(u, 'act:cast');
        if (k.ap <= 0 && !a.free && !a.paid && !a.rx && a.by === undefined) touchUsed(u, `act:free:${a.p}`);
        if (P.spec.limit && P.spec.limit !== 'round') touchUsed(u, `${P.spec.limit}:cast:${a.p}`);
        if (a.by !== undefined) touchUsed(u, `act:by:${a.by}:${a.p}`);
        if (act) {
          const c = actCtx(s, u, act), y = costOf(g, u, act.spec.cost, c, 'ability');
          useItems(g, u, y.items);
          if (y.luck) { u.luck -= y.luck; g.emit('luck', { u: u.id, was: u.luck + y.luck, now: u.luck, for: act.name, ent: act.ent }); }
          if (act.spec.limit) mark(g, actLed(s, u, act, c), n, act.path, true);
          useCaps(s, act.spec.caps, act.path, u.id, -1);
          if (!act.spec.cost.ap) touchUsed(u, `act:free:${act.path}`);
          g.fire('abilityUsed', { u: u.id, src: n.id, tgt: r.tg[0], e: { kind: act.path, ent: act.ent, what: 'ability', harmful: harmful ? 1 : 0 } });
          if (y.hp) g.push('lose', { u: u.id, n: y.hp, self: 1, sid: -1, why: act.name, ent: act.ent });
        }
        f.step = 1;
        g.fire('castDeclared', { u: u.id, src: n.id, tgt: r.tg[0], e: { tier: x.tier, trad: x.trad, kind: a.p } });
        return;
      }
      case 1:
        // A Special Ability that casts a Power is both, and can be answered as either.
        if (a.by !== undefined && !a.asked && src && anyReact(s, 'use')) { a.asked = 1; g.push('window', { sid: a.sid, w: 'use', e: { kind: a.by, ent: a.by.split('#')[0], what: 'ability' } }); return; }
        { const l = take(f); if (a.telling) { delete a.telling; if (Array.isArray(l)) DECLARES.told(a, l); } }
        if (src && !src.cancelled && human(u.side) && DECLARES.ask(g, u, a, [P.prog, P.emp[a.emp ?? -1]?.prog].flatMap((p) => (p ? C.progs.get(p) ?? [] : [])))) { a.telling = 1; return; }
        f.step = 2; g.push('window', { sid: a.sid, w: 'cast' }); return;
      case 2: {
        take(f);
        if (!src || src.cancelled || u.at !== 'in' || ((cut(u) ? u.x?.cut !== 1 : u.hp <= 0) && !a.rx)) { g.emit('cast.result', { u: u.id, src: a.sid, ent: a.p, ok: false, cancelled: true }); return end(false); }
        // Declared State: the target must still be legal (4.6).
        const no = a.rx ? null : selNo(s, u, specs, a.sel, a.c);
        if (no) { g.emit('cast.result', { u: u.id, src: a.sid, ent: a.p, ok: false, illegal: no }); return end(false); }
        const dis: string[] = [];
        const r = reached(s, u, specs, a.sel, a.c);
        if (tougher(s, u, P, a.emp ?? -1, a.c, r.aff)) dis.push('Monster of a higher Level');
        if (scr && !access(u, x.trad, x.tier)) dis.push('No access to this Power');
        if (src.harmful && castCover(s, u, specs, a.sel, a.c, src)) dis.push('Cover');
        f.step = 3;
        // This is the next Power for every echo around it, and for no other (5442). It holds for the whole Check, rerolls too.
        const all = echoes(s), left = all.filter((y) => !nearEcho(s, u, y)), echo = left.length < all.length;
        if (echo) { if (left.length) s.scen.$echo = left as unknown as Json; else delete s.scen.$echo; }
        g.push('check', { u: u.id, ab: castAbility(x.trad), kind: 'cast', ...(echo ? { echo: true } : {}), why: `Casting Check (${x.name})`, ent: a.p, sid: a.sid, ...(dis.length ? { dis } : {}), ...(a.bonus ? { bonus: a.bonus } : {}), aff: src.aff.filter((t) => t !== u.id), against: 'cast', e: { ent: a.p, tier: x.tier, trad: x.trad, scroll: scr ? 1 : 0, damaging: sc.damaging ? 1 : 0, harmful: src.harmful ? 1 : 0, react: a.rx ? 1 : 0 } });
        return;
      }
      case 3: {
        const r = (a.r = take(f) as CheckResult);
        const sorc = x.trad === 'sorcery';
        g.emit('cast.result', { u: u.id, src: a.sid, ent: a.p, ok: r.ok || sorc, checked: r.ok, crit: r.crit, fumble: r.fumble, total: r.total, nat: r.nat });
        if (r.ok && r.crit) g.fire('critCast', { u: u.id, src: a.sid, e: { tier: x.tier, trad: x.trad, kind: a.p, nat: r.nat } });
        const more = P.spec.blood;
        if (r.ok && !(sorc && more?.always)) { f.step = 6; return; }
        if (!r.ok) g.fire('castFailed', { u: u.id, src: a.sid, e: { tier: x.tier, trad: x.trad, kind: a.p, r: r.fumble ? 1 : 0, nat: r.nat } });
        if (!sorc) { f.step = 19; if (r.fumble) g.push('backlash', { u: u.id, p: a.p, sid: a.sid, sel: a.sel, type: sc.types[0] ?? null }); return; }
        let n = Math.max(0, x.blood + (more?.add === undefined ? 0 : Number(compile(more.add)(ectx(g, a.c))) || 0) + Number(a.c.names?.blood ?? 0));
        if (r.fumble) { a.bl = g.roll(6, 'Sorcerous Backlash', { u: u.id, ent: 'rule.8-2' }); g.emit('backlash', { u: u.id, trad: x.trad, n: a.bl, ent: 'rule.8-2' }); if (a.bl === 2) for (let i = 0; i < x.tier; i++) n += g.roll(4, 'Physical Toll', { u: u.id, ent: 'rule.8-2' }); }
        // One Blood Price, the toll included: whatever changes it changes the whole of it.
        if (n > 0) { const less: Applied[] = []; n = price(s, 'costBlood', u.id, n, 0, { src, e: { ent: a.p, tier: x.tier, blood: n, ok: r.ok ? 1 : 0 } }, less); paid(g, u, less, src); }
        f.step = 4; a.blood = n;
        if (n > 0) { g.emit('blood', { u: u.id, n, src: a.sid, ent: a.p }); a.thp = u.thp; g.push('lose', { u: u.id, n, by: -1, sid: -1, sure: 'reduce', why: 'Blood Price', ent: 'rule.8-5' }); }
        return;
      }
      case 4: {
        take(f);
        f.step = 5;
        // Temporary HP absorbs it (1582, Q4), and only what comes off their HP has been lost.
        a.blood = Math.max(0, a.blood - (a.thp ?? 0));
        if (a.blood > 0) {
          g.fire('bloodPrice', { u: u.id, src: a.sid, e: { n: a.blood, tier: x.tier } });
          if (u.hp > 0) { const b = openSrc(g, { k: 'loss', by: u.id, ent: 'rule.8-5', name: 'Blood Price', harmful: false, damaging: false, aff: [u.id], ...(a.tag ? { v: { tags: [a.tag] } } : {}) }); a.bsid = b.id; g.push('window', { sid: b.id, w: 'blood', e: { n: a.blood } }); }
        }
        return;
      }
      case 5: {
        take(f);
        if (a.bsid !== undefined) { const b = a.bsid; delete a.bsid; g.push('srcEnd', { sid: b }); return; }
        f.step = 6;
        if (a.bl === 3) { const k = g.roll(6, 'Energy Overload', { u: u.id, ent: 'rule.8-2' }); loseNrg(g, u, k, 'Energy Overload'); }
        if (a.bl === 4) s.scen.$echo = [...echoes(s), { r: s.round, u: u.id, q: u.sq }] as unknown as Json;
        if (a.bl === 6) attach(g, u, 'core.mark-of-chaos', u.id, { t: 'roundEnd', r: s.round });
        return;
      }
      case 6: {
        if (stops()) return end(false);
        // Critical Cast: the Power's own rider, or the first general result that fits.
        f.step = 7;
        if (!a.r!.crit) return;
        setName(a.c, 'crit', 1); src!.v!.critCast = 1;
        if (P.crit || P.spec.crit === 'none') return;
        const k = P.spec.crit ?? (sc.damaging || sc.keeps ? 'damage' : sc.heals ? 'heal' : sc.moves || sc.summons || src!.harmful ? 'control' : 'buff');
        if (k === 'damage') {
          setName(a.c, 'critDie', 1);
          const l = damageRolls(s, a, [P.prog, P.emp[a.emp ?? -1]?.prog]);
          if (l.length < 2) return;
          if (!human(u.side)) { a.$ = [(l.find((x) => !x.id.includes('.collide.')) ?? l[0]).id]; return; }
          return g.ask(u.side, 'pick', u.id, `Critical Cast: which damage roll of ${x.name} gains the extra die?`, l, { ent: 'rule.8-2', ctx: { sid: a.sid } });
        }
        if (k === 'heal') { setName(a.c, 'critHeal', 1); return; }
        const opts: Choice[] = [];
        if (k === 'buff' && (sc.plus || P.react?.spec.effect?.k === 'reduce')) opts.push({ id: 'critPlus', label: '+1 to its AV, mitigation, Check, or Speed bonus, for everybody who receives it' });
        if (k === 'control' && sc.moves) opts.push({ id: 'critMove', label: 'Movement +2"' });
        if (k === 'control' && specs[0]?.t === 'unit' && moreTargets(s, u, specs, a).length) opts.push({ id: 'target', label: 'One more target' });
        if (sc.extends) opts.push({ id: 'critExtend', label: 'Lasts until the end of the next round' });
        if (!opts.length) return;
        if (opts.length === 1 || !human(u.side)) { a.$ = [opts[0].id]; return; }
        return g.ask(u.side, 'pick', u.id, `Critical Cast: ${x.name}`, opts, { ent: 'rule.8-2', ctx: { sid: a.sid } });
      }
      case 7: {
        const p = take(f) as string[] | null;
        f.step = 8;
        if (!Array.isArray(p)) return;
        if (p[0].startsWith('die:')) { const w = p[0].slice(4); setName(a.c, 'critAt', /^\d+$/.test(w) ? Number(w) : w); return; }
        if (p[0] !== 'target') { setName(a.c, p[0], 1); return; }
        const l = moreTargets(s, u, specs, a);
        if (l.length === 1 || !human(u.side)) { a.$ = [String(l[0])]; return; }
        return g.ask(u.side, 'units', u.id, 'Critical Cast: one more target', l.map((t): Choice => ({ id: String(t), label: s.units[t].name, u: t })), { ent: a.p, ctx: { sid: a.sid } });
      }
      case 8: {
        const p = take(f) as string[] | null;
        if (Array.isArray(p)) { a.sel = a.sel.map((q, i) => (i === 0 ? { ...q, u: [...(q.u ?? []), Number(p[0])] } : q)); }
        a.c.sel = a.sel;
        const r = reached(s, u, specs, a.sel, a.c);
        place(a.c, r);
        if (a.rx) { const o = g.srcOpt(a.rx.sid); if (!specs.length) a.c.tgt = a.rx.for >= 0 ? a.rx.for : o?.by ?? u.id; }
        src!.aff = foes(s, u, extraAff(g, a.c, P.spec.affects, [...(specs.length ? r.aff : src!.tg)]), src!.harmful);
        src!.tg = specs.length ? r.tg : src!.tg;
        f.step = 9;
        g.push('window', { sid: a.sid, w: 'redirect' });
        return;
      }
      case 9: { take(f); if (src && !src.cancelled && aim(g, src)) return; f.step = 10; a.tg0 = [...src!.tg]; if (sc.damaging && !rollsDice(s, u, src!, P, a)) src!.flat = true; g.push('window', { sid: a.sid, w: 'resolve' }); return; }
      case 10: {
        take(f);
        if (!src || src.cancelled || stops()) return end(false);
        f.step = 11;
        // Everyone is verified once more: a Reaction may have moved them.
        if (specs.length && !confirmed(g, u, specs, a, src)) { g.emit('note', { k: 'fails', u: u.id, src: a.sid, why: 'No legal target is left.' }); return end(false); }
        if (a.rx) {
          const o = g.srcOpt(a.rx.sid);
          if (o && !o.cancelled) {
            // The +1 of a Critical Cast is for the reduction (8.2).
            if (a.c.names?.critPlus && P.react?.spec.effect?.k === 'reduce') { delete a.c.names.critPlus; (o.rx[a.rx.i].v ??= {}).more = 1; }
            runEffect(g, o, a.rx.i, { names: { ...a.c.names }, fx: a.sid, ...(a.emp !== undefined ? { emp: a.emp } : {}) });
          }
        }
        g.push('prog', { c: a.c, ps: [{ p: P.prog, i: 0 }] });
        return;
      }
      case 11: { take(f); f.step = 12; const e = a.emp ?? -1; if (e >= 0 && P.emp[e]?.prog) g.push('prog', { c: a.c, ps: [{ p: P.emp[e].prog!, i: 0 }] }); return; }
      case 12: { take(f); f.step = 13; if (a.r!.crit && P.crit) g.push('prog', { c: a.c, ps: [{ p: P.crit, i: 0 }] }); return; }
      case 13: {
        take(f);
        a.ok = true; f.step = 20;
        if (a.r!.ok) touchUsed(u, `act:ok:${a.p}`);
        g.fire('castDone', { u: u.id, src: a.sid, tgt: src?.tg[0], e: { tier: x.tier, trad: x.trad, kind: a.p, harmful: src?.harmful ? 1 : 0, n: src ? Object.values(src.dealt).reduce((m, n) => m + n, 0) : 0, nat: a.r!.nat, ok: a.r!.ok ? 1 : 0, r: a.r!.crit ? 1 : 0, scroll: scr ? 1 : 0 } });
        return;
      }
      case 19: { take(f); return end(false); }
      case 20: {
        take(f);
        f.step = 21;
        // "After the Sorcery resolves" (5439, 5443), also when it had nobody left to affect.
        if (a.bl === 1 && on(u)) addCond(g, u, 'weakened', { by: -1, ent: 'rule.8-2' });
        if (a.bl === 5 && on(u)) { const d = g.roll(4, 'Warped Step', { u: u.id, ent: 'rule.8-2' }); g.push('forced', { u: u.id, k: 'slide', d, rnd: 1, by: -1, sid: -1 }); }
        return;
      }
      case 21: {
        take(f);
        f.step = 22;
        if (src) tidy(g, u.id, AIMS, { src, tgt: src.tg[0] ?? -1, e: { kind: 'power', ent: a.p } });
        // A harmful Power whose Casting Check fails still counts as resolved (1902).
        if (src?.harmful && (a.ok || a.r?.ok === false)) unhide(g, u, src);
        g.push('srcEnd', { sid: a.sid, ...(a.ok ? {} : { told: 1 }) });
        return;
      }
      case 22: take(f); f.step = 23; g.push('unseen', {}); return;
      default:
        take(f);
        // With no activation in progress, Summons that the Power has made activate right after it resolves (5342, R-287).
        if (s.active < 0 && (s.scen.$now as unknown as unknown[] | undefined)?.length) g.then('queue', {});
        return g.pop({ ok: !!a.ok, crit: !!a.r?.crit });
    }
  },

  /** Tradition backlash after a natural 1 (8.2), for everything but Sorceries. */
  backlash(g, f) {
    const s = g.s, u = s.units[f.v.u], x = info(f.v.p), ent = 'rule.8-2';
    const table: Record<string, string> = { arcane: 'Arcane Mishap', divine: 'Divine Rebuke', druidic: 'Primal Backlash', psychic: 'Psychic Feedback' };
    const hurt = (dmg: string, type: DmgType, tg: Uid[]): void => { f.step = 9; g.push('prog', { c: ctx({ self: u.id, own: -1, tgt: tg[0], ent, names: { l: tg, n: Number(dmg.split('d')[0]) } }), ps: [{ p: `core.backlash.${type}`, i: 0 }] }); };
    switch (f.step) {
      case 0: {
        const n = (f.v.n = g.roll(6, table[x.trad], { u: u.id, ent }));
        g.emit('backlash', { u: u.id, trad: x.trad, n, ent });
        f.step = 9;
        // A Knocked Out ally is an ally still (461, 1791).
        const allies = (): Uid[] => s.units.filter((y) => y.at === 'in' && isAlly(s, u, y) && dist(s, u, y) <= 6).map((y) => y.id);
        const choose = (l: Uid[], title: string): void => { if (!l.length) return; f.step = 1; if (l.length === 1 || !human(u.side)) { f.v.$ = [String([...l].sort((y, z) => s.units[z].hp - s.units[y].hp)[0])]; return; } g.ask(u.side, 'units', u.id, title, l.map((y): Choice => ({ id: String(y), label: s.units[y].name, u: y })), { ent }); };
        const lose = (k: number): void => { loseNrg(g, u, k, table[x.trad]); };
        switch (`${x.trad}${n}`) {
          case 'arcane1': if (x.tier > 0) hurt(`${x.tier}d4`, 'arcane', [u.id]); break;
          case 'arcane2': lose(g.roll(4, 'Energy Drain', { u: u.id, ent })); break;
          case 'arcane4': case 'psychic3': addCond(g, u, 'stunned', { by: -1, ent }); break;
          case 'arcane6': {
            const P = C.powers.get(f.v.p)!, l = P.spec.target ?? [], src = g.src(f.v.sid), sel: Sel[] = [];
            // A harmful Power that chooses combatants resolves against the caster as its only target, whatever its target restrictions are (R-186).
            if (!src.harmful || !l.some((t) => t.t === 'unit')) break;
            // All of its separate instances go to the caster (5516), but not what must be somebody else or chains on.
            l.forEach((t, i) => sel.push((t.t === 'unit' || t.t === 'self') && !(i && (t.distinct || t.chain !== undefined)) ? { u: [u.id] } : {}));
            src.tg = [u.id]; src.aff = [u.id];
            g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: u.id, src: src.id, ent: f.v.p, sel, names: { area: [u.id] } }), ps: [{ p: P.prog, i: 0 }] });
            break;
          }
          case 'divine1': (u.x ??= {})['no:divine'] = s.round; break;
          case 'divine2': { const k = g.roll(4, 'Scourging Light', { u: u.id, ent }); g.push('lose', { u: u.id, n: k, why: 'Scourging Light', ent }); break; }
          case 'divine3': addCond(g, u, 'weakened', { by: -1, ent }); break;
          case 'divine4': case 'psychic2': lose(1); break;
          case 'divine5': addCond(g, u, 'silenced', { by: -1, ent }); break;
          case 'divine6': choose(allies(), 'Harsh Omen: which ally suffers -1 on their next Check?'); break;
          case 'druidic1': hurt('1d4', 'piercing', [u.id]); break;
          case 'druidic2': addCond(g, u, 'slowed', { by: -1, ent }); break;
          case 'druidic4': for (const gr of s.groups) if (!gr.awake) {
            const l = gr.units.map((y) => s.units[y]).filter((m) => m.at === 'in' && m.tags.includes('beast') && dist(s, u, m) <= 12);
            if (l.length) wakeGroup(g, gr.n, 'Wild Cry', u.id);
          } break;
          case 'druidic5': attach(g, u, 'core.sapping-chill', u.id, { t: 'actStart', u: u.id, n: u.acts + 2 }); break;
          case 'druidic6': {
            const w = s.map.w, l: Sq[] = [];
            for (let dy = -1; dy <= u.sz; dy++) for (let dx = -1; dx <= u.sz; dx++) { const X = (u.sq % w) + dx, Y = ((u.sq / w) | 0) + dy; if (X < 0 || Y < 0 || X >= w || Y >= s.map.h) continue; const q = Y * w + X; if (dist(s, u, { ...u, sq: q, sz: 0 } as Unit) > 0 && losToSq(s, u, q)) l.push(q); }
            if (!l.length) break;
            f.step = 2;
            if (!human(u.side)) { f.v.$ = [String(l[g.rd(l.length, 'where')])]; break; }
            return g.ask(u.side, 'square', u.id, 'Elemental Spill: place the marker', l.map((q): Choice => ({ id: String(q), label: sqName(w, q), sq: q })), { ent });
          }
          case 'psychic1': hurt('1d4', 'psychic', [u.id]); break;
          case 'psychic4': (u.x ??= {})[`no:${f.v.p}`] = s.round; break;
          case 'psychic5': endCond(g, u, 'hidden', { why: 'Backwash' }); (u.x ??= {}).no_hidden = s.round; break;
          case 'psychic6': choose(allies(), 'Psychic Whiplash: which ally suffers 1 psychic damage?'); break;
        }
        return;
      }
      case 1: {
        const t = Number((take(f) as string[])[0]);
        f.step = 9;
        if (x.trad === 'divine') attach(g, s.units[t], 'core.harsh-omen', -1, { t: 'roundEnd', r: s.round });
        else g.push('prog', { c: ctx({ self: u.id, own: -1, tgt: t, ent }), ps: [{ p: 'core.backlash.whiplash', i: 0 }] });
        return;
      }
      case 2: {
        const q = Number((take(f) as string[])[0]);
        f.step = 9;
        const type = (f.v.type ?? 'piercing') as DmgType;
        g.push('prog', { c: ctx({ self: u.id, own: -1, tgt: u.id, ent, names: { point: q } }), ps: [{ p: `core.spill.${type}`, i: 0 }] });
        return;
      }
      default: take(f); return g.drop();
    }
  },

  /** An activated ability, or an item used from the action bar. v: { u, r (act path), sel, opts?, item?, free? }. */
  ability(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u], act = C.acts.get(actPath(a.r))!, sp = act.spec, sc = scan(act.prog), specs = sp.target ?? [];
    const src = a.sid === undefined ? null : g.srcOpt(a.sid);
    switch (f.step) {
      case 0: {
        const c: Ctx = (a.c = actCtx(s, u, act, a.opts, a.item, holderOf(a.r))), used: Applied[] = [], led = sp.limit ? actLed(s, u, act, c, holderOf(a.r)) : null, k = costOf(g, u, sp.cost, c, kindOfAct(act), used, act.prog);
        for (const o of a.opts ?? []) { const y = sp.opts?.find((q) => q.id === o)?.cost; if (y) { const m = costOf(g, u, y, c, kindOfAct(act), used, act.prog); k.ap += m.ap; k.nrg += m.nrg; k.hp += m.hp; k.items.push(...m.items); } }
        const harmful = sp.harmful ?? sc.harmful, area = specs.some((t) => t.t === 'area'), melee = !area && specs[0]?.range === 'melee', r = reached(s, u, specs, a.sel ?? [], c);
        c.sel = a.sel ?? []; place(c, r);
        // An act that somebody offers is about them, unless it chooses a target.
        if (!r.tg.length && !r.area.length && holderOf(a.r) >= 0) c.tgt = holderOf(a.r);
        const n = openSrc(g, { k: a.item !== undefined ? 'item' : 'ability', by: u.id, ent: act.ent, name: act.name, harmful, damaging: sc.damaging, area, melee, ranged: !area && !melee && specs.some((t) => t.t === 'unit'), ...(a.item !== undefined && /^pot\.t\d/.test(act.ent) ? { tier: Number(act.ent[5]) } : {}), types: [], tg: [...r.tg], aff: foes(s, u, extraAff(g, c, sp.affects, [...r.aff]), harmful), ...(sc.allChecked || sc.noDodge ? { noDodge: true } : {}), ...(sc.damaging && !sc.dice ? { flat: true } : {}), v: { prog: act.prog, ...lurking(u), hb: hiddenHelp(s, u, harmful, [act.prog], false), ...(a.opts ? { opts: a.opts } : {}), ...(r.cells ? { cells: r.cells } : {}), ...(sp.tags ? { tags: [...sp.tags] } : {}), ap: a.free ? 0 : k.ap, nrg: k.nrg } });
        a.sid = n.id; c.src = n.id;
        foretell(s, u, n, [act.prog], c);
        g.emit('action', { u: u.id, k: a.item !== undefined ? 'item' : 'ability', ent: act.ent, name: act.name, ap: a.free ? 0 : k.ap, nrg: k.nrg, src: n.id, tg: r.tg, cells: r.cells, point: r.point });
        spendAp(g, u, a.free ? 0 : k.ap, act.name, a.item !== undefined ? 'item' : kindOfAct(act)); useItems(g, u, k.items); spendNrg(g, u, k.nrg, act.name);
        if (k.luck) { u.luck -= k.luck; g.emit('luck', { u: u.id, was: u.luck + k.luck, now: u.luck, for: act.name, ent: act.ent }); }
        paid(g, u, a.free ? used.filter((x) => x.m.q !== 'costAp') : used, n);
        if (led) mark(g, led, n, a.r, true);
        useCaps(s, sp.caps, act.path, u.id, -1);
        if (sp.interact || sp.for) did(s, sp.id, u.id);
        if (!sp.cost.ap && sp.cost.ap !== undefined) touchUsed(u, `act:free:${a.r}`);
        if (a.item !== undefined) { const it = u.items[a.item]; const full = D.usesOf(it.e); if (full) { const left = (it.charges ?? full) - 1; if (left > 0) it.charges = left; else { it.q--; delete it.charges; touch(s); } g.emit('item', { u: u.id, k: 'used', e: it.e, n: 1 }); } g.fire('itemUsed', { u: u.id, src: n.id, e: { kind: it.e } }); }
        g.fire('abilityUsed', { u: u.id, src: n.id, tgt: r.tg[0], e: { kind: act.path, ent: act.ent, what: a.item !== undefined ? 'item' : act.path.endsWith('#act.step') ? 'step' : kindOfAct(act), harmful: harmful ? 1 : 0 } });
        f.step = 1;
        if (k.hp) g.push('lose', { u: u.id, n: k.hp, self: 1, sid: -1, why: act.name, ent: act.ent });
        return;
      }
      case 1:
        take(f);
        if (src && !a.asked && a.item === undefined && kindOfAct(act) === 'ability' && anyReact(s, 'use')) {
          a.asked = 1;
          if (rises(act.path)) ((src.v ??= {}).tags ??= [] as any, (src.v.tags as string[]).push('undying'));
          g.push('window', { sid: a.sid, w: 'use', e: { kind: act.path, ent: act.ent, what: act.path.endsWith('#act.step') ? 'step' : 'ability' } });
          return;
        }
        f.step = 2; if (src && src.harmful && src.aff.length) g.push('window', { sid: a.sid, w: 'redirect' }); return;
      case 2: take(f); if (src && !src.cancelled && aim(g, src)) return; f.step = 3; if (src && src.harmful && src.aff.length) g.push('window', { sid: a.sid, w: 'declare' }); return;
      case 3: {
        take(f);
        f.step = 4;
        if (!src || src.cancelled) return;
        // Whoever fell in their own activation still finishes what is being resolved (RC532 1839); a rule that ended the activation stops it.
        if (cut(u) && u.x?.cut !== 1) { g.emit('note', { k: 'fails', u: u.id, src: a.sid, why: 'The activation has ended.' }); return; }
        if ((src.rx.length || specs.some((t) => t.t === 'area')) && !confirmed(g, u, specs, a as any, src)) { g.emit('note', { k: 'fails', u: u.id, src: a.sid, why: 'No legal target is left.' }); return; }
        g.push('prog', { c: a.c, ps: [{ p: act.prog, i: 0 }] });
        return;
      }
      // A harmful ability, one that can harm an enemy (1967), ends Hidden after it resolves (1965).
      case 4: take(f); f.step = 5; if (src) tidy(g, u.id, AIMS, { src, tgt: src.tg[0] ?? -1, e: { kind: 'ability', ent: act.ent } }); if (src?.harmful) unhide(g, u, src); g.push('srcEnd', { sid: a.sid }); return;
      case 5: take(f); f.step = 6; g.push('unseen', {}); return;
      case 6: if (sp.interact || sp.for) { take(f); f.step = 7; const t = holderOf(a.r); g.fire('interacted', { u: u.id, ...(t >= 0 ? { by: t } : {}), e: { obj: -1, kind: t >= 0 ? s.units[t].kind : '', how: act.path } }); return; } // falls through
      default: take(f); return g.pop(1);
    }
  },
});

function moreTargets(s: State, u: Unit, specs: TargetSpec[], a: CastWork): Uid[] {
  const chosen = a.sel[0]?.u ?? [];
  return unitChoices(s, u, specs[0], a.c, [], chosen).filter((x) => !chosen.includes(x));
}

/* --------------------------------------------------------------- abilities */

/** `<act>@<uid>`: an act that a combatant offers to those beside it. */
defOps({
  /** The op `divert` against a Power, scroll, or ability: another target in the place of `it`, of those whom the user could have chosen. Without one it is lost, or spares them if it has others (11342). */
  turn(g, f) {
    const s = g.s, it = f.v.it as Uid, src = g.srcOpt(f.v.sid), fr = src && s.stack.find((x) => x.v.sid === src.id && SWAP[x.op]);
    if (!src || !src.tg.includes(it)) return g.drop();
    const u = s.units[src.by], v = fr?.v as { sel?: Sel[]; c: Ctx; p: string; emp?: number; r: string } | undefined, no = ((src.v ??= {}).no ??= [] as never) as Uid[];
    const specs = !v ? [] : fr!.op === 'cast' ? specsOf(C.powers.get(v.p)!.spec, v.emp ?? -1) : C.acts.get(actPath(v.r))!.spec.target ?? [];
    // Somebody else whom it has chosen will do as well where one target may be chosen again (Arcane Salvo), but not twice in one choice.
    const twice = (x: Uid): boolean => src.tg.includes(x) && specs.some((t, i) => !!v!.sel?.[i]?.u?.includes(it) && (!!t.distinct || v!.sel![i].u!.includes(x)));
    if (f.step === 0) {
      no.push(it);
      g.emit('note', { k: 'rejected', src: src.id, u: it, ent: f.v.ent });
      const l = fr ? s.units.filter((x) => x.at === 'in' && !no.includes(x.id) && !twice(x.id) && (human(u.side) || !x.still) && SWAP[fr.op](g, fr.v, it, x.id)).map((x) => x.id) : [];
      if (!l.length) {
        src.tg = src.tg.filter((x) => x !== it); src.aff = src.aff.filter((x) => x !== it);
        if (!src.tg.length) src.cancelled = true; else ((src.v.spared ??= [] as never) as Uid[]).push(it);
        return g.drop();
      }
      f.step = 1;
      // Nobody turns harm on themselves or on a friend while an enemy will do. A player may, and finds the enemies first.
      const foes = src.harmful ? l.filter((x) => isEnemy(s, u, s.units[x])) : [];
      if (human(u.side)) return g.ask(u.side, 'units', u.id, `${src.name}: choose another target`, [...foes, ...l.filter((x) => !foes.includes(x))].map((t): Choice => ({ id: String(t), label: s.units[t].name, u: t })), { ctx: { sid: src.id } });
      f.v.$ = AUTO.units(g, u, foes.length ? foes : l, 1, src.name).map(String);
      return;
    }
    const to = Number((take(f) as string[])[0]), swap = (l: Uid[]): Uid[] => [...new Set(l.map((x) => (x === it ? to : x)))];
    v!.sel = v!.sel!.map((x) => (x.u ? { ...x, u: swap(x.u) } : x));
    v!.c.sel = v!.sel as never;
    place(v!.c, reached(s, u, specs, v!.sel, v!.c));
    src.tg = swap(src.tg); src.aff = swap(src.aff);
    g.emit('note', { k: 'redirect', src: src.id, u: src.by, to });
    g.drop();
  },
});
export const actPath = (r: string): string => { const i = r.lastIndexOf('@'); return i < 0 ? r : r.slice(0, i); };
export const holderOf = (r: string): Uid => { const i = r.lastIndexOf('@'); return i < 0 ? -1 : Number(r.slice(i + 1)); };
export const kindOfAct = (a: CAct): string => (a.spec.interact || a.spec.for ? 'interact' : 'ability');
export const actCtx = (s: State, u: Unit, act: CAct, opts?: string[], item?: number, of = -1): Ctx => { const c = ctx({ self: u.id, tgt: u.id, by: u.id, ent: act.ent, ...(opts?.length ? { opts } : {}) }); if (of >= 0) { c.tgt = c.it = of; const en = entries(s, of).find((e) => e.r.acts.includes(act)); if (en) { c.own = en.own; if (en.inst?.v) c.v = en.inst.v; } } if (item !== undefined) setName(c, 'item', item); if (act.spec.tags) setName(c, 'tags', act.spec.tags); if (s.zones.length) zoneAct(s, u, act, c); return c; };
/** An ability that a zone offers: the program finds the zone, its values, the squares of it that the user is beside, and its other squares. */
function zoneAct(s: State, u: Unit, act: CAct, c: Ctx): void {
  const r = act.path.slice(0, act.path.lastIndexOf('#act.'));
  for (let i = s.zones.length - 1; i >= 0; i--) {
    const z = s.zones[i];
    if (z.r !== r || !besideZone(s, u, z)) continue;
    const cs = zoneCells(s, z), here = cs.filter((q) => cellsOf(s.map.w, u.sq, u.sz).includes(q) || squaresBeside(s, u, [q]).length > 0);
    zoneNames(s, c, z.id);
    setName(c, 'here', here); setName(c, 'there', here.length < cs.length ? cs.filter((q) => !here.includes(q)) : cs);
    if (z.v) c.v = z.v;
    return;
  }
}
const SPENT_WHY: Record<string, string> = { act: 'Already used this activation.', turn: 'Already used this turn.', round: 'Already used this round.', adventure: 'Already used this adventure.', party: 'Your party has already used it this adventure.', recharge: 'It has not recharged.' };
/** Where the uses of a limited ability are counted: a granted one starts afresh each time (docs/EFFECTS.md, section 5). */
function actLed(s: State, u: Unit, act: CAct, c: Ctx, of = -1): Led {
  const sp = act.spec, en = entries(s, of >= 0 ? of : u.id).find((e) => e.r.acts.includes(act)) ?? ({ inst: null, u: u.id } as Entry), x = lookCtx(s, c);
  return ledger(sp.limit!, sp.limit === 'next' ? nestOf(act.path) : act.path, sp.uses === undefined ? null : () => (typeof sp.uses === 'number' ? sp.uses : compile(sp.uses!)(x)), en, u.id, x);
}
/** What acts upon the board, or upon somebody else. */
const OUTWARD = new Set(['zone', 'place', 'terrain', 'teleport', 'move', 'shift', 'wake', 'remove', 'back', 'summon', 'attack', 'reveal', 'token', 'custom']), OWN = new Set(['self', 't0', 'tgt']);
const inward = (x: unknown): boolean => {
  if (Array.isArray(x)) return x.every(inward);
  if (!x || typeof x !== 'object') return true;
  const o = x as Record<string, unknown>;
  if ('op' in o && (OUTWARD.has(String(o.op)) || [o.to, o.who, o.op === 'each' ? o.of : undefined].some((t) => typeof t === 'string' && !OWN.has(t)))) return false;
  return !('aura' in o) && Object.values(o).every(inward);
};
const pockets = new WeakMap<CAct, boolean>();
/** An item that can affect only whoever uses it, which a swallowed combatant may still use (RC532 7850): a drink, or something for a thing of their own. */
export function pocket(a: CAct): boolean {
  let k = pockets.get(a);
  if (k === undefined) pockets.set(a, (k = (a.spec.target ?? []).every((t) => t.t === 'item' || (t.t === 'unit' && t.who === 'allyOrSelf')) && inward(a.spec.do)));
  return k;
}
/** Why an activated ability or item cannot be used now, whatever its target, or null. */
export function actNo(g: G, u: Unit, act: CAct, opts?: string[], item?: number, v?: Record<string, number>, of = -1): string | null {
  const s = g.s, sp: ActSpec = act.spec, c = actCtx(s, u, act, opts, item, of);
  if (v) c.v = v;
  if (!on(u) && u.at !== 'swallowed') return 'Not on the board.';
  if (item !== undefined && u.at === 'swallowed' && !pocket(act)) return 'Swallowed: only what affects themselves alone.';
  if (helpless(s, u)) return 'Cannot act.';
  if (item !== undefined && useless(gearOff(u), u.items[item])) return 'It does nothing for you now.';
  if (sp.limit && spentTrig(s, actLed(s, u, act, c, of), null, act.path)) return SPENT_WHY[sp.limit] ?? 'Already used.';
  if (sp.caps) { const no = capNo(sp.caps, act.path, lookCtx(s, c)); if (no) return no; }
  if (sp.cost.ap === 0 && !sp.limit && u.used[`act:free:${act.path}${of >= 0 ? `@${of}` : ''}`]) return 'Once each activation.';
  if (hasCond(u, 'silenced') && (sp.tags?.includes('speech') || C.rules.get(act.ent)?.spec.tags?.includes('speech'))) return 'Silenced.';
  if (act.if && !act.if(lookCtx(s, c))) return 'Not now.';
  if (asks(s, 'noRise') && C.rules.get(act.path.slice(0, act.path.lastIndexOf('#act.')))?.spec.tags?.includes('undying') && flag(s, 'noRise', u.id)) return 'A rule prevents it.';
  const k = costOf(g, u, sp.cost, c, kindOfAct(act), undefined, act.prog);
  for (const o of opts ?? []) { const y = sp.opts?.find((q) => q.id === o); if (!y) return 'No such option.'; if (y.if && !test(y.if, lookCtx(s, c))) return `${y.label}: not possible.`; if (y.cost) { const m = costOf(g, u, y.cost, c, kindOfAct(act), undefined, act.prog); k.ap += m.ap; k.nrg += m.nrg; k.hp += m.hp; k.items.push(...m.items); } }
  // The Power's own cost rules decide what it takes in AP and NRG (castCost).
  if (sp.power) k.ap = k.nrg = 0;
  const kind = item !== undefined ? 'item' : kindOfAct(act);
  if (!affords(u, k, kind)) return k.ap > freeAp(u, kind) ? `Needs ${k.ap} AP.` : k.nrg > freeNrg(u) ? `Needs ${k.nrg} NRG.` : 'Cannot pay for it.';
  return null;
}
export { loseAp, mods, PLUS, shapeOf, ectx };
export type { Op, Src };
