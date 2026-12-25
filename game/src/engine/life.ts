// The ops about life and death: Wounds, and what a defeated Monster is worth.
import { LEAVE, wound } from './hp.ts';
import { num } from './expr.ts';
import { entOf, ex, MORE, name, targets, type Run } from './ops.ts';
import type { Op } from './types.ts';

type O<K extends Op['op']> = Extract<Op, { op: K }>;

/** Marks Wounds, or takes them away. */
MORE.wound = (r: Run, o: O<'wound'>) => {
  const s = r.g.s;
  if (s.rules.wounds) for (const u of targets(r, o.to, o.if)) {
    const x = s.units[u], n = o.n === undefined ? 1 : num(o.n, ex(r, u)), was = x.wounds;
    if (x.kind !== 'hero' || !n) continue;
    if (n > 0) { wound(r.g, x, n); continue; }
    x.wounds = Math.max(0, was + n);
    if (x.wounds !== was) r.g.emit('wound', { u, n: x.wounds, was });
  }
};
/** The Coin Value of a Monster, for the final count. */
MORE.cv = (r: Run, o: O<'cv'>) => {
  for (const u of targets(r, o.to, o.if, true)) {
    const x = r.g.s.units[u], n = Math.max(0, num(o.v, ex(r, u)));
    if (!x.mon || x.mon.noCv || x.mon.cv === n) continue;
    x.mon.cv = n;
    r.g.emit('note', { k: 'text', u, text: `${name(r)}: ${x.name} is now worth ${n} Coin${n === 1 ? '' : 's'}.`, ent: entOf(r) });
    LEAVE.worth(r.g, x);
  }
};
