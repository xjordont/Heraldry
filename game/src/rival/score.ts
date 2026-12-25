// How good a position is: the chance of winning, by the scenario's own Victory Conditions. Who would win if it ended now comes first, and counts for more
// the less time is left. Then come the coins: what is banked, what our Heroes carry as far as they can still bring it out, and what lies about as far as
// it is ours to take. Last comes who still stands, and how well. The weights were fitted to the ends of games that the scripted player played against
// itself in two scenarios. Nothing here knows a scenario by name: it asks the scenario's judge and its goals.
import type { Side, State, Unit } from '../engine/types.ts';
import { freeAp } from '../engine/unit.ts';
import { falls, look, slack, type Look } from './look.ts';

/** Fitted: see `facts` for what they belong to. */
export const WEIGHTS: number[] = [3.809, 4.706, 0.101, 1.183, 0.534, 0.287, -0.704, 0.035, 0.396, -0.051, 2.2];

interface Reach { p: number; ap: number; worth: number; kill: boolean }
interface Half2 { n: number; hp: number; risk: number; dpr: number; ap: number; carried: number; reach: Map<string, Reach> }
function sideOf(l: Look): Half2 {
  const o: Half2 = { n: 0, hp: 0, risk: 0, dpr: 0, ap: 0, carried: 0, reach: new Map() };
  for (const u of l.mine) {
    if (u.kind !== 'hero') continue;
    const d = l.danger(u, u.sq).all, ap = u.acted && !u.acting ? 0 : Math.max(0, freeAp(u)), hp = u.hp + u.thp, fall = falls(d, hp), time = ap + 3 * l.left, wait = u.acted && !u.acting ? 3 : 0;
    o.n++; o.hp += Math.min(1, hp / 20); o.risk += fall; o.dpr += l.dpr(u); o.ap += ap;
    const loot = l.loot(u), jobs = l.jobs(u), exit = l.exits(u)?.cost ?? 2, spd = l.pace(u);
    if (loot) { const j = jobs.find((x) => x.goal.k === 'exit' && x.out), far = j ? (j.out![u.sq] >= 0 ? j.out![u.sq] : 60) : 60; o.carried += loot * slack(time - Math.ceil((far + exit) / spd)) * (1 - 0.75 * fall); }
    for (const j of jobs) {
      if (j.goal.k === 'exit' || j.goal.k === 'deny') continue;
      const w = j.to && j.to[u.sq] >= 0 ? j.to[u.sq] : 60, there = Math.ceil(Math.max(0, w - 3) / spd) + (u.carry.length ? 3 : 0) + j.guard, need = j.goal.k === 'carry' ? 1 + Math.ceil((j.outFrom + exit) / l.laden(u, j.obj)) : 1;
      const k = `${j.goal.k}.${j.goal.obj ?? ''}.${j.goal.u ?? ''}.${j.goal.sq ?? ''}`, was = o.reach.get(k), x = { p: slack(time - there - need), ap: there + wait, worth: j.goal.worth, kill: j.goal.k === 'kill' };
      if (!was || x.p / (4 + x.ap) > was.p / (4 + was.ap)) o.reach.set(k, x);
    }
  }
  return o;
}
/** Who would win if it ended now: 1 for us, -1 for them, 0 for nobody. The second is true if the scenario names the winner by something other than coins. */
function ahead(l: Look): [number, boolean] {
  const j = l.judge, m = l.margin();
  if (j?.def.judge.winner) { try { const w = j.def.judge.winner(j); if (w !== null) return [w === l.side ? 1 : -1, true]; } catch { /* It asks about something that nobody sees yet. */ } }
  return [Math.sign(m), false];
}
/** The facts of a position for one side of a contest, less those of the other. */
export function facts(s: State, side: Side): number[] {
  const a = look(s, side), b = look(s, (1 - side) as Side), x = sideOf(a), y = sideOf(b), n = x.n + y.n, t = a.left + (n ? (x.ap + y.ap) / (3 * n) : 0), more = Math.min(1, (t + 0.3) / 2);
  let loose = 0, kill = 0;
  // What lies about goes to whoever is there first and can bring it out.
  for (const k of new Set([...x.reach.keys(), ...y.reach.keys()])) {
    const p = x.reach.get(k), q = y.reach.get(k), first = 1 / (1 + Math.exp(((p?.ap ?? 99) - (q?.ap ?? 99)) / 1.8)), v = Math.max(p?.worth ?? 0, q?.worth ?? 0) * ((p?.p ?? 0) * first - (q?.p ?? 0) * (1 - first));
    if ((p ?? q)!.kill) kill += v; else loose += v;
  }
  // With nobody left on the other side, nobody can take a lead away again.
  const alone = (y.n ? 0 : 1) - (x.n ? 0 : 1), [w, named] = ahead(a), purse = named ? w : Math.tanh((a.margin() + x.carried - y.carried) / (1 + 3 * t));
  return [w / (1 + t), purse / (0.3 + t) ** 0.6, loose / (2 + 0.4 * t * n), kill / 20, (x.n - y.n) * more, (x.hp - y.hp) * more, x.risk - y.risk, ((x.dpr - y.dpr) / 10) * Math.min(1, t / 2), (x.ap - y.ap) / 3, alone, alone * w >= 0 ? alone : 0];
}
/** The chance to win from here, from 0 to 1. */
export function chance(s: State, side: Side): number {
  if (s.over) return s.over.winner === side ? 1 : s.over.winner === -1 ? 0.5 : 0;
  const f = facts(s, side);
  let x = 0;
  for (let i = 0; i < f.length; i++) x += f[i] * WEIGHTS[i];
  // With few Heroes on a side, each of these facts decides more.
  return 1 / (1 + Math.exp(-x / Math.sqrt((s.parties[side]?.heroes.length || 1) / 2.5)));
}
