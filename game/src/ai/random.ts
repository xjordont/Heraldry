// A player who does anything legal. It finds broken states, and measures how often a rule comes up. It never plays well.
import { needs, targets, declare, check, actions, fallback, someSel, somePath, path } from '../engine/legal.ts';
import type { ActionButton } from '../engine/api.ts';
import type { ActionDecl, Ask, Decision, Sel, State, Uid } from '../engine/types.ts';

export type Pick = (n: number) => number;
/** A small generator for choices outside the engine. */
export function picker(seed: number): Pick {
  let x = seed >>> 0 || 1;
  return (n) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return n <= 1 ? 0 : x % n; };
}
/** Any legal use of a button, or null when it turns out that there is none. */
export function useOf(s: State, u: Uid, b: ActionButton, pick: Pick): ActionDecl | null {
  const free = (b.opts ?? []).filter((o) => !o.no), opts: string[] = [];
  if (free.length && pick(3) === 0) opts.push(free[pick(free.length)].id);
  const sel: Sel[] = [];
  for (let i = 0; i < 8; i++) {
    const left = needs(s, u, b.id, opts).length, t = targets(s, u, b.id, sel, opts), n = t.need;
    if (!n || !left) break;
    if (n.k === 'path') {
      if (!t.squares.length) return null;
      const p = path(s, u, b.id === 'shift' ? 'shift' : ((b.id.split(':')[1] ?? 'walk') as 'walk'), t.squares[pick(t.squares.length)]);
      if (!p) return null;
      return b.id === 'shift' ? { k: 'shift', path: p.path } : { k: 'move', mode: (b.id.split(':')[1] ?? 'walk') as 'walk', path: p.path };
    }
    const x: Sel = sel[n.i] ?? {};
    while (sel.length < n.i) sel.push({});
    if (n.k === 'pick') { const l = t.picks.filter((o) => !o.no); if (!l.length) return null; opts.push(l[pick(l.length)].id); continue; }
    if (n.k === 'unit') {
      const l = t.units.filter((y) => !y.no).map((y) => y.u);
      if (!l.length && n.min > 0) return null;
      const out: Uid[] = [], k = Math.min(l.length, n.max > 1 ? n.min + pick(n.max - n.min + 1) || 1 : 1);
      while (out.length < k) out.push(l.splice(pick(l.length), 1)[0]);
      x.u = out;
    } else if (n.k === 'object') { if (!t.objects.length) return null; x.o = [t.objects[pick(t.objects.length)]]; } else if (n.k === 'item') { if (!t.picks.length) return null; x.o = [Number(t.picks[pick(t.picks.length)].id)]; } else {
      if (!t.squares.length) return null;
      const q = t.squares[pick(t.squares.length)];
      if (n.k === 'square') x.sq = [q]; else if (n.k === 'area') x.at = q; else x.dir = q;
    }
    sel[n.i] = x;
  }
  return declare(s, u, b.id, sel, opts);
}
/** An answer to any question. `calm` is how rarely it does something other than decline: 1 always acts, 4 one time in four. */
export function randomAnswer(s: State, q: Ask, pick: Pick, calm = 2): Decision {
  if (q.domain === 'act') {
    const l = actions(s, q.u).filter((b) => !b.no && b.id !== 'end' && b.id !== 'gear' && b.id !== 'drop' || (!b.no && pick(12) === 0));
    for (let i = 0; i < 12 && l.length; i++) {
      const b = l.splice(pick(l.length), 1)[0];
      if (b.id === 'end') { if (l.length) continue; return { n: q.n, act: { k: 'end' } }; }
      const act = useOf(s, q.u, b, pick);
      if (act && check(s, { n: q.n, act }) === null) return { n: q.n, act };
    }
    return fallback(s, q);
  }
  const no = q.options.some((o) => o.id === 'no' && !o.no);
  if (no && pick(calm) !== 0) return { n: q.n, pick: ['no'] };
  if (q.domain === 'sel') { const x = someSel(s, s.units[q.u], q.ctx.specs, q.ctx.c, pick); return x ? { n: q.n, act: { k: 'sel', sel: x } } : fallback(s, q); }
  if (q.domain === 'path') { const p = somePath(s, s.units[q.u], q.ctx, pick); return p ? { n: q.n, act: q.ctx.mode === 'shift' ? { k: 'shift', path: p } : { k: 'move', mode: q.ctx.mode, path: p } } : fallback(s, q); }
  const l = q.options.filter((o) => !o.no && o.id !== 'no').map((o) => o.id), min = Math.max(1, q.min ?? 1), out: string[] = [];
  if (!l.length) return fallback(s, q);
  const k = Math.min(l.length, min + pick((q.max ?? 1) - min + 1));
  while (out.length < k) out.push(l.splice(pick(l.length), 1)[0]);
  return { n: q.n, pick: out };
}
