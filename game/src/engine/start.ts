// Runs a prepared state to its first question, and the place where the scenario module hooks in. Apart from index.ts, so that both can use it.
import { G, run } from './core.ts';
import { listens } from './flow.ts';
import { atOnce, type Steps } from './steps.ts';
import type { BattleSetup } from './api.ts';
import type { GameOptions, MapData, State, StepResult } from './types.ts';

/** Runs a prepared state to its first question. */
export function begin(s: State): StepResult {
  if (!s.stack.length) s.stack.push({ op: 'battle', step: 0, v: {} });
  const g = new G(s);
  g.listens = (h) => listens(s, h);
  run(g);
  return { state: s, events: g.ev, next: s.ask };
}
/** Set by the scenario module: maps (in steps), objects, Monsters, roles, and deployment (10.1, 10.5). `map` takes all steps of `mapping` at once. */
export const SETUP: { build: (s: State, setup: BattleSetup) => void; mapping: (o: GameOptions, setup: BattleSetup) => Steps<MapData>; map: (o: GameOptions, setup: BattleSetup) => MapData } = {
  build: () => {}, mapping: (o) => { throw new Error(`No map for "${o.scenario}"`); }, map: (o, setup) => atOnce(SETUP.mapping(o, setup)),
};
