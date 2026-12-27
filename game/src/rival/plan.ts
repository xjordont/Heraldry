// The plan for one activation: every square that the Hero can still reach, what they could do from there with the AP that are left, and what it is like
// to end there. All plans are worth points on one scale, and the bot takes the first step of the best one. It thinks again before every step.
import type { ActionButton, Need } from '../engine/api.ts';
import { apFor } from '../engine/battle.ts';
import { actCtx, castCtx, castCover, info, isScroll, reached, specsOf, access } from '../engine/cast.ts';
import { C } from '../engine/content.ts';
import { D } from '../engine/data.ts';
import type { Ctx } from '../engine/flow.ts';
import { setName } from '../engine/ops.ts';
import { canPlace, distHalf, sight, SIGHT } from '../engine/geom.ts';
import * as legal from '../engine/legal.ts';
import { moverOf } from '../engine/move.ts';
import { attackOdds, declared } from '../engine/odds.ts';
import { pathTo, reach, type Reach } from '../engine/path.ts';
import { mockPower } from '../engine/preview.ts';
import { flag } from '../engine/query.ts';
import { G2, darkAt, occ, zoneCells } from '../engine/space.ts';
import { abilityMod, canReact, condBlocked, freeAp, gear, speed } from '../engine/unit.ts';
import type { ActionDecl, Half, Obj, Sel, Sq, State, TargetSpec, Uid, Unit } from '../engine/types.ts';
import { COIN, falls, flood, gap, has, slack, STAKE, TUNE, type Arm, type Job, type Look, type Pmf } from './look.ts';
import { outlook, QUEST } from './quest.ts';
import { burden, effect, NRG } from './worth.ts';

export type Dull = Map<string, { n: number; best: number }>;
/** What a step is for: a blow, something to take, the way to a thing, to an enemy, or out, or safer ground. */
export interface Point { k: 'strike' | 'take' | 'use' | 'toward' | 'close' | 'exit' | 'safe' | 'site' | 'stay'; u?: Uid; o?: number }
export interface Step { v: number; why: string; /** Something from the Hero's sheet other than a weapon: a Power, an ability, or an item. */ trick?: boolean; make: () => ActionDecl | null; point?: () => Point }
/** A place to go: what it costs, and in which way of moving. */
interface Place { sq: Sq; ap: number; how: 'stay' | 'walk' | 'fly' | 'shift'; at: number }

const conv = (a: Pmf, b: Pmf): Pmf => { const o = new Array<number>(Math.min(160, a.length + b.length - 1)).fill(0); for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) o[Math.min(159, i + j)] += a[i] * b[j]; return o; };

/** The share of an adventure for which somebody who still sleeps would let us alone. The Swarm wakes one Group at the end of each round from the third on (10.5.7). */
const sooner = (l: Look): number => (l.s.scen.clock !== 'clock.swarm' ? 1 : Math.min(1, (Math.max(0, 3 - l.s.round) + l.s.groups.filter((g) => !g.awake).length * 0.5) / 4));

export class Turn {
  readonly l: Look; readonly u: Unit; readonly s: State; readonly k: number;
  readonly arms: Arm[]; readonly spd: Half;
  readonly places: Place[] = [];
  /** What it is worth to end on each of the places with nothing left. */
  readonly pos: number[] = [];
  /** The best that can be had by going there, with everything that is left afterwards. */
  private go2: number[] = [];
  /** What that would be, in a word. */
  private aim: string[] = [];
  private what: Point[] = [];
  /** The best that moving and staying can do with so many AP, without and with attacks. */
  readonly tail: number[] = []; readonly best: number[] = [];
  private walk: Reach | null = null;
  private gains = new Map<number, number[]>();
  private beside: Uint8Array;
  private quarry: { t: Unit; k: number; from: Int16Array }[] = [];
  private rest: { n: number; cost: number; at: Unit[] }[] = [];
  /** Loss of HP to the Reflex Attacks of those beside us, if we walk away. */
  private leave = 0; private shoot = 0;
  private jobs: { j: Job; w: number; laden: Half }[] = [];
  private moveAp: number; private dodge: number;

  /** How many places and blows are looked at closely. */
  readonly wide: number;
  /** On a copy that the planner plays out: fewer targets and spots are compared, and only the most promising ground is weighed. */
  readonly fast: boolean;
  /** Powers, abilities, and items that have never been worth while in this search, by Hero and button, so that a copy need not look at them again. */
  readonly dull: Dull | null;
  /** What each of them was worth this time. */
  readonly tried: { id: string; v: number }[] = [];

  constructor(l: Look, u: Unit, wide = 6, fast = false, dull: Dull | null = null) {
    this.wide = wide; this.fast = fast; this.dull = dull;
    this.l = l; this.u = u; this.s = l.s; this.k = Math.min(5, Math.max(0, freeAp(u)));
    const s = this.s, g = l.g, w = l.w;
    this.spd = l.pace(u);
    this.arms = l.arms(u).filter((a) => a.ready && a.ap <= this.k);
    this.moveAp = Math.max(1, apFor(s, u, 'move'));
    this.beside = l.once('beside', () => { const b = new Uint8Array(g.n); for (const t of l.foes) { if (t.still) continue; const n = t.sz < 2 ? 1 : t.sz, x = t.sq % w, y = (t.sq / w) | 0; for (let j = Math.max(0, y - 1); j <= Math.min(g.h - 1, y + n); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + n); i++) b[j * w + i] = 1; } return b; });
    for (const t of l.foes) { const k = l.kill(t); if (k > 0.2) this.quarry.push({ t, k, from: flood(g, [t.sq]) }); }
    // Too many to look at each one from every square: those that are worth the most for their distance.
    if (this.quarry.length > 9) { this.quarry.sort((a, b) => b.k / (6 + distHalf(w, u.sq, u.sz, b.t.sq, b.t.sz)) - a.k / (6 + distHalf(w, u.sq, u.sz, a.t.sq, a.t.sz)) || a.t.id - b.t.id); this.quarry.length = 9; }
    // Sleepers whom somebody else wakes in any case cost us nothing more (9.4: they look around at the start of the Monster Phase as well).
    // Whoever is on the way out leaves them behind, and only the blows on the way count.
    const stays = l.contest ? 1 : outlook(l) === 'on' ? sooner(l) : QUEST.past;
    for (const gr of s.groups) if (!gr.awake) {
      const x = l.group(gr.n);
      if (!x.units.length || l.up(gr.n).some((i) => i !== u.id)) continue;
      // What they do to this Hero at once is part of the danger already.
      this.rest.push({ n: gr.n, cost: (x.net < 0 ? Math.min(l.contest ? 12 : QUEST.wake, 1 - x.net * TUNE.wake) : 0.5) * l.taste.wake * stays, at: x.units });
    }
    for (const t of l.foes) if (t.kind !== 'monster' && gap(w, u.sq, u.sz, t.sq, t.sz) <= 1 && freeAp(t) > 0 && canReact(s, t)) {
      let n = 0; for (const a of l.arms(t)) if (a.how === 'melee' && !a.power) n = Math.max(n, l.wound(u, l.hit(a, u, -1)));
      this.leave += n * 0.7;
    }
    if (flag(s, 'noProvoke', u.id)) this.leave = 0;
    this.shoot = this.leave;
    const dex = Math.min(5, abilityMod(s, u, 'DEX'));
    this.dodge = canReact(s, u) ? Math.max(0.05, Math.min(0.9, (9 + dex) / 20)) : 0;
    const gr = gear(s, u);
    if (canReact(s, u) && gr.shield && gr.shield.ad) this.dodge = Math.max(this.dodge, Math.min(0.75, ((gr.shield.adN * (gr.shield.ad + 1)) / 2 + gr.shield.av) / 7));
    this.jobs = this.share().map(({ j, w: x }) => ({ j, w: x, laden: l.laden(u, j.obj && j.goal.k === 'carry' ? j.obj : null) }));
    this.roam();
    this.weigh();
    l.hops.set(u.id, (d, along) => this.hop(d, along));
  }

  /* -------------------------------------------------------------- goals */

  /** Who does what: each thing to be done belongs to whoever is best placed for it, and the others only help. */
  private share(): { j: Job; w: number }[] {
    const l = this.l, all = l.once('assign', () => {
      const pairs: { u: Uid; j: number; v: number; key: string }[] = [], out = new Map<Uid, Map<string, number>>();
      const key = (j: Job): string => `${j.goal.k}.${j.goal.obj ?? ''}.${j.goal.u ?? ''}.${j.goal.sq ?? ''}.${j.goal.who ?? ''}`;
      const heroes = l.mine.filter((u) => u.kind === 'hero');
      for (const u of heroes) l.jobs(u).forEach((j, i) => {
        const ap = u.acted ? 0 : Math.max(0, freeAp(u)), load = l.laden(u, j.goal.k === 'carry' ? j.obj : null);
        let v = this.job(j, u.sq, u, load, ap);
        // Whoever is on the way now stays on it, and whoever stands beside a thing takes it.
        if (u.acting) { if ((j.goal.k === 'carry' || j.goal.k === 'use') && j.obj && ap > 0 && this.near(u.sq, j.obj, u, j.goal.by) && !this.beside[u.sq]) v = 1000 + (j.goal.k === 'use' ? j.worth : this.job(j, u.sq, u, load, ap - 1, true)); if (j.unit && ap >= (j.ap ?? 1) && gap(l.w, u.sq, u.sz, j.unit.sq, j.unit.sz) <= 1) v = 1000 + j.worth; v *= 1.25; }
        pairs.push({ u: u.id, j: i, v: v + (u.carry.length && j.goal.k !== 'exit' ? -5 : 0), key: key(j) });
      });
      pairs.sort((a, b) => b.v - a.v || a.u - b.u || a.j - b.j);
      const taken = new Set<string>(), load = new Map<Uid, number>();
      for (const p of pairs) {
        const m = out.get(p.u) ?? new Map<string, number>(), n = load.get(p.u) ?? 0;
        out.set(p.u, m);
        if (taken.has(p.key)) { if (!m.has(p.key)) m.set(p.key, 0.12); continue; }
        // One thing each, as long as somebody is free.
        const free = heroes.some((h) => h.id !== p.u && !(load.get(h.id) ?? 0) && pairs.some((x) => x.u === h.id && x.key === p.key && x.v > p.v * 0.4));
        if (n > 0 && free) { m.set(p.key, 0.12); continue; }
        taken.add(p.key);
        // What lies at one's feet is taken on the way, and changes nothing about who does the rest.
        if (p.v >= 1000) { m.set(p.key, 1); continue; }
        load.set(p.u, n + 1);
        m.set(p.key, n === 0 ? 1 : n === 1 ? 0.45 : 0.2);
      }
      return { out, key };
    });
    const mine = all.out.get(this.u.id);
    // Without a common plan everybody goes for everything.
    if (!l.shares) return l.jobs(this.u).map((j) => ({ j, w: 0.6 }));
    // Alone, everybody helps to bring down what has to fall.
    return l.jobs(this.u).map((j) => ({ j, w: !l.contest && j.goal.k === 'kill' && j.goal.worth >= 1.5 * l.judge!.coin ? QUEST.pack : mine?.get(all.key(j)) ?? 0.12 }));
  }
  /** What a job is worth from a square, with so many AP left now. `held`: the thing is already in our arms. */
  private job(j: Job, sq: Sq, u: Unit, laden: Half, ap: number, held = false): number {
    const l = this.l, spd = Math.max(1, u === this.u ? this.spd ?? l.pace(u) : l.pace(u)), k = j.goal.k, exit = l.exits(u)?.cost ?? 2;
    let time = ap + 3 * l.left;
    if (k === 'exit' || held) {
      const d = j.out && j.out[sq] >= 0 ? j.out[sq] : 60, need = Math.ceil((d + exit) / laden);
      return j.worth * (slack(time - need) * TUNE.held - d * l.pull);
    }
    // The rest of the work has to fit into the same rounds.
    if (!l.contest && k !== 'hold' && j.goal.worth >= 1.5 * l.judge!.coin) time -= Math.max(0, QUEST.owed * l.backlog - 4 / Math.max(1, l.mine.length));
    const d = j.to && j.to[sq] >= 0 ? j.to[sq] : 60, legs = Math.ceil(Math.max(0, d - (j.goal.enter ? 0 : 3)) / spd);
    if (j.goal.enter && !d) return j.worth;
    if (k === 'carry') {
      const need = legs + j.guard + (j.ap ?? 1) + Math.ceil((j.outFrom + exit) / laden), first = 1 / (1 + Math.exp((legs - ap * 0.5 - j.rival) / 1.6));
      // Alone, distance weighs so much that the way out has to count before the thing is taken as well, or to take it would look like a loss.
      return j.worth * (slack(time - need) * (TUNE.first + 0.4 * first) - (d + (l.contest ? 0 : Math.max(0, j.outFrom))) * l.pull);
    }
    if (k === 'hold' || k === 'guard') return j.worth * ((d <= 2 ? 1 : 0.8 * slack(time - legs)) - d * l.pull);
    // What is still shut is worth clearly less than what has been opened, or to stand beside it would be as good as to open it.
    return j.worth * (slack(time - legs - j.guard - (k === 'use' ? (j.ap ?? 1) + (j.tries ?? 0) : 0)) * (k === 'use' ? 0.6 : 0.85) - d * l.pull);
  }
  private work(sq: Sq, ap: number): number { let n = 0; for (const x of this.jobs) n += x.w * this.job(x.j, sq, this.u, x.j.goal.k === 'exit' ? this.spd : x.laden, ap); return n; }

  /* ------------------------------------------------------------- places */

  private roam(): void {
    const { s, u, l } = this, seen = new Set<Sq>([u.sq]);
    this.places.push({ sq: u.sq, ap: 0, how: 'stay', at: 0 });
    if (u.sq < 0) return;
    const hop = legal.moves(s, u.id, 'walk'), far = Math.min(3, Math.floor(this.k / this.moveAp));
    if (hop.max > 0 && far > 0) {
      const r = (this.walk = reach(G2(s), occ(s), moverOf(s, u, 'walk', { act: 1 }), hop.max * far));
      // Each Move has to end on a square where one may stand, so a long way can take one more than its length says.
      const legs = new Uint8Array(l.g.n), used = new Int16Array(l.g.n);
      for (const q of r.order) if (q !== u.sq && !seen.has(q)) {
        seen.add(q);
        let n = Math.ceil(r.cost[q] / hop.max);
        if (!r.last) {
          let a = r.prev[q] - 1;
          while (a >= 0 && a !== u.sq && r.cost[a] < 0) a = r.prev[a] - 1;
          const root = a < 0 || a === u.sq, c = r.cost[q] - (root ? 0 : r.cost[a]), sp = root ? 0 : used[a], k = root ? 1 : legs[a];
          if (sp + c <= hop.max) { n = k; used[q] = sp + c; } else { n = k + 1; used[q] = c; }
          legs[q] = n;
        }
        if (n <= far) this.places.push({ sq: q, ap: n * this.moveAp, how: 'walk', at: this.places.length });
      }
    }
    if (this.k >= 1) {
      const sh = legal.moves(s, u.id, 'shift'), cost = apFor(s, u, 'shift');
      if (this.leave > 0 || !this.walk) for (let i = 0; i < 25; i++) { const x = (u.sq % l.w) + (i % 5) - 2, y = ((u.sq / l.w) | 0) + ((i / 5) | 0) - 2, q = y * l.w + x; if (x >= 0 && y >= 0 && x < l.w && y < l.g.h && q !== u.sq && sh.cost[q] > 0) this.places.push({ sq: q, ap: Math.max(1, cost), how: 'shift', at: this.places.length }); }
      const fly = legal.moves(s, u.id, 'fly');
      if (fly.max > 0) fly.cost.forEach((c, q) => { if (c > 0 && !seen.has(q)) this.places.push({ sq: q, ap: this.moveAp, how: 'fly', at: this.places.length }); });
    }
  }
  /** Which sleepers would hear us there (9.4): one bit for each of them. */
  private stirs(sq: Sq): number {
    if (!this.rest.length || sq < 0) return 0;
    let m = this.heard.get(sq);
    if (m === undefined) {
      m = 0;
      const quiet = has(this.u, 'hidden') && this.l.shade(this.u, sq);
      this.rest.forEach((g, i) => { if (this.l.hears(g.at, sq, this.u.sz, quiet)) m! |= 1 << i; });
      this.heard.set(sq, m);
    }
    return m;
  }
  private heard = new Map<Sq, number>();
  /** What it costs that those of these bits wake. */
  private woken(m: number): number { let n = 0; if (m) this.rest.forEach((g, i) => { if (m & (1 << i)) n += g.cost; }); return n; }
  private wake(sq: Sq): number { return this.woken(this.stirs(sq)); }
  /** The same for the whole way there: a Group wakes as soon as somebody passes by. */
  private passing(p: Place): number {
    const r = this.walk;
    if (p.how !== 'walk' || !r || !this.rest.length) return this.wake(p.sq);
    let m = this.stirs(p.sq);
    // A node is a square, plus the size of the board for every layer.
    const n = this.l.g.n;
    for (let a = r.last ? r.last[p.sq] : p.sq, i = 0; i < 80 && a >= 0; i++) { a = r.prev[a] - 1; if (a < 0 || a % n === this.u.sq) break; m |= this.stirs(a % n); }
    return this.woken(m);
  }

  /* -------------------------------------------------------------- blows */

  /** Is that enemy in reach of this arm from there? 0 no, 1 yes, 2 with Cover. */
  private aims(a: Arm, sq: Sq, t: Unit): 0 | 1 | 2 {
    const { l, u } = this, near = gap(l.w, sq, u.sz, t.sq, t.sz);
    if (a.how === 'melee') return near <= a.reach ? 1 : 0;
    if (distHalf(l.w, sq, u.sz, t.sq, t.sz) > a.range) return 0;
    const v = sight(l.g, sq, t.sq);
    return v < SIGHT.cover ? 0 : near > 1 && (v === SIGHT.cover || l.g.hide[t.sq]) ? 2 : 1;
  }
  /** Points for 1, 2, and 3 uses of an arm against one enemy. */
  private gain(i: number, t: Unit, cover: boolean): number[] {
    const key = i * 4096 + t.id * 2 + (cover ? 1 : 0), hit = this.gains.get(key);
    if (hit) return hit;
    const { l, u } = this, a = this.arms[i], out = [0], chained = u.kind !== 'monster' && u.kind !== 'summon' && !a.power;
    let sum: Pmf = [1];
    const up = (has(u, 'hidden') || has(u, 'invisible') ? 1 : 0) + (has(t, 'prone') && a.how === 'melee' ? 1 : 0), down = (cover && !a.power ? 1 : 0) + (has(u, 'weakened') || has(u, 'blinded') ? 1 : 0) + (has(t, 'prone') && a.how !== 'melee' ? 1 : 0);
    const dodge = t.kind !== 'monster' && freeAp(t) > 0 && canReact(this.s, t) ? 0.88 : 1, sure = a.sure * (cover && a.power ? 0.7 : 1) * dodge;
    for (let n = 1; n <= (a.power ? 1 : 3); n++) {
      const nth = u.chain + n, dis = down + (chained && nth >= 2 && !(a.agile && nth === 2) ? 1 : 0), adv = (n === 1 ? up : has(t, 'prone') && a.how === 'melee' ? 1 : 0) > 0 ? (dis ? 0 : 1) : dis ? -1 : 0;
      sum = conv(sum, l.hit(a, t, adv));
      out.push(l.blow(t, sum, sure) - (a.power ? this.fee(a.power) : 0));
    }
    if (a.area) { let more = 0; for (const x of l.foes) if (x !== t && gap(l.w, x.sq, x.sz, t.sq, t.sz) <= a.area) more += l.blow(x, l.hit(a, x, 0), a.sure) * 0.8; for (const x of l.mine) if (x !== u && gap(l.w, x.sq, x.sz, t.sq, t.sz) <= a.area) more -= l.wound(x, l.hit(a, x, 0), a.sure) * 0.6; out[1] += more > 0 ? more * l.taste.area : more; }
    this.gains.set(key, out);
    return out;
  }
  private fee(p: string): number { const x = info(p); return (x.nrg ?? 0) * NRG * (this.l.left > 0 ? 1 : 0.2); }

  /** The best use of 0 to k AP from a square, and what else there is to look forward to. */
  private fight(p: Place): { by: number[]; on: Uid[]; hope: number; dear: Uid } {
    const { l, u } = this, m = this.k - p.ap, by = new Array<number>(m + 1).fill(0), on = new Array<Uid>(m + 1).fill(-1), hot = this.beside[p.sq] && this.shoot > 0;
    let hope = 0, dear = -1;
    for (const { t, k, from } of this.quarry) {
      let near = 99;
      for (let i = 0; i < this.arms.length; i++) {
        const a = this.arms[i], see = m >= a.ap ? this.aims(a, p.sq, t) : 0;
        if (see) {
          const g = this.gain(i, t, see === 2), less = a.how !== 'melee' && hot ? this.shoot * 0.8 : 0;
          for (let n = 1; n < g.length && n * a.ap <= m; n++) if (g[n] - less * n > by[n * a.ap]) { by[n * a.ap] = g[n] - less * n; on[n * a.ap] = t.id; }
        }
        const d = a.how === 'melee' ? (from[p.sq] < 0 ? 60 : from[p.sq]) - a.reach * 3 : distHalf(l.w, p.sq, u.sz, t.sq, t.sz) - a.range + (sight(l.g, p.sq, t.sq) < SIGHT.cover ? 6 : 0);
        near = Math.min(near, d <= 0 ? 0 : d / this.spd);
      }
      if (near < 90) { const h = k * l.tune.hope * Math.exp(-near * TUNE.near); if (h > hope) { hope = h; dear = t.id; } }
    }
    for (let i = 1; i <= m; i++) if (by[i - 1] > by[i]) { by[i] = by[i - 1]; on[i] = on[i - 1]; }
    return { by, on, dear, hope: l.left > 0 || !u.acted ? hope : hope * 0.3 };
  }
  /** AP that are kept for a Reaction. */
  private keep(d: { now: number; blows: number }, n: number): number {
    if (n <= 0 || !d.blows || !this.dodge) return 0;
    const each = d.now / d.blows, hp = this.u.hp + this.u.thp;
    return this.l.taste.keep * Math.min(n, d.blows) * each * this.dodge * this.l.hurt(this.u) * (d.now >= hp * 0.6 ? 1.5 : 1);
  }

  private weigh(): void {
    const { l, u, k } = this, risk = this.walk?.risk;
    for (let j = 0; j <= k; j++) { this.tail.push(-1e9); this.best.push(-1e9); }
    for (const p of this.places) {
      const d = l.danger(u, p.sq), hp = u.hp + u.thp, x = falls(d.all, hp), f = this.fight(p);
      let v = -d.all * l.hurt(u) - x * l.life(u) + this.work(p.sq, 0) + f.hope + l.site(u, p.sq) + l.draw(u, p.sq);
      v -= this.passing(p);
      if (p.ap > 0) v -= (p.how === 'walk' ? this.leave + (risk ? risk[p.sq] * (hp <= 8 ? 2.4 : 0.9) : 0) : 0) + p.ap * (l.moody ? 0.2 : 0.05);
      this.pos.push(v);
      const grab = this.grab(p);
      let b = -1e9, what = '', is: Point = { k: 'stay' };
      for (let j = p.ap; j <= k; j++) {
        const m = j - p.ap;
        b = v + this.keep(d, m); what = ''; is = { k: 'stay' };
        this.tail[j] = Math.max(this.tail[j], b);
        for (let n = 1; n <= m; n++) if (f.by[n]) { const x = v + f.by[n] + this.keep(d, m - n); if (x > b) { b = x; what = `, strike with ${n} AP`; is = { k: 'strike', u: f.on[n] }; } }
        if (grab && m > 0) { const g = grab(m), x = v + g.v; if (x > b) { b = x; what = g.u === undefined ? ', take something' : ', use something'; is = g.u === undefined ? { k: 'take', o: g.o } : { k: 'use', u: g.u }; } }
        this.best[j] = Math.max(this.best[j], b);
      }
      this.go2.push(b); this.aim.push(what); this.what.push(is);
    }
  }
  /** What going there is for: the blow or the treasure at the end of it, or else whatever is better there than here. */
  private point(p: Place): Point {
    const { l, u } = this, is = this.what[p.at];
    if (is.k !== 'stay' || !p.ap) return is;
    const here = this.places[0], hp = u.hp + u.thp, cost = (sq: Sq): number => { const d = l.danger(u, sq).all; return -d * l.hurt(u) - falls(d, hp) * l.life(u); }, a = this.fight(here), b = this.fight(p);
    let best: Point = { k: 'safe' }, top = cost(p.sq) - cost(u.sq);
    const put = (v: number, x: Point): void => { if (v > top) { top = v; best = x; } };
    for (const x of this.jobs) { const exit = x.j.goal.k === 'exit', v = (sq: Sq): number => x.w * this.job(x.j, sq, u, exit ? this.spd : x.laden, 0); put(v(p.sq) - v(u.sq), exit ? { k: 'exit' } : x.j.obj ? { k: 'toward', o: x.j.obj.id } : x.j.goal.u !== undefined ? { k: 'close', u: x.j.goal.u } : { k: 'site' }); }
    if (b.dear >= 0) put(b.hope - a.hope, { k: 'close', u: b.dear });
    put(l.site(u, p.sq) - l.site(u, u.sq), { k: 'site' });
    return best;
  }
  /** What this activation would be for, if it began now. */
  purpose(): Point { let at = 0; for (let i = 1; i < this.go2.length; i++) if (this.go2[i] > this.go2[at] + 1e-9) at = i; return this.point(this.places[at]); }
  /** What it is worth to stand on any square at all, for questions that offer some. */
  at(sq: Sq): number {
    const { l, u } = this, d = l.danger(u, sq), x = falls(d.all, u.hp + u.thp), f = this.fight({ sq, ap: 0, how: 'stay', at: 0 });
    return -d.all * l.hurt(u) - x * l.life(u) + this.work(sq, 0) + f.hope + l.draw(u, sq) + (this.k > 0 ? f.by[this.k] : 0) - this.wake(sq);
  }
  /** What it gains to be moved up to `d` inches by an effect: along the ground, or straight there. */
  hop(d: number, along: boolean): number {
    const { l, u, s } = this;
    return l.once(`hop${u.id}.${d}.${along ? 1 : 0}`, () => {
      if (u.sq < 0 || d <= 0) return 0;
      const from = along ? flood(l.g, [u.sq]) : null, o = occ(s), was = this.pos[0], n = Math.min(8, Math.floor(d)), x = u.sq % l.w, y = (u.sq / l.w) | 0;
      let top = 0;
      for (let j = Math.max(0, y - n); j <= Math.min(l.g.h - 1, y + n); j++) for (let i = Math.max(0, x - n); i <= Math.min(l.w - 1, x + n); i++) {
        const q = j * l.w + i;
        if (q === u.sq || distHalf(l.w, u.sq, 1, q, 1) > d * 2 || (from && (from[q] < 0 || from[q] > d * 2)) || !canPlace(l.g, o, q, u.sz)) continue;
        top = Math.max(top, this.place(q) - was);
      }
      return top;
    });
  }
  /** What it is like to end there, without anything that is still to be done. */
  private place(sq: Sq): number { const { l, u } = this, d = l.danger(u, sq); return -d.all * l.hurt(u) - falls(d.all, u.hp + u.thp) * l.life(u) + this.work(sq, 0) + this.fight({ sq, ap: this.k, how: 'stay', at: 0 }).hope + l.draw(u, sq) - this.wake(sq); }
  /** What picking up or using something from this square adds, by the AP that are there for it, or null. */
  private grab(p: Place): ((m: number) => { v: number; o: number; u?: Uid }) | null {
    if (this.u.kind !== 'hero') return null;
    const l: { o: number; u?: Uid; f: (m: number) => number }[] = [];
    for (const x of this.jobs) {
      const o = x.j.obj, k = x.j.goal.k, t = x.j.unit;
      if (t && gap(this.l.w, p.sq, this.u.sz, t.sq, t.sz) <= 1) { const was = x.w * this.job(x.j, p.sq, this.u, x.laden, 0); l.push({ o: -1, u: t.id, f: (m) => (m >= (x.j.ap ?? 1) ? x.j.worth - was : -1e9) }); continue; }
      if (this.beside[p.sq] || !o || (k !== 'carry' && k !== 'use') || o.held >= 0 || !this.near(p.sq, o, this.u, x.j.goal.by)) continue;
      const was = x.w * this.job(x.j, p.sq, this.u, x.laden, 0);
      l.push({ o: o.id, f: (m) => (m >= (x.j.ap ?? 1) ? (k === 'use' ? x.j.worth : this.job(x.j, p.sq, this.u, x.laden, m - (x.j.ap ?? 1), true)) - was : -1e9) });
    }
    return l.length ? (m) => { let v = -1e9, o = -1, u: Uid | undefined; for (const x of l) { const n = x.f(m); if (n > v) { v = n; o = x.o; u = x.u; } } return { v, o, ...(u === undefined ? {} : { u }) }; } : null;
  }
  private near(sq: Sq, o: Obj, u = this.u, by?: Sq[]): boolean { for (const c of by ?? o.cells ?? [o.sq]) if (gap(this.l.w, sq, u.sz, c, 1) <= 1) return true; return false; }

  /* -------------------------------------------------------------- steps */

  /** Everything that could be done first, with its worth. */
  steps(bs: ActionButton[]): Step[] {
    const { s, u, l, k } = this, out: Step[] = [], d0 = l.danger(u, u.sq), at = (id: string): ActionButton | undefined => bs.find((b) => b.id === id && !b.no);
    const add = (v: number, why: string, make: Step['make'], point?: Step['point']): void => { if (Number.isFinite(v)) out.push({ v, why, make, ...(point ? { point } : {}) }); };
    const then = (ap: number): number => (k - ap >= 0 ? this.best[k - ap] : -1e9);
    // Stay, and keep what is left for Reactions.
    const stay = this.pos[0];
    if (at('end')) add(stay + this.keep(d0, k), 'end', () => ({ k: 'end' }));
    // To wait is to stop, for whoever has to spend an AP first (3.3.1). After that it only wastes one.
    if (at('wait') && (!l.moody || !at('end'))) add(stay + this.keep(d0, k - at('wait')!.cost.ap) - 0.6, 'wait', () => ({ k: 'wait' }));
    // Go somewhere, and do something there.
    if (this.places.length > 1) {
      const top: { p: Place; v: number }[] = [], wide = this.wide;
      for (const p of this.places) {
        if (!p.ap) continue;
        const v = this.go2[p.at];
        if (top.length < wide || v > top[top.length - 1].v) { top.push({ p, v }); top.sort((a, b) => b.v - a.v || a.p.at - b.p.at); if (top.length > wide) top.length = wide; }
      }
      for (const { p, v } of top) add(v, `${p.how} to ${p.sq}${this.aim[p.at]}`, () => this.go(p), () => this.point(p));
    }
    // Straight on to what is worth the most, or home with it: always one of the plans, whatever else looks better now.
    const goal = l.moody && l.contest && this.places.length > 1 ? this.errand() : null;
    if (goal) add(this.go2[goal.p.at], `go for ${goal.p.sq}`, () => this.go(goal.p), () => goal.is);
    // Strike from here, and then go or stay.
    const shots: { a: Arm; i: number; t: Unit; see: number; v: number }[] = [];
    this.arms.forEach((a, i) => {
      if (a.power || !at(a.id)) return;
      for (const q of this.quarry) { const see = this.aims(a, u.sq, q.t); if (!see) continue; const g = this.gain(i, q.t, see === 2); let v = -1e9; for (let n = 1; n < g.length && n * a.ap <= k; n++) v = Math.max(v, g[n] + this.tail[k - n * a.ap]); shots.push({ a, i, t: q.t, see, v: v - (a.how !== 'melee' && this.beside[u.sq] ? this.shoot * 0.8 : 0) }); }
    });
    shots.sort((a, b) => b.v - a.v || a.t.id - b.t.id || a.i - b.i);
    for (const x of shots.slice(0, this.wide - 1)) this.strike(x, at(x.a.id)!, add);
    this.sweep(bs, add);
    // Everything else on the bar.
    for (const b of bs) {
      if (b.no) continue;
      const [kind] = b.id.split(':'), ap = b.cost.ap;
      if (ap > k) continue;
      switch (kind) {
        case 'stand': { const shut = this.beside[u.sq] ? 2.5 : 0; add(then(ap) + (k - ap > 0 ? 3.2 : 1.2) + shut + d0.all * 0.25 * l.hurt(u), 'stand', () => ({ k: 'stand' })); break; }
        case 'douse': add(then(ap) + Math.min(7, burden(l, { ...u, cond: [] }, 'burning', u.cond.find((c) => c.c === 'burning')?.d ?? 0) + (u.hp <= 4 ? 6 : 0)), 'douse', () => ({ k: 'douse' })); break;
        case 'hide': if (l.moody && !this.watched()) break;
          // Whoever is harmed at the end of the activation is seen again (11989). Then to Hide is only worth a blow from hiding in the same activation.
          if (this.bared()) { const blow = this.lurk(k - ap, d0) - then(ap); if (k - ap <= 0 || blow < 1) break; add(then(ap) + blow, 'hide', () => ({ k: 'hide' })); break; } add(this.lurk(k - ap, d0) + Math.min(5, d0.all * 0.45) * l.hurt(u) + ((k - ap > 0 || l.left > 0) && this.watched() ? 1.4 : 0), 'hide', () => ({ k: 'hide' })); break;
        case 'spot': { const t = legal.targets(s, u.id, b.id).units.find((x) => !x.no); if (t) add(then(ap) + 1 + l.kill(s.units[t.u]) * 0.1, 'spot', () => ({ k: 'spot', t: t.u })); break; }
        case 'reload': add(then(ap) + this.idle(b.id), 'reload', () => legal.declare(s, u.id, b.id)); break;
        case 'wake': { const t = legal.targets(s, u.id, b.id).units.find((x) => !x.no); if (t) add(then(ap) + 3 + l.dpr(s.units[t.u]) * 0.9, 'wake an ally', () => ({ k: 'wake', t: t.u })); break; }
        case 'bandage': { const t = legal.targets(s, u.id, b.id).units.find((x) => !x.no); if (t) add(then(ap) + 9, 'bandage', () => legal.declare(s, u.id, b.id, [{ u: [t.u] }])); break; }
        case 'trip': case 'push': this.shove(b, add, then(ap)); break;
        case 'leave': if (!this.jobs.some((x) => x.j.goal.k === 'exit')) this.flee(b, add); else this.out(b, add); break;
        case 'gear': this.regear(b, add, then(ap)); break;
        case 'power': case 'ability': case 'item': case 'interact': { const n = out.length; this.use(b, add); if (kind !== 'interact') for (const y of out.slice(n)) if (y.point === undefined) y.trick = true; break; }
        default:
      }
    }
    return out.sort((a, b) => b.v - a.v);
  }

  /** What the scenario pays for most, dropped or carried, and how close to it this Hero can come now. */
  private errand(): { p: Place; is: Point } | null {
    const { l, u } = this;
    let best: Int16Array | null = null, is: Point = { k: 'exit' }, top = 0;
    for (const { j } of this.jobs) {
      if (u.carry.length ? j.goal.k === 'exit' && j.out && true : j.goal.k === 'carry' && j.obj && j.to && (l.decides(j.obj) || j.obj.x?.primary)) { const v = j.worth; if (v > top) { top = v; best = u.carry.length ? j.out : j.to; is = u.carry.length ? { k: 'exit' } : { k: 'toward', o: j.obj!.id }; } }
    }
    if (!best) return null;
    let p: Place | null = null, near = best[u.sq] < 0 ? 1e9 : best[u.sq];
    if (near <= (u.carry.length ? 0 : 3)) return null;
    for (const x of this.places) if (x.ap && best[x.sq] >= 0 && best[x.sq] < near) { near = best[x.sq]; p = x; }
    return p ? { p, is } : null;
  }
  /** The best that can be done from here without a step: to walk on would only give away again what Hide has gained. */
  private lurk(ap: number, d: { now: number; blows: number }): number {
    const by = this.fight(this.places[0]).by;
    let n = 0;
    for (let i = 0; i <= ap; i++) n = Math.max(n, by[i] + this.keep(d, ap - i));
    return this.pos[0] + n;
  }
  /** Is it certain that the end of this activation harms us here, and so ends Hidden? A storm outside Cover, freezing fog, Shadow's Pull, and Bleeding. */
  private bared(): boolean {
    const { s, u, l } = this, any = (x: string): boolean => s.global.some((y) => y.r.includes(x));
    if (!l.g.hide[u.sq] && (any('howling-sandstorm') || any('whiteout-blizzard'))) return true;
    if (any('shadows-pull') && u.kind === 'hero' && darkAt(s, u.sq) > 0) return true;
    if (u.cond.some((c) => c.c === 'bleeding' || c.c === 'burning')) return true;
    return s.zones.some((z) => z.name === 'Freezing Fog' && zoneCells(s, z).includes(u.sq));
  }
  /** Is anybody about from whom one could hide? Those who sleep, or lie on the ground, look for nobody. */
  private watched(): boolean { return this.l.foes.some((f) => f.kind !== 'monster' || !!this.s.groups[f.group - 1]?.awake); }
  /** The first Move of the way to a place. */
  private go(p: Place): ActionDecl | null {
    const { s, u } = this;
    if (p.how === 'shift') { const x = legal.path(s, u.id, 'shift', p.sq); return x ? { k: 'shift', path: x.path } : null; }
    if (p.how === 'fly') { const x = legal.path(s, u.id, 'fly', p.sq); return x ? { k: 'move', mode: 'fly', path: x.path } : null; }
    const one = legal.moves(s, u.id, 'walk');
    let to = p.sq;
    if (one.cost[to] <= 0) { const w = pathTo(this.walk!, to) ?? []; to = -1; for (const [q] of w) if (one.cost[q] > 0 && this.walk!.cost[q] >= 0 && this.walk!.cost[q] <= one.max) to = q; }
    if (to < 0) return null;
    const x = legal.path(s, u.id, 'walk', to);
    return x ? { k: 'move', mode: 'walk', path: x.path } : null;
  }

  /** An attack from here, by the exact odds and with the best of its options. */
  private strike(x: { a: Arm; i: number; t: Unit; see: number; v: number }, b: ActionButton, add: (v: number, why: string, make: Step['make'], point?: Step['point']) => void): void {
    const { s, u, l } = this, { a, t } = x, base = { w: a.w, ...(a.w2 !== undefined ? { w2: a.w2 } : {}), ...(a.nat ? { nat: a.nat } : {}), how: a.how, t: [t.id] };
    const worth = (o: object, opts?: string[]): number => { const odds = attackOdds(s, u, { ...base, ...o, ...(opts?.length ? { opts } : {}) }, t); return l.blow(t, odds.dist as unknown as Pmf); };
    let top = worth({}), pick: { two?: boolean; opts?: string[] } = {};
    for (const o of b.opts ?? []) {
      if (o.no || o.id === 'sweep') continue;
      try { const v = o.id === 'two' ? worth({ two: true }) : worth({}, [o.id]) + (/^(type|coat):/.test(o.id) ? 0 : 0.4); if (v > top + 0.05) { top = v; pick = o.id === 'two' ? { two: true } : { opts: [o.id] }; } } catch { /* An option that needs more to be known first. */ }
    }
    const dodge = t.kind !== 'monster' && freeAp(t) > 0 && canReact(s, t) ? 0.88 : 1, first = this.gain(x.i, t, x.see === 2)[1];
    add(x.v + top * dodge - first, `${a.id} at ${t.name}`, () => ({ k: 'attack', ...base, ...pick }), () => ({ k: 'strike', u: t.id }));
  }
  /** One roll against everybody within reach. */
  private sweep(bs: ActionButton[], add: (v: number, why: string, make: Step['make']) => void): void {
    const { s, u, l } = this;
    for (const b of bs) {
      if (b.no || !b.opts?.some((o) => o.id === 'sweep' && !o.no)) continue;
      const d = legal.declare(s, u.id, b.id, [], ['sweep']);
      if (d.k !== 'attack' || d.t.length < 2) continue;
      let v = 0;
      for (const t of d.t) { const p = attackOdds(s, u, d, s.units[t]).dist as unknown as Pmf; v += s.units[t].side === l.side ? -l.wound(s.units[t], p) : l.blow(s.units[t], p); }
      add(v + this.tail[this.k - b.cost.ap], 'sweep', () => d);
    }
  }
  /** A weapon that has to be loaded or taken out first is worth part of a shot. */
  private idle(id: string): number {
    const l = this.l, w = Number(id.split(':')[1]);
    let n = 0;
    for (const a of l.arms(this.u)) if (a.w === w && a.how !== 'melee') for (const t of l.foes.slice(0, 8)) n = Math.max(n, l.blow(t, l.hit(a, t, 0)));
    return n * (this.k > 1 ? 0.8 : 0.45);
  }
  /** Push and Trip: a Check, and then somebody who is down or out of the way. */
  private shove(b: ActionButton, add: (v: number, why: string, make: Step['make']) => void, then: number): void {
    const { s, u, l, k } = this, trip = b.id.startsWith('trip');
    for (const x of legal.targets(s, u.id, b.id).units) {
      const t = s.units[x.u];
      if (x.no || t.side === l.side || (trip && (has(t, 'prone') || condBlocked(s, t, 'prone', u.id, null, 'act.trip')))) continue;
      const d = legal.declare(s, u.id, b.id, [{ u: [t.id] }]), p = legalOdds(s, u, d);
      if (p <= 0) continue;
      let v: number, bad = 0;
      if (trip) {
        let mine = 0; for (const a of this.arms) if (a.how === 'melee' && !a.power && this.aims(a, u.sq, t)) mine = Math.max(mine, l.blow(t, l.hit(a, t, 0)) - l.blow(t, l.hit(a, t, -1)));
        v = p * (burden(l, t, 'prone') + mine * Math.min(2, k - 1));
      } else {
        const x1 = u.sq % l.w, y1 = (u.sq / l.w) | 0, x2 = t.sq % l.w, y2 = (t.sq / l.w) | 0, dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1), X = x2 + dx, Y = y2 + dy, q = X < 0 || Y < 0 || X >= l.w || Y >= l.g.h ? -1 : Y * l.w + X;
        bad = q < 0 ? 0 : l.g.tags[q] & 4 ? 6 : l.g.tags[q] & 64 || l.g.elev[q] < l.g.elev[t.sq] - 1 ? 5 : 0;
        // It frees us from somebody who hits harder than we do up close.
        v = p * (0.5 + bad + (this.arms.some((a) => a.how !== 'melee') ? l.dpr(t) * 0.12 : 0));
      }
      // A small chance to move somebody by one square is not worth the AP, unless something bad waits for them there.
      if (!trip && p < 0.25 && bad === 0) continue;
      add(then + v, `${b.id} ${t.name}`, () => d);
    }
  }
  /** Leaves with what we carry. */
  private out(b: ActionButton, add: (v: number, why: string, make: Step['make']) => void): void {
    const { s, u, l } = this, spare = legal.targets(s, u.id, b.id).squares;
    if (!spare.length) return;
    const n = this.jobs.filter((x) => x.j.goal.k === 'exit').reduce((m, x) => m + x.j.goal.worth, 0);
    // What the Hero could still do if they stayed: a little for each round, less when nothing is left to win.
    let more = 0; for (const x of this.jobs) if (x.j.goal.k !== 'exit') more = Math.max(more, x.w * this.job(x.j, u.sq, u, x.laden, this.k));
    const stay = Math.min(l.left, 3) * 1.2 + more * 0.6 - l.taste.early;
    // Alone, with the work done or given up, there is nothing to stay for. Whoever wins by leaving goes at once, unless others would lose what they carry (10.5.10).
    const how = l.contest ? 'on' : outlook(l), j = l.judge, wins = how === 'home' && !!j && j.out(0).length + 1 >= j.need;
    const others = wins ? l.mine.reduce((m, x) => m + (x === u ? 0 : l.coins(l.loot(x))), 0) : 0;
    add(l.coins(n) + this.gone(n) - (how === 'on' ? stay : 0) + (wins ? QUEST.win - others : how === 'on' ? 0 : QUEST.gone), 'leave with the treasure', () => legal.declare(s, u.id, b.id, [{ sq: [this.door(spare)] }]));
  }
  private door(spare: readonly Sq[]): Sq { return spare.includes(this.u.sq) ? this.u.sq : spare[0]; }
  /** What it adds or costs that nobody of ours is left to change the score, if this Hero is the last. The others go on without us, as long as there are any. */
  private gone(n: number): number {
    const { s, u, l } = this;
    if (!l.contest || l.mine.some((x) => x !== u && x.kind === 'hero') || l.fallen.length) return 0;
    const rivals = l.foes.filter((x) => x.kind === 'hero').length, m = l.margin(), end = rivals ? (m + n - rivals * (l.left + 0.5) * 0.8) / l.haze : (m + n) / 0.4;
    return COIN * STAKE * (Math.tanh(end) - Math.tanh((m + n) / l.haze)) - (s.over ? 0 : 0.5);
  }
  /** Runs away when staying means to fall for nothing, or when leaving settles it. */
  private flee(b: ActionButton, add: (v: number, why: string, make: Step['make']) => void): void {
    const { s, u, l } = this, spare = legal.targets(s, u.id, b.id).squares;
    if (!spare.length || u.carry.length) return;
    if (l.contest) add(this.gone(0) - l.life(u) * 0.95, 'leave', () => legal.declare(s, u.id, b.id, [{ sq: [this.door(spare)] }]));
    else if (l.danger(u, u.sq).all > (u.hp + u.thp) * 1.2) add(-l.life(u) * 0.6 - (this.k > 0 ? 2 : 0), 'flee', () => legal.declare(s, u.id, b.id, [{ sq: [this.door(spare)] }]));
  }
  /** What a set of weapons is good for from where we stand. It depends on the set alone, so nobody ever changes back and forth. */
  private holds(set: readonly { i: number; both: boolean }[], ap: number): number {
    const { u, l } = this;
    let now = 0, soon = 0;
    for (const x of set) {
      if (u.items[x.i] && D.shield(u.items[x.i])) { soon += 1.2; continue; }
      for (const a of l.unpacked(u, x.i, x.both)) for (const q of this.quarry) {
        const v = l.blow(q.t, l.hit(a, q.t, u.chain > 0 ? -1 : 0));
        if (this.aims(a, u.sq, q.t)) now = Math.max(now, v * (a.how !== 'melee' && this.beside[u.sq] ? 0.6 : 1) * Math.max(0, Math.min(1.6, ap)));
        else { const d = a.how === 'melee' ? q.from[u.sq] - 3 : distHalf(l.w, u.sq, u.sz, q.t.sq, q.t.sz) - a.range; if (d >= 0) now = Math.max(now, (v * Math.max(0, Math.min(1.5, ap - 1)) * 0.9) / (1 + Math.max(0, d / this.spd - 1))); soon = Math.max(soon, v * 0.15); }
      }
    }
    return now + soon;
  }
  /** Changes weapons when others serve better here. */
  private regear(b: ActionButton, add: (v: number, why: string, make: Step['make']) => void, then: number): void {
    const { s, u } = this, held = u.items.flatMap((x, i) => (x.slot === 'main' || x.slot === 'off' || x.slot === 'both' ? [{ i, both: x.slot === 'both' }] : [])), was = this.holds(held, this.k);
    let best = 0, how = '';
    for (const x of legal.targets(s, u.id, b.id).picks) {
      if (x.no) continue;
      const v = this.holds(x.id.split(',').filter(Boolean).map((part) => { const [slot, i] = part.split(':'); return { i: Number(i), both: slot === 'both' }; }), this.k - b.cost.ap) - was;
      if (v > best) { best = v; how = x.id; }
    }
    if (how && best > 0.6) add(then + best, `take ${how}`, () => legal.declare(s, u.id, b.id, [], [how]));
  }

  /** Hands on what we carry to somebody who will get it out sooner. */
  private relay(b: ActionButton, add: (v: number, why: string, make: Step['make']) => void): void {
    const { s, u, l, k } = this, own = this.jobs.find((x) => x.j.goal.k === 'exit' && x.j.out);
    if (!own) return;
    const job = { ...own.j, goal: { ...own.j.goal, k: 'exit' as const } }, out = own.j.out!, was = this.best[k];
    for (const x of legal.targets(s, u.id, b.id).units) {
      const t = s.units[x.u];
      if (x.no || t.kind !== 'hero' || t.side !== l.side) continue;
      const cost = l.exits(t)?.cost ?? 2, time = (t.acted ? 0 : Math.max(0, freeAp(t))) + 3 * l.left, need = (sq: Sq, spd: Half): number => Math.ceil(((out[sq] >= 0 ? out[sq] : 60) + cost) / Math.max(1, spd));
      const theirs = slack(time - need(t.sq, l.laden(t, s.objs[u.carry[0]] ?? null))) * (1 - falls(l.danger(t, t.sq).all, t.hp + t.thp)), ours = slack(k + 3 * l.left - need(u.sq, this.spd)) * (1 - falls(l.danger(u, u.sq).all, u.hp + u.thp));
      if (theirs > ours + 0.12) add(was + job.worth * (theirs - ours) - b.cost.ap, `hand it to ${t.name}`, () => legal.declare(s, u.id, b.id, [{ u: [t.id] }]));
    }
  }
  /** A Power, an ability, something from the pack, or something on the board. */
  private use(b: ActionButton, add: (v: number, why: string, make: Step['make'], point?: Step['point']) => void): void {
    const { s, u, l, k } = this, [kind] = b.id.split(':');
    const goal = kind === 'interact' ? this.jobs.find((x) => x.j.obj?.id === Number(b.id.split(':')[1])) : undefined;
    if (goal && (goal.j.goal.k === 'carry' || goal.j.goal.k === 'use')) {
      const g = this.grab(this.places[0]);
      if (g) { const o = goal.j.obj!, was = goal.w * this.job(goal.j, u.sq, u, goal.laden, 0), v = (goal.j.goal.k === 'use' ? goal.j.worth : this.job(goal.j, u.sq, u, goal.laden, k - 1, true)) - was; add(Math.max(this.pos[0], this.tail[Math.max(0, k - b.cost.ap)]) + v, `take ${o.name}`, () => legal.declare(s, u.id, b.id), () => ({ k: 'take', o: o.id })); return; }
    }
    // What the scenario wants done to a combatant beside us.
    const deal = kind === 'ability' ? this.jobs.find((x) => x.j.unit && b.id === `ability:${x.j.goal.act}@${x.j.unit.id}`) : undefined;
    if (deal) { const t = deal.j.unit!; add(Math.max(this.pos[0], this.tail[Math.max(0, k - b.cost.ap)]) + deal.j.worth - deal.w * this.job(deal.j, u.sq, u, deal.laden, 0), b.label, () => legal.declare(s, u.id, b.id), () => ({ k: 'use', u: t.id })); return; }
    // What is put down has to be picked up again, and what is handed over is gone.
    const does = kind === 'interact' || kind === 'ability' ? C.acts.get((kind === 'interact' ? b.id.split(':').slice(2) : b.id.split(':').slice(1)).join(':').replace(/@\d+$/, ''))?.spec.do ?? [] : [];
    if (does.some((o) => (o.op === 'custom' && o.fn === 'putDown') || (o.op === 'object' && o.how === 'drop'))) return;
    if (does.some((o) => o.op === 'custom' && o.fn === 'handOver')) { this.relay(b, add); return; }
    // Out of a form goes only who has done nothing in it yet this time, and never for nothing: to change and change back is no plan.
    if (l.moody && u.form && does.some((o) => o.op === 'revoke' && o.rule === 'form')) { const at = u.rules.find((r) => r.id === u.form!.id)?.until; if (!u.spentAp && !(at?.t === 'actEnd' && at.n > u.acts)) add(this.best[k] - 1.5, b.label, () => legal.declare(s, u.id, b.id)); return; }
    if (this.dull) { const x = this.dull.get(`${u.id}|${b.id}`); if (x && x.n > 1 && x.best < -5) return; }
    const t = aim(this, b);
    if (!t) { this.tried.push({ id: b.id, v: -99 }); return; }
    // Whatever changes nothing that matters is left alone, however little it costs.
    if (l.moody && t.v <= (kind === 'interact' ? 0.2 : 0.45)) { this.tried.push({ id: b.id, v: -99 }); return; }
    const ap = b.cost.ap, after = k - ap >= 0 ? Math.max(this.best[k - ap], this.pos[0]) : -1e9;
    let price = (b.cost.nrg ?? 0) * NRG * (l.left > 0 ? 1 : 0.25) + (b.cost.hp ?? 0) * l.hurt(u) + ((b.cost.hp ?? 0) >= u.hp ? 40 : 0);
    // Things that are used up are for the moment that needs them, and there are fewer of those near the end.
    if (kind === 'item') price += 0.5 + 0.35 * l.left;
    this.tried.push({ id: b.id, v: after + t.v - price });
    add(after + t.v - price, `${b.label}${t.on}`, () => t.act);
  }
}

const legalOdds = (s: State, u: Unit, d: ActionDecl): number => {
  if (d.k !== 'push' && d.k !== 'trip') return 0;
  const n = (d.k === 'push' ? abilityMod(s, u, 'STR') : abilityMod(s, u, d.ab)) + 9, p = Math.max(1, Math.min(19, n)) / 20;
  // Push and Trip are made with Disadvantage.
  return p * p;
};
/** The best targets for a button, and what they are worth. */
export function aim(t: Turn, b: ActionButton): { v: number; act: ActionDecl; on: string } | null {
  const { s, u, l } = t, [kind, ...rest] = b.id.split(':'), id = rest.join(':');
  let prog: string, specs: TargetSpec[], c: Ctx, ent: string, k: 'power' | 'scroll' | 'item' | 'ability', sure = 1;
  const opts: string[] = [];
  if (kind === 'power' || (kind === 'item' && isScroll(u.items[Number(id)].e))) {
    ent = kind === 'power' ? id : u.items[Number(id)].e; k = kind === 'power' ? 'power' : 'scroll';
    const P = C.powers.get(ent);
    if (!P) return null;
    prog = P.prog; specs = specsOf(P.spec); c = castCtx(ent, u);
    const x = info(ent);
    sure = l.casts(u, ent);
    if (k === 'scroll' && !access(u, x.trad, x.tier)) sure *= sure;
  } else {
    const a = kind === 'item' ? C.uses.get(u.items[Number(id)].e) : C.acts.get(kind === 'interact' ? rest.slice(1).join(':') : id.replace(/@\d+$/, ''));
    if (!a) return null;
    ent = a.ent; k = kind === 'item' ? 'item' : 'ability'; prog = a.prog; specs = a.spec.target ?? []; c = actCtx(s, u, a, undefined, kind === 'item' ? Number(id) : undefined);
  }
  const worth = (sel: Sel[]): number => {
    const r = reached(s, u, specs, sel, c), x: Ctx = { ...c, names: { ...(c.names ?? {}) }, sel };
    setName(x, 'area', r.area); if (r.cells) setName(x, 'cells', r.cells); if (r.point >= 0) setName(x, 'point', r.point);
    x.tgt = r.tg[0] ?? r.area[0] ?? x.self;
    const src = mockPower(s, u, ent, k, specs, { tg: r.tg, aff: r.aff }, prog, x), y = k === 'power' || k === 'scroll' ? info(ent) : null;
    // What answers the declaration, such as Empowered Cantrip, has a say in the damage. Nearly always nothing does, and that costs nothing.
    const ready = y && src.damaging ? declared(s, src, 'castDeclared', { tier: y.tier, trad: y.trad, kind: ent }) : null, e = effect(l, u, prog, x, ready?.src ?? src, ready?.s);
    let p = sure;
    if (k !== 'item' && k !== 'ability' && src.harmful && castCover(s, u, specs, sel, c, src)) p *= p;
    // An enemy who can still answer is hit less often.
    if (src.harmful && !src.noDodge && r.aff.some((i) => s.units[i].side !== l.side && s.units[i].kind !== 'monster' && freeAp(s.units[i]) > 0)) p *= 0.9;
    let v = e.v * p;
    // Harm that finds nobody but our own side is no use of anything, whatever else comes with it.
    if (l.moody && src.harmful && r.aff.length && !r.aff.some((i) => s.units[i].side !== l.side)) v -= 1000;
    // Whoever is woken by it, or left Hidden to do it, counts as well.
    if (src.harmful) for (const i of r.aff) { const m = s.units[i]; if (m.kind === 'monster' && !s.groups[m.group - 1]?.awake) { const n = l.group(m.group).net; if (n < 0) v += n * 0.8; } }
    return v;
  };
  const sel: Sel[] = [];
  let v = -1e9, on = '';
  for (let i = 0; i < 6; i++) {
    const n: Need | undefined = legal.targets(s, u.id, b.id, sel, opts).need;
    if (!n) break;
    const x = legal.targets(s, u.id, b.id, sel, opts), at = (y: Sel): Sel[] => { const z = sel.slice(); while (z.length < n.i) z.push({}); z[n.i] = { ...(z[n.i] ?? {}), ...y }; return z; };
    const from: { y: Sel; v: number }[] = [];
    if (n.k === 'unit') {
      const us = x.units.filter((y) => !y.no).map((y) => y.u);
      if (!us.length) { if (n.min > 0) return null; sel[n.i] = { ...(sel[n.i] ?? {}), u: [] }; continue; }
      us.sort((a, d) => near(l, u, s.units[a]) - near(l, u, s.units[d]) || a - d);
      const each = us.slice(0, t.fast ? 3 : 8).map((y) => ({ y, v: worth(at({ u: [y] })) })).sort((a, d) => d.v - a.v || a.y - d.y);
      const take = each.filter((y, j) => j < n.min || (j < n.max && y.v > (j ? 0.1 : -1e9))).slice(0, Math.max(1, n.max));
      if (!take.length) return null;
      sel[n.i] = { ...(sel[n.i] ?? {}), u: take.map((y) => y.y) };
      while (sel.length < n.i) sel.push({});
      v = take.length > 1 ? worth(sel) : take[0].v; on = ` on ${take.map((y) => s.units[y.y].name).join(', ')}`;
      continue;
    }
    if (n.k === 'pick') { const p = x.picks.find((y) => !y.no); if (!p) return null; opts.push(p.id); continue; }
    if (n.k === 'object') for (const o of x.objects.slice(0, 4)) from.push({ y: { o: [o] }, v: 0 });
    else if (n.k === 'item') for (const o of x.picks.filter((y) => !y.no).slice(0, 4)) from.push({ y: { o: [Number(o.id)] }, v: 0 });
    else if (n.k === 'area') { for (const q of spots(l, x.squares, t.fast ? 2 : 5)) from.push({ y: { at: q }, v: 0 }); } else if (n.k === 'dir') { const step = Math.max(1, Math.floor(x.squares.length / (t.fast ? 6 : 12))); for (let j = 0; j < x.squares.length; j += step) from.push({ y: { dir: x.squares[j] }, v: 0 }); } else {
      // A square: where we would like to be, or where it does the enemy harm.
      const ps = new Map(t.places.map((p) => [p.sq, t.pos[p.at]] as const)), l2 = x.squares.map((q) => ({ q, v: ps.get(q) ?? -5 - Math.min(...l.foes.map((f) => distHalf(l.w, f.sq, f.sz, q, 1)), 40) * 0.05 })).sort((a, d) => d.v - a.v || a.q - d.q);
      const want = Math.max(1, n.min), y = l2.slice(0, want).map((z) => z.q);
      if (y.length < n.min) return null;
      from.push({ y: { sq: y }, v: 0 });
    }
    if (!from.length) return null;
    if (from.length > 1 || i === 0) for (const y of from) y.v = worth(at(y.y));
    from.sort((a, d) => d.v - a.v);
    const z = at(from[0].y); sel.length = 0; sel.push(...z); v = Math.max(from[0].v, -1e8);
  }
  if (v < -1e8) v = worth(sel);
  // Options that cost no more are taken when they add something.
  const act = legal.declare(s, u.id, b.id, sel, opts.length ? opts : undefined);
  return { v, act, on };
}
const near = (l: Look, u: Unit, t: Unit): number => distHalf(l.w, u.sq, u.sz, t.sq, t.sz) - (t.side === l.side ? (1 - t.hp / Math.max(1, t.hpMax)) * 20 : l.kill(t) * 0.5);
/** The most promising centres of an area: those with enemies close by. */
function spots(l: Look, qs: Sq[], n: number): Sq[] {
  const out: { q: Sq; v: number }[] = [];
  for (const q of qs) { let v = 0; for (const f of l.foes) { const d = gap(l.w, q, 1, f.sq, f.sz); if (d <= 3) v += l.kill(f) * (d <= 1 ? 1 : d === 2 ? 0.7 : 0.35); } for (const f of l.mine) { const d = gap(l.w, q, 1, f.sq, f.sz); if (d <= 3) v -= 6 * (d <= 1 ? 1 : 0.6); } out.push({ q, v }); }
  out.sort((a, b) => b.v - a.v || a.q - b.q);
  return out.slice(0, n).map((x) => x.q);
}
