// What a Monster would do now, worked out without a single roll: the standard script (9.5, steps 2 to 5), and whether an AI Step or another ability
// of theirs is valid. The activation in script.ts and the threat view both ask here, so that they cannot disagree.
import { actCtx, actNo, reached } from '../engine/cast.ts';
import { C, type CAct } from '../engine/content.ts';
import { G } from '../engine/core.ts';
import { D } from '../engine/data.ts';
import { num, test as holds } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import type { Mode } from '../engine/move.ts';
import { harms, setName } from '../engine/ops.ts';
import { asks, entries, flag, named as says } from '../engine/query.ts';
import { distTo } from '../engine/space.ts';
import { itemChoices, lookCtx, maxOf, minOf, needsChoice, objectChoices, rangeOfSpec, resolveSpot, resolveWho, squareChoices, unitChoices } from '../engine/target.ts';
import { bodyOf, sqOf } from '../engine/place.ts';
import { parsePlace } from '../engine/who.ts';
import { bandsFlat } from '../engine/geom.ts';
import { isEnemy, speed, steered } from '../engine/unit.ts';
import type { Op, Sel, Sq, State, TargetSpec, Uid, Unit } from '../engine/types.ts';
import { placements } from './area.ts';
import { closeIn, crowd, home, meleeBands, nav, nearTo, places, shotAt, shotRange, stay, straight, toNearest, toReach, toward, untilMet, within, type Go, type Nav } from './route.ts';
import { from, lurkers, sees, visible } from './sight.ts';
import { canStrike, forms, can, type StrikeArgs } from './strike.ts';
import { choose, foes, primaryOf, valid } from './target.ts';

/** A G that only looks. */
const eyes = (s: State): G => { const g = new G(s); g.listens = () => false; return g; };

/* ---------------------------------------------------------- moving to attack */

export interface Plan {
  /** The enemy it concerns, or -1 for a place. */
  t: Uid;
  /** Tied ways to go. An empty path stays put. */
  goes: Go[];
  /** The Monster can attack from there in this activation. */
  hit: boolean;
  /** With a ranged attack, without becoming Engaged. */
  fire: boolean;
}
/** The way to a position from which the Monster can attack `x` in this activation (7673, 7705), or null. */
export function strikePlan(n: Nav, x: Unit): Plan | null {
  const { s, u } = n, far = shotRange(s, u), near = meleeBands(s, u);
  if (far > 0) {
    const l = toReach(n, shotAt(n, x, far), true);
    // Those whom the Monster does not see are not avoided on the way: whoever they bump into Engages them (7673).
    if (l.length) return { t: x.id, goes: meet(n, l), hit: true, fire: true };
  }
  let l: Go[] = [];
  // The nearest position from which all of their melee attacks reach the target, or as many as possible (RC532 7789).
  if (near > 0) { for (const r of closeIn(s, u)) if ((l = toReach(n, nearTo(n, x, r))).length) break; } else if (far > 0) l = toReach(n, shotAt(n, x, far));
  return l.length ? { t: x.id, goes: meet(n, l), hit: true, fire: near <= 0 } : null;
}
const meet = (n: Nav, l: Go[]): Go[] => { const seen = new Set<Sq>(); return l.map((g) => untilMet(n, g)).filter((g) => !seen.has(g.end) && seen.add(g.end)); };
/** As far as Speed allows toward a position from which the Monster could attack `x` (7707), or null when no legal route exists. */
export function advancePlan(n: Nav, x: Unit): Plan | null {
  const { s, u } = n, far = shotRange(s, u), bands = closeIn(s, u);
  // The target's own space is no position to attack from, even for the question where everyone else is left out.
  const near = (bands.length ? bands : [1]).map((r) => { const f = nearTo(n, x, r); return (sq: Sq, z: number): boolean => bandsFlat(n.g.w, sq, u.sz, x.sq, x.sz) > 0 && f(sq, z); });
  let l = far > 0 ? toward(n, shotAt(n, x, far), true) : null;
  for (const f of near) l ??= toward(n, f);
  l ??= crowd(n, near[near.length - 1]);
  return l ? { t: x.id, goes: meet(n, l), hit: false, fire: false } : null;
}

/**
 * The attack that follows a plan, judged from where its movement ends: whoever is Engaged by then is attacked as in step 2 of the script, whomever
 * the Monster set out for (7673). Null: no attack.
 */
export const swing = (s: State, u: Unit, p: Pick<Plan, 't' | 'hit' | 'fire'> | null, go: Go | null): StrikeArgs | null =>
  from(u, go?.end ?? u.sq, go?.z ?? u.z, () => (foes(s, u).length ? { u: u.id } : p && p.t >= 0 && p.hit ? { u: u.id, at: [p.t], ...(p.fire ? { fire: 1 } : {}) } : null));

export interface Decision {
  /** Which instruction of the script it is (7671 to 7675). */
  by: 'engaged' | 'visible' | 'search' | 'guard' | 'idle';
  /** One plan for each enemy that a tie allows. */
  plans: Plan[];
  /** The Primary Target changed because of the Blocked Route rule (7705). */
  blocked?: boolean;
  /** Hidden enemies who are looked for: more than one when they are tied. */
  seek?: Uid[];
}
/** Steps 2 to 5 of the Standard Monster AI Script for this Primary Target (-1: no enemy is visible). `brief` leaves out the way back to the Guard Point. */
export function decide(n: Nav, prim: Uid, brief = false): Decision {
  const { s, u } = n;
  const e = foes(s, u);
  if (e.length) return { by: 'engaged', plans: choose(s, u, e, { rank: 'low' }).tied.map((t) => ({ t, goes: [], hit: true, fire: false })) };
  const p = prim >= 0 ? s.units[prim] : null;
  if (p) {
    const a = strikePlan(n, p);
    if (a) return { by: 'visible', plans: [a] };
    // Blocked Route: the nearest other visible enemy whom the Monster can attack now.
    let rest = valid(s, u, visible(s, u)).filter((x) => x.id !== p.id);
    const order: Uid[][] = [];
    while (rest.length) {
      const k = choose(s, u, rest), l = k.tied.map((t) => strikePlan(n, s.units[t])).filter((x): x is Plan => !!x);
      if (l.length) return { by: 'visible', plans: l, blocked: true };
      order.push(k.tied);
      rest = rest.filter((x) => !k.tied.includes(x.id));
    }
    if (n.modes.length) for (const x of [[p.id], ...order]) { const l = x.map((t) => advancePlan(n, s.units[t])).filter((y): y is Plan => !!y); if (l.length) return { by: 'visible', plans: l, ...(x[0] === p.id ? {} : { blocked: true }) }; }
    else return { by: 'visible', plans: [{ t: p.id, goes: [], hit: false, fire: false }] };
  } else {
    const h = lurkers(s, u);
    if (h.length) return { by: 'search', plans: [], seek: choose(s, u, h).tied };
  }
  if (brief) return { by: 'guard', plans: [] };
  const q = goalOf(s, u), l = q >= 0 ? home(n, [q]) : null;
  return l ? { by: 'guard', plans: [{ t: -1, goes: l, hit: false, fire: false }] } : { by: 'idle', plans: [] };
}
/** Where a Monster goes that sees nobody (7675): the destination that the scenario directs, else the Guard Point of their Group. */
export function goalOf(s: State, u: Unit): Sq { const g = s.groups[u.group - 1], q = u.x?.goal ?? g?.x?.goal ?? g?.guard; return typeof q === 'number' ? q : -1; }
/** The Monster's movement for this activation. Movement that their own rule directed has replaced it (7790), unless it was additional. */
export const legs = (s: State, u: Unit): Nav => nav(s, u, { still: !!u.used['act:ownMove'] || (Number(u.x?.moved ?? 0) > 0 && !u.used['act:extraMove']), of: { act: 1 } });

/* --------------------------------------------------------------- op approach */

type Approach = Extract<Op, { op: 'approach' }>;
/** Movement that their own AI Step or Special Ability directs: in place of the normal movement, or "additional" (7790). */
export const directed = (u: Unit, o: Approach): { ability: 1; act?: 1; granted?: 1; by?: Uid } => ({ ability: 1, ...(o.extra ? { granted: 1, by: u.id } : { act: 1 }) });
/** Where an `approach` leads: tied ways, or null when there is no legal route. */
export function approachGoes(s: State, u: Unit, c: Ctx, o: Approach): Go[] | null {
  const e = lookCtx(s, c), v = (x: string | number | undefined, d: number): number => (x === undefined ? d : num(x, e));
  const n = nav(s, u, { of: directed(u, o), ...(o.mode ? { modes: [o.mode as Mode] } : {}), ...(o.d === undefined ? {} : { max: v(o.d, 0) * 2, ...(o.far ? { far: true } : {}) }), ...(o.to === 'cover' ? { careful: true } : {}) });
  const spots = squaresOf(n, c, o.to);
  if (spots) {
    if (!spots.length) return null;
    if (o.to === 'cover') { const m = toNearest(n, u.sq, spots); return home(n, spots.filter((q) => toNearest(n, u.sq, [q]) === m), v(o.within, 0) * 2); }
    return home(n, spots, v(o.within, 0) * 2);
  }
  const l = resolveWho(eyes(s), c, o.to).map((x) => s.units[x]).filter((x) => x.at === 'in' && x.id !== u.id);
  if (!l.length) return null;
  if (o.within !== undefined) {
    const r = v(o.within, 0) * 2;
    if (!o.most) return each(first(s, u, l), (t) => { const f = within(n, t.sq, t.sz, r), a = toReach(n, f); return a.length ? a : toward(n, f); });
    // Within `r` of as many of them as possible, as near as possible.
    for (let k = l.length; k > 0; k--) { const f = l.map((x) => within(n, x.sq, x.sz, r)), a = toReach(n, (q, z) => { let m = 0; for (const y of f) if (y(q, z)) m++; return m >= k; }); if (a.length) return a; }
    return null;
  }
  const bands = o.beside ? [1] : closeIn(s, u, o.nat), far = bands.length || o.nat || u.kind === 'hero' ? 0 : shotRange(s, u);
  if (!bands.length) bands.push(1);
  return each(first(s, u, l), (t) => {
    const tests = far > 0 ? [shotAt(n, t, far)] : bands.map((r) => nearTo(n, t, r));
    // A charge that covers no ground is no charge, so the step is not valid when the line is blocked at once (7681, D-665).
    if (o.line) { const l2 = straight(n, t, tests[tests.length - 1], o.full); return l2?.some((x) => x.path.length) ? l2 : null; }
    for (const f of tests) { const a = toReach(n, f); if (a.length) return a; }
    for (const f of tests) { const a = toward(n, f); if (a) return a; }
    return null;
  });
}
/** Whom a movement toward several combatants is for: the first by the normal priorities. Of those who are tied, the Primary Target, whom a die may have named already (7689). */
function first(s: State, u: Unit, l: Unit[]): Unit[] { if (l.length < 2) return l; return choose(s, u, l).tied.map((x) => s.units[x]); }
/** The ways to each of several who are tied, marked with whom they lead to. */
function each(l: Unit[], f: (x: Unit) => Go[] | null): Go[] | null {
  if (l.length === 1) return f(l[0]);
  const out = l.flatMap((x) => (f(x) ?? []).map((g): Go => ({ ...g, to: x.id })));
  return out.length ? out : null;
}
/** The squares that `to` names, or null when it names combatants. */
function squaresOf(n: Nav, c: Ctx, to: string): Sq[] | null {
  const { s, u } = n;
  if (to === 'guard') { const q = goalOf(s, u); return q >= 0 ? [q] : []; }
  if (to === 'edge' || to === 'cover') return places(n, to);
  if (to === 'point') return typeof c.names?.point === 'number' ? [sqOf(c.names.point)] : [];
  if (/^t\d$/.test(to)) { const x = c.sel?.[Number(to[1])] as Sel | undefined; if (x?.sq?.length) return x.sq; if (x?.o?.length) { const o = s.objs.find((y) => y.id === x.o![0]); return o ? o.cells ?? [o.sq] : []; } if (x?.at !== undefined) return [x.at]; return null; }
  if (to.startsWith('$')) { const x = c.names?.[to.slice(1)]; if (typeof x === 'number') return x >= 0 ? [sqOf(x)] : []; }
  if (parsePlace(to).k === 'who') return null;
  const x = resolveSpot(eyes(s), c, to, u.id);
  return x < 0 ? [] : [bodyOf(s, x).sq];
}

/* ------------------------------------------------------------------ choices */

const CAP = 400;
/** Every equally good way to make the choices of a list of TargetSpecs, by the printed priorities. Empty when a required choice cannot be made. */
export function selections(s: State, u: Unit, specs: TargetSpec[], c: Ctx, cellsMatter = false): Sel[][] {
  let alts: Sel[][] = [[]];
  specs.forEach((t, i) => {
    const next: Sel[][] = [];
    for (const a of alts) for (const x of options(s, u, t, c, a, i, cellsMatter)) if (next.length < CAP) next.push([...a, x]);
    alts = next;
  });
  return alts;
}
function options(s: State, u: Unit, t: TargetSpec, c: Ctx, chosen: Sel[], i: number, cellsMatter: boolean): Sel[] {
  if (t.t === 'self') return [{}];
  const need = minOf(s, t, c, i) > 0, most = maxOf(s, t, c), free = !!steered(s, u, 'targets');
  if (t.t === 'unit') {
    const fit = (own: Uid[]): Unit[] => {
      let l = unitChoices(s, u, t, c, chosen, own).filter((x) => !own.includes(x)).map((x) => s.units[x]);
      if (!t.unseen) { const r = rangeOfSpec(s, u, t, c), range = typeof r === 'number' ? r : undefined; if (r !== 'melee' && t.range !== 'global' && t.los !== false) l = l.filter((x) => !isEnemy(s, u, x) || sees(s, u, x, range)); }
      l = l.filter((x) => !(x.hp <= 0 && s.rules.koIsOut));
      // The script speaks of enemies and combatants: a scenario object or an inert Monster is neither, and who is at peace with them is no enemy (7612, 15883, R-341). Only a player who steers them may choose more.
      if (!free) l = l.filter((x) => !x.still && (t.who !== 'enemy' || isEnemy(s, u, x)));
      return [...valid(s, u, l.filter((x) => isEnemy(s, u, x))), ...l.filter((x) => !isEnemy(s, u, x))];
    };
    const l = fit([]);
    if (!l.length) return need ? [] : [{}];
    if (most > 1 && (t.chain ?? t.together) !== undefined) {
      // One after the other, because each one bounds the next.
      const grow = (own: Uid[], from: Unit[]): Uid[][] => (own.length >= most || !from.length ? [own] : (free ? { tied: from.map((x) => x.id) } : choose(s, u, from, { ...(t.rank ? { rank: t.rank } : {}), ...(t.prefer ? { prefer: t.prefer } : {}) })).tied.flatMap((x) => grow([...own, x], fit([...own, x]))));
      return grow([], l).slice(0, CAP).map((x) => ({ u: x }));
    }
    // Whoever steers them is not bound by the priorities (7443).
    return (free ? subsets(l.map((x) => x.id), Math.min(most, l.length)) : groups(s, u, l, Math.min(most, l.length), t)).map((x) => ({ u: x }));
  }
  if (t.t === 'area') {
    if (!needsChoice(s, t, c)) { const harm = t.hits === undefined || t.hits === 'enemy' || t.hits === 'any' || t.hits === 'other'; return !harm || !need || placements(s, u, t, c).length ? [{}] : []; }
    return placements(s, u, t, c, chosen, cellsMatter).map((x) => x.sel);
  }
  if (t.t === 'object') { const l = objectChoices(s, u, t, c), d = (x: number): number => distTo(s, u, s.objs.find((o) => o.id === x)!.sq), m = Math.min(...l.map(d)); return l.length ? l.filter((x) => free || d(x) === m).map((x) => ({ o: [x] })) : need ? [] : [{}]; }
  if (t.t === 'item') { const l = itemChoices(s, u, t, c); return l.length ? l.map((x) => ({ o: [x] })) : need ? [] : [{}]; }
  const l = squareChoices(s, u, t, c, chosen);
  return l.length ? l.map((q) => ({ sq: [q] })) : need ? [] : [{}];
}
/** The best `k` of a list, in order of priority. Only the last places can be tied. */
function groups(s: State, u: Unit, l: Unit[], k: number, t: { rank?: string; prefer?: string }): Uid[][] {
  const out: Uid[] = [];
  let rest = l;
  while (out.length < k) {
    const p = choose(s, u, rest, { ...(t.rank ? { rank: t.rank } : {}), ...(t.prefer ? { prefer: t.prefer } : {}) }), room = k - out.length;
    if (p.tied.length > room) return subsets(p.tied, room).map((x) => [...out, ...x]);
    out.push(...p.tied); rest = rest.filter((x) => !p.tied.includes(x.id));
  }
  return [out];
}
const subsets = (l: Uid[], k: number): Uid[][] => (k === 0 ? [[]] : l.length < k ? [] : [...subsets(l.slice(1), k - 1).map((x) => [l[0], ...x]), ...subsets(l.slice(1), k)]);

/* ------------------------------------------------------------- is it valid? */

export interface Look { ok: boolean; why: string; /** Tied choices, each of them valid. */ sels: Sel[][]; /** Where each would lead, and whom it names. */ via: { t: Uid; go?: Go }[]; act?: CAct }
const no = (why: string): Look => ({ ok: false, why, sels: [], via: [] });
/** Recharge abilities that are spent, or were used this round (7644). */
export const charged = (u: Unit, id: string): boolean => !u.mon?.spent[id] && !u.used[`round:recharge:${id}`];
/** The recharge entry behind an act or an AI Step, if its ability has one. */
export const rechargeOf = (u: Unit, id: string): [number, number] | undefined => { const p = u.mon ? D.profile(u.mon.m) : null; return p?.recharge?.[id] ?? p?.ai?.find((a) => a.id === id)?.recharge; };

/** Does a rule close this ability to the Monster (key noUse)? It hears whether the ability harms. */
const shut = (s: State, u: Unit, path: string): boolean => asks(s, 'noUse') && says(s, 'noUse', u.id, 'ability', { e: { harmful: harms(C.acts.get(path)) } });
/** Whether an ability is valid now (7681): its trigger is met, and every required target, route, attack, and placement is legal. */
export function lookAt(s: State, u: Unit, path: string): Look {
  const act = C.acts.get(path);
  if (!act) return no('nobody has written it yet');
  if (shut(s, u, path)) return no('a rule prevents it');
  if (rechargeOf(u, act.ent) && !charged(u, act.ent)) return no('it is spent');
  const c = actCtx(s, u, act), specs = act.spec.target ?? [];
  if (act.if && !act.if(lookCtx(s, c))) return no('its condition is not met');
  const n = actNo(eyes(s), u, act);
  if (n) return no(n.replace(/\.$/, '').replace(/^./, (x) => x.toLowerCase()));
  const all = selections(s, u, specs, c, zoned(act.prog));
  if (!all.length) return no('it has no legal target');
  const out: Look = { ok: true, why: '', sels: [], via: [], act };
  let why = '';
  for (const sel of all) {
    const c1 = named(s, u, specs, sel, actCtx(s, u, act)), r = foresee(s, u, act.prog, c1);
    if (typeof r === 'string') { why = r; continue; }
    out.sels.push(sel); out.via.push({ t: sel[0]?.u?.[0] ?? (c1.names?.area as Uid[] | undefined)?.[0] ?? -1, ...(r ? { go: r } : {}) });
  }
  return out.sels.length ? out : no(why);
}
/** Does the program leave something on the squares themselves? Then two placements with the same victims still differ. */
const zoned = (path: string): boolean => (C.progs.get(path) ?? []).some((o, i) => o.op === 'zone' || (['then', 'do', 'pass', 'fail'] as const).some((k) => (o as any)[k] && zoned(`${path}.${i}.${k}`)));
/** The names that frame `ability` gives a program before it runs. */
export function named(s: State, u: Unit, specs: TargetSpec[], sel: Sel[], c: Ctx): Ctx {
  const r = reached(s, u, specs, sel, c);
  c.sel = sel; setName(c, 'area', r.area); if (r.cells) setName(c, 'cells', r.cells); if (r.point >= 0) setName(c, 'point', r.point);
  c.tgt = r.tg[0] ?? r.area[0] ?? c.self;
  return c;
}
/** What an op `strike` asks for, as arguments of the frame. */
export function strikeArgs(s: State, c: Ctx, o: Extract<Op, { op: 'strike' }>, why: string): StrikeArgs {
  const e = lookCtx(s, c);
  return {
    u: c.self, ...(o.at ? { at: resolveWho(eyes(s), c, o.at) } : {}), ...(o.nat ? { nat: o.nat } : {}), ...(o.n === undefined ? {} : { n: num(o.n, e) }), ...(o.pick ? { pick: o.pick } : {}), ...(o.prefer ? { prefer: o.prefer } : {}),
    ...(o.spread ? { spread: o.spread } : {}), ...(o.how ? { how: o.how } : {}), ...(o.adv && holds(o.adv, e) ? { adv: [why] } : {}), ...(o.dis && holds(o.dis, e) ? { dis: [why] } : {}), ...(o.free ? { free: 1 as const } : {}), ...(o.range === undefined ? {} : { range: num(o.range, e) }),
  };
}
/** Follows the top level of a program: null when all that it requires is legal, the way it leads if it moves, or the reason against it. */
function foresee(s: State, u: Unit, path: string, c: Ctx): Go | null | string {
  let go: Go | null = null;
  for (const o of C.progs.get(path) ?? []) {
    const x = o as { if?: string; able?: boolean };
    // Whatever comes after the movement is judged from where it ends.
    if (x.able || (x.if && !from(u, go?.end ?? u.sq, go?.z ?? u.z, () => holds(x.if!, lookCtx(s, c))))) continue;
    if (o.op === 'approach') {
      const l = approachGoes(s, u, c, o);
      if (!l) return 'no legal route';
      go = l[0];
    } else if (o.op === 'strike') {
      const a = strikeArgs(s, c, o, '');
      if (!canStrike(s, u, a, go?.end ?? u.sq, go?.z ?? u.z)) return 'no legal attack';
    } else if (o.op === 'attack' && o.who === 'self' && o.nat) {
      const at = o.at === 'choose' ? s.units.filter((y) => isEnemy(s, u, y)) : resolveWho(eyes(s), c, o.at).map((y) => s.units[y]), l = forms(s, u, o.nat, o.how === 'melee' || o.how === 'ranged' ? o.how : undefined), r = o.range === undefined ? undefined : num(o.range, lookCtx(s, c));
      if (!at.some((y) => from(u, go?.end ?? u.sq, go?.z ?? u.z, () => l.some((f) => can(s, u, f, y, r))))) return 'no legal attack';
    } else if (o.op === 'ability') { const k = lookAt(s, u, o.id); if (!k.ok) return k.why; }
  }
  return go;
}

/* -------------------------------------------------------------- the choices */

/** The AI Steps that a Monster evaluates, or why it evaluates none. */
export function stepsOf(s: State, u: Unit, later: boolean): { list: NonNullable<ReturnType<typeof D.profile>['ai']>; none: string } {
  const list = u.mon ? D.profile(u.mon.m).ai ?? [] : [];
  if (!list.length) return { list: [], none: 'none' };
  if (later) return { list: [], none: 'later' };
  if (u.mon!.shakenNow) return { list: [], none: 'shaken' };
  if (flag(s, 'noAiSteps', u.id) || list.every((a) => shut(s, u, `${a.id}#act.step`))) return { list: [], none: 'rule' };
  return { list, none: '' };
}
/** Abilities without a trigger that replace the normal attack (7787): acts called `use` in the Monster's rules. */
export function uses(s: State, u: Unit): { path: string; look: Look }[] {
  const out: { path: string; look: Look }[] = [];
  for (const en of entries(s, u.id)) for (const a of en.r.acts) if (a.spec.id === 'use' && !out.some((x) => x.path === a.path)) { const look = lookAt(s, u, a.path); if (look.ok) out.push({ path: a.path, look }); }
  return out;
}
/** The Primary Target now: the one of this activation while it is legal (7669), else a new one. */
export const primaryNow = (s: State, u: Unit): ReturnType<typeof primaryOf> => { const l = visible(s, u), p = u.mon?.primary ?? -1; return p >= 0 && valid(s, u, l).some((x) => x.id === p) ? { tied: [p], why: 'fixed' } : primaryOf(s, u, l); };
export const speedBy = (s: State, u: Unit, mode: string): number => speed(s, u, mode as 'fly') / 2;
