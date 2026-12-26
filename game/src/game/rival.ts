// The rival's seat at the table. Whoever sits there sees one side's view and one question, and answers in their own time. The answer
// depends only on the plan's seed and the number of the question, so a battle that is opened again goes on as it would have.
import { picker, type Pick } from '../ai/random.ts';
import * as legal from '../engine/legal.ts';
import type { Ask, Decision, State } from '../engine/types.ts';
import { beginner } from '../rival/beginner.ts';
import { scripted } from '../rival/scripted.ts';
import type { Plan, RivalLevel } from './plan.ts';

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
/** The levels of skill that differ from one another in this build. The planner of section 10 of the brief brings the others. */
export const PLAYED: readonly RivalLevel[] = ['recruit'];
/** Whether a style changes how the rival plays, and not only how its party is built. */
export const STYLED: boolean = false;
/** Does the style of this plan's rival mean anything? A party of printed Heroes is not built toward one. */
export const styled = (p: { scenario: string }): boolean => STYLED || !/^scn\.(basic|learn)/.test(p.scenario);
/** The beginner of the first game knows two things more than how to walk up and strike: that whoever wins Initiative does well to begin, and that the Satchel at
 *  their feet is what everybody came for. */
function novice(s: State, q: Ask, pick: Pick): Decision {
  if (q.point === 'initiative.order' && q.options.some((o) => o.id === String(q.side) && !o.no)) return { n: q.n, pick: [String(q.side)] };
  if (q.domain === 'act') {
    const b = legal.actions(s, q.u).find((x) => !x.no && s.objs.some((o) => o.x?.primary && !o.gone && o.held < 0 && x.id.startsWith(`interact:${o.id}:`))), act = b && legal.declare(s, q.u, b.id);
    if (act && legal.check(s, { n: q.n, act }) === null) return { n: q.n, act };
  }
  return beginner(s, q, pick);
}
export function rivalFor(plan: Plan): Rival {
  // The first game is against an easy rival (section 4 of the brief): it walks up and strikes, and it answers nothing.
  const bot = plan.from === 'learn' ? novice : scripted;
  return {
    // One breath for the page first, so that the last answer is drawn before the next is thought of.
    async decide(view, ask) { await new Promise<void>((ok) => { setTimeout(ok); }); return bot(view, ask, chance(plan.seed, ask.n)); },
  };
}
