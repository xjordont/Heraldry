// What a player wants to know before committing: whom a question about targets allows, what an area covers, the way to somebody out of reach, and what
// a Reaction or a Luck Point is worth. Every number comes from the same functions as the rules. Ask with a view (viewFor), and nothing hidden shows.
import type { AdviceApi, Approach, LuckOdds, MoveMap, Preview, ReactChance, ReactOdds } from './api.ts';
import { aimView, attackRoll, hides, rangeOf, targetNo, weaponNo } from './attack.ts';
import { apFor } from './battle.ts';
import { actPath, castCtx, info, place, reached, specsOf } from './cast.ts';
import { cloneState } from './clone.ts';
import { C } from './content.ts';
import { G, run } from './core.ts';
import { dice, type ECtx } from './expr.ts';
import { checkOdds, dodgeArgs, GRIP, luckAdv, runEffect, type CheckArgs, type CheckResult, type Ctx, type RxOption } from './flow.ts';
import { bandsFlat, distHalf, level } from './geom.ts';
import { avPlan } from './hp.ts';
import { actionNo, area, attackWays, path, probe, reachFor, selects, type Way } from './legal.ts';
import { EXITS, moveNo, speedOf } from './move.ts';
import { attackOdds, fallen, foilOf, grazed, grazes, guarded, HALT, harmOdds, harmRoll, known, mockSrc, needOf, rollDist, rolled, rollsOf, soak, summary, toldOf, type Cut, type Dist, type Odds, type SoakOpts } from './odds.ts';
import { scan } from './ops.ts';
import { castOdds, harmOf, helpOf, mockPower, powerHarm, preview } from './preview.ts';
import { flag, hasCond, moved, price, shareIx } from './query.ts';
import { makeRng } from './rng.ts';
import { pool, type Rolled, type RollSpec } from './roll.ts';
import { G2, on } from './space.ts';
import { attacksOf, freeAp, gear, helpless, isEnemy, isFoe, profile, reachOf } from './unit.ts';
import { NEGATIVE, TAG, type Ask, type CondName, type DmgType, type Frame, type Half, type Sq, type Src, type State, type Uid, type Unit } from './types.ts';

/** A copy for looking, in which one combatant is another object, free to be put somewhere else. */
export function ghostOf(s: State, id: Uid): { g: State; me: Unit; at: (sq: Sq, z?: number) => void } {
  const me: Unit = { ...s.units[id], x: { ...s.units[id].x } }, units = s.units.slice(), g: State = { ...s, units };
  units[id] = me;
  shareIx(s, g);
  return { g, me, at: (sq, z) => { me.sq = sq; me.z = z ?? level(G2(g), sq, me.sz); moved(g); } };
}

/* ------------------------------------------------- the way to somebody out of reach */

/** In the order in which equals are preferred. */
const MODES: readonly MoveMap['mode'][] = ['walk', 'shift', 'fly', 'swim'];
/** How many more squares are looked at for one without Cover, once there is a legal one, and how often a rule may refuse an attack before it is given up. */
const FURTHER = 40, REFUSALS = 6;
/** An attack during the search: how far it reaches, and the squares found so far. */
interface Seek { y: Way; melee: boolean; far: Half; first: Sq; clear: Sq; more: number; no: number }

/**
 * The cheapest Move or Shift, and the attack that follows. Least AP comes first. Among equals: the least that it sets off (Reflex Attacks, waking
 * Groups, Terrain Checks, and hazards), then the most expected damage, and then the shortest way.
 */
export function approach(s: State, id: Uid, target: Uid): (Approach & { odds?: { u: Uid; avg: number; lo: number; hi: number; ko: number; none: number; crit: number; cover?: boolean }; /** What the attack would look like from there, as its own preview says it. */ notes?: string[]; reactions?: Preview['reactions'] }) | null {
  const u = s.units[id], t = s.units[target];
  if (!u || !t || id === target || !on(u) || !on(t) || helpless(s, u) || !isFoe(s, u, t)) return null;
  const free = freeAp(u), w = s.map.w, { g, me, at } = ghostOf(s, id), was = Number(u.x?.moved ?? 0);
  const ways = attackWays(s, u).filter((y) => !weaponNo(s, u, { ...y.d, t: [] })), found: { mode: MoveMap['mode']; y: Way; sq: Sq; ap: number; avg: number; o: Odds; cover: boolean }[] = [];
  for (const mode of ways.length ? MODES : []) {
    const pay = apFor(s, u, mode === 'shift' ? 'shift' : 'move');
    if (pay > free || moveNo(s, u, mode, { act: 1 })) continue;
    const r = reachFor(s, u, mode);
    me.ap = u.ap - pay;
    let open = ways.map((y): Seek => { const p = profile(s, u, y.d.w, y.d.nat, y.d.how); return { y, melee: p.melee, far: p.melee ? reachOf(s, u, p) : rangeOf(s, u, p), first: -1, clear: -1, more: FURTHER, no: REFUSALS }; });
    const all = open;
    for (const sq of r.order) {
      if (!open.length) break;
      if (sq === u.sq) continue;
      const near = bandsFlat(w, sq, u.sz, t.sq, t.sz), d = distHalf(w, sq, u.sz, t.sq, t.sz), l = open.filter((x) => (x.melee ? near <= x.far : d <= x.far));
      if (!l.length || EXITS.heldNo(s, u, sq)) continue;
      at(sq);
      if (mode !== 'shift') me.x!.moved = was + r.cost[sq] / 2;
      for (const x of l) {
        const a = { ...x.y.d, t: [target] };
        if (targetNo(g, me, t, a)) { if (x.first >= 0) x.more--; continue; }
        if (x.first < 0 && actionNo(g, id, { k: 'attack', ...a })) { x.no--; continue; }
        if (x.first < 0) x.first = sq; else x.more--;
        if (x.melee || !aimView(g, me, t, a).cover) x.clear = sq;
      }
      open = open.filter((x) => x.clear < 0 && x.more > 0 && x.no > 0);
    }
    for (const x of all) for (const sq of new Set([x.first, x.clear])) if (sq >= 0) {
      at(sq);
      if (mode !== 'shift') me.x!.moved = was + r.cost[sq] / 2;
      const a = { ...x.y.d, t: [target] }, ap = pay + apFor(g, me, 'attack', { tgt: target });
      if (actionNo(g, id, { k: 'attack', ...a })) continue;
      const o = attackOdds(g, me, a, t);
      found.push({ mode, y: x.y, sq, ap, avg: Math.round(o.avg * 4) / 4, o, cover: !x.melee && !!aimView(g, me, t, a).cover });
    }
  }
  const routes = new Map<string, Approach['path'] | null>();
  let best: { a: NonNullable<ReturnType<typeof approach>>; key: number[]; x: (typeof found)[number] } | null = null;
  for (const x of found.sort((a, b) => a.ap - b.ap)) {
    if (best && x.ap > best.a.ap) break;
    const k = `${x.mode}${x.sq}`;
    if (!routes.has(k)) { const p = path(s, id, x.mode, x.sq); routes.set(k, p && !actionNo(s, id, x.mode === 'shift' ? { k: 'shift', path: p.path } : { k: 'move', mode: x.mode, path: p.path }) ? p : null); }
    const p = routes.get(k);
    if (!p) continue;
    const key = [p.provokes.length + p.wakes.length + p.risks.length, -x.avg, p.cost], i = best ? key.findIndex((v, j) => v !== best!.key[j]) : 0;
    if (!best || (i >= 0 && key[i] < best.key[i])) best = { a: { mode: x.mode, path: p, button: x.y.id, label: x.y.label, ap: x.ap, odds: { u: target, avg: x.o.avg, lo: x.o.lo, hi: x.o.hi, ko: x.o.ko, none: x.o.none, crit: x.o.crit, ...(x.cover ? { cover: true } : {}) } }, key, x };
  }
  if (!best) return null;
  // A second attack, Cover, and whoever can still answer: the same words as for an attack from where they stand.
  const { x, a } = best;
  at(x.sq); me.ap = u.ap - (x.ap - apFor(g, me, 'attack', { tgt: target }));
  const pre = preview(g, id, { k: 'attack', ...x.y.d, t: [target] });
  return { ...a, notes: pre.notes, reactions: pre.reactions };
}

/* ------------------------------------------------- what a Reaction is worth */

const CORE = { dodge: 'react.dodge', block: 'react.block', parry: 'react.parry', reflex: 'react.reflex-attack' } as const;
/** Chances are sums of many small ones, and what is certain may come out a hair under 1. */
const HAIR = 1e-9;
const pct = (p: number): string => (p > HAIR && p < 0.01 ? 'under 1%' : p < 1 - HAIR && p > 0.99 ? 'over 99%' : `${Math.round(p * 100)}%`);
const dec = (n: number): string => String(Math.round(n * 10) / 10);
const NOTHING = Float64Array.of(1);
/** Chance that this Dodge succeeds. A Hidden user of a Power or ability gives it Disadvantage, once (1900). */
const dodges = (s: State, src: Src, u: Unit): number => checkOdds(probe(s), { ...dodgeArgs(src, u), ...(src.v?.hb === 3 && src.by !== u.id && !(src.v.hbd as Uid[] | undefined)?.includes(u.id) && !flag(s, 'noHiddenAdv', u.id, { src, by: src.by, tgt: src.by }) ? { dis: ['Hidden'] } : {}) }, src) / 400;

/** What stands between a Source and one combatant: the Reactions that have been declared, and what rules have added to the damage. */
function stand(s: State, src: Src, u: Unit): { guard: SoakOpts; dodge: number } {
  const guard: SoakOpts = {}, cuts: Cut[] = [], plus = (src.v?.extra as Record<number, { n: number; type: DmgType }[]> | undefined)?.[u.id];
  let dodge = src.dodged[u.id] === 1 ? 1 : 0;
  for (const d of src.rx) {
    if (d.k === 'dodge' && d.st === 0 && d.for === u.id) dodge = dodges(s, src, u);
    else if (d.k === 'block' && d.for === u.id) guard.block = true;
    else if (d.k === 'parry' && d.st === 0 && d.for === u.id) guard.foil = foilOf(s, u, Number(d.v?.w ?? 0), src, src.by);
    else if (d.k === 'reduce' && (d.for === u.id || d.v?.area || d.for < 0)) cuts.push({ d: src.pool[u.id] === undefined ? rolled(dice(String(d.v?.roll ?? 0)), { s, self: d.u, tgt: u.id, by: src.by, own: d.u, it: -1, src, v: undefined }) : rolled(dice(src.pool[u.id]), { s, self: -1, tgt: -1, by: -1, own: -1, it: -1, src: null }), types: (d.v?.types as string[] | null | undefined) ?? null });
  }
  if (cuts.length) guard.cuts = cuts;
  if (plus?.length) guard.plus = plus;
  return { guard, dodge };
}
/** The frame that makes the roll of a Source, or null when it does no damage by itself. */
const maker = (s: State, src: Src): Frame | null => { for (let i = s.stack.length - 1; i >= 0; i--) { const f = s.stack[i]; if (f.v.sid === src.id && (f.op === 'attack' || f.op === 'cast' || f.op === 'ability' || f.op === 'harm') || (f.op === 'apart' && f.v.ids.includes(src.id))) return f; } return null; };
interface Fate { dist: Float64Array; /** Chance to be reduced to 0 HP. */ ko: number; foiled: number; /** Chance that a Dodge succeeds, if one has been declared. */ dodge: number }
/** What a Source under way will do to one combatant, with everything that has been declared against it. Null when that cannot be told. */
function fate(s: State, src: Src, u: Unit): Fate | null {
  if (src.cancelled || !src.aff.includes(u.id)) return { dist: NOTHING, ko: 0, foiled: 0, dodge: 0 };
  const f = maker(s, src);
  if (!f) return null;
  const st = stand(s, src, u), v = f.v, by = src.by >= 0 ? s.units[src.by] : null, guards = (t: Uid): SoakOpts => (t === u.id ? st.guard : {});
  let dist: Float64Array = NOTHING, ko = 0, foiled = 0;
  const take = (h: { dist: Float64Array; ko: number } | undefined): void => { if (h) { dist = h.dist; ko = h.ko; } };
  if (f.op === 'attack') { if (src.damaging) { const o = attackOdds(s, by!, { ...(v as unknown as Parameters<typeof attackOdds>[2]), t: src.tg }, u, { ...st.guard, src }); take(o); foiled = o.foiled ?? 0; } }
  else if (f.op === 'harm') { if (v.tg.includes(u.id)) { const power = by && ['power', 'scroll', 'ability', 'item'].includes(src.k), one = v.tg.length === 1 || v.sep, o = harmOdds(s, { u: v.u, sid: -1, tgt: one ? u.id : -1, ...(one ? {} : { tgs: v.tg }), base: v.base, flat: v.flat, ...(v.bonus ? { bonus: v.bonus } : {}), adv: [...(v.adv ?? []), ...(power && hides(s, by, src, one ? [u.id] : v.tg) ? ['Hidden'] : [])], dis: [...(v.dis ?? []), ...(by && (src.k === 'power' || src.k === 'scroll') && !v.plain && !v.rider && hasCond(by, 'weakened') ? ['Weakened'] : [])], noTm: true, traits: [], why: '', ...(v.plain ? { bare: true, noCrit: true } : v.fixed ? { fixed: true, noCrit: true } : {}) }, src, u, { ...st.guard, ...(v.noAv ? { noAv: true } : {}), ...(v.plain ? { plain: true } : {}), ...(v.rider ? { rider: true } : {}), save: v.half?.includes(u.id) ? 1 : 0 }); take(o); foiled = o.foiled ?? 0; } }
  else if (f.op === 'apart') { const i = v.ids.indexOf(src.id), c: Ctx = { ...v.c, tgt: src.tg[0], it: src.tg[0], names: { ...v.c.names, i: i + 1, share: v.pts[i] } }; if (by) take(harmOf(s, by, v.p, c, src, { guard: guards, crit: i === (v.die ?? 0) && v.c.names?.critDie ? 1 : 0 }).get(u.id)); }
  else if (f.op === 'ability') { const a = C.acts.get(actPath(v.r)); if (a && by) take(harmOf(s, by, a.prog, v.c, src, { guard: guards }).get(u.id)); }
  else if (by) {
    const P = C.powers.get(v.p)!, emp = v.emp ?? -1, specs = specsOf(P.spec, emp), sorcery = src.trad === 'sorcery';
    const c: Ctx = { ...v.c, names: { ...v.c.names } };
    let pass = 1, crit = v.r?.crit ? 1 : 0, fail = 0;
    if (!v.r) {
      const r = reached(s, by, specs, v.sel, c);
      place(c, r); c.sel = v.sel;
      if (v.rx && !specs.length) c.tgt = v.rx.for >= 0 ? v.rx.for : s.srcs.find((x) => x.id === v.rx.sid)?.by ?? by.id;
      const k = castOdds(s, by, v.p, src, { emp, c, specs, sel: v.sel, aff: r.aff, hidden: src.v?.hb === 2, react: !!v.rx });
      pass = sorcery ? 1 : k.pass; fail = 1 - k.pass; crit = pass ? k.crit / pass : 0;
    }
    take(powerHarm(s, by, v.p, emp, c, src, crit, guards, fail).get(u.id));
    dist = mixed(dist, 1 - pass, 0); ko *= pass;
  }
  return { dist: mixed(dist, st.dodge, grazes(src, u.id)), ko: evaded(s, src, u, ko, st.dodge), foiled, dodge: st.dodge };
}
/** With this chance only `n` is lost instead. */
function mixed(d: Float64Array, p: number, n: number): Float64Array { if (!p) return d; const o = new Float64Array(256); for (let i = 0; i < d.length; i++) o[i] = d[i] * (1 - p); o[n] += p; return o; }
/** The chance to fall when this chance of a Dodge comes first, after which Graze may still cost 2 HP. */
const evaded = (s: State, src: Src, u: Unit, ko: number, dodge: number): number => (dodge ? ko * (1 - dodge) + grazed(s, u, src, src.by).ko * dodge : ko);

/** How a dice expression reads once its numbers are known: "2d6 + 3". */
function read(roll: string, c: ECtx): string {
  const e = dice(roll), out = e.dice.filter((d) => Number(d.n(c)) > 0).map((d) => `${d.sign < 0 ? '-' : ''}${Number(d.n(c))}d${Number(d.sides(c))}`), n = e.flat.reduce((a, f) => a + (Number(f.f(c)) || 0) * f.sign, 0);
  return `${out.join(' + ')}${n || !out.length ? (out.length ? (n < 0 ? ` - ${-n}` : ` + ${n}`) : n) : ''}`;
}
/** The state after a Reaction has done what it does at once, as if its Casting Check had passed. Null when that takes a decision or more than a look. */
function after(s: State, src: Src, o: RxOption): { s: State; src: Src } | null {
  const r = C.reacts.get(o.path), t = cloneState(s), y = t.srcs.find((x) => x.id === src.id);
  if (!r || !y) return null;
  if (r.spec.commit || r.spec.after) return { s: t, src: y };
  if (r.spec.target?.length) return null;
  const g = new G(t), u = t.units[o.u];
  try {
    y.reacted.push(o.u);
    if (o.for >= 0 && !y.protectedUnits.includes(o.for)) y.protectedUnits.push(o.for);
    y.rx.push({ r: o.path, u: o.u, for: o.for, k: 'mark', st: 1, ap: o.ap, nrg: o.nrg, v: { sel: null } });
    t.rng = makeRng(1); t.ask = null; t.stack.push({ op: HALT, step: 0, v: {} });
    runEffect(g, y, y.rx.length - 1);
    const P = r.spec.power ? C.powers.get(r.spec.power) : null, sc = P ? scan(P.prog) : null;
    if (P && !P.spec.target?.length && sc && !sc.damaging && !sc.harmful) { const c = castCtx(P.id, u, -1); c.by = y.by; c.tgt = o.for >= 0 ? o.for : y.by; c.names = { ...c.names, outer: y.id }; g.push('prog', { c, ps: [{ p: P.prog, i: 0 }] }); }
    if (t.stack[t.stack.length - 1].op !== HALT) run(g);
    if (t.stack[t.stack.length - 1]?.op !== HALT) return null;
    t.stack.pop();
    return { s: t, src: y };
  } catch { return null; }
}

/** Could this enemy attack them before the round is over? Judged by its Speed, its reach, and its range, and not by what it would choose. */
function menaces(s: State, x: Unit, u: Unit): boolean {
  if (x.id === u.id || !on(x) || x.hp <= 0 || x.still || !isEnemy(s, x, u)) return false;
  if (x.kind !== 'monster') return x.side < 2 && (!x.acted || x.acting) && freeAp(x) > 0;
  if (s.groups[x.group - 1]?.awake === false || helpless(s, x)) return false;
  // A Boss answers the activation of every enemy Hero (Relentless Assault).
  if (x.mon?.boss ? !s.units.some((h) => h.kind === 'hero' && h.hp > 0 && !h.acted && isEnemy(s, x, h)) : x.acted || x.acting) return false;
  const w = s.map.w;
  let near = 0, far = 0;
  for (const a of attacksOf(s, x)) if (a.p.melee) near = Math.max(near, reachOf(s, x, a.p)); else far = Math.max(far, rangeOf(s, x, a.p));
  if (near && bandsFlat(w, x.sq, x.sz, u.sq, u.sz) <= near) return true;
  for (const mode of ['walk', 'fly', 'swim'] as const) {
    if (moveNo(s, x, mode)) continue;
    const go = speedOf(s, x, mode), d = distHalf(w, x.sq, x.sz, u.sq, u.sz);
    if (far && d <= far + go) return true;
    if (near && d <= go + 2 * near + 2 && reachFor(s, x, mode).order.some((q) => bandsFlat(w, q, x.sz, u.sq, u.sz) <= near)) return true;
  }
  return false;
}

/** An ability that does no damage by itself, but strikes at once when it takes effect: that attack, if nobody reacts to it. It asks for itself. */
function follows(s: State, src: Src, u: Unit): { name: string; ko: number; avg: number } | null {
  const f = src.damaging || src.by < 0 || src.tg.length !== 1 || src.tg[0] !== u.id ? null : maker(s, src), a = f?.op === 'ability' ? C.acts.get(actPath(f.v.r)) : undefined;
  const o = a && (C.progs.get(a.prog) ?? []).find((x) => x.op === 'strike'), by = s.units[src.by];
  if (!o || o.op !== 'strike' || !o.nat || o.if || o.adv || o.dis || o.mods || o.n) return null;
  const k = attacksOf(s, by).find((x) => x.nat === o.nat && (!o.how || x.how === o.how));
  if (!k) return null;
  const z = attackOdds(s, by, { w: -1, nat: o.nat, how: k.how, t: [u.id], via: 1 }, u);
  return { name: k.p.name, ko: z.ko, avg: z.avg };
}
/** Everything about one Reaction prompt. Null when the state no longer holds its Source. */
export function react(s: State, ask: Ask): (Omit<ReactOdds, 'options'> & { follows?: string; /** It strikes them this many times, and each of these asks for itself afterwards. */ parts?: number; options: (ReactChance & { idle?: true })[] }) | null {
  const sid = Number(ask.ctx?.sid ?? -1), src = s.srcs.find((x) => x.id === sid), me = s.units[ask.u];
  if (!src || !me) return null;
  const f = s.stack[s.stack.length - 1], last = (f?.op === 'window' && f.v.sid === sid ? f.v.last : null) as RxOption[] | null;
  const opts = ask.options.filter((c) => c.id !== 'no').map((c): RxOption => last?.find((o) => o.id === c.id) ?? { id: c.id, u: c.u ?? ask.u, path: c.id.split('|')[1]?.replace(/^(react\.[a-z-]+):.*$/, '$1') ?? '', for: Number((c.data as { for?: number } | undefined)?.for ?? -1), name: c.label, ap: c.cost?.ap ?? 0, nrg: c.cost?.nrg ?? 0, ent: '' });
  const base = new Map<Uid, { o: Odds; f: Fate } | null>(), faces = (id: Uid): { o: Odds; f: Fate } | null => { if (!base.has(id)) { const x = fate(s, src, s.units[id]); base.set(id, x && { o: summary(x.dist, needOf(s.units[id]), 0, x.ko), f: x }); } return base.get(id)!; };
  const danger = (o: { ko: number; avg: number }): number => o.ko * 100 + o.avg;
  // Whom the prompt is about: of those whom an option protects, or else of everyone on this side, the one in the greatest danger.
  let u = -1;
  const mine = src.harmful ? src.aff.filter((i) => s.units[i].side === ask.side) : [], helped = mine.filter((i) => opts.some((o) => o.for === i));
  for (const i of helped.length ? helped : mine) { const x = faces(i); if (x && (u < 0 || danger(x.o) > danger(faces(u)!.o))) u = i; }
  const main = u < 0 ? null : faces(u)!.o, idles = (x: Unit): boolean => x.kind === 'hero' && !x.acted && !x.acting, waits = idles(me);
  const boss = s.units.some((b) => b.mon?.boss && on(b) && !b.still && isEnemy(s, b, me)), foe = Number(ask.ctx?.mover ?? src.by);
  /** Whoever attacks now is not one more enemy. */
  const threat = (x: Unit): { enemies: number; again: boolean } => { const l = s.units.filter((y) => menaces(s, y, x)); return { enemies: l.filter((y) => y.id !== foe).length, again: l.some((y) => y.id === foe) }; };
  const next = u < 0 ? null : follows(s, src, s.units[u]);
  const parts = u < 0 ? 0 : partsOf(s, src, u);
  const options = opts.map((o): ReactChance & { /** It would certainly do no damage. */ idle?: true } => {
    const x = s.units[o.u], t = o.for >= 0 && src.aff.includes(o.for) ? o.for : u, was = t < 0 ? null : faces(t), notes: string[] = [];
    let left: { ko: number; avg: number } = was?.o ?? { ko: 0, avg: 0 }, works: number | undefined, idle = false, gift = false, mode: -1 | 0 | 1 | undefined;
    const see = (d: Fate | null): void => { if (d && t >= 0) left = summary(d.dist, needOf(s.units[t]), 0, d.ko); };
    /** The same Source with one more Reaction declared against it. */
    // 16172: with the weapon or the shield in hand that they would take up for it.
    const z0 = o.grip === undefined ? s : cloneState(s), y0 = z0 === s ? x : z0.units[o.u], w0 = o.grip === undefined ? o.w ?? 0 : (GRIP.take(new G(z0), y0, o.grip), y0.weapons.findIndex((k) => k.i === o.grip));
    const plus = (d: Partial<Src['rx'][0]>): Fate | null => (t < 0 ? null : fate(z0, { ...src, rx: [...src.rx, { r: o.path, u: o.u, for: t, k: 'mark', st: 0, ap: o.ap, nrg: o.nrg, ...d } as Src['rx'][0]] }, z0.units[t]));
    if (o.path === CORE.dodge) { const d = plus({ k: 'dodge' }); works = d ? d.dodge : dodges(s, src, x); see(d); if (grazes(src, o.for >= 0 ? o.for : u)) notes.push('Graze costs 2 HP even then.'); }
    else if (o.path === CORE.block) { see(plus({ k: 'block' })); notes.push(shielded(z0, y0, src)); }
    else if (o.path === CORE.parry) { const d = plus({ k: 'parry', v: { w: w0 } }); works = d?.foiled; see(d); notes.push(w0 < 0 ? `The ${gear(z0, y0).shield?.name ?? 'Buckler'} rolls no dice: the parry total is the higher of STR and DEX.` : parries(profile(z0, y0, w0, undefined, 'melee'))); }
    else if (o.path === CORE.reflex) {
      const e = s.units[foe], k = e && o.grip === undefined ? attackOdds(s, x, { w: o.w ?? -1, ...(o.w2 === undefined ? {} : { w2: o.w2 }), ...(o.nat ? { nat: o.nat } : {}), how: 'melee', t: [foe], reflex: 1, via: 1 }, e) : null;
      if (k) notes.push(`${dec(k.avg)} damage to ${e.name} on average, and ${pct(k.ko)} to reduce it to 0 HP.`);
      idle = !!k && k.none > 1 - HAIR;
      if (e) { const d = { w: o.w ?? -1, ...(o.nat ? { nat: o.nat } : {}), how: 'melee' as const, t: [foe], reflex: 1 as const, via: 1 as const }, y = mockSrc(s, x, d, d.w); mode = pool(s, attackRoll(s, x, { ...d, u: x.id }, y, d.w), y).mode; }
      if (t >= 0) notes.push('It comes after the attack, and does not prevent it.');
    } else {
      const r = C.reacts.get(o.path), sp = r?.spec;
      // An ally's help is no threat: whoever steps in takes it from the one for whom it was meant.
      if (sp?.effect?.k === 'redirect' && !src.harmful && src.by >= 0 && s.units[src.by].side === ask.side && o.for >= 0) { gift = true; notes.push(`${src.name} is no attack. ${x.name} would have its effect instead of ${s.units[o.for].name}, who would have nothing.`); }
      if (sp?.power) { const P = C.powers.get(sp.power)!, c = castCtx(P.id, x, -1), q = info(P.id), y = { ...mockPower(s, x, P.id, o.item === undefined ? 'power' : 'scroll', [], { tg: [], aff: [] }, P.prog, c), viaReaction: true } as Src; works = q.trad === 'sorcery' ? 1 : castOdds(s, x, P.id, y, { emp: -1, c, specs: [], sel: [], aff: [], hidden: false, react: true }).pass; }
      const z = r && after(s, src, o);
      if (z && t >= 0 && !gift) {
        const d = fate(z.s, z.src, z.s.units[t]);
        if (d && d.dodge && works === undefined) works = d.dodge;
        if (d && was) left = summary(works === undefined || !sp?.power ? d.dist : Float64Array.from({ length: 256 }, (_, i) => (d.dist[i] ?? 0) * works! + (was.f.dist[i] ?? 0) * (1 - works!)), needOf(s.units[t]), 0, works === undefined || !sp?.power ? d.ko : d.ko * works + was.f.ko * (1 - works));
        for (const i of z.src.aff) if (!src.aff.includes(i)) { const y = fate(z.s, z.src, z.s.units[i]), k = y && summary(y.dist, needOf(z.s.units[i]), 0, y.ko); if (k) notes.push(`${s.units[i].name} takes it instead: ${pct(k.ko)} to be Knocked Out, and ${dec(k.avg)} damage on average.`); }
      }
      const e = sp?.effect;
      if (e?.k === 'reduce') notes.push(`It takes ${read(String(e.roll), { s, self: o.u, tgt: t, by: src.by, own: o.u, it: -1, src })} from ${partsOf(s, src, t) > 1 ? 'each of the damage rolls' : 'the damage'}.`);
      if (sp?.after) notes.push('It comes after the attack, and does not prevent it.');
      // What it is worth for an attack of one's own side, before the dice are rolled (2658): the same attack with it and without it.
      if (sp?.commit && u < 0 && src.damaging && src.by >= 0 && s.units[src.by].side === ask.side && src.tg.length) {
        const e = s.units[src.tg[0]], a = fate(s, src, e), b = fate(s, { ...src, rx: [...src.rx, { r: o.path, u: o.u, for: o.for, k: 'commit', st: 0, ap: o.ap, nrg: o.nrg, v: {} } as Src['rx'][0]] }, e), of = (f: Fate): Odds => summary(f.dist, needOf(e), 0, f.ko), out = e.kind === 'hero' ? `Knock ${e.name} Out` : `reduce ${e.name} to 0 HP`;
        if (a && b) { const A = of(a), B = of(b); if (B.avg - A.avg > 0.05 || B.ko - A.ko > 0.005) { const more = [...(dec(B.avg) === dec(A.avg) ? [] : [`${dec(B.avg)} damage on average instead of ${dec(A.avg)}`]), ...(pct(B.ko) === pct(A.ko) ? [] : [`${pct(B.ko)} instead of ${pct(A.ko)} to ${out}`])]; if (more.length) notes.push(`${more.join(', and ')}.`); } }
      }
    }
    if (next && t === u) { const p = o.path === CORE.dodge ? 1 - (works ?? 0) : 1; left = { ko: next.ko * p, avg: next.avg * p }; }
    const end = freeAp(x) - o.ap <= 0 && o.ap > 0 && x.kind === 'hero' && !x.acted && !x.acting;
    if (end && !(o.u === ask.u && freeAp(x) <= 1)) notes.push(`${x.name} would have no AP left to activate with.`);
    if (end && boss && !((s.scen.$ra as { done?: Uid[] } | undefined)?.done ?? []).includes(o.u)) notes.push('That triggers Relentless Assault.');
    const other = t >= 0 && t !== u && !gift && was;
    if (other) notes.unshift(`Without it, ${s.units[t].name} faces ${pct(was.o.ko)} to be Knocked Out, and ${dec(was.o.avg)} damage on average.`);
    return { id: o.id, ...(works === undefined ? {} : { works }), ko: left.ko, avg: left.avg, ap: o.ap, ...(notes.length ? { note: notes.join(' ') } : {}), ...(other ? { for: t, was: { ko: was.o.ko, avg: was.o.avg } } : {}), ...(end ? { last: true } : {}), ...(idle ? { idle: true } : {}), ...(mode === undefined ? {} : { mode }), ...(gift ? { gift: true as const } : {}) };
  });
  const cast = maker(s, src), crit = cast?.op === 'cast' && (cast.v.r as CheckResult | undefined)?.crit ? { crit: ((src.damaging && C.powers.get(cast.v.p)?.spec.crit === undefined && !C.powers.get(cast.v.p)?.crit) || (cast.v.c as Ctx | undefined)?.names?.critDie ? 'dice' : 'other') as 'dice' | 'other' } : {};
  return { ...crit, u, ko: next?.ko ?? main?.ko ?? 0, avg: next?.avg ?? main?.avg ?? 0, lo: main?.lo ?? 0, hi: main?.hi ?? 0, ap: freeAp(me), ...threat(me), folk: [...new Set(opts.map((o) => o.u))].map((i) => ({ u: i, ap: freeAp(s.units[i]), waits: idles(s.units[i]), ...threat(s.units[i]) })), waits, ...(u < 0 || !src.damaging ? { vague: true } : {}), ...(next ? { follows: next.name } : {}), ...(parts > 1 ? { parts } : {}), options };
}
/** How often a Power that has only been declared will strike somebody, each time as an effect of its own (4487, 5517), with a question of its own. */
function partsOf(s: State, src: Src, u: Uid): number {
  const f = u < 0 ? null : maker(s, src), P = f?.op === 'cast' ? C.powers.get(f.v.p) : undefined;
  return P && (C.progs.get(P.prog) ?? []).some((o) => o.op === 'each' && !!o.own) ? ((f!.v.sel ?? []) as { u?: Uid[] }[]).flatMap((x) => x.u ?? []).filter((x) => x === u).length : 1;
}
/** What Block adds: the AV of the shield in hand. */
function shielded(s: State, u: Unit, src: Src): string {
  const p = avPlan(s, u, src, src.by, true), n = p.sh, d = p.dice.filter((x) => x.item === 'shield'), name = gear(s, u).shield?.name;
  const av = [...(d.length ? [`${d.length}d${d[0].d}`] : []), ...(n || !d.length ? [String(n)] : [])].join(' + ');
  return `${name ? `The ${name}` : 'The shield'} adds ${av} AV.`;
}

/** What rides on the dice of a Parry besides the damage: all 1s cost the AV, and a success with the highest face strikes back (4.5). */
function parries(p: ReturnType<typeof profile>): string {
  const n = p.dice.reduce((m, d) => m + d.n, 0), d = p.dice[0]?.sides;
  return n > 0 && d ? `A roll of ${n > 1 ? `${n} dice that all show 1` : 'a natural 1'} fails, and the attack then ignores all AV. A success with ${n > 1 ? `a ${d} on a die` : `a natural ${d}`} strikes back for the whole parry total.` : '';
}

/* ---------------------------------------------- what a Luck Point is worth */

/** From this chance to be Knocked Out, a roll is one to worry about. */
const GRAVE = 0.1;
const list = (l: string[]): string => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')}, and ${l[l.length - 1]}`);
/** What a program does, in a few plain words. */
function tells(path: string, out: string[] = [], how?: (roll: string) => string): string[] {
  const add = (x: string): void => { if (x && !out.includes(x)) out.push(x); };
  (C.progs.get(path) ?? []).forEach((o, i) => {
    switch (o.op) {
      case 'strike': add('an attack'); break;
      case 'cond': add(NEGATIVE.has(o.c as CondName) ? o.c[0].toUpperCase() + o.c.slice(1) : ''); break;
      case 'damage': add(how && typeof o.type === 'string' && /^[a-z]+$/.test(o.type) ? `${how(String(o.roll))} ${o.type} damage` : 'damage'); break;
      case 'lose': add(how ? `the loss of ${how(String(o.roll))} HP` : 'HP loss'); break;
      case 'push': case 'pull': case 'slide': add('forced movement'); if ('collide' in o && o.collide) tells(`${path}.${i}.collide`, out, how); break;
      case 'remove': add('removal from the battlefield'); break;
      case 'endAct': add('the end of the activation'); break;
      case 'heal': add('healing'); break;
      default: for (const k of ['then', 'do']) if (Array.isArray((o as unknown as Record<string, unknown>)[k])) tells(`${path}.${i}.${k}`, out, how);
    }
  });
  return out;
}
/** What hangs on a Check, in one sentence. `mine`: it is a Check of the side that is asked, which would like it to pass. */
function hangs(s: State, f: Frame, beneath: Frame | undefined, r: CheckResult, mine: boolean): { stake: string; matters: boolean } {
  const a = f.v as unknown as CheckArgs, u = s.units[a.u], src = s.srcs.find((x) => x.id === a.sid), who = mine ? '' : ` for ${u.name}`, fail = mine ? 'Failing means' : 'Failing would mean';
  if (a.kind === 'cast' && beneath?.op === 'cast') {
    const x = info(String(beneath.v.p)), one = r.nat === 1 ? ' The natural 1 also brings a backlash.' : '';
    // Nobody buys a second try at what strikes one's own side alone, or gives nothing back to anybody.
    const P = C.powers.get(x.id ?? String(beneath.v.p)), own = !!src?.harmful && src.aff.length > 0 && src.aff.every((i) => s.units[i].side === u.side), aim = own ? src!.aff.map((i) => (i === u.id ? `${u.name}, who casts it` : s.units[i].name)) : [];
    if (mine && own) return { matters: false, stake: `${x.name} would strike ${list(aim)}. Failing means that it has no effect.${one}` };
    if (mine && P && src && !src.harmful && helpOf(s, u, [P.prog, P.emp[Number(beneath.v.emp ?? -1)]?.prog], beneath.v.c as Ctx, src, 0).waste) return { matters: r.nat === 1 && x.trad === 'sorcery', stake: `Even if it passes, ${x.name} changes nothing now.${one}` };
    if (x.trad !== 'sorcery') return { matters: true, stake: `${fail} that ${x.name} has no effect.${mine ? one : ''}` };
    // A Sorcery resolves whatever the Check shows (5241, 5300): only its Blood Price is at stake, a backlash, or a Critical Cast.
    const paid = x.blood > 0 && src ? price(s, 'costBlood', u.id, x.blood, 0, { src, e: { ent: String(beneath.v.p), tier: x.tier, blood: x.blood, ok: 0 } }) : 0, crit = !mine && r.crit;
    return { matters: crit || (mine && r.nat === 1) || paid >= needOf(u) || Math.max(0, paid - u.thp) * 4 >= u.hp, stake: `${x.name} takes effect in any case. ${paid > 0 ? `${fail} a Blood Price of ${paid} HP for ${u.name}, who has ${u.hp} HP${u.thp > 0 ? ` and ${u.thp} Temporary HP, which absorb it first` : ''}.` : `${mine ? 'Failing costs' : 'Failing would cost'} ${u.name} no HP.`}${mine ? one : ''}${crit ? ' A new roll would also undo the Critical Cast, unless it shows a 20 again.' : ''}` };
  }
  if (a.kind === 'dodge' && src) {
    const fall = r.nat === 1 ? ' The natural 1 also means Prone.' : '';
    let d: { dist: Float64Array; ko: number } | null = null;
    if (beneath?.op === 'dmg') { const { guard } = stand(s, src, u), v = beneath.v; const { dist } = soak(s, u, known(v.r), src, Number(v.by), { ...guard, ...(v.plus ? { plus: v.plus } : {}), ...(v.half ? { half: true } : {}), ...(v.noAv ? { noAv: true } : {}), ...(v.plain ? { plain: true } : {}) }); d = { dist, ko: fallen(s, u, dist, src, Number(v.by)) }; }
    else if (src.damaging) d = fate(s, { ...src, rx: src.rx.filter((x) => x.k !== 'dodge' || x.for !== u.id) }, u);
    const next = d ? null : follows(s, src, u);
    if (next) return { matters: true, stake: `${fail} an attack with ${next.name}${who}: ${pct(next.ko)} to be Knocked Out, and ${dec(next.avg)} damage on average.${fall}` };
    if (!d) return { matters: true, stake: `${fail} the full effect of ${src.name}${who}.${fall}` };
    const o = summary(d.dist, needOf(u), 0, d.ko), more = typeof src.v?.prog === 'string' && tells(src.v.prog).some((x) => x !== 'damage'), hurt = `${dec(o.avg)} damage${o.lo === o.hi ? '' : ' on average'}`;
    // A Luck Point for a scratch is no question: it has to threaten a fall, or to cost a quarter of what they have left.
    return { matters: !mine ? o.avg > 0 || !!fall : !!fall || more || o.ko >= GRAVE || o.avg * 4 >= needOf(u), stake: o.ko > 0 ? `${fail} ${pct(o.ko)} to be Knocked Out, and ${hurt}${who}.${fall}` : o.avg > 0 ? `${fail} ${hurt}${who}, and no chance to be Knocked Out.${fall}` : `${fail} no damage${who}.${fall}` };
  }
  if (a.kind === 'slip') return { matters: true, stake: `${fail} Prone${who}.` };
  const lv = beneath?.op === 'prog' ? (beneath.v.ps as { p: string; i: number }[]).at(-1) : undefined;
  if (lv) {
    const ops = C.progs.get(lv.p) ?? [], by = src?.by ?? u.id, how = (roll: string): string => { try { return read(roll, { s, self: by, own: by, by, tgt: u.id, it: u.id, ...(src ? { src } : {}) } as unknown as ECtx); } catch { return roll; } }, bad = tells(`${lv.p}.${lv.i}.fail`, [], how), good = tells(`${lv.p}.${lv.i}.pass`);
    if (ops.slice(lv.i + 1).some((o) => o.op === 'damage' && o.half)) bad.unshift('full damage');
    // Whoever lies there Knocked Out has nothing to fear from being thrown down or held.
    const flat = u.z <= 0 && !s.map.tags.some((t) => t & TAG.pit), idle = u.hp <= 0 && bad.every((x) => ['Prone', 'Slowed', 'Immobilized'].includes(x) || (x === 'forced movement' && flat));
    if (bad.length) return { matters: !(mine && idle), stake: `${fail} ${list(bad)}${who}.` };
    if (good.length) return { matters: true, stake: `${mine ? 'Failing means no' : 'Failing would mean no'} ${list(good).replace(/ and /, ' or ')}${who}.` };
  }
  // 7674: whoever a Monster looks for loses Hidden on a failure.
  if (a.kind === 'search') return { matters: true, stake: `${fail} the loss of Hidden${who}: ${s.units[a.vs ?? -1]?.name ?? 'the Monster'} finds them.` };
  // 1395, 1405: a failure leaves them lying where they set off, or before the gap, and the rest of the Move is lost.
  if (a.kind === 'climb' || a.kind === 'jump') {
    const where = a.kind === 'climb' ? 'at the foot of the climb' : 'before the gap, or before the landing point';
    const price = mine ? ' Melee attacks against them have Advantage, they can neither Block nor Parry, and to Stand costs 1 AP.' : '';
    return { matters: true, stake: `${fail} that ${u.name} falls Prone ${where}, and the Move ends there.${price}` };
  }
  // A Check to do something, such as to Spot, to Trip, or to use a thing.
  const works = beneath?.op === 'prog' && a.kind === 'interact';
  return { matters: true, stake: works ? `${fail} that the attempt comes to nothing${who}, and its AP are spent.` : `${fail} that ${a.why || 'it'} has no effect${who}.` };
}
/** Everything about one offer to spend Luck. Null when the state no longer holds the roll. */
export function luck(s: State, ask: Ask): (LuckOdds & { /** Chance that a new damage roll does less damage, or more when it is ours, however much is needed. */ other?: number; face?: { u: Uid; ko: number; avg: number; saves: number } }) | null {
  const at = s.stack.map((f) => f.op).lastIndexOf('luck'), f = s.stack[at - 1], x = ask.ctx as { k?: string; r?: unknown; u?: Uid; sid?: number };
  if (at < 1 || !f) return null;
  const pay = ask.options.filter((o) => o.id !== 'no' && !o.no).map((o) => o.u ?? Number(o.id)), src = s.srcs.find((y) => y.id === Number(f.v.sid)) ?? null;
  if (x.k === 'check' && f.op === 'check') {
    const a = f.v as unknown as CheckArgs & { ab1?: CheckArgs['ab'] }, r = x.r as CheckResult, mine = s.units[a.u].side === ask.side, h = hangs(s, f, s.stack[at - 2], r, mine);
    // Its modifiers have been counted already, but bonus dice are rolled again with the d20 (973), and count with their average. The chance of a 20 tells whether there are two d20s.
    const args: CheckArgs = { ...a, ab: a.ab1 ?? a.ab }, g = probe(s), top = checkOdds(g, { ...args, tn: 999 }), sure = top >= 400, one = (21 - Math.max(a.echo ? 3 : 2, Math.min(20, (a.tn ?? 12) - (r.total - r.nat)))) / 20;
    const two = pay.some((p) => luckAdv(s, p, src, a.u, 'check')) ? 1 : top > 20 ? 1 : top < 20 ? -1 : 0, of = (p: number): number => (sure ? 1 : two > 0 ? 1 - (1 - p) ** 2 : two < 0 ? p * p : p), pass = f.v.dice && !sure ? checkOdds(g, args) / 400 : of(one);
    if (mine) return r.ok ? { better: a.kind === 'cast' && !r.crit ? of(1 / 20) : 0, matters: false, stake: 'The Check passes already.' } : { better: pass, ...h };
    return r.ok ? { better: 1 - pass, ...h } : { better: 0, matters: false, stake: `${s.units[a.u].name} fails already.` };
  }
  if (x.k !== 'damage' || !src || (f.op !== 'attack' && f.op !== 'harm')) return null;
  const by = src.by >= 0 ? s.units[src.by] : null, ours = by?.side === ask.side, had = x.r as Rolled[], cur = had.reduce((m, r) => (r.total > m.total ? r : m)), adv = pay.map((p) => luckAdv(s, p, src, src.by, 'damage')).find(Boolean) ?? null;
  const all = ((f.op === 'attack' ? f.v.t : f.v.now) as Uid[]).filter((t) => src.dodged[t] !== 1), foes = ours ? all : all.filter((t) => s.units[t].side === ask.side);
  /** What the roll that lies there would do to one of them. */
  const now = (t: Uid): Odds => { const u = s.units[t], st = stand(s, src, u), rider = f.op === 'harm' && f.v.rider, { dist } = soak(s, u, rider ? known(cur) : toldOf(s, by, src, cur, u, all), src, src.by, { ...st.guard, ...extras(t) }), miss = cur.tm ? grazed(s, u, src, src.by).ko : fallen(s, u, dist, src, src.by); return { ...summary(mixed(dist, st.dodge, grazes(src, u.id)), needOf(u), 0, evaded(s, src, u, miss, st.dodge)), dist }; };
  const extras = (t: Uid): SoakOpts => (f.op === 'harm' ? { ...(f.v.half?.includes(t) ? { half: true } : {}), ...(f.v.noAv ? { noAv: true } : {}), ...(f.v.plain ? { plain: true } : {}) } : {});
  let t = -1, face: Odds | null = null;
  for (const i of foes) { const o = now(i); if (!face || o.ko * 100 + o.avg > face.ko * 100 + face.avg) { face = o; t = i; } }
  if (!face) return { better: 0, matters: false };
  const u = s.units[t], need = needOf(u), worth = (d: Float64Array, most = need): number => { let n = 0; for (let i = 1; i < d.length; i++) n += d[i] * Math.min(i, most); return n; };
  const rolls = f.op === 'attack' ? rollsOf(s, by!, { ...(f.v as unknown as Parameters<typeof attackOdds>[2]), t: all }, u, src, adv) : [{ src, d: (f.v.rider ? rollDist : (z: State, sp: RollSpec, y: Src): Dist => harmRoll(z, sp, y, u))(s, guarded(s, { ...(f.v.sp as RollSpec), sid: -1, ...(adv ? { lucky: adv } : {}) }, src, u), src) }];
  // What a roll is worth is what it leaves of the one in the greatest danger, or of the one who is hit hardest.
  const was = worth(face.dist), full = worth(face.dist, 256), dodge = stand(s, src, u).dodge, guard = { ...stand(s, src, u).guard, ...extras(t) };
  let better = 0, saves = 0, other = 0;
  for (const y of rolls) soak(s, u, y.d, y.src, src.by, { ...guard, each: (p, d) => { const n = worth(d); const m = worth(d, 256); if (ours ? n > was + 1e-9 : n < was - 1e-9) better += p; if (ours ? m > full + 1e-9 : m < full - 1e-9) other += p; saves += p * (1 - evaded(s, y.src, u, fallen(s, u, d, y.src, src.by), dodge)); } });
  better = Math.max(0, Math.min(1, better)); other = Math.max(0, Math.min(1, other));
  const what = `${pct(face.ko)} to ${u.kind === 'hero' ? 'be Knocked Out' : 'reach 0 HP'}, and ${dec(face.avg)} damage on average, for ${u.name}`;
  if (ours && cur.tm) return { better, other, matters: true, stake: `A Total Miss deals no damage${grazes(src, u.id) ? ', and Graze costs only 2 HP' : ''}.` };
  return { better, other, matters: !ours && face.ko >= GRAVE, stake: `This roll means ${what}.`, face: { u: t, ko: face.ko, avg: face.avg, saves: Math.min(1, saves) } };
}

export const advice = { selects, area, approach, react, luck } satisfies AdviceApi;
/**
 * The same questions about whatever `now` returns, in the form in which the interface asks them (Query in src/ui/session.ts). A Reaction prompt whose
 * numbers do not tell the whole story has no answer there, because a standing order goes by the numbers alone, and what it cannot judge it has to ask.
 */
export function bindAdvice(now: () => State): { [K in keyof typeof advice]: (typeof advice)[K] extends (s: State, ...a: infer A) => infer R ? (...a: A) => R : never } {
  return {
    selects: (ask, sel, part) => advice.selects(now(), ask, sel, part), area: (u, button, sel, opts) => advice.area(now(), u, button, sel, opts), approach: (u, target) => advice.approach(now(), u, target),
    luck: (ask) => advice.luck(now(), ask),
    react: (ask) => { const o = advice.react(now(), ask); return o?.vague ? null : o; },
  };
}
