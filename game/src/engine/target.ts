// What a rule may be aimed at: legal choices for a TargetSpec, who an area reaches, and how an op names its combatants.
import { C } from './content.ts';
import { defOps, take, type G } from './core.ts';
import { compile, num, type ECtx } from './expr.ts';
import { TARGETS, type Ctx } from './flow.ts';
import { areaDirs, areaOrigins, canPlace, cellsOf, inMelee, type Placement, type Shape } from './geom.ts';
import { best, flag, hasCond, sum } from './query.ts';
import { cells, count, dist, distTo, G2, losToSq, occ, on, reaches, unitsAt, unseen, view, area } from './space.ts';
import { human, isAlly, isEnemy, meleeReach } from './unit.ts';
import { T_BLOCKING, T_IMPASSABLE, type Choice, type Half, type Sel, type Sq, type State, type TargetSpec, type Uid, type Unit } from './types.ts';

/** Expression context without a running step: for legality and previews. */
export const lookCtx = (s: State, c: Ctx): ECtx => ({ s, self: c.self, tgt: c.tgt, by: c.by, own: c.own, it: c.it, src: s.srcs.find((x) => x.id === c.src) ?? null, names: c.names, v: c.v, e: c.e });

/** Range in half inches, or null for any distance. A melee range uses the square bands. */
export function rangeOfSpec(s: State, u: Unit, t: TargetSpec, c: Ctx): Half | 'melee' | null {
  if (t.range === undefined || t.range === 'global') return null;
  if (t.range === 'melee') return 'melee';
  const e = lookCtx(s, c);
  return Math.max(0, num(t.range, e) + sum(s, 'range', u.id, { src: e.src, e: { kind: c.ent?.startsWith('pow.') ? 'power' : 'ability', ent: c.ent } })) * 2;
}
export const maxOf = (s: State, t: TargetSpec, c: Ctx): number => Math.max(1, num(t.n ?? 1, lookCtx(s, c)));
export const minOf = (s: State, t: TargetSpec, c: Ctx, index: number): number => (t.t === 'self' ? 0 : t.upTo ? (index > 0 ? 0 : 1) : Math.min(maxOf(s, t, c), 1e9));

export function relation(s: State, u: Unit, x: Unit, who: TargetSpec['who'] | TargetSpec['hits']): boolean {
  switch (who) {
    case undefined: case 'any': return true;
    case 'enemy': return isEnemy(s, u, x);
    case 'ally': return isAlly(s, u, x);
    case 'allyOrSelf': return x.id === u.id || isAlly(s, u, x);
    case 'other': return x.id !== u.id;
    case 'monster': return x.kind === 'monster';
    case 'hero': return x.kind === 'hero';
    case 'corpse': return x.at === 'dead';
  }
}

/** Why combatant `x` is not a legal choice, or null. */
export function unitNo(s: State, u: Unit, t: TargetSpec, c: Ctx, x: Unit, chosen: Sel[] = []): string | null {
  if (t.who === 'corpse' ? x.at !== 'dead' && !(x.at === 'in' && x.hp <= 0) : x.at !== 'in') return 'Not on the board.';
  if (!relation(s, u, x, t.who)) return t.who === 'enemy' ? 'Not an enemy.' : t.who === 'ally' || t.who === 'allyOrSelf' ? 'Not an ally.' : 'Not a legal target.';
  if (x.x?.inert) return 'It cannot be chosen.';
  const c1 = { ...c, tgt: x.id, it: x.id };
  if (t.t === 'unit' && !t.unseen) { const no = unseen(s, u, x); if (no) return no; }
  if (isAlly(s, u, x) && flag(s, 'untargetable', x.id, { by: u.id, tgt: u.id, e: { kind: 'ally' } })) return 'Allies cannot choose them.';
  if (x.id !== u.id) {
    const r = rangeOfSpec(s, u, t, c);
    if (r === 'melee') { if (!reaches(s, u, x, Math.max(1, meleeReach(s, u)))) return 'Out of reach.'; } else if (r !== null || t.los !== false) {
      if (r !== null && dist(s, u, x) > r) return 'Out of range.';
      if (t.los !== false && t.range !== 'global') { const v = view(s, u, x, r ?? 999); if (!v.ok) return v.why; }
    }
  }
  if (t.near) { const o = chosen[t.near[0]]?.u?.[0]; if (o !== undefined && (o === x.id || dist(s, s.units[o], x) > num(t.near[1], lookCtx(s, c)) * 2)) return o === x.id ? 'Already chosen.' : 'Too far from the first choice.'; }
  if (t.if && !compile(t.if)(lookCtx(s, c1))) return 'It does not qualify.';
  return null;
}
export const unitChoices = (s: State, u: Unit, t: TargetSpec, c: Ctx, chosen: Sel[] = []): Uid[] => (t.who === 'corpse' ? s.units : s.units.filter((x) => x.at === 'in')).filter((x) => unitNo(s, u, t, c, x, chosen) === null).map((x) => x.id);

/** Squares that a point, a placement, or the origin of an area may use. */
export function squareChoices(s: State, u: Unit, t: TargetSpec, c: Ctx, chosen: Sel[] = []): Sq[] {
  if (!on(u)) return [];
  const g = G2(s), r = rangeOfSpec(s, u, t, c), sh = shapeOf(s, t, c);
  if (t.t === 'area' && sh && selfOrigin(t, sh)) return cells(s, u);
  const max = r === 'melee' ? 3 : r;
  let out = areaOrigins(g, u.sq, u.sz, u.z, max, t.los === false || t.range === 'global').filter((q) => t.los === false || t.range === 'global' || losToSq(s, u, q, max ?? 999));
  if (t.t === 'square') { const o = occ(s), air = !!t.air && human(u.side) && best(s, 'fly', u.id, 'max') !== null; out = out.filter((q) => canPlace(g, o, q, 1, -1, air)); } else out = out.filter((q) => g.type[q] !== T_BLOCKING);
  if (r === 'melee') out = out.filter((q) => inMelee(g, u.sq, u.sz, u.z, q, 1, g.type[q] === T_IMPASSABLE ? u.z : g.elev[q], 1));
  if (t.near) { const k = chosen[t.near[0]], o = k?.sq?.[0] ?? (k?.u ? s.units[k.u[0]].sq : k?.at); if (o !== undefined) { const m = num(t.near[1], lookCtx(s, c)) * 2; out = out.filter((q) => { const dx = Math.abs((q % g.w) - (o % g.w)), dy = Math.abs(((q / g.w) | 0) - ((o / g.w) | 0)); return 2 * Math.max(dx, dy) + Math.min(dx, dy) <= m && q !== o; }); } }
  if (t.if) { const f = compile(t.if), e = lookCtx(s, c); out = out.filter((q) => f({ ...e, names: { ...e.names, sq: q } })); }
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
export const needsDir = (sh: Shape): boolean => 'cone' in sh || 'line' in sh;

/** Squares of a chosen area. */
export function selCells(s: State, u: Unit, t: TargetSpec, sel: Sel, c: Ctx): Sq[] {
  const sh = shapeOf(s, t, c);
  if (!sh || !on(u)) return [];
  const self = { sq: u.sq, sz: u.sz };
  if ('aura' in sh) return area(s, sh, { at: u.sq, self, z: u.z });
  if (sel.at === undefined || sel.at < 0) return [];
  const p: Placement = { at: sel.at, ...(sel.dir !== undefined ? { dir: sel.dir } : {}), ...(sel.rot !== undefined ? { rot: sel.rot } : {}), ...(selfOrigin(t, sh) ? { self, z: u.z } : {}) };
  return area(s, sh, p);
}
/** Everyone that an area affects now. */
export function selHits(s: State, u: Unit, t: TargetSpec, sel: Sel, c: Ctx, cs = selCells(s, u, t, sel, c)): Uid[] {
  const f = t.if ? compile(t.if) : null, e = lookCtx(s, c);
  return unitsAt(s, cs).filter((id) => { const x = s.units[id]; if (!relation(s, u, x, t.hits ?? 'any')) return false; if (x.id === u.id && t.hits === undefined && 'aura' in (t.shape ?? {})) return false; return !f || !!f({ ...e, tgt: id, it: id }); });
}
export const dirChoices = (s: State, at: Sq, sh: Shape): Sq[] => areaDirs(G2(s), at, 'cone' in sh ? Math.max(3, sh.cone) : 'line' in sh ? Math.min(12, Math.max(3, sh.line[0])) : 3);

/** Why a set of choices is not legal, or null. */
export function selNo(s: State, u: Unit, specs: TargetSpec[], sels: Sel[], c: Ctx): string | null {
  for (let i = 0; i < specs.length; i++) {
    const t = specs[i], sel = sels[i] ?? {}, lo = minOf(s, t, c, i), hi = maxOf(s, t, c);
    switch (t.t) {
      case 'self': break;
      case 'unit': {
        const l = sel.u ?? [];
        if (new Set(l).size !== l.length) return 'Choose different targets.';
        if (l.length > hi) return `At most ${hi}.`;
        for (const x of l) { if (!s.units[x]) return 'Nobody there.'; const no = unitNo(s, u, t, c, s.units[x], sels); if (no) return no; }
        if (l.length < lo && l.length < unitChoices(s, u, t, c, sels).length) return lo > 1 ? `Choose ${lo}.` : 'Choose a target.';
        if (!l.length && lo > 0) return 'There is no legal target.';
        break;
      }
      case 'point': case 'square': {
        const l = sel.sq ?? [];
        if (l.length > hi || new Set(l).size !== l.length) return 'Too many squares.';
        if (l.length < lo) return 'Choose a square.';
        const ok = squareChoices(s, u, t, c, sels);
        if (l.some((q) => !ok.includes(q))) return 'That square is not legal.';
        break;
      }
      case 'area': {
        const sh = shapeOf(s, t, c)!;
        if ('aura' in sh) break;
        if (sel.at === undefined) return 'Place the area.';
        if (!squareChoices(s, u, t, c, sels).includes(sel.at)) return 'The area cannot start there.';
        if (needsDir(sh) && (sel.dir === undefined || sel.dir === sel.at || sel.dir < 0 || sel.dir >= s.map.w * s.map.h)) return 'Choose a direction.';
        break;
      }
      case 'object': { const l = sel.o ?? []; if (l.length > hi) return 'Too many objects.'; if (l.length < lo) return 'Choose an object.'; if (l.some((o) => !objectChoices(s, u, t, c).includes(o))) return 'That object is not legal.'; break; }
      case 'item': { const l = sel.o ?? []; if (l.length > hi) return 'Too many items.'; if (l.length < lo) return 'Choose an item.'; if (l.some((o) => !itemChoices(s, u, t, c).includes(o))) return 'That item is not legal.'; break; }
    }
  }
  return null;
}
export function objectChoices(s: State, u: Unit, t: TargetSpec, c: Ctx): number[] {
  const r = rangeOfSpec(s, u, t, c), f = t.if ? compile(t.if) : null, e = lookCtx(s, c);
  return s.objs.filter((o) => {
    if (o.gone || o.sq < 0) return false;
    if (r === 'melee' || r === null ? distTo(s, u, o.sq) > 3 : distTo(s, u, o.sq) > r) return false;
    if (t.los !== false && !losToSq(s, u, o.sq)) return false;
    return !f || !!f({ ...e, names: { ...e.names, obj: o.id, okind: o.kind, okey: o.key } });
  }).map((o) => o.id);
}
export function itemChoices(s: State, u: Unit, t: TargetSpec, c: Ctx): number[] {
  const f = t.if ? compile(t.if) : null, e = lookCtx(s, c);
  return u.items.map((_, i) => i).filter((i) => { const it = u.items[i]; return it.q > 0 && (!f || !!f({ ...e, names: { ...e.names, item: i, ikey: it.e, slot: it.slot ?? '', held: u.weapons.some((w) => w.i === i) ? 1 : 0 } })); });
}
/** Is there any legal way to make every choice? */
export function selAny(s: State, u: Unit, specs: TargetSpec[], c: Ctx, sels: Sel[] = []): boolean {
  const i = sels.length;
  if (i >= specs.length) return true;
  const t = specs[i];
  if (minOf(s, t, c, i) === 0) return true;
  const linked = specs.some((x) => x.near && x.near[0] === i);
  const go = (xs: Sel[]): boolean => (linked ? xs.some((x) => selAny(s, u, specs, c, [...sels, x])) : xs.length > 0 && selAny(s, u, specs, c, [...sels, xs[0]]));
  switch (t.t) {
    case 'unit': return go(unitChoices(s, u, t, c, sels).map((x) => ({ u: [x] })));
    case 'point': case 'square': return go(squareChoices(s, u, t, c, sels).map((q) => ({ sq: [q] })));
    case 'area': return go(squareChoices(s, u, t, c, sels).map((q) => ({ at: q })));
    case 'object': return go(objectChoices(s, u, t, c).map((o) => ({ o: [o] })));
    case 'item': return go(itemChoices(s, u, t, c).map((o) => ({ o: [o] })));
    default: return true;
  }
}
TARGETS.any = (g, u, specs, c) => selAny(g.s, u, specs as TargetSpec[], c);

/* ------------------------------------------------------------------- who */

const QUERY = /^(\w+)\(\s*(\$?\w+)\s*(?:,\s*([^,]+?)\s*)?(?:,\s*(los)\s*)?\)$/;
/** The combatants an op names. */
export function resolveWho(g: G, c: Ctx, who: string): Uid[] {
  const s = g.s;
  const one = (x: Uid | undefined): Uid[] => (x === undefined || x < 0 ? [] : [x]);
  switch (who) {
    case 'self': return one(c.self); case 'tgt': return one(c.tgt); case 'by': return one(c.by); case 'own': return one(c.own); case 'it': return one(c.it);
    case 'area': return ((c.names?.area as Uid[]) ?? []).filter((x) => s.units[x].at === 'in');
    case 't0': case 't1': case 't2': return ((c.sel?.[Number(who[1])] as Sel)?.u ?? []).filter((x) => s.units[x].at !== 'gone');
  }
  if (who.startsWith('$')) { const v = c.names?.[who.slice(1)]; return Array.isArray(v) ? (v as Uid[]).filter((x) => typeof x === 'number' && x >= 0) : typeof v === 'number' ? one(v) : []; }
  const m = QUERY.exec(who);
  if (!m) throw new Error(`Unknown combatants "${who}" in ${c.ent}`);
  const of = resolveWho(g, c, m[2])[0];
  if (of === undefined) return [];
  const r = m[3] === undefined ? undefined : num(m[3], lookCtx(s, c));
  let l = count(s, m[1], of, r);
  if (m[4]) l = l.filter((x) => x === of || view(s, s.units[of], s.units[x]).ok);
  return l;
}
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
      else if (sh && needsDir(sh)) { const d = dirChoices(g.s, q, sh); out.push({ at: q, dir: AUTO.square(g, u, d, why) }); } else out.push({ at: q });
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
    if (!human(u.side)) return g.pop(AUTO.sel(g, u, specs, c, f.v.title ?? 'choice'));
    f.step = 1;
    g.ask(u.side, 'pick', u.id, f.v.title ?? 'Choose', f.v.may ? [{ id: 'no', label: 'Do not' }] : [], { domain: 'sel', ent: f.v.ent, min: 0, ctx: { specs, c, sid: c.src } });
  },
});
export const needsChoice = (s: State, t: TargetSpec, c: Ctx): boolean => !(t.t === 'self' || (t.t === 'area' && !!t.shape && 'aura' in shapeOf(s, t, c)!));
export { cellsOf, hasCond, C };
