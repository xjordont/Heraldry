// What a rule may be aimed at: legal choices for a TargetSpec, who an area reaches, and how an op names its combatants.
import { C } from './content.ts';
import { defOps, take, type G } from './core.ts';
import { D } from './data.ts';
import { compile, num, VOC, type ECtx } from './expr.ts';
import { bodyOf, isPlace, PLACE, placeAt, sqOf } from './place.ts';
import { near, parsePlace, parseWho, rolls, type Near, type Nearest, type Spot, type Term, type Whom } from './who.ts';
import { SCAN, TARGETS, type Ctx } from './flow.ts';
import { whatOf } from './facts.ts';
import { areaDirs, areaOrigins, areaWays, asWall, bandsFlat, canPlace, cellsOf, inMelee, lineCells, near2, type Placement, type Shape } from './geom.ts';
import { objsOf } from './object.ts';
import { asks, best, flag, hasCond, span } from './query.ts';
import { adj, asker, board, bodiesAt, cells, count, dist, distTo, fallen, G2, lineTo, losToSq, occ, on, pastNo, reaches, sightNo, terrainCells, unitsAt, unseen, veiled, view, within, area, zoneCells } from './space.ts';
import { human, isAlly, isEnemy, isFoe, meleeReach, lastOf } from './unit.ts';
import { TAG, T_BLOCKING, T_IMPASSABLE, type Choice, type Half, type Obj, type Sel, type SizeCode, type Sq, type Src, type State, type TargetSpec, type Uid, type Unit } from './types.ts';

/** Tags that a piece of plain ground may have. */
const GROUND_TAGS = TAG.natural | TAG.indoors;
/** Set by attack.ts: why this combatant cannot attack that one now in one of these ways, or null. */
export const WAYS: { no: (s: State, u: Unit, t: Unit, o: { how?: string; with?: string }, own: Uid) => string | null } = { no: () => null };
/** Expression context without a running step: for legality and previews. */
export const lookCtx = (s: State, c: Ctx): ECtx => ({ s, self: c.self, tgt: c.tgt, by: c.by, own: c.own, it: c.it, src: s.srcs.find((x) => x.id === c.src) ?? null, names: c.names, v: c.v, e: c.e, sel: c.sel, ent: c.ent });

/** Range in half inches, or null for any distance. A melee range uses the square bands. */
export function rangeOfSpec(s: State, u: Unit, t: TargetSpec, c: Ctx): Half | 'melee' | null {
  if (t.range === undefined || t.range === 'global') return null;
  if (t.range === 'melee') return 'melee';
  const e = lookCtx(s, c);
  // Before it is declared there is no Source yet, and a rule may ask whether it is a loud one (11969).
  if (!e.src && asks(s, 'rangeMult')) e.src = { k: c.ent?.startsWith('pow.') ? 'power' : 'ability', by: u.id, ent: c.ent ?? '', types: [], v: { tags: c.names?.tags ?? C.powers.get(c.ent ?? '')?.spec.tags ?? C.rules.get(c.ent ?? '')?.spec.tags ?? [] } } as unknown as Src;
  return near2(Math.max(0, span(s, 'range', u.id, num(t.range, e), { src: e.src, e: { kind: c.ent?.startsWith('pow.') ? 'power' : 'ability', ent: c.ent } })));
}
export const maxOf = (s: State, t: TargetSpec, c: Ctx): number => Math.max(1, num(t.n ?? 1, lookCtx(s, c)));
export const minOf = (s: State, t: TargetSpec, c: Ctx, index: number, before: Sel[] | undefined = c.sel): number => (t.t === 'self' ? 0 : t.upTo ? (index > 0 && !(t.due && compile(t.due)(lookCtx(s, { ...c, sel: before }))) ? 0 : 1) : Math.min(maxOf(s, t, c), 1e9));

/** `area`: an area that affects each enemy does not affect a scenario NPC, though an attack may still choose one (11126). */
export function relation(s: State, u: Unit, x: Unit, who: TargetSpec['who'] | TargetSpec['hits'], area = false): boolean {
  switch (who) {
    case undefined: case 'any': return true;
    case 'enemy': return isFoe(s, u, x) && !(area && x.kind === 'npc' && x.side === 2);
    case 'ally': return isAlly(s, u, x);
    case 'allyOrSelf': return x.id === u.id || isAlly(s, u, x);
    case 'other': return x.id !== u.id;
    case 'monster': return x.kind === 'monster';
    case 'hero': return x.kind === 'hero';
    case 'corpse': return x.at === 'dead';
  }
}

/** Where an earlier choice lies, to measure from: a combatant, a square, the origin of an area, or an object. */
const spotAt = (s: State, k: Sel | undefined): Unit | undefined => { const o = k?.o?.length ? s.objs.find((y) => y.id === k.o![0]) : undefined; return k?.u?.length ? s.units[k.u[0]] : k?.sq?.length ? bodyOf(s, placeAt(k.sq[0])) : k?.at !== undefined ? bodyOf(s, placeAt(k.at)) : o ? bodyOf(s, placeAt(o.held >= 0 ? s.units[o.held].sq : o.sq)) : undefined; };
/** The context of a choice sees those made before it. */
const after = (c: Ctx, chosen: Sel[]): Ctx => (chosen.length ? { ...c, sel: chosen } : c);
const EARLIER = 'Choose the earlier target first.';

/** What an effect is, for rules that keep somebody from it or it from somebody (4415): its entry, what kind of thing it is, and for a Power whether it harms. */
export function effectOf(ent: string | undefined): Record<string, unknown> {
  const P = ent === undefined ? undefined : C.powers.get(ent);
  return { ent, what: whatOf(ent, null), ...(P ? { harmful: P.spec.harmful ?? SCAN.of(P.prog).harmful, tier: (D.scroll(ent!) ?? D.power(ent!)).tier, trad: (D.scroll(ent!) ?? D.power(ent!)).trad } : {}) };
}

/** Why combatant `x` is not a legal choice, or null. `chosen` are the choices of the TargetSpecs before this one, and `own` those made for this one. Without `u`, a rule that nobody holds asks. */
export function unitNo(s: State, u: Unit | undefined, t: TargetSpec, c: Ctx, x: Unit, chosen: Sel[] = [], own: readonly Uid[] = []): string | null {
  const no = whoNo(s, u, t, c, x, chosen);
  if (no) return no;
  if (t.distinct && chosen.some((k) => k?.u?.includes(x.id))) return 'Already chosen.';
  if (t.chain !== undefined) {
    // Each lies near the one before it, and the first near the last choice before this TargetSpec.
    const last = own.length ? own[own.length - 1] : chosen[chosen.length - 1]?.u?.at(-1);
    if (own.includes(x.id) || chosen.some((k) => k?.u?.includes(x.id))) return 'Already chosen.';
    if (last === undefined) { if (chosen.length) return EARLIER; } else if (dist(s, s.units[last], x) > num(t.chain, lookCtx(s, c)) * 2) return 'Too far from the one before.';
  }
  if (t.together !== undefined && own.length) { const d = num(t.together, lookCtx(s, c)) * 2; if (own.some((y) => y !== x.id && dist(s, s.units[y], x) > d)) return 'Too far from another target.'; }
  return null;
}
/** 15883: only an attack or a damaging effect may target what is no combatant. */
const hurts = (t: TargetSpec, c: Ctx): boolean => { const P = c.ent === undefined ? undefined : C.powers.get(c.ent); return P ? SCAN.of(P.prog).damaging : t.who === 'enemy' || !!t.attack; };
function whoNo(s: State, u: Unit | undefined, t: TargetSpec, c: Ctx, x: Unit, chosen: Sel[]): string | null {
  // Whoever has been swallowed reaches nobody but themselves (RC532 7850).
  const inside = u?.at === 'swallowed';
  if (inside ? x.id !== u.id : t.who === 'corpse' ? x.at !== 'dead' && !(x.at === 'in' && x.hp <= 0) : x.at !== 'in') return 'Not on the board.';
  if (inside) return !relation(s, u, x, t.who) ? 'Not a legal target.' : t.if && !compile(t.if)(lookCtx(s, { ...after(c, chosen), tgt: x.id, it: x.id })) ? 'It does not qualify.' : null;
  if (!u) return x.x?.inert || (t.who && !ANYONE.has(t.who)) || (t.who === 'hero' && x.kind !== 'hero') || (t.who === 'monster' && x.kind !== 'monster') || (t.if && !compile(t.if)(lookCtx(s, { ...after(c, chosen), tgt: x.id, it: x.id }))) ? 'It does not qualify.' : null;
  if (!relation(s, u, x, t.who)) return t.who === 'enemy' ? 'Not an enemy.' : t.who === 'ally' || t.who === 'allyOrSelf' ? 'Not an ally.' : 'Not a legal target.';
  if (x.x?.inert || (x.still && !hurts(t, c))) return 'It cannot be chosen.';
  const c1 = { ...after(c, chosen), tgt: x.id, it: x.id };
  // Who has died is measured by the space where they fell. Nothing hides them there.
  const dead = t.who === 'corpse', b = dead ? fallen(s, x) : x;
  const about = !dead && asks(s, 'untargetable') ? effectOf(c.ent) : undefined;
  if (t.t === 'unit' && !t.unseen && !dead) { const no = unseen(s, u, x, null, about) ?? (t.los === false ? null : veiled(s, u, x)); if (no) return no; }
  if (about && !isEnemy(s, u, x) && flag(s, 'untargetable', x.id, { by: u.id, tgt: u.id, e: { kind: x.id === u.id ? 'self' : 'ally', ...about } })) return x.id === u.id ? 'You cannot be chosen for it.' : 'Allies cannot choose them.';
  if (x.id !== u.id) {
    // For enemies `unseen` has asked already.
    if (dead || t.unseen || t.t !== 'unit' || !isEnemy(s, u, x)) { const no = pastNo(s, u, dead ? x.sq : x, null, c.ent); if (no) return no; }
    const r = rangeOfSpec(s, u, t, c);
    if (r === 'melee') { if (dead ? !adj(s, u, b) : !reaches(s, u, x, Math.max(1, meleeReach(s, u)))) return 'Out of reach.'; } else if (r !== null || t.los !== false) {
      if (r !== null && dist(s, u, b) > r) return 'Out of range.';
      if (dead) { if (t.los !== false && t.range !== 'global' && !losToSq(s, u, x.sq, r ?? 999, c.ent)) return 'No Line of Sight.'; } else if (t.los !== false && t.range !== 'global') { const v = view(s, u, x, r ?? 999, false, null, c.ent); if (!v.ok) return v.why; }
    }
    const seal = sealed(s, c);
    if (seal) { const v = dead || t.los === false || t.range === 'global' ? null : view(s, u, x, typeof r === 'number' ? r : 999, false, null, c.ent); if (barred(s, seal, cells(s, x), v ? [v.from, v.to] : null)) return 'No magic works there.'; }
  }
  if (t.attack) { const no = WAYS.no(s, u, x, t.attack, c.own); if (no) return no; }
  if (t.near && t.near[0] < chosen.length) {
    const k = chosen[t.near[0]], a = spotAt(s, k);
    if (!a) return EARLIER;
    if (k.u?.includes(x.id)) return 'Already chosen.';
    if (dist(s, a, b) > near2(num(t.near[1], lookCtx(s, c)))) return 'Too far from the first choice.';
  }
  if (t.if && !compile(t.if)(lookCtx(s, c1))) {
    // The commonest reasons have words of their own.
    const down = /\bknockedOut\b/.test(t.if) && hasCond(x, 'knockedOut');
    return down ? `${x.name} is Knocked Out.` : /\bmayCarry\b/.test(t.if) ? `${x.name} cannot carry it.` : 'It does not qualify.';
  }
  return null;
}
/** Words for whom a rule without a holder may still choose. */
const ANYONE = new Set<TargetSpec['who']>(['any', 'hero', 'monster', 'corpse']);
export const unitChoices = (s: State, u: Unit | undefined, t: TargetSpec, c: Ctx, chosen: Sel[] = [], own: readonly Uid[] = []): Uid[] => (t.who === 'corpse' ? s.units : s.units.filter((x) => x.at === 'in' || (x === u && x.at === 'swallowed'))).filter((x) => unitNo(s, u, t, c, x, chosen, own) === null).map((x) => x.id);

/** Areas that no Power or scroll may be aimed into or across, for a Power that is being declared (8944). */
const sealed = (s: State, c: Ctx): Sq[][] | null => (s.zones.some((z) => z.seal) && !!c.ent && /^(pow|scr)\./.test(c.ent) ? s.zones.filter((z) => z.seal).map((z) => zoneCells(s, z)) : null);
const barred = (s: State, l: Sq[][], to: readonly Sq[], line: [Sq, Sq] | null): boolean => l.some((cs) => to.some((q) => cs.includes(q)) || (!!line && line[0] >= 0 && lineCells(s.map.w, s.map.h, line[0], line[1]).some((q) => cs.includes(q))));

/** Squares that a point, a placement, or the origin of an area may use. */
/** Set by move.ts: which squares are open to the teleport of a combatant that `by` makes, or null when it cannot be teleported at all. `clear`: none beside an enemy. */
export const TELE: {
  test: (s: State, u: Unit, by: Uid, clear: boolean) => ((q: Sq) => boolean) | null;
  /** The same as whole places for somebody of several squares, whose space has to fit and is measured from its nearest square (608, 1355). */
  big: (s: State, u: Unit, max: Half, los: boolean, clear: boolean, air: boolean, ent?: string) => Sq[];
} = { test: () => () => true, big: () => [] };
/** Set by move.ts: where a legal path of so many half inches leads, from an object that `u` moves or from a combatant (4505). */
export const PATHS: { to: (s: State, u: Unit, from: Unit | Obj, max: Half) => Sq[] } = { to: () => [] };
export function squareChoices(s: State, u: Unit | undefined, t: TargetSpec, c: Ctx, chosen: Sel[] = []): Sq[] {
  const g = G2(s);
  if (t.path !== undefined && u) {
    const k = chosen[t.path], from = k?.u?.length ? s.units[k.u[0]] : k?.o?.length ? s.objs.find((x) => x.id === k.o![0]) : undefined, r = rangeOfSpec(s, u, t, c), o = occ(s);
    return from ? where(s, t, c, PATHS.to(s, u, from, typeof r === 'number' ? r : 1e9).filter((q) => canPlace(g, o, q, 1, -1)), chosen) : [];
  }
  if (!u) { const o = occ(s), out: Sq[] = []; for (let q = 0; q < g.n; q++) if (t.t === 'square' ? canPlace(g, o, q, 1, -1) : g.type[q] !== T_BLOCKING) out.push(q); return where(s, t, c, out, chosen); }
  if (!on(u)) return [];
  const r = rangeOfSpec(s, u, t, c), sh = shapeOf(s, t, c);
  if (t.t === 'area' && sh && selfOrigin(t, sh)) return cells(s, u);
  const max = r === 'melee' ? 3 : r;
  if (t.t === 'feature') return featureSquares(s, u, t, c, r);
  const b = board(s, c.ent);
  let out = areaOrigins(b, u.sq, u.sz, u.z, max, t.los === false || t.range === 'global').filter((q) => t.los === false || t.range === 'global' || losToSq(s, u, q, max ?? 999, c.ent));
  if (t.t === 'square' && t.air && u.sz >= 2) out = TELE.big(s, u, max ?? 9999, t.los !== false && t.range !== 'global', !!t.clear, human(u.side) && best(s, 'fly', u.id, 'max') !== null, c.ent);
  else if (t.t === 'square') { const o = occ(s), air = !!t.air && human(u.side) && best(s, 'fly', u.id, 'max') !== null; out = out.filter((q) => canPlace(g, o, q, 1, -1, air)); } else out = out.filter((q) => g.type[q] !== T_BLOCKING && !(t.t === 'area' && b.shut?.has(q)));
  // A wall that looks solid takes no aim, so that aiming at it does not tell what it is.
  const wide = t.t === 'square' && t.air && u.sz >= 2 ? u.sz : 1;
  out = out.filter((q) => (wide === 1 ? !asWall(g, q) : !cellsOf(g.w, q, wide).some((x) => asWall(g, x))));
  if (r === 'melee') out = out.filter((q) => inMelee(g, u.sq, u.sz, u.z, q, 1, g.type[q] === T_IMPASSABLE ? u.z : g.elev[q], 1));
  if (t.t === 'square' && t.air) { const may = TELE.test(s, u, u.id, !!t.clear); out = may ? out.filter(may) : []; } else if (t.clear) { const l = s.units.filter((x) => on(x) && x.hp > 0 && isEnemy(s, u, x)); out = out.filter((q) => !l.some((x) => bandsFlat(g.w, q, 1, x.sq, x.sz) <= 1)); }
  out = where(s, t, c, out, chosen);
  const seal = sealed(s, c);
  if (seal) out = out.filter((q) => !barred(s, seal, [q], t.los === false || t.range === 'global' ? null : lineTo(s, u, q, max ?? 999, c.ent)));
  if (asks(s, 'noPast')) out = out.filter((q) => !pastNo(s, u, q, null, c.ent));
  if (sh && bound(t)) out = out.filter((q) => areaWays(b, sh, q).some((w) => layNo(s, u, t, w.cells, c, chosen) === null));
  return out;
}
/** The one reason why a square is not among the `squareChoices`, or null when no short sentence says it. */
export function squareNo(s: State, u: Unit, t: TargetSpec, c: Ctx, q: Sq, chosen: Sel[] = []): string | null {
  const g = G2(s), sh = shapeOf(s, t, c), r = rangeOfSpec(s, u, t, c), free = t.los === false || t.range === 'global';
  if (t.path !== undefined || !on(u) || t.t === 'feature' || (t.t === 'area' && sh && selfOrigin(t, sh)) || q < 0 || q >= g.n) return null;
  if (g.type[q] === T_BLOCKING || asWall(g, q)) return 'That square is Blocking Terrain.';
  if (typeof r === 'number' && t.range !== 'global' && distTo(s, u, q) > r) return 'That square is out of range.';
  const blind = free ? null : sightNo(s, u, q, c.ent);
  if (blind) return blind;
  if (t.t === 'square' && !t.air && !canPlace(g, occ(s), q, 1, -1)) return bodiesAt(s, [q]).length ? 'Somebody stands in that square.' : 'Nobody can stand in that square.';
  if (sh && bound(t)) return areaWays(board(s, c.ent), sh, q).map((w) => layNo(s, u, t, w.cells, c, chosen)).find((x) => x !== null) ?? null;
  return null;
}
/** Is an area bound to more than its origin? A wall is laid where nobody stands (R-10). */
export const bound = (t: TargetSpec): boolean => !!t.empty || !!t.apart || (!!t.shape && 'wall' in t.shape);
/** Why an area may not cover these squares, or null. */
export function layNo(s: State, u: Unit, t: TargetSpec, cs: Sq[], c: Ctx, chosen: Sel[]): string | null {
  if (!cs.length) return 'It does not fit there.';
  if (t.empty || (t.shape && 'wall' in t.shape)) {
    const g = G2(s);
    if (cs.some((q) => g.type[q] === T_BLOCKING || g.type[q] === T_IMPASSABLE)) return 'An obstacle is in the way.';
    if (bodiesAt(s, cs).length) return 'Somebody stands there.';
    if (s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).some((q) => cs.includes(q)))) return 'Something lies there.';
  }
  if (t.apart && chosen.some((k) => k?.at !== undefined && selCells(s, u, t, k, c).some((q) => cs.includes(q)))) return 'It may not overlap an earlier one.';
  return null;
}
/** Keeps the squares that lie near an earlier choice, and for which the `if` is true. The name `sq` is the square, as a place. */
function where(s: State, t: TargetSpec, c: Ctx, out: Sq[], chosen: Sel[]): Sq[] {
  if (t.near && t.near[0] < chosen.length) {
    const b = spotAt(s, chosen[t.near[0]]), m = near2(num(t.near[1], lookCtx(s, c)));
    if (!b) return [];
    const own = cellsOf(s.map.w, b.sq, b.sz);
    out = out.filter((q) => distTo(s, b, q) <= m && !own.includes(q));
  }
  // The `if` of an area is about those inside.
  if (t.if && t.t !== 'area') { const f = compile(t.if), e = lookCtx(s, after(c, chosen)); out = out.filter((q) => f({ ...e, names: { ...e.names, sq: placeAt(q) } })); }
  return out;
}
/** Squares of terrain pieces, doors, and walls. The ground itself is none, and Blocking squares may be chosen. */
function featureSquares(s: State, u: Unit, t: TargetSpec, c: Ctx, r: Half | 'melee' | null): Sq[] {
  const g = G2(s), f = t.if ? compile(t.if) : null, e = lookCtx(s, c), out: Sq[] = [], reach = r === 'melee' ? Math.max(1, meleeReach(s, u)) : 0;
  for (let q = 0; q < g.n; q++) {
    const k = g.feat[q];
    if (k < 0 || (!g.type[q] && !(g.tags[q] & ~GROUND_TAGS) && !s.map.features[k].hazard)) continue;
    if (reach ? bandsFlat(g.w, u.sq, u.sz, q, 1) > reach : r !== null && distTo(s, u, q) > (r as Half)) continue;
    if (t.los !== false && t.range !== 'global' && !losToSq(s, u, q, reach || r === null ? 999 : (r as Half), c.ent)) continue;
    if ((!f || f({ ...e, names: { ...e.names, sq: placeAt(q) } })) && !pastNo(s, u, q, null, c.ent)) out.push(q);
  }
  return out;
}
/** A line without a printed length: it is as long as the Range, and starts at the user (718). */
const rangeLine = (t: { shape?: TargetSpec['shape'] }): boolean => !!t.shape && 'line' in t.shape && t.shape.line[0] === 'range';
export function shapeOf(s: State, t: { shape?: TargetSpec['shape'] }, c: Ctx): Shape | null {
  if (!t.shape) return null;
  const e = lookCtx(s, c), out: Record<string, any> = {};
  let sh = t.shape as Record<string, any>;
  if (rangeLine(t)) { const u = s.units[c.self], r = u ? rangeOfSpec(s, u, t as TargetSpec, c) : null; sh = { line: [typeof r === 'number' ? r / 2 : 1, sh.line[1]] }; }
  for (const k in sh) out[k] = Array.isArray(sh[k]) ? sh[k].map((x: any) => num(x, e)) : num(sh[k], e);
  if ('burst' in out && (t as TargetSpec).range === undefined) return { aura: out.burst };
  return out as Shape;
}
/** Does this area start at its user? Cones, lines, and Auras do, unless the entry gives a range for the origin. */
export const selfOrigin = (t: TargetSpec, sh: Shape): boolean => 'aura' in sh || ((t.range === undefined || rangeLine(t)) && ('cone' in sh || 'line' in sh));
export const needsDir = (sh: Shape): boolean => 'cone' in sh || 'line' in sh || 'wall' in sh;

/** Squares of a chosen area. */
export function selCells(s: State, u: Unit, t: TargetSpec, sel: Sel, c: Ctx): Sq[] {
  const sh = shapeOf(s, t, c);
  if (!sh || !on(u)) return [];
  const self = { sq: u.sq, sz: u.sz };
  if ('aura' in sh) return area(s, sh, { at: u.sq, self, z: u.z }, c.ent);
  if (sel.at === undefined || sel.at < 0) return [];
  const p: Placement = { at: sel.at, ...(sel.dir !== undefined ? { dir: sel.dir } : {}), ...(sel.rot !== undefined ? { rot: sel.rot } : {}), ...(selfOrigin(t, sh) ? { self, z: u.z } : {}) };
  return area(s, sh, p, c.ent);
}
/** Everyone that an area affects now. */
export function selHits(s: State, u: Unit, t: TargetSpec, sel: Sel, c: Ctx, cs = selCells(s, u, t, sel, c)): Uid[] {
  const f = t.if ? compile(t.if) : null, e = lookCtx(s, c);
  return unitsAt(s, cs).filter((id) => { const x = s.units[id]; if (!relation(s, u, x, t.hits ?? 'any', true)) return false; if (x.id === u.id && t.hits === undefined && 'aura' in (t.shape ?? {})) return false; return !f || !!f({ ...e, tgt: id, it: id }); });
}
/** The centre of an area at this origin: its square, and the block of squares in the middle. A rectangle with even sides has four of them (720). */
export function middle(s: State, sh: Shape | null, at: Sq, rot = 0): [Sq, Sq, SizeCode] {
  if (sh && 'rect' in sh && sh.rect[0] % 2 === 0 && sh.rect[1] % 2 === 0) { const w = s.map.w, x = (at % w) - (rot & 1), y = ((at / w) | 0) - ((rot >> 1) & 1); if (x >= 0 && y >= 0 && x + 1 < w && y + 1 < s.map.h) return [at, y * w + x, 2]; }
  return [at, at, 1];
}
/** Squares that give an area its direction from `at`: one for each different way to lay it (R-251). A wall runs in one of 8, and it must fit. Where nothing can be covered, one way is as good as another. */
export function dirChoices(s: State, at: Sq, sh: Shape, o?: { u: Unit; t: TargetSpec; c: Ctx; chosen: Sel[] }): Sq[] {
  const g = board(s, o?.c.ent), fast = !!o && bound(o.t), own = !!o && selfOrigin(o.t, sh) && on(o.u);
  const l = areaWays(g, sh, at, own ? { self: { sq: o.u.sq, sz: o.u.sz }, z: o.u.z } : {}).filter((w) => !fast || layNo(s, o.u, o.t, w.cells, o.c, o.chosen) === null).map((w) => w.place.dir!);
  return l.length || fast || 'wall' in sh ? l : areaDirs(g, at, 1);
}

/** Why a set of choices is not legal, or null. */
export function selNo(s: State, u: Unit, specs: TargetSpec[], sels: Sel[], c: Ctx): string | null {
  for (let i = 0; i < specs.length; i++) {
    const t = specs[i], sel = sels[i] ?? {}, lo = minOf(s, t, c, i, sels.slice(0, i)), hi = maxOf(s, t, c), chosen = sels.slice(0, i);
    switch (t.t) {
      case 'self': break;
      case 'unit': {
        const l = sel.u ?? [];
        if (new Set(l).size !== l.length) return 'Choose different targets.';
        if (l.length > hi) return `At most ${hi}.`;
        for (let k = 0; k < l.length; k++) { const x = s.units[l[k]]; if (!x) return 'Nobody there.'; const no = unitNo(s, u, t, c, x, chosen, l.slice(0, k)); if (no) return no; }
        if (l.length < lo && unitChoices(s, u, t, c, chosen, l).some((x) => !l.includes(x))) return lo > 1 ? `Choose ${lo}.` : 'Choose a target.';
        if (!l.length && lo > 0) return 'There is no legal target.';
        break;
      }
      case 'point': case 'square': case 'feature': {
        const l = sel.sq ?? [];
        if (l.length > hi || new Set(l).size !== l.length) return 'Too many squares.';
        if (l.length < lo) return 'Choose a square.';
        const ok = squareChoices(s, u, t, c, chosen);
        const off = l.find((q) => !ok.includes(q)); if (off !== undefined) return squareNo(s, u, t, c, off, chosen) ?? 'That square is not legal.';
        break;
      }
      case 'area': {
        const sh = shapeOf(s, t, c)!;
        if ('aura' in sh) break;
        if (sel.at === undefined) return 'Place the area.';
        if (!squareChoices(s, u, t, c, chosen).includes(sel.at)) return squareNo(s, u, t, c, sel.at, chosen) ?? 'The area cannot start there.';
        if (needsDir(sh) && (sel.dir === undefined || sel.dir === sel.at || sel.dir < 0 || sel.dir >= s.map.w * s.map.h)) return 'Choose a direction.';
        if (bound(t)) { const no = layNo(s, u, t, selCells(s, u, t, sel, c), c, chosen); if (no) return no; }
        break;
      }
      case 'object': { const l = sel.o ?? []; if (l.length > hi) return 'Too many objects.'; if (l.length < lo) return 'Choose an object.'; if (l.some((o) => !objectChoices(s, u, t, after(c, chosen)).includes(o))) return 'That object is not legal.'; break; }
      case 'item': { const l = sel.o ?? []; if (l.length > hi) return 'Too many items.'; if (l.length < lo) return 'Choose an item.'; if (l.some((o) => !itemChoices(s, u, t, after(c, chosen)).includes(o))) return 'That item is not legal.'; break; }
    }
  }
  return null;
}
export function objectChoices(s: State, u: Unit, t: TargetSpec, c: Ctx): number[] {
  const r = rangeOfSpec(s, u, t, c), f = t.if ? compile(t.if) : null, e = lookCtx(s, c);
  return s.objs.filter((o) => {
    if (o.gone || o.sq < 0) return false;
    // One pair of squares must be both near enough and in sight (608).
    const far = r === 'melee' || r === null ? 3 : r;
    if (!(o.cells ?? [o.sq]).some((q) => distTo(s, u, q) <= far && (t.los === false || losToSq(s, u, q, r === 'melee' || r === null ? 999 : r, c.ent)) && !pastNo(s, u, q, null, c.ent))) return false;
    return !f || !!f({ ...e, names: { ...e.names, obj: o.id, okind: o.kind, okey: o.key } });
  }).map((o) => o.id);
}
export function itemChoices(s: State, u: Unit, t: TargetSpec, c: Ctx): number[] {
  const f = t.if ? compile(t.if) : null, e = lookCtx(s, c);
  return u.items.map((_, i) => i).filter((i) => { const it = u.items[i]; return it.q > 0 && (!f || !!f({ ...e, names: { ...e.names, item: i, ikey: it.e, slot: it.slot ?? '', held: u.weapons.some((w) => w.i === i) ? 1 : 0 } })); });
}
/** Does a later choice depend on this one? Then the first that comes along is not good enough. */
export const tied = (specs: TargetSpec[], i: number): boolean => specs.some((x, j) => j > i && ((x.near && x.near[0] === i) || x.path === i || x.distinct || x.apart || (x.chain !== undefined && j === i + 1) || (!!x.if && x.if.includes(`t${i}`))));
/** Is there any legal way to make every choice? */
export function selAny(s: State, u: Unit, specs: TargetSpec[], c: Ctx, sels: Sel[] = []): boolean {
  const i = sels.length;
  if (i >= specs.length) return true;
  const t = specs[i];
  if (minOf(s, t, c, i, sels) === 0) return true;
  const linked = tied(specs, i);
  const go = (xs: Sel[]): boolean => (linked ? xs.some((x) => selAny(s, u, specs, c, [...sels, x])) : xs.length > 0 && selAny(s, u, specs, c, [...sels, xs[0]]));
  switch (t.t) {
    case 'unit': return go(unitChoices(s, u, t, c, sels).map((x) => ({ u: [x] })));
    case 'point': case 'square': case 'feature': return go(squareChoices(s, u, t, c, sels).map((q) => ({ sq: [q] })));
    case 'area': return go(squareChoices(s, u, t, c, sels).map((q) => ({ at: q })));
    case 'object': return go(objectChoices(s, u, t, c).map((o) => ({ o: [o] })));
    case 'item': return go(itemChoices(s, u, t, c).map((o) => ({ o: [o] })));
    default: return true;
  }
}
TARGETS.any = (g, u, specs, c) => selAny(g.s, u, specs as TargetSpec[], c);
TARGETS.who = (g, c, w) => resolveWho(g, c, w, undefined, 0);
TARGETS.effect = effectOf;

/* ------------------------------------------------------------------- who */

/** Settles which of several equally near combatants is meant. */
type Settle = (tied: Uid[], t: Nearest, c: ECtx) => Uid;
const inPlay = (s: State, x: Uid): boolean => s.units[x].at === 'in';
/** Everyone whose spaces a movement went through, or came within `r` of on its way: not only where it began and ended (7770). */
function passers(s: State, trail: readonly Sq[], u: Uid, r: Near | null): Uid[] {
  const m = s.units[u], w = s.map.w;
  if (!m) return [];
  return s.units.filter((x) => x.id !== u && x.at === 'in' && trail.some((q, i) => (r === null ? i > 0 && cellsOf(w, q, m.sz).some((c) => cellsOf(w, x.sq, x.sz).includes(c)) : q >= 0 && within(s, { ...m, sq: q }, x, r, 1)))).map((x) => x.id);
}
function termOf(t: Term, c: ECtx, settle?: Settle, ok?: (x: Uid) => boolean, each: 0 | 1 | 2 = 0): Uid[] {
  const s = c.s, one = (x: unknown): Uid[] => (typeof x === 'number' && x >= 0 && x < PLACE ? [x] : []);
  switch (t.k) {
    case 'role': return one(c[t.n]);
    case 'member': { const u = (c as unknown as Record<string, Uid>)[t.of]; return u >= 0 ? one(VOC.member[t.f](c, u)) : []; }
    case 'name': { const v = c.names?.[t.n]; return Array.isArray(v) ? v.filter((x) => typeof x === 'number' && x >= 0 && x < PLACE) : one(v); }
    case 'sel': { const l = (c.sel?.[t.i]?.u ?? []).filter((x) => s.units[x].at !== 'gone'); return t.part === 'first' ? l.slice(0, 1) : t.part === 'rest' ? l.slice(1) : l; }
    case 'area': return ((c.names?.area as Uid[]) ?? []).filter((x) => inPlay(s, x));
    case 'zone': { const k = c.names?.home ?? c.names?.zone, z = k === undefined ? undefined : s.zones.find((x) => x.id === k); return z ? unitsAt(s, zoneCells(s, z)) : []; }
    case 'targets': return (c.src?.tg ?? []).filter((x) => inPlay(s, x));
    case 'affected': return (c.src?.aff ?? []).filter((x) => inPlay(s, x));
    case 'hit': return Object.keys(c.src?.dealt ?? {}).map(Number).filter((x) => c.src!.dealt[x] > 0 && s.units[x].at !== 'gone');
    case 'passed': return passers(s, (c.e?.trail as Sq[]) ?? [], c.it >= 0 ? c.it : c.self, t.r ? near(t.r(c)) : null);
    case 'query': {
      if (!t.of) return s.units.filter((x) => x.at === 'in' && (t.kind === 'any' || (t.kind.startsWith('heroes') ? x.kind === 'hero' && (x.hp > 0 || t.kind === 'heroes') && (t.side === undefined || x.side === t.side) : x.kind === 'monster'))).map((x) => x.id);
      const r = t.r ? near(t.r(c)) : undefined, w = t.of.k === 'who' || t.of.k === 'here' ? t.of.w : null;
      // Round the places of everyone whom the attack or Power aimed at or damaged, on their feet or not (3071).
      if (w?.l.some((x) => x.k === 'hit' || x.k === 'targets' || x.k === 'affected')) return [...new Set(whoOf(w, c, settle).filter((x) => s.units[x].sq >= 0).flatMap((x) => { const at = placeAt(s.units[x].sq, s.units[x].sz); return count(s, t.kind, at, r, { ...asker(c, at, t.f, r, t.los), each }); }))];
      const of = spotOf(t.of, c);
      return of < 0 ? [] : count(s, t.kind, of, r, { ...asker(c, of, t.f, r, t.los), each });
    }
    case 'nearest': {
      const of = spotOf(t.q.of!, c), l = (of < 0 ? [] : termOf(t.q, c)).filter((x) => x !== of && (!ok || ok(x)));
      if (l.length < 2) return l;
      const from = bodyOf(s, of), d = l.map((x) => dist(s, from, s.units[x])), m = Math.min(...d), tied = l.filter((_, i) => d[i] === m);
      return tied.length > 1 && settle ? [settle(tied, t, c)] : tied;
    }
  }
}
/** Who is meant, each of them once, in the order of the words. `ok` narrows a choice among equals before it is made: the nearest such enemy. */
export function whoOf(w: Whom, c: ECtx, settle?: Settle, ok?: (x: Uid) => boolean, each: 0 | 1 | 2 = 0): Uid[] {
  if (w.l.length === 1) return termOf(w.l[0], c, settle, ok, each);
  const out: Uid[] = [];
  for (const t of w.l) for (const x of termOf(t, c, settle, ok, each)) if (!out.includes(x)) out.push(x);
  return out;
}
const edges = (s: State): Sq[] => { const { w, h } = s.map, out: Sq[] = []; for (let q = 0; q < w * h; q++) if (q < w || q >= w * (h - 1) || q % w === 0 || q % w === w - 1) out.push(q); return out; };
const closest = (s: State, u: Unit | undefined, l: Sq[]): Sq[] => { if (!u || !on(u)) return l.slice(0, 1); let m = Infinity, out: Sq[] = []; for (const q of l) { const d = distTo(s, u, q); if (d < m) { m = d; out = [q]; } else if (d === m) out.push(q); } return out; };
const whereObj = (s: State, o: Obj | undefined): number => (!o || o.gone ? -1 : o.held >= 0 ? placeAt(s.units[o.held].sq, s.units[o.held].sz) : placeAt(o.sq));
/** Where a named mark of the map lies. The scenario may have moved it. */
export const marked = (s: State, k: string): Sq[] => { const at = (s.scen.marks as Record<string, Sq> | undefined)?.[k]; return at !== undefined ? [at] : s.map.marks[k] ?? s.map.zones[k] ?? []; };
/**
 * The combatant or the place that a word names, as one value (place.ts), or -1. `ref` is who asks for the nearest edge, terrain, or object. With `g`,
 * equals are settled by Random Determination.
 */
export function spotOf(p: Spot, c: ECtx, o: { ref?: Uid; g?: G; settle?: Settle } = {}): number {
  const s = c.s, ref = s.units[o.ref ?? c.self], pick = (l: Sq[], why: string): number => placeAt(l.length ? l[l.length > 1 && o.g?.live ? o.g.rd(l.length, why) : 0] : -1);
  switch (p.k) {
    case 'who': {
      const t = p.w.l[0];
      if (t.k === 'sel' && !t.part) { const x = c.sel?.[t.i]; if (x && !x.u?.length) return placeAt(x.sq?.[0] ?? x.at ?? -1); }
      if (t.k === 'name') { const v = c.names?.[t.n]; if (isPlace(v)) return v; }
      return whoOf(p.w, c, o.settle)[0] ?? -1;
    }
    case 'here': { const u = s.units[whoOf(p.w, c, o.settle)[0]]; return u && u.sq >= 0 ? placeAt(u.sq, u.sz) : -1; }
    case 'origin': if (typeof c.names?.origin === 'number') return placeAt(c.names.origin); if (typeof c.names?.point === 'number') return placeAt(sqOf(c.names.point)); // falls through
    case 'point': {
      // The middle of an area with even sides is a block of four squares (720). `origin` is the one of them that was chosen (R-193).
      if (typeof c.names?.point === 'number') { const q = sqOf(c.names.point), m = c.names.mid as [Sq, Sq, SizeCode] | undefined; return m && m[0] === q && m[2] > 1 ? placeAt(m[1], m[2]) : placeAt(q); }
      for (const x of c.sel ?? []) { if (x?.sq?.length) return placeAt(x.sq[0]); if (x?.at !== undefined) return placeAt(x.at); }
      return -1;
    }
    case 'v': { const v = c.v?.[p.n]; return v === undefined || v < 0 ? -1 : placeAt(sqOf(v)); }
    case 'centre': return placeAt((s.map.h >> 1) * s.map.w + (s.map.w >> 1));
    case 'obj': {
      if (p.key === undefined) return whereObj(s, s.objs.find((x) => x.id === (c.names?.obj ?? c.e?.oid ?? c.e?.obj)));
      const l = objsOf(s, p.key).filter((x) => x.held >= 0 || x.sq >= 0);
      if (l.length < 2 || !ref || !on(ref)) return whereObj(s, l[0]);
      const at = l.map((x) => whereObj(s, x)), d = at.map((x) => dist(s, ref, bodyOf(s, x))), m = Math.min(...d), t = at.filter((_, i) => d[i] === m);
      return t[t.length > 1 && o.g?.live ? o.g.rd(t.length, `nearest ${p.key}`) : 0];
    }
    case 'mark': return pick(closest(s, ref, marked(s, p.id)), p.id);
    case 'terrain': return pick(closest(s, ref, terrainCells(s, p.name)), `nearest ${p.name} terrain`);
    case 'edge': {
      const { w, h } = s.map;
      return p.random ? pick([w >> 1, (h >> 1) * w + w - 1, (h - 1) * w + (w >> 1), (h >> 1) * w], 'battlefield edge') : pick(closest(s, ref, edges(s)), 'nearest battlefield edge');
    }
  }
}
VOC.place = (word) => {
  const p = parsePlace(word);
  if (rolls(p)) throw new Error(`at(${word}): an expression cannot roll`);
  return (c) => { const x = spotOf(p, c); return x < 0 || isPlace(x) ? x : placeAt(c.s.units[x].sq, c.s.units[x].sz); };
};
/** 7685 to 7690, 7788: a Monster settles a tie among enemies, or among combatants of either side (R-174), by the lowest HP, then by who hurt it last. Everything else that is left is Random Determination (2.6.3). */
const HUNTED: ReadonlySet<string> = new Set(['enemies', 'enemiesUp', 'others']);
const settler = (g: G, c: Ctx): Settle => (tied, t, e) => {
  const s = g.s, key = `~${t.text}`, was = c.names?.[key], u = s.units[e.self];
  if (tied.includes(was)) return was;
  let l = tied;
  if (u?.kind === 'monster' && HUNTED.has(t.q.kind)) { const m = Math.min(...l.map((x) => Math.max(0, s.units[x].hp))); l = l.filter((x) => Math.max(0, s.units[x].hp) === m); const last = lastOf(u, l); if (last >= 0) l = [last]; }
  const x = l[g.rd(l.length, t.text, l.map((y) => s.units[y].name))];
  (c.names ??= {})[key] = x;
  return x;
};
/** Is this op damage, or something that damage hangs on? Then scenery is an enemy for it (RC532 7854). */
const hurtful = new WeakMap<object, 1 | 2>();
export const reachOf = (o: object): 1 | 2 => { let x = hurtful.get(o); if (!x) hurtful.set(o, (x = /"op":"damage"/.test(JSON.stringify(o)) ? 2 : 1)); return x; };
/** The combatants an op names. A looking engine gets everyone who is tied for the nearest. */
export function resolveWho(g: G, c: Ctx, who: string, ok?: (x: Uid) => boolean, each: 0 | 1 | 2 = 1): Uid[] {
  switch (who) {
    case 'self': return c.self < 0 ? [] : [c.self]; case 'tgt': return c.tgt < 0 ? [] : [c.tgt]; case 'by': return c.by < 0 ? [] : [c.by]; case 'own': return c.own < 0 ? [] : [c.own]; case 'it': return c.it < 0 ? [] : [c.it];
  }
  return whoOf(parseWho(who), lookCtx(g.s, c), g.live ? settler(g, c) : undefined, ok, each);
}
/** The combatant or place that an argument such as `toward`, `from`, or `at` names, or -1. */
export const resolveSpot = (g: G, c: Ctx, word: string, ref?: Uid): number => spotOf(parsePlace(word), lookCtx(g.s, c), { g, ...(ref === undefined ? {} : { ref }), ...(g.live ? { settle: settler(g, c) } : {}) });
/** Does writing `who` leave the role `tgt` as it was? True for the user's own side of the rule. */
export const keepsTgt = (who: string): boolean => who === 'self' || who === 'own' || who === 'by';

/* ------------------------------------------------- choices without a player */

/** How Monsters, and anyone without a controller, choose. src/monsters replaces these with the printed priorities. */
export const AUTO = {
  units: (g: G, _u: Unit, list: Uid[], n: number, why: string): Uid[] => { const l = [...list], out: Uid[] = []; while (out.length < n && l.length) out.push(l.splice(g.rd(l.length, why, l.map((x) => g.s.units[x].name)), 1)[0]); return out; },
  square: (g: G, _u: Unit, list: Sq[], why: string): Sq => (list.length ? list[g.rd(list.length, why)] : -1),
  option: (g: G, _u: Unit, opts: Choice[], why: string): string => opts[g.rd(opts.length, why, opts.map((o) => o.label))].id,
  sel: (g: G, u: Unit, specs: TargetSpec[], c: Ctx, why: string): Sel[] | null => {
    const out: Sel[] = [];
    for (let i = 0; i < specs.length; i++) {
      const t = specs[i], n = maxOf(g.s, t, c);
      if (t.t === 'self') { out.push({}); continue; }
      if (t.t === 'unit') { const l = unitChoices(g.s, u, t, c, out); if (!l.length && minOf(g.s, t, c, i) > 0) return null; out.push({ u: AUTO.units(g, u, l, n, why) }); continue; }
      if (t.t === 'object' || t.t === 'item') { const l = t.t === 'object' ? objectChoices(g.s, u, t, c) : itemChoices(g.s, u, t, c); if (!l.length) return null; out.push({ o: [l[g.rd(l.length, why)]] }); continue; }
      const l = squareChoices(g.s, u, t, c, out);
      if (!l.length) return null;
      const q = AUTO.square(g, u, l, why), sh = shapeOf(g.s, t, c);
      if (t.t !== 'area') out.push({ sq: [q] });
      else if (sh && needsDir(sh)) { const d = dirChoices(g.s, q, sh, { u, t, c, chosen: out }); out.push({ at: q, dir: AUTO.square(g, u, d, why) }); } else out.push({ at: q });
    }
    return out;
  },
};

defOps({
  /** Asks for the choices of a list of TargetSpecs. Result: Sel[], or null when there is no legal choice or the user declines. */
  sel(g, f) {
    const s = g.s, u = s.units[f.v.u], specs = f.v.specs as TargetSpec[], c = f.v.c as Ctx;
    if (f.step === 1) { const a = take(f); return g.pop(a && !Array.isArray(a) && a.k === 'sel' ? a.sel : null); }
    if (!specs.some((t) => needsChoice(s, t, c))) return g.pop(specs.map(() => ({})));
    if (!selAny(s, u, specs, c)) return g.pop(null);
    const side = f.v.ask === undefined ? u.side : s.units[f.v.ask].side;
    if (!human(side)) return g.pop(AUTO.sel(g, u, specs, c, f.v.title ?? 'choice'));
    f.step = 1;
    g.ask(side, 'pick', u.id, f.v.title ?? 'Choose', f.v.may ? [{ id: 'no', label: 'Do not' }] : [], { domain: 'sel', ent: f.v.ent, min: 0, ctx: { specs, c, sid: c.src } });
  },
});
export const needsChoice = (s: State, t: TargetSpec, c: Ctx): boolean => !(t.t === 'self' || (t.t === 'area' && !!t.shape && 'aura' in shapeOf(s, t, c)!));
export { cellsOf, hasCond, C };
