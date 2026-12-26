// The rival's seat at the table. Whoever sits there sees one side's view and one question, and answers in their own time. The answer
// depends only on the plan's seed and the number of the question, so a battle that is opened again goes on as it would have.
import { picker, type Pick } from '../ai/random.ts';
import * as legal from '../engine/legal.ts';
import type { Ask, Decision, State } from '../engine/types.ts';
import { beginner } from '../rival/beginner.ts';
import { scripted } from '../rival/scripted.ts';
import { STYLE_LIST, type Way } from '../rival/taste.ts';
import { brain, type Brain } from '../worker/client.ts';
import { LEVELS, type Plan, type RivalLevel } from './plan.ts';

export interface Rival {
  /** `view` is what the rival may know, and nothing else. */
  decide(view: State, ask: Ask): Promise<Decision>;
  /** Why it took its last decision, in one plain sentence. */
  readonly why?: string | null;
  /** Stops whatever it has started. */
  close?(): void;
}
/** Section 19 of the brief: whether the rivals spare a Hero who is Knocked Out. The page puts the player's setting here. It is asked for each decision, and the decisions are kept, so a battle that is opened again is the same battle. */
export const MERCY: { on: () => boolean } = { on: () => false };
/** Chance outside the engine, for one question. */
export function chance(seed: number, n: number): Pick {
  const p = picker(Math.imul(seed ^ 0x51ed270b, 0x2545f491) ^ Math.imul(n + 1, 0x9e3779b1));
  p(2); p(2);
  return p;
}
/** The levels of skill that differ from one another in this build. */
export const PLAYED: readonly RivalLevel[] = LEVELS;
/** Whether a style changes how the rival plays, and not only how its party is built. */
export const STYLED: boolean = true;
/** Does the style of this plan's rival mean anything? A party of printed Heroes is not built toward one. */
export const styled = (p: { scenario: string }): boolean => STYLED || !/^scn\.(basic|learn)/.test(p.scenario);
/** The beginner of the first game knows three things more than how to walk up and strike: that whoever wins Initiative does well to begin, that the Satchel at
 *  their feet is what everybody came for, and that whoever holds it at the end of the last round wins a level game (16262). */
/** In the last round, the way to a Satchel that nobody holds, when one Move reaches it, one AP is left to pick it up, and no enemy stands beside that square. */
function toSatchel(s: State, q: Ask): Decision | null {
  const u = s.units[q.u], w = s.map.w, o = s.objs.find((x) => x.x?.primary && !x.gone && x.held < 0 && x.sq >= 0), near = (a: number, b: number): number => Math.max(Math.abs((a % w) - (b % w)), Math.abs(Math.floor(a / w) - Math.floor(b / w)));
  if (!o || s.round < LAST || u.ap < 2 || u.carry.length) return null;
  const m = legal.moves(s, q.u, 'walk'), foes = s.units.filter((x) => x.at === 'in' && x.hp > 0 && x.side !== u.side), to = [...m.cost].flatMap((c, sq) => (c > 0 && c <= m.max && near(sq, o.sq) <= 1 && !foes.some((x) => near(sq, x.sq) <= 1) ? [{ sq, c }] : [])).sort((a, b) => a.c - b.c || a.sq - b.sq)[0], p = to && legal.path(s, q.u, 'walk', to.sq);
  const act = p && ({ k: 'move', mode: 'walk', path: p.path } as const);
  return act && legal.check(s, { n: q.n, act }) === null ? { n: q.n, act } : null;
}
/** The rounds of the first game (16251). */
const LAST = 4;
function novice(s: State, q: Ask, pick: Pick): Decision {
  if (q.point === 'initiative.order' && q.options.some((o) => o.id === String(q.side) && !o.no)) return { n: q.n, pick: [String(q.side)] };
  if (q.domain === 'act') {
    const b = legal.actions(s, q.u).find((x) => !x.no && s.objs.some((o) => o.x?.primary && !o.gone && o.held < 0 && x.id.startsWith(`interact:${o.id}:`))), act = b && legal.declare(s, q.u, b.id);
    if (act && legal.check(s, { n: q.n, act }) === null) return { n: q.n, act };
    const go = b ? null : toSatchel(s, q);
    if (go) return go;
  }
  return beginner(s, q, pick);
}
/** The manner of this battle's rival: the style of the plan, and in nearly one battle of three a second one that has a third of the say. It comes from the plan
 *  alone, so a battle that is opened again meets the same rival. */
export function wayOf(plan: Plan): Way | null {
  if (!plan.rival) return null;
  const first = plan.rival.style, p = chance(plan.seed, -7), rest = STYLE_LIST.filter((x) => x !== first);
  return p(100) < 30 ? { first, second: rest[p(rest.length)] } : { first };
}
const text = (id: string): string | null => (typeof document === 'undefined' ? null : document.getElementById(id)?.textContent ?? null);
export function rivalFor(plan: Plan): Rival {
  // The first game is against an easy rival (section 4 of the brief): it walks up and strikes, and it answers nothing.
  if (plan.from === 'learn') return {
    // One breath for the page first, so that the last answer is drawn before the next is thought of.
    async decide(view, ask) { await new Promise<void>((ok) => { setTimeout(ok); }); return novice(view, ask, chance(plan.seed, ask.n)); },
  };
  const style = wayOf(plan), level = plan.rival?.level ?? 'recruit';
  let mind: Brain | null = null, why: string | null = null;
  return {
    get why() { return why; },
    async decide(view, ask) {
      mind ??= brain({ script: text('hs-run'), data: text('hs-data') });
      // A battle never stops because the rival has lost its thread: the plain player of the simulations answers for it.
      why = null;
      try { const a = await mind.ask({ view, ask, level, style, seed: Math.imul(plan.seed ^ 0x2f6b1c35, 0x9e3779b1) ^ Math.imul(ask.n + 1, 0x85ebca6b), mercy: MERCY.on() }); why = a.reason; return a.decision; } catch (e) { console.warn(e); return scripted(view, ask, chance(plan.seed, ask.n)); }
    },
    close() { mind?.close(); mind = null; },
  };
}
