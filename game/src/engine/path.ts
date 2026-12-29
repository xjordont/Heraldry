// Voluntary movement in Grid Mode: what one step costs, where a combatant can go, and whether a submitted path is legal.
// Whole numbers only. Movement is counted in half inches. Numbers in brackets are lines of source/Heraldry_RC529.md.
//
// The rules live in two places only: `place`, which says what a footprint finds at one position, and `step`, which judges one step. `verifyPath`,
// `stepCost`, and `reachSlow` use them directly. `reach` walks the same positions from tables, for speed, and the tests hold it to `reachSlow`.
import { bands, bandsFlat, BODY, cellsOf, dirOf, distHalf, DX, DY, fits, footprint, GROUND, hardSq, inMelee, inPit, isFree, level, NO_EASE, NO_TOP, OCC, onBoard, SIDE, slipSq, softSq, stepHalf, stepSq, teamFor, zOf, wallBeside } from './geom.ts';
import type { Ease, Grid, Occ, Spot } from './geom.ts';
import { T_BLOCKING, T_COVER, T_IMPASSABLE, TAG } from './types.ts';
import type { Half, PathStep, SizeCode, Sq, State, Uid, Unit } from './types.ts';
export { buildOcc, emptyOcc, occLift, occPut } from './geom.ts';
export type { Occ } from './geom.ts';

/* ---------------------------------------------------------------- the mover */

export type MoveMode = 'walk' | 'shift' | 'fly' | 'swim' | 'burrow';
/**
 * A source that a combatant cannot willingly approach (Frightened, 1884) or leave (Kraken Venom, 4413). `when` says for each square that a step begins in whether
 * the source holds the mover there, such as "while it is in LOS". Without it, it always does.
 * within: may not go farther than `r` from it, or from the nearest of `cells`; who is farther away already may only come closer (12882, 14289).
 * nearer, farther: every step has to lead that way (2321).
 * end: no movement may end nearer to it than `r`, wherever it leads on the way (RC532 4573).
 */
export interface Tether extends Spot { hold: 'away' | 'near' | 'within' | 'nearer' | 'farther' | 'end'; r?: Half; cells?: Sq[]; when?: (at: Sq) => boolean }

/** Everything about the mover that the engine works out beforehand. `moverFor` fills in the ordinary values. */
export interface Mover extends Ease {
  u: Uid;
  /** Allies share a team: see `teamFor` in geom.ts. */
  team: number;
  /** Starting square and Size (620). */
  sq: Sq;
  sz: SizeCode;
  /** Elevation at the start, in inches (945). Only a flight can start above the surface. */
  z: number;
  /**
   * walk: a Move, on foot, which may Climb and Jump (1315). shift: a Shift, diagonals 1", no Climb or Jump (1341 to 1349). fly: a flying Move (1325).
   * swim: water only, at the Swim speed (929, 7767). burrow: earth only (7728).
   */
  mode: MoveMode;
  /** Movement for one action (1311). It also limits a single Climb or Jump (1395, 1405). */
  speed: Half;
  /** May end a flight in the air, at the height it has reached (4289): above anything but Blocking Terrain and other combatants' squares. */
  hover: boolean;
  /** Strong Gusting Winds: air is Difficult Terrain, so each 1" flown costs 2" (11946). */
  windy: boolean;
  /** Ignores Dangerous Terrain (`ignoreHazard`). */
  noDanger: boolean;
  /** Makes no Check for Slippery Terrain: already made this activation (915), or ignored (2920, 7743). */
  noSlip: boolean;
  /** `noSlip` only because the Check of this activation is made: a fall on Slippery Terrain still Slides them (915), so a failed Jump stops before it. */
  slid?: boolean;
  /** Succeeds on every Terrain Check: any Monster (529, 7703). */
  noCheck: boolean;
  /** Never enters a hazard. A preference, not a rule: try a route with it first, then without (7698). */
  careful: boolean;
  /** Prone: no Climb and no Jump (1317). */
  prone: boolean;
  /** When a Climb and a Jump cost the same, take the Climb: for a combatant whose STR is better than their DEX. */
  strong: boolean;
  /** Cannot Climb (4341), or cannot Jump (1830, 1838, 4341). */
  noClimb: boolean;
  noJump: boolean;
  /** Climbs surfaces that have no handholds (4255, 7730, 7776). */
  climbAny: boolean;
  /** Climbing costs 1" of movement per 1" instead of 2" (2632, 4199, 4255, 7730, 7776). */
  climbCheap: boolean;
  /** Climbs without a STR Check (4255, 7730, 7776). */
  climbSure: boolean;
  /** Longest Jump that needs no DEX Check (4202, 4500, 4865). The cost stays 2" per 1". */
  jumpFree: Half;
  /** Standing Leap: longest Jump that needs no Check and costs 1" per 1" (7763). */
  leap: Half;
  /** Elevation that a Jump may gain: 1" (1407), or more with Springing (4202). */
  jumpRise: number;
  /** May move through enemies (2637, 4289, 7745, 12061). */
  through: boolean;
  /** Cannot move through allies either (4374). */
  alone: boolean;
  /** Small: may move through Large and Huge combatants (631). */
  small: boolean;
  /**
   * thin: passes solid objects up to 1" thick (7735). all: passes terrain and combatants (7745, 4250, 4263). On foot it rises through them at 1" per 1".
   * In flight it goes straight through at its own height, and pays only to reach the surface where it lands.
   */
  phase: 'none' | 'thin' | 'all';
  /** Burrows through natural stone as well (7733). */
  glide: boolean;
  /** Additional cost of natural and weather-made Difficult Terrain that is still waived: beside a Trailblazer, the first 1" of an activation (2920). */
  waive: Half;
  /** The same for Difficult Terrain of any kind: the first 1" of each Move (2474, 4695). Both count the same inch. */
  waiveAny: Half;
  /**
   * What the ground is to this combatant depends on where a step begins, when an Aura that changes it covers a part of the board (5084, 10337, 10482):
   * `at` gives the place in `kinds` for each placement. `stand` puts that into the Mover before every step.
   */
  lands?: { at: Uint8Array; kinds: Land[]; /** Nothing differs but the allowances, so without Difficult Terrain near nothing does. */ soft?: boolean };
  /** Which of `lands.kinds` the Mover holds just now, so that a step on the same ground changes nothing. */
  ground?: number;
  /** Squares that a rule bars this combatant from entering (4603, 4965, 5114). */
  shut: Sq[];
  /** Hazard squares that the Grid does not know, such as a marker or an Aura that harms whoever enters. They count as hazards when routes tie. */
  hot: Sq[];
  /** Areas that do something to this mover when they enter: a failed Jump stops before them (1405). Those of a Monster are in `hot` as well (7698). */
  brink: Sq[];
  /** R-168: may end a movement on a wall. In a path, ['c'] to the same square climbs 1" of the wall beside it, and `cling` is the height at which they hang now. */
  crawls?: boolean;
  cling?: number;
  /** Hazards that reach whoever passes in the air: each square of a flight counts, and not only where it lands (R-334). */
  haze: Sq[];
  /** Areas in which a Climb is easier, from a square of one to a square of the same one: 1 costs 1" per 1", 2 needs no Check, 4 needs no handholds (4659). */
  free: { cells: readonly Sq[]; k: number }[];
  tethers: Tether[];
  /** Hidden combatants whom this movement has walked into: a large mover is still in their space, and goes on through it (1892). */
  found?: readonly Uid[];
}

/** The part of a Mover that an Aura may change from one place to another. */
export type Land = Pick<Mover, 'noDifficult' | 'noNatural' | 'iceGlide' | 'water' | 'wade' | 'easy' | 'grip' | 'rough' | 'noSlip' | 'waive' | 'waiveAny'>;
export const landOf = (m: Mover): Land => ({ noDifficult: m.noDifficult, noNatural: m.noNatural, iceGlide: m.iceGlide, water: m.water, wade: m.wade, easy: m.easy, grip: m.grip, rough: m.rough, noSlip: m.noSlip, waive: m.waive, waiveAny: m.waiveAny });
/** The Mover as it is at `sq`. */
function stand(m: Mover, sq: Sq): void { if (m.lands) { const k = m.lands.at[sq]; if (k !== m.ground) { Object.assign(m, m.lands.kinds[k]); m.ground = k; } } }

/** A Mover with ordinary values: no special movement, on foot, at the printed Speed. The engine passes what the combatant's rules change. */
export function moverFor(s: Pick<State, 'groups'>, u: Unit, over: Partial<Mover> = {}): Mover {
  return {
    ...NO_EASE, u: u.id, team: teamFor(s, u), sq: u.sq, sz: u.sz, z: u.z, mode: 'walk', speed: u.spd, hover: false, windy: false, noDanger: false, noSlip: false,
    noCheck: u.kind === 'monster', careful: false, prone: u.cond.some((c) => c.c === 'prone'), strong: false, noClimb: false, noJump: false, climbAny: false, climbCheap: false,
    climbSure: false, jumpFree: 0, leap: 0, jumpRise: 1, through: false, alone: false, small: u.sz === 0, phase: 'none', glide: false, waive: 0, waiveAny: 0, shut: [], hot: [], brink: [], haze: [], free: [], tethers: [], ...over,
  };
}

/* ----------------------------------------------------------------- reasons */

const WHY = {
  ok: 0, off: 1, step: 2, solid: 3, wall: 4, enemy: 5, ally: 6, marker: 7, shut: 8, level: 9, corner: 10, tether: 11, prone: 12, noClimb: 13, noJump: 14, mode: 15,
  bare: 16, nothing: 17, rise: 18, landing: 19, far: 20, takeoff: 21, uneven: 22, dry: 23, dig: 24, spent: 25, careful: 26, fly: 27, stop: 28, floor: 29,
} as const;
const REASONS = [
  '', 'That square is off the battlefield.', 'That is not one straight step.', 'Impassable Terrain is in the way.', 'Blocking Terrain is in the way.',
  'An enemy is in the way.', 'A combatant is in the way.', 'A marker is in the way.', 'A rule bars that square.', 'That change of elevation needs a Climb or a Jump.',
  'Both ways around that corner are closed.', 'A rule stops you from willingly moving that way.', 'A Prone combatant cannot Climb or Jump.', 'This combatant cannot Climb.',
  'This combatant cannot Jump.', 'Only a Move on foot can include a Climb or a Jump.', 'That surface has nothing to climb by.', 'There is nothing to climb there.',
  'A Jump cannot gain that much elevation.', 'The landing point is not legal.', 'That is farther than one Move allows.', 'You need a legal place to stand before you Climb or Jump.',
  'Part of the space would hang over a drop.', 'Only water can be swum across.', 'This ground cannot be burrowed through.', 'There is not enough movement left.', 'A hazard is there.',
  'Only a flying Move goes through the air.', 'You cannot stop there.', 'There is no air below to sink into.',
];

/* ------------------------------------------------- what one position holds */

/** What the last call of `place` found. */
const P = {
  /** Why the mover may not walk there, or 0. */
  no: 0,
  /** The whole footprint is in a pit. Only someone already in it may be there. */
  pit: false,
  /** Bits: 1 some of it is Impassable Terrain with a top to stand on, 2 some of it is a chasm or a pit. Nobody ends a flight in the air above either (937, R-255). */
  over: 0,
  lvl: 0, ramp: false,
  /** Height that a Climb across it must reach. NO_TOP when nobody can tell. */
  top: 0,
  /** Height that a Jump must clear: raised surfaces, but not Impassable Terrain, which a Jump may cross whatever its height (844, 1409). NO_TOP for Blocking Terrain. */
  hop: 0,
  /** Lowest altitude at which a flyer passes, and at which one may stop in the air. NO_TOP where Blocking Terrain forbids it. */
  air: 0, sky: 0,
  /** Holds Blocking Terrain. */
  wall: false,
  /** Can only be crossed in the course of a Climb: a low obstacle that can be climbed, or a space partly over a drop. */
  hang: false,
  /** Something to climb by. */
  grip: false,
  /** Costs double, and whether only natural Difficult Terrain makes it so. */
  hard: false, soft: false,
  /** 0, or how much worse a route is for passing here: hazards 4, Slippery Terrain 2. */
  risk: 0,
  /** Terrain allows ending there. */
  end: false,
};
const R_HAZARD = 4; const R_CHECK = 2;
/** Surfaces that a Burrow cannot pass although they are Open: worked stone, wood, and structures (7728). */
const WORKED = new Set(['floor', 'courtyard', 'walkway', 'road', 'bridge', 'stair', 'platform', 'tower', 'building', 'threshold']);
const solidAt = (g: Grid, x: number, y: number): boolean => x < 0 || y < 0 || x >= g.w || y >= g.h || (g.type[y * g.w + x] >= T_IMPASSABLE && !(g.tags[y * g.w + x] & TAG.pit));
/** A solid square with open squares on two opposite sides is 1" thick. */
function thin(g: Grid, c: Sq): boolean {
  const x = c % g.w; const y = (c / g.w) | 0;
  return (!solidAt(g, x - 1, y) && !solidAt(g, x + 1, y)) || (!solidAt(g, x, y - 1) && !solidAt(g, x, y + 1));
}
/** Earth, soil, sand, mud, or snow, and for Earth Glide natural stone (7728, 7733). */
function diggable(g: Grid, c: Sq, glide: boolean): boolean {
  const t = g.tags[c];
  if (t & (TAG.indoors | TAG.bridge | TAG.door | TAG.pit | TAG.shallow | TAG.deep) || g.body[c]) return false;
  if (g.type[c] > T_COVER) return glide && !!(t & TAG.natural);
  const f = g.feat[c] >= 0 ? g.map.features[g.feat[c]] : undefined;
  return !!(t & TAG.natural) || !f?.sem?.some((s) => WORKED.has(s));
}
/** Looks at every square under a footprint, which must be on the board. The result is in P. */
function place(g: Grid, m: Mover, sq: Sq): void {
  const f = footprint(g.w, m.sz); const n = f.length;
  let lo = 127; let hi = -128; let ramp = false; let pits = 0; let solid = 0; let wall = 0; let thick = 0; let fast = 0; let top = -128; let hop = -128; let air = -128; let sky = -128;
  let grip = m.climbAny; let hard = false; let firm = false; let dang = false; let slip = false; let dry = false; let stone = false;
  for (let i = 0; i < n; i++) {
    const c = sq + f[i]; const ty = g.type[c]; const tg = g.tags[c]; const pit = tg & TAG.pit; const e = g.low[c]; const t = g.top[c]; let pass = e; let over = e;
    if (e < lo) lo = e; if (e > hi) hi = e;
    if (ty >= T_IMPASSABLE && !pit) {
      const slim = m.phase === 'thin' && thin(g, c);
      if (m.phase === 'thin' && !slim && ty > thick) thick = ty;
      if (ty === T_BLOCKING) { wall++; over = NO_TOP; if (!slim) pass = NO_TOP; } else solid++;
      // Terrain Type neither permits nor prevents a Climb (1399): handholds do, and a height that somebody has stated.
      if (t === NO_TOP || !(tg & TAG.climbable || m.climbAny)) fast++;
    } else if (pit) pits++;
    if (pass > air) air = pass; if (over > hop) hop = over; if (t > top) top = t;
    // A flyer who stops above a pit stays above its rim.
    if (pit ? sky < 0 : t > sky) sky = pit ? 0 : t;
    if (m.rough && !m.noDifficult) hard = firm = true;
    if (tg === 0) { if (m.mode === 'swim') dry = true; else if (m.mode === 'burrow' && !diggable(g, c, m.glide)) stone = true; continue; }
    if (tg & TAG.stair) ramp = true;
    if (tg & TAG.climbable) grip = true;
    if (hardSq(g, c, m)) { hard = true; if (!softSq(g, c, m)) firm = true; }
    if (tg & TAG.dangerous) dang = true;
    if (tg & TAG.slippery && slipSq(g, c, m)) slip = true;
    if (!(tg & (TAG.shallow | TAG.deep))) dry = true;
    if (m.mode === 'burrow' && !diggable(g, c, m.glide)) stone = true;
  }
  const even = hi === lo || (ramp && hi - lo === 1);
  P.lvl = hi; P.ramp = ramp; P.top = top; P.hop = hop; P.air = m.phase === 'all' ? -128 : air; P.sky = sky; P.wall = wall > 0; P.grip = grip; P.hard = hard; P.soft = hard && !firm;
  P.pit = pits === n; P.over = (solid ? 1 : 0) | (pits ? 2 : 0);
  P.risk = (dang && !m.noDanger ? R_HAZARD : 0) + (slip && !m.noSlip && !m.noCheck ? R_CHECK : 0);
  P.no = m.mode === 'swim' && dry ? WHY.dry : m.mode === 'burrow' ? (stone ? WHY.dig : 0) : m.phase === 'all' ? 0
    : m.phase === 'thin' ? (thick === T_BLOCKING ? WHY.wall : thick || pits % n ? WHY.solid : even ? 0 : WHY.uneven)
      : wall ? WHY.wall : solid || pits % n ? WHY.solid : even ? 0 : WHY.uneven;
  P.end = P.no === 0 && wall + solid === 0 && pits % n === 0 && even;
  P.hang = pits === 0 && (solid + wall ? fast === 0 : !even);
}

/** What the areas of `free` do for a Climb between these positions, in bits. */
function along(g: Grid, m: Mover, from: Sq, to: Sq): number {
  if (!m.free.length) return 0;
  const f = footprint(g.w, m.sz); let k = 0;
  for (const z of m.free) if (f.some((o) => z.cells.includes(from + o)) && f.some((o) => z.cells.includes(to + o))) k |= z.k;
  return k;
}
/** How another combatant's space, a marker, or a barred square affects the mover. Bits. */
const PASS = 1;    // may move through, but not end there
const SHUT = 2;    // may not enter
const MARK = 4;    // a marker: may not be walked over, but a Jump or a flight goes over it
const HOT = 8;
const airy = (m: Mover): boolean => m.mode === 'fly' || m.mode === 'burrow';
/** Whether `m` may move through a combatant with these `Occ.info` bits (1319, 1325, 631, 1892). */
const relation = (m: Mover, info: number): number => {
  if (airy(m) || m.phase === 'all') return PASS;
  if (info >> 8 === m.team) return m.alone ? SHUT : PASS;
  return m.through || info & OCC.hidden || (m.small && (info & 3) >= 2) ? PASS : SHUT;
};
/** Whether somebody at elevation `z` is in the way of a mover whose feet pass at heights from `lo` to `hi`. Anyone higher or lower is only passed (882, 1377). */
const meets = (z: number, lo: number, hi: number): boolean => z > lo - BODY && z < hi + BODY;
/**
 * Everyone and everything on the squares of a position, for a mover who passes at heights from `lo` to `hi`. On the ground, nobody is below the mover:
 * whoever stands lower on one of its squares is at the foot of a stair or an edge that the mover covers, and so in the way.
 */
function crowd(g: Grid, o: Occ, m: Mover, sq: Sq, lo: number, hi: number): number {
  let r = 0;
  for (const d of footprint(g.w, m.sz)) {
    const u = o.who[sq + d];
    if (u >= 0 && u !== m.u) r |= meets(zOf(g, o, u), lo, hi) && !m.found?.includes(u) ? relation(m, o.info[u]) : PASS;
    if (o.marks.length && o.marks.includes(sq + d)) r |= airy(m) ? PASS : MARK;
    if (m.shut.length && m.shut.includes(sq + d)) r |= SHUT;
    if (m.hot.length && m.hot.includes(sq + d)) r |= HOT;
  }
  return r;
}
/** The same for a position on the ground that `place` has just looked at. */
const ground = (g: Grid, o: Occ, m: Mover, sq: Sq): number => crowd(g, o, m, sq, GROUND, P.top);
/** The exact reason behind a closed position on the ground. */
function crowdWhy(g: Grid, o: Occ, m: Mover, sq: Sq): number {
  place(g, m, sq);
  for (const d of footprint(g.w, m.sz)) {
    if (m.shut.includes(sq + d)) return WHY.shut;
    const u = o.who[sq + d];
    if (u >= 0 && u !== m.u && meets(zOf(g, o, u), GROUND, P.top) && relation(m, o.info[u]) === SHUT) return o.info[u] >> 8 === m.team ? WHY.ally : WHY.enemy;
  }
  return WHY.marker;
}
/** Whether a step from `a` to `b` keeps every tether (1884, 4413, 12882). Only the grid distance counts. */
export function held(w: number, m: Pick<Mover, 'tethers' | 'sz'>, a: Sq, b: Sq): boolean {
  for (const t of m.tethers) {
    if (t.hold === 'end') continue;
    const p = away(w, t, a, m.sz); const q = away(w, t, b, m.sz);
    if ((t.hold === 'away' ? q < p : t.hold === 'within' ? q > (t.r ?? 0) && q >= p : t.hold === 'nearer' ? q >= p : t.hold === 'farther' ? q <= p : q > p) && (!t.when || t.when(a))) return false;
  }
  return true;
}
/** Whether a movement may end there, for those who may not end one nearer to somebody. */
export const farOff = (w: number, m: Pick<Mover, 'tethers' | 'sz'>, sq: Sq): boolean => m.tethers.every((t) => t.hold !== 'end' || away(w, t, sq, m.sz) >= (t.r ?? 0));
const away = (w: number, t: Tether, sq: Sq, sz: SizeCode): Half => (t.cells ? t.cells.reduce((n, c) => Math.min(n, distHalf(w, c, 1, sq, sz)), 32767) : distHalf(w, t.sq, t.sz, sq, sz));

/* ----------------------------------------------------------------- one step */

export type How = PathStep[1];
/** What the last call of `step` worked out. */
const R = { cost: 0, z: 0, risk: 0, check: 0, n: 0, spare: 0, soft: false };
/** What the two allowances of the mover waive of the step that `step` has just judged, the first one natural and weather-made terrain only (2474, 2920). `a` and `b` are what is left of them. "The first 1"" is the same inch for both, so they do not add up. */
const W = { a: 0, b: 0 };
function waiver(a: Half, b: Half): Half { W.a = R.soft ? Math.min(R.spare, Math.max(0, a)) : 0; W.b = Math.min(R.spare, Math.max(0, b)); return Math.max(W.a, W.b); }
/** Moves up and down through the ground itself, at 1" per 1". */
const vertical = (m: Mover): boolean => m.phase === 'all' || m.mode === 'burrow';
/** Whether a footprint may walk from a position with `lvl`, `ramp`, and `pit` to `to`, corners aside. Leaves `to` in P. */
function walkTo(g: Grid, o: Occ, m: Mover, to: Sq, lvl: number, ramp: boolean, pit: boolean): number {
  if (to < 0) return WHY.off;
  place(g, m, to);
  if (P.no) return P.no;
  if (!vertical(m)) {
    if (P.pit !== pit) return P.pit ? WHY.solid : WHY.level;
    const d = P.lvl - lvl;
    // A stair or a slope carries a combatant 1" up or down. Any other change of level needs a Climb or a Jump (1349, 1393).
    if (d !== 0 && !((d === 1 || d === -1) && (ramp || P.ramp))) return WHY.level;
  } else if (P.pit && !pit) return WHY.solid;
  const c = ground(g, o, m, to);
  return c & SHUT ? WHY.enemy : c & MARK ? WHY.marker : 0;
}
/**
 * Judges one step. Returns 0 when it is legal, or a WHY. `z` is the altitude before the step and matters only in flight.
 * A walk, a swim, a burrow, a Shift, or a flight goes to a neighbouring square. A Climb or a Jump may cross several squares, in one of 8 directions.
 * In flight, a step to the same square changes the altitude by 1": 'f' goes up, and 'w' goes down (1325).
 */
function step(g: Grid, o: Occ, m: Mover, from: Sq, to: Sq, how: How, z: number): number {
  const { w, h } = g;
  if (!onBoard(w, h, to, m.sz)) return WHY.off;
  if (from === to && m.mode === 'fly' && (how === 'f' || how === 'w')) {
    place(g, m, to);
    if (how === 'w' && z <= Math.max(m.phase === 'all' ? P.lvl : P.air, inPit(g, to, m.sz) ? 0 : GROUND)) return WHY.floor;
    R.check = 0; R.n = 0; R.spare = 0; R.risk = 0; R.cost = m.windy ? 4 : 2; R.z = how === 'f' ? z + 1 : z - 1;
    return 0;
  }
  if (from === to && how === 'c' && m.crawls && m.mode === 'walk') {
    if (m.noClimb || m.prone) return m.prone ? WHY.prone : WHY.noClimb;
    if (!wallBeside(g, to, m.sz, z + 1)) return WHY.nothing;
    R.check = 0; R.n = 0; R.spare = 0; R.risk = 0; R.cost = 2; R.z = z + 1;
    return 0;
  }
  stand(m, from);
  const d = dirOf(w, from, to);
  if (d < 0) return WHY.step;
  const n = bandsFlat(w, from, 1, to, 1); const diag = d & 1;
  R.check = 0; R.n = n; R.spare = 0; R.risk = 0;
  if (how === 'f') {
    if (m.mode !== 'fly') return WHY.fly;
    if (n > 1) return WHY.step;
    place(g, m, to);
    if (P.air === NO_TOP) return WHY.wall;
    if (crowd(g, o, m, to, z, z) & SHUT) return WHY.shut;
    let alt = z > P.air ? z : P.air;
    if (diag) {
      let low = NO_TOP;
      for (const e of [d - 1, (d + 1) & 7]) { const c = stepSq(w, h, from, m.sz, e); place(g, m, c); if (P.air < low && !(crowd(g, o, m, c, z, z) & SHUT)) low = P.air; }
      if (low === NO_TOP) return WHY.corner;
      if (low > alt) alt = low;
    }
    if (m.tethers.length && !held(w, m, from, to)) return WHY.tether;
    R.cost = (stepHalf(d) + 2 * (alt - z)) * (m.windy ? 2 : 1); R.z = alt;
    if (m.haze.length && cellsOf(w, to, m.sz).some((c) => m.haze.includes(c))) R.risk = R_HAZARD;
    return 0;
  }
  if (m.mode === 'fly') return how === 'w' ? WHY.fly : WHY.mode;
  place(g, m, from);
  const hung = !!m.crawls && z > P.lvl; const lvl = hung ? z : P.lvl; const ramp = P.ramp; const pit = P.pit; let grip = P.grip;
  // Whoever hangs on a wall leaves it only by a Climb.
  if (hung && how !== 'c') return WHY.level;
  if (how === 'w') {
    if (n > 1) return WHY.step;
    // One of the two positions beside a diagonal must be one the mover could enter (1333).
    if (diag && walkTo(g, o, m, stepSq(w, h, from, m.sz, d - 1), lvl, ramp, pit) && walkTo(g, o, m, stepSq(w, h, from, m.sz, (d + 1) & 7), lvl, ramp, pit)) {
      const no = walkTo(g, o, m, to, lvl, ramp, pit);
      return no || WHY.corner;
    }
    const no = walkTo(g, o, m, to, lvl, ramp, pit);
    if (no) return no;
    const hot = m.hot.length > 0 && !!(ground(g, o, m, to) & HOT);
    if (m.careful && (hot || P.risk >= R_HAZARD)) return WHY.careful;
    if (m.tethers.length && !held(w, m, from, to)) return WHY.tether;
    // Shift counts a diagonal as 1" (1343). Difficult Terrain doubles the step (901).
    const base = m.mode === 'shift' ? 2 : stepHalf(d);
    R.cost = (P.hard ? base * 2 : base) + (vertical(m) ? 2 * Math.abs(P.lvl - lvl) : 0);
    R.spare = P.hard ? base : 0; R.soft = P.soft; R.z = P.lvl; R.risk = P.risk + (hot ? R_HAZARD : 0);
    return 0;
  }
  if (m.mode !== 'walk') return WHY.mode;
  if (m.prone) return WHY.prone;
  if (how === 'j' ? m.noJump : m.noClimb) return how === 'j' ? WHY.noJump : WHY.noClimb;
  if (from !== m.sq && (!P.end || ground(g, o, m, from) & ~HOT)) return WHY.takeoff;
  let top = lvl; let at = from; const lim = lvl + m.jumpRise;
  /** Whether this position could be passed over (Jump), or stood on or crossed (Climb), so that it opens a corner. */
  const open = (c: Sq): boolean => {
    if (c < 0) return false;
    place(g, m, c);
    return how === 'j' ? P.hop <= lim && !(crowd(g, o, m, c, lvl, lim) & SHUT) : ((P.no === 0 && (!P.pit || pit)) || P.hang) && !(ground(g, o, m, c) & (SHUT | MARK));
  };
  for (let i = 1; i <= n; i++) {
    if (diag && !open(stepSq(w, h, at, m.sz, d - 1)) && !open(stepSq(w, h, at, m.sz, (d + 1) & 7))) return WHY.corner;
    at = stepSq(w, h, at, m.sz, d);
    place(g, m, at);
    if (how === 'c') {
      const c = ground(g, o, m, at);
      if (c & SHUT) return WHY.enemy;
      if (c & MARK) return WHY.marker;
      if (P.grip) grip = true;
      if (i < n && !P.hang) return P.wall ? WHY.wall : WHY.step;
      if (P.top > top) top = P.top;
    } else if (i < n) {
      if (P.hop > lim) return P.wall ? WHY.wall : WHY.solid;
      if (crowd(g, o, m, at, lvl, lim) & SHUT) return WHY.enemy;
    }
  }
  // P now holds the landing point.
  const c = ground(g, o, m, to); const hot = !!(c & HOT);
  if (how === 'j' && P.end && P.lvl > lim) return WHY.rise;
  if (!P.end || (P.pit && !pit) || c & ~HOT) return WHY.landing;
  const base = stepHalf(d);
  if (how === 'j') {
    const leap = n * base <= m.leap;
    // 2" for each 1" jumped, and 3" for a diagonal square (1411). It replaces the cost of Difficult Terrain (1387).
    R.cost = leap ? n * base : 2 * n * base;
    R.check = m.noCheck || leap || n * base <= m.jumpFree ? 0 : 2;
  } else {
    const ease = along(g, m, from, to);
    if (!grip && !(ease & 4)) return WHY.bare;
    let v = top - lvl;
    if (lvl - P.lvl > v) v = lvl - P.lvl;
    if (v < 1 && pit !== P.pit) v = 1;
    if (v < 1) return WHY.nothing;
    // 2" for each 1" climbed (1391), and the squares crossed cost what they cost on foot.
    R.cost = n * base + (P.hard ? base : 0) + v * (m.climbCheap || ease & 1 ? 2 : 4); R.spare = P.hard ? base : 0; R.soft = P.soft;
    R.check = m.noCheck || m.climbSure || ease & 2 ? 0 : 1;
  }
  if (R.cost > m.speed && !(how === 'c' && m.crawls)) return WHY.far;
  if (m.careful && (hot || P.risk >= R_HAZARD)) return WHY.careful;
  if (m.tethers.length && !held(w, m, from, to)) return WHY.tether;
  R.z = P.lvl; R.risk = P.risk + (hot ? R_HAZARD : 0) + (R.check ? R_CHECK : 0);
  return 0;
}

export interface StepInfo {
  ok: boolean;
  /** Plain reason when the step is illegal. */
  why: string;
  sq: Sq;
  how: How;
  cost: Half;
  /** Elevation after the step. In flight, the altitude. */
  z: number;
  /** Terrain Check to make before the step: STR to Climb (1395), DEX to Jump (1405). */
  check: '' | 'STR' | 'DEX';
  /** Newly entered squares of Slippery Terrain, when they ask this mover for a DEX Check (915). The engine makes it once per activation. */
  slip: Sq[];
  /** Newly entered squares of Dangerous Terrain (907). The engine resolves each feature once per movement. */
  danger: Sq[];
  /** Whether the mover is in Deep Water after the step, and swims (927). */
  deep: boolean;
  entered: Sq[];
  left: Sq[];
  /** Combatants whose space the mover now overlaps, at its own height. An enemy among them that is Hidden stops being Hidden (1892). */
  over: Uid[];
  /** Whether the mover could stop here. */
  stop: boolean;
}
const NONE: Sq[] = [];
const closed = (g: Grid, o: Occ, m: Mover, sq: Sq): boolean => { if (!onBoard(g.w, g.h, sq, m.sz)) return false; place(g, m, sq); return !!(ground(g, o, m, sq) & (SHUT | MARK)); };
function info(g: Grid, o: Occ, m: Mover, from: Sq, to: Sq, how: How, no: number): StepInfo {
  if (no) return { ok: false, why: REASONS[(no === WHY.enemy || no === WHY.marker) && closed(g, o, m, to) ? crowdWhy(g, o, m, to) : no], sq: to, how, cost: 0, z: 0, check: '', slip: NONE, danger: NONE, deep: false, entered: NONE, left: NONE, over: NONE, stop: false };
  const cost = R.cost; const z = R.z; const check = R.check === 1 ? 'STR' as const : R.check === 2 ? 'DEX' as const : '' as const;
  const a = cellsOf(g.w, from, m.sz); const b = cellsOf(g.w, to, m.sz);
  const entered = b.filter((c) => !a.includes(c)); const ground = m.mode !== 'fly';
  const over: Uid[] = [];
  for (const c of b) { const u = o.who[c]; if (u >= 0 && u !== m.u && !over.includes(u) && meets(zOf(g, o, u), ground ? GROUND : z, z)) over.push(u); }
  return {
    ok: true, why: '', sq: to, how, cost, z, check, entered, left: a.filter((c) => !b.includes(c)), over,
    slip: ground && !m.noSlip ? entered.filter((c) => slipSq(g, c, m)) : NONE,
    danger: ground && !m.noDanger ? entered.filter((c) => g.tags[c] & TAG.dangerous) : NONE,
    deep: ground && b.some((c) => g.tags[c] & TAG.deep), stop: endWhy(g, o, m, to, z) === 0,
  };
}
/** Cost and legality of one step, with what it triggers. `z` is the altitude before the step, for a flight. */
export function stepCost(g: Grid, o: Occ, m: Mover, from: Sq, to: Sq, how: How = m.mode === 'fly' ? 'f' : 'w', z: number = level(g, from, m.sz)): StepInfo {
  return info(g, o, m, from, to, how, step(g, o, m, from, to, how, z));
}
/** Why the mover cannot stop at a position, at altitude `z` if it flies. Nobody may stop on a square of the map that someone else holds at any height (R-32). */
function endWhy(g: Grid, o: Occ, m: Mover, sq: Sq, z: number): number {
  place(g, m, sq);
  const c = ground(g, o, m, sq); const { no } = P;
  if (c & ~HOT) return c & MARK || c & SHUT ? crowdWhy(g, o, m, sq) : WHY.stop;
  if (m.tethers.length && !farOff(g.w, m, sq)) return WHY.tether;
  if (m.mode === 'fly' && m.hover) return P.sky === NO_TOP || z < P.sky || P.over & 2 || (P.over && z > P.sky && z < NO_TOP - 1) ? WHY.stop : 0;
  if (P.end && (m.mode !== 'fly' || !P.pit)) return 0;
  return m.mode === 'fly' ? WHY.stop : no || WHY.stop;
}
/** Why a mover cannot end at a position (627, 1321), or an empty string. For a flight that may end in the air, at any altitude unless `z` is given. */
export const cannotEnd = (g: Grid, o: Occ, m: Mover, sq: Sq, z: number = NO_TOP): string => (onBoard(g.w, g.h, sq, m.sz) ? REASONS[endWhy(g, o, m, sq, z)] : REASONS[WHY.off]);

/* ------------------------------------------------------------- whole paths */

export interface PathCheck {
  ok: boolean;
  why: string;
  /** Index of the step that fails, the length of the path when only the end is illegal, or -1. */
  at: number;
  cost: Half;
  /** Additional cost waived along the way, to be taken off `Mover.waive` (2920) and `Mover.waiveAny` (2474). */
  waived: Half;
  waivedAny: Half;
  /** Elevation at the end. */
  z: number;
  /** Every step up to the one that fails. */
  steps: StepInfo[];
  /** A flight's hazards wait for the end: Dangerous squares under the landing point (907, 1325). */
  landing: Sq[];
}
/** Height at which a mover starts. A flight can be judged from the middle of its way, above or through Impassable Terrain, whose top is then no ground to it (1325). */
function feet(g: Grid, m: Mover): number {
  if (m.mode !== 'fly') return m.cling ?? level(g, m.sq, m.sz);
  // Whoever flies through the ground itself (4263, 7745) may be inside a hill on the way, and is not on top of it.
  if (m.phase === 'all') return m.z;
  let e = -128;
  for (const o of footprint(g.w, m.sz)) if (g.low[m.sq + o] > e) e = g.low[m.sq + o];
  return m.z > e ? m.z : e;
}
/** Judges a submitted path with the same rules as `stepCost`. `max` is the movement available. */
export function verifyPath(g: Grid, o: Occ, m: Mover, path: readonly PathStep[], max: Half = m.speed): PathCheck {
  const steps: StepInfo[] = []; let at = m.sq; let cost = 0; let waived = 0; let waivedAny = 0;
  let z = feet(g, m);
  const out = (why: string, i: number): PathCheck => { stand(m, m.sq); return { ok: why === '', why, at: i, cost, waived, waivedAny, z, steps, landing: NONE }; };
  for (let i = 0; i < path.length; i++) {
    const [to, how] = path[i];
    const no = step(g, o, m, at, to, how, z); const spare = no ? 0 : waiver(m.waive - waived, m.waiveAny - waivedAny); const { a, b } = W;
    const s = info(g, o, m, at, to, how, no);
    s.cost -= spare; steps.push(s);
    if (!s.ok) return out(s.why, i);
    if (cost + s.cost > max) { s.ok = false; s.why = REASONS[WHY.spent]; return out(s.why, i); }
    cost += s.cost; if (spare) { waived += a; waivedAny += b; } at = to; z = s.z;
  }
  if (!path.length) return out('', -1);
  const no = endWhy(g, o, m, at, z);
  if (no) return out(REASONS[no], path.length);
  let landing = NONE;
  if (m.mode === 'fly' && !m.hover) {
    // Coming down costs as much as going up (1325). One who flew through a hill comes up to its surface instead.
    const land = level(g, at, m.sz); const fall = 2 * Math.abs(z - land) * (m.windy ? 2 : 1);
    if (cost + fall > max) return out(REASONS[WHY.spent], path.length);
    cost += fall; z = land;
    if (!m.noDanger) landing = cellsOf(g.w, at, m.sz).filter((c) => g.tags[c] & TAG.dangerous);
  }
  return { ...out('', -1), landing };
}
/**
 * The longest part of a Jump for which the movement `left` still pays, or null: "as far as their Speed allows" (7707), and "up to X"" (7763). `at` is the takeoff.
 * It never lands in a hazard that the whole Jump would have cleared (7698). `met`: a combatant stands where the movement would have run out.
 */
export function shortJump(g: Grid, o: Occ, m: Mover, at: Sq, [to, how]: PathStep, left: Half): { step: PathStep; cost: Half; z: number; met: boolean } | null {
  if (how !== 'j' || left < 2 || stepCost(g, o, m, at, to, how).cost <= left) return null;
  const d = dirOf(g.w, at, to); const safe = m.careful ? m : { ...m, careful: true }; let met = false;
  for (let n = bandsFlat(g.w, at, 1, to, 1) - 1; n > 0; n--) {
    const base = n * stepHalf(d);
    if ((base <= m.leap ? base : 2 * base) > left) continue;
    const p = stepSq(g.w, g.h, at, m.sz, d, n); const s = stepCost(g, o, safe, at, p, how);
    if (s.ok) return { step: [p, how], cost: s.cost, z: s.z, met };
    met ||= cellsOf(g.w, p, m.sz).some((c) => o.who[c] >= 0 && o.who[c] !== m.u);
  }
  return met ? { step: [at, how], cost: 0, z: level(g, at, m.sz), met } : null;
}
/** The longest start of a path that is legal within `max` and ends where the mover may stop, the last Jump cut short if need be. For a combatant who walks part of a long route. */
export function clipPath(g: Grid, o: Occ, m: Mover, path: readonly PathStep[], max: Half = m.speed): PathStep[] {
  const good = verifyPath(g, o, m, path, max);
  if (good.ok) return path.slice();
  for (let i = Math.min(good.at, path.length - 1); i >= 0; i--) {
    const p = path.slice(0, i); const v = verifyPath(g, o, m, p, max);
    if (!v.ok) continue;
    const j = i === good.at ? shortJump(g, o, m, i ? p[i - 1][0] : m.sq, path[i], max - v.cost) : null;
    return j?.cost ? [...p, j.step] : p;
  }
  return [];
}

/* ------------------------------------------------------------------- reach */

const HOWS: How[] = ['w', 'c', 'j', 'f'];
export interface Reach {
  from: Sq;
  /** Cheapest cost in half inches to end at each square, or -1. */
  cost: Int16Array;
  /** Risk on that route: 4 for each hazard square entered, 2 for each Terrain Check. 0 is safe. */
  risk: Uint8Array;
  /** Node before each node, plus one, or 0. A node is a square, plus the board size for every layer. */
  prev: Int16Array | Int32Array;
  how: Uint8Array;
  /** Node where each square's best route ends, when there are layers. */
  last: Int32Array | null;
  /** For a flight that ends in the air: how many inches it still has to rise at each square, to be above what stands there. */
  rise: Uint8Array | null;
  /** Squares in the order they were settled, which is by cost, without those where the mover may only pass. */
  order: Sq[];
}
/** The route to a square, or null. An empty route leads to the starting square. */
export function pathTo(r: Reach, sq: Sq): PathStep[] | null {
  if (sq === r.from) return [];
  if (sq < 0 || r.cost[sq] < 0) return null;
  const n = r.cost.length; const out: PathStep[] = [];
  for (let k = r.last ? r.last[sq] : sq; r.prev[k]; k = r.prev[k] - 1) out.push([k % n, HOWS[r.how[k]]]);
  out.reverse();
  for (let k = r.rise ? r.rise[sq] : 0; k > 0; k--) out.push([sq, 'f']);
  return out;
}

/** What `place` finds at every position, for one Size and one way of moving. Depends on nothing that changes during a battle except the Grid. */
interface Field {
  lvl: Int8Array; top: Int8Array; hop: Int8Array; air: Int8Array; sky: Int8Array; risk: Uint8Array;
  /** Bits: 1 may be walked on, 2 pit, 4 hang, 8 grip, 16 hard, 32 may end. */
  is: Uint8Array;
  /** Directions in which a walk is legal as far as terrain goes, corners aside. */
  nb: Uint8Array;
  /** Directions in which a Climb or a Jump may do better than a walk. */
  xb: Uint8Array;
  /** Distinct flying altitudes, ascending. */
  alts: number[];
}
const OK = 1; const PIT = 2; const HANG = 4; const GRIP = 8; const HARD = 16; const END = 32; /** Impassable Terrain with a top, and a chasm or a pit: where whoever hovers may stop only on the top, or not at all (R-255). */ const OVER = 64; const VOID = 128;
const MODES: MoveMode[] = ['walk', 'shift', 'fly', 'swim', 'burrow'];
function field(g: Grid, m: Mover): Field {
  const key = m.sz | (m.mode === 'shift' ? 0 : MODES.indexOf(m.mode)) << 2 | (m.noDifficult ? 32 : 0) | (m.noNatural ? 64 : 0) | (m.iceGlide ? 128 : 0) | (m.water ? 256 : 0)
    | (m.noDanger ? 512 : 0) | (m.noSlip || m.noCheck ? 1024 : 0) | (m.phase === 'none' ? 0 : m.phase === 'thin' ? 2048 : 4096) | (m.climbAny ? 8192 : 0) | (m.glide ? 16384 : 0)
    | (m.wade ? 32768 : 0) | (m.rough ? 65536 : 0) | m.easy << 17 | m.grip << 24;
  const hit = g.fields.get(key) as Field | undefined;
  if (hit) return hit;
  const { w, h, n } = g; const side = SIDE[m.sz]; const v = vertical(m);
  const F: Field = { lvl: new Int8Array(n), top: new Int8Array(n), hop: new Int8Array(n), air: new Int8Array(n), sky: new Int8Array(n), risk: new Uint8Array(n), is: new Uint8Array(n), nb: new Uint8Array(n), xb: new Uint8Array(n), alts: [] };
  const ramps = new Uint8Array(n); const alts = new Set<number>();
  for (let y = 0; y + side <= h; y++) for (let x = 0; x + side <= w; x++) {
    const s = y * w + x;
    place(g, m, s);
    F.lvl[s] = P.lvl; F.top[s] = P.top; F.hop[s] = P.hop; F.air[s] = P.air; F.sky[s] = P.sky; F.risk[s] = P.risk; ramps[s] = P.ramp ? 1 : 0;
    F.is[s] = (P.no === 0 ? OK : 0) | (P.pit ? PIT : 0) | (P.hang ? HANG : 0) | (P.grip ? GRIP : 0) | (P.hard ? HARD : 0) | (P.end && (m.mode !== 'fly' || !P.pit) ? END : 0) | (P.over & 1 ? OVER : 0) | (P.over & 2 ? VOID : 0);
    if (P.air < NO_TOP) alts.add(P.air);
  }
  F.alts = [...alts].sort((a, b) => a - b);
  for (let y = 0; y + side <= h; y++) for (let x = 0; x + side <= w; x++) {
    const s = y * w + x; let nb = 0; let xb = 0;
    for (let d = 0; d < 8; d++) {
      const nx = x + DX[d]; const ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx + side > w || ny + side > h) continue;
      const t = ny * w + nx; const b = F.is[t]; const dz = F.lvl[t] - F.lvl[s];
      const walk = m.mode === 'fly' ? F.air[t] < NO_TOP
        : !!(b & OK) && (v ? !(b & PIT) || !!(F.is[s] & PIT) : (b & PIT) === (F.is[s] & PIT) && (dz === 0 || ((dz === 1 || dz === -1) && !!(ramps[s] | ramps[t]))));
      if (walk) nb |= 1 << d;
      // A walk to the next square and a shorter Jump from there is at least as good, except across these.
      if (F.top[t] < NO_TOP && (!walk || !(b & END) || dz !== 0 || (b & HARD && F.risk[t]))) xb |= 1 << d;
    }
    F.nb[s] = nb; F.xb[s] = xb;
  }
  g.fields.set(key, F);
  return F;
}

// Working memory for `reach`. Filled and emptied inside one call.
const SPAN = 1024;
const heads = new Int32Array(SPAN).fill(-1);
let size = 0; let bl = new Uint8Array(0); let gc = new Int16Array(0); let aux = new Int32Array(0); let din = new Int8Array(0); let pool = new Int32Array(0); let next = new Int32Array(0); let used = 0;
const FAR = 32767;
function ready(n: number): void {
  if (n > size) { size = n; bl = new Uint8Array(n); gc = new Int16Array(n); aux = new Int32Array(n); din = new Int8Array(n); pool = new Int32Array(24 * n); next = new Int32Array(24 * n); }
  bl.fill(0, 0, n); gc.fill(FAR, 0, n); used = 0;
}
/**
 * Marks every position at which the mover would overlap a combatant, a marker, or a listed square, as `ground` sees it with `top` from the tables.
 * Returns whether combatants may stand at different heights, so that a Jump has to look again at who is in its way.
 */
function stamp(g: Grid, o: Occ, m: Mover, top: Int8Array): boolean {
  const { w, h } = g; const X = g.lines.x; const Y = g.lines.y; const k = SIDE[m.sz] - 1;
  const put = (sq: Sq, n: number, bit: number): void => {
    const x1 = Math.min(w - 1, X[sq] + n - 1); const y1 = Math.min(h - 1, Y[sq] + n - 1);
    for (let y = Math.max(0, Y[sq] - k); y <= y1; y++) for (let x = Math.max(0, X[sq] - k); x <= x1; x++) bl[y * w + x] |= bit;
  };
  let tiers = !g.flat;
  for (let u = 0; u < o.at.length; u++) if (o.at[u] >= 0 && u !== m.u) {
    const bit = relation(m, o.info[u]); const n = SIDE[o.info[u] & 3]; const sq = o.at[u]; const z = zOf(g, o, u);
    if (z === 0 && g.flat) { put(sq, n, bit); continue; }
    tiers = true;
    const x1 = Math.min(w - 1, X[sq] + n - 1); const y1 = Math.min(h - 1, Y[sq] + n - 1);
    for (let y = Math.max(0, Y[sq] - k); y <= y1; y++) for (let x = Math.max(0, X[sq] - k); x <= x1; x++) { const c = y * w + x; bl[c] |= meets(z, GROUND, top[c]) ? bit : PASS; }
  }
  if (o.marks.length) { const b = airy(m) ? PASS : MARK; for (const c of o.marks) put(c, 1, b); }
  for (const c of m.shut) put(c, 1, SHUT);
  for (const c of m.hot) put(c, 1, HOT);
  return tiers;
}
function push(c: number, s: Sq): void {
  if (used === pool.length) { const p = new Int32Array(used * 2); p.set(pool); pool = p; const q = new Int32Array(used * 2); q.set(next); next = q; }
  pool[used] = s; next[used] = heads[c & (SPAN - 1)]; heads[c & (SPAN - 1)] = used++;
}

/** Is there Difficult Terrain that a mover could enter within `max`? Without any, a waiver changes nothing. */
export function roughNear(g: Grid, m: Mover, max: Half): boolean {
  const { is } = field(g, m); const r = max >> 1; const x = m.sq % g.w; const y = (m.sq / g.w) | 0;
  for (let j = Math.max(0, y - r); j <= Math.min(g.h - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(g.w - 1, x + r); i++) if (is[j * g.w + i] & HARD) return true;
  return false;
}
/**
 * Cheapest cost from the mover's square to every square, within `max`. Among equal costs it prefers fewer hazards and Checks (7698), and then, step by step, fewer turns.
 * A Standing Leap costs what a walk costs, and "may" be used (7763): each square leapt counts like a turn, so that whoever can walk there does.
 * Give a large `max` for a distance field of the whole board: single Climbs and Jumps still stay within one Move.
 * With `stop`, the search ends at the cost of the first square for which it is true, and holds every square up to that cost.
 */
export function reach(g: Grid, o: Occ, m: Mover, max: Half = m.speed, stop?: (sq: Sq) => boolean): Reach {
  // What a step costs depends on where it begins: the tables know only where it ends.
  if (m.mode !== 'fly' && ((m.lands && !m.lands.soft) || ((m.lands || m.waive > 0 || m.waiveAny > 0) && roughNear(g, m, max)))) return reachSlow(g, o, m, max);
  if (m.mode === 'fly') return flight(g, o, m, max, stop);
  const { w, h, n } = g; const F = field(g, m); const { lvl, top, hop: clear, risk, is, nb, xb } = F; const start = m.sq;
  ready(n); const tiers = stamp(g, o, m, top);
  /** Whether nobody is in the way of a Jump that passes over `p`, for a takeoff at height `z`. */
  const over = (p: Sq, z: number): boolean => (tiers && bl[p] & (SHUT | PASS) ? !(crowd(g, o, m, p, z, z + m.jumpRise) & SHUT) : !(bl[p] & SHUT));
  const cost = new Int16Array(n).fill(-1); const outRisk = new Uint8Array(n); const prev = new Int16Array(n); const hows = new Uint8Array(n); const order: Sq[] = [];
  const X = g.lines.x; const Y = g.lines.y; const side = SIDE[m.sz]; const v = vertical(m);
  const orth = 2; const diag = m.mode === 'shift' ? 2 : 3; const canJump = m.mode === 'walk' && !m.prone && !m.noJump; const canClimb = m.mode === 'walk' && !m.prone && !m.noClimb;
  const special = canJump || canClimb; const teth = m.tethers.length > 0; const ends = teth && m.tethers.some((t) => t.hold === 'end'); const hotRisk = R_HAZARD << 12;
  // A leaper gains by skipping any square, a tethered mover may need to, and one who rises through terrain may save the vertical cost.
  const all = special && (m.leap > 0 || teth || v); const { careful } = m;
  const rise = m.jumpRise; const cc = m.climbCheap ? 2 : 4; const sure = m.noCheck || m.climbSure; const cap = m.speed;
  const OFF = [-w, 1 - w, 1, w + 1, w, w - 1, -1, -w - 1];
  let pending = 0;
  const relax = (s: Sq, t: Sq, c: number, a: number, d: number, how: number): void => {
    if (din[s] !== d) a++;
    if (c > gc[t] || (c === gc[t] && a >= aux[t])) return;
    if (c < gc[t]) { push(c, t); pending++; }
    gc[t] = c; aux[t] = a; prev[t] = s + 1; hows[t] = how; din[t] = d;
  };
  gc[start] = 0; aux[start] = 0; din[start] = -1; push(0, start); pending = 1;
  // The first step is not a turn.
  aux[start] = -1;
  for (let c = 0; pending > 0 && c <= max; c++) {
    let i = heads[c & (SPAN - 1)];
    heads[c & (SPAN - 1)] = -1;
    for (; i >= 0; i = next[i]) {
      const s = pool[i]; pending--;
      if (gc[s] !== c) continue;
      const as = aux[s]; const free = (bl[s] & ~HOT) === 0 && !!(is[s] & END);
      if ((free && (!ends || farOff(w, m, s))) || s === start) { cost[s] = c; const r = s === start ? 0 : as >> 12; outRisk[s] = r > 255 ? 255 : r; order.push(s); if (stop?.(s)) max = c; }
      const hung = m.cling !== undefined && s === start; const nbs = hung ? 0 : nb[s]; const xs = all || hung ? 255 : xb[s]; const hop = special && (free || s === start);
      for (let d = 0; d < 8; d++) {
        let try_ = (xs >> d) & 1;
        if ((nbs >> d) & 1) {
          const t = s + OFF[d]; const b = bl[t];
          if (b & SHUT && !tiers) continue;
          let go = !(b & (SHUT | MARK));
          if (go && d & 1) {
            const e = (d + 1) & 7;
            if (!((nbs >> (d - 1)) & 1 && !(bl[s + OFF[d - 1]] & (SHUT | MARK))) && !((nbs >> e) & 1 && !(bl[s + OFF[e]] & (SHUT | MARK)))) go = false;
          }
          if (go && careful && (risk[t] >= R_HAZARD || b & HOT)) go = false;
          if (go && teth && !held(w, m, s, t)) go = false;
          if (go) {
            let k = d & 1 ? diag : orth;
            if (is[t] & HARD) k += k;
            if (v) k += 2 * Math.abs(lvl[t] - lvl[s]);
            if (c + k <= max) relax(s, t, c + k, as + (risk[t] << 12) + (b & HOT ? hotRisk : 0), d, 0);
          }
          if (!go || b & (PASS | HOT)) try_ = 1;
        }
        if (!try_ || !hop) continue;
        // Squares left in this direction before the footprint leaves the board.
        const rx = DX[d] > 0 ? w - side - X[s] : DX[d] < 0 ? X[s] : 99; const ry = DY[d] > 0 ? h - side - Y[s] : DY[d] < 0 ? Y[s] : 99; const room = rx < ry ? rx : ry;
        const base = d & 1 ? 3 : 2; const off = OFF[d]; const o1 = d & 1 ? OFF[d - 1] : 0; const o2 = d & 1 ? OFF[(d + 1) & 7] : 0; const z = hung ? m.cling! : lvl[s]; const inPit = is[s] & PIT;
        if (canJump && !hung) {
          const lim = z + rise; let p = s;
          for (let k = 1; k <= room; k++) {
            const leap = k * base <= m.leap; const jc = leap ? k * base : 2 * k * base;
            if (jc > cap || c + jc > max) break;
            if (d & 1 && !(clear[p + o1] <= lim && over(p + o1, z)) && !(clear[p + o2] <= lim && over(p + o2, z))) break;
            p += off; const b = bl[p];
            if (is[p] & END && !(b & ~HOT) && lvl[p] <= lim && (!(is[p] & PIT) || inPit) && !(careful && (risk[p] >= R_HAZARD || b & HOT)) && !(teth && !held(w, m, s, p))) {
              const ck = (m.noCheck || leap || k * base <= m.jumpFree ? 0 : R_CHECK << 12) + (m.strong ? 1 : 0);
              relax(s, p, c + jc, as + (risk[p] << 12) + (b & HOT ? hotRisk : 0) + ck + (leap ? k : 0), d, 2);
            }
            if (clear[p] > lim || !over(p, z)) break;
          }
        }
        if (canClimb) {
          let hi = z; let grip = is[s] & GRIP; let p = s;
          for (let k = 1; k <= room; k++) {
            if (d & 1) {
              const a = is[p + o1]; const b = is[p + o2];
              if (!(((a & OK && (!(a & PIT) || inPit)) || a & HANG) && !(bl[p + o1] & (SHUT | MARK))) && !(((b & OK && (!(b & PIT) || inPit)) || b & HANG) && !(bl[p + o2] & (SHUT | MARK)))) break;
            }
            p += off; const b = bl[p]; const q = is[p];
            if (b & (SHUT | MARK)) break;
            grip |= q & GRIP; if (top[p] > hi) hi = top[p];
            const ease = q & END ? along(g, m, s, p) : 0;
            if (q & END && (grip || ease & 4) && !(b & ~HOT) && (!(q & PIT) || inPit)) {
              let up = hi - z; if (z - lvl[p] > up) up = z - lvl[p];
              if (up < 1 && (q & PIT) !== inPit) up = 1;
              const k2 = k * base + (q & HARD ? base : 0) + up * (ease & 1 ? 2 : cc);
              if (up >= 1 && (k2 <= cap || (m.crawls && k2 < SPAN)) && c + k2 <= max && !(careful && (risk[p] >= R_HAZARD || b & HOT)) && !(teth && !held(w, m, s, p))) relax(s, p, c + k2, as + (risk[p] << 12) + (b & HOT ? hotRisk : 0) + (sure || ease & 2 ? 0 : R_CHECK << 12), d, 1);
            }
            if (!(q & HANG)) break;
          }
        }
      }
    }
  }
  if (pending > 0) heads.fill(-1);
  return { from: start, cost, risk: outRisk, prev, how: hows, last: null, rise: null, order };
}

/** Flights. A flight's vertical cost depends on the highest point it passes, so each useful altitude gets a layer of its own. */
function flight(g: Grid, o: Occ, m: Mover, max: Half, stop?: (sq: Sq) => boolean): Reach {
  const { w, n } = g; const F = field(g, m); const { air, sky, is, nb, lvl, risk } = F; const start = m.sq; const z0 = feet(g, m); const wind = m.windy ? 2 : 1;
  const caps = [z0]; for (const a of F.alts) if (a > z0) caps.push(a);
  const L = caps.length; const cost = new Int16Array(n).fill(-1); const outRisk = new Uint8Array(n); const prev = L === 1 ? new Int16Array(n) : new Int32Array(n * L); const hows = new Uint8Array(n * L).fill(3);
  const last = L === 1 ? null : new Int32Array(n); const turns = L === 1 ? null : new Int32Array(n);
  const OFF = [-w, 1 - w, 1, w + 1, w, w - 1, -1, -w - 1]; const teth = m.tethers.length > 0; const ends = teth && m.tethers.some((t) => t.hold === 'end');
  // What reaches into the air weighs before the turns, as on foot (R-334).
  let foul: Uint8Array | null = null;
  if (m.haze.length) { foul = new Uint8Array(n); const k = Math.max(1, m.sz); for (const c of m.haze) for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) if (c % w >= i && c >= j * w) foul[c - i - j * w] = 1; }
  const found: Sq[] = []; const rise = m.hover ? new Uint8Array(n) : null;
  for (let l = 0; l < L; l++) {
    const H = caps[l]; const from = 2 * (H - z0) * wind; const lay = l * n;
    if (from > max) break;
    ready(n); stamp(g, o, m, F.top);
    let pending = 1; gc[start] = from; aux[start] = -1; din[start] = -1; push(from, start);
    for (let c = from; pending > 0 && c <= max; c++) {
      let i = heads[c & (SPAN - 1)];
      heads[c & (SPAN - 1)] = -1;
      for (; i >= 0; i = next[i]) {
        const s = pool[i]; pending--;
        if (gc[s] !== c) continue;
        if (s !== start && (m.hover ? sky[s] < NO_TOP && !(is[s] & VOID) && !(is[s] & OVER && H > sky[s]) : is[s] & END) && (bl[s] & ~HOT) === 0 && (!ends || farOff(w, m, s))) {
          const up = m.hover ? Math.max(0, sky[s] - H) : Math.abs(H - lvl[s]); const e = c + 2 * up * wind;
          if (e <= max && (cost[s] < 0 || e < cost[s] || (e === cost[s] && turns && aux[s] < turns[s]))) {
            if (cost[s] < 0) found.push(s);
            if (rise) rise[s] = up;
            cost[s] = e; outRisk[s] = Math.min(255, (m.hover ? 0 : risk[s] + (bl[s] & HOT ? R_HAZARD : 0)) + (foul ? Math.max(0, aux[s]) >> 12 : 0));
            if (last && turns) { last[s] = lay + s; turns[s] = aux[s]; }
            if (stop?.(s)) max = e;
          }
        }
        for (let d = 0; d < 8; d++) {
          if (!((nb[s] >> d) & 1)) continue;
          const t = s + OFF[d];
          if (air[t] > H || bl[t] & SHUT) continue;
          if (d & 1) { const p = s + OFF[d - 1]; const q = s + OFF[(d + 1) & 7]; if ((air[p] > H || bl[p] & SHUT) && (air[q] > H || bl[q] & SHUT)) continue; }
          const k = c + (d & 1 ? 3 : 2) * wind; const a = aux[s] + (din[s] !== d ? 1 : 0) + (foul?.[t] ? R_HAZARD << 12 : 0);
          if (k > max || k > gc[t] || (k === gc[t] && a >= aux[t]) || (teth && !held(w, m, s, t))) continue;
          if (k < gc[t]) { push(k, t); pending++; }
          gc[t] = k; aux[t] = a; prev[lay + t] = lay + s + 1; din[t] = d;
        }
      }
    }
    if (pending > 0) heads.fill(-1);
  }
  cost[start] = 0;
  found.sort((a, b) => cost[a] - cost[b] || a - b);
  return { from: start, cost, risk: outRisk, prev, how: hows, last, rise, order: [start, ...found] };
}

/**
 * The same answer, built directly on `step`, without tables. It is the reference for the tests, and it handles `waive` and `waiveAny`, whose allowances are spent along the way.
 * A layer is what has been spent of both, or for a flight an altitude.
 */
export function reachSlow(g: Grid, o: Occ, m: Mover, max: Half = m.speed): Reach {
  const { w, h, n } = g; const fly = m.mode === 'fly'; const z0 = feet(g, m);
  let hi = z0; if (fly) for (let i = 0; i < n; i++) if (g.low[i] > hi) hi = g.low[i];
  const most = (k: 'waive' | 'waiveAny'): Half => Math.max(m[k], ...(m.lands?.kinds.map((x) => x[k]) ?? []));
  const A = most('waive') + 1; const L = fly ? hi - z0 + 1 : A * (most('waiveAny') + 1); const N = n * L;
  const label = new Int32Array(N).fill(-1); const lr = new Int32Array(N); const turn = new Int32Array(N); const dir = new Int8Array(N).fill(-1); const prev = new Int32Array(N); const hows = new Uint8Array(N);
  const cost = new Int16Array(n).fill(-1); const outRisk = new Uint8Array(n); const last = new Int32Array(n); const ends = new Int32Array(n); const rise = fly && m.hover ? new Uint8Array(n) : null;
  const buckets: number[][] = [[m.sq]]; label[m.sq] = 0;
  const better = (c: number, r: number, t: number, i: number): boolean => label[i] < 0 || c < label[i] || (c === label[i] && (r < lr[i] || (r === lr[i] && t < turn[i])));
  const found: Sq[] = [];
  for (let c = 0; c < buckets.length && c <= max; c++) for (const i of buckets[c] ?? []) {
    if (label[i] !== c) continue;
    label[i] = c; const s = i % n; const l = (i / n) | 0; const z = fly ? z0 + l : s === m.sq ? z0 : -128;
    if (s !== m.sq && endWhy(g, o, m, s, NO_TOP - 1) === 0 && !(fly && m.hover && P.over && z > P.sky)) {
      place(g, m, s);
      const up = !fly ? 0 : m.hover ? Math.max(0, P.sky - z) : Math.abs(z - level(g, s, m.sz)); const e = c + 2 * up * (m.windy ? 2 : 1);
      const r = lr[i] + (fly && !m.hover ? P.risk + (ground(g, o, m, s) & HOT ? R_HAZARD : 0) : 0);
      if (e <= max && (cost[s] < 0 || e < cost[s] || (e === cost[s] && (r < outRisk[s] || (r === outRisk[s] && turn[i] < ends[s]))))) { if (cost[s] < 0) found.push(s); cost[s] = e; outRisk[s] = Math.min(255, r); last[s] = i; ends[s] = turn[i]; if (rise) rise[s] = up; }
    }
    for (let k = 0; k < (fly || m.mode !== 'walk' ? 1 : 3); k++) for (let d = 0; d < 8; d++) for (let q = 1; ; q++) {
      const t = stepSq(w, h, s, m.sz, d, q);
      if (t < 0 || (k === 0 && q > 1)) break;
      const how = fly ? 3 : k; const no = step(g, o, m, s, t, HOWS[how], z);
      if (no === WHY.far) break;
      if (no) continue;
      const spare = fly ? 0 : waiver(m.waive - l % A, m.waiveAny - ((l / A) | 0)); const e = c + R.cost - spare; const j = (fly ? R.z - z0 : l + W.a + A * W.b) * n + t; const r = lr[i] + R.risk; const u = turn[i] + (dir[i] >= 0 && dir[i] !== d ? 1 : 0) + (k === 2 ? (m.strong ? 1 : 0) + (q * stepHalf(d) <= m.leap ? q : 0) : 0);
      if (e > max || !better(e, r, u, j)) continue;
      if (e !== label[j]) (buckets[e] ??= []).push(j);
      label[j] = e; lr[j] = r; turn[j] = u; dir[j] = d; prev[j] = i + 1; hows[j] = how;
    }
  }
  stand(m, m.sq);
  cost[m.sq] = 0;
  found.sort((a, b) => cost[a] - cost[b] || a - b);
  return { from: m.sq, cost, risk: outRisk, prev, how: hows, last, rise, order: [m.sq, ...found] };
}

/* ----------------------------------------------------------- straight lines */

export interface Run {
  /** Grid distance travelled, which is not what it cost (604). */
  len: Half;
  /** Compass direction, 0 to 7. */
  dir: number;
  /** The run covers steps `first` to `last` of the path, starts at `from`, and ends at `to`. */
  first: number;
  last: number;
  from: Sq;
  to: Sq;
}
/**
 * The longest unbroken straight run of a path, in one of 8 directions, or null for an empty path. For rules that ask for "at least 3" in a straight line".
 * With `toward`, only squares that bring the mover closer to that target count (2802, 7755). With `ending`, only the run that ends the path counts.
 */
export function straightRun(w: number, start: Sq, path: readonly PathStep[], q: { toward?: Spot; sz?: SizeCode; ending?: boolean } = {}): Run | null {
  let best: Run | null = null; let cur: Run | null = null; let at = start;
  for (let i = 0; i < path.length; i++) {
    const to = path[i][0];
    // A flyer who only rises or sinks goes on in the same line.
    if (to === at) continue;
    const dir = dirOf(w, at, to); const len = bandsFlat(w, at, 1, to, 1) * stepHalf(dir);
    const nearer = !q.toward || distHalf(w, q.toward.sq, q.toward.sz, to, q.sz ?? 1) < distHalf(w, q.toward.sq, q.toward.sz, at, q.sz ?? 1);
    if (!nearer) cur = null;
    else if (cur !== null && cur.dir === dir) { cur.len += len; cur.last = i; cur.to = to; } else cur = { len, dir, first: i, last: i, from: at, to };
    if (cur && (!best || cur.len > best.len)) best = { ...cur };
    at = to;
  }
  return q.ending ? (cur ? { ...cur } : null) : best;
}
export interface Charge { dir: number; path: PathStep[]; cost: Half; end: Sq }
/**
 * Every straight run that the mover can make within `max`, one for each direction, each as long as it can be and ending where the mover may stop.
 * With `target`, every square must bring the mover closer to it (2809, 8098, 12061). It walks or flies, and does not Climb or Jump.
 */
export function straightRuns(g: Grid, o: Occ, m: Mover, max: Half = m.speed, target: Spot | null = null): Charge[] {
  const out: Charge[] = []; const how: How = m.mode === 'fly' ? 'f' : 'w';
  for (let d = 0; d < 8; d++) {
    const path: PathStep[] = []; let best: Charge | null = null; let at = m.sq;
    for (;;) {
      const to = stepSq(g.w, g.h, at, m.sz, d);
      if (to < 0 || (target && distHalf(g.w, target.sq, target.sz, to, m.sz) >= distHalf(g.w, target.sq, target.sz, at, m.sz))) break;
      path.push([to, how]);
      const v = verifyPath(g, o, m, path, max);
      if (v.ok) best = { dir: d, path: path.slice(), cost: v.cost, end: to };
      else if (v.at < path.length) break;
      at = to;
    }
    if (best) out.push(best);
  }
  return out;
}

/* ---------------------------------------------------- what movement sets off */

/** One melee attack that an enemy could make as a Reflex Attack (1707). List only enemies who could make it. */
export interface Threat extends Spot { u: Uid; z: number; reach: number }
/**
 * Enemies whose melee distance a step leaves (1707). That distance is one of square bands and height only (961), so losing LOS inside it leaves nothing.
 * The attack comes before the step, so it needs LOS there.
 */
export function leaves(g: Grid, sz: SizeCode, from: Sq, fz: number, to: Sq, tz: number, threats: readonly Threat[]): Uid[] {
  const out: Uid[] = [];
  for (const t of threats) if (!out.includes(t.u) && inMelee(g, t.sq, t.sz, t.z, from, sz, fz, t.reach) && bands(g.w, t.sq, t.sz, t.z, to, sz, tz) > t.reach) out.push(t.u);
  return out;
}
/** Every step of a legal path that leaves an enemy's melee distance, in order. A Shift, and movement that does not provoke, are for the caller to leave out. */
export function provokes(g: Grid, m: Mover, v: PathCheck, threats: readonly Threat[]): { step: number; from: Sq; by: Uid[] }[] {
  const out: { step: number; from: Sq; by: Uid[] }[] = []; let at = m.sq; let z = feet(g, m);
  v.steps.forEach((s, i) => { const by = leaves(g, m.sz, at, z, s.sq, s.z, threats); if (by.length) out.push({ step: i, from: at, by }); at = s.sq; z = s.z; });
  return out;
}
/**
 * Where a failed Jump leaves the combatant (1405): the last legal point before the gap, obstacle, hazard, or landing point, and how far below the takeoff it is.
 * Slippery Terrain tests whoever enters it, so it is a hazard too, unless they ignore it (R-331, R-334).
 * Ground lower than both the takeoff and the landing point is the gap itself, whether or not it has a floor to stand on (13050).
 * The combatant falls Prone there, and movement ends. `fall` above 0 means that Falling is resolved over that distance as well.
 */
export function jumpFail(g: Grid, o: Occ, m: Mover, from: Sq, to: Sq): { sq: Sq; fall: number } {
  const { w, h } = g; const d = dirOf(w, from, to); const n = bandsFlat(w, from, 1, to, 1); const z = level(g, from, m.sz); const gap = Math.min(z, level(g, to, m.sz)); let at = from; let good = from;
  for (let i = 1; i < n; i++) {
    at = stepSq(w, h, at, m.sz, d);
    if (!fits(g, at, m.sz) || level(g, at, m.sz) > z || level(g, at, m.sz) < gap || cellsOf(w, at, m.sz).some((c) => g.tags[c] & TAG.dangerous || m.hot.includes(c) || m.brink.includes(c) || (!m.noSlip || m.slid) && slipSq(g, c, m)) || crowd(g, o, m, at, z, z + m.jumpRise) & (SHUT | MARK)) break;
    if (isFree(w, o, at, m.sz, m.u)) good = at;
  }
  return { sq: good, fall: Math.max(0, z - level(g, good, m.sz)) };
}
