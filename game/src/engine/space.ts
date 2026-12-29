// Positions and rules together: who can see, reach, and stand near whom. Pure geometry lives in geom.ts and path.ts.
import { type ItemInst, TAG, T_COVER, type Obj, type SizeCode, type Sq, type Src, type State, type Uid, type Unit, type Zone, type Half, type TagName } from './types.ts';
import { OFFER } from './core.ts';
import { aim, areaCells, asWall, auraCovers, buildOcc, cellsOf, distHalf, EYES, feet as feetOf, footprint, grid, inches, inMelee, inPit, level, near2, lineCrosses, los as losGeom, LOS, makerOf, quietMask, resizePlaces, sight, SIGHT, unknown, walled, wards, type Aim, type Grid, type Los, type Occ, type Placement, type Shape, type Weigh } from './geom.ts';
import { allied, amount, asks, best, flag, hasCond, hostile, memo, mods, moved, named, neutral, objOf, scenery, SPACE, SPOTS, touch, zoneEntries } from './query.ts';
import { VOC, WORDS, type ECtx, type Fn } from './expr.ts';
import { bodyOf, isPlace, placeAt } from './place.ts';
import { KINDS, type Near } from './who.ts';
import { attacksOf, blindsees, gear, hideDistance, meleeReach, reachOf, SIZE, speed, WATER } from './unit.ts';
import { REACHES } from './flow.ts';
import { D } from './data.ts';

/** `still`: the bodies of objects, and inert Monsters, which stand in nobody's way. Not those with `x.inert`, for whom the body of an object suffers everything (14126). */
interface Spots { occ: Occ; dark: Uint8Array | null; eng: Int8Array; objs: number; still: Uid[] | null; /** Those who take up no space (8669): in nobody's way, but under every area on their squares. */ over: Uid[] | null; /** Limits of LOS by square: see `dims`. */ dim?: Uint8Array | null; /** See `mistMap`. */ mist?: Uint8Array | null }
const spots = (s: State): Spots => { let x = SPOTS.get(s) as Spots | undefined; if (!x) { const over = overs(s); SPOTS.set(s, (x = { occ: buildOcc(s, undefined, over ? (u) => over.includes(u) : undefined), dark: null, eng: new Int8Array(s.units.length), objs: s.objs.length, still: stills(s), over })); } return x; };
const overs = (s: State): Uid[] | null => { const asked = asks(s, 'noSpace'); let l: Uid[] | null = null; for (const u of s.units) if ((asked || u.x?.on) && on(u) && !u.still && !u.x?.inert && (perch(s, u) !== null || (asked && flag(s, 'noSpace', u.id)))) (l ??= []).push(u.id); return l; };
/** The height at which somebody stands on the body of another (op `mount`), or null for whoever stands on the ground. */
export function perch(s: State, u: Unit): number | null {
  const o = u.x?.on as { u: Uid; h: number } | undefined, b = o && s.units[o.u];
  return b && on(b) && cellsOf(s.map.w, b.sq, b.sz).includes(u.sq) ? b.z + o.h : null;
}
/** Does one of them stand on the other? They are adjacent then, whatever the height. */
const astride = (s: State, a: Unit, b: Unit): boolean => ((a.x?.on as { u: Uid } | undefined)?.u === b.id && perch(s, a) !== null) || ((b.x?.on as { u: Uid } | undefined)?.u === a.id && perch(s, b) !== null);
const stills = (s: State): Uid[] | null => { let l: Uid[] | null = null; for (const u of s.units) if (u.still && u.at === 'in' && !u.x?.inert) (l ??= []).push(u.id); return l; };
export const occ = (s: State): Occ => spots(s).occ;
/** Who stands where, `u` left out. For somebody who may be inside another's space right now: `occ` holds one combatant for each square, and there it may be `u`. */
export const occBut = (s: State, u: Uid): Occ => { const over = spots(s).over; return buildOcc(s, undefined, (x) => x === u || !!over?.includes(x)); };
/**
 * Who stands in the way of `u`: for every question about where it may go, stop, or land. In the middle of a movement it may be in somebody else's space
 * (1321, 1325), and `occ` remembers only one of the two there. So `u` is left out then, and otherwise the board is as it is.
 */
export function occFor(s: State, u: Unit): Occ {
  if (!on(u)) return occ(s);
  const w = s.map.w, n = Math.max(1, u.sz), x = u.sq % w, y = (u.sq / w) | 0;
  for (const v of s.units) if (v.id !== u.id && on(v)) {
    const m = Math.max(1, v.sz), a = v.sq % w, b = (v.sq / w) | 0;
    if (a < x + n && x < a + m && b < y + n && y < b + m) return occBut(s, u.id);
  }
  return occ(s);
}
export const G2 = (s: State): Grid => grid(s);
/** Of which Tier is the Power or scroll that asks: an entry, or a Source? -1 for everything else. */
const tierOf = (by: string | Src | null | undefined): number => (!by ? -1 : typeof by !== 'string' ? (by.k === 'power' || by.k === 'scroll' ? by.tier ?? -1 : -1) : by.startsWith('pow.') ? D.power(by)?.tier ?? -1 : by.startsWith('scr.') ? D.scroll(by)?.tier ?? -1 : -1);
/** The board for the LOS and the areas of whatever asks. It is another one only for a Power of a Tier for which something there is a wall (4726). */
export const board = (s: State, by?: string | Src | null): Grid => { const g = grid(s); return g.wards ? walled(g, tierOf(by)) : g; };
export const cells = (s: State, u: Unit): Sq[] => cellsOf(s.map.w, u.sq, u.sz);

/** Grid distance in half inches between two combatants' closest squares (2.6). */
export const dist = (s: State, a: Unit, b: Unit): Half => distHalf(s.map.w, a.sq, a.sz, b.sq, b.sz);
export const distTo = (s: State, a: Unit, sq: Sq): Half => distHalf(s.map.w, a.sq, a.sz, sq, 1);
export const on = (u: Unit): boolean => u.at === 'in' && u.sq >= 0;
export const adj = (s: State, a: Unit, b: Unit): boolean => on(a) && on(b) && (inMelee(grid(s), a.sq, a.sz, a.z, b.sq, b.sz, b.z, 1) || astride(s, a, b));
export const reaches = (s: State, a: Unit, b: Unit, r: number): boolean => on(a) && on(b) && r > 0 && (inMelee(grid(s), a.sq, a.sz, a.z, b.sq, b.sz, b.z, r) || astride(s, a, b));
/** The same for a combatant that would stand somewhere else. */
export const inMeleeAt = (s: State, a: Unit, sq: Sq, sz: Unit['sz'], z: number, r: number): boolean => on(a) && r > 0 && inMelee(grid(s), a.sq, a.sz, a.z, sq, sz, z, r);
export const higherThan = (a: Unit, b: Unit): boolean => a.z - b.z >= 2;

/** Adjacent, and near enough for that to make enemies Engaged: a rule may keep somebody out of it (`noEngage`). */
export const engages = (s: State, a: Unit, b: Unit): boolean => adj(s, a, b) && !(asks(s, 'noEngage') && (flag(s, 'noEngage', a.id) || flag(s, 'noEngage', b.id)));
/** Adjacent to an enemy that is not Knocked Out (5.1). */
export function engaged(s: State, u: Unit): boolean {
  if (!on(u) || u.hp <= 0) return false;
  const c = spots(s).eng;
  if (c[u.id]) return c[u.id] > 0;
  for (const x of s.units) if (x.at === 'in' && x.hp > 0 && !allied(s, u, x) && x.id !== u.id && engages(s, u, x)) { c[u.id] = 1; return true; }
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
  for (const o of s.objs) if (shines(o) && !o.gone && o.held < 0 && o.sq >= 0) for (const c of objCells(o)) lamp(areaCells(g, { burst: lampOf(o) }, { at: c }));
  x.dark = m;
  return m;
}
/** Radius of the Light Source that a combatant carries, or 0. */
export const lightOf = (s: State, u: Unit): number => { let r = best(s, 'light', u.id, 'max') ?? 0; for (const it of u.items) if (it.lit && it.q > 0) r = Math.max(r, it.lit.n); for (const i of u.carry) { const o = objOf(s, i); if (o && shines(o)) r = Math.max(r, lampOf(o)); } return r; };
/** The light of an item that lies there (4196). */
const glow = (o: Obj): number => (o.x?.item as unknown as ItemInst | undefined)?.lit?.n ?? 0;
const shines = (o: Obj): boolean => ((o.kind === 'light' || !!o.x?.light) && !o.x?.out) || glow(o) > 0;
const lampOf = (o: Obj): number => Number(o.x?.light ?? o.x?.r ?? (glow(o) || 3));
export const darkAt = (s: State, sq: Sq): 0 | 1 | 2 => (darkMap(s)?.[sq] ?? 0) as 0 | 1 | 2;
/** In Darkness: at least one of its squares is, as Cover in the target square asks (2.8.4). */
export const inDark = (s: State, u: Unit): boolean => { const m = darkMap(s); if (!m || !on(u)) return false; for (const d of footprint(s.map.w, u.sz)) if (m[u.sq + d]) return true; return false; };

/* ------------------------------------------------------------ zones and areas */

export function zoneCells(s: State, z: Zone): Sq[] {
  // Inside an area without magic, the areas of Powers stop, and in some also those of special items (4552, 5813).
  const quiet = memo(s, 'quiet', () => quietMask(s.zones, s.map.w * s.map.h)), hush = quiet ? wards(z) : 0;
  const cut = (l: Sq[]): Sq[] => (hush ? l.filter((c) => !(quiet![c] & hush)) : l);
  if (z.on === undefined) return cut(z.cells);
  const u = s.units[z.on];
  if (!u || !on(u)) return [];
  return cut(areaCells(board(s, z.ent), { aura: z.radius ?? 0 }, { at: u.sq, self: { sq: u.sq, sz: u.sz }, z: u.z }));
}
export const inZone = (s: State, u: Unit, z: Zone): boolean => { if (!on(u)) return false; const cs = zoneCells(s, z); for (const d of footprint(s.map.w, u.sz)) if (cs.includes(u.sq + d)) return true; return !!z.rim && squaresBeside(s, u, cs).length > 0; };
/** The squares that a combatant touches where they are, or would touch at `sq`, as long as they are not in the air there: without those below a half that is beyond an edge (836). */
export const feet = (s: State, u: Unit, sq: Sq = u.sq): Sq[] => (u.x?.on ? cellsOf(s.map.w, sq, u.sz) : feetOf(grid(s), sq, u.sz));
/** The same as `inZone` for the ground of an area. A rim reaches whoever is beside it, with any part of them. */
const onZone = (s: State, u: Unit, z: Zone): boolean => { if (!inZone(s, u, z)) return false; if (z.rim || u.sz < 2) return true; const cs = zoneCells(s, z); return feet(s, u).some((c) => cs.includes(c)); };
/** The squares of a zone that a combatant stands on, or is adjacent to. */
export function squaresBeside(s: State, u: Unit, cs: readonly Sq[]): Sq[] { if (!on(u)) return []; const g = grid(s); return cs.filter((c) => inMelee(g, u.sq, u.sz, u.z, c, 1, g.elev[c], 1)); }
export const besideZone = (s: State, u: Unit, z: Zone): boolean => inZone(s, u, z) || squaresBeside(s, u, zoneCells(s, z)).length > 0;
export const zonesAt = (s: State, u: Unit): Zone[] => s.zones.filter((z) => inZone(s, u, z));
export const area = (s: State, shape: Shape, p: Placement, by?: string): Sq[] => areaCells(board(s, by), shape, p);
/** Combatants on the board with a square among the cells, for areas: those who take up no space are there too (8669). */
export function unitsAt(s: State, cs: readonly Sq[]): Uid[] {
  const out = bodiesAt(s, cs), over = spots(s).over;
  if (!over) return out;
  for (const i of over) { const u = s.units[i]; for (const d of footprint(s.map.w, u.sz)) if (cs.includes(u.sq + d)) { out.push(i); break; } }
  return out.sort((a, b) => a - b);
}
/** Who stands in the way there: without those who take up no space. */
export function bodiesAt(s: State, cs: readonly Sq[]): Uid[] {
  const out: Uid[] = [], who = occ(s).who;
  for (const c of cs) { const u = who[c]; if (u >= 0 && !out.includes(u)) out.push(u); }
  // An object of several squares is there once, whatever part of it is in the area.
  const still = spots(s).still;
  if (still) { let had: Set<number> | null = null; for (const i of still) { const u = s.units[i], o = Number(u.x?.obj ?? -1); if (had?.has(o)) continue; for (const d of footprint(s.map.w, u.sz)) if (cs.includes(u.sq + d)) { if (!out.includes(i)) out.push(i); if (o >= 0) (had ??= new Set()).add(o); break; } } }
  return out.sort((a, b) => a - b);
}
/** Does an Aura of `r` inches around `a` reach `b` (2.7.3)? */
export function auraReaches(s: State, a: Unit, b: Unit, r: number, by?: string): boolean {
  if (!on(a) || !on(b)) return false;
  const g = board(s, by);
  for (const d of footprint(g.w, b.sz)) if (auraCovers(g, a.sq, a.sz, a.z, b.sq + d, r)) return true;
  return false;
}

/* ---------------------------------------------------------------- seeing */

const BLINDSIGHT = ['blindsight'] as const, IN_DARK = ['darkvision', 'superDark', 'blindsight'] as const, IN_MAGIC = ['superDark', 'blindsight'] as const;
/** How far senses go, in half inches: 0 without them, 999 for one without a number. */
function sense(s: State, u: Unit, l: readonly ('darkvision' | 'superDark' | 'blindsight')[], t: Uid): Half {
  let r = 0;
  for (const q of l) for (const m of mods(s, q, u.id, { tgt: t, by: t })) r = Math.max(r, m.m.raw === undefined ? 999 : amount(m) * 2);
  return r;
}
/** Does a sense that needs no LOS, such as Tremorsense, notice `x` (4302, 7771)? It is written as a `perception` mod with the type 'sense'. */
export const feels = (s: State, u: Unit, x: Unit): boolean => { for (const m of mods(s, 'perception', u.id, { tgt: x.id, by: x.id })) if (m.m.type === 'sense' && on(u) && on(x) && dist(s, u, x) <= amount(m) * 2) return true; return false; };

/** Farthest LOS in half inches: Blinded, injuries, and weather (2.7.2). `src` is the attack that asks, if one does. */
export function sightMax(s: State, u: Unit, t: Uid = -1, src: Src | null = null): Half {
  let m = 999;
  const l = mods(s, 'sight', u.id, { tgt: t });
  // What clouds the eyes of the holder alone, an injury or a poison, stays (4303).
  if (l.length) { const free = flag(s, 'sightFree', u.id, { tgt: t, src }); for (const a of l) { const dark = a.m.type === 'dark'; if (!free || (a.en.u === u.id && !dark)) m = Math.min(m, Math.max(amount(a) * 2, dark ? sense(s, u, IN_DARK, t) : 0)); } }
  if (m > 4 && hasCond(u, 'blinded') && !named(s, 'ignoreBlind', u.id, 'sight', { by: t, tgt: t })) m = Math.min(m, Math.max(4, sense(s, u, BLINDSIGHT, t)));
  return m;
}
/** How far LOS to and from each square goes, in half inches, or 255. A dark zone counts only where no light reaches, and nobody's Darkvision helps there (13258, 13331, R-224). Null without such a zone. */
function dims(s: State): Uint8Array | null {
  const x = spots(s);
  if (x.dim !== undefined) return x.dim;
  if (!s.zones.some((z) => z.dim !== undefined)) return (x.dim = null);
  const out = new Uint8Array(s.map.w * s.map.h).fill(255), m = darkMap(s);
  for (const z of s.zones) if (z.dim !== undefined && !z.off) for (const c of zoneCells(s, z)) if (!z.dark || m?.[c]) out[c] = Math.min(out[c], z.dim * 2);
  return (x.dim = out);
}
/** The limit of LOS between two footprints that `dim` zones set, in half inches: that of the best square of each. */
function dimTo(s: State, a: Unit, sq: Sq, sz: SizeCode, t: Uid, src: Src | null): Half {
  const d = dims(s);
  if (!d || flag(s, 'sightFree', a.id, { tgt: t, src })) return 999;
  const far = (q: Sq, z: SizeCode): Half => { let r = 0; for (const o of footprint(s.map.w, z)) { const k = d[q + o]; r = Math.max(r, k === 255 ? 999 : k); } return r; };
  return Math.min(far(a.sq, a.sz), far(sq, sz));
}
const wordsOf = (a: { m: { raw?: unknown } }): string[] => (a.m.raw === undefined ? ['all'] : String(a.m.raw).split(' '));
/** 8951: a Light Source ends Magical Darkness that blocks LOS wherever it removes the Darkness. */
export function brighten(s: State): void {
  const l = s.zones.filter((z) => z.v?.noLos === 5 && z.dark && z.on === undefined);
  if (!l.length) return;
  const m = darkMap(s);
  let cut = false;
  for (const z of l) { const cs = z.cells.filter((c) => m?.[c]); if (cs.length < z.cells.length) { z.cells = cs; cut = true; } }
  if (cut) { s.zones = s.zones.filter((z) => !l.includes(z) || z.cells.length); touch(s); moved(s); }
}
/** Magical Darkness that blocks LOS does so except for a Monster with Superior Darkvision within its listed range (8951): the target is within it, or all of that Darkness is. */
function nightEyes(s: State, u: Unit, d: Half, t: Uid): number {
  const l = u.kind === 'monster' ? s.zones.filter((z) => z.v?.noLos === 5 && !z.off) : [];
  if (!l.length) return 0;
  const far = sense(s, u, ['superDark'], t);
  return far > 0 && (d <= far || l.every((z) => zoneCells(s, z).every((c) => distTo(s, u, c) <= far))) ? EYES.noNight : 0;
}
/** `sonar`: Blindsight reaches there. */
function eyes(s: State, u: Unit, t: Unit | null, sonar = false, src: Src | null = null): number {
  let e = sonar ? EYES.through : 0;
  for (const m of mods(s, 'ignoreCover', u.id, { tgt: t ? t.id : -1, src })) for (const w of wordsOf(m)) switch (w) { case 'through': e |= EYES.through; break; case 'area': e |= EYES.noArea; break; case 'units': e |= EYES.noUnits; break; case 'veil': e |= EYES.noVeil; break; }
  return e;
}
/** The squares of areas that provide Cover and move with a combatant (801, 13855), or null. The Grid holds those that stay where they are. */
function mistMap(s: State): Uint8Array | null {
  const x = spots(s);
  if (x.mist !== undefined) return x.mist;
  let m: Uint8Array | null = null;
  for (const z of s.zones) if (z.cover && z.on !== undefined) for (const c of zoneCells(s, z)) (m ??= new Uint8Array(s.map.w * s.map.h))[c] = 1;
  return (x.mist = m);
}
/** Is the Cover of a square one that a cloud or another area gives, and not the terrain? */
const misty = (s: State, sq: Sq): boolean => grid(s).type[sq] !== T_COVER && s.zones.some((z) => z.cover && !z.off && zoneCells(s, z).includes(sq));
export interface View { ok: boolean; cover: boolean; by: string; why: string; dist: Half; from: Sq; to: Sq }
const NOWHERE: View = { ok: false, cover: false, by: '', why: 'It is not on the board.', dist: 999, from: -1, to: -1 };

/**
 * What `a` sees of `b`, with range, LOS, and Cover from one pair of squares (2.6, 2.7, 2.8). `hide` leaves out combatants on the line, which never
 * count for Hidden (2.8.4). Hidden and Invisible are not considered here: see `unseen`. `src` is the attack or the Power that asks, for rules that
 * speak for some only, and `ent` the Power when there is no Source yet.
 */
export function view(s: State, a: Unit, b: Unit, max: Half = 999, hide = false, src: Src | null = null, ent?: string): View {
  if (!on(a) || !on(b)) return NOWHERE;
  if (a.id === b.id) return { ok: true, cover: false, by: '', why: '', dist: 0, from: a.sq, to: a.sq };
  const g = board(s, src ?? ent), sonar = sense(s, a, BLINDSIGHT, b.id) >= dist(s, a, b), far = Math.min(max, sightMax(s, a, b.id, src), dimTo(s, a, b.sq, b.sz, b.id, src)), e = eyes(s, a, b, sonar, src) | nightEyes(s, a, dist(s, a, b), b.id);
  const pick = (weigh: Weigh | null): Aim => aim(g, a.sq, a.sz, a.z, b.sq, b.sz, b.z, far, hide ? null : occ(s), a.id, b.id, e, weigh);
  let r = pick(null);
  if (!r.ok) return { ok: false, cover: false, by: r.by, why: r.why === 'Out of range.' && far < max ? 'It is beyond how far you can see.' : r.why, dist: r.dist, from: -1, to: -1 };
  // Each source of Cover may be ignored by itself (812). "Ignore Cover" without a source ignores that of Darkness too (R-219).
  const kept: Partial<Record<string, boolean>> = {}, holds = (k: string): boolean => (kept[k] ??= !flag(s, 'noCover', b.id, { by: a.id, tgt: a.id, src, e: { from: k } }) && !mods(s, 'ignoreCover', a.id, { tgt: b.id, src }).some((x) => { const l = wordsOf(x); return l.includes('all') || (k === 'dark' && l.includes('dark')); }));
  const m = darkMap(s), mist = mistMap(s), c = { by: a.id, tgt: a.id, src };
  let close: boolean | undefined;
  const beside = (): boolean => (close ??= adj(s, a, b));
  /** What gives Cover on one line: what lies on it, or else what the target square itself is in (801). */
  const from = (x: Los, q: Sq): string => (x.cover && !(sonar && x.by === 'space' && misty(s, q)) && holds(x.by) ? x.by
    : mist?.[q] && !sonar && !(e & EYES.noArea) && !beside() && holds('space') ? 'space'
    : m?.[q] && !beside() && !seesInDark(s, a, m[q] as 1 | 2, dist(s, a, b), b.id) && holds('dark') ? 'dark' : '');
  let by = from(r, r.to);
  // Larger combatants may have another pair of squares without any Cover, and then it is used (608, 806).
  if (by && (a.sz > 1 || b.sz > 1)) { r = pick((x, q) => from(x, q) !== ''); by = from(r, r.to); }
  if (!by && flag(s, 'cover', b.id, c) && !(sonar && mods(s, 'cover', b.id, c).every((x) => x.en.u < 0)) && holds('rule')) by = 'rule';
  return { ok: true, cover: by !== '', by, why: r.why, dist: r.dist, from: r.from, to: r.to };
}
/** Ordinary Darkvision ignores Darkness, but not Magical Darkness (2.8.3). A number is a distance in inches. */
export const seesInDark = (s: State, u: Unit, kind: 1 | 2, d: Half, t: Uid = -1): boolean => d <= sense(s, u, kind === 2 ? IN_MAGIC : IN_DARK, t);
export const hasLos = (s: State, a: Unit, b: Unit, ent?: string): boolean => view(s, a, b, 999, false, null, ent).ok;
/** Is one roll of a Power made against Cover (816)? One enemy in Cover among its targets is enough. `far` is its range: a pair of squares beyond it does not count (608). */
export const covered = (s: State, a: Unit, l: readonly Uid[], far: Half = 999, src: Src | null = null): boolean => l.some((t) => { const b = s.units[t]; if (a.id === t || allied(s, a, b)) return false; const v = view(s, a, b, far, false, src); return (v.ok ? v : view(s, a, b, 999, false, src)).cover; });
/** What limits and helps LOS to a square. */
const toSq = (s: State, a: Unit, sq: Sq, max: Half): [far: Half, eyes: number] => [Math.min(max, sightMax(s, a), dimTo(s, a, sq, 0, -1, null)), eyes(s, a, null, sense(s, a, BLINDSIGHT, -1) >= distTo(s, a, sq)) | nightEyes(s, a, distTo(s, a, sq), -1)];
export function losToSq(s: State, a: Unit, sq: Sq, max: Half = 999, ent?: string): boolean {
  if (!on(a)) return false;
  const g = board(s, ent), [far, e] = toSq(s, a, sq, max);
  return aim(g, a.sq, a.sz, a.z, sq, 1, g.elev[sq], far, null, a.id, -1, e).ok;
}
/** Why a combatant does not see a square, however far it is, or null. */
export function sightNo(s: State, a: Unit, sq: Sq, ent?: string): string | null {
  const g = board(s, ent), [far, e] = toSq(s, a, sq, 999), v = aim(g, a.sq, a.sz, a.z, sq, 1, g.elev[sq], far, null, a.id, -1, e);
  return v.ok ? null : v.why === 'Out of range.' ? 'That square is farther away than they can see.' : 'That square is not in LOS: something stands in the way.';
}
/** The two ends of the sight line from a combatant to a square, or null. */
export function lineTo(s: State, a: Unit, sq: Sq, max: Half = 999, ent?: string): [Sq, Sq] | null {
  if (!on(a)) return null;
  const g = board(s, ent), [far, e] = toSq(s, a, sq, max), v = aim(g, a.sq, a.sz, a.z, sq, 1, g.elev[sq], far, null, a.id, -1, e);
  return v.ok ? [v.from, v.to] : null;
}
/**
 * Why `a` cannot choose `b` for something that requires LOS, although the line is clear: Hidden, Invisible, or a rule (5.9). `src` is the attack
 * that asks, and `e` says what an effect is.
 */
export function unseen(s: State, a: Unit, b: Unit, src: Src | null = null, e?: Record<string, unknown>): string | null {
  if (a.id === b.id || allied(s, a, b)) return null;
  // With both conditions, only Invisible counts here (824).
  if (hasCond(b, 'invisible')) { if (!adj(s, a, b) && !ignoresInvisible(s, a, b, src)) return `${b.name} is Invisible.`; } else if (hasCond(b, 'hidden') && !flag(s, 'seeHidden', a.id, { by: b.id, tgt: b.id, src }) && !blindsees(s, a, b) && !feels(s, a, b)) return `${b.name} is Hidden.`;
  for (const m of mods(s, 'untargetable', b.id, { by: a.id, tgt: a.id, src, e: { kind: 'enemy', ...e } })) return `${m.en.r.name} protects ${b.name}.`;
  return pastNo(s, a, b, src, e?.ent as string | undefined);
}
/** 1890: allies cannot target somebody Hidden either, unless they can see or sense them. Invisible hides nobody from allies, and governs alone when both apply (824). */
export const veiled = (s: State, a: Unit, b: Unit): string | null => (a.id !== b.id && allied(s, a, b) && hasCond(b, 'hidden') && !hasCond(b, 'invisible') && !flag(s, 'seeHidden', a.id, { by: b.id, tgt: b.id }) && !blindsees(s, a, b) && !feels(s, a, b) ? `${b.name} is Hidden.` : null);
/** The zones whose rule holds something against this combatant (`noPast`, `noRaze`), with their squares. The `if` is asked about them, as with `barred`. */
function against(s: State, q: 'noPast' | 'noRaze', u: Uid): { name: string; cells: Sq[] }[] {
  if (u < 0 || !asks(s, q)) return NIL;
  const out: { name: string; cells: Sq[] }[] = [];
  for (const en of zoneEntries(s)) for (const m of en.r.mods[q] ?? []) { const z = s.zones[en.z!]; if (!m.if || m.if({ s, self: u, tgt: z.own, by: z.own, own: z.own, it: -1, src: null, v: z.v, e: {} })) out.push({ name: en.r.name, cells: zoneCells(s, z) }); }
  return out;
}
const NIL: never[] = [];
/**
 * Why `a` cannot target a combatant or a square past a zone with `noPast`, or null: the line that is used for LOS crosses it (R-125), or without
 * LOS, for what needs none, the straight line between them. What stands in the zone is neither through nor past its own square.
 */
export function pastNo(s: State, a: Unit, b: Unit | Sq, src: Src | null = null, ent?: string): string | null {
  const l = against(s, 'noPast', a.id);
  if (!l.length || !on(a) || (typeof b !== 'number' && !on(b))) return null;
  const v = typeof b === 'number' ? null : view(s, a, b, 999, false, src, ent), line = (typeof b === 'number' ? lineTo(s, a, b, 999, ent) : v!.ok ? [v!.from, v!.to] : null) ?? [a.sq, typeof b === 'number' ? b : b.sq];
  const own = [...cells(s, a), ...(typeof b === 'number' ? [b] : cells(s, b))], z = l.find((x) => lineCrosses(s.map.w, s.map.h, line[0], line[1], x.cells.filter((q) => !own.includes(q))));
  return z ? `${z.name} is in the way.` : null;
}
/** Those of these squares whose terrain and objects this combatant cannot open or destroy (`noRaze`). */
export const kept = (s: State, by: Uid, cs: readonly Sq[]): Sq[] => { const l = against(s, 'noRaze', by); return l.length ? cs.filter((q) => l.some((z) => z.cells.includes(q))) : NIL; };
export const ignoresInvisible = (s: State, a: Unit, b: Unit, src: Src | null = null): boolean => flag(s, 'seeInvisible', a.id, { by: b.id, tgt: b.id, src }) || blindsees(s, a, b) || feels(s, a, b);

/**
 * A Hidden combatant's own check (5.9): does something reveal it now? Returns the reason, or null. `after` asks what would happen at another place.
 */
export function revealed(s: State, u: Unit): string | null {
  if (!on(u)) return null;
  // 7746: who cannot be Hidden loses it, whoever moved.
  if (named(s, 'condImmune', u.id, 'hidden', { e: { c: 'hidden' } })) return 'cannot be Hidden here';
  const keeps = (kind: string, e?: Unit): boolean => flag(s, 'stayHidden', u.id, { ...(e ? { by: e.id, tgt: e.id } : {}), e: { kind } });
  if (keeps('reveal')) return null;
  if (lightOf(s, u) > 0 && !keeps('light')) return 'carries a Light Source';
  if (engaged(s, u) && !keeps('engaged')) return 'is Engaged';
  const ghost = ghostly(s, u);
  for (const e of s.units) {
    if (e.at !== 'in' || e.hp <= 0 || allied(s, u, e)) continue;
    const v = view(s, e, u, 999, true);
    if (!v.ok) continue;
    if (dist(s, e, u) <= hideDistance(s, u, e) * 2 && !keeps('near', e)) return `is within the Hide distance of ${e.name}`;
    if (!v.cover && !ghost && !keeps('cover', e)) return `has no Cover from ${e.name}`;
  }
  return null;
}
/** Treated as having Cover from everyone, but only to become and to remain Hidden (2851). */
const ghostly = (s: State, u: Unit): boolean => mods(s, 'hideAnywhere', u.id).some((m) => m.m.raw === 'cover');
/** Why `u` cannot take Hide where it stands (4.3.2), or null. */
export function hideBlocked(s: State, u: Unit): string | null {
  if (engaged(s, u)) return 'You are Engaged.';
  if (lightOf(s, u) > 0 && !flag(s, 'stayHidden', u.id, { e: { kind: 'light' } })) return 'You carry a Light Source.';
  if (u.x?.no_hidden === s.round) return 'You were revealed this round.';
  if (flag(s, 'noHide', u.id) || named(s, 'condImmune', u.id, 'hidden', { e: { c: 'hidden', ent: 'act.hide', what: 'action' } })) return 'A rule prevents it.';
  if (mods(s, 'hideAnywhere', u.id).some((m) => m.m.raw === undefined)) return null;
  const ghost = ghostly(s, u);
  // Out of LOS of every enemy is enough by itself (1250). An enemy within the Hide distance prevents it only with LOS, as in the rule for losing Hidden (1251, 1910, owner's section 5).
  let close = '';
  for (const e of s.units) {
    if (e.at !== 'in' || e.hp <= 0 || allied(s, u, e)) continue;
    const v = view(s, e, u, 999, true);
    if (!v.ok) continue;
    if (dist(s, e, u) <= hideDistance(s, u, e) * 2) close ||= e.name;
    if (!v.cover && !ghost) return `You have no Cover from ${e.name}.`;
  }
  return close ? `${close} is within your Hide distance.` : null;
}

/* ---------------------------------------------------------------- terrain */

/** Tags of every square under a combatant, together. */
export function tagsUnder(s: State, u: Unit): number { const g = grid(s); let t = 0; if (on(u)) for (const d of footprint(g.w, u.sz)) t |= g.tags[u.sq + d]; return t; }
export function terrainAt(s: State, u: Unit, name: string): boolean {
  if (!on(u)) return false;
  const g = grid(s);
  // R-22: in Cover, with no enemy named, is to occupy Cover Terrain or an area that provides Cover. Darkness is one (789).
  if (name === 'cover terrain') { for (const d of footprint(g.w, u.sz)) if (g.type[u.sq + d] === T_COVER) return true; return false; }
  if (name === 'any cover') { const m = darkMap(s); for (const d of footprint(g.w, u.sz)) if (m?.[u.sq + d]) return true; return terrainAt(s, u, 'cover'); }
  if (name === 'cover') { const mist = mistMap(s); for (const d of footprint(g.w, u.sz)) if (g.hide[u.sq + d] || g.type[u.sq + d] === T_COVER || mist?.[u.sq + d]) return true; return false; }
  if (name === 'water') return (tagsUnder(s, u) & (TAG.shallow | TAG.deep)) !== 0;
  if (name === 'ice') { for (const d of footprint(g.w, u.sz)) if (g.ice[u.sq + d]) return true; return false; }
  const bit = TAG[name as TagName];
  if (bit) return (tagsUnder(s, u) & bit) !== 0;
  if (name.includes(' ')) return name.split(' ').some((x) => terrainAt(s, u, x));
  const is = kindOfSq(s, name);
  for (const d of footprint(g.w, u.sz)) if (is(u.sq + d)) return true;
  return false;
}
/** Types of terrain by name. */
const TYPES: Partial<Record<string, number>> = { open: 0, cover: 1, impassable: 2, blocking: 3 };
/** A terrain piece, a door, or a wall, and not the ground itself. */
export const pieceAt = (s: State, c: Sq): boolean => { const g = grid(s), k = g.feat[c]; return k >= 0 && (g.type[c] !== 0 || g.elev[c] !== 0 || (g.tags[c] & ~(TAG.natural | TAG.indoors)) !== 0 || !!s.map.features[k].hazard); };
/** What makes a square terrain of a kind: a tag, a type, a semantic label, or 'any' for a terrain piece. Several words mean any of them. */
function kindOfSq(s: State, name: string): (c: Sq) => boolean {
  if (name.includes(' ')) { const l = name.split(' ').map((x) => kindOfSq(s, x)); return (c) => l.some((f) => f(c)); }
  const g = grid(s), type = TYPES[name], bit = name === 'water' ? TAG.shallow | TAG.deep : TAG[name as TagName] ?? 0;
  if (type !== undefined) return (c) => g.type[c] === type || (g.tags[c] & bit) !== 0;
  if (bit) return (c) => (g.tags[c] & bit) !== 0;
  if (name === 'any') return (c) => pieceAt(s, c);
  if (name === 'ice') return (c) => g.ice[c] !== 0;
  return (c) => g.feat[c] >= 0 && !!s.map.features[g.feat[c]].sem?.includes(name);
}
export function terrainCells(s: State, name: string): Sq[] { const is = kindOfSq(s, name), out: Sq[] = []; for (let c = 0, n = s.map.w * s.map.h; c < n; c++) if (is(c)) out.push(c); return out; }
/** Is there terrain of a kind within `r` inches, or adjacent? `other` leaves out the piece whose surface they stand on (7112). */
export function nearTerrain(s: State, u: Unit, name: string, r: number | 'adj', other = false): boolean {
  if (!on(u)) return false;
  const g = grid(s), is = kindOfSq(s, name), far = r === 'adj' ? 2 : Math.ceil(r) + 1, x = u.sq % g.w, y = (u.sq / g.w) | 0, own: number[] = other ? cellsOf(g.w, u.sq, u.sz).map((q) => g.feat[q]) : [];
  for (let j = Math.max(0, y - far); j < Math.min(g.h, y + far + 3); j++) for (let i = Math.max(0, x - far); i < Math.min(g.w, x + far + 3); i++) {
    const c = j * g.w + i;
    if (is(c) && !(other && (g.feat[c] < 0 || own.includes(g.feat[c]))) && (r === 'adj' ? touches(g, u, c) : distTo(s, u, c) <= near2(r))) return true;
  }
  return false;
}
/** Is the square beside them or under them, whatever the height of a wall or a pit there? */
const touches = (g: Grid, u: Unit, c: Sq): boolean => { const w = g.w, x = (c % w) - (u.sq % w), y = ((c / w) | 0) - ((u.sq / w) | 0), n = Math.max(1, u.sz); return x >= -1 && y >= -1 && x <= n && y <= n; };
/** Do they stand or float in water with one of these tags? Whoever is in the air above it does not. */
const inIt = (s: State, u: Unit, t: number): boolean => { if (!on(u)) return false; const g = grid(s); for (const d of footprint(g.w, u.sz)) if (g.tags[u.sq + d] & t && g.elev[u.sq + d] === u.z) return true; return false; };
WATER.swimming = (s, u) => inIt(s, u, TAG.deep);
WATER.slick = (s, u) => (tagsUnder(s, u) & TAG.slippery) !== 0;
WATER.any = (s, u) => inIt(s, u, TAG.shallow | TAG.deep);
SIZE.room = (s, u, to) => (u.sz < 2 && to < 2 ? [u.sq] : resizePlaces(grid(s), occFor(s, u), u.sq, u.sz, to, u.id, inPit(grid(s), u.sq, u.sz)).legal);

/** The parts of the ground that hang together, by square: a step of more than 1" divides them, and walls stand on the ground (7771). */
const LANDS = new WeakMap<Grid, Int16Array>();
function lands(g: Grid): Int16Array {
  let l = LANDS.get(g);
  if (l) return l;
  LANDS.set(g, (l = new Int16Array(g.n)));
  const z = (c: Sq): number => (g.type[c] >= 2 ? g.low[c] : g.elev[c]);
  for (let i = 0, k = 0; i < g.n; i++) if (!l[i]) {
    const todo = [i];
    l[i] = ++k;
    for (let c = todo.pop(); c !== undefined; c = todo.pop()) {
      const x = c % g.w;
      for (const q of [x > 0 ? c - 1 : -1, x < g.w - 1 ? c + 1 : -1, c - g.w, c + g.w]) if (q >= 0 && q < g.n && !l[q] && Math.abs(z(q) - z(c)) <= 1) { l[q] = k; todo.push(q); }
    }
  }
  return l;
}
/** Do two combatants touch the same continuous ground? Nobody does who swims, or who is in the air or on something above it. */
export function grounded(s: State, a: Unit, b: Unit): boolean {
  if (!on(a) || !on(b)) return false;
  const g = grid(s), l = lands(g), down = (u: Unit): boolean => u.z === level(g, u.sq, u.sz) && !WATER.swimming(s, u);
  return down(a) && down(b) && l[a.sq] === l[b.sq];
}
/** Height of the surface at a combatant's place: the ground, or the body of another on which they stand. */
export const surface = (s: State, u: Unit): number => (u.x?.on ? perch(s, u) : null) ?? level(grid(s), u.sq, u.sz);
/** The ground as somebody's party knows it: without the terrain that is hidden from them. What they may declare goes by this. */
export const known = (s: State, u: Unit): Grid => { const side = (u.x?.eyes ?? u.side) as number, bit = side === 2 ? 0 : 1 << side; return bit && s.patches.some((p) => (p.hid ?? 0) & bit) ? memo(s, `known${bit}`, () => grid(unknown(s, bit))) : grid(s); };
/** The same for a party. */
export const knownTo = (s: State, side: 0 | 1): Grid => (s.patches.some((p) => (p.hid ?? 0) >> side & 1) ? grid(unknown(s, 1 << side)) : grid(s));
/**
 * Ground that looks solid and may be open (11613): a side that does not know which walls are which is offered no square in any of them, since those of the solid
 * one alone would be missing. Once it knows the solid one, or an Illusory one, that is open ground like any other.
 */
OFFER.fair = (s, side, _u, l, sz = 1) => {
  if (!l.some((o) => o.sq !== undefined) || !s.patches.some((p) => (p.hid ?? 0) >> side & 1)) return l;
  const g = G2(s), open = new Set(s.zones.flatMap((z) => ((z.open ?? 0) >> side & 1 ? z.cells : []))), out = l.filter((o) => o.sq === undefined || o.u !== undefined || !cellsOf(g.w, o.sq, sz as 1).some((c) => c < g.n && asWall(g, c) && !open.has(c)));
  return out.some((o) => o.sq !== undefined) ? out : l;
};
export const objAt = (s: State, sq: Sq): Obj[] => s.objs.filter((o) => !o.gone && o.held < 0 && (o.sq === sq || !!o.cells?.includes(sq)));
export const objCells = (o: Obj): Sq[] => o.cells ?? (o.sq >= 0 ? [o.sq] : []);
/** Within Interact distance: adjacent, or on it (4.3.1). */
export function besideObj(s: State, u: Unit, o: Obj, r = 1): boolean {
  if (!on(u) || o.gone) return false;
  if (o.held === u.id) return true;
  if (o.held >= 0) return false;
  // An ice wall is reached alike, solid or Illusory: that is what the Interact is to tell (11613).
  const g = grid(s), wall = (c: Sq): boolean => g.type[c] === 3 || o.kind === 'ice-wall';
  for (const c of objCells(o)) if (inMelee(g, u.sq, u.sz, u.z, c, 1, o.z ?? (wall(c) ? u.z : g.elev[c]), r) || (wall(c) && distTo(s, u, c) <= 3 * r && Math.abs(u.z - (o.z ?? u.z)) <= r)) return true;
  return false;
}
export { moved, named, losGeom, LOS, sight, SIGHT };
export type { Los };

/* ------------------------------------------------------------- vocabulary */

SPACE.near = (s, a, b, r, los, area2, src, ent) => { if (!on(a) || !on(b)) return false; if (area2 && typeof r === 'number') return auraReaches(s, a, b, r, ent); return within(s, a, b, r, r === 'melee' ? reachNow(s, src ?? null) ?? meleeReach(s, a) : 0) && (!los || view(s, a, b, typeof r === 'number' ? near2(r) : 999, false, null, ent).ok); };
SPACE.fromObj = (s, i, cs) => { let d = 999; const o = objOf(s, i); if (o && !o.gone) for (const a of o.held >= 0 ? [s.units[o.held].sq] : objCells(o)) for (const c of cs) d = Math.min(d, distHalf(s.map.w, a, 1, c, 1)); return inches(d); };
SPACE.nearObj = (s, i, u, r, los, area2) => {
  const o = objOf(s, i);
  if (!on(u) || !o || o.gone) return false;
  if (o.held >= 0) return SPACE.near(s, s.units[o.held], u, r, los, area2);
  if (typeof r !== 'number') return besideObj(s, u, o);
  for (const c of objCells(o)) if ((area2 ? auraReaches(s, bodyOf(s, placeAt(c)), u, r) : distTo(s, u, c) <= near2(r)) && (!los || losToSq(s, u, c, area2 ? 999 : near2(r)))) return true;
  return false;
};
SPACE.inZone = (s, u, z) => inZone(s, u, s.zones[z]);
SPACE.onZone = (s, u, z) => onZone(s, u, s.zones[z]);
SPACE.onObj = (s, i, u) => { const o = objOf(s, i); return SPACE.nearObj(s, i, u, 0, false) && (o!.held >= 0 || feet(s, u).some((c) => objCells(o!).includes(c))); };
SPACE.inside = (s, z) => (s.zones[z].rim ? s.units.filter((u) => inZone(s, u, s.zones[z])).map((u) => u.id) : unitsAt(s, zoneCells(s, s.zones[z])));
SPACE.holds = (s, z, cs) => { const l = zoneCells(s, s.zones[z]); return cs.some((c) => l.includes(c)); };
SPACE.from = (s, u, cs) => { let d = 999; if (on(u)) for (const c of cs) d = Math.min(d, distTo(s, u, c)); return inches(d); };
REACHES.melee = reaches;
REACHES.targetable = (s, a, b, melee) => {
  const no = unseen(s, a, b);
  if (no) return no;
  return melee ? null : view(s, a, b).ok ? null : 'No Line of Sight.';
};
const two = (f: (s: State, a: Unit, b: Unit, ent?: string) => any, miss: any = false) => (c: ECtx, a: number, b: number): any => (a >= 0 && b >= 0 ? f(c.s, bodyOf(c.s, a), bodyOf(c.s, b), c.ent) : miss);
/** Melee distance of the attack in progress, 0 for one at range, or null when there is no attack. */
const reachNow = (s: State, src: Src | null): number | null => {
  if (src?.k !== 'attack' || src.by < 0) return null;
  if (!src.melee) return 0;
  const u = s.units[src.by], a = attacksOf(s, u).find((x) => x.how === 'melee' && x.w === (src.weapon ?? -1) && x.nat === src.nat);
  return a ? reachOf(s, u, a.p) : meleeReach(s, u);
};
/** Is `x` within `r` of `a`: inches on the grid, 'adj' for adjacent, or 'melee' for the melee distance `reach`? */
export const within = (s: State, a: Unit, x: Unit, r: Near, reach = 0): boolean => (typeof r === 'number' ? on(a) && on(x) && dist(s, a, x) <= near2(r) : r === 'adj' ? adj(s, a, x) : reaches(s, x, a, reach));
/** Where somebody died, as something to measure to. */
export const fallen = (s: State, x: Unit): Unit => bodyOf(s, placeAt(x.sq, x.sz));
/** What narrows a query: whose side it is when the centre is a place, LOS from the centre, a filter, and what 'melee' means. */
export interface Ask { /** An effect on each of them, found as for an Aura of that size (RC532 772). 2: one that damages, for which scenery is an enemy too (7854). */ each?: 0 | 1 | 2; ref?: Uid; los?: boolean; /** The entry that asks: LOS of a Power is its own (4726). */ ent?: string; f?: (x: Uid) => boolean; reach?: number }
/** Everyone of a kind around a combatant or a place. Sides are those of the combatant, or of `ref` around a place. */
export function count(s: State, kind: string, of: number, r?: Near, o: Ask = {}): Uid[] {
  const c = bodyOf(s, of), u = isPlace(of) ? s.units[o.ref ?? -1] : c;
  if (kind === 'held') return s.units.filter((x) => x.at === 'swallowed' && x.by === of && (!o.f || o.f(x.id))).map((x) => x.id);
  if (kind === 'deadAllies') return s.units.filter((x) => x.at === 'dead' && x.kind === 'hero' && !!u && allied(s, u, x) && (r === undefined || within(s, c, fallen(s, x), r, o.reach)) && (!o.los || losToSq(s, c, x.sq, 999, o.ent)) && (!o.f || o.f(x.id))).map((x) => x.id);
  const sided = kind !== 'heroes' && kind !== 'heroesUp' && kind !== 'monsters' && kind !== 'any';
  if (!c || !on(c) || (!u && sided)) { if (!KINDS.has(kind)) throw new Error(`count: unknown group "${kind}"`); return []; }
  return s.units.filter((x) => {
    if (x.at !== 'in' || x.still) return false;
    // Only a Hero stays at 0 HP, and is whoever they were before (461, 1791). Anyone else there is on the way out.
    const foe = !!u && (hostile(s, u, x) || (o.each === 2 && u.side !== 2 && scenery(s, x))), al = !!u && !foe && allied(s, u, x) && !neutral(s, u, x), self = !!u && x.id === u.id, out = x.hp <= 0 && x.kind !== 'hero';
    switch (kind) {
      case 'enemies': if (!foe || out) return false; break;
      case 'enemiesUp': if (!foe || x.hp <= 0) return false; break;
      case 'allies': if (!al || self || out) return false; break;
      case 'alliesUp': if (!al || self || x.hp <= 0) return false; break;
      case 'alliesOrSelf': if (!al || out) return false; break;
      case 'others': if (self) return false; break;
      case 'koAllies': if (!al || self || x.hp > 0) return false; break;
      case 'heroes': if (x.kind !== 'hero') return false; break;
      case 'heroesUp': if (x.kind !== 'hero' || x.hp <= 0) return false; break;
      case 'monsters': if (x.kind !== 'monster') return false; break;
      case 'any': break;
      default: throw new Error(`count: unknown group "${kind}"`);
    }
    // "Within 1"" includes every adjacent square (610), so its circle takes in the diagonal neighbours.
    const wave = !!o.each && typeof r === 'number' && r < 99;
    if (x.id !== of && ((r !== undefined && !(wave ? auraReaches(s, c, x, r === 1 ? 1.5 : r, o.ent) : within(s, c, x, r, o.reach))) || (o.los && !(clear(s, c, x, o.ent) && onePair(s, c, x, r, o.ent))))) return false;
    return !o.f || o.f(x.id);
  }).map((x) => x.id);
}
/** With LOS, too, a distance is that of one pair of squares: the pair that is in sight is also the one within reach (608). */
const onePair = (s: State, a: Unit, b: Unit, r?: Near, ent?: string): boolean => typeof r !== 'number' || (a.sz < 2 && b.sz < 2) || isPlace(a.id) || isPlace(b.id) || view(s, a, b, r * 2, false, null, ent).ok;
/** LOS between a combatant or a place and another. A place sees as far as the line goes. */
function clear(s: State, a: Unit, b: Unit, ent?: string): boolean {
  if (!isPlace(b.id)) return isPlace(a.id) ? losToSq(s, b, a.sq, 999, ent) : hasLos(s, a, b, ent);
  if (!isPlace(a.id)) return losToSq(s, a, b.sq, 999, ent);
  return aim(board(s, ent), a.sq, a.sz, a.z, b.sq, b.sz, b.z, 999, null, -1, -1, 0).ok;
}
/** What a query of an expression goes by: whoever holds the rule, the distance of the attack, and a filter that sees each candidate as `it`. */
export function asker(c: ECtx, of: Uid, f?: Fn | null, r?: Near, los = false): Ask {
  const ref = c.self >= 0 ? c.self : c.own, o: Ask = { ref, los, ...(c.ent === undefined ? {} : { ent: c.ent }) };
  if (r === 'melee') { const h = isPlace(of) || c.self >= 0 ? ref : of; o.reach = reachNow(c.s, c.src) ?? (h >= 0 ? meleeReach(c.s, c.s.units[h]) : 0); }
  if (f) { const e = { ...c }; o.f = (x) => { e.it = x; return !!f(e); }; }
  return o;
}
/**
 * R-327: they are in an area of the ground, and not in the air above it (1325). A flight enters where it lands, and a fall where it ends, unless it began on the
 * ground of the same area. Forced movement enters with each square of its way where its feet are on the ground, wherever it ends (836). `at` is the hook that asks. The rule of the area listens to `enters`, `moveEnd`, and `fell` for "enters", and to `actStart` or `actEnd` if it names them.
 */
export function treads(c: ECtx, a: Uid, at: string): boolean {
  const s = c.s, u = s.units[a], kind = c.e?.kind;
  // Would it be a hazard to them (R-331)?
  if (c.e?.ask) return !!u;
  if (u && at === 'enters' && kind === 'forced' && c.z !== undefined) return ((c.e!.trod ?? []) as Sq[]).some((sq) => onZone(s, { ...u, sq }, s.zones[c.z!]));
  // Near an object the trigger has counted only the squares where the feet were on the ground.
  if (u && at === 'enters' && kind === 'forced' && c.names?.obj !== undefined) return true;
  if (!u || u.z > surface(s, u)) return false;
  if (at === 'enters') return kind !== 'fly' && kind !== 'fall';
  if (at === 'fell') { const off = c.e?.off as Sq | undefined; return !(off !== undefined && off >= 0 && c.z !== undefined && onZone(s, { ...u, sq: off }, s.zones[c.z])); }
  return at !== 'moveEnd' || (kind === 'fly' && (c.e!.trail as Sq[]).at(-1) === u.sq);
}
/** Is nobody of that kind closer to `a` than `b` is? */
const isNearest = (c: ECtx, a: Uid, b: Uid, kind = 'enemies', f?: Fn): boolean => {
  if (a < 0 || b < 0) return false;
  const s = c.s, l = count(s, kind, a, undefined, asker(c, a, f)).filter((x) => x !== a), from = bodyOf(s, a), d = dist(s, from, s.units[b]);
  return l.includes(b) && l.every((x) => dist(s, from, s.units[x]) >= d);
};
Object.assign(VOC.fn, {
  dist: { args: 2, run: two((s, a, b) => (on(a) && on(b) ? dist(s, a, b) / 2 : 99), 99) },
  adj: { args: 2, run: two(adj) },
  los: { args: 2, run: two(clear) },
  // While `b` attacks, or uses a Power, it is the Cover from that: some rules give it, or ignore it, for some attacks only (11992).
  cover: { args: 2, run: (c: ECtx, a: number, b: number) => a >= 0 && b >= 0 && view(c.s, bodyOf(c.s, b), bodyOf(c.s, a), 999, false, c.src && c.src.by === b ? c.src : null).cover },
  // Cover that counts for Hidden: not that of a combatant on the sight line (2.8.4, R-138).
  hideCover: { args: 2, run: two((s, a, b) => view(s, b, a, 999, true).cover) },
  sees: { args: 2, run: two((s, a, b, ent) => view(s, a, b, 999, false, null, ent).ok && !unseen(s, a, b)) },
  higher: { args: 2, run: two((_s, a, b) => higherThan(a, b)) },
  inReach: { args: [2, 3], run: (c: ECtx, a: number, b: number, r?: number) => a >= 0 && b >= 0 && reaches(c.s, c.s.units[a], bodyOf(c.s, b), r ?? meleeReach(c.s, c.s.units[a])) },
  count: { args: [2, 4], lazy: 3, run: (c: ECtx, k: string, u: number, r?: Near, f?: Fn) => (u < 0 ? 0 : count(c.s, k, u, r, asker(c, u, f, r)).length) },
  nearest: { args: [2, 4], lazy: 3, run: isNearest },
  /** Is `b` within `r` inches of `a`, with no Blocking Terrain between them: as an Aura of that size would reach (2.7.3)? */
  auraTo: { args: 3, run: (c: ECtx, a: number, b: number, r: number) => a >= 0 && b >= 0 && auraReaches(c.s, c.s.units[a], c.s.units[b], r) },
  canHide: { args: 1, run: (c: ECtx, u: number) => u >= 0 && on(c.s.units[u]) && hideBlocked(c.s, c.s.units[u]) === null },
  grounded: { args: 2, run: two(grounded) },
  treads: { args: 2, run: (c: ECtx, u: number, at: string) => u >= 0 && treads(c, u, at) },
  dark: { args: 1, run: (c: ECtx, u: number) => u >= 0 && inDark(c.s, bodyOf(c.s, u)) },
  terrain: { args: 2, run: (c: ECtx, u: number, t: string) => u >= 0 && terrainAt(c.s, bodyOf(c.s, u), t) },
  nearTerrain: { args: [3, 4], run: (c: ECtx, u: number, t: string, r: number | 'adj', other?: any) => u >= 0 && nearTerrain(c.s, bodyOf(c.s, u), t, r, !!other) },
  /** For `enters`: a Move, a Shift, or forced movement, which "moves within" needs (RC532 1505); ask `e('kind') != 'forced'` too where it wakes Monsters or claims an objective. Whether a place would be a hazard is asked as for one. */
  strides: { args: 0, run: (c: ECtx) => !['fall', 'teleport', 'place'].includes(String(c.e?.kind ?? '')) },
  below: { args: 2, run: two((s, a, b) => { const w = s.map.w, l = footprint(w, b.sz); return on(a) && on(b) && footprint(w, a.sz).some((d) => l.some((e) => a.sq + d === b.sq + e)); }) },
  inZoneOf: { args: 2, run: (c: ECtx, u: number, k: string) => u >= 0 && c.s.zones.some((z) => (z.r === k || z.name === k || makerOf(z) === k) && inZone(c.s, c.s.units[u], z)) },
} satisfies typeof VOC.fn);
WORDS.count = [KINDS]; WORDS.nearest = [undefined, undefined, KINDS];
Object.assign(VOC.member, {
  engaged: (c, u) => engaged(c.s, c.s.units[u]),
  spd: (c, u) => speed(c.s, c.s.units[u]) / 2,
  shield: (c, u) => !!gear(c.s, c.s.units[u]).shield, metal: (c, u) => gear(c.s, c.s.units[u]).metalAny, metalChest: (c, u) => gear(c.s, c.s.units[u]).metalChest, chest: (c, u) => !!gear(c.s, c.s.units[u]).chest,
  light: (c, u) => lightOf(c.s, c.s.units[u]) > 0, hiddenOrInvisible: (c, u) => hasCond(c.s.units[u], 'hidden') || hasCond(c.s.units[u], 'invisible'),
  flies: (c, u) => best(c.s, 'fly', u, 'max') !== null || c.s.units[u].z > surface(c.s, c.s.units[u]),
  climbs: (c, u) => best(c.s, 'climb', u, 'max') !== null, swims: (c, u) => best(c.s, 'swim', u, 'max') !== null,
  // While a Move with Fly is under way (3232).
  flying: (c, u) => c.s.stack.some((f) => f.op === 'move' && f.v.u === u && f.v.mode === 'fly'),
  swimming: (c, u) => WATER.swimming(c.s, c.s.units[u]), water: (c, u) => WATER.any(c.s, c.s.units[u]),
  hands: (c, u) => gear(c.s, c.s.units[u]).hands, weapons: (c, u) => c.s.units[u].weapons.length, twoHanded: (c, u) => c.s.units[u].weapons.some((w) => w.hands === 2),
  hideDist: (c, u) => hideDistance(c.s, c.s.units[u]), reach: (c, u) => meleeReach(c.s, c.s.units[u]),
  fits: (c: ECtx, u: number, sz: number) => { const x = c.s.units[u]; return !on(x) || x.sz === sz || SIZE.room(c.s, x, sz as SizeCode).length > 0; },
} satisfies typeof VOC.member);
