// What one side may know. A view has no random streams, no seed, and no secrets of anyone else.
import { cloneState } from './clone.ts';
import { unknown } from './geom.ts';
import { makeRng as seedRng } from './rng.ts';
import { touch } from './query.ts';
import type { Ev, Side, State } from './types.ts';

/**
 * Where secrets live, so that none is forgotten: `parties[i].secret`, `objs[i].secret` with `known`, `scen.$hidden` for what nobody knows yet, and `patches[i].hid` for ground.
 * An event for one side only carries `only: side`.
 */
export function viewFor(s: State, side: Side): State {
  const v = cloneState(s);
  v.rng = { setup: 0, dice: 0, rd: 0, cos: 0 };
  v.opts = { ...v.opts, seed: 0 };
  delete v.opts.script;
  v.scriptAt = 0;
  for (const p of v.parties) if (p && p.side !== side && p.secret !== undefined) p.secret = null;
  for (const o of v.objs) if (o.secret !== undefined && o.known && !o.known.includes(side)) o.secret = null;
  if (v.patches.some((p) => p.hid)) { if (side < 2) ({ patches: v.patches, terrKey: v.terrKey } = unknown(v, 1 << side)); for (const p of v.patches) delete p.hid; }
  for (const z of v.zones) if (z.open !== undefined) { const mine = side < 2 ? z.open & (1 << side) : 0; if (mine) z.open = mine; else delete z.open; }
  if (v.scen.$hidden !== undefined) v.scen.$hidden = null;
  return v;
}
export const filterEvents = (evs: Ev[], side: Side): Ev[] => evs.filter((e) => e.only === undefined || e.only === side);

/** Set by the scenario module: fills in what a view does not show with something that could be true. */
export const SECRETS: { fill: (s: State, pick: (n: number) => number) => void } = { fill: () => {} };
/** One possible battle behind a view: fresh random streams, and plausible secrets. */
export function sampleState(view: State, aiSeed: number): State {
  const s = cloneState(view);
  s.rng = seedRng(aiSeed >>> 0);
  let x = (aiSeed ^ 0x5bd1e995) >>> 0 || 1;
  SECRETS.fill(s, (n) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; });
  touch(s);
  return s;
}
