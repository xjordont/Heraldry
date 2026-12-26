// What a party without a rival has to decide besides its next blow (10.5): how long the adventure can still last, whether its work is done, whether it can
// still be won, and when it is time to go home. A Withdrawal keeps the Heroes and what they carry, and a lost adventure keeps nothing (10.5.11). Nothing
// here knows a scenario by name: it asks the scenario's judge, the Pressure Clock, and the strength of those who stand.
import { C } from '../engine/content.ts';
import type { Op, Unit } from '../engine/types.ts';
import { canHeal } from '../engine/unit.ts';
import type { Goal } from '../scenarios/types.ts';
import { EXITS } from '../engine/move.ts';
import { distHalf } from '../engine/geom.ts';
import type { Look } from './look.ts';

export const QUEST: Record<string, number> = {
  /** What a coin of the adventure's own unit, 2 + (4 x APL), is worth beside the lives of the party: 1 is as much as in a contest at APL 1. */
  coin: 0.8,
  /** The party turns back when its strength is less than this share of what the Monsters who are Awake can do. Higher saves Heroes, and loses adventures that could have been won. */
  flee: 0.3,
  /** What it may cost at most to wake a Group, in points, and the share of it that counts for a party on its way out. */
  wake: 80, past: 0.25,
  /** AP that everybody keeps in hand for the way out, beyond what the way costs, without those of this round. */
  late: 2,
  /** How much of the rest of the work is counted against the time that is left. */
  owed: 0.7,
  /** The share of a foe who has to fall that draws those who are still far from it, and the say that each Hero has in it: all of them strike the same one. */
  prey: 0.5, pack: 1,
  /** The share of the small goals, beside those that the adventure asks for. */
  small: 0.4,
  /** Whoever has no more than this share of their HP left goes home by themselves, while the others finish the work, and what that is worth in units of the adventure. */
  bleed: 0, leave: 6,
  /** What it is worth to stand beside a fallen ally whom one can bring back, in units of the adventure. */
  help: 3,
  /** One more Wound on a Hero who has some already. */
  wound: 6,
  /** How much more its own skin counts than in a contest, and how much AP that are kept for Reactions. */
  care: 1.7, keep: 0.4,
  /** The share of the way out that a fall costs on the way home, and what it is worth, in points, to win at once by leaving, or only to be gone. */
  home: 0.8, win: 25, gone: 4,
  /** The same on the last expedition of a campaign, where only the victory counts. */
  brave: 0.8,
};
/** Numbers of TUNE that are different for a party without a rival: nobody races it to the treasure, and nobody tends to it but itself. */
export const ALONE: Record<string, number> = { hope: 0.3, vital: 1, life: 6 };
/** And on the last expedition: whoever waits wins nothing. */
export const LAST: Record<string, number> = { hope: 0.6, life: 2 };
/** On: there is work to do. Home: the objective is complete, and only the way out is left. Flee: it cannot be won any more, or not alive. */
export type Outlook = 'on' | 'home' | 'flee';

/** Is this an adventure without a rival? */
export const alone = (l: Look): boolean => l.s.opts.mode === 'pve' && !!l.judge && l.side === 0;
/** Is this the last expedition of a campaign (11.5.4)? Its Boss is named before it begins, and whoever leaves without the victory has lost everything. */
export const last = (l: Look): boolean => !!l.s.opts.variants?.some((v) => v.startsWith('boss:'));
/** Rounds after this one before the Pressure Clock ends the adventure (10.5.7). */
export function clockLeft(l: Look): number {
  const s = l.s;
  // Without a limit, a dozen rounds are as good as a hundred, and there is no hurry.
  if (last(l)) return Math.max(0, Math.min(12, (l.judge!.def.rounds ?? 99) - s.round));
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
    // There is no way back from the last expedition: it is won, or it is lost.
    if (last(l)) return done ? 'home' : 'on';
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
/** What the scenario asks for, in words that a Hero can act on. A thing that can only be struck has to be struck down, and what the objective needs has to be picked up. */
export function plain(l: Look, goals: Goal[]): Goal[] {
  const s = l.s, j = l.judge!, out = goals.map((g) => {
    const o = g.k === 'use' && g.obj !== undefined ? s.objs[g.obj] : undefined, u = o?.body?.length && !o.gone ? s.units[o.body[0]] : undefined;
    return u && u.hp > 0 && !o!.acts?.length ? { k: 'kill' as const, u: u.id, worth: g.worth } : g;
  });
  if (!last(l)) return out;
  // Whoever only has to last does not look for a fight.
  if (Number.isFinite(j.def.rounds)) {
    const go = out.filter((g) => g.k === 'exit').map((g) => ({ ...g, worth: (g.worth * j.coin) / 4 }));
    if (go.length) return go;
    // The way out opens only in the last rounds: whoever is far from it then is too late.
    const at = { ...s, round: j.def.rounds! }, near: Goal[] = [];
    if (s.round >= 4) for (const u of l.mine) if (u.kind === 'hero') { const x = EXITS.of(at, u) as { cells: number[] } | null, c = x?.cells.length ? x.cells.reduce((a, b) => (distHalf(l.w, u.sq, u.sz, b, 1) < distHalf(l.w, u.sq, u.sz, a, 1) ? b : a)) : -1; if (c >= 0) near.push({ k: 'hold', sq: c, who: u.id, worth: 4 * j.coin }); }
    return near;
  }
  // Its goals are given in plain numbers, and not in the unit of the adventure.
  const big = out.map((g) => ({ ...g, worth: (g.worth * j.coin) / 4 }));
  for (const o of s.objs) if (o.x?.primary && o.x.carry && !o.gone && !big.some((g) => g.obj === o.id)) { if (o.held < 0) big.push({ k: 'carry', obj: o.id, worth: 5 * j.coin }); else if (s.units[o.held]?.side === l.side) big.push({ k: 'exit', who: o.held, worth: 8 * j.coin }); }
  // Whoever stands between the party and what comes next.
  if (!big.length) for (const u of l.foes) if (!u.still) big.push({ k: 'kill', u: u.id, worth: 2 * j.coin });
  return big;
}
/** The goals of the scenario, as a party sees them that wants to come home. */
export function quest(l: Look, goals: Goal[]): Goal[] {
  goals = goals.map((g) => (g.k !== 'exit' && g.worth < 1.5 * l.judge!.coin ? { ...g, worth: g.worth * QUEST.small } : g));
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
  const away = heroes.filter((u) => hurry(l, u)), spent = last(l) ? [] : heroes.filter((u) => !away.includes(u) && u.hp + u.thp <= QUEST.bleed * u.hpMax && l.foes.some((f) => f.kind === 'monster' && !f.still && l.s.groups[f.group - 1]?.awake));
  const out = [...goals, ...(all ? [] : [...away.map((u) => ({ k: 'exit' as const, who: u.id, worth: 10 * j.coin })), ...spent.map((u) => ({ k: 'exit' as const, who: u.id, worth: QUEST.leave * j.coin }))])], o = l.s.scen.clock === 'clock.ritual' ? l.s.objs.find((x) => x.x?.clock && !x.gone) : undefined, n = Number(l.s.scen.ritual ?? 0);
  // To calm the Pressure Ritual buys a round.
  if (o && n >= 2) out.push({ k: 'use', obj: o.id, worth: Math.min(4, n) * j.coin });
  return out;
}
