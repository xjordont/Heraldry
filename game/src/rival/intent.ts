// What each Hero has in mind for the round, and which of the things that could be done serve it. Styles like some intents better than others, and the
// better levels let the whole party have one plan. Everything is read from the goals of the scenario and from what the Heroes can do.
import { C } from '../engine/content.ts';
import { distHalf } from '../engine/geom.ts';
import type { ActionDecl, Obj, Uid, Unit } from '../engine/types.ts';
import { flood, has, slack, type Look } from './look.ts';
import { liking, type Intent, type Way } from './taste.ts';

export interface Aim { k: Intent; /** How strongly, in points. */ v: number; u?: Uid; obj?: Obj }
const heals = (l: Look, u: Unit): boolean => l.once(`heals${u.id}`, () => u.powers.some((p) => C.powers.get(p)?.spec.do.some((o) => o.op === 'heal' || o.op === 'thp')) || u.rules.some((r) => C.rules.get(r.r)?.acts.some((a) => a.spec.do.some((o) => o.op === 'heal' || o.op === 'thp'))));
const shoots = (l: Look, u: Unit): boolean => l.arms(u).some((a) => a.how !== 'melee' && a.ready);
/** The enemy whom the whole party would like to see fall first: worth much, hurt already, and within reach of many. */
export function quarry(l: Look): Uid {
  return l.once('quarry', () => {
    let best = -1, top = 0;
    for (const t of l.foes) {
      if (t.kind === 'monster' && !l.s.groups[t.group - 1]?.awake) continue;
      let hit = 0; for (const u of l.mine) if (!u.acted || u.acting || l.left > 0) { let n = 0; for (const a of l.arms(u)) if (distHalf(l.w, u.sq, u.sz, t.sq, t.sz) <= (a.how === 'melee' ? a.reach * 2 + 1 : a.range) + l.pace(u) * 2) n = Math.max(n, l.avg(a, t)); hit += n; }
      const v = l.kill(t) * Math.min(1, hit / Math.max(1, t.hp + t.thp));
      if (v > top + 1e-9) { top = v; best = t.id; }
    }
    return best;
  });
}
/** What this Hero could have in mind, the strongest first. */
export function aims(l: Look, u: Unit): Aim[] {
  return l.once(`aims${u.id}`, () => {
    const out: Aim[] = [], jobs = l.jobs(u), exit = jobs.find((j) => j.goal.k === 'exit'), near = (t: Unit): number => distHalf(l.w, u.sq, u.sz, t.sq, t.sz), d = l.danger(u, u.sq);
    if (exit) out.push({ k: u.carry.length ? 'carry' : 'extract', v: 4 + exit.worth * 0.4, ...(u.carry.length && l.s.objs[u.carry[0]] ? { obj: l.s.objs[u.carry[0]] } : {}) });
    let job: Aim | null = null;
    for (const j of jobs) if ((j.goal.k === 'carry' || j.goal.k === 'use') && (j.obj || j.unit) && j.to) { const far = j.to[u.sq] < 0 ? 60 : j.to[u.sq], v = j.worth * slack(3 * l.left + 2 - far / l.pace(u) - j.guard) / (1 + far / 20); if (!job || v > job.v) job = { k: 'grab', v, ...(j.obj ? { obj: j.obj } : { u: j.unit!.id }) }; }
    if (job) out.push(job);
    for (const j of jobs) if (j.goal.k === 'hold' || j.goal.k === 'guard') { out.push({ k: 'hold', v: j.worth * 0.5, ...(j.obj ? { obj: j.obj } : {}) }); break; }
    const q = quarry(l);
    if (q >= 0) out.push({ k: 'focus', v: l.kill(l.s.units[q]) * Math.min(1, 24 / (12 + near(l.s.units[q]))), u: q });
    const thief = l.foes.filter((t) => t.kind === 'hero' && t.carry.length).sort((a, b) => l.loot(b) / (8 + near(b)) - l.loot(a) / (8 + near(a)) || a.id - b.id)[0];
    if (thief) out.push({ k: 'intercept', v: l.coins(l.loot(thief)) * Math.min(1, 20 / (10 + near(thief))), u: thief.id });
    const close = l.foes.filter((t) => near(t) <= 20 && !(t.kind === 'monster' && !l.s.groups[t.group - 1]?.awake)).sort((a, b) => near(a) - near(b) || a.id - b.id)[0];
    if (close && shoots(l, u)) out.push({ k: 'kite', v: 1 + d.all * 0.5, u: close.id });
    const weak = l.mine.concat(l.fallen).filter((t) => t !== u && t.kind === 'hero' && t.hp < t.hpMax * 0.6).sort((a, b) => a.hp - b.hp || a.id - b.id)[0];
    if (weak && heals(l, u)) out.push({ k: 'support', v: 3 + (1 - weak.hp / Math.max(1, weak.hpMax)) * 6, u: weak.id });
    if (l.foes.some((t) => t.kind === 'hero') && l.foes.some((t) => t.kind === 'monster' && l.s.groups[t.group - 1]?.awake)) out.push({ k: 'lure', v: 1.5 });
    if (!out.some((x) => x.k === 'hold')) out.push({ k: 'hold', v: 0.5 + (has(u, 'hidden') ? 1 : 0) });
    return out.sort((a, b) => b.v - a.v);
  });
}
/** How well an action serves an intent, from 0 to 1. */
export function serves(l: Look, u: Unit, a: Aim, x: ActionDecl): number {
  const to = x.k === 'move' || x.k === 'shift' ? x.path[x.path.length - 1]?.[0] ?? u.sq : u.sq, t = x.k === 'attack' ? x.t : 'sel' in x && x.sel ? x.sel.flatMap((s) => s.u ?? []) : 't' in x && typeof x.t === 'number' ? [x.t] : [];
  const closer = (cost: Int16Array | null): number => (!cost || cost[u.sq] < 0 || cost[to] < 0 ? 0 : Math.max(0, Math.min(1, (cost[u.sq] - cost[to]) / l.pace(u))));
  switch (a.k) {
    case 'carry': case 'extract': return x.k === 'move' && x.exit !== undefined ? 1 : closer(l.jobs(u).find((j) => j.goal.k === 'exit')?.out ?? null);
    case 'grab': if (a.u !== undefined) return x.k === 'ability' && x.r.endsWith(`@${a.u}`) ? 1 : to !== u.sq ? closer(flood(l.g, [l.s.units[a.u].sq])) : 0; return x.k === 'interact' && x.o === a.obj?.id ? 1 : a.obj && to !== u.sq ? closer(flood(l.g, a.obj.cells ?? [a.obj.sq])) : 0;
    case 'focus': case 'intercept': return a.u !== undefined && t.includes(a.u) ? 1 : a.u !== undefined && to !== u.sq ? 0.5 * closer(flood(l.g, [l.s.units[a.u].sq])) : 0;
    case 'kite': { if (x.k === 'hide') return 0.5; if (to === u.sq || a.u === undefined) return 0; const f = l.s.units[a.u]; return Math.max(0, Math.min(1, (distHalf(l.w, to, u.sz, f.sq, f.sz) - distHalf(l.w, u.sq, u.sz, f.sq, f.sz)) / 8)); }
    case 'hold': return x.k === 'end' || x.k === 'wait' || x.k === 'hide' ? 1 : 0;
    case 'support': return a.u !== undefined && t.includes(a.u) ? 1 : 0;
    case 'lure': return to === u.sq ? 0 : Math.max(0, Math.min(1, (l.site(u, to) - l.site(u, u.sq)) / 2));
    default: return 0;
  }
}
/** Points that a style adds to an action, because it is what the style likes to do. */
export function fancy(l: Look, u: Unit, way: Way | null, x: ActionDecl): number {
  if (!way) return 0;
  let n = 0;
  for (const a of aims(l, u)) { const k = liking(way, a.k); if (k) n += k * serves(l, u, a, x) * Math.min(1, 0.3 + a.v / 10); }
  // Whoever likes conditions and areas would rather cast at an enemy than strike.
  if (l.taste.hex > 1 && (x.k === 'power' || x.k === 'scroll' || x.k === 'item') && x.sel.some((y) => y.at !== undefined || y.dir !== undefined || y.u?.some((i) => l.s.units[i].side !== l.side))) n += Math.min(6, (l.taste.hex - 1) * 0.6);
  return n;
}
