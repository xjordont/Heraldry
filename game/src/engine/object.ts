// What the rules ask about objects of the battlefield: which one is meant, its facts, who may use it, and what has been counted (10.5, 15883).
import { defOps } from './core.ts';
import { compile, num, VOC, type ECtx } from './expr.ts';
import { C, type CAct } from './content.ts';
import { flag, ledger, mark, moved, objOf, SPACE, spentTrig, touch, type Entry, type Led } from './query.ts';
import type { G } from './core.ts';
import { canPlace, cellsOf, emptyOcc, markerBlocks, terrKeyOf, tierBits } from './geom.ts';
import { G2, kept, objCells, on } from './space.ts';
import { OBJECTS } from './unit.ts';
import { TAG, type Cap, type Expiry, type GroupState, type ItemInst, type Json, type Obj, type ObjMake, type SizeCode, type Sq, type State, type Uid, type Unit } from './types.ts';

/** The object at hand: the one in use, the one whose rule runs, the one that is being chosen, or the one that the event is about. */
export const handy = (c: { names?: Record<string, unknown>; e?: Record<string, unknown> }): number => { const x = c.names?.obj ?? c.e?.obj; return typeof x === 'number' ? x : -1; };
/** On the board, and in nobody's hands. */
export const lying = (o: Obj | undefined): o is Obj => !!o && !o.gone && o.held < 0 && o.sq >= 0;
/** An objective: something to carry out, to hold, or to complete. */
export const isGoal = (o: Obj): boolean => o.kind === 'objective' || !!o.x?.primary || !!o.x?.sec || !!o.x?.goal || (!!o.x?.carry && o.kind !== 'loot') || (o.cv ?? 0) > 0;
/** 11025, 2.5.1, and 3268: may this combatant claim, contest, control, and score objectives? */
export const mayContest = (s: State, u: Unit): boolean => (u.kind === 'hero' || flag(s, 'custom', u.id, { e: { k: 'may:contest' } })) && !flag(s, 'noContest', u.id);
/** May they pick one up? A Porter may, and controls nothing (15570). */
export const mayCarry = (s: State, u: Unit): boolean => (u.kind === 'hero' || flag(s, 'custom', u.id, { e: { k: 'may:carry' } })) && !flag(s, 'noContest', u.id);

/** A fact about an object: what every one has, or one of its own. */
export function objFact(s: State, o: Obj, k: string): any {
  switch (k) {
    case 'kind': return o.kind; case 'key': return o.key; case 'name': return o.name; case 'id': return o.id;
    case 'cv': return o.cv ?? 0; case 'goal': return isGoal(o) ? 1 : 0; case 'held': return o.held >= 0 ? 1 : 0;
    case 'here': return lying(o) ? 1 : 0; case 'known': return o.known === undefined ? 1 : 0;
    case 'av': return o.body?.length ? s.units[o.body[0]].av : 0;
    case 'hp': return o.body?.length ? s.units[o.body[0]].hp : 0; case 'maxHp': return o.body?.length ? s.units[o.body[0]].hpMax : 0;
    default: { const x = o.x?.[k]; return x === undefined || x === null || x === false ? 0 : x === true ? 1 : x; }
  }
}
/** Objects of a kind, or with a key. What has left play is not among them. */
export const objsOf = (s: State, k: string): Obj[] => s.objs.filter((o) => !o.gone && (o.kind === k || o.key === k));

/* ------------------------------------------------- what an object is made of */

/** The bodies of an object that has HP: one combatant of kind 'thing' for a square footprint, or else one for each of its squares. They share its HP. */
export function embody(g: G, o: Obj, hp: number, av = 0): void {
  const s = g.s, w = s.map.w, cs = objCells(o), n = Math.round(Math.sqrt(cs.length)), at = Math.min(...cs), whole = n > 1 && n <= 3 && n * n === cs.length && cellsOf(w, at, n as SizeCode).every((c) => cs.includes(c));
  if (o.body?.length) { for (const i of o.body) { const u = s.units[i]; u.hpMax = hp; u.hp = Math.min(u.hp, hp); u.av = av; } touch(s); return; }
  const elev = G2(s).elev, one = (sq: Sq, sz: SizeCode): Uid => {
    const u: Unit = {
      id: s.units.length, key: `thing.${o.kind}`, name: o.name, kind: 'thing', side: 2, group: 0, sz, sq, z: o.z ?? elev[sq], at: 'in', lvl: 0, ab: null, hp, hpMax: hp, thp: 0, ap: 0, apMax: 0, apHeld: 0, nrgHeld: 0, nrg: 0, nrgMax: 0,
      luck: 0, luckMax: 0, spd: 0, av, wounds: 0, injuries: [], cond: [], lock: [], rules: [], weapons: [], items: [], nat: [], powers: [], tags: ['object'], acted: true, acting: false, acts: 0, chain: 0, spentAp: 0, used: {}, carry: [], mon: null, still: 1,
      x: { obj: o.id, nospace: 1 },
    };
    s.units.push(u);
    return u.id;
  };
  o.body = whole ? [one(at, n as SizeCode)] : cs.map((c) => one(c, 1));
  touch(s); moved(s);
}
export interface Put { kind: string; name: string; sq: Sq; key?: string; cells?: Sq[]; own?: Uid; until?: Expiry; v?: Record<string, number> }
/** Puts a new object on the battlefield. `e` is what its numbers are worked out with, and `path` the place of the rules that are written inside an op. */
export function make(g: G, d: Put, m: ObjMake, e: ECtx, path = ''): Obj {
  const s = g.s, id = s.objs.length, o: Obj = { id, kind: d.kind, key: d.key ?? `${d.kind}${id}`, name: d.name, sq: d.sq, held: -1, ...(d.cells && d.cells.length > 1 ? { cells: [...d.cells] } : {}), ...(d.own !== undefined && d.own >= 0 ? { own: d.own } : {}), ...(d.until ? { until: d.until } : {}), ...(d.v ? { v: { ...d.v } } : {}) };
  s.objs.push(o);
  fit(g, o, m, e, path);
  g.emit('place', { obj: o.id, sq: o.sq, kind: o.kind, name: o.name, how: 'object' });
  return o;
}
/** Gives an object what ObjMake says, and leaves the rest as it is. */
export function fit(g: G, o: Obj, m: ObjMake, e: ECtx, path = ''): void {
  const s = g.s, c: ECtx = { ...e, names: { ...e.names, obj: o.id, okind: o.kind, okey: o.key } }, x: Record<string, Json> = { ...o.x }, acts = new Set(o.acts);
  if (m.rule !== undefined) {
    for (const a of (o.r ? C.rules.get(o.r)?.acts : undefined) ?? []) acts.delete(a.path);
    if (m.rule === '') delete o.r; else { o.r = typeof m.rule === 'string' ? m.rule : `${path}.rule`; for (const a of C.rule(o.r).acts) acts.add(a.path); }
  }
  if (m.bear !== undefined) { if (m.bear === '') delete o.bear; else o.bear = typeof m.bear === 'string' ? m.bear : `${path}.bear`; }
  if (m.carry !== undefined) {
    for (const a of acts) if (C.acts.get(a) && takes(C.acts.get(a)!) && !(o.r && a.startsWith(o.r))) acts.delete(a);
    if (m.carry) { x.carry = 1; const l = [...acts]; acts.clear(); acts.add(typeof m.carry === 'string' ? m.carry : TAKE); for (const a of l) acts.add(a); } else delete x.carry;
  }
  for (const k in m.x ?? {}) { const v = m.x![k], y = typeof v === 'string' ? compile(v)(c) : v; x[k] = y === true ? 1 : y === false ? 0 : y; }
  if (m.broken !== undefined) x.wreck = m.broken ? 1 : 0;
  if (m.single) x.single = { n: num(m.single.n, c), ...(m.single.types ? { types: m.single.types } : {}) };
  if (m.light !== undefined) x.light = num(m.light, c);
  // A door that opens can be walked through, and one that closes cannot (879, 1238).
  if (m.pass) x.pass = true; else if (m.pass === false) delete x.pass;
  if (m.tags) o.tags = [...m.tags];
  if (m.cv !== undefined) o.cv = num(m.cv, c);
  if (acts.size || o.acts) o.acts = [...acts];
  // What was a wreck, and is given HP again, stands again.
  if (m.hp !== undefined && x.broken) delete x.broken;
  o.x = x;
  if (lying(o)) {
    const has = o.body?.length ? s.units[o.body[0]] : undefined;
    if (m.hp !== undefined || (has && m.av !== undefined)) embody(g, o, m.hp !== undefined ? num(m.hp, c) : has!.hpMax, m.av !== undefined ? num(m.av, c) : has?.av ?? 0);
    if (m.terrain) overlay(g, o, m.terrain);
  }
  touch(s); moved(s);
}
const TAKE = 'core.carry#act.take';
/** The terrain that an object is. */
function overlay(g: G, o: Obj, t: NonNullable<ObjMake['terrain']>): void {
  const s = g.s, cells = [...objCells(o)];
  let add = 0;
  for (const k of t.tags ?? []) add |= TAG[k];
  s.patches = [...s.patches.filter((p) => p.obj !== o.id), { id: g.id(), cells, name: o.name, obj: o.id, ...(t.type !== undefined ? { type: t.type } : {}), ...(add ? { addTags: add } : {}), ...(t.h !== undefined ? { elev: t.h } : {}), ...(t.powerWall ? { wall: tierBits(t.powerWall) } : {}) }];
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
  if (s.units.some((u) => on(u) && !u.still && cellsOf(s.map.w, u.sq, u.sz).some((q) => cells.includes(q))) || (t.type === 3 && s.objs.some((x) => x.id !== o.id && lying(x) && objCells(x).some((q) => cells.includes(q))))) g.then('ground', { cells });
}
/** Takes its bodies off the board. */
export function unbody(s: State, o: Obj): void { for (const i of o.body ?? []) s.units[i].at = 'gone'; if (o.body) { delete o.body; touch(s); moved(s); } }
/** Takes away the terrain that an object was. Whoever stood on it comes down. */
export function unlay(g: G, o: Obj): void {
  const s = g.s, l = s.patches.filter((p) => p.obj === o.id);
  if (!l.length) return;
  s.patches = s.patches.filter((p) => p.obj !== o.id);
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
  g.then('ground', { cells: l.flatMap((p) => p.cells) });
}
/** The squares of an object when its first one lies at `to`, or null when some would be off the board. */
function movedCells(s: State, l: readonly Sq[], from: Sq, to: Sq): Sq[] | null {
  const w = s.map.w, dx = (to % w) - (from % w), dy = ((to / w) | 0) - ((from / w) | 0), out: Sq[] = [];
  for (const q of l) { const a = (q % w) + dx, b = ((q / w) | 0) + dy; if (a < 0 || b < 0 || a >= w || b >= s.map.h) return null; out.push(b * w + a); }
  return out;
}
/** Carries an object to other squares, with its body and its terrain. */
export function carryTo(g: G, x: Obj, to: Sq): void {
  const s = g.s, from = x.sq, go = (q: Sq): Sq => movedCells(s, [q], from, to)?.[0] ?? -1;
  if (from === to) return;
  const own = s.patches.filter((p) => p.obj === x.id);
  if (own.length) unlay(g, x);
  if (x.cells) x.cells = x.cells.map(go).filter((q) => q >= 0);
  x.sq = to; delete x.z;
  for (const i of x.body ?? []) { const u = s.units[i], q = go(u.sq); if (q >= 0) { u.sq = q; u.z = G2(s).elev[q]; } }
  moved(s); touch(s);
  if (own.length) overlay(g, x, { ...(own[0].type !== undefined ? { type: own[0].type } : {}), ...(own[0].elev !== undefined ? { h: own[0].elev } : {}) });
  for (const p of s.patches) if (p.obj === x.id) { if (own[0]?.addTags) p.addTags = own[0].addTags; if (own[0]?.wall) p.wall = own[0].wall; }
  g.emit('place', { obj: x.id, sq: to, kind: x.kind, name: x.name, how: 'moved' });
}
/**
 * Blocking Terrain has come to these squares: whatever lies there goes to the nearest legal space with room for all of it, with its body (11037, 13117). What is terrain itself
 * stays (882), and so does what was set into a wall of the map, and an ice wall that turns solid where it stands (11613). `solid`: the objects that nobody may stand on, which need a space without combatants, or else the others.
 */
export function unbury(g: G, cells: ReadonlySet<Sq>, solid: boolean): void {
  const s = g.s, gr = G2(s), { w } = gr;
  for (const o of s.objs) {
    if (o.kind === 'ice-wall' || !lying(o) || markerBlocks(o) !== solid || !objCells(o).some((q) => cells.has(q) && gr.type[q] === 3 && s.map.type[q] !== 3) || s.patches.some((p) => p.obj === o.id)) continue;
    const none = emptyOcc(w, gr.h), taken = new Set(s.objs.flatMap((x) => (x !== o && lying(x) ? objCells(x) : [])));
    if (solid) for (const u of s.units) if (on(u) && u.kind !== 'thing') for (const q of cellsOf(w, u.sq, u.sz)) taken.add(q);
    let best = 1e9, to = -1;
    for (let q = 0; q < gr.n; q++) {
      const dx = Math.abs((q % w) - (o.sq % w)), dy = Math.abs(((q / w) | 0) - ((o.sq / w) | 0)), d = 2 * Math.max(dx, dy) + Math.min(dx, dy);
      if (d < best && movedCells(s, objCells(o), o.sq, q)?.every((c) => canPlace(gr, none, c, 1) && !taken.has(c))) { best = d; to = q; }
    }
    if (to >= 0) carryTo(g, o, to);
  }
}
/** Nobody leads this NPC any more (12367, 12371). */
export function unled(g: G, x: Unit): void { if (x.x?.with === undefined) return; const { with: was, ...rest } = x.x; x.x = rest; g.emit('note', { k: 'escort', u: x.id, by: was, ends: true }); }
/** Takes an object out of play. */
export function removeObj(g: G, o: Obj, why = ''): void {
  if (o.gone) return;
  const s = g.s;
  if (o.held >= 0) { const u = s.units[o.held]; u.carry = u.carry.filter((x) => x !== o.id); }
  o.gone = true; o.held = -1;
  unbody(s, o); unlay(g, o);
  moved(s); touch(s);
  g.emit('remove', { obj: o.id, how: why || 'spent', name: o.name });
}
/** Puts an item that lies on the battlefield into somebody's bag. */
export const RETAKE: { loot: (g: G, u: Unit, it: ItemInst) => void } = { loot: () => {} };
export function pocket(g: G, u: Unit, o: Obj): void {
  unbody(g.s, o); unlay(g, o);
  o.gone = true;
  const it = o.x!.item as unknown as ItemInst;
  // An unbanked item is a find again (R-54).
  if (it.loot) RETAKE.loot(g, u, it); else u.items.push({ ...it });
  touch(g.s); moved(g.s);
  g.emit('pickup', { u: u.id, obj: o.id, name: o.name });
}
/** What damage does to something that is no combatant: all of its bodies have the same HP. */
export function dent(s: State, u: Unit, n: number, type: string | undefined, blast: boolean): void {
  const o = objOf(s, Number(u.x?.obj ?? -1));
  if (!o) { u.hp = Math.max(0, u.hp - n); return; }
  const one = o.x?.single as { n: number; types?: string } | undefined;
  // Damage that does not add up: one source does enough, or nothing (13524).
  const hp = !one ? Math.max(0, u.hp - n) : n >= one.n && (!one.types || one.types.split(' ').some((t) => (t === 'explosion' ? blast : t === type))) ? 0 : u.hp;
  for (const i of o.body ?? [u.id]) s.units[i].hp = hp;
}
OBJECTS.end = (g, o) => removeObj(g, o, 'ends');
defOps({
  /** An object is down to 0 HP: what waits for it, and then it is gone or a wreck. v: { u, by, sid, type }. */
  ruin(g, f) {
    const s = g.s, u = s.units[f.v.u], o = objOf(s, Number(u.x?.obj ?? -1));
    // Whoever cannot destroy it leaves it its last HP (5114).
    if (f.step === 0 && o && !o.gone && kept(s, f.v.by, objCells(o)).length) { for (const i of o.body ?? [u.id]) s.units[i].hp = 1; g.emit('note', { k: 'object', o: o.id, why: 'kept' }); return g.drop(); }
    // It breaks first, under the name that it has until then, and what follows from that comes after.
    if (f.step === 0) { f.step = 1; if (o && !o.gone) { if (o.x?.wreck) g.emit('note', { k: 'object', o: o.id, name: o.name, why: 'broken' }); if (f.v.by >= 0) o.x = { ...o.x, by: f.v.by }; g.fire('destroyed', { u: u.id, by: f.v.by, src: f.v.sid, e: { obj: o.id, kind: o.kind, type: f.v.type ?? '' } }); } return; }
    g.drop();
    if (!o || o.gone || u.hp > 0 || u.at !== 'in') return;
    if (!o.x?.wreck) return removeObj(g, o, 'destroyed');
    unbody(s, o);
    o.x = { ...o.x, broken: 1 };
  },
});

/* ----------------------------------------------- tallies and shared limits */

/** Who did it, for which party, with which object, in which round, and how much. */
type Row = [u: Uid, side: number, obj: number, round: number, n: number];
export interface Whose { u: Uid; side: number; obj: number }
const book = (s: State): Record<string, Row[]> => (s.scen.$tally ??= {}) as unknown as Record<string, Row[]>;
export const whose = (s: State, u: Uid, obj: number): Whose => ({ u, side: u >= 0 ? s.units[u].side : -1, obj });
export function tallied(s: State, key: string, per: string, w: Whose): number {
  const l = (s.scen.$tally as Record<string, Row[]> | undefined)?.[key];
  if (!l) return 0;
  const p = per ? per.split(' ') : [];
  let n = 0;
  for (const r of l) if (p.every((k) => (k === 'unit' ? r[0] === w.u : k === 'party' ? r[1] === w.side : k === 'rival' ? r[1] !== w.side : k === 'object' ? r[2] === w.obj : r[3] === s.round))) n += r[4];
  return n;
}
export function tally(s: State, key: string, n: number, w: Whose): void {
  const l = (book(s)[key] ??= []), r = l.find((x) => x[0] === w.u && x[1] === w.side && x[2] === w.obj && x[3] === s.round);
  if (r) r[4] += n; else l.push([w.u, w.side, w.obj, s.round, n]);
}
/** Who did something, by its name: an Interact goes by the id of its act, and by the key and the kind of the object. Each combatant stands there once, the last one at the end, with the round. */
const deeds = (s: State): Record<string, [Uid, number][]> | undefined => s.scen.$did as unknown as Record<string, [Uid, number][]> | undefined;
export function did(s: State, key: string, u: Uid): void {
  const l = ((deeds(s) ?? ((s.scen.$did = {}) as unknown as Record<string, [Uid, number][]>))[key] ??= []), i = l.findIndex((x) => x[0] === u);
  if (i >= 0) l.splice(i, 1);
  l.push([u, s.round]);
}
/** Is a combatant "opening", "harvesting", or "Interacting with" it? They are if they did, or tried to, in their latest activation. */
export const busy = (s: State, key: string, u: Uid): boolean => !!deeds(s)?.[key]?.some((x) => x[0] === u && (x[1] === s.round || (x[1] === s.round - 1 && !s.units[u].acted && !s.units[u].acting)));
/** Why a shared limit is used up, or null. */
export function capNo(caps: Cap[] | undefined, path: string, c: ECtx): string | null {
  if (caps) for (const k of caps) if (tallied(c.s, k.key ?? path, k.per ?? '', whose(c.s, c.self, handy(c))) >= num(k.n, c)) return k.per?.includes('round') ? 'Not again this round.' : 'It has been done as often as it can be.';
  return null;
}
/** An act of an object counts its own limit for each user and each object: "once each round" here says nothing about the next lever. */
const led = (u: Unit, act: CAct, c: ECtx): Led => ledger(act.spec.limit!, `${act.path}@o${handy(c)}`, act.spec.uses === undefined ? null : () => num(act.spec.uses, c), { inst: null, u: u.id } as unknown as Entry, u.id, c);
export const usesNo = (s: State, u: Unit, act: CAct, c: ECtx): string | null => (spentTrig(s, led(u, act, c), null, act.path) ? 'Already done.' : null);
export const useOne = (g: G, u: Unit, act: CAct, c: ECtx): void => { if (act.spec.limit) mark(g, led(u, act, c), null, act.path, true); };
/** Does this act pick the object up? */
export function takes(act: CAct): boolean {
  let x = TAKES.get(act);
  if (x === undefined) { const t = JSON.stringify(act.spec.do); TAKES.set(act, (x = t.includes('"pickUp"') || t.includes('"how":"take"'))); }
  return x;
}
const TAKES = new WeakMap<CAct, boolean>();
/** Counts one use of an act with shared limits of its own. */
export function useCaps(s: State, caps: Cap[] | undefined, path: string, u: Uid, obj: number): void { if (caps?.some((k) => k.key === undefined)) tally(s, path, 1, whose(s, u, obj)); }

/* ------------------------------------------------------------- vocabulary */

/** Is this the Monster Group that a rule means: by its name, its number, one of its facts, the secondary objective that placed it, or the key of the op `arrive`? */
export const inGroup = (g: GroupState, k: string): boolean => g.name === k || String(g.n) === k || !!g.x?.[k] || g.x?.sec === k || g.x?.sent === k;
/** 13869 and 11025: the one party with Heroes who count within `r` inches of these objects, while no Monster is there, or -1. Nobody who is down counts. */
export function controls(s: State, k: string, r: number): number {
  let side = -1;
  const l = objsOf(s, k);
  for (const u of s.units) {
    if (!on(u) || u.hp <= 0 || u.still || (u.kind !== 'monster' && !mayContest(s, u)) || !l.some((o) => SPACE.nearObj(s, o.id, u, r, false))) continue;
    if (u.kind === 'monster' || (side >= 0 && side !== u.side)) return -1;
    side = u.side;
  }
  return side;
}
/** 10.4: the unit in which scenarios pay. */
Object.assign(VOC.constant, { coin: (c) => 2 + 4 * c.s.apl } satisfies typeof VOC.constant);
const at = (c: ECtx, f: (o: Obj) => any): any => { const i = handy(c), o = i < 0 ? undefined : objOf(c.s, i); return o ? f(o) : 0; };
Object.assign(VOC.fn, {
  o: { args: 1, run: (c: ECtx, k: string) => at(c, (o) => objFact(c.s, o, k)) },
  objs: { args: [1, 2], run: (c: ECtx, k: string, f?: string) => objsOf(c.s, k).filter((o) => !f || objFact(c.s, o, f)).length },
  /** With a fourth argument other than 0: as an Aura of that size around the object would reach (RC532 772). */
  nearObj: { args: [3, 4], run: (c: ECtx, u: Uid, k: string, r: number, wave?: number) => u >= 0 && objsOf(c.s, k).some((o) => SPACE.nearObj(c.s, o.id, c.s.units[u], r, false, !!wave)) },
  controls: { args: 2, run: (c: ECtx, k: string, r: number) => controls(c.s, k, r) },
  tally: { args: [1, 2], run: (c: ECtx, k: string, per?: string) => tallied(c.s, k, per ?? '', whose(c.s, c.self, handy(c))) },
  /** The quarter of the battlefield where the middle of this combatant is: 1 north-west, 2 north-east, 3 south-west, 4 south-east (11970). */
  quadrant: { args: 1, run: (c: ECtx, u: Uid) => { if (u < 0) return 0; const { w, h } = c.s.map, x = c.s.units[u], k = Math.max(1, x.sz); return 1 + (2 * (x.sq % w) + k > w ? 1 : 0) + (2 * Math.floor(x.sq / w) + k > h ? 2 : 0); } },
  /** Who did it last (see `busy`), or -1. With 'round': in this round. */
  lastTo: { args: [1, 2], run: (c: ECtx, k: string, w?: string) => { const x = deeds(c.s)?.[k]?.at(-1); return x && (w !== 'round' || x[1] === c.s.round) ? x[0] : -1; } },
} satisfies typeof VOC.fn);
Object.assign(VOC.member, {
  /** Does it carry the object with this key, or one of this kind? Without a word: anything. */
  bears: (c: ECtx, u: Uid, k?: string) => c.s.units[u].carry.some((i) => { const o = objOf(c.s, i); return !!o && (!k || o.key === k || o.kind === k); }),
  contests: (c: ECtx, u: Uid) => mayContest(c.s, c.s.units[u]),
  mayCarry: (c: ECtx, u: Uid) => mayCarry(c.s, c.s.units[u]),
  busy: (c: ECtx, u: Uid, k: string) => busy(c.s, k, u),
  /** What a tally counts for them, or with 'party' for their party. */
  tally: (c: ECtx, u: Uid, k: string, per?: string) => tallied(c.s, k, per ?? 'unit', whose(c.s, u, -1)),
  /** Is it in the Monster Group with this name, this fact, or this key of the op `arrive`? */
  inGroup: (c: ECtx, u: Uid, k: string) => { const g = c.s.groups[c.s.units[u].group - 1]; return !!g && inGroup(g, k); },
  /** Who leads this NPC (op escort), or -1. */
  guide: (c: ECtx, u: Uid) => Number(c.s.units[u].x?.with ?? -1),
} satisfies typeof VOC.member);
export { objCells };
