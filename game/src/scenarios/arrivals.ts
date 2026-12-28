// Monster Groups: placed at setup (9.2, 9.3, 10.6.6), held back for later, and sent by a scenario during play (11037).
import { defOps, take, type G, type Handler } from '../engine/core.ts';
import { C } from '../engine/content.ts';
import type { ECtx } from '../engine/expr.ts';
import { actor, enlist } from '../engine/actors.ts';
import { D } from '../engine/data.ts';
import type { Ctx } from '../engine/flow.ts';
import { adjacent, distHalf, level, near2, nearestPlaces, canPlace } from '../engine/geom.ts';
import { putAt } from '../engine/battle.ts';
import { wakeGroup } from '../engine/move.ts';
import { group, stand } from '../engine/setup.ts';
import { attach } from '../engine/unit.ts';
import { G2, occ, on } from '../engine/space.ts';
import { moved, touch } from '../engine/query.ts';
import type { GroupState, Hostile, Json, Op, Side, SizeCode, Sq, State, Uid, Unit } from '../engine/types.ts';
import { T } from './data.ts';
import { DEF } from './registry.ts';
import { groupSpots, markRoom } from './placing.ts';
import { roleOf, swarm } from './random.ts';
import type { SpotSpec } from './types.ts';

/** Legal places for a Monster of this size within `r` inches of a point, with a little room between the members of its Group. `ok`: only these. */
export function roomNear(s: State, at: Sq, sz: SizeCode, r: number, mates: Unit[] = [], ok?: ReadonlySet<Sq> | null): Sq | null {
  const l = placesWithin(s, at, sz, r).filter((q) => !ok || ok.has(q));
  if (!l.length) return null;
  const w = s.map.w, tight = (q: Sq): number => (mates.some((m) => distHalf(w, q, sz, m.sq, m.sz) <= 3) ? 3 : 0);
  return l.map((q, i) => ({ q, v: distHalf(w, q, sz, at, 1) + tight(q), i })).sort((a, b) => a.v - b.v || a.i - b.i)[0].q;
}
/** Every free place within `r` inches, nearest first; `of`: the size of what stands at `at`, whose nearest square counts. */
export function placesWithin(s: State, at: Sq, sz: SizeCode, r: number, of: SizeCode = 1): Sq[] {
  const g = G2(s), o = occ(s), out: { q: Sq; d: number }[] = [];
  for (let q = 0; q < g.n; q++) { const d = distHalf(g.w, q, sz, at, of); if (d <= near2(r) && canPlace(g, o, q, sz)) out.push({ q, d }); }
  return out.sort((a, b) => a.d - b.d || a.q - b.q).map((x) => x.q);
}
/** Somebody who has room goes first, so that a Large Monster without room holds back nobody else: "delay that placement" (11037). */
const leading = <X>(l: X[], room: (x: X) => Sq[]): X[] | null => {
  const k = l.findIndex((x) => room(x).length > 0);
  return k < 0 ? null : [l[k], ...l.slice(0, k), ...l.slice(k + 1)];
};
/** Adjacent places (469: they overlap, where what stood there is gone, or neighbour; 2.6: LOS, and no more than 1" of height), nearest first. With none of them free, the nearest within 3" (R-322). */
const placesBeside = (s: State, of: { sq: Sq; sz: SizeCode; z: number }, sz: SizeCode): Sq[] => { const g = G2(s), l = placesWithin(s, of.sq, sz, 3, of.sz), a = l.filter((q) => distHalf(g.w, q, sz, of.sq, of.sz) === 0 || adjacent(g, q, sz, level(g, q, sz), of.sq, of.sz, of.z)); return a.length ? a : l; };
/** Places within the printed distance or, with none of them free, the nearest within 3" (R-322). */
const placesNear = (s: State, at: Sq, sz: SizeCode, r: number): Sq[] => { const l = placesWithin(s, at, sz, r); return l.length ? l : placesWithin(s, at, sz, 3); };
/** Places that touch the edge of the battlefield on which `at` lies, those within 3" of it with room between them first, and then the nearest (12223). */
function placesRim(s: State, at: Sq, sz: SizeCode, mates: Unit[]): Sq[] {
  const { w, h } = s.map, x = at % w, y = (at / w) | 0;
  const l = placesWithin(s, at, sz, w + h).filter((q) => (x === 0 && q % w === 0) || (x === w - 1 && (q % w) + sz >= w) || (y === 0 && q < w) || (y === h - 1 && ((q / w) | 0) + sz >= h)), q = roomNear(s, at, sz, 3, mates, new Set(l));
  return q === null ? l : [q, ...l.filter((c) => c !== q)];
}
export interface Lay { /** The terms of its place, for each of its Monsters. */ spot?: SpotSpec; /** The board's mark it starts at, whose printed distances hold for each of its Monsters (7680). */ mark?: string; units: { m: string; at?: Sq; name?: string; key?: string; primary?: boolean; /** A party has chosen `at`: exactly there, however near another of them stands. */ exact?: boolean }[]; name: string; at: Sq; guard?: Sq; awake?: boolean; hostileToAll?: boolean; wait?: boolean; x?: Record<string, Json>; noCv?: boolean }
/** The printed name of a Monster, or the one that this scenario tells it apart by. */
export const calls = (s: State, m: string): string => DEF.of(s)?.names?.[m] ?? D.profile(m).name;
const naming = (s: State, m: string, own?: string): string => { const p = calls(s, m), n = s.units.filter((x) => x.key === m).length; return own ?? (n ? `${p} ${n + 1}` : p); };
/** Makes a Group before the adventure starts. `wait` keeps it off the board. A big Monster with a mark of its own size stands exactly there. */
export function layGroup(g: G, d: Lay): GroupState {
  const s = g.s, gr = group(s, d.name, d.guard ?? d.at, !!d.awake && !d.wait), mates: Unit[] = [];
  if (d.hostileToAll) gr.hostileToAll = true;
  gr.x = { ...(d.x ?? {}), ...(d.wait ? { wait: 1, wake: d.awake ? 1 : 0 } : {}) };
  // By the size of the Monster, and before the first of them stands: a distance to 'monsters' is one to those of other Groups. Without terms of the
  // scenario's own, or with a start that breaks them, the printed distances of the Group's mark hold for each Monster (7680).
  const may = new Map<SizeCode, Set<Sq> | null>();
  if ((d.spot || d.mark) && !d.wait) for (const y of d.units) { const sz = D.profile(y.m).sz; if (!may.has(sz)) may.set(sz, (d.spot ? groupSpots(s, d.spot, d.at, sz) : null) ?? (d.mark ? markRoom(s, d.mark, d.at, sz) : null)); }
  for (const y of d.units) {
    const p = D.profile(y.m), u = enlist(s, actor(s, p, { side: 2, group: gr.n, name: naming(s, y.m, y.name), noCv: d.noCv }));
    if (y.key) (u.x ??= {}).key = y.key;
    if (y.primary) (u.x ??= {}).primaryTarget = 1;
    if (d.wait) continue;
    const at = y.at ?? d.at, drawn = y.at !== undefined && p.sz > 1 && Object.values(s.map.marks).some((c) => c[0] === at && c.length === p.sz * p.sz) && canPlace(G2(s), occ(s), at, p.sz, -1), ok = y.at === undefined ? may.get(p.sz) : null;
    // The terms of the place go before the 3" of 7600, as far as 6" away.
    const exact = (y.exact || (ok?.has(at) && !mates.length)) && canPlace(G2(s), occ(s), at, p.sz, -1), q = drawn || exact ? at : (ok ? roomNear(s, at, p.sz, 3, mates, ok) ?? roomNear(s, at, p.sz, 6, mates, ok) : null) ?? roomNear(s, at, p.sz, 3, mates) ?? nearestPlaces(G2(s), occ(s), p.sz, { sq: at, sz: 1 })[0];
    if (q === undefined) { u.at = 'gone'; continue; }
    stand(s, u, q); mates.push(u);
    g.emit('place', { u: u.id, sq: q, z: u.z, how: 'setup' });
  }
  g.emit('note', { k: 'groupMade', n: gr.n, name: gr.name, awake: gr.awake, wait: !!d.wait });
  return gr;
}
/** Groups with a Monster on the battlefield. */
export const groupsOn = (s: State): number => s.groups.filter((x) => x.units.some((i) => ['in', 'burrowed', 'swallowed'].includes(s.units[i].at))).length;
/** Does a Monster wait for room, to join this Group or with all of it? */
export const awaited = (s: State, n: number): boolean => ((s.scen.$late ?? []) as unknown as Late[]).some((y) => (y.t === 'group' ? y.n === n : y.t === 'new' && y.d!.key === s.groups[n - 1]?.x?.sent));
/** 11041: is this Group defeated? Not while one of its Monsters still waits to deploy or to join it. */
export const beaten = (s: State, n: number): boolean => { const x = s.groups[n - 1]; return !!x && !x.x?.wait && !awaited(s, n) && x.units.every((i) => !['in', 'burrowed', 'swallowed', 'banished', 'reserve'].includes(s.units[i].at)); };

/** Sets whom a Group is hostile to. `side` is the party that 'party' means. */
export function setHostile(g: G, gr: GroupState, to: Hostile, side: Side, spare?: Side): void {
  const s = g.s, own = side === 1 ? 1 : 0;
  delete gr.mild; delete gr.hostileToAll;
  for (const i of gr.units) if (s.units[i].x?.riled) delete s.units[i].x!.riled;
  if (to === 'all') gr.hostileToAll = true;
  else if (to === 'none') gr.mild = ['all', 'all'];
  else if (to !== 'parties') gr.mild = (to === 'party') === (own === 0) ? ['', 'all'] : ['all', ''];
  if (spare !== undefined) gr.mild = spare ? ['', 'all'] : ['all', ''];
  touch(s); moved(s);
  const p = (i: number): string => s.parties[i]?.name ?? 'nobody', who = to === 'all' ? 'everyone' : to === 'parties' ? (s.parties[1] ? 'both parties' : p(0)) : p(to === 'party' ? own : 1 - own);
  if (to === 'none') { g.emit('note', { k: 'text', text: `${gr.name}: at peace with everybody.` }); return; }
  g.emit('note', { k: 'text', text: `${gr.name}: now hostile to ${who}${spare === undefined ? '' : `, but not to ${p(spare)}`}.` });
}

/** `r`: the round in whose Monster Phase it was tried. The next Monster Phase is that of a later round. */
export interface Late { t: 'group' | 'new' | 'object'; n?: number; d?: Reinforce; /** A marker or an objective: its op, and what the op knew. */ o?: Op; c?: Ctx; path?: string; sq: Sq; r: number }
/** Set by things.ts: a marker or an objective that has waited. */
export const LATE: { object: (g: G, x: Late) => void } = { object: () => {} };
export const late = (s: State): Late[] => (s.scen.$late ??= []) as unknown as Late[];
export const tried = (s: State): number => (s.phase === 'monster' ? s.round : 0);
/** A Group that was held back arrives. Whoever has no room within 3" of the point (R-322) tries once more at the end of the next Monster Phase, and then never again (11037). */
export function arriveGroup(g: G, n: number, sq: Sq, again = false): boolean {
  const s = g.s, gr = s.groups[n - 1], us = gr.units.map((i) => s.units[i]).filter((u) => u.at === 'reserve');
  if (!us.length) return false;
  const no = (why: string, last: boolean): boolean => {
    if (last) { for (const u of us) u.at = 'gone'; if (gr.x) delete gr.x.wait; moved(s); touch(s); } else late(s).push({ t: 'group', n, sq, r: tried(s) });
    g.emit('reinforce', { n, ok: false, why });
    return false;
  };
  // The rest of a Group that stands already makes no seventh.
  if (groupsOn(s) >= 6 && !gr.units.some((i) => ['in', 'burrowed', 'swallowed'].includes(s.units[i].at))) return no('Six Monster Groups are on the battlefield', true);
  const line = leading(us, (u) => placesWithin(s, sq, u.sz, 3));
  if (!line) return no(again ? 'There is no room' : 'There is no room yet', again);
  if (gr.x) delete gr.x.wait;
  g.emit('reinforce', { n, ok: true, sq, name: us.length > 1 ? gr.name : us[0].name.replace(/ \d+$/, '') });
  const mates: Unit[] = gr.units.map((i) => s.units[i]).filter(on);
  let rest = 0;
  for (const u of line) { const q = roomNear(s, sq, u.sz, 3, mates); if (q === null) { if (again) u.at = 'gone'; else rest++; continue; } putAt(g, u, q, 'arrives'); u.acted = s.phase === 'monster'; mates.push(u); }
  if (rest) late(s).push({ t: 'group', n, sq, r: tried(s) });
  if (gr.x?.wake) wakeGroup(g, n, 'arrives');
  return true;
}
export interface Reinforce {
  /** The scenario rule that sends them: Monsters of the same rule share one Group. */
  key: string;
  units: { m: string; n: number }[];
  sq: Sq;
  name?: string;
  awake?: boolean;
  guard?: Sq;
  hostileToAll?: boolean;
  /** Whom they are hostile to, and what 'party' means there. */
  hostile?: Hostile;
  side?: Side;
  /** Most of this rule on the board at once: 6 Minions when nothing is said (10.6.8), and else so many of any kind. */
  cap?: number;
  /** Most of this rule in the whole adventure. */
  total?: number;
  /** Not within 3" of the point but anywhere within so many inches. */
  within?: number;
  /** Adjacent to whatever has this size and height at `sq`. */
  beside?: { sz: SizeCode; z: number };
  /** Touching the edge of the battlefield on which `sq` lies. */
  rim?: boolean;
  /** A rule that each of them has for the adventure, also whoever had to wait for room. */
  rule?: string;
  /** May activate in the Monster Phase that is going on. */
  ready?: boolean;
  /** A bestiary Monster that is worth its printed CV after all. */
  cv?: boolean;
  /** Those of an earlier event that found no room: Minion Swarm has counted already. */
  rest?: boolean;
  /** A party that may ignore the event has been asked (15452). */
  asked?: boolean;
}
const swarmed = (s: State, d: Reinforce): string[] => d.units.flatMap((x) => Array.from({ length: d.rest ? x.n : swarm(s, x.m, x.n, !!DEF.of(s)?.minionSwarm) }, () => x.m));
/** Hidden Ferry (15452): the party that may still ignore the first reinforcement event of this adventure. */
export function ferry(s: State, said: readonly number[] = []): { side: Side; ent: string } | null {
  const l = ((s.scen.carried as Record<string, unknown> | undefined)?.ferry ?? []) as { side: Side; n: number; ent: string }[], used = Number(s.scen.$ferry ?? 0);
  return l.find((x) => used < x.n && !said.includes(x.side)) ?? null;
}
/** Where the first of them may stand: within 3" of the point, as all of them (R-322). */
const opening = (s: State, d: Reinforce) => (m: string): Sq[] => { const sz = D.profile(m).sz; if (d.rim && !placesRim(s, d.sq, sz, []).length) return []; return d.beside ? placesBeside(s, { sq: d.sq, ...d.beside }, sz) : placesNear(s, d.sq, sz, d.within ?? 3); };
/** As many as may ever come have come (12583, 13579), or as many as may stand at once stand (10.6.8): the event would place nobody, so there is none. */
export function spent(s: State, d: Reinforce): boolean {
  const gr = s.groups.find((x) => x.x?.sent === d.key);
  if (!gr) return false;
  if (d.total !== undefined && gr.units.length >= d.total) return true;
  const minion = (m: string): boolean => d.cap !== undefined || roleOf(m) === 'Minion';
  return d.units.length > 0 && d.units.every((x) => minion(x.m)) && gr.units.filter((i) => on(s.units[i]) && minion(s.units[i].key)).length >= (d.cap ?? 6);
}
/** Why this event cannot resolve now, or null. */
export function reinforceNo(s: State, d: Reinforce, again = false): string | null {
  if (!again && s.phase === 'monster' && s.opts.mode === 'pve') { const c = s.scen.$sent as { r: number; n: number } | undefined; if (c?.r === s.round && c.n >= 2) return 'Two reinforcement events have already resolved in this Monster Phase'; }
  const gr = s.groups.find((x) => x.x?.sent === d.key), live = !!gr && gr.units.some((i) => ['in', 'burrowed', 'swallowed'].includes(s.units[i].at));
  if (!live && groupsOn(s) >= 6) return 'Six Monster Groups are on the battlefield';
  const l = swarmed(s, d);
  return l.length && !leading(l, opening(s, d)) ? 'There is no room' : null;
}
/** One reinforcement event (11037). Returns who arrived: nobody yet, if a party has to be asked first (15452). */
export function reinforce(g: G, d: Reinforce, again = false): Uid[] {
  const s = g.s, no = (why: string): Uid[] => { g.emit('reinforce', { ok: false, why, key: d.key }); return []; };
  // Whoever cannot come is no reinforcement event: nothing is told, none of the two of a Monster Phase is used (14812), and no party is asked (15452).
  if (spent(s, d)) return [];
  const why = reinforceNo(s, d, again);
  if (why === 'There is no room' && !again) { late(s).push({ t: 'new', d, sq: d.sq, r: tried(s) }); return no('There is no room yet'); }
  if (why) return no(why);
  // An event that found no room before has not been asked about: it places its first Monsters only now.
  if (!d.asked && ferry(s)) { g.then('ferry', { d, again }); return []; }
  // 14812: only events that resolve count, and what waits for room belongs to the event that sent it.
  if (!again && s.phase === 'monster' && s.opts.mode === 'pve') { const c = (s.scen.$sent ??= { r: 0, n: 0 }) as { r: number; n: number }; if (c.r !== s.round) { c.r = s.round; c.n = 0; } c.n++; }
  let gr = s.groups.find((x) => x.x?.sent === d.key);
  const all = swarmed(s, d), list = leading(all, opening(s, d)) ?? all, rest: Record<string, number> = {};
  if (!gr) { gr = group(s, d.name ?? calls(s, list[0]), d.guard ?? d.sq, d.awake !== false); gr.x = { sent: d.key }; if (d.hostileToAll) gr.hostileToAll = true; if (d.hostile) setHostile(g, gr, d.hostile, d.side ?? 0); }
  const out: Uid[] = [], mates = gr.units.map((i) => s.units[i]).filter(on);
  g.emit('reinforce', { ok: true, n: gr.n, sq: d.sq, name: list.length === 1 && !d.name ? calls(s, list[0]) : gr.name, key: d.key });
  for (const m of list) {
    if ((d.cap !== undefined || roleOf(m) === 'Minion') && gr.units.filter((i) => on(s.units[i]) && (d.cap !== undefined || roleOf(s.units[i].key) === 'Minion')).length >= (d.cap ?? 6)) break;
    if (d.total !== undefined && gr.units.length >= d.total) break;
    const p = D.profile(m), q = d.rim ? placesRim(s, d.sq, p.sz, mates)[0] : d.beside ? placesBeside(s, { sq: d.sq, ...d.beside }, p.sz)[0] : d.within !== undefined ? placesNear(s, d.sq, p.sz, d.within)[0] : roomNear(s, d.sq, p.sz, 3, mates) ?? undefined;
    if (q === undefined) { rest[m] = (rest[m] ?? 0) + 1; continue; }
    // 11039: a bestiary Monster that a rule sends is worth nothing. The scenario's own Monsters keep their printed CV.
    const u = enlist(s, actor(s, p, { side: 2, group: gr.n, name: naming(s, m), noCv: !(T.own.has(m) || d.cv) }));
    putAt(g, u, q, 'reinforce');
    if (d.rule) attach(g, u, d.rule, -1, { t: 'adventure' });
    u.acted = s.phase === 'monster' ? !d.ready : false;
    out.push(u.id); mates.push(u);
  }
  if (gr.awake === false && d.awake !== false) wakeGroup(g, gr.n, 'reinforced');
  if (!again && Object.keys(rest).length) late(s).push({ t: 'new', d: { ...d, rest: true, asked: true, units: Object.entries(rest).map(([m, n]) => ({ m, n })) }, sq: d.sq, r: tried(s) });
  return out;
}
defOps({
  /** 15452: each party with a Hidden Ferry may ignore this event, the second one when the first lets it come. v: { d, again }. */
  ferry(g, f) {
    const s = g.s, v = f.v as { d: Reinforce; again: boolean; said?: number[]; by?: { side: Side; ent: string }; $?: unknown };
    const ignore = (ent: string): void => { s.scen.$ferry = Number(s.scen.$ferry ?? 0) + 1; g.drop(); g.emit('reinforce', { ok: false, why: `${C.name(ent)}: ignored`, key: v.d.key }); };
    if (f.step === 1) {
      f.step = 0;
      if ((take(f) as string[])[0] === 'yes') return ignore(v.by!.ent);
      (v.said ??= []).push(v.by!.side);
    }
    // What cannot resolve is no event to ignore.
    const by = reinforceNo(s, v.d, v.again) ? null : ferry(s, v.said), p = by ? s.parties[by.side] : null;
    if (by && !p) return ignore(by.ent);
    if (by && p) { v.by = by; f.step = 1; return g.ask(by.side, 'pick', p.leader, `${C.name(by.ent)}: ignore these reinforcements?`, [{ id: 'yes', label: 'Ignore them' }, { id: 'no', label: 'Let them come' }], { ent: by.ent, ctx: { suggest: 'yes' } }); }
    g.drop();
    if (v.said) s.scen.$ferry = Number(s.scen.$ferry ?? 0) + 1;
    reinforce(g, v.said ? { ...v.d, asked: true } : v.d, v.again);
  },
});
/** An NPC (11031): of no party and no Group, without activations. The rule with the id of its profile, if there is one, says what a Hero beside it can do. */
export interface Npc { m: string; at: Sq; name?: string; key?: string; /** Monsters attack it. */ prey?: boolean; /** Coins to the party that leads it off the battlefield, and the Secondary Objective that it belongs to. */ worth?: number; sec?: string; rules?: string[] }
export function placeNpc(g: G, d: Npc): Unit | null {
  const s = g.s, p = D.profile(d.m), u = enlist(s, actor(s, p, { side: 2, name: d.name ?? p.name })), q = nearestPlaces(G2(s), occ(s), p.sz, { sq: d.at, sz: 1 })[0];
  u.kind = 'npc'; u.mon = null; u.apMax = u.ap = 0;
  u.x = { ...u.x, ...(d.key ? { key: d.key } : {}), ...(d.prey ? { prey: 1 } : {}), ...(d.worth ? { worth: d.worth } : {}), ...(d.sec ? { sec: d.sec } : {}) };
  if (q === undefined) { u.at = 'gone'; return null; }
  for (const r of [d.m, ...(d.rules ?? [])]) if (C.rules.has(r)) attach(g, u, r, -1, { t: 'adventure' });
  if (s.phase === 'setup') { stand(s, u, q); moved(s); touch(s); g.emit('place', { u: u.id, sq: q, z: u.z, how: 'setup' }); } else putAt(g, u, q, 'arrives');
  return u;
}
/** Is there anything for `core.arrivals` to do? Without it, the rule would stand in the order of simultaneous effects (3.6) for nothing. */
export const FNS = {
  dueNow: (c: ECtx): number => (c.s.groups.some((x) => x.x?.wait && x.x.round === c.s.round) ? 1 : 0),
  lateNow: (c: ECtx): number => ((c.s.scen.$late as unknown as Late[] | undefined)?.some((x) => x.r !== c.s.round) ? 1 : 0),
};
/** The rule `core.arrivals`. */
export const OPS: Record<string, Handler> = {
  /** End of the Monster Phase: placements that found no room try once more, in the phase after the one that failed (11039). */
  arriveLate(g) {
    const s = g.s, l = late(s), due = l.filter((x) => x.r !== s.round);
    g.drop();
    if (!due.length) return;
    (s.scen as Record<string, unknown>).$late = l.filter((x) => x.r === s.round);
    for (const x of due) if (x.t === 'group') arriveGroup(g, x.n!, x.sq, true); else if (x.t === 'object') LATE.object(g, x); else reinforce(g, x.d!, true);
  },
  /** Start of the round: Random Monster Groups whose instruction names it (12649). */
  arriveDue(g) {
    const s = g.s, due = s.groups.filter((x) => x.x?.wait && x.x.round === s.round);
    g.drop();
    for (const x of due) {
      const at = DEF.of(s)?.random?.[Number(x.x!.idx ?? -1)]?.edge?.(g);
      const { w, h } = s.map, mids = [w >> 1, (h >> 1) * w + w - 1, (h - 1) * w + (w >> 1), (h >> 1) * w];
      arriveGroup(g, x.n, at ?? mids[g.rd(4, 'battlefield edge', ['the north edge', 'the east edge', 'the south edge', 'the west edge'])]);
    }
  },
};
