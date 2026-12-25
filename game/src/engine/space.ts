// Positions and rules together: who can see, reach, and stand near whom. Pure geometry lives in geom.ts and path.ts.
import { TAG, T_COVER, type Obj, type SizeCode, type Sq, type State, type Uid, type Unit, type Zone, type Half, type TagName } from './types.ts';
import { aim, areaCells, areaReaches, buildOcc, cellsOf, distHalf, EYES, footprint, grid, inMelee, inPit, level, los as losGeom, LOS, resizePlaces, sight, SIGHT, type Grid, type Los, type Occ, type Placement, type Shape } from './geom.ts';
import { allied, best, flag, hasCond, mods, moved, named, SPACE, SPOTS } from './query.ts';
import { VOC, type ECtx } from './expr.ts';
import { gear, hideDistance, meleeReach, SIZE, speed, WATER } from './unit.ts';
import { REACHES } from './flow.ts';

interface Spots { occ: Occ; dark: Uint8Array | null; eng: Int8Array; objs: number }
const spots = (s: State): Spots => { let x = SPOTS.get(s) as Spots | undefined; if (!x) SPOTS.set(s, (x = { occ: buildOcc(s), dark: null, eng: new Int8Array(s.units.length), objs: s.objs.length })); return x; };
export const occ = (s: State): Occ => spots(s).occ;
export const G2 = (s: State): Grid => grid(s);
export const cells = (s: State, u: Unit): Sq[] => cellsOf(s.map.w, u.sq, u.sz);

/** Grid distance in half inches between two combatants' closest squares (2.6). */
export const dist = (s: State, a: Unit, b: Unit): Half => distHalf(s.map.w, a.sq, a.sz, b.sq, b.sz);
export const distTo = (s: State, a: Unit, sq: Sq): Half => distHalf(s.map.w, a.sq, a.sz, sq, 1);
export const on = (u: Unit): boolean => u.at === 'in' && u.sq >= 0;
export const adj = (s: State, a: Unit, b: Unit): boolean => on(a) && on(b) && inMelee(grid(s), a.sq, a.sz, a.z, b.sq, b.sz, b.z, 1);
export const reaches = (s: State, a: Unit, b: Unit, r: number): boolean => on(a) && on(b) && r > 0 && inMelee(grid(s), a.sq, a.sz, a.z, b.sq, b.sz, b.z, r);
/** The same for a combatant that would stand somewhere else. */
export const inMeleeAt = (s: State, a: Unit, sq: Sq, sz: Unit['sz'], z: number, r: number): boolean => on(a) && r > 0 && inMelee(grid(s), a.sq, a.sz, a.z, sq, sz, z, r);
export const higherThan = (a: Unit, b: Unit): boolean => a.z - b.z >= 2;

/** Adjacent to an enemy that is not Knocked Out (5.1). */
export function engaged(s: State, u: Unit): boolean {
  if (!on(u) || u.hp <= 0) return false;
  const c = spots(s).eng;
  if (c[u.id]) return c[u.id] > 0;
  for (const x of s.units) if (x.at === 'in' && x.hp > 0 && !allied(s, u, x) && x.id !== u.id && adj(s, u, x)) { c[u.id] = 1; return true; }
  c[u.id] = -1;
  return false;
}

/* ------------------------------------------------------------ light and dark */

/** 0 lit, 1 Darkness, 2 Magical Darkness, for each square. Null while nothing is dark. A Light Source removes either: Magical Darkness is Darkness (783, 793). */
export function darkMap(s: State): Uint8Array | null {
  const x = spots(s);
  if (x.dark) return x.dark.length ? x.dark : null;
  const any = s.map.dark || s.zones.some((z) => z.dark);
  if (!any) { x.dark = new Uint8Array(0); return null; }
  const g = grid(s), m = new Uint8Array(g.n).fill(s.map.dark && !s.scen.lit ? 1 : 0);
  for (const z of s.zones) if (z.dark) for (const c of zoneCells(s, z)) m[c] = Math.max(m[c], z.dark === 'magical' ? 2 : 1);
  const lamp = (cs: Sq[]): void => { for (const c of cs) m[c] = 0; };
  for (const z of s.zones) if (z.light) lamp(zoneCells(s, z));
  for (const u of s.units) if (on(u)) { const r = lightOf(s, u); if (r > 0) lamp(areaCells(g, { aura: r }, { at: u.sq, self: { sq: u.sq, sz: u.sz }, z: u.z })); }
  for (const o of s.objs) if (o.kind === 'light' && !o.gone && o.held < 0 && o.sq >= 0 && !o.x?.out) lamp(areaCells(g, { burst: Number(o.x?.r ?? 3) }, { at: o.sq }));
  x.dark = m;
  return m;
}
/** Radius of the Light Source that a combatant carries, or 0. */
export const lightOf = (s: State, u: Unit): number => best(s, 'light', u.id, 'max') ?? 0;
export const darkAt = (s: State, sq: Sq): 0 | 1 | 2 => (darkMap(s)?.[sq] ?? 0) as 0 | 1 | 2;
/** In Darkness: at least one of its squares is, as Cover in the target square asks (2.8.4). */
export const inDark = (s: State, u: Unit): boolean => { const m = darkMap(s); if (!m || !on(u)) return false; for (const d of footprint(s.map.w, u.sz)) if (m[u.sq + d]) return true; return false; };

/* ------------------------------------------------------------ zones and areas */

export function zoneCells(s: State, z: Zone): Sq[] {
  if (z.on === undefined) return z.cells;
  const u = s.units[z.on];
  if (!u || !on(u)) return [];
  return areaCells(grid(s), { aura: z.radius ?? 0 }, { at: u.sq, self: { sq: u.sq, sz: u.sz }, z: u.z });
}
export const inZone = (s: State, u: Unit, z: Zone): boolean => { if (!on(u)) return false; const cs = zoneCells(s, z); for (const d of footprint(s.map.w, u.sz)) if (cs.includes(u.sq + d)) return true; return false; };
export const zonesAt = (s: State, u: Unit): Zone[] => s.zones.filter((z) => inZone(s, u, z));
export const area = (s: State, shape: Shape, p: Placement): Sq[] => areaCells(grid(s), shape, p);
/** Combatants on the board with a square among the cells. */
export function unitsAt(s: State, cs: readonly Sq[]): Uid[] {
  const out: Uid[] = [], who = occ(s).who;
  for (const c of cs) { const u = who[c]; if (u >= 0 && !out.includes(u)) out.push(u); }
  return out.sort((a, b) => a - b);
}
/** Does an Aura of `r` inches around `a` reach `b` (2.7.3)? */
export function auraReaches(s: State, a: Unit, b: Unit, r: number): boolean {
  if (!on(a) || !on(b)) return false;
  const g = grid(s), w = g.w;
  for (const da of footprint(w, a.sz)) for (const db of footprint(w, b.sz)) {
    const p = a.sq + da, q = b.sq + db, dx = (p % w) - (q % w), dy = ((p / w) | 0) - ((q / w) | 0);
    if (dx * dx + dy * dy <= r * r && (p === q || areaReaches(g, p, q, a.z))) return true;
  }
  return false;
}

/* ---------------------------------------------------------------- seeing */

/** Farthest LOS in half inches: Blinded, injuries, and weather (2.7.2). */
export function sightMax(s: State, u: Unit): Half {
  let m = best(s, 'sight', u.id, 'min') ?? 999;
  if (hasCond(u, 'blinded')) m = Math.min(m, 2);
  return m * 2;
}
function eyes(s: State, u: Unit, t: Unit | null): number {
  let e = 0;
  for (const m of mods(s, 'ignoreCover', u.id, { tgt: t ? t.id : -1 })) switch (m.m.raw) { case 'through': e |= EYES.through; break; case 'area': e |= EYES.noArea; break; case 'units': e |= EYES.noUnits; break; case 'veil': e |= EYES.noVeil; break; }
  return e;
}
export interface View { ok: boolean; cover: boolean; by: string; why: string; dist: Half; from: Sq; to: Sq }
const NOWHERE: View = { ok: false, cover: false, by: '', why: 'It is not on the board.', dist: 999, from: -1, to: -1 };

/**
 * What `a` sees of `b`, with range, LOS, and Cover from one pair of squares (2.6, 2.7, 2.8). `hide` leaves out combatants on the line, which never
 * count for Hidden (2.8.4). Hidden and Invisible are not considered here: see `unseen`.
 */
export function view(s: State, a: Unit, b: Unit, max: Half = 999, hide = false): View {
  if (!on(a) || !on(b)) return NOWHERE;
  if (a.id === b.id) return { ok: true, cover: false, by: '', why: '', dist: 0, from: a.sq, to: a.sq };
  const g = grid(s), far = Math.min(max, sightMax(s, a)), e = eyes(s, a, b);
  const r = aim(g, a.sq, a.sz, a.z, b.sq, b.sz, b.z, far, hide ? null : occ(s), a.id, b.id, e);
  if (!r.ok) return { ok: false, cover: false, by: r.by, why: r.why === 'Out of range.' && far < max ? 'It is beyond how far you can see.' : r.why, dist: r.dist, from: -1, to: -1 };
  let cover: boolean = r.cover, by: string = r.by;
  if (!cover) { const k = ruleCover(s, a, b, r.to); if (k) { cover = true; by = k; } }
  if (cover && (flag(s, 'noCover', b.id, { by: a.id, tgt: a.id }) || (by !== 'dark' && mods(s, 'ignoreCover', a.id, { tgt: b.id }).some((m) => m.m.raw === undefined || m.m.raw === 'all')))) { cover = false; by = ''; }
  return { ok: true, cover, by, why: r.why, dist: r.dist, from: r.from, to: r.to };
}
/** Cover from Darkness or from a rule, or ''. */
function ruleCover(s: State, a: Unit, b: Unit, to: Sq): string {
  const m = darkMap(s);
  if (m && m[to] && !adj(s, a, b) && !seesInDark(s, a, m[to] as 1 | 2, dist(s, a, b))) return 'dark';
  return flag(s, 'cover', b.id, { by: a.id, tgt: a.id }) ? 'rule' : '';
}
/** Ordinary Darkvision ignores Darkness, but not Magical Darkness (2.8.3). A number is a distance in inches. */
export function seesInDark(s: State, u: Unit, kind: 1 | 2, d: Half): boolean {
  if (flag(s, 'blindsight', u.id)) return true;
  for (const q of kind === 2 ? (['superDark'] as const) : (['darkvision', 'superDark'] as const)) for (const m of mods(s, q, u.id)) if (m.m.raw === undefined || d <= Number(m.m.v?.(m.c) ?? 999) * 2) return true;
  return false;
}
export const hasLos = (s: State, a: Unit, b: Unit): boolean => view(s, a, b).ok;
/** Is one roll of a Power made against Cover (816)? One enemy in Cover among its targets is enough. `far` is its range: a pair of squares beyond it does not count (608). */
export const covered = (s: State, a: Unit, l: readonly Uid[], far: Half = 999): boolean => l.some((t) => { const b = s.units[t]; if (a.id === t || allied(s, a, b)) return false; const v = view(s, a, b, far); return (v.ok ? v : view(s, a, b)).cover; });
export function losToSq(s: State, a: Unit, sq: Sq, max: Half = 999): boolean {
  if (!on(a)) return false;
  const g = grid(s), far = Math.min(max, sightMax(s, a));
  return aim(g, a.sq, a.sz, a.z, sq, 1, g.elev[sq], far, null, a.id, -1, eyes(s, a, null)).ok;
}
/** Why `a` cannot choose `b` for something that requires LOS, although the line is clear: Hidden, Invisible, or a rule (5.9). */
export function unseen(s: State, a: Unit, b: Unit): string | null {
  if (a.id === b.id || allied(s, a, b)) return null;
  // With both conditions, only Invisible counts here (824).
  if (hasCond(b, 'invisible')) { if (!adj(s, a, b) && !ignoresInvisible(s, a, b)) return `${b.name} is Invisible.`; } else if (hasCond(b, 'hidden') && !flag(s, 'seeHidden', a.id, { tgt: b.id })) return `${b.name} is Hidden.`;
  for (const m of mods(s, 'untargetable', b.id, { by: a.id, tgt: a.id })) return `${m.en.r.name} protects ${b.name}.`;
  return null;
}
export const ignoresInvisible = (s: State, a: Unit, b: Unit): boolean => flag(s, 'seeInvisible', a.id, { tgt: b.id }) || (flag(s, 'blindsight', a.id, { tgt: b.id }));

/**
 * A Hidden combatant's own check (5.9): does something reveal it now? Returns the reason, or null. `after` asks what would happen at another place.
 */
export function revealed(s: State, u: Unit): string | null {
  if (!on(u)) return null;
  if (lightOf(s, u) > 0 && !flag(s, 'stayHidden', u.id, { e: { kind: 'light' } })) return 'carries a Light Source';
  if (engaged(s, u)) return 'is Engaged';
  // 7743: who cannot be Hidden loses it, whoever moved.
  if (named(s, 'condImmune', u.id, 'hidden')) return 'cannot be Hidden here';
  const h = hideDistance(s, u) * 2;
  for (const e of s.units) {
    if (e.at !== 'in' || e.hp <= 0 || allied(s, u, e)) continue;
    const v = view(s, e, u, 999, true);
    if (!v.ok) continue;
    if (dist(s, e, u) <= h) return `is within the Hide distance of ${e.name}`;
    if (!v.cover && !flag(s, 'stayHidden', u.id, { by: e.id, tgt: e.id })) return `has no Cover from ${e.name}`;
  }
  return null;
}
/** Why `u` cannot take Hide where it stands (4.3.2), or null. */
export function hideBlocked(s: State, u: Unit): string | null {
  if (engaged(s, u)) return 'You are Engaged.';
  if (lightOf(s, u) > 0 && !flag(s, 'stayHidden', u.id, { e: { kind: 'light' } })) return 'You carry a Light Source.';
  if (u.x?.no_hidden === s.round) return 'You were revealed this round.';
  if (flag(s, 'noHide', u.id)) return 'A rule prevents it.';
  if (flag(s, 'hideAnywhere', u.id)) return null;
  const h = hideDistance(s, u) * 2;
  // Out of LOS of every enemy is enough by itself (1250). Once one of them has LOS, nobody may be within the Hide distance, with LOS or without it (1251).
  let seen = false, close = '';
  for (const e of s.units) {
    if (e.at !== 'in' || e.hp <= 0 || allied(s, u, e)) continue;
    const v = view(s, e, u, 999, true);
    if (dist(s, e, u) <= h) close ||= e.name;
    if (!v.ok) continue;
    seen = true;
    if (!v.cover) return `You have no Cover from ${e.name}.`;
  }
  return seen && close ? `${close} is within your Hide distance.` : null;
}

/* ---------------------------------------------------------------- terrain */

/** Tags of every square under a combatant, together. */
export function tagsUnder(s: State, u: Unit): number { const g = grid(s); let t = 0; if (on(u)) for (const d of footprint(g.w, u.sz)) t |= g.tags[u.sq + d]; return t; }
export function terrainAt(s: State, u: Unit, name: string): boolean {
  if (!on(u)) return false;
  const g = grid(s);
  if (name === 'cover') { for (const d of footprint(g.w, u.sz)) if (g.hide[u.sq + d] || g.type[u.sq + d] === T_COVER) return true; return false; }
  if (name === 'water') return (tagsUnder(s, u) & (TAG.shallow | TAG.deep)) !== 0;
  if (name === 'ice') { for (const d of footprint(g.w, u.sz)) if (g.ice[u.sq + d]) return true; return false; }
  const bit = TAG[name as TagName];
  if (bit) return (tagsUnder(s, u) & bit) !== 0;
  for (const d of footprint(g.w, u.sz)) { const f = s.map.feat[u.sq + d]; if (f >= 0 && s.map.features[f].sem?.includes(name)) return true; }
  return false;
}
/** Is there terrain of a kind within `r` inches (a tag, a type, or a semantic label)? */
export function nearTerrain(s: State, u: Unit, name: string, r: number): boolean {
  if (!on(u)) return false;
  const g = grid(s), bit = TAG[name as TagName] ?? 0;
  for (let c = 0; c < g.n; c++) {
    const f = s.map.feat[c];
    const hit = bit ? g.tags[c] & bit : name === 'cover' ? g.type[c] === 1 : name === 'impassable' ? g.type[c] === 2 : name === 'blocking' ? g.type[c] === 3 : f >= 0 && s.map.features[f].sem?.includes(name);
    if (hit && distTo(s, u, c) <= r * 2) return true;
  }
  return false;
}
WATER.swimming = (s, u) => on(u) && (() => { const g = grid(s); for (const d of footprint(g.w, u.sz)) if (g.tags[u.sq + d] & TAG.deep && g.elev[u.sq + d] === u.z) return true; return false; })();
WATER.slick = (s, u) => (tagsUnder(s, u) & TAG.slippery) !== 0;
WATER.any = (s, u) => (tagsUnder(s, u) & (TAG.shallow | TAG.deep)) !== 0;
SIZE.room = (s, u, to) => (u.sz < 2 && to < 2 ? [u.sq] : resizePlaces(grid(s), occ(s), u.sq, u.sz, to, u.id, inPit(grid(s), u.sq, u.sz)).legal);

/** Height of the surface at a combatant's place. */
export const surface = (s: State, u: Unit): number => level(grid(s), u.sq, u.sz);
export const objAt = (s: State, sq: Sq): Obj[] => s.objs.filter((o) => !o.gone && o.held < 0 && (o.sq === sq || !!o.cells?.includes(sq)));
export const objCells = (o: Obj): Sq[] => o.cells ?? (o.sq >= 0 ? [o.sq] : []);
/** Within Interact distance: adjacent, or on it (4.3.1). */
export function besideObj(s: State, u: Unit, o: Obj, r = 1): boolean {
  if (!on(u) || o.gone) return false;
  if (o.held === u.id) return true;
  if (o.held >= 0) return false;
  const g = grid(s);
  for (const c of objCells(o)) if (inMelee(g, u.sq, u.sz, u.z, c, 1, o.z ?? (g.type[c] === 3 ? u.z : g.elev[c]), r) || (g.type[c] === 3 && distTo(s, u, c) <= 3 * r && Math.abs(u.z - (o.z ?? u.z)) <= r)) return true;
  return false;
}
export { moved, named, losGeom, LOS, sight, SIGHT };
export type { Los };

/* ------------------------------------------------------------- vocabulary */

SPACE.near = (s, a, b, r, los, area2) => { if (!on(a) || !on(b)) return false; if (area2) return auraReaches(s, a, b, r); return dist(s, a, b) <= r * 2 && (!los || view(s, a, b).ok); };
SPACE.inZone = (s, u, z) => inZone(s, u, s.zones[z]);
REACHES.melee = reaches;
REACHES.targetable = (s, a, b, melee) => {
  const no = unseen(s, a, b);
  if (no) return no;
  return melee ? null : view(s, a, b).ok ? null : 'No Line of Sight.';
};
const two = (f: (s: State, a: Unit, b: Unit) => any, miss: any = false) => (c: ECtx, a: number, b: number): any => (a >= 0 && b >= 0 ? f(c.s, c.s.units[a], c.s.units[b]) : miss);
export function count(s: State, kind: string, of: number, r?: number): Uid[] {
  const u = s.units[of];
  return s.units.filter((x) => {
    if (x.at !== 'in' || !u || !on(u)) return false;
    const al = allied(s, u, x), self = x.id === of;
    switch (kind) {
      case 'enemies': if (al || x.hp <= 0) return false; break;
      case 'allies': if (!al || self || x.hp <= 0) return false; break;
      case 'alliesOrSelf': if (!al || x.hp <= 0) return false; break;
      case 'others': if (self) return false; break;
      case 'koAllies': if (!al || self || x.hp > 0) return false; break;
      case 'heroes': if (x.kind !== 'hero' || x.hp <= 0) return false; break;
      case 'monsters': if (x.kind !== 'monster') return false; break;
      case 'any': break;
      default: throw new Error(`count: unknown group "${kind}"`);
    }
    return r === undefined || self || dist(s, u, x) <= r * 2;
  }).map((x) => x.id);
}
Object.assign(VOC.fn, {
  dist: { args: 2, run: two((s, a, b) => (on(a) && on(b) ? dist(s, a, b) / 2 : 99), 99) },
  adj: { args: 2, run: two(adj) },
  los: { args: 2, run: two(hasLos) },
  cover: { args: 2, run: two((s, a, b) => view(s, b, a).cover) },
  sees: { args: 2, run: two((s, a, b) => view(s, a, b).ok && !unseen(s, a, b)) },
  higher: { args: 2, run: two((_s, a, b) => higherThan(a, b)) },
  inReach: { args: [2, 3], run: (c: ECtx, a: number, b: number, r?: number) => a >= 0 && b >= 0 && reaches(c.s, c.s.units[a], c.s.units[b], r ?? meleeReach(c.s, c.s.units[a])) },
  count: { args: [2, 3], run: (c: ECtx, k: string, u: number, r?: number) => (u < 0 ? 0 : count(c.s, k, u, r).length) },
  dark: { args: 1, run: (c: ECtx, u: number) => u >= 0 && inDark(c.s, c.s.units[u]) },
  terrain: { args: 2, run: (c: ECtx, u: number, t: string) => u >= 0 && terrainAt(c.s, c.s.units[u], t) },
  nearTerrain: { args: 3, run: (c: ECtx, u: number, t: string, r: number) => u >= 0 && nearTerrain(c.s, c.s.units[u], t, r) },
  inZoneOf: { args: 2, run: (c: ECtx, u: number, k: string) => u >= 0 && c.s.zones.some((z) => (z.r === k || z.name === k || z.r.startsWith(`${k}#`)) && inZone(c.s, c.s.units[u], z)) },
} satisfies typeof VOC.fn);
Object.assign(VOC.member, {
  engaged: (c, u) => engaged(c.s, c.s.units[u]),
  spd: (c, u) => speed(c.s, c.s.units[u]) / 2,
  shield: (c, u) => !!gear(c.s, c.s.units[u]).shield, metal: (c, u) => gear(c.s, c.s.units[u]).metalAny, metalChest: (c, u) => gear(c.s, c.s.units[u]).metalChest, chest: (c, u) => !!gear(c.s, c.s.units[u]).chest,
  light: (c, u) => lightOf(c.s, c.s.units[u]) > 0, hiddenOrInvisible: (c, u) => hasCond(c.s.units[u], 'hidden') || hasCond(c.s.units[u], 'invisible'),
  swimming: (c, u) => WATER.swimming(c.s, c.s.units[u]), water: (c, u) => WATER.any(c.s, c.s.units[u]),
  hands: (c, u) => gear(c.s, c.s.units[u]).hands, weapons: (c, u) => c.s.units[u].weapons.length, twoHanded: (c, u) => c.s.units[u].weapons.some((w) => w.hands === 2),
  hideDist: (c, u) => hideDistance(c.s, c.s.units[u]), reach: (c, u) => meleeReach(c.s, c.s.units[u]),
  fits: (c: ECtx, u: number, sz: number) => { const x = c.s.units[u]; return !on(x) || x.sz === sz || SIZE.room(c.s, x, sz as SizeCode).length > 0; },
} satisfies typeof VOC.member);
