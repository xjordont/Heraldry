// What programs do to the ground: zones, areas laid in the middle of a program, terrain that changes, and Weather Shifts (2.7, 8.2, 10.3, 10.5).
import { C } from './content.ts';
import { defOps, take, type G } from './core.ts';
import { compile, num, test, type ECtx } from './expr.ts';
import { ectx, objNames, openSrc, trigCtx, zoneNames, type Ctx } from './flow.ts';
import { cellsOf, distHalf, DX, DY, inPit, level, makerOf, nearestPlaces, stance, sunk, terrKeyOf, tierBits } from './geom.ts';
import { bonusOnce, critPlus, entOf, ex, MORE, name, setName, sqName, untilOf, values, type Run } from './ops.ts';
import { removeObj, unbury } from './object.ts';
import { bodyOf, isPlace, placeAt } from './place.ts';
import { ledger, mark, minds, objEntries, objOf, SPACE, spentTrig, flag, touch, zoneEntries, type Entry } from './query.ts';
import { area, G2, inZone, kept, moved, objCells, occFor, on, surface, unitsAt, view, zoneCells } from './space.ts';
import { unsupported, unveil } from './move.ts';
import { middle, relation, resolveSpot, resolveWho, selCells, selHits, shapeOf } from './target.ts';
import { endZone, shifted } from './unit.ts';
import { CAUSE, TAG, type CauseName, type Obj, type Op, type Sel, type SizeCode, type Sq, type State, type TagName, type TargetSpec, type Unit, type Zone } from './types.ts';

type As<K extends Op['op']> = Extract<Op, { op: K }>;
type Laid = { cells: Sq[]; /** Its centre: the square, and the block of squares around it. */ mid?: [Sq, Sq, SizeCode]; /** Set when an Aura goes with a combatant. */ on?: Unit; radius?: number };

/** Set by src/scenarios/setup.ts: a new roll on the Weather Table, and all that the result lays on the battlefield. */
export const LAND: { roll: (g: G) => void } = { roll: () => {} };
/** An object is destroyed without damage. */
function wreck(g: G, o: Obj, by: number, sid: number): void {
  if (o.body?.length) { for (const i of o.body) g.s.units[i].hp = 0; g.then('ruin', { u: o.body[0], by, sid }); return; }
  g.fire('destroyed', { u: -1, by, src: sid, e: { obj: o.id, kind: o.kind, type: '' } });
  removeObj(g, o, 'destroyed');
}

const says = (r: Run, e: string | undefined): boolean => !e || test(e, ex(r));
const bits = (l: readonly TagName[] | undefined): number => { let t = 0; for (const k of l ?? []) t |= TAG[k]; return t; };
/** Every tag but the ones that say where a square is. */
const ALL_TAGS = Object.values(TAG).reduce((a, b) => a | b, 0) & ~TAG.indoors;
/** Is this entry the Weather itself, or a Weather Shift? What it makes is made by weather. */
const isWeather = (s: State, ent: string): boolean => ent.startsWith('wea.') || s.global.some((x) => x.wx !== undefined && C.rules.get(x.r)?.ent === ent);
function causeOf(r: Run, words: string | undefined): number {
  let m = isWeather(r.g.s, entOf(r)) ? CAUSE.weather : 0;
  for (const w of words?.split(' ') ?? []) m |= CAUSE[w as CauseName];
  return m;
}
/** Says on a zone which entry made it, when its rule does not. */
const signed = (r: Run, path: string): { ent?: string } => { const e = entOf(r).split('#')[0]; return path.split('#')[0] === e ? {} : { ent: e }; };
/** The squares for which an expression about `$sq` is true. */
function sift(r: Run, cs: Sq[], where: string | undefined): Sq[] {
  if (!where) return cs;
  const f = compile(where), e: ECtx = ex(r), n: Record<string, unknown> = { ...e.names }, x = { ...e, names: n } as ECtx;
  return cs.filter((q) => { n.sq = placeAt(q); return !!f(x); });
}
const everywhere = (s: State): Sq[] => Array.from({ length: s.map.w * s.map.h }, (_, q) => q);
const here = (r: Run): Zone | undefined => { const k = r.c.names?.home ?? r.c.names?.zone; return k === undefined ? undefined : r.g.s.zones.find((z) => z.id === k); };

/**
 * The squares that `at` and `shape` name. Without a shape: a chosen or laid area, all the squares of a choice, those of a zone, the map, or the squares
 * where a combatant stands. With one: the area at that place. An Aura of a combatant goes with them unless it is `still`.
 */
function lay(r: Run, o: { at: string; on?: string; shape?: TargetSpec['shape']; still?: boolean }): Laid | null {
  const s = r.g.s, n = r.c.names ?? {}, at = o.at;
  if (at === 'map' && !o.shape) return { cells: everywhere(s) };
  if (!o.shape && !o.on) {
    if (at === 'area') return { cells: (n.cells as Sq[] | undefined) ?? [], ...(n.mid ? { mid: n.mid as [Sq, Sq, SizeCode] } : {}) };
    if (at === 'zone') { const z = here(r); if (!z) return null; const l: Laid = { cells: [...zoneCells(s, z)] }; if (z.at !== undefined) l.mid = [z.at, z.at, z.asz ?? 1]; return l; }
    const sel = /^t(\d)$/.exec(at), l = (sel ? r.c.sel?.[Number(sel[1])]?.sq : undefined) as Sq[] | undefined;
    if (l) { const x: Laid = { cells: [...new Set(l)] }; if (l.length === 1) x.mid = [l[0], l[0], 1]; return l.length ? x : null; }
    if (at.startsWith('$') && Array.isArray(n[`${at.slice(1)}Cells`])) return { cells: n[`${at.slice(1)}Cells`] as Sq[] };
  }
  const x = resolveSpot(r.g, r.c, o.on ?? at);
  if (x < 0) return null;
  const b = bodyOf(s, x), sh = o.shape ? shapeOf(s, { shape: o.shape }, r.c) : null;
  if (b.sq < 0) return null;
  const unit = isPlace(x) ? undefined : b, mid: [Sq, Sq, SizeCode] = [b.sq, b.sq, b.sz];
  if (!sh) return { cells: cellsOf(s.map.w, b.sq, b.sz), mid, ...(o.on && unit ? { on: unit } : {}) };
  if ('aura' in sh && unit && !o.still) return { cells: [], on: unit, radius: sh.aura };
  if ('aura' in sh) return { cells: area(s, sh, { at: b.sq, self: { sq: b.sq, sz: b.sz }, z: b.z }), mid };
  return { cells: area(s, sh, { at: b.sq }), mid: middle(s, sh, b.sq) };
}

/** Whoever now stands on nothing falls, and whoever stands in solid terrain is moved out of it. */
const settle = (r: Run, cells: Sq[]): void => { r.g.push('ground', { cells }); };

MORE.zone = (r: Run, o: As<'zone'>) => {
  if (r.st || !says(r, o.if)) return;
  // What lies on the ground cannot go with a combatant (a saved name may turn out to be one).
  const s = r.g.s, l = lay(r, { ...(o as { at: string }), still: !!(o.still || o.terrain || o.hazard || o.veil) });
  if (!l) return;
  const path = o.rule === undefined ? '' : typeof o.rule === 'string' ? o.rule : `${r.path}.rule`, rule = C.rules.get(path), cs = sift(r, l.cells, o.where);
  const z: Zone = { id: r.g.id(), r: path, ...signed(r, path), own: r.c.own, side: r.c.own >= 0 ? s.units[r.c.own].side : -1, name: o.name ?? rule?.name ?? name(r), cells: cs, until: untilOf(r, o.until, l.on?.id ?? r.c.self) };
  if (z.own < 0 && isWeather(s, entOf(r))) { z.wx = 1; if (s.global.some((x) => x.wx === 2)) z.off = true; }
  if (l.on) { z.on = l.on.id; z.radius = l.radius ?? 0; }
  if (l.mid && !l.on) { z.at = l.mid[1]; if (l.mid[2] > 1) { z.asz = l.mid[2]; if (l.mid[0] !== l.mid[1]) z.org = l.mid[0]; } }
  for (const k of ['light', 'cover', 'hazard', 'seal', 'rim'] as const) if (o[k]) z[k] = true;
  // R-334: a trap says itself whom it harms, and the ground is no Dangerous Terrain to anybody else.
  if (o.hazard === 'trap') z.trap = true;
  if (o.dark) z.dark = o.dark;
  if (o.quell) z.quell = o.quell;
  if (o.dim !== undefined) z.dim = num(o.dim, ex(r));
  const v = { ...values(r, o.v as Record<string, string | number> | undefined), ...critPlus(r, rule), ...(o.crit && bonusOnce(r, 'critDie') ? { '+die': 1 } : {}), ...(o.veil ? { noLos: o.veil === 'wall' ? 3 : o.veil === 'opaque' ? 2 : o.veil === 'sheet' ? 4 : o.veil === 'night' ? 5 : 1 } : {}) };
  if (Object.keys(v).length) z.v = v;
  s.zones.push(z);
  const t = o.terrain, add = bits(t?.tags) | (o.hazard && o.hazard !== 'trap' ? TAG.dangerous : 0), clear = bits(t?.clear), cause = causeOf(r, t?.cause);
  if (t || add) s.patches.push({ id: r.g.id(), cells: cs, name: z.name, zone: z.id, ...(t?.type !== undefined ? { type: t.type } : {}), ...(add ? { addTags: add } : {}), ...(clear ? { clearTags: clear } : {}), ...(t?.h !== undefined ? { elev: t.h } : {}), ...(cause ? { cause } : {}), ...(t?.powerWall ? { wall: tierBits(t.powerWall) } : {}) });
  s.terrKey = terrKeyOf(s);
  touch(s); moved(s);
  setName(r.c, 'zone', z.id);
  r.g.emit('zone', { id: z.id, name: z.name, by: r.c.own, ent: entOf(r), cells: z.on === undefined ? cs : [...zoneCells(s, z)], on: z.on, radius: l.radius, until: z.until, light: z.light, dark: z.dark, hazard: z.hazard, cover: z.cover, veil: o.veil, quell: z.quell });
  // A combatant touches a wall when it is made in a space adjacent to theirs (R-10).
  if (z.rim) for (const u of s.units) if (u.at === 'in' && !u.still && inZone(s, u, z)) r.g.fire('enters', { u: u.id, e: { laid: z.id } });
  if (t && (t.type !== undefined || t.h !== undefined)) { settle(r, cs); return 1; }
};

MORE.endZone = (r: Run, o: As<'endZone'>) => {
  if (!says(r, o.if)) return;
  const s = r.g.s, k = o.zone, n = r.c.names ?? {}, root = entOf(r).split('#')[0];
  let l: Zone[];
  if (k === undefined) { const z = here(r); l = z ? [z] : []; } else if (k === 'mine') l = s.zones.filter((z) => z.own === r.c.own && makerOf(z) === root); else if (k.startsWith('$')) { const v = n[k.slice(1)]; l = s.zones.filter((z) => (Array.isArray(v) ? v.includes(z.id) : z.id === v)); } else l = s.zones.filter((z) => z.name === k || z.r === k || makerOf(z) === k);
  if (o.at !== undefined) { const at = lay(r, { at: o.at, still: true }), cs = new Set(at?.cells ?? []); l = l.filter((z) => zoneCells(s, z).some((q) => cs.has(q))); }
  for (const z of l) endZone(r.g, z, name(r));
};

/* ------------------------------------------------------- traps and hazards */

/** What the steps of a combatant set off. */
const STEPS: ReadonlySet<string> = new Set(['enters', 'moveStep', 'moveEnd', 'forcedEnd']);
const SNAGS: ReadonlySet<string> = new Set(['trap', 'hazard']);
interface Sprung { p: string; c: Ctx; ent: string; name: string }
/** The traps and hazards within `r` inches of a place that `u` would set off, each with the first of its triggers that would answer. The uses of those are spent. */
function springs(g: G, u: Unit, at: Unit, r: number): Sprung[] {
  const s = g.s, out: Sprung[] = [], here = cellsOf(s.map.w, at.sq, at.sz);
  const add = (en: Entry): void => {
    for (const t of en.r.on) {
      if (!STEPS.has(t.at) || !minds(s, t.spec.who ?? 'any', en.own, u)) continue;
      const c = trigCtx(t, en, { u: u.id, e: {} }), x = ectx(g, c), led = t.once ? ledger(t.once, t.led, t.uses, en, t.spec.whole && en.o !== undefined ? -1 : u.id, x) : null;
      if ((led && spentTrig(s, led, null, t.path)) || (t.if && !t.if(x))) continue;
      c.key = `#${en.inst!.id}`;
      if (en.z !== undefined) zoneNames(s, c, en.inst!.id, !!t.spec.whole); else objNames(s, c, en.o!, t);
      if (led) mark(g, led, null, t.path, true);
      out.push({ p: t.prog, c, ent: en.r.ent, name: en.r.name });
      return;
    }
  };
  for (const en of [...zoneEntries(s)]) { const z = s.zones[en.z!]; if ((z.hazard || en.r.spec.tags?.some((k) => k === 'trap' || k === 'dangerous')) && zoneCells(s, z).some((q) => distHalf(s.map.w, at.sq, at.sz, q, 1) <= r * 2)) add(en); }
  for (const en of [...objEntries(s)]) { const o = objOf(s, en.o!)!; if ((SNAGS.has(o.kind) || o.tags?.some((k) => SNAGS.has(k)) || en.r.spec.tags?.includes('trap')) && SPACE.fromObj(s, en.o!, here) <= r) add(en); }
  return out;
}
/** Sets off what lies in wait near a place, and spares the user: it resolves against a pole, or nobody (4658). Others whom it reaches suffer it. */
MORE.spring = (r: Run, o: As<'spring'>) => {
  const g = r.g, u = g.s.units[r.c.self];
  if (r.st === 0) {
    const x = u && says(r, o.if) ? resolveSpot(g, r.c, o.at ?? 'point') : -1, l = x < 0 ? [] : springs(g, u, bodyOf(g.s, x), o.r === undefined ? 0 : num(o.r, ex(r)));
    setName(r.c, o.as ?? 'sprung', l.length);
    r.x.l = l;
  }
  // Each is a Source of its own: its program, and then its end.
  const l = r.x.l as Sprung[], i = r.st >> 1;
  if (r.st > 0) take(r.f);
  if (r.st % 2) { g.push('srcEnd', { sid: r.x.sid, told: 1 }); return r.st + 1; }
  if (i >= l.length) return;
  const y = l[i], src = openSrc(g, { k: 'hazard', by: -1, ent: y.ent, name: y.name, noDodge: true, tg: [], aff: [], v: { spared: [u.id] } });
  g.emit('note', { k: 'hazard', u: u.id, name: y.name });
  r.x.sid = src.id;
  g.push('prog', { c: { ...y.c, src: src.id }, ps: [{ p: y.p, i: 0 }] });
  return r.st + 1;
};

/* ------------------------------------------------------------------- areas */

/** The names that programs use for an area. With `as` it keeps names of its own, so that an area that was chosen stays as it is. */
function setArea(r: Run, as: string | undefined, cells: Sq[], hits: number[], mid: [Sq, Sq, SizeCode] | null, tags?: string[]): void {
  if (as) { setName(r.c, as, hits); setName(r.c, `${as}Cells`, cells); } else { setName(r.c, 'area', hits); setName(r.c, 'cells', cells); }
  if (!as && mid) { setName(r.c, 'point', mid[0]); setName(r.c, 'mid', mid); }
  setName(r.c, as ? `${as}Tags` : 'areaTags', tags ?? null);
  // What the program does from here on reaches an area: Dodge, Cover, and `resolved` go by that.
  const src = r.g.srcOpt(r.c.src);
  if (src && src.k !== 'attack' && src.by === r.c.own && !r.c.rec) { src.area = true; const v = (src.v ??= {}); v.cells = [...new Set([...((v.cells as Sq[]) ?? []), ...cells])]; if (tags) v.tags = [...new Set([...((v.tags as string[]) ?? []), ...tags])]; }
}
/** The two squares of the straight line from one to the other: that of their LOS if there is one, or else the two nearest. */
function between(s: State, a: Unit, b: Unit): [Sq, Sq] {
  if (a.id >= 0 && b.id >= 0 && !isPlace(a.id) && !isPlace(b.id)) { const v = view(s, a, b, 999); if (v.from >= 0 && v.to >= 0) return [v.from, v.to]; }
  const w = s.map.w; let best = Infinity, out: [Sq, Sq] = [a.sq, b.sq];
  for (const p of cellsOf(w, a.sq, a.sz)) for (const q of cellsOf(w, b.sq, b.sz)) { const x = (p % w) - (q % w), y = ((p / w) | 0) - ((q / w) | 0), d = x * x + y * y; if (d < best) { best = d; out = [p, q]; } }
  return out;
}
const at2 = (s: State, x: number, y: number): Sq => (x >= 0 && y >= 0 && x < s.map.w && y < s.map.h ? y * s.map.w + x : -1);
/** The next square in a direction, 0 to 7, or -1 beyond the edge. */
const step = (s: State, q: Sq, d: number): Sq => at2(s, (q % s.map.w) + DX[d], ((q / s.map.w) | 0) + DY[d]);

MORE.area = (r: Run, o: As<'area'>) => {
  if (!says(r, o.if)) return;
  const g = r.g, s = g.s, x = resolveSpot(g, r.c, o.at), sh = shapeOf(s, { shape: o.shape }, r.c)!;
  let dir: number | undefined;
  if (o.dir !== undefined) { const n = o.dir === 'random' ? g.roll(8, 'Random Direction', { u: r.c.self, ent: entOf(r), dir: 1 }) : num(o.dir, ex(r)); dir = (((n - 1) % 8) + 8) % 8; setName(r.c, 'dir', dir + 1); }
  const b = x < 0 ? null : bodyOf(s, x);
  if (!b || b.sq < 0) return setArea(r, o.as, [], [], null);
  const real = !isPlace(x), self = b.sz > 1 || real ? { self: { sq: b.sq, sz: b.sz }, z: b.z } : {}, mid = middle(s, sh, b.sq);
  let cs: Sq[] = [];
  if ('cone' in sh || 'line' in sh || 'wall' in sh) {
    const own = real ? self : {};
    if (dir !== undefined) for (const d of o.both ? [dir, (dir + 4) % 8] : [dir]) { const at = edgeOf(s, b, d), to = step(s, at, d); if (to >= 0) cs.push(...area(s, sh, { at, dir: to, ...own })); } else { const y = o.toward ? resolveSpot(g, r.c, o.toward, b.id) : -1, t = y < 0 ? null : bodyOf(s, y); if (t && t.sq >= 0) { const [at, to] = between(s, b, t); if (at !== to) { cs = area(s, sh, { at, dir: to, ...own }); if (o.both) { const w = s.map.w, back = at2(s, 2 * (at % w) - (to % w), 2 * ((at / w) | 0) - ((to / w) | 0)); if (back >= 0) cs.push(...area(s, sh, { at, dir: back, ...own })); } } } }
    cs = [...new Set(cs)].sort((p, q) => p - q);
  } else cs = area(s, sh, 'aura' in sh && b.sz > 0 ? { at: b.sq, self: { sq: b.sq, sz: b.sz }, z: b.z } : { at: b.sq });
  cs = sift(r, cs, o.where);
  const u = s.units[r.c.own >= 0 ? r.c.own : r.c.self];
  const hits = unitsAt(s, cs).filter((k) => (!u || relation(s, u, s.units[k], o.hits ?? 'any')) && !(real && k === x && o.hits === undefined && 'aura' in sh));
  setArea(r, o.as, cs, hits, 'aura' in sh ? [b.sq, b.sq, b.sz] : mid, o.tags);
  g.emit('note', { k: 'area', cells: cs, u: r.c.own, ent: entOf(r), name: name(r) });
};
/** The square of a combatant from which an area in this direction starts: the one farthest that way. */
function edgeOf(s: State, b: Unit, d: number): Sq {
  if (b.sz < 2) return b.sq;
  const w = s.map.w; let best = -Infinity, out = b.sq;
  for (const q of cellsOf(w, b.sq, b.sz)) { const n: number = (q % w) * DX[d] + ((q / w) | 0) * DY[d]; if (n > best) { best = n; out = q; } }
  return out;
}

MORE.pickArea = (r: Run, o: As<'pickArea'>) => {
  const g = r.g, s = g.s, k = o.who ? resolveWho(g, r.c, o.who)[0] : r.c.own >= 0 ? r.c.own : r.c.self, u = k === undefined ? undefined : s.units[k], c = u ? { ...r.c, self: u.id } : r.c;
  if (r.st === 0) {
    if (!says(r, o.if)) return;
    if (!u || !on(u)) return setArea(r, o.as, [], [], null);
    g.push('sel', { u: u.id, specs: [o.from], c, title: o.title, ent: entOf(r) });
    return 1;
  }
  const sel = (r.f.v.$ as Sel[] | null)?.[0];
  delete r.f.v.$;
  if (!sel || !u) return setArea(r, o.as, [], [], null);
  const cs = selCells(s, u, o.from, sel, c), aura = 'aura' in (o.from.shape ?? {});
  setArea(r, o.as, cs, selHits(s, u, o.from, sel, c, cs), aura ? [u.sq, u.sq, u.sz] : sel.at === undefined ? null : middle(s, shapeOf(s, o.from, c), sel.at, sel.rot), o.tags);
  g.emit('note', { k: 'area', cells: cs, u: u.id, ent: entOf(r) });
};

/* ----------------------------------------------------------------- terrain */

/** All of each terrain piece that stands at one of these squares. Of a piece of solid ground larger than 3"x3", such as a long wall, only what lies within 1" of them (4796). */
function pieces(s: State, cs: Sq[]): Sq[] {
  const g = G2(s), w = s.map.w, out = new Set<Sq>();
  for (const q of cs) {
    const k = g.feat[q];
    if (k < 0) continue;
    const f = s.map.features[k], l = f.cells.filter((c) => g.feat[c] === k), xs = l.map((c) => c % w), ys = l.map((c) => (c / w) | 0);
    const big = f.type >= 2 && (Math.max(...xs) - Math.min(...xs) > 2 || Math.max(...ys) - Math.min(...ys) > 2);
    for (const c of l) if (!big || (Math.abs((c % w) - (q % w)) <= 1 && Math.abs(((c / w) | 0) - ((q / w) | 0)) <= 1)) out.add(c);
  }
  return [...out].sort((a, b) => a - b);
}

MORE.terrain = (r: Run, o: As<'terrain'>) => {
  if (r.st || !says(r, o.if)) return;
  const s = r.g.s, l = lay(r, { ...(o as { at: string }), still: true });
  let cs = l ? sift(r, l.cells, o.where) : [];
  if (o.whole) cs = pieces(s, cs);
  const add = bits(o.add), clear = o.clear === 'all' ? ALL_TAGS & ~add : bits(o.clear), safe = kept(s, r.c.self, cs);
  // What this combatant cannot destroy stays as it is. To add something to it takes nothing away.
  if (safe.length) { const g = G2(s); cs = cs.filter((q) => !safe.includes(q) || !((o.type !== undefined && o.type < g.type[q]) || (g.tags[q] & clear))); }
  setName(r.c, 'changed', cs.length);
  if (!cs.length) return;
  const cause = causeOf(r, o.cause), raze = !!o.whole && (o.type !== undefined || o.clear === 'all');
  const p = { id: r.g.id(), cells: cs, ...(o.name ? { name: o.name } : {}), ...(o.type !== undefined ? { type: o.type } : {}), ...(add ? { addTags: add } : {}), ...(clear ? { clearTags: clear } : {}), ...(o.h !== undefined ? { elev: o.h } : {}), ...(cause ? { cause } : {}), ...(raze ? { raze } : {}), ...(o.hidden ? { hid: 3 } : {}) };
  if (o.objects) {
    const f = compile(o.objects), e = ex(r);
    for (const x of s.objs) if (!x.gone && x.held < 0 && objCells(x).some((q) => cs.includes(q)) && !objCells(x).some((q) => safe.includes(q)) && f({ ...e, names: { ...e.names, obj: x.id } })) wreck(r.g, x, r.c.own, r.c.src);
  }
  const plain = o.type === undefined && o.h === undefined && !add;
  if (o.until !== undefined) {
    const z: Zone = { id: r.g.id(), r: '', ...signed(r, ''), own: r.c.own, side: r.c.own >= 0 ? s.units[r.c.own].side : -1, name: o.name ?? name(r), cells: cs, until: untilOf(r, o.until, r.c.self) };
    s.zones.push(z); s.patches.push({ ...p, zone: z.id }); setName(r.c, 'zone', z.id);
    // What somebody's effect keeps there lies over the ground: clearing the ground leaves it (4660).
  } else if (plain) { const i = s.patches.findIndex((y) => y.zone !== undefined && (s.zones.find((z) => z.id === y.zone)?.own ?? -1) >= 0); if (i < 0) s.patches.push(p); else s.patches = [...s.patches.slice(0, i), p, ...s.patches.slice(i)]; } else s.patches.push(p);
  s.terrKey = terrKeyOf(s);
  touch(s); moved(s);
  if (!o.hidden) r.g.emit('terrain', { cells: cs, name: o.name ?? name(r), ent: entOf(r), type: o.type, add: o.add, clear: o.clear, u: r.c.own });
  settle(r, cs);
  return 1;
};

MORE.unveil = (r: Run, o: As<'unveil'>) => {
  if (r.st || !says(r, o.if)) return;
  const s = r.g.s, l = lay(r, { ...(o as { at: string }), still: true }), cs = new Set(l ? sift(r, l.cells, o.where) : []), side = s.units[r.c.self]?.side ?? 2, bits = o.to === 'all' ? 3 : side === 2 ? 0 : 1 << side;
  const found = s.patches.filter((p) => p.hid !== undefined && p.cells.some((c) => cs.has(c)));
  setName(r.c, 'found', new Set(found.flatMap((p) => p.cells.filter((c) => cs.has(c)))).size);
  for (const p of found) unveil(r.g, p.id, bits, r.c.self);
};

/* ----------------------------------------------------------------- weather */

/** 5315: ends an earlier Weather Shift. */
function endShift(g: G): void {
  const s = g.s;
  for (const x of s.global.filter((y) => y.wx === 2)) g.emit('rule.end', { u: -1, ent: C.rules.get(x.r)?.ent, name: C.rules.get(x.r)?.name, id: x.id });
  s.global = s.global.filter((x) => x.wx !== 2);
  touch(s);
}
/** 11427: the adventure's Weather is over, with all that it has laid on the battlefield. Its id, or '' when there was none. */
export function endWeather(g: G): string {
  const s = g.s, ents = new Set(s.global.flatMap((x) => (x.wx === 1 ? [C.rules.get(x.r)?.ent ?? x.r] : []))), was = String(s.scen.wea || ([...ents][0] ?? ''));
  if (s.scen.wea) ents.add(String(s.scen.wea));
  s.global = s.global.filter((x) => x.wx !== 1);
  touch(s);
  for (const z of [...s.zones]) if (z.own < 0 && ents.has(makerOf(z))) endZone(g, z, 'the weather ends');
  for (const x of s.objs) if (!x.gone && x.x?.wea) removeObj(g, x, 'the weather ends');
  s.scen.wea = '';
  moved(s);
  return was;
}

MORE.weather = (r: Run, o: As<'weather'>) => {
  const g = r.g, s = g.s;
  if (!says(r, o.if)) return;
  if (o.do) { const was = endWeather(g); g.emit('weather', { id: '', was, k: o.do, ent: entOf(r) }); if (o.do === 'roll') LAND.roll(g); return; }
  const path = typeof o.rule === 'string' ? o.rule : `${r.path}.rule`, x = C.rules.get(path);
  endShift(g);
  const v = { ...values(r, o.v as Record<string, string | number> | undefined), ...critPlus(r, x) };
  s.global.push({ r: path, id: g.id(), own: r.c.own, wx: 2, until: untilOf(r, o.until, r.c.self), ...(Object.keys(v).length ? { v } : {}) });
  touch(s); moved(s); shifted(s);
  g.emit('weather', { id: x?.ent ?? path, name: x?.name ?? name(r), by: r.c.own, ent: entOf(r), shift: 1 });
};

defOps({
  /** The ground has changed, at these squares or anywhere. v: { cells? }. One combatant after the other, in the order of the board, and what lies under a new wall. */
  ground(g, f) {
    const s = g.s, at: Set<Sq> | null = f.v.cells ? new Set(f.v.cells as Sq[]) : null, first = !f.v.did, done = (f.v.did ??= []) as number[];
    // Before anybody is asked anything, for a body in a wall cannot be attacked. What needs a space of its own waits for the combatants.
    if (first && at) unbury(g, at, false);
    delete f.v.$;
    for (const u of s.units) {
      if (!on(u) || u.still || done.includes(u.id) || (at && !cellsOf(s.map.w, u.sq, u.sz).some((q) => at.has(q)))) continue;
      done.push(u.id);
      if (stance(G2(s), u.sq, u.sz) === 0) {
        // In the air is whoever is higher than the ground on which the obstacle stands. Above one that they do not touch, or above a pit: the air holds whoever hovers, and anybody else falls from there (4289, 1413). Nobody is above Blocking Terrain (848).
        const G = G2(s), under = cellsOf(s.map.w, u.sq, u.sz), air = !u.x?.on && under.every((q) => u.z > G.low[q]), hover = flag(s, 'custom', u.id, { e: { k: 'hover' } });
        // The highest open ground under them holds them, or lifts them if it has just risen, and an obstacle under the rest of them is no matter as long as it stays below.
        const z = Math.max(u.z, ...under.filter((q) => G.type[q] < 2).map((q) => G.elev[q]));
        const above = under.every((q) => G.type[q] < 2 || !!(G.tags[q] & TAG.pit) || (G.type[q] === 2 && z > G.low[q] && z >= G.top[q]));
        if (hover && above && (!u.x?.on || inPit(G, u.sq, u.sz))) { if (z > u.z) { u.z = z; moved(s); } continue; }
        if (!hover && air) { g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: -1, ...(f.v.air ? { air: 1 } : {}) }); return; }
        const l = nearestPlaces(G2(s), occFor(s, u), u.sz, { sq: u.sq, sz: u.sz }, { u: u.id, pit: sunk(G2(s), u.sq, u.sz, u.z) });
        if (l.length) {
          const q = l[l.length > 1 ? g.rd(l.length, `${u.name}: nearest legal space`, l.map((x) => sqName(s.map.w, x))) : 0];
          // A wall that rises into whoever hovers moves them aside, and not down, also when the air holds only a part of them. On stairs, 1" is no air.
          const step = under.some((x) => G.tags[x] & TAG.stair) ? 1 : 0, part = !u.x?.on && under.some((x) => u.z - step > G.low[x]);
          g.push('place', { u: u.id, sq: q, by: -1, k: 'place', ...(hover && part ? { z: Math.max(u.z, level(G, q, u.sz)) } : {}) }); return;
        }
        continue;
      }
      if (u.z < surface(s, u)) { u.z = surface(s, u); moved(s); } else if (unsupported(s, u)) { g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: -1, ...(f.v.air ? { air: 1 } : {}) }); return; }
    }
    if (at) unbury(g, at, true);
    g.drop();
  },
});
