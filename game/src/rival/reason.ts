// Why the rival did what it did, in one plain sentence. It is worked out from the same facts as the decision, when the decision has been taken.
import { attackOdds } from '../engine/odds.ts';
import { C } from '../engine/content.ts';
import { distHalf } from '../engine/geom.ts';
import { freeAp } from '../engine/unit.ts';
import { NEGATIVE, type ActionDecl, type Ask, type CondName, type Decision, type Op, type Src, type State, type Unit } from '../engine/types.ts';
import { aims, serves, type Aim } from './intent.ts';
import { flood, type Look } from './look.ts';

const inches = (half: number): string => { const n = Math.round(half / 2); return `${Math.max(1, n)}"`; };
const about = (n: number): string => (n < 1 ? 'a little' : `about ${Math.round(n)}`);
const percent = (x: number): string => `${Math.max(1, Math.min(99, Math.round(x * 100)))}%`;
const named = (s: State, l: number[]): string => { const n = [...new Set(l.map((i) => s.units[i]?.name).filter(Boolean))]; return n.length < 2 ? n[0] ?? '' : n.length === 2 ? `${n[0]} and ${n[1]}` : `${n.slice(0, 2).join(', ')}, and ${n.length === 3 ? n[2] : 'others'}`; };

function blow(l: Look, u: Unit, x: Extract<ActionDecl, { k: 'attack' }>): string {
  const s = l.s, t = s.units[x.t[0]];
  if (x.t.length > 1) return `${u.name} strikes at ${named(s, x.t)} with one swing.`;
  const o = attackOdds(s, u, x, t), at = `${u.name} attacks ${t.name}`;
  if (t.carry.length) return `${at}, who carries treasure, with a ${percent(o.ko)} chance to bring them down.`;
  if (o.ko >= 0.2) return `${at}, with a ${percent(o.ko)} chance to bring them down.`;
  const a = aims(l, u).find((y) => y.k === 'focus' && y.u === t.id);
  return `${at} for ${about(o.avg)} damage${a ? ', because the whole party wants them down first' : ', which is the best blow from here'}.`;
}
function way(l: Look, u: Unit, x: Extract<ActionDecl, { k: 'move' | 'shift' }>, why = ''): string {
  const to = x.path[x.path.length - 1]?.[0] ?? u.sq, does = x.k === 'shift' ? 'shifts' : 'moves', s = l.s;
  if (x.exit !== undefined) return u.carry.length ? `${u.name} leaves with the treasure while it is safe.` : `${u.name} leaves the battlefield, because there is nothing left to win by staying.`;
  // The plan goes on with a blow or with treasure: that is what the step is for.
  const w = l.w;
  if (/take something/.test(why) && !/strike/.test(why)) { const j = l.jobs(u).filter((y) => y.obj && (y.goal.k === 'carry' || y.goal.k === 'use')).map((y) => ({ o: y.obj!, d: flood(l.g, y.obj!.cells ?? [y.obj!.sq])[to] })).filter((y) => y.d >= 0).sort((a, b) => a.d - b.d)[0]; if (j) return j.d <= 3 ? `${u.name} goes to stand by the ${j.o.name}, where it can be taken.` : `${u.name} heads for the ${j.o.name}, now ${inches(j.d)} away.`; }
  if (/strike/.test(why)) {
    let t: Unit | null = null, v = 0;
    for (const f of l.foes) for (const a of l.arms(u)) { if (!a.ready || distHalf(w, to, u.sz, f.sq, f.sz) > (a.how === 'melee' ? a.reach * 3 : a.range)) continue; const n = l.blow(f, l.hit(a, f, 0), a.sure); if (n > v) { v = n; t = f; } }
    if (t) return `${u.name} ${does} to where ${t.name} can be struck${l.danger(u, to).all < l.danger(u, u.sq).all - 1 ? ', and where less can strike back' : ''}.`;
  }
  let best: Aim | null = null, top = 0.12;
  for (const a of aims(l, u)) { if (a.k === 'hold') continue; const v = serves(l, u, a, x) * Math.sqrt(Math.max(0.1, a.v)); if (v > top) { top = v; best = a; } }
  const was = l.danger(u, u.sq).all, now = l.danger(u, to).all, who = best?.u !== undefined ? s.units[best.u] : null;
  if (best) switch (best.k) {
    case 'carry': return `${u.name} carries ${best.obj?.name ? `the ${best.obj.name}` : 'the treasure'} toward the way out.`;
    case 'extract': return `${u.name} makes for the way out.`;
    case 'grab': { const f = flood(l.g, best.obj!.cells ?? [best.obj!.sq])[to]; return f >= 0 && f <= 3 ? `${u.name} goes to the ${best.obj!.name} to take it.` : `${u.name} heads for the ${best.obj!.name}, now ${inches(f)} away.`; }
    case 'focus': return `${u.name} closes in on ${who!.name}, ${distHalf(l.w, to, u.sz, who!.sq, who!.sz) <= 3 ? 'and stands beside them' : `now ${inches(distHalf(l.w, to, u.sz, who!.sq, who!.sz))} away`}.`;
    case 'intercept': return `${u.name} cuts off ${who!.name}, who carries treasure.`;
    case 'kite': return `${u.name} steps away from ${who!.name} to keep the distance.`;
    case 'support': return `${u.name} goes to help ${who!.name}.`;
    case 'lure': return `${u.name} moves so that the Monsters have somebody else to turn to.`;
    default:
  }
  if (now < was - 1) return `${u.name} ${does} to safer ground, where ${about(now)} damage threatens and not ${about(was)}.`;
  const foe = l.foes.map((f) => ({ f, d: distHalf(l.w, to, u.sz, f.sq, f.sz) })).sort((a, b) => a.d - b.d || a.f.id - b.f.id)[0];
  return foe ? `${u.name} ${does} to a better place, ${inches(foe.d)} from ${foe.f.name}.` : `${u.name} ${does} to a better place.`;
}
/** What a Power, an ability, or an item is meant to do now, read from its instructions. */
function aim(l: Look, u: Unit, ops: readonly Op[], sel: readonly number[], area: boolean): string {
  const s = l.s, has = new Set<string>(), walk = (o: readonly Op[]): void => { for (const x of o) { has.add(x.op === 'cond' ? (NEGATIVE.has(x.c as CondName) ? 'curse' : 'bless') : x.op); for (const v of Object.values(x)) if (Array.isArray(v)) walk(v.filter((y) => y && typeof y === 'object' && 'op' in y) as Op[]); } };
  walk(ops);
  const t = sel.map((i) => s.units[i]).filter(Boolean), foe = t.find((y) => y.side !== u.side), friend = t.find((y) => y.side === u.side);
  if (has.has('damage') && (foe || area || !t.length)) return foe ? `because ${foe.name} has ${foe.hp} HP left, and this hurts them more than any other blow from here` : 'to hurt as many enemies as possible at once';
  if (has.has('heal') || has.has('raise') || has.has('uncond')) return friend && friend !== u ? `because ${friend.name} needs help and has ${Math.max(0, friend.hp)} HP left` : 'to recover before the next blow';
  if (foe && (has.has('curse') || has.has('push') || has.has('pull') || has.has('slide') || has.has('halt'))) return `to keep ${foe.name} from doing worse`;
  if (has.has('teleport') || has.has('shift') || has.has('move')) return 'to get to a better place at once';
  if (has.has('hide') || has.has('bless')) return 'to be harder to strike';
  if (has.has('grant') || has.has('thp') || has.has('coat')) return friend && friend !== u ? `to make ${friend.name} stronger for what is coming` : 'to be ready for what is coming';
  return 'because nothing else here is worth more';
}
function deed(l: Look, u: Unit, x: ActionDecl, why = ''): string {
  const s = l.s, sel = 'sel' in x && x.sel ? x.sel.flatMap((y) => y.u ?? []) : [], on = sel.length && !(sel.length === 1 && sel[0] === u.id) ? ` on ${named(s, sel)}` : '';
  switch (x.k) {
    case 'attack': return blow(l, u, x);
    case 'move': case 'shift': return way(l, u, x, why);
    case 'end': case 'wait': { const n = freeAp(u), d = l.danger(u, u.sq); return n > 0 ? (d.now > 0.5 ? `${u.name} stops here and keeps ${n} AP for Reactions, because ${about(d.now)} damage may still come this round.` : `${u.name} stops here, because nothing else is worth the AP.`) : `${u.name} has no AP left.`; }
    case 'stand': return `${u.name} stands up to fight and move freely.`;
    case 'hide': return `${u.name} hides, because that is safer than being seen.`;
    case 'douse': return `${u.name} puts out the flames before they do more harm.`;
    case 'spot': return `${u.name} looks for ${s.units[x.t].name}, who is Hidden.`;
    case 'reload': return `${u.name} reloads to be able to shoot again.`;
    case 'wake': return `${u.name} wakes ${s.units[x.t].name}, who is of no use asleep.`;
    case 'bandage': return `${u.name} stops the bleeding of ${x.t === u.id ? 'their own wound' : s.units[x.t].name}.`;
    case 'push': return `${u.name} pushes ${s.units[x.t].name} out of the way.`;
    case 'trip': return `${u.name} trips ${s.units[x.t].name} to make them easier to hit.`;
    case 'gear': return `${u.name} changes weapons, because others serve better here.`;
    case 'interact': { const o = s.objs[x.o], a = C.acts.get(x.how); if (o?.cv && o.held < 0) return `${u.name} takes the ${o.name}, worth ${o.cv} coins to whoever brings it out.`; return `${u.name} uses an AP on the ${o?.name ?? 'thing at hand'}${a ? ` (${a.name})` : ''}, because it is worth more than a blow now.`; }
    case 'power': case 'scroll': case 'item': { const id = x.k === 'power' ? x.p : u.items[x.i]?.e ?? '', at = 'sel' in x && x.sel ? x.sel : []; return `${u.name} uses ${C.name(id)}${on}, ${aim(l, u, C.powers.get(id)?.spec.do ?? C.uses.get(id)?.spec.do ?? [], sel, at.some((y) => y.at !== undefined || y.dir !== undefined))}.`; }
    case 'ability': { const a = C.acts.get(x.r); return `${u.name} uses ${a?.name ?? 'an ability'}${on}, ${aim(l, u, a?.spec.do ?? [], sel, false)}.`; }
    default: return `${u.name} takes the best that is on offer.`;
  }
}
/** One sentence for one decision. `harm`: the damage that a Reaction is about, if the planner knows it. */
export function reason(l: Look, q: Ask, d: Decision, more: { hurt?: number; ko?: number; /** The plan in the planner's own words. */ why?: string } = {}): string {
  const s = l.s, u = q.u >= 0 ? s.units[q.u] : null, id = d.pick?.[0], o = q.options.find((x) => x.id === id);
  try {
    if (d.act && d.act.k !== 'sel' && u && q.domain === 'act') return deed(l, u, d.act, more.why);
    if (q.point === 'activate' && id !== undefined) {
      const h = s.units[Number(id)], x = l.danger(h, h.sq), t = l.foes.filter((f) => l.fights(h) > 0.75 && l.arms(h).some((a) => l.avg(a, f) * 2 >= f.hp + f.thp && distHalf(l.w, h.sq, h.sz, f.sq, f.sz) <= (a.how === 'melee' ? 3 : a.range) + l.pace(h))).sort((a, b) => l.kill(b) - l.kill(a) || a.id - b.id)[0];
      return h.carry.length ? `${h.name} goes now, to bring the treasure out of reach.` : t ? `${h.name} goes now, because ${t.name} can be brought down before acting.` : x.now >= h.hp * 0.5 ? `${h.name} goes now, because waiting could cost about ${Math.round(x.now)} HP.` : `${h.name} goes now, because the others lose less by waiting.`;
    }
    if (q.point === 'react') {
      const src = s.srcs.find((x: Src) => x.id === q.ctx.sid), by = src && s.units[src.by], what = by ? `what ${by.name} is doing` : 'what is coming';
      if (id === 'no') return more.hurt !== undefined ? `The rivals let it pass: ${about(more.hurt)} damage is not worth the price of an answer.` : 'The rivals let it pass, because an answer would cost more than it saves.';
      const h = o?.u !== undefined ? s.units[o.u] : u;
      return `${h?.name ?? 'The party'} answers ${what} with ${(o?.label ?? 'a Reaction').replace(/ \(.*\)$/, '')}${more.ko !== undefined && more.ko >= 0.15 ? `, because the blow could bring them down (${percent(more.ko)})` : more.hurt !== undefined && more.hurt >= 1 ? `, because it saves more than it costs: about ${Math.round(more.hurt)} damage is on its way` : ', because it gains more than it costs'}.`;
    }
    if (q.point === 'luck') return id === 'no' ? 'The rivals keep their Luck, because another roll would gain too little.' : 'The rivals spend Luck, because this roll matters and a new one is likely to be better.';
    if (q.domain === 'path' && u && d.act && (d.act.k === 'move' || d.act.k === 'shift')) return way(l, u, d.act);
    if (q.point === 'deploy' || q.point === 'setup') return 'The rivals set up where the scenario serves them best.';
  } catch { /* A sentence is never worth an error. */ }
  return o ? `The rivals choose "${o.label}", because it leaves them best off.` : u ? `${u.name} takes the best that is on offer.` : 'The rivals take the best that is on offer.';
}
