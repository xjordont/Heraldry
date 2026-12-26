// The ops that only Monsters use (docs/EFFECTS.md, section 13), and the words that expressions gain: route(), allyOn(), ready(), canHide(), speedBy(),
// blocks(), and the members `primary` and `lastHit`.
import { C } from '../engine/content.ts';
import { take } from '../engine/core.ts';
import { num, test, VOC, type ECtx } from '../engine/expr.ts';
import { ctx } from '../engine/flow.ts';
import { bandsFlat, distHalf } from '../engine/geom.ts';
import { MORE, setName, sqName, type Run } from '../engine/ops.ts';
import { allied } from '../engine/query.ts';
import { engages, hideBlocked, reaches } from '../engine/space.ts';
import { speedOf } from '../engine/move.ts';
import { meleeReach, steered } from '../engine/unit.ts';
import { lookCtx } from '../engine/target.ts';
import { straightRun } from '../engine/path.ts';
import type { Op, PathStep, Sq, State, Uid, Unit } from '../engine/types.ts';
import { approachGoes, charged, directed, lookAt, speedBy, strikeArgs } from './plan.ts';
import { pickOf, spend } from './script.ts';
import type { Struck } from './strike.ts';
import { anyOf, settle } from './target.ts';
import { foe, sees } from './sight.ts';

type As<K extends Op['op']> = Extract<Op, { op: K }>;
const who = (r: Run): Unit => r.g.s.units[r.c.self];
const says = (r: Run, x?: string): boolean => !x || test(x, lookCtx(r.g.s, r.c));
const label = (r: Run): string => C.name(r.c.ent ?? r.path.split('#')[0]);

MORE.approach = (r: Run, o: As<'approach'>) => {
  const g = r.g, s = g.s, u = who(r);
  if (r.st === 0) {
    if (!u || u.at !== 'in' || !says(r, o.if)) return;
    setName(r.c, 'walked', 0); setName(r.c, 'passed', []);
    // Their own movement replaces the normal movement of the activation (7790), whether or not there was a way to go.
    if (!o.extra && u.acting) u.used['act:ownMove'] = 1; else if (o.extra) u.used['act:extraMove'] = 1;
    let l = approachGoes(s, u, r.c, o);
    if (!l?.length) return;
    // First whom to go to, and then one of the ways that lead there.
    if (l.some((x) => x.to !== l![0].to)) { const t = settle(g, [...new Set(l.map((x) => x.to!))], `${u.name}, ${label(r)}: toward whom`); l = l.filter((x) => x.to === t); }
    const go = l[anyOf(g, l.length, `${u.name}, ${label(r)}: which way`, (i) => sqName(s.map.w, l[i].end))];
    if (!go.path.length) return;
    r.x.trail = [u.sq, ...go.path.map((p) => p[0])];
    // Whoever steers them chooses the way, unless it is a straight run at somebody.
    if (!o.line && steered(s, u, 'path')) { r.x.free = 1; g.push('walk', { u: u.id, mode: go.mode, d: Math.min(speedOf(s, u, go.mode), o.d === undefined ? 9999 : num(o.d, lookCtx(s, r.c)) * 2), by: u.id, must: 1, fall: go.path, ability: 1, ...(o.extra ? {} : { act: 1 }), ...(go.mode === 'shift' ? {} : { move: 1 }) }); return 1; }
    g.push('move', { u: u.id, mode: go.mode, path: go.path, max: go.cost, ...directed(u, o), ...(go.mode === 'shift' ? {} : { move: 1 }) });
    return 1;
  }
  const k = take(r.f) as { moved?: number; passed?: Uid[] } | null, all = r.x.trail as Sq[], end = all.lastIndexOf(u.sq), trail = end < 0 ? all : all.slice(0, end + 1);
  setName(r.c, 'walked', k?.moved ?? 0);
  if (r.x.free) { setName(r.c, 'passed', k?.passed ?? []); return; }
  // Whoever was near while the Monster was on their way, not only where they started or stopped.
  const near = o.pass === undefined ? null : num(o.pass, lookCtx(s, r.c)) * 2, mid = trail.slice(1, -1), w = s.map.w;
  setName(r.c, 'passed', s.units.filter((x) => x.at === 'in' && x.id !== u.id && mid.some((q) => (near === null ? bandsFlat(w, q, u.sz, x.sq, x.sz) <= 1 : distHalf(w, q, u.sz, x.sq, x.sz) <= near))).map((x) => x.id));
};
MORE.strike = (r: Run, o: As<'strike'>) => {
  const s = r.g.s, u = who(r);
  if (r.st === 0) {
    for (const k of ['hit', 'crit']) setName(r.c, k, 0);
    setName(r.c, 'killed', []); setName(r.c, 'hurt', []);
    if (!u || u.at !== 'in' || !says(r, o.if)) return;
    r.g.push('strike', { ...strikeArgs(s, r.c, o, label(r)), ...(o.mods ? { rule: `${r.path}.rule`, ...(r.c.v ? { ruleV: r.c.v } : {}) } : {}) });
    return 1;
  }
  const k = take(r.f) as Struck | null;
  if (k) { setName(r.c, 'hit', k.dealt); setName(r.c, 'killed', k.killed); setName(r.c, 'crit', k.crit); setName(r.c, 'hurt', k.hurt); setName(r.c, 'struck', k.t); }
};
MORE.ability = (r: Run, o: As<'ability'>) => {
  const u = who(r);
  if (r.st !== 0) { take(r.f); return; }
  if (!u || u.at !== 'in' || !says(r, o.if)) return;
  const l = lookAt(r.g.s, u, o.id);
  if (!l.ok) return;
  spend(u, l.act!.ent);
  r.g.push('ability', { u: u.id, r: o.id, sel: l.sels[pickOf(r.g, u, l)], free: 1 });
  return 1;
};
MORE.spend = (r: Run, o: As<'spend'>) => { if (says(r, o.if)) spend(who(r), o.id); };

function ranAt(s: State, u: Unit, x: Unit, act: boolean): number {
  const l = (u.acting ? u.x?.trail ?? [] : []) as Sq[], acts = (u.x?.acts ?? []) as number[];
  let best = 0;
  for (let i = l.indexOf(-1); i >= 0;) {
    const j = l.indexOf(-1, i + 1);
    if (act && !acts.includes(i)) { i = j; continue; }
    const part = l.slice(i + 1, j < 0 ? undefined : j), r = straightRun(s.map.w, part[0], part.slice(1).map((q) => [q, 'w'] as PathStep), { toward: { sq: x.sq, sz: x.sz }, sz: u.sz });
    if (r && r.len > best) best = r.len;
    i = j;
  }
  return best / 2;
}
const unit = (c: ECtx, x: number): Unit | null => (x >= 0 ? c.s.units[x] : null);
Object.assign(VOC.fn, {
  /** Has `a` a legal route to a place from which they could attack `b`, now or later? */
  route: { args: 2, run: (c: ECtx, a: number, b: number) => { const u = unit(c, a), x = unit(c, b); return !!u && !!x && !!approachGoes(c.s, u, ctx({ self: a, tgt: b }), { op: 'approach', to: 'tgt' }); } },
  /** Is an ally of `a` Engaged with `b`? */
  allyOn: { args: 2, run: (c: ECtx, a: number, b: number) => { const u = unit(c, a), x = unit(c, b); return !!u && !!x && c.s.units.some((y: Unit) => y.id !== a && y.at === 'in' && y.hp > 0 && !foe(c.s, u, y) && foe(c.s, y, x) && engages(c.s, y, x)); } },
  /** Is this Recharge ability of `self` available? */
  ready: { args: 1, run: (c: ECtx, id: string) => { const u = unit(c, c.self); return !!u && charged(u, id); } },
  /** Is another allied combatant of `a` within the melee distance of `a` from `b` (7752)? A Knocked Out one counts too (R-172). The body of an object, such as a Cursed Effigy, is no combatant. */
  pack: { args: 2, run: (c: ECtx, a: number, b: number) => { const u = unit(c, a), x = unit(c, b); return !!u && !!x && c.s.units.some((y: Unit) => y.id !== a && y.id !== b && y.at === 'in' && !y.still && allied(c.s, u, y) && reaches(c.s, y, x, meleeReach(c.s, u))); } },
  /** Inches of the longest straight run toward `b` in a move of `a` during this activation (ruling R-03). A Shift is no move. 'act': only what the Move action covered (R-66). */
  run: { args: [2, 3], words: new Set(['act']), run: (c: ECtx, a: number, b: number, k?: string) => { const u = unit(c, a), x = unit(c, b); return u && x ? ranAt(c.s, u, x, k === 'act') : 0; } },
  /** How many attacks of `a` have damaged `b` during this activation of `a`. */
  hits: { args: 2, run: (c: ECtx, a: number, b: number) => unit(c, a)?.used[`act:hit:${b}`] ?? 0 },
  canHide: { args: 1, run: (c: ECtx, a: number) => { const u = unit(c, a); return !!u && hideBlocked(c.s, u) === null; } },
  /** Speed in inches by one movement mode, or 0. */
  speedBy: { args: 2, run: (c: ECtx, a: number, k: string) => { const u = unit(c, a); return u ? speedBy(c.s, u, k) : 0; } },
  /** Does `a` see `b` as Monster AI means it, within the perception range or within `r` inches? */
  perceives: { args: [2, 3], run: (c: ECtx, a: number, b: number, r?: number) => { const u = unit(c, a), x = unit(c, b); return !!u && !!x && sees(c.s, u, x, r === undefined ? undefined : r * 2); } },
} satisfies typeof VOC.fn);
Object.assign(VOC.member, {
  primary: (c: ECtx, u: Uid) => c.s.units[u].mon?.primary ?? -1,
  lastHit: (c: ECtx, u: Uid) => c.s.units[u].mon?.lastHit ?? -1,
} satisfies typeof VOC.member);
