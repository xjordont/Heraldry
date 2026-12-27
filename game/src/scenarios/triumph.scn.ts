// The Triumph Finale as a battle (11.5.4): its ground, its Boss, the support Monster Group, the Triumph Minions, and the ten objectives.
// The campaign settles what is rolled before the battle and hands it over as variants: `ground:scn.mire-1`, and `boss:mon.the-last-colossus`.
import './index.ts';
import { actor, blank, enlist } from '../engine/actors.ts';
import { party, putAt } from '../engine/battle.ts';
import { C } from '../engine/content.ts';
import { OPS, take, type G, type Handler } from '../engine/core.ts';
import { D } from '../engine/data.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { areaCells, canPlace, cellsOf, distHalf, nearestPlaces, stepHalf } from '../engine/geom.ts';
import { leave } from '../engine/hp.ts';
import { moverOf, speedOf } from '../engine/move.ts';
import { did, objsOf } from '../engine/object.ts';
import { clipPath, pathTo, reach } from '../engine/path.ts';
import { moved, touch } from '../engine/query.ts';
import { group, stand } from '../engine/setup.ts';
import { G2, inZone, occ, on } from '../engine/space.ts';
import { SETUP } from '../engine/start.ts';
import { TAG, type Json, type MapData, type Obj, type RuleSpec, type SizeCode, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import { heal } from '../engine/unit.ts';
import { sees } from '../monsters/sight.ts';
import { generating } from '../setup/mapgen.ts';
import { flood, standMap } from '../setup/terrain.ts';
import { layGroup, reinforce } from './arrivals.ts';
import { T } from './data.ts';
import { finishWith, half, J, verdict } from './judge.ts';
import { addObj, lies, obj, removeObj } from './objects.ts';
import { column, packName, roleOf, rollPack } from './random.ts';
import { DEF } from './registry.ts';
import type { Setup } from './setup.ts';
import type { ObjDef, ScenarioDef, ScenarioFile } from './types.ts';

/** 15852 to 15857: the Monster types of the Triumph Minions, in the order of the roll. */
export const MINIONS: Record<string, string[]> = {
  greenmark: ['goblin', 'beastman', 'briarling'],
  ashlands: ['undead-warrior', 'ghoul', 'possessed-corpse'],
  undermarches: ['kobold', 'cave-goblin', 'giant-bat'],
  'pale-city': ['frozen-skeleton', 'snow-goblin', 'ratkin-scavenger', 'frost-ghoul'],
  'sun-drowned': ['fire-beetle', 'skeleton-warrior'],
  mire: ['bogling', 'swamp-goblin', 'zombie', 'stirge'],
};
const ID = 'rule.11-5-4', BOSS = `${ID}.triumph-boss-rules`;
const variant = (o: { variants?: string[] }, k: string): string => {
  const x = o.variants?.find((v) => v.startsWith(`${k}:`))?.slice(k.length + 1);
  if (!x) throw new Error(`The Triumph Finale needs a variant "${k}:..."`);
  return x;
};

/* -------------------------------------------------------------- directions */

type Edge = 'N' | 'E' | 'S' | 'W';
const EDGES: Edge[] = ['N', 'E', 'S', 'W'], ZONE: Record<Edge, string> = { N: 'edgeN', E: 'edgeE', S: 'edgeS', W: 'edgeW' };
/** The edge of the map that the party has made its South edge (15833). */
const south = (s: State): Edge => EDGES.find((e) => ZONE[e] === (s.scen.zone as string[] | undefined)?.[0]) ?? 'S';
/** A direction as the party sees it, with its South at the bottom, turned into one of the map. */
const turn = (e: Edge, x: number, y: number): [number, number] => (e === 'S' ? [x, y] : e === 'N' ? [-x, -y] : e === 'E' ? [y, -x] : [-y, x]);
/** The square `x` from the West and `y` from the North, as the party sees the battlefield. */
export function square(s: State, x: number, y: number): Sq {
  const w = s.map.w, m = w - 1, e = south(s), [a, b] = e === 'S' ? [x, y] : e === 'N' ? [m - x, m - y] : e === 'E' ? [y, m - x] : [m - y, x];
  return b * w + a;
}
/** Every square of an edge, as the party sees it, from West to East or from North to South. */
export function edge(s: State, e: Edge): Sq[] { const m = s.map.w - 1; return Array.from({ length: m + 1 }, (_, i) => (e === 'N' ? square(s, i, 0) : e === 'S' ? square(s, i, m) : e === 'W' ? square(s, 0, i) : square(s, m, i))); }
const middle = (s: State, e: Edge): Sq => edge(s, e)[s.map.w >> 1];
/** The four squares round the centre of the battlefield, as a footprint. */
const centre = (w: number): Sq => (w / 2 - 1) * w + w / 2 - 1;

/* -------------------------------------------------------------- the ground */

/** Squares that a whole party with its Hirelings can start in. */
const ROOM = 12;
const DEEP = 3, WALK = { climb: true, jump: 2, doors: true };
const strip = (w: number, e: Edge): Sq[] => Array.from({ length: w * w }, (_, q) => q).filter((q) => { const x = q % w, y = (q / w) | 0; return (e === 'N' ? y : e === 'S' ? w - 1 - y : e === 'W' ? x : w - 1 - x) < DEEP; });
/** Opens these squares: nothing stands there any more. */
function clear(m: MapData, l: Sq[]): void {
  const set = new Set(l);
  for (const q of l) { m.type[q] = 0; m.elev[q] = 0; m.tags[q] &= TAG.natural | TAG.indoors; m.feat[q] = -1; }
  for (const f of m.features) f.cells = f.cells.filter((q) => !set.has(q));
}
const block = (w: number, x: number, y: number, n: number, k: number): Sq[] => { const out: Sq[] = []; for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) if (x + i >= 0 && x + i < w && y + j >= 0 && y + j < w) out.push((y + j) * w + x + i); return out; };
/**
 * 15832 to 15834: the terrain of the chosen Core Scenario on a battlefield of 36" by 36", without its marks and zones. Any edge may become the South
 * edge, so each has to be a way out: a passage is opened only where solid rock leaves none. Where terrain leaves too little room within 3" of an edge, the party
 * deploys in the nearest legal spaces (D-1090, owner).
 */
export function ground(m: MapData, sz: SizeCode): MapData {
  const w = m.w, mid = centre(w), n = Math.max(1, sz), at = (st: Uint8Array, k: number, far: number): Sq => { let best = -1, d = far + 1; st.forEach((ok, q) => { const x = distHalf(w, q, k as SizeCode, mid, 2); if (ok && x < d) { d = x; best = q; } }); return best; };
  m.marks = {}; m.zones = {};
  if (at(standMap(m, n, WALK), n, 12) < 0) clear(m, block(w, w / 2 - 3, w / 2 - 3, 6, 6));
  const open = (): Uint8Array => flood(m, [at(standMap(m, 1, WALK), 1, 999)], 1, WALK);
  const rim = (e: Edge): Sq[] => strip(w, e).filter((q) => (e === 'N' ? q < w : e === 'S' ? q >= w * (w - 1) : e === 'W' ? q % w === 0 : q % w === w - 1));
  let f = open();
  for (const e of EDGES) {
    if (rim(e).some((q) => f[q])) continue;
    const a = w / 2 - 6, b = w / 2 - 1, h = w / 2 + 1;
    clear(m, [...(e === 'N' ? [...block(w, a, 0, 12, DEEP), ...block(w, b, 0, 3, h)] : e === 'S' ? [...block(w, a, w - DEEP, 12, DEEP), ...block(w, b, b, 3, h)] : e === 'W' ? [...block(w, 0, a, DEEP, 12), ...block(w, 0, b, h, 3)] : [...block(w, w - DEEP, a, DEEP, 12), ...block(w, b, b, h, 3)])]);
    f = open();
  }
  for (const e of EDGES) {
    const l = strip(w, e), off = (q: Sq): number => Math.min(...l.map((z) => distHalf(w, q, 1, z, 1)));
    let zone = l.filter((q) => f[q]);
    if (zone.length < ROOM) { const by = new Map<number, Sq[]>(); for (let q = 0; q < w * w; q++) if (f[q] && !zone.includes(q)) { const d = off(q); by.set(d, [...(by.get(d) ?? []), q]); } for (const d of [...by.keys()].sort((a, b) => a - b)) { if (zone.length >= ROOM) break; zone = [...zone, ...by.get(d)!]; } }
    m.zones[ZONE[e]] = zone.sort((a, b) => a - b);
  }
  return m;
}
const plainMap = SETUP.mapping;
SETUP.mapping = function* (o, setup) {
  if (!o.scenario.startsWith('tobj.')) return yield* plainMap(o, setup);
  const id = variant(o, 'ground'), spec = T.maps.get(id);
  if (!spec) throw new Error(`No map for "${id}"`);
  return ground((yield* generating(spec as never, o.seed, { size: o.size as 1 | 2 | 3 | 4, mode: o.mode })).map, D.profile(variant(o, 'boss')).sz);
};

/* ------------------------------------------------------------ the Monsters */

/** The nearest legal space to a place, or to the centre of the battlefield. */
const nearest = (s: State, sz: SizeCode, sq: Sq, ok?: (q: Sq) => boolean, by: SizeCode = 1): Sq | undefined => nearestPlaces(G2(s), occ(s), sz, { sq, sz: by }, ok ? { ok } : {})[0];
export const bosses = (s: State): Unit[] => s.units.filter((u) => u.x?.key === 'boss');
const alive = (u: Unit): boolean => u.at !== 'dead' && u.at !== 'gone';
/** The Boss, ready to be placed. `n`: the Monster Group. */
function makeBoss(s: State, n: number): Unit {
  const u = enlist(s, actor(s, D.profile(variant(s.opts, 'boss')), { side: 2, group: n }));
  (u.x ??= {}).key = 'boss';
  for (const r of [BOSS, `fx.triumph.${s.opts.scenario.slice(5)}`]) if (C.rules.has(r)) u.rules.push({ r, id: s.nextId++, own: -1 });
  return u;
}
const nameOf = (s: State): string => D.profile(variant(s.opts, 'boss')).name;
const at = (g: G, u: Unit, q: Sq | undefined): void => { if (q === undefined) throw new Error(`No room for ${u.name}`); stand(g.s, u, q); g.emit('place', { u: u.id, sq: q, z: u.z, how: 'setup' }); };
/** 15835: Monster Group 1, Awake, in the centre or the nearest legal space. */
function boss(a: Setup): Unit { const s = a.s, gr = group(s, nameOf(s), centre(s.map.w), true), u = makeBoss(s, gr.n); at(a.g, u, nearest(s, u.sz, centre(s.map.w), undefined, 2)); return u; }

/** 15842: exactly one Awake Group of the Climate's table, at the midpoint of the North edge, 8" from the party and 6" from the Boss where possible. */
function support(a: Setup): void {
  const s = a.s, p = rollPack(a.g, s, s.map.climate, [], s.opts.size), from = middle(s, 'N'), w = s.map.w, units: { m: string; at: Sq }[] = [], took: { q: Sq; sz: SizeCode }[] = [];
  const far = (q: Sq, sz: SizeCode, l: Unit[], d: number): boolean => l.every((x) => distHalf(w, q, sz, x.sq, x.sz) >= d * 2);
  for (const { mon, n } of p) for (let i = 0; i < n; i++) {
    const sz = D.profile(mon).sz, free = (q: Sq): boolean => { const c = new Set(cellsOf(w, q, sz)); return !took.some((x) => cellsOf(w, x.q, x.sz).some((y) => c.has(y))); };
    const us = s.units.filter((u) => u.side === 0 && on(u)), bs = bosses(s).filter(on);
    const q = nearest(s, sz, from, (x) => free(x) && far(x, sz, us, 8) && far(x, sz, bs, 6)) ?? nearest(s, sz, from, (x) => free(x) && far(x, sz, us, 8)) ?? nearest(s, sz, from, free);
    if (q === undefined) continue;
    took.push({ q, sz }); units.push({ m: mon, at: q });
  }
  pack(a.g, packName(p), units, units[0]?.at ?? from);
}
const called = (s: State, m: string): string => { const n = s.units.filter((x) => x.key === m).length; return `${D.profile(m).name}${n ? ` ${n + 1}` : ''}`; };
/** An Awake Group whose Monsters stand exactly where they are told to. */
function pack(g: G, name: string, units: { m: string; at: Sq; key?: string }[], guard: Sq, x?: Record<string, Json>): void {
  const gr = layGroup(g, { name, at: guard, guard, units: [], awake: true, ...(x ? { x } : {}) });
  for (const y of units) { const u = enlist(g.s, actor(g.s, D.profile(y.m), { side: 2, group: gr.n, name: called(g.s, y.m) })); if (y.key) (u.x ??= {}).key = y.key; at(g, u, y.at); }
}

/** 15844 to 15850: one placement event of the objective. It rolls only when at least one Minion can come. */
function minions(g: G, to: () => Sq, within?: number): void {
  const s = g.s, gr = s.groups.find((x) => x.x?.sent === 'triumph'), size = s.opts.size, cap = 2 * size, total = 3 * size;
  if (gr && (gr.units.length >= total || gr.units.filter((i) => on(s.units[i])).length >= cap)) return;
  const l = MINIONS[s.map.climate], m = `mon.${l[g.roll(l.length, 'Triumph Minion') - 1]}`;
  reinforce(g, { key: 'triumph', name: 'Triumph Minions', units: [{ m, n: size }], sq: to(), cap, total, ...(within ? { within } : {}) });
}

/* ------------------------------------------------------------- the objects */

/** A place for an objective near an ideal one: a square that the party can walk to, clear of combatants and of other objects. */
function spot(a: Setup, q0: Sq, apart: number, ok: (q: Sq) => boolean = () => true): Sq {
  const s = a.s, w = s.map.w, way = flood(s.map, a.zoneOf(0), 1, WALK), o = s.objs.filter(lies), free = (n: number) => (q: Sq): boolean => way[q] === 1 && ok(q) && o.every((x) => distHalf(w, x.sq, 1, q, 1) >= n * 2);
  const q = nearest(s, 1, q0, free(apart)) ?? nearest(s, 1, q0, free(1));
  if (q === undefined) throw new Error('No room for an objective');
  return q;
}
/** Places round the centre, equally spaced, in tenths of the radius, as the party sees them. */
const RING: Record<number, [number, number][]> = { 1: [[0, -10]], 2: [[10, 0], [-10, 0]], 3: [[0, -10], [9, 5], [-9, 5]], 4: [[0, -10], [10, 0], [0, 10], [-10, 0]] };
type Thing = Omit<ObjDef, 'at' | 'key'>;
function ring(a: Setup, n: number, r: number, d: Thing, from = 0): void {
  const s = a.s, w = s.map.w, c = w >> 1, b = bosses(s);
  RING[n].forEach(([x, y], i) => a.add({ ...d, key: `${d.kind}${i + 1}`, name: `${d.name}${n > 1 ? ` ${i + 1}` : ''}`, primary: true, at: spot(a, square(s, c + Math.trunc((x * r) / 10), c + Math.trunc((y * r) / 10)), 3, (q) => b.every((u) => distHalf(w, q, 1, u.sq, u.sz) >= from * 2)) }));
}
/** Along the line from West to East through the centre. */
function row(a: Setup, n: number, d: Thing): void { const s = a.s, w = s.map.w; for (let i = 0; i < n; i++) a.add({ ...d, key: `${d.kind}${i + 1}`, name: `${d.name}${n > 1 ? ` ${i + 1}` : ''}`, primary: true, at: spot(a, square(s, Math.trunc(((i + 1) * w) / (n + 1)), w >> 1), 3) }); }
const left = (s: State, k: string): number => objsOf(s, k).length;
const dark = (s: State): boolean => objsOf(s, 'beacon').some((o) => !o.x?.lit);

/* ----------------------------------------------------------- the Twin Threat */

interface Twin { /** Relentless Assault triggers so far: even numbers are Alpha's. */ n: number; a: Uid; o: Uid; snap: Record<string, number>; fell: Record<Uid, number>; held?: { u: Uid; rules: Unit['rules'] } }
const twin = (s: State): Twin | undefined => s.scen.$twin as unknown as Twin | undefined;
const forms = (s: State, t: Twin): [Unit, Unit] => [s.units[t.a], s.units[t.o]];
/** The form that takes the next activation, or the survivor in its place (16070). */
export const due = (s: State): Unit | undefined => { const t = twin(s); if (!t) return undefined; const f = forms(s, t), x = f[t.n % 2]; return alive(x) ? x : f.find(alive); };
const shared = (u: Unit): Record<string, number> => {
  const out: Record<string, number> = { acts: u.mon!.bossActs ?? 0 };
  for (const k in u.mon!.spent) out[`spent ${k}`] = u.mon!.spent[k] ? 1 : 0;
  for (const k in u.used) if (/^(round|adventure):/.test(k) && !/^\w+:hurt:/.test(k)) out[`used ${k}`] = Number(u.used[k]);
  return out;
};
/** 16068: both forms have the same Recharge states and have used up the same. What either has changed since the last look counts for both. */
function align(s: State): void {
  const t = twin(s);
  if (!t) return;
  const f = forms(s, t), l = f.map(shared), next: Record<string, number> = {};
  for (const k of new Set([...Object.keys(t.snap), ...l.flatMap((x) => Object.keys(x))])) {
    const was = t.snap[k] ?? 0, d = l.map((x) => (x[k] ?? 0) - was), low = Math.min(...d), high = Math.max(...d);
    // One reset is a reset for both, and two uses are two.
    const n = was + (low < 0 ? low : k.startsWith('spent') ? high : d[0] + d[1]);
    if (n > 0) next[k] = n;
  }
  for (const u of f) {
    const m = u.mon!, used: Unit['used'] = {};
    m.bossActs = next.acts ?? 0; m.spent = {};
    for (const k in u.used) if (!/^(round|adventure):/.test(k) || /^\w+:hurt:/.test(k)) used[k] = u.used[k];
    for (const k in next) if (k.startsWith('spent ')) m.spent[k.slice(6)] = true; else if (k.startsWith('used ')) used[k.slice(5)] = next[k] as never;
    u.used = used;
  }
  t.snap = next;
  touch(s);
}
/** 15866: Vengeful Focus is over once that Hero is no legal target any more. */
function calm(s: State): void { for (const u of bosses(s)) { const x = s.units[Number(u.x?.vex ?? -1)]; if (on(u) && x && !sees(s, u, x)) { delete u.x!.vex; touch(s); } } }
const queue = OPS.queue;
/** 16070: each trigger of Relentless Assault activates one form. Everything else that waits there goes first, as always. */
OPS.queue = (g, f) => {
  const s = g.s, t = twin(s);
  if (f.step === 0) calm(s);
  if (!t) return queue(g, f);
  const a = (s.scen.$ra ??= { q: [], done: [] } as never) as unknown as { q: Uid[]; done: Uid[] }, q = a.q;
  a.q = [];
  queue(g, f);
  a.q = q;
  if (s.ask || s.stack.includes(f) || s.active >= 0 || !q.length) return;
  const h = q.shift()!, u = due(s);
  t.n++;
  // More than one may be pending.
  s.stack.push(f);
  if (!u || !on(u)) return;
  align(s);
  g.push('activation', { u: u.id, assault: h });
};
const phase = OPS['phase.monster'];
/** 16072: at the start of the Monster Phase only the form that is due resolves such abilities. The rules of the other that wait for this moment rest until it has passed. */
OPS['phase.monster'] = (g, f) => {
  const s = g.s, t = twin(s);
  if (t && f.step === 0) {
    align(s);
    const x = due(s), y = forms(s, t).find((u) => alive(u) && u !== x), is = (r: string): boolean => !!C.rules.get(r)?.on.some((z) => z.at === 'monsterPhaseStart');
    if (y && y.rules.some((r) => is(r.r))) { t.held = { u: y.id, rules: y.rules }; y.rules = y.rules.filter((r) => !is(r.r)); touch(s); }
  } else if (t?.held) { const u = s.units[t.held.u], gone = t.held.rules; u.rules = [...gone, ...u.rules.filter((r) => !gone.some((x) => x.id === r.id))]; delete t.held; touch(s); align(s); }
  phase(g, f);
};

/* --------------------------------------------------------- the Civilians */

export const civilians = (s: State): Unit[] => s.units.filter((u) => u.x?.civ);
const saved = (s: State): number => civilians(s).filter((u) => alive(u)).length;
/** Heroes whom the Boss may legally choose. */
const targets = (s: State, u: Unit): Unit[] => s.units.filter((x) => x.kind === 'hero' && x.side === 0 && sees(s, u, x));
const gap = (s: State, a: Unit, b: Unit): number => distHalf(s.map.w, a.sq, a.sz, b.sq, b.sz);

/* -------------------------------------------------------- what they have in common */

const size = (s: State): number => s.opts.size;
const need = (j: J): number => half(party(j.s, 0)!.heroes.length);
/** Heroes who can still leave by the North edge after everything else is done: on the board or already out that way. Someone who is down may get up again. */
const able = (j: J): number => j.out(0).length + j.left(0).length + j.heroes(0).filter((u) => u.hp <= 0 && on(u)).length;
/** 15871: the way out is the North edge, and it opens when the rest of the objective is done. Until then nobody can leave (14820, R-58). */
const north: ScenarioDef['exits'] = (s) => (DEF.of(s)!.judge.done(new J(s, DEF.of(s)!)) ? edge(s, 'N') : null);
const slain = (j: J): boolean => j.slain('boss');
type Bit = { label: string; n: number; of?: number; side?: 0 };
interface Own { done: (j: J) => boolean; progress?: (j: J) => Bit[]; prepare: (a: Setup) => void; things?: string; more?: Partial<ScenarioDef>; judge?: Partial<ScenarioDef['judge']>; alone?: boolean }
function finale(slug: string, o: Own): ScenarioDef {
  const id = `tobj.${slug}`;
  return {
    // 15875: no round limit, unless the objective has one.
    id, rounds: Infinity, rules: [`${ID}.triumph-setup`, id], finalGroups: 0,
    // 15823 to 15828 list all that a Finale uses, and 15875 leaves it no other limit: no Pressure Clock is rolled for (14789).
    clock: '' as never,
    deploy: { zones: EDGES.map((e) => ZONE[e]), word: 'battlefield edge, which becomes the South edge' },
    exits: north,
    prepare: o.prepare,
    // 15836 and 15837: the party deploys first.
    ready: (a) => { a.g.emit('note', { k: 'text', text: `The ${{ N: 'northern', E: 'eastern', S: 'southern', W: 'western' }[south(a.s)]} edge of the map is the South edge of this Finale. The way out is the edge opposite.` }); if (!o.alone) support(a); },
    judge: {
      out: 'half', done: o.done, tie: () => 0,
      progress: (j) => [...(o.progress?.(j) ?? []), ...(slug === 'the-endless-tide' || slug === 'the-artifact-extraction' ? [] : [{ label: 'Boss slain', n: slain(j) ? 1 : 0, of: 1 }]), ...(slug === 'the-artifact-extraction' ? [] : [{ label: 'Heroes out by the North edge', n: j.out(0).length, of: need(j) }])],
      ...o.judge,
    },
    goals: (j) => {
      if (o.done(j)) return [{ k: 'exit', worth: 20 }];
      const l = o.things ? objsOf(j.s, o.things).filter((x) => !x.x?.lit) : [];
      return [...l.map((x) => ({ k: 'use' as const, obj: x.id, worth: 12 })), ...bosses(j.s).filter(on).map((u) => ({ k: 'kill' as const, u: u.id, worth: 10 }))];
    },
    ...o.more,
  };
}
const count = (label: string, k: string) => (j: J): Bit[] => [{ label, n: size(j.s) - left(j.s, k), of: size(j.s) }];
const DIRS: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const safe = (s: State, sq: Sq): Sq[] => areaCells(G2(s), { burst: 6 }, { at: sq, through: true } as never);

const scenarios: ScenarioDef[] = [
  finale('the-arcane-anchors', {
    prepare: (a) => { boss(a); ring(a, a.size, 10, { kind: 'pillar', name: 'Ward-Pillar', hp: 40, av: 2 }, 8); },
    done: (j) => !left(j.s, 'pillar') && slain(j), progress: count('Ward-Pillars destroyed', 'pillar'), things: 'pillar',
  }),
  finale('the-endless-tide', {
    prepare: (a) => { boss(a); },
    done: (j) => j.round > 8 || (j.round === 8 && j.roundOver),
    progress: (j) => [{ label: 'Rounds survived', n: Math.min(8, Math.max(0, j.round - 1)), of: 8 }],
    judge: { lost: (j) => (able(j) < need(j) ? 'Too few Heroes are left to meet the extraction requirement.' : null) },
    more: { rounds: 10 },
  }),
  finale('the-artifact-extraction', {
    prepare: (a) => { boss(a); row(a, a.size + 1, { kind: 'chest', name: 'Sealed Chest', acts: ['fx.triumph.chest#act.unseal'], tags: ['chest'] }); },
    done: (j) => j.took('artifact') === 0, things: 'chest',
    progress: (j) => [{ label: 'Chests opened', n: size(j.s) + 1 - left(j.s, 'chest'), of: size(j.s) + 1 }, { label: 'Artifact extracted', n: j.took('artifact') === 0 ? 1 : 0, of: 1 }],
    judge: { out: 'one', lost: (j) => (j.obj('artifact') && j.lostObj('artifact') ? 'The Artifact is lost.' : null) },
    // Whoever carries the Artifact may take it out by the North edge, and by no other.
    more: { exits: (s, u) => (obj(s, 'artifact')?.held === u.id ? edge(s, 'N') : null) },
  }),
  finale('the-gauntlet', {
    alone: true,
    prepare: (a) => {
      const s = a.s, n = a.size, cells = column(s.map.climate, 9, 4), one = (): string => { for (;;) { const p = cells[a.g.roll(10, 'Random Monsters, the Gauntlet') - 1].flatMap((x) => (roleOf(x.mon) === 'Elite' ? Array.from({ length: x.n }, () => x.mon) : [])); if (p.length) return a.rd(p, 'Which Elite', (x) => D.profile(x).name); } };
      const l = Array.from({ length: n }, one), sides: Edge[] = n === 1 ? ['N'] : n === 2 ? ['E', 'W'] : ['N', 'E', 'W'], to = sides.map((e) => middle(s, e));
      if (n === 4) { const e = edge(s, 'N'); to.push([e[0], e[e.length - 1]][a.g.rd(2, 'Corner of the fourth Elite', ['North-west corner', 'North-east corner'])]); }
      pack(a.g, 'The Gauntlet', l.map((m, i) => ({ m, key: 'elite', at: nearest(s, D.profile(m).sz, to[i]) ?? to[i] })), to[0], { elites: 1 });
    },
    done: slain, progress: (j) => [{ label: 'Elites slain', n: j.foes('elite').filter((u) => !alive(u)).length, of: size(j.s) }],
  }),
  finale('collapse-the-portal', {
    prepare: (a) => { boss(a); row(a, a.size, { kind: 'gate', name: 'Portal Gate', hp: 30, av: 1, acts: ['fx.triumph.gate#act.disrupt'], tags: ['magical'] }); },
    done: (j) => !left(j.s, 'gate') && slain(j), progress: count('Portal Gates destroyed', 'gate'), things: 'gate',
  }),
  finale('banish-the-shadows', {
    prepare: (a) => { boss(a); const s = a.s; s.scen.own = s.map.dark ? 1 : 0; s.map = { ...s.map, dark: true }; ring(a, a.size, 8, { kind: 'beacon', name: 'Beacon', acts: ['fx.triumph.beacon#act.light'], x: { lit: 0 } }); },
    done: (j) => !dark(j.s) && slain(j), progress: (j) => [{ label: 'Beacons lit', n: objsOf(j.s, 'beacon').filter((o) => o.x?.lit).length, of: size(j.s) }], things: 'beacon',
  }),
  finale('the-moving-storm', {
    prepare: (a) => { boss(a); const s = a.s, sq = square(s, s.map.w >> 1, s.map.w >> 1); s.zones.push({ id: a.g.id(), r: '', ent: 'tobj.the-moving-storm', own: -1, side: -1, name: 'Safe area', cells: safe(s, sq), until: { t: 'adventure' }, at: sq }); s.scen.eye = s.zones[s.zones.length - 1].id; moved(s); touch(s); },
    done: slain,
  }),
  finale('purge-the-altars', {
    prepare: (a) => { boss(a); ring(a, a.size, 5, { kind: 'altar', name: 'Altar', hp: 35, av: 1 }); },
    done: (j) => !left(j.s, 'altar') && slain(j), progress: count('Altars destroyed', 'altar'), things: 'altar',
  }),
  finale('the-twin-threat', {
    prepare: (a) => {
      const s = a.s, w = s.map.w, mid = centre(w), gr = group(s, nameOf(s), mid, true);
      const l = ['Alpha', 'Omega'].map((n, i) => {
        const u = makeBoss(s, gr.n), full = u.hpMax;
        u.hp = u.hpMax = i ? Math.floor(full / 2) : Math.ceil(full / 2); u.name = `${u.name}, ${n}`; u.x!.form = n;
        at(a.g, u, nearest(s, u.sz, square(s, (w >> 1) + (i ? 3 : -3), w >> 1), (q) => distHalf(w, q, u.sz, mid, 2) <= 12));
        return u;
      });
      s.scen.$twin = { n: 0, a: l[0].id, o: l[1].id, snap: {}, fell: {} } as never;
    },
    // A form that falls comes back at the end of the round, so both are only ever down in the same one.
    done: slain, progress: (j) => [{ label: 'Forms destroyed this round', n: j.foes('boss').filter((u) => !alive(u)).length, of: 2 }],
  }),
  finale('defend-the-innocent', {
    prepare: (a) => {
      const s = a.s, w = s.map.w;
      boss(a);
      for (let i = 0; i <= a.size; i++) {
        const u = enlist(s, blank({ key: 'npc.civilian', name: `Civilian ${i + 1}`, kind: 'npc', side: 0, sz: 1, lvl: 0, hp: 5, hpMax: 5, av: 0, spd: 8, tags: ['living'], x: { civ: 1 } }));
        u.rules.push({ r: 'fx.triumph.civilian', id: s.nextId++, own: -1 });
        const way = flood(s.map, a.zoneOf(0), 1, WALK);
        at(a.g, u, nearest(s, 1, centre(w), (q) => way[q] === 1, 2));
      }
    },
    done: (j) => slain(j) && saved(j.s) >= size(j.s), progress: (j) => [{ label: 'Civilians alive or escorted', n: saved(j.s), of: size(j.s) }],
    judge: { lost: (j) => (saved(j.s) < size(j.s) ? 'Too few Civilians are left.' : null) },
  }),
];

/* ------------------------------------------------------------- what happens */

const ctxOf = (f: { v: Record<string, any> }): Ctx => f.v.c as Ctx;
const once = (f: (g: G, c: Ctx) => void): Handler => (g, fr) => { g.drop(); f(g, ctxOf(fr)); };
const ops: Record<string, Handler> = {
  /** 15866: who has damaged this Boss last. */
  triVex: once((g, c) => { const u = g.s.units[c.self], by = g.s.units[c.tgt]; if (u && by?.kind === 'hero' && by.side === 0) { (u.x ??= {}).vex = by.id; touch(g.s); } }),
  triTide: once((g) => {
    const s = g.s;
    minions(g, () => { const e = EDGES[g.roll(4, 'Random edge: 1 North, 2 East, 3 South, 4 West') - 1], m = middle(s, e), l = edge(s, e).filter((q) => canPlace(G2(s), occ(s), q, 1)); return l.length ? l.reduce((a, b) => (distHalf(s.map.w, b, 1, m, 1) < distHalf(s.map.w, a, 1, m, 1) ? b : a)) : m; });
  }),
  triGate: once((g) => { const l = objsOf(g.s, 'gate'); if (l.length) minions(g, () => l[g.rd(l.length, 'Which Portal Gate', l.map((o) => o.name))].sq, 2); }),
  /** 15941: which Chest holds the Artifact. */
  triUnseal: once((g, c) => {
    const s = g.s, o = s.objs[c.names?.obj] as Obj | undefined, u = s.units[c.self];
    if (!o || o.gone) return;
    const sq = o.sq, inside = !!o.x?.artifact;
    removeObj(g, o, 'opened');
    const rest = objsOf(s, 'chest');
    let here = inside;
    if (rest.length === 1) { here = g.roll(6, 'Where is the Artifact: 1 to 5 here, 6 in the last Chest', { u: u.id }) <= 5; if (!here) rest[0].x = { ...rest[0].x, artifact: 1 }; }
    if (here) addObj(g, { at: sq, key: 'artifact', kind: 'artifact', name: 'Artifact', carry: true, primary: true }); else g.emit('note', { k: 'text', text: `${o.name} is empty.` });
  }),
  /** Whoever takes the Artifact out by the North edge wins, a Hireling who may carry it too. */
  /** D-1092 (owner): an attack against a required objective is a required scenario action, whatever its result. At a Gate it stands beside the Interact, so that the latest of both counts. */
  triStrike(g, f) {
    const s = g.s, c = f.v.c as Ctx, x = s.units[c.tgt];
    g.drop();
    const o = x?.kind === 'thing' ? s.objs[Number(x.x?.obj ?? -1)] : undefined;
    if (o && ['pillar', 'gate', 'altar'].includes(o.kind)) did(s, o.kind === 'gate' ? 'disrupt' : 'strike', c.it);
  },
  triOut: once((g) => { const o = obj(g.s, 'artifact'); if (o?.x?.out && o.owner === 0) finishWith(g, 0, 'major', 'The Artifact has been extracted.'); }),
  /** 15970: the last Elite has fallen. */
  triArise: once((g) => {
    const s = g.s, l = s.units.filter((u) => u.x?.key === 'elite');
    if (!l.length || l.some(alive) || bosses(s).length) return;
    const mid = centre(s.map.w), gr = group(s, nameOf(s), mid, true), u = makeBoss(s, gr.n), a = (s.scen.$ra ??= { q: [], done: [] } as never) as unknown as { done: Uid[] };
    // The activation that is going on answers to no Relentless Assault.
    for (const h of s.units) if (h.kind === 'hero' && h.acting && !a.done.includes(h.id)) a.done.push(h.id);
    const q = nearest(s, u.sz, mid, undefined, 2);
    if (q === undefined) throw new Error(`No room for ${u.name}`);
    putAt(g, u, q, 'arrives');
  }),
  triLight: once((g, c) => {
    const s = g.s, o = s.objs[c.names?.obj] as Obj | undefined;
    if (!o || o.gone) return;
    o.x = { ...o.x, lit: 1 };
    if (!dark(s) && !s.scen.own) s.scen.lit = 1;
    moved(s); touch(s);
    g.emit('note', { k: 'text', text: `${o.name} is lit.` });
  }),
  /** 16033: the safe area moves, and stops with its centre at the edge. */
  triDrift(g) {
    const s = g.s, z = s.zones.find((x) => x.id === s.scen.eye);
    if (!z) return g.pop({ names: { out: [] } });
    const k = g.roll(8, 'Random Direction of the safe area') - 1, far = g.roll(6, 'The safe area moves'), w = s.map.w, [dx, dy] = turn(south(s), ...DIRS[k]);
    let x = z.at! % w, y = (z.at! / w) | 0;
    for (let d = far * 2 - stepHalf(k); d >= 0 && x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < w; d -= stepHalf(k)) { x += dx; y += dy; }
    z.at = y * w + x; z.cells = safe(s, z.at);
    moved(s); touch(s);
    g.emit('zone', { id: z.id, name: z.name, by: -1, ent: 'tobj.the-moving-storm', cells: z.cells, sq: z.at });
    g.pop({ names: { out: s.units.filter((u) => u.side === 0 && u.kind !== 'thing' && on(u) && !inZone(s, u, z)).map((u) => u.id) } });
  },
  /** 16055: 3d8, times Boss Scale. */
  triAltar: once((g, c) => { const n = [0, 1, 2].reduce((t) => t + g.roll(8, 'An Altar heals the Boss'), 0); heal(g, g.s.units[c.self], n * size(g.s), { ent: 'tobj.purge-the-altars' }); }),
  /** 16097: "immediately". */
  triLook: once((g) => verdict(g, false)),
  triAlign: once((g) => align(g.s)),
  triFell: once((g) => { const s = g.s, t = twin(s); if (t) for (const u of forms(s, t)) if (!alive(u)) t.fell[u.id] ??= s.round; }),
  /** 16072: a form that has been destroyed comes back beside the one that has survived the round. */
  triReform: once((g) => {
    const s = g.s, t = twin(s);
    if (!t) return;
    const f = forms(s, t), u = f.find((x) => !alive(x)), x = f.find(alive);
    if (!u || !x || !on(x) || (s.phase !== 'end' && t.fell[u.id] === s.round)) return;
    const q = nearest(s, u.sz, x.sq, (y) => gap(s, { ...u, sq: y }, x) <= 4, x.sz) ?? nearest(s, u.sz, x.sq, undefined, x.sz);
    if (q === undefined) return;
    u.hp = 8 * size(s); u.thp = 0; u.cond = []; u.lock = []; u.acting = false;
    u.mon!.lastHit = -1; delete u.mon!.hits; delete u.x!.vex; delete u.x!.cut; delete t.fell[u.id];
    putAt(g, u, q, 'returns');
    align(s);
  }),
  /** 16097: every Civilian who is left moves toward the South edge, the foremost first. */
  triFlee(g, f) {
    const s = g.s, v = f.v as Record<string, any>, w = s.map.w, last = edge(s, 'S'), goal = new Set(last), away = (u: Unit): number => Math.min(...last.map((q) => distHalf(w, q, 1, u.sq, 1)));
    if (f.step === 0) { v.l = civilians(s).filter((u) => on(u) && u.hp > 0).sort((a, b) => away(a) - away(b) || a.id - b.id).map((u) => u.id); f.step = 1; }
    for (;;) {
      if (f.step === 2) {
        take(f); f.step = 1;
        const u = s.units[v.u as Uid];
        // Leaving takes 1" more, as it does for a Hero.
        if (on(u) && u.hp > 0 && goal.has(u.sq) && (v.left as number) >= 2) { u.x = { ...u.x, saved: 1 }; g.emit('extract', { u: u.id, side: 0, sq: u.sq, objs: [], kind: 'core' }); leave(g, u, 'escaped', -1); return; }
      }
      const id = (v.l as Uid[]).shift();
      if (id === undefined) return g.drop();
      const u = s.units[id];
      if (!on(u) || u.hp <= 0) continue;
      const max = Math.min(8, speedOf(s, u, 'walk')), m = moverOf(s, u, 'walk'), r = reach(G2(s), occ(s), m, 600), ends = last.filter((q) => q === u.sq || r.cost[q] >= 0).sort((a, b) => Math.max(0, r.cost[a]) - Math.max(0, r.cost[b]) || a - b);
      let path = ends.length ? clipPath(G2(s), occ(s), m, pathTo(r, ends[0]) ?? [], max) : [];
      if (!ends.length) { let best = away(u); r.cost.forEach((c, q) => { if (c < 0 || c > max) return; const d = Math.min(...last.map((y) => distHalf(w, y, 1, q, 1))); if (d < best) { best = d; path = pathTo(r, q) ?? []; } }); }
      const to = path.length ? path[path.length - 1][0] : u.sq;
      v.u = id; v.left = max - Math.max(0, to === u.sq ? 0 : r.cost[to]); f.step = 2;
      if (path.length) { g.push('move', { u: id, mode: 'walk', path, max }); return; }
    }
  },
};
const fns: Record<string, (c: ECtx, ...a: any[]) => any> = {
  /** 15865: a Hero with a required objective in hand, or the last one this round to resolve a required action. Who is asked about is in LOS already. */
  triPressed: (c) => { const s = c.s, t = s.units[c.tgt], did = s.scen.$did as unknown as Record<string, [Uid, number][]> | undefined; return t?.kind === 'hero' && (t.carry.some((i) => s.objs[i]?.key === 'artifact') || ['unseal', 'disrupt', 'light', 'strike'].some((k) => { const x = did?.[k]?.at(-1); return x && x[0] === t.id && x[1] === s.round; })) ? 1 : 0; },
  triVexed: (c) => (Number(c.s.units[c.self]?.x?.vex ?? -1) === c.tgt ? 1 : 0),
  triDark: (c) => (dark(c.s) ? 1 : 0),
  /** Is any Hero a legal target for this Boss? */
  triHero: (c) => (targets(c.s, c.s.units[c.self]).length ? 1 : 0),
  /** 16095: the legal Hero nearest to a Civilian, or without one the nearest Civilian. */
  triWard: (c) => {
    const s = c.s, u = s.units[c.self], t = s.units[c.tgt], civ = civilians(s).filter((x) => on(x) && x.hp > 0);
    if (!t || !civ.length) return 0;
    const l = targets(s, u), d = (x: Unit): number => Math.min(...civ.map((y) => gap(s, x, y)));
    if (l.length) return l.includes(t) && d(t) === Math.min(...l.map(d)) ? 1 : 0;
    return t.x?.civ && gap(s, u, t) === Math.min(...civ.map((y) => gap(s, u, y))) ? 1 : 0;
  },
};
const every = (at: string, fn: string, x: Record<string, unknown> = {}): unknown => ({ at, who: 'any', ...x, do: [{ op: 'custom', fn }] });
const specs = {
  [`${ID}.triumph-setup`]: { name: 'Triumph Finale', mods: [{ q: 'custom', if: "e('k') == 'initSkip' && round <= 1" }], on: [every('attackDone', 'triStrike', { if: 'it.hero' }), every('castDone', 'triStrike', { if: "it.hero && e('harmful')" })] },
  [BOSS]: {
    name: 'Triumph Boss',
    mods: [{ q: 'priority', v: 90, if: "fn('triPressed')" }, { q: 'plainTie', if: "fn('triPressed')" }, { q: 'priority', v: 80, if: "fn('triVexed')" }],
    on: [{ at: 'damaged', do: [{ op: 'custom', fn: 'triVex' }] }],
  },
  'fx.triumph.the-arcane-anchors': { name: 'The Arcane Anchors', mods: [{ q: 'immune', v: 'all', if: "objs('pillar') > 0" }, { q: 'condImmune', v: 'all', if: "objs('pillar') > 0" }] },
  'tobj.the-endless-tide': { name: 'The Endless Tide', on: [every('monsterPhaseStart', 'triTide')] },
  'fx.triumph.the-endless-tide': { name: 'The Endless Tide', on: [{ at: 'zeroBefore', if: 'round <= 8', do: [{ op: 'survive', to: 'self', hp: 1 }] }] },
  'tobj.the-artifact-extraction': { name: 'The Artifact Extraction', on: [every('extracted', 'triOut')] },
  'fx.triumph.chest': { name: 'Sealed Chest', acts: [{ id: 'unseal', name: 'Open the Chest', cost: { ap: 1 }, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'custom', fn: 'triUnseal' }] }] }] },
  'tobj.the-gauntlet': { name: 'The Gauntlet', on: [every('removed', 'triArise')] },
  'tobj.collapse-the-portal': { name: 'Collapse the Portal', on: [every('monsterPhaseStart', 'triGate')] },
  'fx.triumph.collapse-the-portal': { name: 'Portal Gates', mods: [{ q: 'av', v: 2, if: "objs('gate') > 0" }] },
  'fx.triumph.gate': { name: 'Portal Gate', acts: [{ id: 'disrupt', name: 'Disrupt the Gate', cost: { ap: 2 }, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'custom', fn: 'takeAway' }] }] }] },
  'tobj.banish-the-shadows': { name: 'Banish the Shadows', mods: [{ q: 'sight', v: 4, if: "fn('triDark')" }] },
  'fx.triumph.banish-the-shadows': { name: 'Banish the Shadows', mods: [{ q: 'untargetable', if: "atk.attack && atk.ranged && fn('triDark')" }] },
  'fx.triumph.beacon': { name: 'Beacon', acts: [{ id: 'light', name: 'Light the Beacon', cost: { ap: 1 }, harmful: false, if: "self.contests && !o('lit')", do: [{ op: 'custom', fn: 'triLight' }] }] },
  'tobj.the-moving-storm': { name: 'The Moving Storm', on: [{ at: 'roundEnd', do: [{ op: 'custom', fn: 'triDrift' }, { op: 'damage', to: '$out', roll: '1d10', type: 'arcane', noDodge: true }] }] },
  'fx.triumph.purge-the-altars': { name: 'Purge the Altars', on: [{ at: 'actEnd', once: 'round', if: "nearObj(self, 'altar', 6)", do: [{ op: 'custom', fn: 'triAltar' }] }] },
  'tobj.the-twin-threat': { name: 'The Twin Threat', on: [every('actEnd', 'triAlign'), every('damaged', 'triAlign'), every('removed', 'triFell'), every('roundEnd', 'triReform'), every('roundStart', 'triReform')] },
  'tobj.defend-the-innocent': { name: 'Defend the Innocent', on: [every('partyPhaseEnd', 'triFlee'), every('removed', 'triLook')] },
  'fx.triumph.defend-the-innocent': { name: 'Defend the Innocent', mods: [{ q: 'priority', v: 'never', if: "tgt.npc && fn('triHero')" }, { q: 'priority', v: 99, if: "fn('triWard')" }, { q: 'uncounted', if: 'tgt.npc' }] },
  'fx.triumph.civilian': { name: 'Civilian', mods: [{ q: 'noReact' }, { q: 'checkNat', v: 2 }, { q: 'check', v: -99 }] },
} as unknown as Record<string, RuleSpec>;

export default { batch: 'triumph', source: '15789-16120', scenarios, ops, fns, specs, numbers: { 'rule.11-5-4.triumph-boss-rules': '90 and 80: ranks.', 'fx.triumph.defend-the-innocent': '99: a rank.', 'fx.triumph.civilian': '99: no total passes, for "automatically fail Checks".' } } satisfies ScenarioFile;
