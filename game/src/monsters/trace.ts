// Event `ai` in plain words, for the panel "Why did it do that?" and for the log.
import type { AiNote, State, Uid } from '../engine/types.ts';

const WHY: Record<string, string> = {
  only: 'the only visible enemy', priority: 'by their Target Priority', near: 'nearest visible enemy', low: 'tied for distance, lowest current HP', lastHit: 'tied, most recent attacker', random: 'tied, chosen by Random Determination',
  fixed: 'chosen earlier in this activation', prefer: 'by their Target Priority', high: 'highest current HP', rank: 'by their rule', engaged: 'Engaged',
};
const NONE: Record<string, string> = { none: 'no AI Steps', later: 'no AI Steps after the first activation of a round', shaken: 'no AI Steps after a change of AP', rule: 'a rule prevents AI Steps' };
const inches = (n: number): string => `${n % 1 ? n.toFixed(1) : n}"`;
const list = (l: string[], and = 'and'): string => (l.length < 3 ? l.join(` ${and} `) : `${l.slice(0, -1).join(', ')}, ${and} ${l[l.length - 1]}`);
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;
const BY: Record<string, string> = { fly: 'by flying', swim: 'by swimming', burrow: 'by burrowing', shift: 'with a Shift' };

/** One decision of a Monster, sentence by sentence. The first begins with the Monster's name. */
export function explain(s: State, e: AiNote): string[] {
  const n = (u: Uid): string => s.units[u]?.name ?? '?', out: string[] = [], t = e.tgt >= 0 ? n(e.tgt) : '';
  const cap = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);
  for (const k of e.skip) out.push(`AI Step ${k.n}, ${k.name}: ${k.why}.`);
  if (e.none in NONE) out.push(`${cap(NONE[e.none])}.`);
  if (e.by === 'step') out.push(`AI Step ${e.n}, ${e.name}${e.roll ? `, rolled ${e.roll.r} and needed ${e.roll.need}+` : ''}.`);
  if (e.by === 'use') out.push(`${e.name}, in place of the normal attack.`);
  if (e.by !== 'step' && e.by !== 'use') {
    out.push(e.eng.length ? `Engaged with ${list(e.eng.map(n))}.` : 'Engaged with nobody.');
    if (e.by === 'visible' && e.prim >= 0) {
      if (e.blocked !== undefined) out.push(`Blocked Route to ${n(e.blocked)}. New Primary Target: ${t}.`);
      else out.push(`Primary Target: ${n(e.prim)}, ${WHY[e.why] ?? e.why}.`);
    }
    if (e.by === 'engaged') out.push(e.tied ? `${list(e.tied.map(n), 'or')}: tied, chosen by Random Determination.` : e.eng.length > 1 ? `${t} has the lowest current HP${lowest(e) ? '' : ' or attacked them last'}.` : `They attack ${t}.`);
    if (e.by === 'search') out.push(`No enemy is visible. They search for ${t}, the nearest Hidden enemy within 12".`);
    if (e.by === 'guard') out.push(!e.cands.length ? 'No enemy is visible.' : e.prim < 0 ? 'No visible enemy is a valid target.' : 'No legal route leads to any visible enemy.');
    if (e.by === 'idle') out.push('Nothing to do.');
    if (e.by === 'steered') out.push('Somebody else decides how they move and attack.');
  } else if (t && e.tgt !== e.u) out.push(`Target: ${t}.`);
  if (e.to !== undefined) {
    const by = e.mode && BY[e.mode] ? ` ${BY[e.mode]}` : '', far = e.steps && e.cost !== undefined && e.cost !== e.steps ? `, ${inches(e.cost)} of movement` : '';
    if (!e.steps) out.push(e.by === 'guard' ? 'They stay where they are.' : e.left ? 'No way to come closer.' : 'No need to move.');
    else if (e.by === 'guard') out.push(`They go ${plural(e.steps, 'square')}${by} toward their Guard Point.`);
    else if (e.left && e.met) out.push(`They go ${plural(e.steps, 'square')}${by} toward ${t}, become Engaged on the way, and stop there.`);
    else if (e.left) out.push(`They cannot reach a place to attack from in this activation. They go ${plural(e.steps, 'square')}${by} on the shortest route, with ${inches(e.left)} left to go.`);
    else out.push(`Shortest route ${plural(e.steps, 'square')}${by}${far}.${e.met ? ' They become Engaged on the way and stop there.' : ''}`);
  }
  if (e.atk?.length) out.push(`${e.multi ? `${e.multi}: ` : ''}${list(e.atk, e.any ? 'or' : 'and')}${e.any ? ', by Random Determination' : ''}.`);
  if (out.length) out[0] = `${n(e.u)}: ${out[0].charAt(0).toLowerCase() === 'a' && out[0].startsWith('AI') ? out[0] : out[0].charAt(0).toLowerCase() + out[0].slice(1)}`;
  return out;
}
const lowest = (e: AiNote): boolean => { const h = (u: Uid): number => e.cands.find((c) => c.u === u)?.hp ?? 0; return e.eng.every((u) => u === e.tgt || h(u) > h(e.tgt)); };
