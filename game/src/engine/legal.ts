// What is legal now: every button, every target, every path, and the check that `step` makes before it accepts an answer.
// The interface, the bots, the rival, and the engine all come here, and get the reason when something is not possible.
import type { ActionButton, MoveMap, Need, PathInfo, Targets } from './api.ts';
import { bothHands, handsMax, heldItems, holdNo, type Hands } from './actors.ts';
import { aimView, atkOpts, attackNo, pairsOf, sweepAll, targetNo, weaponNo, type AtkDecl, type AtkOpt } from './attack.ts';
import { apFor, freeOnce, MENU, near, SHOVE } from './battle.ts';
import { actCastNo, actCost, actCtx, actNo, actPath, actPowers, castCost, castCtx, castDeclNo, castNo, empNo, holderOf, info, isScroll, kindOfAct, probe, specsOf } from './cast.ts';
import { capNo, isGoal, mayCarry, mayContest, takes, usesNo } from './object.ts';
import { bodyOf, placeAt } from './place.ts';
import { C, type CAct } from './content.ts';
import { G } from './core.ts';
import { D } from './data.ts';
import { compile, num, test } from './expr.ts';
import { affords, checkOdds, costOf, ctx, SCAN, type Ctx } from './flow.ts';
import { inMelee } from './geom.ts';
import { hideBlocked, revealed, G2, besideObj, besideZone, dist, distTo, objCells, engaged, known, losToSq, occFor, on, reaches, unseen, view } from './space.ts';
import { goalNo, leavers, moveNo, moverOf, pathNo, speedOf, wakesBy, type Mode, type MoveOpts, type PathArgs, EXITS, atExit, exitCost, exitNo } from './move.ts';
import { pathTo, reach, verifyPath, type Reach } from './path.ts';
import { harms, HIDE } from './ops.ts';
import { shareIx, SPOTS, asks, best, entries, flag, globals, hasCond, memo, mods, ofPower, quelled, relates, sum, zoneEntries } from './query.ts';
import { dirChoices, itemChoices, lookCtx, maxOf, minOf, needsDir, objectChoices, selAny, selCells, selfOrigin, selHits, selNo, shapeOf, squareChoices, tied, unitChoices, unitNo, relation } from './target.ts';
import { abilityMod, attacksOf, firedNat, freeAp, freeNrg, gear, hasTrait, helpless, hideDistance, isAlly, isEnemy, isFoe, profile, reachOf, ready, UNARMED, type Prof, coatOpts, condBlocked } from './unit.ts';
import { rangeOf } from './attack.ts';
import type { ActionDecl, Ask, Choice, Decision, Half, Obj, PathStep, Sel, Sq, State, TargetSpec, Uid, Unit } from './types.ts';

/** The engine as a reader: nothing it is asked changes the state. */
export { probe };
type No = string | null;
/** The kind of action that a button spends its AP on (spendAp). */
const spentAs = (k: string): string => { const [a, b] = k.split(':'); return a === 'wake' || a === 'bandage' || a === 'gear' ? 'interact' : a === 'leave' ? (b === 'shift' ? 'shift' : 'move') : a === 'cling' ? 'move' : a; };
const lack = (u: Unit, kind: string, ap: number, nrg = 0): No => (freeAp(u, kind) < ap ? `Needs ${ap} AP.` : freeNrg(u) < nrg ? `Needs ${nrg} NRG.` : null);

/* --------------------------------------------------------- who may do what */

/** 2.5.1: a Summon cannot Interact, Spot, or Hide unless a rule says so. */
const barred = (s: State, u: Unit, what: string): No => (u.kind === 'summon' && !flag(s, 'custom', u.id, { e: { k: `may:${what}` } }) ? 'A Summon cannot do that.' : null);
const base = (s: State, u: Unit): No => (!on(u) ? 'Not on the board.' : helpless(s, u) ? 'Cannot act.' : null);

/** 1199: without ability scores, no action that needs a Check, unless a rule allows it. The +0 of 506 is for a Check that has to be made. */
const scoreless = (s: State, u: Unit, what: string): No => (!u.ab && !flag(s, 'custom', u.id, { e: { k: `may:${what}` } }) ? 'It has no ability scores for the Check.' : null);
const pushNo = (s: State, u: Unit, t: Unit): No => scoreless(s, u, 'push') ?? (!on(t) || t.still || t.id === u.id ? 'Not a legal target.' : !reaches(s, u, t, 1) ? 'It must be adjacent.' : unseen(s, u, t));
/** What it would Trip with: a weapon, or its bare hands at -1 (3638). */
const tripWith = (s: State, u: Unit, w: number): Pick<Prof, 'name' | 'traits'> | undefined => (w === -1 ? attacksOf(s, u).find((a) => a.nat === UNARMED)?.p : u.weapons[w] && !gear(s, u).off.has('weapons') && !gear(s, u).off.has('hands') ? gear(s, u).weapons[w] : undefined);
export const tripWeapons = (s: State, u: Unit): number[] => [...u.weapons.map((_, i) => i), -1].filter((i) => { const p = tripWith(s, u, i); return !!p && hasTrait(p, 'trip'); });
/** A weapon that has been thrown is not used again before its wielder's next activation, not even to Trip (3607). */
const flown = (u: Unit, w: number): No => (w >= 0 ? ready(u, w) : null);
function tripNo(s: State, u: Unit, w: number, t: Unit): No {
  const no = scoreless(s, u, 'trip');
  if (no) return no;
  if (!tripWeapons(s, u).includes(w)) return 'That weapon has no Trip.';
  const out = flown(u, w);
  if (out) return out;
  if (!on(t) || t.still || t.id === u.id) return 'Not a legal target.';
  if (t.sz > u.sz + sum(s, 'tripSize', u.id, { by: t.id, tgt: t.id })) return 'It is larger than you.';
  const m = profile(s, u, w, w < 0 ? UNARMED : undefined, 'melee'), th = hasTrait(m, 'thrown') || hasTrait(m, 'ranged');
  if (!(m.melee && reaches(s, u, t, reachOf(s, u, m, 'rule')))) {
    if (!th) return 'Out of reach.';
    const p = profile(s, u, w, undefined, hasTrait(m, 'ranged') ? 'ranged' : 'thrown'), v = view(s, u, t, rangeOf(s, u, p));
    if (!v.ok) return v.why;
  }
  // Whoever is Prone already, or cannot be made Prone, may be tripped to no effect (1743).
  return unseen(s, u, t);
}
SHOVE.no = (s, u, a, t) => (a.k === 'push' ? pushNo(s, u, t) : tripNo(s, u, a.w, t));
const spotNo = (s: State, u: Unit, t: Unit): No => {
  if (!isEnemy(s, u, t) || !hasCond(t, 'hidden')) return !isEnemy(s, u, t) ? 'Not an enemy.' : 'It is not Hidden.';
  const far = spotRange(s, u);
  return !view(s, u, t, far * 2).ok ? `It must be in LOS within ${far}".` : flag(s, 'noSpot', t.id, { by: u.id, tgt: u.id }) ? 'Spot does not find it from here.' : null;
};
/** How far Spot reaches in inches (1251, 4663). */
const spotRange = (s: State, u: Unit): number => Math.max(12, best(s, 'spotRange', u.id, 'max') ?? 0);
const wakeNo = (s: State, u: Unit, t: Unit): No => (!isAlly(s, u, t) ? 'Not an ally.' : !hasCond(t, 'sleeping') ? 'Not Sleeping.' : near(s, u, t) ? null : 'It must be adjacent.');
/** Bandages, or the kit that counts as them (4647). */
const bandages = (u: Unit): number => { const f = (e: string): number => u.items.findIndex((x) => x.e === e && x.q > 0); const kit = f('gear.healers-kit'); return kit >= 0 ? kit : f('gear.bandages'); };
/** What `bandage` treats: a Severed Artery (1826), and Bleeding (1862) with the kit, which is only then used as Bandages. Bandages have their own button for that. */
const bandaging = (u: Unit, t: Unit, i: number): boolean => !!t.x?.artery || (hasCond(t, 'bleeding') && u.items[i]?.e === 'gear.healers-kit');
const bandageNo = (s: State, u: Unit, t: Unit, i: number): No => (!bandaging(u, t, i) ? 'Nothing to bandage.' : t.id !== u.id && !(isAlly(s, u, t) && near(s, u, t)) ? 'It must be you or an adjacent ally.' : !u.items[i] || u.items[i].q <= 0 || (u.items[i].e !== 'gear.bandages' && u.items[i].e !== 'gear.healers-kit') ? 'No Bandages.' : null);
export function hideNo(s: State, u: Unit): No { return barred(s, u, 'hide') ?? (hasCond(u, 'hidden') ? 'Already Hidden.' : hideBlocked(s, u)); }
HIDE.no = hideNo;

/** Is there something to do here that an adjacent enemy prevents (16245, 16247)? */
export const engaging = (o: Obj): boolean => (o.acts ?? []).some((h) => /!self\.engaged/.test(C.acts.get(h)?.spec.if ?? ''));
/** `far`: a rule uses it for them from where they are, at no cost (4489, 5477). */
export function interactNo(g: G, u: Unit, o: Obj | undefined, how: string, far = false): No {
  const s = g.s, act = C.acts.get(how);
  if (!o || o.gone || o.held >= 0 || o.sq < 0) return 'It is not there.';
  if (!act || !o.acts?.includes(how)) return 'It cannot be used that way.';
  const no = far ? null : barred(s, u, 'interact') ?? base(s, u);
  if (no) return no;
  if (isGoal(o) && !act.spec.open && !(takes(act) ? mayCarry : mayContest)(s, u)) return 'Not allowed to use objectives.';
  const c = objCtx(s, u, o, act);
  if (!far && !inHand(s, u, o, act, c)) return act.spec.reach === undefined ? 'It must be adjacent.' : 'Out of range.';
  if (!far && !objCells(o).some((q) => q === u.sq || losToSq(s, u, q))) return 'It must be visible.';
  const led = act.spec.limit ? usesNo(s, u, act, lookCtx(s, c)) : null;
  if (led) return led;
  if (act.spec.cost.ap === 0 && !act.spec.limit && u.used[`act:free:${act.path}@o${o.id}`]) return 'Once each activation.';
  if (act.spec.caps) { const y = capNo(act.spec.caps, act.path, lookCtx(s, c)); if (y) return y; }
  if (act.if && !act.if(lookCtx(s, c))) {
    // Many objects are out of the question only while an enemy is adjacent (16245, 16247): then the reason has a name.
    const why = act.spec.if ?? '', foes = why.includes('self.engaged') && engaged(s, u) && test(why.replaceAll('self.engaged', 'false'), lookCtx(s, c)) ? s.units.filter((x) => x.at === 'in' && x.hp > 0 && isEnemy(s, u, x) && near(s, u, x)).map((x) => x.name) : [];
    return foes.length ? `Not while you are Engaged with ${foes.length < 3 ? foes.join(' and ') : `${foes.slice(0, -1).join(', ')}, and ${foes[foes.length - 1]}`}.` : act.spec.needs?.find(([is, words]) => words && !test(is, lookCtx(s, c)))?.[1] ?? 'Not possible now.';
  }
  if (far) return null;
  const k = costOf(g, u, { ap: 1, ...act.spec.cost }, c, 'interact', undefined, act.prog);
  return lack(u, 'interact', k.ap, k.nrg) ?? (k.hp && u.hp < k.hp ? 'Not enough HP.' : affords(u, k, 'interact') ? null : 'Something is missing for it.');
}
/** Is the object near enough for this act: adjacent, or within the reach of the act, and of rules that let the user Interact from farther away (2181)? */
function inHand(s: State, u: Unit, o: Obj, act: CAct, c: Ctx): boolean {
  const far = act.spec.reach !== undefined;
  if (far ? objCells(o).some((q) => distTo(s, u, q) <= num(act.spec.reach!, lookCtx(s, c)) * 2) : besideObj(s, u, o)) return true;
  // No rule adds more than a few inches, so that nothing is asked about what is out of the question.
  if (dist(s, u, bodyOf(s, placeAt(o.sq))) > 24) return false;
  const more = sum(s, 'interactReach', u.id, { e: { obj: o.id, okind: o.kind, how: act.spec.id } });
  return more > 0 && (far ? objCells(o).some((q) => distTo(s, u, q) <= (num(act.spec.reach!, lookCtx(s, c)) + more) * 2) : besideObj(s, u, o, 1 + more));
}
/** Acts that others offer to whoever is beside them (11221): with the holder of each. */
interface Offered { a: CAct; h: Uid }
const offered = (s: State): Offered[] => memo(s, 'offered', () => { const l: Offered[] = []; for (const h of s.units) if (h.at === 'in') for (const e of entries(s, h.id)) for (const a of e.r.acts) if (a.spec.for) l.push({ a, h: h.id }); return l; });
function offerNo(s: State, u: Unit, x: Offered): No {
  const h = s.units[x.h], f = x.a.spec.for!, r = x.a.spec.reach;
  if (h.id === u.id || h.at !== 'in' || u.kind === 'monster' || !(f === 'any' || relates(s, f, h, u))) return 'Not possible.';
  if (!(r === undefined ? near(s, u, h) : dist(s, u, h) <= num(r, lookCtx(s, actCtx(s, u, x.a, undefined, undefined, h.id))) * 2 && view(s, u, h).ok)) return r === undefined ? 'It must be adjacent.' : 'It is too far away.';
  return barred(s, u, 'interact') ?? unseen(s, u, h);
}
export const objCtx = (s: State, u: Unit, o: Obj, act: CAct): Ctx => ctx({ self: u.id, tgt: u.id, by: u.id, own: o.own ?? u.id, ent: act.ent, ...(o.v ? { v: o.v } : {}), names: { obj: s.objs.indexOf(o), okind: o.kind, okey: o.key } });

/** Every way to fill the hands from what is carried (7.2), as `both:3` or `main:0,off:2`. */
export function grips(s: State, u: Unit): { id: string; h: Hands; label: string }[] {
  const l = u.items.map((_, i) => i).filter((i) => { const it = u.items[i]; return it.q > 0 && (!!D.weapon(it) || !!D.shield(it) || D.slotOf(it) === 'hands') && it.e !== UNARMED; });
  const name = (i: number): string => C.title(u.items[i]);
  const now = JSON.stringify(handsOf(u)), out: { id: string; h: Hands; label: string }[] = [];
  const add = (h: Hands, label: string): void => { if (!holdNo(s, u, h) && JSON.stringify(h) !== now) out.push({ id: Object.entries(h).map(([k, v]) => `${k}:${v}`).join(), h, label }); };
  for (const i of l) { add({ both: i }, `${name(i)}, both hands`); add({ main: i }, name(i)); for (const j of l) if (j !== i) add({ main: i, off: j }, `${name(i)} and ${name(j)}`); }
  if (heldItems(u).length) add({}, 'Empty hands');
  return out;
}
const handsOf = (u: Unit): Hands => { const h: Hands = {}; for (const k of ['main', 'off', 'both'] as const) { const i = u.items.findIndex((x) => x.slot === k); if (i >= 0) h[k] = i; } return h; };
const gripOf = (id: string): Hands => Object.fromEntries(id.split(',').filter(Boolean).map((x) => { const [k, v] = x.split(':'); return [k, Number(v)]; }));

/* ----------------------------------------------------------------- moving */

export const reachFor = (s: State, u: Unit, mode: Mode): Reach => memo(s, `reach${u.id}${mode}${u.used['act:waive'] ?? 0}.${u.used['act:waiveAny'] ?? 0}`, () => { const m = moverOf(s, u, mode, { act: 1 }); return reach(known(s, u), occFor(s, u), m, speedOf(s, u, mode)); });
export function moves(s: State, id: Uid, mode: MoveMap['mode']): MoveMap {
  const u = s.units[id], max = moveNo(s, u, mode) ? 0 : speedOf(s, u, mode);
  return { mode, max, cost: max > 0 ? reachFor(s, u, mode).cost : new Int16Array(s.map.w * s.map.h).fill(-1) };
}
/** Is there anywhere to go? */
const canGo = (s: State, u: Unit, mode: Mode): No => moveNo(s, u, mode) ?? (reachFor(s, u, mode).order.length > 1 ? null : 'There is nowhere to go.');
/** Squares from which this kind of movement can go on to leave the battlefield, the one it stands on included. */
function outs(s: State, u: Unit, mode: Mode): Sq[] {
  const x = EXITS.of(s, u);
  if (!x || moveNo(s, u, mode)) return [];
  const max = speedOf(s, u, mode), cost = reachFor(s, u, mode).cost, out: Sq[] = [];
  cost.forEach((c, q) => { if ((c >= 0 || q === u.sq) && atExit(s, u, x, q) && Math.max(0, c) + exitCost(s, u, x, q) <= max) out.push(q); });
  return out;
}
/** The cheapest legal route, by way of the squares in `via`, with everything it sets off. */
export function path(s: State, id: Uid, mode: MoveMap['mode'], to: Sq, via: Sq[] = []): PathInfo | null {
  const u = s.units[id];
  if (moveNo(s, u, mode)) return null;
  const max = speedOf(s, u, mode), m = moverOf(s, u, mode, { act: 1 }), steps: PathStep[] = [];
  let left = max, at = u.sq;
  for (const q of [...via, to]) {
    if (q === at) continue;
    const used = m.lands || m.waive || m.waiveAny ? verifyPath(known(s, u), occFor(s, u), m, steps, max) : null;
    const r: Reach = at === u.sq && left === max ? reachFor(s, u, mode) : reach(known(s, u), occFor(s, u), { ...m, sq: at, ...(used ? { waive: m.waive - used.waived, waiveAny: m.waiveAny - used.waivedAny } : {}), ...(used && m.lands ? { ground: -1, lands: { ...m.lands, kinds: m.lands.kinds.map((k) => ({ ...k, waive: Math.max(0, k.waive - used.waived), waiveAny: Math.max(0, k.waiveAny - used.waivedAny) })) } } : {}) }, left), p = pathTo(r, q);
    if (!p) return null;
    steps.push(...p); left -= r.cost[q]; at = q;
  }
  return steps.length ? pathInfo(s, u, mode, steps) : null;
}
/** R-98, R-168: up the wall beside them, and to hang there. */
const upWall = (u: Unit, n: number): PathStep[] => Array.from({ length: n }, (): PathStep => [u.sq, 'c']);
function clingMax(s: State, u: Unit): number {
  if (!flag(s, 'custom', u.id, { e: { k: 'cling', how: 'walk' } }) || moveNo(s, u, 'walk')) return 0;
  let n = 0;
  while (n < speedOf(s, u, 'walk') / 2 && pathInfo(s, u, 'walk', upWall(u, n + 1))) n++;
  return n;
}
export function pathInfo(s: State, u: Unit, mode: Mode, steps: PathStep[], max: Half = speedOf(s, u, mode), granted?: MoveOpts): PathInfo | null {
  const m = moverOf(s, u, mode, { ...(granted ?? { act: 1 }), speed: max }), v = verifyPath(known(s, u), occFor(s, u), m, steps, max);
  if (!v.ok) return null;
  const provokes: Uid[] = [], wakes: number[] = [], risks: string[] = [];
  const say = (x: string): void => { if (!risks.includes(x)) risks.push(x); };
  const quiet = mode === 'shift' || flag(s, 'noProvoke', u.id), rest = s.groups.filter((g) => !g.awake && g.units.some((x) => on(s.units[x])));
  // The walk is played through by a copy of the combatant, as nobody may write into a state that is only asked about. Nothing that is remembered between questions depends on it.
  const there: Unit = { ...u }, ghost: State = { ...s, units: s.units.map((x) => (x.id === u.id ? there : x)) }, spots = SPOTS.get(s);
  shareIx(s, ghost); if (spots) SPOTS.set(ghost, spots);
  for (const st of v.steps) {
    if (!quiet) for (const e of leavers(ghost, there, st.sq, st.z)) if (!provokes.includes(e)) provokes.push(e);
    there.sq = st.sq; there.z = st.z;
    for (const g of rest) if (!wakes.includes(g.n) && restWakes(ghost, there, g.n)) wakes.push(g.n);
    if (st.check) say(st.how === 'c' ? 'STR Check to Climb' : 'DEX Check to Jump');
    if (st.slip.length && !u.used['act:slip']) say('Slippery Terrain: DEX Check');
    for (const c of st.danger) say(`Dangerous Terrain: ${s.map.features[s.map.feat[c]]?.name ?? 'hazard'}`);
  }
  return { path: steps, cost: v.cost, provokes, wakes, risks, ...(hasCond(u, 'hidden') ? { staysHidden: staysHidden(s, u, steps[steps.length - 1][0], v.z) } : {}) };
}
/** Geometry of 9.4 for a combatant that is only passing: uses squares, because the board remembers sight by combatant. */
function restWakes(s: State, u: Unit, n: number): boolean {
  const gr = s.groups[n - 1], hid = hasCond(u, 'hidden');
  for (const id of gr.units) {
    const m = s.units[id];
    if (!on(m) || !isEnemy(s, m, u)) continue;
    const d = dist(s, m, u);
    if (d > 24) continue;
    if (d <= 12 && (!hid || d <= hideDistance(s, u, m) * 2 || flag(s, 'custom', m.id, { e: { k: 'keenWake' } }))) return true;
    if (!hid && !hasCond(u, 'invisible') && losToSq(s, m, u.sq, 24)) return true;
  }
  return false;
}
function staysHidden(s: State, u: Unit, sq: Sq, z: number): boolean {
  // Asked of a copy with the combatant there, so that every rule about it counts.
  const there = { ...u, sq, z };
  return revealed({ ...s, units: s.units.map((x) => (x.id === u.id ? there : x)) }, there) === null;
}

/* ---------------------------------------------------------------- buttons */

const specNeeds = (s: State, u: Unit, specs: TargetSpec[], c: Ctx): Need[] => {
  const out: Need[] = [];
  specs.forEach((t, i) => {
    const max = maxOf(s, t, c), min = Math.min(minOf(s, t, c, i), max), label = t.label ?? { unit: t.who === 'enemy' ? 'Choose an enemy' : t.who === 'ally' || t.who === 'allyOrSelf' ? 'Choose an ally' : 'Choose a target', point: 'Choose a point', square: 'Choose a square', area: 'Place the area', object: 'Choose an object', item: 'Choose an item', feature: 'Choose a terrain piece', self: '' }[t.t];
    if (t.t === 'self') return;
    if (t.t === 'area') {
      const sh = shapeOf(s, t, c)!;
      if ('aura' in sh) return;
      if (!selfOrigin(t, sh)) out.push({ k: 'area', i, label, min: 1, max: 1 });
      if (needsDir(sh)) out.push({ k: 'dir', i, label: 'Choose a direction', min: 1, max: 1 });
      return;
    }
    out.push({ k: t.t === 'unit' ? 'unit' : t.t === 'object' ? 'object' : t.t === 'item' ? 'item' : 'square', i, label, min, max });
  });
  void u;
  return out;
};
const unitNeed = (label: string): Need[] => [{ k: 'unit', i: 0, label, min: 1, max: 1 }];

/** What a button stands for. */
type Parsed =
  | { k: 'move'; mode: 'walk' | 'fly' | 'swim' } | { k: 'shift' } | { k: 'leave'; mode: 'walk' | 'fly' | 'swim' | 'shift' } | { k: 'attack'; d: Omit<AtkDecl, 't'> } | { k: 'push' } | { k: 'trip'; w: number }
  | { k: 'power'; p: string; by?: string } | { k: 'scroll' | 'item'; i: number } | { k: 'ability'; r: string } | { k: 'interact'; o: number; how: string } | { k: 'gear' } | { k: 'cling' } | { k: 'drop' } | { k: 'reload'; w: number }
  | { k: 'stand' | 'hide' | 'wait' | 'end' | 'douse' | 'spot' | 'wake' | 'bandage' };
export function parse(u: Unit, id: string): Parsed {
  const at = id.indexOf(':'), k = at < 0 ? id : id.slice(0, at), rest = at < 0 ? '' : id.slice(at + 1);
  switch (k) {
    case 'move': case 'leave': return { k, mode: (rest || 'walk') as 'walk' };
    case 'shift': case 'push': case 'gear': case 'drop': case 'stand': case 'hide': case 'wait': case 'end': case 'douse': case 'spot': case 'wake': case 'bandage': case 'cling': return { k };
    case 'attack': { const [w, how] = rest.split(':'), [a, b] = w.split('+').map(Number); const x = u.weapons[a] && D.weapon(u.items[u.weapons[a].i]); return { k, d: { w: a, ...(b !== undefined ? { w2: b } : {}), how: (how ?? (x && x.traits.includes('ranged') ? 'ranged' : 'melee')) as 'melee' } }; }
    case 'nat': { const j = rest.lastIndexOf('/'); return { k: 'attack', d: { w: -1, nat: j < 0 ? rest : rest.slice(0, j), how: (j < 0 ? 'melee' : rest.slice(j + 1)) as 'melee' } }; }
    case 'trip': case 'reload': return { k, w: Number(rest) };
    case 'power': { const j = rest.indexOf('@'); return j < 0 ? { k, p: rest } : { k, p: rest.slice(0, j), by: rest.slice(j + 1) }; }
    case 'item': { const i = Number(rest); return { k: u.items[i] && isScroll(u.items[i].e) ? 'scroll' : 'item', i }; }
    case 'ability': return { k, r: rest };
    case 'interact': { const j = rest.indexOf(':'); return { k, o: Number(rest.slice(0, j)), how: rest.slice(j + 1) }; }
    default: throw new Error(`No button "${id}"`);
  }
}
const empOf = (opts: string[] | undefined): number => { const o = opts?.find((x) => x.startsWith('emp:')); return o ? Number(o.slice(4)) : -1; };
const plain = (opts: string[] | undefined): string[] | undefined => { const l = opts?.filter((x) => !x.startsWith('emp:')); return l?.length ? l : undefined; };
/** The target specifications behind a button, with the context they are read in. */
function specFor(s: State, u: Unit, p: Parsed, opts?: string[]): { specs: TargetSpec[]; c: Ctx } | null {
  if (p.k === 'power' || p.k === 'scroll') { const id = p.k === 'power' ? p.p : u.items[p.i].e, e = empOf(opts); return { specs: specsOf(C.powers.get(id)!.spec, e), c: settled(s, castCtx(id, u, e, plain(opts))) }; }
  if (p.k === 'item') { const a = C.uses.get(u.items[p.i].e)!; return { specs: a.spec.target ?? [], c: actCtx(s, u, a, opts, p.i) }; }
  if (p.k === 'ability') { const a = C.acts.get(actPath(p.r))!; return { specs: a.spec.target ?? [], c: actCtx(s, u, a, opts, undefined, holderOf(p.r)) }; }
  if (p.k === 'interact') { const a = C.acts.get(p.how)!, o = s.objs.find((x) => x.id === p.o)!; return { specs: a.spec.target ?? [], c: objCtx(s, u, o, a) }; }
  return null;
}
const settled = (s: State, c: Ctx): Ctx => { for (const k in c.names ?? {}) if (typeof c.names![k] === 'string') c.names![k] = compile(c.names![k])(lookCtx(s, c)); return c; };

/** What still has to be chosen for a button with these options. */
export function needs(s: State, id: Uid, button: string, opts?: string[]): Need[] {
  const u = s.units[id], p = parse(u, button);
  switch (p.k) {
    case 'move': case 'shift': return [{ k: 'path', i: 0, label: 'Choose where to go', min: 1, max: 1 }];
    case 'leave': return [{ k: 'path', i: 0, label: 'Choose where to leave', min: 1, max: 1 }];
    case 'attack': return opts?.includes('sweep') ? [] : unitNeed('Choose an enemy');
    case 'push': return unitNeed('Choose whom to push');
    case 'trip': return unitNeed('Choose whom to trip');
    case 'spot': return unitNeed('Choose a Hidden enemy');
    case 'wake': case 'bandage': return unitNeed('Choose an ally');
    case 'cling': return [{ k: 'pick', i: 0, label: 'Choose how far to climb', min: 1, max: 1 }];
    case 'gear': case 'drop': return [{ k: 'pick', i: 0, label: p.k === 'gear' ? 'Choose what to hold' : 'Choose what to drop', min: 1, max: 1 }];
    default: { const x = specFor(s, u, p, opts); return x ? specNeeds(s, u, x.specs, x.c) : []; }
  }
}
/** The first need that is open. Of several targets that are named one after another, it says how many there are. */
function counted(l: Need[], open: (n: Need) => boolean): Need | undefined { const n = l.find(open); return n && l.length > 1 && l.every((x) => x.k === 'unit') ? { ...n, of: l.length } : n; }
/** Has this need been met by what is chosen so far? */
const met = (n: Need, sel: Sel[], opts?: string[]): boolean => {
  const x = sel[n.i];
  switch (n.k) {
    case 'unit': return x?.u !== undefined; case 'square': return x?.sq !== undefined; case 'area': return x?.at !== undefined; case 'dir': return x?.dir !== undefined;
    case 'object': case 'item': return x?.o !== undefined; case 'pick': return !!opts?.some((o) => !o.startsWith('emp:')); default: return false;
  }
};
/** Legal answers to the first need that has not been met. `part`: what is chosen of it so far, for targets that depend on each other (`together`, `chain`). */
export function targets(s: State, id: Uid, button: string, sel: Sel[] = [], opts?: string[], part?: Sel): Targets {
  const u = s.units[id], p = parse(u, button), n = counted(needs(s, id, button, opts), (x) => !met(x, sel, opts));
  const out: Targets = { units: [], squares: [], objects: [], picks: [], min: n?.min ?? 0, max: n?.max ?? 0, ...(n ? { need: n } : {}), ...(harmOf(u, button) ? { harms: true as const } : {}) };
  if (!n) return out;
  const each = (f: (t: Unit) => No, who: (t: Unit) => boolean = (t) => isFoe(s, u, t)): void => { for (const t of s.units) if (t.at === 'in' && who(t)) { const no = f(t); out.units.push({ u: t.id, ...(no ? { no } : {}) }); } };
  switch (p.k) {
    case 'move': case 'shift': { const m = moves(s, id, p.k === 'shift' ? 'shift' : p.mode); m.cost.forEach((c, q) => { if (c > 0 && !EXITS.heldNo(s, u, q)) out.squares.push(q); }); return out; }
    case 'leave': out.squares = outs(s, u, p.mode); return out;
    case 'attack': each((t) => targetNo(s, u, t, { ...p.d, t: [t.id] })); for (const x of out.units) if (!x.no && p.d.how !== 'melee' && aimView(s, u, s.units[x.u], { ...p.d, t: [x.u] }).cover) x.cover = true; return out;
    case 'push': each((t) => pushNo(s, u, t), (t) => t.id !== u.id && dist(s, u, t) <= 6); return out;
    case 'trip': each((t) => tripNo(s, u, p.w, t), (t) => t.id !== u.id && dist(s, u, t) <= 24); return out;
    case 'spot': each((t) => spotNo(s, u, t), (t) => isEnemy(s, u, t) && hasCond(t, 'hidden')); return out;
    case 'wake': each((t) => wakeNo(s, u, t), (t) => isAlly(s, u, t) && hasCond(t, 'sleeping')); return out;
    case 'bandage': each((t) => bandageNo(s, u, t, bandages(u)), (t) => bandaging(u, t, bandages(u))); return out;
    case 'cling': for (let k = 1, top = clingMax(s, u); k <= top; k++) out.picks.push({ id: String(k), label: `Climb ${k}"` }); return out;
    case 'gear': out.picks = grips(s, u).map((x) => ({ id: x.id, label: x.label })); return out;
    case 'drop': out.picks = heldItems(u).map(({ i, it }) => ({ id: String(i), label: C.title(it) })); return out;
    default: { const x = specFor(s, u, p, opts)!; return answers(s, u, x.specs[n.i], x.c, n, sel, part, out); }
  }
}
/** Fills in the legal answers to one need of a target specification. */
function answers(s: State, u: Unit, t: TargetSpec, c: Ctx, n: Need, sel: Sel[], part: Sel | undefined, out: Targets): Targets {
  if (n.k === 'unit') { const chosen = sel.slice(0, n.i), own = (t.together ?? t.chain) !== undefined ? part?.u ?? [] : []; for (const y of t.who === 'corpse' ? s.units : s.units.filter((z) => z.at === 'in')) if (relation(s, u, y, t.who === 'corpse' ? 'any' : t.who)) { const no = unitNo(s, u, t, c, y, chosen, own.includes(y.id) ? own.slice(0, own.indexOf(y.id)) : own); if (no && t.who === 'corpse') continue; out.units.push({ u: y.id, ...(no ? { no } : {}) }); } return out; }
  if (n.k === 'square' || n.k === 'area') { out.squares = squareChoices(s, u, t, c, sel.slice(0, n.i)); return out; }
  if (n.k === 'dir') { const at = sel[n.i]?.at ?? u.sq; out.squares = dirChoices(s, at, shapeOf(s, t, c)!, { u, t, c, chosen: sel.slice(0, n.i) }); return out; }
  if (n.k === 'object') out.objects = objectChoices(s, u, t, c);
  if (n.k === 'item') out.picks = itemChoices(s, u, t, c).map((i) => ({ id: String(i), label: C.title(u.items[i]) }));
  return out;
}
/** Legal answers to a question whose domain is 'sel': to the first of its choices that `sel` leaves open. */
export function selects(s: State, ask: Ask, sel: Sel[] = [], part?: Sel): Targets {
  const u = s.units[ask.u], specs = (ask.ctx.specs ?? []) as TargetSpec[], c = ask.ctx.c as Ctx, l: Need[] = [];
  // Its answer has to name the origin of a cone or a line as well, which is then the only square on offer.
  for (const n of ask.domain === 'sel' && u ? specNeeds(s, u, specs, c) : []) { if (n.k === 'dir' && !l.some((x) => x.i === n.i)) l.push({ k: 'area', i: n.i, label: specs[n.i].label ?? 'Place the area', min: 1, max: 1 }); l.push(n); }
  const n = counted(l, (x) => !met(x, sel)), out: Targets = { units: [], squares: [], objects: [], picks: [], min: n?.min ?? 0, max: n?.max ?? 0, ...(n ? { need: n } : {}) };
  return n ? answers(s, u, specs[n.i], c, n, sel, part, out) : out;
}
/** The squares that the area on the table covers when it is placed there: the last one that `sel` places or turns. Only its origin while the direction is open. */
export function area(s: State, id: Uid, button: string, sel: Sel[], opts?: string[]): Sq[] {
  const u = s.units[id], x = specFor(s, u, parse(u, button), opts);
  if (!x || !on(u)) return [];
  for (let i = x.specs.length - 1; i >= 0; i--) {
    const t = x.specs[i], sh = t.t === 'area' ? shapeOf(s, t, x.c) : null, own = !!sh && selfOrigin(t, sh);
    if (!sh || (!own && sel[i]?.at === undefined) || (own && i < sel.length - 1 && sel[i]?.dir === undefined)) continue;
    const at = sel[i]?.at ?? u.sq;
    if (needsDir(sh) && sel[i]?.dir === undefined) return own ? [] : [at];
    return selCells(s, u, t, { ...sel[i], at }, x.c);
  }
  return [];
}
/** Turns a button and its choices into a declaration. It may still be illegal: `check` decides. */
export function declare(s: State, id: Uid, button: string, sel: Sel[] = [], opts?: string[]): ActionDecl {
  const u = s.units[id], p = parse(u, button), t = sel[0]?.u?.[0] ?? -1, o = plain(opts);
  const full = (): Sel[] => { const x = specFor(s, u, p, opts)!; return x.specs.map((y, i) => { const z = { ...(sel[i] ?? {}) }, sh = y.t === 'area' ? shapeOf(s, y, x.c) : null; if (sh && !('aura' in sh) && z.at === undefined && selfOrigin(y, sh)) z.at = u.sq; return z; }); };
  switch (p.k) {
    case 'cling': return { k: 'move', mode: 'walk', path: upWall(u, Number(o?.[0] ?? 0)) };
    case 'move': return { k: 'move', mode: p.mode, path: (sel[0] as { path?: PathStep[] } | undefined)?.path ?? path(s, id, p.mode, sel[0]?.sq?.[0] ?? -1, sel[0]?.sq?.slice(1))?.path ?? [] };
    case 'shift': return { k: 'shift', path: (sel[0] as { path?: PathStep[] } | undefined)?.path ?? path(s, id, 'shift', sel[0]?.sq?.[0] ?? -1)?.path ?? [] };
    case 'leave': { const to = sel[0]?.sq?.[0] ?? -1, steps = path(s, id, p.mode, to, sel[0]?.sq?.slice(1))?.path ?? [], exit = EXITS.of(s, u)?.kind ?? ''; return p.mode === 'shift' ? { k: 'shift', path: steps, exit } : { k: 'move', mode: p.mode, path: steps, exit }; }
    case 'attack': { const sweep = !!opts?.includes('sweep'), rest = o?.filter((x) => x !== 'sweep' && x !== 'two'); return { k: 'attack', ...p.d, t: sweep ? sweepAll(s, u, p.d) : t < 0 ? [] : [t], ...(sweep ? { sweep } : {}), ...(opts?.includes('two') ? { two: true } : {}), ...(rest?.length ? { opts: rest } : {}) }; }
    case 'push': case 'wake': case 'spot': return { k: p.k, t };
    case 'trip': return { k: 'trip', w: p.w, t, ab: bestAb(s, u) };
    case 'bandage': return { k: 'bandage', t, i: bandages(u) };
    case 'power': { const e = empOf(opts); return { k: 'power', p: p.p, sel: full(), ...(e >= 0 ? { emp: e } : {}), ...(o ? { opts: o } : {}), ...(p.by ? { by: p.by } : {}) }; }
    case 'scroll': case 'item': return { k: p.k, i: p.i, sel: full(), ...(o ? { opts: o } : {}) };
    case 'ability': return { k: 'ability', r: p.r, sel: full(), ...(o ? { opts: o } : {}) };
    case 'interact': return { k: 'interact', o: p.o, how: p.how, sel: full() };
    case 'gear': return { k: 'gear', ...gripOf(o?.[0] ?? '') };
    case 'drop': return { k: 'drop', i: Number(o?.[0] ?? -1) };
    case 'reload': return { k: 'reload', w: p.w };
    default: return { k: p.k };
  }
}
const bestAb = (s: State, u: Unit): 'STR' | 'DEX' => { const g = probe(s), a = (ab: 'STR' | 'DEX'): number => checkOdds(g, { u: u.id, ab, kind: 'trip', why: '', dis: ['Trip'] }); return a('DEX') > a('STR') ? 'DEX' : 'STR'; };

/** An attack that has a button: its id, its declaration without the target, and its name. */
export interface Way { id: string; d: Omit<AtkDecl, 't'>; label: string }
const wayOf = (a: ReturnType<typeof attacksOf>[0]): Way => ({ id: a.nat ? `nat:${a.nat}${a.how === 'melee' ? '' : `/${a.how}`}` : `attack:${a.w}${a.how === 'thrown' ? ':thrown' : ''}`, d: { w: a.w, ...(a.nat ? { nat: a.nat } : {}), how: a.how }, label: a.how === 'thrown' && a.w >= 0 && !a.p.traits.includes('ranged') ? `${a.p.name} (thrown)` : a.p.name });
/** Two Light weapons together, in melee or at range. */
const pairOf = (s: State, u: Unit): Way[] => pairsOf(s, u).map(({ how, two: [a, b] }) => ({ id: `attack:${a.w}+${b.w}${how === 'thrown' ? ':thrown' : a.how !== b.how ? ':ranged' : ''}`, d: { w: a.w, w2: b.w, how }, label: `${a.p.name} and ${b.p.name}${b.how === 'thrown' ? ' (thrown)' : ''}` }));
/** Every attack that has a button now. */
export const attackWays = (s: State, u: Unit): Way[] => [...attacksOf(s, u).map(wayOf), ...pairOf(s, u)];
function attackButtons(s: State, u: Unit): ActionButton[] {
  const out: ActionButton[] = [], ap = apFor(s, u, 'attack');
  const foes = s.units.filter((t) => t.at === 'in' && isFoe(s, u, t));
  // What rules offer at the declaration, against any of the enemies that it could be aimed at.
  const offers = entries(s, u.id).some((e) => e.r.opts);
  const extra = (d: Omit<AtkDecl, 't'>): NonNullable<ActionButton['opts']> => {
    const l = new Map<string, AtkOpt>();
    if (offers) for (const t of [[], ...foes.filter((x) => !targetNo(s, u, x, { ...d, t: [x.id] })).map((x) => [x.id])]) for (const o of atkOpts(s, u, { ...d, t })) l.set(o.id, o);
    return [...[...l.values()].map((o) => ({ id: o.id, label: o.label })), ...coatOpts(u, d).map(({ id, label }) => ({ id, label }))];
  };
  const add = (id: string, d: Omit<AtkDecl, 't'>, label: string, ent: string, opts: NonNullable<ActionButton['opts']>): void => {
    const some = (): boolean => foes.some((t) => !targetNo(s, u, t, { ...d, t: [t.id] }));
    const no = weaponNo(s, u, { ...d, t: [] }) ?? freeOnce(u, 'attack', ap) ?? lack(u, 'attack', ap) ?? (some() ? null : d.how === 'melee' ? 'No enemy is within reach.' : 'No enemy is in range and in sight.');
    out.push({ id, group: 'fight', label, ent, cost: { ap }, need: unitNeed('Choose an enemy'), ...(no ? { no } : {}), ...(opts.length ? { opts } : {}) });
  };
  for (const a of attacksOf(s, u)) {
    const opts: NonNullable<ActionButton['opts']> = [], d = { w: a.w, ...(a.nat ? { nat: a.nat } : {}), how: a.how };
    const w = a.w >= 0 ? gear(s, u).weapons[a.w] : null;
    if (w && bothHands(s, u, a.w)) opts.push({ id: 'two', label: 'Use both hands' });
    if (a.how === 'melee' && a.p.traits.includes('sweep')) { const n = sweepAll(s, u, d); opts.push({ id: 'sweep', label: 'Sweep: every enemy within reach', ...(n.length ? {} : { no: 'No enemy is within reach.' }) }); }
    if (a.p.choice) for (const t of a.p.choice) opts.push({ id: `type:${t}`, label: t[0].toUpperCase() + t.slice(1) });
    opts.push(...extra(d));
    const y = wayOf(a);
    add(y.id, d, y.label, a.p.ent, opts);
  }
  for (const y of pairOf(s, u)) add(y.id, y.d, y.label, 'trait.light', extra(y.d));
  return out;
}
/** The Interact of a Core Scenario or a Secondary Objective is done with its object, from beside it, also where the rule that holds it speaks for the whole battlefield. */
const ofObject = (a: CAct): boolean => !!a.spec.interact && /^(scn|sec)\./.test(a.path);
/** Activated abilities open to a combatant: its own rules, and those that the scenario gives to everyone. */
export function abilitiesOf(s: State, u: Unit): CAct[] {
  const out: CAct[] = [];
  const quiet = quelled(s, u);
  for (const e of [...entries(s, u.id), ...globals(s)]) for (const a of e.r.acts) if (a.spec.id !== 'step' && !(e.u < 0 && ofObject(a)) && !out.includes(a) && !(quiet && ofPower(e)) && (!a.spec.for || a.spec.for === 'any' || a.spec.for === 'allyOrSelf')) out.push(a);
  // What a zone offers to whoever is in it or beside it. Monsters use none of it (R-31).
  if (u.kind !== 'monster') for (const e of zoneEntries(s)) for (const a of e.r.acts) if (!out.includes(a) && besideZone(s, u, s.zones[e.z!])) out.push(a);
  return out;
}
function abilityButton(g: G, u: Unit, a: CAct, id: string, group: ActionButton['group'], label: string, item?: number, of = -1): ActionButton {
  const s = g.s, c = actCtx(s, u, a, undefined, item, of), k = costOf(g, u, a.spec.cost, c, kindOfAct(a), undefined, a.prog), specs = a.spec.target ?? [];
  const no = actNo(g, u, a, undefined, item, undefined, of) ?? (specs.length && !selAny(s, u, specs, c) ? (specs.length === 1 && specs[0].t === 'unit' && specs[0].who === 'ally' && specs[0].range === 'melee' ? 'No ally whom it could go to stands within reach.' : 'There is no legal target.') : null);
  return {
    id, group, label, ent: a.ent, cost: { ap: k.ap, ...(k.nrg ? { nrg: k.nrg } : {}), ...(k.hp ? { hp: k.hp } : {}) }, need: specNeeds(s, u, specs, c), ...(no ? { no } : {}),
    ...(a.spec.opts?.length ? { opts: a.spec.opts.map((o) => ({ id: o.id, label: o.label, ...(o.cost ? { cost: { ...(o.cost.ap ? { ap: o.cost.ap } : {}), ...(o.cost.nrg ? { nrg: o.cost.nrg } : {}) } } : {}), ...(o.if && !test(o.if, lookCtx(s, c)) ? { no: 'Not possible now.' } : {}) })) } : {}),
  };
}
/** The buttons of an act that casts Powers: one for each that fits (ActSpec.power). */
const powerButtons = (s: State, u: Unit, a: CAct): ActionButton[] => actPowers(s, u, a).filter((p) => !C.powers.get(p)!.spec.react).map((p) => { const b = castButton(s, u, p, `power:${p}@${a.path}`, undefined, a); return { ...b, label: `${a.name}: ${b.label}` }; });
function castButton(s: State, u: Unit, id: string, btn: string, item?: number, by?: CAct): ActionButton {
  const P = C.powers.get(id), x = info(id);
  if (!P) return { id: btn, group: item === undefined ? 'power' : 'item', label: x?.name ?? id, ent: id, cost: { ap: x?.ap ?? 1 }, need: [], no: 'Not available yet.' };
  const own = by && actCost(by), k = castCost(s, u, id, -1, undefined, own), c = settled(s, castCtx(id, u)), specs = specsOf(P.spec);
  const no = (by ? actCastNo(probe(s), u, by, id) : castNo(s, u, id, item)) ?? lack(u, item === undefined ? 'power' : 'scroll', k.ap, k.nrg) ?? (specs.length && !selAny(s, u, specs, c) ? 'There is no legal target.' : null);
  const opts: NonNullable<ActionButton['opts']> = [];
  if (item === undefined) P.spec.emp?.forEach((e, i) => { const m = castCost(s, u, id, i, undefined, own); opts.push({ id: `emp:${i}`, label: e.label ?? `Empower ${e.nrg} NRG`, cost: { nrg: m.nrg - k.nrg }, ...((no) => (no ? { no } : {}))(empNo(own) ?? (freeNrg(u) < m.nrg ? `Needs ${m.nrg} NRG.` : null)) }); });
  for (const o of P.spec.opts ?? []) opts.push({ id: o.id, label: o.label, ...(o.if && !test(o.if, lookCtx(s, c)) ? { no: 'Not possible now.' } : {}) });
  return { id: btn, group: item === undefined ? 'power' : 'item', label: item === undefined ? x.name : C.title(u.items[item]), ent: item === undefined ? id : u.items[item].e, cost: { ap: k.ap, ...(k.nrg ? { nrg: k.nrg } : {}) }, need: specNeeds(s, u, specs, c), ...(no ? { no } : {}), ...(opts.length ? { opts } : {}) };
}

const itemButtons = (g: G, u: Unit): ActionButton[] => u.items.flatMap((it, i) => { const a = it.q > 0 && !isScroll(it.e) ? C.uses.get(it.e) : undefined; return a ? [abilityButton(g, u, a, `item:${i}`, 'item', C.title(it), i)] : []; });
/** Every button of a combatant, those that cannot be used included, each with its reason. */
export function actions(s: State, id: Uid): ActionButton[] {
  const u = s.units[id], g = probe(s), out: ActionButton[] = [];
  const add = (k: string, group: ActionButton['group'], label: string, no: No, x: Partial<ActionButton> = {}, cost = apFor(s, u, k)): void => { const y = no ?? freeOnce(u, spentAs(k), cost) ?? lack(u, spentAs(k), cost); out.push({ id: k, group, label, ent: `act.${k}`, cost: { ap: cost }, need: [], ...x, ...(y ? { no: y } : {}) }); };
  const b = base(s, u);
  if (u.at === 'swallowed') { for (const a of abilitiesOf(s, u)) if (a.spec.id === 'escape') out.push(abilityButton(g, u, a, `ability:${a.path}`, 'other', a.name)); out.push(...itemButtons(g, u).filter((x) => !x.no?.startsWith('Swallowed'))); add('wait', 'other', 'Wait', null); return endButton(s, u, out); }
  const go: Need[] = [{ k: 'path', i: 0, label: 'Choose where to go', min: 1, max: 1 }];
  if (hasCond(u, 'prone')) add('stand', 'move', 'Stand', b);
  add('move', 'move', 'Move', b ?? canGo(s, u, 'walk'), { need: go });
  if (u.kind !== 'monster' && !b && clingMax(s, u)) add('cling', 'move', 'Climb the wall beside you', null, { need: [{ k: 'pick', i: 0, label: 'Choose how far to climb', min: 1, max: 1 }], ent: 'act.move' });
  for (const m of ['fly', 'swim'] as const) if (!moveNo(s, u, m)) add(`move:${m}`, 'move', m === 'fly' ? 'Fly' : 'Swim', canGo(s, u, m), { need: go, ent: 'act.move' }, apFor(s, u, 'move'));
  add('shift', 'move', 'Shift', b ?? canGo(s, u, 'shift'), { need: go });
  if (!b) for (const m of ['walk', 'shift', 'fly', 'swim'] as const) if (outs(s, u, m).length) add(m === 'walk' ? 'leave' : `leave:${m}`, 'move', m === 'shift' ? 'Shift off the battlefield' : 'Leave the battlefield', null, { need: [{ ...go[0], label: 'Choose where to leave' }], ent: 'rule.10-5-9' }, apFor(s, u, m === 'shift' ? 'shift' : 'move'));
  // Whoever carries something looks for this button. It says what is missing.
  if (!b && u.carry.length && EXITS.of(s, u) && !out.some((x) => /^leave/.test(x.id))) add('leave', 'move', 'Leave the battlefield', 'The way out is too far for one Move.', { ent: 'rule.10-5-9' }, apFor(s, u, 'move'));
  out.push(...attackButtons(s, u));
  const any = (f: (t: Unit) => No): boolean => s.units.some((t) => t.at === 'in' && f(t) === null);
  add('push', 'fight', 'Push', b ?? scoreless(s, u, 'push') ?? (any((t) => pushNo(s, u, t)) ? null : 'Nobody is adjacent.'), { need: unitNeed('Choose whom to push') });
  for (const w of tripWeapons(s, u)) add(`trip:${w}`, 'fight', `Trip (${tripWith(s, u, w)!.name})`, b ?? scoreless(s, u, 'trip') ?? flown(u, w) ?? (any((t) => tripNo(s, u, w, t)) ? null : 'Nobody can be tripped.'), { need: unitNeed('Choose whom to trip'), ent: 'act.trip' }, apFor(s, u, 'trip'));
  for (const p of u.powers) if (!C.powers.get(p)?.spec.react) out.push(castButton(s, u, p, `power:${p}`));
  for (const a of abilitiesOf(s, u)) if (a.spec.power) out.push(...powerButtons(s, u, a)); else out.push(abilityButton(g, u, a, `ability:${a.path}`, 'other', a.name));
  if (on(u)) for (const x of offered(s)) if (!offerNo(s, u, x)) out.push(abilityButton(g, u, x.a, `ability:${x.a.path}@${x.h}`, 'other', `${x.a.name}: ${s.units[x.h].name}`, undefined, x.h));
  u.items.forEach((it, i) => { if (it.q > 0 && isScroll(it.e) && !C.powers.get(it.e)?.spec.react) out.push(castButton(s, u, it.e, `item:${i}`, i)); });
  out.push(...itemButtons(g, u));
  if (on(u)) for (const o of s.objs) if (!o.gone && o.held < 0 && o.sq >= 0 && o.acts?.length) for (const h of o.acts) {
    const a = C.acts.get(h);
    if (!a || !inHand(s, u, o, a, objCtx(s, u, o, a))) continue;
    const c = objCtx(s, u, o, a), no = interactNo(g, u, o, h), k = costOf(g, u, { ap: 1, ...a.spec.cost }, c, 'interact', undefined, a.prog);
    if (no === 'Not possible now.' && o.x?.quiet) continue;
    out.push({ id: `interact:${o.id}:${h}`, group: 'other', label: `${a.name}: ${o.name}`, ent: a.ent, cost: { ap: k.ap, ...(k.hp ? { hp: k.hp } : {}) }, need: specNeeds(s, u, a.spec.target ?? [], c), ...(no ? { no } : {}) });
  }
  const it = apFor(s, u, 'interact');
  if (any((t) => wakeNo(s, u, t))) add('wake', 'other', 'Wake an ally', b ?? barred(s, u, 'interact'), { need: unitNeed('Choose an ally'), ent: 'cond.sleeping' }, it);
  if (u.items.length && s.units.some((t) => t.at === 'in' && bandaging(u, t, bandages(u)) && (t.id === u.id || isAlly(s, u, t)))) { const i = bandages(u), cut = s.units.some((t) => t.at === 'in' && t.x?.artery && (t.id === u.id || isAlly(s, u, t))); add('bandage', 'other', cut ? 'Treat a Severed Artery' : 'Stop the Bleeding', b ?? (any((t) => bandageNo(s, u, t, i)) ? null : i < 0 ? 'No Bandages.' : 'Nobody is close enough.'), { need: unitNeed('Choose an ally'), ent: cut ? 'inj.2' : 'cond.bleeding' }, it); }
  add('hide', 'other', 'Hide', b ?? hideNo(s, u));
  if (s.units.some((t) => t.at === 'in' && isEnemy(s, u, t) && hasCond(t, 'hidden'))) add('spot', 'other', 'Spot', b ?? barred(s, u, 'spot') ?? (any((t) => spotNo(s, u, t)) ? null : `No Hidden enemy that you could Spot is in LOS within ${spotRange(s, u)}".`), { need: unitNeed('Choose a Hidden enemy') });
  if (hasCond(u, 'burning')) add('douse', 'other', 'Put out the flames', b, { ent: 'cond.burning' });
  u.weapons.forEach((w, i) => { if (w.spent) add(`reload:${i}`, 'fight', `Reload ${gear(s, u).weapons[i].name}`, b, { ent: 'act.reload' }, apFor(s, u, 'reload')); });
  for (const n of firedNat(u)) if (u.nat.includes(n)) add(`reload:${-1 - u.nat.indexOf(n)}`, 'fight', `Reload ${D.nat(n).name}`, b, { ent: 'act.reload' }, apFor(s, u, 'reload'));
  if (u.kind === 'hero') {
    const pick = (label: string): Need[] => [{ k: 'pick', i: 0, label, min: 1, max: 1 }];
    if (u.items.length > 1 && grips(s, u).length) add('gear', 'item', 'Change what you hold', b, { need: pick('Choose what to hold'), ent: 'rule.7-2' }, s.rules.freeGear ? 0 : it);
    if (heldItems(u).length) add('drop', 'item', 'Drop', b, { need: pick('Choose what to drop'), ent: 'rule.4-1' }, 0);
  }
  add('wait', 'other', 'Wait', b);
  return endButton(s, u, out);
}
/** A rule that takes an action away (key noUse). `paidAttack` is only an attack on which AP are spent (7286, D-616). `free` is every action that costs 0 AP, `interact` covers a change of gear and Bandages, and Bandages from the bag are an item as well. `x`: the object of an Interact and the way to use it, as e('obj') and e('how'), and e('harmful') of whatever it is. */
function useNo(s: State, u: Unit, kind: string, ap: number | undefined, x: { obj?: number; how?: string; harmful: boolean }): No {
  if (kind === 'end' || kind === 'drop') return null;
  for (const k of [...kind.split(' '), ...(kind === 'gear' || kind === 'bandage' ? ['interact'] : []), ...(ap === 0 ? ['free'] : [])]) for (const m of mods(s, 'noUse', u.id, { e: x })) if (String(m.m.raw).split(' ').includes(k)) return `${m.en.r.name} prevents that.`;
  return null;
}
const KIND: Record<string, string> = { nat: 'attack', wake: 'interact' };
const kindOf = (u: Unit, id: string): string => { const [k, r] = id.split(':'), e = k === 'item' ? u.items[Number(r)]?.e ?? '' : ''; return isScroll(e) ? 'scroll' : e === 'gear.bandages' ? 'item bandage' : C.uses.get(e)?.spec.interact ? 'item interact' : k === 'ability' && C.acts.get(actPath(id.slice(8)))?.spec.interact ? 'interact' : KIND[k] ?? k; };
/** What a button's id runs, when that is an ability, an item, or an Interact with an object. */
const actOf = (u: Unit, id: string): CAct | undefined => { const [k, o, ...how] = id.split(':'); return k === 'ability' ? C.acts.get(actPath(id.slice(8))) : k === 'item' ? C.uses.get(u.items[Number(o)]?.e ?? '') : k === 'interact' ? C.acts.get(how.join(':')) : undefined; };
/** Is what a button's id does harmful: an act, a Power, a scroll, or an attack? */
function harmOf(u: Unit, id: string): boolean {
  const a = actOf(u, id), [k, r = ''] = id.split(':'), P = a ? undefined : C.powers.get(k === 'power' ? r.split('@')[0] : k === 'item' || k === 'scroll' ? u.items[Number(r)]?.e ?? '' : '');
  return a ? harms(a) : P ? P.spec.harmful ?? SCAN.of(P.prog).harmful : HOSTILE.has(k);
}
const HOSTILE: ReadonlySet<string> = new Set(['attack', 'nat', 'push', 'trip']);
/** With AP to pay, does it spend them on an attack? Then whoever cannot attack cannot use it either (7286). */
const strikes = (a: CAct | undefined): boolean => !!a && SCAN.of(a.prog).strikes;
/** Something to do, and one that spends AP. Dropping something does not count. */
const real = (b: ActionButton): boolean => !b.no && b.id !== 'end' && b.id !== 'drop', paid = (b: ActionButton): boolean => real(b) && b.cost.ap > 0;
/** Why a Druid cannot take this Wild Shape Form now (3196, 3226). */
function formNo(s: State, u: Unit, id: string): string {
  const v = lookCtx(s, ctx({ self: u.id, own: u.id })), is = (x: string): boolean => !!compile(x)(v);
  if (u.form) return 'In Wild Shape already.';
  if (u.used['act:unform']) return 'A form ended in this activation.';
  if (is("has(self, 'fx.class-6.ritual-cast')")) return 'A Druidic Ritual of Tier 1 or higher was cast in this activation.';
  return is(`has(self, 'tal.druid.great-shape') && self.x('pick:tal.druid.great-shape') == '${/#act\.([a-z-]+)/.exec(id)?.[1] ?? ''}'`) ? 'This form cannot be taken now.' : 'An Apex Form: only with Great Shape, for the form chosen there.';
}
function endButton(s: State, u: Unit, out: ActionButton[]): ActionButton[] {
  if (asks(s, 'noUse')) for (const b of out) if (!b.no) { const [k, o, ...how] = b.id.split(':'), no = useNo(s, u, kindOf(u, b.id) + (b.cost?.ap > 0 && strikes(actOf(u, b.id)) ? ' attack paidAttack' : b.cost?.ap > 0 && /^(attack|nat):/.test(b.id) ? ' paidAttack' : ''), b.cost?.ap, { harmful: harmOf(u, b.id), ...(k === 'interact' ? { obj: Number(o), how: how.join(':') } : {}) }); if (no) b.no = no; }
  // Buttons for what is carried say what is missing, in place of a bare refusal.
  for (const b of out) if (b.no === 'Not now.') b.no = /^ability:.*core\.bearer.*place/.test(b.id) ? 'Nothing is carried that could be put down.' : /^ability:.*core\.bearer/.test(b.id) ? 'Nothing is carried that could be passed on.' : /Wild Shape/.test(b.label) ? (/^End/.test(b.label) ? 'Not in Wild Shape.' : formNo(s, u, b.id)) : b.id.startsWith('interact:') && u.carry.length ? 'Something is carried already.' : b.id.startsWith('interact:') && s.units.some((x) => on(x) && x.hp > 0 && isFoe(s, u, x) && near(s, u, x)) ? 'Not while **Engaged**.'.replace(/\*/g, '') : b.no;
  const end = u.spentAp > 0 || freeAp(u) <= 0 || helpless(s, u) || !out.some(paid);
  out.push({ id: 'end', group: 'other', label: 'End activation', ent: 'rule.3-3-1', cost: { ap: 0 }, need: [], ...(end ? {} : { no: 'Spend at least 1 AP first. Wait is enough.' }) });
  return out;
}
/** 3.3.1: with no AP left, is there still an action to take? Dropping something does not count. */
MENU.free = (g, u) => {
  const s = g.s;
  if (helpless(s, u) || !on(u)) return false;
  if (s.rules.freeGear) return true;
  for (const o of s.objs) if (!o.gone && o.held < 0 && o.sq >= 0 && o.acts) for (const h of o.acts) { const a = C.acts.get(h); if (a?.spec.cost.ap === 0 && !interactNo(g, u, o, h) && (!a.spec.target?.length || selAny(s, u, a.spec.target, objCtx(s, u, o, a)))) return true; }
  for (const x of offered(s)) if (!x.a.spec.cost.ap && !offerNo(s, u, x) && !actNo(g, u, x.a, undefined, undefined, undefined, x.h)) return true;
  for (const a of abilitiesOf(s, u)) if (a.spec.power) { if (!a.spec.cost.ap && powerButtons(s, u, a).some((b) => !b.no)) return true; } else if (!a.spec.cost.ap && !actNo(g, u, a) && (!a.spec.target?.length || selAny(s, u, a.spec.target, actCtx(s, u, a)))) return true;
  for (let i = 0; i < u.items.length; i++) { const a = u.items[i].q > 0 ? C.uses.get(u.items[i].e) : undefined; if (a && !a.spec.cost.ap && !actNo(g, u, a, undefined, i) && (!a.spec.target?.length || selAny(s, u, a.spec.target, actCtx(s, u, a, undefined, i)))) return true; }
  for (const p of u.powers) { const P = C.powers.get(p); if (!P || P.spec.react) continue; const k = castCost(s, u, p); if (k.ap <= 0 && !castNo(s, u, p) && k.nrg <= freeNrg(u) && (!specsOf(P.spec).length || selAny(s, u, specsOf(P.spec), castCtx(p, u)))) return true; }
  if (sumsToZero(s, u)) return true;
  return false;
};
/** Wait settles it at once for nearly everyone with AP. */
MENU.left = (g, u) => {
  if (freeAp(u) <= 0) { if (!MENU.free(g, u)) return 'none'; if (!asks(g.s, 'noUse')) return 'free'; } else if (apFor(g.s, u, 'wait') > 0 && !actionNo(g.s, u.id, { k: 'wait' })) return 'paid';
  const l = actions(g.s, u.id).filter(real);
  return l.some(paid) ? 'paid' : l.length ? 'free' : 'none';
};
/** Universal actions that some rule has made free. */
function sumsToZero(s: State, u: Unit): boolean {
  const free = (k: string): boolean => { const n = apFor(s, u, k); return n <= 0 && !freeOnce(u, k, n); };
  if (free('move') && !canGo(s, u, 'walk')) return true;
  if (free('shift') && !canGo(s, u, 'shift')) return true;
  if (hasCond(u, 'prone') && free('stand')) return true;
  if (free('hide') && !hideNo(s, u)) return true;
  return apFor(s, u, 'attack') <= 0 && attackButtons(s, u).some((b) => !b.no);
}

/* --------------------------------------------------------------- the check */

/** Why this combatant cannot take that action now, or null. */
export function actionNo(s: State, id: Uid, a: ActionDecl): No {
  const u = s.units[id], g = probe(s);
  if (u && asks(s, 'noUse')) {
    const id = a.k === 'ability' ? `ability:${a.r}` : a.k === 'item' ? `item:${a.i}` : a.k === 'interact' ? `interact:${a.o}:${a.how}` : '', x = id ? actOf(u, id) : undefined, free = x?.spec.cost.ap === 0;
    const hits = strikes(x) && costOf(g, u, a.k === 'interact' ? { ap: 1, ...x!.spec.cost } : x!.spec.cost, actCtx(s, u, x!, undefined, a.k === 'item' ? a.i : undefined, a.k === 'ability' ? holderOf(a.r) : -1), kindOfAct(x!), undefined, x!.prog).ap > 0;
    const no = useNo(s, u, (a.k === 'ability' || a.k === 'item' ? kindOf(u, id) : KIND[a.k] ?? a.k) + (hits ? ' attack paidAttack' : a.k === 'attack' && apFor(s, u, 'attack', a.t[0] === undefined ? {} : { tgt: a.t[0] }) > 0 ? ' paidAttack' : ''), free ? 0 : undefined, { harmful: harmOf(u, id || (a.k === 'power' ? `power:${a.p}` : a.k === 'scroll' ? `scroll:${a.i}` : a.k)), ...(a.k === 'interact' ? { obj: a.o, how: a.how } : {}) });
    if (no) return no;
  }
  const T = (t: Uid): Unit | null => s.units[t] ?? null;
  if (a.k === 'end') return null;
  if (u.at === 'swallowed') { if (a.k === 'wait') return lack(u, 'wait', apFor(s, u, 'wait')); if (a.k !== 'ability' && a.k !== 'item') return 'Not on the board.'; } else { const b = base(s, u); if (b) return b; }
  const pay = (kind: string, t?: Uid): No => { const n = apFor(s, u, kind, t === undefined ? {} : { tgt: t }); return freeOnce(u, kind, n) ?? lack(u, spentAs(kind), n); };
  switch (a.k) {
    case 'move': return pay('move') ?? moveNo(s, u, a.mode, { act: 1 }) ?? (a.exit ? exitNo : pathNo)(s, u, { mode: a.mode, path: a.path, max: speedOf(s, u, a.mode), act: 1 }, a.exit ?? '');
    case 'shift': return pay('shift') ?? moveNo(s, u, 'shift', { act: 1 }) ?? (a.exit ? exitNo : pathNo)(s, u, { mode: 'shift', path: a.path, max: speedOf(s, u, 'shift'), act: 1 }, a.exit ?? '');
    case 'attack': {
      for (const t of a.t) if (!T(t)) return 'Nobody there.';
      if (a.two) { const p = gear(s, u).weapons[a.w]; if (!p?.versatile || (u.weapons[a.w].hands === 1 && (gear(s, u).hands !== 1 || handsMax(s, u) < 2))) return 'Both hands are not free.'; }
      if (a.sweep) { const all = sweepAll(s, u, a); if (all.length !== a.t.length || a.t.some((t) => !all.includes(t))) return 'Sweep targets every enemy within reach.'; }
      if (a.nat ? !u.nat.includes(a.nat) && !(a.nat === UNARMED && attacksOf(s, u).some((x) => x.nat === UNARMED)) : a.w < 0) return 'No such attack.';
      const no = pay('attack', a.t[0]) ?? attackNo(s, u, a);
      if (no || !a.opts?.length) return no;
      const can = atkOpts(s, u, a).map((o) => o.id), types = profile(s, u, a.w, a.nat, a.how).choice?.map((t) => `type:${t}`) ?? [];
      types.push(...coatOpts(u, a).map((o) => o.id));
      return a.opts.some((o) => !can.includes(o) && !types.includes(o)) ? 'That is not possible with this attack.' : null;
    }
    case 'push': return pay('push', a.t) ?? (T(a.t) ? pushNo(s, u, T(a.t)!) : 'Nobody there.');
    case 'trip': return pay('trip', a.t) ?? (a.ab !== 'STR' && a.ab !== 'DEX' ? 'STR or DEX.' : T(a.t) ? tripNo(s, u, a.w, T(a.t)!) : 'Nobody there.');
    case 'power': return a.by !== undefined && !abilitiesOf(s, u).some((x) => x.path === a.by) ? 'No such ability.' : castDeclNo(s, u, a);
    case 'scroll': { const it = u.items[a.i]; return !it || !isScroll(it.e) ? 'No such scroll.' : castDeclNo(s, u, { p: it.e, item: a.i, sel: a.sel, ...(a.opts ? { opts: a.opts } : {}) }); }
    case 'item': { const it = u.items[a.i], x = it && C.uses.get(it.e); return !it || it.q <= 0 || !x ? 'No such item.' : actNo(g, u, x, a.opts, a.i) ?? selNo(s, u, x.spec.target ?? [], a.sel, actCtx(s, u, x, a.opts, a.i)); }
    case 'ability': {
      const x = C.acts.get(actPath(a.r)), of = holderOf(a.r), y = of >= 0 ? offered(s).find((q) => q.a === x && q.h === of) : undefined;
      if (!x || (of >= 0 ? !y : !abilitiesOf(s, u).includes(x))) return 'No such ability.';
      return (y ? offerNo(s, u, y) : null) ?? actNo(g, u, x, a.opts, undefined, undefined, of) ?? selNo(s, u, x.spec.target ?? [], a.sel, actCtx(s, u, x, a.opts, undefined, of));
    }
    case 'stand': return hasCond(u, 'prone') ? pay('stand') : 'You are not Prone.';
    case 'hide': return pay('hide') ?? hideNo(s, u);
    case 'wait': return pay('wait');
    case 'douse': return hasCond(u, 'burning') ? pay('douse') : 'You are not Burning.';
    case 'spot': return pay('spot', a.t) ?? barred(s, u, 'spot') ?? (T(a.t) ? spotNo(s, u, T(a.t)!) : 'Nobody there.');
    case 'reload': if (a.w < 0) { const n = u.nat[-1 - a.w]; return !n ? 'No such weapon.' : !firedNat(u).includes(n) ? 'It is loaded.' : pay('reload'); } return !u.weapons[a.w] ? 'No such weapon.' : !u.weapons[a.w].spent ? 'It is loaded.' : pay('reload');
    case 'wake': return pay('interact', a.t) ?? barred(s, u, 'interact') ?? (T(a.t) ? wakeNo(s, u, T(a.t)!) : 'Nobody there.');
    case 'bandage': return pay('interact', a.t) ?? (T(a.t) ? bandageNo(s, u, T(a.t)!, a.i) : 'Nobody there.');
    case 'interact': { const o = s.objs.find((x) => x.id === a.o), no = interactNo(g, u, o, a.how); return no ?? selNo(s, u, C.acts.get(a.how)!.spec.target ?? [], a.sel ?? [], objCtx(s, u, o!, C.acts.get(a.how)!)); }
    case 'gear': { if (u.kind !== 'hero') return 'Only Heroes change what they hold.'; const h: Hands = {}; for (const k of ['main', 'off', 'both'] as const) if (a[k] !== undefined) h[k] = a[k]; return holdNo(s, u, h) ?? (JSON.stringify(h) === JSON.stringify(handsOf(u)) ? 'You already hold that.' : s.rules.freeGear ? null : pay('interact')); }
    case 'drop': return u.items[a.i]?.slot === 'main' || u.items[a.i]?.slot === 'off' || u.items[a.i]?.slot === 'both' ? null : 'You do not hold that.';
    default: return 'That is not an action.';
  }
}
/** Why an answer is not legal, or null. `step` refuses everything that this refuses. */
export function check(s: State, d: Decision): No {
  const q = s.ask;
  if (!q) return 'Nothing is being asked.';
  if (d.n !== q.n) return 'That answers an older question.';
  const said = d.pick;
  if (said) {
    if (new Set(said).size !== said.length) return 'Each option once.';
    for (const p of said) { const o = q.options.find((x) => x.id === p); if (!o) return 'No such option.'; if (o.no) return o.no; }
    const free = said.length === 1 && said[0] === 'no';
    if (q.domain && !free) return 'An action is needed.';
    if (!free && (said.length < (q.min ?? 1) || said.length > (q.max ?? 1))) return `Choose ${q.min === q.max ? q.min : `${q.min} to ${q.max}`}.`;
    return null;
  }
  const a = d.act;
  if (!a || !q.domain) return 'Choose one of the options.';
  const u = s.units[q.u];
  if (q.domain === 'act') return a.k === 'sel' ? 'An action is needed.' : a.k === 'end' ? (q.ctx.end || helpless(s, u) ? null : 'Spend at least 1 AP first. Wait is enough.') : actionNo(s, q.u, a);
  if (q.domain === 'sel') return a.k !== 'sel' ? 'Choose the targets.' : selNo(s, u, q.ctx.specs, a.sel, q.ctx.c);
  if (a.k !== 'move' && a.k !== 'shift') return 'Choose a path.';
  return pathNo(s, u, { ...(q.ctx as PathArgs), path: a.path });
}

/* ------------------------------------------------------ answers for anyone */

/** One legal set of choices, picked by `pick(n)`, a number from 0 to n - 1. Null when there is none. */
export function someSel(s: State, u: Unit, specs: TargetSpec[], c: Ctx, pick: (n: number) => number, sels: Sel[] = []): Sel[] | null {
  const i = sels.length;
  if (i >= specs.length) return sels;
  const t = specs[i], max = maxOf(s, t, c), min = minOf(s, t, c, i, sels);
  const from = <T>(l: T[], f: (x: T) => Sel): Sel[] | null => {
    const q = l.slice();
    for (let n = 0; q.length && n < 12; n++) { const x = q.splice(pick(q.length), 1)[0], r = someSel(s, u, specs, c, pick, [...sels, f(x)]); if (r) return r; }
    return null;
  };
  switch (t.t) {
    case 'self': return someSel(s, u, specs, c, pick, [...sels, {}]);
    case 'unit': {
      const l = unitChoices(s, u, t, c, sels);
      if (!l.length) return min > 0 ? null : someSel(s, u, specs, c, pick, [...sels, { u: [] }]);
      if (tied(specs, i)) return from(l, (x) => ({ u: [x] }));
      const out: Uid[] = [];
      let more = l;
      while (out.length < max && more.length) { out.push(more[pick(more.length)]); more = (t.together ?? t.chain) === undefined ? more.filter((x) => !out.includes(x)) : unitChoices(s, u, t, c, sels, out).filter((x) => !out.includes(x)); }
      return someSel(s, u, specs, c, pick, [...sels, { u: out }]);
    }
    case 'point': case 'square': case 'feature': return from(squareChoices(s, u, t, c, sels), (q) => ({ sq: [q] }));
    case 'area': {
      const sh = shapeOf(s, t, c)!;
      if ('aura' in sh) return someSel(s, u, specs, c, pick, [...sels, {}]);
      const l = selfOrigin(t, sh) ? [u.sq] : squareChoices(s, u, t, c, sels);
      return from(l, (q) => { if (!needsDir(sh)) return { at: q }; const ds = dirChoices(s, q, sh, { u, t, c, chosen: sels }); return { at: q, dir: ds[pick(ds.length)] }; });
    }
    case 'object': return from(objectChoices(s, u, t, c), (o) => ({ o: [o] }));
    case 'item': return from(itemChoices(s, u, t, c), (o) => ({ o: [o] }));
  }
}
/** Where a question about a path lets its combatant go: `moves` with the limits of the rule that asks. A square that the rule refuses as the end has no cost here. */
export function askMoves(s: State, q: Ask): MoveMap {
  const u = s.units[q.u], x = q.ctx as PathArgs, max = x.max ?? speedOf(s, u, x.mode), r = reach(known(s, u), occFor(s, u), moverOf(s, u, x.mode, { ...x, speed: max }), max), cost = new Int16Array(s.map.w * s.map.h).fill(-1);
  for (const to of r.order) if (to === u.sq || (!goalNo(s, u, x, to) && !EXITS.heldNo(s, u, to))) cost[to] = r.cost[to];
  return { mode: x.mode as MoveMap['mode'], max, cost };
}
/** The cheapest path that answers such a question, by way of the squares in `via`, or null. */
export function askPath(s: State, q: Ask, to: Sq, via: Sq[] = []): PathInfo | null {
  const u = s.units[q.u], x = q.ctx as PathArgs, max = x.max ?? speedOf(s, u, x.mode), m = moverOf(s, u, x.mode, { ...x, speed: max }), steps: PathStep[] = [];
  let left = max, at = u.sq;
  for (const y of [...via, to]) {
    if (y === at) continue;
    const r = reach(known(s, u), occFor(s, u), { ...m, sq: at }, left), p = pathTo(r, y);
    if (!p) return null;
    steps.push(...p); left -= r.cost[y]; at = y;
  }
  return !steps.length || pathNo(s, u, { ...x, path: steps }) ? null : pathInfo(s, u, x.mode, steps, max, x);
}
/** Any legal path for a question about one, or null. */
export function somePath(s: State, u: Unit, x: Record<string, any>, pick: (n: number) => number): PathStep[] | null {
  const m = moverOf(s, u, x.mode, { ...x, speed: x.max }), r = reach(known(s, u), occFor(s, u), m, x.max);
  const l = r.order.filter((q) => q !== u.sq && !goalNo(s, u, x, q));
  return l.length ? pathTo(r, l[pick(l.length)]) : null;
}
/** A safe answer: decline what can be declined, otherwise the first legal choice, and end the activation when that is allowed. */
export function fallback(s: State, q: Ask, pick: (n: number) => number = () => 0): Decision {
  const u = s.units[q.u], no = q.options.find((o) => o.id === 'no' && !o.no);
  if (q.domain === 'act') return { n: q.n, act: q.ctx.end || helpless(s, u) ? { k: 'end' } : { k: 'wait' } };
  if (no) return { n: q.n, pick: ['no'] };
  if (q.domain === 'sel') return { n: q.n, act: { k: 'sel', sel: someSel(s, u, q.ctx.specs, q.ctx.c, pick) ?? [] } };
  if (q.domain === 'path') return { n: q.n, act: { k: q.ctx.mode === 'shift' ? 'shift' : 'move', mode: q.ctx.mode === 'shift' ? 'walk' : q.ctx.mode, path: somePath(s, u, q.ctx, pick) ?? [] } as ActionDecl };
  const l = q.options.filter((o) => !o.no).slice(), out: string[] = [];
  while (out.length < (q.min ?? 1) && l.length) out.push(l.splice(pick(l.length), 1)[0].id);
  return { n: q.n, pick: out };
}
export { engaged, selHits, wakesBy, abilityMod };
export type { Choice, Hands };
