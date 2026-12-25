// Monster Groups: placed at setup (9.2, 9.3, 10.6.6), held back for later, and sent by a scenario during play (11037).
import { defOps, type G } from '../engine/core.ts';
import { actor, enlist } from '../engine/actors.ts';
import { D } from '../engine/data.ts';
import { distHalf, nearestPlaces, canPlace } from '../engine/geom.ts';
import { putAt } from '../engine/battle.ts';
import { wakeGroup } from '../engine/move.ts';
import { group, stand } from '../engine/setup.ts';
import { G2, occ, on } from '../engine/space.ts';
import { moved, touch } from '../engine/query.ts';
import type { GroupState, Hostile, Json, Side, SizeCode, Sq, State, Uid, Unit } from '../engine/types.ts';
import { T } from './data.ts';
import { DEF } from './registry.ts';
import { roleOf, swarm } from './random.ts';

/** Legal places for a Monster of this size within `r` inches of a point, with a little room between the members of its Group. */
export function roomNear(s: State, at: Sq, sz: SizeCode, r: number, mates: Unit[] = []): Sq | null {
  const l = placesWithin(s, at, sz, r);
  if (!l.length) return null;
  const w = s.map.w, tight = (q: Sq): number => (mates.some((m) => distHalf(w, q, sz, m.sq, m.sz) <= 3) ? 3 : 0);
  return l.map((q, i) => ({ q, v: distHalf(w, q, sz, at, 1) + tight(q), i })).sort((a, b) => a.v - b.v || a.i - b.i)[0].q;
}
/** Every free place within `r` inches, nearest first. */
export function placesWithin(s: State, at: Sq, sz: SizeCode, r: number): Sq[] {
  const g = G2(s), o = occ(s), out: { q: Sq; d: number }[] = [];
  for (let q = 0; q < g.n; q++) { const d = distHalf(g.w, q, sz, at, 1); if (d <= r * 2 && canPlace(g, o, q, sz)) out.push({ q, d }); }
  return out.sort((a, b) => a.d - b.d || a.q - b.q).map((x) => x.q);
}
export interface Lay { units: { m: string; at?: Sq; name?: string; key?: string }[]; name: string; at: Sq; guard?: Sq; awake?: boolean; hostileToAll?: boolean; wait?: boolean; x?: Record<string, Json>; noCv?: boolean }
const naming = (s: State, m: string, own?: string): string => { const p = D.profile(m), n = s.units.filter((x) => x.key === m).length; return own ?? (n ? `${p.name} ${n + 1}` : p.name); };
/** Makes a Group before the adventure starts. `wait` keeps it off the board. */
export function layGroup(g: G, d: Lay): GroupState {
  const s = g.s, gr = group(s, d.name, d.guard ?? d.at, !!d.awake && !d.wait), mates: Unit[] = [];
  if (d.hostileToAll) gr.hostileToAll = true;
  gr.x = { ...(d.x ?? {}), ...(d.wait ? { wait: 1, wake: d.awake ? 1 : 0 } : {}) };
  for (const y of d.units) {
    const p = D.profile(y.m), u = enlist(s, actor(s, p, { side: 2, group: gr.n, name: naming(s, y.m, y.name), noCv: d.noCv }));
    if (y.key) (u.x ??= {}).key = y.key;
    if (d.wait) continue;
    const at = y.at ?? d.at, q = roomNear(s, at, p.sz, 3, mates) ?? nearestPlaces(G2(s), occ(s), p.sz, { sq: at, sz: 1 })[0];
    if (q === undefined) { u.at = 'gone'; continue; }
    stand(s, u, q); mates.push(u);
    g.emit('place', { u: u.id, sq: q, z: u.z, how: 'setup' });
  }
  g.emit('note', { k: 'groupMade', n: gr.n, name: gr.name, awake: gr.awake, wait: !!d.wait });
  return gr;
}
/** Groups with a Monster on the battlefield. */
export const groupsOn = (s: State): number => s.groups.filter((x) => x.units.some((i) => ['in', 'burrowed', 'swallowed'].includes(s.units[i].at))).length;
/** 11041: is this Group defeated? Those that still wait to deploy are not. */
export const beaten = (s: State, n: number): boolean => { const x = s.groups[n - 1]; return !!x && !x.x?.wait && x.units.every((i) => !['in', 'burrowed', 'swallowed', 'banished', 'reserve'].includes(s.units[i].at)); };

/** Sets whom a Group is hostile to. `side` is the party that 'party' means. */
export function setHostile(g: G, gr: GroupState, to: Hostile, side: Side, spare?: Side): void {
  const s = g.s, own = side === 1 ? 1 : 0;
  delete gr.mild; delete gr.hostileToAll;
  if (to === 'all') gr.hostileToAll = true;
  else if (to === 'none') gr.mild = ['all', 'all'];
  else if (to !== 'parties') gr.mild = (to === 'party') === (own === 0) ? ['', 'all'] : ['all', ''];
  if (spare !== undefined) gr.mild = spare ? ['', 'heroes'] : ['heroes', ''];
  touch(s); moved(s);
  const p = (i: number): string => s.parties[i]?.name ?? 'nobody', who = to === 'all' ? 'everyone' : to === 'none' ? 'nobody' : to === 'parties' ? (s.parties[1] ? 'both parties' : p(0)) : p(to === 'party' ? own : 1 - own);
  g.emit('note', { k: 'text', text: `${gr.name}: now hostile to ${who}${spare === undefined ? '' : `, but not to the Heroes of ${p(spare)}`}.` });
}

interface Late { t: 'group' | 'new'; n?: number; d?: Reinforce; sq: Sq; tried?: number }
const late = (s: State): Late[] => (s.scen.$late ??= []) as unknown as Late[];
/** A Group that was held back arrives. Without room within 2", it tries once more at the end of the next Monster Phase (11039). */
export function arriveGroup(g: G, n: number, sq: Sq, again = false): boolean {
  const s = g.s, gr = s.groups[n - 1], us = gr.units.map((i) => s.units[i]).filter((u) => u.at === 'reserve');
  if (!us.length) return false;
  if (groupsOn(s) >= 6) { g.emit('reinforce', { n, ok: false, why: 'Six Monster Groups are on the battlefield' }); return false; }
  const q0 = placesWithin(s, sq, us[0].sz, 2)[0];
  if (q0 === undefined) { if (!again) late(s).push({ t: 'group', n, sq }); g.emit('reinforce', { n, ok: false, why: again ? 'There is no room' : 'There is no room yet' }); return false; }
  if (gr.x) delete gr.x.wait;
  g.emit('reinforce', { n, ok: true, sq, name: gr.name });
  const mates: Unit[] = [];
  for (const u of us) { const q = roomNear(s, sq, u.sz, 3, mates) ?? nearestPlaces(G2(s), occ(s), u.sz, { sq, sz: 1 })[0]; if (q === undefined) continue; putAt(g, u, q, 'arrives'); u.acted = s.phase === 'monster'; mates.push(u); }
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
  /** Not within 3" of the point but exactly beside it, or anywhere within so many inches. */
  within?: number;
  /** May activate in the Monster Phase that is going on. */
  ready?: boolean;
  /** A bestiary Monster that is worth its printed CV after all. */
  cv?: boolean;
}
/** One reinforcement event (11037). Returns who arrived. */
export function reinforce(g: G, d: Reinforce, again = false): Uid[] {
  const s = g.s, no = (why: string): Uid[] => { g.emit('reinforce', { ok: false, why, key: d.key }); return []; };
  if (s.phase === 'monster' && s.opts.mode === 'pve') { const c = (s.scen.$sent ??= { r: 0, n: 0 }) as { r: number; n: number }; if (c.r !== s.round) { c.r = s.round; c.n = 0; } if (c.n >= 2) return no('Two reinforcement events have already resolved in this Monster Phase'); c.n++; }
  let gr = s.groups.find((x) => x.x?.sent === d.key);
  const live = !!gr && gr.units.some((i) => ['in', 'burrowed', 'swallowed'].includes(s.units[i].at));
  if (!live && groupsOn(s) >= 6) return no('Six Monster Groups are on the battlefield');
  const list = d.units.flatMap((x) => Array.from({ length: swarm(s, x.m, x.n, !!DEF.of(s)?.minionSwarm) }, () => x.m));
  if (list.length && placesWithin(s, d.sq, D.profile(list[0]).sz, 2)[0] === undefined) { if (!again) late(s).push({ t: 'new', d, sq: d.sq }); return no(again ? 'There is no room' : 'There is no room yet'); }
  if (!gr) { gr = group(s, d.name ?? D.profile(list[0]).name, d.guard ?? d.sq, d.awake !== false); gr.x = { sent: d.key }; if (d.hostileToAll) gr.hostileToAll = true; if (d.hostile) setHostile(g, gr, d.hostile, d.side ?? 0); }
  const out: Uid[] = [], mates = gr.units.map((i) => s.units[i]).filter(on);
  g.emit('reinforce', { ok: true, n: gr.n, sq: d.sq, name: gr.name, key: d.key });
  for (const m of list) {
    if ((d.cap !== undefined || roleOf(m) === 'Minion') && gr.units.filter((i) => on(s.units[i]) && (d.cap !== undefined || roleOf(s.units[i].key) === 'Minion')).length >= (d.cap ?? 6)) break;
    if (d.total !== undefined && gr.units.length >= d.total) break;
    const p = D.profile(m), q = d.within !== undefined ? placesWithin(s, d.sq, p.sz, d.within)[0] : roomNear(s, d.sq, p.sz, 3, mates) ?? undefined;
    if (q === undefined) continue;
    // 11039: a bestiary Monster that a rule sends is worth nothing. The scenario's own Monsters keep their printed CV.
    const u = enlist(s, actor(s, p, { side: 2, group: gr.n, name: naming(s, m), noCv: !(T.own.has(m) || d.cv) }));
    putAt(g, u, q, 'reinforce');
    u.acted = s.phase === 'monster' ? !d.ready : false;
    out.push(u.id); mates.push(u);
  }
  if (gr.awake === false && d.awake !== false) wakeGroup(g, gr.n, 'reinforced');
  return out;
}
defOps({
  /** End of the Monster Phase: placements that found no room try once more. */
  'x:late'(g) { const l = late(g.s).splice(0); g.drop(); for (const x of l) if (x.t === 'group') arriveGroup(g, x.n!, x.sq, true); else reinforce(g, x.d!, true); },
});
