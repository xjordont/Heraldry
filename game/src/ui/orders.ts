// Standing orders: what a Hero does about Reactions and Luck without asking. They only choose among the options that the engine
// lists, and only by the chances that it works out. The rival never sees them.
import type { Uid } from '../engine/types.ts';
import type { Ask, Decision } from '../engine/types.ts';

export interface ReactOrder {
  /** ask: always. above: only when the attack is dangerous enough. auto: take `name` when it is. never: no Reactions. */
  mode: 'ask' | 'above' | 'auto' | 'never';
  /** Dangerous enough: this chance to be Knocked Out, or this much damage on average. */
  ko: number;
  dmg: number;
  /** For `auto`: 'Dodge', 'Block', 'Parry', or 'best'. */
  name?: string;
}
/** useful: only when a roll matters and Luck may well mend it. */
export interface LuckOrder { mode: 'ask' | 'useful' | 'never' }
export interface Orders { react: ReactOrder; luck: LuckOrder }
export const ORDERS: Orders = { react: { mode: 'above', ko: 0.15, dmg: 5 }, luck: { mode: 'useful' } };

/** What the engine can say about one Reaction prompt. All chances run from 0 to 1. */
export interface ReactOdds {
  /** It does no damage by itself, but this attack follows at once, and the numbers are those of that attack. */
  follows?: string;
  /** It strikes this many times, and each of these asks about Reactions once more. */
  parts?: number;
  /** The Power shows a natural 20, a Critical Cast. 'dice': with one more damage die, which the numbers count. */
  crit?: 'dice' | 'other';
  /** The Hero under attack, or -1. */
  u: number;
  /** Without a Reaction. */
  ko: number;
  avg: number;
  lo?: number;
  hi?: number;
  /** AP left now, and how many enemies may still attack this Hero this round. */
  ap: number;
  enemies?: number; again?: boolean; folk?: { u: Uid; ap: number; enemies: number; again: boolean; waits: boolean }[];
  /** The Hero has not activated yet, and would have nothing left to do it with at 0 AP. */
  waits?: boolean;
  /** The numbers alone cannot tell whether a Reaction is worth it. */
  vague?: boolean;
  options: { id: string; /** Chance that it works. */ works?: number; ko: number; avg: number; ap: number; note?: string; /** It would certainly do no damage, and does nothing else. */ idle?: true; /** How the damage dice of a Reflex Attack are rolled, once everything is counted. */ mode?: -1 | 0 | 1; /** It would take away what an ally gives. */ gift?: true; /** Whom it helps, when that is not the one in the greatest danger, and what they face without it. */ for?: Uid; was?: { ko: number; avg: number } }[];
}
export interface LuckOdds { /** Chance that a new roll is better, and what is at stake, in plain words. */ better: number; /** Chance that a new damage roll does less damage, or more when it is ours. */ other?: number; matters: boolean; stake?: string; /** Whom the damage roll strikes hardest, what it means for them as it lies, and the chance that a new roll leaves them standing. */ face?: { u: number; ko: number; avg: number; saves: number } }

/** Nothing can come of any answer: a strike back that cannot do damage is no question, whatever the orders say. */
export const idle = (ask: Ask, odds: ReactOdds | null): boolean => { const l = ask.options.filter((c) => c.id !== 'no' && !c.no); return l.length > 0 && l.every((c) => odds?.options.find((x) => x.id === c.id)?.idle); };
/** An ally gives something, and all that could be done is to take it from the one for whom it is meant: no question, unless every one is asked for. */
export const gift = (o: ReactOrder, ask: Ask, odds: ReactOdds | null): boolean => { const l = ask.options.filter((c) => c.id !== 'no' && !c.no); return o.mode !== 'ask' && l.length > 0 && l.every((c) => odds?.options.find((x) => x.id === c.id)?.gift); };
/** Answers a Reaction prompt by the Hero's standing orders, or null to ask. Unknown chances always ask. */
export function autoReact(o: ReactOrder, ask: Ask, odds: ReactOdds | null): Decision | null {
  const no: Decision = { n: ask.n, pick: ['no'] };
  if (idle(ask, odds)) return no;
  if (o.mode === 'never') return no;
  if (o.mode === 'ask' || !odds || odds.vague) return null;
  if (odds.ko < o.ko && odds.avg < o.dmg) return no;
  if (o.mode === 'above') return null;
  const legal = ask.options.filter((c) => c.id !== 'no' && !c.no), of = (id: string) => odds.options.find((x) => x.id === id);
  const named = o.name && o.name !== 'best' ? legal.filter((c) => c.label.toLowerCase().startsWith(o.name!.toLowerCase())) : legal;
  let best = null as string | null, score = Infinity;
  for (const c of named) { const x = of(c.id); if (!x) continue; const v = x.ko * 100 + x.avg; if (v < score) { score = v; best = c.id; } }
  // The named Reaction is not legal here, or cannot help: ask rather than choose something else.
  if (best === null) return null;
  return { n: ask.n, pick: [best] };
}
export function autoLuck(o: LuckOrder, ask: Ask, odds: LuckOdds | null): Decision | null {
  if (o.mode === 'never') return { n: ask.n, pick: ['no'] };
  if (o.mode === 'ask' || !odds) return null;
  return odds.matters && odds.better >= 0.25 ? null : { n: ask.n, pick: ['no'] };
}
export const when = (o: ReactOrder): string => `at ${Math.round(o.ko * 100)}% to be Knocked Out, or ${o.dmg} damage on average`;
/** The orders in one plain line, for the Hero sheet. */
export function say(o: Orders): string {
  const at = when(o.react);
  const r = o.react.mode === 'ask' ? 'Always ask about Reactions.' : o.react.mode === 'never' ? 'Never use a Reaction.' : o.react.mode === 'above' ? `Ask about Reactions ${at}.` : `Use ${o.react.name === 'best' || !o.react.name ? 'the best Reaction' : o.react.name} ${at}.`;
  const l = o.luck.mode === 'ask' ? 'Always ask about Luck.' : o.luck.mode === 'never' ? 'Never spend Luck.' : 'Ask about Luck when it matters.';
  return `${r} ${l}`;
}
