// The twenty Secondary Objectives of the Undermarches (11442-11556). Each entry is one SecondaryDef and one rule under its ledger id, so that the Coins
// which it pays count for the entry (14841). Terrain that a Setup asks for is laid after the markers stand. Their Monsters are those of the bestiary.
import type { G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, NOISE, type Ctx } from '../engine/flow.ts';
import { moverOf } from '../engine/move.ts';
import { areaReaches, canPlace, cellsOf, distHalf, level, nearestPlaces, terrKeyOf } from '../engine/geom.ts';
import { embody, removeObj } from '../engine/object.ts';
import { besideObj, cells, G2, objCells, occ, on, surface } from '../engine/space.ts';
import { placeAt, sqOf } from '../engine/place.ts';
import { isScroll } from '../engine/cast.ts';
import { stand } from '../engine/setup.ts';
import { mods, moved, touch } from '../engine/query.ts';
import { D } from '../engine/data.ts';
import { TAG, T_BLOCKING, type Frame, type Obj, type Op, type RuleSpec, type Side, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import { claim as claimReward, credit, peek, reveal } from './objects.ts';
import { held, occupied, parts, placesOf } from './placing.ts';
import type { Goal, ScenarioFile, SecondaryDef, SpotSpec } from './types.ts';
import type { Setup } from './setup.ts';
import type { J } from './judge.ts';

const ID = (k: string): string => `sec.undermarches.${k}`;
/** Where a Hero is out of play. */
const OUT: ReadonlySet<string> = new Set(['reserve', 'escaped', 'dead', 'gone']);
const BRIDGE = ID('unstable-rock-bridge-hazard'), GEODE = ID('luminous-crystal-geode-harvest'), EGGS = ID('spider-ambush-ledge-and-eggs'), SPRING = ID('subterranean-spring-of-vigour');
const FUNGUS = ID('cavern-fungus-grove-hazard-and-boon'), MINER = ID('lost-miners-final-stand'), ECHO = ID('echoing-chasm-of-nightmares'), KOBOLD = ID('kobold-scavenger-warren-exit');
const LOG = ID('ancient-cave-hazard-swinging-log'), COINS = ID('predators-treasure-lure'), SULPHUR = ID('sulphur-pool-and-geyser'), GLOW = ID('predators-glowing-lure');
const ELF = ID('deep-elf-ritual-remnants'), GUANO = ID('unstable-guano-platform'), WARNING = ID('chasm-echoes-of-warning'), LODE = ID('the-lodestone-anomaly');
const EMBER = ID('dormant-ember-guardians'), FLOOD = ID('flooded-section-with-hidden-current'), PROPHECY = ID('geode-of-minor-prophecy'), RUMBLE = ID('rumbling-forewarning-of-collapse');
const FX = (k: string): string => `fx.sec-undermarches.${k}`;

const coins = (n: number): Op => ({ op: 'coins', n: `${n} * coin` });
const claim = (key: string, ...more: Op[]): Op => ({ op: 'claim', key, do: more });
const custom = (fn: string, a?: Record<string, unknown>): Op => ({ op: 'custom', fn, ...(a ? { a: a as never } : {}) });
const done = (id: string): Op => custom('underDone', { id });
const gone: Op = { op: 'object', how: 'remove' };
const fact = (x: Record<string, number>): Op => ({ op: 'object', how: 'set', x });
const W = 'mon.giant-black-widow', V = 'mon.vrymk';

/* ------------------------------------------------------------------ helpers */

const scen = (s: State): Record<string, any> => s.scen as never;
const ctxOf = (f: Frame): Ctx => f.v.c as Ctx;
const run = (g: G, self: Uid, path: string): void => { g.push('prog', { c: ctx({ self, tgt: self, by: self, own: self, ent: path.split('#')[0] }), ps: [{ p: path, i: 0 }] }); };
const xy = (s: State, q: Sq): [number, number] => [q % s.map.w, (q / s.map.w) | 0];
const inside = (s: State, x: number, y: number): boolean => x >= 0 && y >= 0 && x < s.map.w && y < s.map.h;
/** The squares of a rectangle with its first square at q, or null. */
function block(s: State, q: Sq, w: number, h: number): Sq[] | null {
  const [x, y] = xy(s, q), l: Sq[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (!inside(s, x + i, y + j)) return null; l.push((y + j) * s.map.w + x + i); }
  return l;
}
/** The deployment zones, and a Safe Zone where the Heroes start. */
const zoned = (s: State): Sq[] => [...Object.entries(s.map.zones).flatMap(([k, l]) => (/^[A-Z]$/.test(k) ? l : [])), ...placesOf(s, 'zone')];
/** Bare, level, open ground with nothing on it, outside the deployment zones. */
function bare(s: State, q: Sq): boolean {
  const g = G2(s);
  return g.type[q] === 0 && g.elev[q] === 0 && !g.tags[q] && !held(s).includes(q) && !zoned(s).includes(q)
    && !s.objs.some((o) => !o.gone && o.held < 0 && objCells(o).includes(q)) && canPlace(g, occ(s), q, 1);
}
/** Every square on which a block may be laid whose first square it is, with the squares of the block. It lies on bare ground 3" from the battlefield edges, because an exit there may fall in and terrain would cover what can be attacked. It lies either way round. Where the cavern has no such room it comes nearer to an edge, then it takes rough ground or Cover too, and at the very last it is smaller. `solid`: what of it nobody can cross. That cuts no part of the cavern off while there is any other way. */
function rooms(s: State, sizes: readonly [number, number][], solid?: (s: State, l: Sq[]) => Sq[], fit: (s: State, l: Sq[]) => boolean = () => true): Map<Sq, Sq[]> {
  const { w, h } = s.map, g = G2(s), all = squares(s), taken = new Set([...occupied(s), ...zoned(s), ...s.units.filter((u) => u.at === 'in').flatMap((u) => cells(s, u))]);
  const soft = all.map((q) => g.type[q] <= 1 && g.elev[q] === 0 && !taken.has(q)), clear = all.map((q) => soft[q] && g.type[q] === 0 && !g.tags[q]), edge = all.map((q) => { const [x, y] = xy(s, q); return Math.min(x, y, w - 1 - x, h - 1 - y); });
  for (const whole of solid ? [true, false] : [false]) for (const size of sizes) for (const ok of [clear, soft]) for (const far of [3, 2, 1, 0]) {
    const out = new Map<Sq, Sq[]>();
    for (const [a, b] of size[0] === size[1] ? [size] : [size, [size[1], size[0]]] as [number, number][]) for (const q of all) {
      if (out.has(q)) continue;
      const l = ok[q] ? block(s, q, a, b) : null; if (l?.every((c) => ok[c] && edge[c] >= far) && (!whole || (fit(s, l) && !parts(s, solid!(s, l))))) out.set(q, l);
    }
    if (out.size) return out;
  }
  return new Map();
}
/** 11445: the 1" of the block that the Rock Bridge takes, across the middle of the 3" that the chasm is wide. */
const planks = (s: State, l: readonly Sq[]): Sq[] => { const down = turned(s, l), k = down ? 0 : 1, v = [...new Set(l.map((q) => xy(s, q)[k]))].sort((a, b) => a - b), mid = v[v.length >> 1]; return l.filter((q) => xy(s, q)[k] === mid); };
/** Whether the chasm runs from west to east, so that one crosses it from north to south. */
const turned = (s: State, l: readonly Sq[]): boolean => new Set(l.map((q) => xy(s, q)[0])).size > new Set(l.map((q) => xy(s, q)[1])).size;
function lay(g: G, l: Sq[], name: string, x: { type?: 0 | 1 | 2 | 3; addTags?: number; elev?: number; clearTags?: number }): void {
  const s = g.s;
  s.patches.push({ id: g.id(), cells: [...l], name, ...x });
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
  g.emit('terrain', { cells: l, name, u: -1 });
}
const objOf = (s: State, key: string): Obj | undefined => s.objs.find((o) => o.key === key && !o.gone);
const onCells = (s: State, u: Unit, l: readonly Sq[]): boolean => cells(s, u).some((q) => l.includes(q));
const living = (s: State): Unit[] => s.units.filter((u) => on(u) && u.kind !== 'thing' && !u.still);
/** Puts somebody on the nearest legal space for which `ok` is true. */
function shove(g: G, u: Unit, ok: (q: Sq) => boolean): void {
  const s = g.s, from = u.sq;
  u.at = 'reserve'; u.sq = -1;
  const q = nearestPlaces(G2(s), occ(s), u.sz, { sq: from, sz: 1 }, { ok })[0] ?? from;
  stand(s, u, q); moved(s); touch(s);
}
const party = (s: State, side: number): Unit | undefined => s.units.find((u) => u.kind === 'hero' && u.side === side);
const blowSide = (s: State, by: Uid): number => { const u = by >= 0 ? s.units[by] : undefined; return u && u.side !== 2 ? u.side : -1; };
/** Coins to the party that dealt the blow. */
const pay = (g: G, side: number, n: number, ent: string, why: string): void => { if (side === 0 || side === 1) credit(g, side as Side, { n: n * (2 + 4 * g.s.apl), why, ent, kind: 'secondary' }); };
const markDone = (s: State, id: string): void => { (scen(s).$sec ??= {})[id] = 1; };

/* --------------------------------------------------------------- the bridge */

const chasm = (g: G, l: Sq[], name: string): void => lay(g, l, name, { type: 2, clearTags: 0xffff });
function dropSections(g: G, o: Obj, l: Sq[]): void {
  chasm(g, l, 'Chasm');
  for (const u of living(g.s)) if (onCells(g.s, u, l) && !(u.z > 0)) shove(g, u, (q) => !l.includes(q));
  const rest = objCells(o).filter((q) => !l.includes(q));
  for (const i of o.body ?? []) if (l.includes(g.s.units[i].sq)) g.s.units[i].at = 'gone';
  o.body = o.body?.filter((i) => g.s.units[i].at !== 'gone');
  if (rest.length) { o.cells = [...rest]; o.sq = rest[0]; }
  moved(g.s); touch(g.s);
}
function collapsed(g: G, o: Obj, by: Uid): void {
  if (scen(g.s).bridgeDown) return;
  scen(g.s).bridgeDown = 1;
  markDone(g.s, BRIDGE);
  pay(g, blowSide(g.s, by), 2, BRIDGE, 'The Rock Bridge is demolished');
}

/* ----------------------------------------------------------- the lines, etc. */

const zoneCells = (s: State, k: string): Sq[] => (scen(s)[k] ?? []) as Sq[];
/** The squares of somebody of this Size who stands at q. */
const foot = (s: State, u: Unit, q: Sq): Sq[] => cellsOf(s.map.w, q, u.sz);
/** The steps of a path, however it was made: a Move's last step, or the whole way of a Push. */
const steps = (e: { trail?: unknown } | undefined): [Sq, Sq][] => { const t = (e?.trail ?? []) as Sq[]; return t.slice(1).map((q, i) => [t[i], q]); };
/** 11544, R-327: the step that leads into the flooded section, or out of it: the last one of a Move, or that of the whole way of a forced movement. */
const gate = (s: State, e: Record<string, any> | undefined, into: boolean): [Sq, Sq] | null => { const l = zoneCells(s, 'flood'), all = steps(e), way = e?.how ? all : all.slice(-1), ok = way.filter(([a, b]) => l.includes(a) !== into && l.includes(b) === into); return (into ? ok[0] : ok[ok.length - 1]) ?? null; };
/** The first step that takes them onto the wire. */
const onWire = (s: State, u: Unit, e: { trail?: unknown } | undefined): [Sq, Sq] | undefined => { const o = objOf(s, 'wire'), l = o ? objCells(o) : []; return steps(e).find(([a, b]) => foot(s, u, b).some((q) => l.includes(q)) && !foot(s, u, a).some((q) => l.includes(q))); };
/** Which way one walks through the chokepoint: square to the wire. */
function through(s: State, l: readonly Sq[]): [number, number] {
  const [x, y] = xy(s, l[0]), g = G2(s), solid = (i: number): boolean => !inside(s, i, y) || g.type[y * s.map.w + i] >= 2;
  return (l.length > 1 ? l[1] - l[0] === 1 : solid(x - 1) && solid(x + 1)) ? [0, 1] : [1, 0];
}
/** 11492: the log sweeps 1" by 3" from the wire square `q`, onward. */
function logLine(s: State, q: Sq, dx: number, dy: number): Uid[] {
  const [x, y] = xy(s, q), l = [0, 1, 2].filter((i) => inside(s, x + i * dx, y + i * dy)).map((i) => (y + i * dy) * s.map.w + x + i * dx);
  return living(s).filter((u) => onCells(s, u, l) && !(u.z > G2(s).elev[u.sq])).map((u) => u.id);
}
/** 11474, D-795: the wall section before the square `q`: 2" of its length, through its full thickness, at least 6" from every edge, or null. Of several the thinnest. */
function passage(s: State, q: Sq): Sq[] | null {
  const g = G2(s), { w, h } = s.map, [x, y] = xy(s, q), rock = (i: number, j: number): boolean => inside(s, i, j) && g.type[j * w + i] === T_BLOCKING && Math.min(i, j, w - 1 - i, h - 1 - j) >= 6;
  if (g.type[q] > 1) return null;
  let best: Sq[] | null = null;
  for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const off of [0, -1]) {
    const l: Sq[] = [], thick = [off, off + 1].map((t) => { let d = 1; for (; rock(x + ax * d + (ax ? 0 : t), y + ay * d + (ax ? t : 0)); d++) l.push((y + ay * d + (ax ? t : 0)) * w + x + ax * d + (ax ? 0 : t)); return d - 1; });
    if (thick.every((n) => n > 0) && (!best || l.length < best.length)) best = l.sort((p, r) => p - r);
  }
  return best;
}
/** What a tunnel may lie on. */
type Ground = (q: Sq) => boolean;
/** 11543: a tunnel section 4" long from q, with its two sides: rock that stands there, or bare ground for a wall. It runs from west to east or from north to south. */
interface Tunnel { cells: Sq[]; walls: Sq[]; /** Before its two mouths. */ ends: Sq[]; down: boolean }
function tunnel(s: State, q: Sq, across: number, down: boolean, strict: boolean, ok: Ground): Tunnel | null {
  const [x, y] = xy(s, q), w = s.map.w, at = (i: number, j: number): Sq => { const a = x + (down ? j : i), b = y + (down ? i : j); return inside(s, a, b) ? b * w + a : -1; };
  const long = [0, 1, 2, 3], cells: Sq[] = [], walls: Sq[] = [];
  for (let j = 0; j < across; j++) for (const i of long) { const c = at(i, j); if (c < 0 || !ok(c)) return null; cells.push(c); }
  for (const j of [-1, across]) for (const i of long) { const c = at(i, j); if (c < 0) return null; if (ok(c)) walls.push(c); else if (strict || G2(s).type[c] !== T_BLOCKING) return null; }
  const ends = [at(-1, 0), at(4, 0)];
  if (ends.some((c) => c < 0 || !ok(c))) return null;
  // The new walls may cut nothing off.
  return parts(s, walls) ? null : { cells, walls, ends, down };
}
const plainTunnel = (s: State, q: Sq, ok: Ground = (c) => bare(s, c)): Tunnel | null => tunnel(s, q, 2, false, true, ok);
/** Where no broad section fits in the open: along the rock, from north to south, or one square broad. */
const anyTunnel = (s: State, q: Sq, ok: Ground = (c) => bare(s, c)): Tunnel | null => { for (const across of [2, 1]) for (const down of [false, true]) { const l = tunnel(s, q, across, down, false, ok); if (l) return l; } return null; };
/** Where no wall can be put up either: 4" of any free way. */
const narrows = (s: State, q: Sq): Tunnel | null => { const g = G2(s), no = occupied(s), zone = zoned(s); for (const down of [false, true]) { const l = down ? block(s, q, 1, 4) : block(s, q, 4, 1); if (l?.every((c) => g.type[c] <= 1 && !no.has(c) && !zone.includes(c))) return { cells: l, walls: [], ends: [], down }; } return null; };
/** Every place for the flooded section, with all that it covers. */
function tunnels(s: State): Map<Sq, Sq[]> {
  const clean = squares(s).map((q) => bare(s, q)), ok: Ground = (q) => clean[q];
  for (const kind of [plainTunnel, anyTunnel, narrows]) { const out = new Map<Sq, Sq[]>(); for (const q of squares(s)) { const l = kind(s, q, ok); if (l) out.set(q, [...l.cells, ...l.walls, ...l.ends]); } if (out.size) return out; }
  return new Map();
}
const squares = (s: State): Sq[] => Array.from({ length: s.map.w * s.map.h }, (_, i) => i);
/** Which end of the section this square lies beyond: -1, 1, or 0 for neither. */
const beyond = (s: State, l: readonly Sq[], q: Sq): number => { const k = scen(s).floodDown ? 1 : 0, v = l.map((c) => xy(s, c)[k]), x = xy(s, q)[k]; return x < Math.min(...v) ? -1 : x > Math.max(...v) ? 1 : 0; };
/** R-231: the nearest hazard outside the section (905): Dangerous and Slippery Terrain, Deep Water, and every area or marker that would harm, test, or attack them. Without one, the nearest battlefield edge. */
function hazard(s: State, u: Unit): Sq {
  const g = G2(s), w = s.map.w, sec = zoneCells(s, 'flood'), all = Array.from({ length: w * s.map.h }, (_, i) => i);
  const d = (q: Sq): number => distHalf(w, u.sq, 1, q, 1);
  const m = moverOf(s, u, 'walk'), bad = new Set([...m.hot, ...m.brink]), own = cellsOf(w, u.sq, u.sz);
  let l = all.filter((q) => !sec.includes(q) && !own.includes(q) && (g.tags[q] & (TAG.dangerous | TAG.slippery | TAG.deep) || bad.has(q)));
  if (!l.length) l = all.filter((q) => { const [x, y] = xy(s, q); return x === 0 || y === 0 || x === w - 1 || y === s.map.h - 1; });
  return l.reduce((a, q) => (d(q) < d(a) ? q : a), l[0]);
}
/** The squares at a chasm's edge. */
const rim = (s: State, l: readonly Sq[]): Sq[] => {
  const g = G2(s), out = new Set<Sq>();
  for (const q of l) { const [x, y] = xy(s, q); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const c = (y + dy) * s.map.w + x + dx; if (inside(s, x + dx, y + dy) && !l.includes(c) && g.type[c] <= 1) out.add(c); } }
  return [...out];
};
const within = (s: State, a: readonly Sq[], b: readonly Sq[], inches: number): boolean => a.some((p) => b.some((q) => distHalf(s.map.w, p, 1, q, 1) <= inches * 2));

/** 11484, D-796: what a Kobold goes for: an unlooted Treasure Chest, or an objective that somebody has dropped. */
const loot = (s: State): Obj[] => s.objs.filter((o) => !o.gone && o.held < 0 && o.sq >= 0 && ((o.kind === 'chest' && !o.x?.open) || (o.x?.carry && o.x?.dropped)));
const nearestOf = (s: State, u: Unit, l: Obj[]): Obj | undefined => [...l].sort((a, b) => distHalf(s.map.w, u.sq, u.sz, a.sq, 1) - distHalf(s.map.w, u.sq, u.sz, b.sq, 1) || a.id - b.id)[0];
const beside = (s: State, u: Unit, o: Obj): boolean => objCells(o).some((q) => distHalf(s.map.w, u.sq, u.sz, q, 1) <= 3);

/* ----------------------------------------------------------------- handlers */

const OPS: ScenarioFile['ops'] = {
  underDone(g, f) { const a = f.v.a as { id: string }; g.drop(); markDone(g.s, a.id); },
  underMark(g, f) { const a = f.v.a as { k: string; v?: number }; g.drop(); scen(g.s)[a.k] = a.v ?? 1; },
  /** 11447: a 1" section crumbles, chosen at random among those that stand. */
  crumble(g) {
    const s = g.s, o = objOf(s, 'bridge');
    g.drop();
    if (!o || !o.body?.length) return;
    const l = objCells(o), q = l[g.rd(l.length, 'which section crumbles')];
    dropSections(g, o, [q]);
    // Collapsing terrain wakes the Resting Groups within 6" by itself (7626, D-628).
    NOISE.heard(g, [q], ctxOf(g.s.stack.at(-1) as Frame)?.by ?? -1);
    if (l.length === 1) { collapsed(g, o, ctxOf(g.s.stack.at(-1) as Frame)?.by ?? -1); removeObj(g, o, 'crumbled'); }
  },
  bridgeFalls(g, f) {
    const s = g.s, c = ctxOf(f), o = objOf(s, 'bridge');
    g.drop();
    if (!o) return;
    const l = [...objCells(o)];
    collapsed(g, o, c.by);
    dropSections(g, o, l);
    NOISE.heard(g, l, c.by);
    removeObj(g, o, 'destroyed');
  },
  /** 11447: a Monster Group that gets from one side of the chasm to the other over the bridge. */
  cross(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], o = objOf(s, 'bridge'), span = scen(s).span as [number, number] | undefined;
    if (!o || !span || u.kind !== 'monster') return g.drop();
    const e = ctxOf(f).e, mine = (u.x ??= {});
    g.drop();
    // R-327: forced movement counts square by square, as a walk does.
    for (const q of e?.how ? steps(e).map((k) => k[1]) : [u.sq]) {
      const x = xy(s, q)[scen(s).spanDown ? 1 : 0];
      if (onCells(s, { ...u, sq: q }, objCells(o))) { mine.bridge ??= x - span[0] <= span[1] - x ? -1 : 1; continue; }
      const from = mine.bridge as number | undefined;
      if (from === undefined) continue;
      delete mine.bridge;
      if ((from < 0 && x > span[1]) || (from > 0 && x < span[0])) {
        const seen = (scen(s).crossed ??= {}) as Record<number, number>;
        if (seen[u.group] === s.round) return;
        seen[u.group] = s.round;
        return run(g, u.id, `${BRIDGE}#on.2.do`);
      }
    }
  },
  /** 11452: the shards of the Geode go to the Hero who cracked it. */
  shards(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], n = (f.v.a as { n: number }).n;
    g.drop();
    const v = (scen(s).shards ??= {}) as Record<number, number>;
    v[u.id] = (v[u.id] ?? 0) + n;
    scen(s).shardsGiven = Number(scen(s).shardsGiven ?? 0) + n;
  },
  crush(g, f) { const u = ctxOf(f).self; g.drop(); (scen(g.s).shards as Record<number, number>)[u]--; },
  /** 11452: what is left is sold: 1c each, or all the shards of the depleted Geode together for 5c. */
  sellShards(g) {
    const s = g.s, v = (scen(s).shards ?? {}) as Record<number, number>;
    g.drop();
    if (scen(s).sold) return;
    scen(s).sold = 1;
    for (const side of [0, 1] as const) {
      const n = s.units.filter((u) => u.side === side && !(u.hp <= 0 && u.wounds >= 3)).reduce((m, u) => m + (v[u.id] ?? 0), 0);
      if (!n) continue;
      const set = scen(s).depleted && n === Number(scen(s).shardsGiven) && n > 1;
      credit(g, side, { n: set ? 5 : n, why: set ? 'A matched set of Luminous Shards' : 'Luminous Shards', ent: GEODE, kind: 'secondary' });
    }
  },
  geodeOpened(g, f) { const u = g.s.units[ctxOf(f).self]; g.drop(); ((scen(g.s).opened ??= []) as number[]).push(u.id); },
  /** 11468: the first party with two attuned Heroes. */
  attuned(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self];
    g.drop();
    const l = (scen(s).attuned ??= []) as number[];
    if (!l.includes(u.id)) l.push(u.id);
    if (l.filter((i) => s.units[i].side === u.side).length >= 2) run(g, u.id, `${FUNGUS}#on.0.do`);
  },
  /** 11474: the Unstable Wall goes where the reader chose. */
  unstable(g, f) {
    const s = g.s, c = ctxOf(f), u = s.units[c.self], q = (scen(s).wallPick ?? -1) as number;
    g.drop();
    const l = q >= 0 ? passage(s, q) : null;
    if (!l) return;
    scen(s).wall = 1;
    run(g, u.id, `${MINER}#on.0.do`);
    const o: Obj = { id: s.objs.length, kind: 'wall', key: 'unstable-wall', name: 'Unstable Wall', sq: l[0], cells: l, held: -1, owner: u.side as Side, acts: [], x: { sec: MINER, pass: true } };
    o.r = FX('unstable-wall');
    s.objs.push(o);
    embody(g, o, 10, 1);
    // The rock is the wall itself, as a Wall of Ice with HP is its own (13781), and no body that stands inside another.
    s.patches.push({ id: g.id(), cells: [...l], name: o.name, type: 3, obj: o.id });
    s.terrKey = terrKeyOf(s); moved(s); touch(s);
    g.emit('place', { obj: o.id, sq: o.sq, kind: o.kind, name: o.name, how: 'object' });
  },
  wallPick(g, f) { const c = ctxOf(f); g.drop(); scen(g.s).wallPick = sqOf(Number(c.names?.point ?? -1)); },
  wallFalls(g, f) {
    const s = g.s, c = ctxOf(f), o = objOf(s, 'unstable-wall');
    g.drop();
    if (!o) return;
    pay(g, blowSide(s, c.by), 2, MINER, 'The Unstable Wall is destroyed');
    s.patches = s.patches.filter((p) => p.obj !== o.id);
    lay(g, objCells(o), 'Open passage', { type: 0, clearTags: 0xffff });
  },
  /** 11478: the third echo of a party brings the Monster to the edge of the chasm. */
  echo(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self];
    g.drop();
    if (u.kind !== 'hero' && u.side === 2) return;
    const v = (scen(s).echoes ??= [0, 0]) as number[];
    if (scen(s).echoCame || ++v[u.side] < 3) return;
    scen(s).echoCame = 1;
    const o = objOf(s, 'chasm')!, free = rim(s, objCells(o)).filter((q) => canPlace(G2(s), occ(s), q, 1));
    const d = (q: Sq): number => distHalf(s.map.w, u.sq, u.sz, q, 1), min = Math.min(...free.map(d)), tied = free.filter((q) => d(q) === min);
    const at = tied.length ? tied[g.rd(tied.length, 'where the echo is answered')] : u.sq;
    g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: u.id, own: u.id, ent: ECHO, names: { spot: placeAt(at) } as never }), ps: [{ p: `${ECHO}#on.0.do`, i: 0 }] });
  },
  /** 11484: the Kobold chooses what to go for. */
  goal(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], o = nearestOf(s, u, loot(s));
    g.pop({ names: { goal: o ? placeAt(o.sq) : -1, found: o ? 1 : 0 } });
    (u.x ??= {}).goal = o ? o.id : -1;
  },
  grab(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], o = s.objs[Number(u.x?.goal ?? -1)];
    g.drop();
    if (!o || u.at !== 'in' || u.hp <= 0 || !loot(s).includes(o) || !beside(s, u, o)) return;
    o.held = u.id; o.sq = -1; u.carry.push(o.id);
    for (const i of o.body ?? []) s.units[i].at = 'gone';
    delete o.body;
    moved(s); touch(s);
    g.emit('pickup', { u: u.id, obj: o.id, name: o.name });
  },
  escape(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], exit = objOf(s, 'tunnel');
    g.drop();
    if (!exit || u.at !== 'in' || u.hp <= 0 || !u.carry.length || !beside(s, u, exit)) return;
    for (const i of u.carry) s.objs[i].gone = true;
    u.carry = []; u.at = 'gone';
    scen(s).koboldGot = 1;
    moved(s); touch(s);
    g.emit('remove', { u: u.id, how: 'escaped', sq: u.sq });
  },
  koboldDown(g, f) { const s = g.s, c = ctxOf(f), side = blowSide(s, c.by); g.drop(); if (side >= 0) ((scen(s).slew ??= [0, 0]) as number[])[side]++; },
  /** 11483: paid when the adventure is over. */
  koboldPay(g) {
    const s = g.s, n = (scen(s).slew ?? [0, 0]) as number[];
    g.drop();
    if (!scen(s).scavengers || scen(s).koboldGot || scen(s).koboldPaid) return;
    scen(s).koboldPaid = 1;
    const max = Math.max(n[0], n[1]);
    if (max) { const top = [0, 1].filter((i) => n[i] === max); for (const side of top) pay(g, side, top.length > 1 ? 1 : 2, KOBOLD, 'The most Kobolds defeated'); }
  },
  dropped(g, f) {
    const s = g.s, c = ctxOf(f), o = s.objs[Number(c.e?.obj ?? c.names?.obj ?? -1)];
    g.drop();
    if (!o || o.gone) return;
    o.x = { ...o.x, dropped: 1 };
    // 11456: an Egg Sac that is put down can be attacked again.
    if (o.kind === 'egg') embody(g, o, 1, 0);
  },
  /** 11564 (RC531): the Spring ran dry because a Hero left the battlefield. The party of the latest drink finds the Geode, 2 x (2 + 4 x APL). */
  springDry(g) {
    const s = g.s, o = objOf(s, 'spring'), x = (scen(s).$did?.spring as [Uid, number][] | undefined)?.at(-1), side = x ? s.units[x[0]].side : -1;
    g.drop();
    if (!o || (side !== 0 && side !== 1) || !claimReward(g, side, SPRING)) return;
    pay(g, side, 2, SPRING, o.name);
    removeObj(g, o, 'ran dry');
  },
  /** 11492: the log, from a square of the wire. */
  logCross(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], o = objOf(s, 'wire'), t = onWire(s, u, ctxOf(f).e as never);
    g.drop();
    if (!o || scen(s).wireDone || !t) return;
    const l = objCells(o), q = foot(s, u, t[1]).find((c) => l.includes(c))!, [ax, ay] = xy(s, t[0]), [bx, by] = xy(s, t[1]), [px, py] = through(s, l), sg = Math.sign((bx - ax) * px + (by - ay) * py) || 1;
    scen(s).wireDone = 1;
    removeObj(g, o, 'sprung');
    g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: -1, own: u.id, ent: LOG, names: { line: logLine(s, q, sg * px, sg * py) } as never }), ps: [{ p: `${LOG}#on.0.do`, i: 0 }] });
  },
  logFail(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], o = objOf(s, 'wire');
    g.drop();
    if (!o || scen(s).wireDone) return;
    const q = [...objCells(o)].sort((a, b) => distHalf(s.map.w, u.sq, u.sz, a, 1) - distHalf(s.map.w, u.sq, u.sz, b, 1))[0], [x, y] = xy(s, q), [ux, uy] = xy(s, u.sq);
    scen(s).wireDone = 1;
    const [px, py] = through(s, objCells(o)), sg = Math.sign((x - ux) * px + (y - uy) * py) || 1;
    removeObj(g, o, 'sprung');
    g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: -1, own: u.id, ent: LOG, names: { line: logLine(s, q, sg * px, sg * py).filter((i) => i !== u.id) } as never }), ps: [{ p: `${LOG}#on.0.do`, i: 0 }] });
  },
  /** 11505: the vent, the Line, and who stands in it. */
  geyser(g, f) { const s = g.s, o = objOf(s, 'vent'); g.pop({ names: { vent: o ? placeAt(o.sq) : -1 } }); },
  /** 11515: the Knowledge of Shadow Magic makes what was cast last until the end of the next round. */
  linger(g, f) {
    const s = g.s, c = ctxOf(f), me = c.self, p = String(c.e?.kind ?? ''), to = { t: 'roundEnd' as const, r: s.round + 1 };
    g.drop();
    const longer = (x: { until?: unknown }): void => { const e = x.until as { t: string; r?: number } | undefined; if (e && e.t !== 'adventure' && e.t !== 'lasting' && !(e.t === 'roundEnd' && e.r! > to.r)) x.until = to; };
    const mine = (r: string, own: Uid): boolean => own === me && !!p && r.startsWith(p);
    for (const z of s.zones) if (z.own === me && (z.ent === p || z.r.startsWith(p))) longer(z as never);
    for (const u of s.units) {
      for (const r of u.rules) if (mine(r.r, r.own)) longer(r as never);
      for (const k of u.cond as never as { by: Uid; ent?: string; until?: unknown }[]) if (k.by === me && !!p && (k.ent ?? '').startsWith(p)) longer(k);
    }
    touch(s);
  },
  /** 11525, R-221: a secret look at one face-down marker. R-313: a shout is loud, from the Hero (7626). */
  shout(g, f) { const s = g.s, u = s.units[ctxOf(f).self]; if (f.step === 0) NOISE.heard(g, cells(s, u), u.id); peek(g, f, u, 'Which face-down marker does the echo tell you of?', WARNING); },
  /** 11531, D-1128 (owner): whoever becomes adjacent to the Lodestone is held. Who has wrenched free and stays beside it is not held again. */
  hold(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self];
    g.drop();
    // Who has no AP is held as well, and has no way to wrench free.
    if (scen(s).lodeCore || u.kind === 'thing' || u.at !== 'in' || u.hp <= 0) return;
    // A web or a grip is not the field: 1 AP does not wrench them out of that. The field waits for its end.
    const other = u.cond.some((c) => c.c === 'immobilized' && c.ent !== LODE);
    if (other) (u.x ??= {}).lodeWait = 1; else delete u.x?.lodeWait;
    if (other) return;
    run(g, u.id, `${LODE}#on.0.do.${u.kind === 'monster' ? 1 : 0}.then`);
  },
  core(g) { const s = g.s; g.drop(); scen(s).lodeCore = 1; const l = (scen(s).held ?? []) as number[]; for (const i of l) { const u = s.units[i]; u.cond = u.cond.filter((c) => c.c !== 'immobilized' || c.ent !== LODE); u.rules = u.rules.filter((r) => r.r !== FX('lodged')); } touch(s); },
  held(g, f) { const u = ctxOf(f).self; g.drop(); ((scen(g.s).held ??= []) as number[]).push(u); },
  /** 11545: the section of the tunnel. */
  tunIn(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], t = gate(s, ctxOf(f).e, true)!, l = zoneCells(s, 'flood');
    g.drop();
    // Only who comes in by one end and goes out by the other has navigated it.
    (u.x ??= {}).tun = beyond(s, l, t[0]);
    run(g, u.id, `${FLOOD}#on.0.do`);
  },
  tunOut(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self], t = gate(s, ctxOf(f).e, false)!, l = zoneCells(s, 'flood');
    g.drop();
    const side = beyond(s, l, t[1]), from = u.x?.tun as number | undefined;
    if (from === undefined) return;
    delete u.x!.tun;
    if (side && from && side !== from) run(g, u.id, `${FLOOD}#on.1.do`);
  },
  /** D-802: one movement, from end to end. */
  tunStop(g, f) { const u = g.s.units[ctxOf(f).self]; g.drop(); if (u.x) delete u.x.tun; },
  tunFail(g, f) {
    const s = g.s, u = s.units[ctxOf(f).self];
    g.pop({ names: { haz: placeAt(hazard(s, u)) } });
    if (u.x) delete u.x.tun;
  },
  /** 11521: two combatants on it, or an Explosion. */
  platform(g) {
    const s = g.s, l = zoneCells(s, 'platform');
    g.drop();
    if (scen(s).platformDown || !l.length) return;
    const up = living(s).filter((u) => onCells(s, u, l) && !(u.z > G2(s).elev[u.sq]));
    if (up.length < 2 && !scen(s).blast) return;
    scen(s).platformDown = 1;
    lay(g, l, 'Guano pit', { elev: -2, addTags: TAG.climbable });
    NOISE.heard(g, l, -1);
    for (const u of up) { u.z = -2; g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: -1, own: u.id, ent: GUANO }), ps: [{ p: `${GUANO}#on.0.do`, i: 0 }] }); }
    const q = l.find((c) => canPlace(G2(s), occ(s), c, 1)) ?? l[4];
    const o: Obj = { id: s.objs.length, kind: 'chest', key: 'strongbox', name: 'Strongbox', sq: q, z: -2, held: -1, r: 'core.chest', acts: ['core.chest#act.open'], x: { n: 1, sec: GUANO } };
    s.objs.push(o);
    g.emit('place', { obj: o.id, sq: q, kind: 'chest', name: 'Strongbox', how: 'object' });
    markDone(s, GUANO);
    moved(s); touch(s);
  },
  blast(g) { g.drop(); scen(g.s).blast = 1; },
  /** 11540: every Guardian wakes, and takes the one who disturbed them for its Primary Target. */
  disturb(g, f) {
    const s = g.s, c = ctxOf(f), who = c.self;
    g.drop();
    if (scen(s).emberWoke) return;
    scen(s).emberWoke = 1;
    // An Explosion that is nobody's doing wakes them without a Primary Target.
    if (who < 0) { g.push('prog', { c: ctx({ ent: EMBER }), ps: [{ p: `${EMBER}#on.1.do`, i: 0 }] }); return; }
    g.push('prog', { c: ctx({ self: who, tgt: who, by: who, own: who, ent: EMBER }), ps: [{ p: `${EMBER}#on.0.do`, i: 0 }] });
  },
  /** What was laid before the battle has not happened in it. */
  emberSeen(g) { g.drop(); scen(g.s).emberSeen = g.id(); },
  quake(g) {
    const s = g.s;
    g.drop();
    if (scen(s).emberWoke) return;
    scen(s).emberWoke = 1;
    g.push('prog', { c: ctx({ ent: EMBER }), ps: [{ p: `${EMBER}#on.1.do`, i: 0 }] });
  },
  /** 11555: the margins over 12. */
  rumbleStart(g) { g.drop(); scen(g.s).rumbling = []; },
  rumbleNote(g, f) { const c = ctxOf(f), l = scen(g.s).rumbling as [number, number][] | undefined; g.drop(); if (l) l.push([c.self, Number(c.e?.n ?? c.e?.total ?? c.e?.amount ?? 12)]); },
  rumblePick(g, f) {
    const s = g.s;
    if (f.step === 0) {
      const l = ((scen(s).rumbling ?? []) as [number, number][]);
      delete scen(s).rumbling;
      if (!l.length) {
        const h = living(s).filter((u) => u.kind === 'hero');
        g.drop();
        if (!h.length) return;
        const u = h[g.rd(h.length, 'where the ceiling gives way', h.map((x) => x.name))], [x, y] = xy(s, u.sq);
        scen(s).fall = block(s, Math.min(y, s.map.h - 2) * s.map.w + Math.min(x, s.map.w - 2), 2, 2);
        scen(s).fallOn = u.id;
        return;
      }
      const max = Math.max(...l.map((x) => x[1]));
      let best = l.filter((x) => x[1] === max).map((x) => x[0]);
      const sides = [...new Set(best.map((i) => s.units[i].side))];
      if (sides.length > 1) { const w = sides[g.rd(sides.length, 'Setup Roll-off')]; best = best.filter((i) => s.units[i].side === w); }
      f.step = 1; f.v.best = best;
      if (best.length > 1) return g.ask(s.units[best[0]].side as 0, 'pick', best[0], 'Which Hero senses the collapse?', best.map((i) => ({ id: String(i), label: s.units[i].name })), { ent: RUMBLE });
    }
    const x = (f.v.$ as string[] | undefined)?.[0], u = Number(x ?? (f.v.best as number[])[0]);
    g.drop();
    scen(s).sensed = u;
    run(g, u, `${RUMBLE}#on.0.do`);
  },
  rumbleMark(g, f) {
    const s = g.s, c = ctxOf(f), u = s.units[c.self], v = c.names?.spot as number;
    g.drop();
    const q = sqOf(Array.isArray(v) ? v[0] : v);
    scen(s).fall = block(s, q, 2, 2);
    markDone(s, RUMBLE);
    pay(g, u.side, 2, RUMBLE, 'The collapse is sensed');
  },
  rumbleFall(g) {
    const s = g.s, on_ = s.units[Number(scen(s).fallOn ?? -1)];
    // 11555: nothing was marked, so the ceiling comes down on that Hero's position when it collapses, in Round 3.
    if (on_?.at === 'in') { const [x, y] = xy(s, on_.sq); scen(s).fall = block(s, Math.min(y, s.map.h - 2) * s.map.w + Math.min(x, s.map.w - 2), 2, 2); }
    const l = zoneCells(s, 'fall');
    delete scen(s).fall; delete scen(s).fallOn;
    if (!l.length) return g.drop();
    g.drop();
    g.push('prog', { c: ctx({ ent: RUMBLE, names: { under: living(s).filter((u) => onCells(s, u, l)).map((u) => u.id) } as never }), ps: [{ p: `${RUMBLE}#on.1.do`, i: 0 }] });
  },
};

/** The names under which stone or earth is laid, broken, or brought down on the battlefield. */
const EARTH = /collaps|rubble|rock|stone|chasm|passage|cave-?in|debris/i;
/** The terrain pieces of the maps that are stone or earth. */
const STONY = /cave-wall|rock|rubble|stone|collapsed|stalagmite|ledge|obsidian/i;
/** 11540: stone or earth terrain that was laid, broken, or brought down within 6" of the formation after the moment `after` (ids only grow). */
const stirred = (s: State, after: number): boolean => {
  const o = objOf(s, 'formation');
  return !!o && s.patches.some((p) => p.id > after && within(s, p.cells, objCells(o), 6) && (EARTH.test(p.name ?? '')
    || (p.type !== undefined && p.zone === undefined && p.cells.some((q) => { const f = s.map.features[s.map.feat[q]]; return !!f && f.type > 0 && STONY.test([f.name, ...(f.sem ?? [])].join(' ')); }))));
};
const eq = (c: ECtx, u: Uid): Unit => c.s.units[u];
const FNS: ScenarioFile['fns'] = {
  /** Is this body part of the object with this key? */
  umBody: (c: ECtx, a: Uid, k: string) => { const u = eq(c, a); return u?.kind === 'thing' && c.s.objs[Number(u.x?.obj)]?.key === k ? 1 : 0; },
  umHas: (c: ECtx, a: Uid, k: string) => ((scen(c.s)[k] ?? []) as number[]).includes(a) ? 1 : 0,
  umShards: (c: ECtx, a: Uid) => Number((scen(c.s).shards as Record<number, number> | undefined)?.[a] ?? 0),
  /** Do the squares of this combatant lie on those of the named area? */
  umOn: (c: ECtx, a: Uid, k: string) => (a >= 0 && eq(c, a).at === 'in' && onCells(c.s, eq(c, a), zoneCells(c.s, k)) ? 1 : 0),
  /** 11563 (RC531): no more drinks in total than there are Heroes in play. Whoever drank and has left play still counts as a drink. */
  umDry: (c: ECtx) => (c.s.units.filter((u) => u.kind === 'hero' && u.rules.some((r) => r.r === FX('drunk'))).length >= c.s.units.filter((u) => u.kind === 'hero' && !OUT.has(u.at)).length ? 1 : 0),
  /** 11564 (RC531): the party of whoever took the latest drink from the Spring, or -1 if nobody has drunk. */
  umLastSide: (c: ECtx) => { const x = (scen(c.s).$did?.spring as [Uid, number][] | undefined)?.at(-1); return x ? c.s.units[x[0]].side : -1; },
  umCells: (c: ECtx, k: string) => zoneCells(c.s, k),
  umWireAt: (c: ECtx) => { const o = objOf(c.s, 'wire'); return o ? objCells(o) : []; },
  /** Does somebody else stand on the platform already? */
  umLoaded: (c: ECtx) => { const s = c.s, l = zoneCells(s, 'platform'); return living(s).some((u) => u.id !== c.self && onCells(s, u, l) && !(u.z > G2(s).elev[u.sq])) ? 1 : 0; },
  umSquare: (c: ECtx, q: number, k: string) => (zoneCells(c.s, k).includes(sqOf(q)) ? 1 : 0),
  umWall: (c: ECtx, q: number) => (passage(c.s, sqOf(q)) ? 1 : 0),
  /** 11454, 11484: has a Kobold something to carry, and has it found something to go for? */
  umCarrying: (c: ECtx) => (eq(c, c.self).carry.length ? 1 : 0),
  /** Did this step take them onto the wire? */
  umWire: (c: ECtx) => (c.self >= 0 && !scen(c.s).wireDone && onWire(c.s, eq(c, c.self), c.e as never) ? 1 : 0),
  umIn: (c: ECtx) => (gate(c.s, c.e, true) ? 1 : 0),
  umOut: (c: ECtx) => (gate(c.s, c.e, false) ? 1 : 0),
  /** In the air above it, where neither the water nor the bridge is. */
  umAloft: (c: ECtx) => { const u = eq(c, c.self); return u.z > surface(c.s, u) ? 1 : 0; },
  umPlatform: (c: ECtx) => ((c.e?.cells ?? []) as Sq[]).some((q) => zoneCells(c.s, 'platform').includes(q)) ? 1 : 0,
  /** 11479: was it resolved within 6" of the chasm? Without squares of its own it is where they stand. */
  umEcho: (c: ECtx) => { const o = objOf(c.s, 'chasm'), l = (c.e?.cells ?? []) as Sq[]; return o && c.self >= 0 && within(c.s, l.length ? l : [eq(c, c.self).sq], objCells(o), 6) ? 1 : 0; },
  umStone: (c: ECtx) => { const o = objOf(c.s, 'formation'), l = (c.e?.cells ?? []) as Sq[]; return o && within(c.s, l.length || c.self < 0 ? l : [eq(c, c.self).sq], objCells(o), 6) ? 1 : 0; },
  /** Are all the others of the Guardians down? */
  umGuardiansDown: (c: ECtx, a: Uid) => { const g = c.s.groups[eq(c, a).group - 1]; return g && g.units.every((i) => i === a || c.s.units[i].at !== 'in' || c.s.units[i].hp <= 0) ? 1 : 0; },
  umBlowSide: (c: ECtx) => blowSide(c.s, c.by),
  /** 11531: adjacent to the Lodestone, with no more than 1" of height between them (955, 961). */
  umBeside: (c: ECtx, a: Uid) => { const o = objOf(c.s, 'lodestone'); return o && a >= 0 && besideObj(c.s, eq(c, a), o) ? 1 : 0; },
  /** 11531: they have come beside the Lodestone, and were not beside it before: `alt` is the height that a flight has left, and a fall began `n` above. */
  umComes: (c: ECtx) => {
    const s = c.s, o = objOf(s, 'lodestone'), u = eq(c, c.self), e = (c.e ?? {}) as Record<string, any>, g = G2(s);
    if (!o || !besideObj(s, u, o)) return 0;
    const was = (sq: Sq, z: number): number => (besideObj(s, { ...u, sq, z }, o) ? 0 : 1), t = (e.trail ?? []) as Sq[], ground = (q: Sq): number => level(g, q, u.sz);
    // A flight that lands, and a fall: from the air above this square, or off the ground of another.
    if (e.done !== undefined) return was(u.sq, e.alt ?? u.z);
    if (e.off !== undefined) return e.off >= 0 && e.off !== u.sq ? was(e.off, ground(e.off)) : was(u.sq, u.z + Number(e.n ?? 0));
    return t.length > 1 && t[0] >= 0 ? was(t[0], e.alt ?? (u.z > surface(s, u) ? u.z : ground(t[0]))) : 1;
  },
  umGrows: (c: ECtx) => { const s = c.s, o = objOf(s, 'lodestone'), u = eq(c, c.self), was = u.sz - Number((c.e as Record<string, unknown>)?.n ?? 0); return o && besideObj(s, u, o) && !besideObj(s, { ...u, sz: was as typeof u.sz }, o) ? 1 : 0; },
  /** 1405, 7698, R-331: the squares where the Lodestone would hold the mover, at the height at which they stand there, or fly through. */
  umHolds: (c: ECtx, air: number) => {
    const s = c.s, o = objOf(s, 'lodestone'), u = eq(c, c.self), g = G2(s), { w, h } = s.map;
    if (!o || scen(s).lodeCore || u.kind === 'thing' || (air && c.e?.how !== 'fly')) return [];
    const x0 = o.sq % w, y0 = (o.sq / w) | 0, out: Sq[] = [];
    for (let y = Math.max(0, y0 - 1); y <= Math.min(h - 1, y0 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(w - 1, x0 + 1); x++) { const sq = y * w + x, z = g.elev[sq]; if (besideObj(s, { ...u, at: 'in', sq, sz: 1, z: air ? Math.max(u.z, z) : z }, o)) out.push(sq); }
    return out;
  },
  umWaits: (c: ECtx) => Number(eq(c, c.self).x?.lodeWait ?? 0),
  /** 11530: an Aura does not pass Blocking Terrain (2.7.3). */
  umField: (c: ECtx, a: Uid) => { const o = objOf(c.s, 'lodestone'); return o && cells(c.s, eq(c, a)).some((q) => areaReaches(G2(c.s), o.sq, q)) ? 1 : 0; },
  /** 11540: stone or earth that has changed within 6" of the formation since it was last looked at. */
  umQuake: (c: ECtx) => (!scen(c.s).emberWoke && stirred(c.s, Number(scen(c.s).emberSeen ?? 0)) ? 1 : 0),
  /** The same, while this very Source ran: whoever used it is the one who disturbed them. */
  umBroke: (c: ECtx) => (c.self >= 0 && c.src && stirred(c.s, Math.max(c.src.id, Number(scen(c.s).emberSeen ?? 0))) ? 1 : 0),
  /** 11515: a necrotic or Darkness Power. */
  /** D-799: a Power that deals necrotic damage or creates Darkness. */
  umShadow: (c: ECtx) => {
    const p = String(c.e?.kind ?? ''), text = p ? JSON.stringify((isScroll(p) ? D.scroll(p) : D.power(p)) ?? '') : '';
    return /necrotic damage|creates?[^.]*\*\*(magical )?darkness\*\*/i.test(text) || (c.src?.types ?? []).includes('necrotic') || mods(c.s, 'dmgType', c.self, { src: c.src }).some((m) => m.m.raw === 'necrotic') ? 1 : 0;
  },
};

/* ---------------------------------------------------------------- the rules */

const zoneAt = (k: string, name: string, on_: NonNullable<RuleSpec['on']>, more: Record<string, unknown> = {}, mods?: RuleSpec['mods']): NonNullable<RuleSpec['on']>[number] =>
  ({ at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'map', where: `fn('umSquare', $sq, '${k}')`, name, until: 'adventure', rule: { name, on: on_, ...(mods ? { mods } : {}) }, ...more } as Op] });
const lurk = (apl: string, m: string, key: string, more: Record<string, unknown> = {}): Op => ({ op: 'arrive', if: apl, key, units: [{ m }], at: 'self', within: 'adj', ...more });
const WIDOW_OR_VRYMK = (key: string): Op[] => [lurk('apl <= 2', W, key, { cv: true }), lurk('apl >= 3', V, key, { cv: true })];
const FUNGAL: Op[] = [{ op: 'check', who: 'self', ab: 'SPI', against: 'poisoned sleeping slowed weakened',
  pass: [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('attuned') }, custom('attuned')],
  fail: [{ op: 'table', die: 4, rows: [[1, 1, [{ op: 'cond', to: 'self', c: 'poisoned', d: 4 }]], [2, 2, [{ op: 'cond', to: 'self', c: 'sleeping' }]], [3, 3, [{ op: 'cond', to: 'self', c: 'slowed' }]], [4, 4, [{ op: 'cond', to: 'self', c: 'weakened' }]]] }] }];
const UNATTUNED = "self.hero && !fn('umHas', self, 'attuned')";

const specs: Record<string, RuleSpec> = {
  [BRIDGE]: {
    name: 'Unstable Rock Bridge',
    on: [
      // 11447: 5 or more damage from one source.
      { at: 'damaged', who: 'any', once: 'source', if: "amount >= 5 && fn('umBody', it, 'bridge')", do: [{ op: 'table', die: 6, rows: [[1, 3, [custom('crumble')]], [4, 6, []]] }] },
      { at: 'moveStep', who: 'any', if: "it.monster && e('kind') != 'fly'", do: [custom('cross')] },
      { at: 'battleStart', if: '0', do: [{ op: 'table', die: 6, rows: [[1, 3, [custom('crumble')]], [4, 6, []]] }] },
      { at: 'forcedEnd', who: 'any', if: "it.monster && !fn('umAloft')", do: [custom('cross')] },
    ],
  },
  [FX('bridge')]: { name: 'Rock Bridge', on: [{ at: 'destroyed', do: [custom('bridgeFalls')] }] },
  [GEODE]: {
    name: 'Luminous Crystal Geode',
    acts: [{ id: 'crack', name: 'Crack the Geode', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && !scen('depleted') && !fn('umHas', self, 'opened')", do: [
      { op: 'check', who: 'self', ab: 'STR', pass: [
        { op: 'tally', key: 'geode' }, custom('geodeOpened'),
        { op: 'if', if: "tally('geode') == 1", then: [coins(1), { op: 'table', die: 2, rows: [[1, 1, [custom('shards', { n: 1 })]], [2, 2, [custom('shards', { n: 2 })]]] }], else: [coins(2), custom('shards', { n: 1 }), custom('underMark', { k: 'depleted' })] },
        { op: 'grant', to: 'self', until: 'adventure', if: `!has(self, '${FX('shard')}')`, rule: FX('shard') },
      ] },
      // 11451: "After resolving the Check, roll 1d4."
      { op: 'table', die: 4, rows: [[1, 1, [{ op: 'wake', who: 'nearest', at: 'obj', maxLvl: 'max(1, apl / 2)', else: [
        { op: 'arrive', if: 'apl <= 2', key: 'geode', units: [{ m: 'mon.giant-centipede' }], at: 'obj', within: 3 },
        { op: 'arrive', if: 'apl >= 3', key: 'geode', units: [{ m: W }], at: 'obj', within: 3 },
      ] }]], [2, 4, []]] as never },
      { op: 'if', if: "scen('depleted')", then: [gone] },
    ] }],
    on: [{ at: 'battleEnd', do: [custom('sellShards')] }],
  },
  [FX('shard')]: {
    name: 'Luminous Shard',
    acts: [{ id: 'crush', name: 'Crush a Luminous Shard', cost: {}, harmful: false, if: "fn('umShards', self) > 0", do: [custom('crush'), { op: 'zone', at: 'sq:self', shape: { aura: 2 }, light: true, until: 'roundEnd', name: 'Luminous Shard' }] }],
  },
  [EGGS]: {
    name: 'Egg Sac',
    on: [
      { at: 'enters', who: 'any', within: 2, inside: true, if: "self.hero && !o('sprung') && strides()", do: [fact({ sprung: 1 }), lurk('apl <= 2', W, 'brood'), { op: 'arrive', if: 'apl >= 3', key: 'brood', units: [{ m: W, n: '1d2' }], at: 'self', within: 'adj' }] },
      { at: 'destroyed', do: [{ op: 'party', side: "fn('umBlowSide')", if: "fn('umBlowSide') >= 0", do: [{ op: 'claim', per: 'object', do: [coins(1)] }] }] },
    ],
    acts: [{ id: 'collect', name: 'Collect the Egg Sac', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'object', how: 'take', of: 'obj', to: 'self' }] }],
  },
  [FX('sacs')]: { name: 'Egg Sacs', on: [{ at: 'dropped', who: 'any', do: [custom('dropped')] }] },
  [SPRING]: {
    name: 'Bubbling Spring',
    acts: [{ id: 'drink', name: 'Drink from the Spring', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !fn('umDry')", caps: [{ n: 1, per: 'unit' }, { n: 4 }], do: [
      { op: 'tally', key: 'spring' }, { op: 'heal', to: 'self', roll: '1d6' }, { op: 'grant', to: 'self', until: 'adventure', rule: FX('vigour') },
      { op: 'grant', to: 'self', until: 'adventure', rule: FX('drunk') },
      // 11563-11564 (RC531): no more drinks than there are Heroes in play, at most 4, and the last one finds the Geode.
      { op: 'if', if: `tally('spring') == 4 || fn('umDry')`, then: [claim(SPRING, coins(2)), gone] },
    ] }],
  },
  // 11564 (RC531): "When no more drinks can be taken, the party that took the latest drink finds a Geode", also when a Hero leaving the battlefield is what ends them.
  [FX('spring-dry')]: {
    name: 'The Spring runs dry',
    on: [{ at: 'removed', who: 'any', if: "self.hero && objs('spring') > 0 && fn('umDry') && fn('umLastSide') >= 0", do: [custom('springDry')] }],
  },
  [FX('drunk')]: { name: 'Has drunk from the Spring' },
  [FX('vigour')]: { name: 'Vigour of the Spring', on: [{ at: 'actStart', once: 'next', do: [{ op: 'ap', to: 'self', n: 1, bonus: true }] }] },
  [FUNGUS]: {
    name: 'Cavern Fungus Grove',
    on: [
      // Run by `attuned` alone: the Reward.
      { at: 'battleStart', if: '0', do: [claim(FUNGUS, coins(2))] },
      zoneAt('grove', 'Fungus Grove', [
        // R-327: whoever is in the air passes above.
        ...(['enters', 'moveEnd', 'fell', 'actEnd'] as const).map((at) => ({ at, who: 'any' as const, if: `${UNATTUNED} && fn('treads', self, '${at}')`, do: FUNGAL })),
      ], { terrain: { tags: 'difficult' } }, [{ q: 'barred', type: 'hazard', if: UNATTUNED }]),
    ],
  },
  [FX('attuned')]: { name: 'Attuned to the Grove', mods: [{ q: 'check', v: '1d4', once: 'next', may: 'Add 1d4 (attuned to the Grove)' }] },
  [MINER]: {
    name: 'Lost Miner\'s Final Stand',
    on: [{ at: 'battleStart', if: '0', do: [done(MINER)] }],
    acts: [{ id: 'examine', name: 'Examine the Skeletal Remains', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [
      claim(MINER, coins(2)),
      { op: 'object', how: 'place', at: 'obj', key: 'journal', kind: 'journal', name: 'Journal', carry: true, x: { pass: 1, sec: `'${MINER}'` }, bear: FX('journal') },
      { op: 'object', how: 'take', of: 'obj:journal', to: 'self' }, gone,
    ] }],
  },
  [FX('journal')]: { name: 'Journal', acts: [{ id: 'read', name: 'Read the Journal', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && !scen('wall')", target: [{ t: 'square', range: 'global', los: false, if: "fn('umWall', $sq)", label: 'Before which wall is the Unstable Wall?' }], do: [custom('wallPick'), custom('unstable')] }] },
  [FX('unstable-wall')]: { name: 'Unstable Wall', on: [{ at: 'destroyed', do: [custom('wallFalls')] }] },
  [ECHO]: {
    name: 'Echoing Chasm of Nightmares',
    on: [
      // Run by `echo` alone: what answers the third echo.
      { at: 'battleStart', if: '0', do: [{ op: 'arrive', if: 'apl <= 2', key: 'nightmare', units: [{ m: W }], at: '$spot', within: 1.5, cv: true }, { op: 'arrive', if: 'apl >= 3', key: 'nightmare', units: [{ m: V }], at: '$spot', within: 1.5, cv: true }] },
      { at: 'resolved', who: 'any', if: "(atk.tag('explosion') || atk.tag('sound')) && fn('umEcho')", do: [{ op: 'check', who: 'self', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'self', c: 'frightened' }] }, custom('echo')] },
      { at: 'zeroAfter', who: 'any', if: "it.inGroup('nightmare') && fn('umBlowSide') >= 0", do: [{ op: 'party', side: "fn('umBlowSide')", do: [claim(ECHO, coins(5))] }] },
    ],
  },
  [KOBOLD]: {
    name: 'Kobold Scavenger Warren Exit',
    on: [
      { at: 'roundStart', if: 'round == 3', once: 'adventure', do: [{ op: 'arrive', key: 'scavengers', units: [{ m: 'mon.kobold', n: '1d3+1' }], at: 'obj:tunnel', within: 1.5, rule: FX('scavenger') }, custom('underMark', { k: 'scavengers' })] },
      { at: 'zeroAfter', who: 'any', if: "it.inGroup('scavengers')", do: [custom('koboldDown')] },
      { at: 'dropped', who: 'any', do: [custom('dropped')] },
      { at: 'battleEnd', do: [custom('koboldPay')] },
    ],
  },
  [FX('scavenger')]: {
    name: 'Scavenger',
    mods: [{ q: 'noAiSteps' }],
    on: [{ at: 'actStart', do: [
      { op: 'if', if: "fn('umCarrying')", then: [{ op: 'approach', to: 'obj:tunnel', within: 1.5 }, custom('escape')], else: [custom('goal'), { op: 'approach', if: "n('found') > 0", to: '$goal', within: 1.5 }, custom('grab')] },
      { op: 'strike', if: 'self.engaged', able: true },
      { op: 'endAct', who: 'self' },
    ] }],
  },
  [LOG]: {
    name: 'Swinging Log',
    // R-331: the wire is a hazard until the log has swung.
    mods: [{ q: 'barred', type: 'hazard', if: "!scen('wireDone')", cells: "fn('umWireAt')" }],
    on: [
      // Run by `logCross` and `logFail` alone.
      { at: 'battleStart', if: '0', do: [{ op: 'check', who: '$line', ab: 'DEX', against: 'prone', as: 'ok' }, { op: 'damage', to: '$okFailed', roll: '2d6', type: 'blunt', sep: false }, { op: 'cond', to: '$okFailed', c: 'prone' }] },
      { at: 'moveStep', who: 'any', if: "e('kind') != 'fly' && fn('umWire')", do: [custom('logCross')] },
      // "Crosses": whoever is pushed over it crosses it too.
      { at: 'forcedEnd', who: 'any', if: "fn('umWire')", do: [custom('logCross')] },
    ],
    acts: [{ id: 'secure', name: 'Secure the Tension Wire', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !scen('wireDone')", do: [{ op: 'check', who: 'self', ab: 'DEX',
      pass: [custom('underMark', { k: 'wireDone' }), claim(LOG, coins(3)), gone],
      fail: [custom('logFail')] }] }],
  },
  [COINS]: {
    name: 'Predator\'s "Treasure" Lure',
    on: [{ at: 'zeroAfter', who: 'any', if: "it.inGroup('lure')", do: [{ op: 'object', how: 'place', at: 'sq:it', key: 'lair', kind: 'chest', name: 'Treasure Chest', rule: 'core.chest', x: { n: 1, sec: `'${COINS}'` } }, done(COINS)] }],
    acts: [{ id: 'take', name: 'Take the Coins', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero', do: [
      gone,
      lurk('apl <= 2', W, 'lure'), lurk('apl >= 3 && apl <= 4', V, 'lure'), lurk('apl >= 5', 'mon.cryptstrangler', 'lure'),
      { op: 'if', if: "apl >= 5 && n('arrived') > 0", then: [{ op: 'check', who: 'self', ab: 'STR', terrain: false, against: 'immobilized move', fail: [{ op: 'pull', to: 'self', d: '12', from: '$arrived' }, { op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' }, { op: 'grant', to: 'self', until: 'adventure', rule: FX('strangled') }] }] },
    ] }],
  },
  [FX('strangled')]: {
    name: 'Strangled',
    on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: FX('strangled') }] }],
    acts: [{ id: 'escape', name: 'Escape the Cryptstrangler', cost: { ap: 1 }, harmful: false, if: 'self.immobilized', do: [{ op: 'check', who: 'self', ab: ['STR', 'DEX'], against: 'escape', pass: [{ op: 'uncond', to: 'self', c: 'immobilized' }] }] }],
  },
  [SULPHUR]: {
    name: 'Sulphur Pool and Geyser',
    on: [
      zoneAt('pool', 'Sulphur Pool', [{ at: 'actEnd', who: 'any', if: "treads(self, 'actEnd')", do: [{ op: 'damage', to: 'self', roll: '1', type: 'acid' }] }]),
      { at: 'monsterPhaseStart', if: "!scen('vented')", do: [{ op: 'table', die: 6, rows: [[1, 2, [custom('geyser'),
        { op: 'area', at: '$vent', shape: { line: [3, 1] }, dir: 'random', tags: [] },
        { op: 'check', who: 'area', ab: 'DEX', against: 'move', as: 'ok' }, { op: 'damage', to: '$okFailed', roll: '1d8', type: 'fire', sep: false }, { op: 'push', to: '$okFailed', d: 1, from: '$vent' }]], [3, 6, []]] }] },
    ],
    acts: [{ id: 'cap', name: 'Cap the vent', cost: { ap: 2 }, interact: true, harmful: false, if: "self.contests && !scen('vented')", do: [{ op: 'check', who: 'self', ab: 'STR', pass: [custom('underMark', { k: 'vented' }), claim(SULPHUR, coins(4))] }] }],
  },
  [GLOW]: {
    name: 'Predator\'s Glowing Lure',
    on: [
      { at: 'zeroAfter', who: 'any', if: "it.inGroup('lurker') && fn('umBlowSide') >= 0", do: [{ op: 'party', side: "fn('umBlowSide')", do: [claim(GLOW, coins(5))] }] },
    ],
    acts: [{ id: 'touch', name: 'Reach for the Lure', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && !o('sprung')", do: [fact({ sprung: 1 }), gone, ...WIDOW_OR_VRYMK('lurker')] }],
  },
  [FX('lure')]: { name: 'Glowing Lure', on: [{ at: 'enters', who: 'any', within: 1, inside: true, if: "self.hero && !o('sprung') && strides()", do: [fact({ sprung: 1 }), gone, ...WIDOW_OR_VRYMK('lurker')] }] },
  [ELF]: {
    name: 'Deep Elf Ritual Remnants',
    acts: [{ id: 'examine', name: 'Examine the ritual remnants', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'check', who: 'self', ab: 'INT',
      pass: [claim(ELF, { op: 'grant', to: 'party', until: 'adventure', rule: FX('shadow') }, coins(1)), gone],
      fail: [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('unnerved') }] }] }],
  },
  [FX('unnerved')]: { name: 'Unnerved by the Ritual', mods: [{ q: 'checkDis', type: 'SPI', once: 'next', if: "resists('frightened')" }] },
  [FX('shadow')]: {
    name: 'Knowledge of Shadow Magic',
    on: [{ at: 'castDeclared', once: 'next', if: "self.hero && fn('umShadow')", do: [{ op: 'choose', title: 'Knowledge of Shadow Magic', opts: [
      { label: 'An additional 1d4 damage', do: [{ op: 'grant', to: 'self', until: 'source', rule: FX('shadow-bite') }] },
      { label: 'It lasts until the end of the next round', do: [{ op: 'grant', to: 'self', until: 'source', rule: FX('shadow-long') }] },
    ] }] }],
  },
  [FX('shadow-bite')]: { name: 'Shadow Magic', mods: [{ q: 'dmg', v: '1d4', once: 'source', if: 'atk.power' }] },
  [FX('shadow-long')]: { name: 'Lingering Shadow', on: [{ at: 'castDone', once: 'next', do: [custom('linger')] }] }, // It ends with that Power. A Sorcery works although its Check fails, and then castDone comes all the same.
  [GUANO]: {
    name: 'Unstable Guano Platform',
    // 11521: it falls under the second combatant.
    mods: [{ q: 'barred', type: 'hazard', if: "!scen('platformDown') && fn('umLoaded')", cells: "fn('umCells', 'platform')" }],
    on: [
      // Run by `platform` for each who stood on it.
      { at: 'battleStart', if: '0', do: [{ op: 'cond', to: 'self', c: 'prone' }] },
      { at: 'moveStep', who: 'any', if: "e('kind') != 'fly' && fn('umOn', self, 'platform')", do: [custom('platform')] },
      // R-327: a flight stands on it where it lands.
      { at: 'moveEnd', who: 'any', if: "e('kind') == 'fly' && fn('umOn', self, 'platform')", do: [custom('platform')] },
      { at: 'forcedEnd', who: 'any', if: "fn('umOn', self, 'platform')", do: [custom('platform')] },
      { at: 'teleported', who: 'any', if: "fn('umOn', self, 'platform')", do: [custom('platform')] },
      { at: 'placed', who: 'any', if: "fn('umOn', self, 'platform')", do: [custom('platform')] },
      { at: 'resolved', who: 'any', if: "atk.tag('explosion') && fn('umPlatform')", do: [custom('blast'), custom('platform')] },
    ],
  },
  [WARNING]: {
    name: 'Chasm Echoes of Warning',
    acts: [{ id: 'shout', name: 'Shout into the chasm', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', caps: [{ n: 1 }], do: [custom('shout'), custom('underMark', { k: 'shouted' }), claim(WARNING, coins(1))] }],
  },
  [LODE]: {
    name: 'Lodestone Anomaly',
    mods: [{ q: 'barred', type: 'hazard', cells: "fn('umHolds', 0)" }, { q: 'barred', type: 'hazard', air: true, cells: "fn('umHolds', 1)" }],
    on: [
      // Run by `hold` alone: whoever is no Monster, and a Monster.
      { at: 'battleStart', if: '0', do: [
        { op: 'if', if: '!self.monster', then: [{ op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' }, custom('held'), { op: 'grant', to: 'self', until: 'adventure', if: 'self.immobilized', rule: FX('lodged') }] },
        { op: 'if', if: 'self.monster', then: [{ op: 'cond', to: 'self', c: 'immobilized', until: 'nextActEnd' }, custom('held')] },
      ] },
    ],
  },
  [FX('lodestone')]: {
    name: 'Lodestone',
    on: [
      { at: 'roundStart', who: 'any', within: 4, if: "!scen('lodeCore') && !self.thing && fn('umField', self)", do: [{ op: 'pull', to: 'self', d: 1, from: 'obj' }] },
      { at: 'moveStep', who: 'any', within: 1.5, if: "!scen('lodeCore') && fn('umComes')", do: [custom('hold')] },
      // A flight comes down beside it, and a fall ends there.
      { at: 'moveEnd', who: 'any', within: 1.5, if: "!scen('lodeCore') && e('kind') == 'fly' && fn('umComes')", do: [custom('hold')] },
      { at: 'fell', who: 'any', within: 1.5, if: "!scen('lodeCore') && fn('umComes')", do: [custom('hold')] },
      { at: 'forcedEnd', who: 'any', within: 1.5, if: "!scen('lodeCore') && fn('umComes')", do: [custom('hold')] },
      { at: 'teleported', who: 'any', within: 1.5, if: "!scen('lodeCore') && fn('umComes')", do: [custom('hold')] },
      // Someone who is put there, or who grows until they are beside it.
      { at: 'placed', who: 'any', within: 1.5, if: "!scen('lodeCore') && fn('umBeside', self)", do: [custom('hold')] },
      { at: 'resized', who: 'any', within: 1.5, if: "!scen('lodeCore') && fn('umGrows')", do: [custom('hold')] },
      // Another Source held them when they came: once that is over, the field takes hold.
      { at: 'condEnded', who: 'any', within: 1.5, if: "cname == 'immobilized' && !scen('lodeCore') && fn('umWaits') && fn('umBeside', self)", do: [custom('hold')] },
    ],
    acts: [{ id: 'pry', name: 'Pry loose the magnetic core', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'check', who: 'self', ab: 'STR', pass: [
      custom('core'),
      { op: 'object', how: 'place', at: 'sq:self', key: 'core', kind: 'objective', name: 'Lodestone Core', carry: true, cv: '4 * coin', x: { sec: `'${LODE}'` } },
      { op: 'object', how: 'take', of: 'obj:core', to: 'self' }, done(LODE), gone,
    ] }] }],
  },
  [FX('lodged')]: {
    name: 'Held by the Lodestone',
    on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: FX('lodged') }] }],
    acts: [{ id: 'wrench', name: 'Wrench yourself free', cost: { ap: 1 }, harmful: false, if: 'self.immobilized', do: [{ op: 'uncond', to: 'self', c: 'immobilized' }] }],
  },
  [EMBER]: {
    name: 'Dormant Ember Guardians',
    // 11537: they wake "only as described below".
    mods: [{ q: 'noWake', if: `self.inGroup('${EMBER}') && !scen('emberWoke')` }],
    on: [
      // Run by `disturb` alone.
      { at: 'battleStart', if: '0', do: [{ op: 'wake', who: `group:${EMBER}` }, { op: 'each', of: 'monsters()', do: [{ op: 'grant', to: 'tgt', if: `tgt.inGroup('${EMBER}')`, until: 'adventure', v: { t: 'self.id' }, rule: FX('disturbed') }] }] },
      // Run by `quake` alone.
      { at: 'battleStart', if: '0', do: [{ op: 'wake', who: `group:${EMBER}` }] },
      { at: 'battleStart', do: [custom('emberSeen')] },
      { at: 'resolved', who: 'any', if: "(atk.tag('explosion') || atk.tag('stone') || atk.tag('tremor')) && fn('umStone')", do: [custom('disturb')] },
      { at: 'resolved', who: 'any', if: "fn('umBroke')", do: [custom('disturb')] },
      // A collapse that is nobody's doing, such as the scenario's own Quake: seen at the next of these moments. Nobody becomes their target.
      ...(['resolved', 'roundEnd', 'roundStart', 'monsterPhaseStart', 'monsterPhaseEnd', 'actStart', 'actEnd'] as const).map((at) => ({ at, ...(at.startsWith('act') || at === 'resolved' ? { who: 'any' as const } : {}), if: "fn('umQuake')", do: [custom('quake')] })),
      { at: 'zeroAfter', who: 'any', if: `it.inGroup('${EMBER}') && fn('umGuardiansDown', it) && fn('umBlowSide') >= 0`, do: [{ op: 'party', side: "fn('umBlowSide')", do: [claim(EMBER, coins(5))] }] },
    ],
    acts: [{ id: 'awaken', name: 'Awaken the Guardians', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && !scen('emberWoke')", do: [custom('disturb')] }],
  },
  [FX('disturbed')]: { name: 'Disturbed', mods: [{ q: 'priority', v: 9, if: "same(tgt, v('t'))" }] },
  [FLOOD]: {
    name: 'Flooded Section',
    mods: [{ q: 'barred', type: 'hazard', if: 'self.hero', cells: "fn('umCells', 'flood')" }],
    on: [
      // Run by `tunIn` and `tunOut`.
      { at: 'battleStart', if: '0', do: [{ op: 'check', who: 'self', ab: 'STR', against: 'move', fail: [custom('tunFail'), { op: 'table', die: 4, rows: [1, 2, 3, 4].map((n) => [n, n, [{ op: 'pull', to: 'self', d: n, from: '$haz' }]]) as never }] }] },
      { at: 'battleStart', if: '0', do: [claim(FLOOD, coins(3))] },
      { at: 'moveStep', who: 'any', if: "self.hero && e('kind') != 'fly' && fn('umIn')", do: [custom('tunIn')] },
      { at: 'moveStep', who: 'any', if: "self.hero && fn('umOut')", do: [custom('tunOut')] },
      { at: 'forcedEnd', who: 'any', if: "self.hero && self.hp > 0 && fn('umIn') && !fn('umAloft')", do: [custom('tunIn'), { op: 'if', if: "fn('umOut')", then: [custom('tunOut')] }, custom('tunStop')] },
      { at: 'moveEnd', who: 'any', if: 'self.hero', do: [custom('tunStop')] },
      { at: 'forcedEnd', who: 'any', if: "self.hero && fn('umOut') && !fn('umIn')", do: [custom('tunOut')] },
    ],
  },
  [PROPHECY]: {
    name: 'Geode of Minor Prophecy',
    acts: [{ id: 'divine', name: 'Divine the Geode', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'check', who: 'self', ab: 'INT',
      pass: [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('boon') }, claim(PROPHECY, coins(1)), gone] }] }],
  },
  [FX('boon')]: { name: 'Prophetic Boon', mods: [{ q: 'checkAdv', once: 'next', may: 'Spend the Prophetic Boon: Advantage', if: "kind == 'interact' && e('primary')" }] },
  [RUMBLE]: {
    name: 'Rumbling Forewarning of Collapse',
    on: [
      // Run by `rumblePick` with the sensing Hero, and by `rumbleFall`.
      { at: 'battleStart', if: '0', do: [{ op: 'pickSquare', from: { t: 'square', range: 'global', los: false, if: "fn('umCeiling', $sq)" }, as: 'spot', title: 'Where will the ceiling fall?' }, custom('rumbleMark'),
        // "Marks it": everybody sees where.
        { op: 'zone', at: 'map', where: "fn('umSquare', $sq, 'fall')", name: 'Marked ceiling', until: 'nextRoundEnd' }] },
      { at: 'battleStart', if: '0', do: [{ op: 'check', who: '$under', ab: 'DEX', as: 'ok' }, { op: 'damage', to: '$okFailed', roll: '1d10', type: 'blunt', sep: false }] },
      { at: 'roundEnd', if: 'round == 2', once: 'adventure', do: [custom('rumbleStart'), { op: 'each', of: 'heroes()', do: [{ op: 'check', who: 'tgt', ab: 'SPI', terrain: false }] }, custom('rumblePick')] },
      { at: 'checkPassed', who: 'any', if: "self.hero && fn('umRumbling')", do: [custom('rumbleNote')] },
      { at: 'monsterPhaseStart', if: 'round == 3', do: [custom('rumbleFall')] },
    ],
  },
};
/** 11555: a 2" x 2" area at least 3" from every deployment zone. */
FNS!.umCeiling = (c: ECtx, q: number) => {
  const s = c.s, l = block(s, sqOf(q), 2, 2), zones = Object.entries(s.map.zones).filter(([k]) => /^[A-Z]$/.test(k)).flatMap(([, z]) => z);
  return l && !l.some((p) => zones.some((z) => distHalf(s.map.w, p, 1, z, 1) < 6)) ? 1 : 0;
};
FNS!.umRumbling = (c: ECtx) => (scen(c.s).rumbling && String(c.e?.ent ?? RUMBLE) === RUMBLE ? 1 : 0);

/* ----------------------------------------------------------- the objectives */

const acts = (id: string, ...l: string[]): string[] => l.map((a) => `${id}#act.${a}`);
type Place = NonNullable<SecondaryDef['place']>;
/** What the rival wants: what of this objective can still be used, broken, or carried off. */
const goals = (id: string, n: number) => (j: J, side: number): Goal[] => j.s.objs.filter((o) => o.x?.sec === id && !o.gone).flatMap((o): Goal[] => {
  if (o.held >= 0) { const b = j.s.units[o.held]; return !o.cv ? [] : b.side === side ? [{ k: 'exit', who: b.id, worth: o.cv }] : [{ k: 'deny', obj: o.id, u: b.id, worth: o.cv }]; }
  if (o.acts?.length) return [o.x?.carry && o.cv ? { k: 'carry', obj: o.id, worth: o.cv } : { k: 'use', obj: o.id, worth: n * j.coin }];
  return o.body?.length ? [{ k: 'kill', u: o.body[0], worth: n * j.coin }] : [];
});
/** Those still up of the Monsters that an objective brought in under this key. */
const sent = (j: J, key: string) => j.s.units.filter((u) => u.at === 'in' && u.hp > 0 && u.kind === 'monster' && j.s.groups[u.group - 1]?.x?.sent === key);
const marker = (id: string, key: string, name: string, spot: SpotSpec, does: string[], kind = 'marker', more: Record<string, unknown> = {}): Place => [{ key, what: name, spot, obj: { kind, name, acts: acts(id, ...does), ...more } }];
/** A marker that needs a rectangle of ground: `sizes` from the printed one down. */
const bareSpot = (key: string, what: string, sizes: [number, number][], solid?: (s: State, l: Sq[]) => Sq[], fit?: (s: State, l: Sq[]) => boolean): Place => [{ key, what, spot: { lays: (s) => rooms(s, sizes, solid, fit), ...(solid ? { solid: (s: State, _: Sq, l: Sq[]) => solid(s, l) } : {}) } }];
/** The ground of a marker: what it was to cover when it was put there, or in a battle that an older version kept, the room at its square or nearest to it. */
const ground = (a: Setup, lies: Record<string, Sq[]> | undefined, key: string, q: Sq, sizes: [number, number][], solid?: (s: State, l: Sq[]) => Sq[]): Sq[] => {
  if ((lies?.[key]?.length ?? 0) > 1) return lies![key];
  const m = rooms(a.s, sizes, solid), near = [...m.keys()].sort((x, y) => distHalf(a.s.map.w, x, 1, q, 1) - distHalf(a.s.map.w, y, 1, q, 1) || x - y)[0];
  return m.get(q) ?? m.get(near) ?? [q];
};
const gap = (s: State, l: Sq[]): Sq[] => { const b = planks(s, l); return l.filter((q) => !b.includes(q)); };
/** 11447: one can step onto the bridge from both sides, at these squares. */
const landings = (s: State, l: Sq[]): Sq[] => { const b = planks(s, l), d = turned(s, l) ? s.map.w : 1; return [b[0] - d, b[b.length - 1] + d].filter((q) => q >= 0 && q < s.map.w * s.map.h); };
const landed = (s: State, l: Sq[]): boolean => { const b = planks(s, l), [d] = turned(s, l) ? [s.map.w] : [1], g = G2(s), full = occupied(s); return [b[0] - d, b[b.length - 1] + d].every((q) => { const [x, y] = xy(s, q), [i, j] = xy(s, b[0]); return q >= 0 && q < g.n && (d === 1 ? y === j : x === i) && g.type[q] <= 1 && !full.has(q); }); };
const pit = (_: State, l: Sq[]): Sq[] => l;
const put = (a: Setup, id: string, key: string, kind: string, name: string, l: Sq[], more: Record<string, unknown> = {}): Obj => {
  const o = a.add({ at: l[0], key, kind, name, ...more, x: { sec: id, ...(more.x as object) } } as never) as unknown as Obj;
  const real = a.s.objs.find((x) => x.key === key) ?? o;
  if (l.length > 1) real.cells = [...l];
  moved(a.s); touch(a.s);
  return real;
};

const BRIDGE_ROOM: [number, number][] = [[3, 5], [3, 3]], ABYSS: [number, number][] = [[3, 6], [3, 4], [2, 3]], ECHOES: [number, number][] = [[2, 4], [2, 2]], GROVE: [number, number][] = [[4, 4], [3, 3]], DECK: [number, number][] = [[3, 3], [2, 2]], SMALL: [number, number][] = [[2, 2]];

const secondaries: SecondaryDef[] = [
  { id: BRIDGE, rules: [BRIDGE], place: bareSpot('span', 'the chasm with its Rock Bridge', BRIDGE_ROOM, gap, landed).map((x) => ({ ...x, spot: { ...x.spot, free: landings } })),
    prepare: (a, sq, lies) => {
      // 11445: a chasm 3" wide, and a bridge 1" wide over the middle of it.
      const l = ground(a, lies, 'span', sq.span, BRIDGE_ROOM, gap), down = turned(a.s, l), bridge = planks(a.s, l), at = bridge.map((q) => xy(a.s, q)[down ? 1 : 0]);
      chasm(a.g, l.filter((q) => !bridge.includes(q)), 'Chasm');
      lay(a.g, bridge, 'Rock Bridge', { addTags: TAG.bridge });
      a.s.scen.span = [Math.min(...at), Math.max(...at)] as never;
      if (down) a.s.scen.spanDown = 1 as never;
      const o = put(a, BRIDGE, 'bridge', 'bridge', 'Rock Bridge', bridge, { rule: FX('bridge'), x: { pass: true } });
      embody(a.g, o, 15, 1);
    }, goals: goals(BRIDGE, 2) },
  { id: GEODE, rules: [GEODE], place: marker(GEODE, 'geode', 'the Geode', { by: 'wall' }, ['crack']), reserve: 1, goals: goals(GEODE, 1) },
  { id: EGGS, rules: [FX('sacs')], place: bareSpot('ledge', 'the high ledge with its Egg Sacs', SMALL, pit),
    prepare: (a, sq, lies) => {
      const l = ground(a, lies, 'ledge', sq.ledge, SMALL);
      lay(a.g, l, 'High ledge', { elev: 2, addTags: TAG.climbable });
      const n = Math.min(l.length, a.roll('1d2', 'how many Egg Sacs'));
      for (let i = 0; i < n; i++) {
        const o = put(a, EGGS, `sac${i + 1}`, 'egg', 'Egg Sac', [l[i]], { rule: EGGS, carry: `${EGGS}#act.collect`, cv: '2 * coin' });
        embody(a.g, o, 1, 0);
      }
    }, reserve: 1, goals: goals(EGGS, 1) },
  { id: SPRING, rules: [FX('spring-dry')], place: marker(SPRING, 'spring', 'the Bubbling Spring', { on: 'open' }, ['drink']), goals: goals(SPRING, 1) },
  { id: FUNGUS, rules: [FUNGUS], place: bareSpot('grove', 'the Fungus Grove', GROVE), prepare: (a, sq, lies) => { a.s.scen.grove = ground(a, lies, 'grove', sq.grove, GROVE) as never; },
    // 11468: two of one party, and the first party only.
    goals: (j, side) => { const got = (scen(j.s).attuned ?? []) as number[], n = (x: number) => got.filter((i) => j.s.units[i].side === x).length, l = scen(j.s).grove as number[] | undefined; return !l?.length || n(0) >= 2 || n(1) >= 2 || j.heroes(side).length < 2 ? [] : j.heroes(side).filter((h) => h.at === 'in' && !got.includes(h.id)).slice(0, 2 - n(side)).map((h) => ({ k: 'hold' as const, sq: l[0], who: h.id, worth: j.coin })); } },
  { id: MINER, rules: [], place: marker(MINER, 'remains', 'the Skeletal Remains', { by: 'wall' }, ['examine']), goals: goals(MINER, 2) },
  { id: ECHO, rules: [ECHO], place: bareSpot('abyss', 'the large chasm', ABYSS, pit),
    prepare: (a, sq, lies) => { const l = ground(a, lies, 'abyss', sq.abyss, ABYSS, pit); chasm(a.g, l, 'Chasm'); put(a, ECHO, 'chasm', 'chasm', 'Echoing Chasm of Nightmares', l); }, reserve: 1, goals: (j) => sent(j, 'nightmare').map((u) => ({ k: 'kill' as const, u: u.id, worth: 5 * j.coin })) },
  { id: KOBOLD, rules: [KOBOLD], place: [{ key: 'tunnel', what: 'the Tunnel Exit', spot: { max: [['edge', 0]], min: [['zone', 6]] }, obj: { kind: 'exit', name: 'Tunnel Exit', x: { pass: true } } }], reserve: 1,
    // 11483: the loot that one carries decides the Reward, and the count of the defeated who gets it.
    goals: (j) => sent(j, 'scavengers').map((u) => ({ k: 'kill' as const, u: u.id, worth: (u.carry.length ? 2 : 0.5) * j.coin })),
    late: (j, winner) => { const n = (j.s.scen.slew ?? [0, 0]) as number[]; return !!j.s.scen.scavengers && !j.s.scen.koboldGot && n[winner] > 0 && n[winner] >= n[1 - winner]; } },
  { id: LOG, rules: [LOG], place: [{ key: 'gap', what: 'the Tension Wire', spot: { min: [['zone', 4]], test: (s, q) => !!choke(s, q), covers: choke } }],
    prepare: (a, sq) => { const l = choke(a.s, sq.gap) ?? [sq.gap]; put(a, LOG, 'wire', 'wire', 'Tension Wire', l, { acts: acts(LOG, 'secure'), tags: ['trap', 'mechanical'], x: { pass: true } }); }, goals: goals(LOG, 3) },
  { id: COINS, rules: [COINS], place: bareSpot('ledge', 'the ledge with a Coin Pile', SMALL, pit),
    prepare: (a, sq, lies) => { const l = ground(a, lies, 'ledge', sq.ledge, SMALL); lay(a.g, l, 'Ledge', { elev: 2, addTags: TAG.climbable }); put(a, COINS, 'coins', 'coins', 'Coin Pile', [l[0]], { acts: acts(COINS, 'take') }); }, reserve: 1, goals: goals(COINS, 1) },
  { id: SULPHUR, rules: [SULPHUR], place: bareSpot('basin', 'the Sulphur Pool', SMALL),
    prepare: (a, sq, lies) => { const l = ground(a, lies, 'basin', sq.basin, SMALL); a.s.scen.pool = l as never; put(a, SULPHUR, 'vent', 'vent', 'Geyser Vent', [a.rd(l, 'where the Geyser Vent is')], { acts: acts(SULPHUR, 'cap'), x: { pass: true } }); }, goals: (j, side) => (j.s.scen.vented ? [] : goals(SULPHUR, 4)(j, side)) },
  { id: GLOW, rules: [GLOW], place: [{ key: 'glow', what: 'the Glowing Lure', spot: { min: [['zone', 4]], test: (s, q) => wet(s, q) || (!Array.from({ length: s.map.w * s.map.h }, (_, i) => i).some((c) => wet(s, c)) && !!block(s, q, 2, 2)?.every((c) => { const [x, y] = xy(s, c); return bare(s, c) && Math.min(x, y, s.map.w - 1 - x, s.map.h - 1 - y) >= 3; })), covers: (s, q) => (wet(s, q) ? [q] : block(s, q, 2, 2)) }, obj: { kind: 'lure', name: 'Glowing Lure', acts: acts(GLOW, 'touch'), rule: FX('lure'), light: 1 } }],
    // 11508: where the cavern has no water, the dark pool comes with the Lure.
    prepare: (a, sq) => { if (wet(a.s, sq.glow)) return; const [x, y] = xy(a.s, sq.glow), l = [[0, 0], [1, 0], [0, 1], [1, 1]].filter(([i, j]) => inside(a.s, x + i, y + j) && G2(a.s).type[(y + j) * a.s.map.w + x + i] === 0).map(([i, j]) => (y + j) * a.s.map.w + x + i); lay(a.g, l, 'Dark pool', { addTags: TAG.shallow }); }, reserve: 1, goals: goals(GLOW, 5) },
  { id: ELF, place: marker(ELF, 'alcove', 'the candles and the Obsidian Knife', { by: 'wall' }, ['examine']), goals: goals(ELF, 1) },
  { id: GUANO, rules: [GUANO], place: bareSpot('deck', 'the platform', DECK),
    prepare: (a, sq, lies) => { const l = ground(a, lies, 'deck', sq.deck, DECK); a.s.scen.platform = l as never; lay(a.g, l, 'Unstable Guano Platform', {}); }, goals: () => [] as Goal[] },
  { id: WARNING, place: bareSpot('abyss', 'the Echoing chasm', ECHOES, pit),
    prepare: (a, sq, lies) => { const l = ground(a, lies, 'abyss', sq.abyss, ECHOES, pit); chasm(a.g, l, 'Chasm'); put(a, WARNING, 'echo', 'chasm', 'Echoing chasm', l, { acts: acts(WARNING, 'shout') }); }, goals: (j, side) => (j.s.scen.shouted ? [] : goals(WARNING, 1)(j, side)) },
  { id: LODE, rules: [LODE], place: [{ key: 'lodestone', what: 'the Lodestone', spot: { min: [['zone', 4]] }, obj: { kind: 'lodestone', name: 'Lodestone', rule: FX('lodestone'), acts: [`${FX('lodestone')}#act.pry`] } }], goals: goals(LODE, 4) },
  { id: EMBER, rules: [EMBER], place: [
    { key: 'formation', what: 'the rock formation', spot: { min: [['zone', 6]] }, obj: { kind: 'formation', name: 'Humanoid rock formation', acts: acts(EMBER, 'awaken') } },
    { key: 'guardians', what: 'the Guardians', spot: { max: [['formation', 1]] }, group: { name: EMBER, awake: false, units: [{ m: 'mon.troglodyte', n: 'apl <= 2' }, { m: 'mon.troglodyte', n: '2 * (apl >= 3 && apl <= 4)' }, { m: 'mon.vault-ooze', n: 'apl >= 5' }] } }],
    goals: (j) => (!j.s.scen.emberWoke ? j.s.objs.filter((o) => o.key === 'formation').map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin }))
      : j.s.units.filter((u) => u.at === 'in' && u.kind === 'monster' && j.s.groups[u.group - 1]?.x?.sec === EMBER).map((u) => ({ k: 'kill' as const, u: u.id, worth: 5 * j.coin }))) },
  { id: FLOOD, rules: [FLOOD], place: [{ key: 'section', what: 'the flooded tunnel', spot: { lays: tunnels, solid: (s, q) => (plainTunnel(s, q) ?? anyTunnel(s, q))?.walls ?? [] } }],
    // 11543: a tunnel has walls on both sides, so that one goes through it from end to end.
    prepare: (a, sq) => {
      const s = a.s, l = plainTunnel(s, sq.section) ?? anyTunnel(s, sq.section) ?? narrows(s, sq.section) ?? { cells: [sq.section], walls: [], ends: [], down: false };
      s.scen.flood = l.cells as never;
      if (l.down) s.scen.floodDown = 1 as never;
      if (l.walls.length) lay(a.g, l.walls, 'Tunnel wall', { type: 3 });
      lay(a.g, l.cells, 'Flooded tunnel', { addTags: TAG.difficult });
    }, goals: () => [] as Goal[] },
  { id: PROPHECY, place: marker(PROPHECY, 'prophecy', 'the Geode', { on: 'open' }, ['divine']), goals: goals(PROPHECY, 1) },
  { id: RUMBLE, rules: [RUMBLE], goals: () => [] as Goal[] },
];
const wet = (s: State, q: Sq): boolean => (G2(s).tags[q] & (TAG.shallow | TAG.deep)) !== 0 && G2(s).type[q] <= 1;
/** A gap of one to three squares between two walls, through which one walks from north to south or from west to east. */
function choke(s: State, q: Sq): Sq[] | null {
  const g = G2(s), [x, y] = xy(s, q), solid = (i: number, j: number): boolean => !inside(s, i, j) || g.type[j * s.map.w + i] >= 2;
  for (const [ax, ay] of [[1, 0], [0, 1]]) {
    if (!solid(x - ax, y - ay)) continue;
    const l: Sq[] = [];
    let i = x, j = y;
    while (!solid(i, j) && l.length < 4) { l.push(j * s.map.w + i); i += ax; j += ay; }
    if (l.length <= 3 && l.length && l.every((c) => bare(s, c))) return l;
  }
  return null;
}

export default {
  batch: 'sec-undermarches',
  source: '11442-11556',
  secondaries,
  specs,
  ops: OPS,
  fns: FNS,
  numbers: {
    [FX('lure')]: 'within 1.5 is "adjacent", with the diagonal squares (469).',
    [KOBOLD]: 'within 1.5 is "adjacent", with the diagonal squares (469): within 1" of the Tunnel Exit.',
    [EGGS]: 'within 1.5 is "adjacent", with the diagonal squares (469).',
    [ECHO]: 'within 1.5 is "adjacent": the nearest legal space on the edge.',
    [COINS]: 'within 1.5 is "adjacent" (469). The pull of 12 reaches contact from anywhere.',
    [GLOW]: 'within 1.5 is "adjacent", with the diagonal squares (469).',
    [FX('lodestone')]: 'within 1.5 is "adjacent", with the diagonal squares (469). `umBeside` asks for the height (961).',
    [FX('journal')]: 'Line 11474.',
    [FX('scavenger')]: '"In contact" is adjacent (469): within 1.5.',
    [FX('unstable-wall')]: 'Line 11474.',
    [FX('disturbed')]: 'A priority above every other, so that the one who disturbed them is the Primary Target.',
    [FX('shard')]: 'Line 11452: Aura 2".',
  },
} satisfies ScenarioFile;
