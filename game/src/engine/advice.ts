// What a player wants to know before committing: whom a question about targets allows, what an area covers, the way to somebody out of reach, and what
// a Reaction or a Luck Point is worth. Every number comes from the same functions as the rules. Ask with a view (viewFor), and nothing hidden shows.
import type { AdviceApi, Approach, MoveMap } from './api.ts';
import { aimView, rangeOf, targetNo, weaponNo } from './attack.ts';
import { apFor } from './battle.ts';
import { bandsFlat, distHalf, level } from './geom.ts';
import { actionNo, area, attackWays, path, reachFor, selects, type Way } from './legal.ts';
import { EXITS, moveNo } from './move.ts';
import { attackOdds } from './odds.ts';
import { moved, shareIx } from './query.ts';
import { G2, on } from './space.ts';
import { freeAp, helpless, isFoe, profile, reachOf } from './unit.ts';
import type { Half, Sq, State, Uid, Unit } from './types.ts';

/** A copy for looking, in which one combatant is another object, free to be put somewhere else. */
export function ghostOf(s: State, id: Uid): { g: State; me: Unit; at: (sq: Sq, z?: number) => void } {
  const me: Unit = { ...s.units[id], x: { ...s.units[id].x } }, units = s.units.slice(), g: State = { ...s, units };
  units[id] = me;
  shareIx(s, g);
  return { g, me, at: (sq, z) => { me.sq = sq; me.z = z ?? level(G2(g), sq, me.sz); moved(g); } };
}

/* ------------------------------------------------- the way to somebody out of reach */

/** In the order in which equals are preferred. */
const MODES: readonly MoveMap['mode'][] = ['walk', 'shift', 'fly', 'swim'];
/** How many more squares are looked at for one without Cover, once there is a legal one, and how often a rule may refuse an attack before it is given up. */
const FURTHER = 40, REFUSALS = 6;
/** An attack during the search: how far it reaches, and the squares found so far. */
interface Seek { y: Way; melee: boolean; far: Half; first: Sq; clear: Sq; more: number; no: number }

/**
 * The cheapest Move or Shift, and the attack that follows. Least AP comes first. Among equals: the least that it sets off (Reflex Attacks, waking
 * Groups, Terrain Checks, and hazards), then the most expected damage, and then the shortest way.
 */
export function approach(s: State, id: Uid, target: Uid): Approach | null {
  const u = s.units[id], t = s.units[target];
  if (!u || !t || id === target || !on(u) || !on(t) || helpless(s, u) || !isFoe(s, u, t)) return null;
  const free = freeAp(u), w = s.map.w, { g, me, at } = ghostOf(s, id), was = Number(u.x?.moved ?? 0);
  const ways = attackWays(s, u).filter((y) => !weaponNo(s, u, { ...y.d, t: [] })), found: { mode: MoveMap['mode']; y: Way; sq: Sq; ap: number; avg: number }[] = [];
  for (const mode of ways.length ? MODES : []) {
    const pay = apFor(s, u, mode === 'shift' ? 'shift' : 'move');
    if (pay > free || moveNo(s, u, mode, { act: 1 })) continue;
    const r = reachFor(s, u, mode);
    me.ap = u.ap - pay;
    let open = ways.map((y): Seek => { const p = profile(s, u, y.d.w, y.d.nat, y.d.how); return { y, melee: p.melee, far: p.melee ? reachOf(s, u, p) : rangeOf(s, u, p), first: -1, clear: -1, more: FURTHER, no: REFUSALS }; });
    const all = open;
    for (const sq of r.order) {
      if (!open.length) break;
      if (sq === u.sq) continue;
      const near = bandsFlat(w, sq, u.sz, t.sq, t.sz), d = distHalf(w, sq, u.sz, t.sq, t.sz), l = open.filter((x) => (x.melee ? near <= x.far : d <= x.far));
      if (!l.length || EXITS.heldNo(s, u, sq)) continue;
      at(sq);
      if (mode !== 'shift') me.x!.moved = was + r.cost[sq] / 2;
      for (const x of l) {
        const a = { ...x.y.d, t: [target] };
        if (targetNo(g, me, t, a)) { if (x.first >= 0) x.more--; continue; }
        if (x.first < 0 && actionNo(g, id, { k: 'attack', ...a })) { x.no--; continue; }
        if (x.first < 0) x.first = sq; else x.more--;
        if (x.melee || !aimView(g, me, t, a).cover) x.clear = sq;
      }
      open = open.filter((x) => x.clear < 0 && x.more > 0 && x.no > 0);
    }
    for (const x of all) for (const sq of new Set([x.first, x.clear])) if (sq >= 0) {
      at(sq);
      if (mode !== 'shift') me.x!.moved = was + r.cost[sq] / 2;
      const a = { ...x.y.d, t: [target] }, ap = pay + apFor(g, me, 'attack', { tgt: target });
      if (actionNo(g, id, { k: 'attack', ...a })) continue;
      found.push({ mode, y: x.y, sq, ap, avg: Math.round(attackOdds(g, me, a, t).avg * 4) / 4 });
    }
  }
  const routes = new Map<string, Approach['path'] | null>();
  let best: { a: Approach; key: number[] } | null = null;
  for (const x of found.sort((a, b) => a.ap - b.ap)) {
    if (best && x.ap > best.a.ap) break;
    const k = `${x.mode}${x.sq}`;
    if (!routes.has(k)) { const p = path(s, id, x.mode, x.sq); routes.set(k, p && !actionNo(s, id, x.mode === 'shift' ? { k: 'shift', path: p.path } : { k: 'move', mode: x.mode, path: p.path }) ? p : null); }
    const p = routes.get(k);
    if (!p) continue;
    const key = [p.provokes.length + p.wakes.length + p.risks.length, -x.avg, p.cost], i = best ? key.findIndex((v, j) => v !== best!.key[j]) : 0;
    if (!best || (i >= 0 && key[i] < best.key[i])) best = { a: { mode: x.mode, path: p, button: x.y.id, label: x.y.label, ap: x.ap }, key };
  }
  return best && best.a;
}

export const advice: AdviceApi = { selects, area, approach };
/** The same questions about whatever `now` returns, in the form in which the interface asks them (Query in src/ui/session.ts). */
export function bindAdvice(now: () => State): { [K in keyof AdviceApi]: AdviceApi[K] extends (s: State, ...a: infer A) => infer R ? (...a: A) => R : never } {
  return { selects: (ask, sel, part) => advice.selects(now(), ask, sel, part), area: (u, button, sel, opts) => advice.area(now(), u, button, sel, opts), approach: (u, target) => advice.approach(now(), u, target) };
}
