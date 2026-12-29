// A Monster's attack step (9.5, steps 2 and 3, and Multi-Attack in 9.6): which attacks, in which order, and against whom.
import { attackNo, rangeOf } from '../engine/attack.ts';
import { C } from '../engine/content.ts';
import { defOps, take, type G } from '../engine/core.ts';
import { D } from '../engine/data.ts';
import { compile } from '../engine/expr.ts';
import { bandsFlat } from '../engine/geom.ts';
import { hasCond, touch } from '../engine/query.ts';
import { adj, dist, engages, revealed } from '../engine/space.ts';
import { attacksOf, helpless, profile, reachOf, steered } from '../engine/unit.ts';
import type { Choice, MultiSpec, Sq, State, Uid, Unit } from '../engine/types.ts';
import { foe, from, sees, struck } from './sight.ts';
import { choose, look, settle, valid, type Pick } from './target.ts';

type AtkHow = 'melee' | 'ranged' | 'thrown';
export interface Form { nat?: string; w: number; how: AtkHow; name: string }
/** What a rule asks of an attack step. Everything is optional: without it, step 2 of the script decides. */
export interface StrikeArgs {
  u: Uid;
  /** Only these enemies, as long as one of them can be attacked. */
  at?: Uid[];
  /** Nobody else, whatever happens. */
  only?: 1;
  /** `n` attacks with this natural attack in place of the usual ones. */
  nat?: string; n?: number;
  pick?: MultiSpec['pick']; prefer?: string; spread?: MultiSpec['spread'];
  how?: 'melee' | 'ranged';
  /** From a firing position: ranged attacks come first (7673). */
  fire?: 1;
  adv?: string[]; dis?: string[]; free?: 1;
  /** Range that the rule prints for it, in inches. */
  range?: number;
  rule?: string; ruleV?: Record<string, number>;
}
export interface Struck { dealt: number; hurt: Uid[]; killed: Uid[]; crit: number; n: number; t: Uid }

/** The Multi-Attack that applies now, with the changes that its rule makes, or null. */
export function multiOf(s: State, u: Unit): { id: string; name: string; seq: string[]; pick?: MultiSpec['pick']; prefer?: string; spread?: MultiSpec['spread'] } | null {
  const m = u.mon ? D.profile(u.mon.m).multi : undefined;
  if (!m) return null;
  const e = look(s, u, u.mon!.primary ?? -1), v = C.rules.get(m.id)?.spec.multi?.find((x) => !x.if || !!compile(x.if)(e)), l = v?.seq ?? m.seq, seq: string[] = [];
  for (const x of l) for (let i = 0; i < (x.n ?? 1); i++) seq.push(x.nat);
  return seq.length ? { id: m.id, name: C.names.get(m.id) ?? 'Multi-Attack', seq, ...(v?.pick ? { pick: v.pick } : {}), ...(v?.prefer ? { prefer: v.prefer } : {}), ...(v?.spread ? { spread: v.spread } : {}) } : null;
}
/** The ways to use one natural attack, or every attack that the Monster can use without a rule that names it. */
export function forms(s: State, u: Unit, nat?: string, how?: StrikeArgs['how']): Form[] {
  let l: Form[];
  if (nat) { const a = D.nat(nat), far: AtkHow = a.thrown ? 'thrown' : 'ranged'; l = [...(a.kind !== 'ranged' ? ['melee' as const] : []), ...(a.kind !== 'melee' ? [far] : [])].map((h) => ({ nat, w: -1, how: h, name: a.name })); } else l = attacksOf(s, u).map((a) => ({ ...(a.nat ? { nat: a.nat } : {}), w: a.w, how: a.how, name: a.p.name }));
  return how ? l.filter((x) => (how === 'melee') === (x.how === 'melee')) : l;
}
/** Is this attack legal against `x` from where the Monster stands? A ranged one needs a target that the Monster perceives, as far as this attack reaches (RC532 7749). */
export const can = (s: State, u: Unit, f: Form, x: Unit, range?: number): boolean =>
  !attackNo(s, u, { w: f.w, ...(f.nat ? { nat: f.nat } : {}), how: f.how, t: [x.id], ...(range !== undefined ? { range } : {}) }) && (f.how === 'melee' || sees(s, u, x) || sees(s, u, x, range === undefined ? rangeOf(s, u, profile(s, u, f.w, f.nat, f.how)) : range * 2));

/** Enemies whom at least one of these ways could attack. */
export function open(s: State, u: Unit, l: Form[], range?: number): Unit[] {
  if (!l.length) return [];
  // Whoever is too far away for all of them needs no closer look.
  let near = 0, far = 0;
  for (const f of l) { const p = profile(s, u, f.w, f.nat, f.how); if (f.how === 'melee') near = Math.max(near, reachOf(s, u, p)); else far = Math.max(far, range === undefined ? rangeOf(s, u, p) : range * 2); }
  const w = s.map.w;
  return valid(s, u, s.units.filter((x) => struck(s, u, x) && ((near > 0 && bandsFlat(w, u.sq, u.sz, x.sq, x.sz) <= near) || (far > 0 && dist(s, u, x) <= far)))).filter((x) => l.some((f) => can(s, u, f, x, range)));
}

/** Whom one attack goes to, among those it can reach. */
export function victim(s: State, u: Unit, l: Unit[], a: StrikeArgs, hit: Uid[]): Pick {
  const none: Pick = { tied: [], why: 'only' };
  if (a.spread === 'only') l = l.filter((x) => !hit.includes(x.id));
  else if (a.spread === 'first') { const least = Math.min(...l.map((x) => hit.filter((h) => h === x.id).length)); l = l.filter((x) => hit.filter((h) => h === x.id).length === least); }
  if (!l.length) return none;
  if (a.at) {
    const f = l.filter((x) => a.at!.includes(x.id)), live = f.filter((x) => x.hp > 0);
    if (live.length) return choose(s, u, live, a.prefer ? { prefer: a.prefer } : {});
    if (f.length && (a.only || !l.some((x) => x.hp > 0 && engages(s, u, x)))) return choose(s, u, f);
    if (a.only) return none;
  }
  const how = a.prefer ? { prefer: a.prefer } : {};
  if (a.pick && a.pick !== 'engaged') return choose(s, u, l, { ...how, rank: a.pick });
  // The priority that the sequence states comes before the normal ones, that for the Engaged included (7749, D-732).
  if (a.prefer) { const f = compile(a.prefer), first = l.filter((x) => !!f(look(s, u, x.id))); if (first.length) l = first; }
  // Step 2: the Engaged enemy with the lowest current HP. Nobody Engaged: the Primary Target, then the normal priorities.
  const e = l.filter((x) => x.hp > 0 && engages(s, u, x));
  if (e.length) { const p = choose(s, u, e, { ...how, rank: 'low' }); return p.why === 'only' ? { ...p, why: 'engaged' } : p; }
  return choose(s, u, l, { ...how, rank: 'primary' });
}
/** The legal ways to attack `x`: melee before ranged, or ranged first from a firing position. */
export function waysAt(s: State, u: Unit, l: Form[], x: Unit, a: StrikeArgs): Form[] {
  const ok = l.filter((f) => can(s, u, f, x, a.range)), near = ok.filter((f) => f.how === 'melee'), far = ok.filter((f) => f.how !== 'melee');
  return a.fire ? (far.length ? far : near) : near.length ? near : far;
}
/** What is attacked with, in order. An empty name stands for any legal attack. */
export function sequence(s: State, u: Unit, a: StrikeArgs): { seq: string[]; a: StrikeArgs; multi?: string } {
  if (a.nat) return { seq: Array.from({ length: a.n ?? 1 }, () => a.nat!), a };
  const m = multiOf(s, u);
  if (m && !a.n) {
    const b = { ...a, ...(a.pick || a.at ? {} : m.pick ? { pick: m.pick } : {}), ...(a.prefer ? {} : m.prefer ? { prefer: m.prefer } : {}), ...(a.spread ? {} : m.spread ? { spread: m.spread } : {}) };
    // It counts only if at least one of its attacks is legal. From a firing position, one of those must be ranged (7673).
    const near = a.fire && forms(s, u, undefined, 'ranged').length ? 'ranged' : a.how;
    if (m.seq.some((n) => victim(s, u, open(s, u, forms(s, u, n, near), a.range), b, []).tied.length)) return { seq: m.seq, a: b, multi: m.name };
  }
  return { seq: Array.from({ length: a.n ?? 1 }, () => ''), a };
}
/** Runs a question about the place where a Monster will stand: Hidden enemies with whom they are Engaged there have lost Hidden by then (1909). */
export function exposed<T>(s: State, u: Unit, f: () => T): T {
  const near = s.units.filter((x) => x.hp > 0 && hasCond(x, 'hidden') && foe(s, u, x) && adj(s, u, x));
  if (!near.length) return f();
  touch(s);
  const l = near.filter((x) => revealed(s, x)), was = l.map((x) => x.cond);
  for (const x of l) x.cond = x.cond.filter((c) => c.c !== 'hidden');
  touch(s);
  try { return f(); } finally { l.forEach((x, i) => { x.cond = was[i]; }); touch(s); }
}
/** The attacks that the Monster would make from a place, if nobody reacts and nobody falls. Each names every target that a tie allows. */
export interface Blow { nat?: string; w: number; how: AtkHow; name: string; tied: Uid[]; /** Chance of this way among equals, as 1 in `of`. */ of: number; /** Its place in the sequence. */ i: number }
export interface Forecast { multi?: string; blows: Blow[] }
export function forecast(s: State, u: Unit, a: StrikeArgs, sq: Sq = u.sq, z: number = u.z): Forecast {
  return from(u, sq, z, () => exposed(s, u, () => {
    const q = sequence(s, u, a), hit: Uid[] = [], blows: Blow[] = [];
    for (const [i, nat] of q.seq.entries()) {
      const l = forms(s, u, nat || undefined, a.how), p = victim(s, u, open(s, u, l, a.range), q.a, hit);
      if (!p.tied.length) continue;
      hit.push(p.tied[0]);
      const w = waysAt(s, u, l, s.units[p.tied[0]], q.a);
      for (const f of w) blows.push({ ...f, tied: p.tied, of: w.length, i });
    }
    return { ...(q.multi ? { multi: q.multi } : {}), blows };
  }));
}
/** Could the Monster attack anybody, or somebody in particular, from a place? */
export const canStrike = (s: State, u: Unit, a: StrikeArgs, sq: Sq = u.sq, z: number = u.z): boolean => from(u, sq, z, () => {
  const l = forms(s, u, a.nat, a.how).concat(a.nat ? [] : (multiOf(s, u)?.seq ?? []).flatMap((n) => forms(s, u, n, a.how)));
  return open(s, u, l, a.range).some((x) => !a.at || a.at.includes(x.id) || (!a.only && x.hp > 0 && engages(s, u, x)));
});

const fit = (s: State, u: Unit): boolean => u.at === 'in' && u.hp > 0 && !u.x?.cut && !helpless(s, u);
defOps({
  /** The attack step of a Monster. v: StrikeArgs. Result: Struck, or null when nothing was attacked. */
  strike(g: G, f) {
    const s = g.s, v = f.v as StrikeArgs & { seq?: string[]; i: number; hit: Uid[]; r: Struck; a: StrikeArgs; l?: Form[] }, u = s.units[v.u];
    if (f.step === 0) { const q = sequence(s, u, v as StrikeArgs); v.seq = q.seq; v.a = { ...q.a }; delete (v.a as { seq?: unknown }).seq; v.i = 0; v.hit = []; v.r = { dealt: 0, hurt: [], killed: [], crit: 0, n: 0, t: -1 }; f.step = 1; }
    if (f.step === 2) {
      const k = take(f) as { crit?: boolean; dealt?: Record<string, number>; killed?: Uid[] } | null;
      if (k) {
        v.r.n++; if (k.crit) v.r.crit = 1;
        for (const x in k.dealt ?? {}) if (k.dealt![x] > 0) { v.r.dealt += k.dealt![x]; if (!v.r.hurt.includes(Number(x))) v.r.hurt.push(Number(x)); }
        for (const x of k.killed ?? []) if (!v.r.killed.includes(x)) v.r.killed.push(x);
      }
      f.step = 1;
    }
    const go = (k: Form, t: Uid): void => {
      v.hit.push(t); v.r.t = t;
      f.step = 2;
      g.push('attack', { u: u.id, w: k.w, ...(k.nat ? { nat: k.nat } : {}), how: k.how, t: [t], ...(v.free ? { free: 1 } : {}), ...(v.adv?.length ? { adv: [...v.adv] } : {}), ...(v.dis?.length ? { dis: [...v.dis] } : {}), ...(v.rule ? { rule: v.rule, ...(v.ruleV ? { ruleV: v.ruleV } : {}) } : {}), ...(v.range !== undefined ? { range: v.range } : {}) });
    };
    // Whoever steers them names each target and the attack (5832, 7443).
    if (f.step === 3) { const [i, t] = (take(f) as string[])[0].split('|').map(Number), l = v.l!; delete v.l; f.step = 1; if (t >= 0) return go(l[i], t); }
    const boss = steered(s, u, 'targets');
    while (v.i < v.seq!.length && fit(s, u) && !s.over) {
      const nat = v.seq![v.i++] || undefined, l = forms(s, u, nat, v.how);
      if (boss) {
        const can1 = open(s, u, l, v.range).filter((x) => v.a.spread !== 'only' || !v.hit.includes(x.id)), own = can1.filter((x) => v.at?.includes(x.id)), at = own.length || v.only ? own : can1;
        const opts = at.flatMap((x) => l.flatMap((k, i): Choice[] => (can(s, u, k, x, v.range) ? [{ id: `${i}|${x.id}`, label: `${k.name}${k.how === 'thrown' ? ' (thrown)' : ''}: ${x.name}`, u: x.id }] : [])));
        if (!opts.length) continue;
        const all = !!steered(s, u, 'attacks');
        if (opts.length === 1 && !all) return go(l[Number(opts[0].id.split('|')[0])], opts[0].u!);
        v.l = l; f.step = 3;
        return g.ask(s.units[boss.en.own].side, 'pick', u.id, `${u.name}: whom to attack`, [...opts, ...(all ? [{ id: 'no|-1', label: 'No attack' }] : [])], { ent: C.rules.get(boss.en.r.path)?.ent, ctx: { atk: 1 } });
      }
      const p = victim(s, u, open(s, u, l, v.range), v.a, v.hit);
      if (!p.tied.length) continue;
      const t = settle(g, p.tied, `${u.name}: whom to attack`), w = waysAt(s, u, l, s.units[t], v.a), k = w[g.rd(w.length, `${u.name}: which attack`, w.map((x) => x.name))];
      if (!k) continue;
      return go(k, t);
    }
    return g.pop(v.r.n || v.hit.length ? v.r : null);
  },
});
