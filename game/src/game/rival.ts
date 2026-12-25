// The rival's seat at the table. Whoever sits there sees one side's view and one question, and answers in their own time. The answer
// depends only on the plan's seed and the number of the question, so a battle that is opened again goes on as it would have.
import { picker, randomAnswer, type Pick } from '../ai/random.ts';
import type { Ask, Decision, State } from '../engine/types.ts';
import { suggested } from '../scenarios/index.ts';
import type { Plan } from './plan.ts';

export interface Rival {
  /** `view` is what the rival may know, and nothing else. */
  decide(view: State, ask: Ask): Promise<Decision>;
  /** Stops whatever it has started. */
  close?(): void;
}
/** Chance outside the engine, for one question. */
export function chance(seed: number, n: number): Pick {
  const p = picker(Math.imul(seed ^ 0x51ed270b, 0x2545f491) ^ Math.imul(n + 1, 0x9e3779b1));
  p(2); p(2);
  return p;
}
export function rivalFor(plan: Plan): Rival {
  return {
    async decide(view, ask) {
      const own = ask.point === 'setup' || ask.point === 'deploy' ? suggested(ask) : null;
      return own ? { n: ask.n, pick: own } : randomAnswer(view, ask, chance(plan.seed, ask.n));
    },
  };
}
