// Two questions in one. A rule that asks 'do you want to?' and then 'where to?' is one choice for whoever plays: the map shows the
// second question at once, and 'No' answers the first. It only looks: the engine still hears both answers, one after the other.
import { engine } from '../engine/index.ts';
import type { Ask, State } from '../engine/types.ts';
import { learned } from '../ui/local.ts';

/** Whatever is asked next once somebody says a plain 'yes'. Null when a die, a price, or anybody else comes first. */
export function follows(s: State, a: Ask): Ask | null {
  if (a.point !== 'pick' || a.domain || a.options.length !== 2) return null;
  const yes = a.options.find((o) => o.id === 'yes' && !o.no);
  if (!yes || yes.cost?.ap || yes.cost?.nrg || yes.cost?.hp || !a.options.some((o) => o.id === 'no')) return null;
  try {
    const r = engine.step(s, { n: a.n, pick: ['yes'] }), b = r.next;
    return !b || b.side !== a.side || b.u !== a.u || b.n === a.n || learned(r.events) || r.events.some((e) => e.t === 'hploss' || e.t === 'cond' || e.t === 'coins') ? null : b;
  } catch { return null; }
}
/** The question that follows a plain 'yes' about the same combatant: a path, or one of a few squares. Null when a die, a price, or anybody else comes first. */
export function foresee(s: State, a: Ask): Ask | null {
  const b = follows(s, a);
  return b && (b.domain === 'path' || (b.point === 'pick' && !b.domain && b.options.some((o) => o.sq !== undefined) && b.options.every((o) => o.sq !== undefined || o.id === 'no'))) ? b : null;
}
