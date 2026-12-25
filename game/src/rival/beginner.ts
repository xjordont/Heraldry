// The beginner, by whom the levels are measured (section 10 of the brief): it walks at the nearest enemy, attacks them with whatever it holds, spends
// every AP on that, and never answers anything. It neither knows nor wants anything of the scenario.
import type { Pick } from '../ai/random.ts';
import * as legal from '../engine/legal.ts';
import { distHalf } from '../engine/geom.ts';
import type { ActionDecl, Ask, Decision, State, Unit } from '../engine/types.ts';
import { flood, look } from './look.ts';

export function beginner(s: State, q: Ask, pick: Pick): Decision {
  if (q.domain !== 'act') return q.ctx.suggest !== undefined ? { n: q.n, pick: [String(q.ctx.suggest)] } : legal.fallback(s, q, pick);
  const a = blow(s, q), d = a && { n: q.n, act: a };
  return d && legal.check(s, d) === null ? d : legal.fallback(s, q, pick);
}
function blow(s: State, q: Ask): ActionDecl | null {
  const u = s.units[q.u], l = look(s, q.side);
  if (u.sq < 0 || !l.foes.length) return null;
  const far = (t: Unit): number => distHalf(l.w, u.sq, u.sz, t.sq, t.sz), foes = [...l.foes].sort((x, y) => far(x) - far(y) || x.id - y.id), bs = legal.actions(s, u.id).filter((b) => !b.no);
  if (bs.some((b) => b.id === 'stand')) return { k: 'stand' };
  // The nearest of those that something in hand can reach now, and the best thing in hand for it.
  for (const t of foes) {
    let best = 0, act: ActionDecl | null = null;
    for (const x of l.arms(u)) {
      if (x.power || !bs.some((b) => b.id === x.id)) continue;
      const n = l.avg(x, t) + 0.01, d = { k: 'attack' as const, w: x.w, ...(x.w2 !== undefined ? { w2: x.w2 } : {}), ...(x.nat ? { nat: x.nat } : {}), how: x.how, t: [t.id] };
      if (n > best && legal.check(s, { n: q.n, act: d }) === null) { best = n; act = d; }
    }
    if (act) return act;
  }
  const load = bs.find((b) => b.id.startsWith('reload:'));
  if (load) return legal.declare(s, u.id, load.id);
  if (!bs.some((b) => b.id === 'move')) return null;
  // Nobody is in reach: straight at the nearest, by the shortest way.
  const go = legal.moves(s, u.id, 'walk'), from = flood(l.g, [foes[0].sq]);
  let to = -1, top = from[u.sq] < 0 ? 1e9 : from[u.sq];
  go.cost.forEach((c, z) => { if (c > 0 && from[z] >= 0 && from[z] < top) { top = from[z]; to = z; } });
  const p = to < 0 ? null : legal.path(s, u.id, 'walk', to);
  return p ? { k: 'move', mode: 'walk', path: p.path } : null;
}
