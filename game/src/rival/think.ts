// The planner: what the rival does with a question. It knows one side's view and a seed of its own. For what it cannot see it deals itself plausible
// secrets, and dice of its own, and plays its best plans out on copies of the battle: to the end of the activation, through the reply, and through the
// Monster Phase, as far as its level looks. Every plan meets the same dice, and the work is counted in positions, never in time.
import { cloneState } from '../engine/clone.ts';
import { advance } from '../engine/index.ts';
import * as legal from '../engine/legal.ts';
import type { ActionDecl, Ask, Decision, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { next32 } from '../engine/rng.ts';
import { maxHp } from '../engine/query.ts';
import { freeAp } from '../engine/unit.ts';
import { preview } from '../engine/preview.ts';
import { sampleState } from '../engine/view.ts';
import { picker } from '../ai/random.ts';
import { falls, inMood, look, type Look } from './look.ts';
import { Turn, type Point, type Step } from './plan.ts';
import { fancy } from './intent.ts';
import { reason } from './reason.ts';
import { value } from './score.ts';
import { scripted, standing, undone, type BotOpts } from './scripted.ts';
import { LEVELS, tasteOf, type Level, type Skill, type Taste, type Way } from './taste.ts';

export interface Mind { level: Level; way?: Way | null; seed: number; /** For tuning and tests: other numbers than the level's own. */ skill?: Partial<Skill>; /** The same for its style. */ taste?: Partial<Taste>; /** A merciful rival: no action of its own harms a rival Hero at 0 HP, whatever that would win. */ mercy?: boolean; see?: (l: Told[]) => void }
export interface Told { why: string; v: number; est: number; n: number }
export interface Thought { decision: Decision; reason: string; nodes: number }

/** A plan: what is done first, and perhaps second. After that every copy goes on as the scripted player would. */
interface Plan { acts: Decision[]; why: string; est: number; sum: number; n: number; point?: (() => Point) | undefined }

/** What a point of the first look at a plan is in hundredths of a win. */
const EST = 0.8;
/** Hundredths of a win that an action costs, and that a point of Look.draw is worth. */
const STEP = 0.15, ALONG = 1.5;
/** Points that it costs, at first sight, to spend an activation on nothing. */
const IDLE = 4;
/** What another walk has to add, in points, once an AP is spent. */
const ONWARD = 2;
const calm = picker(1);

class Search {
  readonly s: State; readonly q: Ask; readonly side: Side; readonly k: Skill; readonly seed: number;
  /** Work: each position that has been judged (an activation planned from one, or one scored at the end), a fifth of that for each answer on the way, and more for one that runs through the Monster Phase. A larger map makes each dearer, so that a question takes about as long there. */
  nodes = 0; private readonly dear: number;
  private worlds: State[] = [];
  constructor(s: State, q: Ask, k: Skill, seed: number) { this.s = s; this.q = q; this.side = q.side; this.k = k; this.seed = seed; this.dear = Math.max(1, 0.85 + (0.15 * s.map.w * s.map.h) / 576); }
  /** What each action of its own costs a plan, and what a step toward something is worth, in hundredths: enough to settle what is worth the same otherwise. */
  private done = 0;
  world(i: number): State {
    if (this.worlds[i]) return this.worlds[i];
    const n = (this.seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(this.q.n, 0x85ebca6b)) >>> 0, t = sampleState(this.s, n);
    t.rng.dice = even(n, i);
    return (this.worlds[i] = t);
  }
  private quick: BotOpts = { fast: true, dull: new Map() };
  private habits = new Map<string, ActionDecl>();
  /** What the scripted player would do. The copies often come to the same position, and then it has been thought of already. */
  private habit(t: State, q: Ask): Decision {
    if (q.point !== 'act') return scripted(t, q, calm, this.quick);
    const k = digest(t), was = this.habits.get(k);
    if (was) { const d = { n: q.n, act: was }; if (legal.check(t, d) === null) return d; }
    this.nodes += this.dear;
    const d = scripted(t, q, calm, this.quick);
    if (d.act) this.habits.set(k, d.act);
    return d;
  }
  /** One answer on a copy that is ours. */
  private go(t: State, d: Decision): void { const r = t.round; if (d.act && t.ask?.point === 'act' && t.ask.u === this.q.u && r === this.s.round && d.act.k !== 'end' && t.units[this.q.u].acting) this.done += d.act.k === 'wait' ? 6 : 1; advance(t, d); this.nodes += this.dear * (t.round > r ? 1.7 : 0.2); }
  /** Takes the steps of a plan, with whatever is asked in between answered by habit. A step that has become impossible ends it. */
  private walk(t: State, acts: readonly Decision[], me: Uid): void {
    for (const d of acts) {
      const x = { ...d, n: t.ask?.n ?? 0 };
      if (!t.ask || t.over || (d !== acts[0] && (t.ask.point !== 'act' || t.ask.u !== me)) || legal.check(t, x) !== null) return;
      this.go(t, x);
      if (acts.length > 1) while (t.ask && !t.over && t.ask.point !== 'act' && t.ask.point !== 'activate' && t.units[me].acting) this.go(t, this.habit(t, t.ask));
    }
  }
  /** Plays a copy on until the horizon. */
  private on(t: State, me: Uid, far: number, brief = false): void {
    const round = this.s.round;
    let mine = me >= 0, reply = -1;
    for (let i = 0; i < 90 && t.ask && !t.over; i++) {
      const q = t.ask;
      // A small choice shows what it was worth as soon as somebody acts again.
      if (brief && (q.point === 'act' || q.point === 'activate')) return;
      if (mine && !t.units[me].acting && (q.point === 'act' || q.point === 'activate' || t.round > round)) mine = false;
      if (!mine) {
        if (t.round > round || far === 0) return;
        if (q.side === this.side && (q.point === 'act' || q.point === 'activate') && far < 2) return;
      }
      // After the reply the others hold their ground up to the Monster Phase: what they would do is much the same for every plan.
      if (reply < 0 && !mine && q.point === 'act' && q.side !== this.side) reply = q.u;
      if (far >= 2 && !mine && q.point === 'act' && q.u !== reply) { const e = { n: q.n, act: { k: 'end' as const } }; if (legal.check(t, e) === null) { this.go(t, e); continue; } }
      this.go(t, this.habit(t, q));
    }
  }
  /** How a copy looks to us at the horizon, in hundredths. */
  private value(t: State): number { this.nodes += this.dear; return t.opts.mode !== 'pve' && t.parties[1] ? value(t, this.side) : t.over ? (t.over.winner === this.side ? 100 : 0) : 50 + standing(t, this.side) * 0.5; }
  /**
   * Sequences of actions, by what the first look at each position says. What comes after an action is judged by how much worse it is than the best that
   * could follow, so the dice of the copy have no say. Two ways to the same position are one plan.
   */
  widen(l: Plan[], me: Uid): Plan[] {
    const out = l.slice(), seen = new Set<string>();
    let row = l.slice(0, this.k.beam);
    for (let deep = 1; deep < 3 && row.length; deep++) {
      const next: Plan[] = [];
      for (const p of row) {
        const t = cloneState(this.world(0));
        this.walk(t, p.acts, me);
        if (!t.ask || t.over || t.ask.point !== 'act' || t.ask.u !== me) continue;
        const key = digest(t);
        if (seen.has(key)) { out.splice(out.indexOf(p), 1); continue; }
        seen.add(key);
        this.nodes += this.dear;
        const l = look(t, this.side), steps = hushed(t, t.units[me], new Turn(l, t.units[me], 4).steps(legal.actions(t, me))), top = steps[0]?.v ?? 0;
        for (const y of steps.slice(1, 4)) { let a: ActionDecl | null = null; try { a = y.make(); } catch { continue; } if (a && legal.check(t, { n: t.ask.n, act: a }) === null) next.push({ acts: [...p.acts, { n: 0, act: a }], why: `${p.why}, then ${y.why}`, est: p.est + y.v - top, sum: 0, n: 0, point: onward(p.point, y.point) }); }
      }
      next.sort((a, b) => b.est - a.est);
      row = next.slice(0, this.k.beam);
      out.push(...row);
    }
    return out.sort((a, b) => b.est - a.est);
  }
  test(p: Plan, i: number, far = this.k.look): void {
    this.done = 0;
    const t = cloneState(this.world(i)), me = this.q.point === 'act' ? this.q.u : -1;
    this.walk(t, p.acts, me);
    this.on(t, me >= 0 ? me : this.q.point === 'activate' ? t.active : -1, far, this.q.point !== 'act' && this.q.point !== 'activate');
    p.sum += this.value(t) + (me >= 0 ? this.along(t, me) - this.done * STEP : 0); p.n++;
  }
  /** How far along this Hero is at the end, by what drew them at the start: what has been done meanwhile takes nothing away. */
  private along(t: State, me: Uid): number { const u = t.units[me], l = look(this.world(0), this.side); return u.at === 'in' && u.hp > 0 ? l.draw(l.s.units[me], u.sq) * ALONG : 0; }
  /** The whole way of an errand: on toward the thing, or home with it, for as long as this activation lasts. */
  errand(p: Plan, me: Uid): void {
    const t = cloneState(this.world(0));
    let from = 0;
    for (let i = 0; i < 4; i++) {
      this.walk(t, p.acts.slice(from), me); from = p.acts.length;
      while (t.ask && !t.over && t.ask.point !== 'act' && t.ask.point !== 'activate' && t.units[me].acting) this.go(t, this.habit(t, t.ask));
      if (!t.ask || t.over || t.ask.point !== 'act' || t.ask.u !== me) return;
      this.nodes += this.dear;
      const l = look(t, this.side), y = new Turn(l, t.units[me], 4).steps(legal.actions(t, me)), next = y.find((z) => z.why === 'leave with the treasure') ?? y.find((z) => z.why.startsWith('take ') && z.point) ?? y.find((z) => z.why.startsWith('go for '));
      let a: ActionDecl | null = null; try { a = next?.make() ?? null; } catch { return; }
      if (!a || legal.check(t, { n: t.ask.n, act: a }) !== null) return;
      p.acts.push({ n: 0, act: a });
    }
  }
  /** Plays plans out side by side, each against the same dice. The worse half is dropped after every second sample, and more of them when the budget runs low. */
  sift(l: Plan[], far = this.k.look): Plan[] {
    // What is expected of a plan before it is played: the average of all, and what the first look says about the difference.
    let base = 0, live = l.slice(), tests = 0;
    const from = this.nodes, est = (p: Plan): number => EST * Math.max(-12, p.est), worth = (p: Plan): number => (p.sum + this.k.trust * (base + est(p))) / (p.n + this.k.trust);
    for (let i = 0; i < this.k.samples; i++) {
      // The first round is the dearest: when the budget is gone, what looked worst is not played out at all.
      for (const p of live) { if (tests > 1 && this.nodes > this.k.nodes * 1.5) break; this.test(p, i, far); tests++; }
      live = live.filter((p) => p.n > 0);
      let sum = 0, n = 0;
      for (const p of l) { sum += p.sum - p.n * est(p); n += p.n; }
      base = sum / Math.max(1, n);
      live.sort((x, y) => worth(y) - worth(x) || y.est - x.est);
      const can = Math.floor((this.k.nodes - this.nodes) / Math.max(1, (this.nodes - from) / tests));
      if (can < 2) break;
      if (i % 2 && live.length > 2) live = live.slice(0, Math.max(2, Math.ceil(live.length / 2)));
      if (live.length > can) live = live.slice(0, can);
    }
    return live;
  }
}

/** What a step is for when another follows it: a blow or treasure at the end of the way says more than the way. */
const onward = (a?: () => Point, b?: () => Point): (() => Point) | undefined => (b ? () => { const x = a?.(), y = b(); return x && (x.k === 'strike' || x.k === 'take' || (y.k !== 'strike' && y.k !== 'take')) ? x : y; } : a);
/** Where the first roll of each sample should lie, from the lowest to the highest: the first two in the middle, and all together evenly spread. */
const SPREAD = [0.35, 0.65, 0.88, 0.12, 0.25, 0.75, 0.55, 0.45, 0.04, 0.96, 0.18, 0.82], DICE = [4, 6, 8, 10, 12];
/** Dice for a sample, from a seed of the rival's own. With few samples, luck would say more about a blow than its odds do, so a bad first roll in one sample stands against a good one in another. */
function even(seed: number, i: number): number {
  const want = SPREAD[i % SPREAD.length];
  let best = seed | 0, top = 1e9;
  for (let k = 0; k < 48; k++) {
    const at = Math.imul(seed + k, 0x9e3779b1) | 0, x = next32({ setup: 0, dice: at, rd: 0, cos: 0 }, 'dice');
    let off = 0; for (const d of DICE) off += Math.abs(((x % d) + 0.5) / d - want);
    if (off < top) { top = off; best = at; }
  }
  return best;
}
/** What tells two copies apart, for a search that comes to the same place by two ways. */
function digest(s: State): string {
  let k = `${s.ask?.point}${s.ask?.u}.${s.round}.${s.zones.length}.${s.parties.map((p) => p?.coins.length).join()}.${s.groups.map((g) => (g.awake ? 1 : 0)).join('')}`;
  for (const u of s.units) k += `|${u.sq}.${u.hp}.${u.thp}.${u.ap}.${u.nrg}.${u.at[0]}${u.chain}${u.carry.join()}${u.cond.map((c) => c.c + (c.d ?? '')).join()}.${u.rules.length}`;
  return k;
}
/** A misjudgement that belongs to a plan, and is the same for a whole activation: from -1 to 1, and mostly small. */
function slip(seed: number, n: number, why: string): number { let h = (seed ^ Math.imul(n + 1, 0x9e3779b1)) | 0; for (let i = 0; i < why.length; i++) h = Math.imul(h ^ why.charCodeAt(i), 0x01000193); const r = picker(h >>> 0 || 1); r(2); r(2); return (r(2001) + r(2001)) / 2000 - 1; }

/** The answer to a question, with its reason. `view` is what one side may know, and `q` its question. */
export function think(view: State, q: Ask, m: Mind): Thought {
  const k: Skill = { ...LEVELS[m.level], ...m.skill }, taste = { ...tasteOf(m.way ?? null), ...m.taste }, pick = picker((m.seed ^ Math.imul(q.n + 1, 0x9e3779b1)) >>> 0 || 1);
  taste.coin *= k.aims;
  if (k.team > 0) taste.focus += 1.5;
  if (k.react > 2) taste.keep *= 1.15;
  return inMood({ side: q.side, taste, sees: k.sees, team: k.team, ...(m.mercy ? { mercy: true } : {}) }, () => {
    const x = new Search(view, q, k, m.seed), s = x.world(0), more: { hurt?: number; ko?: number; point?: Point | undefined } = {}, opts: BotOpts = { react: k.react, hurt: (n, ko) => { more.hurt = n; more.ko = ko; } };
    let d: Decision | null = null;
    if (q.domain === 'act') { const y = act(x, s, m); if (y) { d = y.acts[0]; try { more.point = y.point?.(); } catch { /* The sentence does without. */ } } }
    else if (k.plans && !q.domain && q.options.filter((o) => !o.no).length > 1) d = q.point === 'activate' ? among(x, s, m, 1) : (q.point === 'pick' || q.point === 'units' || q.point === 'order') && !/Initiative/.test(q.title) && (q.max ?? 1) === 1 && q.options.length <= 7 ? among(x, s, m, 0) : null;
    if (!d || legal.check(s, d) !== null) d = scripted(s, q, pick, opts);
    if (m.mercy && d.act && cruel(s, q, d.act)) { const end: Decision = { n: q.n, act: { k: 'end' } }; if (legal.check(s, end) === null) d = end; }
    return { decision: d, reason: reason(look(s, q.side), q, d, more), nodes: Math.round(x.nodes) };
  });
}
/** Would this action harm an enemy Hero who is Knocked Out? */
export function cruel(s: State, q: Ask, a: ActionDecl): boolean {
  const down = (i: Uid): boolean => { const t = s.units[i]; return t.kind === 'hero' && t.side !== q.side && t.hp <= 0; };
  if (q.u < 0 || !s.units.some((t) => t.at === 'in' && down(t.id))) return false;
  try { const p = preview(s, q.u, a); return p.odds.some((o) => o.avg > 0 && down(o.u)) || (a.k !== 'move' && a.k !== 'shift' && p.hits.some(down)); } catch { return false; }
}
const tell = (m: Mind, l: Plan[]): void => m.see?.(l.map((p) => ({ why: p.why, v: p.n ? p.sum / p.n : 0, est: p.est, n: p.n })));

/** What a misjudgement is about: the purpose, and not the square, so that whoever thinks too much of a chest does so for the whole activation and does not turn round halfway. */
function aimed(y: Step): string { let p: Point | undefined; try { p = y.point?.(); } catch { /* The step itself, then. */ } return p && p.k !== 'stay' ? `${p.k}${p.o ?? ''}/${p.u ?? ''}` : y.why; }
/** By how much another plan has to beat a way out with treasure in hand, in points. In the last round nothing does. */
const HOME = 5;
/** The same for whoever could be the next to fall. */
const home = (u: Unit, s: State): number => (u.hp <= maxHp(s, u) * 0.5 ? 3 : 1) * HOME;
/** Badly hurt: the next blow or two could fell them. */
const spent = (u: Unit, s: State): boolean => u.hp <= Math.max(5, maxHp(s, u) * 0.3);
/** And with the very thing in hand that the adventure is about, nearly nothing else is. */
const prize = (l: Look, u: Unit, s: State): number => (u.carry.some((i) => s.objs[i] && ((s.objs[i].x?.primary && (s.objs[i].cv ?? 0) >= 4 * (l.judge?.coin ?? 1)) || l.decides(s.objs[i]))) ? 6 : 1);
/** Whoever stands at a way out with treasure goes, unless staying clearly wins more: treasure that is out cannot be lost again. */
function homeward(s: State, u: Unit, l: Look, all: readonly { why: string; v: number }[]): boolean {
  if (!l.contest || !u.carry.length) return false;
  const out = all.find((y) => y.why === 'leave with the treasure');
  if (!out) return false;
  // One or two blows from falling, nobody walks back in: not for anything, and at no level.
  if (spent(u, s)) return true;
  let top = -1e9; for (const y of all) if (y !== out) top = Math.max(top, y.v);
  return l.left <= 0 || top - out.v < home(u, s) * prize(l, u, s);
}
/** Squares between two squares. On heavy ground a Move is a single step, so to end near the start is only a circle for whoever comes back. */
const far = (w: number, a: Sq, b: Sq): number => Math.max(Math.abs((a % w) - (b % w)), Math.abs(((a / w) | 0) - ((b / w) | 0)));
/** What it has to be worth more, in points, to step out of a hiding place that an AP of this activation has paid for, when there is a blow at the end of the way. */
const SHOWN = 4;
/**
 * Whoever is Hidden, and has paid AP to Hide in this activation, does not step out of hiding with neither a blow, nor anything to take, nor a way out at the end of it:
 * that would only give away what an AP has just bought. To strike from hiding, to slip from shade to shade, and to set out from it in a new activation stay as they are.
 */
export function hushed(s: State, u: Unit, steps: Step[]): Step[] {
  if (!u.used['act:ap:hide'] || !u.cond.some((c) => c.c === 'hidden') || u.cond.some((c) => c.c === 'invisible')) return steps;
  // Where this very action ends counts, by the rules themselves: a long way to another hiding place may stop in the open halfway.
  const open = (y: Step): boolean => {
    let a: ActionDecl | null = null; try { a = y.make(); } catch { return false; }
    if (!a || (a.k !== 'move' && a.k !== 'shift') || a.exit) return false;
    const to = a.path[a.path.length - 1]?.[0]; return to !== undefined && legal.path(s, u.id, a.k === 'shift' ? 'shift' : a.mode, to)?.staysHidden === false;
  };
  const out: Step[] = [];
  for (const y of steps) {
    const k = /^(walk|shift|fly|go for) /.test(y.why) && open(y) ? y.point?.().k ?? 'stay' : null;
    if (!k || k === 'take' || k === 'exit') out.push(y); else if (k === 'strike') out.push({ ...y, v: y.v - SHOWN });
  }
  return out.sort((a, b) => b.v - a.v);
}
/** An action: the most promising first steps, then sequences of them, then the best of those played out. */
function act(x: Search, s: State, m: Mind): Plan | null {
  const { q, k } = x, u = s.units[q.u];
  if (u.sq < 0 || u.at !== 'in') return null;
  const l = look(s, q.side); let steps = hushed(s, u, new Turn(l, u, k.squares).steps(legal.actions(s, u.id))); const plans: Plan[] = [], seen = new Set<string>(), want = Math.max(1, k.plans);
  // Whoever wins by leaving now leaves now, at every level: any blow in between could still turn it.
  const door = l.contest ? legal.actions(s, u.id).find((b) => b.id.startsWith('leave') && !b.no) : undefined;
  if (door) for (const y of steps.filter((z) => z.why.startsWith('leave')).concat({ why: 'leave with the treasure', v: 0, make: () => legal.declare(s, u.id, door.id, [{ sq: [legal.targets(s, u.id, door.id).squares[0]] }]), point: () => ({ k: 'exit' }) } as Step)) {
    let a: ActionDecl | null = null; try { a = y.make(); } catch { continue; }
    const d = a && { n: q.n, act: a }; if (!d || legal.check(s, d) !== null) continue;
    const t = cloneState(s); advance(t, d);
    if (t.over?.winner === q.side) return { acts: [d], why: y.why, est: 0, sum: 0, n: 0, point: y.point };
  }
  // To do nothing at all with an activation has to be clearly better, and not only safer: nobody wins from their corner.
  if (l.contest && !u.spentAp) { for (const y of steps) if (y.why === 'end' || y.why === 'wait') y.v -= IDLE; steps.sort((a, b) => b.v - a.v); }
  // Before any misjudgement. Whoever plays the game out compares there, except in the last round.
  if ((!k.plans || l.left <= 0 || (u.carry.length && spent(u, s))) && homeward(s, u, l, steps)) { const y = steps.find((z) => z.why === 'leave with the treasure')!, a = y.make(), d = a && { n: q.n, act: a }; if (d && legal.check(s, d) === null) return { acts: [d], why: y.why, est: y.v, sum: 0, n: 0, point: y.point }; }
  // With a way out that this very activation can still reach, great treasure goes now, and so does any treasure in the last round or in the hands of the badly hurt.
  if (l.contest && u.carry.length && (l.left <= 0 || prize(l, u, s) > 1 || spent(u, s))) {
    const x = l.exits(u), d = x?.cells.length ? l.way(u, x.cells) : -1, y = x && d >= 0 && (d + x.cost) / l.pace(u) <= u.ap ? steps.find((z) => z.why.startsWith('go for ') && z.point?.()?.k === 'exit') : undefined, a = y?.make(), go = a && { n: q.n, act: a };
    if (y && go && legal.check(s, go) === null) return { acts: [go], why: y.why, est: y.v, sum: 0, n: 0, point: y.point };
  }
  // Whoever carries treasure goes straight on with it, unless something else is plainly better.
  const on = l.contest && u.carry.length && !k.plans ? steps.find((y) => y.why.startsWith('go for ') && y.point?.()?.k === 'exit') : undefined;
  // With a healthy Hero, a small treasure, and rounds to spare there is no hurry, and to go home only to turn round at the door would be foolish.
  if (on && (prize(l, u, s) > 1 || home(u, s) > HOME || l.left <= 2)) { on.v += home(u, s) * prize(l, u, s); steps.sort((x, y) => y.v - x.v); }
  // Once something has been spent, another walk has to lead somewhere: without a blow or something to take at its end, it must be plainly better than to stop.
  if (l.contest && u.spentAp && k.samples < 10) {
    const end = steps.find((y) => y.why === 'end')?.v ?? -1e9, t = (u.x?.trail ?? []) as Sq[], from = t[t.indexOf(-1) + 1] ?? -1, w = s.map.w;
    /** Back to where they set out from, or right beside it. */
    const round = (why: string): boolean => { const to = Number(why.split(' ').pop()); return from >= 0 && u.spentAp <= ((u.x?.acts ?? []) as number[]).length && far(w, to, from) <= Math.min(2, far(w, u.sq, from)); };
    const walk = /^(walk|shift|fly) to (\d+)/, slow = !steps.some((y) => { const to = walk.exec(y.why); return to && far(w, Number(to[2]), u.sq) > 2; });
    steps = steps.filter((y) => !/^(walk|shift|fly) to \d+$/.test(y.why) || y.v >= end + (round(y.why) ? 6 : slow ? 0 : 1) * ONWARD);
  }
  if (k.forgets) for (const y of steps) if (y.trick) y.v -= k.forgets;
  // Whoever misjudges does the wrong thing, and not nothing.
  if (k.noise || k.forgets) { for (const y of steps) if (!y.why.startsWith('leave')) { const by = k.noise * slip(m.seed, s.round * 64 + u.id, aimed(y)); y.v += l.contest && (y.why === 'end' || y.why === 'wait') ? Math.min(0, by) : by; } steps.sort((a, b) => b.v - a.v); }
  const made = (t: State, y: Step): Decision | null => { let a: ActionDecl | null = null; try { a = y.make(); } catch { return null; } const d = a && { n: t.ask!.n, act: a }; return d && legal.check(t, d) === null && !(m.mercy && cruel(t, q, a!)) && !undone(t, q, a!) ? d : null; };
  // To stop here and keep the AP is always looked at, and so is taking what lies at hand: from close by, treasure looks nearly as good as treasure in the pack.
  const must = new Set<string | undefined>(['end', steps.find((y) => y.why.startsWith('go for '))?.why, steps.find((y) => /^(take|use) /.test(y.why))?.why, ...(u.carry.length ? ['leave with the treasure'] : [])]);
  let errand: Plan | undefined;
  const trail = (u.x?.trail ?? []) as Sq[], set = trail[trail.indexOf(-1) + 1] ?? -1, walks = l.contest && u.spentAp > 0 && k.samples < 10 && set >= 0 && u.spentAp <= ((u.x?.acts ?? []) as number[]).length;
  const circle = (a: ActionDecl): boolean => { const to = walks && a.k === 'move' && !a.exit ? a.path[a.path.length - 1]?.[0] ?? -1 : -1; return to >= 0 && far(s.map.w, to, set) <= Math.min(1, far(s.map.w, u.sq, set)); };
  for (const y of steps) {
    if (plans.length >= Math.max(6, want + 2) && !must.has(y.why)) continue;
    const d = made(s, y), key = d && JSON.stringify(d.act);
    if (!d) continue;
    // An errand that ends where they set out from, with only walks in between, is a circle.
    if (circle(d.act!)) continue;
    if (seen.has(key!)) { if (y.why.startsWith('go for ')) { errand = plans.find((p) => JSON.stringify(p.acts[0].act) === key); must.add(errand?.why); } continue; }
    seen.add(key!); plans.push({ acts: [d], why: y.why, est: y.v + fancy(l, u, m.way ?? null, d.act!), sum: 0, n: 0, point: y.point });
    if (y.why.startsWith('go for ')) errand = plans[plans.length - 1];
  }
  if (!plans.length) return null;
  plans.sort((a, b) => b.est - a.est);
  const top = plans[0].est; for (const p of plans) p.est = Math.max(-40, p.est - top);
  if (!k.plans || plans.length < 2) return atHand(l, u, plans[0], plans) ?? plans[0];
  const all = k.beam ? x.widen(plans, u.id) : plans, some = all.slice(0, want).filter((p, i) => i < 3 || p.est > -14), stop = all.filter((p) => must.has(p.why));
  for (const p of stop) if (!some.includes(p)) some.push(p);
  // The errand is played out before the budget can run low.
  const goal = errand ? some.indexOf(errand) : -1;
  if (goal >= 0) { const [p] = some.splice(goal, 1); x.errand(p, u.id); some.splice(1, 0, p); }
  const best = x.sift(some);
  tell(m, some);
  const out = u.carry.length ? some.find((p) => p.why === 'leave with the treasure' && p.n > 0) : undefined;
  if (out && best[0] !== out && best[0].sum / Math.max(1, best[0].n) - out.sum / out.n < home(u, s) * prize(l, u, s) / 2) return out;
  const pick = atHand(l, u, best[0], some) ?? best[0];
  // The same holds on the way there: whoever carries treasure and can go straight on does, unless something else is plainly better.
  if (l.contest && u.carry.length && errand?.n && pick !== errand && (prize(l, u, s) > 1 || home(u, s) > HOME || l.left <= 2) && errand.point?.()?.k === 'exit' && pick.point?.()?.k !== 'exit' && !/^(take|use|leave) /.test(pick.why) && pick.sum / Math.max(1, pick.n) - errand.sum / errand.n < home(u, s) * prize(l, u, s) / 2) return errand;
  return pick;
}
/** From this chance to be felled where they stand, a walk that lowers it by so much is worth more than what lies at hand. */
const DARES = 0.35, SAFER = 0.1;
/**
 * With the last AP, nobody walks away from a chest, or from whatever else pays, that they could have now: a walk brings nothing more in this activation, and they
 * would only have to come back for it. The games that are played out do not see that, for the thing still lies there at their end. Blows and ways out go first.
 */
function atHand(l: Look, u: Unit, best: Plan, all: Plan[]): Plan | null {
  const a = best.acts[0].act;
  if (!l.contest || !a || !/^(move|shift|end|wait|hide)$/.test(a.k) || ((a.k === 'move' || a.k === 'shift') && a.exit) || freeAp(u) !== 1) return null;
  const fall = (sq: number): number => falls(l.danger(u, sq).all, u.hp + u.thp), here = fall(u.sq);
  if (here >= DARES && fall(a.k === 'move' || a.k === 'shift' ? a.path.at(-1)?.[0] ?? u.sq : u.sq) <= here - SAFER) return null;
  return all.find((p) => p.why.startsWith('take ') && p.acts[0].act?.k === 'interact') ?? null;
}
/** One of the options that a question lists. `far`: 1 if it is about a whole activation. */
function among(x: Search, s: State, m: Mind, far: 0 | 1): Decision {
  const q = x.q, plans = q.options.filter((o) => !o.no).map((o): Plan => ({ acts: [{ n: q.n, pick: [o.id] }], why: far ? s.units[Number(o.id)]?.name ?? o.label : o.label, est: 0, sum: 0, n: 0 })), best = x.sift(plans, far ? undefined : 0);
  tell(m, plans);
  return best[0].acts[0];
}
