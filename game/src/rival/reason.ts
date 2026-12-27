// Why the rival did what it did, in one plain sentence. It is worked out from the same facts as the decision, when the decision has been taken.
import { attackOdds } from '../engine/odds.ts';
import { C } from '../engine/content.ts';
import { actPath } from '../engine/cast.ts';
import { distHalf } from '../engine/geom.ts';
import { preview } from '../engine/preview.ts';
import { freeAp } from '../engine/unit.ts';
import { NEGATIVE, type ActionDecl, type Ask, type CondName, type Decision, type Op, type Src, type State, type Unit } from '../engine/types.ts';
import { aims, serves, type Aim } from './intent.ts';
import { flood, type Look } from './look.ts';
import { Turn, type Point } from './plan.ts';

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
/** Some names have their article already. */
const the = (n: string): string => (/^the |^(Kest|Salttide)'s /i.test(n) ? n : `the ${n}`);
function way(l: Look, u: Unit, x: Extract<ActionDecl, { k: 'move' | 'shift' }>, is?: Point): string {
  const to = x.path[x.path.length - 1]?.[0] ?? u.sq, does = x.k === 'shift' ? 'shifts' : 'moves', s = l.s, was = l.danger(u, u.sq).all, now = l.danger(u, to).all;
  if (x.exit !== undefined) return u.carry.length ? `${u.name} leaves with the treasure while it is safe.` : `${u.name} leaves the battlefield, because there is nothing left to win by staying.`;
  const t = is?.u !== undefined ? s.units[is.u] : undefined, o = is?.o !== undefined ? s.objs[is.o] : undefined, off = o ? flood(l.g, o.cells ?? [o.sq])[to] : -1;
  // The plan knows what the step is for.
  if (t && t.sq >= 0 && (is!.k === 'strike' || is!.k === 'close' || is!.k === 'use')) {
    const d = distHalf(l.w, to, u.sz, t.sq, t.sz), less = now < was - 1 ? ', and where less can strike back' : '';
    if (is!.k === 'strike' && l.arms(u).some((a) => a.ready && d <= (a.how === 'melee' ? a.reach * 3 : a.range))) return `${u.name} ${does} to where ${t.name} can be struck${less}.`;
    if (d < distHalf(l.w, u.sq, u.sz, t.sq, t.sz)) return `${u.name} closes in on ${t.name}, ${d <= 3 ? 'and stands beside them' : `now ${inches(d)} away`}.`;
  }
  if (o && off >= 0) {
    if (off <= 3) return is!.k === 'take' ? `${u.name} goes to stand by ${the(o.name)}, where it can be taken.` : `${u.name} goes up to ${the(o.name)}.`;
    if (is!.k === 'take' || off < flood(l.g, o.cells ?? [o.sq])[u.sq]) return `${u.name} heads for ${the(o.name)}, now ${inches(off)} away.`;
  }
  if (is?.k === 'exit') return u.carry.length ? `${u.name} carries the treasure toward the way out.` : `${u.name} makes for the way out.`;
  const safer = about(now) === about(was) ? `${u.name} ${does} to safer ground.` : `${u.name} ${does} to safer ground, where ${about(now)} damage threatens and not ${about(was)}.`;
  if (is?.k === 'safe' && Math.round(now) < Math.round(was)) return safer;
  // What draws them there, by the way that is really left.
  const near = l.lead(u, to), thing = near.o !== undefined ? s.objs[near.o] : null, whom = near.u !== undefined ? s.units[near.u] : null, left = thing ? flood(l.g, thing.cells ?? [thing.sq]) : null;
  if (near.v > l.draw(u, u.sq) + 0.05 && now <= was + 1) {
    if (left && left[to] >= 0 && left[to] < left[u.sq]) return left[to] <= 3 ? `${u.name} goes up to ${the(thing!.name)}.` : `${u.name} heads for ${the(thing!.name)}, now ${inches(left[to])} away.`;
    if (whom && whom.sq >= 0) { const d = distHalf(l.w, to, u.sz, whom.sq, whom.sz); if (d < distHalf(l.w, u.sq, u.sz, whom.sq, whom.sz)) return `${u.name} closes in on ${whom.name}, ${d <= 3 ? 'and stands beside them' : `now ${inches(d)} away`}.`; }
  }
  // Monsters turn to somebody else only if they are near enough to come at all.
  const hunted = l.foes.some((f) => f.kind === 'monster' && !f.still && !!s.groups[f.group - 1]?.awake && distHalf(l.w, u.sq, u.sz, f.sq, f.sz) <= 24 && distHalf(l.w, to, u.sz, f.sq, f.sz) > distHalf(l.w, u.sq, u.sz, f.sq, f.sz));
  let best: Aim | null = null, top = 0.12;
  for (const a of aims(l, u)) { if (a.k === 'hold' || (a.k === 'lure' && !hunted)) continue; const v = serves(l, u, a, x) * Math.sqrt(Math.max(0.1, a.v)); if (v > top) { top = v; best = a; } }
  const who = best?.u !== undefined ? s.units[best.u] : null;
  if (best) switch (best.k) {
    case 'carry': return `${u.name} carries ${best.obj?.name ? the(best.obj.name) : 'the treasure'} toward the way out.`;
    case 'extract': return `${u.name} makes for the way out.`;
    case 'grab': { if (!best.obj) return `${u.name} goes to ${who!.name}, because the scenario rewards it.`; const f = flood(l.g, best.obj!.cells ?? [best.obj!.sq])[to]; return f >= 0 && f <= 3 ? `${u.name} goes to ${the(best.obj!.name)} to take it.` : `${u.name} heads for ${the(best.obj!.name)}, now ${inches(f)} away.`; }
    case 'focus': return `${u.name} closes in on ${who!.name}, ${distHalf(l.w, to, u.sz, who!.sq, who!.sz) <= 3 ? 'and stands beside them' : `now ${inches(distHalf(l.w, to, u.sz, who!.sq, who!.sz))} away`}.`;
    case 'intercept': return `${u.name} cuts off ${who!.name}, who carries treasure.`;
    case 'kite': return `${u.name} steps away from ${who!.name} to keep the distance.`;
    case 'support': return `${u.name} goes to help ${who!.name}.`;
    case 'lure': return `${u.name} moves so that the Monsters have somebody else to turn to.`;
    default:
  }
  if (now < was - 1) return safer;
  const foe = l.foes.map((f) => ({ f, d: distHalf(l.w, to, u.sz, f.sq, f.sz) })).sort((a, b) => a.d - b.d || a.f.id - b.f.id)[0];
  return foe ? `${u.name} ${does} to a better place, ${inches(foe.d)} from ${foe.f.name}.` : `${u.name} ${does} to a better place.`;
}
/** What a Power, an ability, or an item is meant to do now, read from its instructions. */
function aim(l: Look, u: Unit, ops: readonly Op[], sel: readonly number[], hits: readonly number[] | null): string {
  const s = l.s, has = new Set<string>(), walk = (o: readonly Op[]): void => { for (const x of o) { if ((x.op === 'zone' && x.light) || (x.op === 'object' && x.kind === 'light')) has.add('light'); if (x.op === 'uncond' && x.c === 'hidden') { has.add('reveal'); continue; } has.add(x.op === 'cond' ? (NEGATIVE.has(x.c as CondName) ? 'curse' : 'bless') : x.op); for (const v of Object.values(x)) if (Array.isArray(v)) walk(v.filter((y) => y && typeof y === 'object' && 'op' in y) as Op[]); } };
  walk(ops);
  const t = sel.map((i) => s.units[i]).filter(Boolean), foe = t.find((y) => y.side !== u.side) ?? (hits ?? []).map((i) => s.units[i]).find((y) => y && y.side !== u.side), friend = t.find((y) => y.side === u.side);
  const struck = (hits ?? []).filter((i) => s.units[i] && s.units[i].side !== u.side);
  if (has.has('damage') && (foe || struck.length)) { const it = foe ?? s.units[struck[0]]; return struck.length > 1 ? `to hurt ${named(s, struck)} at once` : it.hp > 0 ? `because ${it.name} has ${it.hp} HP left, and this brings them closer to falling` : `because ${it.name} is down, and this keeps them there`; }
  if (has.has('light')) return 'to have light to see and be seen by';
  if (has.has('heal') || has.has('raise') || has.has('uncond')) {
    const who = friend ?? u, sick = who.cond.some((c) => NEGATIVE.has(c.c));
    if (who.hp < who.hpMax || !has.has('heal') && !has.has('raise') && sick) return who !== u ? (who.hp < who.hpMax ? `because ${who.name} needs help and has ${Math.max(0, who.hp)} HP left` : `to rid ${who.name} of what ails them`) : u.hp < u.hpMax ? 'to recover before the next blow' : 'to be rid of what ails them';
  }
  if (foe && foe.kind !== 'thing' && (has.has('curse') || has.has('push') || has.has('pull') || has.has('slide') || has.has('halt'))) return `to keep ${foe.name} from doing worse`;
  if (foe && (has.has('grant') || has.has('note') || has.has('coat'))) return `to make ${foe.name} easier to bring down`;
  if (has.has('teleport') || has.has('shift') || has.has('move')) return 'to get to a better place at once';
  if (has.has('attack')) return 'to strike once more';
  if (has.has('hide')) return 'to be harder to find';
  if (has.has('bless')) return friend && friend !== u ? `to protect ${friend.name}` : 'to be harder to strike';
  if (has.has('grant') || has.has('thp') || has.has('coat')) return friend && friend !== u ? `to make ${friend.name} stronger for what is coming` : 'to be ready for what is coming';
  if (has.has('form')) return 'to fight in a stronger shape';
  if (has.has('summon')) return 'to have help at hand';
  if ((has.has('zone') || has.has('terrain') || has.has('weather')) && l.foes.some((f) => !f.still && l.near(f, 24))) return 'to make the ground there serve them better than the enemy';
  if (has.has('ap') || has.has('nrg') || has.has('luck')) return 'to be able to do more afterwards';
  return foe ? `to trouble ${foe.name}` : 'because it helps more than it costs';
}
function deed(l: Look, u: Unit, x: ActionDecl, is?: Point): string {
  const s = l.s, sel = 'sel' in x && x.sel ? x.sel.flatMap((y) => y.u ?? []) : [], hits = ((): readonly number[] | null => { if (x.k === 'move' || x.k === 'end') return null; try { return preview(s, u.id, x).hits; } catch { return null; } })(), on = sel.length && !(sel.length === 1 && sel[0] === u.id) ? ` on ${named(s, sel)}` : '';
  switch (x.k) {
    case 'attack': return blow(l, u, x);
    case 'move': case 'shift': return way(l, u, x, is);
    case 'end': case 'wait': { const n = freeAp(u), d = l.danger(u, u.sq); return n > 0 ? (d.now > 0.5 ? `${u.name} stops here and keeps ${n} AP for Reactions, because ${about(d.now)} damage may still come this round.` : `${u.name} stops here, because nothing else is worth the AP.`) : x.k === 'wait' ? `${u.name} waits.` : `${u.name} has no AP left.`; }
    case 'stand': return `${u.name} stands up to fight and move freely.`;
    case 'hide': return `${u.name} hides, ${l.danger(u, u.sq).all >= 1 ? 'because that is safer than being seen' : 'to strike from hiding later'}.`;
    case 'douse': return `${u.name} puts out the flames before they do more harm.`;
    case 'spot': return `${u.name} looks for ${s.units[x.t].name}, who is Hidden.`;
    case 'reload': return `${u.name} reloads to be able to shoot again.`;
    case 'wake': return `${u.name} wakes ${s.units[x.t].name}, who is of no use asleep.`;
    case 'bandage': return `${u.name} stops the bleeding of ${x.t === u.id ? 'their own wound' : s.units[x.t].name}.`;
    case 'push': return `${u.name} pushes ${s.units[x.t].name} out of the way.`;
    case 'trip': return `${u.name} trips ${s.units[x.t].name} to make them easier to hit.`;
    case 'gear': return `${u.name} changes weapons, because others serve better here.`;
    case 'interact': { const o = s.objs[x.o], a = C.acts.get(x.how); if (o?.cv && o.held < 0) return `${u.name} takes ${the(o.name)}, worth ${o.cv} coins to whoever brings it out.`; return `${u.name} uses an AP on ${the(o?.name ?? 'thing at hand')}${a ? ` (${a.name})` : ''}, because it is worth more than a blow now.`; }
    case 'power': case 'scroll': case 'item': { const id = x.k === 'power' ? x.p : u.items[x.i]?.e ?? ''; return `${u.name} uses ${C.name(id)}${on}, ${aim(l, u, C.powers.get(id)?.spec.do ?? C.uses.get(id)?.spec.do ?? [], sel, hits)}.`; }
    case 'ability': { const a = C.acts.get(actPath(x.r)); if (a?.spec.interact) return `${u.name} uses ${a.name}, because the scenario rewards it.`; return `${u.name} uses ${a?.name ?? 'an ability'}${on}, ${aim(l, u, a?.spec.do ?? [], sel, hits)}.`; }
    default: return `${u.name} takes the best that is on offer.`;
  }
}
/** One sentence for one decision. `harm`: the damage that a Reaction is about, if the planner knows it. */
export function reason(l: Look, q: Ask, d: Decision, more: { hurt?: number; ko?: number; /** What the plan is for. */ point?: Point | undefined } = {}): string {
  const s = l.s, u = q.u >= 0 ? s.units[q.u] : null, id = d.pick?.[0], o = q.options.find((x) => x.id === id);
  try {
    if (d.act && d.act.k !== 'sel' && u && q.domain === 'act') return deed(l, u, d.act, more.point);
    if (q.point === 'activate' && id !== undefined) {
      // What the Hero would do now, and not what somebody could do: the promise has to hold as far as the dice allow.
      const h = s.units[Number(id)], x = l.danger(h, h.sq), is = new Turn(l, h).purpose(), t = is.u !== undefined ? s.units[is.u] : null, o = is.o !== undefined ? s.objs[is.o] : null, go = `${h.name} goes now`;
      if (h.carry.length) return `${go}, to bring the treasure out of reach.`;
      if (x.now >= (h.hp + h.thp) * 0.5) return `${go}, because waiting could cost about ${Math.round(x.now)} HP.`;
      if (is.k === 'take' && o) return `${go}, with the ${o.name} in mind.`;
      if (is.k === 'strike' && t) return !t.acted && t.kind === 'hero' ? `${go}, to strike before ${t.name} has acted.` : `${go}, because there is somebody to strike.`;
      if (is.k === 'use' && t) return `${go}, with ${t.name} in mind.`;
      if (is.k === 'toward' && o) return `${go}, with the ${o.name} in mind.`;
      return `${go}, because the others lose less by waiting.`;
    }
    if (q.point === 'react') {
      const src = s.srcs.find((x: Src) => x.id === q.ctx.sid), by = src && s.units[src.by], what = by ? `what ${by.name} is doing` : 'what is coming';
      if (id === 'no') return more.hurt !== undefined ? `The rivals let it pass: ${about(more.hurt)} damage is not worth the price of an answer.` : 'The rivals let it pass, because an answer would cost more than it saves.';
      const h = o?.u !== undefined ? s.units[o.u] : u;
      return `${h?.name ?? 'The party'} answers ${what} with ${(o?.label ?? 'a Reaction').replace(/ \(.*\)$/, '')}${more.ko !== undefined && more.ko >= 0.15 ? `, because the blow could bring them down (${percent(more.ko)})` : more.hurt !== undefined && more.hurt >= 1 ? `, because it saves more than it costs: about ${Math.round(more.hurt)} damage is on its way` : ', because it gains more than it costs'}.`;
    }
    if (q.point === 'luck') return id === 'no' ? 'The rivals keep their Luck, because another roll would gain too little.' : 'The rivals spend Luck, because this roll matters and a new one is likely to be better.';
    if (q.domain === 'path' && u && d.act && (d.act.k === 'move' || d.act.k === 'shift')) return way(l, u, d.act);
    if (q.point === 'setup' && q.ctx.k === 'terrain' && q.ctx.shape) return 'The rivals lay it where it covers their own way, or slows yours.';
    if (q.point === 'deploy' || q.point === 'setup') return 'The rivals set up where the scenario serves them best.';
  } catch { /* A sentence is never worth an error. */ }
  return o ? `The rivals choose "${o.label}", because it leaves them best off.` : u ? `${u.name} takes the best that is on offer.` : 'The rivals take the best that is on offer.';
}
