// How good a position is: the chance of winning, by the scenario's own Victory Conditions. Who would win if it ended now comes first, and counts for more
// the less time is left. Then come the coins: what is banked, what our Heroes carry as far as they can still bring it out, and what lies about as far as
// it is ours to take. Last comes who still stands, and how well. The weights were fitted to the ends of games that the scripted player played against
// itself. Where the scenario names the winner by something other than coins, they weigh differently, so such scenarios have a row of their own. Nothing
// here knows a scenario by name: it asks the scenario's judge and its goals.
import type { Side, State, Unit } from '../engine/types.ts';
import { NEGATIVE } from '../engine/types.ts';
import { freeAp, helpless } from '../engine/unit.ts';
import { falls, look, slack, type Look } from './look.ts';

/** Fitted: see `facts` for what they belong to. The first row is for scenarios that coins decide. */
export const WEIGHTS: number[][] = [
  [3.9, 3.6, 0.06, 1.1, 0.65, 0.2, -0.65, 0.05, 0.25, 0, 1.5],
  [6, 2.9, 0.05, 0.8, 0.75, 0.1, -0.4, 0, 0.1, 0, 1.2],
];

interface Reach { p: number; ap: number; worth: number; kill: boolean }
interface Half2 { n: number; idle: number; hp: number; risk: number; dpr: number; ap: number; carried: number; /** The chance to bring out what decides the battle at once. */ sure: number; reach: Map<string, Reach> }
function sideOf(l: Look): Half2 {
  return l.once('side', () => {
    const o: Half2 = { n: 0, idle: 0, hp: 0, risk: 0, dpr: 0, ap: 0, carried: 0, sure: 0, reach: new Map() };
    for (const u of l.mine) {
      if (u.kind !== 'hero') continue;
      const d = l.danger(u, u.sq).all, ap = u.acted && !u.acting ? 0 : Math.max(0, freeAp(u)), hp = u.hp + u.thp, fall = falls(d, hp), time = ap + 3 * l.left, wait = u.acted && !u.acting ? 3 : 0;
      // Whoever sleeps or is stunned is only half there.
      o.n++; if (helpless(l.s, u)) o.idle++; o.hp += Math.min(1, hp / 20); o.risk += fall; o.dpr += l.dpr(u); o.ap += ap;
      const jobs = l.jobs(u), pays = l.contest && u.carry.length ? jobs.find((x) => x.goal.k === 'exit' && x.goal.who === u.id) : undefined, loot = Math.max(l.loot(u), pays?.goal.worth ?? 0), exit = l.exits(u)?.cost ?? 2, spd = l.pace(u);
      if (loot) { const j = jobs.find((x) => x.goal.k === 'exit' && x.out), far = j ? (j.out![u.sq] >= 0 ? j.out![u.sq] : 60) : 60; const p = slack(time - Math.ceil((far + exit) / spd)) * (1 - 0.75 * fall); o.carried += loot * p; if (u.carry.some((i) => l.decides(l.s.objs[i]))) o.sure = Math.max(o.sure, p); }
      for (const j of jobs) {
        if (j.goal.k === 'exit' || j.goal.k === 'deny') continue;
        const w = j.to && j.to[u.sq] >= 0 ? j.to[u.sq] : 60, there = Math.ceil(Math.max(0, w - 3) / spd) + (u.carry.length ? 3 : 0) + j.guard, need = j.goal.k === 'carry' ? 1 + Math.ceil((j.outFrom + exit) / l.laden(u, j.obj)) : j.ap ?? 1;
        const k = `${j.goal.k}.${j.goal.obj ?? ''}.${j.goal.u ?? ''}.${j.goal.sq ?? ''}`, was = o.reach.get(k), x = { p: slack(time - there - need), ap: there + wait, worth: j.goal.worth, kill: j.goal.k === 'kill' };
        if (j.goal.k === 'carry' && j.obj && l.decides(j.obj)) o.sure = Math.max(o.sure, x.p * (1 - 0.75 * fall) * 0.6 / (1 + Math.max(0, x.ap - (j.rival < 99 ? j.rival : x.ap)) * 0.5));
        if (!was || x.p / (4 + x.ap) > was.p / (4 + was.ap)) o.reach.set(k, x);
      }
    }
    // Who is to be spared counts for us as long as nobody of ours has hurt them: afterwards the scenario says it no more.
    if (o.n) for (const g of l.goals()) if (g.k === 'spare' && g.u !== undefined && l.s.units[g.u]?.at === 'in') o.reach.set(`spare.${g.u}`, { p: 1, ap: 0, worth: g.worth, kill: false });
    return o;
  });
}
/** Who would win if it ended now: 1 for us, -1 for them, 0 for nobody. The second is true if the scenario names the winner by something other than coins. */
function ahead(l: Look): [number, boolean] {
  const j = l.judge, m = l.margin();
  if (j?.def.judge.winner) { try { const w = j.def.judge.winner(j); if (w !== null) return [w === l.side ? 1 : -1, true]; } catch { /* It asks about something that nobody sees yet. */ } }
  return [Math.sign(m), false];
}
/** Does the scenario have a Victory Condition other than the most coins? */
const other = (l: Look): boolean => !!l.judge?.def.judge.winner;
/** The coins that each side has or can still bring out: ours, less theirs. */
const goods = (a: Look, x: Half2, y: Half2): number => a.margin() + x.carried - y.carried;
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
  const alone = (y.n ? 0 : 1) - (x.n ? 0 : 1), [w, named] = ahead(a), purse = Math.tanh((named ? x.carried - y.carried : goods(a, x, y)) / (a.unit * (1 + 3 * t)));
  return [w / (1 + t), purse / (0.3 + t) ** 0.6, loose / (a.unit * (2 + 0.4 * t * n)), kill / (20 * a.unit), (x.n - y.n - (x.idle - y.idle) * 0.5) * more, (x.hp - y.hp) * more, x.risk - y.risk, ((x.dpr - y.dpr) / 10) * Math.min(1, t / 2), (x.ap - y.ap) / 3, alone, alone * w >= 0 ? alone : 0];
}
/** The facts by their weights: above 0 is good for us. */
function sum(s: State, side: Side): number {
  const f = facts(s, side), w = WEIGHTS[other(look(s, side)) ? 1 : 0];
  let x = 0;
  for (let i = 0; i < f.length; i++) x += f[i] * w[i];
  // With few Heroes on a side, each of these facts decides more.
  return x / Math.sqrt((s.parties[side]?.heroes.length || 1) / 2.5);
}
/** The chance to win from here, from 0 to 1. */
export function chance(s: State, side: Side): number {
  if (s.over) return s.over.winner === side ? 1 : s.over.winner === -1 ? 0.5 : 0;
  const p = 1 / (1 + Math.exp(-sum(s, side))), us = sideOf(look(s, side)).sure, them = sideOf(look(s, (1 - side) as Side)).sure;
  // Whatever the score says, the battle is over when somebody leaves with the thing that decides it.
  return (p + (1 - p) * us * 0.8) * (1 - them * 0.8 * (1 - us * 0.5));
}

/** What a decided battle still leaves to be wished for: how safe the result is, and the coins, which both parties keep. In hundredths of a win. */
export const REST = { sure: 2.5, most: 7, coins: 9, per: 20 };
/** How a style likes a position, by what its Taste says that it leans toward: a few hundredths of a win, never more than what decides the battle. */
export const LEAN = { coin: 9, blood: 8, care: 8, keep: 1.6, site: 1.3, hex: 1.5, most: 9 };
function lean(l: Look, x: Half2, foes: number): number {
  const t = l.taste, s = l.s;
  let n = 0;
  if (t.coin !== 1) n += (t.coin - 1) * LEAN.coin * Math.tanh((l.own() + x.carried) / (20 * l.unit));
  if (t.blood > 1) { let worst = 0, up = 0; for (const f of l.foes) if (f.kind === 'hero') { up++; worst = Math.max(worst, 1 - f.hp / Math.max(1, f.hpMax)); } n += (t.blood - 1) * LEAN.blood * (foes - up + worst); }
  if (t.care !== 1 && x.n) n -= (t.care - 1) * LEAN.care * (x.risk / x.n);
  if (t.keep !== 1 && x.n) { let ap = 0; for (const u of l.mine) if (u.kind === 'hero' && u.acted) ap += Math.min(2, freeAp(u)); n += (t.keep - 1) * LEAN.keep * Math.min(2, ap); }
  if (t.far || t.lure || t.near) { let v = 0; for (const u of l.mine) if (u.kind === 'hero') v += l.site(u, u.sq); n += (LEAN.site * v) / Math.max(1, x.n); }
  if (t.hex > 1) { let c = 0; for (const f of l.foes) if (f.kind !== 'monster' || s.groups[f.group - 1]?.awake) for (const y of f.cond) if (NEGATIVE.has(y.c)) c += f.kind === 'hero' ? 1 : 0.6; n += (t.hex - 1) * LEAN.hex * Math.min(4, c); }
  return Math.max(-LEAN.most, Math.min(LEAN.most, n));
}
/**
 * What the planner compares, in hundredths of a win: the chance first, then a little for what makes a lead safer and richer, so that nobody stands idle once
 * it is won, and then what this side's own taste adds.
 */
export function value(s: State, side: Side): number {
  const l = look(s, side), x = sideOf(l), y = sideOf(look(s, (1 - side) as Side)), v = s.over ? (chance(s, side) * 2 - 1) * REST.most : Math.max(-REST.most, Math.min(REST.most, sum(s, side)));
  return 100 * chance(s, side) + REST.sure * v + REST.coins * Math.tanh(goods(l, x, y) / (REST.per * l.unit)) + lean(l, x, s.parties[1 - side]?.heroes.length ?? 0);
}
