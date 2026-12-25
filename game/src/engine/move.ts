// Everything that changes where a combatant stands: Moves, Shifts, Climbs, Jumps, forced movement, falls, and teleports (4.4, 2.9),
// and what follows from it: Reflex Attacks, hazards, slipping, waking, and losing Hidden.
import { REVEAL } from './attack.ts';
import { defOps, take, type G } from './core.ts';
import { closeSrc, ctx, anyReact, ectx, openSrc, type CheckResult } from './flow.ts';
import { canPlace, cellsOf, DIR_NAMES, dirOf, fallLoss, fallPlaces, forcedRun, forcedRuns, forcedWays, inPit, isFree, nearestPlaces, resizePlaces, stance, stepSq, unitsIn, type Forced, type ForcedRun, type Spot } from './geom.ts';
import { moverFor, stepCost, verifyPath, type Mover, type StepInfo, type Tether } from './path.ts';
import { C } from './content.ts';
import { best, flag, hasCond, mods, amount } from './query.ts';
import { cells, dist, G2, inMeleeAt, losToSq, moved, occ, on, revealed, sightMax, surface, tagsUnder, unseen, view, zoneCells } from './space.ts';
import { terms } from './roll.ts';
import { AUTO } from './target.ts';
import { addCond, attacksOf, canReact, cond, cut, detach, endCond, freeAp, helpless, hideDistance, human, inWater, isEnemy, ko, reachOf, SIZE, sizeNow, speed, swimming } from './unit.ts';
import { TAG, type Choice, type Half, type PathStep, type Sq, type State, type Uid, type Unit } from './types.ts';

/* --------------------------------------------------------------- the mover */

export type Mode = 'walk' | 'shift' | 'fly' | 'swim' | 'burrow';
export interface MoveOpts { through?: boolean; speed?: Half; careful?: boolean; climb?: boolean }

/** What a combatant's rules do to its movement, for path.ts. */
export function moverOf(s: State, u: Unit, mode: Mode = 'walk', o: MoveOpts = {}): Mover {
  const e = { how: mode }, m: Partial<Mover> = { mode };
  const has = (k: string): boolean => flag(s, 'custom', u.id, { e: { k, how: mode } });
  const num = (k: string): number => { let n = 0; for (const x of mods(s, 'custom', u.id, { e: { k, how: mode } })) n = Math.max(n, amount(x)); return n; };
  for (const x of mods(s, 'moveThrough', u.id, { e })) switch (x.m.raw) { case 'all': m.phase = 'all'; break; case 'thin': m.phase ??= 'thin'; m.noDifficult = true; break; default: m.through = true; }
  for (const x of mods(s, 'ignoreTerrain', u.id, { e })) switch (x.m.raw) {
    case 'natural': m.noNatural = true; break; case 'ice': m.iceGlide = true; break; case 'water': m.water = true; break; case 'slippery': m.noSlip = true; break;
    default: m.noDifficult = true;
  }
  if (best(s, 'swim', u.id, 'max') !== null) m.water = true;
  if (flag(s, 'ignoreHazard', u.id, { e })) m.noDanger = true;
  if (flag(s, 'noTerrainCheck', u.id, { e }) || u.kind === 'monster') m.noCheck = true;
  for (const x of mods(s, 'climbFree', u.id, { e })) { const r = x.m.raw; if (r === 'cheap' || r === undefined || r === 'all') m.climbCheap = true; if (r === 'sure' || r === 'all') m.climbSure = true; if (r === 'any' || r === 'all') m.climbAny = true; }
  if (best(s, 'climb', u.id, 'max') !== null) { m.climbCheap = true; m.climbSure = true; m.climbAny = true; }
  if (flag(s, 'noJump', u.id, { e })) m.noJump = true;
  if (flag(s, 'noClimb', u.id, { e })) m.noClimb = true;
  const jf = best(s, 'jumpFree', u.id, 'max'); if (jf) m.jumpFree = jf * 2;
  const leap = num('leap'); if (leap) m.leap = leap * 2;
  const rise = num('jumpRise'); if (rise) m.jumpRise = Math.max(1, rise);
  if (has('hover')) m.hover = true;
  if (has('windy')) m.windy = true;
  if (has('glide')) m.glide = true;
  if (has('aloneMove')) m.alone = true;
  const w = num('waive') * 2 - (u.used['act:waive'] ?? 0); if (w > 0) m.waive = w;
  if (o.through) m.through = true;
  if (o.careful) m.careful = true;
  if (u.used['act:slip']) m.noSlip = true;
  const tethers: Tether[] = [];
  const f = cond(u, 'frightened');
  if (f?.of !== undefined && f.of >= 0) { const x = s.units[f.of]; if (on(x) && x.hp > 0 && view(s, u, x).ok) tethers.push({ sq: x.sq, sz: x.sz, hold: 'away' }); }
  for (const x of mods(s, 'custom', u.id, { e: { k: 'tether' } })) { const t = s.units[amount(x)]; if (t && on(t)) tethers.push({ sq: t.sq, sz: t.sz, hold: 'near' }); }
  if (tethers.length) m.tethers = tethers;
  const shut = barred(s, u);
  if (shut.length) m.shut = shut;
  const hot = hotCells(s, u);
  if (hot.length) m.hot = hot;
  return moverFor(s, u, { speed: o.speed ?? speedOf(s, u, mode), ...m, prone: hasCond(u, 'prone') });
}
/** Half inches of one Move, or the standard 1" of a Shift. */
export const speedOf = (s: State, u: Unit, mode: Mode): Half => (mode === 'shift' ? shiftOf(s, u) : speed(s, u, mode));
/** Distance of the universal Shift action (Tumble makes it 2"). */
export const shiftOf = (s: State, u: Unit): Half => { let n = 1; for (const x of mods(s, 'custom', u.id, { e: { k: 'shiftAction' } })) n = Math.max(n, amount(x)); return n * 2; };

/** Zones whose rule keeps a combatant out (`custom` k 'barred', read on the entrant with the zone's owner as `by`). */
function barred(s: State, u: Unit): Sq[] {
  const out: Sq[] = [];
  for (const z of s.zones) if (z.v?.bars && flag(s, 'custom', u.id, { by: z.own, e: { k: 'barred', zone: z.id, zr: z.r } })) out.push(...zoneCells(s, z));
  return out;
}
const hotCells = (s: State, u: Unit): Sq[] => { const out: Sq[] = []; for (const z of s.zones) if (z.hazard && z.own !== u.id) out.push(...zoneCells(s, z)); return out; };

/** Why a combatant may not move this way at all, or null. */
export function moveNo(s: State, u: Unit, mode: Mode): string | null {
  if (!on(u)) return 'You are not on the board.';
  if (hasCond(u, 'immobilized')) return 'You are Immobilized.';
  if (helpless(s, u)) return 'You cannot act.';
  if (mode === 'shift') return flag(s, 'noShift', u.id) || flag(s, 'noMove', u.id) ? 'A rule stops you from moving.' : null;
  if (flag(s, 'noMove', u.id)) return 'A rule stops you from moving.';
  if (mode !== 'walk' && best(s, mode, u.id, 'max') === null) return 'You have no such Speed.';
  if (speed(s, u, mode) <= 0) return 'Your Speed is 0".';
  return null;
}
export interface PathArgs { mode: Mode; path: PathStep[]; max?: Half; through?: boolean; toward?: Uid; away?: Uid }
/** Why a declared path is not legal, or null. */
export function pathNo(s: State, u: Unit, a: PathArgs): string | null {
  if (!a.path.length) return 'Choose where to go.';
  const m = moverOf(s, u, a.mode, { through: a.through, speed: a.max });
  const r = verifyPath(G2(s), occ(s), m, a.path, a.max ?? m.speed);
  if (!r.ok) return r.why;
  const end = a.path[a.path.length - 1][0];
  return goalNo(s, u, a, end) ?? EXITS.heldNo(s, u, end);
}
/** Movement that must end closer to, or farther from, someone. */
export function goalNo(s: State, u: Unit, a: { toward?: Uid; away?: Uid }, end: Sq): string | null {
  const far = (t: Uid): number => { const x = s.units[t], was = dist(s, u, x), sq = u.sq; u.sq = end; const d = dist(s, u, x); u.sq = sq; return d - was; };
  if (a.toward !== undefined && a.toward >= 0 && far(a.toward) >= 0) return 'You must end closer.';
  if (a.away !== undefined && a.away >= 0 && far(a.away) <= 0) return 'You must end farther away.';
  return null;
}

/* ---------------------------------------------------------------- arriving */

/** After any change of place: caches, Burning in water (5.9), and Prone in Deep Water (2.9.7). */
export function arrive(g: G, u: Unit): void {
  const s = g.s;
  moved(s);
  if (!on(u)) return;
  if (hasCond(u, 'burning') && inWater(s, u)) endCond(g, u, 'burning', { why: 'water' });
  if (hasCond(u, 'prone') && swimming(s, u)) endCond(g, u, 'prone', { why: 'swimming' });
}
/** Tells zones, Auras, and other rules that a combatant went through these positions, the first being where it started. */
export function crossed(g: G, u: Unit, trail: Sq[], x: Record<string, any> = {}): void {
  g.fire('leaves', { u: u.id, e: { trail, ...x } });
  g.fire('enters', { u: u.id, e: { trail, ...x } });
}
/** Someone who stands on nothing: a flight that ended, a bridge that is gone (4.4.10). */
export const unsupported = (s: State, u: Unit): boolean => on(u) && u.z > surface(s, u) && !flag(s, 'custom', u.id, { e: { k: 'hover' } });

/** 5.9 and 4.4: Hidden ends when a loss condition holds after something has finished. */
REVEAL.check = (g) => { for (const u of g.s.units) if (u.at === 'in' && hasCond(u, 'hidden')) { const why = revealed(g.s, u); if (why) endCond(g, u, 'hidden', { why }); } };

/** A new movement: every Dangerous area may hurt once more. */
const fresh = (u: Unit): void => { for (const k in u.used) if (k.startsWith('mv:')) delete u.used[k]; };

/* ------------------------------------------------------------------ waking */

export function wakeGroup(g: G, n: number, why: string, by: Uid = -1): boolean {
  const s = g.s, gr = s.groups[n - 1];
  if (!gr || gr.awake) return false;
  gr.awake = true;
  g.emit('wake', { g: n, why, by, units: gr.units.filter((x) => s.units[x].at === 'in') });
  g.fire('woke', { u: gr.units.find((x) => s.units[x].at === 'in') ?? -1, by, e: { n, kind: why } });
  return true;
}
/** Would `u`, where it stands, wake this Resting group (9.4)? */
export function wakesBy(s: State, u: Unit, n: number): string | null {
  const gr = s.groups[n - 1];
  if (!gr || gr.awake || !on(u) || u.hp <= 0) return null;
  const hid = hasCond(u, 'hidden');
  for (const id of gr.units) {
    const m = s.units[id];
    if (!on(m) || !isEnemy(s, m, u) || flag(s, 'custom', m.id, { e: { k: 'stillForm' } })) continue;
    const d = dist(s, m, u);
    if (d > 24 || flag(s, 'noWake', u.id, { tgt: m.id, by: m.id, e: { d: d / 2 } })) continue;
    if (d <= 12 && (!hid || d <= hideDistance(s, u) * 2 || flag(s, 'custom', m.id, { e: { k: 'keenWake' } }))) return 'near';
    if (!hid && !unseen(s, m, u) && view(s, m, u, 24).ok) return 'seen';
  }
  return null;
}
export function wakeCheck(g: G, u?: Unit): void {
  const s = g.s;
  if (s.groups.every((x) => x.awake)) return;
  for (const x of u ? [u] : s.units) if (x.at === 'in' && x.hp > 0) for (const gr of s.groups) if (!gr.awake) { const why = wakesBy(s, x, gr.n); if (why) wakeGroup(g, gr.n, why, x.id); }
}

/* ----------------------------------------------------------- the way out */

export interface Exit { kind: string; cells: Sq[]; /** Half inches to go beyond the last square: 2 for an edge, 0 for a zone. */ cost: Half }
/** Set by the scenario module: where a combatant may leave the battlefield, what follows when it does, and who walks along (10, 10.5.9). */
export const EXITS: {
  of: (s: State, u: Unit) => Exit | null; go: (g: G, u: Unit, kind: string) => void;
  /** Escorted NPCs: may the Hero end here, and their walk once it has. */
  heldNo: (s: State, u: Unit, end: Sq) => string | null; follow: (g: G, u: Unit) => void;
} = { of: () => null, go: () => {}, heldNo: () => null, follow: () => {} };
/** Does a combatant that stands with its first square on `sq` touch the way out? */
export const atExit = (s: State, u: Unit, x: Exit, sq: Sq): boolean => cellsOf(s.map.w, sq, u.sz).some((c) => x.cells.includes(c));
/** Why a declared path does not lead out, or null. */
export function exitNo(s: State, u: Unit, a: PathArgs, kind: string): string | null {
  const x = EXITS.of(s, u);
  if (!x || x.kind !== kind) return 'There is no way out here.';
  const m = moverOf(s, u, a.mode, { through: a.through, speed: a.max }), r = a.path.length ? verifyPath(G2(s), occ(s), m, a.path, a.max ?? m.speed) : null;
  if (r && !r.ok) return r.why;
  if (!atExit(s, u, x, a.path.length ? a.path[a.path.length - 1][0] : u.sq)) return 'That is not a way out.';
  return (r?.cost ?? 0) + x.cost > (a.max ?? m.speed) ? 'Too far.' : null;
}

/* ----------------------------------------------------------------- leaving */

/** Enemies that a step takes the mover away from: those who may use Reflex Attack or a rule like it (5.5.4). A square of -1 is beyond the battlefield. */
export function leavers(s: State, u: Unit, sq: Sq, z: number, all = false): Uid[] {
  const out: Uid[] = [];
  for (const e of s.units) {
    if (e.at !== 'in' || e.hp <= 0 || e.side === u.side || !isEnemy(s, u, e)) continue;
    if (!all && (!canReact(s, e) || (e.kind !== 'monster' && freeAp(e) <= 0 && !flag(s, 'costAp', e.id, { e: { kind: 'react.reflex-attack' } })))) continue;
    if (attacksOf(s, e).some((a) => { if (a.how !== 'melee') return false; const r = reachOf(s, e, a.p); return inMeleeAt(s, e, u.sq, u.sz, u.z, r) && (sq < 0 || !inMeleeAt(s, e, sq, u.sz, z, r)); })) out.push(e.id);
  }
  return out;
}

interface MoveArgs {
  u: Uid; mode: Mode; path: PathStep[];
  /** Movement available, in half inches. */
  max: Half;
  /** The Move action itself, which provokes Reflex Attacks (5.5.4). */
  move?: 1; noReflex?: 1; through?: boolean; by?: Uid;
  /** Leaves the battlefield at the end, by this kind of route. */
  exit?: string;
}
interface MoveWork extends MoveArgs { /** Began after the mover's own activation was cut short, so that does not stop it. */ late?: 1; i: number; left: Half; trail: Sq[]; haz: number[]; hz: number[]; sid?: number; ok?: number; stop?: string; info?: StepInfo; from: Sq; dir: number; line: Half; spent: Half; z0: number }

defOps({
  /** Voluntary movement along a declared path (4.4.2 to 4.4.4, 4.4.8, 4.4.9, 2.6.1). Result: { moved: inches, from, done }. */
  move(g, f) {
    const s = g.s, a = f.v as unknown as MoveWork, u = s.units[a.u];
    const src = (): number => (a.sid ??= openSrc(g, { k: 'move', by: u.id, ent: a.mode === 'shift' ? 'act.shift' : 'act.move', name: a.mode === 'shift' ? 'Shift' : 'Move', harmful: false, damaging: false, aff: [], tg: [] }).id);
    for (;;) switch (f.step) {
      case 0: {
        fresh(u); a.i = 0; a.left = a.max; a.trail = [u.sq]; a.haz = []; a.hz = []; a.from = u.sq; a.dir = -1; a.line = 0; a.spent = 0; a.z0 = u.z; if (cut(u)) a.late = 1;
        g.emit('move.start', { u: u.id, mode: a.mode, from: u.sq, path: a.path, z: u.z });
        if (a.move || a.mode === 'shift') g.fire('moveStart', { u: u.id, e: { kind: a.mode } });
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
        if (u.sq !== a.trail[a.trail.length - 1] || !on(u) || helpless(s, u) || (cut(u) && !a.late) || hasCond(u, 'immobilized') || flag(s, 'noMove', u.id)) { a.stop = 'cannot go on'; f.step = 8; break; }
        const m = moverOf(s, u, a.mode, { through: a.through, speed: Math.max(a.max, a.left) });
        const inf = stepCost(G2(s), occ(s), m, u.sq, to, how, u.z);
        const waive = m.waive > 0 && inf.ok ? Math.min(m.waive, inf.cost - baseCost(s, u.sq, to, a.mode)) : 0;
        if (!inf.ok || inf.cost - waive > a.left) { a.stop = inf.ok ? 'no movement left' : inf.why; f.step = 8; break; }
        // The step may be open and the rest of the path closed by what has happened since it was verified: then the movement ends here (650).
        const rest = verifyPath(G2(s), occ(s), m, a.path.slice(a.i), a.left);
        if (!rest.ok) { a.stop = rest.why; f.step = 8; break; }
        if (waive > 0) { inf.cost -= waive; u.used['act:waive'] = (u.used['act:waive'] ?? 0) + waive; }
        a.info = inf;
        if (a.move && !a.noReflex && a.ok !== a.i && u.acting && !flag(s, 'noProvoke', u.id)) {
          a.ok = a.i;
          const who = leavers(s, u, to, inf.z);
          if (who.length) { if (waive > 0) u.used['act:waive'] -= waive; g.push('window', { sid: src(), w: 'leave', mover: u.id, reactors: who, e: { mover: u.id } }); return; }
        }
        f.step = 3;
        break;
      }
      case 12: {
        // The last inch goes over the edge, or the last step ends in the zone.
        take(f);
        const x = on(u) && !helpless(s, u) && (!cut(u) || a.late) ? EXITS.of(s, u) : null;
        if (!x || x.kind !== a.exit || !atExit(s, u, x, u.sq) || a.left < x.cost) { a.stop = 'cannot leave here'; f.step = 8; break; }
        if (a.move && !a.noReflex && a.ok !== a.i && u.acting && !flag(s, 'noProvoke', u.id)) {
          a.ok = a.i;
          const who = leavers(s, u, -1, u.z);
          if (who.length) { g.push('window', { sid: src(), w: 'leave', mover: u.id, reactors: who, e: { mover: u.id } }); return; }
        }
        a.spent += x.cost; a.left -= x.cost;
        f.step = 10;
        EXITS.go(g, u, x.kind);
        return;
      }
      case 3: {
        const inf = a.info!;
        if (!inf.check) { f.step = 5; break; }
        f.step = 4;
        g.push('check', { u: u.id, ab: inf.check, kind: inf.how === 'c' ? 'climb' : 'jump', why: inf.how === 'c' ? 'Climb' : 'Jump', ent: inf.how === 'c' ? 'act.climb' : 'act.jump', against: inf.how === 'c' ? 'climb' : 'jump', e: { n: (inf.cost / 4) | 0 } });
        return;
      }
      case 4: {
        const r = take(f) as CheckResult;
        if (r.ok) { f.step = 5; break; }
        a.stop = a.info!.how === 'c' ? 'Climb failed' : 'Jump failed';
        f.step = 8;
        if (a.info!.how === 'j') {
          const at = shortOf(s, u, a.info!.sq);
          if (at !== u.sq) {
            const z = u.z, low = levelAt(s, at, u);
            u.sq = at; u.z = low; a.trail.push(at); arrive(g, u);
            g.emit('step', { u: u.id, sq: at, z: u.z, how: 'j', cost: a.info!.cost, short: true });
            if (low < z) { const n = lossOf(s, u, z - low); g.emit('fall', { u: u.id, from: z, to: low, n, sq: at }); if (n) g.push('lose', { u: u.id, n, why: 'Falling', ent: 'rule.4-4-10', fall: 1 }); }
          }
        }
        prone(g, u, -1, dirOf(s.map.w, a.trail[0], a.info!.sq));
        return;
      }
      case 5: {
        const inf = a.info!, was = u.sq;
        a.left -= inf.cost; a.spent += inf.cost;
        const d = dirOf(s.map.w, was, inf.sq), len = baseCost(s, was, inf.sq, a.mode);
        a.line = d === a.dir ? a.line + len : len; a.dir = d;
        u.sq = inf.sq; u.z = a.mode === 'fly' ? inf.z : levelAt(s, inf.sq, u);
        a.trail.push(inf.sq);
        (u.x ??= {}).moved = Number(u.x.moved ?? 0) + len / 2;
        u.x.line = a.line / 2; u.x.ldir = a.dir;
        // Every move of this activation, square by square, each after a -1: `run(self, tgt)` reads it.
        if (u.acting) { const t = (u.x.trail ??= []) as Sq[]; if (a.trail.length === 2) t.push(-1, was); t.push(inf.sq); }
        g.emit('step', { u: u.id, from: was, sq: inf.sq, z: u.z, how: inf.how, cost: inf.cost, mode: a.mode });
        arrive(g, u);
        // Going through a Hidden enemy reveals it before anything else (5.9).
        for (const x of inf.over) if (isEnemy(s, u, s.units[x]) && hasCond(s.units[x], 'hidden')) endCond(g, s.units[x], 'hidden', { why: 'walked into', by: u.id });
        for (const c of inf.danger) { const k = s.map.feat[c]; if (k >= 0 && !a.haz.includes(k)) { a.haz.push(k); a.hz.push(k); } }
        g.fire('moveStep', { u: u.id, e: { trail: [was, inf.sq], kind: a.mode, over: inf.over } });
        crossed(g, u, [was, inf.sq], { done: a.haz, kind: a.mode });
        f.step = 6;
        if (a.mode !== 'shift' && anyReact(s, 'enter')) { g.push('window', { sid: src(), w: 'enter', mover: u.id, e: { mover: u.id } }); return; }
        if (g.pending.length) return;
        break;
      }
      case 6: {
        take(f);
        if (!on(u) || ko(u)) { a.stop = 'gone'; f.step = 8; break; }
        const k = a.hz.shift();
        if (k !== undefined) { g.push('hazard', { u: u.id, feat: k }); return; }
        wakeCheck(g, u);
        if (a.info!.slip.length && !u.used['act:slip'] && u.sq === a.info!.sq && !flag(s, 'noTerrainCheck', u.id)) {
          u.used['act:slip'] = 1; f.step = 7;
          g.push('check', { u: u.id, ab: 'DEX', kind: 'slip', why: 'Slippery Terrain', ent: 'rule.2-9-5', against: 'slip' });
          return;
        }
        a.i++; f.step = 1;
        if (g.pending.length) return;
        break;
      }
      case 7: {
        const r = take(f) as CheckResult;
        a.i++; f.step = r.ok ? 1 : 8;
        if (!r.ok) { a.stop = 'slipped'; prone(g, u, -1, a.dir); }
        return;
      }
      case 8: {
        take(f);
        f.step = 9;
        // Nobody may end in somebody else's space (1321): whoever has to stop there is back at the last legal position (1465).
        if (a.stop && a.mode !== 'fly' && a.trail.length > 1 && on(u) && u.sq === a.trail[a.trail.length - 1] && !canPlace(G2(s), occ(s), u.sq, u.sz, u.id, true)) {
          const at = [...a.trail].reverse().find((q) => canPlace(G2(s), occ(s), q, u.sz, u.id, true));
          if (at !== undefined) { u.sq = at; u.z = levelAt(s, at, u); a.trail.push(at); g.emit('step', { u: u.id, sq: at, z: u.z, how: 'w', cost: 0, mode: a.mode, short: true }); arrive(g, u); }
        }
        if (on(u) && a.mode === 'fly' && !flag(s, 'custom', u.id, { e: { k: 'hover' } })) {
          const down = surface(s, u);
          if (canPlace(G2(s), occ(s), u.sq, u.sz, u.id)) { if (u.z !== down) { u.z = down; g.emit('step', { u: u.id, sq: u.sq, z: down, how: 'f', cost: 0, land: true }); arrive(g, u); } } else { g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: -1 }); return; }
        }
        break;
      }
      case 9: {
        take(f);
        f.step = 10;
        // Movement that starts and ends inside one hazard ends in it (2.9.4).
        if (on(u) && !ko(u) && a.trail.length > 1 && u.z === surface(s, u)) { const k = hazardUnder(s, u).find((x) => !a.haz.includes(x)); if (k !== undefined) { a.haz.push(k); f.step = 9; g.push('hazard', { u: u.id, feat: k }); return; } }
        break;
      }
      case 10: {
        f.step = 11;
        g.emit('move.end', { u: u.id, sq: u.sq, z: u.z, from: a.from, why: a.stop, mode: a.mode });
        if (a.sid !== undefined) { const x = g.srcOpt(a.sid); if (x) closeSrc(g, x); }
        if (a.trail.length > 1 && on(u)) EXITS.follow(g, u);
        if (a.trail.length > 1) g.fire('moveEnd', { u: u.id, e: { trail: a.trail, n: Math.floor(a.spent / 2), kind: a.mode, moved: a.trail.length - 1 } });
        g.push('unseen', {});
        return;
      }
      default: take(f); return g.pop({ moved: a.spent / 2, from: a.from, done: !a.stop, steps: a.trail.length - 1 });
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
      const src = openSrc(g, { k: 'hazard', by: -1, ent: 'rule.2-9-4', name: h.name ?? ft.name, noDodge: true, tg: [u.id], aff: [u.id] });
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
   * Push, Pull, and Slide (4.4.6). v: { u, k, d (inches), from (uid) or pt (square), by, sid, dir?, rnd?, collide? (program), c?, noFall? }.
   * Result: { moved: inches, collision, hit, fell }.
   */
  forced(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u];
    const out = (): void => g.pop({ moved: a.n ?? 0, collision: !!a.hitk, hit: a.hit ?? -1, fell: !!a.fell });
    switch (f.step) {
      case 0: {
        const src = g.srcOpt(a.sid);
        if (!on(u) || (src && (src.ward.includes(u.id) || src.dodged[u.id] === 1)) || (!a.sure && flag(s, 'noForced', u.id, { src, by: a.by, tgt: a.by, e: { kind: a.k } }))) { if (on(u)) g.emit('note', { u: u.id, k: 'immune', why: 'cannot be moved', src: a.sid }); return out(); }
        const t: Forced = { sq: u.sq, sz: u.sz, u: u.id, z: u.z, ease: moverOf(s, u, 'walk') }, max = a.d * 2, gr = G2(s), o = occ(s);
        const by = a.by >= 0 ? s.units[a.by] : null, asks = !!by && human(by.side);
        let runs: ForcedRun[];
        if (a.k === 'slide') {
          const dirs = a.dir !== undefined ? [a.dir] : [0, 1, 2, 3, 4, 5, 6, 7];
          runs = dirs.map((d: number) => forcedRun(gr, o, t, d, max));
          if (a.dir === undefined && a.rnd) {
            if (a.reroll) { runs = runs.filter((r) => r.path.length || r.stop === 'drop'); if (!runs.length) return out(); let d: number; do d = g.roll(8, 'Random Direction', { u: u.id, dir: 1 }) - 1; while (!runs.some((r) => r.dir === d)); runs = runs.filter((r) => r.dir === d); } else { const d = g.roll(8, 'Random Direction', { u: u.id, dir: 1 }) - 1; runs = [runs[d]]; }
          }
        } else {
          const from: Spot = a.from !== undefined && a.from >= 0 ? { sq: s.units[a.from].sq, sz: s.units[a.from].sz } : { sq: a.pt, sz: 1 };
          if (from.sq < 0) return out();
          // A player picks every square, so that the way may bend. Without one, the target goes straight away or straight nearer (1361, 1363).
          runs = asks ? forcedWays(gr, o, t, from, max, a.k === 'push', (q) => dangers(s, u, [q])) : forcedRuns(gr, o, t, from, max, a.k === 'push');
        }
        const live = runs.filter((r) => r.path.length || r.stop === 'drop');
        if (!live.length) { const r = runs.find((x) => x.direct) ?? runs[0]; if (!r) return out(); return go(r); }
        const uniq = live.filter((r, i) => live.findIndex((x) => x.end === r.end && x.stop === r.stop && x.over === r.over && x.hit === r.hit && (!asks || dangers(s, u, x.path) === dangers(s, u, r.path))) === i);
        if (uniq.length === 1) return go(uniq[0]);
        if (by && asks) {
          // A way over an edge is chosen together with the place below it, which its controller chooses as well (1417).
          const seen = new Set<string>(), opts: { r: ForcedRun; land: Sq }[] = [];
          const below = (r: ForcedRun): Sq[] => { const l = r.stop === 'drop' ? fallPlaces(gr, o, r.over, u.sz, r.path.length ? r.z : u.z, u.id).places : []; return l.length ? l : [-1]; };
          for (const r of uniq) for (const land of below(r)) { const k = land < 0 ? '' : `${r.end}|${land}|${dangers(s, u, r.path)}`; if (k && seen.has(k)) continue; seen.add(k); opts.push({ r, land }); }
          if (opts.length < 2) return go(opts[0].r);
          a.runs = opts; f.step = 1;
          return g.ask(by.side, 'pick', by.id, `${a.k === 'push' ? 'Push' : a.k === 'pull' ? 'Pull' : 'Slide'} ${u.name}: which way?`, opts.map(({ r, land }, i): Choice => ({ id: String(i), label: `${bends(s, [u.sq, ...r.path, ...(land < 0 ? [] : [r.over])]) ? `Round a corner to ${name(s, r.end)}` : DIR_NAMES[r.dir]}, ${r.path.length}"${r.collision ? `, Collision${r.hit >= 0 ? ` with ${s.units[r.hit].name}` : ''}` : r.stop !== 'drop' ? '' : land < 0 ? ', over the edge' : `, over the edge to ${name(s, land)}`}${dangers(s, u, r.path, true)}`, sq: land < 0 ? r.end : land })), { ent: 'rule.4-4-6', ctx: { u: u.id } });
        }
        const c = a.k === 'slide' ? uniq : uniq.filter((r) => r.direct);
        const l = c.length ? c : uniq;
        return go(l[g.rd(l.length, 'direction', l.map((r) => DIR_NAMES[r.dir]))]);
      }
      case 1: { const x = (a.runs as { r: ForcedRun; land: Sq }[])[Number((take(f) as string[])[0])]; if (x.land >= 0) a.land = x.land; return go(x.r); }
      case 2: {
        take(f);
        const k = (a.hz as number[]).shift();
        if (k !== undefined && on(u) && !ko(u)) { g.push('hazard', { u: u.id, feat: k }); return; }
        f.step = 3;
        if (a.over !== undefined && on(u)) { a.fell = 1; g.push('fall', { u: u.id, sq: a.over, z: a.z, by: a.by, dir: a.rd, calm: a.calm, ...(a.land !== undefined ? { land: a.land } : {}) }); return; }
        return;
      }
      case 3: {
        take(f);
        f.step = 4;
        if (a.collide && a.hitk && a.c) g.push('prog', { c: { ...a.c, it: u.id, names: { ...a.c.names, hit: a.hit ?? -1 } }, ps: [{ p: a.collide, i: 0 }] });
        return;
      }
      default: take(f); return out();
    }
    function go(r: ForcedRun): void {
      delete a.runs;
      const was = u.sq, trail = [was, ...r.path];
      fresh(u);
      a.n = r.cost / 2; a.rd = r.dir; a.z = u.z;
      if (r.path.length) {
        u.sq = r.end; u.z = Math.max(r.z, r.stop === 'drop' ? r.z : r.z); a.z = u.z;
        arrive(g, u);
      }
      g.emit('forced', { u: u.id, k: a.k, by: a.by, from: was, path: r.path, sq: u.sq, z: u.z, stop: r.stop, dir: r.dir, src: a.sid });
      a.hz = [];
      for (const sq of r.path) for (const c of cellsOf(s.map.w, sq, u.sz)) { const k = s.map.feat[c]; if (k >= 0 && G2(s).tags[c] & TAG.dangerous && !a.hz.includes(k)) a.hz.push(k); }
      if (r.collision) { a.hitk = r.stop; a.hit = r.hit; g.emit('collision', { u: u.id, by: a.by, with: r.hit, src: a.sid }); g.fire('collided', { u: u.id, by: a.by, tgt: r.hit, src: a.sid, e: { n: a.n, kind: r.stop } }); }
      if (r.stop === 'drop') a.over = r.over;
      if (r.path.length) { crossed(g, u, trail, { kind: 'forced' }); g.fire('forcedEnd', { u: u.id, by: a.by, src: a.sid, e: { n: a.n, kind: a.k } }); wakeCheck(g, u); }
      f.step = 2;
    }
  },

  /** 4.4.10. v: { u, sq (where it falls), z (height it falls from), by, dir?, calm? }. */
  fall(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u];
    switch (f.step) {
      case 0: {
        if (!on(u)) return g.pop(null);
        const p = fallPlaces(G2(s), occ(s), a.sq, u.sz, a.z, u.id);
        a.to = p.z; a.dist = p.dist;
        if (!p.places.length) {
          // Nothing below can hold it: the nearest legal place there is.
          const near = nearestPlaces(G2(s), occ(s), u.sz, { sq: a.sq, sz: u.sz }, { u: u.id });
          p.places = near.length ? near : [u.sq]; a.to = levelAt(s, p.places[0], u); a.dist = Math.max(0, a.z - a.to);
        }
        a.places = p.places; f.step = 1;
        const by = a.by >= 0 ? s.units[a.by] : null;
        if (a.land !== undefined && p.places.includes(a.land)) { f.v.$ = [String(a.land)]; return; }
        if (p.places.length > 1 && by && human(by.side)) return g.ask(by.side, 'pick', by.id, `${u.name} falls: where?`, p.places.map((q): Choice => ({ id: String(q), label: name(s, q), sq: q })), { ent: 'rule.4-4-10', ctx: { u: u.id } });
        f.v.$ = [String(p.places[g.rd(p.places.length, 'where it lands', p.places.map((q) => name(s, q)))])];
        return;
      }
      case 1: {
        const q = Number((take(f) as string[])[0]), was = u.sq;
        u.sq = q; u.z = a.to; arrive(g, u);
        const n = lossOf(s, u, a.dist);
        g.emit('fall', { u: u.id, from: a.z, to: u.z, n, sq: q, was });
        crossed(g, u, [was, q], { kind: 'fall' });
        g.fire('fell', { u: u.id, by: a.by, e: { n: a.dist } });
        f.step = 2;
        if (n > 0) g.push('lose', { u: u.id, n, by: a.by, why: 'Falling', ent: 'rule.4-4-10', fall: 1 });
        return;
      }
      case 2: {
        take(f);
        f.step = 3;
        if (on(u) && !ko(u)) prone(g, u, a.by, a.dir ?? -1, !!a.calm, 'fall');
        const k = on(u) && !ko(u) ? hazardUnder(s, u)[0] : undefined;
        if (k !== undefined) g.push('hazard', { u: u.id, feat: k });
        return;
      }
      default: take(f); return g.pop(a.dist);
    }
  },

  /** Prone or a fall on Slippery Terrain: Slide 2" (2.9.5). v: { u, by, dir }. */
  slip(g, f) {
    const s = g.s, u = s.units[f.v.u];
    if (f.step === 0) {
      f.step = 1;
      if (!on(u) || !(tagsUnder(s, u) & TAG.slippery) || flag(s, 'ignoreTerrain', u.id, { e: { kind: 'slippery' } }) || moverOf(s, u).noSlip && !u.used['act:slip']) return g.drop();
      const by = f.v.by as Uid, own = by >= 0 ? s.units[by] : null;
      g.push('forced', { u: u.id, k: 'slide', d: 2, by, sid: -1, calm: 1, ...(f.v.dir >= 0 ? { dir: f.v.dir } : own && human(own.side) ? {} : { rnd: 1, reroll: 1 }) });
      return;
    }
    take(f); g.drop();
  },

  /** Teleportation and placement (4.4.5). v: { u, sq, by?, sid?, k?: 'teleport' | 'place', z? }. */
  place(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u];
    if (f.step === 0) {
      const was = on(u) ? u.sq : a.sq;
      f.step = 1;
      // Teleported into the air above a pit: level with its rim, and then down, unless something holds the flyer up (1325, 1355).
      const air = a.k === 'teleport' && inPit(G2(s), a.sq, u.sz) && best(s, 'fly', u.id, 'max') !== null;
      u.sq = a.sq; u.at = 'in'; u.z = a.z ?? Math.max(levelAt(s, a.sq, u), air ? 0 : -128);
      arrive(g, u);
      g.emit(a.k === 'place' ? 'place' : 'teleport', { u: u.id, from: was, sq: u.sq, z: u.z, by: a.by });
      crossed(g, u, [was, u.sq], { kind: a.k ?? 'teleport' });
      g.fire(a.k === 'place' ? 'placed' : 'teleported', { u: u.id, by: a.by ?? -1, e: {} });
      wakeCheck(g, u);
      a.hz = air ? [] : hazardUnder(s, u);
      if (air) a.air = 1;
      return;
    }
    take(f);
    const k = (a.hz as number[]).shift();
    if (k !== undefined && on(u) && !ko(u)) { g.push('hazard', { u: u.id, feat: k }); return; }
    if (a.air && unsupported(s, u)) { delete a.air; g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: -1 }); return; }
    g.pop(1);
  },

  /**
   * A change of Size (633), queued by `attach` and `detach`. v: { u, id? }: `id` is the rule that began, and is taken away again when there is no room for it.
   * No movement, so nothing is entered, left, or provoked. Nobody is displaced.
   */
  resize(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u], was = u.sz, to = sizeNow(s, u), base = u.sz0 ?? was, rule = u.rules.find((r) => r.id === a.id);
    const go = (sq: Sq): void => {
      const from = u.sq, high = on(u) && u.z > surface(s, u);
      u.sz = to; if (to === base) delete u.sz0; else u.sz0 = base;
      g.drop();
      if (!on(u)) { if (u.fromSq !== undefined) u.fromSq = sq; return moved(s); }
      u.sq = sq;
      const low = surface(s, u);
      u.z = high ? Math.max(u.z, low) : low;
      arrive(g, u);
      g.emit('note', { k: 'size', u: u.id, was, now: to, sq, z: u.z });
      if (Math.max(was, to) > 1) g.emit('place', { u: u.id, from, sq, z: u.z, by: rule?.own ?? -1, how: 'size', sz: to });
      wakeCheck(g, u);
    };
    if (f.step === 1) { const q = take(f); return go(Number(q[0])); }
    if (to === was || u.at === 'dead' || u.at === 'gone') return g.drop();
    if (!on(u)) return go(u.fromSq === undefined ? -1 : resizePlaces(G2(s), occ(s), u.fromSq, was, to, u.id).ideal[0] ?? u.fromSq);
    const l = SIZE.room(s, u, to);
    if (l.length === 1) return go(l[0]);
    if (l.length) {
      const why = `${u.name} becomes ${['Small', 'Medium', 'Large', 'Huge'][to]}`;
      if (!human(u.side)) return go(AUTO.square(g, u, l, why));
      f.step = 1;
      return g.ask(u.side, 'square', u.id, `${why}: where?`, l.map((q): Choice => ({ id: String(q), label: name(s, q), sq: q })), { ent: rule ? C.rules.get(rule.r)?.ent : 'rule.2-6', ctx: { u: u.id, sz: to } });
    }
    if (rule) { g.drop(); g.emit('note', { k: 'noRoom', u: u.id, ent: C.rules.get(rule.r)?.ent, name: C.rules.get(rule.r)?.name }); detach(g, u, (r) => r === rule, 'no room'); return; }
    const near = nearestPlaces(G2(s), occ(s), to, { sq: u.sq, sz: was }, { u: u.id });
    if (near.length) go(near[g.rd(near.length, `where ${u.name} returns to their own Size`, near.map((q) => name(s, q)))]); else g.drop();
  },

  /**
   * Movement granted by a rule: asks for a path, then moves. v: { u, mode, d (half inches), may?, noReflex?, through?, toward?, away?, title?, ent? }.
   * Result: the result of `move`, or null.
   */
  walk(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u];
    if (f.step === 0) {
      if (moveNo(s, u, a.mode === 'walk' && best(s, 'fly', u.id, 'max') !== null ? 'walk' : a.mode)) return g.pop(null);
      f.step = 1;
      if (!human(u.side)) { const p = AUTO_PATH.pick(g, u, a as any); if (!p.length) return g.pop(null); f.v.$ = { path: p }; return; }
      return g.ask(u.side, 'pick', u.id, a.title ?? (a.mode === 'shift' ? 'Shift' : 'Move'), a.must ? [] : [{ id: 'no', label: 'Stay' }], { domain: 'path', ent: a.ent, ctx: { mode: a.mode, max: a.d, through: !!a.through, toward: a.toward, away: a.away } });
    }
    if (f.step === 1) {
      const r = take(f);
      if (Array.isArray(r) || !r?.path?.length) return g.pop(null);
      f.step = 2;
      g.push('move', { u: u.id, mode: a.mode, path: r.path, max: a.d, ...(a.through ? { through: true } : {}), ...(a.move && !a.noReflex ? { move: 1 } : {}) });
      return;
    }
    g.pop(take(f));
  },
});

/** How combatants without a controller use movement that a rule grants. src/monsters sets it. */
export const AUTO_PATH: { pick: (g: G, u: Unit, a: { mode: Mode; d: Half; toward?: Uid; away?: Uid }) => PathStep[] } = { pick: () => [] };

/** Knocks someone Prone, with the direction of travel for Slippery Terrain (2.9.5). */
export function prone(g: G, u: Unit, by: Uid, dir = -1, calm = false, ent = 'cond.prone'): boolean {
  if (!on(u) || (u.hp <= 0 && u.kind !== 'hero')) return false;
  if (flag(g.s, 'custom', u.id, { by, e: { k: ent === 'fall' ? 'noFallProne' : 'none' } })) return false;
  const fresh = addCond(g, u, 'prone', { by, ent: ent === 'fall' ? 'rule.4-4-10' : ent, dir, calm });
  if (!fresh && ent === 'fall' && !calm && tagsUnder(g.s, u) & TAG.slippery) g.then('slip', { u: u.id, by, dir });
  return fresh;
}
const baseCost = (s: State, a: Sq, b: Sq, mode: Mode): Half => { const w = s.map.w, dx = Math.abs((a % w) - (b % w)), dy = Math.abs(((a / w) | 0) - ((b / w) | 0)), n = Math.max(dx, dy); return mode === 'shift' ? 2 * n : 2 * n + Math.min(dx, dy); };
const levelAt = (s: State, sq: Sq, u: Unit): number => { const was = u.sq; u.sq = sq; const z = surface(s, u); u.sq = was; return z; };
/** Does a way over these squares change its direction? */
const bends = (s: State, l: Sq[]): boolean => l.some((q, i) => i > 1 && dirOf(s.map.w, l[i - 1], q) !== dirOf(s.map.w, l[i - 2], l[i - 1]));
/** The hazards and zones that someone enters on these squares, as a key, or as words for a button. */
function dangers(s: State, u: Unit, path: Sq[], words = false): string {
  const g = G2(s), out = new Set<string>();
  for (const q of path) for (const c of cellsOf(s.map.w, q, u.sz)) {
    const k = s.map.feat[c], ft = k >= 0 && g.tags[c] & TAG.dangerous ? s.map.features[k] : undefined;
    if (ft?.hazard) out.add(words ? ft.hazard.name ?? ft.name : `f${k}`);
    for (const x of s.zones) if ((!words || x.hazard) && zoneCells(s, x).includes(c)) out.add(words ? x.name : `z${x.id}`);
  }
  return !out.size ? '' : words ? `, through ${[...out].join(' and ')}` : [...out].sort().join();
}
const name = (s: State, q: Sq): string => `${String.fromCharCode(65 + ((q % s.map.w) % 26))}${((q / s.map.w) | 0) + 1}`;
const lossOf = (s: State, u: Unit, inches: number): number => (flag(s, 'custom', u.id, { e: { k: 'noFallLoss' } }) ? 0 : fallLoss(inches));
/** Dangerous features under a combatant that stands on the ground. */
export function hazardUnder(s: State, u: Unit): number[] {
  const g = G2(s), out: number[] = [];
  if (on(u)) for (const c of cells(s, u)) { const k = s.map.feat[c]; if (k >= 0 && g.tags[c] & TAG.dangerous && s.map.features[k].hazard && !out.includes(k)) out.push(k); }
  return out;
}
/** Where a failed Jump leaves someone: the last legal point before the gap, obstacle, hazard, or landing point (4.4.9). */
function shortOf(s: State, u: Unit, to: Sq): Sq {
  const g = G2(s), o = occ(s), d = dirOf(g.w, u.sq, to);
  let at = u.sq;
  for (let k = 1; ; k++) {
    const q = stepSq(g.w, g.h, u.sq, u.sz, d, k);
    if (q < 0 || q === to || stance(g, q, u.sz) !== 1 || !isFree(g.w, o, q, u.sz, u.id) || levelAt(s, q, u) > u.z) return at;
    if (cellsOf(g.w, q, u.sz).some((c) => g.tags[c] & (TAG.dangerous | TAG.pit))) return at;
    at = q;
  }
}
/** Legal squares for a teleport or a placement by a rule (4.4.5). `of` is the centre of the distance, and `air` adds the empty air above a pit, for those who can fly (1355). */
export function teleSquares(s: State, u: Unit, o: { d: Half; of?: Unit; los?: boolean; near?: { u: Unit; d: Half }; air?: boolean }): Sq[] {
  const g = G2(s), oc = occ(s), of = o.of ?? u, out: Sq[] = [];
  if (!on(of)) return out;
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
    if (o.los !== false && !cellsOf(g.w, q, u.sz).some((c) => losToSq(s, of, c, sightMax(s, of)))) continue;
    out.push(q);
  }
  return out;
}
export { unitsIn };
