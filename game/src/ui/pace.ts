// Long work without a long wait: the page draws, and hears the player, between two steps.
import type { Steps } from '../engine/steps.ts';

export const breath = (): Promise<void> => new Promise((ok) => setTimeout(ok));
/** Steps are taken together for this many milliseconds. */
const SLICE = 12;
export async function slowly<T>(g: Steps<T>): Promise<T> {
  let from = performance.now(), r = g.next();
  while (!r.done) { if (performance.now() - from >= SLICE) { await breath(); from = performance.now(); } r = g.next(); }
  return r.value;
}
