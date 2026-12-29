// Everything that changes where a combatant stands: Moves, Shifts, Climbs, Jumps, forced movement, falls, and teleports (4.4, 2.9),
// and what follows from it: Reflex Attacks, hazards, slipping, waking, and losing Hidden.
import { REVEAL } from './attack.ts';
import { defOps, take, type G } from './core.ts';
import { closeSrc, ctx, anyReact, ectx, endSrc, NOISE, openSrc, type CheckResult } from './flow.ts';
import { adjacent, bands, bandsFlat, bottomless, canPlace, cellsOf, DIR_NAMES, dirOf, distHalf, DX, DY, slipSq, stance, fallLoss, fallPlaces, forcedRun, forcedRuns, forcedStep, forcedWays, grid, inMelee, inPit, isFree, level, near2, nearestPlaces, overlaps, sunk, NO_TOP, resizePlaces, stepSq, terrKeyOf, unitsIn, unknown, type Grid, type Forced, type ForcedRun, type Spot } from './geom.ts';
import { cloneState } from './clone.ts';
import { roughNear, farOff, held, jumpFail, landOf, moverFor, reach, verifyPath, type Land, type Mover, type StepInfo, type Tether } from './path.ts';
import { C, MOVES } from './content.ts';
import type { CMod, CTrig } from './content.ts';
import { bodyOf, PLACE, placeAt, sqOf } from './place.ts';
import { auraHas, aurasWith, anyHas, asks, best, curbedBy, flag, hasCond, ignores, hooks, ledger, minds, mods, amount, objEntries, objOf, spend, spentTrig, sum, tidy, touch, zoneEntries, type Applied, type Entry } from './query.ts';
import { adj, brighten, cells, dist, distTo, feet, G2, inMeleeAt, known, losToSq, moved, objCells, occBut, occFor, on, perch, revealed, surface, tagsUnder, unseen, view, zoneCells } from './space.ts';
import { terms } from './roll.ts';
import { AUTO, PATHS, spotOf, TELE } from './target.ts';
import { parsePlace } from './who.ts';
import { clings, addCond, FORCE, attacksOf, canReact, cond, cut, detach, endCond, freeAp, helpless, hideDistance, human, inWater, isEnemy, ko, reachOf, shake, SIZE, sizeNow, speed, steered, swimming } from './unit.ts';
import { CAUSE, T_COVER, TAG, type Choice, type GroupState, type Half, type PathStep, type SizeCode, type Sq, type Src, type State, type TerrainPatch, type Uid, type Unit, type Zone } from './types.ts';

/* --------------------------------------------------------------- the mover */

export type Mode = 'walk' | 'shift' | 'fly' | 'swim' | 'burrow';
export interface MoveOpts {
  through?: boolean; speed?: Half; careful?: boolean; climb?: boolean;
  /** Looks for a route as if the zones to avoid were closed (`barred` with type 'avoid', R-128). */
  wary?: boolean;
  /** The Move or the Shift action itself: e('act') for the rules that speak of it alone. */
  act?: 1;
  /** Only for the place where the combatant stands: `landsOf` asks so. */
  flat?: 1;
  /** A rule grants the movement: e('granted'). `by` is who made that rule, or -1. */
  granted?: 1; by?: Uid;
  /** A Monster's AI Step or Special Ability directs it: e('ability'), beside e('act') or e('granted'). Their normal movement has e('act') alone (4397, 7790). */
  ability?: 1;
  /** Never beside an enemy (6070, 6236). */
  clear?: boolean;
  /** Every step ends nearer to `toward`, or farther from `away` (R-142), and not only the last one. */
  steps?: boolean; toward?: Uid; away?: Uid;
  /** What this movement has used up of its two allowances (`waive`): natural and weather-made terrain, and any. */
  waived?: [Half, Half];
  /** Where the movement began, once it is under way: for whoever may not end one nearer to somebody (RC532 4573). */
  was?: Sq;
  /** Whom this movement has found in their hiding place (1892). */
  found?: Uid[];
}
/** What a rule about movement can ask of it. */
const factsOf = (mode: Mode, o: MoveOpts): Record<string, any> => ({ how: mode, ...(o.act ? { act: 1 } : {}), ...(o.granted ? { granted: 1 } : {}), ...(o.ability ? { ability: 1 } : {}) });
const byOf = (o: MoveOpts): { by?: Uid; tgt?: Uid } => (o.by !== undefined && o.by >= 0 ? { by: o.by, tgt: o.by } : {});
/** Causes that `ignoreTerrain` takes by name: whose Difficult Terrain costs nothing more, and whose Slippery Terrain asks for no Check (2442, 7743). */
const EASY: Record<string, number> = { weather: CAUSE.weather, rain: CAUSE.rain, wind: CAUSE.wind, shallow: CAUSE.water, web: CAUSE.web }, GRIP: Record<string, number> = { rain: CAUSE.rain, wind: CAUSE.wind, shallow: CAUSE.water, water: CAUSE.water, ...Object.fromEntries(Object.entries(CAUSE).map(([k, n]) => [`slippery-${k}`, n])) };


/** What a combatant's rules do to its movement, for path.ts. */
export function moverOf(s: State, u: Unit, mode: Mode = 'walk', o: MoveOpts = {}): Mover {
  const e = factsOf(mode, o), m: Partial<Mover> = { mode };
  const has = (k: string): boolean => flag(s, 'custom', u.id, { e: { k, how: mode } });
  const num = (k: string): number => { let n = 0; for (const x of mods(s, 'custom', u.id, { e: { k, how: mode } })) n = Math.max(n, amount(x)); return n; };
  for (const x of mods(s, 'moveThrough', u.id, { e })) switch (x.m.raw) { case 'all': m.phase = 'all'; break; case 'thin': m.phase ??= 'thin'; m.noDifficult = true; break; default: m.through = true; }
  let calm = false;
  for (const x of mods(s, 'ignoreTerrain', u.id, { e })) if (typeof x.m.raw !== 'string') m.noDifficult = true; else for (const k of x.m.raw.split(' ')) {
    if (k in EASY) m.easy = (m.easy ?? 0) | EASY[k];
    if (k in GRIP) m.grip = (m.grip ?? 0) | GRIP[k];
    switch (k) { case 'all': m.noDifficult = true; break; case 'natural': m.noNatural = true; break; case 'ice': m.iceGlide = true; break; case 'water': m.water = true; break; case 'shallow': m.wade = true; break; case 'slippery': m.noSlip = true; break; case 'wind': case 'weather': calm = true; }
  }
  if (mode !== 'fly' && anyHas(s, 'allDifficult') && flag(s, 'allDifficult', u.id, { e })) m.rough = true;
  if (best(s, 'swim', u.id, 'max') !== null) m.water = true;
  if (flag(s, 'ignoreHazard', u.id, { e })) m.noDanger = true;
  if (flag(s, 'noTerrainCheck', u.id, { e }) || u.kind === 'monster') m.noCheck = true;
  for (const x of mods(s, 'climbFree', u.id, { e })) { if (x.en.z !== undefined) continue; const k = CLIMB[String(x.m.raw ?? 'cheap')]; if (k & 1) m.climbCheap = true; if (k & 2) m.climbSure = true; if (k & 4) m.climbAny = true; }
  if (anyHas(s, 'climbFree')) { const l = lines(s, u, e); if (l.length) m.free = l; }
  if (mode === 'walk' && has('cling')) { m.crawls = true; if (clings(s, u)) m.cling = u.z; }
  if (best(s, 'climb', u.id, 'max') !== null) { m.climbCheap = true; m.climbSure = true; m.climbAny = true; }
  if (flag(s, 'noJump', u.id, { e })) m.noJump = true;
  if (flag(s, 'noClimb', u.id, { e })) m.noClimb = true;
  const jf = best(s, 'jumpFree', u.id, 'max'); if (jf) m.jumpFree = jf * 2;
  const leap = num('leap'); if (leap) m.leap = leap * 2;
  const rise = num('jumpRise'); if (rise) m.jumpRise = Math.max(1, rise);
  if (has('hover')) m.hover = true;
  if (!calm && !m.noDifficult && has('windy')) m.windy = true;
  if (has('glide')) m.glide = true;
  if (has('aloneMove')) m.alone = true;
  if (anyHas(s, 'waive')) {
    let a = 0, b = 0;
    // "The first 1"" of two rules is the same inch, so the longest counts, and it is worked out for each way of counting (2474, 2920, 4695).
    for (const x of mods(s, 'waive', u.id, { e })) {
      const t = x.m.type ?? '', soft = t.includes('natural');
      if (!t.includes('act') && (mode === 'shift' || !o.act)) continue;
      const left = amount(x) * 2 - (t.includes('act') ? u.used[soft ? 'act:waive' : 'act:waiveAny'] ?? 0 : o.waived?.[soft ? 0 : 1] ?? 0);
      if (soft) a = Math.max(a, left); else b = Math.max(b, left);
    }
    if (a > 0) m.waive = a;
    if (b > 0) m.waiveAny = b;
  }
  if (o.through) m.through = true;
  if (o.careful) m.careful = true;
  if (o.found) m.found = o.found;
  if (u.used['act:slip'] && !m.noSlip) m.noSlip = m.slid = true;
  const tethers: Tether[] = [];
  const f = cond(u, 'frightened');
  if (f?.of !== undefined && f.of >= 0) { const x = s.units[f.of]; if (on(x)) tethers.push({ sq: x.sq, sz: x.sz, hold: 'away', when: sees(s, u, x) }); }
  for (const x of mods(s, 'custom', u.id, { e: { k: 'tether' } })) { const t = s.units[amount(x)]; if (t && t.id !== u.id && on(t)) tethers.push({ sq: t.sq, sz: t.sz, hold: 'near' }); }
  if (anyHas(s, 'shun')) for (const t of s.units) if (t.id !== u.id && on(t) ) for (const x of mods(s, 'shun', u.id, { tgt: t.id, by: t.id, e })) tethers.push({ sq: t.sq, sz: t.sz, ...(x.m.raw === 'end' ? { hold: 'end', r: distHalf(s.map.w, t.sq, t.sz, o.was ?? u.sq, u.sz) } : { hold: 'away' }) });
  if (anyHas(s, 'leash')) for (const x of mods(s, 'leash', u.id, { e })) { const t = post(s, u, x); if (t) tethers.push({ ...t, hold: 'within', r: amount(x) * 2 }); }
  if (o.steps) for (const [t, hold] of [[o.toward, 'nearer'], [o.away, 'farther']] as const) if (t !== undefined && t >= 0) { const x = bodyOf(s, t); if (x.sq >= 0) tethers.push({ sq: x.sq, sz: x.sz, hold }); }
  if (tethers.length) m.tethers = tethers;
  const hot = hotCells(s, u), shut: Sq[] = [], brink: Sq[] = [], haze: Sq[] = [];
  if (anyHas(s, 'barred')) shut.push(...barred(s, u, e, o.wary ? shut : hot, brink, haze));
  if (o.clear) for (const t of s.units) if (on(t) && t.hp > 0 && isEnemy(s, u, t)) shut.push(...ring(s, t));
  if (shut.length) m.shut = shut;
  // A Monster goes round what a rule makes a hazard to it, where another way is as short (7698).
  if (u.side === 2) hot.push(...brink);
  if (hot.length) m.hot = hot;
  if (brink.length) m.brink = brink;
  if (haze.length) m.haze = haze;
  const all = moverFor(s, u, { speed: o.speed ?? speedOf(s, u, mode), ...m, prone: hasCond(u, 'prone') });
  if (mode !== 'fly' && !o.flat && (anyHas(s, 'allDifficult') || anyHas(s, 'ignoreTerrain') || anyHas(s, 'waive'))) { const l = landsOf(s, u, mode, o, all); if (l) all.lands = l; }
  return all;
}
/** Would the mover have LOS to somebody from this square, on the ground there or at the height at which it flies (1884)? */
function sees(s: State, u: Unit, x: Unit): (at: Sq) => boolean {
  const known = new Map<Sq, boolean>(), up = u.z > surface(s, u);
  return (at) => { let k = known.get(at); if (k === undefined) known.set(at, (k = view(s, { ...u, sq: at, z: up ? u.z : levelAt(s, at, u) }, x).ok)); return k; };
}
/** Half inches of one Move, or the standard 1" of a Shift. */
export const speedOf = (s: State, u: Unit, mode: Mode): Half => (mode === 'shift' ? shiftOf(s, u) : speed(s, u, mode));
/** Distance of the universal Shift action (Tumble makes it 2"). */
export const shiftOf = (s: State, u: Unit): Half => { let n = 1; for (const x of mods(s, 'custom', u.id, { e: { k: 'shiftAction' } })) n = Math.max(n, amount(x)); return n * 2; };

/**
 * The ground as it is to this combatant from place to place, when the Aura of somebody else changes it and covers only a part of the board:
 * all terrain is Difficult Terrain near one (10337, 10482), natural terrain is easy near another (5084), and the first 1" of it costs nothing more beside a Trailblazer (2920).
 */
function landsOf(s: State, u: Unit, mode: Mode, o: MoveOpts, all: Mover): Mover['lands'] {
  const other = (q: 'allDifficult' | 'ignoreTerrain' | 'waive'): ReturnType<typeof aurasWith> => aurasWith(s, q).filter((a) => a.en.u !== u.id);
  const l = [...other('allDifficult'), ...other('ignoreTerrain')], w1 = other('waive');
  if (!on(u) || !(l.length || w1.length)) return undefined;
  if (!l.length) return besideRanger(s, u, w1, all, o, mode);
  l.push(...w1);
  const { w, h } = s.map, at = new Uint8Array(w * h), side = Math.max(1, u.sz), mask = new Map<number, number>();
  const seen = l.slice(0, 15).map((a) => {
    // Only the places near the source are asked about.
    const r = Number(a.a.r({ s, self: u.id, tgt: u.id, by: a.en.u, own: a.en.u >= 0 ? a.en.u : a.en.own, it: -1, src: null, v: a.en.inst?.v } as never)), c = a.en.u >= 0 ? s.units[a.en.u].sq : s.objs.find((x) => x.id === a.en.o)?.sq ?? -1;
    return Number.isFinite(r) && c >= 0 ? { a, x: c % w, y: (c / w) | 0, r: Math.ceil(r) + 5 } : { a, x: 0, y: 0, r: w + h };
  });
  const bits = new Int32Array(w * h);
  seen.forEach((q, i) => { for (let y = Math.max(0, q.y - q.r); y <= Math.min(h - side, q.y + q.r); y++) for (let x = Math.max(0, q.x - q.r); x <= Math.min(w - side, q.x + q.r); x++) {
    const sq = y * w + x, v = { ...u, sq, z: levelAt(s, sq, u) };
    if (!auraHas(s, { aura: q.a.a, en: q.a.en }, v)) continue;
    // An Aura may ask for more than to be in it: that of a Trailblazer is for whoever is adjacent (2920). So the two places are told apart.
    bits[sq] |= 1 << i;
    if (q.a.en.u >= 0 && adj(s, v, s.units[q.a.en.u])) bits[sq] |= 1 << (i + 15);
  } });
  for (let q = 0; q < bits.length; q++) if (!mask.has(bits[q])) mask.set(bits[q], q);
  if (mask.size < 2) return undefined;
  const kinds: Land[] = [], place = new Map<number, number>();
  for (const [b, q] of mask) {
    const c = cloneState(s), v = c.units[u.id];
    v.sq = q; v.z = levelAt(c, q, v); touch(c); moved(c);
    const k = landOf(moverOf(c, v, mode, { ...o, flat: 1 })), n = kinds.findIndex((x) => JSON.stringify(x) === JSON.stringify(k));
    place.set(b, n < 0 ? kinds.push(k) - 1 : n);
  }
  if (kinds.length < 2) return undefined;
  for (let q = 0; q < bits.length; q++) at[q] = place.get(bits[q])!;
  const hard = (k: Land): string => JSON.stringify({ ...k, waive: 0, waiveAny: 0 });
  return { at, kinds, ...(kinds.every((k) => hard(k) === hard(kinds[0])) ? { soft: true } : {}) };
}
/** The same where nothing but a Trailblazer is about (2920). Only one number differs, and only beside them, so no copy of the battle is needed to ask. */
function besideRanger(s: State, u: Unit, l: ReturnType<typeof aurasWith>, all: Mover, o: MoveOpts, mode: Mode): Mover['lands'] {
  // Whoever stands too far away to end a step beside them, and whoever has no such ground near, has nothing to waive.
  const far = Math.max(all.speed, o.speed ?? 0, speedOf(s, u, mode)), near = l.filter((a) => a.en.u >= 0 && dist(s, u, s.units[a.en.u]) <= far + 4);
  if (!near.length || !roughNear(G2(s), all, far)) return undefined;
  const e = { ...factsOf(mode, o) }, { w, h } = s.map, side = Math.max(1, u.sz), own = { a: 0, b: 0 };
  const left = (x: Applied): [boolean, Half] | null => {
    const t = x.m.type ?? '', soft = t.includes('natural');
    if (!t.includes('act') && (mode === 'shift' || !o.act)) return null;
    return [soft, Math.max(0, amount(x) * 2 - (t.includes('act') ? u.used[soft ? 'act:waive' : 'act:waiveAny'] ?? 0 : o.waived?.[soft ? 0 : 1] ?? 0))];
  };
  for (const x of mods(s, 'waive', u.id, { e })) { if (near.some((a) => a.en.u === x.en.u)) continue; const y = left(x); if (y) { if (y[0]) own.a = Math.max(own.a, y[1]); else own.b = Math.max(own.b, y[1]); } }
  const plain = { ...landOf(all), waive: own.a, waiveAny: own.b }, kinds: Land[] = [plain], at = new Uint8Array(w * h);
  for (const a of near) {
    const r = s.units[a.en.u], c = { s, self: u.id, tgt: u.id, by: r.id, own: r.id, it: -1, src: null, v: a.en.inst?.v, e } as unknown as Applied['c'], k = { ...plain };
    for (const m of a.a.rule.mods.waive!) { const y = left({ m, en: a.en, c }); if (y) { if (y[0]) k.waive = Math.max(k.waive, y[1]); else k.waiveAny = Math.max(k.waiveAny, y[1]); } }
    if (k.waive === plain.waive && k.waiveAny === plain.waiveAny) continue;
    const n = kinds.push(k) - 1, x0 = r.sq % w, y0 = (r.sq / w) | 0;
    for (let y = Math.max(0, y0 - side); y <= Math.min(h - side, y0 + Math.max(1, r.sz)); y++) for (let x = Math.max(0, x0 - side); x <= Math.min(w - side, x0 + Math.max(1, r.sz)); x++) {
      const sq = y * w + x, v = { ...u, sq, z: levelAt(s, sq, u) };
      if (adj(s, v, r) && auraHas(s, { aura: a.a, en: a.en }, v) && k.waive >= kinds[at[sq]].waive) at[sq] = n;
    }
  }
  return kinds.length > 1 ? { at, kinds, soft: true } : undefined;
}
/** Would this trigger of an area, or of an object, do something to them if they entered now (R-331), or with `air` if they flew through (R-334)? What answers once each round, or once in all, and has answered, does nothing more. */
function meets(s: State, en: Entry, u: Unit, t: CTrig, e: Record<string, any>, air = false): boolean {
  if (air && t.ground) return false;
  if (!minds(s, t.who, en.own, u)) return false;
  const c = { s, self: u.id, tgt: en.own, by: en.own, own: en.own, it: u.id, src: null, v: en.inst?.v, e: { ...e, kind: air ? 'fly' : 'ask', ask: 1 }, ...(en.o === undefined ? {} : { names: { obj: en.o } }) };
  return !(t.once && spentTrig(s, ledger(t.once, t.led, t.uses, en, u.id, c), null, t.path)) && (!t.if || !!t.if(c)) && (t.ground || !t.harm || !!t.harm(c));
}
/** A wall that can be touched, with the squares from which somebody touches it. */
function touching(s: State, u: Unit, cs: Sq[]): Sq[] {
  const { w, h } = s.map, g = G2(s), out = new Set(cs);
  for (const c of cs) for (let y = Math.max(0, ((c / w) | 0) - 1); y <= Math.min(h - 1, ((c / w) | 0) + 1); y++) for (let x = Math.max(0, (c % w) - 1); x <= Math.min(w - 1, (c % w) + 1); x++) { const q = y * w + x; if (!out.has(q) && inMelee(g, q, 1, levelAt(s, q, u), c, 1, g.elev[c], 1)) out.add(q); }
  return [...out];
}
/** Zones whose rule keeps a combatant out (4965, 5114). Its `if` is asked about whoever would enter. What is only to be avoided goes to `avoid`, and what is a hazard to them to `brink`, and to `haze` if it harms a flier on the way too. Someone inside may move about in it. */
function barred(s: State, u: Unit, e: Record<string, any>, avoid: Sq[], brink: Sq[], haze: Sq[]): Sq[] {
  const fly = e.how === 'fly', out: Sq[] = [];
  for (const en of zoneEntries(s)) for (const x of en.r.mods.barred ?? []) {
    const z = s.zones[en.z!];
    // What has `hazard: true` is in `hotCells` already.
    const marked = x.type === 'hazard' && z.hazard && !z.trap, through = fly && x.type === 'hazard' && (x.by ? x.by.some((t) => !t.within && meets(s, en, u, t, e, true)) : !!x.air);
    if (marked && !through) continue;
    if (x.by ? !x.by.some((t) => (t.ground || !t.within) && meets(s, en, u, t, e)) : x.if && !x.if({ s, self: u.id, tgt: z.own, by: z.own, own: z.own, it: -1, src: null, v: z.v, e })) continue;
    const cs = z.rim ? touching(s, u, zoneCells(s, z)) : zoneCells(s, z), mine = on(u) ? cells(s, u) : [];
    if (cs.some((c) => mine.includes(c))) continue;
    if (through) haze.push(...cs);
    if (!marked) (x.type === 'hazard' ? brink : x.type === 'avoid' ? avoid : out).push(...cs);
  }
  for (const en of objEntries(s)) for (const x of en.r.mods.barred ?? []) if (x.type === 'hazard') trapped(s, en, x, u, e, brink, haze);
  // A rule of the whole battle names the squares itself.
  for (const x of mods(s, 'barred', u.id, { e })) if (x.m.cells) { const cs = x.m.cells(x.c) as unknown as Sq[]; if (!on(u) || !cells(s, u).some((q) => cs.includes(q))) { brink.push(...cs); if (fly && x.m.air) haze.push(...cs); } }
  return out;
}
/** The ground on which the marker of a trap does something to them (R-331): its own squares, or those within the distance that its trigger names. Where every step sets it off (`inside`), it is one for somebody who stands there already too. */
function trapped(s: State, en: Entry, x: CMod, u: Unit, e: Record<string, any>, brink: Sq[], haze: Sq[]): void {
  const fly = e.how === 'fly', at = objCells(objOf(s, en.o!)!), { w, h } = s.map, c = { s, self: u.id, tgt: en.own, by: en.own, own: en.own, it: -1, src: null, v: en.inst?.v, e, names: { obj: en.o } };
  const add = (r: number, inside: boolean, air: boolean): void => {
    const cs = new Set(at), k = Math.floor(r);
    if (r > 0) for (const a of at) for (let j = Math.max(0, ((a / w) | 0) - k); j <= Math.min(h - 1, ((a / w) | 0) + k); j++) for (let i = Math.max(0, (a % w) - k); i <= Math.min(w - 1, (a % w) + k); i++) if (distHalf(w, a, 1, j * w + i, 1) <= near2(r)) cs.add(j * w + i);
    if (inside || !on(u) || !cells(s, u).some((q) => cs.has(q))) { brink.push(...cs); if (air) haze.push(...cs); }
  };
  if (!x.by) { if (!x.if || x.if(c)) add(0, false, fly && !!x.air); } else for (const t of x.by) if (t.within && meets(s, en, u, t, e)) add(Number(t.within(c)), !!t.spec.inside || t.at === 'moveStep', fly && meets(s, en, u, t, e, true));
}
/** The words of `climbFree`, as the bits of Mover.free. */
const CLIMB: Record<string, number> = { cheap: 1, sure: 2, any: 4, all: 7 };
/** Zones that make a Climb within them easier, such as an anchored Rope (4659). Each Climb is judged for itself, so it does not matter where the Move starts. */
function lines(s: State, u: Unit, e: Record<string, any>): Mover['free'] {
  const out: Mover['free'] = [];
  for (const en of zoneEntries(s)) for (const x of en.r.mods.climbFree ?? []) {
    const z = s.zones[en.z!];
    if (!x.if || x.if({ s, self: u.id, tgt: z.own, by: z.own, own: z.own, it: -1, src: null, v: z.v, e })) out.push({ cells: zoneCells(s, z), k: CLIMB[String(x.raw ?? 'cheap')] });
  }
  return out;
}
/** The squares of somebody and every square beside them. */
function ring(s: State, t: Unit): Sq[] {
  const { w, h } = s.map, n = cellsOf(w, t.sq, t.sz).length, k = Math.round(Math.sqrt(n)), x = t.sq % w, y = (t.sq / w) | 0, out: Sq[] = [];
  for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + k); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + k); i++) out.push(j * w + i);
  return out;
}
/** What a `leash` is tied to, or null when it is gone. */
function post(s: State, u: Unit, x: Applied): Spot | null {
  const k = x.m.type, v = k?.startsWith('v:') ? x.en.inst?.v?.[k.slice(2)] : undefined;
  const at = !k ? x.en.own : k.startsWith('v:') ? (v === undefined ? -1 : placeAt(sqOf(v))) : spotOf(parsePlace(k), { ...x.c, self: u.id });
  if (at < 0) return null;
  const t = bodyOf(s, at);
  return t.id === u.id || t.sq < 0 || (at < PLACE && !on(t)) ? null : { sq: t.sq, sz: t.sz };
}
const hotCells = (s: State, u: Unit): Sq[] => { const out: Sq[] = []; for (const z of s.zones) if (z.hazard && !z.trap && z.own !== u.id) out.push(...zoneCells(s, z)); return out; };

/** Does a rule forbid the combatant this movement? One that an ally grants is refused by whoever cannot use it (4345, 4361, 4397). */
const stayed = (s: State, u: Unit, mode: Mode, o: MoveOpts): boolean => {
  const c = { ...byOf(o), e: factsOf(mode, o) };
  return flag(s, 'noMove', u.id, c) || (mode === 'shift' && flag(s, 'noShift', u.id, c)) || (!!o.granted && o.by !== undefined && spurned(s, u, o.by));
};
const spurned = (s: State, u: Unit, by: Uid): boolean => by >= 0 && by !== u.id && s.units[by].side === u.side && flag(s, 'custom', u.id, { by, tgt: by, e: { k: 'noAllyMove' } });
/** Why a combatant may not move this way at all, or null. */
export function moveNo(s: State, u: Unit, mode: Mode, o: MoveOpts = {}): string | null {
  if (!on(u)) return 'You are not on the board.';
  if (hasCond(u, 'immobilized')) return 'You are Immobilized.';
  if (helpless(s, u)) return 'You cannot act.';
  if (stayed(s, u, mode, o)) return 'A rule stops you from moving.';
  if (mode === 'shift') return null;
  if (mode !== 'walk' && best(s, mode, u.id, 'max') === null) return 'You have no such Speed.';
  if (speed(s, u, mode) <= 0) return 'Your Speed is 0".';
  return null;
}
export interface PathArgs extends MoveOpts { mode: Mode; path: PathStep[]; max?: Half; toward?: Uid; away?: Uid }
/** Why a declared path is not legal, or null. */
export function pathNo(s: State, u: Unit, a: PathArgs): string | null {
  if (!a.path.length) return 'Choose where to go.';
  const m = moverOf(s, u, a.mode, { ...a, speed: a.max });
  const r = verifyPath(known(s, u), occFor(s, u), m, a.path, a.max ?? m.speed);
  if (!r.ok) return r.why;
  const end = a.path[a.path.length - 1][0];
  return goalNo(s, u, a, end) ?? EXITS.heldNo(s, u, end);
}
/** Movement that must end closer to, or farther from, someone. */
export function goalNo(s: State, u: Unit, a: { toward?: Uid; away?: Uid }, end: Sq): string | null {
  const far = (t: Uid): number => { const x = bodyOf(s, t); return dist(s, { ...u, sq: end }, x) - dist(s, u, x); };
  if (a.toward !== undefined && a.toward >= 0 && far(a.toward) >= 0) return 'You must end closer.';
  if (a.away !== undefined && a.away >= 0 && far(a.away) <= 0) return 'You must end farther away.';
  return null;
}

/* ---------------------------------------------------------------- arriving */

/** After any change of place: caches, Burning in water (5.9), and Prone in Deep Water (2.9.7). `air`: they fly over it, however low, and enter no water (1325). */
export function arrive(g: G, u: Unit, air = false): void {
  const s = g.s;
  if (u.x?.on && perch(s, u) === null) { const { on: _, ...x } = u.x; u.x = x; }
  moved(s);
  brighten(s);
  if (!on(u)) return;
  if (u.x?.ridden) g.then('tumble', { u: u.id });
  if (u.side !== 2) { const l = ((u.x ??= {}).been ??= []) as Sq[]; if (l.at(-1) !== u.sq) l.push(u.sq); }
  if (!air && hasCond(u, 'burning') && inWater(s, u)) endCond(g, u, 'burning', { why: 'water' });
  if (hasCond(u, 'prone') && swimming(s, u)) endCond(g, u, 'prone', { why: 'swimming' });
}
/** Tells zones, Auras, and other rules that a combatant went through these positions, the first being where it started. */
export function crossed(g: G, u: Unit, trail: Sq[], x: Record<string, any> = {}): void {
  for (const q of trail.slice(1)) ghost(g, u, doubtful(g.s, u.sz, q).filter((z) => !iced(g.s, z)));
  g.fire('leaves', { u: u.id, e: { trail, ...x } });
  g.fire('enters', { u: u.id, e: { trail, ...x } });
}
/** Every party there is, as bits. */
const everybody = (s: State): number => (s.parties[0] ? 1 : 0) | (s.parties[1] ? 2 : 0) || 1;
/** The ice walls of which somebody does not know whether they are solid (11613), and that these squares, or the space between them, touch. The solid one is among them. */
function doubtful(s: State, sz: SizeCode, ...at: Sq[]): Zone[] {
  const all = everybody(s);
  if (!s.patches.some((p) => (p.hid ?? 0) & all)) return [];
  const cs = new Set(boxOf(s.map.w, sz, ...at));
  return s.zones.filter((z) => z.v?.noLos === 3 && ((z.open ?? 0) & all) !== all && z.cells.some((c) => cs.has(c)));
}
/** The patch that makes this wall solid, while somebody does not know of it. */
const iced = (s: State, z: Zone): TerrainPatch | undefined => s.patches.find((p) => p.hid && p.cells.length === z.cells.length && p.cells.every((c) => z.cells.includes(c)));
/** Every square of the box around these positions. */
function boxOf(w: number, sz: SizeCode, ...at: Sq[]): Sq[] {
  const n = Math.max(1, sz) - 1, X = at.map((q) => q % w), Y = at.map((q) => (q / w) | 0), out: Sq[] = [];
  for (let y = Math.min(...Y); y <= Math.max(...Y) + n; y++) for (let x = Math.min(...X); x <= Math.max(...X) + n; x++) out.push(y * w + x);
  return out;
}
/** The ground as it would be with this wall solid, and no other. */
const ifSolid = (s: State, z: Zone): Grid => { const open = unknown(s, 3), ice = s.patches.find((p) => p.hid)!, x = { ...open, patches: [...open.patches, { ...ice, cells: z.cells }] }; return grid({ ...x, terrKey: terrKeyOf(x) }); };
/**
 * Something is tried here, and everybody sees how it ends. `how` tells the outcome on a ground. Each wall that would make another outcome if it were solid is
 * found by that: the solid one stands there, and an Illusory one does not (11613). A wall that makes no difference stays what it is to them. True when it was the solid one.
 */
function tried(g: G, u: Unit, at: Sq[], how: (gr: Grid) => string | number | boolean): boolean {
  const s = g.s, l = doubtful(s, u.sz, ...at), all = everybody(s), cs = new Set(boxOf(s.map.w, u.sz, ...at));
  // Hidden terrain of any other kind is found in the same way.
  const other = s.patches.filter((p) => (p.hid ?? 0) & all && p.cells.some((c) => cs.has(c)) && !l.some((z) => iced(s, z) === p));
  if (!l.length && !other.length) return false;
  const open = unknown(s, 3), base = how(grid(open)), found = l.filter((z) => how(ifSolid(s, z)) !== base);
  const real = [...found.map((z) => iced(s, z)).filter((p) => p !== undefined), ...other.filter((p) => { const x = { ...open, patches: [...open.patches, p] }; return how(grid({ ...x, terrKey: terrKeyOf(x) })) !== base; })];
  ghost(g, u, found.filter((z) => !iced(s, z)));
  for (const p of real) unveil(g, p.id, 3, u.id, true);
  return real.length > 0;
}
function ghost(g: G, u: Unit, l: readonly Zone[]): void {
  for (const z of l) { z.open = 3; g.emit('note', { k: 'text', u: u.id, text: `${z.name} is Illusory: ${u.name} finds no ice there.`, found: 1 }); }
}
/** These parties know of a piece of hidden terrain from now on. */
export function unveil(g: G, id: number, bits: number, by: Uid, ran = false): void {
  const s = g.s, p = s.patches.find((x) => x.id === id)!, left = (p.hid ?? 0) & ~bits, open = (p.hid ?? 0) & bits;
  if (!open) return;
  s.patches = s.patches.map((x) => { if (x !== p) return x; const { hid: _, ...y } = x; return left ? { ...y, hid: left } : y; });
  touch(s); moved(s);
  for (const side of [0, 1] as const) if (open >> side & 1) g.emit('terrain', { cells: p.cells, name: p.name ?? 'Terrain', type: p.type, u: by, only: side, found: 1, ...(ran ? { ran: 1 } : {}) });
}
/** Someone who stands on nothing: a flight that ended, a bridge that is gone (4.4.10). */
/** Whoever is over a pit that nobody can stand in (13052) is in the air as well, unless they are falling into it at this moment. */
export const unsupported = (s: State, u: Unit): boolean => on(u) && (u.z > surface(s, u) || (bottomless(G2(s), u.sq, u.sz) && !s.stack.some((f) => f.op === 'fall' && f.v.u === u.id))) && !clings(s, u) && !flag(s, 'custom', u.id, { e: { k: 'hover' } });

/**
 * 5.9 and 4.4: Hidden ends when a loss condition holds after something has finished. A Reaction may finish in the middle of somebody else's movement: what is
 * true only there reveals nobody, so the check waits for the end of that movement (1916). From step 11 on the frame `move` is over.
 */
REVEAL.check = (g) => {
  brighten(g.s);
  const way = g.s.stack.filter((f) => f.op === 'move' && f.step < 11).map((f) => f.v.u as Uid);
  for (const u of g.s.units) if (u.at === 'in' && hasCond(u, 'hidden') && !way.some((x) => x !== u.id)) { const why = revealed(g.s, u); if (why) endCond(g, u, 'hidden', { why }); }
};

/** A new movement, forced movement, fall, or teleport: every Dangerous area may hurt once more (905, 1355, R-330). */
const fresh = (u: Unit): void => { for (const k in u.used) if (k.startsWith('mv:')) delete u.used[k]; };

/* ------------------------------------------------------------------ waking */


/** Nobody of this Group is on the battlefield but what is inert: terrain, which no trigger wakes until its own rule animates it (14126, R-340). */
export const dormant = (s: State, gr: GroupState): boolean => { const l = gr.units.map((i) => s.units[i]).filter(on); return l.length > 0 && l.every((u) => !!u.still); };
export function wakeGroup(g: G, n: number, why: string, by: Uid = -1): boolean {
  const s = g.s, gr = s.groups[n - 1];
  if (!gr || gr.awake || dormant(s, gr)) return false;
  gr.awake = true;
  g.emit('wake', { g: n, why, by, units: gr.units.filter((x) => s.units[x].at === 'in') });
  g.fire('woke', { u: gr.units.find((x) => s.units[x].at === 'in') ?? -1, by, e: { n, kind: why } });
  return true;
}
/**
 * What the `noWake` rules of a Monster say about a trigger of 9.4 ('near', 'seen', 'noise', or 'damaged'): 0 when it wakes them, 7 when it does not
 * ("become Awake only as described below", 11537), and otherwise the least 1d6 that does (11241).
 */
export function deaf(s: State, m: Uid, why: string, by: Uid): number {
  let n = 0;
  if (asks(s, 'noWake')) for (const a of mods(s, 'noWake', m, { tgt: by, by, e: { why } })) n = Math.max(n, a.m.raw === undefined ? 7 : amount(a));
  return n;
}
/** A Resting Group hears a trigger of 9.4 other than coming near, through this Monster. */
export function stir(g: G, m: Unit, why: string, by: Uid): void {
  const gr = g.s.groups[m.group - 1];
  if (!gr || gr.awake) return;
  const n = deaf(g.s, m.id, why, by);
  if (n < 7 && (!n || g.roll(6, `${gr.name}: ${n}${n < 6 ? ' or higher' : ''} wakes them`, { u: m.id }) >= n)) wakeGroup(g, gr.n, why, by);
}
/** Would `u`, where it stands, wake this Resting group (9.4)? `still`: nobody has moved, so that sight alone counts (R-02). */
export function wakesBy(s: State, u: Unit, n: number, still = false): string | null {
  const gr = s.groups[n - 1];
  if (!gr || gr.awake || !on(u) || u.hp <= 0) return null;
  const hid = hasCond(u, 'hidden');
  for (const id of gr.units) {
    const m = s.units[id];
    if (!on(m) || !isEnemy(s, m, u) || flag(s, 'custom', m.id, { e: { k: 'stillForm' } })) continue;
    const d = dist(s, m, u);
    if (d > 24 || flag(s, 'noWake', u.id, { tgt: m.id, by: m.id, e: { d: d / 2 } })) continue;
    if (!still && d <= 12 && (!hid || d <= hideDistance(s, u, m) * 2 || flag(s, 'custom', m.id, { e: { k: 'keenWake' } }))) { if (deaf(s, m.id, 'near', u.id) < 7) return 'near'; continue; }
    if (sightOf(s, m, u)) return 'seen';
  }
  return null;
}
/** The sight trigger of 9.4: Monster `m` sees `u` within 12" (the caller asks the distance). */
const sightOf = (s: State, m: Unit, u: Unit): boolean => !hasCond(u, 'hidden') && deaf(s, m.id, 'seen', u.id) < 7 && !unseen(s, m, u) && view(s, m, u, 24).ok;
/** Does some Monster of this Resting Group see `u` within 12", whether or not `u` is also near? */
function seenBy(s: State, u: Unit, gr: GroupState): boolean {
  for (const id of gr.units) {
    const m = s.units[id];
    if (!on(m) || !isEnemy(s, m, u) || flag(s, 'custom', m.id, { e: { k: 'stillForm' } })) continue;
    const d = dist(s, m, u);
    if (d <= 24 && !flag(s, 'noWake', u.id, { tgt: m.id, by: m.id, e: { d: d / 2 } }) && sightOf(s, m, u)) return true;
  }
  return false;
}
/** Whom `u` wakes by a movement, or without `u` whom anybody wakes by standing in sight: the 6" trigger needs a movement (7623, R-02, R-247), and one of their own, a Move or a Shift: `own` (R-207). */
export function wakeCheck(g: G, u?: Unit, own = true): void {
  const s = g.s;
  if (s.groups.every((x) => x.awake)) return;
  for (const x of u ? [u] : s.units) if (x.at === 'in' && x.hp > 0) for (const gr of s.groups) if (!gr.awake) {
    const why = wakesBy(s, x, gr.n, !u || !own), need = asks(s, 'noWake') ? Math.max(...gr.units.map((i) => (on(s.units[i]) ? deaf(s, i, why ?? 'near', x.id) % 7 : 0))) : 0;
    if (!need) { if (why) wakeGroup(g, gr.n, why, x.id); continue; }
    for (let n = again(g, gr, x, why, !!u && own); n > 0; n--) if (g.roll(6, `${gr.name}: ${need}${need < 6 ? ' or higher' : ''} wakes them`, { u: gr.units[0] }) >= need) { wakeGroup(g, gr.n, why!, x.id); break; }
  }
}
/** Forced movement goes its whole way at once: whoever is carried through sight of a Group wakes it (7624). It is no "moves within", so that nearness alone does not (R-207). */
function wakeAlong(g: G, u: Unit, way: Sq[], z: number, low: boolean): void {
  const s = g.s;
  if (way.length < 2 || s.groups.every((x) => x.awake)) return wakeCheck(g, u, false);
  const sq = u.sq, end = u.z;
  for (const q of way.slice(0, -1)) { u.sq = q; u.z = low ? levelAt(s, q, u) : Math.max(z, levelAt(s, q, u)); moved(s); wakeCheck(g, u, false); }
  u.sq = sq; u.z = end; moved(s);
  wakeCheck(g, u, false);
}
/**
 * R-236, 11342: the dice for each separate event: one for each movement that comes near, and one for each combatant that newly comes into sight within 12".
 * One movement that does both rolls both. Never for standing still.
 */
function again(g: G, gr: GroupState, u: Unit, why: string | null, moves: boolean): number {
  const l = (gr.x?.seen ?? []) as Uid[], had = l.includes(u.id), seen = why === 'seen' || (why === 'near' && seenBy(g.s, u, gr));
  if (seen !== had) gr.x = { ...gr.x, seen: seen ? [...l, u.id] : l.filter((i) => i !== u.id) };
  let n = seen && !had ? 1 : 0;
  if (why === 'near' && moves) {
    const v = g.s.stack[g.s.stack.length - 1].v, near = (v.near ??= []) as number[];
    if (!near.includes(gr.n)) { near.push(gr.n); n++; }
  }
  return n;
}
NOISE.heard = (g, l, by) => {
  const s = g.s;
  for (const gr of s.groups) if (!gr.awake) { const m = gr.units.find((i) => on(s.units[i]) && l.some((c) => distTo(s, s.units[i], c) <= 12)); if (m !== undefined) stir(g, s.units[m], 'noise', by); }
};

/* ----------------------------------------------------------- the way out */

export interface Exit { kind: string; cells: Sq[]; /** Half inches to go beyond the last square: 2 for an edge, 0 for a zone. */ cost: Half; /** Those of the squares that cost nothing, when there are both. */ free?: Sq[] }
/** Set by the scenario module: where a combatant may leave the battlefield, what follows when it does, and who walks along (10, 10.5.9). */
export const EXITS: {
  of: (s: State, u: Unit) => Exit | null; go: (g: G, u: Unit, kind: string) => void;
  /** Escorted NPCs: may the Hero end here, and their walk once it has. */
  heldNo: (s: State, u: Unit, end: Sq) => string | null; follow: (g: G, u: Unit) => void;
} = { of: () => null, go: () => {}, heldNo: () => null, follow: () => {} };
/** Does a combatant that stands with its first square on `sq` touch the way out? */
export const atExit = (s: State, u: Unit, x: Exit, sq: Sq): boolean => cellsOf(s.map.w, sq, u.sz).some((c) => x.cells.includes(c));
/** What it costs to leave from there. */
export const exitCost = (s: State, u: Unit, x: Exit, sq: Sq): Half => (x.free?.length && cellsOf(s.map.w, sq, u.sz).some((c) => x.free!.includes(c)) ? 0 : x.cost);
/** Why a declared path does not lead out, or null. */
export function exitNo(s: State, u: Unit, a: PathArgs, kind: string): string | null {
  const x = EXITS.of(s, u);
  if (!x || x.kind !== kind) return 'There is no way out here.';
  const m = moverOf(s, u, a.mode, { ...a, speed: a.max }), r = a.path.length ? verifyPath(known(s, u), occFor(s, u), m, a.path, a.max ?? m.speed) : null;
  if (r && !r.ok) return r.why;
  const at = a.path.length ? a.path[a.path.length - 1][0] : u.sq;
  if (!atExit(s, u, x, at)) return 'That is not a way out.';
  return (r?.cost ?? 0) + exitCost(s, u, x, at) > (a.max ?? m.speed) ? 'Too far.' : null;
}

/* ----------------------------------------------------------------- leaving */

/** Enemies that a step takes the mover away from: those who may use Reflex Attack or a rule like it (5.5.4). A square of -1 is beyond the battlefield. */
export function leavers(s: State, u: Unit, sq: Sq, z: number, all = false): Uid[] {
  const out: Uid[] = [];
  for (const e of s.units) {
    if (e.at !== 'in' || e.hp <= 0 || e.side === u.side || !isEnemy(s, u, e)) continue;
    if (!all && (!canReact(s, e) || (e.kind !== 'monster' && freeAp(e, 'react') <= 0 && !flag(s, 'costAp', e.id, { e: { kind: 'react.reflex-attack' } })))) continue;
    // Within that distance the step may take the mover out of sight without leaving it (R-259).
    if (attacksOf(s, e).some((a) => { if (a.how !== 'melee') return false; const r = reachOf(s, e, a.p); return inMeleeAt(s, e, u.sq, u.sz, u.z, r) && (sq < 0 || bands(s.map.w, e.sq, e.sz, e.z, sq, u.sz, z) > r); })) out.push(e.id);
  }
  return out;
}

interface MoveArgs {
  u: Uid; mode: Mode; path: PathStep[];
  /** Movement available, in half inches. */
  max: Half;
  /** The Move action itself, which provokes Reflex Attacks (5.5.4). */
  move?: 1; noReflex?: 1; through?: boolean; by?: Uid;
  /** The Move or the Shift action itself, or movement that a rule grants (`MoveOpts`). */
  act?: 1; granted?: 1; ability?: 1; clear?: boolean;
  /** Every step nearer or farther (`MoveOpts`). */
  steps?: boolean; toward?: Uid; away?: Uid;
  /** Leaves the battlefield at the end, by this kind of route. */
  exit?: string;
}
const optsOf = (a: MoveArgs & { found?: Uid[] }): MoveOpts => ({ through: a.through, act: a.act, granted: a.granted, ability: a.ability, by: a.by, clear: a.clear, found: a.found, ...(a.steps ? { steps: true, toward: a.toward, away: a.away } : {}) });
interface MoveWork extends MoveArgs { /** The height at which a flight arrived, before it came down. `moveStep` names that before the step. */ alt?: number; /** Began after the mover's own activation was cut short, so that does not stop it. */ late?: 1; i: number; left: Half; trail: Sq[]; haz: number[]; hz: number[]; /** Of the action itself: the Speed when the mover came to this square, and how far `max` goes beyond the Speed at the start. */ spd?: Half; extra?: Half; sid?: number; ok?: number; stop?: string; /** Back to the square before, by the op `halt`. */ back?: 1; info?: StepInfo; from: Sq; dir: number; line: Half; spent: Half; z0: number;
  /** For whoever asks at the end: used allowances, the longest straight run and the longest Jump in half inches, and squares entered of Difficult and of Cover Terrain. */
  waived: [Half, Half]; /** Whose spaces it went through. */ pass?: Uid[]; /** Whom it found there, Hidden until then. */ found?: Uid[]; /** The step whose Terrain Check has succeeded. */ sure?: number; run: Half; jump: Half; rough: number; cover: number;
  /** A failed Jump to lower ground: from which level, to which, and where. Its window (`braced`), and that for the end of the movement. */
  fell?: [number, number, Sq]; brace?: number; safe?: 1; ended?: 1 }

/** Whoever is slower after an interruption than before it has less movement left: a Move goes up to the Speed (650, 1313). What a place itself does to the Speed was known when the path was declared. */
function slower(s: State, u: Unit, a: MoveWork): void {
  if (a.spd === undefined) return;
  const now = speedOf(s, u, a.mode);
  if (now < a.spd) a.left = Math.min(a.left, Math.max(0, now + a.extra! - a.spent));
  a.spd = now;
}

/** The height below which a combatant at this position would be inside solid ground, NO_TOP in a wall without end. */
const roof = (G: Grid, sq: Sq, sz: Unit['sz']): number => Math.max(...cellsOf(G.w, sq, sz).map((c) => G.top[c]));
/** Where a movement that had to stop in no legal place ends instead. Whoever hovers stays in the air. */
function seat(g: G, u: Unit, a: MoveWork, q: Sq, hover: boolean): void {
  const s = g.s, low = levelAt(s, q, u);
  u.z = hover ? Math.max(u.z, roof(G2(s), q, u.sz)) : low; u.sq = q; a.trail.push(q);
  g.emit('step', { u: u.id, sq: q, z: u.z, how: a.mode === 'fly' ? 'f' : 'w', cost: 0, mode: a.mode, short: true });
  arrive(g, u, u.z > low);
}

/** What becomes of whoever goes to one of several equally near legal spaces: they are placed there (with `z`, no lower than that), fall there from `z`, or, with 'drop', fall when it is lower than `z` and are placed when not. */
export interface Settle { k: 'place' | 'fall' | 'drop'; by?: Uid; z?: number }
/** 3427: the controller of the combatant chooses among legal spaces that are equally near, and Random Determination does for a Monster. Without `then` the answer comes as a list of one id. */
export function settle(g: G, u: Unit, l: readonly Sq[], then?: Settle): void { g.push('settle', { u: u.id, l: [...l], ...(then ? { then } : {}) }); }

defOps({
  /** See `settle`. v: { u, l, then? }. */
  settle(g, f) {
    const s = g.s, u = s.units[f.v.u], l = f.v.l as Sq[], x = f.v.then as Settle | undefined, why = `${u.name}: nearest legal space`;
    if (f.step === 0) {
      f.step = 1;
      if (l.length > 1 && human(u.side)) return g.ask(u.side, 'square', u.id, why, l.map((q): Choice => ({ id: String(q), label: name(s, q), sq: q })), { ctx: { u: u.id, sz: u.sz } });
      f.v.$ = [String(l[l.length > 1 ? g.rd(l.length, why, l.map((q) => name(s, q))) : 0])];
      return;
    }
    const a = take(f) as string[];
    if (!x) return g.pop(a);
    const q = Number(a[0]), low = level(G2(s), q, u.sz), by = x.by ?? -1;
    g.drop();
    if (x.k === 'fall' || (x.k === 'drop' && x.z! > low)) g.push('fall', { u: u.id, sq: q, z: x.z, by });
    else if (q !== u.sq || !on(u) || x.k !== 'place' || x.z !== undefined) g.push('place', { u: u.id, sq: q, by, k: 'place', ...(x.k === 'place' && x.z !== undefined ? { z: Math.max(x.z, low) } : {}) });
  },
  /** Voluntary movement along a declared path (4.4.2 to 4.4.4, 4.4.8, 4.4.9, 2.6.1). Result: { moved: inches, from, done }. */
  move(g, f) {
    const s = g.s, a = f.v as unknown as MoveWork, u = s.units[a.u];
    const src = (): number => (a.sid ??= openSrc(g, { k: 'move', by: u.id, ent: a.mode === 'shift' ? 'act.shift' : 'act.move', name: a.mode === 'shift' ? 'Shift' : 'Move', harmful: false, damaging: false, aff: [], tg: [] }).id);
    for (;;) switch (f.step) {
      case 0: {
        fresh(u); a.i = 0; a.left = a.max; a.trail = [u.sq]; a.haz = []; a.hz = []; a.from = u.sq; a.dir = -1; a.line = 0; a.spent = 0; a.z0 = u.z; a.waived = [0, 0]; a.run = 0; a.jump = 0; a.rough = 0; a.cover = 0; if (cut(u)) a.late = 1;
        if (a.act) { a.spd = speedOf(s, u, a.mode); a.extra = Math.max(0, a.max - a.spd); }
        g.emit('move.start', { u: u.id, mode: a.mode, from: u.sq, path: a.path, z: u.z });
        if (a.move || a.mode === 'shift') g.fire('moveStart', { u: u.id, e: { kind: a.mode, act: a.act ?? 0 } });
        f.step = 1;
        if (a.mode === 'shift' && anyReact(s, 'shift') && (a.path.length || a.exit)) {
          const end = a.exit ? -1 : a.path[a.path.length - 1][0], who = leavers(s, u, end, u.z);
          if (who.length) { g.push('window', { sid: src(), w: 'shift', mover: u.id, reactors: who, e: { mover: u.id } }); return; }
        }
        if (g.pending.length) return;
        break;
      }
      case 1: {
        take(f);
        const [to, how] = a.path[a.i] ?? [-1, 'w'];
        if (to < 0 && !a.stop && a.exit) { f.step = 12; break; }
        if (to < 0 || a.stop) { f.step = 8; break; }
        if (u.sq !== a.trail[a.trail.length - 1] || !on(u) || helpless(s, u) || (cut(u) && !a.late) || hasCond(u, 'immobilized') || stayed(s, u, a.mode, optsOf(a))) { a.stop = 'cannot go on'; f.step = 8; break; }
        slower(s, u, a);
        const m = moverOf(s, u, a.mode, { ...optsOf(a), speed: Math.max(a.max, a.left), waived: a.waived, was: a.trail[0] });
        // Before anybody reacts: the way ends here, or it does not.
        const ice = tried(g, u, [u.sq, to], (gr) => verifyPath(gr, occFor(s, u), m, [[to, how]], a.left).steps[0].ok);
        const first = verifyPath(G2(s), occFor(s, u), m, [[to, how]], a.left), inf = first.steps[0];
        if (!inf.ok) { a.stop = ice ? 'hidden terrain' : inf.why; f.step = 8; break; }
        // The step may be open and the rest of the path closed by what has happened since it was verified: then the movement ends here (650).
        const rest = verifyPath(known(s, u), occFor(s, u), m, a.path.slice(a.i), a.left);
        if (!rest.ok) { a.stop = rest.why; f.step = 8; break; }
        a.info = inf;
        // The Check comes first: a Climb that fails leaves nobody's melee distance (1395, 1707).
        if (inf.check && a.sure !== a.i) { f.step = 3; break; }
        if (a.move && !a.noReflex && a.ok !== a.i && u.acting && !flag(s, 'noProvoke', u.id)) {
          a.ok = a.i;
          const who = leavers(s, u, to, inf.z);
          if (who.length) { g.push('window', { sid: src(), w: 'leave', mover: u.id, reactors: who, e: { mover: u.id } }); return; }
        }
        if (first.waived) { a.waived[0] += first.waived; u.used['act:waive'] = (u.used['act:waive'] ?? 0) + first.waived; }
        if (first.waivedAny) { a.waived[1] += first.waivedAny; u.used['act:waiveAny'] = (u.used['act:waiveAny'] ?? 0) + first.waivedAny; }
        f.step = 5;
        break;
      }
      case 12: {
        // The last inch goes over the edge, or the last step ends in the zone.
        take(f);
        const x = on(u) && !helpless(s, u) && (!cut(u) || a.late) ? EXITS.of(s, u) : null;
        if (!x || x.kind !== a.exit || !atExit(s, u, x, u.sq) || a.left < exitCost(s, u, x, u.sq)) { a.stop = 'cannot leave here'; f.step = 8; break; }
        if (a.move && !a.noReflex && a.ok !== a.i && u.acting && !flag(s, 'noProvoke', u.id)) {
          a.ok = a.i;
          const who = leavers(s, u, -1, u.z);
          if (who.length) { g.push('window', { sid: src(), w: 'leave', mover: u.id, reactors: who, e: { mover: u.id } }); return; }
        }
        const cost = exitCost(s, u, x, u.sq);
        a.spent += cost; a.left -= cost;
        f.step = 10;
        EXITS.go(g, u, x.kind);
        return;
      }
      case 3: {
        const inf = a.info!;
        f.step = 4;
        g.push('check', { u: u.id, ab: inf.check, kind: inf.how === 'c' ? 'climb' : 'jump', why: inf.how === 'c' ? 'Climb' : 'Jump', ent: inf.how === 'c' ? 'act.climb' : 'act.jump', against: inf.how === 'c' ? 'climb' : 'jump', e: { n: (inf.cost / 4) | 0 } });
        return;
      }
      case 4: {
        const r = take(f) as CheckResult;
        if (r.ok) { a.sure = a.i; f.step = 1; break; }
        a.stop = a.info!.how === 'c' ? 'Climb failed' : 'Jump failed';
        f.step = 15;
        if (a.info!.how === 'j' && a.move && !a.noReflex && u.acting && !flag(s, 'noProvoke', u.id)) {
          // A failed Jump that still leaves an enemy's melee distance provokes them, and one that falls short does not.
          const at = jumpFail(G2(s), occFor(s, u), moverOf(s, u, a.mode, optsOf(a)), u.sq, a.info!.sq).sq, who = at === u.sq ? [] : leavers(s, u, at, levelAt(s, at, u));
          if (who.length) { g.push('window', { sid: src(), w: 'leave', mover: u.id, reactors: who, e: { mover: u.id } }); return; }
        }
        break;
      }
      case 15: {
        take(f);
        f.step = 8;
        if (u.sq !== a.trail[a.trail.length - 1] || !on(u) || ko(u)) break;
        // The way of the Jump itself. A Climb is purely vertical, so that only the steps before it have a direction (915).
        const way = a.info!.how === 'j' ? dirOf(s.map.w, u.sq, a.info!.sq) : a.dir;
        if (a.info!.how === 'j' && !helpless(s, u) && !hasCond(u, 'immobilized')) {
          // The last legal point before the gap, obstacle, hazard, or landing point (4.4.9). Lower ground between two higher points is the gap itself (R-258).
          const at = jumpFail(G2(s), occFor(s, u), moverOf(s, u, a.mode, optsOf(a)), u.sq, a.info!.sq).sq;
          if (at !== u.sq) {
            const z = u.z, low = levelAt(s, at, u);
            u.sq = at; u.z = low; a.trail.push(at); arrive(g, u);
            g.emit('step', { u: u.id, sq: at, z: u.z, how: 'j', cost: a.info!.cost, short: true });
            if (low < z) { a.fell = [z, low, at]; f.step = 13; break; }
          }
        }
        down(g, u, -1, way);
        return;
      }
      case 13: {
        // A failed Jump to lower ground is a fall as well (4.4.9).
        const [z, low, at] = a.fell!;
        if (braced(g, a, u, -1, lossOf(s, u, z - low), z - low, false)) return;
        take(f);
        const n = a.safe ? 0 : lossOf(s, u, z - low);
        g.emit('fall', { u: u.id, from: z, to: low, n, sq: at });
        f.step = 8;
        if (n) g.push('lose', { u: u.id, n, why: 'Falling', ent: 'rule.4-4-10', fall: 1 });
        down(g, u, -1, dirOf(s.map.w, a.trail[a.trail.length - 2], a.info!.sq));
        return;
      }
      case 5: {
        const inf = a.info!, was = u.sq, alt = u.z, high = u.z > surface(s, u), gone = u.acting && anyReact(s, 'left') ? leavers(s, u, inf.sq, inf.z, true) : [];
        a.left -= inf.cost; a.spent += inf.cost;
        const d = dirOf(s.map.w, was, inf.sq), len = baseCost(s, was, inf.sq, a.mode);
        a.line = d === a.dir ? a.line + len : len; a.dir = d;
        u.sq = inf.sq; u.z = a.mode === 'fly' || was === inf.sq ? inf.z : levelAt(s, inf.sq, u);
        // R-168: on the wall beside their square, which holds them.
        if (a.mode !== 'fly' && was === inf.sq) (u.x ??= {}).cling = u.z; else if (u.x?.cling !== undefined) delete u.x.cling;
        a.trail.push(inf.sq);
        (u.x ??= {}).moved = Number(u.x.moved ?? 0) + len / 2;
        u.x.line = a.line / 2; u.x.ldir = a.dir;
        a.run = Math.max(a.run, a.line); if (inf.how === 'j') a.jump = Math.max(a.jump, len);
        if (a.mode !== 'fly') for (const c of inf.entered) { if (G2(s).tags[c] & (TAG.difficult | TAG.shallow | TAG.deep)) a.rough++; if (G2(s).type[c] === T_COVER || G2(s).tags[c] & TAG.cover) a.cover++; }
        // Every move of this activation, square by square, each after a -1, and where those of the Move action begin: `run(self, tgt)` reads it. A Shift is no move.
        if (u.acting && a.mode !== 'shift') { const t = (u.x.trail ??= []) as Sq[]; if (a.trail.length === 2) { if (a.act) ((u.x.acts ??= []) as number[]).push(t.length); t.push(-1, was); } t.push(inf.sq); }
        g.emit('step', { u: u.id, from: was, sq: inf.sq, z: u.z, how: inf.how, cost: inf.cost, mode: a.mode });
        arrive(g, u, a.mode === 'fly');
        if (a.spd !== undefined) a.spd = speedOf(s, u, a.mode);
        // Going through the space of a Hidden combatant reveals it before anything else, whoever does it (1892).
        for (const x of inf.over) if (!(a.pass ??= []).includes(x)) a.pass.push(x);
        for (const x of inf.over) if (hasCond(s.units[x], 'hidden')) { (a.found ??= []).push(x); endCond(g, s.units[x], 'hidden', { why: 'walked into', by: u.id }); }
        for (const c of inf.danger) { const k = G2(s).feat[c]; if (k >= 0 && !a.haz.includes(k)) { a.haz.push(k); a.hz.push(k); } }
        g.fire('moveStep', { u: u.id, e: { trail: [was, inf.sq], kind: a.mode, over: inf.over, act: a.act ?? 0, jump: inf.how === 'j' ? len / 2 : 0, n: Math.floor(a.spent / 2), ...(a.mode === 'fly' ? { alt } : {}) } });
        crossed(g, u, [was, inf.sq], { done: a.haz, kind: a.mode, ...(high ? { air: 1 } : {}) });
        f.step = 6;
        const near = (['step', 'enter'] as const).filter((w) => (w === 'step' || a.mode !== 'shift') && anyReact(s, w));
        for (const w of near) g.push('window', { sid: src(), w, mover: u.id, e: { mover: u.id } });
        if (gone.length) g.push('window', { sid: src(), w: 'left', mover: u.id, reactors: gone, e: { mover: u.id } });
        if (near.length || gone.length) return;
        if (g.pending.length) return;
        break;
      }
      case 6: {
        take(f);
        // Whoever has entered two hazards with one step suffers both, although the first one Knocks them Out (836, 905, 1791). Whoever is turned back at a line has not crossed it (4965).
        const k = on(u) && !a.back ? a.hz.shift() : undefined;
        if (k !== undefined) { g.push('hazard', { u: u.id, feat: k }); return; }
        if (!on(u) || ko(u)) { a.stop = 'gone'; f.step = 8; break; }
        if (a.back) { a.hz = []; a.i++; f.step = 1; break; }
        wakeCheck(g, u);
        // Once from one activation of theirs to the next (913).
        if (a.info!.slip.length && !u.used['act:slip'] && u.sq === a.info!.sq && !flag(s, 'noTerrainCheck', u.id)) {
          u.used['act:slip'] = 1; f.step = 7;
          g.push('check', { u: u.id, ab: 'DEX', kind: 'slip', why: 'Slippery Terrain', ent: 'rule.2-9-5', against: 'slip', e: { resists: ['prone'] } });
          return;
        }
        a.i++; f.step = 1;
        if (g.pending.length) return;
        break;
      }
      case 7: {
        const r = take(f) as CheckResult;
        a.i++; f.step = r.ok ? 1 : 8;
        if (!r.ok) { a.stop = 'slipped'; down(g, u, -1, a.dir, false, 'rule.2-9-5'); }
        return;
      }
      case 8: {
        take(f);
        f.step = 9;
        if (a.mode === 'fly') a.alt = u.z;
        const fly = a.mode === 'fly', short = !!a.stop && a.trail.length > 1 && u.sq === a.trail[a.trail.length - 1];
        if (!on(u) || (!fly && !short)) break;
        const G = G2(s), o = occBut(s, u.id), hover = fly && flag(s, 'custom', u.id, { e: { k: 'hover' } }), clear = (q: Sq): boolean => isFree(s.map.w, o, q, u.sz, u.id);
        const inside = fly && u.z < roof(G, u.sq, u.sz), ok = hover ? !inside && clear(u.sq) && !overlaps(G, u.sq, u.sz, u.z) : canPlace(G, o, u.sq, u.sz, u.id, !fly);
        if (short && !ok && !a.back && (!fly || inside || !clear(u.sq)) && flag(s, 'custom', u.id, { e: { k: 'nearest' } })) {
          // 4263: not back along the way, but to the nearest legal space, on whichever side of the wall it is.
          // The floor of a pit counts for anyone (R-337, owner), and a chasm without a floor for nobody.
          const l = nearestPlaces(G, o, u.sz, { sq: u.sq, sz: u.sz }, { u: u.id, pit: true, ok: (q) => !bottomless(G, q, u.sz) });
          if (l.length) {
            f.step = 14;
            if (l.length > 1 && human(u.side)) return g.ask(u.side, 'pick', u.id, `${u.name}: the nearest legal space`, l.map((q): Choice => ({ id: String(q), label: name(s, q), sq: q })), { ent: a.mode === 'shift' ? 'act.shift' : 'act.move', ctx: { u: u.id } });
            f.v.$ = [String(l[g.rd(l.length, 'the nearest legal space', l.map((q) => name(s, q)))])];
            break;
          }
        }
        // Nobody may end in somebody else's space (1321) or inside solid ground: whoever has to stop there is back at the last legal position (1465), as is whoever may not enter (4965).
        // Only a flight that ends above something that cannot hold it is a fall (1325). In the middle of a wall or a hill nobody falls.
        if (short && (a.back || (!ok && (!fly || hover || inside)))) {
          const way = a.trail.slice(0, a.back ? -1 : undefined).reverse(), at = way.find((q) => (hover ? clear(q) && roof(G, q, u.sz) < NO_TOP && !overlaps(G, q, u.sz, Math.max(u.z, roof(G, q, u.sz))) : canPlace(G, o, q, u.sz, u.id, !fly || !!a.back)));
          if (at !== undefined) seat(g, u, a, at, hover);
        }
        if (fly && !hover) {
          const down = surface(s, u);
          if (canPlace(G, o, u.sq, u.sz, u.id)) { if (u.z !== down) { u.z = down; g.emit('step', { u: u.id, sq: u.sq, z: down, how: 'f', cost: 0, land: true }); } arrive(g, u); } else { g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: -1, air: 1 }); return; }
        }
        break;
      }
      case 14: {
        // Placed there (4263): it enters what lies there, but nothing on the way.
        const q = Number((take(f) as string[])[0]) as Sq, was = u.sq, high = u.z > surface(s, u), fly = a.mode === 'fly', hover = fly && flag(s, 'custom', u.id, { e: { k: 'hover' } });
        f.step = 9;
        seat(g, u, a, q, hover);
        crossed(g, u, [was, q], { done: a.haz, kind: a.mode, ...(high ? { air: 1 } : {}) });
        wakeCheck(g, u);
        if (g.pending.length) return;
        break;
      }
      case 9: {
        take(f);
        f.step = 10;
        // Movement that starts and ends inside one hazard ends in it (2.9.4). A Slide or another movement that came between has seen to its own.
        if (on(u) && !ko(u) && a.trail.length > 1 && u.sq === a.trail[a.trail.length - 1] && u.z === surface(s, u)) { const k = hazardUnder(s, u).find((x) => !a.haz.includes(x)); if (k !== undefined) { a.haz.push(k); f.step = 9; g.push('hazard', { u: u.id, feat: k }); return; } }
        break;
      }
      case 10: {
        // A Move or a Shift has ended here, before anything else follows from it (R-213). Forced movement asks the same.
        if (!a.ended) { a.ended = 1; if (a.trail.length > 1 && on(u) && !ko(u) && anyReact(s, 'stop')) { g.push('window', { sid: src(), w: 'stop', mover: u.id, e: { mover: u.id } }); return; } }
        take(f);
        f.step = 11;
        g.emit('move.end', { u: u.id, sq: u.sq, z: u.z, from: a.from, why: a.stop, mode: a.mode });
        if (a.sid !== undefined) { const x = g.srcOpt(a.sid); if (x) endSrc(g, x); }
        // What was good for one Move is used up by it.
        if (a.move) tidy(g, u.id, MOVES, { e: factsOf(a.mode, optsOf(a)) });
        if (a.trail.length > 1 && on(u)) EXITS.follow(g, u);
        // 10258, D-718: a Boss that walks into an enemy zone or Aura that would restrict them pays the penalty for the rest of the activation.
        if (u.mon?.boss && u.acting && !u.mon.shakenNow && a.trail.length > 1) { const why = curbedBy(s, u); if (why) { shake(g, u, why); u.mon.shaken = false; } }
        if (a.trail.length > 1) g.fire('moveEnd', { u: u.id, e: { trail: a.trail, n: Math.floor(a.spent / 2), kind: a.mode, moved: a.trail.length - 1, act: a.act ?? 0, done: a.stop ? 0 : 1, ...(a.alt === undefined ? {} : { alt: a.alt }), run: a.run / 2, jump: a.jump / 2, difficult: a.rough, cover: a.cover, names: { left: placeAt(a.trail[a.trail.length - 2], u.sz) } } });
        g.push('unseen', {});
        return;
      }
      default: take(f); return g.pop({ moved: a.spent / 2, from: a.from, done: !a.stop, steps: a.trail.length - 1, passed: a.pass ?? [] });
    }
  },

  /** One feature's hazard against one combatant (2.9.4). */
  hazard(g, f) {
    const s = g.s, u = s.units[f.v.u];
    if (f.step === 0) {
      const ft = s.map.features[f.v.feat], h = ft?.hazard;
      if (!h || !on(u) || flag(s, 'ignoreHazard', u.id, { e: { kind: h.name ?? ft.name, type: h.type } })) return g.drop();
      f.step = 1;
      g.emit('note', { k: 'hazard', u: u.id, name: h.name ?? ft.name });
      if (h.rule) { g.push('prog', { c: ctx({ self: u.id, own: -1, it: u.id, ent: h.rule.split('#')[0] }), ps: [{ p: h.rule, i: 0 }] }); return; }
      if (!h.roll) return;
      const src = openSrc(g, { k: 'hazard', by: -1, ent: 'rule.2-9-4', name: h.name ?? ft.name, noDodge: true, tg: [u.id], aff: [u.id], ...(ft.sem ? { v: { tags: [...ft.sem] } } : {}) });
      f.v.sid = src.id; f.step = 2;
      const t = terms(h.roll, h.type ?? 'blunt', ectx(g, ctx({ self: u.id })));
      g.push('harm', { u: -1, sid: src.id, tg: [u.id], base: t.base, flat: t.flat, plain: true });
      return;
    }
    take(f);
    if (f.step === 2) { f.step = 1; g.push('srcEnd', { sid: f.v.sid }); return; }
    g.drop();
  },

  /**
   * Push, Pull, and Slide (4.4.6). v: { u, k, d (inches), from (uid) or pt (square), near? (a Slide goes toward `from`), short? (and stops before it is adjacent), by, sid, dir? (one of 8: any kind goes that way, whatever `from` says), rnd?, upTo?, ent?, collide? (program), c?, noFall?, goal? (it ends on that square, however far, and nothing on the way stops it) }.
   * Whoever controls it chooses how far as well as which way (1361 to 1365). `upTo`: the rule itself says so, and not to move them is the first answer.
   * Result: { moved: inches, collision, hit, fell }.
   */
  forced(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u];
    const out = (): void => g.pop({ moved: a.n ?? 0, collision: !!a.hitk, hit: a.hit ?? -1, fell: !!a.fell });
    switch (f.step) {
      case 0: {
        const src = g.srcOpt(a.sid);
        if (!on(u) || u.still || (src && (src.ward.includes(u.id) || src.dodged[u.id] === 1)) || (!a.sure && flag(s, 'noForced', u.id, { src, by: a.by, tgt: a.by, e: { kind: a.k, ent: a.ent } }))) { if (on(u)) g.emit('note', { u: u.id, k: 'immune', why: 'cannot be moved', src: a.sid }); return out(); }
        const t: Forced = { sq: u.sq, sz: u.sz, u: u.id, z: u.z, ease: moverOf(s, u, 'walk'), ...(flag(s, 'custom', u.id, { e: { k: 'hover' } }) ? { hover: true } : {}) }, o = occFor(s, u);
        const by = a.by >= 0 ? s.units[a.by] : null, asks = !!by && human(by.side);
        // Whoever chooses the way chooses it on the ground that they know of. What stands there in truth is met on the way, in `go`.
        const gr = asks ? known(s, by) : G2(s);
        const [far, may] = shoved(s, u, a, src), most = far + may, least = 1, max = most * 2;
        if (most <= 0) { g.emit('note', { u: u.id, k: 'immune', why: 'is not moved', src: a.sid }); return out(); }
        const what = { kind: a.k, ent: a.ent };
        if (a.asked) { if (Number(take(f) ?? 0) > 0) return out(); } else { a.asked = 1; const c = { u: u.id, by: a.by, ...(src ? { src: src.id } : {}), e: what }; if (FORCE.due(g, c)) { g.push('moment', { h: 'force', c }); return; } }
        if (!asks || a.rnd || a.calm) a.full = max;
        if (a.goal !== undefined) return src && FORCE.ignored(g, src, u, what) ? out() : go(beeline(s, u, a.goal));
        let runs: ForcedRun[];
        /** The runs for each distance that a player may choose, the longest first, and the straight ones before those that bend, which may end in the same square. */
        const lengths = (make: (m: Half) => ForcedRun[]): ForcedRun[] => {
          const l = make(max);
          if (!asks || a.calm || a.rnd || most <= least) return l;
          for (let k = most - 1; k >= least; k--) l.push(...make(k * 2));
          return [...l.filter((r) => r.direct), ...l.filter((r) => !r.direct)];
        };
        /** What shuts a way at its first step tells what a wall there is, also when another way is taken for that. */
        const next = (r: ForcedRun): Sq => stepSq(s.map.w, s.map.h, u.sq, u.sz, r.dir), shutBy = (r: ForcedRun, x: Grid): boolean => { const y = forcedRun(x, o, t, r.dir, max); return !y.path.length && y.stop !== 'drop'; };
        const straight = a.dir !== undefined || (a.k === 'slide' && a.from === undefined), away = a.k !== 'pull' && !a.near;
        if (straight) {
          const dirs = a.dir !== undefined ? [a.dir] : [0, 1, 2, 3, 4, 5, 6, 7];
          runs = lengths((m) => dirs.map((d: number) => forcedRun(gr, o, t, d, m)));
          if (a.dir === undefined && a.rnd) {
            if (a.reroll) {
              // The dice pass over a direction that is shut, which tells what the wall there is.
              for (const r of runs) if (next(r) >= 0) tried(g, u, [u.sq, next(r)], (x) => shutBy(r, x));
              runs = runs.filter((r) => r.path.length || r.stop === 'drop'); if (!runs.length) return out(); let d: number; do d = g.roll(8, 'Random Direction', { u: u.id, dir: 1 }) - 1; while (!runs.some((r) => r.dir === d)); runs = runs.filter((r) => r.dir === d); } else { const d = g.roll(8, 'Random Direction', { u: u.id, dir: 1 }) - 1; runs = runs.filter((r) => r.dir === d); }
          }
        } else {
          const x = a.from !== undefined && a.from >= 0 ? bodyOf(s, a.from) : null, from: Spot = x ? { sq: x.sq, sz: x.sz } : { sq: a.pt ?? -1, sz: 1 };
          if (from.sq < 0) return out();
          // A player picks every square, so that the way may bend. Without one, the target goes straight away or straight nearer (1361, 1363).
          if (a.short) { const z = x?.z ?? level(gr, from.sq, from.sz); t.short = (q, h) => adjacent(gr, q, u.sz, h, from.sq, from.sz, z); }
          runs = lengths((m) => (asks ? forcedWays(gr, o, t, from, m, away, (q) => dangers(s, u, [q])) : forcedRuns(gr, o, t, from, m, away)));
        }
        if (!asks && a.dir === undefined && !a.rnd) {
          for (const r of runs) if (r.direct && next(r) >= 0) tried(g, u, [u.sq, next(r)], (x) => shutBy(r, x));
          // Only when every direct way is shut does it matter whether another is.
          if (!runs.some((r) => r.direct && !shutBy(r, G2(s)))) for (const r of runs) if (!r.direct && next(r) >= 0) tried(g, u, [u.sq, next(r)], (x) => shutBy(r, x));
        }
        // Whoever chooses the direction of a Slide may name one that is shut at once: a Collision without a step (1365, 1373). Slippery Terrain wants a direction that allows a Slide (915).
        const named = asks && a.k === 'slide' && a.from === undefined && a.dir === undefined && !a.rnd && !a.calm, shut = (r: ForcedRun): boolean => r.collision && !r.path.length;
        const live = runs.filter((r) => r.path.length || r.stop === 'drop' || (named && shut(r)));
        if (a.upTo && asks && !live.length) return out();
        if (!live.length) { const r = runs.find((x) => x.direct) ?? runs[0]; if (!r) return out(); return go(r); }
        if (src && FORCE.ignored(g, src, u, what)) return out();
        const uniq = live.filter((r, i) => live.findIndex((x) => (!shut(r) || x.dir === r.dir) && x.end === r.end && x.stop === r.stop && x.over === r.over && x.hit === r.hit && (!asks || dangers(s, u, x.path) === dangers(s, u, r.path))) === i);
        // Every distance is "up to" (1361 to 1365): a player may also leave the target where it is. Slippery Terrain and a random way are nobody's choice.
        const stay = asks && !a.calm && !a.rnd;
        if (uniq.length === 1 && !stay) return go(uniq[0]);
        if (by && asks) {
          // A way over an edge is chosen together with the place below it, which its controller chooses as well (1417).
          const seen = new Set<string>(), opts: { r: ForcedRun; land: Sq }[] = [];
          const below = (r: ForcedRun): Sq[] => { const l = r.stop === 'drop' ? fallPlaces(gr, o, r.over, u.sz, r.path.length ? r.z : u.z, u.id).places : []; return l.length ? l : [-1]; };
          for (const r of uniq) for (const land of below(r)) { const k = land < 0 ? '' : `${r.path.length ? r.z : u.z}|${land}|${dangers(s, u, r.path)}`; if (k && seen.has(k)) continue; seen.add(k); opts.push({ r, land }); }
          if (opts.length < 2 && !stay) return go(opts[0].r);
          a.runs = opts; f.step = 1;
          return g.ask(by.side, 'pick', by.id, `${a.k === 'push' ? 'Push' : a.k === 'pull' ? 'Pull' : 'Slide'} ${u.name}: ${most > least ? 'which way, and how far?' : 'which way?'}`, [...(a.upTo ? [{ id: 'no', label: 'Do not move them' }] : []), ...opts.map(({ r, land }, i): Choice => ({ id: String(i), label: `${bends(s, [u.sq, ...r.path, ...(land < 0 ? [] : [r.over])]) ? `Round a corner to ${name(s, r.end)}` : DIR_NAMES[r.dir]}, ${inches(s, [u.sq, ...r.path])}"${r.collision ? `, Collision${r.hit >= 0 ? ` with ${s.units[r.hit].name}` : ''}` : r.stop !== 'drop' ? '' : land < 0 ? ', over the edge' : `, over the edge to ${name(s, land)}${depth(s, u, r.path.length ? r.z : u.z, land)}`}${dangers(s, u, r.path, true)}`, sq: land >= 0 ? land : shut(r) ? stepSq(gr.w, gr.h, u.sq, u.sz, r.dir) : r.end })), ...(a.upTo ? [] : [{ id: 'stay', label: 'Leave them where they are' }])], { fair: true, ent: 'rule.4-4-6', ctx: { u: u.id, force: a.k, by: by.id, far: most, ...(src || a.ent ? { cause: src?.name ?? C.name(a.ent) } : {}) } });
        }
        const c = straight ? uniq : uniq.filter((r) => r.direct);
        const l = c.length ? c : uniq;
        return go(l[g.rd(l.length, 'direction', l.map((r) => DIR_NAMES[r.dir]))]);
      }
      case 1: { const k = (take(f) as string[])[0]; if (k === 'no' || k === 'stay') return out(); const x = (a.runs as { r: ForcedRun; land: Sq }[])[Number(k)]; if (x.land >= 0) a.land = x.land; return go(x.r); }
      case 2: {
        take(f);
        // A Knocked Out Hero suffers it as well (905, 1791).
        const k = (a.hz as number[]).shift();
        if (k !== undefined && on(u)) { g.push('hazard', { u: u.id, feat: k }); return; }
        if (a.rest) {
          // The rest of a way that a rule could have ended here (op `halt`).
          const r = a.rest as ForcedRun; delete a.rest;
          if (!a.stop && on(u) && u.sq === a.at) return go(r, true);
          // Whoever hovers needs no ground beneath them, only room, and keeps the height that they had there (4289, R-339, R-342).
          const hover = flag(s, 'custom', u.id, { e: { k: 'hover' } }), fits = (q: Sq): boolean => (hover ? isFree(s.map.w, occBut(s, u.id), q, u.sz, u.id) : canPlace(G2(s), occBut(s, u.id), q, u.sz, u.id, true));
          if (a.stop && on(u) && u.sq === a.at && (a.back || !fits(u.sq))) {
            const way = a.way as Sq[], k = way.findLastIndex((x, i) => (i < way.length - 1 || !a.back) && fits(x)), q = way[k];
            if (k >= 0 && q !== u.sq) { const z = hover && a.zs ? Math.max((a.zs as number[])[k], levelAt(s, q, u)) : levelAt(s, q, u); g.emit('forced', { u: u.id, k: a.k, by: a.by, from: u.sq, path: [q], sq: q, z, stop: 'done', dir: a.rd, src: a.sid }); u.sq = q; u.z = z; arrive(g, u, z > levelAt(s, q, u)); }
          }
          ended(); return;
        }
        f.step = 3;
        if (a.over !== undefined && on(u)) { a.fell = 1; g.push('fall', { u: u.id, sq: a.over, z: a.z, by: a.by, dir: a.rd, calm: a.calm, felt: a.felt, ...(a.land !== undefined ? { land: a.land } : {}) }); return; }
        return;
      }
      case 3: {
        take(f);
        // Forced movement "moves within" a distance too (RC532 1505), and it is over when a Reaction answers it.
        if (a.n > 0 && !a.neared && on(u) && anyReact(s, 'step')) { const x = openSrc(g, { k: 'move', by: u.id, ent: 'act.move', name: 'Forced movement', harmful: false, damaging: false, aff: [], tg: [] }); a.neared = x.id; g.push('window', { sid: x.id, w: 'step', mover: u.id, e: { mover: u.id } }); return; }
        if (a.neared > 0) { const x = g.srcOpt(a.neared); a.neared = -1; if (x && endSrc(g, x)) return; }
        f.step = 4;
        // What a Collision of the forced movement does is caused by it, and what the same effect does besides is not (D-494).
        if (a.collide && a.hitk && a.c && u.x?.force) (u.x.force as { crash?: 1 }).crash = 1;
        if (a.collide && a.hitk && a.c) g.push('prog', { c: { ...a.c, it: u.id, names: { ...a.c.names, hit: a.hit ?? -1 } }, ps: [{ p: a.collide, i: 0 }] });
        return;
      }
      default:
        take(f); if (u.x?.force) delete (u.x.force as { crash?: 1 }).crash;
        // "Ends movement" is the end of forced movement too (D-619).
        if (a.n > 0 && !a.ended) { a.ended = 1; if (on(u) && !ko(u) && anyReact(s, 'stop')) { a.stopped = openSrc(g, { k: 'move', by: u.id, ent: '', name: 'Movement', harmful: false, damaging: false }).id; g.push('window', { sid: a.stopped, w: 'stop', mover: u.id, e: { mover: u.id } }); return; } }
        if (a.stopped !== undefined) { const x = g.srcOpt(a.stopped); if (x) endSrc(g, x); }
        return out();
    }
    /** `more`: the second part of a way that nothing has ended. */
    function go(r: ForcedRun, more = false): void {
      delete a.runs;
      const was = u.sq, high = u.z, low = u.z <= surface(s, u) && !bottomless(G2(s), u.sq, u.sz), air = high > level(G2(s), was, u.sz) || bottomless(G2(s), was, u.sz);
      r = met(r, more, high, air);
      const k = pausesAt(s, u, r.path);
      if (k < r.path.length) {
        const path = r.path.slice(0, k), end = path[k - 1], cost = Math.round(2 * inches(s, [was, ...path]));
        a.rest = { ...r, path: r.path.slice(k), cost: Math.max(0, r.cost - cost), ...(r.up === undefined ? {} : { up: Math.max(0, r.up - k) }), ...(r.zs ? { zs: r.zs.slice(k) } : {}) }; a.at = end;
        // The way so far, also when it could have ended before.
        a.way = [...(more ? a.way as Sq[] : [was]), ...path]; if (r.zs) a.zs = [...(more && a.zs ? a.zs as number[] : [high]), ...r.zs.slice(0, k)];
        r = { ...r, path, end, cost, z: r.zs ? r.zs[k - 1] : u.z > surface(s, u) ? u.z : levelAt(s, end, u), stop: 'done', collision: false, hit: -1, over: -1 };
      }
      const trail = [was, ...r.path];
      if (!more) { fresh(u); a.n = 0; a.felt = []; a.trail = [was]; }
      a.trail.push(...r.path);
      a.n += r.cost / 2; a.rd = r.dir; a.z = u.z;
      if (!a.calm) pushed(u, r.dir, a.k, a.sid);
      // The squares where they are on the ground: all of a way along it. From the edge on, for whoever hovers, and for whoever was in the air before, those that reach up to
      // the height that they have there, which a stair beyond a gap changes again. Whoever is in the air passes above what is on the ground (836, R-327), and above a pit.
      const pits = (sq: Sq, z: number): boolean => feet(s, u, sq).every((c) => G2(s).tags[c] & TAG.pit) && (z >= 0 || bottomless(G2(s), sq, u.sz));
      const trod = r.path.filter((sq, i) => { if (low && (r.up === undefined || i < r.up)) return true; const z = r.zs ? r.zs[i] : low ? r.z : high; return levelAt(s, sq, u) >= z && !pits(sq, z); });
      if (r.path.length) {
        // Every square of the way counts, not only the last: water puts out Burning (1874).
        if (hasCond(u, 'burning') && trod.some((sq) => feet(s, u, sq).some((c) => G2(s).tags[c] & (TAG.shallow | TAG.deep)))) endCond(g, u, 'burning', { why: 'water' });
        u.sq = r.end; u.z = Math.max(r.z, r.stop === 'drop' ? r.z : r.z); a.z = u.z;
        arrive(g, u, r.up !== undefined && u.z > surface(s, u));
      }
      g.emit('forced', { u: u.id, k: a.k, by: a.by, from: was, path: r.path, sq: u.sq, z: u.z, stop: r.stop, dir: r.dir, src: a.sid });
      a.hz = [];
      // One feature once in the whole forced movement, also when a rule could have ended it halfway (905).
      for (const sq of trod) for (const c of feet(s, u, sq)) { const k = G2(s).feat[c]; if (k >= 0 && G2(s).tags[c] & TAG.dangerous && !a.felt.includes(k)) { a.felt.push(k); a.hz.push(k); } }
      if (r.collision) { a.hitk = r.stop; a.hit = r.hit; g.emit('collision', { u: u.id, by: a.by, with: r.hit, src: a.sid }); g.fire('collided', { u: u.id, by: a.by, tgt: r.hit, src: a.sid, e: { n: a.n, kind: r.stop, how: a.k, ent: a.ent, dir: r.dir + 1 } }); }
      if (r.stop === 'drop') a.over = r.over;
      if (r.path.length) { crossed(g, u, trail, { kind: 'forced', how: a.k, trod, ...(low ? {} : { air: 1 }) }); if (!a.rest) ended(); wakeAlong(g, u, r.path, r.up === undefined ? high : r.z, low && r.up === undefined); }
      f.step = 2;
    }
    /** The way, as far as the true ground lets it lead. Whoever chose it may not have known of a wall (11613): that is met on the way, with a Collision, and what the walls beside it are shows as well. */
    function met(r: ForcedRun, more: boolean, high: number, air: boolean): ForcedRun {
      if (!s.patches.some((p) => p.hid)) return r;
      const o = occFor(s, u), w = s.map.w, hover = flag(s, 'custom', u.id, { e: { k: 'hover' } }), low = !air, stop = pausesAt(s, u, r.path), trail = [u.sq, ...r.path];
      const body = (sq: Sq, z: number): Forced => ({ sq, sz: u.sz, u: u.id, z, ease: moverOf(s, u, 'walk'), ...(hover ? { hover: true } : {}) });
      const zAt = (i: number): number => (!i ? high : r.zs?.[i - 1] ?? (low ? levelAt(s, trail[i], u) : high));
      const look = (at: Sq, z: number, dir: number): { ice: boolean; x: ReturnType<typeof forcedStep> } => {
        const next = stepSq(w, s.map.h, at, u.sz, dir), ice = next >= 0 && tried(g, u, [at, next], (gr) => { const x = forcedStep(gr, o, body(at, z), dir, air); return `${x.stop}|${x.hit}|${x.held}`; });
        return { ice, x: forcedStep(G2(s), o, body(at, z), dir, air) };
      };
      /** It ends at `trail[i]`, or at the last place before it where they can stay. */
      const cut = (i: number, x: ReturnType<typeof forcedStep>): ForcedRun => {
        const fits = (q: Sq): boolean => (hover || air ? isFree(w, o, q, u.sz, u.id) : canPlace(G2(s), o, q, u.sz, u.id, true));
        let j = i;
        while (j > 0 && !fits(trail[j])) j--;
        const path = r.path.slice(0, j), end = trail[j], { up, zs, ...rest } = r;
        delete a.land;
        return { ...rest, path, end, cost: Math.round(2 * inches(s, [trail[0], ...path])), z: zAt(j), stop: x.stop || 'terrain', collision: x.stop === 'terrain' || x.stop === 'unit', hit: x.hit, over: -1, ...(up !== undefined && up < j ? { up } : {}), ...(zs ? { zs: zs.slice(0, j) } : {}) };
      };
      for (let i = 0; i < Math.min(stop, r.path.length); i++) {
        const { ice, x } = look(trail[i], zAt(i), dirOf(w, trail[i], trail[i + 1]));
        if (ice && x.stop) return cut(i, x);
      }
      if (stop < r.path.length) return r;
      // What stopped it, or the edge that it goes over, may lie beyond the last place where they can stay.
      if (r.collision || r.stop === 'drop' || r.stop === 'rise' || r.stop === 'marker') {
        for (let at = r.end, z = r.z, n = 0; n < 6; n++) {
          const { ice, x } = look(at, z, r.dir);
          if (ice && x.stop) return cut(r.path.length, x);
          if (x.stop || !x.held || x.to < 0) break;
          at = x.to; if (low) z = levelAt(s, at, u);
        }
      } else if (a.full !== undefined && r.stop === 'done') {
        // Nobody chose where it ends: with distance left, a solid wall right ahead would have been a Collision.
        const next = stepSq(w, s.map.h, r.end, u.sz, r.dir), left = (a.full as number) - (more ? 2 * a.n : 0) - r.cost, x = a.from !== undefined && a.from >= 0 ? bodyOf(s, a.from) : null;
        const from: Spot | null = a.dir !== undefined || (a.k === 'slide' && a.from === undefined) ? null : x ? { sq: x.sq, sz: x.sz } : { sq: a.pt ?? -1, sz: 1 };
        if (next >= 0 && !(a.short && x)) tried(g, u, [r.end, next], (gr) => { const y = forcedRun(gr, o, body(r.end, r.z), r.dir, left, from, a.k !== 'pull' && !a.near); return y.path.length ? '' : `${y.stop}|${y.hit}`; });
      }
      return r;
    }
    function ended(): void { if (a.n > 0) g.fire('forcedEnd', { u: u.id, by: a.by, src: a.sid, e: { n: a.n, kind: a.k, how: a.k, ent: a.ent, dir: a.rd + 1, trail: a.trail } }); }
  },

  /** 4.4.10. v: { u, sq (where it falls), z (height it falls from), by, dir?, calm?, air? (a flight has ended here), felt? (features that hurt already in the same movement) }. */
  fall(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u];
    switch (f.step) {
      case 0: {
        if (!on(u)) return g.pop(null);
        tried(g, u, [a.sq], (gr) => fallPlaces(gr, occFor(s, u), a.sq, u.sz, a.z, u.id).places.join());
        const p = fallPlaces(G2(s), occFor(s, u), a.sq, u.sz, a.z, u.id);
        if (!p.places.length) {
          // Nothing below can hold it: the nearest legal place there is.
          const near = nearestPlaces(G2(s), occFor(s, u), u.sz, { sq: a.sq, sz: u.sz }, { u: u.id, pit: sunk(G2(s), a.sq, u.sz, a.z) });
          p.places = near.length ? near : [u.sq]; a.far = 1;
        }
        // Equally near places may differ in height, so that the height waits for the choice.
        a.places = p.places; f.step = 1;
        const by = a.by >= 0 ? s.units[a.by] : null;
        if (a.land !== undefined && p.places.includes(a.land)) { f.v.$ = [String(a.land)]; return; }
        if (p.places.length > 1 && by && human(by.side)) return g.ask(by.side, 'pick', by.id, `${u.name} falls: where?`, p.places.map((q): Choice => ({ id: String(q), label: `${name(s, q)}${depth(s, u, a.z, q)}`, sq: q })), { ent: 'rule.4-4-10', ctx: { u: u.id } });
        f.v.$ = [String(p.places[g.rd(p.places.length, 'where it lands', p.places.map((q) => name(s, q)))])];
        return;
      }
      case 1: {
        if (a.q === undefined) { a.q = Number((take(f) as string[])[0]); a.to = levelAt(s, a.q, u); a.dist = Math.max(0, a.z - a.to); if (!a.dist && a.q !== a.sq) a.far = 1; }
        const q = a.q as Sq, was = u.sq, off = on(u) && u.z <= surface(s, u) ? was : -1;
        if (!cellsOf(s.map.w, q, u.sz).some((c) => s.map.features[G2(s).feat[c]]?.fall) && braced(g, a, u, a.by, lossOf(s, u, a.dist, a.far ?? 0), a.dist, on(u) && !hasCond(u, 'prone') && !noProne(s, u, a))) return;
        take(f);
        if (!on(u)) return g.pop(null);
        // The end of a Push over a ledge, or of a flight, belongs to that movement. Any other fall is one of its own.
        const from = s.stack.at(-2);
        if (!(from && (from.op === 'forced' || from.op === 'move') && from.v.u === u.id)) fresh(u);
        u.sq = q; u.z = a.to; arrive(g, u);
        // Some places have a rule of their own for whoever falls into them, instead of the loss of HP and Prone (11518, 13052).
        const own = cells(s, u).map((c) => s.map.features[G2(s).feat[c]]?.fall).find((x) => x);
        const n = own || a.safe ? 0 : lossOf(s, u, a.dist, a.far ?? 0);
        if (ko(u)) a.down = 1;
        pushed(u, toward(s.map.w, was, q), 'fall');
        g.emit('fall', { u: u.id, from: Math.max(a.z, u.z), to: u.z, n, sq: q, was });
        crossed(g, u, [was, q], { kind: 'fall' });
        g.fire('fell', { u: u.id, by: a.by, e: { n: a.dist, moved: a.far ?? 0, off } });
        f.step = 2;
        if (own) { a.own = 1; g.push('prog', { c: ctx({ self: u.id, own: -1, it: u.id, ent: own.split('#')[0], e: { n: a.dist } }), ps: [{ p: own, i: 0 }] }); return; }
        if (n > 0) g.push('lose', { u: u.id, n, by: a.by, why: 'Falling', ent: 'rule.4-4-10', fall: 1 });
        return;
      }
      case 2: {
        take(f);
        f.step = 3;
        // Whoever is Knocked Out by the fall has become Prone, and slid, already. Whoever was before it slides now (915).
        if (on(u) && (!ko(u) || a.down) && !a.own && !a.safe && !noProne(s, u, a)) down(g, u, a.by, a.dir ?? -1, !!a.calm, 'fall');
        // Each hazard that it lands on, once (836, 905): not what the Push over the ledge has met already.
        a.hz = hazardUnder(s, u).filter((k) => !a.felt?.includes(k));
        return;
      }
      default: {
        take(f);
        const k = (a.hz as number[] | undefined)?.shift();
        if (k !== undefined && on(u)) { g.push('hazard', { u: u.id, feat: k }); return; }
        return g.pop(a.dist);
      }
    }
  },

  /** 14126: whoever stands on this combatant, or `one` of them, is placed in the nearest legal space on the ground, and falls from the height where they were. v: { u, one? }. */
  tumble(g, f) {
    const s = g.s, b = s.units[f.v.u], y = s.units.find((x) => (x.x?.on as { u: Uid } | undefined)?.u === b.id && (f.v.one === undefined || x.id === f.v.one));
    delete f.v.$;
    if (!y) { if (b.x?.ridden && !s.units.some((x) => (x.x?.on as { u: Uid } | undefined)?.u === b.id)) { const { ridden: _, ...x } = b.x; b.x = x; } return g.drop(); }
    // The body is still in the way: they are outside it when they land.
    const G = G2(s), z = y.z, was = on(b) ? cells(s, b) : [], low = on(b) ? b.z : level(G, y.sq, y.sz);
    const l = on(y) ? nearestPlaces(G, occFor(s, y), y.sz, { sq: y.sq, sz: y.sz }, { u: y.id, pit: sunk(G, y.sq, y.sz, low), ok: (q) => level(G, q, y.sz) <= low && !cellsOf(s.map.w, q, y.sz).some((c) => was.includes(c)) }) : [];
    const { on: _, ...x } = y.x!; y.x = x; touch(s); moved(s);
    if (!l.length) return;
    settle(g, y, l, { k: 'fall', z });
  },

  /** Prone or a fall on Slippery Terrain: Slide 2" (2.9.5). v: { u, by, dir }. */
  down(g, f) {
    const v = f.v;
    if (f.step === 0) { f.step = 1; g.push('moment', { h: 'force', c: v.c }); return; }
    if (!Number(take(f) ?? 0)) prone(g, g.s.units[v.u], v.by, v.dir, v.calm, v.ent);
    g.drop();
  },
  slip(g, f) {
    const s = g.s, u = s.units[f.v.u], more = f.v.more as number | undefined;
    if (f.step === 0) {
      f.step = 1;
      if (!on(u)) return g.drop();
      // The wind of 11981 adds its own distance, whatever the ground did.
      if (more === undefined && (!(tagsUnder(s, u) & TAG.slippery) || ignores(s, u.id, 'slippery', { how: 'forced' }))) return g.drop();
      const m = moverOf(s, u);
      if (more === undefined && !feet(s, u).some((c) => slipSq(G2(s), c, m))) return g.drop();
      const by = f.v.by as Uid, own = by >= 0 ? s.units[by] : null;
      g.push('forced', { u: u.id, k: 'slide', d: more ?? 2, by, sid: -1, calm: 1, ...(f.v.dir >= 0 ? { dir: f.v.dir } : own && human(own.side) ? {} : { rnd: 1, reroll: 1 }) });
      return;
    }
    take(f); g.drop();
  },


  /** Teleportation and placement (4.4.5). v: { u, sq, by?, sid?, k?: 'teleport' | 'place', z? }. */
  place(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u];
    if (f.step === 0) {
      if (u.still) return g.pop(null);
      if (a.k === 'teleport' && rooted(s, u, a.by)) { g.emit('note', { u: u.id, k: 'immune', why: 'cannot be teleported', src: a.sid }); return g.pop(null); }
      const was = on(u) ? u.sq : a.sq, high = on(u) && u.z > surface(s, u);
      f.step = 1; fresh(u);
      // To teleport away is to leave an enemy's melee distance as well (R-64).
      const gone = a.k === 'teleport' && a.by === u.id && u.acting && on(u) && anyReact(s, 'left') ? leavers(s, u, a.sq, a.z ?? levelAt(s, a.sq, u), true) : [];
      // Teleported into the air above a pit: level with its rim, and then down, unless something holds the flyer up (1325, 1355).
      const air = a.k === 'teleport' && inPit(G2(s), a.sq, u.sz) && best(s, 'fly', u.id, 'max') !== null;
      u.sq = a.sq; u.at = 'in'; u.z = a.z ?? Math.max(levelAt(s, a.sq, u), air ? 0 : -128);
      arrive(g, u);
      g.emit(a.k === 'place' ? 'place' : 'teleport', { u: u.id, from: was, sq: u.sq, z: u.z, by: a.by });
      crossed(g, u, [was, u.sq], { kind: a.k ?? 'teleport', ...(high ? { air: 1 } : {}) });
      g.fire(a.k === 'place' ? 'placed' : 'teleported', { u: u.id, by: a.by ?? -1, e: {} });
      wakeCheck(g, u, false);
      a.hz = air || u.z > surface(s, u) ? [] : hazardUnder(s, u);
      if (air) a.air = 1;
      if (gone.length) { const x = openSrc(g, { k: 'move', by: u.id, ent: 'act.move', name: 'Teleport', harmful: false, damaging: false, aff: [], tg: [] }); a.gone = x.id; g.push('window', { sid: x.id, w: 'left', mover: u.id, reactors: gone, e: { mover: u.id } }); }
      return;
    }
    take(f);
    if (a.gone !== undefined) { const x = g.srcOpt(a.gone); delete a.gone; if (x && endSrc(g, x)) return; }
    const k = (a.hz as number[]).shift();
    if (k !== undefined && on(u)) { g.push('hazard', { u: u.id, feat: k }); return; }
    if (a.air && on(u) && u.sq === a.sq && !flag(s, 'custom', u.id, { e: { k: 'hover' } })) { delete a.air; g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: -1 }); return; }
    g.pop(1);
  },

  /**
   * A change of Size (633), queued by `attach` and `detach`. v: { u, id? }: `id` is the rule that began, and is taken away again when there is no room for it.
   * No movement, so nothing is entered, left, or provoked. Nobody is displaced.
   */
  resize(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u], was = u.sz, to = sizeNow(s, u), base = u.sz0 ?? was, rule = u.rules.find((r) => r.id === a.id);
    const partly = (): boolean => on(u) && !u.x?.on && stance(G2(s), u.sq, was) === 2;
    const go = (sq: Sq): void => {
      const from = u.sq, high = on(u) && u.z > surface(s, u), held = partly();
      u.sz = to; if (to === base) delete u.sz0; else u.sz0 = base;
      g.drop();
      if (!on(u)) { if (u.fromSq !== undefined) u.fromSq = sq; return moved(s); }
      u.sq = sq;
      const low = surface(s, u), z = u.z;
      // Whoever was held by only a part of the ground, and has none of it beneath the new footprint, falls from the height where they were (1413, R-339).
      u.z = high || held ? Math.max(z, low) : low;
      const falls = held && unsupported(s, u);
      arrive(g, u);
      g.emit('note', { k: 'size', u: u.id, was, now: to, sq, z: u.z });
      if (Math.max(was, to) > 1) g.emit('place', { u: u.id, from, sq, z: u.z, by: rule?.own ?? -1, how: 'size', sz: to });
      wakeCheck(g, u, false);
      g.fire('resized', { u: u.id, e: { n: to - was } });
      if (falls) g.push('fall', { u: u.id, sq, z, by: rule?.own ?? -1 });
    };
    if (f.step === 1) { const q = take(f); return go(Number(q[0])); }
    if (to === was || u.at === 'dead' || u.at === 'gone') return g.drop();
    if (!on(u)) return go(u.fromSq === undefined ? -1 : resizePlaces(G2(s), occFor(s, u), u.fromSq, was, to, u.id).ideal[0] ?? u.fromSq);
    const l = SIZE.room(s, u, to);
    if (l.length === 1) return go(l[0]);
    if (l.length) {
      const why = `${u.name} becomes ${['Small', 'Medium', 'Large', 'Huge'][to]}`;
      if (!human(u.side)) return go(AUTO.square(g, u, l, why));
      f.step = 1;
      return g.ask(u.side, 'square', u.id, `${why}: where?`, l.map((q): Choice => { const n = partly() ? u.z - level(G2(s), q, to) : 0; return { id: String(q), label: `${name(s, q)}${n > 0 ? `, ${n}" down` : ''}`, sq: q }; }), { ent: rule ? C.rules.get(rule.r)?.ent : 'rule.2-6', ctx: { u: u.id, sz: to } });
    }
    if (rule) { g.drop(); g.emit('note', { k: 'noRoom', u: u.id, ent: C.rules.get(rule.r)?.ent, name: C.rules.get(rule.r)?.name }); detach(g, u, (r) => r === rule, 'no room'); return; }
    const near = nearestPlaces(G2(s), occFor(s, u), to, { sq: u.sq, sz: was }, { u: u.id, pit: sunk(G2(s), u.sq, was, u.z) });
    if (!near.length) return g.drop();
    f.step = 1; settle(g, u, near);
  },

  /**
   * Movement granted by a rule: asks for a path, then moves. v: { u, mode, d (half inches), by?, must?, noReflex?, through?, clear?, straight?, steps?, dir?, rnd?, toward?, away?, title?, ent? }.
   * A straight one, or one in a given direction, is a choice among its ends. Result: the result of `move`, or null.
   */
  walk(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u];
    // Somebody else may choose the path of a Move, and of movement that a rule grants (7384).
    if (f.step === 0 && a.ask === undefined) { const k = steered(s, u, 'path'); if (k) { a.ask = k.en.own; spend(g, [k]); } }
    const side = a.ask === undefined ? u.side : s.units[a.ask].side, o: MoveOpts = { ...(a.act ? { act: 1 } : { granted: 1, by: a.by }), ...(a.ability ? { ability: 1 } : {}), through: !!a.through, clear: !!a.clear, ...(a.steps ? { steps: true, toward: a.toward, away: a.away } : {}), ...(a.ask === undefined ? {} : { careful: true }) };
    if (f.step === 0) {
      // Whoever chooses the way sees the ground as their own party knows it.
      if (a.ask !== undefined && human(side)) (u.x ??= {}).eyes = side;
      if (moveNo(s, u, a.mode, o)) return none();
      f.step = 1;
      const title = (t: string): string => (a.title ?? (a.ask === undefined ? t : `${u.name}: ${t}`)) as string;
      if (a.straight || a.rnd || a.dir !== undefined) {
        let l = lineWays(s, u, moverOf(s, u, a.mode, { ...o, speed: a.d }), a as any);
        if (a.rnd && l.length) { let d: number; do d = g.roll(8, 'Random Direction', { u: u.id, dir: 1 }) - 1; while (!l.some((w) => w.dir === d)); l = l.filter((w) => w.dir === d); }
        if (a.must || !human(side)) { const m = Math.max(...l.map((w) => w.path.length)); l = l.filter((w) => w.path.length === m); }
        if (!l.length) return none();
        if (!human(side)) { const safe = l.filter((w) => !dangers(s, u, w.path.map((p) => p[0]), true)), x = safe.length ? safe : l; f.v.$ = { path: x[g.rd(x.length, 'direction', x.map((w) => DIR_NAMES[w.dir]))].path }; return; }
        if (a.must && l.length === 1) { f.v.$ = { path: l[0].path }; return; }
        a.ways = l.map((w) => w.path);
        return g.ask(side, 'pick', u.id, title('Move'), [...(a.must ? [] : [{ id: 'no', label: 'Stay' }]), ...l.map((w, i): Choice => ({ id: String(i), label: `${DIR_NAMES[w.dir]}, ${inches(s, [u.sq, ...w.path.map((p) => p[0])])}"${dangers(s, u, w.path.map((p) => p[0]), true)}`, sq: w.end }))], { ent: a.ent, ctx: { u: u.id } });
      }
      if (a.must && !reach(known(s, u), occFor(s, u), moverOf(s, u, a.mode, { ...o, speed: a.d }), a.d).order.some((q) => q !== u.sq && !goalNo(s, u, a as any, q))) { if (a.fall) { f.v.$ = { path: a.fall }; return; } return none(); }
      if (!human(side)) { const p = AUTO_PATH.pick(g, u, a as any); if (!p.length) return none(); f.v.$ = { path: p }; return; }
      return g.ask(side, 'pick', u.id, title(a.mode === 'shift' ? 'Shift' : 'Move'), a.must ? [] : [{ id: 'no', label: 'Stay' }], { domain: 'path', ent: a.ent, ctx: { mode: a.mode, max: a.d, ...o, toward: a.toward, away: a.away } });
    }
    if (f.step === 1) {
      const r = take(f), path = Array.isArray(r) ? a.ways?.[Number(r[0])] : r?.path;
      delete a.ways;
      if (!path?.length) return none();
      f.step = 2;
      g.push('move', { u: u.id, mode: a.mode, path, max: a.d, ...(a.act ? { act: 1 } : { granted: 1, by: a.by }), ...(a.ability ? { ability: 1 } : {}), ...(a.through ? { through: true } : {}), ...(a.clear ? { clear: true } : {}), ...(a.steps ? { steps: true, toward: a.toward, away: a.away } : {}), ...(a.move && !a.noReflex ? { move: 1 } : {}) });
      return;
    }
    const got = take(f); if (u.x?.eyes !== undefined) delete u.x.eyes;
    g.pop(got);
    function none(): void { if (u.x?.eyes !== undefined) delete u.x.eyes; g.pop(null); }
  },
});

/** How combatants without a controller use movement that a rule grants. src/monsters sets it. */
export const AUTO_PATH: { pick: (g: G, u: Unit, a: { mode: Mode; d: Half; by?: Uid; through?: boolean; clear?: boolean; steps?: boolean; toward?: Uid; away?: Uid }) => PathStep[] } = { pick: () => [] };
/** Every end of a straight way within `d`: of all eight directions, or of one (R-03). With a goal, every square of it comes closer, or goes farther away. */
function lineWays(s: State, u: Unit, m: Mover, a: { d: Half; dir?: number; toward?: Uid; away?: Uid }): { dir: number; path: PathStep[]; end: Sq }[] {
  const g = known(s, u), o = occFor(s, u), out: { dir: number; path: PathStep[]; end: Sq }[] = [];
  const to = a.toward !== undefined && a.toward >= 0 ? a.toward : a.away !== undefined && a.away >= 0 ? a.away : -1, x = to >= 0 ? bodyOf(s, to) : null, sign = to === a.toward ? 1 : -1;
  if (x && x.sq < 0) return out;
  for (let d = 0; d < 8; d++) if (a.dir === undefined || a.dir === d) {
    const path: PathStep[] = [];
    for (let at = u.sq; ;) {
      const q = stepSq(g.w, g.h, at, u.sz, d);
      if (q < 0 || (x && sign * (distHalf(g.w, x.sq, x.sz, at, u.sz) - distHalf(g.w, x.sq, x.sz, q, u.sz)) <= 0)) break;
      path.push([q, m.mode === 'fly' ? 'f' : 'w']);
      const v = verifyPath(g, o, m, path, a.d);
      if (v.ok) out.push({ dir: d, path: path.slice(), end: q }); else if (v.at < path.length) break;
      at = q;
    }
  }
  return out;
}

/** Knocks someone Prone, with the direction of travel for Slippery Terrain (2.9.5). */
export function prone(g: G, u: Unit, by: Uid, dir = -1, calm = false, ent = 'cond.prone', src: Src | null = null): boolean {
  if (!on(u) || (u.hp <= 0 && u.kind !== 'hero')) return false;

  const fresh = addCond(g, u, 'prone', { by, ent: ent === 'fall' ? 'rule.4-4-10' : ent, dir, calm, src });
  if (!fresh && ent === 'fall' && !calm && tagsUnder(g.s, u) & TAG.slippery) g.then('slip', { u: u.id, by, dir });
  return fresh;
}
/** Prone from a rule of the battlefield. Whoever has a Reaction to it is asked first (2621). */
function down(g: G, u: Unit, by: Uid, dir: number, calm = false, ent = 'cond.prone'): void {
  const c = { u: u.id, by, e: { kind: 'prone', ent: ent === 'fall' ? 'rule.4-4-10' : ent } };
  if (on(u) && !hasCond(u, 'prone') && FORCE.due(g, c)) g.push('down', { u: u.id, by, dir, calm, ent, c }); else prone(g, u, by, dir, calm, ent);
}
const baseCost = (s: State, a: Sq, b: Sq, mode: Mode): Half => { const w = s.map.w, dx = Math.abs((a % w) - (b % w)), dy = Math.abs(((a / w) | 0) - ((b / w) | 0)), n = Math.max(dx, dy); return mode === 'shift' ? 2 * n : 2 * n + Math.min(dx, dy); };
/** How far a Push, Pull, or Slide goes in inches, and how much farther its maker may let it go (3079, 4717, 4833, 7112). */
function shoved(s: State, u: Unit, a: Record<string, any>, src: Src | null): [number, number] {
  if (!anyHas(s, 'forcedOn') && !anyHas(s, 'forcedBy')) return [a.d, 0];
  const by = a.calm || a.by === undefined ? -1 : a.by as Uid, e = { kind: a.k, ent: a.ent ?? src?.ent, d: a.d };
  let d = a.d + sum(s, 'forcedOn', u.id, { src, by, tgt: by, e }), may = 0;
  if (by >= 0) for (const x of mods(s, 'forcedBy', by, { src, by: u.id, tgt: u.id, e })) if (x.m.type === 'may') may += amount(x); else d += amount(x);
  d = Math.max(0, d);
  return [d, d > 0 ? may : 0];
}
/** Steps of a forced way to the first square at which the rule of a zone could end the movement (op `halt`), or all of them. */
/** The way of a Slide to a place that a rule names (4603). */
function beeline(s: State, u: Unit, goal: Sq): ForcedRun {
  const w = s.map.w, path: Sq[] = [], tx = goal % w, ty = (goal - tx) / w;
  let x = u.sq % w, y = (u.sq - x) / w;
  const dir = Math.max(0, DX.findIndex((a, i) => a === Math.sign(tx - x) && DY[i] === Math.sign(ty - y)));
  while (x !== tx || y !== ty) { x += Math.sign(tx - x); y += Math.sign(ty - y); path.push(y * w + x); }
  return { dir, direct: true, path, end: goal, z: levelAt(s, goal, u), cost: Math.round(2 * inches(s, [u.sq, ...path])), stop: 'done', collision: false, hit: -1, over: -1 } as ForcedRun;
}
function pausesAt(s: State, u: Unit, path: Sq[]): number {
  const zs = hooks(s, 'enters').filter((x) => x.en.z !== undefined && x.t.halts).map((x) => ({ in: new Set(zoneCells(s, s.zones[x.en.z!])), any: !!x.t.spec.inside }));
  if (!zs.length) return path.length;
  const inside = (q: Sq, z: Set<Sq>): boolean => cellsOf(s.map.w, q, u.sz).some((c) => z.has(c));
  for (let i = 0; i < path.length; i++) if (zs.some((z) => inside(path[i], z.in) && (z.any || !inside(i ? path[i - 1] : u.sq, z.in)))) return i + 1;
  return path.length;
}
export const levelAt = (s: State, sq: Sq, u: Unit): number => (u.x?.on ? surface(s, { ...u, sq }) : level(G2(s), sq, u.sz));
/** Does a way over these squares change its direction? */
const bends = (s: State, l: Sq[]): boolean => l.some((q, i) => i > 1 && dirOf(s.map.w, l[i - 1], q) !== dirOf(s.map.w, l[i - 2], l[i - 1]));
/** How far it is over these squares: 1" each, and 1.5" for a diagonal (1329). */
const inches = (s: State, l: Sq[]): number => l.reduce((n, q, i) => n + (i ? (dirOf(s.map.w, l[i - 1], q) & 1 ? 1.5 : 1) : 0), 0);
/** The hazards and zones that someone enters on these squares, as a key, or as words for a button. */
function dangers(s: State, u: Unit, path: Sq[], words = false): string {
  const g = G2(s), out = new Set<string>();
  for (const q of path) { const l = feet(s, u, q); for (const c of cellsOf(s.map.w, q, u.sz)) {
    const k = l.includes(c) ? g.feat[c] : -1, ft = k >= 0 && g.tags[c] & TAG.dangerous ? s.map.features[k] : undefined;
    if (ft?.hazard) out.add(words ? ft.hazard.name ?? ft.name : `f${k}`);
    for (const x of s.zones) if ((!words || x.hazard) && zoneCells(s, x).includes(c)) out.add(words ? x.name : `z${x.id}`);
  } }
  return !out.size ? '' : words ? `, through ${[...out].join(' and ')}` : [...out].sort().join();
}
const name = (s: State, q: Sq): string => `${String.fromCharCode(65 + ((q % s.map.w) % 26))}${((q / s.map.w) | 0) + 1}`;
/** Remembers how somebody was last moved against their will: `slide { dir: 'last' }`, and the fact `how` of a Prone that follows (915, 11981). */
const pushed = (u: Unit, dir: number, k: string, sid = -1): void => { (u.x ??= {}).force = { dir, k, sid }; };
/** `moved`: no legal place lay below, so that the nearest one had to do (2182). */
const noProne = (s: State, u: Unit, a: Record<string, any>): boolean => flag(s, 'custom', u.id, { by: a.by, e: { k: 'noFallProne', d: a.dist, moved: a.far ?? 0 } });
/** The window of a fall that would cost HP or make somebody Prone, once, on a Source of its own. True while it is open. Afterwards `safe` says whether a Reaction has prevented both. */
function braced(g: G, a: Record<string, any>, u: Unit, by: Uid, hp: number, inches: number, lies: boolean): boolean {
  if (a.brace === undefined) {
    a.brace = -1;
    if ((!hp && !lies) || !anyReact(g.s, 'fall')) return false;
    const x = openSrc(g, { k: 'rule', by, ent: 'rule.4-4-10', name: 'Falling', harmful: false, damaging: false, tg: [u.id], aff: [u.id] });
    a.brace = x.id;
    g.push('window', { sid: x.id, w: 'fall', e: { n: inches } });
    return true;
  }
  const x = a.brace >= 0 ? g.srcOpt(a.brace) : null;
  a.brace = -1;
  if (!x) return false;
  if (x.cancelled) a.safe = 1;
  return endSrc(g, x);
}
/** How far down a landing lies, for whoever chooses it (1417). The Chasm has no depth to tell: whoever falls into it is gone (13052). */
const depth = (s: State, u: Unit, z: number, q: Sq): string => { const n = z - levelAt(s, q, u); return n > 0 && !bottomless(G2(s), q, u.sz) ? `, ${n}" down` : ''; };
const lossOf = (s: State, u: Unit, inches: number, moved = 0): number => (flag(s, 'custom', u.id, { e: { k: 'noFallLoss', d: inches, moved } }) ? 0 : fallLoss(inches));
/** The direction from one square to another, of the eight the nearest, or -1 for the same square. */
function toward(w: number, a: Sq, b: Sq): number {
  const x = (b % w) - (a % w), y = ((b / w) | 0) - ((a / w) | 0), i = Math.abs(x), j = Math.abs(y), p = 2 * i < j ? 0 : Math.sign(x), q = 2 * j < i ? 0 : Math.sign(y);
  return a === b ? -1 : DX.findIndex((d, k) => d === p && DY[k] === q);
}
/** Dangerous features under a combatant that stands on the ground. */
export function hazardUnder(s: State, u: Unit): number[] {
  const g = G2(s), out: number[] = [];
  if (on(u)) for (const c of feet(s, u)) { const k = g.feat[c]; if (k >= 0 && g.tags[c] & TAG.dangerous && s.map.features[k].hazard && !out.includes(k)) out.push(k); }
  return out;
}
/** Legal squares for a teleport or a placement by a rule (4.4.5). `of` is the centre of the distance, and `air` adds the empty air above a pit, for those who can fly (1355). */
export function teleSquares(s: State, u: Unit, o: { d: Half; of?: Unit; los?: boolean; /** The entry that teleports: a Power may find a wall where others find none (4726). */ ent?: string; /** Who makes the teleport and must see the place (R-198). */ by?: Unit; /** Not beside an enemy (6070). */ clear?: boolean; near?: { u: Unit; d: Half }; air?: boolean }): Sq[] {
  const g = G2(s), oc = occFor(s, u), of = o.of ?? u, by = o.by ?? of, out: Sq[] = [], may = TELE.test(s, u, by.id, !!o.clear);
  if (!on(of) || !may) return out;
  const was = u.sq, at = u.at;
  for (let q = 0; q < g.n; q++) {
    if (q === was && at === 'in') continue;
    const x = Math.abs((q % g.w) - (of.sq % g.w)), y = Math.abs(((q / g.w) | 0) - ((of.sq / g.w) | 0));
    if (Math.max(x, y) * 2 > o.d + 8) continue;
    if (!canPlace(g, oc, q, u.sz, u.id, o.air)) continue;
    const t: Unit = { ...u, sq: q, at: 'in' };
    const b: Unit = of.id === u.id ? { ...u, sq: was } : of;
    if (dist(s, b, t) > o.d) continue;
    if (o.near && dist(s, o.near.u, t) > o.near.d) continue;
    // Whoever the distance is measured from needs one square that is both near enough and in LOS (608).
    if (o.los !== false && !cellsOf(g.w, q, u.sz).some((c) => losToSq(s, by, c, by.id === of.id ? o.d : 999, o.ent))) continue;
    if (may(q)) out.push(q);
  }
  return out;
}
/** Can nobody, or not this one, teleport the combatant (4397, 7274)? Whoever cannot move does not choose to teleport either, but others may still teleport them (1309). */
const rooted = (s: State, u: Unit, by: Uid = -1): boolean => (anyHas(s, 'noTeleport') && flag(s, 'noTeleport', u.id, { by, tgt: by, e: { granted: by === u.id ? 0 : 1 } })) || (by === u.id && flag(s, 'noMove', u.id));
/** Their own teleport is a willing movement: whatever keeps them from going closer, farther, or in keeps it from ending there (1884, 2990, 13276). */
PATHS.to = (s, u, x, max) => {
  const o = 'kind' in x && 'held' in x, sq = x.sq;
  if (sq < 0) return [];
  // What a combatant moves without touching it goes through the air.
  const m = o ? { ...moverOf(s, u, 'fly'), sq, sz: 1 as const, z: G2(s).elev[sq], speed: max } : moverOf(s, x as Unit, 'walk'), r = reach(known(s, u), occFor(s, u), m, max), out: Sq[] = [];
  r.cost.forEach((c, q) => { if (c > 0 && c <= max) out.push(q); });
  return out;
};
// "Not adjacent to an enemy": an enemy of whoever makes the teleport (461, R-208).
TELE.test = (s, u, by, clear) => {
  if (rooted(s, u, by)) return null;
  const w = s.map.w, foes = clear ? s.units.filter((t) => t.id !== u.id && on(t) && t.hp > 0 && isEnemy(s, s.units[by] ?? u, t)) : [], m = by === u.id && on(u) ? moverOf(s, u) : null, shut = m?.shut.length ? new Set(m.shut) : null, was = u.sq;
  return (q) => !(m?.tethers.length && (!held(w, m, was, q) || !farOff(w, m, q))) && !(shut && cellsOf(w, q, u.sz).some((c) => shut.has(c))) && !foes.some((t) => bandsFlat(w, q, u.sz, t.sq, t.sz) <= 1);
};
TELE.big = (s, u, max, los, clear, air, ent) => teleSquares(s, u, { d: max, los, clear, air, ent });
export { unitsIn };
