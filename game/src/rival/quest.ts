// What a party without a rival has to decide besides its next blow (10.5): how long the adventure can still last, whether its work is done, whether it can
// still be won, and when it is time to go home. A Withdrawal keeps the Heroes and what they carry, and a lost adventure keeps nothing (10.5.11). Nothing
// here knows a scenario by name: it asks the scenario's judge, the Pressure Clock, and the strength of those who stand.
import { C } from '../engine/content.ts';
import type { Op, Unit } from '../engine/types.ts';
import { canHeal } from '../engine/unit.ts';
import type { Goal } from '../scenarios/types.ts';
import type { Look } from './look.ts';

export const QUEST: Record<string, number> = {
  /** What a coin of the adventure's own unit, 2 + (4 x APL), is worth beside the lives of the party: 1 is as much as in a contest at APL 1. */
  coin: 0.4,
  /** The party turns back when its strength is less than this share of what the Monsters who are Awake can do. */
  flee: 1.5,
  /** What it may cost at most to wake a Group, in points. */
  wake: 30,
  /** AP that everybody keeps in hand for the way out, beyond what the way costs, without those of this round. */
  late: 2,
  /** What it is worth to stand beside a fallen ally whom one can bring back, in units of the adventure. */
  help: 3,
  /** One more Wound on a Hero who has some already. */
  wound: 6,
};
/** On: there is work to do. Home: the objective is complete, and only the way out is left. Flee: it cannot be won any more, or not alive. */
export type Outlook = 'on' | 'home' | 'flee';

/** Is this an adventure without a rival? */
export const alone = (l: Look): boolean => l.s.opts.mode === 'pve' && !!l.judge && l.side === 0;
/** Rounds after this one before the Pressure Clock ends the adventure (10.5.7). */
export function clockLeft(l: Look): number {
  const s = l.s;
  switch (s.scen.clock) {
    case 'clock.ritual': return Math.max(0, 5 - Number(s.scen.ritual ?? 0));
    case 'clock.swarm': return Math.max(0, 8 - s.round);
    case 'clock.pursuit': return s.units.some((u) => u.kind === 'hero' && u.at === 'escaped') ? 99 : Math.max(0, 8 - s.round);
    default: return 99;
  }
}
/** AP that a Hero needs to get off the battlefield, or 99. */
export function wayOut(l: Look, u: Unit): number {
  const x = l.exits(u), d = x ? l.way(u, x.cells) : -1;
  // Whoever is held, or slowed for a moment, is not so for the whole way.
  return x && d >= 0 ? Math.max(1, Math.ceil((d + x.cost) / Math.max(8, l.pace(u)))) : 99;
}
/** Is it time for this Hero to go? Whoever is still here at the end of the last round loses everything for everybody. */
function hurry(l: Look, u: Unit): boolean { const w = wayOut(l, u); return w < 99 && 3 * l.left < w + QUEST.late; }
/** How the party stands against everybody who is Awake: 1 is an even fight. */
export function strength(l: Look): number {
  let hp = 0, dpr = 0, theirs = 0, harm = 0;
  for (const u of l.mine) { hp += (u.hp + u.thp) * (u.kind === 'hero' ? 1 : 0.7); dpr += l.dpr(u); }
  // A thing to destroy, the Heartwood or an Orb, is work and not an enemy.
  for (const u of l.foes) if (!u.still && (u.kind !== 'monster' || (l.s.groups[u.group - 1]?.awake && l.near(u, 40)))) { theirs += u.hp + 1; harm += l.dpr(u); }
  return theirs && harm ? (hp * dpr) / (theirs * harm * 0.6) : 99;
}
const mends = (ops: readonly Op[]): boolean => ops.some((o) => (o.op === 'heal' && o.to !== 'self') || Object.values(o).some((v) => Array.isArray(v) && v.length > 0 && typeof v[0] === 'object' && v[0] !== null && 'op' in v[0] && mends(v as Op[])));
/** Can this Hero bring somebody else back to their feet, with a Power or an ability? */
const healer = (l: Look, u: Unit): boolean => l.once(`mends${u.id}`, () => u.powers.some((p) => { const x = C.powers.get(p); return !!x && !x.spec.react && mends(x.spec.do); }) || u.rules.some((r) => C.rules.get(r.r)?.acts.some((a) => mends(a.spec.do))) || u.items.some((i) => { const x = C.uses.get(i.e); return !!x && mends(x.spec.do); }));
export function outlook(l: Look): Outlook {
  return l.once('outlook', () => {
    if (!alone(l)) return 'on';
    const j = l.judge!, heroes = l.mine.filter((u) => u.kind === 'hero');
    let done = false;
    try { done = j.def.judge.done(j); } catch { /* It asks about something that nobody sees yet. */ }
    // Heroes who are down count for the extraction only if somebody brings them back.
    const out = j.out(0).length, up = heroes.length + out;
    if (done) return up >= j.need || l.fallen.length ? 'home' : 'flee';
    if (!heroes.length) return 'on';
    if (up < j.need && !(l.fallen.length && heroes.some((u) => healer(l, u)))) return 'flee';
    const late = heroes.every((u) => hurry(l, u));
    if (late || (l.left === 0 && l.s.phase === 'party')) return 'flee';
    return strength(l) < QUEST.flee ? 'flee' : 'on';
  });
}
/** The goals of the scenario, as a party sees them that wants to come home. */
export function quest(l: Look, goals: Goal[]): Goal[] {
  const j = l.judge!, how = outlook(l), heroes = l.mine.filter((u) => u.kind === 'hero'), leaves = new Set(goals.filter((g) => g.k === 'exit').map((g) => g.who)), all = leaves.has(undefined);
  for (const f of l.fallen) {
    // Whoever lies there is hit again (5.8, 9.5), and every blow is a Wound. The nearest who can help goes to them.
    if (canHeal(l.s, f, f.id)) continue;
    const by = heroes.filter((u) => healer(l, u)).sort((a, b) => l.way(a, [f.sq]) - l.way(b, [f.sq]) || a.id - b.id)[0];
    if (by) goals = [...goals, { k: 'hold', sq: f.sq, who: by.id, worth: QUEST.help * j.coin }];
  }
  const home = (n: number): Goal[] => (all ? [] : heroes.filter((u) => !leaves.has(u.id)).map((u) => ({ k: 'exit' as const, who: u.id, worth: n * j.coin })));
  if (how === 'home') return [...goals.map((g) => (g.k === 'exit' ? g : { ...g, worth: g.worth * 0.3 })), ...home(8)];
  if (how === 'flee') return [...goals.filter((g) => g.k !== 'exit').map((g) => ({ ...g, worth: g.worth * (g.k === 'hold' ? 0.5 : 0.1) })), ...heroes.map((u) => ({ k: 'exit' as const, who: u.id, worth: 5 * j.coin }))];
  // Whoever has the longest way goes first, and the others finish the work.
  const away = heroes.filter((u) => hurry(l, u)), out = [...goals, ...(all ? [] : away.map((u) => ({ k: 'exit' as const, who: u.id, worth: 10 * j.coin })))], o = l.s.scen.clock === 'clock.ritual' ? l.s.objs.find((x) => x.x?.clock && !x.gone) : undefined, n = Number(l.s.scen.ritual ?? 0);
  // To calm the Pressure Ritual buys a round.
  if (o && n >= 2) out.push({ k: 'use', obj: o.id, worth: Math.min(4, n) * j.coin });
  return out;
}
