// Pressure Clocks (10.5.7): solo and cooperative play only. They advance at the end of a round, before the scenario looks at its own ending.
import { GROUND, type G, type Handler } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { canPlace, DIR_NAMES, distHalf, emptyOcc, nearestPlaces, terrKeyOf } from '../engine/geom.ts';
import { wakeGroup } from '../engine/move.ts';
import { moved, touch } from '../engine/query.ts';
import { area, G2, objCells, on } from '../engine/space.ts';
import { TAG, type Obj, type Sq, type State, type Zone } from '../engine/types.ts';
import { touchUsed } from '../engine/unit.ts';
import { NOISE, type Ctx } from '../engine/flow.ts';
import { addObj, lies } from './objects.ts';
import { DEF } from './registry.ts';
import { J } from './judge.ts';
import { CLOCK } from './setup.ts';

const fail = (s: State, why: string): void => { s.scen.$fail ??= why; };
const primaries = (s: State): Obj[] => s.objs.filter((o) => lies(o) && !!o.x?.primary);
const mid = (s: State): Sq => (s.map.h >> 1) * s.map.w + (s.map.w >> 1);
/** 14798: the nearest legal space to the centre of the battlefield, once all objectives are placed: not on the ground of any of them. */
const middle = (s: State): Sq => { const full = new Set(s.objs.filter(lies).flatMap(objCells)), g = G2(s), none = emptyOcc(g.w, g.h), at = mid(s); return canPlace(g, none, at, 1) && !full.has(at) ? at : nearestPlaces(g, none, 1, { sq: at, sz: 1 }, { ok: (q) => !full.has(q) })[0] ?? at; };
CLOCK.start = (a, id) => {
  if (id === 'clock.ritual') { a.s.scen.ritual = 0; a.add({ at: middle(a.s), key: 'pressure-ritual', kind: 'token', name: 'Pressure Ritual', acts: ['clock.ritual#act.calm'], x: { pass: true, guard: 0, clock: 1 } }); }
  if (id === 'clock.pursuit') a.s.scen.pursuit = 0;
};

/* ---------------------------------------------------------------- Collapse */

const marks = (s: State): Zone[] => s.zones.filter((z) => z.r === 'fx.clock.rubble');
const AURA = 3;
/** The squares of a marker's Aura. Like every Area of Effect, it stops at Blocking Terrain and solid floors (706, 739, R-329). */
const under = (s: State, at: Sq): Sq[] => area(s, { aura: AURA }, { at });
const spotOf = (z: Zone): Sq => z.v!.at;
function rubble(g: G, at: Sq): void {
  const s = g.s, cs = under(s, at), z: Zone = { id: g.id(), r: 'fx.clock.rubble', own: -1, side: -1, name: 'Collapse', cells: cs, until: { t: 'adventure' }, hazard: true, v: { at } };
  s.zones.push(z);
  s.patches.push({ id: g.id(), cells: cs, name: 'Collapse', zone: z.id, addTags: TAG.dangerous });
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
  g.emit('zone', { id: z.id, name: 'Collapse', by: -1, ent: 'clock.collapse', cells: cs, hazard: true, sq: at });
  // Collapsing terrain wakes the Resting Groups within 6" by itself (7626, D-628).
  NOISE.heard(g, cs, -1);
}
/** Every square of the Primary Objectives left on the battlefield lies in an Aura. */
function buried(s: State): void {
  const goals = primaries(s), cover = new Set(marks(s).flatMap((z) => z.cells));
  if (goals.length && goals.every((o) => objCells(o).every((c) => cover.has(c)))) fail(s, 'The Collapse has buried every Primary Objective that was left.');
}
/**
 * A wall shields the ground behind it only as long as it stands (706): when the ground changes, each Aura is measured again. A wall that lasts until
 * the end of the round goes after the clock has advanced and before the scenario is judged, so what lay behind it counts as buried in that same round.
 */
GROUND.follow = (g) => {
  const s = g.s; let news = false;
  if (s.scen.clock !== 'clock.collapse') return;
  for (const z of marks(s)) {
    if (z.v?.at === undefined) continue;
    const cs = under(s, z.v.at);
    if (cs.length === z.cells.length && cs.every((c, i) => c === z.cells[i])) continue;
    z.cells = cs; s.patches = s.patches.map((p) => (p.zone === z.id ? { ...p, cells: cs } : p)); news = true;
  }
  if (!news) return;
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
  if (s.phase === 'end') buried(s);
};
/** Squares beside a marker where another may be placed: on the board, on ground that can hold one, and not on a marker. */
function beside(s: State, at: Sq): { q: Sq; dir: number }[] {
  const { w, h } = s.map, x = at % w, y = (at / w) | 0, have = new Set(marks(s).map(spotOf)), g = G2(s), out: { q: Sq; dir: number }[] = [];
  [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].forEach(([a, b], dir) => { const p = x + a, r = y + b, q = r * w + p; if (p >= 0 && r >= 0 && p < w && r < h && !have.has(q) && g.type[q] < 2) out.push({ q, dir }); });
  return out;
}
function collapse(g: G): void {
  const s = g.s, w = s.map.w;
  if (s.round < 4) return;
  // R-53: only markers that have room for another beside them. Where none has, this advance has no effect.
  const every = marks(s), m = every.filter((z) => beside(s, spotOf(z)).length), goals = primaries(s), gap = (a: Sq, o: Obj): number => Math.min(...objCells(o).map((c) => distHalf(w, a, 1, c, 1)));
  if (!every.length) rubble(g, mid(s));
  else if (m.length && goals.length) {
    let d = 1e9; const all: { z: Zone; o: Obj }[] = [];
    for (const z of m) for (const o of goals) { const n = gap(spotOf(z), o); if (n < d) { d = n; all.length = 0; } if (n === d) all.push({ z, o }); }
    const p = all[g.rd(all.length, 'Collapse: which marker and objective', all.map((x) => `${x.o.name}`))], l = beside(s, spotOf(p.z));
    const n = Math.min(...l.map((x) => gap(x.q, p.o))), t = l.filter((x) => gap(x.q, p.o) === n); rubble(g, t[g.rd(t.length, 'Collapse: next marker', t.map((x) => DIR_NAMES[x.dir]))].q);
  } else if (m.length) {
    const z = m[g.rd(m.length, 'Collapse: next to which marker')], open = beside(s, spotOf(z)); for (;;) { const r = g.roll(8, 'Collapse: Random Direction') - 1, x = open.find((y) => y.dir === r); if (x) { rubble(g, x.q); break; } }
  }
  g.emit('clock', { id: 'clock.collapse', n: marks(s).length });
  buried(s);
}

/* ------------------------------------------------------------------- Swarm */

/** Has this Group a Monster on the battlefield? What is inert is terrain until it animates, and no Monster of a Group (14126, R-340). */
const alive = (s: State, n: number): boolean => s.groups[n - 1].units.some((i) => on(s.units[i]) && !s.units[i].still);
const named = (l: string[]): string => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')}, and ${l[l.length - 1]}`);
function swarm(g: G): void {
  const s = g.s;
  if (s.round >= 3) {
    const rest = s.groups.filter((x) => !x.awake && alive(s, x.n)), hot = (s.scen.swarmed ??= []) as number[];
    if (rest.length) {
      // Which one is not said: Random Determination (2.6.3).
      const x = rest[g.rd(rest.length, 'Swarm: which Resting Group wakes', rest.map((y) => y.name))];
      wakeGroup(g, x.n, 'clock.swarm');
      g.emit('clock', { id: 'clock.swarm', group: x.n, k: 'wakes' });
    } else {
      const l = s.groups.filter((x) => x.awake && alive(s, x.n) && !hot.includes(x.n)), hs = s.units.filter((u) => u.kind === 'hero' && on(u) && u.hp > 0);
      const near = (n: number): number => Math.min(1e9, ...s.groups[n - 1].units.map((i) => s.units[i]).filter(on).flatMap((m) => hs.map((h) => distHalf(s.map.w, m.sq, m.sz, h.sq, h.sz))));
      if (l.length) { const d = Math.min(...l.map((x) => near(x.n))), t = l.filter((x) => near(x.n) === d), x = t[g.rd(t.length, 'Swarm: which Awake Group', t.map((y) => y.name))]; hot.push(x.n); touch(s); g.emit('clock', { id: 'clock.swarm', group: x.n, k: 'bonus', text: `The Swarm spurs on ${named(x.units.map((i) => s.units[i]).filter(on).map((u) => u.name))}: from now on, the first attack of this Monster Group each round that damages a target deals 1 more damage.` }); }
    }
  }
  const def = DEF.of(s);
  // A party that has defeated every Group has beaten the Swarm (Q21).
  const left = s.groups.filter((x) => alive(s, x.n));
  if (s.round >= 8 && def && left.length && left.every((x) => x.awake) && !def.judge.done(new J(s, def, true))) fail(s, 'Every Monster Group is Awake, and the objective is not complete.');
}
/** The first attack each round that damages a target: marked when the damage has been dealt, for the Group (Swarm) or the enemy (Pursuit). */
const mark = (key: string, whole: boolean): Handler => (g, f) => {
  const s = g.s, c = f.v.c as Ctx, u = s.units[c.self];
  g.drop();
  if (!u) return;
  const l = whole && u.group ? s.groups[u.group - 1].units.map((i) => s.units[i]) : [u];
  for (const x of l) if (!x.used[key]) touchUsed(x, key);
};

export const OPS: Record<string, Handler> = {
  clockCollapse(g) { g.drop(); collapse(g); },
  clockSwarm(g) { g.drop(); swarm(g); },
  clockRitual(g) { const s = g.s, n = Number(s.scen.ritual ?? 0) + 1; g.drop(); s.scen.ritual = n; g.emit('clock', { id: 'clock.ritual', n, of: 6, text: `The Pressure Ritual advances to ${n} of 6.` }); if (n >= 6) fail(s, 'The Pressure Ritual has reached 6.'); },
  clockCalm(g) { const s = g.s, was = Number(s.scen.ritual ?? 0), n = Math.max(0, was - 1); g.drop(); s.scen.ritual = n; g.emit('clock', { id: 'clock.ritual', k: 'calm', n, of: 6, text: `The Pressure Ritual ${n < was ? 'goes back to' : 'stays at'} ${n} of 6.` }); },
  clockPursuit(g) {
    const s = g.s;
    g.drop();
    if (s.round >= 4) { const n = Number(s.scen.pursuit ?? 0) + 1; s.scen.pursuit = n; touch(s); g.emit('clock', { id: 'clock.pursuit', n, text: `The Pursuit rises to ${n}: the first attack of each enemy each round that damages a target deals ${n} more damage.` }); }
    if (s.round >= 8 && !s.units.some((u) => u.kind === 'hero' && u.at === 'escaped')) fail(s, 'No Hero has been extracted by the end of Round 8.');
  },
  clockSwarmHit: mark('round:swarm', true),
  clockPursuitHit: mark('round:pursuit', false),
};
export const FNS: Record<string, (c: ECtx, ...a: any[]) => any> = {
  /** Has this combatant's Group gained the Swarm bonus? */
  swarmed: (c) => (((c.s.scen.swarmed ?? []) as number[]).includes(c.s.units[c.self]?.group ?? -1) ? 1 : 0),
};
